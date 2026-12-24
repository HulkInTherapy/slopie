// share: the two share images (story 1080×1920, wide 1600×900) and the share page. Counts and fixed labels
// plus the name chosen for the card.
function sharePal(dark) {
  return (dark === undefined ? isDark() : dark)
    ? {dark: true, paper: '#070a1f', paper2: '#101a5c', ink: '#e6edff', label: '#c5d5f6', line: 'rgba(238,240,255,.18)',
      acc: '#b9a8ff', onAcc: '#070a1f', chipSolid: '#1a2160', panelSolid: '#172950', cellOff: 'rgba(238,240,255,.12)', grain: .12, blend: 'screen'}
    : {dark: false, paper: '#f4f5f9', paper2: '#e4edff', ink: '#233965', label: '#455780', line: 'rgba(26,29,43,.16)',
      acc: '#4c5bf0', onAcc: '#ffffff', chipSolid: '#f7f7fc', panelSolid: '#e9efff', cellOff: 'rgba(26,29,43,.09)', grain: .10, blend: 'multiply'};
}
var shareImgs = {};
function shareKeys(dark) {
  var night = dark === undefined ? isDark() : dark;
  return [emblemKey(night), night ? 'hero-2026-dark' : 'hero-2026-light', snowKey(night), 'mascot-hero'];
}
function shareAssets(cb, keys) {
  keys = keys || shareKeys();
  var left = keys.length;
  keys.forEach(function (k) { loadImg(k, function (img) { shareImgs[k] = img; if (--left === 0) cb(keys); }); });
}

