import { type BuildingDef, DEFS, FACTIONS, type Faction, START } from '../data';
import { type GameMap, turnFootprint, type Site } from '../map';
import { CORNERS, DEFAULT_MAP, type MapFile, buildMap, hqSlot, mapFile, mirrored, placeOf, turnsOf } from '../maps';
import { FP } from './fixed';
import { Scenario } from './scenario';
import { World } from './world';

export { CORNERS };

/**
 * Base spots a player can expand to, best first: its own quarter's in the map file's order, then the others
 * (other quarters', and the starts of empty seats) nearest its start first. Spots nearer another player's start
 * than its own are left out: they are someone else's.
 */
export function expansions(world: World, owner: number): [number, number][] {
  const sites = world.map.sites ?? [];
  const me = place(world, owner);
  const seated = world.players.map((p) => place(world, p.id));
  const taken = (s: Site) => s.start && seated.some((q) => q.turn === s.turn && q.k === s.k);
  const home = sites.find((s) => s.start && s.turn === me.turn && s.k === me.k)?.hq ?? [0, 0];
  const d = (s: { hq: [number, number] }, from = home) => Math.abs(s.hq[0] - from[0]) + Math.abs(s.hq[1] - from[1]);
  const others = sites.filter((s) => taken(s) && !(s.turn === me.turn && s.k === me.k)).map((s) => s.hq);
  // Several starts in a part (a 3 v 3): its other spots, a start nobody plays among them, are shared with the allies
  // there, each taking its nearest ones; equally near, the lower seat's.
  const shared = sites.some((s) => s.start && s.k > 0);
  const rivals = !shared ? [] : seated.flatMap((q, p) => (p === owner ? [] : sites.filter((s) => s.start && s.turn === q.turn && s.k === q.k).map((s) => ({ hq: s.hq, p }))));
  const mine = (s: Site) => rivals.every((o) => d(s, o.hq) > d(s) || (d(s, o.hq) === d(s) && owner < o.p));
  // Shared: the spots before the free starts (the natural first, not a start across the map), each nearest first.
  const own = shared
    ? sites.filter((s) => s.turn === me.turn && !taken(s) && mine(s)).sort((a, b) => Number(a.start) - Number(b.start) || d(a) - d(b))
    : sites.filter((s) => s.turn === me.turn && !s.start);
  const far = sites.filter((s) => s.turn !== me.turn && !taken(s) && others.every((o) => d(s, o) >= d(s)));
  // Equally far: the one left of the line from home to the map's middle (the map file's order is the same from every
  // corner, so the two sides of a four-player map came in one order for one corner and the other for its opposite).
  const half = ((DEFS[FACTIONS[world.players[owner].faction]?.hq] as BuildingDef | undefined)?.size ?? 0) / 2;
  const [mx, my] = [world.map.width / 2 - home[0] - half, world.map.height / 2 - home[1] - half];
  const left = (s: { hq: [number, number] }) => (mx * (s.hq[1] - home[1]) - my * (s.hq[0] - home[0]) < 0 ? 0 : 1);
  return [...own, ...far.sort((a, b) => d(a) - d(b) || left(a) - left(b))].map((s) => s.hq);
}

/**
 * A player's part and start (maps.ts placeOf), from the sites the world was built with: the parts are the turns its
 * sites have, in CORNERS order.
 */
function place(world: World, owner: number): { turn: number; k: number } {
  const sites = world.map.sites ?? [];
  const turns = CORNERS.filter((q) => sites.some((s) => s.turn === q));
  return turns.length ? { turn: turns[owner % turns.length], k: Math.floor(owner / turns.length) } : { turn: CORNERS[owner], k: 0 };
}

/** A player's start headquarters spot (top-left tile), from the map file. */
export function startSite(world: World, owner: number): [number, number] | undefined {
  const me = place(world, owner);
  return (world.map.sites ?? []).find((s) => s.start && s.turn === me.turn && s.k === me.k)?.hq;
}

/** The natural expansion's headquarters spot (top-left tile) for a player. */
export function expansion(world: World, owner: number): [number, number] {
  return expansions(world, owner)[0];
}

/**
 * A new match on a map (an id from src/maps/), two to eight players, each with its faction's headquarters and
 * workers on its start; `teams[i]` puts player i in a team (default: everyone alone). `biome` picks the shapes
 * meant for that planet only. `built`: the map's terrain, buildMap(def, players, biome) built beforehand, shared by
 * matches that only read it (mapplay.ts checks every camp on one); the game never passes it.
 */
