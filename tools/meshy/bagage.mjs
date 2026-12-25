// Straps a piece of luggage on a rigged character: a second skinned mesh, on the same skeleton, with its own picture.
// Usage: node tools/meshy/bagage.mjs in.glb pack.json colour.webp glow.webp out.glb
// pack.json: a list of parts { pos, nor, uv, w: [{ bone: weight }], idx }, in the body's rest pose; the glow picture is
// black but for what shines. The material's name (decal_) keeps its picture when the body's HD one is put on (render/hd.ts).
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { Matrix4, Vector3 } from 'three';

const [src, pack, colour, glow, dst] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src), root = doc.getRoot(), body = root.listNodes().find((n) => n.getSkin()), skin = body.getSkin();
const joints = skin.listJoints().map((j) => j.getName()), buffer = root.listBuffers()[0];
doc.createExtension(EXTTextureWebP).setRequired(true);
const parts = JSON.parse(readFileSync(pack)), all = { pos: [], nor: [], uv: [], j: [], w: [], idx: [] };
for (const p of parts) {
  const base = all.pos.length;
  all.pos.push(...p.pos); all.nor.push(...p.nor); all.uv.push(...p.uv); all.idx.push(...p.idx.map((i) => i + base));
  for (const w of p.w) {
    const four = Object.entries(w).map(([b, x]) => [joints.indexOf(b), x]);
    if (four.some(([j]) => j < 0) || four.length > 4) throw new Error(`weights: ${JSON.stringify(w)}`);
    while (four.length < 4) four.push([0, 0]);
    all.j.push(four.map((f) => f[0])); all.w.push(four.map((f) => f[1]));
  }
}
// A part with `bare` (0 at the elbow, 1 at the wrist) brings its own forearms and hands: the body's go past that point, and
// what is left at the elbow is drawn in under them.
const bare = parts.find((p) => p.bare)?.bare;
if (bare) {
  const old = body.getMesh().listPrimitives()[0], pos = old.getAttribute('POSITION'), jo = old.getAttribute('JOINTS_0'), we = old.getAttribute('WEIGHTS_0');
  const rest = (n) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(joints.indexOf(n), [])).invert());
  const arms = ['Right', 'Left'].map((s) => ({ own: [`${s}ForeArm`, `${s}Hand`].map((n) => joints.indexOf(n)), a: rest(`${s}ForeArm`), d: rest(`${s}Hand`).sub(rest(`${s}ForeArm`)) }));
  const rank = Array.from({ length: pos.getCount() }, (_, i) => {
    const j = jo.getElement(i, []), w = we.getElement(i, []), arm = arms.find((m) => j.reduce((s, x, k) => s + (m.own.includes(x) ? w[k] : 0), 0) > 0.5);
    if (!arm) return -1;
    const p = new Vector3(...pos.getElement(i, [])).sub(arm.a), at = p.dot(arm.d) / arm.d.lengthSq(), out = p.addScaledVector(arm.d, -at), most = 0.115 - 0.13 * Math.max(0, at - 0.05);
    if (at > 0.05 && out.length() > most) pos.setElement(i, out.setLength(Math.max(0.05, most)).addScaledVector(arm.d, Math.min(at, bare + 0.15)).add(arm.a).toArray());
    return at;
  });
  const ix = old.getIndices().getArray(), kept = [];
  for (let t = 0; t < ix.length; t += 3) if ((rank[ix[t]] + rank[ix[t + 1]] + rank[ix[t + 2]]) / 3 < bare) kept.push(ix[t], ix[t + 1], ix[t + 2]);
  old.getIndices().setArray(new Uint32Array(kept));
  console.log('arms off', (ix.length - kept.length) / 3, 'triangles');
}
const picture = (name, file) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(readFileSync(file)));
const put = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
body.getMesh().listPrimitives()[0].getMaterial().setName('meshy');
const paint = doc.createMaterial('decal_sac').setMetallicFactor(0).setRoughnessFactor(0.8).setBaseColorTexture(picture('sac', colour)).setEmissiveTexture(picture('sac_glow', glow)).setEmissiveFactor([1, 1, 1]);
const prim = doc.createPrimitive().setMaterial(paint).setIndices(put('SCALAR', new Uint16Array(all.idx)))
  .setAttribute('POSITION', put('VEC3', new Float32Array(all.pos.flat()))).setAttribute('NORMAL', put('VEC3', new Float32Array(all.nor.flat()))).setAttribute('TEXCOORD_0', put('VEC2', new Float32Array(all.uv.flat())))
  .setAttribute('JOINTS_0', put('VEC4', new Uint16Array(all.j.flat()))).setAttribute('WEIGHTS_0', put('VEC4', new Float32Array(all.w.flat())));
const node = doc.createNode('sac').setMesh(doc.createMesh('sac').addPrimitive(prim)).setSkin(skin);
const parent = root.listNodes().find((n) => n.listChildren().includes(body));
(parent ?? root.listScenes()[0]).addChild(node);
await io.write(dst, doc);
console.log('luggage', all.idx.length / 3, 'triangles,', all.pos.length, 'vertices');
