// Isdaris buildings modelled in Blender by Fable (recherches-visuelles/isdaris-batiments/3d/blender-fable) into the game's
// static-model slot, `public/models/<type>-meshy.glb`: façade turned to +Z, sized to the footprint, feet at the origin, and
// the blue bands' material renamed `team` (the team colour, as in the Blender models). Their parts keep their names:
// `float_*` levitate, `fx_*` glow (render/models.ts, render/life.ts). Then: bash tools/meshy/compress.sh (SIZE=1024).
// Usage: node tools/meshy/fable.mjs <blender-fable dir> <out dir> [type ...]   (all of them when none given)
// The Orbe is left uncompressed: meshopt's quantisation moves its nodes' pivots, and its rings turn about theirs.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

// footprint: the widest side, in tiles; sunk: how deep its foundation goes under the ground, in tiles; yaw: degrees about +Y to bring the façade to +Z.
const MODELS = {
  // The Portail and its three modules come from sources-3d/isdaris-portail-459/portail_hex.py since backlog 459: already in tiles, only compressed.
  // The Psycho-assembleur and its three since backlog 698: sources-3d/isdaris-psycho-hex-698/psycho_hex.py, then jeu.mjs beside hex.py.
  // The Trône, the Orbe de commandement and their three each since backlog 698: sources-3d/isdaris-orbe-trone-hex-698/hex.py cuts the models below, then jeu.mjs names their materials.
  trone: { footprint: 3.9, yaw: -45 }, // modelled turned 45° for its board's three-quarter view; size 4
  obelisque: { footprint: 3.9, sunk: 0.42 }, // its terrace narrowed (605, the user, 27/12), the needle at the size it had at 4.7; size 4
  orbe: { footprint: 1.6 }, // the Orbe plasma, a unit now (orbemob, drawn with orbe's model); 2.0 high, the old one 1.73
  emetteur: { footprint: 2.6 }, // size 2: its octagon about 2.3 wide, the ramps on its diagonals reaching past; 2.9 high (the old one 4.3)
  deflecteur: { footprint: 2.6 }, // the Émetteur's socle and size; its four veils turn round it (life.ts)
  reservepsy: { footprint: 2.7, yaw: 45 }, // size 2; modelled facing its board's camera, head-on: turned to face the game's
  pylonesanglant: { footprint: 2.6, ownColours: true }, // the Émetteur's socle; its panels stay blood red, not the team's
  recepteur: { footprint: 3.3 }, // size 3; 3.8 high with its dish
  recepteurarme: { footprint: 3.3 },
  orbecommandement: { footprint: 3.2, yaw: 45 }, // size 3; modelled head-on as the Réserve psy
  nanoassembleur: { footprint: 3.3 }, // the Psycho-assembleur, size 3; 4.7 high with its glass tube
  // Units (fable.mjs does not compress them: meshopt would move the pivots their turning parts spin about).
  discobole: { footprint: 1.1 }, // a monowheel 1.1 high, 1.8 in the game (units are drawn 1.65 times larger); the old Discobole stood 1.0
  moissonneur: { footprint: 0.6 }, // the Sonde (board B, 10/12), its arms (`bras_g`, `bras_d`) turned about their shoulders; the old one 0.6 across
  droneprotecteur: { footprint: 0.7 }, // its plates 0.7 across, its top 0.6 above the ground (1.15 and 1.0 in the game)
  portetemporelle: { footprint: 2.6 }, // point 415 piste 3 (the user, 21/12), size 2: its shards' orbit 2.6 across
  transporteur: { footprint: 1.4 }, // point 412, option 4 (the user, 22/12): hull 1.4 long with its engines
  behemoth: { footprint: 1.9 }, // its lens 1.9 across (3.1 in the game, radius 1.1 against the Drone's 0.4), its halo on the ground
  // Grid modules of the Trône (point 321), Sculta + peint.py by DA Isdaris (tools/blender/isdaris/sculta/<file>.sculta,
  // construit.sh), validated by the user 14/12; 2 tiles wide (data.ts GRID_MODULE_SIZE). Then simplify (see extgrid.sh).
  modrelais: { footprint: 2.1, file: 'relais' }, // its socle 2.8 across; fx_rayon, the beam to the sky, lit only as the Canon orbital fires
  modconcentrateur: { footprint: 2.1, file: 'concentrateur' }, // fx_cuve_*: the hanging tank, its fluid pulsing (provisional)
};
const TEAM = new Set(['bleu', 'obelisque_bleu', 'orbe_bleu', 'emetteur_bleu', 'reserve_bleu', 'recepteur_bleu', 'orbecmd_bleu', 'discobole_bleu', 'drone_bleu', 'assembleur_bleu', 'behemoth_bleu', 'transporteur_bleu', 'porte_bleu']);

const [src, out, ...only] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [type, { footprint, sunk = 0, yaw = 0, ownColours = false, file = type }] of Object.entries(MODELS)) {
  if (only.length && !only.includes(type)) continue;
  const doc = await io.read(`${src}/${file}.glb`);
  const scene = doc.getRoot().listScenes()[0];
  // Blender's copies (`marbre.001`, the Sculta pieces): their plain names, which the game reads (models.ts fableLights).
  for (const m of doc.getRoot().listMaterials()) m.setName(m.getName().replace(/\.\d{3}$/, ''));
  if (!ownColours) for (const m of doc.getRoot().listMaterials()) if (TEAM.has(m.getName())) m.setName('team');
  const root = doc.createNode(type);
  for (const n of scene.listChildren()) {
    scene.removeChild(n);
    root.addChild(n);
  }
  scene.addChild(root);
  const a = (yaw * Math.PI) / 360;
  root.setRotation([0, Math.sin(a), 0, Math.cos(a)]);
  // Sized and centred without its extensions (`ext_*`): one reaching past the socle (the Portail's Cuve génétique) must
  // not shrink or shift the building.
  const exts = root.listChildren().filter((n) => n.getName().startsWith('ext_'));
  for (const n of exts) root.removeChild(n);
  let b = getBounds(scene);
  const s = footprint / Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
  root.setScale([s, s, s]);
  b = getBounds(scene);
  root.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1] - sunk, -(b.min[2] + b.max[2]) / 2]);
  for (const n of exts) root.addChild(n);
  b = getBounds(scene);
  console.log(type, 'scale', s.toFixed(3), 'size', b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x '));
  await io.write(`${out}/${type}-meshy.glb`, doc);
}
