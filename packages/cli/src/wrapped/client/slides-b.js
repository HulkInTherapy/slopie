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

/* The workbench: a single ranked list, including only public names. */
if (D.tools && D.tools.total) slide('tools', { scene: 'scene-sky', dur: 9800 }, function (s) {
  var data = D.tools, title = el('h2', 'hl');
  add(title, el('span', 'dn', int(data.total)), document.createTextNode(data.total === 1 ? ' tool call' : ' tool calls'));
  var bench = el('div','bench'), list = el('ol','tool-list'), grouped = 0;
  var labels = data.distinct ? int(data.distinct) + (data.distinct === 1 ? ' tool identified' : ' tools identified') : 'recorded calls';
  data.rows.forEach(function (row) {
    if (row.name === 'Other tools' || row.name === 'MCP tools') { grouped += row.calls; return; }
    if (list.children.length >= 5) return;
    var slot = list.children.length + 1;
    var item = add(el('li'), el('span','tool-rank','0' + slot), el('span','tool-name',row.name), el('span','tool-n',int(row.calls)));
    list.appendChild(item);
  });
  if (!list.children.length) list.appendChild(el('li','minor','No public tool names in these logs.'));
  var caption = el('p','tool-caption',labels);
  var detail = el('p','minor',grouped ? 'Total includes ' + int(grouped) + ' private or unnamed calls.' : 'From recorded tool calls.');
  add(s, kicker('most used tools'), title, caption, bench, list, detail);
  return {
    buddy: { pose: { prop: 'hard-hat', mouth: 'smile' },
      at: onEl(bench, .5, .82, function () { return bench.offsetHeight; }) },
    enter: function (T) {
      stagger(T, [title,caption], 20, 80);
      stagger(T, Array.prototype.slice.call(list.children).concat(detail), 230, 72);
    }
  };
});

