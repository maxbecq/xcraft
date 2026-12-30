import { type Faction, HQ_MINERAL_GAP } from './data';
import { DA, DA_MAPS } from './da';
import { IMPORTED, MAX_MAP_ID, mapPrint, parseMap } from './mapcheck';
import type { Triggers } from './sim/triggers';
import { type Border, type DecorKind, diagonal, type Dir, type GameMap, RAMP_DIRS, RAMP_LENGTH, type RampDir, RAMP_STEP, type Street, SUB, rampTiles, type Tiers, tiersTiles, turnDir, turnFootprint, turnTile } from './map';

/**
 * Maps are files: one JSON per map in src/maps/ (see src/maps/README.md). They are bundled at build time
 * (dropping a file in the folder is enough), not served on their own.
 */
export interface MapFile {
  /** 3 since 0.9.245, the picture made a part of the file (formats 1 and 2 are refused; 2 is the editor's own). */
  format: 3;
  id: string;
  name: string;
  description?: string;
  /** Side of the (square) map, in tiles. */
  size: number;
  /** Player counts the map is made for. */
  players: number[];
  /**
   * How player 0's part is copied for the others: 180° (two parts), quarter turns (four), 'auto' (two parts for two
   * players, four beyond), or 'mirror' (two players: player 2's part is player 1's reflected across the anti-diagonal,
   * from top right to bottom left).
   */
  symmetry: 'rot180' | 'rot90' | 'auto' | 'mirror';
  /** Points near which ragged edges stay straight (default: both ends of every ramp). */
  calm?: [number, number][];
  /** The planet it is played on (render/biome.ts BIOMES id): the map gives it, as a tileset does. */
  biome: string;
  /** The border round the map, drawn as it is written (map.ts Border): for the eye only. */
  border?: Border;
  terrain: Shape[];
  /** Streets painted on the ground (player 1's part, turned like the terrain). For the eye only. */
  streets?: Street[];
  /** Scenery the planet draws where the map puts it (player 1's part, turned like the terrain): for the eye only. */
  decor?: DecorPiece[];
  /** The tiles under the scenery's big stones (player 1's part, turned like the terrain), written by tools/maps/rochers.mjs.
   * On the map's own planet only. `rocks4`: the same for four parts, on an `auto` map (its scenery is not the same). */
  rocks?: [number, number][];
  rocks4?: [number, number][];
  /** The tiles a parapet stands on (player 1's part, turned like the terrain), written by tools/maps/parapets.mjs: walked on,
   * never built on. On the map's own planet only: another draws none. */
  unbuilt?: [number, number][];
  /** Big stones the map stands itself, against its cliffs, as [kind, x, y, turn, size] (player 1's part, turned like the
   * terrain): laid out by tools/maps/rochers.mjs --ajoute, their tiles in `rocks`. `stones4`: for four parts, as `rocks4`. */
  stones?: StoneSpot[];
  stones4?: StoneSpot[];
  bases: BaseSpot[];
  /** Rules per seat, player 1 first (a scenario, a campaign): unset, a seat plays as the menu says. */
  seats?: SeatRules[];
  /** Units and buildings there from the start, where they stand on the whole map (not turned). */
  units?: PlacedUnit[];
  /** Regions, variables and triggers the match runs (sim/scenario.ts), on the whole map (not turned). */
  triggers?: Triggers;
  /** The map picker's picture of it, a PNG as a data URL, drawn when the file is written (mappicker.ts drawMapThumb):
   * the menu never builds a map to show it. '' only in a replay's copy and the editor's checks, which never show it. */
  thumb: string;
}

export type StoneSpot = [kind: string, x: number, y: number, yaw: number, size: number];

export interface SeatRules {
  /** The race this seat plays, whatever was picked. */
  race?: Faction;
  /** Starting minerals and energy (default: the rules' start). */
  minerals?: number;
  energy?: number;
  /** Units, buildings and research this seat may not have (DEFS ids). */
  forbid?: string[];
  /** The team this seat plays in (0 to 7), whatever was picked: seats of one team share their sight and never fight. */
  team?: number;
}

