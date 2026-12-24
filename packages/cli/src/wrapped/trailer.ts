/**
 * The terminal trailer shows live scan totals,
 * then plays tokens → $ at API prices → "you are…" → "your Wrapped is open in your browser".
 * Any key skips to the end. Every frame is a pure function of (state, elapsed ms, size), so the
 * frames are snapshot-tested.
 */
import type {AuditProgressDetail} from '@potsherd/core';
import {Canvas, textWidth} from '../audit-ui/gfx/canvas.js';
import {C, fade, mix, type Rgb} from '../audit-ui/gfx/color.js';
import {easeOutCubic, seg} from '../audit-ui/gfx/motion.js';
import {CellRenderer, detectCaps} from '../audit-ui/gfx/screen.js';
import {displayHeight, drawDisplay, fitDisplay, type DisplayOptions} from '../audit-ui/theme/display.js';
import {drawSlopie, SPRITE} from './sprite.js';
import {shortNumber, usd, wrappedBillUsd} from './model.js';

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
  /** The numbers on screen, easing toward the scan's (the runtime moves them every frame). */
  shown?: {tokens: number; usd: number | null; done: number};
  /** Draw the pixel mascot (needs half blocks and more than 16 colours). */
  mascot?: boolean;
}

/** Reel beats, in ms after the scan finishes. With the page open in the browser, only the last one plays. */
export const BEATS = {tokens: 0, bill: 1900, verdict: 3800, done: 6400, end: 8200} as const;
const SPINNER_MS = 150;
const SPINNER = ['◐', '◓', '◑', '◒'];
const ASCII_SPINNER = ['-', '\\', '|', '/'];
const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];
const SOURCE_NAMES = {claude: 'Claude Code', codex: 'Codex', pi: 'pi', opencode: 'OpenCode',
  cursor: 'Cursor', gemini: 'Gemini', copilot: 'Copilot', antigravity: 'Antigravity', grok: 'Grok Build', 'grok-cli': 'Grok CLI', t3code: 'T3 Code'};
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

type ScanTotals = Pick<TrailerFacts, 'tokens' | 'usd'>;

/** A thin bar that fills by eighths of a cell, so it glides instead of ticking. */
function bar(c: Canvas, y: number, width: number, k: number, unicode: boolean): void {
  const x = Math.floor((c.w - width) / 2), full = Math.max(0, Math.min(1, k)) * width;
  for (let i = 0; i < width; i++) {
    const part = full - i;
    if (!unicode) { c.text(x + i, y, part >= 0.5 ? '=' : '-', {fg: part >= 0.5 ? C.accentHi : C.text3}); continue; }
    c.put(x + i, y, part >= 1 ? '█' : part > 0 ? EIGHTHS[Math.floor(part * 8)] || ' ' : ' ', mix(C.accentMid, C.accentHi, i / width), C.rule);
  }
}

function scanBlock(c: Canvas, state: TrailerState, ms: number, final?: ScanTotals): void {
  const {progress, unicode, shown} = state;
  const harnesses = progress?.harnesses.filter(h => h.discovered && (!h.absent || h.prompts > 0)) ?? [];
  const live = progress?.wrapped;
  const tokens = final?.tokens ?? shown?.tokens ?? live?.tokens ?? 0;
  const exact = final !== undefined || (shown === undefined && (progress?.stage === 'detecting' || progress?.stage === 'ready'));
  const dollars = final ? final.usd : shown ? shown.usd : wrappedBillUsd(live?.usd ?? 0);
  const combining = progress?.stage === 'aggregating' || progress?.stage === 'detecting' || progress?.stage === 'ready';
  const rows = harnesses.slice(0, Math.max(0, c.h - 11));
  const art = SPRITE.h / 2;
  const mascot = Boolean(state.mascot && unicode && c.h >= art + rows.length + 13);
  const height = (mascot ? art + 1 : 0) + 6 + rows.length;
  let y = Math.max(3, Math.floor((c.h - height) / 2));
  if (mascot) { drawSlopie(c, Math.floor((c.w - SPRITE.w) / 2), y, ms, combining || final !== undefined); y += art + 1; }
  const spinner = (unicode ? SPINNER : ASCII_SPINNER)[Math.floor(ms / SPINNER_MS) % 4];
  const heading = final || progress?.stage === 'detecting' || combining ? 'putting it together' : progress?.stage === 'reading' ? 'reading your year' : 'finding your agents';
  centre(c, y, `${spinner}  ${heading}`, C.accentHi, true);
  y += 2;

  rows.forEach((h, i) => {
    const done = combining || (h.files > 0 && h.filesDone >= h.files);
    const x = Math.max(0, Math.floor((c.w - 32) / 2));
    c.text(x, y + i, SOURCE_NAMES[h.harness], {fg: C.text2});
    // a source that reports only when it finishes says so, instead of sitting at zero
    if (!h.prompts && !done) c.text(x + 14, y + i, 'reading'.padStart(16), {fg: C.text3});
    else c.text(x + 14, y + i, `${number.format(h.prompts).padStart(8)} prompts`, {fg: C.text});
    if (done) c.text(x + 31, y + i, unicode ? '✓' : '+', {fg: C.accentHi});
  });
  y += rows.length + (rows.length ? 1 : 0);

  const approx = exact ? '' : '~';
  // nothing until there is something to count, and no price until there is one (a finished scan says "no price")
  const cost = dollars === null ? (exact ? (unicode ? '$ —' : '$ --') : '') : approx + money.format(dollars);
  if (exact || tokens >= 1) centre(c, y, `${approx}${number.format(Math.round(tokens))} tokens${cost && `   ${unicode ? '·' : '|'}   ${cost}`}`, C.text, true);
  bar(c, y + 2, Math.min(36, c.w - 8), final ? 1 : shown?.done ?? doneShare(progress), unicode);
}

