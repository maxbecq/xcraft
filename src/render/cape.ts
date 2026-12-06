import { Bone, MathUtils, Matrix4, type Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three';

/**
 * Apollon's cape lifted by his legs (the user, 06/12: "Les jambes dépassent de la cape derrière. Est-il possible
 * d'animer la cape pour qu'elle soit soulevée par les jambes ?"). His walk clip moves no cloth: the cape hung from his
 * hips and a heel swinging back went through it. Two bones made up at load under his hips, one behind each leg, take
 * the cape below the small of his back (more of it the lower and the further behind, so it bends, not hinges); each
 * frame a bone turns back just far enough for the cloth to clear that leg's knee, shin and heel. Render only.
 *
 * Measures in the model's own units (as loaded, 1.9 high, facing +Z, feet at y = 0).
 */
const CAPE = {
  top: 1.2, // the hinge: the small of his back, under the shield
  full: 0.6, // below this height the cloth is wholly the bones'
  behind: [0.08, 0.2], // none of it nearer than this behind his axis (the panels by his arms stay), all of it past that
  hinge: -0.13, // the hinge's z, the back of his hips
  mid: 0.053, // between his legs
  half: 0.1, // the left bone's share hands over to the right's across this width
  reach: 0.1, // the cloth within this of a leg's line, either side, is what that leg meets
  gain: 1.25, // lifted a little more than the leg needs: cloth pushed, not grazed
  stand: 1.15, // standing, a leg held back: draped over it, with room for his breathing
  share: 0.7, // standing, how much of one half's lift the other takes
  leg: 0.09, // a leg's radius round its joints, the heel behind the ankle
  max: 1.1,
  rise: 30, // per second: up at once, a heel does not wait
  fall: 7, // and back down as cloth settles
};
/** On: the user's "Validé" on the second video (06/12). */
const CAPE_LIFT = true;
const LEGS = [['LeftLeg', 'LeftFoot', 'LeftToeBase'], ['RightLeg', 'RightFoot', 'RightToeBase']];
const NAMES = ['capeL', 'capeR'];
/** The hips' own frame at rest: which way is down and back in it, the hinge's axis, and its units per model unit. */
const frame = { down: new Vector3(), back: new Vector3(), axis: new Vector3(), scale: 1 };
/** Per leg: how far behind the hinge the cloth's inner face hangs at rest, by tenths of a unit below it (the cape wraps
 * round him: nearer behind a leg than behind his spine). */
const rest: number[][] = [[], []];

/** At load: the two bones, and the cape's vertices (his paint's blue and its dark lining) handed to them. */
export function rigCape(mesh: SkinnedMesh): void {
  const g = mesh.geometry;
  const pos = g.getAttribute('position'), col = g.getAttribute('color'), index = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight');
  const sk = mesh.skeleton, h = sk.bones.findIndex((b) => b.name === 'Hips');
  if (!CAPE_LIFT || !col || h < 0 || sk.bones.some((b) => b.name === NAMES[0])) return;
  const toHips = sk.boneInverses[h], o = new Vector3().applyMatrix4(toHips);
  frame.down.set(0, -1, 0).applyMatrix4(toHips).sub(o);
  frame.scale = frame.down.length();
  frame.down.normalize();
  frame.back.set(0, 0, -1).applyMatrix4(toHips).sub(o).normalize();
  frame.axis.crossVectors(frame.down, frame.back).normalize();
  const hinge = new Vector3(CAPE.mid, CAPE.top, CAPE.hinge).applyMatrix4(toHips);
  const bones = [...sk.bones], inverses = [...sk.boneInverses];
  for (const name of NAMES) {
    const b = new Bone();
    b.name = name;
    b.position.copy(hinge);
    sk.bones[h].add(b);
    bones.push(b);
    // At rest it stands where the hips do: what it takes from them does not move.
    inverses.push(new Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z).multiply(toHips));
  }
  const n = sk.bones.length;
  const legX = LEGS.map((l) => l.reduce((x, nm) => x + new Vector3().applyMatrix4(new Matrix4().copy(sk.boneInverses[sk.bones.findIndex((b) => b.name === nm)]).invert()).x, 0) / l.length);
  const near: number[][] = [new Array(13).fill(Infinity), new Array(13).fill(Infinity)];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), r = col.getX(i), gr = col.getY(i), b = col.getZ(i);
    if (y >= CAPE.top || !((b > r * 1.4 && b > 0.15) || Math.max(r, gr, b) < 0.12)) continue;
    const w = MathUtils.smoothstep(CAPE.top - y, 0, CAPE.top - CAPE.full) * MathUtils.smoothstep(-pos.getZ(i), CAPE.behind[0], CAPE.behind[1]);
    if (w < 0.01) continue;
    for (let k = 0; k < 2; k++) {
      const bin = Math.round((CAPE.top - y) * 10);
      if (w > 0.5 && Math.abs(pos.getX(i) - legX[k]) < CAPE.reach) near[k][bin] = Math.min(near[k][bin], CAPE.hinge - pos.getZ(i));
    }
    // Its two strongest bones keep the rest.
    const old = [0, 1, 2, 3].map((k) => [index.getComponent(i, k), weight.getComponent(i, k)]).sort((p, q) => q[1] - p[1]);
    const keep = (1 - w) / (old[0][1] + old[1][1] || 1), left = MathUtils.smoothstep(pos.getX(i), CAPE.mid - CAPE.half, CAPE.mid + CAPE.half);
    index.setXYZW(i, old[0][0], old[1][0], n, n + 1);
    weight.setXYZW(i, old[0][1] * keep, old[1][1] * keep, w * left, w * (1 - left));
  }
  index.needsUpdate = weight.needsUpdate = true;
  for (let k = 0; k < 2; k++) {
    // Each height's nearest cloth, its neighbours' too (a fold between two samples), and below the hem the hem's.
    let last = 0.1;
    const filled = near[k].map((v) => (last = Number.isFinite(v) ? v : last));
    rest[k] = filled.map((_, i) => Math.min(filled[Math.max(0, i - 1)], filled[i], filled[Math.min(12, i + 1)]));
  }
  mesh.bind(new Skeleton(bones, inverses), mesh.bindMatrix);
}

