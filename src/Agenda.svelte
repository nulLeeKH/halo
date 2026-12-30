<script lang="ts">
  import type { DisplayEvent } from '../shared/types.js';
  import type { DateTime } from 'luxon';
  import { eventTime } from '../shared/calendar.js';
  import Marquee from './Marquee.svelte';
  export let title: string;
  export let events: DisplayEvent[];
  export let date: DateTime;
  export let now: DateTime;
  export let limit = 3;
  export let locale = 'en-US';
  export let emptyText = '';
</script>
<section class="agenda" aria-label={title}>
  <h2>{title}<span>{events.length}{locale === 'ko-KR' ? '개' : ' events'}</span></h2>
  <div class="rows" style={`--rows:${limit}`}>
    {#each events.slice(0, limit) as event (event.id)}
      <div class="event" class:ongoing={!event.allDay && Date.parse(event.start) <= now.toMillis()} style={`--source:${event.color}`}>
        <time>{eventTime(event, date, locale)}</time>
        <div class="title"><Marquee text={event.title}/></div>
        {#if event.location}
          <div class="location"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" role="img" aria-label={locale === 'ko-KR' ? '장소' : 'Location'}><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg><Marquee text={event.location}/></div>
        {/if}
      </div>
    {:else}
      <div class="empty">{emptyText || (locale === 'ko-KR' ? '남은 일정이 없어요' : 'Nothing scheduled')}</div>
    {/each}
  </div>
  <div class="more">{#if events.length > limit}{locale === 'ko-KR' ? `+ ${events.length - limit}개` : `+ ${events.length - limit}`}{/if}</div>
</section>
<style>
  .agenda{min-width:0}
  .event:last-child{border-bottom-color:transparent}
  h2{font-size:var(--heading);font-weight:500;letter-spacing:.015em;margin:0 0 .55em;display:flex;justify-content:space-between;gap:1em;align-items:baseline}
  h2 span{font-size:.67em;font-weight:400;color:var(--muted)}
  .rows{height:calc(var(--rows) * var(--row-height))}
  .event{height:var(--row-height);display:grid;grid-template-columns:max-content minmax(0,1fr);grid-template-rows:minmax(0,1fr) .6em;align-items:center;column-gap:.65em;row-gap:calc(4px * var(--scale));padding:calc(5px * var(--scale)) 0;border-bottom:1px solid #ffffff12;font-size:var(--body);line-height:1;white-space:nowrap}
  time{grid-column:1;grid-row:1;font-size:.78em;color:var(--muted);font-variant-numeric:tabular-nums}
  .title{grid-column:2;grid-row:1;min-width:0;padding-left:.55em;border-left:2px solid var(--source)}
  .ongoing .title{color:#f1dfba}
  .location{grid-column:1/-1;grid-row:2;display:flex;gap:.25em;align-items:center;min-width:0;font-size:.6em;line-height:1;color:var(--muted)}
  svg{width:1em;height:1em;flex:0 0 1em}
  .empty{font-size:calc(var(--body) * .85);color:var(--muted);padding-top:.5em;line-height:1.5}
  .more{height:1.5em;padding-top:.5em;font-size:calc(var(--body) * .72);color:var(--muted)}
</style>
