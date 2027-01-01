import { type BufferGeometry, type Camera, Color, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Object3D, Quaternion, type Scene, Vector3, type Material, type Texture, RedFormat } from 'three';
import { hdSkin } from './hd';
import { loadTrunks, PALM_KINDS, palmMeshes, sway } from './desert-trees';
import { FERN_KINDS, fernMeshes } from './fern-trees';
import { picture } from './textures';
import { GLTFLoader, loadPicture, SMALL as PHONE } from './gltf';
import { PITCH, YAW } from '../camera';
import { CLIFF_FOOT, type BorderPiece, type GameMap, type Stone, cutCorner, diagonal, heightAt, LEVEL_HEIGHT, tileAt } from '../map';
import { lowLight, outOfStream } from './streams';
import { weather } from './weathering';
import { GARDEN, GARDEN_PAVING, gardenPiece } from './garden';
import { gardenPaving, layeredRock } from './mixedground';
import { lavaBed, lavaLips } from './lavariver';
import { basaltPicture, currentBiome, lavaFlows, riverLand, JUNGLE_FLOOR, dirtyGround, wallPicture, outskirtHeight, noFloor, overVoid, voidOf, withBorder } from '../terrain';
import type { World } from '../sim/world';
import type { Biome } from './biome';

/** Scenery by context, as [doodad, chance per tile]. */
/** Dead city: street furniture lined up along the streets, low enough never to hide a unit. */
const KERB = ['techbox', 'billboard', 'vending', 'terminal', 'trash', 'crates', 'barrier'];
/** City props tall enough to hide a unit from the south-east camera: kept off the south and east edges. */
const TALL = ['streetlamp', 'billboard'];
/** Fixtures on the cliff walls the camera sees: doors, power boxes, exhaust ducts, little shops. */
const WALL = ['walldoor', 'wallpanel', 'wallpipe', 'shopfront'];
const URBAN = [...KERB, ...WALL, 'streetlamp', 'hovercar'];
/** Doodads that are plain stone. */
const STONES = ['rocks_a', 'rocks_b', 'pebbles'];
/** The desert's angular rocks, a model of their own (public/models/rochers-gres.glb; the ice's the same in ice, rochers-glace.glb): a heap, a big leaning block, a low group, small stones, an outcrop of pointed rock, a heap of rounded broken stones (the old mesa's stead). */
const HEAP = 'gres_tas';
const HEAP_SIZE = 1.35;
const BIG = 'gres_bloc';
const GROUP = 'gres_groupe';
const SMALL = 'gres_pierres';
const CROP = 'gres_pointes';
const ROUND = 'gres_ronds';
/** The low group as fallen stones, light: a small one of a planet whose rocks wear the cliffs' picture (rochers-paroi.glb). */
const DEBRIS = 'gres_debris';
const GRES = [HEAP, BIG, GROUP, SMALL, CROP, ROUND, DEBRIS];
/** The desert's fairy chimneys (tools/blender/cheminees.py, public/models/cheminees-gres.glb): a tall one, two middling ones, a squat one. */
const CHIMNEYS = ['cheminee_grande', 'cheminee_moyenne', 'cheminee_trapue'];
/** The strange world's plants (tools/blender/plantes.py, public/models/plantes-etrange.glb; the user, 24/12: « Je veux des formes de plantes plus alien. »): coiling crooks, drooping bells, sponge pipes, ribbed membranes, a creeping vine. The first three also stand tall. */
const PLANTS = ['etr_crosse', 'etr_meduse', 'etr_eponge', 'etr_membrane', 'etr_liane'];
/** Two of them, the pipes and the membranes, taken out (the user, 24/12) and nothing put in their place: drawn all the same, so the others stay where they were. */
const NO_MORE = ['etr_eponge', 'etr_membrane'];
/** And the pitcher plants (the user, 24/12: « Inspiration pour des fleurs étranges (monde étrange, jardin violet) »): under broad leaves, or young. */
const URNS = ['etr_urne', 'etr_urnette'];
/**
 * The planets' own plants (Biome.decorAdd.flora: tools/blender/vegetation.py, public/models/vegetation-<flora>.glb, and their
 * bare trees, troncs_desert.py, arbres-<flora>.glb), from a study of StarCraft II's vegetation: `low` for the dry shrubs, as
 * [doodad, weight], `trees` for the dead trees; `kept`: the share of those places that grow anything; `beside`: how
 * often a smaller one of another kind stands by a low one (SC2: hardly ever a plant alone); `clumps`: instead, on the map, only
 * clumps at the cliffs, a tree with its low plants round it, this many tiles apart and bare ground between.
 */
const FLORA: Record<string, { low: [string, number][]; trees?: string[]; kept: number; beside: number; clumps?: number }> = {
  desert: { low: [['des_epineux', 3], ['des_herbe', 4], ['des_agave', 2]], kept: 1, beside: 0.55 },
  volcan: { low: [['vol_lames', 3], ['vol_cloques', 2]], trees: ['vol_arbre0', 'vol_arbre1', 'vol_arbre2'], kept: 0.6, beside: 0.5, clumps: 5.5 },
  violet: { low: [['vio_urnette', 1], ['vio_urne', 1]], trees: ['vio_urne'], kept: 1, beside: 0 },
};
const FLORA_TREES = Object.values(FLORA).flatMap((f) => f.trees ?? []);
const FLORA_ALL = [...FLORA_TREES, ...Object.values(FLORA).flatMap((f) => f.low.map(([t]) => t)), ...URNS];
/** How far each spreads round its foot at size 1, and the stones (the pebbles hide nothing). */
const PLANT_REACH: Record<string, number> = { etr_crosse: 0.35, etr_meduse: 0.5, etr_eponge: 0.45, etr_membrane: 0.55, etr_liane: 0.75, etr_urne: 0.6, etr_urnette: 0.45 };
const STONE_REACH: Record<string, number> = { [HEAP]: 1.1, [BIG]: 1.3, [GROUP]: 0.8, [SMALL]: 0.4, [CROP]: 1.35, [ROUND]: 0.85, [DEBRIS]: 0.8 };
/** The stones a unit can hide behind, at size 1, in tiles: their height, and half their length and width on the ground. */
export const STONE_SIZE: Record<string, [height: number, long: number, wide: number]> = {
  rocks_a: [0.54, 0.62, 0.51], rocks_b: [0.66, 0.83, 0.86],
  [HEAP]: [0.99, 1.25, 0.78], [BIG]: [1.61, 1.47, 1], [GROUP]: [0.47, 0.89, 0.66], [CROP]: [1.6, 1.18, 1.52], [ROUND]: [1.03, 0.86, 0.83], [DEBRIS]: [0.47, 0.89, 0.66],
  cheminee_grande: [1.34, 0.63, 0.51], cheminee_moyenne: [0.88, 0.65, 0.43], cheminee_trapue: [0.68, 0.59, 0.46],
  yardang: [0.44, 1.42, 0.33], hoodoos: [1.22, 0.62, 0.44], mesa: [0.73, 0.88, 0.8], fossil: [0.79, 1.15, 0.54], pillars: [1.5, 0.57, 0.51],
};
/**
 * A stone taller than this (tiles) is a big one: units may not walk through it (the user, 24/12: « Ça passe pour de la petite
 * rocaille mais pas pour un rocher de cette taille »). It stands only where the map's file lists it (maps.ts `rocks`, worked
 * out by tools/maps/rochers.mjs, off the ways); elsewhere a small one takes its place.
 */
const BIG_STONE = 0.42;
/** The stones units walk through, no taller: the knee of the smallest foot soldiers (1.2 tiles tall). */
const KNEE = 0.33;
export const isBig = (type: string, size: number): boolean => (STONE_SIZE[type]?.[0] ?? 0) * size > BIG_STONE;
/** The tiles a big stone covers a sixth of (its low rim left out), its middle's always; on its own level only: what it covers of a cliff or a chasm beside it is no way for anyone. */
export function tilesOf(s: Stone, map: GameMap): number[] {
  const W = map.width;
  const [long, wide] = [STONE_SIZE[s.type][1] * s.size, STONE_SIZE[s.type][2] * s.size];
  const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
  const under = (x: number, z: number) => ((x * c - z * n) / long) ** 2 + ((x * n + z * c) / wide) ** 2 < 0.72;
  const r = Math.max(long, wide);
  const mid = Math.floor(s.z) * W + Math.floor(s.x);
  const out: number[] = [];
  for (let y = Math.max(0, Math.floor(s.z - r)); y <= Math.min(map.height - 1, s.z + r); y++)
    for (let x = Math.max(0, Math.floor(s.x - r)); x <= Math.min(W - 1, s.x + r); x++) {
      const i = y * W + x;
      if (i !== mid && (map.level[i] !== map.level[mid] || map.chasm?.[i])) continue;
      let hit = 0;
      for (let k = 0; k < 36; k++) if (under(x + ((k % 6) + 0.5) / 6 - s.x, y + (Math.floor(k / 6) + 0.5) / 6 - s.z)) hit++;
      if (hit >= 6 || i === mid) out.push(i);
    }
  return out;
}
/** Tiles between two clumps of the strange world's plants, at least. */
const CLUMPS_APART = 2.5;
/** The Mars desert's pieces (Biome.decorAdd): one shared rock atlas, « mars » in the HD pack. */
const MARS = ['yardang', 'hoodoos', 'mesa', 'fossil', 'pillars'];
/**
 * The scenery placed as on StarCraft II's maps (study 391, xcraft-revues/cartes/decor-sc2; backlog point 400): along the
 * cliffs' edges and the map's border, in continuous runs of mixed pieces, not strewn one by one over the open ground;
 * bases, the ways from a town hall to its minerals, the resources and the ramps' mouths kept clear; the same scenery
 * on every player's part of the map. Each table is [doodad, weight] for the pieces of a run.
 */
/** At a cliff's foot: stones fallen against the wall, a shrub or a dead tree among them. */
const FOOT: [string, number][] = [['rocks_a', 3], ['pebbles', 3], ['rocks_b', 1.5], ['dry_bush', 1.5], ['dead_tree', 0.5]];
/** Along a cliff's top edge, as on SC maps. */
const TOP: [string, number][] = [['rocks_a', 2.5], ['pebbles', 3.5], ['rocks_b', 0.8], ['dry_bush', 2], ['dead_tree', 0.3]];
/** Along the map's edge: bigger pieces, more of them plants. */
// No car hulks, scrap, barrels nor tyres: the planets are not a junkyard (the user, 2026-11-29).
const BORDER: [string, number][] = [['rocks_b', 3], ['rocks_a', 2], ['dead_tree', 1.5], ['dry_bush', 1.5], ['pebbles', 2]];
/** On the land in the chasms, where no one walks. */
const DEEP: [string, number][] = [['rocks_b', 1.5], ['rocks_a', 2], ['dead_tree', 3], ['dry_bush', 3], ['pebbles', 2.5]];
/** The rain forest down in the violet gardens' chasms (Biome.chasm.jungle; tools/blender/jungle.py, public/models/jungle.glb): how far each spreads at size 1. */
const JUNGLE: Record<string, number> = { jun_geant: 2.1, jun_parasol: 1.6, jun_arbre: 1.2, jun_palmier: 0.95, jun_bananier: 0.85, jun_fougere: 0.75, jun_monstera: 0.6 };
/** The ruins grown over in it: two temples on a map at most (tools/blender/ruines.py), and apart from them two statues, a stone head on one side and a standing figure on the other (statue.py; the user, 25/12). */
const STATUES = ['jun_colosse', 'jun_statue']; // (the first where its steps are seen)
const RUINS = ['jun_ruine', ...STATUES];
const inForest = (type: string) => type in JUNGLE || RUINS.includes(type);
/** The few small patches on open ground (SC2's older maps' rock gardens): never a piece alone. */
const OPEN: [string, number][] = [['pebbles', 3], ['dry_bush', 3], ['rocks_a', 2], ['bones', 0.3], ['dead_tree', 0.5]];
/** A planet's own pieces (Biome.decorAdd, chances per tile) weighed in with the tables above. */
const ADD_WEIGHT = 40;
/** Kept clear (tiles, as SC2's cells: a town hall is 5 × 5 on both): round a start, round a ramp's middle. */
const START_CLEAR = 12;
const RAMP_CLEAR = 6;

