import { afterEach, describe, expect, it, vi } from 'vitest';import {spawnSync} from 'node:child_process';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {openDatabase} from '../packages/core/src/sqlite-driver.js';
/** A WAL-mode SQLite store shaped like the 1.8 archive's sync_state table (the store itself is gone in 1.9). */
function open({file}:{file:string}){const db=openDatabase(file);db.exec("PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS sync_state(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)");return db;}
import {openAuditSqliteSnapshot, sweepAbandonedSnapshots} from '../packages/core/src/audit-sqlite.js';
import {describeStore} from '../packages/core/src/adapters/opencode.js';
const dirs:string[]=[];afterEach(()=>dirs.splice(0).forEach(d=>fs.rmSync(d,{recursive:true,force:true})));
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audit-sqlite-snapshot-'));dirs.push(dir);return {dir,file:path.join(dir,'potsherd.db')};}
function inventory(dir:string){return Object.fromEntries(fs.readdirSync(dir).sort().map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(dir,n))).digest('hex')]));}
describe('frozen audit SQLite checkpoint',()=>{
  it('uses identity-only progress checks without overlooking same-size restored-mtime edits or live journals',()=>{
    const {file}=fixture(),writer=open({file});writer.close();const snapshot=openAuditSqliteSnapshot(file);
    try{snapshot.assertIdentityCurrent();const before=fs.statSync(file),bytes=fs.readFileSync(file);bytes[bytes.length-1]=bytes[bytes.length-1]!^1;fs.writeFileSync(file,bytes);fs.utimesSync(file,before.atime,before.mtime);expect(()=>snapshot.assertIdentityCurrent()).toThrow('stale');expect(()=>snapshot.assertCurrent()).toThrow('stale');}finally{snapshot.db.close();}
    const other=fixture(),db=open({file:other.file});db.close();const current=openAuditSqliteSnapshot(other.file);try{fs.writeFileSync(other.file+'-wal','synthetic-live-journal');expect(()=>current.assertIdentityCurrent()).toThrow('wal_index_unavailable');expect(()=>current.assertCurrent()).toThrow('wal_index_unavailable');}finally{current.db.close();}
  });
  it('reads a checkpointed WAL-mode store without new or changed files and blocks snapshot writes',()=>{
    const {dir,file}=fixture(),writer=open({file});writer.exec("CREATE TABLE audit_fixture(value TEXT);INSERT INTO audit_fixture VALUES('checkpoint')");writer.close();
    const before=inventory(dir),snapshot=openAuditSqliteSnapshot(file);
    try{expect(snapshot.db.prepare('SELECT value FROM audit_fixture').get()).toEqual({value:'checkpoint'});expect(()=>snapshot.db.exec("INSERT INTO audit_fixture VALUES('blocked')")).toThrow();snapshot.assertCurrent();}finally{snapshot.db.close();}
    expect(inventory(dir)).toEqual(before);
  });
  it('reads committed live WAL rows without touching source support files',()=>{
    const {dir,file}=fixture(),writer=open({file});try{writer.exec("CREATE TABLE audit_fixture(value TEXT);INSERT INTO audit_fixture VALUES('checkpoint')");writer.pragma('wal_checkpoint(TRUNCATE)');writer.exec("INSERT INTO audit_fixture VALUES('live')");const before=inventory(dir);const snapshot=openAuditSqliteSnapshot(file);try{expect(snapshot.db.prepare('SELECT value FROM audit_fixture ORDER BY rowid').all()).toEqual([{value:'checkpoint'},{value:'live'}]);snapshot.assertCurrent();}finally{snapshot.db.close();}expect(inventory(dir)).toEqual(before);}finally{writer.close();}
  });
  it('invalidates a frozen policy snapshot after a committed source edit',()=>{
    const {file}=fixture(),writer=open({file});writer.close();const snapshot=openAuditSqliteSnapshot(file);try{const changed=open({file});changed.exec("INSERT INTO sync_state(key,value,updated_at) VALUES('audit-fixture','changed','2026-10-01T00:00:00Z')");changed.close();expect(()=>snapshot.assertCurrent()).toThrow('audit_sqlite_snapshot_stale');}finally{snapshot.db.close();}
  });
  it('rejects a database larger than the explicit allocation cap before opening a reader',()=>{
    const {dir,file}=fixture(),writer=open({file});writer.close();const before=inventory(dir);expect(()=>openAuditSqliteSnapshot(file,100)).toThrow('audit_sqlite_snapshot_byte_limit');expect(inventory(dir)).toEqual(before);
  });
  it('reuses a supplied frozen OpenCode reader without reopening or closing the source',()=>{
    const {dir,file}=fixture(),writer=open({file});writer.exec('CREATE TABLE session(id TEXT,directory TEXT);CREATE TABLE message(id TEXT,session_id TEXT,role TEXT,content TEXT)');writer.close();const before=inventory(dir),snapshot=openAuditSqliteSnapshot(file);try{expect(describeStore(file,snapshot.db).ok).toBe(true);expect(snapshot.db.prepare('SELECT count(*) n FROM session').get()).toEqual({n:0});snapshot.assertCurrent();}finally{snapshot.db.close();}expect(inventory(dir)).toEqual(before);
  });
});