// Both formats share the same type scale within each row and the same colour
// key. Only aggregate counts, fixed labels and the editable name leave the page.
function renderShare(wide, scaleTo, keys, options) {
  var W = wide ? 1600 : 1080, H = wide ? 900 : 1920, k = scaleTo ? scaleTo / W : 1, cv = (options && options.canvas) || document.createElement('canvas'), t = sharePal(options && options.dark);
  cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  var g = cv.getContext('2d'); g.scale(k, k);
  keys = keys || [];
  var emblem = shareImgs[keys[0]] || shareImgs['mascot-hero'], hero = shareImgs[keys[1]], snow = shareImgs[keys[2]];
  var name = (options ? options.name : shareName) || 'My agents';
  var ink = t.ink, label = t.label;
  var tones = {
    common: ['#d4ceef','#675980'], rare: ['#9fdcff','#165591'],
    epic: ['#dcc1ff','#644097'], legendary: ['#ffe3a2','#80521d']
  }[pr.rarity];
  var accent = tones[t.dark ? 0 : 1];
  function sp(px) { if ('letterSpacing' in g) g.letterSpacing = px + 'px'; }
  function mono(sz, col, align) { g.font = '400 ' + sz + 'px "Departure Mono", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; sp(sz * .08); }
  function display(sz, col, align) { g.font = '560 ' + sz + 'px "Bricolage Grotesque", ui-sans-serif, sans-serif'; g.fillStyle = col; g.textAlign = align || 'left'; sp(-sz * .02); }
  function dots(sz, col, align) { g.font = '600 ' + sz + 'px "Doto", ui-monospace, monospace'; g.fillStyle = col; g.textAlign = align || 'left'; sp(0); }
  function body(sz, col, align) { g.font = '400 ' + sz + 'px "Geist", ui-sans-serif, sans-serif'; g.fillStyle = col; g.textAlign = align || 'left'; sp(0); }
  /** The largest size (≤ size) at which `text` fits maxW in the font setFont(size) picks. */
  function fitSize(text, setFont, maxW, size, min) { min = min || 14; setFont(size); var w = g.measureText(text).width; if (w > maxW) size = Math.max(min, Math.floor(size * maxW / w)); setFont(size); while (g.measureText(text).width > maxW && size > min) setFont(--size); return size; }
  function box(x, y, w, h, r, fill) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    if (fill) { g.fillStyle = fill; g.fill(); }
    g.lineWidth = 2; g.strokeStyle = t.dark ? 'rgba(216,233,255,.36)' : 'rgba(255,255,255,.9)'; g.stroke();
  }
  function fade(x, y, w, stops) {
    var grad = g.createLinearGradient(x, y, x + w, y);
    stops.forEach(function (c, i) { grad.addColorStop(i / (stops.length - 1), c); });
    return grad;
  }
  function title(text, cx, y, width, size) {
    var z = fitSize(text, function (v) { display(v, ink); }, width, size, 34);
    display(z, ink, 'center');
    g.fillText(text, cx, y, width);
  }
  function portrait(cx, cy, size) {
    if (!emblem) return;
    var ratio = size / Math.max(emblem.width, emblem.height), w = emblem.width * ratio, h = emblem.height * ratio;
    g.save(); g.translate(cx, cy + h * .445); g.scale(1, .13);
    var shadow = g.createRadialGradient(0, 0, 0, 0, 0, w * .54);
    shadow.addColorStop(0, t.dark ? '#050822' : '#8c9cce'); shadow.addColorStop(1, 'rgba(64,71,143,0)');
    g.fillStyle = shadow; g.fillRect(-w, -w, w * 2, w * 2); g.restore();
    g.drawImage(emblem, cx - w / 2, cy - h / 2, w, h);
  }
  function rarity(x, y, w, h) {
    box(x, y, w, h, h / 2, t.dark ? '#121c3c' : '#f6f9ff');
    var word = pr.rarity.slice(0, 1).toUpperCase() + pr.rarity.slice(1);
    display(h * .46, accent, 'right');
    var end = x + w - h * .38, gem = end - g.measureText(word).width - h * .34;
    g.fillText(word, end, y + h * .58);
    mono(h * .19, label, 'right'); g.fillText(pr.code, end, y + h * .83);
    g.save(); g.translate(gem, y + h * .42); g.scale(h / 100, h / 100);
    g.fillStyle = accent;
    var marks = {common:'M0 -18 Q3 -3 18 0 Q3 3 0 18 Q-3 3 -18 0 Q-3 -3 0 -18',
      rare:'M-20 -7 L-11 -16 H11 L20 -7 L0 17Z M-11 -7 L0 10 L11 -7Z',
      epic:'M0 -22 L17 0 L0 22 L-17 0Z M0 -12 L-8 0 L0 12 L8 0Z',
      legendary:'M-24 -15 L-11 -4 L0 -21 L11 -4 L24 -15 L18 10 H-18Z M-17 14 H17 V18 H-17Z'};
    g.fill(new Path2D(marks[pr.rarity]), 'evenodd'); g.restore();
    title(tierName, x + (gem - x) / 2, y + h * .635, gem - x - h * .84, h * .41);
  }
  var bill = D.bill, stats = [[D.tokens.short, 'tokens']];
  if (bill) stats.push(['$' + int(bill.usd), 'est. API cost']);
  stats.push([int(D.calendar.activeDays), 'active days']);
  var tierName = D.tiers[D.tokens.tier].name, chips = [
    {v: int(D.calendar.streak), l: 'day streak'}, {v: short(D.totals.prompts), l: 'prompts'},
    D.tools ? {v: short(D.tools.total), l: 'tool calls'} : {v: short(D.totals.sessions), l: 'sessions'}
  ];
  /** One column per stat, fixed gaps, one shared auto-fit size so no number ever touches its neighbour. */
  function statRow(x, y, w, big, lab, gap) {
    var cw = (w - gap * (stats.length - 1)) / stats.length, sz = big;
    stats.forEach(function (st) { sz = Math.min(sz, fitSize(st[0], function (z) { display(z, t.ink, 'center'); }, cw * .86, big, 24)); });
    var ls = lab;
    stats.forEach(function (st) { ls = Math.min(ls, fitSize(st[1].toUpperCase(), function (z) { mono(z, t.label, 'center'); }, cw, lab, 12)); });
    stats.forEach(function (st, i) {
      var cx = x + i * (cw + gap) + cw / 2;
      display(sz, t.ink, 'center'); g.fillText(st[0], cx, y + sz * .78);
      mono(ls, t.label, 'center'); g.fillText(st[1].toUpperCase(), cx, y + sz * .78 + ls * 2.3);
      if (i) { g.fillStyle = t.line; g.fillRect(x + i * (cw + gap) - gap / 2 - 1, y + sz * .05, 2, sz * .78 + ls * 2); }
    });
    return sz * .78 + ls * 2.3;
  }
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
      dots(vs, t.ink, 'center'); g.fillText(c.v, cx + cw / 2, y + pad + vs * .8);
      mono(ls, t.label, 'center'); g.fillText(c.l.toUpperCase(), cx + cw / 2, y + pad + vs * .8 + ls * 1.6 + ls * .4);
    });
    return h;
  }
  function details(x, y, w, h) {
    box(x, y, w, h, 40, fade(x, y, w, t.dark ? ['#172950','#101637','#1e1a3d'] : ['#f9fbff','#e9efff','#f6faff']));
    chipRow(x + 10, y + 9, w - 20, wide ? 46 : 54, wide ? 19 : 22, 6);
    var grid = D.calendar, start = Date.parse(grid.start + 'T00:00:00Z'), counts = grid.counts;
    var margin = 34, left = x + margin, right = x + w - margin, top = y + h * .455;
    g.fillStyle = t.line; g.fillRect(left, top - 23, right - left, 2);
    var offset = new Date(start).getUTCDay() || 0, cols = Math.max(53, Math.ceil((offset + counts.length) / 7));
    var dx = (right - left) / cols, dy = (h * .39) / 7, peak = Math.max.apply(null, counts.concat([1]));
    var sorted = counts.filter(Boolean).sort(function (a,b) { return a-b; });
    var levels = [.25, .5, .75, .92].map(function (p) { return sorted[Math.floor(sorted.length * p)]; });
    // Non-overlapping cells of one shade can share a path and a single fill.
    var shades = [[], [], [], [], [], [], []];
    counts.forEach(function (n, i) {
      var shade = !n ? 0 : n === peak ? 6 : 1 + levels.filter(function (v) { return n > v; }).length;
      shades[shade].push(i + offset);
    });
    shades.forEach(function (cells, shade) {
      if (!cells.length) return;
      g.fillStyle = shade ? accent : t.cellOff;
      g.globalAlpha = shade && shade !== 6 ? .42 + .13 * (shade - 1) : 1;
      g.beginPath();
      cells.forEach(function (i) {
        var px = left + Math.floor(i / 7) * dx, py = top + (i % 7) * dy;
        if (g.roundRect) g.roundRect(px, py, dx - 3, dy - 3, 2.5); else g.rect(px, py, dx - 3, dy - 3);
      });
      g.fill();
    });
    g.globalAlpha = 1;
    mono(wide ? 17 : 20, label);
    var caption = grid.span === 'year' ? 'DAILY PROMPTS' : 'PROMPTS · LAST 53 WEEKS';
    g.fillText(caption, left, y + h - 24);
    if (sorted.length) {
      g.textAlign = 'right';
      var at = new Date(start + counts.indexOf(peak) * 86400000).toISOString().slice(0,10);
      g.fillText('PEAK  ' + day(at).toUpperCase() + ' · ' + int(peak), right, y + h - 24, w * .46);
    }
  }
  g.fillStyle = t.paper; g.fillRect(0, 0, W, H);
  if (snow) {
    var scale = Math.max(W / snow.width, H / snow.height), sw = snow.width * scale, sh = snow.height * scale;
    g.drawImage(snow, wide ? 0 : (W - sw) * .15, wide ? (H - sh) / 2 : 0, sw, wide ? sh : 1250);
    if (!wide) {
      var veil = g.createLinearGradient(0, 882, 0, 1240);
      veil.addColorStop(0, rgba(t.paper, 0)); veil.addColorStop(1, t.dark ? '#070a20' : '#e4edff');
      g.fillStyle = veil; g.fillRect(0, 882, W, H - 882);
    }
  }
  var hx = wide ? 143 : 65, hy = wide ? 69 : 58, hw = wide ? 414 : 272;
  if (hero && D.year === 2026) g.drawImage(hero, hx, hy, hw, hw * hero.height / hero.width);
  else title(D.label, hx + hw / 2, hy + hw * .29, hw, hw * .37);
  display(wide ? 32 : 46, ink, wide ? 'left' : 'right'); g.fillText('slopie', wide ? 62 : W - 74, wide ? 69 : 105);
  mono(wide ? 22 : 25, label, 'right'); g.fillText('WRAPPED', W - 74, wide ? 69 : 147);
  var cx = wide ? 350 : 540;
  portrait(cx, wide ? 495 : 710, wide ? 436 : 494);
  title(pr.name, cx, wide ? 778 : 1010, wide ? 595 : 930, wide ? 53 : 66);
  if (wide) {
    title(name, 1110, 174, 805, 98);
    rarity(696, 229, 830, 108);
    statRow(688, 380, 848, 58, 20, 12);
    details(677, 504, 864, 319);
  } else {
    title(name, 540, 365, 944, 118);
    rarity(58, 1060, 964, 132);
    statRow(50, 1244, 980, 72, 24, 18);
    details(44, 1414, 992, 400);
  }
  mono(wide ? 18 : 23, label); g.fillText('npx slopie wrapped', 66, H - 45);
  mono(wide ? 16 : 20, label, 'right'); g.fillText('100% LOCAL', W - 66, H - 45);
  // the frost grain, last
  if (!scaleTo && grainTile) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = t.grain; g.globalCompositeOperation = t.blend; g.fillStyle = g.createPattern(grainTile, 'repeat'); g.fillRect(0, 0, cv.width, cv.height); g.restore(); }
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
    // Cached assets resolve synchronously. Paint only the latest edit or theme in this frame.
    requestAnimationFrame(function () {
      if (previewCv !== target || request !== previewRequest) return;
      if (document.hidden) { previewPending = true; return; }
      renderShare(false, 720, keys, {canvas:target, dark:isDark(), name:shareName});
    });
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
    var x = el('button', cls === 'tile' ? 'tile' : 'pill' + (cls ? ' ' + cls : '')); x.appendChild(icon(ic)); x.appendChild(el('span', '', label));
    x.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); parent.appendChild(x); return x;
  }
  // "post on", then the logos say the rest
  function logo(name, ic, fn) {
    var x = el('button', 'pill'); x.appendChild(icon(ic)); x.setAttribute('aria-label', name); x.title = name;
    x.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); posts.appendChild(x);
  }
  posts.appendChild(el('span', 'post-on', B.on || 'post on'));
  logo('post on x', 'x', function () { postTo('x'); });
  logo('post on linkedin', 'linkedin', function () { postTo('linkedin'); });
  if (canShareFiles) logo('share', 'share', nativeShare);
  button(btns, B.story || 'save story', 'down', function () { saveShare(false); }, 'tile').setAttribute('aria-label', 'save story image');
  button(btns, B.wide || 'save wide', 'wide', function () { saveShare(true); }, 'tile').setAttribute('aria-label', 'save wide image');
  button(btns, B.post || 'copy post', 'copy', copyPost, 'tile');
  button(btns, B.replay || 'replay', 'replay', function () { go(0); }, 'tile');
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
  add(shareView, frame, add(el('div', 'share-controls'), el('h2', 'share-title', B.title), el('p', 'share-sub', B.sub), nameLabel, posts, btns));
  document.body.classList.add('sharing');
  Buddy.show(null, card);
  Loop.refresh();
  drawPreview();
  if (!reduced) {
    T.anim(frame, [{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],
      {dur:460, fill:'backwards'});
    T.anim(posts.parentNode, [{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],
      {dur:380, delay:150, fill:'backwards'});
  }
  // The full-resolution PNG is only needed after an explicit share action.
}
function closeShare() { closeMagic(); document.body.classList.remove('sharing'); previewCv = null; previewPending = false; Loop.refresh(); }

function fontsReady(cb) {
  var f = document.fonts; if (!f || !f.load) { cb(); return; }
  Promise.all(['560 100px "Bricolage Grotesque"', '600 100px "Doto"', '400 20px "Departure Mono"', '400 20px "Geist"'].map(function (x) { return f.load(x); })).then(cb, cb);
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
