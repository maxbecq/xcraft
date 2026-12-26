import { Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, DataTexture, FloatType, type Material, MathUtils, Mesh, type Object3D, Quaternion, RGBAFormat, Skeleton, type SkinnedMesh, Sphere, Vector3 } from 'three';
import type { LUNGES } from './effects';
import { SHARED } from './models';
import { depthFor } from './shadowdepth';

/**
 * The planted Branche striking with its arms (Adrien 25/12: « Animer l'attaque avec ses bras »): a real slap (the user
 * 26/12: « le tronc doit également bouger. Comme une vraie claque : prise d'élan, aller plus loin que la cible, revenir
 * immédiatement à la pose de départ »). The trunk twists and leans back, the arm drawn behind it; both swing round, the
 * trunk first, the hand at its fastest as it lands, on the tick of the blow; on past its foe, and straight back to rest.
 * It bends as an arm does, the shoulder leading, then the elbow, then the wrist, but the hand and its claws are stiff
 * (« Le bout des bras est trop souple et paraît mou »): one with the wrist, or nearly.
 * A foe right before it gets one arm, then the other.
 * The model has no bones there: the arm's points are carried by a curve from the shoulder to the claws' tips, the
 * others by a column up the trunk, its roots still. The graphics chip bends it: for the time of the slap, and then only,
 * the tree's meshes are drawn as skinned ones, their bones the curve's and the column's points (ArmBones), in the
 * programs its walking form, on bones and wearing the same materials, already has.
 */

/** When the hand lands, and when the arm hangs at rest again (s from the start; effects.ts AHEAD starts it that long before the blow). */
export const SLAP_HIT = 0.62;
/** Within its time from blow to blow (1.8 s, cooldown 2.5); a blow sooner than that takes the arm on from where it is (BLEND). */
export const SLAP_END = 1.1;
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
const ELBOW = 0.38, WRIST = 0.68;
/** `way`: at each point, the way at rest that is turned to where the arm points: the whole arm's, but down the forearm
 * more and more its own, so the hand, that hangs bent at rest, strikes in line with the arm. */
