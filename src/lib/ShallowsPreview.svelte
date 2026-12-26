<script>
  import { NEXT_EVENT, SALES_MODE, SALES_ENDED, NEXT_DATE } from './sales.js';

  export let onScrollToArchive = () => {};
  export let onOpenOooGen = () => {};
</script>

<div class="hero-copy">
  <p class="eyebrow">OUT OF OFFICE</p>
  <h1 tabindex="-1">Make room for<br />a day off.</h1>
  <p class="description">Music, art and film with people in Lagos.<br />See where Out of Office has been.</p>
  {#if SALES_ENDED}
    <p class="event-status">{NEXT_EVENT.code} was on {NEXT_EVENT.day}<br /><span class="date-tba">{NEXT_DATE}</span></p>
  {:else}
    <p class="event-status">{NEXT_EVENT.code} <span aria-hidden="true">·</span> {NEXT_EVENT.when}<br /><span class="date-tba">{NEXT_EVENT.venueShort}{SALES_MODE === 'open' ? ' · Passes are on sale' : ''}</span></p>
  {/if}
  <button type="button" class="primary-button ui-action" on:click={onScrollToArchive}>See past editions</button>
</div>

<aside class="auto-reply" role="note" aria-label="An Out of Office auto-reply">
  <span class="tape" aria-hidden="true"></span>
  <p class="subject"><span>Subject</span><br />Auto-reply: back when my social battery gets recharged</p>
  <p class="mail-body">I am currently away from emails, responsibilities, and Lagos stress.</p>
  <button type="button" class="write-link" on:click={onOpenOooGen}>Write your own <span aria-hidden="true">→</span></button>
  <span class="postmark" aria-hidden="true"><span>OUT OF OFFICE</span><strong>0x04</strong></span>
</aside>

<style>
  .hero-copy { position: relative; z-index: 2; margin-left: clamp(30px, 8vw, 115px); padding: clamp(160px, 22.8vh, 205px) 0 32px; width: min(700px, calc(100% - 60px)); }
  .eyebrow { margin: 0; color: var(--hero-muted); font-family: var(--hero-body); font-size: 12px; font-weight: 600; letter-spacing: .26em; text-transform: uppercase; }
  h1 { margin: 10px 0 22px; font-family: var(--hero-display); font-size: clamp(67px, 7.78vw, 112px); line-height: .95; letter-spacing: -.04em; font-weight: 400; overflow-wrap: anywhere; }
  .description { margin: 0; max-width: 380px; font-size: 17px; line-height: 1.7; }
  .event-status { margin: 26px 0 28px; font-size: 16px; font-weight: 500; }
  .event-status span { margin: 0 .12em; }
  .event-status .date-tba { display: inline-block; margin: 5px 0 0; color: var(--hero-muted); font-size: 12px; font-weight: 400; }
  button { cursor: pointer; font: inherit; }
  button:focus-visible { outline: 3px solid var(--hero-ink); outline-offset: 4px; }
  .primary-button { height: 50px; padding: 0 28px; border: 2px solid var(--hero-deep); border-radius: 99px; background: var(--hero-deep); color: var(--hero-card); font-size: 16px; font-weight: 500; white-space: nowrap; }
  .primary-button:hover { background: var(--hero-ink); border-color: var(--hero-ink); }
  .auto-reply { position: absolute; z-index: 2; top: 33.3%; right: clamp(50px, 11.25vw, 162px); width: min(470px, 34vw); padding: 30px; transform: rotate(1.6deg); border: 1px solid var(--hero-line); border-radius: 6px; background: rgb(250 248 242 / .96); box-shadow: 0 18px 40px var(--hero-shadow); }
  .tape { position: absolute; top: -14px; left: calc(50% - 48px); width: 96px; height: 28px; transform: rotate(-3deg); background: var(--hero-tape); }
  .subject { margin: 0 0 16px; padding-bottom: 14px; border-bottom: 1px dashed var(--hero-dash); font-size: 16px; line-height: 1.35; font-weight: 500; }
  .subject span { color: var(--hero-muted); font-size: 13px; font-weight: 400; }
  .mail-body { margin: 0; max-width: 30ch; font-family: var(--hero-display); font-size: 24px; line-height: 1.4; letter-spacing: -.01em; font-weight: 400; }
  .write-link { margin-top: 18px; padding: 0; border: 0; background: none; color: var(--hero-deep); font-size: 14px; font-weight: 500; text-decoration: underline; text-underline-offset: 4px; }
  .postmark { position: absolute; right: -14px; bottom: -24px; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 104px; height: 104px; transform: rotate(-11deg); border: 3px double var(--hero-deep); border-radius: 50%; background: rgb(250 248 242 / .85); color: var(--hero-deep); font-family: var(--bungee); text-align: center; line-height: 1.1; }
  .postmark > span { font-size: 9px; letter-spacing: .08em; }
  .postmark strong { margin-top: 4px; font-size: 26px; font-weight: 400; }
  @media (max-width: 1100px) {
    .auto-reply { top: auto; right: 24px; bottom: 92px; width: min(360px, 42vw); padding: 20px; }
    .mail-body { font-size: 19px; }
    .postmark { width: 78px; height: 78px; right: -10px; bottom: -18px; }
    .postmark > span { font-size: 7px; }
    .postmark strong { font-size: 19px; }
  }
  @media (max-width: 700px) {
    .hero-copy { margin: 0 20px; padding: 155px 0 24px; width: auto; }
    h1 { margin: 10px 0 18px; font-size: clamp(42px, 13.33vw, 52px); }
    .description { display: block; font-size: 14px; line-height: 1.7; margin: 0 0 18px; }
    .event-status { margin: 0 0 24px; font-size: 15px; }
    .auto-reply { position: relative; inset: auto; margin: auto 20px 0; width: auto; padding: 16px; transform: rotate(1deg); }
    .auto-reply .mail-body { max-width: 28ch; font-size: 16px; }
    .auto-reply .subject { margin-bottom: 8px; padding-bottom: 8px; font-size: 13px; }
    .auto-reply .write-link { margin-top: 10px; font-size: 12px; }
    .auto-reply .postmark { display: none; }
  }
  @media (max-width: 350px) {
    .hero-copy { margin-inline: 16px; }
    h1 { font-size: clamp(39px, 13.1vw, 44px); }
    .event-status { font-size: 14px; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; } }
</style>