export interface PlacedUnit {
  type: string;
  /** A seat (0 is player 1), or -1: neutral. A seat not playing this match leaves its units out. */
  owner: number;
  /** A unit's tile, a building's top-left tile. */
  at: [number, number];
}

type Area =
  | { shape: 'octagon'; at: [number, number]; half: number; cut: number; ragged?: number }
  | { shape: 'rect'; from: [number, number]; to: [number, number] }
  | { shape: 'circle'; at: [number, number]; r: number }
  /** A diagonal band: tiles where |x + y·diag − offset| ≤ half (diag 1 or −1). */
  | { shape: 'band'; diag: 1 | -1; offset: number; half: number }
  /** Tiles whose centre lies inside this outline (any shape: an island's broken coast, a natural arch). */
  | { shape: 'polygon'; points: [number, number][] };

/** `biome`: the shape only exists on that planet. `part`: only in that part (its quarter turns from player 1's), the
 * part's own break in the symmetry; mapplay.ts refuses it if the parts are then no longer alike on foot. */
export type Shape = (
  /** `notch`: cut for the big stones, which fill it: there only with them (`rocks`), on the map's own planet. */
  | (Area & { level: number; notch?: boolean; chasm?: undefined; fill?: undefined })
  /** `block`: the chasm is a block of buildings (drawn standing on it); `void`: it has no floor, where the planet's chasms
   * have land or a forest down in them (Biome.chasm); both for the eye only. */
  | (Area & { chasm: true; block?: boolean; void?: boolean; level?: undefined; fill?: undefined })
  /** `arch`: the filled tiles are a natural arch (drawn thin over the void, its vault below); for the eye only. */
  | (Area & { fill: true; arch?: boolean; level?: undefined; chasm?: undefined })
  | { shape: 'ramp'; at: [number, number]; up: RampDir; width: number; level: number }
  /** A quarter of tiers between two ramps in biais listed before it, on ground at `level` (map.ts Tiers). */
  | { shape: 'tiers'; at: [number, number]; up: Dir; level: number }
) & { biome?: string; part?: number };

/**
 * A piece of scenery, for the eye only (never in the way, never seen by the simulation). `at` a point (tile units);
 * `to` the other corner of an area (overflow: shallow water over the floor; islet: a tiled block in a basin; canal: a
 * narrow basin between two curbs, along a cliff's foot); tunnel: an opening in a cliff's face at `at`, `dir` into it;
 * `dir` the way it faces or flows (arch, gate: across the way through; fall, cascade: downstream); `size` how big
 * (1 by default); plants: at a wall's foot, its edge left in steps as the map has it; planting: the same, the edge drawn straight; `flower` them in flower: water lilies (on water) or irises; `part` only in that part, as a shape's.
 */
export interface DecorPiece {
  kind: DecorKind;
  at: [number, number];
  to?: [number, number];
  dir?: Dir;
  size?: number;
  flower?: 'lotus' | 'iris';
  part?: number;
}

export interface BaseSpot {
  name?: string;
  /** A players' starting spot (one to four: the file's order gives each its number, maps.ts placeOf). */
  start?: boolean;
  /** Top-left tile of the headquarters (5×5). */
  hq: [number, number];
  /** Where the first workers stand (default: east of the headquarters). */
  workers?: [number, number];
  minerals: [number, number][];
  /** Top-left tiles of energy wells (3×3). */
  wells: [number, number][];
}

/** Which corner each player starts in, as quarter turns from the top-left: 1 v 1 stays across the map. */
export const CORNERS = [0, 2, 1, 3];

const FILES = import.meta.glob<MapFile>('/src/maps/*.json', { eager: true, import: 'default' });

