import { type DataTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { type GameMap, heightAt } from '../map';
import { fogMaterial } from '../terrain';
import { picture } from './textures';

/** A mark's side in tiles: wider than the 4×4 headquarters, so it shows round one. */
const SIDE = 8;

/**
 * The bases' spots marked on the ground as StarCraft II does (backlog 485), one mark a planet, chosen by the user on
 * boards (22/12): pictures of public/textures/emplacements (colour and shape, relief, and what shines by itself).
 * `dim`: the picture's brightness under the planet's sun; `lit`: the light of what shines.
 */
export const BASE_MARKS: Record<string, { name: string; dim: number; lit?: number }> = {
  // a worn mosaic of small tesserae
  sanctuaire: { name: 'mosaique', dim: 0.8 },
  // a landing circle painted on the wet deck, two neon tubes let in
  villenuit: { name: 'neons', dim: 0.9, lit: 0.7 },
};

/** Scenery only: walked and built over, no tile changed. Null on a planet without a mark of its own. */
export function baseMarks(map: GameMap, biome: string, fog: DataTexture): Group | null {
  const mark = BASE_MARKS[biome];
  if (!mark || !map.sites?.length) return null;
  const image = (suffix: string, colour: boolean) => picture(`emplacements/${mark.name}${suffix}`, colour, 1, 'webp');
  const m = new MeshStandardMaterial({
    map: image('', true), normalMap: image('-n', false), roughness: 0.9,
    ...(mark.lit ? { emissiveMap: image('-e', true), emissive: 0xffffff, emissiveIntensity: mark.lit } : {}),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  m.color.setScalar(mark.dim);
  fogMaterial(m, fog, map);
  const root = new Group();
  for (const { hq } of map.sites) {
    const [x, z] = [hq[0] + 2, hq[1] + 2];
    // laid on the ground as it is drawn: dunes, soft slopes
    const g = new PlaneGeometry(SIDE, SIDE, SIDE * 2, SIDE * 2).rotateX(-Math.PI / 2).translate(x, 0, z);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(map, p.getX(i), p.getZ(i)) + 0.03);
    g.computeVertexNormals();
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    // Under the minerals' stains (deposits.ts, -1.5).
    mesh.renderOrder = -1.6;
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    root.add(mesh);
  }
  return root;
}
