import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(path.join(here, 'dist'), { recursive: true });

// @potsherd/core is bundled in rather than published separately: one npm
// package means `npx potsherd audit` resolves one thing.
//
// External only if it cannot be bundled: better-sqlite3 is a native addon, loaded lazily (the search index
// falls back to node:sqlite without it). Everything else, commander included, is bundled, so the bundle runs
// beside an empty node_modules (a plugin install is a git clone with no install step).
const external = ['better-sqlite3'];

// `import css from './page.css?raw'` inlines a file's text (the Wrapped page's styles and runtime).
// Vitest/Vite understand `?raw` natively, so tests and the bundle read the same files.
const raw = {
  name: 'raw',
  setup(b) {
    // Module ids are repo-relative so the bundle never carries the builder's checkout path.
    const root = path.resolve(here, '..', '..');
    b.onResolve({filter: /\?raw$/}, args => ({path: path.relative(root, path.resolve(args.resolveDir, args.path.slice(0, -4))).split(path.sep).join('/'), namespace: 'raw'}));
    b.onLoad({filter: /.*/, namespace: 'raw'}, args => ({contents: readFileSync(path.join(root, args.path), 'utf8'), loader: 'text'}));
  },
};

const targets = [
  { in: 'src/update.ts', out: 'dist/update.js' },
  { in: 'src/index.ts', out: 'dist/potsherd.js' },
  { in: 'src/audit-native-worker.ts', out: 'dist/audit-native-worker.js' },
  { in: 'src/records-worker.ts', out: 'dist/records-worker.js' },
];

for (const t of targets) {
  await build({
    // Stable source labels and wrapper keys regardless of the caller's cwd.
    absWorkingDir: path.resolve(here, '..', '..'),
    entryPoints: [path.join(here, t.in)],
    outfile: path.join(here, t.out),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    sourcemap: true,
    external,
    plugins: [raw],
    logLevel: 'info',
    banner: {
      js: "import { createRequire as __potsherdCreateRequire } from 'node:module';\nconst require = __potsherdCreateRequire(import.meta.url);",
    },
  });
}

writeFileSync(path.join(here, 'dist', '.gitkeep'), '');

// The published package carries its own licence and credit. The originals live
// at the repo root; npm only packs files inside the package directory.
const repo = path.resolve(here, '..', '..');
for (const file of ['LICENSE', 'NOTICE', 'README.md']) {
  const from = path.join(repo, file);
  if (existsSync(from)) copyFileSync(from, path.join(here, file));
}

// Third-party licences (data, code and the Wrapped page's embedded fonts) travel with the package.
rmSync(path.join(here, 'licenses'), {recursive: true, force: true}); // no stale licence for a font that left
mkdirSync(path.join(here, 'licenses'), {recursive: true});
for (const file of readdirSync(path.join(repo, 'licenses'))) {
  if (file.endsWith('.txt')) copyFileSync(path.join(repo, 'licenses', file), path.join(here, 'licenses', file));
}
