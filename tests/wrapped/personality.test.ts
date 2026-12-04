import {describe, expect, it} from 'vitest';
import {BASE_ORDER, pickPersonality, personalityCode, personalityScores, rarityOf, type PersonalitySignals} from '../../packages/cli/src/wrapped/personality.js';
import {PERSONALITIES} from '../../packages/cli/src/wrapped/model.js';

// SYNTHETIC profiles: invented numbers for kinds of people, nobody's real year.
const base: PersonalitySignals = {prompts: 6000, nightPct: 14, swears: 90, fbombs: 40, thanks: 80, please: 40, medianWords: 22, planPrompts: 60,
  shortPromptPct: 13, nudges: 120, subagents: 900, sessionsWithSubagents: 600, subagentsInThoseSessions: 900, distinctModels: 3, streak: 8, activeDays: 120, tokens: 3e9};
const p = (o: Partial<PersonalitySignals>): PersonalitySignals => ({...base, ...o});

/** name → [signals, the personality it should get] */
const PROFILES: Record<string, [PersonalitySignals, string]> = {
  // a few prompts a week, short ones: nothing stands out much, so the closest habit wins, as common
  casual: [p({prompts: 400, nightPct: 10, swears: 2, fbombs: 1, thanks: 6, please: 2, medianWords: 12, shortPromptPct: 19, nudges: 4, subagents: 30, sessionsWithSubagents: 25, subagentsInThoseSessions: 30, distinctModels: 2, streak: 5, activeDays: 60, tokens: 2e8}), 'speedrunner'],
  // Claude Code launching Task agents on its own: lots of subagents, but ~1.3 per session that used any
  heavyDefaultSubagents: [p({subagents: 2400, sessionsWithSubagents: 1800, subagentsInThoseSessions: 2400, streak: 21, activeDays: 230, tokens: 18e9}), 'machine'],
  nightCoder: [p({nightPct: 48, streak: 9}), 'night_owl'],
  swearer: [p({swears: 420, fbombs: 260, thanks: 30}), 'hothead'],
  polite: [p({thanks: 330, please: 220, swears: 20, fbombs: 4}), 'sweetheart'],
  specWriter: [p({medianWords: 70, planPrompts: 900, shortPromptPct: 4}), 'architect'],
  speedrunner: [p({shortPromptPct: 41, nudges: 700, medianWords: 7}), 'speedrunner'],
  modelHopper: [p({distinctModels: 11}), 'collector'],
};

describe('Wrapped personalities', () => {
  it('has eight base personalities and three legendary ones, each with an emblem scene, four traits and a numbered line', () => {
    expect(Object.keys(PERSONALITIES)).toEqual(['boss', 'night_owl', 'hothead', 'sweetheart', 'architect', 'speedrunner', 'collector', 'machine', 'overlord', 'vampire', 'volcano']);
    for (const [id, x] of Object.entries(PERSONALITIES)) {
      expect(x.traits, id).toHaveLength(4);
      for (const c of x.palette) expect(c, id).toMatch(/^#[0-9a-f]{6}$/);
      expect(x.line, id).toBe(x.line.toLowerCase());
      expect(x.generic, id).toBe(x.generic.toLowerCase());
    }
    expect(Object.entries(PERSONALITIES).filter(([, x]) => x.legendary).map(([id]) => id)).toEqual(['overlord', 'vampire', 'volcano']);
  });

  it('gives each synthetic profile its intended personality, and no personality more than 3 of 8', () => {
    const wins: Record<string, number> = {};
    for (const [name, [sig, want]] of Object.entries(PROFILES)) {
      const got = pickPersonality(sig);
      expect(got.id, `${name}: ${JSON.stringify(personalityScores(sig))}`).toBe(want);
      wins[got.id] = (wins[got.id] ?? 0) + 1;
    }
    expect(Object.keys(PROFILES)).toHaveLength(8);
    for (const [id, n] of Object.entries(wins)) expect(n, id).toBeLessThanOrEqual(3);
  });

  it('keeps The Boss rare: default Task-agent use is not enough, 2× typical per session and 200 total is', () => {
    expect(pickPersonality(PROFILES['heavyDefaultSubagents']![0]).id).not.toBe('boss');
    const few = pickPersonality(p({subagents: 150, sessionsWithSubagents: 30, subagentsInThoseSessions: 150})); // 5× per session, but under 200
    expect(few.id === 'boss' && few.eligible).toBe(false);
    expect(few.scores.boss).toBeLessThan(1.4);
    const boss = pickPersonality(p({subagents: 1600, sessionsWithSubagents: 400, subagentsInThoseSessions: 1600, tokens: 5e9}));
    expect(boss.id).toBe('boss');
    expect(boss.rarity).toBe('epic'); // 4 per session, clamped to 3
  });

  it('upgrades to the three legendary personalities only on their combinations', () => {
    expect(pickPersonality(p({subagents: 1600, sessionsWithSubagents: 400, subagentsInThoseSessions: 1600, tokens: 23e9})).id).toBe('overlord');
    const vamp = pickPersonality(p({nightPct: 52, streak: 31, activeDays: 250}));
    expect(vamp.id).toBe('vampire');
    expect(vamp.rarity).toBe('legendary');
    expect(pickPersonality(p({swears: 540, thanks: 10})).id).toBe('volcano'); // 9 per 100 = 3×
    expect(pickPersonality(p({swears: 420, thanks: 10})).id).toBe('hothead'); // 7 per 100 = 2.33×
  });

  it('is common when nothing is eligible, and grades rarity by score', () => {
    const meh = pickPersonality(p({prompts: 100, nightPct: 5, swears: 0, fbombs: 0, thanks: 0, please: 0, medianWords: 20, shortPromptPct: 10, nudges: 0, subagents: 0, sessionsWithSubagents: 0, subagentsInThoseSessions: 0, distinctModels: 1, streak: 3, activeDays: 20}));
    expect(meh.eligible).toBe(false);
    expect(meh.rarity).toBe('common');
    expect([rarityOf(1.4), rarityOf(1.8), rarityOf(2.29), rarityOf(2.3), rarityOf(2.7)]).toEqual(['common', 'rare', 'rare', 'epic', 'legendary']);
    // ties go in list order
    const zero = pickPersonality(p({prompts: 0, nightPct: 0, swears: 0, thanks: 0, please: 0, medianWords: 0, shortPromptPct: 0, nudges: 0, subagents: 0, sessionsWithSubagents: 0, subagentsInThoseSessions: 0, distinctModels: 0, streak: 0, activeDays: 0}));
    expect(zero.id).toBe(BASE_ORDER[0]);
  });

  it('keeps the four-letter code', () => {
    for (const [sig] of Object.values(PROFILES)) expect(personalityCode(sig)).toMatch(/^[ND][SP][BH][LQ]$/);
    expect(personalityCode(PROFILES['nightCoder']![0])[0]).toBe('N');
  });
});
