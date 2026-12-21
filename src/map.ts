import { DEFAULT_MAP, buildMap, mapFile } from './maps';

export type Dir = 'N' | 'E' | 'S' | 'W';

/** A street drawn on the ground: its centre line (tile units, corners) and its width in tiles. */
export interface Street {
  points: [number, number][];
  width: number;
}

/** Tile grid. x grows east (+X), y grows south (+Z). One tile = one world unit. */
export interface GameMap {
  width: number;
  height: number;
  /** Cliff level of each tile: 0 (low ground) to 2 (high ground). */
  level: Uint8Array;
  /** Ramp tiles climb from their level to level + 1 towards this side. */
  ramp: (Dir | null)[];
  /** Position along a ramp: 0 is the tile touching the higher ground. */
  rampStep: Uint8Array;
  /** Chasms (city map): tiles open on the void, impassable on foot, flown over. */
  chasm?: Uint8Array;
  /** Natural arches (map file `arch`): ground like any other, drawn as a thin span over the void. Rendering only. */
  arch?: Uint8Array;
  /** Blocks of buildings (map file `block`): chasm tiles drawn as buildings standing on them. Rendering only. */
  block?: Uint8Array;
  /** Streets painted on the ground (map file `streets`), turned for each part of the map. Rendering only. */
  streets?: Street[];
  /** Base spots (from the map file), turned for each quarter of the map. */
  sites?: Site[];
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

/** The original map (src/maps/origine.json) for `players` players; `chasms`: as on the city planet. */
export function createMap(players = 2, chasms = false): GameMap {
  return buildMap(mapFile(DEFAULT_MAP), players, chasms ? 'ville' : '');
}

/** A tile turned `q` quarter turns clockwise around the centre of a square map `size` tiles wide. */
export function rotateTile(size: number, x: number, y: number, q: number): [number, number] {
  for (let k = 0; k < q % 4; k++) [x, y] = [size - 1 - y, x];
  return [x, y];
}

/** The top-left tile of a `s`×`s` footprint turned `q` quarter turns clockwise. */
export function rotateFootprint(size: number, tx: number, ty: number, s: number, q: number): [number, number] {
  for (let k = 0; k < q % 4; k++) [tx, ty] = [size - ty - s, tx];
  return [tx, ty];
}

export function tileAt(map: GameMap, x: number, y: number): { level: number; ramp: Dir | null } | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  const i = y * map.width + x;
  return { level: map.level[i], ramp: map.ramp[i] };
}

/** Corner heights of a tile in 1/SUB level units, in order [nw, ne, se, sw]. */
export function cornerLevels(map: GameMap, x: number, y: number): [number, number, number, number] {
  const i = y * map.width + x;
  const step = map.rampStep[i];
  // Along a ramp: the high side of step k sits k/RAMP_LENGTH below the upper level.
  const hi = (map.level[i] + 1) * SUB - (step * SUB) / RAMP_LENGTH;
  const lo = map.ramp[i] ? hi - SUB / RAMP_LENGTH : map.level[i] * SUB;
  switch (map.ramp[i]) {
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
const CORNER_DIR: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * Plateau corners on a staircase cliff are cut diagonally when drawn, so diagonal cliffs look straight.
 * Returns the removed corner (0..3, see cornerLevels) or -1. Rendering only: pathing stays on tiles.
 */
export function cutCorner(map: GameMap, x: number, y: number): number {
  const t = tileAt(map, x, y);
  if (!t || t.ramp) return -1;
  const lowerFlat = (tx: number, ty: number) => {
    const n = tileAt(map, tx, ty);
    return !!n && !n.ramp && n.level < t.level;
  };
  let found = -1;
  for (let c = 0; c < 4; c++) {
    const [dx, dy] = CORNER_DIR[c];
    const h = tileAt(map, x + dx, y);
    const v = tileAt(map, x, y + dy);
    if (!lowerFlat(x + dx, y) || !lowerFlat(x, y + dy) || !lowerFlat(x + dx, y + dy) || h!.level !== v!.level) continue;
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
  return relief!(vx, vz) * [1, 0.35, 0.2][Math.min(2, level)];
}

/** Rendering only: how far a cliff-top corner sinks (the worn lip the ground is drawn with), set with the planet's look. */
let lip: ((map: GameMap, vx: number, vz: number) => number) | null = null;
/** Per map, the sink at each tile's four corners (heightAt's order), only on the corners of the highest tiles there. */
let lipCache = new WeakMap<GameMap, Float32Array>();
export function setLip(f: ((map: GameMap, vx: number, vz: number) => number) | null): void {
  lip = f;
  lipCache = new WeakMap();
}

function lips(map: GameMap): Float32Array {
  let c = lipCache.get(map);
  if (c) return c;
  c = new Float32Array(map.width * map.height * 4);
  const lv = (x: number, y: number) => {
    const [cx, cy] = [Math.min(map.width - 1, Math.max(0, x)), Math.min(map.height - 1, Math.max(0, y))];
    return map.chasm?.[cy * map.width + cx] ? -1 : tileAt(map, cx, cy)!.level;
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

const flyCache = new WeakMap<GameMap, number>();

/** Flyers' cruising height over the map's highest ground (flyTop). */
const FLY_CRUISE = 5.7;

/**
 * Flyers' cruising height (world height): one for the whole map, FLY_CRUISE over its highest ground, kept over every
 * level as in SC2 (the user, 12/12: no ups and downs from plateau to plateau), and over all the scenery but the
 * sanctuary's great gateways, which they go round (sim/airway.ts).
 */
export function flyTop(map: GameMap): number {
  let y = flyCache.get(map);
  if (y === undefined) flyCache.set(map, (y = tileData(map).corners.reduce((a, b) => Math.max(a, b), 0) + FLY_CRUISE));
  return y;
}

/** How far over the ground at (x, y) a flyer cruises: flyTop less the ground there. */
export const airLift = (map: GameMap, x: number, y: number): number => flyTop(map) - heightAt(map, x, y);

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
