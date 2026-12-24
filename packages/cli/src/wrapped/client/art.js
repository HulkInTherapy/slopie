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
var sceneBox = document.getElementById('scene'), landscape = el('img', 'landscape'), dawn = el('i', 'sky dawn'), dusk = el('i', 'sky dusk');
var backdrop = window.innerWidth >= 700 ? el('img') : null; // the same snow beyond the card, on big screens
landscape.alt = '';
add(sceneBox, landscape, dawn, dusk);
if (backdrop) { backdrop.alt = ''; document.getElementById('backdrop').appendChild(backdrop); }
/** One walk through one day: k runs 0..1 over the chapters. The camera pans and the light turns with it. */
function walk(k) {
  var box = sceneBox.getBoundingClientRect(), room = Math.max(0, box.height * 1440 / 811 - box.width);
  landscape.style.transform = 'translateX(' + Math.round(-room * (.04 + .6 * k)) + 'px)';
  dawn.style.opacity = String(Math.max(0, 1 - 2.4 * k).toFixed(2));
  dusk.style.opacity = String(Math.max(0, 2.2 * k - 1.2).toFixed(2));
}
function snowKey(dark) { return dark ? 'snow-night' : 'snow-light'; }
function emblemKey(dark) { return (dark ? 'night-' : '') + 'emblem-' + pr.id.replace(/_/g, '-'); }
function rethemeScene() {
  var src = ASSET[snowKey(isDark())];
  if (src) { landscape.src = src; if (backdrop) backdrop.src = src; }
  landscape.hidden = !src;
}
/* ── the 2026 hero ────────────────────────────────────────────────────── */
/** The sculpted year: the frosted numerals for this theme. */
function Hero() {
  var box = el('div', 'hero'), img = el('img');
  img.alt = YEAR; img.decoding = 'async';
  function paint() {
    var key = isDark() ? 'hero-2026-dark' : 'hero-2026-light', src = YEAR === '2026' ? ASSET[key] : null;
    Array.prototype.slice.call(box.childNodes).forEach(function (c) { if (c !== api.keep) box.removeChild(c); });
    if (src) {
      img.src = src; box.appendChild(img);
      box.classList.remove('fb');
    } else { box.classList.add('fb'); box.appendChild(el('span', 'hero-text', YEAR)); }
  }
  var api = { el: box, paint: paint, keep: null };
  paint();
  return api;
}

// Paint once per size and theme. A compositor transform drifts the snow.
var Specks = (function () {
  var cv = document.getElementById('specks'), ready = false;
  function repaint() {
    if (!ready) return;
    var r = rng(7), w = cv.parentElement.clientWidth, h = cv.parentElement.clientHeight;
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = isDark() ? '#eef1ff' : '#91a4de';
    for (var i = 0; i < 76; i++) {
      g.globalAlpha = .11 + .43 * r();
      g.beginPath(); g.arc(w * r(), h * r(), .6 + r(), 0, 2*Math.PI); g.fill();
    }
  }
  return {
    start: function () { ready = true; repaint(); window.addEventListener('resize', repaint); },
    snow: function (v) { cv.classList.toggle('fall', v > 0); },
    repaint: repaint
  };
})();
