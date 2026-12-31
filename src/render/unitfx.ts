import {
  Sprite, SpriteMaterial, AdditiveBlending, BufferAttribute, DoubleSide, CanvasTexture, SRGBColorSpace, Color, PlaneGeometry, Vector3, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, type Material, RepeatWrapping, RingGeometry, SphereGeometry, BufferGeometry, type Texture, Points, PointsMaterial, ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Entity, World } from '../sim/world';
import { DEFS } from '../data';
import { asBuilt, GRID_BEAMS, owned } from './models';
import type { View } from './views';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { fireBeat, flameMaterial, ofFire } from './ownfire';

/** A drop for death bursts: deep red ringed with near black, so it shows on pale sand, ice and dark rock alike. */
let dropTex: CanvasTexture | undefined;
export function dropTexture(): CanvasTexture {
  if (dropTex) return dropTex;
  const [c, g] = canvas2d(32);
  g.beginPath();
  g.arc(16, 16, 11, 0, Math.PI * 2);
  g.fillStyle = '#a3170f';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#1c0402';
  g.stroke();
  dropTex = new KeptTexture(c);
  dropTex.colorSpace = SRGBColorSpace;
  return dropTex;
}

/** A soft round spark, for the well's stars and geysers. */
let sparkTexture: CanvasTexture | undefined;
export function spark(): CanvasTexture {
  if (sparkTexture) return sparkTexture;
  const [c, g] = canvas2d(32);
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(230,200,255,0.8)');
  grad.addColorStop(1, 'rgba(160,80,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return (sparkTexture = new KeptTexture(c));
}

/** Swirling eddies drawn as spiral arcs, turned slowly over the pool. */
let eddyTexture: CanvasTexture | undefined;
function eddies(): CanvasTexture {
  if (eddyTexture) return eddyTexture;
  const [c, g] = canvas2d(128);
  g.translate(64, 64);
  for (let k = 0; k < 5; k++) {
    g.rotate((Math.PI * 2) / 5);
    g.beginPath();
    for (let a = 0; a < 3.2; a += 0.1) g.lineTo(Math.cos(a) * (8 + a * 15), Math.sin(a) * (8 + a * 15));
    g.strokeStyle = `rgba(255,220,255,${0.35 + 0.1 * k})`;
    g.lineWidth = 3;
    g.stroke();
  }
  eddyTexture = new KeptTexture(c);
  eddyTexture.center.set(0.5, 0.5);
  return eddyTexture;
}

let haloTexture: Texture | null = null;
/**
 * The Réserve psy at rest: its two bands of dotted light turn on themselves, the upper one the other way and
 * slower, inside a halo of cyan light that slowly swells and fades, phased per building. Render only.
 */
export function reserveFx(body: Object3D, seed: number): { group: Group; update(dt: number, t: number): void } {
  const group = new Group();
  const bands = [body.getObjectByName('psyband_0'), body.getObjectByName('psyband_1')];
  if (!haloTexture) {
    // Brightest at mid-height, fading out at the top and bottom of the shell.
    const [c, g] = canvas2d(1, 64);
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1, 64);
    haloTexture = new KeptTexture(c);
  }
  const halo = new Mesh(
    new CylinderGeometry(0.9, 0.9, 0.7, 32, 1, true),
    owned(new MeshBasicMaterial({ map: haloTexture, color: 0x5ae0ff, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide })),
  );
  halo.position.y = 0.46;
  halo.userData.noPick = true;
  group.add(halo);
  const phase = (seed * 2.399) % (Math.PI * 2);
  return {
    group,
    update(dt, t) {
      if (bands[0]) bands[0].rotation.y += dt * 0.9;
      if (bands[1]) bands[1].rotation.y -= dt * 0.6;
      const breath = 0.5 + 0.5 * Math.sin(t * 1.3 + phase); // a slow swell, about 5 s
      halo.scale.set(1 + 0.14 * breath, 1, 1 + 0.14 * breath);
      (halo.material as MeshBasicMaterial).opacity = 0.12 + 0.3 * breath;
    },
  };
}

/**
 * The life of an energy well: the glow at the bottom breathes unevenly, eddies turn on the pool, stars drift up
 * out of it and now and then a little geyser of sparks shoots up and falls back. Render only, seeded by the well.
 */
let bubbleTexture: CanvasTexture | undefined;
/** Bubbles on a clear ground, tiling top to bottom, for a liquid seen through glass. */
function bubbles(): CanvasTexture {
  if (bubbleTexture) return bubbleTexture;
  const [c, g] = canvas2d(64, 128);
  let r = 7;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 22; i++) {
    const [x, y, s] = [4 + rand() * 56, rand() * 128, 1.5 + rand() * 4.5];
    for (const dy of [-128, 0, 128]) {
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y + dy, s, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fillRect(x - s * 0.45, y + dy - s * 0.45, Math.max(1, s * 0.35), Math.max(1, s * 0.35)); // a glint
    }
  }
  bubbleTexture = new KeptTexture(c);
  bubbleTexture.wrapT = RepeatWrapping;
  return bubbleTexture;
}

/** The Assimilateur's boiling liquid, drawn over its glass and its surface: bright churning streaks twisted into a
 * vortex that turns round the vat (faster and tighter at the top), eddies breaking across it, a light flickering as it
 * boils and flaring with each surge. `surface` 1: the top, a spiral whirlpool round its middle. Additive. */
const BOIL_VERTEX = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BOIL_FRAGMENT = `uniform float time, surge, flicker, surface;
varying vec2 vUv;
void main() {
  float a, h;
  if (surface > 0.5) {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    a = atan(p.y, p.x);
    h = 1.0 - r; // the whirlpool's arms wind in towards the middle
    float arms = 0.5 + 0.5 * sin(3.0 * (a + 5.0 * r - time * (3.0 + 3.0 * surge)));
    float eddy = 0.5 + 0.5 * sin(a * 7.0 + r * 22.0 - time * 6.0) * sin(r * 13.0 + time * 3.1);
    float eye = smoothstep(0.0, 0.25, r); // a darker eye
    float v = (0.15 + 0.85 * pow(arms, 2.0) * eye + 0.35 * eddy) * (0.65 + 0.35 * flicker) * (1.0 + 0.9 * surge);
    v = min(v, 1.25);
    gl_FragColor = vec4(mix(vec3(0.0, 0.45, 0.8), vec3(0.55, 1.0, 1.0), clamp(v - 0.8, 0.0, 1.0)) * v, 1.0);
    return;
  }
  a = vUv.x * 6.2832;
  h = vUv.y;
  float twist = a + h * h * 4.0 + time * (1.6 + 2.5 * surge); // the vortex: turning, tighter towards the top
  float band = pow(0.5 + 0.5 * sin(twist * 3.0 + sin(h * 9.0 - time * 5.0) * 1.4), 3.0);
  float churn = 0.5 + 0.5 * sin(twist * 7.0 - h * 17.0 + time * 4.3) * sin(a * 5.0 + h * 11.0 - time * 7.1);
  float rise = pow(0.5 + 0.5 * sin(h * 26.0 - time * 9.0 + sin(a * 4.0 + time) * 2.0), 6.0); // gushes running up
  float v = (0.2 + 0.7 * band + 0.45 * churn * churn + 0.5 * rise) * (0.55 + 0.45 * flicker) * (1.0 + 0.9 * surge);
  v = min(v * (0.75 + 0.5 * h), 1.25); // brightest under the surface; capped, or a surge washed it white
  gl_FragColor = vec4(mix(vec3(0.0, 0.4, 0.75), vec3(0.55, 1.0, 1.0), clamp(v - 0.8, 0.0, 1.0)) * v, 1.0);
}`;

/** The vapour of light rising off the Assimilateur's vat in a surge: a shell round the glass, widening as it rises,
 * of thin strands climbing and fraying, faded out at its foot, its top and wherever the view grazes it, so it has no
 * edge anywhere (the user, 08/12: not round balls of light). `surge` sets how much of it there is. Additive. */
