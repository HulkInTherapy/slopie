// motion: the one shared spring and easing library. Every moving thing on the page goes through here, so the
// whole story has one physical feel: ease-out-back for pops, critically damped springs for settles, one rAF
// loop for canvases. prefers-reduced-motion turns every move into a short fade.
var Ease = {
  linear: function (t) { return t; },
  outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
  outQuint: function (t) { return 1 - Math.pow(1 - t, 5); },
  outExpo: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
  inOutSine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; },
  inOutCubic: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
  inCubic: function (t) { return t * t * t; },
  outBack: function (t, s) { var c1 = s === undefined ? 1.70158 : s, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
};

/** A damped spring toward `t`. zeta 1 = critically damped (settles, no overshoot); < 1 bounces. */
function Spring(x, stiffness, zeta) {
  this.x = x; this.v = 0; this.t = x; this.k = stiffness || 170; this.c = 2 * Math.sqrt(this.k) * (zeta === undefined ? 1 : zeta);
}
Spring.prototype.step = function (dtMs) {
  var dt = Math.min(64, dtMs) / 1000, n = Math.max(1, Math.ceil(dt / .006)), h = dt / n;
  for (var i = 0; i < n; i++) { var a = -this.k * (this.x - this.t) - this.c * this.v; this.v += a * h; this.x += this.v * h; }
  return this.x;
};
Spring.prototype.settled = function () { return Math.abs(this.x - this.t) < 1e-3 && Math.abs(this.v) < 1e-3; };

/** A spring's 0→1 response sampled as a CSS linear() easing, with the time it takes to settle. Cached. */
var springCache = {};
var LINEAR_OK = !!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'));
function springEase(stiffness, zeta) {
  var key = stiffness + ':' + zeta;
  if (springCache[key]) return springCache[key];
  var s = new Spring(0, stiffness, zeta), pts = [0], t = 0, step = 1000 / 60, still = 0;
  s.t = 1;
  while (t < 3000) { s.step(step); t += step; pts.push(s.x); if (s.settled() || Math.abs(s.x - 1) < .002 && Math.abs(s.v) < .02) { if (++still > 3) break; } else still = 0; }
  pts[pts.length - 1] = 1;
  var out = { dur: Math.round(t), easing: LINEAR_OK ? 'linear(' + pts.map(function (p) { return Math.round(p * 1000) / 1000; }).join(',') + ')' : (zeta < 1 ? 'cubic-bezier(.3,1.4,.5,1)' : 'cubic-bezier(.2,.8,.2,1)') };
  springCache[key] = out;
  return out;
}
/** Named feels, used everywhere. */
var FEEL = {
  pop: function () { return springEase(260, .52); },     // a pop with one soft overshoot
  bounce: function () { return springEase(220, .38); },  // a livelier bounce (numerals rising, stamps)
  settle: function () { return springEase(170, 1); },    // critically damped: arrives and stays
  soft: function () { return springEase(90, 1); }        // slow, heavy settle (scenes, big cards)
};

/**
 * Animates an element with the Web Animations API on a spring feel. Reduced motion: use the settled opacity immediately.
 * frames: keyframes (transform, opacity, filter…). o: {feel, delay, dur, easing, fill}.
 */
