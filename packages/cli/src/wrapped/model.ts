/**
 * The Wrapped view-model: one pure function from an audit snapshot (with its story) to the data the
 * page, the share cards and the terminal trailer draw. No I/O, no clock reads (pass `now`), no DOM.
 *
 * Every string a user typed (a project name, a quote) is carried as data and only ever set with
 * `textContent` on the page; nothing here is HTML.
 */
import type {AuditSnapshot} from '../../../core/src/analytics/contracts.js';
import type {AuditStory, StoryCard} from '../../../core/src/analytics/story-contracts.js';
import {modelName} from '../audit-ui/format.js';
import {hx} from '../audit-ui/gfx/color.js';
import {zonedYearStart} from './window.js';

export const WRAPPED_VERSION = 1;

/* ── tiers ──────────────────────────────────────────────────────────────── */

export interface Tier {id: string; name: string; min: number; line: string}
/** Fixed thresholds on the year's tokens (cache included, as every tool reports them). Tiers, not a ranking. */
export const TIERS: readonly Tier[] = [
  {id: 'tourist', name: 'Tourist', min: 0, line: 'a light year. your agent barely knew you.'},
  {id: 'regular', name: 'Regular', min: 100e6, line: 'a steady hand. you used it like a power tool.'},
  {id: 'power', name: 'Power User', min: 1e9, line: 'it was there every week. so were you.'},
  {id: 'billionaire', name: 'Token Billionaire', min: 5e9, line: "you didn't use AI this year. you employed it."},
  {id: 'boss', name: 'Final Boss', min: 20e9, line: "you didn't use AI this year. you employed a whole floor of it."},
];
export function tierOf(tokens: number): number {
  let i = 0;
  for (let k = 0; k < TIERS.length; k++) if (tokens >= TIERS[k]!.min) i = k;
  return i;
}

/* ── personalities ──────────────────────────────────────────────────────── */

/** The page palette (hex literals go through hx so the bundler never turns them into id-like numbers). */
const PAL = {cobalt: hx('2747ff'), ultramarine: hx('1b2bbf'), sky: hx('7fb2ff'), coral: hx('ff5a4e'), tangerine: hx('ff9a3c'),
  butter: hx('ffd84d'), rose: hx('ff7eb6'), violet: hx('8b5cff'), mint: hx('5ed6b4')};
const css = (n: number) => '#' + n.toString(16).padStart(6, '0');

export type PersonalityId = 'boss' | 'night_owl' | 'hothead' | 'sweetheart' | 'architect';
export const PERSONALITIES: Readonly<Record<PersonalityId, {name: string; palette: [string, string]; traits: string[]; blurb: string; generic: string}>> = {
  boss: {name: 'The Boss', palette: [css(PAL.cobalt), css(PAL.butter)], traits: ['Delegator', 'Parallel thinker', 'Big picture', 'Hands off keys'],
    blurb: 'you run a team of agents.', generic: "You run a team of agents. You don't code anymore, you manage."},
  night_owl: {name: 'The Night Owl', palette: [css(PAL.ultramarine), css(PAL.violet)], traits: ['After hours', 'Deep focus', 'Past midnight', 'Unsleeping'],
    blurb: 'your best work happens after everyone is asleep.', generic: 'You work while the world sleeps. Your agent never sleeps either.'},
  hothead: {name: 'The Hothead', palette: [css(PAL.coral), css(PAL.tangerine)], traits: ['Unfiltered', 'High voltage', 'Zero patience', 'Thick-skinned agent'],
    blurb: 'you say what you mean, loudly.', generic: 'You say what you mean, loudly. Your agent has thick skin.'},
  sweetheart: {name: 'The Sweetheart', palette: [css(PAL.rose), css(PAL.sky)], traits: ['Please and thanks', 'Patient', 'Warm-hearted', 'First spared'],
    blurb: 'please, thank you, great job.', generic: "You say please to a machine. It'll remember that."},
  architect: {name: 'The Architect', palette: [css(PAL.mint), css(PAL.cobalt)], traits: ['Spec-first', 'Long-form', 'Plans ahead', 'Few retries'],
    blurb: 'calm, precise, thorough.', generic: 'You write specs, not prompts.'},
};
const ORDER: PersonalityId[] = ['boss', 'night_owl', 'hothead', 'sweetheart', 'architect'];

