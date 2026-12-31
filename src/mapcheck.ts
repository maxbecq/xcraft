import { type Border, borderOf, DECOR_KINDS, type DecorKind, type Dir, MAX_LEVEL, RAMP_DIRS, type RampDir, STONE_KINDS, type Street, rampTiles, turnDir } from './map';
import { DEFS, depthOf, FACTIONS, type Faction, typesNow } from './data';
import { readPieces } from './borderpieces';
import type { BaseSpot, DecorPiece, MapFile, PlacedUnit, SeatRules, Shape, StoneSpot } from './maps';
import { readTriggers, triggerProblems, type Triggers } from './sim/triggers';

/**
 * A map from outside the game (a file the player imports, a friend's map over the network, the one a replay carries):
 * untrusted data, checked field by field and copied, only what the format knows, before anything builds it. The
 * reason in French when it is refused.
 */

/** Largest map file taken, in characters (the game's own are 25 to 80 KB, their picture 25 to 60 KB of it). */
export const MAP_MAX_CHARS = 160 * 1024;
/** Largest picture (`thumb`), in characters: the game's own 192 px pictures are 60 KB at most. */
const MAX_THUMB = 120 * 1024;
/** A map picture's largest side, in pixels (the game draws them 192 wide). */
const MAX_THUMB_PX = 512;

/** A PNG data URL's width and height, read in its header (signature, then the IHDR chunk: 24 bytes, 32 base64 characters), or none. */
export function pngSize(url: string): [number, number] | undefined {
  try {
    const b = atob(url.slice(url.indexOf(',') + 1).slice(0, 32));
    if (b.length < 24 || b.slice(0, 8) !== '\x89PNG\r\n\x1a\n' || b.slice(12, 16) !== 'IHDR') return undefined;
    const u32 = (i: number) => ((b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3)) >>> 0;
    return [u32(16), u32(20)];
  } catch {
    return undefined;
  }
}
/** The planets a map may name (render/biome.ts BIOMES; a test keeps the two lists the same). */
export const PLANETS = ['desert', 'lune', 'alien', 'glace', 'volcan', 'asteroides', 'villenuit', 'ville', 'sanctuaire', 'violet', 'bains'];
const MIN_SIZE = 32;
const MAX_SIZE = 160;
/** 600 (300 until 2026-12-07): the Grand Sanctuaire through the editor, its relief in 557 rectangles, with room left. */
const MAX_SHAPES = 600;
const MAX_POINTS = 256;
/**
 * What building the map costs, bounded where the 300 shapes there were bounded it (Fable, 2026-12-07): each tile is
 * tested against each polygon point and each other shape (a polygon counts its points, any other shape 1). Its worst,
 * 300 polygons of 256 points in zigzag over a 160 × 160 map, takes 15 s to 88 s in node: the same polygons run about
 * five times slower in some builds than in others (with a ragged octagon among them, say; cause not found, perhaps
 * how the engine compiles maps.ts `inside`). A lower cost bound would cut it in proportion (half: 8 to 44 s).
 * A ragged octagon tests each tile against each calm point too (the file's, else 2 a ramp: maps.ts buildMap), at most
 * 150 × 300 of them with 300 shapes; now 300 octagons × 150 points too, slower than any such map of then (8.9 s
 * against 4.5 s, octagons over the whole map), though far under the worst above: each octagon's own sums count too.
 */
const MAX_TERRAIN_COST = 300 * MAX_POINTS;
const MAX_RAGGED = 300;
const MAX_RAGGED_CALM = 150 * 300;
const MAX_BASES = 16;
const MAX_MINERALS = 32;
const MAX_WELLS = 4;
const MAX_CALM = 64;
const MAX_STREETS = 64;
const MAX_ROCKS = 4096;
/** Pieces of scenery at most (each is drawn in every part), and big stones. */
const MAX_DECOR = 200;
/** Players a map may take (a 4 v 4: maps.ts placeOf). */
const MAX_SEATS = 8;
/** Start bases in player 0's part (several per part: eight players on a two-part map). */
const MAX_STARTS = 4;
/** Starting minerals or energy a map may give a seat. */
const MAX_START = 100_000;
const MAX_FORBID = 300;
const MAX_UNITS = 200;
/** Prefix of an imported map's id: never the id of one of the game's own. */
export const IMPORTED = 'import-';
/** Longest map id, once kept (imported prefix, a friend's copy's suffix): the one bound the waiting room (net.ts) takes too. */
export const MAX_MAP_ID = 40;

