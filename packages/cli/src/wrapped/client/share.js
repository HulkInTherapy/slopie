// share: the two share images (story 1080×1920, wide 1600×900) and the share page. Counts and fixed labels
// plus the name chosen for the card.
function sharePal(dark) {
  // contrast: ink and labels are >= 4.5:1 on both the paper and the panel (checked in tests/wrapped/page.test.ts)
  return (dark === undefined ? isDark() : dark) ? { paper: '#070a1f', paper2: '#101a5c', ink: '#eef0ff', label: '#b8bde8', line: 'rgba(238,240,255,.18)', acc: '#b9a8ff', onAcc: '#070a1f', glow: '#ff9ec7',
    milk: 'rgba(170,180,255,.10)', chip: 'rgba(170,180,255,.10)', chipRim: 'rgba(238,240,255,.22)', chipSolid: '#1a2160', sheen: 'rgba(238,240,255,.10)', panelSolid: '#2a3170', cellOn: '#cdbfff', cellOff: 'rgba(238,240,255,.12)',
    blobs: [['#b9a8ff', .08, .1, .45, .26], ['#ff9ec7', .95, .9, .4, .16], ['#4c5bf0', .6, .2, .5, .22]], grain: .12, blend: 'screen', dark: true,
    wash: [['#b9a8ff', .10, .12, .1], ['#ff9ec7', .06, .9, .05], ['#4c5bf0', .22, .5, 1.05]] }
    : { paper: '#f4f5f9', paper2: '#eef0fb', ink: '#1a1d2b', label: '#555b70', line: 'rgba(26,29,43,.16)', acc: '#4c5bf0', onAcc: '#ffffff', glow: '#f6b8c4',
    milk: 'rgba(255,255,255,.42)', chip: 'rgba(255,255,255,.6)', chipRim: 'rgba(255,255,255,.95)', chipSolid: '#f7f7fc', sheen: 'rgba(255,255,255,.5)', panelSolid: '#ebe8f4', cellOn: '#4c5bf0', cellOff: 'rgba(26,29,43,.09)',
    blobs: [['#cdbdf6', .06, .1, .42, .55], ['#ffd2b0', .96, .88, .42, .5], ['#bfd8ff', .7, .05, .45, .5], ['#f6b8c4', .2, .95, .35, .35]], grain: .10, blend: 'multiply', dark: false,
    wash: [['#cdbdf6', .34, .1, .06], ['#bfd8ff', .36, .92, .1], ['#ffd2b0', .3, .08, .98], ['#f6b8c4', .22, .95, .9]] };
}
var shareImgs = {};
function shareKeys(dark) { return ['emblem-' + pr.id.replace(/_/g, '-'), (dark === undefined ? isDark() : dark) ? 'hero-2026-dark' : 'hero-2026-light', 'mascot-hero']; }
function shareAssets(cb, keys) {
  keys = keys || shareKeys();
  var left = keys.length;
  keys.forEach(function (k) { loadImg(k, function (img) { shareImgs[k] = img; if (--left === 0) cb(keys); }); });
}

/**
 * The share images: story 1080×1920 and wide 1600×900. Counts and fixed labels only, plus the name chosen for
 * the card. Layout runs on a cursor and records every box it fills, so decoration (frost specks) only ever
 * lands in empty paper, never on text or the calendar. The numbers and calendar sit on one calm frosted
 * panel in the theme's own colours.
 */
