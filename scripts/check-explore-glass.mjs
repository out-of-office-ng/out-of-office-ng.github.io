// Explore card check: the frosted-glass card stays readable over the live water.
//   node scripts/check-explore-glass.mjs     (serves the existing dist; run `npm run build` first)
// Opens the water in explore mode at Water: Rich, in the light and the dark theme,
// at 390x844 and 1440x900. For each case it checks that the explore card's
// background is translucent and has a backdrop-filter blur, then looks at four
// views (the start view, dragged toward the bright horizon, dragged down toward
// the dark stones, and a fixed worst-case backdrop). In each view it hides the card's text (color: transparent),
// screenshots the page and reads every pixel inside each text run's box: the hint
// "Drag to wander. Tap to ripple." and each button label. The worst pixel gives
// the contrast for that run; every run must reach 4.5:1 in every view.
// Prints one line per case and exits 1 on any failure.
// Options (env): EXPLORE_GLASS_DIST=<dir> serves another build; EXPLORE_GLASS_SHOTS=<dir/prefix>
// also saves a screenshot of each view with the text visible.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const MIN_RATIO = 4.5;
// Fixed backdrops for the 'floor' view. Real backdrops measured behind the card:
// foam about rgb(205 207 205) at night, stones about rgb(121 132 125) by day.
const FLOOR = { dark: 'rgb(215 220 216)', light: 'rgb(70 82 76)' };
const root = fileURLToPath(new URL('..', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const dist = resolve(root, process.env.EXPLORE_GLASS_DIST || 'dist');
const shots = process.env.EXPLORE_GLASS_SHOTS || '';
if (!existsSync(resolve(dist, 'index.html'))) {
  console.log(`FAIL check-explore-glass — no ${dist}/index.html: run \`npm run build\` first`);
  process.exit(1);
}

// A free port in 6300-6599, starting at a random offset so parallel runs do not collide.
const portFree = (port) => new Promise((ok) => {
  const srv = createServer();
  srv.unref();
  srv.on('error', () => ok(false));
  srv.listen(port, '127.0.0.1', () => srv.close(() => ok(true)));
});
const freePort = async () => {
  const start = Math.floor(Math.random() * 300);
  for (let i = 0; i < 300; i++) { const port = 6300 + ((start + i) % 300); if (await portFree(port)) return port; }
  throw new Error('no free port in 6300-6599');
};
const port = await freePort();
const base = `http://127.0.0.1:${port}/`;
// Own process group, so killing -pid stops the preview server and its children.
const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--outDir', dist], { cwd: root, detached: true, stdio: 'ignore' });
let stopped = false;
const stopServer = () => {
  if (stopped) return;
  stopped = true;
  try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ }
};
process.on('exit', stopServer);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(1); });

// The card's text runs: their colour and the boxes of their text (from a Range,
// so a button's padding is not counted).
function textRuns() {
  // Resolve any CSS colour (the tokens are lab()) to sRGB bytes through a canvas.
  const g = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgba = (css) => { g.clearRect(0, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
  const card = document.querySelector('.explore-card');
  const els = [card.querySelector('.explore-hint'), ...card.querySelectorAll('.explore-actions button')];
  return els.map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
      .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
    const [r, gg, b, a] = rgba(getComputedStyle(el).color);
    return { label: el.textContent.trim(), color: `rgb(${r} ${gg} ${b} / ${(a / 255).toFixed(2)})`, rects };
  });
}

// Worst (lowest) contrast of `color` against every pixel inside `rects` of a PNG.
function worstContrast({ b64, runs }) {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (async () => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const { data, width, height } = g.getImageData(0, 0, bmp.width, bmp.height);
    return runs.map(({ color, rects }) => {
      const [r, gg, b, a = 1] = color.match(/[\d.]+/g).map(Number);
      if (a < 1) return { ratio: 0, note: `text colour ${color} is not opaque` };
      const lt = lum(r, gg, b);
      let worst = Infinity, at = null;
      for (const rc of rects) {
        for (let y = Math.max(0, Math.floor(rc.y)); y < Math.min(height, Math.ceil(rc.y + rc.h)); y++) {
          for (let x = Math.max(0, Math.floor(rc.x)); x < Math.min(width, Math.ceil(rc.x + rc.w)); x++) {
            const i = (y * width + x) * 4;
            const lb = lum(data[i], data[i + 1], data[i + 2]);
            const ratio = (Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05);
            if (ratio < worst) { worst = ratio; at = [data[i], data[i + 1], data[i + 2]]; }
          }
        }
      }
      return { ratio: worst, bg: at && `rgb(${at.join(' ')})` };
    });
  })();
}

