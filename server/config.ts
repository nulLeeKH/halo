import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { BACKGROUND_DEFAULTS } from '../shared/defaults.js';
import { feedbackText, isFeedbackCode } from '../shared/feedback.js';
import type { FeedbackCode, FeedbackIssue } from '../shared/feedback.js';
const divisions = (base: number, n: number) => n > 0 && base % n === 0;
const httpUrl = z.string().url({ message: 'config_url' }).refine(s => { try { return ['http:', 'https:', 'webcal:'].includes(new URL(s).protocol); } catch { return false; } }, 'config_url');
const interval = z.object({
  unit: z.enum(['second', 'minute', 'hour', 'day', 'month']), every: z.number().int().positive().max(366),
}).superRefine((v, ctx) => {
  const base = { second: 60, minute: 60, hour: 24, month: 12, day: 0 }[v.unit];
  if (base && v.every > 0 && Number.isInteger(v.every) && !divisions(base, v.every)) ctx.addIssue({ code: 'custom', path: ['every'], message: 'config_divisor', params: { unit: v.unit, base } });
});
export const configSchema = z.object({
  updates: z.object({ enabled: z.boolean().default(false), repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/).default('nulLeeKH/halo') }).default({ enabled: false, repository: 'nulLeeKH/halo' }),
  timezone: z.string().default('Asia/Seoul').refine(s => { try { new Intl.DateTimeFormat('en', { timeZone: s }); return true; } catch { return false; } }, 'config_timezone'),
  locale: z.enum(['ko-KR', 'en-US']).default('ko-KR'),
  wifi: z.object({ ssid: z.string().refine(s => Buffer.byteLength(s) <= 32 && !/[\x00-\x1f\x7f]/.test(s), 'config_ssid').default(''), password: z.string().refine(s => !/[\x00-\x1f\x7f]/.test(s) && (!s || (s.length >= 8 && Buffer.byteLength(s) <= 63) || /^[a-fA-F0-9]{64}$/.test(s)), 'config_password').default(''), country: z.string().regex(/^[A-Z]{2}$/).default('KR') }).default({ ssid: '', password: '', country: 'KR' }),
  display: z.object({ rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0), layout: z.enum(['auto', 'landscape', 'portrait']).default('auto') }).default({ rotation: 0, layout: 'auto' }),
  calendar: z.object({
    week_start: z.enum(['sunday', 'monday']).default('sunday'), refresh_minutes: z.number().min(1).max(1440).default(15),
    today_limit: z.number().int().min(1).max(5).default(3), tomorrow_limit: z.number().int().min(1).max(5).default(3),
    holidays: z.object({ country: z.string().regex(/^[A-Za-z]{2}$/).transform(s => s.toUpperCase()).optional(), refresh_hours: z.number().min(1).max(720).default(24) }).default({ refresh_hours: 24 }),
    sources: z.array(z.object({ name: z.string().min(1).max(80), url: httpUrl, color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#8AB4F8') })).max(20).default([]),
  }).default({ week_start: 'sunday', refresh_minutes: 15, today_limit: 3, tomorrow_limit: 3, holidays: { refresh_hours: 24 }, sources: [] }),
  weather: z.object({ provider: z.literal('open-meteo').default('open-meteo'), latitude: z.number().min(-90).max(90).default(37.5894), longitude: z.number().min(-180).max(180).default(127.0323), refresh_minutes: z.number().min(5).max(1440).default(15) }).default({ provider: 'open-meteo', latitude: 37.5894, longitude: 127.0323, refresh_minutes: 15 }),
  background: z.object({
    directory: z.string().min(1).default('photos'), order: z.enum(['shuffle', 'sequential']).default('shuffle'),
    interval: interval.default({ unit: 'minute', every: 5 }), seed: z.string().max(200).default('halo'),
    transition: z.literal('fade').default('fade'), fade_seconds: z.number().min(0).max(30).default(2),
    fit: z.enum(['cover', 'contain']).default('contain'), ambient: z.enum(['palette', 'off']).default('palette'), ambient_strength: z.number().min(0).max(1).default(BACKGROUND_DEFAULTS.ambient_strength), dim_opacity: z.number().min(0).max(0.9).default(0.15),
    scan_seconds: z.number().min(5).max(3600).default(30),
  }).default(BACKGROUND_DEFAULTS),
});
export type Config = z.infer<typeof configSchema>;
export const defaults = configSchema.parse({});
export interface ConfigResult { config: Config; errors: { path: string; message: string; issue?: FeedbackIssue }[] }
function configError(path: string, code: FeedbackCode, locale: string, values?: Record<string, string | number>) {
  return { path, message: feedbackText(code, locale, values), issue: { code, values } };
}
export function parseConfig(contents: string): ConfigResult {
  let locale = 'ko-KR';
  try {
    const raw = parse(contents) ?? {};
    locale = raw.locale === 'en-US' ? 'en-US' : 'ko-KR';
    // Migrate the original seconds-only format without changing its meaning.
    if (raw.background?.interval_seconds !== undefined && !raw.background.interval) {
      const n = raw.background.interval_seconds;
      if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0) return { config: defaults, errors: [configError('background.interval_seconds', 'config_positive_integer', locale)] };
      const unit = n % 86400 === 0 ? 'day' : n % 3600 === 0 ? 'hour' : n % 60 === 0 ? 'minute' : 'second';
      raw.background.interval = { unit, every: n / { day: 86400, hour: 3600, minute: 60, second: 1 }[unit] };
    }
    const result = configSchema.safeParse(raw);
    if (!result.success) {
      const errors = result.error.issues.map(i => {
      const path = i.path.join('.') || 'config.yaml';
      if (isFeedbackCode(i.message)) return configError(path, i.message, locale, i.code === 'custom' ? i.params : undefined);
      if (i.code === 'too_small') return configError(path, i.origin === 'string' ? 'config_text_min' : i.inclusive ? 'config_min' : 'config_greater', locale, { minimum: String(i.minimum) });
      if (i.code === 'too_big') return configError(path, i.origin === 'string' ? 'config_text_max' : i.origin === 'array' ? 'config_items_max' : i.inclusive ? 'config_max' : 'config_less', locale, { maximum: String(i.maximum) });
      if (i.code === 'invalid_union' && path === 'display.rotation') return configError(path, 'config_choices', locale, { choices: '0, 90, 180, 270' });
      if (i.code === 'invalid_format' && path.endsWith('.color')) return configError(path, 'config_color', locale);
      if (i.code === 'invalid_format' && path === 'updates.repository') return configError(path, 'config_repository', locale);
      if (i.code === 'invalid_format' && path === 'wifi.country') return configError(path, 'config_country', locale);
      if (i.code === 'invalid_value') return configError(path, 'config_choices', locale, { choices: i.values.map(String).join(', ') });
      return configError(path, i.code === 'invalid_type' ? (i.expected === 'int' ? 'config_integer' : 'config_type') : 'config_format', locale);
      });
      return { config: defaults, errors: [...new Map(errors.map(error => [`${error.path}:${error.message}`, error] as const)).values()] };
    }
    const names = result.data.calendar.sources.map(s => s.name);
    if (new Set(names).size !== names.length) return { config: defaults, errors: [configError('calendar.sources', 'config_unique_names', locale)] };
    return { config: result.data, errors: [] };
  } catch { return { config: defaults, errors: [configError('config.yaml', 'config_yaml', locale)] }; }
}
export async function loadConfig(file: string): Promise<ConfigResult> {
  try { return parseConfig(await readFile(file, 'utf8')); }
  catch { return { config: defaults, errors: [configError('config.yaml', 'config_file', 'ko-KR')] }; }
}
export function photoDirectory(config: Config, dataDir: string): string { return resolve(dataDir, config.background.directory); }
