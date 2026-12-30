/** Buildings: placement, power network, production, research, morphs, bunkers and carriers. */
import BALANCE from '../balance.json';
import { ABILITIES, abilitiesOf, type BuildingDef, type Cost, DEFS, depthOf, GRID_HOSTS, halfOf, REHOOK_HOSTS, HQ_MINERAL_GAP, leavesTile, MODULES, HQ_TYPES, KIT, reaches, type UnitDef, type UpgradeDef } from '../data';
import { FP, dist, idiv, ticks, tileOf, toFp } from './fixed';
import { ZONE } from './abilities';
import { clsOf, hits } from './combat';
import { SUPPLY_NAMES } from './commands';
import { UNSEEN, VISIBLE } from './vision';
import { flies, soars, type Entity, type World } from './world';

/** Which tiles to count as open (blocked), or as not kept (`kept`): the placement ghost's, for what the player has
 * never seen (hud-place.ts unseenTiles), and the answer to an order, for what it does not see now (asSeen). */
export type FreeTiles = (x: number, y: number, kept?: boolean) => boolean;

/**
 * The ground as `player` sees it now, to answer an order (backlog 553): what stands in the fog counts as open, so a refusal
 * never tells of it. The fields and wells found once count, seen now or not, as on the placement ghost.
 */
export function asSeen(this: World, player: number): FreeTiles {
  const [w, v] = [this.map.width, this.vision[player]];
  const blockers = new Map<number, number>();
  const kept = new Set<number>();
  const shown = new Set<number>();
  if (!this.players[player].reveal) {
    for (const e of this.entities.values()) {
      if (e.def.kind === 'unit') continue;
      const def = e.def as BuildingDef;
      const seen = e.def.kind === 'resource' ? v.tiles[e.ty * w + e.tx] !== UNSEEN : this.sees(player, e);
      if (!seen && !e.airborne) for (let y = e.ty; y < e.ty + depthOf(def); y++) for (let x = e.tx; x < e.tx + def.size; x++) if (!leavesTile(e.type, x - e.tx, y - e.ty)) blockers.set(y * w + x, (blockers.get(y * w + x) ?? 0) + 1);
      for (const [, type, [dx, dy]] of MODULES[e.type] ?? []) {
        const m = DEFS[type] as BuildingDef;
        for (let y = e.ty + dy; y < e.ty + dy + depthOf(m); y++) for (let x = e.tx + dx; x < e.tx + dx + m.size; x++) (seen ? shown : kept).add(y * w + x);
      }
    }
    for (const m of this.walls) if (this.hostile(m.owner, player)) for (const i of m.tiles) if (v.tiles[i] !== VISIBLE) blockers.set(i, (blockers.get(i) ?? 0) + 1);
  }
  return (x, y, k) => {
    if (!this.grid.inside(x, y)) return false; // off the map, its number is a tile of another row
    const i = y * w + x;
    // Open only if nothing known stands there too, and never over a chasm nor one of the scenery's big stones.
    return k ? kept.has(i) && !shown.has(i) : blockers.has(i) && this.grid.blocked[i] <= blockers.get(i)! && !this.map.chasm?.[i] && !this.map.rocks?.[i];
  };
}

/** Can `player` put this building here? (Without a player, the power field is not checked.) `free`: see FreeTiles. */
export function canPlace(this: World, type: string, tx: number, ty: number, player = -1, free?: FreeTiles, moved = false, seen = !!free): boolean {
  const def = DEFS[type] as BuildingDef;
  const g = this.grid;
  const creep = () => !moved && this.foreignCreep(player, tx, ty, def.size, seen);
  if (def.energyRate) {
    // The Z Assimilateur goes anywhere, off the creep too (équilibreur 23/11); off it, it extracts but does not shoot.
    if (def.needsPower && def.faction !== 'z' && player >= 0 && !this.powered(player, tx * FP + (def.size * FP) / 2, ty * FP + (def.size * FP) / 2)) return false;
    // Extractors go exactly on a free energy well.
    for (const w of this.entities.values()) {
      if (w.type === 'puits' && w.tx === tx && w.ty === ty) {
        return !creep() && ![...this.entities.values()].some((m) => (m.def as BuildingDef).energyRate && m.def.kind === 'building' && m.tx === tx && m.ty === ty && !(free && player >= 0 && !this.sees(player, m)));
      }
    }
    return false;
  }
  const cx = tx * FP + (def.size * FP) / 2;
  const cy = ty * FP + (def.size * FP) / 2;
  if (def.needsPower && player >= 0 && !this.powered(player, cx, cy)) return false;
  // An emitter must join the network: its zone has to touch the zone of a linked power building.
  // (Not a Z Pod: each creep stands by itself.)
  if (def.power && !def.dropoff && def.faction !== 'z' && player >= 0 && !this.powerNetwork(player).some((b) => dist(b.x, b.y, cx, cy) <= (def.power! + (b.def as BuildingDef).power!) * FP)) return false;
  // A main building (the balancer, 2026-11-22), any harvesting one (équilibreur 03/12: the Antre too): not within
  // HQ_MINERAL_GAP tiles of a mineral field.
  if ((HQ_TYPES.includes(type) || def.dropoff) && this.nearMinerals(tx, ty, def.size, free)) return false;
  let level = -2;
  // The places kept for the modules of the buildings standing (reservedTiles): nothing else goes there.
  const kept = def.moduleOf ? undefined : this.reservedTiles();
  if (this.sharesModulePlace(type, tx, ty, free)) return false;
  for (let y = ty; y < ty + def.size; y++) {
    for (let x = tx; x < tx + def.size; x++) {
      if (!(g.open(x, y) || (free?.(x, y) && g.inside(x, y)) || this.hooksAt(type, tx, ty, x, y, player)) || (kept?.has(y * g.width + x) && !free?.(x, y, true))) return false;
      const l = g.flatLevel(x, y);
      if (l < 0 || (level !== -2 && l !== level)) return false;
      level = l;
    }
  }
  return !this.underCliff(tx, ty, def.size, level) && !creep();
}

/** Creep of a Z player other than this one (another Z's too) under any tile of this footprint: nobody else builds there
 * (Adrien 22/12, backlog 513). What is only moved (a Caserne volante landing, a tree taking root, an Orbe plasma) is not
 * built: canPlace's `moved`. `seen`: for the placement on screen and the answer to an order, only the
 * creep whose source the player sees (told of the rest, they would find a Z base in the fog). */
export function foreignCreep(this: World, player: number, tx: number, ty: number, size = 1, seen = false, sources = this.creepSources(player)): boolean {
  for (const b of sources) {
    const r = (b.def as BuildingDef).power! * FP;
    if (Math.abs(b.x - tx * FP) > r + size * FP || Math.abs(b.y - ty * FP) > r + size * FP) continue;
    let under = false;
    for (let y = ty; y < ty + size && !under; y++) for (let x = tx; x < tx + size && !under; x++) under = dist(b.x, b.y, x * FP + FP / 2, y * FP + FP / 2) <= r;
    if (under && (!seen || this.sees(player, b))) return true;
  }
  return false;
}

/** What spreads creep for the Z players other than this one: worked out once for a whole grid of tiles (tileFits). */
export function creepSources(this: World, player: number): Entity[] {
  if (player < 0) return [];
  return this.players.flatMap((p) => (p.faction !== 'z' || p.id === player ? [] : this.powerNetwork(p.id).filter((b) => !b.illusion)));
}

const KEPT = new WeakMap<World, { at: number; tiles: Set<number> }>();
/**
 * The tiles kept for the modules of the buildings that take some (a Psycho-assembleur's extensions, MODULES), raised or
 * not: no other building goes there, so an extension finds its place. Worked out again when the grid changes (a
 * building set down or gone). The ground there may still be closed before the building comes (a cliff, a rock, an
 * older building): moduleRoom.
 */
export function reservedTiles(this: World): Set<number> {
  const c = KEPT.get(this);
  if (c && c.at === this.grid.changes) return c.tiles;
  const tiles = new Set<number>();
  for (const e of this.entities.values()) {
    for (const [, type, [dx, dy]] of MODULES[e.type] ?? []) {
      const def = DEFS[type] as BuildingDef;
      for (let y = e.ty + dy; y < e.ty + dy + depthOf(def); y++) for (let x = e.tx + dx; x < e.tx + dx + def.size; x++) if (this.grid.inside(x, y)) tiles.add(y * this.grid.width + x);
    }
  }
  KEPT.set(this, { at: this.grid.changes, tiles });
  return tiles;
}

