/**
 * Single-pass extraction of audit facts from one native history file.
 *
 * Kept from a transcript:
 *   - tool call identities (hashed) and public tool labels,
 *   - usage metadata of assistant responses (model, token counts, time), and
 *   - the text of user-role messages (redacted), classified as human or not.
 *
 * Byte searches and short prefixes identify records with relevant fields.
 * Recognised large Claude image strings are removed before parsing those records.
 *
 * The usage rules follow ccusage 20.x; the prompt rules are documented in
 * `classifyText` and next to each harness below.
 */
import {recordTool, type ToolFact} from './tools.js';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {hasExclusionMarker} from '../markers.js';
import {clean} from './source.js';
import type {AuditHarness, AuditPromptLex} from './contracts.js';
import {deriveStory, promptLex, isAgentTool, usageWeight, type StoryTextFacts, type TurnEvent, type TurnStats} from './story-extract.js';
import {excerptOf, featurize, hasSensitiveTopic, safeQuote, topicWords, vocabularyWords, type PromptFeatures} from './story-lexicon.js';
import {localClock} from './story-time.js';
import {readGrokBuild, grokBuildStat, type GrokSession} from '../sources/grok.js';
import {StreamHashes} from './copy-prune.js';

/**
 * 15: derive fixed-lexicon vocatives from human prompts, excluding pasted and quoted content.
 * 13: filter orchestration relays from user-role messages and Claude history entries.
 * 12: excerpts skip generated text (percent-encoded ids, `a:b:c` tool chains, prompts with markdown links).
 * 11: prose-first excerpts (paths, links and long tokens shortened instead of rejecting the prompt), excerpts for the first and
 *     last few prompts of every file (same-session stand-ins), `exw` marks an excerpt withheld for a sensitive topic.
 * 10: extract first-line excerpts for opening and closing prompt slots.
 * 9: invalidate cached compactions counted alongside a later matching token delta.
 * 8: deferred Codex compactions keep their request-time model/tier; unknown Codex identities stay unknown;
 *    per-prompt word lists replace per-file word counters; archive sources carry their native identity.
 */
// 17: count tool invocations, including assistant messages without usage.
export const FACTS_VERSION = 17;

export type NativeHarness = Exclude<AuditHarness, 'opencode' | 'cursor' | 'gemini' | 'copilot' | 'antigravity' | 'grok-cli' | 't3code'>;

export interface UsageFact {
  /** De-duplication key (see `aggregate.ts`); null when the record has no stable identity. */
  key: string | null;
  at: number | null;
  model: string | null;
  provider: string | null;
  /** Uncached input tokens. */
  input: number;
  /** Output tokens, including reasoning. */
  output: number;
  cacheRead: number;
  /** All cache-creation tokens (5m + 1h). */
  cacheWrite: number;
  cacheWrite1h: number;
  reasoning: number;
  /** True when the model was not recorded and had to be inferred. */
  inferredModel?: boolean;
  /** Raw identity recorded in the model slot that is not a model (e.g. Codex `codex-auto-review`); `model` is null. */
  identity?: string;
  /** Claude: written by a subagent / sidechain. */
  sidechain?: boolean;
  /** Claude: the record had no requestId. */
  requestless?: boolean;
  /** Claude: message id + session for sidechain-replay detection. */
  replayKey?: string;
  /** Recorded service tier: Claude `usage.speed`, Codex `thread_settings.service_tier`. */
  tier?: 'fast' | 'standard';
  /** Codex remote compaction request (token_usage_record). */
  compaction?: boolean;
  /** Durable per-model billing total, when complete. Grok stores totals per prompt and model. */
  reportedCostUsd?: number;
  /** Multiple calls reported together, so request-level pricing tiers cannot be reconstructed. */
  aggregateUsage?: boolean;
  /** Persisted usage belongs to a session, with no verified mapping to a prompt. */
  unlinkedUsage?: boolean;
  /** A partial projection or aggregate with no reliable per-model price basis. */
  unpriced?: boolean;
  /** Inherited from a Grok fork ancestor. */
  inherited?: boolean;
}

export type PromptKind = 'human' | 'command' | 'answer' | 'excluded';

export interface PromptFact {
  key: string;
  at: number | null;
  project: string | null;
  /** Redacted text, capped; empty unless the prompt is human. */
  text: string;
  kind: PromptKind;
  /** Why a user-role message is not a human prompt. */
  reason: string | null;
  /** Model whose response the user was reacting to. */
  before: string | null;
  beforeProvider: string | null;
  /** Model that answered this prompt. */
  after: string | null;
  afterProvider: string | null;
  /** Story: features of the text (human prompts). */
  f?: PromptFeatures;
  /** Lexical data for the language passes (human prompts). */
  lex?: AuditPromptLex;
  /** Story: safe quote candidate (fixed slots only). */
  q?: string;
  /** Story: first prose line, shortened and masked (opening/closing slots only); `exw` when withheld for a sensitive topic. */
  excerpt?: string;
  exw?: 1;
  /** Inherited from a Grok fork ancestor. */
  inherited?: boolean;
  /** Story: stats of the turn this prompt started, from this file. */
  t?: TurnStats;
  /** Codex: not inside a real (non-import) turn; replayed history when the thread was imported from another agent. */
  imp?: 1;
  /** Story: vocabulary words (typo fingerprint) and distinct topic words of a human prompt (non-Claude harnesses). */
  w?: string[];
  tw?: string[];
}

export interface SourceFacts {
  toolCalls?: ToolFact[];
  v: number;
  harness: AuditHarness;
  file: string;
  size: number;
  mtimeMs: number;
  sessionId: string;
  /** Claude: all session ids seen on user records of a top-level transcript. */
  sessionIds?: string[];
  parentId: string | null;
  child: boolean;
  project: string | null;
  title: string | null;
  /** Non-interactive session (codex exec / sdk). */
  automated: boolean;
  /** Contains a potsherd exclusion marker: its text is never kept. */
  excluded: boolean;
  /** Codex: session_meta timestamp, used to order parents before children. */
  startedAt: string | null;
  /** Session this one was forked/branched from (Codex `forked_from_id`, pi `parentSession`): copied events count once. */
  forkedFrom?: string | null;
  /** Grok Build's on-disk subagent links and prompt-ledger attribution. */
  grokParent?: string;
  /** Run attribution joined after native parsing. Kept out of the per-file facts cache. */
  t3?: readonly import('../sources/t3code.js').T3Session[];
  grokBilledChildren?: {id: string; from: number; through: number; billedAt: number}[];
  /** Read from potsherd's rescue archive (a copy of a session a harness may have deleted). */
  archived?: boolean;
  firstAt: number | null;
  lastAt: number | null;
  /** Activity timestamps of a harness counted without prompts (Antigravity), epoch ms. */
  activity?: number[];
  usage: UsageFact[];
  prompts: PromptFact[];
  malformed: number;
  /** Time zone the story counters were bucketed in. */
  tz?: string;
  /** Story word counters (see story-extract.ts). */
  story?: StoryTextFacts;
  /** Append-only resume state (recent files only). */
  resume?: ResumeState;
  /** Compressed rollouts asked to (`ExtractOptions.checks`): hashes of the decompressed bytes, to prove archive copies are prefixes. Never cached. */
  copyHashes?: {head: string; at: [number, string][]};
}

export interface ExtractOptions {
  /** Time zone for story counters (default: the system zone). */
  timezone?: string;
  /** potsherd archive copy: harness is sniffed from the content and subagent files are recognised by their records. */
  archive?: boolean;
  /** Compressed source: also hash the decompressed head and the TAIL bytes before each of these offsets (copy-prune.ts). */
  checks?: readonly number[];
  grokParent?: string;
}

