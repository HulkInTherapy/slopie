/**
 * The terminal trailer shows live scan totals,
 * then plays tokens → $ at API prices → "you are…" → "your Wrapped is open in your browser".
 * Any key skips to the end. Every frame is a pure function of (state, elapsed ms, size), so the
 * frames are snapshot-tested.
 */
import type {AuditProgressDetail} from '@potsherd/core';
import {Canvas, textWidth} from '../audit-ui/gfx/canvas.js';
import {C, fade, type Rgb} from '../audit-ui/gfx/color.js';
import {easeOutCubic, easeOutQuart, seg} from '../audit-ui/gfx/motion.js';
import {CellRenderer, detectCaps} from '../audit-ui/gfx/screen.js';
import {displayHeight, drawDisplay, fitDisplay, type DisplayOptions} from '../audit-ui/theme/display.js';
import {shortNumber, usd} from './model.js';

export interface TrailerFacts {
  label: string;
  tokens: number;
  usd: number | null;
  verdict: string;
  tagline: string;
  path: string;
  /** The browser was asked to open it. */
  opened: boolean;
  apps?: import('@potsherd/core').AuditSnapshot['apps'];
}
export interface TrailerState {
  progress?: AuditProgressDetail;
  /** Set once the scan is done; the reel plays from here. */
  facts: TrailerFacts | null;
  unicode: boolean;
  /** "2026" before the facts arrive (the header). */
  label?: string;
}

/** Reel beats, in ms after the scan finishes. */
export const BEATS = {tokens: 0, bill: 2600, verdict: 5200, done: 9000, end: 11800} as const;
const SPINNER_MS = 150;
const SPINNER = ['◐', '◓', '◑', '◒'];
const ASCII_SPINNER = ['-', '\\', '|', '/'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SOURCE_NAMES = {claude: 'claude code', codex: 'codex', pi: 'pi', opencode: 'opencode',
  cursor: 'cursor', gemini: 'gemini', copilot: 'copilot', antigravity: 'antigravity', grok: 'Grok Build', 'grok-cli': 'Grok CLI', t3code: 'T3 Code'};
const number = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});

const alphaOf = (t: number, start: number, end: number) => Math.min(seg(t, start, 320), 1 - seg(t, end - 260, 260));

function centre(c: Canvas, y: number, text: string, color: Rgb, bold = false): void {
  const w = textWidth(text);
  c.text(Math.max(0, Math.floor((c.w - w) / 2)), y, text, {fg: color, bold}, c.w);
}

/** A big centred value with a small label above it; falls back to bold text when nothing fits. */
function bigBlock(c: Canvas, label: string, value: string, color: Rgb, alpha: number, sub?: string): void {
  const maxW = c.w - 8;
  const base: DisplayOptions = {face: 'solid', tall: true, scale: c.h >= 26 && c.w >= 90 ? 2 : 1, currency: fade(C.text3, alpha)};
  const o = fitDisplay(value, maxW, base) ?? fitDisplay(value, maxW, {face: 'heavy', tall: false});
  const h = o ? displayHeight(o) : 1;
  const block = 2 + h + (sub ? 2 : 0);
  const top = Math.max(1, Math.floor((c.h - block) / 2));
  centre(c, top, label, fade(C.text3, alpha));
  if (o) {
    const w = displayWidthOf(value, o);
    drawDisplay(c, Math.floor((c.w - w) / 2), top + 2, value, fade(color, alpha), C.bg, o);
  } else centre(c, top + 2, value, fade(color, alpha), true);
  if (sub) centre(c, top + 2 + h + 1, sub, fade(C.text2, alpha));
}

function displayWidthOf(text: string, o: DisplayOptions): number {
  // Draw off-screen once to measure (drawDisplay returns the width).
  const scratch = new Canvas(400, 20, C.bg);
  return drawDisplay(scratch, 0, 0, text, 0, C.bg, o);
}

