// Ticket sales switch — the one place that decides whether the site can take
// money. Every "claim a pass" entry point (header OOO PASS, boarding-pass
// CTA, sticky mobile bar, ⌘K) opens RsvpDrawer, and RsvpDrawer reads this.
//
//   'closed'   (now)  — OOO 0x03 is over and 0x04 has no date, venue or tiers
//                       yet. No checkout, nothing to pay.
//   'waitlist' (next) — free name + email sign-up for 20 December 2026. Needs a form
//                       service chosen by the owner; not built yet.
//   'open'            — real 0x04 tiers through Paystack. Swap the TIERS in
//                       Tickets/RsvpDrawer for 0x04's before flipping this.
//   'ended'    (now)  — 0x04 (20 December 2026) is over. No checkout; the pages speak of
//                       it in the past and say no new date is announced. The payment
//                       server refuses new orders by itself (SALES_END in tiers.js).
export const SALES_MODE = 'ended';
export const SALES_ENDED = SALES_MODE === 'ended';
export const NEXT_DATE = "The next date hasn't been announced yet.";

export const NEXT_EVENT = {
  code: 'OOO 0x04',
  when: 'Sunday 20 December 2026, 4PM',
  day: 'Sunday 20 December 2026',
  venueShort: '3 Gray Close, Sabo, Yaba',
  venueFull: '3 Gray Close, off St. Agnes Close, by Birrel Avenue, Herbert Macaulay Way, Sabo, Yaba, Lagos',
  detail: '3 Gray Close, off St. Agnes Close, by Birrel Avenue, Herbert Macaulay Way, Sabo, Yaba, Lagos.',
};
