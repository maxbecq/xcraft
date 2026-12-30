// The planted Yggdrasill protecteur's light tree (protecteur_a_export.py), packed as the game reads it. It stands still: no bones.
//   node tools/blender/dieux/protecteur_a_habiller.mjs MODEL.glb public/models/protecteur-meshy.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
doc.createExtension(KHRMeshQuantization).setRequired(true);
const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
for (const p of prims) {
  p.setAttribute('_ID', null); // the export's own mark, for bones this tree has not got
  const uv = p.getAttribute('TEXCOORD_0'); uv.setArray(Uint16Array.from(uv.getArray(), (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535))).setNormalized(true);
  console.log(p.getMaterial().getName(), uv.getCount(), 'sommets', p.getIndices().getCount() / 3, 'triangles', p.listSemantics().join(' '));
}
for (const t of doc.getRoot().listTextures()) t.setImage(new Uint8Array(execFileSync('magick', ['-', '-quality', '84', 'webp:-'], { input: t.getImage(), maxBuffer: 1 << 28 }))).setMimeType('image/webp');
doc.createExtension(EXTTextureWebP).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
console.log(out, statSync(out).size);
