/** Abilities: casts, aimed casts, Rappel, walls, take-off, transmutations, and the zones they leave. */
import BALANCE from '../balance.json';
import { ABILITIES, type AbilityDef, abilitiesOf, type BuildingDef, type DamageClass, DEFS, depthOf, halfOf, isGod, type Mana, WEAPONS, WEAPON_ABILITIES, RAPPEL, spell, KIT, STIM_HP, type UnitDef, weaponAt } from '../data';
import { FP, dist, idiv, speedPerTick, ticks, tileOf, toFp } from './fixed';
import { evolves, standsOn } from './movement';
import { startSite } from './setup';
import { flies, jolted, soars, type Entity, type Order, type World } from './world';
import { clsOf, type FuseImpact, kitLevel, netted } from './combat';
import { WALKS } from './commands';

/**
 * An ability's cooldown, in ticks. One that costs no energy (neither the caster's nor the player's) starts it only once
 * its effect is over (équilibreur 05/12, every side): its duration first. Not the Forme de statue (a switch, its effect
 * lasting until switched back) nor the Mine alchimique (its duration is the fuse of what it drops), nor an ultimate: the
 * Temple primordial already waits for its end, and its caster's own spells must not.
 */
export function recharge(name: string, ab: AbilityDef): number {
  const free = !ab.ultimate && ab.mana === undefined && !ab.energy && name !== 'statue' && name !== 'minealchimique';
  // Courroux keeps its recharge after the effect with the addition of an energy cost (point 357).
  return ticks(ab.cooldown) + ((free || name === 'courroux') && ab.duration > 0 ? ticks(ab.duration) : 0);
}

/** What the Allosaure's Festin may devour (équilibreur 05/12): a light infantry unit (I) of 1 supply, on the ground. */
export const edible = (t: Entity): boolean => t.def.kind === 'unit' && t.hp > 0 && !t.inside && !flies(t) && t.invuln === 0 && t.phased === 0 && clsOf(t) === 'BL' && (t.def as UnitDef).supply === 1;

/** Rappel: holds the army units around (x, y) for the channel; false if there are none. */
/** What a map forbids this player (MapFile.seats forbid): an ability does not make it either. */
const banned = (w: World, owner: number, type: string) => !!w.players[owner]?.forbid?.includes(type);

export function recall(this: World, b: Entity, x: number, y: number): boolean {
  const ids = [...this.entities.values()]
    // Any unit but the Robots moissonneurs (workers) and the Créatures (équilibreur 01/12).
    .filter((e) => e.owner === b.owner && e.def.kind === 'unit' && !e.def.worker && e.type !== 'creature' && e.held === 0 && dist(e.x, e.y, x, y) <= RAPPEL.radius * FP)
    .sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)
    .slice(0, RAPPEL.max)
    .map((e) => e.id);
  if (!ids.length) return false;
  const left = ticks(ABILITIES.rappel.duration);
  for (const id of ids) {
    const e = this.entities.get(id)!;
    this.setOrder(e, null);
    e.held = left + 1;
  }
  this.recalls.push({ owner: b.owner, from: b.id, x, y, ids, left });
  this.teleports.push({ phase: 'start', owner: b.owner, x1: x, y1: y, x2: b.x, y2: b.y, ids });
  return true;
}

/** End of a Rappel's channel: the surviving units appear on the open tiles around the Obélisque, if it still stands. */
export function land(this: World, r: World['recalls'][number]): void {
  const b = this.entities.get(r.from);
  const units = r.ids.map((id) => this.entities.get(id)).filter((e): e is Entity => !!e && e.hp > 0);
  if (!b || b.hp <= 0) {
    for (const e of units) e.held = 0;
    return;
  }
  const size = (b.def as BuildingDef).size;
  const ring: number[] = [];
  for (let ty = b.ty - 1; ty <= b.ty + size; ty++) {
    for (let tx = b.tx - 1; tx <= b.tx + size; tx++) {
      if ((tx === b.tx - 1 || tx === b.tx + size || ty === b.ty - 1 || ty === b.ty + size) && this.grid.open(tx, ty)) ring.push(tx, ty);
    }
  }
  if (!ring.length) ring.push(...this.grid.nearestOpen(b.tx + size, b.ty + size, this.grid.level(b.tx, b.ty)));
  // Nearest the map's middle first, a tie to the side left of the line from the Obélisque to it: the scan's order
  // gave the first unit the top-left tile from every corner. Doubled tile units, all whole.
  const [mx, my, ox, oy] = [this.map.width, this.map.height, 2 * b.tx + size, 2 * b.ty + size];
  const key = (i: number) => {
    const [cx, cy] = [2 * ring[i] + 1, 2 * ring[i + 1] + 1];
    const cross = (mx - ox) * (cy - oy) - (my - oy) * (cx - ox);
    return [(cx - mx) * (cx - mx) + (cy - my) * (cy - my), cross < 0 ? 0 : 1, Math.abs(cross)];
  };
  const order = ring.map((_, i) => i).filter((i) => i % 2 === 0).sort((i, j) => {
    const [a, c] = [key(i), key(j)];
    return a[0] - c[0] || a[1] - c[1] || a[2] - c[2];
  });
  units.forEach((e, i) => {
    const k = order[i % order.length];
    e.x = e.px = ring[k] * FP + FP / 2;
    e.y = e.py = ring[k + 1] * FP + FP / 2;
    e.held = ticks(RAPPEL.daze);
  });
  this.teleports.push({ phase: 'end', owner: r.owner, x1: r.x, y1: r.y, x2: b.x, y2: b.y, ids: units.map((e) => e.id) });
}

/** Mutation: the Élémentaire form each ability turns into. */
const FORMS: Record<string, string> = { formefeu: 'elementaire', formeeau: 'elemeau', formeterre: 'elemterre', formeair: 'elemair' };

/** The classes Odin's Foudre puissante holds (Adrien 25/12): I, IL, M and MM. */
export const FOUDRE_HOLDS: DamageClass[] = ['BL', 'BA', 'M', 'MM'];

const landForm = (type: string) => !(DEFS[type] as UnitDef).flying && !(DEFS[type] as UnitDef).hover;

/** The Élémentaire that would merge with this one: the nearest; over ground nobody walks on, the nearest one above
 * ground that is (Adrien 22/12, backlog 503: two over the void do not merge). */
export function fusionMate(this: World, e: Entity): Entity | undefined {
  const adrift = soars(e) && this.caught(e);
  return [...this.entities.values()]
    .filter((t) => t !== e && t.owner === e.owner && t.hp > 0 && !t.illusion && !t.inside && !this.stranded.has(t.id) && (t.type === 'elembase' || Object.values(FORMS).includes(t.type)) && this.gap(e, t) <= toFp(ABILITIES.fusion.radius!) && !(adrift && this.caught(t)))
    .sort((a, b) => this.gap(e, a) - this.gap(e, b) || a.id - b.id)[0];
}

/** An Élémentaire in the air over ground nobody walks on (a chasm, a building): not into a form that walks, nor into a
 * Golem without one above the ground (Adrien 22/12, backlog 503). For the greyed button too. */
export function groundless(this: World, e: Entity, name: string): boolean {
  if (!(name in FORMS ? landForm(FORMS[name]) : name === 'fusion') || !soars(e) || !this.caught(e)) return false;
  return name !== 'fusion' || !this.fusionMate(e);
}

