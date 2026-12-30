import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseConfig } from '../server/config.js';
import { BACKGROUND_DEFAULTS } from '../shared/defaults.js';
import { failedStatus, feedbackText, presentStatus, screenFeedback } from '../shared/feedback.js';
import { readScreenState } from '../shared/screen-state.js';
import type { ScreenState } from '../shared/types.js';
const status = () => ({ updatedAt: null, stale: false, error: null });
function screen(): ScreenState {
  return { version: '0.1.0', serverTime: '2026-11-07T10:00:00+09:00', errors: [],
    settings: { timezone: 'Asia/Seoul', locale: 'ko-KR', rotation: 0, layout: 'auto', weekStart: 'sunday', fit: 'contain', dimOpacity: .15, fadeSeconds: 2, todayLimit: 3, tomorrowLimit: 3 },
    photos: { current: null, next: null, changesAt: '2026-11-07T10:05:00+09:00' }, events: [], holidays: [], weather: null,
    status: { weather: status(), holidays: status(), calendars: {}, photos: null } };
}
test('ambient defaults stay at 0.7 across omitted settings and the example, while explicit values remain intact', async () => {
  assert.equal(BACKGROUND_DEFAULTS.ambient_strength, .7);
  assert.equal(parseConfig('').config.background.ambient_strength, .7);
  assert.equal(parseConfig('background:\n  fit: contain').config.background.ambient_strength, .7);
  assert.equal(parseConfig(await readFile('data/config.example.yaml', 'utf8')).config.background.ambient_strength, .7);
  assert.equal(parseConfig('background:\n  ambient_strength: 0.4').config.background.ambient_strength, .4);
});
test('configuration feedback is localized, actionable, deduplicated and never includes rejected secrets', () => {
  const result = parseConfig('locale: en-US\nwifi:\n  password: secret\ncalendar:\n  sources:\n    - name: Private\n      url: not-a-url');
  assert.equal(result.errors.filter(e => e.path === 'calendar.sources.0.url').length, 1);
  assert.ok(result.errors.find(e => e.path === 'calendar.sources.0.url')!.message.includes('HTTP(S)'));
  assert.ok(!JSON.stringify(result.errors).includes('secret'));
  const state = screen(); state.errors = result.errors;
  state.status.weather.stale = true;
  const model = screenFeedback(state, false, true, 'ko-KR');
  assert.deepEqual(model.status, []); assert.equal(model.blocking!.kind, 'configuration');
  if (model.blocking?.kind === 'configuration') assert.ok(model.blocking.errors[0].message.includes('비밀번호'));
  assert.match(parseConfig('locale: ko-KR\nbackground:\n  interval:\n    unit: minute\n    every: 0').errors[0].message, /0보다 큰/);
});
test('recoverable notices use the same catalog and disappear when data recovers', () => {
  const state = screen();
  state.status.weather = failedStatus(status(), 'weather_fetch'); state.status.weather.stale = true;
  state.status.photoIssue = { code: 'photos_skipped', values: { count: 1 } };
  state.status.photos = feedbackText('photos_skipped', 'ko-KR', { count: 1 });
  const feedback = screenFeedback(state, false, false, 'en-US');
  assert.equal(feedback.blocking, null); assert.equal(feedback.status.length, 3);
  assert.ok(feedback.status.includes('Unreadable photos skipped: 1.'));
  assert.equal(presentStatus(state.status.weather, 'en-US').error, 'Could not retrieve weather data. Retrying.');
  state.status.calendars.Private = { ...failedStatus(status(), 'calendar_cache'), stale: true, updatedAt: state.serverTime };
  assert.ok(screenFeedback(state, true, false, 'en-US').status.includes('Private: waiting for calendar data'));
  delete state.status.calendars.Private;
  state.status.weather = status(); state.status.photos = null; state.status.photoIssue = null;
  assert.deepEqual(screenFeedback(state, true, false).status, []);
  assert.equal(screenFeedback(null, false, true).blocking!.kind, 'connection');
});
test('invalid API/cache data cannot replace a usable screen or cause an invalid timer', () => {
  const state = screen(); assert.ok(readScreenState(state));
  assert.ok(readScreenState({ ...state, serverTime: '' }, true));
  assert.equal(readScreenState({ ...state, serverTime: '' }), null);
  assert.equal(readScreenState({ ...state, status: {} }, true), null);
  assert.equal(readScreenState({ ...state, photos: { ...state.photos, changesAt: 'bad date' } }), null);
  assert.equal(readScreenState({ ...state, settings: { ...state.settings, timezone: 'bad timezone' } }), null);
});
