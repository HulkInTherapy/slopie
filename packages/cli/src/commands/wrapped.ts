import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {AUDIT_HARNESSES, createAuditSession, paths, type AuditEvent, type AuditHarness, type AuditOverviewOptions, type AuditSession, type AuditSnapshot} from '@potsherd/core';
import {print, printJson, UserError} from '../output.js';
import type {AuditOptions} from './audit.js';
import {spawnBackgroundSync} from './memory.js';
import {cleanName, wrappedModel, type WrappedData} from '../wrapped/model.js';
import {renderWrappedPage} from '../wrapped/page.js';
import {yearWindow} from '../wrapped/window.js';
import {hasDisplay, openFile} from '../wrapped/open.js';
import {privateDir, writePrivateFile} from '../wrapped/write.js';

export interface WrappedCommandOptions extends AuditOptions {
  year?: string;
  all?: boolean;
  /** The 1.9 terminal story instead of the browser page (also the fallback with no display). */
  terminal?: boolean;
  /** Preserve the local terminal story for explicit audit --terminal and --overview. */
  auditTerminal?: boolean;
  /** false with --no-open. */
  open?: boolean;
}


/** First name from `git config user.name`, read once, never stored anywhere but the page itself. */
export function gitName(): string | null {
  try {
    return cleanName(execFileSync('git', ['config', '--get', 'user.name'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000})) || null;
  } catch {
    return null;
  }
}

/** ~/.slopie/wrapped/<year>/index.html: directory 0700, file 0600, written atomically and never through a symlink. */
export function writeWrappedPage(data: WrappedData, slopieDir?: string): string {
  const base = paths.slopieDir(slopieDir);
  fs.mkdirSync(base, {recursive: true, mode: 0o700});
  const dir = path.join(base, 'wrapped', data.year === null ? 'all' : String(data.year));
  privateDir(base, dir);
  return writePrivateFile(dir, 'index.html', renderWrappedPage(data));
}

/**
 * `wrapped --json`: built from an allowlist. Counts, labels and model names only: no quotes, no typed
 * phrases or nudge words, no name from git, and project aliases.
 */
export function publicWrapped(d: WrappedData) {
  return {
    v: d.v, label: d.label, year: d.year, range: d.range, generatedAt: d.generatedAt, logsStart: d.logsStart,
    totals: {...d.totals},
    ...(d.apps?.length ? {apps: d.apps.map(app => ({name: app.name, sessions: app.sessions, prompts: app.prompts,
      models: app.models.map(m => ({provider: m.provider, model: m.model, runs: m.runs}))}))} : {}),
    tokens: {...d.tokens}, tier: d.tiers[d.tokens.tier]?.name ?? null, tiers: d.tiers.map(t => ({...t})),
    bill: d.bill ? {usd: d.bill.usd, exact: d.bill.exact, activeMonths: d.bill.activeMonths, multiple: d.bill.multiple, monthly: d.bill.monthly.map(m => ({...m}))} : null,
    ...(d.tools ? {tools: {total: d.tools.total, distinct: d.tools.distinct, rows: d.tools.rows.map(({name, calls}) => ({name, calls}))}} : {}),
    calendar: {start: d.calendar.start, span: d.calendar.span, counts: [...d.calendar.counts], activeDays: d.calendar.activeDays, streak: d.calendar.streak, busiest: d.calendar.busiest ? {...d.calendar.busiest} : null},
    clock: d.clock ? {hours: [...d.clock.hours], peakHour: d.clock.peakHour, persona: d.clock.persona, lateNightPct: d.clock.lateNightPct, after10Pct: d.clock.after10Pct,
      beforeNinePct: d.clock.beforeNinePct, angriestHour: d.clock.angriestHour, calmestHour: d.clock.calmestHour} : null,
    models: d.models ? {answer: d.models.answer, bars: d.models.bars.map(b => ({...b}))} : null,
    eras: d.eras ? {first: d.eras.first, last: d.eras.last, segments: d.eras.segments.map(x => ({...x}))} : null,
    manners: d.manners ? {fbombs: d.manners.fbombs, thanks: d.manners.thanks, ratio: d.manners.ratio, nemesis: d.manners.nemesis, softSpot: d.manners.softSpot} : null,
    talk: d.talk ? {catchphraseCount: d.talk.phraseCount, petNameCount: d.talk.petCount, nudgeCount: d.talk.nudgeCount} : null,
    priciest: d.priciest ? {usd: d.priciest.usd, timesMedian: d.priciest.timesMedian, day: d.priciest.day, model: d.priciest.model} : null,
    projects: d.projects ? {total: d.projects.total,
      top: d.projects.top.map((p, i) => ({name: `Project ${String.fromCharCode(65 + i)}`, prompts: p.prompts})),
      gotAway: d.projects.gotAway ? {name: 'a project', idleDays: d.projects.gotAway.idleDays, prompts: d.projects.gotAway.prompts} : null} : null,
    managing: d.managing ? {total: d.managing.total, months: d.managing.months.map(m => ({...m})), firstMonth: d.managing.firstMonth, peakMonth: d.managing.peakMonth, peak: d.managing.peak} : null,
    verdict: {id: d.verdict.id, name: d.verdict.name, tagline: d.verdict.tagline, blurb: d.verdict.blurb},
    // fixed labels and the code letters; the line is built from counts only
    personality: {id: d.personality.id, name: d.personality.name, code: d.personality.code, rarity: d.personality.rarity, line: d.personality.line, traits: [...d.personality.traits]},
    lengths: d.lengths ? {months: d.lengths.months.map(m => ({...m})), first: d.lengths.first, last: d.lengths.last, ratio: d.lengths.ratio} : null,
    facts: [...d.facts],
  };
}