const MAX_PROMPT_CHARS = 4000;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
/** Largest epoch ms a Date can hold; anything outside is not a timestamp. */
const MAX_DATE_MS = 8.64e15;
export function time(v: unknown): number | null {
  let t: number;
  if (typeof v === 'string') t = Date.parse(v);
  else if (typeof v === 'number' && Number.isFinite(v)) t = v < 1e11 ? v * 1000 : v;
  else return null;
  // Out-of-range values become "unknown time" rather than crashing later in toISOString.
  return Number.isFinite(t) && Math.abs(t) <= MAX_DATE_MS && t > 0 ? t : null;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) if (isRec(block) && typeof block.text === 'string') parts.push(block.text);
  return parts.join('\n');
}

/* ------------------------------------------------------- prompt rules --- */

/** Harness envelopes and complete headers that appear in the user role. */
const INJECTED_HEADERS: readonly [RegExp, string][] = [
  [/^<task-notification>/, 'task_notification'],
  [/^Delegated task node:delegated-task:[^\s]+ \([^\r\n]*\) \[[a-z_ -]+\]:/i, 'delegated_task'],
  [/^\[T3 Code: the agent in T3 thread "[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}" sent this message, not the user\.\]/i, 'cross_session_message'],
  [/^\[SYSTEM NOTIFICATION(?: - NOT USER INPUT)?\]/, 'system_notification'],
  [/^Caveat: The messages below were generated by the user while running local commands(?=[.\r\n]|$)/, 'local_command_output'],
  [/^<system-reminder>/, 'system_reminder'],
  [/^<local-command-(?:stdout|stderr|caveat)>/, 'local_command_output'],
  [/^(?:\[Request interrupted by user(?: for tool use)?\]|<turn_aborted>)/, 'interrupt_marker'],
  [/^<environment_context>/, 'environment_context'],
  [/^(?:# AGENTS\.md instructions\s+<INSTRUCTIONS>|<user_instructions>)/, 'agents_md'],
  [/^(?:<external_codex_apps(?:\s+[\w-]+="[^"]*")*\s*>|<recommended_plugins>)/, 'app_state'],
  [/^<heartbeat>/, 'automation'],
  [/^The following is the Codex agent history(?=[:\r\n]|$)/, 'guardian_review'],
  [/^You have new hive inbox message(?:s)?(?=[:\r\n]|$)/, 'automation'],
  [/^Another Claude session sent a message(?=[:\r\n]|$)/, 'cross_session_message'],
  [/^This session is being continued from a previous conversation that ran out of context(?=[.\r\n]|$)/, 'compaction_summary'],
  [/^Your claude\.ai usage limit has reset(?=[.!\r\n]|$)/, 'auto_continuation'],
  [/^Base directory for this skill: (?:\/|~\/|[A-Za-z]:\\)[^\r\n]+/, 'skill_expansion'],
];
const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

/** Classifies the text of a user-role message. Returns the kind, a reason and the cleaned text. */
export function classifyText(raw: string): {kind: PromptKind; reason: string | null; text: string} {
  const trimmed = raw.trim();
  const text = trimmed.includes('<system-reminder>') ? trimmed.replace(SYSTEM_REMINDER, '').trim() || trimmed : trimmed;
  if (!text) return {kind: 'excluded', reason: 'empty', text};
  for (const [header, reason] of INJECTED_HEADERS) if (header.test(text)) return {kind: 'excluded', reason, text};
  if (text.startsWith('<command-name>') || text.startsWith('<command-message>')) return {kind: 'command', reason: 'slash_command', text};
  if (text.startsWith('<send_user_message_question_reply>')) return {kind: 'answer', reason: 'question_answer', text};
  return {kind: 'human', reason: null, text};
}

const CODEX_STRIP = [/<in-app-browser-context[\s\S]*?<\/in-app-browser-context>/g, /<image name=[^>]*>\s*<\/image>/g, /<\/?image[^>]*>/g];
/** Recognise desktop context before peeling off its request heading. */
function cleanCodexText(raw: string): string {
  const browserContext = /^\s*<in-app-browser-context(?:\s[^>]*)?>[\s\S]*?<\/in-app-browser-context>/.test(raw);
  let text = raw;
  if (text.includes('<')) for (const rx of CODEX_STRIP) text = text.replace(rx, '');
  text = text.trim();
  if (/^# Files mentioned by the user:[ \t]*\r?\n/.test(text)) {
    const request = /^## My request:[ \t]*/m.exec(text);
    return request ? text.slice(request.index + request[0].length).trim() : '';
  }
  return browserContext ? text.replace(/^## My request:[ \t]*/, '').trim() : text;
}

/* ----------------------------------------------------------- builder --- */

interface Builder {
  facts: SourceFacts;
  currentModel: string | null;
  currentProvider: string | null;
  /** Prompts waiting for the model that answers them. */
  pending: PromptFact[];
  seenPrompts: Set<string>;
  /** Assistant events and interrupts for per-turn stats. */
  events: TurnEvent[];
  interrupts: number[];
  /** Claude archive copy recognised as a subagent transcript from its records. */
  sidechainFile?: boolean;
}

function makeBuilder(file: string, harness: AuditHarness, size: number, mtimeMs: number): Builder {
  return {
    facts: {
      v: FACTS_VERSION, harness, file, size, mtimeMs,
      sessionId: path.basename(file.replace(/\.zst$/, ''), '.jsonl'), parentId: null, child: false, project: null, title: null,
      automated: false, excluded: false, startedAt: null, firstAt: null, lastAt: null, usage: [], prompts: [], malformed: 0,
    },
    currentModel: null, currentProvider: null, pending: [], seenPrompts: new Set(), events: [], interrupts: [],
  };
}

function touch(b: Builder, at: number | null): void {
  if (at === null) return;
  if (b.facts.firstAt === null || at < b.facts.firstAt) b.facts.firstAt = at;
  if (b.facts.lastAt === null || at > b.facts.lastAt) b.facts.lastAt = at;
}

function answered(b: Builder, model: string | null, provider: string | null): void {
  if (!model) return;
  for (const p of b.pending) { p.after = model; p.afterProvider = provider; }
  b.pending.length = 0;
  b.currentModel = model;
  b.currentProvider = provider;
}

function addUsage(b: Builder, u: UsageFact): void {
  b.facts.usage.push(u);
  touch(b, u.at);
  answered(b, u.model, u.provider);
}

function addPrompt(b: Builder, key: string, at: number | null, project: string | null, kind: PromptKind, reason: string | null, text: string, inherited = false): void {
  if (b.seenPrompts.has(key)) return;
  b.seenPrompts.add(key);
  if (kind === 'human' && hasExclusionMarker(text)) b.facts.excluded = true;
  if (reason === 'interrupt_marker' && at !== null) b.interrupts.push(at);
  const prompt: PromptFact = {
    key, at, project, kind, reason,
    text: kind === 'human' ? clean(text.length > MAX_PROMPT_CHARS ? text.slice(0, MAX_PROMPT_CHARS) : text) : '',
    ...(kind === 'human' && hasSensitiveTopic(text) ? {exw: 1 as const} : {}),
    ...(inherited ? {inherited} : {}),
    before: b.currentModel, beforeProvider: b.currentProvider, after: null, afterProvider: null,
  };
  b.facts.prompts.push(prompt);
  if (kind === 'human') b.pending.push(prompt);
  touch(b, at);
}

/* ------------------------------------------------------------ Claude --- */

const SUBAGENT_DIR = `${path.sep}subagents${path.sep}`;

const IMAGE_SOURCE = '"type":"base64","data":"';
const IMAGE_RESULT = '"file":{"base64":"';
const NON_BASE64 = /[^a-zA-Z0-9+/=]/;
const LARGE_IMAGE = 16 * 1024;

function imageEnd(line: Buffer, start: number): number {
  const end = line.indexOf(34, start);
  return end - start >= LARGE_IMAGE && !NON_BASE64.test(line.toString('latin1', start, end)) ? end : -1;
}

/**
 * A Claude tool result can write the same screenshot in two fields. Look at
 * the record header and the bytes after the first image for this layout. The
 * remaining JSON still goes through the normal parser.
 */
function withoutClaudeImageData(line: Buffer): string | null {
  if (line.length < LARGE_IMAGE) return null;
  const key = line.toString('latin1', 0, 1024).indexOf(IMAGE_SOURCE);
  if (key < 0) return null;
  const start = key + IMAGE_SOURCE.length, end = imageEnd(line, start);
  if (end < 0) return null;
  const prefix = line.toString('utf8', 0, start);
  const copy = line.toString('latin1', end, Math.min(line.length, end + 2048)).indexOf(IMAGE_RESULT);
  if (copy >= 0) {
    const copyStart = end + copy + IMAGE_RESULT.length, copyEnd = imageEnd(line, copyStart);
    if (copyEnd >= 0) return prefix + line.toString('utf8', end, copyStart) + line.toString('utf8', copyEnd);
  }
  return prefix + line.toString('utf8', end);
}

function claudeLine(b: Builder, line: Buffer, subagentPath: boolean, sessions: Set<string>, archive = false): void {
  let subagent = subagentPath || !!b.sidechainFile;
  const record = withoutClaudeImageData(line) ?? line;
  const assistant = record.includes('"type":"assistant"') || record.includes('"type": "assistant"');
  if (assistant ? !record.includes('"usage"') && !record.includes('"tool_use"') : (subagent || !record.includes('"type":"user"'))) {
    // Titles are tiny records; everything else here is irrelevant.
    if (line.length > 4096 || (!record.includes('-title"') && !record.includes('"type":"summary"'))) return;
  }
  let r: Rec;
  try { r = JSON.parse(typeof record === 'string' ? record : record.toString('utf8')) as Rec; } catch { b.facts.malformed++; return; }
  if (!isRec(r)) { b.facts.malformed++; return; }
  const f = b.facts;
  if (r.type === 'summary' || r.type === 'custom-title' || r.type === 'ai-title') {
    const title = str(r.customTitle) ?? str(r.aiTitle) ?? str(r.title) ?? str(r.summary);
    if (title && (r.type !== 'summary' || !f.title)) f.title = title;
    return;
  }
  if (typeof r.cwd === 'string' && !f.project) f.project = r.cwd;
  const sid = str(r.sessionId);
  // An archived subagent transcript lost its subagents/ path: its records are sidechains with an agent id.
  if (archive && !subagent && sid && r.isSidechain === true && typeof r.agentId === 'string' && !sessions.size && !f.prompts.length) {
    b.sidechainFile = subagent = true;
    f.parentId = sid; f.child = true; f.sessionId = `${sid}:agent-${r.agentId}`;
  }
  if (sid) {
    if (subagent) { if (!b.sidechainFile) { f.parentId = sid; f.child = true; f.sessionId = `${sid}:${path.basename(f.file, '.jsonl')}`; } }
    else if (!sessions.size) f.sessionId = sid;
  }
  const m = isRec(r.message) ? r.message : {};
  const at = time(r.timestamp);
  if (r.type === 'assistant') {
    const model = str(m.model);
    if (model === '<synthetic>') return;
    if (Array.isArray(m.content)) for (const [i, block] of m.content.entries()) {
      if (isRec(block) && block.type === 'tool_use') recordTool(f, at, str(block.id) ?? (m.id ? m.id + ':' + i : null), block.name);
    }
    const u = m.usage;
    if (!isRec(u)) return;
    const cc = isRec(u.cache_creation) ? u.cache_creation : null;
    const write = cc ? int(cc.ephemeral_5m_input_tokens) + int(cc.ephemeral_1h_input_tokens) : int(u.cache_creation_input_tokens);
    const id = str(m.id), request = str(r.requestId), session = sid ?? f.file;
    const fact: UsageFact = {
      key: id ? (request ? `c:${id}:${request}` : `c:${id}::${session}:${String(r.timestamp)}`) : null,
      at, model, provider: null,
      input: int(u.input_tokens), output: int(u.output_tokens), cacheRead: int(u.cache_read_input_tokens),
      cacheWrite: write, cacheWrite1h: cc ? int(cc.ephemeral_1h_input_tokens) : 0, reasoning: 0,
    };
    if (r.isSidechain === true) fact.sidechain = true;
    if (!request) fact.requestless = true;
    if (id) fact.replayKey = `${id}:${session}`;
    if (u.speed === 'fast') fact.tier = 'fast';
    addUsage(b, fact);
    if (at !== null) {
      let tools = 0, subs = 0;
      if (Array.isArray(m.content)) for (const block of m.content) if (isRec(block) && block.type === 'tool_use') { tools++; if (typeof block.name === 'string' && isAgentTool(block.name)) subs++; }
      b.events.push({at, tools, subs, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite)});
    }
    return;
  }
  if (r.type !== 'user' || r.isSidechain === true || subagent) return;
  const content = m.content;
  if (Array.isArray(content) && content.some(block => isRec(block) && block.type === 'tool_result')) return;
  if (sid) sessions.add(sid);
  const origin = isRec(r.origin) ? str(r.origin.kind) : null;
  const flagged = r.isMeta === true ? 'is_meta'
    : r.isCompactSummary === true ? 'compaction_summary'
    : origin && origin !== 'human' ? `origin_${origin}`
    : r.entrypoint === 'sdk-cli' ? 'headless_claude_p'
    : r.promptSource === 'system' ? 'prompt_source_system'
    : null;
  let {kind, reason, text} = classifyText(textOf(content));
  if (flagged) { kind = 'excluded'; reason = flagged; }
  else if (reason === 'empty' && origin === 'human' && Array.isArray(content) && content.some(block => isRec(block) && block.type === 'image')) {
    kind = 'human'; reason = null; text = '[image]';
  }
  addPrompt(b, str(r.uuid) ?? `${f.sessionId}:${String(r.timestamp)}`, at, str(r.cwd) ?? f.project, kind, reason, text);
}

/* ------------------------------------------------------------- Codex --- */

interface PendingCodexPrompt {key: string | null; at: number | null; text: string; imported: boolean; project: string | null; inTurn: boolean}
interface CodexState {
  lineNo: number;
  previousTotal: string | null;
  tier: 'fast' | 'standard' | undefined;
  imported: boolean;
  /** A non-import task_started has been seen (prompts before it are replayed history). */
  inTurn: boolean;
  anyTurn: boolean;
  /** token_usage_record by response id, with the model and tier in force when it was written (immutable). */
  records: Map<string, {at: number | null; usage: Rec; model: string | null; tier: 'fast' | 'standard' | undefined}>;
  compacted: Set<string>;
  deltas: Set<string>;
  itemPrompts: PendingCodexPrompt[];
  responsePrompts: PendingCodexPrompt[];
  /** Which list became prompts, how many entries of it were converted, and their seen ids (resume). */
  mode: 'items' | 'responses' | null;
  converted: number;
  seen: Set<string>;
  compactionDone: Set<string>;
}
const newCodexState = (): CodexState => ({lineNo: 0, previousTotal: null, tier: undefined, imported: false, inTurn: false, anyTurn: false, records: new Map(), compacted: new Set(),
  deltas: new Set(), itemPrompts: [], responsePrompts: [], mode: null, converted: 0, seen: new Set(), compactionDone: new Set()});

/** Thrown when an appended file cannot be resumed; the caller reads it in full. */
export class ResumeMismatch extends Error { constructor() { super('resume_mismatch'); } }

const U_KEYS = ['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens'] as const;
const tuple = (u: unknown): number[] | null => (isRec(u) ? U_KEYS.map(k => int(u[k])) : null);

/**
 * Identities Codex records in the model slot that are not models (its review helper). Which model
 * served them is not recorded: they stay unknown (unpriced), never billed as a guessed model.
 */
const CODEX_NON_MODELS = new Set(['codex-auto-review']);
const codexModel = (model: string | null): string | null => (model && !CODEX_NON_MODELS.has(model) ? model : null);

/** A Codex usage fact; model and tier are the ones in force when the request was recorded. */
function codexFact(model: string | null, tier: 'fast' | 'standard' | undefined, at: number | null, d: readonly number[], key: string | null): UsageFact {
  const input = d[0]!, output = d[2]!, reasoning = d[3]!, cached = Math.min(d[1]!, input);
  const fact: UsageFact = {key, at, model: codexModel(model), provider: 'openai', input: input - cached, output, cacheRead: cached, cacheWrite: 0, cacheWrite1h: 0, reasoning};
  if (model && !fact.model) fact.identity = model;
  if (tier) fact.tier = tier;
  return fact;
}

/** Whether a Codex line (judged by its first bytes) can matter; everything else is skipped unread. */
function codexWanted(head: string, lineNo: number): boolean {
  return TOOL_CALL.test(head) || (lineNo === 0 && head.includes('session_meta')) || head.includes('"token_count"') || head.includes('"turn_context"')
    || head.includes('thread_settings_applied') || head.includes('"task_started"') || head.includes('"token_usage_record"')
    || head.includes('"type":"compacted"') || (head.includes('"UserMessage"') && head.includes('item_completed'))
    || (head.includes('"role":"user"') && head.includes('"response_item"')) || (head.includes('"event_msg"') && head.includes('"type":"user_message"'));
}

// Most rollout rows are tool output or assistant text. Screen those out before
// allocating a parser closure or walking through every handler.
const CODEX_INTERESTING_HEAD = /"token_count"|"turn_context"|thread_settings_applied|"task_started"|"token_usage_record"|"type":"compacted"|"UserMessage"|"role":"user"|"event_msg"/;

function codexLine(b: Builder, bytes: Buffer, start: number, end: number, s: CodexState): void {
  const n = s.lineNo++;
  const head = bytes.toString('latin1', start, Math.min(start + 260, end));
  const call = TOOL_CALL.test(head) && head.includes('"response_item"');
  if (n !== 0 && !call && !CODEX_INTERESTING_HEAD.test(head)) return;
  const line = bytes.subarray(start, end);
  const f = b.facts;
  const parse = (): Rec | null => {
    try { const v: unknown = JSON.parse(line.toString('utf8')); if (isRec(v)) return v; } catch { /* below */ }
    f.malformed++; return null;
  };
  if (n === 0 && head.includes('session_meta')) {
    const r = parse();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    f.sessionId = str(p.id) ?? str(p.session_id) ?? f.sessionId;
    f.project = str(p.cwd);
    f.startedAt = str(p.timestamp) ?? str(r.timestamp);
    const source = p.source;
    if (isRec(source) && 'subagent' in source) {
      f.child = true;
      const sub = isRec(source.subagent) ? source.subagent : {};
      const spawn = isRec(sub.thread_spawn) ? sub.thread_spawn : {};
      f.parentId = str(spawn.parent_thread_id) ?? str(p.parent_thread_id) ?? str(p.forked_from_id);
    }
    // A fork (also a forked subagent) starts from a copy of its parent's history: replayed counters count once.
    if (str(p.forked_from_id)) f.forkedFrom = str(p.forked_from_id);
    if (source === 'exec' || p.originator === 'codex_exec' || p.originator === 'codex_sdk_ts') f.automated = true;
    touch(b, time(r.timestamp));
    return;
  }
  if (call) {
    if (s.imported) return;
    const r = parse();
    if (r?.type !== 'response_item' || !isRec(r.payload)) return;
    const p = r.payload;
    if (p.type !== 'function_call' && p.type !== 'custom_tool_call' && p.type !== 'web_search_call') return;
    const at = time(r.timestamp), name = p.type === 'web_search_call' ? 'web_search' : str(p.name) ?? '';
    // An MCP namespace may expose a private project or server name. Preserve
    // the distinction between two integrations exporting the same method.
    const ns = str(p.namespace);
    const label = ns?.startsWith('mcp__') ? ns + '.' + name : name;
    recordTool(f, at, str(p.call_id) ?? str(p.id), label);
    if (at !== null) b.events.push({at, tools: 1, subs: isAgentTool(name) ? 1 : 0, weight: 0});
    return;
  }
  if (head.includes('"token_count"')) {
    const r = parse();
    const p = r && isRec(r.payload) ? r.payload : null;
    const info = p && isRec(p.info) ? p.info : null;
    if (!r || !info) return;
    const total = tuple(info.total_token_usage), last = tuple(info.last_token_usage);
    const totalSig = total ? total.join(',') : null;
    const advanced = totalSig === null || totalSig !== s.previousTotal;
    let d: number[] | null = null;
    if (last && advanced) d = last;
    else if (total) {
      const prev = s.previousTotal ? s.previousTotal.split(',').map(Number) : [0, 0, 0, 0, 0];
      d = total.map((v, i) => Math.max(0, v - prev[i]!));
    }
    if (totalSig) s.previousTotal = totalSig;
    if (!d || !(d[0]! || d[1]! || d[2]! || d[3]!)) return;
    s.deltas.add(d.join(','));
    // A fingerprint, not an identity: aggregation scopes it to the session's fork lineage, so copies and
    // fork replays of one request count once while independent sessions with equal counters both count.
    const key = totalSig ? `x:${totalSig}|${last ? last.join(',') : ''}` : `y:${String(r.timestamp ?? '')}|${d.join(',')}`;
    const fact = codexFact(b.currentModel, s.tier, time(r.timestamp), d, key);
    addUsage(b, fact);
    if (fact.at !== null) b.events.push({at: fact.at, tools: 0, subs: 0, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite)});
    return;
  }
  if (head.includes('"turn_context"')) {
    const p = parse()?.payload;
    if (isRec(p)) { b.currentModel = str(p.model) ?? b.currentModel; if (typeof p.cwd === 'string') f.project = p.cwd; }
    return;
  }
  if (head.includes('thread_settings_applied')) {
    const p = parse()?.payload;
    const settings = isRec(p) && isRec(p.thread_settings) ? p.thread_settings : null;
    if (settings && 'service_tier' in settings) {
      const v = settings.service_tier;
      s.tier = v === 'priority' || v === 'fast' ? 'fast' : v === 'default' || v === 'standard' ? 'standard' : undefined;
    }
    return;
  }
  if (head.includes('"task_started"')) {
    const p = parse()?.payload;
    s.imported = isRec(p) && String(p.turn_id ?? '').startsWith('external-import');
    if (!s.imported) { s.inTurn = true; s.anyTurn = true; }
    return;
  }
  if (head.includes('"UserMessage"') && head.includes('item_completed')) {
    const r = parse();
    const p = r && isRec(r.payload) ? r.payload : null;
    if (!r || !p) return;
    const item = isRec(p.item) ? p.item : {};
    s.itemPrompts.push({key: str(item.id), at: time(r.timestamp), text: textOf(item.content),
      imported: s.imported || String(p.turn_id ?? '').startsWith('external-import'), project: f.project, inTurn: s.inTurn});
    return;
  }
  if (head.includes('"role":"user"') && head.includes('"response_item"')) {
    const r = parse();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    s.responsePrompts.push({key: null, at: time(r.timestamp), text: textOf(p.content), imported: s.imported, project: f.project, inTurn: s.inTurn});
    return;
  }
  if (head.includes('"event_msg"') && line.subarray(0, 400).includes('"type":"user_message"')) {
    const r = parse();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    s.itemPrompts.push({key: null, at: time(r.timestamp), text: typeof p.message === 'string' ? p.message : '', imported: s.imported, project: f.project, inTurn: s.inTurn});
    return;
  }
  if (codexAbort(b, head)) return;
  if (head.includes('"token_usage_record"')) {
    const r = parse();
    const p = r && isRec(r.payload) ? r.payload : null;
    const id = p ? str(p.response_id) : null;
    // The compaction is only priced at the end of the file: capture the request-time model and tier now.
    if (r && p && id && isRec(p.usage) && !s.records.has(id)) s.records.set(id, {at: time(r.timestamp), usage: p.usage, model: b.currentModel, tier: s.tier});
    return;
  }
  if (head.includes('"type":"compacted"')) {
    // The marker carries the whole replacement history; only its own id matters.
    const at = line.lastIndexOf('"compaction_response_id":"');
    if (at >= 0) {
      const start = at + 26, end = line.indexOf(34, start);
      if (end > start) s.compacted.add(line.toString("latin1", start, end));
    }
  }
}

const TOOL_CALL = /"type"\s*:\s*"(?:function_call|custom_tool_call|web_search_call)"/;
const STAMP = /"timestamp":"([^"]{10,40})"/;
function codexAbort(b: Builder, head: string): boolean {
  if (head.includes('"turn_aborted"') && head.includes('"event_msg"')) {
    const at = time(STAMP.exec(head)?.[1]);
    if (at !== null) b.interrupts.push(at);
    return true;
  }
  return false;
}

function finishCodex(b: Builder, s: CodexState): void {
  const f = b.facts;
  // Remote compaction requests: linked to a compacted marker and not already a token_count delta.
  for (const id of s.compacted) {
    const record = s.records.get(id);
    const d = record ? tuple(record.usage) : null;
    if (!record || !d || !(d[0]! || d[1]! || d[2]! || d[3]!)) continue;
    const overlaps = s.deltas.has(d.join(','));
    if (s.compactionDone.has(id)) {
      // A later delta supersedes this cached fact. Re-read to rebuild usage and its time bounds.
      if (overlaps) throw new ResumeMismatch();
      continue;
    }
    if (overlaps) continue;
    s.compactionDone.add(id);
    const fact = codexFact(record.model, record.tier, record.at, d, `codex-compaction:${id}`);
    fact.compaction = true;
    f.usage.push(fact);
    touch(b, record.at);
  }
  // Current Codex marks typed input with item_completed/UserMessage (older: event_msg/user_message);
  // response_item role=user also carries injected context and is only a fallback.
  if (s.mode === 'responses' && s.itemPrompts.length) throw new ResumeMismatch();
  const mode = s.mode ?? (s.itemPrompts.length ? 'items' : s.responsePrompts.length ? 'responses' : null);
  const list = mode === 'items' ? s.itemPrompts : mode === 'responses' ? s.responsePrompts : [];
  s.mode = mode;
  const reason = f.child ? 'subagent_parent_written' : f.automated ? 'programmatic_exec_session' : null;
  const seen = s.seen, base = s.converted;
  s.converted += list.length;
  list.forEach((p, n) => {
    const i = base + n;
    if (p.key) { if (seen.has(p.key)) return; seen.add(p.key); }
    // Lineage-scoped in aggregation (see usage keys); index@time keeps fork tails apart.
    const key = `codex:${p.key ?? `${i}@${p.at ?? ''}`}`;
    if (reason) return addPrompt(b, key, p.at, p.project, 'excluded', reason, '');
    if (p.imported) return addPrompt(b, key, p.at, p.project, 'excluded', 'imported_from_claude_transcript', '');
    const raw = classifyText(p.text);
    const c = raw.kind === 'human' ? classifyText(cleanCodexText(raw.text)) : raw;
    addPrompt(b, key, p.at, p.project, c.kind, c.reason, c.text);
    if (!p.inTurn) f.prompts[f.prompts.length - 1]!.imp = 1;
  });
  // Older rollouts have no task_started at all: replayed history is what precedes the first request,
  // except the prompt that triggered it.
  if (!s.anyTurn) {
    const firstUsage = f.usage.reduce((m, u) => (u.at !== null && u.at < m ? u.at : m), Infinity);
    const before = f.prompts.filter(p => (p.at ?? Infinity) < firstUsage).sort((x, y) => x.at! - y.at!);
    for (const p of f.prompts) delete p.imp;
    for (const p of before.slice(0, -1)) p.imp = 1;
  }
  // Attribute prompts to the models around them, by time.
  const answers = f.usage.filter(u => u.at !== null).sort((x, y) => x.at! - y.at!);
  let j = 0, previous: string | null = null;
  for (const p of [...f.prompts].sort((x, y) => (x.at ?? 0) - (y.at ?? 0))) {
    while (j < answers.length && answers[j]!.at! <= (p.at ?? 0)) previous = answers[j++]!.model;
    p.before = previous; p.beforeProvider = previous ? 'openai' : null;
    p.after = answers[j]?.model ?? null; p.afterProvider = p.after ? 'openai' : null;
  }
}

/* ---------------------------------------------------------------- pi --- */

function piLine(b: Builder, line: Buffer): void {
  let r: Rec;
  try { r = JSON.parse(line.toString('utf8')) as Rec; } catch { b.facts.malformed++; return; }
  if (!isRec(r)) { b.facts.malformed++; return; }
  const f = b.facts, at = time(r.timestamp);
  if (r.type === 'session') {
    f.sessionId = str(r.id) ?? f.sessionId;
    f.project = str(r.cwd);
    // createBranchedSession() copies path entries (same ids and timestamps) under a new header.
    const parent = str(r.parentSession);
    if (parent) { const base = path.basename(parent.replace(/\\/g, '/')).replace(/\.jsonl$/, ''); f.forkedFrom = base.includes('_') ? base.slice(base.lastIndexOf('_') + 1) : base; }
    touch(b, at);
    return;
  }
  if (r.type === 'model_change') {
    b.currentModel = str(r.modelId) ?? b.currentModel;
    b.currentProvider = str(r.provider) ?? b.currentProvider;
    return;
  }
  if (r.type !== 'message' || !isRec(r.message)) return;
  const m = r.message;
  if (m.role === 'assistant' && Array.isArray(m.content)) for (const [i, block] of m.content.entries()) {
    if (isRec(block) && block.type === 'toolCall') recordTool(f, at, str(block.id) ?? (r.id ? r.id + ':' + i : null), block.name);
  }
  if (m.role === 'assistant' && isRec(m.usage)) {
    const u = m.usage;
    const fact: UsageFact = {
      key: `pi:${String(r.id)}@${String(r.timestamp ?? '')}`, at, model: str(m.model) ?? b.currentModel, provider: str(m.provider) ?? b.currentProvider,
      input: int(u.input), output: int(u.output), cacheRead: int(u.cacheRead), cacheWrite: int(u.cacheWrite), cacheWrite1h: 0, reasoning: 0,
    };
    if (fact.input + fact.output + fact.cacheRead + fact.cacheWrite > 0) addUsage(b, fact);
    else answered(b, fact.model, fact.provider);
    if (at !== null) {
      const tools = Array.isArray(m.content) ? m.content.filter(c => isRec(c) && typeof c.type === 'string' && c.type.toLowerCase().includes('tool')).length : 0;
      b.events.push({at, tools, subs: 0, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite)});
    }
    return;
  }
  if (m.role === 'user') {
    const c = classifyText(textOf(m.content));
    addPrompt(b, `pi:${String(r.id)}@${String(r.timestamp ?? '')}`, at, f.project, c.kind, c.reason, c.text);
  }
}