/** A smooth noise in 0..1 over the tiles (value noise on rand's lattice), `k` its seed: where the runs lie. */
function smooth(x: number, y: number, k: number): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const [u, v] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
  const a = rand(ix, iy, k) + (rand(ix + 1, iy, k) - rand(ix, iy, k)) * u;
  const b = rand(ix, iy + 1, k) + (rand(ix + 1, iy + 1, k) - rand(ix, iy + 1, k)) * u;
  return a + (b - a) * v;
}

/** One draw from a weighted table, `r` in 0..1. */
function pick(table: [string, number][], r: number): string {
  let t = r * table.reduce((n, [, w]) => n + w, 0);
  for (const [type, w] of table) if ((t -= w) < 0) return type;
  return table[table.length - 1][0];
}

/** A piece to place, in player 0's part of the map: copied for the others by placeTurned(). */
interface Spot {
  type: string;
  x: number;
  z: number;
  yaw: number;
  /** The tile its draws were made from (the same for each of its copies). */
  seed: [number, number];
  /** Placed where the bases' and ramps' margins are kept clear all the same (a ramp's corner rocks). */
  free?: boolean;
  /** Its size, when not drawn by its kind (scale()). */
  size?: number;
}

function rand(x: number, y: number, k: number): number {
  let h = Math.imul(x, 2246822519) ^ Math.imul(y, 3266489917) ^ Math.imul(k, 668265263);
  h = Math.imul(h ^ (h >>> 15), 2654435761);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * A copy of a stone doodad's mesh shaded in broad patches (smooth waves across it, about a stone wide): the stones of a
 * cluster, welded into one mesh, each come out lighter or darker, warmer or cooler.
 */
/** The boulders' stone, laid on by their shape (the violet gardens', the cliffs' own: Biome.wall.stones), loaded once each. */
const rockStones = new Map<string, Texture>();
const rockStone = (name: string): Texture => rockStones.get(name) ?? rockStones.set(name, picture(name, true)).get(name)!;

/** The cliffs' picture for the angular rocks of a planet that has none of its own, and how light it is laid on them. */
const cliffStone = (): [Texture, number] => {
  const b = currentBiome();
  return b.wall ? [wallPicture(b.wall.picture), b.wall.picture === 'volcan' ? 0.22 : 0.5] : b.mixed ? [layeredRock(), 1.1] : [basaltPicture(), 0.6];
};
/** The forest down in the chasms: dim and cool, darker and darker towards its floor, each plant a little bluer or pinker than the next. `lit`: the ruin, less dim, the light in its carvings not at all. */
function inTheShade(m: MeshStandardMaterial, lit = false): void {
  m.customProgramCacheKey = () => (lit ? 'jungle-ruine' : 'jungle');
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vShade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = vec2((instanceMatrix * vec4(position, 1.0)).y, fract(sin(dot(floor(instanceMatrix[3].xz * 8.0), vec2(12.9898, 78.233))) * 43758.5453));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vShade;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float up = smoothstep(${(-JUNGLE_FLOOR).toFixed(2)}, ${(-JUNGLE_FLOOR + 2.2).toFixed(2)}, vShade.x);
        ${lit ? 'float carved = smoothstep(0.16, 0.42, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r);\n        vec3 glowing = diffuseColor.rgb * carved;\n        up = 0.6 + 0.4 * up;' : ''}
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.74) * mix(vec3(0.11, 0.1, 0.15), vec3(0.6, 0.57, 0.6), up) * ${lit ? 'vec3(1.25, 1.27, 1.42)' : 'mix(vec3(0.62, 0.8, 0.95), vec3(1.25, 1.0, 1.15), vShade.y)'};`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${lit ? '\n        totalEmissiveRadiance += glowing * 0.85;' : ''}`);
  };
}
let wear: [worn: Texture, relief: Texture | null] | undefined;
/** The angular rocks' worn edges and hollows (one grey, a byte a pixel) and, but on phones, their relief (tools/blender/rochers_paroi.py), loaded once. */
function rockWear(): NonNullable<typeof wear> {
  if (!wear) {
    const of = (name: string) => loadPicture(`${import.meta.env.BASE_URL}textures/${name}.webp`, false);
    wear = [of('rochers-usure'), PHONE ? null : of('rochers-usure-n')];
    wear[0].format = RedFormat;
  }
  return wear;
}
/** The desert's angular rocks in the cliffs' own rock: its picture laid on from three sides, as large as on the walls, under their own worn edges and hollows. */
function ofTheCliff(m: MeshStandardMaterial): void {
  const [cliff, light] = cliffStone();
  [m.map, m.normalMap] = rockWear();
  m.normalScale.set(1, -1); // as the loader does for a mesh with no tangents
  m.onBeforeCompile = (sh) => {
    sh.uniforms.cliffMap = { value: cliff };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying float vRockH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockN = mat3(instanceMatrix) * objectNormal;\nvRockP = (instanceMatrix * vec4(position, 1.0)).xyz / 3.0;\nvRockH = position.y * length(instanceMatrix[1].xyz);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D cliffMap;\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying float vRockH;')
      .replace('#include <map_fragment>', `vec3 rockW = pow(abs(normalize(vRockN)), vec3(4.0));
        rockW /= rockW.x + rockW.y + rockW.z;
        float worn = mix(1.0, 1.7 * texture2D(map, vMapUv).r, 0.65);
        diffuseColor.rgb = ${light.toFixed(2)} * worn * mix(0.8, 1.1, smoothstep(0.0, 1.0, vRockH)) * (texture2D(cliffMap, vRockP.zy).rgb * rockW.x + texture2D(cliffMap, vRockP.xz).rgb * rockW.y + texture2D(cliffMap, vRockP.xy).rgb * rockW.z);`);
  };
  m.customProgramCacheKey = () => `cliff-rock${light}`;
}

function shadeStones(geo: BufferGeometry): BufferGeometry {
  const g = geo.clone();
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new Vector3());
  const k = (Math.PI * 2 * 1.4) / Math.max(size.x, size.y, size.z, 1e-3);
  const pos = g.getAttribute('position');
  const old = g.getAttribute('color');
  const c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k];
    const shade = 0.97 + ((Math.sin(x + 1.3) + Math.sin(z * 1.1 + y * 0.7 + 4.1) + Math.sin((x - z) * 0.8 + 2.2)) / 3) * 0.3;
    const warm = ((Math.sin(z * 0.9 - x * 0.6 + 0.7) + Math.sin(y * 1.2 + x + 5.3)) / 2) * 0.12;
    c[i * 3] = (old ? old.getX(i) : 1) * shade * (1 + warm);
    c[i * 3 + 1] = (old ? old.getY(i) : 1) * shade;
    c[i * 3 + 2] = (old ? old.getZ(i) : 1) * shade * (1 - warm);
  }
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}

/**
 * The map's blocks (tiles a side) the scenery is sorted by: each frame only the blocks round the view are drawn (cull).
 * Each piece stays one InstancedMesh, so as many draw calls as before; a phone drew the whole map's rocks and plants,
 * twice with their shadows, a million triangles a frame (WebKit, 21/12).
 */
const BLOCK = 8;
/** Around the view's ground (tiles): a tall tree standing beyond the top edge, a shadow cast from past a side. */
const MARGIN = 8;
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const CULL_P = new Vector3();
const CULL_D = new Vector3();

/** One piece's instances, sorted by block: all of them (`mats`, `cols`), each block's first (`start`), each placed one's slot (`at`). */
interface Sorted {
  ims: InstancedMesh[];
  mats: Float32Array[];
  cols: (Float32Array | null)[];
  start: Int32Array;
  at: Int32Array;
}

interface Placed {
  type: string;
  tx: number;
  ty: number;
  matrix: Matrix4;
}

/** Rocks, dead plants, bones and the city's street furniture. Pure decoration: the simulation never sees them. */
/** How far a bottomless chasm's rim can be pulled back into its lip tile (terrain.ts rimShift and edgeJag, with margin). */
export const LIP = 0.55;

/** Stones and rock pieces: kept clear of a chasm's rim (see LIP). */
export const isStone = (type: string): boolean => STONES.includes(type) || MARS.includes(type) || GRES.includes(type) || CHIMNEYS.includes(type);

/** Whether a chasm tile lies within `r` of (x, z). */
export function voidWithin(map: GameMap, x: number, z: number, r: number): boolean {
  for (let ty = Math.floor(z - r); ty <= Math.floor(z + r); ty++)
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || !map.chasm?.[ty * map.width + tx]) continue;
      if (Math.hypot(Math.max(tx - x, 0, x - tx - 1), Math.max(ty - z, 0, z - ty - 1)) < r) return true;
    }
  return false;
}

/** The middle of each ramp (its tiles' box), in tiles. */
function rampMiddles(map: GameMap): [number, number][] {
  const W = map.width;
  const seen = new Uint8Array(W * map.height);
  const out: [number, number][] = [];
  for (let i = 0; i < W * map.height; i++) {
    if (!map.ramp[i] || seen[i]) continue;
    let [ax, ay, bx, by] = [W, map.height, 0, 0];
    const todo = [i];
    seen[i] = 1;
    while (todo.length) {
      const j = todo.pop()!;
      const [x, y] = [j % W, Math.floor(j / W)];
      [ax, ay, bx, by] = [Math.min(ax, x), Math.min(ay, y), Math.max(bx, x), Math.max(by, y)];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = (y + dy) * W + x + dx;
        if (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= map.height || seen[k] || !map.ramp[k]) continue;
        seen[k] = 1;
        todo.push(k);
      }
    }
    out.push([(ax + bx + 1) / 2, (ay + by + 1) / 2]);
  }
  return out;
}

const UP = new Vector3(0, 1, 0);

/** Whether a planet draws no piece of this kind, placed or not. The Moon (grey stones): nothing but stones, no plants nor bones. */
export function leftOut(type: string, { skip, greyStones, city }: { skip: string[]; greyStones: boolean; city: boolean }): boolean {
  if (/^(crystal_palm|fern_tree)/.test(type)) return city || greyStones || skip.includes('dead_tree');
  return skip.includes(type) || (greyStones && !isStone(type) && !GARDEN.includes(type) && !FLORA_ALL.includes(type) && !inForest(type)) || (city && !URBAN.includes(type));
}

/** The scenery of `map`'s border on planet `b`: as the map lists it (map.ts Border `decor`), else (the editor alone: maps.ts buildMap always gives a list) scattered by the map's own rules: no entity stands there, nothing to keep clear. */
export function borderScenery(map: GameMap, b: Biome, listed = map.border!.decor): Decor {
  return new Decor(withBorder(map), { entities: new Map() } as unknown as World, b.decorTint, !!b.greyStones, undefined, false, b.decorSkip, b.decorAdd, map.border!.width, b.sanctuary && listed ? [] : listed); // (the sanctuary's pieces: render/sanctuary.ts)
}

export class Decor {
  private readonly placed: Placed[] = [];
  private readonly meshes = new Map<string, InstancedMesh[]>();
  private readonly sorted: Sorted[] = [];
  /** The blocks last drawn, as a key; emptied to have them copied again. */
  private drawn = '';
  readonly root = new Object3D();
  readonly city: boolean;

  /** The planet's own angular rocks (Biome.decorAdd.rocks). */
  private readonly rocks?: string;
  /** The planet's own plants (FLORA). */
  private readonly flora?: string;
  private readonly border: [string, number][];
  /** Share of the alien trees that grow as crystal palms instead (Biome.decorAdd.palms). */
  private readonly palms: number;
  /** The other alien trees as fern trees (Biome.decorAdd.ferns). */
  private readonly ferns: boolean;
  /** The quarter turns that copy player 0's part of the map for the others ([0]: none). */
  private turns: number[] = [0];