/** How much of the reading is done, 0..1. The last sliver waits for the totals. */
function doneShare(p?: AuditProgressDetail): number {
  if (!p || !p.counts.bytes) return 0;
  if (p.stage === 'ready') return 1;
  return Math.min(0.96, p.counts.bytesDone / p.counts.bytes);
}

export function trailerFrame(state: TrailerState, t: number, w: number, h: number, scanT = t, finalScan?: ScanTotals): Canvas {
  const c = new Canvas(w, h, C.bg);
  c.fill(0, 0, w, h, ' ', {bg: C.bg});
  const mx = w >= 80 ? 4 : 2;
  c.text(mx, 1, 'slopie', {fg: C.text, bold: true});
  c.text(mx + 7, 1, `${state.facts?.label ?? state.label ?? ''} wrapped`.trim(), {fg: C.text3});
  const hint = state.facts ? (t < BEATS.done ? 'any key to skip' : '') : 'q to quit';
  c.text(w - mx - hint.length, h - 2, hint, {fg: C.text3});
  c.text(mx, h - 2, state.unicode ? '●' : '*', {fg: state.facts ? C.accent : C.accentHi});
  c.text(mx + 2, h - 2, 'all local', {fg: C.text3});

  const f = state.facts;
  if (!f) {
    scanBlock(c, state, scanT, finalScan);
    return c;
  }
  if (t < BEATS.bill) {
    bigBlock(c, 'tokens', shortNumber(f.tokens), C.accentHi, alphaOf(t, 0, BEATS.bill),
      `${number.format(f.tokens)} of them, cache included`);
  } else if (t < BEATS.verdict && f.usd !== null) {
    bigBlock(c, 'at api prices', usd(Math.round(f.usd)), C.text, alphaOf(t, BEATS.bill, BEATS.verdict), 'what your agents would have cost, list price');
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
    const art = SPRITE.h / 2, mascot = Boolean(state.mascot && state.unicode && h >= art + 12);
    const top = Math.floor(h / 2) - 2 + (mascot ? Math.floor(art / 2) : 0);
    if (mascot) drawSlopie(c, Math.floor((w - SPRITE.w) / 2), top - art - 1, scanT, true);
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
  const state: TrailerState = {facts: null, unicode: caps.unicode, mascot: caps.motion && (caps.color === 'truecolor' || caps.color === '256'), ...(o.label ? {label: o.label} : {})};
  const t0 = Date.now();
  let scanChanged = true, lastScanFrame = -1, lastDraw = t0;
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
  /** Ease the numbers on screen toward the scan's; false once they have arrived. */
  const glide = (dt: number): boolean => {
    if (!caps.motion) return false;
    const live = state.progress?.wrapped, usdNow = live ? wrappedBillUsd(live.usd ?? 0) : 0;
    const to = {tokens: live?.tokens ?? 0, usd: usdNow ?? 0, done: doneShare(state.progress)};
    const s = state.shown ?? {tokens: 0, usd: 0, done: 0}, k = 1 - Math.exp(-dt / 160);
    const step = (from: number, target: number, near: number) => (Math.abs(target - from) <= near ? target : from + (target - from) * k);
    const next = {tokens: step(s.tokens, to.tokens, 1), usd: step(s.usd ?? 0, to.usd, 0.005), done: step(s.done, Math.max(s.done, to.done), 0.001)};
    const moved = next.tokens !== s.tokens || next.usd !== s.usd || next.done !== s.done;
    state.shown = {...next, usd: usdNow === null ? null : next.usd};
    return moved;
  };
  const draw = (finalScan?: ScanTotals) => {
    if (stopped) return;
    try {
      const w = out.columns || 80, h = out.rows || 24;
      const now = Date.now();
      const t = state.facts ? now - reelStart : 0;
      const scanTime = caps.motion ? now - t0 : 0;
      const scanFrame = Math.floor(scanTime / SPINNER_MS);
      const moving = !state.facts && !finalScan && glide(now - lastDraw);
      lastDraw = now;
      if (!state.facts && !finalScan && !scanChanged && !moving && scanFrame === lastScanFrame) return;
      scanChanged = false;
      lastScanFrame = scanFrame;
      const frame = renderer.frame(trailerFrame(state, caps.motion ? t : Math.max(t, BEATS.done), w, h, scanTime, finalScan));
      if (frame) out.write(frame);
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
      draw(facts);
      state.facts = facts;
      reelStart = Date.now();
      // The page is already in front of them: say so and get out of the way. The reel is for terminals on their own.
      if (skipped || facts.opened || !caps.motion) reelStart = Date.now() - BEATS.done;
      return new Promise(resolve => { if (stopped) resolve(wasCancelled ? 'cancelled' : 'done'); else finished = resolve; });
    },
    stop() { finish(wasCancelled ? 'cancelled' : 'done'); },
    cancelled: () => wasCancelled,
  };
}
