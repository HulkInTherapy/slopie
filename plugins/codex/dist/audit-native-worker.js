import { createRequire as __potsherdCreateRequire } from 'node:module';
const require = __potsherdCreateRequire(import.meta.url);

// packages/cli/src/audit-native-worker.ts
import { workerData } from "node:worker_threads";

// packages/core/src/analytics/scan-pool.ts
import { Worker as Worker2, parentPort as parentPort2 } from "node:worker_threads";

// packages/core/src/analytics/t3-reader.ts
import { Worker, parentPort } from "node:worker_threads";

// packages/core/src/sources/t3code.ts
import path2 from "node:path";

// packages/core/src/audit-sqlite.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";

// packages/core/src/sqlite-driver.ts
import { createRequire } from "node:module";
var NoSqliteError = class extends Error {
  constructor(tried2) {
    super(
      "no sqlite driver on this machine, so nothing that reads the index can run \u2014 audit, guard and doctor still work"
    );
    this.tried = tried2;
    this.name = "NoSqliteError";
  }
  fix = "npm install better-sqlite3   # or use Node 22.5 or newer";
};
var require_ = createRequire(import.meta.url);
var cached;
var tried = [];
function driver() {
  if (cached !== void 0) return cached;
  const forced = process.env["POTSHERD_SQLITE"];
  const order = forced === "node" ? ["node:sqlite"] : forced === "better-sqlite3" ? ["better-sqlite3"] : ["better-sqlite3", "node:sqlite"];
  for (const kind2 of order) {
    const d = kind2 === "better-sqlite3" ? loadBetterSqlite() : loadNodeSqlite();
    if (d) {
      cached = d;
      return d;
    }
  }
  cached = null;
  return null;
}
function openDatabase(file, opts = {}) {
  const d = driver();
  if (!d) throw new NoSqliteError([...tried]);
  return d.open(file, opts);
}
function loadBetterSqlite() {
  try {
    const mod = require_("better-sqlite3");
    const Ctor = mod.default ?? mod;
    return {
      kind: "better-sqlite3",
      openSnapshot: (bytes) => new Ctor(bytes, { readonly: true }),
      open: (file, o) => new Ctor(file, {
        ...o.readonly ? { readonly: true } : {},
        ...o.fileMustExist ? { fileMustExist: true } : {}
      })
    };
  } catch (err) {
    tried.push(`better-sqlite3: ${err?.message ?? String(err)}`);
    return null;
  }
}
var quieted = false;
function quietExperimentalSqliteWarning() {
  if (quieted || process.env["POTSHERD_SQLITE_WARN"] === "1") return;
  quieted = true;
  const existing = process.listeners("warning");
  process.removeAllListeners("warning");
  process.on("warning", (w) => {
    if (w?.name === "ExperimentalWarning" && /\bSQLite\b/.test(w.message ?? "")) return;
    for (const fn of existing) fn(w);
  });
}
function loadNodeSqlite() {
  try {
    quietExperimentalSqliteWarning();
    const mod = require_("node:sqlite");
    return {
      kind: "node:sqlite",
      open: (file, o) => wrap(
        new mod.DatabaseSync(file, {
          ...o.readonly ? { readOnly: true } : {},
          // `open: true` is the default; naming it makes the readOnly line
          // above read as the only difference between the two cases.
          open: true,
          // Loadable extensions are refused at *construction* unless this is
          // set, and `enableLoadExtension(true)` afterwards then throws
          // "Cannot enable extension loading because it was disabled at
          // database creation". Without it migration 4 declines and this
          // driver silently has no vector search — where in fact
          // `sqlite-vec` loads into `node:sqlite` perfectly well, verified
          // on the reference machine.
          //
          // It enables the API, not a load: `vec.ts` is the only caller and
          // it passes `sqlite-vec`'s own `getLoadablePath()`. No path from a
          // transcript, a config file or an argument reaches `loadExtension`.
          allowExtension: true,
          // FIX-H2, and it is a **Node version** difference, not a platform
          // one. From v24.19.0 `node:sqlite` turns `SQLITE_DBCONFIG_DEFENSIVE`
          // **on** by default; v24.9.0 did not. Under defensive mode
          // `PRAGMA writable_schema = ON` is **accepted and silently ignored**
          // — it reads back as 0 — and the `DELETE FROM sqlite_master` that
          // migration 10 needs is then refused outright:
          //
          //   node v24.9.0    writable_schema -> 1   delete -> 1 row
          //   node v24.19.0   writable_schema -> 0   delete -> table sqlite_master may not be modified
          //
          // So the schema rewrite is impossible on a connection opened the
          // ordinary way, and there is no runtime toggle: `defensive` can only
          // be set here. The key is written only when the caller has asked, so
          // every other connection keeps Node's own default — the surgery is
          // one connection, on one database, once. On a Node that predates the
          // option it is an unknown key and is ignored, which is exactly right:
          // those builds are not defensive in the first place.
          ...o.schemaWritable ? { defensive: false } : {}
        })
      )
    };
  } catch (err) {
    tried.push(`node:sqlite: ${err?.message ?? String(err)}`);
    return null;
  }
}
function wrap(db) {
  let depth = 0;
  const shim = {
    prepare(sql) {
      const st = db.prepare(sql);
      st.setAllowBareNamedParameters?.(true);
      return st;
    },
    exec(sql) {
      db.exec(sql);
      return shim;
    },
    close() {
      db.close();
    },
    pragma(source) {
      try {
        return db.prepare(`PRAGMA ${source}`).all();
      } catch {
        db.exec(`PRAGMA ${source}`);
        return [];
      }
    },
    transaction(fn) {
      const make = (begin) => (...args) => {
        const parentDepth = depth;
        const name = `potsherd_sp_${parentDepth}`;
        db.exec(parentDepth === 0 ? begin : `SAVEPOINT ${name}`);
        depth = parentDepth + 1;
        try {
          const out = fn(...args);
          db.exec(parentDepth === 0 ? "COMMIT" : `RELEASE ${name}`);
          depth = parentDepth;
          return out;
        } catch (error) {
          try {
            db.exec(parentDepth === 0 ? "ROLLBACK" : `ROLLBACK TO ${name}`);
            if (parentDepth > 0) db.exec(`RELEASE ${name}`);
          } catch {
          } finally {
            depth = parentDepth;
          }
          throw error;
        }
      };
      const variants = { default: make("BEGIN"), deferred: make("BEGIN"), immediate: make("BEGIN IMMEDIATE"), exclusive: make("BEGIN EXCLUSIVE") };
      for (const variant of Object.values(variants)) Object.assign(variant, variants);
      return variants.default;
    },
    loadExtension(path5) {
      db.enableLoadExtension?.(true);
      if (!db.loadExtension) throw new Error("this sqlite cannot load extensions");
      db.loadExtension(path5);
    },
    // 5. **`function()` registers an application-defined function.** Both
    //    drivers spell it the same way and both take the arity from
    //    `impl.length`; only the forwarding was missing. `vec.ts` is the sole
    //    caller and it is not optional there — `match()` and
    //    `potsherd_vec_distance()` are what make `vec_exchanges` searchable
    //    without a native extension, so a driver that cannot register them has
    //    no vector search at all. It stays a shim method rather than a call-site
    //    branch for the same reason as the other four: no query in the codebase
    //    should know which driver it is on.
    function(name, options, impl) {
      if (!db.function) throw new Error("this sqlite cannot register functions");
      db.function(name, options, impl);
    },
    get inTransaction() {
      return depth > 0;
    }
  };
  return shim;
}

// packages/core/src/audit-sqlite.ts
var MAX_DISK_BYTES = 4 * 1024 * 1024 * 1024;
var BUFFER_BYTES = 1024 * 1024;
var DISK_HEADROOM = 32 * 1024 * 1024;
var fingerprint = (s) => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(":");
var same = (a, b) => a.database === b.database && a.wal === b.wal && a.journal === b.journal && a.shm === b.shm;
function optionalStat(file) {
  try {
    return fs.lstatSync(file, { bigint: true });
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
var nativeBigEndian = os.endianness() === "BE";
function checksum(bytes, start, length, bigEndian, seed = [0, 0]) {
  let s0 = seed[0], s1 = seed[1];
  for (let i = start; i < start + length; i += 8) {
    const a = bigEndian ? bytes.readUInt32BE(i) : bytes.readUInt32LE(i), b = bigEndian ? bytes.readUInt32BE(i + 4) : bytes.readUInt32LE(i + 4);
    s0 = s0 + a + s1 >>> 0;
    s1 = s1 + b + s0 >>> 0;
  }
  return [s0, s1];
}
var native32 = (bytes, offset) => nativeBigEndian ? bytes.readUInt32BE(offset) : bytes.readUInt32LE(offset);
function readShm(file) {
  const stat2 = optionalStat(file);
  if (!stat2?.isFile() || stat2.size < 96n) throw new Error("audit_sqlite_wal_index_unavailable");
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const header = Buffer.alloc(96);
    let offset = 0;
    while (offset < 96) {
      const n = fs.readSync(fd, header, offset, 96 - offset, offset);
      if (!n) throw new Error("audit_sqlite_wal_index_unavailable");
      offset += n;
    }
    const current = fs.fstatSync(fd, { bigint: true });
    if (current.dev !== stat2.dev || current.ino !== stat2.ino || current.size !== stat2.size) throw new Error("audit_sqlite_snapshot_stale");
    const sum = checksum(header, 0, 40, nativeBigEndian);
    if (!header.subarray(0, 48).equals(header.subarray(48, 96)) || native32(header, 0) !== 3007e3 || native32(header, 4) !== 0 || header[12] !== 1 || sum[0] !== native32(header, 40) || sum[1] !== native32(header, 44)) throw new Error("audit_sqlite_wal_index_unavailable");
    return { identity: [stat2.dev, stat2.ino, stat2.size, createHash("sha256").update(header).digest("hex")].join(":"), header };
  } finally {
    fs.closeSync(fd);
  }
}
function inspect(file, maxBytes) {
  const journal = optionalStat(file + "-journal");
  if (journal && journal.size > 0n) throw new Error("audit_sqlite_rollback_journal_unavailable");
  const database = fs.lstatSync(file, { bigint: true }), wal = optionalStat(file + "-wal");
  if (!database.isFile() || wal && !wal.isFile() || journal && !journal.isFile()) throw new Error("audit_sqlite_format_unavailable");
  const databaseBytes = Number(database.size), walBytes = wal ? Number(wal.size) : 0;
  if (!Number.isSafeInteger(databaseBytes) || !Number.isSafeInteger(walBytes) || databaseBytes < 100 || databaseBytes + walBytes > maxBytes) throw new Error("audit_sqlite_snapshot_byte_limit");
  const shm = walBytes > 0 ? readShm(file + "-shm") : null;
  return { database: fingerprint(database), wal: wal ? fingerprint(wal) : null, journal: journal ? fingerprint(journal) : null, databaseBytes, walBytes, shm: shm?.identity ?? null, shmHeader: shm?.header ?? null };
}
function deadline(maxMs) {
  const start = performance.now();
  return () => {
    if (performance.now() - start > maxMs) throw new Error("audit_sqlite_snapshot_time_limit");
  };
}
function stream(file, size, identity, buffer, check, destination) {
  check();
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("audit_sqlite_snapshot_stale");
    throw error;
  }
  let out;
  try {
    if (fingerprint(fs.fstatSync(fd, { bigint: true })) !== identity) throw new Error("audit_sqlite_snapshot_stale");
    if (destination) out = fs.openSync(destination, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 384);
    const header = Buffer.alloc(Math.min(size, 100)), hash = createHash("sha256");
    let offset = 0;
    while (offset < size) {
      check();
      const n = fs.readSync(fd, buffer, 0, Math.min(buffer.length, size - offset), offset);
      if (!n) throw new Error("audit_sqlite_snapshot_stale");
      const chunk = buffer.subarray(0, n);
      hash.update(chunk);
      if (offset < header.length) chunk.copy(header, offset, 0, Math.min(n, header.length - offset));
      if (out !== void 0) {
        let written = 0;
        while (written < n) {
          check();
          const count3 = fs.writeSync(out, buffer, written, n - written, offset + written);
          if (!count3) throw new Error("audit_sqlite_snapshot_copy_unavailable");
          written += count3;
        }
      }
      offset += n;
    }
    if (out !== void 0) fs.fsyncSync(out);
    check();
    if (fingerprint(fs.fstatSync(fd, { bigint: true })) !== identity) throw new Error("audit_sqlite_snapshot_stale");
    return { header, hash: hash.digest("hex") };
  } finally {
    fs.closeSync(fd);
    if (out !== void 0) fs.closeSync(out);
  }
}
function capture(file, maxBytes, check, buffer, directory) {
  check();
  const identity = inspect(file, maxBytes), copy = directory ? path.join(directory, "snapshot.db") : void 0;
  const database = stream(file, identity.databaseBytes, identity.database, buffer, check, copy), wal = identity.wal === null ? null : stream(file + "-wal", identity.walBytes, identity.wal, buffer, check, copy ? copy + "-wal" : void 0);
  if (!same(identity, inspect(file, maxBytes))) throw new Error("audit_sqlite_snapshot_stale");
  check();
  const hash = createHash("sha256").update(JSON.stringify([identity.database, identity.wal, identity.journal, identity.shm])).update(database.hash).update(wal === null ? "absent" : wal.hash).digest("hex");
  check();
  return { identity, databaseHeader: database.header, walHeader: wal?.header ?? null, hash };
}
function requireDiskRoom(identity) {
  const free = fs.statfsSync(os.tmpdir(), { bigint: true });
  if (free.bavail * free.bsize < BigInt(identity.databaseBytes + identity.walBytes + DISK_HEADROOM)) {
    throw new Error("audit_sqlite_snapshot_disk_limit");
  }
}
var PREFIX = "slopie-audit-sqlite-";
var swept = false;
function sweepAbandonedSnapshots(root = os.tmpdir()) {
  let names, removed = 0;
  try {
    names = fs.readdirSync(root);
  } catch {
    return 0;
  }
  for (const name of names) {
    const pid = Number(/^slopie-audit-sqlite-p(\d+)-/.exec(name)?.[1]);
    if (!pid || pid === process.pid) continue;
    try {
      process.kill(pid, 0);
      continue;
    } catch (error) {
      if (error.code !== "ESRCH") continue;
    }
    const dir = path.join(root, name);
    try {
      const stat2 = fs.lstatSync(dir);
      if (!stat2.isDirectory() || process.getuid && stat2.uid !== process.getuid()) continue;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      if (entries.some((e) => !e.isFile() || !/^snapshot\.db(?:-wal|-shm|-journal)?$/.test(e.name))) continue;
      for (const e of entries) fs.unlinkSync(path.join(dir, e.name));
      fs.rmdirSync(dir);
      removed++;
    } catch {
    }
  }
  return removed;
}
function cloneFile(file, copy) {
  if (process.platform === "darwin") {
    if (spawnSync("/bin/cp", ["-c", file, copy], { stdio: "ignore", timeout: 2e4 }).status === 0) return true;
  } else {
    try {
      fs.copyFileSync(file, copy, fs.constants.COPYFILE_FICLONE_FORCE | fs.constants.COPYFILE_EXCL);
      return true;
    } catch (error) {
      const code = error.code;
      if (!["ENOTSUP", "EXDEV", "ENOSYS", "EINVAL", "ENOTTY"].includes(code ?? "")) throw error;
    }
  }
  fs.rmSync(copy, { force: true });
  return false;
}
function headerOf(file) {
  const header = Buffer.alloc(100), fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    return header.subarray(0, fs.readSync(fd, header, 0, 100, 0));
  } finally {
    fs.closeSync(fd);
  }
}
function capturePointInTime(file, directory, maxBytes, check, buffer) {
  const initial = inspect(file, maxBytes);
  requireDiskRoom(initial);
  const copy = path.join(directory, "snapshot.db");
  const cloned = cloneFile(file, copy);
  if (!cloned) stream(file, initial.databaseBytes, initial.database, buffer, check, copy);
  const identity = inspect(file, maxBytes);
  if (initial.database !== identity.database) throw new Error("audit_sqlite_snapshot_stale");
  if (identity.wal !== null && !cloneFile(file + "-wal", copy + "-wal")) stream(file + "-wal", identity.walBytes, identity.wal, buffer, check, copy + "-wal");
  if (!same(identity, inspect(file, maxBytes))) throw new Error("audit_sqlite_snapshot_stale");
  if (identity.wal !== null) fs.chmodSync(copy + "-wal", 384);
  fs.chmodSync(copy, 384);
  const stat2 = fs.lstatSync(copy, { bigint: true });
  if (!stat2.isFile() || stat2.size !== BigInt(identity.databaseBytes)) throw new Error("audit_sqlite_snapshot_stale");
  const hash = createHash("sha256").update(JSON.stringify([identity.database, identity.wal, identity.journal, identity.shm])).digest("hex");
  return { identity, databaseHeader: headerOf(copy), walHeader: identity.walBytes ? headerOf(copy + "-wal") : null, hash };
}
function validateEnvelope(captured) {
  const db = captured.databaseHeader, wal = captured.walHeader;
  if (db.subarray(0, 16).toString("binary") !== "SQLite format 3\0") throw new Error("audit_sqlite_format_unavailable");
  if (!captured.identity.walBytes) return;
  if (!wal || wal.length < 32) throw new Error("audit_sqlite_wal_header_unavailable");
  const magic = wal.readUInt32BE(0), version = wal.readUInt32BE(4), pageSize = wal.readUInt32BE(8), databasePageSize = db.readUInt16BE(16) === 1 ? 65536 : db.readUInt16BE(16);
  if (magic !== 931071618 && magic !== 931071619 || version !== 3007e3 || pageSize < 512 || pageSize > 65536 || (pageSize & pageSize - 1) !== 0 || pageSize !== databasePageSize) throw new Error("audit_sqlite_wal_header_unavailable");
  if ((captured.identity.walBytes - 32) % (pageSize + 24) !== 0) throw new Error("audit_sqlite_wal_incomplete_tail");
}
function validateCommittedWal(captured, walFile, buffer, check) {
  if (!captured.identity.walBytes) return 0;
  const wal = captured.walHeader, shm = captured.identity.shmHeader;
  const bigEndian = wal.readUInt32BE(0) === 931071619, pageSize = wal.readUInt32BE(8), rawShmPage = nativeBigEndian ? shm.readUInt16BE(14) : shm.readUInt16LE(14), shmPage = rawShmPage === 1 ? 65536 : rawShmPage;
  let sum = checksum(wal, 0, 24, bigEndian);
  const mxFrame = native32(shm, 16), nPage = native32(shm, 20), committedBytes = 32 + mxFrame * (pageSize + 24);
  const fail = () => {
    throw new Error("audit_sqlite_wal_integrity_unavailable");
  };
  if (sum[0] !== wal.readUInt32BE(24) || sum[1] !== wal.readUInt32BE(28) || shm[13] !== Number(bigEndian) || shmPage !== pageSize || !shm.subarray(32, 40).equals(wal.subarray(16, 24)) || committedBytes > captured.identity.walBytes) fail();
  const fd = fs.openSync(walFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    for (let frame = 1; frame <= mxFrame; frame++) {
      check();
      const length = pageSize + 24, position = 32 + (frame - 1) * length;
      let offset = 0;
      while (offset < length) {
        const n = fs.readSync(fd, buffer, offset, length - offset, position + offset);
        if (!n) fail();
        offset += n;
      }
      if (buffer.readUInt32BE(0) === 0 || !buffer.subarray(8, 16).equals(wal.subarray(16, 24))) fail();
      sum = checksum(buffer, 0, 8, bigEndian, sum);
      sum = checksum(buffer, 24, pageSize, bigEndian, sum);
      if (sum[0] !== buffer.readUInt32BE(16) || sum[1] !== buffer.readUInt32BE(20)) fail();
      if (frame === mxFrame && (buffer.readUInt32BE(4) === 0 || buffer.readUInt32BE(4) !== nPage || sum[0] !== native32(shm, 24) || sum[1] !== native32(shm, 28))) fail();
    }
  } finally {
    fs.closeSync(fd);
  }
  check();
  return committedBytes;
}
function openAuditSqliteSnapshot(file, maxBytes = MAX_DISK_BYTES, options = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 100 || maxBytes > MAX_DISK_BYTES) throw new Error("invalid audit SQLite byte limit");
  const initial = inspect(file, maxBytes);
  const maxCaptureMs = options.maxCaptureMs ?? Math.min(6e4, Math.max(2e4, Math.ceil((initial.databaseBytes + initial.walBytes) / (1024 * 1024 * 1024)) * 2e4));
  if (!Number.isFinite(maxCaptureMs) || maxCaptureMs < 1 || maxCaptureMs > 6e4) throw new Error("invalid audit SQLite time limit");
  const check = deadline(maxCaptureMs);
  check();
  if (!options.pointInTime) requireDiskRoom(initial);
  if (!swept) {
    swept = true;
    sweepAbandonedSnapshots();
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), `${PREFIX}p${process.pid}-`));
  let db;
  try {
    fs.chmodSync(directory, 448);
    const buffer = Buffer.allocUnsafe(BUFFER_BYTES);
    const captured = options.pointInTime ? capturePointInTime(file, directory, maxBytes, check, buffer) : capture(file, maxBytes, check, buffer, directory);
    validateEnvelope(captured);
    if (!options.pointInTime) {
      const confirmed = capture(file, maxBytes, check, buffer);
      if (captured.hash !== confirmed.hash || !same(captured.identity, confirmed.identity)) throw new Error("audit_sqlite_snapshot_stale");
    }
    const copy = path.join(directory, "snapshot.db");
    const committedBytes = validateCommittedWal(captured, copy + "-wal", buffer, check);
    if (captured.identity.walBytes) fs.truncateSync(copy + "-wal", committedBytes);
    db = openDatabase(copy, { readonly: true, fileMustExist: true });
    db.pragma("temp_store = MEMORY");
    db.pragma("mmap_size = 1073741824");
    db.pragma("query_only = ON");
    db.prepare("SELECT count(*) FROM sqlite_schema").get();
    for (const name of fs.readdirSync(directory)) fs.chmodSync(path.join(directory, name), 384);
    check();
    const assertCurrent = () => {
      if (options.pointInTime) return assertIdentityCurrent();
      const now = capture(file, maxBytes, deadline(maxCaptureMs), Buffer.allocUnsafe(BUFFER_BYTES));
      if (now.hash !== captured.hash || !same(now.identity, captured.identity)) throw new Error("audit_sqlite_snapshot_stale");
    };
    const assertIdentityCurrent = () => {
      if (!same(inspect(file, maxBytes), captured.identity)) throw new Error("audit_sqlite_snapshot_stale");
    };
    if (!options.pointInTime) assertIdentityCurrent();
    check();
    const handle = db, rawClose = handle.close.bind(handle);
    let closed = false;
    handle.close = () => {
      if (!closed) {
        closed = true;
        try {
          rawClose();
        } finally {
          fs.rmSync(directory, { recursive: true, force: true });
        }
      }
      return handle;
    };
    return { db, hash: captured.hash, assertCurrent, assertIdentityCurrent };
  } catch (error) {
    try {
      db?.close();
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
    const code = error.code;
    if (code?.startsWith("SQLITE_") || code === "ERR_SQLITE_ERROR") throw new Error("audit_sqlite_snapshot_corrupt", { cause: error });
    throw error;
  }
}

