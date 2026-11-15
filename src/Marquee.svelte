<script lang="ts">
  import { onMount } from 'svelte';
  export let text: string;
  let box: HTMLSpanElement;
  let content: HTMLSpanElement;
  let travel = 0;
  function measure() { if (box && content) travel = Math.max(0, content.scrollWidth - box.clientWidth); }
  $: if (text) queueMicrotask(measure);
  onMount(() => { const observer = new ResizeObserver(measure); observer.observe(box); measure(); return () => observer.disconnect(); });
</script>
<span class="clip" bind:this={box} aria-label={text} style={`--travel:-${travel}px;--duration:${Math.max(10, travel / 22 + 6)}s`}><span class:overflow={travel > 2} bind:this={content} aria-hidden="true">{text}</span></span>
<style>
  .clip{display:block;min-width:0;overflow:hidden;white-space:nowrap}
  .clip>span{display:inline-block;white-space:nowrap;vertical-align:bottom}
  .overflow{animation:pan var(--duration) linear infinite}
  @keyframes pan{0%,18%{transform:translateX(0)}45%,68%{transform:translateX(var(--travel))}95%,100%{transform:translateX(0)}}
  @media(prefers-reduced-motion:reduce){.overflow{animation:none}.clip{overflow-x:auto}}
</style>
