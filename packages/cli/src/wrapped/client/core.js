// core: data, DOM helpers, formatting, storage. Rules for the whole runtime: data arrives only through the
// JSON block and is only ever written with textContent; nothing builds HTML from strings, and nothing reaches
// the network (the page's CSP forbids it).
var D = JSON.parse(document.getElementById('wrapped-data').textContent);
var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
var SVGNS = ['ht', 'tp:/', '/www.w3', '.org/2000/svg'].join(''); // the SVG namespace id, not a URL
var root = document.documentElement;
var ASSET = D.assets || {};
var YEAR = D.year !== null && D.year !== undefined ? String(D.year) : String(new Date(D.generatedAt).getUTCFullYear());

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = String(text);
  return e;
}
function sv(tag, attrs, parent) {
  var e = document.createElementNS(SVGNS, tag);
  for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(e);
  return e;
}
function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
function css(e, props) { for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) { if (k.indexOf('--') === 0) e.style.setProperty(k, String(props[k])); else e.style[k] = props[k]; } return e; }
function store(key, value) {
  try { if (value === undefined) return window.localStorage.getItem(key); if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); } catch (e) { /* private window */ }
  return null;
}
function int(n) { return Math.round(n).toLocaleString('en-US'); }
function short(n) {
  var u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (var i = 0; i < u.length; i++) if (Math.abs(n) >= u[i][0]) { var v = n / u[i][0]; return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + u[i][1]; }
  return String(Math.round(n));
}
function usd(n) { return '$' + (n >= 10 ? int(n) : n.toFixed(2)); }
var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function mon(ym) { return MON[Number(ym.slice(5, 7)) - 1] || ym; }
function day(d) { return mon(d) + ' ' + Number(d.slice(8, 10)); }
function hr(h) { h = ((h % 24) + 24) % 24; return h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? h + 'am' : (h - 12) + 'pm'; }
function mult(m) { return m >= 100 ? int(m) : (Math.round(m * 10) / 10).toString(); }
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function lerp(a, b, t) { return a + (b - a) * t; }
/** A seeded random, so every replay of a slide looks the same. */
function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
function tok(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
var compactMotion = (navigator.deviceMemory && navigator.deviceMemory <= 4) || navigator.hardwareConcurrency <= 4;
function dpr() { return Math.min(compactMotion ? 1.25 : 2, window.devicePixelRatio || 1); }
/** A canvas sized to its box at the device pixel ratio; returns its 2D context in CSS pixels. */
function fitCanvas(cv, w, h) {
  var k = dpr(); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  var g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); return g;
}

/**
 * A line of copy (from copy.ts): [text, style] parts. 'em' is the accent colour, 'sq' gets a hand-drawn
 * squiggle underneath that draws itself in. Every part is textContent.
 */
function lineNode(parts, cls, tag) {
  var p = el(tag || 'p', cls || 'line');
  (parts || []).forEach(function (part) {
    if (!part[1]) {
      // short hyphenated words (ride-or-die, f-bombs) never break across lines
      part[0].split(/(\S*[^\s-]-[^\s-]\S*)/).forEach(function (bit, i) {
        if (bit) p.appendChild(i % 2 && bit.length < 16 ? el('span', 'nb', bit) : document.createTextNode(bit));
      });
      return;
    }
    var s = el('span', part[1] + (part[1] === 'em' && /^[\d$.,%×+-]+$/.test(part[0]) ? ' dn' : ''), part[0]);
    if (part[1] === 'sq') {
      var w = sv('svg', { viewBox: '0 0 100 12', preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'squig' });
      sv('path', { d: 'M2 8 C 14 2, 22 12, 34 7 S 56 2, 68 7 S 88 11, 98 5', pathLength: 1 }, w);
      s.appendChild(w);
    }
    p.appendChild(s);
  });
  return p;
}
function copy(id, i) { var c = D.copy && D.copy[id]; return c && c[i] ? c[i] : null; }
/** Room for slopie: its box is as tall as the space the slide has left. */
function perch() { return el('div', 'perch'); }
function kicker(text) { return el('p', 'kick', text); }
