// Triangles and primitives of glb files, as the game draws them (meshopt-compressed ones decoded).
// Usage: node tools/meshy/tris.mjs public/models/thor-meshy.glb ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

export async function tris(file) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  let t = 0, prims = 0;
  // per mesh node instance, as drawn
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      prims++;
      t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return { tris: t, prims };
}

if (import.meta.url === `file://${process.argv[1]}`)
  for (const f of process.argv.slice(2)) {
    const { tris: t, prims } = await tris(f);
    console.log(`${f}\t${t}\t${prims}`);
  }
