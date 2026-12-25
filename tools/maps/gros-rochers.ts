/**
 * Which of the scenery's big stones may stay on each map (the user, 24/12, backlog 598: « éviter de les placer sur des
 * passages potentiels d'unité »), as the tiles they stand on: the map files' `rocks` (tools/maps/rochers.mjs writes them,
 * src/render/rochers.test.ts checks them). Kept: a stone against a cliff, a chasm or the map's edge, off the ramps, the
 * bridges, the narrow ways, the bases and their minerals, and the shortest ways between bases; none that would close or
 * lengthen a way, nor shut a tile in.
 */
import { landed, setBiome } from '../../src/terrain';
import { BIOMES } from '../../src/render/biome';
import { cornerLevels, cutCorner, type GameMap, type Stone } from '../../src/map';
import { buildMap, type MapFile, turnsOf } from '../../src/maps';
import { Decor, isBig, tilesOf } from '../../src/render/decor';
import { createMatch } from '../../src/sim/setup';
import type { World } from '../../src/sim/world';

/** Tiles kept clear between a big stone's outline and: a ramp or a bridge; a mineral or a well; a base's headquarters. */
const RAMP = 2.5;
const FIELD = 3;
const BASE = 5;
/** Half the width kept clear along the shortest ways between bases. */
const WAY = 2;
/** A way this wide or less from wall to wall is a narrow one: no big stone in it. */
const NARROW = 9;
/** A big stone leans on something: a cliff, a chasm or the map's edge this near its middle. */
const LEAN = 2;

