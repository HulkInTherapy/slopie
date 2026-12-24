// One plush companion moves between slides. The inline SVG remains the fallback if artwork is missing.
// CSS animates the wrapper while the runtime handles blinking, pointer tracking and pokes.
var PROPS = { 'party-hat': ['prop-party-hat'], crown: ['prop-crown'], nightcap: ['prop-nightcap-cap', 'prop-nightcap-moon'], mug: ['prop-coffee-mug'],
  receipt: ['prop-long-receipt'], quill: ['prop-quill'], headphones: ['prop-headphones'], 'hard-hat': ['prop-hard-hat'], pilot: ['prop-manager-clipboard', 'prop-manager-whistle'],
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

/**
 * Coordinates are in the 320 px-wide artwork. The wardrobe is four square cells with bare faces.
 * The larger portraits keep their original expression at rest. The optional joint moves separately
 * from the torso, around the shoulder or the knot of the pilot's scarf.
 */
var SUITS = {
  wave:       { key: 'guide-wave', x: 153, y: 116, joint: true },
  receipt:    { cell: 0, x: 165, y: 111 },
  winter:     { cell: 1, x: 152, y: 111 },
  headphones: { cell: 2, x: 166, y: 111 },
  'hard-hat': { cell: 3, x: 154, y: 117 },
  party:      { key: 'plush-party', x: 155, y: 174, tilt: -.26, gap: 82, joint: true },
  pilot:      { key: 'plush-pilot', x: 145, y: 103, tilt: -.16, gap: 55, joint: true },
  letter:     { key: 'plush-letter', x: 163, y: 109, tilt: -.23, gap: 72 },
  purse:      { key: 'plush-purse', x: 160, y: 123, tilt: -.21, gap: 63 },
  sleep:      { key: 'guide', x: 175, y: 138, tilt: -.33, gap: 81 }
};
function plushSuit(id, prop) {
  if (id === 'clock' && prop === 'nightcap') return 'sleep';
  return ({ hello: 'party', first: 'letter', last: 'letter', priciest: 'purse', team: 'pilot', share: 'party' })[id] ||
    (SUITS[prop] ? prop : 'wave');
}

/** Draw only on expression changes. Eye tracking moves this layer; no paint in the idle loop. */
function plushFace(canvas, suit, img, pose, resting) {
  var gaze = resting && (suit === SUITS.letter || suit === SUITS.purse || suit === SUITS.pilot);
  canvas.hidden = !!(resting && suit.gap && !gaze);
  if (canvas.hidden) return;
  var g = canvas.getContext('2d'), eyes = pose.eyes || 'open', mouth = pose.mouth || 'smile';
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.save(); g.translate(suit.x, suit.y); g.rotate(suit.tilt || 0);
  g.scale((suit.gap || 72) / 72, (suit.gap || 72) / 72);
  // Feather the eyelids into neighbouring fibres on portraits with a stitched expression.
  if (suit.gap) {
    for (var x = -36; x <= 36; x += 36) {
      if (!x && (eyes === 'blink' || gaze)) continue;
      var y = x ? 0 : 16, radius = x ? 24 : 23;
      if (x && suit === SUITS.pilot) { y = -6; radius = 29; }
      if (!x && suit === SUITS.sleep) { y = 3; radius = 15; }
      var lid = g.createRadialGradient(x, y, radius * .8, x, y, radius);
      lid.addColorStop(0, '#fff'); lid.addColorStop(1, '#fff0');
      g.fillStyle = lid; g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    g.save(); g.globalCompositeOperation = 'source-in';
    if (gaze) {
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(img, 0, 0);
      g.restore(); g.restore(); return;
    }
    g.drawImage(img, suit.x - 10, suit.y - 20, 20, 21, -68, -36, 136, 80);
    g.restore();
    if (eyes === 'blink') mouth = 'none';
  }
  var ink = '#332945';
  g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = ink;
  g.shadowColor = 'rgba(38,24,72,.36)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
  function arc(x, y, w, bend) {
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y + bend, x + w, y); g.stroke();
  }
  [-36, 36].forEach(function (x) {
    g.save(); g.translate(x, 0);
    if (eyes === 'happy' || eyes === 'sleepy' || eyes === 'blink') {
      arc(0, 1, 12, eyes === 'happy' ? -15 : 9);
    } else if (eyes === 'dizzy') {
      g.beginPath();
      for (var t = 0; t < 12; t += .25) g.lineTo(t * Math.cos(t), t * Math.sin(t));
      g.stroke();
    } else if (eyes === 'heart' || eyes === 'star') {
      var heart = eyes === 'heart', shine = g.createLinearGradient(0, -12, 0, 12);
      shine.addColorStop(0, heart ? '#ffb6c6' : '#fff2ac'); shine.addColorStop(1, heart ? '#d42e62' : '#ef9133');
      g.fillStyle = shine;
      g.fill(new Path2D(heart ? 'M0 14C-28 -2 -10 -22 0 -9C10 -22 28 -2 0 14' : 'M0 -18L5 -6L17 -5L8 4L10 16L0 10L-10 16L-8 4L-17 -5L-5 -6Z'));
    } else {
      var r = eyes === 'wide' || eyes === 'crying' ? 14 : 10.5;
      var glass = g.createRadialGradient(-3, -5, 1, 0, 0, r);
      glass.addColorStop(0, '#978faa'); glass.addColorStop(.47, '#3a334d'); glass.addColorStop(.8, '#211b35'); glass.addColorStop(1, '#584662');
      g.fillStyle = glass; g.beginPath(); g.arc(0, 0, r, 0, 6.284); g.fill();
      g.shadowBlur = g.shadowOffsetY = 0;
      var rim = g.createLinearGradient(0, 0, 0, r);
      rim.addColorStop(0, 'rgba(255,201,191,0)'); rim.addColorStop(1, 'rgba(255,201,191,.68)'); g.fillStyle = rim; g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-.32 * r, -.43 * r, .27 * r, 0, 6.284); g.fill();
      if (eyes === 'crying') { g.fillStyle = '#a9ebff'; g.beginPath(); g.arc(4, r + 2, 5, 0, 6.284); g.fill(); }
      if (pose.brows === 'worried' || pose.brows === 'raised') {
        g.lineWidth = 3.6; g.rotate(Math.sign(x) * (pose.brows === 'worried' ? .46 : .14)); arc(0, -r - 8, 9, -5);
      }
    }
    g.restore();
  });
  if (suit === SUITS.sleep) g.translate(0, -8);
  if (mouth === 'grin' || mouth === 'open' || mouth === 'tongue-out') {
    var pink = g.createLinearGradient(0, 6, 0, 29);
    pink.addColorStop(0, '#411e3b'); pink.addColorStop(.65, '#dc738e'); pink.addColorStop(1, '#ffb7c8');
    g.fillStyle = pink;
    if (mouth === 'open') { g.beginPath(); g.ellipse(0, 16, 8, 10, -.18, 0, 6.284); g.fill(); }
    else g.fill(new Path2D('M-13 6Q-5 10 0 5Q5 10 13 6C13 36 -12 36 -13 6'));
  } else if (mouth !== 'none') {
    g.lineWidth = 4; arc(0, 12, 9, mouth === 'worried' ? -10 : 9);
  }
  g.restore();
}

