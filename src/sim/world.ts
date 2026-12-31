import BALANCE from '../balance.json';
import { type Block, airBlocks, airExit } from './airway';
import { ABILITIES, type BuildingDef, type Cost, DEFS, type Def, depthOf, type Faction, FACTIONS, halfOf, leavesTile, REHOOK_HOSTS, MODULES, MYTHS, type Mythology, OBSERVATION, spell, KIT, type UnitDef, type UpgradeDef, type UpgradeLine, weaponAt, withKit } from '../data';
import type { GameMap } from '../map';
import { FP, GAME_SPEED, TICK_RATE, dist, idiv, speedPerTick, ticks, tileOf, toFp } from './fixed';
import { Grid } from './grid';
import type { Scenario } from './scenario';
import * as commands from './commands';
import * as economy from './economy';
import * as movement from './movement';
import * as buildings from './buildings';
import * as combat from './combat';
import * as abilities from './abilities';
import { Vision } from './vision';


/** What each building turned into came from (morphs: Alchimisterie → Grande Alchimisterie…). */
const MORPHED_FROM: Record<string, string> = Object.fromEntries(
  Object.entries(DEFS).flatMap(([k, d]) => ((d as BuildingDef).morphs ?? []).map((m) => [m, k])),
);
// The floating Orbe plasma is still an Orbe plasma in the tree (équilibreur 26/11).
MORPHED_FROM.orbemob = 'orbe';

/** The original form shared by buildings in a production selection (point 356). */
export function baseBuildingType(type: string): string {
  while (MORPHED_FROM[type]) type = MORPHED_FROM[type];
  return type;
}

/** `oid`: the order's number among its unit's, given by the simulation as it is set or queued (setOrder): `unqueue` names it. */
export type Order = (
  /** `via`, `out` (équilibreur 05/12): through two linked Portails, in by the first, out by the second (setOrder). */
  | { kind: 'move'; x: number; y: number; arrive: number; via?: number; out?: number }
  /** `skip`: fields this trip gave up on, no way into them, since tick `skipped` (economy.ts gather). */
  | { kind: 'gather'; target: number; phase: 'go' | 'mine' | 'return'; timer: number; skip?: number[]; skipped?: number; home?: number; fallback?: boolean; waits?: boolean }
  | { kind: 'build'; type: string; tx: number; ty: number }
  | { kind: 'construct'; target: number }
  /** Z drone (Z.doc): repairs an own machine or building, paying as it goes; `owed` in thousandths of a resource. */
  | { kind: 'repair'; target: number; owedM: number; owedE: number }
  /** `auto`: picked by the unit itself; it gives up beyond its leash point (lx, ly). */
  | { kind: 'attack'; target: number; auto: boolean; lx: number; ly: number }
  /** `back`: a patrol, which turns round at (x, y) and heads back there, for ever. */
  | { kind: 'attackMove'; x: number; y: number; target: number; back?: [number, number]; via?: number; out?: number }
  | { kind: 'heal'; target: number; auto?: boolean }
  /** Keeps up with a friendly unit wherever it goes; (lx, ly) is where it was last, to go to if it is lost. */
  | { kind: 'follow'; target: number; lx: number; ly: number }
  /** Walk into a bunker (Fortin) and take cover there. */
  | { kind: 'enter'; target: number }
  /** Walk within range of (x, y), then use an aimed ability there; `target`, the thing it aims at (Couloir: the Espion). */
  | { kind: 'cast'; ability: string; x: number; y: number; target?: number }
) & { oid?: number };

/** Flying units go straight over cliffs and buildings. */
/** Held by an Impulsion magnétique alone (équilibreur 05/12): it takes orders, for once it is free. */
export const jolted = (e: Entity, tick: number): boolean => e.held > 0 && tick + e.held <= e.jolt;
export const flies = (e: Entity): boolean => !!(e.def as UnitDef).flying || e.airborne;
/** Moves over cliffs, water and buildings: the flyers, and the units that hover but are hit as ground units. */
export const soars = (e: Entity): boolean => flies(e) || !!(e.def as UnitDef).hover;
/**
 * A building ability's cooldown left, in ticks: the Canon IEM and the Bouclier de plasma keep their own, apart from the
 * building's other ability; the Trône's powers each their own too (équilibreur 28/11), till the tick in `spellCd`. The
 * Refuge never rests, whatever the Caserne volante's landing sets.
 */
export const cdOf = (b: Entity, name: string, tick: number): number =>
  name === 'canoniem' ? b.iemCd : name === 'bouclierplasma' ? b.plasmaCd : name === 'lierportail' ? (b.portalLink ? 1 : 0) : name === 'transfertgroupe' || name === 'refuge' ? 0 : b.type === 'trone' ? Math.max(0, (b.spellCd[name] ?? 0) - tick) : b.abilityCd;
/** Workers that repair, by type: hp a second, share of the worth a full repair costs, machines as well as buildings. */
/** `only`: the types it repairs (équilibreur 05/12: the Robots moissonneurs mend each other; the Transporteur too, Adrien 21/12, Q62). */
export const REPAIR: Record<string, { hp: number; percent: number; units: boolean; only?: string[] }> = { ...BALANCE.rules.repair, moissonneur: BALANCE.rules.repairMoissonneur };
/** Can a worker of this type repair that (own, finished, wounded) thing? */
export const repairs = (type: string, t: Entity): boolean => {
  const R = REPAIR[type];
  if (!R) return false;
  if (R.only) return R.only.includes(t.type);
  return t.def.kind === 'building' || (R.units && !!(t.def as UnitDef).mechanical);
};

export interface Entity {
  id: number;
  owner: number;
  type: string;
  def: Def;
  /** Centre (fixed-point), and centre at the previous tick for render interpolation. */
  x: number;
  y: number;
  px: number;
  py: number;
  radius: number;
  speed: number;
  /** Orders given with shift, to carry out one after the other once the current one is done. */
  next: Order[];
  /** Units with inertia (UnitDef.accel): current speed per tick, and the last tick it moved. */
  vel: number;
  movedTick: number;
  hp: number;
  maxHp: number;
  order: Order | null;
  /** Point the current path leads to, and remaining waypoints as [x0, y0, x1, y1, ...]. */
  goal: { x: number; y: number } | null;
  path: number[];
  blockedTicks: number;
  /** Along a path: its length and the nearest the unit came to its waypoint, and the steps since it last got nearer (follow). */
  wn: number;
  wd: number;
  still: number;
  /** Ticks it has waited its turn to plan a way (movement.ts goTo); a new order does not start the count again. */
  waited: number;
  /** The grid's state (Grid.changes) its way was planned on (movement.ts plan). */
  wayAt: number;
  /** Its way was planned by a chase (combat.ts chase): to a foe or a patient, not to its order's point. */
  chases: boolean;
  /** The side it goes round a body that is not pushed: 1 on the left of the way from the body to it, -1 the right, 0 none yet (movement.ts roundBody). */
  side: number;
  /** Ticks in a row it went round such a body and hardly moved over the tick: at a few, the other side; below 0, ticks left before it counts (movement.ts separate). */
  sideStall: number;
  /** The tick before which it plans no detour round a body that is not pushed (movement.ts detour). */
  detourAt: number;
  /** The body not pushed it squeezes by, no room round it on the other side (between it and a cliff), or 0: kept while it goes round that body (movement.ts roundBody). */
  squeeze: number;
  /** The body not pushed its side (above) was chosen for, or 0: another body, chosen afresh (movement.ts roundBody). */
  round: number;
  /** Allies standing in its way pushed aside till then, one found to bar its walk outright (movement.ts separate, point 367). */
  barredUntil: number;
  /** Until this tick it stands and is pushed back by the allies it met head-on, no room for both (pushApart, point 759). */
  giveWay: number;
  /** The tick its order is dropped at, no way left past allies told to hold, or 0 (movement.ts separate, Q118). */
  dropAt: number;
  /** The ally told to hold, or the foe (Q127), that bars its order (dropAt), kept once dropped till its next one, or 0 (movement.ts separate, Q121). */
  barrier: number;
  /** The bunker (Fortin) this unit shelters in, or 0; its own id: Osiris getting up again (Retour à la vie), out of all reach. */
  inside: number;
  /** A target found out of reach (under a cliff, say), left alone until `ignoreUntil`. */
  ignore: number;
  ignoreUntil: number;
  /** A foe given up out of view behind a wall on an attack-move (combat.ts fight, point 364), until `behindUntil`. */
  behind: number;
  behindUntil: number;
  /** No new fight picked on the way until this tick (after giving up on an unreachable target). */
  calmUntil: number;
  /** Ticks spent at the end of its path without being able to strike its target. */
  shortTicks: number;
  /** Replans in a row that went nowhere; build orders give up after a few. */
  stuck: number;
  /** Buildings: top-left tile, ticks of construction left (0 = complete), training queue. */
  tx: number;
  ty: number;
  buildLeft: number;
  queue: string[];
  /** Z Gel électronique: ticks a building stays frozen (no attack, no production, unhurt); a unit by a Balise de
   * vacarme, unable to attack. */
  frozen: number;
  /** Z Accumulateur: ticks its Cône de protection lasts. */
  cone: number;
  /** Z socle: support kits fitted by the Centre K (bits of KIT). */
  support: number;
  /** Z Centre K: ticks before the Canon IEM fires again. */
  iemCd: number;
  /** Taken over by a Canon IEM: the Centre K holding it, its true owner, and ticks left. */
  seizedBy: number;
  seizedFrom: number;
  seizedLeft: number;
  /** Z socle: its tier (1 to 3, Z.doc), and ticks left while it evolves into the next, standing still. */
  tier: number;
  evolving: number;
  /** Z add-on (Plate-forme, Tourelle): the Pod that raised it, or 0. */
  host: number;
  /** Z Plate-forme: the weapon chosen for each socle of the queue (key of WEAPONS, '' for the machine gun). */
  kits: string[];
  trainLeft: number;
  /** A god: its level under way as ordered, the price given back if called off, its time (both may change: levelOffer). */
  levelPaid?: { cost: Cost; seconds: number };
  /** A caster's own energy (fiches 2010), in FP; and, for a spell with a cooldown of its own, the tick it is ready again. */
  mana: number;
  spellCd: Record<string, number>;
  /** A Humans site: progress in thousandths of a tick, carried over from one tick to the next. */
  buildFrac: number;
  /** Druide's Double énergétique: an illusion, which strikes for show only (no damage, équilibreur 11/12) and neither heals nor casts. */
  illusion: boolean;
  /** The original's unblinded sight and ability to see over cliffs when the Double was cast. */
  illusionSight?: { radius: number; high: boolean };
  /** Portail with the Miniportail: ticks left on the unit second in the queue, made alongside the first (0 = idle). */
  trainLeft2: number;
  /** The unit first in the queue waits for room in the supply to start (counted only once started: Adrien 13/12). */
  stalled: boolean;
  /** A god: the building it is raising (balance designer 2026-11-22: it stands still till the building is up). */
  raising: number;
  /**
   * A god whose summoning is paused (balance designer, mail of 2026-11-28): an explicit move or attack interrupts it,
   * progress and price kept; « Reprise de la production » or the end of its move with no enemy in sight resumes it.
   */
  paused: boolean;
  /** The last number given to one of its orders (Order.oid): its own count, so that two players' orders carried out in
   * either order within a tick number theirs alike. */
  orderSeq: number;
  /** A healer whose automatic Soin is switched off (it heals only when told). */
  autoOff: boolean;
  rally: { x: number; y: number } | null;
  /** Rally on a mineral field: new workers start mining it. */
  rallyTarget: number;
  /** Workers: minerals carried. */
  carry: number;
  /** Resources: amount left, and the worker currently mining. */
  amount: number;
  miner: number;
  timer: number;
  /** Ticks before the next attack or heal. */
  cooldown: number;
  /** Psychic shield (Isdaris), absorbed before hp; recharges a while after the last hit. */
  shield: number;
  maxShield: number;
  lastHit: number;
  /** Ticks counting towards the next shield or hp point regained. */
  regenTimer: number;
  /** Ticks left of the unit's own ability effect (stimulant, charge), of a Peau de roc on it, and before its ability is ready. */
  boost: number;
  skin: number;
  abilityCd: number;
  /** Ticks left during which the unit can neither act nor take orders (Rappel). */
  held: number;
  /** The tick an Impulsion magnétique's hold ends (équilibreur 05/12): held by nothing longer, it takes orders
   * meanwhile and carries them out once free (jolted). */
  jolt: number;
  /** Holding position: fights only within reach, does not move to chase. Any move, attack or stop ends it. */
  stand: boolean;
  /** Last entity that hit it (lets the AI tell an invisible attacker from a distant one). */
  lastAttacker: number;
  /** Owner of the last attacker, or TIED_HOSTILE_HIT if several hostile owners struck together. */
  lastHitBy: number;
  /** Owners of coincident impacts, kept separately from kill credit. */
  lastHitOwners?: readonly number[];
  /** Ticks of poison left (Lames empoisonnées, Explosif toxique). */
  poison: number;
  /** Ticks left: hidden from enemies without detection (Camouflage), unhurt (the Fantômes), alive (Cadavre réanimé). */
  camo: number;
  invuln: number;
  /** Ticks left of a Régénérant: 5 % of the damage taken, then 1 HP left when it wears off. */
  ferveur: number;
  /** Ticks before a Réservoir set to blow up goes off (Explosion suicidaire). */
  fuse: number;
  /** Réanimation on its own (the balancer, 2026-11-22): off until switched on. */
  autoRaise: boolean;
  /** Soigneur: Peau de roc cast by itself on allies under attack (équilibreur 03/12). */
  autoSkin: boolean;
  /** Belluaire: Attraper une proie cast by itself on an enemy in reach (équilibreur 05/12). */
  autoNet: boolean;
  /** Accumulateur: its Décharge on its own, a weapon as long as its energy lasts (Adrien 27/12). */
  autoShot: boolean;
  /** The ticks its Décharges wear off at: each adds to every blow it takes till then (Adrien 27/12). */
  shocks: number[];
  ttl: number;
  /** Char Pégase in the air (Décollage). */
  airborne: boolean;
  /** Créature under ground (Enfouissement). */
  burrowed: boolean;
  /** Raised by a robot (Isdaris): no shaft from an Obélisque on it (équilibreur 24/11). */
  byRobot: boolean;
  /** A defence's chosen target (équilibreur 24/11: a Tourelle, a Récepteur armé… fire at what the player points out, an ally
   * too); 0: the nearest enemy. */
  focus: number;
  /** Ticks left: marked by an Espion's Ciblage, it takes 10 % more damage (équilibreur 24/11). */
  marked: number;
  /** Ticks left: an Orbe plasma being redeployed, still and silent (équilibreur 24/11). */
  muted: number;
  /** Ticks left of a Voyageur's Manteau: an aura hiding its allies round it, not itself (équilibreur 24/11). */
  veil: number;
  /** Ticks left: phased out, unhurt and unable to fight (Module déphasant, Porte de déphasage); sending damage back (Sphère de renvoi). */
  phased: number;
  reflect: number;
  /** Sphère de renvoi: damage it may still send back (fiche 2010: 300 at most). */
  reflectLeft: number;
  /** Z socle: weapon chosen when it was built, for good (key of WEAPONS), or '' for the machine gun. */
  kit: string;
  /** Thor's Courroux du marteau: ticks left in which his next blow hits several times as hard. */
  charged: number;
  /** Dieux: a god's level (1 to 5); a building called down by Gaïa, the level she had (it materialises that many times faster). 1 for the rest. */
  lvl: number;
  /** Cri de guerre (Athéna): ticks left, and the damage it adds, in percent. */
  war: number;
  warPct: number;
  /** Levée de bouclier (Athéna, Adrien 20/12): ticks left, and the armour it adds. */
  guard: number;
  guardArmor: number;
  /** Soumission divine (Frigg): ticks left under another's control, and the owner it goes back to. */
  charm: number;
  charmOwner: number;
  /** Nuée nauséabonde (Osiris): ticks left of the swarm round it. */
  swarm: number;
  /** Sphinx: ticks left in its Forme de statue. */
  statue: number;
  /** Sphinx: the way it faces, as drawn (World.look); held while it is stone. */
  lookX: number;
  lookY: number;
  /** Ticks left slowed by the Élémentaire d'eau's icy shot. */
  chill: number;
  /** Ticks left under a change of pace (Gaz euphorisants, Lumière ardente, Jet de sable), with its walking speed and
   * its time between blows in percent of the usual (100: unchanged). */
  pace: number;
  paceMove: number;
  paceAtk: number;
  /** Ticks left in a Gravité alourdie aura, renewed at each of its pulses: a slow of its own, beside `pace`. */
  heavy: number;
  /** Ticks left rooted to the spot (Adrien 20/12): a Baliste after each shot and while it charges its Obus, an M or MM
   * unit the Obus left standing. */
  rooted: number;
  /** Transporteur: ticks left of its Zone de protection (Adrien 20/12). */
  dome: number;
  /** Observateur: the Porte temporelle it holds open, or 0 (Adrien 20/12). */
  gate: number;
  /** Réservoir: the building its Acide anti-structure goes on dissolving, or 0, and the tick of its next dose (Adrien, mail of 29/12). */
  acid: number;
  acidAt: number;
  /** Where its Acide's target stood as it began: gone from there, the acid ends (Adrien 30/12, Q155). */
  acidX: number;
  acidY: number;
  /** Ticks left blinded by Amon-Râ: it sees only what touches it. */
  blind: number;
  /** Fantôme of the Armée des enfers: damage dealt so far (it vanishes past rules.upgrades.fantomeDamage). */
  dealt: number;
  /** Tick of the last zone spell's damage (Explosif toxique, Balise de vacarme, Pluie de feu): they do not add up (équilibreur 03/12). */
  /** The tick each kind of zone spell last hurt it (abilities.ts ZONE). */
  zoneHits: number[];
  /** Z Accumulateur: ticks left of its Gravité alourdie, an aura that slows the enemies round it. */
  gravity: number;
  /** Isdaris major building: ticks before its Bouclier de plasma is ready again (apart from its other ability). */
  plasmaCd: number;
  /** Portail (équilibreur 05/12): the Portail it bound itself to, once for good (0: not yet). */
  portalLink: number;
  /** Char Pégase: chemical mines in stock (one more every `cooldown` of Pose de mine, up to its `max`). */
  charges: number;
  /** Dieux: the Artefacterie's improvements this god bought (ARTEFACTS), in order. */
  arts: string[];
  /** Isdaris major building: the extensions built onto it (notice), its own, gone with it. */
  exts: string[];
  /** Z building: id of the drone that merged into it (the renderer's hint; a cancelled site gives a drone back by it). */
  absorbed?: number;
  /** Z building: that drone's hit points as it went in, given back to it if the site is cancelled (équilibreur 11/12). */
  absorbedHp?: number;
}

