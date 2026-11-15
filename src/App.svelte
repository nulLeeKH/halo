<script lang="ts">
  import { onMount } from 'svelte';
  import { DateTime } from 'luxon';
  import type { ScreenState } from '../shared/types.js';
  import { eventsForDay, nextAgendaDay } from '../shared/calendar.js';
  import PhotoBackground from './PhotoBackground.svelte';
  import Agenda from './Agenda.svelte';
  import Month from './Month.svelte';
  import FeedbackCenter from './FeedbackCenter.svelte';
  import { screenFeedback } from '../shared/feedback.js';
  import { BACKGROUND_DEFAULTS } from '../shared/defaults.js';
  import { readScreenState } from '../shared/screen-state.js';
  let state: ScreenState | null = null;
  let clock = Date.now(), offset = 0, connected = true, failed = false;
  let width = window.innerWidth, height = window.innerHeight;
  let boundary: ReturnType<typeof setTimeout>;
  let disposed = false, fetching = false;
  $: settings = state?.settings;
  $: now = DateTime.fromMillis(clock + offset, { zone: settings?.timezone ?? 'Asia/Seoul' });
  $: currentDay = now.toISODate()!;
  $: calendarDate = DateTime.fromISO(currentDay, { zone: settings?.timezone ?? 'Asia/Seoul' });
  $: locale = settings?.locale ?? 'ko-KR';
  $: rotated = settings?.rotation === 90 || settings?.rotation === 270;
  $: displayWidth = rotated ? height : width;
  $: displayHeight = rotated ? width : height;
  $: portrait = settings?.layout === 'portrait' || (settings?.layout !== 'landscape' && displayHeight > displayWidth);
  $: today = eventsForDay(state?.events ?? [], now, now);
  $: upcoming = nextAgendaDay(state?.events ?? [], calendarDate);
  $: upcomingTitle = !upcoming.found ? (locale === 'ko-KR' ? '다가오는 일정' : 'Upcoming') : upcoming.date.hasSame(now.plus({ days: 1 }), 'day') ? (locale === 'ko-KR' ? '내일' : 'Tomorrow') : upcoming.date.setLocale(locale).toFormat(locale === 'ko-KR' ? 'M월 d일 (ccc)' : 'LLL d (ccc)');
  $: precipitationType = state?.weather?.precipitationType ?? ([71, 73, 75, 77, 85, 86].includes(state?.weather?.code ?? -1) ? 'snow' : 'rain');
  $: feedback = screenFeedback(state, connected, failed, locale);
  function weatherName(code: number): string {
    const ko = locale === 'ko-KR';
    if (code === 0) return ko ? '맑음' : 'Clear';
    if (code <= 3) return ko ? '구름' : 'Cloudy';
    if (code <= 48) return ko ? '안개' : 'Fog';
    if (code <= 67 || (code >= 80 && code <= 82)) return ko ? '비' : 'Rain';
    if (code <= 86) return ko ? '눈' : 'Snow';
    return ko ? '뇌우' : 'Thunderstorm';
  }
  async function refresh() {
    if (fetching || disposed) return; fetching = true;
    try {
      const response = await fetch('/api/state', { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      if (!response.ok) throw new Error();
      const next = readScreenState(await response.json());
      if (!next) throw new Error('Invalid screen state');
      clock = Date.now(); offset = Date.parse(next.serverTime) - clock; state = next; connected = true; failed = false;
      try { const serial = JSON.stringify({ ...next, serverTime: '' }); if (localStorage.getItem('halo-state') !== serial) localStorage.setItem('halo-state', serial); } catch { /* Disk caching is optional in the browser. */ }
      clearTimeout(boundary);
      boundary = setTimeout(() => void refresh(), Math.min(2147483647, Math.max(250, Date.parse(next.photos.changesAt) - (Date.now() + offset) + 50)));
    } catch { connected = false; failed = true; }
    finally { fetching = false; }
  }
  async function heartbeat() { try { await fetch('/api/heartbeat', { method: 'POST', signal: AbortSignal.timeout(4000) }); } catch { /* The supervisor recovers a frozen page. */ } }
  onMount(() => {
    try { const cached = readScreenState(JSON.parse(localStorage.getItem('halo-state') ?? 'null'), true); if (cached) state = cached; } catch { /* Start clean. */ }
    void refresh(); void heartbeat();
    const tick = setInterval(() => { clock = Date.now(); }, 1000);
    const poll = setInterval(() => void refresh(), 10000);
    const beat = setInterval(() => void heartbeat(), 15000);
    function resize() { width = window.innerWidth; height = window.innerHeight; }
    function recover() { void refresh(); } window.addEventListener('resize', resize); window.addEventListener('online', recover);
    return () => { disposed = true; clearInterval(tick); clearInterval(poll); clearInterval(beat); clearTimeout(boundary); window.removeEventListener('resize', resize); window.removeEventListener('online', recover); };
  });
</script>

<main class:portrait class="display" style={`width:${displayWidth}px;height:${displayHeight}px;transform:translate(-50%,-50%) rotate(${settings?.rotation ?? 0}deg);--scale:${Math.max(0.3, Math.min(displayWidth / (portrait ? 1080 : 1920), displayHeight / (portrait ? 1920 : 1080)))}`}>
  <PhotoBackground current={state?.photos.current ?? null} next={state?.photos.next ?? null} fit={settings?.fit ?? BACKGROUND_DEFAULTS.fit} ambient={settings?.ambient ?? BACKGROUND_DEFAULTS.ambient} ambientStrength={settings?.ambientStrength ?? BACKGROUND_DEFAULTS.ambient_strength} fade={settings?.fadeSeconds ?? BACKGROUND_DEFAULTS.fade_seconds} dim={settings?.dimOpacity ?? BACKGROUND_DEFAULTS.dim_opacity}/>
  <div class="shade"></div>
  <header class="top">
    <div class="clock-block"><div class="clock">{now.toFormat('HH:mm')}</div><div class="date">{now.setLocale(locale).toFormat(locale === 'ko-KR' ? 'yyyy년 M월 d일 cccc' : 'cccc, LLLL d, yyyy')}</div></div>
    <section class="weather" aria-label={locale === 'ko-KR' ? '날씨' : 'Weather'}>
      {#if state?.weather}
        <div class="current-label">{locale === 'ko-KR' ? '현재' : 'Now'}</div><div class="temperature">{Math.round(state.weather.temperature)}°<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">{#if state.weather.code === 0}<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>{:else}<path d="M6 18a5 5 0 1 1 1-10 7 7 0 0 1 13 4 3 3 0 0 1-1 6Z"/>{/if}</svg></div>
        <div class="weather-name">{weatherName(state.weather.code)}</div>
        <div class="weather-detail">{locale === 'ko-KR' ? '최저' : 'Low'} {Math.round(state.weather.low)}° · {locale === 'ko-KR' ? '최고' : 'High'} {Math.round(state.weather.high)}° · {precipitationType === 'snow' ? (locale === 'ko-KR' ? '눈' : 'Snow') : precipitationType === 'mixed' ? (locale === 'ko-KR' ? '비·눈' : 'Rain/snow') : (locale === 'ko-KR' ? '비' : 'Rain')} {Math.round(state.weather.rain)}%</div>
      {:else}<div class="temperature">--°</div><div class="weather-detail">{locale === 'ko-KR' ? '날씨 수신 대기' : 'Waiting for weather'}</div>{/if}
    </section>
  </header>
  <div class="bottom">
    <Agenda title={locale === 'ko-KR' ? '오늘' : 'Today'} events={today} date={now} {now} limit={settings?.todayLimit ?? 3} {locale} emptyText={locale === 'ko-KR' ? '오늘 일정이 비어 있어요' : 'Nothing scheduled today'}/>
    <Agenda title={upcomingTitle} events={upcoming.events} date={upcoming.date} {now} limit={settings?.tomorrowLimit ?? 3} {locale} emptyText={locale === 'ko-KR' ? '30일 안에 예정된 일정이 없어요' : 'Nothing scheduled in the next 30 days'}/>
    <Month now={calendarDate} holidays={state?.holidays ?? []} events={state?.events ?? []} weekStart={settings?.weekStart ?? 'sunday'} {locale}/>
  </div>
  <footer><div class="source"><a href="https://open-meteo.com/" target="_blank" rel="noopener" aria-label="Weather data by Open-Meteo">Open-Meteo</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></div><FeedbackCenter {feedback} placement="status"/><div class="credits"><a href="https://studio.nulleekh.com" target="_blank" rel="noopener">Built by BURGESS1977™</a></div></footer>
  <FeedbackCenter {feedback} placement="blocking"/>
</main>

<style>
  :global(*){box-sizing:border-box;cursor:none!important} :global(html),:global(body),:global(#app){margin:0;width:100%;height:100%;overflow:hidden;background:#101713}
  :global(body){font-family:'Noto Sans CJK KR','Noto Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f6f4ee;-webkit-font-smoothing:antialiased;cursor:none}
  .display{position:absolute;left:50%;top:50%;overflow:hidden;--heading:calc(26px * var(--scale));--body:calc(23px * var(--scale));--row-height:calc(54px * var(--scale));--month-font:calc(20px * var(--scale));--muted:#b7bec3;--ink:#f6f4ee}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,#080b106b,transparent 30%,transparent 62%,#080b1070);pointer-events:none}
  .top{position:absolute;top:calc(62px * var(--scale));left:5%;right:5%;display:flex;justify-content:space-between;align-items:flex-start;gap:2em;z-index:2;text-shadow:0 2px 3px #000b,0 0 18px #000d,0 5px 32px #000b}
  .clock{font-size:calc(142px * var(--scale));font-weight:300;line-height:.98;letter-spacing:-.055em;font-variant-numeric:tabular-nums}
  .date{font-size:calc(25px * var(--scale));margin-top:calc(19px * var(--scale));letter-spacing:.045em;color:#eeede6}
  .current-label{font-size:calc(16px * var(--scale));letter-spacing:.06em;color:#d5d9db;margin-bottom:.5em}
  .weather{text-align:right;padding-top:calc(5px * var(--scale))}.temperature{font-size:calc(72px * var(--scale));font-weight:300;line-height:1;display:flex;align-items:center;gap:.25em;justify-content:flex-end;letter-spacing:-.04em}
  .temperature svg{width:.55em;height:.55em;margin-right:.05em}.weather-name{font-size:calc(25px * var(--scale));margin-top:.45em}.weather-detail{font-size:calc(21px * var(--scale));margin-top:.4em;color:#d5d9db}
  .bottom{position:absolute;bottom:5%;left:4%;right:4%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,.46fr);gap:calc(30px * var(--scale));padding:calc(23px * var(--scale)) calc(28px * var(--scale));border:1px solid #ffffff24;border-radius:calc(16px * var(--scale));background:linear-gradient(120deg,#151b20eb,#10161bd6);box-shadow:0 12px 40px #0003,inset 0 1px 0 #ffffff08;z-index:2}
  .portrait .bottom{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:calc(28px * var(--scale)) calc(40px * var(--scale));padding:calc(30px * var(--scale))}
  .portrait .bottom>:global(:first-child){grid-column:1/-1}
  .portrait .top{top:calc(76px * var(--scale));left:6%;right:6%}
  .portrait .clock{font-size:calc(136px * var(--scale))}
  .portrait{--heading:calc(30px * var(--scale));--body:calc(27px * var(--scale));--row-height:calc(64px * var(--scale));--month-font:calc(24px * var(--scale))}
  footer{position:absolute;bottom:1.5%;left:5%;right:5%;display:flex;justify-content:space-between;align-items:center;gap:2em;font-size:calc(14px * var(--scale));line-height:1.6;color:#e0e1db;z-index:2;opacity:.8}
  .source,.credits{flex-shrink:0;opacity:.65}.credits{text-align:right}a{color:inherit;text-decoration:none;cursor:none}
  @media(prefers-reduced-motion:reduce){.bottom{backdrop-filter:none}}
</style>
