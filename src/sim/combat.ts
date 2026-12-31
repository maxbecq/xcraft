/** Combat: weapons and their upgrades, target search, attacks, damage, regeneration. */
import BALANCE from '../balance.json';
import { arms, KIT, type Attack, type BuildingDef, CLASSES, type DamageClass, DEFS, depthOf, isMelee, MINOTAURE_ROI, reaches, SKIN_REDUCTION, spell, type UnitDef, type TierStats, type UpgradeLine, weaponAt, WEAPONS, ABILITIES } from '../data';
import { FP, dist, idiv, speedPerTick, ticks, tileOf, toFp } from './fixed';
import { startSite } from './setup';
import { type Order, flies, soars, type Entity, type Shot, type World } from './world';

/** What the Belluaire's net may catch (équilibreur 05/12): light infantry (I) or a machine (M), of 1 supply, on the ground (06/12), not held yet. */
export const netted = (t: Entity): boolean => t.def.kind === 'unit' && t.hp > 0 && !t.inside && t.held === 0 && !flies(t) && (clsOf(t) === 'BL' || clsOf(t) === 'M') && (t.def as UnitDef).supply === 1;

/** The Scarabée's reach without its gun (équilibreur 05/12): 0 at 6, never shown, to keep up with an attack-move. */
const ESCORT: Attack = { ...(BALANCE.rules.escort as Attack), escort: true };

/** A target's armour class, a Z socle's by its tier; a Sphinx turned to stone is a heavy machine (équilibreur 2026-11-22). */
export const clsOf = (t: Entity): DamageClass => (t.statue > 0 ? 'MM' : ((t.tier > 1 && (t.def as UnitDef).tiers?.[t.tier - 2]?.cls) || (t.def as UnitDef | BuildingDef).cls) ?? 'BL');

/** A machine for healing: mechanical, or of a machine's class (the Golem, a Sphinx turned to stone: MM). Not the Titan,
 * heavy infantry that every healer mends (Adrien 21/12, Q60). */
export const machineLike = (t: Entity): boolean => !!(t.def as UnitDef).mechanical || clsOf(t) === 'M' || clsOf(t) === 'MM';
/** What a Soin heals (healers, Soins divins, the Fontaine): a living unit that is no machine, checked at each pulse. */
export const healable = (t: Entity): boolean => t.def.kind === 'unit' && t.hp > 0 && !machineLike(t);

/** The Yggdrasill, rooted or not, at each of its stages: the Fontaine du Nil heals it though a structure (Adrien 20/12). */
const YGGDRASILL = new Set(['branche', 'protecteur', 'furieux', 'branchemob', 'protecteurmob', 'furieuxmob']);
/** What the Fontaine du Nil heals: what a Soin heals, the Yggdrasill too (Adrien 20/12). */
export const nileHeals = (t: Entity): boolean => healable(t) || (t.hp > 0 && YGGDRASILL.has(t.type) && t.buildLeft === 0);

const SWARMED: DamageClass[] = ['BL', 'BA', 'M', 'MM'];

/** Can this attack strike that target: in the air or not, and of a class it may hit. */
const hitsOne = (a: Attack, t: Entity): boolean => (t.def.kind === 'unit' && flies(t) ? (a.air ?? !isMelee(a)) : a.ground !== false) && (!a.only || a.only.includes(clsOf(t)));
export const hits = (a: Attack, t: Entity): boolean => hitsOne(a, t) || (!!a.second && hitsOne(a.second, t));
/** Of an attack and its second (the Golem's, Adrien 20/12), the one that strikes this target. */
export const against = (a: Attack, t: Entity): Attack => (a.second && !hitsOne(a, t) && hitsOne(a.second, t) ? a.second : a);

/** The least reach of a blow at this target, in tiles: too near, the attacker steps back. The Golem's blocks have theirs;
 * every flyer keeps `flyerMin` from what is on the ground (Adrien 24/12, Q88 B: the same rule for all, on trial; he gave
 * no figure, 1 is provisional). 0 in balance.json takes the rule away. */
// The Conseil Itinérant is let off it (Adrien 30/12, Q147).
const leastReach = (e: Entity, t: Entity, a: Attack): number => a.min ?? (flies(e) && !flies(t) && !a.escort && !isMelee(a) && e.type !== 'conseilitinerant' ? BALANCE.rules.flyerMin : 0);

/** Whether that target is nearer than the least reach. Without one, never: even a flyer it overlaps, their gap below 0. */
const tooNear = (w: World, e: Entity, t: Entity, a: Attack): boolean => {
  const least = leastReach(e, t, a);
  return least > 0 && w.gap(e, t) < toFp(least);
};

/** Reach of the cell index beyond a search range, in tiles: the widest building's half plus a tick's walk. */
const CELL_MARGIN = 4;

/** Near one of its player's finished Conseils (or the Grand Conseil). */
/** A Char Pégase's attack in the air: flyers only, at the balancer's rate (2026-11-22: 2.3 s), one object per attack. */
const ALOFT = new WeakMap<Attack, Attack>();
function aloft(a: Attack): Attack {
  let up = ALOFT.get(a);
  if (!up) ALOFT.set(a, (up = { ...a, air: true, ground: false, cooldown: BALANCE.rules.upgrades.pegaseAir.cooldown }));
  return up;
}

/** What a Belluaire's Lame empoisonnée poisons (Adrien 20/12): units of class I, IL or D only. */
const poisoned = (t: Entity): boolean => t.def.kind === 'unit' && ['BL', 'BA', 'D'].includes(clsOf(t));

export function nearCouncil(this: World, e: Entity): boolean {
  const r = toFp(BALANCE.rules.upgrades.conseilAura.radius);
  for (const b of this.listed().councils) if (b.owner === e.owner && b.buildLeft === 0 && dist(b.x, b.y, e.x, e.y) <= r) return true;
  return false;
}

/** Under its side's Conseil Itinérant's Présence galvanisante: a unit of class I, IL, M or MM within its reach. */
export function galvanised(this: World, e: Entity): boolean {
  if (e.def.kind !== 'unit' || !['BL', 'BA', 'M', 'MM'].includes(clsOf(e))) return false;
  const r = toFp(BALANCE.rules.upgrades.galvanisante.radius);
  for (const b of this.listed().rovers) if (b.owner === e.owner && b !== e && b.hp > 0 && dist(b.x, b.y, e.x, e.y) <= r) return true;
  return false;
}

/** The Z weapons of the Attaques rayonnantes (Adrien 30/12); the others, and the Drones, are of the Attaques physiques. */
const RAYS = new Set(['laser', 'jetsonique', 'laserlourd', 'accumulateur', 'arc']);
/** What the Pods fortifiés strengthen (Adrien 30/12). */
export const FORTIFIED = new Set(['pod', 'podsup', 'plateforme', 'tourelle']);

/** Which attack upgrade line a weapon follows: Forge melee or ranged (Humans), Portail melee or ranged, or Assembleur (Isdaris). */
export function attackLine(this: World, e: Entity, a: Attack): UpgradeLine {
  if (this.players[e.owner].faction === 'isdaris') return (e.def as UnitDef).mechanical ? 'assembleuratk' : isMelee(a) ? 'portailatk' : 'portaildist';
  // Adrien 30/12: by the weapon's nature, rays or not; near or far no longer counts.
  if (this.players[e.owner].faction === 'z') return RAYS.has(e.kit) ? 'zrayon' : 'zdist';
  return isMelee(a) ? 'melee' : 'ranged';
}

/** Cercle d'énergie: the Obélisques get a stronger shield; Boost génétique: Créatures get hp and speed (2010 sheet). */
export function empower(this: World, u: Entity, type: string): void {
  const U = BALANCE.rules.upgrades;
  if (type === 'cercle' && u.type === 'obelisque') {
    const extra = U.cercleShield;
    u.maxShield += extra;
    u.shield += extra;
    this.unlist(); // the lists of what carries a shield (World.listed)
  } else if (type === 'auraputride' && u.type === 'immortel') {
    // Aura putride: more health, the wounds kept (the Immortel's speed is read in baseSpeed).
    u.maxHp += U.auraputride.hp;
    u.hp += U.auraputride.hp;
    if (u.boost === 0) u.speed = this.baseSpeed(u);
  } else if (type === 'coupuissant' && u.type === 'minotaure' && u.def !== MINOTAURE_ROI) {
    // Minotaure Roi (équilibreur 01/12): heavy infantry, a harder blow; no more hit points since 05/12 (rule kept at 0).
    u.def = MINOTAURE_ROI;
    u.maxHp += U.minotaureRoi.hp;
    u.hp += U.minotaureRoi.hp;
  } else if (type === 'boostgenetique' && u.type === 'creature') {
    u.maxHp += U.boost.hp;
    u.hp += U.boost.hp;
    if (u.boost === 0) u.speed = this.baseSpeed(u);
  }
}

/** Armour from research: Armure infanterie for foot soldiers, Blindage véhicules for machines, Peau épaisse for saurians, and unit ones.
 * Z: every unit of theirs by where it moves, the drones by the ground's, the Espion and the Barge by the air's (Adrien 21/12, Q52). */
export function armorBonus(this: World, t: Entity): number {
  const d = t.def as UnitDef;
  const faction = this.players[t.owner].faction;
  let bonus = faction === 'z' ? (t.def.kind === 'building' ? (FORTIFIED.has(t.type) ? this.level(t.owner, 'titane') * BALANCE.rules.z.titaneArmor : 0) : d.faction === 'z' ? this.level(t.owner, flies(t) ? 'zblindageair' : 'zblindage') : 0) : faction === 'dieux' ? (d.levels ? 0 : this.level(t.owner, 'armor')) : faction === 'isdaris' ? this.level(t.owner, d.mechanical ? 'assembleurarmor' : 'portailarmor') : this.level(t.owner, d.mechanical ? 'vehicles' : d.beast ? 'skin' : 'armor');
  if (t.type === 'moissonneur') bonus += this.level(t.owner, 'robots') * BALANCE.rules.upgrades.robots;
  // Peau de roc (the balancer, 2026-11-22): +5 armour, shown with the rest.
  if (t.skin > 0) bonus += SKIN_REDUCTION;
  // Scie d'assaut (Adrien 20/12): +1 armour to the Légionnaire, its attack bonus unchanged.
  if (t.type === 'legionnaire' && this.level(t.owner, 'scieassaut')) bonus += BALANCE.rules.upgrades.scieassautArmor;
  if (d.levels) bonus += d.levels.armor[t.lvl - 1] - d.armor;
  bonus += t.arts.filter((a) => a === 'artresistance').length * BALANCE.rules.upgrades.artefacts.resistance;
  if (t.statue > 0) bonus += BALANCE.rules.upgrades.statue.armor;
  // Athéna's Levée de bouclier (Adrien 20/12; her protection aura gone).
  if (t.guard > 0) bonus += t.guardArmor;
  // Z socles: the armour their tier adds (Z.doc).
  if (t.tier > 1 && d.tiers) bonus += d.tiers[t.tier - 2].armor - d.armor;
  // A socle evolving, in its shell (Adrien 30/12); not the Jeune Drake's cocoon.
  if (t.evolving > 0 && d.tiers) bonus += BALANCE.rules.z.evolvingArmor;
  return bonus;
}

/** A Z socle's next tier, if it has one. */
export function nextTier(this: World, e: Entity): TierStats | undefined {
  return (e.def as UnitDef).tiers?.[e.tier - 1];
}

/** A Z socle done evolving: one tier up, with the hit points it gains (its wounds kept), its speed and armour. */
export function evolved(this: World, e: Entity): void {
  const next = this.nextTier(e)!;
  const gain = next.hp - (e.tier > 1 ? (e.def as UnitDef).tiers![e.tier - 2].hp : (e.def as UnitDef).hp);
  e.tier++;
  e.maxHp += gain;
  e.hp += gain;
  e.speed = this.baseSpeed(e);
  e.cooldown = 0;
  this.say(e.owner, `Évolution terminée : ${e.def.name} T${e.tier}.`, 'done');
}

/** What an Ankylosaure throws the Trébuchet intégré's rock at: any building (two are of class M) and any unit of class S, as an uprooted Yggdrasill or a floating Orbe plasma, never a god (Adrien 23/12, Q79 and Q86). */
export const trebuchetAt = (w: World, e: Entity, t: Entity): boolean => e.type === 'ankylosaure' && (t.def.kind === 'building' || clsOf(t) === 'S') && w.level(e.owner, 'trebuchet') > 0;

/** Extra range from research (Canons sciés: Auxiliaires; Trébuchet intégré: Ankylosaures, see trebuchetAt). */
export function rangeBonus(this: World, e: Entity, t?: Entity): number {
  if (t && trebuchetAt(this, e, t)) return BALANCE.rules.upgrades.trebuchetRange;
  if (e.type === 'archer' && this.level(e.owner, 'archerscomposites')) return BALANCE.rules.upgrades.archersComposites.range;
  return e.type === 'auxiliaire' ? this.level(e.owner, 'canonsscies') : 0;
}

