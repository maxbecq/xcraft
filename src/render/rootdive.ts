import { Color, DataTexture, LinearFilter, DoubleSide, Euler, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from 'three';
import type { BakedBones } from './bakedbones';

/**
 * The Branche taking root and pulling itself up, as one movement (the user 23/12: « Abandonnons l'idée qu'elles se
 * redressent avant de plonger : il faut qu'elles se mettent à croître et à plonger dans la terre »): taking root, the
 * walking tree's roots grow longer, snaking, their tips pushing down into the ground; the earth heaves and cracks open
 * round each one as it goes in, crumbs thrown up, the planted tree takes its place under them (same trunk, same
 * height), and the earth falls back over its roots, lies a moment and sinks. Pulling up, the same backwards: the earth
 * cracks open at each root, the tips come out of it and the roots shorten back to crawl. Never rising first. Real
 * clods and crust, lit, of the ground's own colour, and a low veil of dust, lit too, that spreads over the ground and
 * clears (the user 23/12: « plus de poussière et de terre (plus que des pierres) »); never a glow.
 */
export interface Dive {
  t: number;
  down: boolean;
  walker: Object3D;
  bones: BakedBones;
  planted: Object3D;
  grains: InstancedMesh;
  bits: Bit[];
  /** the ground's colour there */
  earth: Color;
  /** the dust: soft lit veils turned to the camera, low over the ground */
  dust: InstancedMesh;
  puffs: Puff[];
  /** the view's root, the frame the earth is thrown in */
  root: Object3D;
  /** per root: the earth it throws, as its tip breaks the ground */
  digs: Dig[];
  /** taking root: where the walker stood, off the planted tree's place (the building's tile), as it began; it comes
   * over to it as its roots grow */
  slide: Vector3;
  swapped: boolean;
  /** taking root: the walker turned from its heading to the way the planted tree stands, as its tips rise */
  yaw: [number, number];
}

interface Bit {
  at: Vector3;
  vel: Vector3;
  spin: Vector3;
  turn: Euler;
  size: number;
  flat: number;
  start: number;
  landed: boolean;
  sink: number;
  /** its colour as it landed; it takes the ground's as it melts in */
  tint: Color;
}

/** One root's digging: its earth and dust thrown from where it breaks the ground, as it goes in or comes out. */
interface Dig {
  /** its share of the bits and puffs: [first, end) */
  bits: [number, number];
  puffs: [number, number];
  /** taking root: its patches of earth turned over laid so far, and the last one's place */
  laid: number;
  trail: Vector3;
  /** how many thrown yet */
  thrown: number;
  puffed: number;
  /** when its tip broke the ground (s), -1 not yet */
  broke: number;
  /** where it breaks the ground (on it), and its heading there (horizontal) */
  at: Vector3;
  fwd: Vector3;
}

interface Puff {
  at: Vector3;
  /** drifting out over the ground (m/s), slowed by the air */
  vel: Vector3;
  size: number;
  start: number;
  life: number;
  /** how high it rises as it clears */
  up: number;
  /** earth turned over, lying flat on the ground */
  soil: boolean;
}

/** Taking root: the planted tree takes its place at the end, in the very same pose (s). */
export const DIVE_SWAP = 3.6;
/** Taking root, the moment of its movement (made in 2.8 s) shown at `t`: its roots' burrowing drawn out, each seen going in. */
const KNOTS = [[0, 0, 1], [0.4, 0.4, 0.8], [2.5, 1.7, 0.75], [DIVE_SWAP, 2.8, 0.6]];
export function diveTime(t: number): number {
  if (t >= DIVE_SWAP) return 2.8;
  const i = KNOTS.findIndex((k) => k[0] > t) - 1, [a, y, m] = KNOTS[i], [b, z, n] = KNOTS[i + 1], h = b - a, u = (t - a) / h;
  return y * (1 + 2 * u) * (1 - u) ** 2 + m * h * u * (1 - u) ** 2 + z * u * u * (3 - 2 * u) + n * h * u * u * (u - 1);
}
/** Pulling up: the walking tree at once, in the planted one's pose, out and on its roots by PULL_REST (its movement, made
 * in 1.95 s, played in that). */
export const PULL_SWAP = 0;
export const PULL_REST = 1.5;
/** A root throws all its earth over this long after its tip breaks the ground (s). */
const DIG = 0.4;
/** Taking root, as long as it burrows on in, up to the trunk (s of its movement). */
const DIG_DOWN = 0.9;
/** Taking root: how long a root's end grows out over the ground before it bites in, and the tree comes over to its place (s). */
const BITES = 0.27;
const COME = 0.5;
/** The earth lies over the roots, then slumps and melts into the ground; all gone by then (s). */
export const DIVE_SINK = 1.7;
export const DIVE_END = 4; // when it may strike (BALANCE enraciner)

const GRAIN = (() => {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + 0.45 * Math.abs(Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 3.7));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();
const GRAIN_MAT = new MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
/** A puff of dust: dense in the middle, thinning out to nothing, a little lumpy; alpha in the green channel. */
const PUFF_ALPHA = (() => {
  const n = 64;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n - 0.5;
      const v = (y + 0.5) / n - 0.5;
      const a = Math.atan2(v, u);
      // lumpy, but nothing left by the quad's edge (r >= 1.05 there)
      const r = Math.hypot(u, v) * 2 * (1.25 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7));
      const k = Math.max(0, 1 - r);
      d.fill(Math.round(255 * k * k * (3 - 2 * k)), (y * n + x) * 4, (y * n + x) * 4 + 4);
    }
  const t = new DataTexture(d, n, n);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
})();
const PUFF = new PlaneGeometry(1, 1);
/** Lit as the ground is (not added light), its alpha per puff. */
function puffMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ alphaMap: PUFF_ALPHA, transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlpha;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vAlpha;');
  };
  m.customProgramCacheKey = () => 'rootdust';
  return m;
}
/** Puffs of it and clods for the warm-up to ready their programs (render/prewarm.ts). Two of each: one alone is drawn
 * another way by the graphics driver, and the first lot in play still held its frame 10 ms (730). */
