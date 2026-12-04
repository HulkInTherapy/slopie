// One companion moves between slides. Each figure clones the same SVG template and swaps expression groups.
// CSS animates the wrapper while the runtime handles blinking, pointer tracking and pokes.
var PROPS = { 'party-hat': ['prop-party-hat'], crown: ['prop-crown'], nightcap: ['prop-nightcap-cap', 'prop-nightcap-moon'], mug: ['prop-coffee-mug'],
  receipt: ['prop-long-receipt'], quill: ['prop-quill'], headphones: ['prop-headphones'], 'hard-hat': ['prop-hard-hat'], manager: ['prop-manager-clipboard', 'prop-manager-whistle'],
  monocle: ['prop-monocle'], trophy: ['prop-trophy'], selfie: ['prop-selfie'], winter: ['prop-winter-hat', 'prop-winter-scarf'], laptop: ['prop-laptop'], balloon: ['prop-heart-balloon'] };
var FXP = ['blush', 'sweat-drop', 'steam-puffs', 'zzz', 'sparkles'];
var POSE0 = { eyes: 'open', brows: 'neutral', mouth: 'smug', fx: ['blush'], prop: null };

/** A clone of the rig: {svg, set(pose), part(id)}. A pose is {eyes, brows, mouth, fx: [], prop, wave}; gaps take POSE0. */
function Figure(pose) {
  var svg = document.getElementById('rig').content.firstElementChild.cloneNode(true), P = {}, now = {};
  Array.prototype.forEach.call(svg.querySelectorAll('[data-p]'), function (g) { P[g.getAttribute('data-p')] = g; });
  function vis(id, on) { var g = P[id]; if (g) { if (on) g.removeAttribute('display'); else g.setAttribute('display', 'none'); } }
  function set(p) {
    p = p || {};
    ['eyes', 'brows', 'mouth'].forEach(function (k) {
      var v = p[k] || POSE0[k]; if (now[k] === v) return;
      if (now[k]) vis(k + '-' + now[k], false); else Object.keys(P).forEach(function (id) { if (id.indexOf(k + '-') === 0 && id !== 'eyes-layer') vis(id, false); });
      vis(k + '-' + v, true); now[k] = v;
    });
    var fx = p.fx || POSE0.fx, pr = p.prop || null; FXP.forEach(function (f) { vis(f, fx.indexOf(f) >= 0); });
    if (now.prop !== pr) { (PROPS[now.prop] || []).forEach(function (id) { vis(id, false); }); (PROPS[pr] || []).forEach(function (id) { vis(id, true); }); now.prop = pr; }
    svg.classList.toggle('waving', !!p.wave);
  }
  svg.setAttribute('aria-hidden', 'true');
  set(pose);
  return { svg: svg, set: set, part: function (id) { return P[id]; } };
}