const VAPOUR_VERTEX = `varying vec2 vUv;
varying float vFacing;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const VAPOUR_FRAGMENT = `uniform float time, surge;
varying vec2 vUv;
varying float vFacing;
void main() {
  float a = vUv.x * 6.2832, h = vUv.y;
  // strands sway as they climb, more and more the higher they get
  float drift = sin(a * 3.0 + time * 0.7) * 0.6 + sin(h * 5.0 - time * 1.9) * 0.8 + h * h * 2.5 * sin(h * 7.0 + a * 2.0 - time * 2.4);
  float strands = pow(0.5 + 0.5 * sin(a * 11.0 + drift), 4.0) + 0.6 * pow(0.5 + 0.5 * sin(a * 6.0 - drift * 1.3 + 2.0), 3.0);
  float fray = smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(h * 9.0 - time * 3.2 + a * 2.0 + drift)); // torn into wisps higher up
  float fade = smoothstep(0.0, 0.2, h) * (1.0 - smoothstep(0.3, 1.0, h)) * smoothstep(0.05, 0.6, vFacing);
  float v = strands * mix(1.0, fray, h) * fade * surge * 0.7;
  gl_FragColor = vec4(vec3(0.25, 0.85, 1.0) * v, 1.0);
}`;

/**
 * The Z Assimilateur at work (its Blender model of 08/12, the glass vat on its lid): cyan liquid boiling hard in the
 * vat (the user, 08/12: more spectacular, eddies, a vortex, agitation, its light varying, a halo escaping now and then).
 * A vortex of bright streaks turns round the glass and a whirlpool on the surface (BOIL_FRAGMENT); bubbles sway up the
 * glass and burst at the surface; the light flickers as it boils. Every few seconds a surge: it all spins faster and
 * flares, the bubbles race, and a vapour of light breaks out of the vat round its glass and climbs, fraying
 * (VAPOUR_FRAGMENT). Bright, but capped so the
 * bloom haloes without whitening. The vat as modelled, in the body's frame; nothing shows while the building is still
 * being printed. No halo on the ground: a pale ring round its foot read as an unexplained white circle (the user).
 */
export function assimFx(body: Object3D, e: Entity): { group: Group; update(dt: number, t: number): void } {
  const group = new Group();
  group.userData.noPick = true;
  // The vat's liquid (radius, height, centre: tools/blender/z_assimilateur.py VR, FILL, VZ).
  const [r, h, y] = [0.2, 0.168, 0.867];
  const top = y + h / 2;
  const boil = (surface: number) =>
    owned(new ShaderMaterial({ uniforms: { time: { value: 0 }, surge: { value: 0 }, flicker: { value: 1 }, surface: { value: surface } }, vertexShader: BOIL_VERTEX, fragmentShader: BOIL_FRAGMENT, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  const wall = boil(0);
  const liquid = new Mesh(new CylinderGeometry(r * 1.01, r * 1.01, h, 48, 1, true), wall);
  liquid.position.y = y;
  const pool = boil(1);
  const surface = new Mesh(new PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), pool);
  surface.position.y = top + 0.003;
  const tex = owned(bubbles().clone());
  tex.needsUpdate = true;
  tex.wrapS = RepeatWrapping;
  const round = 6; // bubble strips round the glass, each the texture's 1:2
  tex.repeat.set(round, h / ((2 * Math.PI * r) / round) / 2);
  const rising = new Mesh(new CylinderGeometry(r * 1.02, r * 1.02, h, 32, 1, true), owned(new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending, color: 0x30d0ff })));
  rising.position.y = y;
  // The vapour of light a surge breaks out of the vat: round the glass, rising above the lid, widening.
  const vapour = owned(new ShaderMaterial({ uniforms: { time: { value: 0 }, surge: { value: 0 } }, vertexShader: VAPOUR_VERTEX, fragmentShader: VAPOUR_FRAGMENT, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  const vh = 0.55;
  const plume = new Mesh(new CylinderGeometry(r * 1.9, r * 1.08, vh, 48, 8, true), vapour);
  plume.position.y = y - h / 2 + vh / 2;
  group.add(liquid, surface, rising, plume);
  let seed = e.id * 9301 + 49297;
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  // Bubbles up the liquid against the glass (inside it they were hidden by the liquid's own mesh): from the bottom,
  // all round, each its own speed and sway.
  const n = 54;
  const pos = new Float32Array(n * 3);
  const home = new Float32Array(n * 4); // x, z, speed, phase
  const reset = (i: number, any?: boolean) => {
    const a = rand() * Math.PI * 2, d = r * (0.99 + 0.03 * rand());
    home.set([Math.cos(a) * d, Math.sin(a) * d, 0.18 + 0.22 * rand(), rand() * 6.28], i * 4);
    pos.set([home[i * 4], y - h / 2 + (any ? rand() * h : 0), home[i * 4 + 1]], i * 3);
  };
  for (let i = 0; i < n; i++) reset(i, true);
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(pos, 3));
  const loose = new Points(geom, owned(new PointsMaterial({ map: spark(), size: 0.06, transparent: true, depthWrite: false, blending: AdditiveBlending, color: 0xc8f8ff })));
  loose.frustumCulled = false;
  group.add(loose);
  // Bubbles bursting at the surface, along the glass where the game's camera sees them: each swells over a short
  // while, then pops and comes back elsewhere.
  const pops = Array.from({ length: 12 }, (_, i) => {
    const s = new Sprite(owned(new SpriteMaterial({ map: spark(), transparent: true, depthWrite: false, blending: AdditiveBlending, color: 0xd8fcff })));
    group.add(s);
    return { s, age: i / 12, life: 0.4 + 0.4 * rand() };
  });
  const place = (p: (typeof pops)[number]) => {
    const a = rand() * Math.PI * 2, d = r * (0.8 + 0.25 * rand());
    p.s.position.set(Math.cos(a) * d, top - 0.005, Math.sin(a) * d);
    p.life = 0.3 + 0.4 * rand();
    p.age = 0;
  };
  pops.forEach(place);
  pops.forEach((p, i) => (p.age = (i / pops.length) * p.life));
  let nextSurge = 1 + 2 * rand(), surgeAt = -9;
  for (const o of group.children) o.userData.noPick = true;
  body.add(group);
  return {
    group,
    update(dt, t) {
      group.visible = e.buildLeft === 0;
      if (!group.visible) return;
      // A surge every 2.5 to 6 s: up in a quarter second, down over about a second and a half.
      if (t >= nextSurge) {
        surgeAt = t;
        nextSurge = t + 2.5 + 3.5 * rand();
      }
      const since = t - surgeAt;
      const surge = since < 0.25 ? since / 0.25 : Math.exp(-(since - 0.25) * 2.2);
      // Its light flickering as it boils: three beats out of step, never quite repeating.
      const flicker = Math.min(1, Math.max(0, 0.55 + 0.25 * Math.sin(t * 11 + e.id) + 0.2 * Math.sin(t * 6.3 + 1.7) + 0.15 * Math.sin(t * 17.9)));
      for (const m of [wall, pool]) {
        m.uniforms.time.value = t + e.id * 3.1;
        m.uniforms.surge.value = surge;
        m.uniforms.flicker.value = flicker;
      }
      tex.offset.y -= dt * (0.45 + 0.9 * surge);
      (rising.material as MeshBasicMaterial).opacity = 0.45 + 0.2 * flicker + 0.2 * surge;
      vapour.uniforms.time.value = t + e.id * 3.1;
      vapour.uniforms.surge.value = 0.12 * flicker + surge; // a wisp always, a plume in a surge
      for (let i = 0; i < n; i++) {
        const j = i * 3, k = i * 4;
        const up = (pos[j + 1] - (y - h / 2)) / h; // faster as it nears the top
        pos[j + 1] += dt * home[k + 2] * (0.6 + up) * (1 + 2 * surge);
        pos[j] = home[k] + 0.014 * Math.sin(t * 9 + home[k + 3]);
        pos[j + 2] = home[k + 1] + 0.014 * Math.cos(t * 8 + home[k + 3]);
        if (pos[j + 1] > top) reset(i);
      }
      geom.getAttribute('position').needsUpdate = true;
      for (const p of pops) {
        p.age += dt * (1 + surge);
        if (p.age > p.life) place(p);
        const k = p.age / p.life;
        const size = 0.02 + 0.07 * k;
        p.s.scale.set(size, size, 1);
        (p.s.material as SpriteMaterial).opacity = k < 0.85 ? 0.5 + 0.4 * k : 0; // gone at once: popped
      }
    },
  };
}

export function wellFx(body: Object3D, seed: number): { group: Group; update(dt: number, t: number): void } {
  const group = new Group();
  group.userData.noPick = true;
  // Its own copies of the glowing materials, so each well breathes on its own.
  const glows: MeshStandardMaterial[] = [];
  body.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    if (m.emissive && m.emissive.getHex() !== 0) {
      o.material = owned(m.clone());
      glows.push(o.material as MeshStandardMaterial);
    }
  });
  const base = glows.map((m) => m.emissiveIntensity);
  const swirl = owned(eddies().clone());
  swirl.needsUpdate = true;
  const eddy = new Mesh(new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), owned(new MeshBasicMaterial({ map: swirl, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, color: 0xd8a0ff })));
  eddy.position.y = 0.09;
  group.add(eddy);
  // Particles: n stars drifting up, and a geyser of the same sparks from time to time.
  const n = 36;
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  const wild = new Uint8Array(n); // geyser sparks, under gravity
  let r = seed * 9301 + 49297;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const reset = (i: number, geyser?: [number, number]) => {
    const a = rand() * Math.PI * 2;
    const d = geyser ? 0.05 : rand() * 0.6;
    pos.set([(geyser?.[0] ?? 0) + Math.cos(a) * d, 0.08, (geyser?.[1] ?? 0) + Math.sin(a) * d], i * 3);
    vel.set(geyser ? [(rand() - 0.5) * 0.6, 1.6 + rand() * 1.2, (rand() - 0.5) * 0.6] : [(rand() - 0.5) * 0.08, 0.25 + rand() * 0.35, (rand() - 0.5) * 0.08], i * 3);
    wild[i] = geyser ? 1 : 0;
  };
  for (let i = 0; i < n; i++) {
    reset(i);
    pos[i * 3 + 1] = 0.08 + rand() * 2;
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(pos, 3));
  const stars = new Points(geom, owned(new PointsMaterial({ map: spark(), size: 0.16, transparent: true, depthWrite: false, blending: AdditiveBlending, color: 0xe8c8ff })));
  stars.frustumCulled = false;
  group.add(stars);
  let nextGeyser = 1 + rand() * 4;
  return {
    group,
    update(dt, t) {
      // Uneven breathing: two slow waves and a faster flicker.
      const pulse = 0.75 + 0.2 * Math.sin(t * 1.3 + seed) + 0.12 * Math.sin(t * 3.7 + seed * 2) + 0.06 * Math.sin(t * 11 + seed);
      glows.forEach((m, i) => (m.emissiveIntensity = base[i] * pulse));
      swirl.rotation += dt * 0.35;
      (eddy.material as MeshBasicMaterial).opacity = 0.2 + 0.18 * pulse;
      nextGeyser -= dt;
      if (nextGeyser <= 0) {
        // A geyser: a dozen sparks leap from one spot of the pool.
        const a = rand() * Math.PI * 2;
        const spot: [number, number] = [Math.cos(a) * rand() * 0.45, Math.sin(a) * rand() * 0.45];
        for (let k = 0; k < 12; k++) reset(Math.floor(rand() * n), spot);
        nextGeyser = 2 + rand() * 5;
      }
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        if (wild[i]) vel[j + 1] -= dt * 3; // geyser sparks arc up and fall back into the pool
        pos[j] += vel[j] * dt;
        pos[j + 1] += vel[j + 1] * dt;
        pos[j + 2] += vel[j + 2] * dt;
        if (pos[j + 1] > 2.4 || pos[j + 1] < 0.05) reset(i);
      }
      geom.getAttribute('position').needsUpdate = true;
    },
  };
}
/** The rally point's colour: cyan, as its line (render/overlay.ts) and its order mark (render/ordermarks.ts). */
const RALLY = 0x7fe8ff;
/** A soft round glow, white (tinted by its material): bright in the middle, fading smoothly, with a faint brighter
 * rim when `rim`. Made once each. */
const glows = new Map<boolean, CanvasTexture>();
function glowTexture(rim: boolean): CanvasTexture {
  let t = glows.get(rim);
  if (t) return t;
  const [c, g] = canvas2d(128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  const stops: [number, number][] = rim ? [[0, 0.7], [0.25, 0.4], [0.62, 0.12], [0.82, 0.3], [0.9, 0.12], [1, 0]] : [[0, 1], [0.3, 0.45], [0.65, 0.12], [1, 0]];
  for (const [at, a] of stops) grad.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  t = new KeptTexture(c);
  t.colorSpace = SRGBColorSpace;
  glows.set(rim, t);
  return t;
}
/**
 * Rally point marker: a slim beacon planted in the ground. A dark steel needle on a small hexagonal foot inlaid
 * with light, a lamp on top that flashes softly, a small holographic blade turning round the mast and a thin
 * ring on the ground that now and then breathes out a wider one. Animated by `animateRally`.
 */
export function rallyFlag(): Group {
  const flag = new Group();
  const steel = new MeshStandardMaterial({ color: 0x2c333c, metalness: 0.75, roughness: 0.35 });
  const light = (opacity: number) => new MeshBasicMaterial({ color: RALLY, transparent: true, opacity, depthWrite: false, side: DoubleSide });
  const flat = (inner: number, outer: number, opacity: number, y: number) => {
    const m = new Mesh(new RingGeometry(inner, outer, 48), light(opacity));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    return m;
  };
  const foot = new Mesh(new CylinderGeometry(0.13, 0.16, 0.06, 6), steel);
  foot.position.y = 0.03;
  const inlay = flat(0.07, 0.095, 0.9, 0.065);
  const mast = new Mesh(new CylinderGeometry(0.012, 0.03, 1, 6), steel);
  mast.position.y = 0.55;
  const collar = new Mesh(new CylinderGeometry(0.035, 0.035, 0.025, 8), new MeshBasicMaterial({ color: RALLY }));
  collar.position.y = 0.88;
  const lamp = new Mesh(new SphereGeometry(0.05, 10, 8), new MeshBasicMaterial({ color: RALLY }));
  lamp.position.y = 1.08;
  // The lamp's glow: a soft light round it, facing the camera, with no hard edge (it was a see-through ball).
  const halo = new Sprite(new SpriteMaterial({ map: glowTexture(false), color: RALLY, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  halo.position.y = 1.08;
  // At its foot, a halo on the ground: brightest by the stake, fading out to a faint rim (the user's choice of
  // 2026-11-28). Blended over the ground, not added: added cyan vanishes on the pale ground of the Lune or the Désert.
  const glow = new Mesh(new PlaneGeometry(1.3, 1.3), new MeshBasicMaterial({ map: glowTexture(true), color: RALLY, transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.015;
  // A small blade of light, hinged on the mast, turning slowly.
  const blade = new Group();
  blade.position.y = 0.72;
  blade.add(new Mesh(new BufferGeometry().setFromPoints([new Vector3(0.03, 0.07, 0), new Vector3(0.24, 0, 0), new Vector3(0.09, 0, 0), new Vector3(0.09, 0, 0), new Vector3(0.24, 0, 0), new Vector3(0.03, -0.07, 0)]), light(0.75)));
  const ring = flat(0.27, 0.295, 0.45, 0.02);
  const wave = flat(0.27, 0.29, 0.4, 0.02);
  flag.add(glow, foot, inlay, mast, collar, lamp, halo, blade, ring, wave);
  flag.userData.rally = { lamp, halo, blade, wave, glow };
  flag.traverse((o) => (o.userData.noPick = true));
  return flag;
}

/** The beacon's life: a soft flash of the lamp every 1.6 s, the blade turning, a ring breathing out and fading. */
export function animateRally(flag: Group, now: number, phase: number): void {
  const { lamp, halo, blade, wave, glow } = flag.userData.rally as Record<'lamp' | 'halo' | 'blade' | 'wave' | 'glow', Mesh>;
  const t = now / 1000 + phase;
  const flash = Math.exp(-((t % 1.6) * 6)); // 1 at the flash, fading quickly
  (lamp.material as MeshBasicMaterial).color.setHex(RALLY).lerp(WHITE, flash);
  (halo.material as SpriteMaterial).opacity = 0.35 + 0.5 * flash;
  halo.scale.setScalar(0.32 + 0.22 * flash);
  // The ground halo breathes slowly (every 3 s), never quite out.
  const breath = 0.5 + 0.5 * Math.sin(t * ((Math.PI * 2) / 3));
  (glow.material as MeshBasicMaterial).opacity = 0.5 + 0.25 * breath;
  glow.scale.setScalar(0.95 + 0.1 * breath);
  blade.rotation.y = t * 1.2;
  const k = (t / 2) % 1;
  wave.scale.setScalar(1 + 1.4 * k);
  (wave.material as MeshBasicMaterial).opacity = 0.4 * (1 - k) ** 2;
}
const WHITE = new Color(0xffffff);

/** Effects kept sober on the low graphics level (src/quality.ts): no embers, a fainter spill. Set once by main.ts. */
let lite = false;
export function setFxLite(on: boolean): void {
  lite = on;
}

/** A furnace mouth: a white-hot core low down, in orange going red and out at the rim. */
let mouthTexture: CanvasTexture | undefined;
function kilnMouth(): CanvasTexture {
  if (mouthTexture) return mouthTexture;
  const [c, g] = canvas2d(64);
  const grad = g.createRadialGradient(32, 38, 0, 32, 38, 30);
  grad.addColorStop(0, 'rgba(255,245,200,1)');
  grad.addColorStop(0.35, 'rgba(255,170,50,0.95)');
  grad.addColorStop(0.75, 'rgba(230,70,20,0.7)');
  grad.addColorStop(1, 'rgba(160,20,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  mouthTexture = new KeptTexture(c);
  mouthTexture.colorSpace = SRGBColorSpace;
  return mouthTexture;
}

/** A soft warm round glow, white at the heart: tinted by the material's colour. */
let warmTexture: CanvasTexture | undefined;
function warm(): CanvasTexture {
  if (warmTexture) return warmTexture;
  const [c, g] = canvas2d(64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return (warmTexture = new KeptTexture(c));
}

/** A building at work on a research (the head of its queue an upgrade), built. */
export function researching(e: Entity): boolean {
  return e.buildLeft === 0 && e.queue.length > 0 && DEFS[e.queue[0]]?.kind === 'upgrade';
}

/**
 * The Z Centre d'armement's forge: the furnace mouth glowing on the back wall inside the dome and flickering, a halo
 * round it, its warm light spilt on the floor out to the gate, and embers rising from it and drifting out. Rodin left the back wall
 * plain, so the mouth is drawn here, where the board has it (left of the arm), in the body's frame (glTF +Z forward,
 * the gate). Nothing shows while the building is being printed.
 * The forge works only while a research is under way (the user, 20/12: « garder les animations de soudure pour
 * lorsqu'une recherche est en cours »), its fire coming up and dying down over a second; a red warning lamp on the gate's
 * arch turns its beam round meanwhile (« une petite lampe rouge tournante du genre attention au dessus du portail »).
 */
export function forgeFx(body: Object3D, e: Entity): { group: Group; update(dt: number, t: number): void } {
  const group = new Group();
  const [x, y, z, w, h] = [-0.22, 0.45, -0.09, 0.62, 0.5]; // the mouth, on the back wall (measured on the model)
  const mouth = new Mesh(new PlaneGeometry(w, h), owned(new MeshBasicMaterial({ map: kilnMouth(), transparent: true, depthWrite: false, blending: AdditiveBlending })));
  mouth.position.set(x, y, z);
  const halo = new Sprite(owned(new SpriteMaterial({ map: warm(), transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, color: 0xff6a20 })));
  halo.scale.set(w * 2.6, h * 2.6, 1);
  halo.position.set(x, y, z + 0.15);
  // The spill: a long warm patch on the floor, from the furnace out through the gate.
  const spill = new Mesh(new PlaneGeometry(1.3, 1.7).rotateX(-Math.PI / 2), owned(new MeshBasicMaterial({ map: warm(), transparent: true, opacity: 0.3, depthWrite: false, blending: AdditiveBlending, color: 0xff7a30 })));
  spill.position.set(x * 0.6, 0.09, 0.55);
  group.add(spill, mouth, halo);
  const n = lite ? 0 : 14;
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  let r = e.id * 9301 + 49297;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const reset = (i: number) => {
    pos.set([x + (rand() - 0.5) * w * 0.7, y - h * 0.2 + rand() * h * 0.3, z + 0.05], i * 3);
    vel.set([(rand() - 0.5) * 0.1, 0.16 + rand() * 0.2, 0.3 + rand() * 0.25], i * 3); // drawn out through the gate
  };
  for (let i = 0; i < n; i++) {
    reset(i);
    pos[i * 3 + 1] += rand() * 0.5;
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(pos, 3));
  const embers = new Points(geom, owned(new PointsMaterial({ map: warm(), size: 6, sizeAttenuation: false, transparent: true, depthWrite: false, blending: AdditiveBlending, color: 0xffc060 })));
  embers.frustumCulled = false; // size in pixels: the game's orthographic camera ignores attenuation anyway
  embers.visible = n > 0;
  group.add(embers);
  const fire = new Group();
  fire.add(...group.children);
  group.add(fire);
  // The lamp: a squat dark base, a red dome, inside it a beam swept round, a glow on the dome when the beam faces out.
  const lamp = new Group();
  const [archY, archZ] = e.type === 'armementplus' ? [1.42, 0.89] : [1.0, 0.9];
  lamp.position.set(0, archY, archZ); // on the gate's arch, its top's middle (measured on the model; the Centre A+'s is larger)
  const dome = owned(new MeshStandardMaterial({ color: 0x3a0806, emissive: 0xff1a08, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.9 }));
  lamp.add(new Mesh(new CylinderGeometry(0.075, 0.09, 0.05, 10).translate(0, 0.025, 0), owned(new MeshStandardMaterial({ color: 0x2b2725, metalness: 0.6, roughness: 0.5 }))),
    new Mesh(new SphereGeometry(0.065, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.05, 0), dome));
  const sweep = new Group();
  sweep.position.y = 0.08;
  const beamMat = owned(new MeshBasicMaterial({ map: warm(), color: 0xff2a14, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  sweep.add(new Mesh(new PlaneGeometry(0.7, 0.16).translate(0.35, 0, 0), beamMat), new Mesh(new PlaneGeometry(0.7, 0.16).rotateX(Math.PI / 2).translate(0.35, 0, 0), beamMat));
  const flash = new Sprite(owned(new SpriteMaterial({ map: warm(), color: 0xff3018, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending })));
  flash.position.y = 0.08;
  lamp.add(sweep, flash);
  group.add(lamp);
  group.traverse((o) => (o.userData.noPick = true));
  group.userData.ownMaterials = true; // each forge's own: freed with a warm-up view too (EntityRenderer.clear)
  body.add(group);
  const seed = e.id * 1.7;
  let on = 0; // the forge's fire, 0 out to 1 roaring
  return {
    group,
    update(dt, t) {
      group.visible = e.buildLeft === 0;
      if (!group.visible) return;
      on = Math.max(0, Math.min(1, on + (researching(e) ? dt : -dt)));
      fire.visible = on > 0;
      // The lamp: lit at once, its beam a turn every 1.2 s; the dome flares as the beam faces the camera (from +x +z).
      const lit = researching(e);
      sweep.visible = lit;
      sweep.rotation.y = t * 5.2 + seed;
      const facing = Math.max(0, Math.cos(sweep.rotation.y + Math.PI / 4)) ** 4;
      dome.emissiveIntensity = lit ? 0.6 + 1.4 * facing : 0;
      beamMat.opacity = lit ? 0.55 : 0;
      (flash.material as SpriteMaterial).opacity = lit ? 0.9 * facing : 0;
      flash.scale.setScalar(0.15 + 0.35 * facing);
      if (!fire.visible) return;
      // A fire's flicker: a slow breath, two quicker waves and a fast shiver.
      const f = on * (0.78 + 0.1 * Math.sin(t * 1.1 + seed) + 0.07 * Math.sin(t * 4.3 + seed * 2) + 0.05 * Math.sin(t * 9.7 + seed * 3) + 0.03 * Math.sin(t * 23 + seed));
      (mouth.material as MeshBasicMaterial).opacity = on * Math.min(1, 0.75 + 0.3 * (f - 0.78) / 0.25);
      (halo.material as SpriteMaterial).opacity = 0.5 * f;
      halo.scale.set(w * (2.4 + 0.4 * f), h * (2.4 + 0.4 * f), 1);
      (spill.material as MeshBasicMaterial).opacity = (lite ? 0.22 : 0.4) * f;
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        pos[j] += (vel[j] + Math.sin(t * 2.3 + i) * 0.05) * dt;
        pos[j + 1] += vel[j + 1] * dt;
        pos[j + 2] += vel[j + 2] * dt;
        if (pos[j + 1] > 1.0 || pos[j + 2] > 1.3) reset(i); // under the dome's roof, or a little past the gate
      }
      if (n) geom.getAttribute('position').needsUpdate = true;
    },
  };
}

/**
 * The Z Centre d'optimisation's crystal breathing (the user, 20/12: « une animation lente de la luminosité du sommet »):
 * its glow rising and falling over 7 s, a soft cyan halo round it swelling with it. Nothing while it is printed.
 */
export function optimFx(body: Object3D, e: Entity): { group: Object3D; update(dt: number, t: number): void } {
  const group = new Group();
  const crystal = body.getObjectByName('cristal_glow') as Mesh | undefined;
  const src = crystal?.material as MeshStandardMaterial | undefined;
  const built = src && asBuilt(src);
  const mat = built && owned(built.clone());
  const base = src?.emissiveIntensity || 1;
  const lit = (src?.color ?? new Color()).clone();
  const halo = new Sprite(owned(new SpriteMaterial({ map: warm(), color: 0x5ff3ff, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending })));
  halo.position.set(0, 1.86, 0); // round the crystal (measured on the model: its tip at 2.0)
  halo.userData.noPick = true;
  group.add(halo);
  group.userData.ownMaterials = true;
  body.add(group);
  const phase = (e.id * 0.618) % 1;
  return {
    group,
    update(_dt, t) {
      group.visible = e.buildLeft === 0;
      if (!group.visible) return;
      if (crystal && mat && crystal.material === built) crystal.material = mat; // put on once built: the print puts its own back; the evolution (zmorph.ts) has its own on
      const breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 7 + phase));
      // dim to bright, the ring with it (the vigie, 20/12: too alike; then the user: « diminuer l'amplitude »)
      if (mat) (mat.emissiveIntensity = base * (0.3 + 1.3 * breath)), mat.color.copy(lit).multiplyScalar(0.6 + 0.4 * breath);
      (halo.material as SpriteMaterial).opacity = 0.08 + 0.42 * breath;
      halo.scale.setScalar(0.45 + 0.45 * breath);
    },
  };
}

/**
 * The Z Centre K's red beacon over its gate (the user 20/12: « prévoir une lumière rouge d'alerte sur le fronton du
 * portail, qui s'animera lors d'une recherche »): its glass (gyrophare_glow, tools/blender/z_centrek.py) dim at rest;
 * while a research is under way a beam swept round inside it, a turn every 1.2 s, the glass flaring and a flash as
 * the beam faces the camera, as the Centre d'armement's lamp. Nothing while it is printed.
 */
export function beaconFx(body: Object3D, e: Entity): { group: Object3D; update(dt: number, t: number): void } {
  const group = new Group();
  const glass = body.getObjectByName('gyrophare_glow') as Mesh | undefined;
  const src = glass?.material as MeshStandardMaterial | undefined;
  const mat = src ? owned(asBuilt(src).clone()) : undefined;
  // A plain red lens, as on H2: the baked map and its tint read orange in game.
  const lit = new Color(0xff1a0c);
  if (mat) { mat.map = null; mat.emissiveMap = null; mat.emissive.set(0xff1408); mat.needsUpdate = true; }
  const at = new Vector3();
  if (glass) {
    body.updateWorldMatrix(true, true);
    glass.geometry.computeBoundingBox();
    glass.geometry.boundingBox!.getCenter(at);
    body.worldToLocal(glass.localToWorld(at));
  }
  group.position.copy(at);
  const sweep = new Group();
  const beamMat = owned(new MeshBasicMaterial({ map: warm(), color: 0xff2a14, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  sweep.add(new Mesh(new PlaneGeometry(0.5, 0.1).translate(0.25, 0, 0), beamMat), new Mesh(new PlaneGeometry(0.5, 0.1).rotateX(Math.PI / 2).translate(0.25, 0, 0), beamMat));
  const flash = new Sprite(owned(new SpriteMaterial({ map: warm(), color: 0xff3018, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending })));
  group.add(sweep, flash);
  group.traverse((o) => (o.userData.noPick = true));
  group.userData.ownMaterials = true;
  body.add(group);
  const seed = e.id * 1.7;
  return {
    group,
    update(_dt, t) {
      group.visible = e.buildLeft === 0;
      if (!group.visible) return;
      if (glass && mat && glass.material !== mat) glass.material = mat; // put on once built: the print puts its own back
      // The Centre K researches nothing: it lights while it readies its next kit (its cooldown), or a research if one is ever given.
      const on = researching(e) || e.abilityCd > 0;
      sweep.visible = on;
      sweep.rotation.y = t * 5.2 + seed;
      const facing = Math.max(0, Math.cos(sweep.rotation.y + Math.PI / 4)) ** 4;
      if (mat) mat.color.copy(lit).multiplyScalar(on ? 0.55 + 0.45 * facing : 0.35);
      if (mat) mat.emissiveIntensity = on ? 0.8 + 2.2 * facing : 0.25;
      beamMat.opacity = on ? 0.55 : 0;
      (flash.material as SpriteMaterial).opacity = on ? 0.9 * facing : 0;
      flash.scale.setScalar(0.1 + 0.25 * facing);
    },
  };
}

/**
 * The Fontaine du Nil's pool (the user, 05/12: a natural spring of the Nile, clear, slightly turquoise and golden, not
 * the Temple's magic cyan), as a GLSL function of a point p of the unit disc (-1..1), the time t and where the stream
 * falls (fall, in the same disc): clear turquoise, deeper in the middle, golden sand showing through at its shallow
 * rim; golden caustic threads drifting over it; rings spreading from where the stream falls, and its foam. Light added
 * (emissive) over the water's own lit colour, dimmed.
 */
const NILE_WATER_GLSL = `
  float nwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float nwNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(nwHash(i), nwHash(i + vec2(1.0, 0.0)), f.x), mix(nwHash(i + vec2(0.0, 1.0)), nwHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 nileWater(vec2 p, float t, vec2 fall) {
    float r = length(p);
    vec2 q = p + 0.04 * vec2(sin(t * 0.7 + p.y * 3.0), cos(t * 0.6 + p.x * 3.0));
    float n1 = nwNoise(q * 4.0 + vec2(t * 0.22, t * 0.1)), n2 = nwNoise(q * 5.3 - vec2(t * 0.15, t * 0.27) + 3.7);
    float caustic = pow(1.0 - min(1.0, abs(n1 - n2) * 3.2), 6.0);
    // pebbles on the bottom (a Voronoi of rounded stones, the cracks dark), seen through the water, clearest where shallow
    vec2 pg = q * 9.0, pc = floor(pg); float f1 = 9.0, f2 = 9.0; float pid = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 cc = pc + vec2(float(i), float(j)); vec2 o = cc + 0.5 + 0.8 * (vec2(nwHash(cc), nwHash(cc + 7.3)) - 0.5);
      float dd = length(pg - o);
      if (dd < f1) { f2 = f1; f1 = dd; pid = nwHash(cc + 3.1); } else if (dd < f2) f2 = dd;
    }
    float stone = smoothstep(0.02, 0.16, f2 - f1);
    vec3 peb = mix(vec3(0.30, 0.42, 0.26), vec3(0.62, 0.80, 0.50), pid) * (0.45 + 0.55 * stone);
    float shallow = smoothstep(0.15, 0.95, r);
    // deep saturated turquoise in the middle, a clear light turquoise at the rim
    vec3 c = mix(vec3(0.0, 0.34, 0.36), vec3(0.0, 0.80, 0.52), shallow);
    c = mix(c, c * peb * 1.9, 0.25 + 0.45 * shallow);
    c = mix(c, vec3(0.62, 0.58, 0.36), smoothstep(0.86, 1.0, r) * 0.5); // the sand at the very edge
    c += vec3(0.6, 1.0, 0.7) * caustic * (0.08 + 0.14 * shallow);
    // the sky's glints on the ripples, drifting
    float g = nwNoise(q * 11.0 + vec2(t * 0.5, -t * 0.35)) * nwNoise(q * 7.0 - vec2(t * 0.3, t * 0.4) + 5.1);
    c += vec3(0.7, 1.0, 0.95) * smoothstep(0.5, 0.66, g) * 0.3;
    float d = length(p - fall);
    c += vec3(0.0, 0.6, 0.5) * exp(-d * d * 6.0) * 0.3;
    c += vec3(0.75, 0.95, 0.9) * pow(0.5 + 0.5 * sin(d * 26.0 - t * 4.2), 8.0) * exp(-d * 3.0) * 0.45;
    // drops thrown up round the fall, landing out of it and fading, each on its own beat
    for (int k = 0; k < 9; k++) {
      float fk = float(k), cyc = t * 1.4 + nwHash(vec2(fk, 1.7)), ph = fract(cyc);
      float a = 6.2832 * nwHash(vec2(fk, floor(cyc) + 3.1));
      vec2 dp = fall + vec2(cos(a), sin(a)) * (0.03 + 0.15 * ph);
      float dd = length(p - dp);
      c += vec3(0.9, 1.0, 0.95) * exp(-dd * dd * 1500.0) * (1.0 - ph) * 1.3;
    }
    c += vec3(0.9, 1.0, 0.95) * exp(-d * d * 90.0) * (0.55 + 0.2 * sin(t * 9.0) * nwNoise(p * 30.0 + t * 6.0));
    return c;
  }`;

/** The Fontaine's stream, uv.x round it and uv.y 1 at the spout, 0 where it falls in: light bands running down it, glints. */
const NILE_STREAM_GLSL = `
  vec3 nileStream(vec2 uv, float t) {
    float s = nwNoise(vec2(uv.x * 8.0, uv.y * 10.0 + t * 4.0)) * 0.6 + nwNoise(vec2(uv.x * 15.0 + 2.0, uv.y * 22.0 + t * 6.5)) * 0.4;
    float bands = pow(0.5 + 0.5 * sin((uv.y + t * 0.9) * 38.0 + s * 4.0), 5.0); // y + t constant on a band: they run down
    vec3 c = mix(vec3(0.05, 0.55, 0.55), vec3(0.88, 1.0, 0.97), max(smoothstep(0.5, 0.85, s), bands * 0.75));
    float spark = step(0.92, nwHash(floor(vec2(uv.x * 12.0, (uv.y + t * 1.2) * 36.0))));
    c += vec3(1.0) * spark * (0.4 + 0.3 * sin(t * 23.0 + uv.x * 40.0));
    return c * (0.75 + 0.35 * (1.0 - uv.y));
  }`;

/**
 * The stream's shape alive (uv.y 1 at the spout, 0 in the pool; its ends stay put): bowed a little further out of the
 * spout (+Z, the spout's way), a slight wave running down it, its width breathing.
 */
const NILE_STREAM_VERTEX = `
  float sF = 1.0 - uv.y;
  transformed.z += 0.05 * sF * (1.0 - sF) * 4.0 * (1.0 - sF);
  transformed.x += sin(pTime * 6.0 - sF * 9.0) * 0.006 * sF * (1.0 - sF) * 4.0;
  transformed += objectNormal * 0.004 * sin(pTime * 9.0 - sF * 14.0) * (0.4 + sF);`;

/** Where the stream falls in the pool, in its disc (tools/blender/dieux/fontaine_nil: the impact's uv, x 2 - 1). */
const FALL = '0.018, 0.036';

/**
 * The Fontaine du Nil (the user, 05/12): its pool's water (fontaine_eau, UVs its disc's square) as nileWater, the stream
 * out of its spout (fontaine_filet) running, its papyrus (fontaine_papyrus, Yggdrasill-like cards on thin stems)
 * swaying in the wind, the tips most (each vertex's stem phase and height up it in its second UVs, made aSway). Only
 * those parts' own materials change (this view's copies, one uniform): no draw added. None on the low graphics level
 * (still water, still papyrus); nothing while it is built (the growth swaps the materials and gives the originals back
 * at the end, so the copies go on once it stands).
 */
export function fontaineFx(body: Object3D, e: Entity): { group: Group; update(dt: number, t: number): void } | null {
  if (lite) return null;
  const parts: [Mesh, MeshStandardMaterial][] = [];
  const pTime = { value: 0 };
  body.traverse((o) => {
    const mesh = o as Mesh, src = mesh.material as MeshStandardMaterial | undefined;
    const name = src?.name;
    if (name !== 'fontaine_eau' && name !== 'fontaine_filet' && name !== 'fontaine_papyrus') return;
    const mat = owned(asBuilt(src!).clone());
    if (name === 'fontaine_papyrus') {
      const g = mesh.geometry;
      if (!g.getAttribute('aSway') && g.getAttribute('uv1')) g.setAttribute('aSway', g.getAttribute('uv1'));
      if (!g.getAttribute('aSway')) return;
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.pTime = pTime;
        sh.vertexShader = `uniform float pTime;\nattribute vec2 aSway;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        float w = aSway.y * aSway.y, ph = aSway.x * 6.2832;
        transformed.xz += (vec2(sin(pTime * 1.3 + ph), cos(pTime * 1.05 + ph * 1.7)) * 0.055 + vec2(0.04, 0.015) * (0.5 + 0.5 * sin(pTime * 0.55 + ph * 0.3))) * w;
        transformed.y -= 0.01 * w * (0.5 + 0.5 * sin(pTime * 1.3 + ph));`);
      };
    } else {
      const water = name === 'fontaine_eau';
      // the sky's sheen whitened the pool to a pale cyan: a satin surface, its colour its own
      Object.assign(mat, { roughness: water ? 0.85 : 0.6, envMapIntensity: water ? 0.05 : 0.25 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.pTime = pTime;
        sh.vertexShader = `uniform float pTime;\nvarying vec2 pUv;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n  pUv = uv;${water ? '' : NILE_STREAM_VERTEX}`);
        sh.fragmentShader = `uniform float pTime;\nvarying vec2 pUv;\n${NILE_WATER_GLSL}\n${NILE_STREAM_GLSL}\n${sh.fragmentShader}`
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance = ${water ? `nileWater(pUv * 2.0 - 1.0, pTime, vec2(${FALL})) * 0.42` : 'nileStream(pUv, pTime) * 0.8'};
          diffuseColor.rgb *= ${water ? '0.0' : '0.3'};`);
      };
    }
    mat.customProgramCacheKey = () => name!;
    parts.push([mesh, mat]);
  });
  if (!parts.length) return null;
  const seed = (e.id * 0.618) % 1;
  return {
    group: new Group(),
    update(_dt, t) {
      if (e.buildLeft > 0) return;
      for (const [mesh, mat] of parts) if (mesh.material !== mat) mesh.material = mat;
      pTime.value = t + seed * 40;
    },
  };
}