/** The weapon a unit fights with now: Scarabées get one by research, a Char Pégase in the air shoots only at flyers. */
export function weapon(this: World, e: Entity): Attack | undefined {
  // Double énergétique: an illusion swings its original's weapon for show (équilibreur 11/12), `hit` deals nothing.
  return this.ownWeapon(e);
}

/** The weapon it fights with, if it is one: not an unarmed unit's reach (équilibreur 05/12), for what counts the armed. */
export function fightsWith(this: World, e: Entity): Attack | undefined {
  // A Double énergétique is not counted among the armed (the AI's army, a garrison's fire).
  const a = e.illusion ? undefined : this.weapon(e);
  return arms(a) ? a : undefined;
}

/** The weapon a unit fights with, before any kit. */
export function ownWeapon(this: World, e: Entity): Attack | undefined {
  // Z socles: the weapon chosen at the Plate-forme, or the machine gun, as strong as the socle's level.
  // Z Tourelle and Assimilateur: the weapon bought for them, or the Tourelle's machine gun, at their level.
  const level = (e.def as UnitDef | BuildingDef).weaponLevel;
  // Its range grows with its level (équilibreur 05/12): a tower's at its weapon level 2 (provisional, as its Réparateur).
  // A socle whose kit strikes nothing (Accumulateur, Réparateur) keeps up with an attack-move as any unarmed unit (Adrien
  // 22/12, backlog 512).
  // The Accumulateur's Décharge on its own (Adrien 27/12): a weapon while its energy pays for one more.
  if (level && e.autoShot && e.kit === 'accumulateur' && e.mana >= toFp(ABILITIES.decharge.mana!)) return weaponAt('decharge', level + e.tier - 1);
  if (level && (e.kit || e.def.kind === 'unit' || (e.def as BuildingDef).attack)) return weaponAt(e.kit || 'mitrailleuse', level + e.tier - 1, flies(e)) ?? (e.def.kind === 'unit' ? ESCORT : undefined);
  if (level) return undefined;
  if (e.type === 'scarabee') {
    if (this.level(e.owner, 'scarabeassaut')) return BALANCE.rules.upgrades.scarabeAttack;
    // Loaded, it closes in to its shortest-reaching armed passenger's range, else they never fire (revue 06/12).
    // And it takes for a target only what one of them hits: not a Dirigeable over Phalangistes (Fable 06/12).
    let reach = Infinity;
    let [air, ground] = [false, false];
    for (const p of this.entities.values()) {
      if (p.inside !== e.id || (p.def as UnitDef).worker) continue;
      const pa = this.fightsWith(p);
      if (!pa || pa.escort || pa.range <= 1) continue; // one who only shelters there (carriesArms, buildings.ts shelter)
      reach = Math.min(reach, pa.range);
      [air, ground] = [air || reaches(pa, true), ground || reaches(pa, false)];
    }
    return reach === Infinity ? ESCORT : { ...ESCORT, range: Math.min(reach, ESCORT.range), air, ground };
  }
  const a = (e.def as UnitDef | BuildingDef).attack;
  const lv = (e.def as UnitDef).levels;
  // Puissance (Adrien 20/12): a splash of 1, or 1 more to its own.
  const power = e.arts.length ? e.arts.filter((x) => x === 'artpuissance').length * BALANCE.rules.upgrades.artefacts.puissance : 0;
  if (a && lv && (power || (e.lvl > 1 && (lv.damage || lv.range || lv.vs || lv.cooldown || lv.splash)))) {
    const at = (v?: number[]) => (e.lvl > 1 ? v?.[e.lvl - 1] : undefined);
    return levelled(a, { damage: at(lv.damage) ?? a.damage, range: at(lv.range) ?? a.range, vs: e.lvl > 1 ? lv.vs?.[e.lvl - 1] : undefined, cooldown: at(lv.cooldown) ?? a.cooldown, splash: (at(lv.splash) || a.splash || 0) + power });
  }
  // A Sphinx in stone reaches 1 further (Adrien 06/12).
  if (a && e.statue > 0) return levelled(a, { damage: a.damage, range: a.range + BALANCE.rules.upgrades.statue.range });
  // Archers composites (Adrien 22/12): 0.1 s less between shots.
  if (a && e.type === 'archer' && e.owner >= 0 && this.level(e.owner, 'archerscomposites')) return levelled(a, { damage: a.damage, range: a.range, cooldown: Math.round((a.cooldown + BALANCE.rules.upgrades.archersComposites.cooldown) * 100) / 100 });
  if (a) return e.airborne ? aloft(a) : a;
  // Équilibreur 06/12: every unit with no attack, of any side (Dirigeable, Espion, Voyageur, Drone protecteur, Yggdrasill
  // uprooted…), keeps up with an attack-move as the Scarabée does; not a worker, a mine nor the Caserne volante aloft.
  const d = e.def as UnitDef;
  return d.kind === 'unit' && !d.worker && d.speed > 0 && e.type !== 'casernevol' ? ESCORT : undefined;
}

/**
 * A god's attack at a higher level: the same, harder (one object per attack and damage, not one per call). Its values by
 * class (équilibreur 01/12, given at level 1) grow as its damage does, rounded down; its reach by level too (05/12).
 */
const LEVELLED = new Map<Attack, Map<string, Attack>>();
function levelled(a: Attack, o: { damage: number; range: number; vs?: number[]; cooldown?: number; splash?: number }): Attack {
  const by = LEVELLED.get(a) ?? LEVELLED.set(a, new Map()).get(a)!;
  const key = `${o.damage}:${o.range}:${o.vs ?? ''}:${o.cooldown ?? ''}:${o.splash ?? ''}`;
  // A level's own table by class (Adrien 20/12), else the first level's grown as its damage does.
  const vs = o.vs ?? a.vs?.map((v) => Math.floor((v * o.damage) / a.damage));
  return by.get(key) ?? by.set(key, { ...a, damage: o.damage, range: o.range, vs, cooldown: o.cooldown ?? a.cooldown, splash: o.splash || a.splash }).get(key)!;
}

/** Walking speed per tick out of any boost: a god's that of its level. */
export function baseSpeed(this: World, e: Entity): number {
  const d = e.def as UnitDef;
  // Z socles: the speed of their tier (Z.doc); the Espion with Mega-Espion.
  const mega = e.type === 'zespion' && this.level(e.owner, 'megaespion');
  // Scarabée amélioré (fiche 2010): +0.1 of speed.
  const assault = e.type === 'scarabee' && e.owner >= 0 && this.level(e.owner, 'scarabeassaut') ? BALANCE.rules.upgrades.scarabeSpeed : 0;
  // Boost génétique: the Créature at 3.1 (équilibreur 24/11).
  const genetic = e.type === 'creature' && e.owner >= 0 && this.level(e.owner, 'boostgenetique') ? BALANCE.rules.upgrades.boost.speed : e.type === 'immortel' && e.owner >= 0 && this.level(e.owner, 'auraputride') ? BALANCE.rules.upgrades.auraputride.speed : 0;
  // Archers composites (équilibreur 01/12): +0.2.
  const composite = e.type === 'archer' && e.owner >= 0 && this.level(e.owner, 'archerscomposites') ? BALANCE.rules.upgrades.archersComposites.speed : 0;
  // Hélicoïdes perfectionnés (Adrien 23/12): the flying Caserne twice as fast.
  const rotors = e.type === 'casernevol' && e.owner >= 0 && this.level(e.owner, 'helicoides') ? BALANCE.rules.upgrades.helicoidesSpeed : 1;
  const fast = e.arts.filter((a) => a === 'artvitesse').length * BALANCE.rules.upgrades.artefacts.vitesse;
  const stone = (e.statue > 0 ? BALANCE.rules.upgrades.statue.speed : 100) * (e.chill > 0 ? 100 - BALANCE.rules.upgrades.glace.slow : 100) * this.paceOf(e)[0] / 10000;
  // The Char Pégase in the air (the balancer, 2026-11-22): 2.4.
  const air = e.airborne && e.type === 'pegase' ? BALANCE.rules.upgrades.pegaseAir.speed : 0;
  return speedPerTick(((mega ? d.speed + BALANCE.rules.z.megaEspion.speed : air ? air : d.levels ? d.levels.speed[e.lvl - 1] : e.tier > 1 && d.tiers ? d.tiers[e.tier - 2].speed : d.speed * rotors + assault + genetic + composite) * (100 + fast) * stone) / 10000);
}

/** A god goes up a level: more hp (its wounds kept), armour, damage and speed (armour and damage are read at their use). */
export function ascend(this: World, g: Entity, quiet = false): void {
  const lv = (g.def as UnitDef).levels;
  if (!lv || g.lvl >= lv.hp.length) return;
  g.lvl++;
  // Endurance (Adrien 20/12) a tenth more of the new level's hp too.
  const endured = g.arts.filter((a) => a === 'artendurance').length * BALANCE.rules.upgrades.artefacts.endurance;
  const extra = idiv((lv.hp[g.lvl - 1] - lv.hp[g.lvl - 2]) * (100 + endured), 100);
  g.maxHp += extra;
  g.hp += extra;
  if (g.boost === 0) g.speed = this.baseSpeed(g);
  if (!quiet) this.say(g.owner, `${g.def.name} passe au niveau ${g.lvl}.`, 'done');
}

/**
 * Once a second: Osiris's putrid aura (and the Immortel's once Aura putride is researched, at Osiris's first level)
 * hurts the living enemies round him;
 * his Nuée nauséabonde hurts the enemies round him and gives him what it takes; the Fontaine du Nil heals the living
 * allies round it.
 */
