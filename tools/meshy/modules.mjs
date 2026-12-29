// Before backlog 698 (its modules come from sources-3d/isdaris-psycho-hex-698/psycho_hex.py since).
// The Psycho-assembleur's modules (modassembleur, modbalise, modtotem: its extensions, buildings of their own beside
// it) from the Blender export of its three extensions, modelled in the building's own frame (`ext_*` nodes of
// tools/blender/isdaris/nanoext.py, which writes nanoext.glb beside it): each cut out into its own model, at the
// building's scale in the game, centred on its own tiles, feet at the origin.
// Usage: npx @gltf-transform/cli webp nanoext.glb small.glb && node tools/meshy/modules.mjs small.glb public/models
//        then, for each: npx @gltf-transform/cli prune, then meshopt (the parts cut away leave their meshes behind).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const S = 0.4476; // the Psycho-assembleur's scale in the game (fable.mjs: 3.3 wide on its 3 tiles)
const [T, G0, G1] = [2.24, -2.865, 3.837]; // nanoext.py: a tile, the edges of the building's 3 tiles
// node, model, the centre of its tiles in Blender (x, y): as data.ts places them (MODULES)
const PARTS = [
  ['ext_assembleur', 'modassembleur', G0, -G1 - T], // 2 x 2 tiles, the bay on the half next to the building's corner
  ['ext_balise', 'modbalise', G1 + T / 2, -G0 - T / 2],
  ['ext_totem', 'modtotem', G1 - T / 2, -G0 + T / 2],
];
const [src, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, type, x, y] of PARTS) {
  const doc = await io.read(src);
  const [scene] = doc.getRoot().listScenes();
  const root = doc.createNode(type).setScale([S, S, S]).setTranslation([-S * x, 0, S * y]); // Blender's y is -z here
  for (const n of scene.listChildren()) {
    scene.removeChild(n);
    if (n.getName() === name) root.addChild(n.setName('base')); // not `ext_*`: the game would hide it as an extension not built
    else n.dispose();
  }
  if (!root.listChildren().length) throw new Error(`no ${name} in ${src}`);
  scene.addChild(root);
  await io.write(`${out}/${type}-meshy.glb`, doc);
  console.log(type);
}