/** A scan the page may be written from: finished (`partial` = finished with unreadable sources), or strictly complete. */
export function scanUsable(s: AuditSnapshot, strict: boolean): boolean {
  return strict ? s.status === 'ready' : s.status === 'ready' || s.status === 'partial';
}

/** The named year's window intersected with --since/--until; null when they do not overlap. */
export function intersectWindow(win: {year: number | null; since?: string; until?: string}, since?: string, until?: string): {since?: string; until?: string} | null {
  const t = (v?: string) => (v ? Date.parse(v) : NaN);
  const pick = (a: string | undefined, b: string | undefined, later: boolean) => {
    if (!a || !Number.isFinite(t(a))) return b ?? a; // an unparsable flag goes through to the core, which rejects it
    if (!b) return a;
    return (later ? t(a) >= t(b) : t(a) <= t(b)) ? new Date(t(a)).toISOString() : b;
  };
  const s = pick(since, win.since, true), u = pick(until, win.until, false);
  if (s && u && Number.isFinite(t(s)) && Number.isFinite(t(u)) && t(s) > t(u)) return null;
  return {...(s ? {since: s} : {}), ...(u ? {until: u} : {})};
}

const SOURCES: Record<string, string> = {t3code: 'T3 Code', opencode: 'OpenCode', grok: 'Grok', cursor: 'Cursor', gemini: 'Gemini', copilot: 'Copilot', antigravity: 'Antigravity'};
/** One line when a source could not be read, so a smaller total is never a mystery. */
export function gapNotice(s: AuditSnapshot): string | null {
  const codes = s.coverage?.gapCodes ?? [];
  const names = [...new Set(Object.entries(SOURCES).filter(([id]) => codes.some(c => c.startsWith(`${id}_`) && c.endsWith('_unreadable'))).map(([, name]) => name))];
  return names.length ? `couldn't read ${names.join(' or ')} this time, so these totals run low. run slopie again to pick it up.` : null;
}

const home = (file: string) => { const h = process.env['HOME']; return h && file.startsWith(h + path.sep) ? '~' + file.slice(h.length) : file; };

/**
 * `slopie` / `slopie wrapped` / interactive `slopie audit`: scan the year, play the terminal trailer,
 * write the page and open it. With no display, --terminal or --online, the 1.9 terminal story runs
 * instead (it owns the transfer notices) and the page is written after a complete scan.
 */