/** The Yggdrasill's three forms (Prescience d'Yggdrasill makes them detectors). */
const YGGDRASILL = ['branche', 'protecteur', 'furieux'];

/** Bac à sable, « Ressources illimitées »: each resource topped up to this at every tick. */
const UNLIMITED = 99999;

export interface Player {
  id: number;
  faction: Faction;
  minerals: number;
  energy: number;
  /** Percentage of harvested minerals actually banked (AI difficulty). */
  handicap: number;
  /** Levels researched, by upgrade line (a one-off research is its own line, at level 1). */
  upgrades: Record<UpgradeLine, number>;
  /** Dieux: ticks charged of each mythology's ultimate spell at the Temple primordial (full: ready to cast). */
  ultimates?: Partial<Record<Mythology, number>>;
  /** Players on the same team share their sight and never fight each other. */
  team: number;
  /** Bac à sable (a match with one player), its options: resources never run out; buildings, training and research
   * finish at once; the whole map shows. All off unless picked. */
  unlimited?: boolean;
  instant?: boolean;
  reveal?: boolean;
  /** Gave up (an AI that had lost): out of the match, its buildings standing or not. */
  resigned?: boolean;
  /** Bac à sable: the side not played, its base and the units and buildings placed to be shot at (`dummy` orders). They never
   * move, fight, answer a blow nor cast; they take damage and effects, and die, as any. Played in its turn (a `camp`
   * order), its units take their orders up again where they were stopped, and the other side is the inert one. It pays
   * for nothing, charges no ultimate and gets no god back meanwhile; what runs by itself on each body goes on (its life
   * and mana coming back, an effect or a lifetime running out, a change of form begun), as on an enemy placed alone. */
  inert?: boolean;
  /** What the map forbids this player (MapFile.seats): units, buildings, research. Set only when some. */
  forbid?: readonly string[];
}

export type Command =
  | { player: number; kind: 'move'; ids: number[]; x: number; y: number; queue?: boolean }
  /** Right-click: move, gather, construct, return cargo or set a rally point, depending on the target. */
  | { player: number; kind: 'smart'; ids: number[]; x: number; y: number; target?: number; queue?: boolean }
  /** The rally point of the selected producers (buildings, and Dieux gods, whose right click moves them), as `smart`'s. */
  | { player: number; kind: 'rally'; ids: number[]; x: number; y: number; target?: number }
  | { player: number; kind: 'stop'; ids: number[] }
  /** Hold position: stop, and from then on only shoot what comes within reach, never step out to chase. */
  | { player: number; kind: 'hold'; ids: number[] }
  /** The workers named repair that thing of their side (Adrien 20/12: a button of its own, a transport too). */
  | { player: number; kind: 'repair'; ids: number[]; target: number }
  /** Patrol between where each unit stands and (x, y), fighting what comes into sight on the way. */
  | { player: number; kind: 'patrol'; ids: number[]; x: number; y: number; queue?: boolean }
  | { player: number; kind: 'build'; ids: number[]; type: string; tx: number; ty: number; queue?: boolean }
  | { player: number; kind: 'train'; ids: number[]; type: string; weapon?: string; slot?: number }
  /** Z: buys a weapon for each selected Tourelle or Assimilateur without one (Z.doc: « arme adaptable »). */
  | { player: number; kind: 'arm'; ids: number[]; weapon: string }
  /** Z: each selected socle evolves into its next tier, in place (paid per socle). */
  | { player: number; kind: 'evolve'; ids: number[] }
  /** Without `slot`, the last in the queue (or a site being raised); with it, that place in the queue. */
  | { player: number; kind: 'cancel'; ids: number[]; slot?: number }
  /** Takes one order out of each unit's list, the rest staying: the one numbered `oid` (Order.oid), none if it is gone
   * (Codex 29/11: a place in the list moves as the order under way ends in the lockstep's delay, a point is shared by
   * two trips or turned round by a patrol); or `slot`, below 0 the last (0 the one under way, then the queued ones). */
  | { player: number; kind: 'unqueue'; ids: number[]; slot?: number; oid?: number }
  /** Every unit in the given bunkers walks out. */
  /** Everyone out of the carriers or bunkers named, or only `unit` (a click on its portrait). */
  | { player: number; kind: 'unload'; ids: number[]; unit?: number }
  /** Each selected unit uses its active ability, if ready; a building's ability (one building per command) aims at (x, y). */
  | { player: number; kind: 'ability'; ids: number[]; x?: number; y?: number; name?: string; target?: number }
  /** Marché: sells some of one resource for some of the other. */
  | { player: number; kind: 'trade'; ids: number[]; sell: 'minerals' | 'energy' }
  /** Attack a target, or attack-move to a point when there is none. */
  | { player: number; kind: 'attack'; ids: number[]; x: number; y: number; target?: number; queue?: boolean }
  /** Bac à sable only (a match with one player): one of its options turned on or off. Orders like any other, so a
   * replay plays them back. */
  | { player: number; kind: 'sandbox'; ids: number[]; tool: SandboxTool; on: boolean }
  /** Bac à sable only: an inert enemy unit of that type, placed at (x, y), or a building, its first tile there (Player.inert). */
  | { player: number; kind: 'dummy'; ids: number[]; type: string; x: number; y: number }
  /** Bac à sable only: its player passes to the other side, made inert till then (Player.inert). */
  | { player: number; kind: 'camp'; ids: number[] }
  /** An ability used on its own or not (Soin, Réanimation), for the units named that have it. */
  /** The player gives up. Only the AI sends it; a network game refuses it (net.ts has no fields for it). */
  | { player: number; kind: 'resign'; ids: number[] }
  /** Dieux: « Reprise de la production », each god named whose summoning is paused takes it up again, where it stands. */
  | { player: number; kind: 'resume'; ids: number[] };

export type SandboxTool = 'unlimited' | 'instant' | 'reveal';

export interface Shot {
  /** Shooter and target centres (fixed-point). */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'ranged' | 'melee' | 'heal';
  /** Shooter's type, for its sound, and the shooter (render: a Lance-flammes keeps its jet going). */
  type?: string;
  id?: number;
  /** The one aimed at, when the render follows it (a Z Réparateur's beam stays on what it mends; Apollon's arrow). */
  to?: number;
  /** Shooter and target fly. */
  air1?: boolean;
  air2?: boolean;
  /** Laser lourd: radius in fixed-point units of the two arcs on either side of the aim. */
  beamSweep?: number;
  /** Contacts of the Laser lourd's arcs, including hits that protections absorb entirely. */
  beamImpacts?: { x: number; y: number; air: boolean; id: number; harmless?: true }[];
}

/** An ability used this tick (render and sound only). */
export interface Cast {
  kind: string;
  x: number;
  y: number;
  /** A Double énergétique's copy (point 348): the effect drawn on it, not on an older Double nearby. */
  id?: number;
}