var Buddy = (function () {
  var btn = el('button', 'buddy'), sh = el('i', 'b-sh'), fig = el('span', 'b-fig'), act = el('span', 'b-act'), F = Figure();
  btn.type = 'button'; btn.setAttribute('aria-label', 'slopie. poke it');
  add(act, F.svg); add(fig, act); add(btn, sh, fig);
  var base = POSE0, over = null, overT = 0, asleep = false, lastIn = performance.now(), blinkT = 0, last = '', taps = 0, tapT = 0, home = null, hopT = 0, hop = null;
  var eyes = F.part('eyes-layer'), ex = 0, ey = 0, tx = 0, ty = 0, follow = null;
  function paint() { var p = over || base; F.set(asleep && !over ? { eyes: 'sleepy', brows: p.brows, mouth: 'none', fx: ['zzz'].concat(p.fx || []), prop: p.prop } : p); }
  function play(frames, o) { return anim(act, frames, o); }
  function wob(degs, dur, delay) { play(degs.map(function (d) { return { rotate: d + 'deg' }; }), { dur: dur, delay: delay || 0, easing: 'ease-in-out', fill: 'none' }); }

  /* ── always-on life: a blink every 3–5 s (sometimes two), eyes on the pointer, a doze after 20 s ── */
  function shut(ms, then) { F.set(Object.assign({}, base, { eyes: 'blink' })); setTimeout(function () { paint(); if (then) then(); }, ms); }
  function blink() {
    clearTimeout(blinkT);
    if (reduced || document.hidden || btn.hidden || !home) return;
    blinkT = setTimeout(function () {
      if (!document.hidden && !over && !asleep && base.eyes === 'open') shut(110, Math.random() < .22 ? function () { setTimeout(function () { if (!over && !asleep) shut(100); }, 160); } : null);
      if (!asleep && performance.now() - lastIn > 20000 && btn.isConnected) sleep(true);
      blink();
    }, 3000 + Math.random() * 2000);
  }
  document.addEventListener('visibilitychange', blink);
  function sleep(on) {
    if (asleep === on) return;
    asleep = on; btn.classList.toggle('zz', on); paint();
    if (!on) play([{ transform: 'scale(1.06,.9)' }, { transform: 'translateY(-10%) scale(.96,1.06)' }, { transform: 'none' }], { dur: 420, easing: 'ease-out', fill: 'none' });
  }
  function input(e) {
    lastIn = performance.now();
    if (asleep) sleep(false);
    if (!e || e.type !== 'pointermove' || reduced) return;
    var r = btn.getBoundingClientRect(); if (!r.width) return;
    tx = clamp((e.clientX - r.left - r.width / 2) / 260, -1, 1) * 5; ty = clamp((e.clientY - r.top - r.height / 2) / 260, -1, 1) * 3.4;
    if (!follow) follow = Loop.add(look);
  }
  function look(n, dt) { // eased, and gone from the loop once the eyes arrive
    var k = Math.min(1, dt / 110), done; ex += (tx - ex) * k; ey += (ty - ey) * k;
    if ((done = Math.abs(tx - ex) < .04 && Math.abs(ty - ey) < .04)) { ex = tx; ey = ty; }
    eyes.setAttribute('transform', 'translate(' + ex.toFixed(2) + ' ' + ey.toFixed(2) + ')');
    if (done) { follow = null; return false; }
  }
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, input, { passive: true }); });

  /* ── poke: a boing and a reaction, never the same twice; 3 quick pokes = dizzy, 5 = the easter egg ── */
  var REACT = {
    giggle: [{ eyes: 'happy', mouth: 'grin' }, function () { wob([0, -7, 6, -4, 0], 620); }],
    blush: [{ eyes: 'happy', brows: 'raised', mouth: 'smile' }, function () { var b = F.part('blush'); if (b.animate) b.animate([{ opacity: 1 }, { opacity: .35 }, { opacity: 1 }], { duration: 900 }); }],
    spin: [{ eyes: 'wide', mouth: 'open', fx: [] }, function () { play([{ rotate: '0deg' }, { rotate: '360deg' }], { dur: 700, easing: FEEL.pop().easing, fill: 'none' }); }],
    heart: [{ eyes: 'heart', mouth: 'smile' }, function () { floatUp('heart'); }],
    sparkle: [{ eyes: 'star', mouth: 'grin', fx: ['sparkles'] }, function () { var b = btn.getBoundingClientRect(), c = card.getBoundingClientRect(); if (btn.closest('#card')) FX.sparkle(b.left - c.left + b.width / 2, b.top - c.top + b.height * .35, 14, { speed: 2.4, size: 5, ring: b.width * .3 }); }]
  };
  function hold(p, ms) { clearTimeout(overT); over = Object.assign({ prop: base.prop }, p); paint(); overT = setTimeout(function () { over = null; paint(); }, ms); }
  function floatUp(kind) {
    if (reduced) return;
    var h = el('i', 'b-pop ' + kind);
    sv('path', { d: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' }, sv('svg', { viewBox: '0 0 24 24' }, h));
    btn.appendChild(h);
    var a = anim(h, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'translate(-6px,-40%)', offset: .3 }, { opacity: 0, transform: 'translate(8px,-120%) scale(.9)' }], { dur: 1100, easing: 'ease-out' });
    if (a) a.onfinish = function () { h.remove(); }; else h.remove();
  }
  function boing() {
    play([{ transform: 'none' }, { transform: 'scale(1.18,.78)', offset: .18 }, { transform: 'translateY(-16%) scale(.88,1.14)', offset: .45 }, { transform: 'scale(1.07,.94)', offset: .72 }, { transform: 'scale(.98,1.02)', offset: .86 }, { transform: 'none' }], { dur: 640, easing: 'ease-out', fill: 'none' });
  }
  function poke() {
    input();
    var t = performance.now(); taps = t - tapT < 800 ? taps + 1 : 1; tapT = t;
    if (!reduced) boing();
    if (taps >= 5 && !reduced) { taps = 0; egg(); return; }
    if (taps === 3) { hold({ eyes: 'dizzy', brows: 'worried', mouth: 'worried', fx: [] }, 1500); if (!reduced) wob([0, -10, 9, -6, 3, 0], 900, 300); return; }
    var keys = Object.keys(REACT).filter(function (k) { return k !== last; });
    last = keys[Math.floor(Math.random() * keys.length)];
    hold(REACT[last][0], 1300); if (!reduced) REACT[last][1]();
  }
  function egg() {
    var bubble = el('div', 'say', D.eggs ? D.eggs.dizzy : 'stop it');
    btn.appendChild(bubble); pop(bubble, 250);
    hold({ eyes: 'dizzy', brows: 'worried', mouth: 'tongue-out', fx: ['sweat-drop'] }, 2600);
    play([{ rotate: '0deg' }, { rotate: '720deg' }], { dur: 1100, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'none' });
    chime(880);
    setTimeout(function () { bubble.remove(); }, 2600);
  }
  btn.addEventListener('click', function (e) { e.stopPropagation(); poke(); });
  btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  btn.addEventListener('pointerup', function () { btn.blur(); });

  /* ── per slide: spec {pose, at(hostRect, host) → {x, y, s}, delay, enter}, or null to leave ── */
  function show(spec, parent) {
    clearTimeout(overT); over = null;
    clearTimeout(hopT); if (hop) { hop.cancel(); hop = null; }
    var was = btn.isConnected && !btn.hidden && home;
    function land() {
      if (!spec) { btn.hidden = true; home = null; blink(); return; }
      btn.hidden = false;
      if (parent && btn.parentNode !== parent) parent.appendChild(btn);
      home = spec; place(); lastIn = performance.now(); // a new slide counts as something happening
      base = Object.assign({}, POSE0, spec.pose); paint();
      if (spec.enter) spec.enter();
      // the hop in: up from small, a stretch, a squash on landing
      play([{ opacity: 0, transform: 'translateY(34%) scale(.35)' }, { opacity: 1, transform: 'translateY(-14%) scale(.9,1.12)', offset: .42 }, { transform: 'scale(1.12,.86)', offset: .7 }, { transform: 'none' }], { dur: 540, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards', delay: spec.delay || 0 });
      anim(sh, [{ opacity: 0, transform: 'scaleX(.4)' }, { opacity: 1, transform: 'none' }], { dur: 460, delay: spec.delay || 0, fill: 'backwards' });
      blink();
    }
    // the hop out: a squash, then up and gone
    if (was && !reduced) { hop = play([{ transform: 'none' }, { transform: 'scale(1.14,.8)', offset: .4 }, { opacity: 0, transform: 'translateY(-26%) scale(.45)' }], { dur: 190, easing: 'ease-in', fill: 'forwards' }); hopT = setTimeout(function () { if (hop) { hop.cancel(); hop = null; } land(); }, 190); }
    else land();
  }
  function place() {
    if (!home || btn.hidden) return;
    var host = btn.parentNode, p = home.at(host.getBoundingClientRect(), host);
    css(btn, { left: Math.round(p.x) + 'px', top: Math.round(p.y) + 'px', width: Math.round(p.s) + 'px', height: Math.round(p.s) + 'px' });
  }
  window.addEventListener('resize', place);
  return {
    el: btn, show: show, boing: boing, pop: floatUp,
    /** A passing expression for `ms` (a slide's beat), with an optional move: 'boing' or {f: keyframes, o}. */
    react: function (p, ms, move) { hold(p, ms || 1400); if (reduced || !move) return; if (move === 'boing') boing(); else play(move.f, move.o); },
    pose: function (p) { base = Object.assign({}, POSE0, p); paint(); },
    say: function (text, ms, delay) {
      var b = el('div', 'say', text);
      setTimeout(function () { if (btn.hidden) return; btn.appendChild(b); pop(b, 0); setTimeout(function () { b.remove(); }, ms); }, delay || 0);
    }
  };
})();

