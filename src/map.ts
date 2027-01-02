import { DEFAULT_MAP, buildMap, mapFile } from './maps';

export type Dir = 'N' | 'E' | 'S' | 'W';

/** A street drawn on the ground: its centre line (tile units, corners) and its width in tiles. */
export interface Street {
  points: [number, number][];
  width: number;
}

/** Tile grid. x grows east (+X), y grows south (+Z). One tile = one world unit. */
/** What a piece of scenery is (render/bains.ts draws them on the pool rooms' planet). */
export const DECOR_KINDS = ['arch', 'gate', 'octahedron', 'cube', 'shard', 'ring', 'fall', 'cascade', 'overflow', 'islet', 'canal', 'tunnel', 'obelisk', 'parapet', 'bow', 'baths', 'plants', 'planting', 'monument', 'hoop', 'fountain', 'path', 'arcade', 'loggia', 'bay', 'gallery', 'belvedere', 'vault', 'diamond', 'spout', 'creature', 'druid'] as const;
export type DecorKind = (typeof DECOR_KINDS)[number];

/** A stone of the scenery: its kind (render/decor.ts STONE_SIZE), where its middle is, its turn and its size. */
export interface Stone { type: string; x: number; z: number; yaw: number; size: number }
/** The kinds a map file may stand itself (`stones`). */
export const STONE_KINDS = ['rocks_a', 'rocks_b', 'gres_tas', 'gres_bloc', 'gres_groupe', 'gres_pointes', 'gres_ronds'];

/**
 * The border round a map (map file `border`), for the eye only: `width` tiles past each edge, where no one goes.
 * `tiles`: one string per row of the map and its border together (size + 2 × width each way), a tile a character as in
 * the editor's files ('0', '1', '2' a level, 'x' a chasm, 'v' one with no floor); those of the map itself are not read.
 * Drawn in the stead of the land the game made up out there (the user, 28/12: « cette bordure fera partie de la carte et
 * sera décorable dans l'éditeur. Elle ne sera plus générée automatiquement. »).
 */
export interface Border {
  width: number;
  tiles: string[];
  /**
   * Its scenery, for the whole of it (not turned for each part: what the game used to scatter was not the same on all).
   * None listed (no such field): the game still scatters its own, as before; a list, even an empty one: that alone.
   */
  decor?: BorderPiece[];
}
/** A piece of a border's scenery (borderpieces.ts): what, where its foot is (in the map's own tiles, so below 0 west and north of it), its turn in radians and its size. */
export type BorderPiece = [type: string, x: number, y: number, yaw: number, size: number];

/** A border's width in tiles: one for all (on trial). */
export const BORDER_WIDTH = 16;

/** A border's rows alone, checked (a file read in; its scenery: borderpieces.ts readPieces): its width the game's, each row whole, or undefined. */
export function borderOf(v: unknown, size: number): Border | undefined {
  const b = v as Partial<Border> | undefined;
  const n = size + 2 * BORDER_WIDTH;
  return b && b.width === BORDER_WIDTH && Array.isArray(b.tiles) && b.tiles.length === n && b.tiles.every((r) => typeof r === 'string' && r.length === n && /^[012xv.]*$/.test(r))
    ? { width: BORDER_WIDTH, tiles: [...b.tiles] }
    : undefined;
}

