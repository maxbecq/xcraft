/** Building placement: the ghost and the grid under the cursor, and on a touch screen the pinned footprint with ✓ and ✕. */
import { Vector3 } from 'three';
import { ABILITIES, type BuildingDef, DEFS, depthOf, leavesTile, MODULES, OBSERVATION, raises, spell, type UnitDef } from '../data';
import { heightAt } from '../map';
import { addonSlots, type FreeTiles } from '../sim/buildings';
import { FP, TICK_RATE } from '../sim/fixed';
import { UNSEEN, VISIBLE } from '../sim/vision';
import { GRID_REACH } from '../render/placegrid';
import type { Entity } from '../sim/world';
import type { Hud } from './hud';
import { creepInSight, whyNot } from './ergo';
import { placeHint } from './hud-ergo';

/** The Obélisques the order goes to, all those selected; none when a robot takes it, which is held to no zone, nor for
 * the Projection spatiale. */
export function obelisksOf(h: Hud, type: string): Entity[] | undefined {
  if (type === 'obelisque') return undefined;
  const able = h.workers().filter((w) => raises(w.def as UnitDef, type));
  return able[0]?.def.kind === 'building' ? able.filter((w) => w.def.kind === 'building') : undefined;
}

/** canPlace as the player knows the ground: free where nothing was ever seen, shut by another side's creep in sight. */
function placeable(h: Hud, type: string, tx: number, ty: number, moved = false): boolean {
  return h.world.canPlace(type, tx, ty, h.player, freeAsKnown(h), moved) && (moved || !creepInSight(h.world, h.player, tx, ty, (DEFS[type] as BuildingDef).size));
}

/** The building being placed, ordered at `ground` (Shift: and kept armed for the next). */
export function place(h: Hud, ground: Vector3 | null, shift: boolean): void {
  if (!h.placing) return;
  const spot = ground && spotAt(h, h.placing, ground);
  // Z: a Pod's add-on, in the place picked among its 8 (the Pod raises it, no drone).
  const pod = addonHost(h);
  if (pod) {
    if (!spot) return;
    const slot = addonSlots(pod.tx, pod.ty, (pod.def as BuildingDef).size, (DEFS[h.placing] as BuildingDef).size).findIndex(([x, y]) => x === spot[0] && y === spot[1]);
    if (!placeable(h, h.placing, spot[0], spot[1])) return void h.notify([{ player: h.player, kind: 'error', text: 'Emplacement occupé.' }]);
    h.issue({ player: h.player, kind: 'train', ids: [pod.id], type: h.placing, slot });
    // Équilibreur 01/12: one add-on at a time, so nothing more to place on this Pod.
    h.placing = null;
    return;
  }
  // Another side's creep on view there, its source out of sight: said on the click, no worker sent (backlog 554).
  if (spot && creepInSight(h.world, h.player, spot[0], spot[1], (DEFS[h.placing] as BuildingDef).size)) {
    h.notify([{ player: h.player, kind: 'error', text: 'Impossible de construire sur le creep d’un autre camp.' }]);
    return;
  }
  // Projection spatiale d'Obélisque (Adrien 20/12): raised by no one, wherever the player sees.
  if (h.placing === 'obelisque' && h.world.players[h.player].faction === 'isdaris') {
    if (!spot) return;
    h.issue({ player: h.player, kind: 'build', ids: [], type: 'obelisque', tx: spot[0], ty: spot[1] });
    if (!shift) h.placing = null;
    return;
  }
  const worker = h.workers().find((w) => raises(w.def as UnitDef, h.placing!));
  // An extractor clicked away from any well: said, not silently dropped (the well may hide behind the main building).
  if (ground && !spot && worker) {
    h.notify([{ player: h.player, kind: 'error', text: `${DEFS[h.placing].name} : à poser sur un puits d’énergie libre (en vert).` }]);
    return;
  }
  // A Z Pod with no room for its add-on beside it would never get one.
  if (spot && worker && addonRoom(h, h.placing, spot) === null) {
    h.notify([{ player: h.player, kind: 'error', text: 'Pas de place pour l’extension du Pod.' }]);
    return;
  }
  if (spot && worker) {
    h.issue({ player: h.player, kind: 'build', ids: obelisksOf(h, h.placing)?.map((o) => o.id) ?? [worker.id], type: h.placing, tx: spot[0], ty: spot[1], queue: shift });
    h.pose?.placed(h.placing, spot[0], spot[1], worker.id);
    if (!shift) {
      h.placing = null;
      h.buildMenu = false;
      // Équilibreur 05/12: the builder stays selected after its order (it left the selection before).
    }
  }
}

