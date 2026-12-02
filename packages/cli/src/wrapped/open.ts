/** Opening the page: the platform's own opener, detached, never awaited. No display, no opener. */
import {spawn} from 'node:child_process';
import process from 'node:process';

/** True when a browser can plausibly be shown: not over SSH, and on Linux only with a display. */
export function hasDisplay(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): boolean {
  if (env['SSH_CONNECTION'] || env['SSH_TTY'] || env['SSH_CLIENT']) return false;
  if (platform === 'darwin' || platform === 'win32') return true;
  return Boolean(env['DISPLAY'] || env['WAYLAND_DISPLAY']);
}

export function openerFor(file: string, platform: NodeJS.Platform = process.platform): [string, string[]] {
  if (platform === 'darwin') return ['open', [file]];
  if (platform === 'win32') return ['cmd', ['/c', 'start', '""', file]];
  return ['xdg-open', [file]];
}

/** Fire and forget. Returns false when the opener could not be started. */
export function openFile(file: string): boolean {
  if (process.env['SLOPIE_NO_OPEN'] === '1') return false;
  try {
    const [cmd, args] = openerFor(file);
    const child = spawn(cmd, args, {detached: true, stdio: 'ignore', windowsHide: true});
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