describe('point-in-time copies',()=>{
 it('never read the database itself back: only its header',()=>{
  const {file}=fixture(),writer=open({file});writer.exec('CREATE TABLE filler(v TEXT)');const add=writer.prepare('INSERT INTO filler VALUES(?)');
  writer.transaction(()=>{for(let i=0;i<2000;i++)add.run('synthetic '.repeat(200));})();writer.close();
  const size=fs.statSync(file).size,read=vi.spyOn(fs,'readSync'),snapshot=openAuditSqliteSnapshot(file,undefined,{pointInTime:true});
  const bytes=read.mock.results.reduce((n,r)=>n+Number(r.value),0);read.mockRestore();
  try{expect(size).toBeGreaterThan(3_000_000);expect(snapshot.db.prepare('SELECT count(*) n FROM filler').get()).toEqual({n:2000});snapshot.assertCurrent();
   // Only file systems with clones can avoid the first copy.
   if(process.platform==='darwin')expect(bytes).toBeLessThan(10_000);else expect(bytes).toBeLessThan(size+10_000);
  }finally{snapshot.db.close();}
 });
 it('keeps unrelated contents even under a dead snapshot prefix',()=>{
  const {dir}=fixture(),dead=spawnSync(process.execPath,['-e','']).pid;
  const other=path.join(dir,`slopie-audit-sqlite-p${dead}-backup`);
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other,'notes.txt'),'keep');
  expect(sweepAbandonedSnapshots(dir)).toBe(0);
  expect(fs.readFileSync(path.join(other,'notes.txt'),'utf8')).toBe('keep');
 });
 it('left by a killed run are removed by the next one; a running owner and other folders are kept',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'audit-sweep-'));
  try{const dead=spawnSync(process.execPath,['-e','']).pid,make=(name:string)=>{fs.mkdirSync(path.join(root,name));fs.writeFileSync(path.join(root,name,'snapshot.db'),'synthetic');};
   make(`slopie-audit-sqlite-p${dead}-abc`);make(`slopie-audit-sqlite-p${process.pid}-abc`);make(`slopie-audit-sqlite-p${process.ppid}-abc`);make('slopie-audit-sqlite-legacy');make('unrelated');
   expect(sweepAbandonedSnapshots(root)).toBe(1);expect(fs.readdirSync(root).sort()).toEqual([`slopie-audit-sqlite-p${process.pid}-abc`,`slopie-audit-sqlite-p${process.ppid}-abc`,'slopie-audit-sqlite-legacy','unrelated'].sort());
  }finally{fs.rmSync(root,{recursive:true,force:true});}
 });
});