function Plush(host, fallback) {
  var skin = el('span', 'plush'), coat = el('img', 'b-coat'), joint = el('img', 'b-joint'), face = el('canvas', 'b-face');
  var current, pose, resting, suit, img;
  skin.setAttribute('aria-hidden', 'true');
  coat.alt = joint.alt = ''; coat.draggable = joint.draggable = false;
  add(host, add(skin, coat, joint, face));
  function paint() {
    if (document.hidden) return;
    if (img) plushFace(face, suit, img, pose, resting);
    else fallback.set(pose);
  }
  function dress(id, p) {
    var name = plushSuit(id, p.prop), model = SUITS[name];
    var key = name === 'sleep' && isDark() ? 'night-guide' : model.key || 'plush-wardrobe';
    pose = p; resting = true;
    skin.dataset.eyes = p.eyes || 'open';
    skin.dataset.fx = (p.fx || []).join(' ');
    if (current === key && suit === model && img) { paint(); return; }
    current = key; suit = model; img = null;
    skin.hidden = true;
    fallback.svg.style.display = 'none';
    loadImg(key, function (art) {
      if (suit !== model || key !== current) return;
      if (!art) { fallback.svg.style.display = ''; fallback.set(p || POSE0); return; }
      img = art;
      skin.dataset.suit = name;
      var tiled = model.cell !== undefined, h = tiled ? 320 : 320 * img.naturalHeight / img.naturalWidth;
      face.width = 320; face.height = Math.round(h);
      css(skin, { width: Math.min(100, 32000 / h) + '%', height: Math.min(100, h / 3.2) + '%' });
      css(coat, { width: tiled ? '200%' : '100%', left: tiled && model.cell % 2 ? '-100%' : '0', top: tiled && model.cell >= 2 ? '-100%' : '0' });
      coat.src = art.src;
      joint.hidden = !model.joint;
      if (model.joint) joint.src = art.src;
      skin.hidden = false;
      paint();
    });
  }
  return {
    dress: dress,
    set: function (p, rest) {
      pose = p; resting = rest;
      skin.dataset.eyes = p.eyes || 'open';
      skin.dataset.fx = (p.fx || []).join(' ');
      paint();
    },
    look: function (x, y) {
      var amount = suit && suit.gap ? .21 : .45;
      face.style.transform = 'translate(' + x * amount + '%, ' + y * amount + '%)';
      skin.style.rotate = x * .5 + 'deg';
      if (!img) fallback.part('eyes-layer').setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    }
  };
}