export interface Death {
  /** The entity's id (the analyser tells the dead of a fight it judged). */
  id?: number;
  x: number;
  y: number;
  type: string;
  owner: number;
  air?: boolean;
  /** Owner credited by the last hit when it fell. */
  hitBy?: number;
  /** An illusion's end: not a death for a map's triggers. */
  illusion?: boolean;
}

/**
 * A Rappel (Isdaris teleport), for effects and sounds: `start` when the channel begins, `end` when the units
 * jump. (x1, y1): the target zone; (x2, y2): the Obélisque. `ids`: the recalled units.
 */
export interface Teleport {
  phase: 'start' | 'end';
  owner: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ids: number[];
}

export interface GameEvent {
  player: number;
  text: string;
  /** 'info': a map's message (its triggers), to the players it names, shown to spectators too. */
  kind: 'error' | 'done' | 'alert' | 'info';
  /** Where it happened (fixed-point), when the simulation chose the place itself: a base alert's building. */
  at?: { x: number; y: number };
}

/** How close (tiles) an Isdaris worker must be to beam a building down. */
const WARP_RANGE = 6;

/** World's methods kept in other files (commands.ts…), called as its own. */
type Methods<M> = { [K in keyof M]: OmitThisParameter<M[K]> };
export interface World extends Methods<typeof commands>, Methods<typeof abilities>, Methods<typeof combat>, Methods<typeof buildings>, Methods<typeof movement>, Methods<typeof economy> {}

/** Entities by what a scan looks for (World.listed). */
interface Lists {
  dropoffs: Entity[];
  fields: Entity[];
  councils: Entity[];
  /** Conseils Itinérants (Présence galvanisante: Adrien, mail of 29/12). */
  rovers: Entity[];
  athenas: Entity[];
  /** Transporteurs, whose Zone de protection guards what stands round them (Adrien 20/12). */
  guards: Entity[];
  /** Portes temporelles (Adrien 20/12). */
  gates: Entity[];
  shielded: Entity[];
  /** Everything with a power field (buildings.ts powerNetwork), illusions included, in the entities' order. */
  powers: Entity[];
}

export class World {
  tick = 0;
  readonly entities = new Map<number, Entity>();
  readonly grid: Grid;
  /** What flyers go round: the sanctuary's great gateways (airway.ts). */
  readonly airBlocks: Block[];
  readonly players: Player[];
  /** Messages for the players, cleared at each tick. */
  events: GameEvent[] = [];
  /** Attacks and deaths of the last tick, for visual effects. */
  shots: Shot[] = [];
  deaths: Death[] = [];
  /** Sites their player cancelled, by id: drawn gone at once, not destroyed (backlog 467). Ids never come back; not state. */
  readonly cancelled = new Set<number>();
  /** Portes temporelles shut by an order to their Observateur, by id: drawn closing on themselves, not destroyed (Adrien 23/12). As above, not state. */
  readonly folded = new Set<number>();
  /** Rappels that began or ended this tick. */
  teleports: Teleport[] = [];
  casts: Cast[] = [];
  /** Rappels channelling, with ticks left. */
  recalls: { owner: number; from: number; x: number; y: number; ids: number[]; left: number }[] = [];
  /** Groups phased by a Porte de déphasage, which the Trône may still send elsewhere while they are phased. */
  phaseGroups: { owner: number; ids: number[]; left: number }[] = [];
  /** Canon orbital shots on their way: they strike when `left` runs out. */
  strikes: { owner: number; x: number; y: number; left: number }[] = [];
  /** Tirs d'obus énergétique (Adrien 20/12): the shell's centre, its next wave's tick, the waves left. */
  shells: { owner: number; x: number; y: number; next: number; hits: number }[] = [];
  /** Orbes plasma on their way (Redéploiement, équilibreur 24/11): the tile they go to, the ticks before they go. */
  redeploys: { id: number; tx: number; ty: number; left: number }[] = [];
  readonly vision: Vision[];
  /** For each player, the ids of its team (itself included); set with setTeams. */
  private team: number[][];
  /** Invisible enemy units each player currently detects (updated with vision). */
  readonly detected: Set<number>[];
  /** Zones revealed by a Forge's Observation céleste, with ticks left. */
  scans: { owner: number; x: number; y: number; left: number; radius?: number }[] = [];
  /** Murs d'énergie (Concentrateur): tiles no unit nor shot crosses, with ticks left. */
  walls: { owner: number; tiles: number[]; left: number; field?: boolean }[] = [];
  /** Silence des ions: zones where no ability can be used, until a tick. */
  silences: { x: number; y: number; r: number; until: number }[] = [];
  /** Those at 0 hit points as this tick's commands begin (a strike landed), not yet buried. Rebuilt even on ticks
   * without commands, so they also stay out of separation (point 353). */
  fallen = new Set<number>();
  /** Those sheltered, as this tick's commands begin, in a shelter at 0 hit points (point 349): no spell from them this
   * tick, by command, order or on their own, whether an unload or a change of side lets them out first. Rebuilt each tick, not state. */
  stranded = new Set<number>();
  /** The last castAt refused for a Silence des ions (at the caster, the point or the resolved recipient), for its message only. Not state. */
  castHushed = false;
  /** Tempêtes de sable (Seth): zones where the owner's enemies cannot shoot, until a tick. */
  storms: { owner: number; x: number; y: number; r: number; until: number }[] = [];
  /** Explosifs toxiques: clouds that hurt every enemy unit in them, once a second, `hits` more times from tick `next`. */
  clouds: { owner: number; x: number; y: number; r: number; damage: number; hits: number; next: number; /** A puddle (the Réservoir's acid): nothing to those that fly. */ ground?: boolean }[] = [];
  /** Pluies de feu (équilibreur 26/11): `hits` waves more, the next at tick `next`, then every `gap` ticks; friend and foe
   * alike, buildings at `building` percent. */
  rains: { owner: number; x: number; y: number; r: number; damage: number; building: number; hits: number; next: number; gap: number }[] = [];
  /** Units coming back by themselves at their side's headquarters (Gaïa), at a tick. */
  /** Gods coming back (Gaïa): read by the god bar too (game/hud-gods.ts). At their level, where they fell if no Porte
   * stands then (équilibreur 05/12). */
  respawns: { owner: number; type: string; at: number; lvl?: number; x?: number; y?: number; arts?: string[]; /** Osiris himself, back as he was. */ back?: Entity }[] = [];
  /** Gods under Retour à Asgaard (équilibreur 05/12): by their Porte at tick `at`. */
  homings: { id: number; at: number }[] = [];
  /** Tempêtes de Zeus brewing (équilibreur 05/12): the bolts fall at tick `at`, `damage` and `building` percent. */
  zeus: { owner: number; x: number; y: number; r: number; damage: number; building: number; at: number }[] = [];
  /** Flamboiements d'Amon-Râ announced (Adrien, mail of 29/12): they fall at tick `at`. */
  flares: { owner: number; x: number; y: number; r: number; at: number }[] = [];
  /** Ultimate spells still at work (équilibreur 05/12): the Temple charges that mythology again only once over, at
   * `until` or when the avatar `id` has left the field. */
  ultis: { owner: number; m: Mythology; until: number; id?: number }[] = [];
  /** Units hidden this tick by a Déflecteur's aura. */
  shrouded = new Set<number>();
  /** Winning player once the game is over. */
  winner: number | null = null;
  /** The map's triggers, if it has some (MapFile.triggers): run each tick before the match is judged. */
  scenario: Scenario | null = null;
  private nextId = 1;
  readonly lastAlert: Record<number, number> = {};

  constructor(readonly map: GameMap, playerCount = 2) {
    this.grid = new Grid(map);
    this.airBlocks = airBlocks(map);
    this.players = Array.from({ length: playerCount }, (_, id) => ({ id, faction: 'humains' as Faction, minerals: 0, energy: 0, handicap: 100, upgrades: { melee: 0, ranged: 0, armor: 0 }, team: id }));
    this.vision = this.players.map(() => new Vision(this.grid));
    this.team = this.players.map((p) => [p.id]);
    this.detected = this.players.map(() => new Set());
  }

  /** A Bac à sable with two bases, its player free to pass from one to the other (setup.ts sandboxSides, a `camp` order). */
  camps = false;

  /** A match with one player (Bac à sable), the side of its inert units not counted. */
  get solo(): boolean {
    return this.players.length < 2 || this.players.some((p) => p.inert);
  }

  /** Of the Bac à sable's inert side (Player.inert); a unit taken over acts for its taker. */
  inert(e: Entity): boolean {
    return !!this.players[e.owner]?.inert;
  }

  /** Bac à sable: the inert units' side; without an enemy base, made as the first of them is placed. */
  inertSide(): number {
    const side = this.players.findIndex((p) => p.inert);
    if (side >= 0) return side;
    if (!this.players[1]) {
      const team = this.players[0].team + 1;
      this.players.push({ id: 1, faction: 'humains', minerals: 0, energy: 0, handicap: 100, upgrades: { melee: 0, ranged: 0, armor: 0 }, team, inert: true });
      this.vision.push(new Vision(this.grid));
      this.team.push([1]);
      this.detected.push(new Set());
    }
    return 1;
  }

  /** Units spawn centred on (x, y); buildings and resources at top-left tile (tx, ty). */
  spawn(type: string, owner: number, x: number, y: number): Entity {
    const def = DEFS[type];
    if (def.kind === 'upgrade') throw new Error(`not an entity: ${type}`);
    const [size, depth] = def.kind === 'unit' ? [0, 0] : [def.size, depthOf(def)];
    const e: Entity = {
      id: this.nextId++, owner, type, def, x, y, px: x, py: y,
      radius: def.kind === 'unit' ? toFp(def.radius) : halfOf(def) * FP,
      speed: def.kind === 'unit' ? speedPerTick(def.speed) : 0, vel: 0, movedTick: -1, next: [],
      hp: 'hp' in def ? def.hp : 0, maxHp: 'hp' in def ? def.hp : 0,
      order: null, goal: null, path: [], blockedTicks: 0, wn: -1, wd: 0, still: 0, waited: 0, wayAt: 0, chases: false, side: 0, sideStall: 0, detourAt: 0, squeeze: 0, round: 0, barredUntil: 0, giveWay: 0, dropAt: 0, barrier: 0, inside: 0, ignore: 0, ignoreUntil: 0, behind: 0, behindUntil: 0, calmUntil: 0, shortTicks: 0, stuck: 0,
      tx: 0, ty: 0, buildLeft: 0, queue: [], kits: [], host: 0, tier: 1, evolving: 0, frozen: 0, cone: 0, support: 0, iemCd: 0, seizedBy: 0, seizedFrom: 0, seizedLeft: 0, trainLeft: 0, mana: 0, spellCd: {}, buildFrac: 0, trainLeft2: 0, stalled: false, raising: 0, paused: false, orderSeq: 0, autoOff: false, illusion: false, rally: null, rallyTarget: 0,
      carry: 0, amount: def.kind === 'resource' ? def.amount : 0, miner: 0, timer: 0, cooldown: 0,
      shield: 'shield' in def ? (def.shield ?? 0) : 0, maxShield: 'shield' in def ? (def.shield ?? 0) : 0, lastHit: -1e9, regenTimer: 0, boost: 0, skin: 0, ferveur: 0, fuse: 0, autoRaise: false, autoSkin: false, autoNet: false, autoShot: false, shocks: [], abilityCd: 0, held: 0, jolt: 0, stand: false, lastAttacker: 0, lastHitBy: -1, poison: 0, camo: 0, invuln: 0, airborne: false, burrowed: false, byRobot: false, focus: 0, marked: 0, muted: 0, veil: 0, phased: 0, reflect: 0, reflectLeft: 0, kit: '', charged: 0, lvl: 1, war: 0, warPct: 0, guard: 0, guardArmor: 0, charm: 0, charmOwner: -1, swarm: 0, statue: 0, lookX: 0, lookY: 0, chill: 0, pace: 0, paceMove: 100, paceAtk: 100, heavy: 0, rooted: 0, dome: 0, gate: 0, acid: 0, acidAt: 0, acidX: 0, acidY: 0, blind: 0, dealt: 0, zoneHits: [-1e9, -1e9, -1e9, -1e9], gravity: 0, plasmaCd: 0, portalLink: 0, charges: 'abilities' in def && def.abilities?.includes('posermine') ? ABILITIES.posermine.max! : 0, arts: [], exts: [], ttl: 'lifetime' in def && def.lifetime ? ticks(def.lifetime) : 0,
    };
    e.mana = toFp(this.manaOf(e)?.[1] ?? 0);
    if (size) {
      e.tx = tileOf(x);
      e.ty = tileOf(y);
      e.x = e.px = e.tx * FP + (size * FP) / 2;
      e.y = e.py = e.ty * FP + (depth * FP) / 2;
      this.block(e, 1);
    }
    this.entities.set(e.id, e);
    this.unlist();
    if (this.cells) this.file(e);
    if (owner >= 0 && this.grows(e) && this.level(owner, 'croissance')) this.fortify(e);
    if (owner >= 0 && e.type === 'zespion' && this.level(owner, 'megaespion')) this.fortify(e);
    if (owner >= 0 && combat.FORTIFIED.has(e.type) && this.level(owner, 'titane')) this.fortify(e);
    // Scarabée amélioré: born with its extra speed, like the ones already out.
    if (owner >= 0 && e.type === 'scarabee' && this.level(owner, 'scarabeassaut')) e.speed = this.baseSpeed(e);
    if (owner >= 0 && e.type === 'casernevol' && this.level(owner, 'helicoides')) e.speed = this.baseSpeed(e);
    if (owner >= 0 && e.type === 'archer' && this.level(owner, 'archerscomposites')) e.speed = this.baseSpeed(e);
    if (owner >= 0) for (const line of ['cercle', 'boostgenetique', 'auraputride', 'coupuissant']) if (this.level(owner, line.replace(/\d$/, '')) >= (DEFS[line] as UpgradeDef).level) this.empower(e, line);
    return e;
  }