export async function runWrapped(o: WrappedCommandOptions): Promise<number> {
  const harnesses = o.harness ? [...new Set(o.harness.split(',').map(h => h.trim()))] : undefined;
  if (harnesses?.some(h => !AUDIT_HARNESSES.some(x => x === h))) throw new UserError(`Choose sources from ${AUDIT_HARNESSES.join(',')}.`);
  const zone = o.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  let win;
  try { win = yearWindow({year: o.year, all: o.all, zone}); } catch (err) { throw new UserError(`${(err as Error).message}. Use --year 2026, or --all.`); }
  const range = intersectWindow(win, o.since, o.until);
  if (!range) throw new UserError(`--since/--until fall outside ${win.year}. Use --year to pick another year, or --all.`);
  const {since, until} = range;
  const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const toData = (s: AuditSnapshot) => wrappedModel(s, {name: o.json ? null : gitName()});
  const tellOpen = (file: string) => print(`  open this file: ${file}`);

  if (tty && !o.json && (o.terminal || o.online || !hasDisplay())) {
    // The terminal story, scoped to the same window; the page is written only from a complete scan,
    // so a quit or partial run keeps the previous page.
    const {runAuditOverview} = await import('./audit-overview.js');
    let file: string | null = null, label = '';
    const code = await runAuditOverview({...o, since, until, onSnapshot: s => {
      if (!scanUsable(s, true)) return;
      const data = toData(s);
      file = writeWrappedPage(data);
      label = data.label;
    }}, {redactStory: !o.auditTerminal});
    if (file) {
      const opened = o.open !== false && !o.terminal && hasDisplay() ? await openFile(file) : false;
      print(`\n  your ${label} Wrapped page ${opened ? 'is open in your browser' : 'is ready'}: ${home(file)}`);
      if (!opened) print(`  open it on a machine with a browser, or: open this file: ${file}`);
      print('');
    }
    spawnBackgroundSync(o);
    return code;
  }

  const options: AuditOverviewOptions = {
    launch: true, claudeDir: o.claudeDir, codexDir: o.codexDir, piDir: o.piDir, opencodeDir: o.opencodeDir, grokDir: o.grokDir, grokCliDir: o.grokCliDir, t3Dir: o.t3Dir, potsherdDir: o.potsherdDir,
    harnesses: harnesses as AuditHarness[] | undefined, project: o.project, since, until, timezone: zone,
    ...(process.env['SLOPIE_AUDIT_CACHE_DIR'] ? {derivedCacheDir: process.env['SLOPIE_AUDIT_CACHE_DIR']} : {}),
  };

  if (!tty || o.json) {
    const {localScanPool} = await import('../audit-background.js');
    const session = createAuditSession({...options, nativeScanExecutor: localScanPool(),
      onTransfer: async event => { await new Promise<void>(resolve => process.stderr.write(event.notice + '\n', () => resolve())); }});
    try {
      const snapshot = await session.run();
      if (!scanUsable(snapshot, false)) { process.stderr.write('slopie: the scan did not finish.\n'); return snapshot.status === 'cancelled' ? 130 : 1; }
      const data = toData(snapshot);
      if (o.json) { printJson(publicWrapped(data)); return 0; }
      const file = writeWrappedPage(data);
      const gap = gapNotice(snapshot);
      if (gap) process.stderr.write(gap + '\n');
      print(`your ${data.label} Wrapped: ${file}`);
      if (o.open === true && !(await openFile(file))) tellOpen(file);
      return 0;
    } finally {
      session.dispose();
      spawnBackgroundSync(o);
    }
  }

  // Interactive: the trailer plays while the scan runs in a worker, so the animation never stalls.
  const {startTrailer} = await import('../wrapped/trailer.js');
  const session: AuditSession = await sessionFor({...options, wrappedProgress: true});
  const trailer = startTrailer({color: o.color, ascii: o.ascii, motion: o.motion, label: win.year === null ? 'all time' : String(win.year), onCancel: () => session.cancel()});
  let file: string | null = null, opened = false, data: WrappedData | null = null, gap: string | null = null;
  try {
    const snapshot = await session.run((event: AuditEvent) => {
      if (event.type === 'progress' && event.progress.detail) trailer.setProgress(event.progress.detail);
    });
    if (trailer.cancelled() || snapshot.status === 'cancelled') return 130;
    if (!scanUsable(snapshot, false)) {
      trailer.stop();
      process.stderr.write('slopie: the scan did not finish. try  slopie audit --plain  for details.\n');
      return 1;
    }
    data = toData(snapshot);
    gap = gapNotice(snapshot);
    file = writeWrappedPage(data);
    spawnBackgroundSync(o);
    if (o.open !== false) opened = await openFile(file);
    const r = await trailer.play({label: data.label, tokens: data.tokens.value, usd: data.bill?.exact ?? null, verdict: data.verdict.name, tagline: data.verdict.tagline, path: home(file), opened, apps: data.apps});
    if (r === 'cancelled') return 130;
  } finally {
    trailer.stop();
    session.dispose();
  }
  if (data && file) {
    print('');
    print(`  your ${data.label} Wrapped ${opened ? 'is open in your browser' : 'is ready'}`);
    print(`  → ${home(file)}`);
    if (!opened && o.open !== false) tellOpen(file);
    if (gap) print(`  ${gap}`);
    print('');
  }
  return 0;
}

async function sessionFor(options: AuditOverviewOptions): Promise<AuditSession> {
  const fixture = process.env['SLOPIE_AUDIT_FIXTURE'];
  if (fixture) {
    const dev = await import('../audit-ui/fixture-session.js');
    return dev.createFixtureSession(path.resolve(fixture));
  }
  const {createBackgroundAuditSession} = await import('../audit-background.js');
  return createBackgroundAuditSession(options);
}
