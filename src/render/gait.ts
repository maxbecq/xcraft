import { Box3, Vector3, Mesh, Object3D, Matrix4, Quaternion } from 'three';
import type { View } from './views';
import { footing } from './cliffclimb';

/** A Z walker's leg (zleg_<pair>_<l|r>), pivoting at the hip, its shin (zshin_) at the knee; legs of one group step together. */
export interface InsectLeg {
  o: Object3D;
  /** The shin, hanging from the femur `o`, pivoting at the knee. */
  shin?: Object3D;
  /** How far the femur rises above level, and the shin drops below it, at rest (radians). */
  alpha: number;
  beta: number;
  /** Pair index, from the front. */
  pair: number;
  group: number;
  side: number;
  /** A leg cut at the knee (concepts-z/splitknee.py) walks by two-bone IK. */
  ik?: LegIK;
  /** On eight legs (scuttle): where in the cycle its step falls (0 to 1). */
  beat?: number;
  /** On eight legs: the step it is taking, how far through and where it began in it; `own`: out of its beat, at its own pace. */
  hop?: { p: number; from: number; own?: boolean };
}

/** A Z leg's two-bone IK: its rest pose in the femur's parent frame, and where its foot is on the ground. */
interface LegIK {
  hip: Vector3;
  l1: number;
  l2: number;
  /** Rest hip-to-foot direction, and the way the knee stands out from that line. */
  dir: Vector3;
  pole: Vector3;
  /** Inverse rest bases of femur and shin (along the bone, across, the bend's normal). */
  femur: Matrix4;
  shin: Matrix4;
  qf: Quaternion;
  qs: Quaternion;
  /** The foot at rest, in the frame of the turning wrapper (heading, no bob nor lean), and the hip there. */
  home: Vector3;
  root: Vector3;
  /** Thigh plus shin, in world units. */
  reach: number;
  /** How far the body can sink while walking before this leg, its foot planted anywhere along its stride, folds its
   * shin up over the knee (world units). */
  sink: number;
  /** World position of the foot, where the last swing began, whether it is in the air, and whether `at` is valid. */
  at: Vector3;
  lift: Vector3;
  swing: boolean;
  ready: boolean;
  /** Its GATHER, and how far the foot reaches front to back of `home` (world units). */
  gather: number;
  /** On eight legs: how much farther out (x) than at rest it steps, clear of the hull (spiderBeats). */
  out?: number;
  deep: number;
  /** A soft dark disc on the ground under the foot (a child of the view's root), smaller as the foot lifts. */
  shadow?: Object3D;
}
export const smoothstep = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** smoothstep from a to b (either way round: b < a falls from 1 to 0). */
export const smooth = (a: number, b: number, x: number) => smoothstep((x - a) / (b - a));
/** How far a Z leg turns either way while walking, in radians. */
export const GAIT_SWING = 0.35;

/**
 * Ground covered by one full gait cycle: each leg group sweeps its feet back by one stride while planted,
 * and the groups take turns, so the body moves two strides a cycle. A stride is the arc the foot sweeps:
 * twice the leg's reach times the sine of the swing.
 */