export interface GameMap {
  width: number;
  height: number;
  /** The border round it (map file `border`). Rendering only. */
  border?: Border;
  /** Cliff level of each tile: 0 (low ground) to MAX_LEVEL (the highest ground). */
  level: Uint8Array;
  /** Ramp tiles climb from their level to level + 1 towards this side, or this corner (a ramp across the grid). */
  ramp: (RampDir | null)[];
  /** Position along a ramp: 0 is the tile touching the higher ground (0 to RAMP_LENGTH − 1, DIAGONAL_LENGTH across). */
  rampStep: Uint8Array;
  /** Quarters of tiers between two ramps in biais (map file `tiers`), turned for each part. */
  tiers?: Tiers[];
  /** The tiers' own tiles: their corners' heights (cornerLevels), a cone no single way of climbing gives. */
  tierLevels?: Map<number, [number, number, number, number]>;
  /** Chasms (city map): tiles open on the void, impassable on foot, flown over. */
  chasm?: Uint8Array;
  /** Chasms with no floor (map file `void`), where the planet's others have land or a forest down in them. Rendering only. */
  bottomless?: Uint8Array;
  /** Natural arches (map file `arch`): ground like any other, drawn as a thin span over the void. Rendering only. */
  arch?: Uint8Array;
  /** Blocks of buildings (map file `block`): chasm tiles drawn as buildings standing on them. Rendering only. */
  block?: Uint8Array;
  /** Tiles under the big stones of the scenery (map file `rocks`): render/decor.ts stands a big stone on no other. No unit walks nor building stands there (Grid). */
  rocks?: Uint8Array;
  /** Tiles a parapet stands on (map file `unbuilt`): walked on, never built on (Grid.flatLevel). */
  unbuilt?: Uint8Array;
  /** Big stones the map itself stands (map file `stones`), player 1's part: render/decor.ts turns them for the others. */
  stones?: Stone[];
  /** Streets painted on the ground (map file `streets`), turned for each part of the map. Rendering only. */
  streets?: Street[];
  /** Scenery (map file `decor`), turned for each part: points in tile units (`to`, an area's far corner). Rendering only. */
  decor?: { kind: DecorKind; at: [number, number]; to?: [number, number]; dir?: Dir; size: number; flower?: 'lotus' | 'iris' }[];
  /** Base spots (from the map file), turned for each quarter of the map. */
  sites?: Site[];
  /** The resources' tiles (x, y, side: a mineral 1, a well 3), every part's. Rendering only: decor keeps off them. */
  fields?: [number, number, number][];
  /** A sanctuary (map file biome `sanctuaire`): its great gateways stand (gateways.ts), and flyers go round them. */
  sanctuary?: boolean;
  /** The map file's id (maps.ts buildMap): the few rules made for one map only (gateways.ts). */
  id?: string;
}

/** A base spot: its headquarters' top-left tile (5×5), the quarter turn it belongs to (-1: the middle, everyone's), and whether players start there
 * (`k`: which of the file's starts, in its order; 0 for any other spot). */
export interface Site {
  hq: [number, number];
  turn: number;
  start: boolean;
  k: number;
}

export const LEVEL_HEIGHT = 1.25;
/** The highest cliff level a map may use: four levels, 0 to 3 (the user, 20/12: « on peut en ajouter un 4e »). */
export const MAX_LEVEL = 3;
/** Ramps are this many tiles long, for a gentle slope. */
export const RAMP_LENGTH = 4;
/**
 * Width (tiles) of the band at a cliff's foot, on its low side, that no ground unit's body enters: the rock's slope
 * is drawn there (terrain.ts never leans the foot further out), the simulation keeps bodies out of it (Grid.keepOff).
 */
export const CLIFF_FOOT = 0.5;
/** Corner heights are integers in 1/SUB of a level (so ramps can climb in steps). */
export const SUB = 12;