  shelterFallen(e: Entity): boolean {
    return e.inside !== 0 && (this.entities.get(e.inside)?.hp ?? 1) <= 0;
  }

  remove(e: Entity): void {
    if (e.def.kind !== 'unit') this.block(e, -1);
    // A caster gone with its Cône still up: it counted among the live cones, and coned() would look through every
    // entity at every hit until the game's end.
    if (e.cone > 0) {
      e.cone = 0;
      this.cones--;
    }
    this.entities.delete(e.id);
    // An extension's module gone (12/12, provisional): its building loses the extension, or its research if the module
    // was still rising (nothing paid back). The building gone: its modules with it.
    const ext = (e.def as BuildingDef).moduleOf;
    const host = ext ? this.entities.get(e.host) : undefined;
    if (host && ext) this.unhook(host, ext);
    else if (MODULES[e.type]) {
      // The building gone: its modules with it, each among the tick's dead (point 298). An Orbe's or a Trône's (point
      // 321): only those still rising; the finished ones stay, idle, out of every requirement (hasExt looks at their
      // host), till the same type is raised in the same place (rehook).
      // The Psycho-assembleur's too (backlog 385): its Totem's research waits, paused (unplugged).
      const keep = REHOOK_HOSTS.includes(e.type);
      for (const m of [...this.entities.values()]) {
        if (m.host !== e.id || !(m.def as BuildingDef).moduleOf || (keep && m.buildLeft === 0)) continue;
        this.deaths.push({ id: m.id, x: m.x, y: m.y, type: m.type, owner: m.owner, air: false, hitBy: m.lastHitBy });
        this.remove(m);
      }
    }
    // A Portail gone (réponse de l'équilibreur, 06/12, question 27): the one bound to it may bind itself again.
    if (e.type === 'portail') for (const o of this.entities.values()) if (o.portalLink === e.id) o.portalLink = 0;
    this.unlist();
  }

  /**
   * An extension's module lost: its building loses the extension and, out of its queue, the extension's research and the
   * units that need it (a Baliste, the Balise's flyers, point 298), these paid back as if cancelled (provisional); a
   * second line the extension ran (the Totem's) waits.
   */
  unhook(host: Entity, ext: string): void {
    host.exts = host.exts.filter((x) => x !== ext);
    let [first, second] = [false, false];
    for (let i = host.queue.length - 1; i >= 0; i--) {
      const t = host.queue[i];
      if (t !== ext && !(DEFS[t].kind === 'unit' && (DEFS[t] as UnitDef).requires?.[ext])) continue;
      host.queue.splice(i, 1);
      const [kit] = host.kits.splice(i, 1);
      if (t !== ext) this.refund(host.owner, { cost: withKit(DEFS[t] as UnitDef, kit) });
      if (i === 0) first = true;
      if (i === 1) second = true;
    }
    if (second) host.trainLeft2 = 0;
    // The head gone: the second line's item, if it stays, comes first with its time left (next). A second line that can
    // no longer run (the Totem lost) waits with its time left (produce), whatever order its modules fell in.
    if (first) this.next(host);
  }

  /** A module whose building fell, not yet hooked onto one rebuilt in its place: it does nothing, its research queue
   * paused (backlog 385, Adrien 19/12: kept, cancelled for all it cost, none added). Read on the module's own turn of
   * the tick: a host fallen before that turn (strike, mine, earlier unit) pauses it at once, one killed later in the
   * same tick (by a unit of higher id) only from the next tick (Fable review 20/12, accepted: deterministic). */
  unplugged(e: Entity): boolean {
    return !!(e.def as BuildingDef).moduleOf && e.buildLeft === 0 && (this.entities.get(e.host)?.hp ?? 0) <= 0;
  }

  block(e: Entity, delta: number): void {
    const [size, depth] = [(e.def as BuildingDef).size, depthOf(e.def as BuildingDef)];
    for (let y = e.ty; y < e.ty + depth; y++) for (let x = e.tx; x < e.tx + size; x++) if (!leavesTile(e.type, x - e.tx, y - e.ty)) this.grid.blocked[y * this.grid.width + x] += delta;
    this.grid.changes++;
  }

  step(commands: readonly Command[]): void {
    this.events = [];
    this.shots = [];
    this.deaths = [];
    this.teleports = [];
    this.casts = [];
    this.scans = this.scans.filter((s) => --s.left > 0);
    for (const m of this.walls) {
      if (--m.left !== 0) continue;
      for (const i of m.tiles) this.grid.blocked[i]--;
      this.grid.changes++;
    }
    this.walls = this.walls.filter((m) => m.left > 0);
    for (const r of this.recalls) if (--r.left === 0) this.land(r);
    this.recalls = this.recalls.filter((r) => r.left > 0);
    for (const s of this.strikes) if (--s.left === 0) this.orbitalHit(s);
    for (const s of this.shells) if (s.next === this.tick) this.shellHit(s);
    this.shells = this.shells.filter((s) => s.hits > 0);
    for (const r of this.redeploys) if (--r.left === 0) this.redeployed(r);
    this.redeploys = this.redeploys.filter((r) => r.left > 0);
    this.strikes = this.strikes.filter((s) => s.left > 0);
    this.phaseGroups = this.phaseGroups.filter((g) => --g.left > 0);
    if (this.tick % 4 === 0) this.see();
    this.fallen.clear();
    this.stranded.clear();
    for (const e of this.entities.values()) {
      if (e.hp <= 0) this.fallen.add(e.id);
      if (this.shelterFallen(e)) this.stranded.add(e.id);
    }
    for (const c of commands) {
      // Shift: orders go after what the units are already doing; otherwise they replace it all (setOrder).
      this.queueing = 'queue' in c && !!c.queue;
      this.commanding = this.queueing ? null : c;
      this.apply(c);
      this.queueing = false;
      this.commanding = null;
    }
    for (const e of this.entities.values()) if (e.owner >= 0 && this.players[e.owner].instant) this.hurry(e);
    for (const p of this.players) if (p.unlimited) [p.minerals, p.energy] = [Math.max(p.minerals, UNLIMITED), Math.max(p.energy, UNLIMITED)];
    for (const e of this.entities.values()) {
      if (e.type === 'sphinx' && e.statue === 0) this.look(e);
      e.px = e.x;
      e.py = e.y;
      if (e.cooldown > 0) e.cooldown--;
      if (e.abilityCd > 0) e.abilityCd--;
      const mana = this.manaOf(e);
      // A Normal second's regain spread exactly over its 20 / 1.4 ticks: each tick adds what the running total gained by
      // it, so no rounding is lost (36 a tick was 0.502 a second, 35 0.488).
      // A Double énergétique's energy does not come back either (équilibreur 11/12, Q2 B: no regeneration).
      // An Observateur's does while it holds a Porte temporelle open (Adrien, mail of 29/12, over his 20/12).
      if (mana && !e.illusion && e.mana < toFp(mana[0])) {
        const [r, k] = [toFp(mana[2]) * Math.round(GAME_SPEED * 10), TICK_RATE * 10];
        e.mana = Math.min(toFp(mana[0]), e.mana + idiv(r * (this.tick + 1), k) - idiv(r * this.tick, k));
      }
      if (e.acid) this.acidDose(e);
      if (e.held > 0) e.held--;
      if (e.camo > 0) e.camo--;
      if (e.phased > 0) e.phased--;
      if (e.marked > 0) e.marked--;
      if (e.muted > 0) e.muted--;
      if (e.veil > 0) e.veil--;
      if (e.reflect > 0) e.reflect--;
      if (e.invuln > 0) e.invuln--;
      // Régénérant wears off: the toxins turn on their host, 1 HP left (the balancer, 2026-11-22).
      if (e.ferveur > 0 && --e.ferveur === 0) e.hp = Math.min(e.hp, 1);
      if (e.type !== 'minealchimique' && e.ttl > 0 && --e.ttl === 0) e.hp = 0;
      if (e.skin > 0) e.skin--;
      if (e.charged > 0) e.charged--;
      if (e.war > 0) e.war--;
      if (e.guard > 0) e.guard--;
      if (e.swarm > 0) e.swarm--;
      if (e.statue > 0 && --e.statue === 0) this.unstone(e);
      if (e.chill > 0 && --e.chill === 0 && e.boost === 0) e.speed = this.baseSpeed(e);
      if (e.pace > 0 && --e.pace === 0 && e.boost === 0) e.speed = this.baseSpeed(e);
      if (e.heavy > 0 && --e.heavy === 0 && e.boost === 0) e.speed = this.baseSpeed(e);
      if (e.rooted > 0) e.rooted--;
      if (e.dome > 0) e.dome--;
      if (e.charm > 0 && --e.charm === 0) this.turn(e, e.charmOwner);
      // Once a second, staggered: Osiris's putrid aura and swarm, the Fontaine du Nil.
      if ((this.tick + e.id) % ticks(1) === 0 && !this.inert(e)) this.pulse(e);
      // Minage (mod): every 12 s the crew makes a mine, for 35 minerals and 20 energy, while the stock is not full and the side can pay.
      if (e.charges < (ABILITIES.posermine.max ?? 0) && e.type === 'pegase' && !e.illusion && !this.inert(e) && (e.def as UnitDef).abilities?.includes('posermine') && (this.tick + e.id) % ticks(ABILITIES.posermine.cooldown) === 0) {
        const [p, price] = [this.players[e.owner], BALANCE.rules.upgrades.minePrice];
        if (p && p.minerals >= price.minerals && p.energy >= price.energy) {
          p.minerals -= price.minerals;
          p.energy -= price.energy;
          e.charges++;
        }
      }
      if (e.boost > 0 && --e.boost === 0) e.speed = this.baseSpeed(e);
      if (e.evolving > 0 && --e.evolving === 0) {
        if (e.type === 'drake') this.mutated(e);
        else this.evolved(e);
      }
      if (e.iemCd > 0) e.iemCd--;
      if (e.plasmaCd > 0) e.plasmaCd--;
      if (e.gravity > 0) e.gravity--;
      if (e.blind > 0) e.blind--;
      if (e.frozen > 0) e.frozen--;
      if (e.cone > 0 && --e.cone === 0) this.cones--;
      // Canon IEM: the machine goes back when its time is up or when the Centre K holding it falls.
      if (e.seizedLeft > 0 && (--e.seizedLeft === 0 || this.entities.get(e.seizedBy)?.owner !== e.owner)) this.unseize(e);
      this.regenerate(e);
      if (!this.inert(e)) this.rechargeShields(e);
    }
    // Gather proximity triggers and expired fuses before any blast deals damage.
    // A Réservoir's fuse is put out at boarding (Q15 D). Alchemical mines still expire inside, without detonating.
    const blasts: Entity[] = [];
    const impacts: combat.FuseImpact[] = [];
    const expiredMines: Entity[] = [];
    for (const e of this.entities.values()) {
      const outside = e.hp > 0 && !e.inside && !this.stranded.has(e.id);
      if (e.type === 'minealchimique' && e.ttl > 0 && --e.ttl === 0) {
        expiredMines.push(e);
        if (outside) blasts.push(e);
      } else if (e.type === 'minechimique') {
        if (this.mineTrigger(e, impacts)) blasts.push(e);
      } else if (outside && e.fuse > 0 && --e.fuse === 0) blasts.push(e);
    }
    if (blasts.length) {
      for (const e of blasts) {
        if (e.type === 'minealchimique') this.mineBlast(e, impacts);
        else if (e.type !== 'minechimique') this.cuveBlast(e, impacts);
      }
      this.resolveFuseImpacts(impacts);
      for (const e of blasts) e.hp = 0;
    }
    for (const e of expiredMines) e.hp = 0;
    this.revive();
    this.homeward();
    for (const z of this.zeus) if (z.at <= this.tick) this.zeusStrike(z);
    this.zeus = this.zeus.filter((z) => z.at > this.tick);
    for (const f of this.flares) if (f.at <= this.tick) this.amonRaFlare(f);
    this.flares = this.flares.filter((f) => f.at > this.tick);
    this.ultis = this.ultis.filter((u) => u.until > this.tick && (u.id === undefined || (this.entities.get(u.id)?.hp ?? 0) > 0));
    this.chargeUltimates();
    this.storms = this.storms.filter((z) => z.until > this.tick);
    this.poisonClouds();
    this.index();
    // Those there when the tick began, without copying them: what spawns meanwhile comes after them (ids only grow)
    // and waits for the next tick, and none but the one thinking can leave the map during the loop.
    const last = this.nextId - 1;
    for (const e of this.entities.values()) {
      if (e.id > last) break;
      if (e.hp <= 0 && e.def.kind !== 'resource') continue;
      if (e.def.kind === 'unit') this.think(e);
      // A neutral building (a map's) is scenery that can be shot: no player of its own to produce, train or pay for.
      else if (e.def.kind === 'building' && e.owner >= 0) this.operate(e);
    }
    this.cells = null;
    if (this.tick % TICK_RATE === 0) this.repairOnCreep();
    this.bury();
    this.separate();
    this.scenario?.step(this);
    if (this.tick % 20 === 0) this.judge();
    this.tick++;
  }