export function gaitCycle(body: Object3D, legs: InsectLeg[]): number {
  body.updateMatrixWorld(true);
  // Angles that unfold each leg straight and level (see the drone's deployment), found by bisection on the
  // model itself: the femur turned down until the knee is level with the hip, then the shin turned up until
  // it is level with the knee.
  const y = (o: Object3D) => {
    o.updateWorldMatrix(true, true);
    return o.getWorldPosition(new Vector3()).y;
  };
  const centreY = (o: Object3D) => {
    o.updateWorldMatrix(true, true);
    const b = new Box3().setFromObject(o);
    return (b.min.y + b.max.y) / 2;
  };
  const solve = (set: (a: number) => void, above: () => boolean, hi: number) => {
    let [lo, top] = [0, hi];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + top) / 2;
      set(mid);
      if (above()) lo = mid;
      else top = mid;
    }
    return (lo + top) / 2;
  };
  for (const l of legs) {
    const shin = l.shin;
    if (!shin) continue;
    l.alpha = solve((a) => (l.o.rotation.z = -l.side * a), () => y(shin) > y(l.o), 1.5);
    l.o.rotation.z = -l.side * l.alpha;
    l.beta = solve((b) => (shin.rotation.z = l.side * b), () => centreY(shin) < y(shin), 3) - l.alpha;
    l.o.rotation.z = 0;
    shin.rotation.z = 0;
  }
  body.updateMatrixWorld(true);
  const pivot = new Vector3();
  // Reach on the ground, hip to foot: legs splayed forwards or back (generated models) reach further than their
  // sideways extent alone, and a short reach makes the feet patter.
  const reach =
    legs.reduce((sum, l) => {
      const box = new Box3().setFromObject(l.o);
      l.o.getWorldPosition(pivot);
      const dx = Math.max(Math.abs(box.min.x - pivot.x), Math.abs(box.max.x - pivot.x));
      const dz = Math.max(Math.abs(box.min.z - pivot.z), Math.abs(box.max.z - pivot.z));
      return sum + Math.hypot(dx, dz);
    }, 0) / legs.length;
  return 2 * (2 * reach * Math.sin(GAIT_SWING));
}

export function insectLegs(body: Object3D): InsectLeg[] | undefined {
  const legs: InsectLeg[] = [];
  body.traverse((o) => {
    const m = /^zleg_(\d+)_([lr])$/.exec(o.name);
    if (m) legs.push({ o, shin: o.getObjectByName(`zshin_${m[1]}_${m[2]}`), alpha: 0, beta: 0, pair: Number(m[1]), group: (Number(m[1]) + (m[2] === 'r' ? 1 : 0)) % 2, side: m[2] === 'r' ? 1 : -1 });
  });
  return legs.length ? legs : undefined;
}

const _ta = new Vector3();
const _tb = new Vector3();
const _tc = new Vector3();
const _td = new Vector3();
const _te = new Vector3();
const _tn = new Vector3();
const _tk = new Vector3();
const _th = new Vector3();
const _tm = new Matrix4();
const _tq = new Quaternion();
const _tr = new Quaternion();
const UP = new Vector3(0, 1, 0);

/** Basis along `x`, across, and the bend normal `n` (orthogonalised against `x`). */
function legBasis(m: Matrix4, x: Vector3, n: Vector3): Matrix4 {
  _te.copy(n).addScaledVector(x, -n.dot(x)).normalize();
  return m.makeBasis(x, _tn.crossVectors(_te, x), _te);
}

