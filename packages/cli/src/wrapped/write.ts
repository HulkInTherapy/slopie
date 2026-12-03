/**
 * Writing the page privately: the directory is 0700 and must be a real directory owned by this user,
 * the target must not be a symlink or someone else's file, and the bytes land in a fresh 0600 temp
 * file (created exclusively, random name, same directory) that is renamed over the target in one step.
 */
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

export class UnsafePathError extends Error {}

const uid = typeof process.getuid === 'function' ? process.getuid() : null;

function checkOwned(p: string, st: fs.Stats, what: string): void {
  if (st.isSymbolicLink()) throw new UnsafePathError(`refusing to write: ${what} ${p} is a symlink`);
  if (uid !== null && st.uid !== uid) throw new UnsafePathError(`refusing to write: ${what} ${p} is not owned by you`);
}

/** mkdir -p with 0700 for what it creates; every directory from `base` down to `dir` must be a real directory owned by you. */
export function privateDir(base: string, dir: string): void {
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  const rel = path.relative(base, dir);
  const chain = [base, ...rel.split(path.sep).filter(Boolean).map((_, i, parts) => path.join(base, ...parts.slice(0, i + 1)))];
  for (const p of chain) {
    const st = fs.lstatSync(p);
    checkOwned(p, st, 'directory');
    if (!st.isDirectory()) throw new UnsafePathError(`refusing to write: ${p} is not a directory`);
  }
  fs.chmodSync(dir, 0o700);
}

export function writePrivateFile(dir: string, name: string, content: string): string {
  const file = path.join(dir, name);
  let existing: fs.Stats | null = null;
  try { existing = fs.lstatSync(file); } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
  if (existing) {
    checkOwned(file, existing, 'file');
    if (!existing.isFile()) throw new UnsafePathError(`refusing to write: ${file} is not a regular file`);
  }
  const tmp = path.join(dir, `.${name}.${randomBytes(8).toString('hex')}.tmp`);
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
    return file;
  } catch (err) {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* already closed */ }
    try { fs.unlinkSync(tmp); } catch { /* never created */ }
    throw err;
  }
}
