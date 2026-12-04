import {describe, expect, it} from 'vitest';
import {excerptOf, featurize, quoteExcerpt, FLAG, has} from '../../packages/core/src/analytics/story-lexicon.js';
import {deriveStory} from '../../packages/core/src/analytics/story-extract.js';
import {buildStory} from '../../packages/core/src/analytics/story.js';
import {runDetectors} from '../../packages/core/src/analytics/story-detectors.js';
import {publicStory} from '../../packages/core/src/analytics/index.js';
import {localClock} from '../../packages/core/src/analytics/story-time.js';
import type {StoryRow, StoryTable} from '../../packages/core/src/analytics/story-table.js';

// Synthetic text only: placeholder paths, invented hosts and generated tokens.
const hash = (n: number) => Array.from({length: n}, (_, i) => '0123456789abcdef'[(i * 7 + 3) % 16]).join('');

describe('quoteExcerpt', () => {
  it('skips generated lines of encoded ids and tool chains, and quotes the typed line', () => {
    expect(quoteExcerpt('delegated task node:delegated-task:command%3Amcp%3Afoo%3Adelegate-task%2Cbar (synthetic job)\nplease tidy the header')).toBe('please tidy the header');
    expect(quoteExcerpt('job:step:abc%20def')).toBe(null);
    expect(quoteExcerpt('fix the build at 10:30 today')).toBe('fix the build at 10:30 today');
    expect(quoteExcerpt('Generated the **asset set** in [assets](/tmp/example/assets). It includes 31 files.')).toBe(null);
  });

  it('shortens a path-only prompt to the file name instead of rejecting it', () => {
    expect(quoteExcerpt('/Users/example/work/synthetic-app/src/widget.ts')).toBe(null);
    expect(quoteExcerpt('look at /Users/example/work/synthetic-app/src/widget.ts')).toBe('look at …/widget.ts');
    expect(quoteExcerpt('fix ./src/parser.ts and src/lib/tokens/scan.ts')).toBe('fix …/parser.ts and …/scan.ts');
    expect(quoteExcerpt('use and/or keep client/server as is')).toBe('use and/or keep client/server as is');
  });

  it('skips a line that is only a path and quotes the next prose line', () => {
    expect(quoteExcerpt('/path/to/project/notes.md\nsummarize these notes for me')).toBe('summarize these notes for me');
  });

  it('replaces links with [link] and keeps the prose', () => {
    expect(quoteExcerpt('check https://example.com/a/b?x=1, then compare with www.example.org.')).toBe('check [link], then compare with [link].');
    expect(quoteExcerpt('https://example.com/only/a/link')).toBe(null);
    expect(quoteExcerpt('compare with example.org/docs/page and run setup.sh')).toBe('compare with [link] and run setup.sh');
    expect(quoteExcerpt('- [ ] port the synthetic exporter')).toBe('- [ ] port the synthetic exporter');
  });

  it('skips a giant pasted stack trace and quotes the prose line after it', () => {
    const trace = ['TypeError: Cannot read properties of undefined (reading \'x\')',
      ...Array.from({length: 200}, (_, i) => `    at fn${i} (/path/to/project/src/mod${i}.js:${i + 1}:${i + 3})`),
      'Traceback (most recent call last):', '  File "/path/to/project/app.py", line 12, in <module>', '    ^^^^^^'].join('\n');
    expect(quoteExcerpt(`${trace}\nwhy does the synthetic loader crash here`)).toBe('why does the synthetic loader crash here');
  });

  it('truncates a 2000-character single line at a word boundary', () => {
    const line = 'please make the synthetic dashboard faster '.repeat(50).slice(0, 2000);
    const q = quoteExcerpt(line)!;
    expect(q.length).toBeLessThanOrEqual(140);
    expect(q.endsWith('…')).toBe(true);
    expect(line.startsWith(q.slice(0, -1))).toBe(true);
    expect(q.at(-2)).not.toBe(' ');
    const unbroken = 'x'.repeat(10) + ' ' + 'synthetic'.repeat(240);
    expect(quoteExcerpt(unbroken)!.length).toBeLessThanOrEqual(140);
  });

  it('replaces hashes and long ids with …', () => {
    expect(quoteExcerpt(`revert commit ${hash(40)} and rerun job ${hash(24).toUpperCase()}`)).toBe('revert commit … and rerun job …');
    expect(quoteExcerpt(`${hash(64)} ${hash(64)}`)).toBe(null);
  });

  it('skips fenced code and quotes the first prose line', () => {
    expect(quoteExcerpt('```ts\nconst x = synthetic(1);\nexport default x;\n```\nwhy is x undefined in the synthetic build')).toBe('why is x undefined in the synthetic build');
    expect(quoteExcerpt('const value = compute(input);\nrename this variable')).toBe('rename this variable');
  });

  it('masks redaction marks and key-like tokens instead of rejecting the prompt', () => {
    expect(quoteExcerpt('set the key to ‹redacted:aws:00000000› and retry the deploy')).toBe('set the key to [redacted] and retry the deploy');
    expect(quoteExcerpt('mail someone@example.com about it')).toBe('mail [email] about it');
  });

  it('is null for a secret-only prompt, an empty one and a sensitive topic', () => {
    expect(quoteExcerpt('‹redacted:aws:00000000›')).toBe(null);
    expect(quoteExcerpt(`sk-${hash(40)}\n‹redacted:generic:00000000›`)).toBe(null);
    expect(quoteExcerpt('   \n\n')).toBe(null);
    expect(excerptOf('my doctor said I should rest more')).toEqual({quote: null, withheld: true});
    expect(excerptOf('/path/to/project/a.ts')).toEqual({quote: null, withheld: false});
  });

  it.each([
    'use qmxjvztakfdwypnqreusbhcligomxtvkdz for the synthetic request',
    'send this to "Example Person"@example.museum tomorrow',
    'use abcdefghijklmnopqrstuvwxyzabcdef as the synthetic identifier',
    'use aZ7Mv2Yw9kL4dR8tN5pB6sF for the synthetic request',
    'retry with abc‹redacted:generic:00000000›xyz after the synthetic run',
  ])('withholds excerpts when a secret or email survives scrubbing (%s)', text => {
    expect(excerptOf(text)).toEqual({quote: null, withheld: true});
  });

  it('masks swears', () => {
    expect(quoteExcerpt('fix this damn build')).toBe('fix this d**n build');
  });
});