/** Builds usage, prompt and detector facts from the same projection the records reader uses. */
export function grokFacts(s: GrokSession, size: number, mtimeMs: number, options: ExtractOptions): SourceFacts {
  const b = makeBuilder(s.sources[0]!, s.harness, size, mtimeMs);
  const f = b.facts;
  f.sessionId = s.id;
  f.project = s.project;
  f.title = s.title && clean(s.title);
  f.startedAt = s.start;
  f.automated = !!s.automated;
  f.excluded = !!s.excluded;
  f.child = s.parentKind === 'subagent';
  f.parentId = f.child ? s.parent : null;
  f.forkedFrom = s.forksFrom;
  f.grokParent = options.grokParent;
  f.malformed = s.malformed;
  f.grokBilledChildren = s.billedChildren?.map(c => ({id: c.id, from: Date.parse(c.from), through: Date.parse(c.through), billedAt: Date.parse(c.billedAt)}));
  touch(b, time(s.start));
  touch(b, time(s.end));
  const events = [
    ...s.turns.map(t => ({at: time(t.ts), turn: t} as const)),
    ...s.usage.map(u => ({at: time(u.at), usage: u} as const)),
  ].sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || Number('usage' in a) - Number('usage' in b));
  for (const e of events) {
    const at = e.at;
    if ('turn' in e) {
      const t = e.turn;
      if (t.role === 'USER') {
        const c = classifyText(t.text);
        addPrompt(b, t.key, at, f.project, c.kind, c.reason, c.text, t.inherited);
      } else if (t.role === 'TOOL' && at !== null) {
        recordTool(f, at, t.key, t.tool, t.inherited);
        b.events.push({at, tools: 1, subs: 0, weight: 0});
      }
      continue;
    }
    const u = e.usage;
    const model = u.model && clean(u.model);
    const provider = model && /^(?:(?:xai|x-ai)\/)?grok(?:-|$)/i.test(model) ? 'xai' : null;
    const fact: UsageFact = {key: u.key, at, model, provider, input: u.input, output: u.output, cacheRead: u.cacheRead,
      cacheWrite: u.cacheWrite, cacheWrite1h: 0, reasoning: u.reasoning, inferredModel: u.inferredModel,
      reportedCostUsd: u.reportedCostUsd, inherited: u.inherited, aggregateUsage: u.modelCalls !== 1, unlinkedUsage: s.harness === 'grok-cli'};
    // grok-dev records usage before saving the transcript and usually leaves message_seq null.
    if (fact.unlinkedUsage) {
      f.usage.push(fact);
      touch(b, at);
    } else addUsage(b, fact);
    if (at !== null) b.events.push({at, tools: 0, subs: u.source === 'task' ? 1 : 0, weight: usageWeight(u.input, u.output, u.cacheRead, u.cacheWrite)});
  }
  for (const ts of s.spawns ?? []) {
    const at = time(ts);
    if (at !== null) b.events.push({at, tools: 0, subs: 1, weight: 0});
  }
  b.events.sort((a, b) => a.at - b.at);
  finishStory(b, f.harness, options);
  return f;
}