export function pulse(this: World, e: Entity): void {
  // A Double énergétique's auras and zones are for show too: none of them acts (équilibreur 11/12).
  // Nor one sheltered in a shelter fallen as this tick's commands began, let out or not (point 349).
  if (e.illusion || this.stranded.has(e.id)) return;
  const U = BALANCE.rules.upgrades;
  // Communion avec les Esprits (Adrien 06/12): her side's Esprits round Gaïa take back 0.5 / 1 / 1.5 hp a second over their
  // own regeneration (the half every other second); one Gaïa a side, so never twice.
  if (e.type === 'gaia' && e.hp > 0 && !e.inside) {
    const C = U.communion;
    const halves = Math.round(C.hp[e.lvl - 1] * 2);
    const hp = (halves >> 1) + (halves & 1 && idiv(this.tick, ticks(1)) % 2 === 0 ? 1 : 0);
    if (hp > 0)
      for (const t of this.entities.values())
        if (t.type === 'esprit' && t.owner === e.owner && t.hp > 0 && !t.inside && dist(t.x, t.y, e.x, e.y) <= toFp(C.radius[e.lvl - 1])) t.hp = Math.min(t.maxHp, t.hp + hp);
  }
  // Peau de roc on its own (équilibreur 03/12): on an ally just attacked by an enemy, in the Soigneur's sight, as a
  // heal would go; never else. It does not walk for it: only one within the spell's reach.
  if (e.autoSkin && e.hp > 0 && !e.inside && e.held === 0 && this.ready(e, 'peauderoc')) {
    const spellDef = spell('peauderoc', e.lvl);
    const reach = Math.min(toFp((e.def as UnitDef).sight), toFp(spellDef.range ?? 0));
    const t = [...this.entities.values()]
      .filter((t) => t.owner === e.owner && t.def.kind === 'unit' && t.hp > 0 && !t.inside && t.skin === 0 && !this.hushed(e, spellDef, 'peauderoc', t.x, t.y) && this.tick - t.lastHit < ticks(2) && (t.lastHitOwners?.some((owner) => this.hostile(owner, t.owner)) ?? this.hostile(t.lastHitBy, t.owner)) && dist(t.x, t.y, e.x, e.y) <= reach)
      .sort((a, b) => dist(a.x, a.y, e.x, e.y) - dist(b.x, b.y, e.x, e.y) || a.id - b.id)[0];
    if (t) this.castAt(e, 'peauderoc', t.x, t.y, t.id);
  }
  // Attraper une proie on its own (équilibreur 05/12): on the nearest enemy it may net, within the spell's reach.
  if (e.autoNet && e.hp > 0 && !e.inside && e.held === 0 && this.ready(e, 'filet')) {
    const reach = toFp(ABILITIES.filet.range!);
    const t = [...this.entities.values()].filter((t) => this.hostile(t.owner, e.owner) && netted(t) && this.sees(e.owner, t) && dist(t.x, t.y, e.x, e.y) <= reach).sort((a, b) => dist(a.x, a.y, e.x, e.y) - dist(b.x, b.y, e.x, e.y) || a.id - b.id)[0];
    if (t) this.castAt(e, 'filet', t.x, t.y);
  }
  // Biological only (équilibreur 26/11): no machine, nor a Golem, Titan or Sphinx in stone (massive mechanical).
  const living = (t: Entity) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && !(t.def as UnitDef).mechanical && clsOf(t) !== 'MM' && t.type !== 'titan';
  if (e.type === 'osiris' || (e.type === 'immortel' && this.level(e.owner, 'auraputride'))) {
    const dmg = U.putride.damage[e.type === 'osiris' ? e.lvl - 1 : 0];
    for (const t of this.entities.values()) if (living(t) && !flies(t) && this.hostile(t.owner, e.owner) && this.gap(e, t) <= toFp(U.putride.radius)) this.hurt(t, dmg, e.owner);
  }
  // Gravité alourdie: the enemies in the aura are slowed until a little after the next pulse; out of it, it wears off.
  if (e.gravity > 0) {
    const g = ABILITIES.gravite;
    for (const t of this.entities.values()) {
      if (t.def.kind !== 'unit' || t.hp <= 0 || t.inside || !this.hostile(t.owner, e.owner) || dist(t.x, t.y, e.x, e.y) > toFp(g.radius!)) continue;
      t.heavy = ticks(1) + 1;
      if (t.boost === 0) t.speed = this.baseSpeed(t);
    }
  }
  if (e.swarm > 0) {
    const ab = spell('nuee', e.lvl);
    let taken = 0;
    for (const t of this.entities.values()) {
      if (t.def.kind !== 'unit' || t.hp <= 0 || t.inside || !this.hostile(t.owner, e.owner) || this.gap(e, t) > toFp(ab.radius!)) continue;
      // I, IL, M and MM, the machines too (Adrien 20/12): never a god nor a structure.
      if (!SWARMED.includes(clsOf(t))) continue;
      const before = t.hp;
      this.hurt(t, ab.damage!, e.owner);
      taken += before - Math.max(0, t.hp);
    }
    e.hp = Math.min(e.maxHp, e.hp + taken);
  }
  // Feu circulaire (équilibreur 01/12): a lasting zone round the Chasseur Discobole (the Baliste's taken off, Adrien 20/12).
  if (e.type === 'discobole' && e.owner >= 0 && this.level(e.owner, 'feucirculaire')) {
    const F = ABILITIES.feucirculaire;
    // Its damage a second as written (6, Adrien 20/12): shield first, no armour (Fable 02/12); not from inside a transport.
    if (!e.inside)
      for (const t of this.entities.values()) {
        if (t.def.kind !== 'unit' || t.hp <= 0 || t.inside || t.invuln > 0 || t.phased > 0 || !this.hostile(t.owner, e.owner) || this.gap(e, t) > toFp(F.radius!)) continue;
        // The Régénérant's host still takes 5 % only, as from any blow.
        const d = t.ferveur > 0 ? Math.max(1, idiv(F.damage! * BALANCE.rules.upgrades.regenerantTaken, 100)) : F.damage!;
        const s = Math.min(t.shield, d);
        t.shield -= s;
        t.hp -= d - s;
        [t.lastHit, t.lastAttacker] = [this.tick, e.id];
        this.creditHit(t, e.owner);
        // The alarm and the idle soldiers' answer, as for a blow.
        attackAlert(this, t.owner, false);
        const td = t.def as UnitDef;
        if (!t.order && !t.held && td.attack && !td.attack.escort && !td.worker && hits(td.attack, e)) this.setOrder(t, { kind: 'attack', target: e.id, auto: true, lx: t.x, ly: t.y });
      }
  }
  if (e.statue > 0) e.hp = Math.min(e.maxHp, e.hp + U.statue.regen);
  if (e.type === 'jormungandr' && e.abilityCd === 0) {
    // Festin: it devours a body near it and heals.
    const i = this.corpses.findIndex((c) => dist(c.x, c.y, e.x, e.y) <= 3 * FP);
    if (i >= 0) {
      this.corpses.splice(i, 1);
      e.hp = Math.min(e.maxHp, e.hp + 75);
      e.abilityCd = ticks(7);
    }
  }
  if (e.type === 'fontaine' && e.buildLeft === 0) {
    for (const t of this.entities.values()) if (nileHeals(t) && !t.inside && t.owner === e.owner && t.hp < t.maxHp && dist(t.x, t.y, e.x, e.y) <= toFp(U.fontaine.radius)) t.hp = Math.min(t.maxHp, t.hp + U.fontaine.hp);
  }
}

/** Croissance économique: serfs and the Caserne's soldiers. */
export function grows(this: World, u: Entity): boolean {
  if (u.type === 'drone') return false;
  return u.def.kind === 'unit' && (u.type === 'serf' || !!(DEFS.caserne as BuildingDef).trains?.includes(u.type));
}

/** Raises a unit's hp by the Croissance économique bonus, keeping its wounds. */
export function fortify(this: World, u: Entity): void {
  // Mega-Espion: 60 hp and some speed; Croissance économique: a flat 10 hp for the Caserne's units (Adrien 25/12), the
  // Serf's 5 as before (2010 sheet).
  // Pods fortifiés (Adrien 30/12): 250 hp; the Tourelle's weapon that of a socle of level 4, its own being of level 2.
  if (u.type === 'zespion') u.speed = this.baseSpeed(u);
  if (u.type === 'tourelle') u.tier = 3;
  const extra = FORTIFIED.has(u.type) ? BALANCE.rules.z.titaneHp : u.type === 'zespion' ? BALANCE.rules.z.megaEspion.hp : u.type === 'serf' ? BALANCE.rules.upgrades.croissanceSerfHp : BALANCE.rules.upgrades.croissanceHp;
  // A site gains its share of them, the rest as it goes up.
  u.hp += u.buildLeft > 0 ? idiv(extra * u.hp, u.maxHp) : extra;
  u.maxHp += extra;
}

type ProtectedDamage = { damage: number; armor: number; shieldArmor: number; extra: number };

/** Credit the latest hit, replacing any owners retained from the preceding batch. */
export function creditHit(this: World, t: Entity, by: number, tied?: readonly number[]): void {
  t.lastHitBy = by;
  if (tied) t.lastHitOwners = tied;
  else if (t.lastHitOwners) delete t.lastHitOwners;
}

/** Damage taken, and what it really took off (shield and hit points), protections and armour counted. */
export function hurt(this: World, t: Entity, damage: number, by?: number, pierce = false): number {
  t.lastHit = this.tick;
  // Spells and splash also identify who hurt the target, for Peau de roc and kill credit.
  if (by !== undefined) this.creditHit(t, by);
  const impact = protectedDamage(this, t, damage, pierce);
  return impact ? takeDamage(t, impact) : 0;
}

/** Reads the protections in force before an impact. */
function protectedDamage(w: World, t: Entity, damage: number, pierce = false): ProtectedDamage | undefined {
  if (t.invuln > 0 || t.phased > 0 || (t.frozen > 0 && t.def.kind === 'building')) return;
  // Nuage de nanites, Ciblage, Drone protecteur and Régénérant, in their usual order.
  if (t.def.kind === 'unit' && (t.def as UnitDef).mechanical && w.coned(t)) damage = idiv(damage, 2);
  if (t.marked > 0) damage += idiv(damage * ABILITIES.ciblage.damage!, 100);
  if (w.guarded(t)) damage = Math.max(1, damage - ABILITIES.zoneprotection.damage!);
  if (t.ferveur > 0) damage = Math.max(1, idiv(damage * BALANCE.rules.upgrades.regenerantTaken, 100));
  const shieldArmor = !pierce && t.shield > 0 && w.players[t.owner]?.faction === 'isdaris'
    ? w.level(t.owner, 'bouclier') * BALANCE.rules.upgrades.bouclierArmor : 0;
  const armor = pierce ? 0 : ('armor' in t.def ? t.def.armor : 0)
    + (t.owner >= 0 && (t.def.kind === 'unit' || (t.def.kind === 'building' && w.players[t.owner].faction === 'z')) ? w.armorBonus(t) : 0);
  // The Décharges on it (Adrien 27/12): so many points more, whatever its armour (provisional: he does not say).
  const extra = damage > 0 && t.shocks.length ? t.shocks.filter((until) => until > w.tick).length * ABILITIES.decharge.damage! : 0;
  return { damage, armor, shieldArmor, extra };
}

/** Spends the remaining shield first; body armour applies only to a blow the shield did not absorb. */
function takeDamage(t: Pick<Entity, 'hp' | 'shield'>, { damage, armor, shieldArmor, extra }: ProtectedDamage): number {
  if (damage > 0 && t.shield > 0) damage = Math.max(1, damage - shieldArmor);
  const absorbed = Math.min(t.shield, damage + extra);
  t.shield -= absorbed;
  if (damage + extra <= absorbed) return absorbed;
  const blocked = absorbed > 0 || armor <= 0 ? 0 : Math.max(armor, idiv(damage * armor * 5, 100));
  const lost = absorbed > 0 ? damage + extra - absorbed : Math.max(1, damage - blocked) + extra;
  const had = Math.max(0, t.hp);
  t.hp -= lost;
  return absorbed + Math.min(lost, had);
}

// Several hostile players hit together with no single player to credit.
export const TIED_HOSTILE_HIT = -2;

export interface FuseImpact {
  source: Entity;
  target: Entity;
  damage: number;
  /** A mine uses a normal ranged hit, including Sphère de renvoi. The Réservoir deals area damage. */
  attack?: Attack;
}

/** Plan simultaneous damage against living entities and their protections before applying any impact. */
export function resolveFuseImpacts(this: World, impacts: FuseImpact[]): void {
  // A finite shield or reflection budget is shared by the batch. Feed it the strongest blows first.
  // Break equal blows by distance and bearing relative to the target's starting side, which turns with the map.
  const key = ({ source, target }: FuseImpact) => {
    const home = target.owner >= 0 ? startSite(this, target.owner) : undefined;
    const [mx, my] = [this.map.width * FP / 2, this.map.height * FP / 2];
    // The start is the top-left of a 4×4 headquarters slot.
    const hx = (home ? (home[0] + 2) * FP : target.x) - mx;
    const hy = (home ? (home[1] + 2) * FP : target.y) - my;
    const dx = source.x - target.x;
    const dy = source.y - target.y;
    // Unsigned: two blows mirrored across that axis tie (point 363: at 3 sides and more, the left one always went first).
    return [dx * dx + dy * dy, dx * hx + dy * hy, Math.abs(dx * hy - dy * hx)] as const;
  };
  // Compare impacts only on the same target. Equal keys share the protection budgets and attribution.
  const groups = <T extends FuseImpact>(hits: T[], strength: (hit: T) => number): T[][] => {
    type Ranked = { hit: T; damage: number; bearing: ReturnType<typeof key> };
    const byTarget = new Map<Entity, Ranked[]>();
    for (const hit of hits) {
      let list = byTarget.get(hit.target);
      if (!list) byTarget.set(hit.target, (list = []));
      list.push({ hit, damage: strength(hit), bearing: key(hit) });
    }
    const compare = (a: Ranked, b: Ranked) =>
      b.damage - a.damage || a.bearing[0] - b.bearing[0] || a.bearing[1] - b.bearing[1] || a.bearing[2] - b.bearing[2];
    const out: T[][] = [];
    for (const list of byTarget.values()) {
      list.sort(compare);
      let tied: T[] = [];
      for (const [i, entry] of list.entries()) {
        if (i === 0 || compare(entry, list[i - 1]) !== 0) out.push((tied = []));
        tied.push(entry.hit);
      }
    }
    return out;
  };

  const reflection = new Map<Entity, number>();
  const reflected: FuseImpact[] = [];
  for (const tied of groups(impacts.filter(({ attack, target }) => attack && target.reflect > 0), (hit) => hit.damage)) {
    const { target, damage } = tied[0];
    const left = reflection.get(target) ?? target.reflectLeft;
    // Whole points only: any indivisible remainder stays in the sphere.
    const back = Math.min(idiv(left, tied.length), idiv(damage * BALANCE.rules.upgrades.renvoiPercent, 100));
    reflection.set(target, left - back * tied.length);
    for (const hit of tied) {
      hit.damage -= back;
      if (back > 0) reflected.push({ source: target, target: hit.source, damage: back });
    }
  }

  const planned = [...impacts, ...reflected].map((hit) => ({
    ...hit, protection: protectedDamage(this, hit.target, hit.damage),
  }));
  const remaining = new Map<Entity, Pick<Entity, 'hp' | 'shield' | 'lastHitBy' | 'lastHitOwners'>>();
  const batches = groups(planned, (hit) => hit.protection?.damage ?? 0);
  for (const tied of batches) {
    const { target } = tied[0];
    let health = remaining.get(target);
    if (!health) remaining.set(target, (health = { hp: target.hp, shield: target.shield, lastHitBy: target.lastHitBy, lastHitOwners: target.lastHitOwners }));
    // Identical blows spend the shield as usual. The whole group owns the result, including a lethal one.
    const { hp, shield } = health;
    for (const { protection } of tied) if (protection) takeDamage(health, protection);
    if (hp <= 0) continue; // Keep credit with the group that crossed zero.
    // Once a blow has landed, a harmless one cannot take its credit.
    if (health.hp === hp && health.shield === shield && (hp !== target.hp || shield !== target.shield)) continue;
    const owners = new Set(tied.map(({ source }) => source.owner));
    const hostile = [...owners].filter((owner) => this.hostile(owner, target.owner));
    health.lastHitBy = hostile.length > 1 ? TIED_HOSTILE_HIT : hostile[0] ?? (owners.size === 1 ? tied[0].source.owner : -1);
    health.lastHitOwners = owners.size > 1 ? [...owners].sort((a, b) => a - b) : undefined;
  }

  for (const [t, left] of reflection) {
    t.reflectLeft = left;
    if (left <= 0) t.reflect = 0;
  }
  for (const [t, health] of remaining) {
    [t.hp, t.shield, t.lastHit] = [health.hp, health.shield, this.tick];
    this.creditHit(t, health.lastHitBy, health.lastHitOwners);
  }
  const alerts = new Map<number, Entity | false>();
  for (const tied of batches) {
    for (const { source, target, attack } of tied) {
      if (attack) this.finishHit(source, target, attack, undefined, undefined, { credit: false, retaliate: tied.length === 1 && target.hp > 0, alerts });
    }
    if (tied.length > 1 && tied.some(({ attack }) => attack)) tied[0].target.lastAttacker = 0;
  }
  for (const [owner, building] of alerts) attackAlert(this, owner, building);
}

