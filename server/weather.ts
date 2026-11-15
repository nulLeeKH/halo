import { DateTime } from 'luxon';
import type { Config } from './config.js';
import type { Weather } from '../shared/types.js';
import { fetchText } from './storage.js';
export function parseWeather(value: unknown, timezone: string): Weather {
  const v = value as { current?: Record<string, unknown>; daily?: Record<string, unknown[]> };
  const current = v.current, daily = v.daily;
  if (!current || !daily) throw new Error('Incomplete weather');
  const values = [current.temperature_2m, current.weather_code, daily.temperature_2m_min?.[0], daily.temperature_2m_max?.[0], daily.precipitation_probability_max?.[0]];
  if (!values.every(n => typeof n === 'number' && Number.isFinite(n))) throw new Error('Invalid weather');
  const [temperature, code, low, high, rain] = values as number[];
  if (rain < 0 || rain > 100) throw new Error('Invalid precipitation probability');
  const snow = daily.snowfall_sum?.[0], rainAmount = daily.rain_sum?.[0], showers = daily.showers_sum?.[0];
  for (const amount of [snow, rainAmount, showers]) if (amount !== undefined && (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0)) throw new Error('Invalid precipitation amount');
  const hasSnow = typeof snow === 'number' ? snow > 0 : [71, 73, 75, 77, 85, 86].includes(Number(daily.weather_code?.[0]));
  const hasRain = Number(rainAmount ?? 0) + Number(showers ?? 0) > 0;
  const precipitationType = hasSnow ? (hasRain ? 'mixed' : 'snow') : 'rain';
  if (typeof daily.time?.[0] !== 'string' || typeof current.time !== 'string') throw new Error('Invalid weather date');
  return { temperature, code, low, high, rain, precipitationType, date: daily.time[0], isDay: current.is_day === 1, observedAt: DateTime.fromISO(current.time, { zone: timezone }).toISO()! };
}
export async function fetchWeather(config: Config): Promise<Weather> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({ latitude: String(config.weather.latitude), longitude: String(config.weather.longitude), timezone: config.timezone, forecast_days: '1', current: 'temperature_2m,weather_code,is_day', daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum,rain_sum,showers_sum,weather_code' }).toString();
  return parseWeather(JSON.parse(await fetchText(url.toString(), 512_000)), config.timezone);
}
