import { DEFS, depthOf, type Faction, FACTIONS, HQ_MINERAL_GAP, typesNow, START } from '../data';
import { readTriggers, type Triggers } from '../sim/triggers';
import { BORDER_PIECES, DOODADS, readPieces } from '../borderpieces';
import { type Border, borderOf, type Dir, type GameMap, RAMP_LENGTH, STEP, STONE_KINDS, diagonal, rotateFootprint, rotateTile, turnFootprint, turnTile } from '../map';
import { CORNERS, type MapFile, type Shape, type StoneSpot, buildMap, hqSlot, mirrored, placeOf, turnsOf } from '../maps';
import { checkTerrain, MAP_MAX_CHARS, parseMap as parseMapText, PLANETS } from '../mapcheck';

/**
 * Map file format 2: a tile grid, made for the editor (the game's format 3, src/maps.ts, is made to be written by hand).
 * The whole map is stored as it is: the editor applies the symmetry while painting, so a reader never turns anything.
 *
 * The game reads its format 3 only: « Exporter pour le jeu » (toGameFile, then the picture drawn in) writes one, with the
 * players' rules, the units placed and the triggers; the scenery placed by hand stays here. `toGameMap` gives the game's own map structure
 * (relief, ramps, chasms, base spots), so the editor's view is the game's renderer.
 */
export interface MapFile2 {
  format: 2;
  id: string;
  name: string;
  description?: string;
  /** Side of the (square) map, in tiles. */
  size: number;
  /** The map's one planet (render/biome.ts id). */
  biome: string;
  /** How the editor mirrors what is painted: none, two parts (180°) or four (quarter turns). Information for the reader. */
  symmetry: Symmetry;
  /** One string per row (y), one character per tile (x): '0', '1', '2' a level, 'x' a chasm, 'v' a chasm with no floor (maps.ts `void`). */
  tiles: string[];
  ramps: Ramp2[];
  /** Natural arches' tiles (maps.ts `arch`): walked like ground, drawn as a bridge over the void. Kept from the game file, not painted. */
  arch?: [number, number][];
  /** The game file's own relief shapes it was read from: written back as they are while the relief is unchanged. */
  shapes?: Shape[];
  /** The game file's big stones (its `rocks` and `stones`, player 1's part) and the ground they were laid out for (groundPrint):
   * shown and written back while that ground is unchanged. Once it changes they would stand, or stop units, in the wrong places. */
  big?: { rocks: [number, number][]; stones: StoneSpot[]; ground: string };
  /** Mineral tiles. */
  minerals: [number, number][];
  /** Top-left tiles of energy wells (3×3). */
  wells: [number, number][];
  /** Free base spots (expansions): top-left tile of a headquarters (4×4). The players' starts are in `players`. */
  bases: [number, number][];
  /** One per seat: the map's player count is this list's length. */
  players: Player2[];
  /** Scenery placed by hand (names of public/models/doodads.glb), besides the scenery the game scatters itself. */
  decor: { type: string; at: [number, number]; yaw?: number }[];
  /** Units and buildings there from the start: owner a seat (0…) or -1 (neutral). Units: tile; buildings: top-left tile. */
  units: { type: string; owner: number; at: [number, number] }[];
  /** Regions, variables and triggers (sim/triggers.ts), passed to the game by the export, which runs them (sim/scenario.ts). */
  triggers?: Triggers;
  /** The border round the map (map.ts Border): painted like the map, where nothing stands nor goes, and its scenery. */
  border?: Border;
  /** The players counts the game file offers (format 3 `players`), when not all those its symmetry allows (gameCounts). */
  counts?: number[];
}

export type Symmetry = 'none' | 'rot180' | 'rot90';

/** A ramp as in the game format (3): `at` the tile touching the higher ground, `up` towards it, `width` tiles wide, `level` its foot. */
export interface Ramp2 {
  at: [number, number];
  up: Dir;
  width: number;
  level: number;
}

interface Player2 {
  /** The race the map imposes on this seat, or '' for the player's pick. */
  race: Faction | '';
  /** Top-left tile of the starting headquarters (4×4). */
  start: [number, number];
  minerals: number;
  energy: number;
  /** Units, buildings and research this player may not have (DEFS ids). */
  forbid: string[];
  /** The team the map puts this player in (0 to 7); none: picked in the game's menu. */
  team?: number;
  /** Where its first units stand (format 3 base `workers`), from its start, as in player 1's part (turned with the
   * seat); none: the game's default, east of the headquarters. */
  workers?: [number, number];
}

export const RACES = Object.keys(FACTIONS) as Faction[];
/** The scenery one may place inside the map (a test keeps it the pieces of public/models/doodads.glb). */
export const DECOR = DOODADS;
/** Starting minerals or energy, as the game takes (mapcheck.ts). */
const MAX_START = 100_000;
const known = (t: unknown, kinds: string[]) => typeof t === 'string' && Object.hasOwn(DEFS, t) && kinds.includes(DEFS[t].kind);
/** As the game's own map files (mapcheck.ts), so every map made here can be exported for the game. */
export const MAX_SIZE = 160;
const DIRS: Dir[] = ['N', 'E', 'S', 'W'];
const TURN: Record<Dir, Dir> = { N: 'E', E: 'S', S: 'W', W: 'N' };

function turnDir(d: Dir, q: number): Dir {
  for (let n = 0; n < q % 4; n++) d = TURN[d];
  return d;
}

/** The quarter turns a symmetry copies a stroke to. */
export function turnsOfSymmetry(s: Symmetry): number[] {
  return s === 'rot90' ? [0, 1, 2, 3] : s === 'rot180' ? [0, 2] : [0];
}

/** The tiles a unit or building takes, along x and y: one for a unit. */
export function footOf(type: string): [number, number] {
  const d = DEFS[type];
  return d?.kind === 'building' ? [d.size, depthOf(d)] : [1, 1];
}

/** Whether a `w`×`h` footprint stands wholly on a map `size` wide. */
export const inMap = (size: number, x: number, y: number, w: number, h = w): boolean => x >= 0 && y >= 0 && x + w <= size && y + h <= size;