/** Uses the unit's active ability if it is ready. */
/** Uses an ability on the spot (by default the unit's first one); aimed ones go through castAt. */
export function cast(this: World, e: Entity, name = (e.def as UnitDef).ability, on?: boolean): void {
  const def = e.def as UnitDef;
  const ab = name && spell(name, e.lvl);
  // Gone since the order (a caster merged into a Golem by another's Fusion earlier in the same command): no cast.
  if (this.entities.get(e.id) !== e || e.illusion) return;
  if (name === 'autosoin') {
    // Off: the healing under way stops too, else it goes on paying mana for a patient picked before. `on` given: set.
    e.autoOff = on === undefined ? !e.autoOff : !on;
    if (!e.autoOff) e.autoSkin = false;
    if (e.autoOff && e.order?.kind === 'heal') this.setOrder(e, null);
    return;
  }
  if (name === 'autoreanimation') {
    // The Alchimiste raises a fresh body in reach by itself, or only when told to (the balancer, 2026-11-22).
    e.autoRaise = !e.autoRaise;
    return;
  }
  if (!ab || this.stranded.has(e.id) || (ab.target === 'point' && name !== 'resurrection') || !this.ready(e, name) || (ab.research && !this.level(e.owner, ab.research)) || this.hushed(e, ab, name)) return;
  const around = (r: number, test: (t: Entity) => boolean) => [...this.entities.values()].filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && dist(t.x, t.y, e.x, e.y) <= toFp(r) && test(t));
  if (name === 'cone') {
    // Allies round the caster unhurt for a while (an aura: out of it, no more).
    if (e.cone === 0) this.cones++;
    e.cone = ticks(ab.duration);
  } else if (name === 'gravite') {
    e.gravity = ticks(ab.duration);
  } else if (name === 'enfouissement') {
    e.burrowed = !e.burrowed;
    this.setOrder(e, null);
  } else if (name === 'manteau') {
    // An aura round the Voyageur while it lasts, not the Voyageur itself (équilibreur 24/11): World.shrouded.
    e.veil = ticks(ab.duration);
  } else if (name === 'dephasage') {
    e.phased = ticks(ab.duration);
  } else if (name === 'decollage') {
    // Take off, or land where the ground is open (and a body fits: not between two cliff feet); either takes a moment.
    if (e.airborne) {
      // On a tile's edge, by the tiles it touches (Codex, 2026-11-26: floor took the tile after it, so a landing refused
      // on one side of the map was allowed at the turned spot): a unit towards those a body fits on, landing only where
      // every tile it then touches has room.
      const fit = standsOn(e.x, e.y).filter(([tx, ty]) => this.grid.stands(tx, ty));
      const toward = (v: number, k: 0 | 1) => (v % FP ? v : v + Math.sign(fit.reduce((n, t) => n + t[k] * FP + FP / 2 - v, 0)));
      const [x, y] = fit.length ? [toward(e.x, 0), toward(e.y, 1)] : [e.x, e.y];
      if (!fit.length || !standsOn(x, y).every(([tx, ty]) => this.grid.stands(tx, ty))) return void this.say(e.owner, 'Impossible d’atterrir ici.');
      [e.x, e.y] = [x, y];
    }
    e.airborne = !e.airborne;
    e.speed = this.baseSpeed(e); // its speed in the air or on the ground
    e.held = ticks(ab.duration);
    e.path = [];
    e.goal = null;
  } else if (name === 'coupcirculaire') {
    // A sweeping blow: every enemy on the ground within reach (poisoned too, with Lames empoisonnées).
    for (const t of [...this.entities.values()]) {
      if (t.def.kind !== 'unit' || t.hp <= 0 || t.inside || flies(t) || !this.hostile(t.owner, e.owner) || this.gap(e, t) > toFp(ab.radius!)) continue;
      this.hit(e, t, { damage: ab.damage!, range: 0.1, cooldown: 0 });
    }
  } else if (name === 'camouflage' || name === 'camouflagewalkyrie') {
    e.camo = ticks(ab.duration);
  } else if (name === 'courroux') {
    e.charged = ticks(ab.duration);
  } else if (name === 'levee') {
    // Levée de bouclier (Adrien 20/12): her side round her, she too, more armour for a while; the stronger one kept.
    for (const t of around(ab.radius!, (t) => t.owner === e.owner)) {
      t.guardArmor = Math.max(t.guard > 0 ? t.guardArmor : 0, ab.damage!);
      t.guard = ticks(ab.duration);
    }
  } else if (name === 'cridegueurre') {
    for (const t of around(ab.radius!, (t) => t.owner === e.owner)) {
      t.warPct = Math.max(t.war > 0 ? t.warPct : 0, ab.damage!);
      t.war = ticks(ab.duration);
    }
  } else if (name === 'retourasgaard') {
    // Équilibreur 05/12: still 2 s, then by the Porte d'Asgaard (World.homings), its energy spent there.
    if (!this.porte(e.owner)) return void this.say(e.owner, 'Aucune Porte d\u2019Asgaard.');
    if (this.homings.some((h) => h.id === e.id)) return;
    this.setOrder(e, null);
    e.held = Math.max(e.held, ticks(ab.duration) + 1);
    this.homings.push({ id: e.id, at: this.tick + ticks(ab.duration) });
    // No cooldown, and Thor's Courroux keeps its own (Fable 06/12).
    return void this.casts.push({ kind: name, x: e.x, y: e.y });
  } else if (name === 'mutationdrake') {
    // Équilibreur 05/12: 40 s in its cocoon (still, as a Z socle evolving), then a Drake géant (World.step: mutated).
    if (e.evolving) return;
    if (banned(this, e.owner, 'drakegeant')) return void this.say(e.owner, 'Interdit sur cette carte.');
    // Its extra supply taken at the start (Adrien 06/12).
    const s = this.supply(e.owner);
    if (s.used + (DEFS.drakegeant as UnitDef).supply - (def as UnitDef).supply > s.max) return void this.say(e.owner, "Logistique insuffisante : construisez des branches d'Yggdrasill.");
    if (!this.pay(e.owner, { cost: { minerals: ab.minerals ?? 0, energy: ab.energy ?? 0 } })) return;
    this.setOrder(e, null);
    e.evolving = ticks(ab.duration);
    e.held = Math.max(e.held, e.evolving);
  } else if (name === 'voile') {
    // Light and heavy infantry alone (Adrien 26/12): neither the gods, Frigg among them, nor the machines.
    for (const t of around(ab.radius!, (t) => t.owner === e.owner && veils(t))) t.camo = Math.max(t.camo, ticks(ab.duration));
  } else if (name!.startsWith('forme')) {
    // Mutation: another form, its wounds kept; a flyer only lands on open ground.
    const into = FORMS[name!];
    if (banned(this, e.owner, into)) return void this.say(e.owner, 'Interdit sur cette carte.');
    if (this.groundless(e, name!)) return void this.say(e.owner, 'Impossible de se poser ici.');
    this.transmute(e, into);
  } else if (name === 'fusion') {
    if (!this.canUseAbilities(e, name)) return;
    // Two Élémentaires, any forms (the base one too), merge into a Golem, which takes a while to set.
    if (banned(this, e.owner, 'golem')) return void this.say(e.owner, 'Interdit sur cette carte.');
    if (this.groundless(e, name)) return void this.say(e.owner, 'Impossible de se poser ici.');
    const other = this.fusionMate(e);
    if (!other) return void this.say(e.owner, 'Il faut un second Élémentaire tout près.');
    // Halved toward the map's middle (>> 1 rounded down, a unit off in a corner's mirror).
    const [hx, hy] = [idiv(this.map.width * FP, 2), idiv(this.map.height * FP, 2)];
    // One of them over ground nobody walks on goes all the way to the other (Adrien 22/12, backlog 503).
    const at = this.caught(other) ? e : this.caught(e) ? other : undefined;
    const [mx, my] = at ? [at.x, at.y] : [idiv(e.x + other.x - 2 * hx, 2) + hx, idiv(e.y + other.y - 2 * hy, 2) + hy];
    this.remove(other);
    this.remove(e);
    const g = this.spawn('golem', e.owner, mx, my);
    this.place(g, mx, my);
    g.held = ticks(ab.duration);
    this.casts.push({ kind: name, x: mx, y: my });
    return;
  } else if (name === 'minealchimique') {
    // Bourdon: a mine dropped on the ground under it, paid by its side.
    if (banned(this, e.owner, 'minealchimique')) return void this.say(e.owner, 'Interdit sur cette carte.');
    if (!this.pay(e.owner, { cost: BALANCE.rules.upgrades.minealchimiquePrice })) return;
    // Over a cliff or a building, the open tile nearest the map's middle, not the scan order's first: the same from every corner.
    const [ox, oy] = this.grid.nearestOpen(tileOf(e.x), tileOf(e.y), -1, [(this.map.width - 1) / 2, (this.map.height - 1) / 2]);
    this.spawn('minealchimique', e.owner, ox * FP + FP / 2, oy * FP + FP / 2);
    this.casts.push({ kind: 'posermine', x: e.x, y: e.y });
  } else if (name === 'posermine') {
    // Char Pégase: a chemical mine from its stock, under it, on the ground only; its own cooldown is the stock.
    if (e.airborne) return void this.say(e.owner, 'Les mines se posent au sol.');
    if (e.charges === 0) return void this.say(e.owner, 'Plus de mine en réserve.');
    if (banned(this, e.owner, 'minechimique')) return void this.say(e.owner, 'Interdit sur cette carte.'); // its stock kept
    e.charges--;
    this.spawnBeside('minechimique', e);
    this.casts.push({ kind: name, x: e.x, y: e.y });
    return;
  } else if (name === 'explosioncuve') {
    // The balancer (2026-11-22): 2 s between the order and the blast (the fuse burns in World.step, then cuveBlast).
    if (e.fuse === 0) e.fuse = ticks(BALANCE.rules.upgrades.explosionDelay);
    return;
  } else if (name === 'statue') {
    // To stone for 15 s that cannot be cut short (Adrien 06/12), still where it stands; its cooldown runs once back to flesh.
    if (e.statue > 0) return;
    // Its body still, its head alone turning: it strikes only before it, as it faces now (Adrien 22/12, combat.ts faces).
    this.look(e);
    if (!e.lookX && !e.lookY) [e.lookX, e.lookY] = [idiv(this.map.width * FP, 2) - e.x, idiv(this.map.height * FP, 2) - e.y];
    e.statue = ticks(ab.duration);
    if (e.order && e.order.kind !== 'attack') this.setOrder(e, null);
    e.speed = this.baseSpeed(e);
    this.casts.push({ kind: name, x: e.x, y: e.y });
    return;
  } else if (name === 'nuee') {
    e.swarm = ticks(ab.duration);
  } else if (name === 'resurrection') {
    // On its own (or asked without a point): the fallen soldier nearest her.
    if (!raise(this, e, this.raisable(e))) return;
  } else if (name === 'boosttransport') {
    // Adrien 20/12: the Transporteur at 3.8 for 15 s, over the units in its way (movement.ts aloft).
    e.boost = ticks(ab.duration);
    e.speed = speedPerTick(ab.speed!);
  } else if (name === 'zoneprotection') {
    // Adrien 20/12: its dome, round it wherever it goes, for 30 s (World.guarded).
    e.dome = ticks(ab.duration);
  } else {
    if (def.ability === 'stimulant') {
      if (e.hp <= STIM_HP) return;
      e.hp -= STIM_HP;
    }
    e.boost = ticks(ab.duration);
    e.speed = speedPerTick(def.speed * (def.ability === 'charge' ? 2 : 1.5));
  }
  if (!this.spendMana(e, name!)) e.abilityCd = recharge(name!, ab);
  this.casts.push({ kind: name!, x: e.x, y: e.y });
}

/** Whom the Voile de nuage hides. */
export const veils = (t: Entity): boolean => ['BL', 'BA'].includes(clsOf(t));

/** The first of these bodies back on their feet, at full health; false without any. */
function raise(w: World, e: Entity, fallen: World['corpses']): boolean {
  const [c] = fallen;
  if (!c) return false;
  w.corpses.splice(w.corpses.indexOf(c), 1);
  w.spawn(c.type, e.owner, c.x, c.y);
  return true;
}

/** Isis's Résurrection (équilibreur 05/12): her side's fallen infantry, light or heavy, of the last `duration` seconds
 * within her reach, or within `radius` of the point aimed at (Adrien 26/12), nearest first; never a god. The point alone
 * is held to her reach, as for Réanimation: a body may lie up to `radius` past it (provisional, his to settle: Q100). */
export function raisable(this: World, e: Entity, x = e.x, y = e.y, reach = spell('resurrection', e.lvl).range!): World['corpses'] {
  const ab = spell('resurrection', e.lvl);
  return this.corpses
    .filter((c) => {
      const d = DEFS[c.type] as UnitDef;
      return c.owner === e.owner && this.tick - c.tick < ticks(ab.duration) && dist(c.x, c.y, x, y) <= toFp(reach) && !this.hushed(e, ab, 'resurrection', c.x, c.y) && !d.unique && (d.cls === 'BL' || d.cls === 'BA') && !banned(this, e.owner, c.type);
    })
    .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.tick - b.tick);
}

/** A Sphinx back to flesh, by hand or at its time's end: its cooldown starts then (équilibreur 05/12). */
export function unstone(this: World, e: Entity): void {
  e.statue = 0;
  e.speed = this.baseSpeed(e);
  e.abilityCd = ticks(ABILITIES.statue.cooldown);
}

/** The player's finished Porte d'Asgaard (one at most, équilibreur 05/12). */
export function porte(this: World, owner: number): Entity | undefined {
  for (const b of this.entities.values()) if (b.owner === owner && b.type === 'asgaard' && b.buildLeft === 0 && b.hp > 0) return b;
  return undefined;
}

/** Retour à Asgaard's 2 s over: the god by its Porte, its energy at 0; the Porte fallen meanwhile, it stays. */
export function homeward(this: World): void {
  for (const h of this.homings) {
    if (h.at > this.tick) continue;
    h.at = -1;
    const e = this.entities.get(h.id);
    if (!e || e.hp <= 0 || this.stranded.has(e.id)) continue;
    // A shelter can also fall after the commands, before the recall completes.
    if (e.inside && (this.entities.get(e.inside)?.hp ?? 1) <= 0) continue;
    const b = this.porte(e.owner);
    if (!b) {
      this.say(e.owner, 'Retour à Asgaard : plus de Porte.');
      continue;
    }
    const arrival = this.placement(e, ...midSide(this, b, e, e.radius + FP / 2));
    if (this.hushed(e, spell('retourasgaard', e.lvl), 'retourasgaard', ...arrival)) {
      this.say(e.owner, 'Silence des ions : impossible ici.');
      continue;
    }
    if (e.inside) this.leave(e);
    this.placeAt(e, ...arrival);
    e.mana = 0;
  }
  this.homings = this.homings.filter((h) => h.at >= 0);
}

/** A Jeune Drake out of its cocoon: a Drake géant, its share of health kept (équilibreur 05/12). */
export function mutated(this: World, e: Entity): void {
  this.transmute(e, 'drakegeant');
  this.say(e.owner, 'Mutation terminée : Drake géant.', 'done');
}

/** Tempête de Zeus (équilibreur 05/12, Adrien 06/12): 7 s after the cast, half the full health plus shield (the shield
 * taken first) of all still under it, allies and buildings too, armour or not; who got out meanwhile is spared. */
export function zeusStrike(this: World, z: World['zeus'][number]): void {
  for (const t of [...this.entities.values()]) {
    if (t.def.kind === 'resource' || t.hp <= 0 || t.inside) continue;
    const building = t.def.kind === 'building';
    if (dist(t.x, t.y, z.x, z.y) > z.r + (building ? halfOf(t.def as BuildingDef) * FP : 0)) continue;
    this.hurt(t, Math.max(1, idiv((t.maxHp + t.maxShield) * (building ? z.building : z.damage), 100)), z.owner, true);
    this.shots.push({ x1: z.x, y1: z.y - 8 * FP, x2: t.x, y2: t.y, kind: 'ranged' });
  }
}

/**
 * The Flamboiement d'Amon-Râ falls (Adrien, mail of 29/12, over the équilibreur's 05/12): the enemy units of class I, IL,
 * M or MM in the zone can no longer attack for its length (`muted`); they still move and cast. Still blinded (his
 * answer of 30/12, Q141). Who left the zone meanwhile is spared.
 */
export function amonRaFlare(this: World, f: World['flares'][number]): void {
  const ab = ABILITIES.amonra;
  for (const t of this.entities.values()) {
    if (t.def.kind !== 'unit' || t.hp <= 0 || t.inside || !this.hostile(t.owner, f.owner) || !['BL', 'BA', 'M', 'MM'].includes(clsOf(t))) continue;
    if (dist(t.x, t.y, f.x, f.y) <= f.r) t.muted = t.blind = Math.max(t.muted, ticks(ab.duration));
  }
  this.casts.push({ kind: 'amonra', x: f.x, y: f.y });
}