/* ── the view-model ─────────────────────────────────────────────────────── */

export interface WrappedData {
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
  totals: {prompts: number; sessions: number; activeDays: number; projects: number};
  tokens: {value: number; short: string; novels: number; tier: number};
  tiers: readonly {name: string; min: number; minShort: string}[];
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
  manners: {fbombs: number; thanks: number; ratio: number | null; nemesis: string | null; softSpot: string | null} | null;
  talk: {phrase: string | null; phraseCount: number; runnersUp: {phrase: string; count: number}[]; petName: string | null; petCount: number;
    nudge: string | null; nudgeCount: number} | null;
  priciest: {usd: number; timesMedian: number; day: string; model: string | null; quote: string | null} | null;
  projects: {top: {name: string; prompts: number}[]; total: number; gotAway: {name: string; idleDays: number; prompts: number} | null} | null;
  managing: {total: number; months: {month: string; n: number}[]; firstMonth: string | null; peakMonth: string | null; peak: number} | null;
  verdict: {id: PersonalityId; name: string; tagline: string; blurb: string};
  /** The page's own words from the first and the latest prompt of the window: page only, never an image. */
  first: {text: string | null; when: string; day: string} | null;
  last: {text: string | null; when: string; day: string; soFar: boolean} | null;
  lengths: {months: {month: string; words: number}[]; first: number; last: number; ratio: number} | null;
  personality: {id: PersonalityId; name: string; code: string; line: string; blurb: string; traits: string[]; palette: [string, string]};
  /** The three most surprising facts, safe for a public image: counts and fixed labels only, never anything typed. */
  facts: string[];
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
  const bill = spend && spend.measuredUsd > 0.5 ? {usd: Math.round(spend.measuredUsd), exact: Math.round(spend.measuredUsd * 100) / 100, activeMonths,
    multiple: Math.round(spend.measuredUsd / (PLAN_USD * activeMonths) * 10) / 10, monthly} : null;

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

  // ── manners
  const tvs = card('thanks_vs_swears');
  const fbombs = numOf(tvs, 'fbombs') ?? numOf(tvs, 'fwords'), thanks = numOf(tvs, 'thanks');
  const nemesis = modelLabel(story?.models.worst?.label ?? story?.models.worst?.model);
  const softSpot = modelLabel(story?.models.best?.label ?? story?.models.best?.model);
  const manners = fbombs !== null && thanks !== null && (fbombs > 0 || thanks > 0)
    ? {fbombs, thanks, ratio: thanks > 0 && fbombs > 0 ? Math.round((fbombs / thanks) * 10) / 10 : null, nemesis, softSpot} : null;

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
  const subMonths = (orch?.chart.series[0]?.points ?? []).filter(p => typeof p.x === 'string' && inYear(p.x)).map(p => ({month: String(p.x), n: p.y}));
  const subsTotal = t?.subagents ?? 0;
  const peakM = subMonths.reduce<{month: string; n: number} | null>((b, m) => (!b || m.n > b.n ? m : b), null);
  const managing = subsTotal >= 5 ? {total: subsTotal, months: subMonths, firstMonth: subMonths.find(m => m.n > 0)?.month ?? null,
    peakMonth: peakM && peakM.n > 0 ? peakM.month : null, peak: peakM?.n ?? 0} : null;

  // ── first and latest words, prompt length
  const zone = story?.timezone ?? snapshot.scope.timezone ?? 'UTC';
  const fp = h?.firstPrompt, lp = h?.latestPrompt;
  const first = fp ? {text: fp.quote ?? null, when: whenOf(fp.at, zone) ?? dayLabel(fp.day), day: fp.day} : null;
  const lastDayStr = lp?.day ?? '';
  const last = lp ? {text: lp.quote ?? null, when: whenOf(lp.at, zone) ?? dayLabel(lp.day), day: lp.day,
    soFar: year === null || lastDayStr < `${year}-12-28`} : null;
  const lenCard = card('prompt_length_evolution');
  const lenPts = (lenCard?.chart.series[0]?.points ?? []).filter(p => typeof p.x === 'string' && fin(p.y)).map(p => ({month: String(p.x), words: Math.round(p.y)}));
  const lengths = lenPts.length >= 3 ? (() => {
    const f = lenPts[0]!.words, l = lenPts.at(-1)!.words;
    return {months: lenPts, first: f, last: l, ratio: numOf(lenCard, 'ratio') ?? Math.round(Math.max(l, 1) / Math.max(f, 1) * 10) / 10};
  })() : null;

