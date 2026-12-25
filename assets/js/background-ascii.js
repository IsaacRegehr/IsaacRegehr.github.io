// Stained glass windows drawn in text characters, on black.
// Home page: a row of windows on a wall that runs away from us, with light
// coming through. Top bar and footer: a still diamond-pane pattern.
(function () {
  // ---- knobs ----
  var SPEED = 1.0;     // how fast the light moves
  var WINDOWS = 5;     // how many windows
  var RAYS = 1.0;      // how bright the light rays are
  var FPS = 20;        // frames per second (text looks fine slow)

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FONT = '"IBM Plex Mono", Menlo, Consolas, monospace';   // same as the site's text

  // ---- small helpers ----
  function hash(x, y) {
    var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function noise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  // greys for the text, darkest to brightest
  var GREYS = ['#3a3a3a', '#5a5a5a', '#7d7d7d', '#a3a3a3', '#cfcfcf', '#f2f2f2'];

  // ---- the home scene ----
  // Screen point p (y up, 1 unit = the height) is traced onto a wall
  // at x = -WALL. Windows repeat along the wall.
  var WALL = 3.0, YB = -1.4, YS = 1.7, GLASS = 0.6, BAR = 0.9, FOC = 0.9;

  function Scene(R) {
    var vpx = 1.6 * R + 0.15;            // vanishing point, off screen right
    var a = Math.atan(-vpx / FOC);
    this.CA = Math.cos(a); this.SA = Math.sin(a);
    var wl = this.hit(-1.45 * R, 0), wr = this.hit(0.97 * R, 0);
    this.SPACING = (wr[0] - wl[0]) / WINDOWS;
    this.Z0 = wl[0];
    this.WW = GLASS * this.SPACING;
  }
  // wall position (depth, height, scale) seen through screen point (x, y)
  Scene.prototype.hit = function (x, y) {
    var rx = x * this.CA + FOC * this.SA;
    if (rx > -1e-3) return null;
    var t = -WALL / rx;
    return [(-x * this.SA + FOC * this.CA) * t, y * t, t];
  };
  // pointed arch: negative inside
  function arch(x, y, w) {
    var hw = 0.5 * w, dx = Math.abs(x) - hw;
    if (y < YS) return Math.max(dx, YB - y);
    var a = Math.max(Math.hypot(x - hw, y - YS), Math.hypot(x + hw, y - YS)) - w;
    return Math.max(a, dx);
  }
  // info about screen point (x, y): sd = window edge (negative inside),
  // mx = middle bar, bar = cross bars (each changes sign where its line is)
  Scene.prototype.at = function (x, y) {
    var w = this.hit(x, y);
    if (!w) return null;
    var z = w[0] - this.Z0, k = Math.floor(z / this.SPACING);
    if (k < 0 || k >= WINDOWS) return { sd: 1, depth: w[0], k: k };
    var lx = z - (k + 0.5) * this.SPACING, ly = w[1];
    return {
      sd: arch(lx, ly, this.WW), mx: lx,
      bar: ly < YS ? Math.sin(Math.PI * (ly - YB) / BAR) : 1,
      depth: w[0], k: k, lx: lx, ly: ly
    };
  };

  // which character draws a line through a cell, from the line's slope
  function slopeChar(gx, gy) {
    var ang = Math.atan2(Math.abs(gx), Math.abs(gy)) * 180 / Math.PI;  // 0 = flat line
    if (ang < 22) return '-';
    if (ang > 68) return '|';
    return (gx * gy > 0) ? '\\' : '/';
  }

  var RAMP_GLASS = '   ..:-';
  var RAMP_RAY = '   ..';

  function drawHome(g, cols, rows, cw, ch, unit, t) {
    var H = rows * ch, W = cols * cw;
    var R = 0.5 * W / unit;
    var sc = new Scene(R);
    var ex = cw / unit, ey = ch / unit;                   // one cell, in scene units
    // the light: up and left of the screen, swaying slowly
    var lpx = -R - 0.9 + 0.15 * Math.sin(t * 0.13), lpy = 0.75 + 0.1 * Math.sin(t * 0.09);
    var out = [];
    for (var j = 0; j < rows; j++) {
      var y = (H * 0.5 - (j + 0.5) * ch) / unit - 0.12;
      for (var i = 0; i < cols; i++) {
        var x = ((i + 0.5) * cw - W * 0.5) / unit;
        var c = ' ', lvl = 0;
        var s = sc.at(x, y);
        if (s && s.sd < 1) {
          var fog = 1 / (1 + 0.12 * Math.max(s.depth, 0));
          // a line crosses this cell if its value changes sign between the corners
          var c1 = sc.at(x - ex / 2, y - ey / 2), c2 = sc.at(x + ex / 2, y - ey / 2),
              c3 = sc.at(x - ex / 2, y + ey / 2), c4 = sc.at(x + ex / 2, y + ey / 2);
          var line = null;
          if (c1 && c2 && c3 && c4) {
            var fams = s.sd < 0 ? ['sd', 'mx', 'bar'] : ['sd'];
            for (var m = 0; m < fams.length && !line; m++) {
              var f = fams[m], v1 = c1[f], v2 = c2[f], v3 = c3[f], v4 = c4[f];
              if (f !== 'sd' && (c1.k !== s.k || c4.k !== s.k)) continue;
              var lo = Math.min(v1, v2, v3, v4), hi = Math.max(v1, v2, v3, v4);
              if (lo < 0 && hi > 0) {
                var gx = ((v2 + v4) - (v1 + v3)) / (2 * ex), gy = ((v3 + v4) - (v1 + v2)) / (2 * ey);
                // where the line crosses, up or down from the cell's middle, in cells
                var off = gy ? -((v1 + v2 + v3 + v4) / 4) / gy / ey : 0;
                line = [gx, gy, off, f === 'sd' ? 5 : 4];
              }
            }
          }
          if (line) {
            c = slopeChar(line[0], line[1]);
            // flat lines: sit the dash low, middle or high, so slopes step smoothly
            if (c === '-') c = line[2] < -0.2 ? '_' : line[2] > 0.25 ? '\u203e' : '-';
            lvl = Math.max(1, Math.round(line[3] * fog));
          } else if (s.sd < 0) {
            // glass: light that drifts across the panes
            var b = 0.1 + 0.8 * noise(s.lx * 3 + s.k * 7.3 + t * 0.05, s.ly * 2 - t * 0.08);
            b *= 0.6 + 0.4 * fog;
            b += 0.15 * (hash(i, j) - 0.5);
            c = RAMP_GLASS.charAt(Math.max(0, Math.min(RAMP_GLASS.length - 1, Math.floor(b * RAMP_GLASS.length))));
            lvl = Math.max(1, Math.round(3 * fog));
          }
        }
        if (c === ' ') {
          // light rays: walk back towards the light and see if we pass a window
          var dx = lpx - x, dy = lpy - y, dl = Math.hypot(dx, dy);
          dx /= dl; dy /= dl;
          var acc = 0, jit = hash(i * 0.37, j * 0.71);
          for (var n = 0; n < 8; n++) {
            var f = (n + jit) / 8 * 0.95;
            var q = sc.at(x + dx * f, y + dy * f);
            if (q && q.sd < 0) acc += Math.exp(-f * 2.2);
          }
          if (acc > 0) {
            var angle = Math.atan2(dy, dx);
            var streak = noise(angle * 40 + t * 0.15, t * 0.03);
            var r = RAYS * acc / 8 * 2.2 * (0.3 + 0.9 * streak);
            r += 0.12 * (hash(i + 0.5, j + 0.5) - 0.5);
            var ri = Math.floor(r * RAMP_RAY.length);
            if (ri > 0) { c = RAMP_RAY.charAt(Math.min(RAMP_RAY.length - 1, ri)); lvl = r > 0.7 ? 2 : 1; }
          }
        }
        out.push(c, lvl);
      }
    }
    return out;
  }

  // ---- the strips: still diamond panes ----
  function drawStrip(g, cols, rows, shift) {
    var P = 6, out = [];
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var a = i + j + shift * 3, b = i - j + shift * 5;
        var ma = ((a % P) + P) % P, mb = ((b % P) + P) % P;
        var c = ' ', lvl = 0;
        if (ma === 0 && mb === 0) { c = 'x'; lvl = 3; }
        else if (ma === 0) { c = '/'; lvl = 2; }
        else if (mb === 0) { c = '\\'; lvl = 2; }
        else {
          var pane = hash(Math.floor(a / P), Math.floor(b / P));
          var v = pane * 0.8 + 0.3 * hash(i, j);
          c = v > 0.75 ? ':' : v > 0.45 ? '.' : ' ';
          lvl = 1;
        }
        out.push(c, lvl);
      }
    }
    return out;
  }

  function start(canvas) {
    // Pin the canvas to the box it sits in, and size it from that box.
    var box = canvas.parentElement;
    canvas.style.cssText += ';position:absolute;top:0;left:0;width:100%;height:100%;display:block;z-index:-1;background:#000;';
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    box.style.isolation = 'isolate';

    var g = canvas.getContext('2d');
    if (!g) return;
    var still = canvas.hasAttribute('data-still');
    var moving = !still && !reduceMotion;
    var shift = parseFloat(canvas.getAttribute('data-shift') || '0');
    var offset = still ? 12 : Math.random() * 1000;
    var cols, rows, cw, ch, W, H;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = box.clientWidth; H = box.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // text size: about 60 rows on the home page, small text on the strips
      var size = still ? 11 : Math.max(10, Math.min(16, Math.round(H / 60)));
      g.font = size + 'px ' + FONT;
      g.textBaseline = 'top';
      cw = g.measureText('M').width;
      ch = Math.round(size * 1.2);
      cols = Math.ceil(W / cw) + 1;
      rows = Math.ceil(H / ch) + 1;
    }

    function paint(t) {
      resize();
      var cells = still ? drawStrip(g, cols, rows, shift) : drawHome(g, cols, rows, cw, ch, H, t);
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      // one string per row and grey level: few draw calls
      for (var j = 0; j < rows; j++) {
        for (var l = 1; l < GREYS.length; l++) {
          var line = '', any = false;
          for (var i = 0; i < cols; i++) {
            var k = (j * cols + i) * 2;
            if (cells[k + 1] === l) { line += cells[k]; any = true; } else line += ' ';
          }
          if (any) { g.fillStyle = GREYS[l]; g.fillText(line, 0, j * ch); }
        }
      }
    }

    var last = -1e9;
    function frame(ms) {
      if (ms - last >= 1000 / FPS) { last = ms; paint(offset + ms / 1000 * SPEED); }
      if (moving) requestAnimationFrame(frame);
    }

    canvas.classList.add('is-live');
    paint(offset);
    // redraw once the web font has loaded, so the strips use it too
    if (document.fonts) document.fonts.ready.then(function () { paint(offset); });
    if (moving) requestAnimationFrame(frame);
    else window.addEventListener('resize', function () { paint(offset); });
  }

  var canvases = document.querySelectorAll('canvas.bg-canvas');
  for (var i = 0; i < canvases.length; i++) start(canvases[i]);
})();