/* ------------------------------------------------------------ driver --- */

const CHUNK = 4 * 1024 * 1024;
/** Lines longer than this are skipped without being materialized. */
const MAX_LINE = 256 * 1024 * 1024;

let sharedBuffer: Buffer | null = null;

/** Files touched within this window keep resume state: they are the ones still being appended to. */
const RESUME_RECENT_MS = 48 * 3_600_000;

/** What an append-only file needs to continue where the last read stopped. Only kept for recently modified files. */
export interface ResumeState {
  /** Byte offset just after the last newline read. */
  offset: number;
  /** sha256 of the 4 KiB before `offset`. */
  tail: string;
  dev: number;
  ino: number;
  model: string | null;
  provider: string | null;
  /** [at, tools, subagents, weight] per assistant event. */
  events: Float64Array;
  interrupts: Float64Array;
  sessions?: string[];
  codex?: Omit<CodexState, 'itemPrompts' | 'responsePrompts'>;
}

/**
 * Reads one file once, in large chunks, and returns its facts. With
 * `previous` (facts of an earlier read that carry resume state) only the bytes
 * appended since are parsed; ResumeMismatch is thrown when the file is not
 * the same append-only file any more.
 */
export function extractFile(file: string, requested: NativeHarness | 'auto', options: ExtractOptions = {}, previous?: SourceFacts): SourceFacts {
  if (requested === 'grok') {
    const stat = grokBuildStat(file);
    const session = stat && readGrokBuild(file, options.grokParent, false);
    if (!session || !stat) throw new Error('grok_transcript_unreadable');
    return grokFacts(session, stat.size, stat.mtimeMs, options);
  }
  const fd = fs.openSync(file, 'r');
  let zst: ZstdStream | null = null;
  try {
    const stat = fs.fstatSync(fd);
    // Compressed rollouts (Codex `.jsonl.zst`) are decompressed as a stream, chunk by chunk (never whole:
    // they reach hundreds of MB); they are final, never resumed.
    const hashes = options.checks?.length ? new StreamHashes(options.checks) : null;
    zst = isZstd(fd) ? zstdStream(fd, file, hashes) : null;
    const harness = requested === 'auto' ? sniffHarness(zst ? zst.peek(64 * 1024) : headBytes(fd, 64 * 1024)) : requested;
    if (!harness) throw new Error('unrecognised_archive_source');
    if (zst && previous) throw new ResumeMismatch();
    let b = makeBuilder(file, harness, stat.size, stat.mtimeMs);
    if (options.archive) b.facts.archived = true;
    let codex = newCodexState();
    let position = 0, firstNew = 0;
    const subagent = file.includes(SUBAGENT_DIR), sessions = new Set<string>();
    if (previous) {
      const r = previous.resume;
      if (!r || previous.excluded || r.dev !== stat.dev || r.ino !== stat.ino || r.offset > stat.size || r.offset < 1 || tailHash(fd, r.offset) !== r.tail) throw new ResumeMismatch();
      const nl = Buffer.alloc(1);
      fs.readSync(fd, nl, 0, 1, r.offset - 1);
      if (nl[0] !== 10) throw new ResumeMismatch();
      b = resumeBuilder(previous, r, stat);
      if (r.codex) codex = {...structuredClone(r.codex), itemPrompts: [], responsePrompts: []};
      for (const sid of r.sessions ?? []) sessions.add(sid);
      position = r.offset;
      firstNew = b.facts.prompts.length;
    }
    const archive = !!options.archive;
    const onLine = harness === 'claude' ? (bytes: Buffer, start: number, end: number) => claudeLine(b, bytes.subarray(start, end), subagent, sessions, archive)
      : harness === 'codex' ? (bytes: Buffer, start: number, end: number) => codexLine(b, bytes, start, end, codex)
      : (bytes: Buffer, start: number, end: number) => piLine(b, bytes.subarray(start, end));
    // One read buffer per thread, reused across files (it only grows for very long lines).
    let buffer = sharedBuffer ??= Buffer.allocUnsafe(CHUNK);
    let filled = 0, skipping = false, base = position, endsWithNewline = true;
    for (;;) {
      if (filled === buffer.length) {
        // A line longer than the buffer: drop it unread unless its head says we need it.
        if (harness === 'codex' && !codexWanted(buffer.toString('latin1', 0, Math.min(filled, 400)), codex.lineNo)) { codexAbort(b, buffer.toString('latin1', 0, Math.min(filled, 400))); skipping = true; base += filled; filled = 0; codex.lineNo++; }
        else if (buffer.length >= MAX_LINE) { skipping = true; base += filled; filled = 0; b.facts.malformed++; }
        else { const bigger = Buffer.allocUnsafe(buffer.length * 2); buffer.copy(bigger, 0, 0, filled); buffer = bigger; if (bigger.length <= 4 * CHUNK) sharedBuffer = bigger; }
      }
      const n = zst ? zst.read(buffer, filled, buffer.length - filled) : fs.readSync(fd, buffer, filled, buffer.length - filled, previous ? position : null);
      position += n;
      const end = filled + n;
      const bytes = end === buffer.length ? buffer : buffer.subarray(0, end);
      let start = 0;
      for (;;) {
        const nl = bytes.indexOf(10, start);
        if (nl < 0) break;
        if (skipping) skipping = false;
        else if (nl > start) onLine(buffer, start, nl);
        start = nl + 1;
      }
      if (n === 0) {
        if (start < end) { endsWithNewline = false; if (!skipping) onLine(buffer, start, end); }
        base += start;
        break;
      }
      buffer.copyWithin(0, start, end);
      base += start;
      filled = end - start;
    }
    if (harness === 'codex') finishCodex(b, codex);
    if (hashes) b.facts.copyHashes = hashes.result();
    if (harness === 'claude' && !subagent && sessions.size) b.facts.sessionIds = [...sessions];
    b.facts.size = stat.size;
    b.facts.mtimeMs = stat.mtimeMs;
    finishStory(b, harness, options, firstNew);
    delete b.facts.resume;
    if (!zst && !options.archive && endsWithNewline && !b.facts.excluded && Date.now() - stat.mtimeMs < RESUME_RECENT_MS) {
      const events = new Float64Array(b.events.length * 4);
      b.events.forEach((e, i) => { events[i * 4] = e.at; events[i * 4 + 1] = e.tools; events[i * 4 + 2] = e.subs; events[i * 4 + 3] = e.weight; });
      const {itemPrompts: _items, responsePrompts: _responses, ...codexState} = codex;
      b.facts.resume = {offset: base, tail: tailHash(fd, base), dev: stat.dev, ino: stat.ino, model: b.currentModel, provider: b.currentProvider,
        events, interrupts: Float64Array.from(b.interrupts), ...(sessions.size ? {sessions: [...sessions]} : {}), ...(harness === 'codex' ? {codex: codexState} : {})};
    }
    return b.facts;
  } finally {
    zst?.close();
    fs.closeSync(fd);
  }
}

