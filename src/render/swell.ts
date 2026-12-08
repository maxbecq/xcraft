import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DodecahedronGeometry, Group, Mesh, MeshStandardMaterial, Points, PointsMaterial, Vector3,
  type Material, type Object3D,
} from 'three';
import { owned } from './models';

/**
 * The Antre built as a swelling of the earth (the user, 05/12: « pas une matérialisation progressive, mais un
 * gonflement de la terre qui se transforme en antre »), rendering only. Over most of the build a mound of the local
 * ground rises on the site, lumpy, its cracks opening, clods rolling down its sides, dust at its foot; towards the end
 * the rock pierces it from below and rises into place while the earth slumps back and sinks, and the cave's glow (an
 * effect of the model, hidden till then) lights up when it is done. The mound's foot follows the ground (a slope too).
 */
export interface Swelling {
  mound: Mesh;
  clods: Mesh[];
  dust: Points;
  group: Group;
  /** Per mound vertex: x, z on the unit disc, its shape (0 at the rim, about 1 on top), its crack and the build share it opens at. */
  disc: Float32Array;
  /** Per mound vertex: the ground's height under it, from the view's root (set on the first step, once the view stands). */
  foot?: Float32Array;
  earth: Color;
  body: Object3D;
  bodyY: number;
  /** Height the rock rises by, from under the ground. */
  depth: number;
  /** The risen rock's top above the root: the bar's height while it is still under the ground (units.ts top). */
  top: number;
  hidden: Object3D[];
  /** The rock's meshes and whether they skipped ambient occlusion before. */
  shadows: [Mesh, boolean][];
  seed: number;
}

const RINGS = 18;
const SEGS = 72;
/** Mound radius (the Antre is 4 wide on its 4 tiles) and top height at its fullest. */
const RADIUS = 1.85;
const TOP = 1.35;
const CLODS = 9;
const DUST = 48;
/** Build shares: the rock starts rising, then the earth starts slumping. */
const PIERCE = 0.6;
const SLUMP = 0.78;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** A stable pseudo-random value in 0..1 for an integer pair. */
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A model effect (the cave's glow card and pulse): hidden until built. */
const isEffect = (o: Object3D) => {
  const m = (o as Mesh).material as { isShaderMaterial?: boolean; blending?: number } | undefined;
  return !!m && (!!m.isShaderMaterial || m.blending === AdditiveBlending);
};

/** Starts the swelling under `body` (the Antre's model), its pieces in `root`; `earth` is the ground's colour there. */
export function swell(body: Object3D, root: Object3D, earth: Color, seed: number): Swelling {
  const n = 1 + RINGS * SEGS;
  const disc = new Float32Array(n * 5);
  const put = (i: number, rho: number, a: number) => {
    // Lumps: two waves round and a little noise, so the mound is not a smooth dome.
    const lump = 1 + 0.16 * Math.sin(a * 3 + seed) * Math.sin(rho * 5 + seed * 0.7) + 0.12 * (hash(i, seed) - 0.5);
    const shape = Math.pow(Math.max(0, 1 - rho * rho), 1.25) * lump;
    // Cracks: a few lines running down from the top, each vertex on one opening at its own share of the build.
    const line = Math.abs(Math.sin(a * 3.5 + 1.7 * Math.sin(rho * 4 + seed) + seed));
    const crack = rho > 0.1 && rho < 0.95 && line < 0.2 ? 1 - line / 0.2 : 0;
    disc.set([rho * Math.cos(a), rho * Math.sin(a), shape, crack, 0.15 + 0.5 * hash(seed, i) + 0.25 * rho], i * 5);
  };
  put(0, 0, 0);
  for (let r = 1; r <= RINGS; r++) for (let s = 0; s < SEGS; s++) put(1 + (r - 1) * SEGS + s, r / RINGS, ((s + (r % 2) * 0.5) / SEGS) * Math.PI * 2);
  const index: number[] = [];
  for (let s = 0; s < SEGS; s++) index.push(0, 1 + ((s + 1) % SEGS), 1 + s);
  for (let r = 1; r < RINGS; r++)
    for (let s = 0; s < SEGS; s++) {
      const a = 1 + (r - 1) * SEGS + s, b = 1 + (r - 1) * SEGS + ((s + 1) % SEGS);
      const c = 1 + r * SEGS + s, d = 1 + r * SEGS + ((s + 1) % SEGS);
      index.push(a, b, c, b, d, c);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(n * 3), 3));
  geometry.setIndex(index);
  const group = new Group();
  const mound = new Mesh(geometry, owned(new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })));
  mound.receiveShadow = mound.castShadow = true;
  mound.frustumCulled = false;
  const clodMaterial = owned(new MeshStandardMaterial({ color: earth.clone().multiplyScalar(0.72), roughness: 1, flatShading: true }));
  const clodShape = new DodecahedronGeometry(1, 0);
  const clods = Array.from({ length: CLODS }, (_, i) => {
    const c = new Mesh(clodShape, clodMaterial);
    c.scale.setScalar(0.07 + 0.08 * hash(i, seed + 3));
    c.castShadow = true;
    c.userData.noPick = true;
    return c;
  });
  const dust = new Points(
    new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(DUST * 3), 3)),
    owned(new PointsMaterial({ color: earth.clone().lerp(new Color(1, 1, 1), 0.25), size: 0.16, transparent: true, opacity: 0, depthWrite: false })),
  );
  dust.frustumCulled = false;
  dust.userData.noPick = true;
  group.add(mound, dust, ...clods);
  root.add(group);
  const hidden: Object3D[] = [];
  const shadows: Swelling['shadows'] = [];
  body.traverse((o) => {
    if (isEffect(o) && o.visible) hidden.push(o);
    else if ((o as Mesh).isMesh) shadows.push([o as Mesh, !!o.userData.noAo]);
  });
  for (const o of hidden) o.visible = false;
  for (const [m] of shadows) m.userData.noAo = true; // the ambient-occlusion pass would draw the rock under the ground
  const top = new Vector3();
  body.updateWorldMatrix(true, true);
  root.updateWorldMatrix(true, false);
  let high = 0;
  body.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    if (!(o as Mesh).isMesh || !g) return;
    g.computeBoundingBox();
    high = Math.max(high, root.worldToLocal(top.copy(g.boundingBox!.max).applyMatrix4(o.matrixWorld)).y);
  });
  const s: Swelling = { mound, clods, dust, group, disc, earth, body, bodyY: body.position.y, depth: Math.max(1, high) + 0.15, top: high, hidden, shadows, seed };
  body.visible = false;
  return s;
}