export const STEP: Record<Dir, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/** The way a ramp climbs: a side, or a corner for a ramp across the grid (in biais, as on Starcraft II's maps). */
export type RampDir = Dir | 'NE' | 'SE' | 'SW' | 'NW';
export const RAMP_DIRS: readonly RampDir[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const RAMP_STEP: Record<RampDir, [number, number]> = { ...STEP, NE: [1, -1], SE: [1, 1], SW: [-1, 1], NW: [-1, -1] };
export const diagonal = (d: RampDir): d is Exclude<RampDir, Dir> => d.length === 2;

/**
 * A ramp across the grid: its rows (steps) from its top line, in half-diagonals (a step along the corner direction is
 * two). 6 is about as long as a straight ramp's RAMP_LENGTH tiles (6 × √2 / 2 ≈ 4.2), and SUB / 6 a whole number.
 */
export const DIAGONAL_LENGTH = 6;

/**
 * A quarter of tiers turning between two ramps in biais: they climb either side of `up` (W: the NW and SW ones) and
 * their feet's lines cross at `at`, a point. As a theatre's (the user, 22/12: « OK pour ouvrir les angles arrondis à la circulation »).
 */
export interface Tiers {
  at: [number, number];
  up: Dir;
  level: number;
}
/** The floor's corner between the two ramps, rounded off by this radius (tiles). */
export const TIERS_R = 1;

/**
 * The tiles of a quarter of tiers, as [x, y, corners] in 1/SUB of a level over its foot (the corners' order is
 * cornerLevels'). Worked out per corner of the grid, along the ramps' own slope past the quarter's ends: tiles side by
 * side always agree. √ and + − × only, the same in every browser.
 */
export function tiersTiles({ at, up }: Pick<Tiers, 'at' | 'up'>): [number, number, [number, number, number, number]][] {
  const [ux, uy] = STEP[up];
  const R = TIERS_R * Math.sqrt(2); // in half-diagonals, as DIAGONAL_LENGTH
  // How far a point is up each ramp from its foot's line.
  const ways = (x: number, y: number): [number, number] => {
    const [f, s] = [(x - at[0]) * ux + (y - at[1]) * uy, (y - at[1]) * ux - (x - at[0]) * uy];
    return [f - s + R, f + s + R];
  };
  const climb = (x: number, y: number) => {
    const [a, b] = ways(x, y);
    const k = a <= 0 || b <= 0 ? Math.max(a, b) : Math.sqrt(a * a + b * b);
    return k - R;
  };
  const out: [number, number, [number, number, number, number]][] = [];
  const r = DIAGONAL_LENGTH + 2;
  for (let y = Math.floor(at[1]) - r; y <= at[1] + r; y++) for (let x = Math.floor(at[0]) - r; x <= at[0] + r; x++) {
    const c: [number, number][] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
    if (!c.some(([p, q]) => ways(p, q).every((w) => w > 0)) || climb(x + 0.5, y + 0.5) > r) continue;
    out.push([x, y, c.map(([p, q]) => Math.round((Math.min(DIAGONAL_LENGTH, Math.max(0, climb(p, q))) * SUB) / DIAGONAL_LENGTH)) as [number, number, number, number]]);
  }
  return out;
}

/**
 * The tiles a ramp covers and their step (0 at the top), as [x, y, step]. Up a side: RAMP_LENGTH rows of `width` tiles
 * from `at`, its top corner tile, down the slope. Up a corner (a ramp in biais): `at` is the middle of its top row; the
 * rows run across the corner direction, `width` tiles wide (about, measured square to the slope), DIAGONAL_LENGTH + 1
 * of them down it, a staircase of tiles whose corners make one smooth slope.
 */
export function rampTiles(at: [number, number], up: RampDir, width: number): [number, number, number][] {
  const [dx, dy] = RAMP_STEP[up];
  const out: [number, number, number][] = [];
  if (!diagonal(up)) {
    for (let k = 0; k < RAMP_LENGTH; k++) {
      for (let w = 0; w < width; w++) out.push([at[0] - dx * k + (dx === 0 ? w : 0), at[1] - dy * k + (dy === 0 ? w : 0), k]);
    }
    return out;
  }
  // t along the slope, p across it (both in half-diagonals; t + p even on every tile).
  const t0 = dx * at[0] + dy * at[1];
  const p0 = -dy * at[0] + dx * at[1];
  const half = Math.max(1, Math.trunc((width * 707 + 500) / 1000)); // width / √2, rounded, in whole numbers (exact-math)
  const r = DIAGONAL_LENGTH + half + 1;
  for (let y = at[1] - r; y <= at[1] + r; y++) {
    for (let x = at[0] - r; x <= at[0] + r; x++) {
      const k = t0 - (dx * x + dy * y);
      const p = -dy * x + dx * y - p0;
      if (k >= 0 && k <= DIAGONAL_LENGTH && Math.abs(p) <= half) out.push([x, y, k]);
    }
  }
  return out;
}

/**
 * A direction in part `q` of a map: q quarter turns clockwise, or for a mirrored map (symmetry `mirror`) part 2 is
 * player 1's reflected across the anti-diagonal (x, y) → (size − 1 − y, size − 1 − x), which sends (dx, dy) to (−dy, −dx).
 */
export function turnDir<D extends RampDir>(d: D, q: number, mirror = false): D {
  let [dx, dy] = RAMP_STEP[d];
  if (mirror && q === 2) [dx, dy] = [-dy, -dx];
  else for (let k = 0; k < q % 4; k++) [dx, dy] = [-dy, dx];
  return RAMP_DIRS.find((r) => RAMP_STEP[r][0] === dx && RAMP_STEP[r][1] === dy) as D;
}

/** The default map for `players` players. */
export function createMap(players = 2): GameMap {
  return buildMap(mapFile(DEFAULT_MAP), players);
}

/** A tile turned `q` quarter turns clockwise around the centre of a square map `size` tiles wide. */
export function rotateTile(size: number, x: number, y: number, q: number): [number, number] {
  for (let k = 0; k < q % 4; k++) [x, y] = [size - 1 - y, x];
  return [x, y];
}

/** A tile in part `q`: rotateTile, or for a mirrored map's part 2 its reflection across the anti-diagonal. */
export function turnTile(size: number, x: number, y: number, q: number, mirror = false): [number, number] {
  return mirror && q === 2 ? [size - 1 - y, size - 1 - x] : rotateTile(size, x, y, q);
}

/** A `s`×`s` footprint's top-left tile in part `q`: rotateFootprint, or reflected for a mirrored map's part 2. */
export function turnFootprint(size: number, tx: number, ty: number, s: number, q: number, mirror = false): [number, number] {
  return mirror && q === 2 ? [size - ty - s, size - tx - s] : rotateFootprint(size, tx, ty, s, q);
}

/** The top-left tile of a `s`×`s` footprint turned `q` quarter turns clockwise. */
export function rotateFootprint(size: number, tx: number, ty: number, s: number, q: number): [number, number] {
  for (let k = 0; k < q % 4; k++) [tx, ty] = [size - ty - s, tx];
  return [tx, ty];
}

export function tileAt(map: GameMap, x: number, y: number): { level: number; ramp: RampDir | null } | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  const i = y * map.width + x;
  return { level: map.level[i], ramp: map.ramp[i] };
}

