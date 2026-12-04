/** Read-only projections of Grok Build's ACP log and Superagent's grok-dev SQLite store. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {expandTilde} from '../paths.js';
import {openAuditSqliteSnapshot} from '../audit-sqlite.js';
import {EXCLUSION_MARKERS, hasExclusionMarker} from '../markers.js';
import {scrub} from '../records/scrub.js';
import {digest, clock} from '../analytics/source.js';
import {forEachLine} from './lines.js';
import type {Session, Turn} from './sessions.js';

type Row = Record<string, unknown>;
const row = (v: unknown): Row | null => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : null;
const string = (v: unknown): string | null => typeof v === 'string' && v.length ? v : null;
const id = (v: unknown): string | null => typeof v === 'string' && /^[a-z0-9_-]{1,128}$/i.test(v) ? v : null;
const num = (v: unknown): number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0;
const parts = (v: unknown): Row[] => Array.isArray(v) ? v.map(row).filter((p): p is Row => p !== null) : [];
const parse = (v: string): Row | null => { try { return row(JSON.parse(v)); } catch { return null; } };
const MARKER_TAIL = Math.max(...EXCLUSION_MARKERS.map(marker => marker.length)) - 1;
const asText = (v: unknown): string => typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v);
const localPath = (v: string | null): string | null => v && /^(?:\/|[a-z]:[\\/]|\\\\)/i.test(v) ? v : null;

const stat = (file: string): fs.Stats | null => {
  try { const s = fs.lstatSync(file); return s.isFile() ? s : null; } catch { return null; }
};
function regularDirectories(dir: string): string[] {
  try { return fs.readdirSync(dir, {withFileTypes: true}).filter(e => e.isDirectory()).map(e => path.join(dir, e.name)); }
  catch { return []; }
}
function smallText(file: string): string {
  const s = stat(file);
  if (!s || s.size > 1024 * 1024) return '';
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}

export function grokRoots(o: {grokDir?: string; grokCliDir?: string}, env = process.env, home = os.homedir()) {
  return {
    build: path.resolve(o.grokDir ? expandTilde(o.grokDir) : (env.GROK_HOME?.trim() ? expandTilde(env.GROK_HOME.trim()) : path.join(home, '.grok')), 'sessions'),
    cli: path.resolve(o.grokCliDir ? expandTilde(o.grokCliDir) : path.join(home, '.grok'), 'grok.db'),
  };
}

/** Cheap sync identity. WAL writes change the stamp even when SQLite reuses the file. */
export function grokCliStamp(file: string) {
  return [file, file + '-wal', file + '-journal'].map(p => {
    const s = stat(p);
    return s ? [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs] : null;
  });
}

export function grokBuildStat(file: string): {size: number; mtimeMs: number} | null {
  const update = stat(file);
  if (!update) return null;
  const dir = path.dirname(file);
  const inputs = [update, stat(path.join(dir, 'summary.json')), stat(path.join(path.dirname(dir), '.cwd'))];
  return {
    size: inputs.reduce((n, s) => n + (s?.size ?? 0), 0),
    mtimeMs: Math.max(...inputs.map(s => s ? Math.max(s.mtimeMs, s.ctimeMs) : 0)),
  };
}

export function grokBuildInputs(root: string) {
  const files: {file: string; size: number; mtimeMs: number}[] = [];
  const parents = new Map<string, string>();
  for (const workspace of regularDirectories(root)) {
    for (const dir of regularDirectories(workspace)) {
      const sid = id(path.basename(dir));
      if (!sid) continue;
      const file = path.join(dir, 'updates.jsonl');
      const info = grokBuildStat(file);
      if (info) files.push({file, ...info});
      // Current Grok keeps child transcripts in the regular sessions tree and links them
      // through the parent's subagents/<id>/meta.json.
      for (const childDir of regularDirectories(path.join(dir, 'subagents'))) {
        const m = parse(smallText(path.join(childDir, 'meta.json')));
        const child = id(m?.child_session_id);
        if (child && child !== sid && m?.parent_session_id === sid) parents.set(child, sid);
      }
    }
  }
  return {files, parents};
}

