// Run with PLAYWRIGHT_MODULE and CHROME_EXECUTABLE pointed at a local Playwright/Chrome install.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

function luminance(color) {
  const channels = color.startsWith('#')
    ? color.slice(1).match(/../g).map(n => parseInt(n, 16))
    : color.match(/[\d.]+/g).slice(0, 3).map(Number);
  const [r, g, b] = channels.map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

function variant(html, change) {
  return html.replace(/(<script type="application\/json" id="wrapped-data">)(.*?)<\/script>/, (_, tag, json) => {
    const data = JSON.parse(json);
    change(data);
    return tag + JSON.stringify(data).replaceAll('<', '\\u003c') + '</script>';
  });
}

async function show(page, id) {
  const card = page.locator('#card');
  await page.waitForSelector('#card[data-slide]', {state:'attached'});
  for (let i = 0; i < 24; i++) {
    const current = await card.getAttribute('data-slide');
    if (current === id) break;
    if (current === 'share') {
      await page.getByRole('button', {name: 'replay'}).click();
      await page.mouse.move(0, 0);
    } else await page.keyboard.press('ArrowRight');
  }
  await page.locator(`.s-${id}.on:not(.out)`).waitFor({state: 'attached'});
}

test('Wrapped polish on the synthetic demo', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'wrapped-browser-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const demo = join(dir, 'demo.html');
  execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/make-wrapped-demo.mjs', import.meta.url)), demo]);
  const excerpt = 'Can you check the Synthetic API?';
  const html = readFileSync(demo, 'utf8').replace(/("(?:first|last)":\{"text":)"[^"]+"/g, `$1${JSON.stringify(excerpt)}`);
  writeFileSync(demo, html);
  const browser = await chromium.launch({executablePath: process.env.CHROME_EXECUTABLE});
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  await page.addInitScript(() => localStorage.setItem('slopie.muted','1'));
  page.on('pageerror', err => { throw err; });

  await t.test('interrupting a hop starts the next hop where the guide is visible', async () => {
    const tab = await browser.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'no-preference'});
    try {
      await tab.addInitScript(() => localStorage.setItem('slopie.muted', '1'));
      await tab.goto(pathToFileURL(demo).href);
      await show(tab, 'hello');
      const jump = await tab.evaluate(() => {
        const act = document.querySelector('.b-act'), guide = act.closest('button');
        const next = () => document.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight'}));
        const anchor = () => {
          const m = new DOMMatrix(getComputedStyle(act).transform);
          return [guide.offsetLeft + guide.offsetWidth * .484 + m.e, guide.offsetTop + guide.offsetHeight * .82 + m.f];
        };
        next();
        for (const motion of act.getAnimations()) { motion.pause(); motion.currentTime = 170; }
        const before = anchor();
        next();
        const after = anchor();
        return Math.hypot(before[0] - after[0], before[1] - after[1]);
      });
      assert.ok(jump < 3, 'interrupted hop jumped ' + jump + 'px');
    } finally { await tab.close(); }
  });

  await t.test('modified navigation shortcuts leave the story alone', async () => {
    await page.goto(pathToFileURL(demo).href);
    await show(page, 'first');
    await page.keyboard.press('Control+ArrowRight');
    assert.equal(await page.locator('#card').getAttribute('data-slide'), 'first');
  });

  await t.test('a burst of name edits paints only the last share preview', async () => {
    await page.goto(pathToFileURL(demo).href);
    await show(page, 'share');
    await page.waitForFunction(() => document.querySelector('.share-card')?.width === 720);
    const names = await page.evaluate(async () => {
      const input = document.querySelector('.share-name input');
      const ctx = document.querySelector('.share-card').getContext('2d');
      const draw = ctx.fillText, seen = [];
      ctx.fillText = function (text, ...args) {
        if (text.startsWith('Finch')) seen.push(text);
        return draw.call(this, text, ...args);
      };
      for (let i = 1; i <= 5; i++) {
        input.value = 'Finch ' + i;
        input.dispatchEvent(new Event('input'));
      }
      await new Promise(requestAnimationFrame);
      localStorage.removeItem('slopie.shareName');
      return seen;
    });
    assert.deepEqual(names, ['Finch 5']);
  });

  await t.test('first and last quotes use Geist and keep the original case', async () => {
    await page.goto(pathToFileURL(demo).href);
    for (const id of ['first', 'last']) {
      await show(page, id);
      const quote = await page.locator(`.s-${id} .note q`).evaluate(q => {
        const style = getComputedStyle(q);
        return {text: q.textContent, font: style.fontFamily, size: style.fontSize, casing: style.textTransform};
      });
      assert.match(quote.font, /^Geist\b/);
      assert.deepEqual({text: quote.text, casing: quote.casing}, {text: excerpt, casing: 'none'});
      assert.ok(parseFloat(quote.size) >= 17, quote.size);
    }
  });

  await t.test('the tool chapter ranks public labels and keeps the full recorded count', async () => {
    await page.goto(pathToFileURL(demo).href);
    await show(page, 'tools');
    assert.match(await page.locator('.s-tools .hl').innerText(), /28,410 tool calls/);
    assert.deepEqual(await page.locator('.tool-name').allTextContents(), ['Bash', 'Read', 'Edit', 'Grep', 'Write']);
    assert.equal(await page.locator('.tool-n').first().textContent(), '10,625');
    await show(page, 'priciest');
    const price = page.locator('.s-priciest .num');
    await price.waitFor();
    assert.equal(await price.evaluate(el => getComputedStyle(el).opacity), '1');
  });

  await t.test('small offline phones get a large welcome, one portrait and no intermediate sharing or tool bars', async () => {
    const tab = await browser.newPage({viewport:{width:320,height:568}, reducedMotion:'reduce', isMobile:true});
    try {
      await tab.context().setOffline(true);
      await tab.addInitScript(() => {
        localStorage.setItem('slopie.muted','1');
        Object.defineProperty(navigator, 'hardwareConcurrency', {value: 2});
      });
      await tab.goto(pathToFileURL(demo).href);
      await show(tab, 'hello');
      const guide = tab.locator('#card .buddy');
      await guide.locator('[data-suit="party"]').waitFor();
      const intro = await guide.boundingBox();
      assert.ok(intro.height >= 145, JSON.stringify(intro));
      assert.equal(await tab.locator('#share').count(), 0);
      await show(tab, 'tools');
      await guide.locator('[data-suit="hard-hat"]').waitFor();
      assert.ok((await guide.boundingBox()).height > 96);
      assert.equal(await tab.locator('.tool-track').count(), 0);
      await show(tab, 'personality');
      const portrait = tab.locator('.s-personality .portrait-art');
      await portrait.evaluate(img => img.decode());
      assert.ok((await portrait.boundingBox()).height > 175);
      assert.equal(await tab.locator('.pcard,.foil').count(), 0);
      assert.equal(await guide.isVisible(), false);
      assert.ok((await tab.locator('.portrait-traits').boundingBox()).y < 535);
      await show(tab, 'share');
      await tab.locator('.share-card').waitFor();
    } finally { await tab.close(); }
  });

  await t.test('inline headline numbers meet 4.5:1 on the paper in both themes', async () => {
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme});
      await page.goto(pathToFileURL(demo).href);
      if (await page.locator('html').getAttribute('data-theme') !== colorScheme) await page.locator('#theme').click();
      for (const id of ['days', 'clock', 'manners', 'length', 'projects', 'team']) {
        await show(page, id);
        const number = await page.locator(`.s-${id} .hl :is(.dn, .num.inline)`).first().evaluate(el => {
          const style = getComputedStyle(el), card = el.closest('#card');
          const paper = getComputedStyle(card).getPropertyValue(card.dataset.mood === 'night' ? '--card-bg' : '--paper').trim();
          return {color: style.color, paper, weight: style.fontWeight, font: style.fontFamily, opacity: style.opacity};
        });
        const values = [luminance(number.color), luminance(number.paper)];
        const ratio = (Math.max(...values) + .05) / (Math.min(...values) + .05);
        assert.ok(ratio >= 4.5, `${id} in ${colorScheme}: ${ratio}`);
        assert.match(number.font, /^"?Doto\b/);
        assert.equal(number.weight, '600');
        assert.equal(number.opacity, '1');
      }
    }
  });

  await t.test('the share page fits: beside the card on a wide window, under it on a phone', async () => {
    for (const [width, height] of [[1440, 900], [1280, 720], [390, 844], [320, 568]]) {
      const at = `at ${width} × ${height}`, wide = width >= 900;
      await page.setViewportSize({width, height});
      await show(page, 'share');
      const buttons = page.locator('.share-btns button');
      await buttons.last().waitFor();
      await page.evaluate(() => document.fonts.ready);
      const card = await page.locator('.share-card').boundingBox();
      const boxes = [];
      for (const button of await buttons.all()) {
        const box = await button.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, `a button leaves the window ${at}`);
        assert.ok(wide ? box.x >= card.x + card.width + 16 : box.y >= card.y + card.height + 8, `a button touches the card ${at}`);
        assert.ok(Math.min(box.width, box.height) >= 40, `a button is too small to tap ${at}: ${box.width} × ${box.height}`);
        assert.ok(await button.evaluate(el => el.scrollWidth <= el.clientWidth), `${await button.textContent()} overflows ${at}`);
        for (const other of boxes) assert.ok(box.x >= other.x + other.width || other.x >= box.x + box.width || box.y >= other.y + other.height || other.y >= box.y + box.height, `buttons overlap ${at}`);
        boxes.push(box);
      }
      assert.equal(await page.locator('.share-post').innerText(), 'post on'); // logos, not words
      const names = await page.locator('.share-post button').evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
      assert.deepEqual(names.slice(0, 2), ['post on x', 'post on linkedin']);
      for (const button of await page.locator('.share-post button').all()) {
        const box = await button.boundingBox();
        assert.ok(box.width >= 40 && box.height >= 40 && box.x >= 0 && box.x + box.width <= width, `a logo button does not fit ${at}`);
      }
      assert.ok(card.y >= 0 && card.height > height * (wide ? .6 : .4), `the card is ${card.height} tall ${at}`);
      const left = Math.min(card.x, ...boxes.map(b => b.x)), right = Math.max(card.x + card.width, ...boxes.map(b => b.x + b.width));
      assert.ok(Math.abs((left + right) / 2 - width / 2) <= 24, `off centre ${at}: ${left}–${right}`);
      const field = await page.getByRole('textbox', {name: 'name on card'}).boundingBox();
      assert.ok(field.y >= 0 && field.y + field.height <= height - 4);
      await show(page, 'hello');
    }
    await page.setViewportSize({width: 1280, height: 720});
  });

  await t.test('no chapter overflows its card, on the smallest phone and on a desktop', async () => {
    for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
      await page.setViewportSize({width, height});
      await page.goto(pathToFileURL(demo).href);
      await show(page, 'hello');
      for (let i = 0; i < 24; i++) {
        const id = await page.locator('#card').getAttribute('data-slide');
        if (id === 'share') break;
        await page.locator(`.s-${id}.on:not(.out)`).waitFor({state: 'attached'});
        const over = await page.locator(`.s-${id}.on:not(.out)`).evaluate(slide => {
          const card = slide.closest('#card').getBoundingClientRect();
          return [...slide.querySelectorAll('.hl, .sub, .num, button')].map(el => ({text: el.textContent.slice(0, 40), box: el.getBoundingClientRect()}))
            .filter(({box}) => box.width && (box.left < card.left - 1 || box.right > card.right + 1 || box.bottom > card.bottom + 1)).map(o => o.text);
        });
        assert.deepEqual(over, [], `${id} at ${width} × ${height}`);
        await page.keyboard.press('ArrowRight');
      }
    }
    await page.setViewportSize({width: 1280, height: 720});
  });

  await t.test('the share name starts prefilled and clearing it persists only in localStorage', async () => {
    await show(page, 'share');
    const field = page.getByRole('textbox', {name: 'name on card'});
    const defaultName = await field.inputValue();
    assert.ok(defaultName);
    await field.fill('Synthetic');
    assert.equal(await page.evaluate(() => localStorage.getItem('slopie.shareName')), 'Synthetic');
    await field.fill('');
    await page.reload();
    await show(page, 'share');
    assert.equal(await field.inputValue(), '');
    await page.evaluate(() => localStorage.removeItem('slopie.shareName'));
    await show(page, 'hello');
  });

  await t.test('skipping the 50B reveal removes both overlays immediately', async () => {
    const unlockDemo = join(dir, 'unlock.html');
    writeFileSync(unlockDemo, variant(html, data => {
      data.tokens = {...data.tokens, total: 50e9, short: '50B', tier: data.tiers.length - 1};
    }));
    const tab = await browser.newPage({reducedMotion: 'no-preference'});
    try {
      await tab.goto(pathToFileURL(unlockDemo).href);
      await show(tab, 'tokens');
      await tab.locator('#pause').click();
      await tab.locator('#card .dim').waitFor({state: 'attached'});
      assert.equal(await tab.locator('#card .cracks').count(), 1);
      const exit = await tab.evaluate(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight'}));
        const card = document.querySelector('#card');
        return {slide: card.dataset.slide, overlays: card.querySelectorAll('.dim, .cracks').length};
      });
      assert.notEqual(exit.slide, 'tokens');
      assert.equal(exit.overlays, 0);
    } finally { await tab.close(); }
  });

  await t.test('Chrome draws zero frames when the share screen is idle or the story is hidden', async () => {
    const tab = await browser.newPage({reducedMotion: 'no-preference'});
    try {
      await tab.addInitScript(() => {
        const probe = window.frameProbe = {frames: 0, draws: 0};
        const raf = window.requestAnimationFrame;
        window.requestAnimationFrame = cb => raf.call(window, time => { probe.frames++; cb(time); });
        for (const method of ['clearRect', 'fillRect', 'drawImage']) {
          const draw = CanvasRenderingContext2D.prototype[method];
          CanvasRenderingContext2D.prototype[method] = function (...args) { probe.draws++; return draw.apply(this, args); };
        }
      });
      const counters = () => tab.evaluate(() => ({...window.frameProbe}));
      const expectIdle = async label => {
        const start = await counters();
        await new Promise(resolve => setTimeout(resolve, 1000));
        const end = await counters();
        assert.deepEqual({frames: end.frames - start.frames, draws: end.draws - start.draws}, {frames: 0, draws: 0}, label);
      };
      await tab.goto(pathToFileURL(demo).href);
      await show(tab, 'share');
      await tab.waitForFunction(() => document.querySelector('.share-card')?.width === 720);
      await expectIdle('idle share screen');

      await show(tab, 'team');
      const start = await counters();
      await tab.waitForFunction(n => window.frameProbe.draws > n + 2, start.draws);
      // Headless Chrome keeps its tabs visible. Drive the visibility event with the page hidden.
      await tab.evaluate(() => {
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expectIdle('hidden tab');
      await tab.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      const after = await counters();
      await tab.waitForFunction(n => window.frameProbe.draws > n + 2, after.draws);
    } finally { await tab.close(); }
  });

  await t.test('reduced motion renders the team canvas once', async () => {
    const tab = await browser.newPage({reducedMotion: 'reduce'});
    try {
      await tab.addInitScript(() => {
        window.teamPaints = 0;
        const clear = CanvasRenderingContext2D.prototype.clearRect;
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          if (this.canvas.matches('.orbits canvas.field')) window.teamPaints++;
          return clear.apply(this, args);
        };
      });
      await tab.goto(pathToFileURL(demo).href);
      await show(tab, 'team');
      await tab.waitForFunction(() => window.teamPaints > 0);
      await new Promise(resolve => setTimeout(resolve, 350));
      assert.equal(await tab.evaluate(() => window.teamPaints), 1);
    } finally { await tab.close(); }
  });

  await t.test('the pilot launches into orbit, responds to clicks and keys, and leaves the canvas idle', async () => {
    const tab = await browser.newPage({reducedMotion: 'no-preference'});
    try {
      await tab.addInitScript(() => {
        localStorage.setItem('slopie.muted', '1');
        window.launchPaints = 0;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (...args) {
          if (this.canvas.matches('.orbits .field')) window.launchPaints++;
          return draw.apply(this, args);
        };
      });
      await tab.goto(pathToFileURL(demo).href);
      await show(tab, 'team');
      await tab.locator('#pause').click();
      const buddy = tab.locator('#card .buddy');
      const pilot = buddy.locator('[data-suit="pilot"]');
      await pilot.waitFor();
      await pilot.locator('.b-coat').evaluate(img => img.decode());
      await tab.waitForFunction(() => {
        const n = Number(document.querySelector('.s-team .num').textContent);
        return n > 0 && n < 266 && window.launchPaints > 0;
      });
      await tab.locator('.s-team .settled').waitFor({state:'attached'});
      assert.equal(await tab.locator('.s-team .num').textContent(), '266');
      assert.equal(await tab.locator('.s-team .launch-peak').textContent(), '88 in august alone.');
      const painted = await tab.evaluate(() => window.launchPaints);
      await buddy.click();
      await buddy.press('Enter');
      await buddy.press('Space');
      assert.equal(await pilot.getAttribute('data-eyes'), 'dizzy');
      assert.equal(await tab.locator('#card').getAttribute('data-slide'), 'team');
      assert.equal(await tab.evaluate(() => window.launchPaints), painted);
      await show(tab, 'last');
      await buddy.locator('[data-suit="letter"]').waitFor();
      assert.equal(await buddy.locator('.plush').getAttribute('data-eyes'), 'crying');
    } finally { await tab.close(); }
  });

  await t.test('large teams keep the exact launch count while limiting the star field', async () => {
    const largeDemo = join(dir, 'large-team.html');
    writeFileSync(largeDemo, variant(html, data => {
      data.managing = {total: 1001, months: [], firstMonth: null, peakMonth: null, peak: 0};
    }));
    const tab = await browser.newPage({reducedMotion: 'reduce', viewport: {width: 320, height: 568}});
    try {
      await tab.addInitScript(() => {
        window.stars = 0;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (...args) {
          if (this.canvas.matches('.orbits .field')) window.stars++;
          return draw.apply(this, args);
        };
      });
      await tab.goto(pathToFileURL(largeDemo).href);
      await show(tab, 'team');
      await tab.locator('.s-team .settled').waitFor({state: 'attached'});
      assert.equal(await tab.evaluate(() => window.stars), 1000);
      assert.equal(await tab.locator('.s-team .hl').getAttribute('aria-label'), 'you launched 1,001 subagents.');
      assert.equal(await tab.locator('.s-team .launch-key').textContent(), '1,001 launches across 1,000 stars');
      assert.equal(await tab.locator('.s-team .launch-peak').count(), 0);
      assert.equal(await tab.locator('.orbits .spin').evaluate(el => el.getAnimations({subtree:true}).length), 0);
    } finally { await tab.close(); }
  });

  await t.test('a team of twelve without monthly data draws all twelve sprites on one orbit', async () => {
    const smallDemo = join(dir, 'small-team.html');
    writeFileSync(smallDemo, variant(html, data => {
      data.managing = {total: 12, months: [], firstMonth: null, peakMonth: null, peak: 0};
    }));
    const tab = await browser.newPage({reducedMotion: 'reduce'});
    try {
      await tab.addInitScript(() => {
        window.ringRadii = [];
        window.teamSprites = 0;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (...args) {
          if (this.canvas.matches('.orbits canvas.field')) {
            const [, x, y, w, h] = args;
            const center = this.canvas.width / this.getTransform().a / 2;
            window.ringRadii.push(Math.round(Math.hypot(x + w / 2 - center, y + h / 2 - center)));
            window.teamSprites++;
          }
          return draw.apply(this, args);
        };
      });
      await tab.goto(pathToFileURL(smallDemo).href);
      await show(tab, 'team');
      await tab.locator('.s-team .num', {hasText: '12'}).waitFor();
      assert.deepEqual(await tab.evaluate(() => [window.teamSprites, new Set(window.ringRadii).size]), [12, 1]);
    } finally { await tab.close(); }
  });

  await t.test('the manners dial covers both totals with proportional arcs and decoded plush figures', async () => {
    await show(page, 'manners');
    const dial = page.locator('.s-manners.on:not(.out) .temper');
    await dial.waitFor();
    const totals = await page.locator('.reading .num').allTextContents();
    assert.deepEqual(totals, ['131', '22']);
    const arcs = await dial.locator('.temper-arc').evaluateAll(nodes =>
      nodes.map(n => parseFloat(n.getAttribute('stroke-dasharray')) + 1.4));
    assert.equal(arcs.length, 2);
    assert.ok(Math.abs(arcs[0] - 100 * 131 / 153) < .001);
    assert.ok(Math.abs(arcs[0] + arcs[1] - 100) < .001);
    assert.equal(await dial.locator('img').evaluateAll(async images => {
      await Promise.all(images.map(img => img.decode()));
      return images.filter(img => img.naturalWidth > 100).length;
    }), 2);
  });
});
