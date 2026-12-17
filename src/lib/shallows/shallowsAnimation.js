/* Shallows: Render loop, render-on-demand and animation start/stop. Split out of createShallows.js (pure move). Reads shared state from ctx. */
import { SETTINGS } from './shallowsConfig.js';

export function buildAnimation(ctx) {
  const { onInteract, controls, camera, renderer, rt, scene, timeU } = ctx;
/* ==========================================================================
   Animation
   ========================================================================== */
let lastFrame = 0;
let introDismissed = false;
// The site keeps its intro card (it carries a CTA); only the hint line fades.
function hideIntroOnce() {
  if (introDismissed) return;
  introDismissed = true;
  onInteract();
}

function renderFrame() {
  if (ctx.disposed || ctx.contextLost) return;
  if (controls.enabled) controls.update();
  ctx.updateSurf();
  ctx.updateWaveEnvelope();
  ctx.updateBoat();
  ctx.updateFilmStrip();
  ctx.updateFish();
  ctx.updateOceanAudio();

  camera.layers.set(0);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  camera.layers.set(1);
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);
  camera.layers.set(0);
}

function animate(now) {
  const elapsed = lastFrame ? Math.min((now - lastFrame) / 1000, .1) : 0;
  lastFrame = now;
  timeU.value += elapsed * SETTINGS.speed;
  ctx.updateDynamicScale(elapsed * 1000);
  renderFrame();
}

function requestRender() {
  if (ctx.disposed || ctx.contextLost || ctx.running || ctx.renderRequest || document.hidden || !ctx.inView) return;
  ctx.renderRequest = requestAnimationFrame(() => {
    ctx.renderRequest = 0;
    if (!document.hidden && ctx.inView) renderFrame();
  });
}

function syncAnimation() {
  if (ctx.disposed) return;
  ctx.running = !ctx.paused && !document.hidden && ctx.inView && !ctx.contextLost;
  controls.enableDamping = !ctx.paused;
  lastFrame = 0;
  renderer.setAnimationLoop(ctx.running ? animate : null);
  if (ctx.running && ctx.renderRequest) { cancelAnimationFrame(ctx.renderRequest); ctx.renderRequest = 0; }
  ctx.syncOceanAudio();
  requestRender();
}
  return { renderFrame, requestRender, syncAnimation, hideIntroOnce };
}