const ZSTD_MAGIC = 0xfd2fb528;
export function headBytes(fd: number, max: number): Buffer {
  const buffer = Buffer.alloc(max);
  const n = fs.readSync(fd, buffer, 0, max, 0);
  return buffer.subarray(0, n);
}
export function isZstd(fd: number): boolean {
  const head = headBytes(fd, 4);
  return head.length === 4 && head.readUInt32LE(0) === ZSTD_MAGIC;
}
type ZlibWithZstd = typeof zlib & {zstdDecompressSync?: (buffer: Buffer) => Buffer; ZstdDecompress?: new () => ZstdEngine};
/**
 * The native handle of a zlib engine, driven synchronously the way zlib's own *Sync helpers drive it
 * (lib/zlib.js processChunkSync), but kept open across input chunks. Feature-detected: without it,
 * the file is decompressed whole.
 */
interface ZstdEngine {
  _handle?: {writeSync?: (flush: number, input: Buffer, inOff: number, inLen: number, out: Buffer, outOff: number, outLen: number) => void} | null;
  _writeState?: Uint32Array;
  destroyed: boolean;
  on(event: 'error', listener: () => void): unknown;
  close(): void;
}
const ZSTD_INPUT = 1024 * 1024;

/** Sequential reader over the decompressed bytes of a zstd file. */
export interface ZstdStream {
  read(target: Buffer, offset: number, length: number): number;
  /** Up to `max` leading decompressed bytes, without consuming them. */
  peek(max: number): Buffer;
  close(): void;
}

