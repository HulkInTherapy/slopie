// slides, part two: top model, manners, catchphrase, longer prompts, priciest, projects, your team, last
// words, the personality reveal, and the share page.

/* ── 6. top model: a podium of glass cards ───────────────────────────── */
if (D.models) slide('models', { scene: null, cls: 'glass-room' }, function (s) {
  var M = D.models, head = lineNode(copy('models', 0), 'hl'), quip = lineNode(copy('models', 1), 'line quip');
  var podium = el('div', 'podium'), first = M.bars[0], top = el('div', 'glass first');
  add(top, el('span', 'rank', '#1'), el('div', 'mname', first.label.toLowerCase()), add(el('div', 'mrow'), el('span', 'maker', first.maker.toLowerCase()), bigNum(first.pct + '%', 'pct')));
  var rest = el('ol', 'runners');
  M.bars.slice(1).forEach(function (b, i) {
    var li = el('li', 'glass'), bar = el('i', 'bar');
    bar.style.setProperty('--w', Math.max(3, b.pct / Math.max(1, first.pct) * 100) + '%');
    add(li, el('span', 'rank', '#' + (i + 2)), el('span', 'mn', b.label.toLowerCase()), add(el('span', 'track'), bar), el('span', 'pc', b.pct + '%'));
    rest.appendChild(li);
  });
  add(podium, top, rest);
  add(s, kicker('top model'), head, podium, quip);
  var rows = Array.prototype.slice.call(rest.children);
  [head, quip, top].concat(rows).forEach(pre);
  return {
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(380, function () {
        shown(top);
        T.anim(top, [{ opacity: 0, transform: 'translateY(-90px) scale(1.06)' }, { opacity: 1, transform: 'none' }], { feel: 'bounce' });
        T.at(260, function () { top.classList.add('glow'); });
      });
      rows.forEach(function (r, i) {
        T.at(1000 + i * 130, function () { shown(r); T.anim(r, [{ opacity: 0, transform: 'translateX(-40px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); r.classList.add('fill'); });
      });
      stagger(T, [quip], 1000 + rows.length * 130 + 200, 0);
    }
  };
});

/* ── 7. manners: speech bubbles pop, then settle around the counts ───── */
if (D.manners) slide('manners', { scene: 'scene-noon', cls: 'mirror' }, function (s) {
  var M = D.manners, f = M.fbombs, t = M.thanks, sweet = t > f;
  var head = lineNode(copy('manners', 0), 'hl'), quip = lineNode(copy('manners', 1), 'line quip');
  var arena = el('div', 'arena'), mascot = Mascot(f === 0 && t === 0 ? 'base' : sweet ? 'love' : 'ears', 96, { cls: 'm-manners' });
  var total = f + t, cap = 40, nF = total ? Math.round(Math.min(cap, total) * f / total) : 0, nT = total ? Math.min(cap, total) - nF : 0;
  if (f > 0 && !nF) { nF = 1; nT = Math.max(0, nT - 1); }
  if (t > 0 && !nT) { nT = 1; nF = Math.max(0, nF - 1); }
  var bubbles = [], r = rng(f * 13 + t);
  for (var i = 0; i < nF + nT; i++) {
    var swear = i < nF, b = el('div', 'bubble ' + (swear ? 'swear' : 'heart'));
    if (swear) b.appendChild(el('span', 'censor', ['$#!%', '#@*!', '%$#&', '@!#$'][i % 4]));
    else { var hs = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, b); sv('path', { d: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' }, hs); }
    bubbles.push({ e: b, swear: swear, ord: r() });
    arena.appendChild(b);
  }
  bubbles.sort(function (a, b) { return a.ord - b.ord; });
  var labF = add(el('div', 'stack-lab l'), bigNum(int(f), 'sm'), el('span', 'kick', 'f-bombs')), labT = add(el('div', 'stack-lab r'), bigNum(int(t), 'sm'), el('span', 'kick', 'thank-yous'));
  add(arena, labF, labT, mascot.el);
  add(s, kicker('manners'), head, arena, quip);
  [head, quip, labF, labT, mascot.el].forEach(pre);
  bubbles.forEach(function (b) { b.e.style.opacity = '0'; });
  return {
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(200, function () { shown(mascot.el); T.anim(mascot.el, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' }); mascot.alive(T); });
      var W = arena.clientWidth, H = arena.clientHeight, bw = 38, bh = 26, gap = 4, rowsMax = Math.max(3, Math.floor((H - 96) / (bh + gap)) - 1);
      var colsT = Math.max(1, Math.ceil(nT / rowsMax));
      var cloud = rng(f * 31 + t), cloudW = W * .64 - bw, cloudH = H - 136;
      // Hearts keep their stack on the right. Space the censored chips over an irregular ellipse on the left.
      var iF = 0, iT = 0;
      bubbles.forEach(function (b, k) {
        var idx = b.swear ? iF++ : iT++;
        var sx = W - colsT * (bw + gap) + gap + (idx % colsT) * (bw + gap);
        var sy = H - 84 - (Math.floor(idx / colsT) + 1) * (bh + gap), tilt = 0, size = 1;
        if (b.swear) {
          var angle = idx * Math.PI * (3 - Math.sqrt(5)) + (cloud() - .5) * .7;
          var radius = Math.sqrt((idx + .5) / nF) * (.41 + cloud() * .10);
          sx = 8 + cloudW * (.5 + Math.cos(angle) * radius);
          sy = 24 + cloudH * (.5 + Math.sin(angle) * radius);
          tilt = (cloud() - .5) * 26;
          size = .8 + cloud() * .42;
        }
        var px = W * .08 + r() * (W * .84 - bw), py = H * .04 + r() * (H * .62 - bh);
        b.e.style.left = '0px'; b.e.style.top = '0px';
        var delay = 300 + Math.pow(k / Math.max(1, bubbles.length), .75) * 1700, rot = (r() - .5) * 18;
        var settled = 'translate(' + sx + 'px,' + sy + 'px) rotate(' + tilt + 'deg) scale(' + size + ')';
        b.e.style.transform = settled;
        T.at(delay, function () {
          b.e.style.opacity = '';
          T.anim(b.e, [{ opacity: 0, transform: 'translate(' + px + 'px,' + py + 'px) scale(.3) rotate(' + rot + 'deg)' }, { opacity: 1, transform: 'translate(' + px + 'px,' + py + 'px) scale(1) rotate(' + rot + 'deg)' }], { feel: 'pop' });
        });
        T.at(2600 + idx * 22, function () {
          T.anim(b.e, [{ transform: 'translate(' + px + 'px,' + py + 'px) rotate(' + rot + 'deg)' }, { transform: settled }], { feel: 'settle', dur: 700 });
        });
      });
      T.at(3150, function () { stagger(T, [labF, labT], 0, 120); });
      stagger(T, [quip], 3500, 0);
    }
  };
});

/* ── 8. catchphrase: typed, then echoes ───────────────────────────────── */
if (D.talk && (D.talk.phrase || D.talk.nudge)) slide('talk', { scene: null, cls: 'bare' }, function (s) {
  var T0 = D.talk, phrase = T0.phrase || T0.nudge, count = T0.phrase ? T0.phraseCount : T0.nudgeCount;
  var said = el('p', 'line lead', T0.phrase ? 'you said' : 'you typed'), big = el('div', 'phrase'), echoes = el('div', 'echoes');
  big.setAttribute('aria-label', '“' + phrase + '”');
  var nEcho = Math.min(6, Math.max(2, Math.round(Math.log2(count + 1)))), echoEls = [];
  for (var i = 0; i < nEcho; i++) { var e = el('div', 'echo', phrase); e.style.setProperty('--i', String(i)); echoEls.push(e); echoes.appendChild(e); }
  var counter = add(el('div', 'times'), bigNum('0', 'sm'), el('span', 'kick', 'times'));
  var punch = lineNode(copy('talk', 1), 'line quip');
  add(s, kicker('catchphrase'), said, big, echoes, counter, punch);
  [said, counter, punch].concat(echoEls).forEach(pre);
  return {
    enter: function (T) {
      stagger(T, [said], 60, 0);
      typewrite(T, big, '“' + phrase + '”', 55, 400, function () {
        echoEls.forEach(function (e, i) { T.at(150 + i * 170, function () { shown(e); T.anim(e, [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1 - (i + 1) / (nEcho + 1.5), transform: 'none' }], { feel: 'settle' }); }); });
        T.at(200, function () { shown(counter); T.anim(counter, [{ opacity: 0 }, { opacity: 1 }], { dur: 300 }); countUp(T, counter.firstChild, count, int, 1100 + nEcho * 120, 0); });
        stagger(T, [punch], 1500 + nEcho * 120, 0);
      });
    }
  };
});

/* ── 9. longer prompts: the scroll unrolls as the line draws ──────────── */
if (D.lengths) slide('length', { scene: 'scene-sky', cls: 'mirror' }, function (s) {
  var L = D.lengths, head = lineNode(copy('length', 0), 'hl'), quip = lineNode(copy('length', 1), 'line quip');
  var scroll = el('div', 'scroll'), sheet = el('div', 'sheet'), W = 300, H = 150, pad = 20, pts = L.months;
  var mx = Math.max.apply(null, pts.map(function (p) { return p.words; })), mn = Math.min.apply(null, pts.map(function (p) { return p.words; }));
  var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + 30), role: 'img', 'aria-label': 'median prompt length by month' }, sheet);
  var xy = pts.map(function (p, i) { return [pad + i * (W - pad * 2) / (pts.length - 1), pad + 16 + (1 - (p.words - mn) / Math.max(1, mx - mn)) * (H - pad * 2 - 10)]; });
  var d = xy.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
  var ln = sv('path', { d: d, class: 'ln', pathLength: 1 }, svg), dots = [];
  [[xy[0], L.first, 'start'], [xy[xy.length - 1], L.last, 'end']].forEach(function (e) {
    var gdot = sv('g', { class: 'pt' }, svg);
    sv('circle', { cx: e[0][0], cy: e[0][1], r: 5.5 }, gdot);
    var t = sv('text', { x: e[0][0] + (e[2] === 'start' ? -2 : 2), y: e[0][1] - 12, 'text-anchor': e[2] }, gdot); t.textContent = int(e[1]) + ' words';
    gdot.style.transformOrigin = e[0][0] + 'px ' + e[0][1] + 'px';
    dots.push(gdot);
  });
  [[xy[0][0], mon(pts[0].month), 'start'], [xy[xy.length - 1][0], mon(pts[pts.length - 1].month), 'end']].forEach(function (e) {
    var t = sv('text', { x: e[0], y: H + 20, 'text-anchor': e[2], class: 'mn' }, svg); t.textContent = e[1];
  });
  add(scroll, el('i', 'rod'), sheet, el('i', 'rod b'));
  var mascot = Mascot('reading', 96, { cls: 'm-length' });
  add(s, kicker('longer prompts'), head, scroll, quip, mascot.el);
  [head, quip, mascot.el].forEach(pre);
  ln.style.strokeDashoffset = reduced ? '0' : '1';
  dots.forEach(function (g) { g.style.opacity = reduced ? '' : '0'; });
  return {
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(250, function () { shown(mascot.el); T.anim(mascot.el, [{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }], { feel: 'bounce' }); mascot.alive(T); });
      var full = sheet.scrollHeight;
      T.tween(1700, function (k) { sheet.style.height = (k * full).toFixed(1) + 'px'; ln.style.strokeDashoffset = String(1 - Ease.inOutSine(clamp(k * 1.08 - .04, 0, 1))); }, { delay: 450, ease: Ease.inOutCubic });
      dots.forEach(function (g, i) { T.at(600 + i * 1550, function () { g.style.opacity = ''; T.anim(g, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { feel: 'pop' }); }); });
      stagger(T, [quip], 2400, 0);
    }
  };
});

/* ── 10. priciest: a coin flips, lands, and the bill counts up ────────── */
if (D.priciest) slide('priciest', { scene: 'scene-spotlight', dur: 8000 }, function (s) {
  var P = D.priciest, lead = lineNode(copy('priciest', 0), 'hl sm'), quip = lineNode(copy('priciest', 1), 'line quip');
  var coinBox = el('div', 'coin-box'), coin = el('div', 'coin'), shadow = el('i', 'coin-shadow');
  add(coin, el('b', 'face', '$'), el('b', 'face back', '$'), el('i', 'edge'));
  add(coinBox, shadow, coin);
  var num = bigNum('$' + int(P.usd));
  var card = P.quote ? noteCard(P.quote, day(P.day) + (P.model ? ' · ' + P.model.toLowerCase() : ''), 'pri') : null;
  add(s, kicker('priciest prompt'), lead, coinBox, num, quip, card);
  [lead, quip, card, coin, shadow].forEach(pre); num.style.opacity = '0';
  return {
    enter: function (T) {
      stagger(T, [lead], 80, 0);
      shown(coin); shown(shadow);
      // a toss: up, three and a half turns, down, a bounce, then still
      T.anim(coin, [
        { transform: 'translateY(30px) rotateX(0deg) scale(.7)', opacity: 0, offset: 0 },
        { transform: 'translateY(-110px) rotateX(900deg) scale(1)', opacity: 1, offset: .45, easing: 'cubic-bezier(.3,0,.6,1)' },
        { transform: 'translateY(0) rotateX(1800deg) scale(1)', opacity: 1, offset: .78, easing: 'cubic-bezier(.5,0,.8,.6)' },
        { transform: 'translateY(-14px) rotateX(1800deg)', opacity: 1, offset: .88 },
        { transform: 'translateY(0) rotateX(1800deg)', opacity: 1, offset: 1 }
      ], { dur: 1700, delay: 300, easing: 'ease-out' });
      T.anim(shadow, [{ transform: 'scaleX(1)', opacity: .5, offset: 0 }, { transform: 'scaleX(.4)', opacity: .15, offset: .45 }, { transform: 'scaleX(1.1)', opacity: .5, offset: .78 }, { transform: 'scaleX(1)', opacity: .45, offset: 1 }], { dur: 1700, delay: 300 });
      T.at(1650, function () { var b = coin.getBoundingClientRect(), c = document.getElementById('card').getBoundingClientRect(); FX.sparkle(b.left - c.left + b.width / 2, b.bottom - c.top - 6, 10, { speed: 2, size: 4, cols: ['#f2c66d', '#ffffff'] }); });
      dotIn(T, num, P.usd, function (v) { return '$' + int(v); }, 1900, 1100);
      stagger(T, [quip], 2800, 0);
      if (card) T.at(3200, function () { shown(card); T.anim(card, [{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); });
    }
  };
});

/* ── 11. projects: a hand of index cards, dealt ───────────────────────── */
if (D.projects) slide('projects', { scene: null, cls: 'desk' }, function (s) {
  var P = D.projects, head = lineNode(copy('projects', 0), 'hl'), quip = lineNode(copy('projects', 1), 'line quip');
  var deck = el('div', 'deck'), cards = [], edge = el('div', 'deck-edge'), extra = Math.max(0, P.total - P.top.length);
  for (var i = 0; i < Math.min(14, Math.ceil(extra / 6)); i++) edge.appendChild(el('i'));
  if (extra) edge.appendChild(el('span', 'more', '+ ' + int(extra) + ' more'));
  deck.appendChild(edge);
  P.top.forEach(function (p, i) {
    var c = el('div', 'icard'); c.style.setProperty('--i', String(i));
    add(c, el('span', 'rank', String(i + 1).padStart(2, '0')), el('span', 'pname', p.name), el('span', 'pc', int(p.prompts) + ' prompts'));
    deck.appendChild(c); cards.push(c);
  });
  var away = P.gotAway ? el('p', 'minor', 'the one that got away: ' + P.gotAway.name + ', quiet for ' + P.gotAway.idleDays + ' days.') : null;
  add(s, kicker('projects'), head, deck, quip, away);
  [head, quip, away, edge].concat(cards).forEach(pre);
  return {
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(300, function () { shown(edge); T.anim(edge, [{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); });
      var r = rng(223);
      cards.slice().reverse().forEach(function (c, k) {
        var i = cards.length - 1 - k, rot = (r() - .5) * 4;
        T.at(550 + k * 170, function () {
          shown(c);
          T.anim(c, [{ opacity: 0, transform: 'translate(260px,-120px) rotate(28deg)' }, { opacity: 1, transform: 'translate(0,0) rotate(' + rot.toFixed(1) + 'deg)' }], { feel: 'settle', dur: 650 });
          c.style.transform = 'rotate(' + rot.toFixed(1) + 'deg)';
        });
        void i;
      });
      stagger(T, [quip, away], 550 + cards.length * 170 + 250, 160);
    }
  };
});

/* ── 12. your team: subagents are tiny slopies ────────────────────────── */
if (D.managing) slide('team', { scene: 'scene-snowfield', cls: 'mirror', dur: 9400 }, function (s) {
  var M = D.managing, head = el('h1', 'hl'), n = bigNum('0', 'inline');
  add(head, document.createTextNode('you hired '), n, document.createTextNode(' subagents.'));
  head.setAttribute('aria-label', 'you hired ' + int(M.total) + ' subagents.');
  var quip = lineNode(copy('team', 1), 'line quip'), note = copy('team', 2) ? lineNode(copy('team', 2), 'minor') : null;
  var box = el('div', 'orbits'), cv = el('canvas'), big = Mascot('base', 92, { cls: 'm-team' }), plus = el('span', 'plus');
  add(box, cv, big.el, plus);
  add(s, kicker('your team'), head, box, quip, note);
  [head, quip, note, big.el, plus].forEach(pre);
  return {
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(200, function () { shown(big.el); T.anim(big.el, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,-50%)' }], { feel: 'bounce' }); big.alive(T); });
      team(T, cv, box, M, n, big, plus, function () { stagger(T, [quip, note], 0, 160); });
    }
  };
});
/**
 * Up to 400 mini slopies pop out of the big one, accelerating, and fly on curved paths into twelve month
 * orbits (Jan inner → Dec outer). Each lands with a squash and a blink. Above 400, each sprite stands for
 * several subagents and the remainder shows as "+ N". Canvas 2D with pre-rendered sprites.
 */
function team(T, cv, box, M, counter, big, plus, done) {
  var S0 = box.clientWidth, g = fitCanvas(cv, S0, S0), c0 = S0 / 2, k = dpr();
  var months = [];
  if (D.year !== null && D.year !== undefined) for (var m = 1; m <= 12; m++) { var ym = D.year + '-' + (m < 10 ? '0' : '') + m, f = M.months.filter(function (x) { return x.month === ym; })[0]; months.push({ month: ym, n: f ? f.n : 0 }); }
  else months = M.months.slice(-12);
  if (!months.length) months = [{ month: '', n: M.total }];
  var sum = months.reduce(function (a, b) { return a + b.n; }, 0) || 1, CAP = 400, per = Math.max(1, Math.ceil(sum / CAP));
  var peak = Math.max.apply(null, months.map(function (x) { return x.n; }));
  var rIn = 64, rOut = c0 - 10, r = rng(773), sprites = [];
  var rings = months.map(function (mo, i) { return { r: months.length === 1 ? (rIn + rOut) / 2 : rIn + (rOut - rIn) * i / (months.length - 1), n: Math.round(mo.n / per), hot: mo.n === peak && peak > 0, dir: i % 2 ? 1 : -1 }; });
  rings.forEach(function (ring, i) {
    for (var j = 0; j < ring.n; j++) sprites.push({ ring: i, a: (j / Math.max(1, ring.n)) * 6.2832 + r() * .25 + i * .7, born: 0, land: 0, ph: r() * 6.28, blinkAt: 0, side: r() < .5 ? -1 : 1 });
  });
  for (var i = sprites.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = sprites[i]; sprites[i] = sprites[j]; sprites[j] = t; }
  // spawn times: accelerating (the first ones slow, then a flood)
  var SPAWN = 3600;
  sprites.forEach(function (sp, i) { sp.born = Math.pow(i / Math.max(1, sprites.length), .55) * SPAWN; });
  var px = Math.round(26 * k), open = null, closed = null;
  var dark = isDark(), ringCol = dark ? 'rgba(238,240,255,.12)' : 'rgba(76,91,240,.12)', glow = dark ? 'rgba(185,168,255,' : 'rgba(76,91,240,';
  var shown_ = 0, finished = false, sz = clamp(S0 * .055 * Math.sqrt(140 / Math.max(140, sprites.length)), 7, S0 * .055), FLY = 650;
  if (per > 1) plus.textContent = 'each dot = ' + per + ' subagents';
  loadImg('mascot-mini', function (img) {
    if (T.dead) return;
    if (img) { var fr = poseFrames('mini', img, px); open = fr.open; closed = fr.closed || fr.open; }
    else { open = document.createElement('canvas'); open.width = open.height = px; drawBlob(open.getContext('2d'), px, false); closed = document.createElement('canvas'); closed.width = closed.height = px; drawBlob(closed.getContext('2d'), px, true); }
    T.every(drawTeam);
  });
  function drawTeam(now, dt, el) {
    var t = reduced ? SPAWN + FLY + 600 : el;
    g.clearRect(0, 0, S0, S0);
    rings.forEach(function (ring, i) {
      var ka = clamp((t - i * 60) / 500, 0, 1);
      g.lineWidth = 1; g.strokeStyle = ringCol; g.globalAlpha = ka;
      g.beginPath(); g.arc(c0, c0, ring.r, 0, 6.2832); g.stroke();
      if (ring.hot && t > SPAWN + FLY) {
        var p = .5 + .5 * Math.sin(t / 420);
        g.globalAlpha = clamp((t - SPAWN - FLY) / 600, 0, 1) * (.5 + .5 * p);
        g.lineWidth = 7; g.strokeStyle = glow + '.22)'; g.beginPath(); g.arc(c0, c0, ring.r, 0, 6.2832); g.stroke();
        g.lineWidth = 1.5; g.strokeStyle = glow + '.6)'; g.beginPath(); g.arc(c0, c0, ring.r, 0, 6.2832); g.stroke();
      }
    });
    g.globalAlpha = 1;
    var count = 0;
    for (var i = 0; i < sprites.length; i++) {
      var sp = sprites[i];
      if (t < sp.born) continue;
      count++;
      var ring = rings[sp.ring], spin = t / 1000 * .06 * ring.dir, a = sp.a + spin;
      var tx = c0 + Math.cos(a) * ring.r, ty = c0 + Math.sin(a) * ring.r, x, y, s = sz, sq = 0;
      var fk = clamp((t - sp.born) / FLY, 0, 1);
      if (fk < 1) {
        // a curved path out of the big slopie: quadratic bezier bowed to one side
        var e = Ease.inOutCubic(fk), mx = (c0 + tx) / 2 - (ty - c0) * .45 * sp.side, my = (c0 + ty) / 2 + (tx - c0) * .45 * sp.side - 30;
        x = (1 - e) * (1 - e) * c0 + 2 * (1 - e) * e * mx + e * e * tx; y = (1 - e) * (1 - e) * (c0 - 6) + 2 * (1 - e) * e * my + e * e * ty;
        s = sz * (.4 + .6 * Math.min(1, fk * 2));
      } else {
        x = tx; y = ty;
        if (!sp.land) { sp.land = t; sp.blinkAt = t + 120; }
        var lk = (t - sp.land) / 260; if (!reduced && lk < 1) sq = Math.sin(lk * Math.PI) * (1 - lk);
      }
      var img = sp.blinkAt && t > sp.blinkAt && t < sp.blinkAt + 110 ? closed : open, w = s * (1 + sq * .3), h = s * (1 - sq * .28);
      g.drawImage(img, x - w / 2, y - h / 2 + (s - h) / 2, w, h);
    }
    if (count !== shown_) {
      shown_ = count;
      var v = count >= sprites.length ? M.total : Math.min(M.total, Math.round(count * per));
      counter.textContent = int(v);
      if (!reduced && count % 3 === 0) big.canvas.style.transform = 'scale(' + (1 + .04 * Math.random()).toFixed(3) + ',' + (1 - .03 * Math.random()).toFixed(3) + ')';
    }
    if (!finished && t > SPAWN + FLY + 100) {
      finished = true; counter.textContent = int(M.total); big.canvas.style.transform = '';
      if (per > 1) { shown(plus); anim(plus, [{ opacity: 0 }, { opacity: 1 }], { dur: 400 }); }
      if (done) done();
    }
    if (reduced) return false;
  }
}

/* ── 13. last words ───────────────────────────────────────────────────── */
if (D.last) slide('last', { scene: 'scene-night-snow', mood: 'night', dur: 8200 }, function (s) {
  var lead = lineNode(copy('last', 0), 'hl sm'), card = promptCard(D.last, 'last'), mascot = Mascot('goodbye', 110, { cls: 'm-last' });
  card.classList.add('paper', 'night');
  add(s, kicker('last words'), lead, card, mascot.el);
  [lead, card, mascot.el].forEach(pre);
  return {
    enter: function (T) {
      Specks.snow(1);
      stagger(T, [lead], 100, 0);
      T.at(500, function () { shown(card); T.anim(card, [{ opacity: 0, transform: 'translateY(50px)' }, { opacity: 1, transform: 'rotate(.8deg)' }], { feel: 'settle', dur: 900 }); });
      var q = card.querySelector('q');
      if (q && !hideState.last) typewrite(T, q, D.last.text, 18, 950);
      T.at(1200, function () { shown(mascot.el); T.anim(mascot.el, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { feel: 'bounce' }); mascot.el.classList.add('waving'); });
    },
    leave: function () { Specks.snow(0); }
  };
});

/* ── 14. personality: the drumroll and the reveal ─────────────────────── */
slide('personality', { scene: pr.scene === 'night' ? 'scene-night' : 'scene-snowfield', mood: pr.scene === 'night' ? 'night' : null, dur: 11000 }, function (s) {
  var lead = lineNode(copy('personality', 0), 'line lead'), table = el('div', 'table'), cards = [];
  for (var i = 0; i < 3; i++) {
    var c = el('div', 'pcard'), inner = el('div', 'inner'), back = el('div', 'face back');
    back.appendChild(el('span', 'q', '?'));
    add(inner, back);
    if (i === 1) inner.appendChild(front());
    c.appendChild(inner); c.style.setProperty('--slot', String(i - 1)); cards.push(c); table.appendChild(c);
  }
  function front() {
    var f = el('div', 'face front rar-' + pr.rarity), emb = el('div', 'emb');
    var key = 'emblem-' + pr.id.replace(/_/g, '-');
    loadImg(key, function (img) {
      if (img) { var cnv = stippled(img, 440, 440, .4); cnv.className = 'emb-img'; emb.appendChild(cnv); }
      else { var m = Mascot('base', 150); emb.appendChild(m.el); }
    });
    if (pr.rarity === 'legendary') f.appendChild(el('div', 'ribbon', 'legendary'));
    add(f, el('div', 'foil'), emb, el('div', 'pname', pr.name.toLowerCase()), el('p', 'pline', pr.line), add(el('div', 'pmeta'), el('span', 'rarity', pr.rarity), el('span', 'code', pr.code)));
    var chips = el('div', 'chips'); pr.traits.forEach(function (t) { chips.appendChild(el('span', '', t)); }); f.appendChild(chips);
    return f;
  }
  add(s, kicker('who you are'), lead, table);
  [lead].concat(cards).forEach(pre);
  return {
    enter: function (T) {
      stagger(T, [lead], 80, 0);
      cards.forEach(function (c, i) { T.at(300 + i * 120, function () { shown(c); T.anim(c, [{ opacity: 0, transform: 'translateY(60px) rotate(' + (i - 1) * 6 + 'deg)' }, { opacity: 1, transform: 'none' }], { feel: 'settle', fill: 'backwards' }); }); });
      // the shuffle: two swaps, on springs
      var order = [0, 1, 2];
      function place(dur) {
        order.forEach(function (slot, idx) {
          var c = cards[idx]; c.style.setProperty('--slot', String(slot - 1));
          if (!reduced) T.anim(c, [{ transform: 'translateY(0)' }, { transform: 'translateY(-26px) scale(1.04)' }, { transform: 'translateY(0)' }], { dur: dur, easing: 'ease-in-out', fill: 'none' });
        });
      }
      T.at(1100, function () { order = [2, 1, 0]; place(520); });
      T.at(1750, function () { order = [2, 0, 1]; place(520); });
      T.at(2450, function () { order = [1, 0, 2]; place(520); }); // the chosen card back in the middle
      T.at(3250, function () {
        cards.forEach(function (c, i) { if (i !== 1) { c.classList.add('away'); } });
        cards[1].classList.add('chosen');
        T.at(350, function () {
          cards[1].classList.add('flip');
          T.at(520, function () { reveal(T, cards[1]); });
        });
      });
    }
  };
  function reveal(T, c) {
    var cb = document.getElementById('card').getBoundingClientRect(), b = c.getBoundingClientRect(), x = b.left - cb.left + b.width / 2, y = b.top - cb.top + b.height * .32;
    c.classList.add('revealed');
    if (pr.rarity === 'common') return;
    FX.sparkle(x, y, pr.rarity === 'rare' ? 10 : 24, { speed: pr.rarity === 'rare' ? 1.8 : 3.4, ring: b.width * .3 });
    if (pr.rarity === 'legendary') {
      var gold = ['#f2c66d', '#ffe7a8', '#ffffff', '#ff9ec7', '#b9a8ff'];
      for (var i = 0; i < 5; i++) T.at(220 + i * 180, function () { FX.sparkle(cb.width * Math.random(), cb.height * (.1 + Math.random() * .7), 22, { speed: 3.6, cols: gold }); });
      shake(T, document.getElementById('card'), 3);
    }
  }
});

/* ── 15. share ────────────────────────────────────────────────────────── */
slide('share', { scene: null, hold: true, share: true, noBar: true }, function (s) {
  return { enter: function (T) { openShare(T); } };
});
