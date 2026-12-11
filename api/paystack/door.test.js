// Door check: what the staff see on the page for each mailer answer, and what
// the Worker lets through. The mailer is mocked (deps.mailerFetch); doorView is
// the same function the page runs, so its titles are the words on the phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.js';
import { doorView } from './door-view.js';

const ENV = { MAILER_URL: 'https://script.test/exec', MAILER_TOKEN: 'mailer-test-token' };
const T = 'OC-001';
const S = 'goodsig_abcdef12';
const TICKET = { ticket_no: T, name: 'Ada Obi', guests: 2, label: 'Duo' };

// reply: a body, a function (body, callNumber) -> body, 'throw' or 'html'.
function fakeMailer(reply) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, redirect: init.redirect });
    const out = typeof reply === 'function' ? reply(body, calls.length) : reply;
    if (out === 'throw') throw new Error('network down');
    if (out === 'html') return new Response('<html>Sorry, unable to open the file</html>', { status: 200 });
    return new Response(JSON.stringify(out), { status: 200 });
  };
  return { calls, fetchImpl };
}

// A small copy of the mailer's door rules: one ticket, PIN 4321, 10 wrong PINs lock it.
function doorMailer() {
  let used = '';
  let wrong = 0;
  return fakeMailer((body) => {
    if (body.token !== ENV.MAILER_TOKEN) return { ok: false, error: 'unauthorised' };
    if (body.t !== T || body.s !== S) return { ok: false, error: 'bad_ticket' };
    if (body.action === 'door_lookup') return { ok: true, ...TICKET, used: used || false };
    if (wrong >= 10) return { ok: false, error: 'locked', message: 'Too many wrong PINs. Try again in 10 minutes.' };
    if (body.pin !== '4321') {
      wrong += 1;
      return { ok: false, error: 'wrong_pin', message: 'Wrong PIN.' };
    }
    if (used) return { ok: false, error: 'already_used', used };
    used = '10 Dec 2026, 21:04';
    return { ok: true, guests: TICKET.guests };
  });
}

