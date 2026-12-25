/*
 * Broader shoulders for a rigged Human, a trial (backlog 612): the vertices round each shoulder joint are scaled away
 * from it, fading out down the arm and into the chest; head, weights, joints and clips stay as they are.
 * Also lists the faces of a stretch of bone, for the painter (sources-3d/humains-evolutions-612/bleu.py).
 * Usage: node tools/meshy/evolue.mjs <in.glb> <out.glb> <scale> <faces.json> [Bone,from,to ...]   (from, to: along the bone, 0 to 1)
 */
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, scale, faces, ...stretches] = process.argv.slice(2);
const doc = await io.read(src), node = doc.getRoot().listNodes().find((n) => n.getMesh() && n.getSkin());
const skin = node.getSkin(), prim = node.getMesh().listPrimitives()[0], joints = skin.listJoints();
const [P, J, W, UV] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0', 'TEXCOORD_0'].map((s) => prim.getAttribute(s)), ix = prim.getIndices().getArray();
const at = (name) => { const i = joints.findIndex((j) => j.getName() === name); return new Vector3().setFromMatrixPosition(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i, [])).invert()); };
const child = (name) => at(joints.find((j) => j.getName() === name).listChildren().find((c) => joints.includes(c)).getName());
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const weight = (i, test) => { const j = J.getElement(i, []), w = W.getElement(i, []); return w.reduce((s, v, k) => s + (test(joints[j[k]].getName()) ? v : 0), 0); };
const pos = Array.from({ length: P.getCount() }, (_, i) => new Vector3().fromArray(P.getElement(i, [])));
const out = pos.map((p, i) => {
  const q = p.clone();
  for (const side of ['Left', 'Right']) {
    const a = at(side + 'Arm'), l = a.distanceTo(at(side + 'ForeArm')), w = (1 - smooth(p.distanceTo(a), 0.45 * l, 1.05 * l)) * (1 - weight(i, (n) => /head|neck/i.test(n)));
    q.addScaledVector(p.clone().sub(a), (scale - 1) * w);
  }
  return q;
});
const picked = [];
for (let t = 0; t < ix.length; t += 3) {
  const v = [ix[t], ix[t + 1], ix[t + 2]], c = v.reduce((s, i) => s.add(pos[i]), new Vector3()).divideScalar(3);
  stretches.forEach((s, k) => {
    const [bone, from, to] = s.split(','), a = at(bone), d = child(bone).sub(a), x = c.clone().sub(a).dot(d) / d.lengthSq();
    if (x >= +from && x <= +to && v.reduce((s2, i) => s2 + weight(i, (n) => n === bone), 0) > 1.2) picked.push([k, ...v.map((i) => UV.getElement(i, []))]);
  });
}
writeFileSync(faces, JSON.stringify(picked));
// positions back as floats: the packing quantises them again
P.setArray(new Float32Array(out.flatMap((p) => p.toArray()))).setNormalized(false);
await io.write(dst, doc);
console.log(dst, ix.length / 3, 'triangles,', picked.length, 'faces picked');
