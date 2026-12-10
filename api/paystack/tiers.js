// Ticket tiers for OOO 0x04: the server-side source of truth for prices.
// Confirmed by J03 (10 Dec 2026): three tickets, ₦12,500 per person.
// Prices are in kobo (NGN 1 = 100 kobo). The buyer still pays the Paystack fee on top.
// `admits` is how many people the ticket lets in. The site shows the same names and prices.
// Do not copy 0x03 tiers into this table.
export const TIERS = {
  single: { id: 'single', name: 'Single', admits: 1, amountKobo: 1250000, currency: 'NGN' },
  double: { id: 'double', name: 'Double', admits: 2, amountKobo: 2500000, currency: 'NGN' },
  group3: { id: 'group3', name: 'Group of 3', admits: 3, amountKobo: 3750000, currency: 'NGN' }
};

// The tickets sold before 10 Dec 2026. They are no longer on sale, but orders
// already made with them must still verify (webhook retries, late returns).
export const LEGACY_TIERS = {
  standard: { id: 'standard', name: 'Standard Ticket', admits: 1, amountKobo: 1500000, currency: 'NGN' },
  couple: { id: 'couple', name: 'Couple Ticket', admits: 2, amountKobo: 3000000, currency: 'NGN' }
};

export function findTier(id, tiers = TIERS) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(tiers, id) ? tiers[id] : null;
}