/** An aimed ability, the caster in range of (x, y). False when there is nothing there to use it on. */
/** A point aimed at, kept on the map, half a tile inside its edge (a flyer sent off it went unseen, a beacon off it blocked a tile of another row). */
export function onMap(map: { width: number; height: number }, x: number, y: number): [number, number] {
  return [Math.min(map.width * FP - FP / 2, Math.max(FP / 2, x)), Math.min(map.height * FP - FP / 2, Math.max(FP / 2, y))];
}

const RESOLVED_AIMS = new Set([
  'gel', 'decharge', 'double', 'deflagration', 'dissipation', 'soumission', 'transfusion', 'soinsdivins',
  'foudre', 'jetdesable', 'teleportgaia', 'teleportgroupe', 'renvoi', 'acidedissolvant',
  'regenerant', 'peauderoc', 'reanimation', 'resurrection',
]);

/** Entity-targeted spells check the recipient when resolved. Point spells check the aim itself. */
export function hushedAim(this: World, e: Entity, name: string, x: number, y: number): boolean {
  const ab = spell(name, e.lvl);
  return RESOLVED_AIMS.has(name) ? this.hushed(e, ab, name) : this.hushed(e, ab, name, x, y);
}

function rockSkinAlly(t: Entity, owner: number): boolean {
  return t.owner === owner && t.def.kind === 'unit' && t.hp > 0 && !t.inside;
}

/** A named Peau de roc target remains the same unit while the caster approaches. */
export function rockSkinTarget(this: World, owner: number, id: number): Entity | undefined {
  const t = this.entities.get(id);
  return t && rockSkinAlly(t, owner) ? t : undefined;
}

/**
 * Plans both the passengers and their permitted arrivals, without moving them. `ahead`: asked before the tick's step
 * (the AI), so the walls that step ends before its commands are already open.
 * shortcut: only the walls are foreseen; a redeploy or a recall landing at the start of that step can still have the
 * command refused (nothing spent, the next think sees it). Foresee them if refusals show up in the QA logs.
 */
export function teleportArrivals(this: World, e: Entity, name: 'teleportgaia' | 'teleportgroupe', x: number, y: number, ahead = false) {
  const ending = ahead ? this.walls.filter((m) => m.left === 1).flatMap((m) => m.tiles) : [];
  for (const i of ending) this.grid.blocked[i]--;
  try {
    return teleportPlan.call(this, e, name, x, y);
  } finally {
    for (const i of ending) this.grid.blocked[i]++;
  }
}

/** Where `e` lands beside a building, `reach` past its edge, on the side toward the map's middle; a walker off a tile's edge, the same way. */
function midSide(w: World, b: Entity, e: Entity, reach: number): [number, number] {
  const [mx, my] = [w.map.width * FP / 2, w.map.height * FP / 2];
  const side = b.y !== my ? (b.y < my ? 1 : -1) : b.x <= mx ? 1 : -1;
  const mid = (v: number, m: number) => (v % FP === 0 && !soars(e) ? v + (v < m ? FP / 2 : -FP / 2) : v);
  return [mid(b.x, mx), mid(b.y + side * (halfOf(b.def as BuildingDef) * FP + reach), my)];
}

function teleportPlan(this: World, e: Entity, name: 'teleportgaia' | 'teleportgroupe', x: number, y: number) {
  const ab = spell(name, e.lvl);
  if (this.hushed(e, ab, name)) return;
  const b = [...this.entities.values()].filter((b) => b.owner === e.owner && b.def.kind === 'building' && b.hp > 0 && b.buildLeft === 0).sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)[0];
  if (!b) return;
  const solo = name === 'teleportgaia';
  const group = solo ? [e] : [...this.entities.values()].filter((t) => t.owner === e.owner && t.def.kind === 'unit' && t.hp > 0 && !t.inside && !this.stranded.has(t.id) && dist(t.x, t.y, e.x, e.y) <= toFp(ab.radius!)).slice(0, ab.max);
  const arrivals = group.map((unit) => ({ unit, position: this.placement(unit, ...midSide(this, b, unit, solo ? e.radius + FP / 2 : FP)) }));
  if (arrivals.length && arrivals.every(({ position }) => !this.hushed(e, ab, name, ...position))) return arrivals;
  // For castAt's message: refused for an arrival inside a Silence des ions, not for want of a place.
  if (arrivals.length) this.castHushed = true;
}

/** What a Décharge aimed there strikes: the enemy unit or building in view nearest the point, its body within the spell's radius. */
export function dischargeTarget(this: World, e: Entity, x: number, y: number): Entity | undefined {
  const r = toFp(ABILITIES.decharge.radius!);
  return [...this.entities.values()]
    .filter((t) => t.def.kind !== 'resource' && t.hp > 0 && !t.inside && this.hostile(t.owner, e.owner) && this.sees(e.owner, t) && dist(t.x, t.y, x, y) <= r + t.radius)
    .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0];
}