/** One frame at build progress p (0..1); `ground` gives the ground's height at a world x, z; `t` is the time in seconds. */
export function swellStep(s: Swelling, p: number, root: Object3D, ground: (x: number, z: number) => number, t: number): void {
  const pos = s.mound.geometry.getAttribute('position') as BufferAttribute;
  const col = s.mound.geometry.getAttribute('color') as BufferAttribute;
  const n = pos.count;
  const w = new Vector3();
  root.updateWorldMatrix(true, false);
  if (!s.foot) {
    // The ground under each vertex where it stands at its widest, from the root: the mound's foot follows a slope.
    s.foot = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      root.localToWorld(w.set(s.disc[i * 5] * RADIUS * 1.15, 0, s.disc[i * 5 + 1] * RADIUS * 1.15));
      s.foot[i] = ground(w.x, w.z) - root.position.y;
    }
  }
  const rise = smooth(0, 0.65, p);
  const slump = smooth(SLUMP, 1, p);
  const height = TOP * rise * (1 - slump);
  const spread = RADIUS * (0.55 + 0.45 * smooth(0, 0.5, p) + 0.15 * slump);
  const sink = 0.06 + 0.25 * slump;
  const dark = new Color();
  for (let i = 0; i < n; i++) {
    const [x, z, shape, crack, opens] = s.disc.subarray(i * 5, i * 5 + 5);
    // Slumping, the earth flattens out from the top before it sinks.
    const h = height * shape * (1 - 0.5 * slump * shape);
    pos.setXYZ(i, x * spread, s.foot[i] - sink + h, z * spread);
    const open = crack * smooth(opens, opens + 0.12, p);
    // Freshly turned earth, a little darker than the ground round it, grainy; its cracks dark.
    const grain = 0.88 + 0.2 * hash(i, s.seed + 29);
    dark.copy(s.earth).multiplyScalar((0.72 + 0.08 * shape) * grain * (1 - 0.72 * open));
    col.setXYZ(i, dark.r, dark.g, dark.b);
  }
  pos.needsUpdate = col.needsUpdate = true;
  s.mound.geometry.computeVertexNormals();
  s.mound.geometry.computeBoundingSphere();
  // The rock rises from under the ground through the mound.
  const pierce = smooth(PIERCE, 0.94, p);
  s.body.visible = pierce > 0;
  s.body.position.y = s.bodyY - (1 - pierce) * s.depth;
  // Clods rolling down the sides, more of them once the earth slumps; each on its own round from near the top to past the foot.
  const busy = smooth(0.08, 0.3, p) * (0.5 + 0.5 * slump);
  s.clods.forEach((c, i) => {
    const period = 1.6 + hash(i, s.seed + 7);
    const k = (t / period + hash(i, s.seed + 11)) % 1;
    c.visible = height > 0.15 && hash(i, s.seed + 13) < 0.45 + busy;
    const a = hash(i, s.seed + 17) * Math.PI * 2 + Math.floor(t / period + hash(i, s.seed + 11)) * 2.4;
    const rho = 0.25 + 0.9 * k * k;
    const along = Math.pow(Math.max(0, 1 - Math.min(1, rho) ** 2), 1.25);
    c.position.set(Math.cos(a) * rho * spread, height * along * (1 - 0.5 * slump * along) - sink + c.scale.x * 0.7, Math.sin(a) * rho * spread);
    c.rotation.set(k * 9 + i, i, k * 6);
  });
  // Dust at the foot: rising, drifting out, thicker as the earth slumps.
  const d = s.dust.geometry.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < DUST; i++) {
    const k = (t * 0.35 + hash(i, s.seed + 19)) % 1;
    const a = hash(i, s.seed + 23) * Math.PI * 2;
    const r = spread * (0.85 + 0.35 * k);
    d.setXYZ(i, Math.cos(a) * r, 0.05 + 0.6 * k, Math.sin(a) * r);
  }
  d.needsUpdate = true;
  (s.dust.material as PointsMaterial).opacity = (0.12 + 0.3 * slump) * smooth(0.03, 0.15, p);
}

/** Built: the mound, clods and dust gone, the rock in place, its glow, shadows and occlusion back. */
export function swellEnd(s: Swelling): void {
  s.group.removeFromParent();
  for (const o of [s.mound, s.dust, s.clods[0]]) {
    o.geometry.dispose();
    ([] as Material[]).concat(o.material).forEach((m) => m.dispose());
  }
  s.body.visible = true;
  s.body.position.y = s.bodyY;
  for (const o of s.hidden) o.visible = true;
  for (const [m, noAo] of s.shadows) m.userData.noAo = noAo;
}