/** Whether a building that takes modules, put at (tx, ty), would keep a module place another one already keeps: two
 * hosts never aim at the same place (point 298). */
export function sharesModulePlace(this: World, type: string, tx: number, ty: number, free?: FreeTiles): boolean {
  const mods = MODULES[type];
  if (!mods) return false;
  const kept = this.reservedTiles();
  for (const [, m, [dx, dy]] of mods) {
    const def = DEFS[m] as BuildingDef;
    for (let y = ty + dy; y < ty + dy + depthOf(def); y++) for (let x = tx + dx; x < tx + dx + def.size; x++) if (this.grid.inside(x, y) && kept.has(y * this.grid.width + x) && !free?.(x, y, true)) return true;
  }
  return false;
}

/** Whether tile (x, y) of a building put at (tx, ty) holds a module that outlived one of its type there, its own to take
 * back (rehook): it stands in that corner, no obstacle to it (the Trône's, backlog 702). Never without a player (the Bac à
 * sable's inert buildings): nothing hooks what they stand on. */
export function hooksAt(this: World, type: string, tx: number, ty: number, x: number, y: number, player: number): boolean {
  if (!leavesTile(type, x - tx, y - ty)) return false;
  // (Its corner modules take one tile each.)
  for (const e of this.entities.values()) {
    if (e.tx === x && e.ty === y && e.owner === player && this.unplugged(e) && MODULES[type].some(([, m, [dx, dy]]) => m === e.type && x === tx + dx && y === ty + dy)) return true;
  }
  return false;
}

/** An extension's module on this building, rising or raised. */
export function moduleOf(this: World, b: Entity, ext: string): Entity | undefined {
  const type = (DEFS[ext] as UpgradeDef | undefined)?.module?.type;
  if (type) for (const m of this.entities.values()) if (m.host === b.id && m.type === type) return m;
  return undefined;
}

/** Whether this extension's module has its place free beside this building: open ground on the building's level. An
 * extension without a module: always. */
export function moduleRoom(this: World, b: Entity, ext: string): boolean {
  return this.moduleRoomAt(b.tx, b.ty, ext);
}

/** moduleRoom for a building put at (tx, ty), there or not yet (the placement ghost, hud-place.ts); `free`: blocked tiles
 * to count as open (those of the buildings the player has never seen). */
export function moduleRoomAt(this: World, tx: number, ty: number, ext: string, free?: FreeTiles): boolean {
  const m = (DEFS[ext] as UpgradeDef).module;
  if (!m) return true;
  const at = m.at;
  const [g, def] = [this.grid, DEFS[m.type] as BuildingDef];
  const level = g.flatLevel(tx, ty);
  for (let y = ty + at[1]; y < ty + at[1] + depthOf(def); y++) for (let x = tx + at[0]; x < tx + at[0] + def.size; x++) if (!(g.open(x, y) || (free?.(x, y) && g.inside(x, y))) || g.flatLevel(x, y) !== level) return false;
  return true;
}

/** Adrien 28/12 (backlog 708), a trial: « limiter le nombre de modules constructibles par bâtiment Isdaris [...] à deux sur
 * les trois possibles ». His answer to Q125 (A): standing, rising and queued ones count, one lost or cancelled gives its place back. */
export const MODULES_FULL = 'Deux modules au plus par bâtiment.';

/** Why this extension's module cannot rise beside this building, or '': as many as it may have, or no room (moduleRoom). */
export function moduleShut(this: World, b: Entity, ext: string): string {
  const has = (x: string) => !!(DEFS[x] as UpgradeDef | undefined)?.module;
  if (has(ext) && b.exts.filter(has).length + b.queue.filter(has).length >= BALANCE.rules.modulesPerBuilding) return MODULES_FULL;
  return this.moduleRoom(b, ext) ? '' : 'Pas de place à côté du bâtiment pour cette extension.';
}

/** An extension's research begun: its module's site beside the building, rising as the research goes (operate). */
export function raiseModule(this: World, b: Entity, ext: string): void {
  const m = (DEFS[ext] as UpgradeDef).module;
  if (m && this.moduleRoom(b, ext)) this.site(m.type, b.owner, b.tx + m.at[0], b.ty + m.at[1]).host = b.id;
}

/** Whether a mineral field lies within HQ_MINERAL_GAP tiles of this footprint (counted tile to tile, 1 next to it);
 * `free`: see FreeTiles. */
export function nearMinerals(this: World, tx: number, ty: number, size: number, free?: FreeTiles): boolean {
  for (const m of this.entities.values()) {
    if (m.type !== 'minerai' || free?.(m.tx, m.ty)) continue;
    const gx = Math.max(tx - m.tx, m.tx - (tx + size - 1), 0);
    const gy = Math.max(ty - m.ty, m.ty - (ty + size - 1), 0);
    if (Math.max(gx, gy) < HQ_MINERAL_GAP) return true;
  }
  return false;
}

/**
 * A tile of ground at its own level all round a building on the sides where a cliff rises: built right against
 * the wall, its back would sink into the rock as drawn. A plateau's edge falling away is no matter.
 */
export function underCliff(this: World, tx: number, ty: number, size: number, level: number): boolean {
  const g = this.grid;
  for (let y = ty - 1; y <= ty + size; y++) {
    for (let x = tx - 1; x <= tx + size; x++) {
      if ((x >= tx && x < tx + size && y >= ty && y < ty + size) || !g.inside(x, y)) continue;
      if (g.topLevel(x, y) > level) return true;
    }
  }
  return false;
}

/** Why a building cannot go there: out of the power field (Isdaris), off the creep (Z), or simply blocked. `free`: as given
 * to the canPlace that refused it, so the reason tells no more than it did. */
export function misplaced(this: World, def: BuildingDef, tx: number, ty: number, player: number, free?: FreeTiles): string {
  const level = this.grid.flatLevel(tx, ty);
  const type = Object.keys(DEFS).find((t) => DEFS[t] === def);
  if (this.foreignCreep(player, tx, ty, def.size, !!free)) return 'Impossible de construire sur le creep d’un autre camp.';
  if (type && this.sharesModulePlace(type, tx, ty, free)) return 'Place d’extension déjà réservée par un autre bâtiment.';
  if (level >= 0 && !def.energyRate && this.underCliff(tx, ty, def.size, level)) return 'Trop près de la falaise.';
  if (!def.energyRate) for (let y = ty; y < ty + def.size; y++) for (let x = tx; x < tx + def.size; x++) if (this.grid.parapet(x, y)) return 'Un parapet gêne.';
  if ((HQ_TYPES.some((t) => DEFS[t] === def) || def.dropoff) && this.nearMinerals(tx, ty, def.size, free)) return `Trop près d’un gisement de minerai (${HQ_MINERAL_GAP} cases au moins).`;
  if (!def.needsPower || this.powered(player, tx * FP + (def.size * FP) / 2, ty * FP + (def.size * FP) / 2)) return 'Emplacement invalide.';
  return def.faction === 'z' ? 'Hors du creep.' : "Hors d'un champ d'énergie.";
}

/** How many add-ons a Pod carries, built or rising. */
export function addonsOf(this: World, pod: Entity): number {
  let n = 0;
  for (const a of this.entities.values()) if (a.host === pod.id) n++;
  return n;
}

/** Équilibreur 01/12: a Pod raises one add-on at a time; this one is still rising. */
export function raisingAddon(this: World, pod: Entity): boolean {
  for (const a of this.entities.values()) if (a.host === pod.id && a.buildLeft > 0) return true;
  return false;
}

/**
 * The 8 places round a Pod for an add-on (équilibreur 22/11: the Pod in the middle of a noughts-and-crosses grid):
 * north-west, north, north-east, west, east, south-west, south, south-east. A side place is centred on that side
 * (an odd difference of size leaves half a tile, taken towards the north or the west); a corner one meets the Pod's
 * corner. The add-on keeps its own size (the Plate-forme overhangs its square): proposition 2, provisional, all here.
 */
export function addonSlots(tx: number, ty: number, own: number, size: number): [number, number][] {
  const mid = Math.floor((own - size) / 2);
  const at = (d: number) => (d < 0 ? -size : d > 0 ? own : mid);
  const out: [number, number][] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) if (dx || dy) out.push([tx + at(dx), ty + at(dy)]);
  return out;
}

/**
 * Where a Pod's add-on goes: in the place the player chose (`slot`, 0 to 7, none if taken), or else against one of its
 * sides, the free one nearest the map's middle (the AI, and orders from before the 8 places).
 */
