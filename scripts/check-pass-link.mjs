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
  { path: '/#/pass', selected: 'Single' }, // the link in the ticket emails
  { path: '/#/pass?tier=group3', selected: 'Group of 3' },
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
      await page.waitForFunction(() => document.getElementById('next-edition')?.getBoundingClientRect().top < innerHeight);
      const top = await page.locator('#next-edition').evaluate((el) => el.getBoundingClientRect().top);
      assert.ok(top >= -2 && top < 200, `#next-edition (film strip) scrolled into view for ${path} at ${width}px (top=${top})`);

      const dialog = page.getByRole('dialog', { name: 'Claim Event Pass' });
      if (salesMode === 'open') {
        if (width < 1024) {
          // Phone: the poster first, the sheet closed; the strip's button opens it with the tier.
          await page.waitForTimeout(600);
          assert.equal(await page.getByRole('dialog').count(), 0, `${path} at ${width}px must not cover the poster with the sheet`);
          await page.locator('#next-edition').getByRole('button', { name: /Get your OOO pass/ }).click();
        }
        // Wide screen: the sheet opens by itself, beside the poster.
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

  // The ticket card: the ticket chosen there is the one the sheet opens on, and a
  // plain open afterwards (header button) goes back to Single.
  if (salesMode === 'open') {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}/#pass`);
      const dialog = page.getByRole('dialog', { name: 'Claim Event Pass' });
      if (width >= 1024) {
        // Wide screen: the link opened the sheet beside the poster.
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'Close sheet' }).click();
      }
      // Bring in the ticket cards below (a phone link only shows the film strip).
      await page.evaluate(() => { location.hash = '#passes'; });
      for (const name of ['Double', 'Group of 3', 'Single']) {
        await page.locator('.tier-btn', { hasText: name }).click();
        await page.getByRole('button', { name: `Claim ${name} Ticket` }).click();
        await dialog.waitFor();
        assert.match(await dialog.locator('.tier-card.active').innerText(), new RegExp(name), `card choice ${name} carries into the sheet at ${width}px`);
        await dialog.getByRole('button', { name: 'Close sheet' }).click();
        await dialog.waitFor({ state: 'hidden' });
      }
      await page.locator('.tier-btn', { hasText: 'Double' }).click();
      await page.getByRole('button', { name: 'Claim Double Ticket' }).click();
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Close sheet' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: /OOO pass/ }).first().click();
      await dialog.waitFor();
      assert.match(await dialog.locator('.tier-card.active').innerText(), /Single/, `header open after a card choice resets to Single at ${width}px`);
      assert.deepEqual(errors, [], `No page errors on the ticket card at ${width}px`);
      console.log(`ok ${width}px ticket card choice carries into the sheet`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