const parts = new WeakMap<Object3D, { hips: Object3D; sides: { bone: Object3D; leg: Object3D[]; lift: number }[] } | null>();
const q = new Vector3(), q2 = new Vector3();

/**
 * Each frame, his clip's pose set: each side of the cape turned back as far as its leg needs. Standing (idle, his
 * shot), his rest pose holds a leg back and its calf came through the hem like a notch cut in the cloth (the user,
 * 06/12: "Oui, on ferme"): there the cape drapes over his shin down to the hem, both halves together.
 */
export function liftCape(model: Object3D, dt: number, walking: boolean): void {
  let p = parts.get(model);
  if (p === undefined) {
    const hips = model.getObjectByName('Hips'), bones = NAMES.map((nm) => model.getObjectByName(nm)), legs = LEGS.map((l) => l.map((nm) => model.getObjectByName(nm)));
    p = hips && bones.every(Boolean) && legs.flat().every(Boolean) ? { hips, sides: bones.map((bone, i) => ({ bone: bone!, leg: legs[i] as Object3D[], lift: 0 })) } : null;
    parts.set(model, p);
  }
  if (!p) return;
  p.hips.updateWorldMatrix(true, true);
  const wants = p.sides.map((s, side) => {
    let want = 0;
    const need = (v: Vector3): void => {
      p!.hips.worldToLocal(v).sub(s.bone.position);
      const down = v.dot(frame.down) / frame.scale, back = v.dot(frame.back) / frame.scale + CAPE.leg;
      if (down > 0.15) want = Math.max(want, Math.atan2(back, down) - Math.atan2(rest[side][Math.min(12, Math.round(down * 10))], down));
    };
    if (walking) {
      for (const b of s.leg) need(b.getWorldPosition(q));
      need(s.leg[0].getWorldPosition(q).lerp(s.leg[1].getWorldPosition(q2), 0.5)); // mid shin
      return want * CAPE.gain;
    }
    // Standing: his shin down to the hem, not the heel below it.
    for (const t of [0, 0.25, 0.5, 0.75, 0.9]) need(s.leg[0].getWorldPosition(q).lerp(s.leg[1].getWorldPosition(q2), t));
    return want * CAPE.stand;
  });
  p.sides.forEach((s, side) => {
    // Standing, the other half follows most of the way: one drape over the leg held back, not a fold down the middle.
    const want = Math.min(walking ? wants[side] : Math.max(wants[side], wants[1 - side] * CAPE.share), CAPE.max);
    s.lift += (want - s.lift) * Math.min(1, dt * (want > s.lift ? CAPE.rise : CAPE.fall));
    s.bone.quaternion.setFromAxisAngle(frame.axis, s.lift);
  });
}
