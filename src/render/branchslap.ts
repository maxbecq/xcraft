import { Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, DataTexture, FloatType, type Material, MathUtils, Matrix4, Mesh, type Object3D, Quaternion, RGBAFormat, Skeleton, type SkinnedMesh, Sphere, Vector3 } from 'three';
import type { LUNGES } from './effects';
import { SHARED } from './models';
import { depthFor } from './shadowdepth';

/**
 * The planted Branche striking with its arms (Adrien 25/12: « Animer l'attaque avec ses bras »): the one on its foe's side
 * is drawn back and up, then whipped down on it, landing on the tick of the blow. A foe right before it gets one arm,
 * then the other. It moves as an arm does, not as a block (the user 26/12: « il faut qu'il ait une inertie, qu'il ne
 * soit pas solide comme un bloc, mais bouge comme un vrai bras, notamment les branches du bout »): the shoulder leads,
 * the elbow, the wrist, then the claws follow, each later than the one before, go past and settle.
 * The model has no bones there: its points are carried by a curve from the shoulder to the claws' tips, so the wood
 * bends and never breaks at a joint. The graphics chip bends it: for the time of the slap, and then only, the tree's
 * meshes are drawn as skinned ones, their bones the curve's points (ArmBones), in the programs its walking form, on
 * bones and wearing the same materials, already has.
 */

/** When the hand lands, and when the arm hangs at rest again (s from the start; effects.ts AHEAD starts it that long before the blow). */
export const SLAP_HIT = 0.62;
/** Within its time from blow to blow (1.8 s, cooldown 2.5); a blow sooner than that takes the arm on from where it is (BLEND). */
export const SLAP_END = 1.75;
const BLEND = 0.12;

/** Its arms as they hang once planted, in the model's units (y up), measured on the model: from inside the trunk to the
 * shoulder, elbow, wrist, palm and the claws' tips. */
const ARM = {
  1: [[0.2, 1.67, 0.03], [0.36, 1.6, 0.04], [0.7, 1.1, 0.17], [0.87, 0.6, 0.34], [0.86, 0.38, 0.43], [0.82, 0.14, 0.48], [0.8, -0.08, 0.45]],
  [-1]: [[-0.2, 1.67, 0], [-0.35, 1.58, 0], [-0.67, 1.1, 0.06], [-0.77, 0.6, 0.2], [-0.8, 0.42, 0.29], [-0.89, 0.24, 0.42], [-0.97, 0.05, 0.55]],
} as const;
type Side = 1 | -1;

