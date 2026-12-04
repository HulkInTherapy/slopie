import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PassThrough} from 'node:stream';
import {afterEach, describe, expect, it} from 'vitest';
import {publicWrapped, scanUsable} from '../../packages/cli/src/commands/wrapped.js';
import {copyOf, postText, wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {CLIENT} from '../../packages/cli/src/wrapped/client.js';
import {plain} from '../../packages/cli/src/wrapped/copy.js';
import {openerFor, openFile} from '../../packages/cli/src/wrapped/open.js';
import {privateDir, UnsafePathError, writePrivateFile} from '../../packages/cli/src/wrapped/write.js';
import {bareArgv} from '../../packages/cli/src/bare.js';
import {RESTORE, startTrailer} from '../../packages/cli/src/wrapped/trailer.js';
import {storySnapshot} from '../audit-ui/story-fixture.js';
import type {AuditSnapshot} from '../../packages/core/src/analytics/contracts.js';

// SYNTHETIC data only. The SENTINEL strings stand in for anything a person typed.
const PHRASE = 'sentinelphrase', PET = 'sentinelpet', NUDGE = 'sentinelnudge', QUOTE = 'sentinel quote text', GITNAME = 'Sentinelname';

function typed(archetype = 'conductor'): AuditSnapshot {
  const snap = storySnapshot();
  const story = (snap.launch as {story: Record<string, any>}).story;
  story.highlights = {...story.highlights, catchphrase: {phrase: PHRASE, count: 99, runnersUp: [{phrase: PHRASE + '2', count: 40}]}, petName: {term: PET, count: 30, others: []},
    mostExpensivePrompt: {...(story.highlights.mostExpensivePrompt ?? {costUsd: 12, timesMedian: 9, day: '2026-05-01', model: null, project: null, sharePct: 1}), quote: QUOTE}};
  story.cards = story.cards.filter((c: {id: string}) => c.id !== 'continue_count').concat([{id: 'continue_count', kind: 'habit', section: 'delegation', headline: '', support: '',
    numbers: {word: NUDGE, count: 64}, chart: {type: 'tally', series: []}, confidence: 1, wow: 1, surprise: 1, score: 1, rank: 0, public: null}]);
  story.totals = {...story.totals, subagents: 3};
  story.archetype = {...story.archetype, id: archetype, scores: [{id: archetype, title: 'x', score: 0.99}]};
  return snap;
}
const leaks = (text: string) => [PHRASE, PET, NUDGE, QUOTE, GITNAME].filter(x => text.toLowerCase().includes(x.toLowerCase()));

describe('review fixes', () => {
  const roots: string[] = [];
  afterEach(() => { roots.splice(0).forEach(r => fs.rmSync(r, {recursive: true, force: true})); });

  it('1: public copy (facts, tagline, post) carries counts and fixed labels, never typed text', () => {
    for (const a of ['conductor', 'autopilot', 'diplomat', 'jekyll_hyde', 'night_shift', 'marathoner', 'architect']) {
      const d = wrappedModel(typed(a), {year: 2026, name: GITNAME});
      expect(leaks([...d.facts, d.verdict.tagline, postText(d, 12), postText(d, null)].join(' ')), a).toEqual([]);
    }
    const d = wrappedModel(typed('autopilot'), {year: 2026, name: GITNAME});
    expect(d.talk?.phrase).toBe(PHRASE); // the page itself may show it
    expect(leaks([d.personality.line, d.personality.name, ...d.personality.traits].join(' '))).toEqual([]);
  });

  it('1: the share images draw counts and fixed labels only; no typed text reaches the canvas', () => {
    const body = /\nfunction renderShare\(wide, scaleTo, keys, options\) \{([\s\S]*?)\n\}\n/.exec(CLIENT)![1]!;
    for (const typedField of ['D.talk', 'D.projects', 'D.priciest', 'D.last', '.quote', 'first.text', '.phrase', 'petName', 'nudge']) expect(body, typedField).not.toContain(typedField);
    // the one prompt-related line is the first prompt's time, never its text
    expect(body).toContain("'  ·  first prompt ' + D.first.when");
  });

  it('2: wrapped --json is an allowlist: no quotes, phrases, nudge words or git name; project aliases only', () => {
    const d = wrappedModel(typed('autopilot'), {year: 2026, name: GITNAME});
    const pub = JSON.stringify(publicWrapped(d));
    expect(leaks(pub)).toEqual([]);
    expect(Object.keys(publicWrapped(d))).not.toContain('name');
    expect(publicWrapped(d).talk).toEqual({catchphraseCount: 99, petNameCount: 30, nudgeCount: 64});
    expect(Object.keys(publicWrapped(d))).not.toContain('first');
    expect(Object.keys(publicWrapped(d))).not.toContain('last');
    expect(publicWrapped(d).personality.code).toMatch(/^[ND][SP][BH][LQ]$/);
    for (const p of d.projects!.top) expect(pub).not.toContain(`"${p.name}"`);
    expect(publicWrapped(d).projects!.top.map(p => p.name)).toEqual(['Project A', 'Project B', 'Project C', 'Project D', 'Project E']);
  });

  it('3: Windows opens without cmd.exe, the path as one argv entry', () => {
    const odd = 'C:\\Users\\a b\\x & calc.exe "q"\\index.html';
    expect(openerFor(odd, 'win32')).toEqual(['explorer.exe', [odd]]);
    expect(openerFor('/x y/index.html', 'darwin')).toEqual(['open', ['/x y/index.html']]);
    expect(openerFor('/x y/index.html', 'linux')).toEqual(['xdg-open', ['/x y/index.html']]);
  });

  it('10: a failed open reports failure (spawn error, non-zero exit, no display)', async () => {
    const env = {PATH: process.env['PATH'] ?? ''};
    expect(await openFile('/tmp/x.html', {opener: [process.execPath, ['-e', 'process.exit(3)']], env})).toBe(false);
    expect(await openFile('/tmp/x.html', {opener: ['/nonexistent/opener-binary', []], env})).toBe(false);
    expect(await openFile('/tmp/x.html', {opener: [process.execPath, ['-e', '']], env})).toBe(true);
    expect(await openFile('/tmp/x.html', {env, platform: 'linux'})).toBe(false); // no DISPLAY
    expect(await openFile('/tmp/x.html', {env: {...env, SSH_TTY: '/dev/pts/1'}, platform: 'darwin'})).toBe(false);
  });

  it('4: the page is written 0600 in a 0700 directory, atomically, never through a symlink', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-write-')); roots.push(base);
    const dir = path.join(base, 'wrapped', '2026');
    privateDir(base, dir);
    const file = writePrivateFile(dir, 'index.html', 'one');
    writePrivateFile(dir, 'index.html', 'two');
    expect(fs.readFileSync(file, 'utf8')).toBe('two');
    if (process.platform !== 'win32') {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    }
    expect(fs.readdirSync(dir)).toEqual(['index.html']); // no temp left behind
    const victim = path.join(base, 'victim.txt');
    fs.writeFileSync(victim, 'keep');
    fs.rmSync(file); fs.symlinkSync(victim, file);
    expect(() => writePrivateFile(dir, 'index.html', 'evil')).toThrow(UnsafePathError);
    expect(fs.readFileSync(victim, 'utf8')).toBe('keep');
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-elsewhere-')); roots.push(elsewhere);
    const linked = path.join(base, 'wrapped', 'all');
    fs.symlinkSync(elsewhere, linked);
    expect(() => privateDir(base, linked)).toThrow(UnsafePathError);
    expect(fs.readdirSync(elsewhere)).toEqual([]);
  });

  it('5: a bare slopie on a terminal goes through the wrapped command, flags and all', () => {
    const argv = (...a: string[]) => ['node', 'slopie', ...a];
    expect(bareArgv(argv(), true)).toEqual(argv('wrapped'));
    expect(bareArgv(argv('--codex-dir', '/data/codex', '--pi-dir', 'rel/pi', '--no-color'), true)).toEqual(argv('wrapped', '--codex-dir', '/data/codex', '--pi-dir', 'rel/pi', '--no-color'));
    expect(bareArgv(argv(), false)).toBeNull(); // the tour off a terminal
    expect(bareArgv(argv('--json'), true)).toBeNull();
    expect(bareArgv(argv('--help'), true)).toBeNull();
    expect(bareArgv(argv('search', 'x'), true)).toBeNull();
  });

  it('6: Ctrl-C anywhere in a chunk, SIGINT and SIGTERM all cancel through one restore path', async () => {
    for (const how of ['chunk', 'SIGINT', 'SIGTERM'] as const) {
      const out = Object.assign(new PassThrough(), {columns: 100, rows: 30});
      let written = '';
      out.on('data', b => { written += b.toString(); });
      const input = Object.assign(new PassThrough(), {raw: [] as boolean[], setRawMode(m: boolean) { this.raw.push(m); }});
      const proc = new EventEmitter();
      let cancelled = 0;
      const t = startTrailer({color: false, motion: true, onCancel: () => { cancelled++; }, out: out as never, input: input as never, proc: proc as never});
      const played = t.play({label: '2026', tokens: 1, usd: 1, verdict: 'The Grinder', tagline: 'x', path: 'p', opened: false});
      if (how === 'chunk') input.write('ab\x03c'); else proc.emit(how);
      expect(await played).toBe('cancelled');
      expect(cancelled).toBe(1);
      expect(t.cancelled()).toBe(true);
      expect(written.endsWith(RESTORE)).toBe(true);
      expect(input.raw).toEqual([true, false]);
      expect(proc.listenerCount('SIGINT') + proc.listenerCount('SIGTERM') + proc.listenerCount('exit')).toBe(0);
      t.stop(); // idempotent
      expect(written.split(RESTORE).length - 1).toBe(1);
    }
  });

  it('9: only a complete scan writes the page in the terminal fallback', () => {
    const s = storySnapshot();
    expect(scanUsable({...s, status: 'ready'}, true)).toBe(true);
    for (const status of ['partial', 'cancelled', 'error', 'parsing'] as const) expect(scanUsable({...s, status} as AuditSnapshot, true), status).toBe(false);
    expect(scanUsable({...s, status: 'partial'}, false)).toBe(true);
  });

  it('12: --all counts every scanned day; the drawn calendar is the last 53 weeks', () => {
    const s = storySnapshot();
    const activity = Array.from({length: 600}, (_, i) => ({date: new Date(Date.UTC(2025, 0, 1) + i * 2 * 86_400_000).toISOString().slice(0, 10), count: i === 10 ? 500 : 3}));
    const d = wrappedModel({...s, activity, scope: {...s.scope, eventFrom: null, asOf: null}}, {name: null});
    expect(d.label).toBe('all time');
    expect(d.calendar.activeDays).toBe(600);
    expect(d.calendar.counts).toHaveLength(371);
    expect(d.calendar.span).toBe('last 53 weeks');
    expect(d.calendar.busiest).toEqual({day: activity[10]!.date, prompts: 500}); // outside the drawn weeks
    expect(d.calendar.streak).toBe(1); // every other day, across the whole span
  });

  it('13: the plan multiple keeps cents and reads as an approximation over the active months', () => {
    const d = wrappedModel(storySnapshot(), {year: 2026, name: null});
    expect(d.bill!.exact).toBeCloseTo(6412.51, 2);
    expect(d.bill!.multiple).toBe(Math.round(6412.51 / (200 * d.bill!.activeMonths) * 10) / 10);
    expect(plain(copyOf(d)['bill']![1]!)).toBe(d.bill!.multiple >= 1.5 ? `that's ${d.bill!.multiple} max plans. anthropic says thanks.` : expect.any(String));
    expect(CLIENT).not.toMatch(/of 2026/);
    expect(postText(d, 31)).toContain('(≈31× my plan)');
  });

  it('14: with no dated prompts there is no clock slide (never a fake "12am")', () => {
    const s = storySnapshot();
    const story = (s.launch as {story: Record<string, any>}).story;
    story.rhythm = {...story.rhythm, hours: new Array(24).fill(0), peakHour: null};
    expect(wrappedModel(s, {year: 2026, name: null}).clock).toBeNull();
    expect(CLIENT).toContain("if (D.clock) slide('clock'");
  });
});
