// Door check: the ticket QR opens GET /door?t=&s= on this Worker, and the page
// calls POST /door/lookup and POST /door/checkin. The Worker asks the Apps Script
// ticket mailer server-to-server (the same MAILER_URL and MAILER_TOKEN as the
// ticket email), so the phone at the door never opens a Google URL.
// The Worker is a narrow relay: it builds the mailer request field by field and
// returns only the reply fields listed in pickReply. The token never leaves it.
import { doorPage } from './door-page.js';

const TICKET_RE = /^OC-[A-Z0-9-]{1,12}$/;
const SIG_RE = /^[A-Za-z0-9_-]{10,40}$/;
const PIN_RE = /^\d{1,12}$/;
const MAX_BODY_CHARS = 512;
const MAILER_TIMEOUT_MS = 20000;
const ACTIONS = { '/door/lookup': 'door_lookup', '/door/checkin': 'door_checkin' };
const RATE_LIMITED = { ok: false, error: 'rate_limited', message: 'Too many check-ins from this phone. Wait a minute, then try again.' };
const UNAVAILABLE = { ok: false, error: 'door_unavailable', message: 'Door check is unavailable. Try again.' };

const matches = (re, v) => typeof v === 'string' && re.test(v);
const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : undefined);

export const isDoorPath = (pathname) => pathname === '/door' || pathname.startsWith('/door/');

// script-src and style-src carry a nonce only on the page; JSON replies allow nothing.
function doorHeaders(nonce) {
  const csp = ["default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"];
  if (nonce) csp.push(`script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "connect-src 'self'");
  return {
    'cache-control': 'no-store',
    'x-robots-tag': 'noindex',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'content-security-policy': csp.join('; ')
  };
}

function doorJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...doorHeaders() }
  });
}

// Only these fields, each with the type the page expects. Anything else the
// mailer sends (or echoes) is dropped.
export function pickReply(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.ok !== 'boolean') return null;
  const out = { ok: raw.ok };
  const error = text(raw.error, 40);
  if (error && /^[a-z0-9_]+$/.test(error)) out.error = error;
  for (const [key, max] of [['message', 200], ['ticket_no', 20], ['name', 120], ['label', 60]]) {
    const value = text(raw[key], max);
    if (value !== undefined) out[key] = value;
  }
  const guests = Number(raw.guests);
  if ((typeof raw.guests === 'number' || typeof raw.guests === 'string') && Number.isInteger(guests) && guests >= 0 && guests <= 99) {
    out.guests = guests;
  }
  // `used` is the check-in time as the mailer wrote it; shown as it is.
  if (raw.used === true) out.used = true;
  else if (text(raw.used, 80)) out.used = raw.used;
  if (!out.ok && !out.error) return null;
  return out;
}

// Returns the picked reply, or null when the mailer can't be reached or its reply can't be read.
async function askMailer({ mailerUrl, mailerToken, fetchImpl, action, t, s, pin }) {
  const body = { token: mailerToken, action, t, s };
  if (action === 'door_checkin') body.pin = pin;
  try {
    const res = await fetchImpl(mailerUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(MAILER_TIMEOUT_MS),
      body: JSON.stringify(body)
    });
    return pickReply(await res.json().catch(() => null));
  } catch {
    return null;
  }
}

// Per-IP limit on POST /door/checkin, on top of the mailer's per-ticket PIN lock.
// It stops one phone or script guessing PINs across many tickets. It uses the
// Workers rate-limit binding DOOR_CHECKIN_LIMIT (wrangler.toml); without the
// binding, or if it errors, check-in carries on (fail open), so the door never
// stops because of the limiter. Phones on the venue Wi-Fi can share one IP, so
// the limit is generous.
async function overLimit(env, request) {
  const limiter = env.DOOR_CHECKIN_LIMIT;
  if (!limiter || typeof limiter.limit !== 'function') return false;
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  try {
    const { success } = await limiter.limit({ key: `door-checkin:${ip}` });
    return success === false;
  } catch {
    return false;
  }
}

async function readInput(request, action) {
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > MAX_BODY_CHARS) return null;
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (!matches(TICKET_RE, body.t) || !matches(SIG_RE, body.s)) return null;
  if (action === 'door_checkin' && !matches(PIN_RE, body.pin)) return null;
  return { t: body.t, s: body.s, pin: body.pin };
}

export async function handleDoor({ request, url, env = {}, fetchImpl = fetch }) {
  if (url.pathname === '/door') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return doorJson({ ok: false, error: 'method_not_allowed' }, 405);
    // The page is the same for every ticket: it reads t and s from its own URL.
    const nonce = crypto.randomUUID().replaceAll('-', '');
    return new Response(request.method === 'HEAD' ? null : doorPage(nonce), {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', ...doorHeaders(nonce) }
    });
  }

  const action = ACTIONS[url.pathname];
  if (!action) return doorJson({ ok: false, error: 'not_found' }, 404);
  if (request.method !== 'POST') return doorJson({ ok: false, error: 'method_not_allowed' }, 405);

  const input = await readInput(request, action);
  if (!input) return doorJson({ ok: false, error: 'bad_input' }, 400);
  if (!env.MAILER_URL || !env.MAILER_TOKEN) return doorJson({ ok: false, error: 'not_configured' }, 503);
  if (action === 'door_checkin' && (await overLimit(env, request))) {
    return new Response(JSON.stringify(RATE_LIMITED), {
      status: 429,
      headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '60', ...doorHeaders() }
    });
  }

  const reply = await askMailer({ mailerUrl: env.MAILER_URL, mailerToken: env.MAILER_TOKEN, fetchImpl, action, ...input });
  return reply ? doorJson(reply, 200) : doorJson(UNAVAILABLE, 502);
}
