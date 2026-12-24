/** T3's projections supply native conversation bindings and, when needed, a local transcript. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {expandTilde} from '../paths.js';
import {sourceId} from './identity.js';
import {type Db} from '../sqlite-driver.js';
import {openAuditSqliteSnapshot} from '../audit-sqlite.js';
import type {AuditHarness, AuditOverviewOptions} from '../analytics/contracts.js';
import {digest} from '../analytics/source.js';

const V2 = 'orchestration_v2_projection_';
export const T3_DRIVERS: Record<string, AuditHarness> = {
  claudeAgent: 'claude', claudeCode: 'claude', codex: 'codex', pi: 'pi', opencode: 'opencode', cursor: 'cursor',
  gemini: 'gemini', copilot: 'copilot', antigravity: 'antigravity', grok: 'grok',
};

export interface T3ModelOptions {
  effort?: string;
  fastMode?: boolean;
}
export interface T3Run extends T3ModelOptions {
  id: string;
  at: string;
  started: boolean;
  model: string | null;
}
export interface T3Session {
  id: string;
  thread: string;
  title: string | null;
  project: string | null;
  first: string;
  last: string;
  file: string;
  version: 1 | 2;
  provider: string;
  native: {harness: AuditHarness; id: string} | null;
  runs: T3Run[];
  parentThread: string | null;
  parentRun: string | null;
  parentKind: 'delegated' | 'subagent';
  /** A provider child may share its app thread with the main conversation. */
  providerThread: string | null;
  orphanMessages: boolean;
  defaultModel: string | null;
}
export interface T3Catalog {
  sessions: T3Session[];
  gaps: string[];
  /** Threads with no run in progress, reusable while `updatedAt` stays the same. */
  threads: T3ThreadStates;
}
/** T3 moves a thread's `updated_at` with every message, item and run, so an unchanged finished thread need not be read again. */
export interface T3ThreadState {
  file: string;
  /** Empty while a run is in progress: the thread is then read again next time. */
  updatedAt: string;
  orphans: boolean; runs: V2RunRow[];
  /** The strong native task id of the subagent row that started this thread. It never changes once recorded. */
  task?: {subagent: number; id: string};
}
export type T3ThreadStates = Map<string, T3ThreadState>;
export const T3_STATES_VERSION = 1;
export interface T3Message {
  id: string;
  run: string | null;
  role: 'user' | 'assistant' | 'tool';
  text: string;
  at: string;
  human: boolean;
  tool?: string;
  output?: string;
}
export interface T3Turn {
  id: string;
  run: string | null;
  at: string;
  model: string | null;
  usage: Json;
}
export interface T3Transcript {
  messages: T3Message[];
  turns: T3Turn[];
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {};
const str = (v: unknown): string | null => typeof v === 'string' && v.length > 0 ? v : null;
const parse = (v: unknown): Json => {
  if (typeof v === 'string') try { return obj(JSON.parse(v)); } catch { /* incomplete or unreadable JSON */ }
  return {};
};
/** Only provider/model identifiers travel to aggregate views. */
export const t3Model = (v: unknown): string | null => {
  const s = str(v);
  return s && s.length <= 160 && /^[a-z0-9][a-z0-9._:+@-]*(?:\/[a-z0-9][a-z0-9._:+@-]*)*$/i.test(s) ? s : null;
};

export function t3Options(value: unknown): T3ModelOptions {
  const options = Array.isArray(value) ? value.map(obj) : [];
  const effort = t3Model(options.find(o => o.id === 'effort' || o.id === 'reasoningEffort')?.value);
  const speed = options.find(o => o.id === 'fastMode' || o.id === 'serviceTier')?.value;
  const fast = typeof speed === 'boolean' ? speed : speed === 'fast' || speed === 'priority' ? true : speed === 'default' ? false : undefined;
  return {...(effort ? {effort} : {}), ...(fast === undefined ? {} : {fastMode: fast})};
}
export const t3Key = (harness: string, id: string) => `${harness}\0${id}`;

const explicitSources = (o: AuditOverviewOptions) => o.claudeDir || o.codexDir || o.piDir || o.opencodeDir || o.cursorDir
  || o.geminiDir || o.copilotDir || o.antigravityDir || o.grokDir || o.grokCliDir;

export function t3DataDir(o: AuditOverviewOptions): string | null {
  if (o.t3Dir) return path.resolve(expandTilde(o.t3Dir));
  if (explicitSources(o)) return null;
  return path.join(path.resolve(expandTilde(process.env['T3CODE_HOME'] || path.join(os.homedir(), '.t3'))), 'userdata');
}

function regular(file: string): boolean {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

export function t3Databases(dir: string): string[] {
  return ['statev2.sqlite', 'state.sqlite'].map(name => path.join(dir, name)).filter(regular);
}

/** Codex's shadow overlay shares history with the configured home. Scan both and let native IDs dedupe copies. */
export function t3NativeHomes(dir: string | null): {claude: string[]; codex: string[]} {
  const roots = {claude: new Set<string>(), codex: new Set<string>()};
  if (!dir) return {claude: [], codex: []};
  const add = (driver: unknown, value: unknown) => {
    if ((driver !== 'claudeAgent' && driver !== 'codex') || typeof value !== 'string' || !value.trim()) return;
    const home = expandTilde(value.trim());
    if (!path.isAbsolute(home)) return;
    const list = driver === 'codex' ? ['sessions', 'archived_sessions'] : ['projects'];
    if (list.some(child => fs.existsSync(path.join(home, child)))) roots[driver === 'codex' ? 'codex' : 'claude'].add(home);
  };
  try {
    const file = path.join(dir, 'settings.json');
    if (fs.statSync(file).size <= 4 * 1024 * 1024) {
      const settings = parse(fs.readFileSync(file, 'utf8'));
      for (const instance of Object.values(obj(settings.providerInstances)).map(obj)) {
        const config = obj(instance.config);
        add(instance.driver, config.homePath);
        if (instance.driver === 'codex') add(instance.driver, config.shadowHomePath);
      }
      add('codex', obj(settings.codex).homePath);
      add('claudeAgent', obj(settings.claudeAgent).homePath);
    }
  } catch { /* T3 can run with default settings */ }
  const listDirs = (parent: string): string[] => {
    try { return fs.readdirSync(parent, {withFileTypes: true}).filter(e => e.isDirectory()).map(e => path.join(parent, e.name)); }
    catch { return []; }
  };
  for (const driver of ['claudeAgent', 'codex'] as const) {
    const base = path.join(dir, 'providers', driver);
    for (const instance of [base, ...listDirs(base)]) {
      add(driver, instance);
      add(driver, path.join(instance, driver === 'codex' ? '.codex' : '.claude'));
      add(driver, path.join(instance, 'home'));
      if (driver === 'codex') add(driver, path.join(instance, 'shadow'));
    }
  }
  return {claude: [...roots.claude], codex: [...roots.codex]};
}

const CAPTURE_ATTEMPTS = 8;
/** Keep each private copy through discovery and fallback extraction. SQLite never opens the live files. */
export class T3Snapshots {
  private readonly databases = new Map<string, Db>();

  constructor(private readonly maxBytes?: number) {}

  read<T>(file: string, fn: (db: Db, tables: Set<string>) => T): T {
    let db = this.databases.get(file);
    if (!db) {
      // T3 writes while agents run. Each capture only fails when a write lands inside its short copy window.
      for (let attempt = 1; !db; attempt++) {
        try { db = openAuditSqliteSnapshot(file, this.maxBytes, {pointInTime: true}).db; }
        catch (error) {
          const code = error instanceof Error ? error.message : '';
          if (attempt >= CAPTURE_ATTEMPTS || !['audit_sqlite_snapshot_stale', 'audit_sqlite_wal_index_unavailable', 'audit_sqlite_wal_integrity_unavailable'].includes(code)) throw error;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * attempt);
        }
      }
      this.databases.set(file, db);
    }
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all() as {name: string}[];
    return fn(db, new Set(names.map(r => r.name)));
  }

  close(): void {
    for (const db of this.databases.values()) db.close();
    this.databases.clear();
  }
}

const native = (provider: string, id: unknown): T3Session['native'] => {
  const harness = Object.hasOwn(T3_DRIVERS, provider) ? T3_DRIVERS[provider] : undefined;
  const value = str(id);
  return harness && value ? {harness, id: value} : null;
};
const localProject = (...candidates: unknown[]): string | null => candidates.find((v): v is string => typeof v === 'string'
  && (path.posix.isAbsolute(v) || /^(?:[a-z]:[\\/]|\\\\)/i.test(v))) ?? null;

/** A T3 fallback can later be replaced by a provider transcript of the same conversation. */
export function applyT3ForgetBindings(sessions: readonly T3Session[], forgotten: Set<string>): void {
  if (!forgotten.size) return;
  for (const s of sessions) {
    if (s.native && forgotten.has(sourceId('t3code', s.id))) forgotten.add(sourceId(s.native.harness, s.native.id));
  }
}

interface LegacyThread {
  thread_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  project: string | null;
  provider: string | null;
  native_id: string | null;
  selection: string | null;
}

function legacyThreads(file: string, snapshots: T3Snapshots): LegacyThread[] {
  return snapshots.read(file, (db, tables) => {
    if (!tables.has('projection_threads')) return [];
    const columns = new Set((db.prepare('PRAGMA table_info(projection_threads)').all() as {name:string}[]).map(c => c.name));
    const sessions = tables.has('projection_thread_sessions'), runtime = tables.has('provider_session_runtime');
    return db.prepare(`
      SELECT t.thread_id, t.title, t.created_at, t.updated_at,
        coalesce(t.worktree_path, ${tables.has('projection_projects') ? 'p.workspace_root' : 'NULL'}) AS project,
        coalesce(${runtime ? 'rt.provider_name' : 'NULL'}, ${sessions ? 's.provider_name' : 'NULL'}) AS provider,
        coalesce(${runtime ? "CASE WHEN rt.provider_name IN ('claudeAgent','claudeCode') THEN coalesce(json_extract(rt.resume_cursor_json,'$.resume'),json_extract(rt.resume_cursor_json,'$.sessionId')) ELSE json_extract(rt.resume_cursor_json, '$.threadId') END" : 'NULL'},
                 ${sessions ? 's.provider_thread_id, s.provider_session_id' : 'NULL'}) AS native_id,
        ${columns.has('model_selection_json') ? 't.model_selection_json' : 'NULL'} AS selection
      FROM projection_threads t
      ${tables.has('projection_projects') ? 'LEFT JOIN projection_projects p ON p.project_id=t.project_id' : ''}
      ${sessions ? 'LEFT JOIN projection_thread_sessions s ON s.thread_id=t.thread_id' : ''}
      ${runtime ? 'LEFT JOIN provider_session_runtime rt ON rt.thread_id=t.thread_id AND json_valid(rt.resume_cursor_json)' : ''}
    `).all() as LegacyThread[];
  });
}

export function readT3Catalog(files: readonly string[], snapshots?: T3Snapshots, known?: T3ThreadStates): T3Catalog {
  if (!snapshots) {
    const local = new T3Snapshots();
    try { return readT3Catalog(files, local, known); } finally { local.close(); }
  }
  const result: T3Catalog = {sessions: [], gaps: [], threads: new Map()};
  const legacyFile = files.find(f => path.basename(f) === 'state.sqlite');
  const v2 = files.find(f => path.basename(f) === 'statev2.sqlite');
  const imported = new Set<string>();
  let legacy = new Map<string, LegacyThread>();
  if (legacyFile) {
    try { legacy = new Map(legacyThreads(legacyFile, snapshots).map(t => [t.thread_id, t])); }
    catch { result.gaps.push('t3code_legacy_database_unreadable'); }
  }
  if (v2) {
    try {
      const info = snapshots.read(v2, (db, tables) => v2Sessions(db, tables, v2, legacy, known));
      result.threads = info.states;
      result.sessions.push(...info.sessions);
      for (const id of info.imported) imported.add(id);
    } catch {
      result.gaps.push('t3code_database_unreadable');
      // A locked v2 database cannot tell us which v1 transcripts it already imported.
      return result;
    }
  }
  if (legacyFile) for (const t of legacy.values()) {
    if (imported.has(t.thread_id)) continue;
    const selection = parse(t.selection);
    const provider = t3Model(t.provider ?? selection.provider ?? selection.instanceId) ?? 'unknown';
    result.sessions.push({
      id: digest(`legacy:${t.thread_id}`).slice(0, 32), thread: t.thread_id, file: legacyFile, version: 1, provider,
      title: t.title, project: localProject(t.project), first: t.created_at, last: t.updated_at,
      native: native(provider, t.native_id), runs: [], defaultModel: t3Model(selection.model),
      parentThread: null, parentRun: null, parentKind: 'delegated', providerThread: null, orphanMessages: true,
    });
  }
  return result;
}

interface V2RunRow {
  run_id: string;
  thread_id: string;
  provider: string;
  provider_thread_id: string | null;
  requested_at: string;
  started_at: string | null;
  model: string | null;
  options: string | null;
  /** The run ended (false when this T3 version does not record it). */
  done: number;
}
interface V2ThreadRow {
  thread_id: string;
  title: string;
  default_provider: string;
  active_provider_thread_id: string | null;
  created_at: string;
  updated_at: string;
  cwd: string | null;
  worktree: string | null;
  model: string | null;
  parent: string | null;
  parent_kind: string | null;
  delegated_from: string | null;
  provider_created: number;
  imported: number;
  has_messages: boolean;
}

function v2Sessions(db: Db, tables: Set<string>, file: string, legacy: Map<string, LegacyThread>, known?: T3ThreadStates) {
  const threads = db.prepare(`
    SELECT t.thread_id,t.title,t.default_provider,t.active_provider_thread_id,t.created_at,t.updated_at,
      json_extract(t.payload_json,'$.worktreePath') AS worktree,
      ${tables.has('projection_projects') ? 'p.workspace_root' : 'NULL'} AS cwd,
      json_extract(t.payload_json,'$.modelSelection.model') AS model,
      json_extract(t.payload_json,'$.lineage.parentThreadId') AS parent,
      json_extract(t.payload_json,'$.lineage.relationshipToParent') AS parent_kind,
      json_extract(t.payload_json,'$.delegatedFrom.threadId') AS delegated_from,
      json_extract(t.payload_json,'$.creationSource')='provider' AS provider_created,
      ${tables.has('orchestration_v2_legacy_imports') ? 'i.transcript_imported_at IS NOT NULL' : '0'} AS imported
    FROM ${V2}threads t
    ${tables.has('projection_projects') ? 'LEFT JOIN projection_projects p ON p.project_id=t.project_id' : ''}
    ${tables.has('orchestration_v2_legacy_imports') ? 'LEFT JOIN orchestration_v2_legacy_imports i ON i.thread_id=t.thread_id' : ''}
    WHERE json_valid(t.payload_json)
  `).all() as V2ThreadRow[];
  // A state saved from another database says nothing about this one, even for the same thread id.
  const savedState = (id: string) => { const saved = known?.get(id); return saved?.file === file ? saved : undefined; };
  const changed = threads.filter(t => savedState(t.thread_id)?.updatedAt !== t.updated_at);
  // With few changes, look threads up one by one; otherwise one pass over each table is cheaper.
  const few = changed.length * 4 < threads.length;
  const orphans = new Set<string>();
  if (few) {
    const one = db.prepare(`SELECT 1 FROM ${V2}messages WHERE thread_id=? AND run_id IS NULL LIMIT 1`);
    for (const t of changed) {
      // A long thread keeps the messages it had, and finding the first one again means walking its whole history.
      if (savedState(t.thread_id)?.orphans || one.get(t.thread_id)) orphans.add(t.thread_id);
    }
  } else for (const r of db.prepare(`SELECT DISTINCT thread_id FROM ${V2}messages WHERE run_id IS NULL`).all() as {thread_id: string}[]) orphans.add(r.thread_id);
  const completes = (db.prepare(`PRAGMA table_info(${V2}runs)`).all() as {name: string}[]).some(c => c.name === 'completed_at');
  const runQuery = (where: string) => db.prepare(`
    SELECT run_id,thread_id,provider,provider_thread_id,requested_at,
      json_extract(payload_json,'$.startedAt') AS started_at,
      json_extract(payload_json,'$.modelSelection.model') AS model,
      json_extract(payload_json,'$.modelSelection.options') AS options,
      ${completes ? 'completed_at IS NOT NULL' : '0'} AS done
    FROM ${V2}runs WHERE ${where} json_valid(payload_json) ORDER BY thread_id,ordinal
  `);
  const freshRuns = new Map<string, V2RunRow[]>();
  const oneThread = runQuery('thread_id=? AND');
  for (const r of (few ? changed.flatMap(t => oneThread.all(t.thread_id)) : runQuery('').all()) as V2RunRow[]) {
    const list = freshRuns.get(r.thread_id) ?? [];
    list.push(r);
    freshRuns.set(r.thread_id, list);
  }
  const isChanged = new Set(changed.map(t => t.thread_id));
  const states: T3ThreadStates = new Map();
  const runRows: V2RunRow[] = [];
  for (const t of threads) {
    const state = isChanged.has(t.thread_id)
      ? {file, updatedAt: t.updated_at, orphans: orphans.has(t.thread_id), runs: freshRuns.get(t.thread_id) ?? [], task: savedState(t.thread_id)?.task}
      : savedState(t.thread_id)!;
    t.has_messages = state.orphans;
    runRows.push(...state.runs);
    // A run in progress can add items before T3 writes the thread again, so such a thread is always read again.
    if (!completes || !state.runs.every(r => r.done)) state.updatedAt = '';
    states.set(t.thread_id, state);
  }
  const refs = new Map<string, {harness: AuditHarness; id: string}>();
  for (const r of db.prepare(`
    SELECT provider_thread_id,provider,
      json_extract(payload_json,'$.nativeThreadRef.driver') AS driver,
      json_extract(payload_json,'$.nativeThreadRef.nativeId') AS id
    FROM ${V2}provider_threads
    WHERE CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.nativeThreadRef.strength') END='strong'
  `).iterate() as Iterable<{provider_thread_id: string; provider: string; driver: string; id: string}>) {
    const ref = native(r.driver ?? r.provider, r.id);
    if (ref) refs.set(r.provider_thread_id, ref);
  }
  const byThread = new Map(threads.map(t => [t.thread_id, t]));
  const links = new Map<string, {parent: string; run: string | null; kind: T3Session['parentKind']; native: T3Session['native']; subagent: number}>();
  const byRun = new Map<string, T3Session>();
  // The payload holds the subagent's whole prompt and result, on pages of its own: only the few links that need
  // a task id open it (below).
  const hasSubagents = tables.has(V2 + 'subagents');
  if (hasSubagents) for (const r of db.prepare(`
    SELECT rowid AS subagent,thread_id,run_id,child_thread_id,provider_thread_id,origin
    FROM ${V2}subagents WHERE child_thread_id IS NOT NULL OR provider_thread_id IS NOT NULL ORDER BY rowid
  `).iterate() as Iterable<{subagent: number; thread_id: string; run_id: string | null; child_thread_id: string | null; provider_thread_id: string | null; origin: string}>) {
    const edge = {parent: r.thread_id, run: r.run_id, native: r.provider_thread_id ? refs.get(r.provider_thread_id) ?? null : null, subagent: r.subagent, kind: r.origin === 'app_owned' ? 'delegated' as const : 'subagent' as const};
    if (r.child_thread_id && r.child_thread_id !== r.thread_id) links.set(r.child_thread_id, edge);
    if (r.provider_thread_id) links.set(r.provider_thread_id, edge);
  }
  const cursors = new Map<string, T3Session['native']>();
  if (tables.has('provider_session_runtime')) for (const r of db.prepare(`
    SELECT thread_id,provider_name,CASE WHEN provider_name IN ('claudeAgent','claudeCode')
      THEN coalesce(json_extract(resume_cursor_json,'$.resume'),json_extract(resume_cursor_json,'$.sessionId')) ELSE json_extract(resume_cursor_json,'$.threadId') END AS native_id
    FROM provider_session_runtime WHERE json_valid(resume_cursor_json)
  `).iterate() as Iterable<{thread_id: string; provider_name: string; native_id: string}>) {
    const ref = native(r.provider_name, r.native_id);
    if (ref) cursors.set(r.thread_id, ref);
  }
  const imported = new Set<string>();
  const groups = new Map<string, T3Session>();
  const groupsByThread = new Map<string, T3Session[]>();
  const group = (t: V2ThreadRow, provider: string, providerThread: string | null): T3Session => {
    const key = JSON.stringify([t.thread_id, provider, providerThread]);
    let s = groups.get(key);
    if (s) return s;
    const old = legacy.get(t.thread_id);
    const cursor = cursors.get(t.thread_id);
    const edge = links.get(t.thread_id);
    s = {
      id: digest(`v2:${key}`).slice(0, 32), thread: t.thread_id, provider, providerThread, title: t.title,
      project: localProject(t.worktree, t.cwd, old?.project), file, version: 2, first: t.created_at, last: t.updated_at,
      native: (providerThread ? refs.get(providerThread) : null)
        ?? ((!providerThread || providerThread === t.active_provider_thread_id) && cursor?.harness === T3_DRIVERS[provider] ? cursor : null)
        ?? (!providerThread && old ? native(old.provider ?? provider, old.native_id) : null)
        ?? (!providerThread ? edge?.native ?? null : null),
      runs: [], defaultModel: t3Model(t.model),
      parentThread: edge?.parent ?? t.delegated_from ?? (t.parent_kind === 'subagent' ? t.parent : null),
      parentRun: edge?.run ?? null,
      parentKind: edge?.kind ?? (t.delegated_from ? 'delegated' : 'subagent'), orphanMessages: false,
    };
    groups.set(key, s);
    const threadGroups = groupsByThread.get(t.thread_id) ?? [];
    threadGroups.push(s);
    groupsByThread.set(t.thread_id, threadGroups);
    return s;
  };
  for (const r of runRows) {
    const t = byThread.get(r.thread_id);
    if (!t) continue;
    const provider = t3Model(r.provider) ?? 'unknown';
    const s = group(t, provider, r.provider_thread_id);
    const options: unknown = r.options ? (() => { try { return JSON.parse(r.options); } catch { return null; } })() : null;
    s.runs.push({id: r.run_id, at: r.started_at ?? r.requested_at, started: !!r.started_at, model: t3Model(r.model), ...t3Options(options)});
    byRun.set(r.run_id, s);
  }
  const taskOf = hasSubagents ? db.prepare(`
    SELECT CASE WHEN json_valid(payload_json) THEN CASE WHEN json_extract(payload_json,'$.nativeTaskRef.strength')='strong'
      THEN json_extract(payload_json,'$.nativeTaskRef.nativeId') END END AS id
    FROM ${V2}subagents WHERE rowid=? AND provider='claudeAgent'
  `) : null;
  for (const t of threads) {
    if (t.imported || (!legacy.has(t.thread_id) && t.has_messages)) imported.add(t.thread_id);
    const pendingLegacy = legacy.has(t.thread_id) && !t.imported;
    if (!t.has_messages || pendingLegacy) continue;
    const old = legacy.get(t.thread_id);
    const provider = t3Model(old?.provider ?? t.default_provider) ?? 'unknown';
    const candidates = groupsByThread.get(t.thread_id) ?? [];
    const oldNative = old && native(provider, old.native_id);
    const active = candidates.find(s => s.provider === provider && s.providerThread === t.active_provider_thread_id);
    const s = oldNative
      ? candidates.find(s => s.native?.harness === oldNative.harness && s.native.id === oldNative.id)
        ?? (active && !active.native ? active : group(t, provider, null))
      : active ?? candidates.find(s => s.provider === provider) ?? group(t, provider, t.active_provider_thread_id);
    if (!s.native && oldNative) s.native = oldNative;
    if (old && t.imported) s.id = digest(`legacy:${t.thread_id}`).slice(0, 32);
    s.orphanMessages = true;
    const edge = links.get(t.thread_id);
    const state = states.get(t.thread_id);
    const task = s.native || !edge ? undefined : state?.task?.subagent === edge.subagent ? state.task.id
      : (taskOf?.get(edge.subagent) as {id: unknown} | undefined)?.id;
    if (!s.native && edge && typeof task === 'string' && /^[a-z0-9_-]+$/i.test(task)) {
      if (state) state.task = {subagent: edge.subagent, id: task};
      const parent = (edge.run ? byRun.get(edge.run)?.native : null)
        ?? refs.get(byThread.get(edge.parent)?.active_provider_thread_id ?? '');
      if (parent?.harness === 'claude') s.native = native('claudeAgent', `${parent.id}:agent-${task}`);
    }
    // Provider-created messages without a run are native subagent snapshots.
    if (t.provider_created && t.parent && !s.native) s.parentThread = t.parent;
  }
  return {sessions: [...groups.values()], imported, states};
}

interface MessageRow {
  message_id: string;
  run_id: string | null;
  role: string;
  created_at: string;
  text: string | null;
  created_by: string | null;
  creation_source: string | null;
  notification: string | null;
}
interface TurnRow {
  provider_turn_id: string;
  run_id: string;
  started_at: string | null;
  completed_at: string | null;
  model: string | null;
  usage: string | null;
}

/** Look up only unmatched sessions, by the projections' thread or run indexes. */
export function readT3Transcripts(sessions: readonly T3Session[], accept: (s: T3Session, t: T3Transcript) => void, includeTools: boolean | 'names' = false, snapshots?: T3Snapshots): string[] {
  if (!snapshots) {
    const local = new T3Snapshots();
    try { return readT3Transcripts(sessions, accept, includeTools, local); } finally { local.close(); }
  }
  const byFile = new Map<string, T3Session[]>();
  for (const s of sessions) {
    const group = byFile.get(s.file) ?? [];
    group.push(s);
    byFile.set(s.file, group);
  }
  const gaps: string[] = [];
  for (const [file, group] of byFile) {
    try { snapshots.read(file, (db, tables) => {
      if (group[0]!.version === 1) {
        const query = db.prepare(`SELECT message_id,turn_id AS run_id,role,created_at,text FROM projection_thread_messages
          WHERE thread_id=? AND role IN ('user','assistant') ORDER BY created_at,message_id`);
        for (const s of group) {
          const messages: T3Message[] = [];
          for (const r of query.iterate(s.thread) as Iterable<MessageRow>) {
            if (typeof r.text === 'string' && r.text && typeof r.created_at === 'string') {
              messages.push({id: r.message_id, run: r.run_id, role: r.role as T3Message['role'], text: r.text, at: r.created_at, human: r.role === 'user'});
            }
          }
          accept(s, {messages, turns: []});
        }
        return;
      }
      const fields = `message_id,run_id,role,created_at,json_extract(payload_json,'$.text') AS text,
        json_extract(payload_json,'$.createdBy') AS created_by,
        json_extract(payload_json,'$.creationSource') AS creation_source,
        json_type(payload_json,'$.notification') AS notification`;
      const where = "role IN ('user','assistant') AND json_valid(payload_json)";
      const byRun = db.prepare(`SELECT ${fields} FROM ${V2}messages WHERE run_id=? AND ${where}`);
      const byThread = db.prepare(`SELECT ${fields} FROM ${V2}messages WHERE thread_id=? AND run_id IS NULL AND ${where}`);
      // `type` is tested before the payload: json_valid would load every tool output of the run just to drop the row.
      const items = tables.has(V2 + 'turn_items') ? db.prepare(`
        SELECT turn_item_id, type, updated_at, json_extract(payload_json,'$.messageId') AS message_id,
          json_extract(payload_json,'$.text') AS text, json_extract(payload_json,'$.startedAt') AS at,
          json_extract(payload_json,'$.createdBy') AS created_by, json_extract(payload_json,'$.creationSource') AS creation_source
        FROM ${V2}turn_items WHERE run_id=? AND type IN ('user_message','assistant_message') AND json_valid(payload_json)
      `) : null;
      const tools = includeTools && tables.has(V2 + 'turn_items') ? db.prepare(`
        SELECT turn_item_id,type,updated_at,${includeTools === true ? "json_extract(payload_json,'$.input') AS input, json_extract(payload_json,'$.output') AS output" : 'NULL AS input, NULL AS output'},json_extract(payload_json,'$.toolName') AS tool,
          json_extract(payload_json,'$.startedAt') AS at
        FROM ${V2}turn_items WHERE run_id=? AND type IN ('command_execution','dynamic_tool') AND json_valid(payload_json)
      `) : null;
      const turns = tables.has(V2 + 'provider_turns') && tables.has(V2 + 'run_attempts') ? db.prepare(`
        SELECT t.provider_turn_id,a.run_id,t.started_at,t.completed_at,json_extract(t.payload_json,'$.model') AS model,
          json_extract(t.payload_json,'$.turnTokenUsage') AS usage
        FROM ${V2}run_attempts a JOIN ${V2}provider_turns t ON t.run_attempt_id=a.attempt_id
        WHERE a.run_id=? AND t.provider_thread_id=a.provider_thread_id AND json_valid(t.payload_json)
      `) : null;
      for (const s of group) {
        const messages = new Map<string, T3Message>();
        const usage = new Map<string, T3Turn>();
        const add = (r: MessageRow) => {
          if (typeof r.text !== 'string' || !r.text || typeof r.created_at !== 'string') return;
          const human = r.role === 'user' && (!r.notification || r.notification === 'null') && (r.created_by === 'user'
            || (!r.created_by && ['web', 'mobile', 'mcp'].includes(r.creation_source ?? ''))
            || (s.orphanMessages && r.run_id === null && !s.parentThread && r.creation_source === 'server'));
          messages.set(r.message_id, {id: r.message_id, run: r.run_id, role: r.role as T3Message['role'], text: r.text, at: r.created_at, human});
        };
        if (s.orphanMessages) for (const r of byThread.iterate(s.thread) as Iterable<MessageRow>) add(r);
        for (const run of s.runs) {
          for (const r of byRun.iterate(run.id) as Iterable<MessageRow>) add(r);
          for (const r of items?.iterate(run.id) ?? []) {
            const x = r as {turn_item_id: string; type: string; message_id: string | null; text: string | null; at: string | null;
              updated_at: string; created_by: string | null; creation_source: string | null};
            const id = x.message_id ?? x.turn_item_id;
            if (messages.has(id)) continue;
            add({message_id: id, run_id: run.id, role: x.type === 'user_message' ? 'user' : 'assistant', text: x.text,
              created_at: x.at ?? x.updated_at, created_by: x.created_by, creation_source: x.creation_source, notification: null});
          }
          for (const r of tools?.iterate(run.id) ?? []) {
            const x = r as {turn_item_id: string; type: string; updated_at: string; input: unknown; output: unknown; tool: unknown; at: string | null};
            messages.set(x.turn_item_id, {id: x.turn_item_id, run: run.id, role: 'tool', human: false,
              at: x.at ?? x.updated_at, text: str(x.input) ?? '', output: str(x.output) ?? undefined,
              tool: x.type === 'command_execution' ? 'Shell' : t3Model(x.tool) ?? 'Tool'});
          }
          for (const r of (turns?.iterate(run.id) ?? []) as Iterable<TurnRow>) {
            usage.set(r.provider_turn_id, {id: r.provider_turn_id, run: r.run_id, at: r.completed_at ?? r.started_at ?? run.at,
              model: t3Model(r.model), usage: parse(r.usage)});
          }
        }
        accept(s, {messages: [...messages.values()].sort((a, b) => a.at.localeCompare(b.at)), turns: [...usage.values()]});
      }
    }); } catch { gaps.push('t3code_transcript_unreadable'); }
  }
  return gaps;
}