/**
 * Under a Transporteur's Zone de protection (Adrien 20/12): a unit or a building of its side or an ally's within the
 * dome's reach of it (the Transporteur itself too). A building by its centre.
 */
export function guarded(this: World, t: Entity): boolean {
  const r = toFp(ABILITIES.zoneprotection.radius!);
  for (const g of this.listed().guards) if (g.dome > 0 && g.hp > 0 && !g.inside && !this.hostile(g.owner, t.owner) && dist(g.x, g.y, t.x, t.y) <= r) return true;
  return false;
}

/** Shields recharge a few seconds after the last hit (at once, and faster, near a psy reserve); some units heal. */
export function regenerate(this: World, e: Entity): void {
  if (e.hp <= 0) return;
  if (e.poison > 0 && --e.poison % ticks(1) === 0) e.hp -= BALANCE.rules.upgrades.poison.damage;
  if (e.hp <= 0) return; // killed by the poison: not healed back this tick (Codex 26/11)
  // A Double énergétique mends neither its hit points nor its shield (équilibreur 11/12, Q2 B: no passive).
  if (e.illusion) return;
  // A Sphinx in stone heals at its statue's own rate only (équilibreur 24/11).
  const regen = 'regen' in e.def && !(e.statue > 0) ? e.def.regen : undefined;
  // Living units heal at their own pace, hit or not, the shield apart (équilibreur 23-24/11: an Isdaris archer has both).
  if (regen && e.hp < e.maxHp && this.tick % ticks(1 / regen) === 0) e.hp++;
  const shielding = e.shield < e.maxShield && (e.def.kind !== 'building' || e.buildLeft === 0);
  if (!shielding || this.tick - e.lastHit < ticks(7)) return;
  // Shields come back 1 a second (2010 sheet).
  if (++e.regenTimer < ticks(1)) return;
  e.regenTimer = 0;
  e.shield++;
}

/**
 * Recharge des boucliers (fiche 2010, mod): a Voyageur or a finished Réserve psy, once a second while it has the
 * energy, gives shield (20, the Voyageur 6) to the most drained ally within its reach (itself excepted).
 */
export function rechargeShields(this: World, e: Entity): void {
  const ab = ABILITIES.rechargebouclier;
  // The Voyageur's figures are its own (reach: équilibreur 01/12; 2 energy a second for 6 of shield: Adrien 22/12, backlog
  // 519), the Réserve psy's the ability's.
  const { mana, damage, range } = e.type === 'voyageur' ? BALANCE.abilities.rechargebouclier.voyageur : BALANCE.abilities.rechargebouclier;
  // Switched off by its button (équilibreur 24/11: on by default).
  if (!(e.def as BuildingDef).shieldCharge || e.illusion || this.stranded.has(e.id) || e.autoOff || e.hp <= 0 || e.buildLeft > 0 || e.inside || e.mana < toFp(mana) || (e.spellCd.rechargebouclier ?? 0) > this.tick || this.hushed(e, ab)) return;
  let best: Entity | undefined;
  // Outside the units' turn there is no index of who is where (it is made after this): only what carries a shield is
  // gone through, not every entity, once a tick for each Réserve psy and Voyageur ready to give. The pick does not
  // depend on the order they come in (the most drained, the oldest of two as drained).
  for (const t of this.cells ? this.around(e.x, e.y, toFp(range + 3)) : this.listed().shielded) {
    if (t === e || t.owner !== e.owner || t.hp <= 0 || t.inside || t.shield >= t.maxShield || this.gap(e, t) > toFp(range)) continue;
    if ((t.def.kind === 'building' && t.buildLeft > 0) || this.silenced(t.x, t.y)) continue;
    // The Voyageur recharges units only, not buildings (Adrien 20/12).
    if (e.type === 'voyageur' && t.def.kind !== 'unit') continue;
    if (!best || t.maxShield - t.shield > best.maxShield - best.shield || (t.maxShield - t.shield === best.maxShield - best.shield && t.id < best.id)) best = t;
  }
  if (!best) return;
  best.shield = Math.min(best.maxShield, best.shield + damage);
  e.mana -= toFp(mana);
  e.spellCd.rechargebouclier = this.tick + ticks(ab.cooldown);
  this.shots.push({ x1: e.x, y1: e.y, x2: best.x, y2: best.y, kind: 'heal' });
}

/** The level of a Z weapon on its socle or tower (1 to 4): its base weapon level and its tier (the Réparateur's « niveau
 * de socle », proposition 3, provisional: a Tourelle at its weapon level 2). */
export function kitLevel(e: Entity): number {
  // Five levels of socle (équilibreur 23/11, XC's table); a table of four stops at its last.
  return Math.min(5, Math.max(1, ((e.def as UnitDef | BuildingDef).weaponLevel ?? 1) + e.tier - 1));
}

/** A healer's Soin spends its energy (healMana, balance designer 2026-11-22); false when it has run dry. The Z
 * Réparateur draws none (équilibreur 22/11). */
export function mends(this: World, e: Entity, target?: Entity): boolean {
  // Let out this tick of a shelter fallen as the commands began: no heal before the next (point 349).
  if (this.stranded.has(e.id)) return false;
  const mana = (e.def as UnitDef).healMana;
  if (!mana) return true;
  // A heal paid in energy cannot cross into or out of Silence des ions (équilibreur 12/12).
  if (e.mana < toFp(mana) || this.silenced(e.x, e.y) || (target && this.silenced(target.x, target.y))) return false;
  e.mana -= toFp(mana);
  return true;
}

/** Hit points a second a unit gives back: a healer's, or a Z Réparateur's by its level (équilibreur 22/11: 2, 4, 8, 16). */
export function healRate(this: World, e: Entity): number {
  // A Double énergétique heals nothing, as it hurts nothing (équilibreur 11/12).
  if (e.illusion) return 0;
  const def = e.def as UnitDef;
  if (def.levels?.heal) return def.levels.heal[e.lvl - 1];
  const heal = e.kit ? WEAPONS[e.kit]?.heal : undefined;
  return def.heal ?? (heal ? heal[Math.min(heal.length, kitLevel(e)) - 1] : 0);
}

/** Hp a pulse of healing gives: a god's by its level (a pulse a second), a Soigneur's card, a Réparateur its rate once
 * a second, one otherwise. */
export function healPulse(this: World, e: Entity): number {
  const lv = (e.def as UnitDef).levels?.heal;
  return lv ? lv[e.lvl - 1] : ((e.def as UnitDef).healPulse ?? (e.kit === 'reparateur' ? this.healRate(e) : 1));
}

/** How far it heals from (its edge): a healer's own range, a Z Réparateur's by its level (2 to 5). */
export function healReach(this: World, e: Entity): number {
  const range = e.kit ? WEAPONS[e.kit]?.healRange : undefined;
  return toFp(range ? range[Math.min(range.length, kitLevel(e)) - 1] : ((e.def as UnitDef).healRange ?? 2));
}

/**
 * Z Réparateur (équilibreur 05/12), on a socle or a Tourelle: once a second, a beam to each of the most hurt machines and
 * finished buildings of its side within its reach, their number and their hp by its level (Adrien 27/12). On its own, whatever its order, and
 * without following one that walks away (no heal order reaches it: the right click gives one to healers only). True
 * when it mended something.
 * Two beams never meet on one patient (Adrien 22/12, backlog 509; provisional reading): what another Réparateur mended
 * within the second is left to it, the next most hurt taken instead.
 */
export function mendAround(this: World, e: Entity): boolean {
  if (e.kit !== 'reparateur' || e.cooldown > 0 || e.hp <= 0) return false;
  const reach = this.healReach(e);
  const hurt: [Entity, number][] = [];
  for (const t of this.entities.values()) {
    if (t === e || t.owner !== e.owner || t.hp <= 0 || t.hp >= t.maxHp || t.inside) continue;
    if (t.def.kind === 'building' ? t.buildLeft > 0 : t.def.kind !== 'unit' || !machineLike(t)) continue;
    if (this.gap(e, t) > reach || (t.spellCd.mended ?? 0) > this.tick) continue;
    hurt.push([t, t.hp / t.maxHp]);
  }
  if (!hurt.length) return false;
  hurt.sort((a, b) => a[1] - b[1] || a[0].id - b[0].id);
  const many = WEAPONS.reparateur.healTargets!;
  for (const [t] of hurt.slice(0, many[Math.min(many.length, kitLevel(e)) - 1])) {
    t.hp = Math.min(t.maxHp, t.hp + this.healRate(e));
    t.spellCd.mended = this.tick + ticks(1);
    this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'heal', id: e.id, to: t.id });
  }
  e.cooldown = ticks(1);
  return true;
}

/** Inside a Nuage de nanites (Z Accumulateur): a unit of a caster's team within its radius, the caster excepted. */
export function coned(this: World, t: Entity): boolean {
  if (!this.cones) return false;
  const r = toFp(ABILITIES.cone.radius!);
  for (const c of this.entities.values()) if (c.cone > 0 && c !== t && !this.hostile(c.owner, t.owner) && t.owner >= 0 && c.hp > 0 && dist(c.x, c.y, t.x, t.y) <= r) return true;
  return false;
}

/** Idle units pick a fight (or a patient) in sight. Workers only fight when told to. */
export function acquire(this: World, e: Entity): void {
  const def = e.def as UnitDef;
  if (def.worker) return;
  // A Réparateur mends what comes into its reach by itself (mendAround) and goes after nothing (équilibreur 05/12).
  const patient = this.healRate(e) && !e.autoOff && e.kit !== 'reparateur' ? this.patient(e) : undefined;
  if (patient) return this.setOrder(e, { kind: 'heal', target: patient.id, auto: true });
  // Réanimation on its own (the balancer, 2026-11-22): a fresh body in reach rises.
  // The switch is Isis's too (Résurrection): each its own spell.
  if (e.autoRaise && e.type !== 'isis' && this.ready(e, 'reanimation')) {
    const reach = toFp(spell('reanimation', e.lvl).range ?? 0);
    const c = this.corpses.filter((c) => dist(c.x, c.y, e.x, e.y) <= reach).sort((a, b) => dist(a.x, a.y, e.x, e.y) - dist(b.x, b.y, e.x, e.y) || b.tick - a.tick)[0];
    if (c) this.castAt(e, 'reanimation', c.x, c.y); // its own mana spent there
  }
  // Isis's Résurrection on its own (équilibreur 05/12): a fallen soldier in reach rises.
  if (e.autoRaise && e.type === 'isis' && this.ready(e, 'resurrection') && this.raisable(e).length) this.cast(e, 'resurrection');
  // The weapon it has now, not only its sheet's (the Scarabée's cannon comes with a research).
  const a = this.weapon(e);
  // An unarmed unit's reach (Scarabée, Prêtresse) only keeps it with an attack-move: at rest it seeks no enemy.
  if (!a || a.escort) return;
  // Holding position: only what is already within reach.
  const t = this.enemyNear(e, e.stand || e.statue > 0 ? toFp(a.range) + e.radius + FP : def.sight * FP, false, a);
  if (t) this.setOrder(e, { kind: 'attack', target: t.id, auto: true, lx: e.x, ly: e.y });
}

