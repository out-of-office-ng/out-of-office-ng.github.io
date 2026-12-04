// Deep link to the 0x04 pass section. Two forms work:
//   /?tier=standard#pass   (preferred: the query comes before the hash)
//   /#pass?tier=couple     (the query is read from the hash)
// tier is optional. An unknown or missing tier means no preselection.
// Payment never leaves the site here: the sheet still goes through the ooo-pay Worker.
export const PASS_TIER_IDS = ['standard', 'couple'];

// Returns null when the URL is not a pass link. Otherwise { tier }, where tier
// is a known tier id or null. A valid tier in the hash wins over the query.
export function parsePassLink(hash = '', search = '') {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  const cut = fragment.indexOf('?');
  const name = cut === -1 ? fragment : fragment.slice(0, cut);
  if (name !== 'pass') return null;

  const fromHash = cut === -1 ? null : new URLSearchParams(fragment.slice(cut + 1)).get('tier');
  const fromSearch = new URLSearchParams(search.replace(/^\?/, '')).get('tier');
  const tier = [fromHash, fromSearch].find((id) => PASS_TIER_IDS.includes(id)) ?? null;
  return { tier };
}

// What a pass link does. Closed sales scroll to the pass section and show its
// closed state, but never open the sheet, so a link cannot start a checkout.
export function passLinkAction(link, salesOpen) {
  if (!link) return null;
  return { scroll: true, openSheet: salesOpen, tier: salesOpen ? link.tier : null };
}
