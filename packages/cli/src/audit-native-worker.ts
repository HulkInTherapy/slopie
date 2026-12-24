import {workerData} from 'node:worker_threads';
import {runScanWorker} from '../../core/src/analytics/scan-pool.js';
import {runT3Worker, T3_WORKER} from '../../core/src/analytics/t3-reader.js';
if (workerData?.role === T3_WORKER) runT3Worker(workerData.maxBytes);
else runScanWorker();
