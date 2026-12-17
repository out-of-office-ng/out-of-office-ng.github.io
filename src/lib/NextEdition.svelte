<script>
  // "Next edition" section, right after the hero: where ad clicks land, so it shows
  // the same film-roll poster as the ads (Canva: OOO · Open Canvas Movie Night ·
  // SELECTED, page 2), with the tickets and a button to the ticket sheet.
  // The text is in the first page load (small); the poster (an inline SVG, about
  // 280 KB gzipped) loads when the section nears the viewport, into a box of the
  // poster's size, so nothing moves when it arrives. Ticket links land here (App.svelte),
  // so people see the poster first.
  import { onMount } from 'svelte';
  import { TIERS } from '../../api/paystack/tiers.js';
  import { SALES_MODE, NEXT_EVENT } from './sales.js';
  import { holdLazy } from './lazyStore.js';
  import { motionPaused } from './motionPause.js';

  export let onOpenDrawer = () => {};

  const salesOpen = SALES_MODE === 'open';
  const naira = (kobo) => `₦${(kobo / 100).toLocaleString('en-US')}`;
  const tickets = ['single', 'double', 'group3'].map((id) => TIERS[id]);

  let posterBox;
  let poster = '';
  let armed = false; // motion allowed: the poster waits to animate in
  let live = false; // in view: the strip rolls out, the letters rise

  onMount(() => {
    let wanted = false;
    let held = false;
    const load = () => {
      if (poster || !wanted || held) return;
      import('../assets/open-canvas-filmroll.svg?raw').then((m) => (poster = m.default));
    };
    const unhold = holdLazy.subscribe((on) => {
      held = on;
      load();
    });
    const unpause = motionPaused.subscribe((paused) => {
      armed = !paused;
      if (paused) live = false;
    });
    if (typeof IntersectionObserver === 'undefined') {
      wanted = true;
      load();
      return () => { unhold(); unpause(); };
    }
    const near = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        near.disconnect();
        wanted = true;
        load();
      }
    }, { rootMargin: '700px 0px' });
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && armed) {
        seen.disconnect();
        live = true;
      }
    }, { threshold: 0.35 });
    near.observe(posterBox);
    seen.observe(posterBox);
    return () => { near.disconnect(); seen.disconnect(); unhold(); unpause(); };
  });
</script>

<section id="next-edition" class="chapter next-edition" aria-labelledby="next-edition-title">
  <div class="inner">
    <figure
      class="poster"
      class:ocf-armed={armed && poster}
      class:ocf-live={live && armed}
      bind:this={posterBox}
    >
      {#if poster}{@html poster}{/if}
    </figure>

    <div class="details">
      <p class="eyebrow">NEXT EDITION · {NEXT_EVENT.code.replace('OOO ', '')}</p>
      <h2 id="next-edition-title">Open Canvas<br />Movie Night.</h2>
      <p class="when"><strong>Sunday 20 December · 5PM to 10PM</strong></p>
      <p class="times">Painting starts at 5:30PM <span aria-hidden="true">·</span> The movie starts at 7:30PM</p>
      <p class="where">{NEXT_EVENT.venueShort} <span aria-hidden="true">·</span> An indie movie night and painting experience</p>

      {#if salesOpen}
        <ul class="tickets" aria-label="Tickets">
          {#each tickets as t}
            <li>
              <button type="button" class="ticket ui-action" on:click={() => onOpenDrawer(t.id)}>
                <span class="name">{t.name}<span class="admits">Admits {t.admits}</span></span>
                <span class="price">{naira(t.amountKobo)}</span>
              </button>
            </li>
          {/each}
        </ul>
        <button type="button" class="cta ui-action" on:click={() => onOpenDrawer()}>Get your OOO pass <span aria-hidden="true">→</span></button>
        <p class="fee">The Paystack fee is added at checkout.</p>
      {:else}
        <p class="closed">Passes are not on sale yet.</p>
      {/if}
    </div>
  </div>
</section>

<style>
  .inner {
    max-width: 1140px;
    margin: auto;
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr);
    gap: clamp(36px, 6vw, 90px);
    align-items: center;
  }
  .poster {
    margin: 0;
    aspect-ratio: 810 / 1012.5;
    border-radius: 6px;
    overflow: hidden;
    background: #d9d2c5;
    box-shadow: 0 24px 50px -24px rgb(0 0 0 / 0.45);
    rotate: -1.5deg;
  }
  .poster :global(svg) { display: block; width: 100%; height: 100%; }
  .when { margin: 22px 0 6px; font-size: 18px; }
  .times { margin: 0 0 8px; font-size: 15px; }
  .times span, .where span { margin: 0 6px; }
  .where { margin: 0 0 26px; color: var(--muted); font-size: 14px; line-height: 1.7; }
  .tickets { list-style: none; margin: 0 0 22px; padding: 0; display: grid; gap: 10px; max-width: 470px; }
  .ticket {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 14px 18px;
    border: 1px solid var(--border-soft-deep);
    border-radius: 10px;
    background: var(--card-surface);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .ticket:hover { border-color: var(--deep); }
  /* Dark theme: --deep turns pale mint, so the button text goes dark (as .pass-button in app.css). */
  :global(html[data-theme="dark"]) .cta { color: #1c2921; }
  .ticket:focus-visible, .cta:focus-visible { outline: 2px solid var(--deep); outline-offset: 3px; }
  .name { display: flex; flex-direction: column; font: 400 20px/1.2 var(--serif); }
  .admits { font: 400 13px/1.4 var(--sans); color: var(--muted); }
  .price { font-weight: 600; font-variant-numeric: tabular-nums; }
  .cta {
    display: inline-flex;
    gap: 10px;
    align-items: center;
    padding: 14px 26px;
    border: 0;
    border-radius: 999px;
    background: var(--deep);
    color: #fff;
    font: 600 16px/1 var(--sans);
    cursor: pointer;
  }
  .fee, .closed { margin: 12px 0 0; color: var(--muted); font-size: 13px; }
  @media (max-width: 760px) {
    .inner { grid-template-columns: minmax(0, 1fr); }
    .poster { max-width: 420px; width: 100%; justify-self: center; rotate: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .poster { rotate: none; }
  }
</style>