export function addonSpot(this: World, pod: Entity, type: string, slot?: number): [number, number] | undefined {
  if (slot === undefined) return this.addonSpotAt(type, pod.tx, pod.ty, (pod.def as BuildingDef).size, pod.owner);
  const at = addonSlots(pod.tx, pod.ty, (pod.def as BuildingDef).size, (DEFS[type] as BuildingDef).size)[slot];
  return at && this.canPlace(type, at[0], at[1], pod.owner) ? at : undefined;
}

/**
 * Is this Z building on its creep, and so working (équilibreur 22/11)? Those that need none (the Intelligences) always;
 * a Pod's add-on while its Pod stands (or inside a creep); any other, the Pod too (placed on the creep since 05/12,
 * then on its own), only inside a creep of its side.
 */
export function onCreep(this: World, b: Entity): boolean {
  const def = b.def as BuildingDef;
  // Proposition 1 (provisional): an add-on works while its Pod stands, wherever the creep ends.
  const host = def.addon && BALANCE.rules.z.addonOnCreepWithPod ? this.entities.get(b.host) : undefined;
  if (host && host.hp > 0) return true;
  if (def.faction !== 'z' || (!def.needsPower && !def.addon)) return true;
  return this.powered(b.owner, b.x, b.y);
}

/** A Z building stopped off its creep (équilibreur 22/11), said above it and on its panel. Not an Assimilateur, which
 * works there all the same (Adrien 26/12). */
export const stoppedOffCreep = (w: World, b: Entity): boolean =>
  b.def.kind === 'building' && b.buildLeft === 0 && b.def.faction === 'z' && !b.def.energyRate && !w.onCreep(b) && !w.inert(b);

/**
 * The order of a Pod's add-on places, the lowest first, seen from every corner alike (a fixed east-first order put a
 * bottom-right base's add-on at its back): by distance to the middle, a tie to the one left of the line from the Pod.
 * Doubled tile units, all whole.
 */
export function addonOrder(this: World, size: number, tx: number, ty: number, own: number): (at: [number, number]) => number {
  const [mx, my, px, py] = [this.map.width, this.map.height, 2 * tx + own, 2 * ty + own];
  return ([x, y]) => {
    const [cx, cy] = [2 * x + size, 2 * y + size];
    return (cx - mx) * (cx - mx) + (cy - my) * (cy - my) + ((mx - px) * (cy - py) - (my - py) * (cx - px) < 0 ? 0 : 0.5);
  };
}

/**
 * The same for a Pod of size `own` at (tx, ty), placed or not (the placement preview checks its add-on has room): one
 * of its 8 places (addonSlots, the player's), a side before a corner. On a side, an odd difference of size leaves half
 * a tile: the place shifted the other way is tried too, so a game turned with the map stays the same game.
 */
export function addonSpotAt(this: World, type: string, tx: number, ty: number, own: number, player: number, free?: FreeTiles): [number, number] | undefined {
  const size = (DEFS[type] as BuildingDef).size;
  const slots = addonSlots(tx, ty, own, size);
  const corners = [0, 2, 5, 7].map((i) => slots[i]);
  const sides = [1, 3, 4, 6].map((i) => slots[i]);
  if ((own - size) % 2) {
    const shift = Math.ceil((own - size) / 2) - Math.floor((own - size) / 2);
    sides.push([slots[1][0] + shift, slots[1][1]], [slots[3][0], slots[3][1] + shift], [slots[4][0], slots[4][1] + shift], [slots[6][0] + shift, slots[6][1]]);
  }
  const key = this.addonOrder(size, tx, ty, own);
  const best = (list: [number, number][]) => list.sort((a, b) => key(a) - key(b)).find(([x, y]) => this.canPlace(type, x, y, player, free));
  return best(sides) ?? best(corners);
}

/**
 * Could this building cover tile (x, y)? canPlace one tile at a time, for the placement grid: open, flat, and in the
 * power field or on the creep where it must be. (The whole footprint also needs one level, away from a cliff, and an
 * emitter must join the network: canPlace checks those for the building as a whole.) `zoned`: in the field of `net` even
 * for a building that needs none, raised by an Obélisque. `creep`: the other sides' creepSources, once for the grid too.
 */
export function tileFits(this: World, type: string, x: number, y: number, player: number, net = this.powerNetwork(player), free?: FreeTiles, moved = false, zoned = !!(DEFS[type] as BuildingDef).needsPower, creep = moved ? [] : this.creepSources(player)): boolean {
  const def = DEFS[type] as BuildingDef;
  if (!(this.grid.open(x, y) || (free?.(x, y) && this.grid.inside(x, y))) || this.grid.flatLevel(x, y) < 0 || (this.reservedTiles().has(y * this.grid.width + x) && !free?.(x, y, true)) || this.foreignCreep(player, x, y, 1, !!free, creep)) return false;
  // `net`: the player's power network, worked out once for a whole grid of tiles. canPlace wants the building's
  // centre in the field: this tile counts if it lies within reach of a centre that is (half the footprint's diagonal).
  const slack = Math.ceil((def.size - 1) * FP * Math.SQRT1_2);
  return !zoned || (def.faction === 'z' && !!def.energyRate) || net.some((b) => dist(b.x, b.y, x * FP + FP / 2, y * FP + FP / 2) <= (b.def as BuildingDef).power! * FP + slack);
}

/** Ticks a building takes to raise. Modules use their extension's research time, regardless of Déploiement rapide. */
export function buildTicks(this: World, b: Entity): number {
  const def = b.def as BuildingDef;
  const t = ticks(def.buildTime);
  return !def.moduleOf && this.players[b.owner]?.faction === 'z' && this.level(b.owner, 'deploiement') ? idiv(t * 100, 100 + BALANCE.rules.z.deploiementSpeedup) : t;
}

export const OTHER_ZONE = 'Hors de la zone de cet Obélisque.';

/** Whether an Obélisque may raise this building there: inside the construction zone (équilibreur 24/11; a robot alone
 * goes beyond it). What must stand in the zone anyway, canPlace checks. `by`: in the zone of one of these Obélisques. */
export function materialisable(this: World, player: number, type: string, tx: number, ty: number, by?: readonly Entity[]): boolean {
  if (by) return this.zonesAt(player, type, tx, ty, by).length > 0;
  const def = DEFS[type] as BuildingDef;
  return !!def.needsPower || this.powered(player, tx * FP + (def.size * FP) / 2, ty * FP + (def.size * FP) / 2);
}

/** Is a point inside one of the player's linked power fields (Isdaris)? */
export function powered(this: World, player: number, x: number, y: number): boolean {
  return this.powerNetwork(player).some((b) => dist(b.x, b.y, x, y) <= (b.def as BuildingDef).power! * FP);
}

/**
 * The player's power buildings that are linked to a main building (Obelisk): finished ones whose
 * zones touch, step by step. An emitter cut off from it powers nothing.
 */
export function powerNetwork(this: World, player: number): Entity[] {
  // From the listed power buildings (World.listed, kept until an entity comes, goes or changes type): looking through
  // every entity at each call was a good share of a tick's time, asked for every site the AI weighs (backlog 152).
  const nodes = this.listed().powers.filter((b) => b.owner === player && b.buildLeft === 0 && b.hp > 0);
  // Z (Z.doc): each Intelligence and Pod supérieur spreads its own creep, linked or not; a Pod's add-on while its Pod
  // stands (équilibreur 05/12, proposition: its creep goes with the Pod it belongs to).
  if (this.players[player]?.faction === 'z') return nodes.filter((b) => !(b.def as BuildingDef).addon || (this.entities.get(b.host)?.hp ?? 0) > 0);
  const linked = nodes.filter((b) => (b.def as BuildingDef).dropoff);
  const rest = nodes.filter((b) => !(b.def as BuildingDef).dropoff);
  for (let i = 0; i < linked.length; i++) {
    const a = linked[i];
    for (let j = rest.length - 1; j >= 0; j--) {
      const b = rest[j];
      if (dist(a.x, a.y, b.x, b.y) <= ((a.def as BuildingDef).power! + (b.def as BuildingDef).power!) * FP) linked.push(...rest.splice(j, 1));
    }
  }
  return linked;
}

/** An Isdaris player's construction zones: their linked power buildings, grouped by fields that touch step by step (each
 * Obélisque starts a network of its own, so two far apart are two zones). */
