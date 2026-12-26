<script>
  import { onDestroy, onMount } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { cubicIn, cubicOut } from 'svelte/easing';
  import { dialogDuration } from './motion.js';
  import { dialogFocus } from './dialogFocus.js';
  import { savedUtm } from './utm.js';
  import { fetchPass } from './rsvpApi.js';
  import { startCheckout as requestPass } from './checkout.js';
  import { TIERS as SERVER_TIERS } from '../../api/paystack/tiers.js';
  import { SALES_MODE, SALES_ENDED, NEXT_DATE, NEXT_EVENT } from './sales.js';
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
  // The email's ticket number (OC-…): the mailer assigns it in the background, so
  // it may arrive a few seconds after the pass. null = still coming, '' = gave up.
  let ticketNo = null;
  let paying = false;
  // Set when the drawer opens on a Paystack return URL (?reference= or ?trxref=).
  let returnReference = null;
  let verifying = false;
  let verifyError = '';
  // Inline feedback, shown in the step that owns the action (no toasts). '' = no error,
  // else the message from checkout.js (the film strip shows the same ones).
  let nameError = '';
  let emailError = '';
  let checkoutError = '';

  // Names and prices come from the server's tiers table (api/paystack/tiers.js), the one
  // that charges, so what the sheet shows cannot drift from what is paid.
  const TIER_DESC = {
    single: 'Gives you access to the event, with refreshments and art supplies.',
    double: 'Admits 2 people into the event, with refreshments and art supplies.',
    group3: 'Admits 3 people into the event, with refreshments and art supplies.'
  };
  const TIERS = ['single', 'double', 'group3'].map((id) => ({
    id, name: SERVER_TIERS[id].name, price: `₦${(SERVER_TIERS[id].amountKobo / 100).toLocaleString('en-US')}`, desc: TIER_DESC[id]
  }));

  // Asks the server to start a payment; on success the visitor goes to Paystack.
  // Validation and the payload are shared with the film strip (checkout.js).
  async function startCheckout() {
    checkoutError = '';
    const fields = { tierId: selectedTierId, name: attendeeName, email: attendeeEmail, utm: savedUtm() };
    paying = true;
    const out = await requestPass(API_BASE, fields);
    // Leaving for Paystack: keep the button busy until the page goes, so a second click
    // cannot start a second order. A return through the back button resets it (pageshow),
    // and so does a 10 s timeout if the page is still here.
    if (out.url) {
      window.location.assign(out.url);
      setTimeout(() => { paying = false; }, 10000); // navigation stopped: usable again
      return;
    }
    paying = false;
    nameError = out.errors?.name ?? '';
    emailError = out.errors?.email ?? '';
    if (out.errors) return;
    if (out.error) checkoutError = out.error;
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
      ticketNo = out.ticketNo;
      step = 3;
      waitForTicketNo(ref);
    } else {
      verifyError = out.error;
    }
    verifying = false;
  }
  onMount(checkReturn);

  // Asks again every 2 s for up to 12 s until the mailer has given the ticket its number.
  async function waitForTicketNo(ref) {
    for (let i = 0; i < 6 && !ticketNo && confirmedPass; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      if (!confirmedPass) return;
      const again = await fetchPass(API_BASE, ref);
      if (again.ticketNo) ticketNo = again.ticketNo;
    }
    if (!ticketNo) ticketNo = '';
  }


  // "You're in" actions after payment.
  $: inTicket = confirmedPass ? ticketFromRef(confirmedPass.ref) : null;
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
    nameError = emailError = '';
    checkoutError = '';
    ticketNo = null;
    onClose();
  }
</script>

