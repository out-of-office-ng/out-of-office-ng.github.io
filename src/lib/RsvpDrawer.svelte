<script>
  import { onDestroy, onMount } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { cubicIn, cubicOut } from 'svelte/easing';
  import { dialogDuration } from './motion.js';
  import { dialogFocus } from './dialogFocus.js';
  import { savedUtm } from './utm.js';
  import { CHECKOUT_DOWN, requestCheckout, fetchPass } from './rsvpApi.js';
  import { SALES_MODE, NEXT_EVENT } from './sales.js';
  import { ticketFromRef, firstName, directionsUrl, icsText, shareText, SHARE_URL } from './youreIn.js';

  const salesOpen = SALES_MODE === 'open';

  export let isOpen = false;
  export let onClose = () => {};
  // Set by a #pass?tier= link and already validated (passLink.js). Applied when presetKey changes.
  export let presetTier = null;
  export let presetKey = 0;

  // Base URL of the server handler (api/paystack). Host is an open decision:
  // unset means checkout is unavailable and nothing is charged.
  const API_BASE = (import.meta.env.VITE_PAY_API_BASE || '').replace(/\/$/, '');

  let step = 1;
  let selectedTierId = 'single';
  $: if (presetKey) selectedTierId = presetTier || 'single';
  let attendeeName = '';
  let attendeeEmail = '';
  // The pass is shown only from the server's answer (/pay/verify). Never built here.
  let confirmedPass = null;
  let paying = false;
  // Set when the drawer opens on a Paystack return URL (?reference= or ?trxref=).
  let returnReference = null;
  let verifying = false;
  let verifyError = '';
  // Inline feedback, shown in the step that owns the action (no toasts).
  let nameError = false;
  let emailError = false;
  let checkoutError = '';
  let copied = false;
  let copiedTimer;
  onDestroy(() => clearTimeout(copiedTimer));

  // Names and prices as confirmed by J03. The server's tiers table
  // (api/paystack/tiers.js) is what actually charges and must match these.
  const TIERS = [
    { id: 'single', name: 'Single', price: '₦12,500', admits: 'Admits 1' },
    { id: 'double', name: 'Double', price: '₦25,000', admits: 'Admits 2' },
    { id: 'group3', name: 'Group of 3', price: '₦37,500', admits: 'Admits 3' }
  ];

  // Asks the server to start a payment; on success the visitor goes to Paystack.
  async function startCheckout() {
    nameError = !attendeeName.trim();
    emailError = !attendeeEmail.trim();
    checkoutError = '';
    if (nameError || emailError) return;
    if (!API_BASE) {
      checkoutError = CHECKOUT_DOWN;
      return;
    }

    paying = true;
    const out = await requestCheckout(API_BASE, {
      tierId: selectedTierId,
      name: attendeeName.trim(),
      email: attendeeEmail.trim(),
      utm: savedUtm()
    });
    paying = false;
    if (out.error) checkoutError = out.error;
    else window.location.assign(out.url);
  }

  // Paystack sends the visitor back with a reference. The pass appears only if
  // /pay/verify says issued.
  async function checkReturn() {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (!ref || !API_BASE) return;

    returnReference = ref;
    verifying = true;
    verifyError = '';
    window.history.replaceState(null, '', window.location.pathname);
    const out = await fetchPass(API_BASE, ref);
    if (out.pass) {
      confirmedPass = out.pass;
      step = 3;
    } else {
      verifyError = out.error;
    }
    verifying = false;
  }
  onMount(checkReturn);

  function copyPassInfo() {
    if (!confirmedPass) return;
    const issued = new Date(confirmedPass.issuedAt).toLocaleDateString();
    const text = `Out of Office Pass #${confirmedPass.code}\nRef: ${confirmedPass.ref}\nHolder: ${confirmedPass.name}\nTier: ${confirmedPass.tier}\nIssued: ${issued}`;
    navigator.clipboard?.writeText(text);
    copied = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied = false), 1800);
  }

  // "You're in" actions after payment.
  $: inTicket = confirmedPass ? ticketFromRef(confirmedPass.ref) : null;
  $: ticketArt = inTicket ? `${import.meta.env.BASE_URL}email/ticket-${inTicket.art}.png` : null;
  let shared = false;
  let sharedTimer;
  onDestroy(() => clearTimeout(sharedTimer));

  function addToCalendar() {
    const blob = new Blob([icsText({ code: confirmedPass?.code })], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'open-canvas-movie-night.ics';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function shareWithFriend() {
    const text = shareText();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Open Canvas Movie Night', text, url: SHARE_URL });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
    await navigator.clipboard?.writeText(`${text} ${SHARE_URL}`).catch(() => {});
    shared = true;
    clearTimeout(sharedTimer);
    sharedTimer = setTimeout(() => (shared = false), 1800);
  }

  function resetAndClose() {
    step = 1;
    confirmedPass = null;
    returnReference = null;
    verifyError = '';
    paying = false;
    nameError = emailError = false;
    checkoutError = '';
    copied = false;
    onClose();
  }
</script>

<svelte:window on:keydown={(e) => isOpen && e.key === 'Escape' && resetAndClose()} />

{#if isOpen || returnReference}
  <div
    class="overlay"
    on:click={(e) => e.target === e.currentTarget && resetAndClose()}
    role="presentation"
    transition:fade={{ duration: dialogDuration(180) }}
  >
    <div
      class="sheet"
      use:dialogFocus
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-title"
      tabindex="-1"
      in:fly={{ x: 40, duration: dialogDuration(280), easing: cubicOut }}
      out:fly={{ x: 40, duration: dialogDuration(160), easing: cubicIn }}
    >
      <div class="sheet-header">
        <div>
          <span class="badge">OOO 0x04 · 20 DECEMBER</span>
          <h2 id="sheet-title" class="sheet-title">{confirmedPass && step === 3 ? 'Your pass' : salesOpen ? 'Claim Event Pass' : '0x04 status'}</h2>
        </div>
        <button class="close-btn" on:click={resetAndClose} aria-label="Close sheet">&times;</button>
      </div>

      <div class="sheet-body">
        {#if confirmedPass && step === 3}
          <div class="step-pane youre-in">
            {#if ticketArt}
              <img class="in-art" src={ticketArt} width="1080" height="1528" alt={`You got the ticket: ${inTicket.label}, admits ${inTicket.admits}. Sun 20 Dec, 5PM, Sabo, Yaba.`} />
            {/if}
            <p class="in-eyebrow">PAYMENT CONFIRMED</p>
            <h3 class="in-title">You're in, {firstName(confirmedPass.name)}.</h3>
            <p class="in-lede">
              Your {inTicket ? inTicket.label : confirmedPass.tier} pass for Open Canvas Movie Night is confirmed.
              Your ticket and QR code are on their way to your email.
            </p>
            <div class="in-ticket">
              <div class="in-row">
                <span>{inTicket ? `ADMIT ${inTicket.admits} · ${inTicket.label.toUpperCase()}` : confirmedPass.tier.toUpperCase()}</span>
                <span>{confirmedPass.code}</span>
              </div>
              <div>SUN 20 DEC · 5PM TO 10PM</div>
              <div>PAINTING 5:30PM · MOVIE 7:30PM</div>
              <div>{NEXT_EVENT.venueShort.toUpperCase()}</div>
              <div class="in-ref">REF {confirmedPass.ref}</div>
            </div>
            <div class="in-actions">
              <a class="primary-btn in-link" href={directionsUrl()} target="_blank" rel="noopener noreferrer">Get directions</a>
              <button class="sec-btn" on:click={addToCalendar}>Add to calendar</button>
              <button class="sec-btn" on:click={shareWithFriend}>{shared ? 'Link copied ✓' : 'Send a friend the link'}</button>
            </div>
            <div class="btn-row">
              <button class="sec-btn" on:click={copyPassInfo}>{copied ? 'Copied ✓' : 'Copy pass details'}</button>
              <button class="primary-btn" on:click={resetAndClose}>Done</button>
            </div>
          </div>
        {:else if returnReference}
          <div class="step-pane" role="status">
            {#if verifying}
              <p class="closed-lede">Checking your payment…</p>
            {:else}
              <p class="closed-lede">{verifyError}</p>
              <p class="closed-note">Keep your reference: <strong>{returnReference}</strong></p>
              <button class="primary-btn" on:click={resetAndClose}>Close</button>
            {/if}
          </div>
        {:else if !salesOpen}
          <div class="step-pane">
            <p class="closed-lede">
              The next Out of Office is on <strong>{NEXT_EVENT.when}</strong>.
              {NEXT_EVENT.detail}
            </p>
            <p class="closed-note">
              Tickets aren't on sale yet, so there's nothing to pay today.
              Release &amp; Unwind (0x03) has already happened.
            </p>
            <button class="primary-btn" on:click={resetAndClose}>Got it</button>
          </div>
        {:else if step === 1}
          <div class="step-pane">
            <h3 class="pane-subtitle">1. Select Pass Tier & Inclusions Breakdown</h3>
            <div class="tier-grid">
              {#each TIERS as t}
                <div
                  class="tier-card"
                  class:active={selectedTierId === t.id}
                  on:click={() => (selectedTierId = t.id)}
                  on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && (selectedTierId = t.id)}
                  role="button"
                  tabindex="0"
                >
                  <div class="tier-top">
                    <span class="tier-name">{t.name}</span>
                    <span class="tier-price">{t.price}</span>
                  </div>
                  <p class="tier-desc">{t.admits} · Paystack fee added at checkout.</p>
                </div>
              {/each}
            </div>
            <button class="primary-btn" on:click={() => (step = 2)}>Continue to Attendee Details &rarr;</button>
            <p class="closed-note">Only 30 seats. No refunds. Passes can be transferred: see FAQ.</p>
          </div>
        {:else if step === 2}
          <div class="step-pane">
            <h3 class="pane-subtitle">2. Attendee Details & Checkout</h3>
            <div class="selected-tier-banner">
              SELECTED: <strong>{TIERS.find(t => t.id === selectedTierId)?.name}</strong> ({TIERS.find(t => t.id === selectedTierId)?.price})
            </div>

            <p class="closed-note">By continuing you agree to our <a href="#/privacy" target="_blank" rel="noopener">privacy notice</a>.</p>

            <div class="form-group">
              <label for="attendee-name">Name / Alias *</label>
              <input
                id="attendee-name"
                type="text"
                class="input"
                placeholder="e.g. Tunde (Offline)"
                bind:value={attendeeName}
                on:input={() => (nameError = false)}
                aria-invalid={nameError}
              />
              {#if nameError}<p class="field-error" role="alert">Name required to issue your pass.</p>{/if}
            </div>

            <div class="form-group">
              <label for="attendee-email">Email Address (for your Paystack receipt) *</label>
              <input
                id="attendee-email"
                type="email"
                class="input"
                placeholder="you@example.com"
                bind:value={attendeeEmail}
                on:input={() => (emailError = false)}
                aria-invalid={emailError}
              />
              {#if emailError}<p class="field-error" role="alert">Email required for your receipt.</p>{/if}
            </div>

            {#if checkoutError}
              <p class="field-error" role="alert">{checkoutError}</p>
            {/if}

            <div class="btn-row">
              <button class="sec-btn" on:click={() => (step = 1)}>&larr; Back</button>
              <button class="primary-btn" on:click={startCheckout} disabled={paying}>
                {paying ? 'Opening Paystack…' : 'Continue to Paystack →'}
              </button>
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 10000;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    justify-content: flex-end;
  }

  .sheet {
    width: min(100vw, 560px);
    height: 100%;
    background: var(--bg);
    color: var(--ink);
    border-left: 1px solid var(--border-soft-deep);
    box-shadow: -10px 0 40px rgba(0, 0, 0, 0.2);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .sheet-header {
    padding: 1.5rem;
    border-bottom: 1px solid var(--border-soft-deep);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .badge {
    font-size: 0.65rem;
    font-weight: 700;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
    background: var(--blue, #00bfff);
    color: #fff;
    text-transform: uppercase;
  }

  .sheet-title {
    margin: 0.4rem 0 0;
    font-size: 1.4rem;
    font-weight: 700;
  }

  .close-btn {
    background: none;
    border: none;
    font-size: 1.8rem;
    color: var(--muted);
    cursor: pointer;
  }

  .closed-lede {
    margin: 0 0 0.75rem;
    font-size: 1.05rem;
    line-height: 1.5;
  }
  .closed-note {
    margin: 0 0 1.5rem;
    font-size: 0.9rem;
    line-height: 1.5;
    opacity: 0.8;
  }

  .sheet-body {
    padding: 1.5rem;
    flex: 1;
    overflow-y: auto;
  }

  .step-pane {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
  }

  .pane-subtitle {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
  }

  .selected-tier-banner {
    background: rgba(0, 191, 255, 0.1);
    border: 1px solid var(--blue, #00bfff);
    color: var(--blue, #00bfff);
    padding: 0.8rem 1rem;
    border-radius: 8px;
    font-size: 0.88rem;
  }

  .tier-grid {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .tier-card {
    background: var(--card-surface);
    border: 2px solid var(--border-soft-deep);
    border-radius: 12px;
    padding: 1.2rem;
    cursor: pointer;
    transition: border-color 0.2s ease, transform 0.2s ease;
  }

  .tier-card:hover {
    transform: translateY(-2px);
  }

  .tier-card.active {
    border-color: var(--blue, #00bfff);
    box-shadow: 0 4px 14px rgba(0, 191, 255, 0.2);
  }

  .tier-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.5rem;
  }

  .tier-name {
    font-weight: 700;
    font-size: 1.1rem;
  }

  .tier-price {
    font-weight: 700;
    font-size: 1.1rem;
    color: var(--blue, #00bfff);
  }

  .tier-desc {
    margin: 0 0 0.8rem;
    font-size: 0.85rem;
    line-height: 1.4;
    color: var(--muted);
  }

  .inclusions-header {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: var(--ink);
    margin-bottom: 0.4rem;
    text-transform: uppercase;
  }

  .perk-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.82rem;
  }

  .field-error {
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--chaos-red, #e5383b);
  }
  .field-error.muted {
    margin-bottom: 0.8rem;
    color: var(--muted);
  }

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .input, .select {
    width: 100%;
    padding: 0.75rem 1rem;
    background: var(--card-surface);
    color: var(--ink);
    border: 1.5px solid var(--border-soft-deep);
    border-radius: 8px;
    font-family: inherit;
    font-size: 0.9rem;
    outline: 2px solid transparent;
    outline-offset: 1px;
    transition: outline 0.1s;
  }
  .input:hover, .select:hover {
    background: #fff;
  }
  .input:focus-visible, .select:focus-visible {
    outline: 2px solid var(--deep);
  }

  .btn-row {
    display: flex;
    gap: 1rem;
    margin-top: 1rem;
  }

  .primary-btn {
    flex: 1;
    padding: 0.85rem 1.2rem;
    background: var(--blue, #00bfff);
    color: #fff;
    border: none;
    white-space: nowrap;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.95rem;
    cursor: pointer;
    box-shadow: 0 4px 14px rgba(0, 191, 255, 0.3);
    transition: transform 0.15s ease;
    outline: 2px solid transparent;
    outline-offset: 2px;
  }
  .primary-btn:hover:not(:disabled) {
    transform: translateY(-2px);
  }
  .primary-btn:focus-visible {
    outline: 2px solid var(--deep);
  }
  .primary-btn:active:not(:disabled) {
    transform: translateY(1px);
  }
  .primary-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .sec-btn {
    padding: 0.85rem 1.2rem;
    background: transparent;
    color: var(--ink);
    border: 1.5px solid var(--border-soft-deep);
    border-radius: 999px;
    white-space: nowrap;
    font-weight: 700;
    font-size: 0.95rem;
    cursor: pointer;
    transition: background-color 0.2s, transform 0.1s;
    outline: 2px solid transparent;
    outline-offset: 2px;
  }
  .sec-btn:hover {
    background: var(--card-surface);
  }
  .sec-btn:focus-visible {
    outline: 2px solid var(--deep);
  }
  .sec-btn:active {
    transform: translateY(1px);
  }

  .youre-in { gap: 1rem; }
  .in-art { display: block; width: 100%; max-width: 300px; height: auto; margin: 0 auto; border-radius: 8px; box-shadow: 0 18px 40px -20px rgb(0 0 0 / 0.5); }
  .in-eyebrow { margin: 0.5rem 0 0; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.14em; color: var(--pink-deep, #b0306a); }
  .in-title { margin: 0; font: 400 1.9rem/1.15 var(--serif, Georgia, serif); }
  .in-lede { margin: 0; line-height: 1.6; color: var(--muted, #555); }
  .in-ticket { background: #f4ee5e; color: #181818; border-radius: 8px; padding: 0.9rem 1rem; font: 700 0.78rem/1.6 "Courier New", ui-monospace, monospace; letter-spacing: 0.04em; }
  .in-row { display: flex; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
  .in-ref { font-weight: 400; overflow-wrap: anywhere; opacity: 0.75; }
  .in-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .in-actions > * { flex: 1 1 auto; }
  .in-link { text-align: center; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }





</style>