/** The original map: a replay from before the map files, or whose map is lost, plays on it. */
export const FIRST_MAP = 'origine';
/** The map when none is picked (the user, 26/12: « Origine remastered devient la carte par défaut »). */
export const DEFAULT_MAP = 'origine-remastered';
/** The first four maps, replaced by their remastered twins (the user, 26/12: « Seules les versions remastered subsistent »):
 * never offered nor played any more, their files kept for the replays recorded on them. */
const RETIRED: Record<string, string> = { origine: DEFAULT_MAP, carrefour: 'carrefour-remastered', 'l-anneau': 'l-anneau-remastered', 'le-col': 'le-col-remastered' };

/** Every valid map, by id, the retired ones too: the default map first, then by name. offeredMaps for those to show. */
export const MAPS: Record<string, MapFile> = Object.fromEntries(
  Object.values(FILES)
    .filter((m) => {
      const ok = m.format === 3 && !!m.thumb && !!m.id && typeof m.biome === 'string' && m.size > 0 && m.players?.length > 0 && m.bases?.some((b) => b.start);
      if (!ok) console.warn(`Carte ignorée (format inconnu ou incomplet) : ${m.id ?? '?'}`);
      return ok;
    })
    .sort((a, b) => (a.id === DEFAULT_MAP ? -1 : b.id === DEFAULT_MAP ? 1 : a.name.localeCompare(b.name, 'fr')))
    .map((m) => [m.id, m]),
);
/** The maps a player may pick: all but the retired ones, and the art direction trial's own maps without its key (da.ts). */
export const offeredMaps = (): MapFile[] => Object.values(MAPS).filter((m) => !Object.hasOwn(RETIRED, m.id) && (DA || !DA_MAPS.includes(m.id)));

/** Where an imported map is kept in this browser: one entry per map, its checked JSON. */
const STORE = 'xcraft.carte:';
/** Most imported maps kept. */
export const MAX_IMPORTED = 20;
/** Friends' maps, kept apart (their own entries, their own list, oldest first): never counted in the player's imports. */
const FRIEND = 'xcraft.ami:';
const FRIEND_LIST = 'xcraft.amis';
/** Most friends' maps kept: a new one past this replaces the oldest. */
export const MAX_FRIEND_MAPS = 5;
/** The player's own imports kept (ids), and the friends' maps kept, oldest first. */
const own = new Set<string>();
const friends: string[] = [];
/** The ids of the maps the player imported and keeps (MAX_IMPORTED at most), friends' and replays' left out. */
export const ownImports = (): string[] => [...own];

/** Whether a map came from outside the game (an import, a friend's, a replay's). */
export const isImported = (def: MapFile) => def.id.startsWith(IMPORTED);

/** Maps imported earlier in this browser, checked again (storage can be edited) and listed after the game's own. */
function loadImported(): void {
  try {
    // A map of a format the game no longer reads (before format 3) goes from storage: never listed, it could not be
    // deleted from the menu. Any other refusal only skips it (a check made stricter by mistake loses nothing), a later
    // format too (this page may be an older build, kept in a cache, than the one that stored it).
    const forget = (key: string, text: string | null) => {
      try {
        if (JSON.parse(text ?? '').format < 3) localStorage.removeItem(key);
      } catch {
        // not JSON: left as it is
      }
    };
    for (const key of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)) {
      if (!key.startsWith(STORE)) continue;
      const def = parseMap(localStorage.getItem(key) ?? '');
      if (typeof def === 'string' || !isImported(def)) {
        console.warn(`Carte importée illisible, ignorée : ${key}`);
        forget(key, localStorage.getItem(key));
      } else {
        MAPS[def.id] = def;
        own.add(def.id);
      }
    }
    const list: unknown = JSON.parse(localStorage.getItem(FRIEND_LIST) ?? '[]');
    for (const id of Array.isArray(list) ? list.slice(-MAX_FRIEND_MAPS) : []) {
      const def = typeof id === 'string' ? parseMap(localStorage.getItem(FRIEND + id) ?? '') : '';
      if (typeof def === 'string' && typeof id === 'string') forget(FRIEND + id, localStorage.getItem(FRIEND + id));
      if (typeof def === 'string' || def.id !== id || own.has(id)) continue;
      MAPS[id] = def;
      friends.push(id);
    }
  } catch {
    // no storage (private window, node): none imported
  }
}
loadImported();