function post(path, body, mailer, env = ENV) {
  const request = new Request(`https://api.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  return handle(request, env, { mailerFetch: mailer?.fetchImpl });
}

function assertDoorHeaders(res) {
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
}

test('GET /door: one self-contained page, locked down by its headers', async () => {
  const res = await handle(new Request(`https://api.test/door?t=${T}&s=${S}`), ENV, {});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assertDoorHeaders(res);
  const html = await res.text();
  assert.match(html, /OUT OF OFFICE · DOOR CHECK/);
  assert.match(html, /<input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off"/);
  assert.doesNotMatch(html, /(src|href)\s*=/, 'no external assets');
  assert.doesNotMatch(html, /\son[a-z]+=|\sstyle=/, 'no inline handlers or style attributes (the CSP would block them)');
  assert.ok(!html.includes(S) && !html.includes(ENV.MAILER_TOKEN), 'the page holds no ticket data and no token');
  // The page runs the tested doorView, and only nonce-marked code may run.
  assert.ok(html.includes(doorView.toString()));
  // wrangler's bundle wraps inner functions in __name(...); the page must define it first.
  assert.match(html, /<script nonce="[a-f0-9]{32}">\nvar __name = function \(fn\) \{ return fn; \};\n/);
  const csp = res.headers.get('content-security-policy');
  const nonce = /script-src 'nonce-([a-f0-9]{32})'/.exec(csp)?.[1];
  assert.ok(nonce && html.includes(`<script nonce="${nonce}">`) && html.includes(`<style nonce="${nonce}">`));
  assert.match(csp, /connect-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|\*|https?:/);
  const again = await handle(new Request('https://api.test/door'), ENV, {});
  assert.notEqual(again.headers.get('content-security-policy'), csp, 'a new nonce for each response');
});

test('valid lookup: staff see TICKET, NAME, ADMITS and the PIN form', async () => {
  const mailer = doorMailer();
  const res = await post('/door/lookup', { t: T, s: S }, mailer);
  assert.equal(res.status, 200);
  assertDoorHeaders(res);
  const reply = await res.json();
  assert.deepEqual(reply, { ok: true, ...TICKET });
  assert.deepEqual(mailer.calls[0], { url: ENV.MAILER_URL, redirect: 'follow', body: { token: ENV.MAILER_TOKEN, action: 'door_lookup', t: T, s: S } });
  const view = doorView('lookup', reply);
  assert.deepEqual(view.rows, [['TICKET', T], ['NAME', 'Ada Obi'], ['ADMITS', '2 · Duo']]);
  assert.equal(view.canCheckIn, true);
});

test('forged signature: NOT A VALID TICKET, no PIN form', async () => {
  const res = await post('/door/lookup', { t: T, s: 'forged_sig_0000' }, doorMailer());
  const reply = await res.json();
  assert.deepEqual(reply, { ok: false, error: 'bad_ticket' });
  const view = doorView('lookup', reply);
  assert.equal(view.title, 'NOT A VALID TICKET');
  assert.equal(view.tone, 'bad');
  assert.equal(view.canCheckIn, false);
});

test('bad input: 400 bad_input with the door headers, and the mailer is never called', async () => {
  const mailer = doorMailer();
  const bad = [
    ['/door/lookup', { t: 'oc-001', s: S }],
    ['/door/lookup', { t: 'OC-0000000000001', s: S }],
    ['/door/lookup', { t: T, s: 'short' }],
    ['/door/lookup', { t: T, s: `${S}<script>` }],
    ['/door/lookup', { t: [T], s: S }],
    ['/door/lookup', { s: S }],
    ['/door/lookup', 'not json'],
    ['/door/lookup', 'null'],
    ['/door/lookup', `{"t":"${T}","s":"${S}","pad":"${'x'.repeat(600)}"}`],
    ['/door/checkin', { t: T, s: S }],
    ['/door/checkin', { t: T, s: S, pin: 4321 }],
    ['/door/checkin', { t: T, s: S, pin: '43a1' }],
    ['/door/checkin', { t: T, s: S, pin: '1234567890123' }]
  ];
  for (const [path, body] of bad) {
    const res = await post(path, body, mailer);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assertDoorHeaders(res);
    assert.deepEqual(await res.json(), { ok: false, error: 'bad_input' });
  }
  assert.equal(mailer.calls.length, 0);
  assert.equal(doorView('lookup', { ok: false, error: 'bad_input' }).title, 'NOT A VALID TICKET');
});

test('check-in: wrong PIN, then CHECKED IN · ADMIT n, then ALREADY USED with the time', async () => {
  const mailer = doorMailer();
  const wrong = await (await post('/door/checkin', { t: T, s: S, pin: '0000' }, mailer)).json();
  const wrongView = doorView('checkin', wrong);
  assert.equal(wrongView.title, 'WRONG PIN');
  assert.equal(wrongView.detail, 'Wrong PIN.');
  assert.equal(wrongView.canCheckIn, true);

  const first = await (await post('/door/checkin', { t: T, s: S, pin: '4321' }, mailer)).json();
  assert.deepEqual(first, { ok: true, guests: 2 });
  assert.deepEqual(mailer.calls.at(-1).body, { token: ENV.MAILER_TOKEN, action: 'door_checkin', t: T, s: S, pin: '4321' });
  const okView = doorView('checkin', first);
  assert.equal(okView.title, 'CHECKED IN · ADMIT 2');
  assert.equal(okView.tone, 'ok');
  assert.equal(okView.canCheckIn, false);

  const second = await (await post('/door/checkin', { t: T, s: S, pin: '4321' }, mailer)).json();
  const usedView = doorView('checkin', second);
  assert.equal(usedView.title, 'ALREADY USED · 10 Dec 2026, 21:04');
  assert.equal(usedView.tone, 'bad');

  // The next scan of the same QR says so before anyone types a PIN.
  const rescan = doorView('lookup', await (await post('/door/lookup', { t: T, s: S }, mailer)).json());
  assert.equal(rescan.title, 'ALREADY USED · 10 Dec 2026, 21:04');
  assert.equal(rescan.canCheckIn, false);
});

test('lockout: after 10 wrong PINs the page shows the lock message, even for the right PIN', async () => {
  const mailer = doorMailer();
  for (let i = 0; i < 10; i += 1) await post('/door/checkin', { t: T, s: S, pin: '0000' }, mailer);
  const view = doorView('checkin', await (await post('/door/checkin', { t: T, s: S, pin: '4321' }, mailer)).json());
  assert.equal(view.title, 'LOCKED');
  assert.equal(view.detail, 'Too many wrong PINs. Try again in 10 minutes.');
  assert.notEqual(view.tone, 'ok');
});

test('mailer says ok:false: its message is shown, for known and unknown errors', async () => {
  const busy = doorView('checkin', await (await post('/door/checkin', { t: T, s: S, pin: '4321' }, fakeMailer({ ok: false, error: 'busy', message: 'Another check-in is running.' }))).json());
  assert.deepEqual([busy.title, busy.detail], ['BUSY', 'Another check-in is running.']);
  const noPin = doorView('checkin', await (await post('/door/checkin', { t: T, s: S, pin: '4321' }, fakeMailer({ ok: false, error: 'no_pin' }))).json());
  assert.equal(noPin.title, 'DOOR PIN NOT SET');
  // The same errors on a lookup never show the PIN form: no ticket was found yet.
  for (const error of ['wrong_pin', 'locked', 'busy', 'no_pin']) {
    assert.equal(doorView('lookup', { ok: false, error }).canCheckIn, false, error);
    assert.equal(doorView('checkin', { ok: false, error }).canCheckIn, true, error);
  }
  for (const kind of ['lookup', 'checkin']) {
    const res = await post(`/door/${kind}`, { t: T, s: S, pin: '4321' }, fakeMailer({ ok: false, error: 'sheet_missing', message: 'Ticket sheet not found.' }));
    const view = doorView(kind, await res.json());
    assert.deepEqual([view.title, view.detail], ['DOOR CHECK UNAVAILABLE', 'Ticket sheet not found.']);
  }
});

test('mailer down or unreadable: a friendly error, never a verdict on the ticket', async () => {
  const noOkField = { ticket_no: T, name: 'Ada Obi' };
  for (const failure of ['throw', 'html', noOkField, { ok: false }, { ok: false, error: 'unauthorised' }]) {
    for (const kind of ['lookup', 'checkin']) {
      const res = await post(`/door/${kind}`, { t: T, s: S, pin: '4321' }, fakeMailer(failure));
      assertDoorHeaders(res);
      const reply = await res.json();
      assert.equal(reply.ok, false);
      const view = doorView(kind, reply);
      assert.equal(view.title, 'DOOR CHECK UNAVAILABLE', `${kind} ${JSON.stringify(failure)}`);
      assert.notEqual(view.tone, 'ok');
      // After a failed check-in the staff are told to scan again, not to guess.
      if (kind === 'checkin' && failure !== noOkField && failure.error !== 'unauthorised') assert.match(view.detail, /Scan the ticket again/);
    }
  }
  const down = await post('/door/lookup', { t: T, s: S }, fakeMailer('throw'));
  assert.equal(down.status, 502);
  assert.deepEqual(await down.json(), { ok: false, error: 'door_unavailable', message: 'Door check is unavailable. Try again.' });
});

test('narrow relay: nothing the caller adds reaches the mailer, nothing extra comes back', async () => {
  const mailer = fakeMailer({ ok: true, ...TICKET, used: false, token: ENV.MAILER_TOKEN, email: 'ada@example.com', pin: '4321', row: 7, name: { html: '<b>x</b>' }, guests: '2' });
  const res = await post('/door/lookup', { t: T, s: S, action: 'send_ticket', token: 'x', pin: '1', to: 'evil@example.com' }, mailer);
  assert.deepEqual(mailer.calls[0].body, { token: ENV.MAILER_TOKEN, action: 'door_lookup', t: T, s: S });
  const raw = await res.text();
  assert.deepEqual(JSON.parse(raw), { ok: true, ticket_no: T, label: 'Duo', guests: 2 });
  assert.ok(!raw.includes(ENV.MAILER_TOKEN) && !raw.includes('ada@example.com'));
});

test('other door requests: 404, 405 and 503 all carry the door headers; /pay is untouched', async () => {
  const mailer = doorMailer();
  const cases = [
    [await post('/door/other', { t: T, s: S }, mailer), 404, 'not_found'],
    [await handle(new Request('https://api.test/door/lookup'), ENV, { mailerFetch: mailer.fetchImpl }), 405, 'method_not_allowed'],
    [await post('/door', { t: T, s: S }, mailer), 405, 'method_not_allowed'],
    [await post('/door/lookup', { t: T, s: S }, mailer, { MAILER_URL: ENV.MAILER_URL }), 503, 'not_configured']
  ];
  for (const [res, status, error] of cases) {
    assert.equal(res.status, status);
    assertDoorHeaders(res);
    assert.deepEqual(await res.json(), { ok: false, error });
  }
  assert.equal(mailer.calls.length, 0);
  // The door needs no Paystack key or order store; /pay still refuses without them, as before.
  const pay = await post('/pay/init', { tier: 'single' }, mailer);
  assert.equal(pay.status, 503);
  assert.deepEqual(await pay.json(), { error: 'not_configured' });
  const elsewhere = await post('/doorway', {}, mailer);
  assert.deepEqual(await elsewhere.json(), { error: 'not_configured' });
});

// A fake of the Workers rate-limit binding: `allowed` tries per key, then success:false.
function fakeLimiter(allowed) {
  const counts = new Map();
  const keys = [];
  return {
    keys,
    async limit({ key }) {
      keys.push(key);
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return { success: n <= allowed };
    }
  };
}

function checkinFrom(ip, pin, mailer, env) {
  const request = new Request('https://api.test/door/checkin', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify({ t: T, s: S, pin })
  });
  return handle(request, env, { mailerFetch: mailer.fetchImpl });
}