// packages/core/src/analytics/source.ts
import { createHash as createHash3 } from "node:crypto";

// packages/core/src/redact.ts
import { createHash as createHash2 } from "node:crypto";

// packages/core/src/theme.ts
var ANSI_RE = new RegExp("\\u001b\\[[0-9;]*m", "g");

// packages/core/src/redact-rules.ts
function shannonEntropy(s) {
  const n = s.length;
  if (n === 0) return 0;
  const counts = /* @__PURE__ */ new Map();
  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const c of counts.values()) {
    const p = c / n;
    h -= p * Math.log2(p);
  }
  return h;
}
var ENTROPY_MIN_LENGTH = 20;
var ENTROPY_THRESHOLD = 4.5;
var ALLOW_SPANS = [
  // data: URIs — `data:image/png;base64,iVBORw0KGgo…`
  /\bdata:[a-zA-Z0-9!#$&^_.+-]*(?:\/[a-zA-Z0-9!#$&^_.+-]*)?(?:;[a-zA-Z0-9-]+=[^;,\s]*)*;base64,[A-Za-z0-9+/=]{20,}(?:\s+[A-Za-z0-9+/=]{20,})*/g,
  // Subresource Integrity — `integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9…"`
  /\bsha(?:256|384|512)-[A-Za-z0-9+/]{20,}={0,3}/g
];
var UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
var HEX_RE = /^[0-9a-fA-F]+$/;
var NUMERIC_RE = /^[0-9_+-]+$/;
var MINTED_ID_RE = /^(?:toolu|srvtoolu|msg|req|resp|call|fc|run|step|thread|asst|evt|sess|session|exec|job|task|turn|conv|agent|snapshot|chatcmpl)[-_]/i;
var ULID_RE = /^[0-7][0-9ABCDEFGHJKMNPQRSTVWXYZ]{25}$/;
var SAMECASE_RUN_MIN = 7;
var SAMECASE_RUNS_NEEDED = 2;
var SAMECASE_RUN_ALONE = 12;
function looksLikeProse(token) {
  let long = 0;
  for (const run of token.match(/[a-z]+|[A-Z]+/g) ?? []) {
    if (run.length >= SAMECASE_RUN_ALONE) return true;
    if (run.length >= SAMECASE_RUN_MIN) long += 1;
  }
  return long >= SAMECASE_RUNS_NEEDED;
}
function looksLikeAlphabetConstant(token) {
  return token.length >= 24 && new Set(token).size === token.length;
}
var PLACEHOLDER_RE = /(?:^|[^a-z0-9])(?:x{3,}|your|my[-_]?(?:key|token|secret|pass)|example|sample|dummy|fake|mock|placeholder|change[-_]?(?:me|it|this)|replace[-_]?me|insert|todo|fixme|redacted|hidden|omitted|elided|not[-_]?real|no[-_]?such|hunter2|password|passwd|secret|token|apikey|api[-_]key|abcdef|123456|s3cret|letmein|foobar|lorem|ipsum)(?:$|[^a-z0-9])/i;
var INTERPOLATION_RE = /\$\{|\{\{|%\(|<%|^\$[A-Za-z_(]|^<|^\{|\}$|^%[A-Za-z(]/;
var REFERENCE_RE = /^(?:process\.env|import\.meta\.env|os\.environ|System\.getenv|Deno\.env|env|ENV|config|conf|cfg|settings|opts|options|args|argv|params|props|state|data|input|payload|body|req|res|ctx|context|self|this|that|obj|row|item|user|account|creds|credentials|secrets|vault|store|keychain)\b\s*[.[(]/;
var WORDY_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z_$]*$/;
var DOTTED_CHAIN_RE = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)+$/;
var PATHISH_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|\.{0,2}\/|~\/|[A-Za-z]:\\)/;
var CODEY_RE = /[<>{}[\]()|\\;,&?!*"'`]/;
var MASK_FRAGMENT_RE = /‹redacted:/;
var NAME_STOPWORDS = /* @__PURE__ */ new Set([
  "monkey",
  "donkey",
  "turkey",
  "whiskey",
  "jockey",
  "hockey",
  "lackey",
  "mickey",
  "malarkey",
  "hotkey",
  "sortkey",
  "oauth"
]);
function nameLooksLikeSecret(name) {
  const segments = name.split(/[^A-Za-z0-9]+/).flatMap((part) => part.split(/(?<=[a-z0-9])(?=[A-Z])/)).filter(Boolean);
  const last = segments[segments.length - 1];
  if (!last) return false;
  const lower = last.toLowerCase();
  if (NAME_STOPWORDS.has(lower)) return false;
  return /(?:key|token|secret|password|passwd|pwd|credential|auth)s?$/.test(lower);
}
function valueLooksLikeSecret(value) {
  const v = value.trim();
  if (v.length < 10 || v.length > 200) return false;
  if (/\s/.test(v)) return false;
  if (MASK_FRAGMENT_RE.test(v)) return false;
  if (CODEY_RE.test(v)) return false;
  if (INTERPOLATION_RE.test(v)) return false;
  if (REFERENCE_RE.test(v)) return false;
  if (DOTTED_CHAIN_RE.test(v)) return false;
  if (PATHISH_RE.test(v)) return false;
  if (NUMERIC_RE.test(v)) return false;
  if (PLACEHOLDER_RE.test(v)) return false;
  if (WORDY_IDENTIFIER_RE.test(v) && shannonEntropy(v) < 4) return false;
  if (new Set(v).size <= 2) return false;
  if (shannonEntropy(v) < 3.2) return false;
  return true;
}
function entropyCandidateAllowed(token) {
  if (token.length < ENTROPY_MIN_LENGTH) return false;
  if (UUID_RE.test(token)) return false;
  if (UUID_RE.test(token.replace(/^[A-Za-z][A-Za-z0-9]{0,15}[-_]/, ""))) return false;
  if (HEX_RE.test(token)) return false;
  if (/^(?:sha1|sha256|sha384|sha512|md5|blake3|crc32|xxh64)[-_:]/i.test(token)) return false;
  if (NUMERIC_RE.test(token)) return false;
  if (MASK_FRAGMENT_RE.test(token)) return false;
  if (PLACEHOLDER_RE.test(token)) return false;
  if (MINTED_ID_RE.test(token)) return false;
  if (ULID_RE.test(token)) return false;
  if (looksLikeProse(token)) return false;
  if (looksLikeAlphabetConstant(token)) return false;
  return true;
}
function regexRule(id2, type, source, re, opts = {}) {
  const group = opts.group ?? 0;
  return {
    id: id2,
    type,
    source,
    scan(text) {
      const out = [];
      const rx = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
      let m;
      while ((m = rx.exec(text)) !== null) {
        if (m[0].length === 0) {
          rx.lastIndex++;
          continue;
        }
        const value = group === 0 ? m[0] : m[group];
        if (value === void 0 || value.length === 0) continue;
        if (opts.validate && !opts.validate(value, m)) continue;
        const offset = group === 0 ? 0 : m[0].indexOf(value);
        if (offset < 0) continue;
        out.push({ start: m.index + offset, end: m.index + offset + value.length, value });
      }
      return out;
    }
  };
}
var GENERIC_ANCHOR = /(?:key|token|secret|password|passwd|pwd|credential|auth)s?["']?[ \t]*(?::=|=>|[:=])/gi;
var GENERIC_VALUE = (
  // The bare alternative stops at a backslash on purpose: transcripts carry
  // json-escaped text, where `TOKEN=abc\nNEXT=…` is one line and the `\n` is
  // two literal characters. Without this the capture swallows the rest of the
  // record and the value is thrown out as code.
  /[ \t]*(?:"([^"\r\n]{10,200})"|'([^'\r\n]{10,200})'|`([^`\r\n]{10,200})`|([^\s"'`,;)\](}>\\]{10,200}))/y
);
var NAME_CHAR_RE = /[A-Za-z0-9_$.-]/;
var genericAssignmentRule = {
  id: "generic-assignment",
  type: "generic",
  source: "03 \xA75, given the shape of gitleaks generic-api-key (MIT)",
  scan(text) {
    const out = [];
    const anchor = new RegExp(GENERIC_ANCHOR.source, GENERIC_ANCHOR.flags);
    let m;
    while ((m = anchor.exec(text)) !== null) {
      const opEnd = m.index + m[0].length;
      const opLen = /(?::=|=>)$/.test(m[0]) ? 2 : 1;
      const before = text[opEnd - opLen - 1] ?? "";
      if (text[opEnd] === "=" || opLen === 1 && /[!<>+\-*/%&|^=]/.test(before)) continue;
      const keywordEnd = m.index + m[0].replace(/["']?[ \t]*(?::=|=>|[:=])$/, "").length;
      let nameStart = m.index;
      while (nameStart > 0 && NAME_CHAR_RE.test(text[nameStart - 1] ?? "")) nameStart--;
      const name = text.slice(nameStart, keywordEnd);
      if (!nameLooksLikeSecret(name)) continue;
      GENERIC_VALUE.lastIndex = opEnd;
      const v = GENERIC_VALUE.exec(text);
      if (!v) continue;
      const value = v[1] ?? v[2] ?? v[3] ?? v[4];
      if (value === void 0 || !valueLooksLikeSecret(value)) continue;
      const start = v.index + v[0].lastIndexOf(value);
      out.push({ start, end: start + value.length, value });
      anchor.lastIndex = start + value.length;
    }
    return out;
  }
};
var socketAuthRule = {
  id: "socket-auth-argument",
  type: "generic",
  source: "03 \xA75 credential context",
  scan(text) {
    const out = [];
    const anchor = /(?:^|[\s"'`])--socket-auth["']?(?:[ \t]*=[ \t]*|[ \t]+)/gi;
    let match;
    while ((match = anchor.exec(text)) !== null) {
      GENERIC_VALUE.lastIndex = anchor.lastIndex;
      const found = GENERIC_VALUE.exec(text);
      if (!found) continue;
      const value = found[1] ?? found[2] ?? found[3] ?? found[4];
      if (value === void 0 || !valueLooksLikeSecret(value)) continue;
      const start = found.index + found[0].lastIndexOf(value);
      out.push({ start, end: start + value.length, value });
      anchor.lastIndex = start + value.length;
    }
    return out;
  }
};
var BEARER_RE = /(?:^|[^A-Za-z0-9_-])(?:Bearer|Token|ApiKey|Api-Key|Basic|DPoP)[ \t]+([A-Za-z0-9+/._~-]{16,512}={0,2})/g;
var bearerRule = regexRule(
  "authorization-bearer",
  "generic",
  "03 \xA75 (credential context), given the shape of gitleaks generic-api-key (MIT)",
  BEARER_RE,
  {
    group: 1,
    // Same value screen as the `KEY=` rule: `Bearer ${token}`, `Bearer <TOKEN>`
    // and `Bearer your-token-here` are documentation, not credentials.
    validate: (value) => valueLooksLikeSecret(value)
  }
);
var ENTROPY_TOKEN = /[A-Za-z0-9+_-]{20,}={0,2}/g;
var ESCAPE_LETTERS = "ntrbfv";
var highEntropyRule = {
  id: "high-entropy-token",
  type: "entropy",
  source: "03 \xA75 (4.5 bits / 20 chars) + gitleaks entropy allowlists (MIT)",
  scan(text) {
    const out = [];
    const rx = new RegExp(ENTROPY_TOKEN.source, ENTROPY_TOKEN.flags);
    let m;
    while ((m = rx.exec(text)) !== null) {
      let start = m.index;
      let value = m[0];
      if (start > 0 && text[start - 1] === "\\" && ESCAPE_LETTERS.includes(value[0] ?? "")) {
        start += 1;
        value = value.slice(1);
      }
      if (start > 0 && text[start - 1] === "%" && /^[0-9A-Fa-f]{2}/.test(value)) {
        start += 2;
        value = value.slice(2);
      }
      const lead = value.length - value.replace(/^[-_+]+/, "").length;
      start += lead;
      value = value.slice(lead).replace(/[-_+]+$/, "");
      if (value.length < ENTROPY_MIN_LENGTH) continue;
      if (!entropyCandidateAllowed(value)) continue;
      if (shannonEntropy(value) < ENTROPY_THRESHOLD) continue;
      out.push({ start, end: start + value.length, value });
    }
    return out;
  }
};
var RULES = [
  // ---- key material ------------------------------------------------------
  regexRule(
    // gitleaks `private-key`; secretlint `@secretlint/secretlint-rule-privatekey`.
    // The whole block is masked, header to footer: the base64 body alone would
    // otherwise be shredded into a dozen separate entropy hits.
    "private-key-block",
    "private-key",
    "gitleaks private-key / secretlint-rule-privatekey (MIT)",
    /-----BEGIN[ A-Z0-9]{0,40}PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,200000}?-----END[ A-Z0-9]{0,40}PRIVATE KEY(?: BLOCK)?-----/g
  ),
  regexRule(
    // gitleaks `private-key`, unterminated variant: a transcript often quotes
    // the header and the first body lines and then elides the rest.
    //
    // The body is taken line by line and only where a line is ≥ 20 characters
    // of pure base64, so an unterminated header followed by prose masks the
    // header alone instead of swallowing the sentence after it. The separator
    // class carries the backslash so json-escaped `\n` works, and it is
    // disjoint from the base64 class, which is what keeps this linear.
    "private-key-header",
    "private-key",
    "gitleaks private-key (MIT)",
    /-----BEGIN[ A-Z0-9]{0,40}PRIVATE KEY(?: BLOCK)?-----(?:[\r\n \t\\]+[A-Za-z0-9+/=]{20,})*/g
  ),
  regexRule(
    // gitleaks `jwt`: three base64url segments, the first two starting `ey`
    // (the base64 of `{"`). Session transcripts are full of these.
    "jwt",
    "jwt",
    "gitleaks jwt (MIT)",
    /\bey[A-Za-z0-9_-]{17,}\.ey[A-Za-z0-9_-]{17,}\.[A-Za-z0-9_-]{10,}={0,2}/g
  ),
  // ---- vendor tokens -----------------------------------------------------
  regexRule(
    // gitleaks `aws-access-token`; secretlint-rule-aws `AWSAccessKeyID`.
    "aws-access-key-id",
    "aws",
    "gitleaks aws-access-token / secretlint-rule-aws (MIT)",
    /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\b/g
  ),
  regexRule(
    // secretlint-rule-aws `AWSSecretAccessKey`: a 40-character base64 value
    // bound to an AWS-flavoured name. Typed `aws` and placed before the generic
    // rule so `doctor` reports it as what it is.
    "aws-secret-access-key",
    "aws",
    "secretlint-rule-aws AWSSecretAccessKey (MIT)",
    /aws[_.-]?(?:secret|access)[_.-]?(?:access[_.-]?)?key(?:[_.-]?id)?["'\s]{0,4}[:=]["'\s]{0,4}([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi,
    { group: 1 }
  ),
  regexRule(
    // Tavily search API keys (`tvly-` / `tvly-dev-`). Explicit, not left to the
    // entropy rule: a 30-character key measured 4.39 bits and slipped under 4.5.
    "tavily-api-key",
    "tavily",
    "slopie 1.9.1, in the shape of gitleaks vendor rules (MIT)",
    /\btvly-(?:dev-)?[A-Za-z0-9_-]{16,}/g
  ),
  regexRule(
    // Telegram bot tokens: `<bot id>:AA<base64url>`.
    "telegram-bot-token",
    "telegram",
    "gitleaks telegram-bot-api-token (MIT)",
    /\b\d{8,12}:AA[A-Za-z0-9_-]{30,50}\b/g
  ),
  regexRule(
    // gitleaks `gcp-api-key`; secretlint-rule-gcp `GCPApiKey`.
    "gcp-api-key",
    "gcp",
    "gitleaks gcp-api-key / secretlint-rule-gcp (MIT)",
    /\bAIza[0-9A-Za-z_-]{35}\b/g
  ),
  regexRule(
    // gitleaks `gcp-oauth-client-secret`.
    "gcp-oauth-client-secret",
    "gcp",
    "gitleaks gcp-oauth-client-secret (MIT)",
    /\bGOCSPX-[a-zA-Z0-9_-]{28}\b/g
  ),
  regexRule(
    // gitleaks `github-pat` / `-oauth` / `-app-token` / `-refresh-token`;
    // secretlint-rule-github. ghp_ user, gho_ oauth, ghu_/ghs_ app, ghr_ refresh.
    "github-token",
    "github",
    "gitleaks github-pat / secretlint-rule-github (MIT)",
    /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g
  ),
  regexRule(
    // gitleaks `github-fine-grained-pat`.
    "github-fine-grained-pat",
    "github",
    "gitleaks github-fine-grained-pat (MIT)",
    /\bgithub_pat_[0-9a-zA-Z_]{82}\b/g
  ),
  regexRule(
    // gitleaks `slack-bot-token` / `-user-token` / `-app-token`;
    // secretlint-rule-slack.
    "slack-token",
    "slack",
    "gitleaks slack-bot-token / secretlint-rule-slack (MIT)",
    /\bxox[abprs]-[0-9a-zA-Z-]{10,72}\b/g
  ),
  regexRule(
    // gitleaks `slack-webhook-url`; secretlint-rule-slack `SlackWebhook`.
    "slack-webhook",
    "slack",
    "gitleaks slack-webhook-url (MIT)",
    /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9+/]{6,}\/[A-Za-z0-9+/]{6,}\/[A-Za-z0-9+/]{6,}/g
  ),
  regexRule(
    // gitleaks `stripe-access-token`. `pk_` publishable keys are public by
    // design and are deliberately not matched.
    "stripe-key",
    "stripe",
    "gitleaks stripe-access-token (MIT)",
    /\b(?:sk|rk)_(?:test|live|prod)_[A-Za-z0-9]{10,99}\b/g
  ),
  regexRule(
    // gitleaks `anthropic-api-key`. Must precede the openai rules: both start
    // `sk-`, and whichever rule claims the span first wins.
    "anthropic-api-key",
    "anthropic",
    "gitleaks anthropic-api-key (MIT)",
    /\bsk-ant-(?:api|admin)[0-9]{2}-[A-Za-z0-9_-]{80,120}\b/g
  ),
  regexRule(
    // gitleaks `openai-api-key`: the `T3BlbkFJ` infix is the base64 of
    // "OpenAI" and is what makes this rule safe to run over prose.
    "openai-api-key-project",
    "openai",
    "gitleaks openai-api-key (MIT)",
    /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}T3BlbkFJ[A-Za-z0-9_-]{20,}\b/g
  ),
  regexRule(
    // gitleaks `openai-api-key`, legacy 48-character form with no infix.
    "openai-api-key-legacy",
    "openai",
    "gitleaks openai-api-key (MIT)",
    /\bsk-[A-Za-z0-9]{48}\b/g
  ),
  regexRule(
    // gitleaks `npm-access-token`; secretlint-rule-npm.
    "npm-access-token",
    "npm",
    "gitleaks npm-access-token / secretlint-rule-npm (MIT)",
    /\bnpm_[A-Za-z0-9]{36}\b/g
  ),
  // ---- credentials in urls -----------------------------------------------
  regexRule(
    // gitleaks `authenticated-url`; secretlint `-rule-basicauth`. Only the
    // password is masked: `postgres://app:‹redacted:basic-auth:…›@db:5432/x`
    // still says which host and which user, which is the point of an index that
    // stays searchable by shape.
    "basic-auth-url",
    "basic-auth",
    "gitleaks authenticated-url / secretlint-rule-basicauth (MIT)",
    // The user half is `{0,64}`: `redis://:hunter2@host` has an empty user and
    // is exactly as leaked as the two-part form.
    /\b[a-zA-Z][a-zA-Z0-9+.-]{1,20}:\/\/[^\s:@/]{0,64}:([^\s:@/]{1,128})@/g,
    {
      group: 1,
      validate: (value) => {
        if (INTERPOLATION_RE.test(value)) return false;
        if (PLACEHOLDER_RE.test(value)) return false;
        if (MASK_FRAGMENT_RE.test(value)) return false;
        if (/^(?:pass|pw|user|admin|root|test|guest|\*+|x+|\d{1,4})$/i.test(value)) return false;
        return true;
      }
    }
  ),
  // ---- credential context (03 §5) ----------------------------------------
  bearerRule,
  genericAssignmentRule,
  socketAuthRule,
  // ---- entropy (03 §5) ---------------------------------------------------
  // Last, so that anything a named rule understands is reported under its real
  // type and a bare token is the fallback rather than the default.
  highEntropyRule
];

// packages/core/src/redact-elide.ts
function emptyElisions() {
  return { binaryParts: 0, charsElided: 0 };
}
var MIN_PAYLOAD = 512;
var BASE64_MAGIC = [
  ["iVBORw0KGgo", "image/png", "89 50 4E 47 0D 0A 1A 0A"],
  ["/9j/", "image/jpeg", "FF D8 FF (JFIF/Exif SOI)"],
  ["R0lGODdh", "image/gif", "GIF87a"],
  ["R0lGODlh", "image/gif", "GIF89a"],
  ["Qk0", "image/bmp", '42 4D ("BM")'],
  ["SUkqAA", "image/tiff", "49 49 2A 00 (little-endian TIFF)"],
  ["TU0AK", "image/tiff", "4D 4D 00 2A (big-endian TIFF)"],
  ["AAABAA", "image/x-icon", "00 00 01 00 (ICO)"],
  ["UklGR", "application/octet-stream", '52 49 46 46 ("RIFF" \u2014 webp/wav/avi)'],
  ["JVBERi0", "application/pdf", '25 50 44 46 2D ("%PDF-")'],
  ["UEsDB", "application/zip", '50 4B 03 04 ("PK\\x03\\x04" \u2014 zip/docx/xlsx)'],
  ["H4sI", "application/gzip", "1F 8B 08"],
  ["SUQz", "audio/mpeg", '49 44 33 ("ID3")'],
  ["T2dnU", "application/ogg", '4F 67 67 53 ("OggS")'],
  ["d09GRg", "font/woff", '77 4F 46 46 ("wOFF")'],
  ["d09GMg", "font/woff2", '77 4F 46 32 ("wOF2")'],
  ["AAEAAA", "font/ttf", "00 01 00 00 (TrueType)"],
  ["T1RUTw", "font/otf", '4F 54 54 4F ("OTTO")']
];
var B64_RUN = `(?:[A-Za-z0-9+/=]|\\\\/)`;
var B64_BODY = `${B64_RUN}{40,}(?:[\\r\\n \\t]+${B64_RUN}{40,})*`;
var DATA_URI = new RegExp(
  `data:([a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+)?(?:;[a-zA-Z0-9.+=-]+)*;base64,${B64_BODY}`,
  "g"
);
var CONTENT_BLOCK = new RegExp(
  `"(?:data|image_data|b64_json|base64)"\\s*:\\s*"(${B64_BODY})"`,
  "g"
);
var MEDIA_HINT = /"(?:media_?type|mime_?type|mimeType)"\s*:\s*"([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+)"|"type"\s*:\s*"base64"/gi;
var HINT_WINDOW = 200;
var MAGIC_PREFIXES = BASE64_MAGIC.map(([p]) => p.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|");
var BARE_RUN = new RegExp(
  `(?<![A-Za-z0-9+/=])(?:${MAGIC_PREFIXES})${B64_BODY}`,
  "g"
);
function magicOf(payload) {
  const head = payload.slice(0, 32).replace(/\\\//g, "/").replace(/\s+/g, "");
  for (const [prefix, mime] of BASE64_MAGIC) if (head.startsWith(prefix)) return mime;
  return void 0;
}
function mimeNear(text, start, end) {
  const from = Math.max(0, start - HINT_WINDOW);
  const window = text.slice(from, start) + text.slice(end, Math.min(text.length, end + HINT_WINDOW));
  const rx = new RegExp(MEDIA_HINT.source, MEDIA_HINT.flags);
  let m;
  let sawBase64 = false;
  while ((m = rx.exec(window)) !== null) {
    if (m[1]) return m[1];
    sawBase64 = true;
  }
  return sawBase64 ? "application/octet-stream" : void 0;
}
function collect(re, text, group, decide, out) {
  const rx = new RegExp(re.source, re.flags);
  let m;
  while ((m = rx.exec(text)) !== null) {
    const payload = group === 0 ? m[0] : m[group];
    if (payload === void 0 || payload.length === 0) {
      rx.lastIndex += 1;
      continue;
    }
    const start = m.index + (group === 0 ? 0 : m[0].indexOf(payload));
    const end = start + payload.length;
    const mime = decide(payload, start, end);
    if (mime === void 0) continue;
    out.push({ start, end, mime });
  }
}
function elideBinary(text, tally = emptyElisions()) {
  if (typeof text !== "string" || text.length < MIN_PAYLOAD) return text ?? "";
  if (!/[A-Za-z0-9+/]{64}/.test(text)) return text;
  const spans = [];
  const big = (payload) => payload.length >= MIN_PAYLOAD;
  collect(DATA_URI, text, 0, (payload) => {
    if (!big(payload)) return void 0;
    const m = /^data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+)?/.exec(payload);
    return m?.[1] ?? "application/octet-stream";
  }, spans);
  collect(CONTENT_BLOCK, text, 1, (payload, start, end) => {
    if (!big(payload)) return void 0;
    const hint = mimeNear(text, start, end);
    if (hint === void 0) return void 0;
    return magicOf(payload) ?? hint;
  }, spans);
  collect(BARE_RUN, text, 0, (payload) => big(payload) ? magicOf(payload) : void 0, spans);
  if (spans.length === 0) return text;
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start < cursor) continue;
    out.push(text.slice(cursor, s.start));
    const n = s.end - s.start;
    out.push(`\u2039elided:${s.mime}:${n} bytes\u203A`);
    tally.binaryParts += 1;
    tally.charsElided += n;
    cursor = s.end;
  }
  out.push(text.slice(cursor));
  return out.join("");
}

// packages/core/src/redact.ts
var OPEN = "\u2039";
var CLOSE = "\u203A";
var MASK_RE = new RegExp(`${OPEN}redacted:[a-z-]+:[0-9a-f]{8}${CLOSE}`, "g");
function secretDigest(secret) {
  return createHash2("sha256").update(secret, "utf8").digest("hex").slice(0, 8);
}
function redact(text) {
  if (typeof text !== "string" || text.length === 0) return { text: text ?? "", hits: [] };
  const claimed = new Uint8Array(text.length);
  const spans = [];
  for (const span of protectedSpans(text)) claim(claimed, span);
  for (const rule of RULES) {
    for (const m of rule.scan(text)) {
      if (m.start < 0 || m.end > text.length || m.end <= m.start) continue;
      if (isClaimed(claimed, m)) continue;
      claim(claimed, m);
      spans.push({ start: m.start, end: m.end, rule, value: m.value });
    }
  }
  if (spans.length === 0) return { text, hits: [] };
  spans.sort((a, b) => a.start - b.start);
  const out = [];
  const hits = [];
  let cursor = 0;
  for (const s of spans) {
    out.push(text.slice(cursor, s.start));
    const sha8 = secretDigest(s.value);
    out.push(`${OPEN}redacted:${s.rule.type}:${sha8}${CLOSE}`);
    hits.push({ type: s.rule.type, rule: s.rule.id, sha8, start: s.start, length: s.end - s.start });
    cursor = s.end;
  }
  out.push(text.slice(cursor));
  return { text: out.join(""), hits };
}
function redactText(text) {
  return redact(text).text;
}
function protectedSpans(text) {
  const spans = [];
  const patterns = [MASK_RE, ...ALLOW_SPANS];
  for (const p of patterns) {
    const rx = new RegExp(p.source, p.flags.includes("g") ? p.flags : p.flags + "g");
    let m;
    while ((m = rx.exec(text)) !== null) {
      if (m[0].length === 0) {
        rx.lastIndex++;
        continue;
      }
      spans.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  return spans;
}
function isClaimed(claimed, s) {
  for (let i = s.start; i < s.end; i++) if (claimed[i]) return true;
  return false;
}
function claim(claimed, s) {
  const end = Math.min(s.end, claimed.length);
  for (let i = Math.max(0, s.start); i < end; i++) claimed[i] = 1;
}

// packages/core/src/analytics/source.ts
var digest = (value) => createHash3("sha256").update(value).digest("hex");
var clean = (text) => redact(elideBinary(text)).text;
var clock = (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

// packages/core/src/sources/t3code.ts
var V2 = "orchestration_v2_projection_";
var T3_DRIVERS = {
  claudeAgent: "claude",
  claudeCode: "claude",
  codex: "codex",
  pi: "pi",
  opencode: "opencode",
  cursor: "cursor",
  gemini: "gemini",
  copilot: "copilot",
  antigravity: "antigravity",
  grok: "grok"
};
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
var str = (v) => typeof v === "string" && v.length > 0 ? v : null;
var parse = (v) => {
  if (typeof v === "string") try {
    return obj(JSON.parse(v));
  } catch {
  }
  return {};
};
var t3Model = (v) => {
  const s = str(v);
  return s && s.length <= 160 && /^[a-z0-9][a-z0-9._:+@-]*(?:\/[a-z0-9][a-z0-9._:+@-]*)*$/i.test(s) ? s : null;
};
function t3Options(value) {
  const options = Array.isArray(value) ? value.map(obj) : [];
  const effort = t3Model(options.find((o) => o.id === "effort" || o.id === "reasoningEffort")?.value);
  const speed = options.find((o) => o.id === "fastMode" || o.id === "serviceTier")?.value;
  const fast = typeof speed === "boolean" ? speed : speed === "fast" || speed === "priority" ? true : speed === "default" ? false : void 0;
  return { ...effort ? { effort } : {}, ...fast === void 0 ? {} : { fastMode: fast } };
}
var CAPTURE_ATTEMPTS = 8;
var T3Snapshots = class {
  constructor(maxBytes) {
    this.maxBytes = maxBytes;
  }
  databases = /* @__PURE__ */ new Map();
  read(file, fn) {
    let db = this.databases.get(file);
    if (!db) {
      for (let attempt = 1; !db; attempt++) {
        try {
          db = openAuditSqliteSnapshot(file, this.maxBytes, { pointInTime: true }).db;
        } catch (error) {
          const code = error instanceof Error ? error.message : "";
          if (attempt >= CAPTURE_ATTEMPTS || !["audit_sqlite_snapshot_stale", "audit_sqlite_wal_index_unavailable", "audit_sqlite_wal_integrity_unavailable"].includes(code)) throw error;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * attempt);
        }
      }
      this.databases.set(file, db);
    }
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all();
    return fn(db, new Set(names.map((r) => r.name)));
  }
  close() {
    for (const db of this.databases.values()) db.close();
    this.databases.clear();
  }
};
var native = (provider, id2) => {
  const harness = Object.hasOwn(T3_DRIVERS, provider) ? T3_DRIVERS[provider] : void 0;
  const value = str(id2);
  return harness && value ? { harness, id: value } : null;
};
var localProject = (...candidates) => candidates.find((v) => typeof v === "string" && (path2.posix.isAbsolute(v) || /^(?:[a-z]:[\\/]|\\\\)/i.test(v))) ?? null;
function legacyThreads(file, snapshots) {
  return snapshots.read(file, (db, tables) => {
    if (!tables.has("projection_threads")) return [];
    const columns = new Set(db.prepare("PRAGMA table_info(projection_threads)").all().map((c) => c.name));
    const sessions = tables.has("projection_thread_sessions"), runtime = tables.has("provider_session_runtime");
    return db.prepare(`
      SELECT t.thread_id, t.title, t.created_at, t.updated_at,
        coalesce(t.worktree_path, ${tables.has("projection_projects") ? "p.workspace_root" : "NULL"}) AS project,
        coalesce(${runtime ? "rt.provider_name" : "NULL"}, ${sessions ? "s.provider_name" : "NULL"}) AS provider,
        coalesce(${runtime ? "CASE WHEN rt.provider_name IN ('claudeAgent','claudeCode') THEN coalesce(json_extract(rt.resume_cursor_json,'$.resume'),json_extract(rt.resume_cursor_json,'$.sessionId')) ELSE json_extract(rt.resume_cursor_json, '$.threadId') END" : "NULL"},
                 ${sessions ? "s.provider_thread_id, s.provider_session_id" : "NULL"}) AS native_id,
        ${columns.has("model_selection_json") ? "t.model_selection_json" : "NULL"} AS selection
      FROM projection_threads t
      ${tables.has("projection_projects") ? "LEFT JOIN projection_projects p ON p.project_id=t.project_id" : ""}
      ${sessions ? "LEFT JOIN projection_thread_sessions s ON s.thread_id=t.thread_id" : ""}
      ${runtime ? "LEFT JOIN provider_session_runtime rt ON rt.thread_id=t.thread_id AND json_valid(rt.resume_cursor_json)" : ""}
    `).all();
  });
}
function readT3Catalog(files, snapshots, known2) {
  if (!snapshots) {
    const local = new T3Snapshots();
    try {
      return readT3Catalog(files, local, known2);
    } finally {
      local.close();
    }
  }
  const result = { sessions: [], gaps: [], threads: /* @__PURE__ */ new Map() };
  const legacyFile = files.find((f) => path2.basename(f) === "state.sqlite");
  const v2 = files.find((f) => path2.basename(f) === "statev2.sqlite");
  const imported = /* @__PURE__ */ new Set();
  let legacy = /* @__PURE__ */ new Map();
  if (legacyFile) {
    try {
      legacy = new Map(legacyThreads(legacyFile, snapshots).map((t) => [t.thread_id, t]));
    } catch {
      result.gaps.push("t3code_legacy_database_unreadable");
    }
  }
  if (v2) {
    try {
      const info = snapshots.read(v2, (db, tables) => v2Sessions(db, tables, v2, legacy, known2));
      result.threads = info.states;
      result.sessions.push(...info.sessions);
      for (const id2 of info.imported) imported.add(id2);
    } catch {
      result.gaps.push("t3code_database_unreadable");
      return result;
    }
  }
  if (legacyFile) for (const t of legacy.values()) {
    if (imported.has(t.thread_id)) continue;
    const selection = parse(t.selection);
    const provider = t3Model(t.provider ?? selection.provider ?? selection.instanceId) ?? "unknown";
    result.sessions.push({
      id: digest(`legacy:${t.thread_id}`).slice(0, 32),
      thread: t.thread_id,
      file: legacyFile,
      version: 1,
      provider,
      title: t.title,
      project: localProject(t.project),
      first: t.created_at,
      last: t.updated_at,
      native: native(provider, t.native_id),
      runs: [],
      defaultModel: t3Model(selection.model),
      parentThread: null,
      parentRun: null,
      parentKind: "delegated",
      providerThread: null,
      orphanMessages: true
    });
  }
  return result;
}
function v2Sessions(db, tables, file, legacy, known2) {
  const threads = db.prepare(`
    SELECT t.thread_id,t.title,t.default_provider,t.active_provider_thread_id,t.created_at,t.updated_at,
      json_extract(t.payload_json,'$.worktreePath') AS worktree,
      ${tables.has("projection_projects") ? "p.workspace_root" : "NULL"} AS cwd,
      json_extract(t.payload_json,'$.modelSelection.model') AS model,
      json_extract(t.payload_json,'$.lineage.parentThreadId') AS parent,
      json_extract(t.payload_json,'$.lineage.relationshipToParent') AS parent_kind,
      json_extract(t.payload_json,'$.delegatedFrom.threadId') AS delegated_from,
      json_extract(t.payload_json,'$.creationSource')='provider' AS provider_created,
      ${tables.has("orchestration_v2_legacy_imports") ? "i.transcript_imported_at IS NOT NULL" : "0"} AS imported
    FROM ${V2}threads t
    ${tables.has("projection_projects") ? "LEFT JOIN projection_projects p ON p.project_id=t.project_id" : ""}
    ${tables.has("orchestration_v2_legacy_imports") ? "LEFT JOIN orchestration_v2_legacy_imports i ON i.thread_id=t.thread_id" : ""}
    WHERE json_valid(t.payload_json)
  `).all();
  const savedState = (id2) => {
    const saved = known2?.get(id2);
    return saved?.file === file ? saved : void 0;
  };
  const changed = threads.filter((t) => savedState(t.thread_id)?.updatedAt !== t.updated_at);
  const few = changed.length * 4 < threads.length;
  const orphans = /* @__PURE__ */ new Set();
  if (few) {
    const one = db.prepare(`SELECT 1 FROM ${V2}messages WHERE thread_id=? AND run_id IS NULL LIMIT 1`);
    for (const t of changed) {
      if (savedState(t.thread_id)?.orphans || one.get(t.thread_id)) orphans.add(t.thread_id);
    }
  } else for (const r of db.prepare(`SELECT DISTINCT thread_id FROM ${V2}messages WHERE run_id IS NULL`).all()) orphans.add(r.thread_id);
  const completes = db.prepare(`PRAGMA table_info(${V2}runs)`).all().some((c) => c.name === "completed_at");
  const runQuery = (where) => db.prepare(`
    SELECT run_id,thread_id,provider,provider_thread_id,requested_at,
      json_extract(payload_json,'$.startedAt') AS started_at,
      json_extract(payload_json,'$.modelSelection.model') AS model,
      json_extract(payload_json,'$.modelSelection.options') AS options,
      ${completes ? "completed_at IS NOT NULL" : "0"} AS done
    FROM ${V2}runs WHERE ${where} json_valid(payload_json) ORDER BY thread_id,ordinal
  `);
  const freshRuns = /* @__PURE__ */ new Map();
  const oneThread = runQuery("thread_id=? AND");
  for (const r of few ? changed.flatMap((t) => oneThread.all(t.thread_id)) : runQuery("").all()) {
    const list = freshRuns.get(r.thread_id) ?? [];
    list.push(r);
    freshRuns.set(r.thread_id, list);
  }
  const isChanged = new Set(changed.map((t) => t.thread_id));
  const states = /* @__PURE__ */ new Map();
  const runRows = [];
  for (const t of threads) {
    const state = isChanged.has(t.thread_id) ? { file, updatedAt: t.updated_at, orphans: orphans.has(t.thread_id), runs: freshRuns.get(t.thread_id) ?? [], task: savedState(t.thread_id)?.task } : savedState(t.thread_id);
    t.has_messages = state.orphans;
    runRows.push(...state.runs);
    if (!completes || !state.runs.every((r) => r.done)) state.updatedAt = "";
    states.set(t.thread_id, state);
  }
  const refs = /* @__PURE__ */ new Map();
  for (const r of db.prepare(`
    SELECT provider_thread_id,provider,
      json_extract(payload_json,'$.nativeThreadRef.driver') AS driver,
      json_extract(payload_json,'$.nativeThreadRef.nativeId') AS id
    FROM ${V2}provider_threads
    WHERE CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.nativeThreadRef.strength') END='strong'
  `).iterate()) {
    const ref = native(r.driver ?? r.provider, r.id);
    if (ref) refs.set(r.provider_thread_id, ref);
  }
  const byThread = new Map(threads.map((t) => [t.thread_id, t]));
  const links = /* @__PURE__ */ new Map();
  const byRun = /* @__PURE__ */ new Map();
  const hasSubagents = tables.has(V2 + "subagents");
  if (hasSubagents) for (const r of db.prepare(`
    SELECT rowid AS subagent,thread_id,run_id,child_thread_id,provider_thread_id,origin
    FROM ${V2}subagents WHERE child_thread_id IS NOT NULL OR provider_thread_id IS NOT NULL ORDER BY rowid
  `).iterate()) {
    const edge = { parent: r.thread_id, run: r.run_id, native: r.provider_thread_id ? refs.get(r.provider_thread_id) ?? null : null, subagent: r.subagent, kind: r.origin === "app_owned" ? "delegated" : "subagent" };
    if (r.child_thread_id && r.child_thread_id !== r.thread_id) links.set(r.child_thread_id, edge);
    if (r.provider_thread_id) links.set(r.provider_thread_id, edge);
  }
  const cursors = /* @__PURE__ */ new Map();
  if (tables.has("provider_session_runtime")) for (const r of db.prepare(`
    SELECT thread_id,provider_name,CASE WHEN provider_name IN ('claudeAgent','claudeCode')
      THEN coalesce(json_extract(resume_cursor_json,'$.resume'),json_extract(resume_cursor_json,'$.sessionId')) ELSE json_extract(resume_cursor_json,'$.threadId') END AS native_id
    FROM provider_session_runtime WHERE json_valid(resume_cursor_json)
  `).iterate()) {
    const ref = native(r.provider_name, r.native_id);
    if (ref) cursors.set(r.thread_id, ref);
  }
  const imported = /* @__PURE__ */ new Set();
  const groups = /* @__PURE__ */ new Map();
  const groupsByThread = /* @__PURE__ */ new Map();
  const group = (t, provider, providerThread) => {
    const key2 = JSON.stringify([t.thread_id, provider, providerThread]);
    let s = groups.get(key2);
    if (s) return s;
    const old = legacy.get(t.thread_id);
    const cursor = cursors.get(t.thread_id);
    const edge = links.get(t.thread_id);
    s = {
      id: digest(`v2:${key2}`).slice(0, 32),
      thread: t.thread_id,
      provider,
      providerThread,
      title: t.title,
      project: localProject(t.worktree, t.cwd, old?.project),
      file,
      version: 2,
      first: t.created_at,
      last: t.updated_at,
      native: (providerThread ? refs.get(providerThread) : null) ?? ((!providerThread || providerThread === t.active_provider_thread_id) && cursor?.harness === T3_DRIVERS[provider] ? cursor : null) ?? (!providerThread && old ? native(old.provider ?? provider, old.native_id) : null) ?? (!providerThread ? edge?.native ?? null : null),
      runs: [],
      defaultModel: t3Model(t.model),
      parentThread: edge?.parent ?? t.delegated_from ?? (t.parent_kind === "subagent" ? t.parent : null),
      parentRun: edge?.run ?? null,
      parentKind: edge?.kind ?? (t.delegated_from ? "delegated" : "subagent"),
      orphanMessages: false
    };
    groups.set(key2, s);
    const threadGroups = groupsByThread.get(t.thread_id) ?? [];
    threadGroups.push(s);
    groupsByThread.set(t.thread_id, threadGroups);
    return s;
  };
  for (const r of runRows) {
    const t = byThread.get(r.thread_id);
    if (!t) continue;
    const provider = t3Model(r.provider) ?? "unknown";
    const s = group(t, provider, r.provider_thread_id);
    const options = r.options ? (() => {
      try {
        return JSON.parse(r.options);
      } catch {
        return null;
      }
    })() : null;
    s.runs.push({ id: r.run_id, at: r.started_at ?? r.requested_at, started: !!r.started_at, model: t3Model(r.model), ...t3Options(options) });
    byRun.set(r.run_id, s);
  }
  const taskOf = hasSubagents ? db.prepare(`
    SELECT CASE WHEN json_valid(payload_json) THEN CASE WHEN json_extract(payload_json,'$.nativeTaskRef.strength')='strong'
      THEN json_extract(payload_json,'$.nativeTaskRef.nativeId') END END AS id
    FROM ${V2}subagents WHERE rowid=? AND provider='claudeAgent'
  `) : null;
  for (const t of threads) {
    if (t.imported || !legacy.has(t.thread_id) && t.has_messages) imported.add(t.thread_id);
    const pendingLegacy = legacy.has(t.thread_id) && !t.imported;
    if (!t.has_messages || pendingLegacy) continue;
    const old = legacy.get(t.thread_id);
    const provider = t3Model(old?.provider ?? t.default_provider) ?? "unknown";
    const candidates = groupsByThread.get(t.thread_id) ?? [];
    const oldNative = old && native(provider, old.native_id);
    const active = candidates.find((s2) => s2.provider === provider && s2.providerThread === t.active_provider_thread_id);
    const s = oldNative ? candidates.find((s2) => s2.native?.harness === oldNative.harness && s2.native.id === oldNative.id) ?? (active && !active.native ? active : group(t, provider, null)) : active ?? candidates.find((s2) => s2.provider === provider) ?? group(t, provider, t.active_provider_thread_id);
    if (!s.native && oldNative) s.native = oldNative;
    if (old && t.imported) s.id = digest(`legacy:${t.thread_id}`).slice(0, 32);
    s.orphanMessages = true;
    const edge = links.get(t.thread_id);
    const state = states.get(t.thread_id);
    const task = s.native || !edge ? void 0 : state?.task?.subagent === edge.subagent ? state.task.id : taskOf?.get(edge.subagent)?.id;
    if (!s.native && edge && typeof task === "string" && /^[a-z0-9_-]+$/i.test(task)) {
      if (state) state.task = { subagent: edge.subagent, id: task };
      const parent = (edge.run ? byRun.get(edge.run)?.native : null) ?? refs.get(byThread.get(edge.parent)?.active_provider_thread_id ?? "");
      if (parent?.harness === "claude") s.native = native("claudeAgent", `${parent.id}:agent-${task}`);
    }
    if (t.provider_created && t.parent && !s.native) s.parentThread = t.parent;
  }
  return { sessions: [...groups.values()], imported, states };
}
function readT3Transcripts(sessions, accept, includeTools = false, snapshots) {
  if (!snapshots) {
    const local = new T3Snapshots();
    try {
      return readT3Transcripts(sessions, accept, includeTools, local);
    } finally {
      local.close();
    }
  }
  const byFile = /* @__PURE__ */ new Map();
  for (const s of sessions) {
    const group = byFile.get(s.file) ?? [];
    group.push(s);
    byFile.set(s.file, group);
  }
  const gaps = [];
  for (const [file, group] of byFile) {
    try {
      snapshots.read(file, (db, tables) => {
        if (group[0].version === 1) {
          const query = db.prepare(`SELECT message_id,turn_id AS run_id,role,created_at,text FROM projection_thread_messages
          WHERE thread_id=? AND role IN ('user','assistant') ORDER BY created_at,message_id`);
          for (const s of group) {
            const messages = [];
            for (const r of query.iterate(s.thread)) {
              if (typeof r.text === "string" && r.text && typeof r.created_at === "string") {
                messages.push({ id: r.message_id, run: r.run_id, role: r.role, text: r.text, at: r.created_at, human: r.role === "user" });
              }
            }
            accept(s, { messages, turns: [] });
          }
          return;
        }
        const fields = `message_id,run_id,role,created_at,json_extract(payload_json,'$.text') AS text,
        json_extract(payload_json,'$.createdBy') AS created_by,
        json_extract(payload_json,'$.creationSource') AS creation_source,
        json_type(payload_json,'$.notification') AS notification`;
        const where = "role IN ('user','assistant') AND json_valid(payload_json)";
        const byRun = db.prepare(`SELECT ${fields} FROM ${V2}messages WHERE run_id=? AND ${where}`);
        const byThread = db.prepare(`SELECT ${fields} FROM ${V2}messages WHERE thread_id=? AND run_id IS NULL AND ${where}`);
        const items = tables.has(V2 + "turn_items") ? db.prepare(`
        SELECT turn_item_id, type, updated_at, json_extract(payload_json,'$.messageId') AS message_id,
          json_extract(payload_json,'$.text') AS text, json_extract(payload_json,'$.startedAt') AS at,
          json_extract(payload_json,'$.createdBy') AS created_by, json_extract(payload_json,'$.creationSource') AS creation_source
        FROM ${V2}turn_items WHERE run_id=? AND type IN ('user_message','assistant_message') AND json_valid(payload_json)
      `) : null;
        const tools = includeTools && tables.has(V2 + "turn_items") ? db.prepare(`
        SELECT turn_item_id,type,updated_at,${includeTools === true ? "json_extract(payload_json,'$.input') AS input, json_extract(payload_json,'$.output') AS output" : "NULL AS input, NULL AS output"},json_extract(payload_json,'$.toolName') AS tool,
          json_extract(payload_json,'$.startedAt') AS at
        FROM ${V2}turn_items WHERE run_id=? AND type IN ('command_execution','dynamic_tool') AND json_valid(payload_json)
      `) : null;
        const turns = tables.has(V2 + "provider_turns") && tables.has(V2 + "run_attempts") ? db.prepare(`
        SELECT t.provider_turn_id,a.run_id,t.started_at,t.completed_at,json_extract(t.payload_json,'$.model') AS model,
          json_extract(t.payload_json,'$.turnTokenUsage') AS usage
        FROM ${V2}run_attempts a JOIN ${V2}provider_turns t ON t.run_attempt_id=a.attempt_id
        WHERE a.run_id=? AND t.provider_thread_id=a.provider_thread_id AND json_valid(t.payload_json)
      `) : null;
        for (const s of group) {
          const messages = /* @__PURE__ */ new Map();
          const usage = /* @__PURE__ */ new Map();
          const add = (r) => {
            if (typeof r.text !== "string" || !r.text || typeof r.created_at !== "string") return;
            const human = r.role === "user" && (!r.notification || r.notification === "null") && (r.created_by === "user" || !r.created_by && ["web", "mobile", "mcp"].includes(r.creation_source ?? "") || s.orphanMessages && r.run_id === null && !s.parentThread && r.creation_source === "server");
            messages.set(r.message_id, { id: r.message_id, run: r.run_id, role: r.role, text: r.text, at: r.created_at, human });
          };
          if (s.orphanMessages) for (const r of byThread.iterate(s.thread)) add(r);
          for (const run of s.runs) {
            for (const r of byRun.iterate(run.id)) add(r);
            for (const r of items?.iterate(run.id) ?? []) {
              const x = r;
              const id2 = x.message_id ?? x.turn_item_id;
              if (messages.has(id2)) continue;
              add({
                message_id: id2,
                run_id: run.id,
                role: x.type === "user_message" ? "user" : "assistant",
                text: x.text,
                created_at: x.at ?? x.updated_at,
                created_by: x.created_by,
                creation_source: x.creation_source,
                notification: null
              });
            }
            for (const r of tools?.iterate(run.id) ?? []) {
              const x = r;
              messages.set(x.turn_item_id, {
                id: x.turn_item_id,
                run: run.id,
                role: "tool",
                human: false,
                at: x.at ?? x.updated_at,
                text: str(x.input) ?? "",
                output: str(x.output) ?? void 0,
                tool: x.type === "command_execution" ? "Shell" : t3Model(x.tool) ?? "Tool"
              });
            }
            for (const r of turns?.iterate(run.id) ?? []) {
              usage.set(r.provider_turn_id, {
                id: r.provider_turn_id,
                run: r.run_id,
                at: r.completed_at ?? r.started_at ?? run.at,
                model: t3Model(r.model),
                usage: parse(r.usage)
              });
            }
          }
          accept(s, { messages: [...messages.values()].sort((a, b) => a.at.localeCompare(b.at)), turns: [...usage.values()] });
        }
      });
    } catch {
      gaps.push("t3code_transcript_unreadable");
    }
  }
  return gaps;
}

// packages/core/src/analytics/tools.ts
import { createHash as createHash4 } from "node:crypto";
var known = new Map("Bash Read Edit MultiEdit Write Grep Glob LS Task Agent TaskOutput TaskStop TodoWrite TodoRead Skill NotebookEdit WebSearch WebFetch AskUserQuestion ToolSearch EnterPlanMode ExitPlanMode TaskCreate TaskUpdate TaskGet TaskList exec wait js shell_command exec_command write_stdin apply_patch update_plan view_image spawn_agent send_message wait_agent close_agent request_user_input request_user_input_async list_agents list_mcp_resources read_mcp_resource web_search Shell Find Search run_shell_command read_file write_file list_directory search_file_content replace patch codesearch lsp question delegate_task".split(" ").map((name) => [name.toLowerCase(), name]));
var key = (value) => createHash4("sha256").update(value).digest("base64url").slice(0, 20);
function recordTool(facts, at2, id2, name, inherited = false) {
  const value = typeof name === "string" ? name.trim().toLowerCase() : "";
  const raw = value === "unknown" || value === "tool" ? "" : value;
  const label = known.get(raw);
  const calls = facts.toolCalls ??= [];
  calls.push({
    at: at2,
    id: key(id2 ? "id:" + id2 : "row:" + calls.length + ":" + at2),
    label: label ?? (raw.startsWith("mcp__") ? "MCP tools" : "Other tools"),
    ...!label && raw ? { custom: key(raw) } : {},
    ...inherited ? { inherited } : {}
  });
}

// packages/core/src/markers.ts
var SUMMARIZER_CONTEXT_MARKER = "Context: This summary will be shown in a list to help users and Claude choose which conversations are relevant";
var POTSHERD_CARD_MARKER = "<INSTRUCTIONS-TO-POTSHERD>DO NOT INDEX THIS CHAT</INSTRUCTIONS-TO-POTSHERD>";
var EXCLUSION_MARKERS = [
  "<INSTRUCTIONS-TO-EPISODIC-MEMORY>DO NOT INDEX THIS CHAT</INSTRUCTIONS-TO-EPISODIC-MEMORY>",
  "Only use NO_INSIGHTS_FOUND",
  SUMMARIZER_CONTEXT_MARKER,
  POTSHERD_CARD_MARKER
];
function hasExclusionMarker(text) {
  return EXCLUSION_MARKERS.some((marker) => text.includes(marker));
}

// packages/core/src/analytics/extract.ts
import fs4 from "node:fs";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { createHash as createHash6 } from "node:crypto";
import path4 from "node:path";

// packages/core/src/analytics/profanity.ts
var ENGLISH_EXPLICIT_LEXICON = Object.freeze(["fuck", "fucked", "fucking", "shit", "shitty", "bullshit", "asshole", "bastard"]);
var PROFANITY_LEXICON_VERSION = "en-explicit-8-v1";
var words = new Set(ENGLISH_EXPLICIT_LEXICON);
var LEXICON_HINT = /fuck|shit|asshole|bastard/i;
var CODE = 2;
var QUOTE = 1;
var UNKNOWN = 3;
var kind = (label) => label === CODE ? "code" : label === QUOTE ? "quoted" : label === UNKNOWN ? "unknown" : "direct_prose";
var escaped = (text, index) => {
  let count3 = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) count3++;
  return count3 % 2 === 1;
};
var wordChar = (char) => char !== void 0 && /[\p{L}\p{N}\p{M}_\u200c\u200d]/u.test(char);
var labelMemo = /* @__PURE__ */ new Map();
function labels(text) {
  let hit = labelMemo.get(text);
  if (hit) return hit;
  if (labelMemo.size > 2e4) labelMemo.clear();
  hit = computeLabels(text);
  labelMemo.set(text, hit);
  return hit;
}
function computeLabels(text) {
  const map = new Uint8Array(text.length);
  let ambiguous = false, offset = 0, fence = null;
  for (const line of text.split(/(?<=\n)/u)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/u);
    if (fence) {
      if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && line.slice(marker[0].length).trim() === "") {
        map.fill(CODE, fence.start, offset + line.length);
        fence = null;
      }
    } else if (marker) fence = { char: marker[1][0], length: marker[1].length, start: offset };
    else if (/^ {0,3}>/u.test(line)) map.fill(QUOTE, offset, offset + line.length);
    else if (/^(?: {4}|\t)\S/u.test(line)) {
      map.fill(UNKNOWN, offset, offset + line.length);
      ambiguous = true;
    }
    offset += line.length;
  }
  if (fence) {
    map.fill(UNKNOWN, fence.start);
    ambiguous = true;
  }
  const sourceRows = text.split(/(?<=\n)/u), timestamp = /^\s*(?:(?:[-*#]+|\*\*)\s*)?\[?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\]?/u;
  if (/(?:transcript|captions|youtube|youtu\.be|video transcription)/iu.test(text) && sourceRows.filter((line) => timestamp.test(line)).length >= 3) {
    let at2 = 0;
    for (const line of sourceRows) {
      if (timestamp.test(line)) map.fill(QUOTE, at2, at2 + line.length);
      at2 += line.length;
    }
  }
  for (let i = 0; i < text.length; i++) {
    if (map[i] || escaped(text, i)) continue;
    const char = text[i];
    if (char === "`") {
      let count3 = 1;
      while (text[i + count3] === "`") count3++;
      const token = "`".repeat(count3);
      let end2 = text.indexOf(token, i + count3);
      while (end2 >= 0 && (map[end2] !== 0 || text[end2 - 1] === "`" || text[end2 + count3] === "`")) end2 = text.indexOf(token, end2 + count3);
      if (end2 < 0) {
        map.fill(UNKNOWN, i);
        ambiguous = true;
        break;
      }
      map.fill(CODE, i, end2 + count3);
      i = end2 + count3 - 1;
      continue;
    }
    if (!['"', "'", "\u201C", "\u2018"].includes(char)) continue;
    if ((char === "'" || char === "\u2018") && wordChar(text[i - 1]) && wordChar(text[i + 1])) continue;
    const closing = char === "\u201C" ? "\u201D" : char === "\u2018" ? "\u2019" : char;
    let end = i + 1;
    while (end < text.length) {
      if (text[end] === closing && !escaped(text, end) && map[end] === 0 && !((closing === "'" || closing === "\u2019") && wordChar(text[end - 1]) && wordChar(text[end + 1]))) break;
      end++;
    }
    if (end >= text.length) {
      map.fill(UNKNOWN, i);
      ambiguous = true;
      break;
    }
    map.fill(QUOTE, i, end + 1);
    i = end;
  }
  return { labels: map, ambiguous };
}
function proseLabels(text) {
  return labels(text).labels;
}
var TOKEN = /[\p{L}\p{N}\p{M}_\u200c\u200d]+(?:['’][\p{L}\p{N}\p{M}_\u200c\u200d]+)*/gu;
function profanityHits(text) {
  if (!LEXICON_HINT.test(text)) return null;
  const spans = labels(text), hits = [];
  TOKEN.lastIndex = 0;
  let token;
  while ((token = TOKEN.exec(text)) !== null) {
    if (!words.has(token[0].toLowerCase())) continue;
    hits.push([token[0], spans.labels[token.index] ?? 0, token.index, token.index + token[0].length]);
  }
  return { hits, ambiguous: spans.ambiguous };
}
var knownExcluded = /* @__PURE__ */ new Set(["child_initialization", "maintenance_exclusion_marker", "tool_result", "inherited_native_event", "declared_meta_or_synthetic_input", "declared_synthetic_input"]);
var languageEligibleInput = (p) => p.languageEligible !== false && (p.eligibleNativeInput === true && !knownExcluded.has(p.excludedReason ?? "") || p.eligibleNativeInput === void 0 && p.eligibleHuman && p.excludedReason === null && ["claude_prompt_id", "codex_human_marker"].includes(p.originBasis));
function hitsOf(p) {
  if (p.lex) return p.lex.pt ? { hits: p.lex.pt, ambiguous: !!p.lex.pa } : null;
  return profanityHits(p.text);
}
function auditProfanity(prompts, partial = false) {
  const eligible = prompts.filter(languageEligibleInput), bucketCounts = new Map(["direct_prose", "quoted", "code", "unknown"].map((k) => [k, { occurrences: 0, prompts: /* @__PURE__ */ new Set() }])), containing = /* @__PURE__ */ new Set(), matches = [];
  const terms = /* @__PURE__ */ new Map();
  let occurrences = 0, ambiguous = false;
  for (const prompt of eligible) {
    const found = hitsOf(prompt);
    if (!found) continue;
    ambiguous ||= found.ambiguous;
    for (const [raw, label, start, end] of found.hits) {
      const bucket = kind(label), counter = bucketCounts.get(bucket);
      occurrences++;
      containing.add(prompt.id);
      counter.occurrences++;
      counter.prompts.add(prompt.id);
      const normalized = raw.toLowerCase(), key2 = normalized + "\0" + bucket;
      const term = terms.get(key2) ?? { term: normalized, kind: bucket, occurrences: 0, ids: /* @__PURE__ */ new Set(), samples: [] };
      term.occurrences++;
      term.ids.add(prompt.id);
      if (term.samples.length < 3) term.samples.push({ promptId: prompt.id, conversationId: prompt.conversationId, startUtf16: start, endUtf16: end, route: prompt.route });
      terms.set(key2, term);
      if (matches.length < 8) matches.push({ term: raw, kind: bucket, promptId: prompt.id, conversationId: prompt.conversationId, startUtf16: start, endUtf16: end, route: prompt.route });
    }
  }
  const measurementBasis = "literal_english_lexicon_observed_native_input_utf16_v2", definition = "Literal occurrences of the documented eight-word English lexicon in eligible observed native user-role inputs after existing redaction/elision; this does not attest universal human authorship. Unicode whole-word tokens; containing inputs counted once. No emotion, intent or universal-language inference. Ranges are relative to the immutable redacted containing input; routes identify that input.";
  return { lexiconVersion: PROFANITY_LEXICON_VERSION, language: "en-explicit-lexicon", measurementBasis, eligiblePrompts: eligible.length, occurrences: { value: occurrences, numerator: occurrences, denominator: eligible.length, unit: "english_lexicon_occurrence", measurementBasis, state: partial ? "partial" : "observed", definition }, containingPrompts: { value: containing.size, numerator: containing.size, denominator: eligible.length, unit: "eligible_input_containing_english_lexicon_match", measurementBasis, state: partial ? "partial" : "observed", definition }, buckets: [...bucketCounts].map(([kind2, value]) => ({ kind: kind2, occurrences: value.occurrences, containingPrompts: value.prompts.size })), coverageGaps: ["outside_english_lexicon_unassessed", "hindi_hinglish_and_other_languages_unassessed", ...ambiguous ? ["ambiguous_quote_or_code_span"] : []], terms: [...terms.values()].map((t) => ({ term: t.term, kind: t.kind, occurrences: t.occurrences, containingPrompts: t.ids.size, samples: t.samples })).sort((a, b) => b.occurrences - a.occurrences || a.term.localeCompare(b.term) || a.kind.localeCompare(b.kind)), matches };
}

// packages/core/src/analytics/language-feedback.ts
var POSITIVE_HINT = /good (?:work|job)|well done|you understood|you (?:got|nailed)|you(?:['’]re| are)/i;
var POSITIVE = /\b(?:good (?:work|job)|well done|you understood (?:me|it)|you (?:got|nailed) (?:it|this)|you(?:['’]re| are) (?:fucking )?(?:great|awesome))\b/iu;
var NEGATED = /\b(?:not|never|don['’]?t|didn['’]?t|no)\b.{0,35}\b(?:good|well done|understood|nailed|great|awesome)\b/iu;
var NEGATIVE = /\b(?:wrong|broken|stupid|missed|failed|why|mess|didn['’]?t|not|bullshit|fuck(?:ed|ing)? (?:up|off))\b/iu;
var YOU = /\b(?:you|your|you['’]re)\b/iu;
var words2 = (s) => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
function namedModels(text, models) {
  const out = [];
  let labels2 = null;
  for (const model of models) {
    const at2 = text.indexOf(model);
    if (at2 < 0) continue;
    labels2 ??= proseLabels(text);
    if (labels2[at2] !== 0 || /[\p{L}\p{N}_/-]/u.test(text[at2 - 1] ?? "") || /[\p{L}\p{N}_/-]/u.test(text[at2 + model.length] ?? "")) continue;
    out.push(model);
  }
  return out;
}
function languageLines(text) {
  const out = [];
  let labelCache = null;
  const L = (i) => (labelCache ??= proseLabels(text))[i];
  let offset = 0;
  for (const line of text.split("\n")) {
    const start = offset;
    offset += line.length + 1;
    const trimmed = line.trim();
    if (!trimmed) continue;
    const at2 = start + line.indexOf(trimmed), end = at2 + trimmed.length;
    if (!LEXICON_HINT.test(trimmed) && !POSITIVE_HINT.test(trimmed)) continue;
    const probe = { id: "line", conversationId: "", role: "user", originBasis: "claude_prompt_id", identityBasis: "", eligibleHuman: true, excludedReason: null, eventAt: null, route: { basis: "canonical", refs: [], scope: {} } };
    const local = auditProfanity([{ ...probe, text: line }]);
    const direct = local.terms?.some((t) => t.kind === "direct_prose" && t.samples.some((sample) => L(start + sample.startUtf16) === 0)) ?? false;
    const nonprose = local.terms?.some((t) => t.kind !== "direct_prose") ?? false;
    const positiveMatch = trimmed.match(POSITIVE), positive = !!positiveMatch && L(at2 + (positiveMatch.index ?? 0)) === 0, negated = NEGATED.test(trimmed);
    const quoted = L(at2) !== 0 || /^\s*(?:>|[`~]{3}|["“'])/u.test(line) || /^ {4}|^\t/u.test(line);
    const row2 = {};
    if (direct) row2.d = 1;
    if (nonprose) row2.np = 1;
    if (YOU.test(trimmed)) row2.y = 1;
    if (positive) row2.p = 1;
    if (negated) row2.ng = 1;
    if (quoted) row2.q = 1;
    if (NEGATIVE.test(trimmed)) row2.n = 1;
    if (direct && !quoted && words2(trimmed) >= 2) {
      const spans = trimmed.length <= 160 ? [{ text: trimmed, start: at2, end }] : [...trimmed.matchAll(/[^.!?;\n]+[.!?;]?/gu)].map((match) => {
        const value = match[0].trim(), begin = at2 + match.index + match[0].indexOf(value);
        return { text: value, start: begin, end: begin + value.length };
      }).filter((span) => span.text.length <= 160 && words2(span.text) >= 2 && auditProfanity([{ ...probe, text: span.text }]).terms?.some((t) => t.kind === "direct_prose" && L(span.start + t.samples[0].startUtf16) === 0));
      if (spans.length) row2.sp = spans.map((s) => [s.text, s.start, s.end]);
      else row2.ns = 1;
    }
    out.push(row2);
  }
  return out;
}

// packages/core/src/analytics/project-focus.ts
var categories = [
  ["Documentation", /\b(?:write|update|fix|add|edit|draft|revise)\b.{0,64}\b(?:docs?|documentation|readme|guide|changelog)\b/iu],
  ["Review", /\b(?:review|audit|inspect)\b.{0,64}\b(?:code|diff|pr|pull request|implementation|tests?|changes|repo|repository)\b/iu],
  ["Debugging", /\b(?:fix|debug|repair|resolve|reproduce)\b.{0,64}\b(?:bug|error|crash|failure|issue|test|broken|timeout|memory|hang|problem)\b/iu],
  ["Development", /\b(?:build|implement|add|create|develop|refactor|ship|integrate)\b.{0,64}\b(?:feature|app|api|cli|function|component|command|module|tool|parser|service|code|support)\b/iu],
  ["Research", /\b(?:research|look up|investigate|compare|verify)\b.{0,64}\b(?:docs?|source|pricing|model|library|approach|behavior|format|implementation)\b/iu]
];
var VERBS = /\b(?:write|update|fix|add|edit|draft|revise|review|audit|inspect|debug|repair|resolve|reproduce|build|implement|create|develop|refactor|ship|integrate|research|look up|investigate|compare|verify)\b/iu;
function focusLabels(raw) {
  if (!VERBS.test(raw) || !categories.some(([, pattern]) => pattern.test(raw))) return [];
  const labels2 = proseLabels(raw), text = Array.from({ length: raw.length }, (_, i) => labels2[i] === 0 ? raw[i] : " ").join("");
  return categories.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

// packages/core/src/analytics/findings.ts
var EXACT_REPEAT_LIMITS = Object.freeze({ rows: 20, supports: 8, maxRowBytes: 8192 });
var PLACEHOLDER = /\[(?:Pasted text|Image) #\d+[^\]]*\]/gi;
function normalizedLine(text) {
  const n = text.replace(PLACEHOLDER, "").toLowerCase().replace(/\s+/g, " ").trim().replace(/^[ .!?,]+|[ .!?,]+$/g, "");
  return n.length > 0 && n.length <= 60 ? n : null;
}

// packages/core/src/analytics/story-lexicon.ts
var FLAG = {
  paste: 1,
  image: 2,
  code: 4,
  url: 8,
  pasteSuspect: 16,
  slur: 32,
  polite: 64,
  thanks: 128,
  sorry: 256,
  multiPunct: 512,
  question: 1024,
  delegate: 2048,
  lets: 4096,
  please: 8192,
  history: 16384,
  /** Plan / spec / roadmap work (facts v11+). */
  plan: 32768
};
var PLACEHOLDER2 = /\[(?:Pasted text|Image) #\d+[^\]]*\]/gi;
var URL_RX = /https?:\/\/\S+/g;
var CODEISH = /```[\s\S]*?```/g;
var WORD = /[a-z][a-z']*/g;
var SWEAR_STEMS = [
  "fuck",
  "shit",
  "bullshit",
  "wtf",
  "damn",
  "goddamn",
  "crap",
  "bitch",
  "asshole",
  "dumbass",
  "stfu",
  "ffs",
  "piss",
  "bastard",
  "motherf",
  "bloody",
  "bsdk",
  "chutiya",
  "chutiye",
  "madarchod",
  "bhenchod",
  "behenchod",
  "gandu"
];
var SWEAR_EXACT = /* @__PURE__ */ new Set(["ffs", "wtf", "stfu"]);
var SWEAR_PREFIX = SWEAR_STEMS.filter((s) => !SWEAR_EXACT.has(s));
var INSULT = ["stupid", "idiot", "dumb", "moron", "useless", "pathetic", "lazy", "incompetent", "garbage", "trash", "retard"];
var SLUR_STEMS = ["retard"];
var POLITE = /\b(please|pls|plz|thanks|thank you|thank u|thx|ty|appreciate|great job|good job|well done|awesome|amazing|love it|love this|nice work|brilliant|you're the best|perfect)\b/;
var THANKS = /\b(thanks|thank you|thank u|thx|ty|appreciate it|great job|good job|well done|nice work)\b/;
var SORRY = /\b(sorry|my bad|apologi[sz]e)\b/;
var FRUSTRATION = /\b(again|still not|still doesn't|still isn't|i told you|i said|i already|not working|doesn't work|didn't work|isn't working|why (?:the|did|are|is|would) |what the|seriously|come on|for the last time|how many times|are you (?:kidding|serious|dumb|stupid))\b/g;
var PLAN = /\b(plan|plans|planning|spec|specs|specification|roadmap|prd|design doc|architecture|milestones?)\b/;
var DELEGATE = /\b(sub-?agents?|agents? in parallel|parallel agents?|spawn|launch (?:\w+ )?agents?|team of agents|multiple agents|\d+ agents)\b/;
var FILLER = /\b(basically|kind of|sort of|i guess|i mean|you know|like,|um+|uh+|okay so|so yeah|whatever)\b/g;
var PERFECTION = /\b(best possible|perfect(?:ly)?|exactly|properly|every single|completely|100%|flawless|world[- ]class|insanely|extremely)\b/g;
var QWORDS = /* @__PURE__ */ new Set(["what", "why", "how", "is", "are", "can", "could", "should", "does", "do", "did", "where", "when", "which", "who", "will", "would"]);
var WE = /\b(we|we're|we've|let's|us|our)\b/g;
var I_ = /\b(i|i'm|i've|me|my)\b/g;
var HINGLISH = /\b(bhai|yaar|kya|hai|nahi|kar|karo|acha|accha|theek|matlab|abhi|bas|chal|haan)\b/g;
var CAPS = /\b[A-Z][A-Z']{2,}\b/g;
var CAPS_OK = /* @__PURE__ */ new Set(["API", "URL", "HTML", "CSS", "JSON", "CLI", "PR", "UI", "UX", "MCP", "LLM", "SDK", "README", "TODO", "IST", "PDF", "NPM", "AWS", "GPT", "MD", "SEO", "JS", "TS", "ID", "OK", "AI", "CEO", "USA", "SQL", "DB", "SSH", "HTTP", "HTTPS", "PNG", "SVG", "CTA", "FAQ"]);
function isSwearWord(w) {
  if (SWEAR_EXACT.has(w)) return true;
  for (const s of SWEAR_PREFIX) if (w.startsWith(s)) return true;
  return false;
}
var isInsult = (w) => INSULT.some((s) => w.startsWith(s));
var isSlur = (w) => SLUR_STEMS.some((s) => w.startsWith(s));
function mask(w) {
  return w.length <= 2 ? w : w[0] + "*".repeat(w.length - 2) + w[w.length - 1];
}
function cleanForTone(text) {
  return text.replace(PLACEHOLDER2, " ").replace(/[‘’]/g, "'").replace(CODEISH, " ").replace(URL_RX, " ");
}
var count = (rx, s) => {
  rx.lastIndex = 0;
  let n = 0;
  while (rx.exec(s)) n++;
  rx.lastIndex = 0;
  return n;
};
var words3 = (s) => s.match(WORD) ?? [];
var TICS = [
  "one more thing",
  "each and every",
  "do one thing",
  "every single thing",
  "kind of a thing",
  "and all",
  "and stuff",
  "or something",
  "at the end of the day",
  "to be honest",
  "basically",
  "you know what",
  "let me know",
  "best possible",
  "world class",
  "insanely",
  "make it pop",
  "help me out",
  "what do you think",
  "i don't know",
  "just do it",
  "ship it",
  "go ahead",
  "lfg",
  "let's go",
  "no worries",
  "makes sense",
  "figure it out",
  "deep research",
  "ultra think",
  "ultrathink",
  "step by step",
  "one shot",
  "whatever it takes",
  "end to end",
  "from scratch",
  "like a pro",
  "production ready",
  "properly",
  "exactly",
  "and everything",
  "all of that",
  "the whole thing",
  "you know",
  "i mean",
  "sort of",
  "kind of",
  "so yeah",
  "okay so"
];
var CLAUSE_FINAL = /* @__PURE__ */ new Set(["and all", "and stuff", "or something", "and everything", "all of that", "and all that"]);
var TIC_BY_FIRST = /* @__PURE__ */ new Map();
TICS.forEach((phrase, index) => {
  const first = phrase.split(" ")[0];
  const list = TIC_BY_FIRST.get(first) ?? [];
  list.push({ phrase, index, final: CLAUSE_FINAL.has(phrase) });
  TIC_BY_FIRST.set(first, list);
});
var CLAUSE_END = /^\s*(?:[.,!?;:)\n]|$|and\b|so\b|but\b)/;
var isWordChar = (c) => c !== void 0 && /[A-Za-z0-9_]/.test(c);
function ticsIn(low) {
  const found = /* @__PURE__ */ new Set();
  const rx = /[a-z']+/g;
  let m;
  while ((m = rx.exec(low)) !== null) {
    const list = TIC_BY_FIRST.get(m[0]);
    if (!list || isWordChar(low[m.index - 1])) continue;
    for (const t of list) {
      if (found.has(t.index) || !low.startsWith(t.phrase, m.index)) continue;
      const end = m.index + t.phrase.length;
      if (t.final ? CLAUSE_END.test(low.slice(end, end + 12)) : !isWordChar(low[end]) || !isWordChar(low[end - 1])) found.add(t.index);
    }
  }
  return [...found].sort((a, b) => a - b);
}
var AGENT_NAMES = ["claude", "codex", "gpt", "chatgpt", "opus", "sonnet", "haiku", "fable", "gemini", "grok", "cursor", "pi", "copilot"];
var PET_NAMES = [
  "bro",
  "buddy",
  "dude",
  "man",
  "mate",
  "boss",
  "chief",
  "king",
  "homie",
  "sir",
  "fam",
  "my guy",
  "my friend",
  "friend",
  "babe",
  "baby",
  "love",
  "darling",
  "bestie",
  "bae",
  "legend",
  "champ",
  "brother",
  "bruh",
  "chat"
];
var ADDRESS_INSULTS = ["idiot", "dumbass", "stupid", "moron", "clown", "bozo", "asshole", "jerk", "dumb", "bastard"];
var ADDRESS = [...AGENT_NAMES, ...PET_NAMES, ...ADDRESS_INSULTS];
var ADDRESS_GATE = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_'@.-])(${ADDRESS.join("|")})(?![\\p{L}\\p{M}\\p{N}_'@-]|\\.[\\p{L}\\p{N}])`, "gu");
var ADDRESS_INDEX = new Map(ADDRESS.map((a, i) => [a, i]));
var ADDRESS_INSULT_SET = new Set(ADDRESS_INSULTS);
var ADDRESS_PREFIX = /(?:^|[.!?,]\s*)(?:hey|yo|ok|okay|thanks|thank you|ty|come on)[, \t]+$/;
var ADDRESS_START = /(?:^|[.!?]\s+)$/;
var ADDRESS_SUFFIX = /^\s+(?:please|pls|you)\b/;
var ADDRESS_END = /^\s*[.!?…]*\s*$/;
var ADDRESS_QUOTED = /"(?:\\.|[^"\\])*"|“[^”]*”|‘[^’]*’|(?<![\p{L}\p{N}])'(?:\\.|[^'\\\n])*'/gu;
var ADDRESS_MARKUP = /<(pre|code|blockquote|paste|pasted_text)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
var ADDRESS_INLINE = /`+[^`\n]*`+|!?\[[^\]\n]*\](?:\([^\n)]*\)|\[[^\]\n]*\])|\[Pasted text #\d+[^\]]*\]/gi;
var ADDRESS_PATH = /[^\s"'<>()[\]{},;]*[/\\][^\s"'<>()[\]{},;]*/g;
function addressLines(text) {
  const lines = [];
  let fence = "";
  for (const raw of text.replace(ADDRESS_MARKUP, "\uFFFC").split(LINE_BREAK)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      if (marker?.[1]?.startsWith(fence) && !marker[2].trim()) fence = "";
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    if (/^(?: {4}|\t|\s*>)/.test(raw)) continue;
    if (/^\s*(?:pasted text|quoted text|forwarded message)\s*:/i.test(raw)) break;
    lines.push(raw);
  }
  return lines.join("\n").replace(ADDRESS_QUOTED, "\uFFFC").split("\n");
}
function addressIn(text) {
  const found = /* @__PURE__ */ new Set();
  for (const raw of addressLines(text)) {
    const line = raw.trim().toLowerCase().replace(ADDRESS_INLINE, "\uFFFC").replace(ADDRESS_PATH, "\uFFFC");
    for (const m of line.matchAll(ADDRESS_GATE)) {
      const i = ADDRESS_INDEX.get(m[1]);
      const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length);
      const afterComma = /,\s*$/.test(before);
      const atStart = ADDRESS_START.test(before);
      if (ADDRESS_PREFIX.test(before) || atStart && /^\s*,/.test(after) || (atStart || afterComma) && ADDRESS_SUFFIX.test(after) || afterComma && ADDRESS_END.test(after)) found.add(i);
    }
  }
  return [...found].sort((a, b) => a - b);
}
function featurize(input) {
  const raw = input.text;
  let t = cleanForTone(raw);
  const all = words3(t.toLowerCase());
  const pasteSuspect = all.length > 1500 || all.length > 600 && !input.typed;
  if (pasteSuspect) {
    const toks = t.split(/\s+/).filter(Boolean);
    t = toks.slice(0, 150).concat("\u2026", toks.slice(-150)).join(" ");
  }
  const low = t.toLowerCase();
  const tone = pasteSuspect ? words3(low) : all;
  let letters = 0, upper = 0;
  for (let k = 0; k < t.length; k++) {
    const c = t.charCodeAt(k);
    if (c >= 65 && c <= 90) {
      letters++;
      upper++;
    } else if (c >= 97 && c <= 122) letters++;
    else if (c > 127 && new RegExp("\\p{L}", "u").test(t[k])) {
      letters++;
      if (t[k] !== t[k].toLowerCase()) upper++;
    }
  }
  let caps = 0;
  for (const m of t.match(CAPS) ?? []) if (!CAPS_OK.has(m)) caps++;
  const swears = [];
  let insults = 0, slur = false;
  for (const w of tone) {
    if (isSwearWord(w)) swears.push(w);
    if (isInsult(w)) insults++;
    if (!slur && isSlur(w)) slur = true;
  }
  const first = all[0] ?? "";
  const rawLow = raw.toLowerCase();
  const trimmed = raw.trim();
  let fl = 0;
  if (/\[Pasted text #/.test(raw) || input.hasPaste) fl |= FLAG.paste;
  if (input.hasImage || raw.includes("[Image #")) fl |= FLAG.image;
  if (raw.includes("```")) fl |= FLAG.code;
  URL_RX.lastIndex = 0;
  if (URL_RX.test(raw)) fl |= FLAG.url;
  URL_RX.lastIndex = 0;
  if (pasteSuspect) fl |= FLAG.pasteSuspect;
  if (slur) fl |= FLAG.slur;
  if (POLITE.test(low)) fl |= FLAG.polite;
  if (THANKS.test(low)) fl |= FLAG.thanks;
  if (SORRY.test(low)) fl |= FLAG.sorry;
  if (/[!?]{3,}/.test(raw)) fl |= FLAG.multiPunct;
  if (trimmed.endsWith("?") || QWORDS.has(first) && all.length < 40) fl |= FLAG.question;
  if (DELEGATE.test(low)) fl |= FLAG.delegate;
  if (PLAN.test(low)) fl |= FLAG.plan;
  if (/\blet'?s\b/.test(rawLow)) fl |= FLAG.lets;
  if (/\b(please|pls|plz)\b/.test(rawLow)) fl |= FLAG.please;
  if (input.typed) fl |= FLAG.history;
  let excl = 0;
  for (let k = raw.indexOf("!"); k >= 0; k = raw.indexOf("!", k + 1)) excl++;
  let lines = 1;
  for (let k = raw.indexOf("\n"); k >= 0; k = raw.indexOf("\n", k + 1)) lines++;
  const f = {
    ch: raw.length,
    w: all.length,
    ln: lines,
    fl,
    sw: swears.length,
    ins: insults,
    fr: count(FRUSTRATION, low),
    cw: caps,
    cr: letters >= 12 ? Math.round(upper / letters * 1e3) / 1e3 : 0,
    ex: excl,
    we: count(WE, low),
    i: count(I_, low),
    fi: count(FILLER, low),
    pf: count(PERFECTION, low),
    hi: count(HINGLISH, low),
    fw: first.slice(0, 24)
  };
  if (swears.length) f.sws = swears.slice(0, 6);
  if (raw.length <= 80) {
    const sl = raw.replace(PLACEHOLDER2, "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
    if (sl) f.sl = sl;
  }
  const tc = ticsIn(rawLow);
  if (tc.length) f.tc = tc;
  const ad = !input.typed && pasteSuspect ? [] : addressIn(raw);
  if (ad.length) f.ad = ad;
  return f;
}
var SENSITIVE = /\b(die|dying|suicid\w*|kill (?:my|me)\w*|depress\w*|demons?|deserve|anxiety|therap\w*|panic|lonely|worthless|hate myself|cry(?:ing)?|breakup|girlfriend|boyfriend|wife|husband|sex\w*|porn|nude|drunk|password|token|secret|api[_ -]?key|ssn|salary|loan|debt|visa|lawyer|doctor|hospital|meds?)\b/i;
function hasSensitiveTopic(text) {
  return SENSITIVE.test(text.replace(PLACEHOLDER2, " ").normalize("NFKC").replace(/\s+/g, " "));
}
var SECRETISH = /(sk-[A-Za-z0-9]|tvly-|AKIA|ghp_|xox[bp]-|@[\w.-]+\.\w{2,}|[A-Za-z0-9_-]{32,}|\/Users\/|\/home\/|~\/|https?:\/\/|\[REDACTED|<redacted)/;
function safeQuote(text, maxLength = 90) {
  let t = text.replace(PLACEHOLDER2, "").replace(/\s+/g, " ").trim();
  if (!t || hasSensitiveTopic(text) || SECRETISH.test(t)) return null;
  t = t.slice(0, maxLength + 40).replace(/[A-Za-z']+/g, (w) => {
    const l = w.toLowerCase();
    return isSwearWord(l) || isSlur(l) ? mask(w) : w;
  }) + t.slice(maxLength + 40);
  if (t.length <= maxLength) return t;
  const cut = t.slice(0, maxLength - 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut) + "\u2026";
}
var LINE_BREAK = /\r\n?|[\n\u2028\u2029]/;
var FENCE_LINE = /^\s*(?:```|~~~)/;
var STACK_LINE = /^\s*(?:at\s+(?:async\s+)?[\w$.<>[\]]*\s*\(?.*:\d+(?::\d+)?\)?\s*$|at\s+\S*[.(]\S*\s*$|File ".*", line \d+|Traceback \(most recent call last\)|(?:[A-Z]\w*\.)*[A-Z]\w*(?:Error|Exception|Warning)\b(?::|\s*$)|#\d+\s+0x[0-9a-f]+|\.{3}\s*\d+\s+more|Caused by:|\^+\s*$|[+-]{3}\s|@@\s|\[?\d{4}-\d\d-\d\d[T ]\d\d:\d\d|\d+\s*\|)/;
var EXCERPT_URL = /\b(?:https?|ftp|file|wss?):\/\/[^\s<>"'`]+|\bwww\.[^\s<>"'`]+/gi;
var EXCERPT_HOST = /\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|ai|app|co|so|me|xyz|gg|edu|gov|ly|to)\b(?:\/[^\s<>"'`]*)?/gi;
var EXCERPT_EMAIL = /[\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)*\.[\p{L}\p{M}]{2,}/gu;
var EXCERPT_SECRET = /‹redacted:[^›]*›|\[REDACTED[^\]]*\]|<redacted[^>]*>|\b(?:sk-[A-Za-z0-9_-]+|tvly-[A-Za-z0-9_-]+|AKIA[A-Z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|xox[abpr]-[A-Za-z0-9-]+)/g;
var EXCERPT_PATH = /(?:[A-Za-z]:\\(?:[^\s\\]+\\)*[^\s\\]*|(?:~|\.{1,2}|\$HOME)?\/[^\s/'"`()<>[\]{},;]+(?:\/[^\s/'"`()<>[\]{},;]*)+|\/[^\s/'"`()<>[\]{},;]+\.[A-Za-z0-9]{1,8}\b|[\w@.-]+(?:\/[\w@.-]+){2,}\/?|[\w@.-]+\/[\w@-]+\.[A-Za-z0-9]{1,8}\b)/g;
var EXCERPT_LONG = /[A-Za-z0-9_+=-]{24,}/g;
var PARTIAL_MASK = /[\p{L}\p{N}_+/@-]\[(?:link|email|redacted)\]|\[(?:link|email|redacted)\][\p{L}\p{N}_+/@-]/u;
var MARKERS = /…\/\S*|\[(?:link|email|redacted)\]|…/g;
var MD_LINK = /\[[^\]\n]{1,200}\]\([^)\s]{1,500}\)/;
var EXCERPT_MACHINE = /\S*%[0-9A-Fa-f]{2}\S*|\S+:\S+:\S+/g;
var TRAIL = /[.,;:!?)\]]+$/;
function scrubLine(line) {
  const keepTrail = (to) => (m) => {
    const t = TRAIL.exec(m)?.[0] ?? "";
    return to(t ? m.slice(0, -t.length) : m) + t;
  };
  return line.replace(EXCERPT_SECRET, "[redacted]").replace(EXCERPT_URL, keepTrail(() => "[link]")).replace(EXCERPT_EMAIL, "[email]").replace(EXCERPT_HOST, keepTrail(() => "[link]")).replace(EXCERPT_PATH, keepTrail((m) => {
    const name = m.split(/[\\/]+/).filter(Boolean).at(-1) ?? "";
    return name ? `\u2026/${name.length > 40 ? name.slice(0, 39) + "\u2026" : name}` : "\u2026";
  })).replace(EXCERPT_LONG, (m) => /\d/.test(m) || !/[a-z]/.test(m) || m.length >= 40 ? "\u2026" : m).replace(/\s+/g, " ").trim();
}
function prose(scrubbed) {
  const rest = scrubbed.replace(MARKERS, " ").replace(/^(?:[-*+>]\s+)+(?:\[[ xX]\]\s+)?/, "");
  if (!new RegExp("\\p{L}{2,}", "u").test(rest)) return false;
  const visible = rest.replace(/\s+/g, "");
  let letters = 0, code = 0;
  for (const ch of visible) {
    if (new RegExp("\\p{L}", "u").test(ch)) letters++;
    else if ("{}()[];=<>|&$#\\`*^~".includes(ch)) code++;
  }
  if (letters < visible.length * 0.5 || code > visible.length * 0.12) return false;
  return !/^(?:import|export|const|let|var|function|def|class|return|if\s*\(|for\s*\(|while\s*\(|#include|package|using|SELECT|INSERT|UPDATE)\b.*[;{}()=:]/.test(rest.trim()) && !/[;{]\s*$/.test(rest.trim());
}
function excerptOf(text) {
  if (hasSensitiveTopic(text)) return { quote: null, withheld: true };
  if (/"(?:[^"\\]|\\.)+"\s*@/.test(text)) return { quote: null, withheld: true };
  if (MD_LINK.test(text)) return { quote: null, withheld: false };
  const lines = text.replace(PLACEHOLDER2, "").split(LINE_BREAK);
  let fenced = false, first = null;
  for (const raw of lines) {
    if (FENCE_LINE.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || !raw.trim() || STACK_LINE.test(raw)) continue;
    const capped = (raw.length > 4e3 ? raw.slice(0, 4e3) : raw).replace(EXCERPT_SECRET, "[redacted]");
    const machine = (capped.match(EXCERPT_MACHINE) ?? []).join("").length;
    if (machine > capped.trim().length * 0.25) continue;
    const line = scrubLine(capped.replace(EXCERPT_MACHINE, "\u2026"));
    if (SECRETISH.test(line) || PARTIAL_MASK.test(line) || highEntropyRule.scan(line).length) return { quote: null, withheld: true };
    if (!prose(line)) continue;
    first ??= line;
  }
  if (first === null) return { quote: null, withheld: false };
  const excerpt = maskLine(first);
  if (excerpt.length <= 140) return { quote: excerpt, withheld: false };
  const end = excerpt[139] === " " ? 139 : excerpt.lastIndexOf(" ", 138);
  return { quote: (end >= 40 ? excerpt.slice(0, end).replace(/[\s,;:–-]+$/, "") : excerpt.slice(0, 139)) + "\u2026", withheld: false };
}
function maskLine(text, includeAddressInsults = false) {
  return text.replace(/[A-Za-z']+/g, (w) => {
    const l = w.toLowerCase();
    return isSwearWord(l) || isSlur(l) || includeAddressInsults && ADDRESS_INSULT_SET.has(l) ? mask(w) : w;
  });
}
var TOPIC_STOP = new Set("the a an and or of to in on for is it that this i you we be are was with as at by from so if but not do can me my your our just what how all also now like then there they them these those one some any more much very really thing things something everything get got make made want need see know think going go let lets let's okay ok yes no up out into about will would should could have has had been being he she his her him its it's i'm don't can't isn't doesn't which who when where why here same other only even still well right good way time new use using done try give take put come look".split(" "));
function vocabularyWords(text) {
  return words3(cleanForTone(text).toLowerCase()).filter((w) => w.length >= 3 && w.length <= 24);
}
function topicWords(text) {
  const out = /* @__PURE__ */ new Set();
  for (const w of words3(cleanForTone(text).toLowerCase())) if (w.length >= 3 && w.length <= 24 && !TOPIC_STOP.has(w) && !isSwearWord(w)) out.add(w);
  return out;
}

// packages/core/src/analytics/story-extract.ts
var AGENT_TOOLS = /* @__PURE__ */ new Set(["Task", "Agent", "spawn_agent", "spawn_agents", "TaskCreate"]);
var isAgentTool = (name) => AGENT_TOOLS.has(name) || name.startsWith("spawn");
function promptLex(text, models) {
  const lex = {};
  const hits = profanityHits(text);
  if (hits?.hits.length) lex.pt = hits.hits;
  if (hits?.ambiguous) lex.pa = 1;
  const nl = normalizedLine(text);
  if (nl !== null) lex.nl = nl;
  const fc = focusLabels(text);
  if (fc.length) lex.fc = fc;
  const nm = namedModels(text, models);
  if (nm.length) lex.nm = nm;
  const ll = languageLines(text);
  if (ll.length) lex.ll = ll;
  return Object.keys(lex).length ? lex : void 0;
}
var QUOTE_TOP = 8;
var QUOTE_SUBAGENT_TOP = 5;
var QUOTE_LAST_PER_PROJECT = 3;
var EXCERPT_EDGE = 4;
function deriveStory(prompts, events, interrupts, options) {
  for (const p of prompts.slice(options.from ?? 0)) {
    if (p.kind === "human" && p.at === null) p.f = featurize({ text: p.text, typed: options.typed });
  }
  const human = prompts.filter((p) => p.kind === "human" && p.at !== null).sort((a, b) => a.at - b.at);
  if (!human.length) return { vocab: null, topics: null };
  const fresh = new Set(prompts.slice(options.from ?? 0));
  const models = /* @__PURE__ */ new Set();
  for (const p of prompts) {
    if (p.before) models.add(p.before);
    if (p.after) models.add(p.after);
  }
  for (const p of human) {
    if (!fresh.has(p)) continue;
    p.f = featurize({ text: p.text, typed: options.typed });
    const lex = promptLex(p.text, models);
    if (lex) p.lex = lex;
    if (options.counters) {
      const w = vocabularyWords(p.text), tw = [...topicWords(p.text)];
      if (w.length) p.w = w;
      if (tw.length) p.tw = tw;
    }
  }
  turnStats(human, events, interrupts);
  const weight = /* @__PURE__ */ new Map();
  const quoteSlots = /* @__PURE__ */ new Set([human[0]]);
  const byProject = /* @__PURE__ */ new Map();
  for (const p of human) {
    const k = p.project ?? "";
    const list = byProject.get(k) ?? [];
    list.push(p);
    byProject.set(k, list);
  }
  for (const list of byProject.values()) for (const p of list.slice(-QUOTE_LAST_PER_PROJECT)) quoteSlots.add(p);
  const excerptSlots = /* @__PURE__ */ new Set([...quoteSlots, ...human.slice(0, EXCERPT_EDGE), ...human.slice(-EXCERPT_EDGE)]);
  for (const p of human) if (!excerptSlots.has(p)) delete p.excerpt;
  for (const p of excerptSlots) {
    if (!p.text || p.exw) continue;
    const { quote, withheld } = excerptOf(p.text);
    if (quote) p.excerpt = quote;
    if (withheld) p.exw = 1;
  }
  const slots = new Set(quoteSlots);
  turnWeights(human, events, weight);
  for (const p of [...human].sort((a, b) => (weight.get(b) ?? 0) - (weight.get(a) ?? 0)).slice(0, QUOTE_TOP)) slots.add(p);
  for (const p of human.filter((p2) => (p2.t?.sa ?? 0) > 0).sort((a, b) => b.t.sa - a.t.sa).slice(0, QUOTE_SUBAGENT_TOP)) slots.add(p);
  for (const p of slots) {
    if (!p.text || p.exw) continue;
    const q = safeQuote(p.text, 90);
    if (q) p.q = q;
  }
  return { vocab: null, topics: null };
}
function turnStats(human, events, interrupts) {
  const ev = events.filter((e) => Number.isFinite(e.at)).sort((a, b) => a.at - b.at);
  const intr = interrupts.filter(Number.isFinite).sort((a, b) => a - b);
  let j = 0, k = 0, lastAt = null;
  human.forEach((p, i) => {
    const start = p.at, next = i + 1 < human.length ? human[i + 1].at : Infinity;
    while (j < ev.length && ev[j].at < start) lastAt = ev[j++].at;
    const t = { m: 0, tl: 0, sa: 0, d: null, x: 0, g: lastAt === null ? null : round1((start - lastAt) / 1e3) };
    let end = null;
    while (j < ev.length && ev[j].at < next) {
      const e = ev[j++];
      t.m++;
      t.tl += e.tools;
      t.sa += e.subs;
      end = e.at;
      lastAt = e.at;
    }
    if (end !== null) t.d = round1((end - start) / 1e3);
    while (k < intr.length && intr[k] < start) k++;
    if (k < intr.length && intr[k] < next) t.x = 1;
    p.t = t;
  });
}
function turnWeights(human, events, out) {
  const ev = events.filter((e) => e.weight > 0).sort((a, b) => a.at - b.at);
  let j = 0;
  human.forEach((p, i) => {
    const next = i + 1 < human.length ? human[i + 1].at : Infinity;
    while (j < ev.length && ev[j].at < p.at) j++;
    let w = 0;
    while (j < ev.length && ev[j].at < next) w += ev[j++].weight;
    out.set(p, w);
  });
}
var round1 = (x) => Math.round(x * 10) / 10;
var usageWeight = (input, output, cacheRead, cacheWrite) => input + 5 * output + 1.25 * cacheWrite + 0.1 * cacheRead;

// packages/core/src/sources/grok.ts
import fs3 from "node:fs";
import path3 from "node:path";

// packages/core/src/records/scrub.ts
var REC_MASK = /\[REDACTED:([a-z-]+)\]/g;
var MOD_MASK = /‹redacted:([a-z-]+):[0-9a-f]{8}›/g;
function scrub(s) {
  if (!s) return s;
  const pre = s.includes("[REDACTED:") ? s.replace(REC_MASK, "\u2039redacted:$1:00000000\u203A") : s;
  const out = redactText(elideBinary(pre));
  return out.includes("\u2039redacted:") ? out.replace(MOD_MASK, "[REDACTED:$1]") : out;
}

// packages/core/src/sources/lines.ts
import fs2 from "node:fs";
var CHUNK = 4 * 1024 * 1024;
var MAX_LINE = 512 * 1024 * 1024;
function forEachLine(file, onLine, limit = MAX_LINE, onOversize) {
  const fd = fs2.openSync(file, "r");
  let zst = null;
  try {
    zst = isZstd(fd) ? zstdStream(fd, file, null) : null;
    let buffer = Buffer.allocUnsafe(CHUNK);
    let filled = 0, position = 0, lineNo = 0, skipping = false;
    for (; ; ) {
      if (filled === buffer.length) {
        if (buffer.length >= limit) {
          skipping = true;
          filled = 0;
          onOversize?.();
        } else {
          const bigger = Buffer.allocUnsafe(buffer.length * 2);
          buffer.copy(bigger, 0, 0, filled);
          buffer = bigger;
        }
      }
      const n = zst ? zst.read(buffer, filled, buffer.length - filled) : fs2.readSync(fd, buffer, filled, buffer.length - filled, position);
      position += n;
      const end = filled + n;
      let start = 0;
      for (; ; ) {
        const nl = buffer.indexOf(10, start);
        if (nl < 0 || nl >= end) break;
        lineNo++;
        if (skipping) skipping = false;
        else onLine(buffer.subarray(start, nl), lineNo);
        start = nl + 1;
      }
      if (n === 0) {
        if (start < end) {
          lineNo++;
          if (!skipping) onLine(buffer.subarray(start, end), lineNo);
        }
        break;
      }
      buffer.copyWithin(0, start, end);
      filled = end - start;
    }
  } finally {
    zst?.close();
    fs2.closeSync(fd);
  }
}

// packages/core/src/sources/grok.ts
var row = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : null;
var string = (v) => typeof v === "string" && v.length ? v : null;
var id = (v) => typeof v === "string" && /^[a-z0-9_-]{1,128}$/i.test(v) ? v : null;
var num2 = (v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0;
var parts = (v) => Array.isArray(v) ? v.map(row).filter((p) => p !== null) : [];
var parse2 = (v) => {
  try {
    return row(JSON.parse(v));
  } catch {
    return null;
  }
};
var MARKER_TAIL = Math.max(...EXCLUSION_MARKERS.map((marker) => marker.length)) - 1;
var asText = (v) => typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
var localPath = (v) => v && /^(?:\/|[a-z]:[\\/]|\\\\)/i.test(v) ? v : null;
var stat = (file) => {
  try {
    const s = fs3.lstatSync(file);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
};
function smallText(file) {
  const s = stat(file);
  if (!s || s.size > 1024 * 1024) return "";
  try {
    return fs3.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}
function grokBuildStat(file) {
  const update = stat(file);
  if (!update) return null;
  const dir = path3.dirname(file);
  const inputs = [update, stat(path3.join(dir, "summary.json")), stat(path3.join(path3.dirname(dir), ".cwd"))];
  return {
    size: inputs.reduce((n, s) => n + (s?.size ?? 0), 0),
    mtimeMs: Math.max(...inputs.map((s) => s ? Math.max(s.mtimeMs, s.ctimeMs) : 0))
  };
}
var asIso = (v, scale) => {
  const ms = typeof v === "number" ? v * scale : NaN;
  return Number.isFinite(ms) && ms > 0 && ms <= 864e13 ? new Date(ms).toISOString() : null;
};
function workspaceOf(dir) {
  const root = path3.dirname(dir);
  try {
    const decoded = localPath(decodeURIComponent(path3.basename(root)));
    if (decoded) return decoded;
  } catch {
  }
  return localPath(smallText(path3.join(root, ".cwd")).trim());
}
function acpText(v) {
  const c = row(v);
  if (c?.type === "text") return string(c.text) ?? "";
  if (c?.type === "image" || c?.type === "image_url") return "[image]";
  return "";
}
function buildUsage(usage, key2, at2, fallbackModel, fallbackInferred, inherited) {
  const models = Object.entries(row(usage.modelUsage) ?? {}).flatMap(([model, value]) => {
    const u = row(value);
    return u ? [[model, u]] : [];
  });
  return (models.length ? models : [[fallbackModel, usage]]).flatMap(([model, u], i) => {
    const fullInput = num2(u.inputTokens);
    const cacheRead = Math.min(fullInput, num2(u.cachedReadTokens));
    const cacheWrite = Math.min(fullInput - cacheRead, num2(u.cacheCreationTokens));
    const input = fullInput - cacheRead - cacheWrite, output = num2(u.outputTokens);
    if (fullInput + output === 0) return [];
    const ticks = num2(u.costUsdTicks);
    return [{
      key: `${key2}:${model ?? i}`,
      at: at2,
      model,
      input,
      output,
      cacheRead,
      cacheWrite,
      reasoning: Math.min(output, num2(u.reasoningTokens)),
      modelCalls: num2(u.modelCalls),
      inherited,
      inferredModel: models.length === 0 && !!model && fallbackInferred,
      ...!usage.usageIsIncomplete && !usage.costIsPartial && !u.costIsPartial && ticks ? { reportedCostUsd: ticks / 1e10 } : {}
    }];
  });
}
function readGrokBuild(file, declaredParent = null, transcript = true, maxText = 4e4) {
  const dir = path3.dirname(file);
  const summary = parse2(smallText(path3.join(dir, "summary.json")));
  const info = row(summary?.info);
  const nativeId = id(info?.id) ?? id(path3.basename(dir));
  if (!nativeId) return null;
  const kind2 = string(summary?.session_kind);
  const child = kind2?.startsWith("subagent") || !!declaredParent;
  const forksFrom = id(summary?.parent_session_id);
  const parent = (child ? declaredParent ?? forksFrom : forksFrom) ?? null;
  const forkedAt = clock(summary?.forked_at) ?? (forksFrom && !child ? clock(summary?.created_at) : null);
  const session = {
    harness: "grok",
    id: nativeId,
    project: localPath(string(info?.cwd)) ?? workspaceOf(dir),
    title: string(summary?.generated_title) ?? string(summary?.session_summary),
    start: clock(summary?.created_at),
    end: clock(summary?.updated_at),
    parent,
    parentKind: child ? "subagent" : parent ? "fork" : null,
    forksFrom,
    sources: [file],
    turns: [],
    usage: [],
    billedChildren: [],
    spawns: [],
    automated: kind2 === "headless",
    malformed: 0
  };
  const tools = /* @__PURE__ */ new Map();
  const spawned = /* @__PURE__ */ new Map();
  const finished = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  const occurrences = /* @__PURE__ */ new Map();
  let pending = null;
  let hasPromptIndex = false;
  let markerTail = "";
  let lastModel = null;
  let activity = false;
  const flush = () => {
    if (pending?.turn.text.trim()) {
      pending.turn.text = scrub(pending.turn.text);
      session.turns.push(pending.turn);
    }
    pending = null;
    markerTail = "";
  };
  forEachLine(file, (line, n) => {
    if (!line.length) return;
    const raw = parse2(line.toString("utf8"));
    if (!raw) {
      session.malformed++;
      return;
    }
    const params = raw.method === "session/update" || raw.method === "_x.ai/session/update" ? row(raw.params) : raw.method === void 0 ? raw : null;
    const u = row(params?.update);
    if (!u || params?.sessionId !== nativeId) return;
    activity = true;
    const meta = row(params._meta);
    const eventId = string(meta?.eventId);
    if (eventId && seen.has(eventId)) return;
    if (eventId) seen.add(eventId);
    const agentAt = asIso(meta?.agentTimestampMs, 1);
    const at2 = agentAt ?? asIso(raw.timestamp, 1e3);
    if (at2 && (!session.start || !forkedAt && at2 < session.start)) session.start = at2;
    if (at2 && (!session.end || at2 > session.end)) session.end = at2;
    const inherited = !!forksFrom && (eventId && /-\d+$/.test(eventId) && !eventId.startsWith(nativeId + "-") || at2 && forkedAt && at2 < forkedAt);
    const ref = `${file}:${n}`;
    const type = u.sessionUpdate;
    if (type === "user_message_chunk" || transcript && type === "agent_message_chunk") {
      const role = type === "user_message_chunk" ? "USER" : "ASSISTANT";
      const index = row(u._meta)?.promptIndex;
      if (role === "USER" && typeof index === "number") hasPromptIndex = true;
      const effectiveRole = role === "USER" && (child || hasPromptIndex && typeof index !== "number") ? "SYSTEM" : role;
      if (pending && (pending.turn.role !== effectiveRole || pending.index !== index)) flush();
      const text = acpText(u.content);
      if (role === "USER" && !session.excluded) {
        const body = markerTail + text;
        session.excluded = hasExclusionMarker(body);
        markerTail = body.slice(-MARKER_TAIL);
      }
      if (!pending) {
        const fingerprint2 = digest(JSON.stringify([type, index ?? null, text, at2]));
        const count3 = (occurrences.get(fingerprint2) ?? 0) + 1;
        occurrences.set(fingerprint2, count3);
        pending = { index, turn: { role: effectiveRole, ts: at2, text: "", ref, key: eventId ?? `${fingerprint2}:${count3}`, inherited: !!inherited } };
      }
      if (pending.turn.text.length < maxText) pending.turn.text += text.slice(0, maxText - pending.turn.text.length);
      return;
    }
    flush();
    if (type === "tool_call") {
      const toolId = string(u.toolCallId);
      if (!toolId || tools.has(toolId)) return;
      const turn = {
        role: "TOOL",
        ts: at2,
        text: transcript ? scrub(asText(u.rawInput)) : "",
        tool: scrub(string(u.title) ?? string(u.kind) ?? "tool"),
        ref,
        inherited: !!inherited,
        key: eventId ?? toolId
      };
      tools.set(toolId, turn);
      session.turns.push(turn);
    } else if (type === "tool_call_update" && transcript) {
      const turn = tools.get(string(u.toolCallId) ?? "");
      if (turn) {
        const output = asText(u.rawOutput) || parts(u.content).map((c) => acpText(c.content)).join("\n");
        if (output) {
          turn.output = scrub(output);
          turn.outRef = ref;
        }
      }
    } else if (type === "subagent_spawned" && !inherited) {
      const childId = id(u.child_session_id), prompt = string(u.parent_prompt_id);
      if (childId) {
        session.spawns.push(at2 ?? "");
        if (at2 && prompt) spawned.set(childId, { at: at2, prompt });
      }
    } else if (type === "subagent_finished" && !inherited && at2) {
      const childId = id(u.child_session_id);
      if (childId) finished.set(childId, at2);
    } else if (type === "response_started") {
      lastModel = string(u.model) ?? lastModel;
    } else if (type === "turn_completed") {
      const prompt = string(u.prompt_id);
      const usage = row(u.usage);
      if (usage) {
        const entries = buildUsage(usage, eventId ?? (prompt && at2 ? `${prompt}@${at2}` : prompt) ?? String(n), at2, lastModel ?? string(summary?.current_model_id), !lastModel, !!inherited);
        session.usage.push(...entries);
        if (!usage.usageIsIncomplete && at2 && prompt && !inherited && entries.length > 0) {
          for (const [childId, spawn] of spawned) {
            const through = finished.get(childId);
            if (spawn.prompt === prompt && through && through <= at2) {
              session.billedChildren.push({ id: childId, from: spawn.at, through, billedAt: at2 });
              spawned.delete(childId);
              finished.delete(childId);
            }
          }
        }
      }
      lastModel = null;
    }
  }, 16 * 1024 * 1024, () => {
    session.malformed++;
  });
  flush();
  if (!activity) return null;
  if (!session.title) session.title = session.turns.find((t) => t.role === "USER")?.text.slice(0, 200) ?? null;
  return session;
}

// packages/core/src/analytics/copy-prune.ts
import { createHash as createHash5 } from "node:crypto";
var HEAD = 4096;
var TAIL = 4096;
var SNIFF = 64 * 1024;
var CLASSIFY_MAX_BYTES = 512 * 1024 * 1024;
var sha1 = (b) => createHash5("sha1").update(b).digest("base64");
var StreamHashes = class {
  head = Buffer.allocUnsafe(HEAD);
  headLength = 0;
  /** The last TAIL bytes seen. */
  window = Buffer.allocUnsafe(TAIL);
  windowLength = 0;
  produced = 0;
  offsets;
  next = 0;
  at = [];
  constructor(offsets) {
    this.offsets = [...offsets].sort((a, b) => a - b);
  }
  push(chunk) {
    if (!chunk.length) return;
    if (this.headLength < HEAD) this.headLength += chunk.copy(this.head, this.headLength, 0, HEAD - this.headLength);
    const from = this.produced, to = from + chunk.length;
    while (this.next < this.offsets.length && this.offsets[this.next] <= to) {
      const end = this.offsets[this.next++];
      if (end <= from) continue;
      const stop = end - from;
      const prior = TAIL - stop;
      const digest2 = createHash5("sha1");
      if (prior > 0) digest2.update(this.window.subarray(Math.max(0, this.windowLength - prior), this.windowLength));
      digest2.update(chunk.subarray(Math.max(0, -prior), stop));
      this.at.push([end, digest2.digest("base64")]);
    }
    if (this.next < this.offsets.length) {
      const retained = Math.min(this.windowLength, Math.max(0, TAIL - chunk.length));
      if (retained) this.window.copyWithin(0, this.windowLength - retained, this.windowLength);
      this.windowLength = retained + chunk.copy(this.window, retained, Math.max(0, chunk.length - TAIL));
    }
    this.produced = to;
  }
  result() {
    return { head: sha1(this.head.subarray(0, this.headLength)), at: this.at };
  }
};

// packages/core/src/analytics/extract.ts
var FACTS_VERSION = 17;
var MAX_PROMPT_CHARS = 4e3;
var isRec = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var str2 = (v) => typeof v === "string" && v.length > 0 ? v : null;
var int = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
var MAX_DATE_MS = 864e13;
function time(v) {
  let t;
  if (typeof v === "string") t = Date.parse(v);
  else if (typeof v === "number" && Number.isFinite(v)) t = v < 1e11 ? v * 1e3 : v;
  else return null;
  return Number.isFinite(t) && Math.abs(t) <= MAX_DATE_MS && t > 0 ? t : null;
}
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts2 = [];
  for (const block of content) if (isRec(block) && typeof block.text === "string") parts2.push(block.text);
  return parts2.join("\n");
}
var INJECTED_HEADERS = [
  [/^<task-notification>/, "task_notification"],
  [/^Delegated task node:delegated-task:[^\s]+ \([^\r\n]*\) \[[a-z_ -]+\]:/i, "delegated_task"],
  [/^\[T3 Code: the agent in T3 thread "[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}" sent this message, not the user\.\]/i, "cross_session_message"],
  [/^\[SYSTEM NOTIFICATION(?: - NOT USER INPUT)?\]/, "system_notification"],
  [/^Caveat: The messages below were generated by the user while running local commands(?=[.\r\n]|$)/, "local_command_output"],
  [/^<system-reminder>/, "system_reminder"],
  [/^<local-command-(?:stdout|stderr|caveat)>/, "local_command_output"],
  [/^(?:\[Request interrupted by user(?: for tool use)?\]|<turn_aborted>)/, "interrupt_marker"],
  [/^<environment_context>/, "environment_context"],
  [/^(?:# AGENTS\.md instructions\s+<INSTRUCTIONS>|<user_instructions>)/, "agents_md"],
  [/^(?:<external_codex_apps(?:\s+[\w-]+="[^"]*")*\s*>|<recommended_plugins>)/, "app_state"],
  [/^<heartbeat>/, "automation"],
  [/^The following is the Codex agent history(?=[:\r\n]|$)/, "guardian_review"],
  [/^You have new hive inbox message(?:s)?(?=[:\r\n]|$)/, "automation"],
  [/^Another Claude session sent a message(?=[:\r\n]|$)/, "cross_session_message"],
  [/^This session is being continued from a previous conversation that ran out of context(?=[.\r\n]|$)/, "compaction_summary"],
  [/^Your claude\.ai usage limit has reset(?=[.!\r\n]|$)/, "auto_continuation"],
  [/^Base directory for this skill: (?:\/|~\/|[A-Za-z]:\\)[^\r\n]+/, "skill_expansion"]
];
var SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
function classifyText(raw) {
  const trimmed = raw.trim();
  const text = trimmed.includes("<system-reminder>") ? trimmed.replace(SYSTEM_REMINDER, "").trim() || trimmed : trimmed;
  if (!text) return { kind: "excluded", reason: "empty", text };
  for (const [header, reason] of INJECTED_HEADERS) if (header.test(text)) return { kind: "excluded", reason, text };
  if (text.startsWith("<command-name>") || text.startsWith("<command-message>")) return { kind: "command", reason: "slash_command", text };
  if (text.startsWith("<send_user_message_question_reply>")) return { kind: "answer", reason: "question_answer", text };
  return { kind: "human", reason: null, text };
}
var CODEX_STRIP = [/<in-app-browser-context[\s\S]*?<\/in-app-browser-context>/g, /<image name=[^>]*>\s*<\/image>/g, /<\/?image[^>]*>/g];
function cleanCodexText(raw) {
  const browserContext = /^\s*<in-app-browser-context(?:\s[^>]*)?>[\s\S]*?<\/in-app-browser-context>/.test(raw);
  let text = raw;
  if (text.includes("<")) for (const rx of CODEX_STRIP) text = text.replace(rx, "");
  text = text.trim();
  if (/^# Files mentioned by the user:[ \t]*\r?\n/.test(text)) {
    const request = /^## My request:[ \t]*/m.exec(text);
    return request ? text.slice(request.index + request[0].length).trim() : "";
  }
  return browserContext ? text.replace(/^## My request:[ \t]*/, "").trim() : text;
}
function makeBuilder(file, harness, size, mtimeMs) {
  return {
    facts: {
      v: FACTS_VERSION,
      harness,
      file,
      size,
      mtimeMs,
      sessionId: path4.basename(file.replace(/\.zst$/, ""), ".jsonl"),
      parentId: null,
      child: false,
      project: null,
      title: null,
      automated: false,
      excluded: false,
      startedAt: null,
      firstAt: null,
      lastAt: null,
      usage: [],
      prompts: [],
      malformed: 0
    },
    currentModel: null,
    currentProvider: null,
    pending: [],
    seenPrompts: /* @__PURE__ */ new Set(),
    events: [],
    interrupts: []
  };
}
function touch(b, at2) {
  if (at2 === null) return;
  if (b.facts.firstAt === null || at2 < b.facts.firstAt) b.facts.firstAt = at2;
  if (b.facts.lastAt === null || at2 > b.facts.lastAt) b.facts.lastAt = at2;
}
function answered(b, model, provider) {
  if (!model) return;
  for (const p of b.pending) {
    p.after = model;
    p.afterProvider = provider;
  }
  b.pending.length = 0;
  b.currentModel = model;
  b.currentProvider = provider;
}
function addUsage(b, u) {
  b.facts.usage.push(u);
  touch(b, u.at);
  answered(b, u.model, u.provider);
}
function addPrompt(b, key2, at2, project, kind2, reason, text, inherited = false) {
  if (b.seenPrompts.has(key2)) return;
  b.seenPrompts.add(key2);
  if (kind2 === "human" && hasExclusionMarker(text)) b.facts.excluded = true;
  if (reason === "interrupt_marker" && at2 !== null) b.interrupts.push(at2);
  const prompt = {
    key: key2,
    at: at2,
    project,
    kind: kind2,
    reason,
    text: kind2 === "human" ? clean(text.length > MAX_PROMPT_CHARS ? text.slice(0, MAX_PROMPT_CHARS) : text) : "",
    ...kind2 === "human" && hasSensitiveTopic(text) ? { exw: 1 } : {},
    ...inherited ? { inherited } : {},
    before: b.currentModel,
    beforeProvider: b.currentProvider,
    after: null,
    afterProvider: null
  };
  b.facts.prompts.push(prompt);
  if (kind2 === "human") b.pending.push(prompt);
  touch(b, at2);
}
var SUBAGENT_DIR = `${path4.sep}subagents${path4.sep}`;
var IMAGE_SOURCE = '"type":"base64","data":"';
var IMAGE_RESULT = '"file":{"base64":"';
var NON_BASE64 = /[^a-zA-Z0-9+/=]/;
var LARGE_IMAGE = 16 * 1024;
function imageEnd(line, start) {
  const end = line.indexOf(34, start);
  return end - start >= LARGE_IMAGE && !NON_BASE64.test(line.toString("latin1", start, end)) ? end : -1;
}
function withoutClaudeImageData(line) {
  if (line.length < LARGE_IMAGE) return null;
  const key2 = line.toString("latin1", 0, 1024).indexOf(IMAGE_SOURCE);
  if (key2 < 0) return null;
  const start = key2 + IMAGE_SOURCE.length, end = imageEnd(line, start);
  if (end < 0) return null;
  const prefix = line.toString("utf8", 0, start);
  const copy = line.toString("latin1", end, Math.min(line.length, end + 2048)).indexOf(IMAGE_RESULT);
  if (copy >= 0) {
    const copyStart = end + copy + IMAGE_RESULT.length, copyEnd = imageEnd(line, copyStart);
    if (copyEnd >= 0) return prefix + line.toString("utf8", end, copyStart) + line.toString("utf8", copyEnd);
  }
  return prefix + line.toString("utf8", end);
}
function claudeLine(b, line, subagentPath, sessions, archive = false) {
  let subagent = subagentPath || !!b.sidechainFile;
  const record = withoutClaudeImageData(line) ?? line;
  const assistant = record.includes('"type":"assistant"') || record.includes('"type": "assistant"');
  if (assistant ? !record.includes('"usage"') && !record.includes('"tool_use"') : subagent || !record.includes('"type":"user"')) {
    if (line.length > 4096 || !record.includes('-title"') && !record.includes('"type":"summary"')) return;
  }
  let r;
  try {
    r = JSON.parse(typeof record === "string" ? record : record.toString("utf8"));
  } catch {
    b.facts.malformed++;
    return;
  }
  if (!isRec(r)) {
    b.facts.malformed++;
    return;
  }
  const f = b.facts;
  if (r.type === "summary" || r.type === "custom-title" || r.type === "ai-title") {
    const title = str2(r.customTitle) ?? str2(r.aiTitle) ?? str2(r.title) ?? str2(r.summary);
    if (title && (r.type !== "summary" || !f.title)) f.title = title;
    return;
  }
  if (typeof r.cwd === "string" && !f.project) f.project = r.cwd;
  const sid = str2(r.sessionId);
  if (archive && !subagent && sid && r.isSidechain === true && typeof r.agentId === "string" && !sessions.size && !f.prompts.length) {
    b.sidechainFile = subagent = true;
    f.parentId = sid;
    f.child = true;
    f.sessionId = `${sid}:agent-${r.agentId}`;
  }
  if (sid) {
    if (subagent) {
      if (!b.sidechainFile) {
        f.parentId = sid;
        f.child = true;
        f.sessionId = `${sid}:${path4.basename(f.file, ".jsonl")}`;
      }
    } else if (!sessions.size) f.sessionId = sid;
  }
  const m = isRec(r.message) ? r.message : {};
  const at2 = time(r.timestamp);
  if (r.type === "assistant") {
    const model = str2(m.model);
    if (model === "<synthetic>") return;
    if (Array.isArray(m.content)) for (const [i, block] of m.content.entries()) {
      if (isRec(block) && block.type === "tool_use") recordTool(f, at2, str2(block.id) ?? (m.id ? m.id + ":" + i : null), block.name);
    }
    const u = m.usage;
    if (!isRec(u)) return;
    const cc = isRec(u.cache_creation) ? u.cache_creation : null;
    const write = cc ? int(cc.ephemeral_5m_input_tokens) + int(cc.ephemeral_1h_input_tokens) : int(u.cache_creation_input_tokens);
    const id2 = str2(m.id), request = str2(r.requestId), session = sid ?? f.file;
    const fact = {
      key: id2 ? request ? `c:${id2}:${request}` : `c:${id2}::${session}:${String(r.timestamp)}` : null,
      at: at2,
      model,
      provider: null,
      input: int(u.input_tokens),
      output: int(u.output_tokens),
      cacheRead: int(u.cache_read_input_tokens),
      cacheWrite: write,
      cacheWrite1h: cc ? int(cc.ephemeral_1h_input_tokens) : 0,
      reasoning: 0
    };
    if (r.isSidechain === true) fact.sidechain = true;
    if (!request) fact.requestless = true;
    if (id2) fact.replayKey = `${id2}:${session}`;
    if (u.speed === "fast") fact.tier = "fast";
    addUsage(b, fact);
    if (at2 !== null) {
      let tools = 0, subs = 0;
      if (Array.isArray(m.content)) {
        for (const block of m.content) if (isRec(block) && block.type === "tool_use") {
          tools++;
          if (typeof block.name === "string" && isAgentTool(block.name)) subs++;
        }
      }
      b.events.push({ at: at2, tools, subs, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite) });
    }
    return;
  }
  if (r.type !== "user" || r.isSidechain === true || subagent) return;
  const content = m.content;
  if (Array.isArray(content) && content.some((block) => isRec(block) && block.type === "tool_result")) return;
  if (sid) sessions.add(sid);
  const origin = isRec(r.origin) ? str2(r.origin.kind) : null;
  const flagged = r.isMeta === true ? "is_meta" : r.isCompactSummary === true ? "compaction_summary" : origin && origin !== "human" ? `origin_${origin}` : r.entrypoint === "sdk-cli" ? "headless_claude_p" : r.promptSource === "system" ? "prompt_source_system" : null;
  let { kind: kind2, reason, text } = classifyText(textOf(content));
  if (flagged) {
    kind2 = "excluded";
    reason = flagged;
  } else if (reason === "empty" && origin === "human" && Array.isArray(content) && content.some((block) => isRec(block) && block.type === "image")) {
    kind2 = "human";
    reason = null;
    text = "[image]";
  }
  addPrompt(b, str2(r.uuid) ?? `${f.sessionId}:${String(r.timestamp)}`, at2, str2(r.cwd) ?? f.project, kind2, reason, text);
}
var newCodexState = () => ({
  lineNo: 0,
  previousTotal: null,
  tier: void 0,
  imported: false,
  inTurn: false,
  anyTurn: false,
  records: /* @__PURE__ */ new Map(),
  compacted: /* @__PURE__ */ new Set(),
  deltas: /* @__PURE__ */ new Set(),
  itemPrompts: [],
  responsePrompts: [],
  mode: null,
  converted: 0,
  seen: /* @__PURE__ */ new Set(),
  compactionDone: /* @__PURE__ */ new Set()
});
var ResumeMismatch = class extends Error {
  constructor() {
    super("resume_mismatch");
  }
};
var U_KEYS = ["input_tokens", "cached_input_tokens", "output_tokens", "reasoning_output_tokens", "total_tokens"];
var tuple = (u) => isRec(u) ? U_KEYS.map((k) => int(u[k])) : null;
var CODEX_NON_MODELS = /* @__PURE__ */ new Set(["codex-auto-review"]);
var codexModel = (model) => model && !CODEX_NON_MODELS.has(model) ? model : null;
function codexFact(model, tier, at2, d, key2) {
  const input = d[0], output = d[2], reasoning = d[3], cached2 = Math.min(d[1], input);
  const fact = { key: key2, at: at2, model: codexModel(model), provider: "openai", input: input - cached2, output, cacheRead: cached2, cacheWrite: 0, cacheWrite1h: 0, reasoning };
  if (model && !fact.model) fact.identity = model;
  if (tier) fact.tier = tier;
  return fact;
}
function codexWanted(head, lineNo) {
  return TOOL_CALL.test(head) || lineNo === 0 && head.includes("session_meta") || head.includes('"token_count"') || head.includes('"turn_context"') || head.includes("thread_settings_applied") || head.includes('"task_started"') || head.includes('"token_usage_record"') || head.includes('"type":"compacted"') || head.includes('"UserMessage"') && head.includes("item_completed") || head.includes('"role":"user"') && head.includes('"response_item"') || head.includes('"event_msg"') && head.includes('"type":"user_message"');
}
var CODEX_INTERESTING_HEAD = /"token_count"|"turn_context"|thread_settings_applied|"task_started"|"token_usage_record"|"type":"compacted"|"UserMessage"|"role":"user"|"event_msg"/;
function codexLine(b, bytes, start, end, s) {
  const n = s.lineNo++;
  const head = bytes.toString("latin1", start, Math.min(start + 260, end));
  const call = TOOL_CALL.test(head) && head.includes('"response_item"');
  if (n !== 0 && !call && !CODEX_INTERESTING_HEAD.test(head)) return;
  const line = bytes.subarray(start, end);
  const f = b.facts;
  const parse3 = () => {
    try {
      const v = JSON.parse(line.toString("utf8"));
      if (isRec(v)) return v;
    } catch {
    }
    f.malformed++;
    return null;
  };
  if (n === 0 && head.includes("session_meta")) {
    const r = parse3();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    f.sessionId = str2(p.id) ?? str2(p.session_id) ?? f.sessionId;
    f.project = str2(p.cwd);
    f.startedAt = str2(p.timestamp) ?? str2(r.timestamp);
    const source = p.source;
    if (isRec(source) && "subagent" in source) {
      f.child = true;
      const sub = isRec(source.subagent) ? source.subagent : {};
      const spawn = isRec(sub.thread_spawn) ? sub.thread_spawn : {};
      f.parentId = str2(spawn.parent_thread_id) ?? str2(p.parent_thread_id) ?? str2(p.forked_from_id);
    }
    if (str2(p.forked_from_id)) f.forkedFrom = str2(p.forked_from_id);
    if (source === "exec" || p.originator === "codex_exec" || p.originator === "codex_sdk_ts") f.automated = true;
    touch(b, time(r.timestamp));
    return;
  }
  if (call) {
    if (s.imported) return;
    const r = parse3();
    if (r?.type !== "response_item" || !isRec(r.payload)) return;
    const p = r.payload;
    if (p.type !== "function_call" && p.type !== "custom_tool_call" && p.type !== "web_search_call") return;
    const at2 = time(r.timestamp), name = p.type === "web_search_call" ? "web_search" : str2(p.name) ?? "";
    const ns = str2(p.namespace);
    const label = ns?.startsWith("mcp__") ? ns + "." + name : name;
    recordTool(f, at2, str2(p.call_id) ?? str2(p.id), label);
    if (at2 !== null) b.events.push({ at: at2, tools: 1, subs: isAgentTool(name) ? 1 : 0, weight: 0 });
    return;
  }
  if (head.includes('"token_count"')) {
    const r = parse3();
    const p = r && isRec(r.payload) ? r.payload : null;
    const info = p && isRec(p.info) ? p.info : null;
    if (!r || !info) return;
    const total = tuple(info.total_token_usage), last = tuple(info.last_token_usage);
    const totalSig = total ? total.join(",") : null;
    const advanced = totalSig === null || totalSig !== s.previousTotal;
    let d = null;
    if (last && advanced) d = last;
    else if (total) {
      const prev = s.previousTotal ? s.previousTotal.split(",").map(Number) : [0, 0, 0, 0, 0];
      d = total.map((v, i) => Math.max(0, v - prev[i]));
    }
    if (totalSig) s.previousTotal = totalSig;
    if (!d || !(d[0] || d[1] || d[2] || d[3])) return;
    s.deltas.add(d.join(","));
    const key2 = totalSig ? `x:${totalSig}|${last ? last.join(",") : ""}` : `y:${String(r.timestamp ?? "")}|${d.join(",")}`;
    const fact = codexFact(b.currentModel, s.tier, time(r.timestamp), d, key2);
    addUsage(b, fact);
    if (fact.at !== null) b.events.push({ at: fact.at, tools: 0, subs: 0, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite) });
    return;
  }
  if (head.includes('"turn_context"')) {
    const p = parse3()?.payload;
    if (isRec(p)) {
      b.currentModel = str2(p.model) ?? b.currentModel;
      if (typeof p.cwd === "string") f.project = p.cwd;
    }
    return;
  }
  if (head.includes("thread_settings_applied")) {
    const p = parse3()?.payload;
    const settings = isRec(p) && isRec(p.thread_settings) ? p.thread_settings : null;
    if (settings && "service_tier" in settings) {
      const v = settings.service_tier;
      s.tier = v === "priority" || v === "fast" ? "fast" : v === "default" || v === "standard" ? "standard" : void 0;
    }
    return;
  }
  if (head.includes('"task_started"')) {
    const p = parse3()?.payload;
    s.imported = isRec(p) && String(p.turn_id ?? "").startsWith("external-import");
    if (!s.imported) {
      s.inTurn = true;
      s.anyTurn = true;
    }
    return;
  }
  if (head.includes('"UserMessage"') && head.includes("item_completed")) {
    const r = parse3();
    const p = r && isRec(r.payload) ? r.payload : null;
    if (!r || !p) return;
    const item = isRec(p.item) ? p.item : {};
    s.itemPrompts.push({
      key: str2(item.id),
      at: time(r.timestamp),
      text: textOf(item.content),
      imported: s.imported || String(p.turn_id ?? "").startsWith("external-import"),
      project: f.project,
      inTurn: s.inTurn
    });
    return;
  }
  if (head.includes('"role":"user"') && head.includes('"response_item"')) {
    const r = parse3();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    s.responsePrompts.push({ key: null, at: time(r.timestamp), text: textOf(p.content), imported: s.imported, project: f.project, inTurn: s.inTurn });
    return;
  }
  if (head.includes('"event_msg"') && line.subarray(0, 400).includes('"type":"user_message"')) {
    const r = parse3();
    if (!r) return;
    const p = isRec(r.payload) ? r.payload : {};
    s.itemPrompts.push({ key: null, at: time(r.timestamp), text: typeof p.message === "string" ? p.message : "", imported: s.imported, project: f.project, inTurn: s.inTurn });
    return;
  }
  if (codexAbort(b, head)) return;
  if (head.includes('"token_usage_record"')) {
    const r = parse3();
    const p = r && isRec(r.payload) ? r.payload : null;
    const id2 = p ? str2(p.response_id) : null;
    if (r && p && id2 && isRec(p.usage) && !s.records.has(id2)) s.records.set(id2, { at: time(r.timestamp), usage: p.usage, model: b.currentModel, tier: s.tier });
    return;
  }
  if (head.includes('"type":"compacted"')) {
    const at2 = line.lastIndexOf('"compaction_response_id":"');
    if (at2 >= 0) {
      const start2 = at2 + 26, end2 = line.indexOf(34, start2);
      if (end2 > start2) s.compacted.add(line.toString("latin1", start2, end2));
    }
  }
}
var TOOL_CALL = /"type"\s*:\s*"(?:function_call|custom_tool_call|web_search_call)"/;
var STAMP = /"timestamp":"([^"]{10,40})"/;
function codexAbort(b, head) {
  if (head.includes('"turn_aborted"') && head.includes('"event_msg"')) {
    const at2 = time(STAMP.exec(head)?.[1]);
    if (at2 !== null) b.interrupts.push(at2);
    return true;
  }
  return false;
}
function finishCodex(b, s) {
  const f = b.facts;
  for (const id2 of s.compacted) {
    const record = s.records.get(id2);
    const d = record ? tuple(record.usage) : null;
    if (!record || !d || !(d[0] || d[1] || d[2] || d[3])) continue;
    const overlaps = s.deltas.has(d.join(","));
    if (s.compactionDone.has(id2)) {
      if (overlaps) throw new ResumeMismatch();
      continue;
    }
    if (overlaps) continue;
    s.compactionDone.add(id2);
    const fact = codexFact(record.model, record.tier, record.at, d, `codex-compaction:${id2}`);
    fact.compaction = true;
    f.usage.push(fact);
    touch(b, record.at);
  }
  if (s.mode === "responses" && s.itemPrompts.length) throw new ResumeMismatch();
  const mode = s.mode ?? (s.itemPrompts.length ? "items" : s.responsePrompts.length ? "responses" : null);
  const list = mode === "items" ? s.itemPrompts : mode === "responses" ? s.responsePrompts : [];
  s.mode = mode;
  const reason = f.child ? "subagent_parent_written" : f.automated ? "programmatic_exec_session" : null;
  const seen = s.seen, base = s.converted;
  s.converted += list.length;
  list.forEach((p, n) => {
    const i = base + n;
    if (p.key) {
      if (seen.has(p.key)) return;
      seen.add(p.key);
    }
    const key2 = `codex:${p.key ?? `${i}@${p.at ?? ""}`}`;
    if (reason) return addPrompt(b, key2, p.at, p.project, "excluded", reason, "");
    if (p.imported) return addPrompt(b, key2, p.at, p.project, "excluded", "imported_from_claude_transcript", "");
    const raw = classifyText(p.text);
    const c = raw.kind === "human" ? classifyText(cleanCodexText(raw.text)) : raw;
    addPrompt(b, key2, p.at, p.project, c.kind, c.reason, c.text);
    if (!p.inTurn) f.prompts[f.prompts.length - 1].imp = 1;
  });
  if (!s.anyTurn) {
    const firstUsage = f.usage.reduce((m, u) => u.at !== null && u.at < m ? u.at : m, Infinity);
    const before = f.prompts.filter((p) => (p.at ?? Infinity) < firstUsage).sort((x, y) => x.at - y.at);
    for (const p of f.prompts) delete p.imp;
    for (const p of before.slice(0, -1)) p.imp = 1;
  }
  const answers = f.usage.filter((u) => u.at !== null).sort((x, y) => x.at - y.at);
  let j = 0, previous = null;
  for (const p of [...f.prompts].sort((x, y) => (x.at ?? 0) - (y.at ?? 0))) {
    while (j < answers.length && answers[j].at <= (p.at ?? 0)) previous = answers[j++].model;
    p.before = previous;
    p.beforeProvider = previous ? "openai" : null;
    p.after = answers[j]?.model ?? null;
    p.afterProvider = p.after ? "openai" : null;
  }
}
function piLine(b, line) {
  let r;
  try {
    r = JSON.parse(line.toString("utf8"));
  } catch {
    b.facts.malformed++;
    return;
  }
  if (!isRec(r)) {
    b.facts.malformed++;
    return;
  }
  const f = b.facts, at2 = time(r.timestamp);
  if (r.type === "session") {
    f.sessionId = str2(r.id) ?? f.sessionId;
    f.project = str2(r.cwd);
    const parent = str2(r.parentSession);
    if (parent) {
      const base = path4.basename(parent.replace(/\\/g, "/")).replace(/\.jsonl$/, "");
      f.forkedFrom = base.includes("_") ? base.slice(base.lastIndexOf("_") + 1) : base;
    }
    touch(b, at2);
    return;
  }
  if (r.type === "model_change") {
    b.currentModel = str2(r.modelId) ?? b.currentModel;
    b.currentProvider = str2(r.provider) ?? b.currentProvider;
    return;
  }
  if (r.type !== "message" || !isRec(r.message)) return;
  const m = r.message;
  if (m.role === "assistant" && Array.isArray(m.content)) for (const [i, block] of m.content.entries()) {
    if (isRec(block) && block.type === "toolCall") recordTool(f, at2, str2(block.id) ?? (r.id ? r.id + ":" + i : null), block.name);
  }
  if (m.role === "assistant" && isRec(m.usage)) {
    const u = m.usage;
    const fact = {
      key: `pi:${String(r.id)}@${String(r.timestamp ?? "")}`,
      at: at2,
      model: str2(m.model) ?? b.currentModel,
      provider: str2(m.provider) ?? b.currentProvider,
      input: int(u.input),
      output: int(u.output),
      cacheRead: int(u.cacheRead),
      cacheWrite: int(u.cacheWrite),
      cacheWrite1h: 0,
      reasoning: 0
    };
    if (fact.input + fact.output + fact.cacheRead + fact.cacheWrite > 0) addUsage(b, fact);
    else answered(b, fact.model, fact.provider);
    if (at2 !== null) {
      const tools = Array.isArray(m.content) ? m.content.filter((c) => isRec(c) && typeof c.type === "string" && c.type.toLowerCase().includes("tool")).length : 0;
      b.events.push({ at: at2, tools, subs: 0, weight: usageWeight(fact.input, fact.output, fact.cacheRead, fact.cacheWrite) });
    }
    return;
  }
  if (m.role === "user") {
    const c = classifyText(textOf(m.content));
    addPrompt(b, `pi:${String(r.id)}@${String(r.timestamp ?? "")}`, at2, f.project, c.kind, c.reason, c.text);
  }
}
function grokFacts(s, size, mtimeMs, options) {
  const b = makeBuilder(s.sources[0], s.harness, size, mtimeMs);
  const f = b.facts;
  f.sessionId = s.id;
  f.project = s.project;
  f.title = s.title && clean(s.title);
  f.startedAt = s.start;
  f.automated = !!s.automated;
  f.excluded = !!s.excluded;
  f.child = s.parentKind === "subagent";
  f.parentId = f.child ? s.parent : null;
  f.forkedFrom = s.forksFrom;
  f.grokParent = options.grokParent;
  f.malformed = s.malformed;
  f.grokBilledChildren = s.billedChildren?.map((c) => ({ id: c.id, from: Date.parse(c.from), through: Date.parse(c.through), billedAt: Date.parse(c.billedAt) }));
  touch(b, time(s.start));
  touch(b, time(s.end));
  const events = [
    ...s.turns.map((t) => ({ at: time(t.ts), turn: t })),
    ...s.usage.map((u) => ({ at: time(u.at), usage: u }))
  ].sort((a, b2) => (a.at ?? 0) - (b2.at ?? 0) || Number("usage" in a) - Number("usage" in b2));
  for (const e of events) {
    const at2 = e.at;
    if ("turn" in e) {
      const t = e.turn;
      if (t.role === "USER") {
        const c = classifyText(t.text);
        addPrompt(b, t.key, at2, f.project, c.kind, c.reason, c.text, t.inherited);
      } else if (t.role === "TOOL" && at2 !== null) {
        recordTool(f, at2, t.key, t.tool, t.inherited);
        b.events.push({ at: at2, tools: 1, subs: 0, weight: 0 });
      }
      continue;
    }
    const u = e.usage;
    const model = u.model && clean(u.model);
    const provider = model && /^(?:(?:xai|x-ai)\/)?grok(?:-|$)/i.test(model) ? "xai" : null;
    const fact = {
      key: u.key,
      at: at2,
      model,
      provider,
      input: u.input,
      output: u.output,
      cacheRead: u.cacheRead,
      cacheWrite: u.cacheWrite,
      cacheWrite1h: 0,
      reasoning: u.reasoning,
      inferredModel: u.inferredModel,
      reportedCostUsd: u.reportedCostUsd,
      inherited: u.inherited,
      aggregateUsage: u.modelCalls !== 1,
      unlinkedUsage: s.harness === "grok-cli"
    };
    if (fact.unlinkedUsage) {
      f.usage.push(fact);
      touch(b, at2);
    } else addUsage(b, fact);
    if (at2 !== null) b.events.push({ at: at2, tools: 0, subs: u.source === "task" ? 1 : 0, weight: usageWeight(u.input, u.output, u.cacheRead, u.cacheWrite) });
  }
  for (const ts of s.spawns ?? []) {
    const at2 = time(ts);
    if (at2 !== null) b.events.push({ at: at2, tools: 0, subs: 1, weight: 0 });
  }
  b.events.sort((a, b2) => a.at - b2.at);
  finishStory(b, f.harness, options);
  return f;
}
var CHUNK2 = 4 * 1024 * 1024;
var MAX_LINE2 = 256 * 1024 * 1024;
var sharedBuffer = null;
var RESUME_RECENT_MS = 48 * 36e5;
function extractFile(file, requested, options = {}, previous) {
  if (requested === "grok") {
    const stat2 = grokBuildStat(file);
    const session = stat2 && readGrokBuild(file, options.grokParent, false);
    if (!session || !stat2) throw new Error("grok_transcript_unreadable");
    return grokFacts(session, stat2.size, stat2.mtimeMs, options);
  }
  const fd = fs4.openSync(file, "r");
  let zst = null;
  try {
    const stat2 = fs4.fstatSync(fd);
    const hashes = options.checks?.length ? new StreamHashes(options.checks) : null;
    zst = isZstd(fd) ? zstdStream(fd, file, hashes) : null;
    const harness = requested === "auto" ? sniffHarness(zst ? zst.peek(64 * 1024) : headBytes(fd, 64 * 1024)) : requested;
    if (!harness) throw new Error("unrecognised_archive_source");
    if (zst && previous) throw new ResumeMismatch();
    let b = makeBuilder(file, harness, stat2.size, stat2.mtimeMs);
    if (options.archive) b.facts.archived = true;
    let codex = newCodexState();
    let position = 0, firstNew = 0;
    const subagent = file.includes(SUBAGENT_DIR), sessions = /* @__PURE__ */ new Set();
    if (previous) {
      const r = previous.resume;
      if (!r || previous.excluded || r.dev !== stat2.dev || r.ino !== stat2.ino || r.offset > stat2.size || r.offset < 1 || tailHash(fd, r.offset) !== r.tail) throw new ResumeMismatch();
      const nl = Buffer.alloc(1);
      fs4.readSync(fd, nl, 0, 1, r.offset - 1);
      if (nl[0] !== 10) throw new ResumeMismatch();
      b = resumeBuilder(previous, r, stat2);
      if (r.codex) codex = { ...structuredClone(r.codex), itemPrompts: [], responsePrompts: [] };
      for (const sid of r.sessions ?? []) sessions.add(sid);
      position = r.offset;
      firstNew = b.facts.prompts.length;
    }
    const archive = !!options.archive;
    const onLine = harness === "claude" ? (bytes, start, end) => claudeLine(b, bytes.subarray(start, end), subagent, sessions, archive) : harness === "codex" ? (bytes, start, end) => codexLine(b, bytes, start, end, codex) : (bytes, start, end) => piLine(b, bytes.subarray(start, end));
    let buffer = sharedBuffer ??= Buffer.allocUnsafe(CHUNK2);
    let filled = 0, skipping = false, base = position, endsWithNewline = true;
    for (; ; ) {
      if (filled === buffer.length) {
        if (harness === "codex" && !codexWanted(buffer.toString("latin1", 0, Math.min(filled, 400)), codex.lineNo)) {
          codexAbort(b, buffer.toString("latin1", 0, Math.min(filled, 400)));
          skipping = true;
          base += filled;
          filled = 0;
          codex.lineNo++;
        } else if (buffer.length >= MAX_LINE2) {
          skipping = true;
          base += filled;
          filled = 0;
          b.facts.malformed++;
        } else {
          const bigger = Buffer.allocUnsafe(buffer.length * 2);
          buffer.copy(bigger, 0, 0, filled);
          buffer = bigger;
          if (bigger.length <= 4 * CHUNK2) sharedBuffer = bigger;
        }
      }
      const n = zst ? zst.read(buffer, filled, buffer.length - filled) : fs4.readSync(fd, buffer, filled, buffer.length - filled, previous ? position : null);
      position += n;
      const end = filled + n;
      const bytes = end === buffer.length ? buffer : buffer.subarray(0, end);
      let start = 0;
      for (; ; ) {
        const nl = bytes.indexOf(10, start);
        if (nl < 0) break;
        if (skipping) skipping = false;
        else if (nl > start) onLine(buffer, start, nl);
        start = nl + 1;
      }
      if (n === 0) {
        if (start < end) {
          endsWithNewline = false;
          if (!skipping) onLine(buffer, start, end);
        }
        base += start;
        break;
      }
      buffer.copyWithin(0, start, end);
      base += start;
      filled = end - start;
    }
    if (harness === "codex") finishCodex(b, codex);
    if (hashes) b.facts.copyHashes = hashes.result();
    if (harness === "claude" && !subagent && sessions.size) b.facts.sessionIds = [...sessions];
    b.facts.size = stat2.size;
    b.facts.mtimeMs = stat2.mtimeMs;
    finishStory(b, harness, options, firstNew);
    delete b.facts.resume;
    if (!zst && !options.archive && endsWithNewline && !b.facts.excluded && Date.now() - stat2.mtimeMs < RESUME_RECENT_MS) {
      const events = new Float64Array(b.events.length * 4);
      b.events.forEach((e, i) => {
        events[i * 4] = e.at;
        events[i * 4 + 1] = e.tools;
        events[i * 4 + 2] = e.subs;
        events[i * 4 + 3] = e.weight;
      });
      const { itemPrompts: _items, responsePrompts: _responses, ...codexState } = codex;
      b.facts.resume = {
        offset: base,
        tail: tailHash(fd, base),
        dev: stat2.dev,
        ino: stat2.ino,
        model: b.currentModel,
        provider: b.currentProvider,
        events,
        interrupts: Float64Array.from(b.interrupts),
        ...sessions.size ? { sessions: [...sessions] } : {},
        ...harness === "codex" ? { codex: codexState } : {}
      };
    }
    return b.facts;
  } finally {
    zst?.close();
    fs4.closeSync(fd);
  }
}
var ZSTD_MAGIC = 4247762216;
function headBytes(fd, max) {
  const buffer = Buffer.alloc(max);
  const n = fs4.readSync(fd, buffer, 0, max, 0);
  return buffer.subarray(0, n);
}
function isZstd(fd) {
  const head = headBytes(fd, 4);
  return head.length === 4 && head.readUInt32LE(0) === ZSTD_MAGIC;
}
var ZSTD_INPUT = 1024 * 1024;
function chunkedZstd(fd) {
  const Engine = zlib.ZstdDecompress;
  if (zstdMode !== "node" || !Engine) return null;
  let engine;
  try {
    engine = new Engine();
  } catch {
    return null;
  }
  const handle = engine._handle, state = engine._writeState;
  if (!handle || typeof handle.writeSync !== "function" || !(state instanceof Uint32Array)) {
    engine.close();
    return null;
  }
  engine.on("error", () => {
  });
  const flush = zlib.constants.ZSTD_e_continue;
  const input = Buffer.allocUnsafe(ZSTD_INPUT);
  let inOffset = 0, available = 0, drain = false, atEnd = false, closed = false;
  return {
    read(target, offset, length) {
      let written = 0;
      while (!closed && !atEnd && written < length) {
        if (!available && !drain) {
          inOffset = 0;
          available = fs4.readSync(fd, input, 0, input.length, null);
          if (!available) {
            atEnd = true;
            break;
          }
        }
        const remaining = length - written;
        handle.writeSync(flush, input, inOffset, available, target, offset + written, remaining);
        if (engine.destroyed) throw new Error("zstd_corrupt");
        inOffset += available - state[1];
        available = state[1];
        written += remaining - state[0];
        drain = state[0] === 0;
      }
      return written;
    },
    close() {
      if (!closed) engine.close();
      closed = true;
    }
  };
}
function zstdStream(fd, file, hashes) {
  zstdMode ??= zstdSupport();
  const engine = chunkedZstd(fd);
  let pending = Buffer.alloc(0);
  let full = null, position = 0;
  const decode = (target, offset, length) => {
    let n;
    if (engine) n = engine.read(target, offset, length);
    else {
      full ??= decompressZstd(file);
      n = full.copy(target, offset, position, position + length);
      position += n;
    }
    if (hashes && n) hashes.push(target.subarray(offset, offset + n));
    return n;
  };
  return {
    read(target, offset, length) {
      const n = pending.length ? pending.copy(target, offset, 0, length) : 0;
      if (n) pending = pending.subarray(n);
      return n === length ? n : n + decode(target, offset + n, length - n);
    },
    peek(max) {
      if (pending.length < max) {
        const target = Buffer.allocUnsafe(max);
        const offset = pending.copy(target);
        pending = target.subarray(0, offset + decode(target, offset, max - offset));
      }
      return pending.subarray(0, max);
    },
    close() {
      engine?.close();
    }
  };
}
function zstdSupport() {
  if (typeof zlib.zstdDecompressSync === "function") return "node";
  try {
    execFileSync("zstd", ["--version"], { stdio: "ignore", timeout: 5e3 });
    return "cli";
  } catch {
    return null;
  }
}
var zstdMode;
function decompressZstd(file) {
  zstdMode ??= zstdSupport();
  if (zstdMode === "node") {
    try {
      return zlib.zstdDecompressSync(fs4.readFileSync(file));
    } catch {
      throw new Error("zstd_corrupt");
    }
  }
  if (zstdMode === "cli") {
    try {
      return execFileSync("zstd", ["-dcq", "--", file], { maxBuffer: 2 ** 32, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      throw new Error("zstd_corrupt");
    }
  }
  throw new Error("zstd_unsupported");
}
function sniffHarness(head) {
  const firstEnd = head.indexOf(10);
  const first = head.toString("utf8", 0, Math.min(firstEnd < 0 ? head.length : firstEnd, 4096));
  if (first.includes('"session_meta"')) return "codex";
  if (/"type"\s*:\s*"session"/.test(first) && !first.includes('"sessionId"')) return "pi";
  const text = head.toString("latin1");
  if (text.includes('"sessionId"') && /"type"\s*:\s*"(?:user|assistant|summary|system)"/.test(text)) return "claude";
  return null;
}
function resumeBuilder(previous, r, stat2) {
  const facts = {
    ...previous,
    size: stat2.size,
    mtimeMs: stat2.mtimeMs,
    usage: [...previous.usage],
    prompts: previous.prompts.map((p) => ({ ...p })),
    ...previous.sessionIds ? { sessionIds: [...previous.sessionIds] } : {},
    ...previous.story ? { story: { vocab: null, topics: null } } : {}
  };
  if (previous.toolCalls) facts.toolCalls = [...previous.toolCalls];
  delete facts.resume;
  const b = makeBuilder(previous.file, previous.harness, stat2.size, stat2.mtimeMs);
  b.facts = facts;
  b.currentModel = r.model;
  b.currentProvider = r.provider;
  for (const p of facts.prompts) b.seenPrompts.add(p.key);
  for (let i = facts.prompts.length - 1; i >= 0; i--) {
    const p = facts.prompts[i];
    if (p.kind !== "human") continue;
    if (p.after !== null) break;
    b.pending.unshift(p);
  }
  for (let i = 0; i < r.events.length; i += 4) b.events.push({ at: r.events[i], tools: r.events[i + 1], subs: r.events[i + 2], weight: r.events[i + 3] });
  b.interrupts.push(...r.interrupts);
  return b;
}
function finishStory(b, harness, options, from = 0) {
  const f = b.facts;
  f.tz = options.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (f.excluded) {
    delete f.toolCalls;
    for (const p of f.prompts) {
      p.text = "";
      delete p.f;
      delete p.lex;
      delete p.q;
      delete p.excerpt;
      delete p.exw;
    }
    delete f.story;
    return;
  }
  f.story = deriveStory(f.prompts, b.events, b.interrupts, { typed: false, counters: harness !== "claude" && !f.child, timezone: f.tz, from, previous: f.story });
}
function finishExternalFacts(facts, options = {}) {
  const b = makeBuilder(facts.file, "pi", facts.size, facts.mtimeMs);
  b.facts = facts;
  finishStory(b, facts.harness, options);
  return facts;
}
function stripText(facts) {
  for (const p of facts.prompts) p.text = "";
  return facts;
}
function tailHash(fd, offset) {
  const start = Math.max(0, offset - TAIL2), buffer = Buffer.alloc(offset - start);
  let read = 0;
  while (read < buffer.length) {
    const n = fs4.readSync(fd, buffer, read, buffer.length - read, start + read);
    if (!n) break;
    read += n;
  }
  return createHash6("sha256").update(buffer.subarray(0, read)).digest("hex");
}
var TAIL2 = 4096;

// packages/core/src/analytics/t3code-facts.ts
var at = (v) => v && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
var count2 = (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
var makers = { claudeAgent: "anthropic", codex: "openai", grok: "xai", gemini: "google" };
function t3Facts(s, transcript, timezone) {
  if (!transcript.messages.length && !transcript.turns.length || transcript.messages.some((m) => hasExclusionMarker(m.text))) return null;
  const provider = Object.hasOwn(makers, s.provider) ? makers[s.provider] : s.provider;
  const runs = new Map(s.runs.map((r) => [r.id, r]));
  const calls = {};
  const prompts = [];
  for (const m of transcript.messages) {
    if (m.role === "tool") recordTool(calls, at(m.at), m.id, m.tool);
    if (m.role !== "user") continue;
    const run = m.run ? runs.get(m.run) : void 0;
    const c = m.human ? classifyText(m.text) : { kind: "excluded", reason: "t3code_orchestration", text: "" };
    prompts.push({
      key: m.id,
      at: at(m.at),
      project: s.project,
      kind: c.kind,
      reason: c.reason,
      text: c.kind === "human" ? clean(c.text).slice(0, 8192) : "",
      before: null,
      beforeProvider: null,
      after: run?.model ?? s.defaultModel,
      afterProvider: provider
    });
  }
  const usage = [];
  for (const t of transcript.turns) {
    const u = t.usage;
    if (u.usageScope !== "main_agent" || u.usageStatus === "unavailable") continue;
    const input = count2(u.inputTokens), output = count2(u.outputTokens);
    const cacheRead = count2(u.cachedInputTokens) ?? 0, cacheWrite = count2(u.cacheCreationTokens) ?? 0;
    if (input === null && output === null && !cacheRead && !cacheWrite) continue;
    const models = Array.isArray(u.models) ? u.models : [];
    const observed = t.model ?? (models.length === 1 ? t3Model(models[0]) : null);
    const run = t.run ? runs.get(t.run) : void 0;
    const model = observed ?? (models.length > 1 ? null : run?.model ?? s.defaultModel);
    usage.push({
      key: t.id,
      at: at(t.at),
      model,
      provider,
      input: Math.max(0, (input ?? 0) - cacheRead - cacheWrite),
      output: output ?? 0,
      cacheRead,
      cacheWrite,
      cacheWrite1h: 0,
      reasoning: Math.min(output ?? 0, count2(u.reasoningTokens) ?? 0),
      tier: run?.fastMode === void 0 ? void 0 : run.fastMode ? "fast" : "standard",
      aggregateUsage: true,
      inferredModel: !!model && !observed,
      unpriced: u.usageStatus !== "complete" || input === null || output === null || models.length > 1
    });
  }
  const activity = transcript.messages.map((m) => at(m.at)).filter((n) => n !== null);
  return finishExternalFacts({
    v: FACTS_VERSION,
    harness: "t3code",
    sessionId: s.id,
    file: s.file,
    size: 0,
    mtimeMs: 0,
    parentId: null,
    child: s.parentThread !== null,
    project: s.project,
    title: null,
    automated: false,
    excluded: false,
    startedAt: clock(s.first),
    firstAt: activity[0] ?? at(s.first),
    lastAt: activity.at(-1) ?? at(s.last),
    activity,
    prompts,
    usage,
    ...calls,
    malformed: 0,
    t3: [s]
  }, { timezone });
}

// packages/core/src/analytics/t3-reader.ts
function readFacts(sessions, timezone, snapshots) {
  const facts = [];
  const gaps = readT3Transcripts(sessions, (s, transcript) => {
    const f = t3Facts(s, transcript, timezone);
    if (f) facts.push(stripText(f));
  }, "names", snapshots);
  return { facts, gaps };
}
var T3_WORKER = "slopie-t3-reader";
function runT3Worker(maxBytes) {
  if (!parentPort) throw new Error("t3_worker_requires_parent");
  const port = parentPort, snapshots = new T3Snapshots(maxBytes);
  port.on("message", ({ id: id2, ...request }) => {
    const reply = (message) => port.postMessage({ id: id2, ...message });
    try {
      if (request.op === "catalog") reply({ value: readT3Catalog(request.files, snapshots, request.known) });
      else if (request.op === "facts") reply({ value: readFacts(request.sessions, request.timezone, snapshots) });
      else {
        snapshots.close();
        reply({});
      }
    } catch (error) {
      reply({ error: error instanceof Error && error.message ? error.message : "t3_reader_failed" });
    }
  });
}

// packages/core/src/analytics/scan-pool.ts
var readFacts2 = (job) => stripText(extractFile(job.file, job.harness, { timezone: job.timezone, grokParent: job.grokParent, ...job.archive ? { archive: true } : {}, ...job.checks?.length ? { checks: job.checks } : {} }));
var errorCode = (error) => error instanceof Error && /^[a-z][a-z0-9_]{0,63}$/.test(error.message) ? error.message : "source_unreadable";
function runScanWorker() {
  if (!parentPort2) throw new Error("scan_worker_requires_parent");
  const port = parentPort2;
  port.on("message", (job) => {
    try {
      port.postMessage({ facts: readFacts2(job) });
    } catch (error) {
      port.postMessage({ error: errorCode(error) });
    }
  });
}

// packages/cli/src/audit-native-worker.ts
if (workerData?.role === T3_WORKER) runT3Worker(workerData.maxBytes);
else runScanWorker();
//# sourceMappingURL=audit-native-worker.js.map
