import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {CSP, renderWrappedPage, scriptJson} from '../../packages/cli/src/wrapped/page.js';
import {EMBLEMS} from '../../packages/cli/src/wrapped/assets.js';
import {wrappedModel, type WrappedData} from '../../packages/cli/src/wrapped/model.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';

// SYNTHETIC data only. The hostile strings below are test vectors, not anybody's history.
const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = fs.readFileSync(path.join(here, '../../packages/cli/src/wrapped/client.js'), 'utf8');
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
    expect([...clean.matchAll(/url\(([^)]*)\)/g)].every(m => m[1]!.startsWith('data:font/woff2;base64,') || m[1]!.startsWith('"data:image/svg+xml,'))).toBe(true);
  });

  it('writes data with textContent only: no HTML sinks in the runtime', () => {
    for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'setTimeout(\'', 'srcdoc']) expect(CLIENT, sink).not.toContain(sink);
    expect(() => new Function(CLIENT)).not.toThrow(); // it parses
  });

  it('renders both prompt slides with their timestamp when an excerpt is unavailable', () => {
    const D = {first: {text: null, when: 'Jan 2 at 3:04 PM'}, last: {text: null, when: 'Oct 6 at 7:08 AM'}};
    const rendered: Record<string, unknown[]> = {};
    const slide = (id: string, _palette: unknown, render: (s: {children: unknown[]}, n: number) => void) => {
      const children: unknown[] = [];
      render({children}, 1);
      rendered[id] = children;
    };
    const runtime = {D, slide, C: {}, YEAR: '2026', kick: () => '', hl: () => '',
      sub: (parts: string[]) => ({children: parts}), el: (tag: string, _cls?: string, text?: string) => text ?? tag,
      add: (target: {children: unknown[]}, ...parts: unknown[]) => { target.children.push(...parts); return target; }, seq: () => {}};
    const helper = CLIENT.indexOf('  function promptCard(');
    runInNewContext(CLIENT.slice(helper, CLIENT.indexOf('\n\n', helper)), runtime);
    for (const id of ['first', 'last']) {
      const start = CLIENT.lastIndexOf('  if (D.', CLIENT.indexOf("slide('" + id + "',"));
      const end = CLIENT.indexOf('\n\n', start);
      runInNewContext(CLIENT.slice(start, end), runtime);
    }
    expect(rendered.first).toContainEqual({children: ['Jan 2 at 3:04 PM', 'br', '(too long to quote)']});
    expect(rendered.last).toContainEqual({children: ['Oct 6 at 7:08 AM', 'br', '(too long to quote)']});
  });

  it('synchronizes the quote and toggle accessibility states when concealment changes', () => {
    class Element {
      attributes: Record<string, string> = {};
      children: Element[] = [];
      click?: (event: {stopPropagation(): void}) => void;
      setAttribute(key: string, value: string) { this.attributes[key] = value; }
      addEventListener(_name: string, listener: Element['click']) { this.click = listener; }
    }
    const start = CLIENT.indexOf('  function noteCard(');
    const code = CLIENT.slice(start, CLIENT.indexOf('\n\n', start));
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

  it('is one self-contained file under 600 KB, carrying only the user\'s own emblem', () => {
    const d = wrappedModel(storySnapshot(), {year: 2026, name: 'Robin'});
    const page = renderWrappedPage(d);
    expect(Buffer.byteLength(page)).toBeLessThan(600 * 1024);
    const own = EMBLEMS[d.personality.id];
    if (own) expect(page).toContain(own.slice(0, 200));
    for (const [id, b64] of Object.entries(EMBLEMS)) if (id !== d.personality.id && b64) expect(page, id).not.toContain(b64.slice(0, 200));
    expect((page.match(/data:image\/webp;base64,/g) ?? []).length).toBeLessThanOrEqual(1);
    expect(page).toContain('font-family:"Instrument Serif"');
    expect(page.startsWith('<!doctype html>')).toBe(true);
    expect(page).toContain('font-family:"Geist"');
    expect(page).toContain('font-family:"Geist Mono"');
  });
});
