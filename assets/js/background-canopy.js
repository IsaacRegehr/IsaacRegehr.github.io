// Black-and-white tree canopy seen from below, drawn with WebGL2 on every
// <canvas class="bg-canvas">.
//   - home page: branches spiral into a glowing centre, light shines through
//     the leaves, and the view slowly drifts into the spiral
//   - canvas with a data-still attribute (top bar and footer): a still frame
// If WebGL2 is missing, the canvases stay hidden and the theme's plain
// background shows instead.

(function () {
  // ---- knobs -------------------------------------------------------
  var SPEED = 1.0;     // 0.5 = half as fast, 2 = twice as fast
  var TWIST = 0.6;     // how strongly the branches spiral
  var LIMBS = 5.0;     // number of big branches
  var LIGHT = 1.0;     // brightness of the light through the leaves
  // ------------------------------------------------------------------

  var vertSrc = [
    '#version 300 es',
    'in vec2 a;',
    'void main() { gl_Position = vec4(a, 0.0, 1.0); }'
  ].join('\n');

  var fragSrc = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uUnit;',
    'uniform vec2 uShift;',
    'uniform float uTime;',
    'uniform float uStill;',
    'uniform float uTwist;',
    'uniform float uLimbs;',
    'uniform float uLight;',
    'out vec4 outColor;',

    'const float TAU = 6.28318531;',
    'const float N = 16.0;',          // cells around the circle (keep it a multiple of 4)

    // hashes: Dave Hoskins, "Hash without Sine" (MIT licence)
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'vec2 hash22(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.xx + p3.yz) * p3.zy);',
    '}',

    // smooth noise that repeats every `per` cells in y (so it wraps around the circle)
    'float pnoise(vec2 p, float per) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float y0 = mod(i.y, per), y1 = mod(i.y + 1.0, per);',
    '  float a = hash12(vec2(i.x, y0)), b = hash12(vec2(i.x + 1.0, y0));',
    '  float c = hash12(vec2(i.x, y1)), d = hash12(vec2(i.x + 1.0, y1));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',

    // soft round spots of light between the leaves
    'float leaves(vec2 q, float per, float t) {',
    '  vec2 cell = floor(q);',
    '  float acc = 0.0;',
    '  for (int j = -1; j <= 1; j++)',
    '  for (int i = -1; i <= 1; i++) {',
    '    vec2 g = cell + vec2(float(i), float(j));',
    '    vec2 gw = vec2(g.x, mod(g.y, per));',
    '    float h = hash12(gw);',
    '    vec2 ctr = g + 0.2 + 0.6 * hash22(gw + 3.1);',
    '    float r = 0.28 + 0.3 * hash12(gw * 1.3 + 7.0);',
    '    float disc = smoothstep(r, r * 0.55, length(q - ctr));',
    '    float tw = 0.6 + 0.4 * sin(t * (0.4 + h) + h * 30.0);',
    '    acc = max(acc, disc * (0.25 + 0.75 * h) * tw);',
    '  }',
    '  return acc;',
    '}',

    // branch network: x = distance to the nearest branch, y = shade of the gap.
    // Repeats every `per` cells in y so it wraps around the circle.
    'vec2 net(vec2 x, float per) {',
    '  vec2 n = floor(x), f = fract(x);',
    '  vec2 mg = vec2(0.0), mr = vec2(0.0);',
    '  float md = 8.0;',
    '  for (int j = -1; j <= 1; j++)',
    '  for (int i = -1; i <= 1; i++) {',
    '    vec2 g = vec2(float(i), float(j));',
    '    vec2 id = n + g; id.y = mod(id.y, per);',
    '    vec2 r = g + hash22(id) - f;',
    '    float d = dot(r, r);',
    '    if (d < md) { md = d; mr = r; mg = g; }',
    '  }',
    '  md = 8.0;',
    '  for (int j = -2; j <= 2; j++)',
    '  for (int i = -2; i <= 2; i++) {',
    '    vec2 g = mg + vec2(float(i), float(j));',
    '    vec2 id = n + g; id.y = mod(id.y, per);',
    '    vec2 r = g + hash22(id) - f;',
    '    if (dot(mr - r, mr - r) > 0.00001)',
    '      md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));',
    '  }',
    '  vec2 idc = n + mg; idc.y = mod(idc.y, per);',
    '  return vec2(md, hash12(idc));',
    '}',

    // dark where the network has a branch; width in cell units
    'float branch(vec2 v, float width) {',
    '  float fw = fwidth(v.x);',
    '  float b = 1.0 - smoothstep(width, width + 1.5 * fw + 1e-4, v.x);',
    '  return mix(b, 0.3, smoothstep(0.12, 0.35, fw));',   // too fine to draw: soft grey
    '}',

    'void main() {',
    '  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uUnit;',
    '  float t = uTime;',

    // centre of the spiral: behind the profile photo on the home page
    '  vec2 ctr = uStill > 0.5 ? vec2(0.0) : vec2(0.0, 0.1);',
    '  vec2 d = uv - ctr;',
    '  float r = max(length(d), 1e-4);',
    '  float a = atan(d.y, d.x) + uShift.x;',

    // spiral coordinates: x = depth (log of distance), y = around the circle.
    // Adding time to x makes everything drift slowly into the centre.
    '  float lr = log(r);',
    '  float U = lr + 0.06 * t;',
    '  float spin = a + uTwist * U + 0.02 * t;',
    '  vec2 S = vec2(U * N / TAU, spin / TAU * N);',

    // light: bright towards the centre, dappled through the leaves
    '  float sky = 0.8 + 1.6 * exp(-r * 3.0);',
    '  float dapple = 0.35 + 1.3 * leaves(S * 2.0, N * 2.0, t)',
    '                      + 0.9 * leaves(S * 4.0 + 11.0, N * 4.0, t)',
    '                      + 0.6 * leaves(S * 8.0 + 23.0, N * 8.0, t);',
    // bend the grid with noise so the branches look grown, not drawn
    '  vec2 Sw = S + 0.45 * vec2(pnoise(S * 0.5, N * 0.5), pnoise(S * 0.5 + 9.0, N * 0.5)) - 0.225;',

    // three sizes of branches: big ones, smaller ones, and fine twigs
    '  vec2 big = net(Sw * 0.75, N * 0.75);',
    '  vec2 mid = net(Sw * 1.5 + vec2(0.0, 0.5), N * 1.5);',
    '  vec2 fine = net(Sw * 4.0 + vec2(0.3, 0.0), N * 4.0);',
    '  float light = sky * dapple * (0.45 + 0.75 * big.y) * uLight;',     // some gaps brighter than others
    '  light *= 1.0 - 0.7 * branch(fine, 0.035);',
    '  light *= 1.0 - 0.9 * branch(mid, 0.04);',
    '  light *= 1.0 - 0.97 * branch(big, 0.06);',

    // limbs: a few big branches spiralling in from the edges
    '  float wob = 0.9 * (pnoise(vec2(S.x * 0.6, 0.0), 1000.0) - 0.5);',
    '  float limbAng = (a + uTwist * 1.25 * U) * uLimbs * 0.5 + wob;',
    '  float ld = abs(sin(limbAng));',
    '  float lw = 0.11;',
    '  float limb = 1.0 - smoothstep(lw, lw + fwidth(ld) * 1.5 + 1e-4, ld);',
    '  limb *= smoothstep(0.06, 0.4, r);',                // limbs thin out towards the centre
    '  light *= 1.0 - 0.97 * limb;',

    // glowing centre with rings
    '  float core = smoothstep(0.22, 0.0, r);',
    '  float rings = 0.5 + 0.5 * cos(lr * 28.0 - t * 0.6);',
    '  light = mix(light, 1.2 + 0.8 * rings, core * core);',
    '  light += 2.0 * exp(-r * 22.0);',

    // darker towards the edges
    '  light *= smoothstep(1.5, 0.25, length(uv * vec2(0.75, 1.0)));',

    '  float c = pow(1.0 - exp(-light * 1.4), 1.2);',
    '  outColor = vec4(vec3(c), 1.0);',
    '}'
  ].join('\n');

  // still frames all use the same moment, so the top bar looks the same on every page
  var STILL_TIME = 12.0;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function start(canvas) {
    // Pin the canvas to the box it sits in, and size it from that box.
    // This keeps it from growing on its own, even if the browser still has
    // an older stylesheet cached.
    var box = canvas.parentElement;
    canvas.style.cssText += ';position:absolute;top:0;left:0;width:100%;height:100%;display:block;z-index:-1;';
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    box.style.isolation = 'isolate';

    var gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) return;

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }

    var vs = compile(gl.VERTEX_SHADER, vertSrc);
    var fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    // one big triangle that covers the canvas
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var still = canvas.hasAttribute('data-still');
    var moving = !still && !reduceMotion;

    var uRes = gl.getUniformLocation(prog, 'uRes');
    var uUnit = gl.getUniformLocation(prog, 'uUnit');
    var uTime = gl.getUniformLocation(prog, 'uTime');
    gl.uniform1f(gl.getUniformLocation(prog, 'uStill'), still ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'uTwist'), TWIST);
    gl.uniform1f(gl.getUniformLocation(prog, 'uLimbs'), LIMBS);
    gl.uniform1f(gl.getUniformLocation(prog, 'uLight'), LIGHT);
    // data-shift turns the pattern, so the top bar and footer differ
    var shift = parseFloat(canvas.getAttribute('data-shift') || '0');
    gl.uniform2f(gl.getUniformLocation(prog, 'uShift'), shift, 0.0);

    function resize() {
      // the moving one is drawn at normal density: 4x less work on Retina screens
      var dpr = moving ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(box.clientWidth * dpr);
      var h = Math.round(box.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uRes, w, h);
      // the home scene is sized by its height; the strips by the window
      gl.uniform1f(uUnit, still ? Math.min(window.innerWidth, window.innerHeight) * dpr : h);
    }

    var offset = still ? STILL_TIME : Math.random() * 1000;

    function draw(ms) {
      resize();
      gl.uniform1f(uTime, moving ? offset + (ms / 1000) * SPEED : offset);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (moving) requestAnimationFrame(draw);
    }

    canvas.classList.add('is-live');
    requestAnimationFrame(draw);
    if (!moving) {
      window.addEventListener('resize', function () { requestAnimationFrame(draw); });
    }
  }

  var canvases = document.querySelectorAll('canvas.bg-canvas');
  for (var i = 0; i < canvases.length; i++) start(canvases[i]);
})();