/** The curve's points from the shoulder (0) to the claws' tips (NODES), and where along it (0 to 1) lie the joints. */
const NODES = 24;
type Spine = { at: Vector3[]; hand: Vector3 };
const spine = (side: Side): Spine => ({ at: new CatmullRomCurve3(ARM[side].map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal').getSpacedPoints(NODES), hand: new Vector3(...ARM[side][4]) });
const SPINES: Record<Side, Spine> = { 1: spine(1), [-1]: spine(-1) };
const ELBOW = 0.38, WRIST = 0.68;

/** How late (s) each part goes after the shoulder: the elbow and the wrist, then more and more to the claws' tips. */
const WRIST_LAG = 0.12;
const lagAt = (s: number) => WRIST_LAG * (s / WRIST) ** 1.2 * (s < WRIST ? 1 : 1 + 1.1 * ((s - WRIST) / (1 - WRIST)));
/** Rows of the pose's table: a point off the wood (a twig, a leaf, a claw to the side) trails its place on it by so many. */
const TRAILS = [0, 0.03, 0.07];

const S = MathUtils.smootherstep;
/** `q` turned `k` times as far (past 1: beyond it), into `out`. */
function times(q: Quaternion, k: number, out: Quaternion): Quaternion {
  const w = MathUtils.clamp(q.w, -1, 1), half = Math.acos(Math.abs(w)), sin = Math.sin(half);
  if (sin < 1e-6) return out.identity();
  const f = (Math.sin(half * k) / sin) * Math.sign(w || 1);
  return out.set(q.x * f, q.y * f, q.z * f, Math.cos(half * k));
}

/** When the shoulder starts to come down, and is down; its hold there, then its way home. */
const DOWN = SLAP_HIT - WRIST_LAG, DROP = 0.17, HOLD = 0.24, HOME = 0.56;
/** A swing that dies out, `t` seconds after what set it going. */
const settle = (t: number, hz: number, fade: number) => (t <= 0 ? 0 : Math.exp(-t / fade) * Math.sin(2 * Math.PI * hz * t));

const A = new Quaternion(), B = new Quaternion();
/** The turn from rest of the arm's part at `s` (0 shoulder, 1 claws' tips), `t` seconds in, `late` more behind. */
function turnAt(t: number, s: number, late: number, up: Quaternion, down: Quaternion, out: Quaternion): Quaternion {
  const u = t - lagAt(s) - late;
  const soft = MathUtils.smoothstep(s, WRIST - 0.12, 1); // how much a part swings of itself: the hand a little, its claws most
  // drawn a little the other way first, then up, the forearm folded back further than the arm
  const raise = -0.1 * S(u, 0, 0.09) * (1 - S(u, 0.07, 0.22)) + S(u, 0.07, DOWN - DROP + 0.03) * (0.92 + 0.26 * MathUtils.smoothstep(s, ELBOW - 0.12, ELBOW + 0.12));
  // thrown down faster and faster; past its foe and back as it lands, the claws the most
  const fall = MathUtils.clamp((u - DOWN + DROP) / DROP, 0, 1) ** 2.4 + settle(u - DOWN, 3.4, 0.13) * (0.05 + 0.34 * soft);
  // home, a little past its rest, and still
  const back = u - DOWN - HOLD;
  const home = 1 - S(back, 0, HOME) + settle(back - HOME * 0.72, 1.9, 0.17) * (0.05 + 0.13 * soft) * -1;
  times(up, raise, A);
  B.copy(A).invert().premultiply(down);
  times(B, fall, out).multiply(A);
  times(A.copy(out), home, out);
  // let go from the trunk little by little, so the shoulder's wood bends too; at rest for good at the end
  return times(A.copy(out), S(s, 0, 0.2) * (1 - S(t, SLAP_END - 0.2, SLAP_END)), out);
}

/** The arm at one moment: for each of its curve's points where it is and, for each of TRAILS, how it is turned from rest. */
type Pose = { at: Vector3[]; turn: Quaternion[][] };
const pose = (side: Side): Pose => ({ at: SPINES[side].at.map((p) => p.clone()), turn: TRAILS.map(() => SPINES[1].at.map(() => new Quaternion())) });

const UP = new Quaternion(), LOW = new Quaternion(), STEP = new Vector3();
/** The arm `t` seconds into its slap, its foe's way (`x`, `z`, unit) in the tree's own frame, taken on from the pose `from`, `k` of the way (0 to 1). */
function slapPose(t: number, side: Side, x: number, z: number, out: Pose, from: Pose, k: number): void {
  const { at, hand } = SPINES[side];
  const rest = hand.clone().sub(at[0]).normalize();
  // never through the trunk: kept on its own side
  const way = new Vector3(side * Math.max(0.25, x * side), 0, z).normalize();
  UP.setFromUnitVectors(rest, way.clone().setY(0.6).normalize());
  LOW.setFromUnitVectors(rest, way.clone().setY(-0.75).normalize());
  for (const [row, late] of TRAILS.entries())
    for (let i = 0; i <= NODES; i++) {
      const q = turnAt(t, i / NODES, late, UP, LOW, out.turn[row][i]);
      if (k < 1) q.slerp(from.turn[row][i], 1 - k);
    }
  out.at[0].copy(at[0]);
  for (let i = 1; i <= NODES; i++) out.at[i].copy(out.at[i - 1]).add(STEP.copy(at[i]).sub(at[i - 1]).applyQuaternion(out.turn[0][i]));
}

/** Rows of bones, one a curve's point each (a row per TRAILS), then one that never moves, for the trunk. */
const ROW = NODES + 1, STILL = TRAILS.length * ROW, SIDE = Math.ceil(Math.sqrt((STILL + 1) * 4) / 4) * 4;

/**
 * An arm's bones: no objects in a scene, only their matrices in the picture three's skinning reads, written by `set`.
 * three asks update() at each draw: the picture is sent once a frame, whatever the passes.
 */
class ArmBones extends Skeleton {
  readonly m = new Float32Array(SIDE * SIDE * 4);
  constructor() {
    super([], []);
    this.boneMatrices = this.m;
    this.boneTexture = new DataTexture(this.m, SIDE, SIDE, RGBAFormat, FloatType);
    new Matrix4().toArray(this.m, STILL * 16);
  }
  override update(): void {}
  /** Each bone from the curve at rest to the curve as `p` has it. */
  set(p: Pose, side: Side): void {
    const rest = SPINES[side].at, m = this.m;
    for (let row = 0, o = 0; row < TRAILS.length; row++)
      for (let i = 0; i < ROW; i++, o += 16) {
        const { x, y, z, w } = p.turn[row][i], r = rest[i], at = p.at[i];
        const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y + w * z), c = 2 * (x * z - w * y);
        const d = 2 * (x * y - w * z), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z + w * x);
        const g = 2 * (x * z + w * y), h = 2 * (y * z - w * x), k = 1 - 2 * (x * x + y * y);
        m[o] = a, m[o + 1] = b, m[o + 2] = c;
        m[o + 4] = d, m[o + 5] = e, m[o + 6] = f;
        m[o + 8] = g, m[o + 9] = h, m[o + 10] = k;
        m[o + 12] = at.x - a * r.x - d * r.y - g * r.z;
        m[o + 13] = at.y - b * r.x - e * r.y - h * r.z;
        m[o + 14] = at.z - c * r.x - f * r.y - k * r.z;
        m[o + 15] = 1;
      }
    this.boneTexture!.needsUpdate = true;
  }
}
/** Bones no arm uses now, their pictures kept on the graphics chip for the next slap. */
const SPARE: ArmBones[] = [];

/** The node of the arm on `side` nearest to a point, and how far. */
function nearest(q: Vector3, side: Side): readonly [number, number] {
  let [k, d] = [0, Infinity];
  for (let j = 0; j <= NODES; j++) {
    const e = SPINES[side].at[j].distanceToSquared(q);
    if (e < d) [k, d] = [j, e];
  }
  return [k, Math.sqrt(d)];
}

/** Whether a loose piece, by its middle, goes with the arm on `side`. */
const held = (mid: Vector3, side: Side) => mid.x * side >= 0.34 && mid.y <= 1.75 && nearest(mid, side)[1] <= 0.5;

/** The bones (four at most) that carry a point with the arm on `side`, into `index` and `weight` at `i`. `mid`: the middle
 * of its piece, when that is one of its own (forearm and hand, cuff, twig, leaf), carried whole, and `stiff` when small
 * (a twig, a leaf: turned as one); the trunk's own mass only from the shoulder out. */
function carry(p: Vector3, side: Side, i: number, index: Uint8Array, weight: Float32Array, mid?: Vector3, stiff = false): void {
  index[i * 4] = STILL;
  weight[i * 4] = 1;
  const { at } = SPINES[side];
  let w = 1;
  if (mid) {
    if (!held(mid, side)) return;
  } else {
    if (p.x * side < 0.28 || p.y > 1.85 || p.y < 0.85) return;
    // measured on the model: down by the belt a clear gap parts the arm (from 0.4 out) from the trunk, whose foot
    // spreads again under it (to 0.42); up at the shoulder they are one, the wood bending over a wider band
    const high = MathUtils.clamp((p.y - 1.2) / 0.3, 0, 1);
    const inner = p.y < 1.02 ? 0.44 : MathUtils.lerp(0.35, 0.28, high);
    w = MathUtils.smoothstep(p.x * side, inner, inner + MathUtils.lerp(0.06, 0.14, high));
    if (w <= 0) return;
  }
  if (stiff) p = mid!;
  const [k, far] = nearest(p, side), off = stiff ? 0 : far; // a twig or a leaf goes with the wood it is on, never away from it
  const node = Math.min(NODES - 1, k > 0 && at[k - 1].distanceToSquared(p) < (at[k + 1]?.distanceToSquared(p) ?? Infinity) ? k - 1 : k);
  const step = STEP.copy(at[node + 1]).sub(at[node]);
  const next = MathUtils.clamp(p.clone().sub(at[node]).dot(step) / step.lengthSq(), 0, 1);
  // between the curve's two points beside it, and between the two trails either side of its own
  const trail = MathUtils.clamp((off - 0.24) / 0.22, 0, 1) * (TRAILS.length - 1);
  const row = Math.min(TRAILS.length - 2, Math.floor(trail)), late = trail - row;
  const bones = [
    [row * ROW + node, w * (1 - late) * (1 - next)],
    [row * ROW + node + 1, w * (1 - late) * next],
    [(row + 1) * ROW + node, w * late * (1 - next)],
    [(row + 1) * ROW + node + 1, w * late * next],
    [STILL, 1 - w],
  ].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = bones.reduce((n, b) => n + b[1], 0);
  bones.forEach(([bone, share], n) => ((index[i * 4 + n] = bone), (weight[i * 4 + n] = share / sum)));
}

/** Points under which a loose piece is a twig, a leaf: turned as one, never bent. */
const STIFF = 140;

/** A shape with the bones of each arm, its other data the resting shape's own: made once for all the trees that share it. */
const ARMED = new WeakMap<BufferGeometry, Record<Side, BufferGeometry>>();

function armed(mesh: Mesh): Record<Side, BufferGeometry> {
  const rest = mesh.geometry;
  const known = ARMED.get(rest);
  if (known) return known;
  const pos = rest.getAttribute('position');
  mesh.updateMatrix();
  // Its loose pieces: points at one place joined, then over the triangles.
  const up = Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const [v, p] = [new Vector3(), new Float32Array(pos.count * 3)];
  const at = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix).toArray(p, i * 3);
    const key = ((Math.round(v.x * 500) + 4096) * 8192 + Math.round(v.y * 500) + 4096) * 8192 + Math.round(v.z * 500) + 4096;
    const same = at.get(key);
    if (same === undefined) at.set(key, i);
    else up[find(i)] = find(same);
  }
  const index = rest.index!.array;
  for (let k = 0; k < index.length; k += 3) up[find(index[k + 1])] = up[find(index[k + 2])] = find(index[k]);
  type Piece = { mid: Vector3; count: number; box: Box3 };
  const pieces = new Map<number, Piece>();
  for (let i = 0; i < pos.count; i++) {
    const r = find(i);
    const q = pieces.get(r) ?? { mid: new Vector3(), count: 0, box: new Box3() };
    q.mid.add(v.fromArray(p, i * 3));
    q.box.expandByPoint(v);
    q.count++;
    pieces.set(r, q);
  }
  const trunk = Math.max(...[...pieces.values()].map((q) => q.count));
  for (const q of pieces.values()) q.mid.divideScalar(q.count);
  // the bits of one twig, each a piece of its own, turn as one: about the same middle (not the
  // leaves: a crown of them); only those an arm holds, or the belt's knot would go with the twigs that touch it
  if (trunk >= 100) {
    const small = [...pieces.values()].filter((q) => q.count < STIFF && held(q.mid, q.mid.x < 0 ? -1 : 1)).map((q) => ({ all: [q], box: q.box.clone().expandByScalar(0.01) }));
    for (let i = 0; i < small.length; i++)
      for (let j = i + 1; j < small.length; j++)
        if (small[i].box.intersectsBox(small[j].box)) {
          small[i].all.push(...small[j].all), small[i].box.union(small[j].box);
          small.splice(j, 1), (j = i);
        }
    for (const { all, box } of small) for (const q of all) box.getCenter(q.mid);
  }
  if (!rest.boundingSphere) rest.computeBoundingSphere();
  if (!rest.boundingBox) rest.computeBoundingBox();
  const arm = (side: Side) => {
    const bones = new Uint8Array(pos.count * 4), shares = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const q = pieces.get(find(i))!;
      const loose = q.count < trunk || q.count < 100; // the leaves have no trunk: every one is loose
      carry(v.fromArray(p, i * 3), side, i, bones, shares, loose ? q.mid : undefined, q.count < STIFF);
    }
    const g = new BufferGeometry();
    for (const [name, a] of Object.entries(rest.attributes)) g.setAttribute(name, a);
    g.setAttribute('skinIndex', new BufferAttribute(bones, 4));
    g.setAttribute('skinWeight', new BufferAttribute(shares, 4));
    if (mesh.name !== 'fx_leaves') g.setAttribute('aUnit', new BufferAttribute(new Int8Array(pos.count).fill(-1), 1)); // bent: post.ts mends its normals
    g.setIndex(rest.index);
    for (const { start, count, materialIndex } of rest.groups) g.addGroup(start, count, materialIndex);
    g.boundingBox = rest.boundingBox;
    g.boundingSphere = new Sphere(rest.boundingSphere!.center, rest.boundingSphere!.radius * 1.5); // an arm reaching out
    SHARED.add(g); // never freed with a tree: the others' data with it
    return g;
  };
  const both = { 1: arm(1), [-1]: arm(-1) } as Record<Side, BufferGeometry>;
  ARMED.set(rest, both);
  return both;
}

