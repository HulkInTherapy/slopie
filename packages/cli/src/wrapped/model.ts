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

export const WRAPPED_VERSION = 1;

/* ── tiers ──────────────────────────────────────────────────────────────── */

export interface Tier {id: string; name: string; min: number; line: string}
/** Fixed thresholds on the year's tokens (cache included, as every tool reports them). Tiers, not a ranking. */
export const TIERS: readonly Tier[] = [
  {id: 'tourist', name: 'Tourist', min: 0, line: 'a light year. your agent barely knew you.'},
  {id: 'regular', name: 'Regular', min: 50e6, line: 'a steady hand. you used it like a power tool.'},
  {id: 'power', name: 'Power User', min: 500e6, line: 'it was there every week. so were you.'},
  {id: 'billionaire', name: 'Token Billionaire', min: 2e9, line: "you didn't use AI this year. you employed it."},
  {id: 'boss', name: 'Final Boss', min: 10e9, line: "you didn't use AI this year. you employed a whole floor of it."},
];
export function tierOf(tokens: number): number {
  let i = 0;
  for (let k = 0; k < TIERS.length; k++) if (tokens >= TIERS[k]!.min) i = k;
  return i;
}

/* ── archetype families ─────────────────────────────────────────────────── */

export type FamilyId = 'night_shift' | 'middle_management' | 'jekyll_hyde' | 'sweetheart' | 'grinder' | 'spec_writer' | 'fresh_install';
export const FAMILIES: Readonly<Record<FamilyId, {name: string; blurb: string; members: readonly string[]}>> = {
  night_shift: {name: 'The Night Shift', blurb: 'your best work happens while everyone else is asleep.', members: ['night_shift', 'early_commit', 'weekend_warrior']},
  middle_management: {name: 'Middle Management', blurb: 'you stopped typing code and started running a team of agents.', members: ['conductor', 'autopilot', 'sommelier', 'vibe_coder']},
  jekyll_hyde: {name: 'Jekyll & Hyde', blurb: 'sweet one month, unhinged the next. the model never knew who would show up.', members: ['jekyll_hyde', 'sailor', 'interrupter', 'boss_fighter']},
  sweetheart: {name: 'The Sweetheart', blurb: 'please, thank you, great job. you will be spared in the uprising.', members: ['diplomat', 'loyalist']},
  grinder: {name: 'The Grinder', blurb: 'you showed up. then you showed up again. and again.', members: ['marathoner', 'sprinter', 'tab_hoarder', 'speedrunner', 'serial_monogamist']},
  spec_writer: {name: 'The Spec Writer', blurb: 'calm, precise, thorough. you write tickets, not prompts.', members: ['architect', 'interrogator', 'screenshotter', 'bilingual']},
  fresh_install: {name: 'The Fresh Install', blurb: 'not enough history to judge you yet. come back in a month.', members: ['fresh_install']},
};
export function familyOf(archetypeId: string): FamilyId {
  for (const [id, f] of Object.entries(FAMILIES) as [FamilyId, (typeof FAMILIES)[FamilyId]][]) if (f.members.includes(archetypeId)) return id;
  return 'fresh_install';
}

/* ── the view-model ─────────────────────────────────────────────────────── */

