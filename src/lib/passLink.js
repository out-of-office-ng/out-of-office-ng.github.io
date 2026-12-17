// Deep link to the 0x04 pass section. The hash can be #pass or #/pass (the form
// used in emails, like #/about). Two forms work:
//   /?tier=single#pass     (preferred: the query comes before the hash)
//   /#pass?tier=double     (the query is read from the hash)
// tier is optional. An unknown or missing tier means no preselection.
// Links shared before 10 Dec 2026 still work: standard opens single, couple opens double.
// Payment never leaves the site here: the strip and the sheet both go through the ooo-pay Worker.
export const PASS_TIER_IDS = ['single', 'double', 'group3'];
export const LEGACY_PASS_TIER_IDS = { standard: 'single', couple: 'double', group: 'group3' };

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

// What a pass link does: scroll to the film strip (NextEdition), where the ticket form is.
// It never opens the sheet, on any screen size (17 Dec 2026: the strip has its own form).
// Open sales: tier is the ticket to choose on the strip (null = leave the default).
// Closed sales: the strip shows its closed state and tier is null, so a link cannot start a checkout.
export function passLinkAction(link, salesOpen) {
  if (!link) return null;
  return { scroll: true, openSheet: false, tier: salesOpen ? link.tier : null };
}

// Broken ticket links (15 Dec 2026). Shared links reach the site in forms that used to land on the homepage:
//   /?tier=standard                 (no hash at all)
//   /?tier=standard%23pass          (Instagram encoded the # in the bio link)
//   /?utm_...&utm_campaign=0x04%23/pass
// repairPassUrl returns the clean URL to put in place with history.replaceState, before the app renders:
// the query keeps only the utm_* tags (so GoatCounter and captureUtm still see the campaign), the hash is
// #/pass, and tier carries the preselection the clean URL no longer shows. It returns null when the URL
// needs no change. A Paystack return (?reference= or ?trxref=) is never touched.
const PASS_NAMES = new Set(['pass', '/pass', '/pass/']);
const ENCODED_HASH = /%23/i;
const decode = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

export function repairPassUrl(search = '', hash = '') {
  let query = search.replace(/^\?/, '');
  if (/(^|&)(reference|trxref)=/.test(query)) return null;

  let fragment = hash;
  const at = query.search(ENCODED_HASH);
  const split = at !== -1;
  if (split) {
    const rest = decode(query.slice(at + 3));
    query = query.slice(0, at);
    if (!fragment || fragment === '#') fragment = `#${rest.replace(/^#/, '')}`;
  }

  const params = new URLSearchParams(query);
  const body = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  const cut = body.indexOf('?');
  const name = cut === -1 ? body : body.slice(0, cut);
  const isPass = params.has('tier') || PASS_NAMES.has(name);

  let next;
  let tier = null;
  if (isPass) {
    const fromHash = cut === -1 ? null : new URLSearchParams(body.slice(cut + 1)).get('tier');
    tier = [fromHash, params.get('tier')].map(known).find(Boolean) ?? null;
    const utm = new URLSearchParams();
    for (const [key, value] of params) if (key.startsWith('utm_')) utm.append(key, value);
    const kept = utm.toString();
    next = { search: kept ? `?${kept}` : '', hash: '#/pass' };
  } else if (split) {
    // Not a pass link, but the # was encoded: give the hash back its own place.
    const kept = params.toString();
    next = { search: kept ? `?${kept}` : '', hash: fragment };
  } else {
    return null;
  }

  const before = `${search.startsWith('?') || !search ? search : `?${search}`}${hash}`;
  if (`${next.search}${next.hash}` === before && !tier) return null;
  return { ...next, tier, changed: `${next.search}${next.hash}` !== before };
}

// Applies repairPassUrl to the page once, before the app renders. Returns { tier } for a pass link (tier may
// be null), or null. The URL is rewritten in place with history.replaceState: no reload.
let started = null;
export function repairStartUrl(win = typeof window !== 'undefined' ? window : null) {
  if (started || !win) return started;
  const fix = repairPassUrl(win.location.search, win.location.hash);
  if (!fix) return null;
  if (fix.changed) win.history.replaceState(win.history.state, '', `${win.location.pathname}${fix.search}${fix.hash}`);
  started = { tier: fix.tier };
  return started;
}