/** Drive the native decoder directly into the caller's buffer. */
function chunkedZstd(fd: number): Pick<ZstdStream, 'read' | 'close'> | null {
  const Engine = (zlib as ZlibWithZstd).ZstdDecompress;
  if (zstdMode !== 'node' || !Engine) return null;
  let engine: ZstdEngine;
  try { engine = new Engine(); } catch { return null; }
  const handle = engine._handle, state = engine._writeState;
  if (!handle || typeof handle.writeSync !== 'function' || !(state instanceof Uint32Array)) { engine.close(); return null; }
  engine.on('error', () => { /* reported through `destroyed` below */ });
  const flush = zlib.constants.ZSTD_e_continue;
  const input = Buffer.allocUnsafe(ZSTD_INPUT);
  let inOffset = 0, available = 0, drain = false, atEnd = false, closed = false;
  return {
    read(target, offset, length) {
      let written = 0;
      while (!closed && !atEnd && written < length) {
        if (!available && !drain) {
          inOffset = 0;
          available = fs.readSync(fd, input, 0, input.length, null);
          // As with zstdDecompressSync, a truncated frame keeps what was decoded.
          if (!available) { atEnd = true; break; }
        }
        const remaining = length - written;
        handle.writeSync!(flush, input, inOffset, available, target, offset + written, remaining);
        if (engine.destroyed) throw new Error('zstd_corrupt');
        inOffset += available - state[1]!;
        available = state[1]!;
        written += remaining - state[0]!;
        // A full output buffer may leave bytes to drain even when all input was consumed.
        drain = state[0] === 0;
      }
      return written;
    },
    close() {
      if (!closed) engine.close();
      closed = true;
    },
  };
}

