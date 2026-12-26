<script>
  // "Next edition" section, right after the hero: where ad clicks land, so it shows
  // the same film-roll poster as the ads (Canva: OOO · Open Canvas Movie Night ·
  // SELECTED, page 2), with the tickets and a button to the ticket sheet.
  // The text is in the first page load (small); the poster (an inline SVG, about
  // 280 KB gzipped) loads when the section nears the viewport, into a box of the
  // poster's size, so nothing moves when it arrives. Ticket links land here (App.svelte),
  // so people see the poster first, with the link's ticket already chosen.
  // Open sales: the three tickets are a radio group and a short form (name, email) goes
  // straight to Paystack. The form uses the sheet's own checkout code (checkout.js):
  // the same validation, payload, messages, retry and analytics events.
  import { onMount, tick } from 'svelte';
  import { TIERS } from '../../api/paystack/tiers.js';
  import { SALES_MODE, SALES_ENDED, NEXT_DATE, NEXT_EVENT } from './sales.js';
  import { holdLazy } from './lazyStore.js';
  import { motionPaused } from './motionPause.js';
  import { savedUtm } from './utm.js';
  import { startCheckout } from './checkout.js';
  import { CHECKOUT_DOWN } from './rsvpApi.js';

  // Set by a ticket link (App.svelte, already validated by passLink.js). Applied when presetKey changes.
  export let presetTier = null;
  export let presetKey = 0;

  // Base URL of the /pay/* server, as in RsvpDrawer. Unset means checkout is unavailable.
  const API_BASE = (import.meta.env.VITE_PAY_API_BASE || '').replace(/\/$/, '');

  const salesOpen = SALES_MODE === 'open';
  const naira = (kobo) => `₦${(kobo / 100).toLocaleString('en-US')}`;
  const tickets = ['single', 'double', 'group3'].map((id) => TIERS[id]);

  // Countdown to the doors (Sunday 20 December, 3PM Lagos time; the event starts at 4PM, WAT = UTC+1), whatever the
  // visitor's own timezone. During the event it says so; afterwards it is gone.
  const DOORS = Date.parse('2026-12-20T15:00:00+01:00');
  const CLOSE = Date.parse('2026-12-20T21:00:00+01:00');
  let now = Date.now();
  onMount(() => {
    const clock = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(clock);
  });
  const two = (n) => String(n).padStart(2, '0');
  $: left = Math.max(0, DOORS - now);
  $: cd = { d: Math.floor(left / 864e5), h: Math.floor(left / 36e5) % 24, m: Math.floor(left / 6e4) % 60, s: Math.floor(left / 1e3) % 60 };
  $: phase = now < DOORS ? 'before' : now < CLOSE ? 'live' : 'after';
  // Read out at minute precision (a timer is not announced on every tick).
  const unit = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  $: countdownLabel = `Doors open in ${[cd.d && unit(cd.d, 'day'), (cd.d || cd.h) && unit(cd.h, 'hour'), unit(cd.m, 'minute')].filter(Boolean).join(', ')}`;

  let tierId = 'single';
  $: if (presetKey) tierId = presetTier || 'single';
  let attendeeName = '';
  let attendeeEmail = '';
  let errors = {}; // field -> message, from checkout.js
  let formError = '';
  let paying = false;
  let form;

  async function pay() {
    if (paying) return;
    formError = '';
    paying = true;
    let out;
    try {
      out = await startCheckout(API_BASE, { tierId, name: attendeeName, email: attendeeEmail, utm: savedUtm() });
    } catch {
      out = { error: CHECKOUT_DOWN };
    }
    errors = out.errors ?? {};
    // Leaving for Paystack: the button stays "Opening Paystack…" until the page goes, so a
    // second click cannot start a second order. A return through the back button resets it
    // (pageshow); if the page is still here after 10 s (navigation stopped), it is usable again.
    if (out.url) {
      window.location.assign(out.url);
      setTimeout(() => { paying = false; }, 10000);
      return;
    }
    paying = false;
    if (out.errors) {
      await tick();
      const first = Object.keys(out.errors)[0];
      const field = first === 'tier' ? form.querySelector('input[name="strip-tier"]') : form.querySelector(`#strip-${first}`);
      field?.focus();
      return;
    }
    if (out.error) formError = out.error;
  }
  const clear = (key) => {
    if (errors[key]) errors = { ...errors, [key]: undefined };
  };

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