export function makePinUi(h: Hud): void {
  h.pinUi.hidden = true;
  h.pinUi.innerHTML = '<button class="cmd pin-ok" aria-label="Poser" title="Poser (appui long : poser et continuer)">✓</button><button class="cmd pin-no" aria-label="Annuler" title="Annuler">✕</button>';
  document.body.append(h.pinUi);
  const ok = h.pinUi.querySelector<HTMLElement>('.pin-ok')!;
  // Placed on release; held LONG_MS or more, the order stays armed. The time held is read from the events
  // themselves (a busy frame cannot turn a tap into a long press); the timer only buzzes when it is long enough.
  const LONG_MS = 500;
  let down = -1;
  let buzz = 0;
  ok.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    down = e.timeStamp;
    clearTimeout(buzz);
    buzz = window.setTimeout(() => navigator.vibrate?.(15), LONG_MS);
  });
  ok.addEventListener('pointerup', (e) => {
    clearTimeout(buzz);
    if (down < 0) return;
    const keep = e.timeStamp - down >= LONG_MS;
    down = -1;
    h.audio.play('click');
    place(h, h.pin, keep);
  });
  for (const type of ['pointerleave', 'pointercancel']) {
    ok.addEventListener(type, () => {
      clearTimeout(buzz);
      down = -1;
    });
  }
  h.pinUi.querySelector<HTMLElement>('.pin-no')!.addEventListener('click', () => {
    h.audio.play('click');
    h.placing = null;
  });
}

/** Top-left tile for a building centred under the cursor; mines snap to the nearest well. */
/** The Pod an add-on being placed goes round, if that is what is being placed. */
function addonHost(h: Hud): Entity | undefined {
  if (!h.placing || !(DEFS[h.placing] as BuildingDef).addon || h.addonPod === null) return undefined;
  const pod = h.world.entities.get(h.addonPod);
  return pod && pod.hp > 0 && pod.owner === h.player ? pod : undefined;
}

export function spotAt(h: Hud, type: string, ground: Vector3): [number, number] | null {
  const def = DEFS[type] as BuildingDef;
  const pod = addonHost(h);
  if (pod) {
    // The place round the Pod nearest the cursor, of the 8.
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const [x, y] of addonSlots(pod.tx, pod.ty, (pod.def as BuildingDef).size, def.size)) {
      const d = Math.hypot(x + def.size / 2 - ground.x, y + def.size / 2 - ground.z);
      if (d < bestD) [best, bestD] = [[x, y], d];
    }
    return best;
  }
  if (def.addon) return null;
  if (def.energyRate) {
    let best: Entity | undefined;
    let bestD = 4 * FP;
    for (const w of h.world.entities.values()) {
      if (w.type !== 'puits' || !found(h, w)) continue; // a well never found draws no ghost
      const d = Math.hypot(w.x - ground.x * FP, w.y - ground.z * FP);
      if (d < bestD) [best, bestD] = [w, d];
    }
    return best ? [best.tx, best.ty] : null;
  }
  return [Math.round(ground.x - def.size / 2), Math.round(ground.z - def.size / 2)];
}

/**
 * For a building with add-ons (Z Pod) at `spot`: where its largest add-on would go, or null if none of its 8 places has room;
 * undefined for any other building.
 */
function addonRoom(h: Hud, type: string, spot: [number, number]): [number, number] | null | undefined {
  const def = DEFS[type] as BuildingDef;
  if (!def.addons?.length) return undefined;
  const big = [...def.addons].sort((a, b) => (DEFS[b] as BuildingDef).size - (DEFS[a] as BuildingDef).size)[0];
  return h.world.addonSpotAt(big, spot[0], spot[1], def.size, h.player, freeAsKnown(h)) ?? null;
}

/** Bac à sable: the inert enemy building being placed, if that is what is aimed. */
const inertBuilding = (h: Hud): string | null => (h.targeting && h.aimed === 'dummy' && DEFS[h.dummy]?.kind === 'building' ? h.dummy : null);