/** A tree's meshes that an arm is part of, with their resting shape and shadow. */
type Part = { mesh: Mesh & Partial<Pick<SkinnedMesh, 'isSkinnedMesh' | 'skeleton' | 'bindMode' | 'bindMatrix' | 'bindMatrixInverse'>>; rest: BufferGeometry; arms: Record<Side, BufferGeometry>; shadow?: Material };
const PARTS = new WeakMap<Object3D, Part[]>();
type Slap = { lunge: object; side: Side; x: number; z: number; parts: Part[]; bones: ArmBones; pose: Pose; from: Pose; since: number };
const SLAPS = new WeakMap<Object3D, Slap>();
const LAST = new WeakMap<Object3D, Side>();
const Q = new Quaternion(), V = new Vector3();

/** Its meshes' parts, those an arm is part of. */
function partsOf(model: Object3D): Part[] {
  let parts = PARTS.get(model);
  if (parts) return parts;
  PARTS.set(model, (parts = []));
  model.traverse((o) => {
    if (!(o instanceof Mesh) || !o.visible || !o.geometry.index) return;
    if (o.name === 'fx_leaves' || (o.material as { name?: string }).name === 'meshy' || o.geometry.getAttribute('position').count > 5000) parts.push({ mesh: o, rest: o.geometry, arms: armed(o) });
  });
  return parts;
}