/**
 * The Mastodonte's two rear engines burning: an amber jet out of each nozzle (a hot core and a trail of additive glows),
 * flickering, while it flies somewhere; none while it hovers. Never cyan (the user 23/12: « Pas de cyan dans les réacteurs. »).
 * The nozzles are where the model has them (body frame, glTF +Z forward, so the back is -Z).
 */
export function thrusterFx(body: Object3D, e: Entity): { group: Group; update(dt: number, t: number): void } {
  const group = new Group();
  // Per nozzle: a white-hot core, then a trail of amber glows shrinking and fading back along the jet.
  const jets: Sprite[][] = [];
  // its two engines' nozzles between its spurs (tools/blender/z_mastodonte_2.py engine()), each 0.08 in radius
  const [NX, NY, NZ, W] = [0.108, 0.823, -0.5, 0.42];
  for (const x of [-NX, NX]) {
    const trail: Sprite[] = [];
    for (let k = 0; k < 7; k++) {
      const s = new Sprite(owned(new SpriteMaterial({ map: warm(), transparent: true, depthWrite: false, blending: AdditiveBlending, color: k ? 0xff8a28 : 0xfff4e0 })));
      s.position.set(x, NY, NZ);
      group.add(s);
      trail.push(s);
    }
    jets.push(trail);
  }
  group.traverse((o) => (o.userData.noPick = true));
  body.add(group);
  let [lx, ly, power] = [e.x, e.y, 0];
  const seed = e.id * 1.3;
  return {
    group,
    update(dt, t) {
      const moving = e.x !== lx || e.y !== ly;
      [lx, ly] = [e.x, e.y];
      power += ((moving ? 1 : 0) - power) * Math.min(1, dt * 3);
      group.visible = power > 0.02; // none at rest: they grow in as it sets off and die down as it stops
      for (const [i, trail] of jets.entries()) {
        const f = 0.85 + 0.1 * Math.sin(t * 23 + seed + i * 2) + 0.05 * Math.sin(t * 41 + i);
        const len = (0.2 + 0.9 * power) * f;
        for (const [k, s] of trail.entries()) {
          const u = k / (trail.length - 1);
          s.position.z = NZ - len * u;
          const size = (k ? 0.5 - 0.25 * u : 0.4) * (0.7 + 0.4 * power) * f * W;
          s.scale.set(size, size, 1);
          (s.material as SpriteMaterial).opacity = (k ? (0.7 - 0.5 * u) : 0.9) * (0.35 + 0.65 * power);
        }
      }
    },
  };
}