/** Its first tile for a point of the ground (an extractor: the nearest well's, if any); undefined for a unit. */
export function inertSpot(h: Hud, ground: Vector3): [number, number] | undefined {
  const type = inertBuilding(h);
  if (!type) return undefined;
  const { size, energyRate } = DEFS[type] as BuildingDef;
  return (energyRate && spotAt(h, type, ground)) || [Math.round(ground.x - size / 2), Math.round(ground.z - size / 2)];
}

/** Its ghost and footprint under the cursor, green where it can stand; true if one is being placed. */
function inertGhost(h: Hud): boolean {
  const type = inertBuilding(h);
  const at = type && h.input.aim();
  if (!type || !at) return false;
  const [tx, ty] = inertSpot(h, at)!;
  const { size } = DEFS[type] as BuildingDef;
  const ok = h.world.canPlace(type, tx, ty);
  h.pinUi.hidden = true;
  h.pin = null;
  h.grid.hide();
  h.gridKey = '';
  h.grid.slots(null);
  h.grid.footprint(tx, ty, size, ok, null);
  h.ghost.show(type, tx + size / 2, heightAt(h.map, tx + size / 2, ty + size / 2), ty + size / 2, ok, performance.now(), new Set());
  placeHint(h, type, [tx, ty], ok ? '' : 'Emplacement impossible');
  return true;
}

/** What one HUD keeps for the side it plays: each camp of a Bac à sable has seen its own things. */
function ofSide<T>(all: WeakMap<Hud, Map<number, T>>, h: Hud, fresh: () => T): T {
  let sides = all.get(h);
  if (!sides) all.set(h, (sides = new Map()));
  let m = sides.get(h.player);
  if (!m) sides.set(h.player, (m = fresh()));
  return m;
}

/** Per HUD, the wells it last saw taken by an extractor (a well never seen taken counts as free). */
const seenTaken = new WeakMap<Hud, Map<number, { tick: number; taken: Map<number, boolean> }>>();

/**
 * Which wells the player knows to be taken, as last seen: under the fog a well keeps the state it was seen in, so the
 * placement grid never shows an enemy extractor the player cannot see. Brought up to date once a tick.
 */
export function takenAsSeen(h: Hud): Map<number, boolean> {
  const m = ofSide<{ tick: number; taken: Map<number, boolean> }>(seenTaken, h, () => ({ tick: -1, taken: new Map() }));
  if (m.tick === h.world.tick) return m.taken;
  m.tick = h.world.tick;
  const w = h.world;
  const all = h.spectator || !!w.players[h.player]?.reveal;
  const on = new Map<number, Entity>();
  for (const e of w.entities.values()) if (e.def.kind === 'building' && (e.def as BuildingDef).energyRate) on.set(e.ty * w.map.width + e.tx, e);
  for (const e of w.entities.values()) {
    if (e.type !== 'puits') continue;
    const x = on.get(e.ty * w.map.width + e.tx);
    if (x && (all || w.sees(h.player, x))) m.taken.set(e.id, true);
    else if (all || w.sees(h.player, e)) m.taken.set(e.id, false);
  }
  return m.taken;
}

/** Per HUD: the ground each of the other players' buildings takes (`ground`, the same array while it stays put), and the
 * ground of those it has seen once, as last seen (one seen, then lost in the fog, counts as seen while it stays there). */
type SeenGround = { tick: number; all: boolean; ground: Map<number, { tx: number; ty: number; size: number; depth: number; tiles: number[] }>; seen: Map<number, { tiles: number[]; now: boolean }>; hidden: Set<number>; kept: Set<number>; gone: Set<number> };
const seenBuildings = new WeakMap<Hud, Map<number, SeenGround>>();

/**
 * The tiles of the buildings standing where the player has never seen them (an enemy's under the fog), and of the mineral
 * fields and wells never found: open as far as the player knows, so the ghost and its grid do not show them (points 370
 * and 371). Brought up to date once a tick.
 */
export function unseenTiles(h: Hud): Set<number> {
  return knownGround(h).hidden;
}

/** The ghost's FreeTiles (sim/buildings.ts): unseenTiles, and the module places kept by the hosts never seen alone. */
export function freeAsKnown(h: Hud): FreeTiles {
  const { hidden, kept } = knownGround(h);
  return (x, y, k) => (k ? kept : hidden).has(y * h.map.width + x);
}

/** Whether something the player saw there is gone since, out of its sight: its grey ghost still stands on screen, so the
 * footprint stays red (backlog 553: turned green, it told of its fall). */
