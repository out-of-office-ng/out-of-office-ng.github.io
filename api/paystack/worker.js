// Cloudflare Worker entry (the default wrapper around handle()).
// Bindings: ORDERS (KV namespace, the order store) and the secret PAYSTACK_SECRET_KEY.
// Optional secrets: MAILER_URL and MAILER_TOKEN (ticket email), ADMIN_TOKEN (/admin/resend).
// See wrangler.toml and the "Go live" section in api/paystack/README.md.
import { handle } from './handler.js';

// Cloudflare KV: values are strings, so store JSON. KV is not atomic: two
// verifies at the same instant could both issue. Acceptable at this volume;
// revisit (Durable Object or D1) if sales get busy.
function kvStore(kv) {
  return {
    async get(key) {
      const raw = await kv.get(key);
      return raw === null ? null : JSON.parse(raw);
    },
    async put(key, value) {
      await kv.put(key, JSON.stringify(value));
    },
    // All keys under a prefix (KV pages them, up to 1000 a page).
    async list(prefix = '') {
      const keys = [];
      let cursor;
      do {
        const page = await kv.list({ prefix, cursor });
        keys.push(...page.keys.map((k) => k.name));
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return keys;
    }
  };
}

export default {
  fetch(request, env, ctx) {
    const store = env.ORDERS ? kvStore(env.ORDERS) : undefined;
    // ctx.waitUntil keeps the ticket email running after the reply to Paystack.
    const deps = ctx?.waitUntil ? { waitUntil: (p) => ctx.waitUntil(p) } : {};
    return handle(request, { ...env, ORDERS: store }, deps);
  }
};
