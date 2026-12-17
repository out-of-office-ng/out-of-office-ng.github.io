/* Shallows: a short film strip drifting on the water, for Open Canvas Movie
 * Night. One merged low-poly mesh, one material, no textures.
 *
 * The strip is draped over the surface in its vertex shader: each vertex is
 * moved to the world-space water height computed with the same chop, swell
 * and envelope terms as shallowsWaterVertex.js (sharing the same uniform
 * objects), so it bends with the waves instead of cutting through them. The
 * CPU side only drifts and turns the whole strip slowly, with no allocations.
 *
 * It lives on layer 0 like the boats, so it reaches the screen through the
 * refraction pass; a small lift keeps it just above the surface, where the
 * water shader shows it unfiltered (sceneZ <= waterZ). */
import * as THREE from 'three';
import { SETTINGS } from './shallowsConfig.js';
import { mergeParts } from './shallowsMeshUtils.js';

const INK = 0x243e3c;
// Light rim: seen edge-on from a low camera the strip shows mostly its edges,
// and a dark rim read as a crack in the water.
const EDGE = 0xd9d2c2;
const PAPER = 0xf2f0e9;
// Pale, warm frames: paper, popcorn yellow, a blush of boat pink.
const FRAME_COLORS = [0xf6e7b8, 0xf2f0e9, 0xf4d3c4, 0xf6e7b8, 0xefdccb];
const FRAME_ACCENTS = [0xd45a82, 0xe8b84a, 0x243e3c, 0xd45a82, 0xe8b84a];

const FRAMES = FRAME_COLORS.length;
const PITCH = .36;            // frame spacing along the strip (local x)
const HALF_W = .21;           // half width across the strip (local z)
const LENGTH = FRAMES * PITCH + .12;
const THICK = .045;           // local y is a lift above the water surface
const SEGMENTS = 16;          // bends along the length

function quad(parts, x0, x1, z0, z1, y, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    x0, y, z0, x0, y, z1, x1, y, z1,
    x0, y, z0, x1, y, z1, x1, y, z0,
  ], 3));
  parts.push({ g, color });
}

function stripGeometry() {
  const parts = [];
  const x0 = -LENGTH / 2;
  // Top of the strip and its two long edges, segmented so it can bend.
  for (let i = 0; i < SEGMENTS; i++) {
    const a = x0 + LENGTH * i / SEGMENTS, b = x0 + LENGTH * (i + 1) / SEGMENTS;
    quad(parts, a, b, -HALF_W, HALF_W, THICK, INK);
    for (const z of [-HALF_W, HALF_W]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        a, 0, z, a, THICK, z, b, THICK, z,
        a, 0, z, b, THICK, z, b, 0, z,
      ], 3));
      parts.push({ g, color: EDGE });
    }
  }
  // End caps.
  for (const x of [x0, -x0]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      x, 0, -HALF_W, x, THICK, -HALF_W, x, THICK, HALF_W,
      x, 0, -HALF_W, x, THICK, HALF_W, x, 0, HALF_W,
    ], 3));
    parts.push({ g, color: EDGE });
  }
  // Frames, a small painted mark in each, and paper sprocket holes.
  const top = THICK + .006;
  for (let f = 0; f < FRAMES; f++) {
    const cx = x0 + .06 + PITCH * (f + .5);
    // Two halves so the frame bends with the strip under it.
    quad(parts, cx - .14, cx, -.12, .12, top, FRAME_COLORS[f]);
    quad(parts, cx, cx + .14, -.12, .12, top, FRAME_COLORS[f]);
    const mx = cx + (f % 2 ? .03 : -.04), mz = f % 2 ? -.02 : .03;
    quad(parts, mx - .045, mx + .045, mz - .035, mz + .035, top + .004, FRAME_ACCENTS[f]);
    for (let h = 0; h < 2; h++) {
      const hx = cx - .09 + h * .18;
      for (const z of [-.168, .168]) quad(parts, hx - .028, hx + .028, z - .02, z + .02, top, PAPER);
    }
  }
  return mergeParts(parts.map(({ g, color }) => {
    g.computeVertexNormals();
    const count = g.attributes.position.count, c = new THREE.Color(color);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  }));
}

