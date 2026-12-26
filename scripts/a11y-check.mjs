// Release accessibility checks at phone width (390 x 844): keyboard reach,
// repeated photo stops, axe, failing 3D files and reduced motion.
//   node scripts/a11y-check.mjs            (builds, then serves dist with vite preview)
//   A11Y_SKIP_BUILD=1 node scripts/a11y-check.mjs   (uses the dist that is there)
// Prints one line per check and exits 1 if any check fails. It starts its own
// preview server on a free port and stops it (the whole process group) at the end.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SALES_MODE } from '../src/lib/sales.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const VIEWPORT = { width: 390, height: 844 };
const MAX_TABS = 400;

if (!process.env.A11Y_SKIP_BUILD) {
  const build = spawnSync(process.execPath, [viteBin, 'build', '--logLevel', 'error'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) { console.log('FAIL build'); process.exit(1); }
}

const freePort = () => new Promise((resolve, reject) => {
  const srv = createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

const port = await freePort();
const base = `http://127.0.0.1:${port}/`;
// Detached: the server gets its own process group, so killing -pid stops it and
// anything it started (a plain child.kill() can leave the server running).
const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, detached: true, stdio: 'ignore' });
let stopped = false;
function stopServer() {
  if (stopped) return;
  stopped = true;
  try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ }
}
process.on('exit', stopServer);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(1); });

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) return; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`preview server did not start on ${base}`);
}

const results = [];
const report = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

let browser;
async function open({ reducedMotion = 'no-preference', block = null } = {}) {
  const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion });
  await context.route(/gc\.zgo\.at|goatcounter\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  if (block) await context.route(block, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return { context, page, errors };
}

// Scroll down the page in steps, as a visitor would, until every lazy section
// has mounted (the page grows as they arrive), then back to the top.
const scrollThrough = (page) => page.evaluate(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let y = 0;
  for (let i = 0; i < 400; i++) {
    scrollTo(0, y);
    await wait(80);
    const bottom = y + innerHeight >= document.documentElement.scrollHeight - 2;
    if (bottom && !document.querySelector('.lazy-section.pending')) break;
    y = Math.min(y + innerHeight * 0.7, document.documentElement.scrollHeight - innerHeight);
  }
  scrollTo(0, 0);
  await wait(200);
  // Let reveal fades and other finite transitions end, so axe does not measure
  // text contrast halfway through a fade-in. Infinite animations are skipped.
  const finite = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
  await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => {}))), wait(3000)]);
  await wait(100);
});

