// slides, part one: hello, first words, tokens, the bill, showed up, the clock. Each slide is its own scene:
// its own composition, its own motion, its own joke. build(s) makes the DOM (entrances hidden); enter(T)
// plays it on the slide's Scope T, which dies when the slide leaves.
var S = [];
/** cfg: {scene, mood: 'night' (light text over a night scene in both themes), dur, hold, noBar} */
function slide(id, cfg, build) { S.push({ id: id, cfg: cfg || {}, build: build }); }
var hideState = { first: store('slopie.hide.first') === '1', last: store('slopie.hide.last') === '1', pri: store('slopie.show.pri') !== '1' };
var me = { name: store('slopie.name') || D.name || 'you' };
var pr = D.personality;

/* ── shared pieces ────────────────────────────────────────────────────── */
var ICONS = {
  pause: ['M8 5v14', 'M16 5v14'], play: ['M7 4.5v15l12-7.5z'],
  soundOn: ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M15.5 9a4 4 0 0 1 0 6', 'M18 6.5a8 8 0 0 1 0 11'], soundOff: ['M4 9.5v5h3.5L12 18V6L7.5 9.5z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
  moon: ['M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
  eyeOff: ['M3 3l18 18', 'M10.6 6a9.5 9.5 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a16 16 0 0 1-3 3.7', 'M6.5 7.3A16 16 0 0 0 2.5 12S6 18.1 12 18.1a9 9 0 0 0 3.5-.7', 'M9.9 9.9a2.5 2.5 0 0 0 3.2 3.2'],
  lock: ['M7 11V8a5 5 0 0 1 10 0v3', 'M5.5 11h13v9.5h-13z', 'M12 15v2'],
  down: ['M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5', 'M5 19.5h14'], wide: ['M3.5 6.5h17v11h-17z', 'M12 9.5v5m0 0l-2.2-2.2M12 14.5l2.2-2.2'],
  copy: ['M8.5 8.5h11v11h-11z', 'M15.5 8.5v-4h-11v11h4'], replay: ['M4.5 12a7.5 7.5 0 1 0 2.2-5.3', 'M4.5 4.5v4h4'],
  next: ['M5 12h14m0 0l-6-6m6 6l-6 6'], prev: ['M19 12H5m0 0l6-6m-6 6l6 6'],
  x: ['M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z'],
  linkedin: ['M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zm1.78 13.02H3.56V9h3.56z'],
  send: ['M3.5 11.5l17-7.5-6.5 16.5-3-6.5z', 'M11 14l9.5-10'], share: ['M12 14.5V3.5m0 0L8 7.5m4-4 4 4', 'M5 11v7.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V11'],
  clip: ['M9 3.5h6v3H9z', 'M15 5h3v15.5H6V5h3', 'M9.5 12.5l2 2 3.5-4']
};
function icon(name) {
  var s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: name === 'x' || name === 'linkedin' ? 'logo' : '' });
  ICONS[name].forEach(function (d) { sv('path', { d: d }, s); });
  return s;
}
function setIcon(btn, name) { btn.textContent = ''; btn.appendChild(icon(name)); }

/** The big number. `--len` lets the CSS shrink a long one to fit; nothing clips. */
function bigNum(text, cls) { var n = el('div', 'num' + (cls ? ' ' + cls : ''), text); n.style.setProperty('--len', String(Math.max(2, text.length))); return n; }
/** A big number arriving: it settles into place while the value counts up. */
function dotIn(T, n, to, fmt, delay, dur) {
  if (reduced) { n.style.opacity = ''; n.textContent = fmt(to); return; }
  n.style.opacity = '0';
  T.at(delay || 0, function () {
    n.style.opacity = '';
    T.anim(n, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { dur: (dur || 1300) * .9, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'none' });
    countUp(T, n, to, fmt, dur || 1300, 0);
  });
}
/** The hide-and-show quote card (first/last words, the priciest prompt). Text stays on this machine. */
function noteCard(text, when, key) {
  var card = el('div', 'note panel'), qe = el('q', '', text), meta = el('div', 'meta'), eye = el('button', 'eye ico');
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
  return add(el('div', 'note panel empty'), el('span', '', prompt.when), el('br'), el('span', '', '(nothing i could quote)'));
}
function stagger(T, nodes, start, step) { nodes.forEach(function (n, i) { if (n) { pre(n); T.at(start + i * step, function () { shown(n); T.anim(n, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); }); } }); }
function drawSquiggles(T, root0, delay) {
  Array.prototype.forEach.call(root0.querySelectorAll('.squig path'), function (p, i) {
    T.anim(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { dur: 700, delay: delay + i * 200, easing: 'cubic-bezier(.6,0,.2,1)' });
  });
}