export function ghostAt(h: Hud, tx: number, ty: number, size: number): boolean {
  const { gone } = knownGround(h);
  for (let y = ty; gone.size && y < ty + size; y++) for (let x = tx; x < tx + size; x++) if (gone.has(y * h.map.width + x)) return true;
  return false;
}

/** Was this building seen where it stands now? (Not one moved since, out of sight: its new place is not known.) */
const seenThere = (m: { ground: Map<number, { tiles: number[] }>; seen: Map<number, { tiles: number[] }> }, id: number): boolean => {
  const s = m.seen.get(id);
  return !!s && s.tiles === m.ground.get(id)?.tiles;
};

function knownGround(h: Hud): { hidden: Set<number>; kept: Set<number>; gone: Set<number> } {
  const w = h.world;
  const all = h.spectator || !!w.players[h.player]?.reveal;
  const m = ofSide<SeenGround>(seenBuildings, h, () => ({ tick: -1, all, ground: new Map(), seen: new Map(), hidden: new Set(), kept: new Set(), gone: new Set() }));
  if (m.tick === w.tick && m.all === all) return m;
  [m.tick, m.all] = [w.tick, all];
  m.hidden.clear();
  m.kept.clear();
  m.gone.clear();
  for (const e of w.entities.values()) {
    if (all) break;
    // A mineral field or a well never found (the models hide it too): its tiles open as well.
    const unfound = e.def.kind === 'resource' && !found(h, e);
    if (e.def.kind === 'unit' || e.owner === h.player) continue;
    const [size, depth] = [(e.def as BuildingDef).size, depthOf(e.def as BuildingDef)];
    let g = m.ground.get(e.id);
    if (!g || g.tx !== e.tx || g.ty !== e.ty || g.size !== size || g.depth !== depth) {
      m.ground.set(e.id, (g = { tx: e.tx, ty: e.ty, size, depth, tiles: [] }));
      for (let y = e.ty; y < e.ty + depth; y++) for (let x = e.tx; x < e.tx + size; x++) if (!leavesTile(e.type, x - e.tx, y - e.ty)) g.tiles.push(y * w.map.width + x);
    }
    const now = w.sees(h.player, e);
    const s = m.seen.get(e.id);
    if (s) s.now = now;
    if (now || (e.def.kind === 'resource' && !unfound)) {
      if (s) s.tiles = g.tiles;
      else m.seen.set(e.id, { tiles: g.tiles, now });
    }
    // Seen there, or not blocking its tiles (in the air, phased): nothing to hide.
    if (seenThere(m, e.id) || e.airborne || e.phased > 0) continue;
    for (const i of g.tiles) m.hidden.add(i);
  }
  for (const id of m.ground.keys()) if (!w.entities.has(id)) m.ground.delete(id);
  // Gone while out of sight, or moved: known once its ground is seen again.
  for (const [id, { tiles, now }] of all ? [] : m.seen) {
    const e = w.entities.get(id);
    if (e && e.def.kind !== 'unit' && (e.owner === h.player || seenThere(m, id))) continue;
    if (now || tiles.some((i) => w.vision[h.player].tiles[i] === VISIBLE)) m.seen.delete(id);
    else for (const i of tiles) m.gone.add(i);
  }
  // An enemy's energy wall out of sight, alone on its tile.
  for (const wall of all ? [] : w.walls) if (w.hostile(wall.owner, h.player)) for (const i of wall.tiles) if (w.vision[h.player].tiles[i] !== VISIBLE && w.grid.blocked[i] === 1) m.hidden.add(i);
  // The module places (reservedTiles) of the hosts never seen, but those another host keeps too.
  const shown = new Set<number>();
  for (const e of all ? [] : w.entities.values()) {
    const into = e.owner !== h.player && !seenThere(m, e.id) ? m.kept : shown;
    for (const [, type, [dx, dy]] of MODULES[e.type] ?? []) {
      const size = (DEFS[type] as BuildingDef).size;
      for (let y = e.ty + dy; y < e.ty + dy + depthOf(DEFS[type] as BuildingDef); y++) for (let x = e.tx + dx; x < e.tx + dx + size; x++) into.add(y * w.map.width + x);
    }
  }
  for (const i of shown) m.kept.delete(i);
  return m;
}