/** A checked map made playable for this page (a replay's, a friend's on its way); `keep` also stores it for later pages. False if storage refused it. */
export function addMap(def: MapFile, keep = false): boolean {
  // Kept first, listed after: a map the storage refused would be offered, then lost at the match's page (Origine instead).
  if (keep) {
    try {
      localStorage.setItem(STORE + def.id, JSON.stringify(def));
    } catch {
      return false;
    }
    own.add(def.id);
  }
  MAPS[def.id] = def;
  return true;
}

/**
 * A friend's imported map, checked, kept for the match's page: under its own id, or, when this browser already has
 * another map of that id, beside it under the id with its print added (the player's own is never overwritten). The
 * id to play it under here, or null if storage refused it.
 */
export function receiveMap(def: MapFile): string | null {
  const print = mapPrint(def);
  const same = (id: string) => Object.hasOwn(MAPS, id) && mapPrint(MAPS[id]) === print;
  if (same(def.id)) return def.id;
  // An id free for it: none of the player's own, nor of the game, nor another map, unless an older friend's copy of
  // that id (replaced). Within MAX_MAP_ID, as a waiting room takes it (net.ts lobbyOk): the base shortened, never the print.
  const free = (id: string) => !own.has(id) && (!Object.hasOwn(MAPS, id) || same(id) || friends.includes(id));
  const base = def.id.slice(0, MAX_MAP_ID - 9);
  let id = def.id;
  for (let k = 0; !free(id); k++) id = `${base}-${print.slice(0, 6)}${k ? k : ''}`;
  if (same(id)) return id;
  // Kept apart from the player's imports, MAX_FRIEND_MAPS at most: the oldest goes (a hostile host cannot fill storage).
  const list = friends.filter((f) => f !== id);
  const gone: string[] = [];
  while (list.length >= MAX_FRIEND_MAPS) gone.push(list.shift()!);
  list.push(id);
  const copy = { ...def, id };
  // Read back on the match's page as stored: a map just under the limit may pass it once its id is suffixed, and the
  // guest then played Origine while the host played this one (Codex, 2026-11-26). Refused here, the lobby says so.
  if (typeof parseMap(JSON.stringify(copy)) === 'string') return null;
  // Written first, then listed: if storage refuses, the page and storage stay as they were (the transfer may be retried).
  let had: string | null = null;
  try {
    had = localStorage.getItem(FRIEND + id);
    localStorage.setItem(FRIEND + id, JSON.stringify(copy));
    localStorage.setItem(FRIEND_LIST, JSON.stringify(list));
  } catch {
    try {
      if (had === null) localStorage.removeItem(FRIEND + id);
      else localStorage.setItem(FRIEND + id, had);
    } catch {
      // nothing more to undo
    }
    return null;
  }
  for (const g of gone) forget(g);
  friends.splice(0, friends.length, ...list);
  MAPS[id] = copy;
  return id;
}

/** A friend's map gone from the page and from storage (the list is written by the caller). */
function forget(id: string): void {
  if (!own.has(id)) delete MAPS[id];
  try {
    localStorage.removeItem(FRIEND + id);
  } catch {
    // nothing kept
  }
}

/** Forgets an imported map, here and in storage. */
export function removeMap(id: string): void {
  if (!id.startsWith(IMPORTED)) return;
  delete MAPS[id];
  own.delete(id);
  const at = friends.indexOf(id);
  if (at >= 0) friends.splice(at, 1);
  try {
    localStorage.removeItem(STORE + id);
    if (at >= 0) {
      localStorage.removeItem(FRIEND + id);
      localStorage.setItem(FRIEND_LIST, JSON.stringify(friends));
    }
  } catch {
    // nothing kept
  }
}

