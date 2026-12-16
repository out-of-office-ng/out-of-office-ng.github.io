// Core payment logic. A pass is created only here, and only after Paystack's
// verify API says the money arrived for the right amount and currency.
import { findTier, isTierPrice, LEGACY_TIERS } from './tiers.js';
import { sendPurchase } from './meta-events.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

// Keeps only the four campaign tags, short strings. Stored for attribution only.
export function sanitizeUtm(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of UTM_KEYS) {
    const value = typeof input[key] === 'string' ? input[key].trim().slice(0, 100) : '';
    if (value) out[key] = value;
  }
  return out;
}
export const orderKey = (reference) => `order:${reference}`;

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}

function randomHex(bytes) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSixDigits() {
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return String(100000 + (buf[0] % 900000));
}

export async function initPayment({ body, paystack, store, tiers, callbackUrl }) {
  const tier = findTier(body?.tierId, tiers);
  if (!tier) return json({ error: 'unknown_tier' }, 400);

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!name || !EMAIL_RE.test(email)) return json({ error: 'name_and_email_required' }, 400);

  // Prices are TBA until the owner sets them: refuse rather than charge a guess.
  if (!Number.isInteger(tier.amountKobo) || tier.amountKobo <= 0) {
    return json({ error: 'tickets_not_on_sale' }, 409);
  }

  const reference = `OOO_${tier.id}_${randomHex(12)}`;
  const payload = {
    email,
    amount: tier.amountKobo,
    currency: tier.currency,
    reference,
    metadata: { tier_id: tier.id, ticket_type: tier.name, admits: tier.admits ?? 1, name }
  };
  if (callbackUrl) payload.callback_url = callbackUrl;

  const res = await paystack.initialize(payload);
  if (!res.ok || res.json?.status !== true) return json({ error: 'payment_init_failed' }, 502);

  await store.put(orderKey(reference), {
    reference,
    tierId: tier.id,
    tierName: tier.name,
    name,
    email,
    amountKobo: tier.amountKobo,
    currency: tier.currency,
    utm: sanitizeUtm(body.utm),
    status: 'pending',
    pass: null
  });

  return json({
    reference,
    authorization_url: res.json.data.authorization_url,
    access_code: res.json.data.access_code
  });
}

// Card fees can be passed to the buyer, so Paystack's `amount` (what was paid)
// can be above the price. `requested_amount` is the price the merchant asked
// for, before fees. Paystack's documented cap on local fees is NGN 2,000
// (200000 kobo); this limit is a little above it, so a legitimate fee passes.
export const MAX_FEE_KOBO = 250000;

// All amounts are integers in kobo. Without requested_amount, fall back to the
// strict rule: the paid amount must equal the tier price exactly. "Tier price" is
// the price now or a past price of that tier, and it must equal what the order recorded.
export function amountOk(data, order, tier) {
  if (!tier) return false;
  const requested = data.requested_amount;
  if (requested === undefined || requested === null) {
    return data.amount === order.amountKobo && isTierPrice(tier, data.amount);
  }
  if (!Number.isInteger(requested) || requested !== order.amountKobo || !isTierPrice(tier, requested)) {
    return false;
  }
  return Number.isInteger(data.amount) && data.amount >= requested && data.amount - requested <= MAX_FEE_KOBO;
}

// Returns { httpStatus, body }. Replaying a reference returns the stored pass
// without calling Paystack again, so each order gets exactly one pass code.
export async function verifyAndIssue({ reference, paystack, store, tiers, meta }) {
  const order = typeof reference === 'string' ? await store.get(orderKey(reference)) : null;
  if (!order) return { httpStatus: 404, body: { error: 'unknown_reference' } };
  if (order.status === 'issued') {
    // The email's ticket number (e.g. OC-001), once the mailer has sent it, so the
    // "You're in" screen can show the same number as the email.
    const ticketNo = typeof order.ticket_no === 'string' && /^[A-Z0-9-]{1,20}$/.test(order.ticket_no) ? order.ticket_no : null;
    return { httpStatus: 200, body: { status: 'issued', pass: order.pass, ...(ticketNo ? { ticket_no: ticketNo } : {}) } };
  }

  const res = await paystack.verify(reference);
  if (!res.ok || res.json?.status !== true) return { httpStatus: 502, body: { error: 'verify_failed' } };

  const data = res.json.data || {};
  if (data.status !== 'success') {
    return { httpStatus: 402, body: { error: 'payment_not_successful', status: data.status ?? null } };
  }

  // A ticket no longer on sale still verifies at the price it was sold at.
  const tier = findTier(order.tierId, tiers) ?? findTier(order.tierId, LEGACY_TIERS);
  if (data.reference !== reference || !amountOk(data, order, tier) || data.currency !== order.currency) {
    return { httpStatus: 409, body: { error: 'amount_mismatch' } };
  }

  const pass = {
    code: `OOO-LOS-${randomSixDigits()}`,
    ref: reference,
    name: order.name,
    tier: order.tierName,
    issuedAt: new Date().toISOString()
  };
  await store.put(orderKey(reference), { ...order, status: 'issued', pass });
  // Ad conversion after the pass is saved. A failure here never changes the answer to the buyer.
  if (meta) await sendPurchase({ order, reference, ...meta });
  return { httpStatus: 200, body: { status: 'issued', pass } };
}