/**
 * Streams a zstd file's decompressed bytes with bounded memory (1 MB of input per step). Falls back
 * to whole-file decompression (zstd CLI, or a Node without the chunked engine).
 */
export function zstdStream(fd: number, file: string, hashes: StreamHashes | null): ZstdStream {
  zstdMode ??= zstdSupport();
  const engine = chunkedZstd(fd);
  let pending = Buffer.alloc(0);
  let full: Buffer | null = null, position = 0;
  const decode = (target: Buffer, offset: number, length: number): number => {
    let n: number;
    if (engine) n = engine.read(target, offset, length);
    else {
      full ??= decompressZstd(file);
      n = full.copy(target, offset, position, position + length);
      position += n;
    }
    if (hashes && n) hashes.push(target.subarray(offset, offset + n));
    return n;
  };
  return {
    read(target, offset, length) {
      const n = pending.length ? pending.copy(target, offset, 0, length) : 0;
      if (n) pending = pending.subarray(n);
      return n === length ? n : n + decode(target, offset + n, length - n);
    },
    peek(max) {
      if (pending.length < max) {
        const target = Buffer.allocUnsafe(max);
        const offset = pending.copy(target);
        pending = target.subarray(0, offset + decode(target, offset, max - offset));
      }
      return pending.subarray(0, max);
    },
    close() { engine?.close(); },
  };
}
/** Node ≥22.15 has zstd built in; otherwise the `zstd` CLI; otherwise a visible gap code. */
export function zstdSupport(): 'node' | 'cli' | null {
  if (typeof (zlib as ZlibWithZstd).zstdDecompressSync === 'function') return 'node';
  try { execFileSync('zstd', ['--version'], {stdio: 'ignore', timeout: 5000}); return 'cli'; } catch { return null; }
}
let zstdMode: ReturnType<typeof zstdSupport> | undefined;
export function decompressZstd(file: string): Buffer {
  zstdMode ??= zstdSupport();
  if (zstdMode === 'node') {
    try { return (zlib as ZlibWithZstd).zstdDecompressSync!(fs.readFileSync(file)); } catch { throw new Error('zstd_corrupt'); }
  }
  if (zstdMode === 'cli') {
    try { return execFileSync('zstd', ['-dcq', '--', file], {maxBuffer: 2 ** 32, stdio: ['ignore', 'pipe', 'ignore']}); } catch { throw new Error('zstd_corrupt'); }
  }
  throw new Error('zstd_unsupported');
}
/** Harness of an archived copy from its first records; null when unrecognised. */
export function sniffHarness(head: Buffer): NativeHarness | null {
  const firstEnd = head.indexOf(10);
  const first = head.toString('utf8', 0, Math.min(firstEnd < 0 ? head.length : firstEnd, 4096));
  if (first.includes('"session_meta"')) return 'codex';
  if (/"type"\s*:\s*"session"/.test(first) && !first.includes('"sessionId"')) return 'pi';
  const text = head.toString('latin1');
  if (text.includes('"sessionId"') && /"type"\s*:\s*"(?:user|assistant|summary|system)"/.test(text)) return 'claude';
  return null;
}

/** A builder positioned where `previous` stopped: copies of its lists, pending prompts and events. */
function resumeBuilder(previous: SourceFacts, r: ResumeState, stat: fs.Stats): Builder {
  const facts: SourceFacts = {...previous, size: stat.size, mtimeMs: stat.mtimeMs, usage: [...previous.usage], prompts: previous.prompts.map(p => ({...p})),
    ...(previous.sessionIds ? {sessionIds: [...previous.sessionIds]} : {}),
    ...(previous.story ? {story: {vocab: null, topics: null}} : {})};
  if (previous.toolCalls) facts.toolCalls = [...previous.toolCalls];
  delete facts.resume;
  const b = makeBuilder(previous.file, previous.harness as NativeHarness, stat.size, stat.mtimeMs);
  b.facts = facts;
  b.currentModel = r.model; b.currentProvider = r.provider;
  for (const p of facts.prompts) b.seenPrompts.add(p.key);
  // Prompts after the last answer still wait for the model that answers them.
  for (let i = facts.prompts.length - 1; i >= 0; i--) { const p = facts.prompts[i]!; if (p.kind !== 'human') continue; if (p.after !== null) break; b.pending.unshift(p); }
  for (let i = 0; i < r.events.length; i += 4) b.events.push({at: r.events[i]!, tools: r.events[i + 1]!, subs: r.events[i + 2]!, weight: r.events[i + 3]!});
  b.interrupts.push(...r.interrupts);
  return b;
}