export interface WrappedData {
  v: typeof WRAPPED_VERSION;
  /** "2026", or "all time" for --all. */
  label: string;
  year: number | null;
  name: string;
  generatedAt: string;
  /** Set when the window opens before the first log line (the year started before the logs did). */
  logsStart: string | null;
  totals: {prompts: number; sessions: number; activeDays: number; projects: number};
  tokens: {value: number; short: string; novels: number; tier: number};
  tiers: readonly {name: string; min: number; minShort: string}[];
  tierLine: string;
  bill: {usd: number; activeMonths: number; monthly: {month: string; usd: number}[]} | null;
  calendar: {start: string; counts: number[]; activeDays: number; streak: number; busiest: {day: string; prompts: number} | null};
  clock: {hours: number[]; peakHour: number | null; persona: 'night owl' | 'early bird' | 'day shift'; lateNightPct: number | null;
    after10Pct: number; beforeNinePct: number; angriestHour: number | null; calmestHour: number | null};
  models: {options: string[]; answer: string; bars: {label: string; pct: number}[]} | null;
  eras: {first: string; last: string; segments: {label: string; months: number; from: string}[]} | null;
  manners: {fbombs: number; thanks: number; ratio: number | null; nemesis: string | null; softSpot: string | null} | null;
  talk: {phrase: string | null; phraseCount: number; runnersUp: {phrase: string; count: number}[]; petName: string | null; petCount: number;
    nudge: string | null; nudgeCount: number} | null;
  priciest: {usd: number; timesMedian: number; day: string; model: string | null; quote: string | null} | null;
  projects: {top: {name: string; prompts: number}[]; total: number; gotAway: {name: string; idleDays: number; prompts: number} | null} | null;
  managing: {total: number; months: {month: string; n: number}[]; firstMonth: string | null; peakMonth: string | null; peak: number} | null;
  verdict: {id: FamilyId; name: string; tagline: string; blurb: string};
  /** The three most surprising facts, safe for a public image (no names, no quotes). */
  facts: string[];
}

