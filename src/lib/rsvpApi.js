// Requests to the /pay/* server (api/paystack). No UI here: each call returns
// either a result or the message to show, so RsvpDrawer keeps its own state.
import { trackCheckoutStart } from './pixel.js';
import { track } from './analytics.js';
import { VERIFY_UNREACHABLE, VERIFY_FALLBACK, VERIFY_MESSAGES } from './verifyMessages.js';
export const CHECKOUT_DOWN = 'Checkout is unavailable. No pass was issued or payment taken.';
export const CHECKOUT_UNREACHABLE = "We couldn't reach checkout from your connection. No pass was issued or payment taken. Try again, or switch from mobile data to Wi-Fi.";

// One retry, only for a fetch that throws (network, DNS, blocked host). HTTP errors are not retried.
const RETRY_DELAY_MS = 800;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Asks the server to start a payment. The price is looked up there, never sent from here.
// Resolves to { url } (send the visitor to Paystack) or { error }.
// Every failure sends one anonymous GoatCounter event named by kind only:
// checkout-error-network, or checkout-error-<HTTP status>. No payload, name or email.
// deps (fetch, wait, track) exist so the unit tests can inject them.
export async function requestCheckout(apiBase, payload, deps = {}) {
  const doFetch = deps.fetch ?? ((url, init) => fetch(url, init));
  const wait = deps.wait ?? pause;
  const report = deps.track ?? track;
  trackCheckoutStart(payload.tierId);

  const send = () => doFetch(`${apiBase}/pay/init`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });

  let res;
  try {
    res = await send();
  } catch {
    await wait(RETRY_DELAY_MS);
    try {
      res = await send();
    } catch {
      report('checkout-error-network');
      return { error: CHECKOUT_UNREACHABLE };
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.authorization_url) {
    report(`checkout-error-${res.status}`);
    return { error: res.status === 409 ? 'Tickets are not on sale yet.' : CHECKOUT_DOWN };
  }
  return { url: data.authorization_url };
}

// Only the server can say the money arrived. Resolves to { pass, ticketNo } when it says issued
// (ticketNo is the email's number, null until the mailer has sent it), else { error }.
export async function fetchPass(apiBase, reference) {
  try {
    const res = await fetch(`${apiBase}/pay/verify?reference=${encodeURIComponent(reference)}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.status === 'issued' && data.pass) {
      const ticketNo = typeof data.ticket_no === 'string' && /^[A-Z0-9-]{1,20}$/.test(data.ticket_no) ? data.ticket_no : null;
      return { pass: data.pass, ticketNo };
    }
    return { error: VERIFY_MESSAGES[data.error] || VERIFY_FALLBACK };
  } catch {
    return { error: VERIFY_UNREACHABLE };
  }
}