/** The main buildings' size (the balancer, 2026-11-22: 4x4, in the 5x5 slots the map files keep). */
const HQ_SIZE = 4;

/**
 * Where a main building goes in a map file's 5x5 slot: of the corners a 4x4 may take, the one nearest the file's
 * minerals (tile to tile) that is still HQ_MINERAL_GAP away, so the miners' trips stay as short as they were (none that far:
 * the farthest), the slot's own corner first on a tie; chosen in the file's frame, then turned like the rest, so the
 * same from every corner of the map.
 */
export function hqSlot(def: MapFile, [tx, ty]: [number, number]): [number, number] {
  const minerals = def.bases.flatMap((b) => b.minerals);
  const corners: { at: [number, number]; d: number }[] = [];
  for (let oy = 0; oy <= 5 - HQ_SIZE; oy++) {
    for (let ox = 0; ox <= 5 - HQ_SIZE; ox++) {
      let d = Infinity;
      for (const [mx, my] of minerals) d = Math.min(d, Math.max(Math.max(tx + ox - mx, mx - (tx + ox + HQ_SIZE - 1), 0), Math.max(ty + oy - my, my - (ty + oy + HQ_SIZE - 1), 0)));
      corners.push({ at: [tx + ox, ty + oy], d });
    }
  }
  const fit = corners.filter((c) => c.d >= HQ_MINERAL_GAP);
  return (fit.length ? fit.reduce((a, c) => (c.d < a.d ? c : a)) : corners.reduce((a, c) => (c.d > a.d ? c : a))).at;
}

/** The map with this id, a retired one too, or the default map (said in the console when an id was given: a network game checks it first). */
export function mapFile(id: string | null | undefined): MapFile {
  // Own ids only: a name like `constructor` is not a map.
  const known = !!id && Object.hasOwn(MAPS, id);
  if (id && !known) console.warn(`Carte inconnue : ${id}, remplacée par ${DEFAULT_MAP}`);
  return known ? MAPS[id] : MAPS[DEFAULT_MAP];
}

/** The map a new match plays for an id from a link or kept in this browser: a retired one gives its remastered twin. */
export const playedMap = (id: string | null | undefined): MapFile => mapFile(id && Object.hasOwn(RETIRED, id) ? RETIRED[id] : id);

/** Quarter turns that copy player 0's part for `players` players. */
export function turnsOf(def: MapFile, players: number): number[] {
  return def.symmetry === 'rot90' || (def.symmetry === 'auto' && players > 2) ? [0, 1, 2, 3] : [0, 2];
}

/**
 * Where seat `seat` starts among `players`: the part (quarter turns, in CORNERS order) and which of the file's starts.
 * The parts fill first, then the next start of each: with one start per part, seat i is in CORNERS[i] as ever; a
 * two-part map with three starts puts the even seats in one half and the odd ones in the other (3 v 3).
 */
export function placeOf(def: MapFile, players: number, seat: number): { turn: number; k: number } {
  const turns = CORNERS.filter((q) => turnsOf(def, players).includes(q));
  return { turn: turns[seat % turns.length], k: Math.floor(seat / turns.length) };
}

/** The seat starting at start `k` of part `turn` among `players`, or -1 (no one: a free base). */
export function seatAt(def: MapFile, players: number, turn: number, k: number): number {
  const turns = CORNERS.filter((q) => turnsOf(def, players).includes(q));
  const seat = turns.indexOf(turn) < 0 ? -1 : k * turns.length + turns.indexOf(turn);
  return seat >= 0 && seat < players ? seat : -1;
}

/** Is the map's second part player 1's mirrored (symmetry `mirror`) rather than turned? */
export const mirrored = (def: MapFile): boolean => def.symmetry === 'mirror';

/** A point (not a tile: a position in tile units) in part q, as turnTile moves a tile's centre. */
function turnPoint(size: number, x: number, y: number, q: number, mirror: boolean): [number, number] {
  const [rx, ry] = turnTile(size, x - 0.5, y - 0.5, q, mirror);
  return [rx + 0.5, ry + 0.5];
}

