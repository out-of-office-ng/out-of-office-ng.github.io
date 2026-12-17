// A ticket link on a slow phone must show the film-strip section (the poster, the tickets with the
// link's one chosen, and the name/email form) without the pass sheet: the sheet's code (RsvpDrawer)
// is never downloaded, because a link no longer opens the sheet. Needs a running preview
// (UX_BASE_URL, default http://127.0.0.1:5174). CHROMIUM_PATH optional.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.UX_BASE_URL || 'http://127.0.0.1:5174';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
try {
  for (const [path, tier] of [['/?tier=double#/pass', 'double'], ['/#pass?tier=group3', 'group3'], ['/#/pass', 'single']]) {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.route(/gc\.zgo\.at|goatcounter/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await ctx.route(/paystack\.(co|com)|workers\.dev/, (r) => r.fulfill({ status: 200, body: '' }));
    const p = await ctx.newPage();
    const drawerRequests = [];
    p.on('request', (r) => { if (/\/assets\/RsvpDrawer-/.test(r.url())) drawerRequests.push(r.url()); });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    // 3G-like: 400 ms round trip, 50 KB/s; CPU 6x slower.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const t0 = Date.now();
    await p.goto(base + path, { waitUntil: 'commit' });
    await p.waitForFunction(() => {
      const t = document.getElementById('next-edition')?.getBoundingClientRect().top;
      return t !== undefined && t > -2 && t < 200;
    }, null, { timeout: 120000 });
    const ms = Date.now() - t0;
    assert.equal(await p.getByRole('dialog').count(), 0, `${path}: no sheet over the poster on a phone`);
    assert.equal(await p.locator('input[name="strip-tier"]:checked').evaluate((el) => el.value), tier, `${path}: ${tier} chosen on the strip`);
    assert.ok(await p.locator('#strip-email').isVisible(), `${path}: the strip's form is there`);
    await p.waitForTimeout(1500);
    assert.equal(await p.getByRole('dialog').count(), 0, `${path}: still no sheet after the page settles`);
    assert.deepEqual(drawerRequests, [], `${path}: the sheet's code is not downloaded`);
    console.log(`ok ${path}: film strip in view in ${ms} ms, ${tier} chosen, sheet code not loaded`);
    await ctx.close();
  }
} finally {
  await b.close();
}