/**
 * The top-left tile of a `w`×`h` footprint turned `q` quarter turns. The game turns no building: one longer than wide
 * keeps its way up. Half a turn is exact; a quarter turn cannot be, and leaves it half a tile off either way, on the map,
 * its opposite copy still exactly half a turn from it.
 */
export function turnedFoot(n: number, x: number, y: number, w: number, h: number, q: number): [number, number] {
  if (w === h) return rotateFootprint(n, x, y, w, q);
  if (q % 2) [x, y] = [Math.min(n - y - h, n - w), Math.min(x, n - h)];
  return q % 4 >= 2 ? [n - x - w, n - y - h] : [x, y];
}

/** Most players a map takes (a 4 v 4). */
export const MAX_PLAYERS = 8;

/** The parts the game file has (no symmetry: exported as 180°, two parts). */
export const partsOf = (s: Symmetry) => (s === 'rot90' ? 4 : 2);

/**
 * Where player i starts, as the game seats it (maps.ts placeOf): the part (a quarter turn, in CORNERS order) and which
 * of the part's starts. The parts fill first: on two parts, players 1, 3, 5… are in the first half (a 3 v 3).
 */
export function seatPlace(s: Symmetry, i: number): { turn: number; k: number } {
  const turns = CORNERS.filter((q) => turnsOfSymmetry(s === 'rot90' ? 'rot90' : 'rot180').includes(q));
  return { turn: turns[i % turns.length], k: Math.floor(i / turns.length) };
}

/** Player i's start as the symmetry puts it: the same start of the first part (a player's own when i < parts), turned. */
export function symmetricStart(f: Pick<MapFile2, 'symmetry' | 'size' | 'players'>, i: number): [number, number] {
  const { turn, k } = seatPlace(f.symmetry, i);
  const [x, y] = f.players[k * partsOf(f.symmetry)].start;
  return rotateFootprint(f.size, x, y, 4, turn);
}

/** The step-0 tiles of a ramp (those touching the higher ground). */
function rampTop(r: Ramp2): [number, number][] {
  const [dx, dy] = STEP[r.up];
  return Array.from({ length: r.width }, (_, w) => [r.at[0] + (dx === 0 ? w : 0), r.at[1] + (dy === 0 ? w : 0)] as [number, number]);
}

/** Every tile of a ramp. */
export function rampTiles(r: Ramp2): [number, number][] {
  const [dx, dy] = STEP[r.up];
  return rampTop(r).flatMap(([x, y]) => Array.from({ length: RAMP_LENGTH }, (_, k) => [x - dx * k, y - dy * k] as [number, number]));
}

/** A ramp turned q quarter turns round the middle of a map `size` wide. */
export function turnRamp(size: number, r: Ramp2, q: number): Ramp2 {
  const top = rampTop(r).map(([x, y]) => rotateTile(size, x, y, q));
  const at = top.reduce((a, t) => (t[0] + t[1] < a[0] + a[1] ? t : a));
  return { ...r, at, up: turnDir(r.up, q) };
}

/** A blank map: flat low ground, two players facing each other across the diagonal. */
export function blankMap(size = 96, biome = 'desert'): MapFile2 {
  const player = (start: [number, number]): Player2 => ({ race: '', start, minerals: START.minerals, energy: START.energy, forbid: [] });
  return {
    format: 2, id: 'nouvelle-carte', name: 'Nouvelle carte', size, biome, symmetry: 'rot180',
    tiles: Array.from({ length: size }, () => '0'.repeat(size)),
    ramps: [], minerals: [], wells: [], bases: [], decor: [], units: [],
    players: [player([10, 10]), player(rotateFootprint(size, 10, 10, 4, 2))],
  };
}

/** Whether a tile's character is a chasm's. */
export const isPit = (c: string): boolean => c === 'x' || c === 'v';

/** The level character of a tile ('x', 'v': chasm), or '' off the map. */
export function tileOf(f: MapFile2, x: number, y: number): string {
  if (x >= 0 && y >= 0 && x < f.size && y < f.size) return f.tiles[y][x];
  return f.border?.tiles[y + f.border.width]?.[x + f.border.width] ?? ''; // its border's
}

/** What the big stones were laid out on: the planet, the relief (a chasm the same with or without a floor), the bases and their fields (FNV-1a). */
function groundPrint(f: MapFile2): string {
  const s = JSON.stringify([f.biome, f.symmetry, f.tiles.map((r) => r.replaceAll('v', 'x')), f.ramps.map((r) => [r.at, r.up, r.width, r.level]), f.minerals, f.wells, f.bases, f.players.map((p) => p.start)]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}
/** The big stones, while the ground they were laid out for is unchanged. */
const bigStones = (f: MapFile2) => (f.big && f.big.ground === groundPrint(f) ? f.big : undefined);

/** The game's map structure for a format 2 file: the editor's view is the game's own renderer on it. */
export function toGameMap(f: MapFile2): GameMap {
  const n = f.size;
  const map: GameMap = { width: n, height: n, level: new Uint8Array(n * n), ramp: new Array(n * n).fill(null), rampStep: new Uint8Array(n * n), ...(f.border ? { border: f.border } : {}) };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const c = f.tiles[y][x];
      if (c === 'v') (map.bottomless ??= new Uint8Array(n * n))[y * n + x] = 1;
      if (isPit(c)) (map.chasm ??= new Uint8Array(n * n))[y * n + x] = 1;
      else map.level[y * n + x] = Number(c);
    }
  }
  for (const r of f.ramps) {
    const [dx, dy] = STEP[r.up];
    for (const [x, y] of rampTop(r)) {
      for (let k = 0; k < RAMP_LENGTH; k++) {
        const tx = x - dx * k;
        const ty = y - dy * k;
        if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
        const i = ty * n + tx;
        map.level[i] = r.level;
        map.ramp[i] = r.up;
        map.rampStep[i] = k;
        if (map.chasm) map.chasm[i] = 0;
        if (map.bottomless) map.bottomless[i] = 0;
      }
    }
  }
  // Not on a tile painted chasm since (an arch is walked ground): the preview and the export the same void.
  for (const [x, y] of f.arch ?? []) if (!isPit(f.tiles[y][x])) (map.arch ??= new Uint8Array(n * n))[y * n + x] = 1;
  const big = bigStones(f);
  if (big) {
    const rocks = (map.rocks = new Uint8Array(n * n));
    for (const [x, y] of big.rocks) for (const q of turnsOfSymmetry(f.symmetry)) {
      const [tx, ty] = rotateTile(n, x, y, q);
      rocks[ty * n + tx] = 1;
    }
    if (big.stones.length) map.stones = big.stones.map(([type, x, z, yaw, size]) => ({ type, x, z, yaw, size }));
  }
  // Base spots: each start is its seat's corner; a free base belongs to the corner of the nearest start (the AI's order).
  const starts = f.players.map((p) => p.start);
  const nearest = (b: [number, number]) => starts.reduce((a, s, i) => (dist(b, s) < dist(b, starts[a]) ? i : a), 0);
  map.sites = [
    ...f.players.map((p, i) => ({ hq: p.start, ...seatPlace(f.symmetry, i), start: true })),
    ...f.bases.map((b) => ({ hq: b, turn: seatPlace(f.symmetry, nearest(b)).turn, start: false, k: 0 })),
  ];
  return map;
}