type Spine = { at: Vector3[]; way: Vector3[] };
const spine = (side: Side): Spine => {
  const at = new CatmullRomCurve3(ARM[side].map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal').getSpacedPoints(NODES);
  const arm = new Vector3(...ARM[side][4]).sub(at[0]).normalize();
  return { at, way: at.map((p, i) => arm.clone().lerp(p.clone().sub(at[Math.max(0, i - 1)]).normalize(), 0.85 * MathUtils.smoothstep(i / NODES, ELBOW, WRIST)).normalize()) };
};
const SPINES: Record<Side, Spine> = { 1: spine(1), [-1]: spine(-1) };

/** How late (s) each part goes after the shoulder, up to the wrist; the hand hardly more. */
const WRIST_LAG = 0.06;
const lagAt = (s: number) => WRIST_LAG * (s < WRIST ? s / WRIST : 1 + 0.25 * ((s - WRIST) / (1 - WRIST)));
/** Rows of the pose's table: a point off the wood (a twig, a leaf, a claw to the side) trails its place on it by so many. */
const TRAILS = [0, 0.012];

const S = MathUtils.smootherstep, { degToRad: RAD, clamp, lerp } = MathUtils;
/** Drawn back by READY; thrown from GO, faster and faster; the shoulder passes its foe at DOWN (the hand lands at SLAP_HIT:
 * carried by the whole arm, it is about half the wrist's time late), and goes home from HOME, before it has stopped past it. */
const READY = 0.36, GO = 0.4, DOWN = SLAP_HIT - WRIST_LAG / 2, HOME = 0.67, REST = 1;
/** 0 to 1, off at once and slow to stop: the way home. */
const homeward = (t: number, from: number, to: number) => MathUtils.smoothstep(Math.sqrt(clamp((t - from) / (to - from), 0, 1)), 0, 1);
/** Where the arm points, round the tree from its foe's way: behind it, then past it; and how high, drawn back and landing. */
const BACK = RAD(92), PAST = RAD(68), PAST_BACKHAND = RAD(40), HIGH = RAD(48), LOW = RAD(-38);
/** The forearm's turn on itself: its claws, curled outwards at rest, curl the way it slaps, not up. */
const ROLL = RAD(90);
/** The left arm drawn back for a foe in front: higher, and not so far behind, clear of the leaves that hide it from the camera. */
const HIGH_LEFT = RAD(62), BACK_LEFT = RAD(-8);
/** The trunk's twist and lean, back then into the blow; the leaves after it (s), and further. */
const TWIST = RAD(40), LEAN = RAD(20), CROWN_LAG = 0.05, CROWN_MORE = 1.2;
/** The trunk pressed down as the blow lands, by so much of its height, and for how long (s). */
const PRESS = 0.07, PRESSED = 0.16;

/** The throw: 0 drawn back, 1 on its foe, more past it (`far` at most), slowing from its full speed there. */
function thrown(u: number, far: number): number {
  const t = (u - GO) / (DOWN - GO), v = 2.2;
  if (t <= 1) return Math.max(0, t) ** v;
  const stop = (2 * far) / v, k = Math.min(1, (t - 1) / stop);
  return 1 + far * k * (2 - k);
}

/** The trunk's column: its points' heights evenly from the roots (still) to under its boughs, then one amid its leaves. */
const COLUMN = 8, BOUGHS = COLUMN - 2, ROOT = 0.35, TOP = 1.95, CROWN = 2.7;
const heightAt = (j: number) => (j > BOUGHS ? CROWN : lerp(ROOT, TOP, j / BOUGHS));
/** Where a height is up the column, between two of its points. */
const riseAt = (y: number) => (y < TOP ? clamp((y - ROOT) / (TOP - ROOT), 0, 1) * BOUGHS : BOUGHS + clamp((y - TOP) / (CROWN - TOP), 0, 1));

/** The tree at one moment: for each of the arm's points where it is and, for each of TRAILS, how it is turned from rest;
 * the same for the trunk's column. */
type Pose = { at: Vector3[]; turn: Quaternion[][]; trunk: { at: Vector3[]; turn: Quaternion[] } };
const pose = (side: Side): Pose => ({
  at: SPINES[side].at.map((p) => p.clone()),
  turn: TRAILS.map(() => SPINES[1].at.map(() => new Quaternion())),
  trunk: { at: Array.from({ length: COLUMN }, (_, j) => new Vector3(0, heightAt(j), 0)), turn: Array.from({ length: COLUMN }, () => new Quaternion()) },
});

const STEP = new Vector3(), WAY = new Vector3(), AXIS = new Vector3(), HALF = new Quaternion(), YAW = new Quaternion(), Y = new Vector3(0, 1, 0);
/** The tree `t` seconds into its slap, its foe's way (`x`, `z`, unit) in its own frame, taken on from the pose `from`, `k` of the way (0 to 1). */
function slapPose(t: number, side: Side, x: number, z: number, out: Pose, from: Pose, k: number): void {
  const { at, way } = SPINES[side];
  // round the tree, 0 out on the arm's side, a quarter turn in front: never far across the trunk
  const foe = clamp(Math.atan2(z, x * side), RAD(-80), RAD(85));
  const sweep = foe > RAD(side > 0 ? -25 : 30) ? 1 : -1; // from behind to the front; else backhand: the left arm drawn back behind the trunk is out of the camera's sight,
  // so is a long way past
  const front = side < 0 && sweep > 0;
  const back = clamp(foe - sweep * BACK, front ? BACK_LEFT : RAD(-110), RAD(110)), swing = foe - back;
  const far = (clamp(foe + (sweep > 0 ? PAST : -PAST_BACKHAND), RAD(-110), RAD(130)) - foe) / swing;

  // the trunk: ahead of the arm
  const driven = (t: number) => {
    const into = S(t, GO - 0.03, SLAP_HIT + 0.03), home = 1 - homeward(t, HOME + 0.02, REST); // and carried a little further
    return -S(t, 0, READY) * (1 - into) + into * home;
  };
  const drive = driven(t), crown = driven(t - CROWN_LAG) * CROWN_MORE;
  const press = 1 - PRESS * Math.sin(Math.PI * Math.sqrt(clamp((t - SLAP_HIT) / PRESSED, 0, 1)));
  const { trunk } = out;
  AXIS.set(z, 0, -x).normalize();
  for (let j = 0; j < COLUMN; j++) {
    const share = j > BOUGHS ? crown : S(j / BOUGHS, 0, 1) * drive;
    trunk.turn[j].setFromAxisAngle(AXIS, LEAN * share).multiply(YAW.setFromAxisAngle(Y, -side * sweep * TWIST * share));
    if (k < 1) trunk.turn[j].slerp(from.trunk.turn[j], 1 - k);
    if (j) trunk.at[j].set(0, (heightAt(j) - heightAt(j - 1)) * press, 0).applyQuaternion(HALF.slerpQuaternions(trunk.turn[j - 1], trunk.turn[j], 0.5)).add(trunk.at[j - 1]);
  }
  const rise = riseAt(at[0].y), under = Math.min(COLUMN - 2, Math.floor(rise));
  const base = HALF.slerpQuaternions(trunk.turn[under], trunk.turn[under + 1], rise - under);

  const raised = front ? HIGH_LEFT : HIGH;
  for (const [row, late] of TRAILS.entries())
    for (let i = 0; i <= NODES; i++) {
      const s = i / NODES, u = t - lagAt(s) - late, p = thrown(u, far);
      const round = back + swing * p;
      // the forearm folded up as it is drawn back, straight as it lands
      const high = lerp(raised + RAD(35) * MathUtils.smoothstep(s, ELBOW - 0.15, ELBOW + 0.15), LOW, Math.min(1, p)) + RAD(16) * Math.max(0, p - 1);
      WAY.set(side * Math.cos(round) * Math.cos(high), Math.sin(high), Math.sin(round) * Math.cos(high));
      // let go from the trunk little by little, so the shoulder's wood bends too
      const lifted = S(u, 0, READY) * (1 - homeward(u, HOME, REST - WRIST_LAG)) * S(s, 0, 0.2);
      const q = out.turn[row][i].setFromUnitVectors(way[i], WAY).premultiply(YAW.setFromAxisAngle(WAY, side * sweep * ROLL * S(s, 0.2, WRIST)));
      q.slerpQuaternions(base, YAW.copy(q), lifted);
      if (k < 1) q.slerp(from.turn[row][i], 1 - k);
    }
  // its shoulder where the trunk has it
  out.at[0].copy(at[0]).sub(STEP.set(0, lerp(heightAt(under), heightAt(under + 1), rise - under), 0)).applyQuaternion(base).add(STEP.lerpVectors(trunk.at[under], trunk.at[under + 1], rise - under));
  for (let i = 1; i <= NODES; i++) out.at[i].copy(out.at[i - 1]).add(STEP.copy(at[i]).sub(at[i - 1]).applyQuaternion(out.turn[0][i]));
}

/** Rows of bones, one a curve's point each (a row per TRAILS), then the trunk's column, the first of it still. */
const ROW = NODES + 1, TRUNK = TRAILS.length * ROW, SIDE = Math.ceil(Math.sqrt((TRUNK + COLUMN) * 4) / 4) * 4;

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
  }
  override update(): void {}
  /** Each bone from its point at rest to where `p` has it. */
  set(p: Pose, side: Side): void {
    const rest = SPINES[side].at;
    for (let row = 0; row < TRAILS.length; row++) for (let i = 0; i < ROW; i++) this.bone(row * ROW + i, p.turn[row][i], rest[i], p.at[i]);
    for (let j = 0; j < COLUMN; j++) this.bone(TRUNK + j, p.trunk.turn[j], STEP.set(0, heightAt(j), 0), p.trunk.at[j]);
    this.boneTexture!.needsUpdate = true;
  }
  private bone(n: number, { x, y, z, w }: Quaternion, r: Vector3, at: Vector3): void {
    const m = this.m, o = n * 16;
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
  // up the trunk, between two points of its column
  const rise = riseAt(p.y), under = Math.min(COLUMN - 2, Math.floor(rise));
  const { at } = SPINES[side], trunk = [[TRUNK + under, 1 - rise + under], [TRUNK + under + 1, rise - under]];
  const put = (bones: number[][]) => {
    const kept = bones.sort((a, b) => b[1] - a[1]).slice(0, 4), sum = kept.reduce((n, b) => n + b[1], 0);
    kept.forEach(([bone, share], n) => ((index[i * 4 + n] = bone), (weight[i * 4 + n] = share / sum)));
  };
  let w = 1;
  if (mid) {
    if (!held(mid, side)) return put(trunk);
  } else {
    if (p.x * side < 0.28 || p.y > 1.85 || p.y < 0.85) return put(trunk);
    // measured on the model: down by the belt a clear gap parts the arm (from 0.4 out) from the trunk, whose foot
    // spreads again under it (to 0.42); up at the shoulder they are one, the wood bending over a wider band
    const high = MathUtils.clamp((p.y - 1.2) / 0.3, 0, 1);
    const inner = p.y < 1.02 ? 0.44 : MathUtils.lerp(0.35, 0.28, high);
    w = MathUtils.smoothstep(p.x * side, inner, inner + MathUtils.lerp(0.06, 0.14, high));
    if (w <= 0) return put(trunk);
  }
  if (stiff) p = mid!;
  const [k, far] = nearest(p, side), off = stiff ? 0 : far; // a twig or a leaf goes with the wood it is on, never away from it
  const node = Math.min(NODES - 1, k > 0 && at[k - 1].distanceToSquared(p) < (at[k + 1]?.distanceToSquared(p) ?? Infinity) ? k - 1 : k);
  const step = STEP.copy(at[node + 1]).sub(at[node]);
  const next = MathUtils.clamp(p.clone().sub(at[node]).dot(step) / step.lengthSq(), 0, 1);
  // between the curve's two points beside it, and between the two trails either side of its own
  const trail = MathUtils.clamp((off - 0.24) / 0.22, 0, 1) * (TRAILS.length - 1);
  const row = Math.min(TRAILS.length - 2, Math.floor(trail)), late = trail - row;
  put([
    [row * ROW + node, w * (1 - late) * (1 - next)],
    [row * ROW + node + 1, w * (1 - late) * next],
    [(row + 1) * ROW + node, w * late * (1 - next)],
    [(row + 1) * ROW + node + 1, w * late * next],
    ...trunk.map(([bone, share]) => [bone, share * (1 - w)]),
  ]);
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
