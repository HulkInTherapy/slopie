import {recordTool} from './tools.js';
import {hasExclusionMarker} from '../markers.js';
import {sourceId} from '../sources/identity.js';
import {t3Key, t3Model, type T3Catalog, type T3Session, type T3Transcript} from '../sources/t3code.js';
import {classifyText, FACTS_VERSION, finishExternalFacts, type SourceFacts, type UsageFact} from './extract.js';
import {clean, clock, digest} from './source.js';
import type {AggregatePolicy} from './aggregate.js';
import type {FactsCache} from './facts-cache.js';
import type {T3Reader} from './t3-reader.js';

const at = (v: string | null) => v && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
const makers: Record<string, string> = {claudeAgent: 'anthropic', codex: 'openai', grok: 'xai', gemini: 'google'};

export function t3Facts(s: T3Session, transcript: T3Transcript, timezone: string): SourceFacts | null {
  if ((!transcript.messages.length && !transcript.turns.length) || transcript.messages.some(m => hasExclusionMarker(m.text))) return null;
  const provider = Object.hasOwn(makers, s.provider) ? makers[s.provider]! : s.provider;
  const runs = new Map(s.runs.map(r => [r.id, r]));
  const calls: Pick<SourceFacts, 'toolCalls'> = {};
  const prompts: SourceFacts['prompts'] = [];
  for (const m of transcript.messages) {
    if (m.role === 'tool') recordTool(calls, at(m.at), m.id, m.tool);
    if (m.role !== 'user') continue;
    const run = m.run ? runs.get(m.run) : undefined;
    const c = m.human ? classifyText(m.text) : {kind: 'excluded' as const, reason: 't3code_orchestration', text: ''};
    prompts.push({key: m.id, at: at(m.at), project: s.project, kind: c.kind, reason: c.reason,
      text: c.kind === 'human' ? clean(c.text).slice(0, 8192) : '', before: null, beforeProvider: null,
      after: run?.model ?? s.defaultModel, afterProvider: provider});
  }
  const usage: UsageFact[] = [];
  for (const t of transcript.turns) {
    const u = t.usage;
    if (u.usageScope !== 'main_agent' || u.usageStatus === 'unavailable') continue;
    const input = count(u.inputTokens), output = count(u.outputTokens);
    const cacheRead = count(u.cachedInputTokens) ?? 0, cacheWrite = count(u.cacheCreationTokens) ?? 0;
    if (input === null && output === null && !cacheRead && !cacheWrite) continue;
    const models = Array.isArray(u.models) ? u.models : [];
    const observed = t.model ?? (models.length === 1 ? t3Model(models[0]) : null);
    const run = t.run ? runs.get(t.run) : undefined;
    const model = observed ?? (models.length > 1 ? null : run?.model ?? s.defaultModel);
    // The per-turn input includes both cache components. The context-window tokenUsage is cumulative,
    // and Claude's otherUsage combines subagents and compactions without separate billing identities.
    usage.push({key: t.id, at: at(t.at), model, provider, input: Math.max(0, (input ?? 0) - cacheRead - cacheWrite),
      output: output ?? 0, cacheRead, cacheWrite, cacheWrite1h: 0, reasoning: Math.min(output ?? 0, count(u.reasoningTokens) ?? 0),
      tier: run?.fastMode === undefined ? undefined : run.fastMode ? 'fast' : 'standard',
      aggregateUsage: true, inferredModel: !!model && !observed,
      unpriced: u.usageStatus !== 'complete' || input === null || output === null || models.length > 1});
  }
  const activity = transcript.messages.map(m => at(m.at)).filter((n): n is number => n !== null);
  return finishExternalFacts({
    v: FACTS_VERSION, harness: 't3code', sessionId: s.id, file: s.file, size: 0, mtimeMs: 0,
    parentId: null, child: s.parentThread !== null, project: s.project, title: null, automated: false,
    excluded: false, startedAt: clock(s.first),
    firstAt: activity[0] ?? at(s.first), lastAt: activity.at(-1) ?? at(s.last), activity, prompts, usage, ...calls, malformed: 0, t3: [s],
  }, {timezone});
}

/** Facts-cache key of a T3 session read from T3's own database. */
export const t3CacheKey = (s: T3Session): string => `t3code:${s.file}#${s.id}`;
/** Everything the facts are derived from, except the transcript, which T3 only changes together with `last`. */
const revision = (s: T3Session): number => parseInt(digest(JSON.stringify(s)).slice(0, 12), 16);