/** Measures a leg cut at the knee, matrices up to date: hip, knee and foot (the shin's lowest point) at rest. */
export function legRig(l: InsectLeg, pivot: Object3D, gather = GATHER): LegIK | undefined {
  const parent = l.o.parent;
  if (!l.shin || !parent) return undefined;
  const pts: Vector3[] = [];
  l.shin.traverse((m) => {
    const pos = (m as Mesh).isMesh ? (m as Mesh).geometry.getAttribute('position') : undefined;
    for (let i = 0; i < (pos?.count ?? 0); i++) pts.push(new Vector3().fromBufferAttribute(pos!, i).applyMatrix4(m.matrixWorld));
  });
  if (!pts.length) return undefined;
  const kneeW = l.shin.getWorldPosition(new Vector3());
  const hipW = l.o.getWorldPosition(new Vector3());
  // The foot: the middle of the sole, not its lowest corner (a flat foot pad, the Octopode's, has many).
  const bottom = Math.min(...pts.map((q) => q.y));
  const sole = pts.filter((q) => q.y < bottom + 0.04 * (hipW.y - bottom));
  const low = sole.reduce((sum, q) => sum.add(q), new Vector3()).divideScalar(sole.length);
  const hip = l.o.position.clone();
  const knee = parent.worldToLocal(kneeW.clone());
  const foot = parent.worldToLocal(low.clone());
  const x0 = knee.clone().sub(hip).normalize();
  const s0 = foot.clone().sub(knee).normalize();
  const n0 = new Vector3().crossVectors(x0, s0);
  if (n0.lengthSq() < 1e-8) n0.crossVectors(x0, UP); // a straight leg: it will bend upwards
  n0.normalize();
  const dir = foot.clone().sub(hip).normalize();
  const pole = knee.clone().sub(hip);
  pole.addScaledVector(dir, -pole.dot(dir));
  // Lifted: a leg standing almost straight (the Octopode's) has its knee barely off the hip-foot line, and bent
  // either way at random, its shin flipping up. Next to nothing for a leg hanging straight down.
  pole.addScaledVector(UP.clone().addScaledVector(dir, -UP.dot(dir)), 0.3 * knee.distanceTo(hip));
  if (pole.lengthSq() < 1e-10) pole.copy(UP).addScaledVector(dir, -UP.dot(dir));
  pole.normalize();
  const ik: LegIK = {
    hip,
    l1: knee.distanceTo(hip),
    l2: foot.distanceTo(knee),
    dir,
    pole,
    femur: legBasis(new Matrix4(), x0, n0).transpose(),
    shin: legBasis(new Matrix4(), s0, n0).transpose(),
    qf: l.o.quaternion.clone(),
    qs: l.shin.quaternion.clone(),
    home: pivot.worldToLocal(low.clone()),
    root: pivot.worldToLocal(hipW.clone()),
    reach: hipW.distanceTo(kneeW) + kneeW.distanceTo(low),
    at: new Vector3(),
    lift: new Vector3(),
    swing: false,
    ready: false,
    sink: 0,
    gather,
    deep: Math.max(...pts.filter((q) => q.y < bottom + 0.4 * (hipW.y - bottom)).map((q) => Math.abs(q.z - low.z))),
  };
  // The foot gathered as it walks (see walk), planted from a stride ahead to a stride behind, raised as far as the
  // knee allows.
  const toLocal = new Matrix4().copy(parent.matrixWorld).invert().multiply(pivot.matrixWorld);
  const rise = (c: number) =>
    Math.min(
      ...[-1, -0.5, 0, 0.5, 1].map((k) => {
        const f = ik.home.clone();
        f.z += (ik.root.z - ik.home.z) * gather + k * STRIDE * ik.reach;
        f.y += c;
        const d = f.applyMatrix4(toLocal).sub(hip);
        const s = clampReach(ik, d.length());
        return kneeRise(ik, d.normalize(), bendPole(ik, d, new Vector3()), s);
      }),
    );
  let [lo, hi] = [0, Math.max(0, ik.root.y - ik.home.y)];
  if (rise(hi) >= 0) lo = hi;
  else
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (rise(mid) >= 0) lo = mid;
      else hi = mid;
    }
  ik.sink = lo;
  return ik;
}

/** How far a walker sinks on its legs while walking, against its hip height: its knees bend, and its feet reach further.
 * Less for legs that would fold their shins up (see walkCrouch). */
const CROUCH = 0.3;
/** Walking, each foot steps round a spot pulled from its rest spot this far back towards its hip, front to back: generated
 * models stand with their legs splayed far forwards and back, which leaves them no reach to stride. */
const GATHER = 0.6;
/** Half a stride at most, against the leg's reach, as far as walkCrouch looks. */
const STRIDE = 0.25;

/** How far (world units) a walker with these legs and hip height sinks while walking. */
export const walkCrouch = (legs: InsectLeg[], hip: number) => Math.min(CROUCH * hip, ...legs.map((l) => l.ik!.sink));

/** The longest stride that keeps the feet of neighbouring legs apart: they step in turn, so one is half a stride back
 * when the next lands half a stride ahead. For the Octopode, whose middle feet met (the user, 22/12: « raccourci les
 * pas »). */