/** The Z Espion's eye (tools/blender/z_espion.py EYE, in the body's frame): its place just over the lens, how far
 * it looks up (rad), its halo's radius (out before the grey ring's edge) and its hole's (the dark pupil, left as painted),
 * seconds a breath, and the halo's opacity at its lowest and highest. */
const SPY_EYE = { at: [0, 0.195, 0.1395], up: 0.1, r: 0.046, pupil: 0.0085, period: 4.5, low: 0.04, high: 0.32 } as const;
let spyRing: RingGeometry | undefined;
/**
 * The Z Espion's red eye breathing slowly, faintly (the user 25/12: « lui rajouter une petite lueur rouge faible qui
 * pulse lentement »): a soft red ring over the iris, no light cast on the scene. A mesh, not a sprite, so toCorpse puts
 * it out with the unit; `fx_glow`, so a cloak leaves it alone. None on the low graphics level: the painted eye alone.
 */
export function spyEyeFx(body: Object3D, e: { id: number }): { group: Object3D; update(dt: number, t: number): void } | undefined {
  if (lite) return undefined;
  const glow = new Mesh((spyRing ??= new RingGeometry(SPY_EYE.pupil, SPY_EYE.r, 20)), owned(new MeshBasicMaterial({ map: warm(), color: 0xff2418, transparent: true, depthWrite: false, blending: AdditiveBlending })));
  glow.name = 'fx_glow';
  glow.userData.noPick = true;
  glow.position.set(...SPY_EYE.at);
  glow.rotation.x = -SPY_EYE.up;
  body.add(glow);
  return {
    group: glow,
    update(_dt, t) {
      const k = 0.5 + 0.5 * Math.sin((t * 2 * Math.PI) / SPY_EYE.period + e.id * 2.4);
      glow.material.opacity = SPY_EYE.low + (SPY_EYE.high - SPY_EYE.low) * k;
    },
  };
}

