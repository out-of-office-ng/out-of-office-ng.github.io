<script>
  // Mounts a below-the-fold component only when it nears the viewport, so its
  // code is fetched later. `load` returns the dynamic import; `props` is passed on.
  import { onMount } from 'svelte';
  import { forceMountBelow, holdLazy } from './lazyStore.js';

  export let load;
  export let props = {};

  let el;
  let Comp = null;
  let started = false;
  let near = false;
  let held = false;

  function start() {
    if (started) return;
    started = true;
    load().then((mod) => (Comp = mod.default));
  }

  onMount(() => {
    const unforce = forceMountBelow.subscribe((on) => on && start());
    // A section that came near while held starts as soon as the hold ends.
    const unhold = holdLazy.subscribe((on) => {
      held = on;
      if (!on && near) start();
    });
    const unsubscribe = () => {
      unforce();
      unhold();
    };
    if (typeof IntersectionObserver === 'undefined') {
      start();
      return unsubscribe;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          near = true;
          if (!held) start();
        }
      },
      { rootMargin: '900px 0px' }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      unsubscribe();
    };
  });
</script>

<div bind:this={el} class="lazy-section" class:pending={!Comp}>
  {#if Comp}
    <Comp {...props} />
  {/if}
</div>

<style>
  /* Keeps the page's length roughly right before a section has loaded. */
  .pending {
    min-height: 50vh;
  }
</style>
