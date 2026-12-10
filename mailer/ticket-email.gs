// OOO 0x04 ticket email, after the Canva design "You got the ticket"
// (OOO · Open Canvas Movie Night · FLYERS, page 17).
//
// Paste this file into the ooo-ticket-mailer Apps Script project as a new file
// (ticket-email.gs). Then, where the script sends the email, use:
//
//   const t = { name, ticket_no, ticket_type };
//   MailApp.sendEmail({
//     to: email,
//     subject: ticketEmailSubject(t),
//     body: ticketEmailText(t),        // plain-text copy for mail apps without HTML
//     htmlBody: ticketEmailHtml(t),
//     name: 'Out of Office'
//   });
//
// (GmailApp.sendEmail(email, subject, body, { htmlBody, name }) works the same.)
//
// The design is rebuilt in HTML tables with inline styles, so the buyer's real
// name and ticket number are live text and it shows in Gmail, Apple Mail and
// Outlook. No images, no outside files. Buyer names are escaped.
// Plain JavaScript: runs in Apps Script (V8) and in Node for the preview check.

var TICKET_EVENT = {
  code: 'Event 0x04',
  title: 'Open Canvas',
  tagline: 'An indie movie night and painting experience',
  dateShort: 'SUN 20 DEC',
  time: '5PM',
  dateLong: 'Sunday 20 December 2026, 5PM',
  venueShort: '3 Gray Close, Sabo, Yaba',
  venueFull: '3 Gray Close, off St. Agnes Close, by Birrel Avenue, Herbert Macaulay Way, Sabo, Yaba, Lagos',
  site: 'https://out-of-office-ng.github.io/',
  passLink: 'https://out-of-office-ng.github.io/#/pass',
  instagram: 'https://www.instagram.com/outofoffice_ng/',
  instagramHandle: '@outofoffice_ng'
};

// single | double | group3 (old standard | couple map to the same people count).
var TICKET_TYPES = {
  single: { label: 'Single', admits: 1 },
  double: { label: 'Double', admits: 2 },
  group3: { label: 'Group of 3', admits: 3 },
  standard: { label: 'Single', admits: 1 },
  couple: { label: 'Double', admits: 2 }
};

var ADMIT_WORDS = { 1: 'ADMIT ONE', 2: 'ADMIT TWO', 3: 'ADMIT THREE' };

function ticketTypeOf_(type) {
  return TICKET_TYPES[type] || { label: 'Ticket', admits: 1 };
}

function escapeHtml_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ticketEmailSubject(t) {
  return 'You got the ticket: Open Canvas, Sun 20 Dec (' + String(t.ticket_no || '') + ')';
}

function ticketEmailText(t) {
  var type = ticketTypeOf_(t.ticket_type);
  var e = TICKET_EVENT;
  return [
    'You got the ticket.',
    '',
    'Hi ' + (t.name || 'there') + ',',
    '',
    'Your ticket for Out of Office ' + e.code.replace('Event ', '') + ': ' + e.title + ' Movie Night.',
    '',
    'Ticket no.: ' + (t.ticket_no || ''),
    'Ticket: ' + type.label + ' (admits ' + type.admits + ')',
    'Name: ' + (t.name || ''),
    'When: ' + e.dateLong,
    'Where: ' + e.venueFull,
    '',
    'Show this email at the door. The ticket number is checked there.',
    '',
    'Passes are not refundable. To pass yours to a friend, tell us their name before the event on Instagram, ' + e.instagramHandle + '.',
    '',
    'Bring a friend: ' + e.passLink,
    '',
    'Out of Office'
  ].join('\n');
}