export function buildZones(this: World, player: number): Entity[][] {
  const left = this.powerNetwork(player).filter((b) => !b.illusion);
  const zones: Entity[][] = [];
  while (left.length) {
    const zone = [left.shift()!];
    for (let i = 0; i < zone.length; i++)
      for (let j = left.length - 1; j >= 0; j--)
        if (dist(zone[i].x, zone[i].y, left[j].x, left[j].y) <= ((zone[i].def as BuildingDef).power! + (left[j].def as BuildingDef).power!) * FP) zone.push(...left.splice(j, 1));
    zones.push(zone.sort((a, b) => a.id - b.id));
  }
  return zones;
}

/** The construction zones of the Obélisques `by` that a building at this spot has its middle in. */
export function zonesAt(this: World, player: number, type: string, tx: number, ty: number, by: readonly Entity[]): Entity[][] {
  const half = ((DEFS[type] as BuildingDef).size * FP) / 2;
  return this.buildZones(player).filter((z) => by.some((o) => z.includes(o)) && z.some((b) => dist(b.x, b.y, tx * FP + half, ty * FP + half) <= (b.def as BuildingDef).power! * FP));
}

/** Z units and buildings on their own creep are repaired by the cables, a few hp each second (Z.doc: 1). */
export function repairOnCreep(this: World): void {
  for (const p of this.players) {
    if (p.faction !== 'z') continue;
    const net = this.powerNetwork(p.id);
    for (const u of this.entities.values()) {
      // Balise de vacarme (Accumulateur): living units round it, friend or foe, lose hp and cannot attack.
      if (u.owner === p.id && u.type === 'vacarme' && u.hp > 0) {
        const ab = ABILITIES.vacarme;
        for (const o of this.entities.values()) {
          if (o.def.kind !== 'unit' || o.hp <= 0 || o.inside || (o.def as UnitDef).mechanical || dist(o.x, o.y, u.x, u.y) > toFp(ab.radius!)) continue;
          // Not again under another Balise de vacarme this second (équilibreur 03/12; Adrien 30/12, Q151); it still cannot attack.
          if (this.zoneFree(o, ZONE.vacarme)) {
            // The Isdaris infantry's shield is drained first (équilibreur 05/12).
            const drained = (o.def as UnitDef).faction === 'isdaris' ? Math.min(o.shield, ab.damage!) : 0;
            o.shield -= drained;
            o.hp -= ab.damage! - drained;
            o.lastHit = this.tick;
            this.creditHit(o, p.id);
          }
          o.frozen = Math.max(o.frozen, ticks(1) + 1);
        }
      }
      // Kit Auto-réparateur (Centre K): 3 hp a second anywhere, flyers too.
      if (u.owner === p.id && u.support & KIT.reparateur && u.hp > 0) u.hp = Math.min(u.maxHp, u.hp + BALANCE.rules.z.kitRepair);
      if (u.owner !== p.id || u.def.kind === 'resource' || u.buildLeft > 0 || u.hp <= 0 || u.hp >= u.maxHp || flies(u)) continue;
      if (net.some((b) => dist(b.x, b.y, u.x, u.y) <= (b.def as BuildingDef).power! * FP)) u.hp = Math.min(u.maxHp, u.hp + BALANCE.rules.creepRepair);
    }
  }
}

/** Room in a bunker or carrier: Fortin, Scarabée, Drake géant; the Barge, the Dirigeable and the Drake géant by the supply they carry. */
export function room(this: World, b: Entity): number {
  if (b.type === 'drakegeant') return BALANCE.rules.upgrades.drakegeant.room;
  if (b.type === 'portetemporelle') return ABILITIES.couloir.supply!;
  // Z Barge: supply carried, by tier (Z.doc).
  const transport = (b.def as UnitDef).transport;
  if (transport) return transport[b.tier - 1];
  return (b.def as BuildingDef | UnitDef).bunker ?? 0;
}

/** Who may get in: soldiers that shoot into a Scarabée, anyone on foot into a Fortin (06/12); into a Barge or a Dirigeable, any ground unit, its
 * workers too, each taking its supply's room (équilibreur 23-24/11, every side). */
export function boards(this: World, e: Entity, b: Entity): boolean {
  const d = e.def as UnitDef;
  // No shelter within a carried shelter: a Scarabée in a Dirigeable takes nobody, and goes in only empty.
  if (b.inside || ((b.def as UnitDef).transport && this.load(e) > 0)) return false;
  // Z Barge: any ground unit of its side, machines too.
  // The Drake géant (équilibreur 05/12): 6 of supply, or one god alone, which takes it all.
  if (b.type === 'drakegeant') return !flies(e) && (!(e.def as UnitDef).levels || this.load(b) === 0);
  // Porte temporelle (Adrien 20/12): as a ground transport, but no Orbe plasma.
  if (b.type === 'portetemporelle') return !flies(e) && e.type !== 'orbemob';
  // The Transporteur takes infantry only, light or heavy, no vehicle (Adrien 22/12, backlog 518).
  if (b.type === 'transporteur') return !flies(e) && ['BL', 'BA'].includes(clsOf(e));
  if ((b.def as UnitDef).transport) return !flies(e);
  // Z Refuge (notice): the Intelligence shelters its drones, and only them; the Assimilateur takes 3 to run fully, the
  // Dieux' Puits 4 Esprits.
  if ((b.def as BuildingDef).dropoff || (b.def as BuildingDef).energyRate) return !!d.worker;
  // Équilibreur 06/12: anyone on foot takes shelter in a Fortin, a Légionnaire, a Belluaire or a Serf too; only the
  // shooters fire from it (shelter).
  if (b.type === 'fortin') return !d.mechanical && !d.beast && !flies(e);
  // Refuge of the Caserne and the Caserne volante (Adrien 20/12): its Serfs only, four of them, as in the Conseil.
  if ((b.def.kind === 'building' || b.type === 'conseilitinerant') && abilitiesOf(b.def as BuildingDef).includes('refuge')) return !!d.worker;
  if (d.worker || d.mechanical || d.beast) return false;
  return (this.fightsWith(e)?.range ?? 0) > 1;
}

/** A god's next level, its price and seconds. Gaïa's (Bienfaits de l'expansion, Adrien 27/12): the Antres her side has
 * standing add up, 10 % off for the first, 9 for the second and so on, 1 for each from the tenth, 99 at most; rounded up. */
export function levelOffer(this: World, g: Entity): { cost: Cost; seconds: number } {
  const lv = (g.def as UnitDef).levels!;
  const [cost, seconds] = [lv.cost[g.lvl - 1], lv.time[g.lvl - 1]];
  if (g.type !== 'gaia') return { cost, seconds };
  const { first, least, max } = BALANCE.rules.upgrades.bienfaits;
  let antres = 0;
  for (const b of this.entities.values()) if (b.type === 'antre' && b.owner === g.owner && b.hp > 0 && b.buildLeft === 0) antres++;
  let off = 0;
  for (let i = 0; i < antres; i++) off += Math.max(least, first - i);
  const left = 100 - Math.min(max, off);
  const cut = (n: number) => idiv(n * left + 99, 100);
  return { cost: { minerals: cut(cost.minerals), energy: cut(cost.energy) }, seconds: cut(seconds) };
}

/** What plans the Humains' production (Planification industrielle): each Grand Conseil, the Conseil Itinérant too. */
const PLANNERS = ['grandconseil', 'conseilitinerant'];

/** Training time in ticks, the Caserne's shortened by Entraînement groupé. */
export function trainTime(this: World, b: Entity, type: string): number {
  // One ordered keeps its time, as its price: an Antre raised or lost meanwhile changes neither, nor its bar.
  if (type === 'niveau' && (b.def as UnitDef).levels) return ticks(((b.queue.includes('niveau') && b.levelPaid) || this.levelOffer(b)).seconds);
  // A god summons in its base time divided by its level (XC.doc 2008); a building raised by Gaïa keeps her level only
  // to materialise faster.
  const t = idiv(ticks((DEFS[type] as UnitDef | UpgradeDef).buildTime), b.def.kind === 'unit' ? b.lvl : 1);
  // Not a building's own growth, a unit or not (the Conseil Itinérant's 80 s).
  if (DEFS[type].kind !== 'unit' || (b.def as BuildingDef).morphs?.includes(type)) return t;
  let speedup = b.type === 'caserne' && this.level(b.owner, 'entrainementgroupe') ? BALANCE.rules.upgrades.entrainementSpeedup : 0;
  // Z.doc: the Intelligence suprême turns drones out in 75 % of their time (Production accélérée).
  if (b.type === 'supreme') speedup += BALANCE.rules.z.supremeSpeedup;
  const time = idiv(t * (100 - speedup), 100);
  // Planification industrielle (the balancer, 2026-11-22): while a Grand Conseil stands, every unit but the Serf is made
  // 10 % faster (its speed, so its time divided by 1.1). Adrien, mail of 29/12: several Grands Conseils add up, to 50 % at
  // most; 10 % each, so five of them at most count (his answer of 30/12, Q139).
  if (type === 'serf') return time;
  const U = BALANCE.rules.upgrades;
  let councils = 0;
  for (const g of this.entities.values()) if (g.owner === b.owner && PLANNERS.includes(g.type) && g.buildLeft === 0 && g.hp > 0) councils++;
  return councils ? idiv(time * 100, 100 + Math.min(U.grandConseilMax, councils * U.grandConseilSpeedup)) : time;
}

