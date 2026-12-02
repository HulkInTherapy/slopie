import {describe, expect, it} from 'vitest';
import {BEATS, trailerFrame, type TrailerState} from '../../packages/cli/src/wrapped/trailer.js';

// SYNTHETIC numbers.
const facts = {label: '2026', tokens: 4_812_000_000, usd: 6413, verdict: 'The Night Shift', tagline: '41% of your prompts landed after 10pm.', path: '~/.slopie/wrapped/2026/index.html', opened: true};

describe('terminal trailer frames', () => {
  const at = (state: TrailerState, t: number, w = 100, h = 30) => trailerFrame(state, t, w, h, 2000).toText();
  it('scan → tokens → bill → verdict → done, at 100×30', () => {
    expect(at({scanned: 3102, facts: null, unicode: true, label: '2026'}, 0)).toMatchSnapshot('scan');
    expect(at({scanned: 0, facts, unicode: true}, BEATS.tokens + 2000)).toMatchSnapshot('tokens');
    expect(at({scanned: 0, facts, unicode: true}, BEATS.bill + 2000)).toMatchSnapshot('bill');
    expect(at({scanned: 0, facts, unicode: true}, BEATS.verdict + 2500)).toMatchSnapshot('verdict');
    expect(at({scanned: 0, facts, unicode: true}, BEATS.done + 1000)).toMatchSnapshot('done');
  });

  it('fits small terminals and stays inside every frame', () => {
    for (const [w, h] of [[80, 24], [60, 20], [100, 30], [160, 48]] as const) {
      for (let t = 0; t <= BEATS.end; t += 400) {
        const text = trailerFrame({scanned: 99, facts, unicode: true}, t, w, h).toText().split('\n');
        expect(text.length).toBeLessThanOrEqual(h);
        for (const line of text) expect([...line].length).toBeLessThanOrEqual(w);
      }
    }
    // Long verdicts fall back to the narrow face, then plain text.
    const long = trailerFrame({scanned: 0, facts: {...facts, verdict: 'Middle Management'}, unicode: true}, BEATS.verdict + 2500, 60, 20).toText();
    expect(long).toMatch(/MIDDLE|Middle/);
  });

  it('says "is ready" when no browser was opened', () => {
    expect(at({scanned: 0, facts: {...facts, opened: false}, unicode: true}, BEATS.done + 1000)).toContain('your 2026 Wrapped is ready');
  });
});
