// "Find my pass": the visitor pastes the payment reference from their Paystack
// receipt. The only server call is the existing GET /pay/verify, the same one
// the checkout return uses. Nothing is built here; the pass is what the server sends.
import { VERIFY_UNREACHABLE, VERIFY_FALLBACK, VERIFY_MESSAGES } from './verifyMessages.js';

// Same shape as initPayment makes: OOO_<tier>_<24 hex characters>.
// standard and couple are the tickets sold before 10 Dec 2026: their passes still look up.
const REFERENCE_RE = /^OOO_(single|double|group3|standard|couple)_[0-9a-f]{24}$/;
export const REFERENCE_HINT = 'That does not look like a payment reference. It starts with OOO_ and the ticket, for example OOO_single_.';
export const LOOKUP_NOT_SET_UP = 'The pass lookup is not set up yet. Try again later.';

// Returns the trimmed reference, or null when it does not have the expected shape.
export function normaliseReference(input) {
  const ref = typeof input === 'string' ? input.trim() : '';
  return REFERENCE_RE.test(ref) ? ref : null;
}

// Rows to show for an issued pass. Dates use Lagos time, so every reader sees the same day.
export function passLines(pass) {
  const issued = new Date(pass.issuedAt).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos'
  });
  return [
    { label: 'Name', value: pass.name },
    { label: 'Pass code', value: pass.code },
    { label: 'Tier', value: pass.tier },
    { label: 'Reference', value: pass.ref },
    { label: 'Issued', value: issued }
  ];
}

// Resolves to { pass } when the server says issued, else { error } with the message to show.
export async function lookupPass(apiBase, reference, fetchImpl = globalThis.fetch) {
  if (!apiBase) return { error: LOOKUP_NOT_SET_UP };
  try {
    const res = await fetchImpl(`${apiBase}/pay/verify?reference=${encodeURIComponent(reference)}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.status === 'issued' && data.pass) return { pass: data.pass };
    return { error: VERIFY_MESSAGES[data.error] || VERIFY_FALLBACK };
  } catch {
    return { error: VERIFY_UNREACHABLE };
  }
}
