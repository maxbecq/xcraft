import { TEAM_COLORS } from './models';
import { type Box3, BoxGeometry, type BufferGeometry, SphereGeometry, type Camera, type TubeGeometry, CanvasTexture, CircleGeometry, type Curve, Color, ConeGeometry, CylinderGeometry, Euler, Group, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Vector3 } from 'three';
import { carreau } from './carreau';
import { boltEnd } from './plesiobow';
import { Particles, type Picture } from './particles';
import { Streaks } from './streaks';
import { KitSparks } from './kitsparks';
import { SHOT_HIT, SLAP_HIT } from './branchslap';
import { vineGeometry, vineGrow } from './vine';
import { Prisms } from './prism';
import type { Audio, Sfx } from '../audio';
import { ABILITIES, abilitiesOf, type BuildingDef, DEFS, isGod, isMelee, KIT, LASER_SWEEP_DEGREES, MINOTAURE_ROI, type UnitDef } from '../data';
import BALANCE from '../balance.json';
import { type GameMap, airLift, heightAt } from '../map';
import { FireSheets } from './firesheet';
import { rootSamples } from './rootdive';
import { bumpsAt, currentBiome, quakeGround } from '../terrain';
import { FP, GAME_SPEED, TICK_RATE, ticks, toFp } from '../sim/fixed';
import { type Entity, type Shot, type Teleport, type World, flies, soars } from '../sim/world';
import { against, clsOf } from '../sim/combat';
import { FireAuras, type FireTint } from './fireaura';
import { Blasts, type Camp, SPARKS } from './blast';
import { RaiseCircles } from './risecircle';
import { DeathBeams } from './deathbeam';
import { FORCE, Orbitals } from './orbital';
import { Chips, FAN_LIFE, Fans, Crests, GroundFx, Owls, Shafts, Tethers } from './godfx';
import { Charts, Drops, Nets } from './humanfx';
import { Burrows, Holos, Locks, Scaffolds, SmokeWalls } from './isfx';
import { HeavyUnits } from './gravityfx';
import { ZShots } from './zshots';
import { type Bore, GAS_OUT, GAS_WAIT, GasClouds } from './gascloud';
import { type Blade, Miasma } from './miasma';
import { RocketTrails } from './rockettrail';
import { BALISE, Fronts, GravityField, Lcd, Nanites, Pulses, Stasis } from './zfx';
import { SandStorms } from './sandstorm';
import { SandRibbon } from './sandribbon';
import { Coils } from './coil';
import { Wakes } from './wake';
import { obusMesh } from './obus';

/** How long one breath of the Sphinx pours: most of its 1.5 s between blows, so its stream looks unbroken. */
const BREATH_S = 1.3;
/** Gaïa's leaves, a few greens. */
const LEAF_GREENS = [0x3e8a2a, 0x5aa83a, 0x86c04a, 0x2e6a22];
/** How long a Prêtresse's cross of healing rises over the one she mends (s). */
const MENDED_S = 1.2;
/** The gold dust a god comes undone into on its Retour à Asgaard. */
const HOME_DUST = [0xd8a040, 0xf0d080, 0xb07a30, 0xffe4a0];
/** How long a Pluie de feu's meteor falls (s). */
const METEOR_S = 0.6;
import { HammerFlares, hammerWhite } from './thorhammer';
import { BLOOM_S } from './grow';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { SPINDLE_CASTS, SPINDLE_CHARGE } from './views';
import { sendFirst } from './sendfirst';

const MAX_PARTICLES = 1200;
/** Aura putride flies drawn at once, all clouds together (each held a frame and a half). */
const MAX_FLIES = 4000;
/** Ground marks and flying debris alive at once: in a big battle the oldest go first. */
/** A god's death (godFall): its light gathering as its body goes (render/units.ts GOD_GONE_S), then its spark hanging. */
const GOD_GATHER_S = 1.0;
const GOD_SPARK_S = 0.28;
const MAX_DECALS = 200;
const MAX_DEBRIS = 300;
const MAX_STREAKS = 1500;
/** Peau de roc's stone scales, 16 a unit. */
const MAX_ROCKS = 480;
/** The Glace's blocks of ice, one a unit. */
const MAX_ICE = 120;
/** The Esprits' light on the ground, one a spirit. */
const MAX_POOLS = 160;
const POOL_ALPHA = 0.45;
/** Who holds a unit where it stands, by its id, as the effects saw it cast (render only): a Napalm burns, an Impulsion
 * magnétique crackles. The sim keeps one `held` count for every hold, so the render remembers which spell set it. */
/** The three fires of a damaged Humains building, by its share of life (the user 27/12: « Un feu plus intense pour la fin
 * et l'actuel feu de bas de jauge deviendrait le feu intermédiaire »): the first from half of it, the middle one from
 * where its bar turns red (overlay.ts), the last one, over its walls and its roof, below this. */
const SINGE_HP = 0.3;
export const BLAZE_HP = 0.15;
/** The main fire of a damaged Humains building from SINGE_HP down: its flames' places round the foot of its broken corner
 * (sideways on screen, then towards the camera, in shares of its size) and their heights. */
const CLUMP = [[0, 0, 1.9], [-0.09, 0.02, 1.35], [0.08, 0.03, 1.5], [0.15, -0.02, 1], [-0.16, -0.01, 0.95]];
/** Made-up ids, far below any entity's, for the napalm's fires on the ground (FireAuras keys its fires by id). */
const NAPALM_FIRE_ID = -1_000_000;
const HELD_BY = new Map<number, 'napalm' | 'impulsion' | 'chocmental' | 'foudre'>();
/** Who shows the Fontaine du Nil's healing motes: a wounded living unit that is infantry (I, IL), a god, or an uprooted
 *  Yggdrasill, the one exception of type S (backlog 420, Adrien's mail of 20/12). Drawing only: who it heals is the sim's. */
export const nileMended = (o: Entity): boolean => {
  if (o.def.kind !== 'unit' || o.hp <= 0 || o.hp >= o.maxHp || (o.def as UnitDef).mechanical) return false;
  const cls = clsOf(o);
  return cls === 'BL' || cls === 'BA' || isGod(o.def) || o.type === 'protecteurmob' || o.type === 'furieuxmob';
};
/** Balises de révélation still flying to the ground, by the point they were fired at ("x,y"): their scan waits for the
 * pod to land (the user 07/12: « le scan ne doit pas apparaître avant impact »); render/marks.ts holds back its ring too. */
export const BEACON_FLYING = new Set<string>();
/** Units turned to face a spell's point a moment as they cast it, by id: where (sim x, y) and till when (performance.now()
 * seconds); render/units.ts turns them (the simulation keeps no facing). `fires`: when the shot of a nose gun coming round
 * to what is behind it is drawn (units.ts comeRound). */
export const FACE_TO = new Map<number, { x: number; y: number; until: number; yaw?: number; fires?: number }>();
/** The Espion Z's lens is not along its model's front: how far round it is (radians, render/units.ts heading). */
const SPY_LENS = -0.4;
/**
 * The Alchimiste throws a spell's vial with a real gesture (the user 07/12: « l'alchimiste doit faire le geste de la
 * jeter »): its attack clip, an overhead throw, played at `rate`, the vial leaving its hand `release` s in (units.ts): when the
 * arm reaches the top of its swing, clip time 0.78 s (the user 07/12: « le jet de la fiole n'est pas bien synchronisé
 * avec le geste de la main »; it left at 1.2 s, the arm already coming down).
 */
/** A mine thrown from a Bourdon, by id: when (performance.now, ms) it lands; its model waits for that (render/units.ts). */
export const MINE_DROPS = new Map<number, number>();
export const VIAL_THROW = { rate: 1.5, release: 0.78 / 1.5, spells: ['regenerant', 'reanimation', 'peauderoc'], by: { regenerant: 'alchimiste', reanimation: 'alchimiste', peauderoc: 'soigneur' } as Record<string, string> };
const CYAN = 0x5ae0ff;
const GOLD = 0xffd060;
/** A bolt from the sky, its colours: Zeus's blue-white; Odin's gold, and now and then red (the user's clips, 06/12). */
const ODIN_GOLD = { halo: 0xff9a10, body: 0xffe070, ring: 0xffc850 };
const ODIN_RED = { halo: 0xff2a10, body: 0xff8a60, ring: 0xff6a40 };
const ZEUS = { halo: 0x3a6cff, body: 0xa8ccff, ring: 0x8cbcff };
/** Where a Gods' shooter's shot leaves its model: height (share of the model's), side and ahead (in radii). */
// The Titan's bolts leave his staff's tip, high on his right (-x, its model measured; the user, 03/12).
// The Sphinx breathes with its head thrust down and forward (its attack clip, tools/meshy/lion.py).
const GRIPS: Record<string, [number, number, number]> = {
  apollon: [0.82, 0.55, 0.3], isis: [0.5, 0.65, 0.3], frigg: [0.66, 0.7, 0.3], hades: [0.6, 0.6, 0.3], titan: [0.86, -1.54, 1.28],
  golem: [0.9, 0, 0.3], walkyrie: [0.55, 0.4, 0.5], drake: [0.6, 0, 1.1], drakegeant: [0.6, 0, 2.2], sphinx: [0.49, 0, 1.0], elementaire: [0.65, 0.3, 0.5],
  elemeau: [0.65, 0.3, 0.5], elemair: [0.65, 0.3, 0.5], protecteur: [0.8, 0, 0.3], unit: [0.55, 0.4, 0.4],
};
/** Drawn see-through (render/units.ts), as its side and an enemy detecting it see it: a Z socle under its invisibility
 * kit, an Assassin, a Double énergétique, a unit under a Manteau (or another veil), a phased unit. */
/** A Double énergétique shows as one (its see-through body, its cast) to its own side and to spectators, and to an
 *  opponent while one of its detectors has it in range (équilibreur 12/12); otherwise an opponent sees a unit like the
 *  one it copies (Adrien, 1B). */
export function knownDouble(world: World, e: Entity, player: number, allSeeing: boolean): boolean {
  return e.illusion && (allSeeing || !world.hostile(e.owner, player) || !!world.detected?.[player]?.has(e.id));
}

export function seeThrough(e: Entity): boolean {
  if (e.support & KIT.invisibilite || e.type === 'assassin') return true;
  // (the Belluaire's too since the user 07/12, as a white ghost: render/views.ts cloakOf)
  if (e.camo > 0) return true;
  return e.phased > 0 && e.def.kind === 'unit';
}
/** Gods under the ground a moment (Voyage souterrain): how deep each stands, world units, by id (render/units.ts sinks them). */
export const UNDERGROUND = new Map<number, number>();
/** Yggdrasills pulling themselves out of the ground this frame (render/units.ts uproot): where, and their roots' reach. */
/** Buildings destroyed this frame (render/units.ts ruinStep): their heap, size, how hot it still burns (0-1), whether it
 * just fell (1 on its first frame), and their fire's colours (render/blast.ts). */
export const RUINS: { at: Vector3; size: number; h: number; heat: number; fall: number; camp: Camp; seed: number; chain: boolean; blaze?: number; boom?: number; early?: boolean; fling?: boolean }[] = [];
/** Buildings badly damaged this frame (render/units.ts wreckStep): where they broke (their fire), the foot of the broken
 * corner, their size, and their fire's colours; `k`: how high it burns, 1 but for a building's first fire (singe);
 * `onto`: where its flame `i` stands, brought from its box to the building's own foot (render/foot.ts); `tint`: its flames' colour, orange if none;
 * `tall`: how high they burn against the others', 1 if none, no flame at all at 0. */
export const WRECKS: { at: Vector3; foot: Vector3; size: number; seed: number; box: Box3; hp: number; k: number; isdaris: boolean; onto?: (i: number, p: Vector3) => Vector3; tint?: FireTint; tall?: number }[] = [];
/** How high a Humains building's fires burn at `hp` of its life (0 to 1) against its middle fire's: 65 % at half its life,
 * 70 % just above SINGE_HP (the user 26/12: the old fires between the two « à remplacer avec les nouvelles »). */
export const singe = (hp: number): number => (hp > 0.5 ? 0 : hp < SINGE_HP ? 1 : 0.7 - 0.25 * (hp - SINGE_HP));
/** Élémentaires catching fire (render/units.ts engulfStep), by id: their feet, the height and width the flames cover,
 * and how strong they burn (0-1). */
export const ENGULF = new Map<number, { at: Vector3; h: number; r: number; k: number }>();
export const UPROOTS: { at: Vector3; r: number }[] = [];
/** Chunks of a destroyed building crashing to the ground this frame (render/units.ts ruinStep): where, the building's size. */
export const CRASHES: { at: Vector3; size: number; soft?: boolean }[] = [];
/** What each of the Élémentaire's forms sheds as it changes: colour and size of its grains (embers, drops, clods, dust). */
const ELEM_MATTER: Record<string, [number, number]> = { elementaire: [0xff7a20, 0.05], elemeau: [0x5aa8e0, 0.05], elemterre: [0x6a5238, 0.08], elemair: [0xdfe6ea, 0.04], elembase: [0xb8b0c8, 0.05] };
/** Units turning to stone or back (render/views.ts setStone): where the stone has climbed to (world y), by id. */
export const STONE_LINES = new Map<number, number>();
/** Élémentaires changing their form (render/units.ts shift): the line where the new form meets the old (world y), and the two forms, by id. */
export const SHIFT_LINES = new Map<number, { y: number; y2?: number; cloud?: number; from: string; to: string }>();
/** Portails a unit just walked through, for render/units.ts to send a pulse along their tubes: 1 up the first, -1 down the second. */
export const UPLINK_PULSE = new Map<number, number>();
/** Each new Portail's slit (render/uplink.ts, world): its front at its foot, where a unit steps in and out, and its foot
 * and top on its axis; kept by render/units.ts while the Portail's lights are at work, by id. */
export const SLITS = new Map<number, { front: Vector3; lo: Vector3; hi: Vector3 }>();
/** Units to be drawn stepping out of a Portail's slit (made there, or through linked Portails): the Portail's id, and
 * seconds hidden first (the pulse running up the first column and down the second), by id (render/units.ts). */
export const SLIT_OUT = new Map<number, { portal: number; wait: number }>();
/** Units stepping out of a slit this frame (render/units.ts): the slit, and the unit's place (world), for the slit's
 * flash and the threads it is drawn out of. */
export const GATE_OUT: { slit: { front: Vector3; lo: Vector3; hi: Vector3 }; to: Vector3 }[] = [];
/** Portes temporelles whose slit is all but shut (render/units.ts foldStep): the line of light left, foot to top. */
export const GATE_SHUT: { lo: Vector3; hi: Vector3 }[] = [];
/** Units stretching an arm out to cast (the Prêtresse's Dissipation): seconds left of the 0.8 it takes, by id (render/units.ts poses the arm). */
export const CASTING = new Map<number, number>();
/** A Prêtresse's arm raised a moment as she heals (her heal's trial look, Effects.holyLight): the time left, from 0.9 s (render/units.ts). */
export const RAISING = new Map<number, number>();
/** Gods a Transfusion reached, by id: how lit their green aura is, 0..1 (render/units.ts views.setAura). */
export const AURA = new Map<number, number>();
/** The Belluaire's lance mowing (render/units.ts sweepLance, 404): its point and the blade's middle (world) this frame, by id. */
export const MIASMA = new Map<number, Blade>();
/** The Furieux striking (the user, 09/12): the way to its foe (world x, z, unit length) and seconds since, by id (render/units.ts
 * leans it and plunges its branch into the ground). */
export const LUNGES = new Map<number, { x: number; z: number; t: number; k?: number }>();
/** Seconds the Furieux's branch takes to reach down into the ground, before its liana sets off under it. */
export const BRANCH_S = 0.3;
/** When a kit from the Centre K lands on its socle (performance.now() seconds), by "id:kit": what it shows waits for it
 * (the user 07/12: « puis l'icône apparaît »). */
export const KIT_LANDS = new Map<string, number>();
/**
 * Gods leaving a place and taking shape in another (Gaïa's Téléportation), by id: seconds since each came, below zero
 * while it is still drawn leaving where it was (render/units.ts draws the hologram: turning green and going from its
 * head down, then climbing from its feet and turning solid).
 */
/** Sweep flashes collected before the next unit sync, by id and delay in seconds. */
export const FLASH_LATER = new Map<number, number>();
/**
 * Laser lourd guns whose laser is on (render/units.ts keeps their rings bright): from the shot until its fan goes, the
 * same frame (the user 13/12: « Il faut que le canon de l'arme reste brillant tant que le laser est actif et revienne à
 * sa luminosité normale en même temps que le laser disparaît »).
 */
export const LASER_ON = new Map<number, MeshStandardMaterial[] | undefined>();
/** Its laser gone: its gun's rings back down that very frame (units.ts sets them before effects step), then units.ts takes them again. */
function unlit(id: number): void {
  LASER_ON.get(id)?.forEach((m) => (m.emissiveIntensity = 0.35));
  LASER_ON.delete(id);
}

export const ARRIVING = new Map<number, number>();
/** Where each of them was (world), while it is drawn leaving. */
export const LEFT = new Map<number, Vector3>();
/** How long she takes to turn into the hologram and the hologram to go, head to feet; then to climb her, and to turn solid (seconds). */
/**
 * The Golem's boulder: a lumpy block of stone, not a ball (the user 08/12): an icosahedron's corners pushed in and out
 * by a fixed hash of where they are (the same corner on each face it is shared by), then squashed on one axis.
 */
export function rockGeometry(): IcosahedronGeometry {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const h = Math.sin(Math.round(x * 97) * 12.9898 + Math.round(y * 97) * 78.233 + Math.round(z * 97) * 37.719) * 43758.5453;
    const r = 0.72 + 0.5 * (h - Math.floor(h));
    p.setXYZ(i, x * r * 1.2, y * r * 0.78, z * r);
  }
  g.computeVertexNormals();
  return g;
}

// Gaïa's Téléportation, its steps (s): slower than they were, so she never goes or comes all at once (the user 19/12:
// « Gaïa ne doit pas disparaître / apparaître d'un seul coup »).
export const ARRIVAL = { fade: 0.55, drop: 0.9, sweep: 1.1, solid: 0.9 };
/** A shot's colour by the shooter's camp: Humans' powder orange, Isdaris' cyan light, Z's green, the Gods' gold. */
/**
 * What a Human weapon throws (the balancer, 2026-11-23: each its own look, the camp's orange running through them all).
 * balle: rifles and guns; dard: the Soigneur's injector; grenade, fiole, bombe: lobbed (Phalangiste, Alchimiste,
 * Réservoir); obus: the Pégase's cannon; roquette: the Tour's anti-air rockets; carreau: the Plésiosaure's ballista;
 * rocher: the Ankylosaure's Trébuchet; flamme: a flamethrower at arm's length (none since the Belluaire rides, 07/12).
 */
type Ammo = 'gifle' | 'balle' | 'dard' | 'grenade' | 'fiole' | 'bombe' | 'obus' | 'roquette' | 'carreau' | 'rocher' | 'flamme' | 'obusz' | 'orbepsy' | 'disque' | 'plasma' | 'lance' | 'feu' | 'epine' | 'fusee' | 'obusvert' | 'trait' | 'roquettez';
const AMMO: Record<string, Ammo> = {
  auxiliaire: 'balle', scarabee: 'balle', bourdon: 'fusee', soigneur: 'dard', phalangiste: 'grenade', alchimiste: 'fiole', cuve: 'bombe',
  pegase: 'obus', tour: 'roquette', plesiosaure: 'carreau', ankylosaure: 'rocher',
  // the Conseil Itinérant's shells, the Pégase's size as their blow is (24 each; the user 30/12: « Il faut que la taille et
  // l'intensité du rayon soient en rapport avec la force de l'attaque dans l'échelle du jeu. »)
  conseilitinerant: 'obus',
};
/** Lobbed shots: seconds in the air per tile, height of the arc per tile, head size, smoke behind. */
const Z_GREEN_LOB = 0x8cff5a;
// The Pégase's shells fly straight, on the line of its cannon (the user 25/12: « Toujours faire en sorte que le canon soit aligné avec l'axe du tir »).
const LOBS: Partial<Record<Ammo, { pace: number; arc: number; size: number; smoke: number; color: number }>> = {
  grenade: { pace: 0.09, arc: 0.28, size: 0.16, smoke: 220, color: 0xb0a492 },
  fiole: { pace: 0.1, arc: 0.32, size: 0.3, smoke: 0, color: 0x9aff6a },
  bombe: { pace: 0.11, arc: 0.4, size: 0.42, smoke: 10, color: 0xffa040 },
  obus: { pace: 0.035, arc: 0, size: 0.36, smoke: 14, color: 0xffc060 },
  rocher: { pace: 0.12, arc: 0.45, size: 0.5, smoke: 24, color: 0x8a7a62 },
  roquette: { pace: 0.06, arc: 0.04, size: 0.3, smoke: 30, color: 0xffa040 },
  obusz: { pace: 0.09, arc: 0.3, size: 0.4, smoke: 16, color: Z_GREEN_LOB },
  orbepsy: { pace: 0.08, arc: 0.08, size: 0.34, smoke: 0, color: 0xb88aff },
  disque: { pace: 0.05, arc: 0.02, size: 0.3, smoke: 0, color: 0x5ae0ff },
  plasma: { pace: 0.09, arc: 0.25, size: 0.42, smoke: 0, color: 0x8ad8ff },
  lance: { pace: 0.05, arc: 0.08, size: 0.1, smoke: 0, color: 0xfff0c0 },
  feu: { pace: 0.08, arc: 0.1, size: 0.65, smoke: 20, color: 0xff7a20 },
  gifle: { pace: 0, arc: 0, size: 0.1, smoke: 0, color: 0x7a5230 },
  epine: { pace: 0.06, arc: 0.12, size: 0.1, smoke: 0, color: 0x7a8a40 },
  // Solid missiles drawn as models (Effects.missile), their trails their own (flyLob), backlog 405-407 and 424 (22/12).
  fusee: { pace: 0.05, arc: 0, size: 0.15, smoke: 34, color: 0xd8e07a },
  obusvert: { pace: 0.04, arc: 0, size: 0.3, smoke: 26, color: 0x9aff4a },
  trait: { pace: 0.06, arc: 0, size: 0.12, smoke: 10, color: 0xf0e4cc },
  roquettez: { pace: 0.07, arc: 0.3, size: 0.25, smoke: 0, color: 0xffa040 },
};

/** How steeply the Réservoir's gas sets off (its rise over its run): over the beast's head. */
const GAS_RISE = 0.22;
/** Seconds the Réservoir's jet of acid takes to its target (the flight its round had), for a distance times its pace. */
const jetFlight = (paced: number) => Math.max(0.15, paced);
/** The speed a drop leaves `from` at to fall on `to` after a flight of `T` seconds (humanfx.ts Drops: they fall at 14 a second). */
function jetLaunch(from: Vector3, to: Vector3, T: number, out: Vector3): Vector3 {
  out.subVectors(to, from).divideScalar(T);
  out.y += 0.5 * 14 * T;
  return out;
}
/** How far over the relief in its way a jet of acid passes (tiles): its drops scatter round its arc. */
const JET_CLEAR = 0.35;
/** Seconds the Réservoir's Acide dissolvant takes to its target. */
const ACID_T = 0.32;
/**
 * The flight of a jet of acid from `from` to `to`: `T` seconds, longer and so higher only where the ground between them
 * would stand in its arc (755, the user 31/12: « le jet qui traverse une falaise »).
 */
export function jetOver(from: Vector3, to: Vector3, T: number, ground?: (x: number, z: number) => number): number {
  let long = T * T;
  for (let i = 1; ground && i < 32; i++) {
    const k = i / 32;
    // at fraction k its arc is 7·T²·k(1−k) over the straight line
    const short = ground(from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k) - (from.y + (to.y - from.y) * k);
    if (short + JET_CLEAR > 7 * long * k * (1 - k)) long = (short + JET_CLEAR) / (7 * k * (1 - k));
  }
  return long === T * T ? T : Math.sqrt(long);
}
/** How much of its scatter a jet keeps: raised over a relief it flies longer, and its drops must all clear it. */
const jetTight = (low: number, T: number) => (T > low ? 0.5 * (low / T) ** 2 : 1);
/** Whether a drop thrown aside from its jet would enter a relief standing over the ground it falls on (`floor`) within `T` seconds. */
function jetHits(from: Vector3, vel: Vector3, T: number, floor: number, ground: (x: number, z: number) => number): boolean {
  for (let i = 1; i < 48; i++) {
    const t = (T * i) / 48;
    const land = ground(from.x + vel.x * t, from.z + vel.z * t);
    if (land > floor + 0.3 && from.y + vel.y * t - 7 * t * t < land + 0.05) return true;
  }
  return false;
}
/** Where a drop left at `vel` is after `t` seconds. */
const jetAt = (from: Vector3, vel: Vector3, t: number) => from.clone().addScaledVector(vel, t).setY(from.y + vel.y * t - 7 * t * t);
/**
 * Where a lobbed Human round sets off from `from` to `to` (a unit direction into `out`): the start of its arc as
 * `lobs` draws it (at fraction k of the way, 4·arc·k(1−k) above the straight line), so a gunner can raise its barrel
 * along it. Undefined for a weapon that does not lob. `ground`: the relief a jet of acid rises over (jetOver).
 */
export function lobLaunch(type: string, from: Vector3, to: Vector3, out: Vector3, ground?: (x: number, z: number) => number): Vector3 | undefined {
  const lob = LOBS[AMMO[type]];
  if (!lob) return undefined;
  if (type === 'cuve') return jetLaunch(from, to, jetOver(from, to, jetFlight(from.distanceTo(to) * lob.pace), ground), out).normalize(); // its jet of acid, not a round
  const arc = Math.max(0.3, from.distanceTo(to) * lob.arc);
  return out.subVectors(to, from).setY(to.y - from.y + 4 * arc).normalize();
}
/**
 * How far a Baliste is into its Tir d'obus énergétique's 3 s (0 to 1), or -1 when it gathers none: nothing for its plain
 * shots (Adrien 22/12, backlog 550). Told by the shell it has under way, of the same clock as its recharge.
 */
export function obusCharge(e: Entity, world: Pick<World, 'shells' | 'tick' | 'entities'>): number {
  return obusUnderWay(e, world)?.k ?? -1;
}
/** The Baliste each Tir d'obus came from, by its id (0: gone before it was looked for): the shell itself does not say. */
const OBUS_FROM = new WeakMap<World['shells'][number], number>();
/** Whether shell `s` lands when Baliste `e`'s recharge says its own does. */
const obusTimed = (e: Entity, s: World['shells'][number], tick: number) => s.owner === e.owner && s.hits === 2 && Math.abs(s.next - tick - (e.abilityCd - ticks(BALANCE.abilities.tirobus.cooldown))) <= 1;
/**
 * Each new shell given to its Baliste, once for all: two landing on the same tick were swapped when one Baliste was
 * looked at without the other (hidden by the fog). The rule lists shells as they are ordered: the Baliste rooted the
 * longest first, those of the same tick in the entities' order.
 */
function obusShare(world: Pick<World, 'shells' | 'tick' | 'entities'>): void {
  const fresh = world.shells.filter((s) => !OBUS_FROM.has(s));
  if (!fresh.length) return;
  const given = new Set(world.shells.map((s) => OBUS_FROM.get(s)));
  const free = [...world.entities.values()].filter((e) => e.type === 'baliste' && !given.has(e.id)).sort((a, b) => a.rooted - b.rooted);
  for (const s of fresh) {
    const i = free.findIndex((e) => obusTimed(e, s, world.tick));
    OBUS_FROM.set(s, i < 0 ? 0 : free.splice(i, 1)[0].id);
  }
}
/** The shell a Baliste gathers (as obusCharge, `k` how far), and the ticks it will fly (the rule's own speed). */
export function obusUnderWay(e: Entity, world: Pick<World, 'shells' | 'tick' | 'entities'>): { k: number; shell: World['shells'][number]; flight: number } | undefined {
  const ab = BALANCE.abilities.tirobus;
  if (e.type !== 'baliste' || e.abilityCd <= ticks(ab.cooldown)) return undefined;
  const left = e.abilityCd - ticks(ab.cooldown); // to the impact
  obusShare(world);
  const s = world.shells.find((s) => OBUS_FROM.get(s) === e.id && obusTimed(e, s, world.tick));
  if (!s) return undefined;
  const flight = Math.max(1, ticks(Math.hypot(s.x - e.x, s.y - e.y) / FP / ab.speed));
  const charge = left - flight; // to the shot
  return charge > 0 ? { k: Math.max(0, 1 - charge / ticks(ab.duration)), shell: s, flight } : undefined;
}
/**
 * Where a Baliste faces for its Tir d'obus énergétique (Adrien 23/12: « Veiller à ce que la Baliste se tourne vers la zone
 * visée »): the zone's middle, from the order to its second wave; `k` how far it is into its charge, 1 once it has fired.
 * `had`: its shell as last found. An enemy who does not see the zone's middle (`told`) is told nothing before the shell
 * leaves, as of the order itself (castSeen). Once fired, a new foe or a move has it look elsewhere (`busy`).
 */
export function obusFacing(e: Entity, world: Pick<World, 'shells' | 'tick' | 'entities'>, had: World['shells'][number] | undefined, told: (x: number, y: number) => boolean, busy: boolean): { shell: World['shells'][number]; k: number; turn: boolean } | undefined {
  if (e.type !== 'baliste') return undefined;
  const way = obusUnderWay(e, world);
  const shell = way?.shell ?? had;
  if (!shell || !world.shells.includes(shell)) return undefined;
  return { shell, k: way?.k ?? 1, turn: way ? told(shell.x, shell.y) : !busy };
}
/** The waves a Tir d'obus cast at (x, y) has still to strike: 2 at the order, 1 then 0 as each lands. */
const obusLeft = (c: { x: number; y: number }, shells: World['shells']) => Math.max(0, ...shells.filter((s) => s.x === c.x && s.y === c.y).map((s) => s.hits));
/**
 * Whether a cast is shown and heard: its middle seen. A Tir d'obus's two waves on the ground, to whoever sees any of the
 * zone too: a unit caught at its edge may not see its middle (Adrien 23/12). Not its order, which would warn of the shell.
 */
export function castSeen(c: World['casts'][number], shells: World['shells'], seen: (x: number, y: number) => boolean): boolean {
  if (seen(c.x, c.y)) return true;
  if (c.kind !== 'tirobus' || obusLeft(c, shells) === 2) return false;
  const R = BALANCE.abilities.tirobus.radius * FP;
  return [0, 1, 2, 3, 4, 5, 6, 7].some((i) => seen(c.x + R * Math.cos((i * Math.PI) / 4), c.y + R * Math.sin((i * Math.PI) / 4)));
}
/** The Baliste's barrel, base to mouth (tiles). */
const BARREL = 2.5;
/** The ring up it (Effects.obusRing): how long before the shell leaves it starts (ticks), and how far back of the mouth, at the blue collar. */
const OBUS_RING = ticks(0.8);
const OBUS_RING_FROM = 1.9;
/** How far the shell's sheath, wake and light spill round it (tiles). */
const OBUS_SPILL = 1.2;
/** When each Plésiosaure last loosed its bolt (performance.now), to show the next one laid on its crossbow once wound. */
const PLESIO_SHOT = new Map<number, number>();
/** How long its crossbow takes to be wound and loaded again after a shot (ms; render/units.ts crossbowKick rearms in 1 s). */
const PLESIO_RELOAD_MS = 1100;
/** The bolt's own scale (the user 23/12: « Diminuer la taille du carreau »), and how far its middle sits behind its head. */
const BOLT_SCALE = 0.7;
const BOLT_BACK = 0.3 * BOLT_SCALE;
/** The fire auras (render/fireaura.ts) of the Minotaure Roi's axe: their own ids, by the unit's. */
const AXE_FIRE_ID = -5_000_000;
/** The Minotaure Roi's axe head at rest (model frame, minotaureroi-meshy.glb): its two edges and its far end (Effects.axeFire). */
const AXE_HEAD: [number, number, number][] = [[-0.66, 0.31, 0.04], [-0.66, 0.31, 0.33], [-0.63, 0.06, 0.19]];
/** The Z's green, and its hot core. */
const Z_GREEN = 0x8cff5a;
/** The Arc's and the Laser's own lights (tools/blender/z_armes.py eclair_arme, cyan_arme), for their shots; the Arc's with
 * less red than its model's: a shot adds its light to the ground's, and turned mauve on the sand. */
const ARC_BLUE = 0x40b0ff;
const LASER_CYAN = 0x3ff3ed;
/** How long the Laser's beam lasts (s). */
const LASER_LIFE = 0.25;
/** How long an Arc's shot holds (s), and how often its jaws' halo is laid anew. */
const ARC_HOLD = 0.42;
const ARC_GLOW = 0.035;
/** How long a Réparateur's beam is held after a mend (s): past the second to the next, so it never breaks while it mends. */
const REPAIR_HOLD = 1.15;
/** The threads of a unit going into a Portail's slit or out of it: deep blue, a lighter blue, near white. */
const SLIT_TINT = [0x1a5cff, 0x5a9cff, 0xd0e4ff];
const UP = new Vector3(0, 1, 0);
/** Dieux fighters whose blow has its own matter where it lands (Effects.matterBlow). */
/** Osiris's fluorescent green (his blow's beam, his Aura putride's cloud). */
const OSIRIS_GLOW = 0x9affc8;
/**
 * The heads of Osiris's crook and flail, crossed in both fists: their highest points in front (tools/meshy/osirismains.py
 * picks them out), (0.185, 1.387, 0.162) and (-0.18, 1.342, 0.129) m, in the frame compress.sh's quantisation leaves his
 * skin in (public/models/osiris-meshy.glb: x / 0.95, (y - 0.95) / 0.95, z / 0.95).
 */
const OSIRIS_HEADS: [number, number, number][] = [[0.1947, 0.46, 0.1705], [-0.1895, 0.4126, 0.1358]];
const GOD_BLOWS = new Set(['odin', 'athena', 'osiris', 'esprit', 'immortel', 'nain', 'minotaure', 'seth', 'golem']);

/**
 * The Golem fighting with its fists (its second attack, on a foe at hand: Adrien 22/12, 538, « une animation d'attaque
 * au corps à corps sans rocher »), not hurling its boulder: no boulder thrown ahead, a fist blow (render/units.ts).
 */
export function golemMelee(world: World, e: Entity): boolean {
  const o = e.order;
  const t = o && (o.kind === 'attack' || o.kind === 'attackMove') && o.target ? world.entities.get(o.target) : undefined;
  const a = world.weapon(e);
  return !!t && !!a && isMelee(against(a, t));
}
/** Athéna's cyan, and when her spear's point strikes the ground after her hit lands (s): STRIKES.athena's sweep × hold
 * (render/units.ts). */
const ATHENA_CYAN = 0x1fd8ff;
const ATHENA_IMPACT = 0.22 * 0.6;
/** Human blows at arm's length with their own matter where they land (Effects.matterBlow). */
const HUMAN_BLOWS = new Set(['serf', 'cadavre', 'legionnaire', 'allosaure', 'ankylosaure']);
const SHOT_COLORS: Record<string, number> = { humains: 0xffa040, isdaris: 0x5ae0ff, z: 0x8cff5a, dieux: 0xffe28a };
/** The Lance-flammes' cooldown (seconds, a shot keeps its jet going that long). */
const FLAME_COOLDOWN = BALANCE.weapons.flammes.cooldown;
const BUILDING_SIZES: Record<string, number> = { conseil: 5, grandconseil: 5, caserne: 3, grenier: 2, mine: 3 };

/** Soft round sprite textures, drawn once. */
/** A soft round light for the ground: bright in the middle, fading smoothly (eased) to nothing at the edge. */
function poolTexture(size = 128): HTMLCanvasElement {
  const [c, ctx] = canvas2d(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${((1 - i / 8) ** 2).toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function blob(inner: string, outer: string, size = 64, noisy = false): HTMLCanvasElement {
  const [c, ctx] = canvas2d(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  if (noisy) {
    // Break the smoke's perfect circle with darker lumps.
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, Math.random() * size * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

/** The Transfusion's colour (after Soraka's Astral Infusion), and the seconds of healing lights round the god it reaches. */
const INFUSION = 0x2dff8a;
const INFUSED = 2;

/** The colours of what helps or harms a unit, as the Dissipation's shards show them torn off. */
const wornColours = (e: Entity): number[] => {
  const c: number[] = [];
  if (e.skin > 0) c.push(0xc8a878);
  if (e.ferveur > 0) c.push(0xffb030);
  if (e.war > 0) c.push(0xff5a30);
  if (e.camo > 0) c.push(0xc0a8ff);
  if (e.reflect > 0) c.push(0x60e8ff);
  if (e.invuln > 0) c.push(0xfff0a0);
  if (e.boost > 0) c.push(0x9aff60);
  if (e.poison > 0) c.push(0x8ee040);
  return c;
};

/**
 * The Accumulateur that cast at `c` this tick. The nearest one could be another, resting, out of energy or the enemy's,
 * and the beam left from it: only the caster has its rest (sim spendMana, 1 s) just begun.
 */
export function spindleCaster(entities: Iterable<Entity>, c: { x: number; y: number }): Entity | undefined {
  let best: Entity | undefined, near = Infinity;
  for (const e of entities) {
    if (e.kit !== 'accumulateur' || e.hp <= 0 || e.abilityCd < ticks(1) - 1) continue;
    const far = Math.hypot(e.x - c.x, e.y - c.y);
    if (far < near) [best, near] = [e, far];
  }
  return best;
}

/** Rayon de mort (équilibreur 01/12): the shots of its hops this tick, from Hadès to his first victim, then victim to victim. */
export function deathChain(casts: readonly { kind: string; x: number; y: number }[], shots: readonly Shot[]): Set<Shot> {
  const chain = new Set<Shot>();
  for (const c of casts) {
    if (c.kind !== 'rayonmort') continue;
    let [fx, fy] = [c.x, c.y];
    for (const s of shots) {
      if (s.type || s.kind !== 'ranged' || chain.has(s) || s.x1 !== fx || s.y1 !== fy) continue;
      chain.add(s);
      [fx, fy] = [s.x2, s.y2];
    }
  }
  return chain;
}

/**
 * Shots whose missile flies long enough to land well after its blow, which the simulation deals at the shot's tick:
 * seconds of flight. Launched ahead instead, when the shooter's cooldown has as many ticks left as the flight lasts,
 * at the target it will pick, following that target, so they land on the very tick of the blow (the user's report,
 * 2026-12-02: the Yggdrasill protecteur's thorns struck after their damage). Render only.
 */
/** Share of BLOOM_S already gone when a Branche's morph ends, its tree drawn whole by then (treeMotes). */
const TREE_DONE = 0.5;
// (the Protecteur: its spire drawn back and thrown, SHOT_HIT, then its thorns' flight, 589)
const AHEAD: Record<string, number> = { branche: SLAP_HIT, protecteur: SHOT_HIT + 0.5, furieux: 0.5, elementaire: 0.3, golem: 0.6 };
/** A missile in flight, as the lobs and the burrowing roots both are. */
type Flying = { age: number; flight: number; to: Vector3; solid?: Object3D };

/** Fire colours: Human scrap burns orange with black smoke, Isdaris plasma blue with pale smoke. */
const FIRE = {
  human: { body: [0xff6a10, 0xff8c1a], core: 0xffd27a, tips: 0xc8261a, embers: [0xffb347, 0xff7a2a], smoke: [0x2a2522, 0x3d3631], glow: 0xff6a1f },
  isdaris: { body: [0x2a7cff, 0x4fa8ff], core: 0xd8f4ff, tips: 0x6a40ff, embers: [0x9fdcff, 0x5ab8ff], smoke: [0x4a5260, 0x5d6573], glow: 0x3f8cff },
};

/** The embers of a building's tinted flames (WRECKS tint). */
const EMBERS: Record<FireTint, number[]> = { bleu: FIRE.isdaris.embers, vert: [0x9dff8a, 0x3fd84a] };

/** A painted tongue of fire (public/textures/fx-langue.png, Meshy nano-banana-pro, white on black): its light becomes its
 * opacity, so the game's fire colours tint it. The drawn flame stands in until it has loaded; `loaded` then lays the
 * atlas out again. */
function tongue(loaded: () => void): HTMLCanvasElement {
  const c = flame();
  const img = new Image();
  img.onload = () => {
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0); // flame() leaves its own on
    // A margin all round, or its tip would touch the next picture in the atlas and be cut square.
    const m = c.width * 0.04;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, c.width, c.height);
    // Blurred a little: its painted rim reads as a hard disc at the particles' size.
    ctx.filter = `blur(${c.width / 24}px)`;
    ctx.drawImage(img, m, m, c.width - 2 * m, c.height - 2 * m);
    ctx.filter = 'none';
    const px = ctx.getImageData(0, 0, c.width, c.height);
    // Light to opacity, falling off fast: a solid core would read as a cut-out disc once many overlap.
    for (let i = 0; i < px.data.length; i += 4) {
      // Darker towards its edges and its licks, so a tinted particle keeps the painted flame's shading.
      const l = px.data[i] / 255;
      [px.data[i], px.data[i + 1], px.data[i + 2], px.data[i + 3]] = [110 + 145 * l, 110 + 145 * l, 110 + 145 * l, Math.min(255, 330 * Math.pow(l, 1.4))];
    }
    ctx.putImageData(px, 0, 0);
    loaded();
  };
  img.src = `${import.meta.env.BASE_URL}textures/fx-langue.png`;
  return c;
}

/** A tongue of flame: bright at the bottom, tapering upwards, soft edged. */
function flame(size = 64): HTMLCanvasElement {
  const [c, ctx] = canvas2d(size);
  ctx.translate(size / 2, size * 0.68);
  ctx.scale(0.55, 1); // narrower than tall
  const g = ctx.createRadialGradient(0, 0, 0, 0, -size * 0.12, size * 0.6);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -size * 0.12, size * 0.5, size * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** The mark a unit leaves where it died, as an alpha picture (its colour stays the decal's): an uneven blot with a
 * soft rim (`blot`) or a smaller blot with drops thrown round it (`splash`). Drawn once, from a fixed seed. */
const STAIN: 'blot' | 'splash' = 'blot';
/** A scorch mark's shape (alpha): a dark heart and soot thrown out in uneven rays, as an explosion leaves it. */
function scorchTexture(): CanvasTexture {
  const n = 256;
  const [c, g] = canvas2d(n);
  let seed = 203;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  g.translate(n / 2, n / 2);
  const heart = g.createRadialGradient(0, 0, 0, 0, 0, n * 0.3);
  heart.addColorStop(0, 'rgba(255,255,255,0.95)');
  heart.addColorStop(0.55, 'rgba(255,255,255,0.8)');
  heart.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = heart;
  g.fillRect(-n / 2, -n / 2, n, n);
  // rays: thin wedges of soot, long and short, fading out
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, len = n * (0.22 + rnd() * 0.26), w = 0.03 + rnd() * 0.07;
    const ray = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
    ray.addColorStop(0, `rgba(255,255,255,${0.35 + rnd() * 0.4})`);
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(Math.cos(a - w) * n * 0.08, Math.sin(a - w) * n * 0.08);
    g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    g.lineTo(Math.cos(a + w) * n * 0.08, Math.sin(a + w) * n * 0.08);
    g.fill();
  }
  return new KeptTexture(c);
}

function stainTexture(): CanvasTexture {
  const n = 128;
  const [c, g] = canvas2d(n);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spot = (a: number, d: number, r: number, alpha: number) => {
    const x = n / 2 + Math.cos(a) * d;
    const y = n / 2 + Math.sin(a) * d;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.8, `rgba(255,255,255,${alpha * 0.9})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  if (STAIN === 'blot') {
    // Lobes round the middle make the rim uneven; none reaches the disc's edge.
    for (let i = 0; i < 9; i++) spot(rnd() * Math.PI * 2, n * (0.06 + rnd() * 0.12), n * (0.12 + rnd() * 0.1), 0.7);
    spot(0, 0, n * 0.2, 0.8);
  } else {
    for (let i = 0; i < 6; i++) spot(rnd() * Math.PI * 2, n * (0.03 + rnd() * 0.06), n * (0.1 + rnd() * 0.06), 0.8);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const d = n * (0.2 + rnd() * 0.24);
      const r = n * (0.015 + rnd() * 0.03);
      spot(a, d, r, 0.9);
      if (rnd() < 0.5) spot(a, d - r * 1.8, r * 0.6, 0.8);
    }
  }
  return new KeptTexture(c);
}

interface Decal {
  mesh: Mesh;
  age: number;
  life: number;
}

interface Debris {
  mesh: Mesh;
  vel: Vector3;
  spin: Vector3;
  age: number;
}

/** The ray that finds where a blow or the acid lands. three.js throws on a Sprite (a halo in a model) met by a ray with no camera; any camera will do, sprites are passed over. */
export const effectsRay = (): Raycaster => Object.assign(new Raycaster(), { camera: new PerspectiveCamera() });

/** The whole view `model` belongs to, scaffolding included: its ancestor laid in `scene` itself. */
function viewOf(model: Object3D | undefined, scene: Object3D): Object3D | undefined {
  while (model?.parent && model.parent !== scene) model = model.parent;
  return model;
}

/**
 * Particle effects: muzzle flashes, tracers, sparks, heal glints, dust, explosions, smoke and fire.
 * Only what the player can see is spawned.
 */
/** What the spells of `faction` draw with materials made at their cast, for the warm-up in play
 * (prewarm.ts LateWarm): each laid once by the class that draws it in play, off any scene. */
export function spellSamples(faction: string): Object3D[] {
  const s = new Scene();
  const [o, up] = [new Vector3(), new Vector3(0, 1, 0)];
  const holos = (...kinds: Parameters<Holos['put']>[1][]) => {
    const h = new Holos(s);
    for (const kind of kinds) h.put(kind, kind, o, 1, 1, 0);
  };
  if (faction === 'humains') {
    new Nets(s).cast(0, up, o, 1, 1); // Filet
    const gas = new GasClouds(s, () => 0); // Gaz euphorisants
    gas.cast(() => ({ mouth: up, axis: up }), o, 1, 0.01);
    gas.step(1);
  }
  if (faction === 'isdaris') {
    holos('phase', 'veil', 'sphere', 'mark'); // Porte de déphasage, Manteau, Renvoi, Ciblage
    new SmokeWalls(s).put('', o, 1, 1, 0); // Bouclier plasma
    const silence = new Scaffolds(s);
    silence.put('', o, 1, 1);
    silence.step(0); // its bars' colours: a program of its own
  }
  if (faction === 'z') {
    holos('mark'); // Décharge
    new Stasis(s).put(0, o, 1, 1, 0, true); // Gel électronique
  }
  if (faction === 'dieux') {
    new Shafts(s).add(o, 1, 1, 1, 1, 0, 0); // Téléportation of Gaïa
    const rays = new DeathBeams(s); // Rayon de la mort, Transfusion, Dissipation
    rays.beam(up, o, 1, 1, 1);
    rays.comet(up, o, 1, 1, 1);
    rays.shaft(up, o, 1, 1);
    rays.ribbon(o, 1, 1, 1, 1);
    rays.shard(o, up, 1, 1, 1, 0, 1);
    rays.shell(o, 1, 1);
    new SandStorms(s).step([{ key: s, at: o, R: 1, left: 1, sky: true }], 0, true, () => {}); // Tempête
    new FireSheets(s, 2).place(o, 1, 1, 1, 0); // Forme de feu, at full strength, two flames (rootSamples)
    new Owls(s).put(s, o, 1); // Chouette
    s.add(...rootSamples()); // Déraciner
  }
  const laid = [...s.children];
  s.clear();
  for (const root of laid) root.traverse((x) => void (x.frustumCulled = false));
  return laid;
}

export class Effects {
  /** Every particle, one draw call (render/particles.ts). */
  private readonly streaks = new Streaks(MAX_STREAKS);
  private readonly fireAuras: FireAuras;
  /** Destroyed buildings' explosions and the fire on their heaps (render/blast.ts). */
  private readonly blasts: Blasts;
  /** The Charge de napalm's little fires on the ground, drawn as the fire Élémentaire's (FireAuras, by made-up ids). */
  private napalmFires: { id: number; at: Vector3; age: number; life: number; size: number; up?: number; out?: number }[] = [];
  private napalmFireN = 0;
  private readonly raiseCircles: RaiseCircles;
  private readonly sandStorms: SandStorms;
  private readonly groundFx: GroundFx;
  /** Frigg's Soumission: the beam thrown to the one it takes (render/godfx.ts). */
  private readonly tethers: Tethers;
  private readonly fans: Fans;
  private readonly shafts: Shafts;
  private readonly deathBeams: DeathBeams;
  /** The Canon orbital's shots (render/orbital.ts). */
  private readonly orbitals: Orbitals;
  private readonly zShots: ZShots;
  private readonly chips: Chips;
  /** A Kit Réparateur's welding sparks: grains of molten metal. */
  private readonly weldSparks: KitSparks;
  private readonly nets: Nets;
  private readonly drops: Drops;
  /** The Isdaris' holograms (render/isfx.ts Holos): hex grids, geodesic shells, halos, reticles, phase bands. */
  private readonly holos: Holos;
  private readonly burrowMarks: Burrows;
  /** When each Créature went under (lasting's clock, s): its dust settles after. */
  private readonly buriedAt = new Map<number, number>();
  private readonly smokeWalls: SmokeWalls;
  private readonly scaffolds: Scaffolds;
  private readonly locks: Locks;
  /** The player this screen is (main.ts): marks only its owner sees. */
  player = 0;
  /** Spectator or replay (main.ts): every side's secrets shown, the Doubles' hologram among them. */
  allSeeing = false;
  private readonly charts: Charts;
  private readonly pulses: Pulses;
  private readonly stasis: Stasis;
  private readonly fronts: Fronts;
  private readonly nanites: Nanites;
  private readonly field: GravityField;
  private readonly heavies: HeavyUnits;
  /** A unit's drawn model, when it shows (render/units.ts). */
  model: (id: number) => Object3D | undefined = () => undefined;
  private readonly lcd: Lcd;
  /** Things to draw a little later (a bolt's second flicker, a strike after its neighbour): seconds left, what. */
  private later: { t: number; fn: () => void }[] = [];
  /** The Tempêtes de Zeus of the last tick (their strike is told from their leaving), and each one's look so far. */
  /** Gods waiting out their Retour à Asgaard whose rays are up. */
  private readonly homeRays = new Set<number>();
  /** Rayons de mort still on the staff of the Hadès who cast them: their pieces, each with how far along the bolt its
   * ends are (0 at the staff, 1 at the foe), moved with the staff's head while they last. */
  /** Hadès's strikes of mist still held on his bident's head (godShot): their tether's key, its foe's point, time left. */
  private mists: { key: object; id: number; to: Vector3; left: number }[] = [];
  private zeusWas: World['zeus'] = [];
  private readonly zeusLook = new WeakMap<object, { total: number; flash: number }>();
  private readonly hammerFlares: HammerFlares;
  /** Lobbed shots on their way (grenades, flasks, bombs, shells, rockets, stones). */
  private lobs: { ammo: Ammo; from: Vector3; to: Vector3; age: number; flight: number; arc: number; chem: boolean; spill: number; prev?: Vector3; color?: number; solid?: Object3D; seed?: number; bend?: Vector3 }[] = []; // `bend`: from straight at `to` to the way it leaves
  /** Solid projectiles (the Golem's boulder, the Walkyrie's spear): shared geometry and materials, and spears stuck
   * in what they hit a moment. */
  private readonly boulderGeo = rockGeometry();
  private readonly boulderMat = new MeshStandardMaterial({ color: 0x7a6e5e, roughness: 1, flatShading: true });
  private readonly shaftGeo = new CylinderGeometry(0.03, 0.03, 1.3, 6).rotateX(Math.PI / 2);
  private readonly tipGeo = new ConeGeometry(0.07, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.8);
  // The Walkyrie's own spear, the one leaving her hand (render/units.ts throwSpear): pale steel shaft and head.
  private readonly shaftMat = new MeshStandardMaterial({ color: 0xb8bcc8, metalness: 0.5, roughness: 0.45 });
  private readonly tipMat = new MeshStandardMaterial({ color: 0xe8ecf4, emissive: 0x30343c, metalness: 0.85, roughness: 0.25 });
  private stuck: { obj: Object3D; left: number }[] = [];
  /** Vials thrown whole, turning over as they fly (the Régénérant's: the user 07/12, « le projectile doit être une fiole »). */
  private vials: { obj: Group; from: Vector3; vel: Vector3; age: number; flight: number; spin: Vector3; then: () => void; trail?: (at: Vector3, dt: number) => void; own: MeshStandardMaterial[] }[] = [];
  /** The Réanimation's dead rising out of the ground once the vial has broken on them: seconds since, by id (UNDERGROUND sinks them). */
  private raising: { id: number; age: number }[] = [];
  /** Units a thrown flask or vial is still flying to: what it does on them waits for it to land (the user 07/12, Peau de
   * roc and Régénérant: « les effets sur l'unité ne doivent commencer qu'à l'arrivée de la fiole »). */
  private readonly awaiting = new Set<number>();
  /** Acid eating a building (Acide dissolvant): green stains and runs laid on its surface, growing, then fading. */
  private corrosion: { mesh: Mesh; age: number; grow: number; size: number; run: boolean; at: Vector3 }[] = [];
  /** The Acide dissolvant's stream: a tube of liquid along its arc, reaching out, then running out from its source. */
  private readonly stainGeo = new PlaneGeometry(1, 1);
  private readonly runGeo = new PlaneGeometry(1, 1).translate(0, -0.5, 0);
  private readonly ray = effectsRay();
  private readonly canisterGeo = { body: new CylinderGeometry(0.07, 0.07, 0.24, 12), band: new CylinderGeometry(0.076, 0.076, 0.03, 12), cap: new CylinderGeometry(0.03, 0.045, 0.04, 8) };
  private readonly canisterIron = new MeshStandardMaterial({ color: 0x3a3632, roughness: 0.55, metalness: 0.7 });
  private readonly canisterBrass = new MeshStandardMaterial({ color: 0xa8782e, roughness: 0.4, metalness: 0.8 });
  private readonly vialGlass = new MeshStandardMaterial({ color: 0xe8f8f2, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.28 });
  private readonly vialCork = new MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9 });
  private readonly vialGeo = { body: new CylinderGeometry(0.07, 0.07, 0.15, 10), liquid: new CylinderGeometry(0.058, 0.058, 0.11, 10), neck: new CylinderGeometry(0.03, 0.04, 0.07, 8), cork: new CylinderGeometry(0.034, 0.03, 0.04, 8) };
  private spear(): Object3D {
    const g = new Group();
    g.add(new Mesh(this.shaftGeo, this.shaftMat), new Mesh(this.tipGeo, this.tipMat));
    return g;
  }
  /** Solid missiles, built once each and cloned (shared geometry and materials), nose along +Z: flyLob turns them along
   * their flight. fusee: the Bourdon's small brass rocket; obusvert: the Pégase's iron shell with toxic green joints;
   * trait: the Plésiosaure's ballista bolt; roquettez: a Z rocket of rusted iron; grenade: the Phalange's
   * short iron canister, banded in brass. */
  private readonly missiles = new Map<string, Object3D>();
  private missile(kind: 'fusee' | 'obusvert' | 'trait' | 'roquettez' | 'grenade'): Object3D {
    let m = this.missiles.get(kind);
    if (!m) {
      const g = new Group();
      const mat = (color: number, metal: number, rough: number, emissive = 0) => new MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive });
      const along = (geo: BufferGeometry, z: number) => geo.rotateX(Math.PI / 2).translate(0, 0, z);
      const rocket = (len: number, r: number, body: MeshStandardMaterial, nose: MeshStandardMaterial, fin: MeshStandardMaterial) => {
        g.add(new Mesh(along(new CylinderGeometry(r, r, len, 8), 0), body), new Mesh(along(new ConeGeometry(r, len * 0.35, 8), len * 0.675), nose));
        for (let k = 0; k < 3; k++) {
          const f = new Mesh(new BoxGeometry(r * 0.2, r * 1.5, len * 0.22).translate(0, r * 1.2, -len * 0.4), fin);
          f.rotation.z = (k * Math.PI * 2) / 3;
          g.add(f);
        }
      };
      if (kind === 'fusee') rocket(0.26, 0.032, mat(0xa8782e, 0.8, 0.4), mat(0xb83a22, 0.3, 0.5), mat(0x3a3632, 0.7, 0.55));
      else if (kind === 'roquettez') rocket(0.42, 0.055, mat(0x7a4426, 0.45, 0.85), mat(0x4a2e20, 0.5, 0.8), mat(0x5a3422, 0.45, 0.9));
      else if (kind === 'grenade') {
        const iron = mat(0x3a3834, 0.6, 0.6);
        const brass = mat(0xa8782e, 0.8, 0.4);
        g.add(new Mesh(along(new CylinderGeometry(0.062, 0.062, 0.16, 12), 0), iron), new Mesh(along(new SphereGeometry(0.062, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.08), brass));
        g.add(new Mesh(along(new CylinderGeometry(0.068, 0.068, 0.03, 12), -0.05), brass));
      } else if (kind === 'obusvert') {
        const iron = mat(0x3a3632, 0.7, 0.55);
        const glow = mat(0x6adf2a, 0.2, 0.5, 0x4ab81a);
        g.add(new Mesh(along(new CylinderGeometry(0.075, 0.075, 0.26, 12), 0), iron), new Mesh(along(new SphereGeometry(0.075, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.13), iron));
        for (const z of [-0.08, 0.04]) g.add(new Mesh(along(new CylinderGeometry(0.08, 0.08, 0.035, 12), z), glow));
      } else g.add(carreau());
      g.traverse((o) => ((o as Mesh).castShadow = true));
      this.missiles.set(kind, (m = g));
    }
    return m.clone();
  }
  /** A gust of wind on its way: wisps to blow along its path, now and then a leaf or dust carried off. */
  private gust: { at: Vector3; left: number; leaf: boolean; way: Vector3; prev?: Vector3 }[] = [];
  /** Apollon's arrows in flight, with the magic that goes along (Effects.arrowMagic). */
  private arrows: { from: Vector3; dir: Vector3; dist: number; flight: number; age: number; u: number }[] = [];
  /** The Sphinx's streams of sand pouring: from, to, time left, grains owed, and the way its mouth faced. */
  private sands: { id: number; from: Vector3; to: Vector3; left: number; spill: number; out?: Vector3; ribbon?: SandRibbon; lift?: number }[] = [];
  /** Pluies de feu seen (World.rains): where, how wide, the next wave's tick and the wave its meteors were sent for. */
  private fireRains = new Map<object, { x: number; y: number; R: number; next: number; sent: number }>();
  /** Meteors falling on a Pluie de feu: waiting while age < 0, then down along from→to in `flight` seconds. */
  private meteors: { from: Vector3; to: Vector3; age: number; flight: number; size: number; lit?: boolean }[] = [];
  /** The breaths' ribbons, reused (render/sandribbon.ts). */
  private readonly ribbons: SandRibbon[] = [];
  /** Grinding sparks about to skip off the ground where they land (grind). */
  private skips: { at: Vector3; way: Vector3; left: number }[] = [];
  /** The Yggdrasill furieux's roots on their way under the ground, and those bursting out (a mesh rising then sinking). */
  /** Where Hadès and Gaïa stood last tick: where their jumps start from. */
  /** The units a Prêtresse is mending: seconds its grains of light still turn round each one's head. */
  private readonly mended = new Map<number, number>();
  /** The Belluaire's blade where it was last frame (MIASMA), by id. */
  private readonly miasmaAt = new Map<number, Blade>();
  private readonly miasma = new Miasma();
  private readonly gas: GasClouds;
  private readonly rocketTrails = new RocketTrails();
  /** What each unit wore last frame, as colours (the Dissipation's shards take them: by then the sim has cleared it). */
  private readonly wore = new Map<number, number[]>();
  /** Thor's charged blows: who stood charged last tick, and the seconds a charged blow still waits for its hammer to land. */
  private wasCharged = new Set<number>();
  private courroux = 0;
  /** The hammer's head white-hot as the charged blow lands, fading. */
  private whiteHot = 0;
  private readonly crests: Crests;
  /** Gaïa hidden until her bud opens: seconds left, by id. */
  private readonly owls: Owls;
  private readonly godWas = new Map<number, { x: number; y: number }>();
  private tunnels: { id: number; from: Vector3; to: Vector3; age: number; flight: number; mark: number; earth: [number, number] }[] = [];
  private burrows: { from: Vector3; to: Vector3; age: number; flight: number; mark: number; top: number }[] = [];
  /** The Furieux's lianas, wound up round their foe out of the ground under it, and back down. */
  private vines: { obj: Group; age: number }[] = [];
  // the wood of the branch it plunged into the ground (render/units.ts BRANCH_MAT), not green (the user, 09/12)
  private readonly vineMat = new MeshStandardMaterial({ color: 0x9a7048, roughness: 0.95, flatShading: true });
  private readonly spikeGeo = new ConeGeometry(0.065, 0.3, 4).translate(0, 0.15, 0);
  /** Volleys launched ahead (AHEAD), by shooter: its target, the tick of the blow, where the target stood last tick. */
  private readonly ahead = new Map<number, { target: number; due: number; at: Vector3; items: Flying[] }>();
  /** Seconds a tick lasts on screen (game speed included), measured; ticks since the last frame, and that frame's time. */
  private tickLen = 1 / TICK_RATE;
  private ticksSince = 0;
  private sinceTick = 0;
  private readonly thornGeo = new ConeGeometry(0.1, 0.9, 5).rotateX(Math.PI / 2);
  private readonly thornMat = new MeshStandardMaterial({ color: 0x8a9a3a, emissive: 0x2a3a08, roughness: 0.7 });
  /** Frigg's frost bolt on its way: shards and mist to shed along it, and the frost where it lands, in how long. */
  private frost: { at: Vector3; left: number; impact?: boolean }[] = [];
  /** How hard the view shakes (1 at a hammer blow, fading): main.ts nudges the camera by it. */
  quake = 0;
  /** Where the last blow fell: main.ts shakes the view only when it is on screen. */
  readonly quakeAt = new Vector3();
  /** Rounds on their way: where they land, in what colour, in how long. */
  private hits: { at: Vector3; color: number; left: number }[] = [];
  /** Gods dying (godFall): where the light gathers, how tall they stood, how long since, its rays' next time. */
  private falls: { at: Vector3; h: number; age: number; ray: number; done?: boolean }[] = [];
  private fallClock = 0;
  private readonly particles = new Particles([blob('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), blob('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)', 64, true), flame(), tongue(() => this.particles.redraw())], MAX_PARTICLES);
  /** The Aura putride's flies (swarms): one more draw, its own pool, so a few dense clouds leave the effects theirs. */
  private readonly flyAt = new Vector3();
  private readonly still = new Vector3();
  private readonly flyParts = new Particles([blob('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), blob('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)', 64, true), flame(), tongue(() => this.flyParts.redraw())], MAX_FLIES);
  /** Particles flying now (for the telemetry). */
  get live(): number {
    return this.particles.live;
  }
  /** Branches d'Yggdrasill turning Protecteur, by id: -1 while the sim's morph runs, then when the new tree began to open (s); by -id, 1 once its wave is out. */
  private readonly treeMorph = new Map<number, number>();
  /** A morphing Branche's progress, eased (treeMotes). */
  private readonly treeEase = new Map<number, number>();
  /** The camera they face and are sorted for; set by the game. */
  eye: Camera | null = null;
  /** The view and its margin (main.ts, as units.inView): what lives a frame or so need not be made off it. */
  inView: (x: number, z: number) => boolean = () => true;
  private debris: Debris[] = [];
  private decals: Decal[] = [];
  private readonly decalGeo = new CircleGeometry(0.5, 20);
  private readonly stain = stainTexture();
  /** A building's scorch mark: soot rayed out from where it blew up. */
  private readonly scorch = scorchTexture();
  /** The particles' pictures, by their place in the particles' texture. */
  private readonly tex = { glow: 0, smoke: 1, flame: 2, tongue: 3 } as const;
  private readonly debrisGeo = new BoxGeometry(0.12, 0.12, 0.12);
  /** Stone scales on the units under a Peau de roc: one instanced mesh, laid out every frame. */
  private readonly rocks = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ color: 0x5e5a56, roughness: 1, flatShading: true }), MAX_ROCKS);
  private readonly rockM = new Matrix4();
  private readonly rockScale = new Vector3(0.12, 0.072, 0.12);
  private readonly rockSpin = new Euler();
  /** A block of ice round each unit the Glace slows: one instanced mesh, laid out every frame. */
  private readonly ice = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xc8eeff, emissive: 0x2a6a90, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45, depthWrite: false }), MAX_ICE);
  private readonly iceM = new Matrix4();
  private readonly iceScale = new Vector3();
  private readonly debrisMat = new MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.9 });
  /** The light an Esprit casts on the ground under it: flat discs laid on the relief, one instanced mesh, every frame. */
  private readonly pools = new InstancedMesh(
    new CircleGeometry(1, 32).rotateX(-Math.PI / 2),
    // Blended over the ground towards the spirit's light, not added: it brightens dark ground and still tints snow.
    new MeshBasicMaterial({ map: new KeptTexture(poolTexture()), transparent: true, opacity: POOL_ALPHA, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    MAX_POOLS,
  );
  private poolN = 0;
  private readonly poolM = new Matrix4();
  private readonly poolC = new Color();

  /** Share of particles spawned (src/quality.ts): fewer to fill on low-end graphics. */
  density = 1;

  /** Where a building's model tops out (world y), by its id (render/units.ts): an Isdaris tower shoots from its top. */
  top: (id: number) => number | undefined = () => undefined;
  /** A fire Élémentaire's body as drawn (world) and its facing: render/units.ts body. */
  body: (id: number) => { at: Vector3; heading: number } | undefined = () => undefined;
  /** A unit's glow (render/units.ts glow, render/rechargeglow.ts): a fringe of light just past its outline. */
  glow: (id: number, color: number, k: number) => void = () => undefined;
  /** The Baliste's mouth ring lit up k times over (render/units.ts ringAt). */
  mouthRing: (id: number, k: number) => void = () => undefined;
  /** A model's middle as drawn (render/units.ts centre). */
  centre: (id: number) => Vector3 | undefined = () => undefined;
  /** A point on a unit's model (world), its hand say: render/units.ts handAt. */
  hand: (id: number, h: number, side: number, fwd: number, radius: number) => Vector3 | undefined = () => undefined;
  /** Where a bone of a unit's rigged model is now (world): its right hand as it throws, say (render/units.ts boneAt). */
  bone: (id: number, name: string) => Vector3 | undefined = () => undefined;
  /** The Plésiosaure's crossbow as posed: its bolt's head and its rail's back end, both on the line of its shot (render/units.ts bowLineAt). */
  bowLine: (id: number) => { tip: Vector3; tail: Vector3 } | undefined = () => undefined;
  /** Where a point of a rigged model's skin is now (world): its `material` part's vertex nearest `near` (render/units.ts skinAt). */
  skin: (id: number, material: string, near: [number, number, number]) => Vector3 | undefined = () => undefined;
  /** Z Réparateurs' beams held on what they mend, by "healer:mended": seconds left (each mend, once a second, renews it). */
  private readonly repairs = new Map<string, { from: number; to: number; left: number }>();
  /** Gods a Transfusion just reached, by id: seconds of healing lights left round them (Effects.infusion). */
  private readonly infused = new Map<number, number>();
  /** The bolt laid on each Plésiosaure's crossbow, by its id, and those drawn this frame (Effects.loadedBolt). */
  private readonly loaded = new Map<number, Object3D>();
  private readonly loadedSeen = new Set<number>();
  /** The Baliste's coil of laser light while it gathers its shot (Effects.balisteCharge). */
  private readonly coils: Coils;
  private readonly wakes: Wakes;
  /** The Tirs d'obus gathered or in flight: the mouth each leaves from, the ticks it flies, its mesh once out (Effects.obusFlight). */
  private readonly obus = new Map<World['shells'][number], { id: number; mouth: Vector3; flight: number; mesh?: Object3D; legs?: number }>();
  /** Whether a spot (sim units) is in sight, as of the last tick. */
  private spotSeen: (x: number, y: number) => boolean = () => true;
  /** A Transporteur's engines (render/units.ts nozzlesAt). */
  nozzles: (id: number) => { at: Vector3[]; back: Vector3 } | undefined = () => undefined;
  /** Where each Minotaure Roi's axe head was last frame (world), to see it swing (Effects.axeFire). */
  private readonly axeLast = new Map<number, Vector3>();
  /** Where a Z weapon's muzzle is (world), by the shooter's id (render/units.ts); none if it shows none. */
  muzzle: (id: number, second?: boolean, toward?: Vector3) => Vector3 | undefined = () => undefined;
  /** The Réservoir's cannon laid along a jet (units.ts boreAlong): its mouth once there, and the seconds it takes. */
  boreAlong: (id: number, way: (mouth: Vector3, out: Vector3) => Vector3 | undefined, hold: number) => { mouth: Vector3; wait: number } | undefined = () => undefined;
  /** The same cannon as it is this frame (units.ts boreOf). */
  boreOf: (id: number) => Bore | undefined = () => undefined;
  /** Points along the bolts now crackling between an Arc's jaws (world). */
  arcs: (id: number) => Vector3[] = () => [];
  private arcClock = 0;
  /** The middle of Thor's hammer head (world), as posed: render/units.ts hammerAt. */
  hammer: (id: number) => Vector3 | undefined = () => undefined;
  /** The highest point of a unit's body as posed (world): the point of Odin's lance. */
  tip: (id: number) => Vector3 | undefined = () => undefined;
  /** Where a unit aims its shot (world), by the shooter's id (render/units.ts aimAt): Apollon's arrow at his foe's middle. */
  aimAt: (id: number) => Vector3 | undefined = () => undefined;
  /** How far a unit's body is drawn off its place (world tiles): render/units.ts shift, a drifting body's lag. */
  shift: (id: number) => [number, number] = () => [0, 0];
  /** Which way a unit's mouth faces (world, unit length): render/units.ts mouthDir. */
  mouthDir: (id: number) => Vector3 | undefined = () => undefined;
  /** Where a Z gun points as it is turned now (world), at its foe's distance, by its unit's id: render/units.ts gunPoint. */
  gunPoint: (id: number) => Vector3 | undefined = () => undefined;
  /** Where a unit's foe in reach stands now (world), by the unit's id: render/units.ts foeAt. */
  foeAt: (id: number) => Vector3 | undefined = () => undefined;
  /** Lance-flammes firing, by shooter: from its nozzle to its target until `left` runs out (a shot every cooldown
   * keeps it going), `spill` the particles owed between frames. */
  private readonly jets = new Map<number, { id: number; from: Vector3; to: Vector3; left: number; spill: number; breath?: boolean; reach?: number }>();

  /** Sprites go to `fx` (drawn after ambient occlusion); debris, which casts shadows, to the main scene. */
  /** Concentrations énergétiques standing, and which of them are in sight (as `collect` last saw it). */
  private readonly prisms: Prisms;
  private readonly fieldSeen = new WeakMap<object, boolean>();
  /** Drawn fires (render/firesheet.ts) burning this frame, by who burns; those not kept up a frame are put out. */
  private readonly sheets = new Map<string, { f: FireSheets; seen: boolean }>();

  constructor(fx: Scene, private readonly scene: Scene, private readonly map: GameMap, private readonly audio: Audio) {
    this.coils = new Coils(scene);
    this.wakes = new Wakes(scene);
    this.prisms = new Prisms(scene);
    fx.add(this.particles.mesh);
    fx.add(this.flyParts.mesh);
    fx.add(this.streaks.mesh);
    scene.add(this.miasma.mesh);
    this.gas = new GasClouds(scene, (x, z) => heightAt(this.map, x, z));
    scene.add(this.rocketTrails.mesh);
    this.fireAuras = new FireAuras(fx, scene);
    this.blasts = new Blasts(scene, (id, at, h, r) => this.fireAuras.step(id, at, heightAt(this.map, at.x, at.z), 0, h, r, this.density));
    this.raiseCircles = new RaiseCircles(scene);
    this.sandStorms = new SandStorms(scene);
    this.groundFx = new GroundFx(scene);
    this.tethers = new Tethers(scene);
    this.fans = new Fans(scene);
    this.shafts = new Shafts(scene);
    this.deathBeams = new DeathBeams(scene);
    this.orbitals = new Orbitals(scene, (x, z) => heightAt(this.map, x, z), (x, z) => bumpsAt(this.map, x, z));
    this.zShots = new ZShots(fx);
    this.chips = new Chips(scene);
    this.weldSparks = new KitSparks(scene);
    this.nets = new Nets(scene);
    this.charts = new Charts(scene);
    this.drops = new Drops(scene);
    this.holos = new Holos(scene);
    this.burrowMarks = new Burrows(fx, (x, z) => heightAt(this.map, x, z));
    this.smokeWalls = new SmokeWalls(scene);
    this.scaffolds = new Scaffolds(scene);
    this.locks = new Locks(scene);
    this.pulses = new Pulses(scene);
    this.stasis = new Stasis(scene);
    this.fronts = new Fronts(scene);
    this.nanites = new Nanites(scene, (x, z) => heightAt(this.map, x, z));
    this.field = new GravityField(scene);
    this.heavies = new HeavyUnits(scene);
    this.lcd = new Lcd(scene);
    this.owls = new Owls(scene);
    this.crests = new Crests(scene);
    this.hammerFlares = new HammerFlares(fx, scene);
    this.rocks.count = 0;
    this.rocks.frustumCulled = false;
    scene.add(this.rocks);
    this.ice.count = 0;
    this.ice.frustumCulled = false;
    scene.add(this.ice);
    this.pools.count = 0;
    this.pools.frustumCulled = false;
    this.pools.renderOrder = -2; // before the Dieux units' light (groundglow.ts, -1), which brightens it as it does the ground
    scene.add(this.pools); // with the ground, whose depth the fx pass (after the AO) has lost
  }

  /** One particle, one streak and the ground stains, as the effects draw them, for the warm-up to compile their programs
   * (render/prewarm.ts): the abilities' clouds, rings and stains then cost no shader compile in play. With `humans`
   * (a Human player in the match), the Observation céleste's sky chart too: its pictures cost the load, not the first cast.
   * With `isdaris`, the Canon orbital. The other spells' are readied in play (spellSamples). */
  samples(at: Vector3, humans = false, isdaris = false): Object3D[] {
    // The particles' own geometry and material (kept: the warm-up must not free them).
    const sprite = new Mesh(this.particles.mesh.geometry, this.particles.mesh.material);
    sprite.frustumCulled = false;
    sprite.userData.keep = true;
    // The shots' streaks (beams, tracers, sparks): drawn in `fx`, their program compiled here with the rest (kept too).
    const streak = new Mesh(this.streaks.mesh.geometry, this.streaks.mesh.material);
    streak.frustumCulled = false;
    streak.userData.keep = true;
    // The stains' materials are kept: freeing them would free their programs, which the first stain then recompiled.
    const stain = new Mesh(this.decalGeo, new MeshBasicMaterial({ color: 0x2c4a0c, transparent: true, opacity: 0.6, depthWrite: false }));
    stain.userData.keep = true;
    // The mark a unit leaves where it died: its own program (an alpha picture).
    const mark = new Mesh(this.decalGeo, new MeshBasicMaterial({ color: 0x2a1a12, alphaMap: this.stain, transparent: true, opacity: 0.6, depthWrite: false }));
    mark.userData.keep = true;
    // A wreck's flying bit too (it casts a shadow: the depth program with it).
    const bit = new Mesh(this.debrisGeo, this.debrisMat);
    bit.castShadow = true;
    bit.userData.keep = true;
    sprite.position.copy(at);
    streak.position.copy(at);
    stain.position.copy(at);
    mark.position.copy(at);
    bit.position.copy(at);
    const charts = humans ? this.charts.samples() : [];
    const orbital = isdaris ? this.orbitals.samples() : [];
    for (const c of [...charts, ...orbital]) c.position.copy(at);
    // A destroyed building's blast on the ground and the flames of its burning heap (render/blast.ts, fireaura.ts).
    const fire = [...this.blasts.samples(), this.fireAuras.sample(), ...this.zShots.samples()];
    for (const o of fire) o.position.copy(at);
    // The Baliste's shell (its coil and its wake keep a hidden one in the scene).
    const shell = obusMesh();
    shell.userData.keep = true;
    shell.position.copy(at);
    return [sprite, streak, stain, mark, bit, shell, Prisms.sample(), ...charts, ...orbital, ...fire];
  }

  /** Collects the effects of the tick that just ran. */
  /** Whether the player sees a unit (cloaked or burrowed ones only once detected), for this collect's effects. */
  private seesUnit?: (id: number) => boolean;

  collect(world: World, seen: (x: number, y: number) => boolean, seesUnit?: (id: number) => boolean): void {
    this.seesUnit = seesUnit;
    this.spotSeen = seen;
    this.ticksSince++;
    const chain = deathChain(world.casts, world.shots);
    // each victim's blow (combat.ts hit) is a shot of Hadès's own as well: not his attack's mist on top of the ray
    const struck = new Set([...chain].map((s) => `${s.x2},${s.y2}`));
    const foudre = world.casts.some((c) => c.kind === 'foudre');
    const transfusion = world.casts.some((c) => c.kind === 'transfusion');
    for (const s of world.shots) {
      // Peau de roc's heal line from the sim (the user 07/12: « Il y a son animation d'attaque classique en parallèle, à
      // désactiver »): its pouch thrown from the Soigneur's hand says it all (humanCast), no Soin motes besides.
      if (s.kind === 'heal' && world.casts.some((c) => c.kind === 'peauderoc' && Math.hypot(c.x - s.x2, c.y - s.y2) <= 2 * FP)) continue;
      if (!seen(s.x1, s.y1) && !seen(s.x2, s.y2)) continue;
      if (s.type === 'hades' && struck.has(`${s.x2},${s.y2}`)) continue;
      if (chain.has(s)) {
        // The first hop leaves the head of Hadès's staff (the user 19/12, on the audit: « le sort doit partir du haut du
        // bâton »): any hop from where a Hadès stands, not only the one at the cast's point.
        const hades = [...world.entities.values()].find((e) => e.type === 'hades' && e.x === s.x1 && e.y === s.y1);
        const from = (hades && this.muzzle(hades.id)) || this.at(s.x1, s.y1, 0.6);
        this.deathBeam(from, this.at(s.x2, s.y2, 0.5 + (s.air2 ? this.air(s.x2, s.y2) : 0)), hades?.id);
        continue;
      }
      // Attraper une proie: no tracer from the Belluaire, his net flies there (Effects.humanCast).
      if (s.id === undefined && world.casts.some((c) => c.kind === 'filet' && c.x === s.x2 && c.y === s.y2)) continue;
      // Charge de napalm: the sim's shot only carries its damage; its canister flies there alone (Effects.humanCast; the
      // user 07/12: « une animation de tir laser en parallèle du projectile en cloche »).
      if (s.id === undefined && world.casts.some((c) => c.kind === 'napalm') && [...world.entities.values()].some((e) => e.type === 'phalangiste' && e.x === s.x1 && e.y === s.y1)) continue;
      // Tempête de Zeus, its strike (sim zeusStrike: one shot a body, from the sky): a bolt on each.
      if (s.id === undefined && this.zeusWas.some((z) => z.x === s.x1 && z.y - 8 * FP === s.y1)) {
        if (seen(s.x2, s.y2)) this.later.push({ t: Math.random() * 0.35, fn: () => this.skyBolt(this.at(s.x2, s.y2, 0.05), ZEUS, 1) });
        continue;
      }
      // Transfusion (the user 19/12, after Soraka's Astral Infusion; v6 validated): a thin bright comet from Gaïa to the god.
      if (s.id === undefined && transfusion && [...world.entities.values()].some((e) => e.type === 'gaia' && e.x === s.x1 && e.y === s.y1)) {
        const gaia = [...world.entities.values()].find((e) => e.type === 'gaia' && e.x === s.x1 && e.y === s.y1);
        if (gaia && (seen(s.x1, s.y1) || seen(s.x2, s.y2))) {
          // the god it reached: the one nearest where the shot ends (it may have stepped since)
          const god = [...world.entities.values()]
            .filter((e) => e !== gaia && e.def.kind === 'unit' && e.hp > 0 && !!(e.def as UnitDef).levels && Math.hypot(e.x - s.x2, e.y - s.y2) <= 2 * FP)
            .sort((a, b) => Math.hypot(a.x - s.x2, a.y - s.y2) - Math.hypot(b.x - s.x2, b.y - s.y2))[0];
          const to = this.at(s.x2, s.y2, 1.5);
          // from her breast, on the god's side (her highest point is her floating veil)
          const from = this.at(s.x1, s.y1, 2);
          this.infusion(from.add(to.clone().sub(from).setY(0).setLength(0.7)), to, god?.id);
        }
        continue;
      }
      // Foudre d'Odin (the user 06/12: « un effet plus spectaculaire à l'impact, cf. vidéo »): no line from Odin, a
      // gold bolt from the sky on the target and a red one in its wake, their rings of electricity on the ground.
      if (s.id === undefined && foudre && [...world.entities.values()].some((e) => e.type === 'odin' && e.x === s.x1 && e.y === s.y1)) {
        // At the same time another from his lance up to the sky (the user 06/12, on run 2: « pour qu'on comprenne le
        // rapport »), from its very point (on run 3: « l'éclair ne part pas du haut de la lance »).
        const odin = [...world.entities.values()].find((e) => e.type === 'odin' && e.x === s.x1 && e.y === s.y1);
        if (odin && seen(s.x1, s.y1)) this.skyBolt(this.tip(odin.id) ?? this.at(s.x1, s.y1, 2.8), ODIN_GOLD, 1.3, false);
        if (seen(s.x2, s.y2)) {
          const to = this.at(s.x2, s.y2, 0.05);
          this.skyBolt(to, ODIN_GOLD, 1.5);
          this.later.push({ t: 0.16, fn: () => this.skyBolt(to.clone().add(rnd(0.4).setY(0)), ODIN_RED, 1.1) });
        }
        continue;
      }
      const acid = this.acidOf(s, world);
      if (acid) {
        this.audio.play(s.kind, 0.6);
        this.acidJet(acid, s, world);
        continue;
      }
      const wait = ((s.id !== undefined && FACE_TO.get(s.id)?.fires) || 0) - performance.now() / 1000;
      if (wait > 0) this.later.push({ t: wait, fn: () => void (world.entities.has(s.id!) && this.fire(s, world, seen)) });
      else this.fire(s, world, seen);
    }
    this.launchAhead(world, seen);
    this.trackRains(world, seen);
    this.zeusStrikes(world, seen);
    this.godJumps(world, seen);
    this.wasCharged = new Set([...world.entities.values()].filter((e) => e.charged > 0).map((e) => e.id));
    for (const c of world.casts) {
      if (c.kind !== 'amonra') continue;
      if (!seen(c.x, c.y)) continue;
      // The ray on the zone's heart, and a thinner one on each body it blinds.
      this.sunRay(this.at(c.x, c.y, 0.05), 1);
      // A wide zone (5 tiles round), so its ring of hieroglyphs on the ground at the edge (the user 19/12, on the audit:
      // « Le cercle ne se justifie que si c'est un sort à grande zone »), lit round as the rays come down and gone with
      // them, its life the rays' own (the user 19/12: « Le cercle ne doit apparaître que le temps d'action de l'effet »).
      this.groundFx.burst('hiero', this.at(c.x, c.y, 0.06), (BALANCE.abilities.amonra.radius ?? 5) * 2, 0xffc040, 1.6, 1);
      // Rays falling all over the zone, not only on its heart (the user 19/12: « Les rayons doivent aussi être répartis
      // sur l'ensemble de l'aire affectée »): spread evenly over it (a sunflower's seeds, a little shuffled), one after
      // another within the ring's time; and going out one after another too, each its own while (19/12: « Les rayons
      // doivent disparaître en ordre dispersé, comme leur apparition »).
      const R = (BALANCE.abilities.amonra.radius ?? 5) * 0.88, turn = Math.random() * 6.2832;
      for (let i = 0; i < 11; i++) {
        const d = R * Math.sqrt((i + 0.6) / 11), a = turn + i * 2.39996 + (Math.random() - 0.5) * 0.5;
        const [x, y] = [c.x + Math.cos(a) * d * FP, c.y + Math.sin(a) * d * FP];
        const t = 0.05 + Math.random() * 0.45;
        this.later.push({ t, fn: () => this.sunRay(this.at(x, y, 0.05), 0.55, 0.5 + Math.random() * (1.55 - t - 0.5)) });
      }
      for (const e of world.entities.values()) if (e.blind > 0 && Math.hypot(e.x - c.x, e.y - c.y) <= 6 * FP) this.later.push({ t: 0.15 + Math.random() * 0.35, fn: () => this.sunRay(this.at(e.x, e.y, 0.05), 0.45) });
    }
    for (const c of world.casts) {
      if (c.kind !== 'lumiereardente' || !seen(c.x, c.y)) continue;
      // The zone's reach: by the level of the Apollon nearest the point.
      const apollon = [...world.entities.values()].filter((e) => e.type === 'apollon').sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
      const lum = BALANCE.abilities.lumiereardente;
      this.sunPatch(this.at(c.x, c.y, 0.06), lum.levels?.radius?.[Math.max(0, Math.min(2, (apollon?.lvl ?? 1) - 1))] ?? lum.radius ?? 1.8);
    }
    for (const c of world.casts) {
      if (c.kind === 'napalm' || c.kind === 'impulsion' || c.kind === 'chocmental' || c.kind === 'foudre') this.holds(world, c.kind, c.x, c.y);
      if (!castSeen(c, world.shells, seen)) continue;
      if (c.kind !== 'rappel') this.audio.play(c.kind as Sfx, 0.9); // the recall sounds with its teleport
      // Both mines send the same blast: the Bourdon's alchemical one is the mine that died there this very tick.
      if (this.humanCast(world, c) || this.zCast(world, c) || this.isCast(world, c)) continue;
      if (c.kind === 'tirobus') {
        // told at the order (its shell has its two waves left), then at each wave
        const left = obusLeft(c, world.shells);
        if (left < 2) this.obusWave(this.at(c.x, c.y, 0.06), left === 1);
        continue;
      }
      if (c.kind === 'soumission') {
        this.soumission(world, c);
        continue;
      }
      if (c.kind === 'voile') {
        this.veilCast(world, c);
        continue;
      }
      const alch = c.kind === 'minechimique' && world.deaths.some((d) => d.type === 'minealchimique' && d.x === c.x && d.y === c.y);
      this.ability(c.kind, this.at(c.x, c.y, 0.1), alch);
    }
    // Murs d'énergie: a shimmering curtain of cyan sparks over each tile while it stands (a Concentration énergétique
    // is a prism instead: Effects.isSpells).
    for (const m of world.walls) {
      if (m.field) {
        this.fieldSeen.set(m, m.tiles.some((i) => seen(((i % this.map.width) + 0.5) * FP, (Math.floor(i / this.map.width) + 0.5) * FP)));
        continue;
      }
      for (const i of m.tiles) {
        const [x, y] = [((i % this.map.width) + 0.5) * FP, (Math.floor(i / this.map.width) + 0.5) * FP];
        if (!seen(x, y)) continue;
        const p = this.at(x, y, Math.random() * 1.6).add(new Vector3((Math.random() - 0.5) * 0.9, 0, (Math.random() - 0.5) * 0.9));
        this.spawn(this.tex.glow, 0x5ae8ff, p, new Vector3(0, 0.5, 0), 0.6, 0.55, 0.25, 0.8, 0, true);
      }
    }
    for (const tp of world.teleports) if (seen(tp.x1, tp.y1) || seen(tp.x2, tp.y2)) this.audio.play(tp.phase === 'start' ? 'rappel' : 'arrive');
    for (const d of world.deaths) {
      if (!seen(d.x, d.y)) continue;
      if (d.id !== undefined && world.folded.has(d.id)) continue; // a Porte temporelle shut, not destroyed: no crash
      const size = BUILDING_SIZES[d.type];
      this.audio.play('death', size ? 1.5 : 0.7);
      if (isGod(DEFS[d.type])) continue; // its light (godFall, from render/units.ts), no dust and no blot
      if (DEFS[d.type]?.kind === 'building') {
        // its blast, sparks and scorch mark come with its heap's first frame (RUINS, render/blast.ts); no unit's dust and
        // blot left at its centre (the user 19/12: a dark spot off the heap)
      } else if (d.type === 'elemair') {
        // The air elemental thins into mist where it stood (the user, 04/12: no fall, nothing on the ground): pale puffs
        // swelling and rising, no blast, no debris, no mark.
        for (let i = 0; i < 14; i++) this.spawn(this.tex.smoke, 0xe6eef8, this.at(d.x, d.y, 0.9 + Math.random() * 1.6).add(rnd(0.4)), rnd(0.5).setY(0.4 + Math.random() * 0.6), 1.4 + Math.random() * 0.6, 0.45, 1.4, 0.55, 0, false);
      } else if (d.type === 'plesiosaure') {
        // No machine to blow up (the user 26/12: « enlever les projections de débris : il ne s'agit pas d'un bâtiment »):
        // the living's dust and blot, as its body comes down (units.ts, dying: 14 tiles/s²).
        this.later.push({ t: Math.sqrt(this.air(d.x, d.y) / 14), fn: () => this.lieDown(d) });
      } else if (d.air) {
        // A flyer blows up in the air; its wreck falls with the unit's body.
        this.explosion(this.at(d.x, d.y, this.air(d.x, d.y)), 0.8);
      } else if (d.type !== 'minerai') {
        this.lieDown(d);
      }
    }
    // Rappel: a column of light at the zone and at the Obélisque, a soft one while channelling, a flash on arrival.
    this.gateOut();
    this.gateShut();
    for (const t of world.teleports) {
      if (t.phase === 'end' && this.portalPass(world, t, seen)) continue;
      for (const [x, y] of [[t.x1, t.y1], [t.x2, t.y2]]) if (seen(x, y)) this.column(this.at(x, y, 0.05), t.phase === 'end');
    }
  }

  /** A walk through linked Portails (sim throughPortal, a teleport's end beside a Portail at each end): the unit drawn
   * undone into threads of deep blue light drawn into the first one's slit, its slit flashing; a pulse up that one's
   * column and down the other's; then the unit stepping out of the other's slit (render/units.ts, SLIT_OUT). True when
   * it was one. */
  private portalPass(world: World, t: Teleport, seen: (x: number, y: number) => boolean): boolean {
    const gate = (x: number, y: number) => {
      let best: Entity | undefined;
      let bd = Infinity;
      for (const e of world.entities.values()) {
        if (e.type !== 'portail' || e.owner !== t.owner || e.hp <= 0) continue;
        const d = Math.hypot(e.x - x, e.y - y);
        if (d < bd && d <= ((e.def as BuildingDef).size * 0.75 + 1.5) * FP) [best, bd] = [e, d];
      }
      return best;
    };
    const [p, q] = [gate(t.x1, t.y1), gate(t.x2, t.y2)];
    if (!p || !q || p === q) return false;
    UPLINK_PULSE.set(p.id, 1).set(q.id, -1);
    for (const id of t.ids) SLIT_OUT.set(id, { portal: q.id, wait: 0.45 });
    const slit = SLITS.get(p.id);
    if (seen(t.x1, t.y1) && slit) {
      const from = this.at(t.x1, t.y1, 0.5);
      for (let i = 0; i < 30; i++) {
        const into = slit.lo.clone().lerp(slit.hi, Math.random() * 0.45).lerp(slit.front, 0.5);
        this.streaks.spawn(SLIT_TINT[i % 3], from.clone().add(rnd(0.3)).setY(from.y - 0.4 + Math.random() * 1.0), into, 0.25 + Math.random() * 0.2, 0.08, 0.5, 0.04, 1);
      }
      this.later.push({ t: 0.3, fn: () => this.gateSlit(slit) });
    }
    return true;
  }

  /** A unit stepping out of a Portail's slit (GATE_OUT): the slit flashing, threads of light out of it onto the unit. */
  private gateOut(): void {
    for (const { slit, to } of GATE_OUT.splice(0)) {
      this.gateSlit(slit);
      for (let i = 0; i < 24; i++) {
        const from = slit.lo.clone().lerp(slit.hi, Math.random() * 0.45).lerp(slit.front, 0.5);
        this.streaks.spawn(SLIT_TINT[i % 3], from, to.clone().add(rnd(0.25)).setY(to.y + 0.1 + Math.random() * 0.9), 0.3 + Math.random() * 0.2, 0.1, 0.5, 0.04, 1);
      }
    }
  }

  /** A Porte temporelle come shut (Adrien 23/12): the slit's last line of light, drawn in to its middle, a few threads after it. */
  private gateShut(): void {
    for (const { lo, hi } of GATE_SHUT.splice(0)) {
      const mid = lo.clone().lerp(hi, 0.5);
      // whole at once, over the last of the marble
      this.streaks.spawn(0x1a5cff, lo, hi, 0, 0.24, 0, 0.16, 0.8);
      this.streaks.spawn(0xbff6ff, lo, hi, 0, 0.2, 0, 0.05, 1);
      for (const end of [lo, hi]) {
        this.streaks.spawn(0x1a5cff, end, mid, 0.22, 0.1, 0.9, 0.16, 0.8);
        this.streaks.spawn(0xbff6ff, end, mid, 0.22, 0.1, 0.9, 0.05, 1);
      }
      for (let i = 0; i < 10; i++) {
        const from = lo.clone().lerp(hi, 0.15 + Math.random() * 0.7).add(rnd(0.5));
        this.streaks.spawn(SLIT_TINT[i % 3], from, mid, 0.2 + Math.random() * 0.12, 0.05, 0.3, 0.03, 0.9);
      }
    }
  }

  /** A Portail's slit flaring, foot to top: deep blue, a paler core, gone in a blink. */
  private gateSlit(slit: { front: Vector3; lo: Vector3; hi: Vector3 }): void {
    const [lo, hi] = [slit.lo.clone().lerp(slit.front, 0.6), slit.hi.clone().lerp(slit.front, 0.6)];
    this.streaks.spawn(0x1a5cff, lo, hi, 0, 0.5, 0, 0.26, 0.85);
    this.streaks.spawn(0x3f7fff, lo, hi, 0, 0.35, 0, 0.08, 0.8);
  }

  /** Notes which units a Napalm or a Choc mental (the unit nearest the point), an Impulsion magnétique or Odin's Foudre
   * (every unit of its zone, the Foudre's at its widest) holds. */
  private holds(world: World, kind: 'napalm' | 'impulsion' | 'chocmental' | 'foudre', x: number, y: number): void {
    const r = (kind === 'foudre' ? Math.max(...BALANCE.abilities.foudre.levels.radius) : (BALANCE.abilities[kind].radius ?? 1.5)) * FP;
    const near = [...world.entities.values()].filter((e) => e.def.kind === 'unit' && e.held > 0 && Math.hypot(e.x - x, e.y - y) <= r + e.radius);
    if (kind !== 'impulsion' && kind !== 'foudre') near.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).splice(1);
    for (const e of near) HELD_BY.set(e.id, kind);
  }

  /** A cloud of glows round p: n of them, spread wide, drifting up, each living about `life` seconds. */
  private cloud(p: Vector3, color: number, n: number, spread: number, rise: number, life: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * spread;
      const at = p.clone().add(new Vector3(Math.cos(a) * d, Math.random() * 0.3, Math.sin(a) * d));
      this.spawn(this.tex.glow, color, at, new Vector3((Math.random() - 0.5) * 0.3, rise * (0.5 + Math.random()), (Math.random() - 0.5) * 0.3), life * (0.6 + Math.random() * 0.6), size * 0.5, size, 0.7, 0, true);
    }
  }

  /** A ring of glows of the given radius round p, flaring outwards. */
  private ring(p: Vector3, color: number, radius: number, life: number): void {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const at = p.clone().add(new Vector3(Math.cos(a) * radius, 0.15, Math.sin(a) * radius));
      this.spawn(this.tex.glow, color, at, new Vector3(Math.cos(a) * 0.8, 0.3, Math.sin(a) * 0.8), life, 0.35, 0.15, 0.9, 0, true);
    }
  }

  /** What each ability looks like where it is used; `alch`: a mine blast that is the Bourdon's alchemical mine. */
  /** Hadès's Voyage souterrain: the god who cast it this tick and now stands far from where it stood. */
  private godJumps(world: World, seen: (x: number, y: number) => boolean): void {
    const voyage = world.casts.some((c) => c.kind === 'voyage');
    const teleport = world.casts.some((c) => c.kind === 'teleportgaia');
    for (const e of world.entities.values()) {
      if (e.type !== 'hades' && e.type !== 'gaia') continue;
      const was = this.godWas.get(e.id);
      if (e.type === 'gaia') {
        if (teleport && was && Math.hypot(e.x - was.x, e.y - was.y) > FP && (seen(was.x, was.y) || seen(e.x, e.y))) this.bloom(e.id, this.at(was.x, was.y, 0), this.at(e.x, e.y, 0), e.radius / FP);
        this.godWas.set(e.id, { x: e.x, y: e.y });
        continue;
      }
      if (voyage && was && Math.hypot(e.x - was.x, e.y - was.y) > FP && (seen(was.x, was.y) || seen(e.x, e.y))) this.voyage(e.id, this.at(was.x, was.y, 0), this.at(e.x, e.y, 0));
      this.godWas.set(e.id, { x: e.x, y: e.y });
    }
  }

  /**
   * Voyage souterrain (the user 06/12, on its mock-up: « OK, à adapter à la couleur du sol de chaque biome »): the
   * earth takes Hadès where he stands, a thin line left round the spot; a ridge of loose earth is thrown up along his
   * way under the ground; a heap of it breaks open where he comes up, and he rises out of it. No dark hole (the user on
   * run 2: « je n'aime pas les cercles noirs, l'image que j'avais sélectionnée était plus jolie »). Earth and dust in
   * the colour of the biome's ground.
   */
  private voyage(id: number, from: Vector3, to: Vector3): void {
    // Turned earth: the biome's ground, a little darker and browner, never black.
    const ground = currentBiome().levels[0];
    const earth: [number, number] = [ground.clone().lerp(new Color(0x5a3a1e), 0.55).multiplyScalar(0.5).getHex(), ground.clone().lerp(new Color(0x4a2c14), 0.7).multiplyScalar(0.36).getHex()];
    // Where he went under: a thin line drawn round the spot, a little loose earth, dust.
    this.groundFx.burst('rim', from.clone().setY(from.y + 0.05), 1.9, earth[1], 6, 0.8);
    this.heap(from, earth, 0.5, 14);
    this.tunnels.push({ id, from, to, age: 0, flight: Math.min(1.3, Math.max(0.5, from.distanceTo(to) * 0.07)), mark: 0, earth });
    UNDERGROUND.set(id, 3.2);
  }

  /** A heap of loose earth thrown up at `p` and left there a while: `n` lumps within `R`, the bigger ones in its middle; dust. */
  private heap(p: Vector3, earth: [number, number], R: number, n: number): void {
    for (let i = 0; i < n * Math.max(0.5, this.density); i++) {
      const a = Math.random() * 6.2832, d = R * Math.random() ** 0.8;
      const at = new Vector3(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
      const floor = heightAt(this.map, at.x, at.z) + 0.05 + (1 - d / R) * R * 0.28;
      at.y = floor;
      this.chips.spawn(at, new Vector3(Math.cos(a) * 0.5, 1.2 + Math.random() * 1.8, Math.sin(a) * 0.5), 5.5 + Math.random() * 2, (0.1 + Math.random() * 0.12) * (1.25 - 0.5 * (d / R)), earth[i % 3 ? 0 : 1], 11, 0.65, floor);
    }
    for (let i = 0; i < 4; i++) this.spawn(this.tex.smoke, earth[0], p.clone().add(rnd(R * 0.6).setY(0.2)), rnd(0.5).setY(0.5), 1.1, 0.4, 1, 0.22, 0, false);
  }

  /**
   * Amon-Râ's ray (the user 06/12, his clip amon-ra-rayon): a thin gold ray straight down from the sky, a burst of
   * gold on a small disc where it lands, sparks, then rings widening on the ground.
   */
  private sunRay(p: Vector3, size: number, life = 1.1): void {
    this.shafts.add(p, 0.16 * size, 0.1 * size, 11, life, 0xffc040, 0xfff6d0, 1.3);
    this.shafts.add(p, 0.5 * size, 0.3 * size, 11, life * 0.73, 0xff9a10, 0xffd870, 0.35);
    this.spawn(this.tex.glow, 0xfff0c0, p.clone().setY(p.y + 0.3), new Vector3(), 0.35, 1.2 * size, 3.4 * size, 1, 0, true);
    for (let i = 0; i < 16 * size * this.density; i++) this.spawn(this.tex.glow, i % 3 ? 0xffd060 : 0xffffff, p.clone().setY(p.y + 0.15), rnd(3.2 * size).setY(1.5 + Math.random() * 3), 0.45 + Math.random() * 0.3, 0.1, 0.02, 1, 9, true);
  }

  /**
   * Lumière ardente (the user 06/12: « c'est trop basique que d'avoir un cercle, j'ai une proposition de VFX », his
   * clip lumiere-ardente, in sunlight): beams falling in a cone from a source high above onto the zone, and where
   * they land a wide patch of light on the ground, its edge torn and spiked, shimmering, the zone's size.
   */
  private sunPatch(p: Vector3, R: number): void {
    this.groundFx.burst('sun', p, (R * 2) / 0.8, 0xffcf60, 2.6, 0.85);
    this.shafts.add(p, R * 0.92, R * 0.18, 9, 2.6, 0xffb838, 0xfff4c8, 0.5);
    this.shafts.add(p, R * 0.5, R * 0.1, 9, 2.2, 0xffd870, 0xffffff, 0.3);
    this.spawn(this.tex.glow, 0xfff4d0, p.clone().setY(p.y + 0.4), new Vector3(), 0.5, R * 1.5, R * 3, 0.8, 0, true); // the glare as it falls
  }

  /** A small light turning round `c`, a trail behind it: `a` where it is on its round, `R` the round's radius. */
  private wisp(c: Vector3, R: number, a: number, color: number, size: number, dt: number, k = 1): void {
    for (let j = 0; j < 10; j++) {
      const b = a - j * 0.17;
      const p = new Vector3(c.x + Math.cos(b) * R, c.y + Math.sin(b * 2) * R * 0.2, c.z + Math.sin(b) * R);
      this.hold(this.tex.glow, j ? color : 0xffffff, p, size * (1 - j / 11), k * (1 - j / 10) ** 1.5, dt, true);
    }
  }

  /**
   * Gaïa's Téléportation (the user 06/12, on run 5: « un effet plus classique, où elle apparaît comme un hologramme
   * verdâtre du bas vers le haut et se matérialise progressivement »; and on run 6 his « OK » to her leaving the same
   * way, in place of the tree leaves falling where she was): where she was she turns into a greenish hologram that
   * goes from her head down to her feet; then where she comes the hologram climbs her from her feet and turns solid
   * (render/units.ts, render/holo.ts). Short; the simulation has her there at once, the drawing alone lags.
   */
  private bloom(id: number, from: Vector3, to: Vector3, r: number): void {
    LEFT.set(id, from);
    ARRIVING.set(id, -(ARRIVAL.fade + ARRIVAL.drop));
    // Where she leaves and where she comes (the audit's mock-up, the user 19/12: « Fais une vidéo de démo »): a green
    // ring on the ground, its rim sharp and its heart dark (Thresh), rays of green light standing in it, leaves falling.
    // Her own size, and where she comes, fading out as she is whole again, not before (19/12: « la disparition du
    // cercle, qui n'est d'ailleurs pas à la taille de l'unité, crée un choc visuel. Il doit disparaître au moment où
    // l'unité a retrouvé son opacité »).
    this.gaiaGate(from, 1.5, r);
    const lead = 0.35;
    this.later.push({ t: ARRIVAL.fade + ARRIVAL.drop - lead, fn: () => this.gaiaGate(to, lead + ARRIVAL.sweep + ARRIVAL.solid, r, true) });
  }

  /**
   * Frigg's Voile de nuage as she casts it (the user 19/12, on the audit: « S'inspirer des VFX et du feu réaliste pour
   * donner du réalisme et de la vie à ce nuage, sans masquer trop les unités »): a pale veil of cloud rolling out round
   * her over the zone and turning, puffs born small that swell, curl round and thin out as they rise, a faint lavender
   * among the white; a thin rim at the zone's edge a moment. Matter, no light.
   */
  private veilCast(world: World, c: { x: number; y: number }): void {
    const frigg = this.casterOf(world, 'frigg', c.x, c.y, 2);
    const ab = BALANCE.abilities.voile;
    const R = ab.levels?.radius?.[Math.max(0, Math.min(2, (frigg?.lvl ?? 1) - 1))] ?? ab.radius ?? 2;
    const p = this.at(c.x, c.y, 0);
    this.groundFx.burst('bind', p.clone().setY(p.y + 0.05), R * 2 + 0.3, 0xc8b8ff, 2.2, 0.8);
    for (let n = 0; n < 16; n++)
      this.later.push({ t: n * 0.1, fn: () => {
        for (let i = 0; i < 7 * this.density; i++) {
          const a = Math.random() * 6.2832, d = R * (0.35 + 0.65 * Math.sqrt(Math.random()));
          const v = 1.1 + Math.random() * 0.6;
          const at = p.clone().add(new Vector3(Math.cos(a) * d, 0.1 + Math.random() * 0.5, Math.sin(a) * d));
          this.spawn(this.tex.smoke, i % 3 ? 0xeef0fa : 0xd4c8f4, at, new Vector3(-Math.sin(a) * v - Math.cos(a) * 0.15, 0.18 + Math.random() * 0.2, Math.cos(a) * v - Math.sin(a) * 0.15), 1.6 + Math.random() * 1, 0.4, 1.4, 0.32, -0.05, false);
        }
      } });
  }

  /** Gaïa's gate of the Téléportation at p, over `life` seconds, round a body of radius r; `exact`: gone at `life`. */
  private gaiaGate(p: Vector3, life: number, r: number, exact = false): void {
    const g = p.clone().setY(heightAt(this.map, p.x, p.z) + 0.05);
    const R = r + 0.35;
    this.groundFx.burst('bind', g, R * 2, 0x5aff6a, exact ? life : life * 1.2);
    this.shafts.add(g, R * 0.95, R * 0.85, 3.4, life, 0x2a9a30, 0xb8ffa0, 0.5);
    for (let i = 0; i < 26 * this.density; i++) {
      const a = Math.random() * 6.2832, d = Math.sqrt(Math.random()) * R;
      const at = g.clone().add(new Vector3(Math.cos(a) * d, 1.4 + Math.random() * 1.8, Math.sin(a) * d));
      this.chips.spawn(at, rnd(0.5).setY(-0.3), life + 1 + Math.random(), 0.06 + Math.random() * 0.04, LEAF_GREENS[i % LEAF_GREENS.length], 1.2, 0.15, g.y, 1.6);
    }
  }

  // ---- The Humans' spells (the user 07/12: « proposer des animations pour l'ensemble des sorts des autres races », as
  // was done for the Gods'). Theirs is alchemy and craft: flasks thrown, liquids, powders, heavy vapours, iron and
  // rope. Matter lit by the scene, no light of its own. ----

  /** Who cast it: the living unit of this type nearest the point (the simulation gives the spell and its point alone). */
  private casterOf(world: World, type: string, x: number, y: number, reach = 14): Entity | undefined {
    let best: Entity | undefined;
    let bd = reach * FP;
    for (const e of world.entities.values()) {
      if (e.type !== type || e.hp <= 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) (bd = d), (best = e);
    }
    return best;
  }

  /** A heavy vapour rolling out along the ground from p over R: soft puffs of smoke, lit by nothing, no light. */
  private vapour(p: Vector3, color: number, n: number, R: number, life: number, size: number, rise = 0.08, alpha = 0.7): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832;
      const d = Math.sqrt(Math.random()) * R * 0.3;
      const v = (R * (0.35 + Math.random() * 0.6)) / life;
      const at = p.clone().add(new Vector3(Math.cos(a) * d, 0.12 + Math.random() * 0.25, Math.sin(a) * d));
      this.spawn(this.tex.smoke, color, at, new Vector3(Math.cos(a) * v, rise * (0.4 + Math.random()), Math.sin(a) * v), life * (0.7 + Math.random() * 0.6), size * 0.5, size * 1.5, alpha, 0, false);
    }
  }

  /** Grains, shards or drops thrown out from p, falling back and lying a moment: chips of matter, lit by the scene. */
  private grains(p: Vector3, color: number, n: number, out: number, up: number, size: number, flat = 0.5, life = 1.3): void {
    for (let i = 0; i < n * this.density; i++) {
      const a = Math.random() * 6.2832;
      const v = out * (0.3 + Math.random() * 0.7);
      this.chips.spawn(p.clone().add(rnd(0.08)), new Vector3(Math.cos(a) * v, up * (0.5 + Math.random() * 0.7), Math.sin(a) * v), life * (0.7 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.6), color, 12, flat, heightAt(this.map, p.x, p.z) + 0.03, 0.4);
    }
  }

  /** A flask thrown from → to, tumbling on its arc; where it breaks: shards of glass, drops of what it held; then `then`. */
  private flask(from: Vector3, to: Vector3, color: number, then: () => void): void {
    const g = 14;
    const T = 0.3 + from.distanceTo(to) * 0.06;
    const vel = to.clone().sub(from).divideScalar(T);
    vel.y += 0.5 * g * T;
    // its glass, and what is in it (each a chip; gone as it lands)
    this.chips.spawn(from, vel, T / 0.78, 0.15, 0xd8efe6, g, 0.85, to.y - 0.3);
    this.chips.spawn(from.clone().setY(from.y - 0.05), vel, T / 0.78, 0.2, color, g, 0.85, to.y - 0.3);
    this.later.push({
      t: T,
      fn: () => {
        this.grains(to, 0xdff2ea, 9, 1.8, 2.4, 0.07, 0.25, 1.1);
        this.grains(to, color, 16, 2.2, 2, 0.08, 0.5, 1);
        then();
      },
    });
  }

  /** A small glass vial of `color` thrown from → to, turning over as it flies; it breaks where it lands, in slivers of
   * glass and drops of what it held (grains of matter, no light), then `then`. */
  private vial(from: Vector3, to: Vector3, color: number, then: () => void): void {
    const obj = new Group();
    const liquid = new MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.15 });
    const add = (geo: CylinderGeometry, mat: MeshStandardMaterial, y: number) => {
      const m = new Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = true;
      obj.add(m);
    };
    add(this.vialGeo.liquid, liquid, -0.015);
    add(this.vialGeo.body, this.vialGlass, 0);
    add(this.vialGeo.neck, this.vialGlass, 0.11);
    add(this.vialGeo.cork, this.vialCork, 0.16);
    obj.scale.setScalar(1.3);
    this.throwSolid(obj, from, to, new Vector3(9 + Math.random() * 3, 0, 3 + Math.random() * 2), [liquid], () => {
      this.grains(to, 0xe8f6f0, 14, 1.9, 2.2, 0.06, 0.9, 1.1); // slivers of glass, flat, catching the light
      this.grains(to, color, 18, 1.6, 1.6, 0.07, 0.3, 0.9); // drops of what it held
      then();
    });
  }

  /** Green stains and runs of acid laid on a building's own surface, where rays from all round it meet it. */
  private corrode(b: Entity, from: Vector3, tried = 0, stains = 0): void {
    const R = b.radius / FP;
    const top = this.top(b.id) ?? 1.5;
    const centre = this.at(b.x, b.y, 0);
    // The building's own view alone, as for a blow (struck), and a few rays at a time: up to 60 of them at once through
    // the whole scene and its ground held the picture 200 ms and more (backlog 730).
    const root = viewOf(this.model(b.id), this.scene);
    if (!root) return;
    const [BATCH, GAP] = [12, 0.05];
    const since = (tried / BATCH) * GAP; // the first stain's age by now: each keeps its turn
    // From all round it and a little above, the side facing the Réservoir first: the acid eats the whole of it.
    const toward = Math.atan2(from.z - centre.z, from.x - centre.x);
    for (const end = tried + BATCH; tried < end && stains < 32; tried++) {
      const a = tried < 8 ? toward + (Math.random() - 0.5) * 1.2 : Math.random() * 6.2832;
      const eye = centre.clone().add(new Vector3(Math.cos(a) * (R + 3), top + 1 + Math.random() * 1.5, Math.sin(a) * (R + 3)));
      const aim = centre.clone().add(new Vector3((Math.random() - 0.5) * R * 1.2, top * (0.15 + Math.random() * 0.75), (Math.random() - 0.5) * R * 1.2));
      this.ray.set(eye, aim.sub(eye).normalize());
      for (const h of this.ray.intersectObject(root, true)) {
        // (not the stream itself, nor flying matter, nor marks and rings)
        if (!(h.object instanceof Mesh) || h.object instanceof InstancedMesh || !(h.object.material instanceof MeshStandardMaterial) || !h.face) continue;
        if (Math.hypot(h.point.x - centre.x, h.point.z - centre.z) > R + 0.3 || h.point.y < centre.y + 0.05) break;
        const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
        const i = stains++;
        const run = i % 3 === 2;
        const mesh = new Mesh(run ? this.runGeo : this.stainGeo, new MeshBasicMaterial({ color: i % 2 ? 0x5aa818 : 0x3d7a0e, alphaMap: this.stain, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        mesh.position.copy(h.point).addScaledVector(n, 0.012);
        mesh.lookAt(h.point.clone().add(n));
        this.scene.add(mesh);
        this.corrosion.push({ mesh, age: since - i * 0.07, grow: 1.6 + Math.random(), size: 0.35 + Math.random() * 0.4, run, at: h.point.clone() });
        break;
      }
    }
    if (tried < 60 && stains < 32) this.later.push({ t: GAP, fn: () => this.corrode(b, from, tried, stains) });
  }

  /** Something solid thrown from → to on an arc, turning over by `spin` (radians a second about x, y, z); `trail` each
   * frame of its flight where it is; `then` as it lands, when it is taken away (and its `own` materials with it). */
  private throwSolid(obj: Group, from: Vector3, to: Vector3, spin: Vector3, own: MeshStandardMaterial[], then: () => void, trail?: (at: Vector3, dt: number) => void): void {
    const g = 14;
    const T = 0.3 + from.distanceTo(to) * 0.06;
    const vel = to.clone().sub(from).divideScalar(T);
    vel.y += 0.5 * g * T;
    obj.position.copy(from);
    this.scene.add(obj);
    this.vials.push({ obj, from: from.clone(), vel, age: 0, flight: T, spin, then, trail, own });
  }

  /** The Réservoir whose Acide dissolvant dealt this shot (the sim gives it no author), first dose or not. */
  private acidOf(s: Shot, world: World): Entity | undefined {
    if (s.id !== undefined || s.kind !== 'ranged') return undefined;
    const far = (e: Entity) => Math.hypot(e.x - s.x1, e.y - s.y1);
    return [...world.entities.values()].filter((e) => e.type === 'cuve' && e.acid && e.acidX === s.x2 && e.acidY === s.y2 && far(e) < FP).sort((a, b) => far(a) - far(b))[0];
  }

  /** One dose of its Acide dissolvant, the same jet each time (755, the user 31/12: « le trait blanc après la première dose d'Acide »). */
  private acidJet(cuve: Entity, s: Shot, world: World): void {
    // Acide dissolvant (the user 07/12: « Il faut un jet plus réaliste. Des effets de corrosion verts doivent apparaître
    // sur le bâtiment »): a stream of acid pumped from the Réservoir, one unbroken rope of liquid on its arc for a
    // second, breaking into drops at its end and as it runs out; where it lands it splashes; green stains and runs
    // spread over the building's own walls, pale fumes rising off them, then they fade.
    const p = this.at(s.x2, s.y2, 0.07);
    let from = this.at(cuve.x, cuve.y, 1.15);
    const on = world.entities.get(cuve.acid);
    const b = on && on.hp > 0 && on.def.kind === 'building' ? on : undefined;
    const to = b ? this.at(b.x, b.y, 0.45 * (this.top(b.id) ?? 1.5)) : p.clone().setY(p.y + 0.5);
    // out of its cannon's mouth, the cannon tipped along the way the drops set off and held so through the three bursts
    const laid = this.boreAlong(cuve.id, (mouth, out) => jetLaunch(mouth, to, jetOver(mouth, to, ACID_T, this.landAt), out).normalize(), 1.3);
    const wait = laid?.wait ?? 0; // its mount coming round
    if (laid) from = laid.mouth;
    // Not a thin even stream (the user 07/12: « ressemble à un jet de pipi »): thick glossy drops of a yellow-green
    // liquid (Drops), fired under pressure (the user's pick, 07/12: « Je prends A »). Where it lands it splashes and steams, a sickly green.
    const floorAt = (v: Vector3) => heightAt(this.map, v.x, v.z) + 0.02;
    const splash = (at: Vector3, n: number) => {
      for (let i = 0; i < n * this.density; i++) {
        const a = Math.random() * 6.2832;
        const v = new Vector3(Math.cos(a) * (0.8 + Math.random() * 1.6), 1 + Math.random() * 2, Math.sin(a) * (0.8 + Math.random() * 1.6));
        this.drops.spawn(at, v, 0.03 + Math.random() * 0.04, floorAt(at));
      }
      this.vapour(at.clone().setY(at.y - 0.3), i2(0xb8d070, 0x9ab84a), 5, 1.2, 2.2, 0.9, 0.7, 0.4);
    };
    const i2 = (x: number, y: number) => (Math.random() < 0.5 ? x : y);
    // fired under pressure from a nozzle, three hard bursts, each a fan of drops opening as it flies and a green mist torn
    // off it, steaming where it lands
    const T = jetOver(from, to, ACID_T, this.landAt);
    const vel = jetLaunch(from, to, T, new Vector3());
    const tight = jetTight(ACID_T, T);
    for (let burst = 0; burst < 3; burst++)
      for (let i = 0; i < 26; i++)
        this.later.push({
          t: wait + burst * 0.38 + i * 0.008,
          fn: () => {
            const spread = 0.04 + (i / 26) * 0.16;
            const v = vel.clone().multiplyScalar(1 + (Math.random() * 0.2 - 0.1) * tight).add(rnd(vel.length() * spread * tight));
            if (jetHits(from, v, T, floorAt(to), this.landAt)) v.copy(vel);
            this.drops.spawn(from, v, 0.035 + Math.random() * 0.045, floorAt(to), T + 0.03); // gone on the wall: the splash takes over
            const k = 0.2 + Math.random() * 0.5;
            if (i % 4 === 0) this.spawn(this.tex.smoke, 0xb0c878, T > ACID_T ? jetAt(from, vel, k * T) : from.clone().lerp(to, k), v.clone().multiplyScalar(0.15), 1.2, 0.2, 0.8, 0.35, 0, false);
          },
        });
    for (let burst = 0; burst < 3; burst++) this.later.push({ t: wait + T + burst * 0.38, fn: () => splash(to, 10) });
    if (b) this.later.push({ t: wait + T, fn: () => this.corrode(b, from) });
    else this.later.push({ t: wait + T, fn: () => this.decal(p.clone().setY(p.y - 0.07), 1.8, 0x2c4a0c, 20) });
  }

  /** The Humans' spells, each cast its own way; false: not one of them (Effects.ability draws it). */
  private humanCast(world: World, c: { kind: string; x: number; y: number }): boolean {
    const p = this.at(c.x, c.y, 0.1);
    const handOf = (e: Entity | undefined, h = 0.7) => (e && this.hand(e.id, h, 0.3, 0.3, e.radius / FP)) ?? (e ? this.at(e.x, e.y, 0.9) : p.clone().setY(p.y + 1));
    // the Alchimiste's vials leave his right hand where it is in his throw (the user 07/12: « La fiole doit partir de la main »)
    const palm = (e: Entity | undefined) => (e && this.bone(e.id, 'RightHand')) ?? handOf(e);
    /** The unit the spell fell on: the nearest to its point that `on` holds for. */
    const struck = (on: (e: Entity) => boolean) => [...world.entities.values()].filter((e) => e.hp > 0 && on(e) && Math.hypot(e.x - c.x, e.y - c.y) <= e.radius + 2 * FP).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    const chest = (e: Entity) => this.at(e.x, e.y, (soars(e) ? this.air(e.x, e.y) : 0) + 0.6 * (this.top(e.id) ?? 0.9 + (e.radius / FP) * 0.8));
    switch (c.kind) {
      case 'festin': {
        // Festin: the Allosaure tears into its prey, three bites: blood and scraps of flesh thrown about, dust kicked
        // up round them, a few bones left a while, the stain as it was.
        const at = p.clone().setY(p.y + 0.4);
        for (let k = 0; k < 3; k++)
          this.later.push({
            t: k * 0.3,
            fn: () => {
              this.grains(at, 0x8a1414, 12, 1.8, 2.6, 0.08, 0.5, 1);
              this.grains(at, 0x5a0c0c, 4, 1.4, 2.2, 0.14, 0.4, 1.4);
              this.vapour(p, 0xb8a078, 5, 1.4, 0.9, 0.6, 0.05, 0.45);
            },
          });
        this.later.push({ t: 0.6, fn: () => this.grains(at, 0xe8dcc0, 6, 1, 1.6, 0.1, 0.3, 3) });
        this.decal(p.clone().setY(p.y - 0.07), 1.2, 0x4a0c0c, 20);
        return true;
      }
      case 'camouflage': {
        // Camouflage: the Belluaire throws up dust and dead leaves round himself and is lost in them (his veil while it
        // lasts: render/units.ts).
        const up = p.clone().setY(p.y + 0.9);
        this.vapour(p, 0xb8a078, 24, 1.3, 1.1, 0.9, 0.5, 0.6);
        this.grains(up, 0x6a7a3a, 14, 1.3, 2.2, 0.09, 0.15, 1.6);
        this.grains(up, 0x8a6a40, 9, 1.1, 2, 0.08, 0.15, 1.6);
        return true;
      }
      case 'posermine': {
        // Mine alchimique: it drops from under the Bourdon and thuds into the ground, a little earth and dust thrown up.
        const b = this.casterOf(world, 'bourdon', c.x, c.y, 2);
        const mine = [...world.entities.values()].filter((e) => (e.type === 'minealchimique' || e.type === 'minechimique') && Math.hypot(e.x - c.x, e.y - c.y) <= 3 * FP).sort((a, z) => z.id - a.id)[0];
        const to = mine ? this.at(mine.x, mine.y, 0.1) : p;
        const g = 14;
        const from = b ? this.at(b.x, b.y, this.air(b.x, b.y) - 0.25) : to;
        const T = b ? Math.sqrt((2 * Math.max(0.1, from.y - to.y)) / g) : 0;
        if (b) this.chips.spawn(from, to.clone().sub(from).setY(0).divideScalar(T), T / 0.78, 0.22, 0x4a5a3a, g, 0.85, to.y - 0.3);
        if (b && mine) MINE_DROPS.set(mine.id, performance.now() + T * 1000);
        this.later.push({ t: T, fn: () => (this.vapour(to, 0xb8a078, 10, 1, 0.8, 0.5, 0.05, 0.5), this.grains(to, 0x7a6a50, 10, 1.3, 1.8, 0.07, 0.5, 1)) });
        return true;
      }
      case 'minechimique': {
        // A mine goes off: fire, its casing and the earth thrown out, and what it held rolling out in a low vapour,
        // green for the Bourdon's alchemical mine (the one that died there this very tick), amber for the Char Pégase's.
        const alch = world.deaths.some((d) => d.type === 'minealchimique' && d.x === c.x && d.y === c.y);
        const R = BALANCE.abilities.minealchimique.radius ?? 1.5;
        this.explosion(p, 0.6);
        this.grains(p, 0x4a4a44, 12, 2.6, 4, 0.1, 0.3, 1.4);
        this.grains(p, 0x7a6a50, 14, 2, 3, 0.09, 0.5, 1.2);
        this.vapour(p, alch ? 0x9ab83a : 0xc87a2a, 34, R + 0.5, 2, 1.4);
        for (let i = 0; i < 5; i++) this.spawn(this.tex.smoke, 0x2e2a26, p.clone().add(rnd(0.3)).setY(p.y + 0.4), new Vector3((Math.random() - 0.5) * 0.4, 1.2 + Math.random(), (Math.random() - 0.5) * 0.4), 1.6 + Math.random(), 0.6, 1.8, 0.7, 0, false);
        this.decal(p.clone().setY(p.y - 0.07), 1, alch ? 0x2c3a0c : 0x2a1c0c, 14);
        return true;
      }
      case 'decollage': {
        // Décollage / atterrissage: the Char Pégase's rotors blow the dust out along the ground in gusts, and the
        // gravel with it; strongest as it leaves the ground, or as it comes down on it.
        const peg = this.casterOf(world, 'pegase', c.x, c.y, 2);
        const up = peg?.airborne ?? true;
        for (let k = 0; k < 4; k++)
          this.later.push({
            t: k * 0.28,
            fn: () => {
              const force = up ? 1 - k * 0.2 : 0.4 + k * 0.2;
              const n = Math.round(22 * this.density);
              for (let i = 0; i < n; i++) {
                const a = (i / n) * 6.2832 + Math.random() * 0.3;
                const out = new Vector3(Math.cos(a), 0, Math.sin(a));
                this.spawn(this.tex.smoke, i % 2 ? 0xc8a878 : 0xa88a60, p.clone().addScaledVector(out, 0.7), out.multiplyScalar((2.6 + Math.random()) * force).setY(0.2), 0.8 + Math.random() * 0.3, 0.5, 1.5, 0.6 * force, 0, false);
              }
              this.grains(p, 0x8a7a62, 8, 2.4 * force, 0.8, 0.06, 0.5, 0.9);
            },
          });
        return true;
      }
      case 'observation': {
        // Observation céleste: a signal rocket leaves the Forge and climbs out of sight on its trail of smoke (the
        // light on the zone while it lasts: Effects.lasting).
        const forge = this.casterOf(world, 'forge', c.x, c.y, 400);
        if (!forge) return true;
        const from = this.at(forge.x, forge.y, 1.6);
        const v = 11;
        this.chips.spawn(from, new Vector3(0, v, 0), 1.4, 0.2, 0x8a3a2a, 0, 0.85, from.y - 1, 0);
        for (let k = 0; k < 24; k++) this.later.push({ t: k * 0.05, fn: () => this.spawn(this.tex.smoke, 0xd8d0c0, from.clone().setY(from.y + v * k * 0.05).add(rnd(0.05)), new Vector3((Math.random() - 0.5) * 0.3, 0.2, (Math.random() - 0.5) * 0.3), 1.6 + Math.random() * 0.6, 0.25, 0.9, 0.6, 0, false) });
        this.vapour(from.clone().setY(from.y - 0.3), 0xc8c0b0, 10, 1.2, 1, 0.7, 0.3, 0.5);
        return true;
      }
      case 'regenerant': {
        // Régénérant: a vial of green syrup thrown at the ally; it breaks on him, the syrup runs down him in drops and a
        // pale green steam rises off him a moment (its veins while it lasts: Effects.lasting).
        const t = struck((e) => e.ferveur > 0);
        const to = t ? chest(t) : p.clone().setY(p.y + 0.6);
        if (t) this.awaiting.add(t.id);
        const thrower = this.casterOf(world, 'alchimiste', c.x, c.y);
        this.later.push({ t: thrower ? VIAL_THROW.release : 0, fn: () => this.vial(palm(thrower), to, 0x4fd08a, () => {
          if (t) this.awaiting.delete(t.id);
          this.grains(to, 0x4fd08a, 14, 0.7, 0.6, 0.06, 0.5, 1.1);
          for (let i = 0; i < 10; i++) this.later.push({ t: i * 0.09, fn: () => this.spawn(this.tex.smoke, 0xb8f0c8, to.clone().add(rnd(0.3)), new Vector3((Math.random() - 0.5) * 0.3, 0.9, (Math.random() - 0.5) * 0.3), 1.1, 0.2, 0.6, 0.5, 0, false) });
        }) });
        return true;
      }
      case 'reanimation': {
        // Réanimation: a vial of violet tincture thrown on the body (the user 07/12: « une fiole », « à contenu violet »);
        // it soaks the ground black, a violet-grey vapour crawls over it, and the earth is thrown off as the body gets up
        // out of it. Not seen before that (« l'unité ne doit pas apparaître avant l'animation »): under the ground till then.
        const t = struck((e) => e.type === 'cadavre');
        const at = t ? this.at(t.x, t.y, 0.1) : p;
        if (t) UNDERGROUND.set(t.id, 3.2);
        const thrower = this.casterOf(world, 'alchimiste', c.x, c.y);
        this.later.push({ t: thrower ? VIAL_THROW.release : 0, fn: () => this.vial(palm(thrower), at, 0x9a3ae0, () => {
          this.decal(at.clone().setY(at.y - 0.07), 0.9, 0x18101c, 10);
          this.vapour(at, 0x5a4a6a, 22, 1.3, 1.8, 1, 0.2, 0.6);
          this.later.push({
            t: 0.35,
            fn: () => {
              this.grains(at, 0x5a4a38, 22, 1.6, 2.6, 0.1, 0.6, 1.4);
              if (t) this.raising.push({ id: t.id, age: 0 });
            },
          });
        }) });
        return true;
      }
      case 'napalm': {
        // Charge de napalm (the user 07/12: « pas d'éclat de verre, plus inspiré des VFX de feu. Le projectile doit être
        // visible »): an iron canister banded in brass, big enough to follow, thrown tumbling, its wick burning at its tail
        // and smoking all the way; on the machine it bursts in a ball of fire licking upward (the fires' painted tongues and
        // colours, FIRE.human), burning jelly flung about that lands and burns on, embers flying, thick black smoke rolling
        // up (its flames while it is held: Effects.lasting).
        const t = struck((e) => e.def.kind === 'unit' && !!(e.def as UnitDef).mechanical);
        const to = t ? chest(t) : p.clone().setY(p.y + 0.5);
        const F = FIRE.human;
        const can = new Group();
        for (const [geo, mat, y] of [[this.canisterGeo.body, this.canisterIron, 0], [this.canisterGeo.band, this.canisterBrass, 0.07], [this.canisterGeo.band, this.canisterBrass, -0.07], [this.canisterGeo.cap, this.canisterBrass, 0.13]] as const) {
          const m = new Mesh(geo, mat);
          m.position.y = y;
          m.castShadow = true;
          can.add(m);
        }
        can.scale.setScalar(1.5);
        const wick = new Vector3();
        // (the user 07/12: the flames on the machine only once the canister is there, not from the order on)
        if (t) this.awaiting.add(t.id);
        this.throwSolid(can, handOf(this.casterOf(world, 'phalangiste', c.x, c.y), 0.9), to, new Vector3(7, 0, 4), [], () => {
          if (t) this.awaiting.delete(t.id);
          // (then « il faut un vrai nuage de feu, pas juste orange. S'inspirer des VFX »: the flat orange vapour is gone)
          const ground = heightAt(this.map, to.x, to.z);
          const lick = (at: Vector3, v: Vector3, life: number, s0: number, s1: number, heart: number) => {
            const k = Math.random();
            // a white-yellow heart (additive) under an orange body, red at the tips (normal: additive washes out on sand)
            if (k < heart) this.spawn(this.tex.tongue, F.core, at, v, life * 0.8, s0 * 0.85, s1 * 0.7, 1, -1.2, true);
            else this.spawn(this.tex.tongue, k < 0.9 ? F.body[k < 0.6 ? 1 : 0] : F.tips, at, v, life, s0, s1, 0.95, -1.2, false);
          };
          // the fireball: tongues of fire thrown out and up from the burst, swelling and licking upward as they rise
          for (let i = 0; i < 80 * this.density; i++) {
            const a = Math.random() * 6.2832;
            const out = Math.random();
            const when = Math.random() * 0.7;
            // the first ones burst out wide, those after roll up over them, the fire climbing as it burns
            this.later.push({ t: when, fn: () => lick(to.clone().add(rnd(0.3)).setY(to.y - 0.2 + when * 0.6), new Vector3(Math.cos(a) * out * (1.8 - when * 1.5), 1.2 + Math.random() * 1.6, Math.sin(a) * out * (1.8 - when * 1.5)), 0.7 + Math.random() * 0.5, 0.7 + Math.random() * 0.4, 1.8 + Math.random() * 0.9, 0.35) });
          }
          // its chemical cloud (the user 07/12, again: « Ajouter l'effet de nuage orange pour suggérer le produit
          // chimique »): a thick orange vapour, heavy, rolling out low round the machine and slow to clear
          const low = new Vector3(to.x, ground, to.z);
          for (let k = 0; k < 6; k++) this.later.push({ t: 0.05 + k * 0.22, fn: () => this.vapour(low, k % 2 ? 0xd8681a : 0xb04e14, 9, 2.6 + k * 0.3, 4 + k * 0.3, 1.3, 0.04, 0.55) });
          // the jelly spreads over the ground and burns there: a ring of little fires running out from under the
          // machine, each the fire Élémentaire's drawn flames (« sur le modèle des VFX de l'élémentaire de feu »:
          // render/fireaura.ts, its flipbook and glow on the ground), dying down after a while (Effects.napalmFires)
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * 6.2832 + Math.random() * 0.5;
            const d = 0.5 + Math.random() * 1.2;
            const spot = new Vector3(to.x + Math.cos(a) * d, heightAt(this.map, to.x + Math.cos(a) * d, to.z + Math.sin(a) * d), to.z + Math.sin(a) * d);
            const start = d * 0.3;
            this.later.push({ t: start, fn: () => {
              this.decal(spot.clone().setY(spot.y + 0.03), 0.35 + Math.random() * 0.25, 0x1a1410, 8);
              this.napalmFires.push({ id: NAPALM_FIRE_ID - this.napalmFireN++, at: spot, age: 0, life: 2.6 + Math.random() * 1.6, size: 0.18 + Math.random() * 0.12 });
            } });
          }
          // embers: short hot streaks flying up and cooling
          for (let i = 0; i < 22; i++) {
            const end = to.clone().add(new Vector3((Math.random() - 0.5) * 3, 1.2 + Math.random() * 2.4, (Math.random() - 0.5) * 3));
            this.later.push({ t: Math.random() * 1.2, fn: () => this.streaks.spawn(i % 2 ? F.embers[0] : F.embers[1], to.clone().add(rnd(0.4)), end, 0.45 + Math.random() * 0.4, 0.15, 0.22, 0.03, 1) });
          }
          // thick black smoke rolling up over the fire in a column, widening as it goes
          for (let i = 0; i < 26; i++) this.later.push({ t: 0.15 + i * 0.1, fn: () => this.spawn(this.tex.smoke, i % 2 ? F.smoke[0] : F.smoke[1], to.clone().add(rnd(0.4)).setY(to.y + 0.6), new Vector3((Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4), 2.4, 0.6, 2.2, 0.8, -0.05, false) });
          this.decal(to.clone().setY(ground + 0.03), 1.3, 0x14100c, 12);
        }, (at, dt) => {
          // its wick, burning at its tail, and a thin trail of smoke behind it
          wick.set(0, 0.13 * 1.5, 0).applyQuaternion(can.quaternion).add(at);
          if (Math.random() < dt * 60) this.spawn(this.tex.tongue, Math.random() < 0.5 ? F.body[0] : F.core, wick.clone(), new Vector3(0, 0.6, 0), 0.18, 0.28, 0.1, 0.95, -0.5, false);
          if (Math.random() < dt * 30) this.spawn(this.tex.smoke, 0x6a625a, wick.clone(), new Vector3(0, 0.25, 0), 0.8, 0.1, 0.45, 0.5, 0, false);
        });
        return true;
      }
      case 'peauderoc': {
        // Peau de roc: a pouch of stone powder thrown at the ally; it bursts on him in a grey dust that wraps him, chips
        // of stone flying, and the scales are on him as it clears (Effects.lasting).
        const t = struck((e) => e.skin > 0);
        const to = t ? chest(t) : p.clone().setY(p.y + 0.6);
        const r = t ? t.radius / FP : 0.4;
        if (t) this.awaiting.add(t.id);
        // (the user 07/12: « Le soigneur doit lancer sa bourse avec la main »: it leaves his right hand at the top of his
        // throw, as the Alchimiste's vials do: render/units.ts throwVial)
        const thrower = this.casterOf(world, 'soigneur', c.x, c.y);
        this.later.push({ t: thrower ? VIAL_THROW.release : 0, fn: () => this.flask(palm(thrower), to, 0x9a968c, () => {
          if (t) this.awaiting.delete(t.id);
          this.vapour(to.clone().setY(to.y - 0.3), 0xa8a49a, 18, r + 0.7, 1.1, 0.8, 0.5, 0.65);
          this.grains(to, 0x8a867c, 18, 1.3, 1.6, 0.08, 0.45, 1.2);
        }) });
        return true;
      }
      case 'filet': {
        // Attraper une proie: the Belluaire's net of rope, thrown spinning from his hand, opening as it flies, falling
        // over its prey and draped on it while it holds it (render/humanfx.ts Nets; Effects.lasting keeps it).
        const prey = [...world.entities.values()].filter((e) => e.held > 0 && e.hp > 0 && Math.hypot(e.x - c.x, e.y - c.y) <= e.radius + FP / 2).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
        if (!prey) return true;
        const r = prey.radius / FP;
        const at = this.at(prey.x, prey.y, soars(prey) ? this.air(prey.x, prey.y) : 0);
        this.nets.cast(prey.id, handOf(this.casterOf(world, 'belluaire', c.x, c.y), 0.9), at, r + 0.3, (this.top(prey.id) ?? 0.9 + r * 0.8) + 0.08);
        // dust where its rim slaps the ground
        this.later.push({ t: 0.25 + 0.5, fn: () => this.vapour(at, 0xb8a078, 10, r + 0.5, 0.8, 0.5, 0.05, 0.5) });
        return true;
      }
      case 'gazeuphorisants': {
        // Gaz euphorisants (746, the user 31/12: « un nuage sortant également du canon »): out of the cannon's mouth, the
        // cannon tipped along the way it sets off and held so while it pours (render/gascloud.ts).
        const R = BALANCE.abilities.gazeuphorisants.radius ?? 4;
        const cuve = this.casterOf(world, 'cuve', c.x, c.y);
        const above = { mouth: p.clone().setY(p.y + 1), axis: new Vector3(0, 1, 0) };
        if (cuve) {
          this.boreAlong(cuve.id, (mouth, out) => out.subVectors(p, mouth).setY(0).normalize().setY(GAS_RISE).normalize(), GAS_WAIT + GAS_OUT);
          FACE_TO.set(cuve.id, { x: c.x, y: c.y, until: performance.now() / 1000 + GAS_WAIT + GAS_OUT });
        }
        this.gas.cast(() => (cuve ? this.boreOf(cuve.id) : above), p, R, this.density);
        return true;
      }
      case 'acidedissolvant':
        return true; // each of its doses, the first too, is drawn by its own shot (acidJet)
      case 'explosioncuve': {
        // Explosion suicidaire: the Réservoir bursts. Fire at its heart, its staves, hoops and glass thrown far, what it
        // held rolling out over the whole zone in a ring of mixed vapours, green and pink, black smoke over it, a
        // great scorched stain left.
        const R = BALANCE.abilities.explosioncuve.radius ?? 6;
        this.explosion(p, 3);
        this.grains(p.clone().setY(p.y + 0.6), 0x6a5a48, 34, R * 1.1, 6, 0.16, 0.35, 2.2); // staves
        this.grains(p.clone().setY(p.y + 0.6), 0x5a5a60, 18, R * 1.2, 7, 0.12, 0.3, 2.2); // iron
        this.grains(p.clone().setY(p.y + 0.8), 0xdff2ea, 22, R, 5, 0.07, 0.25, 1.6); // glass
        this.grains(p.clone().setY(p.y + 0.5), 0x9be03a, 30, R * 0.9, 4, 0.09, 0.5, 1.4);
        this.vapour(p, 0x9ab83a, 60, R, 2.2, 2);
        this.vapour(p, 0xe890c8, 40, R * 0.9, 2.6, 2, 0.1, 0.55);
        for (let i = 0; i < 16; i++) this.spawn(this.tex.smoke, 0x2e2a26, p.clone().add(rnd(0.8)).setY(p.y + 0.5), new Vector3((Math.random() - 0.5) * 0.6, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6), 2.4 + Math.random(), 1, 2.8, 0.75, 0, false);
        this.decal(p.clone().setY(p.y - 0.07), 3.2, 0x1a1810, 30);
        return true;
      }
      case 'explosiftoxique': {
        // Explosif toxique: the Alchimiste throws a flask; it breaks, and a sickly yellow-green vapour wells out of it
        // along the ground over the whole zone (its fog while it lasts: Effects.lasting), a stain left where it broke.
        const R = BALANCE.abilities.explosiftoxique.radius ?? 3;
        this.flask(handOf(this.casterOf(world, 'alchimiste', c.x, c.y)), p, 0x8fc23a, () => {
          this.vapour(p, 0x9ab83a, 60, R, 2.4, 1.5);
          this.vapour(p, 0x6f9a2c, 26, R * 0.6, 3.2, 1.9, 0.25);
          this.decal(p.clone().setY(p.y - 0.07), 1.1, 0x2c3a0c, 12);
        });
        return true;
      }
    }
    return false;
  }

  // ---- The Z's spells (the user 07/12, as for the Humans'). Theirs is the machine: pods fired, arcs of current, sparks
  // of the weld, filings of iron; green light where a machine gives light, and matter for the rest. ----

  /** A pod fired from → to on a low arc, a thin green wake behind it; `then` as it lands. */
  private pod(from: Vector3, to: Vector3, then: () => void): void {
    const g = 10;
    const T = 0.25 + from.distanceTo(to) * 0.05;
    const vel = to.clone().sub(from).divideScalar(T);
    vel.y += 0.5 * g * T;
    this.chips.spawn(from, vel, T / 0.78, 0.17, 0x56635a, g, 0.8, to.y - 0.3);
    this.streaks.spawn(0x8cff5a, from, to, T, 0.12, 0.9, 0.05, 0.7, 0.125 * g * T * T);
    this.later.push({ t: T, fn: then });
  }

  /** A circle of light on the ground, drawn once and fading. */
  private circle(p: Vector3, R: number, color: number, life: number, alpha = 0.7): void {
    const n = Math.max(16, Math.round(R * 8));
    const on = (i: number) => p.clone().add(new Vector3(Math.cos((i / n) * 6.2832) * R, 0, Math.sin((i / n) * 6.2832) * R));
    for (let i = 0; i < n; i++) this.streaks.spawn(color, on(i), on(i + 1), 0, life, 0, 0.06, alpha);
  }

  /** Sparks of a weld or a short: small, bright, falling. */
  private weld(p: Vector3, color: number, n: number, out = 1.8): void {
    for (let i = 0; i < n; i++) this.spawn(this.tex.glow, i % 3 ? color : 0xffffff, p.clone().add(rnd(0.1)), rnd(out).setY(0.8 + Math.random() * 1.6), 0.3 + Math.random() * 0.25, 0.09, 0.02, 1, 9, true);
  }

  /**
   * An Accumulateur casting: its weapon turns to `to` and draws its charge in (render/units.ts turnSpindle), violet
   * threads running from its reactor to its claws; the shot leaves from between them `wait` s later (0: no
   * muzzle drawn), with a burst of violet crackles, the claws held open `hold` s.
   */
  private spindleCast(e: Entity | undefined, to: Vector3, hold: number): { wait: number; from: () => Vector3 } {
    const tip = e && e.kit === 'accumulateur' && this.muzzle(e.id);
    if (!e || !tip) return { wait: 0, from: () => to };
    SPINDLE_CASTS.set(e.id, { at: performance.now(), x: to.x, y: to.y, z: to.z, hold });
    const from = () => this.muzzle(e.id) ?? tip;
    const spark = (n: number, reach: number, life: number) => {
      const p = from();
      for (let i = 0; i < n; i++) this.bolt(p.clone().add(rnd(reach)), p, 0xa050ff, 0.03, life, 0.05);
      this.halo(0x6a18e0, p, life * 1.3, 0.5, 0.55);
    };
    for (let t = 0.05; t < SPINDLE_CHARGE; t += 0.05) this.later.push({ t, fn: () => spark(2, 0.3, 0.06) });
    this.later.push({ t: SPINDLE_CHARGE, fn: () => {
      spark(7, 0.55, 0.12);
      this.flash(from(), 0x9a50ff, 0.9);
    } });
    return { wait: SPINDLE_CHARGE, from };
  }

  /** The Z's spells, each cast its own way; false: not one of them (Effects.ability draws it). */
  private zCast(world: World, c: { kind: string; x: number; y: number }): boolean {
    const p = this.at(c.x, c.y, 0.1);
    const near = (ok: (e: Entity) => boolean, reach = 14) => [...world.entities.values()].filter((e) => e.hp > 0 && ok(e) && Math.hypot(e.x - c.x, e.y - c.y) <= reach * FP).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    const head = (e: Entity | undefined) => (e ? this.at(e.x, e.y, (soars(e) ? this.air(e.x, e.y) : 0) + (this.top(e.id) ?? 0.9 + (e.radius / FP) * 0.8) * 0.8) : p.clone().setY(p.y + 1.2));
    // The Accumulateur casting; `hidden`: out of the player's sight, so nothing is drawn at it nor from it, only what lands.
    const caster = spindleCaster(world.entities.values(), c);
    const hidden = !!caster && this.seesUnit?.(caster.id) === false;
    const dust = (at: Vector3, n = 10, R = 1) => (this.vapour(at, 0xb8a078, n, R, 0.8, 0.5, 0.05, 0.5), this.grains(at, 0x7a6a50, n, R * 1.3, 1.8, 0.07, 0.5, 1));
    switch (c.kind) {
      case 'balisez': {
        // Balise de révélation: the Espion fires a beacon pod into the ground; it lands in a little dust and its
        // first sweep runs out to the edge of what it reveals (its radar while it lasts: Effects.zSpells).
        const R = BALANCE.abilities.balisez.radius ?? 4;
        const key = `${c.x},${c.y}`;
        BEACON_FLYING.add(key);
        this.pod(head(near((e) => e.type === 'zespion')), p, () => {
          BEACON_FLYING.delete(key);
          dust(p, 8, 0.8);
          this.weld(p.clone().setY(p.y + 0.15), 0x8cff5a, 8, 1.2);
          for (let k = 1; k <= 3; k++) this.later.push({ t: k * 0.12, fn: () => this.circle(p, (R * k) / 3, 0x8cff5a, 0.3, 0.5) });
        });
        return true;
      }
      case 'impulsion': {
        // Impulsion magnétique (the user 07/12: « un envoi comme des cercles concentriques envoyés plutôt qu'un éclair »):
        // rings of force sent one after the other from the Espion, widening as they go, laid down on the zone as they
        // reach it; the iron in the dust stands up off the ground and falls back (the shell of stasis round each one
        // held: Effects.zSpells).
        const R = BALANCE.abilities.impulsion.radius ?? 2;
        // (the user 07/12: « le rayon par cercle concentrique doit bien partir de l'espion »: the rings leave its emitter
        // already lit and wide enough to be seen there, a flash of the emitter as they go)
        // (then « viennent encore de plus haut que la sonde et ne sont pas exactement dans son alignement »: from the
        // middle of the probe's body as drawn, bob included, on the straight line to the zone)
        const spy = near((e) => e.type === 'zespion');
        // (then « le départ semble décalé sur la droite par rapport à la sonde »: the probe kept the heading it had, so
        // « its nose toward the zone » was off to its side; it now turns to the zone first and they leave its nose)
        if (spy) FACE_TO.set(spy.id, { x: c.x, y: c.y, until: performance.now() / 1000 + 1.2, yaw: SPY_LENS });
        const turn = spy ? 0.3 : 0;
        const leave = () => {
          const mid = (spy && this.centre(spy.id)) ?? head(spy);
          // (and « un peu plus de l'avant de la sonde »: its lens, half a body's radius on toward the zone, at the same height)
          const ahead = p.clone().sub(mid).setY(0);
          const from = mid.clone().addScaledVector(ahead.normalize(), spy ? spy.radius / FP * 0.5 : 0);
          this.pulses.send(from, p.clone().setY(p.y + 0.4), 0x6affd8, 7, 0.07, T - turn, 0.28, 0.75, 40);
          this.pulses.send(from, from.clone().add(p.clone().sub(from).setLength(0.05)), 0x6affd8, 2, 0.12, 0.25, 0.15, 0.5, 40);
        };
        const T = turn + 0.35 + (spy ? Math.hypot(spy.x - c.x, spy.y - c.y) / FP : 0) * 0.04;
        if (turn) this.later.push({ t: turn, fn: leave });
        else leave();
        // their shells close only as the rings reach them
        const held = [...world.entities.values()].filter((e) => e.hp > 0 && HELD_BY.get(e.id) === 'impulsion' && Math.hypot(e.x - c.x, e.y - c.y) <= (R + 1) * FP).map((e) => e.id);
        for (const id of held) this.awaiting.add(id);
        this.later.push({
          t: T,
          fn: () => {
            for (const id of held) this.awaiting.delete(id);
            for (let k = 0; k < 3; k++) this.later.push({ t: k * 0.1, fn: () => this.circle(p, (R * (k + 1)) / 3, 0x6affd8, 0.45) });
            this.weld(p.clone().setY(p.y + 0.2), 0x6affd8, 14);
            for (let i = 0; i < 46 * this.density; i++) {
              const a = Math.random() * 6.2832;
              const d = Math.sqrt(Math.random()) * R;
              this.chips.spawn(p.clone().add(new Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)), new Vector3(0, 2.2 + Math.random() * 1.6, 0), 1 + Math.random() * 0.5, 0.04 + Math.random() * 0.03, 0x3c4244, 7, 0.3, p.y - 0.05, 0.2);
            }
          },
        });
        return true;
      }
      case 'gel': {
        // Gel électronique (the user 07/12: « envoi sous forme de rayon vivant avec cercles concentriques. Stase autour
        // du bâtiment »): a living beam from the Accumulateur to the building, swelling and thinning, rings running
        // along it; frost bursts off its walls in flakes and a white cold sinks round its foot (the shell of stasis
        // round it while it lasts: Effects.zSpells).
        const b = near((e) => e.def.kind === 'building' && e.frozen > 0, 6);
        const r = b ? (b.def as { size: number }).size * 0.5 : 1;
        const to = b ? this.at(b.x, b.y, 1.2 + r * 0.4) : p.clone().setY(p.y + 1);
        const at = this.spindleCast(hidden ? undefined : caster, to, 0.72);
        const from = hidden ? to : at.wait ? at.from() : head(caster);
        const T = at.wait + 0.25 + from.distanceTo(to) * 0.03;
        for (let k = 0; k < 24 && !hidden; k++)
          this.later.push({
            t: at.wait + k * 0.03,
            fn: () => {
              // straight from its mouth, only its width alive (the user 23/12: « Ne pas bouger le rayon pendant le tir »)
              const from = at.wait ? at.from() : head(caster);
              const w = 0.1 + 0.06 * Math.sin(k * 1.3) * Math.sin(k * 0.45);
              this.streaks.spawn(0x9adfff, from, to, 0, 0.05, 0, w, 0.9);
              this.streaks.spawn(0xffffff, from, to, 0, 0.04, 0, w * 0.35, 0.8);
            },
          });
        // (from its mouth as it fires, not where it was before it turned)
        if (!hidden) this.later.push({ t: at.wait, fn: () => this.pulses.send(at.wait ? at.from() : from, to, 0x9adfff, 10, 0.07, T - at.wait, 0.35, 0.35) });
        if (b) this.awaiting.add(b.id);
        this.later.push({
          t: T,
          fn: () => {
            if (b) this.awaiting.delete(b.id);
            const foot = to.clone().setY(heightAt(this.map, to.x, to.z) + 0.1);
            this.grains(to, 0xd8f0ff, 34, r * 2.2 + 1, 2.2, 0.08, 0.2, 1.6);
            this.grains(to, 0xa8d8f4, 16, r * 1.8 + 1, 1.6, 0.11, 0.2, 1.8);
            this.vapour(foot, 0xe4f2fa, 30, r + 1.6, 2.6, 1.2, 0.03, 0.5);
          },
        });
        return true;
      }
      case 'vacarme': {
        // Balise de vacarme: the Accumulateur fires the beacon; it drives into the ground in dust and gravel, and
        // its first cry shakes the dust off the ground round it (its rings of sound while it stands: Effects.zSpells).
        const at = this.spindleCast(hidden ? undefined : caster, p, 0);
        // it stands from the cast in the sim, but cries only once landed
        const beacon = hidden ? undefined : near((e) => e.type === 'vacarme', 1);
        if (beacon) this.awaiting.add(beacon.id);
        const land = () => {
          if (beacon) this.awaiting.delete(beacon.id);
          dust(p, 14, 1.3);
          this.weld(p.clone().setY(p.y + 0.2), 0xd8ff8a, 8, 1.2);
          this.later.push({ t: 0.25, fn: () => this.vapour(p, 0xc8b890, 26, BALANCE.abilities.vacarme.radius ?? 4, 0.9, 0.6, 0.04, 0.35) });
        };
        if (hidden) land();
        else if (at.wait) this.later.push({ t: at.wait, fn: () => this.pod(at.from(), p, land) });
        else this.pod(head(caster), p, land);
        return true;
      }
      case 'cone':
        // Nuage de nanites: nothing but its flies, pouring out of the caster (Effects.zSpells, render/zfx.ts Nanites).
        return true;
      case 'gravite':
        // Gravité alourdie (the user 07/12: « Trop d'animations. il faut juste les cercles qui émanent de l'unité »):
        // nothing at the cast but its field, the dotted green rings going out of the socle (zfx.ts GravityField).
        this.spindleCast(hidden ? undefined : caster, p, 0.4);
        return true;
      case 'kitdetection':
      case 'kitinvisibilite':
      case 'kitreparateur':
      case 'kitpatte': {
        // A kit from the Centre K: a pod comes down out of the sky onto the socle and is welded on in a shower of
        // sparks, a few offcuts of plate falling; each kit its colour.
        const color = { kitdetection: 0xffe06a, kitinvisibilite: 0xb8ffc8, kitreparateur: 0x9affd0, kitpatte: 0xffa040 }[c.kind]!;
        const s = near((e) => e.def.kind === 'unit' && e.support !== 0, 2);
        const to = head(s);
        const from = to.clone().add(new Vector3(-2.5, 11, -1));
        // (slower and bigger, the user 07/12: « on ne voit pas le kit tomber »)
        const T = 0.85;
        if (s) KIT_LANDS.set(`${s.id}:${c.kind}`, performance.now() / 1000 + T);
        this.chips.spawn(from, to.clone().sub(from).divideScalar(T), T / 0.78, 0.45, 0x56635a, 0, 0.8, to.y - 0.5);
        this.streaks.spawn(color, from, to, T, 0.25, 2.4, 0.12, 0.9);
        this.later.push({
          t: T,
          fn: () => {
            for (let k = 0; k < 4; k++) this.later.push({ t: k * 0.14, fn: () => this.weld(to.clone().add(rnd(0.25)), color, 9) });
            this.grains(to, 0x56635a, 7, 1.4, 1.6, 0.08, 0.2, 1.4);
            this.circle(to.clone().setY(heightAt(this.map, to.x, to.z) + 0.08), (s ? s.radius / FP : 0.6) + 0.35, color, 0.5, 0.6);
          },
        });
        return true;
      }
    }
    return false;
  }

  // ---- The Isdaris' spells (the user 07/12, as for the Humans' and the Z's). Theirs is energy held in crystal: thin
  // lines of light drawn clean and straight, circles traced on the ground, slivers of crystal; no cloud of round lights. ----

  /** Lines of light climbing out of the ground over a disc (or on its rim alone), each a short stroke rising and gone. */
  private rise(p: Vector3, R: number, color: number, n: number, h: number, rim = false, down = false): void {
    for (let i = 0; i < n * this.density; i++) {
      const a = Math.random() * 6.2832;
      const d = rim ? R : Math.sqrt(Math.random()) * R;
      const foot = p.clone().add(new Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
      const top = foot.clone().setY(foot.y + h * (0.6 + Math.random() * 0.6));
      this.later.push({ t: Math.random() * 0.35, fn: () => this.streaks.spawn(color, down ? top : foot, down ? foot : top, 0.35 + Math.random() * 0.2, 0.15, 0.5, 0.045, 0.85) });
    }
  }

  /** The Isdaris' spells, each cast its own way; false: not one of them (Effects.ability draws it). */
  private isCast(world: World, c: { kind: string; x: number; y: number; id?: number }): boolean {
    const p = this.at(c.x, c.y, 0.1);
    const near = (ok: (e: Entity) => boolean, reach = 14) => [...world.entities.values()].filter((e) => e.hp > 0 && ok(e) && Math.hypot(e.x - c.x, e.y - c.y) <= reach * FP).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    const head = (e: Entity | undefined) => (e ? this.at(e.x, e.y, (soars(e) ? this.air(e.x, e.y) : 0) + (this.top(e.id) ?? 0.9 + (e.radius / FP) * 0.8) * 0.85) : p.clone().setY(p.y + 1.2));
    const beam = (a: Vector3, b: Vector3, color: number, life = 0.3, width = 0.07) => this.streaks.spawn(color, a, b, 0, life, 0, width, 0.9);
    const shards = (at: Vector3, color: number, n: number, out = 1.6) => this.grains(at, color, n, out, 2.4, 0.07, 0.18, 1.3);
    const sweep = (R: number, color: number, steps = 3, life = 0.35) => {
      for (let k = 1; k <= steps; k++) this.later.push({ t: (k - 1) * 0.12, fn: () => this.circle(p, (R * k) / steps, color, life, k === steps ? 0.8 : 0.45) });
    };
    switch (c.kind) {
      case 'enfouissement': {
        // Enfouissement: the Créature digs itself in, or tears itself out: clods and earth thrown up round the spot,
        // dust rolling off it (its mound while it lies under: Effects.isSpells).
        const cr = near((e) => e.type === 'creature', 1);
        const out = !cr?.burrowed;
        if (cr) this.buriedAt.delete(cr.id); // its dust rises again each time it goes under
        this.grains(p, 0x6a5238, out ? 26 : 18, 1.5, out ? 3.2 : 2.2, 0.11, 0.6, 1.4);
        this.grains(p, 0x8a7050, 14, 1.1, 1.8, 0.07, 0.5, 1.1);
        this.vapour(p, 0xb09870, 14, 1.3, 1, 0.7, 0.12, 0.55);
        return true;
      }
      case 'double': {
        // Double énergétique: a line from the Druide's hand to the one it copies, and the copy drawn beside it by
        // lines of light climbing from the ground (the copy's see-through body: render/units.ts).
        // the copy just made (point 348), not an older Double standing nearer the spot
        const made = c.id !== undefined ? world.entities.get(c.id) : undefined;
        const copy = made?.illusion ? made : undefined;
        if (copy && !knownDouble(world, copy, this.player, this.allSeeing)) return true; // an opponent sees no cast
        const at = copy ? this.at(copy.x, copy.y, 0.08) : p;
        beam(head(near((e) => e.type === 'druide')), p.clone().setY(p.y + 0.8), 0x7dffb0);
        this.circle(at, (copy ? copy.radius / FP : 0.4) + 0.25, 0x7dffb0, 0.6);
        this.rise(at, (copy ? copy.radius / FP : 0.4) + 0.1, 0x7dffb0, 16, copy ? (this.top(copy.id) ?? 1.2) : 1.2);
        return true;
      }
      case 'concentration': {
        // Concentration énergétique: a line from the Druide to the spot, the block's outline traced on the ground and
        // its walls climbing from it, slivers of crystal thrown off as it sets (the prism while it stands: Effects.isSpells).
        const R = BALANCE.abilities.concentration.radius ?? 3;
        beam(head(near((e) => e.type === 'druide')), p.clone().setY(p.y + 0.3), 0x8fe8ff);
        sweep(R, 0x8fe8ff, 2, 0.5);
        this.later.push({ t: 0.15, fn: () => (this.rise(p, R, 0x8fe8ff, 34, 1.3, true), shards(p.clone().setY(p.y + 0.3), 0xc8f4ff, 22, R * 0.9)) });
        return true;
      }
      case 'silence': {
        // Silence des ions: a line from the Druide to the spot (its scaffold while it lasts, put up bar by bar:
        // Effects.isSpells; no circles or falling lines, which were the Manteau's, the user 07/12).
        beam(head(near((e) => e.type === 'druide')), p.clone().setY(p.y + 0.3), 0x3ae6ff);
        return true;
      }
      case 'chocmental': {
        // Choc mental: a fine, straight violet line from the Assassin to the head it strikes, three short pulses of light
        // running down it (the user 07/12: « l'éclair, bof », something cleaner, like the orb and the drone), and a circle
        // closing in on the feet of those it holds (the spiral round their heads: Effects.isSpells).
        const from = head(near((e) => e.type === 'assassin'));
        for (const e of world.entities.values()) {
          if (e.hp <= 0 || HELD_BY.get(e.id) !== 'chocmental' || Math.hypot(e.x - c.x, e.y - c.y) > 4 * FP) continue;
          const to = head(e);
          beam(from, to, 0xc08aff, 0.5, 0.025);
          for (let k = 0; k < 3; k++) this.later.push({ t: k * 0.09, fn: () => this.streaks.spawn(0xe8d8ff, from, to, 0.2, 0.04, 0.7, 0.07, 1) });
          const foot = this.at(e.x, e.y, 0.08);
          for (let k = 0; k < 3; k++) this.later.push({ t: 0.1 + k * 0.1, fn: () => this.circle(foot, e.radius / FP + 0.9 - k * 0.3, 0xc08aff, 0.25, 0.6) });
        }
        return true;
      }
      case 'ciblage': {
        // Ciblage: the Observateur's red line falls on each one it marks, a target closing on it (the user 07/12: « trop
        // discret. Le jet ne part pas de l'objet »: from the device it holds, a wider, brighter line, a bigger target).
        const spy = near((e) => e.type === 'espion');
        const from = (spy && (this.muzzle(spy.id) ?? this.centre(spy.id))) ?? head(spy);
        const R = BALANCE.abilities.ciblage.radius ?? 2;
        for (const e of world.entities.values()) {
          if (e.hp <= 0 || !(e.marked > 0) || Math.hypot(e.x - c.x, e.y - c.y) > (R + 2) * FP) continue;
          beam(from, head(e), 0xff4a3a, 0.9, 0.1);
          beam(from, head(e), 0xffd0c0, 0.6, 0.035);
          const foot = this.at(e.x, e.y, 0.08);
          const r = e.def.kind === 'building' ? (e.def as { size: number }).size * 0.5 : e.radius / FP;
          this.holos.flash('reticle', foot, r + 0.7, 0, 0xff5a4a, 2.2);
        }
        return true;
      }
      case 'manteau': {
        // Manteau: nothing but its dome, let down over its reach (the user 07/12: « Enlever les traits qui descendent »;
        // its dome while it lasts: Effects.lasting; the see-through bodies under it: render/units.ts).
        return true;
      }
      case 'renvoi': {
        // Sphère de renvoi: a golden line from the Voyageur to the one it covers, the sphere's meridians drawn round it
        // from its feet to over its head, slivers of gold glass thrown off as it closes (the sphere: Effects.isSpells).
        const t = near((e) => e.reflect > 0, 3);
        const foot = t ? this.at(t.x, t.y, (soars(t) ? this.air(t.x, t.y) : 0) + 0.05) : p;
        const r = (t ? t.radius / FP : 0.5) + 0.35;
        const tall = t ? (this.top(t.id) ?? 0.9 + (t.radius / FP) * 0.8) : 1.2;
        beam(head(near((e) => e.type === 'voyageur')), foot.clone().setY(foot.y + tall * 0.5), 0xffd860);
        const top = foot.clone().setY(foot.y + tall + 0.3);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * 6.2832;
          this.streaks.spawn(0xffd860, foot.clone().add(new Vector3(Math.cos(a) * r * 0.3, 0, Math.sin(a) * r * 0.3)), top, 0.35, 0.3, 1.2, 0.05, 0.9, 0);
          this.streaks.spawn(0xffd860, foot.clone().add(new Vector3(Math.cos(a) * r, tall * 0.5, Math.sin(a) * r)), top, 0.3, 0.25, 0.6, 0.04, 0.7, 0);
        }
        this.circle(foot, r, 0xffd860, 0.6);
        this.later.push({ t: 0.35, fn: () => shards(top, 0xffe9a0, 12, 1.2) });
        return true;
      }
      case 'dephasage':
        // Déphasage: nothing round it (the user 07/12: « Pas de cercle au sol, pas d'animation de cercles qui montent »):
        // the Béhémoth itself turns into two glitching holograms while it lasts (render/views.ts setPhaseHolo).
        return true;
      case 'portedephasage': {
        // Porte de déphasage: the bodies slip out of phase (their see-through bodies and rings while it lasts:
        // render/units.ts, Effects.lasting). (the user 07/12: « Enlever les traits verticaux. Quelque chose de plus
        // discret pour l'impact que le cercle déjà utilisé par l'observatoire. Le motif hexagonal … plus discret »)
        const R = BALANCE.abilities.portedephasage.radius ?? 6;
        this.holos.flash('phase', p, R + 0.3, 0, 0xdff4ff, 1.4);
        return true;
      }
      case 'bouclierplasma': {
        // Bouclier de plasma: no case of glass; its wall of smoke-lit light stands up round the building as it comes on
        // (render/isfx.ts SmokeWalls, Effects.lasting).
        return true;
      }
      case 'observatoire': {
        // Observatoire: nothing but its hexagonal grid spreading over the zone (the user 07/12: « Pas besoin d'avoir
        // plusieurs animations de cercle. Le motif hexagonal qui s'étend est suffisant »; Effects.isSpells).
        return true;
      }
    }
    return false;
  }

  /** Frigg's Soumission: which Frigg holds each unit it took (the sim keeps only its old side), by the unit's id. */
  private readonly heldBy = new Map<number, number>();

  /** Frigg's Soumission cast: the Frigg nearest the point holds the unit taken there (its beam: Effects.godSpells). */
  private soumission(world: World, c: { x: number; y: number }): void {
    const by = (ok: (e: Entity) => boolean) => [...world.entities.values()].filter((e) => e.hp > 0 && ok(e)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    const held = by((e) => e.charm > 0 && Math.hypot(e.x - c.x, e.y - c.y) <= 2 * FP);
    const frigg = by((e) => e.type === 'frigg');
    for (const id of this.heldBy.keys()) if (!(world.entities.get(id)?.charm ?? 0)) this.heldBy.delete(id); // those let go
    if (held && frigg) this.heldBy.set(held.id, frigg.id);
  }

  private ability(kind: string, p: Vector3, alch = false): void {
    switch (kind) {
      case 'explosiftoxique': // a sickly green cloud spreading over the zone
        this.explosion(p, 0.5);
        this.cloud(p, 0x8aff4a, 40, 2.4, 0.25, 3.5, 1.1);
        break;
      case 'silence': // a dome of cold blue sparks, then a ring at its edge
        this.cloud(p, 0x6ab8ff, 30, 4, 0.6, 2.5, 0.5);
        this.ring(p, 0x9ad0ff, 4, 1.2);
        break;
      case 'retourasgaard': // the god's gold circle, its rays and its dust, the 2 s it waits (Effects.homeWait)
        break;
      case 'canonorbitalvise': // the target marked, the beam a few seconds away: drawn from the order itself (isSpells)
        break;
      case 'canonorbital': // a beam from orbit, then its shock wave
        this.orbitalLands(p);
        break;
      case 'teleport':
      case 'teleportgroupe':
      case 'couloir':
        this.column(p, true);
        break;
      case 'deflagration': // a bolt of plasma striking down
        for (let i = 0; i < 10; i++) this.spawn(this.tex.glow, 0xd89cff, p.clone().setY(p.y + i * 0.5 + Math.random() * 0.2).add(rnd(0.15)), new Vector3(0, -3, 0), 0.25, 0.5, 0.2, 1, 0, true);
        this.explosion(p, 0.8);
        break;
      case 'chocmental':
        this.ring(p, 0xc08aff, 0.8, 0.8);
        break;
      case 'coupcirculaire':
      case 'feucirculaire':
        this.ring(p, 0xffc46a, kind === 'feucirculaire' ? 3 : 1.5, 0.5);
        break;
      case 'regenerant':
      case 'renvoi':
      case 'double':
        this.cloud(p, kind === 'renvoi' ? 0xffe08a : 0x7dffb0, 18, 1, 1.2, 1.2, 0.3);
        break;
      case 'reanimation': // a body stirring: green motes rising from the ground
        this.cloud(p, 0x5aff8a, 24, 0.8, 1.6, 1.6, 0.35);
        break;
      case 'napalm':
        this.explosion(p, 0.7);
        this.cloud(p, 0xff7a2a, 16, 0.8, 0.8, 1, 0.5);
        break;
      case 'camouflagewalkyrie': // nothing but her going see-through (the user 06/12: as in other RTS)
        break;
      case 'manteau':
      case 'camouflage':
      case 'dephasage':
      case 'portedephasage':
      case 'enfouissement':
        this.cloud(p, kind === 'enfouissement' ? 0xb08a60 : 0xe8f0ff, 20, kind === 'portedephasage' ? 4 : kind === 'manteau' ? 5 : 0.8, 0.5, 1.4, 0.4);
        break;
      case 'observatoire':
        this.ring(p, 0xfff4d0, 6, 1.6);
        break;
      case 'decollage':
        this.cloud(p, 0xb0a090, 16, 1, 0.4, 1.2, 0.6);
        break;
      case 'gravite': // drawn by zCast; its field while it lasts: zfx.ts GravityField
        break;
      case 'cridegueurre': { // Athéna's cry: a wave of dust thrown out from her along the ground, no ring at the reach
        const n = Math.round(34 * this.density);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832 + Math.random() * 0.2;
          const out = new Vector3(Math.cos(a), 0, Math.sin(a));
          this.spawn(this.tex.smoke, i % 2 ? 0xc8a878 : 0xa88a60, p.clone().addScaledVector(out, 0.5), out.multiplyScalar(4.2 + Math.random() * 1.2).setY(0.25), 0.75 + Math.random() * 0.25, 0.5, 1.5, 0.8, 0, false);
        }
        this.spawn(this.tex.glow, 0xff5030, p.clone().setY(p.y + 0.9), new Vector3(), 0.4, 1.4, 3.6, 0.8, 0, true);
        break;
      }
      case 'dissipation': // drawn on the one it reaches, from its shot (Effects.shot, Effects.cleanse)
        break;
      case 'lumiereardente': // sunlight falling on the zone (Effects.sunPatch, with the zone's reach)
        break;
      case 'gazeuphorisants': // a pink cloud spreading over the allies
        this.cloud(p, 0xff8ad8, 40, 3, 0.35, 3.5, 1);
        this.ring(p, 0xffb0e8, 3, 1);
        break;
      case 'festin': // the Allosaure tears into a corpse
        this.cloud(p, 0xb02020, 30, 1, 0.7, 1.8, 0.7);
        for (let i = 0; i < 14; i++) this.spawn(this.tex.glow, 0xd83030, p.clone().setY(p.y + 0.4), rnd(1.8).setY(1.5 + Math.random() * 1.5), 0.7, 0.22, 0.1, 1, 9, true);
        this.decal(p.clone().setY(p.y - 0.07), 1.2, 0x4a0c0c, 20);
        break;
      case 'jetdesable': // sand thrown into the vehicle's works
        for (let i = 0; i < 40; i++) this.spawn(this.tex.smoke, 0xc8a86a, p.clone().add(rnd(0.4)), rnd(2.6).setY(0.5 + Math.random() * 0.8), 1.6 + Math.random() * 0.8, 0.5, 1.6, 0.9, 0, false);
        this.cloud(p, 0xe8cc90, 20, 1.5, 0.3, 2.5, 0.8);
        break;
      case 'acidedissolvant': // a torrent of acid: splashes, fumes and a burnt stain
        for (let i = 0; i < 36; i++) this.spawn(this.tex.glow, 0x9aff3a, p.clone().add(rnd(0.6)).setY(p.y + 0.4), rnd(3).setY(2.5 + Math.random() * 2.5), 1.1, 0.4, 0.15, 1, 9, true);
        this.cloud(p, 0x7aff3a, 30, 1.8, 0.6, 2.8, 0.9);
        this.decal(p.clone().setY(p.y - 0.07), 1.8, 0x2c4a0c, 20);
        break;
      case 'posermine': // the mine dug in under the tank
        this.cloud(p, 0x8a7a62, 8, 0.4, 0.3, 0.8, 0.4);
        break;
      case 'minechimique': // it goes off: a blast and a cloud, green for the Bourdon's alchemical mine, orange-amber
        // for the Char Pégase's chemical one, like its glow (the user, 2026-11-24)
        this.explosion(p, 0.6);
        this.cloud(p, alch ? 0x8aff4a : 0xff6a08, 24, 1.5, 0.3, 2.5, 0.9);
        break;
    }
  }


  /**
   * The Humans' lasting spells, each drawn its own way on the unit or the ground while it lasts (chosen by the user,
   * 2026-11-23): Peau de roc's stone scales, Régénérant's green veins, Gaz euphorisants' violet puffs, Camouflage's haze,
   * poison drops, Napalm's flames on a held machine, a mine's blink and trigger circle, the Réservoir's fuse sparks,
   * Explosif toxique's fog, Observation céleste's column of light, a Cadavre réanimé's flies. The Stimulant keeps its
   * badge. Call every frame; render only.
   */
  lasting(world: World, sees: (e: Entity) => boolean, alpha: number, dt: number): void {
    const t = performance.now() / 1000;
    const chance = (rate: number) => Math.random() < dt * rate * this.density;
    let rocks = 0;
    this.poolN = 0;
    for (const e of world.entities.values()) {
      if (e.def.kind !== 'unit' || e.inside || e.hp <= 0 || !sees(e)) continue;
      const worn = wornColours(e);
      if (worn.length) this.wore.set(e.id, worn);
      else this.wore.delete(e.id);
      // (Osiris has no flies round him any more, only in his Nuée: the user 22/12, after Adrien's mail of 20/12, backlog 422:
      // « Graphiquement enlever les mouches autour de lui ne les laisser que pour l'effet du sort Nuée nauséabonde »)
      const putrid = e.type === 'immortel' && e.owner >= 0 && world.level(e.owner, 'auraputride') > 0;
      const lasting = putrid || e.swarm > 0 || e.skin > 0 || e.ferveur > 0 || e.pace > 0 || e.camo > 0 || e.poison > 0 || HELD_BY.has(e.id) || e.fuse > 0 || e.type === 'cadavre' || e.type === 'minechimique' || e.type === 'minealchimique' || e.type === 'esprit' || this.infused.has(e.id) || MIASMA.has(e.id) || this.miasmaAt.has(e.id);
      if (!lasting) continue;
      const { foot, r, tall, seed, onBody } = this.frame(e, alpha);
      // Peau de roc: stones floating a little off the body, drifting slowly round it and bobbing (the user, 07/12).
      if (e.skin > 0 && !this.awaiting.has(e.id)) {
        for (let i = 0; i < 16 && rocks < MAX_ROCKS; i++) {
          const w = t * (0.5 + (i % 3) * 0.15) + i * 1.7;
          const at = onBody(seed + i * 2.39 + t * 0.25, 0.3 + ((i * 0.37) % 0.65), 0.14 + 0.05 * Math.sin(w)).add(new Vector3(0, 0.08 * Math.sin(w * 1.3), 0));
          this.rockM.makeRotationFromEuler(this.rockSpin.set(Math.sin(w) * 0.5, seed + i + t * 0.3, Math.cos(w) * 0.4)).scale(this.rockScale).setPosition(at);
          this.rocks.setMatrixAt(rocks++, this.rockM);
        }
      }
      // Régénérant: three green lights spiralling up round it, each leaving a fine fading trail (the user 07/12: « des
      // lumières tournoyant autour de lui », the game's code: lights turning in a spiral = healing). Each frame lays the
      // bit of helix it went along since the last as a short beam, so the trail is drawn, not dotted with glows.
      if (e.ferveur > 0 && !this.awaiting.has(e.id) && dt > 0) {
        const at = (k: number, s: number) => {
          const h = (s * 0.55 + k / 3 + seed) % 1;
          return { h, p: onBody(seed + (k * 6.28) / 3 + s * 5, 0.04 + h * 0.96, 0.1 - h * 0.05) };
        };
        for (let k = 0; k < 3; k++) {
          const a = at(k, t - dt);
          const b = at(k, t);
          if (b.h < a.h) continue; // (back at its feet)
          this.streaks.spawn(0x5aff8a, a.p, b.p, 0, 0.4, 0, 0.035, Math.sin(Math.PI * b.h));
        }
      }
      // Transfusion (trial): water-green lights spiralling up round the god, quicker than the Régénérant's, a while.
      const inf = this.infused.get(e.id);
      if (inf !== undefined && dt > 0) {
        if (inf <= dt) this.infused.delete(e.id), AURA.delete(e.id);
        else this.infused.set(e.id, inf - dt);
        const fade = Math.min(1, inf / 0.5);
        // its whole body lit green, its silhouette brighter, as long as the lights turn round it
        if (inf > dt) AURA.set(e.id, fade * Math.min(1, (INFUSED - inf) / 0.15));
        // up its whole body: its model's own height, a god's being far more than its girth says
        const up = Math.max(1, ((this.top(e.id) ?? foot.y + tall) - foot.y) / tall);
        const at = (k: number, s: number) => {
          const h = (s * 1.1 + k / 4 + seed) % 1;
          return { h, p: onBody(seed + (k * 6.28) / 4 + s * 9, (0.03 + h * 0.97) * up, 0.12 - h * 0.06) };
        };
        for (let k = 0; k < 4; k++) {
          const a = at(k, t - dt);
          const b = at(k, t);
          if (b.h < a.h) continue;
          this.streaks.spawn(INFUSION, a.p, b.p, 0, 0.55, 0, 0.16, Math.sin(Math.PI * b.h) * fade);
        }
      }
      // Gaz euphorisants: violet puffs rising off its head, as the cloud.
      if (e.pace > 0 && e.paceMove > 100 && chance(7)) {
        // (puffs of the gas itself, not lights: the user's rule of 06/12)
        this.spawn(this.tex.smoke, 0xac94ff, foot.clone().add(rnd(r * 0.6)).setY(foot.y + tall), new Vector3((Math.random() - 0.5) * 0.4, 0.7, 0), 1.2, 0.14, 0.34, 0.75, 0, false);
      }
      // (The Belluaire's Camouflage: no haze round its legs any more, the user 07/12; a white ghost, render/views.ts.)
      // Poison (Lames empoisonnées): green drops falling off it.
      // (drops of venom, not lights: small, dark, not added up, the vigie 23/12; nothing else poisons)
      if (e.poison > 0 && chance(18)) {
        this.spawn(this.tex.glow, 0x3f7a12, onBody(Math.random() * 6.28, 0.6 + Math.random() * 0.3), new Vector3(), 0.6, 0.08, 0.05, 0.9, 6, false);
      }
      // Lames empoisonnées (the user 23/12: « ça doit laisser une trainée verte de miasmes »): green smoke in the wake of
      // the lance's point, hanging in the shape of its cut till it thins out (render/miasma.ts).
      const blade = MIASMA.get(e.id);
      const was = this.miasmaAt.get(e.id);
      if (blade) this.miasmaAt.set(e.id, blade);
      else this.miasmaAt.delete(e.id);
      MIASMA.delete(e.id);
      if (blade && was && dt > 0) this.miasma.cut(was, blade, foot, dt, this.density);
      // Napalm: the machine it holds burns where it stands.
      const by = HELD_BY.get(e.id);
      if (by && e.held === 0) HELD_BY.delete(e.id);
      // (lower and smaller than it was, so the machine is seen burning, not hidden in its flames: the user 07/12)
      else if (by === 'napalm' && !this.awaiting.has(e.id)) this.burn(foot.clone().setY(foot.y + 0.15), 0.25, r * 1.2, dt, e.id);
      // Mines: a red light blinking, the Bourdon's quicker, and a faint circle at their trigger reach on each blink.
      if (e.type === 'minechimique' || e.type === 'minealchimique') {
        const rate = e.type === 'minealchimique' ? 3 : 1;
        const phase = (t * rate + seed) % 1;
        const on = phase < 0.4;
        this.hold(this.tex.glow, 0xff3020, foot.clone().setY(foot.y + 0.2), on ? 0.55 : 0.25, on ? 1 : 0.5, dt, true);
        if (on && ((t - dt) * rate + seed) % 1 >= 0.4) this.ring(foot.clone(), 0xff4030, e.type === 'minechimique' ? BALANCE.abilities.posermine.radius / 2 : BALANCE.abilities.minealchimique.radius, 0.3);
      }
      // Explosion suicidaire: the Réservoir's fuse throwing yellow sparks.
      if (e.fuse > 0 && chance(30)) this.spawn(this.tex.glow, 0xffd060, foot.clone().setY(foot.y + tall), rnd(1.5).setY(1.5), 0.3, 0.1, 0.02, 1, 6, true);
      // Cadavre réanimé: black flies round its head.
      if (e.type === 'cadavre') this.flies(foot, tall, t, dt);
      // Nuée nauséabonde (the user 06/12: « déplacer sur la zone d'effet le brouillard verdâtre avec particules qui est
      // autour de la tête d'Osiris »): the same flies and sickly haze, spread over the whole zone it hurts in.
      // It comes and goes little by little (the user 06/12, on run 2: « plus progressivement, pas d'un coup »): over
      // some two seconds at each end.
      const nueeK = e.swarm > 0 ? Math.min(1, (ticks(BALANCE.abilities.nuee.duration) - e.swarm) / (2.5 * TICK_RATE), e.swarm / (2.5 * TICK_RATE)) : 0;
      if (nueeK > 0) this.swarms(e, foot, r, tall, t, dt, seed, BALANCE.abilities.nuee.radius ?? 3, nueeK);
      // (An Immortel's Aura putride gives way to it, and comes back as it thins.)
      if (putrid && nueeK < 1) this.swarms(e, foot, r, tall, t, dt, seed, 0, 1 - nueeK);
      if (e.type === 'esprit') this.spirit(e, foot, tall, t, dt, chance);
    }
    this.rocks.count = rocks;
    sendFirst(rocks, this.rocks.instanceMatrix);
    this.pools.count = this.poolN;
    sendFirst(this.poolN, this.pools.instanceMatrix, this.pools.instanceColor);
    // The Belluaire's net stays on its prey while it holds it.
    for (const e of world.entities.values()) if (e.held > 0 && e.hp > 0 && this.nets.has(e.id) && sees(e)) this.nets.hold(e.id, this.at(e.x, e.y, soars(e) ? this.air(e.x, e.y) : 0));
    for (const r of this.fireRains.values()) this.fireRain(r, world.tick + alpha);
    this.zSpells(world, sees, alpha, dt);
    this.isSpells(world, sees, alpha, dt);
    this.godSpells(world, sees, alpha, dt);
    // The napalm's little fires: up quickly, then dying down to nothing.
    this.napalmFires = this.napalmFires.filter((f) => {
      f.age += dt;
      const k = Math.min(1, f.age / (f.up ?? 0.3)) * Math.min(1, (f.life - f.age) / (f.out ?? 1.2));
      if (k <= 0) return false;
      this.fireAuras.step(f.id, f.at.clone().setY(f.at.y + 0.2 * k), f.at.y, f.id, 0.7 * k + 0.1, f.size * (0.4 + 0.6 * k), this.density);
      return true;
    });
    this.fireAuras.sweep();
    this.hammerFlares.sweep(dt);
    // Explosif toxique: a low green fog over the whole zone.
    for (const c of world.clouds) {
      if (c.hits <= 0) continue;
      const p = this.at(c.x, c.y, 0.05);
      const R = c.r / FP;
      for (let n = Math.floor(dt * 14 * R) + (Math.random() < (dt * 14 * R) % 1 ? 1 : 0); n > 0; n--) {
        const a = Math.random() * 6.28;
        const d = Math.sqrt(Math.random()) * R;
        this.spawn(this.tex.smoke, 0x7ac040, p.clone().add(new Vector3(Math.cos(a) * d, 0.1, Math.sin(a) * d)), new Vector3(0, 0.1, 0), 1.8, 0.6, 1.2, 0.45, 0, false);
      }
    }
    // Observation céleste: a soft column of light from the sky onto the spot, small sparkles over the zone.
    for (const sc of world.scans) {
      if (sc.left <= 0) continue;
      const p = this.at(sc.x, sc.y, 0.05);
      const R = sc.radius ?? BALANCE.rules.observation.radius;
      // A Z player's Balise de révélation has no column from the sky (the user, 04/12: too dazzling), and fainter green
      // sparkles: its radar sweep (Effects.zSpells) and its ring (render/marks.ts) say where it is.
      const z = world.players[sc.owner]?.faction === 'z';
      // Athéna's Chouette (the user 06/12, on run 2: « pas besoin d'une animation pour Athéna pour ce sort… Il faut que
      // le vol de la chouette soit calé sur le cercle d'effet »): no column of light and nothing at Athéna, an owl
      // flying round the zone's edge.
      if (world.players[sc.owner]?.faction === 'dieux') {
        this.owls.put(sc, p, R);
        continue;
      }
      // The Humans' Observation céleste: a sky chart in lines of light on the zone, in place of the column of
      // light and its sparkles (the user 07/12: « Enlever la colonne de lueur »). render/humanfx.ts Charts.
      if (world.players[sc.owner]?.faction === 'humains') {
        this.charts.put(sc, p.clone().setY(p.y + 0.04), R, sc.left / TICK_RATE);
        continue;
      }
      // (no column for the Isdaris' Observatoire either: « Enlever la colonne de lumière du milieu », the user 07/12)
      if (!z && world.players[sc.owner]?.faction !== 'isdaris' && chance(25)) this.spawn(this.tex.glow, 0xfff0c0, p.clone().add(rnd(0.3)).setY(p.y + Math.random() * 6), new Vector3(0, -2, 0), 0.8, 1.2, 0.8, 0.45, 0, true);
      if (world.players[sc.owner]?.faction === 'isdaris') continue;
      if (chance(2 * R)) {
        const a = Math.random() * 6.28;
        const d = Math.sqrt(Math.random()) * R;
        this.spawn(this.tex.glow, z ? 0xb8ffa0 : 0xfff6dc, p.clone().add(new Vector3(Math.cos(a) * d, 0.3, Math.sin(a) * d)), new Vector3(0, 0.2, 0), 1, 0.1, 0.03, z ? 0.4 : 0.9, 0, true);
      }
    }
  }


  /** Where a unit or building stands between two ticks, for the effects drawn on it: its foot, girth, height, a seed for
   * its own phase, and a point on its body at an angle and a fraction of its height. */
  private frame(e: Entity, alpha: number) {
    const x = (e.px + (e.x - e.px) * alpha) / FP;
    const z = (e.py + (e.y - e.py) * alpha) / FP;
    const foot = new Vector3(x, heightAt(this.map, x, z) + (soars(e) ? airLift(this.map, x, z) : 0), z);
    const building = e.def.kind === 'building';
    const r = building ? (e.def as { size: number }).size * 0.5 : e.radius / FP;
    const tall = building ? 1.2 + r * 0.6 : 0.9 + r * 0.8;
    const onBody = (a: number, h: number, out = 0.05) => foot.clone().add(new Vector3(Math.cos(a) * (r + out), h * tall, Math.sin(a) * (r + out)));
    return { x, z, foot, building, r, tall, seed: e.id * 7.31, onBody };
  }

  /**
   * The Z's lasting spells drawn their own way (the user's picks, 2026-11-23): Gravité alourdie's rings crushing down
   * on a slowed enemy, the Nuage de nanites' swarm of flies round its caster, a frozen grid turning round a building
   * under Gel électronique, sound rings from a Balise de vacarme, magnetic rings orbiting what an Impulsion holds, a link
   * of light from the Centre K to what its Canon IEM took (its green shell: render/marks.ts), sparkles on an invisible
   * socle (its see-through body: render/units.ts), welding sparks on a self-repairing one, a radar sweep over a
   * Balise de révélation. Render only.
   */
  private zSpells(world: World, sees: (e: Entity) => boolean, alpha: number, dt: number): void {
    const t = performance.now() / 1000;
    const chance = (rate: number) => Math.random() < dt * rate * this.density;
    for (const e of world.entities.values()) {
      const zfx = e.heavy > 0 || e.gravity > 0 || e.frozen > 0 || e.type === 'vacarme' || e.seizedLeft > 0 || HELD_BY.get(e.id) === 'impulsion' || (e.support & (KIT.detection | KIT.invisibilite | KIT.reparateur)) !== 0 || e.cone > 0;
      if (!zfx || e.inside || e.hp <= 0 || !sees(e)) continue;
      const { foot, building, r, tall, seed } = this.frame(e, alpha);
      // Gravité alourdie (the user 07/12: electronics and LCD for the machines, no dot rings): a slowed enemy's
      // afterimages (render/gravityfx.ts; no icon over it, the user 23/12), and the field round the socle drawn in dashes
      // (render/zfx.ts GravityField).
      if (e.heavy > 0 && this.inView(foot.x, foot.z)) {
        const model = this.model(e.id);
        const hang = model && (e.def as UnitDef).flying ? Math.max(0, model.getWorldPosition(this.flyAt).y - foot.y) : 0;
        if (model) this.heavies.put(e.id, model, foot, Math.max(0.5, (this.top(e.id) ?? foot.y + hang + tall) - foot.y - hang));
      }
      if (e.gravity > 0) this.field.put(String(e.id), foot, 18);
      // Nuage de nanites: its swarm of mechanical flies whirls round the caster, nothing on the machines it covers.
      if (e.cone > 0) {
        const h = (this.top(e.id) ?? foot.y + tall) - foot.y;
        const ahead = this.model(e.id)?.getWorldDirection(new Vector3());
        const from = this.muzzle(e.id)?.sub(foot) ?? new Vector3(0, h * 0.8, 0);
        this.nanites.put(e.id, foot, BALANCE.abilities.cone.radius, h, Math.min(1, this.density + 0.2), BALANCE.abilities.cone.duration - e.cone / TICK_RATE, from, ahead ? Math.atan2(ahead.z, ahead.x) : e.id * 2.4);
      }
      // Gel électronique: a shell of stasis round the whole building (render/zfx.ts Stasis).
      if (building && e.frozen > 0 && !this.awaiting.has(e.id)) this.stasis.put(e.id, foot, r * 1.25, (this.top(e.id) ?? tall) * 1.15, 0x9adfff, true);
      // Balise de vacarme (the user 07/12: « une animation d'air montre l'intensité du son émis »): on each cry a front
      // of troubled air runs out to its reach (render/zfx.ts Fronts), as tall as the cry is loud (every third the
      // loudest), and the dust it passes over is lifted in grains and puffs.
      if (e.type === 'vacarme' && !this.awaiting.has(e.id) && Math.floor(t / 0.55 + seed) !== Math.floor((t - dt) / 0.55 + seed)) {
        const RV = BALANCE.abilities.vacarme.radius;
        const loud = Math.floor(t / 0.55 + seed) % 3 === 0 ? 1 : 0.55;
        this.fronts.send(foot, RV, 1.6 * loud, 0.9);
        const n = Math.round(36 * loud * this.density);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.28 + Math.random() * 0.2;
          const out = new Vector3(Math.cos(a), 0, Math.sin(a));
          this.later.push({ t: Math.random() * 0.5, fn: () => {
            const at = foot.clone().addScaledVector(out, 0.5 + Math.random() * RV * 0.9);
            at.y = heightAt(this.map, at.x, at.z) + 0.05;
            this.spawn(this.tex.smoke, i % 2 ? 0xc8b48c : 0xb09a74, at, out.clone().multiplyScalar(1.6 * loud).setY(0.5 * loud), 0.8, 0.25, 0.7 * loud + 0.3, 0.45, 0, false);
            if (i % 3 === 0) this.chips.spawn(at, out.clone().multiplyScalar(1.2).setY(1.5 * loud + Math.random()), 0.6, 0.035, 0x6a5a44, 9, 0.5, at.y - 0.02);
          } });
        }
      }
      // Impulsion magnétique: a shell of magnetic stasis round each one it holds (render/zfx.ts Stasis).
      if (HELD_BY.get(e.id) === 'impulsion' && e.held > 0 && !this.awaiting.has(e.id)) this.stasis.put(e.id, foot, r + 0.3, (this.top(e.id) ?? tall) + 0.25, 0x6affd8);
      // Canon IEM: a link of green light from the Centre K to what it took.
      if (e.seizedLeft > 0) {
        const k = world.entities.get(e.seizedBy);
        if (k && chance(20)) this.streaks.spawn(0x8cff5a, this.at(k.x, k.y, 2), foot.clone().setY(foot.y + tall), 0, 0.15, 0, 0.05, 0.8);
      }
      // (Kit d'invisibilité: no sparkles, the user 07/12; its LCD skeleton as it takes hold: render/units.ts lcdSkeleton.)
      // (Kits Détection and auto-réparateur: no icon floating over the socle, it hid the view: the balancer, 13/12.)
    }
    this.nanites.step(dt, this.eye ? 2 / (this.eye.projectionMatrix.elements[5] * innerHeight) : 0);
    this.field.step(dt);
    this.heavies.step(dt);
    // Balise de révélation (a Z player's scans): a radar sweep turning over the zone, thin and soft (the user, 04/12:
    // it dazzled), a short trail behind it.
    for (const sc of world.scans) {
      if (sc.left <= 0 || world.players[sc.owner]?.faction !== 'z' || BEACON_FLYING.has(`${sc.x},${sc.y}`)) continue;
      const p = this.at(sc.x, sc.y, 0.1);
      const Rs = sc.radius ?? 4;
      if (BALISE !== 'radar') {
        this.lcd.put(`${sc.x},${sc.y}`, p, Rs, sc.left / TICK_RATE);
        continue;
      }
      const a = t * 1.8;
      this.streaks.spawn(0x8cff5a, p, p.clone().add(new Vector3(Math.cos(a) * Rs, 0, Math.sin(a) * Rs)), 0, 0.2, 0, 0.07, 0.35);
    }
    this.lcd.step(dt);
  }


  /**
   * The Isdaris lasting spells drawn their own way (the user's picks, 2026-11-23): a violet spiral round a head the Choc
   * mental holds, a golden sphere round a unit under the Sphère de renvoi, sparkles on a phased unit (its see-through
   * body, with the Double's, the Manteau's and the Assassin's: render/units.ts), a case of glass round a building
   * under the Bouclier de plasma, a dome of cold light with a marked edge over a Silence des ions, lines of field along
   * a Mur d'énergie, a low prism of energy over a Concentration énergétique, the zone the Canon orbital aims at (render/orbital.ts), sparkles over an Observatoire's zone.
   * A mound of earth over a buried Créature. Render only.
   */
  private isSpells(world: World, sees: (e: Entity) => boolean, alpha: number, dt: number): void {
    const t = performance.now() / 1000;
    const chance = (rate: number) => Math.random() < dt * rate * this.density;
    for (const e of world.entities.values()) {
      // Équilibreur 01/12: the Feu circulaire's zone, and the Zone de protection's (Adrien 20/12), drawn for every player who sees the unit.
      const guard = e.dome > 0;
      const fire = e.type === 'discobole' && e.owner >= 0 && world.level(e.owner, 'feucirculaire') > 0;
      const any = (HELD_BY.get(e.id) === 'chocmental' && e.held > 0) || e.reflect > 0 || e.phased > 0 || e.marked > 0 || e.shocks.some((until) => until > world.tick) || e.veil > 0 || e.burrowed || guard || fire;
      if (!any || e.inside || e.hp <= 0 || !sees(e)) continue;
      const { x, z, foot, building, r, tall, seed, onBody } = this.frame(e, alpha);
      // Bouclier protecteur: a slow ring of pale blue motes on the ground at the drone's reach (its centre's distance).
      // Feu circulaire: a flickering ring of embers at 1.5 from the machine's edge (World.gap), as the sim measures it.
      if (guard || fire) {
        const R = guard ? ABILITIES.zoneprotection.radius! : r + ABILITIES.feucirculaire.radius!;
        const p = foot.clone().setY(heightAt(this.map, x, z) + 0.1);
        const n = Math.round(R * 9);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.28 + t * (guard ? 0.12 : -0.4);
          const lit = guard ? (i % 4 ? 0.14 : 0.22) : 0.22 + 0.14 * Math.sin(t * 9 + i * 1.7);
          this.hold(this.tex.glow, guard ? (i % 4 ? 0x8fd8ff : 0xffffff) : i % 3 ? 0xff6a20 : 0xffc040, p.clone().add(new Vector3(Math.cos(a) * R, 0, Math.sin(a) * R)), lit, 1, dt, true);
        }
      }
      // Choc mental: a violet spiral round its head.
      if (HELD_BY.get(e.id) === 'chocmental' && e.held > 0) for (let i = 0; i < 10; i++) this.hold(this.tex.glow, 0xc08aff, onBody(t * 4 + i * 0.6, 0.75 + i * 0.04, -r * 0.4 + i * 0.03), 0.07, 1, dt, true);
      // Sphère de renvoi: a golden geodesic shell round the unit, turning (render/isfx.ts Holos).
      if (e.reflect > 0) this.holos.put(`${e.id}:renvoi`, 'sphere', foot, Math.max(r + 0.35, ((this.top(e.id) ?? tall) + 0.3) * 0.55), (this.top(e.id) ?? tall) + 0.1, 0xffd860);
      // Ciblage: a small red diamond turning over what is marked, as long as it is (the user 07/12: that the player
      // knows who is marked; render/isfx.ts Holos 'mark').
      // Provisional: a violet mark over what a Décharge weakens (Adrien 27/12).
      if (e.shocks.some((until) => until > world.tick)) this.holos.put(`${e.id}:shock`, 'mark', foot, 0.4, (this.top(e.id) ?? tall) + 0.7, 0xa050ff);
      if (e.marked > 0) this.holos.put(`${e.id}:mark`, 'mark', foot, 0.5, (this.top(e.id) ?? tall) + 0.45, 0xff4030);
      // Déphasage, a unit: thin rings sliding up its see-through body, out of phase (render/isfx.ts Holos).
      if (e.phased > 0 && !building && e.type !== 'behemoth') this.holos.put(`${e.id}:phase`, 'bands', foot, r + 0.15, (this.top(e.id) ?? tall) + 0.1, 0x9af0ff);
      // Bouclier de plasma, a building (the user 07/12: « Reprendre plutôt le cylindre de fumée testé pour le sort
      // Isdaris 4. Il entoure tous les bâtiments concernés »): a wall of light lit by drifting smoke round each one it
      // covers, fitted to its size, while it lasts (render/isfx.ts SmokeWalls).
      if (e.phased > 0 && building) this.smokeWalls.put(`plasma:${e.id}`, new Vector3(x, heightAt(this.map, x, z), z), r * 1.2 + 0.3, ((this.top(e.id) ?? foot.y + tall) - foot.y) * 1.1, 0x5ae8c8);
      // Manteau (the user 07/12: « que le manteau dure le temps de l'effet, que les fils du dôme aient plus de halo et
      // soient moins définis »): a dome of soft threads over its reach, following the Voyageur while it lasts.
      if (e.veil > 0) {
        const R = ABILITIES.manteau.radius!;
        this.holos.put(`${e.id}:veil`, 'veil', new Vector3(x, heightAt(this.map, x, z) + 0.03, z), R, R * 0.5, 0xb8d0ff);
      }
      // Enfouissement: a mound of earth over the buried Créature (it sinks under it: render/units.ts), a little dust.
      if (e.burrowed) {
        // (the user 07/12: « le nuage d'enfouissement doit se dissiper »: its dust settles and is gone in 2.5 s, the
        // outline alone left for its owner)
        const since = (this.buriedAt.get(e.id) ?? this.buriedAt.set(e.id, t).get(e.id)!) - t;
        const k = Math.max(0, 1 + since / 2.5);
        for (let i = 0; i < 14 && k > 0; i++) {
          const a = seed + i * 2.4;
          const d = (0.15 + ((i * 0.37) % 1) * 0.45) * (r + 0.4);
          this.hold(this.tex.smoke, i % 3 ? 0xc8a878 : 0x5a3e24, foot.clone().add(new Vector3(Math.cos(a) * d, (0.12 + (0.6 - d) * 0.3) * k, Math.sin(a) * d)), 0.45, k * k, dt, false);
        }
        if (k > 0.3 && chance(4)) this.spawn(this.tex.smoke, 0x9a7a58, foot.clone().add(rnd(0.3)).setY(foot.y + 0.2), new Vector3(0, 0.3, 0), 1, 0.2, 0.5, 0.7, 0, false);
        // Its owner alone sees where it lies: a fine outline round the mound (the user 07/12, « repère piste B »).
        if (e.owner === this.player) this.burrowMarks.put(e.id, foot, r + 0.4, TEAM_COLORS[e.owner] ?? 0xffffff, t);
      }
    }
    // Silence des ions: a scaffold of cyan bars over the zone, a field freezing it (render/isfx.ts Scaffolds).
    for (const zn of world.silences) {
      if (zn.until <= world.tick) continue;
      this.scaffolds.put(`silence:${zn.x},${zn.y}`, this.at(zn.x, zn.y, 0), zn.r / FP, 1.8);
      // a padlock over each one in it with a spell of its own (render/isfx.ts Locks): render only, the sim's rule as it was
      const up = this.scaffolds.age(`silence:${zn.x},${zn.y}`);
      for (const e of world.entities.values()) {
        if (e.hp <= 0 || e.inside || !abilitiesOf(e.def as UnitDef).length || Math.hypot(e.x - zn.x, e.y - zn.y) > zn.r || !sees(e)) continue;
        if (up < (Math.hypot(e.x - zn.x, e.y - zn.y) / zn.r) * 0.55 + 0.2) continue; // locked as the scaffold reaches it
        const x = (e.px + (e.x - e.px) * alpha) / FP;
        const z = (e.py + (e.y - e.py) * alpha) / FP;
        const base = heightAt(this.map, x, z) + (soars(e) ? airLift(this.map, x, z) : 0);
        const tall = this.top(e.id) ?? base + (e.def.kind === 'building' ? 1.2 + (e.def as { size: number }).size * 0.3 : 0.9 + (e.radius / FP) * 0.8);
        this.locks.put(e.id, new Vector3(x, Math.max(tall, base + 0.6) + 0.45, z));
      }
    }
    // Mur d'énergie: lines of field running along it. Concentration énergétique: a prism over its disc.
    this.prisms.begin(dt);
    for (const m of world.walls) {
      if (m.field) {
        if (!this.fieldSeen.get(m)) continue;
        let [x, z] = [0, 0];
        for (const i of m.tiles) [x, z] = [x + (i % this.map.width) + 0.5, z + Math.floor(i / this.map.width) + 0.5];
        [x, z] = [x / m.tiles.length, z / m.tiles.length];
        this.prisms.put(m, x, heightAt(this.map, x, z), z, m.left / TICK_RATE, dt);
        continue;
      }
      for (const i of m.tiles) {
        const p = new Vector3((i % this.map.width) + 0.5, 0, Math.floor(i / this.map.width) + 0.5);
        p.y = heightAt(this.map, p.x, p.z);
        for (const h of [0.4, 1, 1.6]) this.hold(this.tex.glow, CYAN, p.clone().setY(p.y + h + 0.1 * Math.sin(t * 4 + i)), 0.3, 0.6, dt, true);
      }
    }
    this.prisms.end();
    // Canon orbital, aimed.
    for (const st of world.strikes) this.orbitals.aim(st, this.at(st.x, st.y, 0), ABILITIES.canonorbital.radius!, (st.left - alpha) / TICK_RATE, ticks(BALANCE.rules.canonDelay) / TICK_RATE);
    // Observatoire (an Isdaris scan): a hexagonal grid laid over the whole zone (render/isfx.ts Holos).
    for (const sc of world.scans) {
      if (sc.left <= 0 || world.players[sc.owner]?.faction !== 'isdaris') continue;
      this.holos.put(`scan:${sc.x},${sc.y}`, 'hexdisc', this.at(sc.x, sc.y, 0.05), sc.radius ?? 15, 0, 0x9af0ff);
    }
  }


  /**
   * The Gods' lasting spells and auras drawn their own way (the user's picks, 2026-11-23): lightning crackling over Thor
   * under his Courroux, a red heartbeat ring under a Cri de guerre, a pink crown over a unit Frigg's Soumission holds,
   * cloud puffs round a unit under a Voile de nuage (its see-through body: render/units.ts), a swarm of locusts and a
   * sickly miasme round Osiris's Nuée, a Sphinx in Forme de statue turned to stone (render/units.ts) with dust, a sand
   * swirl round a machine under a Jet de sable, heat shimmering off a unit under a Lumière ardente, a sun disc over a
   * unit Amon-Râ blinds, gold arcs over a unit Odin's Foudre holds, blocks of ice on a unit the Glace slows, runes of
   * a shield of light under the units Athéna's Levée de bouclier covers, motes rising off the allies a Fontaine du Nil heals, a sand vortex
   * over a Tempête de sable. Render only.
   */
  private godSpells(world: World, sees: (e: Entity) => boolean, alpha: number, dt: number): void {
    const t = performance.now() / 1000;
    const chance = (rate: number) => Math.random() < dt * rate * this.density;
    const U = BALANCE.rules.upgrades;
    let ice = 0;
    // A building caved in (fire B, the user 08/12): dust and charred beams thrown as it falls, then the flames of the
    // fires (burn) standing tall on the heap, cinders falling back and flakes of ash drifting, dying down with its heat.
    // An Élémentaire turning to fire, eaten by flames that hide all of it (the fires' own: FIRE.human).
    for (const [id, g] of ENGULF) {
      const c = FIRE.human;
      // drawn flames over all of it (the user 08/12: « plus réaliste », not big sprites pasted on), a few sparks off them
      this.sheet(`e${id}`, 24, g.at, g.r * 0.85, g.h * 1.6, g.k, dt);
      if (Math.random() < dt * 14 * g.k) this.chips.spawn(g.at.clone().add(rnd(g.r * 0.6)).setY(g.at.y + g.h * Math.random()), rnd(0.6).setY(1.6 + Math.random() * 1.4), 0.9, 0.025, Math.random() < 0.5 ? c.embers[0] : c.embers[1], -0.5, 0.5, g.at.y - 1);
      if (Math.random() < dt * 8 * g.k) this.spawn(this.tex.smoke, c.smoke[0], g.at.clone().setY(g.at.y + g.h * 1.1).add(rnd(g.r * 0.5)), new Vector3(0.2, 1, 0.1), 1.6, 0.3, 1.2, 0.45 * g.k, -0.05, false);
    }
    // A building blown up (render/blast.ts, after the explosions studied in StarCraft II): on its first frame the
    // fireballs, the smoke rolling off them, the flash and the shock on the ground; sparks, grains of hot matter
    // thrown out and dying; stones and charred splinters; a starred scorch mark left under the heap. Then its heap
    // burning, the fire of its camp (the user 15/12: normal for Humains and Z, blue for Isdaris, greenish for Dieux).
    this.blasts.begin(dt);
    for (const r of RUINS.splice(0)) {
      const sparks = SPARKS[r.camp];
      const ground = heightAt(this.map, r.at.x, r.at.z);
      if (r.fall) {
        this.blasts.blast(r.seed, r.at, ground, r.size, r.camp, r.h, r.chain, r.boom);
        for (let i = 0; i < 16 + 8 * r.size; i++) {
          const a = Math.random() * 6.28, v = 1.5 + Math.random() * 3.5;
          this.chips.spawn(r.at.clone().add(rnd(r.size * 0.3)).setY(r.at.y + r.size * 0.4), new Vector3(Math.cos(a) * v, 2 + Math.random() * 4, Math.sin(a) * v), 0.7 + Math.random() * 0.7, 0.025 + Math.random() * 0.02, sparks[i % 2], 9, 0.5, ground);
        }
        for (let i = 0; i < 20; i++) {
          const a = Math.random() * 6.28;
          const v = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(1 + Math.random() * 2.5).setY(2 + Math.random() * 3);
          this.chips.spawn(r.at.clone().add(rnd(r.size * 0.3)), v, 0.9 + Math.random() * 0.5, 0.06 + Math.random() * 0.08, i % 3 ? 0x2a2420 : 0x4a3a2c, 9, 0.5, r.at.y - 0.15);
        }
        for (let i = 0; i < 6; i++) this.vapour(r.at.clone().add(rnd(r.size * 0.5)).setY(r.at.y), 0x8a8078, 1.6, 0.4, 1.8, 0.5, 0.2, 0.4);
        // a firework of small bits thrown far all round, a third of them still hot, lying where they land (RUIN_TUNE fling, render/units.ts)
        if (r.fling) for (let i = 0; i < 36; i++) {
          // half of them shot out faster and flatter (the user 20/12: « des jets plus rapides et plus horizontaux »)
          const fast = i % 2 === 0;
          const a = (i / 36) * 6.28 + Math.random() * 0.3, v = fast ? 7 + Math.random() * 5 : 3 + Math.random() * 4;
          this.chips.spawn(r.at.clone().add(rnd(r.size * 0.2)).setY(r.at.y + r.size * 0.5), new Vector3(Math.cos(a) * v, fast ? 2 + Math.random() * 1.5 : 4 + Math.random() * 4, Math.sin(a) * v), 4 + Math.random() * 2, 0.07 + Math.random() * 0.07, i % 3 ? (i % 2 ? 0x2a2420 : 0x4a3a2c) : sparks[i % 2], 9, 0.5, ground);
        }
        this.decal(new Vector3(r.at.x, ground + 0.04, r.at.z), r.size * 2.4, 0x0e0b09, 14, this.scorch);
      }
      this.blasts.ruin(r.seed, r.at, r.size * (r.blaze ?? 1), r.heat, r.camp, dt, r.early);
      if (r.heat > 0 && Math.random() < dt * 6 * r.heat) this.chips.spawn(r.at.clone().add(rnd(r.size * 0.25)), rnd(1).setY(1.8 + Math.random() * 1.5), 1.6, 0.03, sparks[Math.random() < 0.5 ? 0 : 1], 3, 0.5, r.at.y - 0.15);
    }
    // A building badly damaged: burning where it broke, drawn flames (the user 08/12, fire B), a Humains one its ruin's
    // fire, and a little at the foot of the broken corner, embers and thick smoke
    for (const w of WRECKS.splice(0)) {
      const c = w.isdaris ? FIRE.isdaris : FIRE.human, embers = w.tint ? EMBERS[w.tint] : c.embers;
      // a building burning with its ruin's fire, smaller (the user 20/12, point 392: « réutiliser cet effet de
      // flamme très réussie en remplacement des effets de flamme apparaissant sur les bâtiments endommagés »); seeds of
      // its own, far from its ruin's and from the napalm's fire ids
      // spread over it (the user 20/12: « le feu sur bâtiment endommagé peut être réparti, avoir également une flamme
      // sur le toit dans le stade avancé de destruction »): drawn flames (FireAuras, three draws each; the ruin's own
      // tongues, this small, look like stiff white cones), the main fire a clump of them at the foot of its broken corner
      // (where it broke is inside it, its building not cut, PLAIN_WRECKS), then two spots of its front walls; nearly gone
      // (BLAZE_HP), those higher, more of them up its walls and on its roof
      const b = w.box, y = b.min.y, hgt = b.max.y - b.min.y;
      const last = w.hp < BLAZE_HP, tall = w.tall ?? 1;
      if (w.k === 1) this.blasts.ruin(-10_000_000 - w.seed, w.foot, w.size * (last ? 0.6 : 0.45), 1, 0, dt, true, 0, 0); // its smoke
      const flame = (i: number, at: Vector3, k: number, p = w.onto?.(i, at) ?? at) => tall && this.fireAuras.step(-3_000_000 - 12 * w.seed - i, p, p.y, 0, w.size * 0.45 * k * w.k * tall, w.size * 0.07 * k * w.k, this.density, false, w.tint);
      if (w.k < 1) {
        // its first fire: drawn flames alone at the corner too, as high as its tongues would be: cones this small
        flame(3, w.foot, 1.35);
        flame(2, w.foot.clone().add(new Vector3(0.16 * w.size, 0, -0.06 * w.size)), 0.9);
      } else {
        // along the screen (the camera looks from +x +z), uneven, the highest in the middle
        // (wider apart in its last fire: these add up, and burnt out to a white mass there)
        const wide = w.size * (last ? 1.6 : 1);
        CLUMP.forEach(([side, near, k], i) => flame(7 + i, w.foot.clone().add(new Vector3((side + near) * wide, 0, (near - side) * wide)), k * (last ? 1.33 : 1)));
      }
      const wall = new Vector3(MathUtils.lerp(b.min.x, b.max.x, 0.3), y, b.max.z);
      if (!last || wall.distanceTo(w.foot) > w.size * 0.35) flame(0, wall, last ? 2 : 1); // not over its main fire
      flame(1, new Vector3(b.max.x, y, MathUtils.lerp(b.min.z, b.max.z, 0.55)), last ? 1.8 : 0.85);
      if (last) {
        const at = (x: number, h: number, z: number) => new Vector3(MathUtils.lerp(b.min.x, b.max.x, x), y + hgt * h, MathUtils.lerp(b.min.z, b.max.z, z));
        flame(2, at(0.5, 0.72, 0.5), 2);
        flame(3, at(0.25, 0.72, 0.7), 1.5);
        flame(4, at(0.75, 0.72, 0.3), 1.6);
        flame(5, at(0.68, 0, 1), 1.6);
        flame(6, at(1, 0, 0.18), 1.5);
      }
      const more = w.hp < BLAZE_HP ? 2.5 : 1;
      if (Math.random() < dt * 6 * more) this.spawn(this.tex.smoke, Math.random() < 0.5 ? c.smoke[0] : c.smoke[1], w.at.clone().add(rnd(0.2)).setY(w.at.y + w.size * 0.5), new Vector3(0.35 + Math.random() * 0.2, 0.9 + Math.random() * 0.5, 0.12), 3.2, 0.45, 2.4, 0.6, -0.05, false);
      if (Math.random() < dt * 6 * w.k * more) this.chips.spawn(w.at.clone().add(rnd(w.size * 0.15)), rnd(0.8).setY(1.5 + Math.random()), 1.4, 0.03, embers[Math.random() < 0.5 ? 0 : 1], 3, 0.5, w.foot.y - 0.15);
    }
    this.blasts.end(dt, this.eye);
    for (const [key, s] of this.sheets) {
      if (!s.seen) (s.f.dispose(), this.sheets.delete(key));
      else s.seen = false;
    }
    // A chunk of a destroyed building crashing down: stones and splinters bursting from where it hits, a cloud of dust.
    // Soft for a Pod's or a temple's: a few chips rolling off and low dust, never a little blast of its own (the user
    // 18/12: « éviter les explosions secondaires »).
    for (const c of CRASHES.splice(0)) {
      for (let i = 0; i < (c.soft ? 5 : 14); i++) {
        const a = Math.random() * 6.28, v = c.soft ? 0.3 + Math.random() * 0.6 : 0.8 + Math.random() * 1.8;
        this.chips.spawn(c.at.clone().add(rnd(0.3)).setY(c.at.y + 0.15), new Vector3(Math.cos(a) * v, c.soft ? 0.5 + Math.random() * 0.8 : 1.5 + Math.random() * 2.5, Math.sin(a) * v), 0.8 + Math.random() * 0.5, 0.06 + Math.random() * 0.09, i % 4 ? 0x7d7264 : 0x2a1d14, 9, 0.5, c.at.y);
      }
      for (let i = 0; i < (c.soft ? 2 : 5); i++) this.vapour(c.at.clone().add(rnd(c.size * 0.3)).setY(c.at.y + 0.1), 0xa89a86, 1.4, 0.4, 1.6, 0.5, 0.2, 0.45);
    }
    // An Yggdrasill uprooted (the user 08/12: something discreet): a few clods of earth popping up round its roots and
    // falling back, a little dust.
    for (const u of UPROOTS.splice(0)) {
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * 6.28, d = u.r * (0.4 + 0.5 * Math.random());
        const at = u.at.clone().add(new Vector3(Math.cos(a) * d, 0.05, Math.sin(a) * d));
        this.chips.spawn(at, new Vector3(Math.cos(a) * 0.6, 1.6 + Math.random() * 1.4, Math.sin(a) * 0.6), 0.6 + Math.random() * 0.3, 0.07 + Math.random() * 0.06, i % 3 ? 0x6a5238 : 0x8a6a48, 9, 0.5, u.at.y);
      }
      for (let i = 0; i < 4; i++) this.vapour(u.at.clone().add(rnd(u.r * 0.6)).setY(u.at.y + 0.1), 0xc8b090, 1, 0.3, 1.0, 0.35, 0.15, 0.35);
    }
    const homing = new Map(world.homings.filter((h) => h.at > world.tick).map((h) => [h.id, (h.at - world.tick) / TICK_RATE]));
    for (const [id, bolt] of this.loaded) if (!this.loadedSeen.has(id)) (this.scene.remove(bolt), this.loaded.delete(id));
    this.loadedSeen.clear();
    this.coils.endFrame();
    // what is kept by a unit's id goes with it, or it grows the whole game long
    for (const kept of [PLESIO_SHOT, this.axeLast, SPINDLE_CASTS]) for (const id of kept.keys()) if (!world.entities.has(id)) kept.delete(id);
    for (const id of this.homeRays) if (!homing.has(id)) this.homeRays.delete(id);
    this.obusFlight(world, alpha, dt);
    this.arcClock += dt;
    const relight = this.arcClock >= ARC_GLOW;
    if (relight) this.arcClock = 0;
    for (const e of world.entities.values()) {
      if (relight && e.kit === 'arc' && e.hp > 0 && !e.inside && sees(e)) this.arcHalos(e.id);
      const aura = e.guard > 0 && e.def.kind === 'unit' && world.players[e.owner]?.faction === 'dieux';
      // The Baliste's concentration before its Tir d'obus (backlog 414, track C, the user 22/12), the 3 s it stands still.
      const shot = obusUnderWay(e, world);
      const gathered = shot?.k ?? -1;
      const charging = !!shot;
      if (shot) {
        const mouth = (sees(e) && this.balisteMouth(e.id)) || this.at(e.x, e.y, 1);
        const o = this.obus.get(shot.shell);
        if (o) o.mouth.copy(mouth);
        else this.obus.set(shot.shell, { id: e.id, mouth, flight: shot.flight });
      }
      if (e.type === 'transporteur' && e.boost > 0 && e.hp > 0 && !e.inside && sees(e)) this.boostWake(e, dt);
      const king = e.def === MINOTAURE_ROI;
      const any = charging || king || e.type === 'plesiosaure' || aura || this.treeMorphs(e) || e.type === 'elementaire' || e.type === 'elemair' || e.type === 'thor' || e.type === 'fontaine' || e.charged > 0 || e.war > 0 || e.charm > 0 || (e.camo > 0 && e.type !== 'belluaire') || e.swarm > 0 || e.statue > 0 || STONE_LINES.has(e.id) || SHIFT_LINES.has(e.id) || (e.pace > 0 && e.paceMove < 100) || e.blind > 0 || HELD_BY.get(e.id) === 'foudre' || e.chill > 0 || homing.has(e.id);
      // its mouth ring brighter and brighter as the shot comes, 7 times over at the end, back as built once it fires
      if (e.type === 'baliste') this.mouthRing(e.id, charging ? 7 * gathered ** 2 : 0);
      if (!any || e.inside || e.hp <= 0 || !sees(e)) continue;
      const { x, z, foot, r, tall, seed, onBody } = this.frame(e, alpha);
      if (shot) {
        // the ring sweeps the coil off the barrel as it runs up it, quicker and quicker
        const u = MathUtils.clamp(1 - (shot.shell.next - shot.flight - world.tick - alpha) / OBUS_RING, 0, 1);
        const back = OBUS_RING_FROM * (1 - u * u * 0.6 - u * 0.4);
        this.balisteCharge(e, foot, gathered, dt, u > 0 ? Math.max(0.05, back) : BARREL);
        if (u > 0) this.obusRing(e, foot, back, dt);
      }
      if (king) this.axeFire(e, dt);
      if (e.type === 'plesiosaure') this.loadedBolt(e);
      // Athéna's Levée de bouclier (her protection aura and Odin's war aura gone, Adrien 20/12 and 21/12): a small blue
      // shield of light on the ground at the feet of each unit it covers (the user 06/12: « Les icônes suffisent »).
      if (aura) {
        const y = heightAt(this.map, x, z) + 0.06;
        const d = (r + 0.28) * 0.7;
        this.groundFx.put(`guard${e.id}`, 'glyph', new Vector3(x + d, y, z + d), 0.8, 0x7cc8ff, 1, 1);
      }
      // Retour à Asgaard, the 2 s the god waits (the user 19/12, on the audit's mock-up: « Maintenant fais une vidéo avec
      // ta proposition »): thin gold rays standing round it, and its body coming undone into gold dust from the feet up,
      // the grains rising and drifting off; no circle on the ground (19/12: « pas besoin du cercle jaune »). Its
      // hologram by the Porte as it was (units.ts homeHolo).
      const homeLeft = homing.get(e.id);
      if (homeLeft !== undefined) {
        const total = ticks(BALANCE.abilities.retourasgaard.duration) / TICK_RATE;
        const age = Math.max(0, total - homeLeft);
        const g = foot.clone().setY(heightAt(this.map, x, z) + 0.05);
        if (!this.homeRays.has(e.id)) {
          this.homeRays.add(e.id);
          this.shafts.add(g, r + 0.8, r + 0.7, tall + 2, homeLeft + 0.3, 0xffa830, 0xfff0c0, 0.4);
        }
        const front = Math.min(1, age / total) * 1.05; // how far up it has come undone
        for (let n = Math.floor(dt * 130 * this.density + Math.random()); n > 0; n--) {
          const at = onBody(Math.random() * 6.2832, Math.random() * front, 0.02);
          const out = at.clone().sub(foot).setY(0).normalize().multiplyScalar(0.15 + Math.random() * 0.3);
          this.chips.spawn(at, out.setY(0.4 + Math.random() * 0.6), 1.1 + Math.random() * 0.7, 0.04 + Math.random() * 0.035, HOME_DUST[n % HOME_DUST.length], -0.5, 0.3, g.y, 1.2);
        }
      }
      // Fontaine du Nil: motes rising off the allies it heals. Only on wounded infantry (I, IL), gods and uprooted
      // Yggdrasills, and on a flyer itself rather than on the ground under it (backlog 420, Adrien's mail of 20/12).
      if (e.type === 'fontaine' && e.buildLeft === 0) {
        const R = U.fontaine.radius * FP;
        for (const o of world.entities.values()) {
          if (o.owner !== e.owner || !nileMended(o) || o.inside || Math.hypot(o.x - e.x, o.y - e.y) > R || !chance(6)) continue;
          // Around its head (the user 22/12: « Les bulles doivent être autour de la tête »): a ring just under the model's
          // top, drifting up a little.
          const head = this.at(o.x, o.y, soars(o) ? this.air(o.x, o.y) + 0.5 : 0.5);
          const t = this.top(o.id);
          if (t !== undefined) head.setY(t - 0.08);
          const a = Math.random() * 6.28;
          this.spawn(this.tex.glow, 0x7affb0, head.add(new Vector3(Math.cos(a) * 0.2, (Math.random() - 0.5) * 0.12, Math.sin(a) * 0.2)), new Vector3(0, 0.35, 0), 0.9, 0.16, 0.05, 1, 0, true);
        }
      }
      // Courroux du marteau: lightning crackling over Thor.
      if (e.charged > 0 && chance(30)) { const a = Math.random() * 6.28; this.bolt(onBody(a, 0.2 + Math.random() * 0.6), onBody(a + 0.7, 0.4 + Math.random() * 0.6), 0xfff0a0, 0.09, 0.25, 0.2); }
      // The fire Élémentaire (mock-up, the user 05/12, after a reference): its disc of light and tongues of drawn flame
      // (render/fireaura.ts), embers rising off it and dying.
      if (e.type === 'elementaire') {
        const top = this.top(e.id);
        const height = top !== undefined ? Math.max(0.6, top - foot.y) : tall;
        const body = this.body(e.id);
        const at = body?.at ?? foot.clone().setY(foot.y + height * 0.5);
        this.fireAuras.step(e.id, at, heightAt(this.map, at.x, at.z), body?.heading ?? 0, height, r, this.density);
        if (chance(16)) this.spawn(this.tex.glow, Math.random() < 0.6 ? 0xffc050 : 0xff6a20, at.clone().add(rnd(r * 0.7).setY((Math.random() - 0.4) * height * 0.7)), rnd(0.3).setY(1.2 + Math.random()), 0.7 + Math.random() * 0.6, 0.13, 0.03, 1, -0.6, true);
      }
      // Point 419 (models.ts ETHER_FLOW.elemair): sand and leaves carried round the air Élémentaire's whirl, climbing it.
      if (e.type === 'elemair') for (let n = 0; n < 2; n++) if (chance(30)) {
        const a = Math.random() * Math.PI * 2;
        const rr = r * (0.5 + 0.6 * Math.random());
        const leaf = Math.random() < 0.25;
        const at = foot.clone().add(new Vector3(Math.cos(a) * rr, Math.random() * tall * 0.45, Math.sin(a) * rr));
        const v = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(2.2).addScaledVector(new Vector3(Math.cos(a), 0, Math.sin(a)), -0.5).setY(0.7 + Math.random() * 0.5);
        this.spawn(this.tex.smoke, leaf ? (Math.random() < 0.5 ? 0x8a9a40 : 0x9a7a50) : 0xc8b48c, at, v, 0.7 + Math.random() * 0.4, leaf ? 0.09 : 0.08, leaf ? 0.09 : 0.2, leaf ? 1 : 0.7, -0.3, false);
      }
      if (this.treeMorph.has(e.id)) this.treeMotes(e, foot, r, t, dt, chance);
      // Thor's hammer (mock-up v5, the user 05/12): its light is its own surface's (render/thorhammer.ts hammerAura);
      // here its bloom, and a few small sparks slipping off it and dying fast.
      if (e.type === 'thor') {
        const head = this.hammer(e.id);
        this.hammerFlares.step(e.id, head, r * 0.75);
        if (head) for (let n = Math.floor(dt * 5 * this.density) + (Math.random() < (dt * 5 * this.density) % 1 ? 1 : 0); n > 0; n--) {
          const out = rnd(1).normalize();
          this.spawn(this.tex.glow, Math.random() < 0.5 ? 0xffffff : 0x9ccfff, head.clone().addScaledVector(out, 0.45 * r), out.multiplyScalar(1.2).setY(0.8 + Math.random()), 0.18 + Math.random() * 0.12, 0.06 * r, 0, 1, 5, true);
        }
      }
      // Cri de guerre (the user 06/12, on run 2: « j'avais plutôt validé la crinière rouge au dessus des unités »): a
      // helmet's red crest standing over the head of each one it stirs, swaying a little; no light on the ground.
      if (e.war > 0) {
        const k = MathUtils.smoothstep(Math.min(1, e.war / TICK_RATE, (ticks(BALANCE.abilities.cridegueurre.duration) - e.war) / (0.4 * TICK_RATE) + 0.2), 0, 1);
        const head = (this.top(e.id) ?? foot.y + tall) - 0.08 + 0.03 * Math.sin(t * 3 + seed);
        this.crests.put(new Vector3(x, head, z), (0.26 + Math.min(r, 0.9) * 0.28) * k, 0.6 + 0.12 * Math.sin(t * 2.2 + seed));
      }
      // Soumission (the user 09/12, after a LoL hook he likes, in place of his 06/12 whirl): a ring on the ground under the
      // one held, its rim thin and sharp, its inside darkening the ground (plain blending: it reads on pale sand), bands
      // of light turning slowly in it; and a crescent of light running round the body.
      if (e.charm > 0) {
        const k = Math.min(1, e.charm / TICK_RATE);
        const ground = foot.clone().setY(heightAt(this.map, x, z) + 0.06);
        this.groundFx.put(e, 'bind', ground, r * 2 + 2.6, 0xc890ff, 0, k);
        this.groundFx.put(`cres${e.id}`, 'crescent', foot.clone().setY(foot.y + tall * 0.35), r * 2 + 0.9, 0xe4c8ff, 0, k);
        // The beam from the head of Frigg's staff to it, held while it lasts (the user 10/12: « on garde le rayon
        // permanent »), following both; faded out past the spell's reach between them (« il s'efface si Frigg s'éloigne
        // trop »: render only, the sim holds it at any distance), and back in nearer; never drawn while Frigg is hidden
        // from this side (it would show where she stands).
        const frigg = world.entities.get(this.heldBy.get(e.id) ?? -1);
        if (frigg && frigg.hp > 0 && !frigg.inside && sees(frigg)) {
          const near = Math.hypot(frigg.x - e.x, frigg.y - e.y) <= (BALANCE.abilities.soumission.range ?? 7) * FP;
          const to = this.centre(e.id);
          const mid = foot.clone().setY(foot.y + tall * 0.5);
          // (not a model being made again as it changes side, standing a moment at the world's origin)
          const end = to && Math.hypot(to.x - x, to.z - z) < 2.5 ? to : mid;
          // (the orb at the head of her staff, by eye on her model: a little under where her frost bolts leave, GRIPS)
          const tip = this.hand(frigg.id, 0.6, 0.62, 0.3, frigg.radius / FP) ?? this.muzzle(frigg.id) ?? this.at(frigg.x, frigg.y, 1.6);
          this.tethers.put(e.id, tip, end, 0xc890ff, 1.25, near ? k : 0);
        }
      }
      // Voile de nuage (any veil but the Belluaire's): cloud puffs round the see-through unit.
      // (Not the Walkyrie's own Camouflage, the user 06/12: « je ne vois rien. Il faut juste reprendre le sort
      // d'invisibilité des autres RTS : elle devient translucide pour son joueur et ses alliés, invisible pour les
      // ennemis » — which seeThrough and the sim's detection already give her.)
      // (the user 19/12: alive, real, not masking the unit): thin wisps born at its feet, curling round it as they swell
      // and rise, thinning out by its shoulders; a little lavender in the white.
      if (e.camo > 0 && e.type !== 'belluaire' && e.type !== 'walkyrie' && chance(9)) {
        const a = Math.random() * 6.28, d = r + 0.15 + Math.random() * 0.2, v = 0.5 + Math.random() * 0.3;
        this.spawn(this.tex.smoke, Math.random() < 0.3 ? 0xd8ccf6 : 0xf0f2fb, new Vector3(x + Math.cos(a) * d, foot.y + 0.08 + Math.random() * 0.2, z + Math.sin(a) * d), new Vector3(-Math.sin(a) * v, 0.3 + Math.random() * 0.2, Math.cos(a) * v), 1.5 + Math.random() * 0.6, 0.18, 0.75, 0.3, -0.08, false);
      }
      // Forme de statue: stone dust falling off the petrified Sphinx.
      // The stone climbing it (or going back down, render/views.ts setStone): grit and a little dust off the line where it
      // is cut, grains of stone falling (the user 08/12, on the mock-up).
      // An Élémentaire changing its form: the matter of both forms breaking off the line where they meet (embers, drops,
      // clods, dust), and a puff of steam where fire meets water.
      const shift = SHIFT_LINES.get(e.id);
      if (shift) {
        // on its line(s), where they are (a flyer's line may be below its feet: going up in a cloud)
        const at = (y: number, out: number) => {
          const p = onBody(Math.random() * 6.28, Math.min(1, Math.max(0, (y - foot.y) / tall)), out);
          p.y = y;
          return p;
        };
        if (shift.cloud !== undefined) {
          // into water: no matter falling, a cloud of water going up from the old body, then round the new one
          if (chance(45 * Math.max(0.15, shift.cloud))) this.vapour(at(shift.y, 0.1 * r), 0xdfeaf0, 1, 0.6, 1.3, 0.45, 0.7, 0.6);
        } else
          for (const y of shift.y2 === undefined ? [shift.y] : [shift.y, shift.y2]) {
            for (const form of [shift.from, shift.to]) {
              const [color, size] = ELEM_MATTER[form] ?? ELEM_MATTER.elembase;
              if (chance(40)) this.grains(at(y, -0.15 * r), color, 2, 0.6, 0.35, size, 0.5, 0.8);
            }
            const fw = [shift.from, shift.to].sort().join();
            if (fw === 'elemeau,elementaire' && chance(9)) this.vapour(at(y, -0.1 * r), 0xe8eef0, 1, 0.5, 1.1, 0.3, 0.6, 0.5);
            else if (chance(4)) this.vapour(at(y, -0.1 * r), 0xb8ae98, 1, 0.4, 0.8, 0.2, 0.1, 0.35);
          }
      }
      const line = STONE_LINES.get(e.id);
      if (line !== undefined) {
        const h = Math.max(0, line - foot.y) / tall;
        if (chance(26)) this.grains(onBody(Math.random() * 6.28, h, -0.1 * r), Math.random() < 0.6 ? 0x8e8a82 : 0xb8ae98, 2, 0.5, 0.4, 0.05, 0.5, 0.9);
        if (chance(7)) this.vapour(onBody(Math.random() * 6.28, h, -0.1 * r), 0xb8ae98, 1, 0.4, 0.9, 0.18, 0.05, 0.45);
      }
      if (e.statue > 0 && chance(10)) this.spawn(this.tex.smoke, 0x8a8478, onBody(Math.random() * 6.28, 0.7, -0.05), new Vector3(0, 0, 0), 1, 0.2, 0.35, 0.8, 3, false);
      if (e.pace > 0 && e.paceMove < 100) {
        if ((e.def as UnitDef).mechanical) {
          // Jet de sable: a swirl of sand, pale and dark grains, round the machine.
          for (let i = 0; i < 18; i++) this.hold(this.tex.smoke, i % 2 ? 0xf0dca8 : 0x6a4020, onBody(t * 3 + i * 0.35, 0.15 + (i % 3) * 0.3, 0.25 + 0.1 * Math.sin(t * 5 + i)), 0.32, 1, dt, false);
        } else if (chance(20)) {
          // Lumière ardente: heat shimmering up off the body.
          this.spawn(this.tex.glow, 0xffd070, onBody(Math.random() * 6.28, 0.1), new Vector3(0, 1.3, 0), 0.7, 0.16, 0.35, 0.6, 0, true);
        }
      }
      // Amon-Râ: a sun disc burning over the head.
      if (e.blind > 0) {
        this.hold(this.tex.glow, 0xffd040, foot.clone().setY(foot.y + tall + 0.35), 0.4, 1, dt, true);
        if (chance(10)) this.spawn(this.tex.glow, 0xffe880, foot.clone().setY(foot.y + tall + 0.35), rnd(1.2).setY(0), 0.3, 0.1, 0.02, 1, 0, true);
      }
      // Foudre d'Odin: gold arcs crackling over what it holds.
      if (HELD_BY.get(e.id) === 'foudre' && e.held > 0 && chance(30)) { const a = Math.random() * 6.28; this.bolt(onBody(a, Math.random()), onBody(a + 0.9, Math.random()), 0xfff0a0, 0.07, 0.25, 0.15); }
      // Glace: the unit caught in one great block of ice, see-through.
      if (e.chill > 0 && ice < MAX_ICE) {
        this.iceM.makeRotationY(seed).scale(this.iceScale.set(r * 2.3 + 0.2, tall * 1.05, r * 2.3 + 0.2)).setPosition(foot.clone().setY(foot.y + tall * 0.5));
        this.ice.setMatrixAt(ice++, this.iceM);
      }
    }
    // Communion avec les Esprits (the user 06/12: « quelque chose de discret, comme une petite lueur verdâtre comme
    // Gaia qui tournoie avec traînée autour de la tête des esprits »): round the head of each Esprit she mends.
    for (const g of world.entities.values()) {
      if (g.type !== 'gaia' || g.hp <= 0 || g.inside) continue;
      const reach = U.communion.radius[g.lvl - 1] * FP;
      for (const e of world.entities.values()) {
        if (e.type !== 'esprit' || e.owner !== g.owner || e.hp <= 0 || e.inside || !sees(e) || Math.hypot(e.x - g.x, e.y - g.y) > reach) continue;
        const [x, z] = [(e.px + (e.x - e.px) * alpha) / FP, (e.py + (e.y - e.py) * alpha) / FP];
        const head = new Vector3(x, (this.top(e.id) ?? heightAt(this.map, x, z) + 1) - 0.12, z);
        this.wisp(head, e.radius / FP * 0.7 + 0.14, t * 3.2 + e.id * 1.7, 0x6cff5a, 0.15, dt, 0.8);
      }
    }
    for (const [id, left] of this.mended) {
      const e = world.entities.get(id);
      if (left <= dt || !e || e.hp <= 0 || e.inside) {
        this.mended.delete(id);
        continue;
      }
      this.mended.set(id, left - dt);
      if (!sees(e)) continue;
      const [x, z] = [(e.px + (e.x - e.px) * alpha) / FP, (e.py + (e.y - e.py) * alpha) / FP];
      // A Prêtresse's heal (the user 19/12, after the Paladin's Holy Light; v6 validated): a gold sign floating over its
      // head, soft as WC3's glyph, a few gold grains coming off it.
      const age = MENDED_S - left;
      const head = (this.top(e.id) ?? heightAt(this.map, x, z) + 1) + 0.45 + age * 0.12;
      const k = Math.min(1, age / 0.15) * Math.min(1, left / 0.5);
      if (this.eye) this.groundFx.put(`mend${id}`, 'cross', new Vector3(x, head, z), 0.4, 0xb08a40, 0, k * 0.45, 0, this.eye.quaternion);
      if (Math.random() < dt * 5) this.grains(new Vector3(x, head, z).add(rnd(0.2)), 0xffe39a, 1, 0.4, 0.3, 0.035, 0.3, 0.6);
      // while its beams fall (holyLight), a gold glow laid on its head and shoulders, and their light on the ground
      const peak = Math.min(1, Math.max(0, (age - 0.2) / 0.15)) * Math.min(1, Math.max(0, (1.3 - age) / 0.4));
      if (peak > 0) {
        const crown = this.top(e.id) ?? heightAt(this.map, x, z) + 1;
        this.hold(this.tex.glow, 0xffc860, new Vector3(x, crown - 0.2, z), 0.9, 0.2 * peak, dt, true);
        this.groundFx.put(`holy${id}`, 'pool', new Vector3(x, heightAt(this.map, x, z) + 0.04, z), 1.7, 0xffb040, 0, 1.1 * peak);
      }
    }
    this.ice.count = ice;
    sendFirst(ice, this.ice.instanceMatrix);
    // Tempête de sable: a cloud of sand and gold turning in a spiral over the zone (render/sandstorm.ts).
    const storms: Parameters<SandStorms['step']>[0] = world.storms.filter((st) => st.until > world.tick).map((st) => ({ key: st, at: this.at(st.x, st.y, 0), R: st.r / FP, left: ((st.until - world.tick) * GAME_SPEED) / TICK_RATE }));
    // Tempête de Zeus (the user 06/12, on its mock-up A: « celui là, avec apparition des nuages qui s'amoncellent et le
    // cercle grec à la lueur qui tourne »): a ceiling of slate clouds gathering over the zone, lightning in it, its
    // shadow on the ground (the Greek key at the zone's edge is gone, the user 06/12 on run 2: « validé, on peut
    // retirer le cercle au sol »). The strike itself: zeusStrikes.
    for (const z of world.zeus) {
      const left = ((z.at - world.tick) * GAME_SPEED) / TICK_RATE;
      let look = this.zeusLook.get(z);
      if (!look) this.zeusLook.set(z, (look = { total: left, flash: 0 }));
      look.flash = Math.max(0, look.flash - dt * 5);
      const at = this.at(z.x, z.y, 0);
      const R = z.r / FP;
      const gathered = Math.min(1, (look.total - left) / 2.6);
      if (gathered > 0.5 && chance(1.6 + 2.5 * (1 - left / look.total))) {
        const a = Math.random() * 6.2832, d = Math.random() * R * 0.7;
        const from = at.clone().add(new Vector3(Math.cos(a) * d, 3.5, Math.sin(a) * d));
        this.bolt(from, from.clone().add(rnd(1.6).setY(-0.3 + Math.random() * 0.5)), 0xbfd8ff, 0.07, 0.14, 0.3);
        look.flash = 1;
      }
      storms.push({ key: z, at, R, left, sky: true, flash: look.flash });
    }
    this.sandStorms.step(storms, dt, this.density < 1, (c, p, size, alpha) => this.hold(this.tex.smoke, c, p, size, alpha, dt, false));
  }

  /** A Cadavre réanimé (the user's pick, 2026-11-23): a swarm of small black flies buzzing round its head. */
  /**
   * An Esprit's magic, quiet but there (the user, 05/12, after the VFX boards): a small pale blue halo that breathes, its
   * light on the ground under it (a flat disc on the relief, `pools`), and a few motes of light rising round it, left
   * behind as a trail when it moves. Halo and disc sit on its drawn body, the motes are left where they rose. On the
   * low graphics level fewer motes (density) and a dimmer halo and disc.
   */
  private spirit(e: Entity, foot: Vector3, tall: number, t: number, dt: number, chance: (rate: number) => boolean): void {
    const [sx, sz] = this.shift(e.id);
    const at = foot.clone().add(new Vector3(sx, 0, sz)); // on its body, which trails its place (units.ts drift)
    const breath = Math.sin(t * 1.7 + e.id * 1.3);
    const low = this.density < 1 ? 0.7 : 1;
    // A pale blue halo, small and dim: no white core to burn out the picture (the user, 05/12).
    this.hold(this.tex.glow, 0x4a9cc4, at.clone().setY(at.y + tall * 0.55), 0.6 + breath * 0.06, (0.13 + breath * 0.03) * low, dt, true);
    // Its light on the ground: a flat soft disc on the relief under its body, a little stronger as it sinks.
    if (this.poolN < MAX_POOLS) {
      const R = 0.75;
      const g = heightAt(this.map, at.x, at.z);
      let top = g;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const h = heightAt(this.map, at.x + Math.cos(a) * R * 0.8, at.z + Math.sin(a) * R * 0.8);
        if (h - g < 0.5) top = Math.max(top, h); // over a gentle rise, not buried in it; a cliff wall it ignores
      }
      const bob = Math.sin(t * 1.6 + e.id * 0.7); // with its own drift up and down (godrig float)
      this.poolM.makeScale(R * (1 + bob * 0.04), 1, R * (1 + bob * 0.04)).setPosition(at.x, top + 0.04, at.z);
      this.pools.setMatrixAt(this.poolN, this.poolM);
      this.pools.setColorAt(this.poolN++, this.poolC.setHex(0x80d6ff).multiplyScalar(1 - bob * 0.12));
      this.pools.material.opacity = POOL_ALPHA * low;
    }
    const moving = e.x !== e.px || e.y !== e.py;
    if (chance(moving ? 7 : 3.5)) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.22 + Math.random() * 0.18;
      const p = at.clone().add(new Vector3(Math.cos(a) * r, tall * (0.2 + Math.random() * 0.6), Math.sin(a) * r));
      // Slowly round it and up: a lazy orbit that lifts away.
      this.spawn(this.tex.glow, Math.random() < 0.4 ? 0x9fdcf2 : 0xe8c070, p, new Vector3(-Math.sin(a) * 0.25, 0.2 + Math.random() * 0.15, Math.cos(a) * 0.25), 1.1 + Math.random() * 0.6, 0.07, 0.02, 0.6, 0, true);
    }
  }

  private flies(foot: Vector3, tall: number, t: number, dt: number): void {
    this.buzz(foot.clone().setY(foot.y + tall * 0.78), 10, 0.22, 0.15, t, dt);
  }

  /** n black flies buzzing round a point, `d` out, each on its own quick loop. */
  private buzz(at: Vector3, n: number, d0: number, size: number, t: number, dt: number, seed = 0): void {
    for (let i = 0; i < n; i++) {
      const a = t * (3 + i * 0.7) + i * 1.7 + seed;
      const d = d0 * (1 + 0.45 * Math.sin(t * 5 + i * 2 + seed));
      this.hold(this.tex.smoke, 0x0c0a08, at.clone().add(new Vector3(Math.cos(a) * d, d0 * 0.45 * Math.sin(t * 7 + i + seed), Math.sin(a) * d)), size, 1, dt, false);
    }
  }

  /**
   * Aura putride, an Immortel's once researched (Osiris's own is gone: backlog 422; his Nuée keeps it) (the user 06/12: « mouches plus petites, avec des
   * trajectoires plus imprévisibles, et qui entourent complètement Osiris », then « est-ce que ça peut prendre la forme
   * d'un nuage de particules plus dense ? »): a dense cloud of small black flies wrapping the whole body from its feet
   * to over its head, thicker near it, each darting in straight dashes from one random point near its own to the next
   * at its own changing pace, so it turns at once and never circles (flyParts: one draw for all); in it a
   * dark see-through murk that makes it read as a mass from afar, and a faint sickly haze on the ground. Fewer flies on
   * low quality. Stateless: each dash's ends are hashed from the fly and the dash's number.
   */
  private swarms(e: Entity, foot: Vector3, r: number, tall: number, t: number, dt: number, seed: number, nuee = 0, k = 1): void {
    const top = this.hand(e.id, 1, 0, 0, 0);
    const h = top ? Math.max(tall, top.y - foot.y) : tall;
    const q = Math.min(1, this.density + 0.2);
    const n = Math.round(k * (nuee ? 900 : 220) * q);
    // Out to where it hurts (the user 06/12: « une étendue cohérente avec la surface des dégâts infligés »): the sim
    // reaches the bodies whose edge is within putride.radius of its own (sim/combat.ts pulse, edge to edge).
    const reach = r + (nuee || BALANCE.rules.upgrades.putride.radius);
    const hash = (a: number, b: number, c: number) => {
      const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + seed) * 43758.5453;
      return x - Math.floor(x);
    };
    // Where fly i is at the end of its dash k: round its own spot between the body and the aura's edge, most of them
    // close in, a few out to the edge, the spot drifting round.
    const spot = (i: number, k: number) => {
      const a = hash(i, 0, 1) * 6.2832 + (hash(i, k, 2) - 0.5) * 1.2 + k * 0.1;
      // (The Nuée fills its zone evenly; the aura keeps most of its flies close in.)
      const d = r * 0.45 + (reach - r * 0.45) * Math.min(1, 0.88 * hash(i, 0, 5) ** (nuee ? 0.6 : 2.2) + 0.12 * hash(i, k, 6));
      // Out past the body they fly lower, the farthest just over the ground, so the cloud's foot marks the zone.
      const low = nuee ? 0.75 : 1 - 0.85 * Math.min(1, Math.max(0, (d - r) / (reach - r)));
      const y = Math.min(1.1, Math.max(0.03, hash(i, 0, 3) * 1.07 + (hash(i, k, 4) - 0.5) * 0.25)) * h * low;
      return [foot.x + Math.cos(a) * d, foot.y + y, foot.z + Math.sin(a) * d];
    };
    // Small, but never under a couple of pixels zoomed out, where the cloud must still read.
    // (the view is orthographic: its projection gives the world size of a pixel, wherever).
    const px = this.eye ? 2 / (this.eye.projectionMatrix.elements[5] * innerHeight) : 0;
    const fly = Math.max(nuee ? 0.075 : 0.06, 4 * px);
    // (each fly lives a frame and a half: out of view, none made)
    for (let i = 0; i < (this.inView(foot.x, foot.z) ? n : 0); i++) {
      // Its dashes last 0.08 to 0.35 s, each its own, the clock of each fly offset.
      const u = t * (3 + 9 * hash(i, 0, 7)) + hash(i, 0, 8) * 10;
      const k = Math.floor(u);
      const f = u - k;
      const w = hash(i, k, 9);
      const ease = f * f * (3 - 2 * f) * (0.7 + 0.3 * w) + f * 0.3 * (1 - w);
      const [x0, y0, z0] = spot(i, k);
      const [x1, y1, z1] = spot(i, k + 1);
      this.flyAt.set(x0 + (x1 - x0) * ease, y0 + (y1 - y0) * ease, z0 + (z1 - z0) * ease);
      this.flyParts.spawn(MAX_FLIES, this.tex.smoke, 0x0a0806, this.flyAt, this.still, dt * 1.5, fly, fly, 1, 0, false, true);
    }
    // The murk: soft dark puffs up the body, drifting slowly round it.
    const puffs = nuee ? 0 : Math.round(6 * q); // (the Nuée's fog is out over its zone)
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * 6.2832 + t * 0.3 * (i % 2 ? 1 : -1) + seed;
      const y = h * (0.12 + (0.85 * (i + 0.5)) / puffs) + 0.1 * Math.sin(t * 0.8 + i);
      this.hold(this.tex.smoke, 0x100e07, new Vector3(foot.x + Math.cos(a) * r * 0.55, foot.y + y, foot.z + Math.sin(a) * r * 0.55), r * 2.4, 0.6 * k, dt, false);
    }
    this.hold(this.tex.smoke, 0x4a5a1a, foot.clone().setY(foot.y + 0.12), reach * 2.4, (nuee ? 0.45 : 0.3) * k, dt, false);
    // The Nuée's fog: greenish banks drifting slowly over the zone, knee to head high.
    for (let i = 0; i < (nuee ? Math.round(22 * q) : 0); i++) {
      const a = hash(i, 1, 11) * 6.2832 + t * 0.12 * (i % 2 ? 1 : -1);
      const d = reach * Math.sqrt(hash(i, 1, 12)) * 0.85;
      this.hold(this.tex.smoke, i % 3 ? 0x56701e : 0x3a5210, new Vector3(foot.x + Math.cos(a) * d, foot.y + 0.3 + hash(i, 1, 13) * h * 0.7 + 0.08 * Math.sin(t * 0.7 + i), foot.z + Math.sin(a) * d), 2 + hash(i, 1, 14) * 1.4, 0.55 * k * k, dt, false);
    }
  }

  /** The Pluies de feu in sight, followed from tick to tick; one just cast calls the fire over its zone. */
  private trackRains(world: World, seen: (x: number, y: number) => boolean): void {
    const live = new Set<object>(world.rains);
    for (const k of this.fireRains.keys()) if (!live.has(k)) this.fireRains.delete(k);
    for (const r of world.rains) {
      if (!seen(r.x, r.y)) continue;
      const known = this.fireRains.get(r);
      if (known) {
        known.next = r.next;
        continue;
      }
      this.fireRains.set(r, { x: r.x, y: r.y, R: r.r / FP, next: r.next, sent: -1 });
    }
  }

  /** A Pluie de feu, each frame: its meteors sent so that they land on each wave's tick (the user, 06/12: an effect
   * after the VFX, there was none; then « ne garder que les météorites »: no ring, glow nor embers over the zone). */
  private fireRain(r: { x: number; y: number; R: number; next: number; sent: number }, now: number): void {
    const p = this.at(r.x, r.y, 0.08);
    const R = r.R;
    const left = (r.next - now) * this.tickLen;
    if (left > METEOR_S || r.sent === r.next) return;
    r.sent = r.next;
    // From one side of the sky, slanting down; each lands within a fifth of a second of the wave.
    const sky = new Vector3(-0.9, 1, -0.55).normalize().multiplyScalar(12);
    const count = Math.max(2, Math.round((3 + R * 2) * Math.min(1, this.density + 0.2)));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * R * 0.9;
      const to = p.clone().add(new Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
      to.y = heightAt(this.map, to.x, to.z) + 0.05;
      const flight = METEOR_S * (0.8 + Math.random() * 0.2);
      this.meteors.push({ from: to.clone().add(sky).add(rnd(1.2)), to, age: flight - left + (Math.random() - 0.5) * 0.35, flight, size: 0.8 + Math.random() * 0.5 });
    }
  }

  /** One frame of a meteor: a white-hot head in an orange glow, a trail of fire and smoke; where it lands, a burst. */
  private meteor(m: (typeof this.meteors)[number], dt: number): boolean {
    if ((m.age += dt) < 0) return true;
    const k = Math.min(1, m.age / m.flight);
    const at = m.from.clone().lerp(m.to, k);
    const way = m.to.clone().sub(m.from).normalize();
    if (!m.lit) {
      // Its tail of fire, a streak riding down the same line (render/streaks.ts).
      m.lit = true;
      this.streaks.spawn(0xff5a10, m.from, m.to, m.flight, 0.12, 3.6, 0.28 * m.size, 1);
    }
    this.hold(this.tex.glow, 0xfff0c8, at, 0.45 * m.size, 1, dt, true);
    this.hold(this.tex.glow, 0xff5a10, at.clone().addScaledVector(way, -0.15), 1.1 * m.size, 0.9, dt, true);
    this.spawn(this.tex.glow, Math.random() < 0.5 ? 0xff9a30 : 0xff5a10, at.clone().add(rnd(0.06)), way.clone().multiplyScalar(-1.5).add(rnd(0.3)), 0.35, 0.4 * m.size, 0.08, 0.85, 0, true);
    if (Math.random() < 0.6) this.spawn(this.tex.smoke, 0x2a1e16, at.clone().addScaledVector(way, -0.3), rnd(0.2), 0.9, 0.2 * m.size, 0.7 * m.size, 0.45, -0.1, false);
    if (k < 1) return true;
    const p = m.to;
    this.flash(p.clone().setY(p.y + 0.3), 0xff6a20, 1.6 * m.size);
    for (let i = 0; i < 14; i++) this.spawn(this.tex.glow, i % 2 ? 0xffb040 : 0xff6a18, p.clone().add(rnd(0.1)), rnd(2.8).setY(2 + Math.random() * 2.5), 0.6, 0.18, 0.04, 1, 7, true);
    // A ball of fire swelling and rising, darkening into smoke.
    for (let i = 0; i < 5; i++) this.spawn(this.tex.glow, i % 2 ? 0xff4a10 : 0xff7a20, p.clone().add(rnd(0.35)).setY(p.y + 0.3), rnd(0.4).setY(1.1), 0.7, 0.7 * m.size, 1.5 * m.size, 0.55, 0, true);
    for (let i = 0; i < 4; i++) this.spawn(this.tex.smoke, 0x30261e, p.clone().add(rnd(0.3)).setY(p.y + 0.4), rnd(0.3).setY(0.8), 2, 0.5 * m.size, 1.5 * m.size, 0.5, -0.1, false);
    this.ring(p.clone().setY(p.y + 0.05), 0xff8a30, 0.7 * m.size, 0.3);
    this.decal(p.clone().setY(p.y + 0.03), 1.3 * m.size, 0x1a0e08, 10, this.stain);
    return false;
  }

  /** The Canon orbital's shot lands: its beam (render/orbital.ts), sand thrown low round its foot, a little dust left hanging. */
  private orbitalLands(p: Vector3): void {
    const R = ABILITIES.canonorbital.radius!;
    const foot = p.clone().setY(heightAt(this.map, p.x, p.z));
    this.orbitals.land(foot, R);
    this.blasts.strike(foot, R, 1);
    for (let i = 0; i < FORCE.grains * this.density; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = R * (0.15 + 0.75 * Math.random());
      const v = 0.8 + Math.random() * 1.6;
      const at = new Vector3(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
      const floor = heightAt(this.map, at.x, at.z) + 0.02;
      this.chips.spawn(at.setY(floor + 0.02), new Vector3(Math.cos(a) * v, 1 + Math.random() * 2.2, Math.sin(a) * v), 0.8 + Math.random() * 0.8, 0.02 + Math.random() * 0.035, i % 3 ? 0xb58a4a : 0x4a3a2a, 9, 0.6, floor, 0.8);
    }
    // grains its shock wave sweeps out along the ground, half of them still hot
    for (let i = 0; i < 30 * this.density; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 3 + Math.random() * 3;
      this.chips.spawn(foot.clone().setY(foot.y + 0.1), new Vector3(Math.cos(a) * v, 0.6 + Math.random() * 0.9, Math.sin(a) * v), 0.6 + Math.random() * 0.4, 0.02 + Math.random() * 0.03, i % 2 ? 0x7a5630 : SPARKS[1][1], 9, 0.5, foot.y);
    }
  }

  /** Art Deco beam: stacked gold-white glows rising from a bright disc. */
  private column(p: Vector3, flash: boolean): void {
    const life = flash ? 0.9 : 3.8;
    for (let i = 0; i < 14; i++) {
      const at = p.clone().add(new Vector3((Math.random() - 0.5) * 0.25, i * 0.32, (Math.random() - 0.5) * 0.25));
      this.spawn(this.tex.glow, i % 3 ? 0xffe6a0 : 0xfffaf0, at, new Vector3(0, flash ? 2.5 : 0.4, 0), life * (0.7 + Math.random() * 0.3), 0.5, flash ? 0.9 : 0.6, flash ? 1 : 0.5, 0, true);
    }
    this.spawn(this.tex.glow, 0xfff4d0, p.clone().setY(p.y + 0.1), new Vector3(), flash ? 0.6 : life, flash ? 1.5 : 1, flash ? 4 : 2.2, flash ? 1 : 0.45, 0, true);
  }

  /** How far over the ground at (x, y) (fixed point) a flyer cruises (map.ts airLift). */
  private air(x: number, y: number): number {
    return airLift(this.map, x / FP, y / FP);
  }

  private readonly landAt = (x: number, z: number) => heightAt(this.map, x, z);

  private at(x: number, y: number, lift: number): Vector3 {
    const wx = x / FP;
    const wz = y / FP;
    return new Vector3(wx, heightAt(this.map, wx, wz) + lift, wz);
  }

  /** The missiles a shot's drawing puts in flight. */
  private flying(draw: () => void): Flying[] {
    const [l, b] = [this.lobs.length, this.burrows.length];
    draw();
    return [...this.lobs.slice(l), ...this.burrows.slice(b)];
  }

  /** Takes missiles out of the air. */
  private ground(items: Flying[]): void {
    const gone = new Set<Flying>(items);
    this.lobs = this.lobs.filter((l) => !gone.has(l));
    this.burrows = this.burrows.filter((b) => !gone.has(b));
    for (const f of items) f.solid?.removeFromParent();
  }

  /**
   * AHEAD: a shooter whose blow is a few ticks off launches its volley now, at the target the simulation will pick then
   * (a defence: the one it was told to shoot, else the nearest enemy unit, as buildings.ts picks; a unit: its order's),
   * timed to land on that tick; each tick the volleys follow their target, and one whose blow never came is taken away.
   */
  private launchAhead(world: World, seen: (x: number, y: number) => boolean): void {
    for (const [id, p] of this.ahead) {
      const t = world.entities.get(p.target);
      if (world.tick > p.due + 1 || !t || t.hp <= 0) {
        this.ground(p.items);
        this.ahead.delete(id);
        continue;
      }
      const at = this.at(t.x, t.y, 0.5 + (flies(t) ? this.air(t.x, t.y) : 0));
      const shift = at.clone().sub(p.at);
      for (const f of p.items) f.to.add(shift);
      p.at = at;
    }
    for (const e of world.entities.values()) {
      const lead = AHEAD[e.type];
      if (lead === undefined || e.hp <= 0 || e.inside || e.buildLeft > 0 || e.cooldown <= 0 || this.ahead.has(e.id) || (e.type === 'golem' && golemMelee(world, e))) continue;
      if (e.cooldown > Math.max(1, Math.round(lead / this.tickLen))) continue;
      const a = world.weapon(e);
      if (!a) continue;
      const ok = (f?: Entity) => !!f && f.hp > 0 && !f.inside && world.gap(e, f) <= toFp(a.range);
      let t: Entity | undefined;
      if (e.def.kind === 'building') {
        const f = e.focus ? world.entities.get(e.focus) : undefined;
        t = ok(f) && world.sees(e.owner, f!) ? f : world.enemyNear(e, toFp(a.range), true);
      } else {
        const o = e.order;
        const f = o && (o.kind === 'attack' || o.kind === 'attackMove') && o.target ? world.entities.get(o.target) : undefined;
        t = ok(f) ? f : undefined;
      }
      if (!t || (!seen(e.x, e.y) && !seen(t.x, t.y))) continue;
      const s: Shot = { x1: e.x, y1: e.y, x2: t.x, y2: t.y, kind: 'ranged', type: e.type, id: e.id, air1: flies(e), air2: flies(t) };
      const items = this.flying(() => this.shot(s, world));
      if (!items.length) continue;
      // The last of the volley (a thorn waits its turn: age below 0) lands as the cooldown runs out.
      const k = (e.cooldown * this.tickLen) / Math.max(...items.map((f) => f.flight - Math.min(0, f.age)));
      for (const f of items) [f.age, f.flight] = [f.age * k, f.flight * k];
      const l = e.type === 'protecteur' ? LUNGES.get(e.id) : undefined;
      if (l) l.k = k; // its gesture at the volley's pace: thrown as the first thorn leaves
      this.ahead.set(e.id, { target: t.id, due: world.tick + e.cooldown, at: this.at(t.x, t.y, 0.5 + (flies(t) ? this.air(t.x, t.y) : 0)), items });
    }
  }

  /** The blow of an AHEAD shooter: its volley lands now if it flew at this target, else a quick one flies (unforeseen). */
  private shotAhead(s: Shot, world: World): void {
    const p = this.ahead.get(s.id!);
    this.ahead.delete(s.id!);
    const to = this.at(s.x2, s.y2, 0.5 + (s.air2 ? this.air(s.x2, s.y2) : 0));
    if (p && p.at.distanceTo(to) < 1.5) {
      for (const f of p.items) [f.age, f.flight] = [Math.max(0, f.age), Math.max(1e-3, Math.min(f.flight, Math.max(0, f.age)))];
      return;
    }
    if (p) this.ground(p.items);
    // Unforeseen (a defence that waited for a foe to come in reach): its damage is dealt, so the volley is quick.
    for (const f of this.flying(() => this.shot(s, world))) [f.age, f.flight] = [0, Math.min(f.flight, 0.12)];
    const l = s.type === 'branche' || s.type === 'protecteur' ? LUNGES.get(s.id!) : undefined;
    if (l) l.t = s.type === 'branche' ? SLAP_HIT - 0.12 : SHOT_HIT - 0.05; // its arm already up, its spire already drawn back
  }

  /** A unit's shot drawn and heard, its own way. */
  private fire(s: Shot, world: World, seen: (x: number, y: number) => boolean): void {
    // Isdaris shoot light; the Orbe throws plasma.
    const faction = s.type && (DEFS[s.type] as { faction?: string } | undefined)?.faction;
    this.audio.play(s.type === 'orbe' || s.type === 'orbemob' ? 'plasma' : s.kind === 'ranged' && faction === 'isdaris' ? 'ray' : s.kind, 0.6);
    const shooter = s.id === undefined ? undefined : world.entities.get(s.id);
    if (shooter?.kit === 'flammes' && s.kind === 'ranged') {
      let to = this.at(s.x2, s.y2, 0.4 + (s.air2 ? this.air(s.x2, s.y2) : 0));
      const from = this.at(s.x1, s.y1, 0.55 + (s.air1 ? this.air(s.x1, s.y1) : 0));
      let long: number | undefined;
      // The jet runs its whole reach from the shooter's edge, through the target and on (it burns all on the line):
      // its weapon's at its socle's level, longer on an Octopode than the Lance-flammes' own.
      const reach = shooter.radius / FP + (world.weapon(shooter)?.range ?? BALANCE.weapons.flammes.range);
      const flat = to.clone().sub(from).setY(0);
      const p = from.clone().addScaledVector(flat.normalize(), reach);
      // straight on from the nozzle through the target, down to the ground
      const nozzle = this.muzzle(s.id!);
      const flatTo = (q: Vector3) => Math.hypot(q.x - nozzle!.x, q.z - nozzle!.z);
      if (!nozzle || flatTo(to) < 0.2) to = new Vector3(p.x, heightAt(this.map, p.x, p.z) + 0.35, p.z);
      // (as far as what it was shot at, a big building's middle, but no further as that runs off: Effects.flameEnd)
      else to = this.flameEnd(nozzle, to, (long = Math.max(flatTo(p), flatTo(to))));
      // Provisional: its zone round the target (Adrien 27/12), a plain ring on the ground.
      const burst = world.weapon(shooter)?.burst;
      if (burst) this.ring(this.at(s.x2, s.y2, 0.08), 0xff8a30, burst, 0.4);
      const jet = this.jets.get(s.id!) ?? { id: s.id!, from, to, left: 0, spill: 0 };
      [jet.from, jet.to, jet.reach, jet.left] = [from, to, long, FLAME_COOLDOWN * 1.15];
      this.jets.set(s.id!, jet);
      return;
    }
    if (s.id !== undefined && s.type && AHEAD[s.type] !== undefined && s.kind !== 'melee') this.shotAhead(s, world);
    else this.shot(s, world, seen);
  }

  private shot(s: Shot, world?: World, seen?: (x: number, y: number) => boolean): void {
    const from = this.at(s.x1, s.y1, 0.55 + (s.air1 ? this.air(s.x1, s.y1) : 0));
    const to = this.at(s.x2, s.y2, 0.5 + (s.air2 ? this.air(s.x2, s.y2) : 0));
    const dir = to.clone().sub(from);
    const dist = dir.length();
    if (s.beamSweep !== undefined) {
      const muzzle = (s.id !== undefined && this.muzzle(s.id)) || from;
      const live = this.liveGun(s, muzzle);
      const ride = live && (() => live().clone().sub(muzzle));
      this.blade(muzzle, to, s.beamSweep > 0, ride);
      // its gun lit while its laser is on: until its fan goes (drawBeamSweep), or its lone beam fades
      if (s.id !== undefined) {
        const id = s.id;
        LASER_ON.set(id, LASER_ON.get(id));
        if (!(s.beamSweep > 0)) this.later.push({ t: 0.32, fn: () => unlit(id) });
      }
      if (s.beamSweep > 0) this.drawBeamSweep(s, s.beamSweep, muzzle, world, seen, ride);
      return;
    }
    if (s.kind === 'heal') {
      // Soin (the user's pick, 2026-11-23): white motes thrown from the healer's hand to the one healed, and white
      // glints rising off it.
      // A Prêtresse's heal (the user 06/12: « plus discret et magique : grains lumineux, tournant autour de la tête
      // avec traînées »): nothing thrown; grains of light turning round the head of the one she mends (godSpells).
      // Dissipation (the user 06/12, on run 3: « là ça ressemble à des tirs. Ça doit juste être une petite gerbe
      // d'étincelles au bout de sa main, qui montre qu'elle a lancé un sort… Juste aller dans sa direction »): her arm
      // out (render/units.ts), a small spray of sparks at her hand, thrown the target's way and out within a hand's
      // reach; nothing flies to the target, its cleanse says the rest (Effects.cleanse).
      if (world?.casts.some((c) => c.kind === 'dissipation' && c.x === s.x2 && c.y === s.y2)) {
        const caster = [...world.entities.values()].find((e) => e.type === 'pretresse' && e.x === s.x1 && e.y === s.y1);
        if (caster) CASTING.set(caster.id, 0.8);
        this.later.push({ t: 0.15, fn: () => {
          const hand = (caster && this.hand(caster.id, 0.72, 0, 0.45, caster.radius / FP)) ?? from;
          const aim = to.clone().sub(hand).setY(0).normalize();
          for (let i = 0; i < 22; i++) this.spawn(this.tex.glow, i % 3 ? 0xbfe0ff : 0xffffff, hand.clone().add(rnd(0.03)), aim.clone().multiplyScalar(1.2 + Math.random() * 1.8).add(rnd(0.7)), 0.18 + Math.random() * 0.2, 0.1, 0.015, 1, 2, true);
        } });
        // the one it reached: gone if it was a summoned one the blow killed
        const t = [...world.entities.values()].find((e) => e !== caster && e.x === s.x2 && e.y === s.y2 && e.hp > 0);
        const foot = this.at(s.x2, s.y2, t && soars(t) ? this.air(s.x2, s.y2) : 0);
        const tall = Math.max(0.6, ((t && this.top(t.id)) ?? foot.y + 1.2) - foot.y);
        const colours = (t && this.wore.get(t.id)) ?? [];
        const summoned = !t || t.ttl > 0;
        this.later.push({ t: 0.3, fn: () => this.cleanse(foot, tall, colours, summoned) });
        return;
      }
      // A Z Réparateur (balancer 05/12: « rayon vert continu »): a beam held on what it mends, renewed by each mend (repairBeams).
      if (s.id !== undefined && s.to !== undefined && world?.entities.get(s.id)?.kit === 'reparateur') return void this.repairs.set(`${s.id}:${s.to}`, { from: s.id, to: s.to, left: REPAIR_HOLD });
      if (world) {
        const at = (x: number, y: number, but?: Entity) => [...world.entities.values()].find((e) => e !== but && e.x === x && e.y === y && e.hp > 0);
        const healer = at(s.x1, s.y1);
        const mended = healer?.type === 'pretresse' ? (at(s.x2, s.y2, healer) ?? healer) : undefined;
        if (mended && !this.mended.has(mended.id)) this.holyLight(healer!, mended);
        if (mended) return void (this.mended.has(mended.id) || this.mended.set(mended.id, MENDED_S));
        // Recharge des boucliers, a Voyageur's or a Réserve psy's (backlog 411, track A, the user 22/12)
        const charged = healer && (healer.def as { shieldCharge?: boolean }).shieldCharge ? at(s.x2, s.y2, healer) : undefined;
        if (charged) return void this.rechargeBeam(healer!, charged);
      }
      const hand = (s.id !== undefined && this.muzzle(s.id)) || from;
      const way = to.clone().sub(hand);
      for (let i = 0; i < 5; i++) this.spawn(this.tex.glow, 0xffffff, hand.clone().add(rnd(0.08)), way.clone().divideScalar(0.35).add(rnd(0.3)), 0.35, 0.12, 0.06, 1, 0, true);
      for (let i = 0; i < 10; i++) this.spawn(this.tex.glow, i % 3 ? 0xffffff : 0xe8fff0, to.clone().add(rnd(0.35)).setY(to.y - 0.4), new Vector3(0, 1.2 + Math.random() * 0.6, 0), 1, 0.16, 0.05, 1, 0, true);
      return;
    }
    const ammo = s.type ? AMMO[s.type] : undefined;
    // A Human's round leaves the point of what it holds (a barrel, a staff's orb), when its model holds one.
    // A passenger shooting out of a Scarabée has no model shown: its hidden hand was where it boarded, the rounds fell
    // from there (équilibreur 01/12); they leave the carrier.
    const aboard = s.id !== undefined && !!world?.entities.get(s.id)?.inside;
    // The Alchimiste's flask leaves his right hand where it is in his throw, as his spells' vials do (humanCast's palm).
    const palm = s.type === 'alchimiste' && s.id !== undefined && !aboard ? this.bone(s.id, 'RightHand') : undefined;
    if (ammo && this.munition(ammo, s, palm || (s.id !== undefined && ammo !== 'flamme' && !aboard && this.muzzle(s.id, false, to)) || from, to, world)) return;
    const z = s.type && (DEFS[s.type] as { faction?: string } | undefined)?.faction === 'z' && s.id !== undefined ? world?.entities.get(s.id) : undefined;
    const isd = s.type && (DEFS[s.type] as { faction?: string } | undefined)?.faction === 'isdaris';
    if (isd && this.isShot(s.type!, s, from, to, world)) return;
    const god = s.type && (DEFS[s.type] as { faction?: string } | undefined)?.faction === 'dieux' && s.id !== undefined ? world?.entities.get(s.id) : undefined;
    if (god && this.godShot(god, s, from, to, world)) return;
    if (z && this.zShot(z.kit === 'accumulateur' ? 'arc' : z.kit || 'mitrailleuse', s, from, to, world?.weapon(z)?.line)) return;
    if (s.kind === 'melee' && s.type && HUMAN_BLOWS.has(s.type)) return this.matterBlow(s.type, from, to);
    if (s.kind === 'melee') {
      // A white flash where the blow lands and a spray of sparks.
      this.spawn(this.tex.glow, 0xfff4d8, to.clone(), new Vector3(), 0.12, 0.25, 0.55, 1, 0, true);
      for (let i = 0; i < 10; i++) {
        this.spawn(this.tex.glow, 0xffd27a, to.clone(), rnd(3).setY(1 + Math.random() * 2), 0.3, 0.13, 0.03, 1, 9, true);
      }
      // The base elemental's blow (the user, 03/12): a puff of its pale mist.
      if (s.type === 'elembase')
        for (let i = 0; i < 7; i++) this.spawn(this.tex.smoke, 0xdfe4f0, to.clone().add(rnd(0.2)), rnd(1.1).setY(0.3 + Math.random() * 0.5), 0.7, 0.3, 1, 0.6, 0, false);
      // The earth elemental's crushing blow (the user, 03/12): dust thrown up and a few rock chips.
      if (s.type === 'elemterre') {
        for (let i = 0; i < 7; i++) this.spawn(this.tex.smoke, 0x8a7a62, to.clone().add(rnd(0.25)), rnd(1.2).setY(0.4 + Math.random() * 0.5), 0.9, 0.35, 1.1, 0.7, 0, false);
        for (let i = 0; i < 5; i++) {
          if (this.debris.length >= MAX_DEBRIS) this.scene.remove(this.debris.shift()!.mesh);
          const mesh = new Mesh(this.debrisGeo, this.debrisMat);
          mesh.position.copy(to).add(rnd(0.15));
          mesh.scale.setScalar(0.4 + Math.random() * 0.5);
          this.scene.add(mesh);
          this.debris.push({ mesh, vel: rnd(2.5).setY(2 + Math.random() * 2), spin: rnd(8), age: 0 });
        }
      }
      return;
    }
    const faction = s.type ? (DEFS[s.type] as { faction?: string } | undefined)?.faction : undefined;
    const color = s.type === 'orbe' ? 0xd89cff : (SHOT_COLORS[faction ?? ''] ?? 0xfff0c0);
    const muzzle = from.clone().addScaledVector(dir.clone().normalize(), 0.35);
    // The flight: fast, but slow enough to be seen, about 25 tiles a second.
    const flight = Math.min(0.3, Math.max(0.08, dist / 25));
    this.spawn(this.tex.glow, 0xffffff, muzzle, new Vector3(), 0.08, 0.5, 0.2, 1, 0, true);
    this.spawn(this.tex.glow, color, muzzle, new Vector3(), 0.12, 0.6, 0.3, 0.9, 0, true);
    // Tracers: a streak about a tile long running to the target.
    this.streaks.spawn(color, from, to, flight, 0.06, 1.2, 0.14, 1);
    // The hit, once the round gets there: a flash in its colour.
    this.hits.push({ at: to, color, left: flight });
  }

  /** A Human weapon's own look; false: not one it draws (a blow at arm's length that is no flame, say). */
  private munition(ammo: Ammo, s: Shot, from: Vector3, to: Vector3, world?: World): boolean {
    const dist = from.distanceTo(to);
    const camp = SHOT_COLORS.humains;
    if (ammo === 'flamme') {
      // The Belluaire's flamethrower: a short jet of flame onto what it fights.
      if (s.id === undefined) return false;
      this.jets.set(s.id, { id: s.id, from: from.clone().lerp(to, 0.15), to, left: 0.45, spill: 0 });
      return true;
    }
    if (s.kind === 'melee' || s.kind === 'heal') return false; // an Ankylosaure's tail at arm's length
    const muzzle = from.clone().addScaledVector(to.clone().sub(from).normalize(), 0.3);
    const flight = Math.min(0.3, Math.max(0.08, dist / 25));
    switch (ammo) {
      case 'balle':
        this.flash(s.type === 'auxiliaire' ? from : muzzle, camp, 1); // his shot already leaves his rifle's very mouth
        this.streaks.spawn(camp, from, to, flight, 0.06, 1.2, 0.13, 1);
        this.hits.push({ at: to, color: camp, left: flight });
        return true;
      case 'dard': // a thin quick needle, pale, and a green glint where it pricks
        this.streaks.spawn(0xffe0a0, from, to, flight * 0.8, 0.05, 0.5, 0.06, 0.9);
        this.hits.push({ at: to, color: 0x9aff9a, left: flight * 0.8 });
        return true;
      case 'carreau': // the Plésiosaure's ballista bolt (backlog 407, track A, the user 22/12): a wooden shaft, iron head
        // and fletching, a thin wake of air and no glow; dust where it strikes (flyLob)
        // from its crossbow's mouth as posed, kicked back by the shot (render/units.ts crossbowKick; the user 23/12: the
        // crossbow's animation « correspondante »)
        // it is the bolt laid on it that flies, from where it lay (Effects.loadedBolt)
        // straight along its line (the user 25/12: « Toujours faire en sorte que le canon soit aligné avec l'axe du tir »)
        const laid = s.id !== undefined ? this.loaded.get(s.id) : undefined;
        const line = s.id !== undefined ? this.bowLine(s.id) : undefined;
        const way = line && line.tip.clone().sub(line.tail).normalize();
        const bow = way ? line.tip.clone().addScaledVector(way, -BOLT_BACK) : from;
        const end = way ? boltEnd(line.tip, way, to) : to.clone();
        const bolt = this.missile('trait');
        bolt.scale.setScalar(BOLT_SCALE);
        bolt.position.copy(bow);
        bolt.lookAt(end);
        if (s.id !== undefined) PLESIO_SHOT.set(s.id, performance.now());
        if (laid) laid.visible = false;
        this.lobs.push({ ammo: 'trait', from: bow.clone(), to: end, age: 0, flight: Math.max(0.15, dist * LOBS.trait!.pace), arc: 0, chem: false, spill: 0, solid: bolt });
        return true;
      case 'fusee': { // the Bourdon's salvo of four small rockets (backlog 405, track B, the user 22/12): thin wavering
        // trails, a yellow-green alchemical smoke at their tail, each bursting a beat after the last; one after the other
        // out of its tube, along it, then bending onto the foe (the user 25/12: « Toujours faire en sorte
        // que le canon soit aligné avec l'axe du tir »)
        this.flash(from, camp, 0.8);
        const rocket = () => {
          const at = (s.id !== undefined && this.muzzle(s.id)) || from;
          const end = to.clone().add(rnd(0.3));
          const far = at.distanceTo(end);
          const out = ((s.id !== undefined && this.model(s.id)?.getWorldDirection(new Vector3())) || end.clone().sub(at).normalize()).multiplyScalar(far);
          const solid = this.missile('fusee');
          solid.position.copy(at);
          solid.lookAt(at.clone().add(out));
          this.lobs.push({ ammo: 'fusee', from: at.clone(), to: end, age: 0, flight: Math.max(0.2, far * LOBS.fusee!.pace), arc: 0, bend: out.sub(end).add(at), chem: false, spill: 0, solid, seed: Math.random() * 6.28 });
        };
        rocket();
        for (let k = 1; k < 4; k++) this.later.push({ t: k * 0.09, fn: rocket });
        return true;
      }
    }
    const lob = LOBS[ammo]!;
    if (ammo === 'bombe' && s.type === 'cuve') {
      // The Réservoir's shot is a jet of acid out of its water cannon (Adrien's mail of 29/12: « un canon à eau »; the user
      // 31/12: « J'avais oublié que le réservoir envoyait un jet d'acide »), not a round: one squirt of glossy drops under
      // pressure on a low arc, thin at its head and tail, a pale green mist torn off it; it lands when the round did and
      // splashes there, where its puddle then lies (the fog over world.clouds). The Acide dissolvant stays the heavy one:
      // three wide bursts, stains running down the building.
      const low = jetFlight(dist * lob.pace);
      const T = jetOver(from, to, low, this.landAt);
      const vel = jetLaunch(from, to, T, new Vector3());
      const tight = jetTight(low, T);
      const floor = heightAt(this.map, to.x, to.z) + 0.02;
      const N = 44;
      for (let i = 0; i < N; i++)
        this.later.push({
          t: i * 0.01,
          fn: () => {
            const body = Math.sin((Math.PI * (i + 0.5)) / N); // thin, full, thin
            // out of the mouth where it now is, the way the cannon now points: a Réservoir still turning to its target
            // sweeps its jet round to it
            const b = s.id !== undefined && world?.entities.has(s.id) ? this.boreOf(s.id) : undefined;
            const mouth = b?.mouth ?? from;
            const on = vel.clone();
            if (b) on.copy(b.axis.setY(0).setLength(Math.hypot(vel.x, vel.z))).setY(vel.y);
            const v = on.clone().multiplyScalar(1 + (Math.random() * 0.06 - 0.03) * tight).add(rnd(vel.length() * (0.012 + 0.02 * body) * tight));
            if (jetHits(mouth, v, T, floor, this.landAt)) v.copy(on);
            this.drops.spawn(mouth, v, 0.026 + 0.046 * body * (0.6 + 0.4 * Math.random()), floor, T + 0.03);
            const k = 0.15 + Math.random() * 0.4;
            if (i % 5 === 2) this.spawn(this.tex.smoke, 0xb0c878, T > low ? jetAt(from, vel, k * T) : from.clone().lerp(to, k).setY(from.y + vel.y * 0.2 * T), v.clone().multiplyScalar(0.12), 0.9, 0.15, 0.6, 0.3, 0, false);
          },
        });
      for (let k = 0; k < 2; k++)
        this.later.push({
          t: T + k * 0.18,
          fn: () => {
            for (let i = 0; i < 12 * this.density; i++) {
              const a = Math.random() * 6.2832;
              const out = 0.6 + Math.random() * 1.4;
              this.drops.spawn(to, new Vector3(Math.cos(a) * out, 1 + Math.random() * 1.8, Math.sin(a) * out), 0.025 + Math.random() * 0.035, floor);
            }
            this.vapour(to.clone().setY(floor + 0.2), k ? 0x9ab84a : 0xb8d070, 5, 1.2, 1.8, 0.8, 0.6, 0.4);
          },
        });
      this.later.push({ t: T, fn: () => this.decal(to.clone().setY(floor + 0.01), 1.6, 0x2c4a0c, 6) });
      return true;
    }
    const chem = !!world && s.id !== undefined && ['alchimiste', 'cuve', 'tour'].includes(s.type ?? '') && world.level(world.entities.get(s.id)?.owner ?? -1, 'armeschimiques') > 0;
    // Munitions alchimiques (ex-Char lourd) researched: the Pégase's shells green (backlog 406, track A, the user 22/12).
    if (ammo === 'obus' && s.type === 'pegase' && world && s.id !== undefined && world.level(world.entities.get(s.id)?.owner ?? -1, 'charlourd') > 0) {
      this.flash(muzzle, 0x9aff4a, 1.4);
      for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, i % 2 ? 0x8ab84a : 0x6a625a, muzzle.clone().add(rnd(0.15)), rnd(0.5).setY(0.4), 1.2, 0.3, 0.9, 0.6, -0.1, false);
      this.lobs.push({ ammo: 'obusvert', from: from.clone(), to: to.clone(), age: 0, flight: Math.max(0.15, dist * LOBS.obusvert!.pace), arc: 0, chem, spill: 0, solid: this.missile('obusvert') });
      return true;
    }
    if (ammo === 'obus') {
      // The Incineratus fires: a big flash and a puff of smoke at the barrel.
      this.flash(muzzle, camp, 1.8);
      for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0x6a625a, muzzle.clone().add(rnd(0.15)), rnd(0.5).setY(0.4), 1.2, 0.3, 0.9, 0.6, -0.1, false);
    } else if (ammo === 'roquette') {
      this.flash(muzzle, camp, 1.2);
    } else if (ammo === 'grenade') {
      // the launcher coughs: a small flash at its very mouth, a puff of grey powder smoke that hardly leaves it
      this.flash(from, camp, 0.55);
      const on = to.clone().sub(from).normalize();
      for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, i % 2 ? 0xb0a492 : 0x6a625a, from.clone().addScaledVector(on, i * 0.04).add(rnd(0.05)), rnd(0.25).setY(0.35), 0.3 + Math.random() * 0.12, 0.16, 0.42, 0.8, 0, false);
    }
    // The Ankylosaure's Trébuchet: the Golem's lumpy block (the user 08/12), not a dark round puff; the same arc.
    const solid = ammo === 'rocher' ? new Mesh(this.boulderGeo, this.boulderMat) : ammo === 'grenade' ? this.missile('grenade') : undefined;
    if (ammo === 'rocher' && solid) (solid.scale.setScalar(lob.size * 0.5), (solid.castShadow = true), solid.rotation.set(Math.random() * 6, Math.random() * 6, 0));
    this.lobs.push({ ammo, from: from.clone(), to: to.clone(), age: 0, flight: Math.max(0.15, dist * lob.pace), arc: lob.arc && Math.max(0.3, dist * lob.arc), chem, spill: 0, solid });
    return true;
  }

  /**
   * One that shoots while it still turns to its foe, on foot or in the air: what it shoots keeps to its gun, not to where
   * the gun was.
   */
  private liveGun(s: Shot, muzzle: Vector3): (() => Vector3) | undefined {
    let last = muzzle;
    return s.id !== undefined ? () => (last = this.muzzle(s.id!) ?? last) : undefined;
  }

  /**
   * A Z weapon's own look, by its kit (Z.doc): machine gun bursts, laser beam, rockets, shredder, sonic jet along its line,
   * electric arc, X-04 shell, repair beam. The Z's green runs through them all. False: not one it draws.
   */
  private zShot(kit: string, s: Shot, from: Vector3, to: Vector3, band = 0.5): boolean {
    const muzzle = (s.id !== undefined && this.muzzle(s.id)) || from;
    const live = this.liveGun(s, muzzle);
    const ride = live && (() => live().clone().sub(muzzle));
    const dist = muzzle.distanceTo(to);
    if (s.kind === 'heal' || kit === 'reparateur') {
      // Réparateur: a steady green-white beam, sparks of welding where it lands.
      this.streaks.spawn(0x9affd0, muzzle, to, 0, 0.3, 0, 0.07, 0.9, 0, ride);
      for (let i = 0; i < 5; i++) this.spawn(this.tex.glow, i % 2 ? 0xffffff : 0x9affd0, to.clone(), rnd(1.5).setY(1 + Math.random()), 0.3, 0.09, 0.02, 1, 9, true);
      return true;
    }
    if (kit === 'dechiqueteur' || s.kind === 'melee') {
      // A bite: a green flash; none for the Déchiqueteur, whose saw throws its sparks all the while it cuts (grind).
      if (s.type === 'drone') {
        // Proposal (07/12, « attaques manquantes »): the Drone's zap, a short green arc from its prod to the foe and
        // a few square pixels of its screen crackling off where it touches, as a glitch.
        this.bolt(muzzle, to, Z_GREEN, 0.07, 0.22, 0.12);
        for (let i = 0; i < 10; i++) {
          const p = to.clone().add(rnd(0.45));
          const q = p.clone().add(Math.random() < 0.5 ? new Vector3(0.1, 0, 0) : new Vector3(0, 0.1, 0));
          this.later.push({ t: Math.random() * 0.35, fn: () => this.streaks.spawn(i % 3 ? Z_GREEN : 0xe8ffe0, p, q, 0, 0.2, 0, 0.1, 1) });
        }
        return true;
      }
      if (kit !== 'dechiqueteur') this.spawn(this.tex.glow, Z_GREEN, to.clone(), new Vector3(), 0.12, 0.3, 0.6, 0.9, 0, true);
      return true;
    }
    if (kit === 'laserlourd') {
      this.heavyBeam(muzzle, to, ride);
      return true;
    }
    const muzzle2 = (kit === 'roquettes' && s.id !== undefined && this.muzzle(s.id, true)) || muzzle; // the other rack of a pair under a flyer's wings
    if (kit === 'roquettes') for (const m of new Set([muzzle, muzzle2])) this.flash(m, 0xffa040, 1);
    // None for the Laser (the user 23/12: « Pas sûr que la boule de lumière à la sortie du canon soit nécessaire »).
    else if (kit !== 'laser') this.flash(muzzle, kit === 'arc' ? ARC_BLUE : Z_GREEN, kit === 'canonx04' ? 2 : 1);
    const flight = Math.min(0.3, Math.max(0.06, dist / 30));
    switch (kit) {
      case 'mitrailleuse': // a burst of three short green tracers
        for (let k = 0; k < 3; k++) {
          const end = to.clone().add(rnd(0.12));
          // each after the last, out of the muzzle: none seen behind the gun
          const lands = flight * (1 + k * 0.35), t = (lands * k * 0.12) / (1 + k * 0.12);
          const fire = () => void this.streaks.spawn(Z_GREEN, muzzle, end, lands - t, 0.04, 0.6, 0.09, 1, 0, ride);
          if (k) this.later.push({ t, fn: fire });
          else fire();
        }
        this.hits.push({ at: to, color: Z_GREEN, left: flight });
        return true;
      case 'laser': // a straight beam, instant, fading
        this.zShots.beam(muzzle, to, LASER_CYAN, LASER_LIFE, live);
        this.halo(LASER_CYAN, to, LASER_LIFE, 0.42, 0.7);
        for (let i = 0; i < 6; i++) this.spawn(this.tex.glow, LASER_CYAN, to.clone(), rnd(2).setY(1 + Math.random()), 0.28, 0.08, 0.02, 1, 9, false);
        if (s.id !== undefined) { // its coil lit while its beam is out, as the Laser lourd's rings
          const id = s.id;
          LASER_ON.set(id, LASER_ON.get(id));
          this.later.push({ t: LASER_LIFE, fn: () => unlit(id) });
        }
        return true;
      case 'roquettes': // two rusty finned rockets (backlog 424, track A, the user 22/12: « orienter un peu le lance roquette
        // vers le haut à la manière d'un orgue de Staline »): off the raised rack, high over and down on the foe, a flame
        // behind and a thick smoke that stays; a ball of fire where they land (flyLob)
        for (let k = 0; k < 2; k++) {
          const lob = { ammo: 'roquettez' as const, from: (k ? muzzle2 : muzzle).clone().add(rnd(0.06)), to: to.clone().add(rnd(0.3)), age: -k * 0.12, flight: Math.max(0.35, dist * LOBS.roquettez!.pace), arc: Math.max(1, dist * LOBS.roquettez!.arc), chem: false, spill: 0, solid: this.missile('roquettez') };
          this.lobs.push(lob);
          this.rocketTrails.launch(lob.from, lob.to, lob.arc, lob.flight, k * 0.12);
        }
        return true;
      case 'canonx04': // a heavy shell high in the air, a big blast the size of its splash
        this.lobs.push({ ammo: 'obusz', from: muzzle.clone(), to: to.clone(), age: 0, flight: Math.max(0.4, dist * 0.09), arc: Math.max(1, dist * 0.3), chem: false, spill: 0, color: Z_GREEN });
        return true;
      case 'jetsonique': { // a flat band of sound as wide as its rule's (Adrien 22/12, backlog 507), waves running down it
        const acrossFrom = (m: Vector3) => {
          const d = to.clone().sub(m).setY(0).normalize();
          return d.set(-d.z, 0, d.x).multiplyScalar(band / 2);
        };
        const across = acrossFrom(muzzle);
        this.streaks.spawn(Z_GREEN, muzzle, to, 0, 0.4, 0, band, 0.35, 0, ride);
        for (const side of [-1, 1]) this.streaks.spawn(0xd8ffd0, muzzle.clone().addScaledVector(across, side), to.clone().addScaledVector(across, side), 0, 0.4, 0, 0.05, 0.8, 0, ride);
        const n = Math.max(4, Math.round(dist * 4));
        for (let k = 0; k <= n; k++) {
          this.later.push({ t: (k / n) * 0.25, fn: () => {
            const gun = live?.() ?? muzzle;
            const at = gun.clone().lerp(to, k / n);
            const wave = acrossFrom(gun);
            this.streaks.spawn(0xd8ffd0, at.clone().sub(wave), at.clone().add(wave), 0, 0.2, 0, 0.09, 0.9);
          } });
        }
        return true;
      }
      case 'arc':
        this.arcShot(s.id, muzzle, to);
        return true;
    }
    return false;
  }


  /**
   * Proposal stage: an Isdaris weapon's own look (cyan, the camp's light): Archers' and Chimères' rays of light, the
   * Druide's psychic orb, the Porte-disques' spinning disc, the Baliste's plasma blob, the towers' plasma bolts from their
   * top, the Pylône sanglant's crimson beam from the sky, the Dragon's twin bolts, the Béhémoth's heavy plasma and its
   * shockwave; the Créature's bite, the Assassin's blades. False: not one it draws.
   */

  /** Soft light laid over the ground (plain blending): light alone, added to the sand's, came out white. */
  private halo(color: number, p: Vector3, life: number, size: number, alpha: number): void {
    this.spawn(this.tex.glow, color, p, new Vector3(), life, size, size * 0.8, alpha, 0, false);
  }

  /**
   * The Arc électrique's shot (the user 23/12: « L'éclair envoyé doit être un peu plus long et moins nu, avec plus d'effet
   * "Thresh" »): it holds ARC_HOLD s, from the jaws as they move. One unbroken bolt in its own blue mist, its small forks
   * dying out (render/zshots.ts), thick at the gun and tapered to the foe; crackles off the foe's body, no ring at its feet
   * (the user 23/12: « pas besoin des cercles de sol sur l'unité, l'effet d'électrification de l'unité suffit »).
   */
  private arcShot(id: number | undefined, muzzle: Vector3, to: Vector3): void {
    this.zShots.arc(muzzle, to, ARC_HOLD, 1, id === undefined ? undefined : () => this.muzzle(id));
    this.flash(muzzle, ARC_BLUE, 0.6);
    for (let i = 0; i < 7; i++)
      this.later.push({ t: Math.random() * ARC_HOLD, fn: () => {
        const a = Math.random() * Math.PI * 2;
        this.zShots.arc(to, to.clone().add(new Vector3(Math.cos(a), 0.3 - Math.random() * 0.9, Math.sin(a)).multiplyScalar(0.45 + Math.random() * 0.35)), 0.1, 0.4);
      } });
    this.hits.push({ at: to, color: ARC_BLUE, left: 0 });
  }

  /** The soft blue light round the bolts between an Arc's jaws (the user 23/12: « plus de halo et de flou autour des arcs de
   * l'arme »), a wide faint one and a tight brighter one, laid anew every ARC_GLOW s. */
  private arcHalos(id: number): void {
    for (const p of this.arcs(id)) {
      this.halo(0x0a78ff, p, ARC_GLOW * 1.6, 0.34, 0.2);
      this.halo(0x58c0ff, p, ARC_GLOW * 1.6, 0.13, 0.4);
    }
  }

  /** A jagged bolt of lightning from a to b, in segments a few tenths of a tile off the line. */
  private bolt(a: Vector3, b: Vector3, color: number, width: number, life: number, jag = 0.22): void {
    let p = a.clone();
    const n = Math.max(3, Math.round(a.distanceTo(b) * 1.5));
    for (let k = 1; k <= n; k++) {
      const q = a.clone().lerp(b, k / n).add(k < n ? rnd(jag) : new Vector3());
      this.streaks.spawn(k % 2 ? color : 0xffffff, p, q, 0, life, 0, width, 1);
      p = q;
    }
  }

  /**
   * A bolt from the sky onto `to` (the user 06/12, after his clips zeus-foudre-impact and odin-foudre-impact): a thick
   * jagged trunk, white-hot in a wide halo of its colour, forks off its bends, flickering twice; where it lands, rings
   * of electricity opening on the ground, a flash, sparks thrown low. `look`: its colours; `size`: 1 for a soldier.
   */
  private skyBolt(to: Vector3, look: { halo: number; body: number; ring: number }, size: number, lands = true): void {
    const top = to.clone().add(new Vector3((Math.random() - 0.5) * 2.5, 10, (Math.random() - 0.5) * 2.5));
    const draw = (life: number) => {
      const n = 9;
      let p = top.clone();
      for (let k = 1; k <= n; k++) {
        const q = top.clone().lerp(to, k / n).add(k < n ? rnd(0.55 * size).setY(0) : new Vector3());
        this.streaks.spawn(look.halo, p, q, 0, life, 0, 0.55 * size, 0.45);
        this.streaks.spawn(look.body, p, q, 0, life, 0, 0.22 * size, 1);
        this.streaks.spawn(0xffffff, p, q, 0, life, 0, 0.09 * size, 1);
        // A fork off this bend, now and then, running down and away.
        if (k > 1 && k < n - 1 && Math.random() < 0.45) {
          const out = rnd(1).setY(0).normalize();
          this.bolt(q, q.clone().addScaledVector(out, (0.8 + Math.random() * 1.4) * size).setY(q.y - 0.6 - Math.random() * 1.2), look.body, 0.07 * size, life, 0.25);
        }
        p = q;
      }
    };
    draw(0.14);
    this.later.push({ t: 0.1, fn: () => draw(0.22) });
    // (From a lance to the sky: the same bolt, nothing on the ground.)
    if (!lands) return this.flash(to, look.body, 1.4 * size);
    const ground = to.clone().setY(to.y + 0.06);
    this.groundFx.burst('ering', ground, 3.4 * size, look.ring, 0.6);
    this.later.push({ t: 0.12, fn: () => this.groundFx.burst('ering', ground, 4.6 * size, look.ring, 0.7, 0.6) });
    this.flash(to.clone().setY(to.y + 0.3), look.body, 2.2 * size);
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * 6.2832;
      const end = ground.clone().add(new Vector3(Math.cos(a) * (0.9 + Math.random()) * size, 0.05, Math.sin(a) * (0.9 + Math.random()) * size));
      this.bolt(ground, end, look.body, 0.05, 0.22, 0.12);
    }
    for (let i = 0; i < 9; i++) this.spawn(this.tex.glow, i % 2 ? look.body : 0xffffff, to.clone().setY(to.y + 0.2), rnd(2.4).setY(1.2 + Math.random() * 2), 0.3 + Math.random() * 0.15, 0.07, 0, 1, 9, true);
  }

  /** The Tempêtes de Zeus that just struck (gone from the world at their time): bolts all over the zone, one after the
   * other within half a second; those on the bodies come with the sim's shots (collect). */
  private zeusStrikes(world: World, seen: (x: number, y: number) => boolean): void {
    for (const z of this.zeusWas) {
      if (world.zeus.includes(z) || z.at > world.tick || !seen(z.x, z.y)) continue;
      const R = z.r / FP;
      for (let i = 0, n = 7 + Math.floor(Math.random() * 3); i < n; i++) {
        const a = (i / n) * 6.2832 + Math.random() * 0.6, d = Math.sqrt(0.08 + 0.9 * Math.random()) * R * 0.92;
        const to = this.at(z.x + Math.cos(a) * d * FP, z.y + Math.sin(a) * d * FP, 0.05);
        this.later.push({ t: 0.02 + Math.random() * 0.5, fn: () => this.skyBolt(to, ZEUS, 1.15) });
      }
      this.groundFx.burst('ering', this.at(z.x, z.y, 0.07), R * 2.1, ZEUS.ring, 0.9, 0.7);
    }
    this.zeusWas = [...world.zeus];
  }

  /**
   * Apollon's arrows in flight, magic along with them (the user 06/12, after a sheet of projectiles; the violet one; then
   * a single trail, no helix): a glowing ball at its head, sparks falling off, a faint light on the ground under it;
   * the arrow itself stays, gold, its trail a streak (godShot). All white since 21/12 (421, the user: « tout en blanc »). Held particles, nothing past the flight.
   */
  private arrowMagic(dt: number): void {
    this.arrows = this.arrows.filter((a) => {
      a.age += dt;
      a.u = Math.min(1, a.age / a.flight);
      const head = a.from.clone().addScaledVector(a.dir, a.u * a.dist);
      this.hold(this.tex.glow, ARROW_LIGHT, head, 0.55, 0.9, dt, true);
      this.hold(this.tex.glow, 0xffffff, head, 0.2, 1, dt, true);
      // Its light on the ground under it, faint.
      this.hold(this.tex.glow, ARROW_LIGHT, head.clone().setY(heightAt(this.map, head.x, head.z) + 0.05), 1.3, 0.22, dt, true);
      for (let n = Math.random() < dt * 60 * this.density ? 1 + (Math.random() < 0.5 ? 1 : 0) : 0; n > 0; n--)
        this.spawn(this.tex.glow, ARROW_LIGHT, head.clone().add(rnd(0.08)), rnd(0.7).addScaledVector(a.dir, -1.2), 0.4, 0.07, 0.02, 1, 1.5, true);
      return a.u < 1;
    });
  }

  /**
   * Proposal stage: a god's or a Gods' unit's own shot (gold, the camp's light): Apollon's sun arrows, Isis's ray, the
   * Drake's fire breath, the fire Élémentaire's fireball, the water one's ice shard, the air one's gust, the Golem's
   * boulder, Frigg's frost, Hadès's dark bolt, the Walkyrie's spear, the Titan's lightning, the Sphinx's sand, the
   * Yggdrasill trees' thorns and roots; at arm's length, Thor's hammer striking lightning (more under his Courroux),
   * golden sparks for the others, a ghost's chill, the serpent's venom. False: not one it draws.
   */
  private godShot(e: Entity, s: Shot, from0: Vector3, to: Vector3, world?: World): boolean {
    if (s.kind === 'heal') return false;
    const type = e.type;
    // Shots leave the hand (or what it holds) of a god or a unit, not its feet: where on each model, by eye.
    const grip = GRIPS[type] ?? GRIPS.unit;
    const from = this.hand(e.id, grip[0], grip[1], grip[2], e.radius / FP) ?? from0;
    const dist = from.distanceTo(to);
    const flight = Math.min(0.3, Math.max(0.06, dist / 28));
    // Jörmungand bites (render/serpent.ts lunges at the blow): its reach of 1 makes the sim's shot a ranged one, which
    // drew a ray (the user, 04/12); only the venom where it bites.
    if (s.kind === 'melee' || type === 'jormungandr') {
      if (type === 'thor') {
        // His hammer hits the ground as the blow lands (render/units.ts times his swing to it).
        // (The sim spends the charge on the blow itself: charged is who was so a tick ago.)
        if (this.wasCharged.has(e.id)) this.courroux = 1.5;
        this.slam(to, this.wasCharged.has(e.id) ? 2 : 1);
      } else if (type === 'fantome') {
        for (let i = 0; i < 6; i++) this.spawn(this.tex.glow, 0xbfe8ff, to.clone().add(rnd(0.2)), rnd(0.8).setY(0.6), 0.6, 0.18, 0.05, 0.8, 0, true);
      } else if (type === 'jormungandr') {
        for (let i = 0; i < 12; i++) this.spawn(this.tex.glow, 0x8aff4a, to.clone(), rnd(2.5).setY(1.5 + Math.random()), 0.5, 0.15, 0.04, 1, 9, true);
      } else if (type === 'elembase' || type === 'elemterre') {
        // Their own puff of mist, their dust and rock chips (shot, at arm's length): never reached past here before.
        return false;
      } else if (type === 'osiris') {
        this.osirisJet(e.id, from0, to);
      } else if (GOD_BLOWS.has(type)) {
        this.matterBlow(type, from0, to, e.id);
      } else {
        this.spawn(this.tex.glow, 0xfff4d0, to.clone(), new Vector3(), 0.12, 0.3, 0.6, 1, 0, true);
        for (let i = 0; i < 10; i++) this.spawn(this.tex.glow, i % 2 ? GOLD : 0xffffff, to.clone(), rnd(3).setY(1 + Math.random() * 2), 0.3, 0.12, 0.02, 1, 9, true);
      }
      return true;
    }
    switch (type) {
      case 'apollon': // a golden arrow of sunlight, on the line he drew it along (the user, 04/12: not at the ground)
        to = this.aimAt(e.id) ?? to;
        {
          // ahead of a foe on the move, by what it covers while the arrow flies (558: it fell behind)
          const foe = s.to === undefined ? undefined : world?.entities.get(s.to);
          const lead = flight / this.tickLen / FP;
          if (foe) to.add(new Vector3((foe.x - foe.px) * lead, 0, (foe.y - foe.py) * lead));
        }
        this.flash(from, ARROW_LIGHT, 1.2);
        this.streaks.spawn(0xffe070, from, to, flight, 0.06, 1.3, 0.14, 1);
        // A single straight violet trail behind it (the user 06/12: « enlever les fils en double hélice. Traînée
        // simple »), longer and wider than the gold arrow so the arrow shows inside it. White as his arrow, not violet
        // (421, the user 21/12: « Le trait doit être blanc comme la flèche et pas violet »).
        this.streaks.spawn(0xffffff, from, to, flight, 0.12, 2.4, 0.24, 0.75);
        this.hits.push({ at: to, color: ARROW_LIGHT, left: flight });
        {
          // The magic going along with it (the user 06/12, after a sheet of projectiles: « s'inspirer de l'effet violet
          // pour accompagner la flèche d'Apollon de magie », « tentons le violet »), drawn as it flies (arrowMagic).
          const dir = to.clone().sub(from);
          const d = dir.length() || 1e-3;
          dir.divideScalar(d);
          this.arrows.push({ from: from.clone(), dir, dist: d, flight, age: 0, u: 0 });
        }
        return true;
      case 'isis': // a thin ray of gold-white light
        this.streaks.spawn(0xfff0b0, from, to, 0, 0.25, 0, 0.08, 1);
        this.hits.push({ at: to, color: GOLD, left: 0 });
        return true;
      case 'drake':
      case 'drakegeant': // its breath of fire, spreading over the ground its splash's width (Effects.breath)
        if (s.id !== undefined) this.jets.set(s.id, { id: s.id, from: from.clone(), to: to.clone(), left: 0.55, spill: 0, breath: true });
        return true;
      case 'elementaire': // a big fireball, lobbed low, flames streaming behind it
        this.lobs.push({ ammo: 'feu', from: from.clone(), to: to.clone(), age: 0, flight: Math.max(0.25, dist * 0.08), arc: Math.max(0.25, dist * 0.08), chem: false, spill: 0 });
        return true;
      case 'elemeau': { // a great shard of ice, white core, crystals glinting off it; frost where it hits
        this.streaks.spawn(0x9ad8ff, from, to, flight * 1.2, 0.06, 1.6, 0.34, 1);
        this.streaks.spawn(0xffffff, from, to, flight * 1.2, 0.04, 1.2, 0.12, 1);
        const dir = to.clone().sub(from);
        for (let k = 0; k < 6; k++) this.frost.push({ at: from.clone().addScaledVector(dir, k / 6), left: (k / 6) * flight * 1.2 });
        this.frost.push({ at: to.clone(), left: flight * 1.2, impact: true });
        return true;
      }
      case 'elemair': { // a gust of wind: white wisps curling along the way, dust and leaves carried off with it
        const dir = to.clone().sub(from);
        const side = new Vector3(-dir.z, 0, dir.x).normalize();
        const travel = Math.max(0.3, dist / 12);
        for (let k = 0; k <= 16; k++) {
          const u = k / 16;
          for (const ph of [0, Math.PI]) {
            const a = u * 4 * Math.PI + ph;
            const at = from.clone().addScaledVector(dir, u).addScaledVector(side, Math.sin(a) * 0.35 * (0.4 + u)).add(new Vector3(0, Math.cos(a) * 0.3 * (0.4 + u), 0));
            this.gust.push({ at, left: u * travel, leaf: k % 3 === 0 && ph === 0, way: dir.clone().normalize() });
          }
        }
        return true;
      }
      case 'golem': { // a great boulder thrown high, tumbling
        const rock = new Mesh(this.boulderGeo, this.boulderMat);
        rock.scale.setScalar(0.55);
        rock.castShadow = true;
        this.lobs.push({ ammo: 'rocher', from: from.clone().setY(from.y + 0.3), to: to.clone(), age: 0, flight: Math.max(0.6, dist * 0.09), arc: Math.max(1.5, dist * 0.28), chem: false, spill: 0, solid: rock });
        return true;
      }
      case 'frigg': {
        // The Laser lourd's track A « Faisceau Thresh » in her violet (the user 16/12 on her attack v1: « L'attaque doit
        // partir du gemme en haut de son bâton et prendre plutôt la forme de l'attaque de Thresh … mais en violet. Ok pour
        // un impact magique, mais … éviter les boules de lumière »; on v2: « Le rayon doit partir du sommet du bâton. Et
        // j'avais dit que je ne voulais pas un simple cercle au sol, mais de la fumée comme d'une explosion magique »): her
        // Soumission's stream of painted mist (godfx Tethers), from her staff's top as it thrusts (render/units.ts
        // STRIKES.frigg onHaft, which handAt answers) to her foe, following it while it holds; where it lands Osiris's
        // blast (osirisJet) in violet, without his rings (on v3: « peux tu retirer le cercle au sol qui ressemble à un
        // cercle de sélection »): violet smoke thrown out round her foe, crackles and sparks. No glows, no circle.
        const HOLD = 0.45; // (s) how long it holds, then it fades out within a tenth of a second
        const STEP = 1 / 90; // (s) asked for each frame while it holds (Tethers.put)
        const key = `frigg${e.id}`;
        for (let t = 0; t < HOLD; t += STEP) this.later.push({ t, fn: () => this.tethers.put(key, this.hand(e.id, 1, 0, 0, 0) ?? from, to, 0xc890ff, 1.3, 1, false, 0.08) });
        const ground = to.clone().setY(heightAt(this.map, to.x, to.z) + 0.06);
        this.later.push({
          t: 0.18,
          fn: () => {
            this.matterBlow('frigg', from, to);
            for (let i = 0; i < 16; i++) {
              const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
              const out = new Vector3(Math.cos(a), 0, Math.sin(a));
              this.spawn(this.tex.smoke, i % 3 ? 0x5a3090 : 0x9a6ad0, ground.clone().addScaledVector(out, 0.3).setY(ground.y + 0.25), out.multiplyScalar(3.2 + Math.random() * 1.4).setY(0.4 + Math.random() * 0.5), 0.6 + Math.random() * 0.2, 0.5, 2, 0.85, 0, false);
            }
            for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0x5a3090, to.clone().add(rnd(0.3)), rnd(0.8).setY(1.6 + Math.random() * 1.2), 0.7 + Math.random() * 0.3, 0.5, 1.6, 0.6, 0, false);
            for (let i = 0; i < 6; i++) {
              const a = Math.random() * Math.PI * 2;
              this.bolt(to, to.clone().add(new Vector3(Math.cos(a), 0.2 + Math.random() * 0.9, Math.sin(a)).multiplyScalar(0.5 + Math.random() * 0.4)), 0xc890ff, 0.04, 0.18 + Math.random() * 0.08, 0.08);
            }
          },
        });
        return true;
      }
      case 'hades': {
        // As his bident strikes the ground (render/units.ts STRIKES.hades; the user 16/12: « plus vivant et reprendre nos
        // essais autour des sorts de Thresh »): Frigg's stream of glowing violet mist from its prongs to the foe, a
        // moment, tapered to it; Thresh's ring on the ground where its foot strikes, a sharp rim and a dark turning heart.
        // held on the bident's head as it moves, the while it lasts (the user 19/12: « les rayons d'attaque, suivent le
        // trident en temps réel »)
        const mist = { key: {}, id: e.id, to: to.clone(), left: 0.4 };
        this.tethers.put(mist.key, from, to, 0x9a4aff, 1.0, 1, false, 0.4, 0.4);
        this.mists.push(mist);
        const foot = from.clone().lerp(this.at(e.x, e.y, 0), 0.4);
        this.groundFx.burst('bind', foot.setY(heightAt(this.map, foot.x, foot.z) + 0.04), 2.2, 0x9a4aff, 1.1);
        // The blow felt (16/12 on v8: « plus énergique »): the ground cracked under the bident, dust thrown up around it.
        this.groundFx.burst('crack', foot.clone().setY(foot.y + 0.01), 1.4, 0x6a2ab8, 0.7);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          this.spawn(this.tex.smoke, 0x6a5a80, foot.clone().add(new Vector3(Math.cos(a) * 0.3, 0.15, Math.sin(a) * 0.3)), new Vector3(Math.cos(a) * 2.2, 0.9, Math.sin(a) * 2.2), 0.8, 0.5, 1.1, 0.85, 0, false);
        }
        this.hits.push({ at: to, color: 0x6a2ab8, left: 0.22 });
        for (let i = 0; i < 4; i++) this.spawn(this.tex.smoke, 0x1a1020, to.clone().add(rnd(0.2)), rnd(0.3).setY(0.5), 1.2, 0.3, 0.8, 0.7, 0, false);
        return true;
      }
      case 'walkyrie': { // a spear, shaft and golden head, flying to the foe and planted in it a moment
        const sp = this.spear();
        sp.scale.setScalar(0.85); // the length of the one she held (the user, 04/12: her spear becomes the projectile)
        this.lobs.push({ ammo: 'lance', from: from.clone(), to: to.clone().setY(to.y + 0.1), age: 0, flight: Math.max(0.2, dist * 0.06), arc: Math.max(0.15, dist * 0.06), chem: false, spill: 0, solid: sp });
        return true;
      }
      case 'titan': // a bolt of lightning from his raised hand all the way to the foe, wide zigzags, twice
        this.bolt(from, to, 0xfff0a0, 0.16, 0.32, 0.45);
        this.bolt(from, to, 0xffffff, 0.06, 0.22, 0.3);
        this.flash(from, GOLD, 1.2);
        this.hits.push({ at: to, color: GOLD, left: 0 });
        return true;
      case 'sphinx': // a thick, slow stream of sand pouring from the mouth, spreading in a cone, dust falling
        // `lift`: how far above its foe's feet the stream lands, kept as the foe moves (the stream follows it)
        this.sands.push({ id: e.id, from: from.clone(), to: to.clone(), left: BREATH_S, spill: 0, out: this.mouthDir(e.id), lift: to.y - (this.foeAt(e.id)?.y ?? to.y) });
        return true;
      case 'branche': { // its arm raised and slapped down on its foe (Adrien 25/12; render/branchslap.ts): splinters where it lands
        const way = to.clone().sub(from).setY(0).normalize();
        LUNGES.set(e.id, { x: way.x, z: way.z, t: 0 });
        this.lobs.push({ ammo: 'gifle', from: to.clone(), to: to.clone(), age: 0, flight: SLAP_HIT, arc: 0, chem: false, spill: 0, solid: new Group() });
        return true;
      }
      case 'protecteur': { // its spire drawn back and thrown at its foe (render/branchslap.ts treeShot): a volley of wooden thorns leaves its boughs, stuck in the foe a moment
        const way = to.clone().sub(from).setY(0).normalize();
        LUNGES.set(e.id, { x: way.x, z: way.z, t: 0 });
        for (let k = 0; k < 5; k++) {
          const th = new Mesh(this.thornGeo, this.thornMat);
          th.scale.setScalar(1 + Math.random() * 0.4);
          this.lobs.push({ ammo: 'epine', from: from.clone().add(rnd(0.35)), to: to.clone().add(rnd(0.25)).setY(to.y + Math.random() * 0.3), age: -SHOT_HIT - k * 0.05, flight: Math.max(0.25, dist * 0.06), arc: Math.max(0.3, dist * 0.08), chem: false, spill: 0, solid: th });
        }
        return true;
      }
      case 'furieux': {
        // A branch reaching down from its trunk into the ground (render/units.ts, with its lean), a liana burrowing under
        // the ground from there to the foe, then winding up round it out of the ground under it, a flier too (the user, 09/12).
        const start = from.clone().lerp(to, Math.min(0.9, (e.radius / FP + 0.3) / Math.max(0.1, dist)));
        const way = to.clone().sub(from).setY(0).normalize();
        LUNGES.set(e.id, { x: way.x, z: way.z, t: 0 });
        this.burrows.push({ from: start.setY(0), to: to.clone().setY(0), age: -BRANCH_S, flight: Math.max(0.3, dist * 0.05), mark: 0, top: to.y });
        return true;
      }
    }
    return false;
  }

  /**
   * The Furieux's lianas (the user, 09/12): three, out of the ground round `at`, each winding up `high` round it,
   * closing in as it climbs; thick at the ground, thin at the tip. Gnarled and thorny like its branch (the user,
   * 09/12): no two alike, each off its spiral a new way at every point, swollen at a few knots, small thorns all along.
   */
  private lianas(at: Vector3, high: number): Group {
    const g = new Group();
    g.position.copy(at);
    const j = (a: number) => (Math.random() - 0.5) * a;
    for (let n = 0; n < 3; n++) {
      const a0 = (n * Math.PI * 2) / 3 + Math.random() * 0.5;
      const turns = 1.2 + Math.random() * 0.6;
      const pts: Vector3[] = [];
      for (let k = 0, a = a0; k <= 11; k++) {
        const u = k / 11;
        if (k) a += (turns * Math.PI * 2 / 11) * (0.6 + Math.random() * 0.8);
        const r = (0.6 - 0.32 * u) * (0.8 + Math.random() * 0.4);
        pts.push(new Vector3(Math.cos(a) * r, -0.15 + u * high + (k && k < 11 ? j(0.18) : 0), Math.sin(a) * r));
      }
      const knots = [0.15 + Math.random() * 0.15, 0.45 + Math.random() * 0.15, 0.72 + Math.random() * 0.15];
      const geo = vineGeometry(pts, 0.085, 0.025, 48, 6, knots);
      const m = new Mesh(geo, this.vineMat);
      m.castShadow = true;
      m.userData.noPick = true;
      vineGrow(geo, 0);
      // its thorns, out from its side, shown as it grows past them (see the vines' step)
      const path = (geo.userData.vine as { path: Curve<Vector3> }).path;
      for (let t = 0; t < 10; t++) {
        const u = 0.06 + (t + Math.random() * 0.8) * (0.9 / 10);
        const p = path.getPointAt(u);
        const tan = path.getTangentAt(u);
        const out = new Vector3(j(2), j(2), j(2)).cross(tan).normalize();
        const th = new Mesh(this.spikeGeo, this.vineMat);
        th.position.copy(p).addScaledVector(out, (0.085 + (0.025 - 0.085) * u) * 0.8);
        th.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), out.addScaledVector(tan, 0.35).normalize());
        th.scale.setScalar(1 - 0.5 * u);
        th.userData.u = u;
        th.visible = false;
        m.add(th);
      }
      g.add(m);
    }
    this.scene.add(g);
    return g;
  }

  /**
   * Where a melee blow from `from` lands on what it strikes (s.to): the first point of its model met by a level ray from
   * the striker's side, at the height a blow reaches (a building's wall low down, a unit's body half way up, no higher
   * than the claws' fall on a big one on the ground), with the surface's facing and the size of the target. Its
   * centre's edge toward the striker when no surface is met.
   */
  private struck(s: Shot, from: Vector3, to: Vector3, world?: World): { at: Vector3; n: Vector3; size: number; building: boolean } | undefined {
    const t = s.to !== undefined ? world?.entities.get(s.to) : undefined;
    const c = this.at(s.x2, s.y2, s.air2 ? this.air(s.x2, s.y2) : 0);
    const dir = c.clone().sub(from).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const R = t ? t.radius / FP : 0.5;
    const tall = Math.max(0.4, ((t && this.top(t.id)) ?? c.y + 1) - c.y);
    const building = t?.def.kind === 'building';
    const y = c.y + (building ? Math.min(0.8, tall * 0.4) : s.air2 ? tall * 0.55 : Math.min(0.65, tall * 0.55));
    const size = building ? 0.55 : Math.min(0.55, Math.max(0.22, tall * 0.4));
    this.ray.set(c.clone().addScaledVector(dir, -(R + 1.5)).setY(y), dir);
    this.ray.far = R + 1.6;
    // its view alone (scaffolding included), not the whole scene and its ground
    const root = s.to !== undefined ? viewOf(this.model(s.to), this.scene) : undefined;
    for (const h of root ? this.ray.intersectObject(root, true) : []) {
      // not what of it stands out beyond its radius, nor effects, marks or rings
      if (!(h.object instanceof Mesh) || h.object instanceof InstancedMesh || !(h.object.material instanceof MeshStandardMaterial) || !h.face) continue;
      if (Math.hypot(h.point.x - c.x, h.point.z - c.z) > R + 0.1) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).setY(0);
      this.ray.far = Infinity;
      return { at: h.point.clone(), n: n.lengthSq() > 0.01 ? n.normalize() : dir.clone().negate(), size, building };
    }
    this.ray.far = Infinity;
    return t || !to ? { at: c.clone().addScaledVector(dir, -R * 0.9).setY(y), n: dir.clone().negate(), size, building } : undefined;
  }

  /** Three claw marks of light on a surface at `at` facing `n`, `size` long: curved strokes raked down and across one
   * after the other, thin at both ends, gone in a moment. */
  private claws(at: Vector3, n: Vector3, size: number): void {
    const side = new Vector3(-n.z, 0, n.x);
    const out = at.clone().addScaledVector(n, 0.04);
    const W = [0.35, 0.8, 1, 0.75, 0.3];
    for (const k of [-1, 0, 1]) {
      this.later.push({ t: (k + 1) * 0.035, fn: () => {
        // a bowed stroke from high on one side down to the other, each claw a little lower than the one before
        const p = (u: number) => out.clone()
          .addScaledVector(side, (k * 0.22 + (u - 0.5) * 0.55) * size)
          .add(new Vector3(0, (0.5 - u) * size - k * 0.06 * size + Math.sin(u * Math.PI) * 0.12 * size, 0));
        for (let i = 0; i < W.length; i++) {
          const a = p(i / W.length), b = p((i + 1) / W.length);
          this.streaks.spawn(CYAN, a, b, 0, 0.24, 0, 0.07 * W[i] * size * 1.6, 0.9);
          this.streaks.spawn(0xffffff, a, b, 0, 0.18, 0, 0.026 * W[i] * size * 1.6, 1);
        }
      } });
    }
  }

  /** A claw's hit on a unit: a small puff at the point struck and a few shards thrown back off it, over in 0.3 s. */
  private clawHit(at: Vector3, n: Vector3, size: number): void {
    const out = at.clone().addScaledVector(n, 0.05);
    this.spawn(this.tex.smoke, 0xcfe8f0, out, n.clone().multiplyScalar(0.25).setY(0.2), 0.3, size * 0.35, size * 0.9, 0.55, 0, false);
    this.spawn(this.tex.glow, CYAN, out, new Vector3(), 0.12, size * 0.8, size * 0.3, 0.9, 0, true);
    for (let i = 0; i < 6; i++) {
      const to = out.clone().addScaledVector(n, size * (0.4 + Math.random() * 0.5)).add(rnd(size * 0.6));
      this.streaks.spawn(i % 3 ? CYAN : 0xffffff, out, to, 0.12 + Math.random() * 0.06, 0.08, size * 0.35, 0.035, 1, size * 0.2);
    }
  }

  private isShot(type: string, s: Shot, from: Vector3, to: Vector3, world?: World): boolean {
    if (s.kind === 'heal') return false;
    const building = (DEFS[type] as { kind?: string } | undefined)?.kind === 'building';
    const top = building && s.id !== undefined ? this.top(s.id) : undefined;
    const muzzle = top !== undefined ? from.clone().setY(top + 0.1) : from;
    const dist = muzzle.distanceTo(to);
    if (s.kind === 'melee') {
      if (type === 'assassin') {
        // Two crossing slashes of white light.
        for (const k of [-1, 1]) this.streaks.spawn(0xe8f8ff, to.clone().add(new Vector3(-0.35, 0.35 * k, 0.2 * k)), to.clone().add(new Vector3(0.35, -0.35 * k, -0.2 * k)), 0.06, 0.12, 0.8, 0.07, 1);
      } else if (type === 'moissonneur') {
        // Proposal (07/12, « attaques manquantes »): the reaper's blade of light swept through the foe, a curved cut,
        // and a few pale shards of glass thrown off it.
        const dir = to.clone().sub(from).setY(0).normalize();
        const side = new Vector3(-dir.z, 0, dir.x);
        // Narrower (the user 07/12: « l'arc est trop large »): it spans the foe, not much past it.
        const a0 = -Math.PI * 0.3;
        let p = to.clone().addScaledVector(side, Math.sin(a0) * 0.45).addScaledVector(dir, Math.cos(a0) * 0.25 - 0.1).setY(to.y + 0.3 - Math.sin(a0) * 0.25);
        for (let k = 1; k <= 9; k++) {
          const a = (k / 9 - 0.5) * Math.PI * 0.6;
          const q = to.clone().addScaledVector(side, Math.sin(a) * 0.45).addScaledVector(dir, Math.cos(a) * 0.25 - 0.1).setY(to.y + 0.3 - Math.sin(a) * 0.25);
          this.streaks.spawn(CYAN, p, q, 0, 0.32, 0, 0.16, 0.5);
          this.streaks.spawn(0xffffff, p, q, 0, 0.26, 0, 0.06, 1);
          p = q;
        }
        for (let i = 0; i < 9; i++) this.spawn(this.tex.smoke, 0xcfe8f0, to.clone().add(rnd(0.1)), rnd(1.6).addScaledVector(dir, 1.2).setY(1.4 + Math.random()), 0.7, 0.09, 0.07, 1, 9, false);
      } else if (type === 'creature') {
        // On a building, three claw marks raked across its face where the blow lands (point 578: they stood over its
        // centre, in the air above its wall). On a unit no mark on its body (the user 23/12: « cela ne vaut que pour les
        // bâtiments »): a small burst where it is hit, the claws' own trails (units.ts clawTrails) showing the blow.
        const hit = this.inView(to.x, to.z) ? this.struck(s, from, to, world) : undefined;
        if (hit) hit.building ? this.claws(hit.at, hit.n, hit.size) : this.clawHit(hit.at, hit.n, hit.size);
      } else {
        // A bite: a burst of cyan sparks.
        for (let i = 0; i < 8; i++) this.spawn(this.tex.glow, i % 2 ? CYAN : 0xffffff, to.clone(), rnd(2.5).setY(1 + Math.random() * 1.5), 0.3, 0.11, 0.02, 1, 9, true);
      }
      return true;
    }
    this.flash(muzzle, CYAN, building ? 1.4 : 1);
    const flight = Math.min(0.3, Math.max(0.06, dist / 30));
    switch (type) {
      case 'archer':
      case 'chimere': // a thin ray of light, instant, fading
        this.streaks.spawn(CYAN, muzzle, to, 0, 0.22, 0, 0.08, 1);
        this.streaks.spawn(0xffffff, muzzle, to, 0, 0.1, 0, 0.03, 1);
        this.hits.push({ at: to, color: CYAN, left: 0 });
        return true;
      case 'druide': // a psychic orb, violet and cyan, on a low arc
        this.lobs.push({ ammo: 'orbepsy', from: muzzle.clone(), to: to.clone(), age: 0, flight: Math.max(0.25, dist * 0.08), arc: Math.max(0.2, dist * 0.08), chem: false, spill: 0 });
        return true;
      case 'discobole': // a spinning disc, flat and fast
        this.lobs.push({ ammo: 'disque', from: muzzle.clone(), to: to.clone(), age: 0, flight: Math.max(0.15, dist * 0.05), arc: 0.15, chem: false, spill: 0 });
        return true;
      case 'baliste': { // its gathered shot let go (backlog 414, the user 23/12: « que le projectile parte en ligne droite du
        // canon et soit plus brillant »): out of its barrel's mouth, a flash there, a bright bolt of plasma flying
        // straight, a white core in a blue sheath, and its splash where it strikes
        const mouth = (s.id !== undefined && this.balisteMouth(s.id)) || muzzle;
        const d = mouth.distanceTo(to);
        const flight = Math.max(0.12, d * 0.035);
        this.flash(mouth, 0xbfe8ff, 1.1);
        for (const [c, w] of [[0x6ac8ff, 0.2], [0xffffff, 0.08]] as const) this.streaks.spawn(c, mouth, to, flight, 0.1, 1.1, w, 1);
        this.lobs.push({ ammo: 'plasma', from: mouth.clone(), to: to.clone(), age: 0, flight, arc: 0, chem: false, spill: 0 });
        return true;
      }
      case 'pylonesanglant': { // a crimson beam from the sky on the target, a pillar of light
        // First a pulse up the tower's own red ray (Fable's model), then the strike falls on the target.
        this.streaks.spawn(0xff2a4a, muzzle, muzzle.clone().setY(muzzle.y + 7), 0, 0.3, 0, 0.12, 1);
        const sky = to.clone().setY(to.y + 9);
        this.streaks.spawn(0xff2a4a, sky, to, 0, 0.45, 0, 0.35, 1);
        this.streaks.spawn(0xffe0e8, sky, to, 0, 0.25, 0, 0.1, 1);
        this.ring(to.clone().setY(to.y - 0.4), 0xff3050, 1.2, 0.6);
        this.explosion(to, 0.8);
        return true;
      }
      case 'dragon': // twin bolts
        for (const k of [-0.12, 0.12]) this.streaks.spawn(CYAN, muzzle.clone().add(new Vector3(k, 0, -k)), to.clone().add(new Vector3(k, 0, -k)), flight, 0.05, 1, 0.12, 1);
        this.hits.push({ at: to, color: CYAN, left: flight });
        return true;
      case 'behemoth': // a heavy bolt of plasma and a shockwave
        this.streaks.spawn(0x8ad8ff, muzzle, to, flight * 1.4, 0.08, 1.6, 0.26, 1);
        this.hits.push({ at: to, color: CYAN, left: flight * 1.4 });
        this.ring(to.clone(), CYAN, 1, 0.5);
        return true;
      case 'orbe':
      case 'orbemob': // the Orbe on the move fires as the tower does (proposal, 07/12)
      case 'recepteurarme': // a bolt of plasma from the tower's top
        this.streaks.spawn(type === 'orbe' || type === 'orbemob' ? 0xd89cff : CYAN, muzzle, to, flight, 0.06, 1.3, 0.18, 1);
        this.hits.push({ at: to, color: type === 'orbe' || type === 'orbemob' ? 0xd89cff : CYAN, left: flight });
        return true;
    }
    return false;
  }

  /** Keeps treeMorph up to date for e; true while its Branche morphs or its Protecteur is still opening. */
  private treeMorphs(e: Entity): boolean {
    const at = this.treeMorph.get(e.id);
    if (e.type === 'branche' && e.queue[0] === 'protecteur' && e.buildLeft === 0) this.treeMorph.set(e.id, -1);
    // the tree already whole (units.ts treeMorph draws it over the morph): only the end of its opening is left, the motes thinning out and the wave
    else if (at === -1 && e.type === 'protecteur') this.treeMorph.set(e.id, performance.now() / 1000 - TREE_DONE * BLOOM_S);
    else if (at !== undefined && (at === -1 || performance.now() / 1000 - at > BLOOM_S + 0.5)) {
      this.treeMorph.delete(e.id);
      this.treeMorph.delete(-e.id); // its wave, done
      this.treeEase.delete(e.id);
    }
    return this.treeMorph.has(e.id);
  }

  /**
   * The Branche d'Yggdrasill becoming the Yggdrasill protecteur (the user 05/12; render/units.ts swell and bloom do the
   * tree). Through the sim's morph, gold and green motes rise from the ground round it and wind up into its boughs, more
   * and more as it ends; once done, more of them as the new tree opens, climbing it, then a soft wave of light running
   * out over the ground as its foliage is out. No flash and no burst: every rate and glow eases (the user: "sans accoups").
   */
  private treeMotes(e: Entity, foot: Vector3, r: number, t: number, dt: number, chance: (rate: number) => boolean): void {
    const at = this.treeMorph.get(e.id)!;
    const top = this.top(e.id);
    const height = top !== undefined ? Math.max(1.5, top - foot.y) : 4;
    const color = () => (Math.random() < 0.6 ? 0xffd25a : 0x8cff6a);
    const rise = (n: number, speed: number, size: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = r * (0.6 + Math.random() * 0.9);
        const p = foot.clone().add(new Vector3(Math.cos(a) * d, 0.1, Math.sin(a) * d));
        // Inwards and up, turning round the trunk: they wind into the boughs.
        const v = new Vector3(-Math.sin(a) * 0.9 - Math.cos(a) * 0.35, speed * (0.7 + Math.random() * 0.6), Math.cos(a) * 0.9 - Math.sin(a) * 0.35);
        this.spawn(this.tex.glow, color(), p, v, (height / speed) * (0.5 + Math.random() * 0.4), size, size * 0.3, 0.9, -0.15, true);
      }
    };
    const S = MathUtils.smootherstep;
    if (at === -1) {
      // Eased in, not raw: a morph started or cancelled never jumps (the user 05/12: "sans accoups").
      const raw = Math.min(1, Math.max(0, 1 - e.trainLeft / ticks((DEFS.protecteur as { buildTime: number }).buildTime)));
      const was = this.treeEase.get(e.id) ?? 0;
      const p = was + (raw - was) * (1 - Math.exp(-dt * 1.5));
      this.treeEase.set(e.id, p);
      if (chance(2 + 14 * p * p)) rise(1, 1.2 + p, 0.16 + 0.06 * p);
      // Its sap waking: a warm glow at its foot, growing towards the end.
      this.hold(this.tex.glow, 0xffc040, foot.clone().setY(foot.y + 0.3), r * (1 + p), 0.25 * S(p, 0.6, 1), dt, true);
      return;
    }
    this.treeEase.delete(e.id);
    const k = (t - at) / BLOOM_S;
    // The motes go on from where the morph left them, swell as the new tree rises, and die away as its leaves are out.
    const bump = Math.sin(Math.PI * S(k, 0, 0.6));
    if (chance((16 + 12 * bump) * (1 - S(k, 0.5, 0.95)))) rise(1, 2.2, 0.22);
    this.hold(this.tex.glow, 0xffc040, foot.clone().setY(foot.y + 0.3), r * 2, 0.25 * (1 - S(k, TREE_DONE, TREE_DONE + 0.3)), dt, true);
    // The foliage out: a soft wave of light running over the ground.
    if (k >= 0.7 && !this.treeMorph.has(-e.id)) {
      this.treeMorph.set(-e.id, 1);
      // Sparse and faint where it starts, past the tree's foot: it must not light up as a ring at once.
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        const out = new Vector3(Math.cos(a), 0, Math.sin(a));
        const p = foot.clone().addScaledVector(out, r * 1.3).setY(foot.y + 0.12);
        this.spawn(this.tex.glow, i % 3 ? 0xffd25a : 0x8cff6a, p, out.clone().multiplyScalar(3).setY(0.05), 1.3, 0.3, 0.45, 0.35, 0, true);
      }
    }
  }

  /**
   * Thor's hammer striking (the user, 03/12): a bolt from the sky onto the foe (two under his Courroux), gold sparks.
   * The ground's part comes as the hammer's head meets it (thorImpact).
   */
  /**
   * Osiris's blow (the user 16/12: « une animation, comme un jet de fumée [très] concentré venant des accessoires et se
   * dirigeant vers la cible »; on v3: « Il faut que le jet de vapeur ressemble davantage au laser lourd qu'on a pas
   * retenu pour les Z »; on v4: « C'était la piste à Thresh réservée exclue »; on v6: « le jet doit venir des deux
   * accessoires. L'animation d'impact doit être une explosion comme sur la référence de Thresh et pas un simple cercle
   * au sol »): the Laser lourd's track A « Faisceau Thresh », kept aside 13/12 for a future spell, this one. Two
   * streams of painted mist drawn out to a point, one from the head of his crook, one from his flail's, streaming fast
   * to his foe, a white-hot heart in each and a haze round it (the way Frigg's Soumission is drawn, godfx Tethers), in
   * his green, following his fists as he thrusts them (his clip's blow, render/units.ts CLIP_IMPACT). Where they meet
   * his foe it blows up: a shock ring opening over the ground, a dark green blast of smoke thrown out round him, a
   * crescent of light running round his body, sand and green crackles flung off; under him the ring of Thresh's
   * reference, its rim thin and sharp, its inside darkened, bands of light turning in it. No balls of light.
   */
  private osirisJet(id: number, from0: Vector3, to: Vector3): void {
    const HOLD = 0.45; // (s) how long it holds, then it fades out within a tenth of a second
    const STEP = 1 / 90; // (s) asked for each frame while it holds (Tethers.put)
    for (let t = 0; t < HOLD; t += STEP)
      this.later.push({
        t,
        fn: () => {
          for (const [k, near] of OSIRIS_HEADS.entries())
            this.tethers.put(`osiris${id}_${k}`, this.skin(id, 'osiris_accessoires', near) ?? from0, to, OSIRIS_GLOW, 0.9, 1, true, 0.08);
        },
      });
    const ground = to.clone().setY(heightAt(this.map, to.x, to.z) + 0.06);
    this.later.push({
      t: 0.18,
      fn: () => {
        this.groundFx.burst('ering', ground, 4.6, OSIRIS_GLOW, 0.45, 0.85);
        this.groundFx.burst('bind', ground, 3.2, OSIRIS_GLOW, HOLD + 0.5, 0.95);
        this.groundFx.burst('crescent', to.clone().setY(ground.y + 0.7), 1.9, 0xc8ffe0, 0.55, 1);
        this.matterBlow('osiris', from0, to);
        // the blast: dark green smoke thrown out low all round, a little rising off the middle (plain blending, matter)
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
          const out = new Vector3(Math.cos(a), 0, Math.sin(a));
          this.spawn(this.tex.smoke, i % 3 ? 0x1e4a34 : 0x2a8a5c, ground.clone().addScaledVector(out, 0.3).setY(ground.y + 0.25), out.multiplyScalar(3.2 + Math.random() * 1.4).setY(0.4 + Math.random() * 0.5), 0.6 + Math.random() * 0.2, 0.5, 2, 0.85, 0, false);
        }
        for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0x1e4a34, to.clone().add(rnd(0.3)), rnd(0.8).setY(1.6 + Math.random() * 1.2), 0.7 + Math.random() * 0.3, 0.5, 1.6, 0.6, 0, false);
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2;
          this.bolt(to, to.clone().add(new Vector3(Math.cos(a), 0.2 + Math.random() * 0.9, Math.sin(a)).multiplyScalar(0.5 + Math.random() * 0.4)), OSIRIS_GLOW, 0.04, 0.18 + Math.random() * 0.08, 0.08);
        }
      },
    });
  }

  /**
   * Proposal stage (07/12, « attaques manquantes »): a blow that had only the generic flash and sparks (a Dieux
   * fighter's gold ones, a Human's white ones), or a round landing with nothing of its own, each in its own matter: real grains thrown and falling (smoke sprites, not additive), sparks as
   * short streaks dropping under their weight, dust low along the ground. `from`: the striker, `to`: where it lands.
   */
  private matterBlow(type: string, from: Vector3, to: Vector3, id?: number): void {
    const ground = to.clone().setY(heightAt(this.map, to.x, to.z) + 0.05);
    const dir = to.clone().sub(from).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const side = new Vector3(-dir.z, 0, dir.x);
    // Dust kicked out low round the foot of the blow, `n` puffs of `color`, `out` how far they run.
    const dust = (color: number, n: number, out: number, size = 0.3) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = new Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(dir, 0.6).multiplyScalar(out * (0.6 + Math.random() * 0.6));
        this.spawn(this.tex.smoke, color, ground.clone().add(rnd(0.15).setY(0.05)), v.setY(0.25 + Math.random() * 0.4), 0.8 + Math.random() * 0.4, size, size * 3, 0.55, 0, false);
      }
    };
    // Grains of matter thrown up and falling back.
    const grains = (color: number, n: number, up: number, size = 0.07, gravity = 9) => {
      for (let i = 0; i < n; i++) this.spawn(this.tex.smoke, color, to.clone().add(rnd(0.12)), rnd(1.6).addScaledVector(dir, 1.2).setY(up * (0.6 + Math.random() * 0.6)), 0.6 + Math.random() * 0.3, size, size * 0.8, 1, gravity, false);
    };
    // Sparks: short bright streaks flying out along `aim`, dropping as they go.
    const sparks = (color: number, n: number, aim: Vector3, speed: number) => {
      for (let i = 0; i < n; i++) {
        const end = to.clone().add(aim.clone().multiplyScalar(speed * (0.5 + Math.random() * 0.7)).add(rnd(0.5 * speed)));
        end.y = Math.max(end.y, ground.y + 0.05);
        this.streaks.spawn(i % 3 ? color : 0xffffff, to.clone(), end, 0.18 + Math.random() * 0.14, 0.04, 0.22, 0.025, 1, 0.25 + Math.random() * 0.3);
      }
    };
    switch (type) {
      case 'athena': {
        // Her spear driven into the ground (render/units.ts STRIKES.athena): as its point strikes, ATHENA_IMPACT after
        // the hit, a cyan shock opens on the ground there, sparks fly up out of it, shards of cyan crystal and grit
        // thrown up fall back (the user 16/12: « Qu'un impact magique cyan intervienne au moment de l'impact »).
        this.later.push({
          t: ATHENA_IMPACT,
          fn: () => {
            const tip = id === undefined ? undefined : this.hand(id, 0, 0, 0, 0);
            const at = tip ? tip.setY(heightAt(this.map, tip.x, tip.z) + 0.06) : ground;
            this.groundFx.burst('shock', at, 3.4, ATHENA_CYAN, 0.8);
            this.groundFx.burst('shock', at, 2, 0xb8fbff, 0.45, 0.7);
            for (let i = 0; i < 12; i++) {
              const a = Math.random() * Math.PI * 2;
              const end = at.clone().add(new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.5 + Math.random() * 0.8).setY(0.5 + Math.random() * 1.1));
              this.streaks.spawn(i % 3 ? ATHENA_CYAN : 0xffffff, at.clone(), end, 0.16 + Math.random() * 0.12, 0.04, 0.25, 0.025, 1, 0.2);
            }
            for (let i = 0; i < 22; i++) {
              const a = Math.random() * Math.PI * 2;
              const v = 1 + Math.random() * 1.8;
              const crystal = i % 2 === 0;
              this.chips.spawn(at.clone().add(rnd(0.12)).setY(at.y + 0.05), new Vector3(Math.cos(a) * v, 2.2 + Math.random() * 2.4, Math.sin(a) * v), 0.9 + Math.random() * 0.5, crystal ? 0.05 + Math.random() * 0.05 : 0.04 + Math.random() * 0.04, crystal ? (i % 4 ? 0x5ee6ff : 0xc8f8ff) : 0x6a5c4a, 10, crystal ? 0.35 : 0.6, at.y - 0.03);
            }
          },
        });
        return;
      }
      case 'odin': {
        // A spear's thrust: the gleam of its point running in along the line of the blow, sparks driven on past it.
        const c = 0xc8d4ff;
        this.streaks.spawn(c, to.clone().addScaledVector(dir, -1.1), to.clone().addScaledVector(dir, 0.35), 0.08, 0.1, 0.9, 0.06, 1);
        this.streaks.spawn(0xffffff, to.clone().addScaledVector(dir, -0.7), to.clone().addScaledVector(dir, 0.3), 0.08, 0.08, 0.5, 0.025, 1);
        sparks(c, 9, dir.clone().setY(0.35), 1.1);
        dust(0xb89a70, 6, 1.2, 0.25);
        return;
      }
      case 'frigg': {
        // Where her beam blows up on her foe (her strike, case 'frigg'): violet sparks flung all round.
        sparks(0xc890ff, 12, new Vector3(0, 0.6, 0), 1.6);
        return;
      }
      case 'osiris': {
        // Where his rays blow up on his foe (osirisJet): sand burst up and out, green sparks flung all round.
        sparks(0x8affb0, 12, new Vector3(0, 0.6, 0), 1.6);
        grains(0xd8c08a, 22, 3.2);
        dust(0xc8a870, 10, 1.6);
        return;
      }
      case 'esprit': {
        // A spirit's touch: pale dust lifted in a short swirl, light grains drifting down.
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const r = new Vector3(Math.cos(a), 0, Math.sin(a));
          this.spawn(this.tex.smoke, 0xe8e2cc, ground.clone().addScaledVector(r, 0.25), r.clone().multiplyScalar(0.9).addScaledVector(new Vector3(-r.z, 0, r.x), 1.2).setY(0.5), 1, 0.25, 0.7, 0.7, 0, false);
        }
        grains(0xfff2c8, 12, 1.6, 0.07, 2);
        return;
      }
      case 'immortel': {
        // Bandaged fists: sand shaken out of the wrappings, a few shreds of linen flying and floating down.
        dust(0xcdb88a, 8, 1.3);
        for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0xe6dcc0, to.clone().add(rnd(0.15)), rnd(1.2).addScaledVector(dir, 1.5).setY(1.2 + Math.random()), 1.2, 0.12, 0.1, 1, 2.5, false);
        return;
      }
      case 'nain': {
        // Steel on the foe like on the anvil: a fan of forge sparks, orange, falling.
        sparks(0xffa040, 16, dir.clone().setY(0.9), 1.4);
        this.flash(to, 0xffb060, 0.6);
        return;
      }
      case 'minotaure': {
        // The double axe bites the ground through the foe: earth and clods thrown up, dust rolling out.
        grains(0x5a4630, 18, 3.6, 0.12);
        dust(0xb89a70, 16, 2.4, 0.42);
        sparks(0xfff0c8, 4, dir.clone().setY(0.6), 1);
        return;
      }
      case 'golem': {
        // A stone fist come down on the foe: grit and chips of its own stone thrown up, dust rolling out low.
        grains(0x6e6a62, 14, 2.8, 0.1);
        dust(0x9a9388, 12, 1.8, 0.38);
        return;
      }
      case 'serf': {
        // A tool's knock: a little dust, a few chips of grit, a spark off the iron.
        dust(0xb89a70, 5, 1, 0.22);
        grains(0x6a5a48, 6, 2.2, 0.06);
        sparks(0xfff0d0, 3, dir.clone().setY(0.6), 0.7);
        return;
      }
      case 'cadavre': {
        // A dead fist: grave earth shaken off it, dark and heavy, falling at once.
        dust(0x6a6050, 7, 1.1, 0.28);
        grains(0x3a3428, 9, 1.8, 0.08);
        return;
      }
      case 'legionnaire': {
        // The saw biting: a fan of hot sparks thrown out to the side of the blade, and grit.
        sparks(0xffb050, 14, side.clone().addScaledVector(dir, 0.4).setY(0.5), 1.3);
        grains(0x8a8070, 5, 1.6, 0.05);
        return;
      }
      case 'allosaure': {
        // The jaws snapping shut on the foe: dust kicked up, clods torn off the ground.
        dust(0xb89a70, 8, 1.6, 0.35);
        grains(0x5a4630, 8, 2.6, 0.09);
        return;
      }
      case 'ankylosaure': {
        // The tail club on the ground: dust rolling out all round, clods thrown high. A burst of dust where the club
        // meets the foe too, full-sized on the very frame of the contact (the user 07/12: the impact came too late).
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const out = new Vector3(Math.cos(a), 0, Math.sin(a));
          this.spawn(this.tex.smoke, 0xb89a70, ground.clone().addScaledVector(out, 0.4), out.clone().multiplyScalar(2.4).setY(0.4), 0.9, 0.6, 1.2, 0.55, 0, false);
        }
        for (let i = 0; i < 7; i++) this.spawn(this.tex.smoke, 0xc8ab80, to.clone().add(rnd(0.2)), rnd(1.4).addScaledVector(dir, 1.6).setY(0.3), 0.5, 0.55, 1.0, 0.6, 0, false);
        grains(0x5a4630, 12, 3.4, 0.11);
        return;
      }
      case 'carreau': {
        // The Plésiosaure's bolt striking: dust and grit thrown back off it.
        dust(0xb89a70, 6, 1.2, 0.28);
        grains(0x6a5a48, 6, 2.2, 0.06);
        return;
      }
      case 'seth': {
        // The fork going home (the user 09/12: « un peu d'éclair et de halo sur le point d'impact »): a few short
        // jagged arcs, red and white, crackling out of the point it strikes, a second crackle just after, and a small
        // dark red ring opening on the ground under it; sand thrown off it. No glow: the arcs and the ring only.
        const crackle = (n: number, life: number) => {
          for (let k = 0; k < n; k++) {
            const out = rnd(1).normalize();
            this.bolt(to, to.clone().addScaledVector(out, 0.4 + Math.random() * 0.4), k % 2 ? 0xff3a20 : 0xc01810, 0.05, life, 0.12);
          }
        };
        crackle(2 + Math.floor(Math.random() * 3), 0.18);
        this.later.push({ t: 0.08, fn: () => crackle(2, 0.15) });
        this.groundFx.burst('ering', ground, 1.3, 0xa01408, 0.45, 1);
        grains(0xd8b880, 8, 1.8);
        return;
      }
    }
  }

  private slam(to: Vector3, bolts: number): void {
    for (let k = 0; k < bolts; k++) this.bolt(to.clone().add(rnd(0.3)).setY(to.y + 5), to, 0xfff0a0, 0.14, 0.25, 0.35);
    this.flash(to, GOLD, 2);
    for (let i = 0; i < 12; i++) this.spawn(this.tex.glow, i % 2 ? GOLD : 0xffffff, to.clone(), rnd(3).setY(1 + Math.random() * 2), 0.35, 0.13, 0.02, 1, 9, true);
  }

  /**
   * Thor's hammer head meeting the ground (world, render/units.ts hammer, as posed), v5 (the user 05/12, after a
   * reference: intense but brief): a white-blue flash and a jagged ring of electricity opening on the ground
   * (thorhammer.ts strike; v6: a glow and an echo round it; v7: further, some 1.1 s), three to five short arcs running out
   * along it, a few bright points falling; dust and clods thrown up, the ground itself shaking and cracking (terrain.ts groundQuakes), and the
   * view shaken a moment when it is on screen (main.ts).
   */
  thorImpact(at: Vector3): void {
    const ground = at.clone().setY(heightAt(this.map, at.x, at.z) + 0.06);
    // Above the ground's own wave (terrain.ts quakeLift lifts it up to some 0.3 under the blow), not buried in it.
    this.hammerFlares.strike(ground.clone().setY(ground.y + 0.4), 9.5);
    for (let k = 3 + Math.floor(Math.random() * 3); k > 0; k--) {
      const a = Math.random() * Math.PI * 2;
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      const end = ground.clone().addScaledVector(out, 1.4 + Math.random() * 0.8);
      end.y = heightAt(this.map, end.x, end.z) + 0.1;
      this.bolt(ground.clone().addScaledVector(out, 0.3).setY(ground.y + 0.1), end, 0x8cc4ff, 0.06, 0.2, 0.12);
    }
    for (let i = 0; i < 6; i++) this.spawn(this.tex.glow, i % 2 ? 0xffffff : 0x9ccfff, ground.clone().setY(ground.y + 0.3), rnd(1.6).setY(2 + Math.random() * 1.5), 0.4 + Math.random() * 0.08, 0.08, 0, 1, 9, true);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      this.spawn(this.tex.smoke, 0xb89a70, ground.clone().addScaledVector(out, 0.5), out.clone().multiplyScalar(2.2).setY(0.5), 0.9, 0.35, 1.1, 0.55, 0, false);
      // Clods of earth thrown up and falling back.
      if (i % 2) this.spawn(this.tex.smoke, 0x5a4630, ground.clone().addScaledVector(out, 0.3), out.clone().multiplyScalar(0.6).setY(2.5 + Math.random() * 1.5), 0.7, 0.09, 0, 1, 9, false);
    }
    // Courroux de Thor (the user 06/12: « il faudrait rajouter une explosion d'électricité au moment de l'impact »):
    // the charged blow bursts in electricity as the hammer lands: rings of it opening wide, one after the other, arcs
    // running far out along the ground and leaping up, a hard flash, a shower of sparks.
    if (this.courroux > 0) {
      this.courroux = 0;
      this.whiteHot = 1.7;
      const up = ground.clone().setY(ground.y + 0.1);
      for (const [t, size, a] of [[0, 5, 1], [0.12, 8, 1], [0.26, 11, 0.9], [0.5, 9, 0.7], [0.8, 7, 0.5]]) this.later.push({ t, fn: () => this.groundFx.burst('ering', up, size, ZEUS.ring, 0.7, a) });
      // The burst itself, at the point of impact: a hard flash, a short thick column of blue-white light, a glare.
      this.flash(ground.clone().setY(ground.y + 0.5), 0xbfe0ff, 5);
      this.shafts.add(up, 0.9, 0.35, 4.5, 0.7, 0x4a8cff, 0xeaf4ff, 1.4);
      this.spawn(this.tex.glow, 0xdcecff, ground.clone().setY(ground.y + 0.6), new Vector3(), 0.6, 2.5, 6.5, 1, 0, true);
      // Its arcs last (run 2: « à peine perceptibles »): redrawn again and again for a second and a half, running
      // far out along the ground and leaping up, thick.
      const arcs = () => {
        for (let k = 0; k < 10; k++) {
          const a = Math.random() * 6.2832;
          const out = new Vector3(Math.cos(a), 0, Math.sin(a));
          const end = ground.clone().addScaledVector(out, 2.4 + Math.random() * 2.4);
          end.y = heightAt(this.map, end.x, end.z) + 0.12;
          this.bolt(up.clone().addScaledVector(out, 0.4), end, k % 3 ? 0x8cc4ff : 0xffffff, 0.13, 0.26, 0.32);
          if (k % 2) this.bolt(up, up.clone().addScaledVector(out, 1.3).setY(up.y + 1.8 + Math.random() * 2), 0xcfe4ff, 0.1, 0.24, 0.3);
        }
      };
      for (let i = 0; i < 8; i++) this.later.push({ t: i * 0.19, fn: arcs });
      for (let i = 0; i < 44 * this.density; i++) this.spawn(this.tex.glow, i % 2 ? 0xffffff : 0x9ccfff, up.clone().setY(up.y + 0.2), rnd(5).setY(1.5 + Math.random() * 4), 0.6 + Math.random() * 0.5, 0.11, 0.01, 1, 9, true);
    }
    quakeGround(ground.x, ground.z);
    this.quakeAt.copy(ground);
    this.quake = 1;
  }

  /** Transfusion (after Soraka's Astral Infusion): a star of rays bursts at `from`, a comet runs to `to` and its tail fades from `from`
   * on; the god `id` then has healing lights spiralling up round it a while (Effects.update, `infused`). */
  private infusion(from: Vector3, to: Vector3, id?: number): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832 + Math.random() * 0.3;
      const ray = new Vector3(Math.cos(a), Math.sin(a) * 0.8 + 0.2, Math.sin(a) * 0.6).multiplyScalar(i % 2 ? 0.45 : 0.85);
      // both ways from her breast: a full star of soft vivid green rays
      this.streaks.spawn(0x10e060, from.clone().sub(ray), from.clone().add(ray), 0, 0.4, 0, 0.3, 0.55);
    }
    this.grains(from, INFUSION, 18, 1.6, 1.2, 0.06, 0.3, 0.8);
    // v6 (the vigie, after Astral Infusion: « un trait net et lumineux … une trajectoire franche et rapide, puis un
    // éclat à l'arrivée »): a thin bright stroke, there in a blink, its trail thinning out behind
    const flight = 0.16;
    this.later.push({ t: 0.08, fn: () => this.deathBeams.comet(from, to, 1.05, flight, flight + 0.42) });
    const bow = from.distanceTo(to) * 0.2;
    const way = to.clone().sub(from).normalize();
    const side = new Vector3(-way.z, 0, way.x);
    const n = 16;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const at = from.clone().lerp(to, u);
      at.y += Math.sin(Math.PI * u) * bow;
      const ground = at.clone().setY(heightAt(this.map, at.x, at.z) + 0.04);
      this.later.push({ t: 0.08 + flight * u, fn: () => {
        // its green light passing over the ground under it
        this.groundFx.burst('pool', ground, 1.6, 0x30ff80, 0.4, 0.16);
        // a light wake coming off its trail and thinning out behind: grains and a wisp of green smoke
        if (i % 2) this.grains(at, i % 3 ? INFUSION : 0xd8ffe8, 3, 0.5, 0.35, 0.04, 0.35, 0.7);
        if (i % 4 === 1) this.spawn(this.tex.smoke, 0x2fbf5a, at.clone().add(rnd(0.06)), side.clone().multiplyScalar((Math.random() - 0.5) * 0.6).setY(0.3).addScaledVector(way, -0.5), 0.45, 0.15, 0.55, 0.25, -0.2, false);
      } });
    }
    this.later.push({ t: 0.08 + flight, fn: () => {
      // where it strikes: a white-green flash, a ring of light on the ground widening out, grains flying off
      const mid = to.clone();
      this.spawn(this.tex.glow, 0xd8ffe8, mid, new Vector3(), 0.22, 0.5, 2.2, 0.95, 0, true);
      this.spawn(this.tex.glow, INFUSION, mid, new Vector3(), 0.4, 0.8, 2.8, 0.5, 0, true);
      this.groundFx.burst('disc', to.clone().setY(heightAt(this.map, to.x, to.z) + 0.04), 2.4, 0x40ff90, 0.55, 0.9);
      this.grains(to, INFUSION, 16, 1.6, 1.1, 0.05, 0.3, 0.8);
      if (id !== undefined) this.infused.set(id, INFUSED);
    } });
  }

  /** Dissipation, after LoL's Cleanse (the user 19/12: « Pour dissipation : tente quelque chose inspiré
   * de cleanse de lol »): a brief white-blue flash on the one cleansed, ribbons of light winding up round it, and
   * fragments of what it is rid of (pink, violet, gold, green) bursting out and falling away. */
  private cleanse(foot: Vector3, tall: number, colours: number[], summoned: boolean): void {
    // v2 (the vigie's notes on v1): ribbons of white-blue light, sharp shards of what it is rid of thrown out and
    // breaking into grains; on a summoned one, far more violent.
    const v = summoned ? 1.6 : 1;
    const mid = foot.clone().setY(foot.y + tall * 0.55);
    this.spawn(this.tex.glow, 0xe8f4ff, mid, new Vector3(), 0.22, 0.6 * v, 2.4 * v, 0.9, 0, true);
    this.deathBeams.shell(mid, 1.8 * v, 0.4);
    this.deathBeams.ribbon(foot.clone().setY(foot.y + 0.05), 0.5 + tall * 0.12, tall * 1.25, 0.6, summoned ? 5 : 3, summoned ? 0.12 : 0.09);
    const n = Math.round((summoned ? 26 : 14) * Math.max(0.5, this.density));
    for (let i = 0; i < n; i++) {
      const color = colours.length ? colours[i % colours.length] : i % 3 ? 0xcfe6ff : 0xffffff;
      const a = (i / n) * 6.2832 + Math.random() * 0.5;
      const dir = new Vector3(Math.cos(a), (Math.random() - 0.2) * 0.7, Math.sin(a)).normalize();
      const from = mid.clone().add(rnd(0.15 * tall));
      const reach = (0.8 + Math.random() * 0.7) * v;
      const life = 0.45 + Math.random() * 0.15;
      this.deathBeams.shard(from, dir, reach, (0.3 + Math.random() * 0.2) * v, 0.07 * Math.sqrt(v), color, life);
      // each breaking into grains where it ends
      const end = from.clone().addScaledVector(dir, reach * 0.95);
      this.later.push({ t: life * 0.6, fn: () => this.grains(end, color, summoned ? 5 : 3, 0.5, 0.3, 0.035, 0.5, 0.6) });
    }
    if (summoned) {
      // torn apart: a second, wider shell and a white burst
      this.later.push({ t: 0.08, fn: () => this.deathBeams.shell(mid, 3.2, 0.5) });
      this.grains(mid, 0xe8f4ff, 16, 2.2, 1.4, 0.05, 0.4, 0.8);
    }
  }

  /** The Prêtresse's heal (after the Paladin's Holy Light): a few gold sparks at her hand, then short soft gold rays falling on `e` round a warm halo. */
  private holyLight(healer: Entity, e: Entity): void {
    // her arm raised a moment with it (the user 19/12: « Il faut un petit geste de la prêtresse pour l'accompagner »)
    RAISING.set(healer.id, 0.9);
    const hand = this.hand(healer.id, 0.72, 0, 0.45, healer.radius / FP) ?? this.at(healer.x, healer.y, 0.9);
    this.later.push({ t: 0.15, fn: () => this.grains(hand, 0xffe39a, 6, 0.8, 0.6, 0.04, 0.3, 0.5) });
    const foot = this.at(e.x, e.y, 0);
    // the top of its head: the rays stop there, never going through it (the user 19/12: « Il ne faut pas que les
    // rayons traversent le corps de l'unité, mais s'arrêtent sur sa tête »)
    const head = (this.top(e.id) ?? foot.y + (soars(e) ? this.air(e.x, e.y) : 0) + 0.9 + (e.radius / FP) * 0.8) + 0.05; // top() is a world height
    // a few short soft rays, straight (« Les rayons peuvent rester droits ») but each its own length, width and
    // glow, splaying a little, falling in turn; as short as v3's (the user: « les rayons montent moins hauts »)
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + Math.random();
      const p = foot.clone().add(new Vector3(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16)).setY(head);
      const top = p.clone().add(new Vector3(Math.cos(a) * 0.12 * Math.random(), 0.9 + Math.random() * 0.6, Math.sin(a) * 0.12 * Math.random()));
      // v6 (the vigie: as present as v3's, a white-gold heart in a wide soft gold halo): each beam and its halo
      const w = 0.16 + Math.random() * 0.16, life = 0.6 + Math.random() * 0.3, light = 0.8 + Math.random() * 0.4;
      this.later.push({ t: 0.2 + i * 0.06 + Math.random() * 0.04, fn: () => {
        this.deathBeams.shaft(top, p, w, life, light);
        this.deathBeams.shaft(top, p, w * 3.2, life, light * 0.8, true);
      } });
    }
    this.later.push({ t: 0.24, fn: () => this.deathBeams.shaft(foot.clone().setY(head + 0.6), foot.clone().setY(head - 0.25), 1.2, 0.9, 0.22) });
    this.later.push({ t: 0.3, fn: () => this.grains(foot.clone().setY(head), 0xffe39a, 10, 0.6, 0.6, 0.04, 0.3, 0.8) });
  }

  /** Rayon de mort, one hop of its chain, after Thresh's beam (the user 19/12, v6 validated; deathbeam.ts): from Hadès's
   * staff to his first victim and on from victim to victim, a fluid ribbon of violet light born from a ball on the
   * staff's head, its light cast on the ground; where it strikes a violet flash and a ring of light on the ground. */
  private deathBeam(from: Vector3, to: Vector3, staff?: number): void {
    // v5: it shoots out faster (the user: « Le rayon est encore trop lent »)
    this.deathBeams.beam(from, to, 1.5, 0.8, 0.05, staff === undefined ? undefined : () => this.muzzle(staff));
    // a sharp flash where it leaves: a small star
    const star = (at: Vector3, size: number, color: number, life: number) => {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI + Math.PI / 8;
        const d = new Vector3(Math.cos(a), Math.sin(a), Math.cos(a) * 0.3).multiplyScalar(size * (i % 2 ? 0.55 : 1));
        this.streaks.spawn(color, at.clone().sub(d), at.clone().add(d), 0, life, 0, size * 0.09, 1);
      }
    };
    // (a beat later, on the staff's head as posed then, where the ribbon is held)
    this.later.push({ t: 0.05, fn: () => star((staff !== undefined && this.muzzle(staff)) || from, 0.55, 0xecd8ff, 0.22) });
    const way = to.clone().sub(from);
    // v6 (the user: « pousser encore plus dans la direction de Thresh »): its violet light cast on the ground under it
    // all along while it lasts, and soft violet grains coming off it and dying away, so that it sits in the scene
    const n = Math.max(4, Math.round(way.length() / 0.6));
    for (let k = 0; k <= 2; k++) {
      this.later.push({ t: 0.05 + k * 0.25, fn: () => {
        for (let i = 0; i <= n; i++) {
          const p = from.clone().addScaledVector(way, i / n);
          this.groundFx.burst('pool', p.setY(heightAt(this.map, p.x, p.z) + 0.04), 1.5, 0x8a3aff, 0.5, 0.22);
        }
      } });
    }
    for (let i = 0; i < 12; i++) {
      this.later.push({ t: 0.04 + Math.random() * 0.55, fn: () => this.grains(from.clone().addScaledVector(way, 0.08 + Math.random() * 0.9).add(rnd(0.12)), i % 3 ? 0x8a3aff : 0xd8b8ff, 2, 0.5, 0.6, 0.03, 0.4, 0.5) });
    }
    // where it strikes: no confetti on the one hit (the user: « Eviter les confettis sur les unités touchées »), a violet
    // flash and its light on the body and the ground, a ring of light widening on the ground
    this.later.push({ t: 0.08, fn: () => {
      this.spawn(this.tex.glow, 0xe0c8ff, to.clone(), new Vector3(), 0.2, 0.4, 1.6, 0.9, 0, true);
      this.spawn(this.tex.glow, 0x8a3aff, to.clone(), new Vector3(), 0.55, 0.8, 2.2, 0.45, 0, true);
      const ground = to.clone().setY(heightAt(this.map, to.x, to.z) + 0.04);
      this.groundFx.burst('pool', ground, 2.2, 0x9a4aff, 0.7, 0.5);
      this.groundFx.burst('disc', ground, 2.0, 0xa060ff, 0.5, 0.7);
    } });
  }


  /**
   * The Z Laser lourd: one slow, heavy shot, unlike the Laser's quick green line. A wide ice-blue beam with a white-hot
   * core lingers half a second and narrows as it fades; the air along it glows in motes drifting off; a big flare at the
   * muzzle, and where it lands a white burst, a blue flare and a spray of short white-blue sparks.
   */
  private heavyBeam(muzzle: Vector3, to: Vector3, ride?: () => Vector3): void {
    const BLUE = 0x3ac8ff;
    this.flash(muzzle, BLUE, 2.2);
    this.streaks.spawn(BLUE, muzzle, to, 0, 0.55, 0, 0.34, 0.75, 0, ride);
    this.streaks.spawn(0x9ae8ff, muzzle, to, 0, 0.4, 0, 0.16, 1, 0, ride);
    this.streaks.spawn(0xffffff, muzzle, to, 0, 0.26, 0, 0.07, 1, 0, ride);
    const along = to.clone().sub(muzzle);
    for (let k = 1; k <= 10; k++) this.spawn(this.tex.glow, k % 2 ? 0xc8f4ff : BLUE, muzzle.clone().addScaledVector(along, k / 11).add(rnd(0.06)), rnd(0.5).setY(0.25), 0.5 + Math.random() * 0.3, 0.12, 0.05, 0.7, 0, true);
    this.flash(to, BLUE, 2.4);
    this.hits.push({ at: to, color: BLUE, left: 0 });
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.2 + Math.random() * 0.45;
      const end = new Vector3(to.x + Math.cos(a) * r, to.y - 0.05, to.z + Math.sin(a) * r);
      this.streaks.spawn(Math.random() < 0.5 ? 0xffffff : 0x9ae8ff, to, end, 0.1 + Math.random() * 0.1, 0.03, 0.06, 0.012, 1, 0.08 + Math.random() * 0.1);
    }
  }

  /**
   * The Laser lourd's shot, the user's track B « Lame en éventail » (13/12): a razor-thin white-cyan blade in a soft
   * halo, like a cutting laser, from the gun to the one it hits; there, sharp jagged micro-lightning and a burst of metal
   * grains. No glowing balls. When it sweeps, it lasts only until it splits into the fan's two blades.
   */
  private blade(muzzle: Vector3, to: Vector3, splits: boolean, ride?: () => Vector3): void {
    // (the user 13/12: « augmenter l'intensité et la grosseur du rayon »: a thick, intense stroke, its halo kept tight)
    this.streaks.spawn(0x40e0f0, muzzle, to, 0, splits ? 0.14 : 0.32, 0, 0.15, 0.85, 0, ride);
    this.streaks.spawn(0xeaffff, muzzle, to, 0, splits ? 0.12 : 0.26, 0, 0.075, 1, 0, ride);
    this.cut(to, 1);
  }

  /** Where the blade cuts a unit: three or four short jagged cyan crackles out of it and grains of hot metal. */
  private cut(p: Vector3, k: number): void {
    for (let i = 0; i < 3 + Math.round(k); i++) {
      const a = Math.random() * Math.PI * 2;
      const end = p.clone().add(new Vector3(Math.cos(a), 0.3 + Math.random() * 0.8, Math.sin(a)).multiplyScalar(0.3 + 0.25 * k));
      this.bolt(p, end, 0x9ae8ff, 0.04, 0.14 + Math.random() * 0.08, 0.08);
    }
    this.grains(p, 0x8fa6b0, 6 * k, 1.4, 1.6, 0.045, 0.4, 0.9);
  }

  /**
   * The sweep: the shot split into the fan's two blades (godfx Fans), from the muzzle to the circle round the turret
   * through the target, each ray stopped at its own Mur d'énergie (point 347), as the sim stops each unit's cut
   * (combat.ts): a wall shades only the rays it stands across; each unit crossed is cut as its blade passes.
   */
  private drawBeamSweep(s: Shot, radius: number, muzzle: Vector3, world?: World, seen?: (x: number, y: number) => boolean, ride?: () => Vector3): void {
    const aim = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const angle = MathUtils.degToRad(LASER_SWEEP_DEGREES);
    const sim = (a: number, r: number): [number, number] => [s.x1 + Math.round(radius * r * Math.cos(aim + a)), s.y1 + Math.round(radius * r * Math.sin(aim + a))];
    const [tx, ty] = sim(0, 1);
    if (!seen || seen(s.x1, s.y1) || seen(tx, ty)) {
      // each ray's end: the circle, or the first Mur d'énergie on its way; at the height the shot struck (in the air for a flier)
      const arc = (a: number) => {
        const [x, y] = sim(a, 1);
        const wall = world?.walled(s.x1, s.y1, x, y);
        const [ex, ey] = wall ? [wall.x, wall.y] : [x, y];
        return this.at(ex, ey, 0.5 + (s.air2 ? this.air(ex, ey) : 0));
      };
      this.later.push({ t: 0.08, fn: () => this.fans.spawn(muzzle, arc, angle, angle, angle, () => s.id !== undefined && unlit(s.id), ride) });
    } else if (s.id !== undefined) {
      const id = s.id;
      this.later.push({ t: 0.08 + FAN_LIFE, fn: () => unlit(id) });
    }
    // A cloaked or burrowed unit hit stays hidden: its tile seen is not enough.
    const impacts = s.beamImpacts?.filter(({ x, y, id }) => (!seen || seen(x, y)) && (!this.seesUnit || this.seesUnit(id)));
    for (const { x, y, air, id, harmless } of impacts ?? []) {
      let off = Math.abs(Math.atan2(y - s.y1, x - s.x1) - aim);
      if (off > Math.PI) off = 2 * Math.PI - off;
      const t = 0.08 + 0.22 * Math.min(1, off / angle);
      if (!harmless) FLASH_LATER.set(id, t); // its white hit flash as its blade reaches it (render/units.ts)
      this.later.push({ t, fn: () => this.cut(this.at(x, y, 0.5 + (air ? this.air(x, y) : 0)), 0.7) });
    }
  }

  private flash(p: Vector3, color: number, k: number): void {
    this.spawn(this.tex.glow, 0xffffff, p, new Vector3(), 0.08, 0.45 * k, 0.2 * k, 1, 0, true);
    this.spawn(this.tex.glow, color, p, new Vector3(), 0.12, 0.6 * k, 0.3 * k, 0.9, 0, true);
  }

  /** One frame of a lobbed shot: its head along the arc, its smoke behind, and its blast when it lands. */
  private flyLob(l: (typeof this.lobs)[number], dt: number): boolean {
    const lob = LOBS[l.ammo]!;
    const color = l.color ?? lob.color;
    if ((l.age += dt) < 0) return true; // a second rocket waiting its turn
    const k = Math.min(1, l.age / l.flight);
    const at = l.from.clone().lerp(l.to, k);
    at.y += 4 * l.arc * k * (1 - k);
    if (l.bend) at.addScaledVector(l.bend, k * (1 - k) ** 2);
    // the Bourdon's rockets waver a little on their way (backlog 405 B), never at either end
    if (l.seed !== undefined) at.addScaledVector(new Vector3(l.to.z - l.from.z, 0, l.from.x - l.to.x).normalize(), Math.sin(l.age * 24 + l.seed) * 0.08 * Math.sin(Math.PI * k) ** 2);
    if (l.solid) {
      if (!l.solid.parent) this.scene.add(l.solid);
      if (l.prev && at.distanceToSquared(l.prev) > 1e-8) l.solid.lookAt(l.solid.position.clone().add(at.clone().sub(l.prev)));
      l.solid.position.copy(at);
      if (l.ammo === 'rocher') l.solid.rotation.x += dt * 6;
    }
    if (k < 1 && l.solid) {
      if (l.prev && l.ammo === 'lance') this.streaks.spawn(0xfff0c0, l.prev, at, 0, 0.12, 0, 0.05, 0.7);
      if (l.ammo === 'rocher' && l.prev) this.spawn(this.tex.smoke, 0xb8a888, at.clone(), new Vector3(0, 0.2, 0), 0.6, 0.3, 0.7, 0.5, 0, false);
      if (l.prev) this.missileTrail(l, at, dt);
      l.prev = at;
      return true;
    }
    if (l.solid) {
      // A spear stays planted in what it hit a moment; a boulder is gone in its dust.
      if (l.ammo === 'lance' || l.ammo === 'epine' || l.ammo === 'trait') this.stuck.push({ obj: l.solid, left: 0.8 });
      else this.scene.remove(l.solid);
    }
    if (k < 1) {
      // The head: hot white in the middle, its own colour round it (a stone: dark, no glow).
      // A trail drawn along its arc, fading behind it: the path reads at a glance (a stone's pale dust, the rest glowing).
      if (l.prev) this.streaks.spawn(l.ammo === 'rocher' ? 0xc8b090 : color, l.prev, at, 0, 0.18, 0, lob.size * 0.45, l.ammo === 'rocher' ? 0.6 : 0.9);
      if (l.ammo === 'rocher') this.spawn(this.tex.smoke, 0x5a4e40, at, new Vector3(), 0.05, lob.size, lob.size, 1, 0, false);
      else {
        this.spawn(this.tex.glow, color, at, new Vector3(), 0.06, lob.size * 1.6, lob.size * 1.4, 0.9, 0, true);
        this.spawn(this.tex.glow, 0xffffff, at, new Vector3(), 0.05, lob.size * 0.6, lob.size * 0.5, 1, 0, true);
      }
      l.prev = at;
      if (l.ammo === 'feu') for (let i = 0; i < 2; i++) this.spawn(this.tex.flame, i ? 0xff6a10 : 0xffc040, at.clone().add(rnd(0.12)), rnd(0.4).setY(0.6), 0.35, lob.size * 0.8, lob.size * 0.2, 0.95, 0, false);
      for (l.spill += dt * lob.smoke; l.spill >= 1; l.spill--) {
        this.spawn(this.tex.smoke, l.ammo === 'roquette' ? 0xd8d0c4 : 0x6a625a, at.clone().add(rnd(0.05)), new Vector3(0, 0.2, 0), 0.7, lob.size * 0.5, lob.size * 1.8, 0.55, 0, false);
      }
      return true;
    }
    const p = l.to;
    switch (l.ammo) {
      case 'fusee': // a small burst in the air: a flash, a puff of yellow-grey smoke, a few sparks falling
        this.flash(p, 0xffc060, 0.9);
        for (let i = 0; i < 3; i++) this.spawn(this.tex.smoke, i % 2 ? 0xb8b890 : 0x8a8a6a, p.clone().add(rnd(0.15)), rnd(0.5), 1, 0.25, 0.8, 0.6, 0, false);
        for (let i = 0; i < 5; i++) this.spawn(this.tex.glow, 0xffc060, p.clone(), rnd(2).setY(1 + Math.random()), 0.3, 0.08, 0.02, 1, 9, true);
        break;
      case 'obusvert': { // the shell breaks: green liquid splashed, shards of its glass joints, a chemical mist low on the ground
        const ground = p.clone().setY(heightAt(this.map, p.x, p.z) + 0.05);
        this.flash(p, 0x9aff4a, 0.6);
        this.grains(p, 0x6ac81e, 18, 1.8, 2.6, 0.07, 0.3, 1.2);
        this.grains(p, 0xd8efe6, 8, 2, 2.2, 0.05, 0.15, 0.9);
        this.grains(p, 0x3a3632, 5, 1.6, 2, 0.06, 0.5, 1);
        this.vapour(ground, 0x9ab83a, 22, 1.4, 1.6, 1.1, 0.05, 0.55);
        this.decal(ground.clone().setY(ground.y - 0.02), 0.9, 0x2c3a0c, 12);
        break;
      }
      case 'trait': // the bolt drives in: dust and splinters where it strikes
        this.matterBlow('carreau', l.from, p);
        break;
      case 'roquettez': { // a ball of fire, black smoke, scraps of iron, a burnt patch
        const ground = p.clone().setY(heightAt(this.map, p.x, p.z) + 0.03);
        // its own ball of fire: drawn flames, not explosion()'s glows and cubes of debris
        this.flash(p, 0xffa040, 1.4);
        for (let i = 0; i < 12; i++) this.spawn(this.tex.flame, i % 2 ? 0xff6a10 : 0xffc040, p.clone().add(rnd(0.25)), rnd(1.2).setY(1.2 + Math.random()), 0.45 + Math.random() * 0.2, 0.45, 0.12, 1, 0, false);
        for (let i = 0; i < 5; i++) this.spawn(this.tex.smoke, 0x2e2a26, p.clone().add(rnd(0.25)), rnd(0.5).setY(0.9 + Math.random() * 0.6), 1.6 + Math.random() * 0.6, 0.4, 1.4, 0.75, 0, false);
        this.grains(p, 0x5a3422, 8, 2.4, 3, 0.07, 0.4, 1.1);
        this.grains(p, 0x8a7a62, 10, 2, 2.4, 0.06, 0.6, 1);
        this.decal(ground, 1, 0x1a1410, 12);
        break;
      }
      case 'gifle': // the Branche's hand lands, hard (the user 26/12: « encore un peu plus violente »): bark and splinters, dust beaten up
        this.grains(p, 0x7a5230, 18, 2.8, 2.6, 0.055, 0.4, 1);
        this.vapour(p.clone().setY(p.y - 0.3), 0xa8987c, 10, 1.1, 0.7, 0.35, 0.6, 0.5);
        break;
      case 'epine': // a thorn bites: a puff of green and bark
        for (let i = 0; i < 4; i++) this.spawn(this.tex.glow, i % 2 ? 0x9ad060 : 0xd8e0a0, p.clone(), rnd(1.5).setY(0.8), 0.25, 0.08, 0.02, 1, 9, true);
        break;
      case 'feu': { // the fireball bursts, then a brief fire on the ground over its splash (backlog 418, track A, the user
        // 22/12), drawn with the napalm's own little fires (the fire Élémentaire's flipbook flames and their glow on the
        // ground, render/fireaura.ts: the user 23/12, « on a passé 10 000 ans à trouver des animations de feu réaliste »):
        // eight across its 0.75 tiles, up at once and gone within a second (the user 23/12: « Mettre plus de flammes sur
        // toute la zone et les faire disparaître plus vite »), smoke curling up, embers; burnt patches left, uneven
        // blots (the stains' own shape: a plain decal is a polygon, « des disques étranges au sol, géométriques »)
        const g = p.clone().setY(heightAt(this.map, p.x, p.z) + 0.03);
        const R = 0.75;
        this.flash(p, 0xff7a20, 0.9);
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * 0.8 + i * 2.4;
          const d = i ? R * (i < 4 ? 0.35 : 0.7) * (0.8 + 0.3 * Math.random()) : 0;
          const spot = new Vector3(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
          spot.y = heightAt(this.map, spot.x, spot.z);
          this.later.push({ t: i * 0.03, fn: () => void this.napalmFires.push({ id: NAPALM_FIRE_ID - this.napalmFireN++, at: spot, age: 0, life: 0.8 + Math.random() * 0.3, size: i ? 0.18 + Math.random() * 0.08 : 0.28, up: 0.08, out: 0.45 }) });
          if (i % 2 === 0) this.decal(spot.clone().setY(spot.y + 0.03), 0.5 + Math.random() * 0.3, 0x14100c, 5, this.stain);
        }
        for (let k = 0; k < 10; k += 2)
          this.later.push({
            t: k * 0.1,
            fn: () => {
              const fade = 1 - k / 10;
              this.spawn(this.tex.smoke, 0x2e2a26, g.clone().add(rnd(R * 0.4)).setY(g.y + 0.5), new Vector3(Math.sin(k * 1.7) * 0.3, 0.7, Math.cos(k * 1.7) * 0.3), 1.6, 0.25, 1.1, 0.55 * fade + 0.15, -0.05, false);
              if (k % 3 === 0) for (let i = 0; i < 3; i++) this.chips.spawn(g.clone().add(rnd(R * 0.5)).setY(g.y + 0.15), rnd(0.6).setY(1.2 + Math.random()), 1.2, 0.025, SPARKS[0][i % 2], 3, 0.5, g.y - 0.1);
            },
          });
        break;
      }
      case 'lance': // the spear strikes: a gold glint, a few sparks
        this.flash(p, GOLD, 1.2);
        for (let i = 0; i < 8; i++) this.spawn(this.tex.glow, i % 2 ? GOLD : 0xffffff, p.clone(), rnd(2).setY(1 + Math.random()), 0.3, 0.1, 0.02, 1, 9, true);
        break;
      case 'grenade': { // one burst: a short flash, earth and scraps of iron thrown up, dark smoke; no glowing sparks
        this.flash(p, 0xffa040, 1.3);
        for (let i = 0; i < 9; i++) this.spawn(this.tex.flame, i % 3 ? 0xff7a20 : 0xffc060, p.clone().add(rnd(0.09)), rnd(0.5).setY(0.6), 0.22, 0.46, 0.2, 1, 0, false);
        for (let i = 0; i < 9; i++) this.spawn(this.tex.smoke, i < 6 ? 0x2e2a26 : 0x7a7064, p.clone().add(rnd(0.16)).setY(p.y + (i < 6 ? 0 : 0.14)), rnd(0.8).setY(0.6 + Math.random() * 0.4), 0.7 + Math.random() * 0.4, 0.35, 1, 0.9, 0, false);
        this.grains(p, 0x7a6a54, 4, 1.1, 1.6, 0.06, 0.4, 0.8);
        break;
      }
      case 'fiole': // the flask breaks: a green splash
        this.flash(p, 0x9aff6a, 1);
        for (let i = 0; i < 12; i++) this.spawn(this.tex.glow, 0x9aff3a, p.clone(), rnd(2).setY(1.5 + Math.random()), 0.5, 0.14, 0.04, 1, 9, true);
        break;
      case 'bombe': // a blast the size of its splash
        this.explosion(p, 0.7);
        this.ring(p.clone().setY(p.y - 0.4), 0xffa040, 0.6, 0.5);
        break;
      case 'obus':
        this.flash(p, 0xffa040, 2.2);
        for (let i = 0; i < 12; i++) this.spawn(this.tex.glow, i % 2 ? 0xffc060 : 0xff7a2a, p.clone(), rnd(3).setY(2 + Math.random() * 2), 0.5, 0.18, 0.04, 1, 9, true);
        for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0x2c2622, p.clone().add(rnd(0.3)), rnd(0.5).setY(0.8), 2, 0.4, 1.3, 0.7, -0.1, false);
        this.decal(p.clone().setY(heightAt(this.map, p.x, p.z) + 0.03), 0.9, 0x1a1410, 12);
        break;
      case 'orbepsy': // a psychic orb bursting in violet and cyan
        this.flash(p, color, 1.4);
        this.ring(p.clone(), 0x5ae0ff, 0.6, 0.4);
        break;
      case 'disque': // the disc cuts in: cyan sparks
        this.flash(p, color, 1);
        for (let i = 0; i < 8; i++) this.spawn(this.tex.glow, i % 2 ? color : 0xffffff, p.clone(), rnd(2.5).setY(1 + Math.random()), 0.3, 0.1, 0.02, 1, 9, true);
        break;
      case 'plasma': // a blob of plasma splashing
        this.flash(p, color, 2);
        for (let i = 0; i < 14; i++) this.spawn(this.tex.glow, i % 2 ? color : 0xd89cff, p.clone(), rnd(2.5).setY(1.5 + Math.random() * 1.5), 0.5, 0.16, 0.03, 1, 9, true);
        this.ring(p.clone().setY(heightAt(this.map, p.x, p.z) + 0.1), color, 1, 0.5);
        break;
      case 'obusz': // the X-04's shell: a big blast, a ring the size of its splash
        this.flash(p, color, 2.4);
        this.explosion(p, 0.9);
        this.ring(p.clone().setY(heightAt(this.map, p.x, p.z) + 0.1), color, BALANCE.weapons.canonx04.splash, 0.6);
        this.decal(p.clone().setY(heightAt(this.map, p.x, p.z) + 0.03), 1.4, 0x1a1410, 15);
        break;
      case 'roquette':
        this.flash(p, color, 1.6);
        for (let i = 0; i < 6; i++) this.spawn(this.tex.smoke, 0x8a827a, p.clone().add(rnd(0.2)), rnd(0.6), 1.2, 0.3, 1, 0.6, 0, false);
        break;
      case 'rocher':
        for (let i = 0; i < 10; i++) this.spawn(this.tex.smoke, 0x8a7a62, p.clone().add(rnd(0.3)), rnd(1.5).setY(0.8 + Math.random()), 1.2, 0.4, 1.1, 0.8, 1, false);
        break;
    }
    // Armes chimiques: a green cloud stays a moment where it lands.
    if (l.chem) this.cloud(p, 0x8aff4a, 10, 0.6, 0.2, 2, 0.6);
    return false;
  }

  /**
   * Recharge des boucliers (backlog 411, track A « Faisceau Thresh », the user 22/12): a soft white-blue stream tapered
   * at both ends (godfx Tethers, as Frigg's) from the giver's body to the one it charges, held a moment and following
   * both. No shell lit on arrival: the user, 23/12 « Inutile de mettre l'effet géode ».
   */
  private rechargeBeam(h: Entity, t: Entity): void {
    // each body's middle measured once (Units.centre walks its meshes), then carried with it as it moves
    const mid = (e: Entity) => {
      const foot = this.at(e.x, e.y, 0);
      const c = this.centre(e.id);
      return c ? c.sub(foot) : new Vector3(0, (soars(e) ? this.air(e.x, e.y) : 0) + 0.6, 0);
    };
    const [dh, dt] = [mid(h), mid(t)];
    const src = () => this.at(h.x, h.y, 0).add(dh);
    const dst = () => this.at(t.x, t.y, 0).add(dt);
    const key = {};
    const HOLD = 0.6; // (s)
    for (let k = 0; k < HOLD; k += 1 / 90) this.later.push({ t: k, fn: () => this.tethers.put(key, src(), dst(), 0x8ad8ff, 0.6, 1, 'blue', 0.1) });
    // the one charged glowing as the hover halo of old, up as the stream reaches it, then fading (411, validated 23/12)
    for (let k = 0.15; k <= 1.2; k += 1 / 60) this.later.push({ t: k, fn: () => this.glow(t.id, 0x9ad8ff, k >= 1.2 - 1 / 60 ? 0 : 1.4 * Math.min(1, (k - 0.15) / 0.15) * Math.min(1, (1.2 - k) / 0.6)) });
  }

  /**
   * The Plésiosaure's next bolt laid on its crossbow's rail, its head at the mouth, riding with it as it aims and kicks
   * (render/units.ts crossbowKick); gone as it is loosed, back once the crossbow is wound again (the user 23/12: « il
   * faut que le carreau parte vraiment de l'arbalète »).
   */
  private loadedBolt(e: Entity): void {
    this.loadedSeen.add(e.id);
    let bolt = this.loaded.get(e.id);
    if (!bolt) {
      bolt = this.missile('trait');
      bolt.scale.setScalar(BOLT_SCALE);
      this.scene.add(bolt);
      this.loaded.set(e.id, bolt);
    }
    const line = this.bowLine(e.id);
    bolt.visible = !!line && performance.now() - (PLESIO_SHOT.get(e.id) ?? -1e9) > PLESIO_RELOAD_MS;
    if (!bolt.visible) return;
    const way = line!.tip.clone().sub(line!.tail).normalize();
    bolt.position.copy(line!.tip).addScaledVector(way, -BOLT_BACK);
    bolt.lookAt(line!.tip.clone().add(way));
  }

  /**
   * The Minotaure Roi's axe on fire (backlog 416, the user 23/12: « Mettre un vrai feu orange pour voir », validated):
   * the fire Élémentaire's own drawn flames and their glow (render/fireaura.ts) round its head as it holds it, and as
   * it swings, a short arc of flame left behind it that goes into dark smoke. No glowing balls.
   */
  private axeFire(e: Entity, dt: number): void {
    // the axe's head (its own part, merged with the body: tools/meshy/heldprop.py), measured on minotaureroi-meshy.glb
    // at rest, its head down at the haft's lower end: its two edges and its far end, model frame
    const edges = AXE_HEAD.map((p) => this.skin(e.id, 'meshy', p));
    if (edges.some((p) => !p)) return;
    const [a, b, top] = edges as Vector3[];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.fireAuras.step(AXE_FIRE_ID - e.id, mid, mid.y - 0.2, 0, 1.05, 0.2, this.density, true); // its foot just under the head, as it rides with it; hidden behind the body
    if (Math.random() < dt * 4 * this.density) this.spawn(this.tex.smoke, 0x4a4440, mid.clone().add(rnd(0.05)).setY(mid.y + 0.1), new Vector3(0, 0.35, 0), 1, 0.08, 0.3, 0.3, 0, false);
    // the swing: where the head went since the last frame, fast enough, a band of flame along it that turns to smoke
    const last = this.axeLast.get(e.id);
    this.axeLast.set(e.id, mid.clone());
    if (!last || dt <= 0 || last.distanceTo(mid) / dt < 2.5 || last.distanceTo(mid) > 1.5) return;
    for (const p of [a, top, b]) {
      const from = p.clone().sub(mid).add(last);
      this.streaks.spawn(Math.random() < 0.5 ? 0xffb040 : 0xff6a18, from, p, 0, 0.35, 0, 0.1, 0.9);
    }
    for (let i = 0; i < 4 * this.density; i++) {
      const at = last.clone().lerp(mid, Math.random()).add(rnd(0.08));
      this.spawn(this.tex.smoke, i % 2 ? 0x3a3430 : 0x5a524a, at, new Vector3((Math.random() - 0.5) * 0.3, 0.3, (Math.random() - 0.5) * 0.3), 1.2, 0.1, 0.45, 0.45, 0, false);
    }
  }

  /**
   * The Baliste gathering its shot (backlog 414, the user 22/12 and 23/12): its mouth ring brighter and brighter, and
   * electricity wrapped round its whole barrel, more as the shot comes (k, 0 to 1). No mist, no ball of light.
   */
  /** The Baliste's barrel mouth (world): along its facing, at mid height (no muzzle node of its own: render/units.ts muzzle). */
  private balisteMouth(id: number): Vector3 | undefined {
    return this.muzzle(id) ?? this.hand(id, 0.6, 0, 2.3, (DEFS.baliste as UnitDef).radius);
  }

  private balisteCharge(e: Entity, foot: Vector3, k: number, dt: number, L: number): void {
    const mouth = this.balisteMouth(e.id);
    const back = this.hand(e.id, 0.7, 0, 0, e.radius / FP);
    if (!mouth) return;
    // its mouth ring itself lights up (render/units.ts ringAt, from the entity loop); here, a coil of laser light wound
    // round the whole barrel, base to mouth (the user 23/12: « comme une bobine de lumière laser », after the cyan
    // banded sphere of the qzforge VFX vault): full luminous bands, saturated cyan with a paler core and a thin dark rim,
    // running from the base to the mouth, tighter, quicker and brighter as the shot comes (render/coil.ts).
    const axis = mouth.clone().sub(back ?? foot).setY(0);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    // L: back from the mouth to the barrel's base on the mount, or to the ring running up it (tiles)
    const turns = ((5 + 3 * k) * L) / BARREL; // spires over the barrel, tighter as the shot comes, so it looks wrapped
    const phase = (performance.now() / 1000) * (6 + 14 * k); // rad: the spires run towards the mouth, quicker near the shot
    this.coils.draw(e.id, mouth, axis, L, 0.23, turns, phase, 0.24 + 0.14 * k, k); // a mesh, its bands alive in its shader (render/coil.ts)
    // fine sparks torn off the spires: short thin streaks flung off along and away from the band, no balls of light
    const side = new Vector3(-axis.z, 0, axis.x);
    for (let n = dt * (12 + 50 * k) * this.density; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const u = Math.random();
      const a = 6.2832 * turns * u - phase;
      const out = side.clone().multiplyScalar(Math.cos(a)).add(new Vector3(0, Math.sin(a), 0));
      const from = mouth.clone().addScaledVector(axis, -L * (1 - u)).addScaledVector(out, 0.25);
      const tangent = side.clone().multiplyScalar(-Math.sin(a)).add(new Vector3(0, Math.cos(a), 0)).multiplyScalar(-1);
      const to = from.clone().addScaledVector(out, 0.15 + Math.random() * 0.25).addScaledVector(tangent, 0.1 + Math.random() * 0.2).add(rnd(0.05));
      this.streaks.spawn(Math.random() < 0.5 ? 0xbff6ff : 0x30c8ff, from, to, 0.08 + Math.random() * 0.08, 0.1, 0.08, 0.012, 1);
    }
  }

  /**
   * A ring of electricity running up the barrel, breech to mouth, as the Tir d'obus goes off (backlog 550, the user 23/12:
   * « un cercle électrique qui va d'arrière en avant du tuyau du canon lors du tir »): over the last instants of the 3 s,
   * `back` tiles behind the mouth, which it reaches as the shell leaves. Two spires of the coil
   * shut on each other, arcs jumping from it to the barrel, its light on the ground beside.
   */
  private obusRing(e: Entity, foot: Vector3, back: number, dt: number): void {
    const mouth = this.balisteMouth(e.id);
    if (!mouth) return;
    const axis = mouth.clone().sub(this.hand(e.id, 0.7, 0, 0, e.radius / FP) ?? foot).setY(0);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    const at = mouth.clone().addScaledVector(axis, -back);
    const R = 0.5 + 0.05 * Math.sin(performance.now() / 23);
    this.coils.draw(-e.id, at.clone().addScaledVector(axis, 0.06), axis, 0.05, R, 2, performance.now() / 40, 0.1, 0.6);
    const side = new Vector3(-axis.z, 0, axis.x);
    for (let n = dt * 90 * this.density; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const a = Math.random() * 6.2832;
      const out = side.clone().multiplyScalar(Math.cos(a)).setY(Math.sin(a));
      const from = at.clone().addScaledVector(out, R);
      this.bolt(from, at.clone().addScaledVector(axis, -0.25 - Math.random() * 0.5).addScaledVector(out, 0.2 + Math.random() * 0.35), 0x30c8ff, 0.022, 0.09, 0.08);
    }
    this.groundFx.put(`obusring${e.id}`, 'pool', at.clone().setY(heightAt(this.map, at.x, at.z) + 0.05), 2.2, 0x0090d0, 0, 0.5);
  }

  /** The Tirs d'obus in flight: straight from the barrel's mouth to the zone's middle, at the rule's own time. */
  private obusFlight(world: World, alpha: number, dt: number): void {
    for (const [s, o] of this.obus) {
      const u = 1 - (s.next - world.tick - alpha) / o.flight;
      if (s.hits < 2 || !world.shells.includes(s)) {
        o.mesh?.removeFromParent();
        this.obus.delete(s);
        continue;
      }
      if (u < 0) continue;
      const to = this.at(s.x, s.y, 0.15);
      const back = o.mouth.clone().sub(to).normalize();
      const p = o.mouth.clone().lerp(to, Math.min(1, u));
      // in the fog, nothing: nor what spills behind it or ahead, which would tell of a Baliste out of sight
      const far = o.mouth.distanceTo(to);
      const shown = [-OBUS_SPILL, 0, OBUS_SPILL].every((d) => {
        const q = o.mouth.clone().lerp(to, MathUtils.clamp(u + d / far, 0, 1));
        return this.spotSeen(q.x * FP, q.z * FP);
      });
      if (!o.mesh) {
        this.scene.add((o.mesh = obusMesh()));
        if (shown) {
          // out of the mouth: the ring bursts open there, sparks thrown forward
          const [side, up] = [new Vector3(-back.z, 0, back.x).normalize(), new Vector3(0, 1, 0)];
          this.flash(p, 0x60d0ff, 0.9);
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * 6.2832 + Math.random() * 0.25;
            const out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
            this.streaks.spawn(i % 3 ? 0x30c8ff : 0xd8f8ff, p.clone().addScaledVector(out, 0.35), p.clone().addScaledVector(out, 0.8 + Math.random() * 0.5).addScaledVector(back, -0.3 - Math.random() * 0.7), 0.12 + Math.random() * 0.08, 0.1, 0.16, 0.03, 1);
          }
        }
      }
      if (shown && !o.mesh.visible) o.legs = (o.legs ?? 0) + 1; // back in sight: a wake of its own, not one laid across the fog
      o.mesh.visible = shown;
      if (!shown) continue;
      o.mesh.position.copy(p);
      o.mesh.lookAt(to);
      o.mesh.rotateZ(performance.now() / 70);
      const tail = p.clone().addScaledVector(back, 0.35);
      this.wakes.blow(`obus${o.id}:${o.legs ?? 0}`, tail, back, 0.2, o.id);
      const axis = back.clone().negate();
      this.coils.draw(-1e6 - o.id, p.clone().addScaledVector(axis, 0.42), axis, 0.85, 0.24, 2, performance.now() / 45, 0.045, 0.2);
      for (let n = dt * 40 * this.density; n > 0; n--) {
        if (n < 1 && Math.random() > n) break;
        this.bolt(p.clone().add(rnd(0.15)), tail.clone().addScaledVector(back, 0.3 + Math.random() * 0.7).add(rnd(0.35)), 0x30c8ff, 0.018, 0.1, 0.1);
      }
      this.groundFx.put(`obus${o.id}`, 'pool', p.clone().setY(heightAt(this.map, p.x, p.z) + 0.05), 2.4, 0x0098d8, 0, 0.6);
    }
  }

  /**
   * A wave of the Tir d'obus at `p`, over its zone: at the first the shell breaks, its charge running out along the ground
   * to the zone's edge and crackling there until the second, which lifts all of it at once.
   */
  private obusWave(p: Vector3, first: boolean): void {
    const ab = BALANCE.abilities.tirobus;
    const ground = (x: number, z: number, h = 0.08) => new Vector3(x, heightAt(this.map, x, z) + h, z);
    const branch = (a: number, r0: number, r1: number, width: number, life: number) => {
      // an arc creeping over the ground, thinner towards its end
      let [q, turn] = [ground(p.x + Math.cos(a) * r0, p.z + Math.sin(a) * r0), a];
      const n = 5;
      for (let k = 1; k <= n; k++) {
        turn = a + (Math.random() - 0.5) * 0.5;
        const r = r0 + ((r1 - r0) * k) / n;
        const next = ground(p.x + Math.cos(turn) * r, p.z + Math.sin(turn) * r, 0.08 + Math.random() * 0.12);
        this.streaks.spawn(k % 2 ? 0xa8ecff : 0x1890ff, q, next, 0, life * (0.7 + 0.5 * Math.random()), 0, width * (1.1 - k / n), 1);
        q = next;
      }
    };
    // the ground scorched a deep blue, so the light on it stays blue on pale sand too
    this.decal(p.clone().setY(p.y - 0.02), ab.radius * 2, 0x04203c, first ? 2.4 : 1.4, this.stain);
    for (const [t, size, color] of [[0, 2, 0x0a78ff], [0.12, 1.5, 0x18b0ff]] as const)
      this.later.push({ t, fn: () => this.groundFx.burst('ering', p, ab.radius * size, color, first ? 0.65 : 0.85, 0.8) });
    this.grains(p.clone().setY(p.y + 0.15), 0x7fe4ff, first ? 34 : 50, first ? 4 : 5, first ? 3 : 4, 0.06, 0.5, 0.8);
    this.grains(p, 0x6a5a48, 18, 2.8, 3.4, 0.1);
    // dust driven out along the ground
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.2832 + Math.random() * 0.3, v = 2.6 + Math.random() * 1.6;
      this.spawn(this.tex.smoke, i % 2 ? 0x8a8c94 : 0xb09a7c, ground(p.x + Math.cos(a) * 0.5, p.z + Math.sin(a) * 0.5, 0.15), new Vector3(Math.cos(a) * v, 0.25, Math.sin(a) * v), 0.75 + Math.random() * 0.3, 0.35, 1.1, 0.4, 0, false);
    }
    for (let i = 0; i < 11; i++) branch((i / 11) * 6.2832 + Math.random() * 0.4, first ? 0.1 : 0.4, ab.radius * (0.7 + Math.random() * 0.3), first ? 0.11 : 0.14, 0.38);
    if (!first) {
      // the charge left in the ground leaps up, all over the zone
      for (let i = 0; i < 12 * this.density; i++) {
        const [a, d] = [Math.random() * 6.2832, Math.sqrt(Math.random()) * ab.radius * 0.95];
        const foot = ground(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
        this.later.push({ t: Math.random() * 0.12, fn: () => this.bolt(foot, foot.clone().add(rnd(0.3)).setY(foot.y + 0.9 + Math.random() * 1.3), 0x209cff, 0.09, 0.24, 0.18) });
      }
      return;
    }
    this.flash(p.clone().setY(p.y + 0.3), 0x60d0ff, 1.8);
    this.decal(p.clone().setY(p.y - 0.03), 1.3, 0x14181c, 12, this.stain);
    // crackling low over the zone until the second wave, more and more
    const wait = ab.delay / GAME_SPEED;
    for (let i = 0; i < 46 * this.density; i++)
      this.later.push({ t: wait * (1 - Math.random() ** 1.7), fn: () => { const a = Math.random() * 6.2832, r = Math.random() * ab.radius * 0.6; branch(a, r, r + 0.6 + Math.random() * 0.9, 0.08, 0.2); } });
  }

  /** The Transporteur under its Boost: its engines' wakes (render/wake.ts), sparks torn off them, their light on the ground. */
  private boostWake(e: Entity, dt: number): void {
    const engines = this.nozzles(e.id);
    if (!engines) return;
    const { at, back } = engines;
    const width = at.length > 1 ? at[0].distanceTo(at[1]) * 0.42 : 0.2;
    at.forEach((p, i) => {
      this.wakes.blow(`${e.id}:${i}`, p, back, width, e.id * 2 + i);
      if (Math.random() < dt * 14 * this.density) {
        const from = p.clone().addScaledVector(back, 0.2 + Math.random() * 0.8).add(rnd(width * 0.6));
        this.streaks.spawn(Math.random() < 0.5 ? 0xbff6ff : 0x30c8ff, from, from.clone().addScaledVector(back, 0.4 + Math.random() * 0.5).add(rnd(0.15)), 0.12 + Math.random() * 0.1, 0.12, 0.12, 0.014, 1);
      }
    });
    const mid = at.reduce((s, p) => s.add(p), new Vector3()).divideScalar(at.length).addScaledVector(back, 0.7);
    this.groundFx.put(`boost${e.id}`, 'pool', mid.setY(heightAt(this.map, mid.x, mid.z) + 0.04), 2.6, 0x00b4c4, 0, 0.4 + 0.1 * Math.sin(performance.now() / 45));
  }

  /** The wake of a solid missile in flight, from where it was (l.prev) to where it is; a Z rocket's is laid whole as it leaves (rockettrail.ts). */
  private missileTrail(l: (typeof this.lobs)[number], at: Vector3, dt: number): void {
    const back = l.prev!.clone().sub(at).normalize();
    const tail = at.clone().addScaledVector(back, l.ammo === 'trait' ? 0.25 : 0.16);
    const lob = LOBS[l.ammo]!;
    l.spill += dt * lob.smoke;
    switch (l.ammo) {
      case 'fusee': // a thin pale trail, a yellow-green smoke at its tail, a spark of its fuse
        this.streaks.spawn(0xe8e4c8, l.prev!, at, 0, 0.35, 0, 0.025, 0.6);
        this.spawn(this.tex.glow, 0xffc060, tail, new Vector3(), 0.05, 0.1, 0.05, 1, 0, true);
        for (; l.spill >= 1; l.spill--) this.spawn(this.tex.smoke, Math.random() < 0.5 ? 0xc8d08a : 0xa8b87a, tail.clone().add(rnd(0.03)), new Vector3(0, 0.15, 0), 0.6, 0.06, 0.35, 0.5, 0, false);
        break;
      case 'grenade': // a short grey wisp, gone almost at once: no light, no sparks (the user 26/12: « fait trop feu d'artifice »)
        for (const n = Math.floor(l.spill); l.spill >= 1; l.spill--) this.spawn(this.tex.smoke, 0x6a625a, tail.clone().addScaledVector(back, (Math.floor(l.spill - 1) / n) * at.distanceTo(l.prev!)), new Vector3(), 0.13, 0.17, 0.07, 0.5, 0, false);
        break;
      case 'obusvert': // a wake of green vapour curling off it
        for (; l.spill >= 1; l.spill--) {
          const a = l.age * 18;
          this.spawn(this.tex.smoke, Math.random() < 0.5 ? 0x9ad84a : 0x7ab83a, tail.clone().add(rnd(0.04)), new Vector3(Math.cos(a) * 0.35, 0.25, Math.sin(a) * 0.35), 0.8, 0.1, 0.5, 0.55, 0, false);
        }
        break;
      case 'trait': // a thin wake of disturbed air, a grain now and then; no glow
        this.streaks.spawn(0xf4ecdc, l.prev!, at, 0, 0.18, 0, 0.02, 0.35);
        for (; l.spill >= 1; l.spill--) this.spawn(this.tex.smoke, 0xe8dcc4, tail.clone(), new Vector3(), 0.35, 0.05, 0.2, 0.35, 0, false);
        break;
    }
  }

  /**
   * Rotor downwash on the ground under a Caserne volante taking off or landing: dust of the ground's own colour blown
   * out in a ring from under it; `k` (0..1) how hard, by how near the ground it hangs.
   */
  downwash(p: Vector3, radius: number, k: number, color: number, dt: number): void {
    for (let n = dt * 90 * k; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.35 + 0.65 * Math.random());
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      const at = p.clone().addScaledVector(out, r);
      at.y = p.y + 0.05;
      const v = out.multiplyScalar(1.6 + 2.2 * Math.random() * k).setY(0.15 + Math.random() * 0.35);
      this.spawn(this.tex.smoke, color, at, v, 0.9 + Math.random() * 0.8, 0.35, 1.3 + k, 0.55 * (0.4 + 0.6 * k), -0.05, false);
    }
  }

  /** A body come to the ground: its dust and its blot. */
  private lieDown(d: { x: number; y: number; owner: number }): void {
    this.dust(this.at(d.x, d.y, 0.3), d.owner);
    // Raised clear of the snow's bumps, which cut a mark laid lower in half.
    this.decal(this.at(d.x, d.y, 0.15), STAIN === 'blot' ? 1.3 : 1.6, 0x2a1a12, 15, this.stain);
  }

  private dust(p: Vector3, owner: number): void {
    for (let i = 0; i < 6; i++) {
      this.spawn(this.tex.smoke, 0x8a7a62, p.clone().add(rnd(0.2)), rnd(0.8).setY(0.3 + Math.random() * 0.4), 0.8, 0.3, 0.9, 0.7, 0, false);
    }
    // A splash of the fallen unit's colour.
    this.spawn(this.tex.glow, TEAM_COLORS[owner] ?? 0xffffff, p, new Vector3(0, 0.4, 0), 0.3, 0.2, 0.5, 0.8, 0, true);
  }

  private explosion(p: Vector3, size: number): void {
    for (let i = 0; i < 6 + size * 2; i++) {
      const at = p.clone().add(rnd(size * 0.35));
      at.y = p.y + Math.random() * size * 0.3;
      this.spawn(this.tex.glow, i % 2 ? 0xffa040 : 0xffe080, at, rnd(1.5).setY(1 + Math.random() * 1.5), 0.5 + Math.random() * 0.3, size * 0.25, size * 0.6, 1, 0, true);
    }
    for (let i = 0; i < 6 + size * 3; i++) {
      this.spawn(this.tex.smoke, 0x2c2622, p.clone().add(rnd(size * 0.4)), rnd(0.6).setY(0.8 + Math.random()), 2 + Math.random() * 1.5, size * 0.3, size * 0.9, 0.75, -0.1, false);
    }
    for (let i = 0; i < 8 + size * 3; i++) {
      if (this.debris.length >= MAX_DEBRIS) this.scene.remove(this.debris.shift()!.mesh);
      const mesh = new Mesh(this.debrisGeo, this.debrisMat);
      mesh.position.copy(p).add(rnd(size * 0.3));
      mesh.scale.setScalar(0.6 + Math.random() * 1.6);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.debris.push({ mesh, vel: rnd(4).setY(3 + Math.random() * 4), spin: rnd(8), age: 0 });
    }
  }

  /** A dark scorch mark on the ground that fades away. */
  private decal(p: Vector3, size: number, color: number, life: number, alphaMap: CanvasTexture | null = null): void {
    if (this.decals.length >= MAX_DECALS) {
      const old = this.decals.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as MeshBasicMaterial).dispose();
    }
    const mesh = new Mesh(this.decalGeo, new MeshBasicMaterial({ color, alphaMap, transparent: true, opacity: 0.6, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI;
    mesh.scale.set(size, size * (0.7 + Math.random() * 0.3), 1);
    mesh.position.copy(p);
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    this.decals.push({ mesh, age: 0, life });
  }

  /** The Z Réparateurs' beams: a steady green ray from the muzzle to the one mended, a white core flickering along it
   * like a welding arc, and a steady shower of welding sparks — hot grains — falling off where it lands. */
  private repairBeams(dt: number): void {
    for (const [k, b] of this.repairs) {
      b.left -= dt;
      const to = this.centre(b.to);
      const from = this.muzzle(b.from) ?? this.centre(b.from);
      if (b.left <= 0 || !to || !from) {
        this.repairs.delete(k);
        continue;
      }
      const fade = Math.min(1, b.left / 0.15);
      const hold = dt * 1.6;
      // thick and bright (the user, 07/12): a wide soft green glow, the beam, and its white core
      this.streaks.spawn(0x3cff6e, from, to, 0, hold, 0, 0.5, 0.42 * fade);
      this.streaks.spawn(0x5cff86, from, to, 0, hold, 0, 0.22, 1 * fade);
      this.streaks.spawn(0xf4fff6, from, to, 0, hold, 0, 0.06 * (0.7 + 0.6 * Math.random()), 1 * fade);
      // many welding sparks off the one mended (the user, 07/12), bursts of a few at a time, falling and skipping
      for (let n = Math.floor(dt * 40) + (Math.random() < (dt * 40) % 1 ? 1 : 0); n > 0; n--) {
        const at = to.clone().add(rnd(0.22));
        const off = at.clone().sub(to).setY(0).normalize().multiplyScalar(0.25 + Math.random() * 0.45);
        const land = at.clone().add(off).setY(Math.max(0.02, to.y - 0.35 - Math.random() * 0.5));
        const hot = Math.random();
        this.streaks.spawn(hot < 0.4 ? 0xffffff : hot < 0.75 ? 0xd8ffb0 : 0x8aff70, at, land, 0.14 + Math.random() * 0.12, 0.04, 0.1 + Math.random() * 0.08, 0.018 + Math.random() * 0.012, 1, 0.06 + Math.random() * 0.1);
      }
    }
  }

  /**
   * A Z Déchiqueteur biting: grinding sparks as for a Serf's jackhammer (drill), thin bright strokes, white-yellow
   * cooling to orange, thrown off the blade's rim at `p` along `dir`, the way the rim runs there; very brief, they fall
   * to the ground at height `ground` and skip a little once. Streaks only, no halo. Call every frame while it cuts.
   */
  grind(p: Vector3, dir: Vector3, ground: number, dt: number): void {
    const flat = new Vector3(dir.x, 0, dir.z);
    if (flat.lengthSq() < 1e-4) flat.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    flat.normalize();
    const n = Math.floor(dt * 70 * this.density) + (Math.random() < (dt * 70 * this.density) % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      // A narrow fan round the rim's way, thrown further the more the rim runs level.
      const a = (Math.random() - 0.5) * 0.7;
      const way = flat.clone().applyAxisAngle(UP, a);
      const reach = (0.25 + Math.random() * 0.55) * (0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - dir.y * dir.y)));
      const to = p.clone().addScaledVector(way, reach).setY(ground + 0.01);
      const hot = Math.random();
      const color = hot < 0.35 ? 0xfff6d8 : hot < 0.75 ? 0xffc85a : 0xff8a2a;
      const flight = 0.1 + Math.random() * 0.12;
      this.streaks.spawn(color, p, to, flight, 0.03, 0.06 + Math.random() * 0.06, 0.01 + Math.random() * 0.007, 1, Math.max(0, dir.y) * 0.12 + Math.random() * 0.08);
      // Some skip once off the ground, shorter and cooler.
      if (Math.random() < 0.4) this.skips.push({ at: to, way, left: flight });
    }
  }

  /** Blue sparks where a jackhammer bites (mining, building); call every frame while it works. */
  sparks(p: Vector3, dt: number): void {
    if (Math.random() > dt * 16) return;
    for (let i = 0; i < 3; i++) {
      const v = rnd(2.6).setY(1.4 + Math.random() * 1.8);
      this.spawn(this.tex.glow, Math.random() < 0.5 ? 0x4fc8ff : 0xe0f6ff, p.clone().add(rnd(0.05)), v, 0.22 + Math.random() * 0.14, 0.11, 0.03, 1, 9, true);
    }
  }

  /**
   * A welding torch at work (the Centre de socles, the user's rule: grains of matter, never balls of light): thin hot
   * strokes, white at heart cooling to yellow and orange, thrown in a spray from the tip, arcing a little and falling to
   * `ground` round it with a short trail; only a tiny blue-white flash at the tip itself, now and then. `rate`: strokes a
   * second; `size`: how much larger they are, and no flash then (seen from the game's height, not a deck's). Every frame.
   */
  torch(p: Vector3, ground: number, dt: number, rate = 70, size = 1): void {
    const n = Math.floor(dt * rate * this.density) + (Math.random() < (dt * rate * this.density) % 1 ? 1 : 0);
    const long = Math.sqrt(size); // thicker more than longer: grains still, not sticks
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (0.15 + Math.random() * 0.45) * long;
      const to = new Vector3(p.x + Math.cos(a) * r, ground + 0.02, p.z + Math.sin(a) * r);
      const hot = Math.random();
      const color = hot < 0.15 ? 0xffe0a0 : hot < 0.55 ? 0xffa020 : 0xff6a10;
      this.streaks.spawn(color, p, to, 0.25 + Math.random() * 0.2, 0.02, (0.06 + Math.random() * 0.06) * (size > 1 ? 1.2 : 1), (0.008 + Math.random() * 0.006) * size, 1, (0.08 + Math.random() * 0.16) * long);
    }
    if (size === 1 && Math.random() < dt * 10) this.spawn(this.tex.glow, 0xdff4ff, p.clone(), new Vector3(), 0.06, 0.06, 0.02, 1, 0, true);
  }

  /** A Kit Réparateur's torch welding its socle at `p` (backlog 358): its sparks thrown out about `normal` (KitSparks),
   * falling to `ground`. Every frame it welds. */
  kitWeld(p: Vector3, normal: Vector3, ground: number, dt: number): void {
    this.weldSparks.weld(p, normal, ground, dt, this.density);
  }

  /** The Robot moissonneur's sparks at work (427): hot grains of the Isdaris cyan off its arms, white at heart cooling to
   * slate, larger than a weld's (seen at the game's height, not a close-up's); every frame it mines. */
  private reapSparks?: KitSparks;
  reap(tips: Vector3[], fwd: Vector3, ground: number, dt: number): void {
    const k = (this.reapSparks ??= new KitSparks(this.scene, [[1, new Color(1.3, 1.6, 1.7)], [0.7, new Color(0.3, 1.1, 1.5)], [0.4, new Color(0.05, 0.45, 0.9)], [0, new Color(0.08, 0.1, 0.14)]], 2.5, 200));
    const normal = fwd.clone().setY(0.35).normalize();
    for (const p of tips) k.weld(p, normal, ground, dt, this.density);
  }

  /**
   * A Serf's jackhammer biting rock: grinding sparks, short thin bright strokes, white-yellow cooling to orange, thrown in
   * a fan from the bit, arcing up and falling back to the ground within a step or two, gone in a blink. No halo, no
   * sprite: streaks only, one draw call shared with the shots; fewer of them on low-end graphics. Call every frame.
   */
  drill(p: Vector3, dt: number): void {
    const n = Math.floor(dt * 55 * this.density) + (Math.random() < (dt * 55 * this.density) % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.12 + Math.random() * 0.38;
      const to = new Vector3(p.x + Math.cos(a) * r, p.y - 0.02, p.z + Math.sin(a) * r);
      const hot = Math.random();
      const color = hot < 0.35 ? 0xfff6d8 : hot < 0.75 ? 0xffc85a : 0xff8a2a;
      this.streaks.spawn(color, p, to, 0.12 + Math.random() * 0.14, 0.03, 0.05 + Math.random() * 0.05, 0.012 + Math.random() * 0.008, 1, 0.06 + Math.random() * 0.14);
    }
  }

  /** Light, steady smoke from a chimney or fire; call every frame. */
  ambient(p: Vector3, dt: number, dark: boolean, thick = 1): void {
    if (Math.random() < dt * 3 * thick) {
      // thick: a furnace's plume, more puffs, wider and denser, to read at the starting zoom
      this.spawn(this.tex.smoke, dark ? 0x3a3430 : 0xb8b0a4, p.clone().add(rnd(0.08)), new Vector3(0.25, 0.9, 0.1), 2.5, 0.15, thick > 1 ? 1.3 : 0.9, Math.min(0.7, (dark ? 0.45 : 0.3) * (thick > 1 ? 1.4 : 1)), 0, false);
    }
  }

  /** A drawn fire (render/firesheet.ts) kept burning this frame, under `key`; made the first time. */
  private sheet(key: string, n: number, at: Vector3, r: number, h: number, k: number, dt: number): void {
    let s = this.sheets.get(key);
    if (!s) this.sheets.set(key, (s = { f: new FireSheets(this.scene, n), seen: true }));
    s.seen = true;
    s.f.place(at, r, h, k, dt);
  }

  /**
   * A damaged building on fire; call every frame with its hp fraction. Below half its hp it smokes and burns
   * in one spot, more spots as it gets worse (fixed per building, from `seed`): layered flames (white-yellow
   * core, orange body, red tips), embers flying off, thick smoke rising from above the flames and drifting
   * with the wind, and a flickering glow on the ground.
   */
  burn(p: Vector3, hp: number, size: number, dt: number, seed = 0, isdaris = false): void {
    if (hp > 0.5) return;
    // Isdaris technology burns blue (plasma), with paler smoke.
    const c = isdaris ? FIRE.isdaris : FIRE.human;
    const spots = hp < 0.15 ? 3 : hp < 0.3 ? 2 : 1;
    const strength = Math.min(1, (0.5 - hp) * 3 + 0.35);
    for (let s = 0; s < spots; s++) {
      const a = ((seed * 2654435761 + s * 40503) % 1000) / 1000 * Math.PI * 2;
      const d = size * (0.12 + ((seed * 7 + s * 13) % 10) / 40);
      const at = p.clone().add(new Vector3(Math.cos(a) * d, ((seed + s * 3) % 5) * 0.08 * size, Math.sin(a) * d));
      // Flames: many short-lived licks rising fast, each layer smaller and hotter towards the base.
      // Flame sizes follow the building's: a Council burns bigger than a Grenier.
      const big = 0.5 + size * 0.22;
      if (Math.random() < dt * 40 * strength) {
        const w = rnd(0.12 * size);
        // Normal blending for the body and tips (additive washes out on bright sand), additive for the hot core.
        this.spawn(this.tex.flame, Math.random() < 0.5 ? c.body[0] : c.body[1], at.clone().add(w), new Vector3(0, 1.3 + Math.random() * 0.6, 0).add(rnd(0.25)), 0.6, big * (0.5 + 0.4 * strength), big * 0.15, 0.95, -0.6, false);
        this.spawn(this.tex.flame, c.core, at.clone().add(w).setY(at.y - 0.05), new Vector3(0, 1.0 + Math.random() * 0.5, 0), 0.35, big * (0.3 + 0.25 * strength), big * 0.08, 1, -0.4, true);
      }
      if (Math.random() < dt * 16 * strength) {
        this.spawn(this.tex.flame, c.tips, at.clone().add(rnd(0.15 * size)).setY(at.y + 0.3 * big), new Vector3(0, 1.6, 0).add(rnd(0.3)), 0.5, big * 0.35, big * 0.05, 0.85, -0.5, false);
      }
      // Embers: tiny sparks carried up and away by the heat.
      if (Math.random() < dt * 7 * strength) {
        this.spawn(this.tex.glow, Math.random() < 0.5 ? c.embers[0] : c.embers[1], at.clone().add(rnd(0.1)), rnd(0.7).setY(1.6 + Math.random() * 1.4), 1.2 + Math.random() * 0.8, 0.06, 0.02, 1, 0.15, true);
      }
      // Smoke: dark, thick, from above the flames, widening as it drifts downwind.
      if (Math.random() < dt * (4 + 6 * strength)) {
        const grey = Math.random() < 0.5 ? c.smoke[0] : c.smoke[1];
        this.spawn(this.tex.smoke, grey, at.clone().add(rnd(0.15)).setY(at.y + 0.5 + 0.5 * big), new Vector3(0.35 + Math.random() * 0.2, 0.9 + Math.random() * 0.5, 0.12), 3.2, 0.45, 1.8 + strength, 0.5 + 0.2 * strength, -0.05, false);
      }
      // A flickering warm glow where it burns.
      if (Math.random() < dt * 20) {
        this.spawn(this.tex.glow, c.glow, at.clone().setY(at.y - 0.1), new Vector3(), 0.12, size * 0.55 * strength * (0.8 + Math.random() * 0.4), size * 0.5 * strength, 0.22, 0, true);
      }
    }
  }

  /** Where a Lance-flammes' jet ends: from its nozzle through `aim`, `reach` far (flat), or where it meets the ground. */
  private flameEnd(nozzle: Vector3, aim: Vector3, reach: number): Vector3 {
    const line = aim.clone().sub(nozzle);
    line.multiplyScalar(reach / Math.max(0.2, Math.hypot(line.x, line.z)));
    const ground = heightAt(this.map, aim.x, aim.z) + 0.12;
    if (nozzle.y + line.y < ground && line.y < 0) line.multiplyScalar((nozzle.y - ground) / -line.y);
    return nozzle.clone().add(line);
  }

  /**
   * One frame of a Z Lance-flammes' jet: the burning buildings' painted flames run down it (render/zshots.ts), tongues
   * and dark smoke rise off its end, embers fly on past it, its light flickers on the ground and its foe.
   */
  private paintedJet(jet: { id: number; from: Vector3; to: Vector3; left: number; spill: number }, dt: number): void {
    const c = FIRE.human;
    const from = this.muzzle(jet.id) ?? jet.from;
    const on = jet.left > 0.22;
    this.zShots.jet(jet.id, from, jet.to, on, dt, heightAt(this.map, jet.to.x, jet.to.z));
    if (!on) return;
    const way = jet.to.clone().sub(from);
    const share = Math.min(1, 6 / this.jets.size);
    for (jet.spill += dt * 26 * share; jet.spill >= 1; jet.spill--) {
      const u = 0.8 + 0.2 * Math.random();
      const at = from.clone().addScaledVector(way, u).add(rnd(0.15));
      this.spawn(this.tex.tongue, c.body[Math.random() < 0.5 ? 0 : 1], at, way.clone().multiplyScalar(0.7).add(new Vector3(0, 0.9 + Math.random() * 0.5, 0)), 0.3 + Math.random() * 0.15, 0.5, 0.16, 0.7, -1, false);
    }
    if (Math.random() < dt * 16 * share) this.spawn(this.tex.smoke, c.smoke[Math.random() < 0.5 ? 0 : 1], from.clone().addScaledVector(way, 0.75 + 0.3 * Math.random()).setY(jet.to.y + 0.25), way.clone().multiplyScalar(0.25).add(new Vector3(0, 0.8 + Math.random() * 0.4, 0)), 1.2, 0.25, 0.9, 0.55, -0.05, false);
    if (Math.random() < dt * 14 * share) this.chips.spawn(from.clone().addScaledVector(way, 0.6 + 0.4 * Math.random()), way.clone().multiplyScalar(0.8).add(rnd(0.8)).setY(0.8 + Math.random()), 0.7, 0.022, c.embers[Math.random() < 0.5 ? 0 : 1], 3, 0.5, jet.to.y - 0.4);
    if (Math.random() < dt * 25) {
      const mid = from.clone().addScaledVector(way, 0.65);
      this.spawn(this.tex.glow, c.glow, mid.setY(heightAt(this.map, mid.x, mid.z) + 0.05), new Vector3(), 0.14, 1.1, 1.3, 0.12, 0, true);
    }
  }

  /**
   * The Drake's breath (the user, 2026-12-02: more real, then at one with the game's other fires): a stream of flame
   * from its jaws to its target in the burning buildings' own language (FIRE.human, the flame and glow sprites): a
   * small hot core at the mouth, a dull orange body swelling as it goes, deep red tips rising, dark smoke rolling off
   * its far end; where it strikes it spreads over the ground its splash's width (1), and a warm glow pulses there.
   */
  private breath(jet: { id: number; from: Vector3; to: Vector3; left: number; spill: number }, dt: number): void {
    const c = FIRE.human;
    const from = jet.from;
    const dir = jet.to.clone().sub(from);
    const reach = Math.max(0.3, dir.length());
    dir.divideScalar(reach);
    const side = new Vector3(-dir.z, 0, dir.x).normalize();
    // Strongest at first, dying away over its last tenths.
    const strength = Math.min(1, jet.left / 0.25);
    jet.spill += dt * 220 * strength * Math.min(1, 4 / this.jets.size);
    for (; jet.spill >= 1; jet.spill--) {
      // Born anywhere along the stream, as if already that far: a continuous jet, widening as it goes.
      const u = Math.pow(Math.random(), 0.85);
      const spread = 0.06 + 0.4 * u * Math.min(reach, 3);
      const at = from.clone().addScaledVector(dir, u * reach).addScaledVector(side, (Math.random() - 0.5) * spread * 2).add(new Vector3(0, (Math.random() - 0.5) * spread, 0));
      const left = 0.3 * (1 - u) + 0.14;
      const v = dir.clone().multiplyScalar((reach * (1 - u)) / left * 0.85).addScaledVector(side, (Math.random() - 0.5)).add(new Vector3(0, 0.5 + Math.random() * 0.6, 0));
      const w = 0.25 + 0.75 * u;
      const f = Math.random();
      if (u < 0.25 && f < 0.5) this.spawn(this.tex.flame, c.core, at, v, left * 0.8, w * 0.8, w * 0.4, 0.8, -0.8, true);
      // The painted tongue fills only the middle of its square: drawn larger than the drawn flame was.
      else this.spawn(this.tex.tongue, u > 0.75 && f < 0.4 ? c.tips : f < 0.5 ? c.body[0] : c.body[1], at, v, left, w * 1.6, w * 2.4, 0.95, -1.2, false);
    }
    // Dark smoke rolling off its far half, as off a burning building.
    if (Math.random() < dt * 20 * strength) {
      const at = from.clone().addScaledVector(dir, reach * (0.55 + Math.random() * 0.45)).add(rnd(0.25));
      this.spawn(this.tex.smoke, Math.random() < 0.5 ? c.smoke[0] : c.smoke[1], at, dir.clone().multiplyScalar(0.6).add(new Vector3(0, 0.9 + Math.random() * 0.5, 0)), 1.6, 0.35, 1.3, 0.5, -0.05, false);
    }
    // At its end: fire spreading over the ground round the target, and smoke rolling up.
    const ground = jet.to.clone().setY(heightAt(this.map, jet.to.x, jet.to.z) + 0.15);
    for (let i = Math.floor(dt * 40 * strength + Math.random()); i > 0; i--) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      const at = ground.clone().add(new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      this.spawn(this.tex.tongue, Math.random() < 0.5 ? c.body[0] : c.body[1], at, new Vector3(Math.cos(a) * 0.4, 1.1 + Math.random() * 0.6, Math.sin(a) * 0.4), 0.45, 0.6, 0.2, 0.95, -0.6, false);
    }
    if (Math.random() < dt * 14) this.spawn(this.tex.smoke, Math.random() < 0.5 ? c.smoke[0] : c.smoke[1], ground.clone().add(rnd(0.5)), rnd(0.3).setY(1 + Math.random() * 0.6), 2, 0.45, 1.6, 0.55, -0.05, false);
    // Soft warm glows, as the fires' (FIRE.human.glow), not white flashes.
    if (Math.random() < dt * 30) this.spawn(this.tex.glow, c.glow, from.clone(), new Vector3(), 0.08, 0.45, 0.6, 0.45 * strength, 0, true);
    if (Math.random() < dt * 25) this.spawn(this.tex.glow, c.glow, ground.clone().setY(ground.y + 0.2), new Vector3(0, 0.4, 0), 0.18, 1.1, 1.4, 0.3 * strength, 0, true);
  }

  private spawn(tex: Picture, color: number, pos: Vector3, vel: Vector3, life: number, size0: number, size1: number, alpha: number, gravity: number, additive: boolean): void {
    if (this.density < 1 && Math.random() > this.density) return; // render only: the simulation never sees it
    this.particles.spawn(MAX_PARTICLES * this.density, tex, color, pos, vel, life, size0, size1, alpha, gravity, additive);
  }

  /** A sprite that stays where it is drawn this frame only, at full opacity: laid out again every frame (never thinned
   * by the graphics level, or it would flicker). */
  /**
   * A god dying (the user, 04/12: a light exploding inwards, ~1.5 s), at its chest `at`, `h` tall; its body freezes,
   * turns white-gold and dissolves from its edges in (render/units.ts toLight). Rays and motes of light rush in from
   * all round to its chest, a core swells there, then shrinks to one very bright spark that hangs a moment
   * (GOD_SPARK_S), and goes out at once in a last flick of light.
   */
  /** A Drake géant hatching: its shell bursting in pale shards thrown out and falling, a warm flash, drops of the egg. */
  hatch(at: Vector3, size: number): void {
    // matter only (the user 08/12: « Pas de cercle de lumière au moment de la brisure »): the egg's fluid splashing out,
    // small bits of shell, no flash, no ring, no glows
    for (let i = 0; i < 26; i++) this.spawn(this.tex.smoke, i % 3 ? 0xb8ac78 : 0x8a7a50, at.clone().add(rnd(size * 0.6)), rnd(3.5 * size).setY(1.5 + Math.random() * 3), 0.9 + Math.random() * 0.5, 0.18 * size, 0.12 * size, 1, 9, false);
    for (let i = 0; i < 20; i++) this.chips.spawn(at.clone().add(rnd(size * 0.5)), rnd(3 * size).setY(1.5 + Math.random() * 2.5), 1 + Math.random() * 0.5, 0.03 + Math.random() * 0.04, i % 2 ? 0xc8e0a0 : 0x9ab870, 9, 0.5, heightAt(this.map, at.x, at.z) + 0.03); // down to the ground, the egg being in the air
  }

  /** A soldier raised by Isis, getting up: a column of white and blue rays rising round it, a wave of halo widening at
   * its feet (render/risecircle.ts). Nothing round Isis as she calls (the user 06/12). */
  raise(at: Vector3): void {
    this.raiseCircles.add(at, 0.95, 3.2, 2.2);
  }

  /** A god by its Porte after its Retour à Asgaard: a cyan ring opening at its feet and motes settling down onto it. */
  homeArrive(at: Vector3): void {
    this.ring(at.clone().setY(at.y + 0.1), 0x7ae8ff, 1.4, 0.7);
    for (let i = 0; i < 18; i++) this.spawn(this.tex.glow, i % 3 ? 0x9af0ff : 0xffffff, at.clone().add(rnd(0.9)).setY(at.y + 1.5 + Math.random() * 2), new Vector3(0, -1.8, 0), 0.8, 0.22, 0.06, 0.9, 0, true);
  }

  godFall(at: Vector3, h: number): void {
    this.falls.push({ at, h, age: 0, ray: 0.1 });
  }

  private godFalls(): void {
    // On render/units.ts's clock (real time, a hitch cut to a tenth), or the light ran ahead of the body it pours from.
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.fallClock) / 1000);
    this.fallClock = now;
    this.falls = this.falls.filter((f) => {
      f.age += dt;
      const { at, h } = f;
      const r0 = Math.max(1.6, h * 0.9);
      if (f.age < GOD_GATHER_S) {
        // Motes from anywhere round it, each timed to reach the chest as it fades.
        for (let n = Math.floor(dt * 110 + Math.random()); n > 0; n--) {
          const dir = rnd(1).normalize();
          dir.y = Math.abs(dir.y) * 0.8 - 0.2;
          const p = at.clone().addScaledVector(dir.normalize(), r0 * (0.6 + Math.random() * 0.5));
          const life = 0.25 + Math.random() * 0.3;
          this.spawn(this.tex.glow, Math.random() < 0.4 ? 0xffffff : 0xffd98a, p, at.clone().sub(p).divideScalar(life), life, 0.32, 0.08, 1, 0, true);
        }
        // Rays: a dashed streak rushing in along one line, a new one every few hundredths.
        if ((f.ray -= dt) <= 0) {
          f.ray = 0.035 + Math.random() * 0.03;
          const dir = rnd(1).normalize();
          dir.y = Math.abs(dir.y) * 0.9 - 0.15;
          dir.normalize();
          const speed = r0 * 4;
          for (let i = 0; i < 14; i++) {
            const d = r0 * (1.1 + i * 0.05);
            this.spawn(this.tex.glow, i < 4 ? 0xffffff : 0xffd98a, at.clone().addScaledVector(dir, d), dir.clone().multiplyScalar(-speed), d / speed, 0.3 - i * 0.012, 0.1, 1 - i * 0.05, 0, true);
          }
        }
        // The core it all pours into, swelling.
        const k = f.age / GOD_GATHER_S;
        this.hold(this.tex.glow, 0xffd98a, at, 0.4 + 1.4 * k, 0.5 + 0.45 * k, dt, true);
        this.hold(this.tex.glow, 0xffffff, at, 0.2 + 0.4 * k, 0.6 + 0.4 * k, dt, true);
        return true;
      }
      if (f.age < GOD_GATHER_S + GOD_SPARK_S) {
        // Drawn tight into one spark, very bright, quivering a little.
        const k = Math.min(1, (f.age - GOD_GATHER_S) / 0.08);
        const q = 1 + 0.12 * Math.sin(f.age * 90);
        this.hold(this.tex.glow, 0xffd27a, at, (1.8 - 1.0 * k) * q, 0.85, dt, true);
        this.hold(this.tex.glow, 0xffffff, at, (0.6 - 0.25 * k) * q, 1, dt, true);
        return true;
      }
      if (!f.done) {
        // Out, all at once: a last flick of light, nothing on the ground (the user, 04/12: no impact there).
        f.done = true;
        this.spawn(this.tex.glow, 0xfff2d0, at, new Vector3(), 0.12, 2.2, 0.4, 0.9, 0, true);
      }
      return false;
    });
  }

  private hold(tex: Picture, color: number, pos: Vector3, size: number, alpha: number, dt: number, additive: boolean): void {
    this.particles.spawn(MAX_PARTICLES, tex, color, pos, new Vector3(), dt * 1.5, size, size, alpha, 0, additive, true);
  }

  update(dt: number): void {
    FLASH_LATER.clear(); // Unit sync has taken the flashes for this frame.
    this.sinceTick += dt;
    if (this.ticksSince) {
      this.tickLen += (Math.min(0.25, this.sinceTick / this.ticksSince) - this.tickLen) * 0.1;
      [this.sinceTick, this.ticksSince] = [0, 0];
    }
    this.godFalls();
    this.repairBeams(dt);
    this.raiseCircles.step(dt);
    this.groundFx.step(dt);
    this.tethers.step(dt);
    this.fans.step(dt);
    this.shafts.step(dt);
    this.deathBeams.step(dt);
    this.orbitals.step(dt);
    this.zShots.step(dt);
    this.wakes.step(dt);
    this.chips.step(dt);
    this.weldSparks.step(dt);
    this.reapSparks?.step(dt);
    this.nets.step(dt);
    this.charts.step(dt);
    this.pulses.step(dt);
    this.stasis.step(dt);
    this.miasma.step(dt);
    this.gas.step(dt);
    this.rocketTrails.step(dt);
    this.fronts.step(dt);
    this.owls.step(dt);
    this.crests.step();
    this.courroux = Math.max(0, this.courroux - dt);
    for (const [id, left] of CASTING) left > dt ? CASTING.set(id, left - dt) : CASTING.delete(id);
    for (const [id, left] of RAISING) left > dt ? RAISING.set(id, left - dt) : RAISING.delete(id);
    this.whiteHot = Math.max(0, this.whiteHot - dt * 1.1);
    hammerWhite.value += (Math.max(this.wasCharged.size ? 0.75 : 0, this.whiteHot) - hammerWhite.value) * Math.min(1, dt * 8);
    for (const [id, age] of ARRIVING) {
      age + dt < ARRIVAL.sweep + ARRIVAL.solid ? ARRIVING.set(id, age + dt) : ARRIVING.delete(id);
      if (age + dt >= 0) LEFT.delete(id);
    }
    for (const l of this.later) if ((l.t -= dt) <= 0) l.fn();
    this.later = this.later.filter((l) => l.t > 0);
    for (const jet of this.jets.values()) {
      jet.left -= dt;
      // out of its gun as it follows its foe (units.ts aimWeapon), not only where the last shot went
      const [nozzle, aim] = jet.reach ? [this.muzzle(jet.id), this.gunPoint(jet.id)] : [];
      if (nozzle && aim) jet.to = this.flameEnd(nozzle, aim, jet.reach!);
      if (jet.left <= 0) this.jets.delete(jet.id);
      else if (jet.breath) this.breath(jet, dt);
      else this.paintedJet(jet, dt);
    }
    if (this.eye) {
      this.particles.update(dt, this.eye);
      this.flyParts.update(dt, this.eye);
    }
    this.mists = this.mists.filter((m) => {
      const head = (m.left -= dt) > 0 && this.muzzle(m.id);
      if (head) this.tethers.put(m.key, head, m.to, 0x9a4aff, 1.0, 1, false, 0.4);
      return !!head;
    });
    this.streaks.update(dt);
    this.skips = this.skips.filter((k) => {
      if ((k.left -= dt) > 0) return true;
      const to = k.at.clone().addScaledVector(k.way, 0.06 + Math.random() * 0.12);
      this.streaks.spawn(Math.random() < 0.5 ? 0xffb040 : 0xff7a20, k.at, to, 0.06 + Math.random() * 0.05, 0.02, 0.04, 0.008, 0.9, 0.03 + Math.random() * 0.03);
      return false;
    });
    this.lobs = this.lobs.filter((l) => this.flyLob(l, dt));
    this.meteors = this.meteors.filter((m) => this.meteor(m, dt));
    this.sands = this.sands.filter((sd) => {
      if ((sd.left -= dt) <= 0) {
        if (sd.ribbon) (sd.ribbon.busy = false), this.scene.remove(sd.ribbon.mesh);
        return false;
      }
      // from its mouth as it is now: the Sphinx turns to its foe as it breathes, and the stream follows its head
      const mouth = this.hand(sd.id, 0, 0, 0, 0);
      if (mouth) (sd.from.copy(mouth), (sd.out = this.mouthDir(sd.id) ?? sd.out));
      // and onto its foe as it is now (the user, 06/12): the stream sweeps after a foe on the move, not where it stood
      // when the breath began; kept where it was once the foe is out of reach or gone
      const foe = this.foeAt(sd.id);
      if (foe) sd.to.lerp(foe.setY(foe.y + (sd.lift ?? 0)), Math.min(1, dt * 12));
      const reach = Math.max(0.3, sd.to.distanceTo(sd.from));
      const aim = sd.to.clone().sub(sd.from).normalize();
      // The stream leaves the mouth along the head, then bends down onto its foe: a curve through a point ahead of the
      // mouth (straight to the foe when the mouth is not known). The mouth's way is held towards the foe, never
      // backwards, so no grain pours out behind the Sphinx when its head is turned.
      const facing = sd.out?.dot(aim) ?? 0;
      const out = sd.out && facing > 0.3 ? sd.out.clone().lerp(aim, 0.35).normalize() : aim;
      const bend = sd.from.clone().addScaledVector(out, reach * 0.45);
      // The breath itself: a ribbon of fine gold grains in a shader (render/sandribbon.ts), one draw call while it pours.
      if (!sd.ribbon) {
        sd.ribbon = this.ribbons.find((r) => !r.busy) ?? (this.ribbons.length < 16 ? (this.ribbons.push(new SandRibbon()), this.ribbons[this.ribbons.length - 1]) : undefined);
        if (sd.ribbon) (sd.ribbon.busy = true), this.scene.add(sd.ribbon.mesh);
      }
      const age = BREATH_S - sd.left;
      sd.ribbon?.set(sd.from, bend, sd.to, performance.now() / 1000, Math.min(1.08, age / 0.14), Math.min(1, sd.left / 0.3), this.density < 0.75);
      const along = (u: number) => sd.from.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(bend, 2 * u * (1 - u)).addScaledVector(sd.to, u * u);
      const tangent = (u: number) => bend.clone().sub(sd.from).multiplyScalar(1 - u).addScaledVector(sd.to.clone().sub(bend), u).normalize();
      // a few big soft spangles drifting in the stream (the pictures' bokeh), and a thin gold haze
      for (let n = Math.floor(dt * 16 + Math.random()); n > 0; n--) {
        const u = 0.15 + Math.random() * 0.8;
        this.spawn(this.tex.glow, Math.random() < 0.5 ? 0xffd070 : 0xffe6a8, along(u).add(rnd(0.1 + 0.25 * u)), tangent(u).multiplyScalar(2.5).add(rnd(0.3)), 0.35, 0.09 + Math.random() * 0.08, 0.05, 0.6, 0, true);
      }
      if (Math.random() < dt * 20) {
        const u = 0.3 + Math.random() * 0.7;
        this.spawn(this.tex.glow, 0xffb040, along(u), tangent(u).multiplyScalar(2), 0.3, 0.45 + u * 0.4, 0.7 + u * 0.4, 0.14, 0, true);
      }
      // where it lands: gold sparks thrown on and dying (forward and up only), and sand dust settling slowly
      const end = tangent(1);
      for (let n = Math.floor(dt * 45 + Math.random()); n > 0; n--) {
        const v = end.clone().multiplyScalar(0.6 + Math.random()).add(rnd(0.9)).setY(0.5 + Math.random() * 1.2);
        if (v.dot(aim) < 0) v.addScaledVector(aim, -2 * v.dot(aim));
        this.spawn(this.tex.glow, Math.random() < 0.5 ? 0xffd870 : 0xffe8a8, sd.to.clone().add(rnd(0.12)), v, 0.3 + Math.random() * 0.3, 0.08, 0.01, 0.7, 4, true);
      }
      if (Math.random() < dt * 12) this.spawn(this.tex.smoke, Math.random() < 0.5 ? 0xd8b880 : 0xc8a060, sd.to.clone().add(rnd(0.3)), rnd(0.6).addScaledVector(aim, 0.4).setY(0.3), 1.4, 0.3, 0.9, 0.5, 0.3, false);
      return true;
    });
    this.tunnels = this.tunnels.filter((b) => {
      b.age += dt;
      const k = Math.min(1, b.age / b.flight);
      const len = b.from.distanceTo(b.to);
      if (k < 1 || b.mark >= 0) {
        // The earth heaves over him as he goes (the user's mock-up A of run 1, « sol fendu + traînée »): a ridge of
        // loose earth left along his way, lump after lump, a little dust over its head.
        const side = new Vector3(-(b.to.z - b.from.z), 0, b.to.x - b.from.x).normalize();
        for (; b.mark < k * len; b.mark += 0.11) {
          const u = b.mark / Math.max(0.01, len);
          const c = b.from.clone().lerp(b.to, u).addScaledVector(side, Math.sin(u * 9 + b.id) * 0.12);
          for (let i = 0; i < 4; i++) {
            const off = (Math.random() - 0.5) * 0.5;
            const at = c.clone().addScaledVector(side, off);
            const floor = heightAt(this.map, at.x, at.z) + 0.04 + (0.25 - Math.abs(off)) * 0.45;
            at.y = floor;
            this.chips.spawn(at, new Vector3(0, 0.5 + Math.random() * 0.8, 0), 4.5 + Math.random() * 2 + (1 - u) * 0.5, 0.1 + Math.random() * 0.12, b.earth[i === 1 ? 1 : 0], 9, 0.65, floor);
          }
        }
        const head = b.from.clone().lerp(b.to, k);
        head.y = heightAt(this.map, head.x, head.z);
        if (k < 1) this.hold(this.tex.smoke, b.earth[0], head.clone().setY(head.y + 0.25), 0.7, 0.25, dt, false);
      }
      if (k < 1) return true;
      // Up he comes: a heap of earth breaks open (once), and he rises out of it in half a second.
      if (b.mark >= 0) {
        b.mark = -1;
        this.heap(b.to, b.earth, 1.05, 46);
      }
      const up = Math.min(1, (b.age - b.flight) / 0.55);
      if (up >= 1) return void UNDERGROUND.delete(b.id), false;
      UNDERGROUND.set(b.id, 3.2 * (1 - up) * (1 - up));
      return true;
    });
    this.burrows = this.burrows.filter((b) => {
      b.age += dt;
      if (b.age < 0) return true; // the branch still on its way into the ground
      const k = Math.min(1, b.age / b.flight);
      const head = b.from.clone().lerp(b.to, k);
      // The root's head winds under the ground: off the line in waves.
      const side = new Vector3(-(b.to.z - b.from.z), 0, b.to.x - b.from.x).normalize();
      head.addScaledVector(side, Math.sin(k * Math.PI * 3) * 0.35);
      head.y = heightAt(this.map, head.x, head.z);
      if (k < 1) {
        // The ground heaves over it: clods and dust thrown up, a dark crack left behind.
        for (let i = 0; i < 2; i++) this.spawn(this.tex.smoke, i ? 0x4a3420 : 0x7a5a38, head.clone().add(rnd(0.15)).setY(head.y + 0.1), rnd(0.8).setY(1.2 + Math.random()), 0.6, 0.16, 0.1, 1, 8, false);
        this.hold(this.tex.smoke, 0x6a4a2c, head.clone().setY(head.y + 0.15), 0.8, 1, dt, false);
        this.hold(this.tex.smoke, 0xa8865a, head.clone().setY(head.y + 0.3), 0.45, 1, dt, false);
        if (b.age - b.mark > 0.04) {
          b.mark = b.age;
          this.decal(head.clone().setY(head.y + 0.03), 0.4, 0x2a1a0e, 4);
        }
        return true;
      }
      // Out they burst under the foe: three lianas winding up round it, earth flying.
      this.vines.push({ obj: this.lianas(head, Math.max(b.top - head.y, 0.5) + 0.35), age: 0 });
      for (let i = 0; i < 14; i++) this.spawn(this.tex.smoke, i % 2 ? 0x4a3420 : 0x6a5a38, head.clone().add(rnd(0.3)).setY(head.y + 0.2), rnd(1.5).setY(2.5 + Math.random() * 1.5), 0.9, 0.3, 0.18, 1, 7, false);
      return false;
    });
    this.vines = this.vines.filter((v) => {
      v.age += dt;
      // up round the foe in 0.35 s, wrung tight a moment, then drawn back down into the ground by 1.6 s
      const f = v.age < 0.35 ? 1 - (1 - v.age / 0.35) ** 2 : v.age < 1.1 ? 1 : 1 - MathUtils.smoothstep(v.age, 1.1, 1.6);
      v.obj.children.forEach((c, i) => {
        const fi = f * (1 - 0.06 * i);
        vineGrow((c as Mesh).geometry as TubeGeometry, fi);
        for (const th of c.children) th.visible = th.userData.u <= fi;
      });
      v.obj.rotation.y = 0.25 * Math.min(1, v.age / 0.9); // tightening
      if (v.age < 1.6) return true;
      this.scene.remove(v.obj);
      v.obj.children.forEach((c) => (c as Mesh).geometry.dispose());
      return false;
    });
    this.arrowMagic(dt);
    this.gust = this.gust.filter((g) => {
      if ((g.left -= dt) > 0) return true;
      // A wisp of air, white and see-through, drifting on with the wind, growing as it fades.
      this.spawn(this.tex.smoke, 0xf4f8ff, g.at, g.way.clone().multiplyScalar(2.5).add(new Vector3(0, 0.3, 0)), 0.6, 0.25, 0.7, 0.4, 0, false);
      this.spawn(this.tex.glow, 0xffffff, g.at, g.way.clone().multiplyScalar(3), 0.25, 0.15, 0.3, 0.35, 0, true);
      if (g.leaf) this.spawn(this.tex.smoke, Math.random() < 0.5 ? 0x8a9a40 : 0x9a7a50, g.at.clone().add(rnd(0.2)), g.way.clone().multiplyScalar(3).add(rnd(1).setY(1)), 0.8, 0.08, 0.08, 1, 2, false);
      return false;
    });
    this.vials = this.vials.filter((v) => {
      v.age += dt;
      const k = Math.min(v.age, v.flight);
      v.obj.position.copy(v.from).addScaledVector(v.vel, k).setY(v.from.y + v.vel.y * k - 7 * k * k);
      v.obj.rotation.x += v.spin.x * dt;
      v.obj.rotation.y += v.spin.y * dt;
      v.obj.rotation.z += v.spin.z * dt;
      if (v.age < v.flight) return v.trail?.(v.obj.position, dt), true;
      this.scene.remove(v.obj);
      for (const m of v.own) m.dispose();
      v.then();
      return false;
    });
    this.raising = this.raising.filter((r) => {
      r.age += dt;
      const up = Math.max(0, Math.min(1, r.age / 0.9));
      if (up >= 1) return void UNDERGROUND.delete(r.id), false;
      UNDERGROUND.set(r.id, 3.2 * (1 - up) * (1 - up));
      return true;
    });
    this.drops.step(dt);
    this.holos.step(dt);
    this.burrowMarks.step();
    this.smokeWalls.step(dt);
    this.scaffolds.step(dt);
    this.locks.step(dt, this.eye);
    this.corrosion = this.corrosion.filter((c) => {
      if (c.age < 0) return (c.age += dt), c.mesh.scale.setScalar(0.001), true;
      c.age += dt;
      const g = Math.min(1, c.age / c.grow);
      const fade = 1 - Math.max(0, (c.age - 6) / 2.5);
      if (fade <= 0) {
        this.scene.remove(c.mesh);
        (c.mesh.material as MeshBasicMaterial).dispose();
        return false;
      }
      // a stain spreads out; a run creeps down the wall from it
      if (c.run) c.mesh.scale.set(c.size * 0.35, c.size * (0.3 + 1.7 * g), 1);
      else c.mesh.scale.setScalar(c.size * (0.3 + 0.7 * Math.sqrt(g)));
      (c.mesh.material as MeshBasicMaterial).opacity = 0.9 * Math.min(1, c.age / 0.3) * fade;
      // pale fumes off what it eats, while it eats
      if (!c.run && c.age < 5 && Math.random() < dt * 2.5) this.spawn(this.tex.smoke, 0xd4e4b8, c.at.clone().add(rnd(0.08)), new Vector3(0, 0.45, 0), 1.3, 0.12, 0.5, 0.4, 0, false);
      return true;
    });
    this.stuck = this.stuck.filter((st) => {
      if ((st.left -= dt) > 0) return true;
      this.scene.remove(st.obj);
      return false;
    });
    this.frost = this.frost.filter((f) => {
      if ((f.left -= dt) > 0) return true;
      if (f.impact) {
        // Frost bursting where it hits: a white flash, crystals flying, a pale ring of rime on the ground.
        this.flash(f.at, 0x9ad8ff, 1.4);
        for (let i = 0; i < 12; i++) this.spawn(this.tex.glow, i % 2 ? 0xffffff : 0x9ad8ff, f.at.clone(), rnd(2.2).setY(1 + Math.random() * 1.5), 0.6, 0.14, 0.04, 1, 7, true);
        this.ring(f.at.clone().setY(heightAt(this.map, f.at.x, f.at.z) + 0.05), 0xd8f0ff, 0.7, 0.8);
        for (let i = 0; i < 4; i++) this.spawn(this.tex.smoke, 0xe8f4ff, f.at.clone().add(rnd(0.3)), rnd(0.3).setY(0.2), 1.4, 0.3, 0.8, 0.6, 0, false);
      } else {
        // An ice shard falling off the bolt, a wisp of cold mist.
        this.spawn(this.tex.glow, 0xe8f8ff, f.at.clone(), rnd(0.6).setY(-0.2), 0.5, 0.12, 0.06, 1, 6, true);
        this.spawn(this.tex.smoke, 0xd8ecff, f.at.clone().add(rnd(0.1)), new Vector3(0, 0.3, 0), 1, 0.15, 0.45, 0.5, 0, false);
      }
      return false;
    });
    this.quake = Math.max(0, this.quake - dt * 3.5);
    this.hits = this.hits.filter((h) => {
      if ((h.left -= dt) > 0) return true;
      this.spawn(this.tex.glow, 0xffffff, h.at, new Vector3(), 0.1, 0.2, 0.45, 1, 0, true);
      this.spawn(this.tex.glow, h.color, h.at, new Vector3(), 0.22, 0.25, 0.7, 0.9, 0, true);
      for (let i = 0; i < 3; i++) this.spawn(this.tex.glow, h.color, h.at.clone(), rnd(2).setY(1 + Math.random()), 0.25, 0.1, 0.02, 1, 9, true);
      return false;
    });
    this.decals = this.decals.filter((d) => {
      d.age += dt;
      (d.mesh.material as MeshBasicMaterial).opacity = 0.6 * Math.min(1, (d.life - d.age) / (d.life * 0.3));
      if (d.age < d.life) return true;
      this.scene.remove(d.mesh);
      (d.mesh.material as MeshBasicMaterial).dispose();
      return false;
    });
    this.debris = this.debris.filter((d) => {
      d.age += dt;
      d.vel.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      const ground = heightAt(this.map, d.mesh.position.x, d.mesh.position.z);
      if (d.mesh.position.y < ground) {
        d.mesh.position.y = ground;
        d.vel.multiplyScalar(0.3);
        d.vel.y = Math.abs(d.vel.y) * 0.3;
      }
      if (d.age < 6) return true;
      this.scene.remove(d.mesh);
      return false;
    });
  }
}

/** The light of the magic along Apollon's arrows: white since 21/12 (421, the user: « tout en blanc »), violet before. */
const ARROW_LIGHT = 0xffffff;

function rnd(r: number): Vector3 {
  return new Vector3((Math.random() - 0.5) * 2 * r, (Math.random() - 0.5) * 2 * r, (Math.random() - 0.5) * 2 * r);
}
