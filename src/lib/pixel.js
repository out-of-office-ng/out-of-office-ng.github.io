// Meta Pixel for ad measurement. OFF unless ALL of these are true:
//   1. VITE_META_PIXEL_ID is set at build time (J03 sets it; never in the repo),
//   2. the visitor has granted consent (localStorage 'ooo_consent' = 'granted', set by a consent banner that is not built yet),
//   3. the visitor has not asked not to be tracked (Do Not Track or Global Privacy Control).
// Until the consent banner and the privacy notice are published (docs/privacy-notice-draft.md), nothing loads.
// Optional chaining: under plain Node (the unit tests) import.meta.env is undefined.
const PIXEL_ID = import.meta.env?.VITE_META_PIXEL_ID || '';

function consented() {
  try {
    if (typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true)) return false;
    return localStorage.getItem('ooo_consent') === 'granted';
  } catch {
    return false;
  }
}

let loaded = false;
export function initPixel() {
  if (!PIXEL_ID || loaded || !consented() || typeof document === 'undefined') return;
  loaded = true;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  script.onload = () => {
    window.fbq?.('init', PIXEL_ID);
    window.fbq?.('track', 'PageView');
  };
  document.head.appendChild(script);
  // Standard Meta queue, so calls made before the script finishes loading are kept.
  if (!window.fbq) {
    const q = (window.fbq = function (...args) { q.callMethod ? q.callMethod(...args) : q.queue.push(args); });
    q.queue = [];
    q.loaded = true;
    q.version = '2.0';
  }
}

// Fired when a visitor starts checkout (Meta's standard InitiateCheckout). No personal data is sent.
export function trackCheckoutStart(tierId) {
  if (!PIXEL_ID || !loaded || !consented() || typeof window === 'undefined') return;
  window.fbq?.('track', 'InitiateCheckout', { content_name: tierId, currency: 'NGN' });
}