  // ---------------------------------------------------------------- vision, death, victory

  baseSight(e: Entity): number {
    if (e.illusionSight) return e.illusionSight.radius;
    if (e.airborne && e.type === 'pegase') return BALANCE.rules.upgrades.pegaseAir.sight;
    if (e.def.kind === 'unit') {
      // Équilibreur 01/12: a socle with a Canon X-04 sees as far as it shoots.
      if (e.kit === 'canonx04') return this.ownWeapon(e)!.range;
      return e.def.tiers?.[e.tier - 2]?.sight || e.def.sight;
    }
    return 'sight' in e.def ? e.def.sight : 0;
  }

  sightBonus(e: Entity): number {
    if (e.illusionSight || e.owner < 0) return 0;
    if (e.type === 'espion' && this.level(e.owner, 'omniscience')) return BALANCE.rules.upgrades.omniscience;
    if (e.type === 'zespion' && this.level(e.owner, 'megaespion')) return BALANCE.rules.z.megaEspion.sight;
    // Perception (Adrien 20/12).
    if (e.arts.length) return e.arts.filter((a) => a === 'artperception').length * BALANCE.rules.upgrades.artefacts.perception;
    return 0;
  }

  sightRadius(e: Entity): number {
    if (e.def.kind === 'building' && e.buildLeft > 0) return 3;
    if (e.blind > 0) return 1;
    return this.baseSight(e) + this.sightBonus(e);
  }

  private see(): void {
    for (const v of this.vision) v.begin();
    // A disc a player already got this pass (same tile, radius and height: a crowd on one tile) is not revealed again.
    const W = this.grid.width;
    const done = this.vision.map(() => new Set<number>());
    for (const e of this.entities.values()) {
      if (e.owner < 0 || !('sight' in e.def)) continue;
      const r = this.sightRadius(e);
      const tx = tileOf(e.x);
      const ty = tileOf(e.y);
      const high = e.illusionSight?.high ?? soars(e);
      const edge = (e.x % FP === 0 ? 1 : 0) + (e.y % FP === 0 ? 2 : 0);
      const k = Number.isInteger(r) && r >= 0 && r < 1024 && tx >= 0 && tx < W && ty >= 0 ? (((ty * W + tx) * 1024 + r) * 2 + (high ? 1 : 0)) * 4 + edge : -1;
      for (const a of this.team[e.owner]) {
        if (k >= 0) {
          if (done[a].has(k)) continue;
          done[a].add(k);
        }
        if (edge) this.vision[a].revealAt(e.x, e.y, FP, r, high);
        else this.vision[a].reveal(tx, ty, r, high);
      }
    }
    for (const s of this.scans) for (const a of this.team[s.owner]) this.vision[a].revealAt(s.x, s.y, FP, s.radius ?? OBSERVATION.radius);
    for (const d of this.detected) d.clear();
    // Déflecteurs hide the allied ground units round them.
    this.shrouded.clear();
    // The Déflecteurs listed first: the units are then looked through once, and only if there is one.
    const veils: [Entity, number][] = [];
    // A Voyageur's Manteau (équilibreur 24/11): an aura while it lasts; who walks out of it shows, who walks in hides,
    // flyers too; the Voyageur itself stays seen.
    const cloaks: [Entity, number][] = [];
    for (const d of this.entities.values()) {
      const r = (d.def as BuildingDef).cloakAura;
      if (r && d.buildLeft === 0 && d.hp > 0) veils.push([d, toFp(r)]);
      if (d.veil > 0 && d.hp > 0) cloaks.push([d, toFp(ABILITIES.manteau.radius!)]);
    }
    if (cloaks.length)
      for (const u of this.entities.values()) {
        if (u.def.kind !== 'unit' || u.inside) continue;
        for (const [d, r] of cloaks) if (u !== d && u.owner === d.owner && dist(u.x, u.y, d.x, d.y) <= r) this.shrouded.add(u.id);
      }
    if (veils.length)
      for (const u of this.entities.values()) {
        // Flyers too (équilibreur 12/12).
        if (u.def.kind !== 'unit') continue;
        for (const [d, r] of veils) if (u.owner === d.owner && dist(u.x, u.y, d.x, d.y) <= r) this.shrouded.add(u.id);
      }
    // The detectors and their range, listed once (at the first hidden unit) rather than for each hidden unit.
    let detectors: [Entity, number][] | undefined;
    for (const e of this.entities.values()) {
      // A Double énergétique too (équilibreur 12/12): a detector's side tells it from a real unit while it is in range.
      if (!this.hidden(e) && !e.illusion) continue;
      for (const s of this.scans) if (this.hostile(s.owner, e.owner) && dist(s.x, s.y, e.x, e.y) <= toFp(s.radius ?? OBSERVATION.radius)) for (const a of this.team[s.owner]) this.detected[a].add(e.id);
      detectors ??= [...this.entities.values()].flatMap((s): [Entity, number][] => {
        const r = (s.def as UnitDef | BuildingDef).detector ?? (s.type === 'plesiosaure' && this.level(s.owner, 'oeilpercant') ? BALANCE.rules.upgrades.oeilpercant : s.type === 'dirigeable' && this.level(s.owner, 'lunettes') ? BALANCE.rules.upgrades.lunettes : s.type === 'alchimiste' && this.level(s.owner, 'lunettes') ? BALANCE.rules.upgrades.lunettesAlchimiste : YGGDRASILL.includes(s.type) && this.level(s.owner, 'prescience') ? BALANCE.rules.upgrades.prescience : s.support & KIT.detection ? (s.def as UnitDef).sight : s.arts.includes('artperception') ? this.sightRadius(s) : 0);
        // The Alchimiste with the Lunettes alchimistiques only (Adrien, mail of 29/12); its range of 9, its old one (his answer of 30/12, Q139).
        // The gods detect only with the Artefacterie's Perception, over all they see (Adrien 21/12, Q59).
        // A Double énergétique detects nothing (équilibreur 11/12, Q2 B: no passive).
        return r && s.buildLeft === 0 && s.hp > 0 && !s.illusion ? [[s, r]] : [];
      });
      for (const [s, r] of detectors) if (this.hostile(s.owner, e.owner) && dist(s.x, s.y, e.x, e.y) <= r * FP) for (const a of this.team[s.owner]) this.detected[a].add(e.id);
    }
  }

  /** Can this player currently see the entity? */
  sees(player: number, e: Entity): boolean {
    if (e.owner === player || (e.owner >= 0 && !this.hostile(e.owner, player))) return true;
    if (e.inside) return false;
    if (e.def.kind === 'unit') {
      // Right on a tile's edge, on either side of it: the same from every corner of the map.
      const [tx, ty, v] = [tileOf(e.x), tileOf(e.y), this.vision[player]];
      const seen = v.visible(tx, ty) || (e.x % FP === 0 && (v.visible(tx - 1, ty) || (e.y % FP === 0 && v.visible(tx - 1, ty - 1)))) || (e.y % FP === 0 && v.visible(tx, ty - 1));
      return seen && (!this.hidden(e) || this.detected[player].has(e.id));
    }
    const [size, depth] = [(e.def as BuildingDef).size, depthOf(e.def as BuildingDef)];
    for (let y = e.ty; y < e.ty + depth; y++) for (let x = e.tx; x < e.tx + size; x++) if (this.vision[player].visible(x, y)) return true;
    return false;
  }

  /** Recent bodies (Réanimation), dropped after 20 s. */
  corpses: { x: number; y: number; tick: number; owner: number; type: string }[] = [];

  /**
   * Portes temporelles (Adrien 20/12). One goes when its Observateur dies, is taken, holds another or is given any order
   * (the player's own: it has none of its own); the Observateur is free again once its gate is down. All the gates of a
   * side share one hold: those in a gate that falls move to another of that side, standing, or die with the last one.
   */
  private gateKeep(): void {
    const gates = this.listed().gates;
    for (const g of gates) {
      const o = this.entities.get(g.gate);
      if (g.hp > 0 && (!o || o.hp <= 0 || o.owner !== g.owner || o.gate !== g.id || o.order)) {
        g.hp = 0;
        // Its own side's doing (an order, another gate opened): it closes on itself. Its Observateur killed or taken: it breaks.
        if (o && o.hp > 0 && o.owner === g.owner) this.folded.add(g.id);
      }
      if (g.hp > 0) continue;
      if (o?.gate === g.id) o.gate = 0;
      const next = gates.find((n) => n !== g && n.owner === g.owner && n.hp > 0 && n.buildLeft === 0);
      for (const u of this.entities.values()) if (u.inside === g.id && u.hp > 0) next ? (u.inside = next.id) : (u.hp = 0);
    }
  }

  private bury(): void {
    this.corpses = this.corpses.filter((c) => this.tick - c.tick < ticks(20));
    this.gateKeep();
    // A flying transport shot down takes its passengers with it; a ground one lets them out (équilibreur 01/12).
    for (const t of this.entities.values()) {
      if (t.hp > 0 || t.def.kind !== 'unit' || !flies(t)) continue;
      for (const u of this.entities.values()) if (u.inside === t.id && u.hp > 0) u.hp = 0;
    }
    // No copy: only the entity at hand leaves the map, which a Map's iteration allows.
    for (const e of this.entities.values()) {
      if (e.hp > 0 || e.def.kind === 'resource') continue;
      // Retour à la vie (Osiris, Adrien 20/12): he dies as any god, and is back 6 s later (22/12: rise).
      const back = e.type === 'osiris' && !e.illusion && !!this.players[e.owner] && (this.camps || !this.inert(e)) && (e.spellCd.retourvie ?? 0) <= this.tick;
      // A unit taken for a while (Soumission, Canon IEM) dies its own player's.
      const owner = e.charm ? e.charmOwner : e.seizedLeft ? e.seizedFrom : e.owner;
      this.deaths.push({ id: e.id, x: e.x, y: e.y, type: e.type, owner, air: flies(e), hitBy: e.lastHitBy, ...(e.illusion ? { illusion: true } : {}) });
      // Living units leave a body an Alchimiste can raise for a while; a Double énergétique none (Fable 11/12).
      if (e.def.kind === 'unit' && !e.def.mechanical && !flies(e) && e.type !== 'cadavre' && !e.illusion && !back) this.corpses.push({ x: e.x, y: e.y, tick: this.tick, owner, type: e.type });
      // Pillage: the player who brings an enemy building down takes a share of what it cost.
      if (e.def.kind === 'building' && e.lastHitBy >= 0 && this.hostile(e.lastHitBy, e.owner) && this.level(e.lastHitBy, 'pillage')) {
        const share = BALANCE.rules.upgrades.pillageShare;
        this.players[e.lastHitBy].minerals += idiv(e.def.cost.minerals * share, 100);
        this.players[e.lastHitBy].energy += idiv(e.def.cost.energy * share, 100);
      }
      if (e.order?.kind === 'gather') this.release(e, e.order.target);
      // A player's god only: a neutral one (placed by a map) is gone for good (Codex, 2026-11-26: players[-1]).
      // Not a Double énergétique's: no god comes back for a decoy (Fable 12/12).
      // A camp's not played (Bac à sable) waits for its return (revive); an enemy's placed alone has none to come.
      if (e.def.kind === 'unit' && e.def.respawn && !e.illusion && this.players[e.owner] && (this.camps || !this.inert(e))) this.respawns.push({ owner: e.owner, type: e.type, at: this.tick + ticks(e.def.respawn), lvl: e.lvl, x: e.x, y: e.y, arts: [...e.arts] });
      if (back) this.respawns.push({ owner: e.owner, type: e.type, at: this.tick + ticks(BALANCE.rules.upgrades.retourvie.delay), back: e });
      this.remove(e);
    }
  }

