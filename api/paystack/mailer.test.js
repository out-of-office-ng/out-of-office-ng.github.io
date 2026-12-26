// Run: node --test api/paystack/mailer.test.js
// The ticket mailer is replaced by a fake that returns each reply shape of the contract.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handle } from './handler.js';
import { createMemoryStore } from './store.js';
import { orderKey } from './orders.js';
import { mailerTicketType } from './mailer.js';

const SECRET = 'sk_test_mock_not_a_real_key';
const BASE = 'https://pay.test';
const MAILER_URL = 'https://script.test/exec';
const ENV = { PAYSTACK_SECRET_KEY: SECRET, MAILER_URL, MAILER_TOKEN: 'mailer-test-token', ADMIN_TOKEN: 'admin-test-token' };
const TIERS = { single: { id: 'single', name: 'Single', admits: 1, amountKobo: 150000, currency: 'NGN' } };
const PAID = 151000; // price + card fee

const paystack = {
  async initialize() {
    return { ok: true, status: 200, json: { status: true, data: { authorization_url: 'https://checkout.paystack.test/x', access_code: 'ac' } } };
  },
  async verify(reference) {
    return { ok: true, status: 200, json: { status: true, data: { status: 'success', reference, amount: PAID, requested_amount: 150000, currency: 'NGN' } } };
  }
};

// reply: a mailer body, a function (call number) -> body, or 'throw' / 'html'.
function fakeMailer(reply = { ok: true, ticket_no: 'OC-001', already_sent: false }, { delayMs = 0 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    const body = typeof reply === 'function' ? reply(calls.length) : reply;
    if (body === 'throw') throw new TypeError('network down');
    if (body === 'html') return new Response('<html>error</html>', { status: 200 });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchImpl };
}

function setup({ mailer = fakeMailer(), env = ENV } = {}) {
  const store = createMemoryStore();
  const pending = [];
  const deps = { paystack, store, tiers: TIERS, salesEnd: Infinity, mailerFetch: mailer.fetchImpl, waitUntil: (p) => pending.push(p) };
  const call = (request) => handle(request, env, deps);
  const settle = () => Promise.all(pending.splice(0));
  return { store, call, mailer, settle };
}

async function startOrder(call) {
  const res = await call(new Request(`${BASE}/pay/init`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tierId: 'single', name: 'Ada Obi', email: 'ada@example.com' })
  }));
  assert.equal(res.status, 200);
  return (await res.json()).reference;
}

