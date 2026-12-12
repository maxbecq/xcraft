// Grafts the extension parts (`ext_*` nodes) of a Blender export onto a model already in the game, leaving the rest of
// it untouched: for a building whose own Blender source is no longer at hand (the Psycho-assembleur v6). The export
// must be modelled in the building's own frame; its parts take the game model's root transform (fable.mjs's scale and
// centring) and its materials of the same name (marbre).
// Usage: node tools/meshy/graft-ext.mjs <blender export.glb> <public/models/type-meshy.glb>
// Graft onto the model without extensions (git show origin/main:public/models/type-meshy.glb): the parts a new graft
// replaces leave their meshes and textures behind in the file.
// Its textures are copied as they are: turn them to WebP first (npx @gltf-transform/cli webp export.glb small.glb).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [src, dst] = process.argv.slice(2);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(dst);
const [scene] = doc.getRoot().listScenes();
const [root] = scene.listChildren();
const own = new Map(doc.getRoot().listMaterials().map((m) => [m.getName(), m]));
for (const n of root.listChildren()) if (n.getName().startsWith('ext_')) n.dispose(); // grafted before: replaced
const from = (await io.read(src)).getRoot();
const exts = from.listScenes()[0].listChildren().filter((n) => n.getName().startsWith('ext_'));
if (!exts.length) throw new Error(`no ext_* node in ${src}`);
const buffer = doc.getRoot().listBuffers()[0];
const copy = (a) => a && doc.createAccessor(a.getName(), buffer).setType(a.getType()).setArray(a.getArray().slice());
// A material of the building's by its name (marbre), else a copy: colour, light, roughness, and its painted textures
// (colour and light: the extensions' painted atlas, `assembleur_ext_peint`).
const texture = (t) => t && doc.createTexture(t.getName()).setImage(t.getImage()).setMimeType(t.getMimeType());
const material = (m) =>
  own.get(m.getName()) ??
  own
    .set(m.getName(), doc.createMaterial(m.getName()).setBaseColorFactor(m.getBaseColorFactor()).setEmissiveFactor(m.getEmissiveFactor()).setRoughnessFactor(m.getRoughnessFactor()).setMetallicFactor(m.getMetallicFactor()).setDoubleSided(m.getDoubleSided()).setBaseColorTexture(texture(m.getBaseColorTexture())).setEmissiveTexture(texture(m.getEmissiveTexture())))
    .get(m.getName());
const graft = (n) => {
  const node = doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
  if (n.getMesh()) {
    const mesh = doc.createMesh(n.getMesh().getName());
    for (const p of n.getMesh().listPrimitives()) {
      const q = doc.createPrimitive().setIndices(copy(p.getIndices())).setMaterial(material(p.getMaterial()));
      for (const k of ['POSITION', 'NORMAL', 'TEXCOORD_0']) if (p.getAttribute(k)) q.setAttribute(k, copy(p.getAttribute(k)));
      mesh.addPrimitive(q);
    }
    node.setMesh(mesh);
  }
  for (const c of n.listChildren()) node.addChild(graft(c));
  return node;
};
for (const n of exts) root.addChild(graft(n));
await io.write(dst, doc);
console.log(dst, 'grafted', exts.map((n) => n.getName()).join(' '));