export function castAt(this: World, e: Entity, name: string, x: number, y: number, target?: number): boolean {
  this.castHushed = false;
  // Sheltered in a shelter fallen as this tick's commands began (point 349): nothing, let out since or not.
  if (this.stranded.has(e.id)) return false;
  let made: number | undefined; // the Double énergétique's copy, for its cast's effect (render)
  [x, y] = onMap(this.map, x, y);
  const ab = spell(name, e.lvl);
  // `body`: within the radius of its edge, not its middle (a unit clicked on).
  const near = (test: (t: Entity) => boolean, body = false) =>
    [...this.entities.values()]
      .filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && dist(t.x, t.y, x, y) <= toFp(ab.radius!) + (body ? t.radius : 0) && test(t))
      .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id);
  if (e.illusion) return false;
  if (this.hushedAim(e, name, x, y)) return (this.castHushed = true), false;
  // Check the resolved recipient or landing position before applying the effect.
  const targetHushed = (t: { x: number; y: number }) => (this.castHushed = this.hushed(e, ab, name, t.x, t.y));
  if (ab.ultimate) {
    // A unit the map forbids is not called, and the charge is kept (Codex, 2026-11-26: emptied for nothing).
    if (name === 'jormungand' && banned(this, e.owner, 'jormungandr')) {
      this.say(e.owner, 'Interdit sur cette carte.');
      return false;
    }
    if (!this.ultimateReady(e.owner, ab.ultimate)) {
      this.say(e.owner, `${ab.name} : pas encore chargé au Temple primordial.`);
      return true;
    }
    this.players[e.owner].ultimates![ab.ultimate] = 0;
  }
  if (name === 'gel') {
    // The enemy building nearest the point: no attack, no production, unhurt for a while.
    const b = [...this.entities.values()].filter((t) => t.def.kind === 'building' && this.hostile(t.owner, e.owner) && t.hp > 0 && dist(t.x, t.y, x, y) <= toFp(ab.radius! + halfOf(t.def as BuildingDef))).sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)[0];
    if (!b || targetHushed(b)) return false;
    b.frozen = ticks(ab.duration);
  } else if (name === 'vacarme') {
    if (banned(this, e.owner, 'vacarme')) return this.say(e.owner, 'Interdit sur cette carte.');
    const v = this.spawn('vacarme', e.owner, x - FP / 2, y - FP / 2);
    v.ttl = ticks(ab.duration);
  } else if (name === 'generebalise') {
    // Z Espion (Adrien 22/12, backlog 514; aimed, 23/12): a Balise on that tile, its creep round it for as long as it
    // stands. Refused with its reason, and nothing paid.
    const [tx, ty] = [tileOf(x), tileOf(y)];
    const no = banned(this, e.owner, 'balisecreep') ? 'Interdit sur cette carte.' : !this.canPlace('balisecreep', tx, ty, e.owner, undefined, true) ? 'Impossible de poser une balise ici.' : '';
    if (no) {
      this.say(e.owner, no);
      return true;
    }
    this.spawn('balisecreep', e.owner, tx * FP, ty * FP);
  } else if (name === 'balisez') {
    // An invulnerable beacon: sight of the zone for 50 s.
    this.scans.push({ owner: e.owner, x, y, left: ticks(ab.duration), radius: ab.radius });
  } else if (name === 'impulsion') {
    // Every unit of the zone but the Espion, flyers too (Z.doc). Its order kept, and any given meanwhile, carried out
    // once free (équilibreur 05/12); unless held by something else too.
    for (const t of near((t) => t !== e)) {
      if (t.held === 0 || jolted(t, this.tick)) t.jolt = Math.max(t.jolt, this.tick + ticks(ab.duration));
      t.held = Math.max(t.held, ticks(ab.duration));
    }
  } else if (name === 'atterrissage') {
    // Taken for a while (Soumission, Canon IEM): it may not settle and train for its holder.
    if (e.charm || e.seizedLeft) {
      this.say(e.owner, 'Pas tant qu’elle est prise.');
      return true;
    }
    const size = (DEFS.casernevolante as BuildingDef).size;
    const [tx, ty] = [tileOf(x) - (size >> 1), tileOf(y) - (size >> 1)];
    if (!this.canPlace('casernevolante', tx, ty, e.owner, undefined, true)) {
      this.say(e.owner, 'Impossible d’atterrir ici.');
      return true;
    }
    this.transmute(e, 'casernevolante', tx, ty);
    e.abilityCd = recharge(name, ab); // before it may take off again (Adrien 29/12, Q133)
    return true;
  }
  if (name === 'filet') {
    // Attraper une proie (équilibreur 05/12): the enemy under the spot, if it may be netted, held fast 5 s.
    const t = [...this.entities.values()].filter((t) => this.hostile(t.owner, e.owner) && netted(t) && this.sees(e.owner, t) && dist(t.x, t.y, x, y) <= t.radius + FP / 2).sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0];
    if (!t) return false;
    this.setOrder(t, null);
    t.held = ticks(ab.duration);
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'ranged' });
  } else if (name === 'chocmental') {
    const t = near((t) => this.hostile(t.owner, e.owner))[0];
    if (!t) return false;
    t.held = Math.max(t.held, ticks(ab.duration));
  } else if (name === 'double') {
    // An illusion (fiche « Hallucination », mod): a decoy with the same hit points, which seems to attack but deals no
    // damage (équilibreur 11/12) and does not cast.
    // Not of a worker, whose copy would still mine and build.
    const t = near((t) => t.owner === e.owner && t.type !== 'cadavre' && !(t.def as UnitDef).worker)[0];
    if (!t || targetHushed(t)) return false;
    // A tile off on the side of the map's middle (always east, before: west of it from the other corners).
    const copy = this.spawn(t.type, e.owner, t.x + (t.x < idiv(this.map.width * FP, 2) ? FP : -FP), t.y);
    made = copy.id;
    copy.ttl = ticks(ab.duration);
    copy.illusion = true;
    if (t.airborne) {
      copy.airborne = true;
      copy.speed = this.baseSpeed(copy);
    }
    copy.illusionSight = { radius: this.baseSight(t) + this.sightBonus(t), high: t.illusionSight?.high ?? soars(t) };
    copy.blind = t.blind;
    // Équilibreur 12/12 (point 323, in place of 11/12's « as hurt as the original »): whole, all its hit points and
    // shields, at the original's maximum (its upgrades).
    [copy.maxHp, copy.hp, copy.maxShield, copy.shield] = [t.maxHp, t.maxHp, t.maxShield, t.maxShield];
  } else if (name === 'redeploiement') {
    // The floating Orbe plasma (équilibreur 26/11): to a spot of the zone, 17 s still and silent, there, 17 s more.
    if (e.muted > 0) return true;
    // What it does not see there is found out at the end, as a spot taken meanwhile (backlog 553).
    if (!this.powered(e.owner, x, y) || !(this.grid.open(tileOf(x), tileOf(y)) || this.asSeen(e.owner)(tileOf(x), tileOf(y)))) {
      this.say(e.owner, 'Hors de la zone de construction.');
      return true;
    }
    const p = this.players[e.owner];
    if (p.minerals < (ab.minerals ?? 0)) {
      this.say(e.owner, 'Pas assez de minerais.');
      return true;
    }
    p.minerals -= ab.minerals ?? 0;
    e.muted = e.held = ticks(ab.duration);
    this.redeploys.push({ id: e.id, tx: tileOf(x), ty: tileOf(y), left: ticks(ab.duration) });
  } else if (name === 'concentration') {
    // Druide (équilibreur 24/11, Isdaris.doc): a block of energy no one walks through, a disc of 3, for 15 s; it does
    // not stop shots (a Mur d'énergie does).
    const tiles: number[] = [];
    const r = toFp(ab.radius!);
    for (let ty = tileOf(y - r); ty <= tileOf(y + r); ty++)
      for (let tx = tileOf(x - r); tx <= tileOf(x + r); tx++) if (this.grid.inside(tx, ty) && dist(tx * FP + FP / 2, ty * FP + FP / 2, x, y) <= r) tiles.push(ty * this.grid.width + tx);
    this.forbid(e.owner, tiles, ticks(ab.duration), true);
  } else if (name === 'ciblage') {
    // Espion (équilibreur 24/11): the enemies there now, units and buildings, marked for 30 s wherever they go.
    let any = false;
    for (const t of this.entities.values()) {
      if (t.def.kind === 'resource' || t.hp <= 0 || t.inside || !this.hostile(t.owner, e.owner) || dist(t.x, t.y, x, y) > toFp(ab.radius!) + t.radius) continue;
      t.marked = ticks(ab.duration);
      any = true;
    }
    if (!any) return false;
  } else if (name === 'couloir') {
    // Porte temporelle (Adrien 20/12): on ground a unit may walk, rising 20 s (Discord 20/12), for 100 minerals and 75
    // gas more. Its Observateur holds it (World.gates): its last gate gives way to this one.
    const size = (DEFS.portetemporelle as BuildingDef).size;
    const [tx, ty] = [tileOf(x) - (size >> 1), tileOf(y) - (size >> 1)];
    if (!this.canPlace('portetemporelle', tx, ty, e.owner)) return this.say(e.owner, `Porte temporelle : ${this.foreignCreep(e.owner, tx, ty, size) ? 'creep d’un autre camp' : 'terrain impraticable'}.`), true;
    if (!this.pay(e.owner, DEFS.portetemporelle as BuildingDef)) return true;
    const g = this.site('portetemporelle', e.owner, tx, ty);
    g.gate = e.id;
    e.gate = g.id;
  } else if (name === 'deflagration') {
    const t = [...this.entities.values()]
      .filter((t) => t.def.kind !== 'resource' && t.hp > 0 && this.hostile(t.owner, e.owner) && dist(t.x, t.y, x, y) <= toFp(ab.radius!) + t.radius)
      .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0];
    if (!t || targetHushed(t)) return false;
    this.hit(e, t, { damage: ab.damage!, range: 7, cooldown: 0 });
  } else if (name === 'decharge') {
    const t = this.dischargeTarget(e, x, y);
    if (!t || targetHushed(t)) return false;
    this.hit(e, t, weaponAt('decharge', kitLevel(e))!);
    e.cooldown = Math.max(e.cooldown, ticks(ab.cooldown)); // one rest with the blows it gives on its own
  } else if (name === 'silence') {
    this.silences.push({ x, y, r: toFp(ab.radius!), until: this.tick + ticks(ab.duration) });
  } else if (name === 'jormungand') {
    if (banned(this, e.owner, 'jormungandr')) return this.say(e.owner, 'Interdit sur cette carte.');
    const u = this.spawn('jormungandr', e.owner, x, y);
    this.place(u, x, y, [x - e.x, y - e.y]);
    // The Temple charges it again once the avatar has left the field (équilibreur 05/12).
    this.ultis.push({ owner: e.owner, m: 'scandinave', until: this.tick + u.ttl, id: u.id });
  } else if (name === 'tempetezeus') {
    // The storm over the zone, the bolts 7 s later (World.zeus, zeusStrike); the Temple waits for them to charge again.
    this.zeus.push({ owner: e.owner, x, y, r: toFp(ab.radius!), damage: ab.damage!, building: ab.building!, at: this.tick + ticks(ab.duration) });
    this.ultis.push({ owner: e.owner, m: 'grec', until: this.tick + ticks(ab.duration) });
  } else if (name === 'amonra') {
    // Adrien, mail of 29/12: shown 3 s ahead, as the Tempête de Zeus (World.flares, amonRaFlare); the Temple waits for it to end.
    this.flares.push({ owner: e.owner, x, y, r: toFp(ab.radius!), at: this.tick + ticks(ab.warn!) });
    this.ultis.push({ owner: e.owner, m: 'egyptien', until: this.tick + ticks(ab.warn! + ab.duration) });
  } else if (name === 'enraciner' || name === 'ancrer') {
    // Back into its own form at the point, where the ground allows; it fights again a few seconds later.
    if (e.charm || e.seizedLeft) {
      this.say(e.owner, 'Pas tant qu’elle est prise.');
      return true;
    }
    const into = e.type.replace(/mob$/, '');
    const size = (DEFS[into] as BuildingDef).size;
    const [tx, ty] = [tileOf(x) - (size >> 1), tileOf(y) - (size >> 1)];
    if (!this.canPlace(into, tx, ty, e.owner, undefined, true)) {
      this.say(e.owner, e.type === 'orbemob' ? 'Il faut un champ d’énergie libre.' : 'Impossible de prendre racine ici.');
      return true;
    }
    this.transmute(e, into, tx, ty);
    e.cooldown = ticks(ab.duration);
  } else if (name === 'chouette') {
    this.scans.push({ owner: e.owner, x, y, left: ticks(ab.duration), radius: ab.radius });
  } else if (name === 'dissipation') {
    const t = near((t) => t !== e)[0];
    if (!t || targetHushed(t)) return false;
    if (t.owner === e.owner) {
      // What harms an ally: held, poisoned; a cocoon (a Drake's mutation, a Z socle evolving) stays still.
      t.held = t.evolving;
      t.poison = 0;
    } else {
      // What helps an enemy; summoned ones and a Sphère de renvoi take a heavy blow.
      const summoned = t.ttl > 0 || t.reflect > 0;
      // Its own Camouflage cut short: the cooldown runs from now, not from the end it would have had.
      if (t.camo > 0 && abilitiesOf(t.def as UnitDef).some((n) => n === 'camouflage' || n === 'camouflagewalkyrie') && t.abilityCd > t.camo) t.abilityCd -= t.camo;
      t.camo = 0;
      t.war = 0;
      t.guard = 0;
      t.skin = 0;
      t.reflect = 0;
      t.invuln = 0;
      t.ferveur = 0;
      if (t.boost > 0) {
        t.boost = 0;
        t.speed = this.baseSpeed(t);
      }
      if (summoned) this.hurt(t, ab.damage!, e.owner);
    }
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'heal' });
  } else if (name === 'soumission') {
    // The enemy unit nearest the point (not a worker) changes side for a while. Never a god (Adrien 21/12, Q61): one
    // seen and clicked on (the point on his body) makes the spell miss rather than take another unit beside him.
    const aimed = near((t) => this.hostile(t.owner, e.owner) && this.sees(e.owner, t) && dist(t.x, t.y, x, y) <= t.radius, true)[0];
    if (aimed && (aimed.def as UnitDef).unique) return false;
    const t = near((t) => this.hostile(t.owner, e.owner) && !(t.def as UnitDef).unique && !(t.def as UnitDef).worker && t.charm === 0 && !t.seizedLeft)[0];
    if (!t || targetHushed(t)) return false;
    t.charmOwner = t.owner;
    t.charm = ticks(ab.duration);
    this.turn(t, e.owner);
  } else if (name === 'rayonmort') {
    // A chain (équilibreur 01/12) from the enemy the player aims at (Adrien 20/12), then each time the one nearest the
    // last victim within that victim's sight, none twice, up to 4, 6 or 8 by his level; it ends when there is none.
    const first = near((t) => this.hostile(t.owner, e.owner) && this.sees(e.owner, t), true)[0];
    if (!first || targetHushed(first)) return false;
    const hit = new Set<number>();
    let [from, next]: [Entity, Entity | undefined] = [e, first];
    while (next) {
      hit.add(next.id);
      this.hit(e, next, { damage: ab.damage!, range: 99, cooldown: 0 });
      this.shots.push({ x1: from.x, y1: from.y, x2: next.x, y2: next.y, kind: 'ranged' });
      if (hit.size >= ab.max!) break;
      from = next;
      const reach = toFp((from.def as UnitDef).sight);
      const [fx, fy] = [from.x, from.y];
      next = [...this.entities.values()]
        .filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && !hit.has(t.id) && this.hostile(t.owner, e.owner) && this.sees(e.owner, t) && !this.hushed(e, ab, name, t.x, t.y) && dist(t.x, t.y, fx, fy) <= reach)
        .sort((a, b) => dist(a.x, a.y, fx, fy) - dist(b.x, b.y, fx, fy) || a.id - b.id)[0];
    }
  } else if (name === 'transfusion' || name === 'soinsdivins') {
    // Adrien 06/12: all of Gaïa's energy, as many hp to another god of the side (or an ally's). Isis's Soins divins
    // (Adrien 20/12): a set number of them, for a set price.
    // Clicked on its body, its edge too (Fable 06/12); one already whole takes nothing.
    const t = near((t) => t !== e && !this.hostile(t.owner, e.owner) && isGod(t.def), true)[0];
    if (!t || targetHushed(t)) return false;
    if (t.hp >= t.maxHp) {
      this.say(e.owner, `${t.def.name} n\u2019est pas blessé.`);
      return true;
    }
    const hp = name === 'soinsdivins' ? ab.damage! : Math.floor(e.mana / FP);
    if (hp < 1) {
      this.say(e.owner, 'Gaïa n\u2019a plus d\u2019énergie.');
      return true;
    }
    t.hp = Math.min(t.maxHp, t.hp + hp);
    if (name === 'transfusion') e.mana = 0;
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: name === 'transfusion' ? 'ranged' : 'heal' });
  } else if (name === 'voyage' || name === 'teleport') {
    const arrival = this.placement(e, x, y);
    if (targetHushed({ x: arrival[0], y: arrival[1] })) return false;
    this.placeAt(e, ...arrival);
  } else if (name === 'foudre') {
    const t = near((t) => this.hostile(t.owner, e.owner))[0];
    if (!t || targetHushed(t)) return false;
    this.hit(e, t, { damage: ab.damage!, range: ab.range!, cooldown: 0 });
    // One foe hurt, every foe of class I, IL, M and MM in the zone held (Adrien 25/12): no god nor structure.
    for (const o of near((o) => this.hostile(o.owner, e.owner) && FOUDRE_HOLDS.includes(clsOf(o)) && !this.hushed(e, ab, name, o.x, o.y))) o.held = Math.max(o.held, ticks(ab.duration));
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'ranged' });
  } else if (name === 'lumiereardente') {
    // Living enemies only (« l'infanterie ennemie »): walking speed and rate of attack halved.
    const foes = near((t) => this.hostile(t.owner, e.owner) && !(t.def as UnitDef).mechanical);
    if (!foes.length) return false;
    for (const t of foes) this.setPace(t, ticks(ab.duration), ab.damage!, idiv(10000, ab.damage!));
  } else if (name === 'jetdesable') {
    // The enemy machine nearest the point: a tenth of its speed, ten times as long between shots.
    const t = near((t) => this.hostile(t.owner, e.owner) && !!(t.def as UnitDef).mechanical)[0];
    if (!t || targetHushed(t)) return false;
    this.setPace(t, ticks(ab.duration), ab.damage!, idiv(10000, ab.damage!));
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'ranged' });
  } else if (name === 'tempete') {
    this.storms.push({ owner: e.owner, x, y, r: toFp(ab.radius!), until: this.tick + ticks(ab.duration) });
  } else if (name === 'pluiedefeu') {
    // Équilibreur 26/11 (Warcraft III's Rain of Fire): seen at once, nothing for 2 s, then 3, 4 or 5 waves 2.5, 2 or
    // 1.5 s apart by Apollon's level, each XC's damage, friend and foe, buildings at a share of it (World.rains).
    this.rains.push({ owner: e.owner, x, y, r: toFp(ab.radius!), damage: ab.damage!, building: ab.building!, hits: ab.max!, next: this.tick + ticks(2), gap: ticks(ab.duration) });
  } else if (name === 'teleportgaia' || name === 'teleportgroupe') {
    const arrivals = this.teleportArrivals(e, name, x, y);
    if (!arrivals) return false;
    for (const { unit, position } of arrivals) this.placeAt(unit, ...position);
  } else if (name === 'renvoi') {
    const t = near((t) => t.owner === e.owner)[0];
    if (!t || targetHushed(t)) return false;
    t.reflect = ticks(ab.duration);
    t.reflectLeft = ab.max!;
  } else if (name === 'explosiftoxique') {
    // A toxic cloud (2010 sheet, mod) on any spot, a unit there or not: its damage every second to every unit in it, allies
    // too (the balancer, 2026-11-22), for its duration; clouds add up.
    this.clouds.push({ owner: e.owner, x, y, r: toFp(ab.radius!), damage: ab.damage!, hits: ab.duration, next: this.tick });
  } else if (name === 'gazeuphorisants') {
    // The infantry of the zone (I and IL), allies and enemies alike (équilibreur 05/12), walk and strike faster a while.
    const allies = near((t) => clsOf(t) === 'BL' || clsOf(t) === 'BA');
    if (!allies.length) return false;
    // At the price of a fifth of their full health (équilibreur 05/12), never the last hit point (équilibreur 23/11).
    for (const t of allies) {
      this.setPace(t, ticks(ab.duration), 100 + ab.damage!, idiv(10000, 100 + ab.damage!));
      t.hp = Math.max(Math.min(t.hp, 1), t.hp - idiv(t.maxHp * ab.drain!, 100));
    }
  } else if (name === 'acidedissolvant') {
    // A torrent of acid on the enemy building nearest the point; one that floats or has pulled up its roots too, standing
    // still (Adrien 30/12, Q155: « il faut que la cible type S soit immobile »), none in the air.
    const b = [...this.entities.values()].filter((t) => acidTarget(t) && this.hostile(t.owner, e.owner) && t.hp > 0 && dist(t.x, t.y, x, y) <= toFp(ab.radius!) + (t.def.kind === 'building' ? toFp(halfOf(t.def)) : t.radius)).sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)[0];
    if (!b || targetHushed(b)) return false;
    // Adrien, mail of 29/12: its armour counts for nothing, and the acid goes on by itself (acidDose).
    this.hurt(b, ab.damage!, e.owner, true);
    this.shots.push({ x1: e.x, y1: e.y, x2: b.x, y2: b.y, kind: 'ranged' });
    [e.acid, e.acidAt, e.acidX, e.acidY] = [b.id, this.tick + ticks(ab.repeat!), b.x, b.y];
  } else if (name === 'regenerant') {
    // One living ally, the one under the spot (équilibreur 01/12: a single target, no zone any more).
    const t = [...this.entities.values()].filter((t) => t.owner === e.owner && t.def.kind === 'unit' && t.hp > 0 && !t.inside && !(t.def as UnitDef).mechanical && dist(t.x, t.y, x, y) <= t.radius + FP / 2).sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0];
    if (!t || targetHushed(t)) return false;
    t.ferveur = ticks(ab.duration);
  } else if (name === 'peauderoc') {
    // The ally aimed at, itself included. Older commands without a picked model use the unit under the point.
    const under = (t: Entity) => rockSkinAlly(t, e.owner) && dist(t.x, t.y, x, y) <= t.radius + FP / 2;
    const t = target === undefined ? [...this.entities.values()].filter(under).sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0] : this.rockSkinTarget(e.owner, target);
    if (!t || targetHushed(t)) return false;
    if (target !== undefined) [x, y] = [t.x, t.y];
    t.skin = ticks(ab.duration);
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'heal' });
  } else if (name === 'festin') {
    // Allosaure (équilibreur 05/12): devours the unit under the spot, ally or enemy, if light infantry (I) of 1 supply:
    // dead at once; the Allosaure gains a third of its hit points, waits half of them in seconds before the next (once
    // still no more: 1.5 s after the meal).
    const t = [...this.entities.values()].filter((t) => t !== e && edible(t) && this.sees(e.owner, t) && dist(t.x, t.y, x, y) <= t.radius + FP / 2).sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0];
    if (!t) return false;
    const hp = t.hp; // its hit points left (équilibreur 06/12)
    this.creditHit(t, e.owner);
    t.shield = 0;
    t.hp = 0;
    e.hp = Math.min(e.maxHp, e.hp + idiv(hp, 3));
    e.held = Math.max(e.held, ticks(ab.duration));
    e.abilityCd = ticks(ab.duration) + ticks(hp / 2);
    this.casts.push({ kind: name, x: t.x, y: t.y });
    return true;
  } else if (name === 'resurrection') {
    if (!raise(this, e, this.raisable(e, x, y, ab.radius))) return false;
  } else if (name === 'reanimation') {
    if (banned(this, e.owner, 'cadavre')) return this.say(e.owner, 'Interdit sur cette carte.');
    const i = this.corpses.findIndex((c) => dist(c.x, c.y, x, y) <= toFp(ab.radius!));
    if (i < 0 || targetHushed(this.corpses[i])) return false;
    const [c] = this.corpses.splice(i, 1);
    const u = this.spawn('cadavre', e.owner, c.x, c.y);
    u.ttl = ticks(ab.duration);
  } else if (name === 'posedrone') {
    // Adrien 20/12: a Drone de protection set down on the spot, for 75 minerals more, gone after 35 s (its lifetime).
    if (!this.grid.open(tileOf(x), tileOf(y))) return false;
    const p = this.players[e.owner];
    if (p.minerals < (ab.minerals ?? 0)) return this.say(e.owner, 'Pas assez de minerais.'), true;
    p.minerals -= ab.minerals ?? 0;
    const d = this.spawn('droneprotecteur', e.owner, x, y);
    d.stand = true;
    made = d.id;
  } else if (name === 'tirobus') {
    // Adrien 20/12: no nearer than its minimum range; the Baliste stands still 3 s, charging, then fires the shell
    // straight to the zone's middle; its recharge starts at the impact.
    const d = dist(e.x, e.y, x, y);
    if (d < toFp(ab.min!)) return this.say(e.owner, `${ab.name} : cible trop proche.`), true;
    const charge = ticks(ab.duration);
    const flight = Math.max(1, ticks(d / FP / ab.speed!));
    e.rooted = Math.max(e.rooted, charge);
    e.cooldown = Math.max(e.cooldown, charge);
    this.shells.push({ owner: e.owner, x, y, next: this.tick + charge + flight, hits: 2 });
    e.abilityCd = charge + flight + ticks(ab.cooldown);
    this.casts.push({ kind: name, x, y });
    return true;
  } else if (name === 'napalm') {
    // Équilibreur 05/12: on a machine (M) or a heavy machine (MM) only, 75 hp off an enemy, 75 back to an ally.
    const t = near((t) => clsOf(t) === 'M' || clsOf(t) === 'MM')[0];
    if (!t) return false;
    if (this.hostile(t.owner, e.owner)) {
      this.hurt(t, ab.damage!, e.owner);
      this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'ranged' });
      t.held = Math.max(t.held, ticks(ab.duration));
    } else t.hp = Math.min(t.maxHp, t.hp + ab.damage!);
  }
  // Téléportation rapide: the teleport comes back twice as fast.
  if (name === 'filet') e.spellCd.filet = this.tick + recharge(name, ab);
  else if (!this.spendMana(e, name)) e.abilityCd = name === 'teleport' && this.level(e.owner, 'teleportrapide') ? idiv(ticks(ab.cooldown) * (100 - BALANCE.rules.upgrades.teleportrapide), 100) : recharge(name, ab);
  this.casts.push({ kind: name, x, y, id: made });
  return true;
}

