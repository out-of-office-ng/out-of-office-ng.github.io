// Ticket tiers for OOO 0x04: the server-side source of truth for prices.
// Confirmed by J03 (16 Dec 2026): three tickets, ₦10,000 per person (was ₦12,500 from 10 Dec).
// Prices are in kobo (NGN 1 = 100 kobo). The buyer still pays the Paystack fee on top.
// `admits` is how many people the ticket lets in. The site shows the same names and prices.
// Do not copy 0x03 tiers into this table.
// SALES_END: the end of the event (9PM Lagos). From then on /pay/init refuses new orders, whatever
// the page says (an old tab, a saved link). Orders already paid still verify. Move it for the next event.
export const SALES_END = Date.parse('2026-12-20T21:00:00+01:00');
export const TIERS = {
// `pastAmountsKobo`: earlier prices of the same ticket. Never charged again, but an
// order started at one of them (checkout open during a price change, a webhook retry)
// must still verify at the price its order recorded.
  single: { id: 'single', name: 'Single', admits: 1, amountKobo: 1000000, pastAmountsKobo: [1250000], currency: 'NGN' },
  double: { id: 'double', name: 'Double', admits: 2, amountKobo: 2000000, pastAmountsKobo: [2500000], currency: 'NGN' },
  group3: { id: 'group3', name: 'Group of 3', admits: 3, amountKobo: 3000000, pastAmountsKobo: [3750000], currency: 'NGN' }
};

// The tickets sold before 10 Dec 2026. They are no longer on sale, but orders
// already made with them must still verify (webhook retries, late returns).
export const LEGACY_TIERS = {
  standard: { id: 'standard', name: 'Standard Ticket', admits: 1, amountKobo: 1500000, currency: 'NGN' },
  couple: { id: 'couple', name: 'Couple Ticket', admits: 2, amountKobo: 3000000, currency: 'NGN' }
};

// True when `amount` is this tier's price now or one of its past prices.
export function isTierPrice(tier, amount) {
  if (!tier || !Number.isInteger(amount)) return false;
  return amount === tier.amountKobo || (Array.isArray(tier.pastAmountsKobo) && tier.pastAmountsKobo.includes(amount));
}

export function findTier(id, tiers = TIERS) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(tiers, id) ? tiers[id] : null;
}
