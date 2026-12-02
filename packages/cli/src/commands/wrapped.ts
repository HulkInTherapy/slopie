import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {createAuditSession, paths, type AuditEvent, type AuditHarness, type AuditOverviewOptions, type AuditSession, type AuditSnapshot} from '@potsherd/core';
import {print, printJson, UserError} from '../output.js';
import type {AuditOptions} from './audit.js';
import {spawnBackgroundSync} from './memory.js';
import {wrappedModel, type WrappedData} from '../wrapped/model.js';
import {renderWrappedPage} from '../wrapped/page.js';
import {yearWindow} from '../wrapped/window.js';
import {hasDisplay, openFile} from '../wrapped/open.js';

export interface WrappedCommandOptions extends AuditOptions {
  year?: string;
  all?: boolean;
  /** The 1.9 terminal story instead of the browser page (also the fallback with no display). */
  terminal?: boolean;
  /** false with --no-open. */
  open?: boolean;
}

const HARNESSES = ['claude', 'codex', 'pi', 'opencode', 'cursor', 'gemini', 'copilot', 'antigravity'];

/** First name from `git config user.name`, read once, never stored anywhere but the page itself. */
export function gitName(): string | null {
  try {
    return execFileSync('git', ['config', '--get', 'user.name'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000}).trim() || null;
  } catch {
    return null;
  }
}

/** ~/.slopie/wrapped/<year>/index.html, directory 0700, file 0600. */
export function writeWrappedPage(data: WrappedData, slopieDir?: string): string {
  const dir = path.join(paths.slopieDir(slopieDir), 'wrapped', data.year === null ? 'all' : String(data.year));
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  try { fs.chmodSync(dir, 0o700); } catch { /* not ours to change */ }
  const file = path.join(dir, 'index.html');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, renderWrappedPage(data), {mode: 0o600});
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
  return file;
}

/** The view-model as `--json` prints it: no quote, and project names only with --private. */
export function publicWrapped(d: WrappedData, priv = false): WrappedData {
  return {...d, priciest: d.priciest ? {...d.priciest, quote: null} : null,
    projects: d.projects && !priv ? {...d.projects, top: d.projects.top.map((p, i) => ({...p, name: `Project ${String.fromCharCode(65 + i)}`})), gotAway: d.projects.gotAway ? {...d.projects.gotAway, name: 'a project'} : null} : d.projects};
}

const home = (file: string) => { const h = process.env['HOME']; return h && file.startsWith(h + path.sep) ? '~' + file.slice(h.length) : file; };

/**
 * `slopie` / `slopie wrapped` / interactive `slopie audit`: scan the year, play the terminal trailer,
 * write the page and open it. With no display (or --terminal) the 1.9 terminal story runs instead.
 */
export async function runWrapped(o: WrappedCommandOptions): Promise<number> {
  const harnesses = o.harness ? [...new Set(o.harness.split(',').map(h => h.trim()))] : undefined;
  if (harnesses?.some(h => !HARNESSES.includes(h))) throw new UserError(`Choose sources from ${HARNESSES.join(',')}.`);
  const zone = o.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  let win;
  try { win = yearWindow({year: o.year, all: o.all, zone}); } catch (err) { throw new UserError(`${(err as Error).message}. Use --year 2026, or --all.`); }
  const since = o.since ?? win.since, until = o.until ?? win.until;
  const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  spawnBackgroundSync(o);
  const name = gitName();
  const toData = (s: AuditSnapshot) => wrappedModel(s, {year: win.year, name});

  if (tty && !o.json && (o.terminal || !hasDisplay())) {
    // The terminal story, scoped to the same year; the page is still written for later.
    const {runAuditOverview} = await import('./audit-overview.js');
    let file: string | null = null;
    const code = await runAuditOverview({...o, since, until, onSnapshot: s => { if (s.status !== 'error') file = writeWrappedPage(toData(s)); }});
    if (file) print(`\n  your ${win.year ?? 'all-time'} Wrapped page: ${home(file)}\n  open it on a machine with a browser.\n`);
    return code;
  }

  if (o.online) process.env['SLOPIE_ONLINE'] = '1';
  const options: AuditOverviewOptions = {
    launch: true, claudeDir: o.claudeDir, codexDir: o.codexDir, piDir: o.piDir, opencodeDir: o.opencodeDir, potsherdDir: o.potsherdDir,
    harnesses: harnesses as AuditHarness[] | undefined, project: o.project, since, until, timezone: zone,
    ...(process.env['SLOPIE_AUDIT_CACHE_DIR'] ? {derivedCacheDir: process.env['SLOPIE_AUDIT_CACHE_DIR']} : {}),
  };

  if (!tty || o.json) {
    const {localScanPool} = await import('../audit-background.js');
    const session = createAuditSession({...options, nativeScanExecutor: localScanPool(),
      onTransfer: async event => { await new Promise<void>(resolve => process.stderr.write(event.notice + '\n', () => resolve())); }});
    try {
      const snapshot = await session.run();
      if (snapshot.status === 'error' || snapshot.status === 'cancelled') { process.stderr.write('slopie: the scan did not finish.\n'); return snapshot.status === 'cancelled' ? 130 : 1; }
      const data = toData(snapshot);
      if (o.json) { printJson(publicWrapped(data, o.private)); return 0; }
      const file = writeWrappedPage(data);
      print(`your ${data.label} Wrapped: ${file}`);
      if (o.open === true) openFile(file);
      return 0;
    } finally {
      session.dispose();
    }
  }

  // Interactive: the trailer plays while the scan runs in a worker, so the animation never stalls.
  const {startTrailer} = await import('../wrapped/trailer.js');
  const session: AuditSession = await sessionFor(options);
  const trailer = startTrailer({color: o.color, ascii: o.ascii, motion: o.motion, label: win.year === null ? 'all time' : String(win.year), onCancel: () => session.cancel()});
  let file: string | null = null, opened = false, data: WrappedData | null = null;
  try {
    const snapshot = await session.run((event: AuditEvent) => {
      const snap = event.type === 'snapshot' ? event.snapshot : null;
      const detail = event.type === 'progress' ? (event.progress as {detail?: {counts?: {prompts?: number}}}).detail : (snap?.progress as {detail?: {counts?: {prompts?: number}}} | undefined)?.detail;
      const n = detail?.counts?.prompts;
      if (typeof n === 'number') trailer.setScanned(n);
    });
    if (snapshot.status === 'error' || snapshot.status === 'cancelled') {
      trailer.stop();
      if (snapshot.status === 'error') process.stderr.write('slopie: the scan did not finish. try  slopie audit --plain  for details.\n');
      return snapshot.status === 'cancelled' ? 130 : 1;
    }
    data = toData(snapshot);
    file = writeWrappedPage(data);
    // Open as the reel starts: the browser takes a moment, and the trailer's last beat points at it.
    if (o.open !== false) opened = openFile(file);
    const r = await trailer.play({label: data.label, tokens: data.tokens.value, usd: data.bill?.usd ?? null, verdict: data.verdict.name, tagline: data.verdict.tagline, path: home(file), opened});
    if (r === 'cancelled') return 130;
  } finally {
    trailer.stop();
    session.dispose();
  }
  if (data && file) {
    print('');
    print(`  your ${data.label} Wrapped ${opened ? 'is open in your browser' : 'is ready'}`);
    print(`  → ${home(file)}`);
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
