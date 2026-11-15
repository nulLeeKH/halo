import { DateTime } from 'luxon';
import type { DisplayEvent, Holiday } from './types.js';
export function eventsForDay(events: DisplayEvent[], date: DateTime, now: DateTime): DisplayEvent[] {
  const start = date.startOf('day').toMillis(), end = date.startOf('day').plus({ days: 1 }).toMillis();
  return events.filter(e => {
    const s = Date.parse(e.start), t = Date.parse(e.end);
    return s < end && t > start && t > now.toMillis();
  }).sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start) || a.title.localeCompare(b.title));
}
export function nextAgendaDay(events: DisplayEvent[], now: DateTime, days = 30): { date: DateTime; events: DisplayEvent[]; found: boolean } {
  for (let offset = 1; offset <= days; offset++) {
    const date = now.startOf('day').plus({ days: offset });
    const items = eventsForDay(events, date, now);
    if (items.length) return { date, events: items, found: true };
  }
  return { date: now.startOf('day').plus({ days: 1 }), events: [], found: false };
}
export function monthCells(now: DateTime, weekStart: 'sunday' | 'monday', holidays: Holiday[], events: DisplayEvent[]) {
  const first = now.startOf('month');
  const offset = weekStart === 'sunday' ? first.weekday % 7 : first.weekday - 1;
  const length = Math.ceil((offset + first.daysInMonth!) / 7) * 7;
  return Array.from({ length }, (_, i) => {
    const date = first.minus({ days: offset }).plus({ days: i }); const key = date.toISODate()!;
    return { date, key, outside: date.month !== now.month, today: key === now.toISODate(), holiday: holidays.filter(h => h.date === key).map(h => h.name).join(' · '),
      colors: [...new Set(events.filter(e => Date.parse(e.start) < date.plus({ days: 1 }).toMillis() && Date.parse(e.end) > date.toMillis()).map(e => e.color))] };
  });
}
export function eventTime(event: DisplayEvent, date: DateTime, locale: string): string {
  if (event.allDay) return locale === 'ko-KR' ? '종일' : 'All day';
  const start = DateTime.fromISO(event.start, { zone: date.zone }), end = DateTime.fromISO(event.end, { zone: date.zone });
  const endDay = end.toISODate() !== date.toISODate() ? (locale === 'ko-KR' ? `${end.toFormat('M/d')} ` : `${end.toFormat('LLL d')} `) : '';
  const startDay = start.toISODate() !== date.toISODate() ? `${start.toFormat('M/d')} ` : '';
  return `${startDay}${start.toFormat('HH:mm')} - ${endDay}${end.toFormat('HH:mm')}`;
}
