<script>
  // OOO Open Canvas Movie Night: small low-poly props in the page margins.
  // Lean-scope note: this is NOT an always-running scene. It draws only while
  // the visitor scrolls (and ~1.2s after), obeys the site's motion switch and
  // reduced motion, and never takes pointer events. The props are built in code;
  // only the footer walkers are models (Polyfork, CC BY 4.0).
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
  import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
  import { motionPaused } from './motionPause.js';

  // Where each prop sits: a section, a side, and a vertical offset (fraction of
  // the section's height). Sizes are CSS pixels on desktop (d) / phone (m, 0 = hidden).
  const SPOTS = [
    { sel: '#about', side: 'right', y: 0.18, my: 0.05, kind: 'filmstrip', d: 120, m: 56 },
    { sel: '#past-editions', side: 'left', y: 0.08, my: 0.0, kind: 'reel', d: 96, m: 44 },
    { sel: '#past-editions', side: 'right', y: 0.55, my: 0.6, kind: 'palette', d: 80, m: 40 },
    { sel: '#next-event', side: 'right', y: 0.1, my: -0.01, kind: 'clapper', d: 110, m: 48 },
    { sel: '#next-event', side: 'right', y: 0.62, my: 0, kind: 'projector', d: 120, m: 0 },
    { sel: '#passes', side: 'left', y: 0.12, my: 0.02, kind: 'popcorn', d: 100, m: 44 },
    { sel: '#passes', side: 'right', y: 0.7, my: 0.9, kind: 'chair', d: 110, m: 52 },
    { sel: '.playlist-section', side: 'right', y: 0.2, my: 0.02, kind: 'brush', d: 96, m: 0 },
    { sel: '.page-footer', side: 'right', y: -1.25, my: 0.08, kind: 'walkers', d: 150, m: 90 }
  ];
  const MODELS = { student: 'graduate-student-945ef0', artist: 'graffiti-artist-2deb3d' };

  // One palette for the whole set.
  const C = { ink: 0x243e3c, paper: 0xf2f0e9, pink: 0xd45a82, wood: 0xa86f3d, brass: 0xc8963a, corn: 0xf2c94c, red: 0xc8463d, black: 0x1b2b2a, white: 0xfffcf4 };

  let canvas;

  onMount(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let paused = false;
    let raf = 0, awakeUntil = 0, lastY = scrollY, vel = 0, t = 0, last = performance.now();
    let renderer = null;

    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene();
    // Slightly warm, like a projector's light; the walkers keep the same rig.
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5f7570, 1.7));
    const sun = new THREE.DirectionalLight(0xffe6c2, 2.1); sun.position.set(3, 6, 5); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100); camera.position.z = 20;
    const size = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); wake(); };
    size();

    const loader = new GLTFLoader(); const cache = {};
    const get = async key => SkeletonUtils.clone(await (cache[key] ??= loader.loadAsync(`${import.meta.env.BASE_URL}models/${MODELS[key]}.glb`).then(g => g.scene)));
    const fit = (obj, s) => { const b = new THREE.Box3().setFromObject(obj), v = b.getSize(new THREE.Vector3()); const k = s / Math.max(v.x, v.y, v.z); obj.scale.setScalar(k); obj.position.sub(b.getCenter(new THREE.Vector3()).multiplyScalar(k)); const g = new THREE.Group(); g.add(obj); return g; };
    const bones = obj => { const b = {}; obj.traverse(o => { if (/^(Spine1|Head|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg|LeftArm|RightArm)$/.test(o.name) && !b[o.name]) b[o.name] = { o, rest: o.rotation.clone() }; });
      if (b.LeftArm) { b.LeftArm.rest.z -= 1.25; } if (b.RightArm) { b.RightArm.rest.z += 1.25; } return b; };
    const walk = (b, t) => { const s = Math.sin(t), c = Math.cos(t); const set = (n, ax, v) => { const x = b[n]; if (x) x.o.rotation[ax] = x.rest[ax] + v; };
      set('LeftUpLeg', 'x', s * .45); set('RightUpLeg', 'x', -s * .45); set('LeftLeg', 'x', Math.max(0, -c) * .5); set('RightLeg', 'x', Math.max(0, c) * .5);
      set('LeftArm', 'x', -s * .35); set('RightArm', 'x', s * .35); };

    // Shared flat-shaded materials: made once, reused by every prop.
    const M = {}; for (const [k, c] of Object.entries(C)) M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: .8, flatShading: true });
    M.brass = new THREE.MeshStandardMaterial({ color: C.brass, metalness: .7, roughness: .38, flatShading: true });
    M.frame = new THREE.MeshStandardMaterial({ color: 0xf7e7c4, roughness: .6, emissive: 0x6b5a3a, emissiveIntensity: .35, flatShading: true });
    M.vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, flatShading: true });
    M.beam = new THREE.MeshBasicMaterial({ color: 0xfff0cf, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    // Bake one colour into a geometry so several parts can merge into one draw call.
    // Whites get a small lift so the stripes read white under the warm light.
    const tint = (geo, hex) => { const g = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.Color(hex).multiplyScalar(hex === C.white ? 1.5 : 1), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const merged = parts => new THREE.Mesh(mergeGeometries(parts), M.vc);
    // A black/white clapstick: alternating segments in one mesh.
    const stick = (w, h, d, n) => { const s = w / n, parts = []; for (let i = 0; i < n; i++) parts.push(tint(box(s, h, d).translate(-w / 2 + s * (i + .5), 0, 0), i % 2 ? C.white : C.black)); return merged(parts); };

    // Film frame: ink strip, pale picture, paper sprocket holes (holes merged once).
    const holeParts = []; for (const sx of [-.26, .26]) for (let i = 0; i < 5; i++) holeParts.push(tint(box(.07, .09, .012).translate(sx, -.36 + i * .18, .02), C.paper));
    const holesGeo = mergeGeometries(holeParts);
    const filmFrame = () => { const g = new THREE.Group(); g.add(mesh(box(.66, .92, .03), M.ink), mesh(box(.4, .56, .012), M.frame, 0, 0, .02), new THREE.Mesh(holesGeo, M.vc)); return g; };

    const reel = (rad = .5, depth = .1) => { const g = new THREE.Group(); const z = depth / 2;
      for (const s of [-1, 1]) {
        const plate = new THREE.Group(); plate.position.z = s * z;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(rad * .9, rad * .1, 6, 20), M.ink); plate.add(rim);
        for (let i = 0; i < 5; i++) { const sp = mesh(box(rad * .16, rad * .82, rad * .06), M.ink); sp.rotation.z = i * Math.PI * 2 / 5; sp.translateY(rad * .42); plate.add(sp); }
        g.add(plate);
      }
      const film = mesh(new THREE.CylinderGeometry(rad * .52, rad * .52, depth * .8, 16), M.black); film.rotation.x = Math.PI / 2; g.add(film);
      const hub = mesh(new THREE.CylinderGeometry(rad * .2, rad * .2, depth * 1.6, 8), M.brass); hub.rotation.x = Math.PI / 2; g.add(hub);
      return g; };

    const palette = () => { const g = new THREE.Group(); const s = new THREE.Shape();
      s.moveTo(-.6, -.05); s.bezierCurveTo(-.62, .42, .1, .55, .55, .3); s.bezierCurveTo(.78, .14, .72, -.32, .35, -.38);
      s.bezierCurveTo(.12, -.42, .08, -.18, -.12, -.22); s.bezierCurveTo(-.3, -.26, -.58, -.38, -.6, -.05);
      const hole = new THREE.Path(); hole.absellipse(-.32, .02, .1, .085, 0, Math.PI * 2, true); s.holes.push(hole);
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .06, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 1, curveSegments: 10 }), M.wood));
      const dab = new THREE.IcosahedronGeometry(.085, 0); const parts = [];
      [[C.pink, -.08, .3], [C.corn, .22, .3], [C.ink, .45, .12], [C.paper, .42, -.16], [C.red, .14, -.06]].forEach(([c, x, y], i) => parts.push(tint(dab.clone().scale(1 + (i % 2) * .2, 1, .45).translate(x, y, .1), c)));
      g.add(merged(parts)); return g; };

    const clapper = P => { const g = new THREE.Group();
      g.add(mesh(box(1, .7, .06), M.ink));
      for (const [y, w] of [[.16, .8], [-.02, .8], [-.2, .5]]) g.add(mesh(box(w, .025, .01), M.paper, -.4 + w / 2 - .0, y, .036));
      const lower = stick(1, .12, .07, 6); lower.position.y = .41; g.add(lower);
      const hinge = new THREE.Group(); hinge.position.set(-.5, .47, 0); const top = stick(1, .12, .07, 6); top.position.set(.5, .06, 0); hinge.add(top); g.add(hinge);
      P.hinge = hinge; return g; };

    const projector = P => { const g = new THREE.Group();
      g.add(mesh(box(.8, .42, .36), M.ink));
      const lens = mesh(new THREE.CylinderGeometry(.1, .12, .2, 10), M.brass, -.48, -.02, 0); lens.rotation.z = Math.PI / 2; g.add(lens);
      for (let i = 0; i < 2; i++) { const r = reel(.24, .06); r.position.set(-.2 + i * .46, .48, 0); g.add(r); P['r' + i] = r; }
      const leg = mesh(box(.5, .06, .3), M.wood, 0, -.24, 0); g.add(leg);
      return g; };
    // The beam is added after fitting, so it does not shrink the projector.
    const beamGeo = new THREE.ConeGeometry(.55, 1.8, 16, 1, true).rotateZ(-Math.PI / 2).translate(-.9, 0, 0);

    const popcorn = () => { const g = new THREE.Group(); const n = 12, parts = [];
      for (let i = 0; i < n; i++) parts.push(tint(new THREE.CylinderGeometry(.4, .3, .7, 1, 1, true, i * Math.PI * 2 / n, Math.PI * 2 / n), i % 2 ? C.white : C.red));
      parts.push(tint(new THREE.CircleGeometry(.3, n).rotateX(Math.PI / 2).translate(0, -.35, 0), C.red));
      g.add(merged(parts));
      const puff = new THREE.IcosahedronGeometry(.12, 0); const pp = [];
      [[0, .48, 0], [.2, .42, .1], [-.2, .42, .08], [.1, .42, -.2], [-.12, .44, -.16], [.08, .6, .06], [-.1, .58, -.02], [.26, .38, -.12], [-.26, .38, -.08], [0, .4, .26]]
        .forEach(([x, y, z], i) => pp.push(tint(puff.clone().scale(1 + (i % 3) * .12, 1, 1).rotateY(i).translate(x, y, z), i % 3 === 2 ? 0xfff3cf : C.corn)));
      g.add(merged(pp)); return g; };

    const chair = () => { const g = new THREE.Group(); const leg = box(.06, .85, .06);
      for (const z of [-.28, .28]) {
        for (const s of [-1, 1]) { const l = mesh(leg, M.wood, 0, -.2, z); l.rotation.x = 0; l.rotation.z = s * .55; g.add(l); }
        g.add(mesh(box(.62, .05, .07), M.wood, 0, .2, z)); // arm rest
        g.add(mesh(box(.06, .75, .06), M.wood, -.3, .45, z)); // back post
      }
      g.add(mesh(box(.5, .04, .58), M.ink, 0, .15, 0)); // seat
      g.add(mesh(box(.04, .24, .62), M.ink, -.3, .62, 0)); // back
      g.add(mesh(box(.04, .04, .62), M.wood, .26, -.55, 0), mesh(box(.04, .04, .62), M.wood, -.26, -.55, 0));
      return g; };

    const brush = () => { const g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(.07, .1, 1, 7), M.wood, 0, -.3, 0));
      g.add(mesh(new THREE.CylinderGeometry(.11, .085, .24, 8), M.brass, 0, .32, 0));
      g.add(mesh(new THREE.CylinderGeometry(.13, .11, .14, 8), M.white, 0, .5, 0));
      g.add(mesh(new THREE.ConeGeometry(.13, .3, 8), M.pink, 0, .72, 0));
      return g; };

    const items = [];
    (async () => {
      for (const spot of SPOTS) {
        const g = new THREE.Group(); const P = {};
        if (spot.kind === 'filmstrip') for (let i = 0; i < 4; i++) { const p = new THREE.Group(); const c = fit(filmFrame(), 1); c.position.y += .45; p.add(c); g.add(p); P['c' + i] = p; }
        if (spot.kind === 'reel') { P.a = fit(reel(), 1); g.add(P.a); }
        if (spot.kind === 'palette') { P.a = fit(palette(), 1); g.add(P.a); }
        if (spot.kind === 'clapper') { P.a = fit(clapper(P), 1); g.add(P.a); }
        if (spot.kind === 'projector') { const body = projector(P); P.a = fit(body, 1); const beam = new THREE.Mesh(beamGeo, M.beam); beam.position.set(-.58, -.02, 0); body.add(beam); g.add(P.a); }
        if (spot.kind === 'popcorn') { P.a = fit(popcorn(), .95); g.add(P.a); }
        if (spot.kind === 'chair') { P.a = fit(chair(), 1); g.add(P.a); }
        if (spot.kind === 'brush') { P.a = fit(brush(), 1); g.add(P.a); }
        if (spot.kind === 'walkers') for (const [i, k] of ['student', 'artist'].entries()) { const m = await get(k); const p = new THREE.Group(); p.add(fit(m, 1)); p.rotation.y = Math.PI / 2; g.add(p); P['w' + i] = { g: p, b: bones(m), off: i * 1.7 }; walk(P['w' + i].b, 0); }
        scene.add(g); items.push({ spot, g, P, spin: 0 });
      }
      wake();
    })().catch(() => wake()); // A walker model failed to load: keep the other props, no page error.

    // Placement: each prop sits fully on screen and covers no text, image, button
    // or embed of its section. The preferred spot (side, y fraction, size) comes
    // from SPOTS; when that box would overlap something, the nearest free spot
    // in the section is used, at the same size or smaller; with no room at all
    // the prop stays hidden. Worked out only when the width or the section's
    // height changes, never per frame.
    const SPREAD = { filmstrip: 1.35, projector: 1.7, walkers: 1.6 }; // drawn wider than tall
    const BLOCKERS = 'img, video, iframe, button, input, select, textarea, canvas:not(.movie-props), svg, [role="img"]';
    function obstacles(el, r) {
      const out = [];
      const add = (b) => { if (b.width > 1 && b.height > 1) out.push({ x0: b.left, x1: b.right, y0: b.top - r.top, y1: b.bottom - r.top }); };
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
      const range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) { range.selectNodeContents(n); for (const b of range.getClientRects()) add(b); }
      for (const b of el.querySelectorAll(BLOCKERS)) add(b.getBoundingClientRect());
      // Cards and panels too (a background or a border), but not full-width bands.
      for (const b of el.querySelectorAll('*')) {
        const box = b.getBoundingClientRect(); if (box.width > innerWidth * .9 || box.width < 8) continue;
        const cs = getComputedStyle(b);
        if (cs.backgroundImage !== 'none' || !/rgba\(.*, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) > 0) add(box);
      }
      return out;
    }
    function layout(it, el, r, phone) {
      const base = phone ? it.spot.m : it.spot.d; if (!base) return null;
      if (it.spot.kind === 'walkers') { // they stroll just above the footer, outside it: kept on screen only
        const hw = base * SPREAD.walkers / 2 + 6;
        return { cx: Math.min(innerWidth - hw, Math.max(hw, innerWidth - Math.max(base * .6, (innerWidth - Math.min(innerWidth, 1120)) / 4 + base * .55))), dy: r.height * (phone ? it.spot.my : it.spot.y) + base / 2, s: base };
      }
      const key = `${innerWidth}x${Math.round(r.height)}`;
      if (it.lay && it.lay.key === key) return it.lay.v;
      const obs = obstacles(el, r), pad = 10, edge = 6, left = it.spot.side === 'left';
      // Props placed earlier in the same section are obstacles too.
      for (const o of items) {
        if (o === it || o.spot.sel !== it.spot.sel || !o.lay?.v || o.lay.key !== key) continue;
        const { cx, dy, s } = o.lay.v, hw = s * (SPREAD[o.spot.kind] || 1.1) / 2;
        obs.push({ x0: cx - hw, x1: cx + hw, y0: dy - s / 2, y1: dy + s / 2 });
      }
      const spread = SPREAD[it.spot.kind] || 1.1;
      const free = (cx, dy, s) => { const hw = s * spread / 2 + pad, hh = s / 2 + pad;
        return obs.every(o => cx + hw <= o.x0 || cx - hw >= o.x1 || dy + hh <= o.y0 || dy - hh >= o.y1); };
      let v = null;
      for (const s of [base, base * .8, base * .65]) {
        const hw = s * spread / 2, minX = hw + edge, maxX = innerWidth - hw - edge; if (minX > maxX) continue;
        const gutter = (innerWidth - Math.min(innerWidth, 1120)) / 4 + s * .55;
        const xs = [left ? Math.max(minX, gutter) : Math.min(maxX, innerWidth - gutter), left ? minX : maxX];
        const want = r.height * (phone ? it.spot.my : it.spot.y) + s / 2;
        const lo = s / 2, hi = r.height - s / 2; if (lo > hi) continue;
        for (let k = 0; k <= r.height / 12 && !v; k++) for (const sign of k ? [1, -1] : [1]) {
          const dy = want + sign * k * 12; if (dy < lo || dy > hi) continue;
          const cx = xs.find(x => free(x, dy, s)); if (cx !== undefined) { v = { cx, dy, s }; break; }
        }
        if (v) break;
      }
      it.lay = { key, v };
      return v;
    }

    // Read-only hook for scripts/a11y-check.mjs (g): each prop's box, in page coordinates.
    canvas.propsLayout = () => items.filter(it => it.lay?.v && it.spot.kind !== 'walkers').map(it => {
      const el = document.querySelector(it.spot.sel), r = el.getBoundingClientRect(), { cx, dy, s } = it.lay.v;
      const hw = s * (SPREAD[it.spot.kind] || 1.1) / 2;
      return { kind: it.spot.kind, sel: it.spot.sel, x0: cx - hw, x1: cx + hw, y0: r.top + scrollY + dy - s / 2, y1: r.top + scrollY + dy + s / 2 };
    });

    function frame(now) {
      raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now;
      const still = paused || reduce.matches;
      if (!still) t += dt;
      const dy = scrollY - lastY; lastY = scrollY; vel = vel * .85 + dy * .15; const v = still ? 0 : vel;
      const unit = (2 * Math.tan(THREE.MathUtils.degToRad(15)) * 20) / innerHeight; const phone = innerWidth < 720;
      for (const it of items) {
        const el = document.querySelector(it.spot.sel); if (!el) { it.g.visible = false; continue; }
        const r = el.getBoundingClientRect(); const lay = layout(it, el, r, phone); if (!lay) { it.g.visible = false; continue; }
        const px = lay.s, cx = lay.cx, cy = r.top + lay.dy;
        it.g.visible = cy > -px && cy < innerHeight + px; if (!it.g.visible) continue;
        it.g.position.set((cx - innerWidth / 2) * unit, -(cy - innerHeight / 2) * unit, 0); it.g.scale.setScalar(px * unit);
        const prog = THREE.MathUtils.clamp(1 - cy / innerHeight, 0, 1); const P = it.P;
        switch (it.spot.kind) {
          case 'filmstrip': for (let i = 0; i < 4; i++) { const c = P['c' + i]; c.rotation.z = -(i - 1.5) * (.15 + prog * .3); c.rotation.y = Math.sin(t * .6 + i) * .15; c.position.z = i * .02; } it.g.rotation.x = -.2; break;
          case 'reel': it.spin += .004 + Math.min(.02, Math.abs(v) * .002); P.a.rotation.set(.15, -.35, -it.spin); break;
          case 'palette': P.a.rotation.set(-.45 + Math.sin(t * .6) * .05, .15, .2 + Math.sin(t * .5) * .08); break;
          case 'clapper': P.hinge.rotation.z = .5 * Math.abs(Math.sin(prog * Math.PI * 2)); P.a.rotation.set(.1, -.3 + Math.sin(t * .4) * .06, -.05); break;
          case 'projector': P.r0.rotation.z = -t * .9; P.r1.rotation.z = -t * .9; P.a.rotation.set(.12, .45 + Math.sin(t * .4) * .05, 0); break;
          case 'popcorn': { const b = Math.abs(Math.sin(t * 1.6)); P.a.position.y = b * .08; P.a.scale.set(1 + (1 - b) * .025, 1 - (1 - b) * .03, 1 + (1 - b) * .025); P.a.rotation.set(.2, t * .35, 0); } break;
          case 'chair': P.a.rotation.set(.12, .7 + Math.sin(t * .5) * .08, Math.sin(t * .8) * .04); break;
          case 'brush': P.a.rotation.set(.1, t * .2, .5 + Math.sin(t * .9) * .08); break;
          case 'walkers': for (let i = 0; i < 2; i++) { const w = P['w' + i]; if (!w) break; w.g.position.x = ((t * .12 + w.off * .25) % 1.4) - .7; if (!still) walk(w.b, t * 5 + w.off); } break;
        }
      }
      renderer.render(scene, camera);
      if (!still && now < awakeUntil) raf = requestAnimationFrame(frame);
    }
    function wake() { awakeUntil = performance.now() + 1200; if (!raf && renderer) raf = requestAnimationFrame(frame); }
    const unsub = motionPaused.subscribe(v => { paused = v; wake(); });
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', size);
    return () => { unsub(); cancelAnimationFrame(raf); removeEventListener('scroll', wake); removeEventListener('resize', size);
      scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const m of Object.values(M)) m.dispose(); renderer.dispose(); };
  });
</script>

<canvas bind:this={canvas} class="movie-props" aria-hidden="true"></canvas>

<style>
  .movie-props { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 40; }
</style>