const allowed = (t: T3Session, policy: AggregatePolicy) => !policy.ignored(t.project) && !policy.forgotten.has(sourceId('t3code', t.id))
  && !(t.native && policy.forgotten.has(sourceId(t.native.harness, t.native.id)));
// Only finished threads are cached: a live one can grow between two reads of the same revision.
const settled = (s: T3Session, catalog: T3Catalog) => s.version === 2 && !!catalog.threads.get(s.thread)?.updatedAt;
const cached = (s: T3Session, catalog: T3Catalog, timezone: string, cache?: FactsCache) =>
  settled(s, catalog) ? cache?.get(t3CacheKey(s), 0, revision(s), timezone) ?? null : null;

/**
 * Reads, while the native files are still being parsed, the sessions that will most likely need T3's own
 * transcript: those whose native id names no discovered file. A wrong guess only costs or saves a read.
 */
export async function prefetchT3(catalog: T3Catalog, files: readonly {file: string}[], policy: AggregatePolicy, timezone: string, reader: T3Reader, cache?: FactsCache): Promise<T3Prefetch> {
  const names = files.map(f => f.file.replaceAll('\\', '/'));
  const ids = new Set(names.flatMap(f => f.slice(f.lastIndexOf('/') + 1).match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi) ?? []));
  const agents = new Set(names.flatMap(f => { const m = /([^/]+)\/subagents\/(?:.*\/)?(agent-[^/]+)\.jsonl$/.exec(f); return m ? [`${m[1]}:${m[2]}`] : []; }));
  const sessions = catalog.sessions.filter(s => allowed(s, policy) && !(s.native && (ids.has(s.native.id) || agents.has(s.native.id))) && !cached(s, catalog, timezone, cache));
  const {facts, gaps} = sessions.length ? await reader.facts(sessions, timezone) : {facts: [], gaps: []};
  return {read: new Set(sessions.map(s => s.id)), facts: new Map(facts.map(f => [f.t3![0]!.id, f])), gaps};
}
export interface T3Prefetch {read: Set<string>; facts: Map<string, SourceFacts>; gaps: string[]}

export async function addT3Facts(catalog: T3Catalog, facts: readonly SourceFacts[], policy: AggregatePolicy, timezone: string, reader: T3Reader, cache?: FactsCache, early?: T3Prefetch | null) {
  const nativeFacts = new Map<string, SourceFacts[]>();
  for (const s of facts) {
    for (const id of new Set([s.sessionId, ...s.sessionIds ?? []])) {
      const key = t3Key(s.harness, id);
      const group = nativeFacts.get(key) ?? [];
      group.push(s);
      nativeFacts.set(key, group);
    }
  }
  const bindings = new Map<SourceFacts, T3Session[]>();
  const pending: T3Session[] = [];
  for (const t of catalog.sessions) {
    if (!allowed(t, policy)) continue;
    const matches = t.native && nativeFacts.get(t3Key(t.native.harness, t.native.id));
    if (!matches) pending.push(t);
    else for (const s of matches) {
      const group = bindings.get(s) ?? [];
      group.push(t);
      bindings.set(s, group);
    }
  }
  const fallback: SourceFacts[] = [];
  const unread: T3Session[] = [], keys = new Set<string>();
  const read: SourceFacts[] = [], gaps = [...catalog.gaps, ...early?.gaps ?? []];
  for (const s of pending) {
    const hit = cached(s, catalog, timezone, cache);
    if (hit) { keys.add(t3CacheKey(s)); fallback.push({...hit, t3: [s]}); continue; }
    if (!early?.read.has(s.id)) { unread.push(s); continue; }
    const f = early.facts.get(s.id);
    if (f) read.push(f);
  }
  if (unread.length) {
    const late = await reader.facts(unread, timezone);
    read.push(...late.facts);
    gaps.push(...late.gaps);
  }
  for (const f of read) {
    fallback.push(f);
    const s = f.t3![0]!;
    if (!cache || !settled(s, catalog)) continue;
    keys.add(t3CacheKey(s));
    const {t3: _binding, ...stored} = f;
    cache.store(t3CacheKey(s), stored, 0, revision(s), timezone);
  }
  return {native: facts.map(f => bindings.has(f) ? {...f, t3: bindings.get(f)!} : f), fallback, keys, read: read.length, late: unread.length, gaps};
}
