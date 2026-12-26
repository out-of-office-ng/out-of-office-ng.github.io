// Run: node --test api/paystack/
// Paystack is mocked: no network, no real keys. Every test goes through handle().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handle } from './handler.js';
import { createMemoryStore } from './store.js';
import { orderKey } from './orders.js';
import { TIERS, SALES_END } from './tiers.js';

const SECRET = 'sk_test_mock_not_a_real_key';
const ENV = { PAYSTACK_SECRET_KEY: SECRET };
const BASE = 'https://pay.test';

// Tier with a test amount, so tests never depend on the real prices.
const TEST_TIERS = {
  standard: { id: 'standard', name: 'Standard Ticket (test)', amountKobo: 150000, currency: 'NGN' }
};
// The real table, as J03 confirmed it.
const TBA_TIERS = {
  standard: { id: 'standard', name: 'Standard Ticket', amountKobo: null, currency: 'NGN' }
};

function fakePaystack({ verifyData = (ref) => ({ status: 'success', reference: ref, amount: 150000, currency: 'NGN' }) } = {}) {
  const calls = { initialize: [], verify: [] };
  return {
    calls,
    async initialize(payload) {
      calls.initialize.push(payload);
      return { ok: true, status: 200, json: { status: true, data: { authorization_url: 'https://checkout.paystack.test/abc', access_code: 'ac_abc' } } };
    },
    async verify(reference) {
      calls.verify.push(reference);
      return { ok: true, status: 200, json: { status: true, data: verifyData(reference) } };
    }
  };
}

function setup(opts = {}) {
  const paystack = fakePaystack(opts.paystack);
  const store = createMemoryStore();
  const deps = { paystack, store, tiers: opts.tiers ?? TEST_TIERS, salesEnd: opts.salesEnd ?? Infinity };
  const call = (request) => handle(request, ENV, deps);
  return { paystack, store, call };
}

const init = (call, extra = {}) =>
  call(new Request(`${BASE}/pay/init`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tierId: 'standard', name: 'Ada', email: 'ada@example.com', ...extra })
  }));

const verify = (call, reference) => call(new Request(`${BASE}/pay/verify?reference=${encodeURIComponent(reference)}`));

