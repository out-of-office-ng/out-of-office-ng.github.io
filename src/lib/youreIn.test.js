// Run: node --test src/lib/youreIn.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticketFromRef, firstName, directionsUrl, icsText, shareText, SHARE_URL } from './youreIn.js';

const hex = '3aae53b5cd70b43f4e64b8bc';

test('the ticket comes from the payment reference', () => {
  assert.deepEqual(ticketFromRef(`OOO_double_${hex}`), { id: 'double', label: 'Double', admits: 2, art: 'double' });
  assert.deepEqual(ticketFromRef(`OOO_group3_${hex}`), { id: 'group3', label: 'Group of 3', admits: 3, art: 'group3' });
  assert.deepEqual(ticketFromRef(`OOO_couple_${hex}`), { id: 'couple', label: 'Couple', admits: 2, art: 'double' });
  for (const bad of ['', null, `OOO_vip_${hex}`, `OOO___proto___${hex}`, `OOO_single_123`, 42]) assert.equal(ticketFromRef(bad), null);
});

test('first name, with a fallback', () => {
  assert.equal(firstName('  Tolu  Adeyemi '), 'Tolu');
  assert.equal(firstName(''), 'friend');
  assert.equal(firstName(undefined), 'friend');
});

test('directions go to the full venue address', () => {
  const url = directionsUrl();
  assert.match(url, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  assert.match(decodeURIComponent(url), /3 Gray Close, off St\. Agnes Close, by Birrel Avenue, Herbert Macaulay Way, Sabo, Yaba, Lagos/);
});

test('the calendar file is Sun 20 Dec 2026, 4PM to 9PM Lagos time', () => {
  const ics = icsText({ code: 'OOO-LOS-123456', now: new Date('2026-12-10T20:00:00Z') });
  assert.match(ics, /DTSTART:20261220T150000Z\r\n/);
  assert.match(ics, /DTEND:20261220T200000Z\r\n/);
  assert.match(ics, /DTSTAMP:20261210T200000Z\r\n/);
  assert.match(ics, /UID:ooo-0x04-OOO-LOS-123456@/);
  assert.match(ics, /LOCATION:3 Gray Close\\, off St\. Agnes Close/);
  assert.match(ics, /DESCRIPTION:Doors open at 3PM\. Painting starts at 4:30PM\. The movie starts at 6:30PM\./);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
});

test('the share text and link point friends to the tickets', () => {
  assert.match(shareText(), /Sun 20 Dec, 4PM, 3 Gray Close, Sabo, Yaba\. Get a ticket:$/);
  assert.doesNotMatch(shareText(), /30 seats/);
  assert.equal(SHARE_URL, 'https://out-of-office-ng.github.io/#/pass');
});
