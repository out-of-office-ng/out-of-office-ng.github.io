// Run: node --test mailer/ticket-email.test.js
// Loads the Apps Script file in a sandbox (it is plain JavaScript) and checks the email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('./ticket-email.gs', import.meta.url), 'utf8'), sandbox);
const { ticketEmailHtml, ticketEmailText, ticketEmailSubject } = sandbox.module.exports;

test('the email carries the buyer, ticket number, ticket and admits', () => {
  const html = ticketEmailHtml({ name: 'Ada Obi', ticket_no: 'OC-007', ticket_type: 'group3' });
  for (const s of ['Ada Obi', 'TICKET NO. OC-007', 'ADMIT THREE', 'GROUP OF 3', 'SUN 20 DEC', '5PM', '3 Gray Close', 'You<br>got<br>the<br><i>ticket</i>', '#/pass']) assert.ok(html.includes(s), s);
  for (const s of ['19 DEC', '19 Dec', '6PM', 'Lekki', 'LEKKI', 'GUEST NAME', '0001']) assert.equal(html.includes(s), false, `stale design text: ${s}`);
});

test('admits follow the ticket type, old ids included', () => {
  assert.match(ticketEmailHtml({ name: 'A', ticket_no: 'OC-1', ticket_type: 'single' }), /ADMIT ONE/);
  assert.match(ticketEmailHtml({ name: 'A', ticket_no: 'OC-1', ticket_type: 'double' }), /ADMIT TWO/);
  assert.match(ticketEmailHtml({ name: 'A', ticket_no: 'OC-1', ticket_type: 'couple' }), /ADMIT TWO/);
  assert.match(ticketEmailHtml({ name: 'A', ticket_no: 'OC-1', ticket_type: 'standard' }), /ADMIT ONE/);
});

test('a name with HTML in it is escaped', () => {
  const html = ticketEmailHtml({ name: '<img src=x onerror=alert(1)>', ticket_no: '<b>1</b>', ticket_type: 'single' });
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('<b>1'), false);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('plain-text copy and subject', () => {
  const text = ticketEmailText({ name: 'Ada Obi', ticket_no: 'OC-007', ticket_type: 'double' });
  for (const s of ['Ticket no.: OC-007', 'Double (admits 2)', 'Sunday 20 December 2026, 5PM', 'Herbert Macaulay Way', 'Show this email at the door']) assert.ok(text.includes(s), s);
  assert.equal(ticketEmailSubject({ ticket_no: 'OC-007' }), 'You got the ticket: Open Canvas, Sun 20 Dec (OC-007)');
});

test('no outside files: no images, scripts or remote styles', () => {
  const html = ticketEmailHtml({ name: 'A', ticket_no: 'OC-1', ticket_type: 'single' });
  assert.equal(/<img|<script|<link|url\(/i.test(html), false);
});
