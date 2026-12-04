// share: the two share images (story 1080×1920, wide 1600×900) and the share page. Counts and fixed labels
// plus the name chosen for the card.
function sharePal() {
  return isDark() ? { paper: '#070a1f', paper2: '#101a5c', ink: '#eef0ff', muted: '#a4a9d6', line: 'rgba(238,240,255,.16)', acc: '#b9a8ff', glow: '#ff9ec7', grain: .16, blend: 'screen', dark: true }
    : { paper: '#f4f5f9', paper2: '#eef0fb', ink: '#1a1d2b', muted: '#6e7387', line: 'rgba(26,29,43,.12)', acc: '#4c5bf0', glow: '#f6b8c4', grain: .14, blend: 'multiply', dark: false };
}
var shareImgs = {};
function shareAssets(cb) {
  var keys = ['emblem-' + pr.id.replace(/_/g, '-'), isDark() ? 'hero-2026-dark' : 'hero-2026-light', pr.scene === 'night' || isDark() ? 'scene-night-snow' : 'scene-dawn'], left = keys.length;
  keys.forEach(function (k) { loadImg(k, function (img) { shareImgs[k] = img; if (--left === 0) cb(keys); }); });
}

/** Render the selected card name alongside the public stats. */
function renderShare(wide, scaleTo, keys) {
  var W = wide ? 1600 : 1080, H = wide ? 900 : 1920, k = scaleTo ? scaleTo / W : 1, cv = document.createElement('canvas'), t = sharePal();
  cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  var g = cv.getContext('2d'); g.scale(k, k);
  keys = keys || [];
  var emblem = shareImgs[keys[0]], hero = shareImgs[keys[1]], scene = shareImgs[keys[2]];
  // paper, then the scene low in the frame, feathered into the paper
  if (t.dark) { var bg = g.createRadialGradient(W * .5, H * .85, 0, W * .5, H * .7, Math.max(W, H)); bg.addColorStop(0, t.paper2); bg.addColorStop(1, t.paper); g.fillStyle = bg; }
  else g.fillStyle = t.paper;
  g.fillRect(0, 0, W, H);
  if (scene) {
    // the scene's lower band only, feathered into the paper above it, so the numbers stay on clean paper
    var sh = W * scene.naturalHeight / scene.naturalWidth, band = document.createElement('canvas'), bh = Math.round(H * (wide ? .55 : .42));
    band.width = W; band.height = bh;
    var bg2 = band.getContext('2d');
    bg2.drawImage(scene, 0, bh - sh, W, sh);
    bg2.globalCompositeOperation = 'destination-in';
    var fade = bg2.createLinearGradient(0, 0, 0, bh); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(.55, 'rgba(0,0,0,' + (t.dark ? .55 : .8) + ')'); fade.addColorStop(1, 'rgba(0,0,0,1)');
    bg2.fillStyle = fade; bg2.fillRect(0, 0, W, bh);
    g.drawImage(band, 0, H - bh);
  }
  var who = shareName ? shareName.toUpperCase() + '’S' : 'YOUR', label = who + ' ' + (D.year !== null ? D.year : 'WRAPPED');
  function mono(sz, col, align) { g.font = '400 ' + sz + 'px "Departure Mono", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; if ('letterSpacing' in g) g.letterSpacing = (sz * .08) + 'px'; }
  function plainSp() { if ('letterSpacing' in g) g.letterSpacing = '0px'; }
  function display(sz, col, align) { g.font = '440 ' + sz + 'px "Bricolage Grotesque", ui-sans-serif, sans-serif'; g.fillStyle = col; g.textAlign = align || 'left'; if ('letterSpacing' in g) g.letterSpacing = (-sz * .02) + 'px'; }
  function dots(sz, col, align) { g.font = '560 ' + sz + 'px "Doto", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; plainSp(); }
  function fitSize(text, setFont, maxW, size) { do { setFont(size); size -= 2; } while (g.measureText(text).width > maxW && size > 18); return size + 2; }
  function wrap(text, maxW) {
    var ws = text.split(' '), lines = [], cur = '';
    ws.forEach(function (w) { var x = cur ? cur + ' ' + w : w; if (g.measureText(x).width > maxW && cur) { lines.push(cur); cur = w; } else cur = x; });
    if (cur) lines.push(cur);
    return lines;
  }
  function pill(txt, x, y, sz, filled, col) {
    mono(sz, t.ink); var w = g.measureText(txt).width + sz * 1.8, h = sz * 2.1;
    g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h);
    if (filled) { g.fillStyle = col || t.acc; g.fill(); g.fillStyle = t.dark ? '#070a1f' : '#ffffff'; } else { g.lineWidth = 2; g.strokeStyle = t.line; g.stroke(); g.fillStyle = t.ink; }
    g.textBaseline = 'middle'; g.fillText(txt.toUpperCase(), x + sz * .9, y + h / 2 + 1); g.textBaseline = 'alphabetic'; plainSp();
    return w;
  }
  function emblemAt(cx, cy, s) {
    var glow = g.createRadialGradient(cx, cy, 0, cx, cy, s * .7);
    glow.addColorStop(0, rgba(pr.palette[0], t.dark ? .5 : .45)); glow.addColorStop(.6, rgba(pr.palette[1], .16)); glow.addColorStop(1, rgba(pr.palette[1], 0));
    g.fillStyle = glow; g.fillRect(cx - s, cy - s, s * 2, s * 2);
    if (emblem) g.drawImage(stippled(emblem, Math.round(s), Math.round(s), .35), cx - s / 2, cy - s / 2, s, s);
    else { var c = document.createElement('canvas'); c.width = c.height = Math.round(s); drawBlob(c.getContext('2d'), Math.round(s * .7), false); g.drawImage(c, cx - s * .35, cy - s * .35); }
  }
  var bill = D.bill, stats = [[D.tokens.short, 'tokens']];
  if (bill) stats.push(['$' + int(bill.usd), 'at api prices']);
  stats.push([int(D.calendar.activeDays), 'days']);
  var tierName = D.tiers[D.tokens.tier].name, facts = D.facts.slice(0, 3);
  function statRow(x, y, w, big, lab, align) {
    var cw = w / stats.length;
    stats.forEach(function (st, i) {
      var cx = align === 'center' ? x + cw * i + cw / 2 : x + cw * i;
      var sz = fitSize(st[0], function (z) { dots(z, t.ink, align); }, cw - 24, big); dots(sz, t.ink, align);
      g.fillText(st[0], cx, y);
      mono(lab, t.muted, align); g.fillText(st[1].toUpperCase(), cx, y + lab * 2.2); plainSp();
    });
  }
  function calGrid(x, y, w, h) {
    var cal = D.calendar.counts, dow = new Date(D.calendar.start + 'T00:00:00Z').getUTCDay(), cols = Math.ceil((cal.length + dow) / 7), cw = Math.min(w / cols, h / 7), r = cw * .32;
    var mx = Math.max.apply(null, cal.concat([1]));
    for (var i = 0; i < cal.length; i++) {
      var p = i + dow, cx = x + Math.floor(p / 7) * cw + cw / 2, cy = y + (p % 7) * cw + cw / 2;
      g.fillStyle = cal[i] ? rgba(t.dark ? '#b9a8ff' : '#4c5bf0', .25 + .75 * Math.sqrt(cal[i] / mx)) : t.line;
      g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.fill();
    }
  }
  function factList(x, y, sz, gap, align) {
    facts.forEach(function (f, i) {
      g.font = '400 ' + sz + 'px "Geist", ui-sans-serif, sans-serif'; g.fillStyle = t.ink; g.textAlign = align || 'left';
      var tx = align === 'center' ? x : x + sz * .9;
      if (align !== 'center') { g.fillStyle = [t.acc, t.glow, t.muted][i % 3]; g.beginPath(); g.arc(x + sz * .25, y + i * gap - sz * .33, sz * .17, 0, 6.2832); g.fill(); g.fillStyle = t.ink; }
      g.fillText(f, tx, y + i * gap);
    });
  }
  var cap = (D.first ? 'first prompt: ' + D.first.when + '  ·  ' : '') + int(D.calendar.activeDays) + ' active days';
  if (!wide) {
    var m = 92;
    mono(26, t.ink); g.fillText(label, m, 124);
    mono(26, t.muted, 'right'); g.fillText('SLOPIE', W - m, 124); plainSp();
    if (hero) { var hw = 980, hh = hw * hero.naturalHeight / hero.naturalWidth; g.drawImage(hero, (W - hw) / 2, 80, hw, hh); }
    emblemAt(W / 2, 720, 440);
    var s1 = fitSize(pr.name.toLowerCase(), function (z) { display(z, t.ink, 'center'); }, W - 2 * m, 132); display(s1, t.ink, 'center');
    g.fillText(pr.name.toLowerCase(), W / 2, 1050); plainSp();
    g.font = '400 36px "Geist", ui-sans-serif, sans-serif'; g.fillStyle = t.muted; g.textAlign = 'center';
    wrap(pr.line, 820).slice(0, 2).forEach(function (ln, i) { g.fillText(ln, W / 2, 1114 + i * 50); });
    mono(24, t.ink); var w1 = g.measureText(tierName.toUpperCase()).width + 24 * 1.8, w2 = g.measureText(pr.rarity.toUpperCase()).width + 24 * 1.8, w3 = g.measureText(pr.code).width + 24 * 1.8, gp = 14, x0 = (W - (w1 + w2 + w3 + gp * 2)) / 2;
    pill(tierName, x0, 1206, 24, true); pill(pr.rarity, x0 + w1 + gp, 1206, 24, false); pill(pr.code, x0 + w1 + w2 + gp * 2, 1206, 24, false);
    statRow(m, 1404, W - 2 * m, 92, 20, 'center');
    factList(W / 2, 1530, 32, 48, 'center');
    mono(18, t.muted); g.fillText(cap.toUpperCase(), m, 1698); plainSp();
    calGrid(m, 1716, W - 2 * m, 122);
    g.fillStyle = t.ink; g.font = '400 28px "Departure Mono", ui-monospace, monospace'; g.textAlign = 'left'; g.fillText('npx slopie', m, 1878);
    mono(20, t.muted, 'right'); g.fillText('100% LOCAL', W - m, 1878); plainSp();
  } else {
    var L = 88, x = 760, maxW = W - x - L;
    mono(22, t.ink); g.fillText(label, L, 92);
    mono(22, t.muted, 'right'); g.fillText('SLOPIE', W - L, 92); plainSp();
    if (hero) { var hw2 = 600, hh2 = hw2 * hero.naturalHeight / hero.naturalWidth; g.drawImage(hero, L - 70, 40, hw2, hh2); }
    emblemAt(L + 230, 480, 300);
    var s2 = fitSize(pr.name.toLowerCase(), function (z) { display(z, t.ink); }, maxW, 104); display(s2, t.ink);
    g.fillText(pr.name.toLowerCase(), x - 4, 200); plainSp();
    g.font = '400 26px "Geist", ui-sans-serif, sans-serif'; g.fillStyle = t.muted; g.textAlign = 'left';
    var lines = wrap(pr.line, maxW).slice(0, 2); lines.forEach(function (ln, i) { g.fillText(ln, x, 252 + i * 36); });
    var yy = 252 + (lines.length - 1) * 36 + 34;
    var wp = pill(tierName, x, yy, 18, true); var wr = pill(pr.rarity, x + wp + 10, yy, 18, false); pill(pr.code, x + wp + wr + 20, yy, 18, false);
    statRow(x, yy + 150, maxW, 64, 16);
    factList(x, yy + 250, 24, 38);
    mono(14, t.muted); g.fillText(cap.toUpperCase(), L, 704); plainSp();
    calGrid(L, 718, x - L - 70, 84);
    g.fillStyle = t.ink; g.font = '400 22px "Departure Mono", ui-monospace, monospace'; g.textAlign = 'left'; g.fillText('npx slopie', L, 860);
    mono(16, t.muted, 'right'); g.fillText('100% LOCAL', W - L, 860); plainSp();
  }
  // the frost grain, last
  if (grainTile) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = t.grain; g.globalCompositeOperation = t.blend; g.fillStyle = g.createPattern(grainTile, 'repeat'); g.fillRect(0, 0, cv.width, cv.height); g.restore(); }
  return cv;
}