export function fight(this: World, e: Entity, o: Extract<Order, { kind: 'attack' | 'attackMove' | 'heal' }>): void {
  const def = e.def as UnitDef;
  if (o.kind === 'heal') {
    const t = this.entities.get(o.target);
    if (!t || t.hp <= 0 || t.hp >= t.maxHp || !this.healRate(e) || ((e.def as UnitDef).heal && !healable(t))) return this.setOrder(e, null);
    if (o.auto && def.healMana && this.silenced(t.x, t.y)) return this.setOrder(e, null);
    // A god summoning or going up a level heals only what is within reach: it may not walk.
    if (this.gap(e, t) > this.healReach(e)) return this.busy(e) ? this.setOrder(e, null) : this.chase(e, t);
    e.goal = null;
    if (e.cooldown === 0 && this.mends(e, t)) {
      const pulse = this.healPulse(e);
      t.hp = Math.min(t.maxHp, t.hp + pulse);
      e.cooldown = ticks(pulse / this.healRate(e));
      if (pulse > 1) this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'heal' });
      if ((this.tick + e.id) % 8 === 0) this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'heal' });
    }
    return;
  }
  if (o.kind === 'attackMove') {
    // Heal on the way if needed, otherwise engage what comes into sight, then carry on.
    if (this.healRate(e) && !e.autoOff && e.kit !== 'reparateur' && (this.tick + e.id) % 4 === 0) {
      const p = this.patient(e);
      if (p) {
        if (this.gap(e, p) > this.healReach(e)) return this.chase(e, p);
        if (e.cooldown === 0 && this.mends(e, p)) {
          const pulse = this.healPulse(e);
          p.hp = Math.min(p.maxHp, p.hp + pulse);
          e.cooldown = ticks(pulse / this.healRate(e));
        }
        return;
      }
    }
    // An unarmed unit (équilibreur 05/12) keeps with the army: by what the armed allies near it fight, else on to the
    // point, never held by a foe the army leaves be (a Dirigeable over Nains). Not a Scarabée carrying soldiers: it closes
    // in for them, whatever their reach.
    const a = this.weapon(e);
    if (a?.escort && !this.carriesArms(e)) {
      const f = this.fought(e);
      if (o.target !== (f?.id ?? 0)) [o.target, e.goal] = [f?.id ?? 0, null];
      if (f) return this.strike(e, f);
      if (o.via && this.throughPortal(e, o)) return; // linked Portails (06/12, question 26)
      if (this.goTo(e, o.x, o.y)) {
        if (!o.back) return this.setOrder(e, null);
        [o.x, o.y, o.back] = [o.back[0], o.back[1], [o.x, o.y]];
        e.goal = null;
      }
      return;
    }
    let t = this.entities.get(o.target);
    // Weighed again as it goes (équilibreur 13/12, point 354, StarCraft II's attack-move): hitting a building or a
    // worker, a more urgent enemy in sight; going after one out of its reach, a nearer one as urgent. One within reach
    // and armed is kept: no blow lost turning from foe to foe.
    if (t && t.hp > 0 && a && (this.tick + e.id) % 4 === 0) {
      const gap = this.gap(e, t);
      const chasing = gap > toFp(a.range + this.rangeBonus(e, t)) + FP / 8;
      if (chasing || this.rank(t) > 0) {
        const better = this.enemyNear(e, def.sight * FP, false, a, true);
        // As urgent: half a tile nearer at least (two falling back side by side, swapped each time) and, on foot, in a
        // straight line (Fable review: two foes on either side of a valley, each nearer by the way to the other, for ever).
        // One within reach already needs no walk (Fable review 2: a foe behind a pillar, in reach of a shooter, was left be).
        const reach = (b: Entity) => this.gap(e, b) <= toFp(a.range + this.rangeBonus(e, b)) + FP / 8;
        const nearer = (b: Entity) => this.gap(e, b) + FP / 2 < gap && (soars(e) || b.def.kind === 'building' || reach(b) || this.grid.lineWalkable(e.x, e.y, b.x, b.y, !!(e.support & KIT.patte)));
        if (better && better !== t && (this.rank(better) < this.rank(t) || (chasing && this.rank(better) === this.rank(t) && nearer(better)))) {
          o.target = better.id;
          t = better;
          e.goal = null;
        }
      }
    }
    if (!t || t.hp <= 0 || !this.sees(e.owner, t) || this.gap(e, t) > (def.sight + 2) * FP) {
      // Lost to distance while still in view (fled, or the path to it winds away round a cliff): leave it be for a
      // while, else the unit walks back to its goal, sees it again and turns round, for ever. So too one lost from view
      // with no straight way to it (behind a wall the chase was going round, point 364).
      // Not one within its reach (it fights on when seen again), nor a flyer (out of view over a plateau and back).
      const behind = !!t && t.hp > 0 && !this.sees(e.owner, t) && !!a && !soars(e) && !flies(t) && this.gap(e, t) > toFp(a.range + this.rangeBonus(e, t)) + FP / 8 && !this.grid.lineWalkable(e.x, e.y, t.x, t.y, !!(e.support & KIT.patte));
      if (t && t.hp > 0 && (this.sees(e.owner, t) || behind)) [e.ignore, e.ignoreUntil] = [t.id, this.tick + ticks(10)];
      // A second foe so given up behind a wall while the first still is (each behind its own long wall, the way round
      // one leading toward the other, point 364: from one to the other for ever): on toward its point, picking no fight
      // by sight a while (it still answers a shot). Not for foes that fled in view (Fable review: two harassers then led
      // an army past a base).
      if (behind) {
        if (e.behind && e.behind !== t!.id && this.tick < e.behindUntil) e.calmUntil = this.tick + ticks(10);
        [e.behind, e.behindUntil] = [t!.id, this.tick + ticks(10)];
      }
      t = (this.tick + e.id) % 4 === 0 && this.tick >= e.calmUntil ? this.enemyNear(e, def.sight * FP, false, this.weapon(e), true) : undefined;
      // A target just lost: the shortcut weighed again from where the chase left it (Fable review of 7984caf0).
      if (!t && o.target && o.via) {
        o.via = o.out = undefined;
        this.routeByPortal(e, o);
      }
      o.target = t?.id ?? 0;
      if (!t && o.via && this.throughPortal(e, o)) return; // linked Portails (06/12, question 26)
      if (!t && this.goTo(e, o.x, o.y)) {
        if (!o.back) return this.setOrder(e, null);
        // A patrol turns round at each end.
        [o.x, o.y, o.back] = [o.back[0], o.back[1], [o.x, o.y]];
        e.goal = null;
      }
      if (!t) return;
      e.goal = null;
    }
    return this.strike(e, t);
  }
  const t = this.entities.get(o.target);
  // Its shooters let out: nothing left aboard to fire at the target it was given.
  if (this.weapon(e)?.escort && !this.carriesArms(e)) return this.setOrder(e, null);
  // A building under a Bouclier de plasma: its attackers turn to something else (équilibreur 24/11).
  if (!t || t.hp <= 0 || t.inside || (t.phased > 0 && t.def.kind === 'building') || (!this.sees(e.owner, t) && (o.auto || this.hidden(t)))) return this.setOrder(e, null);
  if (o.auto && dist(e.x, e.y, o.lx, o.ly) > (def.sight + 3) * FP) {
    // Chased too far: walk back.
    return this.setOrder(e, { kind: 'move', x: o.lx, y: o.ly, arrive: FP });
  }
  if (o.auto && this.rank(t) > 0 && (this.tick + e.id) % 4 === 0) {
    const better = this.enemyNear(e, def.sight * FP);
    if (better && this.rank(better) < this.rank(t)) o.target = better.id;
  }
  this.strike(e, t);
}

/** Which way a Sphinx faces, as it is drawn (render/units.ts): its foe in reach, else the way it last went. None (0, 0)
 * before it ever moved or fought: it is drawn facing the map's middle. */
export function look(this: World, e: Entity): void {
  const o = e.order;
  const t = o?.kind === 'attack' || o?.kind === 'attackMove' ? this.entities.get(o.target) : undefined;
  const a = this.weapon(e);
  const foe = t && a && t.hp > 0 && this.gap(e, t) <= toFp(a.range + this.rangeBonus(e, t) + 1.5);
  const [x, y] = foe ? [t.x - e.x, t.y - e.y] : [e.x - e.px, e.y - e.py];
  if (x || y) [e.lookX, e.lookY] = [x, y];
}

/** Whether a unit may strike that way: any, but a Sphinx in stone's 110° before its head as it turned (Adrien 22/12), the
 * target's body within it. */
export function faces(this: World, e: Entity, t: Entity): boolean {
  if (e.statue === 0 || (!e.lookX && !e.lookY)) return true;
  const [x, y] = [t.x - e.x, t.y - e.y];
  const dot = x * e.lookX + y * e.lookY;
  const cross = Math.abs(x * e.lookY - y * e.lookX);
  // tan 55° = 1.428, in whole numbers.
  return dot > 0 && (cross - t.radius * dist(0, 0, e.lookX, e.lookY)) * 1000 <= 1428 * dot;
}

/** Whether a Tempête de sable stops that shot (Adrien 22/12, buildings too since his answer of 23/12), whoever cast it:
 * a unit or a building caught in one, by its middle, shoots at nothing, and nothing hits it from afar. A Fortin's garrison counts as the Fortin; blows and spells pass.
 * `a`: the attack that would strike `t` (against: the Golem's fists are no shot), or the shot whose splash reaches it. */
export function sanded(this: World, e: Entity, t: Entity, a: Attack): boolean {
  if (!this.storms.length || a.escort || (isMelee(a) && !this.rangeBonus(e, t))) return false;
  if (e.inside) e = this.entities.get(e.inside) ?? e;
  const within = (z: World['storms'][number], o: Entity) => dist(z.x, z.y, o.x, o.y) <= z.r;
  return this.storms.some((z) => within(z, e) || within(z, t));
}

/** Attacks if in range, otherwise closes in. */
export function strike(this: World, e: Entity, t: Entity): void {
  const w = this.weapon(e);
  if (!w) return;
  if (!hits(w, t)) return this.setOrder(e, null);
  if (!this.faces(e, t)) return this.setOrder(e, null);
  const a = against(w, t);
  // Out of its reach for the storm's time: another target, or on its way. One it was told to shoot, it waits for.
  const sanded = this.sanded(e, t, a);
  if (sanded && e.order?.kind === 'attackMove') {
    e.order.target = 0;
    e.goal = null;
    return;
  }
  if (sanded && e.order?.kind === 'attack' && e.order.auto) return this.setOrder(e, null);
  // Too near for the Canon X-04 (Adrien 20/12: minimum range 2): it lets the target be, for another within its reach.
  // Under an attack-move it keeps on its way (review 21/12: the whole order was dropped).
  if (a.minRange && this.gap(e, t) < toFp(a.minRange)) {
    if (e.order?.kind === 'attackMove') {
      e.order.target = 0;
      e.goal = null;
      return;
    }
    return this.setOrder(e, null);
  }
  if (this.gap(e, t) > toFp(a.range + this.rangeBonus(e, t)) + FP / 8) return e.stand || e.statue > 0 ? this.setOrder(e, null) : this.chase(e, t);
  // Too near for it (the Golem's blocks, Adrien 20/12; a flyer over the ground, 24/12): it steps back to its least reach,
  // straight away from the target.
  if (tooNear(this, e, t, a)) {
    const flyer = flies(e);
    const fixed = e.stand || e.held > 0;
    if (fixed && !flyer) return this.setOrder(e, null);
    let there = false;
    if (!fixed) {
      const d = dist(e.x, e.y, t.x, t.y);
      const [dx, dy] = d > 0 ? [e.x - t.x, e.y - t.y] : [FP, 0];
      // A flyer aims further, past a building's corners: it stops as soon as it is far enough.
      const want = toFp(leastReach(e, t, a)) + e.radius + t.radius * (flyer ? 2 : 1) + FP / 4;
      const n = d > 0 ? d : FP;
      there = this.goTo(e, t.x + idiv(dx * want, n), t.y + idiv(dy * want, n));
    }
    // The Golem, once it has stepped back, shoots from where it is: beside a building it may still be a little too near.
    if (flyer || !there) {
      // A flyer never shoots from too near (Adrien 24/12, Q90 B). One that cannot get away (it holds its position, is netted,
      // stopped by the map's edge, or followed for two seconds) turns to a foe far enough; short of one, under an
      // attack-move, it goes on its way as the Canon X-04 does. A target the player named is kept.
      if (!flyer || (!fixed && !there && ++e.shortTicks < ticks(2)) || (this.tick + e.id) % 4 !== 0) return;
      const o = e.order;
      if (o?.kind !== 'attackMove' && !(o?.kind === 'attack' && o.auto)) return;
      const other = this.enemyNear(e, fixed ? toFp(a.range) : (e.def as UnitDef).sight * FP, false, w, o.kind === 'attackMove', true);
      if (!other && (fixed || o.kind === 'attack')) return;
      e.shortTicks = 0;
      e.goal = null;
      o.target = other?.id ?? 0;
      // Left be meanwhile, else the next look round comes back to it at once.
      if (!fixed) [e.ignore, e.ignoreUntil] = [t.id, this.tick + ticks(2)];
      if (other) this.strike(e, other);
      return;
    }
  }
  e.shortTicks = 0;
  e.goal = null;
  e.path = [];
  // An unarmed unit's reach (équilibreur 05/12): it stands there with the army, and strikes nothing.
  if (a.escort) return;
  // Célérité naine (Adrien 22/12): the leap ends on the enemy with a blow of its own, over and above the Nain's attacks.
  if (e.type === 'nain' && e.boost > 0 && e.frozen === 0 && e.muted === 0 && e.phased === 0) {
    e.boost = 0;
    e.speed = this.baseSpeed(e);
    this.hit(e, t, a);
    if (t.hp <= 0 || e.hp <= 0) return;
  }
  // A Réservoir shoots nothing while its Acide anti-structure goes on (Adrien 30/12, Q143).
  if (e.cooldown > 0 || e.frozen > 0 || e.muted > 0 || e.acid) return;
  // Stimulant: attacks 50 % faster.
  if (e.phased > 0) return;
  if (sanded) return;
  if (a.spell) {
    if (!this.ready(e, a.spell) || this.hushed(e, ABILITIES[a.spell], a.spell, t.x, t.y)) return;
    this.spendMana(e, a.spell);
  }
  e.cooldown = this.reload(e, t, a);
  this.hit(e, t, a);
  // Adrien 20/12: the Baliste plasma may not move for 1.2 s after each shot.
  if (e.type === 'baliste') e.rooted = ticks(BALANCE.rules.balisteRoot);
  // Adrien 20/12: the Béhémoth's three rays. Its target named by the player takes all three; otherwise (A-move, or no
  // order) the two other rays go to the next nearest enemies in reach, units or buildings, all round. Short of them,
  // the rays left fall on its target too (the mail does not say).
  // The Conseil Itinérant's four projectiles likewise (Adrien, mail of 29/12; each on its own target, his answer of 30/12, Q134).
  this.volley(e, t, a, e.order?.kind === 'attack' && !e.order.auto);
  // Z Arc électrique (Adrien 20/12): the bolt leaps from the target to the enemy unit or building nearest it, then once
  // more, three targets in all, each leap within the shooter's range; no enemy that near, no leap. Fired at one of its
  // own, it leaps to enemies only.
  if (a.targets && a.targets > 1) {
    const struck = new Set([t.id]);
    let from = t;
    for (let n = 1; n < a.targets; n++) {
      let next: Entity | undefined;
      let best = Infinity;
      for (const o of this.entities.values()) {
        if (struck.has(o.id) || o === e || o.hp <= 0 || o.inside || o.def.kind === 'resource' || (o.phased > 0 && o.def.kind === 'building')) continue;
        if (!this.hostile(o.owner, e.owner) || !hits(a, o) || !this.sees(e.owner, o) || this.sanded(e, o, a)) continue;
        const g = this.gap(from, o);
        if (g <= toFp(a.range) && (g < best || (g === best && o.id < next!.id))) [next, best] = [o, g];
      }
      if (!next) break;
      struck.add(next.id);
      const shots = this.shots.length;
      this.hit(e, next, a);
      // Drawn from the target it leaps from.
      const shot = this.shots[shots];
      if (shot && shot.id === e.id) [shot.x1, shot.y1, shot.air1] = [from.x, from.y, flies(from)];
      from = next;
    }
  }
}

