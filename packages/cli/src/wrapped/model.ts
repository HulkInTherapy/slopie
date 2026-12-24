/**
 * The Wrapped view-model: one pure function from an audit snapshot (with its story) to the data the
 * page, the share cards and the terminal trailer draw. No I/O, no clock reads (pass `now`), no DOM.
 *
 * Every string a user typed (a project name, a quote) is carried as data and only ever set with
 * `textContent` on the page; nothing here is HTML.
 */
import type {AuditSnapshot} from '../../../core/src/analytics/contracts.js';
import type {AuditStory, PetNameKind, StoryCard} from '../../../core/src/analytics/story-contracts.js';
import {harnessName, modelName} from '../audit-ui/format.js';
import {hx} from '../audit-ui/gfx/color.js';
import {zonedYearStart} from './window.js';
import {COPY, line, type Line} from './copy.js';
import {personalityCode, pickPersonality, type PersonalityId, type PersonalitySignals, type Rarity} from './personality.js';

export const WRAPPED_VERSION = 3;

/* ── tiers ──────────────────────────────────────────────────────────────── */

export interface Tier {id: string; name: string; min: number; hidden?: boolean}
/**
 * Fixed thresholds on the year's tokens (cache included, as every tool reports them). Tiers, not a ranking.
 * The last one is hidden: the ladder shows it as a locked "???" row until somebody reaches it.
 */
export const TIERS: readonly Tier[] = [
  {id: 'tourist', name: 'Tourist', min: 0},
  {id: 'regular', name: 'Regular', min: 100e6},
  {id: 'billionaire', name: 'Token Billionaire', min: 1e9},
  {id: 'tycoon', name: 'Token Tycoon', min: 10e9},
  {id: 'boss', name: 'Final Boss', min: 20e9},
  {id: 'singularity', name: 'The Singularity', min: 50e9, hidden: true},
];
export function tierOf(tokens: number): number {
  let i = 0;
  for (let k = 0; k < TIERS.length; k++) if (tokens >= TIERS[k]!.min) i = k;
  return i;
}

/* ── personalities ──────────────────────────────────────────────────────── */

/** The frost palette (hex literals go through hx so the bundler never turns them into id-like numbers). */
const PAL = {peri: hx('4c5bf0'), blush: hx('f6b8c4'), peach: hx('ffd2b0'), lilac: hx('cdbdf6'), ice: hx('bfd8ff'), mint: hx('bfebdd'),
  lavender: hx('b9a8ff'), pink: hx('ff9ec7'), gold: hx('f2c66d'), night: hx('101a5c')};
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');

export type {PersonalityId, Rarity} from './personality.js';
interface PersonalityDef {name: string; palette: [string, string]; traits: string[]; blurb: string; generic: string; legendary?: boolean; scene: 'snow' | 'night'}
/** One-liners take {n}; `generic` is the line when the number is missing. */
export const PERSONALITIES: Readonly<Record<PersonalityId, PersonalityDef & {line: string}>> = {
  boss: {name: 'The Boss', palette: [css(PAL.peri), css(PAL.peach)], traits: ['delegator', 'parallel thinker', 'big picture', 'hands off keys'], scene: 'snow',
    blurb: 'you run a team of agents.', line: "{n} subagents. you don't code anymore. you manage.", generic: "you run a team of agents. you don't code anymore."},
  night_owl: {name: 'The Night Owl', palette: [css(PAL.lavender), css(PAL.ice)], traits: ['after hours', 'deep focus', 'past midnight', 'unsleeping'], scene: 'night',
    blurb: 'your best work happens after everyone is asleep.', line: '{n}% of your prompts landed after 10pm.', generic: 'you work while the world sleeps.'},
  hothead: {name: 'The Hothead', palette: [css(PAL.blush), css(PAL.peach)], traits: ['unfiltered', 'high voltage', 'zero patience', 'thick-skinned agent'], scene: 'snow',
    blurb: 'you say what you mean, loudly.', line: '{n} f-bombs per thank-you. your agent has thick skin.', generic: 'you say what you mean, loudly.'},
  sweetheart: {name: 'The Sweetheart', palette: [css(PAL.pink), css(PAL.blush)], traits: ['please and thanks', 'patient', 'warm-hearted', 'first spared'], scene: 'snow',
    blurb: 'please, thank you, great job.', line: "you thanked a machine {n} times. it'll remember that.", generic: "you say please to a machine. it'll remember that."},
  architect: {name: 'The Architect', palette: [css(PAL.ice), css(PAL.peri)], traits: ['spec-first', 'long-form', 'plans ahead', 'few retries'], scene: 'snow',
    blurb: 'calm, precise, thorough.', line: 'median prompt: {n} words. you write specs, not prompts.', generic: 'you write specs, not prompts.'},
  speedrunner: {name: 'The Speedrunner', palette: [css(PAL.mint), css(PAL.ice)], traits: ['few words', 'fast hands', 'keep going', 'no small talk'], scene: 'snow',
    blurb: 'why use many word when few do trick.', line: "{n}% of your prompts were four words or less. efficient.", generic: 'why use many word when few do trick.'},
  collector: {name: 'The Collector', palette: [css(PAL.lilac), css(PAL.mint)], traits: ['model hopper', 'curious', 'side-by-side', 'no favourites'], scene: 'snow',
    blurb: 'every model, at least once.', line: '{n} models this year. commitment issues.', generic: 'every model, at least once. commitment issues.'},
  machine: {name: 'The Machine', palette: [css(PAL.peach), css(PAL.mint)], traits: ['every day', 'unstoppable', 'streak keeper', 'no days off'], scene: 'snow',
    blurb: 'you just keep showing up.', line: '{n} days in a row. touch grass (after this).', generic: 'you just keep showing up. touch grass.'},
  overlord: {name: 'The Overlord', palette: [css(PAL.gold), css(PAL.peri)], traits: ['commander', 'army of agents', 'token furnace', 'bow'], scene: 'night', legendary: true,
    blurb: 'an army of agents answers to you.', line: 'an army of agents and {n} tokens. bow.', generic: 'an army of agents answers to you. bow.'},
  vampire: {name: 'The Vampire', palette: [css(PAL.lavender), css(PAL.pink)], traits: ['nocturnal', 'relentless', 'no sunlight', 'eternal streak'], scene: 'night', legendary: true,
    blurb: 'nights, every night.', line: "you haven't seen daylight since {n}.", generic: "you haven't seen daylight in months."},
  volcano: {name: 'The Volcano', palette: [css(PAL.pink), css(PAL.peach)], traits: ['eruptive', 'magma-hot', 'unfiltered', 'agent hr case'], scene: 'snow', legendary: true,
    blurb: 'the loudest keyboard in the building.', line: 'your agent files hr complaints in its sleep.', generic: 'your agent files hr complaints in its sleep.'},
};