const dist = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

/**
 * A game map (format 3) as a format 2 file, for `players` seats (default: the most it takes) on planet `biome`: the game's
 * own reader turns it, then the grid is read back. Free corners' starts become free bases.
 */
export function fromGameFile(def: MapFile, biome = def.biome, players = Math.max(...def.players)): MapFile2 {
  const map = buildMap(def, players, biome);
  // What format 2 cannot hold yet: refused here, not lost on saving (a mirror would come back turned, a ramp in biais
  // flat, a 4th level as a chasm).
  if (mirrored(def) || map.ramp.some((r) => r && diagonal(r)) || map.level.some((l) => l > 2)) {
    throw new Error("L'éditeur n'ouvre pas encore les cartes en miroir, à rampes en biais ou à quatre niveaux.");
  }
  const n = def.size;
  const tiles = Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) => (map.chasm?.[y * n + x] ? (map.bottomless?.[y * n + x] ? 'v' : 'x') : String(map.level[y * n + x]))).join(''),
  );
  // Ramps: runs of step-0 tiles across the slope, one ramp each.
  const ramps: Ramp2[] = [];
  const seen = new Set<number>();
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const up = map.ramp[i];
      // A ramp in biais has no place in the editor's file: its tiles come in as level ground.
      if (!up || diagonal(up) || map.rampStep[i] !== 0 || seen.has(i)) continue;
      const [ax, ay] = STEP[up][0] === 0 ? [1, 0] : [0, 1];
      let w = 0;
      for (;;) {
        const j = (y + ay * w) * n + x + ax * w;
        if (x + ax * w >= n || y + ay * w >= n || map.ramp[j] !== up || map.rampStep[j] !== 0 || map.level[j] !== map.level[i]) break;
        seen.add(j);
        w++;
      }
      ramps.push({ at: [x, y], up, width: w, level: map.level[i] });
    }
  }
  const turns = turnsOf(def, players);
  const mirror = mirrored(def);
  const symmetry: Symmetry = turns.length === 4 ? 'rot90' : 'rot180';
  const key = new Set<string>();
  const once = (list: [number, number][]) => list.filter(([x, y]) => !key.has(`${x},${y}`) && !!key.add(`${x},${y}`));
  const minerals = once(turns.flatMap((q) => def.bases.flatMap((b) => b.minerals.map(([x, y]) => turnTile(n, x, y, q, mirror)))));
  key.clear();
  const wells = once(turns.flatMap((q) => def.bases.flatMap((b) => b.wells.map(([x, y]) => turnFootprint(n, x, y, 3, q, mirror)))));
  const sites = map.sites ?? [];
  const seats = Array.from({ length: players }, (_, i) => {
    const at = placeOf(def, players, i);
    return sites.find((s) => s.start && s.turn === at.turn && s.k === at.k)?.hq ?? sites[0].hq;
  });
  const file: MapFile2 = {
    format: 2, id: def.id, name: def.name, description: def.description, size: n, biome,
    symmetry,
    tiles, ramps, minerals, wells,
    shapes: structuredClone(def.terrain),
    ...(map.arch?.some(Boolean) ? { arch: [...map.arch.keys()].filter((i) => map.arch![i]).map((i) => [i % n, Math.floor(i / n)] as [number, number]) } : {}),
    bases: sites.filter((s) => !seats.includes(s.hq)).map((s) => s.hq),
    players: seats.map((start, i) => {
      const s = def.seats?.[i];
      // Its start base's workers, from that base's headquarters as the game places it (hqSlot): the editor's start.
      // Only on a seat of the first part, the one the export reads (the others' come turned from it).
      const b = def.bases.filter((b) => b.start)[placeOf(def, players, i).k];
      const slot = i % partsOf(symmetry) === 0 && b?.workers && hqSlot(def, b.hq);
      const workers = slot ? { workers: [b.workers![0] - slot[0], b.workers![1] - slot[1]] as [number, number] } : {};
      return { race: s?.race ?? '', start, minerals: s?.minerals ?? START.minerals, energy: s?.energy ?? START.energy, forbid: [...(s?.forbid ?? [])], ...(s?.team === undefined ? {} : { team: s.team }), ...workers };
    }),
    decor: [], units: (def.units ?? []).filter((u) => u.owner < players).map((u) => ({ ...u, at: [...u.at] as [number, number] })),
    // What the editor wrote and the game took: its counts (when not all its symmetry allows), its triggers.
    ...(def.players.join() !== gameCounts({ symmetry, players: seats }).join() ? { counts: [...def.players] } : {}),
    ...(def.triggers ? { triggers: structuredClone(def.triggers) } : {}),
    // (bare on another planet than the map's own; without a list, what the editor starts from: border.ts `scattered`)
    ...(map.border ? { border: structuredClone(def.border!.decor ? map.border : { ...map.border, decor: undefined }) } : {}),
  };
  // Those of the parts opened, laid out on the map's own planet only (maps.ts buildMap).
  const four = def.symmetry === 'auto' && turns.length > 2;
  const rocks = biome === def.biome ? (four ? def.rocks4 : def.rocks) : undefined;
  if (rocks) file.big = { rocks: structuredClone(rocks), stones: structuredClone((four ? def.stones4 : def.stones) ?? []), ground: groundPrint(file) };
  return file;
}

