<script>
  // The Open Canvas Movie Night poster (Canva: OOO · Open Canvas Movie Night ·
  // SELECTED, page 1) as an inline SVG with gentle motion. The artwork is
  // unchanged; the movement is CSS inside the SVG. It is inline (not an <img>)
  // so the site's motion switch and the visitor's reduced-motion setting reach it.
  // It loads with this section, not with the first page.
  import poster from '../assets/open-canvas.svg?raw';
  import { motionPaused } from './motionPause.js';
</script>

<figure class="oc-figure" class:paused={$motionPaused}>
  {@html poster}
</figure>

<style>
  .oc-figure {
    margin: 0 0 32px;
    border-radius: 14px;
    overflow: hidden;
    background: #243e3c;
    aspect-ratio: 810 / 1012.5;
  }
  .oc-figure :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* Paused shows the poster as designed, with nothing mid-way through a move. */
  .paused :global(.oc-poster g) {
    animation: none !important;
  }
</style>