/**
 * What the Acide anti-structure may be cast on: a building, or a class S unit on the ground that stands still. Still by
 * what it is doing (its order to walk, its goal), not by where it was a tick ago. One that cannot move (the Orbe plasma
 * afloat, speed 0) is still whatever order or goal it was given. None aboard a transport.
 */
const acidTarget = (t: Entity): boolean =>
  t.def.kind === 'building' || (clsOf(t) === 'S' && !flies(t) && !t.inside && ((t.def as UnitDef).speed === 0 || (!t.goal && !(t.order && WALKS.has(t.order.kind)))));

/**
 * The Réservoir's Acide anti-structure going on (Adrien, mail of 29/12): every 2 s, 25 more of its energy (which keeps
 * coming back meanwhile) for 150 more to the building, armour or not. Over when the energy runs short, when the building
 * falls or is no enemy's any more, or at any order given to the Réservoir (commands.ts); each Réservoir its own. Over
 * too when the Réservoir falls, and under a Silence des ions, where the cast itself is refused (PROVISIONAL: he does not
 * say); no dose while it is held or frozen. Over as its target leaves where it stood or takes off (Adrien 30/12, Q155:
 * an Yggdrasill that starts to walk, an Orbe plasma gone to where it redeploys, a Caserne in the air).
 */
export function acidDose(this: World, e: Entity): void {
  const ab = ABILITIES.acidedissolvant;
  const b = this.entities.get(e.acid);
  if (!b || b.hp <= 0 || e.hp <= 0 || e.inside || !this.hostile(b.owner, e.owner) || this.silenced(e.x, e.y) || flies(b) || b.inside || b.x !== e.acidX || b.y !== e.acidY) return void (e.acid = 0);
  if (this.tick < e.acidAt || e.held > 0 || e.frozen > 0) return;
  if (e.mana < toFp(ab.mana!)) return void (e.acid = 0);
  e.mana -= toFp(ab.mana!);
  this.hurt(b, ab.damage!, e.owner, true);
  this.shots.push({ x1: e.x, y1: e.y, x2: b.x, y2: b.y, kind: 'ranged' });
  e.acidAt = this.tick + ticks(ab.repeat!);
}

/** The kinds of zone spells that deal damage: two of a kind do not add up, two of different kinds each bite (Adrien 30/12, Q151). */
export const ZONE = { pluie: 0, toxique: 1, flaque: 2, vacarme: 3 } as const;

/**
 * Zone spells of one kind do not add up (équilibreur 03/12; Adrien 30/12, Q151: « ce sont uniquement pour deux sorts
 * similaires que les effets ne se cumulent pas »): what one hurt in the last second, no other of its kind hurts again.
 */
export function zoneFree(this: World, t: Entity, kind: number): boolean {
  // A game kept from before the kinds has none yet.
  const hits = (t.zoneHits ??= [-1e9, -1e9, -1e9, -1e9]);
  if (this.tick - hits[kind] < ticks(1)) return false;
  hits[kind] = this.tick;
  return true;
}

/** The toxic clouds hurt the units in them, allies too, once a second; a spent cloud goes. A Pluie de feu's waves too. */
export function poisonClouds(this: World): void {
  for (const r of this.rains) {
    if (r.next > this.tick) continue;
    for (const t of [...this.entities.values()]) {
      if (t.hp <= 0 || t.inside || t.def.kind === 'resource') continue;
      // A unit by its centre, as the spell always reached (Codex, 2026-11-26), a building by its footprint.
      if (t.def.kind === 'unit' ? dist(t.x, t.y, r.x, r.y) <= r.r : dist(t.x, t.y, r.x, r.y) <= r.r + halfOf(t.def as BuildingDef) * FP) {
        if (!this.zoneFree(t, ZONE.pluie)) continue;
        this.hurt(t, t.def.kind === 'unit' ? r.damage : idiv(r.damage * r.building, 100), r.owner);
      }
    }
    this.casts.push({ kind: 'pluiedefeu', x: r.x, y: r.y });
    r.hits--;
    r.next = this.tick + r.gap;
  }
  this.rains = this.rains.filter((r) => r.hits > 0);
  for (const c of this.clouds) {
    if (c.next > this.tick) continue;
    // Allies and enemies alike (the balancer, 2026-11-22).
    for (const t of this.entities.values()) if (t.def.kind === 'unit' && t.hp > 0 && !t.inside && !(c.ground && flies(t)) && dist(t.x, t.y, c.x, c.y) <= c.r + t.radius && this.zoneFree(t, c.ground ? ZONE.flaque : ZONE.toxique)) {
      // The puddle of acid bites whatever the armour (Adrien 30/12, Q140).
      this.hurt(t, c.damage, c.owner, !!c.ground);
    }
    c.hits--;
    c.next = this.tick + ticks(1);
  }
  this.clouds = this.clouds.filter((c) => c.hits > 0);
}

