import { ABILITIES, abilitiesOf, ARTEFACTS, spell, KIT, type BuildingDef, type Faction, CLASSES, DEFS, depthOf, FACTIONS, halfOf, isGod, MODULES, arms, isMelee, RAPPEL, raises, type FactionDef, type UnitDef, type UpgradeDef, WEAPONS, weaponAt, withKit } from '../data';
import BALANCE from '../balance.json';
import { FP, dist, idiv, ticks, toFp } from '../sim/fixed';
import { expansions, startSite } from '../sim/setup';
import { adapt, armyOf, confidence, COUNTER_MIN, DOCTRINE, DOCTRINE_OF, EXPAND_MINUTE, FORMS, ON_BY_DEFAULT, type Doctrine, fitSeen, hash, LEGACY, type Family, pickStrategy, reaches, remember, type Seen, STRATEGIES, type Strategy, USUAL_GODS } from './strategy';
import { type Command, type Entity, type World, REPAIR, cdOf, flies, soars } from '../sim/world';
import { against, clsOf } from '../sim/combat';
import { edible, FOUDRE_HOLDS, veils } from '../sim/abilities';
import { midward } from '../sim/buildings';

/** How the AI plays; numbers are counts unless noted. */
export interface Plan {
  serfs: number;
  /** Casernes to own once the economy reaches these serf counts. */
  casernes: [atSerfs: number, count: number][];
  /** Build the mine once this many casernes stand. */
  mineAfter: number;
  /** First attack wave size, and growth per wave. */
  wave: number;
  waveGrowth: number;
  /** Units per soigneur in production. */
  healerEvery: number;
  /** Légionnaires per auxiliaire in production (0..1). */
  legionShare: number;
}

/** "Bioball auxiliaire" from the Human openings, simplified (normal difficulty). */
export const BIOBALL = BALANCE.ai.plan as Plan;

/** Difficulty: the AI plays the same plan, with a harvesting handicap (percent of minerals banked). */
export const DIFFICULTY: Record<string, number> = BALANCE.ai.difficulty;

const THINK_EVERY = 10; // ticks
/** Room for soldiers in a building: a Caserne's Refuge (Adrien 20/12) takes serfs only, so it is no Fortin to the AI. */
const fortRoom = (d: BuildingDef): number => (!d.dropoff && abilitiesOf(d).includes('refuge') ? 0 : (d.bunker ?? 0));
/** Seconds a worker on its way to a field may stand still before it is sent to another field. */
const STUCK_SECONDS = 5;
/** Tiles within which a stuck worker looks for another field. */
const STUCK_REACH = 12;
const DEFEND_RADIUS = 14 * FP;
/** A raid worth this much or less (minerals and energy of its armed units) is minor: it recalls no wave (backlog 148). */
const MINOR_RAID = 300;
/** A wave on its way to the shared road's middle goes on to its target once its front is this close to it. */
const VIA_REACHED = 6 * FP;
/** Seconds after which a wave stops making for the shared road's middle. */
const VIA_TIMEOUT = 60;
/** Tiles from the shared road's middle within which the road found the other way round counts as the same road. */
const VIA_SAME_ROAD = 8;
const MAX_WAVE = BALANCE.ai.maxWave;
/** Researches in priority order, by faction; any building that hosts one researches it when idle. */
const LISTED = BALANCE.ai.research as Record<string, string[]>;
/**
 * ai.research, with the Z Accumulateur first: it waits for the Intelligence suprême and the Centre d'optimisation,
 * then comes before everything else (in the late list, it came at minute 30, once the army was full: no socle got it).
 */
export const RESEARCH: Record<string, string[]> = { ...LISTED, z: ['raccumulateur', ...(LISTED.z ?? []).filter((t) => t !== 'raccumulateur')] };
/** Late buildings, by faction: [type, from minute], one of each. */
const EXTRA = BALANCE.ai.extra as unknown as Record<string, [string, number][]>;
const MAX_CLOAKED = BALANCE.ai.maxCloaked;
/** What the easy and hard AIs do differently (see the AI constructor). */
const LEVELS = BALANCE.ai.levels;
/** Bases an AI holds at most, and minutes between its expansions after the natural (maps with more bases). */
const MAX_BASES = 4;
const EXPAND_EVERY = 5;
/** Build orders on one spot before the AI gives it up (its workers never got there). */
const MAX_TRIES = 3;
/** Fields, the nearest by the straight line, whose road from an idle worker is weighed (closestField). */
const FIELDS_WEIGHED = 6;
/** A road to a field longer than this (tiles), or none, is the last one searched in a thought (see `tend`). */
const LONG_ROAD = 40;
/** Minutes (game clock) the natural is saved for with the army out, from the strategy's minute (need). */
const NATURAL_SAVING = 2;
/** Isdaris Portails at most (three, then two a base standing below that), backlog 445. */
const ISDARIS_PORTAILS = 5;
/** Wave units shot from a cliff top they cannot answer, at least, for the wave there to fall back (withdraw, backlog 441). */
const PINNED = 3;
/** Seconds a unit has stood within a tile and a half of one spot, to be held there. */
const PINNED_FOR = 4;
/** The longest road, in tiles, by which those waiting under a cliff are in the queue of an open ramp (wayUp). */
const WAY_UP = 20;
/** Seconds the spot a wave was held off from is shunned, and the tiles round it (enemyTarget). */
const REPELLED_FOR = 120;
const REPELLED_RADIUS = 16;
/** Wave groups fallen back outmatched from one target, and in how many seconds, for it to be shunned (backlog 442). */
const FLIGHTS = 4;
const FLIGHTS_IN = 90;
/** Seconds within which groups falling back from one target are one retreat: they leave a few at a time, think after think. */
const FLIGHT_GAP = 10;
/** What a shunned building adds to the cost of taking it: any other first. */
const SHUNNED = 1e6;
/** Dieux soldiers at home the natural's saving starts from in its window, not six: their Branches guard the base, and
 *  with six their Antre (600) came at 8 to 10 minutes for a strategy's 3 to 5 (analysis of 19/12, src/analysis/plan.ts). */
const DIEUX_NATURAL_GUARD = 3;
/** Workers the natural comes at, by opening family (none for a rush: its minute only), after SC2's melee AI. */
const OPENING_WORKERS: Record<Family, number> = { macro: 13, power: 16, timing: 19, rush: Infinity };
/** Minerals left by our bases below which the next base is due, and below which it comes first: SC2's late-game
 *  thresholds (15 000 normal, 3 000 desperate, for a base of 10 800) scaled to ours (8 fields of 3 000). */
const RESERVE_NORMAL = 33000;
const RESERVE_LOW = 6600;
/** Minerals the bank keeps while the natural rises, but for supply (SC2 saves to 500 during it). */
const NATURAL_RESERVE = 400;
/**
 * The scout (scouting): who tours the enemy's bases, 'none', 'worker' (a worker first, then the fastest soldier at
 * home) or 'spy' (the camp's spy, the Z Espion trained early for it; else as 'worker'). Its first tour at SCOUT_FIRST
 * (game minutes), then one every SCOUT_EVERY.
 */
const SCOUT: 'none' | 'worker' | 'spy' = 'worker';
const SCOUT_FIRST = 1.5;
/** Minutes the read the army's shares follow is kept (scout). */
const COUNTER_LOCK = 8;
/** Research costs at most half the bank, or this much (research). */
const TECH_FLOOR = 600;
const SCOUT_EVERY = 2.5;
/** Workers mining far from every base before soldiers guard them, and soldiers at most for it. */
const REMOTE_MINERS = 3;
const ESCORTS = 4;
const SCOUT_STOP = 60;
/** Spies that tour in the 'spy' variant. */
const SPIES = ['zespion', 'espion', 'corbeau'];
/** Each team's target base (building id, by team), shared by its AIs (by world). */
// Global key: two copies of this module (a frozen AI against a candidate in the measures) share their team's target.
const focuses: WeakMap<World, Map<number, number>> = ((globalThis as Record<symbol, unknown>)[Symbol.for('xcraft.ai.focus')] ??= new WeakMap()) as WeakMap<World, Map<number, number>>;
export const teamFocus = (w: World) => focuses.get(w) ?? focuses.set(w, new Map()).get(w)!;
/**
 * Extra cost of an enemy another team already targets (free-for-all), worth 30 tiles of road: without it, the
 * equally distant neighbours of a four-corner map are picked by entity order, two AIs pile on the same players
 * and the two others are left alone.
 */
const GANG_UP = (30 * FP) / 20;
/** Energy banked from which the crews of energy buildings come out to the minerals, and back in below GLUT_LOW. */
const GLUT_HIGH = 800;
const GLUT_LOW = 400;
/**
 * The AI's own settings, by camp: none is a balance number.
 * - waveScared, waveBrave, waveToTheEnd: the wave's power against its peak: it holds below waveScared, fights on again
 *   above waveBrave; from minute waveToTheEnd it fights to the end (watch).
 * - waveRest: after a wave beaten (result below 0.8), the next one only 1.33 times as strong, for twice as many seconds.
 * - rejoin: reinforcements for a wave out leave home this many at a time (fewer only when nothing more will come).
 * - stray: wave members farther than this from the wave's body, and behind it, join the body before the target (tiles).
 * - gangUp: GANG_UP's share (1: as it is).
 * - fieldRoads: roads to fields searched in one thought, at most (see `tend`).
 */
interface Knobs { waveScared: number; waveBrave: number; waveToTheEnd: number; waveRest: number; rejoin: number; stray: number; gangUp: number; fieldRoads: number }
const USUAL_KNOBS: Knobs = { waveScared: 0.75, waveBrave: 0.9, waveToTheEnd: 15, waveRest: 120, rejoin: 4, stray: 12, gangUp: 1, fieldRoads: 12 };
// Dieux: waves fight to the end only from minute 20 (local search of 19/12, arena 136 games: 65 to 69 wins in 100).
export const KNOBS: Record<Faction, Knobs> = { humains: { ...USUAL_KNOBS }, isdaris: { ...USUAL_KNOBS }, z: { ...USUAL_KNOBS }, dieux: { ...USUAL_KNOBS, waveToTheEnd: 20 } };
/**
 * Isdaris extensions the AI researches, in order: Druides, then the Psycho-assembleur's flyers. Each waits for its host.
 */
// The Totem too (Voyageurs, the vehicles' research, the Couloir temporel). Then those of the Orbe de commandement (Assassins, Dragons) and of the Trône (two of its powers),
// each once its host stands: off this list, among the late researches, they never came, nor the units and powers
// behind them.
// Not the Miniportail (the Archer needs one on its Portail): as a research it goes on every Portail, each training two
// at once. First of this list, it took 250 minerals from the opening and left the other Portails their Cuve génétique
// (Isdaris 15 to 7 wins in 24 against the 0.9.173 AI).
export const EXTENSIONS = ['laboratoire', 'balise', 'totem', 'autel', 'pyramide', 'relais', 'concentrateur'];
/** Two modules at most per building (Adrien 28/12, backlog 708): the third the AI goes without. Of the Psycho-assembleur's the
 * Assembleur: its research list and the Couloir temporel go through the Totem, the flyers through the Balise. Of the
 * Orbe's the Observatoire (sight only), of the Trône's the Porte, last in the order it had. */
const LEFT_OUT = ['assembleur', 'observatoire', 'porte'];
/** Minerals and energy kept over the price before the AI puts a second copy of an extension on another building. */
const SPARE_EXTENSION = 400;
/**
 * Every other research of each faction, after its list (ai.research), from minute 10 and with resources to spare: the
 * AI plays all of its camp, so that the AI-against-AI measures weigh every research. The artefacts and god levels
 * are bought by the gods (summon).
 */
const LATE: Record<string, string[]> = Object.fromEntries(
  Object.keys(FACTIONS).map((f) => [f, Object.entries(DEFS).filter(([k, d]) => d.kind === 'upgrade' && d.faction === f && !(RESEARCH[f] ?? []).includes(k) && !EXTENSIONS.includes(k) && !LEFT_OUT.includes(k) && !ARTEFACTS.includes(k) && k !== 'niveau').map(([k]) => k)]),
);
/** Late buildings besides ai.extra, by faction: [type, from minute], one of each (Métallurgie: the Humans' vehicles). */
// The Alchimisterie at minute 5 (its Soigneurs early with the Auxiliaires, équilibreur 05/12).
const MORE_EXTRA: Record<string, [string, number][]> = { humains: [['metallurgie', 12], ['alchimisterie', 5]], isdaris: [['trone', 18]], z: [['nid', 10]] };
/**
 * Z: the steps of its tree (Adrien's mail of 30/12) after the first centres, in order, and the minute each is wanted
 * from: the Octopode's Grande Tanière, the Mastodonte's Nid and Grand Nid, the heavy weapons' Centre A+, then the
 * Centre O, which no socle needs any more, and its Centre K. PROVISIONAL minutes (the AI's own).
 */
const Z_TECH: [string, number][] = [['supreme', 6], ['grandetaniere', 8], ['nid', 10], ['grandnid', 11.5], ['armementplus', 13], ['optimisation', 15], ['centrek', 18]];
const Z_FROM = new Map(Z_TECH);
/** The socle of the AI's army a step is there for: its energy is kept only for the Intelligence suprême and for these; the
 * rest comes from what is to spare (kept for every step in turn, no Hexapode ever came: Quadripodes with the Laser only). */
const Z_FOR: Record<string, string> = { grandetaniere: 'octopode', nid: 'mastodonte', grandnid: 'mastodonte' };
/** A Z building raised on the creep by a drone: round another base when the main one is full (place). */
const zBase = (type: string) => { const d = DEFS[type] as BuildingDef; return d.faction === 'z' && !!d.needsPower && !d.morphOnly && !d.energyRate; };
/** Those that only bring researches: not for the easy AI, which makes none. */
const Z_STUDY = ['grandetaniere', 'nid', 'grandnid', 'armementplus'];
/** Z: Tourelles standing from which the Pods fortifiés (their weapon at level 4) come before the other researches. PROVISIONAL. */
const FORTIFY_FROM = 2;
/** `e` is a `type`, or a building turned from one (Grand Conseil, Intelligence suprême, Caserne volante). */
/** Z socle weapons, by weight (ai.kits), the Accumulateur too: its four powers are part of the camp. */
const KITS: Record<string, number> = { ...BALANCE.ai.kits, accumulateur: 1 };
const kin = (e: Entity, type: string) => e.type === type || !!(DEFS[type] as BuildingDef | undefined)?.morphs?.includes(e.type);

/** Human units each due for a share of the army (nextUnit), held back by the tech's energy reserve only. */
const SHARED = ['phalangiste', 'belluaire'];
/**
 * Équilibreur 05/12, « Remarque pour l'IA »: units that hunt apart from the army, in packs. `pack`: how many leave
 * together; `max`: how many of the kind hunt at once (the others fight with the army); `prey`: the enemy workers, then
 * a lone soldier, living ('living'), of 1 supply ('small') or any ('any'); the workers only ('workers'); an enemy base
 * no armed enemy guards ('bases', an expansion only for 'expansions'). Keyed by type, or `kit:` and a Z socle's weapon.
 */
interface Hunt { pack: number; max: number; prey: 'living' | 'small' | 'any' | 'workers' | 'bases' | 'expansions' }
const HUNTERS: Record<string, Hunt> = {
  // Humains: the Plésiosaure in groups of 3-4 after the workers and lone living soldiers; the Belluaire after the
  // workers and small soldiers alone (in the army only against masses of Créatures, Nains, Légionnaires); one Bourdon
  // drops its bombs on the workers; Légionnaires (Scie d'assaut) in groups of 6-7 and Phalangistes in small groups
  // against the expansions left unguarded.
  plesiosaure: { pack: 3, max: Infinity, prey: 'living' },
  belluaire: { pack: 2, max: Infinity, prey: 'small' },
  bourdon: { pack: 1, max: 1, prey: 'workers' },
  legionnaire: { pack: 6, max: 7, prey: 'expansions' },
  phalangiste: { pack: 3, max: 3, prey: 'expansions' },
  // Z: socles with the Jet sonique in groups of three at the enemy bases (with the army, nearly useless, even harmful);
  // the Espion, once a Méga-espion, its Impulsion among the workers.
  'kit:jetsonique': { pack: 3, max: Infinity, prey: 'bases' },
  zespion: { pack: 1, max: 1, prey: 'workers' },
  // Isdaris: two Discoboles jump to the enemy workers (the others back the army from behind its front); the Chimères
  // harass the workers and the lone soldiers, hit and run.
  discobole: { pack: 2, max: 2, prey: 'workers' },
  chimere: { pack: 2, max: Infinity, prey: 'any' },
  // Dieux: the Walkyries in small groups after the workers and the lone living soldiers.
  walkyrie: { pack: 3, max: Infinity, prey: 'living' },
  // Humains: three Chars Pégase (Décollage researched) fly to an enemy base, land there, hit it and fly home; with the
  // army instead against an enemy strong in machines.
  pegase: { pack: 3, max: 3, prey: 'bases' },
};
/** Transports that drop the hunters at the enemy bases (équilibreur 05/12: Dirigeable, Barge), out of the waves; idle,
 * they light the top of a cliff the wave stands under. */
const CARRIERS = ['dirigeable', 'barge'];
/** Hunters a transport carries to their prey, when it is far (more than DROP_FROM tiles). */
const DROPPED = ['legionnaire', 'phalangiste', 'belluaire', 'kit:jetsonique'];
const DROP_FROM = 25;
/** Humains, Caserne volante (flyBarracks): the rush from this minute (two Casernes), till this one; it lands this many
 * tiles short of the enemy's base. The pont-levis rises this many seconds after the last enemy near the ramp. */
const RUSH_FROM = 5;
const RUSH_UNTIL = 12;
const RUSH_SHORT = 25;
/** The rush's Caserne volante lands this many tiles aside of the line between the bases, and at least HIDE_FROM tiles
 * off the enemy's road to us (Adrien 19/12: « cacher ces casernes volantes »); a group of STRIKE_SIZE units made
 * there strikes where the enemy army is not. */
const RUSH_ASIDE = [14, 10, 18];
const HIDE_FROM = 8;
const STRIKE_SIZE = 5;
const RAISE_AFTER = 15;
const GATE_AFTER = 3;
const GATE_HOLD = 20;
/** Dieux of the first rank who fight with the waves all game long (équilibreur 05/12: Seth, Apollon); Thor stays home. */
const WAVE_GODS = ['seth', 'apollon'];
/** Dieux: Élémentaires wanted by form (équilibreur 05/12): fire against vehicles and buildings, earth the tank, water
 * the support, air against flyers (only those seen). Feu weighs twice as much against an army of machines. */
const ELEMENTS: [string, string, number][] = [['formefeu', 'elementaire', 2], ['formeterre', 'elemterre', 2], ['formeeau', 'elemeau', 1], ['formeair', 'elemair', 2]];
/** Jeunes Drakes the AI turns into Drakes géants (flying over the front, their hit points a shield), at most. */
const GIANTS = 2;
/** Isdaris Balistes plasma join only a wave of this many soldiers at least (équilibreur 05/12: home, or with an army
 * strong enough to keep them). */
const BALISTE_ESCORT = 12;
/** A hunter below 40 % of its life and shield: home. */
const hurt = (u: Entity) => (u.hp + u.shield) * 10 < (u.maxHp + u.maxShield) * 4;
/** Enemy soldiers against which the Belluaires join the army (équilibreur 05/12): Créatures, Nains, Légionnaires. */
const MASS_BIO = ['creature', 'nain', 'legionnaire'];
/** Units an advanced building trains no more than this many of (Réservoir de substances: 1-2, kept behind). */
const CAPPED: Record<string, number> = { cuve: 2 };
/** Belluaires hunting when the enemy fields no mass of living infantry (two packs). */
const BELLUAIRES = 4;
/** Humains, Blindés (strategy.ts): Scarabées and Bourdons wanted; Auxiliaires, four per Fortin (four at least). */
const BLINDES: Record<string, number> = { scarabee: 4, bourdon: 4 };
const FORTIN_CREW = 4;
/** Abilities the AI uses with the plain rule above (on engaging); the others go through tactics(). */
const SIMPLE = ['stimulant', 'charge'];
/** Area abilities aimed at enemy crowds: least enemies under the blast. */
/** Powers tried before a unit's others (they share one cooldown), in this order. */
const FIRST = ['cone', 'gravite', 'gel'];
const CROWD: Record<string, number> = { explosiftoxique: 3, pluiedefeu: 3, lumiereardente: 3, tempete: 2, impulsion: 3, vacarme: 3 };
/** Spells that take a caster out of a lost fight: the mana for them is never spent on another. */
const ESCAPE = ['voyage'];
/** Dieux: the gods the Porte d'Asgaard summons, and from which minute (one at a time, in this order). */

// What one turn of the AI works from, step by step: what it has, what it wants, what it keeps back, what it spends.
type Survey = ReturnType<AI['survey']>;
type Need = ReturnType<AI['need']>;
type Turn = Survey & Need & ReturnType<AI['budget']> & { keep: number; godEnergy: number; low: number; queued: number; mending: number; urgent: boolean };

/** A computer player. It only acts through commands, like a human. */
/** A building spot's key: its middle, in half tiles. */
const spotKey = (tx: number, ty: number, size: number) => `${2 * tx + size},${2 * ty + size}`;

export class AI {
  private waves = 0;
  private trained = 0;
  /** The tech building has fielded a unit of its own once (the first one comes before anything else it holds up). */
  private fielded = false;
  /** Our workers at the last think, to see which died since (and the set reused for the next). */
  private workers = new Set<number>();
  private workersNow = new Set<number>();
  /** Workers killed and not yet replaced by a new one out (one in a queue only counts while it is there). */
  private unreplaced = 0;
  /** The bank at the last think, and the last tick it grew (minerals brought in), to tell an income from a promise. */
  private lastBank = 0;
  private lastIncome = 0;
  /** Dieux: Gaïa went up her level after the first expansion (gaiaLevel): once a game. */
  private gaiaLevelled = false;
  /** The scout touring the enemy's bases (scouting), its stops left, its hit points last turn, and the next tour's tick. */
  private scoutId = 0;
  private stops: { x: number; y: number }[] = [];
  private scoutHp = 0;
  private tourAt = -1;
  /** The tick the scout set out for its current stop (a stop out of reach is given up after SCOUT_STOP seconds). */
  private stopAt = 0;
  private toured = 0;
  /** Its workers (alive or queued) have reached their target once. */
  private staffed = false;
  /** Most enemy flying units seen at once: calls for anti-air. */
  private enemyAir = 0;
  /** When an armed enemy flyer was last seen. */
  private airSeen = 0;
  /** Soldiers sent in the current attack wave. */
  private readonly k: Knobs;
  private wave = new Set<number>();
  /** Soldiers guarding the workers that mine far from every base (escort). */
  private guards = new Set<number>();
  /** Armed foes raiding the base last turn (a scout alone is none): no escort goes out meanwhile. */
  private raided = false;
  /** The enemy gun between our idle workers and the fields left (backlog 136), the waves' target until it falls. */
  private blocker: number | undefined;
  /** Hunters out on a hunt (HUNTERS), their pack's prey by kind, Plésiosaures sent to a wave in trouble, the one lighting a cliff's top. */
  private hunting = new Set<number>();
  private quarry = new Map<string, number>();
  private helpers = new Set<number>();
  private helpUntil = 0;
  /** A hunter kind sent home outmatched rests till this tick. */
  private rest = new Map<string, number>();
  private spotter: number | undefined;
  private openBases: { tick: number; list: Entity[] } = { tick: -1, list: [] };
  /** Transports carrying a hunters' pack (drop): its kind, its riders, since when, under way. */
  /** Humains: the Caserne volante the AI flies (flyBarracks), its place at home, out or not. */
  private flyer: { id: number; home: [number, number]; out?: [number, number]; leaving?: boolean; rush?: [number, number] | 'due'; gate?: [number, number]; seen?: number; shutUntil?: number; gateAt?: number; post?: [number, number] } | undefined;
  /** The Caserne volante's rush is played once a game (flyBarracks), and not every game: drawn with the game's seed
   * (Adrien 19/12, « pas nécessairement systématique »). */
  private rushed = false;
  /** Isdaris: the Observateur kept at home for the Porte temporelle there (gates), and when a gate was last asked for. */
  private gateKeeper: number | undefined;
  private gateAsked = new Map<number, number>();
  /** When the hold was last asked out with no front gate: again only 5 s on (review 21/12: asked at every turn). */
  private holdOutAsked = -1e9;
  /** Since when the Obélisque's price has been kept from the units, the base running dry (-1: not kept). */
  private awaitingSince = -1;
  /** The same for the Isdaris's natural past its window: since when its price is there, its site unseen. */
  private naturalSince = -1;
  private rushes: boolean;
  private readonly seed: number;
  /** The rush's strike group: units made at the hidden Caserne volante, sent together at a point away from the enemy
   * army (flyBarracks), out of the waves; `at`, the building they go for once sent. */
  private strike = new Set<number>();
  private strikeAt: number | undefined;
  /** A builder that must cross the ramp the Caserne volante shuts (the tick it asked): the way opened for it. */
  private wayOut?: number;
  /** The Caserne volante stands on the top of the ramp (flyBarracks' pont-levis). */
  private gateShut(): boolean {
    const fl = this.flyer;
    const b = fl?.gate && this.world.entities.get(fl.id);
    return !!b && b.type === 'casernevolante' && b.tx === fl!.gate![0] && b.ty === fl!.gate![1];
  }
  /** Away from the base (flyBarracks): the Caserne volante landed out, and the Fortin raised by it at its rush spot. Not the base to guard nor to man from home. */
  private outpost(e: Entity): boolean {
    const fl = this.flyer;
    if (!fl) return false;
    if (e.id === fl.id) return e.type === 'casernevolante' && !(e.tx === fl.home[0] && e.ty === fl.home[1]) && !(fl.gate && e.tx === fl.gate[0] && e.ty === fl.gate[1]);
    return e.type === 'fortin' && !!fl.post && dist(e.x, e.y, (fl.post[0] + 1.5) * FP, (fl.post[1] + 1.5) * FP) < 9 * FP;
  }
  /** Dieux: Drakes géants taking riders on board (giants), since when. */
  private boarding = new Map<number, number>();
  /** Chars Pégase: flying home (hunt), and landings tried by the prey. */
  private homing = new Set<number>();
  private landTries = new Map<number, number>();
  private drops = new Map<number, { key: string; ids: number[]; since: number; launched: boolean }>();
  /** Enemy fighters and armed buildings we have seen: hp and shields, damage per second, as last seen. */
  private foes = new Map<number, [number, number]>();
  /**
   * Where a new wave goes first: the middle of the road between our headquarters and the enemy's, the road always
   * found from the lower seat to the higher. Each army taking the road its own pathfinding gives it, two armies on
   * a map turned 180° with two equal roads (L'Anneau, round its chasm) took one road each, passed without meeting,
   * and the side whose base was hit first called its wave back, to be beaten piecemeal at home.
   */
  private via: { x: number; y: number; until: number } | null = null;
  /** The strategy changed already (rethink), and braced for a rush: natural later, a defence first. */
  private switched = false;
  private braced = false;
  /**
   * The wave out, as a whole (watch): its peak power, scared (holding, below WAVE_SCARED of it until back above
   * WAVE_BRAVE), what it killed and lost (minerals and energy), the members and the enemies near it known by their worth.
   * The last wave's result (killed over lost) and power, and the tick it ended, rule the next one (sends).
   */
  private peak = 0;
  private scared = false;
  private inflicted = 0;
  private suffered = 0;
  private members = new Map<number, number>();
  private waveFoes = new Map<number, number>();
  private lastResult = 1;
  private lastPower = 0;
  private waveOver = -Infinity;
  private scaredAt = 0;
  /**
   * Build orders given per spot, by its middle in half tiles (by its top-left tile, a building of another size there
   * cleared it in one corner and not in the mirror); a spot tried MAX_TRIES times with nothing built there is given up.
   */
  private tried = new Map<string, number>();
  /** Since when the game has looked lost (see `lost`), with the bank then: minerals, and energy if a Marché could sell it. */
  private hopeless: { since: number; minerals: number; energy: number } | null = null;
  /** Workers on their way to a field: where they stood, and since when (see `tend`). */
  private walking = new Map<number, { x: number; y: number; since: number }>();
  /** Fields each worker got stuck on its way to: never sent there again (two fields out of reach, it went back and forth). */
  private failed = new Map<number, Set<number>>();
  /** No base left: a worker and the price of a headquarters (and of the next worker, a Z drone absorbed) are there. */
  private rebuildable = false;
  /** Workers able to raise a headquarters, this turn. */
  private raisers = 0;
  /** Minerals the Humans' advanced buildings keep from the Casernes for a unit they wait for (the Marché leaves them). */
  /** Energy piling up, minerals short: the energy buildings' crews out (tend). */
  private glut = false;
  private advancedHeld = 0;
  /** That unit is short of energy too: the Marché buys it above the minerals kept (not 500 above them). */
  private advancedEnergyShort = false;
  /** Enemies at our base this turn, whatever their strength (no Couloir temporel then). */
  private homeThreat = false;
  /** A threat on our base stronger than the army at home, this turn (Mur d'énergie). */
  private danger: { x: number; y: number } | undefined;

  private readonly faction: FactionDef;
  /** The game plan drawn at the start (strategy.ts), the doctrine it plays by, and its lists as this game bends them. */
  /** Drawn at the start; changed once at most, on early signs (rethink). */
  strategy: Strategy;
  readonly doctrine: Doctrine;
  private gods: [string, number][];
  /** Dieux: the gods fighting (godsJoin), which summon nothing, and the tick each last had a fight by it. */
  private readonly fighting = new Set<number>();
  private readonly calmSince = new Map<number, number>();
  private researchList: string[];
  /** Types of the enemies in `foes`, for their classes. */
  private foeTypes = new Map<number, string>();
  /** When a raid on the base was last beaten off. */
  private repelled = -Infinity;
  /** Since when every barracks has stood idle (soldiers). */
  private stalledSince: number | undefined;
  /** The army aimed at, bent by what the scouts saw (counter), recomputed each turn. */
  private armyList: [string, number][];
  /** Most of each enemy type seen at once. */
  private seen: Seen = new Map();
  /** When the read of the enemy and the army's shares were last brought up to date. */
  private readAt = -Infinity;
  private listAt = -Infinity;
  /** The read the shares follow, kept COUNTER_LOCK minutes from lockAt (scout). */
  private locked: Seen = new Map();
  private lockAt = -Infinity;

  private readonly easy: boolean;
  private readonly hard: boolean;

  /**
   * `level` (menu: easy, normal, hard) changes how it plays, on top of the harvest handicap: the easy AI has a
   * smaller economy and army (its own plan), trains one unit at a time, attacks late with small waves, expands late,
   * never raids workers, researches, casts, kites nor falls back; the hard AI expands sooner and its
   * soldiers focus their fire on the enemy they can finish.
   */
  /**
   * Strategies and doctrine (strategy.ts): by default for the camps in ON_BY_DEFAULT;
   * the others play as before (`legacy`) until theirs do.
   * `opts.strategies` or `opts.strategy` turns them on, `opts.legacy` off.
   * `opts.seed`: the game's seed the strategy is drawn with (by default one from the sides and the map).
   */
  constructor(private readonly world: World, readonly player: number, private plan: Plan = BIOBALL, level = 'normal', opts: { seed?: number; strategy?: string; strategies?: boolean; legacy?: boolean; doctrine?: Doctrine } = {}) {
    this.faction = FACTIONS[world.players[player].faction];
    this.k = KNOBS[world.players[player].faction];
    const faction = world.players[player].faction;
    const seed = opts.seed ?? hash(world.players.map((p) => p.faction).join(','), world.map.width, world.map.height);
    const legacy = opts.legacy ?? !(opts.strategies || opts.strategy || ON_BY_DEFAULT.includes(faction));
    // The draw weighed by the setting (pickStrategy): a duel, a free natural near (an expansion site within 40 tiles of
    // the start). The enemy's start is never uncertain here: the seats are known (expansions).
    const start = startSite(world, player);
    const near = expansions(world, player).some(([x, y]) => !!start && Math.abs(x - start[0]) + Math.abs(y - start[1]) <= 40);
    const enemies = world.players.filter((p) => world.hostile(p.id, player)).length;
    this.strategy = legacy ? { id: 'classique', name: 'Classique' } : pickStrategy(faction, seed, player, opts.strategy, { duel: enemies === 1, natural: near, uncertain: false, level });
    this.doctrine = opts.doctrine ?? (legacy ? LEGACY : (DOCTRINE_OF[faction] ?? DOCTRINE));
    this.seed = seed;
    this.rushes = hash(seed, player, 'casernevolante') % 2 === 0;
    this.gods = this.strategy.gods ?? USUAL_GODS;
    this.researchList = [...new Set([...(this.strategy.research ?? []), ...(RESEARCH[faction] ?? [])])];
    this.armyList = armyOf(faction, this.strategy);
    if (this.strategy.wave) plan = this.plan = { ...plan, wave: this.strategy.wave, waveGrowth: this.strategy.waveGrowth ?? plan.waveGrowth };
    if (this.strategy.legionShare !== undefined) plan = this.plan = { ...plan, legionShare: this.strategy.legionShare };
    if (this.strategy.healerEvery) plan = this.plan = { ...plan, healerEvery: this.strategy.healerEvery };
    this.easy = level === 'easy';
    if (this.easy) this.plan = { ...plan, ...(LEVELS.easy.plan as Partial<Plan>) };
    // Z: waves of 12, not 8. Sent eight at a time against a bigger army, its socles died to the last one, and the
    // base after them (light control games, 20 Nov, with the Centre d'armement at minute 10 in balance.json ai.extra:
    // Z – Isdaris on the original map 0 wins out of 18 with waves of 8, 8 with waves of 12).
    else if (this.faction === FACTIONS.z) this.plan = { ...plan, wave: Math.max(plan.wave, 12) };
    this.hard = level === 'hard';
  }

  think(): Command[] {
    const w = this.world;
    // Each seat on its own tick, spread over THINK_EVERY: all on the same one, six AIs' thoughts and the step made one
    // tick of 50 ms (backlog 152). The same on every peer (the seat and the number of seats). Each sees the others'
    // moves a few ticks old, as each one did of the seats after it when they were offset by one tick.
    if ((w.tick - Math.floor((this.player * THINK_EVERY) / w.players.length)) % THINK_EVERY !== 0 || w.winner !== null || w.players[this.player].resigned) return [];
    const mine = [...w.entities.values()].filter((e) => e.owner === this.player);
    if (this.lost(mine)) return [{ player: this.player, kind: 'resign', ids: [] }];
    // The headquarters, else another base still standing (the Dieux' Antre, its Porte lost): from there it raises a
    // headquarters again instead of a last stand.
    // No base left, but a worker and the price of a headquarters: from any building still standing, it raises one
    // again (the Z lost their last Intelligence with a Pod, drones and 800 minerals, and only made a last stand).
    // At the price a worker pays for it; an Isdaris Obélisque by Projection spatiale at its own (Adrien 20/12).
    const hqDef = DEFS[this.faction.hq] as BuildingDef;
    const hqCost = hqDef.cost;
    // A Z drone is absorbed into what it builds: the last one leaves the price of the next drone too, or the new
    // Intelligence stood with no drone and nothing to train one with. From any building, a site (a Grenier whose
    // builder was killed) too.
    // The Isdaris project their Obélisque, raised by no one (Adrien 20/12): theirs while anything of theirs stands to see a spot.
    const projects = this.faction === FACTIONS.isdaris && this.faction.hq === 'obelisque';
    const raisers = projects ? Number(mine.length > 0) : mine.filter((e) => e.def.kind === 'unit' && raises(e.def as UnitDef, this.faction.hq)).length;
    const absorbed = hqDef.absorbs && raisers < 2 ? (DEFS[this.faction.worker] as UnitDef).cost.minerals : 0;
    const bankNow = w.players[this.player];
    this.raisers = raisers;
    // A Marché's trade counts: energy sold for the minerals short (morph sells it while rebuilding).
    const T = BALANCE.rules.trade;
    const market = mine.some((e) => e.type === 'marche' && e.buildLeft === 0);
    const sellable = market ? Math.floor(Math.max(0, bankNow.energy - hqCost.energy) / T.give) * T.get : 0;
    this.rebuildable = !!raisers && bankNow.minerals + sellable >= hqCost.minerals + absorbed && bankNow.energy >= hqCost.energy;
    // Without its price, a building that can still train a unit the bank pays keeps the AI playing (a Plate-forme
    // with 500 minerals sat out the game in a last stand).
    // A Z Pod too, which can raise a Plate-forme without a drone.
    // With what a Marché would give for the energy over the price (morph sells it).
    const pays = (t: string) => {
      const c = (DEFS[t] as BuildingDef | UnitDef).cost;
      const sale = mine.some((e) => e.type === 'marche' && e.buildLeft === 0) ? this.sale(bankNow.energy, c.energy) : 0;
      return c.minerals <= bankNow.minerals + sale && c.energy <= bankNow.energy;
    };
    // Any fighting unit (a Créaturium's saurians are not in the army list).
    const fights = (t: string) => DEFS[t]?.kind === 'unit' && !(DEFS[t] as UnitDef).worker && arms((DEFS[t] as UnitDef).attack);
    const fields = (t: string) => fights(t) && pays(t);
    // A Dieux god trains too (Thor with 800 minerals and no Porte made a last stand).
    const trainer = mine.some((b) => (b.def.kind === 'building' ? b.buildLeft === 0 && ((b.def as BuildingDef).trains?.some(fields) || (b.def as BuildingDef).addons?.some((a) => pays(a) && (DEFS[a] as BuildingDef).trains?.some(fights))) : !!(b.def as UnitDef).trains?.some(fields)));
    // No building left at all (an ally holding on): from one of its workers.
    const rebuild = () => (this.rebuildable || trainer ? mine.find((e) => e.def.kind === 'building') ?? (this.rebuildable ? mine.find((e) => e.def.kind === 'unit' && raises(e.def as UnitDef, this.faction.hq)) : undefined) : undefined);
    // A finished headquarters, a finished base, then a headquarters' site (the Porte's site taken before the Antre that
    // stood held every spending 90 s).
    const home = mine.find((e) => kin(e, this.faction.hq) && e.buildLeft === 0) ?? mine.find((e) => this.isBase(e) && e.buildLeft === 0) ?? mine.find((e) => kin(e, this.faction.hq)) ?? rebuild();
    if (!home) {
      // Left with its Conseil Itinérant alone (a building for the defeat, Adrien 30/12, Q149) and a Serf's price: a Serf
      // from it, to raise the Conseil again.
      const g = mine.find((e) => e.type === 'conseilitinerant' && e.queue.length === 0);
      const again = g && !mine.some((e) => (e.def as UnitDef).worker) && pays(this.faction.worker) ? [{ player: this.player, kind: 'train' as const, ids: [g.id], type: this.faction.worker }] : [];
      return [...again, ...this.lastStand(mine)];
    }
    const bank = w.players[this.player].minerals;
    if (bank > this.lastBank || !this.lastIncome) this.lastIncome = w.tick;
    this.lastBank = bank;
    const s = this.survey(mine, home);
    this.scouting(s);
    this.scout();
    this.rethink(s);
    const n = { ...s, ...this.need(s) };
    const ctx: Turn = { ...n, ...this.budget(n), keep: 0, godEnergy: 0, low: 0, queued: 0, mending: 0, urgent: false };
    // Down to fewer than half the workers it wants: the next worker's price is kept from the buildings and the soldiers
    // until one is ordered (Dieux down to a few esprits spent their last minerals elsewhere, and with no income never
    // had the 75 for one again; raided Isdaris put every 70 minerals into a Créature, their last robots unreplaced).
    // Only for a worker that can be trained now: with no room in supply, it kept a Branche's 200 from the 75 (the
    // Branche the esprit waited for); with the Z Intelligence held for its turn into the suprême, the 300 of it.
    // A worker killed keeps a worker's price in the bank until its replacement is ordered, even while the worker's home
    // is busy or gone: Dieux raided down from 16 esprits spent to 40 minerals while Gaïa was dead or training, lost the
    // rest, and never had the 100 for an esprit again (0 esprits, 59 minerals, 9000 energy at 35 min). Deaths seen, not
    // a higher target (a new base) nor the clock. Not with supply full (the Branche), nor while the Z Intelligence is
    // held for its turn into the suprême.
    const f = this.faction;
    const target = this.serfTarget(ctx);
    // Workers queued, one count for the reserve and the orders: in the queues of what trains them.
    for (const e of f.workerFrom ? ctx.mine : ctx.buildings) if (f.workerFrom ? e.type === f.workerFrom : kin(e, f.hq)) for (const t of e.queue) if (t === f.worker) ctx.queued++;
    // Died since the last think: gone from the world, not absorbed into a building (a Z drone). A new one out pays one
    // back; one queued only while it is queued (its producer killed, the loss is owed again).
    const now = this.workersNow;
    now.clear();
    let born = 0;
    for (const e of ctx.mine) if (e.type === f.worker) {
      now.add(e.id);
      if (!this.workers.has(e.id)) born++;
    }
    let died = 0;
    for (const id of this.workers) if (!now.has(id)) died++;
    for (const b of ctx.buildings) if (b.absorbed && this.workers.has(b.absorbed) && !now.has(b.absorbed)) died--;
    [this.workersNow, this.workers] = [this.workers, now];
    // Never more than a full complement (a base lost, or none finished for a while, keeps what was lost).
    this.unreplaced = Math.min(Math.max(0, this.unreplaced + died - born), Math.max(target, this.plan.serfs));
    // Survivors enough for the target (a base lost with them): nothing to replace, no order would come. Survivors only:
    // one queued pays the debt when it is out, not before (its producer killed, it never comes).
    if (target > 0 && ctx.serfs.length >= target) this.unreplaced = 0;
    // A replacement queued needs no second order ahead of supply, but its price stays kept until it is out.
    const owed = Math.max(0, this.unreplaced - ctx.queued);
    const held = ctx.holdSupreme;
    // The price is there before the loss too, once the workers have reached their target, from minute 10: a raid kills
    // them all at once (Isdaris with 16 robots and 94 minerals lost them in 20 s, then had no robot at 100 for 23
    // minutes; Dieux the same with esprits). Not sooner: in the opening those 100 cost the Isdaris their defence against
    // the first Human wave. Kept in the bank only: the worker comes ahead of supply only to replace one killed.
    this.staffed ||= ctx.serfs.length + ctx.queued >= target;
    ctx.urgent = (owed > 0 && ctx.free > 0 && !held) || (ctx.serfs.length + ctx.queued < target / 2 && !!this.workerHome(ctx));
    // And under a raid stronger than the army at home, at any minute: Isdaris raided at 3 min 40 on Origine lost their
    // army and 19 robots with 84 minerals left, and never had a robot's 100 again (QA 0.9.177, M2).
    const raided = !!this.danger && this.doctrine !== LEGACY;
    ctx.low = ctx.urgent || (this.unreplaced > 0 && ctx.free > 0 && !held) || ((raided || (this.staffed && ctx.minute >= 10)) && ctx.free > 0 && !held) ? (DEFS[f.worker] as UnitDef).cost.minerals : 0;
    // Repairs under way take from the bank as they go: what they will still cost is not this turn's to spend.
    for (const s of ctx.serfs) {
      const b = s.order?.kind === 'repair' ? w.entities.get(s.order.target) : undefined;
      const R = b && REPAIR[s.type];
      if (!b || !R) continue;
      ctx.mending += Math.ceil(((b.def as BuildingDef).cost.minerals * R.percent * (b.maxHp - b.hp)) / (100 * b.maxHp));
      ctx.energy -= Math.ceil(((b.def as BuildingDef).cost.energy * R.percent * (b.maxHp - b.hp)) / (100 * b.maxHp));
    }
    // No base to train one from (a headquarters to raise again): no worker's price kept from it.
    if (!this.settled(ctx.home)) ctx.low = 0;
    // Doctrine: short of a worker's price with nothing coming in, it is not kept either: 99 minerals held for a 100
    // robot that could never come kept the Isdaris from their last Créature for 20 minutes, to a draw.
    if (this.doctrine !== LEGACY && ctx.p.minerals < ctx.low && w.tick - this.lastIncome >= ticks(60)) ctx.low = 0;
    ctx.minerals -= ctx.mending;
    this.tend(ctx);
    ctx.minerals -= ctx.low;
    this.gaiaLevel(ctx);
    // Dieux: the next god due keeps its energy from everything before its summons (research spent it first: Apollon,
    // due at minute 5, came at 9 to 12 or never, and Seth's Sphinx took the rest).
    const nextGod = this.nextGod(ctx);
    // Never below nothing: a cost of nothing (a Puits divin, a Nain, Thor's levels) is still paid. Only for a god with
    // room in supply: one that cannot be summoned kept its energy from research for nothing.
    if (nextGod && ctx.gods.length && ctx.free >= w.supplyOf(this.player, nextGod)) ctx.godEnergy = Math.min((DEFS[nextGod] as UnitDef).cost.energy, Math.max(0, ctx.energy));
    ctx.energy -= ctx.godEnergy;
    this.place(ctx);
    this.research(ctx);
    this.morph(ctx);
    this.rove(ctx);
    // Before the units: a Caserne volante about to take off trains none (flyBarracks.leaving).
    this.flyBarracks(ctx);
    this.strikeOut(ctx);
    this.soldiers(ctx);
    this.machines(ctx);
    this.barge(ctx);
    this.godsJoin(ctx);
    this.summon(ctx);
    this.watch(ctx);
    // Before muster: the escorts are kept out of the waves (danger: as muster found it last turn).
    this.escort(ctx);
    this.muster(ctx);
    this.hunt(ctx);
    this.drop(ctx);
    this.cast(ctx);
    this.withdraw(ctx);
    this.guard(ctx);
    this.advance(ctx);
    this.giants(ctx);
    this.breakOut(ctx);
    this.spareAcid(ctx);
    const before = ctx.out.length;
    this.gates(ctx);
    const gated = ctx.out.splice(before);
    // An Observateur holding a Porte temporelle is given no order: any order closes its gate (Adrien 20/12). Nor the
    // one kept home for it, but by gates.
    // Observateurs holding a gate, and soldiers on their way into one: no other order for them.
    const holding = new Set(ctx.mine.filter((u) => u.def.kind === 'unit' && (u.gate || (u.order?.kind === 'enter' && w.entities.get(u.order.target)?.type === 'portetemporelle'))).map((u) => u.id));
    if (this.gateKeeper !== undefined) holding.add(this.gateKeeper);
    // Any order closes an Observateur's gate: none to one opening its gate this turn either.
    for (const c of gated) if (c.kind === 'ability') c.ids.forEach((id) => holding.add(id));
    // Last, over any other order of this turn: out of the zones that hurt them (backlog 443).
    const { out: dodges, kept } = this.dodge(ctx.mine, ctx.home, holding, ctx.out);
    const dodging = new Set(dodges.flatMap((c) => c.ids));
    // A building its builder leaves to get out: no try of that spot (three, and it was given up).
    for (const c of ctx.out) if (c.kind === 'build' && c.ids.some((id) => dodging.has(id) || kept.includes(id))) this.untry(c);
    for (const u of ctx.mine) if (dodging.has(u.id)) for (const o of [u.order, ...u.next]) if (o?.kind === 'build') this.untry(o);
    for (const id of dodging) holding.add(id);
    for (const id of kept) holding.add(id);
    if (!holding.size) return [...ctx.out, ...gated];
    return [
      ...ctx.out.flatMap((c) => {
        if (!c.ids.length || !c.ids.some((id) => holding.has(id))) return [c];
        const ids = c.ids.filter((id) => !holding.has(id));
        return ids.length ? [{ ...c, ids }] : [];
      }),
      ...gated,
      ...dodges,
    ];
  }

  /**
   * Any order ends a Réservoir's Acide: none of this turn's to one whose acid goes on, whatever gave it (backlog 756).
   * But when it may well die there: its group fleeing a fight it would be massacred in (withdraw), or itself under fire
   * at less than half its hit points. Then it may leave or blow up, not cast its Gaz nor go for a foe. The zones that
   * would kill it: dodge. Called home meanwhile (a raid, the escorts), it goes once its acid is over.
   */
  private readonly later = new Map<number, { x: number; y: number }>();
  private spareAcid(ctx: Turn): void {
    const w = this.world;
    // Those about to cast it too: the wave's order of the same turn, behind the cast, ended it at once.
    const casts = (c: Command) => c.kind === 'ability' && c.name === 'acidedissolvant';
    const casting = new Set(ctx.out.filter(casts).flatMap((c) => c.ids));
    const acid = ctx.mine.filter((u) => u.acid || casting.has(u.id) || (u.order?.kind === 'cast' && u.order.ability === 'acidedissolvant'));
    for (const [id, to] of this.later) {
      const u = w.entities.get(id);
      if (u && acid.includes(u)) continue;
      this.later.delete(id);
      if (u && !u.order && !this.wave.has(id) && !ctx.out.some((c) => c.ids.includes(id))) ctx.out.push({ player: this.player, kind: 'move', ids: [id], ...to });
    }
    if (!acid.length) return;
    const risk = new Set(acid.filter((u) => this.fled.has(u.id) || (u.hp * 2 < u.maxHp && w.tick - u.lastHit < ticks(2))).map((u) => u.id));
    const kept = new Set(acid.map((u) => u.id));
    const orders = ctx.out.splice(0).flatMap((c) => {
      if (casts(c) || !c.ids.some((id) => kept.has(id))) return [c];
      const leaves = c.kind === 'move' || c.kind === 'smart' || (c.kind === 'attack' && c.target === undefined) || (c.kind === 'ability' && c.name === 'explosioncuve');
      const ids = c.ids.filter((id) => !kept.has(id) || (leaves && risk.has(id)));
      // Out of the wave, the order is given once: kept for later.
      if (c.kind === 'move' || (c.kind === 'attack' && c.target === undefined)) for (const id of c.ids) if (kept.has(id) && !risk.has(id) && !this.wave.has(id)) this.later.set(id, { x: c.x, y: c.y });
      return ids.length ? [{ ...c, ids }] : [];
    });
    ctx.out.push(...orders);
  }

  /**
   * Backlog 443 (Adrien, Discord 21/12, from the normal AI up): a unit of ours caught in a zone that hurts it walks out
   * of it instead of standing in it. Toxic clouds (by the unit's edge), Pluies de feu, Tempêtes de Zeus brewing, Tirs
   * d'obus and Canon orbital shots (by its centre) strike friend and foe, whoever cast them; an enemy Tempête de sable
   * keeps ranged weapons from firing, so only those that shoot from afar leave it. Away from the zone's centre, unless
   * that way leads to the enemy, off the map's edge into the zone or onto ground it cannot stand on: then towards home,
   * else sideways. One already walking to a point out of every zone keeps that order, no other this turn (or the
   * mining or the wave sent it back in each think). Not a unit that cannot walk now (held, frozen, rooted, burrowed,
   * in stone, busy, still) nor one inside something. The ids it keeps on their way out, given nothing else.
   * Nor one whose order takes it out anyway (review 0.9.292: `orders`, this turn's, were lost to the walk out): a god
   * going home by a spell, a builder on its way to a site clear of every zone.
   */
  private dodge(mine: Entity[], home: Entity, skip: Set<number>, orders: Command[]): { out: Command[]; kept: number[] } {
    const out: Command[] = [];
    const kept: number[] = [];
    if (this.easy) return { out, kept };
    const w = this.world;
    // `harm`: what it still has to deal, armour aside (`share`: in hundredths of the unit's full hit points).
    const all: { x: number; y: number; r: number; edge?: boolean; harm: number; share?: boolean }[] = [
      ...w.clouds.map((c) => ({ x: c.x, y: c.y, r: c.r, edge: true, harm: c.damage * c.hits })),
      ...w.rains.map((c) => ({ x: c.x, y: c.y, r: c.r, harm: c.damage * c.hits })),
      ...w.zeus.map((c) => ({ x: c.x, y: c.y, r: c.r, harm: c.damage, share: true })),
      ...w.shells.map((s) => ({ x: s.x, y: s.y, r: toFp(ABILITIES.tirobus.radius!), harm: ABILITIES.tirobus.damage! * s.hits })),
      ...w.strikes.map((s) => ({ x: s.x, y: s.y, r: toFp(ABILITIES.canonorbital.radius!), harm: ABILITIES.canonorbital.damage! })),
    ];
    // Its own side's too: nobody shoots out of one (Adrien 22/12).
    const storms = w.storms;
    if (!all.length && !storms.length) return { out, kept };
    const within = (u: Entity, x: number, y: number, margin = 0) => {
      const z = all.find((z) => dist(x, y, z.x, z.y) <= z.r + (z.edge ? u.radius : 0) + margin);
      if (z || !storms.length) return z;
      const a = w.weapon(u);
      return a && !isMelee(a.second ?? a) ? storms.find((z) => dist(x, y, z.x, z.y) <= z.r + margin) : undefined;
    };
    // A site no zone touches, the ground beside it where its builder stands neither.
    const clear = (u: Entity, o: { type: string; tx: number; ty: number }) => {
      const size = (DEFS[o.type] as BuildingDef).size;
      return !within(u, o.tx * FP + idiv(size * FP, 2), o.ty * FP + idiv(size * FP, 2), idiv(size * 3 * FP, 4) + FP);
    };
    const foes = this.visibleFoes().filter((e) => e.def.kind === 'unit');
    const [mx, my] = [(w.map.width - 0.5) * FP, (w.map.height - 0.5) * FP];
    for (const u of mine) {
      if (u.def.kind !== 'unit' || u.hp <= 0 || u.inside || skip.has(u.id)) continue;
      // A Réservoir's Acide would end: only out of what would kill it (backlog 756).
      if (u.acid && all.reduce((n, z) => n + (dist(u.x, u.y, z.x, z.y) <= z.r + (z.edge ? u.radius : 0) ? (z.share ? idiv((u.maxHp + u.maxShield) * z.harm, 100) : z.harm) : 0), 0) < u.hp) continue;
      const z = within(u, u.x, u.y);
      if (!z || u.speed <= 0 || u.held > 0 || u.frozen > 0 || u.rooted > 0 || u.burrowed || u.statue > 0 || w.busy(u)) continue;
      if (orders.some((c) => (c.kind === 'ability' ? c.name === 'retourasgaard' || c.name === 'voyage' : c.kind === 'build' && !c.queue && clear(u, c)) && 'ids' in c && c.ids.includes(u.id))) continue;
      if ((u.order?.kind === 'move' && !within(u, u.order.x, u.order.y)) || (u.order?.kind === 'build' && clear(u, u.order))) {
        kept.push(u.id);
        continue;
      }
      const far = z.r + u.radius + FP;
      const point = (dx: number, dy: number): [number, number] | undefined => {
        if (dx === 0 && dy === 0) return undefined;
        const d = dist(0, 0, dx, dy);
        const x = Math.min(Math.max(z.x + idiv(dx * far, d), FP / 2), mx);
        const y = Math.min(Math.max(z.y + idiv(dy * far, d), FP / 2), my);
        // Out of every zone, not only this one (two clouds side by side sent it from one into the other).
        if (within(u, x, y)) return undefined;
        if (!soars(u) && !w.grid.stands(Math.floor(x / FP), Math.floor(y / FP))) return undefined;
        return [x, y];
      };
      const [ax, ay] = [u.x - z.x, u.y - z.y];
      // The enemies about, by their centre: away from the zone must not be into them.
      const near = foes.filter((e) => dist(e.x, e.y, u.x, u.y) <= 9 * FP);
      const [fx, fy] = near.length ? [idiv(near.reduce((t, e) => t + e.x - u.x, 0), near.length), idiv(near.reduce((t, e) => t + e.y - u.y, 0), near.length)] : [0, 0];
      const towards = ax * fx + ay * fy > 0;
      const [hx, hy] = [home.x - z.x, home.y - z.y];
      // Home across the zone (the unit on its far side): sideways first, not through it.
      const across = ax * hx + ay * hy < 0;
      const to = (!towards ? point(ax, ay) : undefined) ?? (across ? undefined : point(hx, hy)) ?? point(-ay, ax) ?? point(ay, -ax) ?? (across ? point(hx, hy) : undefined) ?? point(ax, ay);
      if (to) out.push({ player: this.player, kind: 'move', ids: [u.id], x: to[0], y: to[1] });
    }
    return { out, kept };
  }

  /**
   * A change of plan on early signs, after StarCraft II's melee AI (likely rushing, don't rush), once a game:
   * - the enemy likely rushing (three production buildings before minute 4, or its army known over
   *   twice ours, four of them at least): the strategy that strikes latest, its natural two minutes later and a defence first (braced);
   * - an early strike of ours (minute 6 or sooner) against three production buildings or an armed building before
   *   minute 5: the strategy that strikes next after it (a timing attack instead of a rush).
   * The Dieux' production is their Porte and gods: only the army counts for them.
   */
  private rethink(s: ReturnType<AI['survey']>): void {
    if (this.switched || this.easy || this.doctrine === LEGACY) return;
    const w = this.world;
    const minute = s.minute;
    if (minute >= 5) return;
    const faction = w.players[this.player].faction;
    const list = STRATEGIES[faction] ?? [];
    let producers = 0;
    let armed = false;
    for (const e of w.entities.values()) {
      if (e.def.kind !== 'building' || !w.hostile(e.owner, this.player)) continue;
      const of = FACTIONS[w.players[e.owner].faction];
      if (!of.gods && e.type === of.barracks) producers++;
      // A defence, not a headquarters nor a supply building (the Dieux' Porte and Branches shoot).
      if (e.buildLeft === 0 && !!w.fightsWith(e) && !kin(e, of.hq) && e.type !== of.outpost && !kin(e, of.supply)) armed = true;
    }
    const ours = this.power(s.army.map((u) => [u.hp + u.shield, this.dps(u)]));
    const theirs = this.knownPower();
    // Not two before 2:20 as in SC2: that is the Humains' usual opening here.
    const rushing = (minute < 4 && producers >= 3) || (this.foes.size >= 4 && theirs > 2 * ours);
    const attack = this.strategy.attackMinute ?? 0;
    let next: Strategy | undefined;
    if (rushing) {
      next = [...list].sort((a, b) => (b.attackMinute ?? 0) - (a.attackMinute ?? 0) || (a.id < b.id ? -1 : 1))[0];
      this.braced = true;
    } else if (attack && attack <= 6 && (producers >= 3 || armed)) next = list.filter((x) => (x.attackMinute ?? 0) > attack).sort((a, b) => (a.attackMinute ?? 0) - (b.attackMinute ?? 0) || (a.id < b.id ? -1 : 1))[0];
    if (!rushing && !next) return;
    this.switched = true;
    if (!next || next.id === this.strategy.id) return;
    this.strategy = next;
    this.armyList = armyOf(faction, next, (t) => !w.lacks(this.player, t));
    this.researchList = [...new Set([...(next.research ?? []), ...(RESEARCH[faction] ?? [])])];
    if (next.wave) this.plan = { ...this.plan, wave: next.wave, waveGrowth: next.waveGrowth ?? this.plan.waveGrowth };
    if (next.gods) this.gods = [...next.gods];
  }

  /** What the scouts see of the enemy's army, kept at its most of each type, and the army aimed at bent by it. */
  private scout(): void {
    const w = this.world;
    // The read of the enemy (strategy.ts, remember), every five seconds: the Humans too, whose AI is otherwise the old one.
    const humans = this.faction === FACTIONS.humains;
    if ((this.doctrine !== LEGACY || humans) && w.tick - this.readAt >= ticks(5)) {
      this.readAt = w.tick;
      const now = new Map<string, number>();
      for (const e of w.entities.values()) {
        if (!w.hostile(e.owner, this.player) || !w.sees(this.player, e)) continue;
        // Only units that fight: three unarmed Espions seen turned the Isdaris' shares towards anti-air for the rest of
        // the game (Codex review, point 4; a read of unarmed scouts counters nothing).
        if (e.def.kind === 'unit' && !(e.def as UnitDef).worker && w.fightsWith(e)) now.set(e.type, (now.get(e.type) ?? 0) + 1);
        // A building that trains flyers, seen: a few of them guessed before they come.
        const flyer = e.def.kind === 'building' && e.buildLeft === 0 ? (e.def as BuildingDef).trains?.find((t) => (DEFS[t] as UnitDef | undefined)?.flying && arms((DEFS[t] as UnitDef).attack)) : undefined;
        if (flyer) now.set(flyer, Math.max(now.get(flyer) ?? 0, this.doctrine === LEGACY ? 2 : COUNTER_MIN));
      }
      remember(this.seen, now);
      // The army's shares follow the read, every ten seconds (blended by how sure it is: no turn at one unit seen).
      // The read the shares follow is kept COUNTER_LOCK minutes (SC2's late game keeps a composition 10 min), unless
      // flyers came to a third of what is seen (a must-switch: anti-air); new units unlocked join every ten seconds.
      const flyers = (m: Seen) => { let a = 0, t = 0; for (const [k, n] of m) { const d = DEFS[k] as UnitDef | undefined; if (!d || d.worker || n < COUNTER_MIN) continue; t += n; if (d.flying) a += n; } return a * 3 >= t && t > 0; };
      if (w.tick - this.lockAt >= ticks(COUNTER_LOCK * 60) || (flyers(this.seen) && !flyers(this.locked)) || !confidence(this.locked)) {
        this.locked = new Map(this.seen);
        if (confidence(this.locked)) this.lockAt = w.tick;
      }
      if (this.doctrine !== LEGACY && w.tick - this.listAt >= ticks(10)) {
        this.listAt = w.tick;
        this.armyList = adapt(armyOf(w.players[this.player].faction, this.strategy, (t) => !w.lacks(this.player, t)), this.locked, this.doctrine.counterRanged);
      }
    }
    if (this.doctrine === LEGACY) return;
    // The enemy's fighters and armed buildings, as last seen, for `sends` (dominates keeps the same memory).
    this.knowFoes();
  }

  /**
   * The scout: a worker (then the fastest soldier at home, or the camp's spy) tours the enemy's start and its
   * expansions, the nearest first, and comes back; it skips a stop where something that can shoot it is near or once
   * hit, and goes home below half its hit points. Taken out of the workers and the army while it tours. What it sees
   * fills the memory the production reads (scout): with the army alone, nothing before the first fight.
   */
  private scouting(s: ReturnType<AI['survey']>): void {
    // Not the Isdaris: with a worker less mining early, their second Récepteur came at 21 minutes, not 12, and their
    // supply was full before their tech (the Psycho-assembleur test).
    if (SCOUT === 'none' || this.easy || this.faction === FACTIONS.isdaris) return;
    const w = this.world;
    let u = this.scoutId ? w.entities.get(this.scoutId) : undefined;
    if (this.scoutId && (!u || u.hp <= 0 || u.owner !== this.player)) {
      this.scoutId = 0;
      u = undefined;
      this.tourAt = w.tick + ticks((SCOUT_EVERY * 60) / 2);
    }
    if (!u && this.tourAt < 0) this.tourAt = ticks(SCOUT_FIRST * 60);
    if (!u && w.tick >= this.tourAt) {
      const foes = w.players.filter((p) => w.hostile(p.id, this.player));
      const stops: { x: number; y: number }[] = [];
      for (const p of foes) {
        const hq = DEFS[FACTIONS[p.faction].hq] as BuildingDef;
        for (const [tx, ty] of [startSite(w, p.id), ...expansions(w, p.id).slice(0, 2)].filter((t): t is [number, number] => !!t)) stops.push({ x: (tx + hq.size / 2) * FP, y: (ty + hq.size / 2) * FP });
      }
      const first = stops[0];
      const by = (list: Entity[]) => (first ? [...list].sort((a, b) => dist(a.x, a.y, first.x, first.y) - dist(b.x, b.y, first.x, first.y) || a.id - b.id)[0] : undefined);
      // Z (équilibreur 05/12): its Espion scouts, the upgrades notably, till it is a Méga-espion (then a hunter).
      const spy = SCOUT === 'spy' || (this.faction === FACTIONS.z && !w.level(this.player, 'megaespion')) ? by(s.army.filter((e) => SPIES.includes(e.type))) : undefined;
      // A soldier only out of four at home at least: never the last ones (a lone soldier waiting for the last units).
      const atHome = s.army.filter((e) => !this.wave.has(e.id) && !!w.fightsWith(e) && dist(e.x, e.y, s.home.x, s.home.y) < 20 * FP);
      const fastest = atHome.length >= 4 ? [...atHome].sort((a, b) => b.speed - a.speed || a.id - b.id)[0] : undefined;
      const worker = this.toured === 0 ? by(s.serfs.filter((e) => e.order?.kind === 'gather' && e.carry === 0)) : undefined;
      u = spy ?? worker ?? fastest;
      if (u && stops.length) {
        this.scoutId = u.id;
        this.stops = stops;
        this.scoutHp = u.hp + u.shield;
        this.stopAt = w.tick;
        this.wave.delete(u.id);
        this.toured++;
      } else {
        u = undefined;
        this.tourAt = w.tick + ticks(30);
      }
    }
    // The Z Espion turned Méga-espion: a hunter now (hunt), its tour over.
    if (u && u.type === 'zespion' && w.level(this.player, 'megaespion')) {
      this.scoutId = 0;
      this.tourAt = w.tick + ticks(SCOUT_EVERY * 60);
      return;
    }
    if (!u) return;
    // Out of the workers and the army while it tours.
    const id = u.id;
    s.serfs = s.serfs.filter((e) => e.id !== id);
    if (s.builders !== s.serfs) s.builders = s.builders.filter((e) => e.id !== id);
    s.army = s.army.filter((e) => e.id !== id);
    const hp = u.hp + u.shield;
    const hit = hp < this.scoutHp;
    this.scoutHp = hp;
    const air = flies(u);
    const danger = [...w.entities.values()].some((e) => {
      // Not the enemy's workers: they mine on.
      if (!w.hostile(e.owner, this.player) || !w.sees(this.player, e) || (e.def as UnitDef).worker) return false;
      const a = w.fightsWith(e);
      return !!a && reaches(a, air) && dist(e.x, e.y, u!.x, u!.y) <= (a.range + 4) * FP;
    });
    const stop = this.stops[0];
    if (stop && (hit || danger || dist(u.x, u.y, stop.x, stop.y) < 5 * FP || w.tick - this.stopAt >= ticks(SCOUT_STOP))) {
      this.stops.shift();
      this.stopAt = w.tick;
    }
    const next = this.stops[0];
    if (!next || 2 * hp < u.maxHp + u.maxShield) {
      // Back: a worker to a field by a base, the others to the rally point.
      const bases = s.buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
      const f = (u.def as UnitDef).worker ? this.closestField(u, bases, () => true, false, true) : undefined;
      s.out.push(f ? { player: this.player, kind: 'smart', ids: [id], x: f.x, y: f.y, target: f.id } : { player: this.player, kind: 'move', ids: [id], x: s.rally.x, y: s.rally.y });
      this.scoutId = 0;
      this.tourAt = w.tick + ticks(SCOUT_EVERY * 60);
      return;
    }
    if (!(u.order?.kind === 'move' && dist(u.order.x, u.order.y, next.x, next.y) < FP)) s.out.push({ player: this.player, kind: 'move', ids: [id], x: next.x, y: next.y });
  }

  /** What this turn starts from: our units and buildings, the bank (less what builders walking to a site will spend). */
  private survey(mine: Entity[], home: Entity) {
    const w = this.world;
    const f = this.faction;
    // Z drones working an Assimilateur (in it or on their way) no longer mine: counted apart, and replaced.
    const works = (e: Entity) => {
      const b = w.entities.get(e.inside || (e.order?.kind === 'enter' ? e.order.target : 0));
      return !!b && !!(b.def as BuildingDef).energyRate;
    };
    const serfs = mine.filter((e) => e.type === f.worker && !works(e));
    // Dieux: Gaïa places every building (balance designer, mail of 2026-11-28); the gods stay home, out of the army.
    const builders = f.builder ? mine.filter((e) => e.type === f.builder || (e.def as UnitDef).builds) : serfs;
    const gods = mine.filter((e) => f.gods?.includes(e.type));
    // Invisible units (Isdaris Assassins) do not join waves: they raid the enemy workers on their own.
    const raiders = mine.filter((e) => e.def.kind === 'unit' && (e.def as UnitDef).cloaked);
    // The floating Orbe plasma (équilibreur 26/11) is a defence, not a soldier: it stays where it was raised.
    // Équilibreur 05/12: the hunters (HUNTERS) out of the army, all of them in it while the base is in danger; a unit of
    // a wave stays in it.
    if (this.danger || this.easy) this.hunting.clear();
    const hunters = this.danger || this.easy ? [] : mine.filter((e) => e.def.kind === 'unit' && !(e.def as UnitDef).worker && !(e.def as UnitDef).cloaked && !this.wave.has(e.id) && !this.strike.has(e.id) && !!this.hunter(e, mine));
    const hunts = new Set(hunters.map((e) => e.id));
    // The rush's strike group (flyBarracks) fights on its own; back to the army when the base is in danger.
    if (this.danger) [this.strike, this.strikeAt] = [new Set(), undefined];
    // The units out of the Caserne volante landed on its rush join the strike group before any wave takes them.
    const fl = this.flyer;
    const post = fl?.rush && fl.rush !== 'due' ? w.entities.get(fl.id) : undefined;
    if (!this.danger && this.strikeAt === undefined && post?.type === 'casernevolante' && post.tx === fl!.rush![0] && post.ty === fl!.rush![1]) {
      for (const e of mine) if (e.def.kind === 'unit' && !(e.def as UnitDef).worker && !(e.def as UnitDef).cloaked && !flies(e) && !e.inside && e.order?.kind !== 'enter' && !!w.fightsWith(e) && !this.wave.has(e.id) && !hunts.has(e.id) && dist(e.x, e.y, post.x, post.y) < 8 * FP) this.strike.add(e.id);
    }
    const strikers = mine.filter((e) => this.strike.has(e.id));
    this.strike = new Set(strikers.map((e) => e.id));
    // A machine a worker of ours is repairing (a Transporteur, Adrien 21/12, Q62) waits for it, out of the army.
    const mended = new Set(mine.flatMap((e) => (e.order?.kind === 'repair' ? [e.order.target] : [])));
    const army = mine.filter((e) => e.def.kind === 'unit' && !(e.def as UnitDef).worker && !(e.def as UnitDef).cloaked && !(e.def as UnitDef).trains && !e.inside && e.type !== 'orbemob' && e.type !== 'casernevol' && !CARRIERS.includes(e.type) && !hunts.has(e.id) && !this.strike.has(e.id) && !mended.has(e.id));
    const buildings = mine.filter((e) => e.def.kind === 'building');
    // A building turned into another (Récepteur armé…) still counts as what it was.
    const count = (type: string) => buildings.filter((b) => b.type === type || (DEFS[type] as BuildingDef | undefined)?.morphs?.includes(b.type)).length + (type === 'orbe' ? mine.filter((e) => e.type === 'orbemob').length : 0) + (type === 'caserne' || type === 'casernevolante' ? mine.filter((e) => e.type === 'casernevol').length : 0) + builders.reduce((n, s) => n + [s.order, ...s.next].filter((o) => o?.kind === 'build' && o.type === type).length, 0);
    const p = w.players[this.player];
    // Resources promised to serfs walking to a construction site are already spent.
    let minerals = p.minerals;
    let promisedEnergy = 0;
    for (const s of builders) {
      for (const o of [s.order, ...s.next]) {
        if (o?.kind !== 'build') continue;
        // An Isdaris robot pays a third more than the building (fiche 2010) when it beams it down.
        const cost = s.def.kind === 'unit' && (DEFS[o.type] as BuildingDef).faction === 'isdaris' ? w.beaconCost(DEFS[o.type] as BuildingDef) : (DEFS[o.type] as BuildingDef).cost;
        minerals -= cost.minerals;
        promisedEnergy += cost.energy;
      }
    }
    const supply = queuedSupply(w, this.player);
    // Armed flyers only: one unarmed scout seen once (an Isdaris Espion, a Corbeau, a Z Espion) turned the AI to
    // anti-air units and weapons for the rest of the game.
    const flyersSeen = [...w.entities.values()].filter((e) => w.hostile(e.owner, this.player) && flies(e) && !!w.fightsWith(e) && w.sees(this.player, e)).length;
    // Forgotten after three minutes without one (a Chimère seen once at minute 6 kept the Humans to anti-air units and
    // no Phalangiste nor Légionnaire for the rest of the game).
    if (flyersSeen) this.airSeen = w.tick;
    else if (w.tick - this.airSeen > ticks(180)) this.enemyAir = 0;
    this.enemyAir = Math.max(this.enemyAir, flyersSeen);
    const antiAir = Math.min(BALANCE.ai.antiAir.max, Math.ceil(this.enemyAir / BALANCE.ai.antiAir.per));
    const minute = w.tick / ticks(60);
    // An enemy building that trains invisible units (SC2's detection dangers), or one of them seen: not the faction alone.
    const enemyCloaks = this.doctrine === LEGACY ? w.players.some((o) => w.hostile(o.id, this.player) && FACTIONS[o.faction].army.some(([t]) => (DEFS[t] as UnitDef).cloaked)) : [...w.entities.values()].some((e) => w.hostile(e.owner, this.player) && ((e.def.kind === 'building' && e.buildLeft === 0 && !!(e.def as BuildingDef).trains?.some((t) => (DEFS[t] as UnitDef | undefined)?.cloaked)) || ((e.def as UnitDef).cloaked && w.sees(this.player, e))));
    const free = supply.max - supply.used;
    const rally = this.rallyPoint(home);
    const out: Command[] = [];
    return { w, f, p, mine, home, serfs, builders, gods, raiders, hunters, strikers, army, buildings, count, supply, minute, antiAir, enemyCloaks, free, rally, out, minerals, energy: p.energy - promisedEnergy };
  }

  /** Idle workers, abandoned construction sites, Z repairs. */
  private tend(ctx: Survey & { low: number }): void {
    const { f, serfs, buildings } = ctx;
    // Idle serfs go mining.
    // Not to a field under an enemy's armed building: the fields near home mined out, each idle worker in turn walked
    // to the minerals under the enemy's towers and died.
    const w0 = this.world;
    // The field, or halfway from home to it (a field past a ramp a Fortin holds).
    // (the base nearest the field, where its minerals go).
    const bases = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
    const dropAt = (e: Entity) => bases.reduce((a, b) => (dist(b.x, b.y, e.x, e.y) < dist(a.x, a.y, e.x, e.y) ? b : a), bases[0] ?? ctx.home);
    // The road the workers really take, not a straight line (a Fortin over the only ramp, off the line's middle).
    // From the worker too, when far from that base (sent from the main across a pass to the expansion's fields).
    // The field's own share (under a gun, or its road from its base) is the same for every worker: asked once a thought,
    // not once a worker and a field (backlog 152). The worker's share, its own road when far, is asked each time.
    const held = new Map<number, boolean>();
    const guarded = (e: Entity, from?: Entity) => {
      let own = held.get(e.id);
      if (own === undefined) held.set(e.id, (own = this.underFire(e) || this.exposedRoad(dropAt(e), e)));
      return own || (!!from && dist(from.x, from.y, e.x, e.y) > 12 * FP && this.exposedRoad(from, e));
    };
    // The roads to the fields are the cost of this (backlog 152, piste 4): six a worker, 2 to 3 ms each when long or
    // when there is none (the search floods the region), so one worker alone made a thought of 13 to 18 ms. A thought
    // searches `fieldRoads` of them at most, and stops at the first long one: the worker being weighed takes the best
    // road known so far, or waits for the next thought, half a second later, when none is (the roads searched are
    // remembered, wayLength). The next thought goes on after the one left waiting: one whose roads are never known
    // (it walks, and no field is in reach) must not keep the others waiting.
    const counted = this.k.fieldRoads !== Infinity;
    this.roadsLeft = this.k.fieldRoads;
    this.short = false;
    const field = (s: Entity, by: Entity[], ok: (e: Entity) => boolean) => this.closestField(s, by, ok, counted);
    for (const s of [...serfs.filter((s) => s.id > this.waited), ...serfs.filter((s) => s.id <= this.waited)]) {
      if (this.short) break;
      // One mining a field under fire (the simulation moved it on to the next field when its own ran out) goes to a
      // safe one, if any.
      const target = s.order?.kind === 'gather' ? w0.entities.get(s.order.target) : undefined;
      if (target && guarded(target, s) && s.carry === 0) {
        const safe = field(s, bases, (e) => !this.failed.get(s.id)?.has(e.id) && !guarded(e, s));
        if (this.short && (this.waited = s.id)) break;
        // None safe left: it stops rather than walk under the guns.
        ctx.out.push(safe ? { player: this.player, kind: 'smart', ids: [s.id], x: safe.x, y: safe.y, target: safe.id } : { player: this.player, kind: 'stop', ids: [s.id] });
        continue;
      }
      // One going to a field far from every finished base (the simulation's own pick when its field ran out, by the
      // straight line: over the main's cliff to the expansion's minerals, no Conseil there) mines by a base instead.
      if (target && s.order?.kind === 'gather' && s.order.phase === 'go' && s.carry === 0 && bases.length && !this.byBase(target, bases)) {
        const by = field(s, bases, (e) => !this.failed.get(s.id)?.has(e.id) && !guarded(e, s));
        if (this.short && (this.waited = s.id)) break;
        if (by) ctx.out.push({ player: this.player, kind: 'smart', ids: [s.id], x: by.x, y: by.y, target: by.id });
        continue;
      }
      if (s.order) continue;
      // None left by a base: the nearest safe one anywhere, mined from afar until a base rises by it (backlog 136:
      // 24 to 39 workers idle while 90 fields stood elsewhere on the map, no income for the next base).
      const open = (e: Entity) => e.amount > 0 && !this.failed.get(s.id)?.has(e.id);
      const near = field(s, bases, (e) => !this.failed.get(s.id)?.has(e.id) && !guarded(e, s));
      if (this.short && (this.waited = s.id)) break;
      const f = near ?? this.closestField(s, [], (e) => open(e) && !guarded(e, s));
      // Every field left behind a gun: the waves go for the gun nearest home first, to open a road (enemyTarget).
      if (!f && this.blocker === undefined && w0.listed().fields.some((e) => e.amount > 0)) this.blocker = this.nearestGun(ctx.home);
      if (f) ctx.out.push({ player: this.player, kind: 'smart', ids: [s.id], x: f.x, y: f.y, target: f.id });
    }

    // Told to stay where it builds: with no order queued, one behind its building as the camera sees it walks round to the
    // front once done (World, `construct`), a second or two lost from one corner of the map and not from the other.
    for (const s of serfs) {
      const site = s.order?.kind === 'construct' && !s.next.length ? w0.entities.get(s.order.target) : undefined;
      if (site && w0.reachRect(s, site.tx, site.ty, (site.def as BuildingDef).size)) ctx.out.push({ player: this.player, kind: 'move', ids: [s.id], x: s.x, y: s.y, queue: true });
    }

    // Workers over two a field at one base go to a finished base with fewer (SC2's balancing across bases): one a turn,
    // an empty-handed one on its way out to its field.
    if (!this.easy && this.doctrine !== LEGACY && bases.length > 1) {
      const fieldsBy = new Map<number, number>();
      const workersBy = new Map<number, number>();
      // A field belongs to its nearest base only (one between two counted at both sent workers to and fro).
      const baseOf = (f: Entity) => bases.filter((b) => dist(b.x, b.y, f.x, f.y) < 12 * FP).sort((a, b) => dist(a.x, a.y, f.x, f.y) - dist(b.x, b.y, f.x, f.y) || a.id - b.id)[0];
      for (const e of w0.listed().fields) {
        const b = baseOf(e);
        if (b) fieldsBy.set(b.id, (fieldsBy.get(b.id) ?? 0) + 1);
      }
      for (const s of serfs) {
        const t = s.order?.kind === 'gather' ? w0.entities.get(s.order.target) : undefined;
        const b = t && baseOf(t);
        if (b) workersBy.set(b.id, (workersBy.get(b.id) ?? 0) + 1);
      }
      const room = (b: Entity) => 2 * (fieldsBy.get(b.id) ?? 0) - (workersBy.get(b.id) ?? 0);
      const from = bases.find((b) => room(b) < 0);
      const to = bases.filter((b) => room(b) > 1 && !this.underFire(b)).sort((a, b) => room(b) - room(a) || a.id - b.id)[0];
      const mover = from && to && serfs.find((s) => s.order?.kind === 'gather' && s.order.phase === 'go' && s.carry === 0 && (() => { const f = w0.entities.get((s.order as { target: number }).target); return !!f && baseOf(f) === from; })() && !ctx.out.some((c) => c.ids.includes(s.id)));
      const there = mover && field(mover, [to], (e) => !guarded(e, mover));
      if (mover && there) ctx.out.push({ player: this.player, kind: 'smart', ids: [mover.id], x: there.x, y: there.y, target: there.id });
    }

    // A worker that has not moved for STUCK_SECONDS on its way to a field (it can stand on the field's corner, out of
    // reach of it, for good: twenty Dieux esprits on one field on L'Anneau mined nothing for 20 minutes) goes to another.
    const seen = new Set<number>();
    for (const s of serfs) {
      const o = s.order;
      if (o?.kind !== 'gather' || o.phase !== 'go' || s.carry > 0) continue;
      seen.add(s.id);
      const last = this.walking.get(s.id);
      if (!last || last.x !== s.x || last.y !== s.y) {
        this.walking.set(s.id, { x: s.x, y: s.y, since: this.world.tick });
        continue;
      }
      if (this.world.tick - last.since < ticks(STUCK_SECONDS)) continue;
      // Waiting by a field another worker mines is not being stuck.
      const field = this.world.entities.get(o.target);
      if (field && this.world.reachRect(s, field.tx, field.ty, 1)) continue;
      const failed = this.failed.get(s.id) ?? new Set<number>();
      this.failed.set(s.id, failed.add(o.target));
      // Only a field nearby (as the sim's own search, 12 tiles): never off to the other end of the map.
      // Not one under an enemy's guns either.
      const f = this.nearest(s, (e) => e.type === 'minerai' && !failed.has(e.id) && !e.miner && dist(e.x, e.y, s.x, s.y) < STUCK_REACH * FP && !guarded(e));
      if (f) ctx.out.push({ player: this.player, kind: 'smart', ids: [s.id], x: f.x, y: f.y, target: f.id });
      this.walking.delete(s.id);
    }
    for (const id of this.walking.keys()) if (!seen.has(id)) this.walking.delete(id);
    // Back to work (mining, carrying), or dead: its failures are forgotten.
    for (const id of this.failed.keys()) {
      const s = this.world.entities.get(id);
      if (!s || s.carry > 0) this.failed.delete(id);
    }

    // No base left (a headquarters to raise again), or the mineral line down to two with no drone to be had (its price
    // or the supply for it short):
    // the drones in an Assimilateur come out.
    const workerCost = (DEFS[f.worker] as UnitDef).cost.minerals;
    const dry = serfs.filter((s) => s.order?.kind === 'gather').length < 3 && (ctx.p.minerals < workerCost || ctx.free <= 0);
    if (!this.settled(ctx.home) || dry) for (const b of buildings) if ((b.def as BuildingDef).energyRate && (b.def as BuildingDef).bunker && this.world.load(b) > 0) ctx.out.push({ player: this.player, kind: 'unload', ids: [b.id] });
    // Z: three drones work each Assimilateur (notice), taken from the mineral line, which keeps half the plan's drones
    // (raided down to three, all three went into it: no minerals came in again to replace them).
    let miners = serfs.filter((s) => s.order?.kind === 'gather').length;
    // Energy piling up while minerals are short (the Humains sat on 1 000 to 1 900 energy from minute 5 to 12, three
    // Casernes idle for minerals, 16 serfs in their Mines): the crews come out one building a turn, back in once the
    // energy is down to GLUT_LOW. Not the Isdaris, whose research and advanced units starve without it (arena: 39 to 30
    // wins in 100 with it).
    const p = this.world.players[this.player];
    if (p.energy >= GLUT_HIGH && p.minerals < 400 && this.faction !== FACTIONS.isdaris) this.glut = true;
    else if (p.energy < GLUT_LOW) this.glut = false;
    if (this.glut && !dry) {
      const full = buildings.find((b) => (b.def as BuildingDef).energyRate && (b.def as BuildingDef).bunker && this.world.load(b) > 0);
      if (full) ctx.out.push({ player: this.player, kind: 'unload', ids: [full.id] });
    }
    for (const b of buildings.filter((b) => !this.glut && b.buildLeft === 0 && (b.def as BuildingDef).energyRate && (b.def as BuildingDef).bunker && this.settled(ctx.home) && !dry)) {
      const coming = ctx.mine.filter((s) => s.order?.kind === 'enter' && s.order.target === b.id).length;
      for (let n = this.world.room(b) - this.world.load(b) - coming; n > 0 && miners > this.plan.serfs / 2; n--, miners--) {
        const s = this.builder(serfs.filter((s) => s.order?.kind === 'gather' && !ctx.out.some((c) => c.ids.includes(s.id))), [b.tx, b.ty], (b.def as BuildingDef).size);
        if (!s) break;
        ctx.out.push({ player: this.player, kind: 'smart', ids: [s.id], x: b.x, y: b.y, target: b.id });
      }
    }

    // Abandoned construction sites (builder killed) get a new serf. Warped buildings build themselves.
    for (const site of buildings.filter((b) => b.buildLeft > 0 && !(b.def as BuildingDef).warp && !(b.def as BuildingDef).absorbs)) {
      if (serfs.some((s) => s.order?.kind === 'construct' && s.order.target === site.id)) continue;
      const s = this.builder(serfs, [site.tx, site.ty], (site.def as BuildingDef).size, !this.settled(ctx.home));
      if (s) ctx.out.push({ player: this.player, kind: 'smart', ids: [s.id], x: site.x, y: site.y, target: site.id });
    }

    // A worker that can repair (drone, serf, esprit) repairs a building that has lost 40 % of its hit points, one each, with minerals to spare.
    // From the turn's budget (less what sites are promised and repairs under way will cost), above the worker's price
    // kept; what it will cost is taken from that budget at once.
    // Not with no base: the repair took the price of the headquarters to raise again.
    // Not the Isdaris robots, which mend only one another (équilibreur 05/12).
    if (REPAIR[f.worker] && !REPAIR[f.worker].only && this.settled(ctx.home)) {
      for (const b of buildings.filter((b) => b.buildLeft === 0 && b.hp < (b.maxHp * 6) / 10)) {
        const part = (n: number) => Math.ceil((n * REPAIR[f.worker].percent * (b.maxHp - b.hp)) / (100 * b.maxHp));
        const cost = part((b.def as BuildingDef).cost.minerals);
        const energy = part((b.def as BuildingDef).cost.energy);
        // Its energy too, from what the sites are not promised.
        if (ctx.minerals - ctx.low - cost < 200 || ctx.energy < energy) continue;
        if (serfs.some((s) => s.order?.kind === 'repair' && s.order.target === b.id)) continue;
        const s = this.builder(serfs.filter((s) => s.order?.kind === 'gather'), [b.tx, b.ty], (b.def as BuildingDef).size);
        if (!s) continue;
        ctx.out.push({ player: this.player, kind: 'repair', ids: [s.id], target: b.id });
        ctx.minerals -= cost;
        ctx.energy -= energy;
      }
    }
    // The Moissonneur mends a Transporteur too (Adrien 21/12, Q62): one below 60 % near home and out of the fight for
    // 5 s gets the nearest Moissonneur at work, with minerals to spare.
    const only = REPAIR[f.worker]?.only;
    if (only && this.settled(ctx.home)) {
      const home = ctx.home;
      const sent = new Set<number>(); // one Moissonneur to one Transporteur (Codex)
      for (const t of ctx.mine.filter((u) => u.type !== f.worker && only.includes(u.type) && !u.inside && u.hp < (u.maxHp * 6) / 10 && this.world.tick - u.lastHit > ticks(5) && dist(u.x, u.y, home.x, home.y) < 20 * FP)) {
        if (serfs.some((s) => s.order?.kind === 'repair' && s.order.target === t.id)) continue;
        const part = (n: number) => Math.ceil((n * REPAIR[f.worker].percent * (t.maxHp - t.hp)) / (100 * t.maxHp));
        const [cost, energy] = [part((t.def as UnitDef).cost.minerals), part((t.def as UnitDef).cost.energy)];
        if (ctx.minerals - ctx.low - cost < 200 || ctx.energy < energy) continue;
        const s = serfs.filter((s) => s.order?.kind === 'gather' && !sent.has(s.id)).sort((a, b) => dist(a.x, a.y, t.x, t.y) - dist(b.x, b.y, t.x, t.y) || a.id - b.id)[0];
        if (!s) continue;
        sent.add(s.id);
        ctx.out.push({ player: this.player, kind: 'repair', ids: [s.id], target: t.id }, { player: this.player, kind: 'stop', ids: [t.id] });
        // Out of the army from this turn on, as from the next ones (`mended`): no move to the rally behind the stop.
        if (ctx.army.includes(t)) ctx.army.splice(ctx.army.indexOf(t), 1);
        ctx.minerals -= cost;
        ctx.energy -= energy;
      }
    }

    // Isdaris: a building under fire (hit within the last 3 s, not after the fight), below a third of its hit points and
    // shield, gets the Bouclier de plasma of an Obélisque at rest, the Obélisque's alone, on any building of the zone
    // (équilibreur 24/11), the most damaged first.
    const shields = buildings.filter((b) => abilitiesOf(b.def as BuildingDef).includes('bouclierplasma') && b.buildLeft === 0 && b.plasmaCd === 0);
    const failing = buildings
      .filter((b) => (b.def as BuildingDef).faction === 'isdaris' && b.buildLeft === 0 && b.phased === 0 && 3 * (b.hp + b.shield) < b.maxHp + b.maxShield && this.world.tick - b.lastHit < ticks(3) && this.world.powered(this.player, b.x, b.y))
      .sort((a, b) => (a.hp + a.shield) * (b.maxHp + b.maxShield) - (b.hp + b.shield) * (a.maxHp + a.maxShield) || a.id - b.id);
    for (const [o, b] of shields.map((o, i) => [o, failing[i]] as const)) if (b) ctx.out.push({ player: this.player, kind: 'ability', ids: [o.id], name: 'bouclierplasma', x: b.x, y: b.y });
  }

  /** The buildings wanted this turn, most urgent first, and the tech state they depend on. */
  private need(ctx: Survey) {
    const { w, f, p, mine, home, serfs, builders, gods, army, buildings, count, supply, minute, antiAir, enemyCloaks } = ctx;
    // Supply first, then production buildings, then the mine.
    const building = (type: string) => builders.some((s) => [s.order, ...s.next].some((o) => o?.kind === 'build' && o.type === type)) || builders.some((s) => s.order?.kind === 'build' && s.order.type === type) || buildings.some((b) => b.type === type && b.buildLeft > 0);
    const wants: string[] = [];
    // Its headquarters lost, another base standing: a headquarters first (the Dieux' Porte, which summons the gods),
    // its price saved from everything else (the gods spent the rest on troops), while minerals still come in: the bank
    // grew within the last minute. Otherwise (no field left, or an esprit stuck on its way back, its order still
    // « gather ») what is left is spent instead of saved for ever.
    const noHq = !kin(home, f.hq) && !building(f.hq);
    // No base at all and the headquarters out of reach, its outpost within it (Dieux: an Antre at 600 when the Porte's
    // 1200 are not there): the outpost first, to mine again.
    const cheaper = noHq && !this.settled(home) && !!f.outpost && p.minerals < (DEFS[f.hq] as BuildingDef).cost.minerals && p.minerals >= (DEFS[f.outpost] as BuildingDef).cost.minerals;
    if (noHq) wants.push(cheaper ? f.outpost! : f.hq);
    // Production: the casernes, or for the Dieux the Porte and its gods.
    const producers = f.gods ? 1 + gods.length : count(f.barracks);
    const supplyShort = supply.max < 200 && supply.max - supply.used <= 2 + producers * 2 && !building(f.supply);
    if (supplyShort) wants.push(f.supply);
    // Isdaris: an extra emitter whenever production grows, to widen the power field.
    // Not in the opening (équilibreur 05/12: the Obélisque's field is enough to start, the Émetteur slowed it): one for
    // two Portails from minute 8, sooner only when the field has no room left for a Portail.
    if (f.pylon && !building(f.pylon) && ((minute >= 8 && count(f.pylon) < Math.floor(count(f.barracks) / 2)) || (count(f.pylon) < 1 + Math.floor(count(f.barracks) / 2) && !this.spot(f.barracks, home)))) wants.push(f.pylon);
    // Every free well by a base (energy is the Isdaris bottleneck; équilibreur 28/11: two wells a base, the second taken
    // early, not with the expansion as in StarCraft).
    const firstExtractor = count(f.extractor) === 0;
    if (producers >= this.plan.mineAfter && firstExtractor && !building(f.extractor)) wants.push(f.extractor);
    // The next ones, one at a time, while a well is free: never ahead of supply or production, except for the Isdaris,
    // whose research and advanced units starve without it.
    // One a base at once; the others with a second production building (a Mine of 200 and its 4 workers before it let a
    // Human rush raze the Isdaris by 6:30 on Origine).
    const bases = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0).length;
    // Not while the base is raided; from three bases on, only a raid by the well itself holds it (in a match of four a
    // foe always stood by one of them: a quiet centre of Carrefour kept its four wells free until it fell).
    const well = !firstExtractor && (count(f.extractor) < bases || producers >= 2) && !building(f.extractor) && (!this.homeThreat || bases >= 3) ? this.spot(f.extractor, home) : null;
    const moreEnergy = !!well;
    // Humans too: with one Mine, the Créaturium's units took every point of energy and no research came in 35 min.
    // The Z too since the second well of each base (équilibreur 28/11: taken early).
    if (moreEnergy) wants.push(f.extractor);
    let casernesWanted = this.plan.casernes.filter(([at]) => serfs.length >= at).reduce((m, [, n]) => Math.max(m, n), 0);
    // Z: a Plate-forme takes a Pod of its own (and the drone each building absorbs): two by plan, a third only with
    // minerals to spare (below), or the bank went into Pods instead of socles.
    if (f === FACTIONS.z) casernesWanted = Math.min(casernesWanted, 2);
    // No worker or no base left: one production building at least, to fight on (a lone Pod raised no Plate-forme).
    // Not while a headquarters rises again (its last drone in it, the next one's price is kept).
    if ((serfs.length === 0 || !this.settled(home)) && !f.gods && !building(f.hq)) casernesWanted = Math.max(casernesWanted, 1);
    // Floating minerals while every caserne is busy: add production.
    const casernes = buildings.filter((b) => b.type === f.barracks);
    const floatBarracks = ctx.minerals > 450 && casernes.length >= casernesWanted && casernes.every((c) => c.queue.length > 0) && !building(f.barracks);
    if (floatBarracks) casernesWanted = Math.min(8, casernes.length + 1);
    // Isdaris: three Portails (the plan's), then two a base standing, five at most. A Portail with its Mini-portail brings out two units at once,
    // and the minerals floating while each was busy raised seven or eight, most of them idle for want of energy
    // (Adrien 21/12, backlog 445).
    if (f === FACTIONS.isdaris) casernesWanted = Math.min(casernesWanted, Math.min(ISDARIS_PORTAILS, Math.max(3, 2 * buildings.filter((b) => this.isBase(b) && b.buildLeft === 0).length)));
    if (!f.gods && count(f.barracks) < casernesWanted) wants.push(f.barracks);
    // Mid-game: a Forge, detection against an enemy that has invisible units, a defence or two.
    // Z: the Centre de recherche after the Centre de socles and the Centre d'armement, not first (équilibreur 05/12).
    const forgeAfter = f !== FACTIONS.z || (count('centresocles') > 0 && count('armement') > 0);
    if (f.forge && count(f.forge) === 0 && producers >= 2 && count(f.extractor) > 0 && forgeAfter && !w.lacks(this.player, f.forge)) wants.push(f.forge);
    // Équilibreur 05/12: a second Forge for the hard AI, its armour and damage research twice as fast; from minute 10,
    // with minerals to spare.
    else if (f.forge && this.hard && (f === FACTIONS.humains || f === FACTIONS.z) && count(f.forge) === 1 && minute >= 10 && ctx.minerals > 400 && !building(f.forge)) wants.push(f.forge);
    // One tower late anyway: level 3 upgrades need it.
    // Flying enemies: a few more of the defence that shoots them down (Tour alchimistique, Orbe plasma).
    const detectors = f.detector && f.detector !== f.defense ? Math.max((enemyCloaks && minute > 6 ? 1 : 0) + (minute > 11 ? 1 : 0), antiAir) : 0;
    // Dieux: their gods summon one unit at a time, minerals pile up: spare ones go into more Branches (turned into
    // Yggdrasill protecteurs) and into bases, sooner.
    const rich = !!f.gods && p.minerals > 800;
    const defenses = f.defense ? (minute > 6 || this.braced ? 1 : 0) + (minute > 11 ? 1 : 0) + antiAir + (rich ? Math.min(3, Math.floor(minute / 4) + Math.floor(p.minerals / 800)) : 0) : 0;
    if (f.detector && count(f.detector) < detectors && !building(f.detector) && !w.lacks(this.player, f.detector)) wants.push(f.detector);
    // The second production building, for heavier units, only with resources to spare: its units cost
    // more for their strength than the gateway's (an early one cost the Isdaris AI most of its games).
    // Humans: the Créaturium mid-game (energy is kept for it), its saurians outlasting the Isdaris infantry.
    // Isdaris: the Psycho-assembleur on a clock too: waiting for spare minerals and energy, it never came.
    const tech = (BALANCE.ai.tech as Record<string, { minute: number; barracks: number }>)[p.faction];
    const techTime = !!tech && minute >= (this.strategy.techMinute ?? tech.minute) && count(f.barracks) >= tech.barracks;
    const techWanted = !!f.tech && count(f.tech) === 0 && techTime && !w.lacks(this.player, f.tech);
    if (techWanted) wants.push(f.tech!);
    // Energy kept back for the tech building, then for its units, so cheaper units do not eat it all.
    const techDef = f.tech ? (DEFS[f.tech] as BuildingDef) : undefined;
    const techUp = buildings.some((b) => b.type === f.tech && b.buildLeft === 0);
    // Isdaris units come with extensions researched on their building (notice): keep energy for the next one.
    const unlocked = techDef?.trains!.filter((t) => !w.lacks(this.player, t) && arms((DEFS[t] as UnitDef).attack)) ?? [];
    this.fielded ||= !!techDef && mine.some((u) => techDef.trains!.includes(u.type));
    // Its first unit unlocked: the tech building trains it before researching anything else (the Balise held it a minute).
    const firstTech = f === FACTIONS.isdaris && unlocked.length > 0 && !this.fielded;
    // With two bases, the Balise first on the Psycho-assembleur: its Espions open the Couloir temporel to the front (QA
    // 0.9.196: after the Assembleur, the second Espion came at 25 minutes or never, and no corridor in 15 games).
    const extensions = bases >= 2 ? ['balise', ...EXTENSIONS.filter((x) => x !== 'balise')] : EXTENSIONS;
    const nextExtension = extensions.find((x) => buildings.some((b) => (b.def as BuildingDef).researches?.includes(x) && b.buildLeft === 0 && w.researchable(this.player, x, b)) && !w.hasExt(this.player, x) && !buildings.some((b) => b.queue.includes(x)) && !(firstTech && techDef!.researches?.includes(x)));
    // Z: a Tourelle needs a Pod too, so only with minerals to spare.
    if (f.defense && count(f.defense) < defenses && !building(f.defense) && !w.lacks(this.player, f.defense) && !(f === FACTIONS.z && ctx.minerals < 500)) wants.push(f.defense);
    // Late buildings (Marché, Alchimisterie, Orbe de commandement), one each, once their time has come.
    // One that needs the tech building waits for its first unit (the Orbe de commandement took all the energy of the first Discobole).
    for (const [type, from] of [...(EXTRA[p.faction] ?? []), ...(MORE_EXTRA[p.faction] ?? []), ...(this.strategy.extra ?? [])]) if (minute >= from && (!Z_FROM.has(type) || this.zDue(type, minute)) && count(type) === 0 && !w.lacks(this.player, type) && !(f.tech && (DEFS[type] as BuildingDef).requires?.[f.tech] && !this.fielded)) wants.push(type);
    // Humans: a Fortin by the rally point, manned by four soldiers kept back from the waves.
    const bunker = f.buildable.find((t) => fortRoom(DEFS[t] as BuildingDef) && !(DEFS[t] as BuildingDef).dropoff && !(DEFS[t] as BuildingDef).energyRate);
    if (bunker && minute > 5 && count(bunker) - buildings.filter((b) => b.type === bunker && this.outpost(b)).length === 0 && count(f.barracks) >= 2 && !building(bunker)) wants.push(bunker);
    // Expand to the natural once the main is running, then to the map's next free base every few minutes, or
    // sooner when the bases run dry (as many as the map offers, up to MAX_BASES).
    // What the map forbids this player is never saved for nor planned (Codex, 2026-11-26: a Humain AI the map denied the
    // Conseil kept its minerals and its Casernes idle for an expansion it could not raise).
    const allowed = (t: string | undefined) => !!t && !p.forbid?.includes(t);
    // A headquarters one per player (the Porte d'Asgaard, équilibreur 05/12) is never the next base.
    const outpost = allowed(f.outpost) && (!(rich && p.minerals > 1600) || !allowed(f.hq) || !!w.lacks(this.player, f.hq)) ? f.outpost! : f.hq;
    // Every base, a headquarters turned into another included (the Z Intelligence suprême was not counted).
    const councils = buildings.filter((b) => this.isBase(b)).length + builders.filter((s) => s.order?.kind === 'build' && (s.order.type === f.hq || s.order.type === f.outpost)).length;
    // The natural at the strategy's minute, an opening as in StarCraft (strategy.ts): the easy AI late, the hard one a
    // minute sooner.
    const opening = this.strategy.expandMinute ?? EXPAND_MINUTE;
    // Braced for a rush (rethink): two minutes later.
    const firstAt = (this.easy ? LEVELS.easy.expandMinute : this.hard ? Math.max(2, opening - 1) : opening) + (this.braced ? 2 : 0);
    // Rich Dieux go for their natural early; the bases after it come at the usual pace (taking every free base as soon
    // as the bank passed 800 spread them thin: on Origine with a third base they lost 31 of 32 games to the Isdaris).
    // Dieux sitting on 1200 minerals take their natural at once: their energy, one Puits a base, held back their gods.
    // Any camp sitting on 800 minerals takes its natural then (the Isdaris kept 1500 at 4:00 in the games of 23/11, 16
    // workers on one base).
    // Its price as its builder pays it (an Isdaris robot 1330, a third more: saving stopped at 1000, and the bank never
    // reached it).
    const outpostDef = DEFS[outpost] as BuildingDef;
    // With the next worker's price, kept from the buildings (low): saved up to its 1 000 exactly, the Isdaris Obélisque
    // was refused at 900, the units took the bank back, and so on for good (no natural at 14 min).
    const outpostPrice = Math.max(1000, outpostDef.cost.minerals + (DEFS[f.worker] as UnitDef).cost.minerals);
    // Any camp with 800 minerals in the bank takes its natural then, before its opening's minute (the Z did so at 2:00
    // and kept training: raised to 1 500, they saved at 2:30 with three units for their opening and the Humains' first
    // raid at 4:40 razed them, evening replays of 24/11).
    const floating = !this.easy && p.minerals > 800;
    // After StarCraft II's melee AI: the natural at the plan's workers (its strategy's minute the latest), none while
    // the base is under attack; the bases after it sooner with the stronger army (×0.8 the interval, ours over 1.5 times
    // the enemy known), later with the weaker (×1.25).
    const ours = this.power(army.map((u) => [u.hp + u.shield, this.dps(u)]));
    const theirs = this.knownPower();
    // Reserves' thresholds ×1.25 with the stronger army (ours over 1.5 times the enemy known), ×0.8 with the weaker.
    const pace = this.easy || !theirs ? 1 : ours > 1.5 * theirs ? 1.25 : ours < theirs ? 0.8 : 1;
    // The natural at its family's workers (OPENING_WORKERS: a rush takes none but at its minute), the plan's for a
    // strategy with no family; the bases after it by the minerals left at ours, as SC2's late game: due below
    // RESERVE_NORMAL, first of the buildings below RESERVE_LOW (an early minute as before for the easy AI).
    const workersFor = this.strategy.family ? OPENING_WORKERS[this.strategy.family] : Infinity;
    const left = this.mineralsLeft(buildings);
    const low = councils >= 2 && !this.easy && this.doctrine !== LEGACY && left < RESERVE_LOW * pace;
    // The bases running dry, past the opening, whatever the doctrine and the bases held (a natural lost counts too): the
    // next base comes first and is saved for (the Humains held one base, its last fields going, and put their minerals
    // into units and a tower ahead of the Conseil until it was dry, 34 workers idle: backlog 136).
    // A base standing only: none at all is a headquarters to raise again (noHq), not an expansion.
    const dry = !this.easy && minute >= firstAt + NATURAL_SAVING && left < RESERVE_LOW * pace && buildings.some((b) => this.isBase(b) && b.buildLeft === 0);
    // The Humains' old AI (LEGACY) keeps its ways here and in the rules below (flyers guessed, detection, workers moved,
    // research cap, reserves, natural's reserve and workers): with them it won 39 to 42 games in 96 against the 0.9.147
    // AI, 47 without.
    const due = (!this.homeThreat || this.easy || this.doctrine === LEGACY) && (councils < 2 ? w.tick > ticks(firstAt * 60) || (!this.easy && serfs.length >= workersFor) || this.fieldsLeft(home) < 5 || (rich && p.minerals > 1200) || floating : (this.easy || this.doctrine === LEGACY ? minute >= firstAt + EXPAND_EVERY * (councils - 1) : left < RESERVE_NORMAL * pace) || this.fieldsNear(buildings) < 6);
    // With fewer workers than planned too once the bases are mined out (raided, supply full: none could come, and
    // the last fields were at the expansion).
    // The natural at its minute whatever the workers (an opening); the bases after it with the plan's workers.
    // Bases mined out leave the count (the four of a long game, all dry, kept it from a fifth while 90 fields stood
    // elsewhere on the map: backlog 136).
    const spent = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0 && this.fieldsLeft(b) === 0).length;
    const wanted = allowed(outpost) && councils - spent < MAX_BASES && (councils < 2 || serfs.length >= this.plan.serfs || rich || this.fieldsNear(buildings) < 3) && due;
    const expand = wanted && !!this.spot(outpost, home);
    // Due but no site out of the enemy's guns (a Z Assimilateur on the natural's well: the Humains held one base, 34
    // workers, until it was dry, backlog 136): the waves go for the gun nearest home first (enemyTarget).
    if (wanted && !expand && !this.easy && this.doctrine !== LEGACY && this.blocker === undefined) this.blocker = this.nearestGun(home);
    // Humans with energy unspent (up to 966 in the games of 23/11, no Soigneur): the Alchimisterie now, for them.
    if (f === FACTIONS.humains && !this.easy && p.energy >= 400 && count('alchimisterie') === 0 && !building('alchimisterie') && !w.lacks(this.player, 'alchimisterie')) wants.push('alchimisterie');
    // In its opening's window, the natural comes before the other buildings, supply short aside (the Humains' casernes
    // and Greniers took the bank first: their Conseil came at 7:01, the window's end).
    if (expand) wants.splice((councils < 2 && minute < firstAt + NATURAL_SAVING) || low || dry ? (supplyShort ? wants.indexOf(f.supply) + 1 : 0) : wants.length, 0, outpost);
    // Save up for the expansion once the base is defended.
    // Only while minerals come in: with none, the units stayed home for an expansion it could never pay.
    // No base at all, a worker to raise it or a site rising by itself (a Conseil's site with its last serf killed never
    // rose, and the savings for it held every unit for good; a Z Intelligence absorbed its last drone and goes on), a
    // spot for it or its site begun (its last minerals, the next worker's price, went into research
    // while it rose): its price is kept from everything (spent while its builder came out of an Assimilateur, the
    // headquarters could not be paid any more).
    // Up to its price as its builder pays it.
    // For NATURAL_SAVING minutes from its opening's minute, the natural comes before every other building, the units
    // still trained (the Humains' waves left, the eight soldiers at home the saving waited for never were, and their
    // Conseil came in 15 games of 24; the units held too, the Z saved with three for 70 s and the Humains' first raid
    // razed them, evening replays of 24/11). Saving, which holds the units, as before: eight soldiers at home.
    const opened = councils < 2 && minute < firstAt + NATURAL_SAVING;
    // In the opening's window, from six soldiers at home (out of a raid).
    // Not the Isdaris: their natural, 1 330 by robot, held the Portails at six Créatures from 3:00, and the Humains' first
    // raid at 3:30 (a dozen Auxiliaires and Légionnaires) razed them on Origine désert, 1 win in 16; training on, 15.
    // The bases running dry: saved for while minerals still come in, whatever the army at home.
    // Isdaris, the base running dry: its price in the bank, the Obélisque to project is kept from the units (trained before the buildings, they
    // took it back each time the bank reached it, and no base came while the main ran dry: mirror game, 21/12), and
    // while its site waits to be seen.
    // Only with a soldier out of the waves to go and see its site, and 45 s at most (Fable review: with none, or the site
    // camped, it held every unit for good); again once the bank has dropped below the price.
    const hold = f === FACTIONS.isdaris && outpost === 'obelisque' && expand && dry && ctx.minerals >= outpostPrice && army.some((u) => !this.wave.has(u.id));
    if (!hold) this.awaitingSince = -1;
    else if (this.awaitingSince < 0) this.awaitingSince = w.tick;
    const awaiting = hold && w.tick - this.awaitingSince < ticks(45);
    const saving = awaiting || (expand && dry && ctx.minerals < outpostPrice && w.tick - this.lastIncome < ticks(60)) || (expand && army.filter((u) => !this.wave.has(u.id)).length >= (opened && !this.homeThreat ? (f === FACTIONS.isdaris ? Infinity : f === FACTIONS.dieux ? DIEUX_NATURAL_GUARD : 6) : 8) && ctx.minerals < outpostPrice && w.tick - this.lastIncome < ticks(60)) || (noHq && allowed(f.hq) && ctx.minerals < (DEFS[f.hq] as BuildingDef).cost.minerals && w.tick - this.lastIncome < ticks(60) && this.fieldsNear(buildings) > 0) || (allowed(f.hq) && !this.settled(home) && (this.raisers > 0 || buildings.some((b) => kin(b, f.hq) && b.buildLeft > 0 && ((b.def as BuildingDef).absorbs || (b.def as BuildingDef).warp))) && (building(f.hq) || (this.rebuildable && !!this.spot(f.hq, home))));
    // Saving for the expansion: no production building for floating minerals (the Isdaris spent 1 150 on a fifth Portail
    // at 7:17, their natural, 1 330 by robot, never came and their main ran dry at 8:00, the game lost).
    // Not the Z: their third Plate-forme so held, they fell from 53 to 45 wins in 96 against the 0.9.147 AI.
    if (saving && expand && floatBarracks && f !== FACTIONS.z && wants.includes(f.barracks)) wants.splice(wants.indexOf(f.barracks), 1);
    // Isdaris, their natural past its window: saved for with the units held, it stood last of the buildings, and a
    // Récepteur then a Portail took the bank at 820 of its 1 000 (none in their games on Astéroïdes, Humains against
    // Isdaris). Supply short aside, it comes first.
    // 45 s at most from its price in the bank, as above (a site camped, each scout killed, kept the price for good).
    // Counted on while the units take the bank just under the price, or it would never end; again once it is let go.
    const first = f === FACTIONS.isdaris && !this.easy && expand && councils < 2 && !opened && army.filter((u) => !this.wave.has(u.id)).length >= 8 && w.tick - this.lastIncome < ticks(60);
    const paid = ctx.minerals >= outpostDef.cost.minerals;
    if (!first) this.naturalSince = -1;
    else if (this.naturalSince < 0 && paid) this.naturalSince = w.tick;
    const natural = first && (this.naturalSince < 0 || w.tick - this.naturalSince < ticks(45));
    if (!natural && !paid) this.naturalSince = -1;
    if (natural) {
      wants.splice(wants.indexOf(outpost), 1);
      wants.splice(supplyShort ? wants.indexOf(f.supply) + 1 : 0, 0, outpost);
    }
    return { wants, supplyShort, building, moreEnergy, techWanted, techDef, techUp, unlocked, firstTech, nextExtension, outpost, saving, natural, opening: expand && (opened || dry || natural) };
  }

  /** Energy (and minerals) kept back from cheaper spending for the tech, its units and the next research. */
  private budget(ctx: Survey & Need) {
    const { w, f, p, mine, serfs, builders, army, buildings, minute, moreEnergy, techWanted, techDef, techUp, unlocked, nextExtension } = ctx;
    const techMinute = this.strategy.techMinute ?? (BALANCE.ai.tech as Record<string, { minute: number }>)[p.faction]?.minute ?? 0;
    // The tech building's next unit keeps its energy only while that building is idle: training, it needs none, and
    // the reserve held the Casernes' Phalangistes and Belluaires and every late research for good.
    // Humans only: the Isdaris Psycho-assembleur trains on without gaps from that reserve.
    const techBusy = f === FACTIONS.humains && buildings.some((b) => b.type === f.tech && b.buildLeft === 0 && b.queue.length > 0);
    // Isdaris: the next extension (the Laboratoire on a Portail) keeps its price from minute 6, before the Psycho-
    // assembleur too: Créatures and Archers spent every mineral and point of energy as they came, and the Laboratoire,
    // with the Druides and every Portail research behind it, came late or never.
    const extensionDue = !!nextExtension && minute >= (this.strategy.extensionMinute ?? 6) && !this.easy;
    // Z: the energy of the next step of its tech (Z_TECH) its army needs (Z_FOR) is kept from everything else once its
    // prerequisites stand; one whose building was lost is passed over for the next that can come, till it stands again; so is one
    // with no site (the Nid's price was kept for good).
    const zNext = f === FACTIONS.z ? Z_TECH.find(([t]) => this.zDue(t, minute) && (t === 'supreme' || this.aims(Z_FOR[t])) && !mine.some((b) => kin(b, t) || b.queue.includes(t)) && !builders.some((d) => d.order?.kind === 'build' && d.order.type === t) && !w.lacks(this.player, t) && ((DEFS[t] as BuildingDef).morphOnly ? buildings.some((b) => b.buildLeft === 0 && (b.def as BuildingDef).morphs?.includes(t)) : !!(this.spot(t, ctx.home) ?? this.aside(t, ctx.home, buildings))))?.[0] : undefined;
    // Not before its prerequisites stand: 400 energy kept for an Intelligence suprême that could not come yet held
    // back every socle from minute 6 (the Z army never grew past 5 to 8 units, its energy piled up unused).
    // Nor with its minerals short and none coming in: its energy, kept for good, held back the socles.
    // Nor with its energy short and none coming in (no Assimilateur standing).
    const zTech = zNext && (w.tick - this.lastIncome < ticks(60) || p.minerals >= (DEFS[zNext] as BuildingDef).cost.minerals) && (p.energy >= (DEFS[zNext] as BuildingDef).cost.energy || buildings.some((b) => (b.def as BuildingDef).energyRate && b.buildLeft === 0)) ? zNext : undefined;
    const wantSupreme = zTech === 'supreme';
    // The Intelligence is kept idle for its turn into the suprême (no drone, no Espion) only with its price there and a
    // drone left, or drones enough to mine it: raided down to a few, it waited for 300 minerals no drone was left to mine.
    const supreme = (DEFS.supreme as BuildingDef).cost;
    // And only with energy coming in (an Assimilateur standing): stuck at 350, it held the drones for good.
    const holdSupreme = wantSupreme && p.energy >= 300 && buildings.some((b) => (b.def as BuildingDef).energyRate && b.buildLeft === 0) && ((p.minerals >= supreme.minerals && p.energy >= supreme.energy && serfs.length > 0) || serfs.length >= this.plan.serfs / 2);
    const reserve = zTech ? (DEFS[zTech] as BuildingDef).cost.energy : !techDef ? 0 : techUp ? (unlocked.length && !techBusy ? Math.min(...unlocked.map((t) => (DEFS[t] as UnitDef).cost.energy)) : 0) + (nextExtension ? (DEFS[nextExtension] as UpgradeDef).cost.energy : 0) : techWanted ? techDef.cost.energy : extensionDue ? (DEFS[nextExtension!] as UpgradeDef).cost.energy : 0;
    // The next research in line keeps its energy from the cheaper units and morphs too (otherwise it never came),
    // once the army is a wave strong (soldiers first), and only for a building that does nothing but research:
    // research on a production building (Isdaris Portail) waits for spare resources instead.
    // Not for the easy AI, which researches nothing: the minerals kept for it held back its units for good.
    // Nor with no minerals coming in: its price, kept for good, held back the last units.
    const nextResearch = this.easy || army.length < this.plan.wave || w.tick - this.lastIncome >= ticks(60) ? undefined : this.researchOrder(mine).find((t) => w.researchable(this.player, t) && !w.lacks(this.player, t) && buildings.some((b) => b.buildLeft === 0 && !(b.def as BuildingDef).trains?.length && (b.def as BuildingDef).researches?.includes(t)));
    // Research comes before the tech building it would otherwise wait for (Forge upgrades before the Créaturium).
    // Isdaris: the Psycho-assembleur comes first, its Portail upgrades only make the gateway army stronger.
    // Not once the tech building is three minutes late: the Forge's research took every point of energy as it came,
    // and the Créaturium (400) never stood, nor anything it unlocks.
    const researchReserve = techWanted && f !== FACTIONS.isdaris && minute < techMinute + 3 ? 0 : reserve;
    const unitReserve = reserve + (nextResearch ? (DEFS[nextResearch] as UpgradeDef).cost.energy : 0);
    // Isdaris: the gateways and the morphs keep the minerals of the advanced units whenever the Psycho-assembleur is
    // idle, and, once a wave is out, of the second Récepteur and of the Psycho-assembleur itself (the gateways' cheap
    // units otherwise spent every mineral: the advanced units never came and research starved of energy).
    // Also while it researches the extension that unlocks its first unit, so the unit starts the moment it can.
    const techIdle = techUp && (unlocked.length > 0 ? buildings.some((b) => b.type === f.tech && b.buildLeft === 0 && b.queue.length === 0) : !this.fielded);
    const techUnits = unlocked.length ? unlocked : techDef?.trains!.filter((t) => arms((DEFS[t] as UnitDef).attack)) ?? [];
    const gatewaysKeep =
      // Humans: the Créaturium wanted keeps its minerals from the Casernes once three quarters of its energy is there,
      // while minerals come in (their infantry took every 100 as it came, and it never stood).
      f === FACTIONS.humains
        ? techWanted && p.energy >= (techDef!.cost.energy * 3) / 4 && w.tick - this.lastIncome < ticks(60) ? techDef!.cost.minerals : 0
        : // Not the easy AI: it researches no extension, the units it kept minerals for never came. Nor with no minerals
      // coming in: the Portails held them for units the Psycho-assembleur could not pay.
      f !== FACTIONS.isdaris || this.easy || w.tick - this.lastIncome >= ticks(60)
        ? 0
        : (techIdle ? Math.min(...techUnits.map((t) => (DEFS[t] as UnitDef).cost.minerals)) : 0) +
          (army.length < this.plan.wave ? 0 : moreEnergy ? (DEFS[f.extractor] as BuildingDef).cost.minerals : 0) +
          // The Psycho-assembleur's minerals also once it is three minutes late: under pressure, the army never stood a
          // wave strong at home, and it never came (Carrefour, 27 minutes).
          (techWanted && (army.length >= this.plan.wave || minute >= techMinute + 3) ? techDef!.cost.minerals : 0) +
          (extensionDue ? (DEFS[nextExtension!] as UpgradeDef).cost.minerals : 0);
    // Z: the minerals of that next step are kept from the socles once three quarters of its energy is there (the socles
    // ate them all: the Centre d'optimisation never came, and the 500 energy kept for it piled up past 600, unspent).
    // Only while minerals come in: with none, it held every socle for a building that could not come.
    const zKeep = zTech && p.energy >= ((DEFS[zTech] as BuildingDef).cost.energy * 3) / 4 && w.tick - this.lastIncome < ticks(60) ? (DEFS[zTech] as BuildingDef).cost.minerals : 0;
    return { reserve, researchReserve, unitReserve, wantSupreme, holdSupreme, gatewaysKeep, nextResearch, zTech, zKeep };
  }

  /**
   * The researches in order. Z (Adrien's mail of 30/12): of the Attaques physiques and rayonnantes, the levels of those
   * most of its weapons follow (by the supply that carries them) come first, in the places of the others; the Pods
   * fortifiés ahead of all once it has Tourelles enough; the socles its army does not aim at left out, among the late
   * ones, from what is to spare (the Coléoptère's three levels took 450 energy as soon as the Nid stood).
   */
  private researchOrder(mine: Entity[]): string[] {
    if (this.faction !== FACTIONS.z) return this.researchList;
    let rays = 0;
    for (const u of mine) {
      const a = u.def.kind === 'unit' && !(u.def as UnitDef).worker ? this.world.fightsWith(u) : undefined;
      if (a) rays += (this.world.attackLine(u, a) === 'zrayon' ? 1 : -1) * (u.def as UnitDef).supply;
    }
    const list = rays > 0 ? this.researchList.map((t) => t.replace(/^z(dist|rayon)(?=\d)/, (_, l) => (l === 'dist' ? 'zrayon' : 'zdist'))) : this.researchList;
    const aimed = list.filter((t) => !['coleoptere', 'octopode', 'mastodonte'].some((u) => t.startsWith(`r${u}`) && !this.aims(u)));
    return mine.filter((b) => b.type === 'tourelle' && b.buildLeft === 0).length >= FORTIFY_FROM ? [...new Set(['titane', ...aimed])] : aimed;
  }

  /** Z: a step of its tech (Z_TECH) whose time has come. Past the Intelligence suprême, none under a raid: they took the
   * bank the defence needed. */
  private zDue(type: string, minute: number): boolean {
    return minute > Z_FROM.get(type)! && !(this.easy && Z_STUDY.includes(type)) && !(this.homeThreat && type !== 'supreme');
  }

  /** The army aimed at has this unit, or will once it can be trained; never one the map forbids, itself or its research. */
  private aims(type: string): boolean {
    const forbid = this.world.players[this.player].forbid;
    return !forbid?.includes(type) && !forbid?.includes(`r${type}`) && (this.armyList.some(([t]) => t === type) || type in (this.strategy.later ?? {}));
  }

  /** Wanted buildings: add-ons on their hosts, the rest by a builder, while the bank allows. */
  private place(ctx: Turn): void {
    const { w, f, home, builders, buildings, wants, building, outpost, opening, natural } = ctx;
    // Buildings the map forbids this player (MapFile.seats): never asked for.
    const banned = w.players[this.player].forbid;
    if (banned) for (let i = wants.length - 1; i >= 0; i--) if (banned.includes(wants[i])) wants.splice(i, 1);
    // A spot where one of our buildings stands was reached: it may be tried again once that building is gone.
    for (const b of buildings) this.tried.delete(spotKey(b.tx, b.ty, (b.def as BuildingDef).size));
    // Z: add-ons (Plate-forme, Tourelle) come out of a Pod with room for one (the emptiest first); without one, a Pod first.
    const hosts = buildings.filter((b) => (b.def as BuildingDef).addons && b.buildLeft === 0 && w.addonsOf(b) < BALANCE.rules.z.podAddons && !w.raisingAddon(b)).sort((a, b) => w.addonsOf(a) - w.addonsOf(b) || a.id - b.id);
    // Tiles kept from the add-ons: the module places, and the add-ons ordered this turn.
    const kept = new Set(hosts.length && wants.some((t) => (DEFS[t] as BuildingDef).addon) ? w.reservedTiles() : []);
    // The Pods found without a place for an add-on this turn (`id:type`): not looked over again for the next one wanted.
    const shut = new Set<string>();
    // A lost headquarters' site, looked for once this turn.
    const hqSpot = !this.settled(home) && !building(f.hq) && this.rebuildable ? this.spot(f.hq, home) : null;
    // No add-on while a lost headquarters is to be raised again: they took the next drone's price kept with it.
    // Once its site stands (paid already), with drones to spare, they come again.
    // With no headquarters' price to keep (none can be raised, or no site for it, all under fire), a Pod raises a
    // Plate-forme to fight on.
    for (let i = 0; i < wants.length && (this.settled(home) || building(f.hq) || !this.rebuildable || !hqSpot); i++) {
      if (!(DEFS[wants[i]] as BuildingDef).addon) continue;
      const def = DEFS[wants[i]] as BuildingDef;
      let place: { at: [number, number]; slot?: number } | undefined;
      const at = hosts.findIndex((b) => {
        const key = `${b.id}:${wants[i]}`;
        place = shut.has(key) ? undefined : this.addonPlace(b, wants[i], kept);
        if (!place) shut.add(key);
        return place;
      });
      const host = at < 0 ? undefined : hosts.splice(at, 1)[0];
      // Not with the minerals of a more urgent building before it (paid first, the add-ons took the price of the Pod
      // that would free supply, or of the Intelligence to raise again).
      // Not a headquarters no worker can raise (no drone left: the Pod kept its 800 and raised nothing).
      // While a headquarters rises again with no drone to spare, the next drone's price too.
      // Not a building no worker of ours can raise (no drone left: the Pod's 300 held the Plate-forme).
      const ahead = wants.slice(0, i).reduce((n, t) => n + ((DEFS[t] as BuildingDef).addon || (t === f.hq && (!this.rebuildable || !hqSpot) && !this.settled(home)) || !builders.some((b) => raises(b.def as UnitDef, t)) ? 0 : (DEFS[t] as BuildingDef).cost.minerals), 0) + (!this.settled(home) && building(f.hq) && ctx.serfs.length < 2 ? (DEFS[f.worker] as UnitDef).cost.minerals : 0);
      if (host && ctx.minerals - ahead >= def.cost.minerals && ctx.energy >= def.cost.energy && !w.lacks(this.player, wants[i])) {
        ctx.out.push({ player: this.player, kind: 'train', ids: [host.id], type: wants[i], ...(place!.slot !== undefined && { slot: place!.slot }) });
        const [px, py] = place!.at;
        for (let y = py; y < py + def.size; y++) for (let x = px; x < px + def.size; x++) kept.add(y * w.grid.width + x);
        ctx.minerals -= def.cost.minerals;
        ctx.energy -= def.cost.energy;
        // One more Pod for want of a place, but not a third bare one: with two that carry nothing and have no place either,
        // the next would do no better, and the AI raised them one after the other at 300 (backlog 555).
      } else if (!host && hosts.filter((b) => w.addonsOf(b) === 0).length < 2 && !building(f.supply) && !wants.includes(f.supply) && !banned?.includes(f.supply)) wants.splice(i + 1, 0, f.supply);
    }
    const beamed = new Set<number>();
    // The natural rising (our second base): NATURAL_RESERVE kept in the bank from the other buildings but supply.
    const rising = !this.easy && this.doctrine !== LEGACY && buildings.filter((b) => this.isBase(b)).length === 2 && buildings.some((b) => this.isBase(b) && b.buildLeft > 0);
    for (const type of wants) {
      const def = DEFS[type] as BuildingDef;
      if (def.addon) continue;
      // Nor from the Z main's second well, up before the natural stands (équilibreur 28/11). Ahead of the natural itself,
      // it took 4 drones of 12 and the natural came two minutes later, the Z short of Pods.
      const secondWell = f === FACTIONS.z && type === f.extractor && buildings.filter((b) => b.type === type).length < 2;
      if (rising && type !== f.supply && type !== outpost && !secondWell && ctx.minerals - def.cost.minerals < NATURAL_RESERVE) break;
      if (ctx.minerals < def.cost.minerals) {
        // The natural in its opening's window is saved for: nothing after it takes the bank.
        if (type === outpost && !opening) continue;
        // Supply short: its price is saved from the units and research too (the Z Plates-formes spent every mineral as
        // it came, and the next Pod, at 300, came four minutes late, supply full).
        // Only while minerals come in: with none left, what is in the bank goes into units that fit.
        // Not a Dieux Branche wanted as a defence only.
        if (type === f.supply && ctx.supplyShort && w.tick - this.lastIncome < ticks(60)) ctx.minerals = Math.min(ctx.minerals, 0);
        break; // save up for the most urgent one
      }
      // Z: a step of its tech takes nothing of the energy kept for the one before it.
      if (ctx.energy - (ctx.zTech && ctx.zTech !== type && Z_FROM.has(type) ? ctx.reserve : 0) < def.cost.energy) continue;
      // A Fortin, a tower or an Orbe plasma at the top of the base's ramp, on its plateau (équilibreur 05/12); the
      // Fortin by the rally point where the base has none.
      const guards = fortRoom(DEFS[type] as BuildingDef) || ((type === f.defense || type === f.detector) && type !== f.supply && !(DEFS[type] as BuildingDef).addon);
      const ramp = guards ? this.rampOf(home) : undefined;
      // The Fortin behind a building of ours by the ramp, if one stands there, as a shield (within 10 tiles of the ramp).
      const shield = fortRoom(DEFS[type] as BuildingDef) && ramp ? this.behind(ramp, buildings, home) : undefined;
      const sheltered = shield && this.spot(type, home, shield, true);
      const close = sheltered && dist((sheltered[0] + def.size / 2) * FP, (sheltered[1] + def.size / 2) * FP, ramp!.x, ramp!.y) <= 10 * FP ? sheltered : null;
      // The main base full (the Portails' module places, point 321, kept a third of it), round another base of ours; the
      // Z's buildings too, on that base's creep (thermes: no room for the Centre T, and nothing of the tree came).
      const spot = close || (ramp && this.spot(type, home, ramp, true)) || this.spot(type, home, fortRoom(DEFS[type] as BuildingDef) ? this.rallyPoint(home) : undefined) || ((MODULES[type] && !guards) || zBase(type) ? this.aside(type, home, buildings) : null);
      // Isdaris (fiche 2010, mod): an Obélisque at rest materialises it, on a spot its side sees; the robots only beam
      // down Obélisques and Récepteurs, for a third more, where no Obélisque can.
      // Out of the construction zone, no Obélisque raises it: a robot does (Codex 26/11: the AI asked the Obélisque again
      // and again for a natural out of its zone).
      const zoned = !spot || w.materialisable(this.player, type, spot[0], spot[1]);
      // A slot of the spot's zone ready (one an Obélisque or an Émetteur, backlog 515), not taken this think.
      // Ordered to an Obélisque of that zone: another one raises nothing there.
      const raisers = zoned && spot ? buildings.filter((b) => raises(b.def as BuildingDef, type) && b.buildLeft === 0) : [];
      const slot = raisers.length && spot ? w.siteSlots(this.player, type, spot[0], spot[1], raisers).find((s) => !beamed.has(s.id)) : undefined;
      const obelisk = slot && raisers.find((o) => w.matSlots(o).includes(slot));
      // Its middle seen: any of its middle tiles (one tile, or four for an even size: the one below and right of the
      // middle alone was another tile from the other corners, and the same game went otherwise there).
      const lo = (def.size - 1) >> 1;
      const hi = def.size >> 1;
      const seen = !!spot && [lo, hi].some((dx) => [lo, hi].some((dy) => w.vision[this.player].visible(spot[0] + dx, spot[1] + dy)));
      if (obelisk && spot && seen) {
        ctx.out.push({ player: this.player, kind: 'build', ids: [obelisk.id], type, tx: spot[0], ty: spot[1] });
        beamed.add(slot.id); // one a slot and think
        ctx.minerals -= def.cost.minerals;
        ctx.energy -= def.cost.energy;
        continue;
      }
      // Isdaris (Adrien 20/12): an Obélisque by Projection spatiale only, on a spot its side sees, for its price.
      const projected = type === 'obelisque' && f === FACTIONS.isdaris;
      if (projected && spot && seen) {
        if (ctx.minerals < def.cost.minerals) continue;
        ctx.out.push({ player: this.player, kind: 'build', ids: [], type, tx: spot[0], ty: spot[1] });
        ctx.minerals -= def.cost.minerals;
        continue;
      }
      // Isdaris: an expansion out of sight gets a soldier sent to see it, so an Obélisque at rest materialises it, or it
      // is projected there.
      if ((obelisk || projected) && spot && (type === outpost || projected) && (!this.easy || projected)) {
        const [cx, cy] = [(spot[0] + def.size / 2) * FP, (spot[1] + def.size / 2) * FP];
        const scout = ctx.army.filter((u) => !this.wave.has(u.id)).sort((a, b) => dist(a.x, a.y, cx, cy) - dist(b.x, b.y, cx, cy) || a.id - b.id)[0];
        if (scout && !(scout.order?.kind === 'move' && dist(scout.order.x, scout.order.y, cx, cy) < 2 * FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [scout.id], x: cx, y: cy });
        // The natural saved for keeps its price while its site waits to be seen (a Récepteur took 200 of it on the way).
        if (scout && natural && type === outpost) ctx.minerals -= def.cost.minerals;
        if (scout) continue;
      }
      const crew = builders.filter((b) => raises(b.def as UnitDef, type));
      // Not a worker given another building this turn: the second replaced the first (a drone sent to a Pod went to a
      // Centre de socles instead), a site tried for nothing.
      // A lost headquarters: only a worker whose road to the site is out of an enemy's reach.
      const safeRoad = (b: Entity) => !((type === outpost || (type === f.hq && !this.settled(home))) && spot && this.exposedRoad(b, { x: (spot[0] + def.size / 2) * FP, y: (spot[1] + def.size / 2) * FP }));
      const unordered = crew.filter((b) => !ctx.out.some((c) => c.kind === 'build' && c.ids.includes(b.id)));
      // Its road asked of the nearest first, until one is out of the guns: of every worker, it searched 25 roads and
      // more in one thought (18 ms, the worst ticks at six, backlog 152). The roads known (exposed, kept 30 s) are
      // then worked out when first asked, not all at once: a later answer may see other guns.
      const picked = this.builder(unordered, spot, def.size, !this.settled(home), safeRoad);
      // Gaïa, the Dieux's main builder, chains her buildings (a few at most) instead of placing one at a time.
      const chained = f.builder && !picked ? crew.find((b) => b.next.length < 3) : undefined;
      const builder = picked ?? chained;
      if (!spot || !builder) continue;
      // A lost headquarters: not where the builder's road passes under an enemy's guns (its last drone died on the ramp).
      // Its price stays kept for it (spot() looks for a site some raiser reaches safely).
      // An expansion so reached is skipped, the other buildings go on.
      const roadHit = (type === outpost || (type === f.hq && !this.settled(home))) && this.exposedRoad(builder, { x: (spot[0] + def.size / 2) * FP, y: (spot[1] + def.size / 2) * FP });
      if (roadHit && type === f.hq && !this.settled(home)) break;
      if (roadHit) continue;
      // Not where a chained building already goes, nor one ordered this turn (two 3×3 centres got the same spot; the second was lost on arrival).
      // Footprints compared by their middles (the same both ways round, whatever their sizes).
      const near = (c: { tx: number; ty: number; type: string }) => {
        const s2 = (DEFS[c.type] as BuildingDef).size;
        // Two buildings with modules: room for both their places, and the corridor between them.
        const gap = s2 + def.size + (MODULES[type] && MODULES[c.type] ? 10 : 6);
        return Math.abs(2 * c.tx + s2 - 2 * spot[0] - def.size) < gap && Math.abs(2 * c.ty + s2 - 2 * spot[1] - def.size) < gap;
      };
      const taken = builders.some((b) => [b.order, ...b.next].some((o) => o?.kind === 'build' && near(o)));
      if (taken || ctx.out.some((c) => c.kind === 'build' && near(c))) continue;
      // An Isdaris robot pays a third more than the building (fiche 2010).
      const cost = builder.def.kind === 'unit' && def.faction === 'isdaris' ? w.beaconCost(def) : def.cost;
      // The last Z drone, absorbed into what it builds, leaves the price of the next one (a Pod took the last 300).
      // Drones already given a building (this turn or before) are spoken for.
      const spare = ctx.serfs.filter((s) => s.order?.kind !== 'build' && !ctx.out.some((c) => c.kind === 'build' && c.ids.includes(s.id))).length;
      if (def.absorbs && spare <= 1 && ctx.minerals < cost.minerals + (DEFS[f.worker] as UnitDef).cost.minerals) continue;
      if (ctx.energy < cost.energy) continue;
      if (ctx.minerals < cost.minerals) {
        if (type === outpost) continue;
        break; // save up for it, as for the building's own price
      }
      // Humains, the ramp shut by the Caserne volante (flyBarracks): a builder on the other side of it waits, the way
      // opened for it (sent anyway, it failed: « Emplacement inaccessible »).
      if (this.gateShut() && builder.def.kind === 'unit' && this.onPlateau(home, Math.floor(builder.x / FP), Math.floor(builder.y / FP), 1) !== this.onPlateau(home, spot[0], spot[1], def.size)) {
        this.wayOut = w.tick;
        continue;
      }
      ctx.out.push({ player: this.player, kind: 'build', ids: [builder.id], type, tx: spot[0], ty: spot[1], queue: !!chained });
      // A god out with the wave leaves it to build (Frigg's Artefacterie): kept in it, it was sent back to the front.
      this.wave.delete(builder.id);
      const k = spotKey(spot[0], spot[1], def.size);
      this.tried.set(k, (this.tried.get(k) ?? 0) + 1);
      ctx.minerals -= cost.minerals;
      ctx.energy -= cost.energy;
    }
  }

  /** Workers, research and Isdaris extensions. */
  private research(ctx: Turn): void {
    const { w, f, p, mine, serfs, buildings, minute, wants, techUp, unlocked, nextExtension, saving, reserve, researchReserve, unitReserve, zTech, zKeep } = ctx;
    // Serfs, then soldiers.
    const serfTarget = this.serfTarget(ctx);
    const workerHome = this.workerHome(ctx);
    // At its own price (a Dieux esprit costs 75: with 85 minerals left and no esprit, they never made one again).
    const workerCost = (DEFS[f.worker] as UnitDef).cost.minerals;
    // Low on workers, one comes even while supply is wanted (it costs one).
    if (workerHome && !w.players[this.player].forbid?.includes(f.worker) && serfs.length + ctx.queued < serfTarget && ctx.minerals + ctx.low >= workerCost && (ctx.urgent || !wants.includes(f.supply))) {
      ctx.out.push({ player: this.player, kind: 'train', ids: [workerHome.id], type: f.worker });
      ctx.minerals += ctx.low - workerCost;
      ctx.low = 0;
    } else if (f === FACTIONS.z && minute > (SCOUT === 'spy' ? 3 : 8) && workerHome && ctx.minerals >= 150 && ctx.energy >= 75 + reserve && !mine.some((u) => u.type === 'zespion') && !w.lacks(this.player, 'zespion') && !ctx.holdSupreme) {
      // One Espion (Z.doc): it detects, and goes along with the waves.
      ctx.out.push({ player: this.player, kind: 'train', ids: [workerHome.id], type: 'zespion' });
      ctx.minerals -= 150;
      ctx.energy -= 75;
    }
    // Research in priority order on idle buildings; production buildings only with minerals to spare.
    const researching = new Set<number>();
    // A module whose building fell (backlog 385): its paused research taken back, paid back in full, to be done elsewhere.
    for (const b of buildings) if (b.queue.length && w.unplugged(b)) ctx.out.push({ player: this.player, kind: 'cancel', ids: [b.id] });
    // Isdaris against the Humains, before 4:30: no research nor extension, units first (their Auxiliaires' rush at 3:25
    // met eight Créatures, a Miniportail and a Laboratoire paid at 3:00: lost at 4:45, 12 games in 12). Rich (3 000
    // minerals, never by then in a game), both.
    const pressed = f === FACTIONS.isdaris && !this.easy && minute < 4.5 && ctx.p.minerals < 3000 && w.players.some((o) => o.faction === 'humains' && w.hostile(o.id, this.player));
    // Équilibreur 05/12: the Trébuchet first once an Ankylosaure is out (it came late).
    // The Festin likewise, once an Allosaure is out (Adrien 23/12: a research of its own).
    const listed = [...(mine.some((u) => u.type === 'ankylosaure') ? ['trebuchet'] : []), ...(mine.some((u) => u.type === 'allosaure') ? ['festin'] : []), ...this.researchOrder(mine)];
    // Z: the building that grows next (Z_TECH) takes no research more once most of the energy for it is there, nor do the
    // others take its minerals: never idle, it never grew. Those whose energy is not kept (the Centre A+): once the
    // bank holds their whole price above what is kept, their building idle, so that none waits for minerals spent elsewhere.
    const growing = f !== FACTIONS.z ? [] : Z_TECH.map(([t]) => t).filter((t) => {
      const d = DEFS[t] as BuildingDef;
      if (t === 'supreme' || !d.morphOnly) return false;
      if (t === zTech) return zKeep > 0;
      return this.zDue(t, minute) && !w.lacks(this.player, t) && !mine.some((b) => b.type === t || b.queue.includes(t)) && buildings.some((b) => b.buildLeft === 0 && !b.queue.length && (b.def as BuildingDef).morphs?.includes(t)) && ctx.minerals >= d.cost.minerals && ctx.energy - unitReserve >= d.cost.energy;
    });
    const growKeep = growing.reduce((n, t) => n + (DEFS[t] as BuildingDef).cost.minerals, 0);
    for (const t of this.easy ? [] : [...new Set([...listed, ...(minute >= 10 ? [...this.researchList, ...LATE[p.faction]] : [])])]) {
      // An extension goes through its own step below (the Totem, in both, was paid for twice in the turn's budget).
      if (saving || pressed || !w.researchable(this.player, t) || EXTENSIONS.includes(t)) continue;
      // The Laboratoire's place kept on a Portail (two modules at most, backlog 708): the Druides and its research need it.
      if (t === 'cuvegenetique' && !w.hasExt(this.player, 'laboratoire') && w.researchable(this.player, 'laboratoire')) continue;
      // The Observatoire is each Tour's own (Adrien's mail of 29/12) and the AI scans one spot at a time: two Tours at most (PROVISIONAL, the AI's own rule).
      if (t === 'observation' && buildings.filter((b) => b.exts.includes(t) || b.queue.includes(t)).length >= 2) continue;
      // Z: the socles' tiers wait for the first weapon.
      if ((DEFS[t] as UpgradeDef).level > 1 && /^r(quadripode|hexapode|coleoptere)$/.test((DEFS[t] as UpgradeDef).line) && !w.level(this.player, 'lanceroquettes')) continue;
      // The building itself must allow it: an extension it lacks, the extension a research needs there (Laboratoire, Totem…).
      // A production building researches when idle, with minerals to spare. With three of them or more, one takes the
      // listed research behind the unit it trains, at its price: the Isdaris Portails, never idle nor 300 ahead, did no
      // research in 35 minutes.
      const hosts = buildings.filter((b) => !researching.has(b.id) && !growing.some((g) => (b.def as BuildingDef).morphs?.includes(g)) && b.buildLeft === 0 && (b.def as BuildingDef).researches?.includes(t) && w.researchable(this.player, t, b) && !w.lacks(this.player, t, undefined, b));
      // Three of its kind (the one with the Laboratoire for its research): that one takes it behind its units.
      // Off the list, a module too (the Cuve génétique: no Portail was ever idle for it, backlog 479), one rising at a time.
      const module = hosts.length > 0 && !!MODULES[hosts[0].type]?.some(([x]) => x === t) && !buildings.some((b) => b.queue.includes(t));
      const many = (listed.includes(t) || module) && hosts.length > 0 && buildings.filter((b) => b.type === hosts[0].type && b.buildLeft === 0).length >= this.doctrine.researchHosts && !!(hosts[0].def as BuildingDef).trains?.length;
      const host = hosts.find((b) => b.queue.length === 0) ?? (many ? hosts.slice().sort((a, b) => a.queue.length - b.queue.length || a.id - b.id)[0] : undefined);
      const cost = (DEFS[t] as UpgradeDef).cost;
      // The researches off the list only with resources to spare, after the units' energy.
      const spare = listed.includes(t) ? 0 : 200;
      // No research worth more than half the bank (above TECH_FLOOR): SC2's melee AI keeps its upgrades to 50 %.
      if (!host || (this.doctrine !== LEGACY && cost.minerals > Math.max(TECH_FLOOR, ctx.p.minerals / 2)) || ctx.minerals < cost.minerals + growKeep + spare + ((host.def as BuildingDef).trains?.length && !many ? 300 : 0) || ctx.energy - (spare ? ctx.unitReserve + 100 : researchReserve) < cost.energy) continue;
      ctx.out.push({ player: this.player, kind: 'train', ids: [host.id], type: t });
      researching.add(host.id);
      ctx.minerals -= cost.minerals;
      ctx.energy -= cost.energy;
    }
    // Isdaris extensions (notice), in order, on the building that hosts each.
    // The extension that unlocks the first tech unit does not wait for the expansion's savings (they held it three minutes).
    if (nextExtension && !pressed && (!saving || (techUp && !unlocked.length)) && !this.easy) {
      // As for research: with three hosts or more, the least busy one takes it behind its units (the Laboratoire waited
      // for an idle Portail that never came, and every Portail research with it).
      const hosts = buildings.filter((b) => (b.def as BuildingDef).researches?.includes(nextExtension) && b.buildLeft === 0 && w.researchable(this.player, nextExtension, b));
      // The doctrine's count (2): with two Portails, never both idle, the Laboratoire waited for good, its price kept.
      const host = hosts.find((b) => b.queue.length === 0) ?? (hosts.length >= this.doctrine.researchHosts ? hosts.slice().sort((a, b) => a.queue.length - b.queue.length || a.id - b.id)[0] : undefined);
      const cost = (DEFS[nextExtension] as UpgradeDef).cost;
      if (host && ctx.minerals >= cost.minerals && ctx.energy >= cost.energy) {
        ctx.out.push({ player: this.player, kind: 'train', ids: [host.id], type: nextExtension });
        ctx.minerals -= cost.minerals;
        ctx.energy -= cost.energy;
      }
    }
    // An extension is its building's own (notice): once the first stands, another building of its type gets one too,
    // so it trains those units as well; only with resources well to spare, one a turn, never on a busy building.
    if (!nextExtension && !saving && !pressed && !this.easy) {
      for (const x of EXTENSIONS) {
        const cost = (DEFS[x] as UpgradeDef).cost;
        if (!w.hasExt(this.player, x) || buildings.some((b) => b.queue.includes(x)) || ctx.minerals < cost.minerals + SPARE_EXTENSION || ctx.energy < cost.energy + SPARE_EXTENSION) continue;
        const host = buildings.find((b) => (b.def as BuildingDef).researches?.includes(x) && b.queue.length === 0 && w.researchable(this.player, x, b));
        if (!host) continue;
        ctx.out.push({ player: this.player, kind: 'train', ids: [host.id], type: x });
        ctx.minerals -= cost.minerals;
        ctx.energy -= cost.energy;
        break;
      }
    }
  }

  /**
   * The Conseil Itinérant (Adrien's mail of 29/12) flies with the wave that is out, else waits at the rally point: its
   * Présence galvanisante and its detection where the army fights; it shoots as it flies (his answer of 30/12, Q147).
   * PROVISIONAL (the AI's own rule).
   */
  private rove(ctx: Turn): void {
    const g = ctx.mine.find((e) => e.type === 'conseilitinerant');
    if (!g) return;
    const wave = ctx.army.filter((u) => this.wave.has(u.id));
    const [x, y] = wave.length ? [Math.round(wave.reduce((s, u) => s + u.x, 0) / wave.length), Math.round(wave.reduce((s, u) => s + u.y, 0) / wave.length)] : [ctx.rally.x, ctx.rally.y];
    const o = g.order;
    if (dist(g.x, g.y, x, y) <= 5 * FP || (o?.kind === 'move' && dist(o.x, o.y, x, y) <= 3 * FP)) return;
    ctx.out.push({ player: this.player, kind: 'move', ids: [g.id], x, y });
  }

  /** Buildings turned into others, the Marché, Fortin crews. */
  private morph(ctx: Turn): void {
    const { w, f, mine, army, buildings, minute, saving, unitReserve, gatewaysKeep, zTech } = ctx;
    // Isdaris turn buildings into defences: a Récepteur armé from mid-game, Pylônes sanglants when the tech allows.
    // One of each a turn: nothing forbids a second Grand Conseil any more, and both Conseils asked for it at once.
    const asked = new Set<string>();
    for (const b of buildings) {
      // Z: a building given something this turn takes no other order: the second was refused, its price counted as spent.
      if (f === FACTIONS.z && ctx.out.some((c) => c.kind === 'train' && c.ids.includes(b.id))) continue;
      const into = (b.def as BuildingDef).morphs?.find((m) => {
        const d = DEFS[m] as BuildingDef;
        if (asked.has(m)) return false;
        // The Caserne volante is a raiding tool the AI does not play: its casernes stay on the ground.
        // The next step of the Z tech (Intelligence suprême first) comes before the energy kept for units: it is kept for it.
        if (b.buildLeft > 0 || b.queue.length || w.lacks(this.player, m) || ctx.minerals - gatewaysKeep < d.cost.minerals || (d.cost.energy > 0 && ctx.energy - (m === 'supreme' || m === zTech ? 0 : unitReserve) < d.cost.energy)) return false;
        const have = buildings.filter((o) => o.type === m || o.queue.includes(m)).length + (m === 'casernevolante' ? mine.filter((e) => e.type === 'casernevol').length : 0);
        // Z: the Intelligence suprême and the Pods supérieurs are where its spare energy goes (Z.doc).
        if (Z_FROM.has(m)) return have === 0 && this.zDue(m, minute);
        if (m === 'podsup') return minute > 8 && have < 3;
        // Humans: one Caserne volante late, the Grand Conseil and the Grande Alchimisterie (its Cuves) mid-game.
        // Humains: one Caserne volante, early with two Casernes for its rush (flyBarracks), else late.
        if (m === 'casernevolante') return have === 0 && (minute > 15 || (this.hard && this.rushes && minute >= RUSH_FROM && buildings.filter((o) => o.type === 'caserne' && o.buildLeft === 0).length >= 2));
        if (m === 'grandealchimisterie') return minute > 12 && have === 0;
        // Adrien's mail of 29/12: several Grands Conseils, their Planification adding up. PROVISIONAL (the AI's own
        // rule): the first after minute 12 as before, another after minute 16, one rising at a time; two for the
        // normal AI, three for the hard one, the Conseil Itinérant among them.
        if (m === 'grandconseil') {
          const all = have + mine.filter((e) => e.type === 'conseilitinerant').length;
          return minute > 12 && !buildings.some((o) => o.queue.includes(m)) && (all === 0 || (minute > 16 && all < (this.easy ? 1 : this.hard ? 3 : 2)));
        }
        // The Hauts Fourneaux (mail of 29/12) as soon as the Grand Conseil allows: the Char Pégase, Décollage and the
        // Munitions alchimiques are theirs alone. One is enough.
        if (m === 'hautsfourneaux') return have === 0;
        // The Conseil Itinérant (mail of 29/12), normal and hard AI. PROVISIONAL (the AI's own rule): late, with two
        // Grands Conseils, never the one at home (the Serfs still need where to bring their load), and the price of a
        // Conseil to raise again on its site left in the bank.
        if (m === 'conseilitinerant') {
          return !this.easy && minute > 18 && b !== ctx.home && dist(b.x, b.y, ctx.home.x, ctx.home.y) > 10 * FP && this.settled(ctx.home)
            && buildings.filter((o) => o.type === 'grandconseil' && o.buildLeft === 0).length >= 2 && ctx.minerals >= d.cost.minerals + (DEFS[f.hq] as BuildingDef).cost.minerals;
        }
        return d.energyRate ? minute > 6 && have === 0 : f.gods ? minute > 6 && have < 4 : minute > 9 && have < 2;
      });
      if (!into || saving) continue;
      asked.add(into);
      ctx.out.push({ player: this.player, kind: 'train', ids: [b.id], type: into });
      ctx.minerals -= (DEFS[into] as BuildingDef).cost.minerals;
      ctx.energy -= (DEFS[into] as BuildingDef).cost.energy;
    }
    // A Marché evens out a lopsided bank: lots of one resource, almost none of the other.
    const market = buildings.find((b) => b.type === 'marche' && b.buildLeft === 0);
    // Minerals piling up while energy holds back the tech (the reserve and the next research): buy energy.
    // What is sold leaves this turn's budget at once (what comes back only arrives with the trade).
    // A lost headquarters to raise again, short of minerals, its site not begun: energy sold first, never minerals.
    const raising = !this.settled(ctx.home) && this.rebuildable && !buildings.some((b) => kin(b, f.hq) && b.buildLeft > 0);
    if (market && raising && ctx.p.minerals < (DEFS[f.hq] as BuildingDef).cost.minerals && ctx.energy >= BALANCE.rules.trade.give) {
      ctx.out.push({ player: this.player, kind: 'trade', ids: [market.id], sell: 'energy' });
      ctx.energy -= BALANCE.rules.trade.give;
    // Not the minerals kept for an advanced building's unit (last turn's): sold as they came, the bank stayed at 500
    // and the Casernes stood idle under the keep.
    } else if (market && !raising && ctx.minerals > (this.advancedEnergyShort ? Math.max(500, this.advancedHeld + BALANCE.rules.trade.give) : 500 + this.advancedHeld) && ctx.energy < unitReserve + 100) {
      ctx.out.push({ player: this.player, kind: 'trade', ids: [market.id], sell: 'minerals' });
      ctx.minerals -= BALANCE.rules.trade.give;
    } else if (market && ((ctx.energy > 250 && ctx.minerals < 150) || ((!this.settled(ctx.home) || ctx.serfs.length === 0) && this.shortOfMinerals(ctx)))) {
      // (with no base: for a unit short of minerals the sale can pay, as think counted it)
      ctx.out.push({ player: this.player, kind: 'trade', ids: [market.id], sell: 'energy' });
      ctx.energy -= BALANCE.rules.trade.give;
    }
    // Man the Fortins with soldiers waiting at home (the Z Intelligence shelters drones only). With no income left
    // they come out and join the last waves: a crew sat in its Fortin to the time limit while one new soldier at a
    // time walked out to die.
    const bunkers = buildings.filter((o) => fortRoom(o.def as BuildingDef) && !(o.def as BuildingDef).dropoff && !(o.def as BuildingDef).energyRate && o.buildLeft === 0);
    if (bunkers.length && this.starved(buildings, ctx.p.minerals)) {
      const manned = bunkers.filter((b) => mine.some((u) => u.inside === b.id));
      if (manned.length) ctx.out.push({ player: this.player, kind: 'unload', ids: manned.map((b) => b.id) });
    } else {
      // Scarabées too (équilibreur 05/12: never manned, nearly useless), at home: shooters board them before a wave.
      const scarabs = army.filter((u) => u.type === 'scarabee' && !this.wave.has(u.id) && dist(u.x, u.y, ctx.rally.x, ctx.rally.y) < 10 * FP);
      const taken = new Set<number>();
      for (const b of [...bunkers, ...scarabs]) {
        const room = ((b.def as BuildingDef | UnitDef).bunker ?? 0) - mine.filter((u) => u.inside === b.id || (u.order?.kind === 'enter' && u.order.target === b.id)).length;
        const crew = army.filter((u) => !taken.has(u.id) && !this.wave.has(u.id) && (!this.outpost(b) || dist(u.x, u.y, b.x, b.y) < 12 * FP) && (b.def.kind === 'building' || (u.def as UnitDef).supply <= 1) && arms((u.def as UnitDef).attack) && (u.def as UnitDef).attack!.range > 1 && u.order?.kind !== 'enter').slice(0, Math.max(0, room));
        for (const u of crew) taken.add(u.id);
        if (crew.length) ctx.out.push({ player: this.player, kind: 'smart', ids: crew.map((u) => u.id), x: b.x, y: b.y, target: b.id });
      }
    }
  }

  /** A Psycho-assembleur with its Assembleur inférieur and one unit in training: its second line is free (point 321,
   * Fable review 19/12: the AI bought the extension and never had two units at once). Not while its next extension is
   * due (soldiers): its queue must empty for it. */
  private twinFree(b: Entity): boolean {
    return b.type === 'nanoassembleur' && b.exts.includes('assembleur') && b.queue.length === 1 && DEFS[b.queue[0]].kind === 'unit';
  }

  /** Units from the production buildings. */
  private soldiers(ctx: Turn): void {
    const { w, f, mine, army, buildings, rally, firstTech, saving, reserve, researchReserve, unitReserve, zKeep, gatewaysKeep, nextResearch, nextExtension } = ctx;
    // Its energy at hand, the next research also keeps its minerals from the units.
    const researchCost = nextResearch && (DEFS[nextResearch] as UpgradeDef).cost;
    ctx.keep = researchCost && ctx.energy - researchReserve >= researchCost.energy ? researchCost.minerals : 0;
    let advancedKeep = 0;
    this.advancedEnergyShort = false;
    // Heavier units from the other production buildings, one at a time, when affordable; a few of each support kind.
    for (const t of buildings.filter((b) => !kin(b, f.barracks) && !kin(b, f.hq) && b.buildLeft === 0 && (b.queue.length === 0 || (this.twinFree(b) && !(nextExtension && (b.def as BuildingDef).researches?.includes(nextExtension)))) && (b.def as BuildingDef).trains?.length)) {
      // The kind it has fewest of that it can pay for (Discobole and Chimère take turns; an Ankylosaure it could not pay
      // held the Créaturium to one Plésiosaure); against flyers, only what can shoot them. One of each unarmed unit
      // (Scarabée, Isdaris Espion and Voyageur).
      // The one in training counted too (its second line: no third Espion for a cap of two, Fable review 19/12).
      const own = (u: string) => mine.filter((o) => o.type === u).length + t.queue.filter((q) => q === u).length;
      // The Observateurs' second one (Couloir temporel) with one base too from minute 12 (équilibreur 05/12: unused).
      // Two once the Couloir temporel is researched: one Porte temporelle at home, one with the wave (gates).
      const unarmed = (u: string) => (abilitiesOf(DEFS[u] as UnitDef).includes('couloir') && w.level(this.player, ABILITIES.couloir.research ?? 'couloir') ? 2 : 1);
      // The Dragon only against an enemy strong in flyers (équilibreur 05/12).
      // Humains, Blindés: Scarabées and Bourdons in numbers.
      const more = (u: string) => (this.strategy.id === 'blindes' ? (BLINDES[u] ?? 0) : 0);
      const trains = ((t.def as BuildingDef).trains ?? []).filter((u) => (u !== 'dragon' || this.enemyAir >= BALANCE.ai.antiAir.per) && !w.lacks(this.player, u, undefined, t) && (arms((DEFS[u] as UnitDef).attack) || own(u) < Math.max(unarmed(u), more(u))) && (t.type === f.tech || own(u) < Math.max(3, more(u))) && own(u) < (CAPPED[u] ?? Infinity));
      // Its two Espions first once a second base stands (the Couloir temporel, above).
      const corridor = (u: string) => abilitiesOf(DEFS[u] as UnitDef).includes('couloir') && own(u) < unarmed(u);
      const antiAirTrains = trains.filter((u) => arms((DEFS[u] as UnitDef).attack) && reaches((DEFS[u] as UnitDef).attack!, true));
      const pays = (u: string) => ctx.minerals - ctx.keep >= (DEFS[u] as UnitDef).cost.minerals && ctx.energy >= (DEFS[u] as UnitDef).cost.energy && (DEFS[u] as UnitDef).supply <= this.room(ctx);
      // Against flyers, what shoots them if one can be paid, else what can (the last Créaturium waited for an
      // Ankylosaure it could not pay, its Plésiosaure left out).
      // (while minerals come in, it waits for the anti-air unit, as before).
      // Not for supply: minerals coming in free none.
      const order = (this.enemyAir && antiAirTrains.length && (antiAirTrains.some(pays) || (w.tick - this.lastIncome < ticks(60) && antiAirTrains.some((u) => (DEFS[u] as UnitDef).supply <= this.room(ctx)))) ? antiAirTrains : trains).slice().sort((a, b) => Number(corridor(b)) - Number(corridor(a)) || own(a) - own(b));
      // The tech building waits for the energy of a unit it has none of, its minerals there, rather than train another
      // of the cheaper ones (the Ankylosaure, 390, never came: a Plésiosaure, 225, left each time the energy got there).
      const first = order.find((u) => arms((DEFS[u] as UnitDef).attack));
      // (for its energy only: short of supply, another unit goes)
      if (f === FACTIONS.humains && t.type === f.tech && first && own(first) === 0 && ctx.energy < (DEFS[first] as UnitDef).cost.energy && (DEFS[first] as UnitDef).supply <= this.room(ctx) && ctx.minerals - ctx.keep >= (DEFS[first] as UnitDef).cost.minerals && order.some((u) => u !== first && own(u) > 0 && pays(u)) && buildings.some((b) => (b.def as BuildingDef).energyRate && b.buildLeft === 0)) continue;
      // Humans: a unit an advanced building has none of and cannot pay yet keeps its minerals from the Casernes while
      // minerals come in (the Casernes drained the bank each turn: no Scarabée at 500 nor Char Pégase at 650 came).
      if (f === FACTIONS.humains && first && own(first) === 0 && !pays(first) && w.tick - this.lastIncome < ticks(60) && !order.some((u) => own(u) === 0 && pays(u))) {
        advancedKeep = Math.max(advancedKeep, (DEFS[first] as UnitDef).cost.minerals);
        if (ctx.energy < (DEFS[first] as UnitDef).cost.energy) this.advancedEnergyShort = true;
        continue;
      }
      const type = order.find(pays);
      const def = type && (DEFS[type] as UnitDef);
      if (!def || (saving && !(firstTech && t.type === f.tech)) || this.room(ctx) < def.supply) continue;
      ctx.out.push({ player: this.player, kind: 'train', ids: [t.id], type });
      ctx.minerals -= def.cost.minerals;
      ctx.energy -= def.cost.energy;
    }
    this.advancedHeld = advancedKeep;
    if (!advancedKeep) this.advancedEnergyShort = false;
    // Every barracks idle for 20 s with minerals kept for the tech, the research or an advanced unit: one round of units
    // anyway (the analyser's most frequent fault, « Production arrêtée »: Humans' Casernes idle a minute and more with
    // 500 to 1 700 in the bank, 2.1 times a game; 1.4 for the Isdaris). Not the Z, whose tech waits on those minerals
    // (50 wins in 96 with it, 53 without).
    // Not the Caserne volante about to take off (flyBarracks): a unit queued there kept it on the ground.
    const barracks = buildings.filter((b) => !f.gods && kin(b, f.barracks) && b.buildLeft === 0 && !(this.flyer?.leaving && b.id === this.flyer.id));
    if (barracks.length && barracks.every((b) => b.queue.length === 0)) this.stalledSince ??= w.tick;
    else this.stalledSince = undefined;
    const stalled = !this.easy && f !== FACTIONS.z && this.stalledSince !== undefined && w.tick - this.stalledSince >= ticks(20);
    const held = stalled ? 0 : ctx.keep + gatewaysKeep + zKeep + advancedKeep;
    for (const c of barracks) {
      if (!c.rally) ctx.out.push({ player: this.player, kind: 'smart', ids: [c.id], x: rally.x, y: rally.y });
      // The savings for the next base too: the Humains' Casernes stood idle 1 to 2 minutes with 1 000 minerals and more,
      // those savings going into other buildings meanwhile (Adrien 21/12, backlog 444).
      if ((saving && !stalled) || c.queue.length > (this.easy ? 0 : 1) || this.room(ctx) <= 0) continue;
      // The invisible raiders counted too (out of the army, their cap was never reached).
      const type = this.nextUnit(Math.max(0, ctx.energy - unitReserve), [...army, ...ctx.raiders, ...ctx.hunters, ...ctx.strikers], ctx.minerals - held, c, this.room(ctx), Math.max(0, ctx.energy - reserve));
      const def = DEFS[type] as UnitDef;
      // Z: the minerals of the next step of its tech are kept once its energy is there (zKeep); its energy, kept from
      // the energy-hungry socles only, never holds back one that costs none.
      // A unit costing no energy is never held back by the energy kept for the tech (it spends none of it: the Casernes
      // trained nothing from minute 8 to 11, energy under the Créaturium's 400).
      // A Phalangiste or Belluaire due for its share of the army: above the tech's reserve only, not the next
      // research's too (625 to 1075 energy were wanted, never there).
      const shared = SHARED.includes(type);
      if (ctx.minerals - held < def.cost.minerals || ctx.energy - (def.cost.energy ? (shared ? reserve : unitReserve) : 0) < def.cost.energy) {
        // No minerals coming in: waiting for it is for ever, the rotation moves on to what the bank can pay.
        if (w.tick - this.lastIncome >= ticks(60)) this.trained++;
        continue;
      }
      // Z: a socle waits until its weapon is affordable too, rather than leave with the machine gun.
      const accOrdered = ctx.out.some((o) => o.kind === 'train' && o.weapon === 'accumulateur');
      const weapon = this.weaponFor(def, ctx.energy - unitReserve, ctx.minerals - Math.min(held, ctx.keep + gatewaysKeep + zKeep), accOrdered);
      const cost = withKit(def, weapon);
      // The weapon's price above the same reserves as the socle's. Waiting for it moves the rotation on: the same socle
      // and weapon came back every turn, and nothing else did.
      if (ctx.minerals - Math.min(held, ctx.keep + gatewaysKeep + (weapon ? zKeep : 0)) < cost.minerals || ctx.energy - (weapon && cost.energy ? unitReserve : 0) < cost.energy) {
        if (weapon) this.trained++;
        continue;
      }
      // A unit its building cannot train yet (a Soigneur before the Alchimisterie) is not asked for: the simulation refused
      // it every think (QA 0.9.196: 1 116 « Requiert : Alchimisterie »). The turn goes on as before, its budget kept for it.
      if (!w.lacks(this.player, type, undefined, c)) ctx.out.push({ player: this.player, kind: 'train', ids: [c.id], type, weapon });
      ctx.minerals -= cost.minerals;
      ctx.energy -= cost.energy;
      this.trained++;
    }
  }

  /** Z: socle evolutions, building weapons, Centre K kits and Canon IEM. */
  private machines(ctx: Turn): void {
    const { w, f, mine, army, buildings, minute, enemyCloaks, unitReserve } = ctx;
    // No base: what is left goes to the headquarters to raise again.
    if (!this.settled(ctx.home)) return;
    // Z: socles resting at home evolve into their next tier once it is researched (Z.doc), when affordable.
    // The Barge too (kept out of the army), empty and at rest by the rally point, not as it lights a cliff.
    for (const u of [...army, ...mine.filter((b) => b.type === 'barge' && this.idleCarrier(b) && b.id !== this.spotter && !b.order && dist(b.x, b.y, ctx.rally.x, ctx.rally.y) < 8 * FP)]) {
      const next = w.nextTier(u);
      if (!next || u.evolving || this.wave.has(u.id) || (u.order && u.order.kind !== 'move') || w.level(this.player, `r${u.type}`) <= u.tier) continue;
      if (ctx.minerals - ctx.keep < next.cost.minerals || ctx.energy - unitReserve < next.cost.energy) continue;
      ctx.out.push({ player: this.player, kind: 'evolve', ids: [u.id] });
      ctx.minerals -= next.cost.minerals;
      ctx.energy -= next.cost.energy;
    }

    // Z: Tourelles, then from 10 min Assimilateurs, get a weapon of their own (Laser, rockets against flyers).
    for (const b of buildings) {
      const allowed = (b.def as BuildingDef).weapons;
      if (!allowed || b.kit || b.buildLeft > 0 || (b.type === f.extractor && minute < 10)) continue;
      const k = (this.enemyAir ? ['roquettes', 'laser'] : ['laser', 'roquettes']).find((o) => allowed.includes(o) && !(WEAPONS[o].research && !w.level(this.player, WEAPONS[o].research!)));
      const cost = k && WEAPONS[k].cost;
      if (!cost || ctx.minerals - ctx.keep < cost.minerals + 100 || ctx.energy - unitReserve < cost.energy) continue;
      ctx.out.push({ player: this.player, kind: 'arm', ids: [b.id], weapon: k });
      ctx.minerals -= cost.minerals;
      ctx.energy -= cost.energy;
    }

    // Z Centre K: kits on socles of the army (Détection against invisible enemies, Auto-réparateur on evolved socles,
    // one Balise offensive), and the Canon IEM at the costliest enemy machine in sight.
    // Off its creep (its Pod or Intelligence lost), it fits no kit (the simulation refuses: 380 refusals in a game, QA
    // 0.9.202 B1).
    const centrek = buildings.find((b) => b.type === 'centrek' && b.buildLeft === 0 && (BALANCE.rules.z.offCreep.produces || w.onCreep(b)));
    if (centrek) {
      const socles = army.filter((u) => (u.def as UnitDef).weaponLevel && u.hp > 0);
      const kit = (name: string, who: Entity | undefined) => {
        const ab = ABILITIES[name];
        if (!who || centrek.abilityCd || ctx.minerals - ctx.keep < (ab.minerals ?? 0) || ctx.energy - unitReserve < (ab.energy ?? 0)) return false;
        ctx.out.push({ player: this.player, kind: 'ability', ids: [centrek.id], name, x: who.x, y: who.y });
        ctx.minerals -= ab.minerals ?? 0;
        ctx.energy -= ab.energy ?? 0;
        return true;
      };
      const has = (bit: number) => mine.some((u) => u.support & bit);
      if (!(enemyCloaks && !has(KIT.detection) && kit('kitdetection', socles[0]))) {
        // Spare energy (nothing else takes it late on): Auto-réparateur on any socle, then Invisibilité.
        if (!kit('kitreparateur', socles.find((u) => (u.tier > 1 || ctx.energy > 600) && !(u.support & KIT.reparateur))) && ctx.energy > 600) kit('kitinvisibilite', socles.find((u) => !(u.support & KIT.invisibilite)));
      }
    }
  }

  /**
   * Humains, the Caserne volante (équilibreur 05/12, « 3A pour tester », Adrien 10/12): where it stands, first that
   * holds:
   * - rush: morphed early (minute RUSH_FROM), it lands RUSH_SHORT tiles short of the enemy's base and trains there, a
   *   Fortin raised by it; brought home at minute RUSH_UNTIL, hurt, or the base raided, once a game;
   * - forward: a wave of six near its target, it lands 18 tiles short of it, its units out by the front; back once the
   *   wave is lost or held, the base raided or it hurt;
   * - pont-levis: two walkers or more below the ramp for GATE_AFTER seconds (none of ours below it), it lands at the
   *   top of the ramp and shuts it; up again RAISE_AFTER seconds after the last one and GATE_HOLD after landing;
   * - home, its own place.
   * Landed elsewhere than where it should be: its queue emptied, up.
   */
  private flyBarracks(ctx: Turn): void {
    const { w, f, mine, home, rally, minute } = ctx;
    if (f !== FACTIONS.humains || this.easy) return;
    let b = this.flyer ? w.entities.get(this.flyer.id) : undefined;
    if (b && (b.hp <= 0 || b.owner !== this.player || (b.type !== 'casernevolante' && b.type !== 'casernevol'))) b = this.flyer = undefined;
    if (!b) {
      b = mine.find((e) => e.type === 'casernevolante' && e.buildLeft === 0);
      if (!b) return;
      this.flyer = { id: b.id, home: [b.tx, b.ty], rush: this.rushes && minute < RUSH_UNTIL && !this.rushed ? 'due' : undefined };
      this.rushed = true;
    }
    const fl = this.flyer!;
    const size = (DEFS.casernevolante as BuildingDef).size;
    const at = ([tx, ty]: [number, number]) => ({ x: (tx + (size >> 1)) * FP + FP / 2, y: (ty + (size >> 1)) * FP + FP / 2 });
    const wave = [...this.wave].map((id) => w.entities.get(id)).filter((u): u is Entity => !!u && !!w.fightsWith(u));
    const body = this.body(wave);
    const enemy = this.enemyTarget(home);
    const target = body && enemy;
    const short = (tiles: number) => {
      const d = dist(enemy!.x, enemy!.y, home.x, home.y);
      const k = Math.min(1, (tiles * FP) / Math.max(d, 1));
      return this.landing(enemy!.x + Math.trunc((home.x - enemy!.x) * k), enemy!.y + Math.trunc((home.y - enemy!.y) * k), size);
    };
    const hurtB = b.hp * 2 < b.maxHp;
    // Rush: its spot once, kept; over at RUSH_UNTIL, hurt or raided.
    if (fl.rush === 'due') fl.rush = enemy ? this.hidden(home, enemy, size) ?? short(RUSH_SHORT) : undefined;
    if (fl.rush && (minute >= RUSH_UNTIL || hurtB || this.danger)) fl.rush = undefined;
    // Forward: out once a wave of six stands near its target.
    if (!fl.rush && !fl.out && !this.scared && !this.danger && wave.length >= 6 && body && target && dist(body.x, body.y, target.x, target.y) < 25 * FP && !hurtB) {
      fl.out = short(18);
    } else if (fl.out && (this.scared || this.danger || !wave.length || hurtB)) fl.out = undefined;
    // Pont-levis: armed enemies within 20 tiles of the ramp's top, none of our soldiers below it within 15.
    const ramp = this.rampOf(home);
    if (ramp && !fl.gate) fl.gate = this.landing(ramp.x, ramp.y, size, home);
    const below = (u: Entity) => !this.onPlateau(home, Math.floor(u.x / FP), Math.floor(u.y / FP), 1);
    // Walkers below the plateau only (not flyers, not a raid already in), two at least, seen GATE_AFTER seconds on end;
    // once shut, held RAISE_AFTER seconds past the last of them and GATE_HOLD seconds past its landing (a scout seen
    // once, or one of ours stepping down, had it flying to and fro: 20 lifts in a game).
    const threat = !!ramp && this.visibleFoes().filter((e) => e.def.kind === 'unit' && !flies(e) && below(e) && dist(e.x, e.y, ramp.x, ramp.y) < 20 * FP).length >= 2;
    // Ours below: soldiers and workers by the ramp, or a builder asking the way (it opens at once, whatever the hold).
    const way = this.wayOut !== undefined && w.tick - this.wayOut < ticks(10);
    const oursBelow = !!ramp && (way || [...ctx.army, ...ctx.serfs].some((u) => !flies(u) && dist(u.x, u.y, ramp.x, ramp.y) < 15 * FP && below(u)));
    if (!threat) fl.seen = undefined;
    else if (!oursBelow && w.tick - (fl.seen ??= w.tick) >= ticks(GATE_AFTER)) fl.shutUntil = Math.max(fl.shutUntil ?? 0, w.tick + ticks(RAISE_AFTER));
    const onGate = b.type === 'casernevolante' && !!fl.gate && b.tx === fl.gate[0] && b.ty === fl.gate[1];
    if (!onGate) fl.gateAt = undefined;
    else if (fl.gateAt === undefined) fl.shutUntil = Math.max(fl.shutUntil ?? 0, (fl.gateAt = w.tick) + ticks(GATE_HOLD));
    const shut = !!fl.gate && !hurtB && !way && (fl.shutUntil ?? 0) > w.tick;
    const dest = fl.rush ?? fl.out ?? (shut ? fl.gate : undefined) ?? fl.home;
    if (b.type === 'casernevolante') {
      const there = b.tx === dest[0] && b.ty === dest[1];
      // Landed: up when it should be elsewhere, its queue emptied first.
      fl.leaving = !there;
      if (fl.leaving) {
        if (b.queue.length) ctx.out.push({ player: this.player, kind: 'cancel', ids: [b.id] });
        // Its sheltered Serfs would fly with it (Adrien 21/12, Q39): out first, they stay to mine (Codex: the Refuge's own
        // unload may come later in the same turn).
        else if (mine.some((u) => u.inside === b.id)) ctx.out.push({ player: this.player, kind: 'unload', ids: [b.id] });
        else if (b.abilityCd === 0) ctx.out.push({ player: this.player, kind: 'ability', ids: [b.id], name: 'envol' });
      } else if ((dest === fl.rush || dest === fl.out) && enemy) {
        // Out: its units wait by it, on its side toward the enemy, for the next wave.
        const d = Math.max(dist(b.x, b.y, enemy.x, enemy.y), 1);
        const k = ((size / 2 + 2) * FP) / d;
        const [rx, ry] = [b.x + Math.trunc((enemy.x - b.x) * k), b.y + Math.trunc((enemy.y - b.y) * k)];
        if (!b.rally || dist(b.rally.x, b.rally.y, rx, ry) > FP) ctx.out.push({ player: this.player, kind: 'smart', ids: [b.id], x: rx, y: ry });
        // Rush: a Fortin raised by it (a worker sent from home), asked again a minute later if none stands.
        if (dest === fl.rush) {
          fl.post = dest;
          this.rushFortin(ctx, b);
        }
      } else if (!b.rally || dist(b.rally.x, b.rally.y, rally.x, rally.y) > 3 * FP) ctx.out.push({ player: this.player, kind: 'smart', ids: [b.id], x: rally.x, y: rally.y });
      return;
    }
    // Aloft: to where it should be (its place taken meanwhile: the nearest free one).
    fl.leaving = false;
    if (b.abilityCd > 0) return;
    if (!w.canPlace('casernevolante', dest[0], dest[1], this.player, undefined, true)) {
      const near = this.landing(at(dest).x, at(dest).y, size, dest === fl.gate ? home : undefined);
      if (!near) {
        if (dest === fl.rush) fl.rush = undefined;
        else if (dest === fl.out) fl.out = undefined;
        else if (dest === fl.gate) fl.shutUntil = undefined;
        return;
      }
      if (dest === fl.home) fl.home = near;
      else if (dest === fl.rush) fl.rush = near;
      else if (dest === fl.out) fl.out = near;
      else fl.gate = near;
      return;
    }
    const p = at(dest);
    if (!(b.order?.kind === 'cast' && b.order.x !== undefined && dist(b.order.x, b.order.y!, p.x, p.y) < FP)) ctx.out.push({ player: this.player, kind: 'ability', ids: [b.id], name: 'atterrissage', x: p.x, y: p.y });
  }

  /**
   * Rush (flyBarracks): where the Caserne volante hides, RUSH_SHORT tiles short of the enemy base and RUSH_ASIDE tiles
   * aside of the line between the bases (the side drawn with the game's seed first), the spot farthest off the enemy's
   * road to us, HIDE_FROM tiles off it at least if any is.
   */
  private hidden(home: Entity, enemy: Entity, size: number): [number, number] | undefined {
    const g = this.world.grid;
    const [ex, ey] = [Math.floor(enemy.x / FP), Math.floor(enemy.y / FP)];
    const [hx, hy] = [Math.floor(home.x / FP), Math.floor(home.y / FP)];
    const len = Math.max(1, Math.sqrt((hx - ex) * (hx - ex) + (hy - ey) * (hy - ey)));
    const [ux, uy] = [(hx - ex) / len, (hy - ey) / len];
    const [ox, oy] = [ex + ux * Math.min(RUSH_SHORT, len), ey + uy * Math.min(RUSH_SHORT, len)];
    const [ax, ay] = g.nearestOpen(ex, ey, -1);
    const [bx, by] = g.nearestOpen(hx, hy, -1);
    const road = g.findPath(ax, ay, bx, by).map((t) => [t % g.width, Math.floor(t / g.width)]);
    // Squared, in integers: Math.hypot rounds differently from one engine to another (every client runs the AIs).
    const off = (tx: number, ty: number) => road.reduce((m, [x, y]) => Math.min(m, (x - tx) * (x - tx) + (y - ty) * (y - ty)), Infinity);
    const side = hash(this.seed, this.player, 'aside') % 2 ? -1 : 1;
    let best: [number, number] | undefined;
    let far = -1;
    for (const k of RUSH_ASIDE) {
      for (const s of [side, -side]) {
        const spot = this.landing(Math.trunc((ox - uy * s * k) * FP), Math.trunc((oy + ux * s * k) * FP), size);
        if (!spot) continue;
        const [cx, cy] = [spot[0] + (size >> 1), spot[1] + (size >> 1)];
        // A plateau with no way down: its units and the Fortin's worker would be stuck there.
        const [sx, sy] = g.nearestOpen(cx, cy, -1);
        g.findPath(sx, sy, ax, ay);
        if (!g.pathReached) continue;
        const d = off(cx, cy);
        if (d >= HIDE_FROM * HIDE_FROM) return spot;
        if (d > far) [best, far] = [spot, d];
      }
    }
    return best;
  }

  /**
   * Rush (flyBarracks): the strike group, once STRIKE_SIZE strong, goes for the enemy building farthest from the enemy
   * army (from its headquarters nearest us, with no army seen), never the waves' target (Adrien 19/12: « une attaque sur un point
   * inattendu »); a target fallen, the next.
   */
  private strikeOut(ctx: Turn): void {
    const { w, home, strikers } = ctx;
    // The group gone: one group a rush (Adrien: « un groupe »), none made after it.
    if (!strikers.length) return this.strike.clear();
    let at = this.strikeAt !== undefined ? w.entities.get(this.strikeAt) : undefined;
    if (at && (at.hp <= 0 || !w.hostile(at.owner, this.player))) at = undefined;
    if (!at) {
      // Not sent yet: waits for STRIKE_SIZE while the Caserne volante stays out; it gone home, three go, fewer join the army.
      const out = !!this.flyer?.rush && this.flyer.rush !== 'due';
      if (this.strikeAt === undefined && strikers.length < (out ? STRIKE_SIZE : 3)) {
        if (!out) this.strike.clear();
        return;
      }
      at = this.unexpected(home);
      // Nothing else to strike (or no way there): back to the army.
      if (!at) return void ([this.strike, this.strikeAt] = [new Set(), undefined]);
      this.strikeAt = at.id;
    }
    // On their way (an attack-move there) or fighting on it: left to it.
    const idle = strikers.filter((u) => !u.acid && !(u.order?.kind === 'attack' || (u.order?.kind === 'attackMove' && dist(u.order.x, u.order.y, at!.x, at!.y) <= 4 * FP)));
    if (idle.length) ctx.out.push({ player: this.player, kind: 'attack', ids: idle.map((u) => u.id), x: at.x, y: at.y });
  }

  /** The strike group's target: an enemy building other than the waves', farthest from the enemy army seen (from its nearest headquarters, none seen), the undefended first. */
  private unexpected(home: Entity): Entity | undefined {
    const w = this.world;
    const main = this.enemyTarget(home);
    const foes = this.visibleFoes().filter((e) => e.def.kind === 'unit' && !!w.fightsWith(e) && !(e.def as UnitDef).worker);
    // No army seen: it stands by its headquarters nearest us, where it is made.
    let hq: Entity | undefined;
    for (const e of w.entities.values()) if (w.hostile(e.owner, this.player) && kin(e, FACTIONS[w.players[e.owner].faction].hq) && (!hq || dist(e.x, e.y, home.x, home.y) < dist(hq.x, hq.y, home.x, home.y))) hq = e;
    const from = this.body(foes) ?? hq ?? main;
    if (!from) return undefined;
    // The same enemy: at three sides or more, the farthest from the army seen could be a third one across the map.
    const owner = (main ?? hq)?.owner;
    const armed = [...w.entities.values()].filter((e) => w.hostile(e.owner, this.player) && e.def.kind === 'building' && !!w.fightsWith(e));
    let pick: Entity | undefined;
    let best = -Infinity;
    for (const b of w.entities.values()) {
      if (b === main || b.def.kind !== 'building' || b.hp <= 0 || b.owner !== owner) continue;
      const guarded = armed.some((a) => dist(a.x, a.y, b.x, b.y) < 8 * FP);
      const score = dist(b.x, b.y, from.x, from.y) - (guarded ? 1000 * FP : 0);
      if (score > best || (score === best && pick && b.id < pick.id)) [pick, best] = [b, score];
    }
    return pick;
  }

  /** Rush (flyBarracks): a Fortin by the Caserne volante landed near the enemy, by a worker from home, one at a time, its price kept back while it walks. */
  private rushFortin(ctx: Turn, b: Entity): void {
    const { w, serfs, home } = ctx;
    const fort = DEFS.fortin as BuildingDef;
    if (w.lacks(this.player, 'fortin')) return;
    if ([...w.entities.values()].some((e) => e.owner === this.player && e.type === 'fortin' && dist(e.x, e.y, b.x, b.y) < 8 * FP)) return;
    // A worker on its way: its price kept back until it arrives (the world takes it there), none sent after it.
    if (serfs.some((s) => s.order?.kind === 'build' && s.order.type === 'fortin' && dist((s.order.tx! + fort.size / 2) * FP, (s.order.ty! + fort.size / 2) * FP, b.x, b.y) < 9 * FP)) {
      ctx.minerals -= fort.cost.minerals;
      ctx.energy -= fort.cost.energy;
      return;
    }
    if (ctx.minerals < fort.cost.minerals || ctx.energy < fort.cost.energy) return;
    const spot = this.spot('fortin', home, { x: b.x, y: b.y });
    if (!spot || dist((spot[0] + fort.size / 2) * FP, (spot[1] + fort.size / 2) * FP, b.x, b.y) > 8 * FP || this.underFire({ x: (spot[0] + fort.size / 2) * FP, y: (spot[1] + fort.size / 2) * FP })) return;
    const worker = serfs.filter((s) => s.order?.kind === 'gather' && s.carry === 0).sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y) || a.id - c.id)[0];
    if (!worker) return;
    ctx.out.push({ player: this.player, kind: 'build', ids: [worker.id], type: 'fortin', tx: spot[0], ty: spot[1] });
    ctx.minerals -= fort.cost.minerals;
    ctx.energy -= fort.cost.energy;
  }

  /** A footprint where a building of this size may land, nearest the point (within 6 tiles); ties toward the map's corner the point faces from, as spot() does. */
  private landing(x: number, y: number, size: number, plateau?: Entity): [number, number] | undefined {
    const w = this.world;
    const [cx, cy] = [Math.floor(x / FP) - (size >> 1), Math.floor(y / FP) - (size >> 1)];
    const sx = 2 * x < w.map.width * FP ? 1 : -1;
    const sy = 2 * y < w.map.height * FP ? 1 : -1;
    let best: [number, number] | undefined;
    let key = [Infinity, 0, 0];
    for (let ty = cy - 6; ty <= cy + 6; ty++) {
      for (let tx = cx - 6; tx <= cx + 6; tx++) {
        if (!w.canPlace('casernevolante', tx, ty, this.player, undefined, true) || (plateau && !this.onPlateau(plateau, tx, ty, size))) continue;
        const k = [(tx - cx) * (tx - cx) + (ty - cy) * (ty - cy), (tx - cx) * sx, (ty - cy) * sy];
        if (k[0] < key[0] || (k[0] === key[0] && (k[1] < key[1] || (k[1] === key[1] && k[2] < key[2])))) [best, key] = [[tx, ty], k];
      }
    }
    return best;
  }

  /**
   * Dieux, the Drake géant (équilibreur 05/12: a transport, or hit points flying over the front): one in a wave still at
   * home takes the wave's slowest ground units on board (6 of supply, no god), holding up to 10 seconds for them, when
   * the target is far; it lets them out 8 tiles from the target, by an enemy that fights, or hurt. After advance: its
   * orders come last.
   */
  private giants(ctx: Turn): void {
    const { w, mine, home, rally } = ctx;
    const target = this.wave.size ? this.enemyTarget(home) : undefined;
    for (const g of mine) {
      if (g.type !== 'drakegeant' || g.hp <= 0) continue;
      const aboard = mine.filter((u) => u.inside === g.id);
      const foes = this.visibleFoes().some((e) => dist(e.x, e.y, g.x, g.y) < 7 * FP);
      // Out of the wave (called home, fleeing) with riders: they get out, to defend or fall back on foot.
      if (aboard.length) {
        if (!this.wave.has(g.id) || !target || foes || g.hp * 2 < g.maxHp || dist(g.x, g.y, target.x, target.y) <= 8 * FP) ctx.out.push({ player: this.player, kind: 'unload', ids: [g.id] });
        continue;
      }
      if (!this.wave.has(g.id)) continue;
      const since = this.boarding.get(g.id);
      if (!target || foes || g.hp * 2 < g.maxHp || dist(g.x, g.y, rally.x, rally.y) > 6 * FP || dist(g.x, g.y, target.x, target.y) <= DROP_FROM * FP || (since !== undefined && w.tick - since >= ticks(10))) continue;
      let room = w.room(g);
      const riders: Entity[] = [];
      const by = [...this.wave].map((id) => w.entities.get(id)).filter((u): u is Entity => !!u && u !== g && !u.inside && !flies(u) && !(u.def as UnitDef).levels && dist(u.x, u.y, g.x, g.y) < 6 * FP);
      for (const u of by.sort((a, b) => a.speed - b.speed || a.id - b.id)) {
        const need = Math.max(1, (u.def as UnitDef).supply);
        if (need > room) continue;
        room -= need;
        riders.push(u);
      }
      if (!riders.length) continue;
      if (since === undefined) this.boarding.set(g.id, w.tick);
      const ids = riders.filter((u) => !(u.order?.kind === 'enter' && u.order.target === g.id)).map((u) => u.id);
      if (ids.length) ctx.out.push({ player: this.player, kind: 'smart', ids, x: g.x, y: g.y, target: g.id });
      // It waits for them where it is.
      if (!(g.order?.kind === 'move' && dist(g.order.x, g.order.y, g.x, g.y) < FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [g.id], x: g.x, y: g.y });
    }
    for (const id of this.boarding.keys()) if (!this.wave.has(id)) this.boarding.delete(id);
  }

  /** Z: the Barge ferries a leaving wave. */
  private barge(ctx: Turn): void {
    const { w, mine, home, buildings, minute, rally } = ctx;
    // Z Barge: one, once researched, kept out of the waves; it ferries the ground units of a leaving wave that stand
    // by it, flies them to the target and lets them out 7 tiles short, then comes back.
    const barge = mine.find((u) => u.type === 'barge' && u.hp > 0);
    const deck = buildings.find((b) => (b.def as BuildingDef).trains?.includes('barge') && b.buildLeft === 0 && b.queue.length === 0);
    if (!barge && deck && minute > 14 && !ctx.saving && this.room(ctx) >= (DEFS.barge as UnitDef).supply && !w.lacks(this.player, 'barge') && !buildings.some((b) => b.queue.includes('barge')) && ctx.minerals - ctx.keep >= (DEFS.barge as UnitDef).cost.minerals + 100) {
      ctx.out.push({ player: this.player, kind: 'train', ids: [deck.id], type: 'barge' });
      ctx.minerals -= (DEFS.barge as UnitDef).cost.minerals;
    }
    if (barge && !this.drops.has(barge.id) && barge.id !== this.spotter) {
      this.wave.delete(barge.id);
      const aboard = mine.filter((u) => u.inside === barge.id);
      const goal = this.enemyTarget(home);
      if (aboard.length && goal) {
        // Once on its way, not sent again (each order started its path over).
        const going = barge.order?.kind === 'move' && dist(barge.order.x, barge.order.y, goal.x, goal.y) < FP;
        if (dist(barge.x, barge.y, goal.x, goal.y) > 7 * FP) {
          if (!going) ctx.out.push({ player: this.player, kind: 'move', ids: [barge.id], x: goal.x, y: goal.y });
        }
        else ctx.out.push({ player: this.player, kind: 'unload', ids: [barge.id] });
      } else if (dist(barge.x, barge.y, rally.x, rally.y) > 5 * FP) {
        // Unloaded, it turns back at once (its flight to the target went on after the unload).
        if (barge.order?.kind !== 'move' || dist(barge.order.x, barge.order.y, rally.x, rally.y) > 5 * FP) ctx.out.push({ player: this.player, kind: 'move', ids: [barge.id], x: rally.x, y: rally.y });
      } else if (goal) {
        let room = w.room(barge) - w.load(barge);
        const riders: number[] = [];
        for (const id of this.wave) {
          const u = w.entities.get(id);
          if (!u || u.inside || flies(u) || u.order?.kind === 'enter' || dist(u.x, u.y, barge.x, barge.y) > 6 * FP || (u.def as UnitDef).supply > room) continue;
          room -= (u.def as UnitDef).supply;
          riders.push(u.id);
        }
        if (riders.length) ctx.out.push({ player: this.player, kind: 'smart', ids: riders, x: barge.x, y: barge.y, target: barge.id });
      }
    }
  }

  /** Dieux: the god the Porte summons next, its time come (and none summoning). */
  private nextGod(ctx: Turn): string | undefined {
    const { w, f, mine, home, buildings, minute, saving } = ctx;
    if (!f.gods || saving || !kin(home, f.hq) || home.queue.length) return undefined;
    // The first one due that can come (one waiting on gods summoned after it in a strategy's order held every god behind it).
    const due = this.gods.filter(([g, from]) => minute >= from && !mine.some((e) => e.type === g) && !buildings.some((b) => b.queue.includes(g)));
    const next = this.doctrine === LEGACY ? due[0] : due.find(([g]) => !w.lacks(this.player, g));
    return next && !w.lacks(this.player, next[0]) ? next[0] : undefined;
  }

  /**
   * Doctrine: a god whose army fights, or whose base is raided, within `godsFight` tiles joins the fight: the attack
   * pauses its queue, progress and price kept (balance designer, mail of 2026-11-28), and the simulation takes it up
   * again once the fight is over (World.mayResume); it queues nothing more till `godsCalm` seconds have passed without one.
   * In AI against AI the gods spent most of their time summoning, rooted to the spot, while their army fought by them.
   */
  private godsJoin(ctx: Turn): void {
    const d = this.doctrine;
    this.fighting.clear();
    if (this.easy || !d.godsFight) return;
    const { w, gods, army, buildings } = ctx;
    if (!gods.length) return;
    const R = d.godsFight * FP;
    const foes = this.visibleFoes().filter((e) => e.def.kind === 'unit');
    for (const g of gods) {
      const near = foes.filter((e) => dist(e.x, e.y, g.x, g.y) < R);
      const fights = near.length > 0 && (army.some((u) => dist(u.x, u.y, g.x, g.y) < R && (u.order?.kind === 'attack' || u.order?.kind === 'attackMove' || u.cooldown > 0)) || near.some((e) => buildings.some((b) => dist(b.x, b.y, e.x, e.y) < 10 * FP)));
      if (fights) this.calmSince.set(g.id, w.tick);
      const since = this.calmSince.get(g.id);
      if (since === undefined || w.tick - since >= ticks(d.godsCalm)) continue;
      this.fighting.add(g.id);
      // Not one badly hurt (tactics sends it home), nor one fighting already.
      if (!fights || g.hp * 2 <= g.maxHp || g.order?.kind === 'attack' || g.order?.kind === 'attackMove' || g.order?.kind === 'cast' || g.order?.kind === 'heal') continue;
      const e = near.reduce((a, b) => (dist(b.x, b.y, g.x, g.y) < dist(a.x, a.y, g.x, g.y) ? b : a));
      ctx.out.push({ player: this.player, kind: 'attack', ids: [g.id], x: e.x, y: e.y });
    }
  }

  /** Dieux: gods, their troops, levels and artefacts. */
  private summon(ctx: Turn): void {
    const { w, f, mine, home, gods, buildings, minute, saving, reserve, unitReserve } = ctx;
    // Dieux: the Porte summons the next god when its time has come; each god summons its troops, when affordable.
    if (f.gods && !saving) {
      const next = this.nextGod(ctx);
      const def = next && (DEFS[next] as UnitDef);
      ctx.energy += ctx.godEnergy;
      if (next && def) {
        if (ctx.minerals >= def.cost.minerals && ctx.energy >= def.cost.energy && this.room(ctx) >= w.supplyOf(this.player, next)) {
          ctx.out.push({ player: this.player, kind: 'train', ids: [home.id], type: next });
          ctx.minerals -= def.cost.minerals;
          ctx.energy -= def.cost.energy;
        }
        // Saving up for it, once the first god is out: its energy too, or the troops ate every point of it (Seth's
        // Sphinx took the Puits' whole output: Apollon, due at minute 5, never came, nor Odin, and with two gods
        // summoning one unit at a time 1000 to 5000 minerals lay unspent from minute 6 to 12).
        // Only for a god with room in supply, after what this turn already ordered: one that cannot come keeps nothing.
        else if (gods.length && this.room(ctx) >= w.supplyOf(this.player, next)) {
          // Doctrine: its minerals kept only once most of its energy is there; short of energy, the minerals held for it
          // starved the troops (Dieux at 500 to 900 minerals, their gods idle, waiting for Seth's 200 energy).
          if (this.doctrine === LEGACY || ctx.energy * 2 >= def.cost.energy) ctx.minerals -= def.cost.minerals;
          ctx.energy -= def.cost.energy;
        }
      }
      // The god's troop the army lacks most against its share (ai.army.dieux); a type without a share, never.
      const share = Object.fromEntries(this.armyList) as Record<string, number>;
      // The Minotaure Roi takes the Nain's place at the front against an army of machines (équilibreur 05/12).
      if (w.level(this.player, 'coupuissant') && share.nain && this.mechanicalShare() >= 0.5) {
        share.minotaure = (share.minotaure ?? 0) + share.nain / 2;
        share.nain /= 2;
      }
      // A unit counted in the forms it turns into (an Élémentaire takes its fire form at once: never counted, Athéna
      // trained nothing else).
      const kinds = (t: string) => [t, ...(FORMS[t] ?? [])];
      const have = (t: string) => mine.filter((e) => kinds(t).includes(e.type)).length + gods.reduce((n, o) => n + o.queue.filter((q) => q === t).length, 0);
      const ratio = (g: Entity) => Math.min(...(g.def as UnitDef).trains!.filter((t) => !w.lacks(this.player, t) && share[t]).map((t) => have(t) / share[t]), Infinity);
      // Doctrine: the god whose troop the army lacks most is served first, and the others queue nothing more ahead
      // (Thor's Nains, first in line, took every mineral: Apollon's Minotaures and Athéna's Élémentaires never came).
      const order = this.doctrine === LEGACY ? gods : gods.slice().sort((a, b) => ratio(a) - ratio(b) || a.id - b.id);
      const most = order.length ? ratio(order[0]) : Infinity;
      const wanted = (g: Entity) => (g.def as UnitDef).trains!.filter((t) => !w.lacks(this.player, t) && share[t]).sort((a, b) => have(a) / share[a] - have(b) / share[b] || (a < b ? -1 : a > b ? 1 : 0));
      // Doctrine: the troop the army lacks most, short of minerals only, keeps its price from the troops a share or more
      // ahead of it, while minerals come in (Thor's Nains, 190, took every mineral as it came: in Phalange, Apollon's
      // Minotaures, 375, never came, 28 Nains to 1 at 14 min).
      // Only for a god with room in its queue (one with a summons queued already is not waiting on minerals).
      const lack = this.doctrine !== LEGACY && order.length > 1 && order[0].queue.length <= (this.easy ? 0 : 1) ? wanted(order[0])[0] : undefined;
      const lackDef = lack ? (DEFS[lack] as UnitDef) : undefined;
      const hold = lackDef && w.tick - this.lastIncome < ticks(60) && this.room(ctx) >= lackDef.supply && !(lackDef.cost.energy > 0 && ctx.energy - unitReserve < lackDef.cost.energy) && ctx.minerals - ctx.keep < lackDef.cost.minerals ? lackDef.cost.minerals : 0;
      for (const g of order) {
        if (this.fighting.has(g.id)) continue;
        // A god keeps `godQueue` summons ahead once minerals pile up (one ahead held the Dieux' bank at 2000 to 2600).
        if (g.queue.length > (this.easy ? 0 : ctx.minerals > 400 ? this.doctrine.godQueue : 1)) continue;
        if (this.doctrine !== LEGACY && g.queue.length > 0 && ratio(g) > most + 1) continue;
        const pays = (t: string) => {
          const d = DEFS[t] as UnitDef;
          const kept = hold && have(t) / share[t] >= have(lack!) / share[lack!] + 1 ? hold : 0;
          // A troop that costs no energy is never held back by the energy kept (for the next god).
          return this.room(ctx) >= d.supply && ctx.minerals - ctx.keep - kept >= d.cost.minerals && !(d.cost.energy > 0 && ctx.energy - unitReserve < d.cost.energy);
        };
        // The one the army lacks most that can be paid (the first one out of reach kept the god idle, minerals piling up).
        const type = wanted(g).find(pays);
        const def = type && (DEFS[type] as UnitDef);
        if (!def) continue;
        ctx.out.push({ player: this.player, kind: 'train', ids: [g.id], type: type! });
        ctx.minerals -= def.cost.minerals;
        ctx.energy -= def.cost.energy;
        this.trained++;
      }
      // Minerals to spare (a margin kept for the troops), once every god is out: a god buys its next level behind
      // the summons it has queued (Thor, who always has two, never levelled otherwise).
      // Not Gaïa: her levels only speed up buildings, and measured, they ate the minerals the next gods were saved with.
      // Only once the first-rank gods are out; the minerals saved for the next god due are already set aside above.
      // (or from minute 12 anyway: short of energy, Apollon may never come).
      const allGods = this.gods.every(([t]) => (DEFS[t] as UnitDef).requiresAny || gods.some((e) => e.type === t)) || minute >= 12;
      // A level that costs no energy (Thor's) comes sooner, from minerals to spare: energy, not minerals, held the next
      // gods back, and Thor's levels were the one place 1000 to 5000 idle minerals could go.
      for (const g of gods.filter((e) => !this.fighting.has(e.id) && (e.def as UnitDef).levels && e.queue.length <= 2 && !e.queue.includes('niveau'))) {
        const lv = (g.def as UnitDef).levels!;
        const cost = g.lvl < lv.hp.length ? w.levelOffer(g).cost : undefined;
        // Doctrine: a god's second level at once, without the margin: it summons twice as fast (base time over its
        // level), the one way the Dieux' production keeps up with their income.
        const second = this.doctrine !== LEGACY && g.lvl < this.doctrine.godLevel;
        if (!cost || !(allGods || cost.energy === 0 || second)) continue;
        if (ctx.minerals - ctx.keep - (second ? 0 : BALANCE.ai.godLevelMargin) < cost.minerals || (cost.energy > 0 && ctx.energy - reserve < cost.energy)) continue;
        ctx.out.push({ player: this.player, kind: 'train', ids: [g.id], type: 'niveau' });
        ctx.minerals -= cost.minerals;
        ctx.energy -= cost.energy;
      }
      // With an Artefacterie and resources to spare: Force, Résistance, Force, Vitesse for each god in turn.
      // Given from the Artefacterie, one at a time (it rests between two).
      // Équilibreur 05/12: the gods that fight first (Thor, who stays home, last), each for its mission: at the front
      // (melee) armour then strength, at range strength then the pace of its blows.
      const arte = buildings.find((b) => b.type === 'artefacterie' && b.buildLeft === 0 && b.abilityCd === 0);
      // The gods detect only with the Perception since Adrien 21/12 (Q59): against a side that hides, one god sees first.
      const seer = ctx.enemyCloaks && !gods.some((e) => e.arts.includes('artperception'));
      const role = (e: Entity) => [...(seer ? ['artperception'] : []), ...((e.def as UnitDef).attack && isMelee((e.def as UnitDef).attack!) ? ['artresistance', 'artforce'] : ['artforce', 'artagilite'])].filter((t) => !e.arts.includes(t) && !e.queue.includes(t));
      // Within the Artefacterie's reach (its 12, checked when given): one out with the wave held the order for good (Codex).
      const near = (e: Entity) => !!arte && !e.inside && dist(e.x, e.y, arte.x, arte.y) <= BALANCE.rules.upgrades.artefacts.range * FP;
      const g = arte && gods.filter((e) => near(e) && this.world.artefacts(e) < BALANCE.rules.upgrades.artefacts.max && role(e).length).sort((a, b) => Number(a.type === 'thor') - Number(b.type === 'thor') || a.id - b.id)[0];
      if (arte && g) {
        const t = role(g)[0];
        const cost = (DEFS[t] as UpgradeDef).cost;
        if (ctx.minerals - ctx.keep - BALANCE.ai.godLevelMargin >= cost.minerals && ctx.energy - reserve >= cost.energy) {
          ctx.out.push({ player: this.player, kind: 'ability', ids: [arte.id], name: t, x: g.x, y: g.y });
          ctx.minerals -= cost.minerals;
          ctx.energy -= cost.energy;
        }
      }
    }
  }

  /** Defend the base, otherwise send a new wave. */
  private muster(ctx: Turn): void {
    const { w, home, serfs, gods, army, buildings, supply, minute, mine } = ctx;
    // Defend the base, otherwise attack in waves; reinforcements wait at the rally point.
    // Dead or being recalled (Rappel): out of the wave.
    for (const id of this.wave) if (!w.entities.get(id) || w.entities.get(id)!.held) this.wave.delete(id);
    // Dieux: a troop a god out with the wave summoned at the front joins the wave (alone, it had no orders).
    for (const g of gods) {
      if (!this.wave.has(g.id) || dist(g.x, g.y, home.x, home.y) < 20 * FP) continue;
      // Fighting already or not (it is given an attack of its own at once); within the easy AI's cap.
      // Not one falling back (withdraw's move): taken in again, it turned round to the fight it fled.
      for (const u of army) if (!this.wave.has(u.id) && u.order?.kind !== 'move' && dist(u.x, u.y, g.x, g.y) < 6 * FP && (!this.easy || this.wave.size < LEVELS.easy.maxWave)) this.wave.add(u.id);
    }
    // First-rank gods sent with a last wave come home once income is back (they summon).
    const out1 = gods.filter((g) => this.wave.has(g.id) && !(g.def as UnitDef).requiresAny && !WAVE_GODS.includes(g.type));
    if (out1.length && !this.starved(buildings, ctx.p.minerals)) {
      const home1 = out1;
      for (const g of home1) this.wave.delete(g.id);
      if (home1.length) ctx.out.push({ player: this.player, kind: 'move', ids: home1.map((g) => g.id), x: ctx.rally.x, y: ctx.rally.y });
    }
    // Not the escorts of workers mining far from every base (escort calls them home when a raid outmatches the base).
    let atHome = army.filter((u) => !this.wave.has(u.id) && !this.guards.has(u.id) && !this.running(u));
    // Our base first; else a teammate's base under attack, which the army at home goes to help.
    const allied = [...w.entities.values()].filter((b) => b.def.kind === 'building' && b.owner !== this.player && b.owner >= 0 && !w.hostile(b.owner, this.player));
    // Dieux: their esprits at work count as the base too (raids killed them by waves, up to 33 in a game, while the
    // army stayed out: the fields lie beyond the reach watched around the buildings).
    const guarded = this.faction.gods ? [...buildings, ...serfs.filter((s) => s.order?.kind === 'gather')] : buildings.filter((b) => !this.outpost(b));
    const raid = this.threat(guarded) ?? (allied.length ? this.threat(allied) : undefined);
    // A raid of flyers none of the army can shoot holds no wave home (a flyer watching a Pod kept a full wave of
    // ground socles there).
    const threat = raid && raid.armed.length && raid.armed.every(flies) && !army.some((u) => w.fightsWith(u) && reaches(w.fightsWith(u)!, true)) ? undefined : raid;
    // A raid on the base just beaten off (the threat gone, soldiers left at home): the strategy's minute no longer holds
    // the next wave back (sends).
    if (this.homeThreat && !raid && atHome.length) this.repelled = w.tick;
    this.homeThreat = !!raid;
    this.raided = !!raid?.armed.length;
    // Not the escorts either: out at the far fields, they defend nothing at home (counted, the danger was missed).
    // Nor a scout alone (its strength 1 against a home left empty called the escorts back and raised the Mur d'énergie).
    this.danger = threat && threat.armed.length && army.filter((u) => !this.wave.has(u.id) && !this.guards.has(u.id)).reduce((s, u) => s + u.hp + u.shield, 0) < threat.strength ? threat : undefined;
    // The Z's Intelligence only: the Humains' Conseil has a Refuge too (the balancer, 2026-11-22), left to the player for now.
    // The Z Intelligence; the Humains' Conseil and Casernes with their Refuge (Adrien 20/12: the Caserne too).
    const zShelter = (b: Entity) => !!(b.def as BuildingDef).dropoff && !!(b.def as BuildingDef).bunker && (b.def as BuildingDef).faction === 'z';
    const shelters = buildings.filter((b) => b.buildLeft === 0 && (zShelter(b) || abilitiesOf(b.def as BuildingDef).includes('refuge')));
    // Workers in its reach still outside and not on their way in: the Refuge asked again only for them.
    const outside = (b: Entity) => serfs.some((d) => !d.inside && !(d.order?.kind === 'enter' && d.order.target === b.id) && dist(d.x, d.y, b.x, b.y) <= (ABILITIES.refuge.radius ?? 8) * FP + ((b.def as BuildingDef).size * FP) / 2 && w.boards(d, b));
    // The danger gone, the sheltered drones come out (back to work as idle workers).
    // A raid of flyers the army cannot shoot still sends the drones near it into shelter, if its arms hit the ground (a
    // Drake over the mineral line, the drones left outside).
    if (!threat) for (const b of shelters) {
      // Only from one within its reach of it (plus a few tiles) or of a drone the Refuge would take in: one hovering off
      // kept them in for good, and one over the mineral line was let be.
      const take = (ABILITIES.refuge.radius ?? 8) * FP;
      const exposed = serfs.filter((d) => dist(d.x, d.y, b.x, b.y) <= take);
      const hide = !!raid && !this.easy && raid.armed.some((e) => {
        const a = w.fightsWith(e);
        if (!a || !reaches(a, false)) return false;
        const r = (a.range + 1) * FP;
        return this.toEdge(e, b) <= r + 2 * FP || exposed.some((d) => dist(d.x, d.y, e.x, e.y) <= r);
      });
      if (hide) {
        if (outside(b)) ctx.out.push({ player: this.player, kind: 'ability', ids: [b.id], name: 'refuge' });
      }
      else if (mine.some((u) => u.inside === b.id)) ctx.out.push({ player: this.player, kind: 'unload', ids: [b.id] });
    }
    if (threat) {
      const near = (u: Entity) => dist(u.x, u.y, threat.x, threat.y) < 12 * FP;
      // Outnumbered at home: the wave comes back, unless it is already fighting next to the threat.
      const strength = (us: Entity[]) => us.reduce((s, u) => s + u.hp + u.shield, 0);
      // A minor raid (a scout, one or two cheap soldiers: MINOR_RAID in resources) recalls no wave: the soldiers of the wave
      // nearest it, as strong as it, come back alone (one scout called a full wave home from the enemy's gates).
      const value = threat.armed.reduce((s, e) => s + (e.def as UnitDef).cost.minerals + (e.def as UnitDef).cost.energy, 0);
      if (strength(atHome) < threat.strength && this.wave.size && value <= MINOR_RAID) {
        const retreat = this.doctrine === LEGACY ? DOCTRINE.retreat : this.doctrine.retreat;
        // An unarmed scout alone: nobody (the soldiers at home and the towers deal with it).
        const pool = !threat.armed.length ? [] : [...this.wave].map((id) => w.entities.get(id)!).filter((u) => army.includes(u) && w.fightsWith(u) && !(threat.armed.every(flies) && !reaches(w.fightsWith(u)!, true)));
        pool.sort((a, b) => dist(a.x, a.y, threat.x, threat.y) - dist(b.x, b.y, threat.x, threat.y) || a.id - b.id);
        // Weighed by hit points times damage against each other, as the workers' defence below.
        const power = (us: Entity[], them: Entity[]) => this.power(us.map((u) => [u.hp + u.shield, this.dpsVs(u, them)]));
        const theirs = power(threat.armed, pool);
        const sent = atHome.filter((u) => w.fightsWith(u));
        for (const u of pool) {
          // Strong enough in hit points too, or the defence below holds them back (weak, hold) with no order at all.
          if (power(sent, threat.armed) >= retreat * theirs && strength(sent) * retreat >= threat.strength) break;
          this.wave.delete(u.id);
          sent.push(u);
        }
        atHome = army.filter((u) => !this.wave.has(u.id) && !this.guards.has(u.id) && !this.running(u));
      } else if (strength(atHome) < threat.strength && this.wave.size) {
        const back: number[] = [];
        for (const id of this.wave) {
          const u = w.entities.get(id)!;
          if (near(u)) continue;
          this.wave.delete(id);
          // Each one called back is sent home: a god (not in the army) is given no order with it, nor a soldier when the
          // defence is too weak to send it at the raid (both went on alone to the enemy base; Codex review, point 2).
          // The defenders' orders below come after this one and replace it.
          back.push(id);
        }
        if (back.length) ctx.out.push({ player: this.player, kind: 'move', ids: back, x: ctx.rally.x, y: ctx.rally.y });
        atHome = army.filter((u) => !this.wave.has(u.id) && !this.guards.has(u.id) && !this.running(u));
      }
      // Every defender not already fighting near the threat goes there.
      // Only those whose weapon reaches it (Légionnaires sent under a Drake they could not hit), when the raid is all
      // flyers: one flyer leading a raid on foot kept the infantry home.
      const airRaid = threat.armed.length > 0 && threat.armed.every(flies);
      const ids = atHome
        .filter((u) => {
          // Not a scout, a transport nor an uprooted tree (an unarmed unit's reach, 06/12): a healer only goes along.
          if (!w.fightsWith(u) && !w.healRate(u)) return false;
          if (airRaid && !(w.fightsWith(u) && reaches(w.fightsWith(u)!, true))) return false;
          const o = u.order;
          // Nor a Réservoir whose Acide goes on by the raid: an order would end it, and it takes none of its own (Q156).
          if (!o && u.acid && near(u)) return false;
          if (!o || o.kind === 'move') return true;
          if (o.kind !== 'attack' && o.kind !== 'attackMove') return false;
          // Already heading there, or fighting there: leave it be (a new order would reset its fight).
          const target = w.entities.get(o.target);
          if (target) return !near(target);
          return o.kind === 'attackMove' && dist(o.x, o.y, threat.x, threat.y) > 12 * FP;
        })
        .map((u) => u.id);
      // Doctrine: too few and too weak against the raid, the defenders gather at the rally point (by the base's
      // defences) instead of running at it one by one as they come out.
      const weak = this.doctrine !== LEGACY && atHome.length < this.doctrine.regroup && strength(atHome) * this.doctrine.retreat < threat.strength;
      // Humans and Z: those coming from afar join a fight already lost (with them or not) only as a group: in the games
      // of 23/11, each soldier or socle out of production went alone to the fight at the base and died there (36 Humans,
      // 13 Z). The others wait at the rally point until they are enough (the Humans' Fortin and Tours stand there).
      // The Humans, who keep the AI as it was, take the doctrine's numbers for this alone.
      const grouped = !this.easy && (this.faction === FACTIONS.humains || this.faction === FACTIONS.z);
      const [regroup, retreat] = this.doctrine === LEGACY ? [DOCTRINE.regroup, DOCTRINE.retreat] : [this.doctrine.regroup, this.doctrine.retreat];
      const fighting = atHome.filter((u) => near(u));
      const coming = atHome.filter((u) => ids.includes(u.id) && !near(u));
      const hold = grouped && coming.length < regroup && (strength(fighting) + strength(coming)) * retreat < threat.strength;
      // Humans, badly outmatched away from the rally point: everyone falls back to it, behind the Fortin and the Tours.
      const fallBack = grouped && this.faction === FACTIONS.humains && strength(atHome) * 2 < threat.strength && dist(threat.x, threat.y, ctx.rally.x, ctx.rally.y) > 10 * FP;
      if (fallBack || hold) {
        const back = (fallBack ? atHome : coming).filter((u) => dist(u.x, u.y, ctx.rally.x, ctx.rally.y) > 4 * FP && !(u.order?.kind === 'move' && dist(u.order.x, u.order.y, ctx.rally.x, ctx.rally.y) < 2 * FP));
        if (back.length) ctx.out.push({ player: this.player, kind: 'move', ids: back.map((u) => u.id), x: ctx.rally.x, y: ctx.rally.y });
        const stay = fallBack ? [] : ids.filter((id) => !coming.some((u) => u.id === id));
        if (stay.length) ctx.out.push({ player: this.player, kind: 'attack', ids: stay, x: threat.x, y: threat.y });
      } else if (ids.length && !weak) ctx.out.push({ player: this.player, kind: 'attack', ids, x: threat.x, y: threat.y });
      // Doctrine: the gods at home fight a raid on the base too (left out of the army, Thor stood by while the first
      // wave killed the Nains one by one); not one badly hurt, nor one already fighting.
      if (this.doctrine.godsDefend) {
        const sel = gods.filter((g) => !this.wave.has(g.id) && g.hp * 2 > g.maxHp && dist(g.x, g.y, threat.x, threat.y) < 25 * FP && g.order?.kind !== 'attack' && g.order?.kind !== 'attackMove');
        // Only with the soldiers, or strong enough with those at home: a god sent alone at a raid the army left alone died
        // there (the analyser's « Dieu isolé et exposé », 5.6 times a game, most of them with no support at all).
        const godIds = ctx.out.some((c) => c.kind === 'attack' && c.x === threat.x && c.y === threat.y) || strength([...sel, ...atHome]) >= threat.strength ? sel.map((g) => g.id) : [];
        if (godIds.length) ctx.out.push({ player: this.player, kind: 'attack', ids: godIds, x: threat.x, y: threat.y });
      }
      // No soldiers to speak of against a small raid: the workers next to it fight.
      // Not against flyers their arms cannot reach (drones gathered under a Drake's blasts).
      // Only with workers and defenders together as strong as the raid: three drones sent at four heavy units died.
      let fought = false;
      if (threat.strength > 1 && strength(atHome) < threat.strength / 2 && threat.count <= 4 && !airRaid) {
        const pulled = serfs.filter((s) => near(s) && s.order?.kind !== 'build' && s.order?.kind !== 'construct' && s.order?.kind !== 'attack' && !ctx.out.some((c) => c.kind === 'build' && c.ids.includes(s.id)));
        // Weighed by hit points times damage per second against the other side's classes, not hit points alone (four
        // drones sent at a lone Phalangiste, 30 to machines from 6 tiles, against their 3 to it at contact).
        const power = (us: Entity[], them: Entity[]) => this.power(us.map((u) => [u.hp + u.shield, this.dpsVs(u, them)]));
        const ours = [...pulled, ...atHome];
        // Workers strike the raiders on foot only, and at one of them (sent at a Plésiosaure, they gathered under it).
        const onFoot = threat.armed.filter((e) => !flies(e));
        const workerPower = this.power(pulled.map((u) => [u.hp + u.shield, this.dpsVs(u, onFoot)])) + power(atHome, threat.armed);
        fought = pulled.length > 0 && onFoot.length > 0 && workerPower >= power(threat.armed, ours);
        if (fought) ctx.out.push({ player: this.player, kind: 'smart', ids: pulled.map((s) => s.id), x: onFoot[0].x, y: onFoot[0].y, target: onFoot[0].id });
      }
      // Z Refuge: against more than the drones could hold off, they shelter in the Intelligence near the threat (a
      // small raid they are too weak to fight too). Otherwise (one elsewhere) they come out and go back to work.
      // Never against raiders that cannot hit the ground: shelter helps nothing there (a Pégase in the air kept the
      // drones inside).
      const danger = !this.easy && strength(atHome) < threat.strength / 2 && (threat.count > 4 || (!fought && threat.strength > 1)) && threat.armed.some((e) => !!w.fightsWith(e) && reaches(w.fightsWith(e)!, false));
      for (const b of shelters) {
        // The Humains' serfs fight a raid on the ground (their Refuge is for the flyers they cannot hit, above).
        if (danger && near(b) && zShelter(b)) {
          if (outside(b)) ctx.out.push({ player: this.player, kind: 'ability', ids: [b.id], name: 'refuge' });
        }
        else if (mine.some((u) => u.inside === b.id)) ctx.out.push({ player: this.player, kind: 'unload', ids: [b.id] });
      }
    } else if (((!this.easy || minute >= LEVELS.easy.attackMinute) && (atHome.length >= Math.ceil(Math.min(this.easy ? LEVELS.easy.maxWave : MAX_WAVE, this.plan.wave + this.waves * this.plan.waveGrowth) / (this.lastResult >= 1.3 && !this.easy ? 2 : 1)) || (atHome.length >= 6 && supply.used >= 190) || ((atHome.length > 0 || gods.length > 0) && this.starved(buildings, ctx.p.minerals) && (gods.length > 0 || atHome.length * 2 >= this.plan.wave || !this.affordable(ctx))) || (minute >= 10 && (atHome.length >= this.plan.wave || this.waves > 0) && this.dominates(atHome)))) && this.sends(atHome, ctx)) {
      // No income left: half a wave at least goes, or the last units it can pay for (one at a time, each new Créature
      // joined a wave of three dying under a manned Fortin, for twenty minutes, to a draw).
      // Reinforcements for a wave already out join it: the shared road's middle is for a new wave only (set again for
      // one soldier joining, it turned the front back to it).
      const fresh = this.wave.size === 0;
      const before = this.wave.size;
      const escort = [...this.wave].filter((id) => !!w.entities.get(id) && !!w.fightsWith(w.entities.get(id)!)).length;
      // Easy: never more than its wave cap out at once, gods included, those already out counted, the rest stays home.
      const cap = this.easy ? LEVELS.easy.maxWave : Infinity;
      // Not the Barge, which ferries the waves on its own (barge).
      for (const u of atHome) {
        // The Observateur holding the Porte temporelle at home (gates) stays there.
        if (u.id === this.gateKeeper) continue;
        // A Baliste plasma with a big enough wave only (équilibreur 05/12), else at home, a defence.
        // An Accumulateur sent home (advance) joins only once back at the rally point.
        if ((u.kit === 'accumulateur' || u.kits.includes('accumulateur')) && dist(u.x, u.y, ctx.rally.x, ctx.rally.y) > 8 * FP) continue;
        // The wave out is its escort too: late, reinforcements leave a few at a time and the Balistes never went (Adrien
        // 21/12, backlog 442: five Balistes plasma at home the whole game, not one shot).
        if (u.type === 'baliste' && atHome.filter((o) => !!w.fightsWith(o)).length + escort < BALISTE_ESCORT && !this.starved(buildings, ctx.p.minerals)) continue;
        if (this.wave.size < cap && u.type !== 'barge') this.wave.add(u.id);
      }
      // Dieux: the gods of the second and third ranks go with it (their auras, heals and spells are for the front);
      // the first rank stays home and summons.
      // Once no income is left, every god goes: nothing is left to summon with, and gods alone never made a wave.
      const dry = this.starved(buildings, ctx.p.minerals);
      // Seth and Apollon too, fragile as they are (équilibreur 05/12); Thor stays home and summons.
      for (const g of gods) if ((dry || (this.doctrine.godsWave && ((g.def as UnitDef).requiresAny || WAVE_GODS.includes(g.type)) && g.hp * 2 > g.maxHp)) && (this.wave.has(g.id) || this.wave.size < cap)) this.wave.add(g.id);
      // Nobody left (the easy cap full): no wave.
      if (this.wave.size > before) {
        // A wave, not a reinforcement: the next wave's size grows with each wave sent (a soldier joining the one out, as
        // after f8c4786, took the next threshold from 12 to 18).
        if (fresh || atHome.length >= this.plan.wave) this.waves++;
        if (fresh) this.via = this.sharedRoad(home);
      }
    }
  }

  /**
   * Workers mining far from every base (their bases mined out, backlog 136) get a few soldiers from home to guard their
   * fields: alone on the road, raids killed them. Called home when a raid outmatches the base or the miners are back.
   */
  private escort(ctx: Turn): void {
    const { w, serfs, buildings, army } = ctx;
    for (const id of this.guards) if (!w.entities.get(id) || this.wave.has(id)) this.guards.delete(id);
    const bases = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
    // Not while armed foes raid the base either (not only danger): back home, the escorts made the danger fall, and
    // were sent out again under the same raid (review of 0.9.205).
    const fields = this.easy || this.danger || this.raided || !bases.length ? [] : serfs.flatMap((s) => {
      const f = s.order?.kind === 'gather' ? w.entities.get(s.order.target) : undefined;
      return f && !this.byBase(f, bases) ? [f] : [];
    });
    if (fields.length < REMOTE_MINERS) {
      const home = [...this.guards].map((id) => w.entities.get(id)!).filter((u) => dist(u.x, u.y, ctx.rally.x, ctx.rally.y) > 6 * FP);
      if (home.length) ctx.out.push({ player: this.player, kind: 'move', ids: home.map((u) => u.id), x: ctx.rally.x, y: ctx.rally.y });
      this.guards.clear();
      return;
    }
    // The field with the most others mined round it: the guard's post.
    let post = fields[0];
    let most = 0;
    for (const f of fields) {
      const n = fields.filter((o) => dist(o.x, o.y, f.x, f.y) <= 8 * FP).length;
      if (n > most) [post, most] = [f, n];
    }
    const need = Math.min(ESCORTS, Math.ceil(fields.length / 4));
    const free = army.filter((u) => !!w.fightsWith(u) && !this.wave.has(u.id) && !this.guards.has(u.id) && !u.acid && u.order?.kind !== 'attack').sort((a, b) => dist(a.x, a.y, post.x, post.y) - dist(b.x, b.y, post.x, post.y) || a.id - b.id);
    for (const u of free.slice(0, Math.max(0, need - this.guards.size))) this.guards.add(u.id);
    const go = [...this.guards].map((id) => w.entities.get(id)!).filter((u) => dist(u.x, u.y, post.x, post.y) > 4 * FP && !u.acid && u.order?.kind !== 'attack' && !(u.order?.kind === 'attackMove' && (!!u.order.target || dist(u.order.x, u.order.y, post.x, post.y) < 3 * FP)));
    if (go.length) ctx.out.push({ player: this.player, kind: 'attack', ids: go.map((u) => u.id), x: post.x, y: post.y });
  }

  /**
   * Doctrine, for the soldiers at home ready to go: no wave before the strategy's minute, a new wave only when its
   * power is `engage` times the enemy army known, reinforcements for a wave out only `regroup` at a time. Not when
   * nothing more will come (no income, nothing to pay, supply full): then whatever is left goes.
   */
  private sends(atHome: Entity[], ctx: Turn): boolean {
    const d = this.doctrine;
    // The Humans, who keep the AI as it was, compare a new wave with what they know too (in the games of 23/11 they
    // went at 15 against 42, and at the Z's base four times at a quarter to half its strength).
    const humans = d === LEGACY && this.faction === FACTIONS.humains;
    if (this.easy) return true;
    // No wave nor reinforcement to a spot one was just held off from (withdraw, backlog 441) while it is shunned: into
    // the same fire.
    if (this.heldOff.length && ctx.supply.used < 190) {
      const t = this.enemyTarget(ctx.home);
      if (t && this.shunned(t)) return false;
    }
    if (d === LEGACY && !humans) return true;
    if (humans) this.knowFoes();
    const last = ctx.supply.used >= 190 || (this.starved(ctx.buildings, ctx.p.minerals) && !this.affordable(ctx));
    if (last) return true;
    // Reinforcements for a wave out go REJOIN at a time, at any minute (backlog 136: late in the game, from minute 25,
    // each soldier out of production went alone and died one by one under the enemy's Orbes plasma).
    if (this.wave.size > 0) return atHome.length >= Math.max(this.k.rejoin, d.regroup);
    if (ctx.minute >= 25) return true;
    // Beaten (watch): 1.33 times its power, for twice the rest (then whatever the army is: it may never get there).
    const ready = atHome.filter((u) => !!this.world.fightsWith(u));
    if (this.lastResult < 0.8 && this.lastPower > 0 && this.world.tick - this.waveOver < ticks(2 * this.k.waveRest) && this.power(ready.map((u) => [u.hp + u.shield, this.dps(u)])) < 1.33 * this.lastPower) return false;
    // Before the strategy's minute, only to strike back at a raid just beaten off (« Siège » waited for minute 11 while
    // the Humans' raids wore its army down one socle at a time, and the wave never left).
    if (ctx.minute < (this.strategy.attackMinute ?? 0) && this.world.tick - this.repelled >= ticks(60)) return false;
    const known = this.knownPower();
    const armed = atHome.filter((u) => !!this.world.fightsWith(u));
    // Ours by the damage each does to the classes of the enemies known (a Créature does 6 to a Z socle, not 18): the
    // Isdaris Créatures went at the Z's drones and Tourelle at half their strength.
    const them = this.classed() ? this.foeKinds() : [];
    return known === 0 || this.power(armed.map((u) => [u.hp + u.shield, them.length ? this.dpsVs(u, them) : this.dps(u)])) >= (humans ? 1 : d.engage) * known;
  }

  /** The enemy fighters and armed buildings known, as last seen (scout and dominates keep the same memory). */
  private knowFoes(): void {
    const seen = this.visibleFoes();
    for (const e of seen) {
      this.foes.set(e.id, [e.hp + e.shield, this.dps(e)]);
      this.foeTypes.set(e.id, e.type);
    }
    for (const id of this.foes.keys()) {
      const e = this.world.entities.get(id);
      if (!e || (this.world.sees(this.player, e) && !seen.includes(e))) this.foes.delete(id);
    }
  }

  /** Humans and Isdaris: their strength weighed by the damage done to each class (the others' tuned without it). */
  private classed(): boolean {
    return this.faction === FACTIONS.humains || this.faction === FACTIONS.isdaris;
  }

  /** The kinds of the enemies known, as stand-ins for dpsVs (only their definitions are read). */
  private foeKinds(): Entity[] {
    return [...this.foes.keys()].flatMap((id) => {
      const t = this.foeTypes.get(id) ?? this.world.entities.get(id)?.type;
      return t ? [{ def: DEFS[t] } as Entity] : [];
    });
  }

  /**
   * Doctrine: a god near armed enemies with too little of our army round it (`escort` of their power) gets the
   * soldiers at home not far off sent to it; badly hurt, it falls back to the rally point, out of the wave. Pulling
   * every god back cost the Dieux their best fighters (tournament of 23/11: 5 wins in 24 against 12 without).
   */
  private guard(ctx: Turn): void {
    const d = this.doctrine;
    if (d === LEGACY || this.easy || !d.escort) return;
    const { w, gods, army, rally } = ctx;
    const foes = this.visibleFoes();
    const back: number[] = [];
    // Units already ordered this turn (a group withdraw() sends back) keep that order: the last command would win.
    const sent = new Set<number>(ctx.out.flatMap((c) => ('ids' in c ? c.ids : [])));
    for (const g of gods) {
      if (dist(g.x, g.y, rally.x, rally.y) < 10 * FP) continue;
      const near = foes.filter((e) => dist(e.x, e.y, g.x, g.y) < 10 * FP);
      if (!near.length) continue;
      const escort = army.filter((u) => !!w.fightsWith(u) && dist(u.x, u.y, g.x, g.y) < 8 * FP);
      const ours = this.power(escort.map((u) => [u.hp + u.shield, this.dps(u)]));
      const theirs = this.power(near.map((e) => [e.hp + e.shield, this.dps(e)]));
      if (ours >= d.escort * theirs) continue;
      // Nearly dead with no escort, far from home: Retour à Asgaard, by the Porte in 2 s, its energy spent (Adrien 21/12,
      // backlog 439: the AI never cast it, its gods died walking back).
      const porte = w.porte(this.player);
      if (g.hp * 4 < g.maxHp && !escort.length && porte && dist(g.x, g.y, porte.x, porte.y) > 20 * FP && abilitiesOf(g.def as UnitDef).includes('retourasgaard') && w.ready(g, 'retourasgaard') && !w.busy(g) && !w.homings.some((h) => h.id === g.id && h.at >= w.tick)) {
        this.wave.delete(g.id);
        ctx.out.push({ player: this.player, kind: 'ability', ids: [g.id], name: 'retourasgaard' });
        sent.add(g.id);
        continue;
      }
      if (g.hp * 2 < g.maxHp) {
        if (g.order?.kind === 'move' && dist(g.order.x, g.order.y, rally.x, rally.y) < 2 * FP) continue;
        this.wave.delete(g.id);
        back.push(g.id);
        continue;
      }
      const help = army.filter((u) => !sent.has(u.id) && !this.wave.has(u.id) && !!w.fightsWith(u) && dist(u.x, u.y, g.x, g.y) < 25 * FP && dist(u.x, u.y, g.x, g.y) >= 8 * FP && u.order?.kind !== 'attack');
      for (const u of help) sent.add(u.id);
      if (help.length) ctx.out.push({ player: this.player, kind: 'attack', ids: help.map((u) => u.id), x: g.x, y: g.y });
    }
    if (back.length) ctx.out.push({ player: this.player, kind: 'move', ids: back, x: rally.x, y: rally.y });
    // A god out of the wave left idle far from everyone (sent at a fight by godsJoin or at a raid by godsDefend, the
    // fight over) joins the nearest of our soldiers, else the rally point: one in 6 god deaths came that way (backlog
    // 178). Never one fighting or summoning: calling every god back lost the Dieux their best fighters (above).
    const builds = ctx.buildings;
    const armed = army.filter((u) => !!w.fightsWith(u));
    for (const g of gods) {
      const o = g.order;
      if (sent.has(g.id) || back.includes(g.id) || this.wave.has(g.id) || g.queue.length) continue;
      if (o && !(o.kind === 'attackMove' && dist(o.x, o.y, g.x, g.y) < 2 * FP)) continue;
      if (foes.some((e) => dist(e.x, e.y, g.x, g.y) < 10 * FP)) continue;
      if ([...armed, ...gods].some((u) => u !== g && dist(u.x, u.y, g.x, g.y) <= 10 * FP) || builds.some((b) => dist(b.x, b.y, g.x, g.y) <= 15 * FP)) continue;
      const to = armed.reduce<Entity | undefined>((a, u) => (!a || dist(u.x, u.y, g.x, g.y) < dist(a.x, a.y, g.x, g.y) ? u : a), undefined) ?? rally;
      ctx.out.push({ player: this.player, kind: 'move', ids: [g.id], x: to.x, y: to.y });
    }
  }

  /** Abilities: the simple ones, tactics, Observation céleste, Rappel. */
  private cast(ctx: Turn): void {
    const { w, p, mine, home, gods, army, buildings } = ctx;
    // Abilities: stimulant and charge when engaging, Peau de roc while healing in a fight.
    const casters = army.filter((u) => {
      const ab = (u.def as UnitDef).ability;
      // Not a decoy nor a god levelling up or summoning: the simulation refuses them (Athéna's Cri de guerre, QA 0.9.196).
      if (!ab || !w.ready(u, ab) || !SIMPLE.includes(ab) || u.illusion || w.busy(u)) return false;
      const d = this.engaged(u);
      return d !== undefined && (ab === 'stimulant' ? u.hp > 50 : d > 2 * FP);
    });
    if (casters.length && !this.easy) ctx.out.push({ player: this.player, kind: 'ability', ids: casters.map((u) => u.id) });
    // Soigneurs (équilibreur 05/12): three in four on their Soin automatique, one in four on its Peau de roc
    // automatique (the simulation never lets both go on their own); each switch sent only when it is not so yet.
    if (!this.easy) {
      const healers = mine.filter((u) => abilitiesOf(u.def as UnitDef).includes('peauderoc') && abilitiesOf(u.def as UnitDef).includes('autosoin')).sort((a, b) => a.id - b.id);
      const skins = healers.filter((_, i) => i % 4 === 3);
      const skinOn = skins.filter((u) => !u.autoSkin);
      const soinOn = healers.filter((u, i) => i % 4 !== 3 && u.autoOff);
      if (skinOn.length) ctx.out.push({ player: this.player, kind: 'ability', ids: skinOn.map((u) => u.id), name: 'autopeauderoc' });
      if (soinOn.length) ctx.out.push({ player: this.player, kind: 'ability', ids: soinOn.map((u) => u.id), name: 'autosoin' });
      // The Belluaire's Attraper une proie on its own (équilibreur 05/12: automatisable).
      const nets = mine.filter((u) => abilitiesOf(u.def as UnitDef).includes('filet') && !u.autoNet);
      if (nets.length) ctx.out.push({ player: this.player, kind: 'ability', ids: nets.map((u) => u.id), name: 'autofilet' });
    }
    // Dieux: an Élémentaire comes « faible et chétive » (notice): it takes a form at once, the one the army lacks most
    // (ELEMENTS, équilibreur 05/12: each specialised; once changed it never turns back, nor does the AI change it).
    const forms = new Map(ELEMENTS.map(([, t]) => [t, mine.filter((u) => u.type === t).length]));
    for (const u of army.filter((u) => u.type === 'elembase' && w.ready(u, 'formefeu'))) {
      const want = (t: string, n: number) => (t === 'elemair' ? (this.enemyAir ? n : 0) : t === 'elementaire' && this.mechanicalShare() >= 0.5 ? 2 * n : n);
      const [form, into] = ELEMENTS.filter(([, t, n]) => want(t, n) > 0).sort((a, b) => forms.get(a[1])! / want(a[1], a[2]) - forms.get(b[1])! / want(b[1], b[2]))[0];
      forms.set(into, forms.get(into)! + 1);
      ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: form });
    }
    // Jeunes Drakes at home turn into Drakes géants from minute 12, two at most, with resources to spare.
    const giants = mine.filter((u) => u.type === 'drakegeant' || (u.type === 'drake' && w.busy(u))).length;
    const young = army.find((u) => u.type === 'drake' && !this.wave.has(u.id) && !w.busy(u) && w.ready(u, 'mutationdrake') && dist(u.x, u.y, ctx.rally.x, ctx.rally.y) < 12 * FP);
    const M = ABILITIES.mutationdrake;
    if (!this.easy && young && ctx.minute >= 12 && giants < GIANTS && ctx.minerals - ctx.keep >= (M.minerals ?? 0) + 200 && ctx.energy - ctx.unitReserve >= (M.energy ?? 0)) {
      ctx.out.push({ player: this.player, kind: 'ability', ids: [young.id], name: 'mutationdrake' });
      ctx.minerals -= M.minerals ?? 0;
      ctx.energy -= M.energy ?? 0;
    }
    // Gaïa's Téléportation (équilibreur 05/12): home when hit far from it with no soldier of ours by her; else, workers
    // wanted, to the base with the fewest gatherers for its fields (her esprits come out where she is).
    const gaiaU = mine.find((u) => u.type === this.faction.builder && abilitiesOf(u.def as UnitDef).includes('teleportgaia'));
    const tp = gaiaU && spell('teleportgaia', gaiaU.lvl);
    if (!this.easy && gaiaU && tp && w.ready(gaiaU, 'teleportgaia') && gaiaU.mana >= toFp(tp.mana ?? 0) && gaiaU.order?.kind !== 'build' && gaiaU.order?.kind !== 'construct') {
      const escorted = army.some((u) => !!w.fightsWith(u) && dist(u.x, u.y, gaiaU.x, gaiaU.y) < 8 * FP);
      const bases = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
      const by = (b: Entity) => ctx.serfs.filter((s) => s.order?.kind === 'gather' && dist(w.entities.get(s.order.target)?.x ?? s.x, w.entities.get(s.order.target)?.y ?? s.y, b.x, b.y) < 12 * FP).length;
      const nearest = bases.slice().sort((a, b) => dist(a.x, a.y, gaiaU.x, gaiaU.y) - dist(b.x, b.y, gaiaU.x, gaiaU.y) || a.id - b.id)[0];
      if (w.tick - gaiaU.lastHit < ticks(2) && !escorted && dist(gaiaU.x, gaiaU.y, home.x, home.y) > 15 * FP) ctx.out.push({ player: this.player, kind: 'ability', ids: [gaiaU.id], name: 'teleportgaia', x: home.x, y: home.y });
      else if (nearest && ctx.serfs.length + ctx.queued < this.serfTarget(ctx) && by(nearest) >= this.fieldsLeft(nearest)) {
        const to = bases.filter((b) => b !== nearest && dist(b.x, b.y, gaiaU.x, gaiaU.y) > 15 * FP && this.fieldsLeft(b) >= 4 && by(b) * 2 < this.fieldsLeft(b)).sort((a, b) => by(a) / this.fieldsLeft(a) - by(b) / this.fieldsLeft(b) || a.id - b.id)[0];
        if (to) ctx.out.push({ player: this.player, kind: 'ability', ids: [gaiaU.id], name: 'teleportgaia', x: to.x, y: to.y });
      }
    }
    // Gaïa too, when she is not building: her arrow.
    const gaia = this.faction.builder ? ctx.builders.filter((b) => b.type === this.faction.builder && b.order?.kind !== 'build' && b.order?.kind !== 'construct') : [];
    // Passengers of a Fortin or a Scarabée use their powers from inside too (notice).
    const aboard = mine.filter((e) => e.inside && e.def.kind === 'unit' && w.abilitiesFor(e).length && (w.entities.get(e.inside)?.def.kind === 'building' || w.entities.get(e.inside)?.type === 'scarabee'));
    // The invisible raiders too (an Assassin's Choc mental was never cast).
    if (!this.easy) ctx.out.push(...this.tactics([...army, ...gods, ...gaia, ...aboard, ...ctx.raiders, ...ctx.hunters, ...ctx.strikers]));
    // Dieux: two Élémentaires waiting at home fuse into a Golem, late on; apart, one walks to the other.
    const elems = army.filter((u) => abilitiesOf(u.def as UnitDef).includes('fusion') && !this.wave.has(u.id) && !u.order && u.abilityCd === 0);
    if (ctx.minute >= 15 && elems.length >= 2 && !this.easy) {
      // One in the air over a chasm or a building is no place to merge: it goes to the other (Adrien 22/12, backlog 503).
      const b = elems.slice(1).find((u) => !w.caught(u)) ?? elems[0];
      const a = elems.find((u) => u !== b)!;
      if (dist(a.x, a.y, b.x, b.y) <= (ABILITIES.fusion.radius! + 1) * FP && !w.groundless(a, 'fusion')) ctx.out.push({ player: this.player, kind: 'ability', ids: [a.id], name: 'fusion' });
      // Both over it: to the rally point first.
      else ctx.out.push({ player: this.player, kind: 'move', ids: [a.id], ...(w.caught(b) ? { x: ctx.rally.x, y: ctx.rally.y } : { x: b.x, y: b.y }) });
    }
    // Each power's own building (the first one with any power was an Orbe plasma once the Obélisque was rebuilt: no
    // Rappel again).
    // The Observatoire is each Tour's own (Adrien's mail of 29/12): a Tour that has it, not the first Tour.
    const holder = (name: string) => buildings.find((b) => (b.def as BuildingDef).ability === name && b.buildLeft === 0 && b.abilityCd === 0 && (name !== 'observation' || w.hasExt(this.player, name, b)));
    let caster = holder('observation');
    if (caster && w.hasExt(this.player, 'observation', caster) && p.energy >= ABILITIES.observation.energy!) {
      // Observation céleste only where an undetected invisible unit just hit us from close by, not on far shooters.
      const ambushed = mine.find((u) => {
        const a = w.entities.get(u.lastAttacker);
        return (
          w.tick - u.lastHit < ticks(1) &&
          !!a &&
          (a.def as UnitDef).cloaked &&
          !w.sees(this.player, a) &&
          dist(a.x, a.y, u.x, u.y) < 3 * FP &&
          !w.scans.some((s) => s.owner === this.player && dist(s.x, s.y, u.x, u.y) < 5 * FP)
        );
      });
      if (ambushed) ctx.out.push({ player: this.player, kind: 'ability', ids: [caster.id], x: ambushed.x, y: ambushed.y });
    }
    caster = holder('rappel');
    if (caster && p.energy >= ABILITIES.rappel.energy! && !w.needs(this.player, ABILITIES.rappel.research)) {
      // Rappel a wave that is losing its fight far from home.
      const losing = this.losing([...this.wave].map((id) => w.entities.get(id)!), home);
      if (losing) {
        ctx.out.push({ player: this.player, kind: 'ability', ids: [caster.id], x: losing.x, y: losing.y });
        for (const id of this.wave) if (dist(w.entities.get(id)!.x, w.entities.get(id)!.y, losing.x, losing.y) <= RAPPEL.radius * FP) this.wave.delete(id);
      }
    }
    ctx.out.push(...this.altar(ctx));
    // Scouts light up the wave's target: the Z Espion's Balise once close to it, Athéna's Chouette from afar.
    const goal = this.wave.size ? this.enemyTarget(home) : undefined;
    for (const [type, name] of [['zespion', 'balisez'], ['athena', 'chouette']]) {
      const u = goal && [...army, ...gods].find((e) => e.type === type && w.ready(e, name) && !w.busy(e) && dist(e.x, e.y, goal.x, goal.y) <= ((ABILITIES[name].range ?? 0) + 4) * FP);
      if (u && goal) ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name, x: goal.x, y: goal.y });
    }
  }

  /**
   * Isdaris: the Orbe de commandement's Observatoire over the wave's target; the Trône's canon orbital on an enemy
   * crowd an Espion of ours watches, its Porte de déphasage on a group losing far from home (then the group home), its
   * Mur d'énergie across a raid our army at home cannot hold.
   */
  private altar(ctx: Turn): Command[] {
    const { w, p, home, buildings, army } = ctx;
    const out: Command[] = [];
    const ready = (b: Entity | undefined, name: string) => !!b && b.buildLeft === 0 && cdOf(b, name, w.tick) === 0 && !w.needs(this.player, ABILITIES[name].research, b) && p.energy >= (ABILITIES[name].energy ?? 0);
    const use = (b: Entity, name: string, at: { x: number; y: number }) => out.push({ player: this.player, kind: 'ability', ids: [b.id], name, x: at.x, y: at.y });
    const orbe = buildings.find((b) => b.type === 'orbecommandement' && b.exts.includes('observatoire')) ?? buildings.find((b) => b.type === 'orbecommandement');
    const target = this.wave.size ? this.enemyTarget(home) : undefined;
    if (orbe && target && ready(orbe, 'observatoire')) use(orbe, 'observatoire', target);
    const trone = buildings.find((b) => b.type === 'trone');
    if (!trone) return out;
    // The second step of the Porte: the group still phased goes home.
    if (w.phaseGroups.some((g) => g.owner === this.player) && w.hasExt(this.player, 'porte', trone)) use(trone, 'transfertgroupe', home);
    const spies = army.filter((u) => u.type === 'espion');
    if (spies.length && ready(trone, 'canonorbital')) {
      const foes = [...w.entities.values()].filter((e) => e.def.kind === 'unit' && e.hp > 0 && w.hostile(e.owner, this.player) && w.sees(this.player, e));
      const r = (ABILITIES.canonorbital.radius ?? 2) * FP;
      const best = foes
        .filter((e) => spies.some((s) => dist(s.x, s.y, e.x, e.y) <= (s.def as UnitDef).sight * FP))
        .map((e) => [e, foes.filter((o) => dist(o.x, o.y, e.x, e.y) <= r).length] as const)
        .sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)[0];
      if (best && best[1] >= 4) return use(trone, 'canonorbital', best[0]), out;
    }
    const losing = ready(trone, 'portedephasage') ? this.losing([...this.wave].map((id) => w.entities.get(id)!), home) : undefined;
    if (losing) return use(trone, 'portedephasage', losing), out;
    if (this.danger && ready(trone, 'murenergie')) use(trone, 'murenergie', this.danger);
    return out;
  }

  /** Hurt gods and outmatched groups fall back; raids and focus fire. */
  private withdraw(ctx: Turn): void {
    const { w, gods, raiders, buildings, rally } = ctx;
    // A god badly hurt leaves the wave for home: losing it costs its levels and its troops.
    const hurtGods = gods.filter((g) => this.wave.has(g.id) && g.hp * 10 < g.maxHp * 4);
    if (hurtGods.length) {
      hurtGods.forEach((g) => this.wave.delete(g.id));
      // Hadès goes home under ground.
      const deep = hurtGods.filter((g) => abilitiesOf(g.def as UnitDef).includes('voyage') && this.world.ready(g, 'voyage'));
      for (const g of deep) ctx.out.push({ player: this.player, kind: 'ability', ids: [g.id], name: 'voyage', x: rally.x, y: rally.y });
      const walk = hurtGods.filter((g) => !deep.includes(g));
      if (walk.length) ctx.out.push({ player: this.player, kind: 'move', ids: walk.map((g) => g.id), x: rally.x, y: rally.y });
    }
    for (const id of this.fled.keys()) if (!w.entities.get(id)) this.fled.delete(id);
    // A wave group that would be massacred falls back to the rally point, to join the next, bigger wave.
    const fleeing = this.easy ? [] : this.outmatched([...this.wave].map((id) => w.entities.get(id)!));
    if (fleeing.length) {
      fleeing.forEach((u) => this.wave.delete(u.id));
      const refuge = this.haven(buildings, rally) ?? rally;
      for (const u of fleeing) this.fled.set(u.id, { x: refuge.x, y: refuge.y });
      ctx.out.push({ player: this.player, kind: 'smart', ids: fleeing.map((u) => u.id), x: refuge.x, y: refuge.y });
      // Thrown back from the same target FLIGHTS times in FLIGHTS_IN seconds: the waves aim at another base a while, or
      // mass for it (Adrien 21/12, backlog 442: to and fro at a base dug in, two hundred supply against three).
      const target = this.enemyTarget(ctx.home);
      this.flights = this.flights.filter((f) => w.tick - f.at < ticks(FLIGHTS_IN));
      if (target && !this.flights.some((f) => w.tick - f.at < ticks(FLIGHT_GAP) && dist(f.x, f.y, target.x, target.y) < REPELLED_RADIUS * FP)) {
        this.flights.push({ at: w.tick, x: target.x, y: target.y });
        if (this.flights.filter((f) => dist(f.x, f.y, target.x, target.y) < REPELLED_RADIUS * FP).length >= FLIGHTS) {
          this.heldOff.push({ x: target.x, y: target.y, until: w.tick + ticks(REPELLED_FOR) });
          this.flights = [];
        }
      }
    }
    // Held below a cliff and shot from its top by what it cannot see or reach (a ramp walled off): the ground units there
    // fall back home, and the next waves aim at buildings away from that spot a while (Adrien 21/12, backlog 441: the
    // army massed at the foot, under fire, and died there without stepping back).
    if (!this.easy) {
      const level = (e: Entity) => w.grid.level(Math.floor(e.x / FP), Math.floor(e.y / FP));
      const struck = (u: Entity) => {
        const a = w.entities.get(u.lastAttacker);
        return !a || a.hp <= 0 || flies(u) || flies(a) || w.tick - u.lastHit >= ticks(2) || level(a) <= level(u) ? undefined : a;
      };
      const above = (u: Entity) => {
        const a = struck(u);
        if (!a) return undefined;
        const reach = w.fightsWith(u)?.range;
        return !w.sees(this.player, a) || reach === undefined || dist(a.x, a.y, u.x, u.y) > toFp(reach + 1) + a.radius + u.radius ? a : undefined;
      };
      const wave = [...this.wave].map((id) => w.entities.get(id)).filter((u): u is Entity => !!u && !u.inside);
      // Held: not a tile and a half away from where it stood PINNED_FOR seconds ago (one climbing an open ramp under the
      // same fire goes on).
      for (const id of this.still.keys()) if (!this.wave.has(id)) this.still.delete(id);
      for (const u of wave) {
        const s = this.still.get(u.id);
        if (!s || dist(s.x, s.y, u.x, u.y) > (3 * FP) / 2) this.still.set(u.id, { x: u.x, y: u.y, at: w.tick });
      }
      // One striking a wall at the foot is held as well (backlog 487).
      const held = (u: Entity) => w.tick - this.still.get(u.id)!.at >= ticks(PINNED_FOR);
      const shot = wave.filter(held).map((u) => [u, above(u)] as const).filter((p): p is readonly [Entity, Entity] => !!p[1]);
      // Not the whole wave for a lone gun up there, nor while more of it fight than are held (review 0.9.292: a Baliste on
      // a plateau sent home a wave winning below). One shot from up there does not count as fighting, whatever it strikes:
      // half a wave trading shots with the top, or all of it at a wall, kept the rest under fire (backlog 487).
      const guns = new Set(shot.map(([, a]) => a.id)).size;
      const striking = wave.filter((u) => u.cooldown > 0);
      const fighting = striking.filter((u) => !struck(u)).length;
      // But up an open ramp it does: those behind wait their turn there (review 0.9.294: an assault being won went home).
      const queued = () => shot.length <= striking.length && shot.some(([u, a]) => this.wayUp(u, a));
      if (shot.length && shot.length >= Math.min(PINNED, wave.length) && shot.length > fighting && (guns > 1 || wave.length < PINNED) && !queued()) {
        const back = wave.filter((u) => !flies(u));
        back.forEach((u) => this.wave.delete(u.id));
        // The cliff top, and the target the way to which it holds.
        const target = this.enemyTarget(ctx.home);
        for (const p of [shot[0][1], ...(target ? [target] : [])]) this.heldOff.push({ x: p.x, y: p.y, until: w.tick + ticks(REPELLED_FOR) });
        const refuge = this.haven(buildings, rally) ?? rally;
        for (const u of back) this.fled.set(u.id, { x: refuge.x, y: refuge.y });
        ctx.out.push({ player: this.player, kind: 'smart', ids: back.map((u) => u.id), x: refuge.x, y: refuge.y });
      }
    }

    if (!this.easy) ctx.out.push(...this.raid(raiders));
    if (this.hard) ctx.out.push(...this.focus([...this.wave].map((id) => w.entities.get(id)!)));
  }

  /** Does a road of WAY_UP tiles at most lead from this ground unit to that one, no building across it? */
  private wayUp(u: Entity, a: Entity): boolean {
    const g = this.world.grid;
    const [sx, sy, tx, ty] = [u.x, u.y, a.x, a.y].map((v) => Math.floor(v / FP));
    g.findPathFrom([sy * g.width + sx], [ty * g.width + tx], 2 * sx + 1, 2 * sy + 1, 2 * tx + 1, 2 * ty + 1, false, undefined, undefined, 10 * WAY_UP);
    return g.pathReached && !g.pathCut;
  }

  /**
   * The wave as a whole (SC2's melee AI, by its idea): below WAVE_SCARED of its peak power it falls back a few tiles
   * and holds, for the reinforcements; back above WAVE_BRAVE it goes on. What it
   * killed and lost, by the worth of the units (minerals and energy), is its result, kept for the next wave (sends).
   */
  private watch(ctx: Turn): void {
    // Not the Humains' old AI (22 wins in 96 with it, 29 without), nor the easy one.
    if (this.easy || this.doctrine === LEGACY) return;
    const w = this.world;
    const worth = (e: Entity) => ((e.def as UnitDef | BuildingDef).cost?.minerals ?? 0) + ((e.def as UnitDef | BuildingDef).cost?.energy ?? 0);
    const units = [...this.wave].map((id) => w.entities.get(id)).filter((u): u is Entity => !!u && u.def.kind === 'unit');
    for (const u of units) this.members.set(u.id, worth(u));
    for (const [id, v] of this.members) {
      if (!w.entities.get(id)) this.suffered += v;
      if (!w.entities.get(id) || !this.wave.has(id)) this.members.delete(id);
    }
    if (units.length) {
      const cx = units.reduce((a, u) => a + u.x, 0) / units.length;
      const cy = units.reduce((a, u) => a + u.y, 0) / units.length;
      // Units and buildings: a wave that razes a base wins.
      for (const e of w.entities.values()) if (e.def.kind !== 'resource' && w.hostile(e.owner, this.player) && w.sees(this.player, e) && dist(e.x, e.y, cx, cy) < 14 * FP) this.waveFoes.set(e.id, worth(e));
    }
    for (const [id, v] of this.waveFoes) if (!w.entities.get(id)) {
      this.inflicted += v;
      this.waveFoes.delete(id);
    }
    if (!units.length) {
      if (this.peak > 0) this.endWave();
      return;
    }
    const now = this.power(units.map((u) => [u.hp + u.shield, this.dps(u)]));
    this.peak = Math.max(this.peak, now);
    // Late (minute WAVE_TO_THE_END, or supply full): the waves fight to the end (called back at 70 %, four AIs went to
    // and fro for 50 minutes).
    if (ctx.minute >= this.k.waveToTheEnd || ctx.supply.used >= 190) {
      this.scared = false;
      return;
    }
    const ratio = now / (this.peak || 1);
    const ids = units.map((u) => u.id);
    // No call-back of the whole wave below 70 % (the groups badly outmatched fall back on their own, withdraw): the
    // games of the slow tests went from 210 to 243 minutes in all, AIs going to and fro.
    if (!this.scared && ratio < this.k.waveScared) {
      // A few tiles back toward home, fighting what follows.
      this.scared = true;
      this.scaredAt = w.tick;
      // Rounded toward the map's middle, the same point from the other corners.
      const [hx, hy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
      const cx = Math.trunc(units.reduce((a, u) => a + u.x, 0) / units.length - hx) + hx;
      const cy = Math.trunc(units.reduce((a, u) => a + u.y, 0) / units.length - hy) + hy;
      const d = dist(cx, cy, ctx.home.x, ctx.home.y) || 1;
      ctx.out.push({ player: this.player, kind: 'attack', ids, x: Math.trunc(cx - hx + ((ctx.home.x - cx) * 5 * FP) / d) + hx, y: Math.trunc(cy - hy + ((ctx.home.y - cy) * 5 * FP) / d) + hy });
    } else if (this.scared && ratio > this.k.waveBrave) this.scared = false;
    // Scared for WAVE_REST / 4 seconds with no reinforcement to lift it: on again, at what it has (held for good, the
    // game never ended).
    else if (this.scared && w.tick - this.scaredAt >= ticks(this.k.waveRest / 4)) {
      this.scared = false;
      this.peak = now;
    }
  }

  /** The wave over: its result kept for the next. */
  private endWave(): void {
    // Nothing killed nor lost: even.
    this.lastResult = (this.inflicted + 1) / (this.suffered + 1);
    this.lastPower = this.peak;
    this.waveOver = this.world.tick;
    this.peak = 0;
    this.scared = false;
    this.inflicted = 0;
    this.suffered = 0;
    this.members.clear();
    this.waveFoes.clear();
  }

  /** The wave moves: kiting, supports behind the front, by the shared road, on to the target. */
  private advance(ctx: Turn): void {
    // A scared wave holds where it fell back to (watch).
    if (this.scared) return;
    const { w, home } = ctx;
    const target = this.enemyTarget(home);
    const all = [...this.wave].map((id) => w.entities.get(id)!);
    // Z Accumulateurs (they do not fight back) with no armed member of the wave within 8 tiles: home (équilibreur 05/12).
    const alone = all.filter((u) => (u.kit === 'accumulateur' || u.kits.includes('accumulateur')) && !all.some((o) => o !== u && !!w.fightsWith(o) && dist(o.x, o.y, u.x, u.y) < 8 * FP));
    if (alone.length) {
      for (const u of alone) this.wave.delete(u.id);
      ctx.out.push({ player: this.player, kind: 'move', ids: alone.map((u) => u.id), x: ctx.rally.x, y: ctx.rally.y });
    }
    // Not ordered on to the wave again in the same think (lagging, below).
    const waveUnits = all.filter((u) => !alone.includes(u));
    // Ranged units kite: a melee enemy at their throat while their weapon reloads, they step back.
    const kiters = new Set<number>();
    for (const u of waveUnits) {
      const a = w.fightsWith(u);
      if (this.easy || !a || a.range < 5 || u.cooldown < ticks(a.cooldown) / 3) continue;
      const biter = this.nearest(u, (e) => w.hostile(e.owner, this.player) && e.def.kind === 'unit' && !!(e.def as UnitDef).attack && isMelee((e.def as UnitDef).attack!) && !(e.def as UnitDef).worker && w.sees(this.player, e));
      if (!biter || dist(biter.x, biter.y, u.x, u.y) > 2 * FP) continue;
      const d = dist(biter.x, biter.y, u.x, u.y) || 1;
      ctx.out.push({ player: this.player, kind: 'move', ids: [u.id], x: u.x + Math.trunc(((u.x - biter.x) * 2 * FP) / d), y: u.y + Math.trunc(((u.y - biter.y) * 2 * FP) / d) });
      kiters.add(u.id);
    }
    // Supports (healers, casters, fragile artillery) keep a few tiles behind the front instead of leading the charge.
    // The Discobole and the Baliste plasma behind the front too (équilibreur 05/12).
    const support = (u: Entity) => !!(u.def as UnitDef).heal || ['druide', 'alchimiste', 'cuve', 'isis', 'discobole', 'baliste'].includes(u.type);
    const front = waveUnits.filter((u) => !support(u));
    if (target && front.length) {
      const cx = front.reduce((s, u) => s + u.x, 0) / front.length;
      const cy = front.reduce((s, u) => s + u.y, 0) / front.length;
      const d = dist(cx, cy, target.x, target.y) || 1;
      // Rounded toward the map's middle (trunc of a float mean rounded each corner's point another way).
      const [hx, hy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
      const back = { x: Math.trunc(cx - ((target.x - cx) * 3 * FP) / d - hx) + hx, y: Math.trunc(cy - ((target.y - cy) * 3 * FP) / d - hy) + hy };
      const leading = waveUnits.filter((u) => support(u) && !kiters.has(u.id) && u.order?.kind !== 'heal' && dist(u.x, u.y, target.x, target.y) < d - 1.5 * FP);
      if (leading.length) ctx.out.push({ player: this.player, kind: 'attack', ids: leading.map((u) => u.id), x: back.x, y: back.y });
      for (const u of leading) kiters.add(u.id);
    }
    // The shared road's middle first, until the front gets there (or it is out of reach).
    if (this.via && (!front.length || w.tick > this.via.until)) this.via = null;
    if (this.via && front.length) {
      const cx = front.reduce((s, u) => s + u.x, 0) / front.length;
      const cy = front.reduce((s, u) => s + u.y, 0) / front.length;
      if (dist(cx, cy, this.via.x, this.via.y) < VIA_REACHED) this.via = null;
    }
    const goal = this.via ?? target;
    // Stragglers (reinforcements, the slow) far behind the wave's body join it first, fighting on the way, instead of
    // walking alone to the target (backlog 136: one by one under the enemy's Orbes plasma).
    const strays = new Set<number>();
    const body = this.body(front.filter((u) => !!w.fightsWith(u)));
    if (goal && body) {
      const toGoal = dist(body.x, body.y, goal.x, goal.y);
      const lost = front.filter((u) => !kiters.has(u.id) && !!w.fightsWith(u) && dist(u.x, u.y, body.x, body.y) > this.k.stray * FP && dist(u.x, u.y, goal.x, goal.y) > toGoal);
      for (const u of lost) strays.add(u.id);
      // Not one fighting (a new order would reset its fight), nor one already on its way to the body.
      const send = lost.filter((u) => u.order?.kind !== 'attack' && !(u.order?.kind === 'attackMove' && (!!u.order.target || dist(u.order.x, u.order.y, body.x, body.y) < 5 * FP)));
      if (send.length) ctx.out.push({ player: this.player, kind: 'attack', ids: send.map((u) => u.id), x: body.x, y: body.y });
    }
    // Also those still walking to an old target's spot, which may never be reached (below a cliff): the target moved on.
    const stale = (u: Entity) => !!goal && u.order?.kind === 'attackMove' && !u.order.target && dist(u.order.x, u.order.y, goal.x, goal.y) > 10 * FP;
    // Not a Réservoir whose Acide goes on: it stands without an order meanwhile (Adrien 31/12, Q156), and one would end it.
    const waiting = waveUnits.filter((u) => !u.acid && !kiters.has(u.id) && !strays.has(u.id) && !!w.fightsWith(u) && (!u.order || u.order.kind === 'move' || stale(u)));
    if (goal && target && waiting.length) ctx.out.push({ player: this.player, kind: 'attack', ids: waiting.map((u) => u.id), x: goal.x, y: goal.y });
    // Unarmed members (the Z Espion, socles with the Réparateur or the Accumulateur) are left home by an attack order
    // (the simulation gives it to armed units only): they follow the armed front, its Balise and kits with it.
    const armed = front.filter((u) => !!w.fightsWith(u));
    if (armed.length) {
      const [hx, hy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
      const cx = Math.trunc(armed.reduce((s, u) => s + u.x, 0) / armed.length - hx) + hx;
      const cy = Math.trunc(armed.reduce((s, u) => s + u.y, 0) / armed.length - hy) + hy;
      const lagging = waveUnits.filter((u) => !w.fightsWith(u) && !kiters.has(u.id) && (!u.order || (u.order.kind === 'move' && dist(u.order.x, u.order.y, cx, cy) > 3 * FP)) && dist(u.x, u.y, cx, cy) > 4 * FP);
      if (lagging.length) ctx.out.push({ player: this.player, kind: 'move', ids: lagging.map((u) => u.id), x: cx, y: cy });
    }
  }


  /** The wave's body: the armed member with the most others within 6 tiles, and the centre of those (at least REJOIN). */
  private body(armed: Entity[]): { x: number; y: number } | undefined {
    let best: Entity[] = [];
    for (const u of armed) {
      const near = armed.filter((o) => dist(o.x, o.y, u.x, u.y) <= 6 * FP);
      if (near.length > best.length) best = near;
    }
    if (best.length < this.k.rejoin) return undefined;
    const [hx, hy] = [(this.world.map.width * FP) / 2, (this.world.map.height * FP) / 2];
    return { x: Math.trunc(best.reduce((s, u) => s + u.x, 0) / best.length - hx) + hx, y: Math.trunc(best.reduce((s, u) => s + u.y, 0) / best.length - hy) + hy };
  }

  /**
   * Centre of a group of our wave, far from home, whose hp and shields are less than a third of those of the
   * visible enemy soldiers around it.
   */
  private losing(wave: Entity[], home: Entity): Entity | undefined {
    const w = this.world;
    // The enemy soldiers in sight, listed once and only when a group is there to weigh them against (backlog 152).
    let soldiers: Entity[] | undefined;
    for (const u of wave) {
      if (dist(u.x, u.y, home.x, home.y) < 25 * FP) continue;
      const ours = wave.filter((o) => dist(o.x, o.y, u.x, u.y) <= RAPPEL.radius * FP);
      if (ours.length < 3) continue;
      let foes = 0;
      soldiers ??= this.enemySoldiers().filter((e) => w.sees(this.player, e));
      for (const e of soldiers) if (dist(e.x, e.y, u.x, u.y) < 10 * FP) foes += e.hp + e.shield;
      if (3 * ours.reduce((s, o) => s + o.hp + o.shield, 0) < foes) return u;
    }
    return undefined;
  }

  /**
   * Wave units in a fight they cannot win: around each one, our soldiers against the visible enemy soldiers and
   * defences, each side weighed by hp and shields times damage per second (a group's strength grows with both).
   */
  /** Armed enemy units, seen or not. */
  private enemySoldiers(): Entity[] {
    return [...this.world.entities.values()].filter((e) => this.world.hostile(e.owner, this.player) && e.def.kind === 'unit' && arms((e.def as UnitDef).attack) && !(e.def as UnitDef).worker);
  }

  private visibleFoes(): Entity[] {
    const w = this.world;
    return [...w.entities.values()].filter((e) => {
      if (!w.hostile(e.owner, this.player)) return false;
      // The weapon it fights with (an armed Z Assimilateur has none in its definition), a manned Fortin's crew too.
      const a = w.fightsWith(e) || (e.def.kind === 'building' && this.crew(e).length > 0);
      return a && !(e.def as UnitDef).worker && (e.def.kind === 'unit' || e.buildLeft === 0) && w.sees(this.player, e);
    });
  }

  /** Damage per second of the weapon it fights with (a Z socle with the Réparateur or the Accumulateur: none). */
  /** Damage per second against a group, by each one's class (fiches 2010), on average. */
  private dpsVs(e: Entity, them: Entity[]): number {
    const a = this.world.fightsWith(e);
    if (!a || !them.length) return a ? a.damage / a.cooldown : 0;
    let sum = 0;
    for (const t of them) sum += a.vs ? a.vs[CLASSES.indexOf(clsOf(t))] ?? a.damage : a.damage;
    return sum / them.length / a.cooldown;
  }

  /** `air` true: against flyers only; false: against ground units only (an anti-air weapon counts for nothing). */
  private dps(e: Entity, air?: boolean): number {
    const a = this.world.fightsWith(e);
    let d = a && (air === undefined || reaches(a, air)) ? a.damage / a.cooldown : 0;
    // A Fortin fights with its crew.
    if (e.def.kind === 'building') for (const u of this.crew(e)) d += this.dps(u, air);
    return d;
  }

  /**
   * The power of the strongest enemy side known: enemies that fight each other (a free-for-all) are weighed apart, a
   * team together. All summed, two sides of eight Archers known at opposite corners counted four times one of them
   * (hit points times damage), and twelve Archers stayed home (Codex review, point 3).
   */
  private knownPower(): number {
    const sides: { owners: number[]; group: [number, number][] }[] = [];
    for (const [id, v] of this.foes) {
      const owner = this.world.entities.get(id)?.owner;
      if (owner === undefined) continue;
      const side = sides.find((s) => s.owners.some((o) => o === owner || !this.world.hostile(o, owner)));
      if (side) {
        if (!side.owners.includes(owner)) side.owners.push(owner);
        side.group.push(v);
      } else sides.push({ owners: [owner], group: [v] });
    }
    return Math.max(0, ...sides.map((s) => this.power(s.group)));
  }

  /** A group's fighting power: its hp and shields times its damage per second. */
  private power(group: [number, number][]): number {
    let hp = 0;
    let dps = 0;
    for (const [h, d] of group) [hp, dps] = [hp + h, dps + d];
    return hp * dps;
  }

  /**
   * The army at home is three times as strong as every enemy fighter and armed building we have seen (as last seen):
   * it goes, however few. The wave size only grows, and a side that could not reach it (soldiers in a Fortin, workers
   * counted in its supply) sat at home over the enemy's last buildings until the time limit.
   */
  private dominates(atHome: Entity[]): boolean {
    // Gone, or seen with nothing to fight with any more (a Fortin its crew left): dropped from what is known.
    this.knowFoes();
    const known = this.knownPower();
    // No enemy fighter or armed building left that we know of, after a wave: whatever is armed at home goes and
    // razes what stands (a side down to its last buildings sat there to the time limit, the winner's few soldiers
    // waiting at home for a full wave).
    // Like the wave's targets, which are every enemy building, seen or not, the enemy's soldiers are then counted
    // whether seen or not: an army out of sight never sets it off.
    // Not one at a time, though: with no wave out to join, half a wave at least (a tower never seen killed lone soldiers).
    // Fewer than a wave against enemies we know of: never.
    const armed = atHome.filter((u) => !!this.world.fightsWith(u));
    const ours = this.power(armed.map((u) => [u.hp + u.shield, this.dps(u)]));
    if (known === 0) return this.waves > 0 && (this.wave.size > 0 ? armed.length >= this.k.rejoin : armed.length * 2 >= this.plan.wave) && ours > 0 && ours >= 3 * this.power(this.enemySoldiers().map((e) => [e.hp + e.shield, this.dps(e)]));
    return atHome.length >= this.plan.wave && ours >= 3 * known;
  }

  private outmatched(wave: Entity[]): Entity[] {
    const foes = this.visibleFoes();
    // Each side by what reaches the other: flyers, ground units, or both (undefined).
    const side = (group: Entity[]) => (group.length && group.every(flies) ? true : group.every((u) => !flies(u)) ? false : undefined);
    // Each by the damage it does to the other side's classes (a Créature does 6 to a Z socle): the Isdaris stayed in
    // fights they were losing, 80 to 100 % lost in 30 s. A building with a crew by its crew's damage, as before.
    const power = (group: Entity[], air?: boolean, them?: Entity[]) => this.power(group.map((e) => [e.hp + e.shield, this.dps(e, air) && them?.length && e.def.kind === 'unit' ? this.dpsVs(e, them) : this.dps(e, air)]));
    const out = new Set<Entity>();
    for (const u of wave) {
      if (out.has(u)) continue;
      const near = foes.filter((e) => dist(e.x, e.y, u.x, u.y) < 9 * FP);
      if (!near.length) continue;
      const ours = wave.filter((o) => !!this.world.fightsWith(o) && dist(o.x, o.y, u.x, u.y) < 7 * FP);
      // Isdaris fall back sooner: their shields recharge out of combat, so a group pulled out early comes back whole.
      // Flyers only: the enemy's power that reaches them (a Fortin of Phalangistes cannot).
      // And ours by what reaches the flyers when the enemies there all fly (flame throwers under Drakes stayed on).
      // (a ground wave fell back before one Coléoptère whose Déchiqueteur hits flyers only).
      if (power(ours, side(near), this.classed() ? near : undefined) * this.doctrine.retreat < power(near, side(ours), this.classed() ? ours : undefined)) ours.forEach((o) => out.add(o));
    }
    return [...out];
  }

  /** Équilibreur 05/12: the hunt this unit takes up (HUNTERS), if any, this think; one out already keeps it till home. */
  private hunter(e: Entity, mine: Entity[]): Hunt | undefined {
    const key = HUNTERS[e.type] ? e.type : e.kit ? `kit:${e.kit}` : '';
    const h = HUNTERS[key];
    if (!h || e.inside || e.hp <= 0) return undefined;
    if (this.hunting.has(e.id) || e.id === this.spotter || this.helpers.has(e.id)) return h;
    // Hurt at home: back in the army (no slot kept, no unit idle for good).
    if (hurt(e)) return undefined;
    const w = this.world;
    // Légionnaires once their saw is better (Scie d'assaut); before it, they hold the front for the Auxiliaires.
    if (key === 'legionnaire' && !w.level(this.player, 'scieassaut')) return undefined;
    // Belluaires in the army against masses of living infantry only.
    if (key === 'belluaire' && this.massBio()) return undefined;
    // One Bourdon of two or more: the others fly over the army.
    if (key === 'bourdon' && mine.filter((o) => o.type === 'bourdon').length < 2) return undefined;
    // Chars Pégase once they fly (Décollage), and not against an army of machines: with the army then.
    if (key === 'pegase' && (!w.level(this.player, 'decollage') || this.mechanicalShare() >= 0.4)) return undefined;
    // The Z Espion once a Méga-espion (invisible for good): its Impulsion among the workers.
    if (key === 'zespion' && !w.level(this.player, 'megaespion')) return undefined;
    // Those at the expansions hunt only while one is left unguarded; the Jet sonique socles wait at home for one.
    if (h.prey === 'expansions' && !this.openBase(true).length) return undefined;
    // The first `max` of its kind by id, out of the waves.
    if (h.max < Infinity) {
      const same = mine.filter((o) => (HUNTERS[o.type] ? o.type : o.kit ? `kit:${o.kit}` : '') === key && !this.wave.has(o.id) && !o.inside).sort((a, b) => a.id - b.id);
      if (same.indexOf(e) >= h.max) return undefined;
    }
    return h;
  }

  /** The share of machines in the enemy army as read by the scouts (0 with nothing seen). */
  private mechanicalShare(): number {
    let all = 0;
    let mech = 0;
    for (const [t, n] of this.seen) {
      const d = DEFS[t] as UnitDef | undefined;
      if (!d || d.kind !== 'unit' || d.worker) continue;
      all += n;
      if (d.mechanical) mech += n;
    }
    return all ? mech / all : 0;
  }

  /** The enemy fields a mass of Créatures, Nains or Légionnaires (as read by the scouts). */
  private massBio(): boolean {
    let n = 0;
    for (const t of MASS_BIO) n += this.seen.get(t) ?? 0;
    return n >= 2 * COUNTER_MIN;
  }

  /**
   * Enemy bases (headquarters and outposts) with no armed enemy within 10 tiles: no armed building, no soldier seen;
   * `expansions`: not the one on its player's start. Worked out once a think.
   */
  private openBase(expansions: boolean): Entity[] {
    const w = this.world;
    if (this.openBases.tick !== w.tick) {
      const all = [...w.entities.values()];
      const armed = all.filter((e) => w.hostile(e.owner, this.player) && e.hp > 0 && !!w.fightsWith(e) && !(e.def as UnitDef).worker && (e.def.kind === 'building' || w.sees(this.player, e)));
      const list = all.filter((b) => {
        if (b.def.kind !== 'building' || b.hp <= 0 || !w.hostile(b.owner, this.player)) return false;
        const of = FACTIONS[w.players[b.owner].faction];
        if (!kin(b, of.hq) && b.type !== of.outpost) return false;
        return !armed.some((g) => g !== b && dist(g.x, g.y, b.x, b.y) < 10 * FP);
      });
      this.openBases = { tick: w.tick, list };
    }
    return this.openBases.list.filter((b) => {
      if (!expansions) return true;
      const s = startSite(this.world, b.owner);
      return !s || Math.abs(b.tx - s[0]) + Math.abs(b.ty - s[1]) > 4;
    });
  }

  /** A transport (CARRIERS) of ours with nothing on board and no pack to carry. */
  private idleCarrier(u: Entity): boolean {
    // Not one wave units walk to (Barge).
    return CARRIERS.includes(u.type) && u.owner === this.player && u.hp > 0 && !this.drops.has(u.id) && this.world.load(u) === 0 && ![...this.wave].some((id) => { const r = this.world.entities.get(id); return r?.order?.kind === 'enter' && r.order.target === u.id; });
  }

  /**
   * Équilibreur 05/12: a transport (Dirigeable, Barge) with a hunters' pack on board (hunt) flies it to its prey and lets
   * it out 4 tiles short, or where it is once hurt, then comes home. The pack waits 20 seconds at most to board.
   */
  private drop(ctx: Turn): void {
    const { w, rally } = ctx;
    for (const [id, d] of this.drops) {
      const t = w.entities.get(id);
      if (!t || t.hp <= 0 || t.owner !== this.player) {
        this.drops.delete(id);
        continue;
      }
      const riders = d.ids.map((i) => w.entities.get(i)).filter((u): u is Entity => !!u && u.hp > 0);
      const aboard = riders.filter((u) => u.inside === id);
      if (!d.launched) {
        if (aboard.length < riders.length && w.tick - d.since < ticks(20)) continue;
        if (!aboard.length) {
          for (const i of d.ids) this.hunting.delete(i);
          this.drops.delete(id);
          // Not on board again at once: half a minute on foot first.
          this.rest.set(d.key, w.tick + ticks(30));
          continue;
        }
        d.launched = true;
      }
      if (!aboard.length) {
        // All out: home, the pack on its own (hunt).
        this.drops.delete(id);
        if (!(t.order?.kind === 'move' && dist(t.order.x, t.order.y, rally.x, rally.y) < 3 * FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [id], x: rally.x, y: rally.y });
        continue;
      }
      const held = this.quarry.get(d.key);
      const q0 = held !== undefined ? w.entities.get(held) : undefined;
      const q = q0 && q0.hp > 0 && w.hostile(q0.owner, this.player) && !q0.inside ? q0 : this.prey(HUNTERS[d.key], aboard, t);
      if (q) this.quarry.set(d.key, q.id);
      // No prey left: back home with them, let out there.
      const goal = q ?? rally;
      const there = dist(t.x, t.y, goal.x, goal.y) <= (q ? 4 : 3) * FP;
      if (there || t.hp * 2 < t.maxHp) ctx.out.push({ player: this.player, kind: 'unload', ids: [id] });
      else if (!(t.order?.kind === 'move' && dist(t.order.x, t.order.y, goal.x, goal.y) < 2 * FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [id], x: goal.x, y: goal.y });
    }
  }

  /**
   * Équilibreur 05/12: the hunters' packs. Each kind gathers at the rally point until a pack is there, which then goes
   * together after its prey (HUNTERS), and comes home hurt, outmatched, down to half its number or with no prey left.
   * Plésiosaures go to a wave in trouble (scared, watch) till it holds again, and one lights the top of a cliff the wave
   * stands under.
   */
  private hunt(ctx: Turn): void {
    const { w, hunters, rally, home } = ctx;
    for (const id of this.hunting) if (!w.entities.get(id)) this.hunting.delete(id);
    // Chars Pégase flying home land once by the rally point (tactics leaves them in the air till then).
    for (const id of this.homing) {
      const u = w.entities.get(id);
      if (!u || dist(u.x, u.y, rally.x, rally.y) <= 6 * FP || this.hunting.has(id)) this.homing.delete(id);
    }
    for (const id of this.landTries.keys()) if (!this.hunting.has(id)) this.landTries.delete(id);
    const home1 = (us: Entity[]) => {
      // Chars Pégase landed fly home (they gather at the rally point once in the air).
      const up = us.filter((u) => u.type === 'pegase' && !u.airborne && w.ready(u, 'decollage'));
      for (const u of us) if (u.type === 'pegase') this.homing.add(u.id);
      if (up.length) ctx.out.push({ player: this.player, kind: 'ability', ids: up.map((u) => u.id), name: 'decollage' });
      const ids = us.filter((u) => !up.includes(u) && !(u.order?.kind === 'move' && dist(u.order.x, u.order.y, rally.x, rally.y) < 3 * FP)).map((u) => u.id);
      for (const u of us) this.hunting.delete(u.id);
      if (ids.length) ctx.out.push({ player: this.player, kind: 'move', ids, x: rally.x, y: rally.y });
    };
    const wave = [...this.wave].map((id) => w.entities.get(id)).filter((u): u is Entity => !!u);
    // Plésiosaures to a wave in trouble, on their own orders (out of the wave: its power, watched, stays its own);
    // back to the hunt 20 seconds after it holds again.
    const body0 = this.body(wave.filter((u) => !!w.fightsWith(u)));
    if (this.scared && body0) {
      this.helpUntil = w.tick + ticks(20);
      const go = hunters.filter((u) => u.type === 'plesiosaure' && u.id !== this.spotter && !hurt(u));
      for (const u of go) {
        this.helpers.add(u.id);
        this.hunting.delete(u.id);
      }
      const ids = go.filter((u) => !(u.order?.kind === 'attackMove' && dist(u.order.x, u.order.y, body0.x, body0.y) < 3 * FP)).map((u) => u.id);
      if (ids.length) ctx.out.push({ player: this.player, kind: 'attack', ids, x: body0.x, y: body0.y });
    } else if (this.helpers.size && w.tick >= this.helpUntil) this.helpers.clear();
    for (const id of this.helpers) if (!w.entities.get(id)) this.helpers.delete(id);
    // A wave below a cliff its target stands on: a transport idle (Dirigeable, Barge) or a Plésiosaure (they fly) over
    // the cliff's edge, for the sight.
    const target = wave.length ? this.enemyTarget(home) : undefined;
    const body = this.body(wave.filter((u) => !flies(u) && !!w.fightsWith(u)));
    const level = (p: { x: number; y: number }) => w.grid.level(Math.floor(p.x / FP), Math.floor(p.y / FP));
    const spot = this.spotter !== undefined ? w.entities.get(this.spotter) : undefined;
    if (!this.danger && !(spot && hurt(spot)) && target && body && dist(body.x, body.y, target.x, target.y) < 14 * FP && level(target) > level(body)) {
      const near = (list: Entity[]) => list.sort((a, b) => dist(a.x, a.y, body.x, body.y) - dist(b.x, b.y, body.x, body.y) || a.id - b.id)[0];
      const s = spot ?? near(ctx.mine.filter((u) => this.idleCarrier(u) && u.hp * 10 >= u.maxHp * 6)) ?? near(hunters.filter((u) => u.type === 'plesiosaure' && !this.helpers.has(u.id) && !hurt(u)));
      if (s) {
        this.spotter = s.id;
        this.hunting.delete(s.id);
        const [x, y] = [body.x + Math.trunc(((target.x - body.x) * 2) / 3), body.y + Math.trunc(((target.y - body.y) * 2) / 3)];
        if (!(s.order?.kind === 'move' && dist(s.order.x, s.order.y, x, y) < 2 * FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [s.id], x, y });
      }
    } else if (spot || this.spotter !== undefined) {
      if (spot) home1([spot]);
      this.spotter = undefined;
    }
    const packs = new Map<string, Entity[]>();
    for (const u of hunters) {
      if (u.id === this.spotter || this.helpers.has(u.id)) continue;
      const key = HUNTERS[u.type] ? u.type : `kit:${u.kit}`;
      packs.set(key, [...(packs.get(key) ?? []), u]);
    }
    // Kinds a transport carries or takes on board (drop): its pack waits for it.
    const carried = new Set([...this.drops.values()].map((d) => d.key));
    for (const [key, us] of packs) {
      const h = HUNTERS[key];
      home1(us.filter((u) => hurt(u) && this.hunting.has(u.id)));
      let out = us.filter((u) => this.hunting.has(u.id));
      // Ready: at the rally point; the others gather there, whether a pack is out or not.
      const free = us.filter((u) => !this.hunting.has(u.id) && !hurt(u));
      const ready = free.filter((u) => dist(u.x, u.y, rally.x, rally.y) <= 6 * FP);
      const far = free.filter((u) => !ready.includes(u) && !(u.order?.kind === 'move' && dist(u.order.x, u.order.y, rally.x, rally.y) < 3 * FP));
      if (far.length) ctx.out.push({ player: this.player, kind: 'move', ids: far.map((u) => u.id), x: rally.x, y: rally.y });
      if (carried.has(key)) continue;
      // Down to half a pack: home, to leave again with the next.
      if (out.length && out.length * 2 < h.pack) {
        home1(out);
        out = [];
      }
      // Outmatched where it stands (enemy soldiers and guns seen round it): home.
      const centre = (g: Entity[]) => ({ x: Math.trunc(g.reduce((n, u) => n + u.x, 0) / g.length), y: Math.trunc(g.reduce((n, u) => n + u.y, 0) / g.length) });
      if (out.length) {
        const c = centre(out);
        const foes = this.visibleFoes().filter((e) => dist(e.x, e.y, c.x, c.y) < 8 * FP);
        const power = (g: Entity[], them: Entity[]) => this.power(g.map((u) => [u.hp + u.shield, this.dpsVs(u, them)]));
        if (foes.length && power(foes, out) > 1.25 * power(out, foes)) {
          home1(out);
          out = [];
          // Not straight back to the same prey: a minute's rest for that kind.
          this.rest.set(key, w.tick + ticks(60));
        }
      }
      let pack = out;
      if (!out.length) {
        // A new pack: every one ready at home once there are enough of them; the others gather at the rally point.
        if (ready.length < h.pack || w.tick < (this.rest.get(key) ?? 0)) continue;
        pack = ready;
        this.quarry.delete(key);
      }
      const c = centre(pack);
      const held = this.quarry.get(key);
      const q0 = held !== undefined ? w.entities.get(held) : undefined;
      const q = q0 && q0.hp > 0 && w.hostile(q0.owner, this.player) && !q0.inside ? q0 : this.prey(h, pack, c);
      if (!q) {
        if (out.length) home1(out);
        this.quarry.delete(key);
        continue;
      }
      this.quarry.set(key, q.id);
      for (const u of pack) this.hunting.add(u.id);
      // A new pack with its prey far: on board a transport idle at the rally point, if one has room (drop).
      if (!out.length && DROPPED.includes(key) && dist(c.x, c.y, q.x, q.y) > DROP_FROM * FP) {
        const need = pack.reduce((n, u) => n + (u.def as UnitDef).supply, 0);
        const t = ctx.mine.filter((u) => this.idleCarrier(u) && u.id !== this.spotter && dist(u.x, u.y, rally.x, rally.y) < 8 * FP && w.room(u) >= need).sort((a, b) => dist(a.x, a.y, c.x, c.y) - dist(b.x, b.y, c.x, c.y) || a.id - b.id)[0];
        if (t) {
          ctx.out.push({ player: this.player, kind: 'smart', ids: pack.map((u) => u.id), x: t.x, y: t.y, target: t.id });
          this.drops.set(t.id, { key, ids: pack.map((u) => u.id), since: w.tick, launched: false });
          continue;
        }
      }
      // Chars Pégase: in the air to the base, down by it to hit it (in the air they hit flyers only).
      if (key === 'pegase') {
        for (const u of pack) {
          if (w.busy(u) || u.held) continue;
          const d = dist(u.x, u.y, q.x, q.y);
          const o = u.order;
          if (!u.airborne) this.landTries.delete(u.id);
          // Down 4 tiles short of the base, on its side; a landing refused there (no ground), 2 tiles farther each time.
          const tries = this.landTries.get(u.id) ?? 0;
          const k = Math.min(1, ((4 + 2 * tries) * FP) / Math.max(d, 1));
          const [ax, ay] = [q.x + Math.trunc((u.x - q.x) * k), q.y + Math.trunc((u.y - q.y) * k)];
          if (u.airborne && dist(u.x, u.y, ax, ay) <= FP && w.ready(u, 'decollage')) {
            this.landTries.set(u.id, tries + 1);
            ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: 'decollage' });
          } else if (!u.airborne && d > 6 * FP && w.ready(u, 'decollage')) ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: 'decollage' });
          else if (u.airborne && !(o?.kind === 'move' && dist(o.x, o.y, ax, ay) < FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [u.id], x: ax, y: ay });
          else if (!u.airborne && d <= 6 * FP && !((o?.kind === 'attackMove' && dist(o.x, o.y, q.x, q.y) < 3 * FP) || o?.kind === 'attack')) ctx.out.push({ player: this.player, kind: 'attack', ids: [u.id], x: q.x, y: q.y });
        }
        continue;
      }
      const ids = pack.filter((u) => {
        const o = u.order;
        if (h.prey === 'bases' || h.prey === 'expansions') return !(o?.kind === 'attackMove' && (!!o.target || dist(o.x, o.y, q.x, q.y) < 3 * FP)) && o?.kind !== 'attack';
        // A hunter that cannot hit the ground (Bourdon): over the prey, its bombs do the rest (tactics).
        if (!w.fightsWith(u) || !reaches(w.fightsWith(u)!, flies(q))) return !(o?.kind === 'move' && dist(o.x, o.y, q.x, q.y) < 2 * FP) && dist(u.x, u.y, q.x, q.y) > FP;
        return !((o?.kind === 'attack' || o?.kind === 'attackMove') && o.target === q.id);
      });
      const by = (us2: Entity[], kind: 'attack' | 'move') => us2.length && ctx.out.push({ player: this.player, kind, ids: us2.map((u) => u.id), x: q.x, y: q.y, ...(kind === 'attack' && h.prey !== 'bases' && h.prey !== 'expansions' ? { target: q.id } : {}) });
      by(ids.filter((u) => !!w.fightsWith(u) && reaches(w.fightsWith(u)!, flies(q))), 'attack');
      by(ids.filter((u) => !(w.fightsWith(u) && reaches(w.fightsWith(u)!, flies(q)))), 'move');
      // On the way: the Belluaire under its Camouflage once near, the Discobole and the Chimère jump to it.
      for (const u of pack) {
        const d = dist(u.x, u.y, q.x, q.y);
        if (w.busy(u) || u.abilityCd > 0) continue;
        const camo = abilitiesOf(u.def as UnitDef).find((n) => n === 'camouflage' || n === 'camouflagewalkyrie');
        if (camo && d < 12 * FP && w.ready(u, camo) && u.camo === 0) ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: camo });
        const jump = ABILITIES.teleport?.range ?? 0;
        if (abilitiesOf(u.def as UnitDef).includes('teleport') && w.ready(u, 'teleport') && d > 6 * FP && d < (jump + 2) * FP) {
          const k = Math.max(0, d - 2 * FP) / d;
          ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: 'teleport', x: u.x + Math.trunc((q.x - u.x) * k), y: u.y + Math.trunc((q.y - u.y) * k) });
        }
      }
    }
  }

  /** The prey of a pack (HUNTERS) round `c`: a lone soldier near, the nearest worker, a lone soldier farther; or a base. */
  private prey(h: Hunt, pack: Entity[], c: { x: number; y: number }): Entity | undefined {
    const w = this.world;
    const near = (list: Entity[]) => list.sort((a, b) => dist(a.x, a.y, c.x, c.y) - dist(b.x, b.y, c.x, c.y) || a.id - b.id)[0];
    if (h.prey === 'bases' || h.prey === 'expansions') return near(this.openBase(h.prey === 'expansions'));
    // What the pack's weapons reach (a Bourdon's hit only flyers: it goes over the workers for its bombs).
    const weapons = pack.map((u) => w.fightsWith(u)).filter((a) => !!a);
    const hits = (e: Entity) => !weapons.length || weapons.some((a) => reaches(a!, flies(e)));
    const all = [...w.entities.values()].filter((e) => e.def.kind === 'unit' && e.hp > 0 && !e.inside && w.hostile(e.owner, this.player));
    const workers = all.filter((e) => (e.def as UnitDef).worker && hits(e));
    if (h.prey === 'workers') return near(workers);
    const soldiers = all.filter((e) => !(e.def as UnitDef).worker && !!w.fightsWith(e) && w.sees(this.player, e));
    const kind = (e: Entity) => (h.prey === 'living' ? !(e.def as UnitDef).mechanical : h.prey === 'small' ? (e.def as UnitDef).supply <= 1 : true);
    const lone = soldiers.filter((e) => kind(e) && hits(e) && !soldiers.some((o) => o !== e && dist(o.x, o.y, e.x, e.y) < 6 * FP));
    return near(lone.filter((e) => dist(e.x, e.y, c.x, c.y) < 12 * FP)) ?? near(workers) ?? near(lone);
  }

  /**
   * Raiders go after the enemy worker closest to them, which leads them to the mineral line; a raider already
   * on a worker keeps at it. With no worker known, they wait at home.
   */
  private raid(raiders: Entity[]): Command[] {
    const w = this.world;
    const out: Command[] = [];
    for (const r of raiders) {
      const o = r.order;
      const current = o && (o.kind === 'attack' || o.kind === 'attackMove') ? w.entities.get(o.target) : undefined;
      if (current && (current.def as UnitDef).worker && current.hp > 0) continue;
      // Workers are where the enemy headquarters are: the AI knows the start spots, like a player who scouted.
      const prey = this.nearest(r, (e) => this.world.hostile(e.owner, this.player) && !!(e.def as UnitDef).worker && e.hp > 0);
      if (prey) out.push({ player: this.player, kind: 'attack', ids: [r.id], x: prey.x, y: prey.y, target: prey.id });
    }
    return out;
  }

  /**
   * Combat abilities, one per unit and think: blasts on enemy crowds, bolts and stuns on the toughest or the
   * casters, heals and shields on hurt allies, self abilities when hurt or surrounded.
   */
  private tactics(army: Entity[]): Command[] {
    const w = this.world;
    // No early way out without enemy soldiers in sight: the Cuve's acid and the Gel go for buildings.
    const foes = [...w.entities.values()].filter((e) => e.def.kind === 'unit' && e.hp > 0 && !e.inside && w.hostile(e.owner, this.player) && w.sees(this.player, e));
    const out: Command[] = [];
    const around = (group: Entity[], x: number, y: number, r: number) => group.filter((e) => dist(e.x, e.y, x, y) <= r);
    const at = (u: Entity, name: string, t: Entity): Command => ({ player: this.player, kind: 'ability', ids: [u.id], name, x: t.x, y: t.y });
    const self = (u: Entity, name: string): Command => ({ player: this.player, kind: 'ability', ids: [u.id], name });
    // The Réservoir's shot falls whole on its own side too (Adrien's mail of 29/12): off a target ours stand round, onto
    // the nearest one in reach clear of them; none, it shoots on. PROVISIONAL (the AI's own rule).
    for (const u of army) {
      const a = u.type === 'cuve' && !u.acid && !u.inside ? w.weapon(u) : undefined;
      const t = a?.splash && u.order?.kind === 'attack' ? w.entities.get(u.order.target) : undefined;
      if (!a?.splash || !t) continue;
      const crowded = (e: Entity) => army.some((o) => o !== u && !flies(o) && dist(o.x, o.y, e.x, e.y) <= toFp(a.splash!));
      if (!crowded(t)) continue;
      const clear = foes.filter((e) => e !== t && !flies(e) && w.gap(u, e) <= toFp(a.range) && !crowded(e)).sort((x, y) => w.gap(u, x) - w.gap(u, y) || x.id - y.id)[0];
      if (clear) out.push({ player: this.player, kind: 'attack', ids: [u.id], x: clear.x, y: clear.y, target: clear.id });
    }
    for (const u of army) {
      // Not a Double's decoy (it casts nothing) nor a god levelling up or summoning: the simulation refuses both, and the
      // order came back every think (QA 0.9.196: 2 475 « Double énergétique : rien à viser ici. » in 28 games).
      if (u.abilityCd > 0 || u.held || u.illusion || w.busy(u)) continue;
      const near = around(foes, u.x, u.y, 9 * FP);
      // The Cuve's acid and the Accumulateur's Gel are for buildings, enemy soldiers around or not.
      // The Baliste's shell reaches 16 tiles: enemies farther than the 9 looked at.
      if (!near.length && !w.abilitiesFor(u).some((n) => n === 'acidedissolvant' || n === 'gel' || n === 'tirobus')) continue;
      // One cooldown for all of a unit's powers: the Accumulateur's rarer ones first, or the Vacarme, ready on any
      // crowd, took every turn and the Cône and the Gravité never came.
      for (const name of w.abilitiesFor(u).slice().sort((a, b) => Number(FIRST.includes(b)) - Number(FIRST.includes(a)) || FIRST.indexOf(a) - FIRST.indexOf(b))) {
        const ab = spell(name, u.lvl);
        if (SIMPLE.includes(name) || (ab.research && !w.level(this.player, ab.research)) || !w.ready(u, name)) continue;
        // A caster keeps the mana of its way out (Hadès' Voyage, 40): spent on the Rayon de la mort, he could not flee.
        // Not where both never fit (Hadès at level 1 holds 150, the Rayon costs 140).
        const flight = w.abilitiesFor(u).find((n) => ESCAPE.includes(n) && n !== name);
        const keep = flight ? (spell(flight, u.lvl).mana ?? 0) : 0;
        if (keep && ab.mana && ab.mana + keep <= (w.manaOf(u)?.[0] ?? 0) && u.mana - toFp(ab.mana) < toFp(keep)) continue;
        // A caster in a shelter cannot walk up: exactly the reach the command allows (the shelter's edge), no tile more,
        // or the order is refused and asked again every think.
        const shelter = u.inside ? w.entities.get(u.inside) : undefined;
        const reach = shelter ? toFp(ab.range ?? 0) + (shelter.def.kind === 'building' ? ((shelter.def as BuildingDef).size * FP) / 2 : shelter.radius) : ((ab.range ?? 0) + 1) * FP;
        const radius = (ab.radius ?? 0) * FP;
        const inReach = around(near, u.x, u.y, reach);
        const allies = around(army, u.x, u.y, reach);
        let cmd: Command | undefined;
        if (ab.ultimate) {
          // Ultimates, once charged: on the thickest enemy crowd in reach (the Tempête spares where our own stand).
          if (!w.ultimateReady(this.player, ab.ultimate)) continue;
          const pool = inReach.filter((f) => !flies(f) || name !== 'jormungand');
          const best = pool.map((f) => [f, around(pool, f.x, f.y, radius).length - (name === 'tempetezeus' ? 2 * around(army, f.x, f.y, radius).length : 0)] as const).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)[0];
          if (best && best[1] >= (name === 'jormungand' ? 2 : 5)) cmd = at(u, name, best[0]);
        } else if (name === 'silence') {
          // A Double counts until a detector shows it for one (point 363: a player without one cannot tell).
          const casters = foes.filter((f) => !(f.illusion && w.detected[this.player]?.has(f.id)) && w.manaOf(f) && !w.silenced(f.x, f.y));
          const best = inReach.filter((f) => !w.silenced(f.x, f.y)).map((f) => {
            const hit = around(casters, f.x, f.y, radius);
            return { target: f, count: hit.length, rich: hit.some((e) => e.mana >= toFp(50)) };
          }).filter(({ count, rich }) => count >= 3 || rich)
            .sort((a, b) => b.count - a.count || a.target.id - b.target.id)[0];
          if (best) cmd = at(u, name, best.target);
        } else if (CROWD[name]) {
          // The Lumière ardente only takes living foes, not machines (the simulation found nothing to aim at: QA 0.9.196).
          // The Tempête de sable silences the shooters, ours too, and shields all in it from ours outside (Adrien 22/12),
          // defences like units (23/12).
          const shoots = (f: Entity) => arms(w.weapon(f)) && !isMelee(w.weapon(f)!.second ?? w.weapon(f)!); // (the Golem fights units with its fists)
          // Defences silenced with that spot, theirs less ours.
          const guns = (f: Entity) => around([...w.entities.values()].filter((b) => b.def.kind === 'building' && b.hp > 0 && b.buildLeft === 0 && shoots(b) && (b.owner === this.player || (w.hostile(b.owner, this.player) && w.sees(this.player, b)))), f.x, f.y, radius).reduce((n, b) => n + (b.owner === this.player ? -1 : 1), 0);
          const pool = inReach.filter((f) => !flies(f) && (name !== 'lumiereardente' || !(f.def as UnitDef).mechanical) && (name !== 'tempete' || shoots(f)));
          // The Pluie de feu burns its own side too: not where as many of ours stand.
          const best = pool.map((f) => [f, around(pool, f.x, f.y, radius).length - (name === 'pluiedefeu' ? 2 * around(army, f.x, f.y, radius).length : name === 'tempete' ? around(army, f.x, f.y, radius).filter(shoots).length - guns(f) : 0)] as const).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)[0];
          if (best && best[1] >= CROWD[name]) cmd = at(u, name, best[0]);
        } else if (name === 'jetdesable') {
          // The toughest enemy machine in reach.
          const pick = inReach.filter((f) => (f.def as UnitDef).mechanical && f.pace === 0).sort((a, b) => b.hp + b.shield - (a.hp + a.shield) || a.id - b.id)[0];
          if (pick) cmd = at(u, name, pick);
        } else if (name === 'deflagration' || name === 'chocmental' || name === 'foudre') {
          // The toughest enemy in reach (for the stun, a caster first).
          // Odin's Foudre holds all round the one it hurts (Adrien 25/12): where the most it holds stand first (no god nor structure).
          const held = (f: Entity) => (name === 'foudre' ? around(inReach, f.x, f.y, radius).filter((o) => FOUDRE_HOLDS.includes(clsOf(o))).length : 0);
          const pick = inReach.filter((f) => !(f.def as UnitDef).worker).sort((a, b) => held(b) - held(a) || Number(name === 'chocmental' && !!abilitiesOf(b.def as UnitDef).length) - Number(name === 'chocmental' && !!abilitiesOf(a.def as UnitDef).length) || b.hp + b.shield - (a.hp + a.shield) || a.id - b.id)[0];
          if (pick && pick.maxHp + pick.maxShield >= 100) cmd = at(u, name, pick);
        } else if (name === 'regenerant') {
          // One ally (équilibreur 01/12): the worst hurt.
          // Under 30 % and hit in the last 2 s: it leaves its target at 1 hp after 7 s (Fable 02/12).
          const best = allies.filter((a) => a.hp * 10 < a.maxHp * 3 && w.tick - a.lastHit < ticks(2) && a.ferveur === 0 && !flies(a) && !(a.def as UnitDef).mechanical).sort((a, b) => a.hp * b.maxHp - b.hp * a.maxHp || a.id - b.id)[0];
          if (best) cmd = at(u, name, best);
        } else if (name === 'concentration') {
          // Druide, in defence: three enemy fighters on foot coming for it in melee get a wall of energy across their way,
          // between them and it (nobody walks through for 15 s; the shots of ours go by).
          const melee = near.filter((f) => !flies(f) && !!(f.def as UnitDef).attack && isMelee((f.def as UnitDef).attack!) && !(f.def as UnitDef).worker);
          if (melee.length >= 3) {
            // Their middle seen from it: rounded as a point of the map, it came out a hair off in the opposite corner.
            const dx = idiv(melee.reduce((n, f) => n + f.x - u.x, 0), melee.length);
            const dy = idiv(melee.reduce((n, f) => n + f.y - u.y, 0), melee.length);
            const d = dist(0, 0, dx, dy);
            const gap = radius + 3 * FP / 2;
            if (d > gap) cmd = { player: this.player, kind: 'ability', ids: [u.id], name, x: u.x + Math.trunc((dx * gap) / d), y: u.y + Math.trunc((dy * gap) / d) };
          }
        } else if (name === 'renvoi' || name === 'double') {
          // The biggest ally under fire (Renvoi), or simply the biggest one in the fight (Double).
          const pick = allies.filter((a) => a !== u && a.type !== 'cadavre' && (name === 'double' ? !(a.def as UnitDef).worker && !a.inside : w.tick - a.lastHit < ticks(2))).sort((a, b) => b.maxHp + b.maxShield - (a.maxHp + a.maxShield) || a.id - b.id)[0];
          if (pick) cmd = at(u, name, pick);
        } else if (name === 'coupcirculaire') {
          if (around(near, u.x, u.y, radius + u.radius).filter((f) => !flies(f)).length >= 2) cmd = self(u, name);
        } else if (name === 'camouflage' || name === 'camouflagewalkyrie' || name === 'dephasage') {
          if (u.hp * 100 < u.maxHp * (name === 'dephasage' ? 35 : 50)) cmd = self(u, name);
        } else if (name === 'manteau') {
          if (around(army, u.x, u.y, radius).length >= 6 && around(near, u.x, u.y, 7 * FP).length >= 4) cmd = self(u, name);
        } else if (name === 'teleport') {
          // Porte-disques, Chimère, Dragon: shields down and hurt, they jump out of the fight, away from the enemies.
          if (u.hp + u.shield < (u.maxHp + u.maxShield) * 0.4) {
            const cx = near.reduce((s, f) => s + f.x, 0) / near.length;
            const cy = near.reduce((s, f) => s + f.y, 0) / near.length;
            const d = dist(u.x, u.y, cx, cy) || 1;
            const jump = ((ab.range ?? 0) - 1) * FP;
            const clamp = (v: number, max: number) => Math.min(Math.max(v, FP), max * FP - FP);
            const x = clamp(u.x + Math.trunc(((u.x - cx) * jump) / d), w.map.width);
            const y = clamp(u.y + Math.trunc(((u.y - cy) * jump) / d), w.map.height);
            cmd = { player: this.player, kind: 'ability', ids: [u.id], name, x, y };
          }
        } else if (name === 'dissipation') {
          // An enemy summoned or under a boon first, else an ally held or poisoned.
          const foe = inReach.find((f) => f.ttl > 0 || f.reflect > 0 || f.war > 0 || f.invuln > 0);
          const friend = foe ? undefined : allies.find((a) => a.held > ticks(1) || a.poison > 0);
          if (foe ?? friend) cmd = at(u, name, (foe ?? friend)!);
        } else if (name === 'soumission') {
          // The toughest enemy soldier in reach that can change side.
          const pick = inReach.filter((f) => !(f.def as UnitDef).worker && !(f.def as UnitDef).unique && f.charm === 0).sort((a, b) => b.maxHp - a.maxHp || a.id - b.id)[0];
          if (pick && pick.maxHp >= 150) cmd = at(u, name, pick);
        } else if (name === 'voile') {
          if (this.engaged(u) !== undefined && around(army, u.x, u.y, radius).filter(veils).length >= 5) cmd = self(u, name);
        } else if (name === 'rayonmort') {
          // Aimed by the player since Adrien 20/12: at the nearest in reach, the chain going on from there.
          const first = inReach.filter((f) => f.def.kind === 'unit').sort((p, q) => dist(p.x, p.y, u.x, u.y) - dist(q.x, q.y, u.x, u.y) || p.id - q.id)[0];
          if (first && around(near, u.x, u.y, (u.def as UnitDef).sight * FP).length >= 4) cmd = at(u, name, first);
        } else if (name === 'nuee') {
          if (around(near, u.x, u.y, radius + u.radius).length >= 2) cmd = self(u, name);
        } else if (name === 'statue') {
          // To stone while hurt under fire (15 s, it comes back by itself: Adrien 06/12).
          if (u.statue === 0 && u.hp * 2 < u.maxHp && w.tick - u.lastHit < ticks(2)) cmd = self(u, name);
        } else if (name === 'cridegueurre' || name === 'levee') {
          if (this.engaged(u) !== undefined && around(army, u.x, u.y, radius).length >= 4) cmd = self(u, name);
        } else if (name === 'soinsdivins') {
          // The other god of the army who misses the most, once the whole of it serves (Adrien 20/12).
          const best = allies.filter((a) => a !== u && isGod(a.def) && a.maxHp - a.hp >= ab.damage!).sort((a, b) => b.maxHp - b.hp - (a.maxHp - a.hp) || a.id - b.id)[0];
          if (best) cmd = at(u, name, best);
        } else if (name === 'resurrection') {
          const fallen = w.corpses.filter((c) => c.owner === this.player && w.tick - c.tick < ticks(ab.duration) && dist(c.x, c.y, u.x, u.y) <= toFp(ab.range!)).length;
          if (fallen >= Math.min(2, ab.max ?? 1)) cmd = self(u, name);
        } else if (name === 'courroux') {
          const d = this.engaged(u);
          if (d !== undefined && d < 3 * FP) cmd = self(u, name);
        } else if (name === 'enfouissement') {
          // Créature: badly hurt in a fight, it burrows (unseen, it bursts out when an enemy comes by).
          if (!u.burrowed && u.hp * 10 < u.maxHp * 4) cmd = self(u, name);
        } else if (name === 'teleportgroupe') {
          // Voyageur: three of ours around badly hurt, the group goes home.
          const home = this.homeOf();
          if (home && allies.filter((a) => a.hp + a.shield < (a.maxHp + a.maxShield) / 2).length >= 3 && w.teleportArrivals(u, name, home.x, home.y, true)) cmd = at(u, name, home);
        } else if (name === 'napalm') {
          // The toughest enemy vehicle in reach, else a badly hurt one of ours (repaired).
          const pick = inReach.filter((f) => (f.def as UnitDef).mechanical).sort((a, b) => b.hp + b.shield - (a.hp + a.shield) || a.id - b.id)[0] ?? allies.find((a) => (a.def as UnitDef).mechanical && a.hp * 2 < a.maxHp);
          if (pick) cmd = at(u, name, pick);
        } else if (name === 'gel') {
          // Accumulateur: the enemy building in reach that shoots, or else that trains.
          const pick = [...w.entities.values()]
            .filter((b) => b.def.kind === 'building' && b.hp > 0 && !b.frozen && w.hostile(b.owner, this.player) && w.sees(this.player, b) && ((b.def as BuildingDef).attack || b.queue.length) && dist(b.x, b.y, u.x, u.y) <= reach + halfOf(b.def as BuildingDef) * FP)
            .sort((a, b) => Number(!!(b.def as BuildingDef).attack) - Number(!!(a.def as BuildingDef).attack) || a.id - b.id)[0];
          if (pick) cmd = at(u, name, pick);
        } else if (name === 'cone') {
          // Five of ours around under fire: none of them hurt a while.
          if (around(army, u.x, u.y, radius).filter((a) => w.tick - a.lastHit < ticks(2)).length >= 5) cmd = self(u, name);
        } else if (name === 'gravite') {
          // Six enemies close by (the Accumulateur has no weapon: never 'engaged' in a fight of its own).
          if (around(near, u.x, u.y, 7 * FP).length >= 6) cmd = self(u, name);
        } else if (name === 'acidedissolvant') {
          // It goes on by itself till an order or the energy's end (Adrien's mail of 29/12): not cast over itself.
          if (u.acid) continue;
          // The enemy building in reach with the most hit points left.
          const pick = [...w.entities.values()]
            .filter((b) => b.def.kind === 'building' && b.hp > 0 && w.hostile(b.owner, this.player) && w.sees(this.player, b) && dist(b.x, b.y, u.x, u.y) <= reach + halfOf(b.def as BuildingDef) * FP)
            .sort((a, b) => b.hp - a.hp || a.id - b.id)[0];
          if (pick) cmd = at(u, name, pick);
        } else if (name === 'explosioncuve') {
          // Blown up in the thick of the enemy, few of ours around; or dying with enemies at hand.
          const r = radius + u.radius;
          const hit = around(near, u.x, u.y, r).filter((f) => !flies(f)).length;
          const ours = around(army, u.x, u.y, r).filter((a) => a !== u && !flies(a)).length;
          if ((hit >= 5 && ours * 2 <= hit) || (u.hp * 4 < u.maxHp && hit >= 2 && ours < hit)) cmd = self(u, name);
        } else if (name === 'gazeuphorisants') {
          // It would end its Acide (756).
          if (u.acid) continue;
          // On the thickest group of our living soldiers in a fight.
          const fighting = allies.filter((a) => !(a.def as UnitDef).mechanical && this.engaged(a) !== undefined);
          const best = fighting.map((a) => [a, around(fighting, a.x, a.y, radius).length] as const).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)[0];
          if (best && best[1] >= 4) cmd = at(u, name, best[0]);
        } else if (name === 'reanimation') {
          // A fresh corpse in reach rises to fight for us.
          const c = w.corpses.filter((c) => dist(c.x, c.y, u.x, u.y) <= reach).sort((a, b) => b.tick - a.tick)[0];
          if (c) cmd = { player: this.player, kind: 'ability', ids: [u.id], name, x: c.x, y: c.y };
        } else if (name === 'festin') {
          // Équilibreur 05/12: an enemy light infantryman in reach, when hurt, devoured.
          const c = u.hp * 10 < u.maxHp * 7 ? near.filter((f) => edible(f) && dist(f.x, f.y, u.x, u.y) <= reach).sort((a, b) => dist(a.x, a.y, u.x, u.y) - dist(b.x, b.y, u.x, u.y) || a.id - b.id)[0] : undefined;
          if (c) cmd = { player: this.player, kind: 'ability', ids: [u.id], name, x: c.x, y: c.y, target: c.id };
        } else if (name === 'minealchimique') {
          // Bourdon (équilibreur 05/12): its bomb on enemy walkers under it, three of them or two workers, few of ours
          // there; else over the nearest crowd of them within 7 tiles, ahead of the enemy army, to drop it there.
          const price = BALANCE.rules.upgrades.minealchimiquePrice;
          const bank = w.players[this.player];
          // One mine a think: the bank is checked live, not in the turn's budget.
          if (bank.minerals < price.minerals || bank.energy < price.energy || out.some((c) => c.kind === 'ability' && c.name === name)) continue;
          const r = radius + u.radius;
          const walkers = near.filter((f) => !flies(f));
          const under = around(walkers, u.x, u.y, r);
          const ours = around(army, u.x, u.y, r).filter((a) => !flies(a)).length;
          if ((under.length >= 3 || under.filter((f) => (f.def as UnitDef).worker).length >= 2) && ours * 2 <= under.length) cmd = self(u, name);
          else {
            const crowd = around(walkers, u.x, u.y, 7 * FP).filter((f) => around(walkers, f.x, f.y, r).length >= 3 && around(army, f.x, f.y, r).filter((a) => !flies(a)).length === 0).sort((a, b) => dist(a.x, a.y, u.x, u.y) - dist(b.x, b.y, u.x, u.y) || a.id - b.id)[0];
            if (crowd && dist(crowd.x, crowd.y, u.x, u.y) > FP && !(u.order?.kind === 'move' && dist(u.order.x, u.order.y, crowd.x, crowd.y) < 2 * FP)) cmd = { player: this.player, kind: 'move', ids: [u.id], x: crowd.x, y: crowd.y };
          }
        } else if (name === 'posermine') {
          // Pégase on the ground: a mine under it when enemy walkers come close.
          if (!u.airborne && u.charges > 0 && around(near, u.x, u.y, 6 * FP).filter((f) => !flies(f)).length >= 2) cmd = self(u, name);
        } else if (name === 'tirobus') {
          // Baliste (Adrien 20/12): the shell on the thickest crowd of three enemies or more, never nearer than its least
          // range, and none of ours within its zone or a tile and a half of it (it strikes them too, 1.5 s later).
          const [lo, hi] = [toFp(ab.min ?? 0) + radius, toFp(ab.range ?? 0)];
          const pool = foes.filter((f) => !f.inside && dist(f.x, f.y, u.x, u.y) >= lo && dist(f.x, f.y, u.x, u.y) <= hi);
          const best = pool.map((f) => [f, around(pool, f.x, f.y, radius).length] as const).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)[0];
          if (best && best[1] >= 3 && !around(army, best[0].x, best[0].y, radius + (3 * FP) / 2).length) cmd = at(u, name, best[0]);
        } else if (name === 'zoneprotection') {
          // Transporteur (Adrien 20/12): its dome over a fight, three of ours at least in it.
          if (!u.dome && near.length >= 2 && around(army, u.x, u.y, radius).length >= 3) cmd = self(u, name);
        } else if (name === 'posedrone') {
          // Transporteur: a Drone de protection set down two tiles toward the nearest enemy, three of ours fighting there,
          // with 75 minerals to spare above a worker's price.
          const foe = near.slice().sort((a, b) => dist(a.x, a.y, u.x, u.y) - dist(b.x, b.y, u.x, u.y) || a.id - b.id)[0];
          const spare = w.players[this.player].minerals >= (ab.minerals ?? 0) + (DEFS[this.faction.worker] as UnitDef).cost.minerals;
          if (foe && spare && around(army, u.x, u.y, 6 * FP).length >= 3) {
            const d = Math.max(dist(foe.x, foe.y, u.x, u.y), 1);
            const k = Math.min(1, (2 * FP) / d);
            cmd = { player: this.player, kind: 'ability', ids: [u.id], name, x: u.x + Math.trunc((foe.x - u.x) * k), y: u.y + Math.trunc((foe.y - u.y) * k) };
          }
        } else if (name === 'boosttransport') {
          // Transporteur: away at 3.8, over the crowd, once badly hurt under fire.
          if (!u.boost && (u.hp + u.shield) * 10 < (u.maxHp + u.maxShield) * 4 && w.tick - u.lastHit < ticks(2)) cmd = self(u, name);
        } else if (name === 'decollage') {
          // Pégase: up against flyers only, down again once none is left.
          const air = near.some((f) => flies(f));
          const ground = near.some((f) => !flies(f));
          if (!this.hunting.has(u.id) && !this.homing.has(u.id) && (u.airborne ? !air : air && !ground)) cmd = self(u, name);
        }
        if (cmd && (cmd.kind !== 'ability' || name === 'teleportgroupe' || !w.hushed(u, ab, name, cmd.x, cmd.y))) {
          out.push(cmd);
          break;
        }
      }
    }
    return out;
  }

  /**
   * Isdaris, the Porte temporelle (Adrien 20/12): with the Couloir temporel and two Observateurs, one opens a gate at
   * the rally point and stays there, the other one where the wave fights, far from home. Both open, the soldiers
   * waiting at home go in by the first (one hold of 8 for all the gates) and come out by the second, into the wave.
   */
  private gates(ctx: Turn): void {
    const { w, army, mine, home, rally } = ctx;
    const spies = army.filter((u) => abilitiesOf(u.def as UnitDef).includes('couloir'));
    if (this.faction !== FACTIONS.isdaris || this.easy || w.needs(this.player, ABILITIES.couloir.research) || spies.length < 2) {
      this.gateKeeper = undefined;
      // Any still in the hold out by a gate standing.
      const gate = this.faction === FACTIONS.isdaris && mine.some((u) => u.inside && w.entities.get(u.inside)?.type === 'portetemporelle') ? mine.find((b) => b.type === 'portetemporelle' && b.buildLeft === 0) : undefined;
      if (gate && w.tick - this.holdOutAsked >= ticks(5)) {
        ctx.out.push({ player: this.player, kind: 'unload', ids: [gate.id] });
        this.holdOutAsked = w.tick;
      }
      return;
    }
    // The one at home kept while it lives; else the one nearest the rally point holding no gate out with a wave.
    let keeper = spies.find((u) => u.id === this.gateKeeper);
    if (!keeper) {
      keeper = spies.filter((u) => !u.gate || dist(u.x, u.y, rally.x, rally.y) < 8 * FP).sort((a, b) => dist(a.x, a.y, rally.x, rally.y) - dist(b.x, b.y, rally.x, rally.y) || a.id - b.id)[0];
      if (!keeper) return;
      this.gateKeeper = keeper.id;
    }
    this.wave.delete(keeper.id);
    const front = spies.find((u) => u !== keeper && this.wave.has(u.id));
    const gateOf = (u: Entity | undefined) => (u?.gate ? w.entities.get(u.gate) : undefined);
    const price = (DEFS.portetemporelle as BuildingDef).cost;
    // Its price and the Observateur's energy, one asked for at a time (a refused spot is tried again 10 s later).
    const open = (u: Entity) => {
      if (ctx.minerals < price.minerals || ctx.energy < price.energy || u.mana < toFp(ABILITIES.couloir.mana ?? 0) || w.tick - (this.gateAsked.get(u.id) ?? -1e9) < ticks(10)) return;
      // The nearest ground in its reach where the gate stands (on the Observateur's own tile it may not).
      const size = (DEFS.portetemporelle as BuildingDef).size;
      const reach = Math.max(0, (ABILITIES.couloir.range ?? 0) - 1);
      const [ux, uy] = [Math.floor(u.x / FP), Math.floor(u.y / FP)];
      let at: [number, number] | undefined;
      for (let r = 0; r <= reach && !at; r++)
        for (let dy = -r; dy <= r && !at; dy++)
          for (let dx = -r; dx <= r && !at; dx++)
            if (Math.max(Math.abs(dx), Math.abs(dy)) === r && w.canPlace('portetemporelle', ux + dx - (size >> 1), uy + dy - (size >> 1), this.player)) at = [ux + dx, uy + dy];
      if (!at) return;
      ctx.out.push({ player: this.player, kind: 'ability', ids: [u.id], name: 'couloir', x: at[0] * FP + FP / 2, y: at[1] * FP + FP / 2 });
      ctx.minerals -= price.minerals;
      ctx.energy -= price.energy;
      this.gateAsked.set(u.id, w.tick);
    };
    const homeGate = gateOf(keeper);
    if (!homeGate) {
      if (dist(keeper.x, keeper.y, rally.x, rally.y) > 3 * FP) {
        if (!(keeper.order?.kind === 'move' && dist(keeper.order.x, keeper.order.y, rally.x, rally.y) < FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [keeper.id], x: rally.x, y: rally.y });
      } else open(keeper);
    }
    const frontGate = gateOf(front);
    // In the hold with no front gate standing (its Observateur fallen or gone back): out at home (review 21/12).
    const aboard = mine.filter((u) => u.inside && w.entities.get(u.inside)?.type === 'portetemporelle');
    if (aboard.length && !(frontGate && frontGate.buildLeft === 0) && homeGate && homeGate.buildLeft === 0) {
      if (w.tick - this.holdOutAsked >= ticks(5)) {
        ctx.out.push({ player: this.player, kind: 'unload', ids: [homeGate.id] });
        this.holdOutAsked = w.tick;
      }
      return;
    }
    // Far from home, with the wave's armed front round it.
    if (!frontGate && front && dist(front.x, front.y, home.x, home.y) > 25 * FP && army.filter((o) => this.wave.has(o.id) && !!w.fightsWith(o) && dist(o.x, o.y, front.x, front.y) < 10 * FP).length >= 3) open(front);
    if (!homeGate || !frontGate) return;
    if (homeGate.buildLeft > 0 || frontGate.buildLeft > 0) return;
    // In the hold: out by the gate with the wave, and into the wave.
    if (aboard.length) {
      ctx.out.push({ player: this.player, kind: 'unload', ids: [frontGate.id] });
      for (const u of aboard) this.wave.add(u.id);
      return;
    }
    if (this.homeThreat) return;
    // Soldiers by the home gate (waiting there, or just off with the wave), as many as the hold takes.
    let room = w.room(homeGate) - w.load(homeGate);
    const go: number[] = [];
    for (const u of army.filter((o) => o !== keeper && o !== front && !!w.fightsWith(o) && o.order?.kind !== 'enter' && dist(o.x, o.y, homeGate.x, homeGate.y) < 8 * FP && w.boards(o, homeGate)).sort((a, b) => a.id - b.id)) {
      const sup = (u.def as UnitDef).supply;
      if (sup > room) continue;
      room -= sup;
      go.push(u.id);
    }
    if (go.length >= 2) ctx.out.push({ player: this.player, kind: 'smart', ids: go, x: homeGate.x, y: homeGate.y, target: homeGate.id });
  }

  /**
   * Focus fire (hard AI): a soldier already fighting switches to the enemy in its reach closest to death, when that
   * one is much weaker than its current target.
   */
  private focus(wave: Entity[]): Command[] {
    const w = this.world;
    const picks = new Map<number, number[]>();
    for (const u of wave) {
      const a = w.fightsWith(u);
      const o = u.order;
      const current = o?.kind === 'attack' || o?.kind === 'attackMove' ? w.entities.get(o.target) : undefined;
      if (!a || !current || current.def.kind !== 'unit') continue;
      const reach = (a.range + 0.5) * FP + u.radius;
      let best = current;
      for (const e of w.entities.values()) {
        if (e.def.kind !== 'unit' || e.hp <= 0 || e.inside || !w.hostile(e.owner, this.player) || !reaches(a, flies(e)) || !w.sees(this.player, e) || !w.faces(u, e) || w.sanded(u, e, against(a, e))) continue;
        if (dist(e.x, e.y, u.x, u.y) - e.radius > reach) continue;
        if (e.hp + e.shield < best.hp + best.shield || (e.hp + e.shield === best.hp + best.shield && e.id < best.id)) best = e;
      }
      if (best !== current && (best.hp + best.shield) * 10 < (current.hp + current.shield) * 6) picks.set(best.id, [...(picks.get(best.id) ?? []), u.id]);
    }
    return [...picks].map(([target, ids]) => {
      const t = w.entities.get(target)!;
      return { player: this.player, kind: 'attack', ids, x: t.x, y: t.y, target };
    });
  }

  /** Distance to the enemy the unit is fighting, if it is close. */
  private engaged(u: Entity): number | undefined {
    const o = u.order;
    const t = o && (o.kind === 'attack' || o.kind === 'attackMove') ? this.world.entities.get(o.target) : undefined;
    const d = t && t.def.kind === 'unit' ? dist(u.x, u.y, t.x, t.y) : undefined;
    return d !== undefined && d < 7 * FP ? d : undefined;
  }

  /** No council left: throw everything at the enemy. */
  /**
   * The game is lost and we give up rather than wait for the enemy to raze a dead town: for 20 seconds, no unit
   * but workers (and Gaïa, who comes back), nothing being trained, not enough to pay for any of our units, a worker
   * included, and no income (minerals, or energy a Marché could sell, never went up).
   */
  private lost(mine: Entity[]): boolean {
    const w = this.world;
    const p = w.players[this.player];
    const f = this.faction;
    const market = mine.some((e) => e.type === 'marche' && e.buildLeft === 0);
    // Paid, and with something to train it (a lone Pod and 150 minerals: no drone nor Plate-forme could come, and the
    // AI sat idle to the time limit), or an add-on the bank pays that would.
    // A Marché's sale at its real rate (minerals and energy added one for one, the side never resigned for a unit no
    // sale could pay).
    const pays = (c: { minerals: number; energy: number }) => p.energy >= c.energy && p.minerals + (market ? this.sale(p.energy, c.energy) : 0) >= c.minerals;
    // Finished, or a site rising by itself (a Z Intelligence its last drone went into, an Obélisque, a Porte).
    const ready = mine.filter((e) => e.buildLeft === 0 || (e.def as BuildingDef).absorbs || (e.def as BuildingDef).warp);
    // A Dieux god summons units too, and the Porte the gods.
    const trainable = (t: string) => ready.some((e) => (e.type === f.workerFrom && t === f.worker) || (e.def.kind === 'unit' && !!(e.def as UnitDef).trains?.includes(t))) || ready.some((b) => b.def.kind === 'building' && ((b.def as BuildingDef).trains?.includes(t) || (b.def as BuildingDef).addons?.some((a) => pays((DEFS[a] as BuildingDef).cost) && (DEFS[a] as BuildingDef).trains?.includes(t) && w.addonsOf(b) < BALANCE.rules.z.podAddons && !!w.addonSpot(b, a))));
    // With room for it in supply (a Plate-forme alone gives none).
    const sup = queuedSupply(w, this.player);
    const cannotPay = [f.worker, ...f.army.map(([t]) => t), ...(f.gods ?? [])].every((t) => !(pays((DEFS[t] as UnitDef).cost) && trainable(t) && sup.max - sup.used >= w.supplyOf(this.player, t)));
    const beaten =
      cannotPay &&
      // A headquarters' site rising (by itself or with a worker left to raise it) is hope too: the economy restarts once
      // it stands.
      // An armed unit (an Espion alone does nothing a last stand could order).
      !mine.some((e) => (e.def.kind === 'unit' && !(e.def as UnitDef).worker && e.type !== f.builder && !!w.fightsWith(e)) || (e.def.kind !== 'resource' && e.queue.length > 0 && !e.stalled) || (kin(e, f.hq) && e.buildLeft > 0 && (!!(e.def as BuildingDef).absorbs || !!(e.def as BuildingDef).warp || mine.some((u) => u.type === f.worker))));
    const h = this.hopeless;
    if (!beaten) this.hopeless = null;
    else if (!h || p.minerals > h.minerals || (market && p.energy > h.energy)) this.hopeless = { since: w.tick, minerals: p.minerals, energy: p.energy };
    else if (w.tick - h.since >= ticks(20)) return true;
    return false;
  }

  /** Supply left this turn: free supply less what the units ordered this turn take (not research, morphs, add-ons). */
  private room(ctx: Turn): number {
    let used = 0;
    for (const o of ctx.out) if (o.kind === 'train' && DEFS[o.type]) used += this.world.supplyOf(this.player, o.type);
    return ctx.free - used;
  }

  /** Our headquarters, any. */
  private homeOf(): Entity | undefined {
    for (const e of this.world.entities.values()) if (e.owner === this.player && kin(e, this.faction.hq)) return e;
    return undefined;
  }

  private lastStand(mine: Entity[]): Command[] {
    const army = mine.filter((e) => e.def.kind === 'unit' && !e.order && !e.acid);
    // A Conseil Itinérant keeps its side in the game as a building does (Adrien 30/12, Q149).
    const target = [...this.world.entities.values()].find((e) => this.world.hostile(e.owner, this.player) && (e.def.kind === 'building' || e.type === 'conseilitinerant') && e.type !== 'balisecreep');
    if (!army.length || !target) return [];
    return [{ player: this.player, kind: 'attack', ids: army.map((u) => u.id), x: target.x, y: target.y }];
  }

  /**
   * Z: the weapon a socle is built with, for good: a weighted rotation through the researched ones (only those that
   * hit flyers against them); the machine gun (undefined) before any is researched.
   */
  /** Z: a weapon this socle may be built with: researched, and against flyers one that reaches them on this carrier. */
  private kitAllowed(def: UnitDef, k: string): boolean {
    const kit = WEAPONS[k];
    // The Déchiqueteur reaches flyers on a flying socle.
    return !!def.weapons?.includes(k) && !(kit.research && !this.world.level(this.player, kit.research)) && (!this.enemyAir || !kit.attack || reaches(weaponAt(k, 1, def.flying) ?? kit.attack, true));
  }

  /** Z: this socle can be paid with one of the weapons it may get (with none of them: the machine gun). */
  private kitFits(def: UnitDef, minerals: number, energy: number): boolean {
    const kits = Object.keys(KITS).filter((k) => this.kitAllowed(def, k));
    return (kits.length ? kits : [undefined]).some((k) => {
      const c = withKit(def, k);
      return c.minerals <= minerals && c.energy <= energy;
    });
  }

  /** `ordered`: an Accumulateur already ordered this turn. */
  private weaponFor(def: UnitDef, energy: number, minerals = Infinity, ordered = false): string | undefined {
    if (!def.weapons) return undefined;
    // The first socle once the Accumulateur is researched gets it: one at least, whatever the rotation says, when it
    // can be paid (forced while the energy was short, it held every Plate-forme).
    const acc = WEAPONS.accumulateur;
    const accCost = withKit(def, 'accumulateur');
    if (def.weapons.includes('accumulateur') && this.world.level(this.player, acc.research!) && accCost.energy <= energy && accCost.minerals <= minerals && !ordered && ![...this.world.entities.values()].some((e) => e.owner === this.player && (e.kit === 'accumulateur' || e.kits.includes('accumulateur')))) return 'accumulateur';
    // Two Accumulateurs at most (équilibreur 05/12: the AI made many, left without help on the battlefield).
    const accs = [...this.world.entities.values()].filter((e) => e.owner === this.player && (e.kit === 'accumulateur' || e.kits.includes('accumulateur'))).length;
    const kits = Object.entries(KITS).filter(([k]) => this.kitAllowed(def, k) && !(k === 'accumulateur' && accs >= 2));
    // Energy piling up: the weapons that spend it weigh three times as much.
    // And by how it fits the enemy's army as seen (strategy's doctrine): the Z socles all share their weapons, so the
    // table of counters, which weighs unit types, never bent the Z army at all; it weighs their weapons instead.
    const weighted = kits.map(([k, wgt]): [string, number] => [k, Math.max(1, Math.round((energy >= 300 && WEAPONS[k].cost.energy > 0 ? wgt * 3 : wgt) * (this.doctrine === LEGACY ? 1 : this.kitFit(k, def.flying))))]);
    const total = weighted.reduce((n, [, wgt]) => n + wgt, 0);
    let k = this.trained % Math.max(1, total);
    return weighted.find(([, wgt]) => (k -= wgt) < 0)?.[0];
  }

  /**
   * How a Z weapon fits the enemy's army seen (scout): its damage to the classes seen over its best, doubled at most;
   * three times as much against an army mostly of flyers if it reaches them, a third if not. 1 with nothing seen.
   */
  private kitFit(k: string, aloft?: boolean): number {
    const a = weaponAt(k, 1, aloft);
    let total = 0;
    let air = 0;
    let fit = 0;
    for (const [t, n] of this.seen) {
      const d = DEFS[t] as UnitDef | undefined;
      if (!d || d.kind !== 'unit' || d.worker) continue;
      total += n;
      if (d.flying) air += n;
      if (a?.vs) fit += n * (a.vs[CLASSES.indexOf(d.cls ?? 'BL')] ?? a.damage);
    }
    if (!total || !a) return 1;
    if (air * 3 >= total) return 1 + confidence(this.seen) * ((reaches(a, true) ? 3 : 1 / 3) - 1);
    // Bent as far as the read is sure (strategy.ts, confidence): a socle or two seen do not turn every weapon.
    return 1 + confidence(this.seen) * ((a.vs ? (2 * fit) / total / Math.max(1, ...a.vs) : 1) - 1);
  }

  /** `at`: the building that will train it, whose own Isdaris extensions count (a Druide needs the Laboratoire there). */
  /** `shareEnergy`: the energy for a Phalangiste or Belluaire due for its share (above the tech's reserve only). */
  private nextUnit(energy: number, own: Entity[], minerals: number, at?: Entity, room = Infinity, shareEnergy = energy): string {
    if (this.faction !== FACTIONS.humains) {
      // Weighted rotation through the faction's army; energy-hungry units only when affordable, a few invisible ones at most.
      const cloaked = own.filter((u) => (u.def as UnitDef).cloaked).length;
      const sneak = this.armyList.find(([t]) => (DEFS[t] as UnitDef).cloaked && (DEFS[t] as UnitDef).cost.energy <= energy && (DEFS[t] as UnitDef).cost.minerals <= minerals && !this.world.lacks(this.player, t, undefined, at));
      if (sneak && cloaked < MAX_CLOAKED) return sneak[0];
      // Against flying enemies, only what can shoot them.
      // Only what fits in supply: a 4-supply Octopode with 2 left was picked again every turn, and nothing came.
      // A strategy's army with fewer than two types that can come yet (Octopodes and Mastodontes before their buildings):
      // the camp's usual units too, so the rotation can move on past one whose weapon cannot be paid.
      const ready = this.armyList.filter(([t]) => !this.world.lacks(this.player, t, undefined, at)).length;
      // Likewise with no income and none of the strategy's units within the bank, as `affordable` judges the last units
      // (Artillerie with 130 minerals: its socles out of reach, the drone de combat at 115 never came, the last soldiers waited).
      const usual = () => [...this.armyList, ...this.faction.army.filter(([t]) => !this.armyList.some(([u]) => u === t))];
      const pays = ([t]: [string, number]) => (DEFS[t] as UnitDef).cost.minerals <= minerals && (DEFS[t] as UnitDef).cost.energy <= energy && !this.world.lacks(this.player, t, undefined, at);
      const dry = this.world.tick - this.lastIncome >= ticks(60) && !this.armyList.some(pays) ? usual().filter(pays) : [];
      const list = dry.length ? dry : ready >= 2 ? this.armyList : usual();
      const has = (t: string) => (DEFS[t] as UnitDef).cost.energy <= energy;
      const fits = list.filter(([t]) => has(t) && !(DEFS[t] as UnitDef).cloaked && !this.world.lacks(this.player, t, undefined, at) && (DEFS[t] as UnitDef).supply <= room);
      const affordable = fits.length ? fits : list.filter(([t]) => has(t) && !(DEFS[t] as UnitDef).cloaked && !this.world.lacks(this.player, t, undefined, at));
      const antiAir = affordable.filter(([t]) => arms((DEFS[t] as UnitDef).attack) && reaches((DEFS[t] as UnitDef).attack!, true));
      // Each weighed by the damage it does to the enemy's army, by class (fiches 2010): an Isdaris Créature does 18
      // to infantry, 6 to Z socles, so against the Z the Archers (29 to machines) take its share.
      // Anti-air only while it can be paid, or minerals still come in to pay it (an Archer at 150 picked for ever with
      // 100 left, and the Créature at 70 never came).
      const airPay = antiAir.some(([t]) => (DEFS[t] as UnitDef).cost.minerals <= minerals) || this.world.tick - this.lastIncome < ticks(60);
      const army = (this.enemyAir && antiAir.length && airPay ? antiAir : affordable).map(([t, wgt]) => [t, Math.max(1, Math.round(wgt * 4 * this.fit(t)))] as [string, number]);
      // Energy piling up: spend it on the unit that needs the most, rather than on more cheap ones; one whose minerals
      // are there (an Octopode at 675 picked with 200 in the bank held every Plate-forme while a drone de combat could come).
      // A socle with a weapon it may get, minerals and energy (the Laser put an Hexapode out of reach every turn).
      const rich = army.filter(([t]) => this.kitFits(DEFS[t] as UnitDef, minerals, energy));
      if (energy >= 300 && rich.length) return rich.reduce((a, b) => ((DEFS[b[0]] as UnitDef).cost.energy > (DEFS[a[0]] as UnitDef).cost.energy ? b : a))[0];
      const total = army.reduce((n, [, wgt]) => n + wgt, 0);
      let k = this.trained % total;
      for (const [t, wgt] of army) {
        if (k < wgt) return t;
        k -= wgt;
      }
      return army[0][0];
    }
    // Phalangistes (grenades, long range) once a Forge stands, one in five.
    // (One in five trained, they never came: the energy was seldom there on that turn. Now a sixth of the army each.)
    // Each share bent by the read of the enemy (strategy.ts, fitSeen), as far as it is sure, against the Auxiliaire's:
    // Phalangistes against machines, Belluaires against infantry, more Légionnaires against infantry (up to twice).
    // Never fewer than usual: shares bent down too (½ to 2) cost the Humans 7 wins in 96 against the 0.9.147 AI.
    // Blindés: Phalangistes, Soigneurs on schedule, Auxiliaires only to man the Fortins.
    if (this.strategy.id === 'blindes' && !this.enemyAir) {
      const healers = own.filter((u) => (u.def as UnitDef).heal).length;
      if (energy >= 100 && minerals >= (DEFS.soigneur as UnitDef).cost.minerals && healers * 4 < own.length && !this.world.lacks(this.player, 'soigneur', undefined, at)) return 'soigneur';
      const fortins = [...this.world.entities.values()].filter((b) => b.owner === this.player && b.type === 'fortin').length;
      const aux = own.filter((u) => u.type === 'auxiliaire').length + [...this.world.entities.values()].filter((u) => u.owner === this.player && u.type === 'auxiliaire' && u.inside).length;
      if (aux < FORTIN_CREW * Math.max(1, fortins) || this.world.lacks(this.player, 'phalangiste', undefined, at)) return 'auxiliaire';
      return 'phalangiste';
    }
    const c = confidence(this.seen);
    const base = Math.max(0.05, fitSeen('auxiliaire', this.seen));
    const bend = (t: string) => Math.min(2, Math.max(1, 1 + c * (fitSeen(t, this.seen) / base - 1)));
    const share = (t: string) => own.filter((u) => u.type === t).length * 6 < own.length * bend(t);
    if (shareEnergy >= 150 && minerals >= 225 && share('phalangiste') && !this.enemyAir && !this.world.lacks(this.player, 'phalangiste', undefined, at)) return 'phalangiste';
    // Belluaires (halberd riders, against infantry) once a Créaturium stands: a share of the army against masses of
    // Créatures, Nains or Légionnaires only, else two packs of hunters (équilibreur 05/12, HUNTERS).
    if (shareEnergy >= 175 && minerals >= 200 && (this.massBio() ? share('belluaire') : own.filter((u) => u.type === 'belluaire').length < BELLUAIRES) && !this.enemyAir && !this.world.lacks(this.player, 'belluaire', undefined, at)) return 'belluaire';
    // Healers on schedule, or to burn spare energy, but never more than a third of the army.
    const healers = own.filter((u) => (u.def as UnitDef).heal).length;
    // With its minerals there: chosen for the energy alone, it held the last Caserne for good.
    if (energy >= 100 && minerals >= (DEFS.soigneur as UnitDef).cost.minerals && healers * 3 < own.length + 1 && (energy >= 300 || this.trained % this.plan.healerEvery === this.plan.healerEvery - 1)) return 'soigneur';
    // Deterministic mix of légionnaires among auxiliaires.
    const legion = Math.min(0.6, this.plan.legionShare * bend('legionnaire'));
    return !this.enemyAir && (this.trained * legion) % 1 >= 1 - legion ? 'legionnaire' : 'auxiliaire';
  }

  /**
   * How well a unit's weapon fits the enemy: its mean damage against the classes of the enemy factions' armies (as
   * the AI builds them, ai.army), over its best damage; 1 for a weapon without classes.
   */
  private fit(type: string): number {
    // An unarmed unit's reach (Prêtresse, équilibreur 05/12): no weapon, its vs all 0 made it 0 / 0.
    const a = (DEFS[type] as UnitDef).attack;
    const vs = arms(a) ? a.vs : undefined;
    if (!vs) return 1;
    let sum = 0;
    let n = 0;
    for (const o of this.world.players) {
      if (!this.world.hostile(o.id, this.player)) continue;
      for (const [t, wgt] of Object.entries((BALANCE.ai.army as Record<string, Record<string, number>>)[o.faction] ?? {})) {
        sum += wgt * vs[CLASSES.indexOf((DEFS[t] as UnitDef).cls ?? 'BL')];
        n += wgt;
      }
    }
    return n ? sum / n / Math.max(...vs) : 1;
  }

  /**
   * Where a worker can be trained this turn, if anywhere: the least busy headquarters (or the Dieux's Gaïa) with an
   * empty queue, room in supply, the base standing. Z: the Intelligence centrale turns into the Intelligence suprême
   * only with an empty queue, so no drone then.
   */
  private workerHome(ctx: Turn): Entity | undefined {
    const { f, mine, home, buildings, free, holdSupreme } = ctx;
    const council = buildings.filter((b) => kin(b, f.hq) && b.buildLeft === 0).sort((a, b) => a.queue.length - b.queue.length)[0] ?? home;
    const at = f.workerFrom ? mine.find((e) => e.type === f.workerFrom) : council;
    if (!at || at.queue.length || at.buildLeft || free <= 0 || (holdSupreme && at.type === f.hq)) return undefined;
    // Not a building that trains no worker (a Pod standing in for a lost headquarters), nor a worker standing in for one.
    if (at.def.kind === 'building' ? !(at.def as BuildingDef).trains?.includes(f.worker) : at.type !== f.workerFrom) return undefined;
    return at;
  }

  /**
   * Dieux: Gaïa up a level once their first expansion stands, her esprits trained twice as fast (Adrien, Q22, 19/12:
   * « Expansion prime avec les Dieux. En revanche il faut monter Gaia d'un niveau après la première expansion pour
   * produire les esprits plus rapidement »). Its price comes first, kept from every other spending while minerals come
   * in and the base is not raided.
   */
  private gaiaLevel(ctx: Turn): void {
    const { w, f } = ctx;
    if (f !== FACTIONS.dieux || this.easy || this.doctrine === LEGACY || this.gaiaLevelled) return;
    const gaia = ctx.mine.find((u) => u.type === f.builder && (u.def as UnitDef).levels && !u.illusion);
    if (!gaia || gaia.lvl > 1) {
      this.gaiaLevelled ||= !!gaia;
      return;
    }
    if (gaia.queue.includes('niveau') || ctx.buildings.filter((b) => this.isBase(b) && b.buildLeft === 0).length < 2) return;
    const { cost } = w.levelOffer(gaia);
    // Her energy checked only if she costs any: repairs under way may leave the turn's energy below nothing.
    if (ctx.minerals >= cost.minerals && (cost.energy === 0 || ctx.energy >= cost.energy)) {
      ctx.out.push({ player: this.player, kind: 'train', ids: [gaia.id], type: 'niveau' });
      ctx.minerals -= cost.minerals;
      ctx.energy -= cost.energy;
    } else if (!this.danger && w.tick - this.lastIncome < ticks(60)) ctx.minerals -= Math.min(Math.max(0, ctx.minerals), cost.minerals);
  }

  /**
   * A base: a headquarters, or the Dieux' Antre (an outpost: a drop-off with its fields and its well). One definition
   * for the workers wanted, the wells, the extractors due and the fields left (an early natural taken as an Antre got
   * no Puits, no esprits of its own, and its fields counted for nothing).
   */
  private isBase(e: Entity): boolean {
    return kin(e, this.faction.hq) || (!!this.faction.outpost && e.type === this.faction.outpost);
  }

  /** A finished base stands at home: not a building standing in for a lost one, nor its site still rising. */
  private settled(home: Entity): boolean {
    return this.isBase(home) && home.buildLeft === 0;
  }

  /** Workers wanted: the plan's number per base, up to three. */
  private serfTarget(ctx: Survey): number {
    return this.plan.serfs * Math.min(3, ctx.buildings.filter((b) => this.isBase(b) && b.buildLeft === 0).length);
  }

  /** A field within the simulation's reach (12 tiles) of a finished base of ours. */
  private byBase(field: Entity, bases: Entity[]): boolean {
    return bases.some((b) => dist(b.x, b.y, field.x, field.y) < 12 * FP);
  }

  /**
   * The field a worker goes to mine: by a finished base only, the shortest by the road from the worker, not by the
   * straight line (a serf done with a Forge below the main's cliff went to the expansion's minerals, 14 tiles as the crow
   * flies against 15 for the main's, 23 by the road from its Conseil, none built there; replay of 24/11, tick 3820). The
   * road weighed for the few nearest by the straight line. No finished base: the nearest by the straight line, as before.
   * `ok` (a road out of the guns: a path search) is asked nearest first and only until enough fields pass: asked of
   * every field, it cost 470 path searches and 420 ms in one tick (Origine, an AI left with no finished base, 01/12).
   */
  private closestField(s: Entity, bases: Entity[], ok: (e: Entity) => boolean, counted = false, once = false): Entity | undefined {
    const w = this.world;
    // The same pick as before: the nearest passing, the first in the entities' order between equals (a stable sort).
    if (!bases.length) return [...w.listed().fields].sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y)).find(ok);
    const g = w.grid;
    const near: Entity[] = [];
    for (const e of [...this.fieldsBy(bases)].sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y) || a.id - b.id))
      if (ok(e) && near.push(e) === FIELDS_WEIGHED) break;
    if (near.length < 2) return near[0];
    const [sx, sy] = this.doorstep(s);
    if (once) {
      // A scout back from its tour, far off: one search toward them all, the first reached the cheapest by the road
      // (steps of 10 and 14, not the fewest tiles), of equal costs the one nearest the line to the nearest field. A
      // search each, from across the map, was six long roads in one thought (72 000 nodes, the worst ticks of a game
      // at six, backlog 152). None reached: the nearest by the line, as before.
      const w0 = g.width;
      const goals = near.map((e) => {
        const [fx, fy] = g.nearestOpen(Math.floor(e.x / FP), Math.floor(e.y / FP), -1, [sx, sy]);
        return fy * w0 + fx;
      });
      const path = g.findPathFrom([sy * w0 + sx], goals, 2 * sx + 1, 2 * sy + 1, 2 * (goals[0] % w0) + 1, 2 * Math.floor(goals[0] / w0) + 1);
      const end = path.length ? path[path.length - 1] : sy * w0 + sx;
      return (g.pathReached && near[goals.indexOf(end)]) || near[0];
    }
    let best = near[0];
    let bestD = Infinity;
    for (const e of near) {
      const [fx, fy] = g.nearestOpen(Math.floor(e.x / FP), Math.floor(e.y / FP), -1, [sx, sy]);
      const d = this.wayLength(sx, sy, fx, fy, counted);
      // The thought's roads are spent: the best of those known so far, the others not weighed. None known to lead
      // there: no pick this time (`short`) rather than a field that may be out of reach.
      if (Number.isNaN(d)) {
        if (bestD < Infinity) break;
        this.short = true;
        return undefined;
      }
      if (d < bestD) [best, bestD] = [e, d];
    }
    return best;
  }

  /**
   * The fields with minerals left by one of these finished bases, in the entities' order: the same for every worker of
   * a thought (the world does not move while the AI thinks), so listed once for it, not once a worker (backlog 152).
   * `bases`: the very list, as tend hands it to each worker in turn.
   */
  private fieldsBy(bases: Entity[]): Entity[] {
    if (this.byBases.tick !== this.world.tick || this.byBases.bases !== bases) this.byBases = { tick: this.world.tick, bases, fields: this.world.listed().fields.filter((e) => e.amount > 0 && this.byBase(e, bases)) };
    return this.byBases.fields;
  }
  /** Roads to fields this thought may still search (`counted` ones), and whether a pick was left undone for want of them. */
  private roadsLeft = 0;
  private short = false;
  /** The worker the last thought left without a field for want of roads: the next one goes on after it. */
  private waited = 0;
  private byBases: { tick: number; bases: Entity[] | null; fields: Entity[] } = { tick: -1, bases: null, fields: [] };

  /**
   * How long the road is from a tile to another, in tiles; none (it ends short: no way there) is Infinity. Kept while
   * the grid stays as it was (Grid.changes), as the roads to a building's site are (walkable): a worker standing idle
   * asked for the same roads again at every thought, and a field out of reach cost a search over its whole region each
   * time (3 ms, backlog 152). The answer is the one a new search would give.
   */
  private wayLength(sx: number, sy: number, fx: number, fy: number, counted = false): number {
    if (sx === fx && sy === fy) return 0;
    const g = this.world.grid;
    this.keepWays();
    const n = g.width * g.height;
    const key = (sy * g.width + sx) * n + fy * g.width + fx;
    let way = this.ways.get(key);
    // One kept over a change of the grid counts against the thought's searches as the search it saves would have
    // (the same roads searched, and given up, in a thought as before: only their cost is spared).
    if (!way || way.at !== g.changes) {
      if (counted && this.roadsLeft <= 0) return NaN;
      if (!way) {
        const path = g.findPath(sx, sy, fx, fy);
        // A road that ends short of the field (no way there) counts as none.
        const ok = path.length > 0 && path[path.length - 1] === fy * g.width + fx;
        way = { d: ok ? path.length : Infinity, at: g.changes, tiles: ok ? path : undefined };
        this.ways.set(key, way);
      }
      way.at = g.changes;
      if (counted) this.roadsLeft = way.d > LONG_ROAD ? 0 : this.roadsLeft - 1;
    }
    return way.d;
  }
  /**
   * The roads known still hold after the grid changed when tiles were only blocked, none on a road nor next to one
   * (a diagonal step passes between two tiles next to both its ends): the search finds the same road again, its
   * other tiles reached no sooner. A tile opened (a building gone) may give any field a shorter road: all are forgotten.
   * No road (Infinity) stays none while tiles are only blocked. Backlog 152: forgotten at every building put, the
   * roads were searched again by every AI at once, 62 % of the worst tick at six.
   */
  private keepWays(): void {
    const g = this.world.grid;
    if (this.waysAt === g.changes && this.ways.size <= 50_000) return;
    const was = this.waysGrid;
    const now = g.blocked;
    this.waysAt = g.changes;
    this.waysGrid = now.slice();
    if (!was || this.ways.size > 50_000) return this.ways.clear();
    const w = g.width;
    let near: Uint8Array | undefined;
    for (let i = 0; i < now.length; i++) {
      if ((now[i] === 0) === (was[i] === 0)) continue;
      if (now[i] === 0) return this.ways.clear();
      near ??= new Uint8Array(now.length);
      const [x, y] = [i % w, Math.floor(i / w)];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if (g.inside(x + dx, y + dy)) near[(y + dy) * w + x + dx] = 1;
    }
    if (near) for (const [key, way] of this.ways) if (way.tiles?.some((t) => near![t])) this.ways.delete(key);
  }
  private readonly ways = new Map<number, { d: number; at: number; tiles: number[] | undefined }>();
  private waysAt = -1;
  private waysGrid: Uint8Array | undefined;

  /**
   * The open tile a road from this unit or building starts from: the nearest, ties toward the map's middle, not the scan
   * order: the same road from every corner. From the tile on the middle's side too, the middle of an even-sized building
   * being on a tile's edge (rounded down, a headquarters' road left from another tile in the opposite corner).
   */
  private doorstep(e: { x: number; y: number }): [number, number] {
    const g = this.world.grid;
    return g.nearestOpen(...midward(e.x, e.y, g.width, g.height), -1, [(g.width - 1) / 2, (g.height - 1) / 2]);
  }

  private nearest(from: Entity, test: (e: Entity) => boolean): Entity | undefined {
    let best: Entity | undefined;
    let bestD = Infinity;
    for (const e of this.world.entities.values()) {
      if (!test(e)) continue;
      const d = dist(from.x, from.y, e.x, e.y);
      if (d < bestD) [best, bestD] = [e, d];
    }
    return best;
  }

  /** A serf that is not carrying minerals nor already building, closest to the site. */
  /** `loaded`: one carrying minerals too (no base left to bring them to: its load would keep it from building for ever). */
  /** `ok`: asked last, of the nearest first, until one passes (a path search each). */
  private builder(serfs: Entity[], spot: [number, number] | null, size: number, loaded = false, ok?: (s: Entity) => boolean): Entity | undefined {
    if (!spot) return undefined;
    // From the site's middle, not its top-left tile: the same worker from every corner.
    const x = spot[0] * FP + (size * FP) / 2;
    const y = spot[1] * FP + (size * FP) / 2;
    return serfs
      // Not one sheltered in a building (Z Refuge): its build order is dropped, and it was given again every turn.
      .filter((s) => s.order?.kind !== 'build' && s.order?.kind !== 'construct' && (loaded || s.carry === 0) && !s.inside)
      .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id)
      .find((s) => !ok || ok(s));
  }

  /** Whether an enemy unit is in sight within the base's length (14 tiles, as its wells) of a well's top-left tile. */
  private foesBy([tx, ty]: [number, number]): boolean {
    const w = this.world;
    const [x, y] = [(tx + 1.5) * FP, (ty + 1.5) * FP];
    return [...w.entities.values()].some((e) => e.def.kind === 'unit' && w.hostile(e.owner, this.player) && dist(e.x, e.y, x, y) < 14 * FP && w.sees(this.player, e));
  }

  /** A spot round one of our other finished bases (its own plateau), for a building the main base has no room left for. */
  private aside(type: string, home: Entity, buildings: Entity[]): [number, number] | null {
    for (const b of buildings) {
      if (b === home || b.buildLeft > 0 || !this.isBase(b)) continue;
      const at = this.spot(type, b);
      if (at) return at;
    }
    return null;
  }

  /** Where to put a building: a free well for a mine, else a spot spiralling out from the council, away from minerals. */
  /**
   * Where shields recharge fastest: our finished building with a shield aura (Réserve psy) closest to `near`
   * (the rally point). `close`: only one whose aura reaches it.
   */
  private haven(buildings: Entity[], near: { x: number; y: number }, close = false): Entity | undefined {
    let best: Entity | undefined;
    let bestD = Infinity;
    for (const b of buildings) {
      const r = (b.def as BuildingDef).shieldCharge ? ABILITIES.rechargebouclier.range! : 0;
      if (!r || b.buildLeft > 0) continue;
      const d = dist(b.x, b.y, near.x, near.y);
      if (close && d > r * FP) continue;
      if (d < bestD) [best, bestD] = [b, d];
    }
    return best;
  }

  /** Where to put a building: a free well for a mine, else a spot spiralling out from the council (or from `near`), away from minerals. */
  /** `plateau`: round `near`, on the base's own plateau only. */
  private spot(type: string, home: Entity, near?: { x: number; y: number }, plateau = false): [number, number] | null {
    const w = this.world;
    const def = DEFS[type] as BuildingDef;
    if (def.energyRate) {
      // The free well nearest one of our bases.
      // shortcut: not yet the natural's wells before its headquarters (équilibreur 28/11: a well needs none). Taken from
      // the natural's spot, Humans razed the Isdaris by 6:30 on Origine and the Dieux fielded fewer troops by 9:00
      // (ai.test, dieux.test): wait for the balancer's detailed comments on the AI.
      const bases = [...w.entities.values()].filter((b) => b.owner === this.player && this.isBase(b) && b.buildLeft === 0);
      let best: Entity | undefined;
      let bestD = 14 * FP;
      for (const e of w.entities.values()) {
        if (e.type !== 'puits' || !w.canPlace(type, e.tx, e.ty, this.player)) continue;
        // Isdaris: an Obélisque raises it, in its construction zone only (Adrien 20/12: the robots build nothing).
        if (this.faction === FACTIONS.isdaris && !w.materialisable(this.player, type, e.tx, e.ty)) continue;
        const d = Math.min(...bases.map((b) => dist(e.x, e.y, b.x, b.y)));
        // From three bases on, a raid holds the wells it stands by, not the others (asked last: it goes over every unit).
        if (d < bestD && !(this.homeThreat && bases.length >= 3 && this.foesBy([e.tx, e.ty]))) [best, bestD] = [e, d];
      }
      return best ? [best.tx, best.ty] : null;
    }
    // The road measured to the footprint's middle tile: to its top-left one, the base in the opposite corner measured
    // to the mirror's bottom-right instead.
    if (type === this.faction.hq || type === this.faction.outpost) {
      // Centred on the site, laid out for a headquarters: a smaller outpost (the Dieux' Antre) at its top-left corner
      // stood two tiles off the mirror of the one in the opposite corner.
      // An odd difference (a 3x3 Antre in a 4x4 slot) leaves half a tile: toward the map's middle on each axis, so the
      // opposite corner's spot is the mirror of this one.
      const spare = (DEFS[this.faction.hq] as BuildingDef).size - def.size;
      const inset = (t: number, axis: number) => (spare % 2 === 0 || 2 * t + (DEFS[this.faction.hq] as BuildingDef).size < axis ? Math.ceil(spare / 2) : Math.floor(spare / 2));
      // Its headquarters lost, its start's spot comes first (left out of the expansions, it could not be raised again
      // there once the other sites were taken).
      const lost = type === this.faction.hq && ![...w.entities.values()].some((e) => e.owner === this.player && kin(e, this.faction.hq));
      const start = lost ? startSite(w, this.player) : undefined;
      // Then every other site of the map, the nearest first: those of a quarter whose player is gone, or nearer another
      // start (left out of the expansions; once ours were mined out, the AI stood with its workers idle while their
      // fields stayed whole, backlog 136). A site still held or under guns is skipped below (canPlace, underFire).
      const listed = expansions(w, this.player);
      const rest = (w.map.sites ?? []).filter((t) => !listed.some(([x, y]) => x === t.hq[0] && y === t.hq[1]) && !(start && start[0] === t.hq[0] && start[1] === t.hq[1])).map((t) => t.hq).sort((a, b) => Math.abs(a[0] - home.tx) + Math.abs(a[1] - home.ty) - Math.abs(b[0] - home.tx) - Math.abs(b[1] - home.ty) || a[0] - b[0] || a[1] - b[1]);
      const site = [...(start ? [start] : []), ...listed, ...rest].map(([tx, ty]): [number, number] => [tx + inset(tx, w.map.width), ty + inset(ty, w.map.height)]);
      // An expansion with a field left round it (a site mined out, its base lost, was taken again for its last 800).
      const mined = (tx: number, ty: number) => {
        const [cx, cy] = [(tx + def.size / 2) * FP, (ty + def.size / 2) * FP];
        let n = 0;
        for (const e of w.entities.values()) if (e.type === 'minerai' && dist(e.x, e.y, cx, cy) < 12 * FP && ++n >= 1) return false;
        return true;
      };
      // Not under an enemy's guns (the builder died on the way, and with it every rebuild), nor, for a lost
      // headquarters, where no worker of ours has a road out of their reach.
      // (an expansion's too: a drone sent over a ramp a Fortin held, again and again).
      const raisers = lost || type === this.faction.outpost || type === this.faction.hq ? [...w.entities.values()].filter((e) => e.owner === this.player && e.def.kind === 'unit' && raises(e.def as UnitDef, type)) : [];
      const ok = ([tx, ty]: [number, number]) => {
        const c = { x: (tx + def.size / 2) * FP, y: (ty + def.size / 2) * FP };
        return w.canPlace(type, tx, ty, this.player) && this.fresh(tx, ty, def.size) && this.walkable(home, tx + Math.floor(def.size / 2), ty + Math.floor(def.size / 2)) && !this.underFire(c) && (!raisers.length || raisers.some((r) => !this.exposedRoad(r, c)));
      };
      // The start's spot first while it has minerals; mined out, a site with some, the start's spot as a last resort.
      // Its headquarters lost, any free site at all comes last (the start's spot taken by the enemy, it raised none).
      const found = site.find((s) => !mined(...s) && ok(s)) ?? (start ? site.find(ok) : undefined);
      if (found || !start) return found ?? null;
      // Every site taken (the enemy built on the old one): any free ground round what still stands of ours (the
      // building or worker standing in for home), where its workers are, as other buildings.
      near = { x: home.x, y: home.y };
    }
    // The middle in half tiles (a building's middle is on a tile's centre or edge): whole, the same from every corner.
    const [c2x, c2y] = [Math.floor((2 * (near ?? home).x) / FP), Math.floor((2 * (near ?? home).y) / FP)];
    // Prefer the side facing the map centre, where the minerals are not.
    // A site right on a middle line (on an odd-sized map's axis) takes its side from the other line: the same both
    // ways, its mirror's spot was not the mirror of its own.
    const [ox, oy] = [2 * (near ?? home).x - w.map.width * FP, 2 * (near ?? home).y - w.map.height * FP];
    const sx = ox === 0 ? (oy < 0 ? -1 : 1) : ox < 0 ? 1 : -1;
    const sy = oy === 0 ? (ox < 0 ? 1 : -1) : oy < 0 ? 1 : -1;
    let first: [number, number, number] | undefined; // fallback when no spread-out spot is left
    let partial: [number, number, number] | undefined; // fallback when a module place is shut or touched: the best score
    const mods = MODULES[type]?.length ?? 0;
    // The places kept for modules (reservedTiles): a corridor through one closes once its module rises.
    const kept = w.reservedTiles();
    for (let r = near ? 1 : 4; r < 14; r++) {
      for (let i = -r; i <= r; i++) {
        for (const [dx, dy] of [[i, r], [r, i], [i, -r], [-r, i]]) {
          // Centred on the spiral's point; half a tile left over goes toward the corner the base faces from, so the
          // base in the opposite corner gets the mirror of the spot, round a middle on a tile's edge too (a tile off).
          const [hx, hy] = [c2x + 2 * dx * sx - def.size, c2y + 2 * dy * sy - def.size];
          const tx = sx > 0 ? Math.floor(hx / 2) : Math.ceil(hx / 2);
          const ty = sy > 0 ? Math.floor(hy / 2) : Math.ceil(hy / 2);
          // Leave a one-tile corridor around every building.
          if (!this.clear(tx - 1, ty - 1, def.size + 2) || !w.canPlace(type, tx, ty, this.player) || !this.fresh(tx, ty, def.size)) continue;
          // Isdaris: only an Obélisque raises it now, in its construction zone (Adrien 20/12: the robots build nothing).
          if (this.faction === FACTIONS.isdaris && !w.materialisable(this.player, type, tx, ty)) continue;
          // A building with modules: their places too, or its extensions never rise (moduleRoom). None with every place
          // open (a full base): the spot with the most, even none, the rest of its checks passed (`partial`): the
          // building itself still counts (a tech, its abilities).
          // The one-tile corridor holds round the module places too, its own and those kept: the models reach past their
          // tiles, and a Laboratoire's slab ran under the Obélisque beside it (backlog 456). Failing that, a place
          // touched rather than a place shut.
          const room = mods ? this.moduleSpots(type, tx, ty) : 0;
          const score = 8 * room + this.moduleGaps(type, tx, ty, kept) + (this.touches(kept, tx, ty, def.size) ? 0 : 1);
          // Round the base, only on its own plateau: once it was full, a spot on the low ground outside passed.
          if ((!near || plateau) && !this.onPlateau(home, tx, ty, def.size)) continue;
          if (this.closeToResources(tx, ty, def.size) || this.closeToRamp(tx, ty, def.size)) continue;
          // Power-field buildings spread out to cover more ground: none closer to another field than most of its radius.
          // The road is measured to the footprint's middle tile, taken toward the same corner (the same in the mirror).
          const mid = (t: number, s: number) => t + (s > 0 ? Math.floor(def.size / 2) : Math.ceil(def.size / 2) - 1);
          const [ax, ay] = [mid(tx, sx), mid(ty, sy)];
          if (def.power && !def.morphOnly && (first === undefined || score > first[2]) && room === mods && this.walkable(home, ax, ay) && !(type === this.faction.hq && !this.safeSite(type, { x: (tx + def.size / 2) * FP, y: (ty + def.size / 2) * FP }))) first = [tx, ty, score];
          if (def.power && this.crowdsField(tx + def.size / 2, ty + def.size / 2, def.power)) continue;
          if (!this.walkable(home, ax, ay) || (partial && score <= partial[2])) continue;
          // Nor where it closes a pocket of ground, the module places kept counted as built.
          if (this.pockets(type, tx, ty, kept)) continue;
          // A headquarters raised again away from its sites: not under an enemy's guns (its last drone died on the way).
          if (type === this.faction.hq && !this.safeSite(type, { x: (tx + def.size / 2) * FP, y: (ty + def.size / 2) * FP })) continue;
          if (score === 9 * mods + 1) return [tx, ty];
          partial = [tx, ty, score];
        }
      }
    }
    // Every module place open, one of them only touched: before a spot that crowds another field.
    const left = partial && partial[2] >= 8 * mods ? partial : (first ?? partial);
    return left ? [left[0], left[1]] : null;
  }

  /** Per base, the tiles of its plateau: those at its level that its tile reaches without leaving that level. */
  private readonly plateaus = new Map<number, Uint8Array>();

  /** Is a footprint all on `home`'s plateau? */
  private onPlateau(home: Entity, tx: number, ty: number, size: number): boolean {
    const g = this.world.grid;
    let mask = this.plateaus.get(home.id);
    if (!mask) {
      // Terrain only (buildings ignored): the plateau does not change in a game.
      mask = new Uint8Array(g.width * g.height);
      const [hx, hy] = [Math.floor(home.x / FP), Math.floor(home.y / FP)];
      const level = g.level(hx, hy);
      const todo = [hy * g.width + hx];
      mask[todo[0]] = 1;
      while (todo.length) {
        const i = todo.pop()!;
        const [x, y] = [i % g.width, Math.floor(i / g.width)];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [nx, ny] = [x + dx, y + dy];
          const j = ny * g.width + nx;
          if (!g.inside(nx, ny) || mask[j] || g.level(nx, ny) !== level || !g.canStep(x, y, nx, ny, true)) continue;
          mask[j] = 1;
          todo.push(j);
        }
      }
      this.plateaus.set(home.id, mask);
    }
    for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) if (!g.inside(x, y) || !mask[y * g.width + x]) return false;
    return true;
  }

  /**
   * The top of the base's ramp: the ramp tile by its plateau nearest the rally point (toward the map's middle), within
   * 25 tiles of it; none for a base with no ramp.
   */
  /** The point just behind our finished building nearest the ramp (within 8 tiles, on the base's plateau), seen from the ramp. */
  private behind(ramp: { x: number; y: number }, buildings: Entity[], home: Entity): { x: number; y: number } | undefined {
    const b = buildings
      .filter((o) => o.buildLeft === 0 && !fortRoom(o.def as BuildingDef) && dist(o.x, o.y, ramp.x, ramp.y) < 8 * FP && this.onPlateau(home, Math.floor(o.x / FP), Math.floor(o.y / FP), 1))
      .sort((a, c) => dist(a.x, a.y, ramp.x, ramp.y) - dist(c.x, c.y, ramp.x, ramp.y) || a.id - c.id)[0];
    if (!b) return undefined;
    const d = Math.max(dist(b.x, b.y, ramp.x, ramp.y), 1);
    const k = ((halfOf(b.def as BuildingDef) + 2) * FP) / d;
    return { x: b.x + Math.trunc((b.x - ramp.x) * k), y: b.y + Math.trunc((b.y - ramp.y) * k) };
  }

  private rampOf(home: Entity): { x: number; y: number } | undefined {
    if (this.ramps.has(home.id)) return this.ramps.get(home.id);
    const w = this.world;
    const map = w.map;
    const rally = this.rallyPoint(home);
    const [hx, hy] = [Math.floor(home.x / FP), Math.floor(home.y / FP)];
    // Ties broken toward the corner the base faces from, as spot() does: the same tile in the mirror of the map.
    const sx = 2 * home.x < map.width * FP ? 1 : -1;
    const sy = 2 * home.y < map.height * FP ? 1 : -1;
    let best: { x: number; y: number } | undefined;
    let key = [Infinity, 0, 0];
    for (let y = Math.max(0, hy - 25); y < Math.min(map.height, hy + 26); y++) {
      for (let x = Math.max(0, hx - 25); x < Math.min(map.width, hx + 26); x++) {
        if (!map.ramp[y * map.width + x] || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.onPlateau(home, x + dx, y + dy, 1))) continue;
        const p = { x: x * FP + FP / 2, y: y * FP + FP / 2 };
        const k = [dist(p.x, p.y, rally.x, rally.y), (p.x - home.x) * sx, (p.y - home.y) * sy];
        if (k[0] < key[0] || (k[0] === key[0] && (k[1] < key[1] || (k[1] === key[1] && k[2] < key[2])))) [best, key] = [p, k];
      }
    }
    this.ramps.set(home.id, best);
    return best;
  }
  private readonly ramps = new Map<number, { x: number; y: number } | undefined>();
  /** Spots a wave was held off from (withdraw), till `until`: the waves aim at buildings away from them meanwhile. */
  private heldOff: { x: number; y: number; until: number }[] = [];
  /**
   * Wave units sent back (withdraw), and where to: none joins a wave again on its way there (the group fallen back was
   * the next think's reinforcements, back into the fight, out again: Adrien 21/12, backlog 442, to and fro, five
   * Balistes plasma that never fired).
   */
  private readonly fled = new Map<number, { x: number; y: number }>();
  private running(u: Entity): boolean {
    const to = this.fled.get(u.id);
    if (!to) return false;
    // There, or stopped short (its road blocked, or an order of ours since).
    if (dist(u.x, u.y, to.x, to.y) < 8 * FP || !u.order) this.fled.delete(u.id);
    return this.fled.has(u.id);
  }
  /** When wave groups fell back outmatched, and the target they went for (withdraw). */
  private flights: { at: number; x: number; y: number }[] = [];
  /** Where each wave unit stood still since (withdraw). */
  private readonly still = new Map<number, { x: number; y: number; at: number }>();
  /** By a spot a wave was held off from, while it is shunned. */
  private shunned(e: Entity): boolean {
    this.heldOff = this.heldOff.filter((r) => r.until > this.world.tick);
    return this.heldOff.some((r) => dist(e.x, e.y, r.x, r.y) < REPELLED_RADIUS * FP);
  }

  /**
   * Walled in by our own buildings (Adrien 21/12, backlog 440: the army stuck in its base): no road left from the base
   * to the map's middle, where there was one. The soldiers at home pull down the building of ours across the way out,
   * the one nearest the middle, and its spot is not built on again.
   */
  private breakOut(ctx: Turn): void {
    if (this.easy) return;
    const { w, home, army } = ctx;
    // Not while our flying Caserne is set down as the drawbridge: it shuts the way by itself, and lifts off (review 0.9.292).
    if (this.gateShut()) return;
    const g = w.grid;
    const gone = this.wall !== undefined && !w.entities.get(this.wall.id);
    if (gone) this.tried.set(this.wall!.key, MAX_TRIES);
    // Looked at again once the grid changed (a building put or gone), every 5 seconds at most.
    if (gone || this.wallHome !== home.id || (g.changes !== this.wallAt && w.tick - this.wallSeen >= ticks(5))) {
      [this.wallAt, this.wallHome, this.wallSeen, this.wall] = [g.changes, home.id, w.tick, undefined];
      const [cx, cy] = g.nearestOpen(g.width >> 1, g.height >> 1, -1);
      const [sx, sy] = this.doorstep(home);
      g.findPath(sx, sy, cx, cy);
      // A base that never had a road out (an island) is not walled in.
      if (g.pathReached) this.roadOut.add(home.id);
      else if (this.roadOut.has(home.id)) {
        // An energy wall closes the way only for a while: wait it out rather than pull a building down, but only where it
        // is what shuts this base (review 0.9.292: one anywhere on the map held every AI walled in).
        const region = this.pastWalls(g.lastReach());
        const tile = (x: number, y: number) => y * g.width + x;
        if (region[tile(cx, cy)]) return;
        const ramp = (x: number, y: number) => !!w.map.ramp[tile(x, y)];
        let best: Entity | undefined;
        let far = Infinity;
        for (const b of ctx.buildings) {
          const [size, depth] = [(b.def as BuildingDef).size, depthOf(b.def as BuildingDef)];
          if (this.isBase(b)) continue;
          // Round its footprint: ground of the base's region on one side, open ground out of it on the other, at the
          // same level or by a ramp (not the low ground below a cliff's edge).
          const ring: [number, number][] = [];
          for (let y = b.ty - 1; y <= b.ty + depth; y++) for (let x = b.tx - 1; x <= b.tx + size; x++) if ((x < b.tx || y < b.ty || x >= b.tx + size || y >= b.ty + depth) && g.inside(x, y)) ring.push([x, y]);
          const inner = ring.filter(([x, y]) => region[tile(x, y)]);
          const outer = ring.filter(([x, y]) => !region[tile(x, y)] && g.open(x, y));
          if (!inner.length || !outer.some(([x, y]) => inner.some(([ix, iy]) => g.level(ix, iy) === g.level(x, y) || ramp(x, y) || ramp(ix, iy)))) continue;
          const d = dist(b.x, b.y, cx * FP, cy * FP);
          if (d < far || (d === far && b.id < best!.id)) [best, far] = [b, d];
        }
        if (best) {
          const size = (best.def as BuildingDef).size;
          const exits: [number, number][] = [];
          for (let y = best.ty - 1; y <= best.ty + depthOf(best.def as BuildingDef); y++) for (let x = best.tx - 1; x <= best.tx + size; x++) if (g.inside(x, y) && !region[tile(x, y)] && g.open(x, y)) exits.push([x, y]);
          this.wall = { id: best.id, key: spotKey(best.tx, best.ty, size), region, exits };
        }
      }
    }
    const wall = this.wall && w.entities.get(this.wall.id);
    if (!wall) return;
    if (this.gateOut(ctx, this.wall!.exits)) return;
    // Those shut in with it, the wave's too.
    const region = this.wall!.region;
    const ids = army.filter((u) => !flies(u) && !u.inside && !!w.fightsWith(u) && region[Math.floor(u.y / FP) * g.width + Math.floor(u.x / FP)] && !(u.order?.kind === 'attack' && u.order.target === wall.id)).map((u) => u.id);
    if (ids.length) ctx.out.push({ player: this.player, kind: 'attack', ids, x: wall.x, y: wall.y, target: wall.id });
  }
  /** A region of ground, and all it leads to once the energy walls are down (Mur d'énergie, Concentration: seconds). */
  private pastWalls(region: Uint8Array): Uint8Array {
    const { walls, grid: g } = this.world;
    if (!walls.length) return region;
    const over = new Map<number, number>();
    for (const m of walls) for (const i of m.tiles) over.set(i, (over.get(i) ?? 0) + 1);
    const out = region.slice();
    const todo: number[] = [];
    for (let i = 0; i < out.length; i++) if (out[i]) todo.push(i);
    while (todo.length) {
      const i = todo.pop()!;
      const [x, y] = [i % g.width, Math.floor(i / g.width)];
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const j = ny * g.width + nx;
        if (!g.inside(nx, ny) || out[j] || g.blocked[j] > (over.get(j) ?? 0) || g.pinched(j) || !g.canStep(x, y, nx, ny, true)) continue;
        out[j] = 1;
        todo.push(j);
      }
    }
    return out;
  }
  /** The building of ours pulled down to open the way out (breakOut), and its spot's key; the grid it was found on. */
  private wall: { id: number; key: string; region: Uint8Array; exits: [number, number][] } | undefined;
  private wallAt = -1;
  private wallHome = -1;
  private wallSeen = -1e9;
  /**
   * Isdaris walled in, with the Porte temporelle and two Observateurs (Adrien 21/12, backlog 440): one flies over the
   * wall and opens a gate just outside it, the other's at home (gates) lets the soldiers out by it; nothing is pulled
   * down. False when it cannot (no research, one Observateur, no ground for the gate): the wall is pulled down then.
   */
  private gateOut(ctx: Turn, exits: [number, number][]): boolean {
    const { w, army } = ctx;
    if (this.faction !== FACTIONS.isdaris || w.needs(this.player, ABILITIES.couloir.research)) return false;
    const spies = army.filter((u) => abilitiesOf(u.def as UnitDef).includes('couloir'));
    const front = spies.filter((u) => u.id !== this.gateKeeper).sort((a, b) => a.id - b.id)[0];
    if (spies.length < 2 || !front) return false;
    if (front.gate) {
      // With the wave: gates lets the soldiers out by its gate into the wave.
      this.wave.add(front.id);
      // The soldiers shut in, to the gate at home (gates takes them in by it from 8 tiles).
      const keeper = this.gateKeeper !== undefined ? w.entities.get(this.gateKeeper) : undefined;
      const home = keeper?.gate ? w.entities.get(keeper.gate) : undefined;
      const region = this.wall!.region;
      const ids = home ? army.filter((u) => !flies(u) && !u.inside && !!w.fightsWith(u) && u.order?.kind !== 'enter' && region[Math.floor(u.y / FP) * w.grid.width + Math.floor(u.x / FP)] && dist(u.x, u.y, home.x, home.y) > 6 * FP).map((u) => u.id) : [];
      if (home && ids.length) ctx.out.push({ player: this.player, kind: 'move', ids, x: home.x, y: home.y });
      return true;
    }
    // A footprint out of the base's region by a tile beyond the wall (the cast puts its corner size / 2 short of the point).
    const size = (DEFS.portetemporelle as BuildingDef).size;
    const region = this.wall!.region;
    const out = (tx: number, ty: number) => {
      for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) if (!w.grid.inside(x, y) || region[y * w.grid.width + x]) return false;
      return w.canPlace('portetemporelle', tx, ty, this.player);
    };
    let at: [number, number] | undefined;
    for (const [ex, ey] of exits) for (let dy = 1 - size; dy <= 0 && !at; dy++) for (let dx = 1 - size; dx <= 0 && !at; dx++) if (out(ex + dx, ey + dy)) at = [ex + dx + (size >> 1), ey + dy + (size >> 1)];
    if (!at) return false;
    // Only once it goes out (above): with no ground for its gate, it left with the wave (review 0.9.292).
    this.wave.add(front.id);
    const [x, y] = [at[0] * FP + FP / 2, at[1] * FP + FP / 2];
    const price = (DEFS.portetemporelle as BuildingDef).cost;
    if (dist(front.x, front.y, x, y) > Math.max(1, (ABILITIES.couloir.range ?? 0) - 1) * FP) {
      if (!(front.order?.kind === 'move' && dist(front.order.x, front.order.y, x, y) < FP)) ctx.out.push({ player: this.player, kind: 'move', ids: [front.id], x, y });
    } else if (ctx.minerals >= price.minerals && ctx.energy >= price.energy && front.mana >= toFp(ABILITIES.couloir.mana ?? 0) && w.tick - (this.gateAsked.get(front.id) ?? -1e9) >= ticks(10)) {
      ctx.out.push({ player: this.player, kind: 'ability', ids: [front.id], name: 'couloir', x, y });
      ctx.minerals -= price.minerals;
      ctx.energy -= price.energy;
      this.gateAsked.set(front.id, w.tick);
    }
    return true;
  }

  /** Bases that had a road out to the map's middle once. */
  private readonly roadOut = new Set<number>();

  /** One build order fewer counted on a spot: it was taken back. */
  private untry(o: { type: string; tx: number; ty: number }): void {
    const k = spotKey(o.tx, o.ty, (DEFS[o.type] as BuildingDef).size);
    const n = this.tried.get(k);
    if (n) this.tried.set(k, n - 1);
  }

  /** Not a spot given up after MAX_TRIES build orders. */
  private fresh(tx: number, ty: number, size: number): boolean {
    return (this.tried.get(spotKey(tx, ty, size)) ?? 0) < MAX_TRIES;
  }

  /**
   * Can workers walk from the base to this tile by a reasonable road? A spot on the low ground at the foot of the
   * base's cliff is next door as the crow flies but a long way round on foot: the worker heads for the cliff edge,
   * gets stuck there and the order fails ("Emplacement inaccessible").
   */
  private walkable(home: Entity, tx: number, ty: number): boolean {
    // Asked again for the same tile, thought after thought (an outpost's site while the AI saves up for it, a base
    // with no room left gone round again for every building wanted): the road is searched once and kept while the
    // grid stays as it was (Grid.changes: no building put or gone, no wall up or down), so the answer is the one a new
    // search would give. Each search was a quarter of a millisecond, up to a tenth of a whole game's time.
    if (this.roadsAt !== this.world.grid.changes) {
      this.roadsAt = this.world.grid.changes;
      this.roads.clear();
      this.reached.clear();
      this.regions.clear();
    }
    const key = (home.id * 1024 + ty) * 1024 + tx;
    let ok = this.roads.get(key);
    if (ok === undefined) this.roads.set(key, (ok = this.road(home, tx, ty)));
    return ok;
  }
  private readonly roads = new Map<number, boolean>();
  private roadsAt = -1;
  /** By the start tile of the roads (road), the tiles they reached and what that cost (steps of 10 and 14), this grid. */
  private readonly reached = new Map<number, [number, number][]>();
  /** By the start tile of a road that got nowhere (road), every tile it leads to: its region, this grid. */
  private readonly regions = new Map<number, Uint8Array>();

  private road(home: Entity, tx: number, ty: number): boolean {
    const g = this.world.grid;
    // From the open tile nearest the base toward the map's centre: the scan's fixed order picked a different one for
    // the base in the opposite corner, and so a different length of road.
    const [sx, sy] = this.doorstep(home);
    // length <= 3 * distance + 20, squared in integers: Math.hypot rounds differently from one engine to another.
    const d2 = 9 * ((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    // The longest road that passes, in tiles: a step costs 14 at most, so a search that finds every way dearer than 14
    // a tile of it gives up (pathCut), sure of a longer road (one across a plateau flooded the map: 42 000 nodes in one
    // thought, backlog 152). Otherwise the same search, the same road.
    let m = Math.floor(Math.sqrt(d2));
    while ((m + 1) * (m + 1) <= d2) m++;
    while (m * m > d2) m--;
    const most = 20 + m;
    const w = g.width;
    const [from, to] = [sy * w + sx, ty * w + tx];
    // Sure without the search: a tile reached from here at cost c, from which a short search gets here at cost c2. The
    // way here costs c + c2 at most, and a step 10 at least: its road (A*'s, the cheapest) is (c + c2) / 10 tiles at
    // most. Eleven raiders by an outlying building each cost a road from home across the map (130 000 nodes in one
    // thought, backlog 152); the answer is the one the search would give. A pinched tile (two halves) never so.
    const known = this.reached.get(from) ?? [];
    // Out of the region a road from here flooded in full: no road there either (three raiders across the water, 23 000
    // nodes a road, backlog 152).
    const region = this.regions.get(from);
    if (region && !g.pinched(to) && !region[to]) return false;
    if (!g.pinched(to)) {
      let near: [number, number] | undefined;
      for (const k of known) {
        const [kx, ky] = [k[0] % w, Math.floor(k[0] / w)];
        const far = Math.max(Math.abs(kx - tx), Math.abs(ky - ty));
        if (far <= 8 && (!near || far < Math.max(Math.abs((near[0] % w) - tx), Math.abs(Math.floor(near[0] / w) - ty)))) near = k;
      }
      if (near && near[1] < 10 * most) {
        const [kx, ky] = [near[0] % w, Math.floor(near[0] / w)];
        const hop = g.findPathFrom([near[0]], [to], 2 * kx + 1, 2 * ky + 1, 2 * tx + 1, 2 * ty + 1, false, undefined, undefined, 10 * most - near[1]);
        if (!g.pathCut && g.pathReached && near[1] + this.cost(near[0], hop) <= 10 * most) return true;
      }
    }
    const path = g.findPathFrom([from], [to], 2 * sx + 1, 2 * sy + 1, 2 * tx + 1, 2 * ty + 1, false, undefined, undefined, 14 * most);
    if (g.pathCut) return false;
    if ((path.length ? path[path.length - 1] : from) !== to) {
      if (!g.pathReached) this.regions.set(from, g.lastReach());
      return false;
    }
    if (path.length && !g.pinched(to)) {
      if (!this.reached.has(from)) this.reached.set(from, known);
      if (known.length < 64) known.push([to, this.cost(from, path)]);
    }
    const over = path.length - 20;
    return over <= 0 || over * over <= d2;
  }

  /** What a path (findPathFrom's tiles, `start` excluded) costs: 10 a straight step, 14 a diagonal one. */
  private cost(start: number, path: number[]): number {
    const w = this.world.grid.width;
    let [c, at] = [0, start];
    for (const t of path) {
      c += at % w === t % w || Math.floor(at / w) === Math.floor(t / w) ? 10 : 14;
      at = t;
    }
    return c;
  }

  /** Would a new power field centred on (x, y) tiles mostly overlap one of ours? */
  private crowdsField(x: number, y: number, radius: number): boolean {
    for (const b of this.world.entities.values()) {
      const p = (b.def as BuildingDef).power;
      if (b.owner !== this.player || !p) continue;
      const [dx, dy, m] = [b.x - x * FP, b.y - y * FP, Math.max(p, radius) * FP];
      if (100 * (dx * dx + dy * dy) < 81 * m * m) return true; // closer than 0.9 of the field, squared
    }
    return false;
  }

  /** How many places of a building's modules, were it set at (tx, ty), are open, on its level, kept for no other (moduleRoom). */
  private moduleSpots(type: string, tx: number, ty: number): number {
    const [w, g] = [this.world, this.world.grid];
    const [level, kept] = [g.flatLevel(tx, ty), w.reservedTiles()];
    const fits = (m: string, dx: number, dy: number) => {
      const { size } = DEFS[m] as BuildingDef;
      for (let y = ty + dy; y < ty + dy + depthOf(DEFS[m] as BuildingDef); y++) {
        for (let x = tx + dx; x < tx + dx + size; x++) if (!g.open(x, y) || g.flatLevel(x, y) !== level || kept.has(y * g.width + x)) return false;
      }
      return true;
    };
    return MODULES[type].filter(([, m, [dx, dy]]) => fits(m, dx, dy)).length;
  }

  /** How many of those places have a clear corridor round them: no building nor `kept` place against them. */
  private moduleGaps(type: string, tx: number, ty: number, kept: Set<number>): number {
    return (MODULES[type] ?? []).filter(([, m, [dx, dy]]) => {
      const [size, depth] = [(DEFS[m] as BuildingDef).size, depthOf(DEFS[m] as BuildingDef)];
      return this.clear(tx + dx - 1, ty + dy - 1, size + 2, depth + 2) && !this.touches(kept, tx + dx, ty + dy, size, depth);
    }).length;
  }

  /** Is one of these tiles in the footprint or in the one-tile corridor round it? */
  private touches(tiles: Set<number>, tx: number, ty: number, size: number, depth = size): boolean {
    const W = this.world.grid.width;
    for (let y = ty - 1; y <= ty + depth; y++) for (let x = tx - 1; x <= tx + size; x++) if (tiles.has(y * W + x)) return true;
    return false;
  }

  private clear(tx: number, ty: number, size: number, depth = size): boolean {
    const g = this.world.grid;
    for (let y = ty; y < ty + depth; y++) for (let x = tx; x < tx + size; x++) if (!g.open(x, y)) return false;
    return true;
  }

  /**
   * Would a building set at (tx, ty), with its modules' places, shut a pocket of open ground off from the rest of the
   * map, every module place kept counted as built? The corridor round each building passed over the places kept for
   * modules: once they rose, an Isdaris AI's army stood for good in a pocket its Cuve génétique closed (mirror, 21/12).
   * `cliffs`: a cliff's edge is no way out either (35 tiles shut against one passed for open ground, backlog 555).
   * shortcut: the Pods' add-ons only; asked of every building, a full Isdaris base had no spot left for its Trône.
   */
  private pockets(type: string, tx: number, ty: number, kept: Set<number>, cliffs = false): boolean {
    const g = this.world.grid;
    const W = g.width;
    const part = (t: string, x: number, y: number): [number, number, number, number] => [x, y, (DEFS[t] as BuildingDef).size, depthOf(DEFS[t] as BuildingDef)];
    const parts = [part(type, tx, ty), ...(MODULES[type] ?? []).map(([, m, [dx, dy]]) => part(m, tx + dx, ty + dy))];
    const inside = (x: number, y: number) => parts.some(([px, py, ps, pd]) => x >= px && y >= py && x < px + ps && y < py + pd);
    const free = (x: number, y: number) => g.inside(x, y) && g.open(x, y) && !kept.has(y * W + x) && !inside(x, y);
    // Enough ground reached from a tile beside it: no pocket there.
    const ENOUGH = 150;
    const level = g.level(tx, ty);
    const big = new Set<number>();
    for (const [px, py, ps, pd] of parts) {
      for (let y = py - 1; y <= py + pd; y++) {
        for (let x = px - 1; x <= px + ps; x++) {
          // On its own level: a ledge below or above it is not ground it shuts.
          if (!free(x, y) || (cliffs && g.level(x, y) !== level) || big.has(y * W + x)) continue;
          const seen = new Set<number>([y * W + x]);
          const todo = [y * W + x];
          while (todo.length && seen.size < ENOUGH) {
            const t = todo.pop()!;
            const [cx, cy] = [t % W, Math.floor(t / W)];
            for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
              const n = ny * W + nx;
              if (!seen.has(n) && free(nx, ny) && (!cliffs || g.canStep(cx, cy, nx, ny, true))) {
                seen.add(n);
                todo.push(n);
              }
            }
          }
          if (seen.size < ENOUGH) return true;
          for (const t of seen) big.add(t);
        }
      }
    }
    return false;
  }

  /**
   * Where a Pod's add-on goes: the place the order takes by itself (World.addonSpot), else another of its 8 (`slot`), none
   * where it shuts a pocket of ground. Unchecked, a Plate-forme closed the ground others beside it let their units out
   * on: up to 94 Z soldiers stood there from minute 7 to 21 (backlog 555).
   */
  private addonPlace(pod: Entity, type: string, kept: Set<number>): { at: [number, number]; slot?: number } | undefined {
    const w = this.world;
    const own = w.addonSpot(pod, type);
    if (!own) return undefined;
    const size = (DEFS[type] as BuildingDef).size;
    const fits = ([tx, ty]: [number, number]) => {
      for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) if (kept.has(y * w.map.width + x)) return false;
      return !this.pockets(type, tx, ty, kept, true);
    };
    if (fits(own)) return { at: own };
    // The nearest the map's middle, ties as the simulation's, a side only where it is centred: half a tile off, it is no mirror of the opposite base's.
    const far = w.addonOrder(size, pod.tx, pod.ty, (pod.def as BuildingDef).size);
    const centred = ((pod.def as BuildingDef).size - size) % 2 === 0;
    return (centred ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 5, 7])
      .flatMap((slot) => {
        const at = w.addonSpot(pod, type, slot);
        return at ? [{ at, slot }] : [];
      })
      .sort((a, b) => far(a.at) - far(b.at))
      .find(({ at }) => fits(at));
  }

  /** Buildings keep two tiles away from ramps, or they can wall the army in its own base. */
  private closeToRamp(tx: number, ty: number, size: number): boolean {
    const map = this.world.map;
    for (let y = ty - 2; y < ty + size + 2; y++) {
      for (let x = tx - 2; x < tx + size + 2; x++) {
        if (x >= 0 && y >= 0 && x < map.width && y < map.height && map.ramp[y * map.width + x]) return true;
      }
    }
    return false;
  }

  private closeToResources(tx: number, ty: number, size: number): boolean {
    const cx = (tx + size / 2) * FP;
    const cy = (ty + size / 2) * FP;
    for (const e of this.world.entities.values()) {
      if ((e.type === 'minerai' || e.type === 'puits') && dist(cx, cy, e.x, e.y) < (size / 2 + 3) * FP) return true;
    }
    return false;
  }

  /** No mineral left anywhere on the map: the army will not grow any more, so it goes with what it has. */
  private mapDry(): boolean {
    for (const e of this.world.entities.values()) if (e.type === 'minerai') return false;
    return true;
  }

  /**
   * No income left: the map is dry, or no mineral field stands by our bases and we cannot pay for a new one (the
   * fields left were the enemy's natural, which neither side could take any more: both sat to the time limit).
   */
  private starved(buildings: Entity[], minerals: number): boolean {
    // No worker left, none queued, and none to be had (its price or the supply for it short): no income will come,
    // fields or not.
    const f = this.faction;
    const w = this.world;
    const supply = queuedSupply(w, this.player);
    // Supply under construction is supply to come.
    // A site that rises by itself, that is (no worker is left to raise a Grenier or a Branche).
    const short = minerals < (DEFS[f.worker] as UnitDef).cost.minerals || (supply.used >= supply.max && !buildings.some((b) => kin(b, f.supply) && b.buildLeft > 0 && ((b.def as BuildingDef).warp || (b.def as BuildingDef).absorbs)));
    // Nor anything to train one (a headquarters' site no worker can finish).
    // A site rising by itself counts (a Z Intelligence its last drone went into).
    const rising = (e: Entity) => e.buildLeft === 0 || !!(e.def as BuildingDef).absorbs || !!(e.def as BuildingDef).warp;
    const trains = [...w.entities.values()].some((e) => e.owner === this.player && rising(e) && (e.type === f.workerFrom || (e.def.kind === 'building' && (e.def as BuildingDef).trains?.includes(f.worker))));
    if ((short || !trains) && ![...w.entities.values()].some((e) => e.owner === this.player && (e.type === f.worker || e.queue.includes(f.worker)))) return true;
    return this.mapDry() || (this.fieldsNear(buildings) === 0 && minerals < (DEFS[this.faction.outpost ?? this.faction.hq] as BuildingDef).cost.minerals);
  }

  /** Some unit of the army can still be paid from the bank and trained (without income, the last ones are still to come). */
  private affordable(ctx: Turn): boolean {
    // With a building to train it and room in supply: none left, no unit is still to come.
    // Units in a queue, paid already, are on their way too. What can still be bought is judged on this turn's budget
    // (the worker's price kept is not for them).
    const army = this.faction.army.map(([t]) => t);
    // Not those waiting for room in the supply that will not come (point 361).
    if (ctx.buildings.some((b) => !b.stalled && b.queue.some((t) => army.includes(t))) || ctx.out.some((c) => c.kind === 'train' && army.includes(c.type))) return true;
    // The same budget the production buildings spend from (the minerals kept for the Psycho-assembleur's units held
    // every Portail, and the last units waited for ever).
    const budget = ctx.minerals - ctx.keep - ctx.gatewaysKeep - ctx.zKeep;
    return ctx.free > 0 && army.some((t) => (DEFS[t] as UnitDef).cost.minerals <= budget && (DEFS[t] as UnitDef).cost.energy <= ctx.energy && ctx.buildings.some((b) => b.buildLeft === 0 && (b.def as BuildingDef).trains?.includes(t)));
  }

  /** Mineral fields left within reach of any of our finished bases. */
  private fieldsNear(buildings: Entity[]): number {
    const hqs = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
    // Not one under an enemy's guns: the workers are never sent there (tend).
    return [...this.world.entities.values()].filter((e) => {
      if (e.type !== 'minerai') return false;
      // The base nearest it, where its minerals go (tend).
      const h = hqs.filter((h) => dist(e.x, e.y, h.x, h.y) < 12 * FP).sort((a, b) => dist(e.x, e.y, a.x, a.y) - dist(e.x, e.y, b.x, b.y) || a.id - b.id)[0];
      // Nor one whose road from the base is under them.
      return !!h && !this.underFire(e) && !this.exposedRoad(h, e);
    }).length;
  }

  /** Enemy buildings whose weapons hit the ground, with their range (a manned Fortin's crew, not its workers, a tile further), by tick. */
  private guns: { tick: number; list: [Entity, number][] } = { tick: -1, list: [] };

  /** Roads from a base to a field that pass under an enemy's guns, by base and field; worked out again every 30 s. */
  private exposed = new Map<string, boolean>();
  private exposedAt = -1;

  private exposedRoad(base: { x: number; y: number }, field: { x: number; y: number }): boolean {
    const w = this.world;
    this.underFire(base); // fills this tick's guns
    if (!this.guns.list.length) return false;
    if (this.exposedAt < 0 || w.tick - this.exposedAt >= ticks(30)) {
      this.exposed.clear();
      this.exposedAt = w.tick;
    }
    // Only with a gun near the box from the base to the field: a road far from every gun is never worked out.
    const pad = 16 * FP;
    const [x0, x1] = [Math.min(base.x, field.x) - pad, Math.max(base.x, field.x) + pad];
    const [y0, y1] = [Math.min(base.y, field.y) - pad, Math.max(base.y, field.y) + pad];
    if (!this.guns.list.some(([g]) => g.x >= x0 && g.x <= x1 && g.y >= y0 && g.y <= y1)) return false;
    // By the tiles it goes from and to.
    const key = `${Math.floor(base.x / FP)},${Math.floor(base.y / FP)}:${Math.floor(field.x / FP)},${Math.floor(field.y / FP)}`;
    let hit = this.exposed.get(key);
    if (hit === undefined) {
      const g = w.grid;
      const [sx, sy] = this.doorstep(base);
      // To the open tile by the field (the field's own tile is blocked: the search went over the whole area).
      const [fx, fy] = g.nearestOpen(Math.floor(field.x / FP), Math.floor(field.y / FP), -1, [sx, sy]);
      const path = g.findPath(sx, sy, fx, fy);
      hit = false;
      for (let i = 0; i < path.length && !hit; i += 2) hit = this.underFire({ x: ((path[i] % g.width) + 0.5) * FP, y: (Math.floor(path[i] / g.width) + 0.5) * FP });
      this.exposed.set(key, hit);
    }
    return hit;
  }

  /** A site out of an enemy's guns, one of our workers that can raise it having a road there out of them too. */
  private safeSite(type: string, c: { x: number; y: number }): boolean {
    if (this.underFire(c)) return false;
    const raisers = [...this.world.entities.values()].filter((e) => e.owner === this.player && e.def.kind === 'unit' && raises(e.def as UnitDef, type));
    return !raisers.length || raisers.some((r) => !this.exposedRoad(r, c));
  }

  /** No base (or no worker): a fighting unit (the next worker) a building of ours trains is short of minerals only,
   * and a sale leaves its energy. */
  private shortOfMinerals(ctx: Turn): boolean {
    const T = BALANCE.rules.trade;
    return ctx.buildings.some((b) => b.buildLeft === 0 && (b.def as BuildingDef).trains?.some((t) => {
      const d = DEFS[t] as UnitDef;
      // (or, no worker left, the next worker)
      // The bank with the worker's price kept back put in again (research spends it on that worker).
      const m = ctx.minerals + ctx.low;
      return d.kind === 'unit' && (ctx.serfs.length === 0 && this.settled(ctx.home) ? t === this.faction.worker : !d.worker && arms(d.attack)) && m < d.cost.minerals && ctx.energy - T.give >= d.cost.energy && m + this.sale(ctx.energy, d.cost.energy) >= d.cost.minerals;
    }));
  }

  /** From a point to a building's footprint (its nearest edge or corner), as the simulation measures a shot. */
  private toEdge(e: { x: number; y: number }, b: Entity): number {
    const def = b.def as BuildingDef;
    const [dx, dy] = [Math.max(0, Math.abs(e.x - b.x) - (def.size * FP) / 2), Math.max(0, Math.abs(e.y - b.y) - (depthOf(def) * FP) / 2)];
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** Minerals a Marché would add for the energy over `keepEnergy`, at the trade's real rate (give energy, get minerals). */
  private sale(energy: number, keepEnergy: number): number {
    const T = BALANCE.rules.trade;
    return Math.floor(Math.max(0, energy - keepEnergy) / T.give) * T.get;
  }

  /** Armed soldiers manning a building (a Fortin's crew shoots from inside). */
  private crew(b: Entity): Entity[] {
    if (!fortRoom(b.def as BuildingDef)) return [];
    // Every crew of the tick sorted out in one look through the entities (the world does not move while the AI thinks),
    // not one look a building: asked for every building seen, at every thought (backlog 152).
    const w = this.world;
    if (this.crews.tick !== w.tick) {
      const by = new Map<number, Entity[]>();
      for (const u of w.entities.values()) {
        if (!u.inside || (u.def as UnitDef).worker || (w.fightsWith(u)?.range ?? 0) <= 1) continue;
        const list = by.get(u.inside);
        if (list) list.push(u);
        else by.set(u.inside, [u]);
      }
      this.crews = { tick: w.tick, by };
    }
    return this.crews.by.get(b.id) ?? [];
  }
  private crews: { tick: number; by: Map<number, Entity[]> } = { tick: -1, by: new Map() };

  /** A point (a field, a site) an enemy building would shoot at a worker by. */
  private underFire(e: { x: number; y: number }): boolean {
    const w = this.world;
    if (this.guns.tick !== w.tick) {
      const list: [Entity, number][] = [];
      for (const b of w.entities.values()) {
        if (b.def.kind !== 'building' || !w.hostile(b.owner, this.player) || b.buildLeft > 0) continue;
        const a = w.fightsWith(b);
        if (a && reaches(a, false)) list.push([b, a.range]);
        for (const u of this.crew(b)) if (reaches(w.fightsWith(u)!, false)) list.push([b, w.fightsWith(u)!.range + 1]);
      }
      this.guns = { tick: w.tick, list };
    }
    return this.guns.list.some(([g, r]) => dist(g.x, g.y, e.x, e.y) < (r + 3) * FP);
  }

  /** The enemy's armed building nearest home, by the straight line (the blocker's pick, backlog 136). */
  private nearestGun(home: Entity): number | undefined {
    this.underFire(home); // fills this tick's guns
    return this.guns.list.map(([g]) => g).sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y) || a.id - b.id)[0]?.id;
  }

  /** Minerals left in the fields by our finished bases (the reserves SC2's late game expands by). */
  private mineralsLeft(buildings: Entity[]): number {
    const hqs = buildings.filter((b) => this.isBase(b) && b.buildLeft === 0);
    let n = 0;
    for (const e of this.world.listed().fields) if (hqs.some((b) => dist(b.x, b.y, e.x, e.y) < 12 * FP)) n += e.amount;
    return n;
  }

  /** Mineral fields left within reach of the council. */
  private fieldsLeft(home: Entity): number {
    return [...this.world.entities.values()].filter((e) => e.type === 'minerai' && dist(e.x, e.y, home.x, home.y) < 12 * FP).length;
  }

  /** Gathering point between the council and the map centre. */
  private rallyPoint(home: Entity): { x: number; y: number } {
    const w = this.world;
    const mx = (w.map.width * FP) / 2;
    const my = (w.map.height * FP) / 2;
    const d = dist(home.x, home.y, mx, my) || 1;
    return { x: home.x + Math.trunc(((mx - home.x) * 6 * FP) / d), y: home.y + Math.trunc(((my - home.y) * 6 * FP) / d) };
  }

  /**
   * Visible enemy units near any of our buildings (or hitting them from range): where to send defenders, the
   * enemy unit to hit, how many there are and their hp and shields.
   */
  /**
   * The middle of the road between our headquarters and the nearest enemy one, as both sides find it, when the two
   * sides' own roads part (null when they share it).
   */
  private sharedRoad(home: Entity): { x: number; y: number; until: number } | null {
    const w = this.world;
    let enemy: Entity | undefined;
    for (const e of w.entities.values()) {
      if (!w.hostile(e.owner, this.player) || !kin(e, FACTIONS[w.players[e.owner].faction].hq)) continue;
      if (!enemy || dist(e.x, e.y, home.x, home.y) < dist(enemy.x, enemy.y, home.x, home.y)) enemy = e;
    }
    if (!enemy) return null;
    const [a, b] = this.player < enemy.owner ? [home, enemy] : [enemy, home];
    const g = w.grid;
    const [ax, ay] = this.doorstep(a);
    const [bx, by] = this.doorstep(b);
    const path = g.findPath(ax, ay, bx, by);
    if (path.length < 2 || path[path.length - 1] !== by * g.width + bx) return null;
    const mid = path[path.length >> 1];
    const [mx, my] = [mid % g.width, Math.floor(mid / g.width)];
    // Most maps: the road found the other way round goes by the same middle, and the armies meet without help.
    const back = g.findPath(bx, by, ax, ay);
    if (back.some((t) => Math.abs((t % g.width) - mx) + Math.abs(Math.floor(t / g.width) - my) <= VIA_SAME_ROAD)) return null;
    return { x: mx * FP + FP / 2, y: my * FP + FP / 2, until: w.tick + ticks(VIA_TIMEOUT) };
  }

  private threat(buildings: Entity[]): { x: number; y: number; target: number; count: number; strength: number; armed: Entity[] } | undefined {
    const w = this.world;
    const foes: Entity[] = [];
    const ours = [...w.entities.values()].filter((u) => u.owner === this.player && u.def.kind === 'unit' && flies(u));
    const anchor = this.homeOf() ?? buildings.find((b) => b.owner === this.player);
    for (const e of w.entities.values()) {
      if (!w.hostile(e.owner, this.player) || e.def.kind !== 'unit' || !w.sees(this.player, e)) continue;
      // Not an unarmed flyer (an Espion hovering by an outlying building, out of the defenders' reach, kept the army
      // home on defence and no wave ever left; its Impulsion only holds units still a few seconds).
      // Nor a flyer whose weapon cannot hit the ground (a Char Pégase in the air kept the drones in Refuge for good).
      // Unless one of our flyers is there for it to shoot.
      if (flies(e) && !(w.fightsWith(e) && reaches(w.fightsWith(e)!, false)) && !(w.fightsWith(e) && ours.some((u) => dist(u.x, u.y, e.x, e.y) <= (w.fightsWith(e)!.range + ((u.def as UnitDef).radius ?? 0) + ((e.def as UnitDef).radius ?? 0) + 0.125) * FP))) continue;
      const reach = Math.max(DEFEND_RADIUS / 2, (arms((e.def as UnitDef).attack) ? (e.def as UnitDef).attack!.range : 0) * FP + 3 * FP);
      if (!buildings.some((b) => dist(e.x, e.y, b.x, b.y) < reach + halfOf(b.def as BuildingDef) * FP)) continue;
      // Nor a raider on foot that cannot walk to us (across a cliff from a Pod, it kept a full wave home for good).
      // Unless its weapon reaches one of them from there (a Phalangiste firing across the cliff).
      // Its research's range too (Trébuchet intégré), as the simulation counts it.
      const shoots = (b: Entity) => ((w.fightsWith(e)?.range ?? 0) + w.rangeBonus(e, b)) * FP;
      if (!flies(e) && anchor && !buildings.some((b) => this.toEdge(e, b) <= shoots(b) + (((e.def as UnitDef).radius ?? 0) + 0.125) * FP) && !this.walkable(anchor, Math.floor(e.x / FP), Math.floor(e.y / FP))) continue;
      foes.push(e);
    }
    if (!foes.length) return undefined;
    // Soldiers before workers: a scout alone is not worth pulling the army back for.
    const armed = foes.filter((e) => arms((e.def as UnitDef).attack) && !(e.def as UnitDef).worker);
    const lead = armed[0] ?? foes[0];
    return {
      x: lead.x,
      y: lead.y,
      target: lead.id,
      count: foes.length,
      strength: armed.reduce((s, e) => s + e.hp + e.shield, 0) || 1,
      armed,
    };
  }

  /**
   * Where the wave goes: the enemy headquarters closest to us (its workers mine there), then whatever building
   * is closest. On the way and there, units pick soldiers first, then workers, then buildings.
   */
  private enemyTarget(home: Entity): Entity | undefined {
    const w = this.world;
    // Teammates hit the same base: the first to choose sets the team's focus, the others follow while it stands.
    const team = w.players[this.player].team;
    const focus = teamFocus(w);
    // A gun that keeps our workers from every field left (tend), until it falls.
    const blocker = this.blocker !== undefined ? w.entities.get(this.blocker) : undefined;
    if (blocker && blocker.hp > 0 && w.hostile(blocker.owner, this.player)) return blocker;
    this.blocker = undefined;
    // Not by a spot a wave was held off from (withdraw), while it is shunned.
    const held = w.entities.get(focus.get(team) ?? 0);
    if (held && held.hp > 0 && w.hostile(held.owner, this.player) && !this.shunned(held)) return held;
    // The enemy building that costs least to reach and take: its defences (armed buildings and soldiers we know of
    // round it), then distance; a headquarters counts as half defended, since its fall hurts most.
    // A Conseil Itinérant keeps its side in the game as a building does (Adrien 30/12, Q149): a goal as one, seen or not.
    const stands = (e: Entity) => e.def.kind === 'building' || e.type === 'conseilitinerant';
    const known = [...w.entities.values()].filter((e) => w.hostile(e.owner, this.player) && (stands(e) || w.sees(this.player, e)));
    const guard = known.filter((e) => (!!w.fightsWith(e) || (e.def.kind === 'building' && this.crew(e).length > 0)) && !(e.def as UnitDef).worker);
    let pick: Entity | undefined;
    let best = Infinity;
    for (const b of known) {
      // A Balise is no goal for a wave: alone, it would cost less than any base (backlog 514). Met on the way, it is shot.
      if (!stands(b) || b.type === 'balisecreep') continue;
      let defence = 0;
      for (const g of guard) if (dist(g.x, g.y, b.x, b.y) < 9 * FP) defence += g.hp + g.shield;
      if (kin(b, FACTIONS[w.players[b.owner].faction].hq)) defence /= 2;
      let targeted = 0;
      for (const [t, id] of focus) if (t !== team && w.entities.get(id)?.owner === b.owner) targeted++;
      const cost = defence + dist(b.x, b.y, home.x, home.y) / 20 + targeted * GANG_UP * this.k.gangUp + (this.shunned(b) ? SHUNNED : 0);
      if (cost < best) [pick, best] = [b, cost];
    }
    if (pick) focus.set(team, pick.id);
    return pick;
  }
}

/**
 * The supply as the AI weighs it: with the units paid for and waiting in a queue, which the simulation no longer counts
 * till they start (point 361), so its room, its supply buildings and its last wave come as they did before the rule.
 */
function queuedSupply(w: World, player: number): { used: number; max: number } {
  const s = w.supply(player);
  let used = s.used;
  for (const e of w.entities.values())
    if (e.owner === player && e.def.kind !== 'resource') e.queue.forEach((t, i) => void ((i > 1 || (i === 0 && e.stalled) || (i === 1 && !e.trainLeft2)) && (used += w.supplyOf(player, t))));
  return { used, max: s.max };
}