const results = [];
const table = [];
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  const fallback = '/opt/pw-browsers/chromium';
  const executablePath = process.env.CHROMIUM_PATH
    || (!existsSync(chromium.executablePath()) && existsSync(fallback) ? fallback : undefined);
  browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  const cases = [];
  for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) cases.push({ theme, w, h });
  for (const { theme, w, h } of cases) {
    const name = `${theme} ${w}x${h}`;
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: theme });
    await context.route(/gc\.zgo\.at|goatcounter/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    // The page loads no payment code in explore mode; block those hosts anyway.
    await context.route(/paystack|workers\.dev/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await context.addInitScript((t) => {
      try { localStorage.setItem('ooo-water-quality', 'rich'); localStorage.setItem('ooo-theme', t); } catch { /* storage blocked */ }
    }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    try {
      await page.goto(base, { waitUntil: 'load' });
      await page.locator('.wander-button:not([disabled])').waitFor({ timeout: 60000 });
      await page.locator('.wander-button').click();
      await page.locator('.quality-button').waitFor();
      const label = (await page.locator('.quality-button').textContent()).trim();
      if (label !== 'Water: Rich') throw new Error(`quality is "${label}"`);
      await page.addStyleTag({ content: '.site-header, .skip-link { visibility: hidden !important; } .explore-card, .explore-card * { transition: none !important; }' });
      await page.mouse.move(w / 2, 20); // off the card: no hover state
      await page.waitForTimeout(800);

      const glass = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('.explore-card'));
        const bf = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
        const g = new OffscreenCanvas(1, 1).getContext('2d');
        g.fillStyle = cs.backgroundColor;
        g.fillRect(0, 0, 1, 1);
        const alpha = g.getImageData(0, 0, 1, 1).data[3] / 255;
        return { bg: cs.backgroundColor, bf, alpha };
      });
      const problems = [];
      if (!(glass.alpha < 0.9)) problems.push(`card background ${glass.bg} is not translucent`);
      if (!/blur\(/.test(glass.bf)) problems.push(`card backdrop-filter is "${glass.bf}"`);

      const vp = { width: w, height: h };
      const drag = async (x, y, dx, dy) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let s = 1; s <= 6; s++) await page.mouse.move(x + (dx * s) / 6, y + (dy * s) / 6);
        await page.mouse.up();
        await page.mouse.move(w / 2, 20);
        await page.waitForTimeout(900);
      };
      const reset = async () => {
        await page.evaluate(() => [...document.querySelectorAll('.explore-actions button')].find((b) => b.textContent.trim() === 'Reset view')?.click());
        await page.mouse.move(w / 2, 20);
        await page.waitForTimeout(1500);
      };
      const views = [
        ['start', async () => {}],
        ['horizon', async () => { await drag(vp.width / 2, vp.height * 0.5, 0, -vp.height * 0.4); await drag(vp.width / 2, vp.height * 0.5, 0, -vp.height * 0.4); }],
        ['stones', async () => { await reset(); await drag(vp.width / 2, vp.height * 0.1, 0, vp.height * 0.4); await drag(vp.width / 2, vp.height * 0.1, 0, vp.height * 0.4); }],
        // The live views depend on where the moving foam is when the frame is taken,
        // so a weak tint can slip through. This view puts a fixed worst-case backdrop
        // behind the card: brighter than any foam seen behind it in the dark theme,
        // darker than any stones seen behind it in the light theme.
        ['floor', async () => {
          const tag = await page.addStyleTag({ content: `.hero::after { content: ""; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: ${FLOOR[theme]}; }` });
          await page.waitForTimeout(200);
          return () => tag.evaluate((el) => el.remove());
        }],
      ];
      const worst = new Map();
      for (const [view, go] of views) {
        const undo = await go();
        await page.evaluate(() => document.activeElement?.blur());
        if (shots) await page.screenshot({ path: `${shots}-${theme}-${w}x${h}-${view}.png` });
        const runs = await page.evaluate(textRuns);
        const hide = await page.addStyleTag({ content: '.explore-hint, .explore-actions button { color: transparent !important; }' });
        for (let n = 0; n < 3; n++) { // the water moves: three frames per view
          const png = await page.screenshot();
          const res = await page.evaluate(worstContrast, { b64: png.toString('base64'), runs: runs.map(({ color, rects }) => ({ color, rects })) });
          res.forEach((r, i) => {
            const prev = worst.get(runs[i].label);
            if (!prev || r.ratio < prev.ratio) worst.set(runs[i].label, { ...r, view, color: runs[i].color });
          });
          await page.waitForTimeout(400);
        }
        await hide.evaluate((el) => el.remove());
        if (undo) await undo();
      }
      for (const [text, r] of worst) {
        table.push({ case: name, text, ratio: r.ratio, view: r.view, color: r.color, bg: r.bg });
        if (r.note) problems.push(`"${text}": ${r.note}`);
        else if (!(r.ratio >= MIN_RATIO)) problems.push(`"${text}" ${r.ratio.toFixed(2)}:1 (${r.color} on ${r.bg}, ${r.view})`);
      }
      const min = Math.min(...[...worst.values()].map((r) => r.ratio));
      const ok = problems.length === 0 && errors.length === 0;
      results.push(ok);
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — worst ${min.toFixed(2)}:1 over ${worst.size} text runs x ${views.length} views; card ${glass.bg}, ${glass.bf}${problems.length ? `; ${problems.join('; ')}` : ''}${errors.length ? `; page error: ${errors[0]}` : ''}`);
    } catch (err) {
      results.push(false);
      console.log(`FAIL ${name} — ${err.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
} catch (err) {
  results.push(false);
  console.log(`FAIL check-explore-glass ran to the end — ${err.message.split('\n')[0]}`);
} finally {
  await browser?.close();
  stopServer();
}
if (process.env.EXPLORE_GLASS_TABLE) for (const r of table) console.log(`  ${r.case.padEnd(15)} ${r.ratio.toFixed(2).padStart(6)}:1  ${r.text.padEnd(30)} ${r.view.padEnd(8)} ${r.color} on ${r.bg}`);
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} explore card cases failed` : `all ${results.length} explore card cases passed`);
process.exit(failed ? 1 : 0);
