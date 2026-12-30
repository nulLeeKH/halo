import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { parseConfig } from '../server/config.js';
import { slotAt, photoIndex } from '../shared/time.js';
import { parseCalendar } from '../server/ics.js';
import { expandCalendar } from '../server/calendars.js';
import { computeHolidays, googleHolidayUrl, holidayCountry, holidayLanguage, mergeHolidays, parseHolidayFeed } from '../server/holidays.js';
import { eventsForDay, monthCells, eventTime, nextAgendaDay } from '../shared/calendar.js';
const zone = 'Asia/Seoul';
const time = (s: string) => DateTime.fromISO(s, { zone });
const source = { name: 'Personal', color: '#8AB4F8' };
const calendar = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body.replace(/\n/g, '\r\n')}\r\nEND:VCALENDAR`;
const recurring = calendar(`BEGIN:VEVENT
UID:weekly
DTSTART;TZID=Asia/Seoul:20261104T100000
DTEND;TZID=Asia/Seoul:20261104T110000
RRULE:FREQ=DAILY;COUNT=5
EXDATE;TZID=Asia/Seoul:20261105T100000
SUMMARY:Meeting
LOCATION:Room A
END:VEVENT
BEGIN:VEVENT
UID:weekly
RECURRENCE-ID;TZID=Asia/Seoul:20261106T100000
DTSTART;TZID=Asia/Seoul:20261106T150000
DTEND;TZID=Asia/Seoul:20261106T163000
SUMMARY:Moved meeting
LOCATION:Room B
END:VEVENT`);
test('YAML errors identify fields and never echo secrets', () => {
  const result = parseConfig('wifi:\n  password: secret-value\nweather:\n  latitude: 95\nbackground:\n  interval:\n    unit: minute\n    every: 7');
  assert.ok(result.errors.some(e => e.path === 'weather.latitude'));
  assert.ok(result.errors.some(e => e.path === 'background.interval.every'));
  assert.ok(!JSON.stringify(result.errors).includes('secret-value'));
  assert.ok(parseConfig('wifi: [broken').errors.length);
});
test('region-neutral defaults match the example, and explicit regional settings are kept', async () => {
  const { config, errors } = parseConfig('');
  assert.deepEqual(errors, []); assert.equal(config.timezone, 'UTC'); assert.equal(config.locale, 'en-US');
  const example = parseConfig(await readFile('data/config.example.yaml', 'utf8'));
  assert.deepEqual(example.errors, []); assert.deepEqual([example.config.timezone, example.config.locale, example.config.weather], [config.timezone, config.locale, config.weather]);
  const korean = parseConfig('timezone: Asia/Seoul\nlocale: ko-KR').config;
  assert.deepEqual([korean.timezone, korean.locale], ['Asia/Seoul', 'ko-KR']);
});
test('original seconds syntax and strict interval boundaries', () => {
  assert.deepEqual(parseConfig('background:\n  interval_seconds: 300').config.background.interval, { unit: 'minute', every: 5 });
  assert.ok(parseConfig('background:\n  interval_seconds: 420').errors.length);
  assert.ok(parseConfig('timezone: Invalid/Zone').errors.length);
  assert.ok(parseConfig('calendar:\n  sources:\n    - { name: A, url: "https://a.test/x" }\n    - { name: A, url: "https://b.test/x" }').errors.length);
});
test('slots are wall-clock aligned and deterministic across restarts', () => {
  for (const [unit, every, start, end] of [
    ['minute', 15, '2026-11-05T10:15:00', '2026-11-05T10:30:00'],
    ['hour', 6, '2026-11-05T06:00:00', '2026-11-05T12:00:00'],
    ['month', 3, '2026-10-01T00:00:00', '2027-01-01T00:00:00'],
  ] as const) {
    const slot = slotAt(time('2026-11-05T10:23:45'), { unit, every });
    assert.equal(slot.start.toMillis(), time(start).toMillis()); assert.equal(slot.end.toMillis(), time(end).toMillis());
    assert.equal(photoIndex(slot.start.toSeconds(), 17, 'halo'), photoIndex(slotAt(time(start), { unit, every }).start.toSeconds(), 17, 'halo'));
  }
  assert.equal(photoIndex(0, 0, 'halo'), -1); assert.equal(photoIndex(0, 1, 'halo'), 0);
  const picks = Array.from({ length: 200 }, (_, i) => photoIndex(i, 2, 'halo'));
  assert.ok(picks.some((p, i) => i > 0 && p === picks[i - 1]), 'sampling with replacement permits consecutive repeats');
});
test('calendar days preserve midnight across DST and variable month lengths', () => {
  const now = DateTime.fromISO('2026-03-08T12:00', { zone: 'America/New_York' });
  const slot = slotAt(now, { unit: 'day', every: 1 });
  assert.equal(slot.start.hour, 0); assert.equal(slot.end.hour, 0); assert.equal(slot.end.diff(slot.start, 'hours').hours, 23);
  assert.equal(slotAt(now, { unit: 'hour', every: 24 }).end.hour, 0);
  assert.equal(slotAt(now.set({ hour: 1 }), { unit: 'hour', every: 6 }).end.hour, 6);
  assert.equal(slotAt(time('2026-02-20'), { unit: 'month', every: 1 }).end.toISODate(), '2026-03-01');
});
test('ICS recurrence, EXDATE and moved instances preserve time and location', () => {
  const events = parseCalendar(recurring, source, zone, '2026-11-01', '2026-12-01');
  assert.equal(events.length, 4); assert.ok(!events.some(e => e.start.startsWith('2026-11-05')));
  const moved = events.find(e => e.title === 'Moved meeting')!;
  assert.equal(time(moved.start).hour, 15); assert.equal(time(moved.end).minute, 30); assert.equal(moved.location, 'Room B');
});
test('worker expansion works in the source development environment', async () => {
  const events = await expandCalendar(recurring, source, zone, '2026-11-01', '2026-12-01'); assert.equal(events.length, 4);
});
test('all-day end is exclusive, floating times use configured timezone, cancellation is hidden', () => {
  const raw = calendar(`BEGIN:VEVENT
