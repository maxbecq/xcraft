// The Artefacterie's cooked glb (artefacterie_cuisson.py) made light for the game: its stand-in flames taken off (the
// game draws its own, unitfx.ts artefactFx), its unused vertex colours too, cut from 46 976 to 15 000 triangles
// (under that the cut crosses the texture's seams: a striped facet on a broken column), quantised.
//   node tools/blender/dieux/artefacterie_alleger.mjs cooked.glb public/models/artefacterie-meshy.glb
// Its HUD icon is drawn from the cooked glb itself, for its flames (tools/meshy/icons.py).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decimate } from '../../meshy/decimate.mjs';

const [src, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (node.getName() === 'flammes') {
    for (const p of mesh.listPrimitives()) p.getMaterial().dispose(), p.dispose();
    mesh.dispose();
    node.dispose();
    continue;
  }
  node.setName(node.getName().replace(/\.\d+$/, ''));
  mesh?.setName(node.getName());
  for (const p of mesh?.listPrimitives() ?? []) for (const s of p.listSemantics()) if (s.startsWith('COLOR')) p.setAttribute(s, null);
}
const dir = mkdtempSync(join(tmpdir(), 'artefacterie-'));
await io.write(join(dir, 'a.glb'), doc);
console.log('triangles', await decimate(join(dir, 'a.glb'), join(dir, 'b.glb'), 15000));
execFileSync('npx', ['-y', '@gltf-transform/cli@4.1.1', 'meshopt', join(dir, 'b.glb'), dst]);
