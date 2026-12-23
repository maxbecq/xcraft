// A glb's JPEG and PNG textures to WebP, at their own size; its meshes left as they are (no new quantisation).
// Usage: node tools/meshy/webp.mjs in.glb out.glb [quality, 92]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';

const [src, dst, quality = '92'] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
for (const t of doc.getRoot().listTextures()) {
  if (t.getMimeType() === 'image/webp') continue;
  t.setImage(new Uint8Array(execFileSync('magick', ['-', '-quality', quality, 'webp:-'], { input: t.getImage(), maxBuffer: 1 << 28 }))).setMimeType('image/webp');
}
doc.createExtension(EXTTextureWebP).setRequired(true);
await io.write(dst, doc);
