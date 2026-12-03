import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterAll, describe, expect, it} from 'vitest';
import {storyRecording} from '../audit-ui/story-fixture.js';

// Runs the real binary in a pseudo-terminal (python3's pty, as in CI) on a SYNTHETIC recording,
// interrupts mid-trailer and checks the terminal is handed back and the exit code is 130.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const bin = path.join(repo, 'packages', 'cli', 'bin', 'slopie.js');
const python = process.platform === 'win32' ? null : ['python3'].find(p => spawnSync(p, ['-c', 'import pty'], {stdio: 'ignore'}).status === 0) ?? null;
const built = fs.existsSync(path.join(repo, 'packages', 'cli', 'dist', 'potsherd.js'));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-pty-'));
afterAll(() => fs.rmSync(root, {recursive: true, force: true}));

const DRIVER = `
import os, pty, sys, time, select, json
cmd = json.loads(sys.argv[1]); env = json.loads(sys.argv[2])
pid, fd = pty.fork()
if pid == 0:
    os.environ.update(env); os.execvp(cmd[0], cmd)
import fcntl, termios, struct
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 100, 0, 0))
out = b''
def pump(t):
    global out
    end = time.time() + t
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try: out += os.read(fd, 65536)
            except OSError: return
deadline = time.time() + 10
while b'\\x1b[?1049h' not in out and time.time() < deadline: pump(0.1)
pump(0.8)
if sys.argv[3] == 'SIGTERM':
    os.kill(pid, 15)
else:
    os.write(fd, b'xy\\x03z')
status = None
deadline = time.time() + 10
while status is None and time.time() < deadline:
    pump(0.1)  # keep draining, or a full pty buffer blocks the child
    p, st = os.waitpid(pid, os.WNOHANG)
    if p: status = st
if status is None:
    os.kill(pid, 9); _, status = os.waitpid(pid, 0)
sys.stdout.write(json.dumps({'code': os.waitstatus_to_exitcode(status), 'tail': out[-400:].decode('utf8', 'replace'), 'entered': b'\\x1b[?1049h' in out}))
`;

describe.skipIf(!python || !built)('trailer in a real pty', () => {
  it.each(['Ctrl-C', 'SIGTERM'])('%s restores the terminal and exits 130', {timeout: 40_000}, interrupt => {
    const rec = path.join(root, `rec-${interrupt}.json`);
    fs.writeFileSync(rec, JSON.stringify(storyRecording()));
    const env = {SLOPIE_AUDIT_FIXTURE: rec, SLOPIE_AUDIT_FIXTURE_SPEED: '8', SLOPIE_NO_SYNC: '1', SLOPIE_NO_OPEN: '1', SLOPIE_DIR: path.join(root, 'slopie'),
      TERM: 'xterm-256color', COLORTERM: 'truecolor', HOME: root,
      // A display, so the trailer route runs (CI has none, which would pick the terminal-story fallback).
      DISPLAY: ':0', SSH_CONNECTION: '', SSH_TTY: '', SSH_CLIENT: ''};
    const raw = execFileSync(python!, ['-c', DRIVER, JSON.stringify([process.execPath, bin, 'wrapped', '--no-open', '--all']), JSON.stringify(env), interrupt], {encoding: 'utf8', timeout: 30_000});
    const r = JSON.parse(raw) as {code: number; tail: string; entered: boolean};
    expect(r.entered, r.tail).toBe(true);
    expect(r.code, r.tail).toBe(130);
    expect(r.tail).toContain('\x1b[?25h\x1b[?1049l');
  });
});