  // ── personality
  const streak = Math.max(longestRun(counts), streakAll);
  const personality = personalityOf(story, {after10Pct, late, persona, fbombs, thanks, subs: subsTotal, sessions: t?.sessions ?? 0, prompts: t?.prompts ?? 0,
    words: t?.words ?? 0, medianWords: lengths?.last ?? numOf(card('prompt_length_evolution'), 'now_median_words')});
  void streak;
  const verdict = {id: personality.id, name: personality.name, tagline: personality.line, blurb: personality.blurb};

  const data: WrappedData = {
    v: WRAPPED_VERSION,
    label: sc.label,
    year,
    range: sc.range,
    name: cleanName(o.name),
    generatedAt: (o.now ?? new Date()).toISOString(),
    logsStart,
    totals: {prompts: t?.prompts ?? 0, sessions: t?.sessions ?? 0, activeDays, projects: t?.projects ?? 0},
    tokens: {value: tokens, short: shortNumber(tokens), novels: Math.round(tokens / 120_000), tier},
    tiers: TIERS.map(x => ({name: x.name, min: x.min, minShort: x.min ? shortNumber(x.min) : '0'})),
    tierLine: TIERS[tier]!.line,
    bill,
    calendar: {start: days[0] ?? '', counts, span: year !== null ? 'year' : 'last 53 weeks', activeDays, streak, busiest},
    clock: datedPrompts === 0 ? null : {hours, peakHour: story?.rhythm.peakHour ?? null, persona, lateNightPct: late, after10Pct, beforeNinePct,
      angriestHour: numOf(owl, 'angriest_hour') ?? numOf(owl, 'angriestHour'), calmestHour: numOf(owl, 'calmest_hour') ?? numOf(owl, 'calmestHour')},
    models, eras, manners, talk, priciest, projects, managing, verdict, first, last, lengths, personality,
    facts: [],
  };
  data.facts = factsOf(data);
  return data;
}

function localDay(iso: string, tz: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  try { return new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(t); }
  catch { return iso.slice(0, 10); }
}