test('per-IP limit: over the limit gets 429 SLOW DOWN and never reaches the mailer; other IPs carry on', async () => {
  const mailer = doorMailer();
  const limiter = fakeLimiter(2);
  const env = { ...ENV, DOOR_CHECKIN_LIMIT: limiter };
  for (let i = 0; i < 2; i += 1) {
    assert.equal((await checkinFrom('203.0.113.7', '1111', mailer, env)).status, 200);
  }
  const blocked = await checkinFrom('203.0.113.7', '4321', mailer, env);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '60');
  assertDoorHeaders(blocked);
  const body = await blocked.json();
  assert.equal(body.error, 'rate_limited');
  assert.equal(doorView('checkin', body).title, 'SLOW DOWN');
  assert.equal(doorView('checkin', body).canCheckIn, true);
  assert.equal(mailer.calls.length, 2);
  const other = await checkinFrom('198.51.100.9', '4321', mailer, env);
  assert.equal(other.status, 200);
  assert.equal((await other.json()).ok, true);
  assert.deepEqual([...new Set(limiter.keys)], ['door-checkin:203.0.113.7', 'door-checkin:198.51.100.9']);
});

test('per-IP limit: lookups are not limited, and bad input is refused before the limiter counts it', async () => {
  const mailer = doorMailer();
  const limiter = fakeLimiter(0);
  const env = { ...ENV, DOOR_CHECKIN_LIMIT: limiter };
  const lookup = await post('/door/lookup', { t: T, s: S }, mailer, env);
  assert.equal(lookup.status, 200);
  const bad = await post('/door/checkin', { t: T, s: S, pin: 'abc' }, mailer, env);
  assert.equal(bad.status, 400);
  assert.equal(limiter.keys.length, 0);
});

test('per-IP limit fails open: no binding, or a limiter that throws, never stops check-in', async () => {
  for (const DOOR_CHECKIN_LIMIT of [undefined, { limit: async () => { throw new Error('limiter down'); } }]) {
    const mailer = doorMailer();
    const res = await checkinFrom('203.0.113.7', '4321', mailer, { ...ENV, DOOR_CHECKIN_LIMIT });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, true);
  }
});