const webhook = (call, event, { secret = SECRET, signature } = {}) => {
  const raw = JSON.stringify(event);
  const sig = signature ?? createHmac('sha512', secret).update(raw).digest('hex');
  return call(new Request(`${BASE}/pay/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-paystack-signature': sig },
    body: raw
  }));
};

const chargeSuccess = (reference) => ({ event: 'charge.success', data: { reference, status: 'success', amount: 150000, currency: 'NGN' } });

async function startOrder(call) {
  const res = await init(call);
  assert.equal(res.status, 200);
  return (await res.json()).reference;
}

test('the real tier table has the three confirmed 0x04 tickets and prices', async () => {
  const { TIERS } = await import('./tiers.js');
  assert.deepEqual(Object.keys(TIERS).sort(), ['double', 'group3', 'single']);
  assert.equal(TIERS.single.amountKobo, 1000000);
  assert.equal(TIERS.double.amountKobo, 2000000);
  assert.equal(TIERS.group3.amountKobo, 3000000);
  for (const t of Object.values(TIERS)) {
    assert.equal(t.currency, 'NGN');
    assert.equal(t.amountKobo, 1000000 * t.admits, `${t.id} is ₦10,000 per person`);
    assert.deepEqual(t.pastAmountsKobo, [1250000 * t.admits], `${t.id} still verifies at ₦12,500 per person`);
  }
});

test('an order started before a price change still verifies at the price it recorded', async () => {
  const tiers = { standard: { id: 'standard', name: 'Standard (test)', amountKobo: 150000, currency: 'NGN' } };
  const { paystack, call } = setup({ tiers });
  const reference = await startOrder(call);
  // The price drops while the buyer is still in checkout.
  tiers.standard = { ...tiers.standard, amountKobo: 120000, pastAmountsKobo: [150000] };
  const res = await verify(call, reference);
  assert.equal(res.status, 200);
  // New orders are charged the new price, never the past one.
  await startOrder(call);
  assert.equal(paystack.calls.initialize.at(-1).amount, 120000);
});

test('a past price is refused for an order that recorded the new price', async () => {
  const tiers = { standard: { id: 'standard', name: 'Standard (test)', amountKobo: 120000, pastAmountsKobo: [150000], currency: 'NGN' } };
  const { call } = setup({ tiers, paystack: { verifyData: (ref) => ({ status: 'success', reference: ref, amount: 150000, currency: 'NGN' }) } });
  const reference = await startOrder(call);
  const res = await verify(call, reference);
  assert.equal(res.status, 409);
});

test('init refuses while prices are TBA and never calls Paystack', async () => {
  const { paystack, call } = setup({ tiers: TBA_TIERS });
  const res = await init(call);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'tickets_not_on_sale');
  assert.equal(paystack.calls.initialize.length, 0);
});

test('init takes the price from the server table, not from the request', async () => {
  const { paystack, call } = setup();
  const res = await init(call, { amount: 1 });
  assert.equal(res.status, 200);
  assert.equal(paystack.calls.initialize[0].amount, 150000);
  const body = await res.json();
  assert.equal(JSON.stringify(body).includes('sk_test'), false, 'secret key must never leave the server');
});

test('init sends the ticket type and buyer name to Paystack as metadata', async () => {
  const { paystack, call } = setup({ tiers: TIERS });
  const res = await init(call, { tierId: 'group3', name: '  Ada Obi ' });
  assert.equal(res.status, 200);
  const sent = paystack.calls.initialize[0];
  assert.equal(sent.amount, 3000000);
  assert.deepEqual(sent.metadata, { tier_id: 'group3', ticket_type: 'Group of 3', admits: 3, name: 'Ada Obi' });
  assert.match(sent.reference, /^OOO_group3_[0-9a-f]{24}$/);
});

test('old tickets are no longer sold', async () => {
  const { paystack, call } = setup({ tiers: TIERS });
  for (const tierId of ['standard', 'couple']) {
    const res = await init(call, { tierId });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'unknown_tier');
  }
  assert.equal(paystack.calls.initialize.length, 0);
});

test('an order made with an old ticket still verifies at its old price', async () => {
  const ref = 'OOO_couple_3aae53b5cd70b43f4e64b8bc';
  const { store, call } = setup({
    tiers: TIERS,
    paystack: { verifyData: (r) => ({ status: 'success', reference: r, amount: 3000000, currency: 'NGN' }) }
  });
  await store.put(orderKey(ref), { reference: ref, tierId: 'couple', tierName: 'Couple Ticket', name: 'Ada', email: 'ada@example.com', amountKobo: 3000000, currency: 'NGN', utm: {}, status: 'pending', pass: null });
  const out = await (await verify(call, ref)).json();
  assert.equal(out.status, 'issued');
  assert.equal(out.pass.tier, 'Couple Ticket');
});

test('wrong webhook signature is rejected and issues no pass', async () => {
  const { paystack, store, call } = setup();
  const ref = await startOrder(call);
  const res = await webhook(call, chargeSuccess(ref), { secret: 'sk_test_wrong' });
  assert.equal(res.status, 401);
  assert.equal(paystack.calls.verify.length, 0);
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('missing webhook signature is rejected', async () => {
  const { call } = setup();
  const ref = await startOrder(call);
  const res = await call(new Request(`${BASE}/pay/webhook`, { method: 'POST', body: JSON.stringify(chargeSuccess(ref)) }));
  assert.equal(res.status, 401);
});

test('amount mismatch is rejected on verify and issues no pass', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => ({ status: 'success', reference: ref, amount: 100000, currency: 'NGN' }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('currency mismatch is rejected via the webhook too', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => ({ status: 'success', reference: ref, amount: 150000, currency: 'USD' }) } });
  const ref = await startOrder(call);
  const res = await webhook(call, chargeSuccess(ref));
  // A 409 is a final answer, so the webhook returns 200 and Paystack does not retry.
  assert.equal(res.status, 200);
  assert.equal((await res.json()).outcome, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('failed payment status is rejected and issues no pass', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => ({ status: 'failed', reference: ref, amount: 150000, currency: 'NGN' }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 402);
  assert.equal((await res.json()).error, 'payment_not_successful');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('unknown reference is refused, so no pass can be made for a payment we did not start', async () => {
  const { paystack, call } = setup();
  const res = await verify(call, 'OOO_standard_not_ours');
  assert.equal(res.status, 404);
  assert.equal(paystack.calls.verify.length, 0);
});

test('a replayed reference gives the same pass and does not ask Paystack again', async () => {
  const { paystack, call } = setup();
  const ref = await startOrder(call);
  const first = (await (await verify(call, ref)).json()).pass;
  const second = (await (await verify(call, ref)).json()).pass;
  assert.equal(second.code, first.code);
  assert.equal(paystack.calls.verify.length, 1);
});

test('good path issues one pass whether the browser or the webhook asks first', async () => {
  const { store, call } = setup();
  const ref = await startOrder(call);
  const fromBrowser = await (await verify(call, ref)).json();
  const hook = await webhook(call, chargeSuccess(ref));
  assert.equal(hook.status, 200);
  const fromWebhookReplay = await (await verify(call, ref)).json();

  assert.equal(fromBrowser.status, 'issued');
  assert.match(fromBrowser.pass.code, /^OOO-LOS-\d{6}$/);
  assert.equal(fromWebhookReplay.pass.code, fromBrowser.pass.code);
  assert.equal((await store.get(orderKey(ref))).pass.code, fromBrowser.pass.code);
});

test('webhook first, then browser: the browser sees the same single pass', async () => {
  const { paystack, call } = setup();
  const ref = await startOrder(call);
  await webhook(call, chargeSuccess(ref));
  const pass = (await (await verify(call, ref)).json()).pass;
  assert.match(pass.code, /^OOO-LOS-\d{6}$/);
  assert.equal(paystack.calls.verify.length, 1);
});

test('non-charge webhook events are ignored', async () => {
  const { call } = setup();
  const res = await webhook(call, { event: 'transfer.success', data: { reference: 'x' } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ignored, true);
});

test('init stores only the four UTM campaign tags, trimmed and capped', async () => {
  const { store, call } = setup();
  const res = await init(call, {
    utm: { utm_source: ' instagram ', utm_campaign: 'games-day', evil: '<script>', utm_content: 'x'.repeat(500) }
  });
  const { reference } = await res.json();
  const order = await store.get(orderKey(reference));
  assert.equal(order.utm.utm_source, 'instagram');
  assert.equal(order.utm.utm_campaign, 'games-day');
  assert.equal(order.utm.utm_content.length, 100);
  assert.equal('evil' in order.utm, false);
});

// Card fee passed to the buyer: Paystack's amount is price + fee, and requested_amount is the price.
const FEE = 3000; // NGN 30, under the 250000 kobo limit
const withFee = (ref, { requested = 150000, amount = 150000 + FEE, currency = 'NGN' } = {}) =>
  ({ status: 'success', reference: ref, requested_amount: requested, amount, currency });
const noRequested = (ref, amount, currency = 'NGN') => ({ status: 'success', reference: ref, amount, currency });

test('paid = price + card fee issues a pass', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => withFee(ref) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'issued');
  assert.match(body.pass.code, /^OOO-LOS-\d{6}$/);
  assert.equal((await store.get(orderKey(ref))).status, 'issued');
});

test('requested amount that is not the tier price is refused (409 amount_mismatch)', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => withFee(ref, { requested: 140000, amount: 140000 + FEE }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('paid less than the requested amount is refused', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => withFee(ref, { amount: 149999 }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('a fee above the cap is refused', async () => {
  const { call } = setup({ paystack: { verifyData: (ref) => withFee(ref, { amount: 150000 + 250001 }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
});

test('a non-integer paid amount is refused', async () => {
  const { call } = setup({ paystack: { verifyData: (ref) => withFee(ref, { amount: 153000.5 }) } });
  const ref = await startOrder(call);
  assert.equal((await verify(call, ref)).status, 409);
});

test('without requested_amount, paid = price is issued (old strict rule)', async () => {
  const { call } = setup({ paystack: { verifyData: (ref) => noRequested(ref, 150000) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'issued');
});

test('without requested_amount, paid = price + fee is refused (old strict rule)', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => noRequested(ref, 150000 + FEE) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('a replayed reference with a card fee returns the same pass and does not ask Paystack again', async () => {
  const { paystack, call } = setup({ paystack: { verifyData: (ref) => withFee(ref) } });
  const ref = await startOrder(call);
  const first = (await (await verify(call, ref)).json()).pass;
  const second = (await (await verify(call, ref)).json()).pass;
  assert.equal(second.code, first.code);
  assert.equal(paystack.calls.verify.length, 1);
});

test('wrong currency is refused even when the fee amount is right', async () => {
  const { store, call } = setup({ paystack: { verifyData: (ref) => withFee(ref, { currency: 'USD' }) } });
  const ref = await startOrder(call);
  const res = await verify(call, ref);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'amount_mismatch');
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('verify returns the email ticket number once the mailer has saved it', async () => {
  const { store, call } = setup();
  const ref = await startOrder(call);
  const first = await (await verify(call, ref)).json();
  assert.equal(first.status, 'issued');
  assert.equal('ticket_no' in first, false, 'no number before the email is sent');
  await store.put(orderKey(ref), { ...(await store.get(orderKey(ref))), emailed: true, ticket_no: 'OC-014' });
  const again = await (await verify(call, ref)).json();
  assert.equal(again.ticket_no, 'OC-014');
  assert.equal(again.pass.code, first.pass.code);
  await store.put(orderKey(ref), { ...(await store.get(orderKey(ref))), ticket_no: '<b>x</b>' });
  assert.equal('ticket_no' in (await (await verify(call, ref)).json()), false, 'a malformed number is not returned');
});

test('after the event no new order starts, but one already paid still verifies', async () => {
  assert.equal(new Date(SALES_END).toISOString(), '2026-12-20T20:00:00.000Z');
  const before = setup();
  const { reference } = await (await init(before.call)).json();
  const after = (request) => handle(request, ENV, { paystack: before.paystack, store: before.store, tiers: TEST_TIERS, salesEnd: Date.now() - 1 });
  const res = await init(after);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'sales_closed');
  assert.equal(before.paystack.calls.initialize.length, 1);
  assert.equal((await verify(after, reference)).status, 200);
});