export function rootSamples(): InstancedMesh[] {
  const dust = new InstancedMesh(PUFF.clone(), puffMaterial(), 2);
  dust.geometry.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(2), 1));
  const clods = new InstancedMesh(GRAIN, GRAIN_MAT, 2);
  for (const m of [dust, clods]) {
    for (let i = 0; i < 2; i++) m.setColorAt(i, C); // coloured one by one in play: a program of its own
    m.receiveShadow = true;
  }
  return [dust, clods];
}
const M = new Matrix4();
const Q = new Quaternion();
const S3 = new Vector3();
const P = new Vector3();
const C = new Color();
const G = 9.8;
/** The sky's blue light, taken back off the dust. */
const SKY_BACK = new Color(1, 1, 0.97);
/** The camera's turn in the dust's frame, as last drawn. */
const CAM = new Quaternion();
const FLAT = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0));
/** Per hole, its twenty roots and forks: flakes of crust, small crumbly clods of loose earth banked low along the root, puffs of dust; no stone
 * (the user 23/12: « Il faudrait plus de poussière et de terre (plus que des pierres) lors de ces deux phases »). */
const CRUST = 8;
const CLODS = 55;
const PUFFS = 3;
/** Taking root throws more of both, higher, its dust as brown as the earth turned over (the user 23/12: « plus projetée »). */
const CLODS_DOWN = 72;
const PUFFS_DOWN = 32;
/** Taking root, the first of a root's puffs are the earth turned over: soft dark patches laid on the ground every SOIL_STEP along the
 * way it went under (it read as drawn back, its end sawn off, without); and one bit in four a small clod left lying there, the others fine earth. */
const SOIL = 14;
const SOIL_STEP = 0.075;
const LEFT = 0;
/** A puff's opacity at its thickest. */
const PUFF_ALPHA_MAX = 0.85;

const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));

/**
 * Starts the movement in `root` (the view's root, on the ground at the trunk's foot). `walker` is the walking tree with
 * its rig, `planted` the planted one; both stand in `root`, one shown at a time. `earth`: the ground's colour there.
 */
