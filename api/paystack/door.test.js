// Run: node --test api/paystack/door.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.js';
import { createMemoryStore } from './store.js';
import { orderKey } from './orders.js';
import { DOOR_PAGE } from './door-page.js';

const BASE = 'https://pay.test';
const ENV = { PAYSTACK_SECRET_KEY: 'sk_test_mock_not_a_real_key', ADMIN_TOKEN: 'admin-test-token' };
const AUTH = { authorization: 'Bearer admin-test-token' };

function order(ref, { tierId, tierName, code, name, status = 'issued', ...rest }) {
  return { reference: ref, tierId, tierName, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, amountKobo: 1, currency: 'NGN', status, pass: status === 'issued' ? { code, ref, name, tier: tierName } : null, ...rest };
}

async function setup(env = ENV) {
  const store = createMemoryStore();
  await store.put(orderKey('OOO_single_a'), order('OOO_single_a', { tierId: 'single', tierName: 'Single', code: 'OOO-LOS-111111', name: 'Zainab Bello' }));
  await store.put(orderKey('OOO_group3_b'), order('OOO_group3_b', { tierId: 'group3', tierName: 'Group of 3', code: 'OOO-LOS-333333', name: 'ada Obi', ticket_no: 'OC-007', emailed: true }));
  await store.put(orderKey('OOO_couple_c'), order('OOO_couple_c', { tierId: 'couple', tierName: 'Couple Ticket', code: 'OOO-LOS-222222', name: 'Chidi Eze' }));
  await store.put(orderKey('OOO_double_d'), order('OOO_double_d', { tierId: 'double', tierName: 'Double', name: 'Pending Person', status: 'pending' }));
  const call = (path, init = {}) => handle(new Request(`${BASE}${path}`, init), env, { paystack: {}, store });
  const checkin = (body, headers = AUTH) => call('/admin/checkin', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { store, call, checkin };
}

test('the pass list needs the admin token', async () => {
  const { call } = await setup();
  assert.equal((await call('/admin/passes')).status, 401);
  assert.equal((await call('/admin/passes', { headers: { authorization: 'Bearer wrong' } })).status, 401);
  const noAdmin = await setup({ PAYSTACK_SECRET_KEY: 'x' });
  assert.equal((await noAdmin.call('/admin/passes', { headers: { authorization: 'Bearer undefined' } })).status, 401);
});

test('the pass list has paid passes only, sorted by name, with no email', async () => {
  const { call } = await setup();
  const res = await call('/admin/passes', { headers: AUTH });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.passes.map((p) => p.name), ['ada Obi', 'Chidi Eze', 'Zainab Bello']);
  assert.deepEqual(body.totals, { passes: 3, people: 6, admitted: 0 });
  assert.equal(JSON.stringify(body).includes('@'), false, 'no email reaches the door');
  const couple = body.passes.find((p) => p.code === 'OOO-LOS-222222');
  assert.equal(couple.admits, 2, 'old Couple tickets admit 2');
});

test('check-in lets everyone on the pass in, then refuses the same pass', async () => {
  const { checkin, call } = await setup();
  const first = await checkin({ code: ' ooo-los-333333 ' });
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.let_in, 3);
  assert.equal(body.pass.admitted, 3);
  const again = await checkin({ code: 'OOO-LOS-333333' });
  assert.equal(again.status, 409);
  assert.equal((await again.json()).error, 'already_checked_in');
  const totals = (await (await call('/admin/passes', { headers: AUTH })).json()).totals;
  assert.equal(totals.admitted, 3);
});

test('a group can come in parts, but never more than the pass admits', async () => {
  const { checkin } = await setup();
  assert.equal((await checkin({ code: 'OOO-LOS-333333', people: 2 })).status, 200);
  const tooMany = await checkin({ code: 'OOO-LOS-333333', people: 2 });
  assert.equal(tooMany.status, 409);
  assert.deepEqual([(await tooMany.json()).error], ['too_many_people']);
  const last = await checkin({ code: 'OOO-LOS-333333', people: 1 });
  assert.equal((await last.json()).pass.admitted, 3);
  assert.equal((await checkin({ code: 'OOO-LOS-333333', people: 1 })).status, 409);
});

test('the ticket number from the email checks in the same pass', async () => {
  const { checkin, call } = await setup();
  const list = (await (await call('/admin/passes', { headers: AUTH })).json()).passes;
  assert.equal(list.find((p) => p.code === 'OOO-LOS-333333').ticketNo, 'OC-007');
  assert.equal(list.find((p) => p.code === 'OOO-LOS-111111').ticketNo, null);
  const res = await checkin({ code: ' oc-007 ', people: 1 });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).pass.code, 'OOO-LOS-333333');
  const byCode = await checkin({ code: 'OOO-LOS-333333' });
  assert.equal((await byCode.json()).pass.admitted, 3, 'the same pass, whichever number is typed');
  assert.equal((await checkin({ code: 'OC-999' })).status, 404);
});

test('bad input is refused and changes nothing', async () => {
  const { checkin, store } = await setup();
  assert.equal((await checkin({ code: 'OOO LOS 12' })).status, 400);
  assert.equal((await checkin({ code: '' })).status, 400);
  assert.equal((await checkin({ code: 'OOO-LOS-999999' })).status, 404);
  assert.equal((await checkin({ code: 'OOO-LOS-111111', people: 0 })).status, 400);
  assert.equal((await checkin({ code: 'OOO-LOS-111111', people: 1.5 })).status, 400);
  assert.equal((await checkin({ code: 'OOO-LOS-111111' }, {})).status, 401);
  assert.equal((await checkin({ code: 'OOO-LOS-111111' }, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await store.get(orderKey('OOO_single_a'))).admitted, undefined);
});

test('an unpaid order cannot be checked in', async () => {
  const { store, checkin } = await setup();
  await store.put(orderKey('OOO_single_e'), order('OOO_single_e', { tierId: 'single', tierName: 'Single', name: 'Not Paid', status: 'pending', pass: { code: 'OOO-LOS-555555' } }));
  assert.equal((await checkin({ code: 'OOO-LOS-555555' })).status, 404);
});

test('the door page is served with no data and a strict content policy', async () => {
  const { call } = await setup();
  const res = await call('/door');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  const html = await res.text();
  assert.equal(html, DOOR_PAGE);
  for (const leak of ['OOO-LOS-111111', 'Zainab', '@example.com']) assert.equal(html.includes(leak), false, `no pass data in the page (${leak})`);
  assert.equal(/innerHTML|insertAdjacentHTML|document\.write/.test(html), false, 'buyer names are only set as text');
});
