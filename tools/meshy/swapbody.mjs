// Puts a rebaked body (tools/meshy/rebake.py) back into its cut model: the body's geometry, UVs, node placement and
// its baked colour and normal maps (webp) in place of the cut's, the colour first (tools/meshy/zungrade.py grades the first image); the glows and every other node left as they were.
// Usage: node tools/meshy/swapbody.mjs low.glb body.glb out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

const [src, bodyPath, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const body = await io.read(bodyPath);

const isBody = (p) => p.getMaterial()?.getName().startsWith('meshy');
const find = (d) => {
  for (const n of d.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) if (isBody(p)) return { n, p };
  throw new Error('no body (material meshy)');
};
const to = find(doc), from = find(body);
const buffer = doc.getRoot().listBuffers()[0];
for (const sem of to.p.listSemantics()) to.p.setAttribute(sem, null);
for (const sem of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
  const a = from.p.getAttribute(sem);
  to.p.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setBuffer(buffer));
}
const ix = from.p.getIndices().getArray();
to.p.setIndices(doc.createAccessor().setType('SCALAR').setArray(ix.slice()).setBuffer(buffer));
to.n.setTranslation(from.n.getTranslation()).setRotation(from.n.getRotation()).setScale(from.n.getScale());

const webp = (png) => new Uint8Array(execFileSync('magick', [png, '-quality', '92', 'webp:-'], { maxBuffer: 1 << 28 }));
const m = to.p.getMaterial();
m.setBaseColorTexture(doc.createTexture('couleur').setImage(webp(bodyPath.replace('.glb', '-couleur.png'))).setMimeType('image/webp'));
m.setNormalTexture(doc.createTexture('normale').setImage(webp(bodyPath.replace('.glb', '-normale.png'))).setMimeType('image/webp'));
for (const t of doc.getRoot().listTextures()) if (!t.listParents().some((x) => x !== doc.getRoot())) t.dispose();
for (const a of doc.getRoot().listAccessors()) if (!a.listParents().some((x) => x !== doc.getRoot())) a.dispose();

doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(dst, ix.length / 3, 'body triangles');