/** Corner heights of a tile in 1/SUB level units, in order [nw, ne, se, sw]. */
export function cornerLevels(map: GameMap, x: number, y: number): [number, number, number, number] {
  const i = y * map.width + x;
  const own = map.tierLevels?.get(i);
  if (own) return own;
  const step = map.rampStep[i];
  // Along a ramp: the high side of step k sits k/RAMP_LENGTH below the upper level.
  const hi = (map.level[i] + 1) * SUB - (step * SUB) / RAMP_LENGTH;
  const lo = map.ramp[i] ? hi - SUB / RAMP_LENGTH : map.level[i] * SUB;
  const r = map.ramp[i];
  if (r && diagonal(r)) {
    // Across the grid: the height falls along the corner direction, SUB over DIAGONAL_LENGTH half-diagonals. Step k's
    // centre is k below the top line: its corner up the slope at k − 1, the two at its sides at k, the one down at k + 1.
    const h = (k: number) => (map.level[i] + 1) * SUB - (Math.min(DIAGONAL_LENGTH, Math.max(0, k)) * SUB) / DIAGONAL_LENGTH;
    const [up, side, down] = [h(step - 1), h(step), h(step + 1)];
    switch (r) {
      case 'NE': return [side, up, side, down];
      case 'SE': return [down, side, up, side];
      case 'SW': return [side, down, side, up];
      default: return [up, side, down, side]; // NW
    }
  }
  switch (r) {
    case 'N': return [hi, hi, lo, lo];
    case 'S': return [lo, lo, hi, hi];
    case 'E': return [lo, hi, hi, lo];
    case 'W': return [hi, lo, lo, hi];
    default: return [lo, lo, lo, lo];
  }
}

