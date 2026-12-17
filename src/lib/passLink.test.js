// Run: node --test src/lib/passLink.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePassLink, passLinkAction } from './passLink.js';

test('query before hash: /?tier=single#pass', () => {
  assert.deepEqual(parsePassLink('#pass', '?tier=single'), { tier: 'single' });
  assert.deepEqual(parsePassLink('#pass', '?tier=double'), { tier: 'double' });
  assert.deepEqual(parsePassLink('#pass', '?tier=group3'), { tier: 'group3' });
});

test('query inside the hash: /#pass?tier=double', () => {
  assert.deepEqual(parsePassLink('#pass?tier=double', ''), { tier: 'double' });
});

test('old links map to the new tickets: standard -> single, couple -> double', () => {
  assert.deepEqual(parsePassLink('#pass', '?tier=standard'), { tier: 'single' });
  assert.deepEqual(parsePassLink('#pass', '?tier=couple'), { tier: 'double' });
  assert.deepEqual(parsePassLink('#pass?tier=couple', ''), { tier: 'double' });
  assert.deepEqual(parsePassLink('#pass?tier=hasOwnProperty', ''), { tier: null });
});

test('plain #pass has no tier', () => {
  assert.deepEqual(parsePassLink('#pass', ''), { tier: null });
});

test('unknown or empty tier means no preselection', () => {
  assert.deepEqual(parsePassLink('#pass', '?tier=vip'), { tier: null });
  assert.deepEqual(parsePassLink('#pass?tier=', ''), { tier: null });
  assert.deepEqual(parsePassLink('#pass?tier=__proto__', ''), { tier: null });
  assert.deepEqual(parsePassLink('#pass?tier=Single', ''), { tier: null }, 'tier ids are exact');
});

test('a valid tier in the hash wins; a bad hash tier falls back to the query', () => {
  assert.deepEqual(parsePassLink('#pass?tier=double', '?tier=single'), { tier: 'double' });
  assert.deepEqual(parsePassLink('#pass?tier=vip', '?tier=group3'), { tier: 'group3' });
});

test('other hashes are not pass links', () => {
  assert.equal(parsePassLink('#/', ''), null);
  assert.equal(parsePassLink('#/trail', '?tier=standard'), null);
  assert.equal(parsePassLink('#passes', ''), null, 'the existing section id is not the deep link');
  assert.equal(parsePassLink('', ''), null);
});

test('open sales: the link scrolls to the strip with the tier to preselect; it never opens the sheet', () => {
  assert.deepEqual(passLinkAction({ tier: 'double' }, true), { scroll: true, openSheet: false, tier: 'double' });
  assert.deepEqual(passLinkAction({ tier: null }, true), { scroll: true, openSheet: false, tier: null });
});

test('closed sales: the link scrolls to the closed state and never opens the sheet', () => {
  assert.deepEqual(passLinkAction({ tier: 'couple' }, false), { scroll: true, openSheet: false, tier: null });
  assert.deepEqual(passLinkAction({ tier: 'standard' }, false), { scroll: true, openSheet: false, tier: null });
});

test('no link, no action', () => {
  assert.equal(passLinkAction(null, true), null);
  assert.equal(passLinkAction(null, false), null);
});

test('#/pass (the email link) works like #pass, with or without a tier', () => {
  assert.deepEqual(parsePassLink('#/pass', ''), { tier: null });
  assert.deepEqual(parsePassLink('#/pass/', ''), { tier: null });
  assert.deepEqual(parsePassLink('#/pass?tier=group3', ''), { tier: 'group3' });
  assert.deepEqual(parsePassLink('#/pass', '?tier=double'), { tier: 'double' });
  assert.deepEqual(parsePassLink('#/pass?tier=couple', ''), { tier: 'double' });
  assert.equal(parsePassLink('#/passes', ''), null);
  assert.equal(parsePassLink('#/about', ''), null);
});

// Broken ticket links (15 Dec 2026): repairPassUrl.
import { repairPassUrl, repairStartUrl } from './passLink.js';

test('repair: /?tier=standard opens #/pass with single, tier dropped from the URL', () => {
  assert.deepEqual(repairPassUrl('?tier=standard', ''), { search: '', hash: '#/pass', tier: 'single', changed: true });
});

test('repair: an encoded # (Instagram bio) is split off: ?tier=standard%23pass', () => {
  assert.deepEqual(repairPassUrl('?tier=standard%23pass', ''), { search: '', hash: '#/pass', tier: 'single', changed: true });
});

test('repair: utm tags are kept and the encoded #/pass becomes the hash', () => {
  assert.deepEqual(repairPassUrl('?utm_source=instagram&utm_medium=bio&utm_campaign=0x04%23/pass', ''),
    { search: '?utm_source=instagram&utm_medium=bio&utm_campaign=0x04', hash: '#/pass', tier: null, changed: true });
});

test('repair: a clean ?utm…#/pass link needs no change', () => {
  assert.equal(repairPassUrl('?utm_source=instagram&utm_medium=bio&utm_campaign=0x04', '#/pass'), null);
  assert.equal(repairPassUrl('', '#/pass'), null);
});

test('repair: tier names single, double, group (group3), standard; unknown tiers open with no preselection', () => {
  assert.equal(repairPassUrl('?tier=double', '').tier, 'double');
  assert.equal(repairPassUrl('?tier=group', '').tier, 'group3');
  assert.equal(repairPassUrl('?tier=group3', '').tier, 'group3');
  assert.equal(repairPassUrl('?tier=couple', '').tier, 'double');
  assert.deepEqual(repairPassUrl('?tier=bogus', ''), { search: '', hash: '#/pass', tier: null, changed: true });
});

test('repair: non-utm params other than tier are dropped from a pass link; utm_term and utm_id are kept', () => {
  assert.equal(repairPassUrl('?tier=single&fbclid=x&utm_term=a&utm_id=7', '').search, '?utm_term=a&utm_id=7');
});

test('repair: the homepage and the Paystack return are never touched', () => {
  assert.equal(repairPassUrl('', ''), null);
  assert.equal(repairPassUrl('?reference=abc&trxref=abc', ''), null);
  assert.equal(repairPassUrl('?trxref=abc&tier=single%23pass', ''), null);
});

test('repair: an encoded # on a non-pass link just moves the hash back', () => {
  assert.deepEqual(repairPassUrl('?x=1%23/about', ''), { search: '?x=1', hash: '#/about', tier: null, changed: true });
});

test('repair: the old /?tier=single#pass form still opens single', () => {
  assert.deepEqual(repairPassUrl('?tier=single', '#pass'), { search: '', hash: '#/pass', tier: 'single', changed: true });
});

test('repairStartUrl rewrites with replaceState once and remembers the tier', () => {
  const calls = [];
  const win = { location: { pathname: '/', search: '?tier=standard%23pass', hash: '' },
    history: { state: null, replaceState: (...a) => calls.push(a) } };
  assert.deepEqual(repairStartUrl(win), { tier: 'single' });
  assert.deepEqual(calls, [[null, '', '/#/pass']]);
  assert.deepEqual(repairStartUrl(win), { tier: 'single' });
  assert.equal(calls.length, 1);
});
