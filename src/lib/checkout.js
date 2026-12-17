// Checkout form logic shared by the pass sheet (RsvpDrawer) and the film strip
// (NextEdition): the same validation, the same payload, the same request. No UI here.
import { PASS_TIER_IDS } from './passLink.js';
import { CHECKOUT_DOWN, requestCheckout } from './rsvpApi.js';

// The server's check (api/paystack/orders.js EMAIL_RE): something@something.something, no spaces.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CHECKOUT_ERRORS = {
  tier: 'Choose a ticket.',
  name: 'Name required to issue your pass.',
  email: 'Email required for your receipt.',
  emailFormat: 'Enter a full email address, like you@example.com.'
};

// Returns { tier?, name?, email? }: the message for each field that is wrong. Empty object = valid.
// Field order is the order on the page, so the first key is the field to focus.
export function validateCheckout({ tierId, name, email } = {}) {
  const errors = {};
  if (!PASS_TIER_IDS.includes(tierId)) errors.tier = CHECKOUT_ERRORS.tier;
  if (!String(name ?? '').trim()) errors.name = CHECKOUT_ERRORS.name;
  const mail = String(email ?? '').trim();
  if (!mail) errors.email = CHECKOUT_ERRORS.email;
  else if (!EMAIL_RE.test(mail)) errors.email = CHECKOUT_ERRORS.emailFormat;
  return errors;
}

// The /pay/init body. The price is never sent: the server looks it up from tierId.
export function buildCheckoutPayload({ tierId, name, email, utm } = {}) {
  return {
    tierId,
    name: String(name ?? '').trim(),
    email: String(email ?? '').trim(),
    utm: utm && typeof utm === 'object' ? utm : {}
  };
}

// Validate, then ask the server to start the payment. Resolves to one of
//   { errors }  fields to fix; nothing was sent
//   { error }   message for the whole form (checkout down, unreachable, not on sale)
//   { url }     the Paystack page to send the visitor to
// deps.request replaces requestCheckout in the unit tests.
export async function startCheckout(apiBase, fields, deps = {}) {
  const errors = validateCheckout(fields);
  if (Object.keys(errors).length) return { errors };
  if (!apiBase) return { error: CHECKOUT_DOWN };
  const request = deps.request ?? requestCheckout;
  return request(apiBase, buildCheckoutPayload(fields));
}
