import {afterEach, describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {possibleCopies} from '../../packages/core/src/analytics/copy-prune.js';
import {PACK_AFTER} from '../../packages/core/src/analytics/facts-cache.js';
import {cleanup, claudeAssistant, claudeUser, home, jsonl, run} from './v19-helpers.js';

afterEach(cleanup);

describe('sharded facts cache', () => {
  it('rejects a shard from an older write even when the index matches the file', async () => {
    const {dirs, options, write} = home();
    const file = write(path.join(dirs.claude, 'projects', 'p', 's.jsonl'), [claudeUser('a', 'first question', 0, 's')]);
    await run(options);
    const dir = path.join(dirs.cache, fs.readdirSync(dirs.cache).find(f => f.startsWith('facts-'))!);
    const shard = path.join(dir, fs.readdirSync(dir).find(f => /^[0-9a-f]{40}\.bin$/.test(f))!);
    const stale = fs.readFileSync(shard);
    fs.appendFileSync(file, jsonl([claudeUser('b', 'next question', 1, 's')]));
    expect((await run(options)).metrics.humanPrompts.value).toBe(2);
    fs.writeFileSync(shard, stale);
    expect((await run(options)).metrics.humanPrompts.value).toBe(2);
  });

  it('an appended session rewrites its own shard and the index, not every cached source', async () => {
    const {dirs, options, write} = home();
    const files = [0, 1, 2, 3].map(i => write(path.join(dirs.claude, 'projects', 'p', `s${i}.jsonl`), [claudeUser(`u${i}`, `synthetic prompt ${i}`, i, `s${i}`), claudeAssistant(`m${i}`, i + 1, `s${i}`)]));
    await run(options);
    const dir = path.join(dirs.cache, fs.readdirSync(dirs.cache).find(f => f.startsWith('facts-'))!);
    const shards = () => new Map(fs.readdirSync(dir).filter(f => f !== 'index.bin').map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]));
    const before = shards();
    expect(before.size).toBe(4);
    await new Promise(r => setTimeout(r, 30));
    fs.appendFileSync(files[2]!, jsonl([claudeUser('u9', 'synthetic follow-up', 30, 's2'), claudeAssistant('m9', 31, 's2')]));
    const warm = await run(options);
    expect(warm.metrics.humanPrompts.value).toBe(5);
    expect(warm.timings).toMatchObject({filesCached: 3});
    const after = shards();
    const changed = [...after].filter(([f, t]) => before.get(f) !== t);
    expect(changed).toHaveLength(1);
    const untouched = await run(options);
    expect(untouched.timings).toMatchObject({filesRead: 0, filesCached: 4});
    expect(untouched.metrics.humanPrompts.value).toBe(5);
  });
  it('packs many shards into one file, keeps later changes loose, and leaves nothing of a removed source', async () => {
    const {dirs, options, write} = home();
    const files = Array.from({length: PACK_AFTER + 2}, (_, i) => write(path.join(dirs.claude, 'projects', 'p', `s${i}.jsonl`), [claudeUser(`u${i}`, `synthetic prompt ${i}`, i, `finch-${i}-session`)]));
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length);
    const dir = path.join(dirs.cache, fs.readdirSync(dirs.cache).find(f => f.startsWith('facts-'))!);
    const list = (re: RegExp) => fs.readdirSync(dir).filter(f => re.test(f));
    const LOOSE = /^[0-9a-f]{40}\.bin$/, PACK = /^pack-/;
    expect([list(PACK).length, list(LOOSE).length]).toEqual([1, 0]);
    expect((await run(options)).timings).toMatchObject({filesRead: 0, filesCached: files.length});

    // an appended session becomes a loose shard; the pack is left alone
    const [pack] = list(PACK);
    fs.appendFileSync(files[3]!, jsonl([claudeUser('more', 'synthetic follow-up', 90, 'finch-3-session')]));
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length + 1);
    expect([list(PACK), list(LOOSE).length]).toEqual([[pack], 1]);
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length + 1);

    // removing it also removes its older copy from the pack
    fs.rmSync(files[3]!);
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length - 1);
    expect([list(PACK).length, list(LOOSE).length]).toEqual([1, 0]);
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f)).includes('finch-3-session'), f).toBe(false);

    // a lost or damaged pack only costs a new read
    fs.writeFileSync(path.join(dir, list(PACK)[0]!), 'broken');
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length - 1);
    fs.rmSync(path.join(dir, list(PACK)[0]!));
    expect((await run(options)).metrics.humanPrompts.value).toBe(files.length - 1);
    expect((await run(options)).timings).toMatchObject({filesRead: 0, filesCached: files.length - 1});
  });
  it('drops the shard of a deleted source and old single-blob caches', async () => {
    const {dirs, options, write} = home();
    const a = write(path.join(dirs.claude, 'projects', 'p', 'a.jsonl'), [claudeUser('ua', 'synthetic a', 0, 'a')]);
    write(path.join(dirs.claude, 'projects', 'p', 'b.jsonl'), [claudeUser('ub', 'synthetic b', 0, 'b')]);
    fs.writeFileSync(path.join(dirs.cache, 'facts-v5.bin'), 'old');
    await run(options);
    const dir = path.join(dirs.cache, fs.readdirSync(dirs.cache).find(f => /^facts-v\d+$/.test(f))!);
    expect(fs.readdirSync(dir).filter(f => f !== 'index.bin')).toHaveLength(2);
    expect(fs.existsSync(path.join(dirs.cache, 'facts-v5.bin'))).toBe(false);
    fs.rmSync(a);
    await run(options);
    expect(fs.readdirSync(dir).filter(f => f !== 'index.bin')).toHaveLength(1);
  });
});

