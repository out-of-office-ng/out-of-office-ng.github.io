/* The shallows — Out of Office's arrival scene.
 *
 * Ported from the standalone prototype (deepseek_1.html, ~1.7k lines). The
 * scene, shader and procedural-audio code is kept as it was; only the edges
 * that touched the page changed:
 *   - renders into `container` (sized by it, ResizeObserver), not the window
 *   - no wheel zoom (it hijacked page scroll); canvas touch-action: pan-y
 *   - no demo toolbar: explore mode + auto quality, fixed ocean volume
 *   - sound follows the site mute store via setSound(); armed on first gesture
 *   - #notice / intro fade become onStatus / onInteract callbacks
 *   - three is bundled (r185) instead of unpkg r160
 *
 * One non-obvious thing to protect: the visible pass renders ONLY layer 1
 * (sky + water). Boat, fish, stones etc. reach the screen through the
 * refraction render target, composited by the depth test in the water
 * shader. Don't add objects to layer 1 to "fix" visibility.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SETTINGS } from './shallowsConfig.js';
import { makeRandom } from './shallowsMeshUtils.js';
import { buildWaves } from './shallowsWaves.js';
import { buildSky } from './shallowsSky.js';
import { buildAudio } from './shallowsAudio.js';
import { buildBed } from './shallowsBed.js';
import { buildStones } from './shallowsStones.js';
import { buildFishMesh } from './shallowsFishMesh.js';
import { buildFishMotion } from './shallowsFishMotion.js';
import { buildBoatMesh } from './shallowsBoatMesh.js';
import { buildShells } from './shallowsShells.js';
import { buildFilmStrip } from './shallowsFilmStrip.js';
import { buildBoatMotion } from './shallowsBoatMotion.js';
import { buildWater } from './shallowsWater.js';
import { buildResolution } from './shallowsResolution.js';
import { buildAnimation } from './shallowsAnimation.js';
import { buildEvents } from './shallowsEvents.js';

export function createShallows(container, { sound = true, initialPaused = false, initialMode = 'preview', initialQuality = 'auto', onStatus = () => {}, onInteract = () => {}, onBoatEgg = () => {} } = {}) {
const viewW = () => Math.max(1, container.clientWidth);
const viewH = () => Math.max(1, container.clientHeight);
// Two editorial views share one scene. Preview starts quieter and leaves
// the water behind the site's copy; Explore enables direct input.
const quality = 'auto';
const qualitySettings = SETTINGS.quality[quality];
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
// Paused by the system reduced-motion setting or the page's Pause motion switch.

/* ==========================================================================
   Renderer / scene / camera
   ========================================================================== */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  console.error('Renderer creation failed', err);
  onStatus({ kind: 'failed', message: 'This browser could not start the water scene.' });
  throw err;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
// Keep the scene's shader output aligned with the page's sRGB brand assets.
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualitySettings.dpr));
renderer.setSize(viewW(), viewH());
renderer.domElement.setAttribute('aria-label', 'A sunlit coastal pool with swimming fish, sea stars, shells and a pink paper boat. Tap for ripples, drag sideways to look around, or use the arrow keys.');
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.tabIndex = 0;
renderer.domElement.className = 'shallows-canvas';
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const horizonColor = new THREE.Color(0.68, 0.82, 0.86);
renderer.setClearColor(horizonColor, 1);
scene.background = horizonColor;
scene.fog = new THREE.Fog(horizonColor, 30, 85);

const camera = new THREE.PerspectiveCamera(52, viewW() / viewH(), 0.1, 300);
camera.position.set(3.2, 9.8, 12.0);

/* Orbit controls — drag only. The standalone file ran a custom wheel zoom
   that called preventDefault() on every wheel event; on a scrolling page that
   traps the scroll wheel over a full-viewport section, so zoom is off. */
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.4, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.enableZoom = false;
controls.maxPolarAngle = THREE.MathUtils.degToRad(72);
controls.minPolarAngle = THREE.MathUtils.degToRad(8);
controls.minDistance = 2.5;
controls.maxDistance = 20;
// OrbitControls.connect() sets touch-action: none on the canvas
// (three r185, OrbitControls.js:508), which would make the page impossible to
// scroll past the scene on touch devices. pan-y hands vertical swipes back to
// the browser; horizontal drags still orbit and taps still ripple.
renderer.domElement.style.touchAction = 'pan-y';
// With zoom off, OrbitControls' wheel listener never acts, but it's registered
// { passive: false } — and a non-passive wheel listener makes the browser wait
// on the main thread before scrolling (verified here: the page scroll over the
// canvas stalled behind the render loop). Drop it. `_onMouseWheel` is r185's
// bound handler (OrbitControls.js:443/503); guarded in case three renames it.
if (typeof controls._onMouseWheel === 'function') {
  renderer.domElement.removeEventListener('wheel', controls._onMouseWheel);
}