<svelte:window on:keydown={(e) => isOpen && e.key === 'Escape' && resetAndClose()} on:pageshow={(event) => { if (event.persisted) paying = false; }} />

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
          <h2 id="sheet-title" class="sheet-title">{confirmedPass && step === 3 ? 'Your pass' : salesOpen ? 'Claim Event Pass' : SALES_ENDED ? "What's next" : '0x04 status'}</h2>
        </div>
        <button class="close-btn" on:click={resetAndClose} aria-label="Close sheet">&times;</button>
      </div>

      <div class="sheet-body">
        {#if confirmedPass && step === 3}
          <div class="step-pane youre-in">
            <p class="in-eyebrow">PAYMENT CONFIRMED</p>
            <h3 class="in-title">You're in, {firstName(confirmedPass.name)}.</h3>
            <div class="stub-stack" style={`--extra: ${Math.max(0, Math.min(2, (inTicket?.admits ?? 1) - 1))}`}>
              <!-- One stub per person the ticket admits; only the front one carries the text. -->
              {#each Array(Math.max(0, Math.min(2, (inTicket?.admits ?? 1) - 1))) as _, i}
                <div class="stub stub-back" style={`--i: ${i + 1}`} aria-hidden="true"></div>
              {/each}
            <div class="stub stub-front" aria-label={`Your ticket, admits ${inTicket?.admits ?? 1}`}>
              <div class="stub-top">
                <span>OUT OF OFFICE · 0x04</span>
                <span class="stub-no" aria-live="polite">{ticketNo ? `NO. ${ticketNo}` : ticketNo === '' ? 'NO. IN YOUR EMAIL' : 'NO. ···'}</span>
              </div>
              <div class="stub-admit" class:long={(inTicket?.label.length ?? 0) > 8}>{inTicket ? `ADMIT ${inTicket.admits} · ${inTicket.label.toUpperCase()}` : confirmedPass.tier.toUpperCase()}</div>
              <div class="stub-line">OPEN CANVAS MOVIE NIGHT</div>
              <div class="stub-line">SUN 20 DEC · 4PM · MOVIE 6:30PM</div>
              <div class="stub-foot">
                <span>{NEXT_EVENT.venueShort.toUpperCase()}</span>
                <span class="stub-name">{firstName(confirmedPass.name).toUpperCase()}</span>
              </div>
            </div>
            </div>
            <p class="in-lede">Your ticket is on its way to your inbox, with your <strong>QR code for the door</strong>.</p>
            <p class="in-small">Not there in 2 minutes? Check spam or Promotions.</p>
            <div class="in-actions">
              <a class="in-btn in-btn-main" href={directionsUrl()} target="_blank" rel="noopener noreferrer">Get directions</a>
              <button class="in-btn" on:click={addToCalendar}>Add to calendar</button>
              <button class="in-btn" on:click={shareWithFriend}>{shared ? 'Link copied ✓' : 'Send a friend the link'}</button>
            </div>
            <p class="in-ref">Payment reference {confirmedPass.ref}</p>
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
        {:else if SALES_ENDED}
          <div class="step-pane">
            <p class="closed-lede">Open Canvas Movie Night ({NEXT_EVENT.code}) was on <strong>{NEXT_EVENT.day}</strong>.</p>
            <p class="closed-note">
              Ticket sales are closed, so there's nothing to pay today. {NEXT_DATE}
              For anything about a ticket you bought, message @outofoffice_ng on Instagram.
            </p>
            <button class="primary-btn" on:click={resetAndClose}>Got it</button>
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
                  <p class="tier-desc">{t.desc}</p>
                  <p class="tier-fee">Paystack fee added at checkout.</p>
                </div>
              {/each}
            </div>
            <button class="primary-btn" on:click={() => (step = 2)}>Continue to Attendee Details &rarr;</button>
            <p class="closed-note">No refunds. Passes can be transferred: see FAQ.</p>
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
                on:input={() => (nameError = '')}
                aria-invalid={Boolean(nameError)}
              />
              {#if nameError}<p class="field-error" role="alert">{nameError}</p>{/if}
            </div>

            <div class="form-group">
              <label for="attendee-email">Email Address (for your Paystack receipt) *</label>
              <input
                id="attendee-email"
                type="email"
                class="input"
                placeholder="you@example.com"
                bind:value={attendeeEmail}
                on:input={() => (emailError = '')}
                aria-invalid={Boolean(emailError)}
              />
              {#if emailError}<p class="field-error" role="alert">{emailError}</p>{/if}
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
    margin: 0 0 0.25rem;
    font-size: 0.85rem;
    line-height: 1.4;
    color: var(--ink);
  }

  .tier-fee {
    margin: 0 0 0.8rem;
    font-size: 0.78rem;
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

  .youre-in {
    gap: 0.9rem;
    margin: -0.5rem -0.25rem 0;
    padding: 1.75rem 1.1rem 1.5rem;
    border-radius: 14px;
    background: #243e3c;
    color: #f4f1ea;
    text-align: center;
    align-items: center;
  }
  .in-eyebrow { margin: 0; font: 700 0.72rem/1.4 "Courier New", ui-monospace, monospace; letter-spacing: 0.2em; color: #f4ee5e; }
  .in-title { margin: 0 0 0.6rem; font: 400 clamp(1.9rem, 7vw, 2.4rem)/1.1 var(--serif, Georgia, serif); color: #f4f1ea; }
  /* Double and Group of 3: the extra stubs fan out behind the front one. */
  .stub-stack {
    position: relative;
    width: min(100%, 390px);
    margin: 0.3rem 0 calc(0.4rem + var(--extra, 0) * 8px);
    rotate: -1.5deg;
  }
  /* Double and Group of 3: the extra stubs sit squarely behind the front one,
     showing only a strip below and to the right, like a neat stack of tickets.
     .stub.stub-back so this wins over .stub's own position. */
  .stub.stub-back {
    position: absolute;
    inset: 0;
    background: #d9d23f;
    translate: calc(var(--i) * 8px) calc(var(--i) * 8px);
    box-shadow: 0 10px 24px -14px rgb(0 0 0 / 0.6);
  }
  .stub.stub-back:nth-of-type(2) { background: #c4bd36; }
  .stub {
    position: relative;
    width: 100%;
    padding: 1rem 1.25rem 0.9rem;
    background: #f4ee5e;
    color: #181818;
    border-radius: 6px;
    box-shadow: 0 14px 30px -14px rgb(0 0 0 / 0.55);
    text-align: left;
    font: 700 0.8rem/1.5 "Courier New", ui-monospace, monospace;
    letter-spacing: 0.06em;
  }
  /* The notches of a ticket stub, cut in the panel colour. */
  .stub::before, .stub::after {
    content: '';
    position: absolute;
    top: 46%;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #243e3c;
  }
  .stub::before { left: -9px; }
  .stub::after { right: -9px; }
  .stub-top { display: flex; justify-content: space-between; gap: 0.5rem; font-size: clamp(0.6rem, 2.9vw, 0.68rem); font-weight: 400; white-space: nowrap; }
  .stub-no { white-space: nowrap; font-weight: 700; }
  .stub-admit { margin: 0.35rem 0 0.4rem; font-size: clamp(1.1rem, 5.6vw, 1.75rem); line-height: 1.15; letter-spacing: 0.02em; white-space: nowrap; }
  .stub-admit.long { font-size: clamp(0.95rem, 4.6vw, 1.5rem); }
  .stub-line { font-size: clamp(0.68rem, 3.3vw, 0.82rem); white-space: nowrap; }
  .stub-foot {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 0.7rem;
    padding-top: 0.6rem;
    border-top: 2px dashed rgb(24 24 24 / 0.35);
    font-size: clamp(0.6rem, 2.9vw, 0.68rem);
    font-weight: 400;
    white-space: nowrap;
  }
  .stub-name { overflow-wrap: anywhere; text-align: right; }
  .in-lede { margin: 0.6rem 0 0; line-height: 1.55; color: #f4f1ea; }
  .in-lede strong { color: #f4ee5e; font-weight: 600; }
  .in-small { margin: 0; font-size: 0.82rem; color: rgb(244 241 234 / 0.72); }
  .in-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; margin-top: 0.4rem; }
  .in-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.8rem 1.2rem;
    border: 1px solid rgb(244 241 234 / 0.55);
    border-radius: 999px;
    background: transparent;
    color: #f4f1ea;
    font: 600 0.95rem/1 var(--sans, system-ui, sans-serif);
    text-decoration: none;
    cursor: pointer;
  }
  .in-btn:hover { border-color: #f4f1ea; }
  .in-btn:focus-visible { outline: 2px solid #f4ee5e; outline-offset: 3px; }
  .in-btn-main { background: #f4ee5e; border-color: #f4ee5e; color: #181818; }
  .in-ref { margin: 0.2rem 0 0; font: 400 0.68rem/1.4 "Courier New", ui-monospace, monospace; color: rgb(244 241 234 / 0.5); overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: reduce) { .stub-stack { rotate: none; } }





</style>