if (D.manners) slide('manners', { scene: 'scene-noon', cls: 'mirror' }, function (s) {
  var M = D.manners, f = M.fbombs, t = M.thanks, sweet = t > f;
  var head = lineNode(copy('manners', 0), 'hl'), quip = lineNode(copy('manners', 1), 'line quip');
  // Two sides of one dial. The arcs encode the exact shares, while the
  // captions below stay readable even when one side has no calls at all.
  var arena = el('div', 'arena'), dial = el('div', 'temper');
  var svg = sv('svg', {viewBox: '0 0 320 320', 'aria-hidden': 'true'}, dial);
  var total = f + t, arcs = [];
  sv('circle', {cx:160,cy:160,r:144,class:'temper-base'},svg);
  for (var i = 0; i < 60; i++) {
    sv('line', {x1:160, y1:2, x2:160, y2:i % 5 ? 6 : 10,
      transform:'rotate(' + (6*i) + ' 160 160)', class:'temper-tick'}, svg);
  }
  function side(key, value, direction) {
    var share = total ? value / total : 0;
    if (!share) return;
    var circle = sv('circle', {cx:160,cy:160,r:144,pathLength:100,class:'temper-arc ' + key,
      transform:'translate(160 160) scale(' + direction + ' 1) rotate(-90) translate(-160 -160)'},svg);
    var length = share === 1 ? 100 : Math.max(.1, share * 100 - 1.4);
    circle.setAttribute('stroke-dasharray', length + ' 100');
    arcs.push({circle:circle, length:length});
  }
  side('storm', f, -1); side('love', t, 1);
  function plush(pose) {
    var image = el('img', 'temper-pet ' + pose);
    image.alt = ''; image.src = ASSET['plush-' + pose] || ASSET.guide;
    return image;
  }
  var storm = plush('storm'), heart = plush('love');
  add(dial, storm, heart);
  var left = bigNum(int(f), 'sm'), right = bigNum(int(t), 'sm');
  function reading(value, label, side) {
    return add(el('div', 'reading ' + side), value, el('span', '', label));
  }
  var pair = add(el('div', 'tally'), reading(left, f === 1 ? 'f-bomb' : 'f-bombs', 'storm'),
    reading(right, t === 1 ? 'thank-you' : 'thank-yous', 'love'));
  add(arena, dial, pair);
  add(s, kicker('manners'), head, arena, quip);
  [head, quip].forEach(pre);
  return {
    buddy: { pose: sweet ? {eyes:'heart', fx:['blush']} : {eyes:'angry', fx: ['steam-puffs']}, at: corner('br', sz(.16, 60, 80)) },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      countUp(T, left, f, int, 1750, 440);
      countUp(T, right, t, int, 1750, 440);
      if (!reduced) {
        T.anim(svg, [{opacity:0, transform:'scale(.85) rotate(-12deg)'}, {opacity:1,transform:'none'}], {dur:900,fill:'backwards'});
        arcs.forEach(function (a) { T.tween(1700, function (k) {
          a.circle.style.strokeDashoffset = String(a.length * (1-k));
        }, {ease:Ease.inOutSine}); });
        [storm, heart].forEach(function (pet, i) {
          var dir = i ? 1 : -1;
          T.anim(pet, [{opacity:0,transform:'translate(' + dir * 28 + 'px,28px) rotate(' + dir * 12 + 'deg)'},
            {opacity:1,transform:'translate(0,-5px)',offset:.68},{transform:'none'}], {delay:360 + i*220,dur:920,fill:'backwards'});
        });
        T.at(2100, function () {
          if (f) T.anim(storm, [0,-4,3,-2,1,0].map(function (a) { return {transform:'rotate(' + a + 'deg)'}; }), {dur:460});
          if (t) T.anim(heart, [{transform:'none'}, {transform:'translateY(-10%) rotate(5deg)'}, {transform:'none'}], {dur:820,delay:320});
        });
      }
      stagger(T, [quip], 2450, 0);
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
      // Reserve the final size up front. Only the graph stroke is drawn over time.
      if (!reduced) {
        T.anim(sheet, [{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],
          {dur:410,delay:160,fill:'backwards'});
        T.tween(1350, function (k) { ln.style.strokeDashoffset = String(1 - k); }, {delay:400, ease:Ease.inOutSine});
      }
      dots.forEach(function (g, i) { T.at(600 + i * 1550, function () { g.style.opacity = ''; T.anim(g, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { feel: 'pop' }); }); });
      stagger(T, [quip], 2400, 0);
    }
  };
});

/* A frosted purse and a little flurry that lands on the estimate. */
if (D.priciest) slide('priciest', { scene: 'scene-spotlight', dur: 8500 }, function (s) {
  var P = D.priciest, lead = lineNode(copy('priciest', 0), 'hl sm'), quip = lineNode(copy('priciest', 1), 'line quip');
  var pocket = el('div', 'pocket'), num = bigNum('$' + int(P.usd));
  var card = P.quote ? noteCard(P.quote, day(P.day) + (P.model ? ' · ' + P.model.toLowerCase() : ''), 'pri') : null;
  pocket.setAttribute('aria-hidden', 'true');
  add(s, kicker('priciest prompt'), lead, pocket, num, quip, card);
  [lead, quip, card, num].forEach(pre);
  return {
    buddy: { pose: { prop: 'monocle', brows: 'raised', mouth: 'worried', fx: ['sweat-drop'] },
      at: onEl(pocket, .5, .82, function () { return pocket.offsetHeight; }), delay: 260 },
    enter: function (T) {
      stagger(T, [lead], 60, 0);
      var rand = rng(492);
      for (var i = 0; i < 16; i++) {
        var a = 2 * Math.PI * i / 16, mote = el('i');
        var radius = .47 + rand() * .16;
        mote.style.left = (50 + Math.cos(a) * radius * 100) + '%';
        mote.style.top = (50 + Math.sin(a) * radius * 80) + '%';
        mote.style.opacity = String(rand() * .6 + .38);
        pocket.appendChild(mote);
        if (!reduced) T.anim(mote, [
          {transform:'translateY(-42px) scale(.2)',opacity:0},
          {transform:'translateY(-10px) scale(1.3)',opacity:1,offset:.55},
          {transform:'none'}
        ], {dur:1150+rand()*500,delay:200+i*60,fill:'backwards'});
      }
      dotIn(T, num, P.usd, function (v) { return '$' + int(v); }, 700, 1350);
      stagger(T, [quip, card], 1750, 270);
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
      cards.forEach(function (c, k) {
        T.at(240 + k * 85, function () {
          shown(c);
          T.anim(c, [{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}], {feel:'settle',dur:480});
        });
      });
      stagger(T, [quip, away], 480 + cards.length * 85, 120);
    }
  };
});

