import { BufferGeometry, type Material, MathUtils, Matrix4, Mesh, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from 'three';
import { BAKED, BAKEDS, type Baked, BakedBones, type Layer } from './bakedbones';
import type { LUNGES } from './effects';
import { depthFor } from './shadowdepth';

/**
 * The planted Branche striking with its one great arm (Adrien 25/12: « Animer l'attaque avec ses bras »; the user 29/12:
 * « On garde un seul bras »): a real slap (the user 26/12: « le tronc doit également bouger. Comme une vraie claque :
 * prise d'élan, aller plus loin que la cible, revenir immédiatement à la pose de départ »). Made in Blender on a foe
 * right in front (bakedbones.ts, 'claque'); for one to its side the trunk twists that much more on its still roots;
 * for one behind, past what the wood can twist, the whole tree turns on its roots for the rest and back (the user 29/12: « On fait pivoter »).
 * For the time of the slap, and then only, the tree's meshes are drawn as skinned ones, in the programs its walking
 * form, wearing the same materials, already has.
 */

/** When the hand lands, and when the tree is at rest again (s from the start; effects.ts AHEAD starts it that long before the blow). */
export const SLAP_HIT = 0.62;
/** Within its time from blow to blow (1.8 s, cooldown 2.5); a blow sooner than that takes the arm on from where it is (BLEND). */
export const SLAP_END = 1.45;
const BLEND = 0.12;
/** Where its foe stood as it was made, and the furthest its trunk twists for one elsewhere (rad): further, its wood would wring. */
const MADE_FOR = Math.atan2(-0.1, 2.25);
const TWIST = 1.9;

/** A tree's meshes, with their shadow at rest. */
type Part = { mesh: Mesh & Partial<Pick<SkinnedMesh, 'isSkinnedMesh' | 'skeleton' | 'bindMode' | 'bindMatrix' | 'bindMatrixInverse'>>; shadow?: Material };
type Slap = { lunge: object; aim: number; rest: number; parts: Part[]; bones: BakedBones; at: number; turn: number; whole: number; from?: { at: number; turn: number; whole: number }; since: number };
const SLAPS = new WeakMap<Object3D, Slap>();
/** Bones no tree uses now, their pictures kept on the graphics chip for the next slap. */
const SPARE: BakedBones[] = [];
const spare = (of: Baked): BakedBones => {
  const i = SPARE.findIndex((b) => b.baked === of);
  return i < 0 ? new BakedBones(of) : SPARE.splice(i, 1)[0];
};
const GROWING = new WeakMap<Object3D, BakedBones>();
/** Growing, its creepers show from here on: before, they stood as specks in the air round its arm. */
const CREEPERS = 0.9;
/** A geometry without its creepers, its points the same ones. */
const BARE = new WeakMap<BufferGeometry, BufferGeometry>();
const WHOLE = new WeakMap<BufferGeometry, BufferGeometry>();
function bare(g: BufferGeometry): BufferGeometry {
  let to = BARE.get(g);
  if (to) return to;
  const late = BAKED?.tard ?? [], pos = g.getAttribute('position'), index = g.index;
  if (!index || !late.length) return g;
  // By slices of x, each in its neighbours' too: every point against every creeper's, the tree held its frame 90 ms (764).
  const slice = (x: number) => Math.floor(x / 0.004), slices = new Map<number, typeof late>();
  for (const p of late) for (const k of [-1, 0, 1]) slices.set(slice(p[0]) + k, [...(slices.get(slice(p[0]) + k) ?? []), p]);
  const is = (i: number) => {
    const x = pos.getX(i);
    return !!slices.get(slice(x))?.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - pos.getY(i)) + Math.abs(p[2] - pos.getZ(i)) < 0.004);
  };
  const out = Uint8Array.from({ length: pos.count }, (_, i) => +is(i));
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!t.every((v) => out[v])) kept.push(...t);
  }
  to = new BufferGeometry();
  for (const name in g.attributes) to.setAttribute(name, g.attributes[name]);
  to.setIndex(kept);
  to.boundingBox = g.boundingBox, to.boundingSphere = g.boundingSphere;
  BARE.set(g, to);
  WHOLE.set(to, g);
  return to;
}
/** The creepers of a growing tree put away, or out. */
function creepers(model: Object3D, bones: BakedBones, out: boolean): void {
  model.traverse((o) => {
    const mesh = o as Part['mesh'];
    if (mesh.skeleton === bones && mesh.name !== 'fx_leaves') mesh.geometry = out ? (WHOLE.get(mesh.geometry) ?? mesh.geometry) : WHOLE.has(mesh.geometry) ? mesh.geometry : bare(mesh.geometry);
  });
}
const Q = new Quaternion(), V = new Vector3();

/** Drawn as skinned from now on, by `bones`. The same meshes, not others in their place: whoever holds one (a hit's
 * flash, a ghost) finds it still. */
function skin(model: Object3D, bones: BakedBones): Part[] {
  const parts: Part[] = [];
  model.traverse((o) => {
    if (!(o instanceof Mesh) || (o as unknown as SkinnedMesh).isSkinnedMesh || !o.geometry.getAttribute('skinIndex')) return;
    const mesh = o as Part['mesh'];
    parts.push({ mesh, shadow: mesh.customDepthMaterial });
    Object.assign(mesh, { isSkinnedMesh: true, bindMode: 'detached', bindMatrix: new Matrix4(), bindMatrixInverse: new Matrix4(), skeleton: bones });
    if (mesh.customDepthMaterial) mesh.customDepthMaterial = depthFor(mesh, mesh.material as Material);
  });
  return parts;
}