/* ==========================================================================
   Lights
   ========================================================================== */
const sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
const sun = new THREE.DirectionalLight(0xffedd3, 2.3);
sun.position.copy(sunDir).multiplyScalar(20);
scene.add(sun);
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6b5f4f, 1.15);
scene.add(hemi);

/* ==========================================================================
   Shared uniforms
   ========================================================================== */
const timeU = { value: 0 };
const nightU = { value: 0 };
const lowQualityU = { value: 0 };
const waterLevelU = { value: SETTINGS.waterLevel };
const waveStrengthU = { value: SETTINGS.waveStrength };
// Envelope in [0, 1]. 0 = flat calm, 1 = full set. Multiplied by the shader
// into a chop gain (~0.42–2.15×) and a swell gain (~0.75–1.35×).
const waveEnvelopeU = { value: 0 };
const surfFrontU = { value: new THREE.Vector2() };
const surfHeightU = { value: SETTINGS.surf.height };
const surfDirectionU = { value: new THREE.Vector2(...SETTINGS.surf.direction).normalize() };

// Current envelope-derived gains, kept in JS so the boat and any other CPU
// sampler stays in sync with the vertex shader exactly.
const gains = { chop: 1.0, swell: 1.0 };

const touchU = { value: new THREE.Vector4(0, 0, -100, 0) };
const wakeU = { value: new THREE.Vector4(0, 0, 1, 0) };

  const random = makeRandom(SETTINGS.seed);
  const ctx = {
    container, viewW, viewH, onStatus, onInteract, onBoatEgg, initialQuality,
    mode: initialMode === 'explore' ? 'explore' : 'preview',
    userPaused: initialPaused,
    paused: motionPreference.matches || initialPaused,
    disposed: false, inView: true, contextLost: false,
    running: false, renderRequest: 0,
    soundEnabled: !!sound,
    quality, qualitySettings, motionPreference,
    renderer, scene, camera, controls, sunDir, sun, hemi, horizonColor,
    timeU, nightU, lowQualityU, waterLevelU, waveStrengthU, waveEnvelopeU,
    surfFrontU, surfHeightU, surfDirectionU, gains, touchU, wakeU, random,
  };
  Object.assign(ctx, buildWaves(ctx));
  Object.assign(ctx, buildSky(ctx));
  Object.assign(ctx, buildAudio(ctx));
  Object.assign(ctx, buildBed(ctx));
  Object.assign(ctx, buildStones(ctx));
  Object.assign(ctx, buildFishMesh(ctx));
  Object.assign(ctx, buildFishMotion(ctx));
  Object.assign(ctx, buildBoatMesh(ctx));
  Object.assign(ctx, buildShells(ctx));
  Object.assign(ctx, buildFilmStrip(ctx));
  Object.assign(ctx, buildBoatMotion(ctx));
  Object.assign(ctx, buildWater(ctx));
  Object.assign(ctx, buildResolution(ctx));
  Object.assign(ctx, buildAnimation(ctx));
  Object.assign(ctx, buildEvents(ctx));
  return {
    setMode: ctx.setMode,
    setQuality: ctx.setQuality,
    getQuality: () => ctx.qualityMode,
    resetView: ctx.resetCamera,
    setPaused(value) {
      ctx.userPaused = !!value;
      ctx.paused = ctx.motionPreference.matches || ctx.userPaused;
      ctx.syncAnimation();
    },
    setSound(enabled) {
      ctx.soundEnabled = !!enabled;
      if (ctx.soundEnabled) ctx.armAudio();
      else ctx.syncOceanAudio();
    },
    dispose: ctx.dispose,
  };
}