export function strideApart(legs: InsectLeg[]): number {
  const spot = (ik: LegIK) => ik.home.z + (ik.root.z - ik.home.z) * ik.gather;
  let max = Infinity;
  for (const a of legs)
    for (const b of legs)
      if (a.side === b.side && b.pair === a.pair + 1) max = Math.min(max, Math.abs(spot(a.ik!) - spot(b.ik!)) - a.ik!.deep - b.ik!.deep);
  return Math.max(0.1, max);
}

/** How far (world units) this foot can go forwards or back of the spot it steps round, the body crouched by `crouch`. */
function legRoom(ik: LegIK, crouch: number): number {
  const x = ik.home.x + (ik.out ?? 0) - ik.root.x;
  const z = (ik.home.z - ik.root.z) * (1 - ik.gather);
  const y = ik.root.y - crouch - ik.home.y;
  return Math.sqrt(Math.max(0, (0.95 * ik.reach) ** 2 - x * x - y * y)) - Math.abs(z);
}

/** Hip-to-foot distance `s` (femur's parent frame) within what the leg can do. */
const clampReach = (ik: LegIK, s: number) => Math.min((ik.l1 + ik.l2) * 0.999, Math.max(Math.abs(ik.l1 - ik.l2) * 1.02 + 1e-5, s));

/** The way the knee stands out for a foot along unit `d` (femur's parent frame): its rest way, turned with the leg. */
function bendPole(ik: LegIK, d: Vector3, out: Vector3): Vector3 {
  _tq.setFromUnitVectors(ik.dir, d);
  out.copy(ik.pole).applyQuaternion(_tq);
  return out.addScaledVector(d, -out.dot(d)).normalize();
}

/** How far the knee stands above the foot, less a margin, the foot `s` from the hip along unit `d`. A long femur on a
 * short shin (the Quadripode's) with its foot closer to the hip than its own length folds its shin up over the knee,
 * whichever way the knee points. */
function kneeRise(ik: LegIK, d: Vector3, pole: Vector3, s: number): number {
  const a = (ik.l1 * ik.l1 - ik.l2 * ik.l2 + s * s) / (2 * s);
  return (a - s) * d.y + Math.sqrt(Math.max(0, ik.l1 * ik.l1 - a * a)) * pole.y - 0.3 * ik.l2;
}

/** Bends a leg so its foot reaches `target` (world), the knee standing out the way it does at rest. Matrices up to
 * date above the femur. In the `air`, the leg unfolds as much as it takes to keep its foot hanging under the knee,
 * and lifts it a little less. */
function reachFoot(l: InsectLeg, ik: LegIK, target: Vector3, air = false): void {
  const t = l.o.parent!.worldToLocal(_ta.copy(target));
  const d = _tb.subVectors(t, ik.hip);
  let dist = clampReach(ik, d.length());
  d.normalize();
  const pole = bendPole(ik, d, _tc);
  if (air && kneeRise(ik, d, pole, dist) < 0) {
    let [lo, hi] = [dist, (ik.l1 + ik.l2) * 0.999];
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (kneeRise(ik, d, pole, mid) < 0) lo = mid;
      else hi = mid;
    }
    dist = hi;
  }
  const a = (ik.l1 * ik.l1 - ik.l2 * ik.l2 + dist * dist) / (2 * dist);
  const knee = _td.copy(ik.hip).addScaledVector(d, a).addScaledVector(pole, Math.sqrt(Math.max(0, ik.l1 * ik.l1 - a * a)));
  t.copy(ik.hip).addScaledVector(d, dist); // the foot, at reach
  const x1 = d.subVectors(knee, ik.hip).normalize(); // d is free again
  const s1 = t.sub(knee).normalize();
  aimLeg(l, ik, x1, s1, pole);
}