/** What a site does once it stands finished, however it got there (built, or at once in Bac à sable: World.hurry). */
export function completed(this: World, b: Entity): void {
  // Équilibreur 26/11: the Orbe plasma, once there, floats free. Adrien, mail of 29/12: it no longer moves by itself
  // (speed 0 in balance.json). Only the slow drift goes, its Redéploiement is kept (his answer of 30/12, Q138).
  if (b.type === 'orbe') this.transmute(b, 'orbemob');
  if (REHOOK_HOSTS.includes(b.type)) this.rehook(b);
}

/**
 * Point 321: an Orbe de commandement, a Trône, a Portail or a Psycho-assembleur (backlog 385) raised where one of its
 * type stood hooks onto the modules that outlived that one, its owner's, each at its place: its extensions work again,
 * a research queue paused there goes on.
 */
export function rehook(this: World, b: Entity): void {
  for (const [ext, type, [dx, dy]] of MODULES[b.type] ?? []) {
    for (const m of this.entities.values()) {
      if (m.type !== type || m.owner !== b.owner || m.tx !== b.tx + dx || m.ty !== b.ty + dy || m.buildLeft > 0 || m.hp <= 0 || this.entities.has(m.host)) continue;
      if (this.moduleShut(b, ext) === MODULES_FULL) return;
      m.host = b.id;
      if (!b.exts.includes(ext)) b.exts.push(ext);
    }
  }
}

/** A building and the finished modules hooked onto it (point 321, GRID_HOSTS), from any of them: one under a Bouclier
 * de plasma covers them all (the mail: « tous ses addons construits »; one still rising is left out). Anything else:
 * itself. */
export function moduleGroup(this: World, e: Entity): Entity[] {
  const host = (e.def as BuildingDef).moduleOf ? this.entities.get(e.host) : e;
  if (!host || !GRID_HOSTS.includes(host.type)) return [e];
  return [host, ...[...this.entities.values()].filter((m) => m.host === host.id && (m.def as BuildingDef).moduleOf && m.buildLeft === 0)];
}

/** What the rules stop of a Z building off its creep; none on it. An Assimilateur's weapon fires there all the same
 * (Adrien 27/12, Q101). */
function offCreep(w: World, b: Entity): { shoots: boolean; produces: boolean; energy: boolean } | undefined {
  const def = b.def as BuildingDef;
  if (def.faction !== 'z' || (!def.needsPower && !def.addon) || w.onCreep(b)) return undefined;
  const rule = BALANCE.rules.z.offCreep;
  return def.energyRate ? { ...rule, shoots: true } : rule;
}

export function operate(this: World, b: Entity): void {
  if (this.inert(b)) return; // Bac à sable: neither shoots, mends nor makes anything
  if (b.buildLeft > 0) {
    // An extension's module rises with its research, on its building's clock (below), not by itself.
    if ((b.def as BuildingDef).moduleOf) return;
    if (!(b.def as BuildingDef).warp && !(b.def as BuildingDef).absorbs) return;
    // An Isdaris site whose construction zone is lost is gone, nothing paid back (équilibreur 24/11).
    // Checked every 10 ticks, and on the tick it would be done (Codex 26/11: one finished between two checks).
    if ((b.def as BuildingDef).faction === 'isdaris' && (b.def as BuildingDef).needsPower && (this.tick % 10 === 0 || b.buildLeft <= b.lvl) && !this.powered(b.owner, b.x, b.y)) {
      this.say(b.owner, `Zone de construction perdue : ${b.def.name} annulé${b.def.name.endsWith('e') ? 'e' : ''}.`);
      b.hp = 0;
      return;
    }
    // Materialising (Isdaris) or assembling (Z): builds itself, hp and shield filling up.
    const total = this.buildTicks(b);
    // Called down by Gaïa at level N: N steps a tick.
    for (let s = 0; s < b.lvl && b.buildLeft > 0; s++) {
      b.buildLeft--;
      this.grow(b, total);
    }
    if (b.buildLeft === 0) {
      b.shield = b.maxShield;
      this.say(b.owner, `${(b.def as BuildingDef).absorbs ? 'Assemblage' : 'Matérialisation'} terminé${(b.def as BuildingDef).absorbs ? '' : 'e'} : ${b.def.name}.`, 'done');
      this.completed(b);
    }
    return;
  }
  const def = b.def as BuildingDef;
  // Z Gel électronique, Isdaris Bouclier de plasma: neither shoots nor produces while frozen or phased; a Z building
  // off its creep neither (équilibreur 22/11).
  if (b.frozen > 0 || b.phased > 0) return;
  // Proposition 6 (provisional): what a Z building off its creep stops doing (all of it), its hp kept.
  const off = offCreep(this, b);
  // Defences (Orbe plasma) shoot the closest enemy unit in range.
  // An Orbe plasma being redeployed does not shoot (équilibreur 24/11).
  const attack = (off && !off.shoots) || b.muted > 0 ? undefined : this.weapon(b);
  if (attack && b.cooldown === 0) {
    const f = b.focus ? this.entities.get(b.focus) : undefined;
    if (b.focus && (!f || f.hp <= 0 || f.inside)) b.focus = 0;
    // The target pointed out while it is seen and not under a Bouclier de plasma (Codex 26/11), else the nearest enemy.
    const aimed = f && f.hp > 0 && !f.inside && !(f.phased > 0 && f.def.kind === 'building') && this.sees(b.owner, f) && this.gap(b, f) <= toFp(attack.range) && hits(attack, f) && !this.sanded(b, f, attack);
    const t = aimed ? f : this.enemyNear(b, toFp(attack.range), true, attack);
    if (t && (!b.kit || reaches(attack, flies(t)))) {
      b.cooldown = ticks(attack.cooldown);
      this.hit(b, t, attack);
    }
  }
  // Z Tourelle with a Réparateur: mends the most hurt machines and buildings in its reach (mendAround).
  if (!(off && !off.shoots)) this.mendAround(b);
  // Each worker inside adds a quarter of the full rate: the Assimilateur's 3 drones on top of the 25 % it runs at alone
  // (notice), the Puits' 4 Esprits from nothing (balance designer 2026-11-22).
  // Quarters of work pile up tick by tick, so a crew coming in or out changes only the ticks after it.
  if (def.energyRate && !(off && !off.energy)) {
    b.timer += def.bunker ? 4 - def.bunker + this.load(b) : 4;
    const full = ticks(1 / def.energyRate) * 4;
    if (b.timer >= full) {
      // Its well runs dry at last (équilibreur 24/11: 7500 in each).
      const well = [...this.entities.values()].find((w) => w.type === 'puits' && w.tx === b.tx && w.ty === b.ty);
      if (well && well.amount <= 0) b.timer = 0;
      else {
        b.timer -= full;
        this.players[b.owner].energy++;
        if (well) well.amount--;
      }
    }
  }
  // A module whose building fell does nothing till one of its type is raised there again (point 321, backlog 385): the
  // Laboratoire's or the Totem's research waits, neither lost nor paid back.
  if (this.unplugged(b)) return;
  if (!(off && !off.produces)) this.produce(b);
}

/**
 * The weapon a finished building fires now: none while frozen, phased or silenced, nor for a Z one off its creep that
 * the rules stop from shooting (as in the building's tick below). A paused god waits on these only (Codex 29/11).
 */
export function firing(this: World, b: Entity): ReturnType<World['weapon']> {
  if (b.buildLeft > 0 || b.frozen > 0 || b.phased > 0 || b.muted > 0) return undefined;
  const off = offCreep(this, b);
  return off && !off.shoots ? undefined : this.weapon(b);
}

/** Whether soldiers inside a building shoot out of it (a Fortin's garrison, as in the passengers' tick below). */
export function garrisonShoots(this: World, b: Entity): boolean {
  if (flies(b)) return false;
  // Not a melee fighter, in for shelter only (équilibreur 06/12).
  for (const u of this.entities.values()) if (u.inside === b.id && u.hp > 0 && !(u.def as UnitDef).worker && (this.fightsWith(u)?.range ?? 0) > 1) return true;
  return false;
}

