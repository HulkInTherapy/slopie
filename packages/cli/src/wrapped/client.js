// The Wrapped page runtime. Plain browser JS, inlined into one self-contained HTML file.
// Rules: data arrives only through the JSON block and is only ever written with textContent;
// nothing here builds HTML from strings, and nothing reaches the network (the page's CSP forbids it).
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('wrapped-data').textContent);
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var SVGNS = ['ht', 'tp:/', '/www.w3', '.org/2000/svg'].join(''); // the SVG namespace id, not a URL
  var DUR = 6500;

  /* ── helpers ──────────────────────────────────────────────────── */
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
  var MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function mon(ym) { return MON[Number(ym.slice(5, 7)) - 1] || ym; }
  function monl(ym) { return MONL[Number(ym.slice(5, 7)) - 1] || ym; }
  function day(d) { return mon(d) + ' ' + Number(d.slice(8, 10)); }
  function hr(h) { h = ((h % 24) + 24) % 24; return h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? h + 'am' : (h - 12) + 'pm'; }
  function mult(m) { return m >= 100 ? int(m) : (Math.round(m * 10) / 10).toString(); }
  /** Joins short facts with a middle dot; each fact stays on one line when the note wraps. */
  function dots(bits) { return bits.map(function (b) { return b.replace(/ /g, '\u00a0'); }).join(' · '); }
  function plural(n, a, b) { return n === 1 ? a : (b || a + 's'); }
  function ease(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  var YEAR = D.year !== null && D.year !== undefined ? String(D.year) : String(new Date(D.generatedAt).getUTCFullYear());

  var me = { name: store('slopie.name') || D.name };
  var pr = D.personality, pal = pr.palette;

  /* ── icons ────────────────────────────────────────────────────── */
  var ICONS = {
    pause: ['M8 5v14', 'M16 5v14'], play: ['M7 4.5v15l12-7.5z'],
    soundOn: ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M15.5 9a4 4 0 0 1 0 6', 'M18 6.5a8 8 0 0 1 0 11'], soundOff: ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
    sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
    moon: ['M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z'],
    eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
    eyeOff: ['M3 3l18 18', 'M10.6 6a9.5 9.5 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a16 16 0 0 1-3 3.7', 'M6.5 7.3A16 16 0 0 0 2.5 12S6 18.1 12 18.1a9 9 0 0 0 3.5-.7', 'M9.9 9.9a2.5 2.5 0 0 0 3.2 3.2']
  };
  function icon(name) {
    var s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    ICONS[name].forEach(function (d) { sv('path', { d: d }, s); });
    return s;
  }
  function setIcon(btn, name) { btn.textContent = ''; btn.appendChild(icon(name)); }

  /* ── theme, grain ─────────────────────────────────────────────── */
  var root = document.documentElement;
  var theme = store('slopie.theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  function applyTheme(t) {
    theme = t; root.setAttribute('data-theme', t); store('slopie.theme', t);
    setIcon(document.getElementById('theme'), t === 'dark' ? 'sun' : 'moon');
    if (typeof onTheme === 'function') onTheme();
  }
  /** Grain for the canvases (the page itself uses the CSS feTurbulence tile). */
  var noiseTile = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 220;
    var x = c.getContext('2d'), im = x.createImageData(220, 220), seed = 7;
    for (var i = 0; i < im.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      var v = 90 + (seed >>> 24) * 0.65;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return c;
  })();

  /* ── aura: blobs that cross-fade and morph between slide palettes ── */
  var C = { cobalt: '#2747FF', ultra: '#1B2BBF', sky: '#7FB2FF', coral: '#FF5A4E', tang: '#FF9A3C', butter: '#FFD84D', rose: '#FF7EB6', violet: '#8B5CFF', mint: '#5ED6B4' };
  /** Companion colours for each personality's two (the hello digits and the celebration). */
  var EXTRA = { boss: [C.sky, C.tang], night_owl: [C.rose, C.sky], hothead: [C.butter, C.rose], sweetheart: [C.violet, C.butter], architect: [C.sky, C.butter] };
  var LAYOUTS = [
    [[6, 4, 105], [100, 42, 85], [28, 102, 100], [80, 98, 75]],
    [[100, 6, 95], [-2, 52, 90], [72, 104, 105], [22, 0, 62]],
    [[0, 0, 110], [102, 72, 95], [40, 108, 85], [100, 0, 55]],
    [[52, -6, 95], [-6, 88, 95], [106, 96, 90], [106, 28, 60]]
  ];
  var auras = [document.getElementById('aura-bg'), document.getElementById('aura-card')];
  auras.forEach(function (a) { for (var i = 0; i < 4; i++) { var b = el('div', 'blob'), n = el('i'); n.style.setProperty('--d', (22 + i * 5) + 's'); b.appendChild(n); a.appendChild(b); } });
  function setAura(p, li) {
    var lay = LAYOUTS[li % LAYOUTS.length], cols = [p[0], p[1], p[2] || p[0], p[0]];
    auras.forEach(function (a, ai) {
      Array.prototype.forEach.call(a.children, function (b, i) {
        b.style.setProperty('--c', cols[i]);
        b.style.setProperty('--x', lay[i][0] + '%'); b.style.setProperty('--y', lay[i][1] + '%');
        b.style.setProperty('--s', (lay[i][2] * (ai === 0 ? .72 : 1)) + (ai === 0 ? 'vmax' : '%'));
      });
    });
  }

  /* ── content builders ─────────────────────────────────────────── */
  var wordIdx = 0;
  /** Headline words rise and un-blur on a 40 ms stagger. parts: strings, or {em: 'word'} for the italic accent. */
  function words(parent, parts) {
    parts.forEach(function (p) {
      var em = typeof p !== 'string', t = em ? p.em : p;
      t.split(/(\s+)/).forEach(function (w) {
        if (!w) return;
        if (/^\s+$/.test(w)) { parent.appendChild(document.createTextNode(' ')); return; }
        var s = el('span', 'w' + (em ? ' em' : ''), w); s.style.setProperty('--i', String(wordIdx++)); parent.appendChild(s);
      });
    });
    return parent;
  }
  function hl(parts, cls) { wordIdx = 0; return words(el('h1', cls || 'hl'), parts); }
  function lead(text) { return hl([text], 'lead'); }
  function kick(n, text) { return el('p', 'kick r', 'No. ' + (n < 10 ? '0' : '') + n + ' — ' + text); }
  function sub(parts) {
    var p = el('p', 'sub r');
    parts.forEach(function (x) { if (typeof x === 'string') p.appendChild(document.createTextNode(x)); else p.appendChild(el('b', '', x.b)); });
    return p;
  }
  var cleanups = [];
  /** A hero number: counts up (ease-out-expo, 1.1 s) after the headline has risen. */
  function hero(to, fmt, extra) {
    var h = el('div', 'hero r' + (extra ? ' ' + extra : '')), final = fmt(to);
    h.textContent = reduced ? final : fmt(0);
    h.style.setProperty('--len', String(final.length));
    h.style.setProperty('--r', '0');
    if (!reduced) h._start = function () {
      var t0 = performance.now() + 250, dead = false;
      cleanups.push(function () { dead = true; });
      (function tick(now) { if (dead) return; var k = Math.max(0, Math.min(1, (now - t0) / 1100)); h.textContent = fmt(to * ease(k)); if (k < 1) requestAnimationFrame(tick); else h.textContent = final; })(performance.now());
    };
    return h;
  }
  function seq(nodes) { var i = 1; nodes.forEach(function (n) { if (n && n.classList && n.classList.contains('r') && !n.style.getPropertyValue('--r')) n.style.setProperty('--r', String(i++)); }); }

  /* ── calendar ─────────────────────────────────────────────────── */
  var nz = D.calendar.counts.filter(function (c) { return c > 0; }).sort(function (a, b) { return a - b; });
  function q(p) { return nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1; }
  var CUT = [q(.2), q(.45), q(.7), q(.9)];
  function level(c) { if (!c) return 0; var l = 1; for (var i = 0; i < CUT.length; i++) if (c > CUT[i]) l = i + 2; return Math.min(5, l); }
  function dateAt(i) { return new Date(Date.parse(D.calendar.start + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10); }
  function monthRows() {
    var rows = [], cur = null;
    D.calendar.counts.forEach(function (c, i) {
      var d = dateAt(i), ym = d.slice(0, 7);
      if (!cur || cur.ym !== ym) { cur = { ym: ym, cells: [] }; rows.push(cur); }
      cur.cells[Number(d.slice(8, 10)) - 1] = c;
    });
    return rows;
  }

  /* ── slides ───────────────────────────────────────────────────── */
  var S = [];
  function slide(id, pal3, build, o) { S.push({ id: id, pal: pal3, build: build, o: o || {} }); }
  var hideState = { first: store('slopie.hide.first') === '1', last: store('slopie.hide.last') === '1', pri: store('slopie.show.pri') !== '1' };

  function noteCard(text, when, key) {
    var card = el('div', 'note paper r'), qe = el('q', '', text), meta = el('div', 'meta'), eye = el('button', 'eye');
    eye.setAttribute('aria-label', 'Hide this prompt');
    function paint() {
      var hidden = hideState[key];
      qe.className = hidden ? 'hid' : '';
      qe.setAttribute('aria-hidden', String(hidden));
      eye.setAttribute('aria-pressed', String(hidden));
      setIcon(eye, hidden ? 'eyeOff' : 'eye');
    }
    eye.addEventListener('click', function (e) {
      e.stopPropagation(); hideState[key] = !hideState[key]; paint();
      if (key === 'pri') store('slopie.show.pri', hideState[key] ? null : '1'); else store('slopie.hide.' + key, hideState[key] ? '1' : null);
    });
    paint();
    add(meta, el('span', '', when), eye);
    return add(card, qe, meta);
  }

  function promptCard(prompt, key) {
    if (prompt.text) return noteCard(prompt.text, prompt.when, key);
    return add(sub([prompt.when]), el('br'), el('span', '', '(too long to quote)'));
  }

  slide('hello', [pal[0], (EXTRA[pr.id] || [C.sky])[0], pal[1]], function (s) {
    var digits = el('div', 'digits r'); digits.style.setProperty('--r', '0');
    // each digit gets its own aura: the personality's two colours, crossed with two companions
    var X = EXTRA[pr.id] || [C.sky, C.rose], mix = [[pal[0], X[0], pal[1]], [pal[1], pal[0], X[1]], [X[0], pal[1], pal[0]], [pal[0], X[1], X[0]]];
    digits.style.setProperty('--glow', X[0]);
    YEAR.split('').forEach(function (ch, i) {
      var d = el('span', 'dg', ch), m = mix[i % 4];
      d.style.setProperty('--i', String(i)); d.style.setProperty('--a', m[0]); d.style.setProperty('--b', m[1]); d.style.setProperty('--c', m[2]); d.style.setProperty('--gd', (13 + i * 2.5) + 's');
      digits.appendChild(d);
    });
    var name = el('span', '', me.name);
    name.contentEditable = 'plaintext-only';
    if (name.contentEditable !== 'plaintext-only') name.contentEditable = 'true';
    name.spellcheck = false; name.setAttribute('role', 'textbox'); name.setAttribute('aria-label', 'your name');
    name.addEventListener('input', function () { var v = (name.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24); me.name = v || 'you'; store('slopie.name', v || null); });
    name.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
    var hi = hl(['Hi '], 'hi'); hi.appendChild(name); hi.appendChild(document.createTextNode('.'));
    var start = el('button', 'pill start r'); add(start, el('span', '', 'Start'));
    start.addEventListener('click', function (e) { e.stopPropagation(); go(1); });
    var parts = [el('p', 'sub r', 'Your agents kept notes. Let’s read them.'), start];
    if (D.range) parts.push(el('p', 'minor r', 'covers ' + D.range));
    if (D.logsStart) parts.push(el('p', 'minor r', 'your logs start ' + day(D.logsStart) + '.'));
    add(s, digits, hi); parts.forEach(function (p) { s.appendChild(p); });
    seq([digits].concat(parts));
  }, { hold: true, aura: 0 });

  if (D.first) slide('first', [C.sky, C.butter, C.rose], function (s, n) {
    var card = promptCard(D.first, 'first');
    add(s, kick(n, 'First words'), hl(['Your first prompt of ', { em: YEAR }, '.']), card);
    seq([s.firstChild, card]);
  }, { aura: 1 });

  slide('tokens', [C.cobalt, C.violet, C.sky], function (s, n) {
    var ladder = el('ul', 'ladder');
    D.tiers.slice().reverse().forEach(function (t, i) {
      var idx = D.tiers.length - 1 - i, li = el('li', 'r' + (idx === D.tokens.tier ? ' me' : ''));
      add(li, el('span', '', t.name), el('span', '', t.min ? t.minShort + '+' : '< ' + D.tiers[1].minShort));
      ladder.appendChild(li);
    });
    ladder.querySelectorAll('li').forEach(function (li, i) { li.style.setProperty('--r', String(4 + i * .5)); });
    var h = hero(D.tokens.value, short);
    add(s, kick(n, 'Tokens'), lead('You moved'), h, lead('tokens.'), ladder);
    seq([s.children[0]]);
    s.children[1].classList.add('r'); s.children[3].classList.add('r'); s.children[3].style.setProperty('--r', '2');
    return { enter: function () { burst([C.cobalt, C.violet, C.sky, C.butter]); } };
  }, { aura: 2 });

  if (D.bill) slide('bill', [C.tang, C.butter, C.coral], function (s, n) {
    var b = D.bill, m = b.multiple, h = hero(b.usd, function (v) { return '$' + int(v); });
    var line = m >= 1 ? sub(['That’s ', { b: mult(m) + '×' }, ' what a $200 Max plan costs over ' + b.activeMonths + ' ' + plural(b.activeMonths, 'month') + '.'])
      : sub(['A $200 Max plan over ' + b.activeMonths + ' ' + plural(b.activeMonths, 'month') + ' would have covered it.']);
    var spark = el('div', 'spark'), max = Math.max.apply(null, b.monthly.map(function (x) { return x.usd; }).concat([1])), lab = el('div', 'spark-lab');
    b.monthly.forEach(function (x, i) { var bar = el('i'); bar.style.setProperty('--h', Math.max(6, x.usd / max * 100) + '%'); bar.style.setProperty('--i', String(i)); spark.appendChild(bar); });
    if (b.monthly.length > 1) add(lab, el('span', '', mon(b.monthly[0].month)), el('span', '', mon(b.monthly[b.monthly.length - 1].month)));
    add(s, kick(n, 'The bill'), lead('At API prices, your year cost'), h, line, b.monthly.length > 1 ? add(el('div'), spark, lab) : null);
    s.children[1].classList.add('r'); seq([s.children[0], s.children[1], h, line]);
    if (s.children[4]) { s.children[4].classList.add('r'); s.children[4].style.setProperty('--r', '4'); s.children[4].style.width = '100%'; s.children[4].style.maxWidth = '330px'; }
  }, { aura: 3 });

  slide('days', [C.mint, C.sky, C.cobalt], function (s, n) {
    var cal = el('div', 'cal'), rows = monthRows(), delay = 0;
    rows.forEach(function (r, ri) {
      var row = el('div', 'cal-row'), mm = el('span', 'm', mon(r.ym + '-01') + (rows.length > 12 ? ' ’' + r.ym.slice(2, 4) : ''));
      row.appendChild(mm);
      for (var d = 0; d < 31; d++) {
        var c = r.cells[d], cell = el('i', 'c' + (c === undefined ? ' x' : level(c) ? ' l' + level(c) : ''));
        cell.style.setProperty('--d', String(ri + d)); row.appendChild(cell);
      }
      cal.appendChild(row);
    });
    var bits = [];
    if (D.calendar.streak > 1) bits.push('longest streak ' + D.calendar.streak + ' days');
    if (D.calendar.busiest) bits.push('busiest ' + day(D.calendar.busiest.day));
    var note = el('p', 'minor r', dots(bits));
    add(s, kick(n, 'Showed up'), hl(['You showed up ', { em: int(D.calendar.activeDays) }, ' ' + plural(D.calendar.activeDays, 'day') + (D.calendar.span === 'year' ? '.' : ' lately.')]), cal, note);
    seq([s.children[0], note]);
    return { dur: 7200 };
  }, { aura: 0 });

  if (D.clock) slide('clock', D.clock.persona === 'night owl' ? [C.ultra, C.violet, C.sky] : [C.tang, C.butter, C.sky], function (s, n) {
    var ck = D.clock, name = ck.persona === 'day shift' ? '9-to-5er' : ck.persona, box = el('div', 'clock r'), size = 300, c = size / 2, r0 = 62, rMax = 138;
    var svg = sv('svg', { viewBox: '0 0 ' + size + ' ' + size, role: 'img', 'aria-label': '24-hour clock of when you prompt' }, box);
    sv('circle', { cx: c, cy: c, r: r0 - 10, class: 'face' }, svg);
    var max = Math.max.apply(null, ck.hours.concat([1]));
    ck.hours.forEach(function (v, h) {
      var a = (h / 24) * Math.PI * 2 - Math.PI / 2, len = 6 + Math.pow(v / max, .7) * (rMax - r0 - 6);
      var l = sv('line', { x1: c + Math.cos(a) * r0, y1: c + Math.sin(a) * r0, x2: c + Math.cos(a) * (r0 + len), y2: c + Math.sin(a) * (r0 + len), pathLength: 1, class: h === ck.peakHour ? 'pk' : '' }, svg);
      l.style.setProperty('--i', String(h));
    });
    [[0, '12am'], [6, '6am'], [12, '12pm'], [18, '6pm']].forEach(function (p) {
      var a = (p[0] / 24) * Math.PI * 2 - Math.PI / 2, t = sv('text', { x: c + Math.cos(a) * (rMax + 18), y: c + Math.sin(a) * (rMax + 18) + 4, 'text-anchor': 'middle' }, svg); t.textContent = p[1];
    });
    var bits = [];
    if (ck.angriestHour !== null) bits.push('angriest at ' + hr(ck.angriestHour));
    if (ck.calmestHour !== null) bits.push('calmest at ' + hr(ck.calmestHour));
    if (!bits.length && ck.peakHour !== null) bits.push('peak hour ' + hr(ck.peakHour));
    var note = el('p', 'minor r', dots(bits));
    add(s, kick(n, 'The clock'), hl(['You’re ' + (/^[aeiou]/.test(name) ? 'an ' : 'a '), { em: name }, '.']), box, note);
    seq([s.children[0], box, note]);
  }, { aura: 1 });

  if (D.models) slide('models', [C.violet, C.cobalt, C.rose], function (s, n) {
    var list = el('ol', 'top5');
    D.models.bars.forEach(function (b, i) {
      var li = el('li', 'r' + (i === 0 ? ' first' : '')), nm = el('div'), pc = el('span', 'pc', b.pct + '%');
      add(nm, el('span', 'nm', b.label));
      if (b.maker) nm.appendChild(el('span', 'mk', b.maker));
      li.style.setProperty('--w', Math.max(4, b.pct) + '%'); li.style.setProperty('--i', String(i)); li.style.setProperty('--r', String(1 + i * .6));
      add(li, el('span', 'n', String(i + 1)), nm, pc); list.appendChild(li);
    });
    add(s, kick(n, 'Top model'), hl([{ em: D.models.answer }, ' did the most work.']), list);
    seq([s.children[0]]);
  }, { aura: 2 });

  if (D.manners) slide('manners', [C.coral, C.rose, C.tang], function (s, n) {
    var m = D.manners, sweet = m.thanks > m.fbombs, head;
    if (m.ratio !== null && !sweet) head = hl([{ em: mult(m.ratio) }, ' f-bombs for every thank-you.']);
    else if (m.ratio !== null && sweet) head = hl([{ em: mult(m.thanks / Math.max(1, m.fbombs)) }, ' thank-yous for every f-bomb. Sweetheart.']);
    else if (m.thanks === 0) head = hl([{ em: int(m.fbombs) }, ' f-bombs. Not one thank-you.']);
    else head = hl([{ em: int(m.thanks) }, ' thank-yous. Zero f-bombs.']);
    var big = Math.max(m.fbombs, m.thanks, 1), pills = el('div', 'pills');
    [['a', m.fbombs, plural(m.fbombs, 'f-bomb')], ['b', m.thanks, plural(m.thanks, 'thank-you')]].forEach(function (p, i) {
      var pl = el('div', 'pl ' + p[0]); pl.style.setProperty('--w', Math.max(48, p[1] / big * 100) + '%'); pl.style.setProperty('--i', String(i));
      add(pl, el('b', '', int(p[1])), document.createTextNode(p[2])); pills.appendChild(pl);
    });
    var bits = [];
    if (m.nemesis) bits.push(['you swear most at ', { b: m.nemesis }]);
    if (m.softSpot && m.softSpot !== m.nemesis) bits.push([(bits.length ? ', ' : '') + 'you’re sweetest to ', { b: m.softSpot }]);
    var note = bits.length ? sub([].concat.apply([], bits).concat(['.'])) : null;
    add(s, kick(n, 'Manners'), head, pills, note);
    pills.classList.add('r'); pills.style.setProperty('--r', '0'); pills.style.width = '100%';
    seq([s.children[0], note]);
  }, { aura: 3 });

  if (D.talk && D.talk.phrase) slide('talk', [C.butter, C.rose, C.violet], function (s, n) {
    var T = D.talk, ph = el('div', 'phrase r', '“' + T.phrase + '”'), bits = [];
    ph.style.setProperty('--len', String(T.phrase.length + 2));
    if (T.runnersUp.length) bits.push('runners-up: ' + T.runnersUp.map(function (r) { return '“' + r.phrase + '” ×' + int(r.count); }).join(', '));
    if (T.petName) bits.push('you call your agent “' + T.petName + '”');
    if (T.nudge && T.nudgeCount) bits.push('you typed “' + T.nudge + '” ' + int(T.nudgeCount) + '×');
    var mi = bits.map(function (b) { return el('p', 'minor r', b); });
    add(s, kick(n, 'Catchphrase'), lead('Your catchphrase:'), ph, el('div', 'times r', '×' + int(T.phraseCount)));
    mi.forEach(function (m) { s.appendChild(m); });
    s.children[1].classList.add('r'); seq([s.children[0], s.children[1], ph, s.children[3]].concat(mi));
  }, { aura: 0 });

  if (D.lengths) slide('length', [C.sky, C.mint, C.cobalt], function (s, n) {
    var L = D.lengths, up = L.last >= L.first, box = el('div', 'chart r'), W = 330, H = 170, pad = 18, pts = L.months;
    var mx = Math.max.apply(null, pts.map(function (p) { return p.words; })), mn = Math.min.apply(null, pts.map(function (p) { return p.words; }));
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + (H + 44), role: 'img', 'aria-label': 'median prompt length by month' }, box);
    var xy = pts.map(function (p, i) { return [pad + i * (W - pad * 2) / (pts.length - 1), pad + 22 + (1 - (p.words - mn) / Math.max(1, mx - mn)) * (H - pad * 2 - 10)]; });
    var d = xy.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    sv('path', { d: d + ' L' + xy[xy.length - 1][0] + ' ' + (H) + ' L' + xy[0][0] + ' ' + H + ' Z', class: 'ar' }, svg);
    sv('path', { d: d, class: 'ln', pathLength: 1 }, svg);
    [[xy[0], L.first, 0, 'start'], [xy[xy.length - 1], L.last, 1, 'end']].forEach(function (e) {
      var k = e[2]; var c = sv('circle', { cx: e[0][0], cy: e[0][1], r: 6, class: 'dot' }, svg); c.style.setProperty('--k', String(k));
      var t = sv('text', { x: e[0][0], y: e[0][1] - 14, 'text-anchor': e[3] }, svg); t.textContent = int(e[1]); t.setAttribute('class', 'dot'); t.style.setProperty('--k', String(k));
    });
    [[xy[0][0], mon(pts[0].month), 'start'], [xy[xy.length - 1][0], mon(pts[pts.length - 1].month), 'end']].forEach(function (e) {
      var t = sv('text', { x: e[0], y: H + 24, 'text-anchor': e[2], class: 'mn' }, svg); t.textContent = e[1].toUpperCase();
    });
    var note = el('p', 'minor r', int(L.first) + ' words in ' + mon(pts[0].month) + ' → ' + int(L.last) + ' in ' + mon(pts[pts.length - 1].month));
    add(s, kick(n, 'Longer prompts'), hl(['Your prompts got ', { em: mult(Math.max(L.ratio, 1)) + '×' }, up ? ' longer.' : ' shorter.']), box, note);
    seq([s.children[0], box, note]);
  }, { aura: 1 });

  if (D.priciest) slide('priciest', [C.tang, C.coral, C.butter], function (s, n) {
    var P = D.priciest, h = hero(P.usd, function (v) { return '$' + int(v); }), bits = [int(P.timesMedian) + '× your median prompt', day(P.day)];
    if (P.model) bits.push(P.model);
    var card = P.quote ? noteCard(P.quote, 'the sentence', 'pri') : null;
    add(s, kick(n, 'Priciest sentence'), lead('One prompt cost'), h, el('p', 'minor r', bits.join(' · ')), card);
    s.children[1].classList.add('r'); seq([s.children[0], s.children[1], h, s.children[3], card]);
  }, { aura: 2 });

  if (D.projects) slide('projects', [C.mint, C.butter, C.sky], function (s, n) {
    var P = D.projects, list = el('ol', 'proj');
    P.top.forEach(function (p, i) {
      var li = el('li', 'r'); li.style.setProperty('--r', String(1 + i * .6));
      add(li, el('span', 'n', String(i + 1)), el('span', 'nm', p.name), el('span', 'pc', int(p.prompts) + ' prompts')); list.appendChild(li);
    });
    var away = P.gotAway ? el('p', 'minor r', 'the one that got away: ' + P.gotAway.name + ', quiet for ' + P.gotAway.idleDays + ' days') : null;
    add(s, kick(n, 'Projects'), hl(['You worked on ', { em: int(P.total) }, ' ' + plural(P.total, 'project') + '.']), list, away);
    seq([s.children[0], away]);
  }, { aura: 3 });

  if (D.managing) slide('team', [C.ultra, C.cobalt, C.violet], function (s, n) {
    var M = D.managing, box = el('div', 'team r'), cv = el('canvas'), bits = [];
    box.appendChild(cv); box.appendChild(el('span', 'you', 'you'));
    if (M.firstMonth && M.firstMonth.slice(5, 7) !== '01') bits.push('none before ' + monl(M.firstMonth));
    if (M.peakMonth && M.peak > 0) bits.push(int(M.peak) + ' in ' + monl(M.peakMonth) + ' alone');
    var note = el('p', 'minor r', bits.length ? bits.join('. ') + '.' : 'helpers you never had to type.');
    add(s, kick(n, 'Your team'), hl(['You launched ', { em: int(M.total) }, ' ' + plural(M.total, 'subagent') + '.']), box, note);
    seq([s.children[0], box, note]);
    return { enter: function () { constellation(cv, M); } };
  }, { aura: 0 });

  if (D.last) slide('last', [C.rose, C.sky, C.butter], function (s, n) {
    var card = promptCard(D.last, 'last');
    add(s, kick(n, 'Last words'), hl(['Your last prompt of ', { em: YEAR }, D.last.soFar ? ' (so far).' : '.']), card);
    seq([s.children[0], card]);
  }, { aura: 1 });

  slide('personality', pal.concat([C.sky]), function (s, n) {
    var wrap = el('div', 'stack r'); wrap.style.setProperty('--c1', pal[0]); wrap.style.setProperty('--c2', pal[1]);
    wrap.style.setProperty('--r', '1'); wrap.style.setProperty('--c1', pal[0]);
    var b1 = el('div', 'pc-card b1'), b2 = el('div', 'pc-card b2'), front = el('div', 'pc-card pc-front');
    var emb = el('div', 'emb');
    if (D.emblem) { var im = el('img'); im.alt = ''; im.src = D.emblem; emb.appendChild(im); } else { var orb = el('div', 'orb'); emb.appendChild(orb); }
    var nm = el('div', 'pc-name', pr.name); nm.style.setProperty('--len', String(pr.name.length));
    var code = el('div', 'code', pr.code), chips = el('div', 'chips');
    pr.traits.forEach(function (t) { chips.appendChild(el('span', '', t)); });
    var head = el('div', 'tag', 'Your ' + YEAR + ' personality');
    front.style.position = 'absolute';
    add(front, head, emb, nm, el('div', 'pc-line', pr.line), code, chips);
    add(wrap, b1, b2, front);
    add(s, wrap); wrap.style.setProperty('--c1', pal[0]); wrap.style.setProperty('--c2', pal[1]);
    return { enter: function () { burst(pal.concat([C.butter, C.sky])); } };
  }, { aura: 2, dur: 9000, noKick: true });

  slide('summary', pal.concat([C.sky]), function (s) {
    var cv = el('canvas', 'sum-canvas r'); cv.setAttribute('aria-label', 'your share card');
    var btns = el('div', 'btns r');
    [['Save story image', 'pill', function () { download(renderShare(false), 'story'); }], ['Save wide image', 'pill ghost', function () { download(renderShare(true), 'wide'); }],
      ['Copy post', 'pill ghost', copyPost], ['Replay', 'pill ghost', function () { go(0); }]].forEach(function (b) {
      var x = el('button', b[1], b[0]); x.addEventListener('click', function (e) { e.stopPropagation(); b[2](); }); btns.appendChild(x);
    });
    add(s, cv, btns); seq([cv, btns]);
    s.style.gap = '2cqh';
    return { enter: function () { drawPreview(cv); previewCv = cv; } };
  }, { aura: 3, hold: true, last: true });

  /* ── celebration burst: 40 grain dots in the palette ─────────── */
  var fx = document.getElementById('fx'), fxc = fx.getContext('2d'), fxRaf = 0;
  function burst(cols) {
    if (reduced) return;
    var card = document.getElementById('card'), w = card.clientWidth, h = card.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.width = w * dpr; fx.height = h * dpr; fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
    var dots = [], i;
    for (i = 0; i < 40; i++) {
      var a = Math.random() * Math.PI * 2, v = 2.2 + Math.random() * 6.5;
      dots.push({ x: w / 2, y: h * .46, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, r: 5 + Math.random() * 11, c: cols[i % cols.length] });
    }
    cancelAnimationFrame(fxRaf);
    var t0 = performance.now(), pat = fxc.createPattern(noiseTile, 'repeat');
    (function frame(now) {
      var k = (now - t0) / 1900; fxc.clearRect(0, 0, w, h);
      if (k >= 1) return;
      dots.forEach(function (d) {
        d.x += d.vx; d.y += d.vy; d.vx *= .955; d.vy = d.vy * .955 + .09;
        fxc.save(); fxc.globalAlpha = Math.max(0, 1 - k * k); fxc.fillStyle = d.c; fxc.beginPath(); fxc.arc(d.x, d.y, d.r, 0, 6.2832); fxc.fill();
        fxc.globalCompositeOperation = 'source-atop'; fxc.globalAlpha *= .35; fxc.fillStyle = pat; fxc.fill(); fxc.restore();
      });
      fxRaf = requestAnimationFrame(frame);
    })(t0);
  }

  /* ── the team constellation (canvas 2D) ───────────────────────── */
  function constellation(cv, M) {
    var size = cv.parentNode.clientWidth || 340, dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * dpr; cv.height = size * dpr;
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var months = [];
    if (D.year !== null && D.year !== undefined) for (var m = 1; m <= 12; m++) { var ym = D.year + '-' + (m < 10 ? '0' : '') + m, f = M.months.filter(function (x) { return x.month === ym; })[0]; months.push({ month: ym, n: f ? f.n : 0 }); }
    else months = M.months.slice();
    var last = months.length - 1; while (last > 0 && !months[last].n && months[last].month > (M.months.length ? M.months[M.months.length - 1].month : '')) last--;
    if (!months.length) months = [{ month: '', n: M.total }];
    var cap = 1000, total = months.reduce(function (a, b) { return a + b.n; }, 0) || 1, scale = Math.min(1, cap / total), c0 = size / 2, rIn = size * .1, rOut = size * .46;
    var peak = Math.max.apply(null, months.map(function (x) { return x.n; }));
    var seed = 11; function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    var rings = months.map(function (mo, i) {
      var r = months.length === 1 ? (rIn + rOut) / 2 : rIn + (rOut - rIn) * i / (months.length - 1), k = Math.round(mo.n * scale) || (mo.n ? 1 : 0), dots = [], j;
      for (j = 0; j < k; j++) dots.push({ a: (j / k) * 6.2832 + rnd() * .35 + i * .6, j: (rnd() - .5) * 5, s: 1.1 + rnd() * 1.5 });
      var spokes = []; for (j = 0; j < 7; j++) spokes.push(rnd() * 6.2832);
      return { r: r, dots: dots, spokes: spokes, n: mo.n, hot: mo.n === peak && peak > 0 };
    });
    var cs = getComputedStyle(root), t0 = performance.now(), dead = false;
    cleanups.push(function () { dead = true; });
    function col(i) { return i % 3 === 0 ? C.cobalt : i % 3 === 1 ? C.violet : C.sky; }
    (function frame(now) {
      if (dead) return;
      var t = reduced ? 9 : (now - t0) / 1000, ink = cs.getPropertyValue('--ink').trim() || '#0e1018', acc = cs.getPropertyValue('--accent').trim() || '#2747ff';
      g.clearRect(0, 0, size, size);
      rings.forEach(function (ring, i) {
        var born = (i / rings.length) * 1.5, k = Math.max(0, Math.min(1, (t - born) / .9)), e = ease(k); if (!k) return;
        var rr = rIn + (ring.r - rIn) * e;
        g.globalAlpha = .1 * e; g.strokeStyle = ink; g.lineWidth = 1;
        ring.spokes.forEach(function (a) { g.beginPath(); g.moveTo(c0, c0); g.lineTo(c0 + Math.cos(a + t * .02) * rr, c0 + Math.sin(a + t * .02) * rr); g.stroke(); });
        if (ring.hot) {
          var gr = g.createRadialGradient(c0, c0, rr - 22, c0, c0, rr + 22); gr.addColorStop(0, 'rgba(111,134,255,0)'); gr.addColorStop(.5, 'rgba(111,134,255,.30)'); gr.addColorStop(1, 'rgba(111,134,255,0)');
          g.globalAlpha = e * (.75 + .25 * Math.sin(t * 2)); g.fillStyle = gr; g.beginPath(); g.arc(c0, c0, rr + 22, 0, 6.2832); g.arc(c0, c0, Math.max(0, rr - 22), 0, 6.2832, true); g.fill();
        }
        g.globalAlpha = e; g.fillStyle = ring.hot ? acc : col(i);
        ring.dots.forEach(function (d) { var a = d.a + t * .03 * (i % 2 ? 1 : -1); g.beginPath(); g.arc(c0 + Math.cos(a) * (rr + d.j), c0 + Math.sin(a) * (rr + d.j), d.s * (ring.hot ? 1.25 : 1), 0, 6.2832); g.fill(); });
      });
      g.globalAlpha = 1; g.fillStyle = ink; g.beginPath(); g.arc(c0, c0, 5, 0, 6.2832); g.fill();
      requestAnimationFrame(frame);
    })(t0);
  }

  /* ── share images (canvas 2D) ─────────────────────────────────── */
  function pc() { return theme === 'dark' ? { paper: '#0C0D12', ink: '#F1F2F6', muted: '#9096A6', line: 'rgba(255,255,255,.14)', acc: '#6F86FF', aura: .6, grain: .08, blend: 'screen', card: '#15161D' }
    : { paper: '#F4F5F8', ink: '#0E1018', muted: '#6B7080', line: 'rgba(14,16,24,.14)', acc: '#2747FF', aura: .9, grain: .11, blend: 'multiply', card: '#FFFFFF' }; }
  var emblemImg = null;
  if (D.emblem) { emblemImg = new Image(); emblemImg.onload = function () { if (previewCv) drawPreview(previewCv); }; emblemImg.src = D.emblem; }
  function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function fit(g, text, font, maxW, size) { do { g.font = font.replace('{s}', size); size -= 2; } while (g.measureText(text).width > maxW && size > 20); return size + 2; }
  function wrap1(g, text, maxW) {
    var ws = text.split(' '), lines = [], cur = '';
    ws.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  /** Greedy wrap, then narrowed until just before it would need another line: balanced lines, no orphan word. */
  function wrap(g, text, maxW) {
    var lines = wrap1(g, text, maxW), n = lines.length, w = maxW;
    if (n < 2) return lines;
    while (w > maxW * .4 && wrap1(g, text, w - 10).length === n) w -= 10;
    return wrap1(g, text, w);
  }
  function spaced(g, v) { if ('letterSpacing' in g) g.letterSpacing = v + 'px'; }

  /** Counts only: no prompt text, no project names, ever. */
  function renderShare(wide, scaleTo) {
    var W = wide ? 1600 : 1080, H = wide ? 900 : 1920, k = scaleTo ? scaleTo / W : 1, cv = document.createElement('canvas'), t = pc();
    cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    var g = cv.getContext('2d'); g.scale(k, k);
    var X = EXTRA[pr.id] || [C.sky, C.rose];
    g.fillStyle = t.paper; g.fillRect(0, 0, W, H);
    // the aura: soft colour fields bleeding off the edges, never behind the numbers at full strength
    var A = wide ? [[.04, .1, 760, pal[0]], [.38, .95, 620, pal[1]], [1.02, -.05, 520, X[0]], [1.0, 1.05, 480, pal[0]]]
      : [[-.05, .05, 860, pal[0]], [1.08, .3, 700, X[0]], [.2, .62, 520, pal[1]], [1.0, 1.02, 900, pal[1]], [-.1, 1.05, 620, pal[0]]];
    g.globalCompositeOperation = theme === 'dark' ? 'screen' : 'source-over'; // colour glows on the dark paper instead of muddying it
    A.forEach(function (a) {
      var gr = g.createRadialGradient(a[0] * W, a[1] * H, 0, a[0] * W, a[1] * H, a[2]);
      gr.addColorStop(0, rgba(a[3], t.aura)); gr.addColorStop(.45, rgba(a[3], t.aura * .45)); gr.addColorStop(1, rgba(a[3], 0));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    });
    g.globalCompositeOperation = 'source-over';
    var who = me.name === 'you' ? 'YOUR' : me.name.toUpperCase() + '’S', label = who + ' ' + (D.year !== null ? D.year : 'WRAPPED');
    var bill = D.bill, stats = [[D.tokens.short, 'tokens']];
    if (bill) stats.push(['$' + int(bill.usd), 'at API prices']);
    if (bill && bill.multiple >= 1) stats.push([mult(bill.multiple) + '×', 'a $200 Max plan']);
    else stats.push([int(D.totals.prompts), 'prompts']);
    var tierName = D.tiers[D.tokens.tier].name.toUpperCase(), facts = D.facts.slice(0, 3);
    function mono(sz, sp, col) { g.font = '500 ' + sz + 'px "Geist Mono", monospace'; spaced(g, sp); g.fillStyle = col; }
    function pillW(txt, sz) { mono(sz, sz * .1, t.ink); return g.measureText(txt).width + sz * 2; }
    function pill(txt, x, y, sz, filled) {
      var w = pillW(txt, sz), h = sz * 2.1;
      g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h);
      if (filled) { g.fillStyle = t.ink; g.fill(); g.fillStyle = t.paper; } else { g.lineWidth = 2.5; g.strokeStyle = t.ink; g.stroke(); g.fillStyle = t.ink; }
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt, x + sz, y + h / 2 + 1); g.textBaseline = 'alphabetic'; spaced(g, 0); return w;
    }
    function emblem(cx, cy, s) {
      var glow = g.createRadialGradient(cx, cy, 0, cx, cy, s * .62);
      glow.addColorStop(0, rgba(pal[1], t.aura * .55)); glow.addColorStop(.6, rgba(pal[0], t.aura * .18)); glow.addColorStop(1, rgba(pal[0], 0));
      g.fillStyle = glow; g.fillRect(cx - s, cy - s, s * 2, s * 2);
      if (emblemImg && emblemImg.complete && emblemImg.naturalWidth) g.drawImage(emblemImg, cx - s / 2, cy - s / 2, s, s);
      else { var gr = g.createRadialGradient(cx - s * .1, cy - s * .14, 0, cx, cy, s * .34); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.35, pal[1]); gr.addColorStop(.8, pal[0]); gr.addColorStop(1, rgba(pal[0], 0)); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, s * .34, 0, 6.2832); g.fill(); }
    }
    /** The year as a 7×53 grid of rounded cells, in the personality's first colour. */
    function calGrid(x, y, w, h) {
      var cal = D.calendar.counts, dow = new Date(D.calendar.start + 'T00:00:00Z').getUTCDay(), cols = Math.ceil((cal.length + dow) / 7);
      var cw = Math.min(w / cols, h / 7), ch = cw, sz = cw * .74, r = sz * .3;
      for (var i = 0; i < cal.length; i++) {
        var p = i + dow, cx = x + Math.floor(p / 7) * cw, cy = y + (p % 7) * ch, l = level(cal[i]);
        g.fillStyle = l ? rgba(pal[0], .22 + l * .155) : t.line;
        g.beginPath(); if (g.roundRect) g.roundRect(cx, cy, sz, sz, r); else g.rect(cx, cy, sz, sz); g.fill();
      }
    }
    function rule(x1, x2, y) { g.fillStyle = t.line; g.fillRect(x1, y, x2 - x1, 2); }
    function statRow(x, y, w, big, lab) {
      var cw = w / stats.length;
      stats.forEach(function (st, i) {
        var cx = x + cw * i + (wide ? 0 : cw / 2); g.textAlign = wide ? 'left' : 'center'; g.fillStyle = t.ink;
        var sz = fit(g, st[0], '700 {s}px "Geist", sans-serif', cw - (wide ? 36 : 48), big); g.font = '700 ' + sz + 'px "Geist", sans-serif'; spaced(g, -sz * .04);
        g.fillText(st[0], cx, y); spaced(g, 0);
        mono(lab, lab * .08, t.muted); g.fillText(st[1].toUpperCase(), cx, y + lab * 2); spaced(g, 0);
      });
    }
    function factList(x, y, sz, gap) {
      g.textAlign = 'left';
      facts.forEach(function (f, i) {
        g.fillStyle = [pal[0], pal[1], X[0]][i % 3]; g.beginPath(); g.arc(x + sz * .22, y + i * gap - sz * .32, sz * .2, 0, 6.2832); g.fill();
        g.fillStyle = t.ink; g.font = '400 ' + sz + 'px "Geist", sans-serif'; g.fillText(f, x + sz * .8, y + i * gap);
      });
    }
    var cap = (D.first ? 'first prompt: ' + D.first.when + '  ·  ' : '') + int(D.calendar.activeDays) + ' active days';
    if (!wide) {
      var m = 96;
      mono(28, 4, t.ink); g.textAlign = 'left'; g.fillText(label, m, 132);
      mono(28, 4, t.muted); g.textAlign = 'right'; g.fillText('SLOPIE', W - m, 132); spaced(g, 0);
      emblem(W / 2, 520, 860);
      g.textAlign = 'center'; g.fillStyle = t.ink;
      var s1 = fit(g, pr.name, '400 {s}px "Instrument Serif", serif', W - 2 * m, 176); g.font = '400 ' + s1 + 'px "Instrument Serif", serif'; spaced(g, -s1 * .015);
      g.fillText(pr.name, W / 2, 980); spaced(g, 0);
      g.font = '400 38px "Geist", sans-serif'; g.fillStyle = t.muted; wrap(g, pr.line, 820).slice(0, 2).forEach(function (ln, i) { g.fillText(ln, W / 2, 1056 + i * 52); });
      var w1 = pillW(tierName, 28), w2 = pillW(pr.code, 28), x0 = (W - (w1 + w2 + 16)) / 2;
      pill(tierName, x0, 1160, 28, true); pill(pr.code, x0 + w1 + 16, 1160, 28, false);
      rule(m, W - m, 1272);
      statRow(m, 1386, W - 2 * m, 96, 22);
      rule(m, W - m, 1462);
      factList(m, 1538, 36, 56);
      mono(22, 2, t.muted); g.textAlign = 'left'; g.fillText(cap.toUpperCase(), m, 1700); spaced(g, 0);
      calGrid(m, 1722, W - 2 * m, 112);
      g.fillStyle = t.ink; g.font = '600 30px "Geist Mono", monospace'; g.textAlign = 'left'; g.fillText('npx slopie', m, 1878 + 6);
      mono(24, 3, t.muted); g.textAlign = 'right'; g.fillText('100% LOCAL', W - m, 1878 + 6); spaced(g, 0);
    } else {
      var L = 92, x = 760, maxW = W - x - L;
      mono(22, 3.5, t.ink); g.textAlign = 'left'; g.fillText(label, L, 96);
      mono(22, 3.5, t.muted); g.textAlign = 'right'; g.fillText('SLOPIE', W - L, 96); spaced(g, 0);
      emblem(396, 360, 660);
      g.textAlign = 'left'; g.fillStyle = t.ink;
      var s2 = fit(g, pr.name, '400 {s}px "Instrument Serif", serif', maxW, 132); g.font = '400 ' + s2 + 'px "Instrument Serif", serif'; g.fillText(pr.name, x - 4, 168 + s2 * .78);
      var yy = 168 + s2 * .78 + 52; g.font = '400 27px "Geist", sans-serif'; g.fillStyle = t.muted;
      var lines = wrap(g, pr.line, maxW).slice(0, 2); lines.forEach(function (ln, i) { g.fillText(ln, x, yy + i * 36); });
      yy += (lines.length - 1) * 36 + 34;
      var wp = pill(tierName, x, yy, 20, true); pill(pr.code, x + wp + 12, yy, 20, false);
      yy += 42 + 96;
      statRow(x, yy, maxW, 64, 17);
      factList(x, yy + 98, 26, 40);
      mono(15, 1.4, t.muted); g.textAlign = 'left'; g.fillText(cap.toUpperCase(), L, 694); spaced(g, 0);
      calGrid(L, 712, x - L - 60, 90);
      g.fillStyle = t.ink; g.font = '600 22px "Geist Mono", monospace'; g.fillText('npx slopie', L, 868);
      mono(18, 2.5, t.muted); g.textAlign = 'right'; g.fillText('100% LOCAL', W - L, 868); spaced(g, 0);
    }
    // grain, last
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = t.grain; g.globalCompositeOperation = t.blend; g.fillStyle = g.createPattern(noiseTile, 'repeat'); g.fillRect(0, 0, cv.width, cv.height); g.restore();
    return cv;
  }
  var previewCv = null;
  function drawPreview(cv) {
    var src = renderShare(false, 540); cv.width = src.width; cv.height = src.height;
    cv.getContext('2d').drawImage(src, 0, 0);
  }
  function fontsReady(cb) {
    var f = document.fonts; if (!f || !f.load) { cb(); return; }
    Promise.all(['400 100px "Instrument Serif"', 'italic 400 100px "Instrument Serif"', '700 100px "Geist"', '400 100px "Geist"', '500 20px "Geist Mono"'].map(function (x) { return f.load(x); })).then(cb, cb);
  }
  function onTheme() { if (previewCv && document.body.contains(previewCv)) drawPreview(previewCv); }

  function post() {
    var b = D.bill;
    return b && b.multiple >= 1.5 ? D.post.withMultiple.replace('{x}', mult(b.multiple)) : D.post.plain;
  }
  function copyPost() {
    var text = post();
    function fallback() {
      var ta = el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('post copied'); } catch (e) { toast('copy failed'); } ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast('post copied'); }, fallback); else fallback();
  }
  function download(canvas, what) {
    canvas.toBlob(function (blob) {
      if (!blob) { toast('could not save'); return; }
      var a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'slopie-' + D.label.replace(/\s+/g, '-') + '-' + what + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast('saved ' + a.download);
    }, 'image/png');
  }
  var toastT = 0;
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove('on'); }, 2200); }

  /* ── player: progress, auto-advance, hold-to-pause ────────────── */
  var stage = document.getElementById('stage'), bars = document.getElementById('bars'), foot = document.getElementById('foot');
  var cur = -1, elapsed = 0, dur = DUR, paused = false, held = false, last = 0, raf = 0, curNode = null, hold = false, soundOn = store('slopie.sound') === '1', ac = null;
  S.forEach(function () { var i = el('i'); i.appendChild(el('b')); bars.appendChild(i); });

  function tick(now) {
    raf = requestAnimationFrame(tick);
    var dt = Math.min(100, now - last); last = now;
    if (paused || held || hold || cur < 0) return;
    elapsed += dt;
    bars.children[cur].firstChild.style.transform = 'scaleX(' + Math.min(1, elapsed / dur) + ')';
    if (elapsed >= dur) go(cur + 1);
  }
  function chime() {
    if (!soundOn) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      var o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = 520 + (cur % 5) * 70;
      g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(.05, ac.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .3);
      o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .32);
    } catch (e) { /* no audio */ }
  }
  function go(n) {
    if (n < 0) n = 0;
    if (n >= S.length) { if (cur === S.length - 1) return; n = S.length - 1; }
    if (n === cur) { elapsed = 0; return; }
    cleanups.splice(0).forEach(function (f) { f(); });
    var s = S[n], old = curNode, node = el('section', 'slide');
    node.setAttribute('aria-live', 'polite');
    if (old) { old.classList.add('out'); setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 260); }
    var idx = 0; for (var i = 0; i < n; i++) if (S[i].id !== 'hello' && S[i].id !== 'summary' && !S[i].o.noKick) idx++;
    var res = s.build(node, idx + 1) || {};
    stage.appendChild(node); curNode = node; cur = n; elapsed = 0; dur = res.dur || s.o.dur || DUR; hold = !!s.o.hold;
    Array.prototype.forEach.call(bars.children, function (b, i) { b.className = i < n ? 'done' : ''; b.firstChild.style.transform = ''; });
    setAura(s.pal, s.o.aura || 0);
    foot.className = s.o.last ? 'off' : '';
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      node.classList.add('on');
      node.querySelectorAll('.hero').forEach(function (h) { if (h._start) setTimeout(h._start, 650); });
      if (res.enter) setTimeout(res.enter, reduced ? 0 : 500);
    }); });
    chime();
  }
  function setPause(p) { paused = p; var b = document.getElementById('pause'); b.setAttribute('aria-pressed', String(p)); setIcon(b, p ? 'play' : 'pause'); b.setAttribute('aria-label', p ? 'Play' : 'Pause'); }

  /* ── input ────────────────────────────────────────────────────── */
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.isContentEditable) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') go(cur + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(cur - 1);
    else if (e.key === ' ' && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); setPause(!paused); }
  });
  var down = null, holdTimer = 0;
  stage.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('button, [contenteditable]')) return;
    down = { x: e.clientX, t: performance.now(), held: false };
    holdTimer = setTimeout(function () { if (down) { down.held = true; held = true; } }, 240);
  });
  stage.addEventListener('pointerup', function (e) {
    clearTimeout(holdTimer); if (!down) return;
    var d = down; down = null; held = false;
    var dx = e.clientX - d.x;
    if (Math.abs(dx) > 60) { go(dx < 0 ? cur + 1 : cur - 1); return; }
    if (d.held) return;
    var r = stage.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
    if (f < .34) go(cur - 1); else if (f > .66) go(cur + 1);
  });
  stage.addEventListener('pointercancel', function () { clearTimeout(holdTimer); down = null; held = false; });
  document.getElementById('pause').addEventListener('click', function () { setPause(!paused); });
  Array.prototype.forEach.call(document.querySelectorAll('#ctl button, #share'), function (b) { b.addEventListener('pointerup', function () { b.blur(); }); });
  document.getElementById('theme').addEventListener('click', function () { applyTheme(theme === 'dark' ? 'light' : 'dark'); });
  function paintSound() { var b = document.getElementById('sound'); b.setAttribute('aria-pressed', String(soundOn)); setIcon(b, soundOn ? 'soundOn' : 'soundOff'); b.setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off'); }
  document.getElementById('sound').addEventListener('click', function () { soundOn = !soundOn; store('slopie.sound', soundOn ? '1' : null); paintSound(); chime(); });
  document.getElementById('share').addEventListener('click', function () { fontsReady(function () { download(renderShare(false), 'story'); }); });
  window.addEventListener('resize', function () { /* layout is container-relative; the canvas redraws on the next slide */ });

  setPause(false); paintSound(); applyTheme(theme);
  fontsReady(function () { go(0); last = performance.now(); raf = requestAnimationFrame(tick); });
})();