/** Turns a leg's femur along `x1` and its shin along `s1` (units, femur's parent frame), bent as at rest; `pole` where it is straight. */
function aimLeg(l: InsectLeg, ik: LegIK, x1: Vector3, s1: Vector3, pole: Vector3): void {
  const n1 = _tn.crossVectors(x1, s1);
  if (n1.lengthSq() < 1e-10) n1.crossVectors(x1, pole);
  n1.normalize();
  const nx = _tk.copy(n1);
  // Femur: its rest basis turned onto the new one; the shin likewise, expressed under the turned femur.
  const qf = _tq.setFromRotationMatrix(legBasis(_tm, x1, nx).multiply(ik.femur)).multiply(ik.qf);
  l.o.quaternion.copy(qf);
  const qs = _tr.setFromRotationMatrix(legBasis(_tm, s1, nx).multiply(ik.shin));
  l.shin!.quaternion.copy(qf).invert().multiply(qs).multiply(ik.qf).multiply(ik.qs);
}

/** A leg's foot put back where it last stood, the body having moved since (its matrices up to date). */
export const plantFoot = (l: InsectLeg): void => reachFoot(l, l.ik!, l.ik!.at);

/** Ground covered by one second of the walk clip at its natural pace, in tiles. */
export const WALK_STRIDE = 1.1;

/** How much faster a character gets up than it lies down (its stand clip is its sit clip played back). */
export const STAND_PACE = 1.5;

/**
 * Cross-fades a character to clip `name`, if it has it. One with a stand clip (the Sphinx: lying down played back, one
 * paw after the other, the user 22/12) gets up through it whole before anything else once down, or on its way down.
 */
export function play(v: View, name: string, timeScale = 1): void {
  let next = v.clips?.get(name);
  if (!next) return;
  const from = v.playing?.getClip().name;
  const stand = v.clips!.get('stand');
  const sit = v.clips!.get('sit');
  let at = 0;
  if (stand && sit && name !== 'sit' && name !== 'rest' && name !== 'stand') {
    if (from === 'rest' || from === 'sit') {
      // Half way down, it gets up from where it is: stand and sit are the same frames, the other way round.
      if (from === 'sit') at = Math.max(0, stand.getClip().duration - sit.time);
      next = stand;
      timeScale = STAND_PACE;
      // A stand driven by the stone's last ticks (timeScale 0, units.ts) is over when the sim frees it.
    } else if (from === 'stand' && stand.timeScale > 0 && stand.time < stand.getClip().duration - 0.02) return;
  } else if (name === 'sit' && from === 'stand' && stand) at = Math.max(0, next.getClip().duration - stand.time);
  next.timeScale = timeScale;
  if (v.playing === next) return;
  next.reset().play();
  next.time = at;
  // Sitting down and getting up (the Sphinx's sit and rest clips) take their time; from sit to rest, the same pose, a
  // statue straight into its rest pose more slowly; any other change is quick. Getting up starts from the pose it is in.
  if (v.playing) {
    const n = next.getClip().name;
    const fade =
      n === 'stand' || (n === 'sit' && from === 'stand') ? 0.15
      : n === 'sit' ? 0.3
      : n === 'rest' ? (from === 'sit' ? 0.15 : 0.9)
      : from === 'stand' ? 0.25
      : from === 'rest' || from === 'sit' ? 0.5
      : 0.2;
    next.crossFadeFrom(v.playing, fade, false);
  }
  v.playing = next;
}

/** Advances a Z walker's gait by the distance its view moved since the last frame; returns the phase. */
export function stepGait(v: View, dt = 0): number {
  const { x, z } = v.root.position;
  const g = v.gait!;
  // (up a cliff, the ground covered is the slope's)
  const moved = Math.hypot(x - g.x, z - g.z) / Math.cos(v.climb?.tilt ?? 0);
  // on eight legs, its turn too: the ground its feet cover round it
  let turned = 0;
  if (g.turn) {
    const yaw = v.model.rotation.y - g.turn.yaw;
    turned = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * g.turn.r;
    g.turn.yaw = v.model.rotation.y;
    if (moved < 1) g.turn.share += ((moved || turned ? turned / (moved + Math.abs(turned)) : 0) - g.turn.share) * Math.min(1, dt * 12);
  }
  const covered = moved + Math.abs(turned);
  if (moved < 1) g.phase += (covered / g.cycle) * Math.PI * 2; // a longer jump is a teleport, not a step
  if (dt > 0 && moved < 1) g.speed += (covered / dt - g.speed) * Math.min(1, dt * 4);
  g.x = x;
  g.z = z;
  return g.phase;
}