/** The big stones Decor stands on the map. */
export function bigStones(map: GameMap, world: World, biome: string): Stone[] {
  const b = BIOMES[biome];
  setBiome(b);
  // (As main.ts and the editor make it.)
  const seen = landed(map);
  const decor = new Decor(seen, world, b.decorTint, !!b.greyStones, undefined, !!b.space, b.decorSkip, b.decorAdd);
  const placed = (decor as unknown as { placed: { type: string; matrix: { elements: number[] } }[] }).placed;
  return placed.flatMap(({ type, matrix: { elements: e } }) => {
    const size = Math.hypot(e[0], e[1], e[2]);
    if (b.decorSkip?.includes(type) || !isBig(type, size) || e[12] < 0 || e[14] < 0 || e[12] >= map.width || e[14] >= map.height || seen.level[Math.floor(e[14]) * map.width + Math.floor(e[12])] < 0) return []; // (nor those on the land in the chasms, out of reach)
    return [{ type, x: e[12], z: e[14], yaw: Math.atan2(-e[2], e[0]), size }];
  });
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

/** The ground on foot: whether a step goes from tile i along DIRS[d], on the terrain alone. */
function walks(map: GameMap): (i: number, d: number) => boolean {
  const W = map.width;
  const c = Array.from({ length: W * W }, (_, i) => cornerLevels(map, i % W, Math.floor(i / W)));
  const side = (i: number, d: number) => {
    const [x, y] = [(i % W) + DIRS[d][0], Math.floor(i / W) + DIRS[d][1]];
    if (x < 0 || y < 0 || x >= W || y >= W || map.chasm?.[i] || map.chasm?.[y * W + x]) return false;
    const [a, b] = [c[i], c[y * W + x]];
    return d === 0 ? a[1] === b[0] && a[2] === b[3] : d === 1 ? a[0] === b[1] && a[3] === b[2] : d === 2 ? a[3] === b[0] && a[2] === b[1] : a[0] === b[3] && a[1] === b[2];
  };
  const ok = Uint8Array.from({ length: W * W }, (_, i) => [0, 1, 2, 3].reduce((m, d) => m | (side(i, d) ? 1 << d : 0), 0));
  return (i, d) => {
    if (d < 4) return !!(ok[i] & (1 << d));
    const [h, v] = [DIRS[d][0] > 0 ? 0 : 1, DIRS[d][1] > 0 ? 2 : 3];
    return !!(ok[i] & (1 << h)) && !!(ok[i] & (1 << v)) && !!(ok[i + DIRS[d][0]] & (1 << v)) && !!(ok[i + DIRS[d][1] * W] & (1 << h));
  };
}

/** Steps (5 straight, 7 across) from tile `from` to every tile, round what is shut. Infinity: not reached. */
function field(step: ReturnType<typeof walks>, W: number, from: number, shut: Uint8Array): Float64Array {
  const out = new Float64Array(W * W).fill(Infinity);
  const rings: number[][] = [[from]];
  out[from] = 0;
  for (let k = 0; k < rings.length; k++) for (const i of rings[k] ?? []) {
    if (out[i] !== k) continue;
    for (let d = 0; d < 8; d++) {
      const j = i + DIRS[d][0] + DIRS[d][1] * W;
      if (!step(i, d) || shut[j] || (d > 3 && (shut[i + DIRS[d][0]] || shut[i + DIRS[d][1] * W]))) continue;
      const n = k + (d < 4 ? 5 : 7);
      if (n < out[j]) (out[j] = n), (rings[n] ??= []).push(j);
    }
  }
  return out;
}

export interface Report { before: number; kept: number; why: Record<string, number> }

/** A map's ground for `players` players, without the ground of its big stones, and why one may not stand somewhere on it. */
export function ground(def: MapFile, players: number) {
  const world = createMatch(Array(players).fill('humains'), undefined, { ...def, rocks: undefined, rocks4: undefined }, def.biome);
  const map = buildMap({ ...def, rocks: undefined, rocks4: undefined }, players, def.biome);
  const W = map.width;
  const turns = turnsOf(def, players);
  const turn = ([x, z]: [number, number], q: number): [number, number] => { for (let k = 0; k < q; k++) [x, z] = [W - z, x]; return [x, z]; };
  /** Those tiles on every part. */
  const everywhere = (own: number[]) => [...new Set(own.flatMap((i) => turns.map((q) => { const [x, z] = turn([(i % W) + 0.5, Math.floor(i / W) + 0.5], q); return Math.floor(z) * W + Math.floor(x); })))];
  // The map's own stones are walls like any other (the ground they stand on may be cut out of a plateau for them).
  const own = new Uint8Array(W * W);
  for (const s of map.stones ?? []) for (const i of everywhere(tilesOf(s, map))) own[i] = 1;
  const bare = walks(map);
  const step = (i: number, d: number) => !own[i] && bare(i, d) && !own[i + DIRS[d][0] + DIRS[d][1] * W];
  // What a stone keeps off: how far each tile is from the nearest of a set, up to `r`.
  const near = (set: (i: number) => boolean, r: number) => {
    const out = new Uint8Array(W * W);
    for (let i = 0; i < W * W; i++) if (set(i)) for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) {
      const [a, b] = [(i % W) + x, Math.floor(i / W) + y];
      if (x * x + y * y <= r * r && a >= 0 && b >= 0 && a < W && b < W) out[b * W + a] = 1;
    }
    return out;
  };
  const things = new Uint8Array(W * W);
  for (const [x, y, side] of map.fields ?? []) for (let k = 0; k < side * side; k++) things[(y + Math.floor(k / side)) * W + x + (k % side)] = 1;
  const hq = new Uint8Array(W * W);
  for (const { hq: [x, y] } of map.sites ?? []) for (let k = 0; k < 16; k++) hq[(y + Math.floor(k / 4)) * W + x + (k % 4)] = 1;
  const none = new Uint8Array(W * W);
  // The shortest ways from base to base, each as every tile on one of them.
  const doors = (map.sites ?? []).map(({ hq: [x, y] }) => (y + 1) * W + x + 1);
  const from = doors.map((d) => field(step, W, d, none));
  const way = new Uint8Array(W * W);
  doors.forEach((_, a) => doors.forEach((to, b) => {
    if (b <= a || !Number.isFinite(from[a][to])) return;
    for (let i = 0; i < W * W; i++) if (from[a][i] + from[b][i] <= from[a][to] + 1) way[i] = 1;
  }));
  const clear: [string, Uint8Array][] = [
    ['rampe', near((i) => !!map.ramp[i], RAMP)], ['pont', near((i) => !!map.arch?.[i], RAMP)], ['minerai', near((i) => !!things[i], FIELD)],
    ['base', near((i) => !!hq[i], BASE)], ['trajet', near((i) => !!way[i], WAY)],
  ];
  /** The walls (no step across) round a stone: how far each, and which way. */
  const walls = (s: Stone, r: number) => {
    const out: [number, number, number][] = [];
    for (let y = Math.floor(s.z - r); y <= s.z + r; y++) for (let x = Math.floor(s.x - r); x <= s.x + r; x++) {
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      for (let d = 0; d < 4; d++) {
        if (step(y * W + x, d)) continue;
        const [dx, dz] = [x + 0.5 + DIRS[d][0] / 2 - s.x, y + 0.5 + DIRS[d][1] / 2 - s.z];
        const l = Math.hypot(dx, dz);
        if (l <= r) out.push([l, dx / (l || 1), dz / (l || 1)]);
      }
    }
    return out;
  };
  /** Why a stone may not stand there, '' if it may. */
  const refused = (s: Stone, own: number[], narrow = NARROW): string => {
    const bad = clear.find(([, set]) => own.some((i) => set[i]))?.[0];
    if (bad) return bad;
    if (own.some((i) => cutCorner(map, i % W, Math.floor(i / W)) >= 0)) return 'falaise en biais';
    const round = walls(s, narrow);
    if (!round.some(([l]) => l <= LEAN)) return 'terrain ouvert';
    // Another wall facing the one it leans on, across the way.
    const lean = round.reduce((a, b) => (b[0] < a[0] ? b : a));
    return round.some((b) => lean[0] + b[0] <= narrow && lean[1] * b[1] + lean[2] * b[2] < -0.64) ? 'passage étroit' : '';
  };
  const reached = (f: Float64Array) => f.reduce((n, v) => n + Number(Number.isFinite(v)), 0);
  /** Whether those tiles, shut, close no way nor lengthen one, and shut nothing in: every tile left is still reached. */
  const harmless = (shut: Uint8Array) => {
    const f = field(step, W, doors[0], shut);
    const lost = shut.reduce((n, v, i) => n + Number(v && Number.isFinite(from[0][i])), 0);
    return reached(f) === reached(from[0]) - lost && doors.every((d) => f[d] === from[0][d]);
  };
  /** How far every tile is from each base, round the tiles shut. */
  const fieldFrom = (shut: Uint8Array) => doors.map((d) => field(step, W, d, shut));
  return { world, map, W, step, turns, turn, from, fieldFrom, nearField: clear.find(([k]) => k === 'minerai')![1], own, refused, everywhere, harmless };
}