describe('excerpt slots and the same-session fallback', () => {
  const T = Date.parse('2026-03-02T10:00:00Z');
  const prompt = (text: string, i: number) => ({key: `k${i}`, at: T + i * 60_000, text, kind: 'human', reason: null, project: '/work/synthetic-app', before: null, after: null} as Parameters<typeof deriveStory>[0][number]);

  it('excerpts the first and last few prompts of a file', () => {
    const ps = Array.from({length: 12}, (_, i) => prompt(`synthetic step number ${i}`, i));
    deriveStory(ps, [], [], {typed: false, counters: false, timezone: 'UTC'});
    expect(ps.filter(p => p.excerpt).map(p => p.key)).toEqual(['k0', 'k1', 'k2', 'k3', 'k8', 'k9', 'k10', 'k11']);
  });

  const clock = localClock('UTC');
  const row = (text: string, i: number, conv: string, extra: Partial<StoryRow> = {}): StoryRow => {
    const f = featurize({text, typed: true});
    const ts = T + i * 3_600_000, local = clock(ts), ex = excerptOf(text);
    return {id: `p${i}`, conv, harness: 'codex', ts, project: '/work/synthetic-app', model: 'synthetic-model-a', modelSrc: 'observed', turn: 1, gapReplyS: 30, gapPromptS: null,
      intr: false, prevIntr: false, costUsd: 0, costTotalUsd: 0, outTokens: 0, durS: 1, tools: 0, subs: 0, day: local.day, month: local.month, hour: local.hour,
      minute: local.minute, dow: local.dow, f, q: null, ...(ex.quote ? {excerpt: ex.quote} : {}), ...(ex.withheld ? {excerptWithheld: true} : {}), typed: true,
      angry: f.sw > 0 || f.ins > 0, polite: has(f, FLAG.polite), ...extra};
  };
  const story = (rows: StoryRow[]) => buildStory({table: {rows, vocab: new Map(), topics: new Map(), sessions: [], headline: {prompts: rows.length, sessions: 1, undated: 0}},
    timezone: 'UTC', alias: () => 'Project A', dictionary: null, tokens: 0, offline: true}).story;

  it('falls back to the second prompt of the same session and marks it', () => {
    const rows = [row('/path/to/project/notes.md', 0, 'a'), row('other session prose', 1, 'b'), row('now summarize the synthetic notes', 2, 'a'),
      row('middle synthetic work', 3, 'c'), row('earlier closing words', 4, 'd'), row('```\nnpm run synthetic\n```', 5, 'd')];
    const h = story(rows).highlights;
    expect(h.firstPrompt).toMatchObject({quote: 'now summarize the synthetic notes', fallback: true});
    expect(h.latestPrompt).toMatchObject({quote: 'earlier closing words', fallback: true});
  });

  it('keeps a direct quote unmarked and gives a withheld prompt no stand-in', () => {
    const h = story([row('my doctor said rest', 0, 'a'), row('synthetic follow-up', 1, 'a'), row('final synthetic words', 2, 'b')]).highlights;
    expect(h.firstPrompt!.quote).toBe(null);
    expect(h.firstPrompt!.fallback).toBeUndefined();
    expect(h.latestPrompt).toEqual(expect.objectContaining({quote: 'final synthetic words'}));
    expect(h.latestPrompt!.fallback).toBeUndefined();
  });
});