/** Drawn as skinned from now on, by `bones`. The same mesh, not one put in its place: whoever holds it (a hit's flash, a
 * ghost) finds it still. */
function skin(part: Part, side: Side, bones: ArmBones): void {
  const { mesh } = part;
  if (!mesh.isSkinnedMesh) {
    part.shadow = mesh.customDepthMaterial;
    mesh.updateMatrix();
    Object.assign(mesh, { isSkinnedMesh: true, bindMode: 'detached', bindMatrix: mesh.matrix.clone(), bindMatrixInverse: mesh.matrix.clone().invert() });
    if (part.shadow) mesh.customDepthMaterial = depthFor(mesh, mesh.material as Material);
  }
  mesh.skeleton = bones;
  mesh.geometry = part.arms[side];
}

/** Back to its own still shape. */
export function slapEnd(model: Object3D): void {
  const s = SLAPS.get(model);
  if (!s) return;
  for (const { mesh, rest, shadow } of s.parts) {
    Object.assign(mesh, { isSkinnedMesh: false, skeleton: undefined, customDepthMaterial: shadow });
    mesh.geometry = rest;
  }
  SPARE.push(s.bones);
  SLAPS.delete(model);
}

/** The warm-up's (render/prewarm.ts): `model` as while it slaps, its arm at rest, until slapEnd. */
export function slapReady(model: Object3D): void {
  branchSlap(model, 0, new Map([[0, { x: 1, z: 0, t: 0 }]]), 0);
}