UID:all-day
DTSTART;VALUE=DATE:20261105
DTEND;VALUE=DATE:20261107
SUMMARY:Trip
END:VEVENT
BEGIN:VEVENT
UID:floating
DTSTART:20261105T120000
DTEND:20261105T130000
SUMMARY:Lunch
END:VEVENT
BEGIN:VEVENT
UID:cancel
DTSTART:20261105T120000Z
DTEND:20261105T130000Z
STATUS:CANCELLED
SUMMARY:Cancelled
END:VEVENT`);
  const events = parseCalendar(raw, source, zone, '2026-11-01', '2026-12-01');
  assert.equal(events.length, 2);
  const trip = events.find(e => e.title === 'Trip')!, lunch = events.find(e => e.title === 'Lunch')!;
  assert.equal(time(trip.start).toISODate(), '2026-11-05'); assert.equal(time(trip.start).hour, 0); assert.equal(time(trip.end).toISODate(), '2026-11-07');
  assert.equal(time(lunch.start).hour, 12);
  assert.equal(eventsForDay(events, time('2026-11-07'), time('2026-11-05')).length, 0);
  assert.equal(eventTime(lunch, time('2026-11-05'), 'ko-KR'), '12:00 - 13:00');
});
test('ended events disappear at the exact end; ongoing overnight events remain', () => {
  const events = parseCalendar(calendar(`BEGIN:VEVENT