/** Has the player found this well or field (explored its tile, as the minimap and the models have it)? */
function found(h: Hud, w: Entity): boolean {
  return h.spectator || !!h.world.players[h.player]?.reveal || h.world.vision[h.player].tiles[w.ty * h.world.map.width + w.tx] !== UNSEEN;
}

/** A well the player has found and last saw free: lit on the placement grid. */
export function freeAsSeen(h: Hud, w: Entity): boolean {
  return found(h, w) && !takenAsSeen(h).get(w.id);
}

export function updateGhost(h: Hud): void {
  h.pose?.update(h.world); // absent from the tests' reduced HUDs
  takenAsSeen(h);
  unseenTiles(h); // its sightings kept up to date, placing or not
  zoneCursor(h);
  if (inertGhost(h)) return;
  // A Caserne volante about to land: the grid and footprint of where it would settle (the balancer, 2026-11-22).
  const placing = h.placing ?? (h.targeting && h.aimed === 'atterrissage' ? 'casernevolante' : null);
  const touch = !!h.placing && h.input.touching;
  if (!h.placing) h.pin = null;
  else if (touch && !h.pin) h.pin = h.input.aim()?.clone() ?? null;
  const g = placing ? (touch ? h.pin : h.input.aim()) : h.input.hover;
  const spot = placing && g ? spotAt(h, placing, g) : null;
  if (!spot) h.ghost.hide();
  h.pinUi.hidden = !(touch && spot);
  if (touch && spot && h.placing) {
    // Just below the footprint's corner nearest the camera (it looks from +x +y), kept on screen.
    const size = (DEFS[h.placing] as BuildingDef).size;
    const [x, z] = [spot[0] + size, spot[1] + size];
    const s = h.input.toScreen(new Vector3(x, heightAt(h.map, x, z), z));
    h.pinUi.style.left = `${Math.min(innerWidth - 60, Math.max(60, s.x))}px`;
    h.pinUi.style.top = `${Math.min(innerHeight - 60, Math.max(8, s.y + 10))}px`;
  }
  if (!placing || !g) {
    h.grid.hide();
    h.gridKey = '';
  }
  // The grid shows as soon as the order is armed: an extractor far from any well (no spot to snap to) still gets it,
  // the free wells lit, only without a footprint.
  if (placing && g) updateGrid(h, placing, g);
  // Placing a Pod's add-on: its 8 places drawn at once, the free ones green.
  const host = addonHost(h);
  h.grid.slots(host && h.placing ? addonSlots(host.tx, host.ty, (host.def as BuildingDef).size, (DEFS[h.placing] as BuildingDef).size).map(([tx, ty]) => ({ tx, ty, size: (DEFS[h.placing!] as BuildingDef).size, ok: placeable(h, h.placing!, tx, ty) })) : null);
  if (!spot) h.grid.noFootprint();
  if (!spot || !placing) return placeHint(h, null, null, '');
  const def = DEFS[placing] as BuildingDef;
  const size = def.size;
  const room = addonRoom(h, placing, spot);
  // An extractor's ghost: as the player last saw its well (the simulation knows an enemy one under the fog).
  const well = def.energyRate ? [...h.world.entities.values()].find((w) => w.type === 'puits' && w.tx === spot[0] && w.ty === spot[1]) : undefined;
  const open = freeAsKnown(h);
  const landing = !h.placing; // a Caserne volante: moved, not built
  const by = landing ? undefined : obelisksOf(h, placing);
  const inZone = !by || h.world.materialisable(h.player, placing, spot[0], spot[1], by);
  const ok = (well ? freeAsSeen(h, well) && !h.world.foreignCreep(h.player, spot[0], spot[1], size, true) && !creepInSight(h.world, h.player, spot[0], spot[1], size) : placeable(h, placing, spot[0], spot[1], landing) && !ghostAt(h, spot[0], spot[1], size)) && room !== null && inZone;
  let addon: { tx: number; ty: number; size: number; ok: boolean } | null = null;
  if (room !== undefined) {
    // The add-on's room: where it would go, or (none free) against the east side, in red.
    const big = Math.max(...def.addons!.map((t) => (DEFS[t] as BuildingDef).size));
    const [tx, ty] = room ?? [spot[0] + size, spot[1] + Math.floor((size - big) / 2)];
    addon = { tx, ty, size: big, ok: room !== null };
  }
  h.grid.footprint(spot[0], spot[1], size, ok, addon, def.faction === 'isdaris');
  const reason = ok ? '' : well && !freeAsSeen(h, well) ? 'Puits d’énergie déjà pris' : room === null ? 'Pas de place pour l’extension du Pod' : whyNot(h.world, placing, spot[0], spot[1], h.player, open, landing) || (inZone ? 'Emplacement occupé' : 'Hors de la zone de cet Obélisque');
  placeHint(h, placing, spot, reason);
  const cx = spot[0] + size / 2;
  const cz = spot[1] + size / 2;
  // Its modules whose place is taken, as the player knows it: orange, the building itself may still stand (the user 15/12).
  const shut = new Set((MODULES[placing] ?? []).filter(([ext]) => !h.world.moduleRoomAt(spot[0], spot[1], ext, open)).map(([, m]) => m));
  h.ghost.show(placing, cx, heightAt(h.map, cx, cz), cz, ok, performance.now(), shut);
}

