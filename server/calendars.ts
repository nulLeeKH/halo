import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import type { DisplayEvent } from '../shared/types.js';
export function expandCalendar(raw: string, source: { name: string; color: string }, timezone: string, from: string, to: string): Promise<DisplayEvent[]> {
  return new Promise((resolve, reject) => {
    const compiled = new URL('./calendar-worker.js', import.meta.url);
    const worker = existsSync(compiled)
      ? new Worker(compiled, { workerData: { raw, source, timezone, from, to }, resourceLimits: { maxOldGenerationSizeMb: 96 } })
      : new Worker(new URL('./calendar-worker.ts', import.meta.url), { workerData: { raw, source, timezone, from, to }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: 96 } });
    const timer = setTimeout(() => { void worker.terminate(); reject(new Error('Calendar processing timeout')); }, 8000);
    worker.once('message', (value: { error?: string; events: DisplayEvent[] }) => { clearTimeout(timer); void worker.terminate(); if (value.error) reject(new Error(value.error)); else resolve(value.events); });
    worker.once('error', e => { clearTimeout(timer); reject(e); });
    worker.once('exit', code => { clearTimeout(timer); if (code !== 0) reject(new Error('Calendar worker exited')); });
  });
}
