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
  x: ['M4 4h4.5L20 20h-4.5Z','M20 4l-6.6 7M4 20l6.6-7'],
  linkedin: ['M4.5 9v10M4.5 4.8v.4M10 9v10M10 13a4.75 4.75 0 0 1 9.5.25V19'],
  send: ['M3.5 11.5l17-7.5-6.5 16.5-3-6.5z', 'M11 14l9.5-10'], share: ['M12 14.5V3.5m0 0L8 7.5m4-4 4 4', 'M5 11v7.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V11'],
  clip: ['M9 3.5h6v3H9z', 'M15 5h3v15.5H6V5h3', 'M9.5 12.5l2 2 3.5-4']
};
function icon(name) {
  var s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  ICONS[name].forEach(function (d) { sv('path', { d: d }, s); });
  return s;
}
function setIcon(btn, name) { btn.textContent = ''; btn.appendChild(icon(name)); }

/** The big dot-matrix number. `--len` lets the CSS shrink a long one to fit; nothing clips. */
function bigNum(text, cls) { var n = el('div', 'num' + (cls ? ' ' + cls : ''), text); n.style.setProperty('--len', String(Math.max(2, text.length))); return n; }
/** Doto "dots fade in": the weight axis grows the dots while the value counts up. */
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
  var card = el('div', 'note'), qe = el('q', '', text), meta = el('div', 'meta'), eye = el('button', 'eye');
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
  return add(el('div', 'note empty'), el('span', '', prompt.when), el('br'), el('span', '', '(nothing i could quote)'));
}
function stagger(T, nodes, start, step) { nodes.forEach(function (n, i) { if (n) { pre(n); T.at(start + i * step, function () { shown(n); T.anim(n, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); }); } }); }
function drawSquiggles(T, root0, delay) {
  Array.prototype.forEach.call(root0.querySelectorAll('.squig path'), function (p, i) {
    T.anim(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { dur: 700, delay: delay + i * 200, easing: 'cubic-bezier(.6,0,.2,1)' });
  });
}

