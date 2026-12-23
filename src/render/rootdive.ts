import { Color, DataTexture, LinearFilter, DoubleSide, Euler, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from 'three';
import type { Rig } from './godrig';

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
  rig: Rig;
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
  /** each root's three bones' angles as the movement began (about the root's own horizontal axis) */
  from: number[][];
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
}

/** Taking root: the roots growing, their tips going into the ground from DIVE_GROW, all in by DIVE_STRIKE, the swap
 * under the earth thrown up, the earth back down (s). */
export const DIVE_GROW = 0.35;
export const DIVE_STRIKE = 0.95;
export const DIVE_SWAP = 1.1;
/** Pulling up: the earth cracking, the swap, the tips out of the ground, then the roots shortened to crawl (s). */
export const PULL_SWAP = 0.25;
export const PULL_OUT = 0.85;
export const PULL_REST = 1.5;
/** A root throws all its earth over this long after its tip breaks the ground (s). */
const DIG = 0.4;
/** The earth lies over the roots, then slumps and melts into the ground; all gone by then (s). */
export const DIVE_SINK = 1.7;
export const DIVE_END = 3.4;

/** Each bone's bend about its root's axis (rad, + up), the tips pushed into the ground; never up. */
const STRUCK = [0, -0.45, -1.1];
/** How much longer each bone grows, the tips most. */
const GROW = [0, 0.18, 0.4];
/** A grown root's snaking, side to side (rad at the tip), and its pace (rad/s). */
const SNAKE = 0.24;
const SNAKE_PACE = 7;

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
const M = new Matrix4();
const Q = new Quaternion();
const S3 = new Vector3();
const P = new Vector3();
const AX = new Vector3();
const UP = new Vector3(0, 1, 0);
const QS = new Quaternion();
const C = new Color();
const G = 9.8;
/** The sky's blue light, taken back off the dust. */
const SKY_BACK = new Color(1, 1, 0.97);
/** The camera's turn in the dust's frame, as last drawn. */
const CAM = new Quaternion();
/** Per hole: flakes of crust, small crumbly clods of loose earth banked low along the root, puffs of dust; no stone
 * (the user 23/12: « Il faudrait plus de poussière et de terre (plus que des pierres) lors de ces deux phases »). */
const CRUST = 8;
const CLODS = 140;
const PUFFS = 9;
/** A puff's opacity at its thickest. */
const PUFF_ALPHA_MAX = 0.85;

const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));

/** A root's bearing in the rig's frame, from its first two bones. */
const bearing = (chain: Object3D[]) => {
  const r0 = (chain[0].userData.rest as Vector3 | undefined) ?? chain[0].position;
  const r1 = (chain[1].userData.rest as Vector3 | undefined) ?? chain[1].position;
  return Math.atan2(r0.z + r1.z, r0.x + r1.x);
};

/**
 * The roots posed: each bone turned about its root's horizontal axis by `angles`, its two outer joints moved out to
 * `grown` (0 where they rest, 1 the full GROW), and the root snaking side to side by `snake` (0 to 1) at time `t`.
 */
function pose(rig: Rig, angles: (i: number, j: number) => number, grown = 0, snake = 0, t = 0): void {
  rig.tents.forEach((chain, i) => {
    const a = bearing(chain);
    AX.set(-Math.sin(a), 0, Math.cos(a));
    chain.forEach((bone, j) => {
      bone.userData.rest ??= bone.position.clone();
      if (j) bone.position.copy(bone.userData.rest as Vector3).multiplyScalar(1 + GROW[j - 1] * grown);
      bone.quaternion.setFromAxisAngle(AX, angles(i, j));
      if (snake) bone.quaternion.premultiply(QS.setFromAxisAngle(UP, SNAKE * snake * (j / 2) * Math.sin(SNAKE_PACE * t - 1.8 * j + i * 1.3)));
    });
  });
  rig.root.updateMatrixWorld(true);
}

/**
 * The roots struck into the ground, grown full: where taking root ends and pulling up begins, and the planted Branche's
 * own pose (the same rigged tree; the user 23/12 chose one model for both, no jump between them).
 */
export function rooted(rig: Rig): void {
  pose(rig, (_, j) => STRUCK[j], 1);
}