  /**
   * The Temple primordial charges each mythology's ultimate while its three gods stand (notice: the charge stops,
   * and keeps what it had, when one is missing); full, any of the three can cast it.
   */
  private chargeUltimates(): void {
    const full = ticks(BALANCE.units.primordial.charge);
    for (const p of this.players) {
      if (p.faction !== 'dieux' || p.inert) continue;
      let temple = false;
      const standing = new Set<string>();
      for (const e of this.entities.values()) {
        if (e.owner !== p.id || e.hp <= 0) continue;
        if (e.type === 'primordial' && e.buildLeft === 0) temple = true;
        else if (e.def.kind === 'unit' && (e.def as UnitDef).unique && !e.illusion) standing.add(e.type); // a god's double is no god
      }
      if (!temple) continue;
      for (const [m, my] of Object.entries(MYTHS) as [Mythology, (typeof MYTHS)[Mythology]][]) {
        const now = p.ultimates?.[m] ?? 0;
        if (now >= full || !my.gods.every((g) => standing.has(g)) || this.ultis.some((u) => u.owner === p.id && u.m === m)) continue;
        (p.ultimates ??= {})[m] = now + 1;
        if (now + 1 === full) this.say(p.id, `Sort ultime ${my.name} chargé : ${ABILITIES[my.spell].name}.`, 'done');
      }
    }
  }

  /** Whether that mythology's ultimate is charged for the player. */
  ultimateReady(player: number, m: Mythology): boolean {
    return (this.players[player].ultimates?.[m] ?? 0) >= ticks(BALANCE.units.primordial.charge);
  }

  /**
   * Retour à la vie (Adrien 20/12, 22/12): Osiris himself on the map again where he fell, under the same id, with his
   * energy, level, artefacts and summonings; what else he was under is over. While he gets up he is inside himself, out
   * of all reach and orders (shelter), until he can be told what to do again.
   */
  private rise(e: Entity): void {
    const R = BALANCE.rules.upgrades.retourvie;
    e.hp = Math.min(e.maxHp, R.hp[e.lvl - 1]);
    e.spellCd.retourvie = this.tick + ticks(R.cooldown[e.lvl - 1]);
    for (const k of ['poison', 'ferveur', 'camo', 'invuln', 'phased', 'marked', 'muted', 'veil', 'reflect', 'skin', 'charged', 'war', 'guard', 'swarm', 'chill', 'pace', 'heavy', 'rooted', 'dome', 'blind', 'frozen', 'boost', 'jolt'] as const) e[k] = 0;
    e.speed = this.baseSpeed(e);
    e.next = [];
    e.stand = false;
    this.homings = this.homings.filter((h) => h.id !== e.id);
    this.entities.set(e.id, e);
    this.unlist();
    this.place(e, e.x, e.y);
    e.held = ticks(R.rise);
    e.inside = e.id;
    this.say(e.owner, 'Osiris revient à la vie.', 'done');
    this.casts.push({ kind: 'retourvie', x: e.x, y: e.y });
  }

  /** Gaïa comes back by her side's headquarters once her time is up, at her level; with none standing, she rises where she
   * fell (équilibreur 05/12). */
  private revive(): void {
    for (const r of this.respawns) {
      if (this.tick < r.at || !this.players[r.owner] || this.players[r.owner].inert) continue; // a camp not played: on its return
      if (r.back) {
        this.rise(r.back);
        r.at = -1;
        continue;
      }
      // The first finished headquarters, looked for without copying every entity (done each tick while there is none).
      let hq: Entity | undefined;
      for (const b of this.entities.values())
        if (b.owner === r.owner && b.type === FACTIONS[this.players[r.owner].faction].hq && b.buildLeft === 0) {
          hq = b;
          break;
        }
      if (!hq && r.x === undefined) continue; // recorded before 05/12: waits for a headquarters, as then
      const g = hq ? this.spawnBeside(r.type, hq) : this.spawn(r.type, r.owner, r.x!, r.y!);
      if (!hq) this.place(g, r.x!, r.y!);
      while (g && g.lvl < (r.lvl ?? 1) && g.lvl < ((g.def as UnitDef).levels?.hp.length ?? 1)) {
        this.ascend(g, true);
        g.hp = g.maxHp;
      }
      // Her artefacts kept (Adrien 06/12).
      if (r.arts?.length) {
        g.arts = [...r.arts];
        for (const a of g.arts) if (a === 'artendurance') abilities.endure(g);
        g.hp = g.maxHp;
        g.speed = this.baseSpeed(g);
      }
      this.say(r.owner, `${DEFS[r.type].name} est de retour.`, 'done');
      r.at = -1;
    }
    this.respawns = this.respawns.filter((r) => r.at >= 0);
  }

  /** Two players (owners) at war: neither neutral, and on different teams. */
  hostile(a: number, b: number): boolean {
    return a >= 0 && b >= 0 && this.players[a].team !== this.players[b].team;
  }

  /** Puts players in teams (by default each plays alone): `teams[i]` is player i's team. */
  setTeams(teams: number[]): void {
    this.players.forEach((p, i) => (p.team = teams[i] ?? i));
    this.team = this.players.map((p) => this.players.filter((q) => q.team === p.team).map((q) => q.id));
  }

  /** The players sharing `player`'s team, itself included. */
  allies(player: number): Player[] {
    return this.players.filter((p) => p.team === this.players[player].team);
  }

  /** Bac à sable: a building site stands finished, and what a queue is making comes out at the next tick. */
  private hurry(e: Entity): void {
    if (e.def.kind === 'building' && e.buildLeft > 0) {
      e.buildLeft = 0;
      e.hp = e.maxHp;
      e.shield = e.maxShield;
      this.say(e.owner, `Construction terminée : ${e.def.name}.`, 'done');
      this.completed(e); // an Orbe floats free here too (Codex, 2026-11-26)
    }
    if (e.queue.length && e.trainLeft > 1) e.trainLeft = 1;
    if (e.trainLeft2 > 1) e.trainLeft2 = 1;
  }

  /** A player with no building left, or who resigned, is defeated; the last team standing wins (`winner` is one of its players). A
   * match with one player (Bac à sable) never ends. A module whose building fell (unplugged) does not keep its player in
   * the game (Adrien 20/12, Q26 B, backlog 395), nor does an Espion's Balise (backlog 514). */
  private judge(): void {
    if (this.winner !== null || this.solo) return;
    const alive = this.players.filter((p) => !p.resigned && [...this.entities.values()].some((e) => e.owner === p.id && (e.def.kind === 'building' || e.type === 'conseilitinerant') && e.type !== 'balisecreep' && !this.unplugged(e)));
    if (alive.length === 0) this.winner = -1;
    else if (alive.every((p) => p.team === alive[0].team)) this.winner = alive[0].id;
    // The match goes on (an ally still stands): a side that gave up leaves the field, as a player who quits, so its
    // workers stop mining, its towers stop shooting and its buildings stop producing. A 1 v 1 has ended above.
    if (this.winner !== null || !this.players.some((p) => p.resigned)) return;
    for (const e of this.entities.values()) {
      if (e.def.kind === 'resource' || !this.players[e.owner]?.resigned) continue;
      if (e.order?.kind === 'gather') this.release(e, e.order.target);
      this.remove(e);
    }
    this.respawns = this.respawns.filter((r) => !this.players[r.owner]?.resigned);
  }

  // ---------------------------------------------------------------- players

  supply(player: number): { used: number; max: number } {
    let used = 0;
    let max = 0;
    const counts = (t: string) => this.supplyOf(player, t);
    // Osiris keeps his room while he is to come back (Retour à la vie).
    const rising = this.respawns.flatMap((r) => r.back ?? []);
    for (const e of rising.length ? [...this.entities.values(), ...rising] : this.entities.values()) {
      if (e.owner !== player) continue;
      // A Jeune Drake in its cocoon already counts as the Drake géant it becomes (Adrien 06/12).
      if (e.def.kind === 'unit') {
        used += counts(e.type === 'drake' && e.evolving > 0 ? 'drakegeant' : e.type);
        // A flying building still: the Conseil Itinérant keeps the room its Grand Conseil gave (his answer of 30/12, Q146).
        if (e.type === 'conseilitinerant') max += (DEFS.grandconseil as BuildingDef).supply;
      }
      else if (e.def.kind === 'building') {
        if (e.def.supply < 0) used -= e.def.supply;
        else if (e.buildLeft === 0) max += e.def.supply;
      }
      // Of a queue, only what is being made counts, not what waits behind it (Adrien 13/12, as in SC2): the first
      // once started (not while it waits for room), and the second when a second line makes it alongside (Miniportail,
      // Totem). A god's queued level counts nothing.
      if (e.def.kind !== 'resource' && e.queue.length) {
        if (!e.stalled) used += counts(e.queue[0]);
        if (e.trainLeft2 && e.queue.length > 1) used += counts(e.queue[1]);
      }
    }
    return { used, max: Math.min(200, max) };
  }

  /** The supply a unit of this type takes for a player: one at most for a god once Offrandes are offered (Dieux; Adrien 26/12, none before), none for what is no unit. */
  supplyOf(player: number, type: string): number {
    const d = DEFS[type];
    if (d.kind !== 'unit') return 0;
    const { supply, unique } = d as UnitDef;
    return unique && this.level(player, 'offrandes') > 0 ? Math.min(BALANCE.rules.upgrades.offrandes, supply) : supply;
  }

  /** Whether a player's supply has room for one more of this type (what is made but not yet started counts nothing). */
  roomFor(player: number, type: string): boolean {
    const need = this.supplyOf(player, type);
    if (need <= 0) return true;
    const s = this.supply(player);
    return s.used + need <= s.max;
  }

  /** A building site, just paid for: a tenth of its hit points, no shield, building itself if it warps in. */
  site(type: string, owner: number, tx: number, ty: number, lvl = 1): Entity {
    const b = this.spawn(type, owner, tx * FP, ty * FP);
    b.buildLeft = this.buildTicks(b);
    b.lvl = lvl;
    b.hp = Math.max(1, idiv(b.maxHp, 10));
    b.shield = 0;
    return b;
  }

  /** What an Isdaris robot pays to beam a building down on itself: a third more (fiche 2010; the mod's 333 for 250). */
  beaconCost(def: { cost: Cost }): Cost {
    const up = (n: number) => idiv(n * (100 + BALANCE.rules.materialisation.beaconSurcharge), 100);
    return { minerals: up(def.cost.minerals), energy: up(def.cost.energy) };
  }

  pay(player: number, def: { cost: Cost }): boolean {
    const p = this.players[player];
    if (p.minerals < def.cost.minerals) return this.say(player, 'Pas assez de minerai.');
    if (p.energy < def.cost.energy) return this.say(player, "Pas assez d'énergie.");
    p.minerals -= def.cost.minerals;
    p.energy -= def.cost.energy;
    return true;
  }

  refund(player: number, def: { cost: Cost }): void {
    this.players[player].minerals += def.cost.minerals;
    this.players[player].energy += def.cost.energy;
  }

  say(player: number, text: string, kind: GameEvent['kind'] = 'error'): false {
    this.events.push({ player, text, kind });
    return false;
  }

  // ---------------------------------------------------------------- commands

  /**
   * Is this upgrade the next level of its line, counting the levels already queued? An extension: one of `host`'s type
   * (`at`, or any if none is given) does not carry it yet nor has it queued.
   */
  researchable(player: number, type: string, at?: Entity): boolean {
    const up = DEFS[type];
    if (up?.kind !== 'upgrade' || up.faction !== this.players[player].faction) return false;
    if (up.host) {
      const free = (b: Entity) => b.type === up.host && b.buildLeft === 0 && !b.exts.includes(type) && !b.queue.includes(type) && !this.moduleShut(b, type);
      return at ? at.owner === player && free(at) : [...this.entities.values()].some((b) => b.owner === player && free(b));
    }
    // A level only once the one below is had, as in SC2, and none of its line already queued anywhere (a paused one
    // included, Q27 B): never two of a line at once, never one queued behind the other (the user 20/12: « il ne soit pas
    // possible de démarrer la recherche du niveau 2 tant que le niveau 1 n'est pas obtenu »).
    return up.level === this.level(player, up.line) + 1 && !this.lineQueued(player, up.line);
  }

  /** A level of this line in one of the player's queues (running, waiting or paused). */
  lineQueued(player: number, line: UpgradeLine | undefined): boolean {
    if (!line) return false;
    for (const b of this.entities.values()) if (b.owner === player && b.queue.some((t) => (DEFS[t] as UpgradeDef).line === line)) return true;
    return false;
  }

  /** A level of this line paused in a module whose building fell (a Laboratoire's, a Totem's): it holds the whole line,
   * neither it nor the next researched elsewhere till it is taken out, paid back in full, to start over (Adrien 20/12,
   * Q27 B, backlog 395: « ne peut être relancée une seconde fois »). */
  pausedLine(player: number, line: UpgradeLine | undefined): boolean {
    if (!line) return false;
    for (const b of this.entities.values()) if (b.owner === player && b.queue.length && this.unplugged(b) && b.queue.some((t) => (DEFS[t] as UpgradeDef).line === line)) return true;
    return false;
  }

