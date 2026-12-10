// Run: node --test src/lib/findPass.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseReference, passLines, lookupPass, REFERENCE_HINT, LOOKUP_NOT_SET_UP } from './findPass.js';
import { VERIFY_UNREACHABLE, VERIFY_FALLBACK, VERIFY_MESSAGES } from './verifyMessages.js';

const GOOD = 'OOO_standard_3aae53b5cd70b43f4e64b8bc';
const API = 'https://ooo-pay.test';

// A fake fetch that answers with a status and a JSON body.
const reply = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a real-looking reference is accepted, trimmed and tier-checked', () => {
  assert.equal(normaliseReference(GOOD), GOOD);
  assert.equal(normaliseReference(`  ${GOOD}\n`), GOOD);
  assert.equal(normaliseReference('OOO_couple_3aae53b5cd70b43f4e64b8bc'), 'OOO_couple_3aae53b5cd70b43f4e64b8bc');
});

test('anything else is refused with the hint, not sent to the server', () => {
  for (const bad of ['', '   ', 'OOO_vip_3aae53b5cd70b43f4e64b8bc', 'OOO_standard_3AAE53B5CD70B43F4E64B8BC', 'OOO_standard_123', 'ref123', GOOD + 'x', null, 42]) {
    assert.equal(normaliseReference(bad), null, `refused: ${JSON.stringify(bad)}`);
  }
  assert.match(REFERENCE_HINT, /OOO_single_/);
  for (const t of ['single', 'double', 'group3']) assert.equal(normaliseReference(`OOO_${t}_3aae53b5cd70b43f4e64b8bc`), `OOO_${t}_3aae53b5cd70b43f4e64b8bc`);
});

test('an issued pass renders its five rows in order, dated in Lagos time', () => {
  const rows = passLines({
    code: 'OOO-LOS-123456', ref: GOOD, name: 'Ada Obi', tier: 'Standard Ticket', issuedAt: '2026-12-03T23:30:00Z'
  });
  assert.deepEqual(rows.map((r) => r.label), ['Name', 'Pass code', 'Tier', 'Reference', 'Issued']);
  assert.equal(rows[0].value, 'Ada Obi');
  assert.equal(rows[1].value, 'OOO-LOS-123456');
  assert.equal(rows[2].value, 'Standard Ticket');
  // 23:30 UTC is already 4 December in Lagos (UTC+1).
  assert.equal(rows[4].value, '4 December 2026');
});

test('an issued pass comes back as { pass }', async () => {
  const pass = { code: 'OOO-LOS-123456', ref: GOOD, name: 'Ada', tier: 'Standard Ticket', issuedAt: '2026-12-03T10:00:00Z' };
  assert.deepEqual(await lookupPass(API, GOOD, reply(200, { status: 'issued', pass })), { pass });
});

test('unknown reference, failed payment and amount mismatch each get their plain message', async () => {
  assert.equal((await lookupPass(API, GOOD, reply(404, { error: 'unknown_reference' }))).error, VERIFY_MESSAGES.unknown_reference);
  assert.equal((await lookupPass(API, GOOD, reply(402, { error: 'payment_not_successful', status: 'failed' }))).error, VERIFY_MESSAGES.payment_not_successful);
  assert.equal((await lookupPass(API, GOOD, reply(409, { error: 'amount_mismatch' }))).error, VERIFY_MESSAGES.amount_mismatch);
});

test('a server error with no known code gets the fallback message', async () => {
  assert.equal((await lookupPass(API, GOOD, reply(502, { error: 'verify_failed' }))).error, VERIFY_FALLBACK);
  assert.equal((await lookupPass(API, GOOD, reply(500, 'not json'))).error, VERIFY_FALLBACK);
});

test('a network error gets the unreachable message', async () => {
  const down = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await lookupPass(API, GOOD, down)).error, VERIFY_UNREACHABLE);
});

test('no API base means the lookup says it is not set up, and calls nothing', async () => {
  let called = false;
  const spy = async () => { called = true; };
  assert.deepEqual(await lookupPass('', GOOD, spy), { error: LOOKUP_NOT_SET_UP });
  assert.equal(called, false);
});

test('the request goes to the existing verify route with the reference encoded', async () => {
  let url = '';
  await lookupPass(API, GOOD, async (u) => { url = u; return { ok: false, status: 404, json: async () => ({ error: 'unknown_reference' }) }; });
  assert.equal(url, `${API}/pay/verify?reference=${encodeURIComponent(GOOD)}`);
});