class Refused extends Error {}
const refuse = (why: string): never => {
  throw new Refused(why);
};
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A whole number in [lo, hi]. */
function int(v: unknown, lo: number, hi: number, what: string): number {
  if (!Number.isInteger(v) || (v as number) < lo || (v as number) > hi) refuse(`${what} : un nombre entier de ${lo} à ${hi} est attendu.`);
  return v as number;
}
/** A number (fractions allowed: polygon points, octagon centres) in [lo, hi]. */
function num(v: unknown, lo: number, hi: number, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) refuse(`${what} : un nombre de ${lo} à ${hi} est attendu.`);
  return v as number;
}
function text(v: unknown, max: number, what: string): string {
  // Shown in the menus' markup (a card's title attribute too): none of the characters that could open a tag or an attribute.
  if (typeof v !== 'string' || v.length > max || /[<>"&]/.test(v)) refuse(`${what} : un texte de ${max} caractères au plus, sans < > " ni &, est attendu.`);
  return v as string;
}
function list(v: unknown, max: number, what: string, min = 0): unknown[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) refuse(`${what} : une liste de ${min} à ${max} éléments est attendue.`);
  return v as unknown[];
}
function only(o: Record<string, unknown>, keys: string[], what: string): void {
  const extra = Object.keys(o).find((k) => !keys.includes(k));
  if (extra !== undefined) refuse(`${what} : champ inconnu « ${extra.slice(0, 30)} ».`);
}
/** A tile [x, y] inside the map (a footprint of `foot` tiles must fit). */
function tile(v: unknown, size: number, what: string, foot = 1, depth = foot): [number, number] {
  const p = list(v, 2, what, 2);
  return [int(p[0], 0, size - foot, `${what} (x)`), int(p[1], 0, size - depth, `${what} (y)`)];
}
/** A point [x, y] within the map's square (fractions allowed). */
function point(v: unknown, size: number, what: string): [number, number] {
  const p = list(v, 2, what, 2);
  return [num(p[0], 0, size, `${what} (x)`), num(p[1], 0, size, `${what} (y)`)];
}

/** A big stone the map stands: [kind, x, y, turn, size]. */
function stone(v: unknown, size: number, what: string): StoneSpot {
  const p = list(v, 5, what, 5);
  if (!STONE_KINDS.includes(p[0] as string)) refuse(`${what} : sorte inconnue (${STONE_KINDS.join(', ')}).`);
  return [p[0] as string, num(p[1], 0, size, `${what} (x)`), num(p[2], 0, size, `${what} (y)`), num(p[3], -7, 7, `${what} (tour)`), num(p[4], 0.2, 3, `${what} (taille)`)];
}

/** An optional true/false field, copied only when given. */
function flag(v: Record<string, unknown>, k: string, what: string): Record<string, boolean> {
  if (v[k] === undefined) return {};
  if (typeof v[k] !== 'boolean') refuse(`${what} : « ${k} » vaut true ou false.`);
  return { [k]: v[k] as boolean };
}

function shape(v: unknown, size: number, n: number): Shape {
  const what = `Forme ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  const biome = v.biome === undefined ? undefined : PLANETS.includes(v.biome as string) ? (v.biome as string) : refuse(`${what} : planète inconnue.`);
  const tail = { ...(biome ? { biome } : {}), ...(v.part === undefined ? {} : { part: int(v.part, 0, 3, `${what}, part`) }) };
  if (v.shape === 'ramp') {
    if (v.part !== undefined) refuse(`${what} : une rampe est dans toutes les parts (« part » refusé).`);
    only(v, ['shape', 'at', 'up', 'width', 'level', 'biome'], what);
    if (!RAMP_DIRS.includes(v.up as RampDir)) refuse(`${what} : « up » vaut N, E, S, W, ou NE, SE, SW, NW pour une rampe en biais.`);
    const ramp = { shape: 'ramp' as const, at: tile(v.at, size, `${what}, at`), up: v.up as RampDir, width: int(v.width, 1, 12, `${what}, width`), level: int(v.level, 0, MAX_LEVEL - 1, `${what}, level`), ...tail };
    // Every tile it covers on the map (maps.ts buildMap paints them all), not its anchor only.
    for (const [x, y] of rampTiles(ramp.at, ramp.up, ramp.width)) {
      if (x < 0 || y < 0 || x >= size || y >= size) refuse(`${what} : la rampe sort de la carte.`);
    }
    return ramp;
  }
  if (v.shape === 'tiers') {
    if (v.part !== undefined) refuse(`${what} : des gradins sont dans toutes les parts (« part » refusé).`);
    only(v, ['shape', 'at', 'up', 'level', 'biome'], what);
    if (!['N', 'E', 'S', 'W'].includes(v.up as string)) refuse(`${what} : « up » vaut N, E, S ou W.`);
    return { shape: 'tiers' as const, at: point(v.at, size, `${what}, at`), up: v.up as Dir, level: int(v.level, 0, MAX_LEVEL - 1, `${what}, level`), ...tail };
  }
  // Every other shape is an area that raises the ground, digs a chasm or fills one.
  const kinds = ['level', 'chasm', 'fill'].filter((k) => v[k] !== undefined);
  if (kinds.length !== 1) refuse(`${what} : il faut exactement un de « level », « chasm » ou « fill ».`);
  const effect =
    kinds[0] === 'level' ? { level: int(v.level, 0, MAX_LEVEL, `${what}, level`), ...flag(v, 'notch', what) }
    : kinds[0] === 'chasm' ? (v.chasm === true ? { chasm: true as const, ...flag(v, 'block', what), ...flag(v, 'void', what) } : refuse(`${what} : « chasm » vaut true.`))
    : v.fill === true ? { fill: true as const, ...flag(v, 'arch', what) }
    : refuse(`${what} : « fill » vaut true.`);
  const common = ['shape', 'level', 'chasm', 'fill', 'biome', 'part', ...(kinds[0] === 'fill' ? ['arch'] : kinds[0] === 'chasm' ? ['block', 'void'] : ['notch'])];
  let area;
  switch (v.shape) {
    case 'octagon':
      only(v, [...common, 'at', 'half', 'cut', 'ragged'], what);
      area = { shape: 'octagon' as const, at: point(v.at, size, `${what}, at`), half: num(v.half, 0, size, `${what}, half`), cut: num(v.cut, 0, size, `${what}, cut`), ...(v.ragged === undefined ? {} : { ragged: num(v.ragged, -1000, 1000, `${what}, ragged`) }) };
      break;
    case 'rect':
      only(v, [...common, 'from', 'to'], what);
      area = { shape: 'rect' as const, from: tile(v.from, size, `${what}, from`), to: tile(v.to, size, `${what}, to`) };
      break;
    case 'circle':
      only(v, [...common, 'at', 'r'], what);
      area = { shape: 'circle' as const, at: point(v.at, size, `${what}, at`), r: num(v.r, 0, size, `${what}, r`) };
      break;
    case 'band':
      only(v, [...common, 'diag', 'offset', 'half'], what);
      if (v.diag !== 1 && v.diag !== -1) refuse(`${what} : « diag » vaut 1 ou -1.`);
      area = { shape: 'band' as const, diag: v.diag as 1 | -1, offset: num(v.offset, -2 * size, 2 * size, `${what}, offset`), half: num(v.half, 0, size, `${what}, half`) };
      break;
    case 'polygon':
      only(v, [...common, 'points'], what);
      area = { shape: 'polygon' as const, points: list(v.points, MAX_POINTS, `${what}, points`, 3).map((p, i) => point(p, size, `${what}, point ${i + 1}`)) };
      break;
    default:
      return refuse(`${what} : forme inconnue (octagon, rect, circle, band, polygon, ramp ou tiers).`);
  }
  return { ...area, ...effect, ...tail } as Shape;
}

function street(v: unknown, size: number, n: number): Street {
  const what = `Rue ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  only(v, ['points', 'width'], what);
  return { points: list(v.points, MAX_POINTS, `${what}, points`, 2).map((p, i) => point(p, size, `${what}, point ${i + 1}`)), width: num(v.width, 1, 20, `${what}, width`) };
}

function decorPiece(v: unknown, size: number, n: number): DecorPiece {
  const what = `Décor ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  only(v, ['kind', 'at', 'to', 'dir', 'size', 'flower', 'part'], what);
  if (!DECOR_KINDS.includes(v.kind as DecorKind)) refuse(`${what} : « kind » inconnu (${DECOR_KINDS.join(', ')}).`);
  const area = v.kind === 'overflow' || v.kind === 'islet' || v.kind === 'canal';
  const path = v.kind === 'path'; // a line, from point to point
  if ((area || path) !== (v.to !== undefined)) refuse(`${what} : « to » ${area || path ? 'est attendu' : "n'a de sens que"} pour overflow, islet, canal et path.`);
  if (v.kind === 'tunnel' && v.dir === undefined) refuse(`${what} : un tunnel a besoin de « dir » (le sens vers l'intérieur de la falaise).`);
  if (['parapet', 'baths', 'arcade', 'loggia', 'bay', 'gallery', 'belvedere', 'vault', 'creature'].includes(v.kind as string) && v.dir === undefined) refuse(`${what} : ${v.kind} a besoin de « dir ».`);
  if (v.dir !== undefined && !['N', 'E', 'S', 'W'].includes(v.dir as string)) refuse(`${what} : « dir » vaut N, E, S ou W.`);
  if (v.flower !== undefined && (!['plants', 'planting'].includes(v.kind as string) || !['lotus', 'iris'].includes(v.flower as string))) refuse(`${what} : « flower » vaut lotus ou iris, pour plants et planting seulement.`);
  return {
    kind: v.kind as DecorKind,
    at: area ? tile(v.at, size, `${what}, at`) : point(v.at, size, `${what}, at`),
    ...(area ? { to: tile(v.to, size, `${what}, to`) } : path ? { to: point(v.to, size, `${what}, to`) } : {}),
    ...(v.dir === undefined ? {} : { dir: v.dir as DecorPiece['dir'] }),
    ...(v.size === undefined ? {} : { size: num(v.size, 0.1, 10, `${what}, size`) }),
    ...(v.flower === undefined ? {} : { flower: v.flower as DecorPiece['flower'] }),
    ...(v.part === undefined ? {} : { part: int(v.part, 0, 3, `${what}, part`) }),
  };
}

function base(v: unknown, size: number, n: number): BaseSpot {
  const what = `Base ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  only(v, ['name', 'start', 'hq', 'workers', 'minerals', 'wells'], what);
  if (v.start !== undefined && typeof v.start !== 'boolean') refuse(`${what} : « start » vaut true ou false.`);
  return {
    ...(v.name === undefined ? {} : { name: text(v.name, 40, `${what}, name`) }),
    ...(v.start ? { start: true } : {}),
    hq: tile(v.hq, size, `${what}, hq`, 5),
    ...(v.workers === undefined ? {} : { workers: tile(v.workers, size, `${what}, workers`) }),
    minerals: list(v.minerals, MAX_MINERALS, `${what}, minerals`).map((p, i) => tile(p, size, `${what}, minerai ${i + 1}`)),
    wells: list(v.wells, MAX_WELLS, `${what}, wells`).map((p, i) => tile(p, size, `${what}, puits ${i + 1}`, 3)),
  };
}

/**
 * Teams a map imposes: every seat the map is played with, or none (one picked in the menu could join any side), and
 * never all in one team at a players count the map offers (the match would be won at its first judgement).
 */
function teams(seats: SeatRules[], players: number[]): void {
  if (!seats.some((s) => s.team !== undefined)) return;
  const most = Math.max(...players);
  for (let i = 0; i < most; i++) if (seats[i]?.team === undefined) refuse(`Joueur ${i + 1} : une équipe pour chaque joueur, ou pour aucun.`);
  for (const n of players) if (seats.slice(0, n).every((s) => s.team === seats[0].team)) refuse(`À ${n} joueurs, tous dans la même équipe : la partie serait gagnée d'avance.`);
}

function seat(v: unknown, n: number): SeatRules {
  const what = `Joueur ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  only(v, ['race', 'minerals', 'energy', 'forbid', 'team'], what);
  if (v.race !== undefined && !Object.hasOwn(FACTIONS, v.race as string)) refuse(`${what} : race inconnue (${Object.keys(FACTIONS).join(', ')}).`);
  const forbid = v.forbid === undefined ? undefined : typesNow(list(v.forbid, MAX_FORBID, `${what}, forbid`)).map((t, i) => {
    if (typeof t !== 'string' || !Object.hasOwn(DEFS, t) || DEFS[t].kind === 'resource') refuse(`${what}, interdit ${i + 1} : unité, bâtiment ou recherche inconnu.`);
    return t as string;
  });
  if (forbid && new Set(forbid).size !== forbid.length) refuse(`${what} : un interdit en double.`);
  return {
    ...(v.race === undefined ? {} : { race: v.race as Faction }),
    ...(v.minerals === undefined ? {} : { minerals: int(v.minerals, 0, MAX_START, `${what}, minerals`) }),
    ...(v.energy === undefined ? {} : { energy: int(v.energy, 0, MAX_START, `${what}, energy`) }),
    ...(forbid?.length ? { forbid } : {}),
    ...(v.team === undefined ? {} : { team: int(v.team, 0, MAX_SEATS - 1, `${what}, team`) }),
  };
}

/** A triggers table (sim/triggers.ts): its shape and bounds, then every reference (a region, variable or trigger named must exist). */
function triggers(v: unknown, size: number, players: number): Triggers {
  try {
    const t = readTriggers(v, size, players);
    const wrong = triggerProblems(t, size, players);
    if (wrong.length) throw new Error(`Déclencheurs : ${wrong[0].replace(/\.$/, '')}`);
    return t;
  } catch (e) {
    return refuse(`« triggers » : ${(e as Error).message}`);
  }
}

function placed(v: unknown, size: number, n: number): PlacedUnit {
  const what = `Unité placée ${n + 1}`;
  if (!isRecord(v)) return refuse(`${what} : un objet est attendu.`);
  only(v, ['type', 'owner', 'at'], what);
  const d = typeof v.type === 'string' && Object.hasOwn(DEFS, v.type) ? DEFS[v.type] : undefined;
  if (!d || (d.kind !== 'unit' && d.kind !== 'building')) return refuse(`${what} : unité ou bâtiment inconnu.`);
  return { type: v.type as string, owner: int(v.owner, -1, MAX_SEATS - 1, `${what}, owner`), at: tile(v.at, size, `${what}, at`, ...(d.kind === 'building' ? [d.size, depthOf(d)] : [1])) };
}

/**
 * A checked copy of a map, or why it is refused. `id` keeps its own (the game's maps, a replay's) or takes the imported
 * prefix. Without `thumb`, the picture is not asked for and the copy has none ('': a replay's map, the editor's checks).
 */
export function checkMap(v: unknown, prefix = true, thumb = true): MapFile | string {
  try {
    if (!isRecord(v)) return refuse("Ce n'est pas une carte Xcraft (un objet JSON est attendu).");
    only(v, ['format', 'id', 'name', 'description', 'size', 'players', 'symmetry', 'biome', 'calm', 'terrain', 'streets', 'decor', 'rocks', 'rocks4', 'unbuilt', 'stones', 'stones4', 'bases', 'seats', 'units', 'triggers', 'thumb', 'border'], 'Carte');
    if (v.format === 1) refuse("Carte à l'ancien format (1), que le jeu ne lit plus.");
    if (v.format !== 3) refuse('Format de carte inconnu (« format » vaut 3).');
    if (thumb && (typeof v.thumb !== 'string' || v.thumb.length > MAX_THUMB || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v.thumb))) {
      refuse('« thumb » : la vignette de la carte (une image PNG en data URL), écrite par l\'éditeur à l\'export, manque ou est invalide.');
    }
    // A small file may declare a huge picture, which the page would then decode (a hostile host's map: Fable, 2026-12-06).
    const px = thumb ? pngSize(v.thumb as string) : undefined;
    if (thumb && (!px || px[0] < 1 || px[1] < 1 || px[0] > MAX_THUMB_PX || px[1] > MAX_THUMB_PX)) {
      refuse(`« thumb » : la vignette doit être une image PNG de ${MAX_THUMB_PX} × ${MAX_THUMB_PX} pixels au plus.`);
    }
    // A file's own id up to 32; once kept, the prefix and maybe a friend's copy's suffix (maps.ts receiveMap) come on top,
    // within MAX_MAP_ID in all.
    if (typeof v.id !== 'string' || v.id.length > MAX_MAP_ID || !/^[a-z0-9-]+$/.test(v.id)) refuse('« id » : de 1 à 32 lettres minuscules, chiffres ou tirets.');
    const own = (v.id as string).startsWith(IMPORTED);
    if (!own && (v.id as string).length > 32) refuse('« id » : de 1 à 32 lettres minuscules, chiffres ou tirets.');
    const id = prefix && !own ? IMPORTED + (v.id as string) : (v.id as string);
    const size = int(v.size, MIN_SIZE, MAX_SIZE, '« size »');
    const players = list(v.players, MAX_SEATS - 1, '« players »', 1).map((p) => int(p, 2, MAX_SEATS, '« players »'));
    if (new Set(players).size !== players.length) refuse('« players » : chaque nombre de joueurs une seule fois.');
    if (!['rot180', 'rot90', 'auto', 'mirror'].includes(v.symmetry as string)) refuse('« symmetry » vaut rot180, rot90, auto ou mirror.');
    // A mirror has two parts: player 1's and its reflection, for two players only.
    if (v.symmetry === 'mirror' && players.some((n) => n !== 2)) refuse('« symmetry » mirror : deux joueurs seulement (« players » : [2]).');
    if (!PLANETS.includes(v.biome as string)) refuse(`« biome » : planète inconnue (${PLANETS.join(', ')}).`);
    const bases = list(v.bases, MAX_BASES, '« bases »', 1).map((b, i) => base(b, size, i));
    const starts = bases.filter((b) => b.start).length;
    if (starts < 1 || starts > MAX_STARTS) refuse(`Il faut de 1 à ${MAX_STARTS} bases de départ (« start »: true).`);
    // Each part copies the starts (maps.ts turnsOf: four parts for rot90, and for auto beyond two players; two else).
    for (const n of players) {
      const parts = v.symmetry === 'rot90' || (v.symmetry === 'auto' && n > 2) ? 4 : 2;
      if (parts * starts < n) refuse(`À ${n} joueurs il faut ${n} départs : ${starts} par part × ${parts} parts n'en donnent que ${parts * starts}.`);
    }
    const seats = v.seats === undefined ? undefined : list(v.seats, MAX_SEATS, '« seats »').map((p, i) => seat(p, i));
    if (seats) teams(seats, players);
    return {
      format: 3,
      id,
      name: text(v.name, 40, '« name »') || refuse('« name » ne peut pas être vide.'),
      ...(v.description === undefined ? {} : { description: text(v.description, 200, '« description »') }),
      size,
      players,
      symmetry: v.symmetry as MapFile['symmetry'],
      biome: v.biome as string,
      ...(v.calm === undefined ? {} : { calm: list(v.calm, MAX_CALM, '« calm »').map((p, i) => point(p, size, `« calm » ${i + 1}`)) }),
      terrain: astride(bounded(list(v.terrain, MAX_SHAPES, '« terrain »').map((s, i) => shape(s, size, i)), (v.calm as unknown[] | undefined)?.length), size, v.symmetry === 'mirror'),
      ...(v.streets === undefined ? {} : { streets: list(v.streets, MAX_STREETS, '« streets »').map((s, i) => street(s, size, i)) }),
      ...(v.decor === undefined ? {} : { decor: list(v.decor, MAX_DECOR, '« decor »').map((d, i) => decorPiece(d, size, i)) }),
      ...(v.rocks === undefined ? {} : { rocks: list(v.rocks, MAX_ROCKS, '« rocks »').map((p, i) => tile(p, size, `« rocks » ${i + 1}`)) }),
      ...(v.rocks4 === undefined ? {} : { rocks4: list(v.rocks4, MAX_ROCKS, '« rocks4 »').map((p, i) => tile(p, size, `« rocks4 » ${i + 1}`)) }),
      ...(v.border === undefined ? {} : { border: border(v.border, size, v.biome as string) }),
      ...(v.unbuilt === undefined ? {} : { unbuilt: list(v.unbuilt, MAX_ROCKS, '« unbuilt »').map((p, i) => tile(p, size, `« unbuilt » ${i + 1}`)) }),
      ...(v.stones === undefined ? {} : { stones: list(v.stones, MAX_DECOR, '« stones »').map((s, i) => stone(s, size, `« stones » ${i + 1}`)) }),
      ...(v.stones4 === undefined ? {} : { stones4: list(v.stones4, MAX_DECOR, '« stones4 »').map((s, i) => stone(s, size, `« stones4 » ${i + 1}`)) }),
      bases,
      ...(seats ? { seats } : {}),
      ...(v.units === undefined ? {} : { units: list(v.units, MAX_UNITS, '« units »').map((u, i) => placed(u, size, i)) }),
      ...(v.triggers === undefined ? {} : { triggers: triggers(v.triggers, size, Math.max(...players)) }),
      thumb: thumb ? (v.thumb as string) : '',
    };
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
}

/** The border: its rows, and its scenery when it lists one. */
function border(v: unknown, size: number, biome: string): Border {
  const b = borderOf(v, size) ?? refuse('« border » : la bordure de la carte est invalide.');
  const listed = (v as Border).decor;
  if (listed === undefined) return b;
  const decor = readPieces(listed, size, biome);
  return typeof decor === 'string' ? refuse(decor) : { ...b, decor };
}

/**
 * The shapes, if no ramp of a mirror lies across its axis climbing another way than its reflection (maps.ts paints the
 * reflection over it: a slope at odds with itself). A ramp in biais along the axis's way (NE, SW) is its own reflection.
 */
function astride(shapes: Shape[], size: number, mirror: boolean): Shape[] {
  if (!mirror) return shapes;
  shapes.forEach((s, i) => {
    if (s.shape !== 'ramp' || turnDir(s.up, 2, true) === s.up) return;
    const own = new Set(rampTiles(s.at, s.up, s.width).map(([x, y]) => y * size + x));
    if (rampTiles(s.at, s.up, s.width).some(([x, y]) => own.has((size - 1 - x) * size + size - 1 - y))) {
      refuse(`« terrain », forme ${i + 1} : la rampe est à cheval sur l'axe du miroir, son reflet la recouvre en sens contraire.`);
    }
  });
  return shapes;
}

/** Relief shapes alone, checked as checkMap checks a map's « terrain » (the editor keeps a game file's own in its files). */
export function checkTerrain(v: unknown, size: number): Shape[] | string {
  try {
    return bounded(list(v, MAX_SHAPES, '« terrain »').map((s, i) => shape(s, size, i)), undefined);
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
}

/** The shapes, if the map they make costs no more to build than it could with 300 (MAX_TERRAIN_COST, MAX_RAGGED_CALM). */
function bounded(shapes: Shape[], calm: number | undefined): Shape[] {
  const cost = shapes.reduce((k, s) => k + (s.shape === 'polygon' ? s.points.length : 1), 0);
  if (cost > MAX_TERRAIN_COST) refuse(`« terrain » trop lourd à construire : ${cost} (un par forme, un par point de polygone ; ${MAX_TERRAIN_COST} au plus).`);
  const ragged = shapes.filter((s) => s.shape === 'octagon' && s.ragged !== undefined).length;
  if (ragged > MAX_RAGGED) refuse(`« terrain » : ${ragged} octogones « ragged » (${MAX_RAGGED} au plus).`);
  const still = calm ?? 2 * shapes.filter((s) => s.shape === 'ramp').length;
  if (ragged * still > MAX_RAGGED_CALM) refuse(`« terrain » : ${ragged} octogones « ragged » × ${still} points calmes (« calm », sinon 2 par rampe), ${MAX_RAGGED_CALM} au plus.`);
  return shapes;
}

/** A map file's text, checked: the map, or why it is refused. */
export function parseMap(json: string): MapFile | string {
  if (json.length > MAP_MAX_CHARS) return `Fichier trop gros pour une carte (${Math.ceil(MAP_MAX_CHARS / 1024)} Ko au plus).`;
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return "Ce fichier n'est pas du JSON lisible.";
  }
  const def = checkMap(v);
  // What is kept and sent is the checked copy written again (numbers may grow: 1e-6 is 0.000001): it must read back.
  if (typeof def !== 'string' && JSON.stringify(def).length > MAP_MAX_CHARS) return `Carte trop grosse une fois relue (${Math.ceil(MAP_MAX_CHARS / 1024)} Ko au plus).`;
  return def;
}

/** Eight hex digits that tell two maps apart by what they hold, not their id nor their picture (FNV-1a over the checked copy): both sides of a network game compare them. */
export function mapPrint(def: MapFile): string {
  const s = JSON.stringify({ ...def, id: '', thumb: '' });
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}
