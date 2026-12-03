/** The Wrapped year: calendar year Y in the user's timezone, as the UTC instants the audit core takes. */

/** Offset (ms) of `zone` from UTC at instant `t`. */
function offsetAt(t: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'})
    .formatToParts(new Date(t));
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** The UTC instant of local midnight on Jan 1 of `year` in `zone`. */
export function zonedYearStart(year: number, zone: string): number {
  const guess = Date.UTC(year, 0, 1);
  let t = guess - offsetAt(guess, zone);
  t = guess - offsetAt(t, zone);
  return t;
}

export interface YearWindow {year: number | null; since?: string; until?: string}

/** `--year Y` (default: this year in `zone`), or everything with `all`. */
export function yearWindow(o: {year?: string | number | null; all?: boolean; zone: string; now?: Date}): YearWindow {
  if (o.all) return {year: null};
  const now = o.now ?? new Date();
  const current = Number(new Intl.DateTimeFormat('en-US', {timeZone: o.zone, year: 'numeric'}).format(now));
  const year = o.year === undefined || o.year === null || o.year === '' ? current : Number(o.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(`not a year: ${String(o.year)}`);
  const since = new Date(zonedYearStart(year, o.zone)).toISOString();
  // The next local Jan 1 minus 1 ms: a prompt at 23:59:59.900 on Dec 31 is still this year.
  const until = new Date(zonedYearStart(year + 1, o.zone) - 1).toISOString();
  return {year, since, until};
}