/** First name only, trimmed and bounded. Anything odd falls back to "you". */
export function cleanName(raw: string | null | undefined): string {
  const first = (raw ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim().split(/\s+/)[0] ?? '';
  return [...first].slice(0, 24).join('') || 'you';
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

interface PersonalityNumbers {after10Pct: number; late: number | null; persona: string; fbombs: number | null; thanks: number | null; subs: number;
  sessions: number; prompts: number; words: number; medianWords: number | null}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * One of five personalities: score each from the story's own metrics (and the 22-way archetype scorer's
 * best match for it), take the highest; ties go in list order. Four axes make the code (N/D S/P B/H L/Q).
 */
function personalityOf(story: AuditStory | null, n: PersonalityNumbers): WrappedData['personality'] {
  const arch = (...ids: string[]) => Math.max(0, ...ids.map(id => story?.archetype?.scores?.find(x => x.id === id)?.score ?? 0));
  const prompts = Math.max(1, n.prompts), sessions = Math.max(1, n.sessions);
  const fb = n.fbombs ?? 0, th = n.thanks ?? 0;
  const subsPer = n.subs / sessions;
  const avgWords = n.words / prompts;
  const words = n.medianWords ?? avgWords;
  const scores: Record<PersonalityId, number> = {
    boss: Math.max(clamp01(subsPer / 0.7) * clamp01(n.subs / 40), arch('conductor', 'autopilot') * 0.9),
    night_owl: Math.max(clamp01(Math.max(n.late ?? 0, n.after10Pct * 1.2) / 50), arch('night_shift') * 0.9),
    hothead: Math.max(clamp01((fb / prompts) / 0.04) * (fb > th ? 1 : 0.4), arch('sailor', 'jekyll_hyde', 'boss_fighter', 'interrupter') * 0.9),
    sweetheart: Math.max(clamp01((th / prompts) / 0.025) * (fb <= th ? 1 : 0.35), arch('diplomat', 'loyalist') * 0.9),
    architect: Math.max(clamp01(words / 220) * 0.9, arch('architect', 'interrogator') * 0.9),
  };
  let id: PersonalityId = 'boss';
  for (const k of ORDER) if (scores[k] > scores[id]) id = k;
  const code = [n.persona === 'night owl' ? 'N' : 'D', fb > th ? 'S' : 'P', subsPer >= 0.3 || n.subs >= 100 ? 'B' : 'H', words >= 60 ? 'L' : 'Q'].join('');
  const P = PERSONALITIES[id];
  const none = n.prompts === 0;
  let line = P.generic;
  if (!none) {
    if (id === 'boss' && n.subs >= 5) line = `${int(n.subs)} subagents. You don't code anymore, you manage.`;
    else if (id === 'night_owl') line = n.late !== null && n.late >= 5 ? `${Math.round(n.late)}% of your days ended after 1am. Your agent never sleeps either.`
      : n.after10Pct >= 5 ? `${n.after10Pct}% of your prompts landed after 10pm. Your agent never sleeps either.` : line;
    else if (id === 'hothead' && fb > 0) line = th > 0 ? `${Math.round(fb / th * 10) / 10} f-bombs per thank-you. Your agent has thick skin.`
      : `${int(fb)} f-bombs and not one thank-you. Your agent has thick skin.`;
    else if (id === 'sweetheart' && th > 0) line = `You thanked a machine ${int(th)} times. It'll remember that.`;
    else if (id === 'architect' && words >= 1) line = `Median prompt: ${int(words)} words. You write specs, not prompts.`;
  }
  return {id, name: P.name, code, line, blurb: P.blurb, traits: [...P.traits], palette: [...P.palette]};
}

/** Public-safe facts for the share card, most surprising first. Numbers only: no names, no quotes. */
function factsOf(d: WrappedData): string[] {
  const out: [number, string][] = [];
  if (d.manners?.ratio && d.manners.ratio >= 1.5) out.push([90, `${d.manners.ratio} f-bombs per thank-you`]);
  else if (d.manners && d.manners.thanks > d.manners.fbombs * 2 && d.manners.thanks >= 10) out.push([70, `${int(d.manners.thanks)} thank-yous, ${int(d.manners.fbombs)} f-bombs`]);
  if (d.priciest && d.priciest.usd >= 5) out.push([85, `one prompt cost ${usd(d.priciest.usd)}`]);
  if (d.managing && d.managing.total >= 50) out.push([80, `${int(d.managing.total)} subagents launched`]);
  if (d.clock && d.clock.lateNightPct !== null && d.clock.lateNightPct >= 25) out.push([75, `${Math.round(d.clock.lateNightPct)}% of days ended after 1am`]);
  if (d.calendar.streak >= 10) out.push([70, `a ${d.calendar.streak}-day streak`]);
  if (d.talk && d.talk.nudgeCount >= 20) out.push([65, `${int(d.talk.nudgeCount)} one-word nudges to keep going`]);
  if (d.calendar.activeDays > 0) out.push([50, `${d.calendar.activeDays} days at the keyboard`]);
  out.push([40, `${int(d.totals.prompts)} prompts`]);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, s]) => s);
}

/** The pre-written post (lowercase voice). `multiple` comes from the plan the user picks on the page. */
export function postText(d: WrappedData, multiple: number | null): string {
  const parts = [`my ${d.year === null ? 'year' : d.year} with coding agents: ${d.tokens.short.toLowerCase()} tokens`];
  if (d.bill) parts.push(`, ${usd(d.bill.usd)} at api prices${multiple && multiple >= 1.5 ? ` (≈${Math.round(multiple)}× my plan)` : ''}`);
  return `${parts.join('')}. apparently i'm ${d.verdict.name.toLowerCase()}. npx slopie`;
}
