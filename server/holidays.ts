import Holidays from 'date-holidays';
import { DateTime } from 'luxon';
import type { Holiday } from '../shared/types.js';

// Google's public holiday calendars by ISO country code. Other countries use the offline calculation only.
const GOOGLE_CALENDARS: Record<string, string> = {
  AE: 'ae', AT: 'austrian', AU: 'australian', BE: 'be', BR: 'brazilian', CA: 'canadian', CN: 'china', DE: 'german',
  DK: 'danish', ES: 'spain', FI: 'finnish', FR: 'french', GB: 'uk', HK: 'hong_kong', ID: 'indonesian', IE: 'irish',
  IN: 'indian', IT: 'italian', JP: 'japanese', KR: 'south_korea', MX: 'mexican', MY: 'malaysia', NL: 'dutch',
  NO: 'norwegian', NZ: 'new_zealand', PH: 'philippines', PL: 'polish', PT: 'portuguese', RU: 'russian',
  SA: 'saudiarabian', SE: 'swedish', SG: 'singapore', TH: 'th', TR: 'turkish', TW: 'taiwan', US: 'usa', VN: 'vietnamese',
};
// The first description line Google gives nationwide days off. Regional holidays and observances say something else.
const PUBLIC = { ko: '공휴일', en: 'Public holiday' };
export type HolidayLanguage = keyof typeof PUBLIC;

export function holidayCountry(locale: string, country?: string): string { return (country || locale.split('-')[1] || '').toUpperCase(); }
export function holidayLanguage(locale: string): HolidayLanguage { return locale.startsWith('ko') ? 'ko' : 'en'; }
export function googleHolidayUrl(country: string, lang: HolidayLanguage): string | null {
  const id = GOOGLE_CALENDARS[country];
  return id ? `https://calendar.google.com/calendar/ical/${lang}.${id}%23holiday%40group.v.calendar.google.com/public/basic.ics` : null;
}

const sorted = (list: Holiday[]) => [...new Map(list.map(h => [`${h.date} ${h.name}`, h])).values()].sort((a, b) => a.date.localeCompare(b.date));

// Nationwide public holidays from a Google holiday calendar (all-day events only).
export function parseHolidayFeed(raw: string, lang: HolidayLanguage): Holiday[] {
  const text = raw.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  const unescape = (v = '') => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  const out: Holiday[] = [];
  for (const block of text.split('BEGIN:VEVENT').slice(1)) {
    const field = (name: string) => block.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'm'))?.[1];
    if (unescape(field('DESCRIPTION')).split('\n')[0].trim() !== PUBLIC[lang]) continue;
    const start = field('DTSTART'), end = field('DTEND'), name = unescape(field('SUMMARY')).trim();
    if (!start || !/^\d{8}$/.test(start) || !name) continue;
    let day = DateTime.fromFormat(start, 'yyyyMMdd');
    const stop = end && /^\d{8}$/.test(end) ? DateTime.fromFormat(end, 'yyyyMMdd') : day.plus({ days: 1 });
    for (; day < stop; day = day.plus({ days: 1 })) out.push({ date: day.toISODate()!, name });
  }
  if (!out.length) throw new Error('No public holidays in the feed');
  return sorted(out);
}

// Offline calculation from rules. It cannot know one-off days such as temporary holidays or election days.
const computed = new Map<string, Holiday[]>();
export function computeHolidays(country: string, lang: HolidayLanguage, year: number): Holiday[] {
  const key = `${country} ${lang} ${year}`;
  if (computed.has(key)) return computed.get(key)!;
  const out: Holiday[] = [];
  if (country && new Holidays().getCountries()[country]) {
    for (const h of new Holidays(country, { languages: lang }).getHolidays(year)) {
      if (h.type !== 'public') continue;
      let first = DateTime.fromISO(h.date.slice(0, 10));
      // date-holidays anchors the three-day Korean Seollal span one day late: https://github.com/commenthol/date-holidays/issues/640
      if (country === 'KR' && h.rule === 'korean 01-0-01 P3D') first = first.minus({ days: 1 });
      const days = Math.max(1, Math.round((h.end.getTime() - h.start.getTime()) / 86_400_000));
      for (let i = 0; i < days; i++) out.push({ date: first.plus({ days: i }).toISODate()!, name: h.name });
    }
  }
  computed.set(key, sorted(out));
  return computed.get(key)!;
}

// The online list for the years it covers, the offline calculation for any year it does not.
export function mergeHolidays(online: Holiday[] | null, country: string, lang: HolidayLanguage, years: number[]): Holiday[] {
  const covered = new Set((online ?? []).map(h => Number(h.date.slice(0, 4))));
  return sorted([...(online ?? []), ...years.filter(y => !covered.has(y)).flatMap(y => computeHolidays(country, lang, y))]);
}
