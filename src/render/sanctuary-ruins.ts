import { type DataTexture, type Group, Mesh, type MeshBasicMaterial, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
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

/** Stands the ruins of `list` ([which, x, ground, z, size]) under `root` once their files are in; a missing one is left out. */
export function placeRuins(root: Object3D, list: [Ruin, number, number, number, number][], fog: DataTexture, map: GameMap): Promise<void[]> {
  const loaded = new Map<Ruin, Promise<Group>>(); // (kept for this map alone: its fog is in their materials)
  return Promise.all(list.map(async ([kind, x, y, z, size]) => {
    let file = loaded.get(kind);
    if (!file) loaded.set(kind, file = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/${RUINS[kind]}.glb`).then((g) => g.scene));
    const model = await file.catch(() => null);
    if (!model) return;
    const one = model.clone();
    one.traverse((o) => {
      o.userData.noPick = o.userData.noAo = true; // (its shade is painted, and it has no normals to work one out from)
      if (!(o instanceof Mesh)) return;
      const mat = o.material as MeshBasicMaterial;
      o.castShadow = !mat.transparent;
      if (mat.transparent) o.renderOrder = 1; // the earth it brings, over the sanctuary's own moss and leaves
      fogMaterial(mat, fog, map);
    });
    one.scale.setScalar(size);
    one.position.set(x, y, z);
    root.add(one);
  }));
}
