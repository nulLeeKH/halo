<script lang="ts">
  import type { ScreenFeedback } from '../shared/feedback.js';
  export let feedback: ScreenFeedback;
  export let placement: 'status' | 'blocking';
</script>

{#if placement === 'status'}
  <div class="status" role="status" aria-live="polite" aria-atomic="true">{feedback.status.join(' · ')}</div>
{:else if feedback.blocking}
  <section class="error" role="alert" aria-live="assertive">
    {#if feedback.blocking.kind === 'configuration'}
      <div class="error-brand">HALO</div>
      <h1>{feedback.blocking.title}</h1>
      <p>config.yaml</p>
      <ul>{#each feedback.blocking.errors as error}<li><code>{error.path}</code><span>{error.message}</span></li>{/each}</ul>
      <p>{feedback.blocking.hint}</p>
    {:else}
      <h1>HALO</h1><p>{feedback.blocking.message}</p>
    {/if}
  </section>
{/if}

<style>
  .status{flex:1;text-align:center;max-width:50%}
  .error{position:absolute;z-index:5;left:50%;top:50%;transform:translate(-50%,-50%);width:min(80%,900px);max-height:80%;overflow:auto;padding:calc(45px * var(--scale));border-radius:18px;background:#151c24f5;box-shadow:0 15px 100px #0005;font-size:max(14px,calc(24px * var(--scale)));cursor:auto}
  .error h1{font-size:1.5em;font-weight:500}.error-brand{letter-spacing:.3em;font-size:.75em;color:#becfb7}.error p{color:#cfdbca}.error ul{padding:0;list-style:none}.error li{display:flex;flex-direction:column;gap:.4em;margin:1em 0}.error code{color:#e6c49e}.error span{font-size:.8em}
</style>