/** Training, research and morphing through the queue of a building, or of a god (Dieux). */
export function produce(this: World, b: Entity): void {
  // A rally point on a thing moves with it while it is seen, so its last known place is where it was last seen.
  if (b.rallyTarget && b.rally) {
    const t = this.entities.get(b.rallyTarget);
    if (t && (t.owner < 0 || this.sees(b.owner, t))) {
      b.rally.x = t.x;
      b.rally.y = t.y;
    }
  }
  // A module fallen this tick, not yet buried: what needs it stops now, before anything is made (Codex 13/12).
  if (b.queue.length && MODULES[b.type]) for (const [ext] of MODULES[b.type]) if ((this.moduleOf(b, ext)?.hp ?? 1) <= 0) this.unhook(b, ext);
  // Miniportail (notice: a second production building), Assembleur inférieur (point 321): the unit second in the queue is made alongside the first.
  // The first waiting for room in the supply: it starts once there is, and nothing runs meanwhile.
  if (b.stalled) {
    if (b.queue.length && !this.roomFor(b.owner, b.queue[0])) {
      // A god resumed, or let go by mayResume, while the room went meanwhile: paused again, not frozen (Fable review, 14/12).
      if (this.busy(b)) [b.paused, b.calmUntil] = [true, 0];
      return;
    }
    b.stalled = false;
  }
  if (!b.trainLeft2 && b.queue.length > 1 && this.twoLines(b) && this.roomFor(b.owner, b.queue[1])) b.trainLeft2 = this.trainTime(b, b.queue[1]);
  // Its time left kept while it cannot run (its Totem lost): it comes first with it (next).
  if (b.trainLeft2 && this.twoLines(b) && --b.trainLeft2 === 0) {
    const [type] = b.queue.splice(1, 1);
    const [kit] = b.kits.splice(1, 1);
    if (DEFS[type].kind === 'upgrade') this.finish(b, type);
    else this.deliver(b, type, kit ?? '');
  }
  // The module of the extension being researched: as far on as its research.
  const rising = b.queue.length && MODULES[b.type] ? this.moduleOf(b, b.queue[0]) : undefined;
  if (rising && rising.hp > 0 && rising.buildLeft > 0) {
    rising.buildLeft--;
    this.grow(rising, this.buildTicks(rising));
  }
  if (b.queue.length && --b.trainLeft <= 0) {
    const type = b.queue.shift()!;
    const kit = b.kits.shift() ?? '';
    // Till next() lets it start, the new first counts in the supply only if the second line had started it: a
    // Cuve génétique's twin, delivered meanwhile, is not refused for a unit not begun (Fable review, 13/12).
    const carried = b.trainLeft2;
    b.trainLeft2 = 0;
    b.stalled = !carried;
    this.finish(b, type, kit);
    this.next(b, carried);
  }
}

/** Whether the second of a queue runs alongside the first: two units with a Miniportail on a Portail, or an Assembleur
 * inférieur on a Psycho-assembleur (point 321, équilibreur 12/12: « permet de produire deux unités simultanément dans le
 * Psycho-Assembleur »). The research is the Laboratoire's and the Totem's own: no unit and research at once in one queue. */
export function twoLines(this: World, b: Entity): boolean {
  const [a, c] = b.queue;
  // Raising an extension, it does nothing else (équilibreur 26/11).
  if ((DEFS[a] as UpgradeDef).host) return false;
  const twin = (b.type === 'portail' && b.exts.includes('miniportail')) || (b.type === 'nanoassembleur' && b.exts.includes('assembleur'));
  return twin && DEFS[c].kind === 'unit';
}

/** What a queue's item does once done: a god's level, a morph, an extension, a research, a unit. */
export function finish(this: World, b: Entity, type: string, kit = ''): void {
  {
    if (type === 'niveau') return this.ascend(b);
    const up = DEFS[type];
    if (up.kind === 'building') return this.morph(b, type);
    // A building grown into a flying one (the Conseil Itinérant: Adrien, mail of 29/12): it leaves the ground where it
    // stood, its Serfs in shelter aboard, as a Caserne volante taking off.
    if (up.kind === 'unit' && (b.def as BuildingDef).morphs?.includes(type)) {
      this.transmute(b, type);
      return void this.say(b.owner, `Transformation terminée : ${up.name}.`, 'done');
    }
    if (up.kind === 'upgrade' && up.host) {
      // An extension: onto this building, its own. An Isdaris one adds to the building's hit points and shield (équilibreur
      // 01/12); the Humains' Forge céleste none (équilibreur 06/12).
      b.exts.push(type);
      // The module's hit points grew during research. Its shield comes online when it stands finished.
      const m = this.moduleOf(b, type);
      if (m) {
        // A module destroyed this tick is not raised again.
        if (m.hp > 0) {
          m.buildLeft = 0;
          m.shield = m.maxShield;
        }
      } else if ((b.def as BuildingDef).faction === 'isdaris') {
        const X = BALANCE.rules.upgrades.extension;
        b.maxHp += X.hp;
        b.hp += X.hp;
        b.maxShield += X.shield;
        b.shield += X.shield;
      }
      this.unlist(); // the lists of what carries a shield (World.listed)
      this.say(b.owner, `${b.def.name} : ${up.name}.`, 'done');
      return;
    }
    if (up.kind === 'upgrade') {
      // Already had (or past it): a level waiting in a Laboratoire whose Portail fell may end after the same or a higher
      // one researched elsewhere; its effects are not given twice (point 321, Fable), its cost paid back: a paused
      // research is kept « sans perte » (backlog 385, Adrien 19/12, Q21; Fable).
      if ((this.players[b.owner].upgrades[up.line] ?? 0) >= up.level) {
        // Silent, as a cancel: every event kind sounds (hud-toasts), 'done' the success's (Fable).
        this.refund(b.owner, up);
        return;
      }
      this.players[b.owner].upgrades[up.line] = up.level;
      this.say(b.owner, `Recherche terminée : ${up.name}.`, 'done');
      if (type === 'archerscomposites') for (const u of this.entities.values()) if (u.owner === b.owner && u.type === 'archer' && u.boost === 0) u.speed = this.baseSpeed(u);
      if (type === 'helicoides') for (const u of this.entities.values()) if (u.owner === b.owner && u.type === 'casernevol' && u.boost === 0) u.speed = this.baseSpeed(u);
      if (type === 'scarabeassaut') for (const u of this.entities.values()) if (u.owner === b.owner && u.type === 'scarabee' && u.boost === 0) u.speed = this.baseSpeed(u);
      if (type === 'megaespion') for (const u of this.entities.values()) if (u.owner === b.owner && u.type === 'zespion') this.fortify(u);
      if (type === 'croissance') for (const u of this.entities.values()) if (u.owner === b.owner && this.grows(u)) this.fortify(u);
      if (['cercle', 'boostgenetique', 'auraputride', 'coupuissant'].includes(type)) for (const u of this.entities.values()) if (u.owner === b.owner) this.empower(u, type);
      return;
    }
    this.deliver(b, type, kit);
  }
}

/** The first of a queue done: the next starts, from where the Miniportail's second line had brought it. */
export function next(this: World, b: Entity, carried = b.trainLeft2): void {
  // One the second line had started (`carried`: its time left) already counts; another waits for room in the supply
  // (produce).
  b.trainLeft2 = 0;
  b.stalled = true; // not counted while it is asked whether it fits
  b.stalled = b.queue.length > 0 && !carried && !this.roomFor(b.owner, b.queue[0]);
  if (b.stalled) this.say(b.owner, `Logistique insuffisante : construisez des ${SUPPLY_NAMES[this.players[b.owner].faction]}.`);
  // A god waiting so is paused, not busy: it fights and is pushed meanwhile, and summons again once there is room (mayResume).
  if (b.stalled && this.busy(b)) [b.paused, b.calmUntil] = [true, 0];
  if (b.queue.length) b.trainLeft = carried || this.trainTime(b, b.queue[0]);
}

