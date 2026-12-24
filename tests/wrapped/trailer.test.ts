import {describe, expect, it} from 'vitest';
import type {AuditProgressDetail} from '@potsherd/core';
import {BEATS, trailerFrame, type TrailerState} from '../../packages/cli/src/wrapped/trailer.js';

// SYNTHETIC numbers.
const facts = {label: '2026', tokens: 4_812_000_000, usd: 6413, verdict: 'The Night Shift', tagline: '41% of your prompts landed after 10pm.', path: '~/.slopie/wrapped/2026/index.html', opened: true};

const progress: AuditProgressDetail = {
  stage: 'reading',
  harnesses: [
    {harness: 'claude', files: 8, filesDone: 8, bytes: 64, firstAt: null, lastAt: null, discovered: true, absent: false, chats: 8, prompts: 1234},
    {harness: 'codex', files: 3, filesDone: 1, bytes: 24, firstAt: null, lastAt: null, discovered: true, absent: false, chats: 1, prompts: 56},
  ],
  counts: {files: 11, filesDone: 9, bytes: 88, bytesDone: 72, messages: 4100, chats: 9, prompts: 1290},
  wrapped: {tokens: 123456, usd: 45.67, month: 2, monthsRead: 5},
  elapsedMs: 1000,
};

describe('terminal trailer frames', () => {
  const at = (state: TrailerState, t: number, w = 100, h = 30) => trailerFrame(state, t, w, h, 2000).toText();
  it('scan → tokens → bill → verdict → done, at 100×30', () => {
    expect(at({progress, facts: null, unicode: true, label: '2026'}, 0)).toMatchSnapshot('scan');
    expect(at({facts, unicode: true}, BEATS.tokens + 1300)).toMatchSnapshot('tokens');
    expect(at({facts, unicode: true}, BEATS.bill + 1300)).toMatchSnapshot('bill');
    expect(at({facts, unicode: true}, BEATS.verdict + 2000)).toMatchSnapshot('verdict');
    expect(at({facts, unicode: true}, BEATS.done + 1000)).toMatchSnapshot('done');
  });

  it('fits small terminals and stays inside every frame', () => {
    for (const [w, h] of [[80, 24], [60, 20], [100, 30], [160, 48]] as const) {
      for (let t = 0; t <= BEATS.end; t += 400) {
        const text = trailerFrame({facts, unicode: true}, t, w, h).toText().split('\n');
        expect(text.length).toBeLessThanOrEqual(h);
        for (const line of text) expect([...line].length).toBeLessThanOrEqual(w);
      }
    }
    // Long verdicts fall back to the narrow face, then plain text.
    const long = trailerFrame({facts: {...facts, verdict: 'Middle Management'}, unicode: true}, BEATS.verdict + 2500, 60, 20).toText();
    expect(long).toMatch(/MIDDLE|Middle/);
  });

  it('shows live totals immediately and keeps eight source rows inside the frame', () => {
    const sources = (['claude', 'codex', 'pi', 'opencode', 'cursor', 'gemini', 'copilot', 'antigravity'] as const)
      .map(harness => ({...progress.harnesses[0]!, harness}));
    for (const [w, h] of [[80, 24], [120, 40]] as const) {
      const state = {progress: {...progress, harnesses: sources}, facts: null, unicode: false};
      const scan = trailerFrame(state, 0, w, h).toText();
      expect(scan).toContain('Antigravity');
      expect(scan).toContain('1,234 prompts +');
      expect(scan).toContain('~123,456 tokens');
      expect(scan).toContain('~$45.67');
      expect(scan).toMatch(/={25,}-+/); // most of the bytes are read
      expect(trailerFrame(state, 0, w, h, 150).toText()).not.toBe(scan);
    }
  });

  it('shows the exact totals in the last scan frame and keeps them for the reveals', () => {
    const final = {...facts, tokens: 500_000, usd: 1234.56};
    const scan = {progress, facts: null, unicode: true};
    const detecting: TrailerState = {...scan, progress: {...progress, stage: 'detecting', wrapped: {...progress.wrapped!, tokens: final.tokens, usd: 1234.55999}}};
    const exact = '500,000 tokens   ·   $1,234.56';
    expect(at(detecting, 0)).toContain(exact);
    expect(trailerFrame(scan, 0, 100, 30, 2000, final).toText()).toContain(exact);
    expect(trailerFrame(scan, 0, 100, 30, 2000, final).toText()).not.toContain('~');
    expect(trailerFrame(scan, 0, 100, 30, 2000, {...final, usd: null}).toText()).toContain('500,000 tokens   ·   $ —');
    for (const t of [200, 950, 1300, BEATS.bill + 200, BEATS.bill + 950, BEATS.bill + 1300]) {
      expect(at({...scan, facts: final}, t)).toBe(at({facts: final, unicode: true}, t));
    }
  });

  it('shows no empty totals: no zero tokens at the start, no missing price mid-scan', () => {
    const early: TrailerState = {progress: {...progress, wrapped: {...progress.wrapped!, tokens: 0, usd: 0}}, facts: null, unicode: true};
    expect(at(early, 0)).not.toMatch(/tokens|\$/);
    const unpriced: TrailerState = {...early, shown: {tokens: 900, usd: null, done: .5}};
    expect(at(unpriced, 0)).toContain('~900 tokens');
    expect(at(unpriced, 0)).not.toContain('$');
  });

  it('says a source is being read instead of showing zero prompts', () => {
    const t3 = {...progress.harnesses[1]!, harness: 't3code' as const, files: 1, filesDone: 0, prompts: 0};
    const text = at({progress: {...progress, harnesses: [...progress.harnesses, t3]}, facts: null, unicode: true}, 0);
    expect(text).toMatch(/T3 Code +reading/);
    expect(text).not.toMatch(/ 0 prompts/);
  });

  it('draws the mascot only where there is room and colour for it', () => {
    const count = (state: TrailerState, h: number) => (at(state, 0, 100, h).match(/[▀▄█]/g) ?? []).length;
    const state: TrailerState = {progress, facts: null, unicode: true};
    expect(count({...state, mascot: true}, 30)).toBeGreaterThan(count(state, 30) + 100);
    expect(at({...state, mascot: true}, 0, 80, 20)).toBe(at(state, 0, 80, 20));
  });

  it('says "is ready" when no browser was opened', () => {
    expect(at({facts: {...facts, opened: false}, unicode: true}, BEATS.done + 1000)).toContain('your 2026 Wrapped is ready');
  });
});
