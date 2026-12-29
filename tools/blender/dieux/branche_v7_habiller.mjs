// The light tree given its bones and its planted shape (squelette.py), packed as the game reads it.
//   node habiller.mjs MODEL.glb NAME-poids(prefix) OUT.glb     (run from a folder with the game's node_modules)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
const [src, w, out] = process.argv.slice(2);
const raw = (n, T) => { const b = readFileSync(`${w}-${n}.raw`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const os = raw('os', Uint8Array), poids = raw('poids', Uint8Array), place = raw('place', Float32Array), normale = raw('normale', Float32Array);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src), buf = doc.getRoot().listBuffers()[0];
doc.createExtension(KHRMeshQuantization).setRequired(true);
const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()), leaf = (p) => p.getMaterial().getName() === 'branche_feuilles';
const wood = prims.filter((p) => !leaf(p)).reduce((n, p) => Math.max(n, ...p.getAttribute('_ID').getArray()), 0) + 1;
for (const p of prims) {
  const id = p.getAttribute('_ID').getArray(), n = id.length, at = (i) => id[i] + (leaf(p) ? wood : 0);
  const take = (from, k, T, f = (v) => v) => { const a = new T(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * k + j] = f(from[at(i) * k + j]); return a; };
  const acc = (a, type, norm = false) => doc.createAccessor().setBuffer(buf).setType(type).setArray(a).setNormalized(norm);
  p.setAttribute('POSITION', acc(take(place, 3, Float32Array), 'VEC3')).setAttribute('NORMAL', acc(take(normale, 3, Int8Array, (v) => Math.round(v * 127)), 'VEC3', true));
  p.setAttribute('JOINTS_0', acc(take(os, 4, Uint8Array), 'VEC4')).setAttribute('WEIGHTS_0', acc(take(poids, 4, Uint8Array), 'VEC4', true)).setAttribute('_ID', null);
  const uv = p.getAttribute('TEXCOORD_0'); uv.setArray(Uint16Array.from(uv.getArray(), (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535))).setNormalized(true);
  console.log(p.getMaterial().getName(), n, 'sommets', p.getIndices().getCount() / 3, 'triangles', p.listSemantics().join(' '));
}
for (const t of doc.getRoot().listTextures()) t.setImage(new Uint8Array(execFileSync('magick', ['-', '-quality', '84', 'webp:-'], { input: t.getImage(), maxBuffer: 1 << 28 }))).setMimeType('image/webp');
doc.createExtension(EXTTextureWebP).setRequired(true);
for (const p of prims) { // vertices and triangles in the order that packs best
  const index = p.getIndices(), [remap, n] = MeshoptEncoder.reorderMesh(Uint32Array.from(index.getArray()), true, true);
  index.setArray(Uint32Array.from(index.getArray(), (i) => remap[i])); if (n < 65536) index.setArray(Uint16Array.from(index.getArray()));
  for (const at of p.listAttributes()) { const from = at.getArray(), k = at.getElementSize(), to = new from.constructor(n * k); remap.forEach((j, i) => { if (j < n) for (let c = 0; c < k; c++) to[j * k + c] = from[i * k + c]; }); at.setArray(to); }
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
for (const t of doc.getRoot().listTextures()) console.log('image', t.getName(), t.getImage().length);
console.log(out, statSync(out).size);
