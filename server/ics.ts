import ical from 'node-ical';
import { DateTime } from 'luxon';
import type { DisplayEvent } from '../shared/types.js';
interface Source { name: string; color: string }
function text(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 1000);
  if (value && typeof value === 'object' && 'val' in value) return String(value.val).slice(0, 1000);
  return '';
}
export function parseCalendar(raw: string, source: Source, timezone: string, fromISO: string, toISO: string): DisplayEvent[] {
  if (!/^BEGIN:VCALENDAR\s*$/m.test(raw.replace(/\r/g, '')) || !/END:VCALENDAR/.test(raw)) throw new Error('Not an iCalendar document');
  const unfolded = raw.replace(/\r?\n[ \t]/g, '');
  const declaredZone = unfolded.match(/^X-WR-TIMEZONE:(.+)$/m)?.[1].trim();
  let floatingZone = timezone;
  if (declaredZone && DateTime.now().setZone(declaredZone).isValid) floatingZone = declaredZone;
  const normalized = unfolded.replace(/^(DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE):(\d{8}T\d{6}(?:,\d{8}T\d{6})*)\r?$/gm, `$1;TZID=${floatingZone}:$2`);
  const parsed = ical.sync.parseICS(normalized);
  const from = DateTime.fromISO(fromISO, { zone: timezone }), to = DateTime.fromISO(toISO, { zone: timezone });
  const result: DisplayEvent[] = [];
  for (const event of Object.values(parsed)) {
    if (!event || event.type !== 'VEVENT' || event.status === 'CANCELLED' || !event.start) continue;
    const instances = ical.expandRecurringEvent(event, { from: from.minus({ days: 2 }).toJSDate(), to: to.plus({ days: 2 }).toJSDate(), expandOngoing: true });
    for (const instance of instances) {
      if (instance.event.status === 'CANCELLED') continue;
      let start = DateTime.fromJSDate(instance.start, { zone: timezone }), end = DateTime.fromJSDate(instance.end, { zone: timezone });
      if (instance.isFullDay) {
        // Untagged VALUE=DATE values are represented using the parser's local zone.
        // Preserve the calendar date, then anchor it at midnight in the display zone.
        start = DateTime.fromISO(DateTime.fromJSDate(instance.start, { zone: instance.start.tz || 'local' }).toISODate()!, { zone: timezone });
        end = DateTime.fromISO(DateTime.fromJSDate(instance.end, { zone: instance.end.tz || instance.start.tz || 'local' }).toISODate()!, { zone: timezone });
      }
      if (end <= start) end = instance.isFullDay ? start.plus({ days: 1 }) : start.plus({ minutes: 1 });
      if (!start.isValid || !end.isValid || start >= to || end <= from) continue;
      result.push({ id: `${source.name}:${event.uid}:${start.toMillis()}`, title: text(instance.summary) || (timezone === 'Asia/Seoul' ? '제목 없음' : 'Untitled'), start: start.toISO()!, end: end.toISO()!, allDay: instance.isFullDay, location: text(instance.event.location), source: source.name, color: source.color });
      if (result.length > 5000) throw new Error('Too many calendar occurrences');
    }
  }
  return [...new Map(result.map(e => [e.id, e])).values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
