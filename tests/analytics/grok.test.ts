import fs from 'node:fs';
import path from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createAuditSession} from '../../packages/core/src/analytics/index.js';
import {extractFile} from '../../packages/core/src/analytics/extract.js';
import {PriceBook, usageCost} from '../../packages/core/src/analytics/pricing.js';
import {openDatabase} from '../../packages/core/src/sqlite-driver.js';
import {POTSHERD_CARD_MARKER} from '../../packages/core/src/markers.js';
import {discover} from '../../packages/core/src/sources/discover.js';
import {grokRoots} from '../../packages/core/src/sources/grok.js';
import {sourceId} from '../../packages/core/src/sources/identity.js';
import {writeForgetList} from '../../packages/core/src/sources/policy.js';
import {Engine} from '../../packages/core/src/records/engine.js';
import {syncRecords} from '../../packages/core/src/records/sync.js';
import {wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {at, cleanup, home, run} from './v19-helpers.js';

const ROOT = '12345678-0000-4000-8000-000000000001';
const FORK = '12345678-0000-4000-8000-000000000002';
const CHILD = '12345678-0000-4000-8000-000000000003';
const CLI = 'a32bef127850';
const PROJECT = '/demo/grok-fixtures';
const secret = 'ghp_012345678901234567890123456789012345';
const text = (value: string) => ({type: 'text', text: value});
const user = (value: string, promptIndex = 0) => ({sessionUpdate: 'user_message_chunk', _meta: {promptIndex}, content: text(value)});
const reply = (value: string) => ({sessionUpdate: 'agent_message_chunk', content: text(value)});
const complete = (prompt_id: string, usage: unknown, stop_reason = 'end_turn') => ({sessionUpdate: 'turn_completed', prompt_id, stop_reason, usage});
const usage = (model: string, inputTokens: number, outputTokens: number, cachedReadTokens = 0, modelCalls = 1) => ({
  inputTokens, outputTokens, cachedReadTokens, numTurns: modelCalls, modelUsage: {
    [model]: {inputTokens, outputTokens, cachedReadTokens, modelCalls},
  },
});
function acp(sessionId: string, counter: number, minute: number, update: object, custom = false) {
  const ms = Date.parse(at(minute));
  return {timestamp: ms / 1000, method: custom ? '_x.ai/session/update' : 'session/update',
    params: {sessionId, _meta: {eventId: `${sessionId}-${counter}`, agentTimestampMs: ms}, update}};
}
function setup() {
  const f = home();
  const grokDir = path.join(f.dirs.root, 'official');
  const grokCliDir = path.join(f.dirs.root, 'community');
  const recordsDir = path.join(f.dirs.root, 'records');
  fs.mkdirSync(grokCliDir);
  const options = {...f.options, grokDir, grokCliDir, harnesses: ['grok', 'grok-cli'] as const};
  const sync = {...options, recordsDir, slopieDir: f.dirs.potsherd};
  const build = (sid: string, events: unknown[], meta: object = {}, project = PROJECT) => {
    const file = f.write(path.join(grokDir, 'sessions', encodeURIComponent(project), sid, 'updates.jsonl'), events);
    fs.writeFileSync(path.join(path.dirname(file), 'summary.json'), JSON.stringify({info: {id: sid, cwd: project},
      created_at: at(0), updated_at: at(7), current_model_id: 'grok-4.6', ...meta}));
    return file;
  };
  return {...f, grokDir, grokCliDir, recordsDir, options, sync, build};
}
type Fixture = ReturnType<typeof setup>;

/** Tables and wire parts from grok-dev 1.1.7's migrations and transcript writer. */
function community(f: Fixture) {
  const file = path.join(f.grokCliDir, 'grok.db');
  const db = openDatabase(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, model TEXT, cwd_at_start TEXT, cwd_last TEXT, created_at TEXT, updated_at TEXT) STRICT;
    CREATE TABLE messages (session_id TEXT, seq INTEGER, role TEXT, message_json TEXT, created_at TEXT, PRIMARY KEY (session_id, seq)) STRICT;
    CREATE TABLE usage_events (id INTEGER PRIMARY KEY, session_id TEXT, message_seq INTEGER, source TEXT, model TEXT,
      input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER, cost_micros INTEGER, created_at TEXT) STRICT;
  `);
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)').run(CLI, 'Puffin example', 'grok-code-fast-1', PROJECT, '/demo/other-dir', at(0), at(5));
  const msgs = [
    {role: 'system', content: 'Hidden setup prompt'},
    {role: 'user', content: [text('Please inspect the puffin ledger.')]},
    {role: 'assistant', content: [{type: 'tool-call', toolCallId: 'read-1', toolName: 'view_file', input: {file: 'ledger.txt'}}]},
    {role: 'tool', content: [{type: 'tool-result', toolCallId: 'read-1', toolName: 'view_file', output: {type: 'text', value: 'puffin ledger found'}}]},
    {role: 'assistant', content: [text('The puffin ledger balances.')]},
    {role: 'assistant', raw: '{incomplete'},
  ];
  msgs.forEach((m, n) => db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?, ?)').run(CLI, n + 1, m.role, m.raw ?? JSON.stringify(m), at(5)));
  db.prepare('INSERT INTO usage_events VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)').run(1, CLI, 'message', 'grok-code-fast-1', 1_000_000, 100_000, 1_100_000, 0, at(4));
  return {file, db};
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Grok history', () => {
  it('discovers only the documented session files and honours GROK_HOME without applying XDG to either tool', () => {
    const f = setup();
    const file = f.build(ROOT, [acp(ROOT, 1, 0, user('Inspect the heron report'))]);
    fs.writeFileSync(path.join(path.dirname(file), 'chat_history.jsonl'), '[]\n');
    fs.writeFileSync(path.join(f.grokDir, 'sessions', 'session_search.sqlite'), 'not a transcript');
    const {db} = community(f);
    try {
      const found = discover(f.options.harnesses, f.options);
      expect(found.jobs.map(j => [j.harness, j.file])).toEqual([['grok', file]]);
      expect(found.grokCliDatabases).toEqual([path.join(f.grokCliDir, 'grok.db')]);
      const fakeHome = path.join(f.dirs.root, 'fake-home');
      const roots = grokRoots({}, {GROK_HOME: f.grokDir, XDG_DATA_HOME: '/unrelated'}, fakeHome);
      expect(roots).toEqual({build: path.join(f.grokDir, 'sessions'), cli: path.join(fakeHome, '.grok', 'grok.db')});
    } finally { db.close(); }
  });

  it('counts chunks, days, cache buckets, reasoning, priced model usage and story facts through audit and Wrapped', async () => {
    const f = setup();
    const modelUsage = {...usage('grok-4.7', 200_000, 100_000, 100_000),
      modelUsage: {'grok-4.7': {inputTokens: 200_000, outputTokens: 100_000, cachedReadTokens: 100_000, reasoningTokens: 2_000, modelCalls: 1}}};
    const one = acp(ROOT, 1, 0, user('Please inspect the '));
    f.build(ROOT, [one, one, acp(ROOT, 2, 0, user('heron ledger.')), acp(ROOT, 3, 1, reply('Looking now.')),
      acp(ROOT, 4, 2, {sessionUpdate: 'tool_call', toolCallId: 'call-a', title: 'Read ledger', kind: 'read'}),
      acp(ROOT, 5, 3, complete('prompt-1', modelUsage), true)]);
    const {db} = community(f);
    try {
      const s = await run(f.options);
      expect(s.metrics.humanPrompts.value).toBe(2);
      expect(s.metrics.conversations.value).toBe(2);
      expect(s.usage).toMatchObject({inputTokens: 1_100_000, cacheTokens: 100_000, outputTokens: 200_000, reasoningTokens: 2_000});
      expect(s.usage.costUsd).toBeCloseTo(2.05, 8);
      expect(s.launch?.facts?.models.map(m => m.model).sort()).toEqual(['grok-4.7', 'grok-code-fast-1']);
      expect(s.launch?.story?.totals).toMatchObject({activeDays: 1, prompts: 2, sessions: 2});
      expect(wrappedModel(s).sourceNames).toEqual(['Grok Build', 'Grok CLI']);
    } finally { db.close(); }
  });

  it('deduplicates a fork’s rewritten JSONL envelope and records only new fork turns', async () => {
    const f = setup();
    const original = [acp(ROOT, 1, 0, user('Investigate the heron ledger.')), acp(ROOT, 2, 1, reply('Examined.')),
      acp(ROOT, 3, 2, complete('prompt-1', usage('grok-4.7', 100, 10)), true)];
    f.build(ROOT, original);
    f.build(FORK, [
      ...original.map(e => ({...e, timestamp: Date.parse(at(4)) / 1000, params: {...e.params, sessionId: FORK}})),
      acp(FORK, 1, 5, user('Please check the egret ledger.', 1)),
      acp(FORK, 2, 6, complete('prompt-1', usage('grok-4.7', 100, 10)), true),
    ], {session_kind: 'fork', parent_session_id: ROOT, created_at: at(4), forked_at: at(4)});
    const s = await run(f.options);
    expect(s.usage.inputTokens).toBe(200);
    expect(s.metrics.humanPrompts.value).toBe(2);
    await syncRecords(f.sync);
    const engine = new Engine(f.recordsDir, 'cli');
    try {
      expect(engine.search({query: 'heron ledger', harness: 'grok'})).toContain(ROOT);
      const forkHits = engine.grep({session: FORK, pattern: 'heron ledger'});
      expect(forkHits).toContain('0 matches');
      expect(engine.read({session: `grok:${FORK}`})).toContain('egret ledger');
      expect(engine.read({session: FORK})).toContain(`fork of ${ROOT}`);
    } finally { engine.close(); }
    vi.stubEnv('SLOPIE_DIR', f.dirs.potsherd);
    writeForgetList([{sourceId: sourceId('grok', ROOT)}], f.dirs.potsherd);
    const afterForget = await run(f.options);
    expect(afterForget.metrics.humanPrompts.value).toBe(1);
    expect(afterForget.usage.inputTokens).toBe(100);
  });

  it('counts linked subagents, excludes their relay prompts, and counts inclusive parent usage once', async () => {
    const f = setup();
    const parent = f.build(ROOT, [
      acp(ROOT, 1, 0, user('Please inspect the tern ledger.')),
      acp(ROOT, 2, 1, {sessionUpdate: 'subagent_spawned', child_session_id: CHILD, parent_session_id: ROOT, parent_prompt_id: 'prompt-1'}, true),
      acp(ROOT, 3, 4, {sessionUpdate: 'subagent_finished', child_session_id: CHILD, status: 'completed'}, true),
      acp(ROOT, 4, 5, complete('prompt-1', usage('grok-4.7', 200, 20, 0, 2)), true),
    ]);
    const meta = path.join(path.dirname(parent), 'subagents', CHILD);
    fs.mkdirSync(meta, {recursive: true});
    fs.writeFileSync(path.join(meta, 'meta.json'), JSON.stringify({parent_session_id: ROOT, child_session_id: CHILD}));
    f.build(CHILD, [acp(CHILD, 1, 2, user('Review delegated details')), acp(CHILD, 2, 3, complete('child-prompt', usage('grok-4.7', 100, 10)), true)], {session_kind: 'subagent'});
    const s = await run({...f.options, since: at(0), until: at(8)});
    expect(s.metrics.linkedChildren.value).toBe(1);
    expect(s.metrics.humanPrompts.value).toBe(1);
    expect(s.usage.inputTokens).toBe(200);
    expect(s.launch?.story?.totals.subagents).toBe(1);
    const synced = await syncRecords(f.sync);
    expect(synced.subagents).toBe(1);
  });

  it('syncs and searches both stores with redaction while leaving transcript and WAL bytes untouched', async () => {
    const f = setup();
    const file = f.build(ROOT, [
      acp(ROOT, 1, 0, user('Find the heron checksum ')),
      acp(ROOT, 2, 0, user(secret.slice(0, 12))),
      acp(ROOT, 3, 0, user(secret.slice(12))),
      acp(ROOT, 4, 1, reply('The checksum is synthetic.')),
      acp(ROOT, 5, 2, {sessionUpdate: 'tool_call', toolCallId: 'call-a', title: 'Read ledger', rawInput: {path: 'heron.txt'}}),
      acp(ROOT, 6, 3, {sessionUpdate: 'tool_call_update', toolCallId: 'call-a', status: 'completed', rawOutput: 'heron result'}),
    ]);
    const {file: dbFile, db} = community(f);
    try {
      const immutable = [file, dbFile, dbFile + '-wal', dbFile + '-shm'].map(p => [p, fs.readFileSync(p)] as const);
      const result = await syncRecords(f.sync);
      expect(result.errors).toEqual([]);
      expect(result.byHarness).toMatchObject({grok: 1, 'grok-cli': 1});
      expect(await syncRecords(f.sync)).toMatchObject({written: 0, parsed: 0});
      const engine = new Engine(f.recordsDir, 'cli');
      try {
        expect(engine.search({query: 'heron checksum', harness: 'grok'})).toContain(ROOT);
        const record = engine.read({session: ROOT});
        expect(record).toContain('[REDACTED:');
        expect(record).not.toContain(secret);
        expect(record).toContain('heron result');
        expect(engine.search({query: 'puffin ledger', harness: 'grok-cli'})).toContain(CLI);
        expect(engine.grep({session: `grok-cli:${CLI}`, pattern: 'puffin ledger found'})).toContain('view_file');
        expect(engine.read({session: CLI})).not.toContain('Hidden setup prompt');
      } finally { engine.close(); }
      const audit = createAuditSession(f.options);
      try {
        const s = await audit.run();
        const conv = s.conversations.find(c => c.harness === 'grok-cli')!;
        const details = await audit.prompts(conv.id);
        expect(JSON.stringify(details)).toContain('puffin ledger');
      } finally { audit.dispose(); }
      for (const [p, bytes] of immutable) expect(fs.readFileSync(p).equals(bytes)).toBe(true);
      writeForgetList([{sourceId: sourceId('grok', ROOT)}], f.dirs.potsherd);
      expect((await syncRecords(f.sync)).byHarness.grok).toBeUndefined();
    } finally { db.close(); }
  });

  it('removes opted-out sessions from both records and audit, including markers split across Grok Build chunks', async () => {
    const f = setup();
    const events = [acp(ROOT, 1, 0, user('Inspect the opt-out fixture.')), acp(ROOT, 2, 1, complete('p1', usage('grok-4.7', 100, 10)), true)];
    const file = f.build(ROOT, events);
    const {db} = community(f);
    try {
      expect((await syncRecords(f.sync)).sessions).toBe(2);
      const marker = POTSHERD_CARD_MARKER;
      fs.appendFileSync(file, [acp(ROOT, 3, 2, user(marker.slice(0, 20), 1)), acp(ROOT, 4, 2, user(marker.slice(20), 1))]
        .map(e => JSON.stringify(e) + '\n').join(''));
      db.prepare("UPDATE messages SET message_json = ? WHERE role='user'").run(JSON.stringify({role: 'user', content: marker}));
      const snapshot = await run(f.options);
      expect(snapshot.metrics.humanPrompts.value).toBe(0);
      expect(snapshot.usage.inputTokens).toBe(0);
      expect(await syncRecords(f.sync)).toMatchObject({sessions: 0, removed: 2});
      expect((await syncRecords(f.sync)).sessions).toBe(0);
    } finally { db.close(); }
  });

  it('survives a torn JSONL record, a corrupt database, and legacy ACP update lines', async () => {
    const f = setup();
    const file = f.build(ROOT, [
      {sessionId: ROOT, timestamp: Date.parse(at(1)) / 1000, update: user('Please inspect the legacy plan.')},
      '{"method":',
      acp(ROOT, 2, 2, reply('A later record survived.')),
    ]);
    fs.appendFileSync(file, '{"params":');
    fs.writeFileSync(path.join(f.grokCliDir, 'grok.db'), 'corrupt database');
    const facts = extractFile(file, 'grok', {timezone: 'UTC'});
    expect(facts.malformed).toBe(2);
    expect(facts.prompts).toHaveLength(1);
    const s = await run(f.options);
    expect(s.metrics.humanPrompts.value).toBe(1);
    expect(s.coverage.gapCodes).toContain('grok_cli_database_unreadable');
    const sync = await syncRecords(f.sync);
    expect(sync.byHarness.grok).toBe(1);
    expect(sync.errors).toContain('grok_cli_database_unreadable');
  });

  it('uses sourced cached-input and long-context rates, without assigning a family price to an unknown Grok id', () => {
    const book = new PriceBook();
    const u = {key: null, at: null, model: null, provider: 'xai', input: 100_000, output: 100_000, cacheRead: 100_000, cacheWrite: 0, cacheWrite1h: 0, reasoning: 0};
    expect(usageCost(u, book.lookup('xai/grok-4.7')!)).toBeCloseTo(1.7);
    expect(usageCost(u, book.lookup('grok-code-fast-1')!)).toBeCloseTo(0.172);
    expect(book.lookup('grok-4.7-unlisted-fixture')).toBeNull();
    const fast = book.lookup('grok-4.7-build-fast')!;
    expect(usageCost(u, fast)).toBeCloseTo(2.55);
    expect(usageCost({...u, input: 99_999}, fast)).toBeCloseTo(1.699996);
    expect(usageCost({...u, aggregateUsage: true}, book.lookup('grok-4.7')!)).toBeCloseTo(0.85);
    expect(usageCost({...u, reportedCostUsd: 0.12}, book.lookup('grok-4.7')!)).toBeCloseTo(0.12);
  });

  it('keeps Grok prompts and derived story out of optional online analysis', async () => {
    const f = setup();
    f.build(ROOT, Array.from({length: 8}, (_, i) => acp(ROOT, i + 1, i, user('Please model the fictional guillemot ledger.', i))));
    vi.stubEnv('POTSHERD_OFFLINE', '0');
    vi.stubEnv('SLOPIE_ONLINE', '1');
    const fetch = vi.fn(async () => new Response('', {status: 503}));
    vi.stubGlobal('fetch', fetch);
    const audit = createAuditSession(f.options);
    try {
      const transfers: unknown[] = [];
      const s = await audit.run(e => { if (e.type === 'transfer') transfers.push(e); });
      expect(s.metrics.humanPrompts.value).toBe(8);
      expect(transfers).toEqual([]);
      expect(fetch.mock.calls.every(([url]: unknown[]) => typeof url === 'string' && url.startsWith('https://models.dev/'))).toBe(true);
    } finally { audit.dispose(); }
  });
});
