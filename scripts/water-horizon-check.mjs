// Explore-view water check: no near-black band at the horizon.
//   node scripts/water-horizon-check.mjs     (serves the existing dist; run `npm run build` first)
// Opens the water in explore mode at Pixel 7 portrait and landscape, Water: Rich
// and Water: Low, drags up, down, left and right, presses Reset view, and after
// each step looks for rows of the canvas that are mostly near-black (a NaN in the
// water shader is drawn black). Rich also runs with phone-style mediump overflow
// emulated: every exp() above ln(65504) returns infinity, as a 16-bit float
// would. Prints one line per case and exits 1 on any failure.
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
  console.log('FAIL water-horizon-check — no dist/: run `npm run build` first');
  process.exit(1);
}

const freePort = () => new Promise((resolve, reject) => {
  const srv = createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});
const port = await freePort();
const base = `http://127.0.0.1:${port}/`;
// Own process group, so killing -pid stops the preview server and its children.
const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, detached: true, stdio: 'ignore' });
let stopped = false;
const stopServer = () => {
  if (stopped) return;
  stopped = true;
  try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ }
};
process.on('exit', stopServer);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(1); });

// Rewrites the water's fragment shader in the page (test only) so exp() overflows
// like mediump: values above ln(65504) become infinity.
function emulateMediumpOverflow() {
  const patch = (proto) => {
    const shaderSource = proto.shaderSource;
    proto.shaderSource = function (shader, source) {
      if (source.includes('uLowQuality') && source.includes('tRefraction')) { // the water's fragment shader
        source = source.replace(/(?<![A-Za-z_])exp\(/g, 'mexp(').replace(/void main\(\)/,
          'float mexp(float x) { return x > 11.09 ? exp(x) * 1e38 * 1e38 : exp(x); }\n'
          + 'vec3 mexp(vec3 x) { return vec3(mexp(x.x), mexp(x.y), mexp(x.z)); }\nvoid main()');
      }
      return shaderSource.call(this, shader, source);
    };
  };
  if (window.WebGL2RenderingContext) patch(WebGL2RenderingContext.prototype);
  if (window.WebGLRenderingContext) patch(WebGLRenderingContext.prototype);
}

// Rows of the canvas where at least a quarter of the pixels are near-black.
async function blackRows(page) {
  const png = await page.locator('canvas.shallows-canvas').screenshot({ animations: 'disabled' });
  return page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const { data, width, height } = g.getImageData(0, 0, bmp.width, bmp.height);
    let rows = 0;
    for (let y = 0; y < height; y++) {
      let dark = 0, n = 0;
      for (let x = 0; x < width; x += 3) {
        const i = (y * width + x) * 4;
        n++;
        if (Math.max(data[i], data[i + 1], data[i + 2]) < 24) dark++;
      }
      if (dark / n >= 0.25) rows++;
    }
    return { rows, height };
  }, png.toString('base64'));
}

const results = [];
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const fallback = '/opt/pw-browsers/chromium';
  const executablePath = process.env.CHROMIUM_PATH
    || (!existsSync(chromium.executablePath()) && existsSync(fallback) ? fallback : undefined);
  browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  const cases = [];
  for (const orientation of ['portrait', 'landscape']) {
    cases.push({ quality: 'rich', orientation, mediump: false });
    cases.push({ quality: 'rich', orientation, mediump: true });
    cases.push({ quality: 'low', orientation, mediump: false });
  }
  for (const { quality, orientation, mediump } of cases) {
    const name = `${quality === 'rich' ? 'Rich' : 'Low'} ${orientation}${mediump ? ' (mediump overflow emulated)' : ''}`;
    // Pixel 7 size, touch and user agent; device scale 1 keeps the software renderer fast
    // (the band does not depend on the pixel ratio).
    const context = await browser.newContext({ ...devices[orientation === 'portrait' ? 'Pixel 7' : 'Pixel 7 landscape'], deviceScaleFactor: 1 });
    await context.route(/gc\.zgo\.at|goatcounter\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await context.addInitScript((q) => { try { localStorage.setItem('ooo-water-quality', q); } catch { /* storage blocked */ } }, quality);
    if (mediump) await context.addInitScript(emulateMediumpOverflow);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    try {
      await page.goto(base, { waitUntil: 'load' });
      await page.locator('.wander-button:not([disabled])').waitFor({ timeout: 30000 });
      await page.locator('.wander-button').click();
      await page.locator('.quality-button').waitFor();
      const label = (await page.locator('.quality-button').textContent()).trim();
      if (label !== `Water: ${quality === 'rich' ? 'Rich' : 'Low'}`) throw new Error(`quality is "${label}"`);
      // Hide the page's own UI over the canvas so only the water is sampled.
      await page.addStyleTag({ content: '.site-header, .explore-card, .skip-link { visibility: hidden !important; }' });
      const vp = page.viewportSize();
      const cx = vp.width / 2, cy = vp.height * 0.45;
      const drag = async (dx, dy) => {
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        for (let s = 1; s <= 6; s++) await page.mouse.move(cx + (dx * s) / 6, cy + (dy * s) / 6);
        await page.mouse.up();
        await page.waitForTimeout(700);
      };
      const steps = [
        ['toward the horizon', () => drag(0, -vp.height * 0.45).then(() => drag(0, -vp.height * 0.45))],
        ['right', () => drag(vp.width * 0.4, 0)],
        ['left', () => drag(-vp.width * 0.8, 0)],
        ['down', () => drag(0, vp.height * 0.45)],
        ['up again', () => drag(0, -vp.height * 0.9)],
        ['Reset view', async () => { await page.evaluate(() => [...document.querySelectorAll('.explore-actions button')].find((b) => b.textContent.trim() === 'Reset view')?.click()); await page.waitForTimeout(1500); }],
      ];
      const bad = [];
      for (const [step, run] of steps) {
        await run();
        const { rows } = await blackRows(page);
        if (rows > 0) bad.push(`${step}: ${rows} black rows`);
      }
      const ok = bad.length === 0 && errors.length === 0;
      results.push(ok);
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${bad.length ? bad.join('; ') : `no black band after ${steps.length} views`}${errors.length ? `; page error: ${errors[0]}` : ''}`);
    } catch (err) {
      results.push(false);
      console.log(`FAIL ${name} — ${err.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
} catch (err) {
  results.push(false);
  console.log(`FAIL water-horizon-check ran to the end — ${err.message.split('\n')[0]}`);
} finally {
  await browser?.close();
  stopServer();
}
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} water cases failed` : `all ${results.length} water cases passed`);
process.exit(failed ? 1 : 0);