/** Where each root goes into the ground, in `into`'s frame: its tip at rest, on the ground. */
function entries(rig: Rig, walker: Object3D, into: Object3D): Vector3[] {
  pose(rig, () => 0);
  walker.updateMatrixWorld(true);
  return rig.tents.map((chain) => {
    const r = chain.map((b) => b.userData.rest as Vector3);
    // the tip one outer joint's length past the last joint, as the crawl takes it
    const p = new Vector3(r[0].x + r[1].x + 2 * r[2].x, 0, r[0].z + r[1].z + 2 * r[2].z).multiplyScalar(0.92);
    return into.worldToLocal(walker.localToWorld(p)).setY(0);
  });
}

/**
 * Starts the movement in `root` (the view's root, on the ground at the trunk's foot). `walker` is the walking tree with
 * its rig, `planted` the planted one; both stand in `root`, one shown at a time. `earth`: the ground's colour there.
 */
export function diveStart(root: Object3D, walker: Object3D, rig: Rig, planted: Object3D, down: boolean, earth: Color, slide = new Vector3()): Dive {
  const from = rig.tents.map((chain) => chain.map((b) => (down ? signedAngle(b, bearing(chain)) : STRUCK[chain.indexOf(b)])));
  const holes = entries(rig, walker, root);
  const reach = Math.max(0.3, ...holes.map((h) => Math.hypot(h.x, h.z)));
  const per = CRUST + CLODS;
  const grains = new InstancedMesh(GRAIN, GRAIN_MAT, holes.length * per);
  grains.frustumCulled = false;
  grains.receiveShadow = true; // no shadow of its own under each crumb: it read as gravel
  grains.userData.noPick = true;
  grains.userData.noAo = true;
  const bits: Bit[] = [];
  const puffs: Puff[] = [];
  const dust = new InstancedMesh(PUFF, puffMaterial(), holes.length * PUFFS);
  dust.geometry = PUFF.clone();
  dust.geometry.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(holes.length * PUFFS), 1));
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
      const crust = k < CRUST;
      bits.push({
        at: new Vector3(),
        vel: new Vector3(),
        spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(crust ? 4 : 8),
        turn: new Euler(crust ? 0 : Math.random() * 6.28, Math.random() * 6.28, crust ? 0 : Math.random() * 6.28),
        size: reach * (crust ? 0.018 + 0.012 * Math.random() : 0.006 + 0.022 * Math.random() ** 1.6),
        flat: crust ? 0.25 : 0.4 + 0.25 * Math.random(),
        start: Infinity,
        landed: false,
        sink: Infinity,
        // the ground's own colour, a little darker turned over
        tint: earth.clone().multiplyScalar(0.84 + 0.12 * Math.random()),
      });
      grains.setColorAt(bits.length - 1, bits[bits.length - 1].tint);
    }
    for (let k = 0; k < PUFFS; k++) {
      puffs.push({ at: new Vector3(), vel: new Vector3(), size: reach * (0.6 + 0.45 * Math.random()), start: Infinity, life: 1 });
      // paler than the ground, its hue held against the sky's blue light on its face turned up to the camera
      dust.setColorAt(puffs.length - 1, C.copy(earth).multiplyScalar(pale + 0.3 * Math.random()).multiply(SKY_BACK));
    }
    return { bits: [i * per, (i + 1) * per], puffs: [i * PUFFS, (i + 1) * PUFFS], thrown: 0, puffed: 0, broke: -1, at: h.clone(), fwd: new Vector3(h.x, 0, h.z).normalize() };
  });
  for (let i = 0; i < bits.length; i++) grains.setMatrixAt(i, M.makeScale(0, 0, 0));
  root.add(grains, dust);
  for (let i = 0; i < puffs.length; i++) dust.setMatrixAt(i, M.makeScale(0, 0, 0));
  walker.visible = down;
  planted.visible = !down;
  // the short way round to the planted tree's facing
  const y0 = walker.rotation.y;
  const y1 = y0 + Math.atan2(Math.sin(planted.rotation.y - y0), Math.cos(planted.rotation.y - y0));
  if (!down) rooted(rig);
  walker.position.copy(slide);
  return { t: 0, down, walker, rig, planted, grains, bits, earth, dust, puffs, root, digs, slide: slide.clone(), from, swapped: false, yaw: [y0, y1] };
}

