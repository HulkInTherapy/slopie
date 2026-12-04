import {describe, expect, it} from 'vitest';
import {cleanName, PERSONALITIES, postText, shortNumber, TIERS, tierOf, wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';
import {readySnapshot} from '../audit-ui/fixture.js';

// SYNTHETIC: tests/audit-ui/story-fixture.ts invents every name, number and phrase.
const data = () => wrappedModel(storySnapshot(), {year: 2026, name: 'Robin Example', now: new Date('2026-12-03T12:00:00Z')});

describe('Wrapped view-model', () => {
  it('places tokens on fixed tiers, the top one hidden until reached', () => {
    expect(TIERS.map(t => t.name)).toEqual(['Tourist', 'Regular', 'Token Billionaire', 'Token Tycoon', 'Final Boss', 'The Singularity']);
    const cases: [number, number][] = [[0, 0], [99_999_999, 0], [100e6, 1], [999e6, 1], [1e9, 2], [9.9e9, 2], [10e9, 3], [19.9e9, 3], [20e9, 4], [49.9e9, 4], [50e9, 5], [80e9, 5]];
    for (const [tokens, tier] of cases) expect(tierOf(tokens), String(tokens)).toBe(tier);
    expect(shortNumber(22_903_861_721)).toBe('22.9B');
    expect(shortNumber(512_000_000)).toBe('512M');
    const snap = storySnapshot();
    const d = wrappedModel(snap, {year: 2026, name: null});
    expect(d.tiers.at(-1)!.name).toBe('???');
    (snap.launch as {story: {totals: {tokens: number}}}).story.totals.tokens = 61e9;
    const top = wrappedModel(snap, {year: 2026, name: null});
    expect(top.tiers.at(-1)!.name).toBe('The Singularity');
    expect(top.tierLine).toMatch(/nobody burns 50 billion tokens/);
  });

  it('builds every slide from a full story', () => {
    const d = data();
    expect(d.name).toBe('Robin');
    expect(d.label).toBe('2026');
    expect(d.calendar.counts).toHaveLength(365);
    expect(d.tokens.short).toMatch(/^[\d.]+[KMB]?$/);
    expect(d.bill?.usd).toBeGreaterThan(0);
    expect(d.models?.bars[0]?.label).toBe(d.models?.answer);
    expect(d.models?.bars.length).toBeLessThanOrEqual(5);
    expect(d.manners?.fbombs).toBe(131);
    expect(d.personality.name).toBe(PERSONALITIES[d.personality.id].name);
    expect(d.verdict.name).toBe(d.personality.name);
    expect(d.personality.code).toMatch(/^[ND][SP][BH][LQ]$/);
    expect(d.personality.line).toMatch(/\d/); // with real numbers, the one-liner quotes one
    expect(d.personality.line.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(['common', 'rare', 'epic', 'legendary']).toContain(d.personality.rarity);
    // every slide's copy is lowercase, short, and in slopie's voice
    for (const [id, lines] of Object.entries(d.copy)) {
      expect(lines.length, id).toBeLessThanOrEqual(3);
      for (const l of lines) { const t = l.map(p => p[0]).join('').replace(d.name, ''); expect(t, id).toBe(t.toLowerCase()); expect(t).not.toMatch(/your year with coding agents|audited/i); }
    }
    expect(d.bill?.multiple).toBe(Math.round(d.bill!.exact / (200 * d.bill!.activeMonths) * 10) / 10);
    expect(d.facts.length).toBeGreaterThan(0);
    expect(d.facts.length).toBeLessThanOrEqual(3);
  });

  it('keeps names and quotes off the public facts and the post', () => {
    const d = data();
    const pub = [...d.facts, postText(d, 31), postText(d, null)].join(' ');
    for (const p of d.projects?.top ?? []) expect(pub).not.toContain(p.name);
    if (d.priciest?.quote) expect(pub).not.toContain(d.priciest.quote);
    expect(postText(d, 31)).toMatch(/^my 2026 with coding agents: [\d.]+[kmb]? tokens, \$[\d,]+ at api prices \(≈31× my plan\)\. apparently i'm .+\. npx slopie$/);
    expect(postText(d, 1.1)).not.toContain('my plan');
  });

  it('still picks a personality, with its generic line, when there is no story', () => {
    const d = wrappedModel(readySnapshot(), {year: 2026, name: null});
    expect(d.name).toBe('');
    expect(Object.keys(PERSONALITIES)).toContain(d.personality.id); // no story: the calendar still says something
    expect(d.personality.line.length).toBeGreaterThan(0);
    expect(d.manners).toBeNull(); // no prompts, no manners
    expect(d.calendar.counts).toHaveLength(365);
  });

  it('always has the manners slide, from the per-prompt counts, with the right variant', () => {
    const snap = storySnapshot();
    const story = (snap.launch as {story: Record<string, unknown>}).story;
    story['cards'] = (story['cards'] as {id: string}[]).filter(c => c.id !== 'thanks_vs_swears'); // the detector did not fire
    const variant = (f: number, t: number) => {
      story['signals'] = {prompts: 900, fbombs: f, swears: f, thanks: t, please: 0};
      const d = wrappedModel(snap, {year: 2026, name: null});
      expect(d.manners).not.toBeNull();
      return d.copy['manners']!.map(l => l.map(p => p[0]).join('')).join(' / ');
    };
    expect(variant(116, 10)).toBe('11.6 f-bombs for every thank-you. / your agent has thick skin.');
    expect(variant(10, 32)).toBe('3.2 thank-yous for every f-bomb. / a sweetheart.');
    expect(variant(0, 41)).toBe('0 f-bombs. 41 thank-yous. / who raised you? (well done)');
    expect(variant(0, 0)).toBe('not one f-bomb. not one thank-you. / strictly business.');
  });

  it('labels a first-words quote honestly when it came from later in the session', () => {
    const snap = storySnapshot();
    const h = (snap.launch as {story: {highlights: {firstPrompt: Record<string, unknown>}}}).story.highlights;
    h.firstPrompt = {...h.firstPrompt, quote: 'make the header sticky', fallback: true};
    const d = wrappedModel(snap, {year: 2026, name: null});
    expect(d.first?.fallback).toBe(true);
    expect(d.copy['first']![1]!.map(p => p[0]).join('')).toBe("first thing you typed that wasn't a file path:");
  });

  it('accepts only a first token of 2–20 Unicode letters for a Git name', () => {
    expect(cleanName('  Ada  Lovelace ')).toBe('Ada');
    expect(cleanName('Élodie Example')).toBe('Élodie');
    expect(cleanName('李華 Example')).toBe('李華');
    for (const identity of ['x'.repeat(21), 'X', 'build42', 'person@example.com', 'x.y', 'build_bot', undefined]) {
      expect(cleanName(identity)).toBe('');
    }
  });
});