var Buddy = (function () {
  var btn = el('button', 'buddy'), sh = el('i', 'b-sh'), fig = el('span', 'b-fig'), act = el('span', 'b-act'), F = Figure();
  btn.type = 'button'; btn.setAttribute('aria-label', 'slopie. poke it');
  add(act, F.svg); add(fig, act); add(btn, sh, fig);
  var base = POSE0, over = null, overT = 0, asleep = false, lastIn = performance.now(), blinkT = 0, last = '', taps = 0, tapT = 0, home = null, hopT = 0, hop = null;
  var plush = Plush(act, F), ex = 0, ey = 0, tx = 0, ty = 0, follow = null;
  var lidT, sayT, hideT;
  function paint() { var p = over || base; plush.set(asleep && !over ? { eyes: 'sleepy', mouth: 'none', fx: ['zzz'], prop: p.prop } : p, !asleep && !over); }
  function play(frames, o) { return anim(act, frames, o); }
  function wob(degs, dur, delay) { play(degs.map(function (d) { return { rotate: d + 'deg' }; }), { dur: dur, delay: delay || 0, easing: 'ease-in-out', fill: 'none' }); }

  /* ── always-on life: a blink every 3–5 s (sometimes two), eyes on the pointer, a doze after 20 s ── */
  function shut(ms, then) {
    if (over || asleep || !cardVisible()) return;
    plush.set(Object.assign({}, base, { eyes: 'blink' }));
    lidT = setTimeout(function () { paint(); if (then) lidT = setTimeout(function () { shut(100); }, 160); }, ms);
  }
  function blink() {
    clearTimeout(blinkT);
    if (reduced || document.hidden || btn.hidden || !home || !btn.closest('#card')) return;
    blinkT = setTimeout(function () {
      if (base.eyes === 'open') shut(115, Math.random() < .22);
      if (!asleep && performance.now() - lastIn > 20000 && cardVisible()) sleep(true);
      blink();
    }, 3000 + Math.random() * 2000);
  }
  document.addEventListener('visibilitychange', function () {
    blink();
    if (home && !document.hidden) paint();
  });
  function sleep(on) {
    if (asleep === on) return;
    asleep = on; btn.classList.toggle('zz', on); paint();
    if (!on) play([{ transform: 'translateY(3%)' }, { transform: 'translateY(-10%) rotate(3deg)' }, { transform: 'none' }], { dur: 420, easing: 'ease-out', fill: 'none' });
  }
  function input(e) {
    lastIn = performance.now();
    if (asleep) sleep(false);
    if (!e || e.type !== 'pointermove' || reduced || !home || !cardVisible()) return;
    var r = btn.getBoundingClientRect(); if (!r.width) return;
    tx = clamp((e.clientX - r.left - r.width / 2) / 260, -1, 1) * 5; ty = clamp((e.clientY - r.top - r.height / 2) / 260, -1, 1) * 3.4;
    if (!follow) follow = Loop.add(look);
  }
  function look(n, dt) { // eased, and gone from the loop once the eyes arrive
    var k = Math.min(1, dt / 110), done; ex += (tx - ex) * k; ey += (ty - ey) * k;
    if ((done = Math.abs(tx - ex) < .04 && Math.abs(ty - ey) < .04)) { ex = tx; ey = ty; }
    plush.look(ex, ey);
    if (done) { follow = null; return false; }
  }
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, input, { passive: true }); });

  /* ── poke: a boing and a reaction, never the same twice; 3 quick pokes = dizzy, 5 = the easter egg ── */
  var REACT = {
    giggle: [{ eyes: 'happy', mouth: 'grin' }, function () { wob([0, -7, 6, -4, 0], 620); }],
    blush: [{ eyes: 'happy', brows: 'raised', mouth: 'smile' }, function () { wob([0, 5, 5, 0], 900); }],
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
    play([{ transform: 'none' }, { transform: 'translateY(4%)', offset: .13 }, { transform: 'translateY(-16%) rotate(5deg)', offset: .42 }, { transform: 'translateY(1%) rotate(-2deg)', offset: .78 }, { transform: 'none' }], { dur: 570, easing: 'ease-in-out', fill: 'none' });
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
    hideT = setTimeout(function () { bubble.remove(); }, 2600);
  }
  btn.addEventListener('click', function (e) { e.stopPropagation(); poke(); });
  btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  btn.addEventListener('pointerup', function () { btn.blur(); });

  /* ── per slide: spec {pose, at(hostRect, host) → {x, y, s}, delay, enter}, or null to leave ── */
  function show(spec, parent) {
    [overT, hopT, blinkT, lidT, sayT, hideT].forEach(clearTimeout);
    if (follow) { Loop.remove(follow); follow = null; }
    if (hop) { hop.cancel(); hop = null; }
    if (act.getAnimations) act.getAnimations().forEach(function (a) { a.cancel(); });
    btn.querySelectorAll('.say, .b-pop').forEach(function (b) { b.remove(); });
    over = null; asleep = false; taps = 0; btn.classList.remove('zz');
    var was = btn.isConnected && !btn.hidden && home;
    function land() {
      if (!spec) { btn.hidden = true; home = null; return; }
      btn.hidden = false;
      if (parent && btn.parentNode !== parent) parent.appendChild(btn);
      home = spec; place(); lastIn = performance.now();
      base = Object.assign({}, POSE0, spec.pose);
      plush.dress(card.dataset.slide, base);
      ex = ey = tx = ty = 0; plush.look(0, 0);
      if (spec.enter) spec.enter();
      var flight = base.prop === 'pilot';
      play([{ opacity: 0, transform: flight ? 'translate(55%,65%) rotate(14deg)' : 'translateY(22%) rotate(-8deg)' },
        { opacity: 1, transform: flight ? 'translate(-3%,-6%) rotate(-6deg)' : 'translateY(-5%) rotate(2deg)', offset: .65 },
        { transform: 'none' }], { dur: flight ? 720 : 510, easing: 'cubic-bezier(.22,.68,.24,1)', fill: 'backwards', delay: spec.delay || 0 });
      anim(sh, [{ opacity: 0, transform: 'scaleX(.4)' }, { opacity: 1, transform: 'none' }], { dur: 460, delay: spec.delay || 0, fill: 'backwards' });
      blink();
    }
    if (was && !reduced) {
      hop = play([{ transform: 'none' }, { opacity: 0, transform: 'translateY(16%) rotate(6deg)' }], { dur: 160, easing: 'ease-in', fill: 'forwards' });
      hopT = setTimeout(function () { if (hop) { hop.cancel(); hop = null; } land(); }, 160);
    } else land();
  }
  function place() {
    if (!home || btn.hidden) return;
    var host = btn.parentNode, r = host.getBoundingClientRect(), p = home.at(r, host);
    var slide = host === card && stage.lastElementChild, id = card.dataset.slide, anchor, z;
    if (id === 'hello' && p.y < 60) {
      // Keep the pompom below the wordmark even with the hero scaled down.
      var delta = Math.min(60 - p.y, p.s * .3);
      p = { x: p.x + delta / 2, y: p.y + delta, s: p.s - delta };
    } else if (id === 'days' && (anchor = slide.querySelector('.calendar-panel'))) {
      z = Math.min(p.s, Math.max(44, anchor.offsetTop - 74));
      p = { x: r.width * .94 - z, y: anchor.offsetTop - z - 7, s: z };
    } else if (id === 'tokens' && (anchor = slide.querySelector('.tier'))) {
      z = Math.min(p.s, Math.max(44, anchor.offsetLeft - 28));
      p = { x: r.width * .08, y: anchor.offsetTop + anchor.offsetHeight + 5 - z, s: z };
    } else if (id === 'personality' && (anchor = slide.querySelector('.lead'))) {
      z = Math.min(p.s, Math.max(44, anchor.offsetLeft - 7));
      p = { x: 3, y: p.y, s: z };
    } else if (slide && ['projects', 'models', 'tools', 'length'].indexOf(id) >= 0) {
      // A short screen still has a free pocket to the side of the share button.
      var last = slide.lastElementChild, bottom = last.offsetTop + last.offsetHeight;
      var sheet = slide.querySelector('.sheet');
      if (sheet) bottom += Math.max(0, sheet.scrollHeight - sheet.offsetHeight);
      z = Math.min(p.s, Math.max(44, r.height - bottom - 22), (r.width - 150) / 2 - 12);
      p = { x: id === 'length' ? 14 : r.width - z - 14, y: Math.min(r.height - z - 12, Math.max(p.y, bottom + 10)), s: z };
    }
    if (slide && (anchor = slide.querySelector('.dial'))) {
      p = onEl(anchor, .5, .627, function () { return .395 * Math.min(anchor.offsetHeight, anchor.offsetWidth); })(r, host);
    } else if (slide && (anchor = slide.querySelector('.nametag'))) {
      p = onEl(anchor, .8, -.145, function () { return Math.min(r.height * .132, r.width * .275); })(r, host);
    } else if (slide && slide.classList.contains('s-talk')) {
      z = Math.min(r.width * .28, r.height * .15);
      p = { x: r.width * .92 - z, y: Math.max(60, r.height * .115), s: z };
    }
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
      sayT = setTimeout(function () { if (btn.hidden) return; btn.appendChild(b); pop(b, 0); hideT = setTimeout(function () { b.remove(); }, ms); }, delay || 0);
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
function miniFigure(pose, cls) {
  var f = Figure(pose), box = add(el('span', 'fig' + (cls ? ' ' + cls : '')), f.svg);
  Plush(box, f).dress('', pose);
  return box;
}