/* ── 0. hello ─────────────────────────────────────────────────────────── */
slide('hello', { scene: 'scene-dawn', hold: true, noBar: true }, function (s) {
  var hero = Hero(), spot = perch();
  var greet = el('h1', 'greet'), name = el('span', 'name', me.name);
  name.contentEditable = 'plaintext-only';
  if (name.contentEditable !== 'plaintext-only') name.contentEditable = 'true';
  name.spellcheck = false; name.setAttribute('role', 'textbox'); name.setAttribute('aria-label', 'your name');
  name.addEventListener('input', function () { var v = (name.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24); me.name = v || 'you'; store('slopie.name', v || null); });
  name.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
  add(greet, document.createTextNode('hey '), name, document.createTextNode('.'));
  // easter egg: opened between 2 and 5am local time
  var now = new Date(), h = now.getHours(), watching = copy('hello', 1);
  if (h >= 2 && h < 5 && D.eggs && D.eggs.lateNight) watching = [[D.eggs.lateNight.replace('{time}', h + ':' + String(now.getMinutes()).padStart(2, '0') + 'am'), '']];
  var l1 = lineNode(watching, 'line');
  var go_ = el('button', 'pill go'), arrow = icon('next'); arrow.setAttribute('class', 'go-arrow');
  add(go_, el('span', '', D.eggs ? D.eggs.go : "let's go"), arrow);
  go_.addEventListener('click', function (e) { e.stopPropagation(); Music.begin(); go(1); });
  var note = copy('helloNote', 0) ? lineNode(copy('helloNote', 0), 'minor') : null;
  var sources = D.sourceNames ? el('div', 'minor', 'sources · ' + D.sourceNames.join(' · ')) : null;
  var app = D.apps && D.apps[0], appDetails = null;
  if (app && app.models.length) {
    appDetails = el('details', 'minor app-models');
    add(appDetails, el('summary', '', app.name + ' models'));
    var byProvider = new Map();
    app.models.forEach(function (m) {
      if (!byProvider.has(m.provider)) byProvider.set(m.provider, []);
      byProvider.get(m.provider).push(m.model + (m.runs ? ' (' + m.runs.toLocaleString() + ')' : ''));
    });
    byProvider.forEach(function (models, provider) {
      add(appDetails, el('div', '', (provider === 'claudeAgent' ? 'Claude' : provider === 'codex' ? 'Codex' : provider) + ' · ' + models.join(', ')));
    });
  }
  var more = null;
  if (sources || appDetails) {
    more = add(el('details','source-details'), el('summary','','sources & models'), sources, appDetails);
    more.addEventListener('toggle', function () {
      if (more.open) more.scrollIntoView({block:'nearest'});
    });
  }
  function openingStat(count, label) {
    return add(el('div'), el('strong','',int(count)), el('span','',count === 1 ? label : label + 's'));
  }
  var summary = add(el('div','opening-stats'), openingStat(D.totals.prompts, 'prompt'), openingStat(D.totals.sessions, 'session'));
  add(s, hero.el, spot, greet, l1, summary, go_, note, more);
  [hero.el, greet, l1, summary, go_, note].forEach(pre);
  return {
    hero: hero,
    buddy: { pose: { prop: 'party-hat', eyes: 'happy', mouth: 'grin', wave: true },
      at: standOn(spot) },
    enter: function (T) {
      Specks.snow(.55);
      stagger(T, [hero.el, greet, l1, summary, go_, note], 0, 85);
      // easter egg: frost fireworks on Dec 31 and Jan 1
      var m = now.getMonth(), d = now.getDate();
      if ((m === 11 && d === 31) || (m === 0 && d === 1)) T.at(1800, function () { FX.fireworks(T); });
    },
    leave: function () { Specks.snow(0); }
  };
});