/**
 * Reads an untrusted file (an import): a format 2 file checked field by field, or a game file (format 3) converted.
 * Throws a message in French on anything wrong.
 */
const badCounts = (): never => {
  throw new Error(`« counts » : des nombres de joueurs de 2 à ${MAX_PLAYERS}.`);
};

/** A map's scenery without the pieces the game no longer has (car hulks, scrap, barrels, tyres: 2026-11-29): left out
 * with a warning, the rest of the map loads. */
function knownDecor(decor: MapFile2['decor']): MapFile2['decor'] {
  const kept = decor.filter((d) => DECOR.includes(d.type));
  if (kept.length < decor.length) console.warn(`Décor : ${decor.length - kept.length} objet(s) inconnu(s) ignoré(s) (${[...new Set(decor.filter((d) => !DECOR.includes(d.type)).map((d) => d.type))].join(', ')}).`);
  return kept;
}

/** `told`: hears what was put right in the file (things out of the map left out, a start brought back in), in French. */
export function parseMap(json: unknown, maps1?: (def: MapFile) => MapFile2, told?: (text: string) => void): MapFile2 {
  const f = json as Omit<Partial<MapFile2>, 'format'> & { format?: number };
  if (!f || typeof f !== 'object') throw new Error('Fichier illisible : pas un objet JSON.');
  // The game's format (3), or an older one its own check refuses, saying why.
  if (f.format === 1 || f.format === 3) {
    if (!maps1) throw new Error('Format du jeu non pris en charge ici.');
    return maps1(json as MapFile);
  }
  if (f.format !== 2) throw new Error(`Format inconnu : ${String(f.format)}.`);
  const n = f.size;
  if (!Number.isInteger(n) || n! < 32 || n! > MAX_SIZE) throw new Error(`Taille invalide (32 à ${MAX_SIZE}).`);
  const size = n!;
  const pt = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isInteger(v) && v >= 0 && v < size);
  const list = <T>(v: unknown, ok: (x: T) => boolean, what: string): T[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > size * size || !v.every(ok)) throw new Error(`Champ « ${what} » invalide.`);
    return v;
  };
  // The editor once let these be placed over the map's edge, then refused the whole file: now left out, and said.
  const whole = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger);
  const out: string[] = [];
  const onMap = <T>(v: T, at: (x: any) => unknown, what: string): T => {
    if (!Array.isArray(v)) return v;
    const kept = v.filter((x) => !whole(at(x)) || pt(at(x)));
    if (kept.length < v.length) out.push(`${what} (${v.length - kept.length})`);
    return kept as T;
  };
  const wells = onMap(f.wells, (w) => w, 'puits');
  const bases = onMap(f.bases, (b) => b, 'base libre');
  const slopes = onMap(f.ramps, (r) => r?.at, 'rampe');
  const placed = onMap(f.units, (u) => u?.at, 'bâtiment ou unité');
  // A player needs its start: brought back to the nearest place on the map.
  const moved: number[] = [];
  const seated = !Array.isArray(f.players) ? f.players : f.players.map((p, i) => {
    if (!whole(p?.start) || inMap(size, ...p.start, 4)) return p;
    moved.push(i + 1);
    return { ...p, start: p.start.map((v) => Math.max(0, Math.min(size - 4, v))) as [number, number] };
  });
  if (!Array.isArray(f.tiles) || f.tiles.length !== size || !f.tiles.every((r) => typeof r === 'string' && r.length === size && /^[012xv]*$/.test(r))) {
    throw new Error(`« tiles » : ${size} lignes de ${size} caractères parmi 0, 1, 2, x, v.`);
  }
  const ramps = list<Ramp2>(slopes, (r) => pt(r?.at) && DIRS.includes(r.up) && Number.isInteger(r.width) && r.width >= 1 && r.width <= 12 && [0, 1].includes(r.level), 'ramps');
  const players = list<Player2>(seated, (p) => (p?.race === '' || RACES.includes(p?.race)) && pt(p.start) && p.start[0] <= size - 4 && p.start[1] <= size - 4 && [p.minerals, p.energy].every((v) => Number.isInteger(v) && v >= 0 && v <= MAX_START) && Array.isArray(p.forbid) && p.forbid.length <= 300 && typesNow(p.forbid).every((t) => known(t, ['unit', 'building', 'upgrade'])) && (p.team === undefined || (Number.isInteger(p.team) && p.team >= 0 && p.team < MAX_PLAYERS)) && (p.workers === undefined || (Array.isArray(p.workers) && p.workers.length === 2 && p.workers.every((v) => Number.isInteger(v) && Math.abs(v) < size))), 'players').map((p) => ({ ...p, forbid: typesNow(p.forbid) }));
  if (players.length < 1 || players.length > MAX_PLAYERS) throw new Error(`De 1 à ${MAX_PLAYERS} joueurs.`);
  // Checked as the game checks them, or left out (the relief is then written from the tiles): toGameFile builds a map from them.
  const shapes = f.shapes === undefined ? undefined : checkTerrain(f.shapes, size);
  const border = borderOf(f.border, size);
  if (border && f.border!.decor !== undefined) {
    const decor = readPieces(f.border!.decor, size);
    if (typeof decor === 'string') throw new Error(decor);
    border.decor = decor;
  }
  if (out.length) told?.(`Hors de la carte, non repris : ${out.join(', ')}.`);
  if (moved.length) told?.(`Hors de la carte, ramené au bord : départ du joueur ${moved.join(', ')}.`);
  return {
    format: 2,
    id: typeof f.id === 'string' && /^[a-z0-9-]{1,40}$/.test(f.id) ? f.id : 'carte-importee',
    name: typeof f.name === 'string' ? f.name.slice(0, 60) : 'Carte importée',
    description: typeof f.description === 'string' ? f.description.slice(0, 400) : undefined,
    size,
    biome: PLANETS.includes(f.biome as string) ? f.biome! : 'desert',
    symmetry: f.symmetry === 'rot90' || f.symmetry === 'rot180' ? f.symmetry : 'none',
    tiles: f.tiles,
    ...(border ? { border } : {}),
    ramps,
    ...(Array.isArray(shapes) ? { shapes } : {}),
    ...(f.arch === undefined ? {} : { arch: list<[number, number]>(f.arch, pt, 'arch').filter(([x, y]) => !isPit(f.tiles![y][x])) }),
    ...(f.big === undefined ? {} : { big: {
      rocks: list<[number, number]>(f.big?.rocks, pt, 'big.rocks'),
      stones: list<StoneSpot>(f.big?.stones, (s) => Array.isArray(s) && s.length === 5 && STONE_KINDS.includes(s[0]) && s.slice(1).every((v) => Number.isFinite(v)), 'big.stones'),
      ground: String(f.big?.ground),
    } }),
    minerals: list<[number, number]>(f.minerals, pt, 'minerals'),
    wells: list<[number, number]>(wells, pt, 'wells'),
    bases: list<[number, number]>(bases, pt, 'bases'),
    players,
    decor: knownDecor(list<MapFile2['decor'][number]>(f.decor, (d) => typeof d?.type === 'string' && pt(d.at) && (d.yaw === undefined || (typeof d.yaw === 'number' && Number.isFinite(d.yaw) && Math.abs(d.yaw) <= 7)), 'decor')),
    units: list<MapFile2['units'][number]>(placed, (u) => known(u?.type, ['unit', 'building']) && Number.isInteger(u.owner) && u.owner >= -1 && u.owner < players.length && pt(u.at), 'units'),
    ...(f.triggers === undefined ? {} : { triggers: readTriggers(f.triggers, size, players.length) }),
    ...(f.counts === undefined ? {} : { counts: Array.isArray(f.counts) && f.counts.length >= 1 && f.counts.length < MAX_PLAYERS && f.counts.every((c) => Number.isInteger(c) && c >= 2 && c <= MAX_PLAYERS) ? [...new Set(f.counts)] : badCounts() }),
  };
}

