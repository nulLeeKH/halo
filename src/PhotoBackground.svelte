<script lang="ts">
  import { onDestroy } from 'svelte';
  import { BACKGROUND_DEFAULTS } from '../shared/defaults.js';
  import type { Photo } from '../shared/types.js';
  export let current: Photo | null;
  export let next: Photo | null;
  export let fit: 'cover' | 'contain' = BACKGROUND_DEFAULTS.fit;
  export let ambient: 'palette' | 'off' = BACKGROUND_DEFAULTS.ambient;
  export let ambientStrength: number = BACKGROUND_DEFAULTS.ambient_strength;
  export let fade: number = BACKGROUND_DEFAULTS.fade_seconds;
  export let dim: number = BACKGROUND_DEFAULTS.dim_opacity;
  let layers: { id: string; url: string; palette?: Photo['palette']; visible: boolean }[] = [];
  let requested = ''; let generation = 0; let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const pending = new Map<string, Promise<void>>();
  function load(photo: Photo): Promise<void> {
    if (pending.has(photo.id)) return pending.get(photo.id)!;
    const promise = new Promise<void>((resolve, reject) => {
      const image = new Image(); image.decoding = 'async';
      image.onload = () => { void image.decode().catch(() => {}).then(resolve); };
      image.onerror = () => reject(new Error('Photo unavailable')); image.src = photo.url;
    });
    pending.set(photo.id, promise); return promise;
  }
  function gradient(palette: Photo['palette']): string {
    const colors = palette?.length === 3 && palette.every(c => /^#[0-9a-f]{6}$/i.test(c)) ? palette : ['#415348', '#364958', '#252f36'];
    return `radial-gradient(ellipse at 8% 22%,${colors[0]},transparent 72%),radial-gradient(ellipse at 94% 68%,${colors[1]},transparent 72%),linear-gradient(135deg,${colors[2]},${colors[1]})`;
  }
  function later(callback: () => void, delay: number) { const timer = setTimeout(() => { timers.delete(timer); callback(); }, delay); timers.add(timer); }
  function preload(photo: Photo) { void load(photo).catch(() => pending.delete(photo.id)); }
  async function change(photo: Photo | null) {
    const token = ++generation; requested = photo?.id ?? '';
    if (!photo) { layers = []; return; }
    try {
      await load(photo); if (disposed || token !== generation) return;
      const previous = layers.filter(l => l.visible).slice(-1);
      layers = [...previous, { id: photo.id, url: photo.url, palette: photo.palette, visible: false }];
      // Two frames ensure that the newly inserted layer starts at zero opacity.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (disposed || token !== generation) return;
        layers = layers.map(l => ({ ...l, visible: true }));
        later(() => { if (token === generation) { layers = layers.filter(l => l.id === photo.id); for (const key of pending.keys()) if (key !== photo.id && key !== next?.id) pending.delete(key); } }, fade * 1000 + 50);
      }));
    } catch { pending.delete(photo.id); if (token === generation) later(() => { if (!disposed && current?.id === photo.id) void change(photo); }, 15000); }
  }
  $: if ((current?.id ?? '') !== requested) void change(current);
  $: if (next && next.id !== current?.id) preload(next);
  onDestroy(() => { disposed = true; generation++; for (const timer of timers) clearTimeout(timer); });
</script>
<div class="background" aria-hidden="true">
  <div class="fallback"></div>
  {#each layers as layer (layer.id)}
    <div class="layer" class:visible={layer.visible} style={`transition-duration:${fade}s`}>
      {#if ambient === 'palette' && fit === 'contain'}<div class="ambient" style={`background:${gradient(layer.id === current?.id ? current.palette : layer.palette)};opacity:${ambientStrength}`}></div>{/if}
      <img src={layer.url} alt="" style={`object-fit:${fit}`}/>
    </div>
  {/each}
  <div class="dim" style={`opacity:${dim}`}></div>
</div>
<style>
  .background,.fallback,.dim,.layer,.ambient,img{position:absolute;inset:0;width:100%;height:100%}
  .background{background:#101713;overflow:hidden}
  .fallback{background:radial-gradient(ellipse at 25% 15%,#6b816440,transparent 60%),radial-gradient(ellipse at 80% 80%,#3c687c40,transparent 65%),#101713}
  .layer{opacity:0;transition:opacity 2s ease;background:#101713}
  .layer.visible{opacity:1}
  img{object-position:center}
  .ambient{pointer-events:none;filter:saturate(1.65) brightness(1.35)}
  .dim{background:#000;pointer-events:none}
  @media(prefers-reduced-motion:reduce){.layer{transition-duration:0s!important}}
</style>