/** A chemical mine (2010 sheet): when an enemy walker comes within 1, it blows up, its full damage on a zone of 2. */
export function mineTrigger(this: World, m: Entity, impacts?: FuseImpact[]): boolean {
  if (m.hp <= 0 || m.inside || this.stranded.has(m.id)) return false;
  const ab = ABILITIES.posermine;
  const r = toFp(ab.radius!);
  const foes = [...this.entities.values()].filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && !flies(t) && this.hostile(t.owner, m.owner) && dist(t.x, t.y, m.x, m.y) <= r + t.radius);
  if (!foes.some((t) => dist(t.x, t.y, m.x, m.y) <= r / 2 + t.radius)) return false;
  for (const t of foes) this.hit(m, t, { damage: ab.damage!, range: 99, cooldown: 0 }, impacts);
  this.casts.push({ kind: 'minechimique', x: m.x, y: m.y });
  if (!impacts) m.hp = 0;
  return true;
}

/** A Bourdon's alchemical mine at the end of its fuse: every enemy walker and building of the zone, 80 to the living and
 * the machines, 160 to the massive machines and the buildings (équilibreur 23/11). */
export function mineBlast(this: World, m: Entity, impacts?: FuseImpact[]): void {
  if (m.hp <= 0 || m.inside || this.stranded.has(m.id)) return;
  const ab = ABILITIES.minealchimique;
  const r = toFp(ab.radius!);
  const blast = { damage: ab.damage!, vs: ab.vs, range: 99, cooldown: 0 };
  for (const t of [...this.entities.values()]) {
    // Équilibreur 01/12: allies too.
    // Not another mine of its side: it would die without going off (Fable 02/12).
    if (t === m || t.hp <= 0 || (!this.hostile(t.owner, m.owner) && (t.type === 'minealchimique' || t.type === 'minechimique'))) continue;
    if (t.def.kind === 'building' ? this.gap(m, t) <= r : t.def.kind === 'unit' && !t.inside && !flies(t) && dist(t.x, t.y, m.x, m.y) <= r + t.radius) this.hit(m, t, blast, impacts);
  }
  this.casts.push({ kind: 'minechimique', x: m.x, y: m.y });
}

/** The Réservoir's Explosion suicidaire, its fuse burnt: every unit on the ground and every building around, friend or
 * foe, take the blast, armour or not (allied buildings too: Adrien, mail of 29/12). */
export function cuveBlast(this: World, e: Entity, impacts: FuseImpact[]): void {
  const ab = ABILITIES.explosioncuve;
  for (const t of [...this.entities.values()]) {
    if (t === e || t.def.kind === 'resource' || t.hp <= 0 || t.inside || (t.def.kind === 'unit' && flies(t))) continue;
    if (this.gap(e, t) <= toFp(ab.radius!)) impacts.push({ source: e, target: t, damage: ab.damage! });
  }
  this.casts.push({ kind: 'explosioncuve', x: e.x, y: e.y });
}

/**
 * A Canon orbital shot lands: it spares nothing under it, whatever its armour or its shield's (Adrien 28/12: « 1200 points
 * de dégâts sans prise en compte de l'armure (1200 infligés dans tous les cas) »). His answer to Q124 (A):
 * the other protections (invulnerable, phased, Drone protecteur, Régénérant, Nuage de nanites) still count.
 */
export function orbitalHit(this: World, s: World['strikes'][number]): void {
  const ab = ABILITIES.canonorbital;
  for (const t of [...this.entities.values()]) if (t.def.kind !== 'resource' && t.hp > 0 && !t.inside && dist(t.x, t.y, s.x, s.y) <= toFp(ab.radius!)) this.hurt(t, ab.damage!, s.owner, true);
  this.casts.push({ kind: 'canonorbital', x: s.x, y: s.y });
}

/**
 * A wave of a Tir d'obus énergétique (Adrien 20/12): its damage to every unit and building in the zone, allies and its
 * own side too, whatever their class; at the first, the machines (M, MM) still standing are held 3 s.
 */
export function shellHit(this: World, s: World['shells'][number]): void {
  const ab = ABILITIES.tirobus;
  const first = s.hits === 2;
  for (const t of [...this.entities.values()]) {
    if (t.def.kind === 'resource' || t.hp <= 0 || t.inside || dist(t.x, t.y, s.x, s.y) > toFp(ab.radius!)) continue;
    this.hurt(t, ab.damage!, s.owner);
    if (first && t.hp > 0 && t.def.kind === 'unit' && (clsOf(t) === 'M' || clsOf(t) === 'MM')) t.held = Math.max(t.held, ticks(ab.duration));
  }
  s.hits--;
  s.next = this.tick + ticks(ab.delay!);
  this.casts.push({ kind: 'tirobus', x: s.x, y: s.y });
}

/** Of two paces in percent, the stronger: the farther from 100 %. */
const strong = (a: number, b: number) => (Math.abs(a - 100) >= Math.abs(b - 100) ? a : b);

/**
 * A change of pace for `left` ticks: walking speed and time between blows in percent of the usual. Over one still
 * running, each value keeps the stronger of the two and the time the longer.
 */
export function setPace(this: World, t: Entity, left: number, move: number, atk: number): void {
  if (t.pace > 0) [left, move, atk] = [Math.max(left, t.pace), strong(t.paceMove, move), strong(t.paceAtk, atk)];
  t.pace = left;
  t.paceMove = move;
  t.paceAtk = atk;
  if (t.boost === 0) t.speed = this.baseSpeed(t);
}

/** The pace in force, walking and time between blows in percent: the stronger of its timed one and Gravité's aura. */
export function paceOf(this: World, e: Entity): [number, number] {
  const g = ABILITIES.gravite;
  const [move, atk] = e.pace > 0 ? [e.paceMove, e.paceAtk] : [100, 100];
  return e.heavy > 0 ? [strong(move, 100 - g.damage!), strong(atk, g.max!)] : [move, atk];
}

/**
 * Puts a unit at (x, y), or on the nearest open tile there for a walker; it stops what it was doing. A point on a tile's
 * edge touches two tiles (four on a corner): floor took the one after it, so a scene and its turn came out either side
 * (Codex, point 122). Given `dir` (Jörmungand, the Couloir temporel), the tile nearest the point, then the one ahead
 * along it, then the one on its right: all unchanged by the map turned round. Without, as before. The
 * point's tile blocked at the map's very centre, nearestOpen leans the same way (Codex final, 2026-11-27: its scan
 * order sent a Jörmungand called on a Forge there north, west, south and east with the turn).
 */
export function place(this: World, t: Entity, x: number, y: number, dir?: [number, number]): void {
  this.placeAt(t, ...this.placement(t, x, y, dir));
}

/** Resolves placement without changing orders or position. */
export function placement(this: World, t: Entity, x: number, y: number, dir?: [number, number]): [number, number] {
  if (!soars(t) && !dir) {
    // No way given (a group teleported, an unload): as ever, so a group sent to one point lands together (Codex
    // final 5, 2026-11-27: two Moissonneurs carried onto a cliff's edge, each its own way, came out a level apart).
    const [ox, oy] = this.grid.nearestOpen(tileOf(x), tileOf(y), -1, [(this.map.width - 1) / 2, (this.map.height - 1) / 2]);
    [x, y] = [ox * FP + FP / 2, oy * FP + FP / 2];
  } else if (!soars(t) && dir) {
    const centre: [number, number] = [(this.map.width - 1) / 2, (this.map.height - 1) / 2];
    const [C, D] = [(this.map.width * FP) / 2, (this.map.height * FP) / 2];
    let [dx, dy] = dir;
    // No way at all (at the map's very centre, cast on itself): the line from the centre to the owner's start
    // (Codex, 2026-11-27: a Jörmungand called there came out north-west whatever the turn).
    const home = !dx && !dy ? startSite(this, t.owner) : undefined;
    if (home) [dx, dy] = [home[0] * FP + 2 * FP - C, home[1] * FP + 2 * FP - D];
    let best: number[] | null = null;
    let at: [number, number] = [0, 0];
    for (const [sx, sy] of standsOn(x, y)) {
      const [ox, oy] = this.grid.nearestOpen(Math.min(this.map.width - 1, Math.max(0, sx)), Math.min(this.map.height - 1, Math.max(0, sy)), -1, centre, [centre[0] + dx / FP, centre[1] + dy / FP]);
      const [px, py] = [ox * FP + FP / 2 - x, oy * FP + FP / 2 - y];
      const key = [px * px + py * py, -(px * dx + py * dy), dx * py - dy * px < 0 ? 0 : 1];
      const i = best ? key.findIndex((v, n) => v !== best![n]) : 0;
      if (i >= 0 && (!best || key[i] < best[i])) [best, at] = [key, [ox, oy]];
    }
    [x, y] = [at[0] * FP + FP / 2, at[1] * FP + FP / 2];
  }
  return [x, y];
}

export function placeAt(this: World, t: Entity, x: number, y: number): void {
  t.x = t.px = x;
  t.y = t.py = y;
  if (this.cells) this.file(t); // teleported: findable at its new spot this tick
  t.path = [];
  t.goal = null;
  this.setOrder(t, null);
}

/**
 * Mur d'énergie: a line of tiles across (x, y), square to the caster's direction, blocked for a while.
 * Walkers caught on it are pushed off.
 */
export function wall(this: World, owner: number, from: Entity, x: number, y: number, half: number, left: number): void {
  const d = dist(from.x, from.y, x, y) || 1;
  const [ux, uy] = [-(y - from.y) / d, (x - from.x) / d];
  const tiles = new Set<number>();
  for (let k = -half * 2; k <= half * 2; k++) {
    const [tx, ty] = [tileOf(x + Math.trunc((ux * k * FP) / 2)), tileOf(y + Math.trunc((uy * k * FP) / 2))];
    if (this.grid.inside(tx, ty)) tiles.add(ty * this.grid.width + tx);
  }
  this.forbid(owner, [...tiles], left);
}

/** Tiles no one walks through for a while (Mur d'énergie, Concentration énergétique: `field`, which lets shots by). */
export function forbid(this: World, owner: number, tiles: number[], left: number, field = false): void {
  for (const i of tiles) this.grid.blocked[i]++;
  this.grid.changes++;
  this.walls.push(field ? { owner, tiles, left, field } : { owner, tiles, left });
  const on = new Set(tiles);
  // (not a socle evolving, which moves not at all: it walks off once hatched, as one caught under a building)
  for (const u of this.entities.values()) if (u.def.kind === 'unit' && !soars(u) && !evolves(u) && !u.inside && on.has(tileOf(u.y) * this.grid.width + tileOf(u.x))) this.place(u, u.x, u.y);
}

/** Redéploiement (équilibreur 24/11): an Orbe plasma bound for a spot of the construction zone, still and silent 17 s,
 * then there, still and silent 17 s more; paid at once, given back if its spot is taken, not if the zone is gone. */