// Same terms as shallowsWaterVertex.js, height only.
const waveChunk = `
  uniform float uTime;
  uniform float uWaveStrength;
  uniform float uWaveEnvelope;
  uniform vec2 uSurfFront;
  uniform vec2 uSurfDirection;
  uniform float uSurfHeight;
  uniform float uSurfWidth;
  uniform float uWaterLevel;
  float stripWave(vec2 d, float f, float a, float s, vec2 p) {
    return a * sin(dot(p, normalize(d)) * f + uTime * s);
  }
  float stripSwell(float d, float w) {
    float w2 = uSurfWidth * uSurfWidth, tail = d + 2.0;
    return w * (exp(-d * d / w2) - .24 * exp(-tail * tail / (w2 * 3.0)));
  }
  float stripWaterHeight(vec2 p) {
    float chop = 0.42 + 1.73 * uWaveEnvelope;
    float swellGain = 0.75 + 0.60 * uWaveEnvelope;
    float h = stripWave(vec2( 1.0,  0.3), 0.8, 0.085 * chop, 1.2, p)
            + stripWave(vec2(-0.7,  1.0), 1.3, 0.065 * chop, 1.6, p)
            + stripWave(vec2( 0.5, -1.0), 2.2, 0.042 * chop, 2.2, p)
            + stripWave(vec2(-1.0, -0.4), 3.5, 0.022 * chop, 2.8, p);
    h *= uWaveStrength * (1.0 - smoothstep(18.0, 65.0, length(p)));
    vec2 across = vec2(-uSurfDirection.y, uSurfDirection.x);
    float crossPosition = dot(p, across);
    float along = dot(p, uSurfDirection) + .32 * sin(crossPosition * .48);
    float swell = stripSwell(along - uSurfFront.x, 1.0) + stripSwell(along - uSurfFront.y, .78);
    h += swell * uSurfHeight * swellGain * (1.0 - smoothstep(13.0, 23.0, abs(dot(p, uSurfDirection))));
    return uWaterLevel + h;
  }
`;

export function buildFilmStrip(ctx) {
  const { scene, timeU, waveStrengthU, waveEnvelopeU, surfFrontU, surfDirectionU, surfHeightU, waterLevelU } = ctx;
  const filmMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: .62,
    side: THREE.DoubleSide,
  });
  filmMat.toneMapped = false;
  filmMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: timeU, uWaveStrength: waveStrengthU, uWaveEnvelope: waveEnvelopeU,
      uSurfFront: surfFrontU, uSurfDirection: surfDirectionU, uSurfHeight: surfHeightU,
      uSurfWidth: { value: SETTINGS.surf.width }, uWaterLevel: waterLevelU,
    });
    shader.vertexShader = waveChunk + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 stripWorld = modelMatrix * vec4(transformed, 1.0);
      // Lift: local y (thickness) plus a margin above the water's own surface,
      // which also covers the capillary ripples this height leaves out.
      stripWorld.y = stripWaterHeight(stripWorld.xz) + transformed.y + .06;
      vec4 mvPosition = viewMatrix * stripWorld;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  filmMat.customProgramCacheKey = () => 'shallows-film-strip';

  const filmStrip = new THREE.Mesh(stripGeometry(), filmMat);
  filmStrip.name = 'Film strip drifting on the water';
  // Displaced in the shader, so the CPU bounding sphere is not reliable.
  filmStrip.frustumCulled = false;
  scene.add(filmStrip);

  // Slow drift on a small loop in front of the paper boat's circle, turning
  // a little as it goes. Position and yaw only; height comes from the shader.
  const HOME_X = 2.5, HOME_Z = 2.75, BASE_YAW = -.55;
  function updateFilmStrip() {
    const t = timeU.value;
    filmStrip.position.set(
      HOME_X + Math.sin(t * .045) * .45,
      0,
      HOME_Z + Math.sin(t * .031 + 1.2) * .3,
    );
    filmStrip.rotation.y = BASE_YAW + Math.sin(t * .05) * .3;
  }
  updateFilmStrip();
  return { filmStrip, updateFilmStrip };
}