/* ── the view-model ─────────────────────────────────────────────────────── */

export interface WrappedData {
  tools?: AuditSnapshot['tools'];
  v: typeof WRAPPED_VERSION;
  /** "2026", or "all time" for --all. */
  label: string;
  year: number | null;
  /** The scanned dates when they are not the whole calendar year (e.g. "Mar 3 – Jun 30"), else null. */
  range: string | null;
  name: string;
  generatedAt: string;
  /** Set when the window opens before the first log line (the year started before the logs did). */
  logsStart: string | null;
  sourceNames?: string[];
  apps?: AuditSnapshot['apps'];
  totals: {prompts: number; sessions: number; activeDays: number; projects: number};
  tokens: {value: number; short: string; novels: number; tier: number};
  /** The ladder, lowest first; the hidden top tier's name travels only when it is reached. */
  tiers: readonly {id: string; name: string; min: number; minShort: string; hidden: boolean}[];
  tierLine: string;
  /** `usd` is rounded for display; `exact` keeps the cents for the plan multiple. */
  /** `multiple`: the API bill over a $200/month plan for the active months. */
  bill: {usd: number; exact: number; activeMonths: number; multiple: number; monthly: {month: string; usd: number}[]} | null;
  /** `counts` is the drawn calendar: the year, or the last 53 weeks for a wider window (`span`). Active days, streak and busiest day cover every scanned date. */
  calendar: {start: string; counts: number[]; span: 'year' | 'last 53 weeks'; activeDays: number; streak: number; busiest: {day: string; prompts: number} | null};
  /** null when no prompt carries a time of day. */
  clock: {hours: number[]; peakHour: number | null; persona: 'night owl' | 'early bird' | 'day shift'; lateNightPct: number | null;
    after10Pct: number; beforeNinePct: number; angriestHour: number | null; calmestHour: number | null} | null;
  models: {options: string[]; answer: string; bars: {label: string; pct: number; maker: string}[]} | null;
  eras: {first: string; last: string; segments: {label: string; months: number; from: string}[]} | null;
  /** Always present when there are prompts (counted from every prompt, not from a detector that may not fire). */
  manners: {fbombs: number; thanks: number; ratio: number | null; nemesis: string | null; softSpot: string | null} | null;
  talk: {phrase: string | null; phraseCount: number; runnersUp: {phrase: string; count: number}[]; petName: string | null; petCount: number;
    petKind: PetNameKind | null; petShare: number; petOthers: readonly {term: string; count: number}[];
    nudge: string | null; nudgeCount: number} | null;
  priciest: {usd: number; timesMedian: number; day: string; model: string | null; quote: string | null} | null;
  projects: {top: {name: string; prompts: number}[]; total: number; gotAway: {name: string; idleDays: number; prompts: number} | null} | null;
  managing: {total: number; months: {month: string; n: number}[]; firstMonth: string | null; peakMonth: string | null; peak: number} | null;
  verdict: {id: PersonalityId; name: string; tagline: string; blurb: string};
  /** The page's own words from the first and the latest prompt of the window: page only, never an image. */
  /** `fallback`: the quote is from another prompt of the same session (the first one was all paths or code). */
  first: {text: string | null; when: string; day: string; hour: number | null; fallback: boolean} | null;
  last: {text: string | null; when: string; day: string; soFar: boolean; fallback: boolean} | null;
  lengths: {months: {month: string; words: number}[]; first: number; last: number; ratio: number} | null;
  personality: {id: PersonalityId; name: string; code: string; line: string; blurb: string; traits: string[]; palette: [string, string];
    rarity: Rarity; score: number; legendary: boolean; scene: 'snow' | 'night'};
  /** Every line slopie says, picked by the data (copy.ts). */
  copy: Record<string, Line[]>;
  /** The three most surprising facts, safe for a public image: counts and fixed labels only, never anything typed. */
  facts: string[];
  /** The same facts as share-card chips: a value over a short fixed label. */
  chips: {v: string; l: string}[];
}

