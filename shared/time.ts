import { DateTime } from 'luxon';
export interface Interval { unit: 'second' | 'minute' | 'hour' | 'day' | 'month'; every: number }
export function slotAt(now: DateTime, interval: Interval): { start: DateTime; end: DateTime } {
  const { unit, every } = interval;
  let start: DateTime;
  if (unit === 'month') start = now.startOf('year').plus({ months: Math.floor((now.month - 1) / every) * every });
  else if (unit === 'day') {
    const anchor = DateTime.fromObject({ year: 1970, month: 1, day: 1 }, { zone: now.zone });
    start = anchor.plus({ days: Math.floor(now.startOf('day').diff(anchor, 'days').days / every) * every });
  } else {
    start = now.startOf(unit).set({ [unit]: Math.floor(now[unit] / every) * every });
  }
  const end = unit === 'hour'
    ? start.hour + every >= 24 ? start.startOf('day').plus({ days: 1 }) : start.set({ hour: start.hour + every })
    : start.plus({ [unit]: every });
  return { start, end };
}
export function hash32(value: string): number {
  let h = 2166136261;
  for (const c of value) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b); return (h ^ (h >>> 16)) >>> 0;
}
export function photoIndex(timestamp: number, count: number, seed: string, sequential = false): number {
  if (!count) return -1;
  return sequential ? ((timestamp % count) + count) % count : hash32(`${seed}:${timestamp}`) % count;
}
export function dayKey(value: Date | string, timezone: string): string {
  return (typeof value === 'string' ? DateTime.fromISO(value, { zone: timezone }) : DateTime.fromJSDate(value, { zone: timezone })).toISODate()!;
}