/**
 * Z walkers with knees: each foot stays planted on the ground while its group bears the body, then swings in an arc
 * to a spot half a stride ahead of where it stands at rest, the leg bent by two-bone IK. Groups take turns (tripods
 * on six legs, diagonals on four), the stride lengthens and the step rises with the ground speed, and the gait's
 * cycle is two strides so the planted feet do not slide. Standing still, the feet step back under the body.
 */
export function walk(v: View, dt: number, moving: boolean, visible: boolean): void {
  const legs = v.limbs.insect!;
  const g = v.gait!;
  const reach = legs.reduce((sum, l) => sum + l.ik!.reach, 0) / legs.length;
  // As long as the speed asks for, within what every leg can reach with the body crouched.
  const room = Math.max(0.15 * reach, 1.6 * Math.min(...legs.map((l) => legRoom(l.ik!, g.crouch))));
  g.stride = Math.min(room, g.far ?? Infinity, Math.max(0.4 * room, g.speed * 0.32));
  g.cycle = 2 * g.stride;
  if (!visible) {
    for (const l of legs) l.ik!.ready = false; // planted afresh when seen again
    return;
  }
  v.root.updateMatrixWorld(true);
  const fwd = _th.set(Math.sin(v.model.rotation.y), 0, Math.cos(v.model.rotation.y));
  // Over a cliff each foot holds to the wall or to the ground where it stands, its strides along the slope.
  const c = v.climb && v.climb.on > 0.02 && v.climb.far.length ? v.climb : undefined;
  const stride = g.stride * Math.cos(v.climb?.tilt ?? 0);
  const hold = (p: Vector3) => {
    if (c) p.y += (footing(c, (p.x - v.root.position.x) * fwd.x + (p.z - v.root.position.z) * fwd.z) - p.y) * c.on;
    return p;
  };
  const step = g.stride * 0.35 + reach * 0.06;
  const phase = g.phase / (Math.PI * 2);
  for (const l of legs) {
    const ik = l.ik!;
    // Home: the rest foot under the turning wrapper, without the body's bob.
    _ta.copy(ik.home);
    if (moving) _ta.z += (ik.root.z - ik.home.z) * ik.gather;
    const home = v.model.localToWorld(_ta);
    home.y -= v.model.position.y;
    hold(home);
    if (!ik.ready || ik.at.distanceTo(home) > 1.5 * reach) {
      ik.at.copy(home);
      ik.lift.copy(home);
      ik.swing = false;
      ik.ready = true;
    }
    const target = _tb.copy(ik.at);
    if (!moving) {
      // Back under the body, lifted while it is away.
      const away = Math.hypot(ik.at.x - home.x, ik.at.z - home.z);
      ik.at.lerp(home, Math.min(1, dt * 7));
      target.copy(ik.at).y += Math.min(step, away * 0.6);
      ik.swing = false;
      ik.lift.copy(ik.at);
    } else {
      const f = (((phase + l.group * 0.5) % 1) + 1) % 1;
      const swing = f >= 0.5;
      // While a foot is planted the body goes one stride over it, from half a stride ahead to half behind; while it
      // swings the body goes another stride, so it aims where its spot will be when it lands.
      const p = swing ? (f - 0.5) * 2 : f * 2;
      const ahead = swing ? stride * (1.5 - p) : stride * (0.5 - p);
      const spot = hold(_tc.copy(home).addScaledVector(fwd, ahead));
      if (swing && !ik.swing) ik.lift.copy(ik.at);
      if (!swing && ik.swing) target.copy(ik.at.copy(spot)); // plants it, as far behind as the stance has already gone, and draws it there at once
      ik.swing = swing;
      if (swing) {
        ik.at.lerpVectors(ik.lift, spot, smoothstep(p));
        target.copy(ik.at).y += step * Math.sin(Math.PI * p);
      }
    }
    if (ik.shadow) {
      ik.shadow.position.set(target.x - v.root.position.x, 0.03, target.z - v.root.position.z);
      ik.shadow.scale.setScalar(Math.max(0.4, 1 - (target.y - home.y) / Math.max(step, 0.01)));
    }
    reachFoot(l, ik, target, ik.swing || !moving); // last: it reuses the scratch vectors home and target live in
  }
}

