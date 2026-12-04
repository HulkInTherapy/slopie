/**
 * Wrapped personalities: eight, plus three legendary ones, each with a rarity.
 *
 * Every personality scores `observed / typical`, where "typical" is a heavy, ordinary user (BASELINE), clamped
 * to [0, 3]. A personality is eligible at 1.4× typical; the highest eligible score wins and ties go in list
 * order. When nothing is eligible the highest still wins, as common. Rarity comes from the winning score.
 *
 * Calibration matters more than cleverness here: Claude Code launches Task subagents on its own, so a raw
 * subagent count is high for everyone. The Boss therefore needs 2× the typical subagents per session
 * (counting only sessions that used any) AND 200 in total. tests/wrapped/personality.test.ts runs a set of
 * synthetic profiles and checks that no personality wins more than three of eight.
 *
 * Pure: no I/O, no DOM, numbers only.
 */

export type PersonalityId = 'boss' | 'night_owl' | 'hothead' | 'sweetheart' | 'architect' | 'speedrunner' | 'collector' | 'machine'
  | 'overlord' | 'vampire' | 'volcano';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

/** The inputs, all counts or shares: nothing anybody typed. */
export interface PersonalitySignals {
  prompts: number;
  /** Share (0..100) of dated prompts sent 10pm–5am. */
  nightPct: number;
  swears: number;
  fbombs: number;
  thanks: number;
  please: number;
  medianWords: number;
  /** Prompts that look like planning or spec work (plan mode, "spec", "plan"), when known. */
  planPrompts: number;
  /** Share (0..100) of prompts of four words or fewer. */
  shortPromptPct: number;
  /** One-word "continue"-style nudges. */
  nudges: number;
  subagents: number;
  /** Sessions that launched at least one subagent, and the subagents in them. */
  sessionsWithSubagents: number;
  subagentsInThoseSessions: number;
  distinctModels: number;
  streak: number;
  activeDays: number;
  tokens: number;
}

/** A typical heavy user. Each score is observed / this. */
export const BASELINE = {nightPct: 20, swearsPer100: 3, thanksPer100: 2, medianWords: 25, subagentsPerSession: 1, streak: 10, distinctModels: 4,
  shortPromptPct: 15} as const;

export const ELIGIBLE = 1.4;
/** Score ceilings per rarity: below 1.8 common, below 2.3 rare, below 2.7 epic, else legendary. */
export function rarityOf(score: number): Rarity {
  return score < 1.8 ? 'common' : score < 2.3 ? 'rare' : score < 2.7 ? 'epic' : 'legendary';
}

/** The eight base personalities, in tie-break order. */
export const BASE_ORDER = ['boss', 'night_owl', 'hothead', 'sweetheart', 'architect', 'speedrunner', 'collector', 'machine'] as const;
export type BaseId = typeof BASE_ORDER[number];

const clamp3 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(3, x)) : 0);
const per100 = (n: number, prompts: number) => (prompts > 0 ? (n / prompts) * 100 : 0);

/** Each base personality's score, 0..3. */
export function personalityScores(s: PersonalitySignals): Record<BaseId, number> {
  const subsPer = s.sessionsWithSubagents > 0 ? s.subagentsInThoseSessions / s.sessionsWithSubagents : 0;
  const bossRaw = subsPer / BASELINE.subagentsPerSession;
  const planShare = s.prompts > 0 ? s.planPrompts / s.prompts : 0;
  const nudgesPer100 = per100(s.nudges, s.prompts);
  return {
    // Gated: Claude Code spawns Task agents by itself, so the bar is 2× typical AND 200 launched.
    boss: bossRaw >= 2 && s.subagents >= 200 ? clamp3(bossRaw) : clamp3(Math.min(bossRaw, 1.39)),
    night_owl: clamp3(s.nightPct / BASELINE.nightPct),
    hothead: clamp3(per100(s.swears, s.prompts) / BASELINE.swearsPer100),
    // a "please" is half a thank-you
    sweetheart: clamp3(per100(s.thanks + s.please / 2, s.prompts) / BASELINE.thanksPer100),
    architect: clamp3(s.medianWords / BASELINE.medianWords + Math.min(0.5, planShare * 5)),
    // short prompts, or a habit of one-word nudges (8 per 100 prompts counts like typical short prompts)
    speedrunner: clamp3(Math.max(s.shortPromptPct / BASELINE.shortPromptPct, nudgesPer100 / 8)),
    collector: clamp3(s.distinctModels / BASELINE.distinctModels),
    // the streak, nudged by how many days overall (150 active days is typical-heavy)
    machine: clamp3((s.streak / BASELINE.streak) * (0.75 + 0.25 * Math.min(1.6, s.activeDays / 150))),
  };
}

export interface PersonalityPick {id: PersonalityId; base: BaseId; score: number; rarity: Rarity; eligible: boolean; scores: Record<BaseId, number>}

export function pickPersonality(s: PersonalitySignals): PersonalityPick {
  const scores = personalityScores(s);
  let best: BaseId = BASE_ORDER[0];
  for (const id of BASE_ORDER) if (scores[id] > scores[best] + 1e-9) best = id;
  const score = Math.round(scores[best] * 100) / 100;
  const eligible = score >= ELIGIBLE;
  let rarity: Rarity = eligible ? rarityOf(score) : 'common';
  let id: PersonalityId = best;
  // legendary: the rare combinations
  if (eligible && best === 'boss' && s.tokens >= 20e9) id = 'overlord';
  else if (eligible && (best === 'night_owl' || best === 'machine') && scores.night_owl >= 2 && scores.machine >= 2) id = 'vampire';
  else if (eligible && best === 'hothead' && scores.hothead >= 2.8) id = 'volcano';
  if (id !== best) rarity = 'legendary';
  else if (rarity === 'legendary') rarity = 'epic'; // the gold card belongs to the three legendary personalities
  return {id, base: best, score, rarity, eligible, scores};
}

/** The 4-letter code: N/D (night/day), S/P (salty/polite), B/H (boss/hands-on), L/Q (long/quick prompts). */
export function personalityCode(s: PersonalitySignals): string {
  const subsPer = s.sessionsWithSubagents > 0 ? s.subagentsInThoseSessions / s.sessionsWithSubagents : 0;
  return [s.nightPct >= 25 ? 'N' : 'D', s.swears > s.thanks ? 'S' : 'P', subsPer >= 1.5 || s.subagents >= 300 ? 'B' : 'H', s.medianWords >= 40 ? 'L' : 'Q'].join('');
}
