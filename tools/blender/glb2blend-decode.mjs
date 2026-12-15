// Decodes meshopt from game .glb files so Blender can import them (tools/blender/glb2blend.py).
// Usage: NODE_PATH=<repo>/node_modules node tools/blender/glb2blend-decode.mjs <out dir> <model.glb> ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { basename, join } from 'node:path';

const [out, ...files] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of files) {
  const doc = await io.read(f);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  await io.write(join(out, basename(f)), doc);
}
