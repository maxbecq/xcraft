import { BufferAttribute, type BufferGeometry, CatmullRomCurve3, MathUtils, Matrix4, Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import type { LUNGES } from './effects';

/**
 * The planted Branche striking with its arms (Adrien 25/12: « Animer l'attaque avec ses bras »): the one on its foe's side
 * is drawn back and up, then whipped down on it, landing on the tick of the blow. A foe right before it gets one arm,
 * then the other. It moves as an arm does, not as a block (the user 26/12: « il faut qu'il ait une inertie, qu'il ne
 * soit pas solide comme un bloc, mais bouge comme un vrai bras, notamment les branches du bout »): the shoulder leads,
 * the elbow, the wrist, then the claws follow, each later than the one before, go past and settle.
 * The model has no bones there: its points are carried by a curve from the shoulder to the claws' tips, so the wood
 * bends and never breaks at a joint. For the time of the slap, and then only, the tree wears a copy of its shape.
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
const NODES = 36;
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
const pose = (): Pose => ({ at: SPINES[1].at.map((p) => p.clone()), turn: TRAILS.map(() => SPINES[1].at.map(() => new Quaternion())) });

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

/** A point carried by an arm: its place on the curve (a node, and how far on to the next), how much it goes with it and which of TRAILS it follows. */
type Carried = { i: number; node: number; next: number; w: number; trail: number };

/** Whether an arm carries a point, and how: undefined when it does not. `mid`: the middle of its piece, when that is one
 * of its own (forearm and hand, cuff, twig, leaf), carried whole, and `stiff` when small (a twig, a leaf: turned
 * as one); the trunk's own mass only from the shoulder out. */
function carriedBy(p: Vector3, side: Side, i: number, mid?: Vector3, stiff = false): Carried | undefined {
  const { at } = SPINES[side];
  const near = (q: Vector3) => {
    let [k, d] = [0, Infinity];
    for (let j = 0; j <= NODES; j++) {
      const e = at[j].distanceToSquared(q);
      if (e < d) [k, d] = [j, e];
    }
    return [k, Math.sqrt(d)] as const;
  };
  let w = 1;
  if (mid) {
    if (mid.x * side < 0.34 || mid.y > 1.75 || near(mid)[1] > 0.5) return undefined;
  } else {
    if (p.x * side < 0.28 || p.y > 1.85 || p.y < 0.85) return undefined;
    // the armpit: lower down, the trunk's side stands where the arm no longer is
    const inner = MathUtils.mapLinear(MathUtils.clamp(p.y, 1.1, 1.5), 1.1, 1.5, 0.42, 0.28);
    w = MathUtils.smoothstep(p.x * side, inner, inner + 0.14);
    if (w <= 0) return undefined;
  }
  if (stiff) p = mid!;
  const [k, off] = near(p);
  const node = Math.min(NODES - 1, k > 0 && at[k - 1].distanceToSquared(p) < (at[k + 1]?.distanceToSquared(p) ?? Infinity) ? k - 1 : k);
  const step = STEP.copy(at[node + 1]).sub(at[node]);
  const next = MathUtils.clamp(p.clone().sub(at[node]).dot(step) / step.lengthSq(), 0, 1);
  return { i, node, next, w, trail: MathUtils.clamp((off - 0.24) / 0.22, 0, 1) * (TRAILS.length - 1) };
}

/** A shape's points in the tree's frame, and for each arm the ones it carries: worked out once for all the trees that share it. */
type Shape = { p: Float32Array; n: Float32Array; back: Matrix4; arms: Record<Side, Carried[]> };
/** A mesh's shape with its arms free. */
type Posable = Shape & { mesh: Mesh; rest: BufferGeometry; own: BufferGeometry };
const SHAPES = new WeakMap<BufferGeometry, Shape>();

function shape(mesh: Mesh): Shape {
  const rest = mesh.geometry;
  const pos = rest.getAttribute('position'), nor = rest.getAttribute('normal');
  mesh.updateMatrix();
  // Its loose pieces: points at one place joined, then over the triangles.
  const up = Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const [v, p, n] = [new Vector3(), new Float32Array(pos.count * 3), new Float32Array(pos.count * 3)];
  const at = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix).toArray(p, i * 3);
    const key = ((Math.round(v.x * 500) + 4096) * 8192 + Math.round(v.y * 500) + 4096) * 8192 + Math.round(v.z * 500) + 4096;
    const same = at.get(key);
    if (same === undefined) at.set(key, i);
    else up[find(i)] = find(same);
    v.fromBufferAttribute(nor, i).transformDirection(mesh.matrix).toArray(n, i * 3);
  }
  const index = rest.index!.array;
  for (let k = 0; k < index.length; k += 3) up[find(index[k + 1])] = up[find(index[k + 2])] = find(index[k]);
  const pieces = new Map<number, { mid: Vector3; count: number }>();
  for (let i = 0; i < pos.count; i++) {
    const r = find(i);
    const q = pieces.get(r) ?? { mid: new Vector3(), count: 0 };
    q.mid.add(v.fromArray(p, i * 3));
    q.count++;
    pieces.set(r, q);
  }
  const trunk = Math.max(...[...pieces.values()].map((q) => q.count));
  for (const q of pieces.values()) q.mid.divideScalar(q.count);
  const carried = (side: Side) =>
    Array.from({ length: pos.count }, (_, i) => {
      const q = pieces.get(find(i))!;
      const loose = q.count < trunk || q.count < 100; // the leaves have no trunk: every one is loose
      return carriedBy(v.fromArray(p, i * 3), side, i, loose ? q.mid : undefined, q.count < 140);
    }).filter((c) => c !== undefined);
  return { p, n, back: mesh.matrix.clone().invert(), arms: { 1: carried(1), [-1]: carried(-1) } };
}