function scanBlock(c: Canvas, state: TrailerState, frame: number): void {
  const {progress, unicode} = state;
  const harnesses = progress?.harnesses.filter(h => h.discovered && (!h.absent || h.prompts > 0)) ?? [];
  const {tokens, usd: dollars, month, monthsRead} = progress?.wrapped ?? {tokens: 0, usd: null, month: null, monthsRead: 0};
  const combining = progress?.stage === 'aggregating' || progress?.stage === 'detecting' || progress?.stage === 'ready';
  const rows = [...harnesses.filter(h => h.harness === 't3code'), ...harnesses.filter(h => h.harness !== 't3code')].slice(0, Math.max(0, c.h - 11));
  const top = Math.max(3, Math.floor((c.h - (6 + rows.length)) / 2));
  const spinner = (unicode ? SPINNER : ASCII_SPINNER)[frame % 4];
  const heading = progress?.stage === 'detecting' ? 'Finding patterns' : combining ? 'Putting it together'
    : progress?.stage === 'reading' ? 'Reading history' : 'Finding your agents';
  centre(c, top, `${spinner}  ${heading}`, C.accentHi, true);

  rows.forEach((h, i) => {
    const done = combining || (h.files > 0 && h.filesDone >= h.files);
    const x = Math.max(0, Math.floor((c.w - 30) / 2));
    c.text(x, top + 2 + i, SOURCE_NAMES[h.harness], {fg: C.text3});
    c.text(x + 12, top + 2 + i, `${number.format(h.prompts).padStart(8)} prompts`, {fg: C.text});
    if (done) c.text(x + 29, top + 2 + i, unicode ? '✓' : '+', {fg: C.accentHi});
  });

  const line = top + 3 + rows.length;
  const cost = dollars === null ? (unicode ? '$ —' : '$ --') : `~${money.format(dollars)}`;
  centre(c, line, `~${number.format(tokens)} tokens   ${unicode ? '·' : '|'}   ${cost}`, C.text, true);
  const y = line + 2;
  const barWidth = 23;
  const x = Math.max(0, Math.floor((c.w - barWidth) / 2));
  const label = month === null ? null : MONTHS[month];
  c.text(Math.max(0, x - 5), y, 'Jan', {fg: C.text3});
  c.text(x + barWidth + 2, y, 'Dec', {fg: C.text3});
  for (let i = 0; i < 12; i++) {
    const read = Boolean(monthsRead & (1 << i));
    const active = i === month;
    const cell = unicode ? (active ? '━' : read ? '─' : '·') : (active ? '=' : read ? '-' : '.');
    c.text(x + i * 2, y, cell, {fg: active ? C.accentHi : read ? C.text : C.text3});
  }
  if (label) centre(c, y + 1, label, C.accentHi);
}

