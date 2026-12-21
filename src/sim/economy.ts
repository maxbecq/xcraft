/** Economy: workers gathering, fields and drop-offs. */
import { type BuildingDef, HARVEST } from '../data';
import { FP, dist, idiv, ticks } from './fixed';
import { type Order, type Entity, type World } from './world';

/** Seconds the fields (and drop-offs) a worker gave up on stay out of its choice: the way may have opened since (a building gone). */
const SKIP_SECONDS = 20;

export function gather(this: World, e: Entity, o: Extract<Order, { kind: 'gather' }>): void {
  if (o.skip && this.tick - o.skipped! >= ticks(SKIP_SECONDS)) {
    delete o.skip;
    delete o.skipped;
  }
  if (o.phase === 'return' || e.carry > 0) {
    o.phase = 'return';
    // A drop-off taken for want of a nearer one it could reach is kept until the load is in (Codex, 2026-11-26: the
    // nearer one let back into the choice, the worker turned round each time, its load never delivered).
    const kept = o.fallback ? this.entities.get(o.home ?? 0) : undefined;
    const home = kept && kept.hp > 0 && kept.owner === e.owner ? kept : (this.nearestDropoff(e, o.skip) ?? this.nearestDropoff(e));
    if (!home) return this.setOrder(e, null);
    if (home !== kept) delete o.fallback;
    // The way planned leads to the drop-off it was planned for: a closer one (just built) needs a way of its own.
    if (o.home !== home.id) {
      o.home = home.id;
      e.goal = null;
      e.stuck = 0;
    }
    const size = (home.def as BuildingDef).size;
    if (!this.reachRect(e, home.tx, home.ty, size)) {
      // No way to it (a closer one on a rise with no ramp, Codex 2026-11-26): left out a while, as a field is, so the
      // worker goes back to one it can reach; the only one left is tried still.
      const next = e.stuck > 2 ? this.nearestDropoff(e, [...(o.skip ?? []), home.id]) : undefined;
      if (next) {
        e.stuck = 0;
        o.skipped ??= this.tick;
        (o.skip ??= []).push(home.id);
        [o.home, o.fallback] = [next.id, true];
        e.goal = null;
        return;
      }
      return void this.goNear(e, home.tx, home.ty, size);
    }
    const p = this.players[e.owner];
    p.minerals += idiv(e.carry * p.handicap, 100);
    e.carry = 0;
    delete o.fallback;
    o.phase = 'go';
    e.goal = null;
  }
  let field = this.entities.get(o.target);
  if (!field || field.amount <= 0 || (!o.waits && field.miner && field.miner !== e.id && this.near(e, field, 3))) {
    // Depleted: the closest field. Busy on arrival: the closest one fewer of ours are bound for than this one; with none,
    // the worker waits its turn here (équilibreur 01/12: a third worker on two fields went back and forth, hardly mining;
    // Adrien 20/12, Q29 B: the one too many waits at its field, as in SC2). Not only the fields none is bound for: past
    // one worker a field, every extra one piled up waiting on the field it was sent to (backlog 141).
    const busy = !!field && field.amount > 0;
    let crowded: ((f: Entity) => boolean) | undefined;
    if (busy) {
      const load = this.boundFor(e);
      // Another player's worker on it counts too (sharing it with an ally's or an enemy's, it waited there), and
      // on the field it would go to as well, or two fields mined by others sent it back and forth at every tick.
      const foreign = (f: Entity) => {
        const m = this.entities.get(f.miner);
        return m && m.owner !== e.owner ? 1 : 0;
      };
      const here = (load.get(field!.id) ?? 0) + foreign(field!);
      crowded = (f) => (load.get(f.id) ?? 0) + foreign(f) >= here;
    }
    const other = this.nearestField(e, field, false, o.skip, crowded);
    if (busy && !other) o.waits = true;
    if (other) {
      if (field) this.release(e, field.id);
      field = other;
      o.target = other.id;
      e.goal = null;
      // Its wait was for the field it leaves: at the new one, busy, it looks again for one fewer are bound for.
      delete o.waits;
    } else if (!field || field.amount <= 0) {
      return this.setOrder(e, null);
    }
  }
  if (o.phase === 'go') {
    if (!this.reachRect(e, field.tx, field.ty, 1)) {
      // No way into it (cut off, or no path up its cliff): goNear counts each time it got nowhere; then another field,
      // none it gave up on before (two fields out of reach sent it back and forth, a third never tried). Found or not,
      // the count starts again: the next look, through every entity, comes as late.
      if (e.stuck > 2) {
        e.stuck = 0;
        if (!o.skip?.includes(field.id)) {
          o.skipped ??= this.tick;
          (o.skip ??= []).push(field.id);
        }
        const other = this.nearestField(e, field, true, o.skip);
        if (other) {
          this.release(e, field.id);
          field = other;
          o.target = other.id;
          e.goal = null;
          // Its wait was for the field it leaves, as above.
          delete o.waits;
        }
      }
      return void this.goNear(e, field.tx, field.ty, 1);
    }
    if (field.miner && field.miner !== e.id) return; // wait for the field
    e.stuck = 0;
    delete o.skip;
    delete o.waits;
    field.miner = e.id;
    o.phase = 'mine';
    o.timer = ticks(HARVEST.seconds);
  }
  if (o.phase === 'mine' && --o.timer <= 0) {
    const n = Math.min(HARVEST.amount, field.amount);
    field.amount -= n;
    e.carry = n;
    field.miner = 0;
    o.phase = 'return';
    e.goal = null; // the way to the field is not the way back (point 109)
    if (field.amount <= 0) this.remove(field);
  }
}

export function release(this: World, e: Entity, target: number): void {
  const f = this.entities.get(target);
  if (f?.miner === e.id) f.miner = 0;
}

export function near(this: World, e: Entity, f: Entity, tiles: number): boolean {
  return dist(e.x, e.y, f.x, f.y) <= tiles * FP;
}

/** How many of our other workers are bound for each field (to mine it, or carrying back from it). */
export function boundFor(this: World, e: Entity): Map<number, number> {
  const bound = new Map<number, number>();
  for (const u of this.entities.values()) if (u !== e && u.owner === e.owner && u.order?.kind === 'gather') bound.set(u.order.target, (bound.get(u.order.target) ?? 0) + 1);
  return bound;
}

/** Closest mineral field; with `freeOnly`, only fields nobody is mining; never one in `skip`, nor one `crowded` says is. */
export function nearestField(this: World, e: Entity, except?: Entity, freeOnly = false, skip?: number[], crowded?: (f: Entity) => boolean): Entity | undefined {
  let best: Entity | undefined;
  let bestD = 12 * FP;
  for (const f of this.listed().fields) {
    if (f === except || f.amount <= 0 || (freeOnly && f.miner) || skip?.includes(f.id) || crowded?.(f)) continue;
    const d = dist(e.x, e.y, f.x, f.y) + (f.miner ? 3 * FP : 0);
    if (d < bestD) [best, bestD] = [f, d];
  }
  return best;
}

export function nearestDropoff(this: World, e: Entity, skip?: number[]): Entity | undefined {
  let best: Entity | undefined;
  let bestD = Infinity;
  for (const b of this.listed().dropoffs) {
    if (b.owner !== e.owner || b.buildLeft > 0 || skip?.includes(b.id)) continue;
    const d = dist(e.x, e.y, b.x, b.y);
    if (d < bestD) [best, bestD] = [b, d];
  }
  return best;
}
