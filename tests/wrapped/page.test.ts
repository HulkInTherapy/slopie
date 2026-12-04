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
const dataBlock = (html: string) => /<script type="application\/json" id="wrapped-data">([\s\S]*?)<\/script>/.exec(html)![1]!;

describe('the Wrapped page', () => {
  const html = renderWrappedPage(hostileData());

  it('carries a CSP that allows no network source', () => {
    expect(CSP).toBe("default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:");
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style>'));
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
  });

  it('never fetches: no http(s) URL anywhere, no network API in the runtime', () => {
    const clean = renderWrappedPage(wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'}));
    expect(clean).not.toMatch(/https?:\/\//i);
    expect(clean).not.toMatch(/\/\/[a-z0-9-]+\.[a-z]{2,}\//i);
    expect(clean).not.toMatch(/<(link|iframe|object|embed|base|form)\b/i);
    expect(clean).not.toMatch(/\bsrc=["']?(?!data:)/i);
    for (const api of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon', 'import(', 'Worker(', 'navigator.share', 'window.open', 'location.href =', 'location.assign']) expect(CLIENT, api).not.toContain(api);
    // fonts, and the grain: an feTurbulence SVG (its xmlns is a namespace id, percent-encoded; nothing is fetched)
    const css = clean.match(/<style>([\s\S]*?)<\/style>/)![1]!;
    expect([...css.matchAll(/url\(([^)]*)\)/g)].every(m => m[1]!.startsWith('data:font/woff2;base64,'))).toBe(true);
    // the runtime sets url() only from embedded data: URIs (assets, a canvas) or an in-SVG fragment
    expect([...CLIENT.matchAll(/url\(([^)]*)\)?/g)].map(m => m[1])).toEqual(["' + (ASSET['grain-tile'] || c.toDataURL('image/png'", "' + src + '", '#orb']);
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
    expect(parsed.name).toBe('<img');
    expect(scriptJson({a: '</script>\u2028&'})).toBe('{"a":"\\u003c/script\\u003e\\u2028\\u0026"}');
  });

  it('is one self-contained file under 1.6 MB with the frost type, carrying only the user\'s own emblem', () => {
    const d = wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
    const page = renderWrappedPage(d);
    expect(Buffer.byteLength(page)).toBeLessThan(1.6 * 1024 * 1024);
    expect(page.startsWith('<!doctype html>')).toBe(true);
    for (const f of ['Bricolage Grotesque', 'Doto', 'Departure Mono', 'Geist']) expect(page).toContain(`font-family:"${f}"`);
    expect(page).not.toContain('Instrument Serif');
    expect(page).not.toMatch(/font-style:\s*italic/);
    const own = `emblem-${d.personality.id.replace(/_/g, '-')}`;
    for (const [k, a] of Object.entries(ASSETS)) {
      if (!k.startsWith('emblem-')) continue;
      if (k === own) expect(page, k).toContain(a.b64.slice(0, 200)); else expect(page, k).not.toContain(a.b64.slice(0, 200));
    }
    // every embedded image is one the page's slides use, and every one is a data: URI
    for (const k of assetKeysFor(d)) expect(ASSETS[k], k).toBeDefined();
    expect(assetKeysFor({...d, last: null, priciest: null}).includes('scene-spotlight')).toBe(false);
  });

  it('nothing is heavier than 600 and nothing is italic in the stylesheet', () => {
    const css = renderWrappedPage(wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'})).match(/<style>([\s\S]*?)<\/style>/)![1]!.replace(/url\([^)]*\)/g, '');
    for (const m of css.matchAll(/font(?:-weight)?:\s*(\d{3})\b/g)) expect(Number(m[1]), m[0]).toBeLessThanOrEqual(600);
    for (const m of css.matchAll(/"wght"\s*(\d+)/g)) expect(Number(m[1]), m[0]).toBeLessThanOrEqual(600);
    expect(css).not.toMatch(/italic/);
  });

  it('parses copy markup before it substitutes values, so a typed phrase never becomes markup', () => {
    expect(line("you said *'{phrase}'* {n} times.", {phrase: '*boom* ~x~ {n}', n: 3})).toEqual([['you said ', ''], ["'*boom* ~x~ {n}'", 'em'], [' 3 times.', '']]);
    expect(plain(line('~squiggle~ and *accent*'))).toBe('squiggle and accent');
  });
});
