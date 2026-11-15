import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { DateTime } from 'luxon';
import { loadConfig, defaults, photoDirectory } from './config.js';
import type { Config } from './config.js';
import type { DataStatus, DisplayEvent, Holiday, ScreenState, Weather } from '../shared/types.js';
import { PhotoLibrary } from './photos.js';
import { atomicWrite, fetchText, readJSON } from './storage.js';
import { expandCalendar } from './calendars.js';
import { fetchWeather } from './weather.js';
import { googleHolidayUrl, holidayCountry, holidayLanguage, mergeHolidays, parseHolidayFeed } from './holidays.js';
import { failedStatus, presentStatus, issueText } from '../shared/feedback.js';
interface Cached<T> { data: T; updatedAt: string }
const freshStatus = (): DataStatus => ({ updatedAt: null, stale: true, error: null });
export class Engine {
  config: Config = defaults; errors: ScreenState['errors'] = [];
  readonly photos: PhotoLibrary;
  private configText = ''; private initialized = false; private timer?: ReturnType<typeof setInterval>; private busy = false;
  private networkBusy = false;
  private weather: Cached<Weather> | null = null; private weatherKey = ''; private weatherStatus = freshStatus(); private weatherAttempt = 0;
  private calendars = new Map<string, { cached: Cached<string> | null; events: DisplayEvent[]; status: DataStatus; attempt: number; range: string }>();
  private holidays: Cached<Holiday[]> | null = null; private holidayStatus = freshStatus(); private holidayAttempt = 0; private holidayKey = '';
  private photoAttempt = 0;
  constructor(readonly dataDir: string, readonly cacheDir: string, readonly configFile: string) { this.photos = new PhotoLibrary(join(cacheDir, 'photos')); }
  async start(): Promise<void> {
    await this.reload();
    // Start with cached data before any network requests.
    await this.restore();
    this.timer = setInterval(() => { void this.tick(); }, 2000);
    void this.tick();
  }
  stop(): void { if (this.timer) clearInterval(this.timer); }
  private async reload(): Promise<boolean> {
    const raw = await readFile(this.configFile, 'utf8').catch(() => '__missing__');
    if (raw === this.configText && this.initialized) return false;
    this.configText = raw;
    const loaded = await loadConfig(this.configFile); this.errors = loaded.errors;
    if (!loaded.errors.length || !this.initialized) { this.config = loaded.config; this.photoAttempt = 0; }
    this.initialized = true; return !loaded.errors.length;
  }
  private key(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24); }
  private file(type: string, key: string): string { return join(this.cacheDir, `${type}-${key}.json`); }
  private async restore(): Promise<void> {
    const c = this.config;
    const wk = this.key([c.weather, c.timezone]);
    if (wk !== this.weatherKey) {
      this.weatherKey = wk; this.weather = await readJSON<Cached<Weather>>(this.file('weather', wk));
      this.weatherStatus = { ...freshStatus(), updatedAt: this.weather?.updatedAt ?? null }; this.weatherAttempt = 0;
    }
    const now = DateTime.now().setZone(c.timezone), from = now.startOf('month').minus({ days: 7 }).toISO()!, to = now.plus({ months: 2 }).startOf('month').plus({ days: 7 }).toISO()!;
    const active = new Set<string>();
    for (const source of c.calendar.sources) {
      const key = this.key([source, c.timezone]); active.add(key);
      let item = this.calendars.get(key);
      if (!item) {
        item = { cached: await readJSON<Cached<string>>(this.file('calendar', key)), events: [], status: freshStatus(), attempt: 0, range: '' };
        item.status.updatedAt = item.cached?.updatedAt ?? null; this.calendars.set(key, item);
      }
      if (item.cached && item.range !== from) {
        try { item.events = await expandCalendar(item.cached.data, source, c.timezone, from, to); item.range = from; }
        catch { item.status = failedStatus(item.status, 'calendar_cache'); }
      }
    }
    for (const key of this.calendars.keys()) if (!active.has(key)) this.calendars.delete(key);
    const hk = this.key([holidayCountry(c.locale, c.calendar.holidays.country), holidayLanguage(c.locale)]);
    if (hk !== this.holidayKey) {
      // The last online list for this country and language; the offline calculation covers the rest.
      this.holidayKey = hk; this.holidays = await readJSON<Cached<Holiday[]>>(this.file('holidays', hk));
      this.holidayStatus = { ...freshStatus(), updatedAt: this.holidays?.updatedAt ?? null }; this.holidayAttempt = 0;
    }
  }
  async tick(): Promise<void> {
    if (this.busy) return; this.busy = true;
    try {
      await this.reload(); await this.restore();
      const c = this.config, clock = Date.now();
      if (clock - this.photoAttempt >= c.background.scan_seconds * 1000) { this.photoAttempt = clock; void this.photos.scan(photoDirectory(c, this.dataDir)).then(() => this.photos.prepareSelection(DateTime.now().setZone(this.config.timezone), this.config)); }
      void this.photos.prepareSelection(DateTime.now().setZone(c.timezone), c);
      // A slow subscription must not delay config reloads, photos or the local UI.
      if (this.networkBusy) return;
      const jobs: Promise<void>[] = [];
      if (clock - this.weatherAttempt >= c.weather.refresh_minutes * 60_000) {
        this.weatherAttempt = clock;
        const weatherKey = this.weatherKey;
        jobs.push((async () => {
          try { const data = await fetchWeather(c); const value = { data, updatedAt: new Date().toISOString() }; await atomicWrite(this.file('weather', weatherKey), JSON.stringify(value)); if (this.weatherKey === weatherKey) { this.weather = value; this.weatherStatus = { updatedAt: value.updatedAt, stale: false, error: null }; } }
          catch { if (this.weatherKey === weatherKey) this.weatherStatus = failedStatus(this.weatherStatus, 'weather_fetch'); }
        })());
      }
      // Process subscriptions sequentially to bound peak memory on a Pi.
      jobs.push((async () => {
        for (const source of c.calendar.sources) {
          const key = this.key([source, c.timezone]), item = this.calendars.get(key)!;
          if (clock - item.attempt < c.calendar.refresh_minutes * 60_000) continue;
          item.attempt = clock;
          try {
            const raw = await fetchText(source.url, 4 * 1024 * 1024);
            const now = DateTime.now().setZone(c.timezone), from = now.startOf('month').minus({ days: 7 }).toISO()!, to = now.plus({ months: 2 }).startOf('month').plus({ days: 7 }).toISO()!;
            const events = await expandCalendar(raw, source, c.timezone, from, to);
            const value = { data: raw, updatedAt: new Date().toISOString() };
            await atomicWrite(this.file('calendar', key), JSON.stringify(value));
            item.cached = value; item.events = events; item.range = from; item.status = { updatedAt: value.updatedAt, stale: false, error: null };
          } catch { item.status = failedStatus(item.status, 'calendar_fetch'); }
        }
      })());
      const lang = holidayLanguage(c.locale), holidayUrl = googleHolidayUrl(holidayCountry(c.locale, c.calendar.holidays.country), lang);
      if (holidayUrl && clock - this.holidayAttempt >= c.calendar.holidays.refresh_hours * 3600_000) {
        this.holidayAttempt = clock;
        const holidayKey = this.holidayKey;
        jobs.push((async () => {
          try { const value = { data: parseHolidayFeed(await fetchText(holidayUrl, 2 * 1024 * 1024), lang), updatedAt: new Date().toISOString() }; await atomicWrite(this.file('holidays', holidayKey), JSON.stringify(value)); if (this.holidayKey === holidayKey) { this.holidays = value; this.holidayStatus = { updatedAt: value.updatedAt, stale: false, error: null }; } }
          catch { if (this.holidayKey === holidayKey) this.holidayStatus = failedStatus(this.holidayStatus, 'holidays_fetch'); }
        })());
      }
      this.networkBusy = true;
      void Promise.allSettled(jobs).finally(() => { this.networkBusy = false; });
    } catch {
      // Keep serving the last screen even when local storage temporarily fails.
    } finally { this.busy = false; }
  }
  state(): ScreenState {
    const c = this.config, now = DateTime.now().setZone(c.timezone);
    const status = (s: DataStatus, minutes: number) => ({ ...presentStatus(s, c.locale), stale: !!s.error || !s.updatedAt || Date.now() - Date.parse(s.updatedAt) > minutes * 60_000 * 2 });
    const calendars: Record<string, DataStatus> = {};
    for (const source of c.calendar.sources) calendars[source.name] = status(this.calendars.get(this.key([source, c.timezone]))?.status ?? freshStatus(), c.calendar.refresh_minutes);
    const holidays = mergeHolidays(this.holidays?.data ?? null, holidayCountry(c.locale, c.calendar.holidays.country), holidayLanguage(c.locale), [now.year, now.year + 1]);
    const holidayStatus = presentStatus(this.holidayStatus, c.locale);
    return {
      version: '0.1.0', serverTime: new Date().toISOString(), errors: this.errors,
      settings: { timezone: c.timezone, locale: c.locale, rotation: c.display.rotation, layout: c.display.layout, weekStart: c.calendar.week_start, dimOpacity: c.background.dim_opacity, fit: c.background.fit, ambient: c.background.ambient, ambientStrength: c.background.ambient_strength, fadeSeconds: c.background.fade_seconds, todayLimit: c.calendar.today_limit, tomorrowLimit: c.calendar.tomorrow_limit },
      photos: this.photos.selection(now, c), weather: this.weather?.data ?? null,
      events: [...this.calendars.values()].flatMap(i => i.events), holidays,
      status: { weather: status(this.weatherStatus, c.weather.refresh_minutes), calendars, holidays: { ...holidayStatus, stale: !!holidayStatus.error }, photos: this.photos.issue ? issueText(this.photos.issue, c.locale) : null, photoIssue: this.photos.issue },
    };
  }
}
