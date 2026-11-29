/**
 * Ergonomics (study of 2026-11-29, points chosen by the user): the pure logic behind the base cycle, the alert history,
 * the placement's reason and reach, the sub-group orders and the idle workers. The interface's wiring is in hud-ergo.ts.
 * Nothing here changes the simulation: it only reads the world.
 */
import { type BuildingDef, DEFS, HQ_TYPES, type UnitDef } from '../data';
import { FP, dist } from '../sim/fixed';
import type { Command, Entity, World } from '../sim/world';

/** Two presses this close are one double press (as for groups and units). */
export const DOUBLE_MS = 350;

// ---------------------------------------------------------------- base and production cycle (Backspace)

/** Our finished bases and production buildings, in the order Backspace goes through them: bases first, then by kind. */
export function cycleList(world: World, player: number): Entity[] {
  return [...world.entities.values()]
    .filter((e) => e.owner === player && e.def.kind === 'building' && e.buildLeft === 0 && (HQ_TYPES.includes(e.type) || !!(e.def as BuildingDef).trains?.length))
    .sort((a, b) => Number(!HQ_TYPES.includes(a.type)) - Number(!HQ_TYPES.includes(b.type)) || a.type.localeCompare(b.type) || a.id - b.id);
}

/** Each press picks the next of the list; a second press close behind stays on it and asks for the view. */
export class Cycler {
  private last = { id: -1, at: -Infinity };

  press(list: readonly Entity[], now: number): { id: number; focus: boolean } | null {
    if (!list.length) return null;
    if (now - this.last.at < DOUBLE_MS && list.some((e) => e.id === this.last.id)) {
      this.last = { id: this.last.id, at: -Infinity }; // a third press moves on
      return { id: this.last.id, focus: true };
    }
    const i = list.findIndex((e) => e.id === this.last.id);
    const id = list[(i + 1) % list.length].id;
    this.last = { id, at: now };
    return { id, focus: false };
  }
}

// ---------------------------------------------------------------- alert history (Space)

/** Up to this many alerts are kept; Space goes back through them, newest first. */
export const ALERTS_KEPT = 8;
/** An alert this near the last one (tiles) is the same fight: it moves that one rather than taking a place. */
const SAME_FIGHT = 8;
/** Space after this long without a press starts again from the newest. */
const WALK_RESET_MS = 4000;

export class AlertLog {
  /** Newest first. */
  readonly list: { x: number; y: number }[] = [];
  private walk = { i: -1, at: -Infinity };

  push(x: number, y: number): void {
    const near = this.list.findIndex((a) => Math.hypot(a.x - x, a.y - y) < SAME_FIGHT);
    if (near >= 0) this.list.splice(near, 1);
    this.list.unshift({ x, y });
    this.list.length = Math.min(this.list.length, ALERTS_KEPT);
    this.walk.i = -1; // a new alert: the next press goes to it
  }

  /** The next alert to look at (each press one further back), with its rank (1 = newest) and the count. */
  next(now: number): { x: number; y: number; rank: number; count: number } | null {
    if (!this.list.length) return null;
    const i = this.walk.i < 0 || now - this.walk.at > WALK_RESET_MS ? 0 : (this.walk.i + 1) % this.list.length;
    this.walk = { i, at: now };
    return { ...this.list[i], rank: i + 1, count: this.list.length };
  }
}

// ---------------------------------------------------------------- placement: reach and reason

/** How far a building reaches from its centre (tiles): its weapon, its power field or creep, its detection, its cloak. */
export function reachOf(type: string): number | undefined {
  const def = DEFS[type] as BuildingDef;
  if (def.attack) return def.size / 2 + def.attack.range;
  return def.power ?? def.detector ?? def.cloakAura;
}

/** Why `type` cannot go at (tx, ty) for `player`, in a few words (canPlace's checks, in its order); '' if it can. */
export function whyNot(world: World, type: string, tx: number, ty: number, player: number): string {
  if (world.canPlace(type, tx, ty, player)) return '';
  const def = DEFS[type] as BuildingDef;
  const cx = tx * FP + (def.size * FP) / 2;
  const cy = ty * FP + (def.size * FP) / 2;
  if (def.energyRate) {
    if (def.needsPower && def.faction !== 'z' && !world.powered(player, cx, cy)) return 'Pas de courant : hors d’un champ d’énergie';
    return 'Puits d’énergie déjà pris';
  }
  if (def.needsPower && !world.powered(player, cx, cy)) return def.faction === 'z' ? 'Hors du creep' : 'Pas de courant : hors d’un champ d’énergie';
  if (def.power && !def.dropoff && def.faction !== 'z' && !world.powerNetwork(player).some((b) => dist(b.x, b.y, cx, cy) <= (def.power! + (b.def as BuildingDef).power!) * FP)) return 'Trop loin du réseau d’énergie';
  if (HQ_TYPES.includes(type) && world.nearMinerals(tx, ty, def.size)) return 'Minerai trop proche (3 cases au moins)';
  const g = world.grid;
  let level = -2;
  for (let y = ty; y < ty + def.size; y++) {
    for (let x = tx; x < tx + def.size; x++) {
      if (!g.open(x, y)) return g.inside(x, y) && g.blocked[y * g.width + x] ? 'Emplacement occupé' : 'Terrain impraticable';
      const l = g.flatLevel(x, y);
      if (l < 0 || (level !== -2 && l !== level)) return 'Terrain en pente';
      level = l;
    }
  }
  return 'Trop près de la falaise';
}

// ---------------------------------------------------------------- sub-group orders (Tab)

/** Orders that go to the active kind only once Tab picked one (abilities already do, hud-card.ts). */
const SUB_ORDERS = new Set<Command['kind']>(['move', 'smart', 'stop', 'hold', 'patrol', 'attack']);

/**
 * An order to the selection, kept to the active kind's units; null when none of them is in it (the option « Clic droit
 * = attaque » splits a right click in two, the fighters' attack and the others' move: only the active kind's goes).
 */
export function toSubgroup(c: Command, active: string | null, world: World): Command | null {
  if (!active || !SUB_ORDERS.has(c.kind)) return c;
  const ids = c.ids.filter((id) => world.entities.get(id)?.type === active);
  return !ids.length ? null : ids.length < c.ids.length ? { ...c, ids } : c;
}

/** The kinds of a selection with how many of each, in the order Tab goes through them. */
export function subgroups(sel: readonly Entity[]): [string, number][] {
  const n = new Map<string, number>();
  for (const e of sel) n.set(e.type, (n.get(e.type) ?? 0) + 1);
  return [...n];
}

// ---------------------------------------------------------------- idle workers

/**
 * A worker with nothing to do: no order at all and not sheltering. One « half idle » (harvesting a saturated field,
 * waiting at a site) has an order and does not count (the user's choice of 2026-11-29).
 */
export function idleWorker(e: Entity, owner: number): boolean {
  return e.owner === owner && !!(e.def as UnitDef).worker && !e.order && !e.inside;
}