var shareName = store('slopie.shareName');
if (shareName === null) shareName = D.name;
var shareView = document.getElementById('share-view'), previewCv = null, previewPending = false;
function drawPreview() {
  if (!previewCv) return;
  previewPending = document.hidden;
  if (previewPending) return;
  var target = previewCv;
  shareAssets(function (keys) {
    if (previewCv !== target) return;
    if (document.hidden) { previewPending = true; return; }
    var src = renderShare(false, 720, keys); previewCv.width = src.width; previewCv.height = src.height;
    previewCv.getContext('2d').drawImage(src, 0, 0);
  });
}
function saveShare(wide) { fontsReady(function () { shareAssets(function (keys) { download(renderShare(wide, null, keys), wide ? 'wide' : 'story'); }); }); }
function openShare(T) {
  shareView.textContent = '';
  var frame = el('div', 'share-frame'), btns = el('div', 'share-btns');
  previewCv = el('canvas', 'share-card'); previewCv.setAttribute('role', 'img'); previewCv.setAttribute('aria-label', 'your share card');
  frame.appendChild(previewCv);
  var B = D.eggs && D.eggs.share || {};
  [[B.story || 'save story', 'down', function () { saveShare(false); }, true], [B.wide || 'save wide', 'wide', function () { saveShare(true); }], [B.post || 'copy post', 'copy', copyPost], [B.replay || 'replay', 'replay', function () { go(0); }]].forEach(function (b) {
    var x = el('button', 'pill' + (b[3] ? '' : ' ghost')); x.appendChild(icon(b[1])); x.appendChild(el('span', '', b[0]));
    x.addEventListener('click', function (e) { e.stopPropagation(); b[2](); }); btns.appendChild(x);
  });
  var nameLabel = el('label', 'share-name', 'name on card'), nameInput = el('input');
  nameInput.type = 'text'; nameInput.maxLength = 24; nameInput.autocomplete = 'off'; nameInput.spellcheck = false;
  nameInput.value = shareName;
  nameInput.addEventListener('input', function () {
    shareName = nameInput.value.trim();
    store('slopie.shareName', shareName);
    drawPreview();
  });
  nameInput.addEventListener('keydown', function (e) { e.stopPropagation(); });
  nameLabel.appendChild(nameInput);
  add(shareView, frame, add(el('div', 'share-controls'), btns, nameLabel));
  document.body.classList.add('sharing');
  Loop.refresh();
  drawPreview();
  pre(frame); pre(btns);
  T.at(80, function () { shown(frame); T.anim(frame, [{ opacity: 0, transform: 'translateY(30px) scale(.96)' }, { opacity: 1, transform: 'none' }], { feel: 'soft' }); });
  Array.prototype.forEach.call(btns.children, function (b, i) { pre(b); T.at(520 + i * 80, function () { shown(b); T.anim(b, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' }); }); });
  shown(btns);
}
function closeShare() { document.body.classList.remove('sharing'); previewCv = null; previewPending = false; Loop.refresh(); }

function fontsReady(cb) {
  var f = document.fonts; if (!f || !f.load) { cb(); return; }
  Promise.all(['440 100px "Bricolage Grotesque"', '560 100px "Doto"', '400 20px "Departure Mono"', '400 20px "Geist"'].map(function (x) { return f.load(x); })).then(cb, cb);
}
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