/** World heights of a tile's corners, in order [nw, ne, se, sw]. */
export function cornerHeights(map: GameMap, x: number, y: number): [number, number, number, number] {
  return cornerLevels(map, x, y).map((l) => (l / SUB) * LEVEL_HEIGHT) as [number, number, number, number];
}

/** Corner offsets, in corner order [nw, ne, se, sw]. */
export const CORNER_DIR: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * Plateau corners on a staircase cliff are cut diagonally when drawn, so diagonal cliffs look straight.
 * Returns the removed corner (0..3, see cornerLevels) or -1. Rendering only: pathing stays on tiles.
 */
export function cutCorner(map: GameMap, x: number, y: number): number {
  const { width, height, level, ramp } = map;
  const own = level[y * width + x];
  if (x < 0 || y < 0 || x >= width || y >= height || ramp[y * width + x] || own < 1) return -1; // (the ground by a chasm drawn as land, terrain.ts landed: walked to its square edge)
  const lowerFlat = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < width && ty < height && !ramp[ty * width + tx] && level[ty * width + tx] < own;
  let found = -1;
  for (let c = 0; c < 4; c++) {
    const [dx, dy] = CORNER_DIR[c];
    if (!lowerFlat(x + dx, y) || !lowerFlat(x, y + dy) || !lowerFlat(x + dx, y + dy) || level[y * width + x + dx] !== level[(y + dy) * width + x]) continue;
    if (found >= 0) return -1; // a thin spike: leave it square
    found = c;
  }
  return found;
}

/** Level the cut part of a tile drops to. */
export function cutLevel(map: GameMap, x: number, y: number, corner: number): number {
  return tileAt(map, x + CORNER_DIR[corner][0], y)!.level;
}

/** Is local point (u, v) of a tile inside the triangle removed at `corner`? */
export function inCut(corner: number, u: number, v: number): boolean {
  switch (corner) {
    case 0: return u + v < 1;
    case 1: return u > v;
    case 2: return u + v > 1;
    case 3: return v > u;
    default: return false;
  }
}

/** Ground height under a world point (in tiles), for rendering. */
/** Rendering only: extra ground relief (dunes) at a tile corner, set with the planet's look. */
let relief: ((vx: number, vz: number) => number) | null = null;
/** Relief per tile corner, computed once per map (heightAt asks for it every frame for every unit). */
const reliefCache = new WeakMap<GameMap, Float32Array>();
export function setRelief(f: ((vx: number, vz: number) => number) | null): void {
  relief = f;
}

/** The relief at a tile corner: none along cliffs and on ramps, so they keep their shape. */
export function reliefAt(map: GameMap, vx: number, vz: number): number {
  if (!relief) return 0;
  let cache = reliefCache.get(map);
  if (!cache) {
    cache = new Float32Array((map.width + 1) * (map.height + 1));
    for (let z = 0; z <= map.height; z++) for (let x = 0; x <= map.width; x++) cache[z * (map.width + 1) + x] = computeRelief(map, x, z);
    reliefCache.set(map, cache);
  }
  return cache[Math.min(map.height, Math.max(0, vz)) * (map.width + 1) + Math.min(map.width, Math.max(0, vx))];
}

function computeRelief(map: GameMap, vx: number, vz: number): number {
  for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [1, 1], [-1, 1], [1, -1]]) {
    const [tx, ty] = [Math.min(map.width - 1, Math.max(0, vx + dx)), Math.min(map.height - 1, Math.max(0, vz + dy))];
    const t = tileAt(map, tx, ty);
    // Chasms count as a cliff too: flat ground along their rim, so it meets the top of the wall.
    if (!t || t.ramp || map.chasm?.[ty * map.width + tx] || t.level !== tileAt(map, Math.min(map.width - 1, vx), Math.min(map.height - 1, vz))?.level) return 0;
  }
  // Plateaus are where bases go (main base on level 2, expansions on level 1): only a gentle swell there.
  const level = tileAt(map, Math.min(map.width - 1, vx), Math.min(map.height - 1, vz))!.level;
  return relief!(vx, vz) * [1, 0.35, 0.2, 0.2][Math.max(0, Math.min(MAX_LEVEL, level))];
}

