import { Vector3 } from 'three';
import { type BuildingDef, DEFS, depthOf, KIT } from '../data';
import { heightAt } from '../map';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import type { Effects } from './effects';
import type { EntityRenderer } from './units';
import { FLY_HEIGHT } from '../data';
import { currentBiome } from '../terrain';
import { researching } from './unitfx';

/** Where buildings give off smoke or steam: [x, y, z offset from the centre, dark smoke?]. */
const VENTS: Record<string, [number, number, number, boolean]> = {
  mine: [-0.9, 0.9, -0.7, false], // generator steam
  puits: [0, 0.2, 0, false], // energy mist rising from the well
};

/** Sparks a second of each of `n` menders: a crowd of them shares what six give off. */
export const mendRate = (n: number): number => 60 * Math.min(1, 6 / Math.max(1, n));

/** Where a worker beside what it mends touches it (tiles): the near side of its footprint or of its body; undefined while
 * still out of reach (held up on its way). */
export function mendPoint(e: Pick<Entity, 'x' | 'y' | 'radius'>, t: Pick<Entity, 'x' | 'y' | 'radius' | 'tx' | 'ty' | 'def'>): Vector3 | undefined {
  const [x, z] = [e.x / FP, e.y / FP];
  const b = t.def.kind === 'building' ? (t.def as BuildingDef) : undefined;
  const d = Math.hypot(t.x - e.x, t.y - e.y) || 1;
  const k = Math.min(1, t.radius / d);
  const p = b
    ? new Vector3(Math.min(t.tx + b.size, Math.max(t.tx, x)), 0, Math.min(t.ty + depthOf(b), Math.max(t.ty, z)))
    : new Vector3((t.x + (e.x - t.x) * k) / FP, 0, (t.y + (e.y - t.y) * k) / FP);
  return Math.hypot(p.x - x, p.z - z) <= e.radius / FP + 1.5 ? p : undefined;
}

/** This frame's sparks, smoke and fires given off by what stands on the map: serfs and drones at work, decks
 * welding, free wells, vents, burning buildings. */
