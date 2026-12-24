// player: progress, auto-advance, hold-to-pause, keys, theme, sound, and the easter eggs.
var stage = document.getElementById('stage'), bars = document.getElementById('bars'), card = document.getElementById('card');
var cur = -1, elapsed = 0, dur = 7000, paused = false, held = false, curNode = null, hold = false, soundOn = store('slopie.muted') !== '1', ac = null;
var scope = null, curRes = null, outgoing = null;
S.forEach(function () { var i = el('i'); i.appendChild(el('b')); bars.appendChild(i); });

var cardOnscreen = true, progress = null, advanceTimer = 0, advanceStarted = 0;
function cardVisible() { return !document.hidden && cardOnscreen && !document.body.classList.contains('sharing'); }
function syncProgress() {
  var active = cardVisible() && !paused && !held && !hold && cur >= 0 && cur < S.length - 1;
  if (active) {
    if (reduced && !advanceTimer) {
      advanceStarted = performance.now();
      advanceTimer = setTimeout(function () { advanceTimer = 0; if (cardVisible()) go(cur + 1); }, Math.max(0, dur - elapsed));
    } else if (!reduced && !progress) progress = Loop.add(tick);
  } else stopProgress();
}
function stopProgress() {
  if (progress) { Loop.remove(progress); progress = null; }
  if (advanceTimer) {
    clearTimeout(advanceTimer); advanceTimer = 0;
    elapsed += performance.now() - advanceStarted;
  }
}
function visibilityChanged() {
  Loop.refresh();
  document.body.classList.toggle('still', document.hidden);
  card.classList.toggle('still', !cardVisible()); // the companion's CSS breathing rests with everything else
  syncProgress();
  if (!document.hidden && previewPending) drawPreview();
}
document.addEventListener('visibilitychange', visibilityChanged);
if (window.IntersectionObserver) new IntersectionObserver(function (entries) {
  cardOnscreen = entries[0].isIntersecting;
  visibilityChanged();
}).observe(card);