/** The seats the game file made from `f` has: its parts × the starts in each (a part has as many as its fullest needs). */
export const gameSeats = (f: Pick<MapFile2, 'symmetry'> & { players: unknown[] }) => partsOf(f.symmetry) * Math.ceil(Math.max(1, f.players.length) / partsOf(f.symmetry));

/**
 * The players counts the game file made from `f` offers: the ones the map keeps (`counts`), say 4 only for a 2 v 2
 * scenario; else 2 up to its seats when they are 4 at most (a duel map, a four-corner map), its seats alone beyond
 * (a 3 v 3, a 4 v 4: each count is built and checked, and a team map is not played lopsided).
 */
export function gameCounts(f: Pick<MapFile2, 'symmetry' | 'counts'> & { players: unknown[] }): number[] {
  const most = gameSeats(f);
  const all = Array.from({ length: most - 1 }, (_, i) => i + 2);
  const kept = (f.counts ?? []).filter((n) => all.includes(n)).sort((a, b) => a - b);
  return kept.length ? [...new Set(kept)] : most <= 4 ? all : [most];
}
/** The most players the game file made from `f` takes. */
export const gamePlayers = (f: Pick<MapFile2, 'symmetry' | 'counts'> & { players: unknown[] }) => Math.max(...gameCounts(f));

/** The game format bounds the game checks (mapcheck.ts). */
const MAX_SHAPES = 600;
const MAX_BASES = 16;
const MAX_MINERALS = 32;
const MAX_WELLS = 4;

/**
 * A format 2 map as a game file (format 3, its `thumb` still to draw) the game imports (mapcheck.ts): relief, ramps, chasms, bases, minerals and wells.
 * The game format describes player 1's part and turns it for the others, so the part kept is one tile of each turned group
 * (the first in reading order): a symmetric map comes out the same, a lopsided one comes out symmetric (said in
 * `notes`, with what the game format cannot hold). Throws, in French, when the map does not fit its bounds.
 */
/** The 5×5 slot (a game base's `hq`) whose pick by the game (maps.ts hqSlot: the corner farthest from the minerals)
 * is the headquarters at `hq`; the first one if none (`found` false: the game moves it a tile). */
function slotOf(n: number, minerals: [number, number][], hq: [number, number]): { at: [number, number]; found: boolean } {
  const slots = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([ox, oy]) => [Math.min(n - 5, Math.max(0, hq[0] - ox)), Math.min(n - 5, Math.max(0, hq[1] - oy))] as [number, number]);
  const slot = slots.find((s) => { const [x, y] = hqSlot({ bases: [{ minerals }] } as MapFile, s); return x === hq[0] && y === hq[1]; });
  return { at: slot ?? slots[0], found: !!slot };
}

/** The tiles the first units take from their anchor, as setup.ts puts them: START.serfs workers in rows of two, then a
 * faction's own (Gaïa) 3 tiles on each, a row down. */
const FIRST_WIDTH = Math.max(2, ...Object.values(FACTIONS).map((r) => (r.start?.length ? 3 * r.start.length + 1 : 0)));
const FIRST_HEIGHT = Math.max(Math.ceil(START.serfs / 2), 2);
/** A player's `workers` as the export writes them (absolute), when all its first units stand on the map; else null:
 * the game's own place (a start moved near an edge). The preview reads the same. */
