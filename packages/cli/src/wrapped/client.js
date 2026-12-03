// The Wrapped page runtime. Plain browser JS, inlined into one self-contained HTML file.
// Rules: data arrives only through the JSON block and is only ever written with textContent;
// nothing here builds HTML from strings, and nothing reaches the network (the page's CSP forbids it).
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('wrapped-data').textContent);
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DUR = 6500;

  /* ── tiny helpers ─────────────────────────────────────────────── */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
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
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function mon(ym) { return MON[Number(ym.slice(5, 7)) - 1] || ym; }
  function day(d) { return mon(d) + ' ' + Number(d.slice(8, 10)); }
  function hr(h) { h = ((h % 24) + 24) % 24; return h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? h + 'am' : (h - 12) + 'pm'; }
  function nb(s) { return String(s).replace(/ /g, '\u00a0'); }
  function plural(n, a, b) { return n === 1 ? a : (b || a + 's'); }
  /** A headline with exactly one accent word: parts = [before, accent, after]. */
  function headline(cls, before, accent, after) {
    var h = el('h1', 'hl r ' + (cls || ''));
    if (before) h.appendChild(document.createTextNode(before));
    if (accent) h.appendChild(el('em', '', accent));
    if (after) h.appendChild(document.createTextNode(after));
    return h;
  }
  function kick(text) { return el('p', 'kick r', '// ' + text); }
  function body(parts) {
    var p = el('p', 'body r');
    parts.forEach(function (x) { if (typeof x === 'string') p.appendChild(document.createTextNode(x)); else if (x) p.appendChild(el('b', '', x.b)); });
    return p;
  }
  /** Hero number: counts up from 0 to `to` and is set with `fmt`; `unit` is drawn smaller after it. */
  function hero(to, fmt, unit) {
    var h = el('div', 'hero r');
    var n = el('span', '', fmt(to));
    n.dataset.to = String(to);
    h.appendChild(n);
    if (unit) h.appendChild(el('small', '', unit));
    h._fmt = fmt; h._n = n;
    return h;
  }
  function stagger(nodes) { var i = 0; nodes.forEach(function (n) { if (n && n.classList && n.classList.contains('r')) n.style.setProperty('--i', String(i++)); }); }

  var me = { name: store('slopie.name') || D.name, plan: store('slopie.plan') };
  if (D.name === 'you' && me.name === 'you') me.name = 'you';
  var PLANS = [['pro', 'Claude Pro', 20], ['max5', 'Max $100', 100], ['max20', 'Max $200', 200], ['gpt', 'ChatGPT Pro', 200], ['api', 'API / pay as you go', 0], ['skip', 'skip', -1]];
  function planOf(id) { for (var i = 0; i < PLANS.length; i++) if (PLANS[i][0] === id) return PLANS[i]; return null; }
  function multiple() {
    var p = planOf(me.plan);
    if (!p || p[2] <= 0 || !D.bill) return null;
    return D.bill.exact / (p[2] * D.bill.activeMonths);
  }
  function multText(m) { return m >= 10 ? int(m) : (Math.round(m * 10) / 10).toString(); }
  function roast(m) {
    var p = planOf(me.plan);
    if (p && p[0] === 'api') return 'you paid list price for every token. finance knows your name.';
    if (m === null) return '';
    if (m >= 20) return 'the plan is subsidising you. somewhere, an accountant is weeping.';
    if (m >= 5) return 'your money’s worth, several times over. the flat plan never stood a chance.';
    if (m >= 1.2) return 'you got your money’s worth. responsible, almost.';
    return 'you’re paying for a gym you rarely visit.';
  }
  function post() {
    var m = multiple();
    return m !== null && m >= 1.5 ? D.post.withMultiple.replace('{x}', multText(m)) : D.post.plain;
  }

  /* ── calendar levels ─────────────────────────────────────────── */
  var nz = D.calendar.counts.filter(function (c) { return c > 0; }).sort(function (a, b) { return a - b; });
  function q(p) { return nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1; }
  var CUT = [q(.2), q(.45), q(.7), q(.9)];
  function level(c) { if (!c) return 0; var l = 1; for (var i = 0; i < CUT.length; i++) if (c > CUT[i]) l = i + 2; return Math.min(5, l); }
  var startDow = (function () { var d = new Date(D.calendar.start + 'T00:00:00Z'); return (d.getUTCDay() + 6) % 7; })();
  /** Split the year into two half-year bands of weeks: [{cells:[{c, i}|null], months:[...]}]. */
  function bands() {
    var counts = D.calendar.counts, half = Math.ceil(counts.length / 2 / 7) * 7 - startDow, out = [];
    [[0, half], [half, counts.length]].forEach(function (r, b) {
      var lead = b === 0 ? startDow : (startDow + half) % 7, cells = [];
      for (var k = 0; k < lead; k++) cells.push(null);
      for (var i = r[0]; i < r[1]; i++) cells.push({ c: counts[i], i: i });
      var ms = [];
      for (var j = r[0]; j < r[1]; j++) { var dd = dateAt(j); if (dd.slice(8, 10) === '01' || j === r[0]) { if (ms.indexOf(mon(dd)) < 0) ms.push(mon(dd)); } }
      out.push({ cells: cells, months: ms });
    });
    return out;
  }
  function dateAt(i) { var t = Date.parse(D.calendar.start + 'T00:00:00Z') + i * 86400000; return new Date(t).toISOString().slice(0, 10); }

  /* ── slides ──────────────────────────────────────────────────── */
  var S = [];
  function slide(id, build, opts) { S.push({ id: id, build: build, o: opts || {} }); }

  slide('cover', function (copy, vis) {
    var name = el('span', 'name', me.name);
    name.contentEditable = 'plaintext-only';
    if (name.contentEditable !== 'plaintext-only') name.contentEditable = 'true';
    name.spellcheck = false;
    name.setAttribute('role', 'textbox');
    name.setAttribute('aria-label', 'your name');
    name.addEventListener('input', function () {
      var v = (name.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      me.name = v || 'you'; store('slopie.name', v || null); drawShare();
    });
    name.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
    name.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    var b = el('p', 'body r');
    add(b, document.createTextNode('for '), name, document.createTextNode('. ' + int(D.totals.prompts) + ' prompts, ' + int(D.calendar.activeDays) + ' days, and one verdict at the end.'));
    var play = el('button', 'play r'); add(play, el('span', '', 'Play'), el('i'));
    play.addEventListener('click', function (e) { e.stopPropagation(); go(1); });
    add(copy, kick('your year with coding agents'), headline('', D.label === 'all time' ? 'All time, ' : D.label + ', ', 'wrapped.'), b, play);
    if (D.range) add(copy, el('p', 'note r', 'covers ' + D.range + ', the dates you asked for.'));
    if (D.logsStart) add(copy, el('p', 'note r', 'your logs start ' + day(D.logsStart) + '. Claude Code deletes transcripts after 30 days unless cleanupPeriodDays is set in ~/.claude/settings.json.'));
    var byMonth = new Array(12).fill(0);
    D.calendar.counts.forEach(function (c, i) { byMonth[Number(dateAt(i).slice(5, 7)) - 1] += c; });
    var max = Math.max.apply(null, byMonth.concat([1]));
    var eq = el('div', 'eq');
    byMonth.forEach(function (v, i) { var b2 = el('i'); b2.style.setProperty('--s', String(Math.max(.04, v / max))); b2.style.setProperty('--i', String(i)); eq.appendChild(b2); });
    var lab = el('div', 'eq-lab mono'); add(lab, el('span', '', 'Jan'), el('span', '', 'Dec'));
    add(vis, add(el('div', 'panel'), eq, lab));
  }, { cover: true, card: function (c) { drawEq(c); } });

  var tier = D.tiers[D.tokens.tier];
  slide('tokens', function (copy, vis) {
    var big = D.tokens.value >= 1e9 ? 'billions' : D.tokens.value >= 1e6 ? 'millions' : 'thousands';
    add(copy, kick('the scale'), headline('', 'You moved ', big, ' of tokens.'), hero(D.tokens.value, short),
      body([int(D.tokens.value) + ' tokens, cache included. About ', { b: int(D.tokens.novels) + ' ' + plural(D.tokens.novels, 'novel') }, ' of text.']));
    var lad = el('div', 'ladder');
    D.tiers.forEach(function (t, i) {
      var r = el('div', 'rung r' + (i === D.tokens.tier ? ' here' : i < D.tokens.tier ? ' past' : ''));
      var l = el('span', '', t.name);
      if (i === D.tokens.tier) l.appendChild(el('span', 'you', 'you'));
      add(r, l, el('span', '', i === 0 ? 'under ' + D.tiers[1].minShort : t.minShort + '+'));
      r.style.setProperty('--i', String(i + 2));
      lad.appendChild(r);
    });
    var wrap = add(el('div', 'panel'), lad, el('p', 'tierline', D.tierLine), el('p', 'cap', 'tiers, not a ranking. fixed thresholds on tokens.'));
    add(vis, wrap);
  }, { confetti: 1100, card: function (c) { drawLadder(c); } });

  if (D.bill) slide('bill', function (copy, vis) {
    add(copy, kick('the bill'), headline('', 'Priced like the ', 'API', ' would bill it.'), hero(D.bill.usd, usd),
      body(['at list prices, across ', { b: D.bill.activeMonths + ' active ' + plural(D.bill.activeMonths, 'month') }, (D.year ? ' in ' + D.year : '') + '. what did you actually pay?']));
    var pk = el('div', 'picker r'); pk.style.setProperty('--i', '3');
    var chips = el('div', 'chips'), res = el('div', 'mult');
    function render() {
      chips.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('sel', c.dataset.p === me.plan); });
      res.textContent = '';
      var m = multiple(), p = planOf(me.plan);
      if (m !== null) {
        var x = el('div', 'x', '≈' + multText(m) + '×'); x.appendChild(el('small', '', 'over ' + D.bill.activeMonths + ' active ' + plural(D.bill.activeMonths, 'month')));
        add(res, x, el('p', '', roast(m)));
      } else if (p && p[0] === 'api') add(res, el('div', 'x', '1×'), el('p', '', roast(null)));
      else add(res, el('p', 'wait', p && p[0] === 'skip' ? 'fair. the number speaks for itself.' : 'pick one. it stays on this machine.'));
      drawShare();
    }
    PLANS.forEach(function (p) {
      var c = el('button', 'chip', p[1]); c.dataset.p = p[0];
      c.addEventListener('click', function (e) { e.stopPropagation(); me.plan = p[0]; store('slopie.plan', p[0]); render(); pauseFor(); });
      chips.appendChild(c);
    });
    add(pk, el('h3', '', 'What do you actually pay a month?'), chips, res);
    vis.appendChild(pk);
    render();
  }, { card: function (c) { drawPlan(c); } });

  slide('days', function (copy, vis) {
    var b = ['longest streak: ', { b: D.calendar.streak + ' ' + plural(D.calendar.streak, 'day') + ' in a row' }, '.'];
    if (D.calendar.busiest) b.push(' busiest: ' + day(D.calendar.busiest.day) + ', ' + int(D.calendar.busiest.prompts) + ' prompts.');
    add(copy, kick('showed up'), headline('', 'Days you ', 'showed up', '.'), hero(D.calendar.activeDays, int, D.year && !D.range ? ' / ' + D.calendar.counts.length : ''), body(b));
    var cal = el('div', 'cal r'); cal.style.setProperty('--i', '3');
    bands().forEach(function (bd, bi) {
      var m = el('div', 'months mono'); bd.months.forEach(function (x) { m.appendChild(el('span', '', x)); });
      var g = el('div', 'band');
      bd.cells.forEach(function (c, k) {
        var i = el('i');
        if (!c) i.className = 'x';
        else { var lv = level(c.c); if (lv) i.className = 'l' + lv; i.style.setProperty('--d', String(Math.floor(k / 7) * 7 + (k % 7) * 3 + bi * 60)); }
        g.appendChild(i);
      });
      add(cal, add(el('div'), m, g));
    });
    if (D.calendar.span !== 'year') cal.appendChild(el('p', 'cap', 'the calendar shows the last 53 weeks; the counts cover everything scanned.'));
    vis.appendChild(cal);
  }, { card: function (c) { drawCalendar(c); } });

  var C = D.clock;
  if (C) slide('clock', function (copy, vis) {
    var owl = C.persona === 'night owl' && C.lateNightPct !== null;
    add(copy, kick('your clock'), headline('', 'You’re ' + (C.persona === 'early bird' ? 'an ' : 'a '), C.persona, '.'),
      owl ? hero(Math.round(C.lateNightPct), function (v) { return Math.round(v) + '%'; }) : hero(C.peakHour === null ? 0 : C.peakHour, function (v) { return hr(Math.round(v)); }),
      body(owl ? ['of your days ended after 1am. peak hour: ', { b: hr(C.peakHour) }, C.angriestHour !== null ? '. angriest at ' + hr(C.angriestHour) + (C.calmestHour !== null ? ', a saint at ' + hr(C.calmestHour) + '.' : '.') : '.']
        : ['your busiest hour.', C.angriestHour !== null ? ' angriest at ' + hr(C.angriestHour) + (C.calmestHour !== null ? ', a saint at ' + hr(C.calmestHour) + '.' : '.') : '']));
    var max = Math.max.apply(null, C.hours.concat([1]));
    var bars = el('div', 'hbars');
    C.hours.forEach(function (v, h) {
      var b = el('i', h === C.peakHour ? 'pk' : (h >= 22 || h < 5) ? 'ng' : '');
      b.style.setProperty('--s', String(Math.max(.02, v / max))); b.style.setProperty('--i', String(h)); bars.appendChild(b);
    });
    var t = el('div', 'ticks mono'); ['12am', '6am', '12pm', '6pm', '11pm'].forEach(function (x) { t.appendChild(el('span', '', x)); });
    add(vis, add(el('div', 'hours r'), bars, t));
  }, { card: function (c) { drawHours(c); } });

  if (D.models) slide('quiz', function (copy, vis, s) {
    var b = body(['by share of everything your agents wrote back. ', { b: 'guess first.' }]);
    add(copy, kick('quick quiz'), headline('', 'Which model did the ', 'most', ' work?'), b);
    var qz = el('div', 'quiz r'); qz.style.setProperty('--i', '3');
    var pct = {}; D.models.bars.forEach(function (x) { pct[x.label] = x.pct; });
    var top = D.models.bars[0].pct || 1;
    D.models.options.forEach(function (label, k) {
      var o = el('button', 'opt'); o.dataset.l = label;
      var f = el('div', 'fill');
      var left = el('span'); add(left, el('span', 'k', String(k + 1)), document.createTextNode(label));
      add(o, f, left, el('span', 'pct', (pct[label] || 0) + '%'));
      o.addEventListener('click', function (e) { e.stopPropagation(); reveal(label); });
      qz.appendChild(o);
    });
    function reveal(guess) {
      if (qz.classList.contains('done')) return;
      qz.classList.add('done');
      qz.querySelectorAll('.opt').forEach(function (o) {
        var l = o.dataset.l;
        o.querySelector('.fill').style.transform = 'scaleX(' + Math.max(.03, (pct[l] || 0) / top * .92) + ')';
        if (l === D.models.answer) o.classList.add('ok');
        if (l === guess) o.classList.add('pick');
      });
      b.textContent = '';
      var right = guess === D.models.answer;
      add(b, document.createTextNode((guess ? (right ? 'correct. ' : 'not quite. ') : '') + 'it was '), el('b', '', D.models.answer),
        document.createTextNode(': ' + (pct[D.models.answer] || 0) + '% of everything your agents wrote back.'));
      s.answered = true; restartClock();
    }
    s.reveal = reveal;
    s.key = function (k) { var o = D.models.options[k - 1]; if (o) reveal(o); };
    vis.appendChild(qz);
  }, { hold: true, card: function (c) { drawQuiz(c); } });

  if (D.eras) slide('eras', function (copy, vis) {
    var E = D.eras, one = E.segments.length === 1;
    add(copy, kick('model eras'), one ? headline('', 'One model, ', 'all year', '.') : headline('', 'From ' + nb(E.first) + ' to ', nb(E.last), '.'),
      body(one ? ['you never strayed from ', { b: E.first }, '.'] : [{ b: E.segments.length + ' changes at the top' }, '. you started ' + (D.year || 'the year') + ' on ' + E.first + ' and you’re ending it on ' + E.last + '.']));
    var total = E.segments.reduce(function (a, s) { return a + s.months; }, 0) || 1;
    var g = el('div', 'gantt r'); g.style.setProperty('--i', '3');
    var at = 0;
    E.segments.forEach(function (sg, i) {
      var last = i === E.segments.length - 1, endM = Number(sg.from.slice(5, 7)) + sg.months - 2;
      var row = el('div', 'grow' + (last ? ' last' : ''));
      row.appendChild(el('span', 'when', sg.months > 1 ? mon(sg.from) + '–' + MON[Math.min(11, endM)] : mon(sg.from)));
      row.appendChild(el('span', 'who', sg.label));
      var tr = el('div', 'track'), seg = el('div', 'seg');
      seg.style.left = (at / total * 100) + '%'; seg.style.width = (sg.months / total * 100) + '%'; seg.style.setProperty('--i', String(i));
      add(tr, seg); row.appendChild(tr); g.appendChild(row); at += sg.months;
    });
    vis.appendChild(g);
  }, { card: function (c) { drawGantt(c); } });

  if (D.manners) slide('manners', function (copy, vis) {
    var M = D.manners, salty = M.fbombs >= M.thanks;
    var r = M.ratio !== null ? (salty ? M.ratio : Math.round(M.thanks / Math.max(1, M.fbombs) * 10) / 10) : null;
    var tail = [];
    if (M.nemesis) tail.push('you swear most at ', { b: M.nemesis });
    if (M.softSpot) tail.push(M.nemesis ? ', and you’re sweetest to ' : 'you’re sweetest to ', { b: M.softSpot });
    if (tail.length) tail.push('.');
    add(copy, kick('manners'), headline('', 'Your manners, ', 'audited', '.'),
      r !== null ? hero(r, function (v) { return (Math.round(v * 10) / 10).toString(); }, salty ? ' f-bombs' : ' thanks') : hero(salty ? M.fbombs : M.thanks, int),
      body([r !== null ? (salty ? 'for every thank-you. ' : 'for every f-bomb. ') : (salty ? 'f-bombs, and not one thank-you. ' : 'thank-yous, and not one f-bomb. ')].concat(tail)));
    var max = Math.max(M.fbombs, M.thanks, 1);
    var bal = el('div', 'bal r'); bal.style.setProperty('--i', '3');
    [[M.fbombs, 'f-bombs', ''], [M.thanks, 'thank-yous', 'soft']].forEach(function (x, i) {
      var col = el('div', 'col ' + x[2]), bar = el('div', 'bar');
      bar.style.height = Math.max(2, x[0] / max * 100) + '%'; bar.style.setProperty('--i', String(i));
      var top = el('div'); add(top, el('div', 'n', int(x[0])), el('div', 'w', x[1]));
      add(col, top, bar); bal.appendChild(col);
    });
    vis.appendChild(bal);
  }, { card: function (c) { drawBalance(c); } });

  if (D.talk && (D.talk.phrase || D.talk.petName || D.talk.nudge)) slide('talk', function (copy, vis) {
    var T = D.talk, b = [];
    if (T.petName) b.push('you call your agent ', { b: '“' + T.petName + '”' }, ' (' + int(T.petCount) + '×). ');
    if (T.nudge) b.push('you typed ', { b: '“' + T.nudge + '”' }, ' ' + int(T.nudgeCount) + ' times.');
    if (T.phrase) add(copy, kick('how you talk'), headline('', 'Your catchphrase, ', 'on repeat', '.'), hero(T.phraseCount, function (v) { return '×' + int(v); }), body(b));
    else add(copy, kick('how you talk'), headline('', 'You have a ', 'type', '.'), hero(T.petCount || T.nudgeCount, function (v) { return '×' + int(v); }), body(b));
    var w = el('div', 'words r'); w.style.setProperty('--i', '3');
    var rows = [];
    if (T.phrase) { rows.push([T.phrase, T.phraseCount, 'catchphrase']); T.runnersUp.forEach(function (r) { rows.push([r.phrase, r.count, '']); }); }
    else { if (T.petName) rows.push([T.petName, T.petCount, 'pet name']); if (T.nudge) rows.push([T.nudge, T.nudgeCount, 'nudge']); }
    rows.slice(0, 3).forEach(function (r, i) {
      var row = el('div', 'word w' + i), q2 = el('q', '', r[0]), right = el('span', '', '×' + int(r[1]));
      add(row, q2, right);
      if (r[2]) { var lb = el('div', 'lbl', r[2]); w.appendChild(lb); }
      w.appendChild(row);
    });
    vis.appendChild(w);
  }, { card: function (c) { drawWords(c); }, cardText: function () {
    // The image never carries a typed phrase: counts and fixed labels only.
    var T = D.talk, n = T.phrase ? T.phraseCount : (T.petCount || T.nudgeCount);
    return { kick: '// how you talk', hl: T.phrase ? 'Your catchphrase, on repeat.' : 'You have a type.', hero: '\u00d7' + int(n), body: 'one phrase, typed ' + int(n) + ' times. the words stay on my machine.' };
  } });

  if (D.priciest) slide('priciest', function (copy, vis) {
    var P = D.priciest;
    add(copy, kick('the priciest sentence'), headline('', 'Your most ', 'expensive', ' sentence.'), hero(P.usd, usd),
      body([{ b: int(P.timesMedian) + '×' }, ' your median prompt. ' + day(P.day) + (P.model ? ', on ' + P.model : '') + '.']));
    var rc = el('div', 'receipt r'); rc.style.setProperty('--i', '3');
    var red = el('div', 'redact');
    [92, 100, 84, 96, 58].forEach(function (w, i) { var b = el('i'); b.style.width = w + '%'; b.style.setProperty('--i', String(i)); red.appendChild(b); });
    var foot = el('div', 'rfoot mono');
    foot.appendChild(el('span', '', usd(P.usd) + ' · ' + day(P.day)));
    if (P.quote) {
      var tg = el('button', 'link', 'show it (stays on this machine)'), shown = false;
      tg.addEventListener('click', function (e) {
        e.stopPropagation(); shown = !shown; pauseFor();
        red.textContent = '';
        if (shown) red.appendChild(el('p', 'quote', '“' + P.quote + '”'));
        else [92, 100, 84, 96, 58].forEach(function (w) { var b = el('i'); b.style.width = w + '%'; b.style.transform = 'none'; red.appendChild(b); });
        tg.textContent = shown ? 'hide it' : 'show it (stays on this machine)';
      });
      foot.appendChild(tg);
    }
    add(rc, red, foot);
    vis.appendChild(rc);
  }, { card: function (c) { drawRedacted(c); } });

  if (D.projects) slide('projects', function (copy, vis) {
    var P = D.projects;
    var b = [P.total === 1 ? 'project this year.' : 'projects touched.'];
    if (P.gotAway) b.push(' the one that got away: ', { b: P.gotAway.name }, ', quiet for ' + int(P.gotAway.idleDays) + ' days.');
    add(copy, kick('projects'), headline('', 'Where your ', 'year', ' went.'), hero(P.total, int), body(b));
    var list = el('div', 'plist r'); list.style.setProperty('--i', '3');
    var max = P.top[0].prompts || 1;
    P.top.forEach(function (p, i) {
      var row = el('div', 'prow');
      var bar = el('div', 'b'); bar.style.setProperty('--s', String(Math.max(.02, p.prompts / max))); bar.style.setProperty('--i', String(i));
      add(row, el('span', 'i', String(i + 1)), el('span', 'nm', p.name), el('span', 'c', int(p.prompts)), bar);
      list.appendChild(row);
    });
    list.appendChild(el('p', 'priv', 'names stay on this page. they never go on an image.'));
    vis.appendChild(list);
  }, { noCard: true });

  if (D.managing) slide('managing', function (copy, vis) {
    var M = D.managing, b = ['subagents launched. '];
    if (M.firstMonth && M.firstMonth > (D.year ? D.year + '-01' : '')) b.push('none before ' + mon(M.firstMonth) + '. ');
    if (M.peakMonth) b.push({ b: int(M.peak) + ' in ' + mon(M.peakMonth) }, ' alone.');
    add(copy, kick('from doing to managing'), headline('', 'You became ', 'management', '.'), hero(M.total, int), body(b));
    var max = Math.max.apply(null, M.months.map(function (m) { return m.n; }).concat([1]));
    var mb = el('div', 'mb');
    M.months.forEach(function (m, i) {
      var b2 = el('i', m.month === M.peakMonth ? 'pk' : ''); b2.style.setProperty('--s', String(Math.max(.01, m.n / max))); b2.style.setProperty('--i', String(i)); mb.appendChild(b2);
    });
    var t = el('div', 'ticks mono');
    if (M.months.length) { t.appendChild(el('span', '', mon(M.months[0].month))); t.appendChild(el('span', '', mon(M.months[M.months.length - 1].month))); }
    var w = add(el('div', 'mbars r'), mb, t); w.style.setProperty('--i', '3');
    vis.appendChild(w);
  }, { card: function (c) { drawMonths(c); } });

  slide('verdict', function (copy, vis) {
    var V = D.verdict;
    var nm = el('h2', 'vname r');
    var words = V.name.split(' ');
    words.forEach(function (w, i) { if (i) nm.appendChild(document.createTextNode(' ')); nm.appendChild(i === words.length - 1 ? el('em', '', w) : document.createTextNode(w)); });
    var who = el('h1', 'hl r'); who.textContent = (me.name && me.name !== 'you' ? me.name + ', you are…' : 'you are…');
    add(copy, kick('the verdict'), who, nm, el('p', 'body r', V.tagline), el('p', 'note r', V.blurb));
    var sh = el('div', 'share r'); sh.style.setProperty('--i', '5');
    var cv = el('canvas'); cv.width = 540; cv.height = 960; cv.setAttribute('aria-label', 'your share card');
    shareCanvas = cv;
    var btns = el('div', 'btns');
    [['Save story image', 'pri', function () { download(renderStory(), 'story'); }], ['Save wide image', '', function () { download(renderWide(), 'wide'); }],
      ['Copy post', '', copyPost], ['Replay', '', function () { go(0); }]].forEach(function (x) {
      var b = el('button', 'btn ' + x[1], x[0]); b.addEventListener('click', function (e) { e.stopPropagation(); x[2](); }); btns.appendChild(b);
    });
    add(sh, cv, btns);
    vis.appendChild(sh);
  }, { last: true, confetti: 1500, card: null });

  /* ── stage ───────────────────────────────────────────────────── */
  var stage = document.getElementById('stage'), barsEl = document.getElementById('bars');
  var shareCanvas = null;
  S.forEach(function (s, i) {
    var sec = el('section', 'slide s-' + s.id + (s.id === 'cover' ? ' cover' : s.id === 'verdict' ? ' verdict' : ''));
    sec.setAttribute('aria-roledescription', 'slide'); sec.setAttribute('aria-label', (i + 1) + ' of ' + S.length);
    var copy = el('div', 'copy'), vis = el('div', 'vis');
    s.build(copy, vis, s);
    stagger([].slice.call(copy.children));
    add(sec, copy, vis);
    stage.appendChild(sec);
    s.sec = sec;
    var seg = el('i'); seg.appendChild(el('b')); barsEl.appendChild(seg); s.bar = seg.firstChild;
  });

  var idx = -1, started = 0, acc = 0, paused = false, holdTimer = 0;
  function now() { return performance.now(); }
  function restartClock() { started = now(); acc = 0; }
  function current() { return S[idx]; }
  function auto() { var s = current(); return s && !s.o.cover && !s.o.last && !(s.o.hold && !s.answered); }

  function go(i) {
    i = Math.max(0, Math.min(S.length - 1, i));
    if (i === idx) return;
    if (idx >= 0) S[idx].sec.classList.remove('on');
    idx = i;
    var s = S[idx];
    void s.sec.offsetWidth;
    s.sec.classList.add('on');
    S.forEach(function (x, k) { x.bar.style.transform = 'scaleX(' + (k < idx ? 1 : 0) + ')'; });
    restartClock(); paused = false; setPauseLabel();
    fitHeroes(s.sec);
    s.sec.querySelectorAll('.hero').forEach(countUp);
    if (s.o.confetti && !reduced) setTimeout(function () { if (current() === s) confetti(); }, s.o.confetti);
    document.getElementById('save').hidden = !!(s.o.noCard || s.o.cover);
    document.getElementById('save').textContent = s.o.last ? 'save story image' : 'save this card';
    tick();
    if (s.o.last) drawShare();
  }
  function next() { if (idx < S.length - 1) go(idx + 1); }
  function prev() { if (idx > 0) go(idx - 1); }

  function countUp(h) {
    var n = h._n, to = Number(n.dataset.to), fmt = h._fmt;
    if (reduced || !isFinite(to)) { n.textContent = fmt(to); return; }
    var t0 = now() + 250, d = 1500;
    n.textContent = fmt(0);
    (function f() {
      var k = Math.min(1, Math.max(0, (now() - t0) / d)), e = 1 - Math.pow(2, -10 * k);
      n.textContent = fmt(k >= 1 ? to : to * e);
      if (k < 1 && h.isConnected && h.closest('.slide').classList.contains('on')) requestAnimationFrame(f); else n.textContent = fmt(to);
    })();
  }
  /** Shrink a hero number until its final value fits its column (never clip). */
  function fitHeroes(root) {
    root.querySelectorAll('.hero, .vname').forEach(function (h) {
      h.style.fontSize = '';
      if (h._n) h._n.textContent = h._fmt(Number(h._n.dataset.to));
      var avail = h.parentElement.clientWidth, w = h.scrollWidth;
      if (w > avail && avail > 0) h.style.fontSize = (parseFloat(getComputedStyle(h).fontSize) * avail / w * .97) + 'px';
    });
  }
  window.addEventListener('resize', function () { if (idx >= 0) fitHeroes(S[idx].sec); });

  function frame() {
    var s = current();
    if (s && auto() && !paused) {
      var p = (acc + now() - started) / DUR;
      s.bar.style.transform = 'scaleX(' + Math.min(1, p) + ')';
      if (p >= 1) next();
    } else if (s && (s.o.last)) s.bar.style.transform = 'scaleX(1)';
    requestAnimationFrame(frame);
  }
  function setPause(v) {
    if (v === paused) return;
    if (v) acc += now() - started; else started = now();
    paused = v; setPauseLabel();
  }
  function pauseFor() { setPause(true); }
  function setPauseLabel() { var b = document.getElementById('pause'); b.textContent = paused ? 'play' : 'pause'; b.setAttribute('aria-pressed', String(paused)); }

  /* input: keys, tap halves, hold to pause, swipe */
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.isContentEditable) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev(); }
    else if (e.key === ' ') { e.preventDefault(); if (idx === 0) go(1); else setPause(!paused); }
    else if (/^[1-4]$/.test(e.key) && current().key) current().key(Number(e.key));
    else if (e.key === 'Home') go(0);
  });
  var down = null;
  stage.addEventListener('pointerdown', function (e) {
    if (e.target.closest('button, .name, a, .quote')) return;
    down = { x: e.clientX, y: e.clientY, t: now() };
    holdTimer = setTimeout(function () { setPause(true); down && (down.held = true); }, 260);
  });
  stage.addEventListener('pointerup', function (e) {
    clearTimeout(holdTimer);
    if (!down) return;
    var d = down; down = null;
    var dx = e.clientX - d.x;
    if (d.held) { setPause(false); return; }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - d.y)) { if (dx < 0) next(); else prev(); return; }
    if (idx === 0) return;
    if (e.clientX < window.innerWidth * .3) prev(); else next();
  });
  stage.addEventListener('pointercancel', function () { clearTimeout(holdTimer); if (down && down.held) setPause(false); down = null; });

  document.getElementById('pause').addEventListener('click', function (e) { e.stopPropagation(); setPause(!paused); });
  var sound = false, ac = null;
  document.getElementById('sound').addEventListener('click', function (e) {
    e.stopPropagation(); sound = !sound; this.textContent = sound ? 'sound on' : 'sound off'; this.setAttribute('aria-pressed', String(sound)); if (sound) tick();
  });
  function tick() {
    if (!sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(440, t + .08);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.06, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .12);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .14);
    } catch (e) { /* no audio */ }
  }
  document.getElementById('save').addEventListener('click', function (e) {
    e.stopPropagation();
    var s = current();
    if (s.o.last) download(renderStory(), 'story'); else download(renderSlide(s), s.id);
  });

  function toast(t) { var x = document.getElementById('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(x._t); x._t = setTimeout(function () { x.classList.remove('on'); }, 1800); }
  function copyPost() {
    var text = post();
    function fallback() {
      var ta = el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('copied: ' + text.slice(0, 40) + '…'); } catch (e) { toast('could not copy'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast('post copied'); }, fallback); else fallback();
  }
  function download(canvas, what) {
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'slopie-' + D.label.replace(/\s+/g, '-') + '-' + what + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast('saved ' + a.download);
    }, 'image/png');
  }

  /* ── confetti (tier and verdict only) ────────────────────────── */
  var fx = document.getElementById('fx'), fctx = fx.getContext('2d'), parts = [], fxOn = false;
  function confetti() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.width = innerWidth * dpr; fx.height = innerHeight * dpr; fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cols = ['#7c7cff', '#b7b5ff', '#f2f0ff', '#5b5bd6'];
    var ox = innerWidth > innerHeight ? innerWidth * .72 : innerWidth * .5, oy = innerHeight * .45;
    for (var i = 0; i < 140; i++) {
      var a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, r: Math.random() * 6.28, vr: (Math.random() - .5) * .3, w: 5 + Math.random() * 7, h: 3 + Math.random() * 4, c: cols[i % 4], life: 0 });
    }
    if (!fxOn) { fxOn = true; requestAnimationFrame(fxFrame); }
  }
  function fxFrame() {
    fctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(function (p) { return p.life < 150 && p.y < innerHeight + 20; });
    parts.forEach(function (p) {
      p.vy += .22; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
      fctx.save(); fctx.globalAlpha = Math.max(0, 1 - p.life / 150); fctx.translate(p.x, p.y); fctx.rotate(p.r); fctx.fillStyle = p.c; fctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); fctx.restore();
    });
    if (parts.length) requestAnimationFrame(fxFrame); else { fxOn = false; fctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  /* ── share images (Canvas 2D, no deps) ───────────────────────── */
  var INK = { bg: '#0a0a0c', fg: '#f2f0ff', mute: '#8b87a8', dim: '#5d5a73', acc: '#7c7cff', lav: '#b7b5ff', lo: '#2b2a5e', surf: '#16151d', mid: '#3f3e8a' };
  function F(w, px, mono) { return w + ' ' + px + 'px ' + (mono ? '"Geist Mono", ui-monospace, monospace' : 'Geist, ui-sans-serif, system-ui, sans-serif'); }
  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW || !line) line = t; else { lines.push(line); line = w; }
    });
    if (line) lines.push(line);
    return lines;
  }
  /** Draw wrapped text; returns the y below the last line. Shrinks the size until it fits `maxLines`. */
  function text(ctx, s, x, y, maxW, px, weight, color, opts) {
    opts = opts || {};
    var lh = opts.lh || 1.12, maxLines = opts.lines || 3, mono = opts.mono, lines;
    for (;;) {
      ctx.font = F(weight, px, mono);
      lines = wrap(ctx, s, maxW);
      var widest = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; }));
      if ((lines.length <= maxLines && widest <= maxW) || px <= 12) break;
      px = Math.floor(px * .92);
    }
    ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
    if (opts.track) ctx.letterSpacing = opts.track + 'px';
    lines.forEach(function (l, i) { ctx.fillText(l, x, y + px * .82 + i * px * lh); });
    if (opts.track) ctx.letterSpacing = '0px';
    return y + px * lh * lines.length;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, Math.max(0, h), Math.min(r, h / 2, w / 2)) : ctx.rect(x, y, w, h); ctx.fill(); }
  function base(W, Hh) {
    var c = document.createElement('canvas'); c.width = W; c.height = Hh;
    var ctx = c.getContext('2d');
    ctx.fillStyle = INK.bg; ctx.fillRect(0, 0, W, Hh);
    var g = ctx.createRadialGradient(W * .95, -Hh * .05, 0, W * .95, -Hh * .05, Math.max(W, Hh) * .75);
    g.addColorStop(0, 'rgba(124,124,255,.20)'); g.addColorStop(1, 'rgba(124,124,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
    return { c: c, ctx: ctx };
  }
  function mascot(ctx, x, y, s) {
    ctx.fillStyle = INK.acc; rr(ctx, x, y, s * 1.18, s, s * .4);
    ctx.fillStyle = INK.bg; rr(ctx, x + s * .3, y + s * .36, s * .18, s * .28, s * .08); rr(ctx, x + s * .7, y + s * .36, s * .18, s * .28, s * .08);
  }
  function brand(ctx, x, y, px, W) {
    mascot(ctx, x, y - px * .82, px);
    ctx.font = F(600, px, true); ctx.fillStyle = INK.fg; ctx.fillText('slopie', x + px * 1.6, y);
    var w = ctx.measureText('slopie').width;
    ctx.font = F(400, px, true); ctx.fillStyle = INK.mute; ctx.fillText(D.label + ' wrapped', x + px * 1.6 + w + px * .6, y);
  }
  function footer(ctx, x, y, W, px) {
    ctx.font = F(500, px, true); ctx.fillStyle = INK.fg; ctx.fillText('npx slopie', x, y);
    ctx.font = F(400, px, true); ctx.fillStyle = INK.dim; ctx.textAlign = 'right'; ctx.fillText('100% local', W - x, y); ctx.textAlign = 'left';
  }
  function displayName() { return me.name && me.name !== 'you' ? me.name : ''; }
  function heroLine(m) {
    var t = D.bill ? usd(D.bill.usd) + ' at API prices' : int(D.totals.prompts) + ' prompts';
    return m !== null && m >= 1.5 ? t + ' · ≈' + multText(m) + '× my plan' : t;
  }
  /** The year as a week grid, `cell` px squares; returns the y below it. Month initials underneath when `labels`. */
  function calStrip(ctx, x, y, w, labels) {
    var weeks = Math.ceil((D.calendar.counts.length + startDow) / 7), pitch = w / weeks, gap = Math.max(2, pitch * .22), cell = pitch - gap;
    var cols = ['#17161f', '#2a2950', '#3f3e8a', '#5f5fd8', '#8f8fff', '#d2d1ff'];
    D.calendar.counts.forEach(function (c, i) {
      var k = i + startDow;
      ctx.fillStyle = cols[level(c)]; rr(ctx, x + Math.floor(k / 7) * pitch, y + (k % 7) * pitch, cell, cell, cell * .25);
    });
    var bottom = y + 7 * pitch - gap;
    if (labels) {
      ctx.font = F(400, labels, true); ctx.fillStyle = INK.dim;
      D.calendar.counts.forEach(function (c, i) { var d = dateAt(i); if (d.slice(8, 10) === '01' && Number(d.slice(5, 7)) % 3 === 1) ctx.fillText(mon(d), x + Math.floor((i + startDow) / 7) * pitch, bottom + labels * 1.6); });
      bottom += labels * 1.9;
    }
    return bottom;
  }
  /** Largest size (≤ px) at which `s` fits `maxW` on one line. */
  function fit(ctx, s, maxW, px, weight, track) {
    for (;;) { ctx.font = F(weight, px, false); ctx.letterSpacing = (track ? track * px : 0) + 'px'; if (ctx.measureText(s).width <= maxW || px <= 20) break; px -= 2; }
    ctx.letterSpacing = '0px';
    return px;
  }
  function big(ctx, s, x, y, px, weight, color, track) {
    ctx.font = F(weight, px, false); ctx.letterSpacing = (track * px) + 'px'; ctx.fillStyle = color; ctx.fillText(s, x - px * .04, y); var w = ctx.measureText(s).width; ctx.letterSpacing = '0px'; return w;
  }
  function pillAt(ctx, s, x, y, px) {
    ctx.font = F(500, px, true); var pw = ctx.measureText(s).width + px * 1.5, ph = px * 1.9;
    ctx.fillStyle = INK.acc; rr(ctx, x, y, pw, ph, ph / 2); ctx.fillStyle = '#fff'; ctx.fillText(s, x + px * .75, y + ph * .68);
    return y + ph;
  }
  function whoLine() { return (displayName() ? displayName().toLowerCase() + '’s ' : 'my ') + (D.label === 'all time' ? 'years' : D.label) + ', wrapped'; }
  function stat(ctx, label, value, sub, x, y, w, px) {
    ctx.font = F(400, Math.round(px * .26), true); ctx.fillStyle = INK.dim; ctx.fillText(label, x, y);
    var size = fit(ctx, value, w, px, 650, -.045);
    big(ctx, value, x, y + size * .98, size, 650, INK.fg, -.045);
    if (sub) { ctx.font = F(500, Math.round(px * .3), false); ctx.fillStyle = INK.lav; ctx.fillText(sub, x, y + size * .98 + px * .5); }
  }
  function renderStory() {
    var W = 1080, H = 1920, b = base(W, H), ctx = b.ctx, x = 96, mw = W - 192, m = multiple();
    brand(ctx, x, 132, 32, W);
    var y = 296;
    ctx.font = F(400, 34, true); ctx.fillStyle = INK.acc; ctx.fillText('// ' + whoLine(), x, y);
    y += 92;
    ctx.font = F(500, 48, false); ctx.fillStyle = INK.mute; ctx.fillText('you are', x, y);
    y += 26;
    y = text(ctx, D.verdict.name, x - 4, y, mw, 156, 650, INK.fg, { lines: 2, lh: .98, track: -6 });
    y = text(ctx, D.verdict.tagline, x, y + 30, mw, 42, 400, INK.lav, { lines: 3, lh: 1.32 });
    y = Math.max(y + 70, 900);
    ctx.fillStyle = '#24222e'; ctx.fillRect(x, y, mw, 2);
    y += 92;
    var cw = (mw - 48) / 2;
    stat(ctx, 'tokens', D.tokens.short, null, x, y, cw, 150);
    if (D.bill) stat(ctx, 'at api prices', usd(D.bill.usd), m !== null && m >= 1.5 ? '≈' + multText(m) + '× my plan' : null, x + cw + 48, y, cw, 150);
    else stat(ctx, 'days', int(D.calendar.activeDays), null, x + cw + 48, y, cw, 150);
    pillAt(ctx, tier.name, x, y + 196, 30);
    y += 340;
    D.facts.forEach(function (f) { ctx.fillStyle = INK.acc; rr(ctx, x, y + 15, 14, 14, 4); y = text(ctx, f, x + 40, y, mw - 40, 42, 400, INK.fg, { lines: 1 }) + 26; });
    calStrip(ctx, x, 1600, mw, 24);
    footer(ctx, x, H - 92, W, 32);
    return b.c;
  }
  function renderWide() {
    var W = 1600, H = 900, b = base(W, H), ctx = b.ctx, x = 88, m = multiple(), lw = 720, rx = 900, rw = W - rx - x;
    brand(ctx, x, 100, 28, W);
    ctx.font = F(400, 26, true); ctx.fillStyle = INK.acc; ctx.fillText('// ' + whoLine(), x, 204);
    ctx.font = F(500, 34, false); ctx.fillStyle = INK.mute; ctx.fillText('you are', x, 262);
    var y = text(ctx, D.verdict.name, x - 3, 280, lw, 112, 650, INK.fg, { lines: 2, lh: .98, track: -4.5 });
    y = text(ctx, D.verdict.tagline, x, y + 22, lw, 30, 400, INK.lav, { lines: 2, lh: 1.32 });
    y = Math.max(y + 40, 560);
    D.facts.forEach(function (f) { ctx.fillStyle = INK.acc; rr(ctx, x, y + 11, 11, 11, 3); y = text(ctx, f, x + 28, y, lw - 28, 30, 400, INK.fg, { lines: 1 }) + 16; });
    stat(ctx, 'tokens', D.tokens.short, null, rx, 204, rw, 140);
    pillAt(ctx, tier.name, rx, 384, 24);
    if (D.bill) {
      ctx.font = F(400, 24, true); ctx.fillStyle = INK.dim; ctx.fillText('at api prices', rx, 494);
      var s2 = fit(ctx, usd(D.bill.usd), rw, 76, 650, -.04); big(ctx, usd(D.bill.usd), rx, 494 + s2 * 1.0, s2, 650, INK.fg, -.04);
      if (m !== null && m >= 1.5) { ctx.font = F(500, 26, false); ctx.fillStyle = INK.lav; ctx.fillText('≈' + multText(m) + '× my plan', rx, 494 + s2 + 40); }
    }
    calStrip(ctx, rx, 650, rw, 16);
    footer(ctx, x, 840, W, 24);
    return b.c;
  }
  function drawShare() {
    if (!shareCanvas) return;
    var src = renderStory(), ctx = shareCanvas.getContext('2d');
    ctx.drawImage(src, 0, 0, shareCanvas.width, shareCanvas.height);
  }

  /* one 9:16 card per slide: kicker, headline, hero, body, then the slide's own visual */
  function renderSlide(s) {
    var W = 1080, H = 1920, b = base(W, H), ctx = b.ctx, x = 96, mw = W - 192, sec = s.sec;
    brand(ctx, x, 140, 34, W);
    var y = 290;
    var ct = s.o.cardText ? s.o.cardText() : null, q = function (sel, key) { if (ct) return ct[key] ? { textContent: ct[key] } : null; return sec.querySelector(sel); };
    var k = q('.kick', 'kick'), h = q('.hl', 'hl'), hero2 = q('.hero', 'hero'), bd = q('.copy .body', 'body');
    if (k) y = text(ctx, k.textContent, x, y, mw, 34, 400, INK.acc, { lines: 1, mono: true }) + 36;
    if (h) y = text(ctx, h.textContent, x, y, mw, 84, 600, INK.fg, { lines: 3, lh: 1.04, track: -3 }) + 30;
    if (hero2) { ctx.font = F(650, 230, false); ctx.letterSpacing = '-12px'; var ht = hero2.textContent; var px = 230; while (ctx.measureText(ht).width > mw && px > 80) { px -= 10; ctx.font = F(650, px, false); } ctx.fillStyle = INK.fg; ctx.fillText(ht, x - 8, y + px * .86); ctx.letterSpacing = '0px'; y += px * .98 + 26; }
    if (bd) y = text(ctx, bd.textContent, x, y, mw, 38, 400, INK.mute, { lines: 3, lh: 1.35 }) + 40;
    if (s.o.card) s.o.card({ ctx: ctx, x: x, y: Math.max(y, 1000), w: mw, h: H - 220 - Math.max(y, 1000) });
    footer(ctx, x, H - 100, W, 32);
    return b.c;
  }
  function vbars(c, vals, hi, cols) {
    var n = vals.length, gap = Math.max(4, c.w / n * .18), bw = (c.w - gap * (n - 1)) / n, max = Math.max.apply(null, vals.concat([1]));
    vals.forEach(function (v, i) { var bh = Math.max(4, v / max * c.h); c.ctx.fillStyle = cols ? cols(i) : (i === hi ? INK.acc : INK.lo); rr(c.ctx, c.x + i * (bw + gap), c.y + c.h - bh, bw, bh, Math.min(10, bw / 3)); });
  }
  function drawEq(c) { var byMonth = new Array(12).fill(0); D.calendar.counts.forEach(function (v, i) { byMonth[Number(dateAt(i).slice(5, 7)) - 1] += v; }); vbars(c, byMonth, -1, function () { return INK.acc; }); }
  function drawLadder(c) {
    var n = D.tiers.length, rh = Math.min(110, (c.h - 20 * (n - 1)) / n), ctx = c.ctx;
    D.tiers.forEach(function (t, i) {
      var y = c.y + (n - 1 - i) * (rh + 20), here = i === D.tokens.tier;
      ctx.fillStyle = here ? INK.acc : INK.surf; rr(ctx, c.x, y, c.w, rh, 22);
      ctx.font = F(500, 40, false); ctx.fillStyle = here ? '#fff' : i < D.tokens.tier ? INK.mute : INK.dim; ctx.fillText(t.name + (here ? '  ← you' : ''), c.x + 36, y + rh / 2 + 14);
    });
  }
  function drawPlan(c) {
    var ctx = c.ctx, rows = PLANS.filter(function (p) { return p[2] > 0; }), rh = 104, max = 0;
    rows.forEach(function (p) { max = Math.max(max, D.bill.exact / (p[2] * D.bill.activeMonths)); });
    ctx.font = F(400, 30, true); ctx.fillStyle = INK.dim; ctx.fillText('money\u2019s worth by plan, over ' + D.bill.activeMonths + ' active ' + plural(D.bill.activeMonths, 'month'), c.x, c.y);
    rows.forEach(function (p, i) {
      var y = c.y + 40 + i * (rh + 16), m = D.bill.exact / (p[2] * D.bill.activeMonths), sel = p[0] === me.plan;
      ctx.fillStyle = INK.surf; rr(ctx, c.x, y, c.w, rh, 26);
      ctx.fillStyle = sel ? INK.acc : INK.lo; rr(ctx, c.x, y, Math.max(60, m / max * c.w), rh, 26);
      ctx.font = F(500, 38, false); ctx.fillStyle = INK.fg; ctx.fillText(p[1], c.x + 32, y + rh / 2 + 13);
      ctx.font = F(600, 40, false); ctx.textAlign = 'right'; ctx.fillText('\u2248' + multText(m) + '\u00d7', c.x + c.w - 32, y + rh / 2 + 14); ctx.textAlign = 'left';
    });
  }
  function calBands(ctx, x, y, w) {
    var counts = D.calendar.counts, cols = ['#17161f', '#2a2950', '#3f3e8a', '#5f5fd8', '#8f8fff', '#d2d1ff'], b = bands(), weeks = Math.max(b[0].cells.length, b[1].cells.length) / 7;
    var pitch = w / Math.ceil(weeks), cell = pitch * .8;
    b.forEach(function (bd, bi) {
      var top = y + bi * (pitch * 7 + 90);
      ctx.font = F(400, 26, true); ctx.fillStyle = INK.dim; ctx.fillText(bd.months[0] + ' \u2013 ' + bd.months[bd.months.length - 1], x, top - 18);
      bd.cells.forEach(function (cc, k) { if (!cc) return; ctx.fillStyle = cols[level(cc.c)]; rr(ctx, x + Math.floor(k / 7) * pitch, top + (k % 7) * pitch, cell, cell, cell * .22); });
    });
    void counts;
  }
  function drawCalendar(c) { calBands(c.ctx, c.x, c.y + 50, c.w); }
  function drawHours(c) { vbars(c, C.hours, C.peakHour === null ? -1 : C.peakHour); }
  function drawQuiz(c) {
    var ctx = c.ctx, top = D.models.bars[0].pct || 1;
    D.models.bars.forEach(function (b, i) {
      var y = c.y + i * 120; ctx.fillStyle = INK.surf; rr(ctx, c.x, y, c.w, 96, 24);
      ctx.fillStyle = i === 0 ? INK.acc : INK.lo; rr(ctx, c.x, y, Math.max(48, b.pct / top * c.w * .92), 96, 24);
      ctx.font = F(500, 38, false); ctx.fillStyle = INK.fg; ctx.fillText(b.label, c.x + 32, y + 62);
      ctx.font = F(400, 32, true); ctx.textAlign = 'right'; ctx.fillText(b.pct + '%', c.x + c.w - 32, y + 60); ctx.textAlign = 'left';
    });
  }
  function drawGantt(c) {
    var ctx = c.ctx, E = D.eras, total = E.segments.reduce(function (a, s) { return a + s.months; }, 0) || 1, at = 0, rh = Math.min(96, (c.h - 20) / E.segments.length - 18);
    E.segments.forEach(function (s, i) {
      var y = c.y + i * (rh + 18), sx = c.x + at / total * c.w, sw = s.months / total * c.w;
      ctx.fillStyle = i === E.segments.length - 1 ? INK.acc : INK.lo; rr(ctx, sx, y, Math.max(16, sw), rh, 18);
      ctx.font = F(500, Math.min(38, rh * .45), false); ctx.fillStyle = INK.fg;
      var lw = ctx.measureText(s.label).width;
      ctx.fillText(s.label, sx + sw + 16 + lw > c.x + c.w ? sx - lw - 16 : sx + sw + 16, y + rh / 2 + 13);
      at += s.months;
    });
  }
  function drawBalance(c) {
    var M = D.manners, ctx = c.ctx, max = Math.max(M.fbombs, M.thanks, 1), bw = (c.w - 40) / 2;
    [[M.fbombs, 'f-bombs', INK.acc], [M.thanks, 'thank-yous', INK.lav]].forEach(function (x, i) {
      var bh = Math.max(8, x[0] / max * (c.h - 140)), bx = c.x + i * (bw + 40);
      ctx.fillStyle = x[2]; rr(ctx, bx, c.y + c.h - bh, bw, bh, 28);
      ctx.font = F(600, 64, false); ctx.fillStyle = INK.fg; ctx.fillText(int(x[0]), bx, c.y + c.h - bh - 60);
      ctx.font = F(400, 32, false); ctx.fillStyle = INK.mute; ctx.fillText(x[1], bx, c.y + c.h - bh - 16);
    });
  }
  /** Counts with fixed labels only: no catchphrase, pet name or nudge word ever reaches an image. */
  function drawWords(c) {
    var T = D.talk, rows = [];
    if (T.phrase) rows.push(['your catchphrase', T.phraseCount]);
    if (T.petName) rows.push(['your pet name for the agent', T.petCount]);
    if (T.nudge) rows.push(['one-word nudges to keep going', T.nudgeCount]);
    var y = c.y;
    rows.forEach(function (r, i) {
      c.ctx.fillStyle = INK.surf; rr(c.ctx, c.x, y, c.w, 120, 28);
      c.ctx.font = F(500, 36, false); c.ctx.fillStyle = i ? INK.mute : INK.fg; c.ctx.fillText(r[0], c.x + 36, y + 72);
      c.ctx.font = F(600, 48, false); c.ctx.fillStyle = i ? INK.lav : INK.acc; c.ctx.textAlign = 'right'; c.ctx.fillText('\u00d7' + int(r[1]), c.x + c.w - 36, y + 76); c.ctx.textAlign = 'left';
      y += 140;
    });
  }
  function drawRedacted(c) {
    var ctx = c.ctx; ctx.fillStyle = INK.surf; rr(ctx, c.x, c.y, c.w, 430, 36);
    [92, 100, 84, 96, 58].forEach(function (w, i) { ctx.fillStyle = '#2a2838'; rr(ctx, c.x + 48, c.y + 56 + i * 60, (c.w - 96) * w / 100, 30, 10); });
    ctx.font = F(400, 30, true); ctx.fillStyle = INK.mute; ctx.fillText('redacted. it stays on this machine.', c.x + 48, c.y + 390);
  }
  function drawMonths(c) { var M = D.managing; vbars(c, M.months.map(function (m) { return m.n; }), M.months.findIndex(function (m) { return m.month === M.peakMonth; })); }

  /* ── boot ────────────────────────────────────────────────────── */
  var ready = document.fonts && document.fonts.load ? Promise.all([document.fonts.load(F(600, 40, false)), document.fonts.load(F(400, 20, true))]).catch(function () {}) : Promise.resolve();
  ready.then(function () {
    var start = /[?#&]slide=(\d+)/.exec(location.hash + location.search);
    go(start ? Number(start[1]) : 0);
    requestAnimationFrame(frame);
    document.documentElement.dataset.ready = '1';
  });
  window.__wrapped = { go: go, count: S.length, ids: S.map(function (s) { return s.id; }), story: renderStory, wide: renderWide, slide: function (i) { return renderSlide(S[i]); }, reveal: function (l) { var s = S.filter(function (x) { return x.reveal; })[0]; if (s) s.reveal(l); }, pause: function () { setPause(true); } };
})();