export function trailerFrame(state: TrailerState, t: number, w: number, h: number, scanT = t): Canvas {
  const c = new Canvas(w, h, C.bg);
  c.fill(0, 0, w, h, ' ', {bg: C.bg});
  const mx = w >= 80 ? 4 : 2;
  c.text(mx, 1, 'slopie', {fg: C.text, bold: true});
  c.text(mx + 7, 1, `${state.facts?.label ?? state.label ?? ''} wrapped`.trim(), {fg: C.text3});
  const hint = 'any key to skip';
  c.text(w - mx - hint.length, h - 2, hint, {fg: state.facts ? C.faint : C.text3});
  c.text(mx, h - 2, state.unicode ? '●' : '*', {fg: state.facts ? C.accent : C.accentHi});
  c.text(mx + 2, h - 2, 'all local', {fg: C.text3});

  const f = state.facts;
  if (!f) {
    scanBlock(c, state, Math.floor(scanT / SPINNER_MS));
    return c;
  }
  const live = state.progress?.wrapped;
  const countTo = (from: number, to: number, progress: number) => progress >= 1 ? to : from + (to - from) * progress;
  if (t < BEATS.bill) {
    const k = seg(t, 200, 1500, easeOutQuart);
    const tokens = countTo(live?.tokens ?? 0, f.tokens, k);
    bigBlock(c, 'tokens', shortNumber(tokens), C.accentHi, alphaOf(t, 0, BEATS.bill),
      `${Math.round(tokens).toLocaleString('en-US')} of them, cache included`);
  } else if (t < BEATS.verdict && f.usd !== null) {
    const k = seg(t, BEATS.bill + 200, 1500, easeOutQuart);
    bigBlock(c, 'at api prices', usd(countTo(live?.usd ?? 0, f.usd, k)), C.text, alphaOf(t, BEATS.bill, BEATS.verdict), 'what your agents would have cost, list price');
  } else if (t < BEATS.done) {
    const t0 = f.usd === null ? BEATS.bill : BEATS.verdict;
    const a1 = alphaOf(t, t0, BEATS.done), a2 = Math.min(seg(t, t0 + 900, 500, easeOutCubic), a1);
    const name = f.verdict.replace(/^The\s+/i, '').toUpperCase();
    const maxW = w - 8;
    const o = fitDisplay(name, maxW, {face: 'solid', tall: false, scale: 1}) ?? fitDisplay(name, maxW, {face: 'heavy'});
    const hh = o ? displayHeight(o) : 1;
    const top = Math.max(1, Math.floor((h - (2 + hh + 2)) / 2));
    centre(c, top, f.verdict.startsWith('The ') ? 'you are… the' : 'you are…', fade(C.text3, a1));
    if (a2 > 0.02) {
      if (o) drawDisplay(c, Math.floor((w - displayWidthOf(name, o)) / 2), top + 2, name, fade(C.accent, a2), C.bg, o);
      else centre(c, top + 2, f.verdict, fade(C.accent, a2), true);
      centre(c, top + 2 + hh + 1, f.tagline.length <= w - 8 ? f.tagline : f.tagline.slice(0, w - 9) + '…', fade(C.text2, a2));
    }
  } else {
    const a = seg(t, BEATS.done, 400);
    const top = Math.floor(h / 2) - 2;
    centre(c, top, `your ${f.label === 'all time' ? '' : f.label + ' '}Wrapped ${f.opened ? 'is open in your browser' : 'is ready'}`, fade(C.text, a), true);
    centre(c, top + 2, '→ ' + f.path, fade(C.accentHi, a));
    const app = f.apps?.[0];
    if (app && top + 4 < h - 3) {
      centre(c, top + 4, `${app.name} · ${number.format(app.sessions)} sessions`, fade(C.text2, a));
      const groups = new Map<string, string[]>();
      for (const m of app.models) {
        const names = groups.get(m.provider) ?? [];
        names.push(m.model);
        groups.set(m.provider, names);
      }
      let y = top + 5;
      for (const [provider, models] of groups) {
        if (y >= h - 3) break;
        centre(c, y++, `${provider === 'claudeAgent' ? 'Claude' : provider} · ${models.join(', ')}`, fade(C.text3, a));
      }
    }
  }
  return c;
}

export interface TrailerRun {
  setProgress(progress: AuditProgressDetail): void;
  /** Play the reel once the scan is done. */
  play(facts: TrailerFacts): Promise<'done' | 'skipped' | 'cancelled'>;
  /** Restore the terminal (idempotent). */
  stop(): void;
  /** True once Ctrl-C, q, SIGINT or SIGTERM cancelled the run. */
  cancelled(): boolean;
}

type Out = Pick<NodeJS.WriteStream, 'write' | 'on' | 'off'> & {columns?: number; rows?: number};
type In = Pick<NodeJS.ReadStream, 'on' | 'off' | 'resume' | 'pause'> & {setRawMode?: (mode: boolean) => unknown; isTTY?: boolean};

export const RESTORE = '\x1b[0m\x1b[?25h\x1b[?1049l';

/**
 * Interactive runtime: alternate screen, 30 fps, any key skips; Ctrl-C (anywhere in an input chunk), q,
 * SIGINT and SIGTERM cancel. One cleanup path for every exit — cancel, error, signal, normal end and
 * process exit — shows the cursor, leaves the alternate screen and turns raw mode off.
 */