/* ── 1. first words ───────────────────────────────────────────────────── */
if (D.first) slide('first', { scene: 'scene-dawn', dur: 8200 }, function (s) {
  var lead = lineNode(copy('first', 0), 'hl'), card = promptCard(D.first, 'first'), spot = perch();
  card.classList.add('tail');
  add(s, kicker('first words'), lead, spot, card);
  [lead, card].forEach(pre);
  return {
    buddy: { pose: { eyes: 'happy', mouth: 'grin', wave: true }, at: standOn(spot, .8) },
    enter: function (T) {
      stagger(T, [lead], 100, 0);
      // the bubble grows out of slopie, then the words arrive in it
      T.at(420, function () { shown(card); T.anim(card, [{ opacity: 0, transform: 'translateY(-14px) scale(.94)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' }); });
      var q = card.querySelector('q');
      if (q && !hideState.first) typewrite(T, q, D.first.text, 18, 760);
    }
  };
});

/* ── 2. tokens ────────────────────────────────────────────────────────── */
slide('tokens', { scene: 'scene-sky', dur: 9000 }, function (s) {
  var tier = D.tokens.tier, tiers = D.tiers, hiddenTop = tiers.length - 1, unlock = tier === hiddenTop;
  var pre1 = lineNode(copy('tokens', 0), 'hl sm'), num = bigNum(D.tokens.short), post = lineNode(copy('tokens', 1), 'hl sm');
  var numWrap = add(el('div', 'num-wrap'), num);
  var tline = lineNode([[unlock ? (D.eggs ? D.eggs.bossLine : '') : D.tierLine, '']], 'line quip');
  var ladder = el('ul', 'ladder'), rows = [], lockRow = null, mine = null;
  for (var i = tiers.length - 1; i >= 0; i--) {
    var t = tiers[i], locked = t.hidden && i > tier, li = el('li', i === tier && !unlock ? 'me' : i > tier ? 'over' : '');
    if (i > tier) li.style.setProperty('--up', String(i - tier - 1));
    var nm = el('span', 'tn', locked || (t.hidden && unlock) ? '???' : t.name);
    add(li, nm, el('span', 'tm', (t.min ? t.minShort + '+' : '< ' + tiers[1].minShort).toLowerCase()));
    if (t.hidden) { var lk = el('span', 'lock'); lk.appendChild(icon('lock')); li.insertBefore(lk, li.firstChild); li.classList.add('hidden-tier'); lockRow = li; }
    ladder.appendChild(li); rows.push(li); if (i === tier) mine = li;
  }
  var cv = el('canvas', 'swarm');
  add(s, kicker('tokens'), pre1, numWrap, post, tline, ladder, cv);
  [pre1, post, tline].concat(rows).forEach(pre); num.style.opacity = '0';
  return {
    // stars in its eyes while the number swarms in
    buddy: { pose: { eyes: 'star', mouth: 'grin', fx: ['sparkles'] }, at: function (r, host) {
      // on your own step, in the gap the higher steps leave
      var b = layoutBox(mine, host), s2 = Math.min(r.width * .3, r.height * .17);
      // on the top step there is only the caption above: fit under it
      if (mine === rows[0]) s2 = Math.min(s2, (b.y - layoutBox(tline, host).y - tline.offsetHeight) * 1.02);
      return { x: b.x - r.width * .015, y: b.y - s2 * .93, s: s2 };
    } },
    enter: function (T) {
      stagger(T, [pre1], 80, 0);
      var sb = s.getBoundingClientRect(), nb = num.getBoundingClientRect(), cs = getComputedStyle(num);
      var font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      swarm(T, cv, sb, D.tokens.short, font, tok('--accent'), function () {
        num.style.opacity = '';
        T.anim(num, [{ opacity: 0 }, { opacity: 1 }], { dur: 420 });
        T.anim(num, [{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { dur: 520, delay: 80, fill: 'none' });
        stagger(T, [post], 120, 0);
        T.at(420, climb);
      }, nb.left - sb.left + nb.width / 2, nb.top - sb.top + nb.height / 2);
      /** The steps build up from the bottom; the last to land is yours, and slopie jumps on it. */
      function climb() {
        stagger(T, [tline], 0, 0);
        var order = rows.slice().reverse().filter(function (r) { return r !== mine; });
        order.forEach(function (r, i) { T.at(120 + i * 60, function () { shown(r); T.anim(r, [{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); }); });
        T.at(120 + order.length * 60 + 120, function () {
          shown(mine); T.anim(mine, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' });
          Buddy.react({ eyes: 'star', mouth: 'grin', fx: ['sparkles'] }, 1400, 'boing');
          var c = document.getElementById('card').getBoundingClientRect(), b = mine.getBoundingClientRect();
          FX.sparkle(b.left - c.left + b.width / 2, b.top - c.top + b.height / 2, 20, { ring: b.width * .4, speed: 2.6 });
        });
        if (unlock) T.at(2100, function () { singularity(T, s, lockRow, tline); });
      }
    }
  };
});

/** ≥ 50B tokens: the hidden rank. Dim, frost cracks from the padlock, it shatters, ??? scrambles into the name. */
function singularity(T, s, row, tline) {
  var card = document.getElementById('card'), cb = card.getBoundingClientRect(), lock = row.querySelector('.lock'), lb = lock.getBoundingClientRect();
  var cx = lb.left - cb.left + lb.width / 2, cy = lb.top - cb.top + lb.height / 2, dim = el('div', 'dim'), crack = sv('svg', { class: 'cracks', viewBox: '0 0 ' + cb.width + ' ' + cb.height });
  var r = rng(50);
  for (var i = 0; i < 9; i++) {
    var a = i / 9 * 6.2832 + r() * .4, x = cx, y = cy, d = 'M' + x.toFixed(1) + ' ' + y.toFixed(1), len = 60 + r() * 160;
    for (var k = 0; k < 6; k++) { a += (r() - .5) * .9; x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1); }
    sv('path', { d: d, pathLength: 1 }, crack);
  }
  card.appendChild(dim); card.appendChild(crack);
  T.onDispose(function () { dim.remove(); crack.remove(); });
  T.anim(dim, [{ opacity: 0 }, { opacity: 1 }], { dur: 600 });
  Music.duck(true); T.onDispose(function () { Music.duck(false); });
  Buddy.react({ eyes: 'wide', brows: 'worried', mouth: 'open', fx: ['sweat-drop'] }, 2800);
  Array.prototype.forEach.call(crack.children, function (p, i) { T.anim(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { dur: 700, delay: 400 + i * 70, easing: 'cubic-bezier(.5,0,.2,1)' }); });
  T.at(1400, function () {
    FX.sparkle(cx, cy, 34, { speed: 4.5, size: 4, cols: ['#ffe7a8', '#ffffff', '#f2c66d', '#ff9ec7'] });
    T.anim(lock, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.8)' }], { dur: 300 });
    T.anim(crack, [{ opacity: 1 }, { opacity: 0 }], { dur: 900, delay: 300 });
    row.classList.add('gold');
    scramble(T, row.querySelector('.tn'), D.eggs ? D.eggs.singularity : 'THE SINGULARITY', 1300);
    T.anim(s, [{ transform: 'scale(1)' }, { transform: 'scale(1.045)' }], { dur: 2600, easing: 'cubic-bezier(.3,0,.2,1)' });
  });
  T.at(2800, function () {
    Music.duck(false);
    Buddy.react({ eyes: 'happy', mouth: 'grin', fx: ['sparkles'], prop: 'crown' }, 4200, 'boing');
    T.anim(row, [{ transform: 'scale(1.08)' }, { transform: 'none' }], { feel: 'pop' });
    for (var j = 0; j < 6; j++) T.at(j * 160, function () { FX.sparkle(cb.width * (.15 + r() * .7), cb.height * (.15 + r() * .6), 22, { speed: 3.8, cols: ['#ffe7a8', '#ffffff', '#f2c66d', '#b9a8ff'] }); });
    tline.textContent = D.tierLine;
    T.anim(tline, [{ opacity: 0 }, { opacity: 1 }], { dur: 500 });
    T.anim(dim, [{ opacity: 1 }, { opacity: 0 }], { dur: 1200, delay: 600 });
  });
}
/** Random glyphs resolving left to right into the final text. */
function scramble(T, e, text, dur) {
  var G = '#%&@$*+=?/\\<>[]{}01', r = rng(9);
  T.tween(dur, function (k) {
    var n = Math.floor(k * text.length), out = text.slice(0, n);
    for (var i = n; i < text.length; i++) out += text[i] === ' ' ? ' ' : G[Math.floor(r() * G.length)];
    e.textContent = k >= 1 ? text : out;
  }, { ease: Ease.linear });
}

/* ── 3. the bill ──────────────────────────────────────────────────────── */
if (D.bill) slide('bill', { scene: 'scene-noon', dur: 8600 }, function (s) {
  var B = D.bill, sweat = B.usd >= 1000 ? 2 : B.usd >= 100 ? 1 : 0;
  var lead = lineNode(copy('bill', 0), 'hl'), plan = lineNode(copy('bill', 1), 'line quip');
  var receipt = el('div', 'receipt'), slot = el('div', 'slot'), roll = el('div', 'roll'), paper = el('div', 'paper');
  add(paper, el('div', 'r-head', 'slopie & co. · api prices'), el('div', 'r-rule'));
  var items = B.monthly.filter(function (m) { return m.usd > 0; }), lines = [];
  // Bound the receipt for multi-year histories while retaining the complete total.
  if (items.length > 12) {
    var old = items.slice(0, -11);
    items = [{month: '', usd: old.reduce(function (sum, item) { return sum + item.usd; }, 0)}].concat(items.slice(-11));
  }
  receipt.style.setProperty('--months', Math.max(1, items.length));
  var maxUsd = Math.max.apply(null, items.map(function (m) { return m.usd; }).concat([1]));
  items.forEach(function (m) {
    var li = el('div', 'r-line'); add(li, el('span', 'r-m', m.month ? mon(m.month) + (D.year === null ? ' ’' + m.month.slice(2, 4) : '') : 'earlier'), add(el('span', 'r-bar'), el('i')), el('span', 'r-v', usd(m.usd)));
    li.style.setProperty('--w', (m.usd / maxUsd * 100).toFixed(1) + '%');
    paper.appendChild(li); lines.push(li);
  });
  var tot = bigNum('$' + int(B.usd), 'total');
  add(paper, el('div', 'r-rule'), add(el('div', 'r-total'), el('span', 'r-m', 'total'), tot), el('div', 'r-tear'));
  add(roll, paper); add(receipt, slot, roll);
  var spot = perch();
  add(s, kicker('the bill'), lead, spot, receipt, plan);
  [lead, plan].forEach(pre); lines.forEach(pre); tot.style.opacity = '0';
  return {
    // holds the long receipt; the bigger the total, the more it sweats
    buddy: { pose: { prop: 'receipt', eyes: sweat > 1 ? 'wide' : 'open', brows: sweat ? 'worried' : 'raised', mouth: sweat ? 'worried' : 'smile', fx: sweat ? ['sweat-drop'] : ['blush'] },
      at: standOn(spot), enter: function () { Buddy.el.classList.toggle('drip', sweat > 1); } },
    enter: function (T) {
      stagger(T, [lead], 80, 0);
      // the paper unrolls from the slot; each month ticks in as it passes
      var step = 1300 / Math.max(1, lines.length);
      T.anim(paper, [{transform:'translateY(-100%)'}, {transform:'none'}],
        {delay:230, dur:1780, easing:'cubic-bezier(.36,0,.2,1)', fill:'backwards'});
      lines.forEach(function (li, i) { T.at(340 + i * step, function () { shown(li); T.anim(li, [{ opacity: 0 }, { opacity: 1 }], { dur: 200 }); T.anim(li.children[1].firstChild, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { dur: 700, easing: 'cubic-bezier(.22,1,.36,1)' }); }); });
      T.at(2000, function () {
        tot.style.opacity = '';
        T.anim(tot, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' });
        countUp(T, tot, B.usd, function (v) { return '$' + int(v); }, 900, 0);
        T.at(900, function () {
          Buddy.react({ prop: 'receipt', eyes: 'wide', brows: 'worried', mouth: 'open', fx: sweat ? ['sweat-drop'] : [] }, 1600, 'boing');
        });
        stagger(T, [plan], 1100, 0);
      });
    },
    leave: function () { Buddy.el.classList.remove('drip'); }
  };
});

/* ── 4. showed up ─────────────────────────────────────────────────────── */
slide('days', { scene: 'scene-snowfield', dur: 8200 }, function (s) {
  var head = lineNode(copy('days', 0), 'hl'), quip = lineNode(copy('days', 1), 'line quip'), note = copy('days', 2) ? lineNode(copy('days', 2), 'minor') : null;
  var box = el('div', 'snowcal'), cv = el('canvas');
  box.appendChild(cv);
  var panel = el('div', 'calendar-panel panel'), spot = perch();
  var key = add(el('div', 'scale-key'), el('span', '', 'daily prompts'), el('span', '', 'less'));
  for (var i = 1; i <= 5; i++) key.appendChild(el('i'));
  key.appendChild(el('span', '', 'more'));
  cv.setAttribute('role','img'); cv.setAttribute('aria-label', D.calendar.activeDays + ' active days, longest streak ' + D.calendar.streak + ' days');
  add(s, kicker('activity'), head, spot, add(panel, box, key), quip, note);
  [head, quip, note].forEach(pre);
  return {
    buddy: { pose: { prop: 'winter', mouth: 'smile' }, at: standOn(spot) },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      drawSquiggles(T, head, 600);
      snowCalendar(T, cv, box, function () { stagger(T, [quip, note], 0, 160); });
    }
  };
});
/** Day pixels settle into their weekday columns month by month. The longest streak glows briefly. */
function snowCalendar(T, cv, box, done) {
  var counts = D.calendar.counts, start = Date.parse(D.calendar.start + 'T00:00:00Z');
  var nz = counts.filter(function (c) { return c > 0; }).sort(function (a, b) { return a - b; });
  function q(p) { return nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1; }
  var CUT = [q(.25), q(.5), q(.75), q(.92)];
  function level(c) { if (!c) return 0; var l = 1; for (var i = 0; i < CUT.length; i++) if (c > CUT[i]) l = i + 2; return Math.min(5, l); }
  // the longest streak, by index
  var bs = 0, be = -1, rs = 0;
  counts.forEach(function (c, i) { if (c > 0) { if (i === 0 || !counts[i - 1]) rs = i; if (i - rs > be - bs) { bs = rs; be = i; } } });
  var rows = [], cells = [];
  counts.forEach(function (c, i) {
    var d = new Date(start + i * 86400000), ym = d.toISOString().slice(0, 7);
    if (!rows.length || rows[rows.length - 1] !== ym) rows.push(ym);
    cells.push({ row: rows.length - 1, col: d.getUTCDate() - 1, l: level(c), streak: i >= bs && i <= be && be - bs >= 2 });
  });
  // Monthly blocks use real weekday columns, even across the December boundary.
  var W = box.clientWidth, H = box.clientHeight, n = rows.length;
  var cols = n > 12 || W > H * 1.25 ? 4 : Math.max(1, Math.min(n, 3));
  var band = H / Math.max(1, Math.ceil(n / cols)), section = W / Math.max(1, cols);
  var lab = Math.min(band * .26, 23), pitch = Math.min((section - 7) / 7, (band - lab - 2) / 6);
  var months = rows.map(function (ym, i) {
    return { x: section * (i % cols + .5), y: Math.floor(i / cols) * band,
      start: new Date(ym + '-01T00:00:00Z').getUTCDay(), label: mon(ym) };
  });
  var g = fitCanvas(cv, W, H), r = rng(253), ink = tok('--muted'), acc = tok('--accent'), dark = isDark();
  var lv = dark ? ['rgba(214,226,255,.13)', '#41539f', '#5f77d8', '#88a0ff', '#b7c5ff', '#f0f3ff'] : ['rgba(38,58,118,.08)', '#c3d1fb', '#9db1f7', '#7389ec', '#4f62d8', '#2f3fae'];
  Array.prototype.forEach.call(box.parentNode.querySelectorAll('.scale-key i'), function (dot, i) { dot.style.background = lv[i+1]; });
  cells.forEach(function (c, i) {
    var month = months[c.row], pos = c.col + month.start;
    c.tx = month.x + (pos % 7 - 3) * pitch;
    c.ty = month.y + lab + (Math.floor(pos / 7) + .5) * pitch;
    c.x = c.tx + (r() - .5) * 40; c.y = -10 - r() * 80; c.vy = 0; c.t0 = c.row * 150 + r() * 500; c.ph = r() * 6.28; c.land = 0;
  });
  var finished = false, glowAt = 0, total = (n - 1) * 150 + 500 + 900;
  if (reduced || compactMotion) cells.forEach(function (c) { c.x = c.tx; c.y = c.ty; c.land = 1; });
  T.every(function (now, dt, el) {
    g.clearRect(0, 0, W, H);
    g.font = '550 ' + Math.min(16, Math.max(11, lab - 4)) + 'px "Geist", sans-serif';
    g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'center';
    months.forEach(function (m) { g.fillText(m.label, m.x, m.y + lab * .46); });
    var rad = pitch * .395, all = true;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (!reduced && !compactMotion && !c.land) {
        if (el < c.t0) { all = false; continue; }
        c.vy += .0022 * dt; c.y += c.vy * dt; c.x = c.tx + Math.sin((el - c.t0) / 180 + c.ph) * 6 * Math.max(0, 1 - c.y / c.ty) * ((c.tx - c.x) * 0 + 1);
        if (c.y >= c.ty) { c.y = c.ty; c.x = c.tx; c.land = el; }
        else all = false;
      }
      var squash = c.land && !compactMotion && !reduced ? Math.max(0, 1 - (el - c.land) / 220) : 0;
      g.fillStyle = lv[c.l];
      g.beginPath();
      if (g.roundRect) g.roundRect(c.x - rad, c.y - rad, rad * 2, rad * (2 - squash * .4), rad * .4);
      else g.rect(c.x - rad, c.y - rad, rad * 2, rad * 2);
      g.fill();
    }
    if (all && !finished) { finished = true; glowAt = el; if (done) done(); }
    if (finished && be - bs >= 2 && !compactMotion) {
      var k = reduced ? 1.6 : (el - glowAt) / 1000, pulse = .55 + .45 * Math.sin(k * 2.4);
      g.save(); g.shadowColor = acc; g.shadowBlur = 10 * pulse; g.fillStyle = acc; g.globalAlpha = Math.min(1, k * 2) * (.6 + .4 * pulse);
      cells.forEach(function (c) { if (c.streak) { g.beginPath(); g.arc(c.tx, c.ty, rad * 1.05, 0, 6.2832); g.fill(); } });
      g.restore();
    }
    return !finished || (!compactMotion && !reduced && be - bs >= 2 && el - glowAt < 1200);
  });
  void total;
}

/* ── 5. the clock ─────────────────────────────────────────────────────── */
if (D.clock) slide('clock', D.clock.persona === 'night owl' ? { scene: 'scene-night', mood: 'night' } : { scene: D.clock.persona === 'early bird' ? 'scene-dawn' : 'scene-noon' }, function (s) {
  var K = D.clock, owl = K.persona === 'night owl', bird = K.persona === 'early bird';
  var head = lineNode(copy('clock', 0), 'hl'), quip = lineNode(copy('clock', 1), 'line quip');
  var box = el('div', 'dial'), size = 300, c = size / 2, r0 = 64, rMax = 130;
  var svg = sv('svg', { viewBox: '0 0 ' + size + ' ' + size, role: 'img', 'aria-label': '24-hour clock of when you prompt' }, box);
  var max = Math.max.apply(null, K.hours.concat([1])), bars = [];
  K.hours.forEach(function (v, h) {
    var a = (h / 24) * Math.PI * 2 - Math.PI / 2, len = 4 + Math.pow(v / max, .7) * (rMax - r0 - 4);
    var l = sv('line', { x1: c + Math.cos(a) * r0, y1: c + Math.sin(a) * r0, x2: c + Math.cos(a) * (r0 + len), y2: c + Math.sin(a) * (r0 + len), pathLength: 1, class: h === K.peakHour ? 'pk' : '' }, svg);
    bars.push(l);
  });
  [[0, '12am'], [6, '6am'], [12, '12pm'], [18, '6pm']].forEach(function (p) {
    var a = (p[0] / 24) * Math.PI * 2 - Math.PI / 2, t = sv('text', { x: c + Math.cos(a) * (rMax + 8), y: c + Math.sin(a) * (rMax + 12) + 4.5, 'text-anchor': 'middle' }, svg); t.textContent = p[1];
  });
  var stars = [];
  if (owl) { var r = rng(5); for (var i = 0; i < 14; i++) { var st = sv('circle', { cx: (r() * size).toFixed(1), cy: (r() * size * .9).toFixed(1), r: (.6 + r() * 1.2).toFixed(2), class: 'star' }, svg); st.style.animationDelay = (r() * 3).toFixed(2) + 's'; stars.push(st); } }
  var peak = K.peakHour === null ? null : el('div', 'peak-hour', 'peak hour: ' + hr(K.peakHour));
  add(s, kicker('the clock'), head, box, peak, quip);
  [head, quip, peak].forEach(pre);
  bars.forEach(function (b) { b.style.strokeDashoffset = reduced ? '0' : '1'; });
  return {
    // night owl: nightcap, moon and heavy lids; early bird: a coffee mug; otherwise its little laptop
    buddy: { pose: owl ? { prop: 'nightcap', eyes: 'sleepy', mouth: 'none', fx: ['zzz'] } : bird ? { prop: 'mug', eyes: 'happy', mouth: 'smile' } : { prop: 'laptop', mouth: 'smile' },
      at: onEl(box, .5, .627, function () { return .395 * Math.min(box.offsetHeight, box.offsetWidth); }) },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      bars.forEach(function (b, h) { T.anim(b, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { feel: 'settle', delay: 450 + h * 55 }); });
      T.at(450 + 24 * 55 + 200, function () { box.classList.add('lit'); });
      stagger(T, [peak, quip], 1700, 120);
    }
  };
});
