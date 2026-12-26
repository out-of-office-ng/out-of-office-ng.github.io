// Ticket email: after a verified payment the Worker asks the Apps Script ticket
// mailer (ooo-ticket-mailer.gs) to send the buyer one email with a ticket number.
// Off unless the Worker has both MAILER_URL and MAILER_TOKEN (secrets, set with
// `wrangler secret put`, never in the repo). Apps Script cannot read headers, so
// the token goes in the JSON body. Apps Script answers a POST with a 302 to
// script.googleusercontent.com; fetch follows it (the default).
import { orderKey } from './orders.js';

// The mailer knows single | double | group3. Tickets sold before 10 Dec 2026
// admit the same number of people as these, so their buyers can still get an email.
const MAILER_TICKET_TYPE = { standard: 'single', couple: 'double' };
export const mailerTicketType = (tierId) => MAILER_TICKET_TYPE[tierId] ?? tierId;

// Returns { ok, ticket_no?, already_sent?, error? }. Never throws.
export async function callMailer({ mailerUrl, mailerToken, fetchImpl = fetch, order, reference, amountKobo }) {
  try {
    const res = await fetchImpl(mailerUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        token: mailerToken,
        reference,
        email: order.email,
        name: order.name,
        ticket_type: mailerTicketType(order.tierId),
        amount_kobo: amountKobo
      })
    });
    const body = await res.json().catch(() => null);
    if (body?.ok === true && typeof body.ticket_no === 'string') {
      return { ok: true, ticket_no: body.ticket_no, already_sent: body.already_sent === true };
    }
    if (body?.ok === false && typeof body.error === 'string') return { ok: false, error: body.error };
    return { ok: false, error: `mailer_bad_reply_http_${res.status}` };
  } catch {
    return { ok: false, error: 'mailer_unreachable' };
  }
}

// Calls the mailer once and records the outcome on the order in the store.
// force: true (admin resend) calls even when the order is already marked emailed.
export async function mailTicket({ store, reference, amountKobo, mailerUrl, mailerToken, fetchImpl, force = false }) {
  if (!mailerUrl || !mailerToken) return { ok: false, error: 'mailer_not_configured', skipped: true };
  const order = await store.get(orderKey(reference));
  if (!order || order.status !== 'issued') return { ok: false, error: 'order_not_issued', skipped: true };
  if (order.emailed === true && !force) return { ok: true, ticket_no: order.ticket_no, skipped: true };

  const amount = Number.isInteger(amountKobo) ? amountKobo : order.paidKobo ?? order.amountKobo;
  const out = await callMailer({ mailerUrl, mailerToken, fetchImpl, order, reference, amountKobo: amount });
  // Read again before writing, so a field saved meanwhile is kept.
  const latest = (await store.get(orderKey(reference))) ?? order;
  // paidKobo keeps the amount Paystack reported, so an admin resend sends the same figure.
  const update = out.ok
    ? { emailed: true, ticket_no: out.ticket_no, email_error: null, paidKobo: amount }
    : { emailed: false, email_error: out.error, paidKobo: amount };
  await store.put(orderKey(reference), { ...latest, ...update });
  // A paid order with no ticket email must be loud in the Worker's logs. The reference and
  // the mailer's error word only: no name, email or token.
  if (!out.ok) console.error(`ticket_email_failed reference=${reference} error=${out.error}`);
  return out;
}