/** The time to `e`'s next blow after one at `t`, in ticks: its weapon's, and all that quickens or slows it. */
export function reload(this: World, e: Entity, t: Entity, a: Attack): number {
  // With the Trébuchet, a blow every 3.2 s at class S, the others at their own pace (Adrien 23/12).
  const every = trebuchetAt(this, e, t) ? BALANCE.rules.upgrades.trebuchetCooldown : a.cooldown;
  let wait = e.boost > 0 && (e.def as UnitDef).ability === 'stimulant' ? idiv(ticks(every) * 2, 3) : ticks(every);
  // Boost génétique: the Créature strikes every 0.9 s (équilibreur 24/11).
  if (e.type === 'creature' && this.level(e.owner, 'boostgenetique')) wait = ticks(BALANCE.rules.upgrades.boost.cooldown);
  // The Artefacterie's Agilité: each one a share off the time between blows.
  const quick = e.arts.length ? e.arts.filter((x) => x === 'artagilite').length * BALANCE.rules.upgrades.artefacts.agilite : 0;
  if (quick) wait = Math.max(1, idiv(wait * (100 - quick), 100));
  if (e.statue > 0) wait = idiv(wait * BALANCE.rules.upgrades.statue.rate, 100);
  if (e.pace > 0 || e.heavy > 0) wait = Math.max(1, idiv(wait * this.paceOf(e)[1], 100));
  return wait;
}

/** After a blow at `t`: the Béhémoth's two other rays, the Conseil Itinérant's three other projectiles (see strike). */
export function volley(this: World, e: Entity, t: Entity, a: Attack, named: boolean): void {
  const rays = e.type === 'behemoth' ? 2 : (a.barrels ?? 1) - 1;
  if (rays > 0) {
    const reach = toFp(a.range);
    const more = named ? [] : [...this.entities.values()]
      .filter((o) => {
        if (o === t || o.def.kind === 'resource' || o.hp <= 0 || o.inside || !this.hostile(o.owner, e.owner) || !hits(a, o) || !this.sees(e.owner, o) || this.sanded(e, o, a)) return false;
        return this.gap(e, o) <= reach && !tooNear(this, e, o, a);
      })
      .sort((x, y) => this.gap(e, x) - this.gap(e, y) || x.id - y.id)
      .slice(0, rays);
    for (let i = 0; i < rays; i++) {
      const o = more[i] ?? t;
      if (o.hp > 0) this.hit(e, o, a);
    }
  }
}

/**
 * The Conseil Itinérant shoots as it flies on, at what comes within its reach, as a Scarabée's passengers do (Adrien
 * 30/12, Q147): under any order but an attack, which strike sees to.
 */
export function broadside(this: World, e: Entity): void {
  const k = e.order?.kind;
  if (!k || k === 'attack' || k === 'attackMove' || k === 'heal' || e.cooldown > 0 || e.frozen > 0 || e.muted > 0 || e.phased > 0) return;
  const a = this.weapon(e);
  const t = a && this.enemyNear(e, toFp(a.range), false, a);
  if (!t) return;
  e.cooldown = this.reload(e, t, a);
  this.hit(e, t, a);
  this.volley(e, t, a, false);
}

/**
 * An attack's value against one target, by its class (fiches 2010): the class value, the bonuses against it, and the
 * upgrades and auras of the attacker (Forge, Présence des Échevins, Odin, Balise offensive).
 */
export function blow(this: World, e: Entity, t: Entity, a: Attack): number {
  const U = BALANCE.rules.upgrades;
  const machine = t.def.kind === 'building' || !!(t.def as UnitDef).mechanical || t.statue > 0;
  // Fiches 2010: the attack's value against the target's class; else the plain damage, more or less against machines.
  // The Walkyrie's Chasseuse (équilibreur 05/12) and the Belluaire's Mort aux faibles (Adrien 20/12): every side's
  // harvesters struck as light infantry.
  const cls = CLASSES.indexOf((e.type === 'walkyrie' || e.type === 'belluaire') && (t.def as UnitDef).worker ? 'BL' : clsOf(t));
  const base = this.classValue(e, a, cls);
  let bonus = a.vs ? 0 : (machine ? (a.vsMechanical ?? 0) : 0) + (t.def.kind === 'building' ? (a.vsStructure ?? 0) : 0);
  let upgrade = 0;
  // +10 % a level of the value against the target's class (2010 sheets). Z: the upgrade follows the weapon, so the armed
  // Tourelle and Assimilateur and the Sonde get it too (Z.doc); the Serf too (the Humans' sheet). Not the Robot moissonneur.
  upgrade = this.researched(e, a, base + bonus);
  if (e.type === 'moissonneur') upgrade += this.level(e.owner, 'robots') * U.robots;
  // The Échevins' presence (2010 sheet): +1 to the attack of the units within 13 of one of their Conseils.
  if (e.def.kind === 'unit' && this.nearCouncil(e)) upgrade += U.conseilAura.damage;
  const value = base + bonus + upgrade;
  // Présence galvanisante (Adrien, mail of 29/12): 10 % more for its side's I, IL, M and MM units within 16 of its
  // Conseil Itinérant (itself of class S).
  return this.galvanised(e) ? value + idiv(value * U.galvanisante.damage, 100) : value;
}

/** An attack's base value against a class (index in CLASSES); Munitions alchimiques (ex-Char lourd, Adrien 20/12): the Pégase on the ground 60 to all. */
export function classValue(this: World, e: Entity, a: Attack, cls: number): number {
  if (e.type === 'pegase' && !e.airborne && e.owner >= 0 && this.level(e.owner, 'charlourd')) return BALANCE.rules.upgrades.charlourd.vs[cls];
  // Trébuchet (équilibreur 01/12): the Ankylosaure's blow on a structure, 11 without it, 88 with it.
  if (e.type === 'ankylosaure' && CLASSES[cls] === 'S' && e.owner >= 0 && this.level(e.owner, 'trebuchet')) return BALANCE.rules.upgrades.trebuchetStructure;
  // Scie d'assaut (2010 sheet): more against structures and heavy machines, in its values so the panel shows it
  // (équilibreur 05/12).
  const saw = (CLASSES[cls] === 'S' || CLASSES[cls] === 'MM') && e.type === 'legionnaire' && e.owner >= 0 && this.level(e.owner, 'scieassaut') ? BALANCE.rules.upgrades.scieassautBonus : 0;
  return (a.vs ? a.vs[cls] : a.damage) + saw;
}

/** The attack research's share of a blow worth `value` (+10 % a level), for an attacker that gets it. */
export function researched(this: World, e: Entity, a: Attack, value: number): number {
  // The gods grow by their levels, not by the units' weapon research (équilibreur 24/11).
  const armed = e.def.kind === 'unit' ? e.type !== 'moissonneur' && !(e.def as UnitDef).levels : this.players[e.owner]?.faction === 'z';
  if (!armed) return 0;
  // The Auxiliaire: +1 a level, not 10 % of its 15 (the balancer, 2026-11-22).
  // 10 % truncated, at least 1 (équilibreur 01/12: 66 gives +6, 15 gives +1).
  const step = e.type === 'auxiliaire' ? BALANCE.rules.upgrades.auxiliaireRanged : Math.max(1, idiv(value, 10));
  return this.level(e.owner, this.attackLine(e, a)) * step;
}

/** Cri de guerre (much harder for a while) and the Artefacterie's Force (for good), on a blow's value; `force` alone if `late`, the Cri alone if `late` is false. */
export function boost(this: World, e: Entity, value: number, late?: boolean): number {
  let damage = value;
  if (late !== true && e.war > 0) damage += idiv(damage * e.warPct, 100);
  if (late === false) return damage;
  const force = e.arts.length ? e.arts.filter((x) => x === 'artforce').length * BALANCE.rules.upgrades.artefacts.force : 0;
  if (force) damage += idiv(damage * force, 100);
  return damage;
}

/** What a blow does to another one it reaches (a line, behind, a splash): the value against its own class, boosted; the Assassin dances. */
export function aside(this: World, e: Entity, o: Entity, a: Attack): number {
  const damage = this.boost(e, this.blow(e, o, a));
  return o.type === 'assassin' && !o.illusion ? idiv(damage * BALANCE.rules.upgrades.danseDuSoldat, 100) : damage;
}

/** Whether a unit's circle intersects the Laser lourd's two arcs, relative to the shooter. */
function touchesBeamSweep(dx: number, dy: number, radius: number, x: number, y: number, body: number): boolean {
  const d2 = x * x + y * y;
  const inner = Math.max(0, radius - body);
  const outer = radius + body;
  if (d2 < inner * inner || d2 > outer * outer) return false;

  const dot = dx * x + dy * y;
  const cross = Math.abs(dx * y - dy * x);
  const scale = 1_000_000;
  const tan = 700_208; // tan 35°, scaled by one million.
  // The radial projection lies on one of the arcs. Otherwise the closest point is the nearer endpoint.
  if (dot >= 0 && cross * scale <= dot * tan) return true;

  // Let u be the nearer endpoint's direction. The squared distance to r*u/|u| is at most body²
  // iff (d² + r² - body²)*|u| <= 2*r*(p·u). Compare signed squares to avoid rounding the endpoint.
  const offset = BigInt(d2 + radius * radius - body * body);
  const projection = 2n * BigInt(radius) * BigInt(dot * scale + cross * tan);
  const length2 = BigInt(dx * dx + dy * dy) * BigInt(scale * scale + tan * tan);
  const signedSquare = (n: bigint) => n * (n < 0n ? -n : n);
  return signedSquare(offset) * length2 <= signedSquare(projection);
}