function keptWorkers(f: Pick<MapFile2, 'size'>, p: Player2): [number, number] | null {
  if (!p.workers) return null;
  const [x, y] = [p.start[0] + p.workers[0], p.start[1] + p.workers[1]];
  return x >= 0 && y >= 0 && x + FIRST_WIDTH <= f.size && y + FIRST_HEIGHT <= f.size ? [x, y] : null;
}

/**
 * Where player i's first units stand, as the game puts them from the export (setup.ts: from the start base's
 * `workers`, else its slot + 5, + 2; turned with the seat): the tile `dx`, `dy` from there. Without symmetry, by the
 * player's own start (the export makes it symmetric: said in its notes).
 */
export function firstUnits(f: MapFile2, i: number): (dx: number, dy: number) => [number, number] {
  const n = f.size;
  const turns = turnsOfSymmetry(f.symmetry === 'none' ? 'rot180' : f.symmetry);
  const key = ([x, y]: [number, number]) => y * n + x;
  const kept = [...new Map(f.minerals.map(([x, y]) => turns.map((q) => rotateTile(n, x, y, q)).reduce((a, p) => (key(p) < key(a) ? p : a))).map((p) => [key(p), p])).values()];
  const { turn, k } = f.symmetry === 'none' ? { turn: 0, k: i } : seatPlace(f.symmetry, i);
  const p = f.symmetry === 'none' ? f.players[i] : f.players[k * partsOf(f.symmetry)];
  const slot = slotOf(n, kept, p.start).at;
  const [ax, ay] = keptWorkers(f, p) ?? [slot[0] + 5, slot[1] + 2];
  return (dx, dy) => rotateTile(n, ax + dx, ay + dy, turn);
}

/** Whether `shapes` draw the same relief as `map`'s own (levels, ramps, chasms, arches), for its most players. */
function sameRelief(map: MapFile, shapes: Shape[]): boolean {
  try {
    const n = Math.max(...map.players);
    const [a, b] = [buildMap(map, n, map.biome), buildMap({ ...map, terrain: shapes }, n, map.biome)];
    const eq = (x?: ArrayLike<unknown> | null, y?: ArrayLike<unknown> | null) => {
      const [p, q] = [Array.from(x ?? []), Array.from(y ?? [])];
      const len = Math.max(p.length, q.length);
      for (let i = 0; i < len; i++) if ((p[i] || 0) !== (q[i] || 0)) return false;
      return true;
    };
    return eq(a.level, b.level) && eq(a.ramp, b.ramp) && eq(a.rampStep, b.rampStep) && eq(a.chasm, b.chasm) && eq(a.arch, b.arch) && eq(a.block, b.block) && eq(a.bottomless, b.bottomless);
  } catch {
    return false; // shapes the game cannot read: the rebuilt ones
  }
}

