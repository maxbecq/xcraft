import { type BufferGeometry, type DataTexture, type Group, type Material, Matrix4, Mesh, type MeshBasicMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { YAW } from '../camera';
import type { GameMap } from '../map';
import { fogMaterial } from '../terrain';
import { GLTFLoader } from './gltf';

/**
 * The Sanctuaire's ruins made from the user's boards (backlog 690; tools/blender/sanctuaire): the roofless basilica and the
 * two ruined temples. Centred on the ground, their front to the south (+z), one unit a tile. Each wears its board as seen
 * by the game's camera, light included: none of them may be turned.
 */
export const RUINS = {
  basilique: 'sanctuaire-basilique',
  racines: 'sanctuaire-temple-racines',
  porte: 'sanctuaire-temple-porte',
} as const;
export type Ruin = keyof typeof RUINS;
/** How tall each stands, in tiles. */
export const RUIN_TALL: Record<Ruin, number> = { basilique: 2.95, racines: 4.45, porte: 4.45 };

/** Stands the ruins of `list` ([which, x, ground, z, size]) under `root` once their files are in (no `fog`: all in sight); a missing one is left out. */
export function placeRuins(root: Object3D, list: [Ruin, number, number, number, number][], fog: DataTexture | null, map: GameMap): Promise<void[]> {
  const loaded = new Map<Ruin, Promise<Group>>(); // (kept for this map alone: its fog is in their materials)
  return Promise.all(list.map(async ([kind, x, y, z, size]) => {
    let file = loaded.get(kind);
    if (!file) loaded.set(kind, file = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/${RUINS[kind]}.glb`).then((g) => g.scene));
    const model = await file.catch(() => null);
    if (!model) return;
    const one = model.clone();
    one.traverse((o) => {
      o.userData.noPick = o.userData.noAo = true; // (its shade is painted, the one it casts too: no shadow of the game's over it; and it has no normals)
      if (!(o instanceof Mesh)) return;
      const mat = o.material as MeshBasicMaterial;
      mat.forceSinglePass = true; // its earth lies flat: its two faces need no draw each
      if (mat.transparent) o.renderOrder = 1; // the earth it brings, over the sanctuary's own moss and leaves
      if (fog) fogMaterial(mat, fog, map);
    });
    one.scale.setScalar(size);
    one.position.set(x, y, z);
    root.add(one);
  }));
}

/** The dead trees and the fallen columns' pieces (backlog 690), by their file, and how tall each stands, in tiles. */
export const DECOR: Record<string, Record<string, number>> = {
  'sanctuaire-arbres-morts': { san_arbre3: 5.19, san_arbre4: 3.34, san_arbre5: 4.88, san_arbre6: 1.95, san_arbre7: 3.85 },
  'sanctuaire-fragments': { san_tambour: 0.56, san_fut: 0.56, san_fut_brise: 0.56, san_tambours: 1.08, san_socle: 0.47, san_chapiteau: 0.87 },
};

/**
 * Stands the `list` of them ([which, x, ground, z, size, turn, -1 turned over]) under `root` once their files are in: one mesh
 * a material for them all. The trees are painted for the game's camera, light included: turned over as it sees them, never turned.
 */
export function placeDecor(root: Object3D, list: [string, number, number, number, number, number, number][], fog: DataTexture | null, map: GameMap): Promise<void[]> {
  return Promise.all(Object.entries(DECOR).map(async ([file, kinds]) => {
    const mine = list.filter(([kind]) => kind in kinds).sort((a, c) => a[1] + a[3] - c[1] - c[3]); // the farthest first
    if (!mine.length) return;
    const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`).then((g) => g.scene, () => null);
    if (!model) return;
    model.updateMatrixWorld(true);
    const parts = new Map<Material, BufferGeometry[]>();
    for (const [kind, x, y, z, size, turn, flip] of mine) {
      const at = new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(YAW + turn)).multiply(new Matrix4().makeScale(size * flip, size, size)).multiply(new Matrix4().makeRotationY(-YAW));
      model.getObjectByName(kind)?.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const mat = o.material as Material;
        parts.set(mat, [...(parts.get(mat) ?? []), (o.geometry as BufferGeometry).clone().applyMatrix4(at.clone().multiply(o.matrixWorld))]);
      });
    }
    for (const [mat, list] of parts) {
      const mesh = new Mesh(mergeGeometries(list), mat);
      const lit = !(mat as MeshBasicMaterial).isMeshBasicMaterial;
      Object.assign(mesh, { castShadow: lit, receiveShadow: lit, renderOrder: mat.transparent ? 1 : 0 });
      mesh.userData.noPick = true;
      mesh.userData.noAo = !lit;
      mat.forceSinglePass = true; // the earth lies flat: its two faces need no draw each
      if (fog) fogMaterial(mat, fog, map);
      root.add(mesh);
    }
  }));
}
