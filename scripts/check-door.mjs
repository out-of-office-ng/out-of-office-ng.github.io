// Browser check for the Worker's door page (GET /door). Runs the Worker in Node on
// port 5199 with a memory store, then drives the page in Chromium. CHROMIUM_PATH optional.
// Run: CHROMIUM_PATH=/path/to/chromium node scripts/check-door.mjs
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { handle } from '../api/paystack/handler.js';
import { createMemoryStore } from '../api/paystack/store.js';
import { orderKey } from '../api/paystack/orders.js';

const store = createMemoryStore();
const add = (ref, tierId, tierName, code, name) => store.put(orderKey(ref), { reference: ref, tierId, tierName, name, email: 'x@example.com', status: 'issued', pass: { code } });
await add('a', 'group3', 'Group of 3', 'OOO-LOS-333333', 'Ada Obi');
await store.put(orderKey('c'), { reference: 'c', tierId: 'double', tierName: 'Double', name: 'Chidi Eze', email: 'x@example.com', status: 'issued', pass: { code: 'OOO-LOS-222222' }, ticket_no: 'OC-002' });
await add('b', 'single', 'Single', 'OOO-LOS-111111', '<img src=x onerror="window.__xss=1">');
const env = { PAYSTACK_SECRET_KEY: 'x', ADMIN_TOKEN: 'door-test-token' };
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await handle(new Request('http://127.0.0.1:5199' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env, { paystack: {}, store });
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(5199);

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
try {
  for (const width of [390, 1280]) {
    const p = await b.newPage({ viewport: { width, height: 800 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errs.push(m.text()));
    p.on('dialog', d => d.accept());
    await p.goto('http://127.0.0.1:5199/door');
    await p.getByLabel('Admin token').fill('wrong');
    await p.getByRole('button', { name: 'Open' }).click();
    await p.getByLabel('Admin token').waitFor();
    assert.equal(await p.locator('#list li').count(), 0, 'wrong token shows nothing');
    await p.getByLabel('Admin token').fill('door-test-token');
    await p.getByRole('button', { name: 'Open' }).click();
    await p.locator('#list li').first().waitFor();
    assert.equal(await p.locator('#list li').count(), 3);
    assert.match(await p.locator('#totals').innerText(), /0 of 6 people in · 3 passes/);
    assert.equal(await p.evaluate(() => window.__xss), undefined, 'a name is never run as HTML');
    assert.equal(await p.locator('#list img').count(), 0);
    await p.locator('li', { hasText: 'Ada Obi' }).getByRole('button', { name: 'Let in 3' }).click();
    await p.locator('#msg', { hasText: 'Let in 3: Ada Obi' }).waitFor();
    assert.match(await p.locator('#totals').innerText(), /3 of 6 people in/);
    assert.equal(await p.locator('li', { hasText: 'Ada Obi' }).getByRole('button').isDisabled(), true);
    await p.getByLabel('Ticket number or pass code').fill('ooo-los-333333');
    await p.getByRole('button', { name: 'Let in', exact: true }).click();
    await p.locator('#msg', { hasText: 'Already let in' }).waitFor();
    await p.getByLabel('Ticket number or pass code').fill('oc-002');
    await p.getByRole('button', { name: 'Let in', exact: true }).click();
    await p.locator('#msg', { hasText: 'Let in 2: Chidi Eze' }).waitFor();
    assert.match(await p.locator('li', { hasText: 'Chidi Eze' }).innerText(), /OC-002/);
    await p.getByLabel('Search name, ticket number or code').fill('111111');
    assert.equal(await p.locator('#list li').count(), 1);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
    assert.deepEqual(errs, []);
    console.log('ok door page', width);
    // reset for the next width
    for (const k of ['a', 'c']) { const o = await store.get(orderKey(k)); delete o.admitted; await store.put(orderKey(k), o); }
    await p.close();
  }
} finally { await b.close(); server.close(); }
