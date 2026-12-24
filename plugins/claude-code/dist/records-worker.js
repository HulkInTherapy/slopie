import { createRequire as __potsherdCreateRequire } from 'node:module';
const require = __potsherdCreateRequire(import.meta.url);

// packages/core/src/records/worker.ts
import { Worker, parentPort } from "node:worker_threads";

// packages/core/src/sources/sessions.ts
import path4 from "node:path";

// packages/core/src/sources/grok.ts
import fs4 from "node:fs";
import path3 from "node:path";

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
  for (const kind of order) {
    const d = kind === "better-sqlite3" ? loadBetterSqlite() : loadNodeSqlite();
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
          const count = fs.writeSync(out, buffer, written, n - written, offset + written);
          if (!count) throw new Error("audit_sqlite_snapshot_copy_unavailable");
          written += count;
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

// packages/core/src/records/scrub.ts
var REC_MASK = /\[REDACTED:([a-z-]+)\]/g;
var MOD_MASK = /‹redacted:([a-z-]+):[0-9a-f]{8}›/g;
function scrub(s) {
  if (!s) return s;
  const pre = s.includes("[REDACTED:") ? s.replace(REC_MASK, "\u2039redacted:$1:00000000\u203A") : s;
  const out = redactText(elideBinary(pre));
  return out.includes("\u2039redacted:") ? out.replace(MOD_MASK, "[REDACTED:$1]") : out;
}

// packages/core/src/analytics/source.ts
import { createHash as createHash3 } from "node:crypto";
var digest = (value) => createHash3("sha256").update(value).digest("hex");
var clock = (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

// packages/core/src/sources/lines.ts
import fs3 from "node:fs";

// packages/core/src/analytics/tools.ts
var known = new Map("Bash Read Edit MultiEdit Write Grep Glob LS Task Agent TaskOutput TaskStop TodoWrite TodoRead Skill NotebookEdit WebSearch WebFetch AskUserQuestion ToolSearch EnterPlanMode ExitPlanMode TaskCreate TaskUpdate TaskGet TaskList exec wait js shell_command exec_command write_stdin apply_patch update_plan view_image spawn_agent send_message wait_agent close_agent request_user_input request_user_input_async list_agents list_mcp_resources read_mcp_resource web_search Shell Find Search run_shell_command read_file write_file list_directory search_file_content replace patch codesearch lsp question delegate_task".split(" ").map((name) => [name.toLowerCase(), name]));

// packages/core/src/analytics/extract.ts
import fs2 from "node:fs";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import path2 from "node:path";

// packages/core/src/analytics/profanity.ts
var ENGLISH_EXPLICIT_LEXICON = Object.freeze(["fuck", "fucked", "fucking", "shit", "shitty", "bullshit", "asshole", "bastard"]);
var words = new Set(ENGLISH_EXPLICIT_LEXICON);

// packages/core/src/analytics/findings.ts
var EXACT_REPEAT_LIMITS = Object.freeze({ rows: 20, supports: 8, maxRowBytes: 8192 });

// packages/core/src/analytics/story-lexicon.ts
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
var TOPIC_STOP = new Set("the a an and or of to in on for is it that this i you we be are was with as at by from so if but not do can me my your our just what how all also now like then there they them these those one some any more much very really thing things something everything get got make made want need see know think going go let lets let's okay ok yes no up out into about will would should could have has had been being he she his her him its it's i'm don't can't isn't doesn't which who when where why here same other only even still well right good way time new use using done try give take put come look".split(" "));

// packages/core/src/analytics/copy-prune.ts
var SNIFF = 64 * 1024;
var CLASSIFY_MAX_BYTES = 512 * 1024 * 1024;

// packages/core/src/analytics/extract.ts
var SUBAGENT_DIR = `${path2.sep}subagents${path2.sep}`;
var LARGE_IMAGE = 16 * 1024;
var CHUNK = 4 * 1024 * 1024;
var MAX_LINE = 256 * 1024 * 1024;
var RESUME_RECENT_MS = 48 * 36e5;
var ZSTD_MAGIC = 4247762216;
function headBytes(fd, max) {
  const buffer = Buffer.alloc(max);
  const n = fs2.readSync(fd, buffer, 0, max, 0);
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
          available = fs2.readSync(fd, input, 0, input.length, null);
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
      return zlib.zstdDecompressSync(fs2.readFileSync(file));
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

// packages/core/src/sources/lines.ts
var CHUNK2 = 4 * 1024 * 1024;
var MAX_LINE2 = 512 * 1024 * 1024;
function forEachLine(file, onLine, limit = MAX_LINE2, onOversize) {
  const fd = fs3.openSync(file, "r");
  let zst = null;
  try {
    zst = isZstd(fd) ? zstdStream(fd, file, null) : null;
    let buffer = Buffer.allocUnsafe(CHUNK2);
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
      const n = zst ? zst.read(buffer, filled, buffer.length - filled) : fs3.readSync(fd, buffer, filled, buffer.length - filled, position);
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
    fs3.closeSync(fd);
  }
}
function forEachRecord(file, onRecord) {
  forEachLine(file, (line, lineNo) => {
    let i = 0;
    while (i < line.length && (line[i] === 32 || line[i] === 9 || line[i] === 13)) i++;
    if (i >= line.length) return;
    let value;
    try {
      value = JSON.parse(line.toString("utf8"));
    } catch {
      return;
    }
    onRecord(value, lineNo);
  });
}

// packages/core/src/sources/grok.ts
var row = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : null;
var string = (v) => typeof v === "string" && v.length ? v : null;
var id = (v) => typeof v === "string" && /^[a-z0-9_-]{1,128}$/i.test(v) ? v : null;
var num2 = (v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0;
var parts = (v) => Array.isArray(v) ? v.map(row).filter((p) => p !== null) : [];
var parse = (v) => {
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
    const s = fs4.lstatSync(file);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
};
function smallText(file) {
  const s = stat(file);
  if (!s || s.size > 1024 * 1024) return "";
  try {
    return fs4.readFileSync(file, "utf8");
  } catch {
    return "";
  }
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
function buildUsage(usage, key, at, fallbackModel, fallbackInferred, inherited) {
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
      key: `${key}:${model ?? i}`,
      at,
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
  const summary = parse(smallText(path3.join(dir, "summary.json")));
  const info = row(summary?.info);
  const nativeId = id(info?.id) ?? id(path3.basename(dir));
  if (!nativeId) return null;
  const kind = string(summary?.session_kind);
  const child = kind?.startsWith("subagent") || !!declaredParent;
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
    automated: kind === "headless",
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
    const raw = parse(line.toString("utf8"));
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
    const at = agentAt ?? asIso(raw.timestamp, 1e3);
    if (at && (!session.start || !forkedAt && at < session.start)) session.start = at;
    if (at && (!session.end || at > session.end)) session.end = at;
    const inherited = !!forksFrom && (eventId && /-\d+$/.test(eventId) && !eventId.startsWith(nativeId + "-") || at && forkedAt && at < forkedAt);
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
        const fingerprint2 = digest(JSON.stringify([type, index ?? null, text, at]));
        const count = (occurrences.get(fingerprint2) ?? 0) + 1;
        occurrences.set(fingerprint2, count);
        pending = { index, turn: { role: effectiveRole, ts: at, text: "", ref, key: eventId ?? `${fingerprint2}:${count}`, inherited: !!inherited } };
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
        ts: at,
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
        session.spawns.push(at ?? "");
        if (at && prompt) spawned.set(childId, { at, prompt });
      }
    } else if (type === "subagent_finished" && !inherited && at) {
      const childId = id(u.child_session_id);
      if (childId) finished.set(childId, at);
    } else if (type === "response_started") {
      lastModel = string(u.model) ?? lastModel;
    } else if (type === "turn_completed") {
      const prompt = string(u.prompt_id);
      const usage = row(u.usage);
      if (usage) {
        const entries = buildUsage(usage, eventId ?? (prompt && at ? `${prompt}@${at}` : prompt) ?? String(n), at, lastModel ?? string(summary?.current_model_id), !lastModel, !!inherited);
        session.usage.push(...entries);
        if (!usage.usageIsIncomplete && at && prompt && !inherited && entries.length > 0) {
          for (const [childId, spawn] of spawned) {
            const through = finished.get(childId);
            if (spawn.prompt === prompt && through && through <= at) {
              session.billedChildren.push({ id: childId, from: spawn.at, through, billedAt: at });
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
function readGrokCli(file, visit, options = {}) {
  const { db } = openAuditSqliteSnapshot(file, options.maxStoreBytes);
  try {
    const sessions = db.prepare("SELECT id, title, cwd_at_start, created_at, updated_at FROM sessions" + (options.sessionId ? " WHERE id = ?" : "") + " ORDER BY id");
    const messages = db.prepare("SELECT seq, role, CASE WHEN length(CAST(message_json AS BLOB)) <= 16777216 THEN message_json END AS message_json, created_at FROM messages WHERE session_id = ? ORDER BY seq");
    const usage = db.prepare("SELECT id, source, model, input_tokens, output_tokens, created_at FROM usage_events WHERE session_id = ? ORDER BY id");
    const transcript = options.transcript !== false;
    for (const s of sessions.iterate(...options.sessionId ? [options.sessionId] : [])) {
      const sid = id(s.id);
      if (!sid) continue;
      const session = {
        harness: "grok-cli",
        id: sid,
        project: localPath(string(s.cwd_at_start)),
        title: string(s.title),
        start: clock(s.created_at),
        end: clock(s.updated_at),
        sources: [file],
        parent: null,
        parentKind: null,
        turns: [],
        usage: [],
        malformed: 0
      };
      const tools = /* @__PURE__ */ new Map();
      for (const r of messages.iterate(sid)) {
        if (r.role === "system" || !transcript && r.role === "tool") continue;
        const m = parse(string(r.message_json) ?? "");
        if (!m || m.role !== r.role) {
          session.malformed++;
          continue;
        }
        const ts = clock(r.created_at), ref = `${file}#messages/${sid}/${r.seq}`;
        const content = parts(m.content);
        if (r.role === "user" || transcript && r.role === "assistant") {
          const body = typeof m.content === "string" ? m.content : content.map(acpText).join("");
          if (r.role === "user" && hasExclusionMarker(body)) session.excluded = true;
          if (body.trim()) session.turns.push({ key: `${sid}:${r.seq}`, role: r.role === "user" ? "USER" : "ASSISTANT", ts, text: scrub(body), ref });
        }
        if (r.role === "assistant" || r.role === "tool") {
          for (const part of content) {
            const call = string(part.toolCallId);
            if (!call) continue;
            if (part.type === "tool-call") {
              const turn = {
                key: call,
                role: "TOOL",
                ts,
                tool: scrub(string(part.toolName) ?? "tool"),
                text: transcript ? scrub(asText(part.input)) : "",
                ref
              };
              tools.set(call, turn);
              session.turns.push(turn);
            } else if (transcript && part.type === "tool-result") {
              const turn = tools.get(call);
              if (turn) {
                turn.output = scrub(asText(row(part.output)?.value ?? part.output));
                turn.outRef = ref;
              }
            }
          }
        }
      }
      for (const r of usage.iterate(sid)) {
        const input = num2(r.input_tokens), output = num2(r.output_tokens);
        if (input + output > 0) session.usage.push({
          key: `${sid}:${r.id}`,
          at: clock(r.created_at),
          model: string(r.model),
          input,
          output,
          cacheRead: 0,
          cacheWrite: 0,
          reasoning: 0,
          source: string(r.source) ?? void 0
        });
      }
      if (session.turns.length || session.usage.length) visit(session);
    }
  } finally {
    db.close();
  }
}

// packages/core/src/sources/text.ts
var WS = "\\t\\n\\v\\f\\r \\x1c-\\x1f\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
var STRIP = new RegExp(`^[${WS}]+|[${WS}]+$`, "g");
var RUNS = new RegExp(`[${WS}]+`, "g");
var BREAK = new RegExp("\\r\\n|[\\n\\r\\v\\f\\x1c\\x1d\\x1e\\x85\\u2028\\u2029]");
function pyStrip(s) {
  return s.replace(STRIP, "");
}
function pyDumps(v) {
  if (v === null || v === void 0) return "null";
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v > 0 ? "Infinity" : "-Infinity";
    return String(v);
  }
  if (Array.isArray(v)) return `[${v.map(pyDumps).join(", ")}]`;
  if (typeof v === "object") {
    return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyDumps(x)}`).join(", ")}}`;
  }
  return JSON.stringify(String(v));
}
function pyStr(v) {
  if (v === null || v === void 0) return "None";
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  return pyRepr(v);
}
function pyRepr(v) {
  if (v === null || v === void 0) return "None";
  if (typeof v === "string") return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n")}'`;
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(", ")}]`;
  return `{${Object.entries(v).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ")}}`;
}
var SURROGATE = /[\uD800-\uDFFF]/;
function cpLen(s) {
  if (!SURROGATE.test(s)) return s.length;
  let n = 0;
  for (const _ of s) n++;
  return n;
}
function cpSlice(s, a, b) {
  if (!SURROGATE.test(s)) return s.slice(a, b);
  return Array.from(s).slice(a, b).join("");
}

// packages/core/src/sources/sessions.ts
var TEXT_LIM = 4e4;
var OUT_LIM = 6e3;
var isRec = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var str = (v) => typeof v === "string" ? v : null;
function put(t, key, v, lim) {
  const s = v ?? "";
  const n = cpLen(s);
  if (key === "text") t.textLen = n;
  else t.outputLen = n;
  const capped = n <= lim ? s : cpSlice(s, 0, Math.floor(lim * 2 / 3)) + "\n[...]\n" + cpSlice(s, -Math.ceil(lim / 3));
  if (key === "text") t.text = capped;
  else t.output = capped;
  return t;
}
function pad(n, w = 2) {
  return String(n).padStart(w, "0");
}
function isoTs(v) {
  if (v === null || v === void 0) return null;
  if (typeof v === "number") {
    let x = v;
    if (x > 1e12) x = x / 1e3;
    const d = new Date(Math.floor(x * 1e3));
    if (Number.isNaN(d.getTime())) return null;
    return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;
  }
  if (typeof v === "boolean") return isoTs(v ? 1 : 0);
  const s = String(v);
  return s.length >= 19 ? s.slice(0, 19) + "Z" : s;
}
function epoch(ts) {
  if (!ts) return null;
  const t = Date.parse(ts);
  return Number.isFinite(t) ? t / 1e3 : null;
}
var INJECT_RE = /^\s*<(task-notification|command-name|command-message|local-command-stdout|local-command-caveat|system-reminder|user-prompt-submit-hook|bash-input|bash-stdout|bash-stderr|command-args)/;
function toolInputSummary(name, inp) {
  if (!isRec(inp)) return pyStr(inp);
  if ((name === "Bash" || name === "bash") && "command" in inp) return pyStr(inp["command"]);
  if ((name === "Read" || name === "Write" || name === "NotebookEdit") && "file_path" in inp) {
    const extra = name === "Write" ? "\n" + pyStr(inp["content"] ?? "") : "";
    return pyStr(inp["file_path"]) + extra;
  }
  if ((name === "Edit" || name === "MultiEdit") && "file_path" in inp) {
    if (name === "Edit") return `${pyStr(inp["file_path"])}
--- old
${pyStr(inp["old_string"] ?? "")}
+++ new
${pyStr(inp["new_string"] ?? "")}`;
    return pyStr(inp["file_path"]) + "\n" + pyDumps(inp["edits"] ?? []);
  }
  return pyDumps(inp);
}
function blockText(c) {
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  const out = [];
  for (const b of c) {
    if (isRec(b)) {
      const t = b["type"];
      if (t === "text") out.push(str(b["text"]) ?? "");
      else if (t === "image") out.push("[image]");
      else if (t === "tool_reference") out.push(`[tool_reference ${pyStr(b["tool_name"] ?? "")}]`);
    } else if (typeof b === "string") out.push(b);
  }
  return out.join("\n");
}
function parseClaude(file, subParent = null, lim = {}) {
  const TL = lim.text ?? TEXT_LIM, OL = lim.output ?? OUT_LIM;
  const s = { harness: "claude", id: "", project: null, title: null, start: null, end: null, parent: null, parentKind: null, sources: [file], turns: [] };
  let aiTitle = null;
  let sub = subParent;
  if (sub) {
    s.parent = sub;
    s.parentKind = "subagent";
    s.id = path4.basename(file, ".jsonl");
  }
  const turns = s.turns;
  const pending = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  forEachRecord(file, (o, n) => {
    if (!isRec(o)) return;
    const typ = o["type"];
    if (typ === "custom-title" && o["customTitle"] !== null && o["customTitle"] !== void 0) {
      s.title = str(o["customTitle"]) || null;
      return;
    }
    if (typ === "ai-title" && o["aiTitle"]) {
      aiTitle = pyStr(o["aiTitle"]);
      return;
    }
    if (typ === "summary" && o["summary"] && !aiTitle) aiTitle = pyStr(o["summary"]);
    if (typ !== "user" && typ !== "assistant") return;
    const u = str(o["uuid"]);
    if (u) {
      if (seen.has(u)) return;
      seen.add(u);
    }
    if (!sub && !s.id && o["isSidechain"] && o["agentId"] && o["sessionId"]) {
      sub = pyStr(o["sessionId"]);
      s.parent = sub;
      s.parentKind = "subagent";
      s.id = "agent-" + pyStr(o["agentId"]);
    }
    if (!sub && o["sessionId"] && !s.id) s.id = pyStr(o["sessionId"]);
    if (o["cwd"] && !s.project) s.project = pyStr(o["cwd"]);
    const ts = isoTs(o["timestamp"]);
    if (ts) {
      s.start = s.start || ts;
      s.end = ts;
    }
    const ref = `${file}:${n}`;
    const msg = isRec(o["message"]) ? o["message"] : {};
    const content = msg["content"];
    if (typ === "user") {
      if (Array.isArray(content) && content.some((b) => isRec(b) && b["type"] === "tool_result")) {
        for (const b of content) {
          if (!isRec(b) || b["type"] !== "tool_result") continue;
          let out = blockText(b["content"]);
          if (b["is_error"]) out = "[error] " + out;
          const key = str(b["tool_use_id"]) ?? "";
          const i = pending.get(key);
          if (i !== void 0) {
            pending.delete(key);
            put(turns[i], "output", out, OL);
            turns[i].outRef = ref;
          } else {
            turns.push(put({ role: "TOOL", ts, tool: "result", text: "", ref }, "output", out, OL));
          }
        }
        return;
      }
      let text = blockText(content);
      if (!pyStrip(text)) return;
      let role = "USER";
      const origin = o["origin"];
      const originKind = isRec(origin) ? origin["kind"] : origin === void 0 || origin === null ? void 0 : null;
      if (o["isMeta"] || o["isCompactSummary"] || INJECT_RE.test(text) || text.startsWith("[Request interrupted") || originKind !== void 0 && originKind !== null && originKind !== "human") role = "SYSTEM";
      if (o["isCompactSummary"]) text = "[compaction summary] " + text;
      turns.push(put({ role, ts, text: "", ref }, "text", text, TL));
    } else {
      if (msg["model"] === "<synthetic>" && !content) return;
      const mid = str(msg["id"]);
      const blocks = Array.isArray(content) ? content : [{ type: "text", text: content || "" }];
      for (const b of blocks) {
        if (!isRec(b)) continue;
        const t = b["type"];
        const bt = typeof b["text"] === "string" ? b["text"] : "";
        if (t === "text" && pyStrip(bt)) {
          const last = turns[turns.length - 1];
          if (last && last.role === "ASSISTANT" && mid && last.mid === mid) {
            const n0 = last.textLen ?? cpLen(last.text);
            put(last, "text", last.text + "\n" + bt, TL);
            last.textLen = n0 + 1 + cpLen(bt);
          } else {
            turns.push(put({ role: "ASSISTANT", ts, ref, mid, text: "" }, "text", bt, TL));
          }
        } else if (t === "tool_use" || t === "server_tool_use") {
          const name = str(b["name"]) ?? "tool";
          turns.push(put({ role: "TOOL", ts, tool: name, output: null, ref, text: "" }, "text", toolInputSummary(name, b["input"]), TL));
          if (b["id"]) pending.set(pyStr(b["id"]), turns.length - 1);
        }
      }
    }
  });
  if (!s.id) s.id = path4.basename(file, ".jsonl");
  s.title = s.title || aiTitle;
  for (const t of turns) delete t.mid;
  return s;
}
var CODEX_INJECT = /^\s*(<(recommended_plugins|environment_context|user_instructions|INSTRUCTIONS|in-app-browser-context|turn_aborted|user_shell_command|skill|subagent_notification|permissions)|# AGENTS\.md instructions|## My request for Codex:)/;
var DATA_URL = /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{100,}/g;
function codexContentText(c) {
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  const out = [];
  for (const b of c) {
    if (!isRec(b)) continue;
    const t = b["type"];
    if (t === "input_text" || t === "output_text" || t === "text") out.push(str(b["text"]) ?? "");
    else if (t === "input_image" || t === "image") out.push("[image]");
  }
  return out.join("\n");
}
function outText(o) {
  if (typeof o === "string") {
    try {
      const j = JSON.parse(o);
      if (isRec(j) && "output" in j) return pyStr(j["output"]);
      if (Array.isArray(j)) return codexContentText(j);
    } catch {
    }
    return o;
  }
  if (Array.isArray(o)) return codexContentText(o);
  if (isRec(o)) return pyStr(o["output"] ?? o["content"] ?? pyDumps(o).slice(0, 4e3));
  return pyStr(o);
}
function parseCodex(file, lim = {}) {
  const TL = lim.text ?? TEXT_LIM, OL = lim.output ?? OUT_LIM;
  const s = { harness: "codex", id: "", project: null, title: null, start: null, end: null, parent: null, parentKind: null, sources: [file], turns: [] };
  let hasRespUser = false;
  let ri = 0, prev = null, startI = 0, burstDone = false;
  forEachRecord(file, (o) => {
    if (!isRec(o)) return;
    const typ = o["type"];
    const p = isRec(o["payload"]) ? o["payload"] : {};
    if (typ === "session_meta") {
      if (!s.id) {
        s.id = str(p["id"]) || str(p["session_id"]) || "";
        s.project = str(p["cwd"]);
        const src = p["source"];
        if (p["forked_from_id"]) {
          s.parent = pyStr(p["forked_from_id"]);
          s.parentKind = "fork";
        } else if (isRec(src) && isRec(src["subagent"])) {
          const sp = src["subagent"]["thread_spawn"];
          if (isRec(sp) && sp["parent_thread_id"]) {
            s.parent = pyStr(sp["parent_thread_id"]);
            s.parentKind = "subagent";
          } else s.parentKind = "subagent:" + Object.entries(src["subagent"]).map(([k, v]) => `${k}=${pyStr(v)}`).join(",");
        }
        if (p["parent_thread_id"] && !s.parent) {
          s.parent = pyStr(p["parent_thread_id"]);
          s.parentKind = "subagent";
        }
        if (isRec(p["history_base"]) && !s.parent) {
          const tid = p["history_base"]["thread_id"];
          s.parent = tid === void 0 || tid === null ? null : pyStr(tid);
          s.parentKind = "rewind";
        }
      }
      return;
    }
    if (typ === "response_item" && p["type"] === "message" && p["role"] === "user") hasRespUser = true;
    if (!burstDone) {
      const e = epoch(isoTs(o["timestamp"]) || "");
      if (prev !== null && e !== null && e - prev > 1) {
        startI = ri > 3 ? ri : 0;
        burstDone = true;
      }
      if (e !== null) prev = e;
    }
    ri++;
  });
  if (!s.id) return null;
  if (!(s.parent && (s.parentKind === "fork" || s.parentKind === "subagent"))) startI = 0;
  const turns = s.turns;
  const pending = /* @__PURE__ */ new Map();
  ri = -1;
  forEachRecord(file, (o, n) => {
    if (!isRec(o) || o["type"] === "session_meta") return;
    ri++;
    if (ri < startI) return;
    const typ = o["type"];
    const p = isRec(o["payload"]) ? o["payload"] : {};
    const ts = isoTs(o["timestamp"]);
    const ref = `${file}:${n}`;
    if (ts && (typ === "response_item" || typ === "event_msg")) {
      s.start = s.start || ts;
      s.end = ts;
    }
    if (typ === "response_item") {
      const pt = p["type"];
      if (pt === "message") {
        const role = p["role"];
        const text = codexContentText(p["content"]).replace(DATA_URL, "[image]");
        if (!pyStrip(text)) return;
        if (role === "assistant") turns.push(put({ role: "ASSISTANT", ts, ref, text: "" }, "text", text, TL));
        else if (role === "user") {
          let meta = p["internal_chat_message_metadata_passthrough"] ?? {};
          if (typeof meta === "string") {
            try {
              meta = JSON.parse(meta);
            } catch {
              meta = {};
            }
          }
          const kinds = isRec(meta) ? meta["content_item_kinds"] : void 0;
          const known2 = kinds !== void 0 && kinds !== null;
          const injected = known2 && !(Array.isArray(kinds) ? kinds.includes("user.text") : typeof kinds === "string" ? kinds.includes("user.text") : isRec(kinds) && "user.text" in kinds) || !known2 && CODEX_INJECT.test(text);
          turns.push(put({ role: injected ? "SYSTEM" : "USER", ts, ref, text: "" }, "text", text, TL));
        }
      } else if (pt === "function_call" || pt === "custom_tool_call" || pt === "local_shell_call" || pt === "web_search_call" || pt === "tool_search_call") {
        const name = str(p["name"]) || pyStr(pt);
        let arg = pt === "function_call" ? p["arguments"] : p["input"] || p["action"];
        if (typeof arg === "string") {
          try {
            const j = JSON.parse(arg);
            if (isRec(j)) arg = j["cmd"] || j["command"] || j;
          } catch {
          }
        }
        if (Array.isArray(arg)) arg = arg.map(pyStr).join(" ");
        if (typeof arg !== "string") arg = pyDumps(arg);
        turns.push(put({ role: "TOOL", ts, tool: name, output: null, ref, text: "" }, "text", arg.replace(DATA_URL, "[image]"), TL));
        if (p["call_id"]) pending.set(pyStr(p["call_id"]), turns.length - 1);
      } else if (pt === "function_call_output" || pt === "custom_tool_call_output" || pt === "tool_search_output") {
        const key = pyStr(p["call_id"]);
        const i = pending.get(key);
        if (i !== void 0) {
          pending.delete(key);
          put(turns[i], "output", outText(p["output"]).replace(DATA_URL, "[image]"), OL);
          turns[i].outRef = ref;
        }
      }
    } else if (typ === "event_msg" && !hasRespUser) {
      const pt = p["type"];
      if (pt === "user_message" && p["message"]) turns.push(put({ role: "USER", ts, ref, text: "" }, "text", pyStr(p["message"]), TL));
      else if (pt === "agent_message" && p["message"]) turns.push(put({ role: "ASSISTANT", ts, ref, text: "" }, "text", pyStr(p["message"]), TL));
    }
  });
  return s;
}
function parsePi(file) {
  const s = { harness: "pi", id: "", project: null, title: null, start: null, end: null, parent: null, parentKind: null, sources: [file], turns: [] };
  const entries = [];
  const byId = /* @__PURE__ */ new Map();
  forEachRecord(file, (o, n) => {
    if (!isRec(o)) return;
    if (o["type"] === "session") {
      s.id = str(o["id"]) ?? "";
      s.project = str(o["cwd"]);
      if (o["parentSession"]) {
        s.parent = pyStr(o["parentSession"]);
        s.parentKind = "fork";
      }
      return;
    }
    if (o["type"] === "session_info" && "name" in o) s.title = str(o["name"]) || null;
    o["_n"] = n;
    entries.push(o);
    if (o["id"]) byId.set(pyStr(o["id"]), o);
  });
  if (!s.id) {
    const parts2 = path4.basename(file, ".jsonl").split("_");
    s.id = parts2[parts2.length - 1] ?? "";
  }
  let chain = entries;
  if (entries.length && entries.some((e) => "parentId" in e)) {
    chain = [];
    let cur = entries[entries.length - 1];
    let guard = 0;
    while (cur !== void 0 && guard < 1e6) {
      chain.push(cur);
      const pid = cur["parentId"];
      cur = pid === void 0 || pid === null ? void 0 : byId.get(pyStr(pid));
      guard++;
    }
    chain.reverse();
  }
  const pending = /* @__PURE__ */ new Map();
  for (const e of chain) {
    if (e["type"] !== "message") continue;
    const m = isRec(e["message"]) ? e["message"] : {};
    const ts = isoTs(e["timestamp"] ?? m["timestamp"]);
    if (ts) {
      s.start = s.start || ts;
      s.end = ts;
    }
    const ref = `${file}:${String(e["_n"])}`;
    const role = m["role"];
    const content = m["content"];
    if (role === "user") {
      const t = typeof content === "string" ? content : blockText(content);
      if (pyStrip(t)) s.turns.push({ role: INJECT_RE.test(t) ? "SYSTEM" : "USER", ts, text: t, ref });
    } else if (role === "assistant") {
      const blocks = Array.isArray(content) ? content : [{ type: "text", text: content || "" }];
      for (const b of blocks) {
        if (!isRec(b)) continue;
        const bt = typeof b["text"] === "string" ? b["text"] : "";
        if (b["type"] === "text" && pyStrip(bt)) s.turns.push({ role: "ASSISTANT", ts, text: bt, ref });
        else if (b["type"] === "toolCall" || b["type"] === "tool_use") {
          const name = str(b["name"]) ?? "tool";
          s.turns.push({ role: "TOOL", ts, tool: name, text: toolInputSummary(name, b["arguments"] || b["input"]), output: null, ref });
          pending.set(pyStr(b["id"]), s.turns.length - 1);
        }
      }
    } else if (role === "toolResult" || role === "tool") {
      const out = typeof content === "string" ? content : blockText(content);
      const key = pyStr(m["toolCallId"]);
      const i = pending.get(key);
      if (i !== void 0) {
        pending.delete(key);
        s.turns[i].output = out;
        s.turns[i].outRef = ref;
      }
    }
  }
  return s;
}
function shrink(s, lim) {
  for (const t of s.turns) {
    for (const [k, l] of [["text", lim.text ?? TEXT_LIM], ["output", lim.output ?? OUT_LIM]]) {
      const v = k === "text" ? t.text : t.output;
      if (typeof v !== "string") continue;
      const n = cpLen(v);
      if (k === "text") t.textLen ??= n;
      else t.outputLen ??= n;
      if (n > l + 16) {
        const capped = cpSlice(v, 0, Math.floor(l * 2 / 3)) + "\n[...]\n" + cpSlice(v, -Math.ceil(l / 3));
        if (k === "text") t.text = capped;
        else t.output = capped;
      }
    }
  }
  return s;
}
function readSession(file, harness, subParent, lim = {}, sessionId) {
  if (harness === "claude") return parseClaude(file, subParent, lim);
  if (harness === "codex") return parseCodex(file, lim);
  if (harness === "grok") {
    const session = readGrokBuild(file, subParent, true, lim.text);
    if (!session) return null;
    const hasInherited = session.turns.some((t) => t.inherited);
    session.turns = session.turns.filter((t) => !t.inherited);
    if (hasInherited && session.parentKind === "fork") {
      session.title = session.turns.find((t) => t.role === "USER")?.text.slice(0, 200) ?? session.title;
    }
    return shrink(session, lim);
  }
  if (harness === "grok-cli" && sessionId) {
    let session = null;
    readGrokCli(file, (s) => {
      if (!s.excluded) session = shrink(s, lim);
    }, { sessionId });
    return session;
  }
  if (harness === "pi") return shrink(parsePi(file), lim);
  return null;
}

// packages/core/src/records/format.ts
function scrubbed(raw, len) {
  const v = scrub(raw);
  const n = len ?? cpLen(raw);
  return { v, len: v === raw ? n : n - cpLen(raw) + cpLen(v) };
}
var CAP = { USER: 6e3, ASSISTANT: 8e3, SYSTEM: 300, TOOL_IN: 600, TOOL_OUT_WHOLE: 4e3, TOOL_OUT_HEAD: 2e3, TOOL_OUT_TAIL: 1e3 };
var SIDECAR_CAP = 2e4;
var capOf = (role) => role === "USER" ? CAP.USER : role === "ASSISTANT" ? CAP.ASSISTANT : role === "SYSTEM" ? CAP.SYSTEM : 6e3;
function recTurn(t, sidecar = false) {
  if (t.role === "TOOL") {
    let inp = pyStrip(scrub(t.text || ""));
    const inLen = cpLen(inp);
    if (inLen > CAP.TOOL_IN) inp = cpSlice(inp, 0, CAP.TOOL_IN) + ` \u2026[+${inLen - CAP.TOOL_IN} chars]`;
    const r = { role: "TOOL", ts: t.ts, tool: t.tool ?? "", text: inp, out: null };
    if (t.output) {
      const sc2 = scrubbed(t.output, t.outputLen);
      let o = pyStrip(sc2.v);
      const total = sc2.len;
      if (total > CAP.TOOL_OUT_WHOLE) {
        if (sidecar) {
          const n2 = cpLen(o);
          r.full = n2 > SIDECAR_CAP ? cpSlice(o, 0, SIDECAR_CAP) + ` \u2026[+${n2 - SIDECAR_CAP} chars]` : o;
        }
        o = cpSlice(o, 0, CAP.TOOL_OUT_HEAD) + `
\u2026[${total - CAP.TOOL_OUT_HEAD - CAP.TOOL_OUT_TAIL} chars cut; full output: ${t.outRef ?? t.ref}]\u2026
` + cpSlice(o, -CAP.TOOL_OUT_TAIL);
      }
      r.out = o;
    }
    return r;
  }
  const sc = scrubbed(t.text || "", t.textLen);
  let text = pyStrip(sc.v);
  const cap = capOf(t.role);
  const n = cpLen(text);
  if (n > cap) text = cpSlice(text, 0, cap) + ` \u2026[+${(t.textLen === void 0 ? n : sc.len) - cap} chars; raw: ${t.ref}]`;
  return { role: t.role, ts: t.ts, text };
}
function recSession(s, sidecar = false) {
  return {
    harness: s.harness,
    id: s.id,
    project: s.project,
    title: scrub(s.title),
    start: s.start,
    end: s.end,
    parent: s.parent,
    parentKind: s.parentKind,
    turns: s.turns.map((t) => recTurn(t, sidecar))
  };
}

// packages/core/src/records/deleg.ts
import { createHash as createHash4 } from "node:crypto";
var PREFIX2 = /^\s*Act as the [\w -]{1,40}? sub-agent for this task\.\s*/i;
var FIRST_USERS = 3;
function delegKey(task) {
  return createHash4("sha1").update(task.replace(/\s+/g, " ").trim().slice(0, 400)).digest("hex").slice(0, 16);
}
function field(input, name) {
  try {
    const j = JSON.parse(input);
    if (j && typeof j === "object" && typeof j[name] === "string") return j[name];
  } catch {
  }
  const m = new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`).exec(input);
  if (!m) return null;
  try {
    return JSON.parse(`"${m[1]}"`);
  } catch {
    return null;
  }
}
function delegOf(s) {
  const d = {};
  let users = 0;
  for (const t of s.turns) {
    if (t.role === "USER" && users < FIRST_USERS) {
      users++;
      if (!d.task && PREFIX2.test(t.text)) d.task = delegKey(t.text.replace(PREFIX2, ""));
    } else if (t.role === "TOOL" && /delegate_task$/.test(t.tool ?? "")) {
      const task = field(t.text, "task");
      if (task) (d.calls ??= []).push([delegKey(task), t.ts, field(t.text, "title")]);
    }
  }
  return d.task || d.calls ? d : void 0;
}

// packages/core/src/records/refs.ts
var ID = /(?<![0-9a-f])([0-9a-f]{8})(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?(?![0-9a-f])/gi;
var MAX_REFS = 300;
function refsOf(s) {
  const out = /* @__PURE__ */ new Set();
  for (const t of s.turns) {
    if (t.role !== "USER" && t.role !== "ASSISTANT") continue;
    for (const m of t.text.matchAll(ID)) {
      out.add(m[1].toLowerCase());
      if (out.size >= MAX_REFS) return [...out];
    }
  }
  return out.size ? [...out] : void 0;
}

// packages/core/src/records/worker.ts
function parseJob(job) {
  try {
    const harness = job.harness === "auto" ? "codex" : job.harness;
    const lim = job.sidecar ? { output: 3e4 } : {};
    const s = readSession(job.file, harness, job.sub, lim);
    if (!s || !s.id) return { file: job.file, status: "none" };
    if (s.excluded) return { file: job.file, status: "excluded", id: s.id };
    return { file: job.file, status: "ok", session: recSession(s, job.sidecar), deleg: delegOf(s), refs: refsOf(s) };
  } catch (e) {
    return { file: job.file, status: "err", err: `${job.file}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) };
  }
}
function runRecordsWorker() {
  if (!parentPort) return;
  const port = parentPort;
  port.on("message", (job) => port.postMessage(parseJob(job)));
}

// packages/cli/src/records-worker.ts
runRecordsWorker();
//# sourceMappingURL=records-worker.js.map