export function redeploy(this: World, b: Entity, x: number, y: number): void {
  const ab = ABILITIES.redeploiement;
  if (b.buildLeft > 0 || b.muted > 0) return;
  const size = (b.def as BuildingDef).size;
  const [tx, ty] = [tileOf(x) - (size >> 1), tileOf(y) - (size >> 1)];
  if (!this.canPlace(b.type, tx, ty, b.owner, this.asSeen(b.owner), true)) return void this.say(b.owner, 'Hors de la zone de construction.');
  const p = this.players[b.owner];
  if (p.minerals < (ab.minerals ?? 0)) return void this.say(b.owner, 'Pas assez de minerais.');
  p.minerals -= ab.minerals ?? 0;
  b.muted = ticks(ab.duration);
  this.redeploys.push({ id: b.id, tx, ty, left: ticks(ab.duration) });
}

/** The spot taken as the Orbe would land: the power never went off, its price given back (Adrien 23/12, Q87). Only then, so nothing shows sooner of a building out of sight. */
function spotTaken(w: World, b: Entity): void {
  w.refund(b.owner, { cost: { minerals: ABILITIES.redeploiement.minerals ?? 0, energy: 0 } });
  w.say(b.owner, 'Redéploiement annulé : emplacement occupé.');
}

/** The first 17 s over: the Orbe goes, if its spot is still in the zone and free; then 17 s more still and silent. */
export function redeployed(this: World, r: { id: number; tx: number; ty: number }): void {
  const b = this.entities.get(r.id);
  if (!b || b.hp <= 0) return;
  b.muted = 0;
  if (b.def.kind === 'unit') {
    // The floating Orbe: there if the spot is still in the zone, no price back for a zone lost.
    const [x, y] = [r.tx * FP + FP / 2, r.ty * FP + FP / 2];
    b.held = 0;
    if (!this.powered(b.owner, x, y)) return void this.say(b.owner, 'Redéploiement annulé : zone de construction perdue.');
    // Its own spot, or not at all: put on the nearest open tile, it could land out of the zone (Codex, 2026-11-26).
    if (!this.grid.stands(r.tx, r.ty)) return spotTaken(this, b);
    this.place(b, x, y);
    b.muted = b.held = ticks(ABILITIES.redeploiement.duration);
    return;
  }
  this.block(b, -1);
  const free = this.canPlace(b.type, r.tx, r.ty, b.owner, undefined, true);
  this.block(b, 1);
  if (!free) {
    const half = (b.def as BuildingDef).size / 2;
    if (this.powered(b.owner, (r.tx + half) * FP, (r.ty + half) * FP)) return spotTaken(this, b);
    return void this.say(b.owner, 'Redéploiement annulé : zone de construction perdue.');
  }
  this.transmute(b, b.type, r.tx, r.ty);
  b.muted = ticks(ABILITIES.redeploiement.duration);
}

/**
 * Where a shot from (x1, y1) to (x2, y2) meets a Mur d'énergie, if it does. Exact, in integers: the shot's line,
 * strictly between its two ends, against each wall tile's closed square, so a shot through a tile's corner or along
 * its edge stops too, the same whichever way the map is turned or mirrored (point 346: half-tile steps cut corners).
 */
export function walled(this: World, x1: number, y1: number, x2: number, y2: number): { x: number; y: number } | undefined {
  if (!this.walls.some((m) => !m.field)) return undefined;
  const [dx, dy] = [x2 - x1, y2 - y1];
  if (!dx && !dy) return undefined;
  // A fraction n / d of the way, d > 0 (coordinates under 2^20: the products stay exact).
  type Frac = { n: number; d: number };
  const less = (a: Frac, b: Frac) => a.n * b.d < b.n * a.d;
  // The part [lo, hi] of the way within [v0, v1] on one axis; undefined if none.
  const span = (from: number, delta: number, v0: number, v1: number): [Frac, Frac] | undefined => {
    if (delta === 0) return from < v0 || from > v1 ? undefined : [{ n: 0, d: 1 }, { n: 1, d: 1 }];
    return delta > 0 ? [{ n: v0 - from, d: delta }, { n: v1 - from, d: delta }] : [{ n: from - v1, d: -delta }, { n: from - v0, d: -delta }];
  };
  const w = this.grid.width;
  let first: Frac | undefined;
  for (const m of this.walls) {
    if (m.field) continue;
    for (const i of m.tiles) {
      const [tx, ty] = [i % w, Math.floor(i / w)];
      const sx = span(x1, dx, tx * FP, (tx + 1) * FP);
      const sy = sx && span(y1, dy, ty * FP, (ty + 1) * FP);
      if (!sx || !sy) continue;
      const lo = less(sx[0], sy[0]) ? sy[0] : sx[0];
      const hi = less(sx[1], sy[1]) ? sx[1] : sy[1];
      // Met somewhere with 0 < t < 1, inside the square or on its edge.
      if (less(hi, lo) || hi.n <= 0 || lo.n >= lo.d) continue;
      const enter = lo.n < 0 ? { n: 0, d: 1 } : lo;
      if (!first || less(enter, first)) first = enter;
    }
  }
  return first && { x: x1 + Math.trunc((dx * first.n) / first.d), y: y1 + Math.trunc((dy * first.n) / first.d) };
}

/** Caserne volante: takes off, a slow flyer; anything queued must be finished or cancelled first. */
export function takeOff(this: World, b: Entity): void {
  if (b.queue.length) return void this.say(b.owner, 'Production en cours.');
  // The Serfs sheltered by its Refuge stay aboard (Adrien 21/12, Q39): carried, then out where it lands, or on again.
  this.transmute(b, 'casernevol');
  b.abilityCd = recharge('envol', ABILITIES.envol); // before it may land (Adrien 29/12, Q133)
}

/** Déracinement: an Yggdrasill (any form) becomes a walking tree, which cannot fight; Redéploiement, the same for an Orbe plasma. */
export function uproot(this: World, b: Entity, name = 'deraciner'): void {
  const ab = ABILITIES[name];
  if ((ab.research && !this.level(b.owner, ab.research)) || b.buildLeft > 0) return;
  if (b.queue.length) return void this.say(b.owner, 'Transformation en cours.');
  if (b.abilityCd > 0) return void this.say(b.owner, `${ab.name} en recharge.`);
  const p = this.players[b.owner];
  if (p.minerals < (ab.minerals ?? 0)) return void this.say(b.owner, 'Pas assez de minerais.');
  p.minerals -= ab.minerals ?? 0;
  this.transmute(b, `${b.type}mob`);
}

/** A building that becomes a unit, or back (at tiles tx, ty), keeping its id, rally and share of hit points. */
export function transmute(this: World, e: Entity, type: string, tx = 0, ty = 0): void {
  const def = DEFS[type] as UnitDef | BuildingDef;
  if (e.def.kind === 'building') this.block(e, -1);
  this.retype(e, type);
  e.path = [];
  e.goal = null;
  this.setOrder(e, null);
  if (def.kind === 'unit') {
    e.radius = toFp(def.radius);
    e.speed = this.baseSpeed(e);
    return;
  }
  e.radius = (def.size * FP) / 2;
  e.speed = 0;
  [e.tx, e.ty] = [tx, ty];
  e.x = e.px = tx * FP + e.radius;
  e.y = e.py = ty * FP + e.radius;
  this.block(e, 1);
}

/** Unseen by enemies without detection: invisible units, and Belluaires under Camouflage. */
export function hidden(this: World, e: Entity): boolean {
  // Z Invisibilité du métal (équilibreur 22/11): the Espion, once researched, for good.
  // A Double énergétique is not hidden by its original's own cloak (équilibreur 11/12, Q2 B: no passive).
  return (!!(e.def as UnitDef).cloaked && !e.illusion) || e.camo > 0 || e.burrowed || this.shrouded.has(e.id) || !!(e.support & KIT.invisibilite) || (e.type === 'zespion' && !e.illusion && !!this.level(e.owner, 'invistemp'));
}

/** Inside a Silence des ions zone (what costs energy cannot be used there: hushed). */
export function silenced(this: World, x: number, y: number): boolean {
  return this.silences.some((z) => z.until > this.tick && dist(z.x, z.y, x, y) <= z.r);
}

/** Silence des ions (point 352) stops a cast paid from the caster's own energy at either end. */
export function hushed(this: World, e: Entity, ab: AbilityDef, name = '', x?: number, y?: number): boolean {
  // Retour à Asgaard and Transfusion spend all the caster's energy (away from the spell's normal payment).
  const paysMana = !!ab.mana || name === 'retourasgaard' || name === 'transfusion';
  return paysMana && !!this.manaOf(e) && (this.silenced(e.x, e.y) || (x !== undefined && y !== undefined && this.silenced(x, y)));
}

/**
 * Z Centre K (Z.doc): fits a support kit on the own socle nearest the point, anywhere on the map (its Canon IEM
 * gone, équilibreur 22/11).
 */
export function centreK(this: World, b: Entity, kind: string, x: number, y: number): void {
  const ab = ABILITIES[kind];
  const near = (ok: (t: Entity) => boolean) =>
    [...this.entities.values()].filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && ok(t) && dist(t.x, t.y, x, y) <= toFp(ab.radius!)).sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)[0];
  const bit = { kitdetection: KIT.detection, kitinvisibilite: KIT.invisibilite, kitreparateur: KIT.reparateur, kitpatte: KIT.patte }[kind] ?? 0;
  // Every socle takes them, the Barge too, which has no weapon (Adrien 25/12); the Patte ultramécanique only one that walks.
  const bare = (t: Entity) => t.owner === b.owner && !!(t.def as UnitDef).tiers && !(t.support & bit);
  const t = near((t) => bare(t) && (bit !== KIT.patte || !flies(t)));
  if (!t) return void this.say(b.owner, near(bare) ? 'La Patte ultramécanique ne se monte pas sur un socle volant.' : 'Aucun socle sans ce kit à cet endroit.');
  if (!this.pay(b.owner, { cost: { minerals: ab.minerals ?? 0, energy: ab.energy ?? 0 } })) return;
  t.support |= bit;
  b.abilityCd = ticks(ab.cooldown);
  this.casts.push({ kind, x: t.x, y: t.y });
}

const ART = BALANCE.rules.upgrades.artefacts;
/** Endurance (Adrien 20/12): a tenth more hp, its wounds kept. */
export function endure(g: Entity): void {
  const more = idiv(g.maxHp * ART.endurance, 100);
  g.maxHp += more;
  g.hp += more;
}

/**
 * The Artefacterie (balance designer 2026-11-22): gives the improvement to the own god nearest the point, within 20
 * tiles of it (Adrien 26/12, 12 before), 2 at most each, never the same twice (équilibreur 05/12); then it rests a moment.
 */
export function artefact(this: World, b: Entity, kind: string, x: number, y: number): void {
  const ab = ABILITIES[kind];
  if (b.abilityCd > 0) return void this.say(b.owner, 'L\u2019Artefacterie se prépare.');
  const max = BALANCE.rules.upgrades.artefacts.max;
  const g = [...this.entities.values()]
    .filter((t) => t.owner === b.owner && t.hp > 0 && !t.inside && (t.def as UnitDef).levels && dist(t.x, t.y, x, y) <= toFp(ab.radius!) + t.radius)
    .sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y) || a.id - c.id)[0];
  if (!g) return void this.say(b.owner, 'Aucun dieu visé.');
  // Only a god near it, not anywhere as with the Centre K (Adrien 20/12).
  if (dist(g.x, g.y, b.x, b.y) > toFp(ART.range) + g.radius) return void this.say(b.owner, `${g.def.name} est à plus de ${ART.range} cases de l\u2019Artefacterie.`);
  if (this.artefacts(g) >= max) return void this.say(b.owner, `${max} améliorations au plus par dieu.`);
  // Never the same one twice on a god (équilibreur 05/12).
  if (g.arts.includes(kind) || g.queue.includes(kind)) return void this.say(b.owner, `${g.def.name} a déjà ${ab.name}.`);
  if (!this.pay(b.owner, { cost: { minerals: ab.minerals ?? 0, energy: ab.energy ?? 0 } })) return;
  g.arts.push(kind);
  if (kind === 'artendurance') endure(g);
  if (g.boost === 0) g.speed = this.baseSpeed(g);
  this.say(b.owner, `${g.def.name} : ${ab.name} (${g.arts.length}/${max}).`, 'done');
  b.abilityCd = ticks(ab.cooldown);
  this.casts.push({ kind, x: g.x, y: g.y });
}