/** Every frame: the slap `lunge` asks for (effects.ts LUNGES), `model` the planted tree. */
export function branchSlap(model: Object3D, id: number, lunges: typeof LUNGES, dt: number): void {
  const l = lunges.get(id);
  if (l && (l.t += dt) > SLAP_END) lunges.delete(id);
  let s = SLAPS.get(model);
  if (!l || l.t > SLAP_END) return slapEnd(model);
  if (s?.lunge !== l) {
    const parts = partsOf(model);
    if (!parts.length) return;
    // the way to its foe in its own frame
    const { x, z } = V.set(l.x, 0, l.z).applyQuaternion(parts[0].mesh.parent!.getWorldQuaternion(Q).invert());
    // the arm on its foe's side; each in turn for one in front; behind, the right one: the trunk hides the left from the camera
    const side: Side = Math.abs(x) > 0.55 ? (x > 0 ? 1 : -1) : z > 0 && LAST.get(model) === 1 ? -1 : 1;
    LAST.set(model, side);
    // the same arm goes on from where it is
    const from = s?.side === side ? s.pose : pose(side);
    SLAPS.set(model, (s = { lunge: l, side, x, z, parts, bones: s?.bones ?? SPARE.pop() ?? new ArmBones(), pose: pose(side), from, since: l.t - dt }));
    for (const part of parts) skin(part, side, s.bones);
  }
  slapPose(l.t, s.side, s.x, s.z, s.pose, s.from, S(l.t - s.since, 0, BLEND));
  s.bones.set(s.pose, s.side);
}