function posable(mesh: Mesh): Posable {
  const rest = mesh.geometry;
  let s = SHAPES.get(rest);
  if (!s) SHAPES.set(rest, (s = shape(mesh)));
  // Every attribute its own: freeing the copy would take a shared one's memory from the other trees.
  const own = rest.clone();
  for (const name of ['position', 'normal']) {
    const a = rest.getAttribute(name);
    own.setAttribute(name, new BufferAttribute(Float32Array.from({ length: a.count * 3 }, (_, i) => a.getComponent(Math.floor(i / 3), i % 3)), 3));
  }
  own.computeBoundingSphere();
  own.boundingSphere!.radius *= 1.5; // an arm reaching out
  return { ...s, mesh, rest, own };
}

const POSABLES = new WeakMap<Object3D, Posable[]>();
type Slap = { lunge: object; side: Side; x: number; z: number; parts: Posable[]; pose: Pose; from: Pose; since: number };
const SLAPS = new WeakMap<Object3D, Slap>();
const LAST = new WeakMap<Object3D, Side>();
const Q = new Quaternion();
const V = new Vector3(), P0 = new Vector3(), P1 = new Vector3();

/** Back to its own still shape, the posed copy's memory on the graphics chip freed. */
export function slapEnd(model: Object3D): void {
  for (const s of SLAPS.get(model)?.parts ?? []) {
    if (s.mesh.geometry === s.own) s.mesh.geometry = s.rest;
    s.own.dispose();
  }
  SLAPS.delete(model);
}

/** Lays the points the arm on `side` carries as `at` has it, or as they rest. */
function lay(part: Posable, side: Side, at?: Pose): void {
  const P = part.own.getAttribute('position') as BufferAttribute, N = part.own.getAttribute('normal') as BufferAttribute;
  const rest = SPINES[side].at;
  for (const c of part.arms[side]) {
    V.fromArray(part.p, c.i * 3);
    if (at) {
      // between the curve's two points beside it, and between the two trails either side of its own
      const row = Math.min(TRAILS.length - 2, Math.floor(c.trail));
      const turn = (node: number) => Q.copy(at.turn[row][node]).slerp(at.turn[row + 1][node], c.trail - row);
      P0.copy(V).sub(rest[c.node]).applyQuaternion(turn(c.node)).add(at.at[c.node]);
      P1.copy(V).sub(rest[c.node + 1]).applyQuaternion(turn(c.node + 1)).add(at.at[c.node + 1]);
      V.lerp(P0.lerp(P1, c.next), c.w);
    }
    V.applyMatrix4(part.back);
    P.setXYZ(c.i, V.x, V.y, V.z);
    V.fromArray(part.n, c.i * 3);
    if (at) V.lerp(P0.copy(V).applyQuaternion(Q), c.w);
    V.transformDirection(part.back);
    N.setXYZ(c.i, V.x, V.y, V.z);
  }
  P.needsUpdate = N.needsUpdate = true;
}

/** Every frame: the slap `lunge` asks for (effects.ts LUNGES), `model` the planted tree. */
export function branchSlap(model: Object3D, id: number, lunges: typeof LUNGES, dt: number): void {
  const l = lunges.get(id);
  if (l && (l.t += dt) > SLAP_END) lunges.delete(id);
  let s = SLAPS.get(model);
  if (!l || l.t > SLAP_END) return s && slapEnd(model);
  if (s?.lunge !== l) {
    let parts = s?.parts ?? POSABLES.get(model);
    if (!parts) {
      parts = [];
      model.traverse((o) => o instanceof Mesh && o.visible && (o.name === 'fx_leaves' || (o.material as { name?: string }).name === 'meshy' || o.geometry.getAttribute('position').count > 5000) && o.geometry.index && parts!.push(posable(o)));
      POSABLES.set(model, parts);
    }
    if (!parts.length) return;
    // the way to its foe in its own frame
    const { x, z } = V.set(l.x, 0, l.z).applyQuaternion(parts[0].mesh.parent!.getWorldQuaternion(Q).invert());
    const side: Side = Math.abs(x) > 0.55 ? (x > 0 ? 1 : -1) : LAST.get(model) === 1 ? -1 : 1;
    LAST.set(model, side);
    // the other arm back at rest, should it have been cut short; the same one goes on from where it is
    for (const part of parts) lay(part, side === 1 ? -1 : 1);
    SLAPS.set(model, (s = { lunge: l, side, x, z, parts, pose: pose(), from: s?.side === side ? s.pose : pose(), since: l.t - dt }));
  }
  slapPose(l.t, s.side, s.x, s.z, s.pose, s.from, S(l.t - s.since, 0, BLEND));
  for (const part of s.parts) {
    lay(part, s.side, s.pose);
    part.mesh.geometry = part.own;
  }
}