export function ambientEffects(world: World, units: EntityRenderer, effects: Effects, sees: (e: Entity) => boolean, dt: number, taken: (well: Entity) => boolean): void {
  const map = world.map;
  let menders = 0;
  for (const e of world.entities.values()) if (e.order?.kind === 'repair') menders++;
  for (const e of world.entities.values()) {
    // A Caserne volante taking off or landing: its rotors blow the ground's dust out from under it, hardest near the
    // ground (at the touch when it lands); lighter as it lifts off.
    if ((e.type === 'casernevol' || e.type === 'casernevolante') && sees(e)) {
      const f = units.liftoff(e.id);
      if (f) {
        const near = Math.max(0, 1 - f.height / FLY_HEIGHT);
        const k = f.kind === 'up' ? (f.age < 1 ? 0.6 * f.age : 0.7 * near) : f.age < 1.8 ? near * near : Math.max(0, 1 - (f.age - 1.8) / 1.6);
        if (k > 0.02) {
          const b = currentBiome();
          const c = b.levels[1].clone().lerp(b.sand, 0.5).multiplyScalar(1.1);
          const x = e.x / FP;
          const z = e.y / FP;
          effects.downwash(new Vector3(x, heightAt(map, x, z), z), 2.2, k, c.getHex(), dt);
        }
      }
    }
    // A Z Déchiqueteur cutting: sparks from its saw all the while it works on its foe.
    if (e.kit === 'dechiqueteur' && e.cooldown > 0 && e.order?.kind !== undefined && 'target' in e.order && e.order.target && sees(e)) {
      const foe = world.entities.get(e.order.target);
      const near = foe && Math.hypot(foe.x - e.x, foe.y - e.y) <= e.radius + foe.radius + 1.5 * FP;
      const bite = near ? units.sawBite(e.id, new Vector3(foe.x / FP, heightAt(map, foe.x / FP, foe.y / FP) + 0.3, foe.y / FP)) : undefined;
      if (bite) effects.grind(bite.at, bite.dir, heightAt(map, bite.at.x, bite.at.z), dt);
    }
    // Serfs at work: the jackhammer bites the field or the building site; a Z drone drilling a crystal too.
    const o = e.order;
    if ((e.type === 'serf' || e.type === 'drone') && e.x === e.px && e.y === e.py && sees(e) && ((o?.kind === 'gather' && o.phase === 'mine') || o?.kind === 'construct')) {
      // A Serf in its drill pose sprays grinding sparks from its tool's point; otherwise (a Z drone, a model without
      // the pose) blue sparks at the foot of the target.
      const bit = e.type === 'serf' ? units.bit(e.id) : undefined;
      const t = world.entities.get(o.target);
      if (bit) effects.drill(bit, dt);
      else if (t) {
        const x = e.x / FP;
        const z = e.y / FP;
        const d = Math.hypot(t.x / FP - x, t.y / FP - z) || 1;
        const tx = x + ((t.x / FP - x) / d) * 0.32;
        const tz = z + ((t.y / FP - z) / d) * 0.32;
        effects.sparks(new Vector3(tx, heightAt(map, tx, tz) + 0.05, tz), dt);
      }
    }
    // A worker mending something of its side (Adrien 25/12: « de petites étincelles par exemple »): welding sparks where
    // it touches it; the Robot moissonneur's own off its arms.
    if (o?.kind === 'repair' && e.x === e.px && e.y === e.py && sees(e)) {
      const t = world.entities.get(o.target);
      const p = t && mendPoint(e, t);
      if (t && p) {
        const ground = heightAt(map, p.x, p.z);
        const r = units.reaperTips(e.id);
        if (e.type === 'moissonneur' && r) effects.reap(r.tips, r.fwd, ground, dt);
        else effects.torch(p.setY((units.footOf(t.id)?.y ?? ground) + 0.4), ground, dt, mendRate(menders), 3.5);
      }
    }
    // The Robot moissonneur at work: sparks off its arms (427).
    if (e.type === 'moissonneur' && o?.kind === 'gather' && o.phase === 'mine' && sees(e)) {
      const r = units.reaperTips(e.id);
      if (r) effects.reap(r.tips, r.fwd, heightAt(map, e.x / FP, e.y / FP), dt);
    }
    if (e.type === 'plateforme' && e.buildLeft === 0 && e.trainLeft > 0 && DEFS[e.queue[0]]?.kind === 'unit' && sees(e)) {
      // Welding on the deck while it assembles a unit: blue sparks from the tip of the arm's torch as it sweeps over
      // the socle, or, a model with no arm to follow, at a point that wanders over it.
      const a = performance.now() / 260 + e.id;
      const wx = e.x / FP + Math.cos(a * 1.7) * 0.35;
      const wz = e.y / FP + 0.1 + Math.sin(a * 1.3) * 0.3;
      const weld = units.weld(e.id) ?? new Vector3(wx, heightAt(map, e.x / FP, e.y / FP) + 0.55 + Math.abs(Math.sin(a)) * 0.35, wz);
      effects.sparks(weld, dt);
      effects.sparks(weld, dt); // twice a jackhammer's rate: a weld crackles
    }
    if (e.support & KIT.reparateur && e.hp > 0 && e.hp < e.maxHp && !e.inside && sees(e)) {
      // A Kit Réparateur at work on its hurt socle (backlog 358): hot grains from each torch as it welds, falling to the ground.
      for (const w of units.kitWelds(e.id)) effects.kitWeld(w.p, w.n, heightAt(map, e.x / FP, e.y / FP), dt);
    }
    if (e.type === 'centresocles' && researching(e) && sees(e)) {
      // The Centre de socles' arm welding the socle while a research is under way (the user, 20/12): a welding spray from
      // its torch falling onto the deck below.
      const weld = units.weld(e.id);
      if (weld) effects.torch(weld, weld.y - 0.6, dt);
    }
    if (e.type === 'puits') {
      if (!taken(e)) effects.ambient(new Vector3(e.x / FP, heightAt(map, e.x / FP, e.y / FP) + 0.2, e.y / FP), dt, false);
      continue;
    }
    if (e.def.kind !== 'building' || e.buildLeft > 0 || !sees(e)) continue;
    const vent = VENTS[e.type];
    if (vent) {
      const vx = e.x / FP + vent[0];
      const vz = e.y / FP + vent[2];
      effects.ambient(new Vector3(vx, heightAt(map, e.x / FP, e.y / FP) + vent[1], vz), dt, vent[3]);
    }
    // below a quarter, broken and burning with drawn flames instead (render/units.ts wreckStep)
    // a Humains one burns with them from half its hp down, lower (units.ts wreckStep; the user 26/12)
    if (e.hp > e.maxHp / 2 || e.hp < e.maxHp * 0.25 || (e.def as BuildingDef).faction === 'humains') continue;
    const size = e.def.size;
    const x = e.x / FP;
    const z = e.y / FP;
    effects.burn(new Vector3(x, heightAt(map, x, z) + size * 0.4, z), e.hp / e.maxHp, size, dt, e.id, (e.def as BuildingDef).faction === 'isdaris');
  }
}
