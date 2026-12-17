<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { muted, toggleMute } from './ambientSound.js';
  import { motionPaused } from './motionPause.js';
  import { SALES_MODE } from './sales.js';
  import ShallowsPreview from './ShallowsPreview.svelte';
  import ShallowsWanderArrows from './ShallowsWanderArrows.svelte';

  const siteBase = import.meta.env.BASE_URL;
  export let onOpenOooGen = () => {};
  export let onScrollToContent = () => {};
  export let onScrollToArchive = () => {};

  let section;
  let stage;
  let wanderButton;
  let exploreCard;
  let scene = null;
  let status = 'idle';
  let message = '';
  let destroyed = false;
  let viewMode = 'preview';
  let stillWater = false;
  let waterQuality = 'rich';
  let preferredQuality = 'auto';

  async function showView(nextMode) {
    viewMode = nextMode;
    scene?.setMode(nextMode);
    await tick();
    if (nextMode === 'explore') exploreCard?.focus();
    else wanderButton?.focus();
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && viewMode === 'explore') {
      event.preventDefault();
      showView('preview');
    }
  }

  let isMuted = false;
  const unsubMuted = muted.subscribe((value) => {
    isMuted = value;
    scene?.setSound(!value);
  });

  function handleStatus(next) {
    if (next.kind === 'sound-failed') return;
    if (next.kind === 'quality') { waterQuality = next.quality; return; }
    status = next.kind;
    message = next.message || '';
    if ((status === 'failed' || status === 'context-lost') && viewMode === 'explore') showView('preview');
  }

  async function mountScene() {
    if (scene || status === 'loading' || destroyed) return;
    status = 'loading';
    try {
      const { createShallows } = await import('./shallows/createShallows.js');
      if (destroyed || stillWater) { status = 'idle'; return; }
      if (scene) return;
      scene = createShallows(stage, {
        sound: !isMuted,
        initialPaused: $motionPaused,
        initialMode: viewMode,
        initialQuality: preferredQuality,
        onStatus: handleStatus,
        onBoatEgg: onOpenOooGen,
      });
      waterQuality = scene.getQuality?.() || 'rich';
    } catch (error) {
      console.error('[shallows]', error);
      status = 'failed';
      message = 'The water could not load here.';
    }
  }

  function toggleWaterQuality() {
    const next = waterQuality === 'rich' ? 'low' : 'rich';
    waterQuality = next;
    scene?.setQuality(next);
    try { localStorage.setItem('ooo-water-quality', next); } catch {}
  }

  $: scene?.setPaused?.($motionPaused);

  let nearObserver;
  onMount(() => {
    try {
      const savedQuality = localStorage.getItem('ooo-water-quality');
      if (savedQuality === 'rich' || savedQuality === 'low') preferredQuality = savedQuality;
    } catch {}
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => {
      stillWater = preference.matches;
      if (stillWater) {
        scene?.dispose();
        scene = null;
        status = 'idle';
        viewMode = 'preview';
      } else mountScene();
    };
    stillWater = preference.matches;
    preference.addEventListener('change', updateMotion);
    nearObserver = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        nearObserver.disconnect();
        if (!stillWater) mountScene();
      }
    }, { rootMargin: '100% 0px' });
    nearObserver.observe(section);
    return () => preference.removeEventListener('change', updateMotion);
  });

  onDestroy(() => {
    destroyed = true;
    unsubMuted();
    nearObserver?.disconnect();
    scene?.dispose();
    scene = null;
  });
</script>

<svelte:window on:keydown={onKeydown} />