/* ── 12. mission control ─────────────────────────────────────────────── */
if (D.managing) slide('team', { scene: 'scene-snowfield', cls: 'mirror', dur: 9400 }, function (s) {
  var M = D.managing, head = lineNode(copy('team', 0), 'hl', 'h1'), n = head.querySelector('.em');
  n.classList.add('num', 'inline');
  n.style.setProperty('--len', int(M.total).length);
  n.textContent = int(M.total);
  head.setAttribute('aria-label', head.textContent);
  n.setAttribute('aria-hidden', 'true');
  var quip = lineNode(copy('team', 1), 'line quip');
  var note = M.peakMonth && copy('team', 2) ? lineNode(copy('team', 2), 'launch-peak') : null;
  var box = el('div', 'orbits'), spin = el('div', 'spin'), field = el('canvas', 'field'), glints = el('canvas', 'twinkle');
  var count = Math.min(M.total, 1000);
  var key = M.total > count ? el('p', 'launch-key', int(M.total) + ' launches across ' + int(count) + ' stars') : null;
  box.setAttribute('aria-hidden', 'true');
  add(box, add(spin, glints, field));
  add(s, kicker('mission control'), head, box, note, quip, key);
  [head, quip, note, key].forEach(pre);
  return {
    buddy: { pose: { prop: 'pilot', mouth: 'smile' }, at: onEl(box, .5, .65, function () { return box.offsetWidth * .46; }), delay: 80 },
    enter: function (T) {
      stagger(T, [head], 50, 0);
      galaxy(T, { box: box, spin: spin, field: field, glints: glints, count: count }, M, n, function () {
        stagger(T, [note, quip, key], 0, 140);
      });
    }
  };
});

/** Round cumulative boundaries, never individual months. Undated launches keep their own band. */
function launchBands(M, count) {
  var starts = 0, bands = [];
  M.months.forEach(function (m) {
    starts += m.n;
    bands.push({ end: Math.round(starts * count / M.total), peak: m.month === M.peakMonth });
  });
  if (starts < M.total) bands.push({ end: count, peak: false });
  return bands;
}

/** Reusable lit beads and four-point stars. The same highlights sit on the warm peak and the icy orbits. */
function launchStar(col, star) {
  var tile = el('canvas'), g = tile.getContext('2d');
  tile.width = tile.height = 64;
  var halo = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, col); halo.addColorStop(.38, rgba(col, .38)); halo.addColorStop(1, rgba(col, 0));
  g.fillStyle = halo; g.fillRect(0, 0, 64, 64);
  var shine = g.createRadialGradient(28, 26, 0, 30, 30, 16);
  shine.addColorStop(0, '#fff'); shine.addColorStop(.24, 'rgba(255,255,255,.8)'); shine.addColorStop(.87, col); shine.addColorStop(1, col);
  g.fillStyle = shine; g.beginPath();
  if (star) {
    g.moveTo(32, 3); g.quadraticCurveTo(34, 30, 56, 32); g.quadraticCurveTo(34, 34, 32, 61);
    g.quadraticCurveTo(30, 34, 8, 32); g.quadraticCurveTo(30, 30, 32, 3);
  } else g.arc(32, 32, 14, 0, Math.PI * 2);
  g.fill();
  return tile;
}

