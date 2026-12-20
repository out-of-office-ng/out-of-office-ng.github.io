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
node --test api/paystack/*.test.js
```

## Go live (J03)

The code is ready. Going live is only keys, the webhook URL and the sales switch. The prices are set (see step 7).

1. **Create the order store (once):** `npx wrangler kv namespace create ORDERS`. Paste the printed `id` into `wrangler.toml` in place of `REPLACE_WITH_KV_NAMESPACE_ID`.
2. **Set the live secret key on the server:** `npx wrangler secret put PAYSTACK_SECRET_KEY`, then paste the **live** secret key (`sk_live_…`). Never commit it.
3. **Deploy the Worker:** `npx wrangler deploy`. Note its URL, e.g. `https://ooo-pay.<account>.workers.dev`. (Deploying is an outward action: do it only on J03's word.)
4. **Set the site's public key:** in the GitHub repo secret `VITE_PAYSTACK_PUBLIC_KEY`, paste the **live** public key (`pk_live_…`). Set the repo variable/secret `VITE_PAY_API_BASE` to the Worker URL from step 3, then redeploy the site.
5. **Set the webhook URL in the Paystack dashboard** (Settings → API & Webhooks): `https://ooo-pay.<account>.workers.dev/pay/webhook`.
6. **Set the origin and callback in `wrangler.toml`:** `ALLOWED_ORIGIN` = the live site origin; `PAYSTACK_CALLBACK_URL` = the live site URL. Redeploy the Worker.
7. **Prices: done.** `api/paystack/tiers.js` holds the confirmed prices: Single 1,000,000 kobo (₦10,000, admits 1), Double 2,000,000 kobo (₦20,000, admits 2), Group of 3 3,000,000 kobo (₦30,000, admits 3), confirmed by J03 on 16 Dec 2026 (kobo: ₦1 = 100). The 10 Dec prices (₦12,500 per person) stay in each tier's `pastAmountsKobo`, so an order started at them still verifies; they are never charged again. A price change needs `npx wrangler deploy` as well as the site deploy: the Worker charges, the site only shows.
8. **Flip the sales switch:** in `src/lib/sales.js`, set `SALES_MODE = 'open'` (only on J03's word). Rebuild and redeploy the site.

Before step 8, run a real test payment with a **test** key set in the same steps (`sk_test_…` / `pk_test_…`), check the pass appears, then switch to live keys.

## Ticket email (J03)

After a verified payment, the webhook asks the Apps Script ticket mailer (`ooo-ticket-mailer.gs`) to email the buyer a ticket number. The call runs after the 200 to Paystack (`ctx.waitUntil`), only for an issued pass, and only when the order is not already `emailed: true`. The outcome is saved on the order: `ticket_no` and `emailed: true`, or `emailed: false` and `email_error`. It is off until both mailer secrets are set:

1. `npx wrangler secret put MAILER_URL` (the Apps Script web app URL)
2. `npx wrangler secret put MAILER_TOKEN` (the same token saved in the script's properties)
3. `npx wrangler secret put ADMIN_TOKEN` (a long random string you make, e.g. `openssl rand -hex 32`; keep it in your password manager)

Resend one email (admin only): `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker>/admin/resend?reference=OOO_…"`. Without `ADMIN_TOKEN` on the Worker, or with a wrong token, the route answers 401.

## Door check (`/door*`)

### Paid, but no ticket email

The pass is issued by the payment check; the email is a separate step, and it can fail on its own. A failure is saved on the order (`email_error`) and logged as `ticket_email_failed reference=… error=…`.

1. Read the order (read only, sends nothing): `curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker>/admin/order?reference=<ref>"`. It answers `status`, `emailed`, `email_error`, `ticket_no`, the price and the paid amount; no buyer details.
2. Fix the cause. `amount_too_low`: the `TICKETS` prices in the Apps Script are above the price in `tiers.js` (a price cut here that was not made there). Set them to the same prices and deploy a new version of the same web app. `unauthorised`: `MAILER_TOKEN` differs from the script property. `mail_quota_reached`: wait for the Gmail daily quota.
3. Send: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker>/admin/resend?reference=<ref>"`. The mailer takes the next ticket number from its own counter and makes the QR; it sends at most one email per reference, so a repeat answers `already_sent`.

When a price changes in `tiers.js`, change `TICKETS` in the script in the same sitting.

The QR on a ticket opens `GET /door?t=<ticket>&s=<sig>` on this Worker, so the phone at the door never opens a Google URL. The page calls the two routes below, and the Worker asks the ticket mailer server-to-server with the same `MAILER_URL` and `MAILER_TOKEN` as the ticket email. The mailer's QR points here once its Script property `DOOR_URL` is set to `https://<worker>/door`.

| Route | What it does |
|---|---|
| `GET /door?t=&s=` | One self-contained page (no external assets). The same page for every ticket: it reads `t` and `s` from its own URL. |
| `POST /door/lookup` | Body `{t, s}`. Answers the ticket number, name, guests, label and whether it is used. No PIN, changes nothing. |
| `POST /door/checkin` | Body `{t, s, pin}`. The mailer checks the door PIN and marks the ticket used. |

Bad input gets 400 `bad_input` and never reaches the mailer. The Worker returns only `ok, error, message, ticket_no, name, guests, label, used`; the token and the mailer's raw reply never leave it. A mailer that is down or unreadable gets 502 `door_unavailable`, which the page shows as "not a verdict on the ticket". Every `/door*` reply carries `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer` and a CSP that allows only this page's own script, style and same-origin fetches.

**Per-IP limit.** `POST /door/checkin` allows 30 tries a minute per IP (the `DOOR_CHECKIN_LIMIT` rate-limit binding in `wrangler.toml`), on top of the mailer's lock of 10 wrong PINs per ticket. Over the limit it answers 429 `rate_limited` with `Retry-After: 60`, and the page shows SLOW DOWN. The mailer is not called. Lookups are not limited. Without the binding, or if the limiter errors, check-in carries on: the limiter never stops the door.

Files: `door.js` (routes and the relay), `door-page.js` (the page), `door-view.js` (what the page says for each reply), `door.test.js`.

Without the PIN a caller can: load the page; and, holding a ticket's own `t` and `s` (the QR), read that ticket's number, name, guests, label and used time. The Worker does not rate-limit, so each call costs one Apps Script run; PIN guessing is stopped by the mailer's lock.

## Open decisions (TODO)

- Host and account for the Worker, and the live site origin.
- Order store: KV is chosen (see `worker.js`). It is not atomic; a Durable Object or D1 is the fix if sales get busy.
- Tier inclusions (perks copy), refund and transfer policy: owner decisions. Prices are confirmed.
