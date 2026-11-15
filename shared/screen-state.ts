import type { ScreenState } from './types.js';
import { isFeedbackCode } from './feedback.js';

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const date = (value: unknown): boolean => text(value) && Number.isFinite(Date.parse(value));
function issue(value: unknown): boolean {
  return value === undefined || (object(value) && text(value.code) && isFeedbackCode(value.code)
    && (value.values === undefined || (object(value.values) && Object.values(value.values).every(v => text(v) || number(v)))));
}
function status(value: unknown): boolean {
  return object(value) && (value.updatedAt === null || date(value.updatedAt)) && typeof value.stale === 'boolean'
    && (value.error === null || text(value.error)) && issue(value.issue);
}
function photo(value: unknown): boolean {
  return value === null || (object(value) && text(value.id) && text(value.url) && text(value.name)
    && (value.palette === undefined || (Array.isArray(value.palette) && value.palette.length === 3 && value.palette.every(c => text(c) && /^#[0-9a-f]{6}$/i.test(c)))));
}
// Invalid API/cache snapshots must never replace the last usable screen or clock.
export function readScreenState(value: unknown, cached = false): ScreenState | null {
  if (!object(value) || !text(value.version) || !(date(value.serverTime) || (cached && value.serverTime === ''))) return null;
  const s = value.settings, p = value.photos, st = value.status;
  if (!object(s) || !object(p) || !object(st)) return null;
  if (!text(s.timezone)) return null;
  try { new Intl.DateTimeFormat('en', { timeZone: s.timezone }); } catch { return null; }
  if (!['ko-KR', 'en-US'].includes(String(s.locale)) || ![0, 90, 180, 270].includes(Number(s.rotation)) || !number(s.rotation)
    || !['auto', 'landscape', 'portrait'].includes(String(s.layout)) || !['sunday', 'monday'].includes(String(s.weekStart))
    || !['cover', 'contain'].includes(String(s.fit)) || !number(s.dimOpacity) || s.dimOpacity < 0 || s.dimOpacity > .9
    || !number(s.fadeSeconds) || s.fadeSeconds < 0 || s.fadeSeconds > 30
    || ![s.todayLimit, s.tomorrowLimit].every(v => number(v) && Number.isInteger(v) && v >= 1 && v <= 5)
    || (s.ambient !== undefined && !['palette', 'off'].includes(String(s.ambient)))
    || (s.ambientStrength !== undefined && (!number(s.ambientStrength) || s.ambientStrength < 0 || s.ambientStrength > 1))) return null;
  if (!date(p.changesAt) || !photo(p.current) || !photo(p.next) || !status(st.weather) || !status(st.holidays)
    || !object(st.calendars) || !Object.values(st.calendars).every(status)
    || !(st.photos === null || text(st.photos)) || !(st.photoIssue === null || issue(st.photoIssue))) return null;
  if (!Array.isArray(value.errors) || !value.errors.every(e => object(e) && text(e.path) && text(e.message) && issue(e.issue))) return null;
  if (!Array.isArray(value.events) || !value.events.every(e => object(e) && ['id', 'title', 'location', 'source', 'color'].every(k => text(e[k])) && date(e.start) && date(e.end) && typeof e.allDay === 'boolean')) return null;
  if (!Array.isArray(value.holidays) || !value.holidays.every(h => object(h) && date(h.date) && text(h.name))) return null;
  const w = value.weather;
  if (w !== null && (!object(w) || !['temperature', 'code', 'low', 'high', 'rain'].every(k => number(w[k]))
    || !number(w.rain) || w.rain < 0 || w.rain > 100 || !date(w.date) || !date(w.observedAt) || typeof w.isDay !== 'boolean'
    || (w.precipitationType !== undefined && !['rain', 'snow', 'mixed'].includes(String(w.precipitationType))))) return null;
  return value as unknown as ScreenState;
}