/** Launch from the pilot's paw, month by month. Only the brief flight draws on the shared clock.
 * Landed stars accumulate in a backing canvas, then the compositor takes over the drift and glints. */
function galaxy(T, V, M, counter, done) {
  var N = V.count, bands = launchBands(M, N);
  var size = V.box.clientWidth, c = size / 2, dark = isDark(), rand = rng(773), tau = Math.PI * 2;
  var field = fitCanvas(V.field, size, size), glints = fitCanvas(V.glints, size, size);
  // Keep the composition square and scale it with the card on resize.
  [V.field, V.glints].forEach(function (e) { e.style.width = e.style.height = '100%'; });
  var colors = dark ? ['#6798ff', '#95dbff', '#b3a2ff', '#ffa958'] : ['#4468da', '#5daafa', '#9273dc', '#ea8c37'];
  var beads = colors.map(function (color) { return [launchStar(color, false), launchStar(color, true)]; });
  var rings = Math.min(8, Math.ceil(Math.sqrt(N / 34))), dots = [], band = 0;
  var tilt = -.32, cos = Math.cos(tilt), sin = Math.sin(tilt), start = -2.44, stretch = rings === 1 ? 1 : .82;
  var spacing = c * .45 / rings, trail = glints.createLinearGradient(0, 0, size, size);
  trail.addColorStop(0, dark ? '#a9eaff' : '#7096ed'); trail.addColorStop(.45, '#ffffff66');
  trail.addColorStop(1, dark ? '#c2afff' : '#8685e6');
  glints.strokeStyle = trail; glints.lineWidth = rings === 1 ? 1.35 : .85;
  function project(angle, r) {
    var u = Math.cos(angle) * r, v = Math.sin(angle) * r * stretch;
    return { x: c + u * cos - v * sin, y: c + v * cos + u * sin };
  }
  for (var j = 0; j < rings; j++) {
    var radius = c * .53 + spacing * (j + .5), end = Math.round(N * (j + 1) * (1 + .25 * j / rings) / (rings + .25 * (rings - 1)));
    glints.beginPath(); glints.ellipse(c, c, radius, radius * stretch, tilt, 0, tau); glints.stroke();
    var count = end - dots.length, step = tau / count;
    var diameter = Math.min(c * .093, spacing * .76, step * radius * .76);
    for (var i = 0; i < count; i++) {
      while (dots.length >= bands[band].end) band++;
      var a = start + step * (i + .5 + (rand() - .5) * .42);
      var rad = radius + (rings > 1 ? (rand() - .5) * spacing * .54 : 0);
      var point = project(a, rad);
      var star = i % 7 === 0 || N <= 12, color = bands[band].peak ? 3 : band % 3;
      var w = diameter * (star ? 1.9 : 1 + rand() * 1.17);
      dots.push({ x: point.x, y: point.y, a: a, r: rad, w: w, sprite: beads[color][star ? 1 : 0], color: colors[color] });
      if (star) {
        glints.fillStyle = '#fff'; glints.beginPath(); glints.arc(point.x, point.y, Math.max(.8, w * .1), 0, tau); glints.fill();
      }
    }
  }
  function land(g, d) { g.drawImage(d.sprite, d.x - d.w / 2, d.y - d.w / 2, d.w, d.w); }
  function finish() {
    field.clearRect(0, 0, size, size);
    dots.forEach(function (d) { land(field, d); });
    counter.textContent = int(M.total);
    V.spin.classList.add('settled');
    done();
  }
  if (reduced) { finish(); return; }
  counter.textContent = '0';
  var rest = el('canvas'), rg = fitCanvas(rest, size, size), landed = 0, previous = 0;
  var WAIT = 560, FLIGHT = compactMotion ? 480 : 880, STAGGER = Math.min(2400, 1320 + N * 5);
  function inFlight(d, p) {
    return project(lerp(start, d.a, Ease.inOutSine(p)), lerp(c * .44, d.r, Ease.outCubic(p)));
  }
  T.every(function (now, dt, elapsed) {
    var t = elapsed - WAIT;
    if (t < 0) return;
    if (t >= STAGGER + FLIGHT) { rest.width = rest.height = 1; finish(); return false; }
    var sent = Math.min(N, Math.ceil(N * t / STAGGER));
    while (landed < sent && t >= STAGGER * landed / N + FLIGHT) land(rg, dots[landed++]);
    field.clearRect(0, 0, size, size);
    field.drawImage(rest, 0, 0, size, size);
    for (var i = landed; i < sent; i++) {
      var d = dots[i], p = (t - STAGGER * i / N) / FLIGHT, point = inFlight(d, p);
      // Sample a fixed time behind the head so the tail stays short even on a slow frame.
      if ((!compactMotion && i % 3 === 0) || N < 45) {
        var tail = inFlight(d, Math.max(0, p - .05));
        field.globalAlpha = .53 * Math.sin(p * Math.PI);
        field.strokeStyle = d.color; field.lineWidth = 1.4;
        field.beginPath(); field.moveTo(tail.x, tail.y); field.lineTo(point.x, point.y); field.stroke();
      }
      field.globalAlpha = Math.min(1, p * 7);
      var w = d.w * (1 + .38 * Math.sin(p * Math.PI));
      field.drawImage(d.sprite, point.x - w / 2, point.y - w / 2, w, w);
    }
    field.globalAlpha = 1;
    if (sent !== previous) { counter.textContent = int(Math.round(sent * M.total / N)); previous = sent; }
  });
}