/** Back to its own still shape. */
export function slapEnd(model: Object3D): void {
  const s = SLAPS.get(model);
  if (!s) return;
  for (const { mesh, shadow } of s.parts) Object.assign(mesh, { isSkinnedMesh: false, skeleton: undefined, customDepthMaterial: shadow });
  SPARE.push(s.bones);
  SLAPS.delete(model);
}

/** Growing while it is built (render/grow.ts), `p` of the way (0 to 1): its movement, on the same bones; false without it. */
export function branchGrow(model: Object3D, p: number): boolean {
  if (!BAKED?.at.construction) return false;
  let bones = GROWING.get(model);
  if (!bones) {
    bones = spare(BAKED);
    GROWING.set(model, bones);
    skin(model, bones);
  }
  creepers(model, bones, p >= CREEPERS);
  bones.play([['construction', p, 1]]);
  return true;
}

/** Built, or gone before it was: back to its own still shape. */
export function branchGrown(model: Object3D): void {
  const bones = GROWING.get(model);
  if (!bones) return;
  creepers(model, bones, true);
  model.traverse((o) => {
    const mesh = o as Part['mesh'];
    if (mesh.skeleton !== bones) return;
    Object.assign(mesh, { isSkinnedMesh: false, skeleton: undefined });
    if (mesh.customDepthMaterial) mesh.customDepthMaterial = depthFor(mesh, mesh.material as Material);
  });
  SPARE.push(bones);
  GROWING.delete(model);
}

/** The warm-up's (render/prewarm.ts): `model` as while it slaps, its arm at rest, until slapEnd. */
export function slapReady(model: Object3D): void {
  branchSlap(model, 0, new Map([[0, { x: 1, z: 0, t: 0 }]]), 0);
}

/** The warm-up's: `model`, a planted Protecteur, as while it shoots, at rest, until slapEnd. */
export function shotReady(model: Object3D): void {
  treeShot(model, 0, new Map([[0, { x: 0, z: 1, t: 0 }]]), 0);
}

/** Every frame: the slap `lunge` asks for (effects.ts LUNGES), `model` the planted tree. */
export function branchSlap(model: Object3D, id: number, lunges: typeof LUNGES, dt: number): void {
  const l = lunges.get(id);
  if (l && (l.t += dt) > SLAP_END) lunges.delete(id);
  let s = SLAPS.get(model);
  if (!l || l.t > SLAP_END) return slapEnd(model);
  if (s?.lunge !== l) {
    const bones = s?.bones ?? (BAKED && spare(BAKED));
    const parts = s?.parts ?? (bones ? skin(model, bones) : []);
    if (!bones || !parts.length) return;
    // the way to its foe in its own frame
    const { x, z } = V.set(l.x, 0, l.z).applyQuaternion(parts[0].mesh.parent!.getWorldQuaternion(Q).invert());
    const off = Math.atan2(x, z) - MADE_FOR;
    const all = Math.atan2(Math.sin(off), Math.cos(off)), aim = MathUtils.clamp(all, -TWIST, TWIST);
    SLAPS.set(model, (s = { lunge: l, aim, rest: all - aim, parts, bones, at: 0, turn: 0, whole: 0, from: s && { at: s.at, turn: s.turn, whole: s.whole }, since: l.t - dt }));
  }
  s.at = l.t;
  // turned to its foe as it is drawn back, home with the arm
  s.turn = s.aim * MathUtils.smootherstep(l.t, 0, 0.4) * (1 - MathUtils.smootherstep(l.t, 0.7, 1.15));
  s.whole = s.rest * MathUtils.smootherstep(l.t, 0, 0.5) * (1 - MathUtils.smootherstep(l.t, 0.7, 1.4));
  const k = s.from ? MathUtils.smootherstep(l.t - s.since, 0, BLEND) : 1;
  const layers: Layer[] = [['claque', s.at, k]];
  if (k < 1) layers.push(['claque', s.from!.at, 1 - k]);
  s.bones.play(layers, k < 1 ? MathUtils.lerp(s.from!.turn, s.turn, k) : s.turn, k < 1 ? MathUtils.lerp(s.from!.whole, s.whole, k) : s.whole);
}

/** When the planted Protecteur's thorns leave its boughs (s from the start of its gesture; `coup` in protecteur-clips.bin). */
export const SHOT_HIT = 0.74;

/**
 * Every frame: the planted Yggdrasill protecteur's volley (589, the user 30/12 « OK » on its film): its spire drawn back,
 * its tiers closing, then thrown at its foe, the tiers flung open as the thorns leave (effects.ts, LUNGES; `k` the pace
 * the volley was set to, to land on the blow's tick). Made in Blender on a foe in front; for one elsewhere the same
 * gesture turned about the trunk, no root moved. Drawn skinned for that time only, as the Branche's slap.
 */
export function treeShot(model: Object3D, id: number, lunges: typeof LUNGES, dt: number): void {
  const baked = BAKEDS.protecteur, times = baked?.at.tir?.t, l = lunges.get(id);
  const at = l ? (l.t += dt) / (l.k ?? 1) : 0;
  if (l && (!times || at > times[times.length - 1])) lunges.delete(id);
  let s = SLAPS.get(model);
  if (!l || !baked || !times || at > times[times.length - 1]) return slapEnd(model);
  if (s?.lunge !== l) {
    const bones = s?.bones ?? spare(baked);
    const parts = s?.parts ?? skin(model, bones);
    if (!parts.length) return;
    const { x, z } = V.set(l.x, 0, l.z).applyQuaternion(parts[0].mesh.parent!.getWorldQuaternion(Q).invert());
    SLAPS.set(model, (s = { lunge: l, aim: Math.atan2(x, z), rest: 0, parts, bones, at: 0, turn: 0, whole: 0, since: 0 }));
  }
  s.at = at;
  s.bones.play([['tir', at, 1]], 0, 0, s.aim);
}