export interface GrokUsage {
  key: string;
  at: string | null;
  model: string | null;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  modelCalls?: number;
  reportedCostUsd?: number;
  inferredModel?: boolean;
  source?: string;
  inherited?: boolean;
}
export interface GrokTurn extends Turn {
  key: string;
  inherited?: boolean;
}
export interface GrokSession extends Session {
  harness: 'grok' | 'grok-cli';
  turns: GrokTurn[];
  usage: GrokUsage[];
  forksFrom?: string | null;
  billedChildren?: {id: string; from: string; through: string; billedAt: string}[];
  spawns?: string[];
  automated?: boolean;
  excluded?: boolean;
  malformed: number;
}

const asIso = (v: unknown, scale: number): string | null => {
  const ms = typeof v === 'number' ? v * scale : NaN;
  return Number.isFinite(ms) && ms > 0 && ms <= 8.64e15 ? new Date(ms).toISOString() : null;
};

function workspaceOf(dir: string): string | null {
  const root = path.dirname(dir);
  try {
    const decoded = localPath(decodeURIComponent(path.basename(root)));
    if (decoded) return decoded;
  } catch { /* optional .cwd below */ }
  return localPath(smallText(path.join(root, '.cwd')).trim());
}

function acpText(v: unknown): string {
  const c = row(v);
  if (c?.type === 'text') return string(c.text) ?? '';
  if (c?.type === 'image' || c?.type === 'image_url') return '[image]';
  return '';
}

function buildUsage(usage: Row, key: string, at: string | null, fallbackModel: string | null, fallbackInferred: boolean, inherited: boolean): GrokUsage[] {
  const models = Object.entries(row(usage.modelUsage) ?? {}).flatMap(([model, value]) => {
    const u = row(value);
    return u ? [[model, u] as const] : [];
  });
  return (models.length ? models : [[fallbackModel, usage] as const]).flatMap(([model, u], i) => {
    const fullInput = num(u.inputTokens);
    const cacheRead = Math.min(fullInput, num(u.cachedReadTokens));
    const cacheWrite = Math.min(fullInput - cacheRead, num(u.cacheCreationTokens));
    const input = fullInput - cacheRead - cacheWrite, output = num(u.outputTokens);
    if (fullInput + output === 0) return [];
    const ticks = num(u.costUsdTicks);
    return [{key: `${key}:${model ?? i}`, at, model, input, output, cacheRead, cacheWrite, reasoning: Math.min(output, num(u.reasoningTokens)),
      modelCalls: num(u.modelCalls), inherited, inferredModel: models.length === 0 && !!model && fallbackInferred,
      ...(!usage.usageIsIncomplete && !usage.costIsPartial && !u.costIsPartial && ticks ? {reportedCostUsd: ticks / 1e10} : {})}];
  });
}