/** A machine taken by the Canon IEM goes back to its player. */
export function unseize(this: World, e: Entity): void {
  e.seizedBy = 0;
  e.seizedLeft = 0;
  this.turn(e, e.seizedFrom);
}

/**
 * A unit changing side (Soumission, Canon IEM, and back): its orders and queued orders are dropped, what it carries
 * gets out, and the units attacking it let it go.
 */
export function turn(this: World, e: Entity, owner: number): void {
  e.owner = owner;
  e.next = [];
  this.setOrder(e, null);
  // Carried by its old side (charmed, then boarded): out, else stuck in a transport its player cannot unload.
  const shelter = e.inside ? this.entities.get(e.inside) : undefined;
  if (shelter && shelter.owner !== owner) this.leave(e);
  for (const u of this.entities.values()) {
    if (u.inside === e.id) this.leave(u);
    const o = u.order;
    if (o?.kind === 'attackMove' && o.target === e.id) o.target = 0;
    else if (o?.kind === 'attack' && o.target === e.id) this.setOrder(u, null);
  }
}

/** A unit's abilities: its own, and those its Z weapon brings (Accumulateur). */
/**
 * A caster's own energy (fiches 2010, Z.doc): [most, at birth, regained a second], by its kind, or by the level of
 * the Z weapon it carries (Réparateur, Accumulateur: N1 to N4).
 */
export function manaOf(this: World, e: Entity): Mana | undefined {
  const own = (e.def as UnitDef | BuildingDef).mana;
  // Scientisme (the balancer, 2026-11-22): more mana for the Soigneur, the Alchimiste and the Réservoir.
  const more = (BALANCE.rules.upgrades.scientisme as Record<string, number>)[e.type];
  if (own && more && this.level(e.owner, 'scientisme')) return [own[0] + more, own[1], own[2]];
  if (own) return own;
  // Gods share a regeneration rate and normally start at half the level-one maximum.
  if ((e.def as UnitDef).levels && (e.def as UnitDef).faction === 'dieux') {
    const g = BALANCE.rules.godMana;
    const thor = e.type === 'thor' ? g.thor : undefined;
    const max = thor?.max ?? g.max;
    // Intelligence (Adrien 20/12): more a second.
    const wit = e.arts.length ? e.arts.filter((a) => a === 'artintelligence').length * ART.intelligence : 0;
    return [max[Math.min(max.length, e.lvl) - 1], thor?.start ?? max[0] / 2, g.regen + wit];
  }
  const w = e.kit ? WEAPONS[e.kit]?.mana : undefined;
  if (!w) return undefined;
  const max = w.max[Math.min(w.max.length, Math.max(1, ((e.def as UnitDef).weaponLevel ?? 1) + e.tier - 1)) - 1];
  return [max, max / 2, w.regen];
}

/** Use the tick's casualty snapshot for commands. Automatic switches need no active caster. */
export function canUseAbilities(this: World, e: Entity, name: string): boolean {
  if (name === 'autorecharge') return !e.illusion && !!(e.def as BuildingDef).shieldCharge;
  if (name === 'autosoin') return e.def.kind === 'unit' && !this.fallen.has(e.id) && this.abilitiesFor(e).includes(name);
  return e.def.kind === 'unit' && e.held === 0 && !e.illusion && !this.fallen.has(e.id) && !this.stranded.has(e.id)
    && (!e.inside || (name !== 'fusion' && this.entities.get(e.inside)?.def.kind === 'building'));
}

/** Can it use this ability now: its cooldown over and, for a caster with energy of its own, enough of it. */
export function ready(this: World, e: Entity, name: string): boolean {
  const ab = spell(name, e.lvl);
  if (ab.mana !== undefined && this.manaOf(e)) return e.abilityCd === 0 && (e.spellCd[name] ?? 0) <= this.tick && e.mana >= toFp(ab.mana);
  // Attraper une proie keeps its own cooldown, apart from the Camouflage (revue 06/12).
  if (name === 'filet') return (e.spellCd.filet ?? 0) <= this.tick;
  // The Festin has no fixed cooldown: what it ate sets it.
  return e.abilityCd === 0 || (!ab.cooldown && name !== 'festin');
}

/** A spell cast from the caster's own energy: paid, one second before the next (fiches), and its own cooldown. */
export function spendMana(this: World, e: Entity, name: string): boolean {
  const ab = spell(name, e.lvl);
  if (ab.mana === undefined || !this.manaOf(e)) return false;
  e.mana -= toFp(ab.mana);
  e.abilityCd = ticks(1);
  if (ab.cooldown > 1) e.spellCd[name] = this.tick + recharge(name, ab);
  return true;
}

export function abilitiesFor(this: World, e: Entity): string[] {
  if (e.illusion) return [];
  const own = abilitiesOf(e.def as UnitDef);
  if (!e.kit || !WEAPON_ABILITIES[e.kit]) return own;
  // Équilibreur 01/12: only the spells the socle's energy at its level can pay; a level more shows the next one.
  const max = this.manaOf(e)?.[0] ?? 0;
  return [...own, ...WEAPON_ABILITIES[e.kit].filter((a) => (ABILITIES[a].mana ?? 0) <= max)];
}

/**
 * « Lier à un autre portail » (équilibreur 05/12): `b`, a Portail not yet bound, to the other Portail of ours at (x, y),
 * at once, for 200 minerals and 200 energy, once per Portail. Two already bound one way are not bound back.
 */
export function linkPortal(this: World, b: Entity, x: number, y: number): void {
  const ab = ABILITIES.lierportail;
  if (b.type !== 'portail' || b.portalLink || b.buildLeft > 0) return;
  const t = [...this.entities.values()].find((t) => t.def.kind === 'building' && t.hp > 0 && Math.abs(t.x - x) * 2 <= (t.def as BuildingDef).size * FP && Math.abs(t.y - y) * 2 <= depthOf(t.def as BuildingDef) * FP);
  if (!t || t === b || t.type !== 'portail' || t.owner !== b.owner || t.buildLeft > 0) return void this.say(b.owner, 'Visez un autre de vos Portails.');
  if (t.portalLink === b.id) return void this.say(b.owner, 'Ces deux portails sont déjà liés.');
  const p = this.players[b.owner];
  if (p.minerals < (ab.minerals ?? 0)) return void this.say(b.owner, 'Pas assez de minerai.');
  if (p.energy < (ab.energy ?? 0)) return void this.say(b.owner, "Pas assez d'énergie.");
  p.minerals -= ab.minerals ?? 0;
  p.energy -= ab.energy ?? 0;
  b.portalLink = t.id;
  this.say(b.owner, 'Portails liés.', 'done');
}

/** The Portails of ours linked to `b`, directly or along a chain (A to B, B to C), `b` first; ids in order. */
export function portalNet(this: World, b: Entity): Entity[] {
  const up = (o: Entity | undefined): o is Entity => !!o && o.type === 'portail' && o.owner === b.owner && o.hp > 0 && o.buildLeft === 0;
  const all = [...this.entities.values()].filter(up);
  const net = [b];
  for (let i = 0; i < net.length; i++) {
    const p = net[i];
    for (const o of all) if (!net.includes(o) && (o.portalLink === p.id || p.portalLink === o.id)) net.push(o);
  }
  return net;
}

/** A linked Portail of `owner`'s, finished and standing, under the point (x, y), if any. */
export function linkedPortalAt(this: World, owner: number, x: number, y: number): Entity | undefined {
  for (const p of this.entities.values()) {
    const half = ((p.def as BuildingDef).size * FP) / 2;
    if (p.type === 'portail' && p.owner === owner && p.hp > 0 && p.buildLeft === 0 && Math.abs(p.x - x) <= half && Math.abs(p.y - y) <= half) return this.portalNet(p).length > 1 ? p : undefined;
  }
  return undefined;
}

/**
 * Sets a walk through linked Portails when that is shorter (straight lines, a margin of 2 tiles): in by the Portail
 * of a chain nearest the unit, out by the one nearest the point. Sent onto a linked Portail, out by the other one (the
 * one it is bound to, else the first bound to it), and there it stops. Isdaris units only, on the ground: no flyer (Adrien
 * 22/12, backlog 520).
 */
export function routeByPortal(this: World, e: Entity, o: Extract<Order, { kind: 'move' | 'attackMove' }>): void {
  if (e.def.kind !== 'unit' || flies(e) || e.owner < 0 || this.players[e.owner]?.faction !== 'isdaris') return;
  const portals = [...this.entities.values()].filter((p) => p.type === 'portail' && p.owner === e.owner && p.hp > 0 && p.buildLeft === 0);
  if (portals.length < 2 || !portals.some((p) => p.portalLink)) return;
  const onto = this.linkedPortalAt(e.owner, o.x, o.y);
  if (onto) {
    const other = this.portalNet(onto)[1];
    if (other) [o.via, o.out] = [onto.id, other.id];
    return;
  }
  let best = dist(e.x, e.y, o.x, o.y) - 2 * FP;
  for (const p of portals) {
    const net = this.portalNet(p);
    if (net.length < 2) continue;
    const q = net.slice(1).reduce((a, c) => (dist(c.x, c.y, o.x, o.y) < dist(a.x, a.y, o.x, o.y) ? c : a));
    const cost = dist(e.x, e.y, p.x, p.y) + dist(q.x, q.y, o.x, o.y);
    if (cost < best) [best, o.via, o.out] = [cost, p.id, q.id];
  }
}

/**
 * A walk by linked Portails (routeByPortal): to the first, then out beside the second, on toward the point (or there it
 * stops, sent onto the Portail itself). False when the way is gone (a Portail fallen): the plain walk then.
 */
export function throughPortal(this: World, e: Entity, o: Extract<Order, { kind: 'move' | 'attackMove' }>): boolean {
  const [p, q] = [this.entities.get(o.via!), this.entities.get(o.out!)];
  const up = (t: Entity | undefined): t is Entity => !!t && t.owner === e.owner && t.hp > 0 && t.buildLeft === 0;
  // The way gone, or the first Portail out of reach (a cliff, a wall: stuck as a repair gives up): the plain walk.
  const drop = () => {
    o.via = o.out = undefined;
    return false;
  };
  if (!up(p) || !up(q) || e.stuck > 5) return drop();
  const size = (p.def as BuildingDef).size;
  if (!this.reachRect(e, p.tx, p.ty, size)) {
    // Back from a chase (a foe, a patient): its way led there, not to the Portail (Fable review of 7984caf0).
    if (e.chases) [e.goal, e.path, e.chases] = [null, [], false];
    this.goNear(e, p.tx, p.ty, size);
    return true;
  }
  // The chain checked once there, not every step of the way (Fable review: 0.57 ms a tick for 200 units).
  if (!this.portalNet(p).includes(q)) return drop();
  const onto = Math.abs(p.x - o.x) <= (size * FP) / 2 && Math.abs(p.y - o.y) <= (size * FP) / 2;
  // Out on the side of the point (sent onto the Portail: on along the way from the first to the second).
  const [tx, ty] = onto ? [q.x + (q.x - p.x), q.y + (q.y - p.y)] : [o.x, o.y];
  const d = dist(q.x, q.y, tx, ty) || 1;
  const reach = ((q.def as BuildingDef).size * FP) / 2 + e.radius + FP / 2;
  const [x, y] = [q.x + idiv((tx - q.x) * reach, d), q.y + idiv((ty - q.y) * reach, d)];
  const rest = e.next.splice(0);
  const from = [e.x, e.y];
  this.place(e, Math.max(1, Math.min(this.map.width * FP - 1, x)), Math.max(1, Math.min(this.map.height * FP - 1, y)), [tx - q.x, ty - q.y]);
  e.next.push(...rest);
  this.teleports.push({ phase: 'end', owner: e.owner, x1: from[0], y1: from[1], x2: e.x, y2: e.y, ids: [e.id] });
  this.setOrder(e, onto ? null : o.kind === 'move' ? { kind: 'move', x: o.x, y: o.y, arrive: o.arrive, oid: o.oid } : { kind: 'attackMove', x: o.x, y: o.y, target: 0, oid: o.oid });
  return true;
}