/** The Coléoptère's wings' beat: beats a second, how far off their rest (rad), the hind pair's delay (rad). */
const WINGS = { rate: 11, beat: 0.42, lift: 0.1, twist: 0.3, lag: 1.3 };
/**
 * The Coléoptère's four wings (`zaile_<0 front, 1 back>_<l|r>`, tools/blender/z_coleoptere_s2.py) beating as a hornet's,
 * for want of any engine (Adrien 22/12): each about its ball joint, both sides together, the hind pair just after, its
 * leading edge dipping on the way down. A beat's place comes from the time alone, so a view drawn at half rate keeps it.
 */
export function wingFx(body: Object3D, e: { id: number }): { group: Object3D; update(dt: number, t: number): void } | undefined {
  const wings = [0, 1].flatMap((back) => ([['l', 1], ['r', -1]] as const).map(([s, side]) => ({ o: body.getObjectByName(`zaile_${back}_${s}`), back, side })));
  if (wings.some((w) => !w.o)) return undefined;
  return {
    group: new Group(), // nothing added to the body
    update(_dt, t) {
      for (const { o, back, side } of wings) {
        const p = t * WINGS.rate * 2 * Math.PI + e.id * 2.4 - back * WINGS.lag;
        o!.rotation.set(-Math.cos(p) * WINGS.twist * WINGS.beat, 0, side * (WINGS.lift + WINGS.beat * Math.sin(p)));
      }
    },
  };
}

