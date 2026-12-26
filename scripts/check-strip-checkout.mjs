// Browser check for the film strip's checkout form (NextEdition: "Pay with Paystack").
//   node scripts/check-strip-checkout.mjs
// It builds the site into a temporary folder with VITE_PAY_API_BASE set to a fake host
// (https://pay.mock.invalid), serves that build with vite preview on a free port, and stops
// the server (its whole process group) at the end. Every request to the fake host, to the
// live payment Worker (workers.dev) and to Paystack is answered by a mock in the browser:
// nothing reaches a real payment service. GoatCounter is answered with an empty 200.
// At 390x844 and 1440x900, for a ticket link with a tier and a plain one:
//   the strip's form is visible, the link's ticket is chosen, no sheet opens;
//   a bad email shows its message on the email field, focus moves there, no request is made;
//   a valid form sends the sheet's payload to /pay/init and the page goes to the returned URL.
// When SALES_MODE is not 'open' it checks the opposite instead: no form, no price, no sheet with
// a checkout, and no request to a payment service from any way in.
// Prints PASS/FAIL per check and exits 1 if any check fails.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SALES_MODE } from '../src/lib/sales.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const MOCK_API = 'https://pay.mock.invalid';
const outDir = mkdtempSync(join(tmpdir(), 'ooo-strip-checkout-'));

const build = spawnSync(process.execPath, [viteBin, 'build', '--logLevel', 'error', '--outDir', outDir, '--emptyOutDir'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, VITE_PAY_API_BASE: MOCK_API }
});
if (build.status !== 0) { console.log('FAIL build'); process.exit(1); }

const freePort = () => new Promise((resolve, reject) => {
  const srv = createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const PAYSTACK_MOCK = `${base}/paystack-mock`;
const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--outDir', outDir], { cwd: root, detached: true, stdio: 'ignore' });
let stopped = false;
function stop() {
  if (stopped) return;
  stopped = true;
  try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ }
  rmSync(outDir, { recursive: true, force: true });
}
process.on('exit', stop);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop(); process.exit(1); });

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/`)).ok) return; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`preview server did not start on ${base}`);
}

const results = [];
const report = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };

// One context per run, with every payment host mocked. `init` controls the /pay/init answers:
// a list of 'fail' (network error) or 'ok' entries, used in order; the last one repeats.
async function open(browser, viewport, init = ['ok'], delayMs = 0, payUrl = PAYSTACK_MOCK) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const calls = { init: [], live: [] };
  await context.route(/gc\.zgo\.at|goatcounter/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // Safety net: the live Worker and Paystack are never reached.
  await context.route(/paystack\.(co|com)|workers\.dev/, (route) => {
    calls.live.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>blocked in test</p>' });
  });
  await context.route(`${MOCK_API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    let body = null;
    try { body = req.postDataJSON(); } catch { body = req.postData(); }
    calls.init.push({ url: req.url(), method: req.method(), body });
    const outcome = init[Math.min(calls.init.length - 1, init.length - 1)];
    if (outcome === 'fail') return route.abort('failed');
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json',
      body: JSON.stringify({ reference: 'OOO_test_1', authorization_url: payUrl, access_code: 'x' }) });
  });
  await context.route(PAYSTACK_MOCK, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Paystack mock</title><p>mock</p>' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return { context, page, calls, errors };
}

const strip = (page) => page.locator('#next-edition');
const checkedTier = (page) => page.locator('input[name="strip-tier"]:checked').evaluate((el) => el.value).catch(() => null);
const activeId = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

async function landed(page, path) {
  await page.goto(`${base}${path}`);
  await page.waitForFunction(() => {
    const t = document.getElementById('next-edition')?.getBoundingClientRect().top;
    return t !== undefined && t > -2 && t < 200;
  }, null, { timeout: 30000 });
  await page.locator('#strip-email').waitFor({ state: 'visible' });
  await page.waitForTimeout(600);
}

