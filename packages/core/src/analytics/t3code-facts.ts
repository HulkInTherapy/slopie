import {recordTool} from './tools.js';
import {hasExclusionMarker} from '../markers.js';
import {sourceId} from '../sources/identity.js';
import {readT3Transcripts, t3Key, t3Model, type T3Catalog, type T3Session, type T3Snapshots, type T3Transcript} from '../sources/t3code.js';
import {classifyText, FACTS_VERSION, finishExternalFacts, stripText, type SourceFacts, type UsageFact} from './extract.js';
import {clean, clock} from './source.js';
import type {AggregatePolicy} from './aggregate.js';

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

export function addT3Facts(catalog: T3Catalog, facts: readonly SourceFacts[], policy: AggregatePolicy, timezone: string, snapshots: T3Snapshots) {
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
    if (policy.ignored(t.project) || policy.forgotten.has(sourceId('t3code', t.id))
      || (t.native && policy.forgotten.has(sourceId(t.native.harness, t.native.id)))) continue;
    const matches = t.native && nativeFacts.get(t3Key(t.native.harness, t.native.id));
    if (!matches) pending.push(t);
    else for (const s of matches) {
      const group = bindings.get(s) ?? [];
      group.push(t);
      bindings.set(s, group);
    }
  }
  const fallback: SourceFacts[] = [];
  const gaps = readT3Transcripts(pending, (s, transcript) => {
    const f = t3Facts(s, transcript, timezone);
    if (f) fallback.push(stripText(f));
  }, 'names', snapshots);
  return {native: facts.map(f => bindings.has(f) ? {...f, t3: bindings.get(f)!} : f), fallback, gaps: [...catalog.gaps, ...gaps]};
}
