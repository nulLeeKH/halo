import { parentPort, workerData } from 'node:worker_threads';
import { parseCalendar } from './ics.js';
try { parentPort!.postMessage({ events: parseCalendar(workerData.raw, workerData.source, workerData.timezone, workerData.from, workerData.to) }); }
catch { parentPort!.postMessage({ error: '일정 데이터를 읽을 수 없습니다' }); }