/** The tiles of the stones kept, in player 1's part, for `players` players: the map's own (`stones`), then the scenery's. */
export function rocksFor(def: MapFile, players: number): { tiles: [number, number][]; report: Report } {
  const { world, map, W, turns, turn, own, refused, everywhere, harmless } = ground(def, players);
  // Every big stone the scenery would stand, its heap where a heap may.
  const rocks = Uint8Array.from({ length: W * W }, (_, i) => {
    const s = { type: 'gres_tas', x: (i % W) + 0.5, z: Math.floor(i / W) + 0.5, yaw: 0, size: 1.35 };
    return !BIOMES[def.biome].decorAdd?.rocks || refused(s, tilesOf(s, map)) ? 2 : 1;
  });
  const shut = new Uint8Array(W * W);
  let report: Report;
  // Again without the heap's place when it is refused there: the scenery then sets it at its next best.
  for (let again = true; again; ) {
    const stones = bigStones({ ...map, rocks }, world, def.biome);
    stones.sort((a, b) => Number(b.type === 'gres_tas') - Number(a.type === 'gres_tas'));
    const why: Record<string, number> = {};
    report = { before: stones.length, kept: 0, why };
    shut.set(own);
    again = false;
    const drop = (reason: string) => void (why[reason] = (why[reason] ?? 0) + 1);
    const heapless = (s: Stone) => { if (s.type === 'gres_tas') (rocks[Math.floor(s.z) * W + Math.floor(s.x)] = 2), (again = true); };
    for (const s of stones) {
      if (again) break;
      if (map.stones?.some((o) => turns.some((q) => { const [x, z] = turn([o.x, o.z], q); return Math.hypot(s.x - x, s.z - z) < 0.01; }))) { report.kept++; continue; }
      // Player 1's copy decides for all.
      const copies = turns.map((q) => turn([s.x, s.z], q));
      if (copies.some(([x, z], k) => k && (x < s.x - 1e-6 || (Math.abs(x - s.x) <= 1e-6 && z < s.z - 1e-6)))) continue;
      if (!copies.every(([x, z]) => stones.some((o) => o.type === s.type && Math.hypot(o.x - x, o.z - z) < 0.01))) { drop('sans jumeau'); heapless(s); continue; }
      const under = tilesOf(s, map);
      const no = refused(s, under);
      if (no) { drop(no); heapless(s); continue; }
      const fresh = everywhere(under).filter((i) => !shut[i]);
      for (const i of fresh) shut[i] = 1;
      if (!harmless(shut)) {
        for (const i of fresh) shut[i] = 0;
        drop('ferme un passage');
        heapless(s);
        continue;
      }
      report.kept += turns.length;
    }
  }
  // Player 1's part of them: of each tile's turned copies, the first.
  const tiles: [number, number][] = [];
  for (let i = 0; i < W * W; i++) {
    if (!shut[i]) continue;
    const p: [number, number] = [(i % W) + 0.5, Math.floor(i / W) + 0.5];
    if (turns.every((q) => { const [x, z] = turn(p, q); return x > p[0] || (x === p[0] && z >= p[1]); })) tiles.push([i % W, Math.floor(i / W)]);
  }
  return { tiles, report: report! };
}

/** The planets whose scenery has no stones: a sanctuary's, the pool rooms', the painted city's. */
export const BARE = ['sanctuaire', 'bains', 'villenuit'];

/** Each list a map's file holds: `rocks`, and `rocks4` where four parts are not two (`auto`). */
export function listsOf(def: MapFile): { rocks: ReturnType<typeof rocksFor>; rocks4?: ReturnType<typeof rocksFor> } {
  const most = Math.max(...def.players);
  if (def.symmetry !== 'auto') return { rocks: rocksFor(def, most) };
  return { rocks: rocksFor(def, 2), ...(most > 2 ? { rocks4: rocksFor(def, 4) } : {}) };
}
