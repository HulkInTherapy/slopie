import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handOffUpdate, npxInvocation, updateArgs } from '../packages/cli/src/update.js';

vi.mock('node:child_process', () => ({spawn: vi.fn()}));

const current = '1.9.12';
const entry = '/prefix/_npx/hash/node_modules/slopie/bin/slopie.js';
const repo = fileURLToPath(new URL('..', import.meta.url));
let home: string;
let exitCode: typeof process.exitCode;
let fetchMock: ReturnType<typeof vi.fn>;
let stderr: string[];

function registry(version = '1.9.13'): void {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({version})));
}

function childResult(code: number | null = 0, signal: NodeJS.Signals | null = null): EventEmitter {
  const child = Object.assign(new EventEmitter(), {kill: vi.fn()});
  vi.mocked(spawn).mockImplementation(() => {
    queueMicrotask(() => child.emit('exit', code, signal));
    return child as never;
  });
  return child;
}

beforeEach(() => {
  exitCode = process.exitCode;
  home = fs.mkdtempSync(path.join(process.env.SLOPIE_DIR!, '..', 'update-home-'));
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  for (const key of ['CI', 'SLOPIE_UPDATED_FROM', 'SLOPIE_NO_UPDATE', 'SLOPIE_DEV', 'SLOPIE_TEST_REGISTRY', 'npm_config_tag']) vi.stubEnv(key, undefined);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  stderr = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(chunk => { stderr.push(String(chunk)); return true; });
  vi.mocked(spawn).mockReset();
  if (process.platform === 'win32') {
    const npm = path.join(home, 'node_modules', 'npm', 'bin');
    fs.mkdirSync(npm, {recursive: true});
    fs.writeFileSync(path.join(npm, 'npx-cli.js'), '');
    fs.writeFileSync(path.join(home, 'npx.cmd'), '');
    vi.stubEnv('Path', home);
  }
});

afterEach(() => {
  process.exitCode = exitCode;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(home, {recursive: true, force: true});
});

