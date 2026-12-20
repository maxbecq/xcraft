// Puts a baked normal map (tools/meshy/bakenormal.py) on every material of a glb, as webp, and writes it back with
// meshopt compression (no new quantisation).
// Usage: node tools/meshy/addnormal.mjs in.glb normal.png out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [src, png, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const webp = execFileSync('magick', [png, '-quality', '92', 'webp:-'], { maxBuffer: 1 << 28 });
const tex = doc.createTexture('normal').setImage(new Uint8Array(webp)).setMimeType('image/webp');
for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(tex);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, readFileSync(dst).length);
