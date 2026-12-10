// Deep link to the 0x04 pass section. The hash can be #pass or #/pass (the form
// used in emails, like #/about). Two forms work:
//   /?tier=single#pass     (preferred: the query comes before the hash)
//   /#pass?tier=double     (the query is read from the hash)
// tier is optional. An unknown or missing tier means no preselection.
// Links shared before 10 Dec 2026 still work: standard opens single, couple opens double.
// Payment never leaves the site here: the sheet still goes through the ooo-pay Worker.
export const PASS_TIER_IDS = ['single', 'double', 'group3'];
export const LEGACY_PASS_TIER_IDS = { standard: 'single', couple: 'double' };

const known = (id) => (PASS_TIER_IDS.includes(id) ? id : Object.hasOwn(LEGACY_PASS_TIER_IDS, id ?? '') ? LEGACY_PASS_TIER_IDS[id] : null);

// Returns null when the URL is not a pass link. Otherwise { tier }, where tier
// is a known tier id or null. A valid tier in the hash wins over the query.
export function parsePassLink(hash = '', search = '') {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  const cut = fragment.indexOf('?');
  const name = cut === -1 ? fragment : fragment.slice(0, cut);
  if (name !== 'pass' && name !== '/pass' && name !== '/pass/') return null;

  const fromHash = cut === -1 ? null : new URLSearchParams(fragment.slice(cut + 1)).get('tier');
  const fromSearch = new URLSearchParams(search.replace(/^\?/, '')).get('tier');
  const tier = [fromHash, fromSearch].map(known).find(Boolean) ?? null;
  return { tier };
}

// What a pass link does. Closed sales scroll to the pass section and show its
// closed state, but never open the sheet, so a link cannot start a checkout.
export function passLinkAction(link, salesOpen) {
  if (!link) return null;
  return { scroll: true, openSheet: salesOpen, tier: salesOpen ? link.tier : null };
}