/** On eight legs: the height of a step against its reach, and how long the step takes that brings a foot home once it stands (s). */
const HOP = 0.17, HOP_S = 0.13;
/** Half a foot's width (world units): leaning, it stands on its edge. */
const SOLE = 0.012;
/** How far out every foot steps at least, against the widest. */
const CLEAR = 0.85;
/** How far out a foot swings half way through its step (world units). */
const AWAY = 0.09;

/** Eight legs' beats: each side a wave from its front legs back, a fifth of the cycle apart, the other side half a cycle off:
 * two legs in the air on each side at most, four feet on the ground at least. Neighbours half a cycle apart, or the wave
 * the other way, and their thighs met (measured on the Drone at its pace, 0 meeting this way). */
export function spiderBeats(legs: InsectLeg[]): void {
  for (const l of legs) l.beat = (2 - l.pair * 0.2 + (l.side > 0 ? 0.5 : 0)) % 1;
  // the front feet, which stand close in under the nose, step nearly as far out as the others: their shins struck the hull
  const wide = CLEAR * Math.max(...legs.map((l) => Math.abs(l.ik!.home.x)));
  for (const { ik } of legs) ik!.out = Math.sign(ik!.home.x) * Math.max(0, wide - Math.abs(ik!.home.x));
}

/**
 * A walker on eight legs (the Drone, a tarantula; Adrien's mail of 30/12): as `walk`, but its legs go in a wave
 * (spiderBeats), it steps round as it turns on the spot, and once it stands its feet come home one step each, one half
 * of them after the other, never sliding. `ground`: the ground's height, each foot set on it.
 */
