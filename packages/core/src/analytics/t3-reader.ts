/**
 * T3 Code's database can be gigabytes of scattered pages, and its private copy starts with a cold page
 * cache. Reading it on a thread of its own lets the other harnesses show up at once; without a worker
 * entry (tests, unusual installs) the same code runs inline.
 */
import {Worker, parentPort} from 'node:worker_threads';
import {readT3Catalog, readT3Transcripts, T3Snapshots, type T3Catalog, type T3Session, type T3ThreadStates} from '../sources/t3code.js';
import {t3Facts} from './t3code-facts.js';
import {stripText, type SourceFacts} from './extract.js';

export interface T3FactsResult {facts: SourceFacts[]; gaps: string[]}
export interface T3Reader {
  catalog(files: readonly string[], known?: T3ThreadStates): Promise<T3Catalog>;
  facts(sessions: readonly T3Session[], timezone: string): Promise<T3FactsResult>;
  /** Removes the private database copies. */
  close(): Promise<void>;
}
type Request = {op: 'catalog'; files: readonly string[]; known?: T3ThreadStates} | {op: 'facts'; sessions: readonly T3Session[]; timezone: string} | {op: 'close'};

function readFacts(sessions: readonly T3Session[], timezone: string, snapshots: T3Snapshots): T3FactsResult {
  const facts: SourceFacts[] = [];
  const gaps = readT3Transcripts(sessions, (s, transcript) => {
    const f = t3Facts(s, transcript, timezone);
    if (f) facts.push(stripText(f));
  }, 'names', snapshots);
  return {facts, gaps};
}

export function inlineT3Reader(maxBytes?: number): T3Reader {
  const snapshots = new T3Snapshots(maxBytes);
  return {
    async catalog(files, known) { return readT3Catalog(files, snapshots, known); },
    async facts(sessions, timezone) { return readFacts(sessions, timezone, snapshots); },
    async close() { snapshots.close(); },
  };
}

export const T3_WORKER = 'slopie-t3-reader';

export function workerT3Reader(entry: URL | string, maxBytes?: number): T3Reader {
  let worker: Worker | null = null, fallback: T3Reader | null = null, closed = false, last = 0;
  const inline = () => fallback ??= inlineT3Reader(maxBytes);
  const ask = <T>(request: Request): Promise<T> => new Promise((resolve, reject) => {
    const w = worker ??= new Worker(entry, {workerData: {role: T3_WORKER, maxBytes}, stdout: false, stderr: false});
    const done = (settle: () => void) => { w.off('message', onMessage); w.off('error', onError); w.off('exit', onExit); settle(); };
    const id = ++last;
    const onMessage = (message: {id: number; value?: T; error?: string}) => {
      if (message.id === id) done(() => message.error ? reject(new Error(message.error)) : resolve(message.value as T));
    };
    const onError = (error: Error) => done(() => { worker = null; reject(error); });
    const onExit = () => onError(new Error('t3_reader_exited'));
    w.on('message', onMessage);
    w.on('error', onError);
    w.on('exit', onExit);
    w.postMessage({...request, id});
  });
  // A lost thread must not lose the source: the same read runs here instead.
  const either = async <T>(request: Request, local: (reader: T3Reader) => Promise<T>): Promise<T> => {
    if (fallback) return local(fallback);
    try { return await ask<T>(request); } catch (error) { if (closed) throw error; return local(inline()); }
  };
  return {
    catalog: (files, known) => either({op: 'catalog', files, known}, r => r.catalog(files, known)),
    facts: (sessions, timezone) => either({op: 'facts', sessions, timezone}, r => r.facts(sessions, timezone)),
    async close() {
      if (closed) return;
      closed = true;
      const w = worker;
      if (w) {
        // The thread deletes its own database copy; a busy query is given a moment to finish first.
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([ask({op: 'close'}).catch(() => {}), new Promise(resolve => { timer = setTimeout(resolve, 3000); timer.unref(); })]);
        clearTimeout(timer);
        worker = null;
        await w.terminate().catch(() => 0);
      }
      await fallback?.close();
    },
  };
}

/** Worker entry point. */
export function runT3Worker(maxBytes?: number): void {
  if (!parentPort) throw new Error('t3_worker_requires_parent');
  const port = parentPort, snapshots = new T3Snapshots(maxBytes);
  port.on('message', ({id, ...request}: Request & {id: number}) => {
    const reply = (message: object) => port.postMessage({id, ...message});
    try {
      if (request.op === 'catalog') reply({value: readT3Catalog(request.files, snapshots, request.known)});
      else if (request.op === 'facts') reply({value: readFacts(request.sessions, request.timezone, snapshots)});
      else { snapshots.close(); reply({}); }
    } catch (error) { reply({error: error instanceof Error && error.message ? error.message : 't3_reader_failed'}); }
  });
}