/** Deals one attack's damage (with the attacker's Forge upgrades), alerts the victim and lets it fight back. */
export function hit(this: World, e: Entity, t: Entity, a: Attack, fuseImpacts?: FuseImpact[]): void {
  // A Mur d'énergie stops shots: they flare on it.
  // A god's long melee reach (2,5) does not go over a Mur d'énergie either: it stops any blow from 1 or more.
  const stop = a.range >= 1 && this.walled(e.x, e.y, t.x, t.y);
  if (stop) return void this.shots.push({ x1: e.x, y1: e.y, x2: stop.x, y2: stop.y, kind: 'ranged', type: e.type, air1: flies(e), air2: false });
  // A Double énergétique's blow (équilibreur 11/12): seen, as its original's, and nothing more.
  if (e.illusion) return void this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: isMelee(a) && !this.rangeBonus(e, t) ? 'melee' : 'ranged', type: e.type, id: e.id, to: t.id, air1: flies(e), air2: flies(t) });
  const U = BALANCE.rules.upgrades;
  const value = this.blow(e, t, a);
  // Cri de guerre first, then Seth, the Artefacterie's Force last (their rounding in this order).
  let damage = this.boost(e, value, false);
  // Seth (notice: he hits the weakest soldiers hard, to finish them cruelly): more against a unit under half its health.
  damage = this.boost(e, damage, true);
  // Courroux du marteau: the charged blow.
  if (e.charged > 0 && isMelee(a)) {
    damage *= U.courroux;
    e.charged = 0;
    // Thor evolved (notice): the blow sends a shock wave through the enemies on the ground round the target.
    const wave = spell('courroux', e.lvl).radius ?? 0;
    if (wave > 0) {
      for (const o of [...this.entities.values()]) {
        if (o === t || o.def.kind !== 'unit' || o.hp <= 0 || o.inside || flies(o) || !this.hostile(o.owner, e.owner) || this.gap(t, o) > toFp(wave)) continue;
        this.hurt(o, a.damage, e.owner);
      }
    }
  }
  // Danse du soldat (2010 sheet: dodges a third of the attacks, near or far; without chance, it takes two thirds of each).
  // A Double énergétique has no passive (équilibreur 11/12, Q2 B): not this one either.
  if (t.type === 'assassin' && !t.illusion) damage = idiv(damage * BALANCE.rules.upgrades.danseDuSoldat, 100);
  if (fuseImpacts) {
    fuseImpacts.push({ source: e, target: t, damage, attack: a });
    return;
  }
  // Sphère de renvoi (fiche 2010, mod): half the blow goes back to the attacker, whoever it is (own side too: kept on
  // purpose, rule 47), the other half is taken; it ends after its time or once `max` points have gone back.
  if (t.reflect > 0 && e.def.kind === 'unit' && e.hp > 0) {
    const back = Math.min(t.reflectLeft, idiv(damage * U.renvoiPercent, 100));
    damage -= back;
    this.hurt(e, back, t.owner);
    if ((t.reflectLeft -= back) <= 0) t.reflect = 0;
  }
  const hp0 = Math.max(0, t.hp);
  // The Walkyrie's Pourfendeuse (équilibreur 05/12): the armour of what she strikes counts for nothing, gods' too, not buildings'.
  const dealt = this.hurt(t, damage, undefined, e.type === 'walkyrie' && t.def.kind === 'unit');
  // The Accumulateur's Décharge (Adrien 27/12): every other blow harder for a while, one more each; not this one.
  if (a.spell === 'decharge') t.shocks = [...t.shocks.filter((until) => until > this.tick), this.tick + ticks(ABILITIES.decharge.duration)];
  // Z Laser lourd (points 324, 351): half a blow against each unit or building the two sweeps cross, its own
  // side's spared (Adrien 27/12, Q112 B).
  const beamSweep = e.kit === 'laserlourd' ? Math.min(dist(e.x, e.y, t.x, t.y), toFp(a.range)) : undefined;
  let beamImpacts: Shot['beamImpacts'];
  if (beamSweep) {
    beamImpacts = [];
    const dx = t.x - e.x;
    const dy = t.y - e.y;
    // around includes the body's edge and a tick's movement. A teleported target may be filed twice.
    const candidates = [...new Set(this.around(e.x, e.y, beamSweep))].sort((a, b) => a.id - b.id);
    for (const o of candidates) {
      if (o === e || o === t || o.def.kind === 'resource' || o.hp <= 0 || o.inside || !hits(a, o) || (o.owner >= 0 && !this.hostile(e.owner, o.owner))) continue;
      if (!touchesBeamSweep(dx, dy, beamSweep, o.x - e.x, o.y - e.y, o.radius) || this.walled(e.x, e.y, o.x, o.y) || this.sanded(e, o, a)) continue;
      const swept = this.hurt(o, idiv(this.aside(e, o, a), 2), e.owner);
      beamImpacts.push({ x: o.x, y: o.y, air: flies(o), id: o.id, ...(swept === 0 ? { harmless: true } : {}) });
    }
  }
  // Attaque de singularité (équilibreur 24/11): the Druide's blow drains as much energy as it takes hit points (not
  // shield, Codex 26/11).
  if (e.type === 'druide' && t.mana > 0) t.mana = Math.max(0, t.mana - toFp(hp0 - Math.max(0, t.hp)));
  // Disque tournoyant (équilibreur 24/11; built in, no research since 28/11): a share of what the target took to all
  // round it. Équilibreur 05/12: 30 %, to units and buildings, allies as well as enemies (not the Discobole itself).
  if (e.type === 'discobole' && e.owner >= 0) {
    const D = ABILITIES.disquetournoyant;
    const share = idiv(dealt * D.damage!, 100);
    if (share > 0)
      for (const o of [...this.entities.values()]) {
        if (o === t || o === e || o.def.kind === 'resource' || o.owner < 0 || o.hp <= 0 || o.inside || flies(o) || this.gap(t, o) > toFp(D.radius!) || this.sanded(e, o, a)) continue;
        this.hurt(o, share, e.owner);
      }
  }
  // Armée des enfers (notice): a ghost vanishes once it has dealt its share of damage (or when its time is up).
  if (e.type === 'fantome' && (e.dealt += dealt) >= U.fantomeDamage) e.hp = 0;
  // Z Jet sonique: every ground unit on the band from the shooter to its target is hit too, friend or foe (Z.doc), and
  // every building (équilibreur 06/12), flyers only from a flying socle (Adrien 27/12); the band a.line wide (Adrien 22/12, backlog 507: 0.5; +0.2 a socle level, 05/12), a body on it
  // once it overlaps it (a building as the circle in its footprint). On a Tourelle or an Assimilateur it spares its
  // side's buildings, on a socle it does not (équilibreur 06/12, 19 h 52).
  if (a.line) {
    const tower = e.def.kind === 'building' && e.owner >= 0;
    const half = toFp(a.line / 2);
    const [lx, ly] = [t.x - e.x, t.y - e.y];
    const len2 = lx * lx + ly * ly || 1;
    for (const o of [...this.entities.values()]) {
      // The target itself (o === t) took the blow above, whoever it is: only the band's others are sorted here.
      if (o === e || o === t || (o.def.kind !== 'unit' && o.def.kind !== 'building') || o.hp <= 0 || o.inside || !hits(a, o)) continue;
      if (tower && o.def.kind === 'building' && o.owner >= 0 && !this.hostile(e.owner, o.owner)) continue;
      const k = (o.x - e.x) * lx + (o.y - e.y) * ly;
      if (k <= 0 || k >= len2) continue;
      const cross = Math.abs((o.x - e.x) * ly - (o.y - e.y) * lx);
      const r = o.radius + half; // a building's: half its size
      if (cross * cross <= r * r * len2 && !this.sanded(e, o, a)) this.hurt(o, this.aside(e, o, a), e.owner);
    }
  }
  // Z Lance-flammes (équilibreur 22/11): a jet the length of its range from the shooter's edge, through the target and
  // on; every enemy on the ground on it burns, between and behind (each the blow against its own class). So does every
  // one whose body is within a.burst of the target (Adrien 27/12; provisional: at full strength, units alone, from the
  // edge a building turns to the shooter). Once each.
  if (a.flame) {
    const [lx, ly] = [t.x - e.x, t.y - e.y];
    const len = dist(e.x, e.y, t.x, t.y) || 1;
    const end = e.radius + toFp(a.range);
    const wall = t.def.kind === 'building' ? Math.min(t.radius, len) : 0;
    const [bx, by] = [t.x - idiv(lx * wall, len), t.y - idiv(ly * wall, len)];
    const burst = a.burst ? toFp(a.burst) : -1;
    for (const o of [...this.entities.values()]) {
      // Proposition 4 (provisional): allies on the line spared.
      if (o === e || o === t || o.def.kind !== 'unit' || o.hp <= 0 || o.inside || flies(o) || (!BALANCE.rules.z.flameHitsAllies && !this.hostile(o.owner, e.owner))) continue;
      // Along the line and off it, in whole units (no floating root in the simulation).
      const k = idiv((o.x - e.x) * lx + (o.y - e.y) * ly, len);
      const cross = idiv(Math.abs((o.x - e.x) * ly - (o.y - e.y) * lx), len);
      const onLine = k > 0 && k - o.radius <= end && cross <= o.radius + FP / 4;
      if ((onLine || dist(o.x, o.y, bx, by) - o.radius <= burst) && !this.sanded(e, o, a)) this.hurt(o, this.aside(e, o, a), e.owner);
    }
  }
  // Z Canon X-04: fired at a target in contact, the shooter takes its own blast (Z.doc).
  if (a.selfHit && this.gap(e, t) <= FP / 2) this.hurt(e, damage, e.owner);
  // The Élémentaire d'eau's icy shot slows what it hits.
  if (e.type === 'elemeau' && t.def.kind === 'unit') {
    t.chill = ticks(BALANCE.rules.upgrades.glace.seconds);
    if (t.boost === 0) t.speed = this.baseSpeed(t);
  }
  // Lames empoisonnées: a Belluaire's blade poisons living units.
  if (e.type === 'belluaire' && this.level(e.owner, 'lamesempoisonnees')) {
    if (poisoned(t)) t.poison = ticks(U.poison.seconds);
    // Équilibreur 01/12: the poisoned blade also strikes every enemy in melee reach in front of it, within 30° (15° a side).
    const [fx, fy] = [t.x - e.x, t.y - e.y];
    const flen = dist(e.x, e.y, t.x, t.y);
    for (const o of [...this.entities.values()]) {
      if (o === t || o === e || o.def.kind !== 'unit' || o.hp <= 0 || o.inside || flies(o) || !this.hostile(o.owner, e.owner) || this.gap(e, o) > toFp(a.range) + FP / 8) continue;
      const dot = (o.x - e.x) * fx + (o.y - e.y) * fy;
      // Its body within 15° of the blow's line, not its centre (two bodies side by side are 44° apart; Fable 02/12):
      // tan 15° = 0.268, in whole numbers.
      const cross = Math.abs((o.x - e.x) * fy - (o.y - e.y) * fx);
      if (dot <= 0 || (cross - o.radius * flen) * 1000 > 268 * dot) continue;
      this.hurt(o, this.aside(e, o, a), e.owner);
      if (poisoned(o)) o.poison = ticks(U.poison.seconds);
    }
  }
  // Area weapons splash, half damage, on the ground units round the target. No Armes chimiques any more (Adrien, mail of
  // 29/12): the Alchimiste and the Tour alchimistique hit their target alone. The Char Pégase on the ground has no zone
  // of its own: its Munitions alchimiques give it one (his answer of 30/12, Q137), whole over a radius of 1,
  // allies too (Q145; chemicalSplash).
  const munitions = e.type === 'pegase' && !e.airborne && this.level(e.owner, 'charlourd') > 0;
  const splash = munitions ? Math.max(a.splash ?? 0, U.chemicalSplash) : a.splash;
  // The Baliste plasma's and the Drake's (équilibreur 01/12) hurt allies too.
  const allies = a.allies || munitions;
  if (splash) {
    for (const o of [...this.entities.values()]) {
      if (o === t || o === e || o.def.kind !== 'unit' || o.hp <= 0 || o.inside) continue;
      if (allies ? flies(o) !== flies(t) : flies(o) || !this.hostile(o.owner, e.owner)) continue;
      if (dist(o.x, o.y, t.x, t.y) <= toFp(splash) && !this.sanded(e, o, a)) this.hurt(o, a.full || munitions ? this.aside(e, o, a) : idiv(this.aside(e, o, a), 2), e.owner);
    }
  }
  // The Réservoir's puddle of acid (Adrien, mail of 29/12), under what it hit on the ground: its first bite a second on.
  if (a.puddle && !flies(t)) this.clouds.push({ owner: e.owner, x: t.x, y: t.y, r: toFp(a.puddle.radius), damage: a.puddle.damage, hits: a.puddle.seconds, next: this.tick + ticks(1), ground: true });
  this.finishHit(e, t, a, beamSweep, beamImpacts);
}

/** `building`: the one a batch of blasts chose, so the alert points at it and not at a unit hurt in the same tick. */
function attackAlert(w: World, owner: number, building: Entity | boolean): void {
  if (w.tick - (w.lastAlert[owner] ?? -Infinity) <= ticks(15)) return;
  w.lastAlert[owner] = w.tick;
  w.say(owner, building ? 'Votre base est attaquée !' : 'Vos troupes sont attaquées !', 'alert');
  if (typeof building === 'object') w.events[w.events.length - 1].at = { x: building.x, y: building.y };
}

