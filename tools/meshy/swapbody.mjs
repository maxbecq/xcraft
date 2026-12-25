// Puts a rebaked body (tools/meshy/rebake.py) back into its cut model: the geometry and UVs of its
// painted parts, by node name, and their baked colour and normal maps (webp) in place of the cut's, the colour first (tools/meshy/zungrade.py grades the first image); the glows and every other node left as they were.
// Usage: node tools/meshy/swapbody.mjs low.glb body.glb out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const [src, bodyPath, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const body = await io.read(bodyPath);

const isBody = (p) => p.getMaterial()?.getName().startsWith('meshy');
const find = (d) => {
  const found = new Map();
  for (const n of d.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) if (isBody(p)) found.set(n.getName(), p);
  if (!found.size) throw new Error('no body (material meshy)');
  return found;
};
const to = find(doc), from = find(body);
const buffer = doc.getRoot().listBuffers()[0];
let tris = 0;
for (const [name, p] of to) { // (rebake.py leaves each part in its node's own frame)
  const q = from.get(name);
  if (!q) throw new Error(`no rebaked part ${name}`);
  for (const sem of p.listSemantics()) p.setAttribute(sem, null);
  for (const sem of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
    const a = q.getAttribute(sem);
    p.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setBuffer(buffer));
  }
  const ix = q.getIndices().getArray();
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(ix.slice()).setBuffer(buffer));
  tris += ix.length / 3;
}

// SIZE: the colour's size, QUALITY its webp quality; compressed once, here, unsmoothed: a second pass (compress.sh) wiped the dark paint's fine dirt
const webp = (png, ...how) => new Uint8Array(execFileSync('magick', [png, ...how, '-quality', process.env.QUALITY ?? '95', '-define', 'webp:sns-strength=0', '-define', 'webp:filter-strength=0', '-define', 'webp:use-sharp-yuv=1', 'webp:-'], { maxBuffer: 1 << 28 }));
const colour = webp(bodyPath.replace('.glb', '-couleur.png'), '-resize', `${process.env.SIZE ?? 4096}x>`), normal = webp(bodyPath.replace('.glb', '-normale.png'), '-resize', `${process.env.RELIEF ?? 1024}x>`); // relief: half the colour's size is enough
const [m] = to.values().map((p) => p.getMaterial());
m.setBaseColorTexture(doc.createTexture('couleur').setImage(colour).setMimeType('image/webp'));
m.setNormalTexture(doc.createTexture('normale').setImage(normal).setMimeType('image/webp'));
// a part's own picture still as Blender exported it (the Coléoptère's glass)
for (const t of doc.getRoot().listTextures())
  if (t.getMimeType() === 'image/png') t.setImage(new Uint8Array(execFileSync('magick', ['-', '-resize', '256x256>', '-quality', '92', 'webp:-'], { input: t.getImage(), maxBuffer: 1 << 28 }))).setMimeType('image/webp');
const glow = bodyPath.replace('.glb', '-lueur.png');
if (m.getEmissiveTexture()) {
  if (!existsSync(glow)) throw new Error(`no ${glow}: the body's glow map lies in its old UVs`);
  m.setEmissiveTexture(doc.createTexture('lueur').setImage(webp(glow, '-resize', '1024x1024>')).setMimeType('image/webp'));
}
for (const t of doc.getRoot().listTextures()) if (!t.listParents().some((x) => x !== doc.getRoot())) t.dispose();
for (const a of doc.getRoot().listAccessors()) if (!a.listParents().some((x) => x !== doc.getRoot())) a.dispose();

doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, tris, 'body triangles');
