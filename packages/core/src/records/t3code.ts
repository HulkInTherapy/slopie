import {hasExclusionMarker} from '../markers.js';
import type {Policy} from '../sources/policy.js';
import {sourceId} from '../sources/identity.js';
import {applyT3ForgetBindings, readT3Catalog, readT3Transcripts, t3Key, T3Snapshots, type T3Session} from '../sources/t3code.js';
import {recTurn, type RecSession} from './format.js';

export interface T3RecordTarget {
  harness: string;
  id: string;
  parent: string | null;
  parentKind: string | null;
  project: string | null;
  t3?: T3Session[];
}

export function recordNativeKey(target: T3RecordTarget): string {
  const {harness, id, parent, parentKind} = target;
  return t3Key(harness, harness === 'claude' && parentKind === 'subagent' && parent ? `${parent}:${id}` : id);
}

export function t3RecordOptions(bindings: readonly T3Session[]): NonNullable<RecSession['modelOptions']> {
  const options = new Map<string, NonNullable<RecSession['modelOptions']>[number]>();
  for (const t of bindings) for (const r of t.runs) {
    if (!r.model) continue;
    const value = {provider: t.provider, model: r.model, ...(r.effort ? {effort: r.effort} : {}),
      ...(r.fastMode === undefined ? {} : {fastMode: r.fastMode})};
    options.set(JSON.stringify(value), value);
  }
  return [...options.values()];
}

export function t3RecordSources<T extends T3RecordTarget>(
  files: readonly string[],
  targets: Map<string, T>,
  knownNative: ReadonlySet<string>,
  policy: Policy,
  fromFallback: (s: T3Session, rec: RecSession) => T,
  sidecar: boolean,
) {
  const snapshots = new T3Snapshots();
  try {
    return projectT3Records(files, targets, knownNative, policy, fromFallback, sidecar, snapshots);
  } finally { snapshots.close(); }
}

function projectT3Records<T extends T3RecordTarget>(
  files: readonly string[], targets: Map<string, T>, knownNative: ReadonlySet<string>,
  policy: Policy, fromFallback: (s: T3Session, rec: RecSession) => T,
  sidecar: boolean, snapshots: T3Snapshots,
) {
  const catalog = readT3Catalog(files, snapshots);
  applyT3ForgetBindings(catalog.sessions, policy.forgotten);
  const allowed = (s: T3Session) => !policy.ignored(s.project) && !policy.forgotten.has(sourceId('t3code', s.id))
    && (!s.native || !policy.forgotten.has(sourceId(s.native.harness, s.native.id)));
  const superseded = new Set<string>();
  const fallbackNative = new Set<string>();
  const unmatched: T3Session[] = [];
  const byThread = new Map<string, T>();
  const byRun = new Map<string, T>();
  const joined = new Map<T, T3Session[]>();
  const bind = (s: T3Session, target: T) => {
    const bindings = joined.get(target) ?? [];
    bindings.push(s);
    joined.set(target, bindings);
    byThread.set(s.thread, target);
    for (const r of s.runs) byRun.set(r.id, target);
  };
  for (const s of catalog.sessions) {
    const key = s.native && t3Key(s.native.harness, s.native.id);
    if (key && knownNative.has(key)) superseded.add(s.id);
    if (!allowed(s)) { superseded.add(s.id); continue; }
    if (key && knownNative.has(key)) {
      const match = targets.get(key);
      if (match) bind(s, match);
    } else unmatched.push(s);
  }
  const gaps = readT3Transcripts(unmatched, (s, transcript) => {
    if (transcript.messages.some(m => hasExclusionMarker(m.text))) { superseded.add(s.id); return; }
    if (!transcript.messages.length) return;
    const rec: RecSession = {harness: 't3code', id: s.id, project: s.project, title: s.title,
      start: transcript.messages[0]?.at ?? s.first, end: transcript.messages.at(-1)?.at ?? s.last,
      parent: null, parentKind: null, turns: transcript.messages.map(m => recTurn({
        role: m.role === 'tool' ? 'TOOL' : m.role === 'assistant' ? 'ASSISTANT' : m.human ? 'USER' : 'SYSTEM',
        ts: m.at, text: m.text, tool: m.tool, output: m.output, ref: `${s.file}#${m.id}`,
      }, sidecar))};
    if (s.native?.harness === 'claude') fallbackNative.add(s.native.id);
    bind(s, fromFallback(s, rec));
  }, true, snapshots);
  for (const [target, bindings] of joined) {
    target.t3 = bindings;
    if (target.parent) continue;
    for (const s of bindings) {
      if (!s.parentThread) continue;
      const parent = (s.parentRun && byRun.get(s.parentRun)) || byThread.get(s.parentThread);
      if (!parent || parent === target || parent.id === target.id) continue;
      target.parent = parent.id;
      target.parentKind = s.parentKind;
      break;
    }
  }
  return {superseded, fallbackNative, gaps: [...catalog.gaps, ...gaps]};
}