// Everything focusable that Tab can reach, described in the page.
const describeFocus = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const labelled = el.getAttribute('aria-labelledby');
  const name = (el.getAttribute('aria-label')
    || (labelled && labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
    || el.innerText || el.getAttribute('title') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
  const style = getComputedStyle(el);
  const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  const shadow = style.boxShadow && style.boxShadow !== 'none';
  const rect = el.getBoundingClientRect();
  return {
    tag: el.tagName.toLowerCase(),
    name,
    ring: Boolean(outline || shadow),
    inFooter: Boolean(el.closest('footer')),
    inPhotos: Boolean(el.closest('.rising-photos .photo-field, #past-editions')),
    visible: rect.width > 0 && rect.height > 0,
    id: el.dataset.a11yStop ??= String(Math.random()),
  };
};

try {
  await waitForServer();
  // CHROMIUM_PATH wins; else Playwright's own browser if it is installed; else the
  // cloud image's preinstalled Chromium (its version can differ from the npm package's).
  const fallback = '/opt/pw-browsers/chromium';
  const executablePath = process.env.CHROMIUM_PATH
    || (!existsSync(chromium.executablePath()) && existsSync(fallback) ? fallback : undefined);
  browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] });

  // a + b: Tab from the top of a fresh page, without scrolling.
  {
    const { context, page } = await open();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);
    const stops = [];
    const seen = new Set();
    let prev = null;
    for (let i = 0; i < MAX_TABS; i++) {
      await page.keyboard.press('Tab');
      let stop = await page.evaluate(describeFocus);
      // The page may hold Tab while it mounts the sections below: give focus time to move.
      for (let w = 0; w < 40 && stop && prev && stop.id === prev.id && stop.tag !== 'iframe'; w++) {
        await page.waitForTimeout(100);
        stop = await page.evaluate(describeFocus);
      }
      // Tab inside an embed (the playlist player) moves through its own document:
      // keep pressing until focus comes back out to this page.
      for (let w = 0; w < 60 && stop && prev && stop.id === prev.id && stop.tag === 'iframe'; w++) {
        await page.keyboard.press('Tab');
        stop = await page.evaluate(describeFocus);
      }
      if (!stop || seen.has(stop.id)) break; // focus left the page or wrapped
      seen.add(stop.id);
      stops.push(stop);
      prev = stop;
      if (stop.inFooter && stop.tag === 'a' && /Instagram/.test(stop.name)) break; // last footer link
    }
    const footer = stops.filter((s) => s.inFooter);
    // An embed's focus ring is drawn inside its own (third-party) document.
    const noRing = stops.filter((s) => s.tag !== 'iframe' && (!s.ring || !s.visible));
    report('a) Tab from the top reaches the footer', footer.length > 0,
      `${stops.length} stops, ${footer.length} in the footer${footer.length ? '' : `, last: ${stops.at(-1)?.tag} "${stops.at(-1)?.name}"`}`);
    report('a) every Tab stop has a visible focus ring', noRing.length === 0,
      noRing.length ? noRing.slice(0, 5).map((s) => `${s.tag} "${s.name}"`).join('; ') : `${stops.length} stops checked`);
    const names = stops.filter((s) => s.inPhotos).map((s) => s.name);
    const dupes = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    report('b) no two photo Tab stops share an accessible name', names.length > 0 && dupes.length === 0,
      dupes.length ? dupes.map((n) => `"${n}" x${names.filter((m) => m === n).length}`).join('; ') : `${names.length} photo stops`);
    await context.close();
  }

  // c: axe on the whole page, every lazy section mounted.
  {
    const { context, page } = await open();
    await page.goto(base, { waitUntil: 'load' });
    await scrollThrough(page);
    await page.addScriptTag({ content: axeSource });
    const violations = await page.evaluate(async () => (await window.axe.run(document)).violations
      .filter((v) => ['moderate', 'serious', 'critical'].includes(v.impact))
      .map((v) => `${v.id} (${v.impact}, ${v.nodes.length} node${v.nodes.length > 1 ? 's' : ''}: ${v.nodes[0].target.join(' ')})`));
    report('c) axe: 0 violations of impact moderate or higher', violations.length === 0, violations.join('; ') || '0 violations');
    await context.close();
  }

  // d: the 3D files fail to load.
  {
    const { context, page, errors } = await open({ block: /three-vendor|createShallows|MovieProps|\.glb(\?|$)/ });
    await page.goto(base, { waitUntil: 'load' });
    await scrollThrough(page);
    await page.waitForTimeout(1500);
    const h1 = await page.locator('h1').count();
    // The film strip's tickets are radio buttons in its checkout form (NextEdition), with a Pay button.
    const tickets = await page.locator('#next-edition input[type="radio"][name="strip-tier"]').count();
    const pay = await page.locator('#next-edition button[type="submit"]').count();
    const selling = SALES_MODE === 'open'; // with sales closed, the ticket form must be absent
    report(`d) 3D files blocked: no page error, h1 present, ticket choices ${selling ? 'present' : 'absent'}`, errors.length === 0 && h1 > 0 && (tickets > 0) === selling && (pay > 0) === selling,
      `${errors.length} page errors${errors.length ? ` (${errors[0]})` : ''}, h1: ${h1}, ticket choices: ${tickets}, pay buttons: ${pay}`);
    await context.close();
  }

  // e: reduced motion: no WebGL frames, no infinite animations.
  {
    const { context, page } = await open({ reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      window.__glDraws = 0;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const ctx = getContext.call(this, type, ...rest);
        if (ctx && /webgl/.test(type) && !ctx.__counted) {
          ctx.__counted = true;
          for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear']) {
            const orig = ctx[fn];
            if (typeof orig === 'function') ctx[fn] = function (...args) { window.__glDraws++; return orig.apply(this, args); };
          }
        }
        return ctx;
      };
    });
    await page.goto(base, { waitUntil: 'load' });
    await scrollThrough(page);
    await page.waitForTimeout(2500); // let any wake-up after scrolling end
    const before = await page.evaluate(() => window.__glDraws);
    await page.waitForTimeout(1500);
    const { draws, infinite } = await page.evaluate(() => ({
      draws: window.__glDraws,
      infinite: document.getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
        .map((a) => `${a.animationName || a.constructor.name} on ${a.effect?.target?.className || a.effect?.target?.tagName}`),
    }));
    const frames = draws - before;
    report('e) reduced motion: no WebGL frames, no infinite animations', frames === 0 && infinite.length === 0,
      `${frames} WebGL draw calls in 1.5 s at rest, ${infinite.length} infinite animations${infinite.length ? ` (${infinite.slice(0, 3).join('; ')})` : ''}`);
    await context.close();
  }

  // f: movie-night margin props: drawn in code, so the only models fetched are
  // the two footer walkers; no page error while they load and draw.
  {
    const { context, page, errors } = await open();
    const glbs = new Set();
    page.on('request', (req) => { const m = /\/models\/([^/?]+\.glb)/.exec(req.url()); if (m) glbs.add(m[1]); });
    await page.goto(base, { waitUntil: 'load' });
    await scrollThrough(page);
    await page.evaluate(() => document.querySelector('.page-footer')?.scrollIntoView());
    await page.waitForFunction(() => document.querySelector('canvas.movie-props'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const canvas = await page.locator('canvas.movie-props').count();
    const allowed = ['graduate-student-945ef0.glb', 'graffiti-artist-2deb3d.glb'];
    const extra = [...glbs].filter((g) => !allowed.includes(g));
    report('f) movie props: only the two walker models load, no page error', canvas === 1 && extra.length === 0 && errors.length === 0,
      `canvas: ${canvas}, models: ${[...glbs].join(', ') || 'none'}${extra.length ? ` (unexpected: ${extra.join(', ')})` : ''}, ${errors.length} page errors${errors.length ? ` (${errors[0]})` : ''}`);
    await context.close();
  }

  // g: movie props sit fully on screen and cover no text, image, button or embed,
  // at phone, tablet and desktop widths.
  for (const [width, height] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route(/gc\.zgo\.at|goatcounter\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await scrollThrough(page);
    await page.waitForFunction(() => document.querySelector('canvas.movie-props')?.propsLayout, null, { timeout: 15000 }).catch(() => {});
    const sels = ['#about', '#past-editions', '#next-event', '#passes', '.playlist-section'];
    for (const sel of sels) {
      await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center' }), sel);
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(500);
    }
    const result = await page.evaluate((selList) => {
      const canvas = document.querySelector('canvas.movie-props');
      const props = canvas?.propsLayout?.() ?? [];
      const bad = [];
      for (const p of props) {
        if (p.x0 < 0 || p.x1 > innerWidth) bad.push(`${p.kind} off screen (${Math.round(p.x0)}..${Math.round(p.x1)} of ${innerWidth})`);
        const el = document.querySelector(p.sel);
        const boxes = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() ? 1 : 2) });
        const range = document.createRange();
        for (let n = walker.nextNode(); n; n = walker.nextNode()) { range.selectNodeContents(n); for (const b of range.getClientRects()) boxes.push([b, `text "${n.nodeValue.trim().slice(0, 24)}"`]); }
        for (const e of el.querySelectorAll('img, video, iframe, button, input, svg, [role="img"]')) boxes.push([e.getBoundingClientRect(), e.tagName.toLowerCase()]);
        for (const [b, what] of boxes) {
          if (b.width < 1 || b.height < 1) continue;
          const y0 = b.top + scrollY, y1 = b.bottom + scrollY;
          if (p.x0 < b.right && p.x1 > b.left && p.y0 < y1 && p.y1 > y0) { bad.push(`${p.kind} covers ${what}`); break; }
        }
      }
      for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) {
        const a = props[i], c = props[j];
        if (a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0) bad.push(`${a.kind} overlaps ${c.kind}`);
      }
      return { kinds: props.map((p) => p.kind), bad };
    }, sels);
    const expected = width < 720 ? 6 : 8; // the projector and the brush are desktop only
    const ok = result.bad.length === 0 && result.kinds.length >= Math.ceil(expected / 2);
    report(`g) movie props at ${width}px: on screen, cover no text, no prop on another`, ok,
      `${result.kinds.length} of ${expected} placed (${result.kinds.join(', ')})${result.bad.length ? `; ${result.bad.join('; ')}` : ''}`);
    await context.close();
  }
} catch (err) {
  report('a11y-check ran to the end', false, err.message.split('\n')[0]);
} finally {
  await browser?.close();
  stopServer();
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} checks failed` : `all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
