#!/usr/bin/env node
/**
 * Writes packages/cli/src/wrapped/assets.ts: the Wrapped page's illustrations as base64, re-encoded small.
 *
 *   node scripts/embed-wrapped-assets.mjs [folder]          (default ~/slopie-work/wrapped26-assets-v3)
 *
 * The folder's manifest.json lists the files (an array of names, or of {file|name|path}, or {files|assets: …});
 * without one, every file in the folder is considered. Recognised names:
 *
 *   (night-)emblem-<id>.(webp|png)       personality emblems, transparent    ≤ 440 px   (a page carries only its own)
 *   plush-wardrobe.png          receipt, scarf, headphones, hard hat    2×2 atlas, 320 px per pose
 *   guide-wave, plush-<pose>    the companion's other poses                 320 px
 *   scene-<name>.(webp|png|jpg)  soft background scenes              ≤ 720 px
 *   hero-2026-(light|dark).*     the sculpted year numerals          ≤ 880 px
 *   grain-tile.png               the 256 px stipple tile             kept as PNG when ≤ 80 KB
 *
 * Every image goes through cwebp (libwebp) with a per-kind size and quality, so the page stays under its cap.
 * Without cwebp the original bytes are embedded when they already fit the per-kind budget. Anything missing
 * is fine: the page draws a procedural fallback for every asset.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const dir = path.resolve(process.argv[2] ?? path.join(os.homedir(), 'slopie-work', 'wrapped26-assets-v3'));
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'cli', 'src', 'wrapped', 'assets.ts');

/** kind: [match, max px (long side), quality, budget bytes] */
const KINDS = [
  ['emblem', /^(?:night-)?emblem-[a-z0-9-]+\.(webp|png)$/, 440, 88, 48_000],
  ['snow', /^snow-(light|night)\.webp$/, 1440, 87, 92_000],
  ['wardrobe', /^plush-wardrobe\.png$/, 640, 87, 100_000],
  ['pose', /^(guide-wave|plush-(purse|letter|party|storm|love|pilot|folders|megaphone|pencil))\.(webp|png)$/, 320, 84, 35_000],
  ['guide', /^(?:night-)?guide\.webp$/, 340, 85, 40_000],
  ['scene', /^scene-[a-z0-9-]+\.(webp|png|jpe?g)$/, 720, 80, 60_000],
  ['hero', /^hero-2026-(light|dark)\.(webp|png)$/, 880, 88, 90_000],
];

function listed() {
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  let m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  if (!Array.isArray(m)) m = m.files ?? m.assets ?? Object.values(m).flat();
  return m.map(x => (typeof x === 'string' ? x : x.file ?? x.name ?? x.path)).filter(Boolean).map(x => path.basename(String(x)));
}

const hasCwebp = (() => { try { execFileSync('cwebp', ['-version'], {stdio: 'ignore'}); return true; } catch { return false; } })();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-assets-'));

function encode(file, max, q) {
  const o = path.join(tmp, 'x.webp');
  execFileSync('cwebp', ['-quiet', '-q', String(q), '-alpha_q', '85', '-m', '6', '-sharp_yuv', '-metadata', 'none', '-resize', String(max), '0', file, '-o', o]);
  return fs.readFileSync(o);
}

const rows = [], report = [];
let total = 0;
// one entry per logical key; the lossless PNG master is preferred as the source over a pre-made webp
const byKey = new Map();
for (const name of [...new Set(listed())].sort()) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file) || !fs.statSync(file).size) continue;
  const key = name.replace(/\.[a-z]+$/, '');
  const prev = byKey.get(key);
  if (!prev || (name.endsWith('.png') && !prev.endsWith('.png'))) byKey.set(key, name);
}
for (const [key, name] of [...byKey].sort()) {
  const file = path.join(dir, name);
  if (key === 'grain-tile') {
    const buf = fs.readFileSync(file);
    if (name.endsWith('.png') && buf.length <= 80_000) { rows.push(`  'grain-tile': {type: 'png', b64: '${buf.toString('base64')}'},`); total += buf.length; report.push([key, buf.length]); }
    else console.warn(`skip ${name}: ${buf.length} B > 80 KB (the page draws its own stipple)`);
    continue;
  }
  const kind = KINDS.find(k => k[1].test(name));
  if (!kind) continue;
  let [, , max, q, budget] = kind;
  let buf = null;
  if (hasCwebp) {
    // lower the quality until the budget holds
    try { for (let qq = q; qq >= 30 && (!buf || buf.length > budget); qq -= 8) buf = encode(file, max, qq); }
    catch { console.warn(`skip ${name}: cwebp could not read it`); continue; }
  } else if (name.endsWith('.webp')) buf = fs.readFileSync(file);
  if (!buf || buf.length > budget * 1.15) { console.warn(`skip ${name}: ${buf ? buf.length + ' B over budget' : 'needs cwebp'}`); continue; }
  rows.push(`  '${key}': {type: 'webp', b64: '${buf.toString('base64')}'},`);
  total += buf.length; report.push([key, buf.length]);
}
fs.rmSync(tmp, {recursive: true, force: true});

fs.writeFileSync(out, `/**
 * The Wrapped page's illustrations (plush poses, personality emblems, scenes, the 2026 hero and grain tile),
 * as base64, generated by scripts/embed-wrapped-assets.mjs. Every one is optional: the page draws a procedural
 * fallback for anything missing, so nothing here is required to build. A page carries only the assets its
 * slides use, and only the user's own emblem.
 */
export interface WrappedAsset {type: 'webp' | 'png'; b64: string}
export const ASSETS: Readonly<Record<string, WrappedAsset>> = {${rows.length ? '\n' + rows.join('\n') + '\n' : ''}};
`);
for (const [k, n] of report) console.log(`${k.padEnd(28)} ${(n / 1024).toFixed(1).padStart(6)} KB`);
console.log(`wrote ${out}: ${rows.length} assets, ${(total / 1024).toFixed(0)} KB (${(total * 4 / 3 / 1024).toFixed(0)} KB as base64)`);