UID:overnight
DTSTART;TZID=Asia/Seoul:20261104T230000
DTEND;TZID=Asia/Seoul:20261105T020000
SUMMARY:Night
END:VEVENT`), source, zone, '2026-11-01', '2026-12-01');
  assert.equal(eventsForDay(events, time('2026-11-05'), time('2026-11-05T01:00')).length, 1);
  assert.equal(eventsForDay(events, time('2026-11-05'), time('2026-11-05T02:00')).length, 0);
});
test('month cells distinguish personal events from public holidays', () => {
  const events = parseCalendar(recurring, source, zone, '2026-11-01', '2026-12-01');
  const cells = monthCells(time('2026-11-05'), 'sunday', [{ date: '2026-11-01', name: 'Test holiday' }], events);
  assert.equal(cells.length, 35); assert.equal(cells[0].key, '2026-11-01');
  assert.equal(cells.find(c => c.key === '2026-11-04')!.holiday, ''); assert.equal(cells[0].holiday, 'Test holiday');
  assert.equal(monthCells(time('2026-08-05'), 'sunday', [], []).length, 42);
});
test('next agenda uses tomorrow first and searches through day 30, never day 31', () => {
  const now = time('2026-11-05T10:00');
  const event = (offset: number) => ({ id: String(offset), title: 'Next', start: now.startOf('day').plus({ days: offset, hours: 9 }).toISO()!, end: now.startOf('day').plus({ days: offset, hours: 10 }).toISO()!, allDay: false, location: '', source: 'A', color: '#ffffff' });
  assert.equal(nextAgendaDay([event(1), event(3)], now).date.toISODate(), '2026-11-06');
  assert.equal(nextAgendaDay([event(3)], now).date.toISODate(), '2026-11-08');
  assert.equal(nextAgendaDay([event(30)], now).found, true);
  assert.equal(nextAgendaDay([event(31)], now).found, false);
  assert.equal(nextAgendaDay([], now).events.length, 0);
});
const feed = (events: [string, string, string][]) => 'BEGIN:VCALENDAR\r\n' + events.map(([day, summary, description]) =>
  `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:${String(Number(day) + 1)}\r\nSUMMARY:${summary}\r\nDESCRIPTION:${description}\r\nEND:VEVENT\r\n`).join('') + 'END:VCALENDAR\r\n';
test('online holidays keep nationwide days off only', () => {
  const raw = feed([['20260815', '광복절', '공휴일'], ['20260508', '어버이날', '기념일\\n기념일을 숨기려면'], ['20260817', '쉬는 날 광복절', '공휴일']]);
  assert.deepEqual(parseHolidayFeed(raw, 'ko'), [{ date: '2026-08-15', name: '광복절' }, { date: '2026-08-17', name: '쉬는 날 광복절' }]);
  const us = feed([['20260704', 'Independence Day', 'Public holiday'], ['20260420', 'Patriots Day', 'Public holiday in Maine\\, Massachusetts']]);
  assert.deepEqual(parseHolidayFeed(us, 'en'), [{ date: '2026-07-04', name: 'Independence Day' }]);
  assert.throws(() => parseHolidayFeed('<html>error</html>', 'en'));
});
test('offline holidays cover lunar spans and substitutes', () => {
  const kr = computeHolidays('KR', 'ko', 2026).map(h => h.date);
  for (const date of ['2026-02-16', '2026-02-17', '2026-02-18', '2026-09-24', '2026-09-25', '2026-09-26', '2026-05-25', '2026-08-17', '2026-07-17']) assert.ok(kr.includes(date), date);
  assert.ok(!kr.includes('2026-02-19'));
  assert.ok(computeHolidays('US', 'en', 2026).some(h => h.date === '2026-07-04'));
  assert.deepEqual(computeHolidays('', 'en', 2026), []);
});
test('online holidays win for the years they cover; other years are calculated', () => {
  const online = [{ date: '2026-06-03', name: '지방선거일' }];
  const merged = mergeHolidays(online, 'KR', 'ko', [2026, 2027]);
  assert.ok(merged.some(h => h.date === '2026-06-03') && !merged.some(h => h.date === '2026-01-01'));
  assert.ok(merged.some(h => h.date === '2027-01-01'));
  assert.ok(mergeHolidays(null, 'KR', 'ko', [2026]).some(h => h.date === '2026-01-01'));
});
test('holiday country follows the locale unless set', () => {
  assert.equal(holidayCountry('ko-KR'), 'KR'); assert.equal(holidayCountry('en-US'), 'US'); assert.equal(holidayCountry('en-US', 'KR'), 'KR');
  assert.equal(holidayLanguage('ko-KR'), 'ko'); assert.equal(holidayLanguage('en-US'), 'en');
  assert.match(googleHolidayUrl('KR', 'ko')!, /ko\.south_korea%23holiday/); assert.equal(googleHolidayUrl('CH', 'en'), null);
});