/** Rendering only: how far a cliff-top corner sinks (the worn lip the ground is drawn with), set with the planet's look. */
let lip: ((map: GameMap, vx: number, vz: number) => number) | null = null;
/** Per map, the sink at each tile's four corners (heightAt's order), only on the corners of the highest tiles there. */
let lipCache = new WeakMap<GameMap, Float32Array>();
export function setLip(f: ((map: GameMap, vx: number, vz: number) => number) | null): void {
  lip = f;
  lipCache = new WeakMap();
}

/** Is tile `i` a hole in the ground? A chasm, but a `block` among placed scenery (`decor`) is ground its piece stands on. */
export const pitAt = (map: GameMap, i: number): boolean => !!map.chasm?.[i] && !(map.decor && map.block?.[i]);

function lips(map: GameMap): Float32Array {
  let c = lipCache.get(map);
  if (c) return c;
  c = new Float32Array(map.width * map.height * 4);
  const lv = (x: number, y: number) => {
    const [cx, cy] = [Math.min(map.width - 1, Math.max(0, x)), Math.min(map.height - 1, Math.max(0, y))];
    return pitAt(map, cy * map.width + cx) ? -1 : tileAt(map, cx, cy)!.level;
  };
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++)
      [[tx, ty], [tx + 1, ty], [tx + 1, ty + 1], [tx, ty + 1]].forEach(([vx, vz], k) => {
        const ls = [lv(vx, vz), lv(vx - 1, vz), lv(vx, vz - 1), lv(vx - 1, vz - 1)];
        if (Math.min(...ls) !== Math.max(...ls) && lv(tx, ty) >= Math.max(...ls)) c![(ty * map.width + tx) * 4 + k] = lip!(map, vx, vz);
      });
  lipCache.set(map, c);
  return c;
}

/**
 * Per map, what heightAt needs of each tile, worked out on first use: its cut corner (-1: none), the height the cut
 * part drops to, and its four corner heights. heightAt is asked every frame for every unit; working these out each
 * time made some 5 MB of garbage a second. The map's tiles never change once it is built.
 */
const tileCache = new WeakMap<GameMap, { cut: Int8Array; cutHeight: Float64Array; corners: Float64Array }>();

function tileData(map: GameMap): { cut: Int8Array; cutHeight: Float64Array; corners: Float64Array } {
  let d = tileCache.get(map);
  if (d) return d;
  const n = map.width * map.height;
  d = { cut: new Int8Array(n), cutHeight: new Float64Array(n), corners: new Float64Array(n * 4) };
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      const i = ty * map.width + tx;
      const cut = cutCorner(map, tx, ty);
      d.cut[i] = cut;
      if (cut >= 0) d.cutHeight[i] = cutLevel(map, tx, ty, cut) * LEVEL_HEIGHT;
      d.corners.set(cornerHeights(map, tx, ty), i * 4);
    }
  tileCache.set(map, d);
  return d;
}

/**
 * Flyers' height over the ground under them, the same on every level, as in SC2 (backlog 707; the user, 29/12:
 * « garder 6 de hauteur », over the Yggdrasills at least). The drawing only: they still go round the sanctuary's
 * great gateways (sim/airway.ts).
 */
export const FLY_HEIGHT = 6;

const fieldCache = new WeakMap<GameMap, Float32Array>();

/**
 * The ground flyers follow, at the tiles' corners ((width + 1) x (height + 1)): the highest ground
 * within FIELD_REACH tiles, then smoothed twice over FIELD_BLUR: a cliff is a slope over its foot, and 4 tiles from it
 * the flyer is at its own height again (3 and 3 spread it over 9: it never got there on a short way).
 */