  /** Why this upgrade cannot be researched yet (missing buildings), or '' if it can. */
  /** Level researched in an upgrade line (0: none). */
  level(player: number, line: UpgradeLine): number {
    return this.players[player]?.upgrades[line] ?? 0; // a neutral (-1) has researched nothing
  }

  /**
   * An Isdaris extension standing: on `at` when that building is of the extension's host type (what it unlocks there is
   * that building's own: its units, its research, its power), else on any finished building of the player's (the Autel
   * lets every Portail train Assassins, the Pyramide every Psycho-assembleur Dragons: notice).
   */
  hasExt(player: number, ext: string, at?: Entity): boolean {
    const host = (DEFS[ext] as UpgradeDef).host;
    // A module researching (the Laboratoire): its building's extensions, none once that building fell (point 321).
    if (at && (at.def as BuildingDef).moduleOf) {
      const h = this.entities.get(at.host);
      if (!h || h.hp <= 0) return false;
      at = h;
    }
    // Its module fallen as this tick's commands begin, not yet buried: no longer (Codex 13/12).
    const up = (b: Entity) => b.exts.includes(ext) && (!(DEFS[ext] as UpgradeDef).module || !this.fallen.size || !this.fallen.has(this.moduleOf(b, ext)?.id ?? 0));
    if (at && at.type === host) return up(at);
    for (const b of this.entities.values()) if (b.owner === player && b.type === host && b.buildLeft === 0 && b.hp > 0 && up(b)) return true;
    return false;
  }

  /** How many finished buildings (and units) of each type a player has: one pass, for many requirement checks. */
  builtCounts(player: number): Map<string, number> {
    const n = new Map<string, number>();
    for (const e of this.entities.values()) {
      if (e.owner !== player || e.buildLeft > 0) continue;
      // A Humains building turned into another (Grande Alchimisterie, Caserne volante, Grand Conseil) still counts as
      // what it was: « requiert Alchimisterie » stays met once it has grown (the balancer's tree, 2026-11-22). The Z's
      // too (Pod supérieur, Grande Tanière, Centre K: Adrien 30/12), but the Intelligence suprême.
      for (let t: string | undefined = e.type; t; t = (DEFS[t] as BuildingDef).faction === 'humains' || ((DEFS[t] as BuildingDef).faction === 'z' && t !== 'supreme') || t === 'orbemob' ? MORPHED_FROM[t] : undefined) n.set(t, (n.get(t) ?? 0) + 1);
    }
    return n;
  }

  /**
   * What `type` still requires, or ''. `built`: builtCounts(player), when the caller checks many types at once. `at`: the
   * building that would make it, whose own extensions count (hasExt).
   */
  lacks(player: number, type: string, built?: Map<string, number>, at?: Entity): string {
    if (this.players[player]?.forbid?.includes(type)) return 'Interdit sur cette carte.';
    if ((DEFS[type] as BuildingDef | UnitDef).unique && [...this.entities.values(), ...this.respawns.flatMap((r) => r.back ?? [])].some((b) => b.owner === player && ((b.type === type && !b.illusion) || b.queue.includes(type)))) return 'Un seul par joueur.';
    const count = (t: string) => (built ??= this.builtCounts(player)).get(t) ?? 0;
    const any = (DEFS[type] as BuildingDef).requiresAny;
    // Or the god(s) before it in its mythology (équilibreur 05/12: Odin « Thor OU Apollon + Seth »).
    const or = (DEFS[type] as UnitDef).orRequires;
    if (any && any.of.reduce((s, t) => s + count(t), 0) < any.count && !(or && or.every((t) => count(t) > 0))) {
      return `Requiert : ${or ? `${or.map((t) => DEFS[t].name).join(' + ')} ou ` : ''}${any.count} parmi ${any.of.map((t) => DEFS[t].name).join(', ')}`;
    }
    const req = (DEFS[type] as UpgradeDef | UnitDef | BuildingDef).requires ?? {};
    const missing = Object.entries(req)
      .filter(([t, n]) =>
        DEFS[t].kind === 'upgrade'
          ? (DEFS[t] as UpgradeDef).host
            ? !this.hasExt(player, t, at)
            : this.level(player, (DEFS[t] as UpgradeDef).line) < (DEFS[t] as UpgradeDef).level
          : count(t) < n,
      )
      // A research is named as such: « Pod supérieur » alone read as the building (équilibreur 23/11).
      .map(([t, n]) => (n > 1 ? `${n} × ${DEFS[t].name}` : DEFS[t].kind === 'upgrade' && Object.values(DEFS).some((d) => d.kind !== 'upgrade' && d.name === DEFS[t].name) ? `recherche ${DEFS[t].name}` : DEFS[t].name));
    return missing.length ? `Requiert : ${missing.join(', ')}` : '';
  }

  /** While applying a shift-command: new orders go to the end of each unit's list. */
  /** Cônes de protection active (Z Accumulateur): when none, no one looks for one. */
  cones = 0;

  /**
   * The entities a few scans look for, each list in the order of the entities themselves (by id), so a scan of a list
   * finds what the scan of every entity found, ties included: the buildings minerals are brought back to, the mineral
   * fields, the Conseils, Odin and Athéna (their auras), and what carries a shield. Told apart by what never changes
   * but through spawn, remove, retype and empower, which drop the lists (`listed` makes them again when next asked);
   * the rest (owner, finished or not, alive, in reach) is still asked of each one, as before. A worker's way home
   * went through every entity at every tick.
   */
  private lists: Lists | null = null;
  listed(): Lists {
    if (this.lists) return this.lists;
    const l: Lists = { dropoffs: [], fields: [], councils: [], rovers: [], athenas: [], guards: [], gates: [], shielded: [], powers: [] };
    for (const e of this.entities.values()) {
      if ((e.def as BuildingDef).dropoff) l.dropoffs.push(e);
      if ((e.def as BuildingDef).power) l.powers.push(e);
      // A Double énergétique's auras (Drone protecteur, Odin, Athéna) do nothing (équilibreur 11/12, Q2 B).
      if (e.illusion) {
        if (e.maxShield > 0) l.shielded.push(e);
        continue;
      }
      if (e.type === 'minerai') l.fields.push(e);
      else if (e.type === 'conseil' || e.type === 'grandconseil') l.councils.push(e);
      else if (e.type === 'conseilitinerant') l.rovers.push(e);
      else if (e.type === 'athena') l.athenas.push(e);
      else if (e.type === 'transporteur') l.guards.push(e);
      else if (e.type === 'portetemporelle') l.gates.push(e);
      if (e.maxShield > 0) l.shielded.push(e);
    }
    return (this.lists = l);
  }

  /** The lists are out of date (an entity came, went, changed type or gained a shield). */
  unlist(): void {
    this.lists = null;
  }

  queueing = false;
  /** Long paths searched of late (movement.ts pathFor), with the tick and the grid's state (Grid.changes) they were found in. Lasting: in the fingerprint. */
  /** The walks found with no way left past the allies told to hold (movement.ts pastHolders), while these stand so (`stood`). */
  noWay: { stood: number; from: { owner: number; radius: number; x: number; y: number; gx: number; gy: number }[] } = { stood: 0, from: [] };
  searched: { px: number; py: number; tx: number; ty: number; tiles: number[]; from: number[]; at: number; changes: number }[] = [];
  /**
   * Regions a search of late found no way out of to its goal (movement.ts pathFor, doorstep): their tiles (a set, and
   * as found), those of their edge, the goals (joined) found out of reach from them, the tick they last served and the
   * grid's state. Lasting: in the fingerprint.
   */
  regions: { tiles: Set<number>; list: number[]; edge: number[]; failed: string[]; at: number; changes: number }[] = [];
  /** Bodies in one half of a pinched tile whose goal in its other half no way led to of late (movement.ts pathFor). */
  unreached: { key: string; at: number; changes: number }[] = [];
  /**
   * The ways goTo planned this tick (movement.ts): for all, by player (owner + 1), for the units that waited longest
   * (`late`); the wait that makes one of those (`bar`) and the longest wait met (`most`), which sets the next tick's
   * bar. Lasting from a tick to the next: in the fingerprint.
   */
  planning: { at: number; all: number; own: number[]; late: number; bar: number; most: number; nodes: number; ownNodes: number[]; lateNodes: number } = { at: -1, all: 0, own: [], late: 0, bar: 0, most: 0, nodes: 0, ownNodes: [], lateNodes: 0 };
  /** Set by tryMove: its step was refused by a cliff's limit alone (Grid.keepOff), not by the terrain or a building. Read at once by follow; not part of the game's state. */
  heldOff = false;
  /** Per rectangle (movement.ts doorstep), the regions this tick's searches found no way into it from. */
  shut = new Map<number, Set<number>>(); // every region found shut off, merged
  shutAt = -1;
  /**
   * The command being applied without Shift: a unit it gives an order to (or stops) drops its queued ones then. Not
   * before: a command refused, a production or an upgrade bought left the Shift-queued moves of the units selected
   * with the building gone.
   */
  commanding: Command | null = null;

  // ---------------------------------------------------------------- placement

  // ---------------------------------------------------------------- unit behaviour

