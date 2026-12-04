// art: the frosted world. Scenes (with a blue-hour version made on the fly for dark mode), the 2026 hero, and
// the two grain layers. Every asset is optional; each has a fallback drawn here.

/* ── images ───────────────────────────────────────────────────────────── */
var imgCache = {};
/** Loads an embedded asset as an Image (cached); cb(img|null). */
function loadImg(key, cb) {
  var src = ASSET[key];
  if (!src) { cb(null); return; }
  var c = imgCache[key];
  if (c && c.ok) { cb(c.img); return; }
  if (c) { c.waiters.push(cb); return; }
  c = imgCache[key] = { img: new Image(), ok: false, waiters: [cb] };
  c.img.decoding = 'async';
  c.img.onload = function () { c.ok = true; c.waiters.splice(0).forEach(function (f) { f(c.img); }); };
  c.img.onerror = function () { c.waiters.splice(0).forEach(function (f) { f(null); }); };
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

/** Rasterises an image into a canvas with the riso stipple pressed into it, so it sits in the paper, not on it. */
function stippled(img, w, h, strength) {
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  var g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  if (grainTile) {
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = strength === undefined ? .55 : strength;
    var p = g.createPattern(grainTile, 'repeat'); g.fillStyle = p;
    g.save(); g.scale(Math.max(1, w / 300), Math.max(1, w / 300)); g.fillRect(0, 0, w, h); g.restore();
  }
  return c;
}

/* ── scenes ───────────────────────────────────────────────────────────── */
/** Procedural stand-ins: soft bands of pastel light low in the frame (no asset needed). [colour, x%, y%, w%, h%] */
var SCENE_FALLBACK = {
  'scene-dawn': [['#ffd2b0', 60, 86, 90, 26], ['#f6b8c4', 30, 92, 80, 20], ['#bfd8ff', 50, 100, 120, 18]],
  'scene-sky': [['#bfd8ff', 30, 70, 90, 40], ['#f6b8c4', 80, 78, 60, 26], ['#ffd2b0', 60, 96, 120, 20]],
  'scene-noon': [['#ffe9b0', 50, 80, 110, 30], ['#bfebdd', 30, 96, 120, 18], ['#cdbdf6', 80, 90, 60, 20]],
  'scene-snowfield': [['#bfd8ff', 50, 92, 130, 22], ['#cdbdf6', 20, 86, 70, 18], ['#f6b8c4', 85, 88, 60, 16]],
  'scene-spotlight': [['#f6b8c4', 50, 84, 80, 30], ['#cdbdf6', 50, 60, 50, 60]],
  'scene-night': [['#6f63ff', 50, 88, 130, 28], ['#b9a8ff', 70, 68, 30, 18]],
  'scene-night-snow': [['#4c5bf0', 50, 92, 130, 26], ['#ff9ec7', 80, 90, 50, 16]]
};
function sceneFallback(key) {
  var d = el('div', 'scene-fb');
  var bands = SCENE_FALLBACK[key] || SCENE_FALLBACK['scene-sky'];
  d.style.background = bands.map(function (b) { return 'radial-gradient(' + b[3] + '% ' + b[4] + '% at ' + b[1] + '% ' + b[2] + '%, ' + rgba(b[0], .85) + ', ' + rgba(b[0], 0) + ' 70%)'; }).join(',');
  return d;
}
/**
 * Blue hour from a milky scene: the paper turns to night and every pastel becomes a glow, its hue pulled
 * into the blue → lavender → pink band. Computed once per scene at half size (the scenes are soft anyway).
 */
var nightCache = {}, nightJobs = {};
function nightCanvas(img) { var w = 360, h = Math.round(360 * img.naturalHeight / img.naturalWidth), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); return c; }
function nightPixels(p, from, to) {
  for (var i = from; i < to; i += 4) {
    var r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), ch = mx - mn;
    var hue = 0;
    if (ch > 0) hue = mx === r ? ((gg - b) / ch) % 6 : mx === gg ? (b - r) / ch + 2 : (r - gg) / ch + 4;
    hue = (hue * 60 + 360) % 360;
    var a = clamp((ch - .025) / .26, 0, 1), hh = 226 + ((hue + 150) % 360) / 360 * 84; // into 226..310: blue, lavender, a little pink
    var s = .62, l = .6 + a * .12;
    var q = l < .5 ? l * (1 + s) : l + s - l * s, pp = 2 * l - q, hk = hh / 360;
    p[i] = hue2(pp, q, hk + 1 / 3) * 255; p[i + 1] = hue2(pp, q, hk) * 255; p[i + 2] = hue2(pp, q, hk - 1 / 3) * 255; p[i + 3] = Math.pow(a, .9) * 190;
  }
}
function hue2(pp, q, t) { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < .5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; }
function nightOf(key, img) {
  if (nightCache[key]) return nightCache[key];
  var c = nightCanvas(img), g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height);
  nightPixels(im.data, 0, im.data.length);
  g.putImageData(im, 0, 0);
  return (nightCache[key] = c.toDataURL('image/png'));
}
/** The same, in idle slices of a few ms, encoded off the main thread: never a long task. */
function nightOfIdle(key, img, idle) {
  if (nightCache[key] || nightJobs[key]) return;
  nightJobs[key] = 1;
  var c = nightCanvas(img), g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), p = im.data, i = 0;
  function step(dl) {
    if (nightCache[key]) { delete nightJobs[key]; return; }
    var end = performance.now() + clamp(dl && dl.timeRemaining ? dl.timeRemaining() - 1 : 6, 3, 8);
    while (i < p.length && performance.now() < end) { var j = Math.min(p.length, i + 4 * 2048); nightPixels(p, i, j); i = j; }
    if (i < p.length) { idle(step); return; }
    g.putImageData(im, 0, 0);
    c.toBlob(function (b) { if (!nightCache[key]) nightCache[key] = b ? URL.createObjectURL(b) : c.toDataURL('image/png'); delete nightJobs[key]; }, 'image/png');
  }
  idle(step);
}