/* ── 0. hello ─────────────────────────────────────────────────────────── */
slide('hello', { scene: 'scene-dawn', hold: true, noBar: true }, function (s) {
  var stageBox = el('div', 'hello-stage'), hero = Hero();
  add(stageBox, hero.el);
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
  var l1 = lineNode(watching, 'line'), l2 = lineNode(copy('hello', 2), 'line ask');
  var go_ = el('button', 'pill go'); add(go_, el('span', '', D.eggs ? D.eggs.go : "let's go"));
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
  var text = add(el('div', 'hello-text'), greet, l1, l2, go_, note, sources, appDetails);
  function openingStat(count, label) {
    return add(el('div'), el('strong','',int(count)), el('span','',count === 1 ? label : label + 's'));
  }
  var summary = add(el('div','opening-stats'), openingStat(D.totals.prompts, 'prompt'), openingStat(D.totals.sessions, 'session'));
  go_.appendChild(el('span', 'go-arrow', '→'));
  text.insertBefore(summary, go_);
  add(s, stageBox, text);
  [hero.el, greet, l1, l2, summary, go_, note].forEach(pre);
  return {
    hero: hero,
    // waves from on top of the 0, in a party hat
    buddy: { pose: { prop: 'party-hat', eyes: 'happy', mouth: 'grin', wave: true }, at: onEl(hero.el, .4, .27, sz(.25, 84, 124)), delay: 900 },
    enter: function (T) {
      Specks.snow(.55);
      shown(hero.el);
      T.anim(hero.el, [{ opacity: 0, transform: 'translateY(46px) scale(.9)' }, { opacity: 1, transform: 'none' }], { feel: 'bounce', delay: 150 });
      stagger(T, [greet, l1, l2, summary], 440, 145);
      T.at(1250, function () { shown(go_); T.anim(go_, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' }); go_.classList.add('breathe'); });
      if (note) stagger(T, [note], 1450, 0);
      // parallax on three layers: scene, numerals, mascot (cursor or device tilt), spring-smoothed
      var sx = new Spring(0, 60, 1), sy = new Spring(0, 60, 1), card = document.getElementById('card');
      T.on(card, 'pointermove', function (e) { var r = card.getBoundingClientRect(); sx.t = (e.clientX - r.left) / r.width - .5; sy.t = (e.clientY - r.top) / r.height - .5; });
      T.on(window, 'deviceorientation', function (e) { if (e.gamma !== null) { sx.t = clamp(e.gamma / 40, -.5, .5); sy.t = clamp((e.beta - 40) / 40, -.5, .5); } });
      if (!reduced) T.every(function (now, dt) {
        if (sx.settled() && sy.settled() && sx.x === sx.t && sy.x === sy.t) return; // still: no style writes, no commits
        var x = sx.step(dt), y = sy.step(dt);
        if (sx.settled() && sy.settled()) { x = sx.x = sx.t; y = sy.x = sy.t; sx.v = sy.v = 0; }
        sceneBox.style.transform = 'translate(' + (-x * 10).toFixed(2) + 'px,' + (-y * 6).toFixed(2) + 'px) scale(1.02)';
        stageBox.style.transform = 'translate(' + (x * 14).toFixed(2) + 'px,' + (y * 9).toFixed(2) + 'px)';
        Buddy.el.style.translate = (x * 14).toFixed(2) + 'px ' + (y * 9).toFixed(2) + 'px';
      });
      // easter egg: frost fireworks on Dec 31 and Jan 1
      var m = now.getMonth(), d = now.getDate();
      if ((m === 11 && d === 31) || (m === 0 && d === 1)) T.at(1800, function () { FX.fireworks(T); });
    },
    leave: function () { sceneBox.style.transform = ''; Buddy.el.style.translate = ''; Specks.snow(0); }
  };
});

/* ── 1. first words ───────────────────────────────────────────────────── */
if (D.first) slide('first', { scene: 'scene-dawn', dur: 8200 }, function (s) {
  var lead = lineNode(copy('first', 0), 'hl'), label = lineNode(copy('first', 1), 'kick soft');
  var card = promptCard(D.first, 'first'), stamp = el('div', 'stamp date', day(D.first.day) + ' · ' + YEAR);
  card.classList.add('paper');
  add(card, stamp);
  var mail = el('div','mail-spot');
  add(s, kicker('first words'), lead, mail, label, card);
  [lead, label, card, stamp].forEach(pre);
  return {
    buddy: { pose: { prop: 'quill', brows: 'raised', mouth: 'smile' }, at: onEl(mail, .5, .82, function () { return mail.offsetHeight; }) },
    enter: function (T) {
      stagger(T, [lead], 100, 0);
      stagger(T, [label], 500, 0);
      T.at(650, function () { shown(card); T.anim(card, [{ opacity: 0, transform: 'translateY(60px) rotate(-1.5deg)' }, { opacity: 1, transform: 'rotate(-1deg)' }], { feel: 'settle', dur: 900 }); });
      var q = card.querySelector('q');
      if (q && !hideState.first) typewrite(T, q, D.first.text, 18, 1100, function () { slam(); });
      else T.at(1300, slam);
      function slam() { shown(stamp); T.anim(stamp, [{ opacity: 0, transform: 'scale(1.6) rotate(-14deg)' }, { opacity: 1, transform: 'rotate(-6deg)' }], { feel: 'pop' }); }
    }
  };
});

/* ── 2. tokens ────────────────────────────────────────────────────────── */
slide('tokens', { scene: 'scene-sky', dur: 9000 }, function (s) {
  var tier = D.tokens.tier, tiers = D.tiers, hiddenTop = tiers.length - 1, unlock = tier === hiddenTop;
  var pre1 = lineNode(copy('tokens', 0), 'hl sm'), num = bigNum(D.tokens.short), post = lineNode(copy('tokens', 1), 'hl sm');
  var stamp = el('div', 'stamp tier', (unlock ? tiers[hiddenTop - 1] : tiers[tier]).name);
  var numWrap = add(el('div', 'num-wrap'), num);
  var tline = lineNode([[unlock ? (D.eggs ? D.eggs.bossLine : '') : D.tierLine, '']], 'line quip');
  var ladder = el('ul', 'ladder'), rows = [], lockRow = null;
  for (var i = tiers.length - 1; i >= 0; i--) {
    var t = tiers[i], locked = t.hidden && i > tier, li = el('li', i === tier && !unlock ? 'me' : '');
    var nm = el('span', 'tn', locked || (t.hidden && unlock) ? '???' : t.name);
    add(li, nm, el('span', 'tm', (t.min ? t.minShort + '+' : '< ' + tiers[1].minShort).toLowerCase()));
    if (t.hidden) { var lk = el('span', 'lock'); lk.appendChild(icon('lock')); li.insertBefore(lk, li.firstChild); li.classList.add('hidden-tier'); lockRow = li; }
    ladder.appendChild(li); rows.push(li);
  }
  var cv = el('canvas', 'swarm');
  add(s, kicker('tokens'), pre1, numWrap, post, stamp, tline, ladder, cv);
  [pre1, post, tline, stamp].forEach(pre); num.style.opacity = '0';
  return {
    // stars in its eyes while the number swarms in
    buddy: { pose: { eyes: 'star', mouth: 'grin', fx: ['sparkles'] }, at: corner('br', sz(.18, 54, 76), -.03, 0), delay: 300 },
    enter: function (T) {
      stagger(T, [pre1], 80, 0);
      var sb = s.getBoundingClientRect(), nb = num.getBoundingClientRect(), cs = getComputedStyle(num);
      var font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      swarm(T, cv, sb, D.tokens.short, font, tok('--accent'), function () {
        num.style.opacity = '';
        T.anim(num, [{ opacity: 0 }, { opacity: 1 }], { dur: 420 });
        T.anim(num, [{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { dur: 520, delay: 80, fill: 'none' });
        stagger(T, [post], 120, 0);
        T.at(420, slamStamp);
      }, nb.left - sb.left + nb.width / 2, nb.top - sb.top + nb.height / 2);
      rows.forEach(pre);
      function slamStamp() {
        Buddy.react({ eyes: 'wide', mouth: 'open', fx: ['sparkles'] }, 900, 'boing');
        shown(stamp);
        T.anim(stamp, [{ opacity: 0, transform: 'scale(1.4) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1) rotate(-3deg)' }], { feel: 'pop', dur: 420 });
        T.at(130, function () {
          shake(T, document.getElementById('card'), 4);
          var b = stamp.getBoundingClientRect(), c = document.getElementById('card').getBoundingClientRect();
          FX.sparkle(b.left - c.left + b.width / 2, b.top - c.top + b.height / 2, 20, { ring: b.width * .4, speed: 2.6 });
        });
        stagger(T, [tline], 380, 0);
        rows.forEach(function (r, i) { T.at(560 + i * 90, function () { shown(r); T.anim(r, [{ opacity: 0, transform: 'translateX(48px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' }); }); });
        if (unlock) T.at(560 + rows.length * 90 + 900, function () { singularity(T, s, lockRow, stamp, tline); });
      }
    }
  };
});

/** ≥ 50B tokens: the hidden rank. Dim, frost cracks from the padlock, it shatters, ??? scrambles into the name. */
function singularity(T, s, row, stamp, tline) {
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
    stamp.textContent = D.tiers[D.tiers.length - 1].name; stamp.classList.add('gold');
    Music.duck(false);
    Buddy.react({ eyes: 'happy', mouth: 'grin', fx: ['sparkles'], prop: 'crown' }, 4200, 'boing');
    T.anim(stamp, [{ transform: 'scale(1.5) rotate(-10deg)' }, { transform: 'scale(1) rotate(-3deg)' }], { feel: 'pop' });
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
  var lead = lineNode(copy('bill', 0), 'hl sm'), plan = lineNode(copy('bill', 1), 'line quip');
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
    var li = el('div', 'r-line'); add(li, el('span', 'r-m', m.month ? mon(m.month) + (D.year === null ? ' ’' + m.month.slice(2, 4) : '') : 'earlier'), el('span', 'r-dots'), el('span', 'r-v', usd(m.usd)));
    li.style.setProperty('--w', (m.usd / maxUsd * 100).toFixed(1) + '%');
    paper.appendChild(li); lines.push(li);
  });
  var tot = bigNum('$' + int(B.usd), 'total');
  add(paper, el('div', 'r-rule'), add(el('div', 'r-total'), el('span', 'r-m', 'total'), tot), el('div', 'r-tear'));
  add(roll, paper); add(receipt, slot, roll);
  add(s, kicker('the bill'), lead, receipt, plan);
  [lead, plan].forEach(pre); lines.forEach(pre); tot.style.opacity = '0';
  return {
    // holds the long receipt; the bigger the total, the more it sweats
    buddy: { pose: { prop: 'receipt', eyes: sweat > 1 ? 'wide' : 'open', brows: sweat ? 'worried' : 'raised', mouth: sweat ? 'worried' : 'smile', fx: sweat ? ['sweat-drop'] : ['blush'] },
      at: function (r) { var z = clamp(r.width * .22, 78, 104); return { x: r.width * .94 - z, y: 70, s: z }; }, enter: function () { Buddy.el.classList.toggle('drip', sweat > 1); } },
    enter: function (T) {
      stagger(T, [lead], 80, 0);
      // the paper unrolls from the slot; each month ticks in as it passes
      var ph = paper.offsetHeight, step = 1700 / Math.max(1, lines.length);
      T.tween(2200, function (k) { paper.style.transform = 'translateY(' + (-(1 - k) * ph).toFixed(1) + 'px)'; }, { delay: 500, ease: Ease.inOutSine });
      lines.forEach(function (li, i) { T.at(700 + i * step, function () { shown(li); T.anim(li, [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { dur: 260 }); }); });
      T.at(2800, function () {
        tot.style.opacity = '';
        T.anim(tot, [{ opacity: 0, transform: 'scale(1.5)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' });
        countUp(T, tot, B.usd, function (v) { return '$' + int(v); }, 900, 0);
        T.at(900, function () {
          tot.classList.add('kaching');
          var b = tot.getBoundingClientRect(), c = document.getElementById('card').getBoundingClientRect();
          FX.sparkle(b.right - c.left - 8, b.top - c.top + 6, 12, { speed: 2.2, size: 5, cols: ['#f2c66d', '#ffffff', '#ffd2b0'] });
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
  var panel = el('div', 'calendar-panel');
  var key = add(el('div', 'scale-key'), el('span', '', 'daily prompts'), el('span', '', 'less'));
  for (var i = 1; i <= 5; i++) key.appendChild(el('i'));
  key.appendChild(el('span', '', 'more'));
  cv.setAttribute('role','img'); cv.setAttribute('aria-label', D.calendar.activeDays + ' active days, longest streak ' + D.calendar.streak + ' days');
  add(s, kicker('activity'), head, add(panel, box, key), quip, note);
  [head, quip, note].forEach(pre);
  return {
    buddy: { pose: { prop: 'winter', mouth: 'smile' }, at: corner('br', sz(.24, 84, 116), -.04, -.04), delay: 400 },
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
  var lab = Math.min(band * .26, 20), pitch = Math.min((section - 7) / 7, (band - lab - 2) / 6);
  var months = rows.map(function (ym, i) {
    return { x: section * (i % cols + .5), y: Math.floor(i / cols) * band,
      start: new Date(ym + '-01T00:00:00Z').getUTCDay(), label: mon(ym).toUpperCase() };
  });
  var g = fitCanvas(cv, W, H), r = rng(253), ink = tok('--muted'), acc = tok('--accent'), dark = isDark();
  var lv = dark ? ['rgba(238,240,255,.16)', '#5b6bff', '#7f8cff', '#a59dff', '#d2b8ff', '#ffc2e0'] : ['rgba(26,29,43,.09)', '#c9d4ff', '#a9b6ff', '#8592ff', '#6372f5', '#4c5bf0'];
  Array.prototype.forEach.call(box.parentNode.querySelectorAll('.scale-key i'), function (dot, i) { dot.style.background = lv[i+1]; });
  cells.forEach(function (c, i) {
    var month = months[c.row], pos = c.col + month.start;
    c.tx = month.x + (pos % 7 - 3) * pitch;
    c.ty = month.y + lab + (Math.floor(pos / 7) + .5) * pitch;
    c.x = c.tx + (r() - .5) * 40; c.y = -10 - r() * 80; c.vy = 0; c.t0 = c.row * 150 + r() * 500; c.ph = r() * 6.28; c.land = 0;
  });
  var finished = false, glowAt = 0, total = (n - 1) * 150 + 500 + 900;
  if (reduced) cells.forEach(function (c) { c.x = c.tx; c.y = c.ty; c.land = 1; });
  T.every(function (now, dt, el) {
    g.clearRect(0, 0, W, H);
    g.font = '400 ' + Math.min(13, Math.max(10, lab - 5)) + 'px "Departure Mono", monospace';
    g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'center';
    months.forEach(function (m) { g.fillText(m.label, m.x, m.y + lab * .46); });
    var rad = pitch * .395, all = true;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (!reduced && !c.land) {
        if (el < c.t0) { all = false; continue; }
        c.vy += .0022 * dt; c.y += c.vy * dt; c.x = c.tx + Math.sin((el - c.t0) / 180 + c.ph) * 6 * Math.max(0, 1 - c.y / c.ty) * ((c.tx - c.x) * 0 + 1);
        if (c.y >= c.ty) { c.y = c.ty; c.x = c.tx; c.land = el; }
        else all = false;
      }
      var squash = c.land && !reduced ? Math.max(0, 1 - (el - c.land) / 220) : 0;
      g.fillStyle = lv[c.l];
      g.beginPath();
      if (g.roundRect) g.roundRect(c.x - rad, c.y - rad, rad * 2, rad * (2 - squash * .4), rad * .4);
      else g.rect(c.x - rad, c.y - rad, rad * 2, rad * 2);
      g.fill();
    }
    if (all && !finished) { finished = true; glowAt = el; if (done) done(); }
    if (finished && be - bs >= 2) {
      var k = reduced ? 1.6 : (el - glowAt) / 1000, pulse = .55 + .45 * Math.sin(k * 2.4);
      g.save(); g.shadowColor = acc; g.shadowBlur = 10 * pulse; g.fillStyle = acc; g.globalAlpha = Math.min(1, k * 2) * (.6 + .4 * pulse);
      cells.forEach(function (c) { if (c.streak) { g.beginPath(); g.arc(c.tx, c.ty, rad * 1.05, 0, 6.2832); g.fill(); } });
      g.restore();
    }
    return !finished || (!reduced && be - bs >= 2 && el - glowAt < 1600);
  });
  void total;
}

/* ── 5. the clock ─────────────────────────────────────────────────────── */
if (D.clock) slide('clock', D.clock.persona === 'night owl' ? { scene: 'scene-night', mood: 'night' } : { scene: D.clock.persona === 'early bird' ? 'scene-dawn' : 'scene-noon' }, function (s) {
  var K = D.clock, owl = K.persona === 'night owl', bird = K.persona === 'early bird';
  var head = lineNode(copy('clock', 0), 'hl'), quip = lineNode(copy('clock', 1), 'line quip');
  var box = el('div', 'dial'), size = 300, c = size / 2, r0 = 66, rMax = 132;
  var svg = sv('svg', { viewBox: '0 0 ' + size + ' ' + size, role: 'img', 'aria-label': '24-hour clock of when you prompt' }, box);
  var defs = sv('defs', {}, svg), rg = sv('radialGradient', { id: 'orb' }, defs);
  sv('stop', { offset: '0%', 'stop-color': owl ? '#fff6ff' : '#fff8ec' }, rg); sv('stop', { offset: '55%', 'stop-color': owl ? '#d8ccff' : bird ? '#ffd2b0' : '#ffe9b0' }, rg); sv('stop', { offset: '100%', 'stop-color': owl ? '#d8ccff' : '#ffd2b0', 'stop-opacity': '0' }, rg);
  var orb = sv('circle', { cx: c, cy: c, r: r0 - 16, fill: 'url(#orb)', class: 'orb' }, svg);
  if (owl) sv('circle', { cx: c + 14, cy: c - 10, r: r0 - 30, class: 'bite' }, svg);
  var max = Math.max.apply(null, K.hours.concat([1])), bars = [];
  K.hours.forEach(function (v, h) {
    var a = (h / 24) * Math.PI * 2 - Math.PI / 2, len = 4 + Math.pow(v / max, .7) * (rMax - r0 - 4);
    var l = sv('line', { x1: c + Math.cos(a) * r0, y1: c + Math.sin(a) * r0, x2: c + Math.cos(a) * (r0 + len), y2: c + Math.sin(a) * (r0 + len), pathLength: 1, class: h === K.peakHour ? 'pk' : '' }, svg);
    bars.push(l);
  });
  [[0, '12am'], [6, '6am'], [12, '12pm'], [18, '6pm']].forEach(function (p) {
    var a = (p[0] / 24) * Math.PI * 2 - Math.PI / 2, t = sv('text', { x: c + Math.cos(a) * (rMax + 14), y: c + Math.sin(a) * (rMax + 14) + 3.5, 'text-anchor': 'middle' }, svg); t.textContent = p[1];
  });
  var stars = [];
  if (owl) { var r = rng(5); for (var i = 0; i < 14; i++) { var st = sv('circle', { cx: (r() * size).toFixed(1), cy: (r() * size * .9).toFixed(1), r: (.6 + r() * 1.2).toFixed(2), class: 'star' }, svg); st.style.animationDelay = (r() * 3).toFixed(2) + 's'; stars.push(st); } }
  var peak = K.peakHour === null ? null : el('div','peak-hour', 'peak · ' + hr(K.peakHour));
  add(s, kicker('the clock'), head, box, peak, quip);
  [head, quip].forEach(pre);
  bars.forEach(function (b) { b.style.strokeDashoffset = reduced ? '0' : '1'; });
  orb.style.opacity = reduced ? '' : '0';
  return {
    // night owl: nightcap, moon and heavy lids; early bird: a coffee mug; otherwise its little laptop
    buddy: { pose: owl ? { prop: 'nightcap', eyes: 'sleepy', mouth: 'none', fx: ['zzz'] } : bird ? { prop: 'mug', eyes: 'happy', mouth: 'smile' } : { prop: 'laptop', mouth: 'smile' },
      at: corner('br', sz(.24, 84, 116), -.04, -.03), delay: 900 },
    enter: function (T) {
      stagger(T, [head], 80, 0);
      T.anim(orb, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { feel: 'soft', delay: 250 });
      orb.style.opacity = '';
      bars.forEach(function (b, h) { T.anim(b, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { feel: 'settle', delay: 450 + h * 55 }); });
      T.at(450 + 24 * 55 + 200, function () { box.classList.add('lit'); });
      stagger(T, [quip], 1900, 0);
    }
  };
});