export function toGameFile(f: MapFile2): { map: MapFile; notes: string[] } {
  const notes: string[] = [];
  const n = f.size;
  if (n < 32 || n > MAX_SIZE) throw new Error(`Taille ${n} : le jeu prend de 32 à ${MAX_SIZE} tuiles.`);
  const symmetry = f.symmetry === 'none' ? 'rot180' : f.symmetry;
  if (f.symmetry === 'none') notes.push('Sans symétrie : la carte est rendue symétrique à 180° depuis la part du joueur 1.');
  const turns = turnsOfSymmetry(symmetry);
  const gm = toGameMap(f);
  const key = ([x, y]: [number, number]) => y * n + x;
  /** The first of a group of turned copies, in reading order: the one kept. */
  const first = (orbit: [number, number][]) => orbit.reduce((a, p) => (key(p) < key(a) ? p : a));
  const tileOrbit = (x: number, y: number) => turns.map((q) => rotateTile(n, x, y, q));
  const footOrbit = ([x, y]: [number, number], s: number) => turns.map((q) => rotateFootprint(n, x, y, s, q));
  const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];

  // Relief: rectangles over the kept tiles of each kind (ramps are drawn by their own shapes, after).
  // (3 a chasm, 5 one with no floor)
  const kind = (i: number) => (gm.ramp[i] ? -1 : gm.chasm?.[i] ? (gm.bottomless?.[i] ? 5 : 3) : gm.level[i]);
  const pit = (k: number) => k === 3 || k === 5;
  // An arch's tile is its level, then chasm, then the arch filled over it (maps.ts: an arch only marks the void it spans).
  const has = (i: number, k: number) => kind(i) === k || ((k === 3 || k === 4) && !!gm.arch?.[i]);
  const terrain: Shape[] = [];
  let lopsided = false;
  for (const k of [1, 2, 3, 5, 4]) {
    const todo = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const orbit = tileOrbit(x, y);
        if (!same(first(orbit), [x, y])) continue;
        if (orbit.some((p) => kind(key(p)) !== kind(y * n + x) || !gm.arch?.[key(p)] !== !gm.arch?.[y * n + x])) lopsided = true;
        if (has(y * n + x, k)) todo[y * n + x] = 1;
      }
    }
    // An arch's fill may also cover tiles none of whose turned copies is chasm: it changes nothing there (maps.ts),
    // so its rectangles grow across them, a file read in coming out no larger than it was (Codex 22/12: 302 → 602).
    const free = (i: number) => todo[i] || (k === 4 && tileOrbit(i % n, Math.floor(i / n)).every((p) => !gm.chasm?.[key(p)]));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!todo[y * n + x]) continue;
        let w = 1;
        while (x + w < n && free(y * n + x + w)) w++;
        let h = 1;
        while (y + h < n && Array.from({ length: w }, (_, d) => free((y + h) * n + x + d)).every(Boolean)) h++;
        for (let yy = y; yy < y + h; yy++) todo.fill(0, yy * n + x, yy * n + x + w);
        const rect = { shape: 'rect' as const, from: [x, y] as [number, number], to: [x + w - 1, y + h - 1] as [number, number] };
        terrain.push(k === 4 ? { ...rect, fill: true, arch: true } : k === 3 ? { ...rect, chasm: true } : k === 5 ? { ...rect, chasm: true, void: true } : { ...rect, level: k });
      }
    }
  }
  // A part unlike the kept one (a break in one of them): its tiles as shapes of that part
  // (`part`), drawn in the kept tile's frame and turned there by the game. Not without symmetry: player 1's part rules.
  if (f.symmetry !== 'none') {
    for (const [t, q] of turns.entries()) {
      if (!t) continue;
      for (const k of [0, 1, 2, 3, 5]) {
        const todo = new Uint8Array(n * n);
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const orbit = tileOrbit(x, y);
            if (!same(first(orbit), [x, y])) continue;
            const there = kind(key(orbit[t]));
            if (there === k && there !== kind(y * n + x) && kind(y * n + x) !== -1) todo[y * n + x] = pit(kind(y * n + x)) ? 2 : 1;
          }
        }
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const v = todo[y * n + x];
            if (!v) continue;
            let w = 1;
            while (x + w < n && todo[y * n + x + w] === v) w++;
            let h = 1;
            while (y + h < n && Array.from({ length: w }, (_, d) => todo[(y + h) * n + x + d] === v).every(Boolean)) h++;
            for (let yy = y; yy < y + h; yy++) todo.fill(0, yy * n + x, yy * n + x + w);
            const rect = { shape: 'rect' as const, from: [x, y] as [number, number], to: [x + w - 1, y + h - 1] as [number, number], part: q };
            // A chasm on ground: the ground brought down first (no level under a chasm). Ground where the kept part has a
            // chasm: filled (a level shape leaves the chasm), then its level.
            terrain.push(...(pit(k) ? [{ ...rect, level: 0 }, { ...rect, chasm: true as const, ...(k === 5 ? { void: true } : {}) }] : v === 2 ? [{ ...rect, fill: true as const }, { ...rect, level: k }] : [{ ...rect, level: k }]));
          }
        }
      }
    }
    // What parts hold now is no longer lopsided; ramps still are, below.
    lopsided = false;
  }
  // Ramps: one of each turned group.
  const kept: Ramp2[] = [];
  const sameRamp = (a: Ramp2, b: Ramp2) => same(a.at, b.at) && a.up === b.up && a.width === b.width && a.level === b.level;
  for (const r of f.ramps) {
    if (kept.some((k) => turns.some((q) => sameRamp(turnRamp(n, k, q), r)))) continue;
    kept.push(r);
    if (!turns.every((q) => f.ramps.some((o) => sameRamp(o, turnRamp(n, r, q))))) lopsided = true;
  }
  terrain.push(...kept.map((r) => ({ shape: 'ramp' as const, at: r.at, up: r.up, width: r.width, level: r.level })));
  if (lopsided && f.symmetry !== 'none') notes.push('Relief ou rampes pas tout à fait symétriques : la part du joueur 1 fait foi.');

  // Bases: the first part's starts (players 1, 1 + parts…: maps.ts placeOf), then one free base of each turned group
  // (the other seats' starts come from turning the first part's).
  const parts = partsOf(f.symmetry);
  const own = Array.from({ length: Math.ceil(f.players.length / parts) }, (_, k) => f.players[k * parts].start);
  const starts = own.flatMap((s) => footOrbit(s, 4));
  f.players.forEach((p, i) => {
    if (i % parts && !same(p.start, symmetricStart(f, i))) notes.push(`Départ du joueur ${i + 1} : placé par symétrie depuis celui du joueur ${(i - (i % parts)) + 1}.`);
  });
  const free: [number, number][] = [];
  for (const b of f.bases) {
    const orbit = footOrbit(b, 4);
    if (starts.some((s) => orbit.some((o) => same(o, s))) || free.some((k) => orbit.some((o) => same(o, k)))) continue;
    free.push(first(orbit));
  }
  const spots = [...own, ...free];
  if (spots.length > MAX_BASES) throw new Error(`Trop de bases pour le jeu : ${spots.length} (${MAX_BASES} au plus).`);
  const workersOf = (k: number) => {
    const p = f.players[k * parts];
    const at = keptWorkers(f, p);
    if (at) return { workers: at };
    if (p.workers) notes.push(`Premières unités du joueur ${k * parts + 1} hors de la carte : remises à l'est de son QG.`);
    return {};
  };
  const bases = spots.map((hq, i) => ({ ...(i < own.length ? { start: true, ...workersOf(i) } : {}), hq, minerals: [] as [number, number][], wells: [] as [number, number][] }));
  // Each kept mineral and well to the nearest base with room (the game reads them all alike: the grouping only bounds a base's share).
  const centre = (hq: [number, number]) => [hq[0] + 2, hq[1] + 2];
  const give = (p: [number, number], list: 'minerals' | 'wells', max: number, what: string) => {
    const byDistance = [...bases].sort((a, b) => {
      const [ax, ay] = centre(a.hq);
      const [bx, by] = centre(b.hq);
      return Math.abs(ax - p[0]) + Math.abs(ay - p[1]) - (Math.abs(bx - p[0]) + Math.abs(by - p[1]));
    });
    const room = byDistance.find((b) => b[list].length < max);
    if (!room) throw new Error(`Trop de ${what} pour le jeu (${max} par base au plus).`);
    room[list].push(p);
  };
  const seen = new Set<number>();
  for (const m of f.minerals) {
    const p = first(tileOrbit(...m));
    if (!seen.has(key(p)) && seen.add(key(p))) give(p, 'minerals', MAX_MINERALS, 'minerai');
  }
  seen.clear();
  for (const w of f.wells) {
    const p = first(footOrbit(w, 3));
    if (!seen.has(key(p)) && seen.add(key(p))) give(p, 'wells', MAX_WELLS, 'puits');
  }
  const map: MapFile = {
    format: 3,
    id: f.id.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 32) || 'carte-editeur',
    name: f.name.replace(/[<>"&]/g, '').slice(0, 40) || 'Carte de l\'éditeur',
    ...(f.description ? { description: f.description.replace(/[<>"&]/g, '').slice(0, 200) } : {}),
    size: n,
    players: gameCounts(f),
    symmetry,
    biome: PLANETS.includes(f.biome) ? f.biome : 'desert',
    terrain,
    bases: [],
    thumb: '', // drawn at the export (a canvas: the editor's page), never needed by the checks
  };
  // The game puts a 4×4 headquarters in a 5×5 slot, at the slot's corner nearest the minerals (maps.ts hqSlot): the
  // slot is the one whose pick is this map's headquarters, when there is one.
  const all = bases.flatMap((b) => b.minerals);
  map.bases = bases.map((b) => {
    const slot = slotOf(n, all, b.hq);
    if (!slot.found) notes.push(`QG en ${b.hq[0]}, ${b.hq[1]} : décalé d'une tuile par le jeu.`);
    return { ...b, hq: slot.at };
  });
  // Per seat: the race imposed, the starting resources and what is forbidden, when not the game's defaults.
  const seats = f.players.map((p) => ({
    ...(p.race ? { race: p.race } : {}),
    ...(p.minerals !== START.minerals ? { minerals: Math.max(0, Math.round(p.minerals)) } : {}),
    ...(p.energy !== START.energy ? { energy: Math.max(0, Math.round(p.energy)) } : {}),
    ...(p.forbid.length ? { forbid: [...new Set(p.forbid)] } : {}),
    ...(p.team === undefined ? {} : { team: p.team }),
  }));
  if (seats.some((s) => Object.keys(s).length)) map.seats = seats;
  if (f.units.length) map.units = f.units.map((u) => ({ type: u.type, owner: u.owner, at: u.at }));
  if (f.decor.length) notes.push('Pas encore lu par le jeu : le décor posé à la main.');
  if (f.triggers?.triggers.length) map.triggers = structuredClone(f.triggers);
  // Before the shapes: a notch among them is there only with the stones that fill it (maps.ts buildMap).
  const big = bigStones(f);
  if (big) Object.assign(map, { rocks: structuredClone(big.rocks), ...(big.stones.length ? { stones: structuredClone(big.stones) } : {}) });
  else if (f.big) notes.push('Gros rochers retirés : le terrain, une base ou la planète a changé depuis leur pose.');
  // The shapes the map was read from, while they still draw this relief: a file read in and written out unchanged
  // is never refused for the rectangles rebuilt from its tiles (Codex 22/12: 600 shapes in, 601 out).
  if (f.shapes && sameRelief(map, f.shapes)) map.terrain = structuredClone(f.shapes);
  if (f.border) {
    map.border = structuredClone(f.border);
    const kept = map.border.decor?.filter(([type]) => BORDER_PIECES[map.biome]?.includes(type));
    if (kept && kept.length < map.border.decor!.length) {
      notes.push(`Bordure : ${map.border.decor!.length - kept.length} pièce(s) d'une autre planète laissée(s) de côté.`);
      map.border.decor = kept;
    }
  }
  if (map.terrain.length > MAX_SHAPES) throw new Error(`Relief trop morcelé pour le jeu : ${map.terrain.length} formes (${MAX_SHAPES} au plus).`);
  return { map, notes };
}

/** Stands for the border's scenery while the rest is written: no text of a map may hold a « < » (toGameFile, mapcheck.ts). */
const PIECES_HERE = '<pieces>';

/**
 * The exact text of a game file (format 3, its picture drawn in) the game imports, read back as the game reads it: written once, the text checked is
 * the text saved (Codex, 2026-11-26: the compact text was checked, an indented one saved, and refused at the import
 * when the indentation took it past the size bound). Throws why the game would refuse it.
 */
export function gameText(map: MapFile): string {
  // The border's scenery on one line: a number a line, its hundreds of pieces would take the file past the game's bound.
  const pieces = map.border?.decor;
  const write = (indent: number) => JSON.stringify(map, (_, v) => (pieces && v === pieces ? PIECES_HERE : v), indent).replace(JSON.stringify(PIECES_HERE), () => JSON.stringify(pieces));
  const open = write(1);
  const text = open.length > MAP_MAX_CHARS ? write(0) : open; // (the largest maps: without indentation)
  const checked = parseMapText(text);
  if (typeof checked === 'string') throw new Error(checked);
  return text;
}

/** Mineral fields a base should have (the balancer, 2026-11-26: 10 fields of 2,500). */
export const SITE_MINERALS = 10;
/** One base of the map, start or free, with the minerals nearest it. */
interface MineralSite {
  /** « Joueur 2 », « Base 1 ». */
  name: string;
  /** Its headquarters' tile (4 × 4). */
  at: [number, number];
  /** Minerals nearer this base than any other. */
  count: number;
  /** Indexes in `f.minerals` of those nearer its headquarters than the game allows (HQ_MINERAL_GAP). */
  tooClose: number[];
}
/**
 * The map's bases and the minerals each one gets: a mineral goes to the base whose centre is nearest, as `toGameFile`
 * gives them; one nearer a headquarters than the game lets a headquarters stand (sim/buildings.ts nearMinerals) is
 * counted too close, whichever base it goes to.
 */
export function mineralSites(f: MapFile2): MineralSite[] {
  const sites: MineralSite[] = [
    ...f.players.map((p, i) => ({ name: `Joueur ${i + 1}`, at: p.start, count: 0, tooClose: [] as number[] })),
    ...f.bases.map((b, i) => ({ name: `Base ${i + 1}`, at: b, count: 0, tooClose: [] as number[] })),
  ];
  const d = (s: MineralSite, [x, y]: [number, number]) => Math.abs(s.at[0] + 2 - x) + Math.abs(s.at[1] + 2 - y);
  f.minerals.forEach((m, i) => {
    if (!sites.length) return;
    sites.reduce((a, s) => (d(s, m) < d(a, m) ? s : a)).count++;
    for (const s of sites) {
      const gap = Math.max(Math.max(s.at[0] - m[0], m[0] - (s.at[0] + 3), 0), Math.max(s.at[1] - m[1], m[1] - (s.at[1] + 3), 0));
      if (gap < HQ_MINERAL_GAP) s.tooClose.push(i);
    }
  });
  return sites;
}