  private think(e: Entity): void {
    if (this.inert(e)) return;
    if (e.inside) return this.shelter(e);
    // Let out this tick of a shelter fallen as the commands began (point 349): nothing more this tick, as those still in
    // it, who only step out (shelter), whatever order the unload came in.
    if (this.stranded.has(e.id)) return;
    // A god summons only while it stands still (even pushed onto a blocked tile, which it steps off without a goal);
    // Gaïa's Esprits come out as she walks (balance designer, 2026-11-22).
    if (e.paused) this.mayResume(e);
    // The Conseil Itinérant's Serfs too, as it flies (Adrien, mail of 29/12).
    if (e.queue.length && (!e.goal || e.type === 'gaia' || e.type === 'conseilitinerant') && e.held === 0 && !e.paused) this.produce(e);
    // Caught under a new building (with or without orders): walk out first.
    if (!soars(e) && !movement.evolves(e) && this.caught(e)) return this.evict(e); // (a socle evolving moves not at all: Adrien 30/12)
    if (e.held > 0) return;
    // Z Réparateur: mends round it whatever it does (équilibreur 05/12).
    this.mendAround(e);
    if (e.type === 'conseilitinerant') this.broadside(e);
    // Célérité naine: a Nain leaps at the enemy it goes for.
    if (e.type === 'nain' && e.order?.kind === 'attack' && e.abilityCd === 0 && e.boost === 0 && this.level(e.owner, 'celerite')) {
      const C = BALANCE.rules.upgrades.celerite;
      const t = this.entities.get(e.order.target);
      if (t && this.gap(e, t) > FP && this.gap(e, t) <= toFp(C.range)) {
        e.boost = ticks(C.seconds);
        e.speed = speedPerTick((e.def as UnitDef).speed * C.speed);
        e.abilityCd = ticks(C.cooldown) + ticks(C.seconds); // from the end of the leap (équilibreur 05/12)
      }
    }
    if (e.burrowed) {
      // Under ground it waits, and bursts out when an enemy walker comes near.
      e.order = null;
      const r = toFp(ABILITIES.enfouissement.radius!);
      for (const t of this.entities.values()) {
        if (t.def.kind === 'unit' && !flies(t) && this.hostile(t.owner, e.owner) && t.hp > 0 && dist(t.x, t.y, e.x, e.y) <= r && this.sees(e.owner, t)) {
          e.burrowed = false;
          return this.setOrder(e, { kind: 'attack', target: t.id, auto: true, lx: e.x, ly: e.y });
        }
      }
      return;
    }
    const o = e.order;
    if (!o) {
      if ((this.tick + e.id) % 4 === 0) this.acquire(e);
      if (!e.order && !soars(e)) this.evict(e);
      // A flyer left standing in a gateway's stone (set down or turned into one there) flies out of it.
      const out = !e.order && soars(e) ? airExit(this.airBlocks, e.radius, e.x, e.y) : null;
      if (out) this.setOrder(e, { kind: 'move', x: out[0], y: out[1], arrive: FP / 4 });
      return;
    }
    switch (o.kind) {
      case 'cast': {
        const ab = spell(o.ability, e.lvl);
        if (!this.ready(e, o.ability)) return this.setOrder(e, null);
        const namedAlly = o.ability === 'peauderoc' && o.target !== undefined;
        const ally = namedAlly ? this.rockSkinTarget(e.owner, o.target!) : undefined;
        if (namedAlly && (!ally || this.hushed(e, ab, o.ability, ally.x, ally.y))) {
          this.say(e.owner, ally ? 'Silence des ions : impossible ici.' : `${ab.name} : rien à viser ici.`);
          return this.setOrder(e, null);
        }
        const [x, y] = ally ? [ally.x, ally.y] : [o.x, o.y];
        // A tree takes root where its player sees: up to an unseen spot first, as a worker to its site. Its reach ran up a
        // cliff, and the refusal at the foot told of a building in the fog (backlog 569).
        if ((o.ability === 'enraciner' || o.ability === 'ancrer') && !this.vision[e.owner].visible(tileOf(x), tileOf(y))) {
          const size = (DEFS[e.type.replace(/mob$/, '')] as BuildingDef).size;
          if (e.stuck > 5) {
            this.say(e.owner, 'Emplacement inaccessible.');
            return this.setOrder(e, null);
          }
          return this.goNear(e, tileOf(x) - (size >> 1), tileOf(y) - (size >> 1), size);
        }
        // Aimed at a building: its edge is near enough (a big one's middle may be out of reach).
        const on = [...this.entities.values()].find((b) => b.def.kind === 'building' && Math.abs(b.x - x) * 2 <= (b.def as BuildingDef).size * FP && Math.abs(b.y - y) * 2 <= depthOf(b.def as BuildingDef) * FP);
        // Téléportation rapide: +2 to the jump's reach (Adrien 20/12).
        const bonus = o.ability === 'teleport' && this.level(e.owner, 'teleportrapide') ? BALANCE.rules.upgrades.teleportrapideRange : 0;
        // The Rayon de mort as far as Hadès's attack (Adrien 21/12, Q58): edge to edge with the enemy it strikes first,
        // the one castAt takes (nearest the point, its body within the spell's radius).
        const victim = o.ability === 'rayonmort' ? [...this.entities.values()].filter((t) => t.def.kind === 'unit' && t.hp > 0 && !t.inside && this.hostile(t.owner, e.owner) && this.sees(e.owner, t) && dist(t.x, t.y, x, y) <= toFp(ab.radius!) + t.radius).sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)[0] : undefined;
        // The Décharge as the attack it is: its own reach by the socle's level, edge to edge.
        const prey = o.ability === 'decharge' ? this.dischargeTarget(e, x, y) : undefined;
        const range = o.ability === 'decharge' ? weaponAt('decharge', combat.kitLevel(e))!.range : (ab.range ?? 0) + bonus;
        if ((prey ? this.gap(e, prey) : on ? this.gap(e, on) : victim ? this.gap(e, victim) : dist(e.x, e.y, x, y)) > toFp(range)) {
          e.stand = false; // it leaves the position it was told to hold, as on any order that walks
          if (this.goTo(e, x, y)) this.setOrder(e, null);
          return;
        }
        if (!this.castAt(e, o.ability, x, y, o.target)) this.say(e.owner, this.castHushed ? 'Silence des ions : impossible ici.' : `${ab.name} : rien à viser ici.`);
        return this.setOrder(e, null);
      }
      case 'attack':
      case 'attackMove':
      case 'heal':
        return this.fight(e, o);
      case 'follow': {
        const t = this.entities.get(o.target);
        // Lost (dead, gone inside, taken over): on to where it was last.
        if (!t || t.hp <= 0 || t.inside || this.hostile(t.owner, e.owner)) return this.setOrder(e, { kind: 'move', x: o.lx, y: o.ly, arrive: FP / 2 });
        o.lx = t.x;
        o.ly = t.y;
        if (this.gap(e, t) > FP) return this.chase(e, t);
        e.goal = null;
        return;
      }
      case 'enter': {
        const b = this.entities.get(o.target);
        const room = b && this.room(b);
        // Checked again on arrival: a Scarabée may have been lifted into a Bourdon meanwhile, or filled.
        if (!b || !room || b.hp <= 0 || b.owner !== e.owner || !this.boards(e, b)) return this.setOrder(e, null);
        if (b.def.kind === 'unit') {
          // A carrier (Scarabée, Bourdon): walk up to it, wherever it goes.
          if (this.gap(e, b) > FP / 2) return this.chase(e, b);
        } else if (!this.reachRect(e, b.tx, b.ty, (b.def as BuildingDef).size, depthOf(b.def as BuildingDef))) return void this.goNear(e, b.tx, b.ty, (b.def as BuildingDef).size, depthOf(b.def as BuildingDef));
        if (this.load(b, e) > room) {
          this.say(e.owner, `${b.def.name} : plein.`);
          return this.setOrder(e, null);
        }
        this.setOrder(e, null);
        e.inside = b.id;
        e.fuse = 0; // a Réservoir's lit fuse is cancelled at boarding, to light again once out (équilibreur 13/12, Q15 D)
        e.x = e.px = b.x;
        e.y = e.py = b.y;
        e.path = [];
        e.goal = null;
        return;
      }
      case 'move':
        if (o.via && this.throughPortal(e, o)) return;
        if (dist(e.x, e.y, o.x, o.y) <= o.arrive && this.touchesIdleFriend(e)) return this.setOrder(e, null);
        if (this.goTo(e, o.x, o.y)) this.setOrder(e, null);
        return;
      case 'build': {
        const def = DEFS[o.type] as BuildingDef;
        if (e.stuck > 5) {
          this.say(e.owner, 'Emplacement inaccessible.');
          return this.setOrder(e, null);
        }
        // Isdaris workers only need to see the site: the building is beamed down from orbit.
        const cx = o.tx * FP + (def.size * FP) / 2;
        const cy = o.ty * FP + (def.size * FP) / 2;
        // An Isdaris robot is the beacon: the site within its sight (notice, fiche 2010).
        const beam = def.faction === 'isdaris' ? (e.def as UnitDef).sight : WARP_RANGE;
        const there = def.warp ? dist(e.x, e.y, cx, cy) <= beam * FP : this.reachRect(e, o.tx, o.ty, def.size);
        if (!there) {
          if (def.warp) {
            if (this.goTo(e, cx, cy)) this.setOrder(e, null);
          } else this.goNear(e, o.tx, o.ty, def.size);
          return;
        }
        if (!this.canPlace(o.type, o.tx, o.ty, e.owner)) {
          this.say(e.owner, this.misplaced(def, o.tx, o.ty, e.owner));
          return this.setOrder(e, null);
        }
        // Checked again on the spot: another worker may have raised the one-per-player building since the order.
        const lack = this.lacks(e.owner, o.type);
        if (lack) {
          this.say(e.owner, lack);
          return this.setOrder(e, null);
        }
        // Fiche 2010: an Obélisque or a Récepteur beamed down on a robot costs a third more, in the zone or out of it
        // (équilibreur 26/11); an Obélisque raising it in the zone pays its price.
        if (!this.pay(e.owner, def.faction === 'isdaris' ? { cost: this.beaconCost(def) } : def)) return this.setOrder(e, null);
        const b = this.site(o.type, e.owner, o.tx, o.ty, e.lvl);
        b.byRobot = def.faction === 'isdaris';
        if ((e.def as UnitDef).unique) e.raising = b.id;
        if (def.absorbs) {
          // The drone becomes part of the structure, which then assembles itself.
          b.absorbed = e.id;
          b.absorbedHp = e.hp;
          this.setOrder(e, null);
          this.remove(e);
          return;
        }
        this.setOrder(e, def.warp ? null : { kind: 'construct', target: b.id });
        return;
      }
      case 'repair': {
        const b = this.entities.get(o.target);
        if (!b || b.owner !== e.owner || b.hp <= 0 || b.hp >= b.maxHp || e.stuck > 5) return this.setOrder(e, null);
        const [size, depth] = b.def.kind === 'building' ? [(b.def as BuildingDef).size, depthOf(b.def as BuildingDef)] : [0, 0];
        if (size ? !this.reachRect(e, b.tx, b.ty, size, depth) : dist(e.x, e.y, b.x, b.y) > e.radius + b.radius + FP) {
          if (size) this.goNear(e, b.tx, b.ty, size, depth);
          else this.goTo(e, b.x, b.y);
          return;
        }
        // Équilibreur 05/12: a worker repairing, of any side, costs 1 mineral a second of the game's clock, whatever it
        // mends; the hit points still come once every TICK_RATE ticks, as before.
        if (this.tick % ticks(1) === 0) {
          const p = this.players[e.owner];
          if (p.minerals < BALANCE.rules.repairMinerals) {
            this.say(e.owner, 'Pas assez de minerais pour réparer.');
            return this.setOrder(e, null);
          }
          p.minerals -= BALANCE.rules.repairMinerals;
        }
        if (this.tick % TICK_RATE !== 0) return;
        b.hp += Math.min(REPAIR[e.type].hp, b.maxHp - b.hp);
        return;
      }
      case 'construct': {
        const b = this.entities.get(o.target);
        if (!b || b.buildLeft === 0 || e.stuck > 5) return this.setOrder(e, null);
        if (!this.reachRect(e, b.tx, b.ty, (b.def as BuildingDef).size, depthOf(b.def as BuildingDef))) {
          this.goNear(e, b.tx, b.ty, (b.def as BuildingDef).size, depthOf(b.def as BuildingDef));
          return;
        }
        // Fiche 2010 (Serf): each worker on site cuts the time left by 10 %, so n of them build (10/9)^(n-1) times as
        // fast. The one with the lowest id works for the whole crew, once a tick.
        const crew = [...this.entities.values()].filter((w) => w.order?.kind === 'construct' && w.order.target === b.id && this.reachRect(w, b.tx, b.ty, (b.def as BuildingDef).size, depthOf(b.def as BuildingDef)));
        if (crew.some((w) => w.id < e.id)) return;
        let n = Math.min(crew.length, 10);
        // Équilibreur 05/12, Humains: each Serf helping the builder costs 1 mineral a second; those not paid for only watch.
        const p = this.players[b.owner];
        if (p.faction === 'humains' && n > 1) {
          n = Math.min(n, 1 + p.minerals);
          if (this.tick % ticks(1) === 0) p.minerals -= (n - 1) * BALANCE.rules.helperMinerals;
        }
        let num = 1000, den = 1;
        for (let k = 1; k < n; k++) { num *= 10; den *= 9; }
        b.buildFrac += idiv(num, den);
        const total = ticks((b.def as BuildingDef).buildTime);
        for (; b.buildFrac >= 1000 && b.buildLeft > 0; b.buildFrac -= 1000) {
          b.buildLeft--;
          this.grow(b, total);
        }
        if (b.buildLeft === 0) {
          this.say(b.owner, `Construction terminée : ${b.def.name}.`, 'done');
          // Those that built it from behind (out of the camera's sight: it looks from +x +y) come out round the front
          // corner, where they can be seen and picked; one with orders queued goes on with them instead.
          const half = idiv((b.def as BuildingDef).size * FP, 2) + FP;
          const behind = [...this.entities.values()].filter((w) => w.order?.kind === 'construct' && w.order.target === b.id && !w.next.length && w.x - b.x + (w.y - b.y) < 0);
          this.moveGroup(behind, b.x + half, b.y + half);
        }
        return;
      }
      case 'gather':
        return this.gather(e, o);
    }
  }

  // ---------------------------------------------------------------- combat

  /**
   * Entities filed by 8×8-tile cell while units and buildings act (null otherwise: then every entity is scanned).
   * Positions move a little during the tick, hence the margin when reading it.
   */
  cells: Map<number, Entity[]> | null = null;

  // ---------------------------------------------------------------- buildings

  // ---------------------------------------------------------------- movement

  /** Hash of the game state, to check that two simulations agree. */
  hash(): number {
    let h = 2166136261;
    const mix = (v: number) => {
      h = Math.imul(h ^ (v | 0), 16777619);
    };
    mix(this.tick);
    for (const e of this.entities.values()) {
      mix(e.id);
      mix(e.x);
      mix(e.y);
      mix(e.hp);
      mix(e.shield);
      if (e.lvl > 1) mix(e.lvl); // only then: replays recorded before the levels keep their hashes
      if (e.arts.length) mix(e.arts.length * 31);
      for (const x of e.exts) mix(x.length * 53 + x.charCodeAt(0) * 59); // Isdaris extensions, only when built
      // Mixed only when set, like the level: hashes of games without them stay as they were.
      if (e.illusion) mix(7919);
      if (e.paused) mix(6151);
      if (e.trainLeft2) mix(e.trainLeft2 * 37);
      if (e.stalled) mix(4513);
      if (e.order?.kind === 'gather' && e.order.skip?.length) {
        mix(e.order.skipped! * 41);
        for (const id of e.order.skip) mix(id * 43);
      }
    }
    for (const p of this.players) {
      mix(p.minerals);
      mix(p.energy);
      for (const line of Object.keys(p.upgrades).sort()) mix(p.upgrades[line] * (line.length + 1));
      for (const m of Object.keys(p.ultimates ?? {}).sort()) mix(p.ultimates![m as Mythology]! * (m.length + 7));
      if (p.resigned) mix(104729);
    }
    return h >>> 0;
  }
}

// Installed like the class's own methods: on the prototype, not enumerable.
for (const m of [commands, abilities, combat, buildings, movement, economy]) for (const [k, f] of Object.entries(m)) Object.defineProperty(World.prototype, k, { value: f, writable: true, configurable: true });