/** A unit trained: out beside its producer, to the rally point. */
export function deliver(this: World, b: Entity, type: string, kit: string): void {
  const u = this.spawnBeside(type, b);
  // The Conseil Itinérant stays where it is 1 s as its Serf steps out on the ground (Adrien, mail of 29/12).
  if (b.type === 'conseilitinerant') b.rooted = Math.max(b.rooted, ticks(BALANCE.rules.upgrades.conseilItinerantRest));
  u.kit = kit;
  // Z Réparateur, Accumulateur: their energy, half full (shortcut: no source gives a start, the mod's casters start at half).
  const mana = this.manaOf(u);
  if (mana) u.mana = toFp(mana[1]);
  // Cuve génétique: Créatures come in pairs, the second one only if the supply has room for it (only one was queued).
  const room = type === 'creature' && b.exts.includes('cuvegenetique') ? this.supply(b.owner) : undefined;
  if (room && room.used + (DEFS.creature as UnitDef).supply <= room.max) {
    const twin = this.spawnBeside(type, b);
    this.rallyOn(twin, b);
  }
  this.rallyOn(u, b);
}

/**
 * A unit sheltering in a bunker: out of reach, it shoots from inside with one more tile of range
 * (mod: « Bonus 1 portée »); thrown out if the bunker falls.
 */
export function shelter(this: World, e: Entity): void {
  // Osiris getting up (World.rise): to be reached and told what to do again, both at once.
  if (e.inside === e.id) {
    if (e.held > 0) return;
    e.inside = 0;
    if (this.cells) this.file(e);
    return;
  }
  const b = this.entities.get(e.inside);
  // Shot down in the air, its passengers die with it (équilibreur 01/12); out of a ground one, they step out.
  if (b && b.hp <= 0 && b.def.kind === 'unit' && flies(b)) return void (e.hp = 0);
  // Out of a Porte temporelle fallen, into another of the side's, or lost (World.gateKeep, Adrien 20/12).
  if (b && b.hp <= 0 && b.type === 'portetemporelle') return;
  if (!b || b.hp <= 0) return this.leave(e);
  // Carried along; nobody shoots out of a flying transport.
  e.x = e.px = b.x;
  e.y = e.py = b.y;
  const a = this.weapon(e);
  // Drones in the Refuge only shelter.
  // Nor a melee fighter, in a Fortin for shelter only (équilibreur 06/12).
  // Nor one the Flamboiement d'Amon-Râ keeps from attacking (Adrien, mail of 29/12).
  if (e.cooldown > 0 || e.muted > 0 || !a || a.escort || a.range <= 1 || flies(b) || (e.def as UnitDef).worker) return;
  // A Fortin's soldiers shoot one tile farther (mod; équilibreur 05/12), a Scarabée's not.
  const range = toFp(a.range + (b.def.kind === 'building' ? 1 : 0) + this.rangeBonus(e)) + (b.def.kind === 'building' ? b.def.size : 1) * FP / 2;
  // The target its Scarabée was given, an ally too, once in reach (Adrien 25/12); else what comes near.
  const o = b.order;
  const named = o?.kind === 'attack' && !o.auto ? this.entities.get(o.target) : undefined;
  const given = named && named.hp > 0 && !named.inside && !(named.phased > 0 && named.def.kind === 'building') && hits(a, named) && this.gap(b, named) <= range && this.sees(e.owner, named) && !this.sanded(e, named, a);
  const t = given ? named : this.enemyNear(b, range, false, a);
  if (!t) return;
  e.cooldown = ticks(a.cooldown);
  // The passenger itself (it stands on its shelter): what comes back at it (Sphère de renvoi) hurts it, not a copy.
  this.hit(e, t, a);
  // Each passenger's shot leaves from its own corner of the shelter, a quarter of its width off the middle (équilibreur
  // 05/12: four passengers, four shots, not one on another). Drawn only: the passenger itself stays at the middle.
  const shot = this.shots.at(-1);
  if (shot && shot.x1 === b.x && shot.y1 === b.y) {
    const off = idiv(b.def.kind === 'building' ? (b.def as BuildingDef).size * FP : b.radius * 2, 4);
    shot.x1 += e.id % 2 ? off : -off;
    shot.y1 += (e.id >> 1) % 2 ? off : -off;
  }
}

/** The tile of a point; right on an edge (an even-sized building's middle), the one on the map's middle side. */
const midward = (x: number, y: number, w: number, h: number): [number, number] => {
  const t = (v: number, n: number) => (v % FP === 0 && v >= idiv(n * FP, 2) ? v / FP - 1 : tileOf(v));
  return [t(x, w), t(y, h)];
};

/** Out of a bunker, on the open tile beside it nearest the map's middle (from every corner alike). */
export function leave(this: World, e: Entity): void {
  const b = this.entities.get(e.inside);
  if (b && b.hp <= 0) this.stranded.add(e.id);
  e.inside = 0;
  // Out of a ground carrier (a Scarabée), on its level: its own tile, unless that one is shut (Fable review).
  const [x, y] =
    b?.def.kind === 'building'
      ? this.besideTile(b, { x: idiv(this.map.width * FP, 2), y: idiv(this.map.height * FP, 2) }, this.grid.level(b.tx, b.ty))
      : this.grid.nearestOpen(...midward(e.x, e.y, this.map.width, this.map.height), b && !soars(b) ? this.grid.level(tileOf(e.x), tileOf(e.y)) : -1, [(this.map.width - 1) / 2, (this.map.height - 1) / 2]);
  e.x = e.px = x * FP + FP / 2;
  e.y = e.py = y * FP + FP / 2;
  if (this.cells) this.file(e);
}

/**
 * A building site gains its hit points as it goes up: from a tenth to all of them over the build, in exact
 * steps (rounding each tick down used to leave finished buildings short), minus any damage taken meanwhile.
 */
export function grow(this: World, b: Entity, total: number): void {
  const done = total - b.buildLeft;
  const gain = idiv(b.maxHp * 9 * done, total * 10) - idiv(b.maxHp * 9 * (done - 1), total * 10);
  b.hp = Math.min(b.maxHp, b.hp + gain);
}

/** A building turned into another, in place, keeping its share of hit points and shields. */
export function morph(this: World, b: Entity, type: string): void {
  const def = DEFS[type] as BuildingDef;
  const shield = b.maxShield ? b.shield / b.maxShield : 1;
  this.retype(b, type);
  b.maxShield = def.shield ?? 0;
  b.shield = Math.round(b.maxShield * shield);
  b.cooldown = 0;
  this.say(b.owner, `Transformation terminée : ${def.name}.`, 'done');
}

/** Another type for the same entity (morph, take-off, landing, Déracinement, Élémentaire forms): its share of hit points kept. */
export function retype(this: World, e: Entity, type: string): void {
  const def = DEFS[type] as UnitDef | BuildingDef;
  const hp = e.hp / e.maxHp;
  e.type = type;
  e.def = def;
  this.unlist();
  e.maxHp = def.hp;
  e.hp = Math.max(1, Math.round(def.hp * hp));
}

/**
 * Sends a unit just out of `b` to its rally point. None: workers go mining, the others stay. On open ground: there.
 * On a thing: a field is mined by a worker, others go beside it; an energy building of its side, entered by a worker; a friendly unit is followed; a friendly building,
 * gone beside; a visible enemy, attacked (by those that can hit it). A thing gone or an enemy out of sight: its last known place.
 */
export function rallyOn(this: World, u: Entity, b: Entity): void {
  const worker = (u.def as UnitDef).worker;
  if (!b.rally) {
    const field = worker ? this.nearestField(u) : undefined;
    if (field) this.setOrder(u, { kind: 'gather', target: field.id, phase: 'go', timer: 0 });
    return;
  }
  const t = b.rallyTarget ? this.entities.get(b.rallyTarget) : undefined;
  const there = { kind: 'move', x: b.rally.x, y: b.rally.y, arrive: FP / 2 } as const;
  if (!t || (t.def.kind !== 'resource' && (t.hp <= 0 || t.inside))) return this.setOrder(u, there);
  if (t.def.kind === 'resource') {
    if (worker && t.type === 'minerai') return this.setOrder(u, { kind: 'gather', target: t.id, phase: 'go', timer: 0 });
    return this.setOrder(u, this.beside(t, b));
  }
  if (this.hostile(t.owner, u.owner)) {
    // Not an unarmed unit's reach (Prêtresse, équilibreur 05/12): it walks to the rally point.
    const w = this.fightsWith(u);
    if (w && this.sees(u.owner, t) && reaches(w, t.def.kind === 'unit' && flies(t))) return this.setOrder(u, { kind: 'attack', target: t.id, auto: false, lx: u.x, ly: u.y });
    return this.setOrder(u, there);
  }
  if (t.def.kind === 'unit') return this.setOrder(u, { kind: 'follow', target: t.id, lx: t.x, ly: t.y });
  // A Fortin (the balancer, 2026-11-22): the unit goes in, if it may and there is room.
  if (t.type === 'fortin' && t.owner === u.owner && t.buildLeft === 0 && this.boards(u, t) && this.load(t, u) <= this.room(t)) return this.setOrder(u, { kind: 'enter', target: t.id });
  // An energy building of any side (Adrien 26/12): the worker goes in to work it, as told to by hand; full, beside it.

  if (worker && (t.def as BuildingDef).energyRate && t.owner === u.owner && t.buildLeft === 0 && this.boards(u, t) && this.seatFor(u, t)) return this.setOrder(u, { kind: 'enter', target: t.id });
  this.setOrder(u, this.beside(t, b));
}

