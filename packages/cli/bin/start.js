import {fileURLToPath} from 'node:url';
import {auditSplash, wakeLine} from './audit-splash.js';
import manifest from '../package.json' with {type: 'json'};

export async function start() {
  const {handOffUpdate, updateArgs} = await import('../dist/update.js');
  const {args, optOut} = updateArgs(process.argv.slice(2));
  wakeLine(args); // something on screen before anything slow: the update check, then loading the bundle
  if (await handOffUpdate(manifest.version, fileURLToPath(import.meta.url), args, optOut)) return;
  process.argv.splice(2, process.argv.length - 2, ...args);
  auditSplash(args);
  await import('../dist/potsherd.js');
}
