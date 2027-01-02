// Faction data (Humans, Isdaris, Z, Dieux), from XC Mod 1.53 (SC2) where it exists.
// Times are in SC "Normal" seconds; the simulation runs at "Faster" (see GAME_SPEED).
// Every balance number (hp, costs, damage, ability timings, AI thresholds) lives in balance.json, owned by the
// balance designer (see BALANCE.md); this file holds what each thing is and does.

import BALANCE from './balance.json';

export type Faction = 'humains' | 'isdaris' | 'z' | 'dieux';

export interface Cost {
  minerals: number;
  energy: number;
}

/** Every Z weapon a socle can be built with; the ones that fight, for the Tourelle and the Assimilateur. */
const SOCLE_WEAPONS = ['laser', 'flammes', 'roquettes', 'dechiqueteur', 'jetsonique', 'laserlourd', 'arc', 'canonx04', 'reparateur', 'accumulateur'];
// Flying socles: no Canon X-04 (notice: « uniquement terrestre »), nor the Déchiqueteur (équilibreur 01/12, question 2:
// D); the Lance-flammes theirs too since Adrien 30/12.
const FLYER_WEAPONS = SOCLE_WEAPONS.filter((k) => k !== 'canonx04' && k !== 'dechiqueteur');
// Bought at the socles' surcharges, those of Adrien's mail of 30/12 (his answer of 31/12, Q162).
const TOWER_WEAPONS = ['laser', 'flammes', 'roquettes', 'dechiqueteur', 'jetsonique', 'laserlourd', 'arc', 'canonx04'];
/** The Tourelle takes the Réparateur too (équilibreur 22/11), the Assimilateur not. */
const TURRET_WEAPONS = [...TOWER_WEAPONS, 'reparateur'];

/** What the Tanière, the Nid and the Centre A research, and with more, what each grows into (Adrien 30/12). */
const TANIERE = ['rquadripode', 'rquadripode2', 'rquadripode3', 'rhexapode', 'rhexapode2'];
const NID = ['rcoleoptere', 'rcoleoptere2', 'rcoleoptere3', 'rbarge'];
const CENTRE_A = ['laser', 'lanceflammes', 'lanceroquettes', 'rdechiqueteur', 'rreparateur', 'rjetsonique', 'raccumulateur'];

/** The target classes: light and armoured biological (I, IL), mechanical, massive mechanical, structure (no heroic one
 * since the équilibreur's 01/12), and the gods' Divinité (D, Adrien 20/12; till each side's values come, worth what S is). */
export const CLASSES = ['BL', 'BA', 'M', 'MM', 'S', 'D'] as const;
export type DamageClass = (typeof CLASSES)[number];

export interface Attack {
  /** Against light biological targets (BL): what the cards show and the upgrades go by. */
  damage: number;
  /** Fiches 2010: the damage against each class, in the order of CLASSES; without it, `damage` (and `vsMechanical`). */
  vs?: number[];
  /** Extra range beyond touching, in tiles (melee: ~0.1). */
  range: number;
  cooldown: number;
  /** Damage modifier against mechanical targets (buildings count as mechanical). */
  vsMechanical?: number;
  /** Damage modifier against buildings only (the Golem's blocks: notice, « dégâts aberrants aux bâtiments »). */
  vsStructure?: number;
  /** Hits flying units (default: ranged attacks do, melee ones do not). */
  air?: boolean;
  /** Hits ground units and buildings (default: true). */
  ground?: boolean;
  /** Area weapon: half damage to the enemy ground units within this radius (tiles) of the target. */
  splash?: number;
  /** Its splash hurts allies too (the Baliste plasma and the Drake, équilibreur 01/12). */
  allies?: boolean;
  /** Its splash at full damage, not half (the Réservoir de substances: Adrien, mail of 29/12). */
  full?: boolean;
  /** It leaves a puddle where it lands on the ground (the Réservoir's acid: Adrien, mail of 29/12): so many seconds,
   * so much a second to every unit on the ground within its radius (tiles), friend or foe. */
  puddle?: { seconds: number; damage: number; radius: number };
  /** Z Jet sonique: a band this wide (tiles) from the shooter to its target; every unit on it, friend or foe, is hurt too
   * (équilibreur 05/12: 1 wide, +0.2 a socle level); on a Tourelle or an Assimilateur, not its side's buildings (06/12). */
  line?: number;
  /** Z Lance-flammes (équilibreur 22/11): a jet along the line of its range, burning every enemy on the ground on it,
   * between the shooter and its target and behind it. */
  flame?: boolean;
  /** Z Lance-flammes (Adrien 27/12): it burns this far round its target too (tiles), beyond the line. */
  burst?: number;
  /** Z Arc électrique: this many targets in all, the bolt leaping from each to the enemy nearest it (Adrien 20/12). */
  targets?: number;
  /** So many projectiles a volley (the Conseil Itinérant's four: Adrien, mail of 29/12): beyond the first, each on the
   * next nearest enemy in reach, as the Béhémoth's rays; short of enemies, on the first. */
  barrels?: number;
  /** Each blow is this spell cast: its energy, its rest (Z Accumulateur, Adrien 27/12). */
  spell?: string;
  /** Z Canon X-04: fired at a target in contact, the shooter takes the blast too. */
  selfHit?: boolean;
  /** Z Canon X-04 (Adrien 20/12): fires at nothing nearer than this, edge to edge. */
  minRange?: number;
  /** Strikes only targets of these classes (the Golem: structures and heavy machines, équilibreur 2026-11-22). */
  only?: DamageClass[];
  /** Strikes nothing nearer than this (tiles, gap between bodies): the Golem's blocks (Adrien 20/12). */
  min?: number;
  /** A second attack, always there beside this one, for what this one does not strike (the Golem's fists, Adrien 20/12). */
  second?: Attack;
  /** Never strikes, nor shown: an unarmed unit's reach, so it keeps up with an attack-move (équilibreur 05/12: 0 at 6). */
  escort?: boolean;
  /** A melee blow whatever its reach (the melee gods strike at 2.5, équilibreur 05/12); without it, a reach under 1. */
  melee?: boolean;
}

/** A melee blow: hand to hand, or the long reach of a melee god (équilibreur 05/12). */
export const isMelee = (a: Attack): boolean => a.melee ?? a.range < 1;

/** Can this attack reach that target, flying or not? */
export function reaches(a: Attack, flying: boolean): boolean {
  return (flying ? (a.air ?? !isMelee(a)) : a.ground !== false) || (!!a.second && reaches(a.second, flying));
}

/** A weapon that fights: not the unseen 0 at 6 an unarmed unit keeps up with an attack-move by (équilibreur 05/12). */
export const arms = (a: Attack | undefined): a is Attack => !!a && !a.escort;

/** A caster's own energy (fiches 2010, Z.doc; start from the mod): most, at birth, regained a second. */
export type Mana = readonly [number, number, number];

export interface UnitDef {
  mana?: Mana;
  /** Its class as a target (fiches 2010; provisional for the Dieux). */
  cls?: DamageClass;
  kind: 'unit';
  name: string;
  /** Buildings needed (finished, by count) before it can be trained. */
  requires?: Record<string, number>;
  hp: number;
  armor: number;
  speed: number;
  radius: number;
  sight: number;
  supply: number;
  cost: Cost;
  buildTime: number;
  attack?: Attack;
  /** HP restored per second to a nearby wounded ally. */
  heal?: number;
  /** Soigneur (fiche 2010, Soins): its hp come back `healPulse` at a time (every healPulse / heal s), `healRange` tiles off. */
  healPulse?: number;
  healRange?: number;
  /** Passive effects shown as an icon on its card (ABILITIES entries without a button of their own to press). */
  passives?: string[];
  /** Mana each pulse of healing costs (the Soin of the balance designer, 2026-11-22: 5 for 25 hp). */
  healMana?: number;
  worker?: boolean;
  /** Psychic shield points, absorbed before hp and recharging out of combat. */
  shield?: number;
  /** HP regained per second. */
  regen?: number;
  /** Inertia: acceleration at the start and braking at the end of a move, in tiles per second squared (none: full speed at once). */
  accel?: number;
  /** Permanently invisible: enemies only see it within range of one of their detectors. */
  cloaked?: boolean;
  /** A machine (vehicle, robot): takes `vsMechanical` bonuses like buildings, armoured by Blindage véhicules. */
  mechanical?: boolean;
  /** A tamed saurian, armoured by Peau épaisse. */
  beast?: boolean;
  /** Flies: straight over cliffs and buildings, out of reach of melee and ground-only weapons. */
  flying?: boolean;
  /** Hovers: moves over cliffs and water like a flyer, but is hit as a ground unit (Frigg, Élémentaire d'eau). */
  hover?: boolean;
  /** Reveals invisible enemies within this radius (tiles). */
  detector?: number;
  /** Active ability (key of ABILITIES). */
  ability?: string;
  /** Further abilities, after `ability`. */
  abilities?: string[];
  /** Lives this many seconds, then falls (Cadavre réanimé). */
  lifetime?: number;
  /** Units it can carry (Scarabée): they shoot from inside. */
  bunker?: number;
  /** Z socle: weapons (keys of WEAPONS) it can be built with, in place of the machine gun of `attack`. */
  /** Z socle: the level of its weapon (Z.doc: Quadripode and Coléoptère T1 1, Hexapode T1 2), one more per tier. */
  weaponLevel?: number;
  /** Z Barge: supply it carries, by tier. */
  transport?: number[];
  /** Z socle: what it becomes in the field, T2 then T3 (Z.doc), each unlocked by the next level of its research `r<type>`. */
  tiers?: TierStats[];
  weapons?: string[];
  /** Dieux: a god that summons these units at its feet, through its own queue, while it stands still. */
  trains?: string[];
  /** One per player at most, queued ones included (the gods). */
  unique?: boolean;
  /** A god's catch zone for a click, as a share of its selection circle's radius (game/input.ts GOD_FEET, 0.6 by
   * default): wider for a god whose feet stand apart, narrower for a slim one (selection study R2, 05/12). Interface only. */
  pickFeet?: number;
  /** Places buildings (Gaïa); by default only workers do. */
  builder?: boolean;
  /** Dieux (notice): the only buildings this unit raises, when not all its side's (Thor the Temple, Osiris the Fontaine). */
  builds?: string[];
  /** Comes back by itself at its side's headquarters this many seconds after dying (Gaïa). */
  respawn?: number;
  /** Needs `count` of these units standing, any of them (second-rank gods: two of the first rank). */
  requiresAny?: { of: string[]; count: number };
  /** Or these standing, all of them, in place of `requiresAny` (équilibreur 05/12: a god opens the next of its own
   * mythology, Thor Odin, Thor and Odin Frigg). */
  orRequires?: string[];
  /** Dieux: the god's 5 levels (XC.doc 2008), bought at the god. Stats by level (index 0 = level 1); price and time of
   * levels 2 to 5 (index 0 = level 2). What a god summons or calls down takes its base time divided by its level. */
  levels?: GodLevels;
  faction: Faction;
  hotkey: string;
}

interface GodLevels {
  hp: number[];
  armor: number[];
  speed: number[];
  damage?: number[];
  /** Its attack's reach by level (équilibreur 05/12: Apollon, Isis, Hadès +1, Frigg +0.5 a level). */
  range?: number[];
  /** Adrien 20/12: its blow by class, its time between blows and its splash, each level's own. */
  vs?: number[][];
  cooldown?: number[];
  splash?: number[];
  /** Hp healed each second, a pulse a second (Isis: balance designer 2026-11-22). */
  heal?: number[];
  cost: Cost[];
  time: number[];
}

export interface BuildingDef {
  /** Passive effects shown as an icon on its card (ABILITIES entries without a button of their own to press). */
  passives?: string[];
  mana?: Mana;
  /** Isdaris Obélisque (fiche 2010, mod): the buildings it materialises in its side's transfer zone. */
  builds?: string[];
  cls?: DamageClass;
  kind: 'building';
  name: string;
  /** Buildings needed (finished, by count) before it can be built. */
  requires?: Record<string, number>;
  hp: number;
  armor: number;
  /** Footprint, in tiles: square, or `size` along x by `depth` along y (the Portail's modules, backlog 459). */
  size: number;
  depth?: number;
  sight: number;
  /** Supply provided (positive) or used (negative). */
  supply: number;
  cost: Cost;
  buildTime: number;
  trains?: string[];
  /** Workers drop resources here. */
  dropoff?: boolean;
  /** Must sit on an energy well; then produces energy per second. */
  energyRate?: number;
  shield?: number;
  /** Isdaris: materialised from orbit, it builds itself (the worker is free at once). */
  warp?: boolean;
  /** Isdaris: radius (tiles) of the power field it projects; other warped buildings must stand inside one. */
  power?: number;
  /** Isdaris: must be placed inside a power field (Z: on its creep, the same field drawn as cables). */
  needsPower?: boolean;
  /** Z: the drone that builds it merges into it (it is gone), and the building then grows by itself. */
  absorbs?: boolean;
  /** Recharges the shields of friendly units within this radius (tiles), fast. */
  /** Voyageur, Réserve psy: cast the Recharge des boucliers on their own (fiche 2010, mod), from their own energy. */
  shieldCharge?: boolean;
  /** Further abilities, after `ability`. */
  abilities?: string[];
  /** Hides allied ground units and vehicles within this radius (tiles) from enemies without detection (Déflecteur). */
  cloakAura?: number;
  /** Defensive building: shoots enemy units in range. */
  attack?: Attack;
  /** Reveals invisible enemies within this radius (tiles). */
  detector?: number;
  /** Bunker: how many units can shelter inside. */
  bunker?: number;
  /** Its morph may be queued behind what it is making (the Alchimisterie, the balancer 2026-11-22). */
  queuesMorph?: boolean;
  /** Z Tourelle and Assimilateur: weapons (keys of WEAPONS) that can be bought for it, once (Z.doc: « arme adaptable »). */
  weapons?: string[];
  /** Z: the level its weapon fights at. */
  weaponLevel?: number;
  /** Z Pod: add-ons it raises beside it, one at a time (Plate-forme, Tourelle). */
  addons?: string[];
  /** Z: a Pod add-on, raised by a Pod, never by a drone. */
  addon?: boolean;
  /** Buildings this one can turn into, in place, through its production queue (paying the new one's cost). */
  morphs?: string[];
  /** One per player at most (the Trône, the Centre K; the Grand Conseil till Adrien's mail of 29/12). */
  unique?: boolean;
  /** Needs `count` of these units or buildings standing, any of them (Yggdrasill protecteur: two first-rank gods). */
  requiresAny?: { of: string[]; count: number };
  /** Not placed by workers: only reached by turning another building into it. */
  morphOnly?: boolean;
  /** An Isdaris extension's module (the extension's key): a building of its own beside its host, raised by the
   * extension's research, with its own hit points; gone, its host loses the extension (the user, 12/12). */
  moduleOf?: string;
  /** Upgrades researched here (keys of DEFS, kind 'upgrade'), through the production queue. */
  researches?: string[];
  /** Active ability (key of ABILITIES), aimed at a point of the map. */
  ability?: string;
  faction: Faction;
  hotkey: string;
}

interface ResourceDef {
  kind: 'resource';
  name: string;
  size: number;
  amount: number;
}

/** One level of a Forge upgrade line, researched in the building's queue. */
export interface UpgradeDef {
  kind: 'upgrade';
  name: string;
  line: UpgradeLine;
  level: number;
  cost: Cost;
  buildTime: number;
  /** Finished buildings needed first, by type and count (SC-like tech tree; the mod has none). */
  requires?: Record<string, number>;
  /** What it does, for the tooltip (one-off research). */
  effect?: string;
  faction: Faction;
  hotkey: string;
  /**
   * Isdaris extension (notice): the major building type it is built onto. It belongs to that one building (Entity.exts),
   * lost with it; what it unlocks there (units, research, a power) is that building's only.
   */
  host?: string;
  /** Its module: the building it raises beside its host, at so many tiles from the host's first tile (MODULES). */
  module?: { type: string; at: [number, number] };
}

/**
 * melee and ranged: +10 % of the blow's value against the target's class per level (at least +1); armor: +1 per level for foot
 * soldiers, vehicles: for machines, skin: for saurians. Any other line is a one-off research named like its line.
 */
export type UpgradeLine = string;

export type Def = UnitDef | BuildingDef | ResourceDef | UpgradeDef;

/** Active abilities: one per Human soldier. Times in "Normal" seconds. */
export interface AbilityDef {
  name: string;
  /** What it does, in a sentence, for its button's tooltip. */
  effect?: string;
  hotkey: string;
  cooldown: number;
  duration: number;
  /** Energy taken from the player's stock (building abilities). */
  energy?: number;
  /** Taken from the caster's own energy (fiches 2010), for a unit that has some; `cooldown` is then the spell's own. */
  mana?: number;
  /** Minerals taken too (Z Centre K kits). */
  minerals?: number;
  /** Research needed before it can be used. */
  research?: string;
  /** Aimed at a point of the map, within `range` tiles of the caster (the others are used on the spot). */
  target?: 'point' | 'self';
  range?: number;
  /** Area radius (tiles), damage, and the like, depending on the ability. */
  radius?: number;
  damage?: number;
  /** Damage by target class (CLASSES order), when it differs (Mine alchimique, équilibreur 23/11). */
  vs?: number[];
  /** Gaz euphorisant: percent of their full health the allies give for it (équilibreur 23/11). */
  drain?: number;
  /** Seconds between two doses of a power that goes on by itself (the Réservoir's Acide: Adrien, mail of 29/12). */
  repeat?: number;
  /** Couloir temporel: the supply that may cross before it closes. */
  supply?: number;
  /** Most units it moves at once. */
  max?: number;
  /** Seconds between the cast, which shows where it will fall, and its effect (Flamboiement d'Amon-Râ: Adrien, mail of 29/12). */
  warn?: number;
  /** Tir d'obus (Adrien 20/12): the nearest point it may aim at (tiles), the second wave's delay (s), the shell's speed (tiles/s). */
  min?: number;
  delay?: number;
  speed?: number;
  /** Percent of its damage it does to buildings (Pluie de feu: balance designer 2026-11-22). */
  building?: number;
  /** Dieux: an ultimate spell, cast free once the Temple primordial has charged it for this mythology. */
  ultimate?: Mythology;
  /** Dieux: values at the caster god's levels 1 to 3, in place of the plain ones (the spells grow with the god). */
  levels?: Partial<Record<'damage' | 'radius' | 'duration' | 'cooldown' | 'max' | 'mana' | 'range' | 'building', number[]>>;
}

/** Dieux: the three mythologies, each three gods (notice 1.2-1); all three standing charge its ultimate spell. */
/** The Artefacterie's improvements, given from it to a god anywhere (2 at most per god, never the same twice: équilibreur 05/12). */
export const ARTEFACTS = ['artforce', 'artresistance', 'artagilite', 'artvitesse', 'artintelligence', 'artendurance', 'artperception', 'artpuissance'];

export type Mythology = 'scandinave' | 'grec' | 'egyptien';
export const MYTHS: Record<Mythology, { gods: string[]; spell: string; name: string }> = {
  scandinave: { gods: ['thor', 'odin', 'frigg'], spell: 'jormungand', name: 'scandinave' },
  grec: { gods: ['apollon', 'athena', 'hades'], spell: 'tempetezeus', name: 'grec' },
  egyptien: { gods: ['seth', 'isis', 'osiris'], spell: 'amonra', name: 'égyptien' },
};

/**
 * The culture of each Dieux unit and building, the one source for what follows it (its selection ring's glyphs:
 * runes, Greek letters, hieroglyphs, the user's wish of 06/12). Only those clearly Greek or Egyptian are listed; the
 * rest, and every other side's, keep the runes, the default whenever in doubt (the user, 06/12). Left to the runes for
 * the user to review: Gaïa, Esprit, Élémentaires, Golem, Titan, Fantôme, Immortel, Prêtresse, Fontaine du Nil, and the
 * shared buildings (Antre, Puits, Temple de vénération, Temple primordial, Artefacterie).
 */
export const CULTURE: Partial<Record<string, Mythology>> = {
  apollon: 'grec', athena: 'grec', hades: 'grec', minotaure: 'grec',
  seth: 'egyptien', isis: 'egyptien', osiris: 'egyptien', sphinx: 'egyptien',
};
/** A Dieux type's culture (Scandinavian, the runes, unless listed in CULTURE). */
export const cultureOf = (type: string): Mythology => CULTURE[type] ?? 'scandinave';

