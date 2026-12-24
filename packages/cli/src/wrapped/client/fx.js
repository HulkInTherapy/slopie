// fx: the card-wide effects canvas. Sparkle bursts (four-point frost stars), frost fireworks, a rain of tiny
// slopies, and the particle swarm that settles into a number. All on one canvas over the card.
var FX = (function () {
  var cv = document.getElementById('fx'), g = null, w = 0, h = 0, parts = [], task = null;
  function size() { var b = cv.parentNode.getBoundingClientRect(); w = b.width; h = b.height; g = fitCanvas(cv, w, h); }
  function star(x, y, r, a, rot) {
    g.save(); g.translate(x, y); g.rotate(rot || 0); g.globalAlpha = a;
    g.beginPath();
    for (var i = 0; i < 4; i++) { var t = i * Math.PI / 2; g.lineTo(Math.cos(t) * r, Math.sin(t) * r); g.lineTo(Math.cos(t + Math.PI / 4) * r * .22, Math.sin(t + Math.PI / 4) * r * .22); }
    g.closePath(); g.fill(); g.restore();
  }
  function frame(now, dt) {
    if (!g) size();
    g.clearRect(0, 0, w, h);
    var k = dt / 16.7;
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life += dt;
      if (p.life >= p.ttl) { parts.splice(i, 1); continue; }
      var t = p.life / p.ttl;
      if (p.img) { // a falling mini slopie
        p.vy += .05 * k; p.x += p.vx * k + Math.sin(p.life / 300 + p.ph) * .3; p.y += p.vy * k; p.rot += p.vr * k;
        g.save(); g.globalAlpha = Math.min(1, (1 - t) * 4); g.translate(p.x, p.y); g.rotate(p.rot); g.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s); g.restore();
        continue;
      }
      p.vx *= Math.pow(p.drag, k); p.vy = p.vy * Math.pow(p.drag, k) + p.grav * k;
      p.x += p.vx * k; p.y += p.vy * k;
      var a = (t < .1 ? t / .1 : 1 - Math.pow((t - .1) / .9, 1.6)) * p.a;
      g.fillStyle = p.c;
      if (p.kind === 'star') star(p.x, p.y, p.r * (1 - t * .5), a, p.rot + t * p.vr * 10);
      else { g.globalAlpha = a; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill(); g.globalAlpha = 1; }
    }
    if (!parts.length) { g.clearRect(0, 0, w, h); task = null; return false; }
  }
  function run() { if (!task) task = Loop.add(frame); }
  function cols() { return isDark() ? ['#ffffff', '#b9a8ff', '#ff9ec7', '#bfd8ff'] : ['#4c5bf0', '#cdbdf6', '#f6b8c4', '#bfd8ff', '#ffd2b0']; }
  var api = {
    size: size,
    /** A ring of frost sparkles around (x, y) in card coordinates. */
    sparkle: function (x, y, n, o) {
      if (reduced) return; o = o || {};
      var c = o.cols || cols(), r = rng(Math.round(x * 7 + y));
      for (var i = 0; i < (n || 18); i++) {
        var a = i / (n || 18) * 6.2832 + r() * .3, v = (o.speed || 3.2) * (.55 + r() * .7);
        parts.push({ kind: r() < .7 ? 'star' : 'dot', x: x + Math.cos(a) * (o.ring || 8), y: y + Math.sin(a) * (o.ring || 8), vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: .93, grav: .015,
          r: (o.size || 6) * (.5 + r() * .8), c: c[i % c.length], a: .95, ttl: (o.ttl || 900) * (.7 + r() * .5), life: 0, rot: r() * 3, vr: (r() - .5) * .2 });
      }
      run();
    },
    /** Frost fireworks: a few shells bursting into sparkles (new year easter egg). */
    fireworks: function (scope) {
      if (reduced) return;
      if (!g) size();
      var r = rng(1231), shots = 7;
      for (var i = 0; i < shots; i++) scope.at(300 + i * 520 + r() * 200, function () { api.sparkle(w * (.18 + r() * .64), h * (.12 + r() * .3), 26, { speed: 4.2, size: 5, ttl: 1500, ring: 2 }); });
    },
    /** It rains tiny slopies (Konami). */
    rain: function (ms) {
      if (reduced || !cardVisible()) return;
      if (!g) size();
      loadImg('mascot-hero', function (img) {
        if (!cardVisible() || !img) return;
        var src = document.createElement('canvas'); src.width = src.height = 72; src.getContext('2d').drawImage(img, 0, 0, 72, 72); // one small sprite, not 400 big draws
        var r = rng(38), n = Math.round((ms || 4000) / 40);
        for (var i = 0; i < n; i++) parts.push({ img: src, x: r() * w, y: -20 - r() * h * 1.2, vx: (r() - .5) * .4, vy: 1.4 + r() * 1.8, s: 14 + r() * 18, rot: (r() - .5), vr: (r() - .5) * .04, ph: r() * 6, life: 0, ttl: (ms || 4000) + 1500 });
        run();
      });
    },
    clear: function () { if (task) { Loop.remove(task); task = null; } parts.length = 0; if (g && cardVisible()) g.clearRect(0, 0, w, h); }
  };
  window.addEventListener('resize', function () { if (g) size(); });
  return api;
})();

