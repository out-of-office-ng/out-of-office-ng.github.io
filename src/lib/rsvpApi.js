// Requests to the /pay/* server (api/paystack). No UI here: each call returns
// either a result or the message to show, so RsvpDrawer keeps its own state.
import { trackCheckoutStart } from './pixel.js';
import { VERIFY_UNREACHABLE, VERIFY_FALLBACK, VERIFY_MESSAGES } from './verifyMessages.js';
export const CHECKOUT_DOWN = 'Checkout is unavailable. No pass was issued or payment taken.';

// Asks the server to start a payment. The price is looked up there, never sent from here.
// Resolves to { url } (send the visitor to Paystack) or { error }.
export async function requestCheckout(apiBase, payload) {
  trackCheckoutStart(payload.tierId);
  try {
    const res = await fetch(`${apiBase}/pay/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.authorization_url) {
      return { error: res.status === 409 ? 'Tickets are not on sale yet.' : CHECKOUT_DOWN };
    }
    return { url: data.authorization_url };
  } catch {
    return { error: CHECKOUT_DOWN };
  }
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
