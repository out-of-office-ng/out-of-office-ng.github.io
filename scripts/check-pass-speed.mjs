// A ticket link must load the sheet before the sections below the hero, so the
// sheet is first in line on a slow phone. Needs a running preview (UX_BASE_URL,
// default http://127.0.0.1:5174). CHROMIUM_PATH optional.
// Fails if any below-the-hero section's code or styles is requested before the
// sheet's own code and styles (RsvpDrawer) have finished downloading.
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.UX_BASE_URL || 'http://127.0.0.1:5174';
const SECTIONS = /\/assets\/(Postcard|RisingPhotos|EditionArchive|PhotoShowcaseCarousel|ScheduleFAQ|Tickets|FindMyPass|Playlist|PageFooter)-/;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
try {
  for (const path of ['/?tier=double#/pass', '/#pass?tier=group3', '/#/pass']) {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    const p = await ctx.newPage();
    const t00 = Date.now();
    const sectionStarts = [];
    const drawerDone = [];
    p.on('request', (r) => { if (SECTIONS.test(r.url())) sectionStarts.push([Date.now() - t00, r.url().split('/').pop()]); });
    p.on('requestfinished', (r) => { if (/\/assets\/RsvpDrawer-/.test(r.url())) drawerDone.push(Date.now() - t00); });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    // 3G-like: 400 ms round trip, 50 KB/s; CPU 6x slower.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const t0 = Date.now();
    await p.goto(base + path, { waitUntil: 'commit' });
    await p.getByRole('dialog', { name: 'Claim Event Pass' }).locator('.tier-card.active').waitFor({ timeout: 120000 });
    const ms = Date.now() - t0;
    assert.equal(drawerDone.length >= 2, true, `${path}: the sheet's code and styles finished`);
    const sheetReady = Math.max(...drawerDone);
    const early = sectionStarts.filter(([t]) => t < sheetReady).map(([, n]) => n);
    assert.deepEqual(early, [], `${path}: sections requested before the sheet's code finished (${sheetReady} ms): ${early.join(', ')}`);
    // Behind the sheet, the page still brings the pass section in.
    await p.waitForFunction(() => document.getElementById('passes'), null, { timeout: 120000 });
    console.log(`ok ${path}: sheet on screen in ${ms} ms; its code done at ${sheetReady} ms; first section at ${sectionStarts[0]?.[0] ?? 'none'} ms`);
    await ctx.close();
  }
} finally {
  await b.close();
}