describe('loading-screen progress detail (fields added, shape kept)', () => {
  it('reports cached and resumed files and automated runs', async () => {
    const {dirs, options, write} = home();
    for (let i = 0; i < 5; i++) write(path.join(dirs.claude, 'projects', 'p', `s${i}.jsonl`), [claudeUser(`u${i}`, `synthetic prompt ${i}`, i, `s${i}`), claudeAssistant(`m${i}`, i + 1, `s${i}`)]);
    await run(options);
    const events: import('../../packages/core/src/analytics/contracts.js').AuditEvent[] = [];
    await run(options, events);
    const details = events.flatMap(e => (e.type === 'progress' && e.progress.detail ? [e.progress.detail] : []));
    const last = details.at(-1)!;
    expect(last.stage).toBe('ready');
    expect(last.counts.filesCached).toBe(5);
    expect(last.counts.automatedRuns).toBe(0);
    expect(last.harnesses.find(h => h.harness === 'claude')!.filesCached).toBe(5);
    expect(Object.keys(last).sort()).toEqual(['counts', 'elapsedMs', 'harnesses', 'stage']);
  });
});

describe('possible copies', () => {
  const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
  const live = [`/one/${A}.jsonl`, `/two/${A}.jsonl`, `/one/${B}.jsonl`, `/one/${B}/subagents/agent-7f.jsonl`, '/one/renamed.jsonl'].map(file => ({file, harness: 'claude'}));
  const probe = (identity: string) => ({size: 1, mtimeMs: 1, harness: 'claude' as const, identity, head: '', tail: ''});
  const names = (archived: Parameters<typeof possibleCopies>[1]) => { const may = possibleCopies(live, archived); return live.filter(f => may(f.file, f.harness)).map(f => f.file); };
  it('are the files sharing a session id, plus any file whose name says nothing', () => {
    expect(names([])).toEqual([live[0]!.file, live[1]!.file, live[4]!.file]);
  });
  it('include files an archive copy names, and everything when an archive copy names none', () => {
    expect(names([probe(B)])).toContain(live[2]!.file);
    expect(names([probe(`${B}:7f`)])).toContain(live[3]!.file);
    expect(names([probe('')])).toHaveLength(live.length);
  });
});