describe('story.signals', () => {
  const clock = localClock('UTC');
  const T = Date.parse('2026-02-02T09:00:00Z');
  const rows = (specs: {text: string; conv?: string; hour?: number; subs?: number; model?: string | null}[]): StoryRow[] => specs.map((s, i) => {
    const f = featurize({text: s.text, typed: true});
    const ts = T + i * 86_400_000 + ((s.hour ?? 9) - 9) * 3_600_000, local = clock(ts);
    return {id: `p${i}`, conv: s.conv ?? `c${i % 5}`, harness: 'codex', ts, project: '/work/synthetic-app', model: s.model === undefined ? 'synthetic-model-a' : s.model,
      modelSrc: s.model === null ? 'none' : 'observed', turn: 1, gapReplyS: 30, gapPromptS: null, intr: false, prevIntr: false, costUsd: 0, costTotalUsd: 0, outTokens: 0,
      durS: 1, tools: 0, subs: s.subs ?? 0, day: local.day, month: local.month, hour: local.hour, minute: local.minute, dow: local.dow, f, q: null, typed: true,
      angry: f.sw > 0 || f.ins > 0, polite: has(f, FLAG.polite)};
  }).sort((a, b) => a.ts - b.ts);
  const tableOf = (rs: StoryRow[]): StoryTable => ({rows: rs, vocab: new Map(), topics: new Map(), sessions: [], headline: {prompts: rs.length, sessions: new Set(rs.map(r => r.conv)).size, undated: 0}});
  const build = (rs: StoryRow[]) => buildStory({table: tableOf(rs), timezone: 'UTC', alias: () => 'Project A', dictionary: null, tokens: 0, offline: true}).story;

  it('is present with zero swears and zero thanks', () => {
    const s = build(rows([
      {text: 'add a synthetic parser'}, {text: 'continue'}, {text: 'continue'}, {text: 'go on'},
      {text: 'write the plan for the synthetic module', hour: 23, subs: 3, conv: 'x'}, {text: 'ok', hour: 2, subs: 1, conv: 'x', model: 'synthetic-model-b'},
      {text: 'refactor the synthetic renderer to use the new layout engine', model: null},
    ])).signals!;
    expect(s).toEqual({prompts: 7, sessions: 5, fbombs: 0, swears: 0, thanks: 0, please: 0, medianWords: 2, shortPromptPct: 71.4,
      nudges: 3, nudgeWord: 'continue', sessionsWithSubagents: 1, subagentsInThoseSessions: 4, distinctModels: 2, planPrompts: 1, nightPct: 28.6});
  });

  it('is present on an empty story', () => {
    expect(build([]).signals).toMatchObject({prompts: 0, sessions: 0, swears: 0, medianWords: 0, nightPct: 0, nudgeWord: null});
  });

  it('matches the thanks_vs_swears card when it fires', () => {
    const specs = Array.from({length: 240}, (_, i) => ({text: i % 6 === 0 ? 'fuck this damn synthetic build' : i % 9 === 0 ? 'thanks, please ship it' : i % 4 === 0 ? 'shit, the synthetic test broke' : 'update the synthetic parser'}));
    const rs = rows(specs);
    const t = tableOf(rs);
    const card = runDetectors({table: t, rows: rs, dictionary: null, alias: () => 'Project A', home: '/home/synthetic'}, ts => clock(ts).day).drafts.get('thanks_vs_swears');
    expect(card).toBeDefined();
    const s = build(rs).signals!;
    expect({fbombs: s.fbombs, swears: s.swears, thanks: s.thanks, please: s.please, prompts: s.prompts})
      .toEqual({fbombs: card!.numbers.fbombs, swears: card!.numbers.swears, thanks: card!.numbers.thanks, please: card!.numbers.please, prompts: card!.numbers.prompts});
  });

  it('keeps counts in the public story and drops a typed nudge line', () => {
    const s = build(rows([{text: 'continue bro'}, {text: 'continue bro'}, {text: 'thanks'}]));
    expect(s.signals!.nudgeWord).toBe('continue bro');
    expect(publicStory(s).signals).toMatchObject({prompts: 3, nudges: 2, thanks: 1, nudgeWord: null});
  });
});