/** An ability as cast by a caster of that level (a god's spells grow with it); the same object for the same level. */
const SPELLS = new Map<string, AbilityDef>();
export function spell(name: string, lvl: number): AbilityDef {
  const ab = ABILITIES[name];
  if (!ab?.levels || lvl <= 1) return ab;
  const key = `${name}:${lvl}`;
  let out = SPELLS.get(key);
  if (!out) {
    out = { ...ab };
    for (const [k, v] of Object.entries(ab.levels)) out[k as 'damage'] = v[lvl - 1];
    SPELLS.set(key, out);
  }
  return out;
}

/** Every active ability of a unit or building def. */
/** Can a unit (or an Obélisque) of this kind raise this building: its own list, else a builder or a worker raises any. */
export function raises(def: { builds?: string[]; builder?: boolean; worker?: boolean }, type: string): boolean {
  return def.builds ? def.builds.includes(type) : !!(def.builder ?? def.worker);
}

export function abilitiesOf(def: { ability?: string; abilities?: string[] }): string[] {
  return [...(def.ability ? [def.ability] : []), ...(def.abilities ?? [])];
}

export const LASER_SWEEP_DEGREES = 35;
export const ABILITIES: Record<string, AbilityDef> = {
  /** Auxiliaire: costs 10 hp, attacks and moves 50 % faster. */
  stimulant: { name: 'Stimulant', effect: 'Coûte un peu de vie : l\'unité attaque et se déplace bien plus vite un moment.', hotkey: 'T', ...BALANCE.abilities.stimulant },
  /** Légionnaire: runs twice as fast to close in. */
  charge: { name: 'Charge', effect: 'Court deux fois plus vite pour fondre sur l\'ennemi.', hotkey: 'C', ...BALANCE.abilities.charge },
  // The balancer (2026-11-22): the Alchimiste's Réanimation goes on its own or not, switched from this button; off at
  // first, as it was cast by hand.
  autoreanimation: { name: 'Réanimation automatique', effect: 'Active ou coupe la réanimation automatique des corps tombés à portée.', hotkey: 'W', target: 'self', cooldown: 0, duration: 0 } as AbilityDef,
  // The balancer (2026-11-22): on the ally aimed at, +5 armour, shown.
  peauderoc: { name: 'Peau de roc', effect: "L'allié visé gagne +5 d'armure un moment. Clic droit ou Alt + touche : automatique, sur les alliés attaqués à sa portée.", hotkey: 'O', target: 'point', ...BALANCE.abilities.peauderoc },
  /** Forge (notice): its telescope reveals a zone and detects invisible units there, for 50 energy. */
  /** Z Espion (Z.doc): a beacon that gives sight of a zone for 50 s; units of a small zone held 5 s; invisible 20 s. */
  balisez: { name: 'Balise de révélation', effect: 'Pose une balise qui révèle une zone de la carte pendant un long moment.', hotkey: 'B', ...(BALANCE.abilities.balisez as object) } as AbilityDef,
  /** Adrien 22/12, backlog 514: no research; set down within 3 tiles of the Espion (23/12). */
  generebalise: { name: 'Générer une balise', effect: `Pose à ${BALANCE.abilities.generebalise.range} cases au plus une Balise (${BALANCE.units.balisecreep.hp} PV, immobile) qui étend le creep sur ${BALANCE.units.balisecreep.power} cases autour d'elle.`, hotkey: 'G', ...(BALANCE.abilities.generebalise as object) } as AbilityDef,
  impulsion: { name: 'Impulsion magnétique', effect: 'Les unités d\'une petite zone sont immobilisées quelques secondes.', hotkey: 'I', research: 'megaespion', ...(BALANCE.abilities.impulsion as object) } as AbilityDef,
  /** Z Accumulateur (Adrien 27/12; its name provisional): its attack (balance weapons.decharge), aimed once or on its
   * own; `damage` is what each one adds to every other blow its target takes, for `duration`. */
  decharge: { name: 'Décharge', effect: `Frappe une unité ou un bâtiment ennemi, au sol ou en vol, à ${BALANCE.weapons.decharge.range} cases ou plus selon le niveau du socle ; pendant ${BALANCE.abilities.decharge.duration} s, la cible subit +${BALANCE.abilities.decharge.damage} dégât de toutes les autres attaques, cumulable. Clic droit ou Alt + touche : automatique, jusqu'à épuisement de l'énergie.`, hotkey: 'C', ...(BALANCE.abilities.decharge as object) } as AbilityDef,
  /** Z Accumulateur (Z.doc): an enemy building frozen 20 s (no attack, no production, unhurt); a beacon that deafens
   * living units; allies round the caster unhurt. Energy costs (55, 130, 170) become cooldowns. */
  gel: { name: 'Gel électronique', effect: 'Gèle un bâtiment ennemi : il ne tire plus et ne produit plus pendant un moment.', hotkey: 'G', ...(BALANCE.abilities.gel as object) } as AbilityDef,
  vacarme: { name: 'Balise de vacarme', effect: 'Une balise assourdissante : les unités vivantes autour perdent de la vie et ne peuvent plus attaquer.', hotkey: 'V', ...(BALANCE.abilities.vacarme as object) } as AbilityDef,
  /** Z.doc and the notice: for a while, enemy units within 18 tiles of the caster walk half as fast and strike 25 % slower,
   * as long as they stay in it. 205 energy becomes a cooldown, like the others (energy / 2); the duration is provisional. */
  gravite: { name: 'Gravité alourdie', effect: 'Un long moment, les ennemis d\'une très vaste zone autour du socle se déplacent et attaquent bien plus lentement.', hotkey: 'R', ...(BALANCE.abilities.gravite as object) } as AbilityDef,
  // Équilibreur 22/11: the Cône de protection becomes the Nuage de nanites (half damage, machines only, radius 6).
  cone: { name: 'Nuage de nanites', effect: 'Les machines alliées autour de l\'Accumulateur ne subissent que la moitié des dégâts un moment.', hotkey: 'O', ...(BALANCE.abilities.cone as object) } as AbilityDef,
  /** Z Centre K (Z.doc): support kits fitted on an own socle anywhere on the map, on top of its weapon. */
  kitdetection: { name: 'Détection', effect: 'Équipe un de vos socles, où qu\'il soit, d\'un kit qui détecte les unités invisibles.', hotkey: 'D', ...(BALANCE.abilities.kitdetection as object) } as AbilityDef,
  kitinvisibilite: { name: 'Invisibilité', effect: 'Équipe un de vos socles, où qu\'il soit, d\'un kit qui le rend invisible.', hotkey: 'I', ...(BALANCE.abilities.kitinvisibilite as object) } as AbilityDef,
  kitreparateur: { name: 'Auto-réparateur', effect: 'Équipe un de vos socles, où qu\'il soit, d\'un kit qui le répare peu à peu.', hotkey: 'A', ...(BALANCE.abilities.kitreparateur as object) } as AbilityDef,
  // Équilibreur 22/11: in place of the Balise offensive, its socle climbs cliffs up or down, like a Colossus. Its price
  // (balance kitpatte), the Balise's: proposition 5, provisional.
  kitpatte: { name: 'Patte ultramécanique', effect: 'Équipe un de vos socles terrestres, où qu\'il soit, de pattes qui escaladent les falaises, vers le haut comme vers le bas.', hotkey: 'P', ...(BALANCE.abilities.kitpatte as object) } as AbilityDef,
  // Balance designer 2026-11-22: the Artefacterie works like the Z Centre K, an improvement picked there and given to a
  // god clicked on, wherever it stands (no longer bought at the god); its price that of the improvement.
  // Passive effects, shown as an icon on the card (balance designer 2026-11-22); UnitDef.passives, BuildingDef.passives.
  // The Humains' three (the balancer, 2026-11-22), on the building each comes from.
  presenceechevins: { name: 'Présence des Échevins', effect: `Effet permanent : vos troupes à ${BALANCE.rules.upgrades.conseilAura.radius} cases du Conseil gagnent +${BALANCE.rules.upgrades.conseilAura.damage} d'attaque.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  planificationindustrielle: { name: 'Planification industrielle', effect: `Effet permanent : chaque Grand Conseil debout fait produire toutes vos unités sauf les serfs ${BALANCE.rules.upgrades.grandConseilSpeedup} % plus vite, jusqu'à ${BALANCE.rules.upgrades.grandConseilMax} % en tout.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  attaqueenfaisceau: { name: 'Attaque en faisceau', effect: `La cible reçoit 100 % des dégâts du tir. Deux faisceaux balaient ensuite chacun ${LASER_SWEEP_DEGREES}° de part et d’autre de la cible, à sa distance du tireur, dans la limite de la portée de l’arme. Chaque autre unité et chaque autre bâtiment traversés reçoivent 50 % des dégâts une seule fois ; les unités et les bâtiments alliés sont épargnés. Sur un socle volant, l’arme touche le sol et l’air ; ailleurs, le sol seulement.`, hotkey: '', cooldown: 0, duration: 0 },
  detecteurtour: { name: 'Détecteur', effect: `Effet permanent : révèle les unités invisibles à ${BALANCE.units.tour.detector} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  auraprotection: { name: 'Aura défensive', effect: 'Effet permanent : les troupes autour d\'Athéna gagnent de l\'armure, +1 / +2 / +3 à 4 / 8 / 16 cases selon son niveau.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  // Balance designer 2026-11-22: the Soin heals by itself, switched off and on again from this button.
  // Équilibreur 05/12: the Corbeau's detection shown, as the Tour's; the Walkyrie's two passives.
  detecteurconseil: { name: 'Détecteur', effect: `Effet permanent : révèle les unités invisibles à ${BALANCE.units.conseilitinerant.detector} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  presencegalvanisante: { name: 'Présence galvanisante', effect: `Effet permanent : votre infanterie et vos machines (I, IL, M, MM) à ${BALANCE.rules.upgrades.galvanisante.radius} cases du Conseil Itinérant infligent ${BALANCE.rules.upgrades.galvanisante.damage} % de dégâts en plus.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  // Adrien 30/12: the Espion's detection shown, as the Corbeau's.
  detecteurespion: { name: 'Détecteur', effect: `Effet permanent : révèle les unités invisibles à ${BALANCE.units.zespion.detector} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  // Adrien 30/12: the Centre O's and the Centre K's.
  optimisationp: { name: 'Optimisation perfectionnée', effect: `Effet permanent : vos socles évoluent ${BALANCE.rules.z.optimisationSpeedup} % plus vite, tant qu'un Centre O ou un Centre K est sur le creep.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  detecteurcorbeau: { name: 'Détecteur', effect: `Effet permanent : révèle les unités invisibles à ${BALANCE.units.corbeau.detector} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  mortauxfaibles: { name: 'Mort aux faibles', effect: 'Effet permanent : frappe les récolteurs de tous les camps comme de l\'infanterie légère.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  chasseuse: { name: 'Chasseuse', effect: 'Effet permanent : frappe les récolteurs de tous les camps comme de l\'infanterie légère.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  pourfendeuse: { name: 'Pourfendeuse', effect: 'Effet permanent : ignore l\'armure de l\'unité frappée, dieux compris (pas celle des bâtiments).', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  autosoin: { name: 'Soin automatique', effect: 'Active ou coupe le soin automatique des alliés blessés (pas des machines).', hotkey: 'W', target: 'self', cooldown: 0, duration: 0 } as AbilityDef,
  artforce: { name: 'Force', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : il frappe ${BALANCE.rules.upgrades.artefacts.force} % plus fort. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'G', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artforce.cost } as AbilityDef,
  artresistance: { name: 'Résistance', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : +${BALANCE.rules.upgrades.artefacts.resistance} d'armure. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'J', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artresistance.cost } as AbilityDef,
  artagilite: { name: 'Agilité', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : ${BALANCE.rules.upgrades.artefacts.agilite} % de temps en moins entre deux coups. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'K', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artagilite.cost } as AbilityDef,
  artvitesse: { name: 'Vitesse', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : il se déplace ${BALANCE.rules.upgrades.artefacts.vitesse} % plus vite. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'Q', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artvitesse.cost } as AbilityDef,
  // Adrien 20/12: four more, as dear.
  artintelligence: { name: 'Intelligence', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : +${BALANCE.rules.upgrades.artefacts.intelligence} d'énergie par seconde. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'I', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artintelligence.cost } as AbilityDef,
  artendurance: { name: 'Endurance', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : +${BALANCE.rules.upgrades.artefacts.endurance} % de points de vie. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'E', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artendurance.cost } as AbilityDef,
  artperception: { name: 'Perception', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : +${BALANCE.rules.upgrades.artefacts.perception} de vision, et il détecte. Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'P', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artperception.cost } as AbilityDef,
  artpuissance: { name: 'Puissance', effect: `Sur un dieu à ${BALANCE.rules.upgrades.artefacts.range} cases au plus de l'Artefacterie : ses coups frappent en zone, de rayon ${BALANCE.rules.upgrades.artefacts.puissance} (ou +${BALANCE.rules.upgrades.artefacts.puissance} à sa zone). Deux améliorations par dieu, jamais la même deux fois.`, hotkey: 'U', target: 'point', cooldown: 10, duration: 0, radius: 2, ...BALANCE.units.artpuissance.cost } as AbilityDef,
  /** Z Centre K (Z.doc): takes control of an enemy machine for 50 s, until it dies or the Centre K falls. */
  // Équilibreur 05/12, Lunettes alchimistiques: the Dirigeable's detection (équilibreur 12/12), shown on their card.
  lunettes: { name: 'Lunettes alchimistiques', effect: `Effet permanent : révèle les unités invisibles (Dirigeable : ${BALANCE.rules.upgrades.lunettes} cases ; Alchimiste : ${BALANCE.rules.upgrades.lunettesAlchimiste}).`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  observation: { name: 'Observation céleste', effect: 'Le télescope révèle une zone et y détecte les unités invisibles.', hotkey: 'O', research: 'observation', ...BALANCE.abilities.observation },
  /**
   * Obélisque (mod « Rappel », a Prisme ability): after a 4 s channel, up to 8 army units within 5 tiles of
   * the target point appear around the Obélisque, then stay dazed 4 s. Équilibreur 01/12: free, 50 s of rest, any
   * Isdaris unit but the Robots moissonneurs and the Créatures. `duration` is the channel. Équilibreur 05/12: aimed at a
   * zone (its radius, for the cursor), 100 s of rest, 20 s less with the Cercle d'énergie.
   */
  rappel: { name: 'Rappel', effect: `Après une courte canalisation, ramène près de l'Obélisque les unités de la zone visée (ni Robots moissonneurs ni Créatures). Recharge réduite de ${BALANCE.rules.rappel.cercleCooldown} s par le Cercle d'énergie.`, hotkey: 'R', radius: BALANCE.rules.rappel.radius, research: 'orbecommandement', ...BALANCE.abilities.rappel }, // its Orbe de commandement first (Adrien 20/12)
  /** Portail (équilibreur 05/12): once per Portail, bound to another; the Isdaris units on the ground go through from one to the other (Adrien 22/12: no flyer). */
  lierportail: { name: 'Lier à un autre portail', effect: "Visez un autre de vos Portails : les unités isdaris au sol qui se rendent sur l'un passent aussitôt par l'autre, et prennent ce raccourci d'elles-mêmes (pas les unités volantes). Une seule fois par Portail.", hotkey: 'K', target: 'point', ...BALANCE.abilities.lierportail } as AbilityDef,
  /** Belluaire (notice): a sweeping blow that hits every enemy on the ground around it. */
  coupcirculaire: { name: 'Coup circulaire', effect: 'Un coup tournoyant qui frappe tous les ennemis au sol autour.', hotkey: 'C', ...BALANCE.abilities.coupcirculaire },
  /** Belluaire (notice): blends into the surroundings, unseen by enemies without detection, for a while. */
  // Équilibreur 05/12: the Belluaire's net, on an enemy light infantryman or machine of 1 supply; on its own or by hand.
  filet: { name: 'Attraper une proie', effect: "Lance un filet sur l'ennemi visé, infanterie légère ou machine de 1 de ravitaillement : immobilisé 5 s. Clic droit ou Alt + touche : automatique, sur l'ennemi à sa portée.", hotkey: 'R', target: 'point', ...BALANCE.abilities.filet },
  camouflage: { name: 'Camouflage', effect: 'Se fond dans le décor : invisible pour l\'ennemi sans détection, un moment.', hotkey: 'F', ...BALANCE.abilities.camouflage },
  /** Walkyrie (notice: « un court instant »): the Belluaire's power, with its own time. */
  camouflagewalkyrie: { name: 'Camouflage', effect: 'Se fond dans le décor : invisible pour l\'ennemi sans détection, un court instant.', hotkey: 'F', ...BALANCE.abilities.camouflagewalkyrie },
  /** Alchimiste (notice): a toxin bomb, poisoning every enemy in a wide zone. */
  explosiftoxique: { name: 'Explosif toxique', effect: 'Un nuage toxique : 37 dégâts par seconde pendant 4 s aux ennemis qui s\'y trouvent ; plusieurs nuages s\'additionnent.', hotkey: 'E', target: 'point', research: 'cocktail', ...BALANCE.abilities.explosiftoxique },
  /** Alchimiste (notice): the ally nearest the point cannot be hurt for a while, then the toxins nearly kill it (1 hp). */
  /** Char Pégase (notice, 2010 sheet, mod): invisible chemical mines, 5 in stock, one more every 12 s, 160 damage. */
  // The balancer (2026-11-22): the Bourdon drops a mine, in sight, that goes off 3 s later on its own.
  minealchimique: { name: 'Larguer une mine alchimique', effect: 'Largue au sol une mine visible qui explose 3 s plus tard dans un rayon de 1,75 : 80 dégâts aux unités, 160 aux mécaniques massifs et aux bâtiments, alliés compris. Coûte 50 minerais et 15 énergie.', hotkey: 'M', ...BALANCE.abilities.minealchimique },
  posermine: { name: 'Mine chimique', effect: 'Pose sous le char une mine invisible qui explose au passage des troupes ennemies (5 en réserve ; le char en refait une toutes les 12 s, pour 35 minerais et 20 énergie prélevés d\'office).', hotkey: 'M', ...(BALANCE.abilities.posermine as object) } as AbilityDef,
  /** Isdaris major buildings (notice: Obélisque, Portail, Psycho-assembleur, Orbe de commandement, Trône): a plasma shield
   * that makes it unhurt for a while, unable to shoot or produce (sheet and mod « Déphasage »; the mod's 10 s, cooldown 90). */
  // Équilibreur 24/11: the Obélisque's only, on one Isdaris building of the construction zone, itself too.
  bouclierplasma: { name: 'Bouclier de plasma', effect: 'L\'Obélisque rend invulnérable un bâtiment isdaris de la zone de construction (lui-même compris), qui ne tire et ne produit plus un moment ; les ennemis changent de cible.', hotkey: 'J', target: 'point', ...(BALANCE.abilities.bouclierplasma as object) } as AbilityDef,
  /** Allosaure (notice): feasts on a corpse nearby to heal; the mod's 50 % and 60 s. */
  // The balancer (2026-11-22): aimed at where a living unit (ally or enemy) has just died; +75 HP, then 1.5 s still.
  festin: { name: 'Festin', effect: 'Dévore l\'unité visée, alliée ou ennemie, si c\'est une infanterie légère de 1 de ravitaillement : elle meurt, l\'Allosaure gagne le tiers de ses PV restants, puis reste immobile 1,5 s ; recharge : la moitié de ces PV, en secondes.', hotkey: 'I', target: 'point', research: 'festin', ...(BALANCE.abilities.festin as object) } as AbilityDef,
  /** Réservoir de substances (notice; mod and 2010 sheet for the numbers): its three abilities. */
  gazeuphorisants: { name: 'Gaz euphorisants', effect: 'L\'infanterie de la zone, alliée comme ennemie, attaque et se déplace plus vite un moment, au prix d\'un cinquième de sa vie (sans tuer).', hotkey: 'Z', target: 'point', ...(BALANCE.abilities.gazeuphorisants as object) } as AbilityDef,
  acidedissolvant: { name: 'Acide dissolvant', effect: `Un torrent d'acide sur un bâtiment ennemi : ${BALANCE.abilities.acidedissolvant.damage} dégâts, armure ignorée, puis autant toutes les ${BALANCE.abilities.acidedissolvant.repeat} s pour ${BALANCE.abilities.acidedissolvant.mana} d'énergie de plus, jusqu'à un nouvel ordre ou faute d'énergie. Pendant ce temps, le Réservoir reste sur place et n'attaque pas.`, hotkey: 'Q', target: 'point', research: 'acide', ...(BALANCE.abilities.acidedissolvant as object) } as AbilityDef,
  explosioncuve: { name: 'Explosion suicidaire', effect: 'La cuve explose : toutes les unités au sol et tous les bâtiments autour, alliés ou ennemis, sont gravement touchés.', hotkey: 'X', ...(BALANCE.abilities.explosioncuve as object) } as AbilityDef,
  // Équilibreur 01/12: one ally, not a zone, and no research any more.
  regenerant: { name: 'Régénérant', effect: "L'allié visé ne peut plus être blessé un moment, puis les toxines le laissent à 1 PV.", hotkey: 'G', target: 'point', ...BALANCE.abilities.regenerant },
  /** Alchimiste (notice): a living unit fallen near the point rises and fights for a while as a Cadavre réanimé. */
  reanimation: { name: 'Réanimation', effect: 'Une unité vivante tombée près du point se relève et combat un moment pour vous. Clic droit ou Alt + touche : automatique, sur les corps tombés à portée.', hotkey: 'R', target: 'point', ...BALANCE.abilities.reanimation },
  /** Phalangiste (notice): a napalm charge on a vehicle near the point: an enemy one is burnt and stopped, an ally one repaired. */
  napalm: { name: 'Charge de napalm', effect: 'Sur une machine (M ou MM) : un ennemi perd 75 PV et s\'arrête, un allié en regagne 75.', hotkey: 'N', target: 'point', research: 'chargenapalm', ...BALANCE.abilities.napalm },
  /** Créature (notice): burrows, unseen, and bursts out when an enemy comes near; again to come out. */
  enfouissement: { name: 'Enfouissement', effect: 'S\'enterre, invisible, et surgit quand un ennemi approche ; encore pour ressortir.', hotkey: 'F', research: 'enfouissement', ...BALANCE.abilities.enfouissement },
  /** Assassin (notice): overwhelms the mind of the enemy nearest the point, which cannot move nor fight for a while. */
  chocmental: { name: 'Choc mental', effect: 'L\'ennemi visé ne peut plus bouger ni combattre un moment.', hotkey: 'M', target: 'point', research: 'chocmental', ...BALANCE.abilities.chocmental },
  /** Druide (notice): a perfect energy double of the ally nearest the point, for a while. */
  /** Druide (équilibreur 24/11, in place of the Déflagration): a block of energy no one walks through, for a while. */
  concentration: { name: 'Concentration énergétique', effect: `Crée au sol un bloc d'énergie infranchissable de rayon ${BALANCE.abilities.concentration.radius}, un moment.`, hotkey: 'G', target: 'point', ...BALANCE.abilities.concentration },
  /** Espion (équilibreur 24/11): the enemies of a zone take 10 % more damage for 30 s, wherever they go. */
  ciblage: { name: 'Ciblage', effect: 'Les unités et bâtiments ennemis de la zone encaissent 10 % de dégâts en plus pendant 30 s, même s\'ils en sortent.', hotkey: 'B', target: 'point', ...BALANCE.abilities.ciblage },
  /** Réserve psy, Voyageur (équilibreur 24/11): their Recharge de bouclier, on by default. */
  autorecharge: { name: 'Recharge de bouclier automatique', effect: `Active ou coupe la recharge automatique des boucliers alliés proches. Réserve psy : ${BALANCE.abilities.rechargebouclier.damage} points par seconde pour ${BALANCE.abilities.rechargebouclier.mana} d'énergie ; Voyageur : ${BALANCE.abilities.rechargebouclier.voyageur.damage} points par seconde pour ${BALANCE.abilities.rechargebouclier.voyageur.mana} d'énergie, sur les unités seulement.`, hotkey: 'W', target: 'self', cooldown: 0, duration: 0 } as AbilityDef,
  // Passives shown as an icon (équilibreur 24/11).
  singularite: { name: 'Attaque de singularité', effect: 'Effet permanent : chaque attaque du Druide retire autant d\'énergie que de points de vie à sa cible.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  disquetournoyant: { name: 'Disque tournoyant', effect: `Effet permanent : chaque attaque inflige ${BALANCE.abilities.disquetournoyant.damage} % de ses dégâts à tout ce qui se trouve à ${BALANCE.abilities.disquetournoyant.radius} cases autour de la cible, unités et bâtiments, alliés compris.`, hotkey: '', ...BALANCE.abilities.disquetournoyant } as AbilityDef,
  // The Transporteur's (Adrien 20/12).
  boosttransport: { name: 'Boost', effect: `Vitesse ${BALANCE.abilities.boosttransport.speed} pendant ${BALANCE.abilities.boosttransport.duration} s ; il passe par-dessus les unités, alliées ou ennemies, mais ni les bâtiments, ni les divinités, ni le relief.`, hotkey: 'B', ...BALANCE.abilities.boosttransport },
  zoneprotection: { name: 'Zone de protection', effect: `Pendant ${BALANCE.abilities.zoneprotection.duration} s, un dôme de ${BALANCE.abilities.zoneprotection.radius} cases autour du Transporteur : lui et les unités et bâtiments alliés dedans subissent ${BALANCE.abilities.zoneprotection.damage} dégâts de moins par coup.`, hotkey: 'Z', ...BALANCE.abilities.zoneprotection },
  posedrone: { name: 'Drone de protection', effect: `Pose au point visé un Drone de protection immobile, qui disparaît après ${BALANCE.abilities.posedrone.duration} s.`, hotkey: 'O', target: 'point', ...BALANCE.abilities.posedrone },
  dansesoldat: { name: 'Danse du soldat', effect: `Effet permanent : l'Assassin ne subit que ${BALANCE.rules.upgrades.danseDuSoldat} % des dégâts.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  voiledeflecteur: { name: 'Voile', effect: `Effet permanent : rend invisibles les unités alliées, au sol comme en vol, à ${BALANCE.units.deflecteur.cloakAura} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  detecteurorbe: { name: 'Détecteur', effect: `Effet permanent : révèle les unités invisibles à ${BALANCE.units.orbe.detector} cases.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  double: { name: 'Double énergétique', effect: 'Crée un leurre de l\'allié visé : mêmes points de vie, il fait semblant d\'attaquer mais n\'inflige aucun dégât et n\'a aucun de ses effets passifs (aura, détection, camouflage, régénération…).', hotkey: 'O', target: 'point', ...BALANCE.abilities.double },
  /** Druide (notice): a bolt of plasma on the enemy nearest the point. */
  deflagration: { name: 'Déflagration', effect: 'Un trait de plasma sur l\'ennemi visé.', hotkey: 'G', target: 'point', research: 'deflagration', ...BALANCE.abilities.deflagration },
  /** Druide (notice): no ability can be used inside the zone for a while. */
  silence: { name: 'Silence des ions', effect: "Bloque les capacités payées par l’énergie du lanceur, depuis ou vers la zone, pour les alliés comme les ennemis.", hotkey: 'I', target: 'point', research: 'silence', ...BALANCE.abilities.silence },
  /** Porte-disques, Chimère, Dragon (notice): a short-range teleport. */
  teleport: { name: 'Téléportation', effect: 'Une courte téléportation au point visé.', hotkey: 'T', target: 'point', ...BALANCE.abilities.teleport },
  /** Baliste plasma and Chasseur Discobole (équilibreur 01/12): once researched, a lasting zone round them, seen by all. */
  tirobus: { name: 'Tir d\u2019obus énergétique', effect: `La Baliste s'immobilise ${BALANCE.abilities.tirobus.duration} s puis tire un obus : deux vagues de ${BALANCE.abilities.tirobus.damage} dégâts à ${BALANCE.abilities.tirobus.delay} s d'écart, réduits par l'armure, sur tout ce qui est dans la zone, alliés compris ; les machines (M, MM) survivantes sont immobilisées ${BALANCE.abilities.tirobus.duration} s. Portée ${BALANCE.abilities.tirobus.range}, au moins ${BALANCE.abilities.tirobus.min}.`, hotkey: 'O', target: 'point', research: 'obusenergetique', ...BALANCE.abilities.tirobus },
  feucirculaire: { name: 'Feu circulaire', effect: `Effet permanent : les unités ennemies à ${BALANCE.abilities.feucirculaire.radius} cases subissent ${BALANCE.abilities.feucirculaire.damage} dégâts par seconde.`, hotkey: '', research: 'feucirculaire', ...BALANCE.abilities.feucirculaire },
  /** Observateur (Adrien 20/12): a Porte temporelle where it aims; the gates of a side share one hold. */
  couloir: { name: 'Porte temporelle', effect: `Ouvre une Porte temporelle au point visé, sur un terrain praticable (${BALANCE.units.portetemporelle.cost.minerals} minerais et ${BALANCE.units.portetemporelle.cost.energy} gaz de plus) : l'Observateur ne bouge plus tant qu'elle tient. Toutes vos Portes partagent une soute de ${BALANCE.abilities.couloir.supply} de ravitaillement : une unité entrée par l'une est en garnison dans toutes et sort par n'importe laquelle. Si toutes tombent, les unités dedans sont perdues.`, hotkey: 'C', target: 'point', ...BALANCE.abilities.couloir },
  /** Voyageur (notice): a cloak of negative energy over itself and the allies round it. */
  manteau: { name: 'Manteau', effect: 'Un manteau d\'énergie négative sur le Voyageur et les alliés autour.', hotkey: 'M', research: 'manteau', ...BALANCE.abilities.manteau },
  /** Voyageur (notice): itself and the allies round it appear by the friendly building nearest the point. */
  teleportgroupe: { name: 'Téléportation de groupe', effect: 'Le Voyageur et les alliés autour apparaissent près de votre bâtiment le plus proche du point.', hotkey: 'T', target: 'point', ...BALANCE.abilities.teleportgroupe },
  /** Voyageur (notice): the ally nearest the point sends back part of the damage it takes. */
  /** Voyageur, Réserve psy (fiche 2010, mod): cast on their own, on an ally nearby whose shield is down. */
  rechargebouclier: { name: 'Recharge des boucliers', effect: 'Rend du bouclier à une unité alliée proche, automatiquement.', hotkey: '', ...BALANCE.abilities.rechargebouclier },
  renvoi: { name: 'Sphère de renvoi', effect: 'L\'allié visé renvoie une partie des dégâts qu\'il reçoit.', hotkey: 'R', target: 'point', research: 'renvoi', ...BALANCE.abilities.renvoi },
  /** Béhémoth (notice): phases out, unhurt and unable to fight, for a while. */
  dephasage: { name: 'Déphasage', effect: 'Se déphase : ne peut plus être blessé ni combattre, un moment.', hotkey: 'D', research: 'dephasage', ...BALANCE.abilities.dephasage },
  /** Orbe de commandement (notice, Observatoire): reveals a very wide zone. */
  observatoire: { name: 'Observatoire', effect: 'Révèle une très large zone de la carte.', hotkey: 'V', research: 'observatoire', ...BALANCE.abilities.observatoire },
  /** Trône (notice, Relais de canon orbital): a plasma beam from orbit on a point an Espion watches. */
  canonorbital: { name: 'Canon orbital', effect: `Un rayon de plasma depuis l'orbite, sur un point qu'un Observateur surveille : ${BALANCE.abilities.canonorbital.damage} dégâts à tout ce qui s'y trouve, armure ignorée.`, hotkey: 'C', research: 'relais', ...BALANCE.abilities.canonorbital },
  /** Trône (notice, Porte de déphasage): the Isdaris units round the point phase out for a while. */
  portedephasage: { name: 'Porte de déphasage', effect: `Les unités Isdaris autour du point se déphasent un moment, jusqu'à ${BALANCE.abilities.portedephasage.supply} de ravitaillement.`, hotkey: 'P', research: 'porte', ...BALANCE.abilities.portedephasage },
  /** Notice: the second, optional step of the Porte de déphasage: the group still phased is sent anywhere, out of phase. */
  transfertgroupe: { name: 'Transfert du groupe', effect: 'Téléporte où l\'on veut le groupe encore déphasé par la Porte ; il y arrive hors de sa forme déphasée.', hotkey: 'G', research: 'porte', target: 'point', cooldown: 0, duration: 0 },
  /** Char Pégase (notice): takes off (shooting only at flyers) or lands. */
  decollage: { name: 'Décollage / atterrissage', effect: 'Décolle (ne tire alors que sur les volants) ou atterrit.', hotkey: 'D', research: 'decollage', ...BALANCE.abilities.decollage },
  /** Caserne volante: lifts off, a slow flyer that trains nothing until it lands. */
  envol: { name: 'Décoller', effect: 'Décolle : vole lentement et ne produit plus rien tant qu\'elle n\'a pas atterri.', hotkey: 'D', target: 'self', ...BALANCE.abilities.envol },
  atterrissage: { name: 'Atterrir', effect: 'Atterrit au point visé et reprend la production.', hotkey: 'D', target: 'point', ...BALANCE.abilities.atterrissage },
  /** Trône (Concentrateur): a wall of energy across the map point, no unit nor shot goes through it. */
  murenergie: { name: "Mur d'énergie", effect: 'Un mur d\'énergie à travers le point : ni unité ni tir ne le traverse.', hotkey: 'M', research: 'concentrateur', ...BALANCE.abilities.murenergie },
  /** Gaïa (notice): appears by the friendly building nearest the point. */
  /** Every god but Gaïa (équilibreur 05/12): held 2 s, then by the Porte d'Asgaard, its energy spent whatever it had. */
  transfusion: { name: 'Transfusion', effect: 'Gaïa verse toute son énergie à une autre divinité, qui reprend autant de PV.', hotkey: 'V', target: 'point', ...BALANCE.abilities.transfusion },
  communion: { name: 'Communion avec les Esprits', effect: 'Effet permanent : vos Esprits autour de Gaïa reprennent +0,5 / +1 / +1,5 PV/s à 8 / 10 / 12 cases selon son niveau.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  /** The Antre's (Adrien 26/12): Gaïa's next level cheaper and sooner (levelOffer); no figure told, as he asked (27/12). */
  bienfaitsexpansion: { name: 'Bienfaits de l\'expansion', effect: 'Chaque Antre diminue le coût de l\'amélioration de Gaïa.', hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  retourasgaard: { name: 'Retour à Asgaard', effect: 'Le dieu se fige 2 s, puis apparaît près de votre Porte d\'Asgaard, son énergie à 0.', hotkey: 'Z', target: 'self', ...BALANCE.abilities.retourasgaard },
  /** Jeune Drake (équilibreur 05/12): 40 s in a cocoon, then a Drake géant; paid from the side's stock. */
  mutationdrake: { name: 'Muter en Drake géant', effect: 'Le Jeune Drake s\'enferme dans un cocon 40 s et en ressort en Drake géant. Son ravitaillement passe de 2 à 3 dès le début.', hotkey: 'G', target: 'self', ...BALANCE.abilities.mutationdrake },
  teleportgaia: { name: 'Téléportation de Gaïa', effect: 'Gaïa apparaît près de votre bâtiment le plus proche du point.', hotkey: 'T', target: 'point', ...BALANCE.abilities.teleportgaia },
  /** Gaïa (notice): a magic arrow on the enemy nearest the point. */
  /** Thor (notice, « Courroux du marteau »): his next blow hits several times as hard. */
  courroux: { name: 'Courroux du marteau', effect: 'Son prochain coup frappe plusieurs fois plus fort.', hotkey: 'C', target: 'self', ...BALANCE.abilities.courroux },
  /** Odin (notice, « Foudre puissante »): a bolt on the enemy nearest the point, which it stuns. */
  foudre: { name: 'Foudre puissante', effect: 'Un éclair blesse l\'ennemi visé et immobilise tous les ennemis de la zone (I, IL, M et MM).', hotkey: 'F', target: 'point', ...BALANCE.abilities.foudre },
  /** Athéna (notice): she and the troops round her hit much harder for a while. */
  retourvie: { name: 'Retour à la vie', effect: `Effet permanent : tué, Osiris revient à la vie sur place ${BALANCE.rules.upgrades.retourvie.delay} s après sa mort, avec ${BALANCE.rules.upgrades.retourvie.hp.join(' / ')} PV, son énergie, son niveau et ses améliorations. Tant qu'il se relève, rien ne peut l'atteindre et il n'obéit pas encore. Il lui faut ensuite ${BALANCE.rules.upgrades.retourvie.cooldown.join(' / ')} s, selon son niveau, avant de pouvoir revenir encore.`, hotkey: '', cooldown: 0, duration: 0 } as AbilityDef,
  levee: { name: 'Levée de bouclier', effect: 'Athéna et les troupes autour gagnent de l\'armure un moment : +1 / +2 / +3 à 8 / 9 / 10 cases, 40 / 50 / 60 s, selon son niveau.', hotkey: 'C', target: 'self', ...BALANCE.abilities.levee },
  cridegueurre: { name: 'Cri de guerre', effect: 'Odin et les troupes autour frappent plus fort un moment : +10 / +20 / +30 % à 3 / 3,5 / 4 cases, 20 / 25 / 30 s, selon son niveau.', hotkey: 'G', target: 'self', ...BALANCE.abilities.cridegueurre },
  /** Isis (notice): raises allies fallen lately round her (`max` of them). */
  // Équilibreur 05/12: one fallen soldier (light or heavy infantry, never a god), by hand or on its own (right click).
  // Adrien 26/12: aimed at the one to raise, 2 s of rest; `range` is Isis's reach, `radius` how near the click its body
  // may lie (provisional, as Réanimation's). On its own, or asked without a point, the nearest to her.
  resurrection: { name: 'Résurrection', effect: `Relève le fantassin allié tombé depuis moins de ${BALANCE.abilities.resurrection.duration} s le plus près du point visé (infanterie légère ou lourde, jamais un dieu), à ${BALANCE.abilities.resurrection.levels.range.join(' / ')} cases selon le niveau d'Isis. Clic droit ou Alt + touche : automatique, sur le plus proche d'elle.`, hotkey: 'R', target: 'point', ...BALANCE.abilities.resurrection },
  /** Isis (Adrien 20/12, 22/12): `damage` hp back to one other god of the side (or an ally's), never on its own. */
  soinsdivins: { name: 'Soins divins', effect: 'Rend 150 / 175 / 200 PV à une autre divinité alliée, à 6 / 7 / 8 cases, selon le niveau d\'Isis.', hotkey: 'O', target: 'point', ...BALANCE.abilities.soinsdivins },
  /** Frigg (notice): takes control of the enemy nearest the point for a while. */
  soumission: { name: 'Soumission divine', effect: 'Prend le contrôle de l\'ennemi visé, un moment (ni un dieu, ni un récolteur).', hotkey: 'O', target: 'point', ...BALANCE.abilities.soumission },
  /** Frigg (notice): the troops round her vanish from sight, long; infantry alone, not her (Adrien 26/12). */
  voile: { name: 'Voile de nuage', effect: 'L\'infanterie légère et lourde autour de Frigg devient invisible un long moment, même en s\'éloignant d\'elle. Sans effet sur les dieux, Frigg comprise.', hotkey: 'V', target: 'self', ...BALANCE.abilities.voile },
  /** Hadès (notice): a ray that splits to strike every enemy unit he sees. */
  rayonmort: { name: 'Rayon de mort', effect: 'Un rayon lancé sur l’ennemi visé, qui rebondit ensuite d’ennemi en ennemi : 4, 6 ou 8 cibles selon le niveau de Hadès.', hotkey: 'R', target: 'point', ...BALANCE.abilities.rayonmort },
  /** Hadès (notice): travels under ground to the point. */
  voyage: { name: 'Voyage souterrain', effect: 'Hadès voyage sous terre jusqu\'au point visé.', hotkey: 'V', target: 'point', ...BALANCE.abilities.voyage },
  /** Hadès (notice): ghosts that cannot be hurt rise round him, for a while. */
  /** Osiris (notice): a swarm round him that hurts the enemies and gives him their life. */
  nuee: { name: 'Nuée nauséabonde', effect: 'Une nuée blesse les ennemis autour d\'Osiris et lui rend leur vie. Si virulente qu\'elle s\'attaque également aux unités mécaniques (I, IL, M et MM).', hotkey: 'N', target: 'self', ...BALANCE.abilities.nuee },
  /** Yggdrasill (notice, Déracinement): uproots to walk, and takes root again at the point. */
  deraciner: { name: 'Déraciner', effect: 'S\'arrache du sol pour marcher ; on le replante ensuite au point voulu.', hotkey: 'E', target: 'self', research: 'deracinement', ...BALANCE.abilities.deraciner },
  /** Isdaris Orbe plasma (notice: « capable de se déplacer lentement » ; fiche: Redéploiement, 50 minerals, every 35 s). */
  /** Intelligence centrale (notice): the drones nearby shelter inside. */
  refuge: { name: 'Refuge', effect: 'Les serfs proches s\'abritent dans le bâtiment, quatre au plus.', hotkey: 'R', target: 'self', ...BALANCE.abilities.refuge },
  redeploiement: { name: 'Redéploiement', effect: 'Vers un point de la zone de construction : l’Orbe reste immobile et ne tire plus 17 s, est téléportée, puis 17 s encore. Les minerais sont rendus si la place est occupée à l’arrivée, pas si la zone est perdue.', hotkey: 'R', target: 'point', ...BALANCE.abilities.redeploiement },
  ancrer: { name: 'Reposer', effect: 'Se repose au point visé, dans un champ d’énergie, et tire de nouveau peu après.', hotkey: 'R', target: 'point', ...BALANCE.abilities.ancrer },
  enraciner: { name: 'Enraciner', effect: 'Reprend racine au point visé.', hotkey: 'E', target: 'point', ...BALANCE.abilities.enraciner },
  /** Minotaure (notice): an enraged trance, its blows much harder for a while. */
  /** Sphinx (notice, Peau de roc): turned to stone, slower and slower to shoot, but heavily armoured, mending. */
  statue: { name: 'Forme de statue', effect: 'Se change en pierre 15 s : immobile, blindé (+4, mécanique lourde), se répare de 4 PV/s et tire à 1 case de plus, mais plus lentement. Seule sa tête tourne : il ne frappe que devant lui, dans un angle de 110° fixé au lancement. La recharge court une fois redevenu chair.', hotkey: 'R', target: 'self', research: 'peauroc', ...BALANCE.abilities.statue },
  /** Athéna (notice): her owl flies over a zone and shows it a while. */
  chouette: { name: 'Chouette', effect: 'La chouette d\'Athéna survole une zone, n\'importe où sur la carte, et la montre un moment.', hotkey: 'O', target: 'point', ...BALANCE.abilities.chouette },
  /** Prêtresse (notice): on an ally, ends what harms it; on an enemy, what helps it, and hurts summoned ones badly. */
  dissipation: { name: 'Dissipation', effect: 'Sur un allié, retire ce qui lui nuit ; sur un ennemi, ce qui l\'aide, et blesse durement les invocations.', hotkey: 'D', target: 'point', ...BALANCE.abilities.dissipation },
  /** Élémentaire (notice): Mutation to another form, and Fusion of two into a Golem. */
  formefeu: { name: 'Forme de feu', effect: 'Change de forme : feu. Pas depuis les airs au-dessus d’un terrain impraticable.', hotkey: 'J', target: 'self', ...BALANCE.abilities.mutation },
  formeeau: { name: 'Forme d’eau', effect: 'Change de forme : eau.', hotkey: 'Y', target: 'self', ...BALANCE.abilities.mutation },
  formeterre: { name: 'Forme de terre', effect: 'Change de forme : terre. Pas depuis les airs au-dessus d’un terrain impraticable.', hotkey: 'K', target: 'self', ...BALANCE.abilities.mutation },
  formeair: { name: 'Forme d’air', effect: 'Change de forme : air.', hotkey: 'Q', target: 'self', ...BALANCE.abilities.mutation },
  fusion: { name: 'Fusion en Golem', effect: 'Deux Élémentaires fusionnent en un Golem. Si l’un vole au-dessus d’un terrain impraticable, le Golem naît sur l’autre ; pas de fusion si les deux y sont.', hotkey: 'U', target: 'self', ...BALANCE.abilities.fusion },
  // Ultimate spells (notice): charged at the Temple primordial while the mythology's three gods stand, cast by any of them.
  /** Scandinave: an avatar of the serpent Jörmungandr fights by the god a while, and feeds on the dead. */
  jormungand: { name: 'Appel de Jörmungand', effect: 'Un avatar du serpent Jörmungand combat aux côtés du dieu 30 s et se nourrit des morts.', hotkey: 'U', target: 'point', ultimate: 'scandinave', ...BALANCE.abilities.jormungand },
  /** Grec: lightning over a wide zone, allies too; the mightier a unit, the more it suffers. */
  // Équilibreur 05/12: the storm 7 s over the zone, then half the full health of every unit and god under it, three
  // quarters of the buildings', shields first.
  tempetezeus: { name: 'Tempête de Zeus', effect: 'Un orage d\'éclairs 7 s sur une large zone, alliés compris, puis la foudre : la moitié de leur vie (bouclier compris, retiré d\'abord) à tout ce qui s\'y trouve encore, bâtiments compris, sans compter l\'armure.', hotkey: 'U', target: 'point', ultimate: 'grec', ...BALANCE.abilities.tempetezeus },
  /** Égyptien: the enemies of the zone blinded and held long (machines more briefly). */
  amonra: { name: "Flamboiement d'Amon-Râ", effect: `Annoncé ${BALANCE.abilities.amonra.warn} s à l'avance : l'infanterie et les machines ennemies de la zone (I, IL, M, MM) sont aveuglées longtemps et ne peuvent plus attaquer ; elles se déplacent et lancent encore leurs sorts.`, hotkey: 'U', target: 'point', ultimate: 'egyptien', ...BALANCE.abilities.amonra },
  /** Apollon (notice, « Pluie de feu »): burning meteors on every enemy in a zone. */
  pluiedefeu: { name: 'Pluie de feu', effect: 'Une pluie de météores sur une zone : 2 s après, 3 à 5 vagues qui brûlent tout ce qui s\'y trouve, alliés compris, et les bâtiments en partie.', hotkey: 'F', target: 'point', ...BALANCE.abilities.pluiedefeu },
  /** Apollon (notice; XC.doc 2008 for the numbers, its zones scaled as the Tempête's): enemy infantry of the zone walks and
   * strikes half as fast for a while. */
  lumiereardente: { name: 'Lumière ardente', effect: 'Une lumière insoutenable : l\'infanterie ennemie de la zone se déplace et attaque deux fois moins vite.', hotkey: 'O', target: 'point', ...(BALANCE.abilities.lumiereardente as object) } as AbilityDef,
  /** Seth (notice): a handful of sand in an enemy vehicle's works, which can hardly move or shoot for a while (numbers
   * provisional: none in the notice nor in XC.doc). */
  jetdesable: { name: 'Jet de sable', effect: 'Du sable dans les mécanismes : le véhicule ennemi visé ne peut presque plus bouger ni tirer un moment.', hotkey: 'B', target: 'point', ...(BALANCE.abilities.jetdesable as object) } as AbilityDef,
  /** Seth (notice, « Tempête de sable »; Adrien 22/12, 23/12): the units and buildings inside, of either side, neither shoot nor are shot at; spells pass. */
  tempete: { name: 'Tempête de sable', effect: 'Un moment, les unités et les bâtiments pris dans la zone, ennemis comme alliés, ne peuvent plus tirer à distance, et les tirs ne les touchent plus. Les sorts passent. Son bord le plus proche à 5 cases de Seth au plus, +1 par niveau.', hotkey: 'T', target: 'point', ...BALANCE.abilities.tempete },
};
export const OBSERVATION = BALANCE.rules.observation;
export const RAPPEL = BALANCE.rules.rappel;
export const SKIN_REDUCTION = BALANCE.rules.peauDeRoc.reduction;
export const STIM_HP = BALANCE.rules.stimulantHp;

/** Buildings each level needs: level 3 a Tour alchimistique (the balancer, 2026-11-22: no second Caserne any more). */
// Équilibreur 23/11: no Tour alchimistique for level 3 either.
const UPGRADE_REQUIRES: (Record<string, number> | undefined)[] = [undefined, undefined, undefined];

/** A footprint's tiles along y (its `size` those along x). */
export const depthOf = (d: { size: number; depth?: number }): number => d.depth ?? d.size;
/** Half a footprint, in tiles, where a circle stands for it (a blast's reach, a building's radius): the mean of its two sides. */
export const halfOf = (d: { size: number; depth?: number }): number => (d.size + depthOf(d)) / 4;

/**
 * Backlog 692, the Réserve psy (the user 28/12). How high a click still takes it, over its ground: by its base only, not
 * by the vat standing over it (« réduire la zone cliquable au socle »); its base's top is at 0.64, its vat starts there.
 */
export const RESERVE_CLICK = 0.65;
/** The Conseil, the Grand Conseil and the Conseil Itinérant, drawn 14 % smaller than made (the user, 02/01, backlog 766): in look alone, and one size for the three, which grow into one another. */
export const COUNCIL_SCALE = 0.86;
/** How high (tiles) the Grand Conseil takes clicks: its belfry's top and spire, over that, are see-through for them (763: a click on the ground behind them). */
export const GRAND_CONSEIL_CLICK = 5.2 * COUNCIL_SCALE;
/** Those two by type: higher, a model is see-through for clicks. */
export const SEE_THROUGH: Record<string, number> = { reservepsy: RESERVE_CLICK, grandconseil: GRAND_CONSEIL_CLICK };
/** How far it is drawn along x and y, in tiles, down the screen (« décaler le graphique vers le bas pour mieux le
 * centrer sur l'emprise réelle »): its slab ran from 1.46 up to 1.00 down. */
export const RESERVE_SHIFT = 0.15;

/** What each thing is; its numbers come from balance.json (merged into DEFS below). */
/**
 * Point 321 (équilibreur 12/12, « modif générales v3 »): the extensions of the Orbe de commandement, the Trône and the
 * Portail are modules at fixed places round their building, each on the tiles it is drawn on. The Portail's (backlog 459,
 * the user 22/12), the Psycho-assembleur's and the Orbe's (backlog 698, the user 29/12) stand alike round 3 by 3 tiles: one
 * on 1 tile to the north, one on 1 by 2 at the south of the east side, one the same to the west: 14 tiles in all; a
 * departure from the mail's 3, 7 and 9. The Trône's keep 3, 7 and 9 on 1 tile each, its own corner tiles (backlog 702,
 * Adrien 28/12, Q123 A): it blocks those three no longer (leavesTile).
 */
/** The hosts of point 321: their modules outlive them, idle, and hook onto the same type rebuilt
 * in the same place (point 321); a Bouclier de plasma on one of the group covers all of it. */
export const GRID_HOSTS = ['orbecommandement', 'trone', 'portail'];
/** The hosts whose finished modules outlive them, idle, and hook onto the same type rebuilt in the same place: the grid's,
 * and the Psycho-assembleur's (backlog 385, Adrien 19/12, Q21: its Totem keeps its research queue, paused). */
export const REHOOK_HOSTS = [...GRID_HOSTS, 'nanoassembleur'];
/** A module of theirs: a building of its own at its place beside its host, raised by its extension. */
function gridModule(name: string, ext: string, size: number, depth?: number): object {
  return { kind: 'building', name, size, ...(depth && { depth }), warp: true, morphOnly: true, moduleOf: ext, faction: 'isdaris', hotkey: '' };
}

const BASE: Record<string, object> = {
  serf: { kind: 'unit', name: 'Serf', radius: 0.375, worker: true, faction: 'humains', hotkey: 'S' },
  auxiliaire: { kind: 'unit', name: 'Auxiliaire', radius: 0.375, faction: 'humains', hotkey: 'A' },
  legionnaire: { kind: 'unit', name: 'Légionnaire', radius: 0.375, faction: 'humains', hotkey: 'L' },
  soigneur: { kind: 'unit', name: 'Soigneur', radius: 0.375, requires: { alchimisterie: 1 }, ability: 'peauderoc', abilities: ['autosoin'], faction: 'humains', hotkey: 'O' },
  // Mod: grenades alchimiques, 30 (20 against living targets: nearly all units), +10 here against buildings.
  phalangiste: { kind: 'unit', name: 'Phalange', radius: 0.4, requires: { forge: 1 }, ability: 'napalm', faction: 'humains', hotkey: 'P' },
  conseil: { kind: 'building', name: 'Conseil des Échevins', size: 4, passives: ['presenceechevins'], trains: ['serf'], dropoff: true, morphs: ['grandconseil'], abilities: ['refuge'], faction: 'humains', hotkey: 'C' },
  // Notice: « Grand Conseil », the planning office: while it stands, every unit is produced faster. Several allowed, their
  // Planification adding up (Adrien, mail of 29/12).
  grandconseil: { kind: 'building', name: 'Grand Conseil', size: 4, passives: ['presenceechevins', 'planificationindustrielle'], trains: ['serf'], dropoff: true, morphOnly: true, morphs: ['conseilitinerant'], abilities: ['refuge'], requires: { caserne: 1 }, requiresAny: { of: ['forge', 'alchimisterie'], count: 1 }, faction: 'humains', hotkey: 'G' },
  // Adrien, mail of 29/12: « Conseil Itinérant », the Grand Conseil grown into a flying building (750 and 375, 80 s, with a
  // Grande Alchimisterie or the Hauts Fourneaux), one per player: no resources brought to it any more; it still counts as
  // a Grand Conseil, shelters Serfs, plans the production and trains Serfs, set down on the ground; four projectiles a
  // volley, a detector, and its Présence galvanisante. A unit, as the Caserne volante aloft; drawn as the Grand Conseil
  // for now (LOOKS). His answers of 30/12 (Q134, Q135): its range of 8, a volley every 1.5 s, each projectile on its own
  // target, its detection of 14 (balance.json); it never lands; made again if it falls.
  conseilitinerant: { kind: 'unit', name: 'Conseil Itinérant', radius: 1.85, flying: true, mechanical: true, trains: ['serf'], unique: true, abilities: ['refuge'], passives: ['planificationindustrielle', 'presencegalvanisante', 'detecteurconseil'], requiresAny: { of: ['grandealchimisterie', 'hautsfourneaux'], count: 1 }, faction: 'humains', hotkey: 'I' },
  grenier: { kind: 'building', name: 'Grenier', size: 2, morphs: ['silo'], faction: 'humains', hotkey: 'G' },
  // The balancer (2026-11-22): each Grenier may become a Grenier à silo, no research needed: +200 HP, +5 supply.
  silo: { kind: 'building', name: 'Grenier à silo', size: 2, morphOnly: true, faction: 'humains', hotkey: 'S' },
  caserne: { kind: 'building', name: 'Caserne', size: 3, trains: ['auxiliaire', 'legionnaire', 'soigneur', 'phalangiste', 'belluaire'], morphs: ['casernevolante'], abilities: ['refuge'], faction: 'humains', hotkey: 'K' },
  // Notice: a Caserne turned into one that takes off and lands at will, to set up behind the enemy.
  casernevolante: { kind: 'building', name: 'Caserne volante', size: 3, trains: ['auxiliaire', 'legionnaire', 'soigneur', 'phalangiste', 'belluaire'], morphOnly: true, ability: 'envol', abilities: ['refuge'], faction: 'humains', hotkey: 'V' },
  casernevol: { kind: 'unit', name: 'Caserne volante (en vol)', radius: 1.4, flying: true, mechanical: true, ability: 'atterrissage', faction: 'humains', hotkey: 'V' },
  mine: { kind: 'building', name: 'Mine', size: 3, faction: 'humains', hotkey: 'M' },
  // Mod: « Guilde métallurgique » (the notice's Forge).
  forge: {
    kind: 'building', name: 'Forge', size: 3, requires: { caserne: 1 }, faction: 'humains', hotkey: 'F',
    researches: ['melee1', 'melee2', 'melee3', 'ranged1', 'ranged2', 'ranged3', 'armor1', 'armor2', 'armor3', 'vehicles1', 'vehicles2', 'vehicles3', 'skin1', 'skin2', 'skin3', 'canonsscies', 'scieassaut', 'lamesempoisonnees', 'chargenapalm', 'lunettes', 'helicoides'],
  },
  // Notice: « Marché », trade one resource for the other at a poor rate, and economic research (mod: « Guilde des dresseurs-marchands »).
  marche: { kind: 'building', name: 'Marché', size: 3, requires: { grandconseil: 1 }, researches: ['croissance', 'pillage'], faction: 'humains', hotkey: 'R' },
  // Mod: « Fortin », a bunker for four: soldiers inside are out of reach and shoot one tile farther.
  fortin: { kind: 'building', name: 'Fortin', size: 2, requires: { caserne: 1 }, faction: 'humains', hotkey: 'B' },
  // Mod: « Tour anti-air », a detector with a rocket launcher against flying units only (40, range 8).
  // Adrien, mail of 29/12: each Tour may research its own Observatoire (the Forge céleste, off the Forge) and then observe a zone.
  tour: { kind: 'building', name: 'Tour alchimistique', size: 2, passives: ['detecteurtour'], ability: 'observation', researches: ['observation'], requiresAny: { of: ['forge', 'alchimisterie'], count: 1 }, faction: 'humains', hotkey: 'T' },
  // Notice: « Métallurgie », the vehicle workshop (mod « Machinerie », needing the Guilde métallurgique, here the Forge).
  metallurgie: { kind: 'building', name: 'Métallurgie', size: 3, requires: { forge: 1 }, trains: ['bourdon', 'dirigeable', 'scarabee'], researches: ['scarabeassaut'], morphs: ['hautsfourneaux'], faction: 'humains', hotkey: 'L' },
  // Adrien, mail of 29/12: « Hauts Fourneaux », the Métallurgie grown (Grand Conseil needed, +200 HP): only there are the
  // Char Pégase trained, Décollage and the Munitions alchimiques researched. Drawn as the Métallurgie for now (LOOKS).
  hautsfourneaux: { kind: 'building', name: 'Hauts Fourneaux', size: 3, trains: ['bourdon', 'dirigeable', 'scarabee', 'pegase'], researches: ['charlourd', 'decollage', 'scarabeassaut'], morphOnly: true, requires: { grandconseil: 1 }, faction: 'humains', hotkey: 'H' },
  // Notice: « Scarabée », a slow amphibious armoured wagon: up to four Auxiliaires, Soigneurs, Phalangistes or Alchimistes
  // shelter and shoot from inside (mod « Transport scarabée »); with Scarabée d'assaut it has a gun of its own.
  scarabee: { kind: 'unit', name: 'Scarabée', radius: 0.8, mechanical: true, faction: 'humains', hotkey: 'S' },
  // The balancer (2026-11-22): the Bourdon and the Dirigeable are two units, by the 2010 sheet. The Bourdon: a small
  // anti-air gyrocopter (air only, range 5), a detector, dropping alchemical mines.
  bourdon: { kind: 'unit', name: 'Bourdon', radius: 0.45, flying: true, mechanical: true, ability: 'minealchimique', faction: 'humains', hotkey: 'B' },
  // The Dirigeable: transport and reconnaissance, unarmed; detects with the Lunettes alchimistiques (équilibreur 12/12).
  dirigeable: { kind: 'unit', name: 'Dirigeable', radius: 0.6, flying: true, mechanical: true, faction: 'humains', hotkey: 'G' },
  // Notice: « Char Pégase », a massive tank whose « Incineratus » cannon wrecks vehicles and buildings (mod « Pegasus », ground mode).
  pegase: { kind: 'unit', name: 'Char Pégase', radius: 0.9, mechanical: true, ability: 'decollage', faction: 'humains', hotkey: 'P' },
  // Notice: « Alchimisterie », the alchemy tier: Alchimistes (mod: needs the Guilde alchimistique, here the Forge).
  alchimisterie: { kind: 'building', name: 'Alchimisterie', size: 3, requires: { caserne: 1 }, trains: ['alchimiste'], researches: ['cocktail', 'scientisme'], morphs: ['grandealchimisterie'], queuesMorph: true, faction: 'humains', hotkey: 'A' },
  // Notice: « Alchimiste », a fragile support that detects hidden units; mod: cocktail instable, 15 (+5 against living targets).
  alchimiste: { kind: 'unit', name: 'Alchimiste', radius: 0.375, abilities: ['explosiftoxique', 'regenerant', 'reanimation'], faction: 'humains', hotkey: 'A' },
  // Notice: « Grande Alchimisterie », where the Réservoirs de substances are deployed.
  grandealchimisterie: {
    kind: 'building', name: 'Grande Alchimisterie', size: 3, trains: ['alchimiste', 'cuve'], researches: ['cocktail', 'acide', 'scientisme'], morphOnly: true, requires: { grandconseil: 1 }, faction: 'humains', hotkey: 'G',
  },
  // Notice: « Réservoir de substances », a heavy vat carried by serfs, its master alchemist throwing area bombs (mod « Cuve à efférents »).
  // Adrien, mail of 29/12: 370 HP, armour 1; its shot at full strength over a radius of 2, a puddle of acid left 3 s
  // (balance.json). His answer of 30/12 (Q136): allies hurt by the shot too, the puddle of radius 2, on units only, not adding up.
  /** Laid by a Char Pégase, never trained. */
  minechimique: { kind: 'unit', name: 'Mine chimique', radius: 0.3, cloaked: true, mechanical: true, faction: 'humains', hotkey: 'M' },
  /** Dropped by a Bourdon, never trained: in sight, it goes off when its fuse runs out. */
  minealchimique: { kind: 'unit', name: 'Mine alchimique', radius: 0.3, mechanical: true, faction: 'humains', hotkey: 'M' },
  // His answer of 30/12 (Q142): the Char Pégase's size and collision, 4 of supply.
  cuve: { kind: 'unit', name: 'Réservoir de substances', radius: 0.9, mechanical: true, abilities: ['gazeuphorisants', 'acidedissolvant', 'explosioncuve'], faction: 'humains', hotkey: 'V' },
  // Notice: a fallen living unit raised by an Alchimiste, fighting for its side for a while (mod « Cadavre réanimé »).
  cadavre: { kind: 'unit', name: 'Cadavre réanimé', radius: 0.375, faction: 'humains', hotkey: 'Z' },
  // Notice: « Créaturium », where the belluaires train saurians (mod: needs the Guilde des dresseurs-marchands, here a Caserne).
  creaturium: { kind: 'building', name: 'Créaturium', size: 3, requires: { alchimisterie: 1 }, trains: ['plesiosaure', 'ankylosaure', 'allosaure'], researches: ['festin', 'trebuchet'], faction: 'humains', hotkey: 'E' },
  // Notice: « Plésiosaure », a flying saurian with a heavy ballista against ground infantry (mod « Rodactylus »).
  plesiosaure: { kind: 'unit', name: 'Plésiosaure', radius: 0.6, flying: true, beast: true, faction: 'humains', hotkey: 'P' },
  // Notice: « Ankylosaure », slow and armoured, its spiked tail smashes buildings (mod « Kylosaurus »: 60, -30 light, +30 structures).
  ankylosaure: { kind: 'unit', name: 'Ankylosaure', radius: 0.9, beast: true, faction: 'humains', hotkey: 'A' },
  // Notice: « Allosaure », a huge flesh-eater that devours infantry (mod « Carnosaurus »: 60, -30 mechanical).
  allosaure: { kind: 'unit', name: 'Allosaure', radius: 0.9, beast: true, ability: 'festin', requires: { grandconseil: 1 }, faction: 'humains', hotkey: 'L' },
  // Notice: « Belluaire », a halberdier on a reptile, deadly to infantry, nearly useless against machines; trained in the
  // Caserne once a Créaturium stands (mod: a flamethrower, 15 +25 against living targets).
  belluaire: { kind: 'unit', name: 'Belluaire', radius: 0.45, requires: { alchimisterie: 1 }, abilities: ['camouflage', 'filet'], passives: ['mortauxfaibles'], faction: 'humains', hotkey: 'B' },
  ...upgrades('melee', 'Attaque corps à corps', 'C'),
  ...upgrades('ranged', 'Attaque à distance', 'D'),
  ...upgrades('armor', 'Armure infanterie', 'A'),
  ...upgrades('vehicles', 'Blindage véhicules', 'V', { metallurgie: 1 }),
  ...upgrades('skin', 'Peau épaisse', 'P', { creaturium: 1 }),
  // One-off research from the notice (costs and times in balance.json; the mod's where it has them). No longer offered
  // (the balancer, 2026-11-22), kept for old replays: Entraînement groupé (the Marché's « production groupée »), Œil perçant.
  canonsscies: research('Canons sciés', 'N', 'Auxiliaires : +1 de portée.', { caserne: 1 }),
  // No longer offered (équilibreur 01/12: the Légionnaire has its point of armour from the start); kept for old replays.
  cuirasse: research('Cuirasse', 'U', 'Légionnaires : +1 d\'armure.', { caserne: 1 }),
  scieassaut: research("Scie d'assaut", 'S', 'Légionnaires : +15 dégâts contre les bâtiments et les véhicules massifs, +1 armure.', { caserne: 1 }),
  // Équilibreur 05/12: needs the Alchimisterie, not the Créaturium.
  lamesempoisonnees: research('Lames empoisonnées', 'L', 'Belluaires : leurs coups empoisonnent l\'infanterie (I, IL) et les divinités (D), et frappent aussi les ennemis au contact devant eux (30°).', { alchimisterie: 1 }),
  // Équilibreur 05/12: the Forge céleste, an extension of the building it is researched in, that one's alone. Adrien, mail
  // of 29/12: « Observatoire », each Tour alchimistique's own.
  observation: { ...(research('Observatoire', 'B', 'Cette Tour peut observer une zone de la carte et y détecter les unités invisibles.') as object), host: 'tour' },
  // Équilibreur 05/12: no prerequisite; Bourdons and Plésiosaures detect invisible units, a passive on their card.
  // Adrien, mail of 29/12: at the Forge; the Alchimistes too, who no longer detect without it.
  lunettes: research('Lunettes alchimistiques', 'E', 'Les Dirigeables et les Alchimistes détectent les unités invisibles.'),
  croissance: research('Croissance économique', 'C', `Unités de la Caserne : +${BALANCE.rules.upgrades.croissanceHp} points de vie ; Serfs : +${BALANCE.rules.upgrades.croissanceSerfHp}.`),
  pillage: research('Pillage', 'P', 'Chaque bâtiment ennemi détruit rapporte une part de son coût.'),
  entrainementgroupe: research('Entraînement groupé', 'E', 'Unités de la Caserne formées 25 % plus vite.'),
  // No longer offered, and of no effect (Adrien, mail of 29/12: « Suppression de la recherche Armes chimiques »); kept for old replays.
  armeschimiques: research('Armes chimiques', 'C', 'Sans effet.'),
  // The 2010 sheet's research (at the Guilde alchimistique, not in the game: here the Alchimisterie), the balancer's numbers.
  scientisme: research('Scientisme', 'I', 'Soigneurs : +25 de mana ; Alchimistes et Réservoirs de substances : +50.'),
  oeilpercant: research('Œil perçant', 'O', 'Les Plésiosaures détectent les unités invisibles.'),
  // No longer offered (Adrien 23/12: the Allosaure needs the Grand Conseil alone); kept for old replays.
  dressageallosaures: research("Dressage d'allosaures", 'D', "Permet de dresser des Allosaures.", { grandconseil: 1 }),
  // Adrien 23/12; the Créaturium is ours (he names no building).
  festin: research('Festin', 'F', "Les Allosaures peuvent utiliser le Festin : dévorer une infanterie légère pour se soigner.", { grandconseil: 1 }),
  // Adrien 23/12.
  helicoides: research('Hélicoïdes perfectionnés', 'U', 'Les Casernes volantes se déplacent deux fois plus vite.', { grandconseil: 1 }),
  charlourd: research('Munitions alchimiques', 'L', 'Chars Pégase : au sol, 60 dégâts à toutes les cibles, en zone, alliés compris.', { grandconseil: 1 }),
  cocktail: research('Cocktail alchimistique', 'K', "Les Alchimistes lancent l'Explosif toxique."),
  // No longer offered (équilibreur 01/12: the Régénérant without prerequisite); kept for old replays.
  regenerant: research('Régénérant chimique', 'R', 'Les Alchimistes lancent le Régénérant sur leurs alliés.'),
  acide: research('Acide anti-structure', 'Q', 'Les Réservoirs de substances peuvent dissoudre un bâtiment ennemi sous l\'acide.'),
  chargenapalm: research('Charge de napalm', 'H', 'Les Phalanges lancent la Charge de napalm sur les véhicules.'),
  decollage: research('Décollage', 'D', 'Les Chars Pégase peuvent décoller (tir anti-aérien) et atterrir.', { grandconseil: 1 }),
  // No longer offered (the balancer, 2026-11-22: the Dirigeable carries on its own); kept for old replays.
  chargement: research('Chargement', 'C', "Les Bourdons embarquent jusqu'à quatre fantassins, ou un véhicule (Scarabée, Char Pégase)."),
  scarabeassaut: research("Scarabée d'assaut", 'A', 'Les Scarabées reçoivent un canon et vont un peu plus vite.'),
  trebuchet: research('Trébuchet intégré', 'T', 'Les Ankylosaures bombardent de loin les bâtiments, même en déplacement (Yggdrasill déraciné, Orbe plasma) : 88 dégâts au lieu de 33, un rocher toutes les 3,2 s.'),

  // ---------------------------------------------------------------- Isdaris
  // Adrien 20/12: the robots build nothing any more (an Obélisque comes by Projection spatiale, World.project).
  moissonneur: { kind: 'unit', name: 'Robot moissonneur', radius: 0.375, builds: [], worker: true, mechanical: true, faction: 'isdaris', hotkey: 'S' },
  // Équilibreur 24/11: only from a Portail with its Miniportail.
  archer: { kind: 'unit', name: 'Archer', radius: 0.375, requires: { miniportail: 1 }, faction: 'isdaris', hotkey: 'A' },
  creature: { kind: 'unit', name: 'Créature', radius: 0.3, ability: 'enfouissement', faction: 'isdaris', hotkey: 'C' },
  druide: { kind: 'unit', name: 'Druide', radius: 0.375, requires: { laboratoire: 1 }, abilities: ['double', 'concentration', 'silence'], passives: ['singularite'], faction: 'isdaris', hotkey: 'D' },
  // Mod: « Sombre ». Shield 70 instead of the mod's 210: it still one-shots workers, but 4 auxiliaires win once it is detected.
  assassin: { kind: 'unit', name: 'Assassin', radius: 0.375, cloaked: true, requires: { autel: 1 }, ability: 'chocmental', passives: ['dansesoldat'], faction: 'isdaris', hotkey: 'X' },
  // Adrien 20/12: no Obélisque materialises another one.
  obelisque: { kind: 'building', name: 'Obélisque', size: 4, builds: Object.keys(BALANCE.rules.materialisation.cooldown).filter((t) => t !== 'obelisque'), trains: ['moissonneur'], dropoff: true, warp: true, ability: 'rappel', abilities: ['bouclierplasma'], faction: 'isdaris', hotkey: 'O' }, // Cercle d'énergie: at the Orbe de commandement (Adrien 22/12)
  emetteur: { kind: 'building', name: 'Émetteur', size: 2, warp: true, morphs: ['pylonesanglant', 'deflecteur'], faction: 'isdaris', hotkey: 'E' },
  // Notice: an Émetteur turned « Déflecteur »: an aura of invisibility over the allied infantry and vehicles round it.
  // Adrien 20/12 (Discord the same day: 20 s, destructible while it rises): an Observateur's gate, its shared hold of 8.
  // Its size is not given (2 for now), nor a model (the Émetteur's for now).
  portetemporelle: { kind: 'building', name: 'Porte temporelle', size: 2, warp: true, morphOnly: true, faction: 'isdaris', hotkey: '' },
  deflecteur: { kind: 'building', name: 'Déflecteur', size: 2, requires: { orbecommandement: 1 }, warp: true, morphOnly: true, passives: ['voiledeflecteur'], faction: 'isdaris', hotkey: 'D' },
  // Mod: an Émetteur turned into a « Pylône sanglant » (annihilateur de matière: 200 every 6.6 s, range 10, ground only).
  // The mod asks for an Orbe de commandement, not in the game yet: a Nano-assembleur stands in.
  pylonesanglant: { kind: 'building', name: 'Pylône sanglant', size: 2, requires: { orbecommandement: 1 }, warp: true, morphOnly: true, faction: 'isdaris', hotkey: 'P' },
  reservepsy: { kind: 'building', name: 'Réserve psy', size: 2, warp: true, needsPower: true, abilities: ['autorecharge'], faction: 'isdaris', hotkey: 'P' },
  portail: {
    kind: 'building', name: 'Portail', size: 3, trains: ['archer', 'creature', 'druide', 'assassin'], warp: true, needsPower: true, faction: 'isdaris', hotkey: 'T',
    // Point 321 (équilibreur 12/12): its extensions only; its research is the Laboratoire's (modlaboratoire).
    researches: ['miniportail', 'cuvegenetique', 'laboratoire'],
    ability: 'lierportail', // équilibreur 05/12
  },
  recepteur: { kind: 'building', name: 'Récepteur', size: 3, warp: true, morphs: ['recepteurarme'], faction: 'isdaris', hotkey: 'G' },
  // Mod: « Récepteur armé », the Récepteur with a plasma arc (as the Orbe's), still drawing energy.
  recepteurarme: { kind: 'building', name: 'Récepteur armé', size: 3, warp: true, morphOnly: true, faction: 'isdaris', hotkey: 'A' },
  // Mod: « Orbe plasmique ».
  orbe: { kind: 'building', name: 'Orbe plasma', size: 2, warp: true, needsPower: true, ability: 'redeploiement', passives: ['detecteurorbe'], faction: 'isdaris', hotkey: 'B' },
  /** Redéploiement: an Orbe plasma on the move; it does not shoot until set down again. */
  // Équilibreur 26/11: once materialised, the Orbe plasma floats, always free to move at 0.2, and keeps its Redéploiement.
  orbemob: { kind: 'unit', name: 'Orbe plasma', radius: 0.9, mechanical: true, ability: 'redeploiement', passives: ['detecteurorbe'], faction: 'isdaris', hotkey: 'B' },
  // The Psycho-assembleur's extensions as modules (the user, 12/12, as a Barracks' add-ons): buildings of their own on
  // their slab against it, on the tiles they are drawn on: the Portail's (backlog 698, the user 29/12; its Assembleur
  // took 2 by 2 tiles at its corner before). Their figures: below (MODULES).
  modassembleur: { kind: 'building', name: 'Assembleur inférieur', size: 1, depth: 2, warp: true, morphOnly: true, moduleOf: 'assembleur', faction: 'isdaris', hotkey: '' },
  modbalise: { kind: 'building', name: 'Balise', size: 1, depth: 2, warp: true, morphOnly: true, moduleOf: 'balise', faction: 'isdaris', hotkey: '' },
  // The Psycho-assembleur's research is done in its Totem now (point 321, équilibreur 12/12: « c'est en son sein que le joueur doit
  // effectuer l'ensemble des recherches disponibles pour le psycho-assembleur : les mêmes que celles actuellement disponibles »).
  modtotem: {
    kind: 'building', name: 'Totem', size: 1, warp: true, morphOnly: true, moduleOf: 'totem', faction: 'isdaris', hotkey: '',
    researches: ['assembleuratk1', 'assembleuratk2', 'assembleuratk3', 'assembleurarmor1', 'assembleurarmor2', 'assembleurarmor3', 'manteau', 'feucirculaire', 'obusenergetique', 'teleportrapide', 'dephasage', 'renvoi', 'omniscience'],
  },
  // The Orbe de commandement's and the Trône's extensions as modules on their grid (point 321, GRID_HOSTS).
  modobservatoire: gridModule('Observatoire', 'observatoire', 1),
  modpyramide: gridModule('Pyramide', 'pyramide', 1, 2),
  modautel: gridModule('Autel', 'autel', 1, 2),
  modconcentrateur: gridModule('Concentrateur énergétique', 'concentrateur', 1),
  modporte: gridModule('Porte de déphasage', 'porte', 1),
  modrelais: gridModule('Relais de canon orbital', 'relais', 1),
  // The Portail's (point 321): the Laboratoire is where the Portail's research is done now (« c'est en son sein »).
  modminiportail: gridModule('Miniportail', 'miniportail', 1, 2),
  modcuvegenetique: gridModule('Cuve génétique', 'cuvegenetique', 1, 2),
  modlaboratoire: { ...gridModule('Laboratoire', 'laboratoire', 1), researches: ['portailatk1', 'portailatk2', 'portailatk3', 'portaildist1', 'portaildist2', 'portaildist3', 'portailarmor1', 'portailarmor2', 'portailarmor3', 'enfouissement', 'silence', 'archerscomposites', 'chocmental', 'boostgenetique'] },
  // Mod: « Nano-assembleur » (needs a gateway), here making the Chasseur Discobole (its red upgrade in the mod).
  nanoassembleur: {
    kind: 'building', name: 'Psycho-assembleur', size: 3, requires: { portail: 1 }, trains: ['transporteur', 'discobole', 'baliste', 'espion', 'chimere', 'dragon', 'voyageur', 'behemoth'], warp: true, needsPower: true, faction: 'isdaris', hotkey: 'N',
    // Point 321 (équilibreur 12/12): its extensions only, its research in its Totem (modtotem); no « Recherches » tab left.
    researches: ['assembleur', 'balise', 'totem'],
  },
  // Notice: « Orbe de commandement », the fourth major building, for large battles: shields research, and its extensions.
  orbecommandement: {
    kind: 'building', name: 'Orbe de commandement', size: 3, requires: { nanoassembleur: 1 }, warp: true, needsPower: true, ability: 'observatoire', faction: 'isdaris', hotkey: 'C',
    // Équilibreur 05/12: only the Bouclier psychique and the Robots améliorés are researched here now, on a row of their
    // own (hud-card.ts); the Autel's research goes to a Portail with a Laboratoire, the Pyramide's to a Psycho-assembleur with a Totem.
    // The Cercle d'énergie comes here from the Obélisque, one level (Adrien 22/12, backlog 521).
    // Point 321 (équilibreur 12/12): the Bouclier psychique and the Robots améliorés on the first row, its three extensions on the second.
    researches: ['bouclier1', 'bouclier2', 'bouclier3', 'robots', 'cercle', 'autel', 'pyramide', 'observatoire'],
  },
  // Notice: « Trône d'Altar Sargon », the last major building: Béhémoths, and the ultimate powers of its extensions.
  trone: {
    kind: 'building', name: "Trône d'Altar Sargon", size: 4, requires: { orbecommandement: 1 }, warp: true, needsPower: true, unique: true, abilities: ['canonorbital', 'portedephasage', 'transfertgroupe', 'murenergie'], faction: 'isdaris', hotkey: 'A',
    researches: ['relais', 'porte', 'concentrateur'],
  },
  // Mod: disque de plasma, 40 (30 against massive targets and buildings).
  // Point 321 (équilibreur 12/12): « Le Chasseur discobole peut désormais être construit sans aucun addon prérequis ».
  discobole: { kind: 'unit', name: 'Chasseur Discobole', radius: 0.5, mechanical: true, ability: 'teleport', passives: ['disquetournoyant'], faction: 'isdaris', hotkey: 'D' },
  // Notice: « Baliste plasma », a levitating ion cannon, slower but tougher than the Porte-disques (mod « Baliste »).
  // Adrien 20/12: rooted 1.2 s after each shot (World.rooted), and the Tir d'obus énergétique once researched at the Totem.
  baliste: { kind: 'unit', name: 'Baliste plasma', radius: 0.6, mechanical: true, requires: { assembleur: 1 }, abilities: ['tirobus'], faction: 'isdaris', hotkey: 'B' },
  // Notice: « Espion », an unarmed scout that detects hidden units and opens time corridors (mod « Prisme »).
  espion: { kind: 'unit', name: 'Observateur', radius: 0.4, flying: true, mechanical: true, requires: { balise: 1 }, ability: 'couloir', abilities: ['ciblage'], faction: 'isdaris', hotkey: 'E' },
  // Notice: « Dragon », the Chimère made for space battles: plasma concentrators against flyers only, long range.
  dragon: { kind: 'unit', name: 'Dragon', radius: 0.5, flying: true, mechanical: true, requires: { balise: 1, pyramide: 1 }, faction: 'isdaris', hotkey: 'G' }, // no Téléportation (équilibreur 24/11)
  // Notice: « Voyageur », an unarmed flying generator: detects, recharges shields, cloaks, teleports, reflects.
  voyageur: { kind: 'unit', name: 'Voyageur', radius: 0.7, flying: true, mechanical: true, requires: { totem: 1 }, abilities: ['manteau', 'teleportgroupe', 'renvoi', 'autorecharge'], faction: 'isdaris', hotkey: 'V' },
  // Notice: « Béhémoth », a flying fortress with a building's shield and unmatched firepower; it can phase out.
  behemoth: { kind: 'unit', name: 'Béhémoth', radius: 1.1, flying: true, mechanical: true, requires: { balise: 1, pyramide: 1, trone: 1 }, ability: 'dephasage', faction: 'isdaris', hotkey: 'H' },

  // Adrien 20/12: the Drone protecteur is gone; its type is now the Drone de protection, still and armed, that only a
  // Transporteur's spell sets down, for 35 s. Drawn with the Drone protecteur's model (the mail's wish).
  droneprotecteur: { kind: 'unit', name: 'Drone de protection', radius: 0.4, mechanical: true, lifetime: BALANCE.abilities.posedrone.duration, faction: 'isdaris', hotkey: 'P' },
  // Adrien 20/12: hovering on the ground, it carries 8 of supply. No model of its own yet: the Voyageur's for now.
  transporteur: { kind: 'unit', name: 'Transporteur', radius: 0.7, mechanical: true, requires: { assembleur: 1 }, abilities: ['boosttransport', 'zoneprotection', 'posedrone'], faction: 'isdaris', hotkey: 'R' },
  // Mod: « Chimère » (green Nano-assembleur), a flying hunter: ion blaster, 21 a second, air and ground.
  chimere: { kind: 'unit', name: 'Chimère', radius: 0.45, flying: true, mechanical: true, requires: { balise: 1 }, ability: 'teleport', faction: 'isdaris', hotkey: 'C' },
  // Isdaris research (notice). Extensions: built onto one host building each (notice: three per major building; two of them at most, BALANCE.rules.modulesPerBuilding).
  miniportail: extension('Miniportail', 'M', 'Le Portail forme deux unités à la fois.', 'portail', { type: 'modminiportail', at: [3, 1] }),
  cuvegenetique: extension('Cuve génétique', 'G', 'Les Créatures arrivent par deux.', 'portail', { type: 'modcuvegenetique', at: [-1, 1] }),
  laboratoire: extension('Laboratoire', 'L', 'Druides, et recherches de combat de l\'infanterie.', 'portail', { type: 'modlaboratoire', at: [1, -1] }),
  // Adrien 28/12: the Attaque portail split in two, by the weapon's reach (the ids of the first kept).
  ...upgrades('portailatk', 'Attaque de mêlée', 'K', { laboratoire: 1 }, 'isdaris', 3, 'portailatk', 'Créatures et Assassins : +10 % de dégâts par niveau.'),
  ...upgrades('portaildist', 'Attaque à distance', 'D', { laboratoire: 1 }, 'isdaris', 3, 'portaildist', 'Archers et Druides : +10 % de dégâts par niveau.'),
  ...upgrades('portailarmor', 'Blindage portail', 'J', { laboratoire: 1 }, 'isdaris'),
  enfouissement: isd('Enfouissement', 'F', "Les Créatures s'enfouissent, invisibles, et jaillissent quand un ennemi approche.", { laboratoire: 1 }),
  deflagration: isd('Déflagration', 'G', 'Les Druides lancent un éclair de plasma dévastateur.', { laboratoire: 1 }),
  silence: isd('Silence des ions', 'I', "Les Druides bloquent les capacités payées par l’énergie du lanceur depuis ou vers une zone.", { laboratoire: 1 }),
  archerscomposites: isd('Archers composites', 'H', `Archers : portée +${BALANCE.rules.upgrades.archersComposites.range}, vitesse +${BALANCE.rules.upgrades.archersComposites.speed}, cadence −${-BALANCE.rules.upgrades.archersComposites.cooldown} s.`, { laboratoire: 1 }), // équilibreur 01/12
  assembleur: extension('Assembleur inférieur', 'A', 'Le Psycho-assembleur forme deux unités à la fois ; Baliste plasma.', 'nanoassembleur', { type: 'modassembleur', at: [-1, 1] }),
  balise: extension('Balise', 'L', 'Unités aériennes : Observateur, Chimère, Dragon, Béhémoth.', 'nanoassembleur', { type: 'modbalise', at: [3, 1] }),
  totem: extension('Totem', 'T', 'Voyageurs, et recherches de combat des véhicules.', 'nanoassembleur', { type: 'modtotem', at: [1, -1] }),
  ...upgrades('assembleuratk', 'Attaque assembleur', 'K', { totem: 1 }, 'isdaris'),
  ...upgrades('assembleurarmor', 'Blindage assembleur', 'J', { totem: 1 }, 'isdaris'),
  teleportation: isd('Téléportation', 'P', 'Le Voyageur téléporte un groupe auprès d\'un bâtiment ami.', { totem: 1 }),
  manteau: isd('Manteau', 'O', "Le Voyageur rend invisibles les unités qui l'entourent.", { totem: 1 }),
  feucirculaire: isd('Feu circulaire', 'F', `Chasseur Discobole : une zone de ${BALANCE.abilities.feucirculaire.radius} cases autour d\'eux, visible de tous, inflige ${BALANCE.abilities.feucirculaire.damage} dégâts par seconde aux unités ennemies.`, { totem: 1 }),
  obusenergetique: isd('Obus énergétique', 'B', 'La Baliste plasma gagne le Tir d\u2019obus énergétique.', { totem: 1 }),
  couloir: isd('Couloir temporel', 'C', 'Les Observateurs ouvrent des Portes temporelles, qui partagent une soute de 8 de ravitaillement.', { totem: 1 }),
  autel: extension('Autel', 'A', 'Assassins au Portail, et recherches avancées.', 'orbecommandement', { type: 'modautel', at: [3, 1] }),
  pyramide: extension('Pyramide', 'Y', 'Dragons au Psycho-assembleur, Béhémoth (avec la Balise et le Trône), et recherches avancées.', 'orbecommandement', { type: 'modpyramide', at: [-1, 1] }),
  observatoire: extension('Observatoire', 'O', "L'Orbe révèle une très large zone.", 'orbecommandement', { type: 'modobservatoire', at: [1, -1] }),
  ...upgrades('bouclier', 'Bouclier psychique', 'B', undefined, 'isdaris'),
  robots: isd('Robots améliorés', 'R', `Robots moissonneurs : +${BALANCE.rules.upgrades.robots} attaque, +${BALANCE.rules.upgrades.robots} armure.`),
  cercle: isd("Cercle d'énergie", 'K', `Obélisques : +${BALANCE.rules.upgrades.cercleShield} de bouclier, et leur Rappel se recharge ${BALANCE.rules.rappel.cercleCooldown} s plus vite.`),
  // Équilibreur 05/12: the Autel's research at a Portail with a Laboratoire, the Pyramide's at a Psycho-assembleur with a
  // Totem; greyed there till the Autel or the Pyramide stands. The Canon plasma lourd is gone.
  chocmental: isd('Choc mental', 'M', "L'Assassin tétanise un ennemi.", { autel: 1, laboratoire: 1 }),
  boostgenetique: isd('Boost génétique', 'G', 'Créatures : plus de PV, de cadence et de vitesse.', { autel: 1, laboratoire: 1 }),
  teleportrapide: isd('Téléportation rapide', 'T', `Porte-disques, Chimères, Dragons : téléportation deux fois plus fréquente, +${BALANCE.rules.upgrades.teleportrapideRange} de portée.`, { pyramide: 1, totem: 1 }),
  dephasage: isd('Module déphasant', 'D', 'Le Béhémoth se déphase : invulnérable, sans attaquer.', { pyramide: 1, totem: 1 }),
  renvoi: isd('Sphère de renvoi', 'S', 'Le Voyageur protège un allié qui renvoie une part des dégâts.', { pyramide: 1, totem: 1 }),
  omniscience: isd('Omniscience', 'N', `Observateurs (anciens Espions) : vision +${BALANCE.rules.upgrades.omniscience}.`, { pyramide: 1, totem: 1 }),
  relais: extension('Relais de canon orbital', 'R', "Le Trône frappe depuis l'espace un point visé par un Observateur.", 'trone', { type: 'modrelais', at: [3, 3] }),
  porte: extension('Porte de déphasage', 'P', "Le Trône déphase un groupe d'unités isdaris.", 'trone', { type: 'modporte', at: [0, 3] }),
  concentrateur: extension('Concentrateur énergétique', 'C', "Le Trône dresse un mur d'énergie que rien ne traverse.", 'trone', { type: 'modconcentrateur', at: [3, 0] }),

  // ---------------------------------------------------------------- Z (Z.doc, 2010): a nest of metal insects
  // Drones merge into the buildings they raise. The Intelligence centrale (and Suprême), the Pod (2 round it) and the
  // Pod supérieur (13) spread a creep of cables (the Isdaris power field, drawn as cables) that repairs what stands on
  // it. Équilibreur 22/11: every other Z building goes only on the creep and stops working off it; a Pod's add-ons count
  // as on it while their Pod stands. The Plate-forme and the Tourelle are Pod add-ons, raised by a Pod in one of the 8
  // places round it (équilibreur 22/11), up to 3 a Pod. Socles are unlocked at the Tanière and the Nid (once the Centre de socles) and leave the
  // Plate-forme with the weapon chosen when they were queued, for good.
  drone: { kind: 'unit', name: 'Drone', radius: 0.375, worker: true, mechanical: true, faction: 'z', hotkey: 'D' },
  dronecombat: { kind: 'unit', name: 'Drone de combat', radius: 0.375, mechanical: true, faction: 'z', hotkey: 'C' },
  quadripode: { kind: 'unit', name: 'Quadripode', radius: 0.45, mechanical: true, requires: { rquadripode: 1 }, weapons: SOCLE_WEAPONS, faction: 'z', hotkey: 'Q' },
  hexapode: { kind: 'unit', name: 'Hexapode', radius: 0.6, mechanical: true, requires: { rhexapode: 1 }, weapons: SOCLE_WEAPONS, faction: 'z', hotkey: 'H' },
  coleoptere: { kind: 'unit', name: 'Coléoptère', radius: 0.5, flying: true, mechanical: true, requires: { rcoleoptere: 1 }, weapons: FLYER_WEAPONS, faction: 'z', hotkey: 'L' },
  // Z.doc: the large socles, ground (Octopode) and flying (Mastodonte), after the Centre d'optimisation; the Barge,
  // a flying transport for 8 then 12 of supply.
  octopode: { kind: 'unit', name: 'Octopode', radius: 0.9, mechanical: true, requires: { roctopode: 1 }, weapons: SOCLE_WEAPONS, faction: 'z', hotkey: 'O' },
  mastodonte: { kind: 'unit', name: 'Mastodonte', radius: 0.9, flying: true, mechanical: true, requires: { rmastodonte: 1 }, weapons: FLYER_WEAPONS, faction: 'z', hotkey: 'M' },
  barge: { kind: 'unit', name: 'Barge', radius: 0.7, flying: true, mechanical: true, requires: { rbarge: 1 }, faction: 'z', hotkey: 'B' },
  // Z.doc: a levitating spy and support probe, which detects; its abilities wait on its energy (here, cooldowns).
  zespion: { kind: 'unit', name: 'Espion', radius: 0.4, flying: true, mechanical: true, requires: { pod: 1 }, abilities: ['balisez', 'impulsion', 'generebalise'], passives: ['detecteurespion'], faction: 'z', hotkey: 'E' },
  intelligence: { kind: 'building', name: 'Intelligence centrale', size: 4, trains: ['drone', 'zespion'], dropoff: true, absorbs: true, morphs: ['supreme'], faction: 'z', hotkey: 'I' },
  // Z.doc: drones and spies in 75 % of their time (Production accélérée).
  supreme: { kind: 'building', name: 'Intelligence suprême', size: 4, trains: ['drone', 'zespion'], dropoff: true, absorbs: true, morphOnly: true, requires: { armement: 1, centrerecherche: 1, centresocles: 1 }, faction: 'z', hotkey: 'S' },
  // Équilibreur 05/12: a Pod goes only on the creep.
  pod: { kind: 'building', name: 'Pod', size: 2, absorbs: true, needsPower: true, addons: ['plateforme', 'tourelle'], morphs: ['podsup'], faction: 'z', hotkey: 'P' },
  // Adrien 30/12: with a Centre T, its research gone.
  podsup: { kind: 'building', name: 'Pod supérieur', size: 2, absorbs: true, addons: ['plateforme', 'tourelle'], morphOnly: true, requires: { centrerecherche: 1 }, faction: 'z', hotkey: 'U' },
  // Z.doc: « arme adaptable », like the Tourelle: a weapon bought for it, at level 2 (the Tourelle's machine gun free).
  assimilateur: { kind: 'building', name: 'Assimilateur', size: 3, absorbs: true, needsPower: true, weapons: TOWER_WEAPONS, faction: 'z', hotkey: 'A' },
  plateforme: { kind: 'building', name: 'Plate-forme', size: 3, absorbs: true, addon: true, trains: ['dronecombat', 'quadripode', 'hexapode', 'coleoptere', 'octopode', 'mastodonte', 'barge'], faction: 'z', hotkey: 'F' },
  tourelle: { kind: 'building', name: 'Tourelle', size: 2, absorbs: true, addon: true, weapons: TURRET_WEAPONS, faction: 'z', hotkey: 'T' },
  centresocles: {
    kind: 'building', name: 'Tanière', size: 3, absorbs: true, needsPower: true, requires: { pod: 1 }, morphs: ['grandetaniere'], faction: 'z', hotkey: 'S',
    researches: TANIERE, // the Quadripode's third level here, not at the Grande Tanière (Adrien 31/12, Q160)
  },
  grandetaniere: { kind: 'building', name: 'Grande Tanière', size: 3, absorbs: true, morphOnly: true, needsPower: true, requires: { supreme: 1 }, researches: [...TANIERE, 'rhexapode3', 'roctopode', 'roctopode2'], faction: 'z', hotkey: 'G' },
  nid: { kind: 'building', name: 'Nid', size: 3, absorbs: true, needsPower: true, requires: { centresocles: 1, supreme: 1 }, morphs: ['grandnid'], researches: NID, faction: 'z', hotkey: 'N' },
  grandnid: { kind: 'building', name: 'Grand Nid', size: 3, absorbs: true, morphOnly: true, needsPower: true, requires: { supreme: 1 }, researches: [...NID, 'rbarge2', 'rmastodonte', 'rmastodonte2'], faction: 'z', hotkey: 'G' },
  armement: {
    kind: 'building', name: 'Centre A', size: 3, absorbs: true, needsPower: true, requires: { pod: 1 }, morphs: ['armementplus'], researches: CENTRE_A, faction: 'z', hotkey: 'R',
  },
  // Adrien 31/12, Q159: 250 hit points more than the Centre A, as the other buildings grown.
  armementplus: { kind: 'building', name: 'Centre A+', size: 3, absorbs: true, morphOnly: true, needsPower: true, requires: { supreme: 1 }, researches: [...CENTRE_A, 'rlaserlourd', 'rarc', 'rcanonx04'], faction: 'z', hotkey: 'U' },
  centrerecherche: {
    kind: 'building', name: 'Centre T', size: 3, absorbs: true, needsPower: true, requires: { pod: 1 }, faction: 'z', hotkey: 'C',
    researches: ['zdist1', 'zdist2', 'zdist3', 'zrayon1', 'zrayon2', 'zrayon3', 'zblindage1', 'zblindage2', 'zblindage3', 'zblindageair1', 'zblindageair2', 'zblindageair3', 'titane', 'invistemp', 'megaespion'],
  },
  optimisation: { kind: 'building', name: 'Centre O', size: 3, absorbs: true, needsPower: true, requires: { supreme: 1 }, morphs: ['centrek'],
    // Adrien 30/12: the Optimisation perfectionnée a passive again, from the day it stands; the Déploiement rapide gone.
    passives: ['optimisationp'], faction: 'z', hotkey: 'O',
  },
  // Z.doc: sells support kits anywhere on the battlefield; one per player (its Canon IEM gone, équilibreur 22/11).
  // Adrien 30/12: the Centre O evolved. His answers of 31/12: no other way to it (Q157), its 95 s kept (Q158).
  centrek: {
    kind: 'building', name: 'Centre K', size: 3, absorbs: true, morphOnly: true, unique: true, needsPower: true, faction: 'z', hotkey: 'K',
    abilities: ['kitdetection', 'kitinvisibilite', 'kitreparateur', 'kitpatte'], passives: ['optimisationp'],
  },
  rquadripode: research('Socle du Quadripode', 'Q', 'Débloque le socle Quadripode.', undefined, 'z'),
  rhexapode: research("Socle de l'Hexapode", 'H', 'Débloque le socle Hexapode.', { centrerecherche: 1 }, 'z'),
  rcoleoptere: research('Socle du Coléoptère', 'L', 'Débloque le socle Coléoptère.', { supreme: 1 }, 'z'),
  roctopode: research("Socle de l'Octopode", 'O', 'Débloque le socle Octopode.', { supreme: 1 }, 'z'),
  roctopode2: tier('roctopode', 'Octopode', 2, 'O'),
  rmastodonte: research('Socle du Mastodonte', 'M', 'Débloque le socle Mastodonte.', { supreme: 1 }, 'z'),
  rmastodonte2: tier('rmastodonte', 'Mastodonte', 2, 'M'),
  rbarge: research('Socle de la Barge', 'B', 'Débloque la Barge, socle volant de transport.', { supreme: 1 }, 'z'),
  rbarge2: tier('rbarge', 'Barge', 2, 'B'),
  rquadripode2: tier('rquadripode', 'Quadripode', 2, 'Q'),
  rquadripode3: tier('rquadripode', 'Quadripode', 3, 'Q'),
  rhexapode2: tier('rhexapode', 'Hexapode', 2, 'H'),
  // Adrien 20/12: the Hexapode N3, a socle of level 4 for its weapon without the Centre d'optimisation.
  rhexapode3: { ...tier('rhexapode', 'Hexapode', 3, 'H'), requires: { supreme: 1 } },
  rcoleoptere2: tier('rcoleoptere', 'Coléoptère', 2, 'L'),
  rcoleoptere3: tier('rcoleoptere', 'Coléoptère', 3, 'L'),
  // No longer offered (Adrien 30/12: the attacks told apart by their nature): kept for the maps that forbid it.
  ...upgrades('zproxi', 'Attaque de proximité', 'P', undefined, 'z', 3, 'zproxi', 'Sans effet.'),
  ...upgrades('zdist', 'Attaques physiques', 'D', undefined, 'z', 3, 'zdist', 'Mitrailleuse, Lance-flammes, Lance-roquettes, Déchiqueteur, Canon X-04, Drones et Drones de combat : +10 % de dégâts par niveau.'),
  ...upgrades('zrayon', 'Attaques rayonnantes', 'R', undefined, 'z', 3, 'zrayon', 'Laser, Jet sonique, Laser lourd, Accumulateur et Arc électrique : +10 % de dégâts par niveau.'),
  // Adrien 20/12: the ground socles only; the flying ones have their own line.
  ...upgrades('zblindage', 'Blindage des socles terrestres', 'B', undefined, 'z'),
  ...upgrades('zblindageair', 'Blindage des socles aériens', 'A', undefined, 'z'),
  // Adrien 30/12 (once the Blindage de titane, for every Z building). The Tourelle's level 4 with
  // this research, not from the start (his answer of 31/12, Q161).
  titane: research('Pods fortifiés', 'T', `Pods, Pods supérieurs, Plates-formes et Tourelles : +${BALANCE.rules.z.titaneArmor} d'armure et +${BALANCE.rules.z.titaneHp} PV. L'arme des Tourelles passe au niveau d'un socle T4.`, undefined, 'z'),
  // No longer offered (Adrien 30/12): kept for the maps that forbid them.
  deploiement: research('Déploiement rapide', 'R', 'Sans effet.', undefined, 'z'),
  optimisationp: research('Optimisation perfectionnée', 'P', 'Sans effet.', undefined, 'z'),
  // Équilibreur (22/11): once researched, every Espion is invisible for good (was a 20 s ability).
  invistemp: research('Invisibilité du métal', 'N', "L'Espion devient invisible en permanence.", { supreme: 1 }, 'z'),
  // Équilibreur 01/12: the Impulsion magnétique merged into it (one research, 300/200, 45 s); the Sonde robuste gone.
  megaespion: research('Mega Espion', 'M', "L'Espion gagne 60 PV, 1 de vision, de la vitesse et l'Impulsion magnétique (immobilise les unités d'une petite zone 5 s).", undefined, 'z'),
  // No longer offered (Adrien 30/12): kept for the maps that forbid it.
  podsuperieur: research('Pod supérieur', 'U', 'Sans effet.', undefined, 'z'),
  laser: research('Laser', 'L', 'Arme laser pour les socles, choisie à leur construction.', undefined, 'z'),
  lanceflammes: research('Lance-flammes', 'F', 'Jet de flammes pour les socles, choisi à leur construction : brûle les ennemis au sol sur sa ligne et dans une zone autour de sa cible, plus large à chaque niveau de socle.', undefined, 'z'),
  rdechiqueteur: research('Déchiqueteur', 'D', 'Lame de corps à corps pour les socles terrestres.', undefined, 'z'),
  rjetsonique: research('Jet sonique', 'J', `Bande de son de ${String(BALANCE.weapons.jetsonique.line).replace('.', ',')} case de large, qui frappe tout ce qu’elle touche au sol jusqu’à sa cible, alliés compris ; sur un socle volant, frappe aussi en l’air ; sur Tourelle ou Assimilateur, épargne les bâtiments alliés.`, { supreme: 1 }, 'z'),
  // Équilibreur 23/11: the Laser lourd (XC: 69 to 101 by the socle's level, every 3.5 s, 5 to 8 far, air from a flying socle alone, Adrien 27/12).
  rlaserlourd: research('Laser lourd', 'H', `${ABILITIES.attaqueenfaisceau.name}. ${ABILITIES.attaqueenfaisceau.effect}`, { supreme: 1 }, 'z'),
  rarc: research('Arc électrique', 'A', "Un éclair qui rebondit de sa cible sur l'ennemi le plus proche, trois cibles en tout.", { supreme: 1 }, 'z'),
  rreparateur: research('Réparateur', 'P', 'Nanites qui réparent les machines alliées proches. Un seul rayon à la fois sur une même machine : un second Réparateur en prend une autre.', { supreme: 1 }, 'z'),
  raccumulateur: research('Accumulateur', 'C', 'Décharge, puis, selon l’énergie du socle, Gel électronique, Balise de vacarme, Nuage de nanites, Gravité alourdie.', { supreme: 1 }, 'z'),
  rcanonx04: research('Canon X-04', 'X', 'Artillerie de zone à longue portée pour les socles terrestres.', { supreme: 1 }, 'z'),
  // Z Accumulateur: the Balise de vacarme, a small invulnerable-free beacon that deafens living units around it.
  // The Espion's Balise (Adrien 22/12, backlog 514): of class M, still, its creep 2 tiles round it. Drawn as the Balise de vacarme for now.
  balisecreep: { kind: 'building', name: 'Balise', size: 1, faction: 'z', hotkey: 'G', morphOnly: true },
  vacarme: { kind: 'building', name: 'Balise de vacarme', size: 1, faction: 'z', hotkey: 'V', morphOnly: true },
  lanceroquettes: research('Lance-roquettes', 'R', 'Lance-roquettes pour les socles, contre les machines et les bâtiments.', undefined, 'z'),

  // ---------------------------------------------------------------- Dieux (notice 1.2-1): gods that summon their armies
  // The gods stand in for production buildings: building-sized, unique, summoned at the Porte d'Asgaard, each summons
  // its own troops at its feet. Gaïa (given at the start, back by herself when she falls) calls the buildings down:
  // they materialise by themselves. Esprits harvest. V1: the first rank of gods (docs/camp-dieux.md).
  esprit: { kind: 'unit', name: 'Esprit', radius: 0.35, worker: true, builder: false, faction: 'dieux', hotkey: 'E' },
  gaia: { kind: 'unit', name: 'Gaïa', radius: 1.6, builder: true, builds: ['asgaard', 'branche', 'antre', 'puitsdivin', 'temple', 'fontaine', 'primordial', 'artefacterie'], trains: ['esprit'], unique: true, abilities: ['teleportgaia', 'transfusion'], passives: ['communion'], faction: 'dieux', hotkey: 'G' },
  thor: { kind: 'unit', name: 'Thor', radius: 1.36, trains: ['nain'], unique: true, abilities: ['jormungand', 'retourasgaard'], ability: 'courroux', faction: 'dieux', hotkey: 'T' },
  apollon: { kind: 'unit', name: 'Apollon', radius: 1.12, trains: ['minotaure'], unique: true, abilities: ['lumiereardente', 'tempetezeus', 'retourasgaard'], ability: 'pluiedefeu', faction: 'dieux', hotkey: 'A' },
  seth: { kind: 'unit', name: 'Seth', radius: 1.1, trains: ['sphinx'], unique: true, abilities: ['jetdesable', 'amonra', 'retourasgaard'], ability: 'tempete', faction: 'dieux', hotkey: 'S' },
  // Second rank (notice): two first-rank gods standing open it, or the one before it in its mythology (équilibreur 05/12:
  // Odin « Thor OU Apollon + Seth »). Odin's war aura gone for Athéna's Cri de guerre (Adrien 21/12, Q30/Q54).
  odin: { kind: 'unit', name: 'Odin', radius: 1.36, trains: ['nain', 'corbeau', 'drake'], unique: true, abilities: ['cridegueurre', 'jormungand', 'retourasgaard'], ability: 'foudre', requiresAny: { of: ['thor', 'apollon', 'seth'], count: 2 }, orRequires: ['thor'], faction: 'dieux', hotkey: 'O' },
  athena: { kind: 'unit', name: 'Athéna', radius: 1.2, trains: ['minotaure', 'elembase'], unique: true, abilities: ['chouette', 'tempetezeus', 'retourasgaard'], ability: 'levee', requiresAny: { of: ['thor', 'apollon', 'seth'], count: 2 }, orRequires: ['apollon'], faction: 'dieux', hotkey: 'H' },
  isis: { kind: 'unit', name: 'Isis', radius: 1.2, trains: ['sphinx', 'pretresse'], unique: true, abilities: ['soinsdivins', 'resurrection', 'amonra', 'retourasgaard'], requiresAny: { of: ['thor', 'apollon', 'seth'], count: 2 }, orRequires: ['seth'], faction: 'dieux', hotkey: 'I' },
  /** Odin's ravens: fast flying scouts, invisible, that see the invisible. */
  corbeau: { kind: 'unit', name: 'Corbeau', radius: 0.35, flying: true, beast: true, cloaked: true, passives: ['detecteurcorbeau'], faction: 'dieux', hotkey: 'C' },
  /** A slow flying beast, very hardy, breathing fire on an area; it turns into a Drake géant (équilibreur 05/12). */
  drake: { kind: 'unit', name: 'Jeune Drake', radius: 0.9, flying: true, beast: true, ability: 'mutationdrake', faction: 'dieux', hotkey: 'D' },
  /** A Jeune Drake out of its cocoon (équilibreur 05/12): hardier, a wider breath, carrying 6 of supply or one god. */
  drakegeant: { kind: 'unit', name: 'Drake géant', radius: 0.9, flying: true, beast: true, faction: 'dieux', hotkey: 'D' },
  /** A small shapeshifter (notice): fire form, which also shoots flyers; it changes form at will (Mutation), and two
   * merge into a Golem. */
  /** Notice: summoned « faible et chétive », then turned into one of the four forms (XC.doc 2008: its figures). */
  elembase: { kind: 'unit', name: 'Élémentaire', radius: 0.35, abilities: ['formefeu', 'formeeau', 'formeterre', 'formeair', 'fusion'], faction: 'dieux', hotkey: 'E' },
  elementaire: { kind: 'unit', name: 'Élémentaire de feu', radius: 0.45, abilities: ['formeeau', 'formeterre', 'formeair', 'fusion'], faction: 'dieux', hotkey: 'E' },
  /** Water form: an icy shot from afar; flies, shoots only what is on the ground (équilibreur 01/12). */
  elemeau: { kind: 'unit', name: 'Élémentaire d’eau', radius: 0.45, flying: true, abilities: ['formefeu', 'formeterre', 'formeair', 'fusion'], faction: 'dieux', hotkey: 'E' },
  /** Earth form: very slow, very hardy, blades against infantry. */
  elemterre: { kind: 'unit', name: 'Élémentaire de terre', radius: 0.5, abilities: ['formefeu', 'formeeau', 'formeair', 'fusion'], faction: 'dieux', hotkey: 'E' },
  /** Air form: flies, very fast, strikes flyers only. */
  elemair: { kind: 'unit', name: 'Élémentaire d’air', radius: 0.45, flying: true, abilities: ['formefeu', 'formeeau', 'formeterre', 'fusion'], faction: 'dieux', hotkey: 'E' },
  /** Two Élémentaires merged: siege artillery of solid ether, enormous range, poor against what moves. */
  golem: { kind: 'unit', name: 'Golem', radius: 0.9, faction: 'dieux', hotkey: 'G' },
  // Third rank (notice): two second-rank gods standing open it, or the two before it in its mythology (équilibreur 05/12:
  // Frigg « Thor + Odin OU 2 parmi Odin Athéna Isis »). Osiris's putrid aura is passive (rules.putride).
  /** Frigg ignores the ground (cliffs, water): she flies. */
  frigg: { kind: 'unit', name: 'Frigg', radius: 1.12, trains: ['nain', 'walkyrie'], unique: true, abilities: ['soumission', 'voile', 'jormungand', 'retourasgaard'], requiresAny: { of: ['odin', 'athena', 'isis'], count: 2 }, orRequires: ['thor', 'odin'], faction: 'dieux', hotkey: 'F' },
  hades: { kind: 'unit', name: 'Hadès', radius: 1.28, trains: ['minotaure', 'titan'], unique: true, abilities: ['rayonmort', 'voyage', 'tempetezeus', 'retourasgaard'], requiresAny: { of: ['odin', 'athena', 'isis'], count: 2 }, orRequires: ['apollon', 'athena'], faction: 'dieux', hotkey: 'D' },
  osiris: { kind: 'unit', name: 'Osiris', radius: 1.36, trains: ['sphinx', 'immortel'], unique: true, passives: ['retourvie'], abilities: ['amonra', 'retourasgaard'], ability: 'nuee', requiresAny: { of: ['odin', 'athena', 'isis'], count: 2 }, orRequires: ['seth', 'isis'], faction: 'dieux', hotkey: 'R' },
  /** Frigg's flying warrior: a double sword thrown from the air; vanishes a while. */
  walkyrie: { kind: 'unit', name: 'Walkyrie', radius: 0.45, flying: true, ability: 'camouflagewalkyrie', passives: ['chasseuse', 'pourfendeuse'], faction: 'dieux', hotkey: 'W' },
  /** Hadès's demigod: lightning from afar, razes buildings. */
  titan: { kind: 'unit', name: 'Titan', radius: 0.74, faction: 'dieux', hotkey: 'T' },
  /** Osiris's giant mummy: a melee beyond match, very slow, a toxic cloud round it (rules.putride, level 1). */
  immortel: { kind: 'unit', name: 'Immortel', radius: 0.58, faction: 'dieux', hotkey: 'I' },
  /** Hadès's Armée des enfers: ghosts that cannot be hurt, for a while. */
  fantome: { kind: 'unit', name: 'Fantôme', radius: 0.4, lifetime: 20, faction: 'dieux', hotkey: 'F' },
  /** Isis's priestess: heals, no attack; Dissipation. */
  pretresse: { kind: 'unit', name: 'Prêtresse', radius: 0.35, abilities: ['autosoin', 'dissipation'], faction: 'dieux', hotkey: 'E' },
  nain: { kind: 'unit', name: 'Nain', radius: 0.4, faction: 'dieux', hotkey: 'N' },
  minotaure: { kind: 'unit', name: 'Minotaure', radius: 0.4, faction: 'dieux', hotkey: 'M' },
  // Biological and armoured (BA); a heavy machine while turned to stone (équilibreur 2026-11-22).
  sphinx: { kind: 'unit', name: 'Sphinx', radius: 0.6, ability: 'statue', faction: 'dieux', hotkey: 'X' },
  // One per player again (équilibreur 05/12).
  asgaard: { kind: 'building', name: "Porte d'Asgaard", size: 4, unique: true, trains: ['thor', 'apollon', 'seth', 'odin', 'athena', 'isis', 'frigg', 'hades', 'osiris'], dropoff: true, warp: true, faction: 'dieux', hotkey: 'A' },
  // Notice: supply, and a melee blow at enemies that come too close; turns into a magic arrow tower.
  branche: { kind: 'building', name: "Branche d'Yggdrasill", size: 2, warp: true, morphs: ['protecteur'], ability: 'deraciner', faction: 'dieux', hotkey: 'B' },
  protecteur: { kind: 'building', name: 'Yggdrasill protecteur', size: 2, warp: true, morphOnly: true, morphs: ['furieux'], ability: 'deraciner', requiresAny: { of: ['thor', 'apollon', 'seth'], count: 2 }, faction: 'dieux', hotkey: 'P' },
  /** Hadès on the field: the Yggdrasill draws on the world tree, destruction and range « à peine concevables ». */
  furieux: { kind: 'building', name: 'Yggdrasill furieux', size: 2, warp: true, morphOnly: true, ability: 'deraciner', requiresAny: { of: ['hades'], count: 1 }, faction: 'dieux', hotkey: 'F' },
  /** Déracinement (notice): an Yggdrasill walking, any form; it cannot fight until it takes root again. */
  branchemob: { kind: 'unit', name: "Branche d'Yggdrasill (déracinée)", radius: 0.9, ability: 'enraciner', faction: 'dieux', hotkey: 'B' },
  protecteurmob: { kind: 'unit', name: 'Yggdrasill protecteur (déraciné)', radius: 0.9, ability: 'enraciner', faction: 'dieux', hotkey: 'P' },
  furieuxmob: { kind: 'unit', name: 'Yggdrasill furieux (déraciné)', radius: 0.9, ability: 'enraciner', faction: 'dieux', hotkey: 'F' },
  /** Osiris's Fontaine d'eau du Nil: the living allies round it heal fast (rules.fontaine). */
  fontaine: { kind: 'building', name: 'Fontaine du Nil', size: 2, warp: true, requires: { osiris: 1 }, faction: 'dieux', hotkey: 'F' },
  /** Gaïa's Temple primordial (unique): charges the ultimate spells (MYTHS). */
  primordial: { kind: 'building', name: 'Temple primordial', size: 4, warp: true, unique: true, faction: 'dieux', hotkey: 'R' },
  /** Avatar of Jörmungand (ultimate): a giant serpent for a while; eats the dead to heal. */
  jormungandr: { kind: 'unit', name: 'Avatar de Jörmungand', radius: 1.2, lifetime: 30, faction: 'dieux', hotkey: 'J' },
  /** Frigg's Artefacterie (unique): the gods buy improvements wherever they are (ARTEFACTS). */
  artefacterie: { kind: 'building', name: 'Artefacterie', size: 3, warp: true, requires: { frigg: 1 }, abilities: ARTEFACTS, faction: 'dieux', hotkey: 'T' },
  antre: { kind: 'building', name: 'Antre', size: 4, dropoff: true, warp: true, passives: ['bienfaitsexpansion'], faction: 'dieux', hotkey: 'N' },
  // Balance designer 2026-11-22: 4 Esprits inside to run, a quarter of the yield each.
  puitsdivin: { kind: 'building', name: 'Puits', size: 3, warp: true, bunker: 4, faction: 'dieux', hotkey: 'P' },
  temple: {
    kind: 'building', name: 'Temple de vénération', size: 3, warp: true, requiresAny: { of: ['thor', 'seth', 'apollon'], count: 1 }, faction: 'dieux', hotkey: 'V',
    researches: ['dmelee1', 'dmelee2', 'dmelee3', 'dranged1', 'dranged2', 'dranged3', 'darmor1', 'darmor2', 'darmor3', 'celerite', 'offrandes', 'coupuissant', 'peauroc', 'prescience', 'auraputride', 'deracinement'],
  },
  ...upgrades('melee', 'Attaque corps à corps', 'C', undefined, 'dieux', 3, 'dmelee'),
  ...upgrades('ranged', 'Attaque à distance', 'D', undefined, 'dieux', 3, 'dranged'),
  ...upgrades('armor', 'Amélioration armure', 'A', undefined, 'dieux', 3, 'darmor'),
  celerite: research('Célérité naine', 'N', 'Les Nains bondissent sur un ennemi proche et le frappent dès l\'impact, en plus de leurs attaques.', undefined, 'dieux'),
  // The rest of the Temple de vénération's research (notice); XC.doc: the god of the mythology needed.
  coupuissant: { ...research('Minotaure Roi', 'U', 'Minotaures : infanterie lourde, et une attaque plus forte.', undefined, 'dieux'), requiresAny: { of: ['apollon', 'athena', 'hades'], count: 1 } },
  peauroc: { ...research('Forme de statue', 'R', 'Sphinx : Forme de statue, immobile et tirant moins vite mais plus loin, dans un angle de 110° devant lui, très blindé et qui se répare.', undefined, 'dieux'), requiresAny: { of: ['seth', 'isis', 'osiris'], count: 1 } },
  prescience: research("Prescience d'Yggdrasill", 'Y', 'Les Yggdrasill détectent les unités camouflées.', undefined, 'dieux'),
  deracinement: research('Déracinement', 'E', 'Les Yggdrasill peuvent se déraciner et marcher ; ils ne combattent qu’une fois enracinés.', undefined, 'dieux'),
  auraputride: research('Aura putride', 'I', 'Immortels : +100 PV, plus rapides, et une aura qui ronge les ennemis vivants au corps à corps.', { osiris: 1 }, 'dieux'),
  offrandes: research('Offrandes', 'O', `Chaque dieu ne prend plus que ${BALANCE.rules.upgrades.offrandes} de ravitaillement.`, undefined, 'dieux'),
  // Artefacterie (notice, Frigg): a god gets 2 improvements at most, never the same twice (équilibreur 05/12).
  artforce: research('Force', 'G', 'Le dieu frappe plus fort.', { artefacterie: 1 }, 'dieux'),
  artresistance: research('Résistance', 'J', 'Le dieu gagne de l’armure.', { artefacterie: 1 }, 'dieux'),
  artagilite: research('Agilité', 'K', 'Le dieu frappe plus vite.', { artefacterie: 1 }, 'dieux'),
  artvitesse: research('Vitesse', 'Q', 'Le dieu se déplace plus vite.', { artefacterie: 1 }, 'dieux'),
  artintelligence: research('Intelligence', 'I', 'Le dieu regagne plus vite son énergie.', { artefacterie: 1 }, 'dieux'),
  artendurance: research('Endurance', 'E', 'Le dieu gagne des points de vie.', { artefacterie: 1 }, 'dieux'),
  artperception: research('Perception', 'P', 'Le dieu voit plus loin et détecte.', { artefacterie: 1 }, 'dieux'),
  artpuissance: research('Puissance', 'U', 'Les coups du dieu frappent en zone.', { artefacterie: 1 }, 'dieux'),
  // A god's next level, queued at the god itself; its price and time are the god's own (UnitDef.levels).
  niveau: research('Niveau divin', 'L', 'Le dieu monte d’un niveau : vie, armure, dégâts et vitesse ; il invoque et bâtit plus vite.', undefined, 'dieux'),

  minerai: { kind: 'resource', name: 'Champ de minerai', size: 1 },
  // 7500 of energy in a well (équilibreur 24/11), then dry.
  puits: { kind: 'resource', name: 'Puits énergétique', size: 3 },
};

/** The three levels of a Forge line (costs and times in balance.json); `base`: buildings the line needs from level 1. */
function upgrades(line: UpgradeLine, name: string, hotkey: string, base?: Record<string, number>, faction: Faction = 'humains', levels = 3, key = line, effect?: string): Record<string, object> {
  const out: Record<string, object> = {};
  const steps = faction === 'humains' ? UPGRADE_REQUIRES : [undefined, undefined, undefined];
  for (let i = 0; i < levels; i++) out[`${key}${i + 1}`] = { kind: 'upgrade', name: `${name} ${i + 1}`, effect, line, level: i + 1, requires: { ...base, ...steps[i] }, faction, hotkey };
  return out;
}

/** A one-off research: a line of its own, with one level. */
function research(name: string, hotkey: string, effect: string, requires?: Record<string, number>, faction: Faction = 'humains'): object {
  return { kind: 'upgrade', name, effect, line: '', level: 1, requires, faction, hotkey };
}

/** A Z socle research's next level (Z.doc): the socle may evolve into this tier in the field. Named « Socle du … » so a
 * research never reads as the unit it unlocks (« Requiert : Quadripode » on the Quadripode's own button). */
function tier(line: string, socle: string, level: number, hotkey: string): object {
  const of = socle === 'Barge' ? 'de la ' : /^[AEIOUH]/.test(socle) ? "de l'" : 'du ';
  return { kind: 'upgrade', name: `Socle ${of}${socle} T${level}`, effect: `Les ${socle}s peuvent évoluer en T${level} sur le terrain.`, line, level, faction: 'z', hotkey };
}

/** An Isdaris extension (notice): built onto one major building of `host`'s type, its own; unlocks units, research or a power there. */
function extension(name: string, hotkey: string, effect: string, host: string, module?: UpgradeDef['module']): object {
  return { ...research(`Extension : ${name}`, hotkey, effect, undefined, 'isdaris'), host, module };
}
/** An Isdaris research (notice). */
function isd(name: string, hotkey: string, effect: string, requires?: Record<string, number>): object {
  return research(name, hotkey, effect, requires, 'isdaris');
}

/** Z support kits (Centre K, Z.doc), as bits of an entity's `support`. */
export const KIT = { detection: 1, invisibilite: 2, reparateur: 4, patte: 8 } as const;

/** A Z socle's next tier: what evolving costs and takes, and its new hit points, armour and speed. */
export interface TierStats {
  cost: Cost;
  buildTime: number;
  hp: number;
  armor: number;
  speed: number;
  /** Sight, when the tier changes it (the Barge T2, équilibreur 05/12: +1). */
  sight?: number;
  /** Target class, when the tier changes it (the Hexapode N3 and the Barge N2 are MM, Adrien 25/12). */
  cls?: DamageClass;
}

/** Z weapons (Z.doc), chosen for a socle when it is built, in place of its machine gun: stats and cost in balance.json. */
interface WeaponDef {
  name: string;
  hotkey: string;
  /** At level 1 (the weakest socle): what the AI and the cards go by; none for the Réparateur and the Accumulateur. */
  attack?: Attack;
  /** Z Réparateur (équilibreur 05/12): hp a second it gives back to machines and buildings, within what range and to
   * how many at once, by the level of its socle (1 to 5), for no energy: range 4 then +1; beams of 4, 4, 8, 8, 12 hp/s, 1, 2, 2, 3, 3 of
   * them (Adrien 27/12). */
  heal?: number[];
  healRange?: number[];
  healTargets?: number[];
  /** Only ground socles take it (Canon X-04). */
  ground?: boolean;
  /** Z Accumulateur (Z.doc): the energy the weapon gives its socle, by level, and regained a second. */
  mana?: { max: number[]; regen: number };
  cost: Cost;
  /** Research needed first. */
  research?: string;
}
interface WeaponStats {
  /** Level 1's damage against each class (BL, BA, M, MM, S); the socle's higher levels follow `socleLevel`. */
  vs?: number[];
  /** How many socle levels the weapon has (4, the Laser lourd 5). */
  maxLevel?: number;
  /** At level 1: each level above adds 10 % of it (socleRange), unless it has its own table. */
  range: number;
  /** Range by level, its own (équilibreur 06/12: Lance-roquettes, Laser lourd, Canon X-04 keep theirs). */
  ranges?: number[];
  cooldown: number;
  air?: boolean;
  /** Reaches flyers from a flying socle only (Adrien 27/12: Jet sonique, Laser lourd), the ground from any. */
  airAloft?: boolean;
  splash?: number;
  /** Jet sonique: its band's width at level 1. */
  line?: number;
  flame?: boolean;
  /** Lance-flammes: its zone's radius at level 1, as much again each level above (Adrien 27/12, Q108 B). */
  burst?: number;
  targets?: number;
  spell?: string;
  selfHit?: boolean;
  /** No target nearer than this (Canon X-04, Adrien 20/12). */
  minRange?: number;
  heal?: number[];
  healRange?: number[];
  healTargets?: number[];
  mana?: { max: number[]; regen: number };
  cost: Cost;
}
const WEAPON_STATS = BALANCE.weapons as unknown as Record<string, WeaponStats>;
/** Équilibreur 01/12: each Z socle level above 1 adds 10 % of the level-1 damage, truncated, at least 1 (66: +6). */
export const socleLevel = (base: number, level: number) => base + (level - 1) * (base > 0 ? Math.max(1, Math.trunc(base / 10)) : 0);
/** Équilibreur 05/12: each socle level above 1 adds 10 % of the level-1 range (4, 4.4, 4.8, 5.2, 5.6), up to level 5. */
const socleRange = (base: number, level: number) => Math.round(base * (100 + (Math.min(5, Math.max(1, level)) - 1) * BALANCE.rules.z.socleRangePct)) / 100;
/** A level of a table, the table's last step repeated past its end (équilibreur 06/12: a 4-level weapon's level 5 adds
 * what its level 4 added to its level 3). */
const extend = (table: number[], level: number) => {
  const n = table.length;
  return level <= n ? table[level - 1] : table[n - 1] + (level - n) * (n > 1 ? table[n - 1] - table[n - 2] : 0);
};
/** A Z weapon at a level (1 to 5: the socle's), with its damage against each class and its range. Damage grows by the
 * same step every level, the fifth too (équilibreur 06/12). `aloft`: on a flying socle. */
export function weaponAt(key: string, level: number, aloft = false): Attack | undefined {
  const w = WEAPON_STATS[key];
  if (!w.vs) return undefined;
  const l = Math.min(5, Math.max(1, level));
  const vs = w.vs.map((d) => socleLevel(d, l));
  const a: Attack = { damage: vs[0], vs, range: w.ranges ? extend(w.ranges, l) : socleRange(w.range, l), cooldown: w.cooldown };
  const air = w.airAloft ? aloft : w.air;
  if (air !== undefined) a.air = air;
  if (w.splash) a.splash = w.splash;
  if (w.line) a.line = Math.round((w.line + (Math.min(5, Math.max(1, level)) - 1) * BALANCE.rules.z.jetWidthPerLevel) * 100) / 100;
  if (w.flame) a.flame = true;
  // From the air a tile further, at every level (Adrien 30/12).
  if (w.flame && aloft) a.range += BALANCE.rules.z.flameAloft;
  if (w.burst) a.burst = w.burst * l;
  if (w.targets) a.targets = w.targets;
  if (w.spell) a.spell = w.spell;
  if (w.selfHit) a.selfHit = true;
  if (w.minRange) a.minRange = w.minRange;
  return a;
}
const weaponDef = (key: string, name: string, hotkey: string, research?: string, ground?: boolean): WeaponDef => ({
  name, hotkey, research, ground, attack: weaponAt(key, 1), cost: WEAPON_STATS[key].cost, heal: WEAPON_STATS[key].heal, healRange: WEAPON_STATS[key].healRange, healTargets: WEAPON_STATS[key].healTargets, mana: WEAPON_STATS[key].mana,
});
export const WEAPONS: Record<string, WeaponDef> = {
  laser: weaponDef('laser', 'Laser', 'L', 'laser'),
  flammes: weaponDef('flammes', 'Lance-flammes', 'F', 'lanceflammes'),
  roquettes: weaponDef('roquettes', 'Lance-roquettes', 'R', 'lanceroquettes'),
  dechiqueteur: weaponDef('dechiqueteur', 'Déchiqueteur', 'D', 'rdechiqueteur'),
  jetsonique: weaponDef('jetsonique', 'Jet sonique', 'J', 'rjetsonique'),
  laserlourd: weaponDef('laserlourd', 'Laser lourd', 'H', 'rlaserlourd'),
  arc: weaponDef('arc', 'Arc électrique', 'A', 'rarc'),
  canonx04: weaponDef('canonx04', 'Canon X-04', 'X', 'rcanonx04', true),
  reparateur: weaponDef('reparateur', 'Réparateur', 'P', 'rreparateur'),
  accumulateur: weaponDef('accumulateur', 'Accumulateur', 'C', 'raccumulateur'),
};
/** Z weapons that bring abilities rather than an attack (Accumulateur, Z.doc). */
export const WEAPON_ABILITIES: Record<string, string[]> = { accumulateur: ['decharge', 'gel', 'vacarme', 'cone', 'gravite'] };

const STATS: Record<string, object> = BALANCE.units;
export const DEFS = Object.fromEntries(
  Object.entries(BASE).map(([type, d]) => [type, { ...d, ...STATS[type], ...((d as { line?: string }).line === '' ? { line: type } : {}) }]),
) as Record<string, Def>;
// Équilibreur 22/11 (proposition 1, provisional): the Pod's creep of 2, counted from its edge (from its centre then: 2
// plus half its size) or, `fromEdge` false, from its centre.
// Équilibreur 23/11 and 24/11: every living unit heals slowly by itself (Humains and Dieux 0.5 hp a second, the Golem
// excepted; the Isdaris 1 every 8 s), unless its own rate is set (the Créature: the Humains' rate).
for (const [type, d] of Object.entries(DEFS)) {
  const R = BALANCE.rules.bioRegen as Record<string, number | string[]>;
  const u = d as UnitDef;
  if (d.kind === 'unit' && !u.mechanical && u.regen === undefined && typeof R[u.faction] === 'number' && !(R.not as string[]).includes(type)) u.regen = R[u.faction] as number;
}
/** The modules a building's extensions raise beside it, by the building's type: [extension, module, tiles from its first tile]. */
export const MODULES: Record<string, [string, string, [number, number]][]> = {};
// Each module has its own hit points and shield (balance.json, balance designer, point 320) and its host's class,
// armour and sight.
// The extension's research pays for the module and sets its construction time.
for (const [ext, d] of Object.entries(DEFS)) {
  const up = d as UpgradeDef;
  if (d.kind !== 'upgrade' || !up.module || !up.host) continue;
  const host = DEFS[up.host] as BuildingDef;
  Object.assign(DEFS[up.module.type], { cls: host.cls, armor: host.armor, sight: host.sight, supply: 0, cost: { minerals: 0, energy: 0 }, buildTime: up.buildTime });
  (MODULES[up.host] ??= []).push([ext, up.module.type, up.module.at]);
}
/** Whether a building leaves the tile (dx, dy) of its square to one of its modules (the Trône's three corners, Adrien 28/12,
 * Q123 A): open ground until that module rises. */
export const leavesTile = (type: string, dx: number, dy: number): boolean =>
  !!MODULES[type]?.some(([, m, [x, y]]) => dx >= x && dy >= y && dx < x + (DEFS[m] as BuildingDef).size && dy < y + depthOf(DEFS[m] as BuildingDef));
// Équilibreur 05/12: the Pod's add-ons spread their own creep too, 1 tile from their edge.
for (const t of ['pod', 'plateforme', 'tourelle']) (DEFS[t] as BuildingDef).power = BALANCE.rules.z.podCreep.radius + (BALANCE.rules.z.podCreep.fromEdge ? (DEFS[t] as BuildingDef).size / 2 : 0);
/** Minotaure Roi (équilibreur 01/12): the Minotaure once researched, heavy infantry, more hit points, a harder blow. */
export const MINOTAURE_ROI: UnitDef = (() => {
  const d = DEFS.minotaure as UnitDef;
  const K = BALANCE.rules.upgrades.minotaureRoi;
  return { ...d, cls: 'BA', hp: d.hp + K.hp, attack: { ...d.attack!, damage: K.vs[0], vs: K.vs } };
})();

/** What a unit costs with its weapon (Z socles), or alone. */
export function withKit(def: { cost: Cost }, weapon?: string): Cost {
  const kit = weapon ? WEAPONS[weapon]?.cost : undefined;
  return kit ? { minerals: def.cost.minerals + kit.minerals, energy: def.cost.energy + kit.energy } : def.cost;
}

/** Types drawn with another's model and icon until they get their own (render only). */

/** Names a map saved before may still forbid, and today's: the Cercle d'énergie's two levels made one (backlog 521); the
 * Pod supérieur, once a research, the building a Pod grows into (Adrien's mail of 30/12). */
const RENAMED = new Map<unknown, string>([['cercle1', 'cercle'], ['cercle2', 'cercle'], ['podsuperieur', 'podsup']]);
/** Z researches gone with Adrien's mail of 30/12: known still, for the maps that name them, but offered by the editor no more. */
export const RETIRED = new Set(['zproxi1', 'zproxi2', 'zproxi3', 'deploiement', 'podsuperieur', 'optimisationp']);
export const typeNow = <T>(type: T): T | string => RENAMED.get(type) ?? type;
/** A map's forbidden list under today's names; two old names made one count once. */
export function typesNow<T>(types: readonly T[]): (T | string)[] {
  const now = types.map(typeNow);
  return types.some((t) => RENAMED.has(t)) ? now.filter((t, i) => ![...RENAMED.values()].includes(t as string) || now.indexOf(t) === i) : now;
}

/** The main buildings (the balancer, 2026-11-22: 4x4, not within 3 tiles of a mineral field), their in-place growths
 * too; on the map, each in the 5x5 slot the maps keep for it, at the corner farthest from the minerals. */
/** Bac à sable: what can be placed as an inert enemy. No mine nor drone set on the ground (it would go off), no module
 * (it goes with its host), nothing a spell sets for a while. */
export const placedInert = (type: string): boolean => {
  const d = Object.hasOwn(DEFS, type) ? DEFS[type] : undefined;
  return d?.kind === 'unit' ? d.speed > 0 : d?.kind === 'building' && !d.moduleOf && !['portetemporelle', 'balisecreep', 'vacarme'].includes(type);
};
export const HQ_TYPES = ['conseil', 'grandconseil', 'obelisque', 'intelligence', 'supreme', 'asgaard'];
// Équilibreur 03/12: no harvesting building within 4 tiles of a mineral field (3 before, 22/11), as the starts stand.
export const HQ_MINERAL_GAP = 4;

export const LOOKS: Record<string, string> = { elembase: 'elementaire', fantome: 'esprit', furieux: 'protecteur', branchemob: 'branche', protecteurmob: 'protecteur', furieuxmob: 'protecteur', orbemob: 'orbe', casernevolante: 'caserne', casernevol: 'casernevolante', minealchimique: 'minechimique', grandconseil: 'conseil', conseilitinerant: 'grandconseil', grandealchimisterie: 'alchimisterie', hautsfourneaux: 'metallurgie', cadavre: 'serf', supreme: 'intelligence', podsup: 'pod', drakegeant: 'drake', balisecreep: 'vacarme' };
/** Types with a model of their own but no icon yet: the icon of the type they looked like before (the Transporteur, point 412; the Porte temporelle, point 415). */
export const ICON_LOOKS: Record<string, string> = { transporteur: 'voyageur', portetemporelle: 'emetteur', balisecreep: 'vacarme' };
/** Size of those stand-in models against the original's. */
// belluaire 1.3 and elembase 0.7 were never applied before the fix of 05/12 (setScalar): left out, their size kept
export const LOOK_SCALE: Record<string, number> = {
  // drawn by its might, 1.77 high, under the Allosaure's 1.99 (the user, 06/12)
  ankylosaure: 1.08, creaturium: 1.3, furieux: 1.2,
  // the three middle Dieux troops in the order of their might, under the gods, over the base units (the user, 06/12):
  // drawn 2.7, 2.3 and 1.85 high; their sim radius cut with them (Titan 0.9 to 0.83, Immortel 0.8 to 0.64), the Minotaure's
  // to 0.45 only, as the Belluaire of its height (0.35 would have been under a Nain's); its sole size (0.85 of 01/12 never applied)
  // Équilibreur 05/12, taken by the user 06/12: the Minotaure much smaller, of the Sphinx's size (drawn 1.6, the Sphinx
  // 1.73), the Immortel a little smaller (2.1), the Titan less bulky (2.4); their radius cut in proportion (0.4, 0.58, 0.74).
  titan: 0.82, immortel: 0.73, minotaure: 0.51,
  // The Drake géant: the Jeune Drake's model and flight at twice its size, its howdah on its back (render/units.ts drakeRide;
  // the user 07/12: « agrandir le modèle actuel, qui a un beau vol, et ajouter les ornements »).
  drakegeant: 2,
  // the Assimilateur drawn 2.02 wide on its 3 tiles, under its 2.8-wide neighbours (Centre de recherche, d'armement):
  // brought to their width (the user, 09/12: « il est trop petit »), its footprint unchanged
  assimilateur: 1.4,
  // Adrien 22/12 (backlog 548): « il faut le grossir, d'au moins 50% », a vehicle that carries others; its sim radius unchanged
  transporteur: 1.5,
  conseil: COUNCIL_SCALE, grandconseil: COUNCIL_SCALE, conseilitinerant: COUNCIL_SCALE };

/** Altitude of flying units above the ground, in tiles (render only). */
export const FLY_HEIGHT = 2.2;

/** A god of the Dieux (their heroes): one per player, with its levels. Not their summoned units. */
export function isGod(def: unknown): boolean {
  const d = def as UnitDef | undefined;
  return !!d && d.kind === 'unit' && !!d.unique && d.faction === 'dieux' && !!d.levels;
}

/** Minerals carried per worker trip, and mining time per trip. */
export const HARVEST = BALANCE.rules.harvest;
export const START = BALANCE.rules.start;

/** What each faction starts with and builds; the AI and the HUD read their roles from here. */
export interface FactionDef {
  name: string;
  worker: string;
  hq: string;
  supply: string;
  barracks: string;
  extractor: string;
  /** Upgrade building, detector building and defensive building, if any. */
  forge?: string;
  detector?: string;
  defense?: string;
  /** Power-field building (Isdaris), if any. */
  pylon?: string;
  /** Dieux: the unit that places buildings (else the workers), the one that summons the workers (else the hq),
   * units given at the start besides the workers, and the cheap drop-off the AI expands with (else the hq). */
  builder?: string;
  workerFrom?: string;
  start?: string[];
  outpost?: string;
  /** Dieux: the gods, summoned at the hq; they produce the army. */
  gods?: string[];
  /** Second production building, for its heavier units, if any. */
  tech?: string;
  /** Buildings in the build menu, in order. */
  buildable: string[];
  /** Those of them in the advanced build menu (tech buildings), in that menu's order. */
  advanced: string[];
  /** How many of them the advanced menu's first row holds, when it is not full (the classic console's four). */
  advancedRow?: number;
  /** Army composition for the AI: [unit, weight]; units costing energy are only made when affordable. */
  army: [string, number][];
}

export const FACTIONS: Record<Faction, FactionDef> = {
  humains: {
    name: 'Humains', worker: 'serf', hq: 'conseil', supply: 'grenier', barracks: 'caserne', extractor: 'mine',
    forge: 'forge', detector: 'tour', tech: 'creaturium',
    buildable: ['conseil', 'grenier', 'caserne', 'mine', 'fortin', 'tour', 'marche', 'forge', 'metallurgie', 'alchimisterie', 'creaturium'],
    // Adrien, mail of 29/12: Forge, Alchimisterie and Marché on the first row, Créaturium and Métallurgie on the second.
    advanced: ['forge', 'alchimisterie', 'marche', 'creaturium', 'metallurgie'],
    advancedRow: 3,
    army: Object.entries(BALANCE.ai.army.humains),
  },
  isdaris: {
    name: 'Isdaris', worker: 'moissonneur', hq: 'obelisque', supply: 'reservepsy', barracks: 'portail', extractor: 'recepteur', pylon: 'emetteur', defense: 'orbe', detector: 'orbe', tech: 'nanoassembleur',
    buildable: ['obelisque', 'emetteur', 'reservepsy', 'portail', 'recepteur', 'orbe', 'nanoassembleur', 'orbecommandement', 'trone'],
    advanced: ['nanoassembleur', 'orbecommandement', 'trone'],
    army: Object.entries(BALANCE.ai.army.isdaris),
  },
  z: {
    name: 'Z', worker: 'drone', hq: 'intelligence', supply: 'pod', barracks: 'plateforme', extractor: 'assimilateur',
    forge: 'centrerecherche', defense: 'tourelle',
    buildable: ['intelligence', 'pod', 'assimilateur', 'centresocles', 'armement', 'centrerecherche', 'nid', 'optimisation'],
    advanced: ['centresocles', 'armement', 'centrerecherche', 'nid', 'optimisation'],
    army: Object.entries(BALANCE.ai.army.z),
  },
  dieux: {
    name: 'Dieux', worker: 'esprit', hq: 'asgaard', supply: 'branche', barracks: 'asgaard', extractor: 'puitsdivin',
    forge: 'temple', defense: 'branche', builder: 'gaia', workerFrom: 'gaia', start: ['gaia'], outpost: 'antre', gods: ['thor', 'apollon', 'seth', 'odin', 'athena', 'isis', 'frigg', 'hades', 'osiris'],
    buildable: ['asgaard', 'branche', 'antre', 'puitsdivin', 'temple', 'fontaine', 'primordial', 'artefacterie'],
    // Équilibreur 2026-11-22: no « advanced » list for the Dieux, Gaïa's buildings in one.
    advanced: [],
    army: Object.entries(BALANCE.ai.army.dieux),
  },
};
