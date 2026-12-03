/** Opening the page: the platform's own opener, with no shell, and an honest answer about whether it worked. */
import {spawn} from 'node:child_process';
import process from 'node:process';

/** True when a browser can plausibly be shown: not over SSH, and on Linux only with a display. */
export function hasDisplay(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): boolean {
  if (env['SSH_CONNECTION'] || env['SSH_TTY'] || env['SSH_CLIENT']) return false;
  if (platform === 'darwin' || platform === 'win32') return true;
  return Boolean(env['DISPLAY'] || env['WAYLAND_DISPLAY']);
}

/** The opener and its argv. The path is always one argv entry and never goes through a shell (no cmd.exe on Windows). */
export function openerFor(file: string, platform: NodeJS.Platform = process.platform): [string, string[]] {
  if (platform === 'darwin') return ['open', [file]];
  if (platform === 'win32') return ['explorer.exe', [file]];
  return ['xdg-open', [file]];
}

/**
 * Resolves true once the opener exits 0 (or is still running after `graceMs`, as some openers stay up),
 * false when it cannot start, exits non-zero, or there is no display to open on.
 * Note: explorer.exe exits 1 even on success, so on Windows a started process counts as opened.
 */
export function openFile(file: string, o: {opener?: [string, string[]]; graceMs?: number; env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform} = {}): Promise<boolean> {
  const env = o.env ?? process.env, platform = o.platform ?? process.platform;
  if (env['SLOPIE_NO_OPEN'] === '1' || (!o.opener && !hasDisplay(env, platform))) return Promise.resolve(false);
  const [cmd, args] = o.opener ?? openerFor(file, platform);
  return new Promise(resolve => {
    let done = false;
    const finish = (ok: boolean) => { if (!done) { done = true; clearTimeout(timer); resolve(ok); } };
    const timer = setTimeout(() => { finish(true); }, o.graceMs ?? 2500);
    try {
      const child = spawn(cmd, args, {detached: true, stdio: 'ignore', windowsHide: true, shell: false});
      child.on('error', () => finish(false));
      child.on('exit', code => finish(code === 0 || (platform === 'win32' && !o.opener && code === 1)));
      child.unref();
    } catch {
      finish(false);
    }
  });
}
