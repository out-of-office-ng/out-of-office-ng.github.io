# Paystack server (`/pay/*`)

The site is static (GitHub Pages). Money and passes go through this small server, which holds the **secret** key. The browser only ever sees the public key and the answers from `/pay/*`.

| Route | What it does |
|---|---|
| `POST /pay/init` | Takes `{tierId, name, email}`. Looks up the price in `tiers.js`, calls Paystack `initialize`, saves a pending order, returns `authorization_url`. Refuses (409) if a tier amount is `null` (a tier not on sale), so a missing price can never charge a guess. |
| `GET /pay/verify?reference=` | Calls Paystack `verify`. Issues the pass only when status is `success` and amount and currency match the order and the tier. A replayed reference returns the same pass. |
| `POST /pay/webhook` | Paystack server-to-server. Checks `x-paystack-signature` (HMAC-SHA512 of the raw body with the secret key), then handles `charge.success` through the same path as `/pay/verify`. Idempotent. |

Files: `handler.js` (routes, host-agnostic `handle(request, env, deps)`), `worker.js` (Cloudflare entry), `orders.js` (the money logic), `tiers.js` (prices: Standard Ticket ₦15,000, Couple Ticket ₦30,000, confirmed by J03 on 2 Dec 2026), `paystack-api.js`, `signature.js`, `store.js`, `paystack.test.js` (mocked; no network, no keys).

## Test

```
node --test api/paystack/paystack.test.js
```

## Go live (J03)

The code is ready. Going live is only keys, the webhook URL and the sales switch. The prices are set (see step 7).

1. **Create the order store (once):** `npx wrangler kv namespace create ORDERS`. Paste the printed `id` into `wrangler.toml` in place of `REPLACE_WITH_KV_NAMESPACE_ID`.
2. **Set the live secret key on the server:** `npx wrangler secret put PAYSTACK_SECRET_KEY`, then paste the **live** secret key (`sk_live_…`). Never commit it.
3. **Deploy the Worker:** `npx wrangler deploy`. Note its URL, e.g. `https://ooo-pay.<account>.workers.dev`. (Deploying is an outward action: do it only on J03's word.)
4. **Set the site's public key:** in the GitHub repo secret `VITE_PAYSTACK_PUBLIC_KEY`, paste the **live** public key (`pk_live_…`). Set the repo variable/secret `VITE_PAY_API_BASE` to the Worker URL from step 3, then redeploy the site.
5. **Set the webhook URL in the Paystack dashboard** (Settings → API & Webhooks): `https://ooo-pay.<account>.workers.dev/pay/webhook`.
6. **Set the origin and callback in `wrangler.toml`:** `ALLOWED_ORIGIN` = the live site origin; `PAYSTACK_CALLBACK_URL` = the live site URL. Redeploy the Worker.
7. **Prices: done.** `api/paystack/tiers.js` already holds the confirmed prices: Single 1,250,000 kobo (₦12,500, admits 1), Double 2,500,000 kobo (₦25,000, admits 2), Group of 3 3,750,000 kobo (₦37,500, admits 3), confirmed by J03 on 10 Dec 2026 (kobo: ₦1 = 100). They replace Standard ₦15,000 and Couple ₦30,000 (2 Dec 2026), which stay in `LEGACY_TIERS` only so orders already made with them still verify. Change them only on J03's word, and never copy 0x03 values.
8. **Flip the sales switch:** in `src/lib/sales.js`, set `SALES_MODE = 'open'` (only on J03's word). Rebuild and redeploy the site.

Before step 8, run a real test payment with a **test** key set in the same steps (`sk_test_…` / `pk_test_…`), check the pass appears, then switch to live keys.

## Ticket email (J03)

After a verified payment, the webhook asks the Apps Script ticket mailer (`ooo-ticket-mailer.gs`) to email the buyer a ticket number. The call runs after the 200 to Paystack (`ctx.waitUntil`), only for an issued pass, and only when the order is not already `emailed: true`. The outcome is saved on the order: `ticket_no` and `emailed: true`, or `emailed: false` and `email_error`. It is off until both mailer secrets are set:

1. `npx wrangler secret put MAILER_URL` (the Apps Script web app URL)
2. `npx wrangler secret put MAILER_TOKEN` (the same token saved in the script's properties)
3. `npx wrangler secret put ADMIN_TOKEN` (a long random string you make, e.g. `openssl rand -hex 32`; keep it in your password manager)

Resend one email (admin only): `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker>/admin/resend?reference=OOO_…"`. Without `ADMIN_TOKEN` on the Worker, or with a wrong token, the route answers 401.

## Door check-in (J03)

Open `https://<worker>/door` on a phone at the door and type the `ADMIN_TOKEN` (the same one as `/admin/resend`). The token stays in that browser tab only; **Lock** forgets it.

- The page lists every paid pass: name, ticket, pass code and how many are in (e.g. `1/3`). No emails or payment details.
- **Let in** checks in everyone on the pass. A pass can never let in more people than its ticket admits (Single 1, Double 2, Group of 3 3; old Standard 1, Couple 2). A second try says *Already let in*.
- Type or paste a pass code (`OOO-LOS-123456`) to let someone in without scrolling, or search by name or code.
- API behind it, admin only: `GET /admin/passes`, `POST /admin/checkin` with `{"code": "OOO-LOS-123456", "people": 2}` (`people` is optional: everyone left).
- KV is not atomic: two phones checking in the same pass at the same instant could both succeed. Use one phone per door.

## Open decisions (TODO)

- Host and account for the Worker, and the live site origin.
- Order store: KV is chosen (see `worker.js`). It is not atomic; a Durable Object or D1 is the fix if sales get busy.
- Tier inclusions (perks copy), refund and transfer policy: owner decisions. Prices are confirmed.
