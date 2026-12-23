import { type BufferGeometry, type DataTexture, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ObjectSpaceNormalMap, PlaneGeometry } from 'three';
import { type GameMap, heightAt } from '../map';
import { fogMaterial, liftedWithGround } from '../terrain';
import { GLTFLoader } from './gltf';
import { picture } from './textures';

/** A mark's side in tiles: wider than the 4×4 headquarters, so it shows round one. */
const SIDE = 8;

/**
 * The bases' spots marked on the ground as StarCraft II does (backlog 485), one mark a planet, chosen by the user on
 * boards (22/12): pictures of public/textures/emplacements (colour and shape, relief, and what shines by itself).
 * `dim`: the picture's brightness under the planet's sun; `lit`: the light of what shines. `relief`: a low relief, its
 * shape the mesh of its name in models/emplacements.glb (its place on the 8×8 square, 0 the ground), its normal map in
 * the world's axes.
 */
export const BASE_MARKS: Record<string, { name: string; dim: number; lit?: number; rough?: number; relief?: boolean }> = {
  // a worn mosaic of small tesserae
  sanctuaire: { name: 'mosaique', dim: 0.8 },
  // a landing circle painted on the wet deck, two neon tubes let in
  villenuit: { name: 'neons', dim: 0.9, lit: 0.7 },
  // a chipped, worn seal of dark rock (no vein of the ground glows there: terrain.ts, coolSpots)
  volcan: { name: 'volcan', dim: 0.8, rough: 0.88, relief: true },
  // a docking cradle: a ring of girders, six clamps, a socket
  asteroides: { name: 'amarrage', dim: 0.8, lit: 0.9, rough: 0.55, relief: true },
  // a round of sandstone, six signs carved in low relief, a sun and a moon: half buried, the ground's own sand over what
  // is transparent, its relief lowered by as much
  desert: { name: 'socle', dim: 0.7, rough: 0.88, relief: true },
  // a frozen basin: rimed slate round a pane of cracked ice, a paved floor drowned under it
  glace: { name: 'bassin', dim: 0.62, rough: 0.35, relief: true },
  // a dark round of fitted plates, pale leaves inlaid, a thread of violet light
  violet: { name: 'dalle', dim: 0.62, lit: 0.9, rough: 0.88, relief: true },
  // an old landing pad, flat, its paint white and worn
  lune: { name: 'alunissage', dim: 0.62, lit: 0.7 },
};

/**
 * A relief is seen with its thickness but has, at each pixel, the depth of the ground behind it: feet, buildings' steps
 * and the wells' roots, all laid on the ground, show over it instead of sinking in. It writes no depth: its triangles
 * come far to near in the file, for the camera's one heading.
 */
function underfoot(m: MeshStandardMaterial): void {
  const prev = m.onBeforeCompile;
  m.customProgramCacheKey = () => 'lifted-underfoot';
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rise;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 toEye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); // orthographic: the same everywhere
        vec4 laid = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(transformed, 1.0)).xyz - toEye * rise / toEye.y, 1.0);
        gl_Position.z = laid.z / laid.w * gl_Position.w;`);
  };
}

/** Scenery only: walked and built over, no tile changed. Null on a planet without a mark of its own. */
export function baseMarks(map: GameMap, biome: string, fog: DataTexture): Group | null {
  const mark = BASE_MARKS[biome];
  if (!mark || !map.sites?.length) return null;
  const image = (suffix: string, colour: boolean) => picture(`emplacements/${mark.name}${suffix}`, colour, 1, 'webp');
  const m = new MeshStandardMaterial({
    map: image('', true), normalMap: image('-n', false), roughness: mark.rough ?? 0.9,
    ...(mark.lit ? { emissiveMap: image('-e', true), emissive: 0xffffff, emissiveIntensity: mark.lit } : {}),
    ...(mark.relief ? { normalMapType: ObjectSpaceNormalMap } : {}),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  m.color.setScalar(mark.dim);
  liftedWithGround(m);
  if (mark.relief) underfoot(m);
  fogMaterial(m, fog, map);
  // Laid on the ground as it is drawn at each spot: dunes, soft slopes. Bare squares at first, a relief once loaded.
  const lay = (shape: BufferGeometry, [x, z]: number[]) => {
    const g = shape.clone().translate(x, 0, z);
    const p = g.getAttribute('position');
    g.setAttribute('rise', new Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => p.getY(i)), 1));
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + heightAt(map, p.getX(i), p.getZ(i)) + 0.03);
    g.computeVertexNormals();
    return g;
  };
  const flat = new PlaneGeometry(SIDE, SIDE, SIDE * 2, SIDE * 2).rotateX(-Math.PI / 2);
  const root = new Group();
  const middles = map.sites.map(({ hq }) => [hq[0] + 2, hq[1] + 2]);
  for (const at of middles) {
    const mesh = new Mesh(lay(flat, at), m);
    mesh.receiveShadow = true;
    // Under the minerals' stains (deposits.ts, -1.5).
    mesh.renderOrder = -1.6;
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    root.add(mesh);
  }
  if (mark.relief) new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/emplacements.glb`).then(({ scene }) => {
    const shape = (scene.getObjectByName(mark.name) as Mesh).geometry;
    const p = shape.getAttribute('position');
    shape.setAttribute('uv', new Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [p.getX(i) / SIDE + 0.5, 0.5 - p.getZ(i) / SIDE]).flat(), 2));
    (root.children as Mesh[]).forEach((mesh, i) => {
      mesh.geometry.dispose();
      mesh.geometry = lay(shape, middles[i]);
    });
  }).catch(() => { /* flat, then */ });
  return root;
}
