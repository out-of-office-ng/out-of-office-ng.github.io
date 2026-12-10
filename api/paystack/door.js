// Door check-in for the event. Admin only (ADMIN_TOKEN, checked in handler.js).
// A pass admits as many people as its ticket (Single 1, Double 2, Group of 3 3).
// `admitted` on the order counts the people let in so far, so a pass cannot let
// in more people than it paid for. KV is not atomic: two phones checking in the
// same pass at the same instant could both succeed. Acceptable for one door.
import { TIERS, LEGACY_TIERS, findTier } from './tiers.js';
import { orderKey } from './orders.js';

const ORDER_PREFIX = 'order:';

export function admitsOf(order) {
  if (Number.isInteger(order.admits) && order.admits > 0) return order.admits;
  return (findTier(order.tierId, TIERS) ?? findTier(order.tierId, LEGACY_TIERS))?.admits ?? 1;
}

// What the door sees: no email or payment details.
function doorRow(order) {
  return {
    code: order.pass.code,
    name: order.name,
    ticket: order.tierName,
    admits: admitsOf(order),
    admitted: Number.isInteger(order.admitted) ? order.admitted : 0,
    lastCheckInAt: order.lastCheckInAt ?? null
  };
}

async function issuedOrders(store) {
  const keys = await store.list(ORDER_PREFIX);
  const orders = await Promise.all(keys.map((k) => store.get(k)));
  return orders.filter((o) => o && o.status === 'issued' && o.pass?.code);
}

export async function listPasses(store) {
  const rows = (await issuedOrders(store)).map(doorRow);
  rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }));
  const totals = rows.reduce((t, r) => ({ passes: t.passes + 1, people: t.people + r.admits, admitted: t.admitted + r.admitted }), { passes: 0, people: 0, admitted: 0 });
  return { totals, passes: rows };
}

const CODE_RE = /^OOO-LOS-\d{6}$/;

// Returns { httpStatus, body }. people defaults to everyone not yet let in.
export async function checkIn(store, { code, people, now = new Date() }) {
  const wanted = typeof code === 'string' ? code.trim().toUpperCase() : '';
  if (!CODE_RE.test(wanted)) return { httpStatus: 400, body: { error: 'bad_code' } };
  const order = (await issuedOrders(store)).find((o) => o.pass.code === wanted);
  if (!order) return { httpStatus: 404, body: { error: 'unknown_code' } };

  const row = doorRow(order);
  const remaining = row.admits - row.admitted;
  if (remaining <= 0) return { httpStatus: 409, body: { error: 'already_checked_in', pass: row } };
  const count = people === undefined || people === null ? remaining : people;
  if (!Number.isInteger(count) || count < 1) return { httpStatus: 400, body: { error: 'bad_people' } };
  if (count > remaining) return { httpStatus: 409, body: { error: 'too_many_people', remaining, pass: row } };

  const updated = { ...order, admitted: row.admitted + count, lastCheckInAt: now.toISOString() };
  await store.put(orderKey(order.reference), updated);
  return { httpStatus: 200, body: { ok: true, let_in: count, pass: doorRow(updated) } };
}
