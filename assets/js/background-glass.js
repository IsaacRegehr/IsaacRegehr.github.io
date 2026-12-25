// Black-and-white stained glass, drawn with WebGL2 on every <canvas class="bg-canvas">.
//   - home page: a row of glowing arched windows on a wall running into the
//     distance, washed over by moving beams of light, sparkles and soft bokeh
//   - canvas with a data-still attribute (top bar and footer): a still close-up of the glass
// If WebGL2 is missing, the canvases stay hidden and the theme's plain
// background shows instead.

(function () {
  // ---- knobs -------------------------------------------------------
  var SPEED = 1.0;       // 0.5 = half as fast, 2 = twice as fast
  var CELLS = 22.0;      // glass pieces across one unit; bigger = smaller pieces
  var RAYS = 1.2;        // brightness of the light rays
  var WINDOWS = 5;       // how many windows across the screen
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
    'uniform float uCells;',
    'uniform float uCount;',
    'uniform float uRays;',
    'out vec4 outColor;',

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

    'float vnoise(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),',
    '             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float s = 0.0, a = 0.5;',
    '  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }',
    '  return s;',
    '}',

    // glass pieces: x = distance to the nearest lead line, y = shade of the piece
    'vec2 voronoi(vec2 x) {',
    '  vec2 n = floor(x), f = fract(x);',
    '  vec2 mg = vec2(0.0), mr = vec2(0.0);',
    '  float md = 8.0;',
    '  for (int j = -1; j <= 1; j++)',
    '  for (int i = -1; i <= 1; i++) {',
    '    vec2 g = vec2(float(i), float(j));',
    '    vec2 r = g + hash22(n + g) - f;',
    '    float d = dot(r, r);',
    '    if (d < md) { md = d; mr = r; mg = g; }',
    '  }',
    '  md = 8.0;',
    '  for (int j = -2; j <= 2; j++)',
    '  for (int i = -2; i <= 2; i++) {',
    '    vec2 g = mg + vec2(float(i), float(j));',
    '    vec2 r = g + hash22(n + g) - f;',
    '    if (dot(mr - r, mr - r) > 0.00001)',
    '      md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));',
    '  }',
    '  return vec2(md, hash12(n + mg));',
    '}',

    // shade of the piece only (cheaper; used for the rays)
    'float pieceShade(vec2 x) {',
    '  vec2 n = floor(x), f = fract(x);',
    '  float md = 8.0; vec2 id = n;',
    '  for (int j = -1; j <= 1; j++)',
    '  for (int i = -1; i <= 1; i++) {',
    '    vec2 g = vec2(float(i), float(j));',
    '    vec2 r = g + hash22(n + g) - f;',
    '    float d = dot(r, r);',
    '    if (d < md) { md = d; id = n + g; }',
    '  }',
    '  return hash12(id);',
    '}',

    // sunlight behind the glass, with slow passing clouds
    'float sun(vec2 p, float t) {',
    '  return 0.45 + 0.9 * fbm(p * 1.6 + vec2(0.05 * t, 0.017 * t));',
    '}',

    // pointed (gothic) arch window: negative inside
    'float arch(vec2 p, float cx, float w, float yb, float ys) {',
    '  float hw = 0.5 * w;',
    '  float dx = abs(p.x - cx) - hw;',
    '  if (p.y < ys) return max(dx, yb - p.y);',
    '  float a = max(length(p - vec2(cx + hw, ys)), length(p - vec2(cx - hw, ys))) - w;',
    '  return max(a, dx);',
    '}',

    // ---- the scene: a side wall of windows running away from us ----
    // Each pixel is traced onto a wall at x = -WALL (camera at the origin,
    // turned a little away from the wall). Windows repeat along the wall.
    'const float WALL = 3.0;',              // how far the wall is from us
    'const float YB = -1.4;',               // window bottom
    'const float YS = 1.7;',                // where the pointed arch starts
    // first window position and spacing: worked out in main() so the row
    // always runs from the left edge to the right edge of the screen
    'float Z0, SPACING, WW;',
    'const float GLASS = 0.6;',             // window width, as a share of the spacing
    'float CA, SA, FOC;',

    // wall coordinates (depth, height) seen through screen point p
    'bool wallHit(vec2 p, out vec2 w) {',
    '  float rx = p.x * CA + FOC * SA;',
    '  float rz = -p.x * SA + FOC * CA;',
    '  if (rx > -1e-3) return false;',
    '  float t = -WALL / rx;',
    '  w = vec2(rz * t, p.y * t);',
    '  return true;',
    '}',

    // distance to the nearest window (negative inside); local = position inside it
    'float windowAt(vec2 w, out vec2 local, out float k) {',
    '  float z = w.x - Z0;',
    '  k = floor(z / SPACING);',
    '  local = vec2(z - (k + 0.5) * SPACING, w.y);',
    '  if (k < 0.0 || k >= uCount) return 1.0;',                  // only uCount windows
    '  return arch(local, 0.0, WW, YB, YS);',
    '}',

    // lit glass with lead lines and bars; fw = how big one pixel is, in glass pieces
    'float wallGlass(vec2 local, float k, float t, float fw) {',
    '  vec2 v = voronoi(local * uCells * 0.6 + k * 37.0);',
    '  float lead = smoothstep(0.035, 0.08, v.x);',
    '  lead *= smoothstep(0.012, 0.022, abs(local.x));',                      // middle bar
    '  float hb = abs(fract((local.y - YB) / 0.32 + 0.5) - 0.5) * 0.32;',
    '  lead *= smoothstep(0.008, 0.016, hb);',                                 // cross bars
    '  lead = mix(lead, 1.0, 0.15);',                                          // light bleeds over the lead
    '  float shade = 0.25 + 0.75 * v.y;',
    // a ring-and-petal medallion in each panel, for an ornate look
    '  vec2 pc = vec2(sign(local.x) * WW * 0.25, YB + (floor((local.y - YB) / 0.32) + 0.5) * 0.32);',
    '  vec2 dp = local - pc;',
    '  float orn = 0.5 + 0.5 * cos(length(dp) / 0.16 * 12.0 + 0.9 * cos(atan(dp.y, dp.x) * 6.0));',
    '  shade = mix(shade, shade * (0.35 + 1.0 * orn), 0.65);',
    '  float glint = smoothstep(0.82, 1.0, v.y) * (0.5 + 0.5 * sin(t * (0.8 + 2.0 * v.y) + v.y * 60.0));',
    '  shade += 1.5 * glint;',                                               // sparkling pieces
    // far away the pieces get smaller than a pixel: fade to an even glow
    '  float far = smoothstep(0.15, 0.7, fw);',
    '  lead = mix(lead, 0.7, far);',
    '  shade = mix(shade, 0.62, far);',
    '  return shade * lead * sun(local + vec2(k * 1.7, 0.0), t);',
    '}',

    // soft discs of out-of-focus light (bokeh), drifting and twinkling
    'float bokeh(vec2 p, float scale, float t, float seed) {',
    '  vec2 q = p * scale + vec2(0.04, 0.015) * t;',
    '  vec2 cell = floor(q);',
    '  float acc = 0.0;',
    '  for (int j = -1; j <= 1; j++)',
    '  for (int i = -1; i <= 1; i++) {',
    '    vec2 g = cell + vec2(float(i), float(j));',
    '    float h = hash12(g + seed);',
    '    if (h < 0.72) continue;',
    '    vec2 ctr = g + hash22(g + seed * 3.1);',
    '    float r = 0.18 + 0.32 * hash12(g * 1.7 + seed);',
    '    float d = length(q - ctr);',
    '    float disc = smoothstep(r, r * 0.8, d);',
    '    float ring = smoothstep(r * 0.55, r * 0.95, d) * disc;',      // brighter rim, like a lens
    '    float tw = 0.55 + 0.45 * sin(t * (0.3 + h) + h * 20.0);',
    '    acc += (0.45 * disc + 0.55 * ring) * tw * (h - 0.72) * 3.6;',
    '  }',
    '  return acc;',
    '}',

    'void main() {',
    '  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uUnit;',
    '  float t = uTime;',
    '  float c;',

    '  if (uStill > 0.5) {',
    // close-up of the glass, for the top bar and footer
    '    vec2 p = uv * 0.6 + uShift;',
    '    vec2 v = voronoi(p * uCells + 111.0);',
    '    c = (0.25 + 0.75 * v.y) * sun(p, 12.0) * smoothstep(0.035, 0.08, v.x) * 1.2;',
    '    float s = dot(uv, vec2(0.8, 0.6));',
    '    c *= 0.75 + 0.35 * vnoise(vec2(s * 14.0, 2.0));',
    '  } else {',
    '    vec2 p = uv;',
    '    float R = 0.5 * uRes.x / uUnit;',
    // camera: the wall vanishes towards a point right of centre
    '    FOC = 0.9;',
    '    float vpx = 1.6 * R + 0.15;',                                     // off screen to the right
    '    float a = atan(-vpx / FOC);',
    '    CA = cos(a); SA = sin(a);',
    '    p.y -= 0.12;',                                                         // look slightly upwards

    // dark nave, a little haze towards the far end
    '    c = 0.03 + 0.06 * exp(-length((p - vec2(vpx, 0.0)) * vec2(1.0, 2.5)) * 2.5);',

    // spread the windows from the left edge to near the right edge
    '    vec2 wl, wr;',
    '    wallHit(vec2(-1.45 * R, 0.0), wl);',
    '    wallHit(vec2(0.97 * R, 0.0), wr);',
    '    SPACING = (wr.x - wl.x) / uCount;',
    '    Z0 = wl.x;',
    '    WW = GLASS * SPACING;',

    '    vec2 w;',
    '    bool onWall = wallHit(p, w);',
    '    float sd = 1.0;',
    '    if (onWall) {',
    '      vec2 local; float k;',
    '      sd = windowAt(w, local, k);',
    '      float fog = 1.0 / (1.0 + 0.12 * max(w.x, 0.0));',
    '      if (sd < 0.0) {',
    '        float fw = length(fwidth(w)) * uCells * 0.6;',
    '        c = mix(c, wallGlass(local, k, t, fw) * 2.0 * fog, smoothstep(24.0, 10.0, w.x));',
    '      } else {',
    '        float stone = 0.035 + 0.04 * fbm(w * vec2(3.0, 3.0));',
    '        stone += 0.7 * exp(-sd * 3.5) * fog;',                            // big glow around each window
    '        stone = mix(stone, 0.11 * fog, smoothstep(0.07, 0.05, sd));',     // stone frame
    '        c = mix(c, stone, smoothstep(20.0, 6.0, w.x));',                  // far wall fades into haze
    '      }',
    '    }',

    // rays: walk from this pixel towards the light; add up the glass on the way
    '    float L = -R;',
    '    vec2 lp = vec2(L - 0.9 + 0.1 * sin(t * 0.05), 0.75 + 0.06 * sin(t * 0.07));',
    '    float acc = 0.0, wsum = 0.0;',
    '    float jit = hash12(gl_FragCoord.xy);',                                // hides the steps between samples
    '    for (int i = 1; i <= 32; i++) {',
    '      float f = (float(i) - jit) / 32.0 * 0.95;',
    '      vec2 q = mix(p, lp, f);',
    '      float wgt = exp(-f * 2.2);',
    '      vec2 wq;',
    '      if (wallHit(q, wq)) {',
    '        vec2 lq; float kq;',
    '        if (windowAt(wq, lq, kq) < 0.0)',
    '          acc += (0.25 + 0.75 * pieceShade(lq * uCells * 0.6 + kq * 37.0))',
    '                 * sun(lq + vec2(kq * 1.7, 0.0), t) * wgt / (1.0 + 0.12 * max(wq.x, 0.0));',
    '      }',
    '      wsum += wgt;',
    '    }',
    '    float rays = acc / wsum;',
    // streaks fanning out from the light, slowly shimmering
    '    vec2 dl = p - lp;',
    '    float ang = atan(dl.y, dl.x);',
    // two layers of streaks: broad beams and fine bright threads
    '    float broad = smoothstep(0.4, 0.9, vnoise(vec2(ang * 55.0, t * 0.12)));',
    '    float fine = smoothstep(0.55, 0.95, vnoise(vec2(ang * 260.0 + 5.0, t * 0.3)));',
    '    float raysOut = rays * (0.08 + 1.6 * broad + 1.0 * fine);',
    // the light washes over everything, windows included
    '    c += raysOut * uRays * (sd > 0.0 ? 1.0 : 0.6);',
    '    c += rays * 0.15;',                                                     // veil of light
    // bokeh: mostly in the beams, plus a cluster up high on the right
    '    float bk = bokeh(p, 7.0, t, 1.0) + 0.7 * bokeh(p, 13.0, t, 2.0) + 0.5 * bokeh(p, 24.0, t, 3.0);',
    '    float cluster = exp(-length((p - vec2(0.45 * R, 0.32)) * vec2(1.0, 1.6)) * 2.2);',
    '    c += bk * (0.03 + 1.6 * rays + 1.0 * cluster);',

    // dust floating in the light
    '    vec2 mp = p * 18.0 + vec2(0.03 * t, -0.05 * t);',
    '    vec2 mc = floor(mp);',
    '    float h = hash12(mc);',
    '    float md = length(fract(mp) - (0.2 + 0.6 * hash22(mc + 7.0)));',
    '    float twinkle = 0.5 + 0.5 * sin(t * (0.5 + h) + h * 30.0);',
    '    c += step(0.6, h) * smoothstep(0.08, 0.0, md) * twinkle * (rays * 3.0 + 0.1);',
    '  }',

    '  c = pow(1.0 - exp(-c * 1.5), 1.35);',  // soften the brightest parts, deepen the darks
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
    gl.uniform1f(gl.getUniformLocation(prog, 'uCells'), CELLS);
    gl.uniform1f(gl.getUniformLocation(prog, 'uCount'), WINDOWS);
    gl.uniform1f(gl.getUniformLocation(prog, 'uRays'), RAYS);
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
      // the home scene is sized by its height (phones see a cropped view);
      // the strips by the window, so the glass pieces match across pages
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