describe('startup updates', () => {
  it('requests metadata only and runs the exact new version with the same arguments and loop guard', async () => {
    registry();
    childResult(42);
    const argv = ['search', 'a "query" & more', '--session', 'foo', '--json'];
    const stdout = vi.spyOn(process.stdout, 'write');
    expect(await handOffUpdate(current, entry, argv, false)).toBe(true);
    const exact = npxInvocation(['--yes', 'slopie@1.9.13', ...argv])!;
    expect(spawn).toHaveBeenCalledWith(exact.command, exact.args, {
      env: expect.objectContaining({SLOPIE_UPDATED_FROM: current}), stdio: 'inherit',
    });
    expect(fetchMock).toHaveBeenCalledWith('https://registry.npmjs.org/slopie/latest', {
      headers: {'User-Agent': 'slopie/1.9.12'}, redirect: 'error', signal: expect.any(AbortSignal),
    });
    expect(process.exitCode).toBe(42);
    expect(stderr).toEqual(['updating slopie 1.9.12 → 1.9.13…\n']);
    expect(stdout).not.toHaveBeenCalled();
  });

  it.each(['1.9.12', '1.9.11', '1.9.12+build.1', '2.0.0-next.1', '02.0.0', '2.0.0\n'])('runs current for %s on latest', async latest => {
    registry(latest);
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    expect(spawn).not.toHaveBeenCalled();
    expect(stderr).toEqual([]);
  });

  it('orders prereleases numerically on the next channel', async () => {
    registry('2.0.0-next.10');
    childResult();
    expect(await handOffUpdate('2.0.0-next.9', entry, [], false)).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://registry.npmjs.org/slopie/next');
  });

  it.each(['offline', 'bad JSON', 'HTTP error'] as const)('quietly runs current on %s', async failure => {
    if (failure === 'offline') fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    if (failure === 'bad JSON') fetchMock.mockResolvedValue(new Response('{'));
    if (failure === 'HTTP error') fetchMock.mockResolvedValue(new Response('{"version":"2.0.0"}', {status: 503}));
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    expect(spawn).not.toHaveBeenCalled();
    expect(stderr).toEqual([]);
  });

  it('aborts a stalled fetch after about 1.5 seconds', async () => {
    fetchMock.mockImplementation((_url, {signal}: {signal: AbortSignal}) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    }));
    const start = Date.now();
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    expect(Date.now() - start).toBeGreaterThanOrEqual(1450);
    expect(Date.now() - start).toBeLessThan(3000);
    expect(spawn).not.toHaveBeenCalled();
    expect(stderr).toEqual([]);
  });

  it('caches metadata only, with private permissions, and rechecks after an hour', async () => {
    registry(current);
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    const file = path.join(home, '.slopie', 'update-check.json');
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(cached).toEqual({checkedAt: expect.any(Number), latest: current});
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    await handOffUpdate(current, entry, [], false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fs.writeFileSync(file, JSON.stringify({...cached, checkedAt: cached.checkedAt - 3600_000}));
    registry(current);
    await handOffUpdate(current, entry, [], false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['SLOPIE_UPDATED_FROM', current], ['SLOPIE_UPDATED_FROM', ''], ['SLOPIE_NO_UPDATE', '1'],
    ['CI', ''], ['CI', 'true'], ['SLOPIE_DEV', '1'],
  ])('skips with %s=%s', async (key, value) => {
    vi.stubEnv(key, value);
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(stderr).toEqual([]);
  });

  it('strips --no-update without changing positional arguments after --', async () => {
    const parsed = updateArgs(['--no-update', 'search', '--', '--no-update']);
    expect(parsed).toEqual({args: ['search', '--', '--no-update'], optOut: true});
    expect(await handOffUpdate(current, entry, parsed.args, parsed.optOut)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips a source checkout', async () => {
    expect(await handOffUpdate(current, path.join(repo, 'packages/cli/bin/slopie.js'), [], false)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([['hook', 'session-start', '--harness', 'claude'], ['hook', 'session-start', '--harness', 'codex'], ['mcp'], ['__audit_worker']].map(args => [args]))('keeps %j offline in npm and plugin installs', async args => {
    for (const plugin of [false, true]) {
      expect(await handOffUpdate(current, entry, ['--codex-dir', '/scratch/codex', ...args], false, plugin)).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(stderr).toEqual([]);
  });

  it('falls back on exit 127', async () => {
    registry();
    childResult(127);
    expect(await handOffUpdate(current, entry, ['audit', '--plain'], false)).toBe(false);
    expect(stderr.at(-1)).toBe("couldn't update, running 1.9.12\n");
  });

  it('falls back when npx cannot start', async () => {
    registry();
    const child = new EventEmitter();
    vi.mocked(spawn).mockImplementation(() => {
      queueMicrotask(() => child.emit('error', Object.assign(new Error('missing npx'), {code: 'ENOENT'})));
      return child as never;
    });
    expect(await handOffUpdate(current, entry, [], false)).toBe(false);
    expect(stderr.at(-1)).toBe("couldn't update, running 1.9.12\n");
  });

  it('propagates a child signal', async () => {
    registry();
    childResult(null, 'SIGTERM');
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    expect(await handOffUpdate(current, entry, [], false)).toBe(true);
    expect(process.exitCode).toBe(143);
    if (process.platform !== 'win32') expect(kill).toHaveBeenCalledWith(process.pid, 'SIGTERM');
  });

  it('prints the global install hint once per installed version', async () => {
    registry();
    childResult();
    const prefix = path.join(home, 'lib');
    fs.mkdirSync(prefix);
    fs.writeFileSync(path.join(prefix, 'slopie.cmd'), '');
    const global = path.join(prefix, 'node_modules', 'slopie', 'bin', 'slopie.js');
    await handOffUpdate(current, global, [], false);
    await handOffUpdate(current, global, [], false);
    expect(stderr.filter(line => line.startsWith('tip:'))).toEqual(['tip: npm i -g slopie@latest to keep the global copy current\n']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves the Windows npm shim on Path and passes raw arguments directly to Node', () => {
    const directory = path.join(home, 'Node with spaces');
    const script = path.join(directory, 'node_modules', 'npm', 'bin', 'npx-cli.js');
    fs.mkdirSync(path.dirname(script), {recursive: true});
    fs.writeFileSync(path.join(directory, 'npx.cmd'), '');
    fs.writeFileSync(script, '');
    const node = path.join(home, 'runtime', 'node.exe');
    const args = ['--yes', 'slopie@1.9.13', '%PATH% & | ^ "quoted"'];
    expect(npxInvocation(args, 'win32', {Path: `"${directory}"`}, node)).toEqual({command: node, args: [script, ...args]});
    expect(npxInvocation(args, 'win32', {}, node)).toBeNull();
  });
});

it.skipIf(process.platform === 'win32')('hands off the npm launcher and both plugin bins against loopback, keeping hooks, MCP and stdout clean', async () => {
  const {spawn: actualSpawn} = await vi.importActual<typeof import('node:child_process')>('node:child_process');
  const built = JSON.parse(fs.readFileSync(path.join(repo, 'packages', 'cli', 'package.json'), 'utf8')).version as string;
  const newer = built.replace(/\d+$/, n => String(Number(n) + 1));
  const installed = path.join(home, 'node_modules', 'slopie');
  const cli = path.join(repo, 'packages', 'cli');
  fs.mkdirSync(path.join(installed, 'dist'), {recursive: true});
  fs.cpSync(path.join(cli, 'bin'), path.join(installed, 'bin'), {recursive: true});
  for (const file of ['package.json', 'dist/potsherd.js', 'dist/update.js']) fs.copyFileSync(path.join(cli, file), path.join(installed, file));
  const fakeNpx = path.join(home, 'npx');
  fs.writeFileSync(fakeNpx, `#!${process.execPath}\nprocess.stdout.write(JSON.stringify({args:process.argv.slice(2), updatedFrom:process.env.SLOPIE_UPDATED_FROM}));\n`, {mode: 0o700});
  const requests: unknown[] = [];
  const server = http.createServer((req, res) => {
    requests.push([req.method, req.url, req.headers['user-agent']]);
    res.end(JSON.stringify({version: newer}));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address() as {port: number};
    const env = {...process.env, PATH: `${home}${path.delimiter}${process.env.PATH}`, NODE_ENV: 'test', SLOPIE_TEST_REGISTRY: `http://127.0.0.1:${address.port}`};
    const run = (command: string, argv: string[]) => new Promise<{code: number | null; stdout: string; stderr: string}>((resolve, reject) => {
      const child = actualSpawn(command, argv, {env, stdio: ['ignore', 'pipe', 'pipe']});
      let stdout = '', stderr = '';
      child.stdout.setEncoding('utf8').on('data', data => {stdout += data;});
      child.stderr.setEncoding('utf8').on('data', data => {stderr += data;});
      child.once('error', reject);
      child.once('close', code => resolve({code, stdout, stderr}));
    });
    const argv = ['search', 'two words & "quoted"', '--json'];
    const expected = {
      code: 0,
      stdout: JSON.stringify({args: ['--yes', `slopie@${newer}`, ...argv], updatedFrom: built}),
      stderr: `updating slopie ${built} → ${newer}…\n`,
    };
    const npmEntry = path.join(installed, 'bin', 'slopie.js');
    expect(await run(process.execPath, [npmEntry, 'mcp'])).toEqual({code: 0, stdout: '', stderr: ''});
    const pluginBins: string[] = [];
    for (const plugin of ['claude-code', 'codex']) {
      const fixture = path.join(home, plugin);
      for (const subdir of ['bin', 'dist', 'hooks']) fs.mkdirSync(path.join(fixture, subdir), {recursive: true});
      for (const file of ['bin/potsherd', 'hooks/session-start.sh', 'package.json']) fs.copyFileSync(path.join(repo, 'plugins', plugin, file), path.join(fixture, file));
      fs.copyFileSync(path.join(cli, 'dist', 'potsherd.js'), path.join(fixture, 'dist', 'potsherd.js'));
      const bin = path.join(fixture, 'bin', 'potsherd');
      expect(await run('sh', [path.join(fixture, 'hooks', 'session-start.sh')])).toEqual({code: 0, stdout: '', stderr: ''});
      expect(await run('sh', [bin, 'mcp'])).toEqual({code: 0, stdout: '', stderr: ''});
      pluginBins.push(bin);
    }
    expect(requests).toEqual([]);
    expect(await run(process.execPath, [npmEntry, ...argv])).toEqual(expected);
    for (const bin of pluginBins) expect(await run('sh', [bin, ...argv])).toEqual(expected);
    expect(requests).toEqual([['GET', '/slopie/latest', `slopie/${built}`]]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
}, 15_000);