/* ── 13. last words ───────────────────────────────────────────────────── */
if (D.last) slide('last', { scene: 'scene-night-snow', mood: 'night', dur: 8200 }, function (s) {
  var lead = lineNode(copy('last', 0), 'hl sm'), card = promptCard(D.last, 'last');
  card.classList.add('paper', 'night');
  var mail = el('div', 'mail-spot');
  add(s, kicker('last words'), lead, mail, card);
  [lead, card].forEach(pre);
  return {
    // waves goodbye, with a tiny tear
    buddy: { pose: { eyes: 'crying', mouth: 'smile', fx: ['blush'], wave: true }, at: onEl(mail, .5, .82, function () { return mail.offsetHeight; }), delay: 200 },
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

/* One unframed portrait. The same illustration carries through to the export. */
slide('personality', { scene: 'scene-snowfield', dur: 8400 }, function (s) {
  var portrait = el('div','portrait'), img = el('img','portrait-art');
  var name = el('h1','portrait-name',pr.name), line = el('p','portrait-line',pr.line);
  var meta = add(el('div','portrait-meta'), el('span','',pr.rarity), el('span','',pr.code));
  var traits = el('ul','portrait-traits');
  pr.traits.forEach(function (t) { traits.appendChild(el('li','',t)); });
  img.alt = ''; img.decoding = 'async';
  img.onerror = function () { img.onerror = null; img.src = ASSET['guide']; };
  img.src = ASSET[emblemKey(isDark())] || ASSET.guide;
  portrait.appendChild(img);
  s.dataset.rarity = pr.rarity;
  add(s, kicker('your agent personality'), portrait, name, meta, line, traits);
  [portrait, name, meta, line, traits].forEach(pre);
  return {
    enter: function (T) {
      Music.duck(true);
      T.onDispose(function () { Music.duck(false); });
      T.at(1000, function () { Music.duck(false); });
      stagger(T, [portrait, name, meta, line, traits], 50, 112);
    }
  };
});

/* ── 15. share ────────────────────────────────────────────────────────── */
slide('share', { scene: null, hold: true, share: true, noBar: true }, function (s) {
  return { enter: function (T) { openShare(T); } };
});
