/**
 * Writes the Wrapped page for an entirely SYNTHETIC year (the story fixture in tests/audit-ui plus a
 * seeded 2026 calendar), for the README screenshots:
 *
 *   node scripts/make-wrapped-demo.mjs /tmp/wrapped-demo.html     (bundles this file, then runs it)
 *
 * No real history is read. Every name, phrase and number comes from tests/audit-ui/story-fixture.ts
 * or from the seeded generator below.
 */
import fs from 'node:fs';
import {storySnapshot} from '../tests/audit-ui/story-fixture.js';
import {wrappedModel} from '../packages/cli/src/wrapped/model.js';
import {renderWrappedPage} from '../packages/cli/src/wrapped/page.js';

let seed = 20_261_231;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const snap = storySnapshot();
const activity: {date: string; count: number}[] = [];
for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2026, 11, 3); t += 86_400_000) {
  const d = new Date(t), month = d.getUTCMonth(), weekend = d.getUTCDay() % 6 === 0;
  const busy = 0.35 + month / 16 - (weekend ? 0.2 : 0);
  if (rand() < busy) activity.push({date: d.toISOString().slice(0, 10), count: Math.round(2 + rand() * 30 * busy + (month > 7 ? rand() * 20 : 0))});
}
const story = (snap.launch as {story: {totals: {tokens: number; firstAt: string | null}; cards: unknown[]; timezone: string;
  highlights: {firstPrompt: Record<string, unknown> | null; latestPrompt: Record<string, unknown> | null}}}).story;
story.totals.tokens = 8_412_000_000;
story.totals.firstAt = '2026-01-02T23:04:00.000Z';
story.timezone = 'UTC';
story.highlights.firstPrompt = {...story.highlights.firstPrompt, day: '2026-01-02', at: '2026-01-02T23:04:00.000Z'};
story.highlights.latestPrompt = {...story.highlights.latestPrompt, day: '2026-12-02', at: '2026-12-02T18:41:00.000Z'};
// a made-up curve of median prompt length by month
const words = [32, 28, 41, 37, 52, 48, 66, 81, 95, 120, 151, 189];
story.cards.push({id: 'prompt_length_evolution', kind: 'trend', section: 'craft', headline: '', support: '', numbers: {ratio: 5.9},
  chart: {type: 'line', series: [{name: 'median words', points: words.map((y, i) => ({x: `2026-${String(i + 1).padStart(2, '0')}`, y}))}]},
  confidence: 1, wow: 1, surprise: 1, score: 1, rank: 0, public: null});
const page = renderWrappedPage(wrappedModel({...snap, activity, tools: {total: 28410, distinct: 14, rows: [
  {name: 'Bash', calls: 10625}, {name: 'Read', calls: 7970}, {name: 'Edit', calls: 4150},
  {name: 'Grep', calls: 2650}, {name: 'Write', calls: 1580}, {name: 'MCP tools', calls: 1435},
]}}, {year: 2026, name: 'Robin'}));
const out = process.env['WRAPPED_DEMO_OUT'] ?? 'wrapped-demo.html';
fs.writeFileSync(out, page);
console.log('wrote', out);
