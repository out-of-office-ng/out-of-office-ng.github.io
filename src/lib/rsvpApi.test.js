// Run: node --test src/lib/rsvpApi.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestCheckout, CHECKOUT_DOWN, CHECKOUT_UNREACHABLE } from './rsvpApi.js';

const payload = { tierId: 'single', name: 'Ada', email: 'ada@example.com', utm: {} };
const API = 'https://worker.example';

// A fetch stub that plays back a list of outcomes: an Error is thrown, a Response is returned.
function scripted(outcomes) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const next = outcomes[calls.length - 1];
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, calls };
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function harness(outcomes) {
  const { fetch, calls } = scripted(outcomes);
  const waits = [];
  const events = [];
  return {
    deps: {
      fetch,
      wait: async (ms) => { waits.push(ms); },
      track: (name) => { events.push(name); }
    },
    calls,
    waits,
    events
  };
}

test('a network error is retried once, after about 800 ms, and a second success returns the URL', async () => {
  const h = harness([new TypeError('fetch failed'), json(200, { authorization_url: 'https://paystack.example/x' })]);
  const out = await requestCheckout(API, payload, h.deps);
  assert.deepEqual(out, { url: 'https://paystack.example/x' });
  assert.equal(h.calls.length, 2);
  assert.deepEqual(h.waits, [800]);
  assert.deepEqual(h.events, []);
});

test('two network errors: one retry only, then the network message and the network event', async () => {
  const h = harness([new TypeError('fetch failed'), new TypeError('fetch failed')]);
  const out = await requestCheckout(API, payload, h.deps);
  assert.equal(h.calls.length, 2, 'exactly one retry');
  assert.deepEqual(h.waits, [800]);
  assert.deepEqual(out, { error: CHECKOUT_UNREACHABLE });
  assert.deepEqual(h.events, ['checkout-error-network']);
});

test('an HTTP 502 is not retried and shows the server message with the 502 event', async () => {
  const h = harness([json(502, { error: 'upstream' })]);
  const out = await requestCheckout(API, payload, h.deps);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.waits, []);
  assert.deepEqual(out, { error: CHECKOUT_DOWN });
  assert.deepEqual(h.events, ['checkout-error-502']);
});

test('an HTTP 500 is not retried either', async () => {
  const h = harness([json(500, {})]);
  await requestCheckout(API, payload, h.deps);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.events, ['checkout-error-500']);
});

test('409 keeps its own message and reports checkout-error-409', async () => {
  const h = harness([json(409, { error: 'not_on_sale' })]);
  const out = await requestCheckout(API, payload, h.deps);
  assert.deepEqual(out, { error: 'Tickets are not on sale yet.' });
  assert.deepEqual(h.events, ['checkout-error-409']);
});

test('a 200 with no authorization_url is a failure with the server message', async () => {
  const h = harness([json(200, {})]);
  const out = await requestCheckout(API, payload, h.deps);
  assert.deepEqual(out, { error: CHECKOUT_DOWN });
  assert.deepEqual(h.events, ['checkout-error-200']);
});

test('the event carries only the kind: no payload, name, email or reference', async () => {
  const seen = [];
  const h = harness([json(503, { error: 'not_configured' })]);
  h.deps.track = (...args) => seen.push(args);
  await requestCheckout(API, payload, h.deps);
  assert.deepEqual(seen, [['checkout-error-503']]);
  assert.ok(!JSON.stringify(seen).includes('ada@example.com'));
});

test('the message copy stays in the Out of Office voice and says no pass or payment', () => {
  assert.match(CHECKOUT_UNREACHABLE, /^We couldn't reach checkout from your connection\./);
  assert.match(CHECKOUT_UNREACHABLE, /No pass was issued or payment taken\./);
  assert.match(CHECKOUT_UNREACHABLE, /Wi-Fi\.$/);
});