export interface WrappedOptions {
  /** Override the year read from the snapshot's scope (tests); by default the label always matches what was scanned. */
  year?: number | null;
  name?: string | null;
  now?: Date;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthShort = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;
export const monthLong = (ym: string) => MONTHS_LONG[Number(ym.slice(5, 7)) - 1] ?? ym;
export const dayLabel = (d: string) => `${monthShort(d)} ${Number(d.slice(8, 10))}`;
export function hour12(h: number): string {
  const x = ((h % 24) + 24) % 24;
  return x === 0 ? '12am' : x === 12 ? '12pm' : x < 12 ? `${x}am` : `${x - 12}pm`;
}
const int = (n: number) => Math.round(n).toLocaleString('en-US');
export function shortNumber(n: number): string {
  for (const [s, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (Math.abs(n) >= s) { const v = n / s; return (v >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString()) + u; }
  }
  return Math.round(n).toString();
}
export const usd = (n: number) => '$' + (n >= 10 ? int(n) : n.toFixed(2));

export function wrappedBillUsd(measuredUsd: number): number | null {
  const exact = Math.round(measuredUsd * 100) / 100;
  return exact > 0.5 ? exact : null;
}
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOf = (c: StoryCard | null, k: string): number | null => (c && fin(c.numbers[k]) ? c.numbers[k] as number : null);
const strOf = (c: StoryCard | null, k: string): string | null => { const v = c?.numbers[k]; return typeof v === 'string' && v ? v : null; };
/** Model ids become display names; display names pass through. "Claude Opus 5" → "Opus 5" (shorter on a slide). */
export function modelLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const name = /[A-Z]/.test(raw) && !raw.includes('/') ? raw : modelName(raw);
  return name.replace(/^Claude\s+/, '');
}

function storyOf(s: AuditSnapshot): AuditStory | null {
  const st = (s.launch as {story?: AuditStory | null} | undefined)?.story;
  return st && typeof st === 'object' && Array.isArray(st.cards) ? st : null;
}

function isoDays(year: number): string[] {
  const out: string[] = [];
  for (let t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

function spanDays(first: string, last: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(first + 'T00:00:00Z'), end = Date.parse(last + 'T00:00:00Z'); t <= end; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

function longestRun(counts: readonly number[]): number {
  let best = 0, run = 0;
  for (const c of counts) { run = c > 0 ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/** The year and label a snapshot's scope actually covers. */
export function scopeOf(snapshot: AuditSnapshot): {year: number | null; label: string; range: string | null; from: string | null; to: string | null} {
  const zone = snapshot.scope.timezone || 'UTC';
  const from = snapshot.scope.eventFrom ? localDay(snapshot.scope.eventFrom, zone) : null;
  const to = snapshot.scope.asOf ? localDay(snapshot.scope.asOf, zone) : null;
  if (!from && !to) return {year: null, label: 'all time', range: null, from: null, to: null};
  if (from && to && from.slice(0, 4) === to.slice(0, 4)) {
    const year = Number(from.slice(0, 4));
    const full = Date.parse(snapshot.scope.eventFrom!) <= zonedYearStart(year, zone) && Date.parse(snapshot.scope.asOf!) >= zonedYearStart(year + 1, zone) - 1;
    return {year, label: String(year), range: full ? null : `${dayLabel(from)} – ${dayLabel(to)}`, from, to};
  }
  const longDay = (d: string) => `${dayLabel(d)}, ${d.slice(0, 4)}`;
  return {year: null, label: from && to ? `${longDay(from)} – ${longDay(to)}` : from ? `since ${longDay(from)}` : `until ${longDay(to!)}`, range: null, from, to};
}

export function wrappedModel(snapshot: AuditSnapshot, o: WrappedOptions = {}): WrappedData {
  const story = storyOf(snapshot);
  const card = (id: string) => story?.cards.find(c => c.id === id) ?? null;
  const sc = o.year !== undefined ? {year: o.year, label: o.year === null ? 'all time' : String(o.year), range: null, from: null, to: null} : scopeOf(snapshot);
  const year = sc.year;
  const inScope = (d: string) => (year !== null ? d.startsWith(`${year}-`) : (!sc.from || d >= sc.from.slice(0, d.length)) && (!sc.to || d <= sc.to.slice(0, d.length)));
  const inYear = inScope;
  const t = story?.totals;

  // ── days: every scanned date counts; the drawn calendar is the year, or the last 53 weeks of a wider window
  const act = (snapshot.activity ?? []).filter(a => a && typeof a.date === 'string' && inScope(a.date.slice(0, 10)));
  const byDay = new Map(act.map(a => [a.date.slice(0, 10), a.count]));
  if (!byDay.size && story) for (const d of story.spend.daily) if (inScope(d.day) && d.prompts > 0) byDay.set(d.day, d.prompts);
  const sortedDays = [...byDay.keys()].sort();
  let days: string[];
  if (year !== null) days = isoDays(year);
  else {
    const first = sortedDays[0] ?? (o.now ?? new Date()).toISOString().slice(0, 10);
    const lastYear = Number((sortedDays.at(-1) ?? first).slice(0, 4));
    days = [];
    for (let y = Number(first.slice(0, 4)); y <= lastYear; y++) days.push(...isoDays(y));
    const lastIdx = sortedDays.length ? days.indexOf(sortedDays.at(-1)!) : days.length - 1;
    days = days.slice(Math.max(0, lastIdx + 1 - 371), lastIdx + 1);
  }
  const counts = days.map(d => byDay.get(d) ?? 0);
  const activeDays = [...byDay.values()].filter(c => c > 0).length;
  let busiest: {day: string; prompts: number} | null = null;
  for (const [d, c] of byDay) if (c > 0 && (!busiest || c > busiest.prompts)) busiest = {day: d, prompts: c};
  const allDays = sortedDays.length ? spanDays(sortedDays[0]!, sortedDays.at(-1)!) : [];
  const streakAll = longestRun(allDays.map(d => byDay.get(d) ?? 0));

  const firstDay = t?.firstAt ? localDay(t.firstAt, story?.timezone ?? snapshot.scope.timezone) : (sortedDays[0] ?? null);
  const logsStart = year !== null && firstDay && firstDay > (sc.from ?? `${year}-01-01`) && firstDay > `${year}-01-07` ? firstDay : null;

  // ── tokens and tier
  const tokens = t?.tokens ?? 0;
  const tier = tierOf(tokens);

  // ── bill
  const spend = story?.spend;
  const monthly = (spend?.monthly ?? []).filter(m => inYear(m.month)).map(m => ({month: m.month, usd: Math.round(m.measuredUsd)}));
  const monthsActive = new Set([...(spend?.monthly ?? []).filter(m => inYear(m.month) && m.prompts > 0).map(m => m.month),
    ...sortedDays.filter(d => (byDay.get(d) ?? 0) > 0).map(d => d.slice(0, 7))]).size;
  const activeMonths = Math.max(1, monthsActive);
  const exact = spend ? wrappedBillUsd(spend.measuredUsd) : null;
  const bill = exact === null ? null : {usd: Math.round(exact), exact, activeMonths,
    multiple: Math.round(exact / (PLAN_USD * activeMonths) * 10) / 10, monthly};

  // ── clock
  const hours = [...(story?.rhythm.hours ?? new Array<number>(24).fill(0))];
  const datedPrompts = hours.reduce((a, b) => a + b, 0);
  const totalH = datedPrompts || 1;
  const share = (hs: number[]) => Math.round(hs.reduce((a, h) => a + (hours[h] ?? 0), 0) / totalH * 100);
  const after10Pct = share([22, 23, 0, 1, 2, 3, 4]);
  const beforeNinePct = share([5, 6, 7, 8]);
  const late = story?.rhythm.lateNightDaysPct ?? null;
  const persona = (late !== null && late >= 30) || after10Pct >= 25 ? 'night owl' : beforeNinePct >= 15 ? 'early bird' : 'day shift';
  const owl = card('night_owl');

  // ── models
  const byLabel = new Map<string, number>();
  for (const r of story?.modelShare.rows ?? []) { const l = modelLabel(r.label || r.model); if (l) byLabel.set(l, (byLabel.get(l) ?? 0) + r.tokenSharePct); }
  const ranked = [...byLabel].sort((a, b) => b[1] - a[1]).filter(([, p]) => p > 0);
  const models = ranked.length >= 2 ? {
    answer: ranked[0]![0],
    options: ranked.slice(0, 4).map(([l]) => l).sort((a, b) => a.localeCompare(b)),
    bars: ranked.slice(0, 5).map(([label, pct]) => ({label, pct: Math.round(pct), maker: makerOf(label)})),
  } : null;

  // ── eras: the top model of each month, merged into runs
  const timeline = (story?.modelShare.timeline ?? []).filter(m => inYear(m.month)).sort((a, b) => (a.month < b.month ? -1 : 1));
  const segments: {label: string; months: number; from: string}[] = [];
  for (const m of timeline) {
    const label = modelLabel(m.label || m.model) ?? '?';
    const last = segments.at(-1);
    if (last && last.label === label) last.months++;
    else segments.push({label, months: 1, from: m.month});
  }
  const eras = segments.length ? {first: segments[0]!.label, last: segments.at(-1)!.label, segments} : null;

  // ── manners: counted from every prompt (story.signals); the detector card is only the fallback for older stories
  const sig = signalsOf(story);
  const tvs = card('thanks_vs_swears');
  const fbombs = sig?.fbombs ?? numOf(tvs, 'fbombs') ?? numOf(tvs, 'fwords') ?? 0, thanks = sig?.thanks ?? numOf(tvs, 'thanks') ?? 0;
  const nemesis = modelLabel(story?.models.worst?.label ?? story?.models.worst?.model);
  const softSpot = modelLabel(story?.models.best?.label ?? story?.models.best?.model);
  const manners = (t?.prompts ?? 0) > 0 || fbombs > 0 || thanks > 0
    ? {fbombs, thanks, ratio: thanks > 0 && fbombs > 0 ? Math.round((Math.max(fbombs, thanks) / Math.min(fbombs, thanks)) * 10) / 10 : null, nemesis, softSpot} : null;

  // ── talk
  const h = story?.highlights;
  const cont = card('continue_count');
  // The most-said phrase leads, whatever the detector's own ranking (it weights by rarity).
  const phrases = h?.catchphrase ? [{phrase: h.catchphrase.phrase, count: h.catchphrase.count}, ...h.catchphrase.runnersUp.map(r => ({phrase: r.phrase, count: r.count}))]
    .sort((a, b) => b.count - a.count) : [];
  const talk = h?.catchphrase || h?.petName || cont ? {
    phrase: phrases[0]?.phrase ?? null, phraseCount: phrases[0]?.count ?? 0,
    runnersUp: phrases.slice(1, 3),
    petName: h?.petName?.term ?? null, petCount: h?.petName?.count ?? 0,
    petKind: h?.petName?.kind ?? null, petShare: h?.petName?.share ?? 0, petOthers: h?.petName?.others ?? [],
    nudge: strOf(cont, 'word'), nudgeCount: numOf(cont, 'count') ?? 0,
  } : null;

  // ── priciest sentence (the quote stays on this machine: the page shows it only on request)
  const mep = h?.mostExpensivePrompt;
  const mepCard = card('most_expensive_sentence');
  const priciest = mep && mep.costUsd > 0 ? {usd: mep.costUsd, timesMedian: mep.timesMedian, day: mep.day, model: modelLabel(mep.model),
    quote: mep.quote ?? mepCard?.quote ?? null} : null;

  // ── projects (page only; never on an image)
  const projectList = (story?.projects ?? []).slice(0, 5).map(p => ({name: p.name ?? p.alias, prompts: p.prompts}));
  const ga = h?.gotAway;
  const projects = projectList.length ? {top: projectList, total: t?.projects ?? projectList.length,
    gotAway: ga && ga.project ? {name: ga.project, idleDays: ga.idleDays, prompts: ga.prompts} : null} : null;

  // ── managing
  const orch = card('orchestrator');
  const subsTotal = t?.subagents ?? 0;
  const recorded = (orch?.chart.series[0]?.points ?? []).filter(p => typeof p.x === 'string' && inYear(p.x) && p.y > 0).map(p => ({month: String(p.x), n: p.y}));
  // Older snapshots sometimes carry a wider chart than the selected window.
  const subMonths = recorded.reduce((sum, m) => sum + m.n, 0) <= subsTotal ? recorded : [];
  const peakM = subMonths.reduce<{month: string; n: number} | null>((b, m) => (!b || m.n > b.n ? m : b), null);
  const managing = subsTotal >= 5 ? {total: subsTotal, months: subMonths, firstMonth: subMonths.find(m => m.n > 0)?.month ?? null,
    peakMonth: peakM && peakM.n > 0 ? peakM.month : null, peak: peakM?.n ?? 0} : null;

  // ── first and latest words, prompt length
  const zone = story?.timezone ?? snapshot.scope.timezone ?? 'UTC';
  const fp = h?.firstPrompt, lp = h?.latestPrompt;
  const first = fp ? {text: fp.quote ?? null, when: whenOf(fp.at, zone) ?? dayLabel(fp.day), day: fp.day, hour: hourOf(fp.at, zone),
    fallback: (fp as {fallback?: boolean}).fallback === true} : null;
  const lastDayStr = lp?.day ?? '';
  const last = lp ? {text: lp.quote ?? null, when: whenOf(lp.at, zone) ?? dayLabel(lp.day), day: lp.day,
    soFar: year === null || lastDayStr < `${year}-12-28`, fallback: (lp as {fallback?: boolean}).fallback === true} : null;
  const lenCard = card('prompt_length_evolution');
  const lenPts = (lenCard?.chart.series[0]?.points ?? []).filter(p => typeof p.x === 'string' && fin(p.y)).map(p => ({month: String(p.x), words: Math.round(p.y)}));
  const lengths = lenPts.length >= 3 ? (() => {
    const f = lenPts[0]!.words, l = lenPts.at(-1)!.words;
    return {months: lenPts, first: f, last: l, ratio: numOf(lenCard, 'ratio') ?? Math.round(Math.max(l, 1) / Math.max(f, 1) * 10) / 10};
  })() : null;

  // ── personality
  const streak = Math.max(longestRun(counts), streakAll);
  const nightShare = Math.round([22, 23, 0, 1, 2, 3, 4].reduce((a, h) => a + (hours[h] ?? 0), 0) / totalH * 100);
  const medianWords = sig?.medianWords ?? numOf(lenCard, 'now_median_words') ?? lengths?.last ?? ((t?.words ?? 0) / Math.max(1, t?.prompts ?? 0));
  const signals: PersonalitySignals = {
    prompts: sig?.prompts ?? t?.prompts ?? 0,
    nightPct: sig?.nightPct ?? (datedPrompts ? nightShare : 0),
    swears: sig?.swears ?? numOf(tvs, 'swears') ?? fbombs,
    fbombs, thanks,
    please: sig?.please ?? numOf(tvs, 'please') ?? 0,
    medianWords,
    planPrompts: sig?.planPrompts ?? 0,
    shortPromptPct: sig?.shortPromptPct ?? 0,
    nudges: sig?.nudges ?? numOf(cont, 'count') ?? 0,
    subagents: subsTotal,
    // older stories lack per-session counts: assume every session took part (the conservative reading)
    sessionsWithSubagents: sig?.sessionsWithSubagents ?? (subsTotal > 0 ? Math.max(1, t?.sessions ?? 1) : 0),
    subagentsInThoseSessions: sig?.subagentsInThoseSessions ?? subsTotal,
    distinctModels: sig?.distinctModels ?? new Set((story?.modelShare.rows ?? []).map(r => modelLabel(r.label || r.model))).size,
    streak, activeDays, tokens,
  };
  const personality = personalityOf(signals, {late, after10Pct, firstActive: sortedDays.find(d => (byDay.get(d) ?? 0) > 0) ?? null, tokens});
  const verdict = {id: personality.id, name: personality.name, tagline: personality.line, blurb: personality.blurb};

  const data: WrappedData = {
    v: WRAPPED_VERSION,
    label: sc.label,
    year,
    range: sc.range,
    name: cleanName(o.name),
    generatedAt: (o.now ?? new Date()).toISOString(),
    logsStart,
    ...(snapshot.apps?.length ? {apps: snapshot.apps} : {}),
    ...(snapshot.apps?.length || snapshot.sources.some(s => (s.harness === 'grok' || s.harness === 'grok-cli') && s.conversations > 0) ? {
      sourceNames: [...new Set([...snapshot.sources.filter(s => s.conversations > 0).map(s => harnessName(s.harness)), ...(snapshot.apps ?? []).map(app => app.name)])],
    } : {}),
    totals: {prompts: t?.prompts ?? 0, sessions: t?.sessions ?? 0, activeDays, projects: t?.projects ?? 0},
    tokens: {value: tokens, short: shortNumber(tokens), novels: Math.round(tokens / 120_000), tier},
    tiers: TIERS.map((x, i) => ({id: x.id, name: x.hidden && tier < i ? '???' : x.name, min: x.min, minShort: x.min ? shortNumber(x.min) : '0', hidden: !!x.hidden})),
    tierLine: COPY.tokens.tier[TIERS[tier]!.id] ?? '',
    bill,
    ...(snapshot.tools?.total ? {tools: snapshot.tools} : {}),
    calendar: {start: days[0] ?? '', counts, span: year !== null ? 'year' : 'last 53 weeks', activeDays, streak, busiest},
    clock: datedPrompts === 0 ? null : {hours, peakHour: story?.rhythm.peakHour ?? null, persona, lateNightPct: late, after10Pct, beforeNinePct,
      angriestHour: numOf(owl, 'angriest_hour') ?? numOf(owl, 'angriestHour'), calmestHour: numOf(owl, 'calmest_hour') ?? numOf(owl, 'calmestHour')},
    models, eras, manners, talk, priciest, projects, managing, verdict, first, last, lengths, personality,
    facts: [], chips: [],
    copy: {},
  };
  const fx = factsOf(data);
  data.facts = fx.facts; data.chips = fx.chips;
  data.copy = copyOf(data);
  return data;
}

function localDay(iso: string, tz: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  try { return new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(t); }
  catch { return iso.slice(0, 10); }
}

/** The first token of a Git identity is eligible only if it looks like a first name. */
export function cleanName(raw: string | null | undefined): string {
  const first = (raw ?? '').trim().split(/\s+/)[0]?.normalize('NFC') ?? '';
  return /^\p{L}{2,20}$/u.test(first) ? first : '';
}

const PLAN_USD = 200;

/** Maker of a model, from its display name (a small mono label under the model on the page). */
export function makerOf(label: string): string {
  const l = label.toLowerCase();
  if (/opus|sonnet|haiku|fable|claude/.test(l)) return 'Anthropic';
  if (/gpt|codex|\bo[0-9]\b|chatgpt/.test(l)) return 'OpenAI';
  if (/gemini|gemma/.test(l)) return 'Google';
  if (/grok/.test(l)) return 'xAI';
  if (/deepseek/.test(l)) return 'DeepSeek';
  if (/kimi|moonshot/.test(l)) return 'Moonshot';
  if (/qwen/.test(l)) return 'Alibaba';
  if (/glm/.test(l)) return 'Z.ai';
  if (/composer|cursor/.test(l)) return 'Cursor';
  return '';
}

/** "Jan 2, 11:04 pm" in the user's zone, or null when the instant is missing. */
function whenOf(iso: string | undefined, zone: string): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', {timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(t)
      .replace(/\u202f/g, ' ').replace(/ (AM|PM)$/, (_m, x: string) => ' ' + x.toLowerCase());
  } catch { return null; }
}

/** The story's per-prompt counts (story.signals, facts v11+); null for older stories. */
interface StorySignalsLike {prompts?: number; nightPct?: number; swears?: number; fbombs?: number; thanks?: number; please?: number; medianWords?: number;
  planPrompts?: number; shortPromptPct?: number; nudges?: number; sessionsWithSubagents?: number; subagentsInThoseSessions?: number; distinctModels?: number}
function signalsOf(story: AuditStory | null): StorySignalsLike | null {
  const raw = (story as {signals?: unknown} | null)?.signals;
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (fin(v)) out[k] = v;
  return out as StorySignalsLike;
}

function hourOf(iso: string | undefined, zone: string): number | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  try { return Number(new Intl.DateTimeFormat('en-US', {timeZone: zone, hour: 'numeric', hourCycle: 'h23'}).format(t)) % 24; } catch { return null; }
}

/** One of eight personalities (or three legendary ones), scored against a typical heavy user: personality.ts. */
function personalityOf(s: PersonalitySignals, x: {late: number | null; after10Pct: number; firstActive: string | null; tokens: number}): WrappedData['personality'] {
  const pick = pickPersonality(s);
  const P = PERSONALITIES[pick.id];
  const r1 = (v: number) => Math.round(v * 10) / 10;
  let n: string | null = null;
  if (s.prompts > 0) {
    switch (pick.id) {
      case 'boss': n = s.subagents >= 5 ? int(s.subagents) : null; break;
      case 'night_owl': n = s.nightPct >= 5 ? String(Math.round(s.nightPct)) : null; break;
      case 'hothead': n = s.fbombs > 0 && s.thanks > 0 ? String(r1(s.fbombs / s.thanks)) : null; break;
      case 'sweetheart': n = s.thanks > 0 ? int(s.thanks) : null; break;
      case 'architect': n = s.medianWords >= 1 ? int(s.medianWords) : null; break;
      case 'speedrunner': n = s.shortPromptPct >= 1 ? String(Math.round(s.shortPromptPct)) : null; break;
      case 'collector': n = s.distinctModels >= 2 ? String(s.distinctModels) : null; break;
      case 'machine': n = s.streak >= 2 ? String(s.streak) : null; break;
      case 'overlord': n = shortNumber(x.tokens); break;
      case 'vampire': n = x.firstActive ? MONTHS_LONG[Number(x.firstActive.slice(5, 7)) - 1]!.toLowerCase() : null; break;
      case 'volcano': n = ''; break;
    }
  }
  let text = n !== null ? P.line.replace('{n}', n) : P.generic;
  // hothead with no thank-yous: the ratio would divide by zero
  if (pick.id === 'hothead' && n === null && s.fbombs > 0) text = `${int(s.fbombs)} f-bombs and not one thank-you. your agent has thick skin.`;
  return {id: pick.id, name: P.name, code: personalityCode(s), line: text, blurb: P.blurb, traits: [...P.traits], palette: [...P.palette],
    rarity: pick.rarity, score: pick.score, legendary: !!P.legendary, scene: P.scene};
}

/**
 * Public-safe facts for the share card, most surprising first. Numbers only: no names, no quotes. Each is a
 * sentence (facts) and the same fact as a chip, a value over a short fixed label (chips), for the card.
 */
function factsOf(d: WrappedData): {facts: string[]; chips: {v: string; l: string}[]} {
  const out: [number, string, string, string][] = [];
  if (d.manners?.ratio && d.manners.fbombs > d.manners.thanks && d.manners.ratio >= 1.5) out.push([90, `${d.manners.ratio} f-bombs per thank-you`, `${d.manners.ratio}`, 'f-bombs per thanks']);
  else if (d.manners && d.manners.thanks > d.manners.fbombs * 2 && d.manners.thanks >= 10) out.push([70, `${int(d.manners.thanks)} thank-yous, ${int(d.manners.fbombs)} f-bombs`, int(d.manners.thanks), 'thank-yous']);
  if (d.priciest && d.priciest.usd >= 5) out.push([85, `one prompt cost ${usd(d.priciest.usd)}`, usd(d.priciest.usd), 'priciest prompt']);
  if (d.managing && d.managing.total >= 50) out.push([80, `${int(d.managing.total)} subagents launched`, int(d.managing.total), 'subagents']);
  if (d.clock && d.clock.lateNightPct !== null && d.clock.lateNightPct >= 25) out.push([75, `${Math.round(d.clock.lateNightPct)}% of days ended after 1am`, `${Math.round(d.clock.lateNightPct)}%`, 'days past 1am']);
  if (d.calendar.streak >= 10) out.push([70, `a ${d.calendar.streak}-day streak`, String(d.calendar.streak), 'day streak']);
  if (d.talk && d.talk.nudgeCount >= 20) out.push([65, `${int(d.talk.nudgeCount)} one-word nudges to keep going`, int(d.talk.nudgeCount), 'one-word nudges']);
  if (d.calendar.activeDays > 0) out.push([50, `${d.calendar.activeDays} days at the keyboard`, String(d.calendar.activeDays), 'days at it']);
  out.push([40, `${int(d.totals.prompts)} prompts`, int(d.totals.prompts), 'prompts']);
  const top = out.sort((a, b) => b[0] - a[0]).slice(0, 3);
  return {facts: top.map(f => f[1]), chips: top.map(f => ({v: f[2], l: f[3]}))};
}

/** The pre-written post (lowercase voice). `multiple` comes from the plan the user picks on the page. */
export function postText(d: WrappedData, multiple: number | null): string {
  const parts = [`my ${d.year === null ? 'year' : d.year} with coding agents: ${d.tokens.short.toLowerCase()} tokens`];
  if (d.bill) parts.push(`, ${usd(d.bill.usd)} at api prices${multiple && multiple >= 1.5 ? ` (≈${Math.round(multiple)}× my plan)` : ''}`);
  return `${parts.join('')}. apparently i'm ${d.verdict.name.toLowerCase()}. npx slopie`;
}

/* ── copy: every line slopie says, picked by the data (the templates live in copy.ts) ── */

const lower = (s: string) => s.toLowerCase().replace(/\s?(am|pm)$/, '$1');
const r1 = (n: number) => (n >= 100 ? int(n) : (Math.round(n * 10) / 10).toString());

export function copyOf(d: WrappedData): Record<string, Line[]> {
  const C = COPY, out: Record<string, Line[]> = {};
  const nextYear = d.year !== null ? String(d.year + 1) : 'next-year';

  out['hello'] = [line(C.hello.greet, {name: d.name}), line(C.hello.watching[d.year === null ? 1 : 0]!), line(C.hello.ask)];
  if (d.range) out['helloNote'] = [line(C.hello.covers, {range: d.range.toLowerCase()})];
  else if (d.logsStart) out['helloNote'] = [line(C.hello.logsStart, {day: dayLabel(d.logsStart).toLowerCase()})];

  if (d.first) {
    const f = d.first, when = lower(f.when), h = f.hour, jan1 = f.day.endsWith('-01-01');
    const t = jan1 && h !== null && h < 6 ? C.first.hangover : jan1 ? C.first.newYear : f.day.slice(5) > '01-14' && d.year !== null ? C.first.lateJan
      : h === null ? C.first.midday : h < 5 ? C.first.smallHours : h < 9 ? C.first.dawn : h < 18 ? C.first.midday : C.first.evening;
    out['first'] = [line(t, {when}), line(f.text === null ? C.first.none : f.fallback ? C.first.fallback : C.first.said)];
  }

  out['tokens'] = [line(C.tokens.pre), line(C.tokens.post), line(d.tierLine)];

  if (d.bill) {
    const m = d.bill.multiple;
    out['bill'] = [line(C.bill.pre), line(m >= 1.5 ? C.bill.plans : m >= 1 ? C.bill.onePlan : C.bill.covered, {m: r1(m)})];
  }

  {
    const n = d.calendar.activeDays, cal = d.calendar;
    const quip = n >= 250 ? C.days.gym : n >= 150 ? C.days.job : n >= 60 ? C.days.regular : C.days.rare;
    const busiest = cal.busiest ? dayLabel(cal.busiest.day).toLowerCase() : '';
    out['days'] = [line(C.days.head[cal.span === 'year' ? 0 : 1]!, {n: int(n)}), line(quip)];
    if (busiest) out['days'].push(line(cal.streak > 1 ? C.days.note : C.days.noteNoStreak, {streak: cal.streak, busiest}));
  }

  if (d.clock) {
    const k = d.clock;
    out['clock'] = k.persona === 'night owl'
      ? [k.lateNightPct !== null && k.lateNightPct >= 10 ? line(C.clock.owlHead, {pct: Math.round(k.lateNightPct)}) : line(C.clock.owlHeadLate, {pct: k.after10Pct}), line(C.clock.owl)]
      : k.persona === 'early bird' ? [line(C.clock.birdHead, {pct: k.beforeNinePct}), line(C.clock.bird)]
        : [line(C.clock.dayHead, {hour: hour12(k.peakHour ?? 14)}), line(C.clock.day)];
  }

  if (d.models) {
    const pct = d.models.bars[0]?.pct ?? 0;
    out['models'] = [line(C.models.head, {model: d.models.answer.toLowerCase()}), line(pct >= 60 ? C.models.loyal : pct >= 35 ? C.models.mostly : C.models.roams, {pct})];
  }

  if (d.manners) {
    const {fbombs: f, thanks: t} = d.manners;
    const v = f === 0 && t === 0 ? C.manners.business : f === 0 ? C.manners.angel : t === 0 ? C.manners.rude : f === t ? C.manners.even : f > t ? C.manners.salty : C.manners.sweet;
    const r = f > 0 && t > 0 ? r1(Math.max(f, t) / Math.min(f, t)) : '0';
    out['manners'] = v.map(x => line(x, {r, f: int(f), t: int(t)}));
  }

  if (d.talk?.petName && d.talk.petCount > 0) {
    const T = d.talk, kind = T.petKind ?? 'pet', N = C.nickname;
    out['nickname'] = [line(kind === 'name' ? N.name : kind === 'insult' ? N.insult : N.pet, {term: T.petName!, n: int(T.petCount), times: T.petCount === 1 ? 'time' : 'times'}),
      line(kind === 'name' ? N.nameQuip : kind === 'insult' ? N.insultQuip : N.petQuip)];
  }
  if (d.talk && (d.talk.phrase || d.talk.nudge)) {
    const T = d.talk;
    out['talk'] = T.phrase
      ? [line(C.talk.head, {phrase: T.phrase, n: int(T.phraseCount)}), line('{p}.', {p: T.phrase.replace(/[.!?…]+$/, '')})]
      : [line(C.talk.nudgeHead, {phrase: T.nudge!, n: int(T.nudgeCount)}), line(C.talk.nudge)];
  }

  if (d.lengths) {
    const L = d.lengths, up = L.last >= L.first, m0 = monthShort(L.months[0]!.month).toLowerCase(), m1 = monthShort(L.months.at(-1)!.month).toLowerCase();
    const vars = {r: r1(up ? Math.max(L.ratio, 1) : L.first / Math.max(1, L.last)), a: int(L.first), b: int(L.last), m0, m1};
    out['length'] = [line(up ? C.length.longer : C.length.shorter, vars), line(!up ? C.length.shrank : L.last >= 100 ? C.length.essays : C.length.grew, vars)];
  }

  if (d.priciest) out['priciest'] = [line(C.priciest.pre), line(d.priciest.timesMedian >= 50 ? C.priciest.worth : C.priciest.splurge, {x: int(d.priciest.timesMedian)})];

  if (d.projects) {
    const n = d.projects.total;
    out['projects'] = [line(C.projects.head, {n: int(n)}), line(n >= 40 ? C.projects.many : n >= 8 ? C.projects.some : C.projects.few, {next: nextYear})];
  }

  if (d.managing) {
    const M = d.managing;
    out['team'] = [line(C.team.head, {n: int(M.total)}), line(C.team.quip)];
    if (M.peakMonth && M.peak > 0) {
      const month = monthLong(M.peakMonth).toLowerCase() + (d.year === null ? ' ' + M.peakMonth.slice(0, 4) : '');
      out['team'].push(line(C.team.peak, {n: int(M.peak), month}));
    }
  }

  if (d.last) out['last'] = [line(d.last.fallback ? C.last.fallback : d.last.soFar ? C.last.soFar : C.last.head)];
  out['personality'] = [line(C.personality.drumroll)];
  return out;
}
