/*
 * The Belluaire's rider seated and holding the reins (point 403, the user 22/12: « le belluaire ne doit pas flotter
 * au dessus de l'unité », « son bras gauche doit être ajouté et il doit tenir les rênes de l'allosaure »).
 * - Seat: belluaire-raptor.mjs shrank the rider about his hips, which lifted his seat off the raptor's back; he and his
 *   lance are lowered by DROP (the mesh's own frame, y up), vertices by their weight on his joints and the lance's.
 * - Left arm: its idle and walk folded the forearm back onto the shoulder, so it read as missing. It is laid forward
 *   and down instead, the hand over the raptor's withers (HAND, from the hips, the mesh's frame: x his left, z
 *   forward), solved for in the armature, the same in every clip but his fall.
 * - Reins: two thin leather cords from that hand to its bit, arched just over the raptor's neck, bending
 *   with the hand at one end, the neck between and the head at the other.
 * Run after belluaire-raptor.mjs. Usage: node tools/meshy/belluaire-seat.mjs in.glb out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';

const DROP = 0.052;
const HAND = new Vector3(0.06, 0.08, 0.13);
const MOUTH = [new Vector3(0.043, -0.155, 0.86), new Vector3(-0.057, -0.155, 0.86)]; // the bit's rings, the mesh's frame
const LEATHER = [0.3172, 0.7316]; // a dark brown strap's texel in the atlas
const REIN = 0.0045; // its thickness (radius)

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const named = (n) => root.listNodes().find((o) => o.getName() === n);
const below = (n, out = []) => (n.listChildren().forEach((c) => (out.push(c), below(c, out))), out);
const hips = named('rider_Hips');
const lance = named('lance');
const moved = new Set([hips, ...below(hips), lance, ...below(lance)]);
const ibm = skin.getInverseBindMatrices();
const bindOf = (n) => new Matrix4().fromArray(ibm.getElement(joints.indexOf(n), [])).invert();
const nodeWorld = (n) => new Matrix4().fromArray(n.getWorldMatrix());
// the mesh's frame to the armature's (a similarity), from the hips at rest
const B = nodeWorld(hips).multiply(new Matrix4().fromArray(ibm.getElement(joints.indexOf(hips), [])));

// --- seat
const d = new Vector3(0, -DROP, 0);
const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const pos = prim.getAttribute('POSITION');
const J = prim.getAttribute('JOINTS_0');
const W = prim.getAttribute('WEIGHTS_0');
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  const k = j.reduce((s, jj, q) => s + (moved.has(joints[jj]) ? w[q] : 0), 0);
  if (k) pos.setElement(i, new Vector3().fromArray(pos.getElement(i, [])).addScaledVector(d, k).toArray());
}
joints.forEach((n, i) => {
  if (moved.has(n)) ibm.setElement(i, new Matrix4().fromArray(ibm.getElement(i, [])).multiply(new Matrix4().makeTranslation(-d.x, -d.y, -d.z)).toArray());
});
// in the spine's frame (hips and lance both hang from it)
const spine = hips.getParentNode();
const Bl = new Matrix4().copy(B).setPosition(0, 0, 0);
const dNode = d.clone().applyMatrix4(Bl); // armature frame, scaled
const spineInv = nodeWorld(spine).setPosition(0, 0, 0).invert();
const dLocal = dNode.clone().applyMatrix4(spineInv);
for (const n of [hips, lance]) n.setTranslation(new Vector3().fromArray(n.getTranslation()).add(dLocal).toArray());
const shifted = new Set();
for (const a of root.listAnimations())
  for (const c of a.listChannels()) {
    const n = c.getTargetNode();
    const out = c.getSampler().getOutput();
    if (c.getTargetPath() !== 'translation' || (n !== hips && n !== lance) || shifted.has(out)) continue;
    shifted.add(out);
    for (let i = 0; i < out.getCount(); i++) out.setElement(i, new Vector3().fromArray(out.getElement(i, [])).add(dLocal).toArray());
  }

// --- left arm: a three.js copy of the armature at rest, solved by coordinate descent
const obj = new Map();
const build = (n, parent) => {
  const o = new Object3D();
  o.position.fromArray(n.getTranslation());
  o.quaternion.fromArray(n.getRotation());
  o.scale.fromArray(n.getScale());
  parent?.add(o);
  obj.set(n, o);
  n.listChildren().forEach((c) => build(c, o));
  return o;
};
const top = root.listScenes()[0].listChildren()[0];
const scene = build(top);
const arm = obj.get(named('rider_LeftArm'));
const fore = obj.get(named('rider_LeftForeArm'));
const hand = obj.get(named('rider_LeftHand'));
const hipsBind = new Vector3().setFromMatrixPosition(bindOf(hips)); // already lowered
const target = hipsBind.clone().add(HAND).applyMatrix4(B);
const handAt = () => (scene.updateMatrixWorld(true), new Vector3().setFromMatrixPosition(hand.matrixWorld));
const rest = [arm.quaternion.clone(), fore.quaternion.clone()];
const cost = () => handAt().distanceToSquared(target) + 0.0004 * (arm.quaternion.angleTo(rest[0]) ** 2 + fore.quaternion.angleTo(rest[1]) ** 2) * target.length() ** 2;
const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
for (let step = 0.3; step > 1e-4; step *= 0.7)
  for (let it = 0; it < 40; it++) {
    let better = false;
    for (const o of [arm, fore])
      for (const ax of axes)
        for (const s of [step, -step]) {
          const q0 = o.quaternion.clone();
          const c0 = cost();
          o.quaternion.multiply(new Quaternion().setFromAxisAngle(ax, s));
          if (cost() < c0) better = true;
          else o.quaternion.copy(q0);
        }
    if (!better) break;
  }
const miss = handAt().distanceTo(target) / new Vector3(1, 0, 0).applyMatrix4(Bl).length();
console.log('hand misses its place by', miss.toFixed(4), '(mesh units)');
named('rider_LeftArm').setRotation(arm.quaternion.toArray());
named('rider_LeftForeArm').setRotation(fore.quaternion.toArray());
for (const a of root.listAnimations()) {
  if (a.getName() === 'die') continue;
  for (const c of a.listChannels()) {
    const o = obj.get(c.getTargetNode());
    if (c.getTargetPath() !== 'rotation' || (o !== arm && o !== fore)) continue;
    const n = c.getSampler().getInput().getCount();
    const q = o.quaternion.toArray();
    // its own output: a sampler may be shared with the fall
    c.getSampler().setOutput(doc.createAccessor().setType('VEC4').setArray(new Float32Array(Array.from({ length: n }, () => q).flat())).setBuffer(root.listBuffers()[0]));
  }
}

// --- reins: from the hand over the neck to the bit, laid against the raptor as it stands idle, in the mesh's
// frame
// the raptor as it stands idle (its neck raised since it was bound): the first key of every joint's idle
const idle = root.listAnimations().find((a) => a.getName() === 'idle');
for (const c of idle.listChannels()) {
  const o = obj.get(c.getTargetNode());
  const v = c.getSampler().getOutput().getElement(0, []);
  if (c.getTargetPath() === 'rotation') o.quaternion.fromArray(v);
  else if (c.getTargetPath() === 'translation') o.position.fromArray(v);
  else o.scale.fromArray(v);
}
scene.updateMatrixWorld(true);
const Binv = B.clone().invert();
const skinOf = (j) => obj.get(joints[j]).matrixWorld.clone().multiply(new Matrix4().fromArray(ibm.getElement(j, [])));
const skins = joints.map((_, j) => skinOf(j));
const blend = (js, ws) => new Matrix4().fromArray(skins[0].elements.map((_, e) => js.reduce((sum, j, q) => sum + skins[j].elements[e] * ws[q], 0)));
const atRest = (js, ws) => Binv.clone().multiply(blend(js, ws)); // bound → at rest, the mesh's frame
const jHand = joints.indexOf(named('rider_LeftHand'));
const jNeck = joints.indexOf(named('neck'));
const jHead = joints.indexOf(named('head'));
const handRest = handAt().applyMatrix4(Binv);
const raptor = [];
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  if (moved.has(joints[j[w.indexOf(Math.max(...w))]])) continue;
  raptor.push(new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(atRest(j, w)));
}
const bits = MOUTH.map((v) => v.clone().applyMatrix4(atRest([jHead], [1])));
const skinAt = (ja, wa, jb, wb) => blend([ja, jb], [wa, wb]).invert().multiply(B); // at rest → bound
const verts = [];
const tris = [];
const N = 28;
for (const bit of bits) {
  // over the neck's top half-way, the cord just clear of it
  const mid = handRest.clone().lerp(bit, 0.5);
  let crest = -Infinity;
  for (const v of raptor) if (Math.hypot(v.x - mid.x, v.z - mid.z) < 0.05) crest = Math.max(crest, v.y);
  const ctrl = new Vector3(mid.x, 2 * (crest + 2 * REIN) - (handRest.y + bit.y) / 2, mid.z);
  const path = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const p = handRest.clone().multiplyScalar((1 - t) ** 2).addScaledVector(ctrl, 2 * t * (1 - t)).addScaledVector(bit, t * t);
    path.push(p);
  }
  const base = verts.length;
  path.forEach((p, k) => {
    const t = k / N;
    const dir = path[Math.min(N, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize();
    const u = new Vector3(0, 1, 0).cross(dir).normalize();
    const v = dir.clone().cross(u);
    // held by the hand at its very end only, then lying on the neck, the head's at the bit
    const [ja, jb, wb] = t < 0.6 ? [jHand, jNeck, Math.min(1, t / 0.12)] : [jNeck, jHead, (t - 0.6) / 0.4];
    // bound so that it shows there idle: the hand is not where it was bound (the arm laid forward)
    const M = skinAt(ja, 1 - wb, jb, wb);
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2;
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      verts.push({ POSITION: p.clone().addScaledVector(n, REIN).applyMatrix4(M).toArray(), NORMAL: n.clone().transformDirection(M).toArray(), TEXCOORD_0: LEATHER, JOINTS_0: [ja, jb, 0, 0], WEIGHTS_0: [1 - wb, wb, 0, 0] });
    }
  });
  for (let k = 0; k < N; k++)
    for (let q = 0; q < 4; q++) {
      const a = base + k * 4 + q;
      const b = base + k * 4 + ((q + 1) % 4);
      tris.push(a, b, a + 4, b, b + 4, a + 4);
    }
}
const n0 = pos.getCount();
for (const k of prim.listSemantics()) {
  const a = prim.getAttribute(k);
  const arr = a.getArray();
  const g = new arr.constructor((n0 + verts.length) * a.getElementSize());
  g.set(arr);
  a.setArray(g);
  verts.forEach((r, j) => a.setElement(n0 + j, r[k]));
}
const old = prim.getIndices().getArray();
const idx = new Uint16Array(old.length + tris.length);
idx.set(old);
idx.set(tris.map((i) => i + n0), old.length);
prim.getIndices().setArray(idx);
console.log('reins', verts.length, 'vertices', tris.length / 3, 'triangles');
await io.write(dst, doc);
console.log('written', dst);