/** An aimed spell's cursor: its zone's size and shape under it (the balancer, 2026-11-22), a circle of its radius. */
function zoneCursor(h: Hud): void {
  // A plain attack (A, then a click) aims at one target: no zone (équilibreur 24/11, the Créature's showed its Enfouissement's).
  const aim = h.targeting && h.scanning ? h.input.aim() : null;
  // The unit ability being aimed, or (none) the selected building's power.
  const caster = aim && [...h.input.selected].map((id) => h.world.entities.get(id)).find((e) => e && (h.aimed ? h.world.abilitiesFor(e).includes(h.aimed) : (e.def as BuildingDef).ability));
  const name = h.aimed ?? (caster ? (caster.def as BuildingDef).ability : undefined);
  const r = name && name !== 'rally' && ABILITIES[name] ? (name === 'observation' ? OBSERVATION.radius : spell(name, caster?.lvl ?? 1).radius) : undefined;
  if (aim && r) h.grid.zone(aim.x, aim.z, r);
  else h.grid.noZone();
}

/** The placement grid's tiles round the cursor, redrawn when it changes tile and once a second (sites come and go). */
export function updateGrid(h: Hud, type: string, at: Vector3): void {
  const cx = Math.floor(at.x);
  const cy = Math.floor(at.z);
  const key = `${type}|${cx}|${cy}|${Math.floor(h.world.tick / TICK_RATE)}`;
  if (key === h.gridKey) return;
  h.gridKey = key;
  // As far as the screen's corners reach on the ground (the sky beyond the map: the most it draws).
  let reach = 0;
  for (const [x, y] of [[0, 0], [innerWidth, 0], [0, innerHeight], [innerWidth, innerHeight]]) {
    const p = h.input.groundAt(x, y);
    reach = Math.max(reach, p ? Math.hypot(p.x - at.x, p.z - at.z) : GRID_REACH);
  }
  const def = DEFS[type] as BuildingDef;
  // Raised by Obélisques: in their own zones only (Adrien 22/12, backlog 515).
  const by = h.placing ? obelisksOf(h, type) : undefined;
  const net = by ? h.world.buildZones(h.player).filter((z) => by.some((o) => z.includes(o))).flat() : h.world.powerNetwork(h.player);
  const open = freeAsKnown(h);
  const creep = h.placing ? h.world.creepSources(h.player) : []; // a Caserne volante lands on any
  let fits = (x: number, y: number) => h.world.tileFits(type, x, y, h.player, net, open, !h.placing, by ? true : undefined, creep) && !creepInSight(h.world, h.player, x, y, 1, creep) && !ghostAt(h, x, y, 1);
  const wells: [number, number][] = [];
  if (def.energyRate) {
    // Extractors: the free wells light up, every other tile is red.
    const free = new Set<number>();
    for (const w of h.world.entities.values()) {
      if (w.type !== 'puits' || !freeAsSeen(h, w) || h.world.foreignCreep(h.player, w.tx, w.ty, def.size, true, creep) || creepInSight(h.world, h.player, w.tx, w.ty, def.size, creep) || (by && !h.world.materialisable(h.player, type, w.tx, w.ty, by))) continue;
      wells.push([w.tx, w.ty]);
      for (let y = w.ty; y < w.ty + def.size; y++) for (let x = w.tx; x < w.tx + def.size; x++) free.add(y * h.map.width + x);
    }
    fits = (x, y) => free.has(y * h.map.width + x);
  }
  h.grid.wells(wells, def.size);
  h.grid.cellsAt(cx, cy, reach, fits, def.faction === 'isdaris');
}