export function diveStart(root: Object3D, walker: Object3D, bones: BakedBones, planted: Object3D, down: boolean, earth: Color, slide = new Vector3()): Dive {
  const { trous, sens } = bones.baked;
  walker.updateMatrixWorld(true);
  const into = (v: readonly [number, number, number]) => root.worldToLocal((down ? planted : walker).localToWorld(new Vector3(...v))).setY(0);
  const holes = trous.map(into);
  const ways = trous.map((h, i) => into([h[0] + sens[i][0], 0, h[2] + sens[i][2]]).sub(holes[i]).normalize());
  const reach = Math.max(0.3, ...holes.map((h) => Math.hypot(h.x, h.z)));
  // (the Protecteur's claws throw less than the Branche's roots drawn out of their bed: `terre`)
  const per = CRUST + Math.ceil((down ? CLODS_DOWN : CLODS) * (bones.baked.terre ?? 1));
  const cloud = down ? PUFFS_DOWN : PUFFS;
  const grains = new InstancedMesh(GRAIN, GRAIN_MAT, holes.length * per);
  grains.frustumCulled = false;
  grains.receiveShadow = true; // no shadow of its own under each crumb: it read as gravel
  grains.userData.noPick = true;
  grains.userData.noAo = true;
  const bits: Bit[] = [];
  const puffs: Puff[] = [];
  const dust = new InstancedMesh(PUFF, puffMaterial(), holes.length * cloud);
  dust.geometry = PUFF.clone();
  dust.geometry.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(holes.length * cloud), 1));
  dust.frustumCulled = false;
  dust.renderOrder = 1;
  dust.receiveShadow = true; // in a hollow's shade as the ground is
  dust.userData.noPick = true;
  dust.userData.noAo = true;
  // turned to the camera as it is drawn
  dust.onBeforeRender = (_r, _s, camera) => {
    CAM.copy(camera.quaternion);
    dust.parent?.getWorldQuaternion(Q).invert();
    CAM.premultiply(Q);
  };
  // paler than the ground: a grey ground's dust far less so than a coloured one's (it read white on the moon)
  const hsl = earth.getHSL({ h: 0, s: 0, l: 0 });
  const pale = 2.2 + 1.2 * hsl.s;
  // the earth and dust, thrown only once a root breaks the ground, from where it does (diveStep)
  const digs: Dig[] = holes.map((h, i) => {
    for (let k = 0; k < per; k++) {
      // thin flakes of the crust it cracks first, then small clods of loose earth, no block
      const crust = !down && k < CRUST, left = down && k % 4 === LEFT;
      bits.push({
        at: new Vector3(),
        vel: new Vector3(),
        spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(crust ? 4 : 8),
        turn: new Euler(crust ? 0 : Math.random() * 6.28, Math.random() * 6.28, crust ? 0 : Math.random() * 6.28),
        size: reach * (crust ? 0.018 + 0.012 * Math.random() : 0.006 + 0.022 * Math.random() ** 1.6) * (left ? 0.8 : down ? 0.6 : 1), // fine earth, not stones
        flat: crust ? 0.25 : 0.4 + 0.25 * Math.random(),
        start: Infinity,
        landed: false,
        sink: Infinity,
        // the ground's own colour, a little darker turned over
        tint: earth.clone().multiplyScalar((left ? 0.62 : 0.84) + 0.12 * Math.random()),
      });
      grains.setColorAt(bits.length - 1, bits[bits.length - 1].tint);
    }
    for (let k = 0; k < cloud; k++) {
      const lies = down && k < SOIL;
      puffs.push({ at: new Vector3(), vel: new Vector3(), size: reach * (lies ? 0.24 + 0.1 * Math.random() : (0.45 + 0.3 * Math.random()) * (down ? 1.1 : 1)), start: Infinity, life: 1, up: 0, soil: lies });
      // paler than the ground, its hue held against the sky's blue light on its face turned up to the camera
      dust.setColorAt(puffs.length - 1, C.copy(earth).multiplyScalar(lies ? 0.42 + 0.1 * Math.random() : (pale + 0.3 * Math.random()) * (down ? 0.19 + 0.07 * (k % 3) : 1)).multiply(SKY_BACK));
    }
    return { bits: [i * per, (i + 1) * per], puffs: [i * cloud, (i + 1) * cloud], laid: 0, trail: new Vector3(), thrown: 0, puffed: down ? SOIL : 0, broke: -1, at: h.clone(), fwd: ways[i] };
  });
  for (let i = 0; i < bits.length; i++) grains.setMatrixAt(i, M.makeScale(0, 0, 0));
  root.add(grains, dust);
  for (let i = 0; i < puffs.length; i++) dust.setMatrixAt(i, M.makeScale(0, 0, 0));
  walker.visible = down;
  planted.visible = !down;
  // the short way round to the planted tree's facing
  const y0 = walker.rotation.y;
  const y1 = y0 + Math.atan2(Math.sin(planted.rotation.y - y0), Math.cos(planted.rotation.y - y0));
  if (!down) bones.play([['deracinement', 0, 1]]);
  walker.position.copy(slide);
  return { t: 0, down, walker, bones, planted, grains, bits, earth, dust, puffs, root, digs, slide: slide.clone(), swapped: false, yaw: [y0, y1] };
}

