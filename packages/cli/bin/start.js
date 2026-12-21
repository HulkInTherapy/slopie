import {fileURLToPath} from 'node:url';
import {auditSplash} from './audit-splash.js';
import manifest from '../package.json' with {type: 'json'};

export async function start() {
  const {handOffUpdate, updateArgs} = await import('../dist/update.js');
  const {args, optOut} = updateArgs(process.argv.slice(2));
  if (await handOffUpdate(manifest.version, fileURLToPath(import.meta.url), args, optOut)) return;
  process.argv.splice(2, process.argv.length - 2, ...args);
  auditSplash(args);
  await import('../dist/potsherd.js');
}
