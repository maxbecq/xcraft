// The Drone's tracks off its shipped model, its legs on (z_drone_pattes.py), everything else as shipped: nodes, UVs and glows
// untouched, its own pictures but for the tracks' places in them, which the legs' paint takes.
// Usage: node tools/blender/z_drone_pattes.mjs shipped.glb pattes.glb couleur.webp normale.webp out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';

const [src, legs, colour, normal, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src), from = await io.read(legs);
const root = doc.getRoot(), scene = root.listScenes()[0], buffer = root.listBuffers()[0];
const named = (n) => root.listNodes().find((o) => o.getName() === n);

const tracks = named('ztracks');
if (!tracks) throw new Error('no tracks: not the tracked Drone');
const drop = (n) => (n.listChildren().forEach(drop), n.dispose());
drop(tracks);
// Their frames, sprockets and lamps, loose parts low on either side (looked for by place: the mesh is split along its UV seams)
for (const name of ['corps', 'cyan_drone_glow']) {
  const node = named(name), m = node.getWorldMatrix(), p = node.getMesh().listPrimitives()[0];
  const at = p.getAttribute('POSITION'), ix = p.getIndices().getArray();
  const pts = Array.from({ length: at.getCount() }, (_, i) => at.getElement(i, [])).map(([x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]));
  const ids = new Map(), up = [];
  const id = pts.map((q) => { const k = q.map((c) => c.toFixed(4)).join(); if (!ids.has(k)) up.push(ids.size), ids.set(k, ids.size); return ids.get(k); });
  const top = (i) => { while (up[i] !== i) i = up[i]; return i; };
  for (let i = 0; i < ix.length; i += 3) for (const j of [1, 2]) up[top(id[ix[i + j]])] = top(id[ix[i]]);
  const box = new Map();
  pts.forEach(([x, y], i) => { const b = box.get(top(id[i])) ?? [Infinity, -Infinity, -Infinity]; box.set(top(id[i]), [Math.min(b[0], x), Math.max(b[1], x), Math.max(b[2], y)]); });
  const kept = [];
  for (let i = 0; i < ix.length; i += 3) {
    const [lo, hi, y] = box.get(top(id[ix[i]]));
    if (!(y < 0.125 && (lo > 0.098 || hi < -0.098))) kept.push(ix[i], ix[i + 1], ix[i + 2]);
  }
  console.log(name, ix.length / 3, '->', kept.length / 3, 'triangles');
  // only the corners still used
  const used = [...new Set(kept)], to = new Map(used.map((v, i) => [v, i]));
  for (const sem of p.listSemantics()) {
    const a = p.getAttribute(sem), k = a.getElementSize(), old = a.getArray(), arr = new old.constructor(used.length * k);
    used.forEach((v, i) => arr.set(old.subarray(v * k, v * k + k), i * k));
    p.setAttribute(sem, a.clone().setArray(arr));
  }
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(kept.map((v) => to.get(v)))).setBuffer(buffer));
}

const skin = root.listMaterials().find((m) => m.getName() === 'meshy');
const copy = (n) => {
  const o = doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
  const p = n.getMesh()?.listPrimitives()[0];
  if (p) {
    const q = doc.createPrimitive().setMaterial(skin).setIndices(doc.createAccessor().setType('SCALAR').setArray(p.getIndices().getArray().slice()).setBuffer(buffer));
    // packed as the shipped parts are: 16 bits a place and a UV, 8 a normal, the node taking the scale
    const at = p.getAttribute('POSITION'), far = Math.max(...at.getArray().map(Math.abs));
    o.setScale([far, far, far]);
    const pack = { POSITION: [Int16Array, 32767 / far], NORMAL: [Int8Array, 127], TEXCOORD_0: [Uint16Array, 65535] };
    for (const [sem, [Kind, k]] of Object.entries(pack)) {
      const a = p.getAttribute(sem);
      q.setAttribute(sem, doc.createAccessor().setType(a.getType()).setNormalized(true).setArray(Kind.from(a.getArray(), (v) => Math.round(v * k))).setBuffer(buffer));
    }
    o.setMesh(doc.createMesh(n.getName()).addPrimitive(q));
  }
  for (const c of n.listChildren()) o.addChild(copy(c));
  return o;
};
for (const n of from.getRoot().listScenes()[0].listChildren()) scene.addChild(copy(n));
skin.getBaseColorTexture().setImage(readFileSync(colour)).setMimeType('image/webp');
skin.getNormalTexture().setImage(readFileSync(normal)).setMimeType('image/webp');
for (const m of root.listMeshes()) if (!m.listParents().some((x) => x !== root)) m.listPrimitives().forEach((p) => p.dispose()), m.dispose();
for (const a of root.listAccessors()) if (!a.listParents().some((x) => x !== root)) a.dispose();
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