function finishStory(b: Builder, harness: AuditHarness, options: ExtractOptions, from = 0): void {
  const f = b.facts;
  f.tz = options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (f.excluded) { delete f.toolCalls; for (const p of f.prompts) { p.text = ''; delete p.f; delete p.lex; delete p.q; delete p.excerpt; delete p.exw; } delete f.story; return; }
  // Claude's typed text lives in history.jsonl; its transcripts expand pastes inline.
  f.story = deriveStory(f.prompts, b.events, b.interrupts, {typed: false, counters: harness !== 'claude' && !f.child, timezone: f.tz, from, previous: f.story});
}

/** Story fields for facts built outside `extractFile` (OpenCode). */
export function finishExternalFacts(facts: SourceFacts, options: ExtractOptions = {}): SourceFacts {
  const b = makeBuilder(facts.file, 'pi', facts.size, facts.mtimeMs);
  b.facts = facts;
  finishStory(b, facts.harness, options);
  return facts;
}

/** Drops prompt text (story features and lexical data stay). Used before facts leave a worker or enter the cache. */
export function stripText(facts: SourceFacts): SourceFacts {
  for (const p of facts.prompts) p.text = '';
  return facts;
}

/* ------------------------------------------------- Claude history.jsonl --- */

export interface HistoryEntry {
  sessionId: string | null;
  at: number | null;
  project: string | null;
  kind: PromptKind;
  reason?: string;
  /** Empty once stripped (cache); story fields below stay. */
  text: string;
  /** The user pasted content into this prompt. */
  paste?: boolean;
  f?: PromptFeatures;
  lex?: AuditPromptLex;
  /** Safe quote candidate (history prompts are short typed text; ≤90 chars, masked). */
  q?: string;
  excerpt?: string;
  /** The excerpt was withheld for a sensitive topic. */
  exw?: 1;
  /** Inherited from a Grok fork ancestor. */
  inherited?: boolean;
}

/** Story word counters of history.jsonl, per Claude session, keyed by local date ('' = undated). */
export interface HistoryCounters {project: string | null; vocab: Map<string, Map<string, number>>; topics: Map<string, {night: number; day: number; words: Map<string, [number, number]>}>}

export interface HistoryData {
  entries: HistoryEntry[];
  /** Per session id ('' when missing). */
  counters: Map<string, HistoryCounters>;
  /** sha256 of the 4 KiB before the end of what was read (append-only resume check). */
  tail?: string;
  /** Lines appended since the previous run were parsed alone (diagnostics). */
  resumed?: boolean;
  /** Bytes parsed (whole lines). */
  bytes?: number;
}

/** sha256 of the `TAIL` bytes before `offset`. */
export function tailHash(fd: number, offset: number): string {
  const start = Math.max(0, offset - TAIL), buffer = Buffer.alloc(offset - start);
  let read = 0;
  while (read < buffer.length) { const n = fs.readSync(fd, buffer, read, buffer.length - read, start + read); if (!n) break; read += n; }
  return createHash('sha256').update(buffer.subarray(0, read)).digest('hex');
}
const TAIL = 4096;

/**
 * Reads history.jsonl; when `previous` covers a prefix of the file (same
 * bytes before its end, ending on a newline) only the appended tail is parsed.
 */
export function readHistory(file: string, options: ExtractOptions, previous: {data: HistoryData; size: number} | null): HistoryData {
  let fd: number;
  try { fd = fs.openSync(file, 'r'); } catch { return {entries: [], counters: new Map()}; }
  try {
    const size = fs.fstatSync(fd).size;
    if (previous && previous.data.tail && previous.size <= size && tailHash(fd, previous.size) === previous.data.tail) {
      const last = Buffer.alloc(1);
      fs.readSync(fd, last, 0, 1, previous.size - 1);
      if (last[0] === 10) {
        const tail = Buffer.alloc(size - previous.size);
        let read = 0;
        while (read < tail.length) { const n = fs.readSync(fd, tail, read, tail.length - read, previous.size + read); if (!n) break; read += n; }
        // Only whole lines: an unfinished last line is left for the next run.
        const end = tail.lastIndexOf(10, read - 1) + 1;
        const data = parseHistory(tail.toString('utf8', 0, end), options, {entries: [...previous.data.entries], counters: previous.data.counters});
        data.tail = tailHash(fd, previous.size + end);
        data.bytes = previous.size + end;
        data.resumed = true;
        return data;
      }
    }
    const raw = Buffer.alloc(size);
    let read = 0;
    while (read < size) { const n = fs.readSync(fd, raw, read, size - read, read); if (!n) break; read += n; }
    const end = raw.lastIndexOf(10, read - 1) + 1;
    const data = parseHistory(raw.toString('utf8', 0, end), options);
    data.tail = tailHash(fd, end);
    data.bytes = end;
    return data;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * `~/.claude/history.jsonl` is Claude Code's log of what the user typed. It
 * gives sessions whose transcript is gone, and the typed text (without
 * expanded pastes) of live ones. `display` starting with `/` is a slash
 * command. The shared user-role classifier handles injected text.
 */
export function extractHistory(file: string, options: ExtractOptions = {}): HistoryEntry[] {
  let raw: string;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return parseHistory(raw, options).entries;
}

/** Parses history lines into entries (with story features) and appends to `into`. */
export function parseHistory(raw: string, options: ExtractOptions = {}, into: HistoryData = {entries: [], counters: new Map()}): HistoryData {
  const clock = localClock(options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  for (const line of raw.split('\n')) {
    if (!line) continue;
    let r: Rec;
    try { r = JSON.parse(line) as Rec; } catch { continue; }
    if (!isRec(r)) continue;
    const display = typeof r.display === 'string' ? r.display.trim() : '';
    if (!display) continue;
    const classified = classifyText(display);
    const kind = display.startsWith('/') ? 'command' : classified.kind;
    const text = kind === 'human' ? clean(classified.text.slice(0, MAX_PROMPT_CHARS)) : '';
    const entry: HistoryEntry = {sessionId: str(r.sessionId), at: time(r.timestamp), project: str(r.project), kind, text, ...(classified.reason ? {reason: classified.reason} : {})};
    if (kind === 'human') {
      const pasted = isRec(r.pastedContents) && Object.keys(r.pastedContents).length > 0;
      if (pasted) entry.paste = true;
      entry.f = featurize({text, typed: true, hasPaste: pasted});
      const lex = promptLex(text, []);
      if (lex) entry.lex = lex;
      const sensitive = hasSensitiveTopic(classified.text);
      const q = sensitive ? null : safeQuote(text, 90);
      if (q) entry.q = q;
      const excerpt = sensitive ? {quote: null, withheld: true} : excerptOf(text);
      if (excerpt.quote) entry.excerpt = excerpt.quote;
      if (excerpt.withheld) entry.exw = 1;
      const key = entry.sessionId ?? '';
      let c = into.counters.get(key);
      if (!c) { c = {project: entry.project, vocab: new Map(), topics: new Map()}; into.counters.set(key, c); }
      const local = entry.at !== null ? clock(entry.at) : null;
      const date = local?.day ?? '';
      let v = c.vocab.get(date);
      if (!v) { v = new Map(); c.vocab.set(date, v); }
      for (const w of vocabularyWords(text)) v.set(w, (v.get(w) ?? 0) + 1);
      if (local) {
        const {hour} = local;
        const slot = hour < 5 ? 0 : hour >= 9 && hour < 19 ? 1 : -1;
        if (slot >= 0) {
          let bag = c.topics.get(date);
          if (!bag) { bag = {night: 0, day: 0, words: new Map()}; c.topics.set(date, bag); }
          if (slot === 0) bag.night++; else bag.day++;
          for (const w of topicWords(text)) { let n = bag.words.get(w); if (!n) { n = [0, 0]; bag.words.set(w, n); } n[slot as 0 | 1]++; }
        }
      }
    }
    into.entries.push(entry);
  }
  return into;
}
