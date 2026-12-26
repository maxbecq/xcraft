import { MathUtils, type Object3D, type SkinnedMesh, Vector3 } from 'three';
import type { Rig } from './godrig';

/**
 * The Plésiosaure's crossbow under its belly (the user 26/12: « mettre l'arbalète sous lui, pour lui permettre de
 * s'orienter librement vers le bas »): a crown turning all the way round, a fork under it, the crossbow tilting in the
 * fork (sources-3d/humains-plesiosaure-rotule-0304), on bones of their own (godrig.ts RIGS.plesiosaure.pieces).
 */
export interface PlesioBow {
  skin: SkinnedMesh;
  root: Object3D;
  crown: Object3D;
  arm: Object3D;
  /** Its bow's two arms, left (-x) then right, and its string's middle. */
  arms: [Object3D, Object3D];
  string: Object3D;
  rest: Vector3;
  stringRest: Vector3;
  yaw: number;
  tilt: number;
  /** Its last shot: at what (world), and when its bolt leaves (performance.now, ms). */
  shot?: { aim: Vector3; at: number };
}
/** The bolt's head and the rail's back end in the crossbow's frame (the model's `pointe` and `talon`), both on its line. */
export const BOW_TIP: [number, number, number] = [0, 0.018, 0.262];
export const BOW_TAIL: [number, number, number] = [0, 0.018, 0.04];
/** How far it tilts (rad): up to a flyer's middle, over it, still clear of the crown and the belly; straight down and a hair past. */
const TILT_UP = 0.35;
const TILT_DOWN = Math.PI / 2 + 0.06;
/** How fast it comes round to its foe (1/s), at most BOW_TURN (rad/s, about its body's own), and how far it slides back along its own line as it shoots (model units). */
export const BOW_PACE = 8;
export const BOW_TURN = 8;
const KICK = 0.04;
/** Its bow let loose: how far its arms spring forward (rad), its string straight between their tips. */
const SPRING = 0.27;
const STRING = 0.09;

export function plesioBow(model: Object3D, rig: Rig | undefined): PlesioBow | undefined {
  const bone = (n: string) => rig?.root.getObjectByName(`grig_${n}`);
  const [crown, arm, l, r, string] = ['couronne', 'arbalete', 'arc_g', 'arc_d', 'corde'].map(bone);
  let skin: SkinnedMesh | undefined;
  model.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && (skin ??= o as SkinnedMesh)));
  if (!rig || !skin || !crown || !arm || !l || !r || !string) return undefined;
  return { skin, root: rig.root, crown, arm, arms: [l, r], string, rest: arm.position.clone(), stringRest: string.position.clone(), yaw: 0, tilt: 0 };
}

/** The turn and tilt (down positive) laying its bolt's line on `aim` (world), its body as posed now. */
function bowTurn(b: PlesioBow, aim: Vector3): [yaw: number, tilt: number] {
  b.skin.updateWorldMatrix(true, false);
  b.root.updateMatrixWorld(true); // its bones stand out of the scene (godrig.ts)
  const p = b.crown.parent!.worldToLocal(b.skin.worldToLocal(aim.clone())).sub(b.crown.position).sub(b.rest);
  const over = Math.asin(Math.min(1, BOW_TIP[1] / p.length())); // its bolt lies this high over its trunnions
  return [Math.atan2(p.x, p.z), MathUtils.clamp(over - Math.atan2(p.y, Math.hypot(p.x, p.z)), -TILT_UP, TILT_DOWN)];
}

function pose(b: PlesioBow, kick: number, loose: number): void {
  b.crown.rotation.y = b.yaw;
  b.arm.rotation.x = b.tilt;
  b.arm.position.copy(b.rest).add(new Vector3(0, Math.sin(b.tilt), -Math.cos(b.tilt)).multiplyScalar(KICK * kick));
  // about the vertical, at each arm's root: a positive turn takes the left (-x) arm's tip forward (+z), the right's back
  b.arms[0].rotation.y = SPRING * loose;
  b.arms[1].rotation.y = -SPRING * loose;
  b.string.position.z = b.stringRest.z + STRING * loose;
  b.root.updateMatrixWorld(true);
}

/** A frame: it comes round to `aim` (world), or back level to the front with none, `k` of the way (0..1), no further than `most` (rad); `kick` and `loose` (0..1), its shot. */
export function stepBow(b: PlesioBow, aim: Vector3 | undefined, k: number, kick: number, loose: number, most = Infinity): void {
  const [yaw, tilt] = aim ? bowTurn(b, aim) : [0, 0];
  const go = (way: number) => MathUtils.clamp(way * k, -most, most);
  b.yaw += go(Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw)));
  b.tilt += go(tilt - b.tilt);
  pose(b, kick, loose);
}

/** On its target at once, as its bolt leaves: how far it turned about its axes (rad), and how far off it its line still is, past what it can reach. */
export function layBow(b: PlesioBow, aim: Vector3): { turned: number; off: number } {
  const was = [b.yaw, b.tilt];
  [b.yaw, b.tilt] = bowTurn(b, aim);
  pose(b, 0, 0);
  const { tip, tail } = bowLine(b);
  const way = tip.clone().sub(tail);
  return { turned: Math.max(Math.abs(Math.atan2(Math.sin(b.yaw - was[0]), Math.cos(b.yaw - was[0]))), Math.abs(b.tilt - was[1])), off: way.angleTo(aim.clone().sub(tip)) };
}

/** How far a dead Plésiosaure's body lies off the ground (model units), its crossbow under it whichever way it was turned. */
export const PLESIO_LAID = 0.1;

/** Dead: back level, `k` of the way (0..1), so that it does not go under the ground. */
export function levelBow(b: PlesioBow, k: number): void {
  b.tilt *= 1 - k;
  pose(b, 0, 0);
}

/** Its bolt's head and its rail's back end, as posed (world). */
export function bowLine(b: PlesioBow): { tip: Vector3; tail: Vector3 } {
  b.skin.updateWorldMatrix(true, false);
  const at = (p: [number, number, number]) => b.skin.localToWorld(b.arm.localToWorld(new Vector3(...p)));
  return { tip: at(BOW_TIP), tail: at(BOW_TAIL) };
}

/** Where a bolt leaving along tail-tip ends: at `to`, or, past what the crossbow can reach, the nearest point of its own line. */
export function boltEnd(tip: Vector3, way: Vector3, to: Vector3): Vector3 {
  return tip.clone().addScaledVector(way, Math.max(0.3, to.clone().sub(tip).dot(way)));
}