/** Report an attack and let the victim fight back. */
export function finishHit(this: World, e: Entity, t: Entity, a: Attack, beamSweep?: number, beamImpacts?: Shot['beamImpacts'], response: { credit: boolean; retaliate: boolean; alerts?: Map<number, Entity | false> } = { credit: true, retaliate: true }): void {
  if (response.retaliate) t.lastAttacker = e.id;
  if (response.credit) this.creditHit(t, e.owner);
  // Struck by its own side (an explicit attack order): no alarm, and nobody strikes back.
  const own = e.owner >= 0 && t.owner >= 0 && !this.hostile(e.owner, t.owner);
  if (!own) {
    const building = t.def.kind === 'building';
    // During simultaneous blasts, any building hit takes priority over a troop alert for that player.
    if (response.alerts) response.alerts.set(t.owner, response.alerts.get(t.owner) || (building && t));
    else attackAlert(this, t.owner, building);
  }
  // The Ankylosaure's Trébuchet throws its rock (équilibreur 01/12): a shot, not a blow.
  this.shots.push({ x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: isMelee(a) && !this.rangeBonus(e, t) ? 'melee' : 'ranged', type: e.type, id: e.id, to: t.id, air1: flies(e), air2: flies(t), ...(beamSweep === undefined ? {} : { beamSweep, beamImpacts }) });
  if (own || !response.retaliate) return;
  // Idle soldiers hit from afar fight back; against a soldier shooting out of a bunker, at the bunker.
  if (e.inside) e = this.entities.get(e.inside) ?? e;
  const td = t.def as UnitDef;
  if (!t.order && !t.held && t.def.kind === 'unit' && td.attack && !td.attack.escort && !td.worker && hits(td.attack, e) && this.faces(t, e) && !this.sanded(t, e, against(td.attack, e))) {
    this.setOrder(t, { kind: 'attack', target: e.id, auto: true, lx: t.x, ly: t.y });
  }
  // So do soldiers attack-moving that are not already fighting a soldier, even while walking on past an
  // unreachable target (calmUntil), unless the shooter is the very one they just gave up on.
  const o = t.order;
  // Not at one inside its minimum range (the Canon X-04): it could not shoot it, and planned its way anew at each blow.
  const tooNear = () => {
    const tw = this.weapon(t);
    const mr = tw && against(tw, e).minRange;
    return !!mr && this.gap(t, e) < toFp(mr);
  };
  if (o?.kind === 'attackMove' && !t.held && arms(td.attack) && hits(td.attack, e) && !(e.id === t.ignore && this.tick < t.ignoreUntil) && !tooNear() && !this.sanded(t, e, against(td.attack!, e))) {
    const current = this.entities.get(o.target);
    if (!current || current.hp <= 0 || this.rank(current) > this.rank(e)) {
      o.target = e.id;
      t.calmUntil = 0;
      t.goal = null;
    }
  }
}

export function chase(this: World, e: Entity, t: Entity): void {
  if (t.def.kind === 'building') {
    const fresh = !e.goal;
    this.goNear(e, t.tx, t.ty, (t.def as BuildingDef).size, depthOf(t.def as BuildingDef));
    // Its way planned now leads to the building.
    if (fresh && e.goal) e.chases = true;
    return;
  }
  // In the tick's turn, as goTo's (night review 01/12, point 1: 200 units told to attack planned all in one tick, and
  // every chaser of a fight each time its target moved a tile). Kept waiting, it walks on toward where it saw it.
  if (!e.goal || dist(e.goal.x, e.goal.y, t.x, t.y) > FP) {
    if (!this.planTurn(e, t.x, t.y)) {
      if (e.goal && e.path.length) this.follow(e, false);
      return void (e.shortTicks = 0);
    }
    e.chases = true;
  }
  if (!this.follow(e) || flies(e)) return void (e.shortTicks = 0);
  // At the end of its path and still out of reach (the target stands below a cliff): after two seconds,
  // leave it be for a while and pick another fight, rather than standing there for ever.
  if (++e.shortTicks < ticks(2)) return;
  e.shortTicks = 0;
  e.ignore = t.id;
  e.ignoreUntil = this.tick + ticks(10);
  // Walk on without picking a fight for a few seconds: others nearby are likely out of reach too.
  e.calmUntil = this.tick + ticks(5);
  e.goal = null;
  const o = e.order;
  if (o?.kind === 'attackMove') o.target = 0;
  else if (o?.kind === 'attack') this.setOrder(e, o.auto ? null : { kind: 'attackMove', x: o.lx, y: o.ly, target: 0 });
}

export function index(this: World): void {
  this.cells = new Map();
  for (const e of this.entities.values()) this.file(e);
}

export function file(this: World, e: Entity): void {
  const k = (tileOf(e.y) >> 3) * 1024 + (tileOf(e.x) >> 3);
  const list = this.cells!.get(k);
  if (list) list.push(e);
  else this.cells!.set(k, [e]);
}

/** Entities that may lie within `range` of a point, edges included (a superset: callers still measure). */
export function around(this: World, x: number, y: number, range: number): Iterable<Entity> {
  if (!this.cells) return this.entities.values();
  const r = range + CELL_MARGIN * FP;
  const out: Entity[] = [];
  for (let cy = Math.max(0, tileOf(y - r)) >> 3; cy <= tileOf(y + r) >> 3; cy++) {
    for (let cx = Math.max(0, tileOf(x - r)) >> 3; cx <= tileOf(x + r) >> 3; cx++) {
      for (const t of this.cells.get(cy * 1024 + cx) ?? []) if (this.entities.get(t.id) === t) out.push(t);
    }
  }
  return out;
}

/** Edge-to-edge distance. Only what it reads is asked for: the renderer measures it between places of a tick ago too. */
export function gap(this: World, e: Pick<Entity, 'x' | 'y' | 'radius'>, t: Pick<Entity, 'x' | 'y' | 'radius' | 'def' | 'tx' | 'ty'>): number {
  if (t.def.kind === 'unit') return dist(e.x, e.y, t.x, t.y) - e.radius - t.radius;
  const size = (t.def as BuildingDef).size;
  const nx = Math.max(t.tx * FP, Math.min(e.x, (t.tx + size) * FP));
  const ny = Math.max(t.ty * FP, Math.min(e.y, (t.ty + depthOf(t.def as BuildingDef)) * FP));
  return dist(e.x, e.y, nx, ny) - e.radius;
}

/** A transport with a shooter aboard (a Scarabée's passengers shoot out of it; nobody out of a flyer, revue 06/12). */
export function carriesArms(this: World, e: Entity): boolean {
  if ((!(e.def as UnitDef).bunker && !(e.def as UnitDef).transport) || flies(e)) return false;
  for (const p of this.entities.values()) if (p.inside === e.id && p.hp > 0 && !(p.def as UnitDef).worker && (this.fightsWith(p)?.range ?? 0) > 1) return true;
  return false;
}

/** The weapon a unit takes a target it was given on with: its own, or its shooters aboard (Adrien 25/12: the Scarabée). */
export function aimsWith(this: World, e: Entity): Attack | undefined {
  // A Double énergétique takes on its target for show (équilibreur 11/12).
  const a = this.weapon(e);
  return arms(a) || this.carriesArms(e) ? a : undefined;
}

/** What the armed allies within an unarmed unit's sight fight (équilibreur 05/12): the nearest of their targets it sees. */
export function fought(this: World, e: Entity): Entity | undefined {
  const reach = (e.def as UnitDef).sight * FP;
  let best: Entity | undefined;
  let near = Infinity;
  for (const u of this.around(e.x, e.y, reach)) {
    const o = u.order;
    if (u === e || u.owner !== e.owner || u.def.kind !== 'unit' || u.hp <= 0 || u.inside || (u.def as UnitDef).worker || (o?.kind !== 'attack' && o?.kind !== 'attackMove') || !o.target) continue;
    if (dist(u.x, u.y, e.x, e.y) > reach || !this.fightsWith(u)) continue;
    const t = this.entities.get(o.target);
    if (!t || t.hp <= 0 || t.inside || !this.hostile(t.owner, e.owner) || !this.sees(e.owner, t)) continue;
    const d = this.gap(e, t);
    if (d < near || (d === near && t.id < best!.id)) [best, near] = [t, d];
  }
  return best;
}

/** How urgent an enemy is to hit: 0 what shoots back (soldiers, defences), 1 other units (workers), 2 buildings. */
export function rank(this: World, t: Entity): number {
  // A Double énergétique looks armed like the unit it copies: the enemy cannot tell it apart.
  // An unarmed unit's reach (Prêtresse, Scarabée, équilibreur 05/12) is no weapon.
  const armed = arms(this.weapon(t)) && !(t.def as UnitDef).worker;
  return armed ? 0 : t.def.kind === 'unit' ? 1 : 2;
}

/** Most threatening visible enemy within range: armed units and defences first, then workers, then buildings. */
/**
 * `strongest` (an attack-move, équilibreur 05/12): of the nearest, the one this weapon hits hardest by its class; two
 * enemies are as near when within half a tile of each other. `clear`: none nearer than the least reach.
 */
export function enemyNear(this: World, e: Entity, range: number, unitsOnly = false, a = this.weapon(e), strongest = false, clear = false): Entity | undefined {
  let best: Entity | undefined;
  let bestScore = Infinity;
  const slack = strongest && a ? FP / 2 : 0;
  // `strongest`: every one within reach of the best kept, to choose among them after (the same whatever the scan's order).
  const near: [Entity, number][] = [];
  for (const t of this.around(e.x, e.y, range)) {
    if (!this.hostile(t.owner, e.owner) || t.def.kind === 'resource' || t.hp <= 0 || (unitsOnly && t.def.kind !== 'unit')) continue;
    if (a && !hits(a, t)) continue;
    if (!this.faces(e, t) || (a && this.sanded(e, t, against(a, t)))) continue;
    if (t.id === e.ignore && this.tick < e.ignoreUntil) continue;
    if (t.inside || (t.phased > 0 && t.def.kind === 'building')) continue; // sheltering in a bunker: hit the bunker; a plasma shield: another
    const d = this.gap(e, t);
    // The Canon X-04 (Adrien 20/12): nothing closer than its minimum range.
    if (a?.minRange && d < toFp(a.minRange)) continue;
    if (clear && a && tooNear(this, e, t, against(a, t))) continue;
    // No rank brings the score under d: past the best already, it cannot win (rank costs a weapon lookup).
    if (d > range || d > bestScore + slack || !this.sees(e.owner, t)) continue;
    const score = d + [0, 3 * FP, 8 * FP][this.rank(t)];
    if (slack) near.push([t, score]);
    // Ties go to the oldest entity, as when every entity was scanned in order.
    if (score < bestScore || (score === bestScore && t.id < best!.id)) [best, bestScore] = [t, score];
  }
  if (!slack || near.length < 2) return best;
  // As near as the nearest: the one hit hardest by its class, then the nearer, then the oldest.
  const blow = (t: Entity) => this.classValue(e, a!, CLASSES.indexOf(clsOf(t)));
  let top = best!;
  let topBlow = blow(top);
  for (const [t, score] of near) {
    if (score > bestScore + slack || t === top) continue;
    const b = blow(t);
    const ts = near.find(([o]) => o === top)![1];
    if (b > topBlow || (b === topBlow && (score < ts || (score === ts && t.id < top.id)))) [top, topBlow] = [t, b];
  }
  return top;
}

/** Most wounded friendly unit in sight. */
export function patient(this: World, e: Entity): Entity | undefined {
  let best: Entity | undefined;
  let worst = 1;
  const paid = !!(e.def as UnitDef).healMana;
  const mender = !(e.def as UnitDef).heal;
  // A Réparateur on a Tourelle mends only what is in its reach; on a socle, a little further (it goes there).
  const range = mender ? this.healReach(e) + (e.def.kind === 'building' ? 0 : 2 * FP) : (e.def as UnitDef).sight * FP;
  const busy = this.busy(e);
  for (const t of this.entities.values()) {
    if (t === e || t.owner !== e.owner || t.hp >= t.maxHp || t.hp <= 0) continue;
    // The Réparateur mends machines and, as the notice says (« véhicules et bâtiments »), finished buildings.
    // A healer's Soin mends no machine (balance designer 2026-11-22).
    if (t.def.kind === 'building' ? !mender || t.buildLeft > 0 : t.def.kind !== 'unit' || mender !== machineLike(t)) continue;
    // A Tourelle's reach counts from its edge, as a Réparateur's does (it cannot step closer).
    if ((t.def.kind === 'building' || e.def.kind === 'building' ? this.gap(e, t) : dist(e.x, e.y, t.x, t.y)) > range) continue;
    if (busy && this.gap(e, t) > this.healReach(e)) continue;
    if (paid && this.silenced(t.x, t.y)) continue;
    const f = t.hp / t.maxHp;
    if (f < worst) [best, worst] = [t, f];
  }
  return best;
}
