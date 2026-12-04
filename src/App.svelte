<script>
  import { onMount, tick } from 'svelte';
  // Only the hero is in the entry bundle. Everything else loads when it nears
  // the viewport, or on first use (the route pages, the drawer, the generator).
  import HeaderBar from './lib/HeaderBar.svelte';
  import Shallows from './lib/Shallows.svelte';
  import ScrollReveal from './lib/ScrollReveal.svelte';
  import LazySection from './lib/LazySection.svelte';
  import { forceMountBelow } from './lib/lazyStore.js';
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
  // Games Day props load after first paint so three.js stays off the critical path.
  const loadGameProps = () => import('./lib/GameProps.svelte');
  // Loaded on first open, so the generator's code is not in the first page load.
  const loadOooGen = () => import('./lib/OooGeneratorModal.svelte');

  // The drawer also mounts when Paystack sends the visitor back with a reference.
  const hasPaymentReturn = typeof window !== 'undefined' && /[?&](reference|trxref)=/.test(window.location.search);
  let isDrawerOpen = false;
  let drawerMounted = hasPaymentReturn;
  $: if (isDrawerOpen) drawerMounted = true;
  let isOooGenOpen = false;
  let oooGenMounted = false;
  $: if (isOooGenOpen) oooGenMounted = true;
  let currentRoute = typeof window !== 'undefined' ? window.location.hash || '#/' : '#/';
  
  const openDrawer = () => isDrawerOpen = true;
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

  async function positionRoute(focus = true) {
    await tick();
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
    if (window.location.hash) forceMountBelow.set(true);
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
    if (currentRoute.startsWith('#/') || previousRoute.startsWith('#/')) await positionRoute();
  }

  function scrollToContent() {
    forceMountBelow.set(true);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('content-start')?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
  }
</script>

<svelte:window on:hashchange={onHashChange} />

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
  {#await loadGameProps() then { default: GameProps }}<GameProps />{/await}

{/if}

{#if drawerMounted}{#await loadDrawer() then { default: RsvpDrawer }}<RsvpDrawer isOpen={isDrawerOpen} onClose={() => isDrawerOpen = false} />{/await}{/if}
{#if oooGenMounted}{#await loadOooGen() then { default: OooGeneratorModal }}<OooGeneratorModal isOpen={isOooGenOpen} onClose={() => isOooGenOpen = false} />{/await}{/if}