function tick(now, dt) {
  elapsed += dt;
  bars.children[cur].firstChild.style.transform = 'scaleX(' + Math.min(1, elapsed / dur) + ')';
  if (elapsed >= dur) go(cur + 1);
}
function chime(f) {
  if (!soundOn || document.hidden || (!f && Music.on())) return;
  if (!ac && (cur === 0 || window.navigator?.userActivation?.isActive === false)) return; // once the music plays, it is the sound
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    var o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f || 520 + (cur % 5) * 70;
    g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(.05, ac.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .3);
    if (ac.state !== 'running') {
      if (ac.state === 'suspended' && window.navigator?.userActivation?.isActive) ac.resume().catch(function () {});
      else { o.disconnect(); g.disconnect(); return; }
    }
    o.connect(g); g.connect(ac.destination);
    o.onended = function () { o.disconnect(); g.disconnect(); };
    o.start(); o.stop(ac.currentTime + .32);
  } catch (e) { /* no audio */ }
}
function go(n) {
  if (n < 0) n = 0;
  if (n >= S.length) { if (cur === S.length - 1) return; n = S.length - 1; }
  stopProgress();
  if (n === cur) { elapsed = 0; syncProgress(); return; }
  if (scope) scope.dispose();
  if (curRes && curRes.leave) curRes.leave();
  FX.clear();
  var direction = cur < n ? 1 : -1;
  var s = S[n], old = curNode, node = el('section', 'slide s-' + s.id + (s.cfg.cls ? ' ' + s.cfg.cls : ''));
  node.setAttribute('aria-live', 'polite');
  // Keep just the outgoing and incoming pages, even on a fast run of taps.
  if (outgoing) { outgoing.remove(); outgoing = null; }
  if (old) {
    outgoing = old;
    old.setAttribute('inert','');
    old.style.setProperty('--depart', -direction * 26 + 'px');
    old.classList.add('out');
    if (reduced) old.remove();
    else setTimeout(function () {
      old.remove();
      if (old === outgoing) outgoing = null;
    }, 250);
  }
  if (S[cur] && S[cur].cfg.share) closeShare();
  if (cur === 0 && n > 0) Music.begin(); // leaving hello is always a gesture (the Start button, a key, a tap)
  Music.mood(MOODS[s.id] || (s.cfg.mood === 'night' ? 'night' : 'calm'));
  card.setAttribute('data-mood', isDark() && s.cfg.mood || '');
  card.setAttribute('data-slide', s.id);
  // Build off the live layout. Establish the first frame before attaching it.
  scope = new Scope();
  curRes = s.build(node) || {};
  stage.appendChild(node);
  if (old && !reduced && !s.cfg.share) {
    // the page slides the way the camera walks; slopie hops across on top
    scope.anim(node, [{opacity:0, transform:'translateX(' + direction * 34 + 'px)'},
      {opacity:1,transform:'none'}], {dur:460, delay:50, easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'});
  }
  walk(n / Math.max(1, S.length - 1));
  if (!s.cfg.share) Buddy.show(curRes.buddy || null, card);
  curNode = node; cur = n; elapsed = 0; dur = curRes.dur || s.cfg.dur || 7400; hold = !!s.cfg.hold;
  Array.prototype.forEach.call(bars.children, function (b, i) { b.className = i < n ? 'done' : ''; b.firstChild.style.transform = ''; });
  var T = scope;
  // Decode the next illustration while the current chapter is resting.
  var next = S[n + 1];
  if (next && !reduced) T.at(1250, function () {
    if (next.cfg.share) { shareAssets(function () {}); return; }
    var asset = {first:'guide-wave', last:'plush-letter', team:'plush-pilot', priciest:'plush-purse',
      personality:emblemKey(isDark()), tokens:'guide-wave', talk:'plush-megaphone', length:'plush-pencil', projects:'plush-folders', nickname:'guide-wave', manners:'plush-love', clock:isDark() ? 'night-guide' : 'guide'}[next.id] || 'plush-wardrobe';
    loadImg(asset, function () {});
  });
  T.every(function () {
    node.classList.add('on');
    if (curRes.enter) curRes.enter(T);
    return false;
  });
  syncProgress();
  document.getElementById('chapter').textContent = n ? String(n + 1).padStart(2, '0') + ' / ' + S.length : 'wrapped';
  prevBtn.disabled = n === 0; nextBtn.disabled = n === S.length - 1;
  chime();
}
/** The lofi bed (music.js): it starts with a 2.5 s fade on the first gesture past hello, never before. */
var MOODS = { tokens: 'hype', personality: 'hype', bill: 'warm', priciest: 'warm', manners: 'warm', clock: 'night', last: 'tender', nickname: 'tender' };
var Music = (function () {
  var lofi = null, begun = false, want = 'calm';
  function play(fade) { try { lofi = lofi || createLofi(); lofi.setMood(want); lofi.start(fade); } catch (e) { /* no audio */ } }
  return {
    begin: function () { if (begun) return; begun = true; if (soundOn) play(2500); },
    sync: function () { if (!begun) return; if (soundOn) play(900); else if (lofi) lofi.stop(700); },
    mood: function (m) { want = m; if (lofi) lofi.setMood(m); },
    duck: function (on) { if (lofi) lofi.duck(on); },
    on: function () { return !!(lofi && lofi.isPlaying()); }
  };
})();
function setPause(p) { paused = p; syncProgress(); var b = document.getElementById('pause'); b.setAttribute('aria-pressed', String(p)); setIcon(b, p ? 'play' : 'pause'); b.setAttribute('aria-label', p ? 'Play' : 'Pause'); }

/* ── theme ────────────────────────────────────────────────────────────── */
var theme = store('slopie.theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
function applyTheme(t, replay) {
  theme = t; root.setAttribute('data-theme', t); store('slopie.theme', t);
  Array.prototype.forEach.call(document.querySelectorAll('[data-act="theme"]'), function (b) { setIcon(b, t === 'dark' ? 'sun' : 'moon'); });
  rethemeScene();
  Specks.repaint();
  if (curRes && curRes.hero) curRes.hero.paint();
  if (previewCv) drawPreview();
  if (replay && cur > 0 && !S[cur].cfg.share) { var n = cur; cur = -1; go(n); } // canvases pick their colours on entry
}

/* ── input ────────────────────────────────────────────────────────────── */
var KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'], kIdx = 0;
document.addEventListener('keydown', function (e) {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target && e.target.isContentEditable) return;
  // easter egg: the Konami code rains tiny slopies for four seconds
  kIdx = e.key === KONAMI[kIdx] || e.key.toLowerCase() === KONAMI[kIdx] ? kIdx + 1 : (e.key === KONAMI[0] ? 1 : 0);
  if (kIdx === KONAMI.length) { kIdx = 0; FX.rain(4000); chime(880); return; }
  if (kIdx > 2 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) return; // mid-code: don't navigate
  if (e.key === 'ArrowRight' || e.key === 'PageDown') go(cur + 1);
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(cur - 1);
  else if (e.key === ' ' && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); setPause(!paused); }
});
var down = null, holdTimer = 0;
stage.addEventListener('pointerdown', function (e) {
  if (e.target.closest && e.target.closest('button, details, [contenteditable], .mascot')) return;
  down = { x: e.clientX, t: performance.now(), held: false };
  holdTimer = setTimeout(function () { if (down) { down.held = true; held = true; syncProgress(); } }, 240);
});
stage.addEventListener('pointerup', function (e) {
  clearTimeout(holdTimer); if (!down) return;
  var d = down; down = null; held = false; syncProgress();
  var dx = e.clientX - d.x;
  if (Math.abs(dx) > 60) { go(dx < 0 ? cur + 1 : cur - 1); return; }
  if (d.held) return;
  var r = stage.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
  if (f < .34) go(cur - 1); else if (f > .66) go(cur + 1);
});
stage.addEventListener('pointercancel', function () { clearTimeout(holdTimer); down = null; held = false; syncProgress(); });
document.getElementById('pause').addEventListener('click', function () { setPause(!paused); });
Array.prototype.forEach.call(document.querySelectorAll('.ctl button'), function (b) { b.addEventListener('pointerup', function () { b.blur(); }); });
Array.prototype.forEach.call(document.querySelectorAll('[data-act="theme"]'), function (b) { b.addEventListener('click', function () { applyTheme(theme === 'dark' ? 'light' : 'dark', true); }); });
document.getElementById('back').addEventListener('click', function () { go(cur - 1); });
function paintSound() {
  var b = document.getElementById('sound'); b.setAttribute('aria-pressed', String(soundOn)); b.setAttribute('aria-label', soundOn ? 'Mute music' : 'Play music');
  setIcon(b, soundOn ? 'soundOn' : 'soundOff');
}
document.getElementById('sound').addEventListener('click', function () { soundOn = !soundOn; store('slopie.muted', soundOn ? null : '1'); paintSound(); Music.sync(); });
setIcon(document.getElementById('back'), 'prev');
var prevBtn = document.getElementById('prev'), nextBtn = document.getElementById('next');
setIcon(prevBtn, 'prev'); setIcon(nextBtn, 'next');
prevBtn.addEventListener('click', function () { go(cur - 1); });
nextBtn.addEventListener('click', function () { go(cur + 1); });
card.classList.toggle('lite', compactMotion || reduced);
window.addEventListener('resize', function () { walk(Math.max(0, cur) / Math.max(1, S.length - 1)); });

setPause(false); paintSound(); applyTheme(theme);
fontsReady(function () { Specks.start(); go(0); });