/* ── spots, in host pixels ── */
/** A corner, clear of the header (top) and the footer's share pill (bottom), nudged by (dx, dy) of the host. */
function corner(where, size, dx, dy) {
  return function (r) {
    var s = size(r), x = where[1] === 'l' ? 14 : r.width - s - 14, y = where[0] === 't' ? 64 : r.height - s - 72;
    return { x: x + (dx || 0) * r.width, y: y + (dy || 0) * r.height, s: s };
  };
}
function sz(f, lo, hi) { return function (r) { return clamp(r.width * f, lo, hi); }; }
/** On an element: the figure's feet at (fx, fy) of its box. */
function onEl(e, fx, fy, size) {
  return function (r, host) { var b = layoutBox(e, host), s = size(r); return { x: b.x + b.w * fx - s / 2, y: b.y + b.h * fy - s * .82, s: s }; };
}
/** An element's layout box inside `host`, ignoring transforms (entrances are still running when it lands). */
function layoutBox(e, host) {
  var x = 0, y = 0, n = e;
  while (n && n !== host) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x: x, y: y, w: e.offsetWidth, h: e.offsetHeight };
}
/** A tiny static slopie (the muted sound toggle, the personality card's fallback). */
function miniFigure(pose, cls) { var f = Figure(pose); f.svg.setAttribute('class', 'fig' + (cls ? ' ' + cls : '')); return f.svg; }