/** One step; true once done (the grains gone, `walker` or `planted` left shown). `root` as given to diveStart. */
export function diveStep(d: Dive, dt: number): boolean {
  d.t += dt;
  const t = d.t;
  if (d.down) {
    // its roots grow, bite in and burrow, the trunk pressing them home; the planted tree there once all is still
    const come = span(t, 0, COME);
    d.walker.rotation.y = d.yaw[0] + (d.yaw[1] - d.yaw[0]) * come;
    d.walker.position.copy(d.slide).multiplyScalar(1 - come);
    if (!d.swapped) d.bones.play([['enracinement', diveTime(t), 1]]);
    if (!d.swapped && t >= DIVE_SWAP) {
      d.swapped = true;
      d.walker.visible = false;
      d.planted.visible = true;
    }
  } else {
    if (!d.swapped) {
      d.swapped = true;
      d.planted.visible = false;
      d.walker.visible = true;
    }
    const c = d.bones.baked.at.deracinement!.t;
    if (t < PULL_REST + 0.05) d.bones.play([['deracinement', (t / PULL_REST) * c[c.length - 1], 1]]);
  }
  d.digs.forEach((g, i) => dig(d, g, i, t));
  // the earth: heaved up, falling back round the roots, lying there, then slumping and melting into the ground
  d.bits.forEach((b, i) => {
    const age = t - b.start;
    if (age < 0) return;
    if (!b.landed) {
      b.at.addScaledVector(b.vel, dt);
      b.vel.y -= G * dt;
      b.turn.set(b.turn.x + b.spin.x * dt, b.turn.y + b.spin.y * dt, b.turn.z + b.spin.z * dt);
      if (b.at.y <= b.size * b.flat * 0.6 && b.vel.y < 0) {
        b.at.y = b.size * b.flat * 0.6;
        b.landed = true;
      }
    }
    // slumping: flatter and wider, going down, its colour the ground's; only the last of it shrinks away under
    const sink = span(t, b.sink, b.sink + 1.2);
    const y = b.at.y - b.size * b.flat * 1.2 * sink;
    const sz = b.size * (1 + 0.3 * sink) * (1 - span(t, b.sink + 0.9, b.sink + 1.25));
    S3.set(sz, sz * b.flat * (1 - 0.6 * sink), sz);
    if (sink > 0) d.grains.setColorAt(i, C.copy(b.tint).lerp(d.earth, sink));
    d.grains.setMatrixAt(i, M.compose(P.set(b.at.x, y, b.at.z), Q.setFromEuler(b.turn), S3));
  });
  d.grains.instanceMatrix.needsUpdate = true;
  if (d.grains.instanceColor) d.grains.instanceColor.needsUpdate = true;
  // the dust: swelling and spreading low over the ground, thickest early, then clearing
  const alpha = d.dust.geometry.getAttribute('aAlpha') as InstancedBufferAttribute;
  d.puffs.forEach((p, i) => {
    const age = (t - p.start) / p.life;
    if (age < 0 || age > 1) return void (alpha.setX(i, 0), d.dust.setMatrixAt(i, M.makeScale(0, 0, 0)));
    if (p.soil) {
      d.dust.setMatrixAt(i, M.compose(P.copy(p.at).setY(0.015), FLAT, S3.setScalar(p.size * (0.6 + 0.4 * span(age, 0, 0.15)))));
      return void alpha.setX(i, 0.85 * span(age, 0, 0.1) * (1 - span(age, 0.6, 1)));
    }
    p.at.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(Math.exp(-1.5 * dt));
    const born = d.down ? 0.5 : 0.3; // a whole cloud at once where a root goes in, over its end
    const s = p.size * (born + (1 - born) * (1 - (1 - age) ** 2));
    // wide and low: its foot on the ground
    S3.set(s, s * 0.55, 1);
    d.dust.setMatrixAt(i, M.compose(P.set(p.at.x, s * 0.3 + age * p.up, p.at.z), CAM, S3));
    alpha.setX(i, (d.down ? 0.7 : PUFF_ALPHA_MAX) * Math.min(1, age / 0.1) * (1 - age) ** 1.2);
  });
  d.dust.instanceMatrix.needsUpdate = true;
  alpha.needsUpdate = true;
  if (t < DIVE_END) return false;
  diveEnd(d);
  return true;
}

/**
 * One root digging at time `t`: taking root, the earth is thrown back and to both sides of its tip from where it breaks
 * the ground, as it breaks it and while it goes on in, to bank either side of its furrow; pulling up, the earth is heaved
 * up by the root coming out and falls off it. Nothing anywhere no root breaks the ground (the user 23/12: « on n'a pas
 * l'impression visuelle que les racines creusent et que ça vient d'elles »).
 */