function renderShare(wide, scaleTo, keys, options) {
  var W = wide ? 1600 : 1080, H = wide ? 900 : 1920, k = scaleTo ? scaleTo / W : 1, cv = document.createElement('canvas'), t = sharePal(options && options.dark);
  cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  var g = cv.getContext('2d'); g.scale(k, k);
  keys = keys || [];
  var emblem = shareImgs[keys[0]], hero = shareImgs[keys[1]], busy = [];
  function claim(x, y, w, h) { busy.push([x, y, w, h]); }
  // paper and a soft pastel wash in the corners (no scene: nothing busy behind the numbers)
  if (t.dark) { var bg = g.createRadialGradient(W * .5, H * 1.05, 0, W * .5, H * .7, Math.max(W, H)); bg.addColorStop(0, t.paper2); bg.addColorStop(1, t.paper); g.fillStyle = bg; }
  else g.fillStyle = t.paper;
  g.fillRect(0, 0, W, H);
  t.wash.forEach(function (w) { var rr = Math.max(W, H) * .55, wg = g.createRadialGradient(W * w[2], H * w[3], 0, W * w[2], H * w[3], rr); wg.addColorStop(0, rgba(w[0], w[1])); wg.addColorStop(1, rgba(w[0], 0)); g.fillStyle = wg; g.fillRect(0, 0, W, H); });

  var name = options ? options.name : shareName;
  var who = name ? name.toUpperCase() + '’S' : 'YOUR', label = who + ' ' + (D.year !== null ? D.year : 'WRAPPED');
  function sp(px) { if ('letterSpacing' in g) g.letterSpacing = px + 'px'; }
  function mono(sz, col, align) { g.font = '400 ' + sz + 'px "Departure Mono", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; sp(sz * .08); }
  function display(sz, col, align) { g.font = '440 ' + sz + 'px "Bricolage Grotesque", ui-sans-serif, sans-serif'; g.fillStyle = col; g.textAlign = align || 'left'; sp(-sz * .02); }
  function dots(sz, col, align) { g.font = '600 ' + sz + 'px "Doto", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; sp(0); }
  function body(sz, col, align) { g.font = '400 ' + sz + 'px "Geist", ui-sans-serif, sans-serif'; g.fillStyle = col; g.textAlign = align || 'left'; sp(0); }
  /** The largest size (≤ size) at which `text` fits maxW in the font setFont(size) picks. */
  function fitSize(text, setFont, maxW, size, min) { min = min || 14; setFont(size); var w = g.measureText(text).width; if (w > maxW) size = Math.max(min, Math.floor(size * maxW / w)); setFont(size); while (g.measureText(text).width > maxW && size > min) setFont(--size); return size; }
  function wrap(text, maxW) {
    var ws = text.split(' '), lines = [], cur = '';
    ws.forEach(function (w) { var x = cur ? cur + ' ' + w : w; if (g.measureText(x).width > maxW && cur) { lines.push(cur); cur = w; } else cur = x; });
    if (cur) lines.push(cur);
    return lines;
  }
  function rrect(x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function pillW(txt, sz) { mono(sz, t.ink); return g.measureText(txt.toUpperCase()).width + sz * 1.8; }
  function pill(txt, x, y, sz, filled) {
    var w = pillW(txt, sz), h = sz * 2.1;
    rrect(x, y, w, h, h / 2);
    if (filled) { g.fillStyle = t.acc; g.fill(); g.fillStyle = t.onAcc; }
    else { g.fillStyle = t.dark ? 'rgba(238,240,255,.06)' : 'rgba(255,255,255,.7)'; g.fill(); g.lineWidth = 2; g.strokeStyle = t.line; g.stroke(); g.fillStyle = t.ink; }
    g.textBaseline = 'middle'; g.fillText(txt.toUpperCase(), x + sz * .9, y + h / 2 + 1); g.textBaseline = 'alphabetic';
    claim(x, y, w, h);
    return w;
  }
  function pills(cx, y, sz, align) {
    var items = [[tierName, true], [pr.rarity, false], [pr.code, false]], gp = sz * .6;
    var total = items.reduce(function (a, it) { return a + pillW(it[0], sz); }, 0) + gp * (items.length - 1), x = align === 'center' ? cx - total / 2 : cx;
    items.forEach(function (it) { x += pill(it[0], x, y, sz, it[1]) + gp; });
    return sz * 2.1;
  }
  function emblemAt(cx, cy, s) {
    var glow = g.createRadialGradient(cx, cy, 0, cx, cy, s * .72);
    glow.addColorStop(0, rgba(pr.palette[0], t.dark ? .42 : .4)); glow.addColorStop(.6, rgba(pr.palette[1], .14)); glow.addColorStop(1, rgba(pr.palette[1], 0));
    g.fillStyle = glow; g.fillRect(cx - s, cy - s, s * 2, s * 2);
    if (emblem) g.drawImage(stippled(emblem, Math.round(s), Math.round(s), .35), cx - s / 2, cy - s / 2, s, s);
    else if (shareImgs['mascot-hero']) g.drawImage(shareImgs['mascot-hero'], cx - s * .36, cy - s * .36, s * .72, s * .72);
    claim(cx - s * .42, cy - s * .42, s * .84, s * .84);
  }
  function heroAt(x, y, w) {
    if (!hero) return 0;
    var h = w * hero.naturalHeight / hero.naturalWidth; g.drawImage(hero, x, y, w, h); claim(x, y + h * .12, w, h * .76); return h;
  }
  var bill = D.bill, stats = [[D.tokens.short, 'tokens']];
  if (bill) stats.push(['$' + int(bill.usd), 'at api prices']);
  stats.push([int(D.calendar.activeDays), 'active days']);
  var tierName = D.tiers[D.tokens.tier].name, chips = (D.chips || []).slice(0, 3);
  // the caption under the calendar carries the first prompt's time (never its text)
  var cap = 'your year in days' + (D.first ? '  ·  first prompt ' + D.first.when : '');
  /** One column per stat, fixed gaps, one shared auto-fit size so no number ever touches its neighbour. */
  function statRow(x, y, w, big, lab, gap) {
    var cw = (w - gap * (stats.length - 1)) / stats.length, sz = big;
    stats.forEach(function (st) { sz = Math.min(sz, fitSize(st[0], function (z) { dots(z, t.ink, 'center'); }, cw * .86, big, 24)); });
    var ls = lab;
    stats.forEach(function (st) { ls = Math.min(ls, fitSize(st[1].toUpperCase(), function (z) { mono(z, t.label, 'center'); }, cw, lab, 12)); });
    stats.forEach(function (st, i) {
      var cx = x + i * (cw + gap) + cw / 2;
      dots(sz, t.ink, 'center'); g.fillText(st[0], cx, y + sz * .78);
      mono(ls, t.label, 'center'); g.fillText(st[1].toUpperCase(), cx, y + sz * .78 + ls * 2.3);
      if (i) { g.fillStyle = t.line; g.fillRect(x + i * (cw + gap) - gap / 2 - 1, y + sz * .05, 2, sz * .78 + ls * 2); }
    });
    return sz * .78 + ls * 2.3;
  }
  function calGrid(x, y, w) {
    var cal = D.calendar.counts, dow = new Date(D.calendar.start + 'T00:00:00Z').getUTCDay(), cols = Math.ceil((cal.length + dow) / 7), cw = w / cols, r = cw * .3;
    var mx = Math.max.apply(null, cal.concat([1]));
    for (var i = 0; i < cal.length; i++) {
      var p = i + dow, cx = x + Math.floor(p / 7) * cw + cw / 2, cy = y + (p % 7) * cw + cw / 2;
      if (cal[i]) { g.fillStyle = t.cellOn; g.globalAlpha = .55 + .45 * Math.sqrt(cal[i] / mx); rrect(cx - r * 1.25, cy - r * 1.25, r * 2.5, r * 2.5, r * .8); g.fill(); g.globalAlpha = 1; }
      else { g.fillStyle = t.cellOff; g.beginPath(); g.arc(cx, cy, r * .9, 0, 6.2832); g.fill(); }
    }
    return cw * 7;
  }
  /**
   * The facts as one row of small frosted chips: a Doto value over a tiny mono label. One shared auto-fit size
   * per row (values and labels each), so a long value shrinks the row instead of touching its neighbour.
   */
  function chipRow(x, y, w, big, lab, gap) {
    if (!chips.length) return 0;
    var n = chips.length, cw = (w - gap * (n - 1)) / n, pad = big * .34, vs = big, ls = lab;
    chips.forEach(function (c) {
      vs = Math.min(vs, fitSize(c.v, function (z) { dots(z, t.ink, 'center'); }, cw - pad * 2, big, 20));
      ls = Math.min(ls, fitSize(c.l.toUpperCase(), function (z) { mono(z, t.label, 'center'); }, cw - pad * 2.4, lab, 11));
    });
    var h = pad + vs * .8 + ls * .9 + ls * 1.6 + pad * .9;
    chips.forEach(function (c, i) {
      var cx = x + i * (cw + gap);
      rrect(cx, y, cw, h, Math.min(28, h * .26)); g.fillStyle = t.chip; g.fill(); g.lineWidth = 2; g.strokeStyle = t.chipRim; g.stroke();
      dots(vs, t.ink, 'center'); g.fillText(c.v, cx + cw / 2, y + pad + vs * .8);
      mono(ls, t.label, 'center'); g.fillText(c.l.toUpperCase(), cx + cw / 2, y + pad + vs * .8 + ls * 1.6 + ls * .4);
      claim(cx, y, cw, h);
    });
    return h;
  }
  /**
   * The frosted panel: milky glass over the card itself. Soft pastel glows sit behind it, the paper under it is
   * blurred into frost, then a milk layer, a sheen along the top and a bright rim. It reads as part of the
   * card, not a sticker on it, and the text on it keeps its contrast.
   */
  function panel(x, y, w, h) {
    var R = Math.min(48, h * .14);
    t.blobs.forEach(function (b) {
      var bx = x + w * b[1], by = y + h * b[2], br = w * b[3], bgr = g.createRadialGradient(bx, by, 0, bx, by, br);
      bgr.addColorStop(0, rgba(b[0], b[4])); bgr.addColorStop(1, rgba(b[0], 0)); g.fillStyle = bgr; g.fillRect(bx - br, by - br, br * 2, br * 2);
    });
    g.save(); g.shadowColor = t.dark ? 'rgba(0,0,0,.35)' : 'rgba(70,78,150,.14)'; g.shadowBlur = 70; g.shadowOffsetY = 26;
    rrect(x, y, w, h, R); g.fillStyle = t.dark ? 'rgba(12,16,48,.3)' : 'rgba(255,255,255,.3)'; g.fill(); g.restore();
    // frost: what is under the glass, blurred (where canvas filters exist; elsewhere the paper is already soft)
    var pad = 60, kx = cv.width / W, tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round((w + 2 * pad) * kx)); tmp.height = Math.max(1, Math.round((h + 2 * pad) * kx));
    tmp.getContext('2d').drawImage(cv, Math.round((x - pad) * kx), Math.round((y - pad) * kx), tmp.width, tmp.height, 0, 0, tmp.width, tmp.height);
    g.save(); rrect(x, y, w, h, R); g.clip();
    if ('filter' in g) g.filter = 'blur(' + Math.round(26) + 'px) saturate(1.15)';
    g.drawImage(tmp, x - pad, y - pad, w + 2 * pad, h + 2 * pad);
    g.filter = 'none';
    g.fillStyle = t.milk; g.fillRect(x, y, w, h);
    var sheen = g.createLinearGradient(0, y, 0, y + h * .45); sheen.addColorStop(0, t.sheen); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen; g.fillRect(x, y, w, h * .45);
    var edge = g.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * .3, x + w / 2, y + h / 2, Math.max(w, h) * .62);
    edge.addColorStop(0, 'rgba(255,255,255,0)'); edge.addColorStop(1, t.dark ? 'rgba(200,210,255,.07)' : 'rgba(255,255,255,.35)');
    g.fillStyle = edge; g.fillRect(x, y, w, h);
    g.restore();
    var rim = g.createLinearGradient(x, y, x + w * .6, y + h);
    rim.addColorStop(0, t.dark ? 'rgba(238,240,255,.42)' : 'rgba(255,255,255,1)'); rim.addColorStop(1, t.dark ? 'rgba(238,240,255,.08)' : 'rgba(255,255,255,.45)');
    rrect(x + 1, y + 1, w - 2, h - 2, R - 1); g.lineWidth = 2; g.strokeStyle = rim; g.stroke();
    claim(x, y, w, h);
  }
  /** Panel contents: stats, a divider, the caption and the calendar. Returns the height it used. */
  function panelBody(x, y, w, pad, big, lab, capSz, dry) {
    var save = g.getTransform ? null : null, h = 0;
    if (dry) {
      var cal = D.calendar.counts, dow = new Date(D.calendar.start + 'T00:00:00Z').getUTCDay(), cols = Math.ceil((cal.length + dow) / 7);
      var cw = (w - 2 * pad) / stats.length, sz = big;
      stats.forEach(function (st) { sz = Math.min(sz, fitSize(st[0], function (z) { dots(z, t.ink, 'center'); }, (cw - pad * .6) * .86, big, 24)); });
      return pad + sz * .78 + lab * 2.3 + pad * .9 + capSz * 1.9 + (w - 2 * pad) / cols * 7 + pad * .8;
    }
    h = pad;
    h += statRow(x + pad, y + h, w - 2 * pad, big, lab, pad * .6);
    h += pad * .9 - capSz * .2;
    g.fillStyle = t.line; g.fillRect(x + pad, y + h - pad * .45, w - 2 * pad, 2);
    mono(capSz, t.label); g.fillText(cap.toUpperCase(), x + pad, y + h + capSz); h += capSz * 1.9;
    h += calGrid(x + pad, y + h, w - 2 * pad);
    return h + pad * .8;
  }
  /** Frost specks and a few four-point sparkles, only where nothing else is. */
  function decorate() {
    var r = rng(2026 + (wide ? 1 : 0)), n = 0, cols = t.dark ? ['#ffffff', '#b9a8ff', '#ff9ec7'] : ['#9aa6f5', '#cdbdf6', '#f6b8c4'];
    function free(x, y, rad) { var pad = rad + 18; for (var i = 0; i < busy.length; i++) { var b = busy[i]; if (x > b[0] - pad && x < b[0] + b[2] + pad && y > b[1] - pad && y < b[1] + b[3] + pad) return false; } return x > pad && y > pad && x < W - pad && y < H - pad; }
    for (var tries = 0; tries < 400 && n < (wide ? 34 : 46); tries++) {
      var x = r() * W, y = r() * H, big = r() < .16, rad = big ? 9 + r() * 7 : 1.5 + r() * 2.5;
      if (!free(x, y, rad)) continue; n++;
      g.fillStyle = cols[n % cols.length]; g.globalAlpha = big ? .55 : .35 + r() * .35;
      if (big) { g.beginPath(); for (var i = 0; i < 4; i++) { var a = i * Math.PI / 2; g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); g.lineTo(x + Math.cos(a + Math.PI / 4) * rad * .24, y + Math.sin(a + Math.PI / 4) * rad * .24); } g.closePath(); g.fill(); }
      else { g.beginPath(); g.arc(x, y, rad, 0, 6.2832); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  function footer(x, y, sz) {
    g.fillStyle = t.ink; g.font = '400 ' + sz + 'px "Departure Mono", ui-monospace, monospace'; g.textAlign = 'left'; sp(0); g.fillText('npx slopie', x, y);
    mono(sz * .75, t.label, 'right'); g.fillText('100% LOCAL', W - x, y);
    claim(0, y - sz * 1.2, W, sz * 1.6);
  }
  if (!wide) {
    var m = 84;
    mono(26, t.ink); g.fillText(label, m, 120); mono(26, t.label, 'right'); g.fillText('SLOPIE', W - m, 120); claim(0, 86, W, 50);
    var y = 128 + heroAt((W - 720) / 2, 120, 720) * .8;
    var foot = 1872, pm = 60, pw = W - 2 * pm, ph = panelBody(pm, 0, pw, 60, 128, 26, 23, true), py = foot - 70 - ph;
    // measure, then share what is left between the blocks: the emblem is the hero, no dead gap anywhere
    var s1 = fitSize(pr.name.toLowerCase(), function (z) { display(z, t.ink, 'center'); }, W - 2 * m, 120, 48);
    body(34, t.label, 'center'); var tl = wrap(pr.line, 860).slice(0, 2);
    var chipH = chips.length ? 64 * .34 * 1.9 + 64 * .8 + 20 * 2.5 : 0;
    var fixed = s1 * .8 + 20 + tl.length * 46 + 24 * 2.1 + chipH, room = py - y - fixed;
    var es = clamp(room - 60, 400, 560), gap = (room - es * .9) / 5;
    emblemAt(W / 2, y + gap * .6 + es * .45, es); y += gap * .6 + es * .9 + gap * .9;
    display(s1, t.ink, 'center'); g.fillText(pr.name.toLowerCase(), W / 2, y + s1 * .8); claim(m, y, W - 2 * m, s1); y += s1 * .8 + 20;
    body(34, t.label, 'center');
    tl.forEach(function (ln, i) { g.fillText(ln, W / 2, y + 34 + i * 46); claim(m, y + i * 46, W - 2 * m, 46); });
    y += tl.length * 46 + gap * .9;
    y += pills(W / 2, y, 24, 'center') + gap * 1.15;
    if (chips.length) chipRow(m, y, W - 2 * m, 64, 20, 22);
    panel(pm, py, pw, ph); panelBody(pm, py, pw, 60, 128, 26, 23);
    footer(m, foot, 28);
  } else {
    var L = 80, x = 720, maxW = W - x - 60;
    mono(22, t.ink); g.fillText(label, L, 84); mono(22, t.label, 'right'); g.fillText('SLOPIE', W - L, 84); claim(0, 56, W, 40);
    // a smaller year so the emblem can be the hero of the left column
    var hw = 480, hh = heroAt(L + (560 - hw) / 2 + 20, 104, hw);
    emblemAt(L + 300, 104 + hh * .8 + 238, 480);
    var s2 = fitSize(pr.name.toLowerCase(), function (z) { display(z, t.ink); }, maxW, 96, 40); display(s2, t.ink);
    var yy = 120 + s2 * .8; g.fillText(pr.name.toLowerCase(), x - 4, yy); claim(x, 120, maxW, s2);
    body(26, t.label); yy += 14;
    wrap(pr.line, maxW).slice(0, 2).forEach(function (ln) { yy += 36; g.fillText(ln, x, yy); claim(x, yy - 28, maxW, 36); });
    yy += 26; yy += pills(x, yy, 18);
    var wfoot = 864, px0 = x - 24, pw2 = W - 80 - px0, wph = panelBody(px0, 0, pw2, 38, 88, 18, 15, true), wpy = wfoot - 46 - wph;
    var wchip = chips.length ? 46 * .34 * 1.9 + 46 * .8 + 15 * 2.5 : 0, wgap = (wpy - yy - wchip) / 2;
    if (chips.length) chipRow(px0, yy + wgap, pw2, 46, 15, 16);
    panel(px0, wpy, pw2, wph); panelBody(px0, wpy, pw2, 38, 88, 18, 15);
    footer(L, wfoot, 22);
  }
  decorate();
  // the frost grain, last
  if (grainTile) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = t.grain; g.globalCompositeOperation = t.blend; g.fillStyle = g.createPattern(grainTile, 'repeat'); g.fillRect(0, 0, cv.width, cv.height); g.restore(); }
  return cv;
}

var shareName = store('slopie.shareName');
if (shareName === null) shareName = D.name;
var shareView = document.getElementById('share-view'), previewCv = null, previewPending = false, previewRequest = 0;
function drawPreview() {
  if (!previewCv) return;
  previewPending = document.hidden;
  if (previewPending) return;
  var target = previewCv, request = ++previewRequest;
  shareAssets(function (keys) {
    if (previewCv !== target || request !== previewRequest) return;
    if (document.hidden) { previewPending = true; return; }
    var src = renderShare(false, 720, keys); previewCv.width = src.width; previewCv.height = src.height;
    previewCv.getContext('2d').drawImage(src, 0, 0);
  });
}
function saveShare(wide) { fontsReady(function () { shareAssets(function (keys) { download(renderShare(wide, null, keys), wide ? 'wide' : 'story'); }); }); }

/* ── posting: the image cannot ride along on a web intent, so it goes to the clipboard first ── */
// the only two network addresses in the page: opened in a new tab, only on a click
var INTENT = { x: 'https://x.com/intent/post?text=', linkedin: 'https://www.linkedin.com/feed/?shareActive=true&text=' };
var NAMES = { x: 'x', linkedin: 'linkedin' };
var storyPng = null; // {key, p: Promise<Blob>, blob}
function pngKey() { return (isDark() ? 'd' : 'l') + '|' + shareName; }
/** The story PNG as a promise, rendered once per theme and name. */
function storyBlob() {
  var key = pngKey();
  if (storyPng && storyPng.key === key) return storyPng.p;
  var rec = { key: key, blob: null };
  var options = { dark: isDark(), name: shareName };
  storyPng = rec;
  rec.p = new Promise(function (resolve) {
    fontsReady(function () {
      shareAssets(function (keys) {
        try {
          renderShare(false, null, keys, options).toBlob(function (blob) {
            rec.blob = blob;
            if (!blob && storyPng === rec) storyPng = null;
            resolve(blob);
          }, 'image/png');
        } catch (e) { if (storyPng === rec) storyPng = null; resolve(null); }
      }, shareKeys(options.dark));
    });
  });
  return rec.p;
}
/** A PNG Blob from a canvas, synchronously (keeps the click's user activation for navigator.share). */
function blobNow(canvas) {
  var u = canvas.toDataURL('image/png'), bin = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: 'image/png' });
}
function fileName(what) { return 'slopie-' + D.label.replace(/\s+/g, '-') + '-' + what + '.png'; }
var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
function openTab(url) { var a = el('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.appendChild(a); a.click(); a.remove(); }
/** Start both the clipboard write and composer navigation while the click is active. */
function postTo(where) {
  var url = INTENT[where] + encodeURIComponent(post()), png = storyBlob(), write;
  try {
    if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
      var image = png.then(function (blob) { if (!blob) throw new Error('no PNG'); return blob; });
      image.catch(function () {}); // ClipboardItem construction can itself fail.
      write = navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
    } else write = Promise.reject(new Error('no clipboard'));
  } catch (e) { write = Promise.reject(e); }
  var m = magic(where, url);
  openTab(url);
  write.then(m.copied, function () {
    png.then(function (b) {
      if (!b) { m.failed(); return; }
      try { saveBlob(b, fileName('story')); m.saved(); } catch (e) { m.failed(); }
    }, m.failed);
  });
}
var canShareFiles = (function () {
  try { return !!(navigator.canShare && window.File && navigator.canShare({ files: [new File([new Blob([''], { type: 'image/png' })], 'card.png', { type: 'image/png' })] })); } catch (e) { return false; }
})();
/** The native share sheet (Safari, phones): image and text in one step. */
function nativeShare() {
  var b = storyPng && storyPng.key === pngKey() && storyPng.blob;
  if (!b) { var keys = shareKeys(); b = blobNow(renderShare(false, null, keys)); }
  var file = new File([b], fileName('story'), { type: 'image/png' });
  navigator.share({ files: [file], text: post() }).catch(function (e) { if (!e || e.name !== 'AbortError') toast('could not share'); });
}

/** The overlay: the card shrinks into a clipboard chip, then the key caps say what to press. */
var magicEl = null;
function magic(where, url) {
  closeMagic();
  var o = el('div', 'magic'), box = el('div', 'magic-box'), fly = el('canvas', 'mg-fly'), chip = el('div', 'mg-chip'), title = el('p', 'mg-title', 'copying your card…'), keys = el('p', 'mg-keys');
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'post on ' + NAMES[where]);
  title.setAttribute('aria-live', 'polite');
  chip.appendChild(icon('clip')); chip.appendChild(el('span', '', 'card.png'));
  if (previewCv && previewCv.width) { fly.width = 180; fly.height = 320; fly.getContext('2d').drawImage(previewCv, 0, 0, 180, 320); }
  var mod = isMac ? '⌘' : 'Ctrl';
  add(keys, document.createTextNode('press '), el('kbd', '', mod), el('kbd', '', 'V'), document.createTextNode(' in the post box'));
  var again = el('button', 'pill'), done = el('button', 'pill ghost');
  again.appendChild(icon('send')); again.appendChild(el('span', '', 'open ' + NAMES[where]));
  done.appendChild(el('span', '', 'done'));
  again.addEventListener('click', function (e) { e.stopPropagation(); openTab(url); });
  done.addEventListener('click', function (e) { e.stopPropagation(); closeMagic(); });
  o.addEventListener('click', function (e) { if (e.target === o) closeMagic(); });
  o.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMagic(); e.stopPropagation(); });
  add(box, add(el('div', 'mg-stage'), chip, fly), title, keys, add(el('div', 'mg-btns'), again, done));
  o.appendChild(box); document.body.appendChild(o); magicEl = o;
  pre(keys);
  anim(o, [{ opacity: 0 }, { opacity: 1 }], { dur: 220, easing: 'ease-out' });
  anim(box, [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { feel: 'settle' });
  // the card flies down into the chip and is swallowed by it
  anim(fly, [{ opacity: 0, transform: 'translateY(-8px) scale(1.04)' }, { opacity: 1, transform: 'translateY(0) scale(1)', offset: .2 }, { opacity: 1, transform: 'translateY(36px) scale(.46) rotate(-4deg)' }], { dur: 900, delay: 150, easing: 'cubic-bezier(.5,0,.3,1)' });
  anim(chip, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { feel: 'pop', delay: 120 });
  var timer = 0;
  setTimeout(function () { try { done.focus({ preventScroll: true }); } catch (e) { /* old browser */ } }, 60);
  function settle(text, ok) {
    if (magicEl !== o) return;
    title.textContent = text; o.classList.toggle('ok', ok); o.classList.toggle('saved', !ok);
    if (!ok) keys.textContent = text === 'could not save your card' ? 'try saving the story image again' : 'drag it into the post';
    shown(keys); anim(keys, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { feel: 'settle', delay: reduced ? 0 : 700 });
    anim(chip, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { dur: 420, delay: reduced ? 0 : 900, easing: 'ease-out', fill: 'none' });
    if (!reduced) for (var i = 0; i < 8; i++) {
      var sp = el('i', 'mg-spark'), ang = i / 8 * 6.2832, d = 46 + (i % 3) * 10;
      chip.appendChild(sp);
      anim(sp, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.3)' }, { opacity: 1, transform: 'translate(calc(-50% + ' + (Math.cos(ang) * d * .5).toFixed(1) + 'px), calc(-50% + ' + (Math.sin(ang) * d * .5).toFixed(1) + 'px)) scale(1)', offset: .4 }, { opacity: 0, transform: 'translate(calc(-50% + ' + (Math.cos(ang) * d).toFixed(1) + 'px), calc(-50% + ' + (Math.sin(ang) * d).toFixed(1) + 'px)) scale(.4)' }], { dur: 760, delay: 920, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  return {
    copied: function () { settle('your card is on your clipboard', true); },
    saved: function () { settle('card download started', false); },
    failed: function () { settle('could not save your card', false); }
  };
}
function closeMagic() { if (!magicEl) return; var o = magicEl; magicEl = null; var a = anim(o, [{ opacity: 1 }, { opacity: 0 }], { dur: 180, easing: 'ease-in' }); if (a) a.onfinish = function () { o.remove(); }; else o.remove(); }

function openShare(T) {
  shareView.textContent = '';
  var frame = el('div', 'share-frame'), posts = el('div', 'share-post'), btns = el('div', 'share-btns');
  previewCv = el('canvas', 'share-card'); previewCv.setAttribute('role', 'img'); previewCv.setAttribute('aria-label', 'your share card');
  frame.appendChild(previewCv);
  var B = D.eggs && D.eggs.share || {};
  function button(parent, label, ic, fn, cls) {
    var x = el('button', 'pill' + (cls ? ' ' + cls : '')); x.appendChild(icon(ic)); x.appendChild(el('span', '', label));
    x.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); parent.appendChild(x); return x;
  }
  button(posts, B.x || 'post on x', 'send', function () { postTo('x'); });
  button(posts, B.linkedin || 'post on linkedin', 'send', function () { postTo('linkedin'); });
  if (canShareFiles) button(posts, B.native || 'share…', 'share', nativeShare);
  button(btns, B.story || 'save story', 'down', function () { saveShare(false); }, 'ghost');
  button(btns, B.wide || 'save wide', 'wide', function () { saveShare(true); }, 'ghost');
  button(btns, B.post || 'copy post', 'copy', copyPost, 'ghost');
  button(btns, B.replay || 'replay', 'replay', function () { go(0); }, 'ghost');
  var nameLabel = el('label', 'share-name', 'name on card'), nameInput = el('input');
  nameInput.type = 'text'; nameInput.maxLength = 24; nameInput.autocomplete = 'off'; nameInput.spellcheck = false;
  nameInput.value = shareName;
  var warm = 0;
  nameInput.addEventListener('input', function () {
    shareName = nameInput.value.trim();
    store('slopie.shareName', shareName);
    drawPreview();
    clearTimeout(warm); warm = setTimeout(storyBlob, 600);
  });
  T.onDispose(function () { clearTimeout(warm); });
  nameInput.addEventListener('keydown', function (e) { e.stopPropagation(); });
  nameLabel.appendChild(nameInput);
  add(shareView, frame, add(el('div', 'share-controls'), posts, btns, nameLabel));
  document.body.classList.add('sharing');
  // selfie time: perched just above the card's top-right corner
  Buddy.show({ pose: { prop: 'selfie', eyes: 'happy', mouth: 'grin' }, delay: 500, at: function (r, host) {
    var b = layoutBox(frame, host), z = clamp(b.w * .22, 70, 100); return { x: b.x + b.w - z * 1.02, y: b.y - z * .96, s: z };
  } }, shareView);
  Loop.refresh();
  drawPreview();
  pre(frame);
  T.at(80, function () { shown(frame); T.anim(frame, [{ opacity: 0, transform: 'translateY(30px) scale(.96)' }, { opacity: 1, transform: 'none' }], { feel: 'soft' }); });
  var all = Array.prototype.slice.call(posts.children).concat(Array.prototype.slice.call(btns.children));
  all.forEach(function (b, i) { pre(b); T.at(520 + i * 60, function () { shown(b); T.anim(b, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { feel: 'pop' }); }); });
  T.at(1400, storyBlob); // the PNG is ready before anyone clicks "post"
}
function closeShare() { closeMagic(); document.body.classList.remove('sharing'); previewCv = null; previewPending = false; Loop.refresh(); }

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
    try { toast(document.execCommand('copy') ? 'post copied' : 'copy failed'); } catch (e) { toast('copy failed'); } ta.remove();
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { toast('post copied'); }, fallback); return; }
  } catch (e) { /* use the legacy clipboard path */ }
  fallback();
}
function saveBlob(blob, name) {
  var a = el('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
}
function download(canvas, what) {
  canvas.toBlob(function (blob) {
    if (!blob) { toast('could not save'); return; }
    saveBlob(blob, fileName(what)); toast('saved ' + fileName(what));
  }, 'image/png');
}
var toastT = 0;
function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove('on'); }, 2200); }