export function scuttle(v: View, dt: number, moving: boolean, visible: boolean, ground: (x: number, z: number) => number): void {
  const legs = v.limbs.insect!, g = v.gait!;
  const reach = legs.reduce((sum, l) => sum + l.ik!.reach, 0) / legs.length;
  const room = 1.9 * Math.min(...legs.map((l) => legRoom(l.ik!, g.crouch)));
  g.stride = Math.min(room, g.far ?? Infinity, Math.max(0.4 * room, g.speed * 0.32));
  g.cycle = 2 * g.stride;
  if (!visible) {
    for (const l of legs) l.ik!.ready = false;
    return;
  }
  v.root.updateMatrixWorld(true);
  const yaw = v.model.rotation.y, share = g.turn?.share ?? 0;
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  const { x: ox, z: oz } = v.root.position;
  const rise = HOP * reach;
  const phase = g.phase / (Math.PI * 2);
  const going = moving || Math.abs(g.speed * share) > 0.4;
  const inAir = legs.map((l) => !!l.hop);
  for (const [i, l] of legs.entries()) {
    const ik = l.ik!;
    _ta.copy(ik.home);
    if (going) (_ta.z += (ik.root.z - ik.home.z) * ik.gather), (_ta.x += ik.out!);
    const home = _ta.applyMatrix4(v.model.matrixWorld);
    if (!ik.ready || Math.hypot(ik.at.x - home.x, ik.at.z - home.z) > 1.5 * reach) {
      ik.at.set(home.x, ground(home.x, home.z), home.z);
      ik.ready = true;
      l.hop = undefined;
    }
    let ahead = 0;
    if (going) {
      const f = (((phase + l.beat!) % 1) + 1) % 1, p = (f - 0.5) * 2;
      ahead = g.stride * (1.5 - Math.max(0, p));
      if (l.hop?.own || (!l.hop && (p < 0 || p > 0.5) && ik.root.distanceTo(v.model.worldToLocal(_tc.copy(ik.at))) > 0.985 * ik.reach)) {
        // left behind as it sets off from its rest, before its beat comes: a step of its own
        if (!l.hop) (l.hop = { p: 0, from: 0, own: true }), ik.lift.copy(ik.at);
        l.hop.p = Math.min(1, l.hop.p + dt / HOP_S);
        ahead = 0.5 * g.stride + g.speed * HOP_S * (1 - l.hop.p);
      } else if (p < 0) {
        if (l.hop) l.hop.p = 1;
        ahead = g.stride * (0.5 - f * 2);
      } else if (l.hop) l.hop.p = Math.max(l.hop.p, p);
      else if (p < 0.5) (l.hop = { p, from: p }), ik.lift.copy(ik.at);
    } else if (l.hop) (l.hop.own = true), (l.hop.p = Math.min(1, l.hop.p + dt / HOP_S));
    else if (Math.hypot(ik.at.x - home.x, ik.at.z - home.z) > 0.012 && !legs.some((o, j) => inAir[j] && o.group !== l.group)) {
      l.hop = { p: 0, from: 0, own: true };
      inAir[i] = true;
      ik.lift.copy(ik.at);
    }
    const target = _tb.copy(ik.at);
    if (l.hop) {
      // Where its spot will be, as the body goes on and round: `share` of the ground covered is its turning.
      const on = ahead * (1 - Math.abs(share)), round = (ahead * share) / (g.turn?.r ?? 1);
      const [dx, dz, c, s] = [home.x - ox, home.z - oz, Math.cos(round), Math.sin(round)];
      const spot = _tc.set(ox + dx * c + dz * s + fx * on, 0, oz + dz * c - dx * s + fz * on);
      spot.y = ground(spot.x, spot.z);
      const p = (l.hop.p - l.hop.from) / (1 - l.hop.from);
      ik.at.lerpVectors(ik.lift, spot, smoothstep(p));
      const up = Math.sin(Math.PI * Math.min(1, p)), away = Math.sign(ik.home.x) * AWAY * up;
      // swung round, its knee clear of the hull
      target.copy(ik.at).add(_te.set(away * fz, rise * up, -away * fx));
      if (l.hop.p >= 1) l.hop = undefined;
    }
    ik.swing = !!l.hop;
    const lean = Math.hypot(ik.at.x - home.x, ik.at.z - home.z);
    target.y += (SOLE * lean) / Math.hypot(lean, ik.root.y - ik.home.y);
    if (ik.shadow) {
      ik.shadow.position.set(target.x - ox, target.y - v.root.position.y + 0.03, target.z - oz);
      ik.shadow.scale.setScalar(l.hop ? 0.6 : 1);
    }
    reachFoot(l, ik, target, !!l.hop);
  }
}

/** A leg on its way into the hull, `k` from 0 (as it stood when first called) to 1: its femur turned in along the hull,
 * towards its middle, its shin shut along it, its hip drawn in. */
export function tuckLeg(l: InsectLeg, k: number, middle: number): void {
  const ik = l.ik!, o = l.o as Object3D & { userData: { tuck?: { q: Quaternion; s: Quaternion; to: Quaternion; shut: Quaternion } } };
  o.userData.tuck ??= (() => {
    const [q, s] = [o.quaternion.clone(), l.shin!.quaternion.clone()];
    const way = Math.sign(middle - ik.hip.z) || 1;
    aimLeg(l, ik, new Vector3(0, 0, way), new Vector3(0, -0.2, -way).normalize(), UP);
    const [to, shut] = [o.quaternion.clone(), l.shin!.quaternion.clone()];
    return { q, s, to, shut };
  })();
  const t = o.userData.tuck, turn = smoothstep(k * 1.4);
  o.quaternion.slerpQuaternions(t.q, t.to, turn);
  l.shin!.quaternion.slerpQuaternions(t.s, t.shut, turn);
  o.position.copy(ik.hip);
  o.position.x *= 1 - 0.45 * smooth(0.25, 1, k);
}
