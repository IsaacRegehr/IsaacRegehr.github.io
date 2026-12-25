// Grey "groovy blob" pattern, drawn with WebGL2 on every <canvas class="bg-canvas">.
//   - moving on the home page
//   - a still frame when the canvas has a data-still attribute (top bar and footer)
// If WebGL2 is missing, the canvases stay hidden and the theme's plain
// background shows instead.

(function () {
  // ---- knobs -------------------------------------------------------
  var SPEED = 1.0;   // 0.5 = half as fast, 2 = twice as fast
  var SCALE = 3.0;   // bigger = smaller blobs
  var BANDS = 8.0;   // number of rings across the pattern
  var WARP = 0.25;   // how much the shapes bend and swirl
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
    'uniform float uScale;',
    'uniform float uBands;',
    'uniform float uWarp;',
    'out vec4 outColor;',

    // 3D simplex noise: Ian McEwan, Ashima Arts (MIT licence)
    'vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }',
    'vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }',
    'vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }',
    'vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }',
    'float snoise(vec3 v) {',
    '  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);',
    '  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);',
    '  vec3 i = floor(v + dot(v, C.yyy));',
    '  vec3 x0 = v - i + dot(i, C.xxx);',
    '  vec3 g = step(x0.yzx, x0.xyz);',
    '  vec3 l = 1.0 - g;',
    '  vec3 i1 = min(g.xyz, l.zxy);',
    '  vec3 i2 = max(g.xyz, l.zxy);',
    '  vec3 x1 = x0 - i1 + C.xxx;',
    '  vec3 x2 = x0 - i2 + C.yyy;',
    '  vec3 x3 = x0 - D.yyy;',
    '  i = mod289(i);',
    '  vec4 p = permute(permute(permute(',
    '      i.z + vec4(0.0, i1.z, i2.z, 1.0))',
    '    + i.y + vec4(0.0, i1.y, i2.y, 1.0))',
    '    + i.x + vec4(0.0, i1.x, i2.x, 1.0));',
    '  float n_ = 0.142857142857;',
    '  vec3 ns = n_ * D.wyz - D.xzx;',
    '  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);',
    '  vec4 x_ = floor(j * ns.z);',
    '  vec4 y_ = floor(j - 7.0 * x_);',
    '  vec4 x = x_ * ns.x + ns.yyyy;',
    '  vec4 y = y_ * ns.x + ns.yyyy;',
    '  vec4 h = 1.0 - abs(x) - abs(y);',
    '  vec4 b0 = vec4(x.xy, y.xy);',
    '  vec4 b1 = vec4(x.zw, y.zw);',
    '  vec4 s0 = floor(b0) * 2.0 + 1.0;',
    '  vec4 s1 = floor(b1) * 2.0 + 1.0;',
    '  vec4 sh = -step(h, vec4(0.0));',
    '  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;',
    '  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;',
    '  vec3 p0 = vec3(a0.xy, h.x);',
    '  vec3 p1 = vec3(a0.zw, h.y);',
    '  vec3 p2 = vec3(a1.xy, h.z);',
    '  vec3 p3 = vec3(a1.zw, h.w);',
    '  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));',
    '  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;',
    '  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);',
    '  m = m * m;',
    '  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));',
    '}',

    // greys the rings cycle through, darkest to lightest mixed up
    'const float GREYS[6] = float[6](0.12, 0.40, 0.20, 0.52, 0.28, 0.46);',
    'const float MID = 0.33;',   // average of GREYS
    'const float LINE = 0.80;',  // colour of the lines between rings

    'void main() {',
    // uUnit keeps blobs the same size on every canvas, however tall it is
    '  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uUnit;',
    '  float t = uTime;',
    '  vec2 p = uv * uScale + uShift + vec2(0.020, 0.012) * t;',  // slow drift
    // bend space with one noise field, then take rings of a second one
    '  vec2 q = vec2(snoise(vec3(p, 0.030 * t)),',
    '                snoise(vec3(p + vec2(5.2, 1.3), 0.030 * t)));',
    '  float v = snoise(vec3(p + uWarp * q, 0.020 * t + 10.0)) * 0.5 + 0.5;',
    '  float x = v * uBands;',
    '  float band = floor(x);',
    '  float f = fract(x);',
    '  float grey = GREYS[int(mod(band, 6.0))];',
    // light line between rings, a constant ~2.5px wide on screen
    '  float fw = max(fwidth(x), 1e-4);',
    '  float px = min(f, 1.0 - f) / fw;',
    '  float line = 1.0 - smoothstep(1.75, 2.75, px);',
    '  grey = mix(grey, LINE, line);',
    // where rings get squeezed thinner than a few pixels, blend to a flat
    // grey so they do not flicker
    '  grey = mix(grey, 0.5 * (MID + LINE), smoothstep(0.12, 0.3, fw));',
    '  outColor = vec4(vec3(grey), 1.0);',
    '}'
  ].join('\n');

  // all canvases use the same moment for still frames, so the top bar
  // looks the same on every page
  var STILL_TIME = 37.0;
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

    var uRes = gl.getUniformLocation(prog, 'uRes');
    var uUnit = gl.getUniformLocation(prog, 'uUnit');
    var uTime = gl.getUniformLocation(prog, 'uTime');
    gl.uniform1f(gl.getUniformLocation(prog, 'uScale'), SCALE);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBands'), BANDS);
    gl.uniform1f(gl.getUniformLocation(prog, 'uWarp'), WARP);
    // data-shift moves the pattern, so the top bar and footer differ
    var shift = parseFloat(canvas.getAttribute('data-shift') || '0');
    gl.uniform2f(gl.getUniformLocation(prog, 'uShift'), shift, shift * 0.6);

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
      gl.uniform1f(uUnit, Math.min(window.innerWidth, window.innerHeight) * dpr);
    }

    var still = canvas.hasAttribute('data-still');
    var moving = !still && !reduceMotion;
    // the moving one starts at a random moment, so each visit looks a bit different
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
