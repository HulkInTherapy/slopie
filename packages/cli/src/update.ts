import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { firstOperand } from './bare.js';

const HOUR = 60 * 60 * 1000;
const REGISTRY = 'https://registry.npmjs.org';
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i;
type Channel = 'latest' | 'next';
type Version = { core: string[]; pre: string[] };
type Cache = { checkedAt: number; latest: string; channel?: 'next'; hinted?: string[] };
type Exit = { code: number | null; signal: NodeJS.Signals | null };

function parseVersion(value: unknown): Version | null {
  const m = typeof value === 'string' && value.match(SEMVER);
  if (!m || m[0] !== value) return null;
  const pre = m[4]?.split('.') ?? [];
  if (pre.some(id => /^0\d+$/.test(id))) return null;
  return {core: m.slice(1, 4), pre};
}

function compareIdentifier(a: string, b: string): number {
  const aNumeric = /^\d+$/.test(a), bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric && a.length !== b.length) return a.length - b.length;
  if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
  return a < b ? -1 : Number(a > b);
}

function isNewer(latest: Version, current: Version): boolean {
  for (const [i, id] of latest.core.entries()) {
    const order = compareIdentifier(id, current.core[i]!);
    if (order) return order > 0;
  }
  if (!latest.pre.length || !current.pre.length) return latest.pre.length < current.pre.length;
  for (const [i, id] of latest.pre.entries()) {
    const previous = current.pre[i];
    if (previous === undefined) return true;
    const order = compareIdentifier(id, previous);
    if (order) return order > 0;
  }
  return false;
}

/** Strip the updater's flag from CLI options, leaving operands after `--` intact. */
export function updateArgs(args: readonly string[]): {args: string[]; optOut: boolean} {
  const separator = args.indexOf('--');
  const options = separator < 0 ? args : args.slice(0, separator);
  const filtered = options.filter(arg => arg !== '--no-update');
  return {args: separator < 0 ? filtered : [...filtered, ...args.slice(separator)], optOut: filtered.length !== options.length};
}

function installKind(entry: string): 'npm' | 'global' | null {
  const normalized = entry.replaceAll('\\', '/');
  const packagePath = /^(.*?)\/node_modules\/slopie\//.exec(normalized)?.[1];
  if (packagePath === undefined) return null;
  if (packagePath.split('/').includes('_npx')) return 'npm';
  // npm's prefix contains lib/node_modules on POSIX and the command shim on Windows.
  const global = process.platform === 'win32'
    ? fs.existsSync(path.join(packagePath, 'slopie.cmd'))
    : packagePath.endsWith('/lib');
  return global ? 'global' : 'npm';
}

function readCache(file: string): Cache | null {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Number.isFinite(data?.checkedAt) && parseVersion(data.latest)) {
      return {
        checkedAt: data.checkedAt,
        latest: data.latest,
        ...(data.channel === 'next' ? {channel: 'next'} : {}),
        ...(Array.isArray(data.hinted) ? {hinted: data.hinted.filter((version: unknown) => parseVersion(version))} : {}),
      };
    }
  } catch { /* no usable cache */ }
  return null;
}

/** Keep readers off partial writes and claim the global hint once across concurrent launches. */
function saveCache(file: string, data: Cache, hintFor?: string): boolean {
  const lock = `${file}.lock`;
  const temp = `${lock}/cache.json`;
  try {
    fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
    fs.mkdirSync(lock, {mode: 0o700});
  } catch { return false; }
  try {
    const current = readCache(file);
    const hinted = current?.hinted ?? [];
    const showHint = hintFor !== undefined && !hinted.includes(hintFor);
    if (showHint) hinted.push(hintFor);
    const newest = current && current.checkedAt > data.checkedAt ? current : data;
    fs.writeFileSync(temp, JSON.stringify({...newest, ...(hinted.length ? {hinted} : {})}), {mode: 0o600});
    fs.renameSync(temp, file);
    return showHint;
  } catch { return false; }
  finally {
    try { fs.unlinkSync(temp); } catch { /* rename already removed it */ }
    try { fs.rmdirSync(lock); } catch { /* cache cleanup is best effort */ }
  }
}

