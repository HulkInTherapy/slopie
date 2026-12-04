// player: progress, auto-advance, hold-to-pause, keys, theme, sound, and the easter eggs.
var stage = document.getElementById('stage'), bars = document.getElementById('bars'), foot = document.getElementById('foot'), card = document.getElementById('card');
var cur = -1, elapsed = 0, dur = 7000, paused = false, held = false, last = 0, curNode = null, hold = false, soundOn = store('slopie.sound') === '1', ac = null;
var scope = null, curRes = null;
S.forEach(function () { var i = el('i'); i.appendChild(el('b')); bars.appendChild(i); });

function tick(now) {
  requestAnimationFrame(tick);
  var dt = Math.min(100, now - last); last = now;
  if (paused || held || hold || cur < 0) return;
  elapsed += dt;
  bars.children[cur].firstChild.style.transform = 'scaleX(' + Math.min(1, elapsed / dur) + ')';
  if (elapsed >= dur) go(cur + 1);
}
function chime(f) {
  if (!soundOn) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    var o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f || 520 + (cur % 5) * 70;
    g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(.05, ac.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .3);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .32);
  } catch (e) { /* no audio */ }
}
function go(n) {
  if (n < 0) n = 0;
  if (n >= S.length) { if (cur === S.length - 1) return; n = S.length - 1; }
  if (n === cur) { elapsed = 0; return; }
  if (scope) scope.dispose();
  if (curRes && curRes.leave) curRes.leave();
  FX.clear();
  var s = S[n], old = curNode, node = el('section', 'slide s-' + s.id + (s.cfg.cls ? ' ' + s.cfg.cls : ''));
  node.setAttribute('aria-live', 'polite');
  if (old) { old.classList.add('out'); setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 320); }
  if (S[cur] && S[cur].cfg.share) closeShare();
  card.setAttribute('data-mood', s.cfg.mood || '');
  card.setAttribute('data-slide', s.id);
  setScene(s.cfg.scene, { cls: s.cfg.cls && /mirror/.test(s.cfg.cls) ? 'mirror' : '' });
  stage.appendChild(node);
  scope = new Scope();
  curRes = s.build(node) || {};
  curNode = node; cur = n; elapsed = 0; dur = curRes.dur || s.cfg.dur || 7400; hold = !!s.cfg.hold;
  Array.prototype.forEach.call(bars.children, function (b, i) { b.className = i < n ? 'done' : ''; b.firstChild.style.transform = ''; });
  foot.className = s.cfg.share ? 'off' : s.cfg.noBar ? 'quiet' : '';
  var T = scope;
  requestAnimationFrame(function () { if (T.dead) return; node.classList.add('on'); if (curRes.enter) curRes.enter(T); });
  chime();
}
function setPause(p) { paused = p; var b = document.getElementById('pause'); b.setAttribute('aria-pressed', String(p)); setIcon(b, p ? 'play' : 'pause'); b.setAttribute('aria-label', p ? 'Play' : 'Pause'); }

/* ── theme ────────────────────────────────────────────────────────────── */
var theme = store('slopie.theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
function applyTheme(t, replay) {
  theme = t; root.setAttribute('data-theme', t); store('slopie.theme', t);
  Array.prototype.forEach.call(document.querySelectorAll('[data-act="theme"]'), function (b) { setIcon(b, t === 'dark' ? 'sun' : 'moon'); });
  rethemeScene();
  if (curRes && curRes.hero) curRes.hero.paint();
  if (previewCv) drawPreview();
  if (replay && cur > 0 && !S[cur].cfg.share) { var n = cur; cur = -1; go(n); } // canvases pick their colours on entry
}

/* ── input ────────────────────────────────────────────────────────────── */
var KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'], kIdx = 0;
document.addEventListener('keydown', function (e) {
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
  if (e.target.closest && e.target.closest('button, [contenteditable], .mascot')) return;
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
Array.prototype.forEach.call(document.querySelectorAll('.ctl button, #share'), function (b) { b.addEventListener('pointerup', function () { b.blur(); }); });
Array.prototype.forEach.call(document.querySelectorAll('[data-act="theme"]'), function (b) { b.addEventListener('click', function () { applyTheme(theme === 'dark' ? 'light' : 'dark', true); }); });
document.getElementById('back').addEventListener('click', function () { go(cur - 1); });
function paintSound() { var b = document.getElementById('sound'); b.setAttribute('aria-pressed', String(soundOn)); setIcon(b, soundOn ? 'soundOn' : 'soundOff'); b.setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off'); }
document.getElementById('sound').addEventListener('click', function () { soundOn = !soundOn; store('slopie.sound', soundOn ? '1' : null); paintSound(); chime(); });
document.getElementById('share').addEventListener('click', function () { saveShare(false); });
window.addEventListener('resize', function () { FX.size(); });
setIcon(document.getElementById('back'), 'replay');

setPause(false); paintSound(); applyTheme(theme);
fontsReady(function () { Specks.start(); go(0); last = performance.now(); requestAnimationFrame(tick); });