export function createMatch(factions: Faction[] = ['humains', 'humains'], teams?: number[], mapId: string | MapFile = DEFAULT_MAP, biome = '', built?: GameMap): World {
  const def = typeof mapId === 'string' ? mapFile(mapId) : mapId; // a map not listed (yet): an imported one being checked
  factions = seatFactions(def, factions);
  const world = new World(built ?? buildMap(def, factions.length, biome), factions.length);
  const w = world.map.width;
  const at = (q: number, tx: number, ty: number, size: number): [number, number] => turnFootprint(w, tx, ty, size, q, mirrored(def));
  const starts = def.bases.filter((b) => b.start);
  // All minerals, then all wells, of a quarter: ids in the same order as the original map always had.
  // Resources a turn brings onto themselves (a ring round the middle) are placed once.
  const placed = new Set<string>();
  const put = (type: string, [tx, ty]: [number, number]) => {
    if (placed.has(`${tx},${ty}`)) return;
    placed.add(`${tx},${ty}`);
    world.spawn(type, -1, ...px([tx, ty]));
  };
  const resources = (q: number) => {
    for (const b of def.bases) for (const [tx, ty] of b.minerals) put('minerai', at(q, tx, ty, 1));
    for (const b of def.bases) for (const [tx, ty] of b.wells) put('puits', at(q, tx, ty, 3));
  };

  for (let owner = 0; owner < factions.length; owner++) {
    const { turn: q, k } = placeOf(def, factions.length, owner);
    const start = starts[k];
    resources(q);
    const f = FACTIONS[factions[owner]];
    world.players[owner].faction = factions[owner];
    const hq = DEFS[f.hq] as BuildingDef;
    // In the map's 5x5 slot, the 4x4 at its corner farthest from the minerals (the balancer, 2026-11-22).
    world.spawn(f.hq, owner, ...px(at(q, ...hqSlot(def, start.hq), hq.size)));
    const [wx, wy] = start.workers ?? [start.hq[0] + 5, start.hq[1] + 2];
    for (let i = 0; i < START.serfs; i++) {
      const [tx, ty] = at(q, wx + (i % 2), wy + Math.floor(i / 2), 1);
      world.spawn(f.worker, owner, tx * FP + FP / 2, ty * FP + FP / 2);
    }
    // Dieux: Gaïa is there from the start, by the workers.
    for (const [i, type] of (f.start ?? []).entries()) {
      const [tx, ty] = at(q, wx + 3 + i * 3, wy + 1, 1);
      world.spawn(type, owner, tx * FP + FP / 2, ty * FP + FP / 2);
    }
    const rules = def.seats?.[owner];
    world.players[owner].minerals = rules?.minerals ?? START.minerals;
    world.players[owner].energy = rules?.energy ?? START.energy;
    if (rules?.forbid?.length) world.players[owner].forbid = rules.forbid;
  }
  // Quarters nobody starts in keep their resources: free bases to take.
  const seated = factions.map((_, i) => placeOf(def, factions.length, i).turn);
  for (const q of turnsOf(def, factions.length)) if (!seated.includes(q)) resources(q);
  // Units and buildings the map places, after everything else (a map without any keeps its ids as they were).
  for (const u of def.units ?? []) {
    if (u.owner >= factions.length) continue;
    const d = DEFS[u.type];
    if (d.kind === 'unit') world.spawn(u.type, u.owner, u.at[0] * FP + FP / 2, u.at[1] * FP + FP / 2);
    else world.spawn(u.type, u.owner, ...px(u.at));
  }
  // Teams a map imposes win over the caller's, as its races do (the game's page does the same: config.ts).
  if (def.seats?.some((s) => s.team !== undefined)) teams = factions.map((_, i) => def.seats?.[i]?.team ?? teams?.[i] ?? i);
  if (teams) world.setTeams(teams);
  if (def.triggers?.triggers.length) world.scenario = new Scenario(def.triggers);
  return world;
}

/** A Bac à sable with an enemy base: the second side inert till the player passes to it (Player.inert), each its own team
 * whatever the map says. */
export function sandboxSides(w: World): void {
  if (w.players.length < 2) return;
  w.players[1].inert = w.camps = true;
  if (w.players[0].team === w.players[1].team) w.setTeams([0, 1]);
}

/** The factions as the map has them: a seat's imposed race over the one picked. */
export function seatFactions(def: MapFile, factions: Faction[]): Faction[] {
  return factions.map((f, i) => def.seats?.[i]?.race ?? f);
}

const px = ([tx, ty]: [number, number]): [number, number] => [tx * FP, ty * FP];
