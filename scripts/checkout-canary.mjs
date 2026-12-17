// Checkout canary: proves the payment Worker is up and wired to the site, WITHOUT taking a payment.
//   (a) OPTIONS preflight to <worker>/pay/init from the site origin -> 204 + allow-origin.
//   (b) POST /pay/init with the body `x` (not JSON) -> 400 {"error":"bad_json"}.
//       api/paystack/handler.js checks not_configured (no PAYSTACK_SECRET_KEY) and
//       order_store_not_configured BEFORE it parses the body, so a 400 here means the
//       Worker has its Paystack key and order store. A 503 would show up as a failure.
//   (c) The live site's RsvpDrawer chunk contains the Worker origin.
// Usage: node scripts/checkout-canary.mjs   (env WORKER_ORIGIN overrides the default)
// Exit 0 when every check passes, 1 otherwise. Never sends a valid /pay/init body.

const WORKER_ORIGIN = (process.env.WORKER_ORIGIN || 'https://ooo-pay.joebamisaye068.workers.dev').replace(/\/$/, '');
const SITE_ORIGIN = 'https://out-of-office-ng.github.io';
const SITE_URL = `${SITE_ORIGIN}/`;
const TIMEOUT_MS = 15000;

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function call(url, init = {}) {
  return fetch(url, { redirect: 'follow', ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

async function checkPreflight() {
  const name = 'preflight OPTIONS /pay/init returns 204 with allow-origin';
  try {
    const res = await call(`${WORKER_ORIGIN}/pay/init`, {
      method: 'OPTIONS',
      headers: {
        origin: SITE_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type'
      }
    });
    const allow = res.headers.get('access-control-allow-origin');
    record(name, res.status === 204 && allow === SITE_ORIGIN, `status ${res.status}, allow-origin ${allow ?? 'missing'}`);
  } catch (err) {
    record(name, false, `request failed: ${err.name}`);
  }
}

async function checkBadJson() {
  const name = 'POST /pay/init with body "x" returns 400 bad_json';
  try {
    const res = await call(`${WORKER_ORIGIN}/pay/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: SITE_ORIGIN },
      body: 'x'
    });
    const text = await res.text();
    let error = null;
    try { error = JSON.parse(text).error ?? null; } catch { /* not JSON */ }
    record(name, res.status === 400 && error === 'bad_json', `status ${res.status}, error ${error ?? 'none'}`);
  } catch (err) {
    record(name, false, `request failed: ${err.name}`);
  }
}

// Vite writes lazy chunks by name, e.g. assets/RsvpDrawer-ChGqmGSE.js. The name is listed in the
// entry JS (and the HTML preloads), so walk the asset graph from the page until it turns up.
async function findDrawerChunk() {
  const html = await (await call(SITE_URL)).text();
  const queue = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+\.js)"/g)].map((m) => new URL(m[1], SITE_URL).href);
  const seen = new Set();
  while (queue.length && seen.size < 60) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    if (/\/RsvpDrawer-[^/]+\.js$/.test(url)) return { url, seen: seen.size };
    const js = await (await call(url)).text();
    // Vite's lazy imports are "./Name-hash.js" (relative to this chunk); its preload lists are "assets/Name-hash.js" (from the site root).
    for (const m of js.matchAll(/["'](\.\/[^"'\s]+\.js)["']/g)) queue.push(new URL(m[1], url).href);
    for (const m of js.matchAll(/["'](assets\/[^"'\s]+\.js)["']/g)) queue.push(new URL(m[1], SITE_URL).href);
  }
  return null;
}

async function checkSiteChunk() {
  const name = 'live RsvpDrawer chunk contains the Worker origin';
  try {
    const found = await findDrawerChunk();
    if (!found) return record(name, false, 'RsvpDrawer chunk not found in the site asset graph');
    const js = await (await call(found.url)).text();
    record(name, js.includes(WORKER_ORIGIN), `chunk ${found.url.split('/').pop()}, ${js.includes(WORKER_ORIGIN) ? 'origin found' : 'origin missing'}`);
  } catch (err) {
    record(name, false, `request failed: ${err.name}`);
  }
}

console.log(`Checkout canary ${new Date().toISOString()}`);
console.log(`Worker: ${WORKER_ORIGIN}`);
console.log(`Site:   ${SITE_ORIGIN}`);
await checkPreflight();
await checkBadJson();
await checkSiteChunk();

const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `RESULT: ${failed} of ${results.length} checks failed` : `RESULT: all ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