function ticketEmailHtml(t) {
  var type = ticketTypeOf_(t.ticket_type);
  var e = TICKET_EVENT;
  var name = escapeHtml_(t.name || 'Guest');
  var ticketNo = escapeHtml_(t.ticket_no || '');
  var admit = ADMIT_WORDS[type.admits] || 'ADMIT ' + type.admits;

  var ink = '#f4f1ea';
  var dim = '#bdb8ad';
  var line = '#8a857c';
  var bg = '#1b1b1b';
  var yellow = '#e5e33b';
  var serif = "'Playfair Display', 'Bodoni 72', Didot, Georgia, 'Times New Roman', serif";
  var sans = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  var mono = "'Courier New', Courier, monospace";

  var cell = 'border:1px solid ' + line + ';padding:14px 8px;text-align:center;font-family:' + serif + ';font-size:15px;color:' + ink + ';';

  return '' +
'<!doctype html><html lang="en"><head><meta charset="utf-8">' +
'<meta name="viewport" content="width=device-width, initial-scale=1">' +
'<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light">' +
'<title>You got the ticket</title></head>' +
'<body style="margin:0;padding:0;background:' + bg + ';">' +
'<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Ticket ' + ticketNo + ' · ' + escapeHtml_(type.label) + ' · ' + e.dateShort + ', ' + e.time + ' · ' + escapeHtml_(e.venueShort) + '</div>' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' + bg + ';">' +
'<tr><td align="center" style="padding:32px 12px;">' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">' +

// Header row: Out of Office | Event 0x04 | Open Canvas
'<tr><td style="padding:0 0 14px 0;">' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>' +
'<td width="33%" style="' + cell + '">Out of Office</td>' +
'<td width="34%" style="' + cell + '">' + e.code + '</td>' +
'<td width="33%" style="' + cell + '">' + e.title + ' <span style="color:' + yellow + ';">&#10033;</span></td>' +
'</tr></table></td></tr>' +

// Framed panel: "You got the ticket"
'<tr><td style="border:1px solid ' + line + ';padding:28px 24px 30px 24px;">' +
'<div style="font-family:' + serif + ';color:' + ink + ';font-size:64px;line-height:0.95;letter-spacing:-1px;">You<br>got<br>the<br><i>ticket</i><span style="color:' + yellow + ';font-style:normal;font-size:40px;">&nbsp;&#10033;</span></div>' +

// The yellow ticket
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;background:' + yellow + ';border-radius:6px;">' +
'<tr>' +
'<td width="44" style="border-right:2px dashed #1b1b1b;padding:10px 0;text-align:center;font-family:' + mono + ';font-weight:bold;font-size:13px;color:#1b1b1b;">&#9679;<br><br>&#9679;</td>' +
'<td style="padding:18px 18px 16px 18px;font-family:' + mono + ';color:#1b1b1b;">' +
'<div style="font-size:13px;font-weight:bold;letter-spacing:2px;">' + admit + ' &middot; ' + escapeHtml_(type.label.toUpperCase()) + '</div>' +
'<div style="font-size:22px;font-weight:bold;line-height:1.25;margin:8px 0 8px 0;word-break:break-word;">' + name + '</div>' +
'<div style="font-size:14px;font-weight:bold;letter-spacing:1px;">' + e.dateShort + ' &middot; ' + e.time + '</div>' +
'<div style="font-size:13px;margin-top:2px;">' + escapeHtml_(e.venueShort.toUpperCase()) + '</div>' +
'<div style="font-size:15px;font-weight:bold;letter-spacing:1px;margin-top:12px;">TICKET NO. ' + ticketNo + '</div>' +
'</td>' +
'<td width="44" style="border-left:2px dashed #1b1b1b;padding:10px 0;text-align:center;font-family:' + mono + ';font-weight:bold;font-size:13px;color:#1b1b1b;">&#9679;<br><br>&#9679;</td>' +
'</tr></table>' +
'</td></tr>' +

// Boxed footer line, as in the design
'<tr><td style="padding:14px 0 0 0;">' +
'<div style="border:1px solid ' + line + ';padding:12px 14px;font-family:' + sans + ';font-size:12px;line-height:1.55;letter-spacing:0.4px;color:' + ink + ';text-transform:uppercase;">' +
'Show this ticket at the door. Open Canvas Movie Night is an indie movie night and painting experience by Out of Office, celebrating the art of creating and the art of storytelling. ' +
e.dateLong.replace('Sunday', 'Sun').replace(' 2026', '') + ', ' + escapeHtml_(e.venueShort) + ', Lagos.' +
'</div></td></tr>' +

// Details
'<tr><td style="padding:22px 4px 0 4px;font-family:' + sans + ';font-size:15px;line-height:1.6;color:' + ink + ';">' +
'<p style="margin:0 0 12px 0;">Hi ' + name + ', your ' + escapeHtml_(type.label) + ' ticket admits ' + type.admits + (type.admits === 1 ? ' person' : ' people') + '.</p>' +
'<p style="margin:0 0 4px 0;color:' + dim + ';font-size:13px;text-transform:uppercase;letter-spacing:1px;">When</p>' +
'<p style="margin:0 0 12px 0;">' + e.dateLong + '</p>' +
'<p style="margin:0 0 4px 0;color:' + dim + ';font-size:13px;text-transform:uppercase;letter-spacing:1px;">Where</p>' +
'<p style="margin:0 0 12px 0;">' + escapeHtml_(e.venueFull) + '</p>' +
'<p style="margin:0 0 12px 0;color:' + dim + ';font-size:13px;">Passes are not refundable. To pass yours to a friend, tell us their name before the event on Instagram, <a href="' + e.instagram + '" style="color:' + yellow + ';">' + e.instagramHandle + '</a>.</p>' +
'<p style="margin:18px 0 0 0;"><a href="' + e.passLink + '" style="display:inline-block;background:' + yellow + ';color:#1b1b1b;font-family:' + mono + ';font-weight:bold;font-size:14px;letter-spacing:1px;text-decoration:none;padding:12px 18px;border-radius:4px;">BRING A FRIEND &rarr;</a></p>' +
'</td></tr>' +

'<tr><td style="padding:28px 4px 0 4px;font-family:' + serif + ';font-size:14px;color:' + dim + ';">Out of Office &middot; <a href="' + e.site + '" style="color:' + dim + ';">out-of-office-ng.github.io</a></td></tr>' +
'</table></td></tr></table></body></html>';
}

// Lets Node load this file for the preview check; Apps Script has no `module`.
if (typeof module !== 'undefined') {
  module.exports = { ticketEmailHtml: ticketEmailHtml, ticketEmailText: ticketEmailText, ticketEmailSubject: ticketEmailSubject, TICKET_EVENT: TICKET_EVENT };
}
