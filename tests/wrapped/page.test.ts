import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe, expect, it} from 'vitest';
import {assetKeysFor, CSP, renderWrappedPage, scriptJson} from '../../packages/cli/src/wrapped/page.js';
import {ASSETS} from '../../packages/cli/src/wrapped/assets.js';
import {CLIENT} from '../../packages/cli/src/wrapped/client.js';
import {line, plain} from '../../packages/cli/src/wrapped/copy.js';
import {wrappedModel, type WrappedData} from '../../packages/cli/src/wrapped/model.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';

// SYNTHETIC data only. The hostile strings below are test vectors, not anybody's history.
/** A top-level function of the runtime, as source (client modules declare them at column 0). */
const fnSource = (name: string) => { const i = CLIENT.indexOf(`\nfunction ${name}(`); return CLIENT.slice(i + 1, CLIENT.indexOf('\n}\n', i) + 2); };
const HOSTILE = ['</script><script>alert(1)</script>', '<img src=x onerror=alert(2)>', 'line\u2028break\u2029para', '<!-- <script>', '&amp; "quoted" \'single\'', '${7*7} {{7*7}}'];

function hostileData(): WrappedData {
  const d = wrappedModel(storySnapshot(), {year: 2026, name: HOSTILE[1]});
  return {...d,
    projects: {top: HOSTILE.map((name, i) => ({name, prompts: 100 - i})), total: 9, gotAway: {name: HOSTILE[0]!, idleDays: 40, prompts: 12}},
    priciest: {usd: 412, timesMedian: 330, day: '2026-08-21', model: HOSTILE[3]!, quote: HOSTILE.join(' ')},
    talk: {phrase: HOSTILE[0]!, phraseCount: 9, runnersUp: [{phrase: HOSTILE[2]!, count: 3}], petName: HOSTILE[1]!, petCount: 2, nudge: HOSTILE[5]!, nudgeCount: 4},
  };
}
const INTENTS = ['https://x.com/intent/post?text=', 'https://www.linkedin.com/feed/?shareActive=true&text='];
/** page.css as written. Read from disk: under vitest a `?raw` stylesheet import arrives empty, so the rendered <style> holds only the fonts. */
const PAGE_CSS = readFileSync(new URL('../../packages/cli/src/wrapped/page.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const dataBlock = (html: string) => /<script type="application\/json" id="wrapped-data">([\s\S]*?)<\/script>/.exec(html)![1]!;

describe('the Wrapped page', () => {
  const html = renderWrappedPage(hostileData());

  it('carries a CSP that allows no network source', () => {
    expect(CSP).toBe("default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:");
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style>'));
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
  });

  it('never fetches: no http(s) URL but the two post intents, no network API in the runtime', () => {
    const page = renderWrappedPage(wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'}));
    // the only network addresses: the X and LinkedIn composers, opened in a new tab on a click
    expect(page.match(/https?:\/\/[^\s'"]*/gi)).toEqual(INTENTS);
    expect(CLIENT).toContain(`var INTENT = { x: '${INTENTS[0]}', linkedin: '${INTENTS[1]}' };`);
    expect((CLIENT.match(/INTENT\[/g) ?? []).length).toBe(1); // read once, inside postTo (a click handler)
    const clean = INTENTS.reduce((h, u) => h.replace(u, ''), page);
    expect(clean).not.toMatch(/https?:\/\//i);
    expect(clean).not.toMatch(/\/\/[a-z0-9-]+\.[a-z]{2,}\//i);
    expect(clean).not.toMatch(/<(link|iframe|object|embed|base|form)\b/i);
    expect(clean).not.toMatch(/\bsrc=["']?(?!data:)/i);
    for (const api of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon', 'import(', 'Worker(', 'window.open', 'location.href =', 'location.assign', '.src = url']) expect(CLIENT, api).not.toContain(api);
    // fonts, and the grain: an feTurbulence SVG (its xmlns is a namespace id, percent-encoded; nothing is fetched)
    const css = clean.match(/<style>([\s\S]*?)<\/style>/)![1]!;
    expect(PAGE_CSS.length).toBeGreaterThan(20_000); // the real stylesheet, not an empty import
    expect([...(css + PAGE_CSS).matchAll(/url\(([^)]*)\)/g)].every(m => m[1]!.startsWith('data:font/woff2;base64,'))).toBe(true);
    expect(PAGE_CSS).not.toMatch(/@import|https?:/i);
    // the runtime sets url() only from embedded data: URIs (assets, a canvas) or an in-SVG fragment
    expect([...CLIENT.matchAll(/url\(([^)]*)\)?/g)].map(m => m[1])).toEqual(["' + (ASSET['grain-tile'] || c.toDataURL('image/png'"]);
    expect(Object.values(JSON.parse(dataBlock(clean)).assets as Record<string, string>).every(v => /^data:image\/(webp|png);base64,/.test(v))).toBe(true);
  });

  it('writes data with textContent only: no HTML sinks in the runtime', () => {
    for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'setTimeout(\'', 'srcdoc']) expect(CLIENT, sink).not.toContain(sink);
    expect(() => new Function(CLIENT)).not.toThrow(); // it parses
  });

  it('renders a prompt card with its timestamp when an excerpt is unavailable, and both prompt slides use it', () => {
    const made: unknown[] = [];
    const el = (tag: string, cls?: string, text?: string) => { const n = {tag, cls, text, children: [] as unknown[]}; made.push(n); return n; };
    const add = (target: {children: unknown[]}, ...parts: unknown[]) => { target.children.push(...parts.filter(Boolean)); return target; };
    const promptCard = runInNewContext(fnSource('promptCard') + '\npromptCard', {el, add, noteCard: () => 'note'}) as (p: unknown, k: string) => {children: {text?: string}[]};
    const card = promptCard({text: null, when: 'Jan 2, 3:04 pm'}, 'first');
    expect(card.children.map(c => c.text)).toContain('Jan 2, 3:04 pm');
    expect(promptCard({text: 'hi', when: 'x'}, 'first')).toBe('note');
    expect(CLIENT).toContain("promptCard(D.first, 'first')");
    expect(CLIENT).toContain("promptCard(D.last, 'last')");
  });

  it('synchronizes the quote and toggle accessibility states when concealment changes', () => {
    class Element {
      attributes: Record<string, string> = {};
      children: Element[] = [];
      click?: (event: {stopPropagation(): void}) => void;
      setAttribute(key: string, value: string) { this.attributes[key] = value; }
      addEventListener(_name: string, listener: Element['click']) { this.click = listener; }
    }
    const code = fnSource('noteCard');
    const hideState = {pri: true};
    const noteCard = runInNewContext(code + "\nnoteCard", {hideState, el: () => new Element(), setIcon: () => {}, store: () => {},
      add: (target: Element, ...children: Element[]) => { target.children.push(...children); return target; }}) as (text: string, when: string, key: string) => Element;
    const card = noteCard('Synthetic quote', 'Jan 2 at 3:04 PM', 'pri');
    const quote = card.children[0]!, eye = card.children[1]!.children[1]!;
    expect(quote.attributes['aria-hidden']).toBe('true');
    expect(eye.attributes['aria-pressed']).toBe('true');
    eye.click!({stopPropagation() {}});
    expect(quote.attributes['aria-hidden']).toBe('false');
    expect(eye.attributes['aria-pressed']).toBe('false');
    eye.click!({stopPropagation() {}});
    expect(quote.attributes['aria-hidden']).toBe('true');
    expect(eye.attributes['aria-pressed']).toBe('true');
  });

  it('escapes hostile project names, quotes and names in the data block', () => {
    const block = dataBlock(html);
    expect(block).not.toMatch(/[<>&\u2028\u2029]/);
    expect((html.match(/<\/script/gi) ?? []).length).toBe(2); // the data block's and the runtime's own
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<!--');
    const parsed = JSON.parse(block) as WrappedData;
    expect(parsed.projects!.top.map(p => p.name)).toEqual(HOSTILE);
    expect(parsed.priciest!.quote).toBe(HOSTILE.join(' '));
    expect(parsed.name).toBe('');
    expect(scriptJson({a: '</script>\u2028&'})).toBe('{"a":"\\u003c/script\\u003e\\u2028\\u0026"}');
  });

  it('is one self-contained file under 1.6 MB with the frost type, carrying only the user\'s own emblem', () => {
    const d = wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
    const page = renderWrappedPage(d);
    expect(Buffer.byteLength(page)).toBeLessThan(1.6 * 1024 * 1024);
    expect(page.startsWith('<!doctype html>')).toBe(true);
    for (const f of ['Bricolage Grotesque', 'Doto', 'Departure Mono', 'Geist']) expect(page).toContain(`font-family:"${f}"`);
    expect(page).not.toMatch(/font-family:\s*["']?Instrument Serif/);
    expect(page).not.toMatch(/font-style:\s*italic/);
    const own = `emblem-${d.personality.id.replace(/_/g, '-')}`;
    for (const [k, a] of Object.entries(ASSETS)) {
      if (!k.includes('emblem-')) continue;
      if (k === own || k === 'night-' + own) expect(page, k).toContain(a.b64.slice(0, 200)); else expect(page, k).not.toContain(a.b64.slice(0, 200));
    }
    // every embedded image is one the page's slides use, and every one is a data: URI
    for (const k of assetKeysFor(d)) expect(ASSETS[k], k).toBeDefined();
    expect(assetKeysFor({...d, last: null, priciest: null}).includes('scene-spotlight')).toBe(false);
  });

  it('nothing is heavier than 600 and nothing is italic in the stylesheet', () => {
    const css = (renderWrappedPage(wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'})).match(/<style>([\s\S]*?)<\/style>/)![1]! + PAGE_CSS).replace(/url\([^)]*\)/g, '');
    expect(css.match(/font:\s*\d{3}\b/g)!.length).toBeGreaterThan(20); // it really read the rules
    for (const m of css.matchAll(/font(?:-weight)?:\s*(\d{3})\b/g)) expect(Number(m[1]), m[0]).toBeLessThanOrEqual(600);
    for (const m of css.matchAll(/"wght"\s*(\d+)/g)) expect(Number(m[1]), m[0]).toBeLessThanOrEqual(600);
    expect(css).not.toMatch(/italic/);
  });

  it('parses copy markup before it substitutes values, so a typed phrase never becomes markup', () => {
    expect(line("you said *'{phrase}'* {n} times.", {phrase: '*boom* ~x~ {n}', n: 3})).toEqual([['you said ', ''], ["'*boom* ~x~ {n}'", 'em'], [' 3 times.', '']]);
    expect(plain(line('~squiggle~ and *accent*'))).toBe('squiggle and accent');
  });
  it('share images: ink and labels clear 4.5:1 on the paper and on the stats panel, in both themes', () => {
    const hex = (c: string) => c.match(/^#(..)(..)(..)$/)!.slice(1).map(x => parseInt(x, 16));
    const lum = (rgb: number[]) => { const [r, g, b] = rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r! + .7152 * g! + .0722 * b!; };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x! + .05) / (y! + .05); };
    for (const dark of [false, true]) {
      const t = runInNewContext(fnSource('sharePal') + '\nsharePal()', {isDark: () => dark}) as Record<string, string>;
      for (const bg of [t['paper']!, t['paper2']!, t['panelSolid']!, t['chipSolid']!]) {
        expect(ratio(t['ink']!, bg), `${dark} ink on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(t['label']!, bg), `${dark} label on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(t['onAcc']!, t['acc']!), `${dark} pill`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('share images: each stat gets its own column with a shared auto-fit size, and the calendar shows daily prompts', () => {
    const body = fnSource('renderShare');
    expect(body).toMatch(/var cw = \(w - gap \* \(stats\.length - 1\)\) \/ stats\.length/);
    expect(body).toContain('sz = Math.min(sz, fitSize(st[0]');
    expect(body).toContain('DAILY PROMPTS');
    expect(fnSource('shareKeys')).toContain('snowKey(night)');
  });

  it('share images: the emblem is the hero and the facts are one compact row of chips', () => {
    const body = fnSource('renderShare');
    // the facts: value over label chips, each value and label row on one shared auto-fit size; no sentence list
    expect(body).toContain('function chipRow(x, y, w, big, lab, gap)');
    expect(body).toContain('vs = Math.min(vs, fitSize(c.v');
    expect(body).toContain('ls = Math.min(ls, fitSize(c.l.toUpperCase()');
    expect(body).not.toMatch(/factList|D\.facts/);
    expect(body).toContain('portrait(cx, wide ? 495 : 710, wide ? 436 : 494)');
    expect(body).toContain("l: 'tool calls'");
    expect(body).toContain("l: 'sessions'");
    const d = wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
    expect(d.chips.length).toBe(d.facts.length);
    for (const c of d.chips) { expect(c.v).toMatch(/^[\d$.,%]+$/); expect(c.l).toMatch(/^[a-z -]+$/); expect(c.l.length).toBeLessThanOrEqual(20); }
  });

  it.each([true, false])('opens an intent during the click and handles refused clipboard writes (PNG=%s)', async hasBlob => {
    const png = hasBlob ? new Blob(['synthetic PNG']) : null;
    const opened: string[] = [], signals: string[] = [];
    const visible = 'my post includes a +, an & and a ×';
    let active = true;
    let fallback: () => void;
    const done = new Promise<void>(resolve => { fallback = resolve; });
    class Item { constructor(readonly data: Record<string, Promise<Blob>>) {} }
    const navigator = {clipboard: {write: ([item]: Item[]) => {
      expect(active).toBe(true);
      expect(item?.data['image/png']).toBeInstanceOf(Promise);
      return Promise.reject(new Error('clipboard denied'));
    }}};
    const postTo = runInNewContext(fnSource('postTo') + '\npostTo', {
      INTENT: {linkedin: INTENTS[1]}, post: () => visible, storyBlob: () => Promise.resolve(png),
      navigator, window: {ClipboardItem: Item}, ClipboardItem: Item,
      magic: () => ({copied: () => signals.push('copied'), saved: () => { signals.push('saved'); fallback(); }, failed: () => { signals.push('failed'); fallback(); }}),
      openTab: (url: string) => { expect(active).toBe(true); opened.push(url); },
      fileName: () => 'story.png', saveBlob: (blob: Blob) => { expect(blob).toBe(png); signals.push('download'); },
    }) as (platform: string) => void;
    postTo('linkedin');
    active = false;
    expect([...new URL(opened[0]!).searchParams]).toEqual([['shareActive', 'true'], ['text', visible]]);
    await done;
    expect(signals).toEqual(hasBlob ? ['download', 'saved'] : ['failed']);
    expect(fnSource('openShare')).toContain('if (canShareFiles)');
  });

  it('reports copy failure when clipboard access throws and the fallback returns false', () => {
    const notices: string[] = [];
    const node = {style: {}, select() {}, remove() {}};
    const copyPost = runInNewContext(fnSource('copyPost') + '\ncopyPost', {
      post: () => 'visible text', navigator: {get clipboard() { throw new Error('unavailable'); }}, el: () => node,
      document: {execCommand: () => false, body: {appendChild() {}}}, toast: (notice: string) => notices.push(notice),
    }) as () => void;
    copyPost();
    expect(notices).toEqual(['copy failed']);
  });

  it('performance: nothing re-renders a large layer every frame (no backdrop-filter, blend modes or paint-bound animations)', () => {
    const css = PAGE_CSS;
    expect(css).not.toMatch(/backdrop-filter/);
    expect(css).not.toMatch(/mix-blend-mode/);
    expect(css).not.toMatch(/@property/);
    const keyframes: string[] = [];
    for (let i = css.indexOf('@keyframes'); i >= 0; i = css.indexOf('@keyframes', i + 1)) {
      let depth = 0, j = css.indexOf('{', i);
      for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) break; }
      keyframes.push(css.slice(i, j + 1));
    }
    expect(keyframes.length).toBeGreaterThan(5);
    for (const k of keyframes) expect(k, k.slice(0, 40)).not.toMatch(/filter|box-shadow|background-position|stroke-width|mask-position|--[\w-]+\s*:/);
    expect(CLIENT).not.toMatch(/filter:\s*'blur/); // no Web Animations blur either
  });

  it('allocates stars chronologically, including launches without month data and rounding above the cap', () => {
    const bands = runInNewContext(fnSource('launchBands') + '\nlaunchBands') as (m: WrappedData['managing'], count: number) => {end: number; peak: boolean}[];
    const d = wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
    const m = d.managing!;
    expect(d.copy['team']!.map(plain)).toEqual(['you launched 266 subagents.', 'and i thought we were pair programming.', '88 in august alone.']);
    expect(bands(m, 266).map(b => b.end)).toEqual([9, 40, 92, 180, 241, 266]);
    expect(bands(m, 266).filter(b => b.peak)).toEqual([{end: 180, peak: true}]);
    expect(bands({...m, total: 1001}, 1000).at(-1)).toEqual({end: 1000, peak: false});
    expect(bands({...m, total: 12, months: []}, 12)).toEqual([{end: 12, peak: false}]);
    const g = fnSource('galaxy');
    expect(CLIENT).toContain('var count = Math.min(M.total, 1000)');
    expect(g).toContain('if (t >= STAGGER + FLIGHT) { rest.width = rest.height = 1; finish(); return false; }');
    const css = readFileSync(new URL('../../packages/cli/src/wrapped/companion.css', import.meta.url), 'utf8');
    expect(css).toMatch(/@keyframes orbit-turn .*transform: rotate/);
    expect(css).toContain('#card.still .orbits');
  });
});