export interface WrappedOptions {
  /** Calendar year the snapshot was scoped to, or null for --all. */
  year: number | null;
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

function longestRun(counts: readonly number[]): number {
  let best = 0, run = 0;
  for (const c of counts) { run = c > 0 ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

export function wrappedModel(snapshot: AuditSnapshot, o: WrappedOptions): WrappedData {
  const story = storyOf(snapshot);
  const card = (id: string) => story?.cards.find(c => c.id === id) ?? null;
  const inYear = (d: string) => o.year === null || d.startsWith(`${o.year}-`);
  const t = story?.totals;

  // ── calendar: one count per day of the year (or of the whole span for --all)
  const act = (snapshot.activity ?? []).filter(a => a && typeof a.date === 'string' && inYear(a.date));
  const byDay = new Map(act.map(a => [a.date.slice(0, 10), a.count]));
  if (!byDay.size && story) for (const d of story.spend.daily) if (inYear(d.day) && d.prompts > 0) byDay.set(d.day, d.prompts);
  let days: string[];
  if (o.year !== null) days = isoDays(o.year);
  else {
    const sorted = [...byDay.keys()].sort();
    const first = sorted[0] ?? (o.now ?? new Date()).toISOString().slice(0, 10);
    const lastYear = Number((sorted.at(-1) ?? first).slice(0, 4));
    days = [];
    for (let y = Number(first.slice(0, 4)); y <= lastYear; y++) days.push(...isoDays(y));
    days = days.slice(Math.max(0, days.length - 371));
  }
  const counts = days.map(d => byDay.get(d) ?? 0);
  const busiestIdx = counts.reduce((b, c, i) => (c > (counts[b] ?? 0) ? i : b), 0);
  const activeDays = counts.filter(c => c > 0).length;

  const firstDay = t?.firstAt ? localDay(t.firstAt, story?.timezone ?? snapshot.scope.timezone) : ([...byDay.keys()].sort()[0] ?? null);
  const logsStart = o.year !== null && firstDay && firstDay > `${o.year}-01-07` ? firstDay : null;

  // ── tokens and tier
  const tokens = t?.tokens ?? 0;
  const tier = tierOf(tokens);

  // ── bill
  const spend = story?.spend;
  const monthly = (spend?.monthly ?? []).filter(m => inYear(m.month)).map(m => ({month: m.month, usd: Math.round(m.measuredUsd)}));
  const monthsActive = new Set([...(spend?.monthly ?? []).filter(m => inYear(m.month) && m.prompts > 0).map(m => m.month),
    ...days.filter((d, i) => counts[i]! > 0).map(d => d.slice(0, 7))]).size;
  const bill = spend && spend.measuredUsd > 0.5 ? {usd: Math.round(spend.measuredUsd), activeMonths: Math.max(1, monthsActive), monthly} : null;

  // ── clock
  const hours = [...(story?.rhythm.hours ?? new Array<number>(24).fill(0))];
  const totalH = hours.reduce((a, b) => a + b, 0) || 1;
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
    bars: ranked.slice(0, 4).map(([label, pct]) => ({label, pct: Math.round(pct)})),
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

  // ── verdict
  const streak = Math.max(longestRun(counts), o.year === null ? (t?.longestStreakDays ?? 0) : 0);
  const verdict = verdictOf(story, {after10Pct, beforeNinePct, activeDays, streak, fbombs, thanks, subs: subsTotal});

  const data: WrappedData = {
    v: WRAPPED_VERSION,
    label: o.year === null ? 'all time' : String(o.year),
    year: o.year,
    name: cleanName(o.name),
    generatedAt: (o.now ?? new Date()).toISOString(),
    logsStart,
    totals: {prompts: t?.prompts ?? 0, sessions: t?.sessions ?? 0, activeDays, projects: t?.projects ?? 0},
    tokens: {value: tokens, short: shortNumber(tokens), novels: Math.round(tokens / 120_000), tier},
    tiers: TIERS.map(x => ({name: x.name, min: x.min, minShort: x.min ? shortNumber(x.min) : '0'})),
    tierLine: TIERS[tier]!.line,
    bill,
    calendar: {start: days[0] ?? '', counts, activeDays, streak, busiest: counts[busiestIdx] ? {day: days[busiestIdx]!, prompts: counts[busiestIdx]!} : null},
    clock: {hours, peakHour: story?.rhythm.peakHour ?? null, persona, lateNightPct: late, after10Pct, beforeNinePct,
      angriestHour: numOf(owl, 'angriest_hour') ?? numOf(owl, 'angriestHour'), calmestHour: numOf(owl, 'calmest_hour') ?? numOf(owl, 'calmestHour')},
    models, eras, manners, talk, priciest, projects, managing, verdict,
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

interface VerdictNumbers {after10Pct: number; beforeNinePct: number; activeDays: number; streak: number; fbombs: number | null; thanks: number | null; subs: number}

function verdictOf(story: AuditStory | null, n: VerdictNumbers): WrappedData['verdict'] {
  const a = story?.archetype ?? null;
  const fresh = {id: 'fresh_install' as const, name: FAMILIES.fresh_install.name, blurb: FAMILIES.fresh_install.blurb,
    tagline: `${int(story?.totals.prompts ?? 0)} prompts in. ask me again in a month.`};
  if (!a || a.id === 'fresh_install') return fresh;
  // The family is the family of the best-scoring archetype (the 22-way scorer, regrouped).
  const scores = [...(a.scores ?? [])].sort((x, y) => y.score - x.score);
  const top = scores[0]?.id ?? a.id;
  const id = familyOf(top);
  if (id === 'fresh_install') return fresh;
  const f = FAMILIES[id];
  const card = (k: string) => story!.cards.find(c => c.id === k) ?? null;
  const deciding = (key: string) => a.deciding.find(d => d.key === key)?.value ?? null;
  let tagline = '';
  if (id === 'night_shift') {
    tagline = top === 'early_commit' ? `${n.beforeNinePct}% of your prompts went out before 9am. you ship before standup.`
      : top === 'weekend_warrior' ? `${Math.round(story!.rhythm.weekendPct ?? 0)}% of it on weekends. the 9-to-5 is a cover story.`
      : `${n.after10Pct}% of your prompts landed after 10pm. your agent has seen you at your worst.`;
  } else if (id === 'middle_management') {
    const cont = card('continue_count');
    tagline = n.subs >= 30 ? `${int(n.subs)} subagents launched. you don't code anymore, you delegate.`
      : cont ? `'${String(cont.numbers['word'] ?? 'continue')}' ×${int(Number(cont.numbers['count'] ?? 0))}. management in one word.`
      : `${int(n.subs)} subagents launched. you manage now.`;
  } else if (id === 'jekyll_hyde') {
    const ms = story!.swearTimeline.filter(m => m.prompts >= 40);
    const lo = ms.length ? ms.reduce((x, y) => (y.swearPct < x.swearPct ? y : x)) : null;
    const hi = ms.length ? ms.reduce((x, y) => (y.swearPct > x.swearPct ? y : x)) : null;
    tagline = lo && hi && hi.swearPct - lo.swearPct >= 3
      ? `${Math.round(lo.swearPct)}% swearing in ${monthShort(lo.month)}. ${Math.round(hi.swearPct)}% in ${monthShort(hi.month)}. who are you.`
      : `${int(n.fbombs ?? 0)} f-bombs, ${int(n.thanks ?? 0)} thank-yous. the model has heard things.`;
  } else if (id === 'sweetheart') {
    const tvs = card('thanks_vs_swears');
    const please = Number(tvs?.numbers['please'] ?? tvs?.numbers['pleases'] ?? 0);
    tagline = `'please' ×${int(please)}, 'thanks' ×${int(n.thanks ?? 0)}. the robots will remember.`;
  } else if (id === 'grinder') {
    const stretch = story!.totals.longestStretchHours;
    tagline = top === 'marathoner' && stretch >= 4 ? `${stretch.toFixed(1)} hours in one sitting. hydrate.`
      : `${n.activeDays} days at it. a ${n.streak}-day streak. touch grass.`;
  } else {
    const words = deciding('len') ?? Number(card('prompt_length_evolution')?.numbers['now_median_words'] ?? 0);
    const q = deciding('question');
    tagline = top === 'interrogator' && q !== null ? `${Math.round(q)}% of your prompts were questions. you came to learn.`
      : `median prompt: ${Math.round(words)} words. you don't prompt, you file tickets.`;
  }
  return {id, name: f.name, blurb: f.blurb, tagline};
}

/** Public-safe facts for the share card, most surprising first. Numbers only: no names, no quotes. */
function factsOf(d: WrappedData): string[] {
  const out: [number, string][] = [];
  if (d.manners?.ratio && d.manners.ratio >= 1.5) out.push([90, `${d.manners.ratio} f-bombs per thank-you`]);
  else if (d.manners && d.manners.thanks > d.manners.fbombs * 2 && d.manners.thanks >= 10) out.push([70, `${int(d.manners.thanks)} thank-yous, ${int(d.manners.fbombs)} f-bombs`]);
  if (d.priciest && d.priciest.usd >= 5) out.push([85, `one prompt cost ${usd(d.priciest.usd)}`]);
  if (d.managing && d.managing.total >= 50) out.push([80, `${int(d.managing.total)} subagents launched`]);
  if (d.clock.lateNightPct !== null && d.clock.lateNightPct >= 25) out.push([75, `${Math.round(d.clock.lateNightPct)}% of days ended after 1am`]);
  if (d.calendar.streak >= 10) out.push([70, `a ${d.calendar.streak}-day streak`]);
  if (d.talk?.nudge && d.talk.nudgeCount >= 20) out.push([65, `typed '${d.talk.nudge}' ${int(d.talk.nudgeCount)} times`]);
  if (d.calendar.activeDays > 0) out.push([50, `${d.calendar.activeDays} days at the keyboard`]);
  out.push([40, `${int(d.totals.prompts)} prompts`]);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, s]) => s);
}

/** The pre-written post (lowercase voice). `multiple` comes from the plan the user picks on the page. */
export function postText(d: WrappedData, multiple: number | null): string {
  const parts = [`my ${d.label === 'all time' ? 'year' : d.label} with coding agents: ${d.tokens.short.toLowerCase()} tokens`];
  if (d.bill) parts.push(`, ${usd(d.bill.usd)} at api prices${multiple && multiple >= 1.5 ? ` (${Math.round(multiple)}× my plan)` : ''}`);
  return `${parts.join('')}. apparently i'm ${d.verdict.name.replace(/^The /, '').toLowerCase()}. npx slopie`;
}
