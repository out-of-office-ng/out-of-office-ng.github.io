// Run: node --test src/lib/checkout.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCheckout, buildCheckoutPayload, startCheckout, CHECKOUT_ERRORS } from './checkout.js';
import { CHECKOUT_DOWN, CHECKOUT_UNREACHABLE } from './rsvpApi.js';

const valid = { tierId: 'double', name: '  Ada (Offline) ', email: ' ada@example.com ', utm: { utm_source: 'instagram' } };

test('valid fields: no errors', () => {
  assert.deepEqual(validateCheckout(valid), {});
  for (const tierId of ['single', 'double', 'group3']) assert.deepEqual(validateCheckout({ ...valid, tierId }), {});
});

test('missing name (empty or spaces): name error, the sheet\'s message', () => {
  assert.deepEqual(validateCheckout({ ...valid, name: '' }), { name: CHECKOUT_ERRORS.name });
  assert.deepEqual(validateCheckout({ ...valid, name: '   ' }), { name: 'Name required to issue your pass.' });
  assert.deepEqual(validateCheckout({ ...valid, name: undefined }), { name: CHECKOUT_ERRORS.name });
});

test('missing email: the sheet\'s message', () => {
  assert.deepEqual(validateCheckout({ ...valid, email: ' ' }), { email: 'Email required for your receipt.' });
});

test('bad email: format message (the server\'s rule: x@y.z, no spaces)', () => {
  for (const email of ['ada', 'ada@', 'ada@example', '@example.com', 'ada @example.com', 'ada@exa mple.com']) {
    assert.deepEqual(validateCheckout({ ...valid, email }), { email: CHECKOUT_ERRORS.emailFormat }, email);
  }
  assert.deepEqual(validateCheckout({ ...valid, email: 'a.b+c@mail.example.ng' }), {});
});

test('tier must be one of the three tickets (legacy and unknown ids are refused)', () => {
  for (const tierId of ['standard', 'couple', 'vip', '', undefined, '__proto__']) {
    assert.deepEqual(validateCheckout({ ...valid, tierId }), { tier: CHECKOUT_ERRORS.tier }, String(tierId));
  }
});

test('several errors come in page order: tier, name, email', () => {
  assert.deepEqual(Object.keys(validateCheckout({ tierId: 'x', name: '', email: 'bad' })), ['tier', 'name', 'email']);
  assert.deepEqual(Object.keys(validateCheckout({ tierId: 'single', name: '', email: '' })), ['name', 'email']);
});

test('payload: trimmed name and email, tier id, utm; never a price', () => {
  assert.deepEqual(buildCheckoutPayload(valid), {
    tierId: 'double', name: 'Ada (Offline)', email: 'ada@example.com', utm: { utm_source: 'instagram' }
  });
  assert.deepEqual(buildCheckoutPayload({ ...valid, utm: undefined }).utm, {});
  assert.deepEqual(Object.keys(buildCheckoutPayload(valid)).sort(), ['email', 'name', 'tierId', 'utm']);
});

test('startCheckout: invalid fields return errors and send nothing', async () => {
  const sent = [];
  const out = await startCheckout('https://worker.example', { ...valid, email: 'nope' }, { request: async (...a) => { sent.push(a); return { url: 'x' }; } });
  assert.deepEqual(out, { errors: { email: CHECKOUT_ERRORS.emailFormat } });
  assert.equal(sent.length, 0);
});

test('startCheckout: no API base means checkout is down, nothing sent', async () => {
  const sent = [];
  const out = await startCheckout('', valid, { request: async (...a) => { sent.push(a); return { url: 'x' }; } });
  assert.deepEqual(out, { error: CHECKOUT_DOWN });
  assert.equal(sent.length, 0);
});

test('startCheckout: valid fields send the built payload and pass the result through', async () => {
  const sent = [];
  const out = await startCheckout('https://worker.example', valid, { request: async (...a) => { sent.push(a); return { url: 'https://checkout.example/abc' }; } });
  assert.deepEqual(out, { url: 'https://checkout.example/abc' });
  assert.deepEqual(sent, [['https://worker.example', buildCheckoutPayload(valid)]]);
  const failed = await startCheckout('https://worker.example', valid, { request: async () => ({ error: CHECKOUT_UNREACHABLE }) });
  assert.deepEqual(failed, { error: CHECKOUT_UNREACHABLE });
});

test('startCheckout uses requestCheckout by default: one network retry, then CHECKOUT_UNREACHABLE', async () => {
  // Real requestCheckout with a throwing global fetch; its retry waits 800 ms.
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new TypeError('Failed to fetch'); };
  try {
    const out = await startCheckout('https://worker.example', valid);
    assert.deepEqual(out, { error: CHECKOUT_UNREACHABLE });
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});