function anim(e, frames, o) {
  o = o || {};
  if (!e || !e.animate) return null;
  if (reduced) {
    var end = frames[frames.length - 1];
    if (end.opacity !== undefined && o.fill !== 'none' && o.fill !== 'backwards') e.style.opacity = end.opacity;
    return null;
  }
  var f = o.feel ? FEEL[o.feel]() : null;
  return e.animate(frames, { duration: o.dur || (f ? f.dur : 600), delay: o.delay || 0, easing: o.easing || (f ? f.easing : 'cubic-bezier(.2,.8,.2,1)'), fill: o.fill || 'both', iterations: o.iterations || 1, direction: o.direction || 'normal' });
}
/** Rises 18 px into place (critically damped), fading in. */
function rise(e, delay, dist) { return anim(e, [{ opacity: 0, transform: 'translateY(' + (dist === undefined ? 18 : dist) + 'px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle', delay: delay }); }
/** Pops from small, with one overshoot. */
function pop(e, delay, from) { return anim(e, [{ opacity: 0, transform: 'scale(' + (from || .6) + ')' }, { opacity: 1, transform: 'none' }], { feel: 'pop', delay: delay }); }
/** Hidden until its entrance, so nothing flashes before it animates in. */
function pre(e) { if (e && !reduced) e.style.opacity = '0'; return e; }
function shown(e) { if (e) e.style.opacity = ''; }

/* ── one rAF loop for everything that draws ───────────────────────────── */
var Loop = (function () {
  var tasks = new Set(), raf = 0, last = 0;
  function refresh() {
    if (tasks.size && cardVisible()) {
      if (!raf) raf = requestAnimationFrame(frame);
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = last = 0;
    }
  }
  function frame(now) {
    raf = 0;
    if (!cardVisible()) { refresh(); return; }
    var dt = last ? Math.min(64, now - last) : 16.7; last = now;
    for (var task of Array.from(tasks)) {
      if (!cardVisible()) break;
      if (tasks.has(task) && task(now, dt) === false) tasks.delete(task);
    }
    refresh();
  }
  return {
    add: function (fn) { tasks.add(fn); refresh(); return fn; },
    remove: function (fn) { tasks.delete(fn); refresh(); },
    refresh: refresh
  };
})();

/**
 * A slide's lifetime: its timers, loop tasks and listeners all die together when the slide leaves, so a
 * slide that is skipped mid-animation never keeps drawing.
 */
function Scope() { this.dead = false; this.timers = []; this.tasks = []; this.offs = []; this.anims = []; }
Scope.prototype.at = function (ms, fn) {
  var self = this, id = setTimeout(function () { if (!self.dead) fn(); }, reduced ? Math.min(ms, 120) : ms);
  this.timers.push(id); return id;
};
/** Runs fn(now, dt, elapsed) every frame until it returns false or the slide leaves. */
Scope.prototype.every = function (fn) {
  var elapsed = 0;
  var task = Loop.add(function (now, dt) { var result = fn(now, dt, elapsed); elapsed += dt; return result; });
  this.tasks.push(task); return task;
};
/** A tween from 0 to 1 over `dur` ms after `delay`, calling fn(k). Reduced motion: jumps to the end. */
Scope.prototype.tween = function (dur, fn, o) {
  o = o || {};
  var ease = o.ease || Ease.outCubic, self = this;
  if (reduced) { this.at(o.delay || 0, function () { fn(1); if (o.done) o.done(); }); return; }
  this.at(o.delay || 0, function () {
    self.every(function (now, dt, el) { var k = clamp(el / dur, 0, 1); fn(ease(k), k); if (k >= 1) { if (o.done) o.done(); return false; } });
  });
};
Scope.prototype.onDispose = function (fn) { this.offs.push(fn); };
Scope.prototype.on = function (target, type, fn, opt) { target.addEventListener(type, fn, opt); this.onDispose(function () { target.removeEventListener(type, fn, opt); }); };
Scope.prototype.anim = function (e, frames, o) { var a = anim(e, frames, o); if (a) this.anims.push(a); return a; };
Scope.prototype.dispose = function () {
  this.dead = true;
  this.timers.forEach(clearTimeout); this.tasks.forEach(Loop.remove); this.offs.forEach(function (f) { f(); });
};

/** Counts a number up into an element: fmt(value) each frame, ease-out-expo. */
function countUp(scope, e, to, fmt, dur, delay, onTick) {
  e.textContent = fmt(reduced ? to : 0);
  scope.tween(dur || 1200, function (k) { var v = to * k; e.textContent = fmt(k >= 1 ? to : v); if (onTick) onTick(v, k); }, { ease: Ease.outExpo, delay: delay || 0 });
}
/** Types text into an element at `cps` ms per character with a blinking caret, then calls done. */
function typewrite(scope, e, text, msPerChar, delay, done) {
  var chars = Array.from(text), caret = el('span', 'caret'), node = document.createTextNode('');
  if (reduced) { e.textContent = text; if (done) done(); return; }
  // The untyped rest is laid out from the start, unseen, so nothing around the text moves while it types.
  var rest = el('span', '', text); rest.style.visibility = 'hidden';
  e.textContent = ''; add(e, node, caret, rest);
  scope.at(delay || 0, function () {
    var i = 0, acc = 0;
    scope.every(function (now, dt) {
      acc += dt;
      var n = Math.min(chars.length, i + Math.floor(acc / msPerChar));
      if (n > i) { acc -= (n - i) * msPerChar; i = n; node.nodeValue = chars.slice(0, i).join(''); rest.textContent = chars.slice(i).join(''); }
      if (i >= chars.length) { rest.remove(); scope.at(1600, function () { caret.remove(); }); if (done) done(); return false; }
    });
  });
}
/** A short screen shake (px), decaying. */
function shake(scope, e, px, dur) {
  if (reduced || !e) return;
  scope.tween(dur || 360, function (k) {
    var a = (1 - k) * px, t = k * 40;
    e.style.transform = k >= 1 ? '' : 'translate(' + (Math.sin(t * 1.7) * a).toFixed(2) + 'px,' + (Math.cos(t * 2.3) * a * .7).toFixed(2) + 'px)';
  }, { ease: Ease.linear });
}