/**
 * Magic water, luminous and alive (the user, 05/12: « de l'eau, mais un peu magique, lumineuse, en s'inspirant des
 * VFX »), as a GLSL function of a point p of the unit disc (-1..1) and the time t: a deep cyan swirling slowly, bright
 * caustic threads drifting over it, rings rising from its middle, a wellspring breathing at its centre, glints and a lit
 * rim. Its colour is light added (emissive). Shared, so the Fontaine du Nil's water may take it up.
 */
const MAGIC_WATER_GLSL = `
  float mwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float mwNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mwHash(i), mwHash(i + vec2(1.0, 0.0)), f.x), mix(mwHash(i + vec2(0.0, 1.0)), mwHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 magicWater(vec2 p, float t) {
    float r = length(p);
    float a = t * 0.2 + (1.0 - r) * 1.4; // the swirl, faster towards the middle
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    float n1 = mwNoise(q * 3.2 + vec2(t * 0.35, 0.0)), n2 = mwNoise(q * 4.7 - vec2(0.0, t * 0.42) + 3.7);
    float caustic = pow(1.0 - min(1.0, abs(n1 - n2) * 3.0), 5.0);
    float rings = pow(0.5 + 0.5 * sin(r * 20.0 - t * 2.6), 10.0) * (1.0 - r);
    vec3 c = mix(vec3(0.0, 0.07, 0.14), vec3(0.25, 0.9, 1.0), 0.08 + 0.6 * caustic + 0.35 * rings);
    c += vec3(0.5, 1.0, 1.0) * exp(-r * r * 16.0) * (0.35 + 0.25 * sin(t * 1.7));
    vec2 g = q * 7.0 + vec2(t * 0.4, -t * 0.3);
    vec2 f = fract(g) - 0.5;
    float h = mwHash(floor(g));
    c += vec3(0.85, 1.0, 1.0) * step(0.86, h) * exp(-dot(f, f) * 60.0) * (0.5 + 0.5 * sin(t * 4.0 + h * 40.0)) * 1.4;
    c += vec3(0.4, 0.95, 1.0) * smoothstep(0.8, 1.0, r) * 0.3;
    return c;
  }`;

/** The Temple primordial's flame over its water: chosen (the user, 06/12: « eau + flamme »); `?sansflamme` or
 * VITE_PRIMORDIAL_FLAMME=0 shows the water alone. */
const FLAME = import.meta.env.VITE_PRIMORDIAL_FLAMME !== '0' && !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('sansflamme'));

/**
 * The Temple primordial's fountain (the user, 05/12): the water of its altar's basin (primordial_eau, a disc in
 * primordial-meshy.glb, UVs its square) made magicWater; with it (FLAME), the board's flame of cyan light rising over it
 * (primordial_flamme, a quad standing on the water, hidden otherwise) turned to face the eye, flickering, motes rising
 * in it. Only those two parts' own materials change (this view's copies, one shared time uniform): no draw added but
 * the flame's quad when tried. None on the low graphics level (the glb's still cyan water, no flame); nothing while it
 * is built (the growth swaps the materials and gives the originals back at the end, so the copies go on once it stands).
 */
