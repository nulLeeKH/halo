import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWeather } from '../server/weather.js';
test('current temperature is independent of the daily high, including negative values', () => {
  const input = { current: { temperature_2m: -2.4, weather_code: 0, is_day: 1, time: '2026-11-06T09:00' }, daily: { time: ['2026-11-06'], temperature_2m_min: [-6], temperature_2m_max: [12], precipitation_probability_max: [5] } };
  const weather = parseWeather(input, 'Asia/Seoul');
  assert.equal(weather.temperature, -2.4); assert.equal(weather.high, 12); assert.equal(weather.low, -6);
  assert.throws(() => parseWeather({ ...input, current: { ...input.current, temperature_2m: undefined } }, 'Asia/Seoul'), /Invalid weather/);
});
test('daily snow and rain totals determine the precipitation label independently of current clear skies', () => {
  const input = { current: { temperature_2m: 1, weather_code: 0, is_day: 1, time: '2026-11-06T09:00' }, daily: { time: ['2026-11-06'], temperature_2m_min: [-2], temperature_2m_max: [3], precipitation_probability_max: [30], snowfall_sum: [1.5], rain_sum: [0], showers_sum: [0] } };
  const snow = parseWeather(input, 'Asia/Seoul'); assert.equal(snow.precipitationType, 'snow'); assert.equal(snow.rain, 30); assert.equal(snow.code, 0);
  assert.equal(parseWeather({ ...input, daily: { ...input.daily, rain_sum: [0.2] } }, 'Asia/Seoul').precipitationType, 'mixed');
  assert.equal(parseWeather({ ...input, daily: { ...input.daily, snowfall_sum: [0], rain_sum: [0.2] } }, 'Asia/Seoul').precipitationType, 'rain');
  assert.throws(() => parseWeather({ ...input, daily: { ...input.daily, precipitation_probability_max: [101] } }, 'Asia/Seoul'), /probability/);
});
