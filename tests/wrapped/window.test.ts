import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {yearWindow, zonedYearStart} from '../../packages/cli/src/wrapped/window.js';
import {intersectWindow} from '../../packages/cli/src/commands/wrapped.js';
import {scopeOf} from '../../packages/cli/src/wrapped/model.js';
import {readySnapshot} from '../audit-ui/fixture.js';
import {wrappedModel} from '../../packages/cli/src/wrapped/model.js';
import {claudeAssistant, claudeUser, cleanup, home, run} from '../analytics/v19-helpers.js';

// SYNTHETIC fixtures only.
afterEach(cleanup);

describe('the Wrapped year window', () => {
  it('is calendar year Y in the user\'s timezone', () => {
    expect(new Date(zonedYearStart(2026, 'UTC')).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(new Date(zonedYearStart(2026, 'Asia/Kolkata')).toISOString()).toBe('2025-12-31T18:30:00.000Z');
    expect(new Date(zonedYearStart(2026, 'America/Los_Angeles')).toISOString()).toBe('2026-01-01T08:00:00.000Z');
    const w = yearWindow({year: 2026, zone: 'Asia/Kolkata'});
    expect(w).toEqual({year: 2026, since: '2025-12-31T18:30:00.000Z', until: '2026-12-31T18:29:59.999Z'});
  });

  it('defaults to this year, --all lifts it, and rejects nonsense', () => {
    expect(yearWindow({zone: 'UTC', now: new Date('2026-12-03T12:00:00Z')}).year).toBe(2026);
    // New Year's Eve evening in Los Angeles is already next year in UTC; the local year wins.
    expect(yearWindow({zone: 'America/Los_Angeles', now: new Date('2027-01-01T05:00:00Z')}).year).toBe(2026);
    expect(yearWindow({all: true, zone: 'UTC'})).toEqual({year: null});
    expect(() => yearWindow({year: 'soon', zone: 'UTC'})).toThrow();
  });

  it('keeps every number on the page inside the year (prompts, tokens, spend, calendar, months)', async () => {
    const zone = 'Asia/Kolkata';
    const {dirs, options, write} = home(zone);
    // Minutes from 2025-12-31T10:00Z: 480 = 18:00Z (Dec 31, 23:30 local) · 540 = 19:00Z (Jan 1, 00:30 local)
    // 1440*200 = mid-July 2026 · 529_200 = 2027-01-01 (local) — just outside.
    const rows: unknown[] = [];
    const base = '2025-12-31T10:00:00Z';
    const turn = (n: number, minute: number, replyMs = 60_000) => {
      const t = (ms: number) => new Date(Date.parse(base) + ms).toISOString();
      rows.push({...claudeUser(`u${n}`, `synthetic prompt number ${n} about the widget`, 0), timestamp: t(minute * 60_000)});
      rows.push({...claudeAssistant(`m${n}`, 0, 's1', 'claude-opus-4-5', {input_tokens: 1000, output_tokens: 100}), timestamp: t(minute * 60_000 + replyMs)});
    };
    turn(1, 480); turn(2, 540); turn(3, 1440 * 200); turn(4, 1440 * 366 + 300);
    // Dec 31, 23:59:59.900 local (18:29:59.900Z), answered 50 ms later: still 2026.
    const lastMinute = (Date.parse('2026-12-31T18:29:59.900Z') - Date.parse(base)) / 60_000;
    turn(5, lastMinute, 50);
    write(path.join(dirs.claude, 'projects', 'p', 's1.jsonl'), rows);
    const w = yearWindow({year: 2026, zone});
    const snap = await run({...options, since: w.since, until: w.until});
    const story = (snap.launch as {story: {totals: {prompts: number; tokens: number}; spend: {monthly: {month: string}[]; daily: {day: string}[]}}}).story;
    expect(story.totals.prompts).toBe(3);
    expect(story.totals.tokens).toBe(3 * 1100);
    expect(snap.activity.every(a => a.date.startsWith('2026-'))).toBe(true);
    expect(story.spend.monthly.every(m => m.month.startsWith('2026-'))).toBe(true);
    expect(story.spend.daily.every(d => d.day.startsWith('2026-'))).toBe(true);
    const d = wrappedModel(snap, {name: 'Sam'}); // the label comes from the scan's own scope
    expect(d.label).toBe('2026');
    expect(d.range).toBeNull();
    expect(d.calendar.counts.length).toBe(365);
    expect(d.calendar.counts.reduce((a, b) => a + b, 0)).toBe(3);
    expect(d.calendar.counts[0]).toBe(1); // Jan 1, 00:30 local
    expect(d.calendar.counts[364]).toBe(1); // Dec 31, 23:59:59.900 local
    expect(d.tokens.value).toBe(3300);
    expect(d.totals.prompts).toBe(3);
    expect(d.logsStart).toBeNull();
  });
});

describe('the label matches what was scanned', () => {
  const win = yearWindow({year: 2026, zone: 'UTC'});
  it('intersects --since/--until with the named year', () => {
    expect(intersectWindow(win, '2026-03-01T00:00:00Z')).toEqual({since: '2026-03-01T00:00:00.000Z', until: win.until});
    expect(intersectWindow(win, '2025-01-01T00:00:00Z', '2030-01-01T00:00:00Z')).toEqual({since: win.since, until: win.until});
    expect(intersectWindow(win, '2027-02-01T00:00:00Z')).toBeNull();
    expect(intersectWindow({year: null}, '2025-06-01')).toEqual({since: '2025-06-01'});
  });

  it('labels from the snapshot scope: full year, part of a year, or a span', () => {
    const at = (eventFrom: string | null, asOf: string | null) => scopeOf({...readySnapshot(), scope: {...readySnapshot().scope, eventFrom, asOf, timezone: 'UTC'}});
    expect(at(win.since!, win.until!)).toMatchObject({year: 2026, label: '2026', range: null});
    expect(at('2026-03-03T00:00:00.000Z', win.until!)).toMatchObject({year: 2026, label: '2026', range: 'Mar 3 – Dec 31'});
    expect(at('2025-06-01T00:00:00.000Z', win.until!)).toMatchObject({year: null, label: 'Jun 1, 2025 – Dec 31, 2026'});
    expect(at(null, null)).toMatchObject({year: null, label: 'all time'});
  });
});