export function primordialFx(body: Object3D, e: Entity, flame = FLAME): { group: Group; update(dt: number, t: number): void } | null {
  if (lite) return null;
  let water: Mesh | undefined;
  let fire: Mesh | undefined;
  body.traverse((o) => {
    const name = ((o as Mesh).material as MeshStandardMaterial | undefined)?.name;
    if (name === 'primordial_eau') water = o as Mesh;
    if (name === 'primordial_flamme') fire = o as Mesh;
  });
  if (!water) return null;
  const seed = (e.id * 0.618) % 1;
  const pTime = { value: 0 };
  const src = water.material as MeshStandardMaterial;
  const mat = owned(asBuilt(src).clone());
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.pTime = pTime;
    sh.vertexShader = `varying vec2 pUv;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  pUv = uv;');
    sh.fragmentShader = `uniform float pTime;\nvarying vec2 pUv;\n${MAGIC_WATER_GLSL}\n${sh.fragmentShader}`
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance = magicWater(pUv * 2.0 - 1.0, pTime) * 0.75;
      diffuseColor.rgb *= 0.25;`);
  };
  mat.customProgramCacheKey = () => 'primordial-water';
  let fireMat: ShaderMaterial | undefined;
  if (flame && fire) {
    fire.geometry.computeBoundingBox();
    const box = fire.geometry.boundingBox!;
    fireMat = owned(new ShaderMaterial({
      uniforms: { pTime, pFoot: { value: new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2) } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      // The quad turned about the vertical through its foot to face the eye, the model's scale in; v2 (the vigie, 05/12:
      // v1 could hardly be seen) stretched here 1.25 wide, 3.2 high, rising well over the architrave, the glb's quad
      // kept small so the temple's bounds (its building site) stay its stone's.
      vertexShader: `uniform vec3 pFoot;
        varying vec2 pUv;
        void main() {
          pUv = uv;
          vec3 d = position - pFoot;
          float half_w = length(d.xz);
          float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
          vec4 foot = viewMatrix * modelMatrix * vec4(pFoot, 1.0);
          vec3 up = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
          vec3 right = normalize(cross(vec3(0.0, 0.0, -1.0), up));
          foot.xyz += right * (uv.x - 0.5) * 2.0 * half_w * sx * 1.25 + up * d.y * sy * 3.2;
          gl_Position = projectionMatrix * foot;
        }`,
      fragmentShader: `uniform float pTime;
        varying vec2 pUv;
        ${MAGIC_WATER_GLSL}
        void main() {
          float y = 1.0 - pUv.y, x = pUv.x - 0.5; // glTF's v runs downward
          float t = pTime;
          // v2 (the vigie, 05/12): a column of cyan light rising well over the roof, narrowing, its edges waving.
          float sway = (0.07 * sin(y * 8.0 - t * 3.3) + 0.05 * (mwNoise(vec2(y * 5.0 - t * 1.6, 3.7)) - 0.5)) * y;
          float w = mix(0.4, 0.1, pow(y, 0.75)) * (0.8 + 0.45 * mwNoise(vec2(x * 4.0 + 9.0, y * 6.0 - t * 2.6)));
          float d = abs(x - sway) / w;
          float n = mwNoise(vec2(x * 6.0, y * 5.0 - t * 2.2));
          float tongue = pow(mwNoise(vec2(x * 11.0, y * 2.5 - t * 3.0)), 3.0);
          float fade = smoothstep(0.0, 0.04, y) * (1.0 - smoothstep(0.55, 1.0, y));
          float body = exp(-d * d * 1.8) * (0.6 + 0.6 * n + 1.2 * tongue) * fade;
          // A clear core, white-cyan, strongest near the water.
          float core = exp(-d * d * 9.0) * (1.0 - smoothstep(0.25, 0.85, y)) * smoothstep(0.0, 0.03, y);
          // Sparks climbing it: a dot in some cells of a grid rising up the quad, drifting side to side.
          vec2 g = vec2(pUv.x * 5.0, y * 14.0 - t * 2.0);
          float h = mwHash(floor(g));
          vec2 f = fract(g) - vec2(0.5 + 0.3 * sin(t * 3.0 + h * 20.0), 0.5);
          float spark = step(0.78, h) * exp(-dot(f, f) * 60.0) * (1.0 - y) * smoothstep(0.45, 0.1, abs(x));
          vec3 c = vec3(0.05, 0.85, 0.95) * body * 1.05 + vec3(0.6, 1.0, 1.0) * (core * 0.8 + spark * 2.0);
          gl_FragColor = vec4(c * (0.85 + 0.15 * sin(pTime * 2.3)), 1.0);
        }`,
    }));
  }
  return {
    group: new Group(),
    update(_dt, t) {
      if (e.buildLeft > 0) return;
      if (water!.material !== mat) water!.material = mat;
      if (fireMat && fire!.material !== fireMat) {
        fire!.material = fireMat;
        fire!.visible = true;
        fire!.frustumCulled = false; // drawn past its quad's own bounds
      }
      pTime.value = t + seed * 40;
    },
  };
}

/** The Artefacterie's ring of fire (artefacterie_rocher.py: its bed of embers' middle radius and height, its marble step's bearing). */
const FORGE_RING = { r: 1.31, y: 0.15, n: 56, step: Math.PI / 2, gap: 0.2 };
/** Its drop hammer (artefacterie_rocher.py `pilon`, modelled raised): how far it falls, where it strikes, a blow's length (s). */
const HAMMER = { stroke: 0.5, x: -0.036, y: 0.735, z: 0.553, beat: 1.7, hit: 0.36 };

/** How far down the hammer is (0 raised, 1 on the anvil) `s` seconds into a blow: held a moment, dropped faster and
 * faster, a small rebound, then hauled up slowly. */
export function hammerDrop(s: number): number {
  const fall = (s - 0.2) / (HAMMER.hit - 0.2);
  if (fall <= 0) return 0;
  if (fall < 1) return fall * fall;
  const back = (s - HAMMER.hit) / 0.14;
  if (back < 1) return 1 - 0.24 * back * (1 - back);
  const up = Math.min(1, Math.max(0, (s - 0.68) / (HAMMER.beat - 0.72)));
  return 1 - up * up * (3 - 2 * up);
}

/** The blow's sparks: hot streaks thrown out from under the hammer, falling and cooling in the flames' own colours,
 * moved by the graphics card from `since` (seconds from the blow) alone; one draw. */
function blowSparks(since: { value: number }, n: number): Mesh {
  const speed = new Float32Array(n * 12), corner = new Float32Array(n * 8), index: number[] = [];
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => fireBeat(i * 7.3 + 91, k * 3.7)[0] / 40;
    const a = ((i + 2 * rnd(1)) / n) * Math.PI * 2, out = 0.6 + rnd(2) * 1.7, up = 0.2 + rnd(3) ** 2 * 2.6;
    for (let c = 0; c < 4; c++) {
      speed.set([Math.cos(a) * out, up, Math.sin(a) * out], (i * 4 + c) * 3);
      corner.set([c & 1, c >> 1], (i * 4 + c) * 2);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
  }
  // all at its middle, or the building's bounds would take their speeds for places
  const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(n * 12), 3)).setAttribute('speed', new BufferAttribute(speed, 3)).setAttribute('uv', new BufferAttribute(corner, 2)).setIndex(index);
  const mat = owned(new ShaderMaterial({
    uniforms: { since }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: `attribute vec3 speed;
uniform float since;
varying vec2 vUv;
varying float vHeat;
vec3 at(float t) { return speed * (0.12 + t * (1.0 - 0.45 * t)) + vec3(0.0, -2.4 * t * t, 0.0); }
void main() {
  vUv = uv;
  float life = 0.38 + 0.4 * fract(speed.x * 7.3 + speed.z * 3.1);
  vHeat = 1.0 - since / life;
  vec4 a = modelViewMatrix * vec4(at(since), 1.0), b = modelViewMatrix * vec4(at(max(0.0, since - 0.1)), 1.0);
  vec2 way = normalize(a.xy - b.xy + vec2(1e-5));
  vec4 p = mix(b, a, uv.y);
  p.xy += vec2(-way.y, way.x) * (uv.x - 0.5) * (0.005 + 0.019 * uv.y) * step(0.0, vHeat);
  gl_Position = projectionMatrix * p;
}`,
    fragmentShader: `varying vec2 vUv;
varying float vHeat;
void main() {
  float thin = 1.0 - abs(vUv.x - 0.5) * 2.0;
  vec3 col = mix(vec3(1.0, 0.2, 0.015), vec3(1.0, 0.55, 0.1), smoothstep(0.0, 0.45, vHeat));
  col = mix(col, vec3(1.0, 0.9, 0.62), smoothstep(0.7, 1.0, vHeat) * vUv.y);
  gl_FragColor = vec4(col * 1.6, smoothstep(0.0, 0.5, thin) * vUv.y * vUv.y * smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.25, vHeat));
  #include <colorspace_fragment>
}`,
  }));
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false; // it flies out of its bounds
  return mesh;
}

/**
 * The Artefacterie's ring of fire (539, the user 24/12): the braziers' flames (render/ownfire.ts), one small tongue
 * after another round its bed of embers but for the marble step, of uneven heights as on its board, each on its own
 * beat; higher while it prepares (abilityCd, after giving an artefact), as its former ring turned faster. One draw, on
 * the low graphics level too (without its fire it would be another building). None while it is built.
 */