let browser;
try {
  await waitForServer();
  const fallback = '/opt/pw-browsers/chromium';
  const executablePath = process.env.CHROMIUM_PATH
    || (!existsSync(chromium.executablePath()) && existsSync(fallback) ? fallback : undefined);
  browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] });

  if (SALES_MODE !== 'open') {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      for (const path of ['/', '/#pass?tier=double']) {
        const { context, page, calls, errors } = await open(browser, viewport);
        await page.goto(`${base}${path}`);
        await page.locator('.site-header .pass-button').click();
        const sheet = page.getByRole('dialog');
        await sheet.waitFor();
        const text = await sheet.innerText();
        const inSheet = await sheet.locator('input, form').count();
        await page.getByRole('button', { name: 'Got it' }).click();
        await sheet.waitFor({ state: 'detached' });
        // Scroll through the page so every lazy section loads.
        for (let y = 0; y < 14; y++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(120); }
        await strip(page).scrollIntoViewIfNeeded();
        const body = await page.locator('body').innerText();
        const inputs = await strip(page).locator('input, form').count();
        report(`${viewport.width}px ${path}: nothing to buy anywhere`,
          inSheet === 0 && inputs === 0 && /closed/i.test(text) && !/₦|on sale|Pay with Paystack|Claim /i.test(body),
          (body.match(/.*(?:₦|on sale|Pay with Paystack|Claim ).*/i) ?? [''])[0]);
        report(`${viewport.width}px ${path}: no payment request, no page error`, calls.init.length === 0 && calls.live.length === 0 && errors.length === 0, errors[0] ?? '');
        await context.close();
      }
    }
  }
  for (const viewport of SALES_MODE === 'open' ? [{ width: 390, height: 844 }, { width: 1440, height: 900 }] : []) {
    const w = `${viewport.width}px`;
    for (const { path, tier } of [{ path: '/#pass?tier=double', tier: 'double' }, { path: '/#/pass', tier: 'single' }]) {
      const { context, page, calls, errors } = await open(browser, viewport, ['ok'], 400);
      await landed(page, path);
      report(`${w} ${path}: strip form visible (tickets, name, email, Pay with Paystack)`,
        await strip(page).getByRole('radio').count() === 3
          && await strip(page).getByLabel('Name / Alias').isVisible()
          && await strip(page).getByLabel('Email (for your Paystack receipt)').isVisible()
          && await strip(page).getByRole('button', { name: /Pay with Paystack/ }).isVisible()
          && await strip(page).getByRole('link', { name: 'privacy notice' }).getAttribute('href') === '#/privacy');
      const got = await checkedTier(page);
      report(`${w} ${path}: ${tier} preselected`, got === tier, `checked ${got}`);
      const dialogs = await page.getByRole('dialog').count();
      report(`${w} ${path}: no sheet opens`, dialogs === 0, `${dialogs} dialog(s)`);

      // Missing name and a bad email: both messages, focus on the first (name), no request.
      await page.locator('#strip-email').fill('ada@example');
      await strip(page).getByRole('button', { name: /Pay with Paystack/ }).click();
      await page.waitForTimeout(300);
      report(`${w} ${path}: empty name -> message on name, focus on name, no request`,
        await page.locator('#strip-name-error').innerText() === 'Name required to issue your pass.'
          && await page.locator('#strip-name').getAttribute('aria-describedby') === 'strip-name-error'
          && await page.locator('#strip-name').getAttribute('aria-invalid') === 'true'
          && await activeId(page) === 'strip-name'
          && calls.init.length === 0, `focus ${await activeId(page)}, requests ${calls.init.length}`);

      await page.locator('#strip-name').fill('Ada Test');
      await page.locator('#strip-email').fill('ada@example');
      await strip(page).getByRole('button', { name: /Pay with Paystack/ }).click();
      await page.waitForTimeout(300);
      const emailError = await page.locator('#strip-email-error').innerText().catch(() => '');
      report(`${w} ${path}: invalid email -> message, focus on email, NO request`,
        emailError === 'Enter a full email address, like you@example.com.'
          && await page.locator('#strip-email').getAttribute('aria-describedby') === 'strip-email-error'
          && await page.locator('#strip-email').getAttribute('aria-invalid') === 'true'
          && await activeId(page) === 'strip-email'
          && calls.init.length === 0,
        `error "${emailError}", focus ${await activeId(page)}, requests ${calls.init.length}`);

      // Valid: the request carries the sheet's payload, the button shows it is pending, the page goes to the URL.
      await page.locator('#strip-email').fill('ada@example.com');
      const pay = strip(page).getByRole('button', { name: /Pay with Paystack|Opening Paystack/ });
      const navigated = page.waitForURL(PAYSTACK_MOCK, { timeout: 15000 }).then(() => true, () => false);
      await pay.click();
      await page.waitForTimeout(150);
      const pendingText = await pay.innerText().catch(() => '');
      const pendingDisabled = await pay.isDisabled().catch(() => false);
      report(`${w} ${path}: button disabled with "Opening Paystack…" while pending`,
        /Opening Paystack…/.test(pendingText) && pendingDisabled, `"${pendingText}", disabled ${pendingDisabled}`);
      const went = await navigated;
      const sent = calls.init[0];
      const want = { tierId: tier, name: 'Ada Test', email: 'ada@example.com', utm: {} };
      report(`${w} ${path}: one POST to /pay/init with ${JSON.stringify(want)}`,
        calls.init.length === 1 && sent.method === 'POST' && sent.url === `${MOCK_API}/pay/init`
          && JSON.stringify(sent.body) === JSON.stringify(want), JSON.stringify(calls.init));
      report(`${w} ${path}: page goes to the returned authorization_url`, went && page.url() === PAYSTACK_MOCK, page.url());
      report(`${w} ${path}: nothing reached the live Worker or Paystack, no page errors`,
        calls.live.length === 0 && errors.length === 0, [...calls.live, ...errors].join('; '));
      await context.close();
    }

    // A link with an unknown ticket: Single is chosen, no sheet.
    {
      const { context, page } = await open(browser, viewport);
      await landed(page, '/#pass?tier=vip');
      const got = await checkedTier(page);
      const dialogs = await page.getByRole('dialog').count();
      report(`${w} /#pass?tier=vip: unknown ticket -> Single chosen, no sheet`, got === 'single' && dialogs === 0, `checked ${got}, ${dialogs} dialog(s)`);
      await context.close();
    }

    // The charge follows the visible choice: a Double link, the buyer switches to Group of 3.
    // A double click sends exactly one order; back from Paystack the form is usable again.
    {
      const { context, page, calls, errors } = await open(browser, viewport, ['ok'], 1200);
      await landed(page, '/#pass?tier=double');
      await strip(page).getByRole('radio', { name: /Group of 3/ }).check({ force: true });
      await page.locator('#strip-name').fill('Ada Test');
      await page.locator('#strip-email').fill('ada@example.com');
      const pay = strip(page).getByRole('button', { name: /Pay with Paystack|Opening Paystack/ });
      const navigated = page.waitForURL(PAYSTACK_MOCK, { timeout: 15000 }).then(() => true, () => false);
      await pay.dblclick();
      await page.keyboard.press('Enter').catch(() => {});
      const went = await navigated;
      const tiers = calls.init.map((c) => c.body?.tierId);
      report(`${w} switch Double -> Group of 3, double click: exactly one order, for group3`,
        went && calls.init.length === 1 && tiers[0] === 'group3', `requests ${calls.init.length} (${tiers.join(', ')}), navigated ${went}`);
      report(`${w} switch/double-click run: nothing reached the live Worker or Paystack, no page errors`,
        calls.live.length === 0 && errors.length === 0, [...calls.live, ...errors].join('; '));
      await context.close();
    }

    // After the order is made the button stays busy until the page has gone (no second order),
    // and a return through the back-forward cache (pageshow, persisted) makes it usable again.
    // The mock Paystack URL answers 204, which cancels the navigation, so the strip stays on
    // screen to be read; the cache return is simulated (headless Chromium reloads instead).
    {
      const stay = `${base}/paystack-204`;
      const { context, page, calls } = await open(browser, viewport, ['ok'], 0, stay);
      await context.route(stay, (route) => route.fulfill({ status: 204 }));
      await landed(page, '/#pass?tier=single');
      await page.locator('#strip-name').fill('Ada Test');
      await page.locator('#strip-email').fill('ada@example.com');
      const pay = strip(page).getByRole('button', { name: /Pay with Paystack|Opening Paystack/ });
      await pay.click({ noWaitAfter: true, timeout: 5000 });
      await page.waitForTimeout(1500);
      const busyText = await pay.innerText({ timeout: 3000 }).catch(() => '');
      const busy = await pay.isDisabled({ timeout: 3000 }).catch(() => false);
      report(`${w} after the order: button stays busy until the page leaves (no second order)`,
        busy && /Opening Paystack/.test(busyText) && calls.init.length === 1, `"${busyText}", disabled ${busy}, requests ${calls.init.length}`);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await page.waitForTimeout(200);
      const backText = await pay.innerText({ timeout: 3000 }).catch(() => '');
      const backDisabled = await pay.isDisabled({ timeout: 3000 }).catch(() => true);
      const kept = await page.locator('#strip-email').inputValue({ timeout: 3000 }).catch(() => '');
      report(`${w} back from Paystack (cache restore): Pay button usable, details kept`,
        !backDisabled && /Pay with Paystack/.test(backText) && kept === 'ada@example.com', `"${backText}", disabled ${backDisabled}, email "${kept}"`);
      // Navigation stopped (here: cancelled by the 204) and no cache return: usable again after 10 s.
      await pay.click({ noWaitAfter: true, timeout: 5000 });
      await page.waitForTimeout(1500);
      const stuck = await pay.isDisabled({ timeout: 3000 }).catch(() => false);
      await page.waitForTimeout(9500);
      const later = await pay.isDisabled({ timeout: 3000 }).catch(() => true);
      report(`${w} navigation stopped: busy, then usable again after 10 s`, stuck && !later && calls.init.length === 2, `busy ${stuck}, after 11 s disabled ${later}, requests ${calls.init.length}`);
      await context.close().catch(() => {});
    }

    // Countdown to the doors, in Lagos time whatever the visitor's timezone: before, during, after.
    if (viewport.width === 390) {
      for (const [when, tz, want] of [
        ['2026-12-17T20:15:30+01:00', 'Africa/Lagos', 'Doors open in 2 days, 18 hours, 44 minutes'],
        ['2026-12-20T14:59:00+01:00', 'America/New_York', 'Doors open in 0 minutes'],
        ['2026-12-20T18:00:00+01:00', 'Africa/Lagos', 'live'],
        ['2026-12-20T21:30:00+01:00', 'Africa/Lagos', 'gone']]) {
        const context = await browser.newContext({ viewport, reducedMotion: 'reduce', timezoneId: tz });
        await context.route(/gc\.zgo\.at|goatcounter|paystack\.(co|com)|workers\.dev/, (route) => route.abort());
        const page = await context.newPage();
        await page.clock.install({ time: new Date(when) });
        await page.goto(`${base}/#next-edition`);
        await page.locator('#strip-email').waitFor({ state: 'visible', timeout: 30000 });
        await page.clock.runFor(1500);
        const got = await page.evaluate(() => { const e = document.querySelector('#next-edition .countdown'); return e ? (e.getAttribute('aria-label') || e.innerText.trim()) : 'gone'; });
        const ok = want === 'live' ? /Happening now, until 9PM/.test(got) : got === want;
        report(`countdown ${when} (${tz}): ${want}`, ok, got);
        await context.close();
      }
    }

    // Keyboard end to end: arrows move the choice, Tab reaches name, email, button; Enter submits.
    // The first /pay/init fails at the network level: the sheet's one retry (rsvpApi.js) sends it again.
    {
      const { context, page, calls, errors } = await open(browser, viewport, ['fail', 'ok']);
      await landed(page, '/#pass?tier=single');
      await page.locator('input[name="strip-tier"]:checked').focus();
      await page.keyboard.press('ArrowDown');
      const afterDown = await checkedTier(page);
      await page.keyboard.press('ArrowDown');
      const afterDown2 = await checkedTier(page);
      await page.keyboard.press('ArrowUp');
      const afterUp = await checkedTier(page);
      report(`${w} keyboard: arrow keys move the ticket choice`, afterDown === 'double' && afterDown2 === 'group3' && afterUp === 'double',
        `${afterDown}, ${afterDown2}, ${afterUp}`);
      const ring = await page.locator('label.ticket.selected').evaluate((el) => getComputedStyle(el).outlineStyle !== 'none');
      report(`${w} keyboard: the focused ticket shows a focus ring`, ring);
      await page.keyboard.press('Tab');
      const onName = await activeId(page);
      await page.keyboard.type('Kemi');
      await page.keyboard.press('Tab');
      const onEmail = await activeId(page);
      await page.keyboard.type('kemi@example.com');
      const navigated = page.waitForURL(PAYSTACK_MOCK, { timeout: 15000 }).then(() => true, () => false);
      await page.keyboard.press('Enter');
      const went = await navigated;
      report(`${w} keyboard: Tab to name and email, Enter submits`, onName === 'strip-name' && onEmail === 'strip-email' && went, `${onName}, ${onEmail}, navigated ${went}`);
      report(`${w} network error: retried once, then went to Paystack`,
        calls.init.length === 2 && calls.init.every((c) => JSON.stringify(c.body) === JSON.stringify({ tierId: 'double', name: 'Kemi', email: 'kemi@example.com', utm: {} })),
        `${calls.init.length} request(s)`);
      report(`${w} keyboard run: nothing reached the live Worker or Paystack, no page errors`, calls.live.length === 0 && errors.length === 0, [...calls.live, ...errors].join('; '));
      await context.close();
    }

    // Both network attempts fail: the sheet's CHECKOUT_UNREACHABLE message, button back to "Pay with Paystack".
    {
      const { context, page, calls } = await open(browser, viewport, ['fail']);
      await landed(page, '/#/pass');
      await page.locator('#strip-name').fill('Ada');
      await page.locator('#strip-email').fill('ada@example.com');
      await strip(page).getByRole('button', { name: /Pay with Paystack/ }).click();
      const alert = strip(page).getByRole('alert');
      await alert.waitFor({ timeout: 10000 }).catch(() => {});
      const text = await alert.innerText().catch(() => '');
      report(`${w} unreachable: the sheet's message, 2 attempts, button enabled again`,
        text.startsWith("We couldn't reach checkout from your connection.") && calls.init.length === 2
          && await strip(page).getByRole('button', { name: /Pay with Paystack/ }).isEnabled(), `"${text}", ${calls.init.length} request(s)`);
      await context.close();
    }

    // Targets, and the #56 dark theme: ticket cards follow the theme, the button text goes dark.
    {
      const { context, page } = await open(browser, viewport);
      await landed(page, '/#/pass');
      const small = await page.evaluate(() => [...document.querySelectorAll('#next-edition :is(label.ticket, input:not([type=radio]), button)')]
        .map((el) => [el.id || el.className, el.getBoundingClientRect().height]).filter(([, h]) => h < 44));
      report(`${w} targets: tickets, fields and button are at least 44px tall`, small.length === 0, JSON.stringify(small));
      // Colours ease in over 0.4s (app.css): wait for the theme change to settle before reading.
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.waitForTimeout(1000);
      const colours = await page.evaluate(() => {
        const cta = getComputedStyle(document.querySelector('#next-edition .cta')).color;
        const card = getComputedStyle(document.querySelector('#next-edition .ticket')).backgroundColor;
        const input = getComputedStyle(document.querySelector('#strip-email')).backgroundColor;
        return { cta, card, input };
      });
      report(`${w} dark theme: button text #1c2921, cards and fields on the dark card surface`,
        colours.cta === 'rgb(28, 41, 33)' && colours.card === 'rgb(43, 50, 45)' && colours.input === 'rgb(43, 50, 45)', JSON.stringify(colours));
      await context.close();
    }
  }

  // The sheet (header "OOO pass") uses the same checkout code: same messages, same payload.
  if (SALES_MODE === 'open') {
    const { context, page, calls, errors } = await open(browser, { width: 390, height: 844 });
    await landed(page, '/#pass?tier=group3');
    await page.getByRole('button', { name: /OOO pass/ }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Claim Event Pass' });
    await sheet.waitFor();
    await sheet.getByRole('button', { name: /Continue to Attendee Details/ }).click();
    await sheet.getByRole('button', { name: /Continue to Paystack/ }).click();
    const empty = await sheet.locator('.field-error').allInnerTexts();
    await page.locator('#attendee-name').fill('Ada Sheet');
    await page.locator('#attendee-email').fill('ada@example');
    await sheet.getByRole('button', { name: /Continue to Paystack/ }).click();
    await page.waitForTimeout(300);
    const bad = await sheet.locator('.field-error').allInnerTexts();
    report('sheet: same messages (empty name and email, then a bad email), no request',
      JSON.stringify(empty) === JSON.stringify(['Name required to issue your pass.', 'Email required for your receipt.'])
        && JSON.stringify(bad) === JSON.stringify(['Enter a full email address, like you@example.com.']) && calls.init.length === 0,
      `${JSON.stringify(empty)} then ${JSON.stringify(bad)}, ${calls.init.length} request(s)`);
    await page.locator('#attendee-email').fill('ada@example.com');
    const navigated = page.waitForURL(PAYSTACK_MOCK, { timeout: 15000 }).then(() => true, () => false);
    await sheet.getByRole('button', { name: /Continue to Paystack/ }).click();
    const went = await navigated;
    report('sheet: same payload to /pay/init, then the returned URL',
      went && calls.init.length === 1 && JSON.stringify(calls.init[0].body) === JSON.stringify({ tierId: 'group3', name: 'Ada Sheet', email: 'ada@example.com', utm: {} })
        && calls.live.length === 0 && errors.length === 0, JSON.stringify(calls.init));
    await context.close();
  }
} catch (err) {
  report('check-strip-checkout ran to the end', false, err.message.split('\n')[0]);
} finally {
  await browser?.close();
  stop();
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} checks failed` : `all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