<section id="shallows" class="hero" class:exploring={viewMode === 'explore'} class:scene-unavailable={status === 'failed' || status === 'context-lost'} bind:this={section} aria-label="Out of Office water">
  <div class="stage" bind:this={stage}>
    <picture class="water-still" aria-hidden="true">
      <source media="(max-width: 700px)" srcset={`${siteBase}hero-water-mobile.jpg`} />
      <img src={`${siteBase}hero-water-desktop.jpg`} alt="" fetchpriority="high" decoding="async" />
    </picture>
  </div>

  {#if viewMode === 'preview'}
    <div class="preview-wash" aria-hidden="true"></div>
      <ShallowsPreview {onScrollToArchive} {onOpenOooGen} />

    <button type="button" class="scroll-cue" aria-label="Scroll to the rest of the page" on:click={onScrollToContent}>↓</button>
    {#if !stillWater}
    {#if status === 'ready'}
      <ShallowsWanderArrows />
    {/if}
    <button type="button" class="wander-button ui-action" bind:this={wanderButton} disabled={stillWater || status !== 'ready'} on:click={() => showView('explore')}>
      Wander the water
    </button>
    {/if}
  {:else}
    <div class="explore-card" tabindex="-1" bind:this={exploreCard}>
      <p class="explore-hint">Drag to wander. Tap to ripple.</p>
      <div class="explore-actions">
        <button type="button" class="back-button" on:click={() => showView('preview')}>Back to the page</button>
        <button type="button" on:click={() => scene?.resetView()}>Reset view</button>
        <button type="button" class="quality-button" aria-pressed={waterQuality === 'low'} on:click={toggleWaterQuality}>Water: {waterQuality === 'rich' ? 'Rich' : 'Low'}</button>
      </div>
    </div>
  {/if}

  {#if status === 'loading'}
    <p class="scene-status loading-status" role="status">The water is loading…</p>
  {:else if status === 'failed' || status === 'context-lost'}
    <p class="scene-status" role="status">{message}</p>
  {/if}
</section>

<style>
  /* Hallmark · macrostructure: Crossing water hero · tone: calm · anchor hue: deep water */
  /* Hallmark · pre-emit critique: P5 H5 E4 S5 R5 V4 */
  .hero {
    --hero-ink: var(--color-ink, #243e3c);
    --hero-deep: var(--color-deep, #376a65);
    --hero-paper: var(--color-paper, #f2f0e9);
    --hero-card: #faf8f2;
    --hero-muted: #455654;
    --hero-line: #cdc9b8;
    --hero-dash: #b4b1a0;
    --hero-tape: rgb(122 174 168 / .6);
    --hero-shadow: rgb(36 62 60 / .14);
    --hero-card-shadow: rgb(36 62 60 / .12);
    /* Site-wide Gelasio (app.css, owner pick T1) — no separate hero copy. */
    --hero-display: var(--serif, 'Gelasio', Georgia, serif);
    --hero-body: system-ui, -apple-system, 'Segoe UI', sans-serif;
    position: relative;
    isolation: isolate;
    /* A floor, not a fixed height: on short windows or with larger text
       spacing the copy pushes the hero taller instead of being cut off. */
    min-height: max(590px, 100vh);
    overflow: hidden;
    color: var(--hero-ink);
    background: var(--hero-paper);
    font-family: var(--hero-body);
  }
  .stage { position: absolute; inset: 0; z-index: 0; }
  .water-still, .water-still img { display: block; width: 100%; height: 100%; }
  .water-still { position: absolute; inset: 0; }
  .water-still img { object-fit: cover; object-position: center; }
  .stage :global(.shallows-canvas) { position: absolute; inset: 0; display: block; width: 100%; height: 100%; pointer-events: none; }
  .exploring .stage :global(.shallows-canvas) { pointer-events: auto; }
  .scene-unavailable .stage :global(.shallows-canvas) { visibility: hidden; }
  .stage :global(.shallows-canvas:focus-visible) { outline: 3px solid var(--hero-paper); outline-offset: -6px; }
  /* Fixed RGB, not color-mix(): Safari before 16.2 drops color-mix, which removed
     this wash and the card backgrounds (hero text unreadable over night water).
     The values are --color-paper (242 240 233) and --hero-card. */
  .preview-wash {
    position: absolute; inset: 0; z-index: 1; pointer-events: none;
    background: linear-gradient(90deg, rgb(242 240 233 / .95) 0%, rgb(242 240 233 / .92) 38%, transparent 64%);
  }
  button { cursor: pointer; font: inherit; }
  button:focus-visible { outline: 3px solid var(--hero-ink); outline-offset: 4px; }
  .wander-button { position: absolute; z-index: 3; right: clamp(16px, 4.45vw, 64px); bottom: max(40px, env(safe-area-inset-bottom)); height: 46px; padding: 0 16px; border: 2px solid var(--hero-ink); border-radius: 99px; background: rgb(250 248 242 / .94); color: var(--hero-ink); font-size: 13px; font-weight: 500; white-space: nowrap; }
  .wander-button:hover { background: var(--hero-card); }
  .wander-button:disabled { opacity: .5; cursor: not-allowed; }
  .scroll-cue { position: absolute; z-index: 2; bottom: 30px; left: 50%; width: 44px; height: 44px; transform: translateX(-50%); border: 0; background: transparent; color: var(--hero-ink); font-size: 26px; }
  /* Frosted glass: the water shows through, blurred, under a paper tint (ink in
     the dark theme). Tint strength, label colours and the soft text halo were set
     by measuring text contrast over the live water (scripts/check-explore-glass.mjs:
     at least 4.5:1 at 390 and 1440, light and dark, horizon and stones). */
  .explore-card {
    --glass-tint: rgb(242 240 233 / .6);
    --glass-tint-solid: rgb(250 248 242 / .94);
    --glass-edge: rgb(255 255 255 / .6);
    --glass-text: var(--hero-ink);
    --glass-halo: 0 0 6px rgb(242 240 233 / .7);
    --glass-button: rgb(250 248 242 / .38);
    --glass-button-edge: rgb(36 62 60 / .85);
    --glass-primary: rgb(36 62 60 / .84);
    --glass-primary-text: var(--hero-card);
    --glass-hover: var(--hero-ink);
    --glass-hover-text: var(--hero-card);
    --glass-focus: var(--hero-ink);
    position: absolute; z-index: 2; bottom: max(80px, env(safe-area-inset-bottom)); left: clamp(16px, 4.45vw, 64px); width: min(380px, calc(100% - 32px)); padding: 22px;
    border: 1px solid var(--glass-edge); border-radius: 14px;
    background: var(--glass-tint);
    -webkit-backdrop-filter: blur(16px) saturate(1.3);
    backdrop-filter: blur(16px) saturate(1.3);
    box-shadow: 0 12px 32px rgb(36 62 60 / .16), inset 0 1px 0 rgb(255 255 255 / .35);
    color: var(--glass-text);
  }
  :global(html[data-theme="dark"]) .explore-card {
    --glass-tint: rgb(36 62 60 / .75); /* .75 keeps the hint above 4.5:1 even over white foam */
    --glass-tint-solid: rgb(30 48 47 / .95);
    --glass-edge: rgb(242 240 233 / .24);
    --glass-text: var(--hero-paper);
    --glass-halo: 0 0 8px rgb(20 36 35 / .8);
    --glass-button: rgb(20 36 35 / .2);
    --glass-button-edge: rgb(242 240 233 / .8);
    --glass-primary: rgb(242 240 233 / .9);
    --glass-primary-text: var(--hero-ink);
    --glass-hover: var(--hero-paper);
    --glass-hover-text: var(--hero-ink);
    --glass-focus: var(--hero-paper);
    box-shadow: 0 12px 32px rgb(0 0 0 / .3), inset 0 1px 0 rgb(242 240 233 / .12);
  }
  /* No backdrop blur (older browsers): a near-solid tint keeps the text readable. */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    .explore-card { background: var(--glass-tint-solid); }
  }
  .explore-card:focus-visible, .explore-actions button:focus-visible { outline: 3px solid var(--glass-focus); outline-offset: 4px; }
  .explore-hint { margin: 0 0 16px; font-size: 16px; line-height: 1.4; text-shadow: var(--glass-halo); }
  .explore-actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .explore-actions button { min-height: 46px; padding: 0 19px; border: 2px solid var(--glass-button-edge); border-radius: 99px; background: var(--glass-button); color: var(--glass-text); font-size: 15px; font-weight: 500; white-space: nowrap; text-shadow: var(--glass-halo); }
  .explore-actions .back-button { background: var(--glass-primary); border-color: transparent; color: var(--glass-primary-text); text-shadow: none; }
  .explore-actions button:hover { background: var(--glass-hover); border-color: var(--glass-hover); color: var(--glass-hover-text); text-shadow: none; }
  .explore-actions .back-button:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
  .scene-status { position: absolute; z-index: 4; top: 102px; right: 30px; max-width: 220px; margin: 0; padding: 7px 11px; border-radius: 5px; background: var(--hero-card); font-size: .75rem; }
  .loading-status { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  @media (max-width: 700px) {
    /* A column: copy from the top, the auto-reply pushed to the bottom. On short
       phones (iPhone SE/8) the card used to cover the CTA; now the hero grows. */
    .hero { display: flex; flex-direction: column; box-sizing: border-box; min-height: 720px; padding-bottom: 82px; }
    .water-still img { object-position: center; }
    .preview-wash { background: linear-gradient(180deg, rgb(242 240 233 / .94) 0%, rgb(242 240 233 / .72) 42%, rgb(242 240 233 / .20) 68%, transparent 88%); }
    .scroll-cue { display: none; }
    .wander-button { right: 16px; bottom: max(28px, env(safe-area-inset-bottom)); }
    .scene-status { top: auto; right: auto; left: 20px; bottom: 82px; }
  }
  @media (max-width: 350px) {
    .explore-card { padding: 18px; }
    .explore-actions button { padding: 0 14px; font-size: 14px; }
  }
  @supports (min-height: 100svh) { @media (max-width: 700px) { .hero { min-height: max(720px, 100svh); } } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; } }
</style>