export function readGrokBuild(file: string, declaredParent: string | null = null, transcript = true, maxText = 40000): GrokSession | null {
  const dir = path.dirname(file);
  const summary = parse(smallText(path.join(dir, 'summary.json')));
  const info = row(summary?.info);
  const nativeId = id(info?.id) ?? id(path.basename(dir));
  if (!nativeId) return null;
  const kind = string(summary?.session_kind);
  const child = kind?.startsWith('subagent') || !!declaredParent;
  const forksFrom = id(summary?.parent_session_id);
  const parent = (child ? declaredParent ?? forksFrom : forksFrom) ?? null;
  const forkedAt = clock(summary?.forked_at) ?? (forksFrom && !child ? clock(summary?.created_at) : null);
  const session: GrokSession = {
    harness: 'grok', id: nativeId, project: localPath(string(info?.cwd)) ?? workspaceOf(dir),
    title: string(summary?.generated_title) ?? string(summary?.session_summary), start: clock(summary?.created_at), end: clock(summary?.updated_at),
    parent, parentKind: child ? 'subagent' : parent ? 'fork' : null, forksFrom,
    sources: [file], turns: [], usage: [], billedChildren: [], spawns: [], automated: kind === 'headless', malformed: 0,
  };
  const tools = new Map<string, GrokTurn>();
  const spawned = new Map<string, {prompt: string; at: string}>();
  const finished = new Map<string, string>();
  const seen = new Set<string>();
  const occurrences = new Map<string, number>();
  let pending: {turn: GrokTurn; index: unknown} | null = null;
  let hasPromptIndex = false;
  let markerTail = '';
  let lastModel: string | null = null;
  let activity = false;
  const flush = () => {
    if (pending?.turn.text.trim()) {
      pending.turn.text = scrub(pending.turn.text);
      session.turns.push(pending.turn);
    }
    pending = null;
    markerTail = '';
  };

  forEachLine(file, (line, n) => {
    if (!line.length) return;
    const raw = parse(line.toString('utf8'));
    if (!raw) { session.malformed++; return; }
    const params = raw.method === 'session/update' || raw.method === '_x.ai/session/update' ? row(raw.params) : raw.method === undefined ? raw : null;
    const u = row(params?.update);
    if (!u || params?.sessionId !== nativeId) return;
    activity = true;
    const meta = row(params._meta);
    const eventId = string(meta?.eventId);
    if (eventId && seen.has(eventId)) return;
    if (eventId) seen.add(eventId);
    const agentAt = asIso(meta?.agentTimestampMs, 1);
    const at = agentAt ?? asIso(raw.timestamp, 1000);
    if (at && (!session.start || (!forkedAt && at < session.start))) session.start = at;
    if (at && (!session.end || at > session.end)) session.end = at;
    const inherited = !!forksFrom && ((eventId && /-\d+$/.test(eventId) && !eventId.startsWith(nativeId + '-')) || (at && forkedAt && at < forkedAt));
    const ref = `${file}:${n}`;
    const type = u.sessionUpdate;
    if (type === 'user_message_chunk' || (transcript && type === 'agent_message_chunk')) {
      const role = type === 'user_message_chunk' ? 'USER' : 'ASSISTANT';
      const index = row(u._meta)?.promptIndex;
      if (role === 'USER' && typeof index === 'number') hasPromptIndex = true;
      const effectiveRole = role === 'USER' && (child || (hasPromptIndex && typeof index !== 'number')) ? 'SYSTEM' : role;
      if (pending && (pending.turn.role !== effectiveRole || pending.index !== index)) flush();
      // Cap streaming chunks even for sessions with unbounded assistant output.
      const text = acpText(u.content);
      if (role === 'USER' && !session.excluded) {
        const body = markerTail + text;
        session.excluded = hasExclusionMarker(body);
        markerTail = body.slice(-MARKER_TAIL);
      }
      if (!pending) {
        const fingerprint = digest(JSON.stringify([type, index ?? null, text, at]));
        const count = (occurrences.get(fingerprint) ?? 0) + 1;
        occurrences.set(fingerprint, count);
        pending = {index, turn: {role: effectiveRole, ts: at, text: '', ref, key: eventId ?? `${fingerprint}:${count}`, inherited: !!inherited}};
      }
      if (pending.turn.text.length < maxText) pending.turn.text += text.slice(0, maxText - pending.turn.text.length);
      return;
    }
    flush();
    if (type === 'tool_call') {
      const toolId = string(u.toolCallId);
      if (!toolId || tools.has(toolId)) return;
      const turn: GrokTurn = {role: 'TOOL', ts: at, text: transcript ? scrub(asText(u.rawInput)) : '', tool: scrub(string(u.title) ?? string(u.kind) ?? 'tool'),
        ref, inherited: !!inherited, key: eventId ?? toolId};
      tools.set(toolId, turn);
      session.turns.push(turn);
    } else if (type === 'tool_call_update' && transcript) {
      const turn = tools.get(string(u.toolCallId) ?? '');
      if (turn) {
        const output = asText(u.rawOutput) || parts(u.content).map(c => acpText(c.content)).join('\n');
        if (output) { turn.output = scrub(output); turn.outRef = ref; }
      }
    } else if (type === 'subagent_spawned' && !inherited) {
      const childId = id(u.child_session_id), prompt = string(u.parent_prompt_id);
      if (childId) {
        session.spawns!.push(at ?? '');
        if (at && prompt) spawned.set(childId, {at, prompt});
      }
    } else if (type === 'subagent_finished' && !inherited && at) {
      const childId = id(u.child_session_id);
      if (childId) finished.set(childId, at);
    } else if (type === 'response_started') {
      lastModel = string(u.model) ?? lastModel;
    } else if (type === 'turn_completed') {
      const prompt = string(u.prompt_id);
      const usage = row(u.usage);
      if (usage) {
        const entries = buildUsage(usage, eventId ?? (prompt && at ? `${prompt}@${at}` : prompt) ?? String(n), at, lastModel ?? string(summary?.current_model_id), !lastModel, !!inherited);
        session.usage.push(...entries);
        // The parent prompt ledger already includes a completed, attributable child's usage.
        if (!usage.usageIsIncomplete && at && prompt && !inherited && entries.length > 0) {
          for (const [childId, spawn] of spawned) {
            const through = finished.get(childId);
            if (spawn.prompt === prompt && through && through <= at) {
              session.billedChildren!.push({id: childId, from: spawn.at, through, billedAt: at});
              spawned.delete(childId);
              finished.delete(childId);
            }
          }
        }
      }
      lastModel = null;
    }
  }, 16 * 1024 * 1024, () => { session.malformed++; });
  flush();
  if (!activity) return null;
  if (!session.title) session.title = session.turns.find(t => t.role === 'USER')?.text.slice(0, 200) ?? null;
  return session;
}