  /** `band`: `map` is a map with its border round it (terrain.ts withBorder), that wide: the border's scenery alone, set back in the map's own tiles.
   *  `stood`: that scenery as the map's file lists it (map.ts Border `decor`), nothing scattered but the forest down in the chasms.
   *  `skip`: scenery this planet leaves out (Biome.decorSkip); `add`: its own (Biome.decorAdd). `clearOfVoid`: floating rocks over space (Astéroïdes): nothing within 2 tiles of the void, nor on an arch. */
  constructor(private readonly map: GameMap, world: World, private readonly tint = new Color(1, 1, 1), readonly greyStones = false, streets?: [number, number][][], clearOfVoid = false, readonly skip: string[] = [], add: { open?: [string, number][]; border?: [string, number][]; palms?: number; ferns?: boolean; rocks?: string; plants?: boolean; fallen?: number; flora?: string } = {}, private readonly band = 0, stood?: BorderPiece[]) {
    this.rocks = add.rocks;
    this.flora = add.flora;
    this.palms = add.palms ?? 0;
    this.ferns = !!add.ferns;
    const own = (t?: [string, number][]) => (t ?? []).map(([type, p]): [string, number] => [type, p * ADD_WEIGHT]);
    this.border = [...BORDER, ...own(add.border)];
    const open = [...OPEN, ...own(add.open)];
    this.city = !!streets;
    const keepClear = new Set<number>();
    const clear = (cx: number, cy: number, r: number) => {
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) keepClear.add(y * map.width + x);
    };
    const round = (cx: number, cy: number, r: number) => {
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) keepClear.add(y * map.width + x);
    };
    const resources = [...world.entities.values()].filter((e) => e.def.kind === 'resource');
    for (const e of resources) clear(e.tx + 1, e.ty + 1, 3);
    for (const e of world.entities.values()) if (e.def.kind === 'building' && e.def.dropoff) clear(e.tx + 2, e.ty + 2, 6);
    for (const { hq: [tx, ty], start } of map.sites ?? []) {
      const [cx, cy] = [tx + 2.5, ty + 2.5];
      clear(tx + 2, ty + 2, 5);
      if (start) round(cx, cy, START_CLEAR); // SC2: nothing within 12 cells of a start
      // The way from the town hall to each of its minerals and wells, a tile and a half each side: the workers' lane.
      for (const e of resources) {
        const [ex, ey] = [e.tx + 1, e.ty + 1];
        const d = Math.hypot(ex - cx, ey - cy);
        if (d > 12) continue;
        for (let t = 0; t <= d; t += 0.5) round(cx + ((ex - cx) * t) / d, cy + ((ey - cy) * t) / d, 1.5);
      }
    }
    if (clearOfVoid) for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.chasm?.[y * map.width + x] || map.arch?.[y * map.width + x]) clear(x, y, 2);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.arch?.[y * map.width + x]) clear(x, y, 3); // a natural bridge's bare rock, roots included: nothing grows on it
    const rampClear = new Set(keepClear); // the ramps' corner rocks stand in the ramps' own margin, nowhere else kept clear
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.ramp[y * map.width + x]) clear(x, y, 2);
    for (const [cx, cy] of rampMiddles(map)) round(cx, cy, RAMP_CLEAR); // SC2: the ramps' mouths open, 2 to 6 cells round

    if (streets) {
      this.lineStreets(streets, keepClear);
      return;
    }
    // Player 0's part: each tile whose turned images all come after it (the map's symmetry, read off its bases).
    const W = map.width;
    const turns = map.width === map.height ? [...new Set((map.sites ?? []).map((t) => t.turn).filter((t) => t >= 0))] : [];
    this.turns = turns.length ? turns : [0];
    if (stood) {
      for (const [type, x, z, yaw, size] of stood) this.standAt(type, x + band, z + band, yaw, size);
      if (currentBiome().chasm.jungle && map.chasm) this.jungle();
      this.root.position.set(-band, 0, -band);
      return;
    }
    const spots: Spot[] = [];
    const lv = (x: number, y: number) => tileAt(map, x, y)?.level;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < W; x++) {
        if (band && x >= band && y >= band && x < W - band && y < map.height - band) continue;
        if (!this.first(x + 0.5, y + 0.5)) continue;
        if (keepClear.has(y * W + x) || cutCorner(map, x, y) >= 0 || map.chasm?.[y * W + x] || map.ramp[y * W + x]) continue;
        const level = lv(x, y)!;
        const at = (dx: number, dy: number, k: number, type: string, off = 0.4) =>
          spots.push({ type, x: x + 0.5 + dx + (rand(x, y, k) - 0.5) * off, z: y + 0.5 + dy + (rand(x, y, k + 1) - 0.5) * off, yaw: rand(x, y, k + 2) * Math.PI * 2, seed: [x, y] });
        // The lip of a bottomless chasm (StarCraft II): grit along it, and on the violet gardens a shrub now and then.
        const voidSide = currentBiome().chasm.void ? [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => x + dx >= 0 && x + dx < W && !!map.chasm?.[(y + dy) * W + x + dx]) : [];
        for (const [dx, dy] of voidSide) {
          for (let k = 0; k < 2; k++) {
            const r = rand(x * 31 + dy * 7 + k * 3, y * 17 + dx * 5 + k * 11, 27); // spread wider: neighbouring tiles' draws ran alike
            if (r > 0.45) continue;
            const along = (rand(x, y, 37 + k * 8 + (dx + 1) * 3 + dy) - 0.5) * 0.9;
            const type = r < 0.05 && currentBiome().mixed ? 'planter' : 'pebbles';
            // Back from the worn, meandering rim, just past the reach place() keeps a stone from the void at.
            const off = (isStone(type) ? LIP + 0.3 * this.scale(type, x, y) : 0.45) + 0.03 + rand(x, y, 53 + k * 8 + (dx + 1) * 3 + dy) * 0.15;
            spots.push({ type, x: x + 0.5 + dx * (0.5 - off) + dy * along, z: y + 0.5 + dy * (0.5 - off) + dx * along, yaw: rand(x, y, 5 + k) * Math.PI * 2, seed: [x, y] });
          }
        }
        const four = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const higher = four.filter(([dx, dy]) => (lv(x + dx, y + dy) ?? -1) > level && !map.ramp[(y + dy) * W + x + dx]);
        // Within a tile and a half of an edge: a cliff, a chasm's lip, the map's border (SC2: 62 % of the pieces there).
        const ring = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([dx, dy]) => dx || dy);
        const cliff = ring.some(([dx, dy]) => { const l = lv(x + dx, y + dy); return l !== undefined && l !== level && !map.ramp[(y + dy) * W + x + dx]; });
        const lip = ring.some(([dx, dy]) => !!map.chasm?.[(y + dy) * W + x + dx]);
        const border = !band && (x < 3 || y < 3 || x >= W - 3 || y >= map.height - 3);
        if (cliff || lip || border) {
          // In runs (SC2: three pieces in four in clusters of thirteen or more, the nearest a cell away): the noise
          // picks where a run lies along the edge, and in a run each tile bears one or two pieces.
          if (smooth(x / 4.5, y / 4.5, 71) < (level < 0 ? 0.3 : 0.44)) continue;
          const table = border && !cliff ? this.border : higher.length ? FOOT : TOP;
          const n = 1 + Math.floor(rand(x, y, 73) * 1.7);
          for (let k = 0; k < n; k++) {
            const type = pick(table, rand(x, y, 75 + k));
            // At a wall's foot the stones lie against it.
            const [dx, dy] = higher.length && isStone(type) ? higher[Math.floor(rand(x, y, 77 + k) * higher.length)] : [0, 0];
            at(dx * 0.3, dy * 0.3, 80 + k * 3, type, 0.8);
          }
          continue;
        }
        // The land in the chasms (terrain.ts landed), where no one walks: broad thickets of rocks and plants.
        if (level < 0) {
          if (smooth(x / 3.5, y / 3.5, 91) > 0.36) for (let k = 0; k < 2; k++) if (rand(x, y, 93 + k * 9) < 0.42) at(0, 0, 95 + k * 9, pick(DEEP, rand(x, y, 97 + k * 9)), 0.9);
          continue;
        }
        // Open ground: only a few small patches, never a piece alone.
        if (smooth(x / 3, y / 3, 91) < 0.82 || rand(x, y, 93) > 0.7) continue;
        at(0, 0, 95, pick(open, rand(x, y, 97)), 0.7);
      }
    }
    // A border has more cliffs to the tile than the map (its edges carried on): thinned to the map's own share of scenery
    // by its edges (L'Anneau: 0.25 pieces a tile for 0.19 in the map's outer 16 tiles).
    if (band) spots.splice(0, spots.length, ...spots.filter((p) => rand(p.seed[0], p.seed[1], 211) < 0.76));
    if (!currentBiome().sanctuary) this.rampCorners(rampClear, spots); // the sanctuary's ramps are stairs between walls
    if (!clearOfVoid && !map.border && !band) this.outskirts(spots); // beyond the edges is space: they would float; a map's border is drawn as it is written, nothing scattered on it
    if (add.fallen) this.fallen(spots, keepClear, add.fallen);
    if (add.rocks) {
      this.heap(spots, keepClear);
      this.angular(spots, keepClear);
    }
    this.stand(spots);
    if (add.plants) this.plants(spots, keepClear);
    if (!this.rocks && !currentBiome().mixed) for (const p of spots) this.facet(p); // (the violet gardens' boulders are their mock-ups')
    for (const p of spots) this.lessen(p);
    if (FLORA[add.flora ?? '']) this.grow(spots, FLORA[add.flora!], keepClear);
    // No strewn small stones in a border: two thirds of its pieces, seen only at the screen's edge (the user 29/12, on its cost: « 2) OK »).
    if (band) spots.splice(0, spots.length, ...spots.filter((p) => p.type !== SMALL && !riverLand(map, Math.floor(p.x), Math.floor(p.z)) && (p.x < band || p.z < band || p.x >= W - band || p.z >= map.height - band))); // (and nothing inside the map: what grows from a spot, plants, clumps, is sown over the whole of it)
    for (const p of spots) this.placeTurned(p, keepClear);
    if (currentBiome().chasm.jungle && map.chasm) this.jungle();
    this.root.position.set(-band, 0, -band);
    if (band) return; // (the ground under a heap, the gardens' paving: the map's own, in its own tiles)
    dirtyGround(this.placed.filter((p) => p.type === HEAP).map((p) => [p.matrix.elements[12], p.matrix.elements[14], 1.4 * HEAP_SIZE]));
    // The violet gardens: the ground paved round each planter and tree (mixedground.ts), laid now, with the pieces
    // placed, so a later load() of an older Decor (the editor) cannot lay its map's islands over this one's.
    if (currentBiome().mixed) {
      const spots = this.placed.filter((p) => GARDEN_PAVING[p.type]).map((p) => ({ x: p.matrix.elements[12], z: p.matrix.elements[14], r: GARDEN_PAVING[p.type] }));
      gardenPaving(spots, map.width, map.height);
    }
  }

  /**
   * Rocks and trees on the land beyond the map's edges, near it (further out it is dark): denser than inside, and more
   * of it plants (SC2: a fifth of the pieces stand outside, half of them plants).
   */
  private outskirts(spots: Spot[]): void {
    const { width: W, height: H } = this.map;
    const R = 4; // further out it is dark
    // The planet's own border pieces (Mars: mesas, ridges) out there too.
    const own = this.border.filter(([t]) => !BORDER.some(([b]) => b === t));
    if (lavaFlows(this.map)) lavaLips(this.map).forEach(([x, z, big], i) => this.first(x, z) && spots.push({ type: big > 1.05 ? 'rocks_b' : big > 0.9 ? 'rocks_a' : 'pebbles', x, z, yaw: rand(i, 7, 43) * Math.PI * 2, seed: [i + 700, 700] }));
    for (let y = -R; y < H + R; y += 2) {
      for (let x = -R; x < W + R; x += 2) {
        if (x >= -1 && y >= -1 && x <= W && y <= H) continue;
        if (voidOf(this.map) && overVoid(this.map, x, y)) continue; // nothing beyond the map over a bottomless chasm
        const r = rand(x + 500, y + 500, 31);
        if (r > (own.length ? 0.4 : 0.32)) continue;
        const px = x + rand(x + 500, y + 500, 33) * 2;
        const pz = y + rand(x + 500, y + 500, 35) * 2;
        if (lavaFlows(this.map) && lavaBed(this.map, px, pz)[0] > 0) continue; // none in a river of lava
        if (!this.first(px, pz)) continue;
        const type = r < 0.08 ? 'rocks_b' : r < 0.12 ? 'rocks_a' : r < 0.26 ? 'dead_tree' : r < 0.32 ? 'dry_bush' : own[Math.floor(rand(x + 500, y + 500, 37) * own.length)][0];
        spots.push({ type, x: px, z: pz, yaw: rand(x + 500, y + 500, 39) * Math.PI * 2, seed: [x + 500, y + 500], size: type === 'dead_tree' && this.flora === 'volcan' ? 1.3 + rand(x + 500, y + 500, 41) * 0.4 : undefined }); // their bare trees taller out there, where they hide no unit
      }
    }
  }

  /**
   * One heap of angular boulders (tools/blender/rochers.py) in the stead of the thickest group of round stones by a cliff,
   * where all of it lies on flat ground (the user, 23/12: rocks as well drawn as StarCraft II's; a trial, one a part).
   */
  private heap(spots: Spot[], keepClear: Set<number>): void {
    const stones = spots.filter((p) => STONES.includes(p.type));
    let best: Spot | undefined;
    let most = 0;
    for (const p of stones) {
      // Those a try may reach: a heap's reach round the farthest try, 0.8 off on each axis.
      const near = stones.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.1 * HEAP_SIZE + 1.2);
      for (let k = 0; k < 100; k++) {
        const [x, z, yaw] = [p.x + ((k % 5) - 2) * 0.4, p.z + ((Math.floor(k / 5) % 5) - 2) * 0.4, (Math.floor(k / 25) * Math.PI) / 4];
        const n = near.reduce((sum, q) => sum + (Math.hypot(q.x - x, q.z - z) < 1.1 * HEAP_SIZE ? (q.type === 'pebbles' ? 0.3 : 1) : 0), 0) - Math.hypot(x - p.x, z - p.z) * 0.1;
        if (n <= most || !this.flatUnder(x, z, yaw, keepClear)) continue;
        most = n;
        best = { type: HEAP, x, z, yaw, seed: p.seed };
      }
    }
    if (!best) return;
    const { x, z } = best;
    spots.splice(0, spots.length, ...spots.filter((q) => Math.hypot(q.x - x, q.z - z) >= (STONES.includes(q.type) ? 1.1 : 1.25) * HEAP_SIZE), best);
  }

  /**
   * Every round stone left becomes an angular one. Units walk through scenery: the big blocks and the outcrops only against a
   * cliff's foot, leaning on it, or beyond the map's edges; low shapes everywhere else.
   */
  private angular(spots: Spot[], keepClear: Set<number>): void {
    const { map: m } = this;
    const big: Spot[] = [];
    for (const p of spots) {
      if (p.type === 'mesa') p.type = ROUND; // same places, same width
      const old = ['hoodoos', 'pillars'].indexOf(p.type); // the capped trunks: tall or middling; the bare ones: middling or squat
      if (old >= 0) p.type = CHIMNEYS[old + (rand(p.seed[0], p.seed[1], 107) < 0.5 ? 0 : 1)];
      if (!STONES.includes(p.type)) continue;
      const outside = p.x < 0 || p.z < 0 || p.x >= m.width || p.z >= m.height || this.low(p); // no unit there
      const wall = outside || p.free ? undefined : this.wallBy(p.seed[0], p.seed[1], keepClear);
      const tall = (p.type === 'rocks_b' ? outside || !!wall : p.type === 'rocks_a' && !!wall && rand(p.seed[0], p.seed[1], 103) < 0.45) && !big.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 2.6);
      if (tall) {
        big.push(p);
        if (wall) p.yaw = Math.atan2(-wall[1], wall[0]) + (rand(p.seed[0], p.seed[1], 101) - 0.5) * 1.2;
      }
      p.type = tall ? (rand(p.seed[0], p.seed[1], 111) < 0.3 ? CROP : BIG) : p.type === 'rocks_b' || (p.type === 'rocks_a' && wall) ? GROUP : SMALL;
    }
    // Nothing standing inside a big block.
    spots.splice(0, spots.length, ...spots.filter((p) => p.type === BIG || p.type === CROP || p.type === HEAP || !big.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.7)));
  }

  /** Stones fallen from the cliffs, a few to a stretch, lying against their feet (in the band no unit walks). */
  private fallen(spots: Spot[], keepClear: Set<number>, chance: number): void {
    const { width: W, height: H } = this.map;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (rand(x, y, 121) > chance || keepClear.has(y * W + x) || !this.first(x + 0.5, y + 0.5) || cutCorner(this.map, x, y) >= 0 || this.map.ramp[y * W + x] || this.map.chasm?.[y * W + x]) continue;
        const wall = this.wallBy(x, y, keepClear);
        if (!wall) continue;
        const along = (rand(x, y, 123) - 0.5) * 0.7;
        const type = rand(x, y, 125) < 0.4 ? 'rocks_a' : 'pebbles';
        spots.push({ type, x: x + 0.5 + wall[0] * 0.12 + wall[1] * along, z: y + 0.5 + wall[1] * 0.12 + wall[0] * along, yaw: rand(x, y, 127) * Math.PI * 2, seed: [x + 0.5, y] });
      }
  }

  /**
   * The strange world's plants for the planets' dead trees, dry shrubs and bones: clumps of two to four with bare ground
   * between them (the user, 24/12, on Zerus' vegetation: « Garde en mémoire cette végétation »), along the cliffs above
   * all (« je voulais surtout qu'elles soient près des falaises », then « encore moins de plantes »).
   */
  private plants(spots: Spot[], keepClear: Set<number>): void {
    const { map: m } = this;
    const low = (r: number) => PLANTS[r < 0.16 ? 0 : r < 0.28 ? 1 : r < 0.48 ? 2 : r < 0.76 ? 3 : 4];
    const isPlant = (p: Spot) => p.type === 'dead_tree' || p.type === 'dry_bush' || p.type === 'bones';
    const odds = (p: Spot) => smooth(p.seed[0] / 6, p.seed[1] / 6, 151) * 0.55 + rand(...p.seed, 153) * 0.45;
    const stones = spots.filter((p) => isStone(p.type)).map((p) => ({ ...p, r: (STONE_REACH[p.type] ?? 0.5) * (p.size ?? this.scale(p.type, ...p.seed)) }));
    // Where a clump may start: a plant's place, or beside a stone at a cliff.
    const starts = spots.filter(isPlant);
    const onMap = (p: Spot) => !!tileAt(m, Math.floor(p.x), Math.floor(p.z));
    // No more than this along the cliffs, however long the map's are: about a third of what the dead plants would have made.
    let room = starts.filter((p) => onMap(p) && !this.low(p)).reduce((n, p) => n + (p.type === 'dead_tree' ? 1.2 : 0.4), 0);
    for (const s of stones) {
      if (!this.byEdge(s.x, s.z)) continue;
      const a = rand(...s.seed, 161) * Math.PI * 2;
      const d = s.r + 0.5;
      starts.push({ type: rand(...s.seed, 163) < 0.4 ? 'dead_tree' : 'dry_bush', x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d, yaw: a * 5, seed: [s.seed[0] + 3, s.seed[1]] });
    }
    spots.splice(0, spots.length, ...spots.filter((p) => !isPlant(p)));
    // The way to the camera (south-east), as each player's copy sees it from here.
    const views = this.turns.map((q) => [[1, 1], [1, -1], [-1, -1], [-1, 1]][q % 4]);
    // On the clump's own level, on flat ground nothing keeps clear, neither in a stone nor hidden behind one.
    const free = (x: number, z: number, r: number, home: Spot) => {
      const [tx, ty] = [Math.floor(x), Math.floor(z)];
      const t = tileAt(m, tx, ty);
      const at = tileAt(m, Math.floor(home.x), Math.floor(home.z));
      if (!t !== !at || (t && (t.ramp || t.level !== at!.level || m.chasm?.[ty * m.width + tx] || keepClear.has(ty * m.width + tx) || cutCorner(m, tx, ty) >= 0))) return false;
      if (voidOf(m) && voidWithin(m, x, z, 0.45)) return false; // place() would drop it
      return stones.every((s) => {
        const [dx, dz] = [s.x - x, s.z - z];
        const d = Math.hypot(dx, dz);
        if (d < s.r * 0.85 + r * 0.6) return false;
        return d > s.r + 1.1 || s.r < 0.6 || views.every(([a, b]) => dx * a + dz * b <= 0 || Math.abs(dx * b - dz * a) / Math.SQRT2 > s.r * 0.7);
      });
    };
    // Where each player's copy of a plant stands, those placeTurned() leaves out aside.
    const copies = (x: number, z: number) => this.turns.map((q) => this.turned(x, z, q)).filter(([a, b]) => {
      const i = Math.floor(b) * m.width + Math.floor(a);
      return !tileAt(m, Math.floor(a), Math.floor(b)) || !(m.chasm?.[i] || m.ramp[i] || keepClear.has(i));
    });
    // Every copy's foot and leaves clear of the wall rising beside it, which leans out over the low ground, its foot off the brink of a drop, and no higher ground before it from the camera.
    const clear = (x: number, z: number, r: number) => copies(x, z).every(([a, b]) => {
      const own = tileAt(m, Math.floor(a), Math.floor(b));
      if (!own) return true;
      const above = (tx: number, ty: number) => { const t = tileAt(m, tx, ty); return t ? t.level + (t.ramp ? 1 : 0) - own.level : 0; };
      const d = CLIFF_FOOT + 0.15 + r * 0.8;
      for (let ty = Math.floor(b - d); ty <= b + d; ty++)
        for (let tx = Math.floor(a - d); tx <= a + d; tx++) {
          const h = above(tx, ty);
          if (h && Math.hypot(Math.max(tx - a, 0, a - tx - 1), Math.max(ty - b, 0, b - ty - 1)) < (h > 0 ? d : 0.4)) return false;
        }
      for (let t = 0.4; t < 5.5; t += 0.1) if (above(Math.floor(a + t * Math.SQRT1_2), Math.floor(b + t * Math.SQRT1_2)) * LEVEL_HEIGHT > (t - 0.4) * Math.tan(PITCH)) return false;
      return true;
    });
    const grown: (Spot & { r: number })[] = [];
    const clumps: [number, number][] = [];
    const edge = new Set(starts.filter((p) => !this.low(p) && this.byEdge(p.x, p.z)));
    let lone = room / 9; // on the open ground, hardly any
    // The cliffs' first, then a clump here and there on the open ground and beyond the map's edge, far from any other.
    for (const p of starts.sort((a, b) => Number(edge.has(b)) - Number(edge.has(a)) || odds(b) - odds(a))) {
      const cliff = edge.has(p);
      const out = !onMap(p);
      const deep = this.low(p);
      if (deep ? false : cliff ? room <= 0 : out ? odds(p) < 0.66 : lone < 2) continue;
      if (clumps.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < CLUMPS_APART * (cliff || deep ? 1 : 2))) continue;
      const [x, y] = p.seed;
      const tree = p.type === 'dead_tree';
      const kind = tree ? PLANTS[Math.floor(rand(x, y, 123) * 3)] : low(rand(x, y, 121));
      const n = 2 + Math.floor(rand(x, y, 125) * 3);
      const clump: (Spot & { r: number })[] = [];
      for (let k = 0; k < n; k++) {
        // The clump's own kind again, its young, among others; most small or middling, a great one here and there.
        const g = rand(x, y, 143);
        const urn = !k && !NO_MORE.includes(kind) && rand(x, y, 171) < 0.6; // in the stead of another: no more plants for them (« encore moins de plantes »)
        const type = urn ? URNS[tree || g < 0.7 ? 0 : 1] : !k || rand(x, y, 145 + k) < 0.4 ? kind : low(rand(x, y, 137 + k));
        const size = urn ? 1.05 + rand(x, y, 149) * 0.35 : k || !tree ? 0.75 + rand(x, y, 149 + k) * 0.4 : g < 0.35 ? 1.6 + g : 1.1 + (g - 0.35) * 0.4;
        const r = PLANT_REACH[type] * size;
        for (let j = 0; j < 12; j++) {
          const a = (rand(x, y, 127 + k) + j * 0.382) * Math.PI * 2;
          const d = k ? 0.8 + j * 0.08 : j * 0.08;
          const [px, pz] = [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
          if (!free(px, pz, r, p) || (cliff && !this.byEdge(px, pz)) || clump.some((q) => Math.hypot(q.x - px, q.z - pz) < (q.r + r) * 0.9)) continue;
          clump.push({ type, x: px, z: pz, yaw: a * 3, seed: [x + 7 * k, y], size, r });
          break;
        }
      }
      if (clump.length < 2) continue; // never one alone
      grown.push(...clump.filter((q) => !NO_MORE.includes(q.type)));
      if (cliff) room -= clump.length;
      else if (!out && !deep) lone -= clump.length;
      for (const q of this.turns) clumps.push(this.turned(p.x, p.z, q));
    }
    // One caught in a wall or hidden behind it steps out to the nearest spot in full sight, the others do not move:
    // by a cliff on its own level, or else on another, or else on open ground.
    for (const p of grown) {
      const { x, z, r } = p;
      const apart = (px: number, pz: number) => grown.every((q) => q === p || this.turns.every((t) => {
        const [qx, qz] = this.turned(q.x, q.z, t);
        return Math.hypot(qx - px, qz - pz) >= Math.max(0.55, (q.r + r) * 0.9);
      }));
      for (let k = 0; !clear(p.x, p.z, r) && k < 6000; k++) {
        const [a, d, pass] = [k * 2.4, 0.15 + (k % 2000) * 0.005, Math.floor(k / 2000)];
        const [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
        if ((pass < 2 && !this.byEdge(px, pz)) || copies(px, pz).length !== copies(x, z).length || !clear(px, pz, r)) continue;
        if (free(px, pz, r, pass === 1 ? { ...p, x: px, z: pz } : { ...p, x, z }) && apart(px, pz)) [p.x, p.z] = [px, pz];
      }
    }
    spots.push(...grown);
  }

  /** The planet's own plants in the stead of the dry shrubs and dead trees, neighbours mostly of a kind; the desert keeps its trees, the gardens most of their shrubs. */
  private grow(spots: Spot[], { low, trees, kept, beside, clumps }: (typeof FLORA)[string], keepClear: Set<number>): void {
    const gardens = !!currentBiome().mixed;
    const out: Spot[] = [];
    const inStone = (x: number, z: number, r: number) => spots.some((q) => isStone(q.type) && Math.hypot(q.x - x, q.z - z) < (q.type === 'rocks_b' ? 1.0 : STONE_REACH[q.type] ?? 0.5) * (q.size ?? this.scale(q.type, ...q.seed)) + r);
    const starts: Spot[] = [];
    for (const p of spots) {
      const [x, y] = p.seed;
      const tree = !!trees && p.type === (gardens ? 'glowtree' : 'dead_tree');
      if (!tree && p.type !== (gardens ? 'planter' : 'dry_bush')) {
        out.push(p);
        continue;
      }
      if (clumps && tileAt(this.map, Math.floor(p.x), Math.floor(p.z))) {
        if (this.byEdge(p.x, p.z)) starts.push(p);
        continue;
      }
      if (!gardens && inStone(p.x, p.z, 0.1)) continue; // its blades came out through the stone
      if (gardens && (![0, 1, 2, 3].some((q) => this.byEdge(p.x + [1, 0, -1, 0][q], p.z + [0, 1, 0, -1][q])) || spots.some((q) => q !== p && GARDEN.includes(q.type) && Math.hypot(q.x - p.x, q.z - p.z) < 1.6))) out.push(p); // the pitchers by the cliffs only (« surtout [...] près des falaises »), among these two
      else if (rand(x, y, 171) < kept) {
        const kind = (k: number) => pick(low, Math.min(0.999, Math.max(0, (smooth(x / 5, y / 5, 173) - 0.5) * 1.5 + 0.5 + (rand(x, y, k) - 0.5) * 0.6)));
        p.type = tree ? trees[Math.floor(rand(x, y, 175) * trees.length)] : kind(177);
        out.push(p);
        if (rand(x, y, 179) >= beside) continue;
        const a = rand(x, y, 181) * Math.PI * 2;
        const d = 0.5 + rand(x, y, 183) * 0.3;
        const [qx, qz] = [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
        const t = tileAt(this.map, Math.floor(p.x), Math.floor(p.z));
        const u = tileAt(this.map, Math.floor(qx), Math.floor(qz));
        // on the same ground, not in a stone
        if (t?.level !== u?.level || u?.ramp || inStone(qx, qz, 0.1)) continue;
        const other = low[Math.floor(rand(x, y, 185) * low.length)][0];
        out.push({ type: other, x: qx, z: qz, yaw: a * 3, seed: [x + 7, y], size: 0.65 + rand(x, y, 187) * 0.25 });
      }
    }
    // The clumps: at a cliff's foot sooner than along its top.
    const m = this.map;
    const level = (x: number, z: number) => tileAt(m, Math.floor(x), Math.floor(z))?.level ?? -1;
    const foot = (p: Spot) => [-1.5, 0, 1.5].some((dx) => [-1.5, 0, 1.5].some((dz) => level(p.x + dx, p.z + dz) > level(p.x, p.z)));
    const taken: [number, number][] = [];
    for (const p of starts.sort((a, b) => Number(foot(b)) - Number(foot(a)))) {
      const [x, y] = p.seed;
      if (taken.some(([a, b]) => Math.hypot(a - p.x, b - p.z) < clumps!)) continue;
      const clump: Spot[] = [];
      const n = 5 + Math.floor(rand(x, y, 171) * 3);
      for (let k = 0; k < n; k++) {
        const type = k ? low[k < 3 ? low.length - 1 : Math.floor(rand(x, y, 185 + k) * low.length)][0] : trees![Math.floor(rand(x, y, 175) * trees!.length)];
        for (let j = 0; j < 14; j++) {
          const a = (rand(x, y, 191 + k) + j * 0.382) * Math.PI * 2;
          const d = k ? 0.55 + j * 0.07 : j * 0.08;
          const [qx, qz] = [(clump[0] ?? p).x + Math.cos(a) * d, (clump[0] ?? p).z + Math.sin(a) * d];
          // Room on every player's part, or placeTurned() would leave some of the clump out there.
          const room = this.turns.every((q) => {
            const [a, b] = this.turned(qx, qz, q).map(Math.floor);
            const t = tileAt(m, a, b);
            return t && !t.ramp && !m.chasm?.[b * m.width + a] && !keepClear.has(b * m.width + a);
          });
          if (!room || level(qx, qz) !== level(p.x, p.z) || inStone(qx, qz, 0.15) || clump.some((q) => Math.hypot(q.x - qx, q.z - qz) < 0.5)) continue;
          clump.push({ type, x: qx, z: qz, yaw: a * 3, seed: [x + 7 * k, y], size: k ? 0.6 + rand(x, y, 201 + k) ** 2 * 0.9 : undefined });
          break;
        }
        if (!clump.length) break;
      }
      if (clump.length < 4) continue;
      out.push(...clump);
      for (const q of this.turns) taken.push(this.turned(p.x, p.z, q));
    }
    spots.splice(0, spots.length, ...out);
  }

  /** The forest in the chasms: a few great trees first, far apart, broad trees and palms under them, then what grows between, closer and closer. */
  private jungle(): void {
    const m = this.map;
    const at = (x: number, z: number) => Math.min(m.height - 1, Math.max(0, Math.floor(z))) * m.width + Math.min(m.width - 1, Math.max(0, Math.floor(x)));
    const deep = (x: number, z: number) => overVoid(m, x, z) && !noFloor(m, at(x, z));
    const grown: [x: number, z: number, r: number][] = [];
    const R = 4; // out there it is dark
    // A map with a border: the forest past the map's edge is the border's to grow, and the border's own grows none inside the map.
    const band = this.band;
    const mine = (x: number, z: number) => (band ? x < band || z < band || x >= m.width - band || z >= m.height - band : !m.border || (x >= 0 && z >= 0 && x < m.width && z < m.height));
    const layers: [types: string[], step: number, close: number, wall: number][] = [
      [['jun_geant', 'jun_geant', 'jun_parasol'], 3.2, 0.95, 1.7],
      [['jun_arbre', 'jun_arbre', 'jun_palmier'], 1.5, 0.8, 1.3],
      [['jun_palmier', 'jun_bananier', 'jun_fougere'], 1, 0.62, 1.1],
      [['jun_fougere', 'jun_monstera', 'jun_fougere'], 0.95, 0.62, 0.5],
    ];
    // First the ruins, where the chasm is wide and its near brink hides the least of them: each with its twin across the map, the second well away from the first.
    const ruins: [x: number, z: number, r: number][] = [];
    const room = (x: number, z: number) => { let r = 0; while (r < 3 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => deep(x + Math.cos(k * 0.785) * (r + 0.25), z + Math.sin(k * 0.785) * (r + 0.25)))) r += 0.25; return r; };
    const sight = (x: number, z: number) => { let r = 0; while (r < 4.5 && deep(x + r * 0.707, z + r * 0.707)) r += 0.25; return r; }; // (4.4: down to its foot)
    const facing = this.turns.filter((t) => t % 2 === 0);
    for (const [kinds, least, reach] of band ? [] : ([[['jun_ruine'], 2.25, 1.7], [STATUES, 1.5, 1.05]] as const)) {
      let best: [x: number, z: number, score: number] | undefined;
      for (let z = 3; z < m.height - 3; z += 0.5) for (let x = 3; x < m.width - 3; x += 0.5) {
        if (!this.first(x, z) || ruins.some(([a, b]) => Math.hypot(a - x, b - z) < 9)) continue;
        const wide = room(x, z), seen = Math.min(...facing.map((q) => sight(...this.turned(x, z, q))));
        const score = seen + wide * 0.3 - Math.hypot(x - m.width / 2, z - m.height / 2) * 0.01;
        if (wide >= least && score > (best?.[2] ?? -Infinity)) best = [x, z, score];
      }
      if (best) for (const [k, q] of facing.entries()) {
        const [x, z] = this.turned(best[0], best[1], q);
        const type = kinds[k % kinds.length];
        ruins.push([x, z, reach], [x + 1.5, z + 1.5, 1.3]); // nothing tall between it and the camera, which it faces on both sides
        // (The forest grows on one part and is turned onto the others: what is kept clear before a statue there is kept clear here too.)
        if (kinds.length > 1) for (const t of facing) ruins.push([...this.turned(x + 1.5, z + 1.5, t), 1.3]);
        this.placed.push({ type, tx: Math.floor(x), ty: Math.floor(z), matrix: new Matrix4().compose(new Vector3(x, -JUNGLE_FLOOR, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), YAW), new Vector3(1, 1, 1)) });
      }
    }
    grown.push(...ruins);
    layers.forEach(([types, step, close, wall], n) => {
      for (let j = 0; j * step < m.height + 2 * R; j++)
        for (let i = 0; i * step < m.width + 2 * R; i++) {
          const [x, z] = [i * step - R + rand(i, j, 211 + n) * step, j * step - R + rand(i, j, 221 + n) * step];
          if (!this.first(x, z) || smooth(x / 4, z / 4, 271) < 0.3 - n * 0.06) continue; // (a dark clearing here and there)
          const type = types[Math.floor(rand(i, j, 231 + n) * types.length)];
          const s = n > 1 ? 0.8 + rand(i, j, 240 + n) * 0.35 : n ? 0.72 + rand(i, j, 241) * 0.3 : 0.82 + rand(i, j, 240) * 0.18;
          const r = JUNGLE[type] * s;
          if (![[0, 0], [wall, 0], [-wall, 0], [0, wall], [0, -wall]].every(([dx, dz]) => (dx || dz ? overVoid(m, x + dx, z + dz) : deep(x, z)))) continue; // (leaning out over a chasm with no floor)
          if (grown.some(([a, b, q]) => Math.hypot(a - x, b - z) < (q + r) * close)) continue;
          for (const q of this.turns) {
            const [a, b] = this.turned(x, z, q);
            if (!deep(a, b)) continue;
            grown.push([a, b, r]);
            if (!mine(a, b)) continue;
            const yaw = rand(i, j, 251 + n) * Math.PI * 2 - (q * Math.PI) / 2;
            this.placed.push({ type, tx: Math.floor(a), ty: Math.floor(b), matrix: new Matrix4().compose(new Vector3(a, -JUNGLE_FLOOR, b), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(s, s * (n ? 0.9 + rand(i, j, 261) * 0.15 : 1), s)) });
          }
        }
      if (!n) for (const t of grown) if (!ruins.includes(t)) t[2] = 0.55; // the others grow up to their trunks
    });
  }

  /** The big stones the map stands itself (map.stones), nothing else left inside them. */
  private stand(spots: Spot[]): void {
    const own = this.map.stones ?? [];
    if (!own.length) return;
    // On every part: one listed there may stand in this one once turned.
    const all = own.flatMap((s) => this.turns.map((q) => { const [x, z] = this.turned(s.x, s.z, q); return { ...s, x, z, yaw: s.yaw - (q * Math.PI) / 2 }; }));
    // (In the stone's own outline, and a little round it for what stands taller than grit.)
    const inside = (p: Spot) => all.some((s) => {
      const [c, n, dx, dz] = [Math.cos(s.yaw), Math.sin(s.yaw), p.x - s.x, p.z - s.z];
      const out = p.type === 'pebbles' || p.type === SMALL ? 0 : 0.45;
      return ((dx * c - dz * n) / (STONE_SIZE[s.type][1] * s.size + out)) ** 2 + ((dx * n + dz * c) / (STONE_SIZE[s.type][2] * s.size + out)) ** 2 < 0.9;
    });
    // A few small ones fallen at their feet, on their own level.
    const level = (x: number, z: number) => { const t = tileAt(this.map, Math.floor(x), Math.floor(z)); return t && !t.ramp ? t.level : undefined; };
    const fallen: Spot[] = own.flatMap((s, n) => [0, 1, 2, 3, 4, 5].flatMap((k) => {
      const [a, out] = [rand(n, k, 141) * Math.PI * 2, 0.15 + rand(n, k, 143) * 0.45];
      const [u, v] = [Math.cos(a) * (STONE_SIZE[s.type][1] * s.size + out), Math.sin(a) * (STONE_SIZE[s.type][2] * s.size + out)];
      const [x, z] = [s.x + u * Math.cos(s.yaw) + v * Math.sin(s.yaw), s.z - u * Math.sin(s.yaw) + v * Math.cos(s.yaw)];
      const p: Spot = { type: k % 3 ? SMALL : GROUP, x, z, yaw: rand(n, k, 145) * Math.PI * 2, seed: [Math.floor(x), Math.floor(z)], size: k % 3 ? 0.6 + rand(n, k, 147) * 0.7 : 0.45 + rand(n, k, 147) * 0.35, free: true };
      return level(x, z) === level(s.x, s.z) && !inside(p) ? [p] : [];
    }));
    spots.splice(0, spots.length, ...spots.filter((p) => !inside(p)), ...fallen, ...own.map((s): Spot => ({ ...s, seed: [Math.floor(s.x), Math.floor(s.z)], free: true })));
  }

  /** On a planet without angular rocks of its own (Biome.decorAdd.rocks): a big round stone made one about as wide in the cliffs' rock, where the map takes it (map.rocks), and the stones along the cliffs low broken ones: round, they looked pebbles beside them. */
  private facet(p: Spot): void {
    const s = p.size ?? this.scale(p.type, ...p.seed);
    if (!STONES.includes(p.type) || this.skip.includes(p.type)) return; // (left out by its name, in load(): under another it stood there)
    const r = rand(...p.seed, 151);
    const [type, size] = p.type === 'rocks_a' ? [GROUP, 0.95 + r * 0.15] : r < 0.55 ? [GROUP, Math.max(0.95, s * 0.95)] : [BIG, s * 0.55];
    if (isBig(p.type, s) && isBig(type, size) && tilesOf({ ...p, type, size }, this.map).every((i) => this.map.rocks?.[i])) [p.type, p.size] = [type, size];
    else if (this.byEdge(p.x, p.z)) [p.type, p.size] = p.type === 'pebbles' ? [SMALL, 0.7 + r * 0.5] : [GROUP, 0.62 + r * 0.25];
  }

  /** A big stone made a small one, unless the map lists all its ground (map.rocks) or no unit can come to it, a tile or more past the map's edges or on the land in the chasms; no small one above the knee. */
  private lessen(p: Spot): void {
    const s = p.size ?? this.scale(p.type, ...p.seed);
    if (!(p.type in STONE_SIZE)) return;
    const { width: W, height: H, rocks } = this.map;
    const [height] = STONE_SIZE[p.type];
    const out = Math.max(-p.x, -p.z, p.x - W, p.z - H);
    if (out > 1 || this.low(p) || height * s <= KNEE) return;
    if (isBig(p.type, s) && out <= 0 && rocks && tilesOf({ ...p, size: s }, this.map).every((i) => rocks[i])) return;
    if (height > 0.67) [p.type, p.size] = [this.rocks ? SMALL : 'pebbles', undefined]; // a tall one in little would look a toy
    else p.size = KNEE / height;
  }

  /** Whether a cliff, up or down, or a chasm lies within two tiles of (x, z). */
  /** On the land in the chasms (terrain.ts landed): seen, never walked. */
  private low(p: Spot): boolean {
    return (tileAt(this.map, Math.floor(p.x), Math.floor(p.z))?.level ?? 0) < 0;
  }

  private byEdge(x: number, z: number): boolean {
    const m = this.map;
    const [tx, ty] = [Math.floor(x), Math.floor(z)];
    const own = tileAt(m, tx, ty);
    if (!own) return false; // out past the map's edge
    for (let j = ty - 2; j <= ty + 2; j++)
      for (let i = tx - 2; i <= tx + 2; i++) {
        const t = tileAt(m, i, j);
        if (!t || Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - z, 0, z - j - 1)) >= 2) continue;
        if (m.chasm?.[j * m.width + i] || (!t.ramp && !own.ramp && t.level !== own.level)) return true;
      }
    return false;
  }

  /** The way from a tile to the cliff rising beside it, when the ground round it has room for a big block. */
  private wallBy(x: number, y: number, keepClear: Set<number>): [number, number] | undefined {
    const m = this.map;
    const level = tileAt(m, x, y)!.level;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = tileAt(m, x + dx, y + dy);
        const i = (y + dy) * m.width + x + dx;
        if (!t || t.ramp || t.level < level || m.chasm?.[i] || (t.level === level && keepClear.has(i))) return undefined;
      }
    return ([[0, -1], [-1, 0], [1, 0], [0, 1]] as [number, number][]).find(([dx, dy]) => tileAt(m, x + dx, y + dy)!.level > level);
  }

  /** Whether the heap's whole outline there lies level, clear of what is kept clear, with a cliff within two tiles. */
  private flatUnder(x: number, z: number, yaw: number, keepClear: Set<number>): boolean {
    const m = this.map;
    if (Math.min(x, z, m.width - x, m.height - z) < 8) return false; // not lost on the map's border
    // Where the map takes a big stone, all of it (its tool marks 2 where not a heap).
    if (m.rocks?.[Math.floor(z) * m.width + Math.floor(x)] !== 1 || !tilesOf({ type: HEAP, x, z, yaw, size: HEAP_SIZE }, m).every((i) => m.rocks![i])) return false;
    if (m.stones?.some((s) => this.turns.some((q) => { const [a, b] = this.turned(s.x, s.z, q); return Math.hypot(a - x, b - z) < 2.6; }))) return false; // nor on one the map stands itself
    const level = tileAt(m, Math.floor(x), Math.floor(z))?.level;
    for (let k = 0; k < 16; k++) {
      const [a, b] = [Math.cos((k * Math.PI) / 8) * 1.25 * HEAP_SIZE, Math.sin((k * Math.PI) / 8) * 0.88 * HEAP_SIZE];
      const [tx, ty] = [Math.floor(x + a * Math.cos(yaw) + b * Math.sin(yaw)), Math.floor(z - a * Math.sin(yaw) + b * Math.cos(yaw))];
      const t = tileAt(m, tx, ty);
      if (!t || t.ramp || t.level !== level || m.chasm?.[ty * m.width + tx] || cutCorner(m, tx, ty) >= 0 || keepClear.has(ty * m.width + tx)) return false;
    }
    return [-2, 2].some((d) => [[d, 0], [0, d]].some(([dx, dy]) => { const t = tileAt(m, Math.floor(x) + dx, Math.floor(z) + dy); return !!t && !t.ramp && t.level !== level; }));
  }

  /** Whether (x, z) lies in player 0's part: it comes before each of its turned images (by x, then z). */
  private first(x: number, z: number): boolean {
    return this.turns.every((q) => {
      const [a, b] = this.turned(x, z, q);
      return a > x + 1e-6 || (Math.abs(a - x) <= 1e-6 && b >= z - 1e-6);
    });
  }

  /** A point turned `q` quarter turns about the map's middle (maps.ts turnPoint). */
  private turned(x: number, z: number, q: number): [number, number] {
    for (let k = 0; k < q % 4; k++) [x, z] = [this.map.width - z, x];
    return [x, z];
  }

  /** A piece of player 0's part placed on each part (SC2's maps: the scenery the same for every player). */
  private placeTurned(p: Spot, keepClear: Set<number>): void {
    for (const q of this.turns) {
      const [x, z] = this.turned(p.x, p.z, q);
      const [tx, ty] = [Math.floor(x), Math.floor(z)];
      const inside = tx >= 0 && ty >= 0 && tx < this.map.width && ty < this.map.height;
      // A part of the map that is not quite the turned copy of the first (a centre base, a planet's own shapes).
      if (inside && (this.map.chasm?.[ty * this.map.width + tx] || this.map.ramp[ty * this.map.width + tx] || (!p.free && keepClear.has(ty * this.map.width + tx)))) continue;
      // Nothing standing in the strange world's streams.
      if (inside && currentBiome().ground === 'etrange' && this.map.level[ty * this.map.width + tx] < 0 && outOfStream(this.map, x, z) < 0.15 + 0.7 * (STONE_REACH[p.type] ?? PLANT_REACH[p.type] ?? 0) * (p.size ?? this.scale(p.type, ...p.seed))) continue;
      this.place(p.type, tx, ty, x, z, p.yaw - (q * Math.PI) / 2, inside ? undefined : outskirtHeight(this.map, x, z), p.seed, p.size);
    }
  }

  /**
   * City: props in order along each street. A lamp every few metres on both kerbs (staggered), furniture between
   * them facing the road, now and then an abandoned car pulled up at the kerb. Nothing on another street's asphalt,
   * across a level change, on a ramp or base, nor stacked where two streets share a stretch.
   */
  private lineStreets(streets: [number, number][][], keepClear: Set<number>): void {
    const map = this.map;
    const STEP = 1.3; // metres between slots
    const KERB_OFF = 1.75; // asphalt is 2.6 wide
    const taken: [number, number][] = [];
    // Cliff walls facing the south-east camera (the higher tile north or west of this one); the rest are out of sight.
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const i = ty * map.width + tx;
        if (keepClear.has(i) || map.chasm?.[i] || map.ramp[i] || cutCorner(map, tx, ty) >= 0) continue;
        const level = tileAt(map, tx, ty)!.level;
        for (const [ox, oz] of [[0, 1], [1, 0]]) {
          const j = (ty - oz) * map.width + tx - ox;
          const up = tileAt(map, tx - ox, ty - oz);
          if (!up || up.level <= level || map.ramp[j] || map.chasm?.[j] || cutCorner(map, tx - ox, ty - oz) >= 0) continue;
          const r = rand(tx, ty, 11 + ox);
          if (r > 0.45) continue;
          const type = WALL[Math.floor(rand(tx, ty, 13 + ox) * WALL.length)];
          const [x, z] = ox ? [tx + 0.02, ty + 0.5] : [tx + 0.5, ty + 0.02];
          taken.push([x + ox * 0.5, z + oz * 0.5]);
          // Height from the tile's middle: right at the wall the deck height blends into the level above.
          this.place(type, tx, ty, x, z, Math.atan2(ox, oz), heightAt(map, tx + 0.5, ty + 0.5));
        }
      }
    }
    const onRoad = (x: number, z: number) => streets.some((w) => w.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 1.45 ** 2));
    const free = (x: number, z: number, level: number) => {
      const tx = Math.floor(x);
      const ty = Math.floor(z);
      const t = tileAt(map, tx, ty);
      return !!t && t.level === level && !keepClear.has(ty * map.width + tx) && !map.chasm?.[ty * map.width + tx] && cutCorner(map, tx, ty) < 0 && !taken.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 1.1 ** 2);
    };
    streets.forEach((way, wi) => {
      let carry = 0;
      let slot = 0;
      for (let i = 0; i < way.length - 1; i++) {
        const [x0, z0] = way[i];
        const [x1, z1] = way[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (!len) continue;
        const [dx, dz] = [(x1 - x0) / len, (z1 - z0) / len];
        for (let d = carry; d < len; d += STEP, slot++) {
          const [cx, cz] = [x0 + dx * d, z0 + dz * d];
          const level = tileAt(map, Math.floor(cx), Math.floor(cz))?.level ?? -1;
          for (const side of [-1, 1]) {
            const [nx, nz] = [-dz * side, dx * side]; // outward, away from the road
            const r = rand(slot, wi * 2 + (side + 1) / 2, 7);
            const lamp = (slot + (side > 0 ? 3 : 0)) % 6 === 0;
            const car = !lamp && r < 0.05;
            const type = lamp ? 'streetlamp' : car ? 'hovercar' : r < 0.3 ? KERB[Math.floor(rand(slot, wi, side + 9) * KERB.length)] : '';
            if (!type) continue;
            const off = car ? 1.1 : KERB_OFF + (lamp ? 0 : 0.35);
            const [x, z] = [cx + nx * off, cz + nz * off];
            if (!free(x, z, level) || (!car && onRoad(x, z))) continue;
            if (TALL.includes(type) && (x >= map.width - 4 || z >= map.height - 4)) continue;
            // Yaw so the lamp arm (+x) leans over the road, fronts (+z) face it, and cars lie along it.
            const yaw = car ? Math.atan2(-dz, dx) : type === 'streetlamp' ? Math.atan2(nz, -nx) : Math.atan2(-nx, -nz);
            taken.push([x, z]);
            this.place(type, Math.floor(x), Math.floor(z), x, z, yaw);
          }
        }
        carry = (carry - len) % STEP;
        if (carry < 0) carry += STEP;
      }
    });
  }

  /**
   * Rocks at the four corners of each ramp, where its sides meet the plateau above and the ground below (StarCraft
   * II's fillers between ramp and cliff): a ramp's ends read, its sides' joints hide.
   */
  private rampCorners(keepClear: Set<number>, spots: Spot[]): void {
    const m = this.map;
    // Not a ramp in biais: its corners are not a straight ramp's (drawn on the pool rooms only, by bains.ts).
    const ramp = (x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height && !!m.ramp[y * m.width + x] && !diagonal(m.ramp[y * m.width + x]!);
    const seen = new Set<number>();
    for (let y = 0; y < m.height; y++)
      for (let x = 0; x < m.width; x++) {
        if (!ramp(x, y) || seen.has(y * m.width + x)) continue;
        // The ramp's tiles and its bounding box.
        let [ax, ay, bx, by] = [x, y, x, y];
        const todo = [[x, y]];
        seen.add(y * m.width + x);
        while (todo.length) {
          const [cx, cy] = todo.pop()!;
          [ax, ay, bx, by] = [Math.min(ax, cx), Math.min(ay, cy), Math.max(bx, cx), Math.max(by, cy)];
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
            if (ramp(cx + dx, cy + dy) && !seen.has((cy + dy) * m.width + cx + dx)) seen.add((cy + dy) * m.width + cx + dx), todo.push([cx + dx, cy + dy]);
        }
        // Which way it climbs: along x when its own corners' heights differ along x.
        if (!this.first((ax + bx + 1) / 2, (ay + by + 1) / 2)) continue; // each other part gets its turned copy
        const dir = tileAt(m, x, y)!.ramp;
        const along = dir === 'E' || dir === 'W';
        // Diagonally outside its corners: against the ends of its side walls, on the plateau above and at the foot below.
        const ends = along ? [ax + 0.1, bx + 0.9] : [ay + 0.1, by + 0.9];
        const sides = along ? [ay - 0.35, by + 1.35] : [ax - 0.35, bx + 1.35];
        let k = 0;
        for (const e of ends)
          for (const sd of sides) {
            for (let n = 0; n < 3; n++, k++) {
              const j = (rand(x, y, 33 + k) - 0.5) * 0.4;
              const i = (rand(x, y, 61 + k) - 0.5) * 0.2 + (sd < (along ? ay : ax) ? -0.1 : 0.1);
              const [px, pz] = along ? [e + j, sd + i] : [sd + i, e + j];
              const tx = Math.floor(px);
              const ty = Math.floor(pz);
              const at = ty * m.width + tx;
              // Not on another ramp (two side by side: not a corner), an arch, nor near the void (place() sees to it with a void planet).
              if (!tileAt(m, tx, ty) || m.chasm?.[at] || m.arch?.[at] || ramp(tx, ty) || keepClear.has(at)) continue;
              spots.push({ type: n === 0 ? 'rocks_b' : 'pebbles', x: px, z: pz, yaw: rand(x, y, 90 + k) * Math.PI * 2, seed: [x + k, y], free: true });
            }
          }
      }
  }

  /** A piece's size where place() draws it at random. */
  private scale(type: string, tx: number, ty: number): number {
    if (type === HEAP) return HEAP_SIZE;
    // SC2: rocks ±35 %, plants ±20 % (study 391).
    const r = rand(tx, ty, 4);
    if (FLORA_TREES.includes(type) && !type.startsWith('vio_')) return 1.05 + r * 0.4;
    if (FLORA_ALL.includes(type)) return 1.0 + r * 0.45;
    if (type === BIG || type === CROP) return 0.62 + r * 0.3;
    if (type === GROUP) return (0.7 + r * 0.5) * (this.rocks === 'gres' ? 1 : this.rocks === 'etrange' ? 1.6 : 1.3); // the ice, the strange world: nearer the great round stones they replace
    return (isStone(type) ? 0.65 + r * 0.7 : 0.8 + r * 0.4) * (currentBiome().mixed && STONES.includes(type) ? 0.6 : 1);
  }

  /** `seed`: the tile its draws are made from, when not its own (the turned copies of a piece, alike). */
  private place(type: string, tx: number, ty: number, px?: number, pz?: number, yaw?: number, py?: number, seed?: [number, number], size?: number): void {
    const scaled = yaw === undefined || !!seed;
    const [sx, sy] = seed ?? [tx, ty];
    // The desert's crystal palms (desert-trees.ts) in the stead of some of its alien trees, which stay.
    if (type === 'dead_tree' && rand(sx, sy, 61) < this.palms) {
      type = `crystal_palm${Math.floor(rand(sx, sy, 62) * PALM_KINDS)}`;
      yaw = seed ? (rand(sx, sy, 5) - 0.5) * 0.5 : yaw ?? (rand(sx, sy, 5) - 0.5) * 0.5; // nearly unturned: their crowns are fans made to face the fixed camera
    } else if (type === 'dead_tree' && this.ferns) {
      type = `fern_tree${Math.floor(rand(sx, sy, 62) * FERN_KINDS)}`;
      yaw = seed ? (rand(sx, sy, 5) - 0.5) * 0.5 : yaw ?? (rand(sx, sy, 5) - 0.5) * 0.5; // their crosiers too are cards turned to the camera
    }
    if (/_urne/.test(type)) yaw = (rand(sx, sy, 5) - 0.5) * 0.9; // their mouths towards the fixed camera
    if (/_arbre/.test(type)) yaw = Math.PI / 4 + (rand(sx, sy, 5) - 0.5) * 0.7; // their spread across the fixed camera's view
    if (type === GROUP && !this.rocks && !isBig(type, size ?? 1)) type = DEBRIS;
    const x = px ?? tx + 0.5 + (rand(tx, ty, 2) - 0.5) * 0.6;
    const z = pz ?? ty + 0.5 + (rand(tx, ty, 3) - 0.5) * 0.6;
    // The violet gardens' stones about half the size of others, as on the mock-ups.
    const s = size ?? (scaled ? this.scale(type, sx, sy) : currentBiome().mixed && STONES.includes(type) ? 0.6 : 1);
    // Over a bottomless chasm the rim is pulled in and meanders (terrain.ts rimShift, edgeJag): nothing within reach of it.
    // (A stone sits on the ground there; a plant's, tree's or bone's foot only needs solid ground under it, leaning over.)
    if (voidOf(this.map) && voidWithin(this.map, x, z, isStone(type) ? LIP + 0.3 * s : 0.45)) return;
    const m = new Matrix4().compose(
      new Vector3(x, (py ?? heightAt(this.map, x, z)) - 0.02, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw ?? rand(tx, ty, 5) * Math.PI * 2),
      new Vector3(s, s, s),
    );
    this.placed.push({ type, tx, ty, matrix: m });
  }

  /** A piece just where, as turned and as large as it is told. */
  private standAt(type: string, x: number, z: number, yaw: number, s: number): void {
    const matrix = new Matrix4().compose(new Vector3(x, heightAt(this.map, x, z) - 0.02, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(s, s, s));
    this.placed.push({ type, tx: Math.floor(x), ty: Math.floor(z), matrix });
  }

  /** A border's scenery as its map's file lists it: what is scattered there, its places cut to a thousandth of a tile (cut, not rounded: a piece stays on its tile, which its tint is drawn from). The forest in the chasms is not of it: it follows the ground. */
  pieces(): BorderPiece[] {
    const cut = (v: number) => Math.floor(v * 1000) / 1000;
    return this.placed.filter((p) => !inForest(p.type)).map(({ type, matrix: { elements: e } }) => {
      const s = Math.hypot(e[0], e[2]);
      return [type, cut(e[12] - this.band), cut(e[14] - this.band), Math.round(Math.atan2(e[8], e[0]) * 1000) / 1000 + 0, Math.round(s * 1000) / 1000];
    });
  }

  async load(scene: Scene, fog: (m: Material) => void): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/doodads.glb`).catch(() => null);
    if (!gltf) return;
    // The 2K rock textures (« Graphismes HD »), before the materials are copied below: the stones' and the alien
    // tree's each their own; the Mars pieces share one atlas, so one texture for all of them.
    for (const t of [...STONES, 'dead_tree']) {
      const n = gltf.scene.getObjectByName(t);
      if (n) await hdSkin(t, n);
    }
    const mars = MARS.map((t) => gltf.scene.getObjectByName(t)).filter((n) => n !== undefined);
    if (mars.length) await hdSkin('mars', { traverse: (f: (o: Object3D) => void) => mars.forEach((n) => n.traverse(f)) } as Object3D);
    gltf.scene.updateMatrixWorld(true);
    const rocks = async (types: string[], file: string) => {
      if (!this.placed.some((p) => types.includes(p.type))) return null;
      const model = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`).catch(() => null);
      model?.scene.updateMatrixWorld(true);
      model?.scene.traverse((o) => {
        if (o instanceof Mesh) (o.material as MeshStandardMaterial).userData.garden = true; // its own colours
      });
      return model;
    };
    const own = await Promise.all([rocks(GRES, `rochers-${this.rocks ?? 'paroi'}`), rocks(CHIMNEYS, 'cheminees-gres'), rocks(PLANTS, 'plantes-etrange'), rocks(FLORA_ALL.filter((t) => !FLORA_TREES.includes(t) || this.flora === 'violet'), `vegetation-${this.flora}`), rocks(FLORA_TREES.filter((t) => !t.startsWith('vio_')), `arbres-${this.flora}`), rocks(Object.keys(JUNGLE), 'jungle'), rocks(['jun_ruine'], 'ruines'), rocks(STATUES, 'statue')]);
    if (this.placed.some((p) => /^(crystal_palm|fern_tree)/.test(p.type))) await loadTrunks();
    const byType = new Map<string, Placed[]>();
    for (const p of this.placed) byType.set(p.type, [...(byType.get(p.type) ?? []), p]);
    for (const [type, list] of byType) {
      if (type.startsWith('crystal_palm') || type.startsWith('fern_tree')) {
        if (leftOut(type, this)) continue;
        const kinds = type.startsWith('fern_tree') ? fernMeshes()[Number(type.slice(9))] : palmMeshes()[Number(type.slice(12))];
        const ims = kinds.map((part) => {
          fog(part.material as Material);
          const im = new InstancedMesh(part.geometry, part.material, list.length);
          list.forEach((p, i) => im.setMatrixAt(i, p.matrix));
          im.castShadow = part.castShadow;
          im.receiveShadow = !part.userData.noSelfShadow;
          im.userData.noAo = true; // as the Yggdrasill's leaves: the ambient occlusion would draw the cards' squares
          this.root.add(im);
          return im;
        });
        this.meshes.set(type, ims);
        this.sortByBlock(list, ims);
        continue;
      }
      const node = gltf.scene.getObjectByName(type) ?? own.map((m) => m?.scene.getObjectByName(type)).find((n) => n) ?? gardenPiece(type);
      if (!node || leftOut(type, this)) continue;
      const parts: Mesh[] = [];
      node.traverse((o) => o instanceof Mesh && parts.push(o));
      const ims = parts.map((part) => {
        // Tinted copy so scenery matches the planet.
        const m = (part.material as MeshStandardMaterial).clone();
        const own = !!m.userData.garden; // the violet gardens' pieces keep their own colours
        if (!own) m.color.multiply(this.tint);
        if (inForest(type)) inTheShade(m, RUINS.includes(type));
        part.material = m;
        // Volcano (Biome.cliff): stones shaded one by one (see below), and in broad patches across each.
        // (and the violet gardens', in grey: lighter and darker stones, broad patches across each, as the mock-ups' are)
        const mixed = !!currentBiome().mixed;
        const varied = (currentBiome().wall?.picture === 'volcan' || mixed) && STONES.includes(type);
        if (varied) {
          part.geometry = shadeStones(part.geometry);
          m.vertexColors = true;
        }
        if (!this.rocks && GRES.includes(type)) ofTheCliff(m);
        else if (this.greyStones && STONES.includes(type)) {
          // Grey rock (the Moon): no hue left in the colour nor the painted vertices, and no rust.
          const grey = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;
          m.color.setScalar(grey(m.color.r, m.color.g, m.color.b) * (mixed ? 0.55 : 1.15)); // the violet gardens: as light as the mock-ups' boulders
          const col = part.geometry.getAttribute('color');
          if (col) {
            part.geometry = part.geometry.clone();
            const c = part.geometry.getAttribute('color');
            for (let i = 0; i < c.count; i++) {
              const v = grey(c.getX(i), c.getY(i), c.getZ(i));
              c.setXYZ(i, v, v, v);
            }
          }
          // The stones' rock texture carries a little warm and cool drift: grey it as it is read.
          if (m.map) {
            const wall = currentBiome().wall;
            const cliff = !mixed && !!wall?.stones;
            // read below, laid on by the stone's shape
            if (mixed) m.map = rockStone('violet-roche');
            if (cliff) {
              m.map = wallPicture(wall!.picture);
              m.normalMap = null; // its own cracks, not the old picture's
            }
            const box = (part.geometry.computeBoundingBox(), part.geometry.boundingBox!);
            const across = (cliff ? 0.6 : 1.3) / Math.max(0.001, box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
            m.onBeforeCompile = (sh) => {
              if (!mixed && !cliff) {
                sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));');
                return;
              }
              // The violet gardens: the mock-ups' boulder stone (codex imagegen), laid on from three sides by the stone's
              // own shape (its uv run face by face), with its mottled tints; each stone lit from the sky, light on top
              // and dark underneath where it meets the ground, as the mock-ups' boulders.
              sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRockP = position * ${across.toFixed(3)};\nvRockN = objectNormal;`);
              sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;')
                .replace(
                  '#include <map_fragment>',
                  `vec3 rockW = pow(abs(normalize(vRockN)), vec3(4.0));
                  rockW /= rockW.x + rockW.y + rockW.z;
                  // The picture alone (the model's own colour is near black under its old map).
                  diffuseColor.rgb = ${cliff ? '0.45' : '1.35'} * (texture2D(map, vRockP.yz).rgb * rockW.x + texture2D(map, vRockP.xz).rgb * rockW.y + texture2D(map, vRockP.xy).rgb * rockW.z);${cliff ? '\n                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.142, 0.15), 0.4); // calmer: worn, dusty' : ''}`,
                )
                .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\ndiffuseColor.rgb *= mix(${cliff ? '0.5, 1.1' : '0.3, 1.25'}, smoothstep(-0.6, 0.9, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz))));`);
            };
            m.customProgramCacheKey = () => (mixed || cliff ? `grey-stone-sky${cliff}${across.toFixed(3)}` : 'grey-stone');
          }
        } else if (!own) weather(m, this.city ? 1.8 : 1); // the dead city: filthier
        if (FLORA_TREES.includes(type) && !type.startsWith('vio_')) sway(m, 0.008);
        else if (FLORA_ALL.includes(type)) sway(m, 0.05, 0.012); // a light wind, as SC2's tall grass
        fog(m);
        const im = new InstancedMesh(part.geometry, part.material, list.length);
        // Parts keep their offset inside the doodad (whose origin is the file origin).
        const local = part.matrixWorld.clone(); // the doodad node sits at its first part: keep that offset too
        list.forEach((p, i) => im.setMatrixAt(i, p.matrix.clone().multiply(local)));
        // Volcano (Biome.cliff): each stone its own shade, lighter or darker, warmer or cooler, in the same range.
        // Elsewhere a lighter touch, so the pieces melt into the ground (SC2: half the rocks and plants retinted).
        if (!varied && (!own || GRES.includes(type) || CHIMNEYS.includes(type) || PLANTS.includes(type) || FLORA_ALL.includes(type))) list.forEach((p, i) => {
          const at = p.matrix.elements;
          const v = (0.88 + rand(i, p.tx + p.ty * 977, 45) * 0.2) * (at[13] < -0.7 ? 0.55 : 1);
          // The strange world's low land: lit by the streams and faults it stands by.
          const k = currentBiome().ground === 'etrange' && at[13] < -0.7 ? lowLight(this.map, at[12], at[14]) : 0;
          im.setColorAt(i, new Color(v, v * (1 + k * 1.2), v * (1 + k * 1.5)));
        });
        if (varied) {
          list.forEach((p, i) => {
            const v = 0.6 + rand(i, p.tx + p.ty * 977, 41) * 0.55;
            const w = mixed ? 0 : (rand(i, p.tx + p.ty * 977, 43) - 0.5) * 0.2;
            im.setColorAt(i, new Color(v * (1 + w), v, v * (1 - w)));
          });
        }
        im.castShadow = !m.userData.noShadow && type !== 'jun_fougere' && type !== 'jun_monstera'; // the violet gardens' glow on the ground casts none
        im.receiveShadow = !m.userData.noShadow;
        this.root.add(im);
        return im;
      });
      this.meshes.set(type, ims);
      this.sortByBlock(list, ims);
    }
    scene.add(this.root);
  }

  /** The instances of `ims` (placed as `list`) set out block by block, row by row, to be drawn a few blocks at a time. */
  private sortByBlock(list: Placed[], ims: InstancedMesh[]): void {
    const bw = Math.ceil(this.map.width / BLOCK), bh = Math.ceil(this.map.height / BLOCK);
    const block = list.map((p) => Math.min(bh - 1, Math.max(0, Math.floor(p.ty / BLOCK))) * bw + Math.min(bw - 1, Math.max(0, Math.floor(p.tx / BLOCK))));
    const order = list.map((_, i) => i).sort((a, b) => block[a] - block[b] || a - b);
    const start = new Int32Array(bw * bh + 1);
    for (const b of block) start[b + 1]++;
    for (let b = 0; b < bw * bh; b++) start[b + 1] += start[b];
    const at = new Int32Array(list.length);
    order.forEach((i, k) => (at[i] = k));
    const reorder = (src: ArrayLike<number>, size: number) => {
      const out = new Float32Array(list.length * size);
      order.forEach((i, k) => {
        for (let q = 0; q < size; q++) out[k * size + q] = src[i * size + q];
      });
      return out;
    };
    const mats = ims.map((im) => reorder(im.instanceMatrix.array, 16));
    const cols = ims.map((im) => (im.instanceColor ? reorder(im.instanceColor.array, 3) : null));
    ims.forEach((im, k) => {
      (im.instanceMatrix.array as Float32Array).set(mats[k]);
      if (cols[k]) (im.instanceColor!.array as Float32Array).set(cols[k]!);
    });
    this.sorted.push({ ims, mats, cols, start, at });
  }

  /**
   * Each frame: only the blocks round what `camera` sees (its ground, MARGIN more on every side) are drawn, copied to
   * the front of each piece's instances; nothing to do while the view stays over the same blocks.
   */
  cull(camera: Camera): void {
    if (!this.sorted.length) return;
    camera.getWorldDirection(CULL_D);
    if (CULL_D.y > -1e-3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, y] of CORNERS) {
      CULL_P.set(x, y, -1).unproject(camera);
      CULL_P.addScaledVector(CULL_D, -CULL_P.y / CULL_D.y);
      x0 = Math.min(x0, CULL_P.x), x1 = Math.max(x1, CULL_P.x), z0 = Math.min(z0, CULL_P.z), z1 = Math.max(z1, CULL_P.z);
    }
    const off = this.band || 0; // a border's scenery: its blocks are in its own map's tiles
    x0 += off, x1 += off, z0 += off, z1 += off;
    const bw = Math.ceil(this.map.width / BLOCK), bh = Math.ceil(this.map.height / BLOCK);
    const bx0 = Math.max(0, Math.floor((x0 - MARGIN) / BLOCK)), bx1 = Math.min(bw - 1, Math.floor((x1 + MARGIN) / BLOCK));
    const by0 = Math.max(0, Math.floor((z0 - MARGIN) / BLOCK)), by1 = Math.min(bh - 1, Math.floor((z1 + MARGIN) / BLOCK));
    const key = `${bx0},${bx1},${by0},${by1}`;
    if (key === this.drawn) return;
    this.drawn = key;
    for (const { ims, mats, cols, start } of this.sorted) {
      ims.forEach((im, k) => {
        const m = im.instanceMatrix.array as Float32Array;
        const c = im.instanceColor?.array as Float32Array | undefined;
        let n = 0;
        for (let by = by0; by <= by1 && bx0 <= bx1; by++) {
          const from = start[by * bw + bx0], to = start[by * bw + bx1 + 1];
          m.set(mats[k].subarray(from * 16, to * 16), n * 16);
          if (c && cols[k]) c.set(cols[k]!.subarray(from * 3, to * 3), n * 3);
          n += to - from;
        }
        im.count = n;
        im.visible = n > 0;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, n * 16);
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) {
          im.instanceColor.clearUpdateRanges();
          im.instanceColor.addUpdateRange(0, n * 3);
          im.instanceColor.needsUpdate = true;
        }
        im.boundingSphere = null; // worked out again over the blocks drawn
      });
    }
  }

  /** How high the piece at place `i` stands above its foot, once drawn (load); 0 for one left out. */
  rise(i: number): number {
    const p = this.placed[i];
    const set = p && this.sorted.find((s) => s.ims === this.meshes.get(p.type));
    if (!set) return 0;
    const slot = set.at[this.placed.slice(0, i).filter((q) => q.type === p.type).length];
    const tops = set.ims.map((im, k) => (im.geometry.boundingBox ?? (im.geometry.computeBoundingBox(), im.geometry.boundingBox!)).clone().applyMatrix4(new Matrix4().fromArray(set.mats[k], slot * 16)).max.y);
    return Math.max(...tops) - p.matrix.elements[13];
  }

  /** Hides scenery under a new building's footprint. */
  hideUnder(tx: number, ty: number, size: number, depth = size): void {
    const zero = new Matrix4().makeScale(0, 0, 0);
    const counters = new Map<string, number>();
    for (const p of this.placed) {
      const i = counters.get(p.type) ?? 0;
      counters.set(p.type, i + 1);
      if (p.tx < tx - 1 || p.ty < ty - 1 || p.tx > tx + size || p.ty > ty + depth) continue;
      const ims = this.meshes.get(p.type) ?? [];
      const set = this.sorted.find((s) => s.ims === ims);
      if (!set) continue;
      // in all of them, sorted by block; copied to those drawn at the next cull
      for (const m of set.mats) zero.toArray(m, set.at[i] * 16);
      this.drawn = '';
    }
  }
}
