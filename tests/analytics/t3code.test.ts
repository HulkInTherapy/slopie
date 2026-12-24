import fs from 'node:fs';
import path from 'node:path';
import {deserialize} from 'node:v8';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createAuditSession, publicAuditSnapshot} from '../../packages/core/src/analytics/index.js';
import {openDatabase, type Db} from '../../packages/core/src/sqlite-driver.js';
import {Engine} from '../../packages/core/src/records/engine.js';
import {syncRecords} from '../../packages/core/src/records/sync.js';
import {sourceId} from '../../packages/core/src/sources/identity.js';
import {writeForgetList} from '../../packages/core/src/sources/policy.js';
import {inlineT3Reader, workerT3Reader} from '../../packages/core/src/analytics/t3-reader.js';
import {readT3Catalog, t3DataDir} from '../../packages/core/src/sources/t3code.js';
import {publicWrapped} from '../../packages/cli/src/commands/wrapped.js';
import {wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {at, claudeAssistant, claudeUser, cleanup, codexRollout, home, run} from './v19-helpers.js';

const P = 'orchestration_v2_projection_';
const CLAUDE = '00000000-0000-4000-8000-000000000011';
const CODEX = '00000000-0000-4000-8000-000000000022';
const json = JSON.stringify;

function fixture() {
  const f = home();
  const t3Dir = path.join(f.dirs.root, 'userdata');
  const recordsDir = path.join(f.dirs.root, 'records');
  fs.mkdirSync(t3Dir);
  const file = path.join(t3Dir, 'statev2.sqlite');
  const options = {...f.options, t3Dir, harnesses: ['claude', 'codex', 't3code'] as const};
  const sync = {...options, recordsDir, slopieDir: f.dirs.potsherd};
  const fillClaude = (dir = f.dirs.claude) => f.write(path.join(dir, 'projects', 'synthetic', CLAUDE + '.jsonl'), [
    claudeUser('user-native', 'Native crane prompt', 0, CLAUDE), claudeAssistant('answer-native', 1, CLAUDE),
  ]);
  const fillCodex = (dir = f.dirs.codex) => f.write(path.join(dir, 'sessions', 'rollout-' + CODEX + '.jsonl'), codexRollout({id: CODEX, turns: 1, prompts: 'events'}));
  return {...f, file, t3Dir, options, sync, recordsDir, fillClaude, fillCodex};
}
type Fixture = ReturnType<typeof fixture>;

/** Projection columns and indexes used by the reader, with synthetic messages and usage. */
function projections(f: Fixture): Db {
  const db = openDatabase(f.file);
  db.exec(`
    CREATE TABLE ${P}threads (thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, default_provider TEXT,
      active_provider_thread_id TEXT, created_at TEXT, updated_at TEXT, payload_json TEXT);
    CREATE TABLE ${P}runs (run_id TEXT PRIMARY KEY, thread_id TEXT, ordinal INT, provider TEXT,
      provider_thread_id TEXT, requested_at TEXT, payload_json TEXT);
    CREATE INDEX runs_by_thread ON ${P}runs(thread_id,ordinal);
    CREATE TABLE ${P}provider_threads (provider_thread_id TEXT PRIMARY KEY, provider TEXT, payload_json TEXT);
    CREATE TABLE ${P}messages (message_id TEXT PRIMARY KEY, thread_id TEXT, run_id TEXT, role TEXT,
      created_at TEXT, payload_json TEXT);
    CREATE INDEX messages_by_run ON ${P}messages(run_id);
    CREATE INDEX messages_by_thread ON ${P}messages(thread_id,created_at);
    CREATE TABLE ${P}turn_items (turn_item_id TEXT PRIMARY KEY, thread_id TEXT, run_id TEXT, type TEXT,
      updated_at TEXT, payload_json TEXT);
    CREATE INDEX items_by_run ON ${P}turn_items(run_id);
    CREATE TABLE ${P}run_attempts (attempt_id TEXT PRIMARY KEY, run_id TEXT, provider_thread_id TEXT);
    CREATE INDEX attempts_by_run ON ${P}run_attempts(run_id);
    CREATE TABLE ${P}provider_turns (provider_turn_id TEXT PRIMARY KEY, provider_thread_id TEXT, run_attempt_id TEXT,
      started_at TEXT, completed_at TEXT, payload_json TEXT);
    CREATE INDEX turns_by_attempt ON ${P}provider_turns(run_attempt_id);
    CREATE TABLE ${P}subagents (thread_id TEXT, run_id TEXT, child_thread_id TEXT, provider_thread_id TEXT,
      origin TEXT, provider TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_legacy_imports (thread_id TEXT PRIMARY KEY, transcript_imported_at TEXT);
    CREATE TABLE provider_session_runtime (thread_id TEXT PRIMARY KEY, provider_name TEXT, resume_cursor_json TEXT);
  `);
  return db;
}

function insert(db: Db, id: string, provider: string, nativeId: string | null, usage?: object, parent?: string) {
  const model = provider === 'claudeAgent' ? 'claude-sonnet-4-6' : 'gpt-6-sol';
  const nativeKey = 't3-provider-' + id;
  const runId = 'run-' + id;
  const modelSelection = {instanceId: 'configured-' + provider, model, options: provider === 'codex'
    ? [{id: 'reasoningEffort', value: 'high'}, {id: 'serviceTier', value: 'priority'}]
    : [{id: 'effort', value: 'max'}, {id: 'fastMode', value: false}]};
  db.prepare(`INSERT INTO ${P}threads VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, 'project', id + ' title',
    provider, nativeKey, at(0), at(5), json({modelSelection, worktreePath: path.resolve('synthetic')}));
  db.prepare(`INSERT INTO ${P}provider_threads VALUES (?, ?, ?)`).run(nativeKey, provider, json({
    nativeThreadRef: nativeId ? {driver: provider, nativeId, strength: 'strong'} : null,
  }));
  db.prepare(`INSERT INTO ${P}runs (run_id,thread_id,ordinal,provider,provider_thread_id,requested_at,payload_json) VALUES (?, ?, 1, ?, ?, ?, ?)`).run(runId, id, provider, nativeKey, at(0),
    json({modelSelection, userMessageId: 'user-' + id, startedAt: at(0)}));
  db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`).run('user-' + id, id, runId, 'user', at(0),
    json({text: 'Projected puffin prompt', createdBy: 'user', creationSource: 'web'}));
  db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`).run('agent-' + id, id, runId, 'user', at(1),
    json({text: 'Agent-generated coordination message', createdBy: 'agent', creationSource: 'mcp'}));
  db.prepare(`INSERT INTO ${P}turn_items VALUES (?, ?, ?, ?, ?, ?)`).run('reply-' + id, id, runId, 'assistant_message', at(2),
    json({text: 'Projected puffin response'}));
  db.prepare(`INSERT INTO ${P}turn_items VALUES (?, ?, ?, ?, ?, ?)`).run('item-' + id, id, runId, 'user_message', at(0),
    json({messageId: 'user-' + id, text: 'Projected puffin prompt', createdBy: 'user', creationSource: 'web'}));
  if (usage) {
    db.prepare(`INSERT INTO ${P}run_attempts VALUES (?, ?, ?)`).run('attempt-' + id, runId, nativeKey);
    db.prepare(`INSERT INTO ${P}provider_turns VALUES (?, ?, ?, ?, ?, ?)`).run('turn-' + id, nativeKey, 'attempt-' + id, at(0), at(2),
      json({model, turnTokenUsage: usage, tokenUsage: {inputTokens: 900_000}}));
  }
  if (parent) db.prepare(`INSERT INTO ${P}subagents VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(parent, 'run-' + parent, id, nativeKey, 'app_owned', provider, '{}');
}

const COMPLETE = {inputTokens: 1700, outputTokens: 400, cachedInputTokens: 800, cacheCreationTokens: 200,
  reasoningTokens: 42, usageScope: 'main_agent', usageStatus: 'complete'};

afterEach(cleanup);

describe('T3 Code history', () => {
  it('credits both native transcripts once, keeps native pricing, and adds private record titles and a cross-provider link', async () => {
    const f = fixture();
    f.fillClaude();
    f.fillCodex();
    const db = projections(f);
    insert(db, 'Astronomical Heron', 'claudeAgent', CLAUDE, {...COMPLETE, inputTokens: 800_000});
    insert(db, 'Clockwork Osprey', 'codex', CODEX, COMPLETE, 'Astronomical Heron');
    db.close();
    const before = await run({...f.options, t3Dir: undefined});
    const after = await run(f.options);
    expect(after.usage).toEqual(before.usage);
    expect(after.metrics.humanPrompts.value).toBe(2);
    expect(after.metrics.conversations.value).toBe(2);
    const claude = after.conversations.find(c => c.nativeSessionId === CLAUDE)!;
    const codex = after.conversations.find(c => c.nativeSessionId === CODEX)!;
    expect(claude).toMatchObject({client: 'T3 Code', modelOptions: [{effort: 'max', fastMode: false}]});
    expect(codex).toMatchObject({client: 'T3 Code', t3ParentId: claude.id, modelOptions: [{effort: 'high', fastMode: true}]});
    const wrapped = publicWrapped(wrappedModel(after, {year: null}));
    expect(wrapped.apps).toEqual([{name: 'T3 Code', sessions: 2, prompts: 2, models: [
      {provider: 'claudeAgent', model: 'claude-sonnet-4-6', runs: 1}, {provider: 'codex', model: 'gpt-6-sol', runs: 1},
    ]}]);
    expect(JSON.stringify(publicAuditSnapshot(after))).not.toContain('Astronomical Heron');
    expect(JSON.stringify(wrapped)).not.toContain('Clockwork Osprey');
    const onlyT3 = await run({...f.options, harnesses: ['t3code']});
    expect(onlyT3.metrics.humanPrompts.value).toBe(2);
    expect(onlyT3.usage).toEqual(before.usage);
    const sync = await syncRecords(f.sync);
    expect(sync.errors).toEqual([]);
    expect(sync.sessions).toBe(2);
    const engine = new Engine(f.recordsDir);
    try {
      expect(engine.search({query: 'Astronomical Heron', harness: 't3code'})).toContain('via T3 Code');
      const indexed = [...engine.sessions.values()].find(s => s.id === CODEX)!;
      expect(indexed).toMatchObject({client: 'T3 Code', parent: CLAUDE, parent_kind: 'delegated'});
      const record = fs.readFileSync(path.join(f.recordsDir, indexed.rel), 'utf8');
      expect(record).toContain('"fastMode":true');
      expect(record).not.toContain('Projected puffin prompt');
    } finally { engine.close(); }
    expect((await syncRecords(f.sync)).written).toBe(0);
  });

  it('counts projected prompts and reported turn usage with no native transcript, and leaves missing usage unknown', async () => {
    const f = fixture();
    const db = projections(f);
    insert(db, 'Fallback Finch', 'claudeAgent', CLAUDE, COMPLETE);
    insert(db, 'No Billing Bat', 'antigravity', null);
    db.close();
    const session = createAuditSession(f.options);
    try {
      const result = await session.run();
      expect(result.status).toBe('ready');
      expect(result.metrics.humanPrompts.value).toBe(2);
      expect(result.metrics.conversations.value).toBe(2);
      expect(result.usage).toMatchObject({inputTokens: 700, outputTokens: 400, cacheReadTokens: 800, cacheWriteTokens: 200, reasoningTokens: 42});
      expect(result.launch?.facts?.recordedResponses).toBe(1);
      expect(result.apps?.[0]?.models.map(m => m.provider)).toEqual(['antigravity', 'claudeAgent']);
      expect((await session.prompts(result.conversations[0]!.id)).prompts[0]?.text).toBe('Projected puffin prompt');
    } finally { session.dispose(); }
    expect((await syncRecords(f.sync)).byHarness).toEqual({t3code: 2});
    const engine = new Engine(f.recordsDir);
    try { expect(engine.search({query: 'Projected puffin response'})).toContain('via T3 Code'); }
    finally { engine.close(); }
    // When a native transcript becomes readable, the old fallback record and its index entries are superseded.
    f.fillClaude();
    expect((await syncRecords(f.sync)).byHarness).toEqual({claude: 1, t3code: 1});
  });

  it('keeps a forgotten T3 projection excluded after its native transcript becomes available', async () => {
    const f = fixture();
    const db = projections(f);
    insert(db, 'Forgotten jay', 'claudeAgent', CLAUDE, COMPLETE);
    db.close();
    const previous = await run(f.options);
    const id = previous.conversations[0]!.nativeSessionId;
    expect((await syncRecords(f.sync)).byHarness).toEqual({t3code: 1});
    vi.stubEnv('SLOPIE_DIR', f.dirs.potsherd);
    writeForgetList([{sourceId: sourceId('t3code', id), harness: 't3code', id}], f.dirs.potsherd);
    f.fillClaude();
    expect((await syncRecords(f.sync)).sessions).toBe(0);
    for (const options of [f.options, {...f.options, harnesses: ['claude'] as const}]) {
      expect((await run(options)).metrics.humanPrompts.value).toBe(0);
    }
  });

  it('discovers configured and app-managed native homes and dedupes repeated native IDs', async () => {
    const f = fixture();
    const isolatedClaude = path.join(f.dirs.root, 'isolated-claude');
    const isolatedCodex = path.join(f.t3Dir, 'providers', 'codex', 'instance', 'home');
    f.fillClaude(isolatedClaude);
    f.fillCodex(isolatedCodex);
    f.fillCodex(f.dirs.codex);
    fs.writeFileSync(path.join(f.t3Dir, 'settings.json'), json({providerInstances: {
      additionalClaude: {driver: 'claudeAgent', config: {homePath: isolatedClaude}},
    }}));
    const db = projections(f);
    insert(db, 'Spare Claude', 'claudeAgent', CLAUDE, COMPLETE);
    insert(db, 'Spare Codex', 'codex', CODEX, COMPLETE);
    db.close();
    const result = await run(f.options);
    expect(result.usage).toMatchObject({inputTokens: 2000, outputTokens: 200});
    expect(result.conversations.map(c => c.harness).sort()).toEqual(['claude', 'codex']);
    expect((await syncRecords(f.sync)).byHarness).toEqual({claude: 1, codex: 1});
    vi.stubEnv('T3CODE_HOME', f.dirs.root);
    expect(t3DataDir({})).toBe(f.t3Dir);
  });

  it('uses the Claude SDK resume ID for legacy history and skips v1 copies of imported transcripts', async () => {
    const f = fixture();
    f.fillClaude();
    const db = projections(f);
    const legacyFile = path.join(f.t3Dir, 'state.sqlite');
    const old = openDatabase(legacyFile);
    old.exec(`
      CREATE TABLE projection_threads (thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, created_at TEXT,
        updated_at TEXT, worktree_path TEXT, model_selection_json TEXT);
      CREATE TABLE projection_thread_messages (message_id TEXT PRIMARY KEY, thread_id TEXT, turn_id TEXT, role TEXT,
        text TEXT, created_at TEXT);
      CREATE TABLE provider_session_runtime (thread_id TEXT PRIMARY KEY, provider_name TEXT, resume_cursor_json TEXT);
    `);
    for (const id of ['imported', 'v1-only']) {
      old.prepare('INSERT INTO projection_threads VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, null, 'Legacy ' + id, at(0), at(3),
        null, json({model: 'claude-sonnet-4-6', instanceId: 'claudeAgent'}));
      old.prepare('INSERT INTO projection_thread_messages VALUES (?, ?, ?, ?, ?, ?)').run(id, id, 'turn', 'user', 'Synthesized legacy prompt', at(0));
    }
    old.prepare('INSERT INTO provider_session_runtime VALUES (?, ?, ?)').run('imported', 'claudeAgent', json({threadId: 'app-side-id', resume: CLAUDE}));
    old.close();
    db.prepare(`INSERT INTO ${P}threads VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run('imported', 'project', 'Migrated native title', 'claudeAgent', null, at(0), at(3), '{}');
    db.prepare('INSERT INTO orchestration_v2_legacy_imports VALUES (?, ?)').run('imported', at(3));
    db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`).run('v2-copy', 'imported', null, 'user', at(0), json({text: 'Duplicate legacy prompt', createdBy: 'user'}));
    db.close();
    const out = await run(f.options);
    expect(out.metrics.humanPrompts.value).toBe(2);
    expect(out.conversations.map(c => c.harness).sort()).toEqual(['claude', 't3code']);
    expect(readT3Catalog([f.file, legacyFile]).sessions.map(s => s.version).sort()).toEqual([1, 2]);
  });

  it('keeps older projected messages on a resumed thread and skips malformed payloads', async () => {
    const f = fixture();
    const db = projections(f);
    insert(db, 'Resumed Jay', 'claudeAgent', CLAUDE, COMPLETE);
    const message = db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`);
    message.run('original-message', 'Resumed Jay', null, 'user', at(0), json({text: 'Earlier migrated question', creationSource: 'server'}));
    message.run('bad-message', 'Resumed Jay', 'run-Resumed Jay', 'assistant', at(2), '{torn');
    db.close();
    const result = await run(f.options);
    expect(result.status).toBe('ready');
    expect(result.metrics.humanPrompts.value).toBe(2);
    expect(result.metrics.conversations.value).toBe(1);
    expect((await syncRecords(f.sync)).byHarness).toEqual({t3code: 1});
    const engine = new Engine(f.recordsDir);
    try { expect(engine.search({query: 'Earlier migrated question'})).toContain('via T3 Code'); }
    finally { engine.close(); }
  });

  it('reads the committed database without acquiring a SQLite lock even under BEGIN EXCLUSIVE', async () => {
    const f = fixture();
    const db = projections(f);
    insert(db, 'Exclusive Jay', 'claudeAgent', CLAUDE, COMPLETE);
    db.exec('BEGIN EXCLUSIVE');
    try {
      expect((await run(f.options)).metrics.humanPrompts.value).toBe(1);
      expect(fs.existsSync(f.file + '-journal')).toBe(false);
    } finally { db.exec('ROLLBACK'); db.close(); }
  });

  it('reads committed WAL rows while the writer stays open', async () => {
    const f = fixture();
    const db = projections(f);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0');
    try {
      insert(db, 'WAL Heron', 'claudeAgent', CLAUDE);
      const paths = ['', '-wal', '-shm'].map(suffix => f.file + suffix);
      const before = paths.map(file => fs.readFileSync(file));
      expect((await run(f.options)).metrics.humanPrompts.value).toBe(1);
      expect((await syncRecords(f.sync)).errors).toEqual([]);
      expect(paths.map(file => fs.readFileSync(file))).toEqual(before);
    } finally { db.close(); }
  });

  it.each(['corrupt', 'uncommitted'])('marks a %s database as partial while retaining native history', async kind => {
    const f = fixture();
    f.fillClaude();
    let db: Db | null = null;
    if (kind === 'corrupt') fs.writeFileSync(f.file, 'invalid SQLite');
    else {
      db = projections(f);
      db.exec('BEGIN EXCLUSIVE');
      insert(db, 'Uncommitted thread', 'claudeAgent', null, COMPLETE);
    }
    try {
      const result = await run(f.options);
      expect(result.status).toBe('partial');
      expect(result.coverage.gapCodes).toContain('t3code_database_unreadable');
      expect(result.metrics.humanPrompts.value).toBe(1);
      expect((await syncRecords(f.sync)).errors).toContain('t3code_database_unreadable');
    } finally { if (db) { db.exec('ROLLBACK'); db.close(); } }
  });

  describe('finished threads', () => {
    const finish = (db: Db) => {
      db.exec(`ALTER TABLE ${P}runs ADD COLUMN completed_at TEXT`);
      return (id: string) => db.prepare(`UPDATE ${P}runs SET completed_at=? WHERE thread_id=?`).run(at(5), id);
    };
    const say = (db: Db, thread: string, minute: number, text: string) => {
      db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`).run(`user-${minute}`, thread, 'run-' + thread, 'user', at(minute), json({text, createdBy: 'user', creationSource: 'web'}));
      db.prepare(`UPDATE ${P}threads SET updated_at=? WHERE thread_id=?`).run(at(minute), thread);
    };

    it('are read once, and again as soon as the thread changes', async () => {
      const f = fixture(), db = projections(f), end = finish(db);
      try {
        insert(db, 'Settled Wren', 'claudeAgent', null, COMPLETE); end('Settled Wren');
        insert(db, 'Running Swift', 'codex', null, COMPLETE);
        const first = await run(f.options), second = await run(f.options);
        expect(first.timings).toMatchObject({t3Read: 2});
        // The unfinished thread is always read again.
        expect(second.timings).toMatchObject({t3Read: 1, t3Fallbacks: 2});
        for (const key of ['usage', 'metrics', 'conversations', 'apps'] as const) expect(second[key]).toEqual(first[key]);
        say(db, 'Settled Wren', 9, 'One more synthetic question');
        const third = await run(f.options);
        expect(third.timings).toMatchObject({t3Read: 2});
        expect(third.metrics.humanPrompts.value).toBe(first.metrics.humanPrompts.value! + 1);
        // Like every other source: counters and short excerpts are cached, never whole prompts.
        const facts = fs.readdirSync(f.dirs.cache, {recursive: true}).map(x => path.join(f.dirs.cache, String(x))).filter(x => /[0-9a-f]{40}\.bin$/.test(x))
          .map(x => deserialize(fs.readFileSync(x)) as {harness: string; prompts: {text: string}[]});
        expect(facts.filter(x => x.harness === 't3code')).toHaveLength(1);
        for (const p of facts.flatMap(x => x.prompts)) expect(p.text).toBe('');
      } finally { db.close(); }
    });

    it('does not reuse runs from a different database with the same thread and timestamp', () => {
      const a = fixture(), b = fixture();
      for (const [f, provider] of [[a, 'claudeAgent'], [b, 'codex']] as const) {
        const db = projections(f);
        try {
          const end = finish(db);
          insert(db, 'Finch', provider, null, COMPLETE);
          end('Finch');
        } finally { db.close(); }
      }
      const known = readT3Catalog([a.file]).threads;
      expect(readT3Catalog([b.file], undefined, known).sessions).toEqual(readT3Catalog([b.file]).sessions);
    });

    it('keep a subagent matched to its native transcript, and are read again while a run is in progress', () => {
      const f = fixture(), db = projections(f), end = finish(db);
      try {
        insert(db, 'Parent Heron', 'claudeAgent', 'native-heron', COMPLETE); end('Parent Heron');
        insert(db, 'Running Swift', 'codex', null, COMPLETE);
        db.prepare(`INSERT INTO ${P}threads VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run('Child Heron', 'project', 'Child', 'claudeAgent', null, at(1), at(2), '{}');
        db.prepare(`INSERT INTO ${P}messages VALUES (?, ?, ?, ?, ?, ?)`).run('child', 'Child Heron', null, 'user', at(1), json({text: 'Synthetic task'}));
        db.prepare(`INSERT INTO ${P}subagents VALUES (?, ?, ?, ?, ?, ?, ?)`).run('Parent Heron', 'run-Parent Heron', 'Child Heron', null, 'provider', 'claudeAgent',
          json({nativeTaskRef: {strength: 'strong', nativeId: 'task1'}}));
        const first = readT3Catalog([f.file]);
        expect(first.sessions.find(s => s.thread === 'Child Heron')?.native).toEqual({harness: 'claude', id: 'native-heron:agent-task1'});
        expect(first.threads.get('Child Heron')).toMatchObject({updatedAt: at(2), orphans: true, task: {id: 'task1'}});
        expect(first.threads.get('Running Swift')?.updatedAt).toBe('');
        expect(readT3Catalog([f.file], undefined, first.threads).sessions).toEqual(first.sessions);
        end('Running Swift');
        db.prepare(`UPDATE ${P}threads SET updated_at=? WHERE thread_id=?`).run(at(9), 'Child Heron');
        const later = readT3Catalog([f.file], undefined, first.threads);
        expect(later.sessions).toEqual(readT3Catalog([f.file]).sessions);
        expect(later.threads.get('Running Swift')?.updatedAt).toBe(at(5));
      } finally { db.close(); }
    });

    it('stay forgotten after they were cached', async () => {
      const f = fixture(), db = projections(f), end = finish(db);
      try {
        insert(db, 'Settled Wren', 'claudeAgent', null, COMPLETE); end('Settled Wren');
        expect((await run(f.options)).metrics.humanPrompts.value).toBe(1);
        const id = readT3Catalog([f.file]).sessions[0]!.id;
        vi.stubEnv('SLOPIE_DIR', f.dirs.potsherd);
        writeForgetList([{sourceId: sourceId('t3code', id), harness: 't3code', id}], f.dirs.potsherd);
        expect((await run(f.options)).metrics.humanPrompts.value).toBe(0);
      } finally { db.close(); }
    });
  });

  it('does not start late T3 reads after cancellation during aggregation', async () => {
    const f = fixture(), db = projections(f);
    insert(db, 'Finch', 'claudeAgent', CLAUDE, COMPLETE);
    db.close();
    f.fillClaude();
    const reader = inlineT3Reader();
    const facts = vi.spyOn(reader, 'facts');
    const session = createAuditSession({...f.options, wrappedProgress: true, nativeScanExecutor: {
      t3: () => reader,
      async scan(jobs, accept) { for (const job of jobs) accept({job, error: 'source_unreadable'}); },
      async close() {},
    }});
    try {
      const result = await session.run(event => {
        if (event.type === 'progress' && event.progress.detail?.stage === 'aggregating') session.cancel();
      });
      expect(result.status).toBe('cancelled');
      expect(facts).not.toHaveBeenCalled();
    } finally { session.dispose(); }
  });

  it('falls back to reading here when the reader thread cannot start', async () => {
    const f = fixture(), db = projections(f);
    insert(db, 'Threaded Finch', 'claudeAgent', null, COMPLETE);
    db.close();
    const worker = workerT3Reader(new URL('file:///nonexistent/slopie-worker.js')), inline = inlineT3Reader();
    try {
      const [a, b] = await Promise.all([worker.catalog([f.file]), inline.catalog([f.file])]);
      expect(a).toEqual(b);
      expect(a.sessions).toHaveLength(1);
      const [x, y] = await Promise.all([worker.facts(a.sessions, 'UTC'), inline.facts(b.sessions, 'UTC')]);
      expect(x).toEqual(y);
    } finally { await worker.close(); await inline.close(); }
  });
});
