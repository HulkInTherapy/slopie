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
  add(s, kicker('prompt share'), head, podium, quip);
  var rows = Array.prototype.slice.call(rest.children);
  [head, quip, top].concat(rows).forEach(pre);
  return {
    buddy: { pose: { prop: 'headphones', eyes: 'happy', mouth: 'smile' }, at: corner('br', sz(.24, 84, 116), -.04, -.03), delay: 700 },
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

/* Recorded calls, with custom names kept private. */
if (D.tools && D.tools.total) slide('tools', { scene: 'scene-sky', dur: 10500 }, function (s) {
  var data = D.tools, title = el('h2', 'hl', 'your agents made ');
  add(title, el('span', 'dn', int(data.total)), document.createTextNode(data.total === 1 ? ' tool call.' : ' tool calls.'));
  var panel = el('div', 'tool-panel'), list = el('ol', 'tool-list');
  var names = data.distinct ? int(data.distinct) + (data.distinct === 1 ? ' tool identified' : ' tools identified') : 'recorded calls';
  add(panel, add(el('div', 'tool-caption'), el('span', '', names), el('span', '', 'calls')), list);
  var grouped = 0;
  data.rows.forEach(function (row) {
    if (row.name === 'Other tools' || row.name === 'MCP tools') { grouped += row.calls; return; }
    if (list.children.length >= 5) return;
    var item = el('li'), bar = el('i'), proportion = row.calls / data.total;
    bar.style.width = Math.max(.6, 100 * proportion) + '%';
    add(item, el('span', 'tool-name', row.name), el('span', 'tool-n', int(row.calls)),
      add(el('div', 'tool-track'), bar));
    list.appendChild(item);
  });
  if (!list.children.length) list.appendChild(el('li', 'minor', 'No public tool names in these logs.'));
  var top = list.querySelector('.tool-name'), line = el('p', 'line quip');
  if (top) {
    var first = data.rows.find(function (r) { return r.name === top.textContent; });
    line.textContent = top.textContent + ' accounted for ' + (first.calls * 100 < data.total ? 'under 1' : Math.round(first.calls * 100 / data.total)) + '% of calls.';
  }
  var detail = el('p', 'minor', 'Recorded calls only.' + (grouped ? ' ' + int(grouped) + ' private or unnamed calls included in the total.' : ''));
  add(s, kicker('most used tools'), title, panel, top ? line : null, detail);
  return {
    buddy: { pose: { prop: 'hard-hat', mouth: 'smile' }, at: corner('br', sz(.18, 56, 78), -.02, .005) },
    enter: function (T) {
      Array.prototype.forEach.call(list.querySelectorAll('i'), function (b, i) {
        if (!reduced) T.anim(b, [{transform:'scaleX(0)'}, {transform:'scaleX(1)'}], {delay: i * 100, dur: 650, fill:'backwards'});
      });
    }
  };
});

if (D.manners) slide('manners', { scene: 'scene-noon', cls: 'mirror' }, function (s) {
  var M = D.manners, f = M.fbombs, t = M.thanks, sweet = t > f;
  var head = lineNode(copy('manners', 0), 'hl'), quip = lineNode(copy('manners', 1), 'line quip');
  var arena = el('div', 'arena');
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
  add(arena, labF, labT);
  add(s, kicker('manners'), head, arena, quip);
  [head, quip, labF, labT].forEach(pre);
  bubbles.forEach(function (b) { b.e.style.opacity = '0'; });
  return {
    // hothead: steam and angry brows; sweetheart: blush, heart eyes and a heart balloon
    buddy: { pose: f === 0 && t === 0 ? { mouth: 'smile' } : sweet ? { eyes: 'heart', mouth: 'smile', fx: ['blush'], prop: 'balloon' } : { eyes: 'angry', brows: 'angry', mouth: 'worried', fx: ['steam-puffs'] },
      at: onEl(arena, .5, 1, sz(.24, 84, 112)), delay: 200 },
    enter: function (T) {
      stagger(T, [head], 80, 0);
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
    // a speech-bubble mouth: it says it too
    buddy: { pose: { mouth: 'open', brows: 'raised' }, at: corner('br', sz(.24, 84, 116), -.04, -.03), delay: 500, enter: function () { Buddy.say('…', 2600, 1400); } },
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

/* ── 8b. what you call your agent: a name tag slapped on ─────────────── */
if (D.talk && D.talk.petName && D.talk.petCount > 0 && copy('nickname', 0)) slide('nickname', { scene: 'scene-dawn', cls: 'mirror' }, function (s) {
  var T0 = D.talk, kind = T0.petKind || 'pet', head = lineNode(copy('nickname', 0), 'hl'), quip = lineNode(copy('nickname', 1), 'line quip');
  var tag = el('div', 'nametag ' + kind), nm = el('div', 'nt-name', T0.petName);
  add(tag, el('div', 'nt-top', 'hello, my name is'), nm);
  nm.style.setProperty('--len', String(Math.max(3, Array.from(T0.petName).length)));
  var others = (T0.petOthers || []).slice(0, 3), also = others.length ? el('p', 'minor also', 'also: ' + others.map(function (o) { return '“' + o.term + '” ×' + int(o.count); }).join(' · ')) : null;
  add(s, kicker('what you call it'), head, tag, quip, also);
  [head, tag, quip, also].forEach(pre);
  // a pet name makes it blush; an insult stings; its own name makes it proud
  var pose = kind === 'name' ? { eyes: 'happy', mouth: 'grin', brows: 'raised' } : kind === 'insult' ? { eyes: 'crying', brows: 'worried', mouth: 'worried', fx: [] } : { eyes: 'happy', mouth: 'smile', fx: ['blush'] };
  return {
    buddy: { pose: pose, at: corner('br', sz(.25, 86, 120), -.05, -.04), delay: 900 },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.at(520, function () { shown(tag); T.anim(tag, [{ opacity: 0, transform: 'scale(1.5) rotate(-12deg)' }, { opacity: 1, transform: 'rotate(-3deg)' }], { feel: 'pop' }); });
      T.at(760, function () { shake(T, document.getElementById('card'), 3, 260); });
      stagger(T, [quip, also], 1500, 160);
      T.at(1900, function () {
        if (kind === 'name') Buddy.react(pose, 1400, { f: [{ transform: 'none' }, { transform: 'rotate(-5deg) translateY(4%)', offset: .25 }, { transform: 'none', offset: .5 }, { transform: 'rotate(-5deg) translateY(4%)', offset: .75 }, { transform: 'none' }], o: { dur: 900, easing: 'ease-in-out', fill: 'none' } });
        else if (kind === 'pet') { Buddy.pop('heart'); Buddy.react({ eyes: 'heart', mouth: 'smile', fx: ['blush'] }, 1500); }
        else Buddy.react(pose, 1200, { f: [{ transform: 'none' }, { transform: 'scale(.94,1.04) translateY(3%)' }, { transform: 'none' }], o: { dur: 700, fill: 'none' } });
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
  add(s, kicker('prompt length'), head, scroll, quip);
  [head, quip].forEach(pre);
  ln.style.strokeDashoffset = reduced ? '0' : '1';
  dots.forEach(function (g) { g.style.opacity = reduced ? '' : '0'; });
  return {
    // the long receipt, read like a scroll
    buddy: { pose: { prop: 'receipt', eyes: 'wide', brows: 'raised', mouth: 'open' }, at: corner('bl', sz(.24, 84, 116), .04, -.06), delay: 250 },
    enter: function (T) {
      stagger(T, [head], 80, 0);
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
  [lead, quip, card, coin, shadow, num].forEach(pre);
  return {
    buddy: { pose: { prop: 'monocle', brows: 'raised', mouth: 'worried', fx: ['sweat-drop'] }, at: corner('bl', sz(.22, 80, 108), .03, -.01), delay: 1400 },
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
  deck.style.setProperty('--count', P.top.length);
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
    buddy: { pose: { prop: 'hard-hat', mouth: 'grin' }, at: corner('br', sz(.24, 84, 116), -.04, -.02), delay: 900 },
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

/* ── 12. your team: a sunflower galaxy of subagents ───────────────────── */
if (D.managing) slide('team', { scene: 'scene-snowfield', cls: 'mirror', dur: 9400 }, function (s) {
  var M = D.managing, head = el('h1', 'hl'), n = bigNum('0', 'inline');
  add(head, document.createTextNode('you hired '), n, document.createTextNode(' subagents.'));
  head.setAttribute('aria-label', 'you hired ' + int(M.total) + ' subagents.');
  var quip = lineNode(copy('team', 1), 'line quip'), note = copy('team', 2) ? lineNode(copy('team', 2), 'minor') : null;
  var box = el('div', 'orbits'), spin = el('div', 'spin'), field = el('canvas', 'field'), tw = el('canvas', 'twinkle'), halo = el('canvas', 'halo');
  var plus = el('span', 'plus'), peak = el('span', 'peak');
  add(spin, field, tw); add(box, halo, spin, peak, plus);
  add(s, kicker('your team'), head, box, quip, note);
  [head, quip, note, plus, peak, halo, tw].forEach(pre);
  return {
    // the manager, whistle and clipboard, in the middle of its galaxy
    buddy: { pose: { prop: 'manager', eyes: 'happy', mouth: 'grin' }, at: onEl(box, .5, .62, function (r) { return clamp(box.offsetWidth * .3, 74, 104); }), delay: 200 },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      galaxy(T, { box: box, spin: spin, field: field, tw: tw, halo: halo, peak: peak, plus: plus }, M, n, function () { stagger(T, [quip, note], 0, 160); });
    }
  };
});
/**
 * One soft dot per subagent (up to 1,000; above that each dot stands for several, and the page says so),
 * laid out as a phyllotaxis sunflower around slopie, earliest months inside, tinted month by month. The dots
 * bloom outward from the mascot over 2.5 s; then the finished field is one pre-rendered canvas that turns very
 * slowly on the compositor (a CSS transform), with a second sparse layer that twinkles by opacity alone.
 * The busiest month gets a warm arc and a label. No per-frame drawing once it has bloomed.
 */
function galaxy(T, V, M, counter, done) {
  var S0 = V.box.clientWidth, c0 = S0 / 2, k = dpr(), dark = isDark() || card.getAttribute('data-mood') === 'night';
  var months = M.months.filter(function (m) { return m.n > 0; });
  if (!months.length) months = [{ month: '', n: M.total }];
  var sum = months.reduce(function (a, b) { return a + b.n; }, 0) || 1, CAP = 1000, per = Math.max(1, Math.ceil(sum / CAP));
  var peakN = Math.max.apply(null, months.map(function (x) { return x.n; })), peakI = -1;
  var rMin = 58, rMax = c0 - 30, dots = [], GOLD = 2.399963229728653, r = rng(773);
  var N = Math.min(sum, CAP), cumulative = 0, previous = 0;
  var counts = months.map(function (m) {
    cumulative += m.n;
    var next = Math.round(cumulative * N / sum), count = next - previous;
    previous = next;
    return count;
  });
  var stops = dark ? ['#bfd8ff', '#a6aeff', '#c9a8ff', '#ff9ec7'] : ['#7fa6ff', '#5b67f0', '#9a82ee', '#ee8fb0'];
  function tint(f) { var x = f * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), u = x - i, a = parseInt(stops[i].slice(1), 16), b = parseInt(stops[i + 1].slice(1), 16);
    return [(a >> 16) + ((b >> 16) - (a >> 16)) * u, ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * u, (a & 255) + ((b & 255) - (a & 255)) * u].map(Math.round); }
  var spacing = Math.sqrt(Math.PI * (rMax * rMax - rMin * rMin) / N), dr = clamp(spacing * .3, 1.3, 4.6);
  // one glow sprite per month
  var sprites = months.map(function (m, i) {
    var c = tint(months.length > 1 ? i / (months.length - 1) : .4), px = Math.ceil(dr * 5 * k), sp = document.createElement('canvas'); sp.width = sp.height = px;
    var g = sp.getContext('2d'), h = px / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(' + c + ',1)'); gr.addColorStop(.2, 'rgba(' + c + ',.95)'); gr.addColorStop(.38, 'rgba(' + c + ',.32)'); gr.addColorStop(1, 'rgba(' + c + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, px, px);
    if (counts[i] && m.n === peakN && peakI < 0) peakI = i;
    return sp;
  });
  var idx = 0, bands = [];
  counts.forEach(function (cnt, mi) {
    var r0 = null, r1 = 0;
    for (var j = 0; j < cnt; j++, idx++) {
      var singleRing = !M.months.length && N <= 32;
      var rad = singleRing ? (rMin + rMax) / 2 : Math.sqrt(rMin * rMin + (rMax * rMax - rMin * rMin) * (idx + .5) / N), a = singleRing ? idx * Math.PI * 2 / N : idx * GOLD;
      dots.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad, a: a, rad: rad, m: mi, tw: r() < .09 });
      if (r0 === null) r0 = rad; r1 = rad;
    }
    bands.push([r0, r1]);
  });
  var sz = dr * 5, half = sz / 2;
  function paint(g, list) { list.forEach(function (d) { g.drawImage(sprites[d.m], c0 + d.x - half, c0 + d.y - half, sz, sz); }); }
  var fg = fitCanvas(V.field, S0, S0);
  // the twinkle layer: a few brighter specks, drawn once
  var tg = fitCanvas(V.tw, S0, S0);
  tg.fillStyle = dark ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.95)';
  dots.forEach(function (d) { if (d.tw) { tg.beginPath(); tg.arc(c0 + d.x, c0 + d.y, Math.max(.8, dr * .55), 0, 6.2832); tg.fill(); } });
  if (per > 1) V.plus.textContent = 'each dot = ' + per + ' subagents';
  var BLOOM = 2500, STAGGER = 1800, FLIGHT = BLOOM - STAGGER, shown_ = -1, landed = 0;
  // dots that have landed are painted once into `rest`; each frame draws rest plus only the dots in flight
  var rest = document.createElement('canvas'); rest.width = V.field.width; rest.height = V.field.height;
  var rg = rest.getContext('2d'); rg.setTransform(k, 0, 0, k, 0, 0);
  function finish() {
    fg.clearRect(0, 0, S0, S0); paint(fg, dots);
    counter.textContent = int(M.total);
    drawHalo();
    if (!reduced) {
      // the whole field turns, very slowly, on the compositor
      shown(V.tw);
      if (V.spin.animate) {
        var spin = V.spin.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 300000, iterations: Infinity });
        var twinkle = V.tw.animate([{ opacity: .15 }, { opacity: .85 }], { duration: 2600, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
        T.on(document, 'visibilitychange', function () {
          if (document.hidden) { spin.pause(); twinkle.pause(); } else { spin.play(); twinkle.play(); }
        });
        T.onDispose(function () { spin.cancel(); twinkle.cancel(); });
      }
    }
    if (per > 1) { shown(V.plus); anim(V.plus, [{ opacity: 0 }, { opacity: 1 }], { dur: 400 }); }
    if (done) done();
  }
  function drawHalo() {
    if (peakI < 0 || months.length < 2) return;
    var hg = fitCanvas(V.halo, S0, S0), b = bands[peakI], R = b[1] + dr * 1.6 + 5, warm = dark ? ['255,197,158', '255,158,199'] : ['255,170,120', '238,130,170'];
    var ring = hg.createRadialGradient(c0, c0, Math.max(0, b[0] - dr * 2), c0, c0, b[1] + dr * 2);
    ring.addColorStop(0, 'rgba(' + warm[0] + ',0)'); ring.addColorStop(.5, 'rgba(' + warm[0] + ',' + (dark ? .14 : .16) + ')'); ring.addColorStop(1, 'rgba(' + warm[0] + ',0)');
    hg.fillStyle = ring; hg.beginPath(); hg.arc(c0, c0, b[1] + dr * 2, 0, 6.2832); hg.arc(c0, c0, Math.max(0, b[0] - dr * 2), 0, 6.2832, true); hg.fill();
    var a0 = -Math.PI * .5 - .95, a1 = -Math.PI * .5 + .95, arc = hg.createLinearGradient(c0 + Math.cos(a0) * R, 0, c0 + Math.cos(a1) * R, 0);
    arc.addColorStop(0, 'rgba(' + warm[0] + ',0)'); arc.addColorStop(.5, 'rgba(' + warm[0] + ',1)'); arc.addColorStop(1, 'rgba(' + warm[1] + ',0)');
    hg.lineCap = 'round'; hg.strokeStyle = arc;
    hg.globalAlpha = .28; hg.lineWidth = 9; hg.beginPath(); hg.arc(c0, c0, R, a0, a1); hg.stroke();
    hg.globalAlpha = 1; hg.lineWidth = 2.4; hg.beginPath(); hg.arc(c0, c0, R, a0, a1); hg.stroke();
    V.peak.textContent = (months[peakI].month ? mon(months[peakI].month) + ' · ' : '') + int(months[peakI].n);
    V.peak.style.top = Math.max(0, c0 - R - 8) + 'px';
    shown(V.halo); shown(V.peak);
    anim(V.halo, [{ opacity: 0 }, { opacity: 1 }], { dur: 900, easing: 'ease-out' });
    anim(V.peak, [{ opacity: 0, transform: 'translate(-50%, -80%)' }, { opacity: 1, transform: 'translate(-50%, -100%)' }], { feel: 'settle', delay: 200 });
  }
  if (reduced) { finish(); return; }
  T.every(function (now, dt, el) {
    while (landed < dots.length && el >= STAGGER * landed / dots.length + FLIGHT) { var d0 = dots[landed++]; rg.drawImage(sprites[d0.m], c0 + d0.x - half, c0 + d0.y - half, sz, sz); }
    fg.clearRect(0, 0, S0, S0);
    fg.drawImage(rest, 0, 0, S0, S0);
    var count = landed;
    for (var i = landed; i < dots.length; i++) {
      var d = dots[i], p = (el - STAGGER * i / dots.length) / FLIGHT;
      if (p <= 0) break; // dots start in order, inside out
      count++;
      var e = Ease.outCubic(p), rad = d.rad * e, a = d.a - (1 - e) * .9;
      fg.globalAlpha = Math.min(1, p * 2.2);
      fg.drawImage(sprites[d.m], c0 + Math.cos(a) * rad - half, c0 + Math.sin(a) * rad - half, sz, sz);
      fg.globalAlpha = 1;
    }
    if (count !== shown_) { shown_ = count; counter.textContent = int(count >= dots.length ? M.total : Math.min(M.total, Math.round(count * sum / dots.length))); }
    if (el >= BLOOM) { finish(); return false; }
  });
}

/* ── 13. last words ───────────────────────────────────────────────────── */
if (D.last) slide('last', { scene: 'scene-night-snow', mood: 'night', dur: 8200 }, function (s) {
  var lead = lineNode(copy('last', 0), 'hl sm'), card = promptCard(D.last, 'last');
  card.classList.add('paper', 'night');
  add(s, kicker('last words'), lead, card);
  [lead, card].forEach(pre);
  return {
    // waves goodbye, with a tiny tear
    buddy: { pose: { eyes: 'crying', mouth: 'smile', fx: ['blush'], wave: true }, at: corner('br', sz(.26, 88, 124), -.06, -.1), delay: 1200 },
    enter: function (T) {
      Specks.snow(1);
      stagger(T, [lead], 100, 0);
      T.at(500, function () { shown(card); T.anim(card, [{ opacity: 0, transform: 'translateY(50px)' }, { opacity: 1, transform: 'rotate(.8deg)' }], { feel: 'settle', dur: 900 }); });
      var q = card.querySelector('q');
      if (q && !hideState.last) typewrite(T, q, D.last.text, 18, 950);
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
    var img = el('img', 'emb-img');
    img.alt = '';
    img.onerror = function () { img.replaceWith(miniFigure({ prop: 'crown', mouth: 'grin' }, 'emb-fig')); };
    img.src = ASSET[emblemKey(isDark())] || '';
    emb.appendChild(img);
    if (pr.rarity === 'legendary') f.appendChild(el('div', 'ribbon', 'legendary'));
    add(f, el('div', 'foil'), emb, el('div', 'pname', pr.name.toLowerCase()), el('p', 'pline', pr.line), add(el('div', 'pmeta'), el('span', 'rarity', pr.rarity), el('span', 'code', pr.code)));
    var chips = el('div', 'chips'); pr.traits.forEach(function (t) { chips.appendChild(el('span', '', t)); }); f.appendChild(chips);
    return f;
  }
  add(s, kicker('who you are'), lead, table);
  [lead].concat(cards).forEach(pre);
  return {
    // on the edge of its seat through the shuffle; the reveal gets a reaction to match the rarity
    buddy: { pose: { eyes: 'wide', brows: 'raised', mouth: 'open' }, at: corner('tl', sz(.19, 70, 96), -.01, .01), delay: 300 },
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
      T.at(1100, function () { Music.duck(true); });
      T.onDispose(function () { Music.duck(false); });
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
    T.at(1600, function () { Music.duck(false); });
    var R = pr.rarity;
    if (R === 'legendary') { Buddy.react({ eyes: 'wide', brows: 'raised', mouth: 'open', fx: [] }, 900, 'boing'); T.at(950, function () { Buddy.pose({ eyes: 'happy', mouth: 'grin', fx: ['sparkles', 'blush'], prop: 'trophy', wave: true }); Buddy.boing(); }); }
    else Buddy.react(R === 'common' ? { eyes: 'happy', mouth: 'smile' } : { eyes: 'star', mouth: 'grin', fx: ['sparkles'] }, 60000, 'boing');
    if (R === 'common') return;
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