/**
 * A bounded field of frost specks swirl around the card, then converge on the pixels of `text` set in Doto.
 * Draws on its own canvas (a slide's), returns {lock(cb)}; cb fires when the swarm has settled, so the real
 * DOM number can take over without a jump (the swarm is drawn at the same size and place).
 */
function swarm(scope, cv, box, text, font, color, onLock, cx, cy) {
  if (reduced || compactMotion) { if (onLock) onLock(); return; }
  var W = Math.round(box.width), H = Math.round(box.height);
  cv.width = W; cv.height = H;
  var g = cv.getContext('2d');
  var off = document.createElement('canvas'), ow = Math.ceil(W), oh = Math.ceil(H);
  off.width = ow; off.height = oh;
  var og = off.getContext('2d');
  og.font = font; og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillStyle = '#000';
  og.fillText(text, cx === undefined ? ow / 2 : cx, cy === undefined ? oh / 2 : cy);
  var data = og.getImageData(0, 0, ow, oh).data, targets = [], step = 3;
  for (var y = 0; y < oh; y += step) for (var x = 0; x < ow; x += step) if (data[(y * ow + x) * 4 + 3] > 140) targets.push([x, y]);
  var r = rng(2026), N = Math.min(650, Math.max(200, targets.length)), P = [];
  for (var i = 0; i < targets.length; i++) { var j = Math.floor(r() * (i + 1)), t = targets[i]; targets[i] = targets[j]; targets[j] = t; }
  for (i = 0; i < N; i++) {
    var a = r() * 6.2832, rad = (.25 + r() * .75) * Math.max(W, H) * .7, tg = targets.length ? targets[i % targets.length] : [W / 2, H / 2];
    P.push({ a: a, rad: rad, sp: (.4 + r() * .9) * (r() < .5 ? 1 : -1), x: W / 2 + Math.cos(a) * rad, y: H / 2 + Math.sin(a) * rad, tx: tg[0], ty: tg[1], s: .7 + r() * 1.3, d: r() * 500, extra: i >= targets.length });
  }
  var T_SWIRL = 360, T_GATHER = 1120, locked = false;
  scope.every(function (now, dt, el) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = color;
    var gk = clamp((el - T_SWIRL) / T_GATHER, 0, 1);
    for (var i = 0; i < P.length; i++) {
      var p = P[i], k = clamp((el - T_SWIRL - p.d) / (T_GATHER - 500), 0, 1), e = Ease.inOutCubic(k);
      p.a += p.sp * .0016 * dt * (1 - e);
      var sx = W / 2 + Math.cos(p.a) * p.rad * (1 - .25 * e), sy = H / 2 + Math.sin(p.a) * p.rad * .8 * (1 - .25 * e);
      var x = lerp(sx, p.tx, e), y = lerp(sy, p.ty, e), alpha = p.extra ? (1 - e) * .5 : .35 + .55 * e;
      if (alpha < .02) continue;
      g.globalAlpha = alpha;
      var radius = p.s * (1 - .3 * e) + (p.extra ? 0 : e * .6);
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    g.globalAlpha = 1;
    if (gk >= 1 && !locked) { locked = true; if (onLock) onLock(); }
    if (locked) {
      scope.anim(cv, [{opacity:1},{opacity:0}], {dur:320});
      scope.at(350, function () { cv.width = cv.height = 1; });
      return false;
    }
  });
}
