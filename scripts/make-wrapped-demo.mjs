#!/usr/bin/env node
/**
 * The Wrapped page for a SYNTHETIC year (README screenshots): bundles scripts/wrapped-demo-entry.ts
 * with the same `?raw` loader the CLI build uses, and runs it.
 *
 *   node scripts/make-wrapped-demo.mjs /tmp/wrapped-demo.html
 */
import {build} from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = {name: 'raw', setup(b) {
  b.onResolve({filter: /\?raw$/}, a => ({path: path.resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw'}));
  b.onLoad({filter: /.*/, namespace: 'raw'}, a => ({contents: fs.readFileSync(a.path, 'utf8'), loader: 'text'}));
}};
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-demo-')), 'demo.mjs');
await build({entryPoints: [path.join(repo, 'scripts', 'wrapped-demo-entry.ts')], outfile: tmp, bundle: true, platform: 'node', format: 'esm', plugins: [raw],
  alias: {'@potsherd/core': path.join(repo, 'packages', 'core', 'src', 'index.ts')}, external: ['better-sqlite3'], logLevel: 'error'});
execFileSync(process.execPath, [tmp], {stdio: 'inherit', env: {...process.env, WRAPPED_DEMO_OUT: path.resolve(process.argv[2] ?? 'wrapped-demo.html')}});
fs.rmSync(path.dirname(tmp), {recursive: true, force: true});