/** The bone's present bend about its root's axis (its crawl pose, to ease from). */
function signedAngle(bone: Object3D, a: number): number {
  AX.set(-Math.sin(a), 0, Math.cos(a));
  const w = bone.quaternion.w;
  const s = Math.hypot(bone.quaternion.x, bone.quaternion.y, bone.quaternion.z);
  const dot = bone.quaternion.x * AX.x + bone.quaternion.y * AX.y + bone.quaternion.z * AX.z;
  return 2 * Math.atan2(Math.sign(dot || 1) * s, w);
}

/** One step; true once done (the grains gone, `walker` or `planted` left shown). `root` as given to diveStart. */
export function diveStep(d: Dive, dt: number): boolean {
  d.t += dt;
  const t = d.t;
  if (d.down) {
    // the roots grow and snake, their tips pushing down into the ground; the planted tree there under the earth
    const grow = span(t, 0, DIVE_STRIKE);
    const leave = span(t, 0, DIVE_GROW);
    const dive = span(t, DIVE_GROW * 0.5, DIVE_STRIKE);
    d.walker.rotation.y = d.yaw[0] + (d.yaw[1] - d.yaw[0]) * leave;
    d.walker.position.copy(d.slide).multiplyScalar(1 - grow);
    if (!d.swapped) pose(d.rig, (i, j) => d.from[i][j] * (1 - leave) + STRUCK[j] * dive, grow, Math.sin(Math.PI * Math.min(1, t / DIVE_STRIKE)), t);
    if (!d.swapped && t >= DIVE_SWAP) {
      d.swapped = true;
      d.walker.visible = false;
      d.planted.visible = true;
    }
  } else {
    // under the cracking earth the walking tree there, its tips in the ground; they come out, the roots shorten to crawl
    if (!d.swapped && t >= PULL_SWAP) {
      d.swapped = true;
      d.planted.visible = false;
      d.walker.visible = true;
    }
    if (t < PULL_REST + 0.05) {
      const out = span(t, PULL_SWAP, PULL_OUT);
      const shrink = span(t, PULL_SWAP + 0.2, PULL_REST);
      pose(d.rig, (_, j) => STRUCK[j] * (1 - out), 1 - shrink, Math.sin(Math.PI * span(t, PULL_SWAP, PULL_REST)), t);
    }
  }
  d.digs.forEach((g, i) => dig(d, g, d.rig.tents[i], t));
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
    p.at.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(Math.exp(-1.5 * dt));
    const s = p.size * (0.3 + 0.7 * (1 - (1 - age) ** 2));
    // wide and low: its foot on the ground
    S3.set(s, s * 0.55, 1);
    d.dust.setMatrixAt(i, M.compose(P.set(p.at.x, s * 0.3 + age * 0.1, p.at.z), CAM, S3));
    alpha.setX(i, PUFF_ALPHA_MAX * Math.min(1, age / 0.1) * (1 - age) ** 1.2);
  });
  d.dust.instanceMatrix.needsUpdate = true;
  alpha.needsUpdate = true;
  if (t < DIVE_END) return false;
  diveEnd(d);
  return true;
}

const JOINTS = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** Where `chain` goes under the ground in `d.root`'s frame, into `at` (and its heading there into `fwd`); false if its
 * tip is above it. Its tip one outer joint's length past its last joint, as the crawl and `entries` take it. The rig
 * stands on its own, in the walker's frame. */
function breaks(d: Pick<Dive, 'walker' | 'rig' | 'root'>, chain: Object3D[], depth: number, at: Vector3, fwd: Vector3): boolean {
  d.walker.updateMatrixWorld(true);
  const into = (v: Vector3) => d.root.worldToLocal(d.walker.localToWorld(d.rig.root.worldToLocal(v)));
  chain.forEach((b, j) => into(b.getWorldPosition(JOINTS[j])));
  into(chain[2].localToWorld(JOINTS[3].copy(chain[2].userData.rest as Vector3)));
  for (let j = 0; j < 3; j++) {
    const a = JOINTS[j];
    const b = JOINTS[j + 1];
    if (a.y >= -depth && b.y < -depth) {
      at.lerpVectors(a, b, (a.y + depth) / (a.y - b.y)).setY(0);
      const f = P.subVectors(b, a).setY(0);
      if (f.lengthSq() > 1e-8) fwd.copy(f.normalize());
      return true;
    }
  }
  return false;
}

