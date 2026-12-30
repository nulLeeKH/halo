import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { DateTime } from 'luxon';
import type { ScreenState } from '../../shared/types.js';
function fixture(): ScreenState {
  const date = DateTime.fromISO('2026-11-05T10:20', { zone: 'Asia/Seoul' });
  const status = { updatedAt: date.toISO()!, stale: false, error: null };
  return {
    version: '0.1.0', serverTime: date.toISO()!, errors: [],
    settings: { timezone: 'Asia/Seoul', locale: 'ko-KR', rotation: 0, layout: 'auto', weekStart: 'sunday', dimOpacity: .08, fit: 'cover', fadeSeconds: .3, todayLimit: 3, tomorrowLimit: 3 },
    photos: { current: { id: 'demo', name: 'Demo', url: '/api/photos/demo.jpg' }, next: null, changesAt: date.plus({ hours: 1 }).toISO()! },
    events: Array.from({ length: 17 }, (_, i) => ({ id: `e${i}`, title: i === 0 ? '끝난 일정' : i === 1 ? 'HALO 화면 디자인 및 개발 방향 검토 미팅' : ['점심 약속', '사진 정리', '업무 검토'][i % 3], start: date.startOf('day').plus({ days: i >= 10 ? 1 : 0, hours: i === 0 ? 8 : 10 + (i % 10) / 2 }).toISO()!, end: date.startOf('day').plus({ days: i >= 10 ? 1 : 0, hours: i === 0 ? 9 : 11 + (i % 10) / 2 }).toISO()!, allDay: false, location: i % 3 === 0 ? '' : i === 1 ? '서울 성동구 성수이로 2층 회의실' : '서울숲', source: '개인', color: '#a7c7b1' })),
    holidays: [{ date: '2026-11-01', name: '공휴일 표시 예시' }],
    weather: { temperature: 14, code: 0, isDay: true, low: 8, high: 17, rain: 10, date: '2026-11-05', observedAt: date.toISO()! },
    status: { weather: status, holidays: status, calendars: { 개인: status }, photos: null },
  };
}
const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#aebeb5"/><stop offset="1" stop-color="#d8d1b8"/></linearGradient><linearGradient id="water" x2="0" y2="1"><stop stop-color="#9eb4aa"/><stop offset="1" stop-color="#324e43"/></linearGradient></defs><path fill="url(#sky)" d="M0 0h1920v1080H0z"/><path fill="#879c89" d="m0 530 310-210 260 185 350-280 400 300 230-140 370 210v485H0Z"/><path fill="#607b65" d="m0 610 340-160 300 195 390-260 360 220 330-100 200 140v435H0Z"/><path fill="url(#water)" d="M0 665h1920v415H0z"/><path fill="#294c3b" d="m0 1080 450-260 240 100 180 160Zm1120 0 340-240 460-70v310Z"/></svg>`;
async function setup(page: import('@playwright/test').Page, state: ScreenState) {
  await page.route('**/api/state', route => route.fulfill({ json: state }));
  await page.route('**/api/photos/demo.jpg', route => route.fulfill({ contentType: 'image/svg+xml', body: picture }));
  await page.goto('/'); await expect(page.locator('.clock')).toHaveText('10:20');
  await expect(page.locator('.background img')).toHaveCount(1);
  await expect.poll(() => page.locator('.layer').evaluate(e => getComputedStyle(e).opacity)).toBe('1');
}
test('landscape keeps compact event heights with titles above full-width addresses', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1920, height: 1080 }); await setup(page, fixture());
  await expect(page.locator('.event')).toHaveCount(6);
  await expect(page.getByText('끝난 일정')).toHaveCount(0);
  await expect(page.locator('.agenda').first().locator('.more')).toHaveText('+ 6개');
  await expect(page.locator('.event').first().locator('time')).toHaveText('10:30 - 11:30');
  await expect(page.locator('.event').first().locator('svg')).toHaveAttribute('aria-label', '장소');
  const geometry = await page.evaluate(() => {
    const box = document.querySelector('.bottom')!.getBoundingClientRect();
    const row = document.querySelector('.event')!.getBoundingClientRect();
    const time = document.querySelector('.event time')!.getBoundingClientRect();
    const location = document.querySelector('.event .location')!.getBoundingClientRect();
    const title = document.querySelector('.event .title')!.getBoundingClientRect();
    return { panel: box.height, row: row.height, timeY: time.y, titleY: title.y, titleBottom: title.bottom, locationY: location.y, locationBottom: location.bottom, rowBottom: row.bottom, locationWidth: location.width, rowWidth: row.width, overflow: document.querySelectorAll('.overflow').length };
  });
  expect(geometry.panel).toBeLessThan(1080 * .30); expect(geometry.row).toBeLessThanOrEqual(55);
  expect(Math.abs(geometry.timeY - geometry.titleY)).toBeLessThan(8); expect(geometry.locationY - geometry.titleBottom).toBeGreaterThanOrEqual(3.9);
  expect(geometry.rowBottom - geometry.locationBottom).toBeGreaterThanOrEqual(5);
  expect(geometry.locationWidth).toBeGreaterThan(geometry.rowWidth * .95);
  const alignment = await page.locator('.agenda').first().locator('.event').evaluateAll(rows => rows.map(row => {
    const bounds = row.getBoundingClientRect();
    const title = row.querySelector('.title')!.getBoundingClientRect();
    return title.top - bounds.top;
  }));
  expect(Math.max(...alignment) - Math.min(...alignment)).toBeLessThan(1);
  expect(await page.locator('.location').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(13.8, 1);
  expect(errors).toEqual([]);
  await mkdir('release/previews', { recursive: true }); await page.screenshot({ path: 'release/previews/landscape.png' });
});
test('portrait preserves clock/date/weather; today spans both columns, tomorrow follows the configured limit next to month', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 1920 }); await setup(page, fixture());
  await expect(page.locator('main')).toHaveClass(/portrait/);
  await expect(page.locator('.weather-detail')).toContainText('10%'); await expect(page.locator('.temperature')).toContainText('14°'); await expect(page.locator('.weather-detail')).toContainText('최고 17°'); await expect(page.locator('.date')).toBeVisible();
  await expect(page.locator('.agenda').nth(1).locator('.event')).toHaveCount(3);
  await expect(page.locator('.agenda').nth(1).locator('.more')).toHaveText('+ 4개');
  const layout = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.bottom>*')].map(e => e.getBoundingClientRect());
    return boxes.map(b => ({ x: b.x, y: b.y, width: b.width, right: b.right, bottom: b.bottom }));
  });
  expect(layout[0].width).toBeGreaterThan(layout[1].width); expect(layout[1].y).toBeGreaterThan(layout[0].y);
  expect(Math.abs(layout[1].y - layout[2].y)).toBeLessThan(2); expect(layout[2].x).toBeGreaterThan(layout[1].x);
  await page.screenshot({ path: 'release/previews/portrait.png' });
});
test('rotation swaps dimensions and responsive layout without hiding the header', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); const state = fixture(); state.settings.rotation = 90; await setup(page, state);
  await expect(page.locator('main')).toHaveClass(/portrait/); await expect(page.locator('.clock')).toBeVisible();
  expect(await page.locator('main').evaluate(e => ({ width: (e as HTMLElement).offsetWidth, height: (e as HTMLElement).offsetHeight }))).toEqual({ width: 1080, height: 1920 });
});
test('invalid config names the field and disappears after corrected configuration arrives', async ({ page }) => {
  const state = fixture(); state.errors = [{ path: 'background.interval.every', message: 'minute 간격은 60의 약수여야 합니다' }];
  await setup(page, state); await expect(page.getByRole('alert')).toContainText('background.interval.every');
  state.errors = []; await page.reload(); await expect(page.getByRole('alert')).toHaveCount(0);
});
test('long titles and locations never increase row height', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); const state = fixture();
  state.events.forEach(e => { e.title = 'Very long title '.repeat(30); e.location = 'Very long address '.repeat(30); });
  await setup(page, state);
  for (const row of await page.locator('.event').all()) expect((await row.boundingBox())!.height).toBeLessThanOrEqual(55);
  await expect(page.locator('.overflow').first()).toBeVisible();
});
test('empty today stays visible and an empty tomorrow advances to the next event date within 30 days', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); const state = fixture();
  state.events = [{ ...state.events[1], start: '2026-11-08T13:00:00+09:00', end: '2026-11-08T14:00:00+09:00' }];
  await setup(page, state);
  await expect(page.locator('.agenda').first()).toContainText('오늘 일정이 비어 있어요');
  await expect(page.locator('.agenda').nth(1).locator('h2')).toContainText('11월 8일');
  await expect(page.locator('.day[aria-label="2026-11-08"] .dots i')).toHaveCount(1);
  state.events = []; await page.reload();
  await expect(page.locator('.agenda').nth(1)).toContainText('30일 안에 예정된 일정이 없어요');
});
test('photo changes preload and fade, and a failed image preserves the last good photo', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); const state = fixture();
  await page.route('**/api/photos/next.jpg', route => route.fulfill({ contentType: 'image/svg+xml', body: picture.replaceAll('#324e43', '#47586e') }));
  state.photos.next = { id: 'next', name: 'Next', url: '/api/photos/next.jpg' };
  await setup(page, state);
  await expect(page.locator('.background img')).toHaveCount(1);
  state.photos.current = state.photos.next; state.photos.next = null;
  await expect(page.locator('.background img').last()).toHaveAttribute('src', '/api/photos/next.jpg', { timeout: 15000 });
  await expect(page.locator('.background img')).toHaveCount(1);
  state.photos.current = { id: 'broken', name: 'Broken', url: '/api/photos/broken.jpg' };
  await page.route('**/api/photos/broken.jpg', route => route.fulfill({ status: 404, body: 'missing' }));
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('halo-state') || '{}').photos?.current?.id), { timeout: 15000 }).toBe('broken');
  await expect(page.locator('.background img')).toHaveAttribute('src', '/api/photos/next.jpg');
});
test('last received photo and weather remain when the local API temporarily fails', async ({ page }) => {
  await setup(page, fixture());
  await expect(page.locator('.background img')).toHaveCount(1);
  await page.route('**/api/state', route => route.abort());
  await page.reload();
  await expect(page.locator('.temperature')).toContainText('14°');
  await expect(page.locator('.background img')).toHaveCount(1);
  await expect(page.locator('.status')).toContainText('다시 연결');
});

