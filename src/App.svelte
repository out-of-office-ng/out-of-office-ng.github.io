<script>
  import { onMount, tick } from 'svelte';
  // Only the hero is in the entry bundle. Everything else loads when it nears
  // the viewport, or on first use (the route pages, the drawer, the generator).
  import HeaderBar from './lib/HeaderBar.svelte';
  import Shallows from './lib/Shallows.svelte';
  import NextEdition from './lib/NextEdition.svelte';
  import ScrollReveal from './lib/ScrollReveal.svelte';
  import LazySection from './lib/LazySection.svelte';
  import { forceMountBelow, holdLazy } from './lib/lazyStore.js';
  import { SALES_MODE } from './lib/sales.js';
  import { parsePassLink, passLinkAction, PASS_TIER_IDS, repairStartUrl } from './lib/passLink.js';
  const loadPostcard = () => import('./lib/Postcard.svelte');
  const loadRisingPhotos = () => import('./lib/RisingPhotos.svelte');
  const loadEditionArchive = () => import('./lib/EditionArchive.svelte');
  const loadPhotoShowcase = () => import('./lib/PhotoShowcaseCarousel.svelte');
  const loadScheduleFAQ = () => import('./lib/ScheduleFAQ.svelte');
  const loadTickets = () => import('./lib/Tickets.svelte');
  const loadFindPass = () => import('./lib/FindMyPass.svelte');
  const loadPlaylist = () => import('./lib/Playlist.svelte');
  const loadFooter = () => import('./lib/PageFooter.svelte');
  const loadAbout = () => import('./lib/AboutEvent.svelte');
  const loadPrivacy = () => import('./lib/PrivacyNotice.svelte');
  const loadTrail = () => import('./lib/EventTrail.svelte');
  const loadDrawer = () => import('./lib/RsvpDrawer.svelte');
  // Games Day props (their code and .glb models) load once the page has loaded and
  // the browser is idle, so on a phone they do not share bandwidth with the Next
  // edition poster, the first screen's largest paint.
  const afterLoadIdle = () => new Promise((resolve) => {
    const idle = () => (window.requestIdleCallback ?? ((cb) => setTimeout(cb, 300)))(resolve, { timeout: 3000 });
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  });
  const loadGameProps = () => afterLoadIdle().then(() => import('./lib/GameProps.svelte'));
  // Loaded on first open, so the generator's code is not in the first page load.
  const loadOooGen = () => import('./lib/OooGeneratorModal.svelte');

  // The drawer also mounts when Paystack sends the visitor back with a reference.
  const hasPaymentReturn = typeof window !== 'undefined' && /[?&](reference|trxref)=/.test(window.location.search);
  // A ticket link (#/pass, #pass, ?tier=…) opens the sheet straight away, before the
  // fonts or the sections below the hero load, so the sheet's code is first in line
  // on a slow phone. The scroll to the pass section happens after, in the background.
  // main.js has already repaired a broken ticket link (?tier=…, an encoded #); its tier is no longer in
  // the URL, so it comes from the repair.
  const repairedStart = repairStartUrl();
  const parsedStart = typeof window !== 'undefined' ? parsePassLink(window.location.hash, window.location.search) : null;
  const startLink = parsedStart && repairedStart?.tier ? { ...parsedStart, tier: repairedStart.tier } : parsedStart;
  const startAction = startLink ? passLinkAction(startLink, SALES_MODE === 'open') : null;
  const openedAtStart = Boolean(startAction?.openSheet);
  let isDrawerOpen = openedAtStart;
  let drawerMounted = hasPaymentReturn || openedAtStart;
  $: if (isDrawerOpen) drawerMounted = true;
  let isOooGenOpen = false;
  let oooGenMounted = false;
  $: if (isOooGenOpen) oooGenMounted = true;
  let currentRoute = typeof window !== 'undefined' ? window.location.hash || '#/' : '#/';
  
  // Set by a #pass link (passLink.js) or the ticket card. presetKey changes each time the
  // sheet should take presetTier; a plain open after a link resets it to the default.
  let presetTier = openedAtStart ? startAction.tier ?? 'single' : null;
  let presetKey = openedAtStart ? 1 : 0;
  let linkUsed = openedAtStart;
  // True until the start link's scroll has run, so it does not reopen the sheet.
  let startLinkPending = openedAtStart;
  if (openedAtStart) holdLazy.set(true);
  // Tickets.svelte passes the ticket chosen on the card. Other buttons pass a click
  // event or nothing, so only a known ticket id is taken as a preset.
  const openDrawer = (tier) => {
    if (typeof tier === 'string' && PASS_TIER_IDS.includes(tier)) {
      presetTier = tier;
      presetKey += 1;
      linkUsed = true;
    } else if (linkUsed) {
      presetTier = 'single';
      presetKey += 1;
      linkUsed = false;
    }
    isDrawerOpen = true;
  };
  const openOooGen = () => isOooGenOpen = true;
  $: trailMatch = /^#\/trail(?:\/(0x0[1-4]))?$/.exec(currentRoute);
  // Each view gets its own title (WCAG 2.4.2); home keeps the one in index.html.
  const homeTitle = typeof document !== 'undefined' ? document.title : '';
  $: if (typeof document !== 'undefined') {
    document.title = currentRoute === '#/about' ? 'Our story — Out of Office Lagos'
      : currentRoute === '#/privacy' ? 'Privacy notice — Out of Office Lagos'
      : trailMatch ? 'Event trail — Out of Office Lagos'
      : homeTitle;
  }

  // A lazy section may still be loading after a forced mount: wait a few frames for it.
  async function waitForId(id, frames = 180) {
    for (let i = 0; i < frames; i++) {
      const el = document.getElementById(id);
      if (el) return el;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return null;
  }

  // Scroll to a section once every lazy section has loaded, so nothing above it
  // grows afterwards and pushes it down (a cached visit could load the target
  // before the sections above it). Gives up waiting after about 3 seconds.
  async function scrollToSettled(id) {
    const target = await waitForId(id);
    for (let i = 0; i < 180 && document.querySelector('.lazy-section.pending'); i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await tick();
    target?.scrollIntoView({ behavior: 'instant', block: 'start' });
    return target;
  }

  // #pass (or #pass?tier=…): scroll to the film-strip section (NextEdition: the poster, the
  // three ticket prices and the pass button), where the ad clicks land. Open sales also open the
  // sheet, with the tier preselected. Closed sales only scroll: no checkout from a link.
  const PASS_LINK_SECTION = 'next-edition';
  async function applyPassLink(link) {
    const action = passLinkAction(link, SALES_MODE === 'open');
    if (startLinkPending) {
      // The sheet is already open from the start. Only bring the film-strip section in
      // behind it, once the browser is idle, so it does not compete with the sheet.
      startLinkPending = false;
      // Wait until the sheet is on screen (on a slow network the CPU is idle while it
      // downloads, so an idle callback alone fires too early), then for idle time.
      await loadDrawer().catch(() => {});
      for (let i = 0; i < 600 && !document.querySelector('.tier-card.active'); i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await new Promise((resolve) => (window.requestIdleCallback ?? ((cb) => setTimeout(cb, 300)))(() => resolve(), { timeout: 2000 }));
      holdLazy.set(false);
      forceMountBelow.set(true);
      await scrollToSettled(PASS_LINK_SECTION);
      return;
    }
    forceMountBelow.set(true);
    await scrollToSettled(PASS_LINK_SECTION);
    if (action.openSheet) {
      presetTier = action.tier ?? 'single';
      presetKey += 1;
      linkUsed = true;
      isDrawerOpen = true;
    }
  }

  async function positionRoute(focus = true) {
    await tick();
    const link = parsePassLink(window.location.hash, window.location.search);
    if (link) return applyPassLink(link);
    const match = /^#\/trail\/(0x0[1-4])$/.exec(currentRoute);
    if (match) {
      const target = document.getElementById(`edition-${match[1]}`);
      target?.scrollIntoView({ behavior: 'instant', block: 'start' });
      if (focus) target?.focus({ preventScroll: true });
    } else if (currentRoute.startsWith('#/')) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (focus) document.querySelector('h1')?.focus({ preventScroll: true });
    } else {
      const target = await waitForId(currentRoute.slice(1));
      target?.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  }
  onMount(() => {
    // A #hash link may point at a section that is not mounted yet.
    if (window.location.hash && !openedAtStart) forceMountBelow.set(true);
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    let mounted = true;
    // Font loading can change card heights. Position direct links after it
    // settles so the selected edition stays below the sticky navigation.
    Promise.resolve(document.fonts?.ready).then(() => {
      if (mounted) positionRoute(false);
    });
    return () => { mounted = false; history.scrollRestoration = previousRestoration; };
  });

  async function onHashChange() {
    if (window.location.hash) forceMountBelow.set(true);
    const previousRoute = currentRoute;
    currentRoute = window.location.hash || '#/';
    isDrawerOpen = false;
    isOooGenOpen = false;
    if (currentRoute.startsWith('#/') || previousRoute.startsWith('#/') || parsePassLink(currentRoute, window.location.search)) {
      await positionRoute();
    }
  }

  // Keyboard reach: sections below mount when they near the viewport, but Tab
  // does not scroll ahead of focus. When Tab is about to move past a section
  // that has not mounted (or off the end of the page), mount the rest first,
  // then move focus to the element that now comes next.
  const TABBABLE = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, summary, [contenteditable="true"], [tabindex]';
  const tabbables = () => [...document.querySelectorAll(TABBABLE)].filter((el) =>
    el.tabIndex >= 0 && !el.closest('[inert], [hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  let tabMounting = false;
  async function onTabKey(event) {
    if (event.key !== 'Tab' || event.defaultPrevented || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (tabMounting) { event.preventDefault(); return; }
    const active = document.activeElement;
    if (!active || active === document.body) return;
    const pending = [...document.querySelectorAll('.lazy-section.pending')].find((el) => follows(active, el));
    if (!pending) return;
    const list = tabbables();
    const next = list[list.indexOf(active) + 1];
    if (next && follows(next, pending)) return; // the next stop is before the unmounted part
    event.preventDefault();
    tabMounting = true;
    try {
      forceMountBelow.set(true);
      for (let i = 0; i < 180 && document.querySelector('.lazy-section.pending'); i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await tick();
      const after = tabbables().find((el) => follows(active, el));
      after?.focus();
    } finally {
      tabMounting = false;
    }
  }

  function scrollToContent() {
    forceMountBelow.set(true);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('content-start')?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
  }
</script>

<svelte:window on:hashchange={onHashChange} on:keydown={onTabKey} />

{#if currentRoute === '#/about'}
  {#await loadAbout() then { default: AboutEvent }}<AboutEvent />{/await}
{:else if currentRoute === '#/privacy'}
  {#await loadPrivacy() then { default: PrivacyNotice }}<PrivacyNotice />{/await}
{:else if trailMatch}
  {#await loadTrail() then { default: EventTrail }}<EventTrail activeEdition={trailMatch[1] || null} onOpenDrawer={openDrawer} />{/await}
{:else}
  <a class="skip-link" href="#content-start">Skip to content</a>
  <HeaderBar onOpenDrawer={openDrawer} />
  
  <main id="top">
    <Shallows onOpenOooGen={openOooGen} onScrollToContent={scrollToContent} onScrollToArchive={() => { forceMountBelow.set(true); waitForId('past-editions').then((el) => el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })); }} />

    <div id="content-start" tabindex="-1">
      <NextEdition onOpenDrawer={openDrawer} />
      <ScrollReveal animate={false} let:visible><LazySection load={loadPostcard} props={{ visible }} /></ScrollReveal>
      <LazySection load={loadRisingPhotos} />
      <ScrollReveal><LazySection load={loadEditionArchive} /></ScrollReveal>
      <ScrollReveal><LazySection load={loadPhotoShowcase} /></ScrollReveal>
      <LazySection load={loadScheduleFAQ} />
      <ScrollReveal let:visible><LazySection load={loadTickets} props={{ visible, onOpenDrawer: openDrawer }} /></ScrollReveal>
      <ScrollReveal><LazySection load={loadFindPass} /></ScrollReveal>
      <ScrollReveal let:visible><LazySection load={loadPlaylist} props={{ visible }} /></ScrollReveal>
    </div>
  </main>
  <LazySection load={loadFooter} />
  <!-- If the 3D files fail to load, the page keeps its still look with no error. -->
  {#await loadGameProps() then { default: GameProps }}<GameProps />{:catch}{/await}

{/if}

{#if drawerMounted}{#await loadDrawer() then { default: RsvpDrawer }}<RsvpDrawer isOpen={isDrawerOpen} presetTier={presetTier} presetKey={presetKey} onClose={() => isDrawerOpen = false} />{/await}{/if}
{#if oooGenMounted}{#await loadOooGen() then { default: OooGeneratorModal }}<OooGeneratorModal isOpen={isOooGenOpen} onClose={() => isOooGenOpen = false} />{/await}{/if}