/**
 * One root digging at time `t`: taking root, the earth is thrown back and to both sides of its tip from where it breaks
 * the ground, as it breaks it and while it goes on in, to bank either side of its furrow; pulling up, the earth is heaved
 * up by the root coming out and falls off it. Nothing anywhere no root breaks the ground (the user 23/12: « on n'a pas
 * l'impression visuelle que les racines creusent et que ça vient d'elles »).
 */
function dig(d: Dive, g: Dig, chain: Object3D[], t: number): void {
  const n = g.bits[1] - g.bits[0];
  const np = g.puffs[1] - g.puffs[0];
  if (g.thrown >= n && g.puffed >= np) return;
  const under = breaks(d, chain, 0.01, g.at, g.fwd);
  // taking root: from its tip breaking the ground on; pulling up: once it starts out, all of it by the time it is out
  // (a root that never broke the ground throws its earth anyway where it went in, at the swap or once all are out)
  const going = d.down ? under || d.swapped : t >= PULL_OUT || (t >= PULL_SWAP && (under || g.broke >= 0));
  if (!going) return;
  if (g.broke < 0) g.broke = t;
  const k = d.down || under ? Math.min(1, (t - g.broke) / DIG) : 1;
  const side = P.set(-g.fwd.z, 0, g.fwd.x).clone();
  for (; g.thrown < Math.ceil(n * k); g.thrown++) {
    const b = d.bits[g.bits[0] + g.thrown];
    const crust = g.thrown < CRUST;
    const s = Math.random() < 0.5 ? -1 : 1;
    b.at.copy(g.at).addScaledVector(side, s * b.size * 2 * Math.random()).addScaledVector(g.fwd, (Math.random() - 0.5) * b.size * 3);
    if (d.down)
      // thrown back and to the side, as from a spade (as high and far as the user liked it, 23/12: « plus projetée »)
      b.vel.copy(side).multiplyScalar(s * (crust ? 0.2 + 0.3 * Math.random() : 0.3 + 0.9 * Math.random())).addScaledVector(g.fwd, -(0.1 + 0.4 * Math.random())).setY(crust ? 0.9 + 0.5 * Math.random() : 1.2 + 1.3 * Math.random());
    else {
      // heaved up with the root, falling off it all round
      const round = Math.random() * Math.PI * 2;
      b.vel.set(Math.cos(round), 0, Math.sin(round)).multiplyScalar(0.15 + 0.5 * Math.random()).addScaledVector(g.fwd, 0.2 * Math.random()).setY(crust ? 0.9 + 0.5 * Math.random() : 1.1 + 1.4 * Math.random());
    }
    b.start = t;
    // never before it has come down and lain a moment
    b.sink = Math.max(DIVE_SINK + Math.random() * 0.4, t + 0.8 + 0.3 * Math.random());
  }
  for (; g.puffed < Math.ceil(np * k); g.puffed++) {
    const p = d.puffs[g.puffs[0] + g.puffed];
    const round = Math.random() * Math.PI * 2;
    const dir = P.set(Math.cos(round), 0, Math.sin(round)).addScaledVector(g.fwd, d.down ? -1 : 0).normalize();
    p.at.copy(g.at).addScaledVector(dir, p.size * 0.05);
    p.vel.copy(dir).multiplyScalar(0.25 + 0.4 * Math.random());
    p.start = t;
    p.life = Math.min(1.6 + 0.8 * Math.random(), DIVE_END - 0.05 - t);
  }
}

/** Cut short (the view gone, or changing again): the grains away, the rig back to the crawl's hands. */
export function diveEnd(d: Dive): void {
  d.grains.removeFromParent();
  d.grains.dispose();
  d.dust.removeFromParent();
  d.dust.geometry.dispose();
  (d.dust.material as MeshLambertMaterial).dispose();
  if (!d.down) pose(d.rig, () => 0);
}
