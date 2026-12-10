// Browser check for the #pass deep link. Needs a running preview (UX_BASE_URL,
// default http://127.0.0.1:5174) and CHROMIUM_PATH. It reads SALES_MODE from
// src/lib/sales.js, so the same run checks whichever mode the build has.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = process.env.UX_BASE_URL || 'http://127.0.0.1:5174';
const salesMode = /export const SALES_MODE = '(\w+)'/.exec(await readFile('src/lib/sales.js', 'utf8'))[1];
const launchOptions = {
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
};

const cases = [
  { path: '/?tier=double#pass', selected: 'Double' },
  { path: '/#pass?tier=group3', selected: 'Group of 3' },
  { path: '/?tier=couple#pass', selected: 'Double' }, // old link, mapped
  { path: '/#pass?tier=standard', selected: 'Single' }, // old link, mapped
  { path: '/?tier=vip#pass', selected: 'Single' },
  { path: '/#pass', selected: 'Single' },
];

const browser = await chromium.launch(launchOptions);
try {
  for (const width of [390, 1440]) {
    for (const { path, selected } of cases) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [];
      const requests = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => requests.push(request.url()));
      await page.goto(`${base}${path}`);
      await page.waitForFunction(() => document.getElementById('passes')?.getBoundingClientRect().top < innerHeight);
      const top = await page.locator('#passes').evaluate((el) => el.getBoundingClientRect().top);
      assert.ok(top >= -2 && top < 200, `#passes scrolled into view for ${path} at ${width}px (top=${top})`);

      const dialog = page.getByRole('dialog', { name: 'Claim Event Pass' });
      if (salesMode === 'open') {
        await dialog.waitFor();
        // The chosen tier is the one card with the active class.
        const active = await dialog.locator('.tier-card.active').innerText();
        assert.match(active, new RegExp(selected), `${path} preselects ${selected}`);
      } else {
        // Closed sales: the section shows its closed state and no checkout sheet opens.
        await page.waitForTimeout(600);
        assert.equal(await page.getByRole('dialog').count(), 0, `${path} must not open a sheet while sales are closed`);
        assert.equal(await page.getByRole('button', { name: /Claim .* Ticket/ }).count(), 0, 'No claim button while closed');
      }

      assert.equal(requests.some((url) => /paystack\.com|checkout\.paystack/.test(url)), false, 'No Paystack Payment Page is loaded from the link');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `No horizontal overflow at ${width}`);
      assert.deepEqual(errors, [], `No page errors for ${path}`);
      console.log(`ok ${width}px ${path} (sales ${salesMode})`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