const webhook = (call, reference, { signature, amount = PAID } = {}) => {
  const raw = JSON.stringify({ event: 'charge.success', data: { reference, status: 'success', amount, currency: 'NGN' } });
  const sig = signature ?? createHmac('sha512', SECRET).update(raw).digest('hex');
  return call(new Request(`${BASE}/pay/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-paystack-signature': sig },
    body: raw
  }));
};

const resend = (call, reference, token) => call(new Request(`${BASE}/admin/resend?reference=${encodeURIComponent(reference)}`, {
  method: 'POST',
  headers: token === undefined ? {} : { authorization: `Bearer ${token}` }
}));

test('verify 1: a webhook with a bad signature never calls the mailer', async () => {
  const { call, mailer, settle } = setup();
  const ref = await startOrder(call);
  const res = await webhook(call, ref, { signature: '00'.repeat(64) });
  assert.equal(res.status, 401);
  await settle();
  assert.equal(mailer.calls.length, 0);
});

test('verify 2: the same webhook twice calls the mailer once when the first said ok', async () => {
  const { store, call, mailer, settle } = setup();
  const ref = await startOrder(call);
  assert.equal((await webhook(call, ref)).status, 200);
  await settle();
  assert.equal((await webhook(call, ref)).status, 200);
  await settle();
  assert.equal(mailer.calls.length, 1);
  const order = await store.get(orderKey(ref));
  assert.equal(order.emailed, true);
  assert.equal(order.ticket_no, 'OC-001');
  assert.equal(order.email_error, null);
});

test('verify 3: a 5-second mailer does not delay the 200 to Paystack', async () => {
  const { store, call, settle } = setup({ mailer: fakeMailer(undefined, { delayMs: 5000 }) });
  const ref = await startOrder(call);
  const started = Date.now();
  const res = await webhook(call, ref);
  const elapsed = Date.now() - started;
  assert.equal(res.status, 200);
  assert.ok(elapsed < 1000, `webhook answered in ${elapsed} ms`);
  assert.equal((await store.get(orderKey(ref))).emailed, undefined, 'email not done yet when Paystack gets its 200');
  await settle();
  assert.equal((await store.get(orderKey(ref))).emailed, true);
});

test('the mailer gets the contract body: token in the body, ticket type, the amount Paystack reports', async () => {
  const { call, mailer, settle } = setup();
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  const { url, init, body } = mailer.calls[0];
  assert.equal(url, MAILER_URL);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'follow');
  assert.deepEqual(body, { token: 'mailer-test-token', reference: ref, email: 'ada@example.com', name: 'Ada Obi', ticket_type: 'single', amount_kobo: PAID });
});

test('already_sent: true is saved as emailed with its ticket number', async () => {
  const { store, call, settle } = setup({ mailer: fakeMailer({ ok: true, ticket_no: 'OC-007', already_sent: true }) });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  const order = await store.get(orderKey(ref));
  assert.equal(order.emailed, true);
  assert.equal(order.ticket_no, 'OC-007');
});

for (const error of ['unauthorised', 'bad_email', 'unknown_ticket_type', 'amount_too_low', 'mail_quota_reached', 'busy_try_again', 'send_failed']) {
  test(`ok: false (${error}) saves emailed: false and the error, with no retry in the same request`, async () => {
    const { store, call, mailer, settle } = setup({ mailer: fakeMailer({ ok: false, error }) });
    const ref = await startOrder(call);
    assert.equal((await webhook(call, ref)).status, 200, 'the buyer still gets the pass');
    await settle();
    assert.equal(mailer.calls.length, 1);
    const order = await store.get(orderKey(ref));
    assert.equal(order.status, 'issued');
    assert.equal(order.emailed, false);
    assert.equal(order.email_error, error);
  });
}

test('a network error saves emailed: false and mailer_unreachable', async () => {
  const { store, call, mailer, settle } = setup({ mailer: fakeMailer('throw') });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  assert.equal(mailer.calls.length, 1);
  const order = await store.get(orderKey(ref));
  assert.equal(order.emailed, false);
  assert.equal(order.email_error, 'mailer_unreachable');
});

test('a reply that is not the contract (HTML page) is saved as an error', async () => {
  const { store, call, settle } = setup({ mailer: fakeMailer('html') });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  const order = await store.get(orderKey(ref));
  assert.equal(order.emailed, false);
  assert.equal(order.email_error, 'mailer_bad_reply_http_200');
});

test('after a failed email, a later webhook retry tries again (not marked emailed)', async () => {
  const mailer = fakeMailer((n) => (n === 1 ? { ok: false, error: 'busy_try_again' } : { ok: true, ticket_no: 'OC-002', already_sent: false }));
  const { store, call, settle } = setup({ mailer });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  await webhook(call, ref);
  await settle();
  assert.equal(mailer.calls.length, 2);
  assert.equal((await store.get(orderKey(ref))).ticket_no, 'OC-002');
});

test('an amount mismatch issues no pass and never calls the mailer', async () => {
  const mailer = fakeMailer();
  const store = createMemoryStore();
  const pending = [];
  const bad = { ...paystack, async verify(reference) { return { ok: true, status: 200, json: { status: true, data: { status: 'success', reference, amount: 100, currency: 'NGN' } } }; } };
  const call = (r) => handle(r, ENV, { paystack: bad, store, tiers: TIERS, salesEnd: Infinity, mailerFetch: mailer.fetchImpl, waitUntil: (p) => pending.push(p) });
  const ref = await startOrder(call);
  await webhook(call, ref, { amount: 100 });
  await Promise.all(pending);
  assert.equal(mailer.calls.length, 0);
  assert.equal((await store.get(orderKey(ref))).status, 'pending');
});

test('without MAILER_URL and MAILER_TOKEN the mailer is never called', async () => {
  const { call, mailer, settle } = setup({ env: { PAYSTACK_SECRET_KEY: SECRET } });
  const ref = await startOrder(call);
  assert.equal((await webhook(call, ref)).status, 200);
  await settle();
  assert.equal(mailer.calls.length, 0);
});

test('resend: no token, a wrong token, or no ADMIN_TOKEN on the Worker gets 401 and no email', async () => {
  const { call, mailer, settle } = setup();
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  assert.equal((await resend(call, ref)).status, 401);
  assert.equal((await resend(call, ref, 'wrong')).status, 401);
  assert.equal((await resend(call, ref, '')).status, 401);
  const noAdmin = setup({ env: { ...ENV, ADMIN_TOKEN: undefined } });
  const ref2 = await startOrder(noAdmin.call);
  assert.equal((await resend(noAdmin.call, ref2, 'undefined')).status, 401);
  assert.equal(mailer.calls.length, 1, 'only the webhook email');
});

test('resend with the admin token calls the mailer again, even when already emailed', async () => {
  const mailer = fakeMailer((n) => ({ ok: true, ticket_no: 'OC-003', already_sent: n > 1 }));
  const { call, settle } = setup({ mailer });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  const res = await resend(call, ref, 'admin-test-token');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, ticket_no: 'OC-003', already_sent: true });
  assert.equal(mailer.calls.length, 2);
  assert.equal(mailer.calls[1].body.amount_kobo, PAID, 'resend sends the amount Paystack reported');
});

test('resend for an order with no pass is 404 and sends nothing', async () => {
  const { call, mailer } = setup();
  const ref = await startOrder(call);
  assert.equal((await resend(call, ref, 'admin-test-token')).status, 404);
  assert.equal((await resend(call, 'OOO_single_nope', 'admin-test-token')).status, 404);
  assert.equal(mailer.calls.length, 0);
});

test('old Standard and Couple orders are sent to the mailer as single and double', () => {
  assert.equal(mailerTicketType('standard'), 'single');
  assert.equal(mailerTicketType('couple'), 'double');
  for (const t of ['single', 'double', 'group3']) assert.equal(mailerTicketType(t), t);
});

test('resend for an old Couple order sends ticket_type double', async () => {
  const { store, call, mailer } = setup();
  const ref = 'OOO_couple_3aae53b5cd70b43f4e64b8bc';
  await store.put(orderKey(ref), { reference: ref, tierId: 'couple', tierName: 'Couple Ticket', name: 'Ada', email: 'ada@example.com', amountKobo: 3000000, currency: 'NGN', status: 'issued', pass: { code: 'OOO-LOS-123456' } });
  const res = await resend(call, ref, 'admin-test-token');
  assert.equal(res.status, 200);
  assert.equal(mailer.calls[0].body.ticket_type, 'double');
  assert.equal(mailer.calls[0].body.amount_kobo, 3000000);
});

const orderStatus = (call, reference, token) => call(new Request(`${BASE}/admin/order?reference=${encodeURIComponent(reference)}`, {
  headers: token === undefined ? {} : { authorization: `Bearer ${token}` }
}));

test('admin order status: shows why a paid order has no email, with no buyer details, and sends nothing', async () => {
  const mailer = fakeMailer({ ok: false, error: 'amount_too_low' });
  const { call, settle } = setup({ mailer });
  const ref = await startOrder(call);
  await webhook(call, ref);
  await settle();
  const res = await orderStatus(call, ref, 'admin-test-token');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { reference: ref, status: 'issued', tier: 'single', price_kobo: 150000, paid_kobo: PAID, emailed: false, email_error: 'amount_too_low', ticket_no: null });
  assert.doesNotMatch(JSON.stringify(body), /Ada|example\.com|OOO-LOS/);
  assert.equal(mailer.calls.length, 1, 'the status read calls no mailer');
});

test('admin order status: 401 without the admin token, 404 for an unknown reference', async () => {
  const { call } = setup();
  const ref = await startOrder(call);
  assert.equal((await orderStatus(call, ref)).status, 401);
  assert.equal((await orderStatus(call, ref, 'wrong')).status, 401);
  assert.equal((await orderStatus(call, 'OOO_single_nope', 'admin-test-token')).status, 404);
  const pending = await orderStatus(call, ref, 'admin-test-token');
  assert.equal((await pending.json()).status, 'pending');
});

test('a failed ticket email is logged with the reference and the error only', async () => {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    const { call, settle } = setup({ mailer: fakeMailer({ ok: false, error: 'amount_too_low' }) });
    const ref = await startOrder(call);
    await webhook(call, ref);
    await settle();
    assert.deepEqual(lines, [`ticket_email_failed reference=${ref} error=amount_too_low`]);
  } finally { console.error = original; }
});
