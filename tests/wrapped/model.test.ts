import {describe, expect, it} from 'vitest';
import {cleanName, FAMILIES, familyOf, postText, shortNumber, TIERS, tierOf, wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {ARCHETYPES} from '../../packages/core/src/analytics/story-archetype.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';
import {readySnapshot} from '../audit-ui/fixture.js';

// SYNTHETIC: tests/audit-ui/story-fixture.ts invents every name, number and phrase.
const data = () => wrappedModel(storySnapshot(), {year: 2026, name: 'Robin Example', now: new Date('2026-12-03T12:00:00Z')});

describe('Wrapped view-model', () => {
  it('maps every one of the 22 archetypes to one of six families', () => {
    for (const a of ARCHETYPES) expect(familyOf(a.id), a.id).not.toBe('fresh_install');
    const members = Object.values(FAMILIES).flatMap(f => f.members);
    expect(new Set(members).size).toBe(members.length);
    expect(Object.keys(FAMILIES).length).toBe(7); // six + The Fresh Install
  });

  it('places tokens on fixed tiers', () => {
    expect(TIERS.map(t => t.name)).toEqual(['Tourist', 'Regular', 'Power User', 'Token Billionaire', 'Final Boss']);
    expect(tierOf(0)).toBe(0);
    expect(tierOf(49_999_999)).toBe(0);
    expect(tierOf(50e6)).toBe(1);
    expect(tierOf(1.9e9)).toBe(2);
    expect(tierOf(2e9)).toBe(3);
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
    expect(d.models?.options).toContain(d.models?.answer);
    expect(d.models?.options.length).toBeLessThanOrEqual(4);
    expect(d.eras?.segments.length).toBeGreaterThan(0);
    expect(d.manners?.fbombs).toBe(131);
    expect(d.verdict.name).toBe(FAMILIES[d.verdict.id].name);
    expect(d.verdict.tagline).toMatch(/\d/); // every tagline quotes a real number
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

  it('has a fresh-install verdict and empty slides when there is no story', () => {
    const d = wrappedModel(readySnapshot(), {year: 2026, name: null});
    expect(d.name).toBe('you');
    expect(d.verdict.id).toBe('fresh_install');
    expect(d.calendar.counts).toHaveLength(365);
  });

  it('cleans the name to one bounded first word', () => {
    expect(cleanName('  Ada  Lovelace ')).toBe('Ada');
    expect(cleanName('x'.repeat(80))).toHaveLength(24);
    expect(cleanName(' ')).toBe('you');
    expect(cleanName(undefined)).toBe('you');
  });
});
