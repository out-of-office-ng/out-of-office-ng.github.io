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

test('open sales: the link scrolls and opens the sheet with the tier', () => {
  assert.deepEqual(passLinkAction({ tier: 'double' }, true), { scroll: true, openSheet: true, tier: 'double' });
  assert.deepEqual(passLinkAction({ tier: null }, true), { scroll: true, openSheet: true, tier: null });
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