/** A walk to the edge of a building or field, a tile out, on the side facing `from`. */
export function beside(this: World, t: Entity, from: Entity): { kind: 'move'; x: number; y: number; arrive: number } {
  const half = t.def.kind === 'unit' ? t.radius : halfOf(t.def as BuildingDef) * FP;
  const dx = from.x - t.x;
  const dy = from.y - t.y;
  const len = dist(from.x, from.y, t.x, t.y) || 1;
  return { kind: 'move', x: t.x + idiv(dx * (half + FP), len), y: t.y + idiv(dy * (half + FP), len), arrive: FP / 2 };
}

/** Spawns a unit on the open tile next to a building, on the side of its rally point. */
export function spawnBeside(this: World, type: string, b: Entity): Entity {
  // Seen from every corner alike: with no rally point, toward the map's middle (it was always down and right, the back
  // of a base in the bottom-right corner); ties go to the tile left of the line from the building, not the scan order.
  const mid = { x: idiv(this.map.width * FP, 2), y: idiv(this.map.height * FP, 2) };
  if (b.def.kind === 'unit') {
    // At a god's feet, on the side of the map's middle (north, before: behind it from one corner, before it from the
    // other): the rally point, if any, is then walked to (rallyOn).
    const toward = b.x === mid.x && b.y === mid.y ? { x: b.x, y: b.y - FP } : mid;
    const d = dist(b.x, b.y, toward.x, toward.y) || 1;
    const reach = b.radius + FP;
    const at = midward(b.x + idiv((toward.x - b.x) * reach, d), b.y + idiv((toward.y - b.y) * reach, d), this.map.width, this.map.height);
    // On its own level, unless it flies (no god does: Frigg only floats in the drawing): any level, and at a cliff's
    // edge one in four came out at its foot or on top (Fable review of claude/dieux-echelle).
    const level = soars(b) ? -1 : this.grid.level(tileOf(b.x), tileOf(b.y));
    let [tx, ty] = this.grid.nearestOpen(...at, level, [(this.map.width - 1) / 2, (this.map.height - 1) / 2]);
    // Not on another plateau of its level across a gap from it (two plateaus near enough, backlog 189): the open tile of
    // its level a walk from it the fewest steps away and clear of its body, of those the nearest that spot, a tie to the
    // one left of the line from the god to it.
    const g = this.grid;
    const w = g.width;
    const home = tileOf(b.y) * w + tileOf(b.x);
    if (level >= 0 && !g.nearestDoors([home], (i) => i === ty * w + tx).length) {
      const [ax, ay] = [at[0] * FP + FP / 2, at[1] * FP + FP / 2];
      const found = g.nearestDoors([home], (i) => g.stands(i % w, Math.floor(i / w)) && g.level(i % w, Math.floor(i / w)) === level && dist((i % w) * FP + FP / 2, Math.floor(i / w) * FP + FP / 2, b.x, b.y) >= b.radius);
      const key = (i: number): [number, number, number] => {
        const [cx, cy] = [(i % w) * FP + FP / 2, Math.floor(i / w) * FP + FP / 2];
        // Then nearer the god: two as near the spot and on the same side are one tile (Fable review: the scan's order).
        return [dist(cx, cy, ax, ay), (ax - b.x) * (cy - b.y) - (ay - b.y) * (cx - b.x) < 0 ? 0 : 1, dist(cx, cy, b.x, b.y)];
      };
      const best = found.reduce((p, i) => {
        const [kp, ki] = [key(p), key(i)];
        return ki[0] < kp[0] || (ki[0] === kp[0] && (ki[1] < kp[1] || (ki[1] === kp[1] && ki[2] < kp[2]))) ? i : p;
      }, found[0] ?? -1);
      if (best >= 0) [tx, ty] = [best % w, Math.floor(best / w)];
    }
    return this.spawn(type, b.owner, tx * FP + FP / 2, ty * FP + FP / 2);
  }
  // Linked Portails (équilibreur 05/12): out by the one of the chain nearest the rally point.
  // Toward the producer's own rally point, whichever Portail it comes out by.
  const toward = b.rally ?? mid;
  if (b.type === 'portail' && b.rally) b = this.portalNet(b).reduce((q, o) => (dist(o.x, o.y, toward.x, toward.y) < dist(q.x, q.y, toward.x, toward.y) ? o : q), b);
  const [tx, ty] = this.besideTile(b, toward);
  return this.spawn(type, b.owner, tx * FP + FP / 2, ty * FP + FP / 2);
}

/**
 * The open tile round a building nearest a point (`level`: only on that level); a tie to the one furthest left of the
 * line from the building to it. Any tile left of it took a tie before, whichever came last in the scan, top-left to
 * bottom-right: the same building turned with the map gave the other tile (a Z drone out of its Assimilateur a tile
 * off, mirror-game.test, 20/12).
 */
export function besideTile(this: World, b: Entity, toward: { x: number; y: number }, level = -1): [number, number] {
  const [size, depth] = [(b.def as BuildingDef).size, depthOf(b.def as BuildingDef)];
  const [lx, ly] = [toward.x - b.x, toward.y - b.y];
  let best = this.grid.nearestOpen(b.tx + size, b.ty + depth, this.grid.level(b.tx, b.ty)); // walled in: closest open tile
  let bestD = Infinity;
  let bestSide = Infinity;
  let bestAlong = -Infinity;
  for (let y = b.ty - 1; y <= b.ty + depth; y++) {
    for (let x = b.tx - 1; x <= b.tx + size; x++) {
      if (!this.grid.open(x, y) || (level >= 0 && this.grid.level(x, y) !== level)) continue;
      const [cx, cy] = [x * FP + FP / 2, y * FP + FP / 2];
      const d = dist(cx, cy, toward.x, toward.y);
      const side = lx * (cy - b.y) - ly * (cx - b.x);
      // Still even (two tiles of a row, half a tile either side of a point on the building's axis): the one further
      // along the line. Each key holds with the map turned; only a point at the building's very middle is left to the scan.
      const along = lx * (cx - b.x) + ly * (cy - b.y);
      if (d < bestD || (d === bestD && (side < bestSide || (side === bestSide && along > bestAlong)))) [best, bestD, bestSide, bestAlong] = [[x, y], d, side, along];
    }
  }
  return best;
}

/** Tells who is inside a carrier or a bunker. Portes temporelles (Adrien 20/12 and 23/12): in each of a side's gates, all that any of them took in. */
function holds(w: World, b: Entity): (u: Entity) => boolean {
  if (b.type !== 'portetemporelle') return (u) => u.inside === b.id;
  const gates = new Set(w.listed().gates.filter((g) => g.owner === b.owner).map((g) => g.id));
  return (u) => gates.has(u.inside);
}

export function garrison(this: World, b: Entity): Entity[] {
  return [...this.entities.values()].filter(holds(this, b));
}

/** Is there a seat left for `u` in `b`? Those on their way hold theirs, as for the Refuge. */
export function seatFor(this: World, u: Entity, b: Entity): boolean {
  const held = this.load(b);
  let n = this.load(b, u);
  for (const v of this.entities.values()) if (v !== u && v.hp > 0 && !v.inside && v.order?.kind === 'enter' && v.order.target === b.id) n += this.load(b, v) - held;
  return n <= this.room(b);
}

/** What a carrier holds: units, or for a Z Barge, their supply. */
export function load(this: World, b: Entity, extra?: Entity): number {
  const barge = !!(b.def as UnitDef).transport || b.type === 'drakegeant' || b.type === 'portetemporelle';
  // A god in a Drake géant fills it (équilibreur 05/12).
  const weigh = (u: Entity) => (b.type === 'drakegeant' ? ((u.def as UnitDef).levels ? this.room(b) : Math.max(1, (u.def as UnitDef).supply)) : barge ? (u.def as UnitDef).supply : 1);
  let n = extra ? weigh(extra) : 0;
  const held = holds(this, b); // no list made: every Mine asks each tick, and the screen each frame
  for (const u of this.entities.values()) if (held(u)) n += weigh(u);
  return n;
}
