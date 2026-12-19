// The "You're in" screen after payment: helpers with no DOM, so they can be tested.
import { NEXT_EVENT } from './sales.js';

const TICKETS = {
  single: { label: 'Single', admits: 1 },
  double: { label: 'Double', admits: 2 },
  group3: { label: 'Group of 3', admits: 3 },
  // Sold before 10 Dec 2026; shown with the same artwork as the ticket that admits as many.
  standard: { label: 'Standard', admits: 1, art: 'single' },
  couple: { label: 'Couple', admits: 2, art: 'double' }
};

// OOO_<ticket>_<24 hex>, the reference initPayment makes.
export function ticketFromRef(ref) {
  const m = /^OOO_([a-z0-9]+)_[0-9a-f]{24}$/.exec(typeof ref === 'string' ? ref : '');
  const id = m && Object.hasOwn(TICKETS, m[1]) ? m[1] : null;
  if (!id) return null;
  const t = TICKETS[id];
  return { id, label: t.label, admits: t.admits, art: t.art ?? id };
}

export function firstName(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0];
  return first || 'friend';
}

export function directionsUrl(address = NEXT_EVENT.venueFull) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export const SHARE_URL = 'https://out-of-office-ng.github.io/#/pass';

export function shareText() {
  return `I'm going to Open Canvas Movie Night by Out of Office: Sun 20 Dec, 4PM, ${NEXT_EVENT.venueShort}. Get a ticket:`;
}

// Escapes text for an iCalendar property value (RFC 5545 3.3.11).
const icsEscape = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Sun 20 Dec 2026, 4PM to 9PM Lagos time (UTC+1) = 15:00 to 20:00 UTC; doors open at 3PM.
export function icsText({ code = '', now = new Date() } = {}) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Out of Office//OOO 0x04//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:ooo-0x04-${code || 'pass'}@out-of-office-ng.github.io`,
    `DTSTAMP:${stamp}`,
    'DTSTART:20261220T150000Z',
    'DTEND:20261220T200000Z',
    `SUMMARY:${icsEscape('Open Canvas Movie Night · Out of Office')}`,
    `LOCATION:${icsEscape(NEXT_EVENT.venueFull)}`,
    `DESCRIPTION:${icsEscape(`Doors open at 3PM. Painting starts at 4:30PM. The movie starts at 6:30PM. Show your ticket email at the door.${code ? ` Pass ${code}.` : ''}`)}`,
    'URL:https://out-of-office-ng.github.io/',
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
}