function dig(d: Dive, g: Dig, i: number, now: number): void {
  const t = d.down ? diveTime(now) : now;
  const n = g.bits[1] - g.bits[0];
  const np = g.puffs[1] - g.puffs[0];
  if (g.thrown >= n && g.puffed >= np) return;
  // each root's own moment in its movement (s, of the movement as it was made)
  const { sort, plonge, at } = d.bones.baked;
  const from = d.down ? plonge![i] + BITES : (sort[i] * PULL_REST) / at.deracinement!.t[at.deracinement!.t.length - 1];
  if (t < from) return;
  if (g.broke < 0) g.broke = t;
  const k = Math.min(1, (t - g.broke) / (d.down ? DIG_DOWN : DIG));
  if (d.down) entry(d, i, t, g.at);
  const side = P.set(-g.fwd.z, 0, g.fwd.x).clone();
  for (; g.thrown < Math.ceil(n * k); g.thrown++) {
    const b = d.bits[g.bits[0] + g.thrown];
    const crust = !d.down && g.thrown < CRUST, left = d.down && g.thrown % 4 === LEFT;
    const s = Math.random() < 0.5 ? -1 : 1;
    b.at.copy(g.at).addScaledVector(side, s * b.size * 2 * Math.random()).addScaledVector(g.fwd, (Math.random() - 0.5) * b.size * 3);
    if (left) b.vel.copy(side).multiplyScalar(s * 0.12 * Math.random()).setY(0.5 + 0.5 * Math.random());
    else if (d.down)
      // thrown back and to the side, as from a spade (as high and far as the user liked it, 23/12: « plus projetée »)
      b.vel.copy(side).multiplyScalar(s * (0.2 + 0.8 * Math.random())).addScaledVector(g.fwd, 0.7 * Math.random() - 0.4).setY(1.9 + 2.4 * Math.random());
    else {
      // heaved up with the root, falling off it all round
      const round = Math.random() * Math.PI * 2;
      b.vel.set(Math.cos(round), 0, Math.sin(round)).multiplyScalar(0.15 + 0.5 * Math.random()).addScaledVector(g.fwd, 0.2 * Math.random()).setY(crust ? 0.9 + 0.5 * Math.random() : 1.1 + 1.4 * Math.random());
    }
    b.start = now;
    // never before it has come down and lain a moment
    b.sink = left ? 2.55 + 0.2 * Math.random() : Math.max(DIVE_SINK + Math.random() * 0.4, now + 0.8 + 0.3 * Math.random());
  }
  if (d.down) {
    if (!g.laid) g.trail.copy(g.at).addScaledVector(g.fwd, SOIL_STEP);
    for (let far = g.trail.distanceTo(g.at); g.laid < SOIL && far >= SOIL_STEP; far -= SOIL_STEP, g.laid++) {
      const p = d.puffs[g.puffs[0] + g.laid];
      g.trail.lerp(g.at, SOIL_STEP / far);
      p.at.copy(g.trail).addScaledVector(side, (Math.random() - 0.5) * 0.04);
      p.start = now;
      p.life = DIVE_END - 0.02 - now;
    }
  }
  for (; g.puffed < Math.ceil(d.down ? SOIL + (np - SOIL) * k ** 0.6 : np * k); g.puffed++) {
    const p = d.puffs[g.puffs[0] + g.puffed];
    const round = Math.random() * Math.PI * 2;
    const dir = P.set(Math.cos(round), 0, Math.sin(round)).addScaledVector(g.fwd, d.down ? -1 : 0).normalize();
    p.at.copy(g.at).addScaledVector(dir, p.size * 0.05);
    p.vel.copy(dir).multiplyScalar(0.25 + 0.4 * Math.random());
    p.up = d.down ? 0.3 + 0.6 * Math.random() : 0.1;
    p.start = now;
    p.life = Math.min(d.down ? 0.9 + 0.6 * Math.random() : 1.6 + 0.8 * Math.random(), DIVE_END - 0.05 - now);
  }
}

/** Where root `i` goes into the ground at `t`, on the ground, in the view's root. */
function entry(d: Dive, i: number, t: number, to: Vector3): void {
  const way = d.bones.baked.entree?.[i], times = d.bones.baked.at.enracinement!.t;
  if (!way) return;
  let k = 0;
  while (k < times.length - 1 && times[k + 1] <= t) k++;
  d.root.worldToLocal(d.planted.localToWorld(to.set(way[k][0], 0, way[k][1]))).setY(0);
}

/** Cut short (the view gone, or changing again): the grains away, the rig back to the crawl's hands. */
export function diveEnd(d: Dive): void {
  d.grains.removeFromParent();
  d.grains.dispose();
  d.dust.removeFromParent();
  d.dust.geometry.dispose();
  (d.dust.material as MeshLambertMaterial).dispose();
  if (!d.down) d.bones.stand();
}