<svelte:window on:pageshow={(event) => { if (event.persisted) paying = false; }} />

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
      <p class="eyebrow">{SALES_ENDED ? 'LAST EDITION' : 'NEXT EDITION'} · {NEXT_EVENT.code.replace('OOO ', '')}</p>
      <h2 id="next-edition-title">Open Canvas<br />Movie Night.</h2>
      <p class="when"><strong>Sunday 20 December</strong></p>
      {#if phase === 'before'}
        <p class="countdown" role="timer" aria-label={countdownLabel}>
          <span class="unit"><span class="num">{cd.d}</span><span class="lbl">days</span></span>
          <span class="unit"><span class="num">{two(cd.h)}</span><span class="lbl">hrs</span></span>
          <span class="unit"><span class="num">{two(cd.m)}</span><span class="lbl">min</span></span>
          <span class="unit"><span class="num">{two(cd.s)}</span><span class="lbl">sec</span></span>
        </p>
      {:else if phase === 'live'}
        <p class="countdown live"><span class="dot" aria-hidden="true"></span>Happening now, until 9PM</p>
      {/if}
      {#if !SALES_ENDED}<p class="times">Doors open at 3PM <span aria-hidden="true">·</span> Painting starts at 4:30PM <span aria-hidden="true">·</span> The movie starts at 6:30PM</p>{/if}
      <p class="where">{NEXT_EVENT.venueShort} <span aria-hidden="true">·</span> An indie movie night and painting experience</p>

      {#if salesOpen}
        <form class="buy" bind:this={form} on:submit|preventDefault={pay} novalidate>
          <fieldset class="tier-set" aria-describedby={errors.tier ? 'strip-tier-error' : undefined}>
            <legend class="sr-only">Choose your ticket</legend>
            <ul class="tickets">
              {#each tickets as t}
                <li>
                  <label class="ticket ui-action" class:selected={tierId === t.id}>
                    <input class="sr-only" type="radio" name="strip-tier" value={t.id} bind:group={tierId} on:change={() => clear('tier')} />
                    <span class="dot" aria-hidden="true"></span>
                    <span class="name">{t.name}<span class="admits">Admits {t.admits}</span></span>
                    <span class="price">{naira(t.amountKobo)}</span>
                  </label>
                </li>
              {/each}
            </ul>
            {#if errors.tier}<p id="strip-tier-error" class="field-error" role="alert">{errors.tier}</p>{/if}
          </fieldset>

          <div class="field">
            <label for="strip-name">Name / Alias</label>
            <input
              id="strip-name"
              type="text"
              autocomplete="name"
              placeholder="e.g. Tunde (Offline)"
              bind:value={attendeeName}
              on:input={() => clear('name')}
              aria-required="true"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'strip-name-error' : undefined}
            />
            {#if errors.name}<p id="strip-name-error" class="field-error" role="alert">{errors.name}</p>{/if}
          </div>

          <div class="field">
            <label for="strip-email">Email (for your Paystack receipt)</label>
            <input
              id="strip-email"
              type="email"
              autocomplete="email"
              inputmode="email"
              placeholder="you@example.com"
              bind:value={attendeeEmail}
              on:input={() => clear('email')}
              aria-required="true"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'strip-email-error' : undefined}
            />
            {#if errors.email}<p id="strip-email-error" class="field-error" role="alert">{errors.email}</p>{/if}
          </div>

          <p class="privacy">By continuing you agree to our <a href="#/privacy" target="_blank" rel="noopener">privacy notice</a>.</p>

          {#if formError}<p class="field-error form-error" role="alert">{formError}</p>{/if}

          <button type="submit" class="cta ui-action" disabled={paying} aria-describedby="strip-fee">
            {#if paying}Opening Paystack…{:else}Pay with Paystack <span aria-hidden="true">→</span>{/if}
          </button>
          <p id="strip-fee" class="fee">The Paystack fee is added at checkout.</p>
          <p class="sr-only" aria-live="polite">{paying ? 'Opening Paystack…' : ''}</p>
        </form>
      {:else}
        <p class="closed">{SALES_ENDED ? `This one is over and ticket sales are closed. ${NEXT_DATE}` : 'Passes are not on sale yet.'}</p>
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
  .countdown { display: flex; gap: 8px; margin: 10px 0 14px; padding: 0; }
  .countdown .unit {
    display: flex; flex-direction: column; align-items: center; min-width: 54px; padding: 8px 6px 6px;
    border: 1px solid var(--border-soft-deep); border-radius: 8px; background: var(--card-surface); color: var(--ink);
  }
  .countdown .num { font: 600 22px/1 var(--sans); font-variant-numeric: tabular-nums; }
  .countdown .lbl { margin-top: 4px; color: var(--muted); font: 500 11px/1 var(--sans); letter-spacing: .08em; text-transform: uppercase; }
  .countdown.live { align-items: center; gap: 8px; font-weight: 600; font-size: 15px; }
  .countdown .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--pink-deep, #D45A82); }
  .times { margin: 0 0 8px; font-size: 15px; }
  .times span, .where span { margin: 0 6px; }
  .where { margin: 0 0 26px; color: var(--muted); font-size: 14px; line-height: 1.7; }
  .buy { max-width: 470px; }
  .tier-set { margin: 0; padding: 0; border: 0; min-width: 0; }
  .tickets { list-style: none; margin: 0 0 22px; padding: 0; display: grid; gap: 10px; }
  .ticket {
    width: 100%;
    box-sizing: border-box;
    min-height: 44px;
    display: flex;
    gap: 14px;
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
  .ticket.selected { border-color: var(--deep); box-shadow: inset 0 0 0 1px var(--deep); }
  /* Dark theme: --deep turns pale mint, so the button text goes dark (as .pass-button in app.css). */
  :global(html[data-theme="dark"]) .cta { color: #1c2921; }
  .ticket:has(input:focus-visible), .cta:focus-visible { outline: 2px solid var(--deep); outline-offset: 3px; }
  /* Browsers without :has() (Firefox < 121, Safari < 15.4): ring the ticket whose radio has focus. */
  @supports not selector(:has(*)) { .ticket:focus-within { outline: 2px solid var(--deep); outline-offset: 3px; } }
  .dot {
    flex: none;
    width: 18px;
    height: 18px;
    box-sizing: border-box;
    border: 2px solid var(--deep);
    border-radius: 50%;
  }
  .selected .dot { background: radial-gradient(circle, var(--deep) 0 4px, transparent 5px); }
  .name { flex: 1; display: flex; flex-direction: column; font: 400 20px/1.2 var(--serif); }
  .admits { font: 400 13px/1.4 var(--sans); color: var(--muted); }
  .price { font-weight: 600; font-variant-numeric: tabular-nums; }
  .field { display: flex; flex-direction: column; gap: 6px; margin: 0 0 16px; }
  .field label { font: 600 14px/1.4 var(--sans); }
  .field input {
    box-sizing: border-box;
    width: 100%;
    min-height: 48px;
    padding: 12px 14px;
    border: 1.5px solid var(--border-soft-deep);
    border-radius: 8px;
    background: var(--card-surface);
    color: var(--ink);
    font: 400 16px/1.3 var(--sans);
  }
  .field input::placeholder { color: var(--muted); opacity: 1; }
  .field input:hover { border-color: var(--deep); }
  .field input:focus-visible { outline: 2px solid var(--deep); outline-offset: 1px; }
  .field input[aria-invalid="true"] { border-color: var(--pink-deep); }
  .field-error { margin: 0; color: var(--pink-deep); font: 600 13px/1.4 var(--sans); }
  .tier-set .field-error { margin: -12px 0 16px; }
  .form-error { margin: 0 0 14px; }
  .privacy { margin: 0 0 18px; color: var(--muted); font-size: 13px; line-height: 1.6; }
  .privacy a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  .cta {
    display: inline-flex;
    gap: 10px;
    align-items: center;
    min-height: 48px;
    padding: 14px 26px;
    border: 0;
    border-radius: 999px;
    background: var(--deep);
    color: #fff;
    font: 600 16px/1 var(--sans);
    cursor: pointer;
  }
  .cta:disabled { opacity: 0.7; cursor: progress; }
  .fee, .closed { margin: 12px 0 0; color: var(--muted); font-size: 13px; }
  @media (max-width: 760px) {
    .inner { grid-template-columns: minmax(0, 1fr); }
    .poster { max-width: 420px; width: 100%; justify-self: center; rotate: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .poster { rotate: none; }
  }
</style>
