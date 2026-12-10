// Host-agnostic entry: handle(request, env, deps) -> Response.
// Routes: POST /pay/init, GET /pay/verify?reference=, POST /pay/webhook,
// POST /admin/resend?reference=, GET /admin/passes, POST /admin/checkin
// (all three need Authorization: Bearer ADMIN_TOKEN), GET /door (the door page).
// deps lets tests inject fetch, a store, a tiers table or waitUntil; production reads env.
import { TIERS } from './tiers.js';
import { createPaystackApi } from './paystack-api.js';
import { isValidSignature, constantTimeEqual } from './signature.js';
import { mailTicket } from './mailer.js';
import { listPasses, checkIn } from './door.js';
import { DOOR_PAGE } from './door-page.js';
import { initPayment, verifyAndIssue, json } from './orders.js';

function corsHeaders(env) {
  // TODO(owner): set ALLOWED_ORIGIN to the site's origin once the host is chosen.
  const origin = env?.ALLOWED_ORIGIN;
  if (!origin) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type'
  };
}

function withCors(response, env) {
  const headers = corsHeaders(env);
  for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
  return response;
}

export async function handle(request, env = {}, deps = {}) {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }), env);

  const secretKey = env.PAYSTACK_SECRET_KEY;
  if (!secretKey && !deps.paystack) return withCors(json({ error: 'not_configured' }, 503), env);

  const store = deps.store ?? env.ORDERS;
  if (!store) return withCors(json({ error: 'order_store_not_configured' }, 503), env);

  const paystack = deps.paystack ?? createPaystackApi({ secretKey, fetchImpl: deps.fetch });
  const tiers = deps.tiers ?? TIERS;
  const callbackUrl = deps.callbackUrl ?? env.PAYSTACK_CALLBACK_URL;
  // Ad conversion (Meta Purchase) is off unless both secrets are set on the Worker.
  const meta = { pixelId: env.META_PIXEL_ID, token: env.META_CAPI_TOKEN, fetchImpl: deps.fetch ?? fetch };
  // Ticket email is off unless both secrets are set on the Worker.
  const mailer = { mailerUrl: env.MAILER_URL, mailerToken: env.MAILER_TOKEN, fetchImpl: deps.mailerFetch ?? deps.fetch ?? fetch };
  // Work that runs after the response (Cloudflare's ctx.waitUntil). Without it, the work still runs, un-awaited.
  const waitUntil = deps.waitUntil ?? ((p) => { p.catch(() => {}); });

  let response;
  if (url.pathname === '/pay/init' && request.method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return withCors(json({ error: 'bad_json' }, 400), env);
    }
    response = await initPayment({ body, paystack, store, tiers, callbackUrl });
  } else if (url.pathname === '/pay/verify' && request.method === 'GET') {
    const reference = url.searchParams.get('reference');
    if (!reference) return withCors(json({ error: 'reference_required' }, 400), env);
    const out = await verifyAndIssue({ reference, paystack, store, tiers, meta });
    response = json(out.body, out.httpStatus);
  } else if (url.pathname === '/pay/webhook' && request.method === 'POST') {
    response = await handleWebhook({ request, secretKey, paystack, store, tiers, meta, mailer, waitUntil });
  } else if (url.pathname === '/admin/resend' && request.method === 'POST') {
    response = await handleResend({ request, url, env, store, mailer });
  } else if (url.pathname === '/admin/passes' && request.method === 'GET') {
    response = isAdmin(request, env) ? json(await listPasses(store), 200) : json({ error: 'unauthorised' }, 401);
  } else if (url.pathname === '/admin/checkin' && request.method === 'POST') {
    if (!isAdmin(request, env)) {
      response = json({ error: 'unauthorised' }, 401);
    } else {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad_json' }, 400);
      }
      const out = await checkIn(store, { code: body?.code, people: body?.people });
      response = json(out.body, out.httpStatus);
    }
  } else if (url.pathname === '/door' && request.method === 'GET') {
    // Same origin as /admin/*, so the page needs no CORS. The page holds no data
    // until the token is typed in; every call it makes is checked here.
    return new Response(DOOR_PAGE, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
        'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
      }
    });
  } else {
    response = json({ error: 'not_found' }, 404);
  }
  return withCors(response, env);
}

// Paystack calls this server-to-server, so it sends no CORS headers.
async function handleWebhook({ request, secretKey, paystack, store, tiers, meta, mailer, waitUntil }) {
  const raw = await request.text();
  const signature = request.headers.get('x-paystack-signature');
  if (!(await isValidSignature(raw, signature, secretKey))) {
    return json({ error: 'bad_signature' }, 401);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (event?.event !== 'charge.success' || !event.data?.reference) {
    return json({ received: true, ignored: true }, 200);
  }

  // Same path as /pay/verify, so the webhook and the browser can't disagree
  // and a replayed event returns the stored pass.
  const out = await verifyAndIssue({ reference: event.data.reference, paystack, store, tiers, meta });
  // 5xx makes Paystack retry; 4xx and 2xx are final answers.
  const status = out.httpStatus >= 500 ? 500 : 200;
  // The pass is issued only after the signature and amount checks. The email goes
  // after the reply to Paystack, so a slow mailer never delays it.
  if (out.body.status === 'issued') {
    const reference = event.data.reference;
    waitUntil(mailTicket({ store, reference, amountKobo: event.data.amount, ...mailer }));
  }
  return json({ received: true, outcome: out.body.status ?? out.body.error }, status);
}

// Admin only: send the ticket email again for one issued order. The mailer itself
// sends at most one email per reference and answers already_sent on a repeat.
// Locked unless ADMIN_TOKEN is set on the Worker; a wrong or missing token gets 401.
// True only when the Worker has ADMIN_TOKEN and the request carries it.
function isAdmin(request, env) {
  const adminToken = env.ADMIN_TOKEN;
  const auth = request.headers.get('authorization') || '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return Boolean(adminToken && given && constantTimeEqual(given, adminToken));
}

async function handleResend({ request, url, env, store, mailer }) {
  if (!isAdmin(request, env)) return json({ error: 'unauthorised' }, 401);

  const reference = url.searchParams.get('reference');
  if (!reference) return json({ error: 'reference_required' }, 400);
  const out = await mailTicket({ store, reference, ...mailer, force: true });
  if (out.error === 'mailer_not_configured') return json({ error: out.error }, 503);
  if (out.error === 'order_not_issued') return json({ error: out.error }, 404);
  return json(out.ok ? { ok: true, ticket_no: out.ticket_no, already_sent: out.already_sent } : { ok: false, error: out.error }, 200);
}