var sceneBox = document.getElementById('scene'), sceneKey = null, sceneOpts = null;
/** Cross-fades the card's scene. o: {night: true} keeps a night scene as is in both themes. */
function setScene(key, o) {
  o = o || {};
  var same = key === sceneKey && JSON.stringify(o) === JSON.stringify(sceneOpts || {});
  sceneKey = key; sceneOpts = o;
  if (same) return;
  var layer = el('div', 'scene-layer' + (o.cls ? ' ' + o.cls : ''));
  var old = Array.prototype.slice.call(sceneBox.children);
  function show() {
    sceneBox.appendChild(layer);
    anim(layer, [{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { feel: 'soft', dur: 1100 });
    old.forEach(function (x) { var a = anim(x, [{ opacity: 1 }, { opacity: 0 }], { dur: 700, easing: 'ease-in' }); if (a) a.onfinish = function () { x.remove(); }; else x.remove(); });
  }
  if (!key) { old.forEach(function (x) { x.remove(); }); return; }
  loadImg(key, function (img) {
    if (sceneKey !== key) return;
    var night = /night/.test(key);
    if (!img) layer.appendChild(sceneFallback(key));
    else {
      var im = el('img'); im.alt = ''; im.decoding = 'async';
      im.src = isDark() && !night ? nightOf(key, img) : ASSET[key];
      layer.appendChild(im);
    }
    layer.classList.toggle('is-night', night);
    show();
  });
}
/** Off the critical path: decode the next slide's scene (and its blue-hour version) while the browser is idle. */
function prewarmScene(key) {
  if (!key) return;
  var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 1); };
  idle(function () {
    loadImg(key, function (img) {
      if (!img) return;
      if (img.decode) img.decode().catch(function () { /* fine: it decodes on first paint */ });
      if (isDark() && !/night/.test(key)) nightOfIdle(key, img, idle);
    });
  });
}
/** Theme change: re-render the current scene in the other light. */
function rethemeScene() { var k = sceneKey, o = sceneOpts; sceneKey = null; setScene(k, o); }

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