export function artefactFx(body: Object3D, e: Entity): { group: Group; update(dt: number, t: number): void } {
  const { r, y, n, step, gap } = FORGE_RING;
  const time = { value: 0 }, forge = { value: 0 };
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => fireBeat(i, k)[0] / 40; // 0 to 1, the same every game
    const a = (i / n) * Math.PI * 2 + (rnd(1) - 0.5) * 0.06, tall = [0.28, 0.38, 0.52, 0.7, 0.95][(i * 2 + (i % 7)) % 5] * (0.8 + rnd(2) * 0.35);
    const off = Math.abs(((a - step + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (off < gap) continue;
    const at = r + (rnd(3) - 0.5) * 0.06, x = Math.cos(a) * at, z = Math.sin(a) * at, wide = 0.14 + tall * 0.45;
    const quad = ofFire(new PlaneGeometry(wide, tall), x, z).translate(x, y + tall / 2, z);
    parts.push(quad.setAttribute('flame', new BufferAttribute(Float32Array.from({ length: 8 }, (_, k) => (k & 1 ? tall : wide)), 2)));
  }
  const mat = owned(flameMaterial(time, true));
  const flames = new Mesh(mergeGeometries(parts)!, mat);
  const group = new Group().add(flames);
  flames.userData.noPick = flames.userData.noAo = true;
  const hammer = body.getObjectByName('pilon'), rest = hammer?.position.y ?? 0;
  const since = { value: 9 };
  const sparks = blowSparks(since, lite ? 20 : 60);
  // the blow's flash: a white-hot heart in an orange glow, before the anvil, which would hide it
  const flash = [0xff7a20, 0xffdca0].map((color) => new Sprite(owned(new SpriteMaterial({ map: warm(), color, transparent: true, depthWrite: false, blending: AdditiveBlending }))));
  const blow = new Group().add(sparks, ...flash);
  blow.position.set(HAMMER.x, HAMMER.y, HAMMER.z);
  for (const f of flash) f.position.set(-0.05, 0.18, 0.32);
  blow.traverse((o) => (o.userData.noPick = o.userData.noAo = true));
  blow.visible = false;
  group.add(blow);
  group.visible = false;
  body.add(group);
  const seed = ((e.id * 0.618) % 1) * 40; // each Artefacterie its own fire
  let beat = -1; // seconds into the hammer's blow, -1 at rest
  return {
    group,
    update(dt, t) {
      group.visible = e.buildLeft === 0;
      time.value = t + seed;
      forge.value += ((e.abilityCd > 0 ? 1 : 0) - forge.value) * Math.min(1, dt * 1.5);
      flames.scale.y = 1 + 0.4 * forge.value;
      flames.position.y = -y * 0.4 * forge.value; // from the embers up
      // The hammer strikes while an artefact is made (the user, 24/12: « un système de pilon qui s'abat sur l'enclume avec
      // étincelles lorsqu'une recherche est enclenchée »); the blow under way is always finished, and it rests raised.
      if (!hammer) return;
      const before = beat;
      if (beat < 0) beat = e.buildLeft === 0 && e.abilityCd > 0 ? 0 : -1;
      else if ((beat += dt) >= HAMMER.beat) beat = e.abilityCd > 0 ? beat % HAMMER.beat : -1;
      hammer.position.y = rest - HAMMER.stroke * hammerDrop(beat);
      if (beat >= HAMMER.hit && before < HAMMER.hit) (since.value = 0), (sparks.rotation.y += 2.4); // never twice the same shower
      else since.value += dt;
      blow.visible = since.value < 0.8;
      const lit = Math.max(0, 1 - since.value / 0.16);
      flash.forEach((f, k) => {
        f.material.opacity = lit;
        f.scale.set((1.5 - 0.4 * lit) * (k ? 0.45 : 1), (0.95 - 0.25 * lit) * (k ? 0.3 : 1), 1);
      });
    },
  };
}

/**
 * The Centre de recherche Z built in Blender (09/12, tools/blender/z_centrerecherche.py game=): under its dome a
 * crystal in a gyroscope of three rings. The rings (spin_*) turn in `inner` (life.ts floaters); here the light breathes
 * slowly, once in 8 s as on its validated video: the cyan glows (centre_glow) swell and ebb, the halo round each ring
 * (centre_halo, additive) with them, the alembic's liquid (centre_liquide) flickering as it boils. Only this view's
 * copies of those materials change, put back each frame like fontaineFx's (the growth swaps the materials while it is
 * built, so nothing moves then).
 */
export function centreFx(
  body: Object3D, e: Entity, inner?: { group: Object3D; update(dt: number, t: number): void },
): { group: Object3D; update(dt: number, t: number): void } {
  const parts: [Mesh, MeshStandardMaterial, string, number][] = [];
  body.traverse((o) => {
    const mesh = o as Mesh, src = mesh.material as MeshStandardMaterial | undefined;
    const name = src?.name;
    if (name !== 'centre_glow' && name !== 'centre_halo' && name !== 'centre_liquide' && name !== 'centre_verre') return;
    const mat = owned(asBuilt(src!).clone());
    // The dome's glass read pale grey in game, the sky's reflection washing it out (the user, 09/12: « plus cyan »): a
    // deeper cyan, the sky's sheen cut down and a faint cyan glow of its own, kept under the bloom's threshold and thin
    // enough to see the gyroscope through.
    if (name === 'centre_verre') {
      Object.assign(mat, { opacity: 0.42, envMapIntensity: 0.15, roughness: 0.12, metalness: 0, emissiveIntensity: 0.32 });
      mat.color.setRGB(0.02, 0.7, 0.88); // the user, again: « renforcer encore le cyan »
      mat.emissive.setRGB(0.0, 0.5, 0.62);
    }
    if (name === 'centre_halo') Object.assign(mat, { blending: AdditiveBlending, depthWrite: false, transparent: true });
    parts.push([mesh, mat, name, src!.emissiveIntensity || 1]);
  });
  const phase = (e.id * 0.618) % 1;
  return {
    group: inner?.group ?? new Group(),
    update(dt, t) {
      inner?.update(dt, t);
      if (e.buildLeft > 0) return;
      const breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 8 + phase));
      for (const [mesh, mat, name, base] of parts) {
        if (mesh.material !== mat) mesh.material = mat;
        if (name === 'centre_verre') continue;
        if (name === 'centre_glow') mat.emissiveIntensity = base * (0.12 + 0.3 * breath); // the game's bloom whitened its 3.0 to milk
        else if (name === 'centre_halo') (mat.emissiveIntensity = base * (0.2 + 0.5 * breath)), (mat.opacity = 0.06 + 0.24 * breath);
        else mat.emissiveIntensity = base * (0.3 + 0.06 * Math.sin(t * 9 + phase * 20) * Math.sin(t * 5.3));
      }
    },
  };
}

/**
 * The Intelligence centrale's two eyes over its way in (745, the user 31/12: « cyan avec pulsation pour faire comme des
 * yeux »): their light and its glow on the lintel (decal_yeux, decal_yeux_aura) swell and ebb slowly, once in 5 s, each
 * building on its own beat. Its own copies go on only where the built model's materials are: the growth and the evolution
 * (zmorph.ts) put theirs on meanwhile.
 */
export function eyesFx(body: Object3D, e: Entity): { group: Object3D; update(dt: number, t: number): void } {
  const parts: [Mesh, Material, MeshStandardMaterial][] = [];
  body.traverse((o) => {
    const mesh = o as Mesh, src = mesh.material as MeshStandardMaterial | undefined;
    if (!src?.name?.startsWith('decal_yeux')) return;
    const built = asBuilt(src);
    parts.push([mesh, built, owned(built.clone())]);
  });
  const phase = (e.id * 0.618) % 1;
  return {
    group: new Group(),
    update(_dt, t) {
      if (e.buildLeft > 0) return;
      const breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 5 + phase));
      for (const [mesh, built, mat] of parts) {
        if (mesh.material === built) mesh.material = mat;
        mat.emissiveIntensity = 0.06 + 1.04 * breath; // near dark at its lowest: at 0.3 the eye still read as lit
        if (mat.transparent) mat.opacity = 0.05 + 0.95 * breath;
      }
    },
  };
}

/**
 * Point 321, the Trône's grid modules: the Relais de canon orbital's beam to the sky (`fx_rayon`) lit only while a Canon
 * orbital shot of its side is on its way (the user 14/12: « Rayon ne s'allume que si le canon est utilisé »); the
 * Concentrateur's hanging tank (`fx_cuve_fluide`) breathing and flickering, provisional (the user seeks references for
 * it: replace here). Its Trône gone, the module idle: both dark.
 */
type GridParts = { fluid: MeshStandardMaterial[]; base: number };
/** Per model (not its userData: a ruin's copy goes through JSON there, Three objects and all). */
const GRID_PARTS = new WeakMap<Object3D, GridParts>();

export function gridStep(v: View, e: Entity, world: World, t: number): void {
  const model = v.model;
  let p = GRID_PARTS.get(model);
  if (!p) {
    const fluid: MeshStandardMaterial[] = [];
    model.getObjectByName('fx_cuve_fluide')?.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      const c = owned(asBuilt((o as Mesh).material as MeshStandardMaterial).clone()); // its own, so only this one pulses
      (o as Mesh).material = c;
      fluid.push(c);
    });
    // The beam beside the model, in its frame (models.ts liftBeam): not part of what the building measures.
    const beam = GRID_BEAMS.get(e.type)?.clone() ?? null;
    if (beam && model.parent) {
      beam.applyMatrix4(model.matrix);
      model.parent.add(beam);
      v.gridBeam = beam;
    }
    p = { fluid, base: fluid[0]?.emissiveIntensity ?? 1 };
    GRID_PARTS.set(model, p);
  }
  const live = e.buildLeft === 0 && world.entities.has(e.host);
  // Never on a ghost (views.ts toGhost hid it): what was last seen.
  if (v.gridBeam && !v.ghost) v.gridBeam.visible = live && world.strikes.some((s) => s.owner === e.owner);
  const k = live ? 0.8 + 0.2 * Math.sin(t * 2.1) + (Math.sin(t * 23.7) > 0.93 ? 0.35 : 0) : 0.15;
  for (const m of p.fluid) m.emissiveIntensity = p.base * k;
}
