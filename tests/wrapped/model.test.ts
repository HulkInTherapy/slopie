import {describe, expect, it} from 'vitest';
import {cleanName, PERSONALITIES, postText, shortNumber, TIERS, tierOf, wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';
import {readySnapshot} from '../audit-ui/fixture.js';

// SYNTHETIC: tests/audit-ui/story-fixture.ts invents every name, number and phrase.
const data = () => wrappedModel(storySnapshot(), {year: 2026, name: 'Robin Example', now: new Date('2026-12-03T12:00:00Z')});

describe('Wrapped view-model', () => {
  it('has exactly five personalities, each with a palette, four traits and a generic line', () => {
    expect(Object.keys(PERSONALITIES)).toEqual(['boss', 'night_owl', 'hothead', 'sweetheart', 'architect']);
    for (const [id, p] of Object.entries(PERSONALITIES)) {
      expect(p.traits, id).toHaveLength(4);
      expect(p.palette, id).toHaveLength(2);
      for (const c of p.palette) expect(c, id).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.generic.split(/\s+/).length, id).toBeLessThanOrEqual(12);
    }
  });

  it('places tokens on fixed tiers', () => {
    expect(TIERS.map(t => t.name)).toEqual(['Tourist', 'Regular', 'Power User', 'Token Billionaire', 'Final Boss']);
    expect(tierOf(0)).toBe(0);
    expect(tierOf(99_999_999)).toBe(0);
    expect(tierOf(100e6)).toBe(1);
    expect(tierOf(999e6)).toBe(1);
    expect(tierOf(1e9)).toBe(2);
    expect(tierOf(4.9e9)).toBe(2);
    expect(tierOf(5e9)).toBe(3);
    expect(tierOf(19.9e9)).toBe(3);
    expect(tierOf(20e9)).toBe(4);
    expect(tierOf(22.9e9)).toBe(4);
    expect(shortNumber(22_903_861_721)).toBe('22.9B');
    expect(shortNumber(512_000_000)).toBe('512M');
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
    expect(d.name).toBe('you');
    expect(d.personality.id).toBe('boss'); // ties go in list order
    expect(d.personality.line).toBe(PERSONALITIES.boss.generic);
    expect(d.calendar.counts).toHaveLength(365);
  });

  it('cleans the name to one bounded first word', () => {
    expect(cleanName('  Ada  Lovelace ')).toBe('Ada');
    expect(cleanName('x'.repeat(80))).toHaveLength(24);
    expect(cleanName(' ')).toBe('you');
    expect(cleanName(undefined)).toBe('you');
  });
});
