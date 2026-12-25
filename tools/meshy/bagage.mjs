// Straps a piece of luggage on a rigged character: a second skinned mesh, on the same skeleton, with its own picture.
// Usage: node tools/meshy/bagage.mjs in.glb pack.json colour.webp glow.webp out.glb
// pack.json: a list of parts { pos, nor, uv, w: [{ bone: weight }], idx }, in the body's rest pose; the glow picture is
// black but for what shines. The material's name (decal_) keeps its picture when the body's HD one is put on (render/hd.ts).
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';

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