async function checkRegistry(version: string, channel: Channel): Promise<Cache | null> {
  try {
    const testRegistry = process.env.NODE_ENV === 'test' && process.env.SLOPIE_TEST_REGISTRY;
    const origin = testRegistry ? new URL(testRegistry) : new URL(REGISTRY);
    if (testRegistry && (origin.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(origin.hostname) || origin.username || origin.password)) return null;
    const response = await fetch(new URL(`/slopie/${channel}`, origin).href, {
      headers: {'User-Agent': `slopie/${version}`},
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return null;
    }
    const data = await response.json();
    const latest = data && typeof data === 'object' && 'version' in data ? data.version : null;
    if (typeof latest !== 'string' || !parseVersion(latest)) return null;
    return {checkedAt: Date.now(), latest, ...(channel === 'next' ? {channel} : {})};
  } catch { return null; }
}

export function npxInvocation(args: string[], platform = process.platform, env = process.env, node = process.execPath): {command: string; args: string[]} | null {
  if (platform !== 'win32') return {command: 'npx', args};
  const windowsPath = Object.entries(env).find(([name]) => name.toLowerCase() === 'path')?.[1] ?? '';
  for (const raw of [...windowsPath.split(';'), path.dirname(node)]) {
    const dir = raw.replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(dir) || !fs.existsSync(path.join(dir, 'npx.cmd'))) continue;
    // Run the JS entry behind npm's npx.cmd. cmd.exe would interpret user arguments as shell syntax.
    const script = path.join(dir, 'node_modules', 'npm', 'bin', 'npx-cli.js');
    if (fs.existsSync(script)) return {command: node, args: [script, ...args]};
  }
  return null;
}

async function runNpx(version: string, current: string, args: string[]): Promise<Exit | null> {
  const invocation = npxInvocation(['--yes', `slopie@${version}`, ...args]);
  if (!invocation) return null;
  try {
    const child = spawn(invocation.command, invocation.args, {
      stdio: 'inherit',
      env: {...process.env, SLOPIE_UPDATED_FROM: current},
    });
    const signals = ['SIGINT', 'SIGTERM', ...(process.platform === 'win32' ? [] : ['SIGHUP', 'SIGQUIT'])] as NodeJS.Signals[];
    const forward = (signal: NodeJS.Signals) => { child.kill(signal); };
    for (const signal of signals) process.on(signal, forward);
    try {
      return await new Promise<Exit | null>(resolve => {
        child.once('error', () => resolve(null));
        child.once('exit', (code, signal) => resolve(code === 127 ? null : {code, signal}));
      });
    } finally {
      for (const signal of signals) process.off(signal, forward);
    }
  } catch { return null; }
}

function status(text: string, args: string[], dim = false): void {
  const color = dim && process.stderr.isTTY && !('NO_COLOR' in process.env) && !args.includes('--no-color') && process.env.TERM !== 'dumb';
  process.stderr.write(color ? `\x1b[2m${text}\x1b[0m\n` : `${text}\n`);
}

/** True once the update child has run and the caller should exit with its result. */
export async function handOffUpdate(version: string, entry: string, args: string[], optOut: boolean, plugin = false): Promise<boolean> {
  const env = process.env;
  if (optOut || env.SLOPIE_NO_UPDATE === '1' || env.CI !== undefined || env.SLOPIE_DEV !== undefined || env.SLOPIE_UPDATED_FROM !== undefined) return false;
  const verb = firstOperand(args);
  if (verb === 'hook' || verb === 'mcp' || verb === '__audit_worker') return false;
  const kind = plugin ? 'plugin' : installKind(entry);
  const current = parseVersion(version);
  if (!kind || !current) return false;

  const next = env.npm_config_tag === 'next' || current.pre[0] === 'next';
  const file = path.join(os.homedir(), '.slopie', 'update-check.json');
  const cached = readCache(file);
  const age = cached ? Date.now() - cached.checkedAt : -1;
  const fresh = cached && (cached.channel === 'next') === next && age >= 0 && age < HOUR;
  const data = fresh ? cached : await checkRegistry(version, next ? 'next' : 'latest');
  if (!data) return false;

  const latest = parseVersion(data.latest)!;
  const updating = (next || !latest.pre.length) && isNewer(latest, current);
  const hintFor = updating && kind === 'global' && !cached?.hinted?.includes(version) ? version : undefined;
  const showHint = (!fresh || hintFor !== undefined) && saveCache(file, data, hintFor);
  if (!updating) return false;

  status(`updating slopie ${version} → ${data.latest}…`, args);
  if (showHint) status('tip: npm i -g slopie@latest to keep the global copy current', args, true);
  const exit = await runNpx(data.latest, version, args);
  if (!exit) {
    status(`couldn't update, running ${version}`, args, true);
    return false;
  }

  process.exitCode = exit.code ?? (exit.signal ? 128 + os.constants.signals[exit.signal] : 1);
  if (exit.signal && process.platform !== 'win32') process.kill(process.pid, exit.signal);
  return true;
}