test('kiosk page hides the pointer on links and disables automatic translation', async ({ page }) => {
  await setup(page, fixture());
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  expect(await page.locator('.credits a').evaluate(e => getComputedStyle(e).cursor)).toBe('none');
  expect(await page.locator('.top').evaluate(e => getComputedStyle(e).textShadow)).not.toBe('none');
});
test('ambient margins use photo colors, can be disabled, and snow labels keep the daily percentage', async ({ page }) => {
  const state = fixture(); state.settings.fit = 'contain'; state.settings.ambient = 'palette'; state.settings.ambientStrength = .7;
  state.photos.current!.palette = ['#c35938', '#3459a0', '#765765'];
  state.weather!.precipitationType = 'snow'; state.weather!.rain = 30;
  await page.setViewportSize({ width: 1920, height: 1080 }); await setup(page, state);
  await expect(page.locator('.ambient')).toHaveCount(1);
  expect(await page.locator('.ambient').evaluate(e => getComputedStyle(e).backgroundImage)).toContain('195, 89, 56');
  await page.route('**/api/photos/demo.jpg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200"><rect width="800" height="1200" fill="#c35938"/><path d="M0 700 400 350 800 700v500H0Z" fill="#3459a0"/></svg>' }));
  await page.reload();
  await expect(page.locator('.background img')).toHaveJSProperty('naturalWidth', 800);
  await expect.poll(() => page.locator('.layer').evaluate(e => getComputedStyle(e).opacity)).toBe('1');
  await page.screenshot({ path: 'release/previews/ambient-landscape.png' });
  await expect(page.locator('.weather-detail')).toContainText('눈 30%');
  for (const strength of [0, .7, 1]) {
    state.settings.ambientStrength = strength; await page.reload();
    expect(await page.locator('.ambient').evaluate(e => Number(getComputedStyle(e).opacity))).toBe(strength);
    expect(await page.locator('.ambient').evaluate(e => getComputedStyle(e).filter)).toBe('saturate(1.65) brightness(1.35)');
    expect(await page.locator('.background img').evaluate(e => getComputedStyle(e).filter)).toBe('none');
  }
  state.settings.ambient = 'off'; await page.reload(); await expect(page.locator('.ambient')).toHaveCount(0);
  state.settings.ambient = 'palette'; state.settings.fit = 'cover'; await page.reload(); await expect(page.locator('.ambient')).toHaveCount(0);
});
test('feedback center prioritizes configuration errors, restores status after correction, and rejects broken snapshots', async ({ page }) => {
  const state = fixture(); await setup(page, state);
  state.errors = [{ path: 'display.rotation', message: '허용된 값을 입력해 주세요.' }];
  state.status.weather.stale = true;
  await page.reload(); await expect(page.getByRole('alert')).toContainText('display.rotation');
  await expect(page.locator('.status')).toBeEmpty();
  state.errors = []; await page.reload(); await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('저장된 정보');
  await page.route('**/api/state', route => route.fulfill({ json: { settings: {}, status: {} } }));
  await page.reload(); await expect(page.locator('.clock')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('다시 연결');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('halo-state', JSON.stringify({ settings: {}, status: {} })));
  await page.reload(); await expect(page.getByRole('alert')).toContainText('Reconnecting');
});
test('English configuration feedback and photo warnings share one localized message catalog', async ({ page }) => {
  const state = fixture(); state.settings.locale = 'en-US';
  state.errors = [{ path: 'weather.latitude', message: 'legacy message', issue: { code: 'config_max', values: { maximum: 90 } } }];
  await setup(page, state);
  await expect(page.getByRole('alert')).toContainText('Enter a value of at most 90.');
  state.errors = []; state.status.photoIssue = { code: 'photos_skipped', values: { count: 2 } };
  state.status.photos = '사진 오류';
  await page.reload(); await expect(page.getByRole('status')).toHaveText('Unreadable photos skipped: 2.');
});
