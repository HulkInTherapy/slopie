import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {yearWindow, zonedYearStart} from '../../packages/cli/src/wrapped/window.js';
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
    expect(w).toEqual({year: 2026, since: '2025-12-31T18:30:00.000Z', until: '2026-12-31T18:29:59.000Z'});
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
    const turn = (n: number, minute: number) => {
      const t = (m: number) => new Date(Date.parse(base) + m * 60_000).toISOString();
      rows.push({...claudeUser(`u${n}`, `synthetic prompt number ${n} about the widget`, 0), timestamp: t(minute)});
      rows.push({...claudeAssistant(`m${n}`, 0, 's1', 'claude-opus-4-5', {input_tokens: 1000, output_tokens: 100}), timestamp: t(minute + 1)});
    };
    turn(1, 480); turn(2, 540); turn(3, 1440 * 200); turn(4, 1440 * 366 + 300);
    write(path.join(dirs.claude, 'projects', 'p', 's1.jsonl'), rows);
    const w = yearWindow({year: 2026, zone});
    const snap = await run({...options, since: w.since, until: w.until});
    const story = (snap.launch as {story: {totals: {prompts: number; tokens: number}; spend: {monthly: {month: string}[]; daily: {day: string}[]}}}).story;
    expect(story.totals.prompts).toBe(2);
    expect(story.totals.tokens).toBe(2 * 1100);
    expect(snap.activity.every(a => a.date.startsWith('2026-'))).toBe(true);
    expect(story.spend.monthly.every(m => m.month.startsWith('2026-'))).toBe(true);
    expect(story.spend.daily.every(d => d.day.startsWith('2026-'))).toBe(true);
    const d = wrappedModel(snap, {year: 2026, name: 'Sam'});
    expect(d.calendar.counts.length).toBe(365);
    expect(d.calendar.counts.reduce((a, b) => a + b, 0)).toBe(2);
    expect(d.calendar.counts[0]).toBe(1); // Jan 1, 00:30 local
    expect(d.tokens.value).toBe(2200);
    expect(d.totals.prompts).toBe(2);
    expect(d.logsStart).toBeNull();
  });
});
