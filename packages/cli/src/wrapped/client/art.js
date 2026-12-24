// art: the frosted world. Snow scenes, the 2026 hero, and
// the two grain layers. Every asset is optional; each has a fallback drawn here.

/* ── images ───────────────────────────────────────────────────────────── */
var imgCache = {};
/** Loads an embedded asset as an Image (cached); cb(img|null). */
function loadImg(key, cb) {
  var src = ASSET[key];
  if (!src) { cb(null); return; }
  var c = imgCache[key];
  if (c && c.failed) { cb(null); return; }
  if (c && c.ok) { cb(c.img); return; }
  if (c) { c.waiters.push(cb); return; }
  c = imgCache[key] = { img: new Image(), ok: false, waiters: [cb] };
  c.img.decoding = 'async';
  c.img.onload = function () { c.ok = true; c.waiters.splice(0).forEach(function (f) { f(c.img); }); };
  c.img.onerror = function () { c.failed = true; c.waiters.splice(0).forEach(function (f) { f(null); }); };
  c.img.src = src;
}
function isDark() { return root.getAttribute('data-theme') === 'dark'; }

/* ── grain: layer 1, a fixed stipple tile over everything ─────────────── */
var grainTile = null; // a canvas, for the share images and the per-image stipple
(function () {
  function procedural() {
    // a stipple with a minimum spacing (a cheap blue-noise): dark and light specks on transparent
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d'), r = rng(2026), grid = {}, n = 0;
    for (var tries = 0; tries < 9000 && n < 2600; tries++) {
      var x = r() * 256, y = r() * 256, k = Math.floor(x / 4) + ',' + Math.floor(y / 4);
      if (grid[k]) continue; grid[k] = 1; n++;
      g.fillStyle = r() < .55 ? 'rgba(0,0,0,' + (.25 + r() * .35) + ')' : 'rgba(255,255,255,' + (.3 + r() * .4) + ')';
      g.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    }
    return c;
  }
  var gr = document.getElementById('grain');
  loadImg('grain-tile', function (img) {
    var c = procedural();
    if (img) { c = document.createElement('canvas'); c.width = img.naturalWidth || 256; c.height = img.naturalHeight || 256; c.getContext('2d').drawImage(img, 0, 0); }
    grainTile = c;
    gr.style.backgroundImage = 'url(' + (ASSET['grain-tile'] || c.toDataURL('image/png')) + ')';
  });
})();

// The same snowbank runs through the story and the exports. Move the camera
// with CSS rather than rasterising a new canvas on every chapter change.
var sceneBox = document.getElementById('scene'), landscape = el('img', 'landscape');
landscape.alt = '';
sceneBox.appendChild(landscape);
function snowKey(dark) { return dark ? 'snow-night' : 'snow-light'; }
function emblemKey(dark) { return (dark ? 'night-' : '') + 'emblem-' + pr.id.replace(/_/g, '-'); }
function rethemeScene() {
  var src = ASSET[snowKey(isDark())];
  if (src) landscape.src = src;
  landscape.hidden = !src;
  var guide = ASSET[isDark() ? 'night-guide' : 'guide'];
  if (guide) root.style.setProperty('--guide', 'url(' + guide + ')');
}
function setScene(key, o) {
  sceneBox.dataset.sky = key || 'quiet';
  landscape.classList.toggle('mirror', !!o.cls);
}

/* ── the 2026 hero ────────────────────────────────────────────────────── */
/** The sculpted year: the glass asset for the theme, with a light sweep masked to the glass. */
function Hero() {
  var box = el('div', 'hero'), sweep = el('div', 'sweep'), img = el('img');
  img.alt = YEAR; img.decoding = 'async';
  function paint() {
    var key = isDark() ? 'hero-2026-dark' : 'hero-2026-light', src = YEAR === '2026' ? ASSET[key] : null;
    Array.prototype.slice.call(box.childNodes).forEach(function (c) { if (c !== api.keep) box.removeChild(c); });
    if (src) {
      img.src = src; box.appendChild(img);
      sweep.style.webkitMaskImage = sweep.style.maskImage = 'url(' + src + ')';
      box.appendChild(sweep); box.classList.remove('fb');
    } else { box.classList.add('fb'); box.appendChild(el('span', 'hero-text', YEAR)); }
  }
  var api = { el: box, paint: paint, keep: null };
  paint();
  return api;
}

/* ── frost specks: layer 2, sparse soft dots drifting very slowly (snowfall when asked) ── */
var Specks = (function () {
  var cv = document.getElementById('specks'), g = null, w = 0, h = 0, dots = [], snow = 0, target = 0, r = rng(7);
  function size() {
    var b = cv.parentNode.getBoundingClientRect(); w = b.width; h = b.height;
    g = fitCanvas(cv, w, h);
  }
  function spawn(top) { return { x: r() * w, y: top ? -10 : r() * h, s: .6 + r() * 1.4, v: .05 + r() * .12, ph: r() * 6.28, a: .25 + r() * .5 }; }
  var acc = 0;
  function frame(now, dt) {
    if (!g) return;
    // the specks drift a fraction of a pixel a frame: 30 fps is indistinguishable and halves the canvas uploads
    acc += dt; if (acc < 30 && snow < .05 && target < .05) return;
    dt = acc; acc = 0;
    snow += (target - snow) * Math.min(1, dt / 600);
    g.clearRect(0, 0, w, h);
    var want = Math.round(46 + snow * 120);
    while (dots.length < want) dots.push(spawn(dots.length > 46));
    if (dots.length > want + 8) dots.length = want;
    var dark = isDark(), col = dark ? '238,240,255' : '120,132,190', fall = .012 + snow * .05;
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      d.y += (d.v * .35 + fall * d.s) * dt * .06;
      d.x += Math.sin(now / 2400 + d.ph) * .05 * (dt / 16.7);
      if (d.y > h + 6) { dots[i] = spawn(true); continue; }
      var a = d.a * (dark ? .7 : .38) * (.6 + .4 * Math.sin(now / 1300 + d.ph * 3));
      g.fillStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(d.x, d.y, d.s * (1 + snow * .5), 0, 6.2832); g.fill();
    }
  }
  var staticPaint = null;
  function repaint() {
    if (!reduced || !g || staticPaint) return;
    staticPaint = Loop.add(function () { staticPaint = null; snow = target; frame(0, 0); return false; });
  }
  function resize() { size(); repaint(); }
  return {
    start: function () { resize(); window.addEventListener('resize', resize); if (!reduced) Loop.add(frame); },
    snow: function (v) { target = v; repaint(); },
    repaint: repaint
  };
})();
