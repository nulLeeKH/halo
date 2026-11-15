import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stringify } from 'yaml';
import { DateTime } from 'luxon';
import { createApp } from '../server/index.js';
import { Engine } from '../server/engine.js';
async function until(check: () => boolean) { for (let i = 0; i < 150; i++) { if (check()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('Timed out'); }
test('config errors render through the API without leaking wifi/ICS secrets', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-api-'));
  const { app } = await createApp({ dataDir: root, cacheDir: join(root, 'cache'), clientDir: resolve('dist/client'), start: false });
  try {
    const response = await app.inject('/api/state'); assert.equal(response.statusCode, 200); assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal((await app.inject('/api/photos/../../config.yaml')).statusCode, 404);
    assert.equal((await app.inject({ url: '/api/state', headers: { host: 'evil.test' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: '/api/heartbeat', headers: { origin: 'https://evil.test' } })).statusCode, 403);
    const badConfig = join(root, 'config.yaml'); await writeFile(badConfig, 'wifi:\n  password: do-not-expose\nweather:\n  latitude: 100');
    const engine = new Engine(root, join(root, 'cache2'), badConfig);
    const originalFetch = globalThis.fetch; globalThis.fetch = async () => { throw new Error('offline'); };
    try { await engine.start(); const state = engine.state(); assert.ok(state.errors.some(e => e.path === 'weather.latitude')); assert.ok(!JSON.stringify(state).includes('do-not-expose')); }
    finally { engine.stop(); await new Promise(r => setTimeout(r, 50)); globalThis.fetch = originalFetch; }
  } finally { await app.close(); await rm(root, { recursive: true, force: true }); }
});
test('weather and raw ICS survive offline restarts; malformed updates retain last good data', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-cache-')); const config = join(root, 'config.yaml'); const cache = join(root, 'cache');
  await mkdir(join(root, 'photos'));
  await writeFile(config, stringify({ calendar: { sources: [{ name: 'Private', url: 'https://calendar.test/secret-token.ics', color: '#8AB4F8' }] } }));
  const day = DateTime.now().setZone('Asia/Seoul').toFormat('yyyyMMdd');
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test\r\nDTSTART;TZID=Asia/Seoul:${day}T130000\r\nDTEND;TZID=Asia/Seoul:${day}T140000\r\nSUMMARY:Private meeting\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => new Response(String(input).includes('calendar.test') ? ics : JSON.stringify({ current: { temperature_2m: 17.2, weather_code: 0, is_day: 1, time: '2026-11-05T12:00' }, daily: { time: ['2026-11-05'], temperature_2m_min: [8], temperature_2m_max: [20], precipitation_probability_max: [15] } }));
  let first: Engine | undefined, second: Engine | undefined;
  try {
    first = new Engine(root, cache, config); await first.start();
    await until(() => !!first!.state().events.length && !!first!.state().weather); first.stop();
    assert.equal(first.state().weather!.temperature, 17.2); assert.equal(first.state().events[0].title, 'Private meeting');
    assert.ok(!JSON.stringify(first.state()).includes('secret-token'));
    globalThis.fetch = async () => { throw new Error('offline'); };
    second = new Engine(root, cache, config); await second.start();
    assert.equal(second.state().weather!.temperature, 17.2); assert.equal(second.state().events.length, 1);
    await until(() => !!second!.state().status.calendars.Private.error); assert.equal(second.state().events.length, 1);
  } finally { first?.stop(); second?.stop(); await new Promise(r => setTimeout(r, 50)); globalThis.fetch = originalFetch; await rm(root, { recursive: true, force: true }); }
});