export function startTrailer(o: {color?: boolean; ascii?: boolean; motion?: boolean; label?: string; onCancel: () => void; out?: Out; input?: In; proc?: Pick<NodeJS.Process, 'once' | 'off'>}): TrailerRun {
  const out: Out = o.out ?? process.stdout, input: In = o.input ?? process.stdin, proc = o.proc ?? process;
  const caps = detectCaps(process.env, {color: o.color, motion: o.motion, ascii: o.ascii});
  const renderer = new CellRenderer(caps.color);
  const state: TrailerState = {facts: null, unicode: caps.unicode, ...(o.label ? {label: o.label} : {})};
  const t0 = Date.now();
  let scanChanged = true, lastScanFrame = -1;
  let renderedProgress: AuditProgressDetail | undefined;
  let reelStart = 0, skipped = false, finished: ((r: 'done' | 'skipped' | 'cancelled') => void) | null = null, stopped = false, wasCancelled = false;
  (globalThis as {__slopieSplash?: {handOff(): void}}).__slopieSplash?.handOff();
  out.write('\x1b[?1049h\x1b[?25l\x1b[H\x1b[2J');
  try { input.setRawMode?.(true); } catch { /* not a tty */ }
  input.resume();
  const cancel = () => {
    if (wasCancelled) return;
    wasCancelled = true;
    try { o.onCancel(); } catch { /* the session may already be gone */ }
    finish('cancelled');
  };
  const onKey = (buf: Buffer | string) => {
    const s = buf.toString();
    if (s.includes('\x03') || s.includes('\x04') || s === 'q' || s === 'Q') { cancel(); return; }
    skipped = true;
    if (state.facts) reelStart = Date.now() - BEATS.done;
  };
  const onSignal = () => cancel();
  input.on('data', onKey);
  proc.once('SIGINT', onSignal);
  proc.once('SIGTERM', onSignal);
  const draw = () => {
    if (stopped) return;
    try {
      const w = out.columns || 80, h = out.rows || 24;
      const now = Date.now();
      const t = state.facts ? now - reelStart : 0;
      const scanTime = caps.motion ? now - t0 : 0;
      const scanFrame = Math.floor(scanTime / SPINNER_MS);
      if (!state.facts && !scanChanged && scanFrame === lastScanFrame) return;
      scanChanged = false;
      lastScanFrame = scanFrame;
      const frame = renderer.frame(trailerFrame(state, caps.motion ? t : Math.max(t, BEATS.done), w, h, scanTime));
      if (frame) {
        out.write(frame);
        if (!state.facts) renderedProgress = state.progress;
      }
      if (state.facts && t >= BEATS.end) finish(skipped ? 'skipped' : 'done');
    } catch {
      finish('done'); // a drawing error never leaves the terminal in raw mode
    }
  };
  const timer = setInterval(draw, 33);
  const onResize = () => { renderer.invalidate(); scanChanged = true; };
  out.on('resize', onResize);
  function restore(): void {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    input.off('data', onKey);
    out.off('resize', onResize);
    proc.off('SIGINT', onSignal);
    proc.off('SIGTERM', onSignal);
    proc.off('exit', restore);
    try { input.setRawMode?.(false); } catch { /* ignore */ }
    try { input.pause(); } catch { /* ignore */ }
    try { out.write(RESTORE); } catch { /* closed */ }
  }
  function finish(r: 'done' | 'skipped' | 'cancelled'): void {
    restore();
    const f = finished; finished = null;
    f?.(r);
  }
  proc.once('exit', restore);
  draw();
  return {
    setProgress(progress) { state.progress = progress; scanChanged = true; },
    play(facts) {
      state.progress = renderedProgress;
      state.facts = facts;
      reelStart = Date.now();
      if (skipped || !caps.motion) reelStart = Date.now() - BEATS.done;
      return new Promise(resolve => { if (stopped) resolve(wasCancelled ? 'cancelled' : 'done'); else finished = resolve; });
    },
    stop() { finish(wasCancelled ? 'cancelled' : 'done'); },
    cancelled: () => wasCancelled,
  };
}