const FIELD_REACH = 1;
const FIELD_BLUR = 1;
export function flyField(map: GameMap): Float32Array {
  let f = fieldCache.get(map);
  if (f) return f;
  const [w, h] = [map.width + 1, map.height + 1];
  const c = tileData(map).corners;
  f = new Float32Array(w * h);
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      const i = (ty * map.width + tx) * 4;
      const top = Math.max(c[i], c[i + 1], c[i + 2], c[i + 3]);
      for (const k of [ty * w + tx, ty * w + tx + 1, (ty + 1) * w + tx, (ty + 1) * w + tx + 1]) f[k] = Math.max(f[k], top);
    }
  // One pass along x then along y, the edges repeated: the highest within r, or the mean within r.
  const pass = (src: Float32Array, r: number, mean: boolean): Float32Array => {
    let from = src;
    for (const [n, m, step, row] of [[w, h, 1, w], [h, w, w, 1]] as const) {
      const out = new Float32Array(w * h);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          let v = mean ? 0 : -Infinity;
          for (let d = -r; d <= r; d++) {
            const q = from[j * row + Math.min(n - 1, Math.max(0, i + d)) * step];
            v = mean ? v + q : Math.max(v, q);
          }
          out[j * row + i * step] = mean ? v / (2 * r + 1) : v;
        }
      from = out;
    }
    return from;
  };
  f = pass(pass(pass(f, FIELD_REACH, false), FIELD_BLUR, true), FIELD_BLUR, true);
  fieldCache.set(map, f);
  return f;
}

/** A flyer's height at (x, y) (world height): FLY_HEIGHT over the smoothed ground there (flyField). */
export function flyAt(map: GameMap, x: number, y: number): number {
  const f = flyField(map);
  const w = map.width + 1;
  const cx = Math.min(map.width, Math.max(0, x));
  const cy = Math.min(map.height, Math.max(0, y));
  const [tx, ty] = [Math.min(map.width - 1, Math.floor(cx)), Math.min(map.height - 1, Math.floor(cy))];
  const [u, v] = [cx - tx, cy - ty];
  const i = ty * w + tx;
  return (f[i] * (1 - u) + f[i + 1] * u) * (1 - v) + (f[i + w] * (1 - u) + f[i + w + 1] * u) * v + FLY_HEIGHT;
}

/** How far over the ground at (x, y) a flyer cruises: flyAt less the ground there. */
export const airLift = (map: GameMap, x: number, y: number): number => flyAt(map, x, y) - heightAt(map, x, y);

export function heightAt(map: GameMap, x: number, y: number): number {
  const tx = Math.min(map.width - 1, Math.max(0, Math.floor(x)));
  const ty = Math.min(map.height - 1, Math.max(0, Math.floor(y)));
  const u = Math.min(1, Math.max(0, x - tx));
  const v = Math.min(1, Math.max(0, y - ty));
  const d = tileData(map);
  const i = ty * map.width + tx;
  const cut = d.cut[i];
  if (cut >= 0 && inCut(cut, u, v)) return d.cutHeight[i];
  const c = d.corners;
  let nw = c[i * 4] + (relief ? reliefAt(map, tx, ty) : 0);
  let ne = c[i * 4 + 1] + (relief ? reliefAt(map, tx + 1, ty) : 0);
  let se = c[i * 4 + 2] + (relief ? reliefAt(map, tx + 1, ty + 1) : 0);
  let sw = c[i * 4 + 3] + (relief ? reliefAt(map, tx, ty + 1) : 0);
  if (lip) {
    const l = lips(map);
    nw -= l[i * 4];
    ne -= l[i * 4 + 1];
    se -= l[i * 4 + 2];
    sw -= l[i * 4 + 3];
  }
  return (nw * (1 - u) + ne * u) * (1 - v) + (sw * (1 - u) + se * u) * v;
}
