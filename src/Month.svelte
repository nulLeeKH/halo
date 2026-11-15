<script lang="ts">
  import type { DateTime } from 'luxon';
  import { monthCells } from '../shared/calendar.js';
  import type { DisplayEvent, Holiday } from '../shared/types.js';
  export let now: DateTime;
  export let holidays: Holiday[];
  export let events: DisplayEvent[];
  export let weekStart: 'sunday' | 'monday';
  export let locale: string;
  $: cells = monthCells(now, weekStart, holidays, events);
  $: names = locale === 'ko-KR' ? ['일', '월', '화', '수', '목', '금', '토'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  $: days = weekStart === 'monday' ? [...names.slice(1), names[0]] : names;
</script>
<section class="month" aria-label={locale === 'ko-KR' ? '월간 달력' : 'Month calendar'}>
  <h2>{now.setLocale(locale).toFormat(locale === 'ko-KR' ? 'M월' : 'LLLL')}<span>{now.year}</span></h2>
  <div class="grid">
    {#each days as name}<div class="dayname">{name}</div>{/each}
    {#each cells as cell (cell.key)}
      <div class="day" class:today={cell.today} class:outside={cell.outside} class:holiday={!!cell.holiday} class:sunday={cell.date.weekday === 7} class:saturday={cell.date.weekday === 6} aria-label={`${cell.key}${cell.holiday ? ' ' + cell.holiday : ''}`} title={cell.holiday}>
        <span>{cell.date.day}</span>
        <div class="dots">{#each cell.colors.slice(0, 3) as color}<i style={`background:${color}`}></i>{/each}</div>
      </div>
    {/each}
  </div>
  {#if cells.some(c => c.holiday && !c.outside)}<div class="holiday-names"><Marquee text={cells.filter(c => c.holiday && !c.outside).map(c => `${c.date.day} ${c.holiday}`).join(' · ')}/></div>{/if}
</section>
<script context="module" lang="ts">
  import Marquee from './Marquee.svelte';
</script>
<style>
  .month{min-width:0}
  h2{font-size:var(--heading);font-weight:500;margin:0 0 .4em;display:flex;justify-content:space-between;gap:1em;align-items:baseline}
  h2 span{font-size:.67em;font-weight:400;color:var(--muted)}
  .grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));column-gap:.15em;row-gap:.05em;text-align:center;font-size:var(--month-font)}
  .dayname{font-size:.75em;color:var(--muted);padding-bottom:.25em}
  .day{line-height:1.05;padding:.12em 0 .02em;border-radius:.3em;min-width:0}
  .outside{opacity:.28}.sunday,.holiday{color:#eeb4aa}.saturday{color:#adc9e9}
  .today{background:#ecdec0;color:#1a2027;box-shadow:0 1px 8px #0002}
  .dots{height:.22em;display:flex;justify-content:center;gap:.13em;align-items:center}
  i{display:block;width:.14em;height:.14em;border-radius:50%}
  .holiday-names{font-size:calc(var(--month-font) * .62);color:#eeb4aa;margin-top:.45em;min-width:0}
</style>