function octagon(dx: number, dy: number, half: number, cut: number): boolean {
  return Math.abs(dx) <= half && Math.abs(dy) <= half && Math.abs(dx) + Math.abs(dy) <= 2 * half - cut;
}

/**
 * sin and cos from + − × ÷ alone, which every browser rounds the same (Math.sin need not): the angle brought within
 * a turn, then its series, to well past double precision.
 */
function sine(x: number): number {
  const TURN = 6.283185307179586;
  x -= TURN * Math.round(x / TURN);
  let term = x;
  let sum = x;
  for (let n = 1; n < 14; n++) {
    term *= -(x * x) / (2 * n * (2 * n + 1));
    sum += term;
  }
  return sum;
}
const cosine = (x: number) => sine(x + 1.5707963267948966);

/** The terrain of a map file for `players` players on planet `biome`. */
export function buildMap(def: MapFile, players = 2, biome = ''): GameMap {
  const width = def.size;
  const height = def.size;
  const map: GameMap = {
    width, height, level: new Uint8Array(width * height), ramp: new Array(width * height).fill(null), rampStep: new Uint8Array(width * height),
  };
  const turns = turnsOf(def, players);
  const mirror = mirrored(def);
  const own = !biome || biome === def.biome;
  const four = def.symmetry === 'auto' && turns.length > 2;
  const rocks = own ? (four ? def.rocks4 : def.rocks) : undefined;
  const stones = rocks && (four ? def.stones4 : def.stones);
  const shapes = def.terrain.filter((s) => (!s.biome || s.biome === biome) && (!('notch' in s && s.notch) || !!rocks));
  const calm =
    def.calm ??
    shapes.flatMap((s) => {
      if (s.shape !== 'ramp') return [];
      // Its foot and its top: a ramp in biais is about RAMP_LENGTH corner steps long, `at` the middle of its top row.
      const [dx, dy] = RAMP_STEP[s.up];
      const [ax, ay] = [dx === 0 ? Math.floor(s.width / 2) : 0, dy === 0 ? Math.floor(s.width / 2) : 0];
      return [[s.at[0] + dx + ax, s.at[1] + dy + ay], [s.at[0] - dx * RAMP_LENGTH + ax, s.at[1] - dy * RAMP_LENGTH + ay]] as [number, number][];
    });

  const each = (x: number, y: number, f: (i: number, q: number) => void, part?: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return; // off the grid: never another tile by its index
    for (const q of turns) {
      if (part !== undefined && q !== part) continue;
      const [rx, ry] = turnTile(width, x, y, q, mirror);
      f(ry * width + rx, q);
    }
  };
  const inside = (a: Area, x: number, y: number): boolean => {
    switch (a.shape) {
      case 'octagon': {
        const [cx, cy] = a.at;
        let off = 0;
        if (a.ragged !== undefined && !calm.some(([rx, ry]) => Math.abs(x - rx) + Math.abs(y - ry) < 6)) {
          // sin(3t + φ)·1.1 + sin(7t + 2φ)·0.7 round the angle t of (x, y), without Math.atan2 or Math.sin: the angle
          // taken k times is (cos t + i sin t)^k, from √, × and ÷ alone, which every browser rounds the same.
          const dx = x - cx;
          const dy = y - cy;
          const r = Math.sqrt(dx * dx + dy * dy);
          const [c, s] = r ? [dx / r, dy / r] : [1, 0];
          const times = (k: number) => {
            let [re, im] = [1, 0];
            for (let n = 0; n < k; n++) [re, im] = [re * c - im * s, re * s + im * c];
            return [re, im];
          };
          const [c3, s3] = times(3);
          const [c7, s7] = times(7);
          off = Math.round((s3 * cosine(a.ragged) + c3 * sine(a.ragged)) * 1.1 + (s7 * cosine(2 * a.ragged) + c7 * sine(2 * a.ragged)) * 0.7);
        }
        return octagon(x - cx, y - cy, a.half + off, a.cut);
      }
      case 'rect':
        return x >= a.from[0] && x <= a.to[0] && y >= a.from[1] && y <= a.to[1];
      case 'circle':
        return (x - a.at[0]) * (x - a.at[0]) + (y - a.at[1]) * (y - a.at[1]) <= a.r * a.r;
      case 'band':
        return Math.abs(x + y * a.diag - a.offset) <= a.half;
      case 'polygon': {
        // Even-odd rule on the tile's centre: + − × ÷ and comparisons only, the same in every browser.
        const px = x + 0.5;
        const py = y + 0.5;
        let inPoly = false;
        const p = a.points;
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const [xi, yi] = p[i];
          const [xj, yj] = p[j];
          if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inPoly = !inPoly;
        }
        return inPoly;
      }
    }
  };

  for (const s of shapes) {
    if (s.shape === 'ramp') {
      for (const [tx, ty, k] of rampTiles(s.at, s.up, s.width)) {
        each(tx, ty, (i, q) => {
          map.level[i] = s.level;
          map.ramp[i] = turnDir(s.up, q, mirror);
          map.rampStep[i] = k;
        }, s.part);
      }
      continue;
    }
    if (s.shape === 'tiers') {
      for (const q of turns) {
        const t: Tiers = { at: turnPoint(width, ...s.at, q, mirror), up: turnDir(s.up, q, mirror), level: s.level };
        (map.tiers ??= []).push(t);
        for (const [x, y, c] of tiersTiles(t)) {
          const i = y * width + x;
          if (x < 0 || y < 0 || x >= width || y >= height || map.chasm?.[i] || map.level[i] !== s.level) continue;
          const [lo, hi] = [Math.min(...c), Math.max(...c)];
          const flat = lo === hi && lo % SUB === 0;
          map.level[i] = s.level + (flat ? lo / SUB : 0);
          // Which of the two ramps it leans as: for what only asks « a ramp? ».
          map.ramp[i] = flat ? null : (map.ramp[i] ?? RAMP_DIRS.find((d) => diagonal(d) && RAMP_STEP[d][0] * RAMP_STEP[t.up][0] + RAMP_STEP[d][1] * RAMP_STEP[t.up][1] > 0)!);
          map.rampStep[i] = flat || hi === SUB ? 0 : 1;
          if (!flat) (map.tierLevels ??= new Map()).set(i, c.map((h) => h + s.level * SUB) as typeof c);
        }
      }
      continue;
    }
    if (s.chasm) map.chasm ??= new Uint8Array(width * height);
    if (s.fill && s.arch) map.arch ??= new Uint8Array(width * height);
    if (s.chasm && s.block) map.block ??= new Uint8Array(width * height);
    if (s.chasm && s.void) map.bottomless ??= new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      // A polygon all above or all below this row crosses none of it (Les Ponts' many took 0.15 s of the loading).
      if (s.shape === 'polygon' && s.points.every((p) => p[1] > y + 0.5 === s.points[0][1] > y + 0.5)) continue;
      for (let x = 0; x < width; x++) {
        if (!inside(s, x, y)) continue;
        each(x, y, (i) => {
          if (s.chasm) {
            map.chasm![i] = 1;
            if (map.block) map.block[i] = s.block ? 1 : 0;
            if (map.bottomless) map.bottomless[i] = s.void ? 1 : 0;
          } else if (s.fill) {
            const overVoid = !!map.chasm?.[i];
            if (map.chasm) map.chasm[i] = 0;
            if (map.block) map.block[i] = 0;
            if (map.bottomless) map.bottomless[i] = 0;
            if (s.arch) map.arch![i] ||= overVoid ? 1 : 0; // only the span over the void: an arch's ends on the rim stay plain ground
            else if (map.arch) map.arch[i] = 0; // an island painted over an arch's root is island
          } else {
            map.level[i] = s.level;
            map.ramp[i] = null;
            map.rampStep[i] = 0;
          }
        }, s.part);
      }
    }
  }
  if (stones?.length) map.stones = stones.map(([type, x, z, yaw, size]) => ({ type, x, z, yaw, size }));
  if (rocks?.length) {
    map.rocks = new Uint8Array(width * height);
    for (const [x, y] of rocks) each(x, y, (i) => (map.rocks![i] = 1));
  }
  if (own && def.unbuilt?.length) {
    map.unbuilt = new Uint8Array(width * height);
    for (const [x, y] of def.unbuilt) each(x, y, (i) => (map.unbuilt![i] = 1));
  }
  // Streets: player 1's, and each turned copy.
  if (def.streets) {
    map.streets = turns.flatMap((q) => def.streets!.map((s) => ({ width: s.width, points: s.points.map(([x, y]) => turnPoint(width, x, y, q, mirror)) })));
  }
  if (def.decor) {
    map.decor = turns.flatMap((q) => def.decor!.filter((d) => d.part === undefined || d.part === q).map((d) => {
      const dir = d.dir && turnDir(d.dir, q, mirror);
      const at = turnPoint(width, ...d.at, q, mirror);
      // An area's corners turned: kept as the box they span (tile corners, so the far one is a tile further).
      // A path's are its line's two ends, in their order.
      const line = d.kind === 'path' && d.to ? turnPoint(width, ...d.to, q, mirror) : undefined;
      const to = line ? undefined : d.to && turnPoint(width, d.to[0] + 1, d.to[1] + 1, q, mirror);
      return {
        kind: d.kind, size: d.size ?? 1,
        at: to ? [Math.min(at[0], to[0]), Math.min(at[1], to[1])] as [number, number] : at,
        ...(to ? { to: [Math.max(at[0], to[0]), Math.max(at[1], to[1])] as [number, number] } : {}),
        ...(line ? { to: line } : {}),
        ...(dir ? { dir } : {}),
        ...(d.flower ? { flower: d.flower } : {}),
      };
    }))
      // A piece in the very middle turns onto itself: drawn once.
      .filter((d, i, all) => all.findIndex((o) => JSON.stringify(o) === JSON.stringify(d)) === i);
  }
  // A base in the very middle turns onto itself: one spot, shared by everyone (turn -1).
  // Matched by the file's 5x5 slot, before the 4x4 corner is picked: a shared middle slot turned stays one site.
  // Or by the 4x4 headquarters' own spot: on a mirrored map's axis it reflects onto itself, its 5x5 slot a tile off.
  map.sites = [];
  const slots: [number, number][] = [];
  const starts = def.bases.filter((b) => b.start);
  for (const turn of turns) {
    for (const b of def.bases) {
      const slot = turnFootprint(width, ...b.hq, 5, turn, mirror);
      const hq = turnFootprint(width, ...hqSlot(def, b.hq), HQ_SIZE, turn, mirror);
      const at = slots.findIndex((s, i) => (s[0] === slot[0] && s[1] === slot[1]) || (map.sites![i].hq[0] === hq[0] && map.sites![i].hq[1] === hq[1]));
      if (at >= 0) map.sites[at].turn = -1;
      else {
        slots.push(slot);
        map.sites.push({ hq, turn, start: !!b.start, k: Math.max(0, starts.indexOf(b)) });
      }
    }
  }
  map.fields = turns.flatMap((turn) => def.bases.flatMap((b) => [
    ...b.minerals.map(([x, y]): [number, number, number] => [...turnFootprint(width, x, y, 1, turn, mirror), 1]),
    ...b.wells.map(([x, y]): [number, number, number] => [...turnFootprint(width, x, y, 3, turn, mirror), 3]),
  ]));
  // The sanctuary planet's scenery (render/biome.ts `sanctuaire`, special: always its own) stands its great gateways.
  if (def.biome === 'sanctuaire') map.sanctuary = true;
  if (def.border) map.border = def.border;
  map.id = def.id;
  return map;
}