/** A single private SQLite snapshot serves all sessions, including the live committed WAL. */
export function readGrokCli(file: string, visit: (session: GrokSession) => void, options: {maxStoreBytes?: number; transcript?: boolean; sessionId?: string} = {}): void {
  const {db} = openAuditSqliteSnapshot(file, options.maxStoreBytes);
  try {
    const sessions = db.prepare('SELECT id, title, cwd_at_start, created_at, updated_at FROM sessions' + (options.sessionId ? ' WHERE id = ?' : '') + ' ORDER BY id');
    const messages = db.prepare('SELECT seq, role, CASE WHEN length(CAST(message_json AS BLOB)) <= 16777216 THEN message_json END AS message_json, created_at FROM messages WHERE session_id = ? ORDER BY seq');
    const usage = db.prepare('SELECT id, source, model, input_tokens, output_tokens, created_at FROM usage_events WHERE session_id = ? ORDER BY id');
    const transcript = options.transcript !== false;
    for (const s of sessions.iterate(...(options.sessionId ? [options.sessionId] : [])) as Iterable<Row>) {
      const sid = id(s.id);
      if (!sid) continue;
      const session: GrokSession = {harness: 'grok-cli', id: sid, project: localPath(string(s.cwd_at_start)), title: string(s.title),
        start: clock(s.created_at), end: clock(s.updated_at), sources: [file], parent: null, parentKind: null, turns: [], usage: [], malformed: 0};
      const tools = new Map<string, GrokTurn>();
      for (const r of messages.iterate(sid) as Iterable<Row>) {
        if (r.role === 'system' || (!transcript && r.role === 'tool')) continue;
        const m = parse(string(r.message_json) ?? '');
        if (!m || m.role !== r.role) { session.malformed++; continue; }
        const ts = clock(r.created_at), ref = `${file}#messages/${sid}/${r.seq}`;
        const content = parts(m.content);
        if (r.role === 'user' || (transcript && r.role === 'assistant')) {
          const body = typeof m.content === 'string' ? m.content : content.map(acpText).join('');
          if (r.role === 'user' && hasExclusionMarker(body)) session.excluded = true;
          if (body.trim()) session.turns.push({key: `${sid}:${r.seq}`, role: r.role === 'user' ? 'USER' : 'ASSISTANT', ts, text: scrub(body), ref});
        }
        if (r.role === 'assistant' || r.role === 'tool') {
          for (const part of content) {
            const call = string(part.toolCallId);
            if (!call) continue;
            if (part.type === 'tool-call') {
              const turn: GrokTurn = {key: call, role: 'TOOL', ts, tool: scrub(string(part.toolName) ?? 'tool'),
                text: transcript ? scrub(asText(part.input)) : '', ref};
              tools.set(call, turn);
              session.turns.push(turn);
            } else if (transcript && part.type === 'tool-result') {
              const turn = tools.get(call);
              if (turn) { turn.output = scrub(asText(row(part.output)?.value ?? part.output)); turn.outRef = ref; }
            }
          }
        }
      }
      for (const r of usage.iterate(sid) as Iterable<Row>) {
        const input = num(r.input_tokens), output = num(r.output_tokens);
        if (input + output > 0) session.usage.push({key: `${sid}:${r.id}`, at: clock(r.created_at), model: string(r.model), input, output,
          cacheRead: 0, cacheWrite: 0, reasoning: 0, source: string(r.source) ?? undefined});
      }
      if (session.turns.length || session.usage.length) visit(session);
    }
  } finally { db.close(); }
}
