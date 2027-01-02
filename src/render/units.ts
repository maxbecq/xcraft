import { FACES_US, YAW as CAMERA_YAW } from '../camera';
import { BODIES, footOf, onAlmond, onBody, ontoFoot } from './foot';
import { GaiaGrass } from './grass';
import { glow as glowShell } from './rechargeglow';
import { clawArm, poseClaw, spinFins, spinHorns } from './zfx';
import { runeDialMaterial, runeReach } from './rune-ring';
import { castsGlow, GroundGlow } from './groundglow';
import { occluder, unxray, veils, xrayable } from './xray';
import { ZBase } from './zbase';
import {
  Quaternion, type TubeGeometry, Sprite, SpriteMaterial, ConeGeometry, Euler, CanvasTexture,
  AdditiveBlending, Box3, Matrix4, MeshStandardMaterial, Plane, BufferAttribute, DoubleSide, BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Vector3, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  Object3D, Raycaster, AnimationMixer, Color, ShaderMaterial, type AnimationClip, type KeyframeTrack, LoopOnce, SkinnedMesh, Sphere, RingGeometry, SphereGeometry, OctahedronGeometry, TetrahedronGeometry, BufferGeometry, type Material, type Scene, Points, PointsMaterial,
  MathUtils, PlaneGeometry, InstancedMesh, IcosahedronGeometry, LinearFilter, MeshPhysicalMaterial,
} from 'three';
import { GLTFLoader, SMALL } from './gltf';
import { PLACE_MARKS } from './module-places';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { stableShadowDepth } from './shadowdepth';
import { abilitiesOf, type BuildingDef, COUNCIL_SCALE, cultureOf, DEFS, HARVEST, isGod, isMelee, KIT, LOOK_SCALE, LOOKS, MINOTAURE_ROI, type UnitDef, type UpgradeDef, WEAPONS } from '../data';
import { armillaries, assemblerFx, floaters } from './life';
import { materialise, materialiseEnd, materialiseStep } from './materialise';
import { isLite } from './textures';
import { WARP_FORM_S, WARP_S, WARP_SPARK_S, warpEdge, warpGold } from './warpin';
import { reshapeEnd, reshapeStart, reshapeStep } from './reshape';
import { COMING } from './firstdraw';
import { Scaffold } from './scaffold';
import { EVOLVED, EVOLVED_PARTS, GROUNDED, HOIST_AT, HOIST_FIRST, HOIST_NODES, OWN_PARTS, PARTS_FROM, SCAFFOLDED, scaffoldModel, scaffoldOf, siteFiles, siteModels, siteState } from './site-states';
import { zmorphEnd, zmorphStart, zmorphStep } from './zmorph';
import { BLOOM_S, type Growing, grow, growEnd, growStep, grows, OPEN } from './grow';
import { swell, swellEnd, swellStep } from './swell';
import { currentBiome, groundAlbedo } from '../terrain';
import { layPool } from './deposits';
import { brokenAt, faultsOn, lightsOf, oreAt, PIT_DEPTH } from './faults';
import { airLift, FLY_HEIGHT, type GameMap, flyAt, heightAt, LEVEL_HEIGHT, tileAt } from '../map';
import { FP, GAME_SPEED, TICK_RATE, ticks, toFp } from '../sim/fixed';
import { against, trebuchetAt } from '../sim/combat';
import { type Entity, type World, flies, soars, type Shot } from '../sim/world';
import { onPalette, palette } from '../access';
import { ADJUSTED } from '../adjusted';
import { branchSlap, slapEnd, treeShot } from './branchslap';
import { MINERAL_VARIANTS, serpentShape, serpentSkins, teamMaterials, TEAM_COLORS, veinTime, neutral, ore, templates, SHARED, free, owned, CHARACTERS, model, CLIP, skinClock, hasModel, hasResearched, holdShield, showResearched, turnBone, standsFor } from './models';
import { type BakedBones, bakedOf } from './bakedbones';
import { crumble, findRig, stepRig, type Rig } from './godrig';
import { BOW_PACE, BOW_TURN, bowLine, layBow, levelBow, PLESIO_LAID, plesioBow, type PlesioBow, stepBow } from './plesiobow';
import { diveEnd, diveStart, diveStep, PULL_REST } from './rootdive';
import { vineGeometry, vineGrow } from './vine';
import { Serpent, type SerpentState } from './serpent';
import { THOR_HEAD_LENGTH, THOR_SHAFT } from './thorhammer';
import { setHolo } from './holo';
import { Cocoon } from './cocoon';
import { Uplink } from './uplink';
import { ZShell } from './zshell';
import { ZFold } from './zfold';
import BALANCE from '../balance.json';
import { smoothstep, GAIT_SWING, gaitCycle, insectLegs, legRig, WALK_STRIDE, STAND_PACE, play, stepGait, walk, strideApart, walkCrouch, plantFoot, scuttle, spiderBeats, tuckLeg } from './gait';
import { ARRIVAL, ARRIVING, singe, BRANCH_S, CASTING, LUNGES, SHIFT_LINES, UPROOTS, RUINS, WRECKS, CRASHES, ENGULF, STONE_LINES, UPLINK_PULSE, SLITS, SLIT_OUT, GATE_OUT, GATE_SHUT, FACE_TO, obusFacing, KIT_LANDS, LEFT, lobLaunch, knownDouble, seeThrough, UNDERGROUND, VIAL_THROW, MINE_DROPS, FLASH_LATER, LASER_ON, AURA, RAISING, MIASMA, golemMelee } from './effects';
import { breakUpSteps, type Camp, campOf, shard, sliceSteps } from './blast';
import { climbCliff, HULLS, newClimb } from './cliffclimb';
import { ghost, type View, type KitArm, type Spindle, SPINDLE_CASTS, FLAME_SWING, SPINDLE_CHARGE, FLASH_S, hitTint, toCorpse, toGhost, fromGhost, unflash, setAura, setCloak, type CloakEdge, setPhaseHolo, setStone, stoneLine, dropCorpse, STONE_S } from './views';
import { Batcher } from './batch';
import { ZFeet } from './zfoot';
import { scaffoldMaterial, buildingSite, siteDust, POOLS, PLAZAS, plaza, pool, FOOT_REACH, footShadow, contactShadow, ContactShadows, podDock, bendDock, dockArm } from './sites';
import { dropTexture, spark, reserveFx, assimFx, centreFx, forgeFx, optimFx, centreKFx, researching, artefactFx, thrusterFx, spyEyeFx, wingFx, wellFx, primordialFx, fontaineFx, rallyFlag, animateRally, gridStep } from './unitfx';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { CROWN_OUT, DIAL_RATIO, dialMaterial, haloBand, RIM_SPEED, RING_LINE, ringLook, ringSides, type RingState, TICK_GAP, TICK_LONG } from './dial';

// Kept for main.ts, which imports them from here.

/** Turning speed of units, in radians per second. */
const TURN_SPEED = 9;
/** The Char Pégase's cannon (tools/meshy/engins612.mjs canon): how low and high it tilts, and how far round its turret
 * brings it (`arc`), clear of its hull: past that, the hull's rear is in its way and comes round first (rad). */
const CANNON = { low: [-0.53], up: 0.5, arc: 2.05 };
/** A unit's turret, found once, its cannon's hinge in it if it tilts (aimWeapon). */
export function turretOf(model: Object3D): Object3D | null {
  return once(model.userData, 'turret', () => {
    const turret = model.getObjectByName('zturret');
    const hinge = turret?.getObjectByName('zcanon');
    if (hinge) Object.assign(turret!.userData, { hinge, ...CANNON });
    return turret;
  });
}
/** The Baliste's, turning to its Tir d'obus's zone, `off` still to go (rad/s): eased at both ends, a half-turn in 1.5 s of the 2.1 it charges. */
export const obusTurn = (off: number, k: number): number => 3 * Math.min(1, 0.15 + k * 6, 0.12 + off * 2);
/** The Retour à Asgaard: how long before it goes the god turns little by little to a hologram fading out (s), and how
 * long by the Porte its hologram takes to come up and turn solid (the user 19/12: « apparition / disparition plus
 * progressive »). */
const HOME_FADE_S = 1.4;
const HOME_COME_S = 1.5;

/** Turns angle `from` towards `to` by at most `max`, the short way round. */
function turnToward(from: number, to: number, max: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}
export const UNIT_SCALE = 1.65;
/**
 * The gods drawn at 80 % of their former size (the user, 05/12: their size made them hard to pick and made Thor step
 * back far to strike), their sim radius cut to match (data.ts); `?dieux=1` draws them as before, to compare. What is measured on the
 * drawn body follows (ring, picking, bars, Thor's stand-off, aims).
 */
const GOD_SIZE = (() => {
  const k = typeof location === 'undefined' ? NaN : Number(new URLSearchParams(location.search).get('dieux'));
  return k >= 0.3 && k <= 1.5 ? k : 0.8;
})();
/** The drawn god against its sim radius, set for 0.8 (1 but under `?dieux=`): what is sized off the radius (ring, hand). */
const GOD_DRAWN = GOD_SIZE / 0.8;

/** Ring colours by role (ours green, an enemy's red, an ally's cyan, a neutral's yellow, or the colour-blind palette's:
 * access.ts), one Color each shared by every ring and dial of that role, so a new palette recolours them all at once. */
const ROLE_COLORS = { own: new Color(), enemy: new Color(), ally: new Color(), neutral: new Color() };
const paintRoles = () => {
  for (const k of Object.keys(ROLE_COLORS) as (keyof typeof ROLE_COLORS)[]) ROLE_COLORS[k].setHex(palette()[k]);
};
paintRoles();
onPalette(paintRoles);
const ring = (role: keyof typeof ROLE_COLORS, opacity: number) => {
  const m = new MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, blending: AdditiveBlending });
  m.color = ROLE_COLORS[role];
  return m;
};
const RINGS = {
  own: [ring('own', 0.95), ring('own', 0.22)],
  enemy: [ring('enemy', 0.95), ring('enemy', 0.22)],
  ally: [ring('ally', 0.95), ring('ally', 0.22)],
  neutral: [ring('neutral', 0.95), ring('neutral', 0.22)],
};
/** How long the ring of an order's target stays lit (ms). */
const TARGET_FLASH_MS = 400;
/** A selection ring's radius (tiles): its own for squat wide buildings, else from the body's radius. */
/** A Dieux unit's light on the ground, its reach as a share of its selection ring's radius (it has no edge: it fades out). */
const GLOW_R = 1.7;
export const ringRadius = (e: { type: string; radius: number; def: { kind: string } }) => RING_RADIUS[e.type] ?? (e.radius / FP) * (e.def.kind === 'unit' ? 1.5 : 1.1) * (isGod(e.def) ? GOD_DRAWN : 1);

/**
 * Selection ring radius (tiles) for squat buildings that fill their footprint: from the camera's low pitch the body
 * hides the back of a ring drawn hugging it, so the ring looks pushed toward the viewer; a wider one shows all round.
 */
// The Grand Conseil (0.9.151): its tall belfry (since a dome), 6 tiles up, hid the back of the usual ring (2.2): one round its
// footprint's corners instead (the user's remark 105, 2026-11-24). The Conseil des échevins below it is the same
// model, 4.1 by 3.8 across (corners 2.8 out), over its whole 4-tile footprint: the same ring (remark 120, 2026-11-26).
// In step with their drawn size since (LOOK_SCALE), the Conseil Itinérant's too (1.5 × its radius before).
// The Fable Obélisque's terrace (4.7 across, corners 3.3 out) hid the usual one (2.2) all but entirely (QA B2, 2026-11-27).
// Models wider than their footprint's usual ring (1.1 × half the footprint), measured from their files and their
// LOOK_SCALE (2026-11-28, the user's remark on the Grenier à silo): the ring 1.2 × their widest half, as on the Grenier
// or the Caserne. Grenier à silo 2.2 by 1.9 across; Créaturium 2.8 across, × 1.3;
// Intelligence suprême 4.3 across, its hoses' ends (rebuilt from its painting, 753).
// The Portail's hugs its body alone, 3 across, and passes over its modules' platforms, 0.5 high (RING_LIFT, RING_OVER): they have rings of their
// own (the user, 22/12).
// The Émetteur's slab is about 1.3 across from its middle (emetteur-meshy.glb, the same under the Déflecteur and the Pylône
// sanglant): its ring 1.2 × that, round the slab (the user, 09/12).
// The planted Furieux's socle has a 1.42 radius (its model is scaled up past the Branche's): its ring round it, not under it, clear of it once lowered (RING_LIFT; the user, 04/12).
// The Minotaure's 1.5 × its radius (0.4) hugged its bulky body: as roomy round it as round the Immortel and the Titan,
// in step with its drawn size (the user, 06/12).
// The Drake's ring hugs its drawn wings, not its sim radius (the balancer 05/12: « zone de sélection trop grande »);
// the Drake géant's in step with its drawn size (LOOK_SCALE).
// Z base units (the user, 11/12: « cercle de sélection à revérifier, notamment drone d'attaque »): round the body drawn
// (UNIT_SCALE over its model), legs and hull included, not the sim radius × 1.5 they spilled out of (the Espion's, too wide).
// The Drone built in Blender (c04521e4) reaches 0.74 out: its ring 0.75. The Octopode rebuilt (22/12) reaches 1.97: its ring 1.9.
// The Coléoptère built in Blender (22/12) reaches 0.81 out at its wings: 0.95, past their tips and its nose gun.
const Z_RING: Record<string, number> = { coleoptere: 0.95, dronecombat: 0.8, drone: 0.75, zespion: 0.42, quadripode: 1.05, hexapode: 1.15, octopode: 1.9, mastodonte: 1.8, barge: 1.3 };
// Point 383 (the user, 19/12): the Isdaris Créature's ring at 0.55 (its legs reach past its usual 0.45); the Chimère's
// hoop spans 1.14 out, past its usual 0.675: 1.2 × that, as for the buildings wider than their ring; the Voyageur's
// dome 1.17 out, past its usual 1.05: 1.2 × that too; the Assassin's 0.45, under its usual 0.56 (19/12).
export const RING_RADIUS: Record<string, number> = { ...Z_RING, creature: 0.55, chimere: 1.35, voyageur: 1.4, assassin: 0.45, drake: 0.95, drakegeant: 0.95 * LOOK_SCALE.drakegeant, minotaure: 1.5 * LOOK_SCALE.minotaure, furieux: 1.75, reservepsy: 1.4, trone: 1.85, conseil: 2.9 * LOOK_SCALE.conseil, grandconseil: 2.95 * LOOK_SCALE.grandconseil, conseilitinerant: 2.775 * LOOK_SCALE.conseilitinerant, obelisque: 3.4, silo: 1.3, creaturium: 2.2, portail: 1.65, supreme: 2.5, emetteur: 1.55, deflecteur: 1.55, pylonesanglant: 1.55, modassembleur: 1.1, modminiportail: 1.1, modcuvegenetique: 1.1, modlaboratoire: 0.95, modtotem: 0.95, modbalise: 1.1, modobservatoire: 0.95, modpyramide: 1.1, modautel: 1.1, modconcentrateur: 0.76, modporte: 0.76, modrelais: 0.76, transporteur: 1.05 * LOOK_SCALE.transporteur };
/** A ring off its building's centre: the modules' platforms, set in towards their building (portail_hex.py, hex.py, psycho_hex.py). */
export const RING_OFFSET: Record<string, [number, number]> = { modassembleur: [0.42, 0.2], modminiportail: [-0.42, 0.2], modcuvegenetique: [0.42, 0.2], modlaboratoire: [0, 0.3], modtotem: [0, 0.3], modbalise: [-0.42, 0.2], modobservatoire: [0, 0.3], modpyramide: [0.42, 0.2], modautel: [-0.42, 0.2], modconcentrateur: [-0.135, 0.05], modporte: [0.135, -0.05], modrelais: [-0.135, -0.05] };

/** How far a module is drawn pulled in to its building, in tiles: its bars go with it, as its ring (the user, 28/12 for the Trône's, 29/12 for the Portail's, the Psycho-assembleur's and the Orbe's). */
const seatShift = (type: string): [number, number] => RING_OFFSET[type] ?? [0, 0];

/** Not drawn, but hit by the click raycast. */
const PICK_PROXY = new MeshBasicMaterial({ visible: false });
/** Height of the Z Plate-forme's deck, where the socles are built. */
const PLATFORM_DECK = 0.37;
/** Half the Plate-forme's deck, side to side (its model, without the ramp): the arm keeps off its corners. */
const PLATFORM_HALF = 1.22;
/** From its middle to its deck's back (its model's -z; its ramp runs out along +z): turned away from its Pod (Pod
 * amarré, the user 20/12: « rampe opposée »), the side a Pod's arm clamps on. */
const PLATFORM_BACK = 1.39;
/** Its ramp, along +z: the deck's front edge where it starts down, and its foot on the ground (point 432). */
const PLATFORM_RAMP_TOP = 0.76;
const PLATFORM_RAMP_FOOT = 1.39;
/** The longest a Pod's arm gets: add-ons are built flush against the Pod (World.addonSpot), but a corner one stands
 * off on the diagonal, and its arm must still reach it (the user 20/12: « sur les tourelles d'angle, le vérin doit être
 * adapté pour atteindre la tourelle »). */
const DOCK_MAX = 2.6;
/**
 * The Laser lourd's rings (zring_<k>, breech to muzzle): over the last quarter before each shot the charge runs up them;
 * they flare as it fires, cool down, and glow softly between fights. `fired`: the cooldown left, 1 just fired.
 */
/** Whether its laser is on (effects.ts LASER_ON), leaving its rings there for effects.ts to put back down the frame it goes. */
function lasing(id: number, rings: MeshStandardMaterial[]): boolean {
  if (!LASER_ON.has(id)) return false;
  LASER_ON.set(id, rings);
  return true;
}

function pulseRings(rings: MeshStandardMaterial[], fighting: boolean, fired: number, lasing: boolean): void {
  const charge = fighting ? Math.max(0, (0.25 - fired) / 0.25) * rings.length : 0;
  // bright all the while its laser is on, back the frame it goes (effects.ts LASER_ON), not a glow fading on its own
  rings.forEach((m, k) => (m.emissiveIntensity = lasing ? 3 : !fighting ? 1 : charge > k ? 1.2 + 1.3 * Math.min(1, charge - k) : 0.35));
}

/**
 * Z socle weapons: one module per weapon, public/models/zw_<weapon>.glb, the same on every socle; a socle built
 * without a weapon carries the free default machine gun. The two lasers, the Lance-roquettes, the Lance-flammes, the
 * Canon X-04, the Réparateur and the machine gun come from tools/blender/z_armes.py (backlog 475); the others are Rodin
 * Low Poly models (fal), normalised by concepts-z/normweapon.py. Convention for a module, and for any model replacing one: centred over its origin, its
 * base on the ground plane, 0.9 across at its widest, pointing glTF +Z. A replacement that comes out turned or sized
 * otherwise is set right in WEAPON_TUNE, the code needing nothing else.
 */
export const WEAPON_MODELS = [...Object.keys(WEAPONS), 'mitrailleuse', 'dechiqueteur_anneau'].map((k) => `zw_${k}`);
/** Buildings that buy a weapon carry it on a mount of their own (tools/blender/models.py zsupport_<type>): built 1
 * across for the building's width (times `fit`), its origin on the roof, the weapon on its plate `top` higher. */
const ZSUPPORTS: Record<string, { model: string; top: number; fit?: number }> = {
  // On the lid of its vat: its turntable (tools/blender/z_assimilateur.py), its origin on the vent cap it hides.
  assimilateur: { model: 'zsupport_assimilateur', top: 0.1613, fit: 0.155 },
  tourelle: { model: 'zsupport_tourelle', top: 0.085 },
};
/** The Hexapode's and the Octopode's back weapons stand on a turret (the user 23/12: « Sur l'hexa et l'octo, les armes
 * doivent être placées sur tourelles mobiles »; tools/blender/z_armes.py affut): `zfixe` its collar, held to the hull, the
 * rest turning with the weapon, set `top` up it (module units), its fork (`zflanc`) off for those with sides of their own;
 * sunk `sink` into the rounded back. Not the Lance-roquettes, « déjà mobile ». */
const TURRETS = new Set(['hexapode', 'octopode']);
const TURRET = { model: 'zw_affut', top: 0.1, sink: 0.035 };
const NO_TURRET = new Set(['zw_roquettes']);
/** The Lance-flammes' cans on the Quadripode's back, its lance alone in its nose (the user 23/12: « placer les réservoirs
 * sur le dos de l'unité, vers l'avant »): their place in its body's frame. */
const CANS = { model: 'zw_reservoirs', y: 0.67, z: -0.02 };
/**
 * The guns that shoot straight point up and down too (the user 23/12: « il faut une capacité d'orientation dans la
 * verticalité pour les armes à tir rectiligne »): in the module's frame, the axle they turn about, on their barrel's axis;
 * `foot`, what stands under it cut off (on a turret or a raised mount their fork holds them), or `rest`, a part of it that
 * does not tilt with them (their cans, kept in a fork; their own foot, kept where there is none); `whole`, no fork: its foot kept.
 */
type Tilt = { y: number; z: number; foot?: number; rest?: string; keep?: boolean; whole?: boolean };
const GUN_TILT: Tilt = { y: 0.3, z: -0.015, foot: 0.205 };
export const TILTS: Record<string, Tilt> = {
  zw_mitrailleuse: GUN_TILT,
  zw_laser: GUN_TILT,
  zw_laserlourd: { ...GUN_TILT, foot: 0.172 },
  zw_arc: GUN_TILT,
  zw_reparateur: GUN_TILT,
  zw_flammes: { y: 0.3, z: -0.015, rest: 'zbidons', keep: true },
  zw_fuseau: { y: 0.2795, z: 0, rest: 'zpied' },
  zw_jetsonique: { y: 0.39, z: 0, foot: 0.21, whole: true },
};
/** Their fork: a walker's turret's (zflanc), moved `ahead` on its deck, or on a building a raised one (tools/blender/z_armes.py
 * potence), whose axle stands `y` up and `z` ahead: their barrels clear the hull or the parapet as they point down. How far
 * down and up each lets them point (rad). */
const FORK = { ahead: 0.16, y: 0.3, z: -0.015, down: 1, up: 1.15 };
const POTENCE = { model: 'zw_potence', y: 0.62, z: 0.3, down: 1.15, up: 1.15 };
WEAPON_MODELS.push(...Object.values(ZSUPPORTS).map((s) => s.model), TURRET.model, CANS.model, POTENCE.model, 'zw_fuseau', 'zw_roquettes6');
/** The model a weapon shows on a type: six tubes on the Octopode (as many rockets fired), the spindle for the Accumulateur
 * (the user 23/12: « Je vote C »). */
function shownModule(name: string, type: string): string {
  if (name === 'zw_roquettes' && type === 'octopode') return 'zw_roquettes6';
  return name === 'zw_accumulateur' ? 'zw_fuseau' : name;
}
/** Per socle: how wide its module is against the body's own width, and how far forward of the back's centre it sits. */
const WEAPON_MOUNTS: Record<
  string,
  { size?: number; forward?: number; turret?: { forward: number; lean: number }; apex?: boolean; meleeSize?: number; saw?: number; grow?: Record<string, number>; ring?: number; rotor?: number }
> = {
  // The Déchiqueteur larger than on the Quadripode, box, arm and blade, for its long body (the user, 13/12); the other
  // modules larger (the rocket pod most), halfway between its old spot forward and its sculpted gun's (the user 22/12).
  // `turret`: the straight guns' farther forward, leaning with the head's slope, to shoot down past it (the user 23/12:
  // « avancer la tourelle sur le corps de l'octo pour lui permettre de tirer vers le bas »).
  octopode: { size: 0.5, meleeSize: 1.1, forward: -0.06, turret: { forward: 0.2, lean: 0.2 }, grow: { '*': 1.3, zw_roquettes: 1.5, zw_mitrailleuse: 1.75, zw_flammes: 2, zw_canonx04: 1.75, zw_accumulateur: 1.9 } },
  hexapode: { saw: 1.22, turret: { forward: 0.13, lean: 0.17 }, grow: { '*': 1.18, zw_jetsonique: 1, zw_reparateur: 1, zw_mitrailleuse: 1.55, zw_flammes: 1.55, zw_accumulateur: 1.7 } },
  scarabee: { size: 0.45 },
  // Buildings: a turret on the roof, not a module the width of the whole building.
  // Centred on its dome's axis, on its vat's lid, as wide as on its Blender renders (0.6 of 2). Its Déchiqueteur's ring round
  // the crown, above the pipes, its circle widened past the base plate (`rotor`: its radius over the body's flank; the
  // user, 13/12).
  assimilateur: { size: 0.21, apex: true, ring: 0.58, rotor: 1.45 },
  tourelle: { size: 0.6, grow: { '*': 1.4 } }, // the user 23/12: « Sur la tourelle, augmenter la taille des armes »
};
/** How far a nose module turns off its unit's heading, and points down and up (rad). */
export type Aim = { yaw: number; down: number; up: number };
/** Further round, it would turn back into the hull. */
const NOSE_AIM: Aim = { yaw: 0.9, down: 0.7, up: 0.7 };
/** Every way under it: a quarter turn either side, and as far past straight down (what is a little behind it). */
export const AIM_UNDER: Aim = { yaw: Math.PI / 2, down: Math.PI / 2 + 0.6, up: 1.15 };
/** The turn and the tilt (up positive) that point a gun at `p`, from its axle in its mount's frame (its front +z), within
 * `aim`: past straight down rather than round for a target behind and under it; one it cannot reach, straight ahead. */
export function gunTurn(p: { x: number; y: number; z: number }, aim: Aim): [yaw: number, tilt: number] {
  const flat = Math.hypot(p.x, p.z);
  const yaw = Math.atan2(p.x, p.z);
  const tilt = Math.atan2(p.y, flat);
  const over = Math.abs(yaw) > Math.PI / 2;
  if (over && p.y < 0 && Math.PI + tilt <= aim.down) return [yaw - Math.sign(yaw) * Math.PI, -Math.PI - tilt];
  return [over ? 0 : Math.min(aim.yaw, Math.max(-aim.yaw, yaw)), Math.min(aim.up, Math.max(-aim.down, tilt))];
}
/** How far round (rad) from its unit's front `aim` (world x, z, height) stands, if its nose gun or its racks cannot point
 * at it from there; else 0. */
function noseOff(o: Object3D, aim: [number, number, number]): number {
  const { yawMost, aimed } = o.userData as { yawMost: number; aimed?: Aim };
  const p = o.parent!.worldToLocal(new Vector3(aim[0], aim[2], aim[1])).sub(o.position);
  const off = Math.abs(Math.atan2(p.x, p.z));
  const tilt = aimed ? gunTurn(p, aimed)[1] : 0;
  const under = tilt < -Math.PI / 2 && tilt > 0.15 - aimed!.down; // past straight down, not so far that its bobbing loses it
  return under || off <= Math.max(yawMost, NOSE_AIM.yaw) ? 0 : off;
}
/** A gun at the end of a tail (models.ts TAILS): as it points further down than `from` (rad), the tail leans over the head,
 * its whole stroke at `full`, near and under it, its shot in front of the head; quick up, gently back down (the stiffness, a second, of a spring that never
 * overshoots: it starts and ends without a jolt). */
const TAIL_UP = { from: 0.35, full: 1.4, strike: 14, rest: 4 };
/** At rest, its gun this much lower on that tail's end: along its middle line. */
const TAIL_SET = 0.018;
/**
 * The units whose weapon module takes the nose gun's place (the user 22/12: « il faut que l'arme remplace plutôt le
 * nez », « plus petite », « le socle de l'arme devient inutile »): their Blender bodies have none (z_mastodonte_2.py,
 * z_coleoptere.py GUN); the Quadripode too (the user 22/12: « Même logique que pour les unités aériennes. Il faut que
 * l'arme remplace son canon, sans son boîtier »), but its Déchiqueteur, a claw that grows from the nose already (mount),
 * its Lance-roquettes and its Canon X-04 (BACK_MOUNTS).
 * In the body's frame: the middle of the snout's front face, and the module's scale; `aim`, how far its gun turns to its
 * target (NOSE_AIM if none): the simulation lets a flyer shoot what stands right under it, so one with room under its gun
 * points straight down and past it (AIM_UNDER, the user 24/12: « que son canon soit orienté dans l'axe de tir »); `fit`,
 * its own instead of NOSE_FIT's; `grow`, a module larger there than the others (the user 24/12: Jet sonique
 * « Agrandir », Accumulateur, Réparateur « Trop petit »).
 */
const NOSE_MOUNTS: Record<string, { y: number; z: number; scale: number; aim?: Aim; fit?: typeof NOSE_FIT; grow?: Record<string, number> }> = {
  // under its snout, where its board has two guns (z_mastodonte_2.py)
  mastodonte: { y: 0.7, z: 0.8, scale: 0.55, aim: AIM_UNDER, fit: { zw_fuseau: { axis: 0.28, back: -0.2, past: 0.1, scale: 2 } } },
  coleoptere: { y: 0.9, z: 0.2, scale: 0.38, aim: AIM_UNDER, grow: { zw_jetsonique: 1.4, zw_accumulateur: 1.7, zw_reparateur: 1.5 } }, // the ball at the end of its arched tail (tools/blender/z_coleoptere_s2.py)
  quadripode: { y: 0.51, z: 0.385, scale: 0.5 },
};
/** The other walkers' Réparateur, its arms off the front of the head without its stand: what it mends stands there. */
const HEAD_MOUNTS: typeof NOSE_MOUNTS = {
  hexapode: { y: 0.56, z: 0.52, scale: 0.55 },
  octopode: { y: 0.7, z: 0.95, scale: 0.7 },
};
/** The box a module is cut to, in its own frame as loaded (models.ts WEAPON_DISCS): above `foot`, under `top`, in front of
 * `from`, within `half` either side. */
type Cut = { foot?: number; top?: number; from?: number; half?: number };
/** The modules of tools/blender/z_armes.py stand alike: on a nose, their gun alone, ahead of its housing. */
const Z_GUN = { from: 0.022, foot: 0.1, axis: 0.3, back: 0.03, scale: 1.54 };
/** Per module on a nose: its Cut (its stand off; `from`, its gun alone, no box: the user 22/12, « enlever le boîtier et ne
 * laisser que le canon de l'arme, en l'agrandissant », but the Accumulateur); `axis`, its barrel's
 * height; `back`, where the snout's face comes along it (what is behind sinks in the snout); `tip`, its muzzle's
 * height if off that axis; `past`, how far something sticks out beyond its mouth (the Lance-flammes' pilot light: its
 * jet starts at the nozzle under it); `pitch` (rad, up), instead of WEAPON_TUNE's. */
export const NOSE_FIT: Record<string, Cut & { axis: number; back: number; tip?: number; past?: number; pitch?: number; scale?: number }> = {
  zw_mitrailleuse: Z_GUN,
  zw_laser: Z_GUN,
  zw_laserlourd: Z_GUN,
  zw_flammes: { ...Z_GUN, from: 0.034, back: 0.12, past: 0.027 }, // a little shorter (the user 23/12: « tu peux même raccourcir un peu le lance flamme »); its cans on the back (CANS)
  zw_reparateur: Z_GUN,
  zw_jetsonique: { from: 0.12, foot: 0.21, axis: 0.39, back: 0.14, scale: 1.3 },
  zw_accumulateur: { foot: 0, axis: 0.14, back: -0.2, tip: 0.28 },
  zw_arc: Z_GUN,
  zw_fuseau: { axis: 0.28, back: -0.2, past: 0.1, scale: 1.4 }, // its shots from between its claws
};
/** The flyers' Lance-roquettes: not on the nose but two racks under their wings (the user 22/12: « deux batteries sous
 * les ailes »), its rack alone (RACK), each shot a rocket off each. In the body's frame: the middle of the right one's
 * top, and the module's scale. */
export const WING_RACKS: Record<string, { x: number; y: number; z: number; scale: number }> = {
  mastodonte: { x: 0.5, y: 1.02, z: 0.15, scale: 0.75 }, // it has no wings: on its thighs, against its flanks
  coleoptere: { x: 0.31, y: 0.36, z: 0, scale: 0.5 }, // against its flanks: its wings' lowest beat stays above 0.37 (unitfx.ts wingFx)
};
/** The Quadripode's weapons that turn to their target on its back, not on its nose: its Lance-roquettes (the user 22/12:
 * « Le lance roquette peut rester en une seule batterie orientable, sur le dos de l'unité. »), its rack alone (RACK) on
 * the Tourelle's mount `wide` across, tilted up by `pitch`; its Canon X-04 (the user 23/12: « je l'installerai,
 * exceptionnellement sur le dos »), whole. In the body's frame: the foot on the back, and the module's scale. */
export const BACK_MOUNTS: Record<string, { y: number; z: number; scale: number; wide?: number; pitch: number }> = {
  zw_roquettes: { y: 0.67, z: -0.165, scale: 0.72, wide: 0.5, pitch: 0.25 },
  zw_canonx04: { y: 0.672, z: -0.1, scale: 0.875, pitch: 0 },
  zw_accumulateur: { y: 0.672, z: -0.1, scale: 0.8, pitch: 0 },
};
const RACK: Required<Cut> = { foot: 0.07, top: 0.36, from: -0.26, half: 0.26 };
/** Geometries changed for a mount, by the whole one and the change (`key`): one copy for all, shared. */
const RESHAPED = new WeakMap<BufferGeometry, Map<string, BufferGeometry>>();
/** Moves the points of `o`'s meshes (`move`, in o's own frame; true: this one is cut off), the faces wholly cut off gone. */
function reshape(o: Object3D, key: string, move: (p: Vector3) => boolean): void {
  o.updateMatrixWorld(true);
  const toOwn = o.matrixWorld.clone().invert();
  o.traverse((c) => {
    const m = c as Mesh;
    if (!m.isMesh) return;
    const cuts = RESHAPED.get(m.geometry) ?? new Map<string, BufferGeometry>();
    RESHAPED.set(m.geometry, cuts);
    let cut = cuts.get(key);
    if (!cut) {
      const at = new Matrix4().multiplyMatrices(toOwn, m.matrixWorld);
      const back = at.clone().invert();
      cut = m.geometry.clone();
      const pos = cut.getAttribute('position');
      const off = new Uint8Array(pos.count);
      const p = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        off[i] = move(p.fromBufferAttribute(pos, i).applyMatrix4(at)) ? 1 : 0;
        p.applyMatrix4(back);
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      const faces: number[] = [];
      const index = m.geometry.index; // none on a merged module (models.ts mergePlain)
      for (let t = 0; t < (index ?? pos).count; t += 3) {
        const f = [t, t + 1, t + 2].map((i) => (index ? index.getX(i) : i));
        if (!f.every((i) => off[i])) faces.push(...f);
      }
      cut.setIndex(faces);
      cut.computeBoundingBox();
      cut.computeBoundingSphere();
      SHARED.add(cut);
      cuts.set(key, cut);
    }
    m.geometry = cut;
  });
}
/** Cuts a module to its Cut: its faces wholly outside go, those across a side stop there. */
function cropTo(o: Object3D, { foot = -9, top = 9, from = -9, half = 9 }: Cut): void {
  reshape(o, [foot, top, from, half].join(), (p) => {
    const { x, y, z } = p;
    p.set(Math.min(half, Math.max(-half, x)), Math.min(top, Math.max(foot, y)), Math.max(from, z));
    return p.x !== x || p.y !== y || p.z !== z;
  });
}
/**
 * Kits Détection and Réparateur (backlog 358) on a Z socle that has them (e.support, KIT): public/models/kitdetection.glb
 * and kitreparateur.glb (tools/blender/z_kit_detection.py, z_kit_reparateur.py; their game version z_kit_low.py), each
 * modelled for a socle about 1 across, its front glTF +Z, its foot at its origin. Per socle, where each stands on its
 * body's top: `at` its spot from the body's centre in fractions of the body's width (x as modelled) and length (z, the
 * front +), `size` its scale against the body's width (the narrower of its two sides), `turn` a yaw (radians), `without`
 * the Réparateur's arms it leaves off (its third is set on the Quadripode's front corner: off a flyer's hull it hung in
 * the air), `seat` each of its arms set down on the hull under it, its spots on the hull's top, `mast` how much is taken
 * off the radar's mast (kit units), `under` how high (body's frame) its spots are looked for from, under a tail arched
 * over the back, `both` its spot instead of `at` with the other kit there too, `sunk` how far its foot goes into the very point under it, not set on the highest round it. A socle
 * remodelled (z-3d-hd) changes its own line only. The Quadripode's are the ones the user saw on the boards (20/12): the
 * radar behind the exhausts at the back's left, the Réparateur on the back's middle, its arms down the flanks.
 */
type KitPose = { at: [number, number]; both?: [number, number]; size: number; turn?: number; without?: string[]; seat?: boolean; mast?: number; under?: number; sunk?: number };
/** The radar's mast this much shorter on the flyers and the Quadripode, their back clear of a weapon (the user 22/12: « bras plus
 * court »; « Du coût, le mât du radar pourrait être diminué »). */
const MAST_OFF = 0.2;
/** Its mast, in the kit's frame: from its turntable up to its dish. */
const MAST = [0.063, 0.33] as const;
export const KIT_POSES: Record<string, { detection: KitPose; reparateur: KitPose }> = {
  quadripode: { detection: { at: [-0.12, -0.25], size: 1.46, mast: MAST_OFF }, reparateur: { at: [0, 0], size: 1.29 } }, // only its rockets on its back to see over (mountKits)
  hexapode: { detection: { at: [-0.15, -0.36], size: 1.3 }, reparateur: { at: [0, 0], size: 1.2 } },
  // The Coléoptère's radar smaller, the Octopode's larger (the user 20/12 on the first in-game view).
  // On their narrow Blender hulls (22/12), not over their wings where they hung in the air: the radar on the spine, the
  // arms smaller, each set down on the hull.
  // The Coléoptère's radar on its blue back between its front wings, its mast next to nothing (the user 24/12: « poser le
  // radar ici, quasiment sans bras, mais avec un socle et un bras très court »).
  coleoptere: { detection: { at: [0, 0.103], size: 0.75, mast: 0.25, under: 0.75, sunk: 0.008 }, reparateur: { at: [0, 0.11], both: [0, -0.02], size: 0.41, without: ['bras3'], seat: true, under: 0.75 } },
  octopode: { detection: { at: [-0.15, -0.36], size: 1.6 }, reparateur: { at: [0, -0.05], size: 1.0 } },
  mastodonte: { detection: { at: [0, -0.15], size: 0.75, mast: MAST_OFF }, reparateur: { at: [0, -0.035], size: 0.62, without: ['bras3'], seat: true } },
};
/** How far behind the hull's middle the Patte ultramécanique stands, on its right flank, in hull lengths: where the
 * Réparateur's arms at work, the radar and the weapon all pass clear of it (634). */
const CLAW_BACK: Record<string, number> = { quadripode: 0.4, hexapode: 0.3, octopode: 0.3 };
/** Its size, in machine heights: too small on the two bigger ones at the Quadripode's 0.75. At 1.5 it touches the radar on the
 * Hexapode and the Réparateur's arms on the Octopode (634). */
const CLAW_SIZE: Record<string, number> = { hexapode: 1.31, octopode: 1.31 };
const KIT_MODELS = ['kitdetection', 'kitreparateur', 'kitpatte'];
WEAPON_MODELS.push(...KIT_MODELS);
/** The radar's turn, rad/s: once every 3 s, as on the board's film. */
const RADAR_SPIN = (2 * Math.PI) / 3;
/** On a flyer, how far along the kit both arms stand: beside the wings, not in front of them. */
const KIT_AIR_Z = -0.25;
/** A Réparateur's arm at work (the user 20/12: « pointer sur un endroit de la carlingue, puis souder, puis se déplacer à
 * un autre endroit… puis revenir au premier en boucle »; « Il faut qu'ils se lèvent, et s'abaissent vraiment jusqu'à
 * toucher la carlingue. Puis 1/2 seconde ou 1 seconde selon la pose, puis ils bougent. »; then « le bras pourrait faire
 * jouer toutes ses articulations pour s'étendre et toucher l'une des pattes. Le bras avec la pince ne touche rien du tout
 * de la carlingue »): its tip led by every joint (kitReach) from spot to spot, each a point of the hull or of a leg:
 * up off the last in KIT_UP s, over to above the next in KIT_TRAVEL s, down onto it in KIT_DOWN s, held there (welding). */
const KIT_DOWN = 0.35;
const KIT_UP = 0.35;
const KIT_TRAVEL = 0.6;
/** How far above a spot its tip comes over (kit units, as modelled). */
const KIT_HOVER = 0.2;
/** Its three arms (kitreparateur.glb): their joints' nodes from the base out, the tip from the last (the gripper's fingers
 * or the torch's nozzle) and whether it is a torch, when it starts after the hurt (s), its spots and the holds there (s).
 * A spot is a point of the kit (as modelled, glTF axes) whose nearest point of the hull it goes to, or a leg: the leg's
 * point nearest the arm's own tip. `air`: its spots on a flyer, on the top of its wing, within the reach of kitFold. */
const KIT_ARMS: { chain: string[]; tip: [number, number, number]; torch: boolean; start: number; spots: ([number, number, number] | 'leg')[]; holds: number[]; air: [number, number, number][] }[] = [
  { chain: ['bras1', 'bras1b', 'bras1c'], tip: [0.01, -0.145, 0.06], torch: false, start: 0.3, spots: [[-0.44, -0.075, 0.16], [-0.36, -0.05, 0.36], [-0.4, -0.05, -0.05]], holds: [1, 0.5, 1], air: [[-0.46, 0, -0.34], [-0.45, 0, -0.45], [-0.38, 0, -0.5]] },
  { chain: ['bras2', 'bras2b', 'bras2c', 'bras2d'], tip: [-0.05, -0.2, 0.1], torch: true, start: 0, spots: [[0.41, -0.3, -0.2], 'leg', [0.36, -0.1, 0.1]], holds: [0.5, 1, 1], air: [[0.5, 0, -0.34], [0.6, 0, -0.46], [0.48, 0, -0.5]] },
  { chain: ['bras3', 'bras3b', 'bras3c'], tip: [-0.06, -0.08, -0.2], torch: true, start: 0.6, spots: [[0.44, -0.42, 0.46], [0.42, -0.3, 0.3], [0.3, -0.35, 0.6]], holds: [1, 0.5, 0.5], air: [] },
];
const KV = new Vector3();
const KW = new Vector3();
const KQ = new Quaternion();
const KP = new Quaternion();

/** Turns an arm's joints, base to tip, so its tip reaches `to` (world): a few passes of cyclic coordinate descent, each
 * joint turned at most `most` rad a pass, from where they were. */
function kitReach(a: KitArm, to: Vector3, most: number): void {
  for (let pass = 0; pass < 6; pass++) {
    for (let j = a.joints.length - 1; j >= 0; j--) {
      const n = a.joints[j];
      const at = n.getWorldPosition(new Vector3());
      const from = KV.copy(a.tip.getWorldPosition(KW)).sub(at);
      const want = to.clone().sub(at);
      if (from.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) continue;
      KQ.setFromUnitVectors(from.normalize(), want.normalize());
      const angle = 2 * Math.acos(Math.min(1, Math.abs(KQ.w)));
      if (angle > most) KQ.slerp(new Quaternion(), 1 - most / angle);
      // world turn to the joint's own frame: parent⁻¹ · turn · parent
      n.parent!.getWorldQuaternion(KP);
      n.quaternion.premultiply(KP.clone().invert().multiply(KQ).multiply(KP));
      n.updateMatrixWorld(true);
    }
  }
}

/** A flyer's arm folded so its tip is at `to` (world), all of it over the wing: kitReach leads the tip alone and its elbows
 * went through the wing (the user 22/12: « Revoir l'animation du bras pour qu'il ne traverse pas l'aile »). In the upright
 * plane from its base to the spot: a four-boned arm's shoulder straight up, then two bones with their elbow up, the last
 * one coming down onto the spot. */
function kitFold(a: KitArm, to: Vector3): void {
  for (const n of a.joints) n.quaternion.identity();
  a.joints[0].updateMatrixWorld(true);
  const at = [...a.joints, a.tip].map((n) => n.getWorldPosition(new Vector3()));
  const long = at.slice(1).map((p, i) => p.distanceTo(at[i]));
  const up = new Vector3(0, 1, 0).transformDirection(a.body.matrixWorld);
  const out = to.clone().sub(at[0]);
  out.addScaledVector(up, -out.dot(up)).normalize();
  const n = long.length;
  const wrist = to.clone().addScaledVector(up, long[n - 1] * 0.94).addScaledVector(out, -long[n - 1] * 0.34);
  const goal = [at[0]];
  if (n > 3) goal.push(at[0].clone().addScaledVector(up, long[0]));
  const from = goal[goal.length - 1];
  const [l1, l2] = [long[n - 3], long[n - 2]];
  const way = wrist.clone().sub(from);
  const d = MathUtils.clamp(way.length(), Math.abs(l1 - l2) * 1.02, (l1 + l2) * 0.98);
  way.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const high = up.clone().addScaledVector(way, -up.dot(way)).normalize();
  goal.push(from.clone().addScaledVector(way, along).addScaledVector(high, Math.sqrt(Math.max(0, l1 * l1 - along * along))));
  goal.push(from.clone().addScaledVector(way, d));
  goal.push(goal[goal.length - 1].clone().add(to).sub(wrist));
  a.joints.forEach((j, i) => {
    const o = j.getWorldPosition(new Vector3());
    KV.copy((a.joints[i + 1] ?? a.tip).getWorldPosition(KW)).sub(o).normalize();
    KQ.setFromUnitVectors(KV, goal[i + 1].clone().sub(goal[i]).normalize());
    j.parent!.getWorldQuaternion(KP);
    j.quaternion.premultiply(KP.clone().invert().multiply(KQ).multiply(KP));
    j.updateMatrixWorld(true);
  });
}

/** A spot's point in the world this frame (a leg's moves with it), and above it: out from the body and up, by `hover`. */
function kitSpot(s: KitArm['spots'][number], body: Object3D, hover: number, over?: Vector3): Vector3 {
  const p = s.on.localToWorld(s.at.clone());
  if (over) {
    const c = body.getWorldPosition(new Vector3());
    const out = p.clone().sub(c).setY(0).normalize().multiplyScalar(0.6).add(new Vector3(0, 1, 0)).normalize();
    over.copy(p).addScaledVector(out, hover);
  }
  return p;
}

/** A socle's kits this frame: the radar always turning; the Réparateur's arms, only while the socle is hurt, going down
 * on spot after spot of its hull and legs and welding at each, back to rest once it is whole. */
function kitStep(k: NonNullable<View['kits']>, hurt: boolean, dt: number): void {
  if (k.radar) k.radar.rotation.y += dt * RADAR_SPIN;
  if (!k.arms) return;
  k.clock = hurt ? k.clock + dt : 0;
  for (const a of k.arms) {
    let t = k.clock - a.start;
    a.welding = false;
    if (!(hurt && t > 0)) {
      a.joints.forEach((n, i) => n.quaternion.slerp(a.still[i], Math.min(1, dt * 4)));
      continue;
    }
    const hover = KIT_HOVER * a.scale;
    let i = 0;
    let prev = -1; // the first lap from the rest
    for (let n = 0; ; n++) {
      i = n % a.spots.length;
      const go = KIT_UP + KIT_TRAVEL + KIT_DOWN + a.holds[i];
      if (t < go) break;
      t -= go;
      prev = i;
    }
    const aboveFrom = new Vector3();
    const from = prev < 0 ? a.rest.localToWorld(a.restTip.clone()) : kitSpot(a.spots[prev], a.body, hover, aboveFrom);
    if (prev < 0) aboveFrom.copy(from).add(new Vector3(0, hover, 0));
    const above = new Vector3();
    const spot = kitSpot(a.spots[i], a.body, hover, above);
    const ease = (u: number) => MathUtils.smoothstep(u, 0, 1);
    let to: Vector3;
    if (t < KIT_UP) to = from.clone().lerp(aboveFrom, ease(t / KIT_UP));
    else if ((t -= KIT_UP) < KIT_TRAVEL) {
      const u = ease(t / KIT_TRAVEL);
      to = aboveFrom.clone().lerp(above, u).add(new Vector3(0, Math.sin(u * Math.PI) * hover * 0.5, 0)); // an arc over
    } else if ((t -= KIT_TRAVEL) < KIT_DOWN) to = above.clone().lerp(spot, (t / KIT_DOWN) ** 2); // quickening onto it
    else {
      to = spot;
      a.welding = a.torch && t - KIT_DOWN > 0.05 && t - KIT_DOWN < a.holds[i] - 0.05;
      a.normal.copy(above).sub(spot).normalize();
    }
    if (a.fold) kitFold(a, to);
    else kitReach(a, to, dt * 9);
  }
}

/** Melee modules: on a walker's head, their arm reaching down in front of it (see mount). */
const MELEE = new Set(['zw_dechiqueteur']);
/** A building's Déchiqueteur: the rotor round its body (mount). */
const RING_ROTOR = 'zw_dechiqueteur_anneau';
/** The walker Déchiqueteur's blade at full speed, rad/s; it spins up and down at this rate per second (about 1 s each way). */
const SAW_SPIN = 18;
/** The Déchiqueteur's saw on a walker: its radius as modelled (module units), and how much larger it is drawn. */
const SAW_RADIUS = 0.14;
const SAW_GROWTH = 2;
/**
 * mount()'s measures, which hang only on the body's shape and the weapon, not on the unit: its body's every point in its
 * own frame (by type and the sizes of its parts: an HD swap measures again), the height the rays find under each weapon,
 * each weapon model's own box. Measured each time, an Assimilateur's 36 000 points and 9 rays took 25 to 39 ms a weapon
 * (a frame of 400 ms when the warm-up built its eight, QA 0.9.256).
 */
const MOUNT_BODY = new Map<string, { box: Box3; points: Vector3[] }>();
const MOUNT_TOP = new Map<string, number>();
const MODEL_BOX = new Map<string, Box3>();
/** A weapon model's own box (as model() makes it, before it is placed), measured once a weapon. */
function modelBox(name: string, o: Object3D): Box3 {
  let b = MODEL_BOX.get(name);
  if (!b) MODEL_BOX.set(name, (b = new Box3().setFromObject(o, true)));
  return b.clone();
}
/** Per module, after import: a turn about the vertical (radians) and a scale, for a model that is not to the convention. */
// `pitch` (rad): the module raised toward the sky. The Lance-roquettes as an « orgue de Staline » (the user 22/12, backlog 424).
const WEAPON_TUNE: Record<string, { yaw?: number; scale?: number; pitch?: number }> = { zw_roquettes: { pitch: 0.6 } };
/** The Laser lourd's focusing rings (tools/blender/z_armes.py), breech to muzzle, each lit on its own; none on the others. */
function ownRings(o: Object3D, name: string): MeshStandardMaterial[] | undefined {
  const rings: MeshStandardMaterial[] = [];
  if (name === 'zw_laser') return coilTurns(o.getObjectByName('cyan_glow') as Mesh | undefined);
  for (let k = 0; o.getObjectByName(`zring_${k}`); k++) {
    const ring = o.getObjectByName(`zring_${k}`) as Mesh;
    rings.push((ring.material = owned((ring.material as MeshStandardMaterial).clone())));
  }
  return rings.length ? rings : undefined;
}

/** The turns of the Laser's coil, breech to muzzle, one mesh in its model: cut once, each lit on its own as the Laser
 * lourd's rings (the user 23/12: « les anneaux s'allument progressivement vers l'avant juste avant l'émission du rayon »). */
const TURNS = 5;
const COILS = new WeakMap<BufferGeometry, BufferGeometry[]>();
export function coilTurns(coil: Mesh | undefined): MeshStandardMaterial[] | undefined {
  if (!coil?.parent) return undefined;
  let cuts = COILS.get(coil.geometry);
  if (!cuts) {
    const g = coil.geometry, z = g.getAttribute('position');
    const at = (i: number) => g.index?.getX(i) ?? i;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const tris: number[][] = Array.from({ length: TURNS }, () => []);
    for (let i = 0; i < (g.index?.count ?? z.count); i += 3) {
      const t = [at(i), at(i + 1), at(i + 2)];
      const mid = t.reduce((sum, k) => sum + z.getZ(k), 0) / 3;
      tris[Math.min(TURNS - 1, Math.floor((TURNS * (mid - min.z)) / (max.z - min.z)))].push(...t);
    }
    COILS.set(g, (cuts = tris.map((t) => g.clone().setIndex(t))));
  }
  const skin = coil.material as MeshStandardMaterial;
  return cuts.map((g, k) => {
    // the first in the coil's own place, the others copies of it
    const turn = k ? coil.clone(false) : coil;
    turn.geometry = g;
    if (k) coil.parent!.add(turn);
    const m = (turn.material = owned(skin.clone()));
    m.color.multiplyScalar(0.3); // dark when unlit: the coil's own cyan showed as bright as its light
    return m;
  });
}

/** The Arc's bolts between its mandibles (tools/blender/z_armes.py), two shapes of them; none on the others. */
function ownBolts(o: Object3D): Object3D[] | undefined {
  const bolts = ['zbolt_0', 'zbolt_1'].flatMap((n) => o.getObjectByName(n) ?? []);
  for (const b of bolts) b.visible = false; // until it fires
  return bolts.length ? bolts : undefined;
}
/** Points along a bolt, in its own frame, for its halo (effects.ts arcHalos): the middles of its faces, thinned out. */
const BOLT_POINTS = new WeakMap<BufferGeometry, Vector3[]>();
function boltPoints(m: Mesh): Vector3[] {
  let out = BOLT_POINTS.get(m.geometry);
  if (!out) {
    out = [];
    const pos = m.geometry.getAttribute('position');
    const index = m.geometry.index;
    const near = 0.035 / m.getWorldScale(new Vector3()).x * (m.parent?.getWorldScale(new Vector3()).x ?? 1);
    const p = new Vector3();
    const q = new Vector3();
    for (let t = 0; t < (index ?? pos).count; t += 3) {
      p.set(0, 0, 0);
      for (let i = t; i < t + 3; i++) p.add(q.fromBufferAttribute(pos, index ? index.getX(i) : i));
      p.divideScalar(3);
      if (!out.some((o) => o.distanceTo(p) < near)) out.push(p.clone());
    }
    BOLT_POINTS.set(m.geometry, out);
  }
  return out;
}
/** One shape of bolt, then the other, now and then none; none at rest (the user, 26/12). */
function crackle(bolts: Object3D[], id: number, firing: boolean, now: number): void {
  const step = Math.floor(now / 70) + id * 7;
  const on = firing && step % 5 !== 4;
  bolts.forEach((b, k) => (b.visible = on && (step >> 1) % 2 === k));
}

/**
 * A gun hung on its axle (TILTS), alone or in a fork whose axle is at (`y`, `z`) of what it is put on: `whole`, to put there;
 * `hinge`, which tilts it, its barrel's axis through it.
 */
function hung(mod: Object3D, t: Tilt, forkAt?: { y: number; z: number }): { whole: Group; hinge: Group } {
  const whole = new Group();
  const hinge = new Group();
  hinge.position.set(0, t.y, t.z);
  whole.add(hinge);
  if (forkAt && !t.whole) whole.position.set(0, forkAt.y - t.y, forkAt.z - t.z);
  const rest = t.rest ? mod.getObjectByName(t.rest) : undefined;
  if (rest) {
    mod.updateMatrixWorld(true);
    whole.updateMatrixWorld(true);
    const at = mod.matrixWorld.clone().invert().multiply(rest.matrixWorld);
    whole.add(rest);
    at.decompose(rest.position, rest.quaternion, rest.scale);
    rest.visible = !forkAt || !!t.keep;
  }
  if (t.foot && t.whole) {
    const foot = mod.clone();
    cropTo(foot, { top: t.foot });
    whole.add(foot);
  }
  if (t.foot) cropTo(mod, { foot: t.foot });
  hinge.add(mod);
  mod.position.set(0, -t.y, -t.z);
  return { whole, hinge };
}

/** How steeply (rad, down negative) a gun `long` and `thick` (radius) may point before its barrel meets the hull under it, by
 * the way it turns: `points` (x, y, z in turn) over the hull, `axle` its axle for a turn, all in the hull's frame, `lean`
 * its turret's. Worked out as a type first comes up, in play: a hull's points by the 48 turns, so no object a point. */
const LOW_STEPS = 48;
export function lowest(points: Float64Array, axle: (yaw: number) => Vector3, lean: number, long: number, thick: number, most: number): number[] {
  const turn = new Matrix4(), x = new Vector3(), y = new Vector3(), z = new Vector3();
  return Array.from({ length: LOW_STEPS }, (_, k) => {
    const yaw = (k * 2 * Math.PI) / LOW_STEPS;
    const at = axle(yaw);
    turn.makeRotationFromEuler(new Euler(lean, yaw, 0, 'XYZ')).extractBasis(x, y, z);
    return Math.min(0, Math.max(-most, Math.atan(steepest(points, at, x, y, z, long, thick))));
  });
}
/** The steepest slope from `at` to a point under a barrel along `z`, `long` and `thick`, `x` across it. */
function steepest(points: Float64Array, at: Vector3, x: Vector3, y: Vector3, z: Vector3, long: number, thick: number): number {
  const { x: ax, y: ay, z: az } = at, { x: xx, y: xy, z: xz } = x, { x: yx, y: yy, z: yz } = y, { x: zx, y: zy, z: zz } = z;
  let slope = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const px = points[i] - ax, py = points[i + 1] - ay, pz = points[i + 2] - az;
    const across = px * xx + py * xy + pz * xz;
    if (across > thick || across < -thick) continue;
    const ahead = px * zx + py * zy + pz * zz;
    if (ahead < thick || ahead > long) continue;
    const s = (px * yx + py * yy + pz * yz + thick) / ahead;
    if (s > slope) slope = s;
  }
  return slope;
}
/** Its hull's points, close enough together for a barrel not to pass between them; once a shape. */
const HULL_POINTS = new Map<string, Float64Array>();
const LOWEST = new Map<string, number[]>();
function hullPoints(key: string, body: Object3D, parts: Object3D[]): Float64Array {
  const known = HULL_POINTS.get(key);
  if (known) return known;
  const at: number[] = [];
  const inv = body.matrixWorld.clone().invert();
  for (const o of parts as Mesh[]) {
    const m = new Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const { index, attributes: { position } } = o.geometry;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    const seen = new Uint8Array(position.count); // a corner shared by several faces, once
    for (let t = 0; t < (index ?? position).count; t += 3) {
      [a, b, c].forEach((v, k) => {
        const i = index ? index.getX(t + k) : t + k;
        o.getVertexPosition(i, v).applyMatrix4(m);
        if (!seen[i]) at.push(v.x, v.y, v.z);
        seen[i] = 1;
      });
      const n = Math.min(12, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.07)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        if (i === n || j === n || i + j === 0) continue; // the corners, above
        const u = i / n, v = j / n, w = (n - i - j) / n;
        at.push(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w);
      }
    }
  }
  const out = new Float64Array(at);
  HULL_POINTS.set(key, out);
  return out;
}
/** How long a gun stays on its shot, its beam, bolt or jet still going (s; effects.ts): neither follows its foe meanwhile
 * (the user 23/12: « Ne pas bouger le rayon pendant le tir pour suivre une unité, sinon il faut bouger le canon avec »). */
const HOLDS: Record<string, number> = { zw_mitrailleuse: 0.3, zw_laser: 0.3, zw_laserlourd: 0.6, zw_arc: 0.5, zw_jetsonique: 0.65, zw_flammes: BALANCE.weapons.flammes.cooldown * 1.15 };

/** Where the spindle's hinges, its axis and its charge are, in the module's frame. */
const SPINDLE = { y: 0.2795, hinge: 0.0624, z: 0.2795, charge: 0.39 };
function ownSpindle(o: Object3D): Spindle | undefined {
  const ribs = o.getObjectByName('zspin');
  const thread = o.getObjectByName('zfil') as Mesh | undefined;
  const ball = o.getObjectByName('zcoeur');
  if (!ribs?.parent || !thread || !ball) return undefined;
  const mod = ribs.parent;
  const pivot = (n: Object3D, x: number, y: number, z: number) => {
    const g = new Group();
    g.position.set(x, y, z);
    n.position.sub(g.position);
    mod.add(g);
    g.add(n);
    return g;
  };
  const claws = [90, 210, 330].flatMap((deg, k) => {
    const n = o.getObjectByName(`zclaw_${k}`);
    const a = MathUtils.degToRad(deg);
    // Blender's x is the module's, its -y the module's z
    return n ? [{ hinge: pivot(n, Math.cos(a) * SPINDLE.hinge, SPINDLE.y + Math.sin(a) * SPINDLE.hinge, SPINDLE.z), across: new Vector3(-Math.sin(a), Math.cos(a), 0) }] : [];
  });
  const lit = (thread.material = owned((thread.material as MeshStandardMaterial).clone()));
  return { ribs: pivot(ribs, 0, SPINDLE.y, 0), claws, charge: pivot(ball, 0, SPINDLE.y, SPINDLE.charge), thread: lit, speed: 0 };
}
/** While it charges and its beam is out, its gun stays on what it cast at: it turned to a foe on the move, its beam's
 * start with it (the user 23/12: « Ne pas bouger le rayon pendant le tir pour suivre une unité »). */
function spindleCasting(id: number, now: number): boolean {
  const cast = SPINDLE_CASTS.get(id);
  return !!cast && now - cast.at < (SPINDLE_CHARGE + cast.hold) * 1000;
}
const FULL_VIOLET = new Color(0xc090ff);
/** At rest its ribs barely turn, its charge breathing. A cast: they race, its claws open round a swelling charge; the shot
 * leaves, they snap shut behind it and the weapon kicks back, then it winds down. Render only. */
function turnSpindle(v: View, s: Spindle, id: number, dt: number, now: number): void {
  const cast = SPINDLE_CASTS.get(id);
  const t = cast ? (now - cast.at) / 1000 : 9;
  const drawn = t < SPINDLE_CHARGE ? MathUtils.smoothstep(t, 0, SPINDLE_CHARGE) : 0;
  const shot = t - SPINDLE_CHARGE;
  const held = cast && shot >= 0 && shot < cast.hold ? 1 : 0;
  const after = cast && shot >= cast.hold ? Math.exp(-(shot - cast.hold) * 4) : 0;
  const want = Math.max(drawn, held);
  s.speed += ((want ? 26 : 0.7) - s.speed) * Math.min(1, dt * (want ? 9 : 1.8));
  s.ribs.rotation.z += dt * s.speed;
  const open = 0.55 * Math.max(drawn, held * 0.6) - 0.3 * after * Math.min(1, (shot - (cast?.hold ?? 0)) * 12);
  for (const c of s.claws) c.hinge.quaternion.setFromAxisAngle(c.across, -open);
  s.charge.scale.setScalar(Math.max(0.02, drawn ? 1 + 1.9 * drawn : held ? 1.5 + 0.35 * Math.sin(now * 0.05) : Math.min(1, Math.max(0, (shot - 0.3) * 1.2)) * (1 + 0.12 * Math.sin(now * 0.003 + id))));
  // Its tube of light, low at rest, swells evenly all through the charge, full as the shot leaves, then ebbs (the user
  // 23/12: « Je verrais bien la luminosité du tube violet augmenter graduellement »).
  const full = t < SPINDLE_CHARGE ? t / SPINDLE_CHARGE : held ? 1 : cast ? Math.exp(-(shot - cast.hold) * 2.2) : 0;
  // Its colour runs from a deep violet to a pale one: the violet alone only turned pink as it got brighter.
  s.thread.emissive.setHex(0x5a18d8).lerp(FULL_VIOLET, full * full);
  s.thread.emissiveIntensity = 0.22 + 2.4 * full + 0.03 * Math.sin(now * 0.003 + id);
  const mod = v.weapon!.mod!;
  const rest = (mod.userData.rest ??= mod.position.clone()) as Vector3;
  const kick = shot >= 0 && shot < 0.5 ? Math.min(1, shot * 25) * (1 - shot / 0.5) ** 2 : 0;
  mod.position.copy(rest).add(new Vector3(0, 0, -0.09 * kick * mod.scale.x).applyQuaternion(mod.quaternion));
  // On a nose, its body comes round while it charges, as far as its gun cannot turn (486).
  if (cast && v.weapon!.o.userData.yawMost !== undefined && t < SPINDLE_CHARGE + cast.hold) {
    if (Math.hypot(cast.x - v.root.position.x, cast.z - v.root.position.z) > 0.25 && (FACE_TO.has(id) || noseOff(v.weapon!.o, [cast.x, cast.z, cast.y])))
      FACE_TO.set(id, { x: cast.x * FP, y: cast.z * FP, until: now / 1000 + 0.1, fires: cast.at / 1000 + SPINDLE_CHARGE });
  }
  if (cast && t < 2.5) Object.assign(v.weapon!.o.userData, { aim: [cast.x, cast.z, cast.y], aimAt: cast.at, hold: cast.at + (SPINDLE_CHARGE + cast.hold) * 1000 });
}

/** The weapon module an entity shows: its kit, the default gun for an unarmed socle, none for an unarmed building. */
function weaponModule(e: Entity): string {
  // The Scarabée armed (Scarabée d'assaut) shows the turret of its own model instead (render/units.ts, scarabparts.py).
  if (e.type === 'scarabee') return '';
  if (!(e.def as { weapons?: string[] }).weapons) return '';
  if (e.kit) return `zw_${e.kit}`;
  return e.def.kind === 'unit' ? 'zw_mitrailleuse' : '';
}

/** Buildings seated into the ground (how far they sink, in tiles, and their contact shadow's width, by default their
 * footprint): the Z headquarters looked set down on the sand, the slim Tourelle as if it hovered. */
// Selection rings held lower than the 0.3 of buildings: the planted Furieux's flat socle, its ring round it near the ground (the user, 04/12).
// The Branche d'Yggdrasill's a touch lower than a building's 0.3 (the user, 06/12: « baisser un chouilla vers le bas »).
// The Émetteur's (and its two morphs', same slab) flat on the ground: at 0.3 it crossed its slab (about 0.5 high) halfway up and seemed to float (the user, 09/12).
/** How much higher than usual a flyer's ring rides (tiles): the Chimère's hoop and the Voyageur's dome are well above their model's origin (the user, 19/12, point 383). */
export const AIR_RING_RISE: Record<string, number> = { chimere: 0.3, voyageur: 0.3 };
/** A ring moved ahead of its unit, along its heading (tiles): the Créature's body leans forward over its legs (the user, 19/12, point 383). */
export const RING_AHEAD: Record<string, number> = { creature: 0.15 };
export const RING_LIFT: Record<string, number> = { furieux: 0.05, branche: 0.18, emetteur: 0.05, deflecteur: 0.05, pylonesanglant: 0.05, portail: 0.55 };
/** Where a building's modules stand (their tiles' middles from its own, data.ts at): its ring clears their platforms on
 * the ground each of them is laid at, higher than its own on a rough one (the user, 22/12: « qu'il passe au dessus des plateformes »). */
export const RING_OVER: Record<string, [number, number][]> = { portail: [[0, -2], [2, 0.5], [-2, 0.5]] };
/** A tree's own lights (its rune ring's glow, the Furieux's eyes…), hidden by grow, made to fade in instead of appearing at the end. */
function fadeIn(g: Growing): [Object3D, Material, number][] {
  const fades: [Object3D, Material, number][] = [];
  for (const o of g.hidden) {
    const m = (o as Mesh).material as Material | undefined;
    if (!m || Array.isArray(m) || (m as { isShaderMaterial?: boolean }).isShaderMaterial) continue;
    const c = owned(m.clone());
    c.transparent = true;
    c.opacity = 0;
    (o as Mesh).material = c;
    o.visible = true;
    fades.push([o, m, m.opacity]);
  }
  return fades;
}

/** The Protecteur opening out of the Branche at k (0..1), its pivot `pivot` (units.ts bloom, treeMorph). */
function bloomFrame(g: Growing, old: Growing | undefined, pivot: Object3D, yaw: number, fades: [Object3D, Material, number][], k: number, root: Object3D): void {
  const S = MathUtils.smootherstep;
  growStep(g, S(k, 0, 0.92), root);
  g.gild.value = 1 - S(k, 0.5, 1);
  if (old) growStep(old, 1 - S(k, 0.04, 0.85), root);
  const swap = k >= 0.45; // the shadows pass from the old tree to the new one when both are about half there
  for (const [mesh, , shadow] of g.originals) mesh.castShadow = swap && shadow;
  if (old) for (const [mesh, , shadow] of old.originals) mesh.castShadow = !swap && shadow;
  const turn = S(k, 0, 1);
  pivot.children[0].rotation.y = yaw - 0.5 * (1 - turn);
  const w = 0.82 + 0.18 * turn;
  pivot.scale.set(w, 0.92 + 0.08 * turn, w);
  for (const [o, , opacity] of fades) ((o as Mesh).material as Material).opacity = opacity * S(k, 0.55, 1);
}

/** A docked tower's socket for the Pod's arm (the user, 20/12: « la tourelle a une excroissance qui est faite pour brancher
 * le bras »): on its model's +z, its mouth's centre `y` of the model's height up and `out` of its depth from the middle
 * (tools/blender/z_tourelle.py: its mouth's centre 1.06 up of 2.385, its frame at z 0.69 of a depth from -0.49 to 0.71). */
const TOWER_PORT: Record<string, { y: number; out: number }> = { tourelle: { y: 0.444, out: 0.55 } };
const SEATED: Record<string, { sink: number; shadow?: number }> = { intelligence: { sink: 0 }, supreme: { sink: 0 }, tourelle: { sink: 0.05, shadow: 1.5 } };
/** Seconds a Z drone takes to scuttle to the centre of the site it raised. */
const DEPLOY_WALK = 0.6;
/** Seconds it takes to settle and spread its legs into a base. */
const DEPLOY_SPREAD = 1.2;

/** How far a ground ring may rise above its unit's feet to clear a ramp or a dune round it (world units). */
const RING_RISE = 0.35;
/** Ground this much higher than the owner's feet is a cliff, not a slope: the ring does not climb to it (it would
 * float in mid-air, as by a building at a cliff's foot); the wall hides the part of the ring behind it. */
const RING_CLIFF = 0.6;

/** Soldiers whose death clip ends kneeling or hunched: they are tipped onto their back as they fall. */
/** How far the Barge's belly doors swing out (radians), in how long (s), how long they stay out once a unit is in or out
 * (s), how near a unit on its way aboard opens them (tiles), and the reach of the hold's light on the ground (tiles). */
const HATCH = { angle: 1.33, time: 0.45, hold: 1.2, near: 2.5, pool: 1.8 };
const HATCH_LIGHT = 0xffa040;
/** The hold's lamplight falling to the ground: a cone 1 high, wide 1 at its foot, brightest up at the hold, its edges soft
 * (it fades where its side is seen edge on). One geometry and one material for every Barge. */
const SHAFT = new CylinderGeometry(0.32, 1, 1, 40, 1, true).translate(0, 0.5, 0);
const SHAFT_MAT = new ShaderMaterial({
  uniforms: { uColor: { value: new Color(HATCH_LIGHT) } },
  vertexShader: `varying float vH; varying vec3 vN; varying vec3 vE;
    void main() { vH = uv.y; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vE = -p.xyz; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 uColor; varying float vH; varying vec3 vN; varying vec3 vE;
    void main() { float e = abs(dot(normalize(vN), normalize(vE))); gl_FragColor = vec4(uColor, e * e * mix(0.05, 0.3, vH * vH)); }`,
  transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
});

/** A unit let out (user 23/12: « il faut que la lumière ambre s'ouvre avant l'apparition de l'unité débarquée »): the doors
 * part in `time` (s), quicker than for a boarding, the light stands alone `lit` (s), then the unit is drawn. Never later
 * than `max` (s), nor once it is `far` (tiles) from where it was set down. */
const LET_OUT = { time: 0.25, lit: 0.2, max: 0.6, far: 1 };

/** A unit's body and the soft shadows under it, drawn or not; the rest of its view (ring, box to click) stays. */
function showBody(v: View, shown: boolean): void {
  v.model.visible = shown;
  for (const o of v.root.children) if (o.userData.contact) o.visible = shown;
}

/** Whether a unit just let out of a Barge is still kept from the picture, its hold's light not up yet. Drawing only: the
 * simulation has set it down already, so it is shown at once if it is hurt or fires, if the Barge falls or is out of
 * sight, or if the light is up already (the next ones out). Its ring, its bar and its place are never held back. */
export function lettingOut(v: View, e: Entity, world: World, views: ReadonlyMap<number, View>, dt: number): boolean {
  if (v.aboard) {
    if (world.entities.get(v.aboard)?.type === 'barge') v.out = { from: v.aboard, t: 0, x: e.x, y: e.y, hp: e.hp + e.shield, cooldown: e.cooldown };
    v.aboard = undefined;
  }
  const o = v.out;
  if (!o) return false;
  o.t += dt;
  const barge = world.entities.get(o.from), from = views.get(o.from);
  if (!barge || barge.hp <= 0 || !from?.root.visible || !from.belly?.doors.length || from.belly.lit >= LET_OUT.lit || o.t >= LET_OUT.max
    || e.hp + e.shield < o.hp || e.cooldown > o.cooldown || Math.hypot(e.x - o.x, e.y - o.y) > LET_OUT.far * FP) v.out = undefined;
  return !!v.out;
}

/** How long a unit let out takes from the hold's light to its place (s), and how far off that may be (tiles). */
const FROM_BEAM = { time: 0.6, far: 5 };

/** How far off its place (x, z) a unit let out of a Barge is drawn: in the hold's light, wherever the Barge has flown since,
 * until its body is drawn, then over to its place, where the simulation set it down at once. Drawing only. */
export function fromBeam(v: View, x: number, z: number, views: ReadonlyMap<number, View>, dt: number): [number, number] {
  const barge = views.get(v.aboard ?? v.out?.from ?? 0);
  if (barge?.belly?.doors.length && barge.root.visible) {
    const [ox, oz] = [barge.root.position.x - x, barge.root.position.z - z];
    v.slip = Math.hypot(ox, oz) < FROM_BEAM.far ? { x: ox, z: oz, t: 0, at: [ox, oz] } : undefined;
  } else if (v.slip && (v.slip.t += dt) >= FROM_BEAM.time) v.slip = undefined;
  if (!v.slip) return [0, 0];
  const k = 1 - MathUtils.smoothstep(v.slip.t, 0, FROM_BEAM.time);
  return (v.slip.at = [v.slip.x * k, v.slip.z * k]);
}

/** The height it is drawn at on the way: the ground's under its body, not its place's, which left it hanging in the air
 * or sunk in the rock across a cliff. It takes the cliff in a quick stride, begun half a tile before a rise. */
export function beamGround(v: View, x: number, z: number, at: (x: number, z: number) => number, dt: number): number {
  const s = v.slip!, [ox, oz] = s.at;
  const ahead = Math.max(0, 1 - 0.5 / (Math.hypot(ox, oz) || 1));
  const y = Math.max(at(x + ox, z + oz), at(x + ox * ahead, z + oz * ahead));
  return (s.y = s.y === undefined ? y : s.y + (y - s.y) * Math.min(1, dt * 15));
}

/** Whether a unit let out of a Barge is walking from its light to its place (fromBeam): not one already on a foe, which
 * stands to shoot. Drawing only. */
export const offBeam = (v: View): boolean => !!v.slip && !v.aboard && v.aimAt === undefined && Math.hypot(v.slip.x, v.slip.z) > 0.2;

/** How far a body is drawn off its view's root: trailing it (drift), or Thor standing back to strike. */
const trail = (v: View): [number, number] => (v.drift || v.type === 'thor' ? [v.model.position.x, v.model.position.z] : [0, 0]);

/** The Barge's hold (user 23/12: « L'ouverture doit avoir lieu par le bas, pas par le toit »): its two belly doors open
 * while units board it or get out of it, its lamps lighting the ground below; shut otherwise. Drawing only: the
 * simulation boards and unloads at once. Returns how far open, 0 to 1. */
export function bargeHatch(v: View, e: Entity, world: World, dt: number): number {
  const load = world.load(e);
  const h = (v.belly ??= { doors: ['zhatch_0', 'zhatch_1'].map((n) => v.model.getObjectByName(n)).filter((o): o is Object3D => !!o), open: 0, load, hold: 0, lit: 0, out: false });
  if (!h.doors.length) return 0;
  h.hold = Math.max(0, h.hold - dt);
  if (load !== h.load) (h.hold = HATCH.hold), (h.out = load < h.load);
  h.load = load;
  let open = h.hold > 0;
  if (!open) for (const u of world.entities.values()) if (u.order?.kind === 'enter' && u.order.target === e.id && !u.inside && u.hp > 0 && world.gap(u, e) <= HATCH.near * FP) { open = true; break; }
  h.open = Math.min(1, Math.max(0, h.open + (open ? dt / (h.out ? LET_OUT.time : HATCH.time) : -dt / HATCH.time)));
  h.lit = h.open === 1 ? h.lit + dt : 0;
  const k = h.open * h.open * (3 - 2 * h.open);
  h.doors.forEach((o, i) => (o.rotation.z = (i ? 1 : -1) * HATCH.angle * k));
  if (k && !h.shaft) {
    SHARED.add(SHAFT);
    h.shaft = new Mesh(SHAFT, SHAFT_MAT);
    h.shaft.userData.noPick = h.shaft.userData.noAo = true;
    v.root.add(h.shaft);
  }
  if (h.shaft) {
    h.shaft.visible = k > 0;
    h.shaft.rotation.y = v.model.rotation.y;
    h.shaft.scale.set(0.75 * k, v.model.position.y + 0.2, 1.05 * k); // it widens as the doors part
  }
  return k;
}

/** A Caserne volante's take-off in the render (s): its rotors spool up on the spot, then it climbs. */
const SPOOL_S = 1;
const CLIMB_S = 2;
/** Its descent to the ground when it lands (s); it then settles a moment. It lays no paving there (paving.ts). */
const LAND_S = 1.8;
/** How far the Ankylosaure turns from its foe to swing its tail club onto it (radians). */
const CLUB_TURN = -Math.PI * 0.75; // three-eighths round: the club, swept, crosses the foe
/**
 * The saurians' and the Sphinx's strides (ground covered by one loop of their walk clip, two steps). The Sphinx's clip
 * covers 0.9 (tools/meshy/lion.py STRIDE): at its 3.4 tiles/s that is near four strides a second, a scurry, so it is
 * played as if it covered 1.25, slower and more like a stalk, its paws slipping a little. The Belluaire's covers 2.5 at its
 * drawn size (1.86 × UNIT_SCALE): its clip's thighs swing 0.8 as wide as the 5.4 measured first, each planted foot
 * slides back at an even pace and its body rises and falls a quarter as much (tools/meshy/belluaire-legs.mjs), so its steps
 * come faster than before and bounce less (the user 22/12); on the bench the planted claws keep within 5 px of their
 * place, the same clip at 2.25 sliding them back a tenth of the body's travel.
 */
const FEAST_Q = new Quaternion();
const FEAST_E = new Euler();
const SAURIAN_STRIDE: Record<string, number> = { allosaure: 2.2, ankylosaure: 1.5, sphinx: 1.25, belluaire: 2.5 };
/** Walkers on clips with a stride of their own, as the saurians: Apollon v5's Meshy walk covers 3.06 (its feet, two
 * steps of 0.83 at 1.9 high, drawn 3.5 high); the human stride had him run on the spot. The Titan's heavy walk covers
 * 2.0 at 2.07 high (tools/blender/dieux/titan_rig.py), drawn 2.4: 2.32, about one loop a second at his pace (the user,
 * 09/12: « ralentir son animation de marche »). Odin E2's covers 2.62 (two steps of 0.72 at 1.9 high, his spear's 2.2
 * drawn 4.0; the user 09/12: « son animation de marche est trop rapide »). The Créature bounds
 * (tools/meshy/quadruped.py walk): one long leap a cycle, at a slower beat than the 1.1 of the walkers (the user 09/12).
 * Seth v1's covers 2.86 (two steps of 0.84 at 1.9 high, drawn 3.23; tools/meshy/sethrigpack.py), Osiris v10's 3.6
 * at his drawn 3.29 × UNIT_SCALE, found on the bench (a fixed close shot of his feet in profile, the planted heel's
 * place frame by frame at 4.72, 4.2, 3.6 and 3.4: forward 3 px a frame at 4.2, back 1.2 at 3.4, within a pixel at
 * 3.6; the user 16/12 on 4.72: « Les pieds glissent légèrement : accélérer légèrement l'animation »); at 2.89 they
 * slid far.
 * The Assassin and the Druide walk on their rigs' own Meshy walk, not a run (the user 15/12: « ils ont une animation de
 * course alors qu'ils marchent », « leur foulée soit moins ample »): one loop covers 1.42 and 1.48 at their drawn size,
 * UNIT_SCALE included (0.9 and 0.95 × 1.65; tools/meshy/foulee.py at k 1, which prints these). Measured without
 * UNIT_SCALE they played 1.65 times too fast (the user 15/12: « ralentir fortement l'animation de marche »).
 * The Cadavre réanimé shambles (tools/meshy/zombiewalk.py at k 1.7, drawn 0.72 × 1.65; the user 21/12: « plus lente et
 * proche de celle d'un zombie »): its loop covers 1.63, played as if 2.6 (the user 22/12: « baisser la vitesse d'animation »),
 * about 1.1 loops a second where the Serf's walk ran 2.6: slower than the ground, its feet slide a little, accepted. */
const CLIP_STRIDE: Record<string, number> = { titan: 2.32, creature: 1.4, cuve: 1.167, seth: 2.86, osiris: 3.6, assassin: 1.42, druide: 1.48, cadavre: 2.6, phalangiste: 1.4 };
const STAFF_Q = new Quaternion();
const STAFF_P = new Quaternion();
/** The Druide's staff stands straight in its hand through every clip (the user 14/12: « le bâton semble mal tenu en
 * main »): the hand carries it, its turn is the one it was given in the character's frame (models.ts arm, grip staff). */
function standStaff(v: View): void {
  const held = v.model.getObjectByName('held');
  const stand = held?.userData.stand as number[] | undefined;
  if (!held?.parent || !stand) return;
  let frame: Object3D | null = held.parent;
  while (frame && !frame.userData.staffFrame) frame = frame.parent;
  if (!frame) return;
  frame.getWorldQuaternion(STAFF_Q).multiply(STAFF_P.fromArray(stand));
  held.quaternion.copy(held.parent.getWorldQuaternion(STAFF_P).invert().multiply(STAFF_Q));
}
/** The Discobole's wheel: how long it takes to catch up with a change of speed (s). */
const WHEEL_LAG = 0.35;
/** Human machines on tracks: they jolt and rock as they roll, instead of bouncing like walkers. */
const TRACKED = new Set(['scarabee', 'pegase']);
/** Those that go up in mist where they die, without falling or leaving a body (the user, 04/12, the air Élémentaire). */
const EVAPORATE = new Set(['elemair']);
const EVAPORATE_S = 1.4;
/** Its own materials, see-through, to fade out (the living ones are shared by every unit of a team): each one's last
 * colour, whatever its own shader made of its alpha (the ether skin sets it anew), times `userData.fade`. */
function toMist(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    // Its shadow does not fade with it: a dark blot left growing on the ground as it swelled (the user, 04/12: "retirer
    // les projections de débris au sol").
    o.castShadow = false;
    const fade = (m: Material): Material => {
      const c = m.clone();
      const f = (c.userData.fade = { value: 1 });
      c.onBeforeCompile = (shader, r) => {
        m.onBeforeCompile.call(c, shader, r);
        shader.uniforms.mistFade = f;
        shader.fragmentShader = `uniform float mistFade;\n${shader.fragmentShader.replace(/}\s*$/, 'gl_FragColor.a *= mistFade;\n}')}`;
      };
      c.customProgramCacheKey = () => `${m.customProgramCacheKey()}mist`;
      c.transparent = true;
      c.depthWrite = false;
      out.push(c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(fade) : fade(o.material);
  });
  return out;
}

/** A Dieux unit coming in (EntityRenderer.warpIn). */
type Warp = { age: number; reach: number; at: Vector3; off: Vector3; ao: [Mesh, unknown][]; worn: Object3D[]; light?: GodLight };
/** A god's death (the user, 04/12: a light exploding inwards, ~1.5 s): it freezes and whitens to gold over GOD_GOLD_S,
 * then its body dissolves from its edges in to its chest by GOD_GONE_S; render/effects.ts godFall draws the light that
 * gathers there, and the spark. */
const GOD_GOLD_S = 0.22;
const GOD_GONE_S = 1.0;
type GodLight = { mats: Material[]; gold: { value: number }; edge: { value: number }; centre: { value: Vector3 }; floor: { value: number }; reach: number; back: [Mesh, Material | Material[], boolean][]; whole: Mesh[] };
/** Its own materials (the living ones are shared by every unit of a team), turning white-gold by `gold` and cut away
 * beyond `edge` (world units) of `centre`, the cut ragged and glowing. What lies on the ground at `floor`, flat or away
 * from its feet, goes at once: nothing of a god's death on
 * the ground (the user, 04/12). A material whose shader has no skinning chunk (a hand-made one) only turns to gold, and goes with the
 * rest at the end. */
export function toLight(root: Object3D, centre: Vector3, reach: number, floor = -1e9): GodLight {
  const light: GodLight = { mats: [], gold: { value: 0 }, edge: { value: reach }, centre: { value: centre }, floor: { value: floor }, reach, back: [], whole: [] };
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    // What it wore, to be put back once it has come in (warpIn).
    light.back.push([o, o.material, o.castShadow]);
    if ((Array.isArray(o.material) ? o.material : [o.material]).some((m) => (m as ShaderMaterial).isShaderMaterial)) light.whole.push(o);
    o.castShadow = false; // a shadow would stay whole as the body goes
    const lit = (m: Material): Material => {
      const c = m.clone();
      c.onBeforeCompile = (shader, r) => {
        m.onBeforeCompile.call(c, shader, r);
        Object.assign(shader.uniforms, { godGold: light.gold, godEdge: light.edge, godCentre: light.centre, godFloor: light.floor });
        const cut = shader.vertexShader.includes('#include <skinning_vertex>');
        if (cut) {
          shader.vertexShader = `varying vec3 vGodW;\n${shader.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvGodW = (modelMatrix * vec4(transformed, 1.0)).xyz;')}`;
        }
        shader.fragmentShader = `uniform float godGold;\nuniform float godEdge;\nuniform vec3 godCentre;\nuniform float godFloor;\n${cut ? 'varying vec3 vGodW;\n' : ''}${shader.fragmentShader.replace(
          /}\s*$/,
          `gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.78, 0.4) * (0.75 + 0.5 * dot(gl_FragColor.rgb, vec3(0.33))), godGold * 0.75);
${cut ? `vec3 godUp = normalize(cross(dFdx(vGodW), dFdy(vGodW)));
if (vGodW.y < godFloor + 0.2 && (abs(godUp.y) > 0.92 || distance(vGodW.xz, godCentre.xz) > 0.9)) discard;
float godN = fract(sin(dot(floor(vGodW * 9.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
float godD = distance(vGodW, godCentre) + godN * 0.3;
if (godD > godEdge) discard;
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.6, 1.3, 0.7), smoothstep(godEdge - 0.18, godEdge, godD));` : ''}
}`,
        )}`;
      };
      c.customProgramCacheKey = () => `${m.customProgramCacheKey()}godlight`;
      light.mats.push(c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material);
  });
  return light;
}
/**
 * The Walkyrie throws her spear (the user, 04/12: "elle doit lancer sa lance qui se transforme en projectile"): the
 * one in her hand (the mesh `lance`, tools/meshy/lineprop.py) goes as the shot leaves, the thrown one flies
 * (effects.ts), and a spear is back in her hand once it has landed.
 */
const SPEAR_GONE_MS = 750;
function throwSpear(v: View, id: number, world: World, dt: number): void {
  const ud = v.model.userData;
  if (ud.lance === undefined) {
    ud.lance = [];
    v.model.traverse((o) => o.name.startsWith('lance') && (ud.lance as Object3D[]).push(o));
  }
  for (const shot of world.shots) if (shot.id === id) ud.thrown = 0;
  ud.thrown = ((ud.thrown as number | undefined) ?? 1e9) + dt * 1000;
  for (const o of ud.lance as Object3D[]) o.visible = ud.thrown >= SPEAR_GONE_MS;
}
const FALL_FLAT = new Map([['soigneur', 1], ['alchimiste', 1], ['discobole', 1]]); // which way: +1 face down, -1 on the back
/** Trees that fall rather than slump: how far over they go (rad), how much of their height they lose, how much
 * lighter their bark stays than a corpse's (views.ts toCorpse). A tall thin spire
 * squashed where it stood was a small dark lump (the user 30/12: its corpse taken up again before the push). */
const FELLED = new Map<string, number[]>([['protecteurmob', [1.1, 0.2, 3]], ['drone', [0.16, 0.5]]]); // the Drone on its belly among its legs: further over, those on that side went under the ground
/** Characters whose fall ends lying down, their body laid along the ground, a slope's too; and how far its clip leaves it
 * under the ground (world units), raised by that as it falls. */
const LIES = new Map([['creature', 0.2], ['assassin', 0]]);
/** A death burst's material: sparks for a machine, dark drops for the living. */
function burstMaterial(mechanical: boolean): PointsMaterial {
  return mechanical
    ? new PointsMaterial({ map: spark(), size: 9, sizeAttenuation: false, color: 0xffc070, transparent: true, depthWrite: false, blending: AdditiveBlending })
    : new PointsMaterial({ map: dropTexture(), size: 8, sizeAttenuation: false, transparent: true, depthWrite: false, alphaTest: 0.3 });
}

/** Kept, never disposed: while they stand, so do the death bursts' two shader programs (see burstSamples). */
const BURST_KEEP: PointsMaterial[] = [];

/**
 * A point of each kind of death burst at `at`, for the warm-up to draw (render/prewarm.ts): the first unit to die
 * compiled both programs mid-game, a small freeze. Their materials are kept for good, so the programs are never let
 * go either (each burst disposes its own material when it fades, which freed them after a quiet spell).
 */
export function burstSamples(at: Vector3): Points[] {
  return [false, true].map((mechanical) => {
    const m = burstMaterial(mechanical);
    BURST_KEEP.push(m);
    const p = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([at.x, at.y, at.z]), 3)), m);
    p.userData.noPick = true;
    return p;
  });
}

/** How long a unit takes to fall when it dies, and its death burst lasts (s). */
const DIE_S = 0.3;
const BURST_S = 0.4;

/** Keeps one 3D object per simulated entity, interpolated between ticks. */
/** Scratch vectors for the left arm's IK (leftGrip). */
const [IK_T, IK_S, IK_E, IK_H, IK_U, IK_P, IK_W, IK_A, IK_B] = Array.from({ length: 9 }, () => new Vector3());
const IK_Q = new Quaternion();
const IK_R = new Quaternion();
/** Scratch for a gunner's fists on his gun's two grips (holdFists, fistOn). */
const [GUN_P, GUN_A, FIST_F, FIST_W, FIST_D, FIST_U, FIST_X] = Array.from({ length: 7 }, () => new Vector3());
const [GUN_Q, FIST_Q, FIST_R] = [new Quaternion(), new Quaternion(), new Quaternion()];
const GUN_S = new Vector3();
/** World rotations of an arm's parent, upper arm and forearm (fistOn). */
const [ARM_P, ARM_U, ARM_F] = [new Quaternion(), new Quaternion(), new Quaternion()];
const FIST_M = new Matrix4();
/** The Réservoir's cannon (sources-3d marche.py): how far up its bone its mouth is; what layBore keeps of it. */
const BORE_MOUTH = 0.601;
/** `way`: where what leaves a mouth there sets off (a unit direction into `out`); kept while `hold` (s) lasts. */
type BoreWay = (mouth: Vector3, out: Vector3) => Vector3 | undefined;
type Bore = { rest: Quaternion; mount: Quaternion; up: number; yaw: number; way?: BoreWay; hold?: number; lag?: number; free?: number };
/** How far its mount turns to either side, and how fast (rad, rad/s): 746, the user 31/12, option B of the turning cannon. */
const BORE_ARC = Math.PI / 3;
const BORE_TURN = 5;
/** Held on its shot while its jet leaves (0.44 s, effects.ts), then eased back onto its foe over so long (s): the user 31/12, « Oui, corrige ». */
const BORE_HOLD = 0.5;
const BORE_CATCH = 0.25;
const boreKept = (v: View, bore: Object3D): Bore => (v.model.userData.bore ??= { rest: bore.quaternion.clone(), mount: bore.parent!.quaternion.clone(), up: 0, yaw: 0 }) as Bore;
const wrapped = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The way (rad) a Réservoir faces to aim its cannon along `to`: as it stands while the mount reaches it, else turned just enough. */
export const boreStance = (heading: number, to: number): number => {
  const d = wrapped(to - heading);
  return Math.abs(d) <= BORE_ARC ? heading : to - Math.sign(d) * BORE_ARC;
};
/** The step to take from `at`, `miss` short of the mark, by what the last step changed: all of `miss` at first, less if that overshoots. */
const secant = () => {
  let last: [number, number] | undefined;
  let share = 1;
  return (at: number, miss: number): number => {
    if (last && Math.abs(last[1] - miss) > 1e-6 && at !== last[0]) share = MathUtils.clamp((at - last[0]) / (last[1] - miss), 0.1, 1);
    last = [at, miss];
    return miss * share;
  };
};
const [BORE_A, BORE_B, BORE_M, BORE_W] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const [BORE_Q, BORE_P] = [new Quaternion(), new Quaternion()];
/** The launcher in its own frame (sources-3d/humains-phalange-0304/armement/arme.py): the fist's middle on each grip and the way up it, its butt. */
const PISTOL = { at: new Vector3(0, -0.062, 0.016), up: new Vector3(0, 0.968, 0.252) };
const FOREGRIP = { at: new Vector3(0, -0.062, 0.335), up: new Vector3(0, 1, 0) };
const BUTT = new Vector3(0, -0.03, -0.325);
/** How the gun is held: where its butt sits from the right shoulder (out, up, on), carried then fired, and which way each
 * elbow goes (out, up, back). Carried, its barrels stay up, near where they fire (the user 27/12: « il faut qu'il tienne tout
 * le temps son fusil pointé vers le haut »), the mouths clear of the mask: radians to the left, slope. Fired, along its shot. */
const GUN_CARRY = { butt: [0.15, -0.37, 0.04], yaw: 0.2, slope: 0.66 };
const GUN_FIRED = { butt: [0.3, -0.45, 0.14] };
const ELBOWS = { r: [1, -0.6, 1.2], l: [1.6, -1.4, 0] };
/** How long (s) the Phalange's chest takes to settle once stopped. */
const SETTLE_S = 2;
const [LOOK_Q, LOOK_C] = [new Quaternion(), new Quaternion()];
/** How long (s) its barrel takes to go up to fire, and down again. */
const GUN_UP = 0.18;
/** How long (s) the kick of a shot that waited for its barrel lasts: about the others' (a fifth of its cooldown). */
const GUN_BACK = 0.3;
/** How it stands to fire (bone, axis, radians, and what the shot's kick adds): braced behind the gun, as a man fires a grenade
 * launcher in a lob, its butt clamped against his side (the user 26/12: « Là il tient son arme à distance en tirant »). The
 * body turned to the right and leaning on, rocked back by the shot, the head staying on the foe (faceAhead); the left leg well
 * ahead with its knee bent, the right one braced behind, both feet flat; and how much lower that puts it. */
const STANCE: readonly (readonly [string, 'up' | 'side', number, number?])[] = [['Hips', 'up', -0.66], ['neck', 'up', 0.66], ['Spine02', 'side', 0.15, -0.36], ['LeftUpLeg', 'side', -0.5], ['LeftLeg', 'side', 0.55], ['LeftFoot', 'side', -0.05], ['RightUpLeg', 'side', 0.3], ['RightLeg', 'side', 0.03], ['RightFoot', 'side', -0.33]];
const STANCE_LOW = 0.04;
/** How far back along itself the gun goes at its shot, and out, clear of the belt. */
const [GUN_KICK, GUN_CLEAR] = [0.08, 0.06];

/** Scratch vectors for a drilling Serf's hands and tool (holdBit). */
const [HAND_R, HAND_L, HAND_S, HAND_P] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
/** How much of its attack clip's nod the Sphinx keeps as it spits (the user 07/12: « atténuer le hochement »). */
const SPIT_NOD = 0.35;
/** The Sphinx's bow round a turn (bendIntoTurn): each bone's turn about the up axis, in turns of its bend, over its
 * parent's: hips back the other way (its hindquarters on the arc), spine on to lead with its front, neck and head
 * further, the tail swung out. */
const TURN_BEND: [string, number][] = [['hips', -0.35], ['spine', 0.85], ['neck', 0.4], ['head', 0.3], ['tail0', 0.7], ['tail1', 0.35], ['tail2', 0.2]];
const BEND_P = new Quaternion();
const BEND_Q = new Quaternion();
const BEND_R = new Quaternion();
const [SWEEP_M, SWEEP_N, SWEEP_O] = [new Matrix4(), new Matrix4(), new Matrix4()];
const SWEEP_P = new Vector3();
/** The Belluaire's cut (404): the right fist's grip's distance from the lance's origin along it (its butt at 0.48
 * behind the origin). Lengths in the model's metres (its arms 0.37 long). */
const SCYTHE_GRIP = -0.33;
/** In the right hand's own frame: its fingers' way, and the way a shaft's point goes across its closed fist (as its idle
 * clip has it, squared to the fingers). */
const HAND_AXIS = new Vector3(-0.06, 1, -0.03).normalize();
const FIST_ACROSS = new Vector3(0.68, 0, 0.73).addScaledVector(HAND_AXIS, -new Vector3(0.68, 0, 0.73).dot(HAND_AXIS)).normalize();
/** How far a wrist bends (rad). */
const WRIST = 0.6;
const SCYTHE_Q = new Quaternion();
/** The Belluaire's cut (404): how far under its hips the saddle its seat tips about is (m), the share of the rider's
 * lean its hips take (the pelvis sliding out), and how much further than its chest its head turns. */
const SEAT_DROP = 0.35;
const HIP_SHARE = 0.35;
const HEAD_SHARE = 0.4;
/** The most the rider's neck and head turn together to hold its face up as it leans (rad), the neck's part, and how far
 * above level it looks (tools/meshy/belluaire-fist.mjs, the same in its clips). */
const NECK_MAX = 0.95, NECK_SHARE = 0.4, FACE_UP = 0.09;
const [HAND_Q, SPIT_Q, SPIT_R] = [new Vector3(), new Quaternion(), new Quaternion()];

/** A site not drawn for more than this (ms) came out of sight: it stands at once as it is. */
const STAGE_SEEN_MS = 500;
/** How long a type's site pictures are kept after its last site: past a destroyed one's fall (RUIN_S). */
const SITE_KEPT_MS = 15000;
/** How long a finished building's scaffolding takes to come down (s). */
const SCAFFOLD_DOWN_S = 0.8;
/** The states of a building's site (`names`, site-states.ts), set as its finished model `body` is, and that one last. */
function siteStages(names: string[], body: Object3D, e: Entity): NonNullable<View['stages']> {
  const reach = (o: Object3D) => {
    const b = new Box3().setFromObject(o);
    return Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z);
  };
  const full = reach(body);
  const [file, total] = [scaffoldModel(e.type), (e.def as BuildingDef).buildTime];
  const all = [...names, ...(SCAFFOLDED.has(e.type) ? [file] : [])].map((name) => {
    const o = model(name, teamMaterials[e.owner] ?? neutral, e.id);
    o.position.copy(body.position);
    o.quaternion.copy(body.quaternion);
    o.scale.multiplyScalar(LOOK_SCALE[e.type] ?? 1);
    return o;
  });
  const round = Math.max(...all.slice(names.length).map(reach), 0);
  const p = 1 - e.buildLeft / ticks(total);
  const scaffold = all[names.length] && new Scaffold(all[names.length], total, isLite(), e.type);
  scaffold?.work(p);
  for (const o of all) {
    // as create does for what the view holds as it is made
    occluder(o, e.owner);
    stableShadowDepth(o);
  }
  const states = all.slice(0, names.length);
  return { models: [...states, body], wide: [...states.map((o) => Math.max(1, reach(o) / full, round / full)), 1], i: names.length, at: -Infinity, scaffold, p, down: 0 };
}
/** State `i` alone in the view's model: what breaks it up, greys, picks or measures it meets that one only. */
function showStage(v: View, i: number): void {
  const s = v.stages!;
  s.models[s.i].removeFromParent();
  v.model.add(s.models[i]);
  if (s.scaffold) v.model.add(s.scaffold.root); // after it: the first child is the building
  if (s.models[i + 1]) COMING.set(v.model, s.models[i + 1]);
  else COMING.delete(v.model);
  s.i = i;
}

/** A building model's size as drawn (its template, at its look scale), cached: a morph's scaffolding fits the larger. */
const SITE_SIZES = new Map<string, Vector3>();
function siteSize(type: string): Vector3 {
  let size = SITE_SIZES.get(type);
  if (!size) {
    // Its own model first, as model() draws it: LOOKS still points the Grand Conseil at the Conseil's.
    const t = templates.get(type) ?? templates.get(LOOKS[type] ?? type);
    size = t ? new Box3().setFromObject(t).getSize(new Vector3()).multiplyScalar(LOOK_SCALE[type] ?? 1) : new Vector3(2, 2, 2);
    SITE_SIZES.set(type, size);
  }
  return size;
}

/**
 * Off the view (and its margin) a model's matrices wait (sync's end) and it is not drawn meanwhile: its frozen matrices
 * hold an old place, or none for a model made out of view, and a frozen place within the view was drawn there (a Z
 * headquarters raised far off stood at the map's north corner, half in the void, a tree on it: backlog 276). The views
 * hidden here, to be shown again as the next sync begins.
 */
export function parkOffView<T extends { root: Object3D }>(views: Iterable<T>, inView: (x: number, z: number) => boolean): T[] {
  const parked: T[] = [];
  for (const v of views) {
    if (inView(v.root.position.x, v.root.position.z)) {
      delete (v.root as Partial<Object3D>).updateMatrixWorld;
      continue;
    }
    // its parts' too: three walked on into a root that keeps its world matrix, each part's own worked out again and put
    // under it (the frame's largest work on a phone late in a game, mesures 20/12). Only the renderer's walk waits: its
    // world matrix not frozen (matrixWorldAutoUpdate), who asks for a place meanwhile (localToWorld, getWorldPosition)
    // gets it worked out from where it stands, not the origin (a Portail's slit off the view, its units falling from the
    // map's corner to it: backlog 390).
    v.root.updateMatrixWorld = waits;
    if (!v.root.visible) continue;
    v.root.visible = false;
    parked.push(v);
  }
  return parked;
}

/** `o[key]`, found by `find` the first time only: none found is kept too (as null), not looked for again each frame as
 * `o[key] ??= find() ?? null` did, which looked again for every model without one (a turret, tracks, a bow). */
function once<T>(o: Record<string, unknown>, key: string, find: () => T | null | undefined): T | null {
  if (!(key in o)) o[key] = find() ?? null;
  return o[key] as T | null;
}

/** A parked root's updateMatrixWorld (parkOffView): nothing while it is hidden, the renderer's walk; shown again at the
 * next sync's start, what its animation asks for is worked out as before. */
function waits(this: Object3D, force?: boolean): void {
  if (this.visible) Object.getPrototypeOf(this).updateMatrixWorld.call(this, force);
}

/** Z buildings whose texture is their painted picture, cast onto the model from the game's camera: it reads true from
 * that one side, so they are not turned to the map's centre. */
const PAINTED_VIEW = new Set(['intelligence', 'supreme', 'plateforme']);

/** The socles that fold themselves up into their egg (zfold.ts): the walkers; the flyers draw in, until they are redesigned. */
const FOLDS = new Set(['quadripode', 'hexapode', 'octopode']);
/** The Z buildings that evolve through the Z egg (zmorph.ts), and into what. */
const ZMORPH: Record<string, string> = { intelligence: 'supreme', pod: 'podsup', nid: 'grandnid', centresocles: 'grandetaniere', armement: 'armementplus', optimisation: 'centrek' };
/** Their egg widened and heightened past its fit (zmorph.ts grow), so it holds both buildings, corners and tops: a round egg on a square foot. */
const ZEGG_GROW: Record<string, [number, number]> = { podsup: [1.3, 1.25], grandnid: [0.85, 1.1], grandetaniere: [1.42, 1.55], armementplus: [1.38, 1.13], centrek: [1.46, 1.2] };
/** The share of the Intelligence's debris its plates throw up, by the building's size in tiles. */
const ZEGG_DEBRIS: Record<number, number> = { 2: 0.35, 3: 0.65, 4: 1 };

/** Isis's Résurrection: how far from her a new unit counts as raised (tiles, past her largest radius), how long it takes to stand. */
const RAISE_REACH = 14;
const RISE_S = 1.2;

/**
 * Where units fell, kept longer than their bodies stay drawn (the Résurrection raises the fallen of the last 20 s): only a
 * unit standing where one of its kind and side fell gets up off its side. A Sphinx just trained near a Résurrection lay
 * on its flank as if raised (backlog 417).
 */
export interface Fallen { type: string; owner: number; x: number; z: number; at: number }
const FALLEN_KEEP_MS = 60_000;
/** How far (tiles) the raised unit may stand from where it fell (spawn moves it off anything in its way). */
const FALLEN_NEAR = 1;

/** The fallen unit of this kind and side where (x, z) is, taken off the list; none: it was not raised. */
export function takeFallen(fallen: Fallen[], type: string, owner: number, x: number, z: number, now: number): Fallen | undefined {
  const i = fallen.findIndex((f) => f.type === type && f.owner === owner && now - f.at <= FALLEN_KEEP_MS && Math.hypot(f.x - x, f.z - z) <= FALLEN_NEAR);
  return i < 0 ? undefined : fallen.splice(i, 1)[0];
}

/** A raised unit getting up off its side, by the clock and not by the frames it was drawn: hidden a while, it is up. */
export function riseTilt(rise: { at: number; side: number }, now: number): { roll: number; drop: number; done: boolean } {
  const t = (now - rise.at) / 1000;
  const k = MathUtils.smootherstep(t, 0, RISE_S);
  return { roll: rise.side * (Math.PI / 2) * 0.85 * (1 - k), drop: -0.12 * (1 - k), done: t >= RISE_S };
}

/** Flyers that keep level as they go, no nose-down lean nor bank in turns (the Chimère, the user 15/12: « ne pas pencher le
 * vaisseau lorsqu'il avance », then « elle doit rester à plat »; the Conseil Itinérant, the user 30/12: « Ne pas pencher le
 * bâtiment quand il se déplace »). */
const LEVEL = new Set(['chimere', 'conseilitinerant']);
/** Unrigged models with weight: their drift rate (drift; the Chimère, the user 15/12: « ajouter de l'inertie »). */
const WEIGHTY: Record<string, number> = { chimere: 2.5 };
/** How far a drifting body may trail its place (tiles); past DRIFT_SNAP (a recall, a teleport) it is there at once. */
const DRIFT_MAX = 0.6;
const DRIFT_SNAP = 3;
/**
 * A body with weight (RigSpec.inertia): its model trails the sim's place on a damped spring of rate `w`, so it gathers
 * speed as it sets off and slows to a halt: critically damped, no overshoot; `zeta` under 1 (RigSpec.bounce), a little. Render only: the entity stays where the sim
 * puts it; its ring, bars and picking follow the body (shift).
 */
export function drift(v: View, w: number, dt: number, most = DRIFT_MAX, zeta = 1): void {
  const { x, z } = v.root.position;
  const d = (v.drift ??= { x, z, vx: 0, vz: 0, px: x, pz: z });
  if (Math.hypot(d.x - x, d.z - z) > DRIFT_SNAP) Object.assign(d, { x, z, vx: 0, vz: 0 });
  // Stiff enough that its steady lag (2 speed / w) stays inside `most`: a soft spring at full pace crept a third of a
  // second, then lurched to the sim's speed as the limit below caught it (Gaïa's jolts, the user 05/12).
  if (dt > 0) w = Math.max(w, (2 * Math.hypot(x - d.px, z - d.pz)) / dt / (0.9 * most));
  for (let left = Math.min(dt, 0.25); left > 0; left -= 0.02) {
    const h = Math.min(left, 0.02);
    d.vx += (w * w * (x - d.x) - 2 * zeta * w * d.vx) * h;
    d.vz += (w * w * (z - d.z) - 2 * zeta * w * d.vz) * h;
    d.x += d.vx * h;
    d.z += d.vz * h;
  }
  let ox = d.x - x;
  let oz = d.z - z;
  const far = Math.hypot(ox, oz);
  if (far > most) {
    ox *= most / far;
    oz *= most / far;
    d.x = x + ox;
    d.z = z + oz;
    // Held at its furthest, it goes the sim's pace: no speed stored up to overshoot when it stops.
    if (dt > 0) [d.vx, d.vz] = [(x - d.px) / dt, (z - d.pz) / dt];
  }
  d.px = x;
  d.pz = z;
  v.model.position.x = ox;
  v.model.position.z = oz;
}

/** Where the bar of a building under a tall spire stands, in tiles: over its roofs, as the Conseil's, not two tiles over its dome in the void (763). */
const ROOF_TOP: Record<string, number | undefined> = { grandconseil: 4.5 * COUNCIL_SCALE, conseilitinerant: FLY_HEIGHT + (4.5 - FLY_HEIGHT) * COUNCIL_SCALE /* from its hull, aloft */ };
const PART = new Box3();
/** Vertices read at most per part for a model's precise top (solidBounds). */
const PRECISE_VERTS = 600;
const VERT = new Vector3();
/** How far a god's tree's roots go from its middle, in tiles. */
/** The trees that take root and pull themselves up as one movement of their roots (rootdive.ts), and what each is planted. */
const DIVES: Record<string, string | undefined> = { branchemob: 'branche', protecteurmob: 'protecteur' };
const ROOTS: Record<string, number | undefined> = { branche: 0.7, protecteur: 0.95, furieux: 0.95 };
/** How high a building's flames burn against the others' (the user 29/12: the Émetteur's family « beaucoup plus grosses », « pas de flamme pour l'orbe »); the modules' (foot.ts BODIES) twice as high (he picked it the same day), three narrow ones two tiles wide no higher than the Totem's (« A pour l'assembleur inférieur, B pour les autres »). */
const FLAMES: Record<string, number | undefined> = { emetteur: 2.2, pylonesanglant: 2.2, deflecteur: 2.2, orbe: 0, modobservatoire: 1, modpyramide: 1, modautel: 1 };
/** The modules' fires as they were on 2 by 2 tiles, before the ones they are drawn on (backlog 698). */
const FIRE_SIZE: Record<string, number | undefined> = { modassembleur: 2, modobservatoire: 2, modpyramide: 2, modautel: 2 };
/** The corner a building breaks at once badly damaged, fixed per building, and where it burns there. */
function wreckCorner(v: View, e: Entity) {
  v.root.updateMatrixWorld(true);
  const round = RUIN_TUNE[v.type]?.round;
  const box = solidBounds(v.model, !!round, new Box3()); // point by point: a turned model's own box, turned, is too wide
  if (box.isEmpty()) box.setFromObject(v.model);
  if (round) {
    const c = box.getCenter(new Vector3()), s = box.getSize(new Vector3());
    box.setFromCenterAndSize(c, s.set(s.x * round, s.y, s.z * round));
  }
  const ground = v.root.position.y;
  if (ROOF_TOP[v.type]) box.max.y = ground + ROOF_TOP[v.type]!; // its fires on its roofs, not as high as its spire
  const h = Math.max(0.4, box.max.y - ground);
  // which corner breaks, and how: fixed per building
  const rnd = (i: number) => ((Math.sin(e.id * 12.9898 + i * 78.233) * 43758.5453) % 1 + 1) % 1;
  // a front corner, towards the camera (the game's view looks north): the break seen, not hidden behind the building
  const ix = rnd(1) < 0.5 ? 1 : -1, iz = 1;
  const cx = MathUtils.lerp(box.min.x, box.max.x, 0.5 + ix * (0.02 + 0.12 * rnd(3)));
  const cz = MathUtils.lerp(box.min.z, box.max.z, 0.5 + iz * (0.02 + 0.12 * rnd(4)));
  const cornerX = ix > 0 ? box.max.x : box.min.x, cornerZ = iz > 0 ? box.max.z : box.min.z;
  const cell = new Vector3((cx + cornerX) / 2, ground, (cz + cornerZ) / 2);
  // broken at a slant, lower at the corner
  const yAt = ground + h * (0.3 + 0.15 * rnd(5));
  const n = new Vector3(ix * (0.5 + 0.4 * rnd(6)), -1, iz * (0.5 + 0.4 * rnd(7))).normalize();
  const out = new Vector3(ix, 0, iz).normalize();
  const R = Math.max(0.3, Math.min(Math.abs(cornerX - cx), Math.abs(cornerZ - cz)));
  return { box, ground, h, rnd, ix, iz, cx, cz, cornerX, cornerZ, cell, yAt, n, out, R, fire: cell.clone().setY(yAt - h * 0.05), foot: new Vector3(cell.x + out.x * R * 0.5, ground, cell.z + out.z * R * 0.5) };
}
/**
 * The bounds of a model's solid parts: its meshes only. Its glows and particles (sprites, points) and outlines (lines)
 * are left out: a god's halo sprite, two tiles over its head, lifted its bars that far (2026-12-04). `precise`: vertex by
 * vertex, skinned meshes as posed (as Box3.setFromObject does); otherwise each part's own bounds.
 */
function solidBounds(model: Object3D, precise: boolean, box: Box3): Box3 {
  box.makeEmpty();
  model.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.geometry) return;
    const pos = m.geometry.attributes.position;
    if (precise && pos && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) {
      // At most PRECISE_VERTS vertices a part: a skinned vertex is posed on the CPU, and a god's tens of thousands, every
      // second for each one with a bar, held the overlay 15 to 37 ms once a second (Safari, 2026-12-05). A bar's height
      // needs no finer.
      const step = Math.max(1, Math.floor(pos.count / PRECISE_VERTS));
      for (let i = 0; i < pos.count; i += step) box.expandByPoint(m.getVertexPosition(i, VERT).applyMatrix4(m.matrixWorld));
      return;
    }
    // Its own bounds, not its children's (they are counted on their own); an instanced part: all its instances'.
    const inst = m as unknown as { isInstancedMesh?: boolean; boundingBox: Box3 | null; computeBoundingBox(): void };
    if (inst.isInstancedMesh) {
      if (!inst.boundingBox) inst.computeBoundingBox();
      PART.copy(inst.boundingBox!);
    } else {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      PART.copy(m.geometry.boundingBox!);
    }
    box.union(PART.applyMatrix4(m.matrixWorld));
  });
  return box;
}

const Z_FRAME_OPACITY = 0.35;

/** Its own copies of a mesh's material(s), cut by the plane; inner faces drawn so the cut reads as solid, not hollow. */
function cutSolid(material: Material | Material[], plane: Plane): Material | Material[] {
  const cut = (m: Material) => {
    const c = standsFor(owned(m.clone()), m);
    c.onBeforeCompile = m.onBeforeCompile; // clone() drops it: the Z's own grade, their paint pale till they were done
    c.customProgramCacheKey = m.customProgramCacheKey;
    c.clippingPlanes = [plane];
    c.clipShadows = true;
    c.side = DoubleSide;
    return c;
  };
  return Array.isArray(material) ? material.map(cut) : cut(material);
}

/** The Tourelle's gun turning about the tower's axis: the packed glb puts its node at its own bounds' centre, ahead of
 * the axis (its barrels), so it is hung from a pivot on the axis (the user 20/12: « bien centrer l'arme »). */
function towerPivot(gun: Object3D | undefined): Object3D | null {
  if (!gun?.parent) return null;
  const pivot = new Group();
  pivot.name = 'zturret_axe';
  pivot.position.set(0, gun.position.y, 0);
  gun.parent.add(pivot);
  pivot.attach(gun);
  return pivot;
}

/** How long a Porte temporelle takes to close (s). */
const FOLD_S = 0.7;
/** One closing: the pivot its model is hung on, at its slit's middle, x along the slit's width; half the slit's height there. */
export interface Fold { v: View; age: number; pivot: Group; half: number; lit?: boolean }
/** Hangs a Porte temporelle's model on the pivot it closes about. The almond is modelled across +x, -z (tools/blender/isdaris/portetemporelle.py: 45°). */
export function foldStart(v: View): Fold {
  v.root.updateMatrixWorld(true);
  const slit = v.model.getObjectByName('float_porte') ?? v.model;
  const box = new Box3().setFromObject(slit);
  const pivot = new Group();
  v.root.worldToLocal(box.getCenter(pivot.position));
  const across = v.root.worldToLocal(slit.localToWorld(new Vector3(1, 0, -1))).sub(v.root.worldToLocal(slit.localToWorld(new Vector3())));
  pivot.rotation.y = Math.atan2(-across.z, across.x);
  v.root.add(pivot);
  pivot.updateWorldMatrix(true, false);
  pivot.attach(v.model);
  return { v, age: 0, pivot, half: (box.max.y - box.min.y) / 2 };
}

/** A Sphinx's last ticks in stone (at 20 a second), as long as its stone takes to go: it gets up meanwhile. */
const STONE_TICKS = Math.round(STONE_S * TICK_RATE);

export class EntityRenderer {
  /**
   * Whether a ground point (tiles) is in view or near it: off screen, skeletons wait. Animating every unit of the
   * map, seen or not, cost a share of the frame and the most garbage left (about 10 MB a second in a fight).
   */
  inView: (x: number, z: number) => boolean = () => true;
  /** Near the middle of the view: kept at full rate however big the crowd. */
  near: (x: number, z: number) => boolean = () => false;
  /**
   * Past this many skeletons in view, those away from the middle of the view and not selected move every other frame,
   * each half on its own frame, the frame skipped given back on the next: their clip (and its IK) cost half as much in
   * a big fight. Infinity turns it off (the benches' "before").
   */
  halfAt = 40;
  private crowd = 0;
  private crowdNext = 0;
  /** What lies under the mouse (none on a touch screen): its ring shows, faint, and a selected one replays its opening
   * as the mouse comes onto it (see sync; it replaced the buildings' hover halo, the user's choice of 2026-11-28). */
  hoverId: number | null = null;
  /** Targets of an order just given (id → when): their ring lights up a moment, in its usual colour (red on a foe,
   * gold on a resource, green on our own), and fades (the user's choice of 2026-11-28). */
  private readonly targeted = new Map<number, number>();

  /** An order just given onto this unit, building or resource. */
  flashTarget(id: number, now: number): void {
    for (const [k, at] of this.targeted) if (now - at >= TARGET_FLASH_MS) this.targeted.delete(k); // gone ones too
    this.targeted.set(id, now);
  }
  private readonly views = new Map<number, View>();
  /** Thor's hammer head striking the ground (world): main.ts lays the impact there (render/effects.ts thorImpact). */
  onHammer?: (at: Vector3) => void;
  /** A god dying (render/effects.ts godFall): where its chest is, and how tall it stands. */
  onGodFall?: (chest: Vector3, height: number) => void;
  /** A Drake géant out of its cocoon: the egg's middle and size. */
  onHatch?: (at: Vector3, size: number) => void;
  /** A soldier raised by Isis (Résurrection): where it gets up. */
  onRaise?: (at: Vector3) => void;
  /** A god back by its Porte d'Asgaard (Retour à Asgaard): where it stands. */
  onHome?: (at: Vector3) => void;
  /** Gods on their Retour à Asgaard: how long they have been a hologram, waiting or just arrived. */
  private readonly holos = new Map<number, { t: number; arrive: boolean }>();
  /** Dieux units coming in from another world (warpIn): since when, their body's light, where their chest is (world, and
   * off their model), what of them the ambient occlusion skipped before. */
  private readonly warps = new Map<View, Warp>();
  /** Past the first frame: what is there then was there from the start, and does not come in. */
  private live = false;
  /** Buildings destroyed: broken into chunks that topple and crash, stumps of wall left in a heap of rubble (ruinStep). */
  private ruins: Ruin[] = [];
  /**
   * Buildings destroyed whose breaking up waits its turn (ruinStarts): many at once all broken in one frame froze a
   * phone's for a second (mesures 19/12). Each waits as it stood, blast and fall together when its turn comes.
   */
  private ruinQueue: { v: View; id: number; wait: number; build?: Generator<boolean | void, Ruin, void> }[] = [];
  /** Portes temporelles closing on themselves (foldStep). */
  private folding: Fold[] = [];
  private dying: { v: View; age: number; side: number; lay?: [Quaternion, Quaternion]; mist?: Material[]; light?: GodLight; crumble?: Parameters<typeof crumble>[2] }[] = [];
  private fallen: Fallen[] = [];
  /** Death bursts: a few dark drops for the living, sparks for machines. */
  private bursts: { pts: Points; vel: Float32Array; age: number }[] = [];
  /** Z drones merging into the building they raised (`at`: the age at which it came to the centre, then began to `tuck` its legs in, then to unfold, zbase.ts). */
  private merging: { v: View; age: number; building: number; from: Vector3; to: Vector3; at?: number; tuck?: boolean; base?: ZBase }[] = [];
  /** Élémentaires merging into a Golem (Fusion): drawn to where it rises, poured out of from the top down (fuseStep). */
  private fusing: { v: View; age: number; from: Vector3; to: Vector3; ball: Ball; saved: [Mesh, Material | Material[]][]; r0: number; c0: Vector3; c1: Vector3; r1: number }[] = [];
  private last = performance.now();
  /** The player plays Dieux: selection rings drawn as circles of runes (rune-ring.ts). */
  private runes = false;

  /** Called when a building first appears (to clear scenery under it). */
  onBuilding: (e: Entity) => void = () => {};

  /** Whether two players are at war (set from the world at each sync). */
  private hostile = (a: number, b: number) => a !== b;
  /** Spectator or replay (main.ts): the Doubles drawn as holograms whoever owns them. */
  allSeeing = false;

  /** Every view's contact discs, one draw. */
  private readonly contacts: ContactShadows;
  private readonly feet: ZFeet;
  /** The views' identical parts, one draw a kind (render/batch.ts). */
  readonly batch: Batcher;
  /** The ivy Gaïa leaves on the ground as she walks, one pool for all. */
  private readonly grass: GaiaGrass;
  /** The light each Dieux unit casts on the ground, in its player's colour. */
  private readonly glow: GroundGlow;
  /** How strong a Barge's open hold lights the ground (main.ts lowers it on the low level, whose 8-bit screen burnt it out). */
  holdLight = 0.25;

  /** The Thermes' floors of white marble and white tiles, from level 2's stairs up (level 1's are blue). */
  private paleFloor(x: number, z: number): boolean {
    return currentBiome().id === 'bains' && heightAt(this.map, x, z) > LEVEL_HEIGHT * 1.05;
  }

  constructor(private readonly scene: Scene, private readonly map: GameMap) {
    this.contacts = new ContactShadows(scene);
    this.feet = new ZFeet(scene, map);
    this.batch = new Batcher(scene, () => this.allRoots());
    this.grass = new GaiaGrass(scene, (x, z) => heightAt(map, x, z));
    this.glow = new GroundGlow(scene, (x, z) => heightAt(map, x, z));
  }

  /** A view gone for good: what it allocated for itself (not what it shares with the models) is freed. */
  /** A view's model size, measured once (the tower a Pod's gantry reaches); undefined while it has no view yet. */
  private measure(id: number): Vector3 | undefined {
    const m = this.views.get(id)?.model;
    if (!m) return undefined;
    // in its own frame: a Tourelle turned to its Pod keeps its depth along its socket
    const turn = m.rotation.y;
    m.rotation.y = 0;
    m.updateMatrixWorld(true);
    const box = new Box3().setFromObject(m.children[0] ?? m, true);
    m.rotation.y = turn;
    m.updateMatrixWorld(true);
    return (m.userData.size = box.getSize(new Vector3()));
  }

  /** Height of the top of a view's model in the world (its full height, measured once, above where it stands);
   * undefined while it has no view yet. The overlay hangs a building's health bar just above it. */
  /** Where a Z Plate-forme's welding torch ends (world), for its sparks; none if its model has no cut-out arm. */
  /** Where a unit's foe in reach stands as drawn now (world, half a tile up), none with no foe in reach: the Sphinx's breath follows it. */
  foeAt(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    return v?.aimAt !== undefined ? v.aimTo?.clone() : undefined;
  }

  /** Which way a unit's mouth faces (world, unit length), along its head: the Sphinx's. None without a mouth bone. */
  mouthDir(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    const mouth = v?.type === 'sphinx' ? v.model.getObjectByName('mouth') : undefined;
    const head = mouth?.parent;
    if (!mouth || !head) return undefined;
    v!.root.updateWorldMatrix(true, true);
    return mouth.getWorldPosition(new Vector3()).sub(head.getWorldPosition(new Vector3())).normalize();
  }

  /**
   * A point on a unit's model (world), in its own frame: `h` of its height up from its lowest point, `side` and `fwd` in
   * radii to its right and ahead (a god's hand, say). The model's extent is measured once, at rest. None if not drawn.
   */
  handAt(id: number, h: number, side: number, fwd: number, radius: number): Vector3 | undefined {
    const v = this.views.get(id);
    if (!v) return undefined;
    if (v.model.userData.tip) return (v.model.userData.tip as Vector3).clone(); // a staff's tip, followed (rigStrike)
    v.root.updateWorldMatrix(true, true);
    // The Sphinx's sand leaves its open mouth: a bone of its own between its jaws (tools/meshy/lion.py).
    // The Titan's bolts leave his spear's point, a node of its own (tools/blender/dieux/titan_rig.py).
    const mouth = v.type === 'sphinx' ? v.model.getObjectByName('mouth') : v.type === 'titan' ? v.model.getObjectByName('lance_pointe') : undefined;
    if (mouth) return mouth.getWorldPosition(new Vector3());
    const [low, height] = span(v);
    if (isGod(DEFS[v.type])) radius *= GOD_DRAWN; // its hand out from its drawn body, not the sim's radius
    const a = v.model.rotation.y;
    return v.root.position.clone().add(new Vector3(Math.sin(a) * fwd * radius + Math.cos(a) * side * radius, low + h * height, Math.cos(a) * fwd * radius - Math.sin(a) * side * radius));
  }

  /** The Transporteur's two engines' mouths as drawn now (world) and the way they blow (unit): its Boost's wakes. */
  nozzlesAt(id: number): { at: Vector3[]; back: Vector3 } | undefined {
    const v = this.views.get(id);
    if (!v?.root.visible) return undefined;
    const at = once(v.model.userData, 'nozzles', () => {
      const found: [Object3D, Vector3][] = [];
      v.model.traverse((o) => {
        if (!(o instanceof Mesh) || !o.name.startsWith('fx_reacteur')) return;
        const b = new Box3().setFromBufferAttribute(o.geometry.getAttribute('position') as BufferAttribute);
        found.push([o, new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z)]);
      });
      return found;
    });
    if (!at?.length) return undefined;
    v.root.updateWorldMatrix(true, true);
    const back = new Vector3(0, 0, -1).transformDirection(at[0][0].matrixWorld);
    return { at: at.map(([o, p]) => o.localToWorld(p.clone())), back };
  }

  /** Where a bone of a unit's model is as posed now (world), by its name; none if not drawn or no such bone. */
  boneAt(id: number, name: string): Vector3 | undefined {
    const v = this.views.get(id);
    const b = v?.root.visible ? v.model.getObjectByName(name) : undefined;
    if (!b) return undefined;
    v!.root.updateWorldMatrix(true, true);
    return b.getWorldPosition(new Vector3());
  }

  /**
   * Where a point of a rigged unit's skin is as posed now (world): the vertex of its `material` part nearest `near` (the
   * part's own position values, found once), skinned as the GPU skins it: the heads of Osiris's crook and flail, crossed
   * in both fists. None if not drawn or no such part.
   */
  skinAt(id: number, material: string, near: [number, number, number]): Vector3 | undefined {
    const v = this.views.get(id);
    if (!v?.root.visible) return undefined;
    let skin: SkinnedMesh | undefined;
    v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && (o.material as Material).name === material && (skin = o)));
    if (!skin) return undefined;
    const found = (skin.userData.nearest ??= new Map<string, number>()) as Map<string, number>;
    let i = found.get(near.join());
    if (i === undefined) {
      const pos = skin.geometry.attributes.position;
      let best = Infinity;
      for (let k = 0; k < pos.count; k++) {
        const d = (pos.getX(k) - near[0]) ** 2 + (pos.getY(k) - near[1]) ** 2 + (pos.getZ(k) - near[2]) ** 2;
        if (d < best) (best = d), (i = k);
      }
      found.set(near.join(), i!);
    }
    v.root.updateWorldMatrix(true, true);
    return skin.localToWorld(skin.getVertexPosition(i!, new Vector3()));
  }

  /**
   * The highest point of a unit's own body as it is posed (world): the point of Odin's lance, held upright (its bolt
   * to the sky, render/effects.ts). Its halo, circle and other effects are not its body. None if not drawn.
   */
  tipAt(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    if (!v || !v.root.visible) return undefined;
    v.root.updateWorldMatrix(true, true);
    const best = new Vector3(0, -Infinity, 0), p = new Vector3();
    v.model.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.visible || m.name.startsWith('fx_') || m.userData.noPick || m.userData.noShadow) return;
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i += 2) if (m.localToWorld(m.getVertexPosition(i, p)).y > best.y) best.copy(p);
    });
    return best.y > -Infinity ? best : undefined;
  }

  /** The middle of Thor's hammer head (world), as posed: the sparks crackling round it (render/effects.ts). None if not drawn. */
  hammerAt(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    const haft = v?.rig?.haft;
    if (!v || !haft || !v.root.visible) return undefined;
    const at = new Vector3();
    return this.thorHead(v, haft, at, false, true) ? at : undefined;
  }

  /** Where a Déchiqueteur's saw is (world): its sparks spray from there; none if it shows none. */
  /**
   * A saurian biting or striking: its head stops at its foe's edge, never inside it. The model is held back along
   * its facing by however far its head (the `head` bone's tip, the snout) would reach past that edge.
   */
  /**
   * Sits a character down: its sit clip once (the Sphinx lies down as at Gizeh, one paw after the other, fore legs flat
   * before it, hind legs folded under the haunch: tools/meshy/lion_couche.py), then its rest clip; a statue lies down
   * the same way, as fast as it gets up (STAND_PACE), then holds its rest pose still. Not a cross-fade straight into
   * the rest pose: half way, the legs and tail went 0.29 into the ground (Adrien 22/12, 525). It gets up through its
   * stand clip (play).
   */
  private sitDown(v: View, stone: boolean): void {
    const sit = v.clips!.get(CLIP.sit);
    if (!sit) return play(v, CLIP.rest, stone ? 0 : 1);
    if (v.playing === v.clips!.get(CLIP.rest)) return play(v, CLIP.rest, stone ? 0 : 1);
    if (v.playing !== sit) return play(v, CLIP.sit, stone ? STAND_PACE : 1);
    if (sit.time >= sit.getClip().duration - 0.02) play(v, CLIP.rest, stone ? 0 : 1);
  }

  /**
   * The Sphinx turning as a cat does (backlog 228, the user 15/12: « tourner de façon réaliste »): not one stiff block
   * but its body bowed round the turn, as fast as it turns: its front leading, its head further still, its hindquarters
   * following on the arc and its tail swung out behind. About the world's up on each bone, laid over its clip and put
   * back before the next frame's (ud.unlean: the mixer rewrites only the bones whose clip value changed). Render only.
   */
  private bendIntoTurn(v: View, dt: number): void {
    const ud = v.model.userData;
    const was = (ud.turnWas as number | undefined) ?? v.heading;
    ud.turnWas = v.heading;
    const rate = dt > 0 ? Math.atan2(Math.sin(v.heading - was), Math.cos(v.heading - was)) / dt : 0;
    // eased, so the bend comes and goes over a few frames rather than snapping with each step of its heading
    const w = (ud.turnRate = ((ud.turnRate as number | undefined) ?? 0) + (rate - ((ud.turnRate as number | undefined) ?? 0)) * Math.min(1, dt * 5));
    const a = MathUtils.clamp(w * 0.3, -0.4, 0.4);
    if (Math.abs(a) < 1e-3 || !this.inView(v.root.position.x, v.root.position.z)) return;
    const undo = (ud.unlean ??= []) as [Object3D, Quaternion][];
    v.model.updateMatrixWorld(true);
    // each bone's own share of the bow (its parent's share already carried), tools/meshy/lion.py's chain
    for (const [name, k] of TURN_BEND) {
      const b = v.model.getObjectByName(name);
      if (!b?.parent) continue;
      if (!undo.some(([u]) => u === b)) undo.push([b, b.quaternion.clone()]);
      const parent = b.parent.getWorldQuaternion(BEND_P);
      b.quaternion.premultiply(BEND_Q.copy(parent).invert().multiply(BEND_R.setFromAxisAngle(Y_AXIS, a * k)).multiply(parent));
      b.updateMatrixWorld(true);
    }
  }

  /**
   * The Belluaire's cut with its lance (Lames empoisonnées, Adrien 20/12, 404) at `p` of its cooldown (cavalryCut): the
   * raptor rolled under the rider's weight, the rider's chest turned and leant out, its lance laid in its right fist,
   * both arms reaching for it (armTo) so it never floats off the hands; all laid over the clip and put back before the
   * next frame (ud.unlean). Render only: its reach, arc and blows are the sim's.
   */
  private sweepLance(v: View, id: number, p: number | undefined): void {
    const ud = v.model.userData;
    // The lance is a bone of its own on the raptor's spine (its clip keys it to the hands): its place and turn put back
    // before the next frame (the mixer leaves a held clip's bones alone).
    const lance = v.model.getObjectByName('lance');
    const back = ud.lanceAt as [Vector3, Quaternion] | undefined;
    if (lance && back) {
      lance.position.copy(back[0]);
      lance.quaternion.copy(back[1]);
      ud.lanceAt = undefined;
    }
    const hips = v.model.getObjectByName('rider_Hips');
    const seat = ud.hipsAt as [Vector3, Quaternion] | undefined;
    if (hips && seat) {
      hips.position.copy(seat[0]);
      hips.quaternion.copy(seat[1]);
      ud.hipsAt = undefined;
    }
    if (p === undefined) return;
    const b = v.model.getObjectByName('rider_Spine');
    const mount = v.model.getObjectByName('spine');
    if (!b?.parent || !lance?.parent) return;
    const c = cavalryCut(p);
    const undo = (ud.unlean ??= []) as [Object3D, Quaternion][];
    for (const o of [b, mount]) if (o && !undo.some(([u]) => u === o)) undo.push([o, o.quaternion.clone()]);
    ud.lanceAt = [lance.position.clone(), lance.quaternion.clone()];
    const yaw0 = v.model.rotation.y;
    const fwd0 = new Vector3(Math.sin(yaw0), 0, Math.cos(yaw0));
    // Turned about a world axis through a bone's joint, by matrices: the raptor's skeleton is mirrored, a world turn no
    // plain quaternion there. The lance rides along (`carry`), then is laid anew below.
    const turnAbout = (o: Object3D, rot: Matrix4, carry = true) => {
      v.model.updateMatrixWorld(true);
      const pivot = o.getWorldPosition(new Vector3());
      const turn = SWEEP_M.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(rot).multiply(SWEEP_O.makeTranslation(-pivot.x, -pivot.y, -pivot.z)).clone();
      const moved = (carry ? [o, lance] : [o]).filter((x): x is Object3D => !!x?.parent && (x === o || !o.getObjectById(x.id))).map((x) => [x, SWEEP_O.copy(x.parent!.matrixWorld).invert().multiply(SWEEP_N.multiplyMatrices(turn, x.matrixWorld)).clone()] as const);
      for (const [x, m] of moved) m.decompose(x.position, x.quaternion, HAND_L);
    };
    // The lance's side is its fist's (σ = 1 on f × up, -x for a rider facing +z): the rider's skeleton is mirrored, so
    // ask where that shoulder is. A turn about the up by σ·yaw (< 0) turns the chest towards that side, one about the
    // forward axis by σ·lean (> 0) leans it out over it.
    v.model.updateMatrixWorld(true);
    const sr0 = v.model.getObjectByName('rider_RightArm');
    const side0 = new Vector3(-Math.cos(yaw0), 0, Math.sin(yaw0));
    const sg = sr0 && sr0.getWorldPosition(new Vector3()).sub(b.getWorldPosition(SWEEP_P)).dot(side0) < 0 ? -1 : 1;
    // the raptor rolled a little towards that side under the rider leaning out
    if (mount?.parent && c.mount) turnAbout(mount, new Matrix4().makeRotationAxis(fwd0, sg * c.mount));
    // the rider's seat slid out of the saddle on that side: its hips tipped about the saddle under them, the pelvis
    // going out, a third of the lean (its place and turn put back before the next frame, as the lance's)
    if (hips?.parent && c.lean) {
      ud.hipsAt = [hips.position.clone(), hips.quaternion.clone()];
      v.model.updateMatrixWorld(true);
      const under = hips.getWorldPosition(new Vector3()).add(new Vector3(0, -SEAT_DROP, 0));
      const tip = new Matrix4().makeRotationAxis(fwd0, sg * c.lean * HIP_SHARE);
      const turn = new Matrix4().makeTranslation(under.x, under.y, under.z).multiply(tip).multiply(new Matrix4().makeTranslation(-under.x, -under.y, -under.z));
      new Matrix4().copy(hips.parent.matrixWorld).invert().multiply(new Matrix4().multiplyMatrices(turn, hips.matrixWorld)).decompose(hips.position, hips.quaternion, HAND_L);
    }
    // the rider's chest turned about the up, then leant out about its new forward (the rest of the lean)
    const yaw = yaw0 + sg * c.yaw;
    const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    turnAbout(b, new Matrix4().makeRotationAxis(new Vector3(0, 1, 0), sg * c.yaw).premultiply(new Matrix4().makeRotationAxis(f, sg * c.lean * (1 - HIP_SHARE))));
    // its head turned on, towards the side it cuts (or away with the chest as it is drawn up)
    const head = v.model.getObjectByName('rider_Head');
    if (head?.parent) {
      if (!undo.some(([u]) => u === head)) undo.push([head, head.quaternion.clone()]);
      turnAbout(head, new Matrix4().makeRotationAxis(new Vector3(0, 1, 0), sg * c.yaw * HEAD_SHARE));
      // held up as the chest leans (the user 23/12: « la tête relevée lorsqu'il regarde devant »): neck and head share it
      const neck = v.model.getObjectByName('rider_neck');
      const [front, crown] = [v.model.getObjectByName('rider_headfront'), v.model.getObjectByName('rider_head_end')];
      if (neck?.parent && front && crown) {
        if (!undo.some(([u]) => u === neck)) undo.push([neck, neck.quaternion.clone()]);
        v.model.updateMatrixWorld(true);
        const at = head.getWorldPosition(new Vector3());
        const all = levelHead(front.getWorldPosition(new Vector3()).sub(at), crown.getWorldPosition(new Vector3()).sub(at));
        for (const [o, k] of [[neck, NECK_SHARE], [head, 1 - NECK_SHARE]] as const) turnAbout(o, new Matrix4().makeRotationFromQuaternion(new Quaternion().slerp(all, k)), false);
      }
    }
    v.model.updateMatrixWorld(true);
    // the chest's frame: forward, the lance's side, up, leant together
    const r0 = new Vector3(-Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(sg);
    const u = new Vector3(0, 1, 0).multiplyScalar(Math.cos(c.lean)).addScaledVector(r0, Math.sin(c.lean));
    const r = r0.clone().multiplyScalar(Math.cos(c.lean)).addScaledVector(new Vector3(0, 1, 0), -Math.sin(c.lean));
    const inFrame = (x: [number, number, number]) => f.clone().multiplyScalar(x[0]).addScaledVector(r, x[1]).addScaledVector(u, x[2]);
    const tip = v.model.getObjectByName('lance_halo');
    const sr = v.model.getObjectByName('rider_RightArm');
    if (!tip || !sr) return;
    // the lance's way in the raptor's frame (forward, the lance's side, up), its fist's in the chest's
    const side = side0.clone().multiplyScalar(sg);
    const to = fwd0.clone().multiplyScalar(c.dir[0]).addScaledVector(side, c.dir[1]).add(new Vector3(0, c.dir[2], 0)).normalize();
    const grip = sr.getWorldPosition(new Vector3()).add(inFrame(c.grip));
    const base = lance.getWorldPosition(new Vector3());
    const from = tip.getWorldPosition(SWEEP_P).sub(base).normalize();
    // turned onto its new aim about its own origin, which then goes SCYTHE_GRIP behind the grip along the shaft
    const at = grip.clone().addScaledVector(to, -SCYTHE_GRIP);
    const lay = SWEEP_M.makeTranslation(at.x, at.y, at.z).multiply(SWEEP_N.makeRotationFromQuaternion(SCYTHE_Q.setFromUnitVectors(from, to))).multiply(SWEEP_O.makeTranslation(-base.x, -base.y, -base.z));
    SWEEP_O.copy(lance.parent.matrixWorld).invert().multiply(SWEEP_N.multiplyMatrices(lay, lance.matrixWorld)).decompose(lance.position, lance.quaternion, HAND_L);
    v.model.updateMatrixWorld(true);
    // the fist's middle (its bone's origin, tools/meshy/belluaire-fist.mjs) on the shaft, not the wrist: again, the wrist
    // moved by what is left
    const fingers = v.model.getObjectByName('rider_RightFingers');
    const elbow = inFrame(c.elbow);
    let wrist = grip.clone();
    if (fingers && !undo.some(([u]) => u === fingers)) undo.push([fingers, fingers.quaternion.clone()]);
    for (let i = 0; fingers && i < 8; i++) {
      armTo(v.model, undo, wrist, elbow, to);
      wrist = wrist.clone().add(grip).sub(fingers.getWorldPosition(new Vector3()));
    }
    // and closed along it: what the wrist could not turn is taken inside the cuff, so the shaft never leaves the fist
    if (fingers) turnAbout(fingers, new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1).transformDirection(fingers.matrixWorld), to)), false);
    // Its point and the blade's middle, for the trail of miasma it leaves (render/effects.ts): through the cut only, not
    // as it is drawn up and brought round, which would wrap the rider in it.
    const s = p < 0.5 ? p : p - 1;
    const end = tip.getWorldPosition(new Vector3());
    if (s > -0.01 && s < 0.22) MIASMA.set(id, [end, end.clone().lerp(grip, 0.35)]);
  }

  /**
   * The Sphinx spitting (the user 07/12: « la gueule bien droite dans l'axe de son corps », « atténuer le hochement »):
   * its spine, neck and head keep only SPIT_NOD of the attack clip's nod, and its head, modelled turned a little aside
   * (tools/meshy/lion.py), is turned about the up axis until its mouth lies straight ahead of its neck along its heading.
   */
  private spitStraight(v: View): void {
    const clip = v.clips!.get(CLIP.attack)!.getClip();
    // The clip's first frame is its rest (lion.py attack: nothing turned at 0): each bone eased back toward it.
    const rest = (clip.userData.rest ??= Object.fromEntries(clip.tracks.filter((k) => /^(spine|neck|head)\.quaternion$/.test(k.name)).map((k) => [k.name.split('.')[0], new Quaternion().fromArray(k.values, 0)]))) as Record<string, Quaternion>;
    for (const [name, q] of Object.entries(rest)) v.model.getObjectByName(name)?.quaternion.slerp(q, 1 - SPIT_NOD);
    const mouth = v.model.getObjectByName('mouth');
    const head = mouth?.parent;
    if (!mouth || !head?.parent) return;
    v.root.updateWorldMatrix(true, true);
    const at = head.getWorldPosition(HAND_P);
    const to = mouth.getWorldPosition(HAND_Q).sub(at);
    this.turnHead(head, Math.atan2(Math.sin(v.model.rotation.y - Math.atan2(to.x, to.z)), Math.cos(v.model.rotation.y - Math.atan2(to.x, to.z))));
  }

  /** A turn about the world's up, at the head's own pivot, said in its parent's frame. */
  private turnHead(head: Object3D, turn: number): void {
    const up = head.parent!.getWorldQuaternion(SPIT_Q).invert();
    head.quaternion.premultiply(SPIT_R.setFromAxisAngle(HAND_Q.set(0, 1, 0).applyQuaternion(up), turn));
  }

  /** The Sphinx in stone (Adrien 22/12: « seule la tête puisse bouger »): its head turns to its foe, and back to its rest
   * with none, or as its stone goes. */
  private statueHead(v: View, stone: boolean, dt: number): void {
    const ud = v.model.userData;
    const aim = stone ? v.aimAt : undefined;
    const was = (ud.headTurn as number | undefined) ?? 0;
    const mouth = v.model.getObjectByName('mouth');
    const head = mouth?.parent;
    if (!mouth || !head?.parent || (aim === undefined && Math.abs(was) < 1e-3)) return;
    v.root.updateWorldMatrix(true, true);
    const at = head.getWorldPosition(HAND_P);
    const to = mouth.getWorldPosition(HAND_Q).sub(at);
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    // Within its 110°, and a little more for a body that only shows its edge there.
    const want = aim === undefined ? 0 : wrap(v.heading + MathUtils.clamp(wrap(aim - v.heading), -1.1, 1.1) - Math.atan2(to.x, to.z));
    const turn = (ud.headTurn = was + (want - was) * Math.min(1, dt * 5));
    const undo = (ud.unlean ??= []) as [Object3D, Quaternion][];
    if (!undo.some(([b]) => b === head)) undo.push([head, head.quaternion.clone()]);
    this.turnHead(head, turn);
  }

  /**
   * The Festin (the user 07/12: « B, vraie mâchoire »): the Allosaure draws its head back, its jaws wide, lunges and
   * snaps them shut on its prey, then shakes it, chewing, and comes back up (the blood: Effects, 'festin'). Laid over
   * its clip's pose, about its bones' own axes as saurian.py turns them: x raises the neck (-) and opens the jaw (+).
   */
  private feast(v: View, e: Entity, world: World, dt: number): void {
    // (the user 07/12: « sa mâchoire inférieure pend toujours après le festin »: the mixer writes a bone again only when
    // its track's value changes, and the idle clip holds the jaw still, so the last turn laid over it stayed. Each bone
    // turned is put back as the clip left it, unless the mixer has written it since.)
    for (const name of ['neck', 'head', 'jaw']) {
      const b = v.model.getObjectByName(name);
      const was = b?.userData.feast as { base: Quaternion; left: Quaternion } | undefined;
      if (!b || !was) continue;
      if (b.quaternion.equals(was.left)) b.quaternion.copy(was.base);
      delete b.userData.feast;
    }
    if ((v.feast ?? 9) > 0.3 && world.casts.some((c) => c.kind === 'festin' && Math.hypot(c.x - e.x, c.y - e.y) <= e.radius + 2.5 * FP)) v.feast = 0;
    if (v.feast === undefined) return;
    const a = (v.feast += dt);
    if (a > 1.6) return void (v.feast = undefined);
    const ss = MathUtils.smoothstep;
    const back = ss(a, 0, 0.35) * (1 - ss(a, 0.42, 0.52)); // head drawn back
    const lunge = ss(a, 0.42, 0.52) * (1 - ss(a, 1.25, 1.6)); // down onto the prey, held there
    const shake = ss(a, 0.55, 0.65) * (1 - ss(a, 1.05, 1.25));
    const open = ss(a, 0, 0.3) * (1 - ss(a, 0.5, 0.55)) + shake * 0.5 * Math.max(0, Math.sin(a * 12)); // wide, snapped shut, chewing
    const turn = (name: string, x: number, z = 0) => {
      const b = v.model.getObjectByName(name);
      if (!b) return;
      const base = b.quaternion.clone();
      b.quaternion.multiply(FEAST_Q.setFromEuler(FEAST_E.set(x, 0, z)));
      b.userData.feast = { base, left: b.quaternion.clone() };
    };
    turn('neck', -0.4 * back + 0.45 * lunge, 0.3 * shake * Math.sin(a * 26));
    turn('head', -0.3 * back + 0.25 * lunge, 0.15 * shake * Math.sin(a * 26 + 0.8));
    turn('jaw', 0.65 * open); // (from above, wider swings the jaw under the head, out of sight)
  }

  /** The Alchimiste (or the Soigneur, his pouch) nearest a vial spell cast this tick throws it (Effects' vial leaves its hand VIAL_THROW.release s in). */
  private throwVial(v: View, e: Entity, world: World): void {
    const t = performance.now() / 1000;
    if (t - (v.throwAt ?? -9) < 0.5) return;
    for (const c of world.casts) {
      if (!VIAL_THROW.spells.includes(c.kind)) continue;
      let best: Entity | undefined;
      let bd = 14 * FP;
      for (const a of world.entities.values()) {
        const d = a.type === VIAL_THROW.by[c.kind] && a.hp > 0 ? Math.hypot(a.x - c.x, a.y - c.y) : Infinity;
        if (d < bd) (bd = d), (best = a);
      }
      if (best !== e) continue;
      v.throwAt = t;
      v.throwTo = [c.x, c.y];
    }
  }

  private keepHeadOut(v: View): void {
    v.model.position.x = 0;
    v.model.position.z = 0;
    if (v.aimAt === undefined || !v.aimTo) return;
    const head = v.model.getObjectByName('snout');
    if (!head) return;
    v.model.updateMatrixWorld(true);
    const tip = head.getWorldPosition(HAND_P);
    const dx = tip.x - v.aimTo.x;
    const dz = tip.z - v.aimTo.z;
    // (the Allosaure's well clear, the user 07/12: « il ne faut pas que la tête de l'allosaure rentre dans sa cible »)
    const into = (v.foeRadius ?? 0.4) + (v.model.getObjectByName('jaw') ? 0.6 : 0.15) - Math.hypot(dx, dz);
    if (v.type === 'belluaire') {
      // Its raptor's head is a long way ahead of it, and a foe may be beside it (the user 07/12: its head went into
      // its foe): drawn back along its facing just as far as takes the head out of a ring round the foe, its own
      // radius and 0.3, whatever side the foe is on. Every frame, as the head moves, so it never jumps.
      const r = (v.foeRadius ?? 0.4) + 0.3;
      const along = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
      const s = along + Math.sqrt(Math.max(0, along * along - dx * dx - dz * dz + r * r));
      if (dx * dx + dz * dz >= r * r || s <= 0) return;
      v.model.position.x = -Math.sin(v.heading) * s;
      v.model.position.z = -Math.cos(v.heading) * s;
      return;
    }
    if (into <= 0) return;
    v.model.position.x = -Math.sin(v.heading) * into;
    v.model.position.z = -Math.cos(v.heading) * into;
  }

  /** A Caserne volante taking off or landing: what the render plays, and its height above the ground. */
  liftoff(id: number): { kind: 'up' | 'down'; age: number; height: number } | undefined {
    const v = this.views.get(id);
    return v?.flight && { kind: v.flight.kind, age: v.flight.age, height: v.model.position.y };
  }

  /** Where a Déchiqueteur's blade bites `toward` (world): the point of its rim on that side, and the way the rim runs
   * there as it spins (world, unit); none if it shows no saw. */
  sawBite(id: number, toward: Vector3): { at: Vector3; dir: Vector3 } | undefined {
    const saw = this.views.get(id)?.weapon?.saw;
    if (!saw) return undefined;
    const hub = saw.getWorldPosition(new Vector3());
    // It spins about its own x (render: rotation.x grows); its rim is as far out as its box reaches in its plane.
    const axis = new Vector3(1, 0, 0).transformDirection(saw.matrixWorld);
    const box = new Box3().setFromObject(saw);
    const size = box.getSize(new Vector3());
    const r = Math.max(size.x, size.y, size.z) / 2;
    const out = toward.clone().sub(hub);
    out.addScaledVector(axis, -out.dot(axis));
    if (out.lengthSq() < 1e-8) out.set(0, -1, 0);
    out.normalize();
    return { at: hub.addScaledVector(out, r), dir: axis.cross(out).normalize() };
  }

  private readonly landAt = (x: number, z: number) => heightAt(this.map, x, z);

  /** Where a unit's or building's weapon module has its muzzle (world); none if it shows none. */
  /** Where a unit's shot is aimed (world), if its view aims it: Apollon's arrow at his foe's middle (bowShotRig). */
  aimAt(id: number): Vector3 | undefined {
    const at = this.views.get(id)?.model.userData.bowAt as Vector3 | undefined;
    return at?.clone();
  }

  /**
   * The Réservoir's cannon laid along a jet of its own (its Acide dissolvant: the user 31/12, « J'avais oublié que le
   * réservoir envoyait un jet d'acide. L'animation du canon devra le prendre en compte »): turned and tipped along `way`,
   * held so `hold` seconds. Its mouth once there, where the jet leaves, and the seconds its mount takes to come round;
   * undefined: no such cannon.
   */
  boreAlong(id: number, way: BoreWay, hold: number): { mouth: Vector3; wait: number } | undefined {
    const v = this.views.get(id);
    const bore = v?.type === 'cuve' ? v.model.getObjectByName('canon') : undefined;
    if (!v || !bore) return undefined;
    const b = boreKept(v, bore);
    const { up, yaw } = this.boreTo(bore, b, way);
    const mouth = bore.localToWorld(new Vector3(0, BORE_MOUTH, 0));
    const wait = Math.abs(yaw - b.yaw) / BORE_TURN;
    Object.assign(b, { way, up, hold: hold + wait });
    this.tipBore(bore, b, b.up, b.yaw);
    return { mouth, wait };
  }

  /** The Réservoir's cannon as it stands: its mouth and the way its bore points (world); none for a unit gone or without one. */
  boreOf(id: number): { mouth: Vector3; axis: Vector3 } | undefined {
    const v = this.views.get(id);
    const bore = v?.type === 'cuve' ? v.model.getObjectByName('canon') : undefined;
    if (!bore) return undefined;
    bore.updateWorldMatrix(true, false);
    return { mouth: new Vector3(0, BORE_MOUTH, 0).applyMatrix4(bore.matrixWorld), axis: new Vector3().setFromMatrixColumn(bore.matrixWorld, 1).normalize() };
  }

  muzzle(id: number, second = false, toward?: Vector3): Vector3 | undefined {
    const v = this.views.get(id);
    // The Tour under its Observatoire: the gun port of its face turned to the target (the user 30/12: « Les canons sortiront
    // par des canonnières sous l'observatoire »; sources-3d coupole.py: ports 2.84 up, their mouths 0.233 out of the block).
    if (v?.type === 'tour' && toward && v.extParts?.some((p) => p.type === 'observation' && p.pivot.visible && !p.rise)) {
      const d = v.model.worldToLocal(toward.clone());
      const side = Math.abs(d.x) > Math.abs(d.z);
      return v.model.localToWorld(new Vector3(side ? Math.sign(d.x) * 0.693 : 0, 2.84, side ? 0 : Math.sign(d.z) * 0.713));
    }
    // The Conseil Itinérant: the brass cannon of its side turned to the target (sources-3d conseilitinerant.py: one in the
    // middle of each side, their mouths 0.299 out).
    const hull = v?.type === 'conseilitinerant' && toward ? v.model.getObjectByName('itinerant') : undefined;
    if (hull && toward) {
      const d = hull.worldToLocal(toward.clone());
      const side = Math.abs(d.x) > Math.abs(d.z);
      return hull.localToWorld(new Vector3(side ? Math.sign(d.x) * 2.269 : 0, -0.2, side ? 0 : Math.sign(d.z) * 2.329));
    }
    const w = v?.weapon;
    if (w?.mod && w.tip) return ((second && w.twin) || w.mod).localToWorld(w.tip.clone()); // `second`: of a pair of racks (WING_RACKS)
    // A character's hand weapon (models.ts arm): its point, a staff's crystal, a gun's barrel; empty-handed (the
    // Alchimiste throwing its flasks), its right hand.
    // The Char Pégase's cannon (tools/meshy/engins612.mjs canon), else a turret's: its mouth.
    // The Réservoir's cannon, a bone of its skeleton laid along its bore (marche.py: its mouth 0.601 up its length).
    const bore = v?.type === 'cuve' ? v.model.getObjectByName('canon') : undefined;
    if (bore && v && toward) {
      // laid along this very shot before it leaves, and held there a moment (layBore)
      const b = boreKept(v, bore);
      const to = toward.clone();
      b.way = (mouth, out) => lobLaunch('cuve', mouth, to, out, this.landAt);
      const { up, yaw } = this.boreTo(bore, b, b.way);
      Object.assign(b, { up, yaw, hold: BORE_HOLD });
    }
    if (bore) return bore.localToWorld(new Vector3(0, BORE_MOUTH, 0));
    const gun = v?.model.getObjectByName('zcanon') ?? v?.model.getObjectByName('zturret');
    if (gun && Array.isArray(gun.userData.tip)) return gun.localToWorld(new Vector3().fromArray(gun.userData.tip as number[]));
    // A static model holding a staff (no rig, no weapon of its own): the staff's head, found in its mesh by eye; the Drone
    // de combat's gun, sculpted along its head (z_dronecombat.py GX, GZ, times UNIT_SCALE): its mouth; so the Bourdon's one
    // tube, in its bow (what stands on its deck is a spyglass).
    const tip = v && STAFF_TIPS[v.type];
    // its head where the strike last followed it (rigStrike: Hadès's bident, which moves as he thrusts it), else at rest
    if (tip) return (v.model.userData.tip as Vector3 | undefined)?.clone() ?? v.model.localToWorld(new Vector3(...tip));
    // The Ankylosaure's catapult: its cup (tools/meshy/ankylocatapulte.py).
    const cup = v?.model.getObjectByName('catapulte_cuiller');
    if (cup) return cup.getWorldPosition(new Vector3());
    const held = v?.model.getObjectByName('held');
    if (held && typeof held.userData.tip === 'number') return held.localToWorld(new Vector3(0, 0, held.userData.tip));
    return v?.mixer ? v.model.getObjectByName('RightHand')?.getWorldPosition(new Vector3()) : undefined;
  }

  /** The bolts now crackling between an Arc's jaws: points along them (world), for their halo. */
  arcs(id: number): Vector3[] {
    const v = this.views.get(id);
    if (!v?.weapon?.bolts || !v.root.visible) return [];
    return v.weapon.bolts.filter((b) => b.visible).flatMap((b) => {
      const m = ((b as Mesh).isMesh ? b : b.getObjectByProperty('isMesh', true)) as Mesh | undefined;
      return m ? boltPoints(m).map((p) => m.localToWorld(p.clone())) : [];
    });
  }

  weld(id: number): Vector3 | undefined {
    return this.views.get(id)?.model.getObjectByName('zarm_0_weld')?.getWorldPosition(new Vector3());
  }

  /** Where a body is drawn, at its foot: a flyer's up in the air. */
  footOf(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    return v && v.root.position.clone().add(v.model.position);
  }

  /** The Robot moissonneur's arm tips (world) and the way it faces, for its sparks (427). */
  reaperTips(id: number): { tips: Vector3[]; fwd: Vector3 } | undefined {
    const m = this.views.get(id)?.model;
    const arms = ['bras_g', 'bras_d'].map((n) => m?.getObjectByName(n)).filter(Boolean) as Object3D[];
    if (!m || !arms.length) return undefined;
    return { tips: arms.map((a) => a.localToWorld(new Vector3(0, -0.29, 0.15))), fwd: m.getWorldDirection(new Vector3()).setY(0).normalize() };
  }

  /**
   * How far a body is drawn off its place (world tiles): a weighty one trailing it (drift), Thor standing back to strike
   * (standOff), one let out of a Barge coming from its light (fromBeam). Its ring, bars and box selection go with the body: the body is right (the user, 04/12).
   */
  shift(id: number): [number, number] {
    const v = this.views.get(id);
    if (!v) return [0, 0];
    const [x, z] = trail(v);
    return [x + (v.slip?.at[0] ?? 0), z + (v.slip?.at[1] ?? 0)];
  }

  /** Where a body's bars stand off its place (world tiles): its shift, and a module's drawn pulled in to its building, as its ring. */
  barShift(id: number): [number, number] {
    const v = this.views.get(id);
    const [x, z] = this.shift(id);
    const [kx, kz] = v ? seatShift(v.type) : [0, 0];
    return [x + kx, z + kz];
  }

  /**
   * A fire Élémentaire's body as drawn this frame (world): the middle of its torso, carried by its floating rig's lean,
   * bob and bank, and the way it faces; its aura follows it (render/fireaura.ts). None for others or out of view.
   */
  body(id: number): { at: Vector3; heading: number } | undefined {
    const v = this.views.get(id);
    const at = v?.model.userData.body as Vector3 | undefined;
    return v && at && v.root.visible ? { at, heading: v.model.rotation.y } : undefined;
  }

  /** Where a rigged model's body is now (world): halfway between its hips and its torso bones (godrig). */
  private bodyOf(v: View): Vector3 | undefined {
    const r = v.rig;
    let skin: SkinnedMesh | undefined;
    v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && (skin = o)));
    if (!r || !skin) return undefined;
    // The rig's bones are out of the scene (render/godrig.ts): their matrices are only refreshed by hand.
    r.root.updateMatrixWorld(true);
    skin.updateWorldMatrix(true, false);
    const p = new Vector3().setFromMatrixPosition(r.hips.matrixWorld).add(new Vector3().setFromMatrixPosition(r.torso.matrixWorld)).multiplyScalar(0.5);
    return skin.localToWorld(p);
  }

  /** A unit's glow at `k` (0 to 1) this frame, in `color` (render/rechargeglow.ts): the Recharge des boucliers' halo. */
  glowAt(id: number, color: number, k: number): void {
    const v = this.views.get(id);
    if (v) glowShell(v.model, color, k);
  }

  /**
   * The Baliste's cyan mouth ring lit up `k` times over (0: as built), as its shot gathers (backlog 414, the user 23/12:
   * « c'est en faisant en sorte que le halo cyan devienne de plus en plus brillant »). Its glowing lines are one mesh
   * (`baliste_lueur`); the ring is the part of it at the barrel's far end, the rest (its side stripes) left alone.
   */
  ringAt(id: number, k: number): void {
    const v = this.views.get(id);
    if (!v) return;
    const ring = once(v.model.userData, 'mouthRing', () => {
      let mesh: Mesh | undefined;
      v.model.traverse((o) => {
        const m = o as Mesh;
        if (!mesh && m.isMesh && (m.name.includes('lueur') || ((m.material as Material).name ?? '').includes('lueur'))) mesh = m;
      });
      if (!mesh) return undefined;
      const g = mesh.geometry;
      if (!g.getAttribute('aRing')) {
        // the ring: the last 7% of the mesh along the barrel (+z), measured on baliste-meshy.glb
        const p = g.getAttribute('position');
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        const a = new Float32Array(p.count);
        for (let i = 0; i < p.count; i++) a[i] = MathUtils.smoothstep((p.getZ(i) - min.z) / (max.z - min.z), 0.9, 0.95);
        g.setAttribute('aRing', new BufferAttribute(a, 1));
      }
      const src = mesh.material as MeshStandardMaterial;
      const m = src.clone();
      m.userData.owned = true;
      const charge = { value: 0 };
      // (the clone keeps its source's own patch, the veins' breathing (veinGlow), under the ring's: Fable review 22/12)
      m.onBeforeCompile = (shader, renderer) => {
        src.onBeforeCompile(shader, renderer);
        shader.uniforms.uCharge = charge;
        shader.vertexShader = `attribute float aRing;\nvarying float vRing;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRing = aRing;');
        shader.fragmentShader = `uniform float uCharge;\nvarying float vRing;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= 1.0 + uCharge * vRing;\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), min(0.6, uCharge * 0.1) * vRing);');
      };
      m.customProgramCacheKey = () => `${src.customProgramCacheKey()}-baliste-ring`;
      mesh.material = m;
      return charge;
    });
    if (ring) ring.value = Math.max(k, BALISTE_GLOW * ((v.model.userData.raised as number | undefined) ?? 0) ** 2);
  }

  centre(id: number): Vector3 | undefined {
    const v = this.views.get(id);
    if (!v || !v.root.visible) return undefined;
    // its drawn parts only, not a hidden hit box
    const box = new Box3();
    v.model.updateMatrixWorld(true);
    v.model.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m.visible && !o.userData.noPick) box.union(new Box3().setFromBufferAttribute(m.geometry.attributes.position as BufferAttribute).applyMatrix4(m.matrixWorld));
    });
    return box.isEmpty() ? undefined : box.getCenter(new Vector3());
  }

  /** Its drawn model, while it shows (the looks laid over a unit: render/gravityfx.ts). */
  model(id: number): Object3D | undefined {
    const v = this.views.get(id);
    return v?.root.visible ? v.model : undefined;
  }

  top(id: number, built = true): number | undefined {
    const v = this.views.get(id);
    if (!v) return undefined;
    const def = DEFS[v.type];
    const unit = def?.kind === 'unit';
    const isdarisUnit = unit && def.faction === 'isdaris';
    if (isdarisUnit && def.mechanical) {
      // The hull's current pitch, bank and altitude can put it above a cached bar anchor.
      v.model.updateWorldMatrix(true, true);
      const bounds = solidBounds(v.model, false, TOP);
      return bounds.isEmpty() ? undefined : bounds.max.y;
    }
    if (v.zshell) return v.root.position.y + v.zshell.shell.top;
    if (ROOF_TOP[v.type]) return v.root.position.y + ROOF_TOP[v.type]!;
    let h = v.model.userData.top as number | undefined;
    // A unit's pose changes (a god materialising, rising from the ground, was caught at four times its height and its
    // bar kept up there, 2026-12-04): measured again once a second. A building's, once built, for good.
    const now = performance.now();
    // Spread by id over a quarter second: measured all in one frame, a fight's gods held it up together.
    // Off the view its pose waits (pose, parkOffView): measured again only once it is back in, the frame it comes back.
    if (unit && h !== undefined && now - (v.model.userData.topAt as number) > 1000 + (id % 8) * 32 && this.inView(v.root.position.x, v.root.position.z)) h = undefined;
    if (h === undefined) {
      // The Isdaris rigs need their inverse bind matrices refreshed before sampling the posed vertices.
      if (isdarisUnit) v.root.updateMatrixWorld(true);
      else v.root.updateWorldMatrix(true, true);
      // Kept once built only: a building site's model is still rising (kept then, the bar stayed at its foot). Until
      // then it is asked for every frame its bar shows: from each part's bounds, not vertex by vertex (that was most
      // of the overlay's time, 6 ms a frame with a few sites up).
      h = solidBounds(v.model, built, TOP).max.y - v.root.position.y;
      // The Antre's rock rises from under the ground (swell.ts): measured there, its bar sat halfway down the building
      // (the user, 2026-12-09). Where it will stand instead, as the other sites' bars are.
      if (!built && v.swell) h = Math.max(h, v.swell.top);
      if (built) (v.model.userData.top = h), (v.model.userData.topAt = now);
    }
    return v.root.position.y + h;
  }

  /**
   * Takes every view off the scene, freeing geometry and skeletons but not materials: a throwaway renderer's, made only
   * to compile each type's programs (main.ts compileScene), which must outlive it for the real views to come. Effects
   * that make materials of their own per view (the forge) are freed whole: no real view will ever use those.
   */
  clear(): void {
    for (const v of this.views.values()) {
      this.scene.remove(v.root);
      if (!v.ring.parent) v.root.add(v.ring); // its geometries freed with the rest
      v.stages?.scaffold?.release();
      v.morph?.scaffold?.release();
      COMING.delete(v.model);
      const own: Object3D[] = [];
      v.root.traverse((o) => void (o.userData.ownMaterials && own.push(o)));
      own.forEach((o) => free(o));
      v.root.traverse((o) => {
        const m = o as Mesh;
        if (m.geometry && !SHARED.has(m.geometry)) m.geometry.dispose();
        const skeleton = (o as SkinnedMesh).isSkinnedMesh ? (o as SkinnedMesh).skeleton : undefined;
        if (skeleton && !SHARED.has(skeleton)) skeleton.dispose();
      });
    }
    this.views.clear();
    this.contacts.dispose();
    this.feet.dispose();
    this.batch.dispose();
    this.grass.dispose();
    this.glow.dispose();
  }

  /** A socle's body as mount() and mountKits() measure it: its model's parts (legs, fans, effects and the pick box left
   * out) and their every point in the body's own frame, once a shape (MOUNT_BODY). */
  private bodyShape(v: View, e: Entity): { body: Object3D; parts: Object3D[]; shapeKey: string; measured: { box: Box3; points: Vector3[] } } {
    const body = v.model.children[0];
    const parts: Object3D[] = [];
    // The model only: not its effects (the Assimilateur's bubbles and glow stand above its roof).
    const fx = new Set<Object3D>();
    v.fx?.group.traverse((o) => fx.add(o));
    body.traverse((o) => void (o.userData.mounted && o.traverse((c) => fx.add(c)))); // nor what is put on it: its weapon, its kits
    body.traverse((o) => {
      // A Z machine's parts measured as modelled (kept, unseen, under its skins: models.ts rigidSkin), not its skins.
      if ((o as Mesh).isMesh && !o.userData.rigid && !fx.has(o) && !/^z(leg|shin|rotor|wheel|aile)_/.test(o.name) && !/^z(leg|shin|rotor|wheel|aile)_/.test(o.parent?.name ?? '')
        && !(e.type === 'tourelle' && (o.name === 'zturret' || o.parent?.name === 'zturret'))) parts.push(o); // a kit stands on the Tourelle's deck, its own gun put away
    });
    v.root.updateMatrixWorld(true);
    // Measured in the body's own frame (glTF +Z forward), whatever way the unit faces; once a type (MOUNT_BODY), told
    // apart by its parts' sizes (each unit has its own copies of the geometries; an HD swap changes their sizes).
    const shapeKey = `${e.type}:${parts.map((o) => (o as Mesh).geometry.getAttribute('position').count).join(',')}`;
    let measured = MOUNT_BODY.get(shapeKey);
    if (!measured) {
      const toBody = body.matrixWorld.clone().invert();
      const points: Vector3[] = [];
      for (const o of parts) {
        const m = o as Mesh;
        const local = new Matrix4().multiplyMatrices(toBody, m.matrixWorld);
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) points.push(m.getVertexPosition(i, new Vector3()).applyMatrix4(local));
      }
      MOUNT_BODY.set(shapeKey, (measured = { box: new Box3().setFromPoints(points), points }));
    }
    return { body, parts, shapeKey, measured };
  }

  /**
   * A socle's Patte ultramécanique (render/zfx.ts clawArm), bolted on the shoulder of its hull, behind its weapon; on the
   * body, as its kits are, so it walks and leans with it.
   */
  private fitClaw(v: View, e: Entity): Object3D {
    const { body, parts, measured } = this.bodyShape(v, e);
    const { box } = measured;
    const inv = body.matrixWorld.clone().invert();
    // its size from what is drawn only (a Z machine carries hidden hit boxes wider than its body), legs and all, but not
    // what is mounted on it
    const drawn = new Box3();
    const measure = (o: Object3D): void => {
      if (o.userData.mounted) return;
      if (o instanceof Mesh && o.visible && [o.material].flat().every((m) => m.visible)) drawn.union(new Box3().setFromObject(o, true).applyMatrix4(inv));
      o.children.forEach(measure);
    };
    measure(body);
    const size = (drawn.max.y - drawn.min.y) * (CLAW_SIZE[e.type] ?? 0.75);
    const arm = clawArm(size, model('kitpatte', teamMaterials[e.owner] ?? teamMaterials[0]));
    // Its foot on the hull, found by rays dropped from the flank inwards: the first to land on its back, not lower down its
    // side. It was set against the box of the topmost part, which reaches wider and lower than the hull: seen from
    // behind, it hung in the air or lay beside the feet (634, Adrien 25/12).
    const down = new Vector3(0, -1, 0).transformDirection(body.matrixWorld);
    const z = (box.min.z + box.max.z) * 0.5 - (CLAW_BACK[e.type] ?? 0.3) * (box.max.z - box.min.z);
    const middle = (box.min.x + box.max.x) * 0.5;
    const drop = (x: number): number | undefined => {
      const ray = new Raycaster(body.localToWorld(new Vector3(x, box.max.y + 1, z)), down);
      ray.layers.enableAll(); // the unseen parts too
      const hit = ray.intersectObjects(parts, false)[0];
      return hit && body.worldToLocal(hit.point.clone()).y;
    };
    const top = drop(middle) ?? box.max.y;
    arm.position.set(middle, top, z);
    for (let i = 0; i < 24; i++) {
      const x = box.min.x + ((middle - box.min.x) * i) / 24;
      const y = drop(x);
      if (y === undefined || y < top - 0.3 * (top - box.min.y)) continue;
      arm.position.set(x, y, z);
      break;
    }
    arm.position.y += 0.05 * size; // its mount, 0.11 under its middle, sunk half into the hull
    arm.userData.reach = 0;
    arm.userData.mounted = true;
    body.add(arm);
    return arm;
  }

  /**
   * Puts a socle's Kits Détection and Réparateur on its back (`bits`, of KIT; none takes them off), each where KIT_POSES
   * says, its foot on the body's top found by a ray, on the body so it walks, leans and falls with it.
   */
  private mountKits(v: View, e: Entity, bits: number): void {
    for (const o of v.kits?.o ?? []) {
      o.removeFromParent();
      free(o);
    }
    v.kits = undefined;
    const pose = KIT_POSES[e.type];
    if (!bits || !pose) return;
    const { body, parts, shapeKey, measured } = this.bodyShape(v, e);
    const { box } = measured;
    const centre = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const across = Math.min(size.x, size.z);
    const k: NonNullable<View['kits']> = { bits, o: [], clock: 0 };
    for (const [bit, name, p] of [[KIT.detection, 'kitdetection', pose.detection], [KIT.reparateur, 'kitreparateur', pose.reparateur]] as const) {
      if (!(bits & bit) || !templates.has(name)) continue;
      const o = model(name, teamMaterials[e.owner] ?? teamMaterials[0]);
      stableShadowDepth(o); // put on in play, its shadow made a program of its own, 7 ms (730)
      const above = p.under ?? box.max.y + 1;
      const at = (bits === (KIT.detection | KIT.reparateur) && p.both) || p.at;
      const spot = new Vector3(centre.x + at[0] * size.x, above, centre.z + at[1] * size.z);
      // On the highest of the rays dropped round its foot (as mount): on the hull, not down an opening onto its belly.
      const down = new Vector3(0, -1, 0).transformDirection(body.matrixWorld);
      const footKey = `${shapeKey}:${name}:${at}`; // as a weapon's (mount): the rays once a shape
      const known = MOUNT_TOP.get(footKey);
      let top = known ?? -Infinity;
      for (let i = 0; known === undefined && i <= (p.sunk === undefined ? 8 : 0); i++) {
        const r = i ? 0.12 * across : 0;
        const ray = new Raycaster(body.localToWorld(spot.clone().add(new Vector3(r * Math.cos(i * 0.785), 0, r * Math.sin(i * 0.785)))), down);
        ray.layers.enableAll(); // the unseen parts too
        const hit = ray.intersectObjects(parts, false)[0];
        if (hit) top = Math.max(top, body.worldToLocal(hit.point.clone()).y);
      }
      MOUNT_TOP.set(footKey, top);
      o.position.set(spot.x, (top > -Infinity ? top : box.max.y) - (p.sunk ?? 0), spot.z);
      // No deeper than the body under it (the Réparateur's arms reach down the flanks: on a flat flyer they hung below).
      const foot = o.position.y;
      o.scale.setScalar(Math.min(p.size * across, name === 'kitreparateur' ? (2 * (foot - box.min.y)) : Infinity));
      o.rotation.y = p.turn ?? 0;
      o.traverse((m) => (m.userData.noPick = true));
      o.userData.mounted = true;
      body.add(o);
      k.o.push(o);
      if (name === 'kitdetection') {
        k.radar = o.getObjectByName('kit_radar') ?? undefined;
        // whole over the Quadripode's weapons on its back: its dish turned through them
        const mast = e.type === 'quadripode' && BACK_MOUNTS[v.weapon?.name ?? ''] ? 0 : p.mast;
        if (mast && k.radar) reshape(k.radar, `mast${mast}`, (q) => ((q.y -= mast * Math.min(1, Math.max(0, (q.y - MAST[0]) / (MAST[1] - MAST[0])))), false));
      }
      else {
        k.arms = [];
        o.updateMatrixWorld(true);
        const legs: Mesh[] = [];
        body.traverse((m) => {
          if ((m as Mesh).isMesh && (/^z(leg|shin)_/.test(m.name) || /^z(leg|shin)_/.test(m.parent?.name ?? ''))) legs.push(m as Mesh);
        });
        for (const a of KIT_ARMS) {
          const joints = a.chain.map((n) => o.getObjectByName(n)).filter((n): n is Object3D => !!n);
          if (joints.length !== a.chain.length) continue;
          if (p.without?.includes(a.chain[0])) {
            joints[0].visible = false;
            continue;
          }
          if (p.seat) {
            joints[0].position.z = KIT_AIR_Z;
            joints[0].updateMatrixWorld(true);
            const from = body.worldToLocal(joints[0].getWorldPosition(new Vector3())).setY(above);
            const ray = new Raycaster(body.localToWorld(from), down);
            ray.layers.enableAll();
            const hit = ray.intersectObjects(parts, false)[0];
            if (hit) joints[0].position.y = o.worldToLocal(hit.point.clone()).y;
          }
          const tip = new Object3D();
          tip.position.set(...a.tip);
          joints[joints.length - 1].add(tip);
          tip.updateMatrixWorld(true);
          const restTip = o.worldToLocal(tip.getWorldPosition(new Vector3()));
          const spots = (p.seat ? a.air : a.spots).map((s) => {
            if (s === 'leg' && legs.length) { // the leg's point nearest the arm's tip
              const near = tip.getWorldPosition(new Vector3());
              let best = { on: legs[0] as Object3D, at: new Vector3(), d: Infinity };
              const [q, w] = [new Vector3(), new Vector3()];
              for (const m of legs) {
                m.updateWorldMatrix(true, false); // once a leg: localToWorld does it for each point (730)
                for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
                  const d = w.copy(m.getVertexPosition(i, q)).applyMatrix4(m.matrixWorld).distanceToSquared(near);
                  if (d < best.d) best = { on: m, at: q.clone(), d };
                }
              }
              return { on: best.on, at: best.at };
            }
            // the hull's point nearest the kit's (in the body's frame, as bodyShape measured it)
            const want = new Vector3(...(s === 'leg' ? a.spots[0] as [number, number, number] : s)).applyMatrix4(o.matrix);
            // on a flyer, the top of the hull or the wing there: the nearest point under the wing had the arm through it
            // (the user 22/12: « le bras réparateur ne doit pas plonger à travers l'aile »)
            if (p.seat) {
              const ray = new Raycaster(body.localToWorld(want.clone().setY(above)), down);
              ray.layers.enableAll();
              const hit = ray.intersectObjects(parts, false)[0];
              if (hit) return { on: body, at: body.worldToLocal(hit.point.clone()) };
            }
            let at = want;
            let d = Infinity;
            for (const q of measured.points) {
              const e = q.distanceToSquared(want);
              if (e < d) [d, at] = [e, q];
            }
            return { on: body, at: at.clone() };
          });
          const arm: KitArm = { joints, tip, torch: a.torch, start: a.start, spots, holds: a.holds, rest: o, restTip, body, scale: o.scale.x, welding: false, normal: new Vector3(0, 1, 0), fold: !!p.seat, still: [] };
          if (arm.fold) { // at rest over its first spot: as modelled, its tip hung into the wing
            const over = new Vector3();
            kitSpot(spots[0], body, KIT_HOVER * arm.scale, over);
            kitFold(arm, over);
            restTip.copy(o.worldToLocal(over));
          }
          arm.still = joints.map((n) => n.quaternion.clone());
          k.arms.push(arm);
        }
      }
    }
    // The radar's see-through grid (z_kit_low.py): cut out sharp, not blended (no sorting against the hull behind it).
    for (const o of k.o) o.traverse((m) => {
      const mat = (m as Mesh).material as MeshStandardMaterial | undefined;
      if (mat && !Array.isArray(mat) && mat.name === 'grille_radar' && !mat.alphaTest) {
        Object.assign(mat, { transparent: false, alphaTest: 0.5, depthWrite: true, needsUpdate: true });
        // no mipmaps: averaged, its thin bars fell under the cut (all gone) or its cells over it (a plate)
        if (mat.map) Object.assign(mat.map, { generateMipmaps: false, minFilter: LinearFilter, needsUpdate: true });
      }
    });
    v.kits = k;
    delete v.model.userData.top; // the health bar goes above the radar (see top)
  }

  /** Where a socle's Kit Réparateur torches weld this frame (world): its sparks fly from there (render/ambient.ts). */
  kitWelds(id: number): { p: Vector3; n: Vector3 }[] {
    const arms = this.views.get(id)?.kits?.arms;
    return arms ? arms.filter((a) => a.welding).map((a) => ({ p: a.tip.getWorldPosition(new Vector3()), n: a.normal })) : [];
  }

  /**
   * Puts weapon module `name` on a socle's back ('' takes it off): found by a ray dropped on the body's centre (legs,
   * fans and the pick box left out), sized against the body's width, on the body so it walks, leans, grows and falls with it.
   */
  private mount(v: View, e: Entity, name: string): void {
    if (v.weapon) {
      v.weapon.o.removeFromParent();
      for (const j of (v.weapon.o.userData.tail as Object3D[] | undefined) ?? []) j.rotation.x = j.userData.idle; // its rockets leave it bare
      free(v.weapon.o);
      v.weapon.fixed?.removeFromParent();
      if (v.weapon.fixed) free(v.weapon.fixed);
      v.weapon = undefined;
    }
    if (!name || !templates.has(name)) return;
    const shown = shownModule(name, e.type);
    const tilt = TILTS[shown];
    const nose = NOSE_MOUNTS[e.type] ?? (name === 'zw_reparateur' ? HEAD_MOUNTS[e.type] : undefined);
    if (nose && !MELEE.has(name)) {
      this.mountNose(v, e, name, nose);
      return;
    }
    const { body, parts, shapeKey, measured } = this.bodyShape(v, e);
    const { points } = measured;
    const box = measured.box.clone();
    const centre = box.getCenter(new Vector3());
    const tune = WEAPON_MOUNTS[e.type] ?? {};
    if (tune.apex) {
      // The middle of its highest points: the top of the dome.
      const high = points.filter((p) => p.y > box.max.y - 0.03 * (box.max.y - box.min.y));
      centre.x = high.reduce((sum, p) => sum + p.x, 0) / high.length;
      centre.z = high.reduce((sum, p) => sum + p.z, 0) / high.length;
    }
    const size = box.getSize(new Vector3());
    const bodyScale = body.getWorldScale(new Vector3()).x;
    const across = Math.min(size.x, size.z) * bodyScale;
    const fit = WEAPON_TUNE[name] ?? {};
    // A walker's melee module sits on its head, its arm reaching down in front of it (see below).
    const melee = MELEE.has(name) && e.def.kind === 'unit' && !ZSUPPORTS[e.type];
    // `grow`: how much larger than `size` a socle draws each module (the melee one keeps its own size).
    const grow = melee ? 1 : (tune.grow?.[name] ?? tune.grow?.['*'] ?? 1);
    const scale = ((((melee ? tune.meleeSize : undefined) ?? tune.size ?? 0.7) * grow * across) / 0.64 / bodyScale) * (fit.scale ?? 1);
    const spot = new Vector3(centre.x, 0, melee ? box.max.z - 0.2 * scale : centre.z + ((tilt && tune.turret?.forward) ?? tune.forward ?? 0) * size.z);
    // On the highest of the rays dropped round its foot: on a mounting ring's rim, not down its hole.
    // once a type and weapon (MOUNT_TOP): the spot and the rays' spread hang on nothing else
    const topKey = `${shapeKey}|${name}`;
    let top = MOUNT_TOP.get(topKey) ?? -Infinity;
    if (!MOUNT_TOP.has(topKey)) {
      const down = new Vector3(0, -1, 0).transformDirection(body.matrixWorld);
      for (let k = 0; k <= 8; k++) {
        const a = (k * Math.PI) / 4;
        const r = k ? (melee ? 0.1 : 0.25) * scale : 0;
        const from = body.localToWorld(new Vector3(spot.x + r * Math.cos(a), box.max.y + 1, spot.z + r * Math.sin(a)));
        const ray = new Raycaster(from, down);
        ray.layers.enableAll(); // the unseen parts too
        const hit = ray.intersectObjects(parts, false)[0];
        if (hit) top = Math.max(top, body.worldToLocal(hit.point.clone()).y);
      }
      MOUNT_TOP.set(topKey, top);
    }
    const at = body.localToWorld(spot.setY(top > -Infinity ? top : box.max.y));
    // A building's Déchiqueteur: not on its roof, where a blade reaches nothing, but a rotor round its body at
    // mid-height, six blades flat about it, that spins (the user's choice B, 13/12: board B v2's turret rotor, no arm).
    if (MELEE.has(name) && ZSUPPORTS[e.type]) {
      const midY = box.min.y + (tune.ring ?? 0.45) * size.y;
      const band = points.filter((p) => Math.abs(p.y - midY) < 0.06 * size.y);
      const R = Math.max(0.1 * size.x, ...band.map((p) => Math.hypot(p.x - centre.x, p.z - centre.z))) * 1.04;
      const pivot = new Group();
      pivot.position.set(centre.x, midY, centre.z);
      // Modelled flat with its inner radius 1, round the body's flank. Its spin is about the saw's own x (as a walker's
      // saw: ringFight, sawBite), here turned upright, the rotor turned back to lie flat inside it.
      const rotor = model(RING_ROTOR, teamMaterials[e.owner] ?? teamMaterials[0]);
      rotor.scale.setScalar(R * (tune.rotor ?? 1));
      rotor.rotation.z = -Math.PI / 2;
      const saw = new Group();
      saw.rotation.order = 'ZYX'; // its x turned first, in its own frame: the spin stays about the upright axis
      saw.rotation.z = Math.PI / 2;
      saw.add(rotor);
      pivot.add(saw);
      const kit = new Group();
      kit.add(pivot);
      // Its empty mount stays on the roof, over the gun modelled there.
      const support = ZSUPPORTS[e.type];
      if (templates.has(support.model)) {
        const cap = model(support.model, teamMaterials[e.owner] ?? teamMaterials[0]);
        cap.position.copy(body.worldToLocal(at.clone()));
        cap.scale.setScalar((across / bodyScale) * (support.fit ?? 1));
        kit.add(cap);
      }
      kit.traverse((m) => (m.userData.noPick = true));
      kit.userData.mounted = true;
      body.add(kit);
      delete v.model.userData.top;
      v.weapon = { name, o: kit, saw, pivot };
      return;
    }
    let o: Object3D = model(shown, teamMaterials[e.owner] ?? teamMaterials[0]);
    // Its muzzle, in its own frame: the middle of its front, at its barrel's height, else halfway up (the Lance-flammes' jet starts there).
    const mod = o;
    const own = modelBox(shown, mod);
    const barrel = NOSE_FIT[shown];
    const tip = new Vector3((own.min.x + own.max.x) / 2, barrel ? (barrel.tip ?? barrel.axis) : (own.min.y + own.max.y) / 2, own.max.z - (barrel?.past ?? 0));
    // In the body's frame (which faces glTF +Z, as the module does): it follows its heading, gait, lean, tier and fall.
    o.rotation.y = fit.yaw ?? 0;
    if (fit.pitch) (o.rotation.order = 'YXZ'), (o.rotation.x = -fit.pitch);
    const support = ZSUPPORTS[e.type];
    let fixed: Object3D | undefined;
    let hinge: Object3D | undefined;
    if (TURRETS.has(e.type) && !melee && !NO_TURRET.has(name) && templates.has(TURRET.model)) {
      const deck = model(TURRET.model, teamMaterials[e.owner] ?? teamMaterials[0]);
      deck.position.copy(body.worldToLocal(at.clone()));
      deck.position.y -= TURRET.sink * scale;
      deck.scale.setScalar(scale);
      const lean = (tilt && tune.turret?.lean) ?? 0;
      deck.rotation.x = deck.userData.lean = lean;
      const fork = deck.getObjectByName('zflanc');
      if (fork) (fork.visible = !!tilt && !tilt.whole), (fork.position.z += FORK.ahead);
      const collar = deck.getObjectByName('zfixe');
      if (collar) {
        fixed = new Group();
        fixed.position.copy(deck.position);
        fixed.scale.copy(deck.scale);
        fixed.rotation.x = lean;
        fixed.add(collar);
        fixed.traverse((m) => (m.userData.noPick = true));
        fixed.userData.mounted = true;
        body.add(fixed);
      }
      o.position.set(0, TURRET.top, 0);
      if (tilt) {
        const h = hung(mod, tilt, FORK);
        hinge = h.hinge;
        o = h.whole;
        o.position.y += TURRET.top;
        o.position.z += FORK.ahead;
      }
      deck.add(o);
      o = deck;
    } else if (support && templates.has(support.model)) {
      // On the building's mount: the weapon is the mount's child, at its plate.
      const holder = model(support.model, teamMaterials[e.owner] ?? teamMaterials[0]);
      holder.position.copy(body.worldToLocal(at.clone()));
      const wide = across * (support.fit ?? 1);
      holder.scale.setScalar(wide / bodyScale);
      if (tilt && templates.has(POTENCE.model)) {
        const h = hung(mod, tilt, POTENCE);
        hinge = h.hinge;
        o = model(POTENCE.model, teamMaterials[e.owner] ?? teamMaterials[0]);
        const shelf = o.getObjectByName('zetagere');
        if (shelf) shelf.visible = shown === 'zw_flammes';
        o.add(h.whole);
      }
      o.scale.setScalar((scale * bodyScale) / wide);
      o.position.set(0, support.top, 0);
      holder.add(o);
      o = holder;
    } else {
      o.position.copy(body.worldToLocal(at.clone()));
      o.scale.setScalar(scale);
    }
    o.traverse((m) => (m.userData.noPick = true));
    o.userData.mounted = true;
    body.add(o);
    if (hinge) {
      const [down, up] = support ? [POTENCE.down, POTENCE.up] : [FORK.down, FORK.up];
      const key = `${shapeKey}|${shown}`;
      let low = LOWEST.get(key);
      if (!low) {
        o.updateMatrixWorld(true);
        const h = body.worldToLocal(hinge.getWorldPosition(new Vector3())).sub(o.position).applyAxisAngle(X_AXIS, -(o.userData.lean ?? 0));
        const lean = (o.userData.lean as number | undefined) ?? 0;
        const place = o.position.clone();
        const k = hinge.getWorldScale(new Vector3()).x / bodyScale;
        LOWEST.set(key, (low = lowest(hullPoints(shapeKey, body, parts), (yaw) => h.clone().applyEuler(new Euler(lean, yaw, 0, 'XYZ')).add(place), lean, (tip.z - tilt!.z) * k, 0.07 * k, down)));
      }
      Object.assign(o.userData, { hinge, low, up });
    }
    delete v.model.userData.top; // the health bar goes above the weapon (see top)
    // The Déchiqueteur's moving parts (xcraft-revues/armes/dechiqueteur/sculta-1312/v2/cuire.py): the rotor at its hub,
    // held by the claw (pince) from the walker's nose; an older module's arm, pivoting at the shoulder, if it has one.
    const arm = o.getObjectByName('zw_arm');
    const saw = o.getObjectByName('zw_saw');
    let reach: number | undefined;
    let sawW: number | undefined;
    if (melee && saw && !arm) {
      // The claw (the user's choice, 13/12: board pince, row 1): its two jaws grow from the nose and hold the blade's hub
      // on both faces, the blade wholly in front of the head. Modelled with the blade at its drawn radius (SAW_RADIUS ×
      // SAW_GROWTH), the origin at the back of its socket: that back pressed against the nose, on the axis, the hub
      // at the height of the front knees (where the arm brought it) or as low as the head allows.
      const s = scale * (tune.saw ?? 1);
      const sawR = SAW_RADIUS * SAW_GROWTH * s;
      const knee = body.getObjectByName('zshin_0_l') ?? body.getObjectByName('zshin_0_r');
      const kneeY = knee ? body.worldToLocal(knee.getWorldPosition(new Vector3())).y : box.min.y + 0.3 * size.y;
      // the nose: the body's most forward points near its middle; the socket's back pressed against them
      const strip = points.filter((p) => Math.abs(p.x - centre.x) < 0.2 * size.x && p.y > box.min.y + 0.25 * size.y);
      const noseZ = strip.length ? Math.max(...strip.map((p) => p.z)) : box.max.z;
      const tipPts = strip.filter((p) => p.z > noseZ - 0.04 * size.z);
      const rootY = tipPts.length ? tipPts.reduce((sum, p) => sum + p.y, 0) / tipPts.length : centre.y;
      // the claw pitched down (or up) about the socket so the hub comes to the height of the front knees, as the arm
      // brought it, no higher than mid-height (the Octopode's arched legs have their knees above its back) and the
      // blade off the ground
      const hubY = Math.max(Math.min(kneeY, box.min.y + 0.5 * size.y), box.min.y + sawR * 1.05);
      const rise = -saw.position.y * s;
      const ahead = saw.position.z * s;
      const r0 = Math.hypot(rise, ahead);
      const pitch = Math.atan2(ahead, rise) - Math.acos(Math.min(1, Math.max(-1, (rootY - hubY) / r0)));
      o.rotation.x = Math.min(0.6, Math.max(-0.35, pitch));
      o.position.set(centre.x, rootY, noseZ - 0.02 * s);
      o.scale.setScalar(s);
      sawW = sawR * bodyScale;
    } else if (melee && arm && saw) {
      // From the box on the head, the arm dives forwards and down so a saw twice its modelled size comes in front of the
      // head at the height of the front knees, where it can reach what it fights: the arm's length fitted to it, the saw
      // kept round.
      const growth = SAW_GROWTH * (tune.saw ?? 1);
      saw.scale.multiplyScalar(growth);
      const sawR = SAW_RADIUS * growth * scale;
      const knee = body.getObjectByName('zshin_0_l') ?? body.getObjectByName('zshin_0_r');
      const kneeY = knee ? body.worldToLocal(knee.getWorldPosition(new Vector3())).y : box.min.y + 0.3 * size.y;
      const target = new Vector3(centre.x, Math.max(kneeY, box.min.y + sawR), box.max.z + sawR + 0.03 * size.z).sub(o.position).divideScalar(scale).sub(arm.position);
      const tip = saw.position.clone();
      const k = Math.max(0.5, Math.sqrt(Math.max(1e-4, target.y * target.y + target.z * target.z - tip.y * tip.y)) / tip.z);
      for (const c of arm.children) if (c !== saw) [c.position.z, c.scale.z] = [c.position.z * k, c.scale.z * k];
      saw.position.z *= k;
      reach = Math.atan2(tip.y, tip.z * k) - Math.atan2(target.y, target.z);
      sawW = sawR * bodyScale;
    }
    o.userData.yaw0 = o.rotation.y;
    v.weapon = { name, o, fixed, arm, saw, reach, mod, tip, sawR: sawW, rings: ownRings(o, name), bolts: ownBolts(o), spindle: ownSpindle(o) };
  }

  /** Puts a module at its unit's snout's end, without its stand (NOSE_MOUNTS): it turns about the snout's face; the
   * Lance-roquettes under a flyer's wings (WING_RACKS), held to them, or on the Quadripode's back (BACK_MOUNTS). */
  private mountNose(v: View, e: Entity, name: string, nose: (typeof NOSE_MOUNTS)[string]): void {
    const o = new Group();
    const shown = shownModule(name, e.type);
    let fixed: Object3D | undefined;
    const make = (cut: Cut) => {
      const mod = model(shown, teamMaterials[e.owner] ?? teamMaterials[0]);
      const front = modelBox(shown, mod).max.z;
      cropTo(mod, cut);
      o.add(mod);
      return { mod, front };
    };
    let mods: Object3D[];
    let tip: Vector3;
    const rack = WING_RACKS[e.type];
    const back = rack ? undefined : BACK_MOUNTS[name];
    if (back) {
      const { y, z, scale, wide, pitch } = back;
      const { mod, front } = make(wide ? RACK : {});
      let top = 0;
      if (wide) {
        const cap = model(ZSUPPORTS.tourelle.model, teamMaterials[e.owner] ?? teamMaterials[0]);
        cap.scale.setScalar(wide);
        o.add(cap);
        top = ZSUPPORTS.tourelle.top * wide;
      }
      mod.rotation.x = -pitch;
      mod.scale.setScalar(scale);
      mod.position.set(0, wide ? -RACK.foot * scale : 0, 0).applyEuler(mod.rotation).add(new Vector3(0, top, 0));
      if (TILTS[shown]) {
        const h = hung(mod, TILTS[shown]);
        h.whole.scale.setScalar(scale);
        mod.scale.setScalar(1);
        o.add(h.whole);
        Object.assign(o.userData, { hinge: h.hinge, low: [-0.45], up: 0.8 });
      }
      o.position.set(0, y, z);
      mods = [mod];
      const fit = NOSE_FIT[shown];
      tip = new Vector3(0, wide ? (RACK.foot + RACK.top) / 2 : (fit?.axis ?? modelBox(shown, mod).max.y / 2), front - (fit?.past ?? 0));
    } else if (name === 'zw_roquettes') {
      const made = [1, -1].map((side) => {
        const m = make(RACK);
        m.mod.position.set(side * rack.x, rack.y - RACK.top * rack.scale, rack.z);
        m.mod.scale.setScalar(rack.scale);
        return m;
      });
      mods = made.map((m) => m.mod);
      tip = new Vector3(0, (RACK.foot + RACK.top) / 2, made[0].front);
      o.userData.yawMost = 0;
    } else {
      const fit = nose.fit?.[shown] ?? NOSE_FIT[shown];
      const { mod, front } = make(fit);
      mod.rotation.x = -(fit.pitch ?? WEAPON_TUNE[name]?.pitch ?? 0);
      mod.scale.setScalar(nose.scale * (fit.scale ?? 1) * (nose.grow?.[name] ?? 1));
      mod.position.set(0, fit.axis, fit.back).multiplyScalar(-mod.scale.x).applyEuler(mod.rotation);
      o.position.set(0, nose.y, nose.z);
      mods = [mod];
      tip = new Vector3(0, fit.tip ?? fit.axis, front - (fit.past ?? 0));
      const aim = nose.aim ?? NOSE_AIM;
      Object.assign(o.userData, { aimed: aim, yawMost: aim.yaw });
      const tail: Object3D[] = [];
      for (let j; (j = v.model.children[0].getObjectByName(`zqueue_${tail.length}`)); ) tail.push(j);
      if (tail.length) {
        Object.assign(o.userData, { tail, end: o.position.clone().sub(tail.reduce((at, j) => at.add(j.position), new Vector3())) });
        this.bendTail(o, 0);
        o.userData.rest = o.position.clone();
      }
      for (const part of ['zbidons', 'zpied']) {
        const rest = mod.getObjectByName(part); // its cans, or the spindle's foot
        if (rest) rest.visible = false;
      }
      if (TILTS[shown]) { // up and down too, about the snout's face
        const hinge = new Group();
        hinge.add(mod);
        o.add(hinge);
        o.userData.hinge = hinge;
      }
      if (name === 'zw_flammes' && templates.has(CANS.model)) {
        fixed = model(CANS.model, teamMaterials[e.owner] ?? teamMaterials[0]);
        fixed.position.set(0, CANS.y, CANS.z);
        fixed.traverse((m) => (m.userData.noPick = true));
        fixed.userData.mounted = true;
        v.model.children[0].add(fixed);
      }
    }
    o.traverse((m) => (m.userData.noPick = true));
    o.userData.mounted = true;
    v.model.children[0].add(o);
    delete v.model.userData.top;
    v.weapon = { name, o, fixed, mod: mods[0], twin: mods[1], tip, rings: ownRings(o, name), bolts: ownBolts(o), spindle: ownSpindle(o) };
  }

  /** Phones and tablets: per type, when a site of it last stood (sites' own models, site-states.ts). */
  private readonly sitesSeen = new Map<string, number>();
  private sitesAt = 0;
  /** A type's site pictures let go of the graphics chip once none has stood for a while (1.33 MB each below haute, kept
   * to the match's end before); the next site of it sends them again, each as it first shows. */
  private freeSites(now: number): void {
    if (now - this.sitesAt < 1000) return;
    this.sitesAt = now;
    for (const v of [...this.views.values(), ...this.ghosts]) {
      if (v.stages) this.sitesSeen.set(v.type, now);
      else if (v.morph?.scaffold) this.sitesSeen.set(v.morph.scaffold.type, now);
    }
    for (const [type, at] of this.sitesSeen) {
      if (now - at < SITE_KEPT_MS) continue;
      this.sitesSeen.delete(type);
      for (const file of siteFiles(type)) templates.get(file)?.traverse((o) => {
        for (const m of [(o as Mesh).material ?? []].flat()) (m as MeshStandardMaterial).map?.dispose();
      });
    }
  }

  /** The dust at a Human building's foot as the finished one takes its site's or the former one's place, at that last change
   * alone (the user 27/12: « Tu peux laisser l'animation de poussière sur la dernière transformation »); and as the Grande
   * Alchimisterie's vats come. */
  private raiseDust(v: View): void {
    const { x, z } = v.root.position;
    if (!this.inView(x, z)) return;
    const b = currentBiome(), t = tileAt(this.map, Math.floor(x), Math.floor(z));
    const dust = siteDust((DEFS[v.type] as BuildingDef).size / 2, b.levels[Math.min(2, t?.level ?? 0)].clone().lerp(b.patch, 0.3));
    dust.group.position.copy(v.root.position);
    this.scene.add(dust.group);
    this.settling.push(dust);
  }

  /** A site in modelled states (site-states.ts): the walls for `p` of the work at their own size, no dust as they
   * change (the user 26/12: « Enlever les effets de poussière lors des poussées des murs »); its scaffolding going up with the work, and quickly taken down from the top round the finished building. Come
   * back in sight, it stands at once as it is; off the view, only its state is kept. */
  private stageStep(v: View, e: Entity, p: number, now: number, dt: number): void {
    const s = v.stages!;
    const missed = now - s.at > STAGE_SEEN_MS;
    s.at = now;
    const inView = this.inView(v.root.position.x, v.root.position.z);
    const i = siteState(e.type, p);
    if (i !== s.i) {
      unflash(v);
      showStage(v, i);
      if (p >= 1 && !missed) this.raiseDust(v);
      v.extParts = undefined; // looked for in the finished model
    }
    if (p < 1) {
      s.p = missed || !inView ? p : s.p + (p - s.p) * Math.min(1, dt * 12);
      if (inView) s.scaffold?.work(s.p);
      return;
    }
    s.down += dt;
    if (s.scaffold && !missed && inView && s.down < SCAFFOLD_DOWN_S) return s.scaffold.down(s.down / SCAFFOLD_DOWN_S, HOIST_FIRST.has(e.type));
    s.scaffold?.release();
    delete v.model.userData.top; // measured round the scaffolding meanwhile
    v.stages = undefined;
  }

  /**
   * A Human building evolving (the user's wish, 0.9.188: Conseil to Grand Conseil, Grenier to Silo, Alchimisterie to
   * Grande Alchimisterie…): while a morph heads its queue, a building site's scaffolding, sized to the larger of the two
   * models, goes up round it storey by storey; done, it comes down from the top round the new model (sync carries it
   * over); cancelled, it goes at once.
   */
  private morphSite(v: View, e: Entity, dt: number): void {
    const to = e.queue[0];
    const morphing = !!to && !!(e.def as BuildingDef).morphs?.includes(to);
    if (morphing && !v.morph && EVOLVED.has(to) && hasModel(scaffoldModel(to))) {
      const o = model(scaffoldModel(to), teamMaterials[e.owner] ?? neutral, e.id);
      o.scale.multiplyScalar(LOOK_SCALE[e.type] ?? 1); // round the standing building
      o.traverse((q) => (q.userData.noPick = true));
      const [hx, hz, up] = HOIST_AT[to] ?? [0, 0, 0];
      for (const name of HOIST_NODES) o.getObjectByName(name)?.position.add(new Vector3(hx, name === 'charge' ? 0 : up, hz));
      const scaffold = new Scaffold(o, (DEFS[to] as BuildingDef).buildTime, isLite(), scaffoldOf(to));
      occluder(o, e.owner);
      stableShadowDepth(o);
      v.root.add(o);
      let parts: Object3D | undefined;
      const own = OWN_PARTS[to], from = own ? to : EVOLVED_PARTS[to];
      if (from && hasModel(from)) {
        parts = model(from, teamMaterials[e.owner] ?? neutral, e.id);
        if (own) {
          const kept = parts.children.filter((q) => own.test(q.name));
          parts.clear().add(...kept);
        }
        // its own parts at the scale of the building they stand on: the Grand Conseil's gold tips on the Conseil's pinnacles
        parts.scale.multiplyScalar(LOOK_SCALE[own ? e.type : to] ?? 1);
        parts.traverse((q) => (q.userData.noPick = true));
        occluder(parts, e.owner);
        stableShadowDepth(parts);
        parts.visible = 1 - e.trainLeft / ticks((DEFS[to] as BuildingDef).buildTime) >= PARTS_FROM; // seen late: there already
        v.root.add(parts);
      }
      v.morph = { storeys: [], t: 0, down: false, scaffold, parts };
      if (hasModel(to)) COMING.set(v.model, model(to, teamMaterials[e.owner] ?? neutral, e.id)); // drawn whole from its first frame
    }
    if (morphing && !v.morph) {
      const a = siteSize(e.type), b = siteSize(to);
      const tall = Math.max(a.y, b.y);
      // Across, held to the footprint (less its poles' margin): the Silo's depth, its walkways and poles round it, spilled
      // well past the Grenier's two cells (the user: out of proportion with both). Up, the taller of the two.
      const fp = (e.def as BuildingDef).size - 0.1;
      const size = new Vector3(Math.min(fp, Math.max(a.x, b.x)), tall, Math.min(fp, Math.max(a.z, b.z)));
      const made = buildingSite((e.def as BuildingDef).size, size);
      for (const s of made.storeys) {
        s.visible = false;
        s.traverse((o) => (o.userData.noPick = true));
      }
      v.root.add(...made.storeys);
      v.morph = { storeys: made.storeys, t: 0, down: false };
    }
    const m = v.morph;
    if (!m) return;
    if (m.scaffold) {
      // the evolved building there at once, its scaffolding quickly down round it; cancelled, gone at once
      m.t += dt;
      if (m.down && m.t < SCAFFOLD_DOWN_S) return m.scaffold.down(m.t / SCAFFOLD_DOWN_S, HOIST_FIRST.has(e.type), GROUNDED[e.type]);
      if (morphing) {
        const p = 1 - e.trainLeft / ticks((DEFS[to] as BuildingDef).buildTime);
        if (m.parts && !m.parts.visible && p >= PARTS_FROM) {
          m.parts.visible = true;
          // dust at the foot of the Grande Alchimisterie's vats alone (the user 26/12, backlog 638: no dust as walls come up)
          if (to === 'grandealchimisterie') this.raiseDust(v);
        }
        return m.scaffold.work(p, m.parts ? Math.min(1, p / PARTS_FROM) : p); // whole as they come
      }
      m.parts?.removeFromParent();
      m.scaffold.release();
      v.morph = undefined;
      return;
    }
    const STOREY_S = 0.35;
    const n = m.storeys.length;
    if (!morphing && !m.down) m.t = Infinity; // cancelled: gone at once
    m.t += dt;
    if (m.down ? m.t > n * STOREY_S + 0.1 : m.t === Infinity) {
      for (const s of m.storeys) s.removeFromParent();
      v.morph = undefined;
      return;
    }
    m.storeys.forEach((s, i) => (s.visible = m.down ? m.t < (n - i) * STOREY_S : m.t >= i * STOREY_S));
  }

  /**
   * A Yggdrasill evolving, the Branche into the Protecteur, the Protecteur into the Furieux, over the sim's whole morph
   * (backlog 254, the user 19/12: « Il faut que ça s'étale progressivement sur toute la durée de la transformation »;
   * on the Furieux: « une transition, avec une continuité dans les formes »). The new tree is made as the morph starts
   * and both follow its progress: the Protecteur opens out of the Branche the way bloom did in a few seconds; the
   * Furieux takes the Protecteur's place from its foot up, one front climbing the tree, the Protecteur cut away under it
   * and its clumps closing as the Furieux's open there, so one tree stands throughout. The progress is the sim's, eased
   * only when it jumps (a morph cancelled: both trees go back the way they came). At the morph's end the new tree is
   * whole and the new view starts from it (the entity loop drops this one).
   */
  private treeMorph(v: View, e: Entity, dt: number): void {
    const next = e.type === 'branche' ? 'protecteur' : 'furieux';
    const raw = e.queue[0] === next ? Math.min(1, Math.max(0, 1 - e.trainLeft / ticks((DEFS[next] as BuildingDef).buildTime))) : 0;
    let a = v.ahead;
    if (!a) {
      if (raw <= 0) return;
      slapEnd(v.model); // turning into the next tree, its arm back at rest
      a = v.ahead = this.aheadStart(v, e, next);
    }
    // eased only going back (cancelled) or on a big jump; a step forward is taken as it is, or the trees lag behind
    a.p = raw >= a.p && raw - a.p < 0.1 ? raw : a.p + (raw - a.p) * (1 - Math.exp(-dt * 1.5));
    if (raw === 0 && a.p < 1e-3) {
      if (a.old) growEnd(a.old);
      if (a.r) reshapeEnd(a.r);
      v.ahead = undefined;
      for (const [o, m] of a.fades) ((o as Mesh).material as Material).dispose(), ((o as Mesh).material = m);
      a.pivot.removeFromParent();
      free(a.pivot);
      return;
    }
    if (a.r) reshapeStep(a.r, a.p);
    else if (a.g && a.old) {
      // Even over the whole morph: the Branche's crown closing from its top over the first half, its wood sinking
      // along with it; the Protecteur growing out of it at its own size, nothing swelling (the user 19/12: « il faut
      // bannir les effets par gonflement »), its trunk rising and its leaves coming in grain by grain at the trunk's
      // front, so no bare stick rises (« Le tronc doit monter et les feuilles apparaître simultanément »), gold cooling
      // to silver over the second half; its rune stones coming in late and quickly, in opacity, already turning
      // (« Les pierres doivent apparaître plus vite, vers la fin et déjà en rotation »).
      const k = a.p, L = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));
      const g = a.g, o = a.old;
      v.root.getWorldPosition(g.base.value);
      o.base.value.copy(g.base.value);
      o.leaf.value = Number.isFinite(o.leafFrom) && k < 0.7 ? o.leafTo + OPEN - (o.leafTo + OPEN - o.leafFrom + 0.05) * L(k, 0.05, 0.7) : -1e3;
      o.wood.value = (o.span + 0.05) * (1 - L(k, 0.25, 0.72)); // with its leaves: no bare boughs left standing
      g.dither.value = 1;
      g.wood.value = (g.span + 0.05) * MathUtils.smoothstep(k, 0.03, 0.8);
      g.leaf.value = g.wood.value + 1; // a little ahead, so the trunk's tip rises inside its foliage
      g.gild.value = 1 - MathUtils.smootherstep(k, 0.5, 1);
      const swap = k >= 0.45;
      for (const [mesh, , shadow] of g.originals) mesh.castShadow = swap && shadow;
      for (const [mesh, , shadow] of o.originals) mesh.castShadow = !swap && shadow;
      const turn = MathUtils.smootherstep(k, 0, 1);
      a.pivot.children[0].rotation.y = a.yaw - 0.5 * (1 - turn);
      // the stones turn as life.ts armillaries will once it is built, landing on its start (0) at the morph's end
      const left = (1 - k) * ticks((DEFS.protecteur as BuildingDef).buildTime) / TICK_RATE;
      if (a.ring) a.ring.rotation.y = -0.3 * (0.8 + 0.4 * ((e.id * 0.618) % 1)) * left;
      for (const [f, , opacity] of a.fades) ((f as Mesh).material as Material).opacity = opacity * MathUtils.smootherstep(k, a.ring?.getObjectById(f.id) ? 0.65 : 0.55, a.ring?.getObjectById(f.id) ? 0.8 : 1);
    }
  }

  /**
   * The Z evolution (zmorph.ts): a Z building evolving through the Z egg over the sim's whole morph, as treeMorph: the Intelligence
   * centrale into the Intelligence suprême, the Nid into the Grand Nid, the Tanière into the Grande Tanière, the Centre A
   * into the Centre A+, the Centre O into the Centre K (745, the user 31/12), the Pod into the Pod supérieur (the user 20/12: « La transition entre le pod
   * et la version supérieure reprendra celle de l'intelligence, en plus petit évidemment »: the egg is sized on the two).
   */
  private zMorph(v: View, e: Entity, dt: number): void {
    const to = ZMORPH[e.type];
    const raw = e.queue[0] === to ? Math.min(1, Math.max(0, 1 - e.trainLeft / ticks((DEFS[to] as BuildingDef).buildTime))) : 0;
    let a = v.zm;
    if (!a) {
      if (raw <= 0) return;
      const body = model(to, teamMaterials[e.owner] ?? neutral, e.id);
      body.scale.multiplyScalar(LOOK_SCALE[to] ?? 1);
      body.position.y -= SEATED[to]?.sink ?? 0; // as create seats it
      // its warning lamp, unlit: it came only once the egg was gone
      const next: Entity = Object.create(e, { type: { value: to }, abilityCd: { value: 0 } });
      if (to === 'armementplus') forgeFx(body, next).update(0, 0);
      const pivot = new Group();
      pivot.add(body);
      v.root.add(pivot);
      // the ground's colour there, for the earth its plates throw up (as the Antre's, swell)
      const b = currentBiome(), t = tileAt(this.map, Math.floor(e.x / FP), Math.floor(e.y / FP));
      a = v.zm = { z: zmorphStart(v.root, v.model, pivot, (e.radius / FP) * 1.1, b.levels[Math.min(2, t?.level ?? 0)].clone().lerp(b.patch, 0.3), to, ZEGG_GROW[to], ZEGG_DEBRIS[(DEFS[to] as BuildingDef).size]), p: 0 };
    }
    a.p = raw >= a.p && raw - a.p < 0.1 ? raw : a.p + (raw - a.p) * (1 - Math.exp(-dt * 1.5));
    if (raw === 0 && a.p < 1e-3) {
      zmorphEnd(a.z);
      a.z.pivot.removeFromParent();
      free(a.z.pivot);
      v.zm = undefined;
      return;
    }
    zmorphStep(a.z, a.p, dt, v.root);
    if (to === 'podsup') spinFins(a.z.pivot, dt);
    if (to === 'supreme') spinFins(a.z.pivot, dt, 1.2);
  }

  /** The tree a Yggdrasill evolves into, made beside its own as the morph starts (treeMorph). */
  private aheadStart(v: View, e: Entity, type: string): NonNullable<View['ahead']> {
    const body = model(type, teamMaterials[e.owner] ?? neutral, e.id);
    body.scale.multiplyScalar(LOOK_SCALE[type] ?? 1);
    const pivot = new Group();
    pivot.add(body);
    if (type === 'furieux') pivot.rotation.y = FACES_US.furieux; // as create turns it
    v.root.add(pivot);
    // the Furieux: the Protecteur morphed into it (reshape.ts)
    if (type === 'furieux') return { type, pivot, p: 0, yaw: body.rotation.y, fades: [], r: reshapeStart(v.model.children[0], body, v.root) };
    const g = grow(body, v.root);
    const old = grow(v.model.children[0], v.root);
    old.sap.value = 0;
    growStep(old, 1, v.root);
    for (const [mesh, , shadow] of old.originals) mesh.castShadow = shadow; // its shadow until the two trees swap
    const fades = fadeIn(g);
    // its rune stones out of the growth: faded in whole (treeMorph)
    const ring = body.getObjectByName('armillary_0');
    ring?.traverse((o) => {
      const i = g.originals.findIndex(([mesh]) => mesh === o);
      if (i < 0) return;
      const [mesh, m] = g.originals[i];
      g.originals.splice(i, 1);
      for (const c of ([] as Material[]).concat(mesh.material)) c.dispose();
      const one = (Array.isArray(m) ? m[0] : m) as Material;
      const c = owned(one.clone());
      c.transparent = true;
      c.opacity = 0;
      mesh.material = c;
      fades.push([mesh, one, one.opacity]);
    });
    return { type, pivot, g, old, p: 0, yaw: body.rotation.y, fades, ring };
  }

  /**
   * Morph done: the Protecteur opens out of the Branche (bloom). The old tree is kept and grows back the way it came,
   * its leaves closing then its wood sinking, while the new one rises from the ground through it, unwinding a twist
   * and thickening, its leaves opening gold and cooling to their silver (grow.ts). Every curve starts and ends at rest.
   */
  private bloomStart(v: View, from: Object3D | undefined): NonNullable<View['bloom']> {
    const body = v.model.children[0];
    const g = grow(body, v.root);
    let old: { pivot: Object3D; g: Growing } | undefined;
    if (from) {
      v.root.add(from);
      old = { pivot: from, g: grow(from.children[0], v.root) };
      old.g.sap.value = 0;
      growStep(old.g, 1, v.root);
      for (const [mesh, , shadow] of old.g.originals) mesh.castShadow = shadow; // its shadow until the two trees swap
    }
    return { g, t: 0, yaw: body.rotation.y, old, fades: fadeIn(g) };
  }

  /**
   * An Élémentaire changing its form (the user 08/12, on the transitions mock-up: « fais une vidéo d'exemple »; then, on
   * the video, a way of its own for each form): into fire, the new body gains on the old from its feet up; into earth,
   * from its belly outwards, up and down at once, « comme s'ils se solidifiaient »; into water, the old body goes up in
   * a cloud of water from its feet, the cloud rises to the water form's height and the new body takes shape in it from
   * the top down; into air (or back to its base), from the top down. Both bodies are cut on the lines by clipping
   * planes on their own copies of the materials; their matter breaks off the lines (render/effects.ts SHIFT_LINES).
   */
  /**
   * An Élémentaire turning to fire (the user 08/12: « comme si vraiment l'élémentaire prenait feu et qu'il était mangé par
   * des flammes qui lui masquent tout le corps et hop ça devient l'élémentaire de feu »): flames catch at its feet and
   * spread over it until they hide all of it (ENGULF, render/effects.ts); hidden in them, the old body gives way to the
   * fire form; the flames then die down off it. Nothing cut: both bodies stay whole, one hidden while the other shows.
   */
  private engulfStart(v: View, old: Object3D): NonNullable<View['engulf']> {
    v.root.add(old);
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(old).union(new Box3().setFromObject(v.model));
    const size = box.getSize(new Vector3());
    v.model.visible = false;
    return { old, t: 0, lo: box.min.y - v.root.position.y, h: size.y, r: Math.max(size.x, size.z) * 0.5 };
  }

  private engulfStep(v: View, e: Entity, dt: number): void {
    const g = v.engulf!;
    g.t += dt;
    const S = MathUtils.smootherstep;
    // caught at the feet, all over it in a moment; held while the bodies swap; dying down off the fire form
    const cover = S(g.t, 0, ENGULF_CATCH);
    const k = Math.min(S(g.t, 0, ENGULF_CATCH * 0.6), 1 - S(g.t, ENGULF_SWAP + 0.15, ENGULF_S));
    if (g.t >= ENGULF_SWAP && g.old.parent) {
      g.old.removeFromParent();
      free(g.old);
      v.model.visible = true;
    }
    const p = v.root.position;
    ENGULF.set(e.id, { at: new Vector3(p.x, p.y + g.lo, p.z), h: g.h * (0.25 + 0.75 * cover), r: g.r, k });
    if (g.t < ENGULF_S) return;
    ENGULF.delete(e.id);
    v.engulf = undefined;
  }

  private shiftStart(v: View, old: Object3D, from: string): View['shift'] {
    const to = v.type;
    const mode: NonNullable<View['shift']>['mode'] = to === 'elementaire' ? 'up' : to === 'elemterre' ? 'belly' : to === 'elemeau' ? 'vapour' : 'down';
    v.root.add(old);
    // Both measured standing on the ground: the old body then keeps to the new one's height (a flyer's), so the two
    // meet on one line; going up in a cloud, the old one keeps to its own.
    const lift = v.model.position.y;
    const oldLift = old.position.y;
    v.model.position.y = old.position.y = 0;
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(old).union(new Box3().setFromObject(v.model));
    const base = v.root.position.y;
    v.model.position.y = lift;
    old.position.y = mode === 'vapour' ? oldLift : lift;
    // the new body's planes and the old one's: each keeps what is on its plane's normal side
    const fresh = [new Plane(new Vector3(0, 1, 0)), new Plane(new Vector3(0, -1, 0))];
    const gone = [new Plane(new Vector3(0, 1, 0)), new Plane(new Vector3(0, -1, 0))];
    const cut = (m: Material, planes: Plane[], clipIntersection = false) => Object.assign(owned(m.clone()), { clippingPlanes: planes, clipIntersection, clipShadows: !clipIntersection });
    const whole: Mesh[] = [];
    const oldWhole: Mesh[] = [];
    const saved: [Mesh, Material | Material[]][] = [];
    v.model.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      // a shader of its own (glass, flame) is not cut: shown whole once the line is half way
      if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void (whole.push(mesh), (mesh.visible = false));
      saved.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => cut(m, fresh)) : cut(mesh.material, fresh);
    });
    // neither drawn in the ambient-occlusion pass meanwhile: it draws them whole, without the planes (post.ts)
    const ao: [Object3D, boolean][] = [];
    for (const body of [v.model, old]) body.traverse((o) => void ((o as Mesh).isMesh && (ao.push([o, !!o.userData.noAo]), (o.userData.noAo = true))));
    // into earth, the old body is hidden in the band between the two planes (both clip: intersected)
    old.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void oldWhole.push(mesh);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => cut(m, gone, mode === 'belly')) : cut(mesh.material, gone, mode === 'belly');
    });
    return { old, t: 0, mode, fresh, gone, lo: box.min.y - base - 0.05, hi: box.max.y - base + 0.05, saved, whole, oldWhole, from, ao };
  }

  /** Its own copies of `model`'s materials (not a shader's own: left whole), cut by `plane`; the originals, to put back. */
  private cutBy(model: Object3D, plane: Plane): [Mesh, Material | Material[]][] {
    const saved: [Mesh, Material | Material[]][] = [];
    const cut = (m: Material) => Object.assign(owned(m.clone()), { clippingPlanes: [plane], clipShadows: true });
    model.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || [mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return;
      saved.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cut) : cut(mesh.material);
    });
    return saved;
  }

  /** Its height, feet to top, from its root (world units). */
  private span(v: View): [number, number] {
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model);
    return [box.min.y - v.root.position.y - 0.05, box.max.y - v.root.position.y + 0.05];
  }

  /**
   * Two Élémentaires fusing into a Golem (the user 08/12: « une espèce de masse unique en forme verte qui se transforme
   * ensuite dans le golem »; then « éviter les effets de diminution, gonflement des formes et d'apparition de bas en haut.
   * […] que les deux golems gonflent, mais forment une seule grosse boule et qui ensuite se précise dans le golem
   * définitif »): each rounds into a ball as it goes to where the Golem stands, the two balls meeting there in one big
   * ball, which then takes the Golem's shape, its surface drawn back to the Golem's own. A vertex shader lays each body's
   * surface on a sphere round a point (ballOf), as much as uBallK leaves it.
   */
  private fuseStart(v: View, to: Vector3): (typeof this.fusing)[number] {
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model);
    const r = Math.max(0.2, (box.max.y - box.min.y) * 0.35);
    const ball = { c: { value: new Vector3() }, r: { value: r }, k: { value: 1 }, a: { value: 1 } };
    const saved = ballOf(v.model, ball);
    return { v, age: 0, from: v.root.position.clone(), to, ball, saved, r0: r, c0: box.getCenter(new Vector3()), c1: to.clone().setY(to.y + r * 2), r1: r * 2 };
  }

  /** A Porte temporelle closing: its two sides drawn together, faster and faster, its shards with them; then its line of light (Effects.gateShut). */
  private foldStep(f: Fold, dt: number): boolean {
    f.age += dt;
    const k = Math.min(1, f.age / FOLD_S);
    f.pivot.scale.set(Math.max(0.01, 1 - k * k), 1 + 0.06 * k, 1);
    // lit a moment before the end: the light follows the marble with no blank between them
    if (k > 0.85 && !f.lit) {
      f.lit = true;
      f.pivot.updateWorldMatrix(true, false);
      GATE_SHUT.push({ lo: f.pivot.localToWorld(new Vector3(0, -f.half, 0)), hi: f.pivot.localToWorld(new Vector3(0, f.half, 0)) });
    }
    if (k < 1) return true;
    this.scene.remove(f.v.root);
    this.release(f.v);
    return false;
  }

  private fuseStep(f: (typeof this.fusing)[number], dt: number): boolean {
    const k = Math.min(1, (f.age += dt) / FUSE_MELT);
    if (k >= 1) {
      this.scene.remove(f.v.root);
      this.release(f.v);
      return false;
    }
    const S = MathUtils.smootherstep;
    // rounding into a ball as it goes, the ball widening to the one they make together, then letting the Golem's show
    const go = S(k, 0.1, 0.8);
    f.v.root.position.lerpVectors(f.from, f.to, go);
    f.ball.k.value = 1 - S(k, 0, 0.45);
    f.ball.c.value.lerpVectors(f.c0, f.c1, go);
    f.ball.r.value = MathUtils.lerp(f.r0, f.r1, go);
    f.ball.a.value = 1 - S(k, 0.82, 1);
    return true;
  }

  /**
   * The Golem out of the Élémentaires' ball (the user 08/12: « la boule verte fait apparaître des fissures » and « un
   * halo autour de la boule verte »; then « Plutôt que la boule explose en morceau et laisse apparaître le golem au
   * milieu. Ne pas utiliser la texture du golem pour habiller la boule »): a ball of its own green matter, lumpy, not the
   * Golem laid on a sphere; it cracks all over, light showing in its cracks, a green halo swelling round it; then it
   * bursts into pieces thrown out round it, turning, falling to the ground and sinking there, and the Golem stands in
   * its middle, the halo dying out.
   */
  private formStart(v: View, e: { x: number; y: number }): View['forming'] {
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model);
    const h = box.max.y - box.min.y;
    // the big ball, resting on the ground where the Golem stands, the Élémentaires' balls going to it
    const r = 0.42 * h;
    for (const f of this.fusing) if (f.age < 0.1 && Math.hypot(f.to.x - e.x / FP, f.to.z - e.y / FP) < 1) (f.c1 = f.to.clone().setY(f.to.y + r)), (f.r1 = r);
    const crack = { value: 0 };
    const time = { value: Math.random() * 10 };
    // a lump of green energy (the user 08/12: « mieux texturer la boule, comme un grumeau d'énergie verte »): matter, not a
    // glow; lumpy and boiling slowly, deep green in its hollows, bright on its lumps, veins of light running in it
    const mat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, transparent: true, opacity: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uCrack = crack;
      sh.uniforms.uTime = time;
      sh.vertexShader = `uniform float uTime;\nvarying vec3 vFormD;\nvarying float vLump;\n${FORM_NOISE}\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vFormD = normalize(position);
  vLump = fbm3(vFormD * 2.6 + vec3(0.0, uTime * 0.35, uTime * 0.2));
  transformed += normal * (vLump - 0.5) * 0.22;`,
      );
      sh.fragmentShader = `uniform float uCrack;\nuniform float uTime;\nvarying vec3 vFormD;\nvarying float vLump;\n${FORM_NOISE}\n${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  float fine = fbm3(vFormD * 7.0 - vec3(uTime * 0.25, 0.0, uTime * 0.3));
  float lump = clamp(vLump * 0.8 + fine * 0.4, 0.0, 1.0);
  diffuseColor.rgb = mix(vec3(0.02, 0.1, 0.03), vec3(0.22, 0.6, 0.16), smoothstep(0.3, 0.75, lump));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.85, 0.25), smoothstep(0.8, 0.95, lump) * 0.5);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  // veins of light running through it, brightest in its hollows
  { float v = abs(fbm3(vFormD * 4.2 + vec3(uTime * 0.5, -uTime * 0.4, 0.0)) - 0.5);
    float vein = 1.0 - smoothstep(0.0, 0.045, v);
    totalEmissiveRadiance += vec3(0.35, 1.0, 0.3) * (0.75 * vein * (1.2 - vLump) + 0.03 * (1.0 - vLump)); }`,
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
  if (uCrack > 0.0) {
    vec3 q = vFormD * 3.0;
    float l = min(abs(sin(q.x * 2.3 + sin(q.y * 3.1) * 1.4) * cos(q.z * 1.7 + sin(q.x * 2.9))), abs(sin(q.y * 2.9 + sin(q.z * 2.2) * 1.6)));
    float reach = 1.0 - smoothstep(uCrack * 2.4 - 0.4, uCrack * 2.4, vFormD.x + 1.0);
    gl_FragColor.rgb *= 1.0 - 0.85 * reach * (1.0 - smoothstep(0.03, 0.03 + 0.07 * uCrack, l));
    gl_FragColor.rgb += vec3(0.45, 1.0, 0.5) * 1.6 * reach * uCrack * (1.0 - smoothstep(0.0, 0.025 + 0.03 * uCrack, l));
  }`,
        );
    };
    mat.customProgramCacheKey = () => 'formball';
    const ball = new Mesh(FORM_BALL, mat);
    ball.position.set(0, r, 0);
    ball.scale.setScalar(r);
    ball.castShadow = true;
    ball.userData.noPick = true;
    ball.userData.noAo = true;
    v.root.add(ball);
    const glow = { value: 0 };
    const halo = new Mesh(FORM_HALO_GEO, new ShaderMaterial({ vertexShader: FORM_HALO_VERT, fragmentShader: FORM_HALO_FRAG, uniforms: { uK: glow }, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    halo.position.set(0, r, 0);
    halo.scale.setScalar(r * 2.6);
    halo.frustumCulled = false;
    halo.renderOrder = 5;
    halo.userData.noPick = true;
    halo.userData.noAo = true;
    v.root.add(halo);
    // its pieces: chips of its shell, all over it, thrown out when it bursts
    const pieceMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, flatShading: true, transparent: true });
    const pieces = new InstancedMesh(FORM_PIECE, pieceMat, FORM_PIECES);
    pieces.frustumCulled = false;
    pieces.castShadow = true;
    pieces.userData.noPick = true;
    pieces.userData.noAo = true;
    pieces.visible = false;
    const bits: NonNullable<View['forming']>['bits'] = [];
    for (let i = 0; i < FORM_PIECES; i++) {
      // spread evenly over the sphere (a spiral)
      const y = 1 - (2 * (i + 0.5)) / FORM_PIECES, rr = Math.sqrt(1 - y * y), a = i * 2.39996;
      const d = new Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
      const at = d.clone().multiplyScalar(r).setY(r + d.y * r);
      const vel = d.clone().multiplyScalar(2 + 2.5 * Math.random()).add(new Vector3(0, 2 + 2 * Math.random(), 0));
      bits.push({ at, vel, spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14), size: r * (0.2 + 0.12 * Math.random()), q: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d), landed: -1 });
      pieces.setColorAt(i, FORM_C.setHex(Math.random() < 0.5 ? 0x1f5a22 : FORM_GREEN).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12)); // the lump's greens, dark to bright
    }
    v.root.add(pieces);
    v.model.visible = false;
    return { t: 0, ball, mat, crack, time, r, halo, glow, pieces, bits, scale: v.model.scale.x };
  }

  private formStep(v: View, dt: number): void {
    const f = v.forming!;
    f.t += dt;
    const S = MathUtils.smootherstep;
    const burst = FUSE_MELT + FORM_CRACK;
    const g = f.t - burst;
    // shown as the two balls are one, under theirs as they go (fuseStep), cracking all over and shaking a little
    f.mat.opacity = S(f.t, FUSE_MELT * 0.6, FUSE_MELT * 0.95);
    f.mat.transparent = f.mat.opacity < 1;
    f.time.value += dt;
    f.crack.value = S(f.t, FUSE_MELT, burst);
    f.ball.position.x = Math.sin(f.t * 47) * 0.02 * f.crack.value;
    f.ball.visible = g < 0;
    // the halo: swelling with the cracks, a flash as it bursts, gone as the Golem stands
    f.glow.value = S(f.t, FUSE_MELT * 0.9, burst) * (1 - S(g, 0.1, 0.9));
    f.halo.scale.setScalar(f.r * (2.4 + 0.5 * S(f.t, FUSE_MELT, burst) + 0.8 * S(g, 0, 0.6)));
    // the Golem in its middle once it bursts, a little crouched, standing up
    v.model.visible = g >= 0;
    if (g >= 0) v.model.scale.setScalar(f.scale * (0.92 + 0.08 * S(g, 0, 0.5)));
    f.pieces.visible = g >= 0;
    if (g >= 0) {
      const ground = 0;
      f.bits.forEach((b, i) => {
        let p = FORM_P.copy(b.at).addScaledVector(b.vel, Math.min(g, b.landed < 0 ? g : b.landed));
        const tt = b.landed < 0 ? g : b.landed;
        p.y -= 4.5 * tt * tt;
        if (b.landed < 0 && p.y <= ground + b.size * 0.3) b.landed = g;
        const sink = b.landed < 0 ? 0 : S(g - b.landed, 0.2, 0.9);
        if (b.landed >= 0) p = p.setY(ground + b.size * 0.3 - b.size * sink);
        FORM_Q.setFromEuler(FORM_E.set(b.spin.x * tt, b.spin.y * tt, b.spin.z * tt)).premultiply(b.q);
        const sz = b.size * (1 - sink);
        f.pieces.setMatrixAt(i, FORM_M.compose(p, FORM_Q, FORM_S.set(sz, sz * 0.35, sz)));
      });
      f.pieces.instanceMatrix.needsUpdate = true;
    }
    if (g < FORM_DONE) return;
    v.model.scale.setScalar(f.scale);
    for (const o of [f.ball, f.halo, f.pieces]) {
      o.removeFromParent();
      (o.material as Material).dispose();
    }
    f.pieces.dispose();
    v.forming = undefined;
  }

  private shiftStep(v: View, e: Entity, dt: number): void {
    const s = v.shift!;
    s.t += dt;
    const S = MathUtils.smootherstep;
    const far = 1e4;
    const foot = v.root.position.y + v.model.position.y; // the new body's feet
    const span = s.hi - s.lo;
    // a plane keeping what is above y (up) or below it (down)
    const above = (p: Plane, y: number) => p.set(new Vector3(0, 1, 0), -y);
    const below = (p: Plane, y: number) => p.set(new Vector3(0, -1, 0), y);
    let k: number;
    let line: { y: number; y2?: number; cloud?: number } | undefined;
    if (s.mode === 'vapour') {
      // the old body goes up from its feet in a cloud, the cloud rises to the new one's height, which takes shape in it
      const oldFoot = v.root.position.y + s.old.position.y;
      const a = S(s.t, 0, VAPOUR_GO);
      const b = S(s.t, VAPOUR_GO * 0.8, VAPOUR_GO * 0.8 + VAPOUR_FORM);
      const goneY = oldFoot + s.lo + (span + 0.1) * a;
      above(s.gone[0], goneY);
      below(s.gone[1], far);
      const formY = foot + s.hi - (span + 0.1) * b;
      above(s.fresh[0], formY);
      below(s.fresh[1], far);
      for (const m of s.whole) m.visible = b >= 0.5;
      for (const m of s.oldWhole) m.visible = a < 0.5;
      k = Math.min(1, s.t / (VAPOUR_GO * 0.8 + VAPOUR_FORM));
      // the cloud: on the old body's line, then rising to where the new one takes shape
      line = { y: a < 1 ? goneY : MathUtils.lerp(goneY, formY, S(s.t, VAPOUR_GO, VAPOUR_GO * 0.8 + VAPOUR_FORM * 0.4)), cloud: b < 1 ? Math.max(a < 1 ? a : 0, 1 - b) : 0 };
    } else {
      s.old.position.y = v.model.position.y;
      k = Math.min(1, s.t / SHIFT_S);
      const e2 = S(k, 0, 1);
      if (s.mode === 'belly') {
        // a band from the belly, widening up and down: the new body within it, the old one outside it
        const mid = foot + (s.lo + s.hi) / 2;
        const r = (span / 2 + 0.1) * e2;
        above(s.fresh[0], mid - r);
        below(s.fresh[1], mid + r);
        s.gone[0].set(new Vector3(0, 1, 0), -(mid - r));
        s.gone[1].set(new Vector3(0, -1, 0), mid + r);
        // (intersected: hidden where inside both, the band)
        s.gone[0].negate();
        s.gone[1].negate();
        line = { y: mid + r, y2: mid - r };
      } else {
        const up = s.mode === 'up';
        const y = up ? foot + s.lo + (span + 0.1) * e2 : foot + s.hi - (span + 0.1) * e2;
        // up: the new below the line, the old above it; down: the other way round
        if (up) (below(s.fresh[0], y), below(s.fresh[1], far), above(s.gone[0], y), above(s.gone[1], -far));
        else (above(s.fresh[0], y), above(s.fresh[1], -far), below(s.gone[0], y), below(s.gone[1], far));
        line = { y };
      }
      for (const m of s.whole) m.visible = k >= 0.5;
      for (const m of s.oldWhole) m.visible = k < 0.5;
    }
    if (k < 1) return void SHIFT_LINES.set(e.id, { ...line, from: s.from, to: e.type });
    SHIFT_LINES.delete(e.id);
    for (const [mesh, m] of s.saved) {
      for (const c of [mesh.material].flat()) c.dispose();
      mesh.material = m;
    }
    for (const [o, was] of s.ao) o.userData.noAo = was;
    s.old.removeFromParent();
    free(s.old);
    v.shift = undefined;
  }

  /**
   * The Récepteur armed (the user 08/12, on the transitions mock-up: « Ok, à tester en vidéo »): the base and the dish
   * are the same; the weapon, a spire standing in the dish, comes down from the air in three slabs, one after the other,
   * each guided by four cyan lines down to where it lands. The spire is not a part of its own in the model: the model
   * hides a narrow upright prism round its axis above the dish (clipping planes, intersected), and each slab is a copy of
   * it showing only that prism within its band, its planes travelling with it.
   */
  private assemblyStart(v: View): View['assembly'] {
    // measured in its root's space: the view is not yet where it stands (the planes, in the world's, follow it: step)
    const [lo, hi] = this.span(v);
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model);
    const mid = v.root.worldToLocal(box.getCenter(new Vector3()));
    const h = ASSEMBLY_PRISM * Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const at = (f: number) => lo + (hi - lo) * f;
    // the prism's four sides, each keeping what is on its inner side (constants set by step)
    const sides = () => [new Plane(new Vector3(1, 0, 0)), new Plane(new Vector3(-1, 0, 0)), new Plane(new Vector3(0, 0, 1)), new Plane(new Vector3(0, 0, -1))];
    // the model, all but the prism above the dish: clipped where inside all four sides and above the split
    const hide = [...sides(), new Plane(new Vector3(0, -1, 0))];
    const saved = this.cutBy(v.model, hide[4]);
    // (its shadow left whole: the shadow pass does not intersect the planes)
    for (const [mesh] of saved) for (const m of [mesh.material].flat()) Object.assign(m, { clippingPlanes: hide, clipIntersection: true, clipShadows: false });
    const bands = [ASSEMBLY_SPLIT, 0.8, 0.9, 1.02].map(at);
    const slabs = bands.slice(0, -1).map((b, i) => {
      const keep = [...sides(), new Plane(new Vector3(0, 1, 0)), new Plane(new Vector3(0, -1, 0))];
      const o = v.model.clone(true);
      o.traverse((m) => {
        const mesh = m as Mesh;
        if (!mesh.isMesh) return;
        // from the originals: the model's own are cut just above
        const orig = saved.find(([s]) => s.name === mesh.name && s.geometry === mesh.geometry)?.[1];
        if (!orig) return void (mesh.visible = false); // a shader of its own (halo): the model's is enough
        const cut = (x: Material) => Object.assign(owned(x.clone()), { clippingPlanes: keep, clipShadows: true });
        mesh.material = Array.isArray(orig) ? orig.map(cut) : cut(orig);
      });
      o.visible = false;
      // nor its shadow, nor its outline (the ambient-occlusion pass draws it whole, without the planes: post.ts)
      o.traverse((m) => ((m.castShadow = false), (m.userData.noAo = true)));
      v.root.add(o);
      // see-through and lit cyan while it comes down; it takes on matter once set in place (the user 08/12: « translucides
      // et ne se matérialisent progressivement qu'une fois montés »)
      const mats: MeshStandardMaterial[] = [];
      o.traverse((m) => {
        if (!(m as Mesh).isMesh || !m.visible) return;
        for (const c of [(m as Mesh).material].flat() as MeshStandardMaterial[]) {
          if (!c.isMeshStandardMaterial) continue;
          Object.assign(c, { transparent: true, depthWrite: false, opacity: ASSEMBLY_GHOST, emissive: new Color(0x5fe6ff), emissiveIntensity: 0.7 });
          mats.push(c);
        }
      });
      // four upright guides at the prism's corners, from where the slab lands up to its foot: a line in a soft halo (the
      // user 08/12: « plus de halo autour des traits verticaux »)
      const from = hi - b + 0.9 + 0.4 * i;
      const guide = new Group();
      const pts: number[] = [];
      const halo = (opacity: number) => new MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false });
      const glows = [halo(0.5), halo(0.16)];
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
        const gx = mid.x + dx * h * 1.4, gz = mid.z + dz * h * 1.4;
        pts.push(gx, 0, gz, gx, 1, gz);
        for (const [j, r] of [0.028, 0.075].entries()) {
          const c = new Mesh(ASSEMBLY_ROD.get(r) ?? ASSEMBLY_ROD.set(r, new CylinderGeometry(r, r, 1, 8, 1, true).translate(0, 0.5, 0)).get(r)!, glows[j]);
          c.position.set(gx, 0, gz);
          guide.add(c);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
      const core = new LineBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
      guide.add(new LineSegments(g, core));
      guide.traverse((m) => ((m.userData.noPick = true), (m.userData.noAo = true), (m.castShadow = false)));
      v.root.add(guide);
      return { o, keep, band: [b, bands[i + 1]] as [number, number], from, guide, mats, glow: [...glows, core].map((m) => [m, m.opacity] as [Material, number]) };
    });
    return { t: 0, hide, mid, h, split: bands[0], saved, slabs };
  }

  private assemblyStep(v: View, dt: number): void {
    const a = v.assembly!;
    a.t += dt;
    const S = MathUtils.smootherstep;
    const p = v.root.position;
    const x = p.x + a.mid.x, z = p.z + a.mid.z;
    // the prism's sides where it stands now: inner side kept (the slabs), negated for the model (hidden inside)
    const place = (q: Plane[], sign: number) => {
      q[0].set(new Vector3(sign, 0, 0), -sign * (x - a.h));
      q[1].set(new Vector3(-sign, 0, 0), sign * (x + a.h));
      q[2].set(new Vector3(0, 0, sign), -sign * (z - a.h));
      q[3].set(new Vector3(0, 0, -sign), sign * (z + a.h));
    };
    place(a.hide, -1);
    a.hide[4].constant = p.y + a.split; // clipped above it (with the sides: intersected)
    for (const [i, s] of a.slabs.entries()) {
      const k = Math.min(1, Math.max(0, (a.t - ASSEMBLY_GAP * i) / ASSEMBLY_S));
      const off = s.from * (1 - S(k, 0, 1));
      s.o.visible = a.t >= ASSEMBLY_GAP * i;
      s.o.position.y = v.model.position.y + off;
      place(s.keep, 1);
      s.keep[4].constant = -(p.y + s.band[0] + off); // keeps what is above its band's foot
      s.keep[5].constant = p.y + s.band[1] + off; // and below its top
      // the guides run from where it lands to its foot as it comes, and fade once it is down
      const since = a.t - ASSEMBLY_GAP * i - ASSEMBLY_S; // since it landed
      const fade = s.o.visible ? (k < 1 ? Math.min(1, k * 6) : Math.max(0, 1 - since / 0.4)) : 0;
      for (const [m, o] of s.glow) m.opacity = o * fade;
      s.guide.position.y = s.band[0];
      s.guide.scale.y = Math.max(0.001, off);
      s.guide.visible = fade > 0;
      // matter, once down
      const solid = k < 1 ? 0 : S(since, 0, ASSEMBLY_MAT);
      for (const m of s.mats) {
        m.opacity = ASSEMBLY_GHOST + (1 - ASSEMBLY_GHOST) * solid;
        m.emissiveIntensity = 0.7 * (1 - solid);
        m.depthWrite = solid >= 1;
        m.transparent = solid < 1;
      }
    }
    if (a.t < ASSEMBLY_GAP * (a.slabs.length - 1) + ASSEMBLY_S + ASSEMBLY_MAT) return;
    for (const s of a.slabs) {
      s.o.removeFromParent();
      s.o.traverse((m) => (m as Mesh).isMesh && [(m as Mesh).material].flat().forEach((c) => c.dispose()));
      s.guide.removeFromParent();
      s.guide.traverse((m) => (m as LineSegments).isLineSegments && (m as LineSegments).geometry.dispose());
      for (const [m] of s.glow) m.dispose();
    }
    for (const [mesh, m] of a.saved) {
      for (const c of [mesh.material].flat()) c.dispose();
      mesh.material = m;
    }
    v.assembly = undefined;
  }

  /**
   * The Émetteur become Pylône sanglant or Déflecteur (the user 08/12: « mise en stase, avec des rayons laser qui
   * parcourent tout le profil du bâtiment de bas en haut, comme une sorte de cercle coupe-laser qui monte »; on the
   * mock-up: « plutôt [...] un halo qui souligne la ligne du laser »): the old building stops still and glows a pale
   * cyan a moment (its floating parts held where they were), then a line of laser climbs it from its foot to its top,
   * drawn on both buildings' surfaces where they meet it, in a soft halo: the new one below it, the old one above. Both
   * cut by clipping planes on their own copies of the materials, those copies drawing the line (onBeforeCompile).
   */
  private laserStart(v: View, old: Object3D): View['laser'] {
    v.root.add(old);
    v.root.updateMatrixWorld(true);
    // the bodies only: not a tall beam of light or glow of their own (a shader), which the line would climb in empty air
    // (nor a thin shaft, as the Pylône sanglant's beam: narrower than a sixth of the building)
    const all = new Box3().setFromObject(old).union(new Box3().setFromObject(v.model));
    const wide = Math.max(all.max.x - all.min.x, all.max.z - all.min.z) / 6;
    const box = new Box3();
    for (const body of [old, v.model])
      body.traverse((o) => {
        if (!(o as Mesh).isMesh || !o.visible || [(o as Mesh).material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial || m.blending === AdditiveBlending || (m.transparent && !m.depthWrite))) return;
        const b = new Box3().setFromObject(o, true);
        if (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > wide) box.union(b);
      });
    if (box.isEmpty()) box.copy(all);
    const base = v.root.position.y;
    const level = { value: -1e4 };
    const glow = { value: 1 };
    const below = new Plane(new Vector3(0, -1, 0));
    const above = new Plane(new Vector3(0, 1, 0));
    const lit = (m: Material, plane: Plane) => {
      const c = Object.assign(owned(m.clone()), { clippingPlanes: [plane], clipShadows: true });
      const prev = m.onBeforeCompile;
      const key = m.customProgramCacheKey();
      c.onBeforeCompile = (sh, r) => {
        prev.call(c, sh, r);
        sh.uniforms.uLaserY = level;
        sh.uniforms.uLaserA = glow;
        sh.vertexShader = `varying float vLaserY;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n  vLaserY = (modelMatrix * vec4(transformed, 1.0)).y;');
        // the line, white-cyan, and its halo fading off it up and down the walls
        sh.fragmentShader = `uniform float uLaserY;\nuniform float uLaserA;\nvarying float vLaserY;\n${sh.fragmentShader}`.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  // on the walls only: a flat roof the line crosses all at once would flash whole (fwidth: how fast it climbs the screen)
  { float d = abs(vLaserY - uLaserY); float wall = smoothstep(0.0005, 0.004, fwidth(vLaserY));
    totalEmissiveRadiance += uLaserA * (vec3(0.75, 1.0, 1.0) * 4.0 * wall * (1.0 - smoothstep(0.0, 0.03, d)) + vec3(0.2, 0.85, 1.0) * 1.1 * (0.25 + 0.75 * wall) * exp(-d * 14.0)); }`,
        );
      };
      c.customProgramCacheKey = () => `${key}|laser`;
      return c;
    };
    const saved: [Mesh, Material | Material[]][] = [];
    const whole: Object3D[] = [];
    const rising: Mesh[] = [];
    v.model.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      // a shader of its own (the Déflecteur's field) is not cut: shown once the line is at the top
      // (the Déflecteur's field rises with the line, the user 08/12: « Le cylindre de plasma doit apparaître progressivement
      // du bas vers le haut en même temps que le rayon laser de scan »)
      if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void (mesh.userData.reveal ? rising.push(mesh) : (whole.push(mesh), (mesh.visible = false)));
      saved.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => lit(m, below)) : lit(mesh.material, below);
    });
    const stasis: MeshStandardMaterial[] = [];
    // the old one's own shaders (its glowing crystal) cannot be cut: each goes as the line passes its middle
    const glows: [Object3D, number][] = [];
    old.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void glows.push([mesh, new Box3().setFromObject(mesh).getCenter(new Vector3()).y]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => lit(m, above)) : lit(mesh.material, above);
      for (const m of [mesh.material].flat() as MeshStandardMaterial[]) if (m.isMeshStandardMaterial && !m.emissiveMap) stasis.push(m);
    });
    for (const m of stasis) m.emissive = new Color(0x4fd8ff);
    // neither drawn in the ambient-occlusion pass meanwhile: it draws them whole, without the planes (post.ts)
    const ao: [Object3D, boolean][] = [];
    for (const body of [v.model, old]) body.traverse((o) => void ((o as Mesh).isMesh && (ao.push([o, !!o.userData.noAo]), (o.userData.noAo = true))));
    for (const m of rising) m.userData.reveal.value = -1;
    return { t: 0, old, level, glow, rising, glows, below, above, lo: box.min.y - base - 0.05, hi: box.max.y - base + 0.1, saved, whole, stasis, ao };
  }

  private laserStep(v: View, dt: number): void {
    const l = v.laser!;
    l.t += dt;
    const S = MathUtils.smootherstep;
    const k = S(l.t, LASER_STASIS, LASER_STASIS + LASER_S);
    // held: a pale cyan glow that breathes, fading as the line takes it
    for (const m of l.stasis) m.emissiveIntensity = S(l.t, 0, 0.4) * (1 - 0.85 * S(l.t, LASER_STASIS + LASER_S * 0.4, LASER_STASIS + LASER_S * 0.9)) * (0.35 + 0.1 * Math.sin(l.t * 9));
    const y = v.root.position.y + l.lo + (l.hi - l.lo) * k;
    l.level.value = l.t < LASER_STASIS ? -1e4 : y;
    l.below.constant = l.t < LASER_STASIS ? -1e4 : y; // the new one: what is below the line
    l.above.constant = l.t < LASER_STASIS ? 1e4 : -y; // the old one: what is above it
    // the line dies out as it reaches the top, so that nothing jumps when the building's own materials come back
    // (the user 08/12: « un saut de luminosité brusque lors du relai avec le modèle du bâtiment cible »)
    for (const [o, mid] of l.glows) o.visible = l.t < LASER_STASIS || y < mid;
    for (const m of l.rising) {
      const foot = m.getWorldPosition(new Vector3()).y;
      const tall = m.getWorldScale(new Vector3()).y;
      m.userData.reveal.value = l.t < LASER_STASIS ? -1 : k >= 1 ? 2 : (y - foot) / tall;
    }
    l.glow.value = 1 - S(k, 0.72, 0.97);
    if (l.t < LASER_STASIS + LASER_S + LASER_FADE) return;
    for (const [mesh, m] of l.saved) {
      for (const c of [mesh.material].flat()) c.dispose();
      mesh.material = m;
    }
    for (const o of l.whole) o.visible = true;
    for (const [o, was] of l.ao) o.userData.noAo = was;
    l.old.removeFromParent();
    free(l.old);
    v.laser = undefined;
  }

  /**
   * An Yggdrasill uprooted (the user 08/12: « la terre se soulève, recouvre le socle et les racines, puis s'évacue pour
   * laisser voir les nouvelles racines à l'air »): a mound of earth heaves up round its foot, clods thrown off it, and
   * covers the planted tree's socle and roots; under it, the walking tree takes the planted one's place, the planted
   * crown fading out over the walking one (a copy cut above the mound); then the mound crumbles away into the ground,
   * clods and dust thrown out, and the walking tree stands on its roots in the open, swaying a little.
   */
  private uprootStart(v: View, old: Object3D): NonNullable<View['uproot']> {
    // on the picture's layer only: drawn whole as a building hiding units (render/xray.ts), it would turn the new tree to a silhouette
    old.traverse((o) => o.layers.set(0));
    v.root.add(old);
    v.root.updateMatrixWorld(true);
    const was = new Box3().setFromObject(old);
    const now = new Box3().setFromObject(v.model);
    const foot = v.root.position.y;
    // high enough to bury the planted socle and the walking tree's roots, wide enough round both
    const high = Math.max(was.min.y - foot + (was.max.y - was.min.y) * UPROOT_SOCLE, (now.max.y - now.min.y) * UPROOT_ROOTS) + 0.05;
    const reach = (b: Box3, h: number) => {
      let r = 0;
      v.root.updateMatrixWorld(true);
      for (const body of [old, v.model])
        body.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh || !mesh.visible) return;
          const bb = new Box3().setFromObject(mesh);
          if (bb.min.y - foot > h) return;
          r = Math.max(r, Math.hypot(bb.max.x - v.root.position.x, bb.max.z - v.root.position.z), Math.hypot(bb.min.x - v.root.position.x, bb.min.z - v.root.position.z));
        });
      return r || Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    };
    const r = Math.min(reach(was, high), 2.2) * 1.02;
    // a thin bed of earth, low (the user 08/12: « moins massif, et puis surtout beaucoup plus fin »), and on it clods of
    // all sizes heaped up round the trunk, which crumble away in falls, side by side, showing the roots as they go
    const mound = new Mesh(UPROOT_MOUND, UPROOT_EARTH);
    mound.scale.set(r * 0.92, high * 0.7, r * 0.92);
    mound.rotation.y = Math.random() * 6.28;
    mound.position.y = -mound.scale.y * 1.1;
    mound.receiveShadow = true;
    mound.userData.noPick = true;
    v.root.add(mound);
    const n = Math.round(MathUtils.clamp(r * r * 70, 80, 320));
    const clods = new InstancedMesh(UPROOT_CLOD, UPROOT_CLOD_MAT, n);
    clods.frustumCulled = false;
    clods.castShadow = clods.receiveShadow = true;
    clods.userData.noPick = true;
    clods.userData.noAo = true;
    const fall0 = Math.random() * 6.28;
    const bits: NonNullable<View['uproot']>['bits'] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const d = r * Math.sqrt(Math.random()) * 0.97;
      const dn = d / r;
      const size = r * (0.035 + 0.075 * Math.random() ** 1.6) * (1.1 - 0.4 * dn);
      // the heap: highest at the trunk, its clods sitting on one another
      const y = high * (0.35 + 0.75 * (1 - dn * dn)) * (0.75 + 0.35 * Math.random());
      const at = new Vector3(Math.cos(a) * d, y, Math.sin(a) * d);
      // it falls with its side of the heap: falls one after the other round it, ragged
      const side = ((((a - fall0) % 6.28) + 6.28) % 6.28) / 6.28;
      bits.push({ at, size, rise: 0.05 + 0.25 * Math.random(), fall: UPROOT_CLEAR + 0.7 * side + 0.15 * Math.random() - 0.1 * (1 - dn), out: new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(r * (0.12 + 0.25 * Math.random())), spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9), flat: 0.55 + 0.3 * Math.random(), turn: Math.random() * 6.28, hop: high * (1.2 + 1.6 * Math.random()) * (1.1 - 0.5 * dn) });
      clods.setColorAt(i, UPROOT_C.setHex(Math.random() < 0.08 ? 0x8a7e70 : Math.random() < 0.5 ? 0x4a3424 : 0x5e4430).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08));
    }
    v.root.add(clods);
    // the planted tree's crown, above the mound, fading out over the walking one (its crown is bigger: no jump)
    const crown = old.clone();
    old.add(crown);
    crown.position.set(0, 0, 0);
    crown.rotation.set(0, 0, 0);
    crown.scale.set(1, 1, 1);
    const above = new Plane(new Vector3(0, 1, 0), -(foot + high));
    const fading: Material[] = [];
    crown.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void (mesh.visible = false);
      const fadeOne = (m: Material) => {
        const c = Object.assign(owned(m.clone()), { clippingPlanes: [above], transparent: true, depthWrite: false });
        const prev = m.onBeforeCompile;
        const key = m.customProgramCacheKey();
        c.onBeforeCompile = (sh, rd) => prev.call(c, sh, rd);
        c.customProgramCacheKey = () => key;
        fading.push(c);
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fadeOne) : fadeOne(mesh.material);
      mesh.userData.noAo = true;
      mesh.castShadow = false;
    });
    v.model.visible = false; // until the mound covers the foot
    // the planted tree itself, whole under the crown's copy, gone once it is buried
    const buried: Object3D[] = [];
    old.traverse((o) => void ((o as Mesh).isMesh && !fading.includes((o as Mesh).material as Material) && buried.push(o)));
    return { t: 0, y: v.model.position.y, socle: old, buried, fading, above, high, mound, cleared: false, clods, bits };
  }

  private uprootStep(v: View, dt: number): void {
    const u = v.uproot!;
    u.t += dt;
    const S = MathUtils.smootherstep;
    const foot = v.root.position.y;
    // heaving up, holding, then crumbling back into the ground
    const up = S(u.t, 0.05, UPROOT_COVER) * (1 - S(u.t, UPROOT_CLEAR, UPROOT_S));
    u.mound.position.y = -u.mound.scale.y * 1.1 * (1 - up) + Math.sin(u.t * 23) * 0.01 * up * (u.t < UPROOT_CLEAR ? 1 : 0);
    // the clods: pushed up out of the ground from the trunk outwards, shaken; then each sliding off its side of the
    // heap, tumbling outwards and down, and sinking into the ground
    u.bits.forEach((b, i) => {
      // spurting out of the ground (the user 08/12: « que la terre qui recouvre les racines semble jaillir de terre »):
      // thrown up from near the trunk in an arc, falling onto the heap where it lands
      const k = MathUtils.clamp((u.t - b.rise) / 0.5, 0, 1);
      const f = MathUtils.clamp((u.t - b.fall) / 0.7, 0, 1);
      UPROOT_P.set(b.at.x * (0.25 + 0.75 * k), 0, b.at.z * (0.25 + 0.75 * k)).addScaledVector(b.out, f);
      UPROOT_P.y = (b.at.y * k - b.size * (1 - k) + Math.sin(Math.PI * k) * b.hop) * (1 - f) - b.size * 1.2 * f * f + Math.sin(u.t * 31 + i) * 0.008 * (k >= 1 ? 1 : 0) * (1 - f);
      UPROOT_E.set(b.spin.x * (f + 0.4 * (1 - k)), b.turn + b.spin.y * (f + 0.4 * (1 - k)), b.spin.z * f);
      const sz = b.size * (k > 0 ? 1 : 0) * (1 - S(f, 0.6, 1));
      UPROOT_S3.set(sz, sz * b.flat, sz);
      u.clods.setMatrixAt(i, UPROOT_M.compose(UPROOT_P, UPROOT_Q.setFromEuler(UPROOT_E), UPROOT_S3));
    });
    u.clods.instanceMatrix.needsUpdate = true;
    // a spray of earth and dust as it bursts out
    if (u.t - dt < 0.08 && u.t >= 0.08) UPROOTS.push({ at: v.root.position.clone(), r: u.mound.scale.x * 0.6 });
    u.above.constant = -(foot + u.high * up);
    // covered: the planted tree is gone under the earth, the walking one there instead, only its crown above
    const covered = u.t >= UPROOT_COVER;
    v.model.visible = covered;
    for (const o of u.buried) o.visible = !covered;
    for (const m of u.fading) m.opacity = 1 - S(u.t, UPROOT_COVER, UPROOT_COVER + 0.5);
    if (!u.cleared && u.t >= UPROOT_CLEAR) {
      u.cleared = true;
      UPROOTS.push({ at: v.root.position.clone(), r: u.mound.scale.x * 0.9 });
    }
    // standing on its roots in the open, swaying a little
    v.model.rotation.z = 0.04 * Math.sin(u.t * 8) * S(u.t, UPROOT_CLEAR, UPROOT_S) * (1 - S(u.t, UPROOT_S, UPROOT_S + 0.6));
    if (u.t < UPROOT_S + 0.6) return;
    v.model.rotation.z = 0;
    u.clods.removeFromParent();
    u.clods.dispose();
    u.mound.removeFromParent();
    u.socle.removeFromParent();
    free(u.socle);
    v.uproot = undefined;
  }

  /**
   * A Drake géant out of its cocoon (the user 08/12, on the mock-up: « vidéo demandée »; then « L'œuf doit éclater en
   * plein de morceaux différents. Pas de cercle de lumière au moment de la brisure »): the shell bursts into shards,
   * thrown out round it, turning over, falling to the ground and fading there, while the Drake géant, curled in it,
   * stands up. Each shard is a copy of the shell (its look, render/cocoon.ts) cut to a piece of it by four clipping
   * planes, between two heights and two bearings, made again every frame from where the shard has flown.
   */
  private hatchStart(v: View, egg: Mesh): View['hatch'] {
    egg.geometry.computeBoundingBox();
    const gb = egg.geometry.boundingBox!;
    const m = egg.material as MeshStandardMaterial;
    const ground = v.root.position.y;
    const shards: NonNullable<View['hatch']>['shards'] = [];
    const bands = [gb.min.y - 0.01, MathUtils.lerp(gb.min.y, gb.max.y, 0.3), MathUtils.lerp(gb.min.y, gb.max.y, 0.62), gb.max.y + 0.01];
    for (let b = 0; b < HATCH_BANDS; b++) {
      const turn = Math.random() * 6.28;
      for (let i = 0; i < HATCH_SECTORS; i++) {
        // ragged: the bands' edges and the bearings jittered shard by shard (shared edges would show the grid)
        const a0 = turn + (i / HATCH_SECTORS) * Math.PI * 2;
        const a1 = turn + ((i + 1) / HATCH_SECTORS) * Math.PI * 2;
        const y0 = bands[b] + (b ? (Math.random() - 0.5) * 0.08 : 0);
        const y1 = bands[b + 1] + (b < HATCH_BANDS - 1 ? (Math.random() - 0.5) * 0.08 : 0);
        const local = [
          new Plane(new Vector3(0, 1, 0), -y0),
          new Plane(new Vector3(0, -1, 0), y1),
          new Plane(new Vector3(-Math.sin(a0), 0, Math.cos(a0)), 0),
          new Plane(new Vector3(Math.sin(a1), 0, -Math.cos(a1)), 0),
        ];
        const planes = local.map((q) => q.clone());
        const c = Object.assign(owned(m.clone()), { clippingPlanes: planes, side: DoubleSide });
        c.onBeforeCompile = m.onBeforeCompile;
        c.customProgramCacheKey = () => 'cocoon|shard';
        // turned about its own middle: the shell inside a pivot set there
        const am = (a0 + a1) / 2;
        const ym = (y0 + y1) / 2;
        const r = 0.5 * Math.sqrt(Math.max(0, 1 - (2 * (ym - (gb.min.y + gb.max.y) / 2) / (gb.max.y - gb.min.y)) ** 2));
        const mid = new Vector3(Math.cos(am) * r * (gb.max.x - gb.min.x), ym, Math.sin(am) * r * (gb.max.z - gb.min.z));
        const shell = new Mesh(egg.geometry, c);
        shell.position.copy(mid).negate();
        shell.renderOrder = 3;
        shell.userData.noPick = true;
        shell.userData.noAo = true;
        const pivot = new Group();
        pivot.add(shell);
        pivot.scale.copy(egg.scale);
        pivot.rotation.copy(egg.rotation);
        pivot.position.copy(egg.position).add(mid.clone().multiply(egg.scale));
        v.root.add(pivot);
        const out = new Vector3(Math.cos(am), 0, Math.sin(am));
        const vel = out.multiplyScalar(egg.scale.x * (1.6 + Math.random() * 1.4)).setY(egg.scale.y * (1.2 + 1.6 * (b / HATCH_BANDS) + Math.random()));
        const spin = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9);
        shards.push({ pivot, shell, local, planes, vel, spin, rest: 0.02 + Math.random() * 0.04, landed: -1 });
      }
    }
    const size = egg.scale.x;
    return { t: 0, shards, ground, size, lift: v.model.position.y, low: v.model.position.y - size * 0.35 };
  }

  private hatchStep(v: View, dt: number): void {
    const h = v.hatch!;
    h.t += dt;
    const S = MathUtils.smootherstep;
    for (const s of h.shards) {
      const p = s.pivot.position;
      if (s.landed < 0) {
        s.vel.y -= 9 * dt;
        p.addScaledVector(s.vel, dt);
        s.pivot.rotation.x += s.spin.x * dt;
        s.pivot.rotation.y += s.spin.y * dt;
        s.pivot.rotation.z += s.spin.z * dt;
        if (p.y <= s.rest && s.vel.y < 0) (p.y = s.rest), (s.landed = h.t);
      }
      // lying on the ground a moment, then gone
      (s.shell.material as MeshStandardMaterial).opacity = 0.32 * (s.landed < 0 ? 1 : 1 - S(h.t - s.landed, 0.3, 1.1));
      s.shell.updateMatrixWorld(true);
      s.local.forEach((q, i) => s.planes[i].copy(q).applyMatrix4(s.shell.matrixWorld));
    }
    // the Drake géant, curled in the shell, standing up as it bursts (its own size throughout: nothing swells)
    v.model.position.y = MathUtils.lerp(h.low, Math.max(h.lift, v.model.position.y), S(h.t, 0.05, HATCH_RISE));
    if (h.t < HATCH_S) return;
    for (const s of h.shards) {
      s.pivot.removeFromParent();
      (s.shell.material as Material).dispose();
    }
    v.hatch = undefined;
  }

  private bloom(v: View, dt: number): void {
    const b = v.bloom!;
    const k = Math.min(1, (b.t += dt) / BLOOM_S);
    bloomFrame(b.g, b.old?.g, v.model, b.yaw, b.fades, k, v.root);
    if (k < 1) return;
    growEnd(b.g);
    for (const [o, m] of b.fades) {
      ((o as Mesh).material as Material).dispose();
      (o as Mesh).material = m;
    }
    if (b.old) {
      growEnd(b.old.g);
      b.old.pivot.removeFromParent();
      free(b.old.pivot);
    }
    v.model.children[0].rotation.y = b.yaw;
    v.model.scale.setScalar(1);
    v.bloom = undefined;
  }

  /** What Jörmungand's serpent (render/serpent.ts) needs of its unit this frame. */
  private serpentState(v: View, e: Entity, heading: number, world?: World): SerpentState {
    const x = v.root.position.x || e.x / FP;
    const z = v.root.position.z || e.y / FP;
    const a = world?.weapon(e);
    const fighting = !!a && !!v.aimTo && v.aimAt !== undefined && e.cooldown > 0 && (e.order?.kind === 'attack' || e.order?.kind === 'attackMove');
    let corpse: Vector3 | undefined;
    let best = 3 * FP;
    for (const c of world?.corpses ?? []) {
      const d = Math.hypot(c.x - e.x, c.y - e.y);
      if (d <= best) [best, corpse] = [d, new Vector3(c.x / FP, 0, c.y / FP)];
    }
    return {
      x, z, heading, moving: e.x !== e.px || e.y !== e.py,
      strike: fighting ? { fired: e.cooldown / ticks(a!.cooldown), cycle: ticks(a!.cooldown) / TICK_RATE, at: v.aimTo! } : undefined,
      feedCd: e.abilityCd, corpse, left: e.ttl > 0 ? e.ttl / TICK_RATE : Infinity,
    };
  }

  /**
   * Shows or hides a view's selection ring. Hidden, it is taken off its view: four nodes fewer for three.js to walk
   * each frame on each of hundreds of views, most of them never selected (backlog 152). Kept on (keepRings) while the
   * warm-up compiles the scene's programs, as it did when they stayed.
   */
  private showRing(v: View, on: boolean): void {
    v.ring.visible = on;
    if (on || this.ringsKept) {
      if (v.ring.parent !== v.root) v.root.add(v.ring);
    } else v.ring.removeFromParent();
  }
  private ringsKept = false;
  /** The warm-up's (render/prewarm.ts): every ring on its view, hidden ones too, for its compiles; then off again. */
  keepRings(on: boolean): void {
    this.ringsKept = on;
    for (const v of this.views.values()) this.showRing(v, v.ring.visible);
  }

  private release(v: View): void {
    if (!v.ring.parent) v.root.add(v.ring); // freed with it
    this.unwreck(v);
    v.stages?.scaffold?.release();
    v.morph?.scaffold?.release();
    COMING.delete(v.model);
    if (v.stages) v.model.add(...v.stages.models); // those not shown freed with it
    this.warps.get(v)?.light?.mats.forEach((m) => m.dispose());
    this.warps.delete(v);
    free(v.root, [...(v.flash?.saved ?? []), ...(v.ghost ?? [])].map(([, m]) => m));
  }

  /** The viewer changed sides (Bac à sable): every body made afresh, its ring in its new colour, what the other side had
   * seen forgotten. */
  reset(): void {
    for (const v of [...this.views.values(), ...this.ghosts]) {
      this.scene.remove(v.root);
      this.release(v);
    }
    this.views.clear();
    this.ghosts = [];
    this.holos.clear();
    ENGULF.clear();
    ANKY_COLD.clear();
    this.live = false; // nothing comes in from another world: all was there
  }

  /** Ghosts of enemy buildings destroyed or changed out of sight: they stay, as last seen, until the place is seen. */
  private ghosts: View[] = [];
  /** Shown views hidden for the draw because off the view (see the end of sync): shown again as the next sync begins. */
  private parked: View[] = [];
  /** A Z egg's dust and debris outliving its morph's end (the old view gone), an evolution's as its new
   * parts come: stepped till settled. */
  private settling: { step(dt: number): void; readonly idle: boolean; dispose(): void }[] = [];

  /** All entity roots, for picking; each carries its entity id in userData. */
  /** The warm-up's (render/prewarm.ts): the roots of a faction's units, and every building turned to the grey ghost
   * an enemy's becomes out of sight, so their programs are compiled before the match. */
  rootsOf(faction: string): Object3D[] {
    return [...this.views.values()].filter((v) => v.unit && (DEFS[v.type] as { faction?: string }).faction === faction).map((v) => v.root);
  }
  /**
   * Where the silhouettes are off (the basse level, a phone): the Grand Nid in the picture that hide units, and those
   * units, for their silhouettes alone (render/post.ts). Its wings are the tallest thing on so small a footprint: a
   * Drone on the two tiles behind it showed at 5 % (757).
   */
  veiled(): Object3D[] {
    const out: Object3D[] = [];
    for (const v of this.views.values()) if (v.type === 'grandnid' && v.root.visible) out.push(v.root); // (off the view, not visible: parked)
    const nests = out.slice();
    if (nests.length)
      for (const v of this.views.values()) if (v.unit && v.root.visible && nests.some((n) => veils(n.position, v.root.position))) out.push(v.root);
    return out.length > nests.length ? out : [];
  }
  /** The warm-up's (render/prewarm.ts): the models of the views of these types (buildings and units), to compile the
   * cuts their transitions draw them with. */
  modelsOf(type: string): Object3D[] {
    return [...this.views.values()].filter((v) => v.type === type).map((v) => v.model);
  }
  /** The warm-up's (render/prewarm.ts): the Dieux units' roots, to compile the light of a god's death and of their
   * coming in (toLight) before the match. */
  godRoots(): Object3D[] {
    return [...this.views.values()].filter((v) => v.unit && (DEFS[v.type] as { faction?: string }).faction === 'dieux').map((v) => v.root);
  }
  homeHoloModels(): Object3D[] {
    return [...this.views.values()]
      .filter((v) => {
        const d = DEFS[v.type];
        return d.kind === 'unit' && d.faction === 'dieux' && abilitiesOf(d).includes('retourasgaard');
      })
      .map((v) => v.model);
  }
  ghostAll(): void {
    for (const v of this.views.values()) if (!v.unit && !v.ghost) toGhost(v);
  }
  /** The warm-up's (render/prewarm.ts): every Béhémoth as the two holograms of its Déphasage (views.ts setPhaseHolo),
   * which the first Déphasage compiled in play; how many. */
  phaseAll(): number {
    let n = 0;
    for (const v of this.views.values()) if (v.type === 'behemoth') setPhaseHolo(v, true, 0), n++;
    return n;
  }
  /** The warm-up's (render/prewarm.ts): every unit a Druide may copy (Isdaris, not a worker; a skinned one is never
   * see-through) drawn as a Double (views.ts setCloak 'signal'), or back; how many. Its programs compiled at the first
   * Double of the match (Fable's review of 0.9.256). The copies stay in views.ts's own table, their programs with them. */
  signalAll(on: boolean): number {
    let n = 0;
    for (const v of this.views.values()) {
      const d = DEFS[v.type] as UnitDef;
      if (v.unit && d.faction === 'isdaris' && !d.worker && !v.skel) setCloak(v, on, 'signal'), n++;
    }
    return n;
  }
  /** The warm-up's (render/prewarm.ts): the catalogue in each look a spell gives it through its materials, one after the
   * other, each put back as the next is asked for; none where no spell reaches it. */
  *spellLooks(): Generator<void> {
    const views = [...this.views.values()];
    const only = (...types: string[]) => views.filter((v) => types.includes(v.type));
    // See-through, with the edge sync gives each: Manteau and Déflecteur, Voile de nuage (the infantry alone), camouflages, kit Invisibilité.
    const faction = (v: View) => (DEFS[v.type] as { faction?: string }).faction;
    const infantry = (v: View) => ['BL', 'BA'].includes((DEFS[v.type] as UnitDef).cls ?? 'BL');
    const cloaks: [CloakEdge, View[]][] = [
      ['', views.filter((v) => v.unit && !v.skel && (faction(v) === 'isdaris' || (faction(v) === 'dieux' && v.type !== 'walkyrie' && infantry(v))))],
      ['prism', views.filter((v) => v.unit && !v.skel && faction(v) === 'isdaris')],
      ['cyan', only('walkyrie')],
      ['ghost', only('belluaire')],
      ['lcd', views.filter((v) => v.type === 'zespion' || 'tiers' in DEFS[v.type])],
    ];
    for (const [edge, worn] of cloaks) {
      if (!worn.length) continue;
      for (const v of worn) setCloak(v, true, edge);
      yield;
      for (const v of worn) setCloak(v, false);
    }
    // Transfusion and Soins divins, on the gods
    const gods = views.filter((v) => isGod(DEFS[v.type]));
    if (gods.length) {
      for (const v of gods) setAura(v, 1);
      yield;
      for (const v of gods) setAura(v, 0);
    }
    for (const v of only('sphinx')) {
      setStone(v, true);
      yield;
      setStone(v, false);
    }
    // Gaïa's Téléportation, as sync draws it
    for (const v of only('gaia')) {
      setHolo(v.model, 1, 0, { top: 1e9, solid: 0.5, look: 'plain' });
      yield;
      setHolo(v.model, 0, 0);
    }
    for (const v of only('portail')) {
      const link = new Uplink(v.model, v.root);
      v.root.add(link.group);
      link.step(true, true, 1);
      yield;
      link.dispose();
    }
    // Fusion: the Élémentaires rounded into balls, the Golem's own ball and its pieces
    const melting = only('elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair');
    if (melting.length) {
      const was: [Object3D, boolean, boolean, unknown][] = [];
      for (const v of melting) v.model.traverse((o) => void was.push([o, o.visible, o.castShadow, o.userData.noAo]));
      const saved = melting.flatMap((v) => ballOf(v.model, { c: { value: new Vector3() }, r: { value: 1 }, k: { value: 1 }, a: { value: 1 } }));
      yield;
      for (const [o, m] of saved) o.material = m;
      for (const [o, visible, castShadow, noAo] of was) Object.assign(o, { visible, castShadow }), (o.userData.noAo = noAo);
    }
    // Déraciner: the planted tree's crown fading out, cut above its mound of earth
    for (const v of only('protecteur', 'furieux')) {
      const u = this.uprootStart(v, v.model.clone());
      yield;
      for (const o of [u.socle, u.mound, u.clods]) o.removeFromParent();
      v.model.visible = true;
    }
    // Mutation: its egg, the Drake a shadow in it
    for (const v of only('drake')) {
      const egg = new Cocoon(1, v.model);
      v.root.add(egg.mesh);
      yield;
      egg.dispose();
    }
    for (const v of only('golem')) {
      const f = this.formStart(v, v.root.position)!;
      f.pieces.visible = true;
      yield;
      f.mat.transparent = false; // as it is once formed: a program of its own
      yield;
      for (const o of [f.ball, f.halo, f.pieces]) o.removeFromParent();
      v.model.visible = true;
    }
  }
  /** A body's turn as it dies and once laid along the ground under it (as it was by a cliff, whose edge is no slope). */
  private layOn(root: Object3D): [Quaternion, Quaternion] {
    const { x, z } = root.position;
    const r = 0.6;
    const up = (dx: number, dz: number) => heightAt(this.map, x + dx, z + dz) - heightAt(this.map, x - dx, z - dz);
    const normal = new Vector3(-up(r, 0), 2 * r, -up(0, r)).normalize();
    const from = root.quaternion.clone();
    return [from, normal.y < 0.7 ? from : new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normal).multiply(from)];
  }

  /** The warm-up's (render/prewarm.ts): what wears, as it dies, a program nothing alive has: a unit going up in mist
   * (toMist). Shown so until the function given back is called, which hands out the copies to keep; null for none. */
  dyingAll(): (() => Material[]) | null {
    const worn: [Mesh, Material | Material[], boolean][] = [];
    const mist: Material[] = [];
    for (const v of this.views.values()) {
      if (EVAPORATE.has(v.type)) {
        v.model.traverse((o) => void (o instanceof Mesh && worn.push([o, o.material, o.castShadow])));
        mist.push(...toMist(v.model));
      }
    }
    if (!worn.length) return null;
    return () => {
      for (const [o, material, cast] of worn) Object.assign(o, { material, castShadow: cast });
      return mist;
    };
  }
  /** Back from phaseAll; the holograms' materials handed out to be kept, not freed (freeing them frees their programs). */
  unphaseAll(): Material[] {
    const kept: Material[] = [];
    for (const v of this.views.values()) {
      if (!v.holo) continue;
      kept.push(...v.holo.mats);
      v.holo.mats = [];
      setPhaseHolo(v, false, 0);
    }
    return kept;
  }

  get roots(): Object3D[] {
    return [...this.views.values()].map((v) => v.root);
  }

  private *allRoots(): Iterable<Object3D> {
    for (const v of this.views.values()) yield v.root;
  }

  /** Mutation (the user, 06/12; 08/12: « En l'air »): the Jeune Drake curled up in a translucent egg where it flies, swelling and beating. */
  private cocoonStep(v: View, e: Entity, dt: number): void {
    if (e.evolving <= 0) {
      v.cocoon!.egg.dispose();
      v.model.scale.setScalar(v.cocoon!.scale);
      v.model.rotation.x = v.model.rotation.z = 0;
      v.cocoon = undefined;
      return;
    }
    if (!v.cocoon) {
      // the egg wide enough for the Drake at its own size (the user 08/12: « le Drake, une fois pris dans l'œuf, ne devrait
      // pas diminuer de taille »): its body's half-length, the egg at its smallest (0.78 of its radius) still round it
      v.root.updateMatrixWorld(true);
      const box = solidBounds(v.model, true, new Box3());
      const half = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) / 2;
      const mid = box.getCenter(new Vector3()).y - v.root.position.y - v.model.position.y;
      v.cocoon = { egg: new Cocoon(Math.max((e.radius / FP) * 0.95, (half * 0.95) / 0.78), v.model, flyAt(this.map, v.root.position.x, v.root.position.z) - v.root.position.y), scale: v.model.scale.x, y: v.model.position.y, mid, t: Math.random() * 10 };
      v.root.add(v.cocoon.egg.mesh);
    }
    const c = v.cocoon;
    const egg = c.egg;
    egg.step(1 - e.evolving / ticks(BALANCE.abilities.mutationdrake.duration), dt, e.evolving / ticks(1));
    c.t += dt;
    // at its own size, its middle at the egg's, stirring in it like an embryo (the user 08/12: « sa forme devrait bouger
    // dans l'œuf pour donner l'illusion de l'embryon qui bouge »): a slow roll and pitch, and now and then a kick
    v.model.scale.setScalar(c.scale);
    v.model.position.y = MathUtils.lerp(c.y, egg.centre - c.mid, egg.form);
    const kick = Math.max(0, Math.sin(c.t * 2.4)) ** 6 * Math.sin(c.t * 19);
    v.model.rotation.x = egg.form * (0.16 * Math.sin(c.t * 0.9) + 0.06 * kick);
    v.model.rotation.z = egg.form * (0.2 * Math.sin(c.t * 0.63 + 1.1) + 0.08 * kick);
    v.model.rotation.y += egg.form * 0.35 * Math.sin(c.t * 0.41);
  }

  /** A Z socle evolved: 12 % larger a tier. */
  private sizeTier(v: View, tier: number): void {
    if (tier === (v.tier ?? 1)) return;
    v.model.children[0]?.scale.multiplyScalar((1 + 0.12 * (tier - 1)) / (1 + 0.12 * ((v.tier ?? 1) - 1)));
    v.tier = tier;
  }

  /** The Drone's legs `k` of the way into its hull, their contact shadows gone with them. */
  private tuckLegs(v: View, k: number): void {
    const legs = (v.limbs.insect ?? []).filter((l) => l.ik);
    const middle = legs.reduce((sum, l) => sum + l.ik!.hip.z, 0) / legs.length;
    for (const l of legs) {
      tuckLeg(l, k, middle);
      if (l.ik!.shadow) l.ik!.shadow.visible = false;
    }
  }

  /** Each foot's contact shadow comes and goes with it as a walker folds into its egg: none round the egg. */
  private footDiscs(v: View): void {
    for (const l of v.limbs.insect ?? []) {
      const disc = l.ik?.shadow;
      if (!disc) continue;
      const k = v.zshell?.shell.footing(l.pair) ?? 1;
      disc.scale.setScalar(k);
      disc.visible = k > 0;
    }
  }

  /** A Z socle evolving: its legs and body folding into a steel egg, its LCD band filling (render/zshell.ts). */
  private zShellStep(v: View, e: Entity, dt: number): void {
    const fold = () => {
      const legs = v.limbs.insect;
      return FOLDS.has(e.type) && legs?.every((l) => l.ik && l.shin) ? new ZFold(v.model, legs.map((l) => ({ o: l.o, shin: l.shin!, ik: l.ik!, pair: l.pair, plant: () => plantFoot(l) }))) : undefined;
    };
    if (!v.zshell) {
      v.zshell = { shell: new ZShell(v.model, (e.radius / FP) * 1.1, v.root, soars(e) ? 'air' : 'ground', fold(), e.evolving / TICK_RATE), total: e.evolving };
      v.root.add(v.zshell.shell.mesh);
    }
    const z = v.zshell;
    const left = e.evolving / TICK_RATE;
    if (z.shell.opens(left)) {
      // the unit that comes out is the next tier's, out as its evolution ends
      this.sizeTier(v, e.tier + (e.evolving > 0 ? 1 : 0));
      z.ahead = true;
      z.shell.unfold(fold, left);
    }
    if (!z.shell.step(1 - e.evolving / z.total, e.evolving <= 0, dt, left)) {
      z.shell.dispose();
      v.zshell = undefined;
      delete v.model.userData.top;
    }
    this.footDiscs(v);
  }

  /** Portails bound to another, by id, as of tick `linkedAt` (either end of a link). */
  private linked = new Set<number>();
  private linkedAt = -1;

  /** A Portail's lights at work (render/uplink.ts): its slit and ring throbbing while it makes a unit, and the unit made
   * drawn stepping out of the slit (SLIT_OUT); linked, its column of light into the sky. */
  private uplinkStep(v: View, e: Entity, world: World, dt: number): void {
    if (this.linkedAt !== world.tick) {
      this.linkedAt = world.tick;
      this.linked.clear();
      for (const o of world.entities.values()) if (o.type === 'portail' && o.portalLink && world.entities.has(o.portalLink)) this.linked.add(o.id).add(o.portalLink);
    }
    const on = this.linked.has(e.id) && e.hp > 0;
    const making = e.hp > 0 && e.queue.length > 0 && DEFS[e.queue[0]]?.kind === 'unit' ? e.queue[0] : '';
    // A unit just made (the queue shorter than the last frame, a unit at its head then): the newest of its kind beside
    // the Portail.
    const [was, n] = (v.model.userData.making ?? ['', 0]) as [string, number];
    if (was && e.queue.length < n) {
      let best: Entity | undefined;
      for (const o of world.entities.values())
        if (o.type === was && o.owner === e.owner && o.id > (best?.id ?? 0) && Math.hypot(o.x - e.x, o.y - e.y) <= 4 * FP) best = o;
      if (best) SLIT_OUT.set(best.id, { portal: e.id, wait: 0 });
    }
    v.model.userData.making = [making, e.queue.length];
    if (!on && !making && !v.uplink) return;
    if (!v.uplink) {
      v.uplink = new Uplink(v.model, v.root);
      v.root.add(v.uplink.group);
    }
    const s = v.uplink.slit;
    SLITS.set(e.id, { front: v.root.localToWorld(s.front.clone()), lo: v.root.localToWorld(s.lo.clone()), hi: v.root.localToWorld(s.hi.clone()) });
    const dir = UPLINK_PULSE.get(e.id);
    if (dir) {
      UPLINK_PULSE.delete(e.id);
      v.uplink.pulse(dir);
    }
    // Kept a moment past the last unit made, for it to step out of the slit.
    if (!v.uplink.step(on, !!making, dt) && ![...SLIT_OUT.values()].some((o) => o.portal === e.id)) {
      v.uplink.dispose();
      v.uplink = undefined;
      SLITS.delete(e.id);
    }
  }

  /** A unit stepping out of a Portail's slit (SLIT_OUT): hidden while it waits, then down from the slit's foot to where
   * the simulation put it, the slit flashing and threads of light drawing it out (Effects, GATE_OUT). */
  private slitOut(v: View, e: Entity, dt: number): void {
    const o = SLIT_OUT.get(e.id)!;
    const slit = SLITS.get(o.portal);
    if (!slit) return void SLIT_OUT.delete(e.id);
    o.wait -= dt;
    if (o.wait > 0) {
      v.root.visible = false;
      return;
    }
    SLIT_OUT.delete(e.id);
    v.root.visible = true;
    const to = v.root.position.clone();
    // Down the ramp to its foot, then round the base if the place is aside or behind (not through the stone).
    const out = slit.front.clone().sub(slit.lo).setY(0).normalize();
    const foot = slit.front.clone().addScaledVector(out, 2.4).setY(to.y);
    const via = [foot];
    const back = to.clone().sub(slit.lo).dot(out);
    if (back < 2.4) {
      const side = new Vector3(out.z, 0, -out.x);
      const s = Math.sign(to.clone().sub(slit.lo).dot(side)) || 1;
      via.push(foot.clone().addScaledVector(side, s * 3.2), slit.lo.clone().setY(to.y).addScaledVector(side, s * 3.2).addScaledVector(out, Math.max(back, -1.6)));
    }
    const length = [slit.front, ...via, to].slice(1).reduce((a, p, i, all) => a + p.distanceTo(i ? all[i - 1] : slit.front), 0);
    v.emerge = { from: slit.front.clone(), age: 0, time: Math.min(3.2, Math.max(0.8, length / 2.2)), via };
    v.heading = v.target = Math.atan2(out.x, out.z);
    if (v.gait) [v.gait.x, v.gait.z] = [slit.front.x, slit.front.z];
    GATE_OUT.push({ slit, to: slit.front.clone().lerp(foot, 0.5) });
  }

  /** Retour à Asgaard (the user, 06/12; 19/12 itself till its last HOME_FADE_S): the god itself, then turning into a
   * cyan hologram (its own colours going out of it), the hologram then fading out; by the Porte, a hologram again
   * fading in, then its own colours coming back into it (HOME_COME_S in all). */
  private homeHolo(v: View, e: Entity, world: World, dt: number, time: number): void {
    const h = world.homings.find((o) => o.id === e.id && o.at > world.tick);
    let s = this.holos.get(e.id);
    if (h && e.hp > 0) {
      if (!s || s.arrive) this.holos.set(e.id, (s = { t: 0, arrive: false }));
      s.t += dt;
      const left = (h.at - world.tick) / TICK_RATE;
      unflash(v);
      // Itself while it comes undone into gold dust (Effects, the user 19/12 on the audit's mock-up); a hologram only
      // its last moment, flickering out.
      if (left > HOME_FADE_S) return void ((v.model.visible = true), setHolo(v.model, 0, time));
      const u = 1 - left / HOME_FADE_S;
      const k = 1 - smoothstep((u - 0.45) / 0.55);
      setHolo(v.model, Math.max(0.001, k * (0.9 + 0.1 * Math.sin(time * 40))), time, { top: 1e9, solid: 1 - smoothstep(u / 0.5), look: 'cyan' });
      v.model.visible = k > 0.02; // its shadow gone with it
      return;
    }
    if (!s) return;
    if (!s.arrive && e.hp > 0) {
      s.arrive = true;
      s.t = 0;
      const x = e.x / FP, z = e.y / FP;
      this.onHome?.(new Vector3(x, heightAt(this.map, x, z), z));
    }
    s.t += dt;
    if (s.t >= HOME_COME_S || e.hp <= 0) {
      setHolo(v.model, 0, time);
      v.model.visible = true;
      this.holos.delete(e.id);
      return;
    }
    const k = smoothstep(s.t / 0.5);
    setHolo(v.model, Math.max(0.001, k * (0.9 + 0.1 * Math.sin(time * 40))), time, { top: 1e9, solid: smoothstep((s.t - 0.5) / (HOME_COME_S - 0.6)), look: 'cyan' });
    v.model.visible = k > 0.02;
  }

  /**
   * A building badly damaged (the user 08/12, fire B: « une version du bâtiment qui soit partiellement effondrée et
   * enflammée »): below WRECK_HP of its hp, one corner of it breaks off at a slant (its materials' copies cut there by
   * three clipping planes, clipIntersection: only what is past all three goes), the broken piece toppling off it and
   * crashing in dust, stones heaped at its foot, the building sooted; it burns where it broke with drawn flames (WRECKS,
   * effects.ts). Repaired above WRECK_MEND, it is whole again. From half its hp down it burns there with the Humains' drawn
   * flames, lower (effects.ts singe), neither sooted nor broken yet (every side's: the user 28/12, backlog 644).
   */
  private wreckStep(v: View, e: Entity, dt: number): void {
    const hp = e.hp / e.maxHp;
    const busy = e.buildLeft > 0 || !!(v.laser || v.assembly || v.bloom || v.ghost);
    if (v.wreck && (busy || hp > WRECK_MEND || v.wreck.model !== v.model)) this.unwreck(v);
    if (busy) return;
    const { size = 2, faction } = DEFS[v.type] as { size?: number; faction?: string };
    // Every side's but the Humains' burns with these same flames down to its end (the user 29/12), broken or not.
    if (!faction || hp > 0.5 || hp <= 0) v.singed = undefined;
    else if (!v.wreck || faction !== 'humains') {
      if (v.singed?.model !== v.model) {
        const c = wreckCorner(v, e);
        v.singed = { model: v.model, ...c };
        // Its fires against the building's own foot: at its box's edges, a round temple's burned in the sand beside it. The
        // Humains' as the user has them.
        if (faction !== 'humains') {
          // A tree burns at its trunk and roots alone: not under the Branche's hands, which hang to the ground, nor at the
          // edge of the others' stone disc.
          const reach = ROOTS[v.type], under = footOf(v.model, c.ground, reach), spots = new Map<number, Vector3>();
          const mid = v.model.getWorldPosition(new Vector3()).setY(0);
          const at = (p: Vector3) => ontoFoot(under, p.clone().setY(0).sub(mid).clampLength(0, reach ?? Infinity).add(mid).setY(Math.max(p.y, c.ground)));
          v.singed.foot = at(c.foot);
          const body = BODIES[v.type];
          v.singed.onto = v.type === 'portetemporelle' ? onAlmond(v.model) : body ? onBody(v.model, c.ground, body) : (i, p) => spots.get(i) ?? spots.set(i, at(p)).get(i)!;
        }
      }
    }
    if (!v.wreck && hp < WRECK_HP && hp > 0) v.wreck = this.wreckStart(v, e);
    const w = v.wreck, s = v.singed;
    if (s && (!w || faction !== 'humains')) {
      // never its last fire, spread over its roof: the Humains' alone
      const h = faction === 'humains' ? hp : Math.max(hp, WRECK_HP);
      WRECKS.push({ at: s.fire.clone(), foot: s.foot.clone(), size: FIRE_SIZE[v.type] ?? size, seed: e.id, box: s.box, hp: h, k: singe(h), isdaris: !!w && faction === 'isdaris', onto: s.onto, tint: faction === 'isdaris' ? 'bleu' : faction === 'dieux' ? 'vert' : undefined, tall: FLAMES[v.type] ?? (BODIES[v.type] ? 2 : 1) });
    }
    if (!w) return;
    w.age += dt;
    const c = w.chunk;
    if (c) {
      const S = MathUtils.smootherstep;
      if (w.age < 0.3) c.pivot.position.x = c.from.x + Math.sin(w.age * 80) * 0.006;
      else if (c.landed < 0) {
        c.vel.y -= 9 * dt;
        c.pivot.position.addScaledVector(c.vel, dt);
        c.pivot.rotation.x += c.spin.x * dt;
        c.pivot.rotation.y += c.spin.y * dt;
        c.pivot.rotation.z += c.spin.z * dt;
        if (c.pivot.position.y <= c.rest && c.vel.y < 0) {
          c.landed = w.age;
          CRASHES.push({ at: c.pivot.position.clone().setY(v.root.position.y), size: (DEFS[v.type] as { size?: number }).size ?? 2 });
        }
      } else {
        c.pivot.position.y -= dt * 0.4;
        const a = 1 - S(w.age - c.landed, 0, 0.45);
        for (const m of c.mats) Object.assign(m, { transparent: true, opacity: a });
        if (a <= 0) {
          c.pivot.removeFromParent();
          c.mats.forEach(letGo);
          w.chunk = undefined;
        }
      }
      if (w.chunk) {
        c.inner.updateMatrixWorld(true);
        c.local.forEach((q, i) => c.planes[i].copy(q).applyMatrix4(c.inner.matrixWorld));
      }
      // the stones at its foot come down with it
      w.heap.visible = !w.chunk || c.landed >= 0;
    }
    if (!s || faction === 'humains') WRECKS.push({ at: w.fire.clone(), foot: w.foot.clone(), size, seed: e.id, box: w.box, hp, k: 1, isdaris: false });
  }

  private wreckStart(v: View, e: Entity): NonNullable<View['wreck']> {
    const { box, ground, h, rnd, ix, iz, cx, cz, cornerX, cornerZ, cell, yAt, n, out, R, fire, foot } = wreckCorner(v, e);
    const keep = (k: Vector3, at: Vector3) => new Plane(k.clone().normalize(), -k.clone().normalize().dot(at));
    // the corner's three faces: what is past all three is gone
    const planes = [keep(new Vector3(-ix, 0, 0), new Vector3(cx, 0, 0)), keep(new Vector3(0, 0, -iz), new Vector3(0, 0, cz)), keep(n, cell.clone().setY(yAt))];
    const saved: [Mesh, Material | Material[]][] = [];
    const mats: Material[] = [];
    const soot = (m: Material, ps: Plane[], union: boolean, into: Material[]): Material => {
      if (m.blending === AdditiveBlending || (m as ShaderMaterial).isShaderMaterial || (m.transparent && !m.depthWrite)) return m;
      const k = owned(m.clone()) as MeshStandardMaterial;
      k.onBeforeCompile = (shader, rd) => m.onBeforeCompile.call(k, shader, rd);
      k.customProgramCacheKey = () => m.customProgramCacheKey();
      k.color?.multiplyScalar(0.82).lerp(RUIN_SOOT, 0.1);
      // On a phone or a tablet, no cut (PLAIN_WRECKS): the sooted copy draws with the building's own program.
      if (!PLAIN_WRECKS) Object.assign(k, { clippingPlanes: wreckPlanes(ps, !union), clipIntersection: !union, clipShadows: true, side: DoubleSide });
      keepable(k, m, union);
      into.push(k);
      return k;
    };
    v.model.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      saved.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => soot(m, planes, false, mats)) : soot(mesh.material, planes, false, mats);
    });
    // the piece broken off: a copy kept only past all three planes (the planes turned round, any one cuts), toppling outwards
    const chunk = PLAIN_WRECKS ? undefined : (() => {
    const lost = planes.map((q) => q.clone().negate());
    const chunkMats: Material[] = [];
    const inner = v.model.clone(true);
    v.model.matrixWorld.decompose(inner.position, inner.quaternion, inner.scale);
    let n0 = 0;
    inner.traverse((o) => {
      o.layers.set(0);
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.noAo = true;
      mesh.userData.noPick = true;
      // a clone's meshes come in the same order as the model's
      const orig = saved[n0++]?.[1] ?? mesh.material;
      if ([orig].flat().some((m) => m.blending === AdditiveBlending || (m as ShaderMaterial).isShaderMaterial || (m.transparent && !m.depthWrite))) return void (mesh.visible = false);
      mesh.material = Array.isArray(orig) ? orig.map((m) => soot(m, lost, true, chunkMats)) : soot(orig, lost, true, chunkMats);
    });
    const centre = new Vector3((cx + cornerX) / 2, (yAt + box.max.y) / 2, (cz + cornerZ) / 2);
    inner.position.sub(centre);
    const pivot = new Group();
    pivot.position.copy(centre);
    pivot.add(inner);
    this.scene.add(pivot);
    pivot.updateMatrixWorld(true);
    const inv = inner.matrixWorld.clone().invert();
    const local = lost.map((q) => q.clone().applyMatrix4(inv));
    return { pivot, inner, local, planes: lost, mats: chunkMats, from: centre.clone(), vel: out.clone().multiplyScalar(0.6 + 0.6 * rnd(8)).setY(0.4), spin: new Vector3(iz, 0, -ix).multiplyScalar(-(1.5 + 1.5 * rnd(9))), landed: -1, rest: ground + (box.max.y - yAt) * 0.15 };
    })();
    // stones heaped at the broken corner's foot, a little past it
    const size = (DEFS[v.type] as { size?: number }).size ?? 2;
    const count = Math.round(16 * size);
    const heap = new InstancedMesh(WRECK_STONE, WRECK_STONE_MAT, count);
    heap.castShadow = heap.receiveShadow = true;
    heap.userData.noPick = true;
    heap.userData.noAo = true;
    heap.frustumCulled = false;
    const k = Math.sqrt(size / 2);
    for (let i = 0; i < count; i++) {
      const a = rnd(20 + i) * 6.28, d = R * Math.sqrt(rnd(40 + i)) * 1.1;
      const p = new Vector3(cell.x + out.x * R * 0.6 + Math.cos(a) * d, 0, cell.z + out.z * R * 0.6 + Math.sin(a) * d);
      const sc = new Vector3(0.12 + 0.2 * rnd(60 + i), 0.08 + 0.12 * rnd(80 + i), 0.1 + 0.16 * rnd(100 + i)).multiplyScalar(k);
      p.y = ground + sc.y * 0.4 + h * 0.12 * Math.max(0, 1 - d / R) * rnd(120 + i);
      heap.setMatrixAt(i, RUIN_M.compose(p.sub(v.root.position), RUIN_Q.setFromEuler(RUIN_E.set(rnd(140 + i) * 0.6, rnd(160 + i) * 6.28, rnd(180 + i) * 0.6)), sc));
      heap.setColorAt(i, RUIN_C.setHex(RUIN_STONES[i % RUIN_STONES.length]));
    }
    heap.visible = false;
    v.root.add(heap);
    return { model: v.model, age: 0, saved, mats, chunk, heap, box, fire, foot };
  }

  /** Whole again (repaired, changed, destroyed or gone): its own materials back, its broken piece and stones taken off. */
  private unwreck(v: View): void {
    const w = v.wreck;
    if (!w) return;
    for (const [mesh, m] of w.saved) mesh.material = m;
    w.mats.forEach(letGo);
    if (w.chunk) (w.chunk.pivot.removeFromParent(), w.chunk.mats.forEach(letGo));
    w.heap.removeFromParent();
    w.heap.dispose();
    v.wreck = undefined;
  }

  /**
   * A building destroyed (fire B, the user 08/12: « ça ressemble pas vraiment à la 2D [...] un écroulement réaliste avec
   * juste le bâtiment qui plonge sous le sable, c'est pas du tout réaliste »), after the mock-up B-effondrement-realiste:
   * the building, darkened by the fire, is cut by clipping planes into four stumps of wall, each broken off at its own
   * height and slant, and sixteen chunks above them that judder, topple outwards and crash in dust; stones and charred
   * beams fall in a heap among the stumps, embers glowing red in it, on a scorched ground; it burns on with tall flames
   * (RUINS, effects.ts), the fire dying down, and the heap stays a long while, fading away only at the end.
   * Worked out a step at a time (each yield a place to stop for the frame, ruinStarts): a big building broken up in one
   * go held a frame 30 to 130 ms on a desktop (mesures 20/12); its pieces shown and the building hidden at the last step.
   */
  private *ruinBuild(v: View, id: number): Generator<boolean | void, Ruin, void> {
    this.unwreck(v);
    slapEnd(v.model); // a Branche felled as it slaps: broken as a plain shape, not a skinned one
    if (v.gridBeam) v.gridBeam.visible = false; // the Relais' beam: not over its rubble
    v.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model, !!RUIN_TUNE[v.type]?.round);
    if (box.isEmpty()) box.setFromCenterAndSize(v.root.position, new Vector3(1, 1, 1));
    const ground = v.root.position.y;
    const h = Math.max(0.5, box.max.y - ground);
    const size = (DEFS[v.type] as { size?: number }).size ?? 2;
    const camp = campOf((DEFS[v.type] as { faction?: string }).faction);
    // (its body's middle: what stands above its low slab and link, out towards its building)
    const body = new Box3();
    if (RUIN_TUNE[v.type]?.centre)
      v.model.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh || !o.visible) return;
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 2000))) {
          const p = RUIN_P.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (p.y > ground + h * 0.3) body.expandByPoint(p);
        }
      });
    const r: Ruin = { v, age: 0, h, size, camp: RUIN_TUNE[v.type]?.basalt ? 0 : camp, id, ground, at: body.isEmpty() ? v.root.position.clone() : body.getCenter(new Vector3()).setY(ground), pieces: [], mats: [], rubble: [], embers: new MeshBasicMaterial({ color: 0xff5a1a }), frames: [v.site?.footing, ...(v.site?.storeys ?? []), v.scaffold].filter((o): o is Object3D => !!o?.visible).map((o) => ({ o, y: o.position.y })) };
    // A copy of the building in world space, burnt (its colours kept, darker), cut by `planes`.
    const cut = (planes: Plane[], mats: Material[]): Object3D => {
      const c = v.model.clone(true);
      v.model.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      c.traverse((o) => {
        o.layers.set(0);
        if (!(o instanceof Mesh)) return;
        o.userData.noAo = true;
        o.userData.noPick = true;
        const burn = (m: Material): Material => {
          if (m.blending === AdditiveBlending || (m as ShaderMaterial).isShaderMaterial || (m.transparent && !m.depthWrite)) {
            o.visible = false;
            return m;
          }
          const k = m.clone() as MeshStandardMaterial;
          k.onBeforeCompile = (shader, rd) => m.onBeforeCompile.call(k, shader, rd);
          k.customProgramCacheKey = () => m.customProgramCacheKey();
          k.color?.multiplyScalar(0.72).lerp(RUIN_SOOT, 0.15);
          if (k.emissiveIntensity !== undefined) k.emissiveIntensity *= 0.1;
          Object.assign(k, { clippingPlanes: wreckPlanes(planes, false), clipShadows: true, side: DoubleSide });
          keepable(k, m, true);
          mats.push(k);
          r.mats.push(k);
          return k;
        };
        o.material = Array.isArray(o.material) ? o.material.map(burn) : burn(o.material);
      });
      return c;
    };
    const keep = (n: Vector3, at: Vector3) => new Plane(n.clone().normalize(), -n.clone().normalize().dot(at));
    const cx = MathUtils.lerp(box.min.x, box.max.x, 0.4 + Math.random() * 0.2);
    const cz = MathUtils.lerp(box.min.z, box.max.z, 0.4 + Math.random() * 0.2);
    const mid = box.getCenter(new Vector3());
    // On a phone or a tablet, neither stumps nor chunks (PLAIN_WRECKS): the building goes into its falling heap.
    for (let i = 0; i < (PLAIN_WRECKS ? 0 : 4); i++) {
      const [ix, iz] = [i & 1, i >> 1];
      const sides = [keep(new Vector3(ix ? 1 : -1, 0, 0), new Vector3(cx, 0, 0)), keep(new Vector3(0, 0, iz ? 1 : -1), new Vector3(0, 0, cz))];
      const x0 = ix ? cx : box.min.x, x1 = ix ? box.max.x : cx, z0 = iz ? cz : box.min.z, z1 = iz ? box.max.z : cz;
      const cell = new Vector3((x0 + x1) / 2, ground, (z0 + z1) / 2);
      // no wall left standing (the user 08/12: « qu'il ne reste aucun mur debout »): only its footing, in the heap
      const hk = 0.04 + Math.random() * 0.05;
      const a = Math.random() * 6.28;
      const n = new Vector3(Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35);
      const top = keep(n, cell.clone().setY(ground + h * hk));
      const stumpPlanes = [...sides, top];
      const stump = cut(stumpPlanes, []);
      this.scene.add(stump);
      r.pieces.push({ obj: stump, inner: stump, local: [], planes: stumpPlanes, mats: [], vel: null, spin: null, delay: 0, landed: -1, rest: 0 });
      // above it, four chunks: two bands, split in two by a wall at a slant
      const yMid = ground + h * (hk + (1 - hk) * (0.35 + Math.random() * 0.3));
      const b = Math.random() * 6.28;
      const split = new Vector3(Math.cos(b), 0, Math.sin(b));
      for (let j = 0; j < 4; j++) {
        const up = j >> 1, half = j & 1 ? 1 : -1;
        const planes = [...sides.map((q) => q.clone()), top.clone().negate(), keep(new Vector3(0, up ? 1 : -1, 0), new Vector3(0, yMid, 0)), keep(split.clone().multiplyScalar(half), cell)];
        const y0 = up ? yMid : ground + h * hk, y1 = up ? box.max.y : yMid;
        const centre = cell.clone().addScaledVector(split, half * Math.min(x1 - x0, z1 - z0) * 0.25).setY((y0 + y1) / 2);
        const mats: Material[] = [];
        const inner = cut(planes, mats);
        inner.position.sub(centre);
        const pivot = new Group();
        pivot.position.copy(centre);
        pivot.add(inner);
        this.scene.add(pivot);
        pivot.updateMatrixWorld(true);
        const inv = inner.matrixWorld.clone().invert();
        const local = planes.map((q) => q.clone().applyMatrix4(inv));
        const out = centre.clone().sub(mid).setY(0);
        if (out.lengthSq() < 1e-4) out.set(Math.cos(b), 0, Math.sin(b));
        out.normalize();
        const vel = out.clone().multiplyScalar(0.4 + Math.random() * 1.1).setY(Math.random() * 0.6);
        const spin = new Vector3(0, 1, 0).cross(out).multiplyScalar(-(1.2 + Math.random() * 2.2)).add(new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5));
        const delay = (up ? 0.2 : 0.4) + Math.random() * 0.35;
        r.pieces.push({ obj: pivot, inner, local, planes, mats, vel, spin, delay, landed: -1, rest: ground + (y1 - y0) * 0.2 });
      }
    }
    // The heap: stones and charred beams thrown down among the stumps and a little past them, embers glowing in it.
    // (over its extensions' empty platforms too, for those broken with it: tune.places)
    const spread = box.clone();
    if (RUIN_TUNE[v.type]?.places) for (const g of PLACE_MARKS.get(id) ?? []) if (g.visible) spread.expandByObject(g);
    const hub = spread.getCenter(new Vector3());
    const R = Math.max(spread.max.x - spread.min.x, spread.max.z - spread.min.z) / 2;
    const more = ((spread.max.x - spread.min.x) * (spread.max.z - spread.min.z)) / Math.max(0.01, (box.max.x - box.min.x) * (box.max.z - box.min.z));
    const heap = (geo: BufferGeometry, mat: Material, n: number, look: (s: Vector3, i: number) => number | null) => {
      const mesh = new InstancedMesh(geo, mat, n);
      mesh.castShadow = mesh.receiveShadow = !(mat instanceof MeshBasicMaterial);
      mesh.userData.noPick = true;
      mesh.userData.noAo = true;
      mesh.frustumCulled = false;
      const items: Ruin['rubble'][number]['items'] = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, d = R * Math.sqrt(Math.random()) * (Math.random() < 0.2 ? 1.25 : 0.95);
        const scale = new Vector3();
        const colour = look(scale, i);
        if (colour !== null) mesh.setColorAt(i, RUIN_C.setHex(colour));
        const lift = h * (mat instanceof MeshBasicMaterial ? 0.05 : 0.32) * Math.max(0, 1 - (d / R) ** 2) * Math.random();
        const rest = new Vector3(hub.x + Math.cos(a) * d, ground + lift + scale.y * 0.4, hub.z + Math.sin(a) * d);
        // a temple's come down where they lie, from low, not thrown up like a second blast (the user 18/12: « pas
        // d'explosion secondaire après l'effondrement »)
        const from = camp === 2 ? new Vector3(hub.x + Math.cos(a) * d * 0.9, ground + h * (0.1 + Math.random() * 0.25), hub.z + Math.sin(a) * d * 0.9) : new Vector3(hub.x + Math.cos(a) * d * 0.6, ground + h * (0.4 + Math.random() * 0.5), hub.z + Math.sin(a) * d * 0.6);
        const T = 0.4 + Math.random() * 0.35;
        const vel = rest.clone().sub(from).divideScalar(T).setY((rest.y - from.y) / T + 4.5 * T);
        items.push({ from, vel, t0: 0.3 + Math.random() * 1.4, T, rot: new Euler(Math.random() * 0.6, Math.random() * 6.28, Math.random() * 0.6), spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(10), scale });
        mesh.setMatrixAt(i, RUIN_M.makeScale(0, 0, 0));
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.scene.add(mesh);
      r.rubble.push({ mesh, items });
    };
    const basalt = RUIN_TUNE[v.type]?.basalt;
    const stones = basalt ? RUIN_BASALT : RUIN_STONES;
    const stone = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const wood = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    r.mats.push(stone, wood, r.embers);
    const k = Math.sqrt(size / 2);
    // broken stones of two shapes, splintered beams and glowing embers: shards, not cubes (render/blast.ts shard)
    yield;
    for (const j of [0, 1]) heap(shard(id + j), stone, Math.round(23 * size * Math.sqrt(more)), (s, i) => (s.set(0.16 + Math.random() * 0.22, 0.12 + Math.random() * 0.14, 0.14 + Math.random() * 0.18).multiplyScalar(k), stones[(i + j) % stones.length]));
    // the Artefacterie's rock: lengths of its own columns, no wood in it (539)
    if (basalt) heap(shard(id + 2, true, 6), stone, 22, (s, i) => (s.setScalar(0.24 + Math.random() * 0.08).setZ(0.4 + Math.random() * 0.75), stones[i % stones.length]));
    // (none of wood in an Isdaris heap: the user 20/12, « retirer les visuels de poutre de bois pour les Isdaris »)
    else if (camp !== 1) heap(shard(id + 2, true), wood, Math.round(7 * size), (s, i) => (s.set(0.08, 0.08, 0.6 + Math.random() * 0.7).multiplyScalar(k), i % 2 ? 0x2a1d14 : 0x3e2b1c));
    yield;
    heap(shard(id + 3), r.embers, Math.round(12 * size), (s) => (s.set(0.1 + Math.random() * 0.12, 0.06, 0.1 + Math.random() * 0.12).multiplyScalar(k), null));
    yield;
    // The building itself breaks up in the blasts (the user 18/12: « on voit vraiment le bâtiment se disloquer au moment
    // de l'explosion plutôt que descendre dans le sol. Ou alors le toit doit chuter mais les pans latéraux s'écarter »):
    // its meshes broken once, triangle by triangle, into a footing that stays and slices across its width, each in two,
    // that are thrown out, lie on the ground, then go one by one (the user 18/12: « il ne faut pas d'effet de
    // diminution des restes, ils doivent reposer sur le sol puis disparaître »); drawn with copies of its own materials,
    // darkened (no new shader program, no cut: PLAIN_WRECKS). A skinned or instanced part goes in the blast.
    const charred = new Map<Material, Material>();
    const char = (m: Material): Material => {
      if (m.blending === AdditiveBlending || (m as ShaderMaterial).isShaderMaterial || (m.transparent && !m.depthWrite)) return m;
      let c = charred.get(m);
      if (c) return c;
      c = owned(m.clone());
      c.onBeforeCompile = (shader, rd) => m.onBeforeCompile.call(c, shader, rd);
      c.customProgramCacheKey = () => m.customProgramCacheKey();
      charred.set(m, c);
      return c;
    };
    const cx0 = (box.min.x + box.max.x) / 2, cz0 = (box.min.z + box.max.z) / 2;
    const wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const faction = (DEFS[v.type] as { faction?: string }).faction;
    const tune = RUIN_TUNE[v.type] ?? {};
    // a tall tower at its corner, broken apart from the body, whose own height (`roof`) the bands are cut by
    const beside = tune.beside;
    const inTower = (x: number, z: number) => !!beside && Math.max(Math.abs(x - v.root.position.x - beside.x), Math.abs(z - v.root.position.z - beside.z)) < beside.half;
    const roof = beside ? beside.roof : h;
    const footAt = ground + roof * 0.12;
    const own: Mesh[] = [];
    v.model.updateMatrixWorld(true);
    // the Pod's docking arm and ports hang on its root, not its model: broken with it
    // and its extensions' empty platforms, round it, broken with it (module-places.ts), their glyphs gone in the blast
    const extra = [v.dock?.ports, v.dock?.arm, ...(tune.places ? (PLACE_MARKS.get(id) ?? []) : [])].filter((o): o is Object3D => !!o?.visible);
    for (const root of [v.model, ...extra]) {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const mesh = o as Mesh;
        // a skinned or instanced part goes in the blast (but a trunk on bones, broken as it stands)
        if (mesh.isMesh && o.visible && !o.userData.glyph && (!(mesh as SkinnedMesh).isSkinnedMesh || tune.skin) && !(mesh as InstancedMesh).isInstancedMesh) own.push(mesh);
      });
    }
    // Where it narrows, its top over it (a dome on its roof, a spire over its foot): the lowest height above which it is
    // less than three quarters of its width; none if it never does.
    let topAt = Infinity;
    // how far out its top goes from its middle, high up (an Isdaris spire's girth, over the small obelisks round it)
    let girth = 0;
    // (asked by the Humains and the Isdaris only: not worked out for the Furieux, a quarter of its breaking up)
    if (!tune.skin) {
      const pts: Vector3[] = [];
      for (const m of own) {
        const pos = m.geometry.getAttribute('position');
        const step = Math.max(1, Math.floor(pos.count / 3000));
        for (let i = 0; i < pos.count; i += step) {
          const p = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (!inTower(p.x, p.z)) pts.push(p);
        }
        yield;
      }
      // highest first, each with the bounds of all those down to it: the points above a height are a run from the
      // top, found by halving (it went through every point at every height: a phone's frame frozen by a big building)
      pts.sort((a, b) => b.y - a.y);
      yield;
      const n = pts.length, X0 = new Float64Array(n), X1 = new Float64Array(n), Z0 = new Float64Array(n), Z1 = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        X0[i] = Math.min(i ? X0[i - 1] : Infinity, p.x), X1[i] = Math.max(i ? X1[i - 1] : -Infinity, p.x);
        Z0[i] = Math.min(i ? Z0[i - 1] : Infinity, p.z), Z1[i] = Math.max(i ? Z1[i - 1] : -Infinity, p.z);
      }
      for (let y = footAt + roof * 0.1; y < ground + roof * 0.9 && topAt === Infinity; y += roof * 0.04) {
        let lo = 0, hi = n; // how many are above y
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (pts[m].y > y) lo = m + 1;
          else hi = m;
        }
        const k = lo - 1;
        if (Math.max(k < 0 ? -Infinity : X1[k] - X0[k], k < 0 ? -Infinity : Z1[k] - Z0[k]) < wide * 0.75) topAt = y;
      }
      for (const p of pts) if (p.y > ground + h * 0.45) girth = Math.max(girth, Math.hypot(p.x - cx0, p.z - cz0));
    }
    yield;
    // Cut across its width, in bands (the user 18/12, of the Obélisque: « plutôt la sectionner par la largeur »), over a
    // footing that stays, each broken round in sectors; each building its own way (the user 18/12: « on va se
    // concentrer par bâtiment »):
    // - a Humains building in small pieces, its dome, on its roof, tipping over whole onto the ground (« mettre l'accent
    //   plutôt sur la coupole qui bascule sur le sol »);
    // - an Isdaris spire in short slices, coming down on itself (« voir sa partie supérieure s'effondrer au lieu de le
    //   voir se diviser en grandes échardes »);
    // - a Dieux temple coming down rather than blown up, its columns teetering and leaning over, its lintels falling
    //   (« les linteaux s'effondrent, les colonnes vacillent et penchent »);
    // - the others in small pieces (« faire des bouts plus petits »).
    const bands: { to: number; n: number; role: Role }[] = [];
    const split = (from: number, to: number, k: number, n: number, role: Role) => {
      for (let i = 1; i <= k; i++) bands.push({ to: from + ((to - from) * i) / k, n, role });
    };
    const top = ground + h;
    // a site in its scaffolding: its hoist is no dome to tip over whole (its parts: hoistOf)
    const scaffolded = !!(v.stages ?? v.morph)?.scaffold;
    const narrow = topAt < Infinity && !scaffolded;
    // below which it stays, its footing
    let kept = footAt;
    // a tower, taller than wide (not an Isdaris one, broken its own way, nor one of those already settled), never split
    // along its height either (the user 18/12: « une tour ne se divise jamais verticalement »): cut once across about
    // its middle, its top tipping over whole and smashed on the ground, its foot coming down where it stands
    const tower = (h > wide * 1.3 || !!tune.tree) && !beside && !scaffolded && faction !== 'isdaris' && !SETTLED_RUINS.has(v.type);
    if (tower) split(footAt, top, 1, 6, FELL);
    else if (tune.slump) {
      split(footAt, ground + h * 0.3, 1, 10, BODY);
      split(ground + h * 0.3, top, 4, 1, SPIRE);
    } else if (tune.fine) split(footAt, top, 4, 10, BODY);
    else if (faction === 'dieux') {
      split(footAt, ground + h * 0.78, 1, 12, COLUMN);
      split(ground + h * 0.78, top, 1, 8, LINTEL);
    } else if (faction === 'humains' && narrow) {
      split(footAt, topAt, tune.spray ? 3 : 2, tune.spray ? 10 : 6, BODY);
      split(topAt, beside ? Infinity : top, 1, 1, DOME);
      if (beside) split(top, top, 1, 2, FELL); // its tower's two halves, taken by their place (cellOf)
    } else if (faction === 'isdaris' && (narrow || tune.narrow)) {
      // its socle broken up with the blast into rubble of its own size, no footing left (the user 18/12: « faire
      // exploser également le socle », « les gravats être à l'échelle du socle »); over it, its towers, never split along
      // their height (« l'obélisque ne se divise jamais verticalement. Ça n'arrive jamais pour une tour »): the great
      // one broken about its middle, its top half tipping over sideways and smashed on the ground, its foot coming down
      // where it stands (« il se divise éventuellement en son milieu et la partie supérieure chute en penchant sur le
      // côté et se pulvérise sur le sol »); the small ones at its corners each falling whole, each its own way and time
      // (« des directions non parallèles et ne pas chuter en même temps »), smashed on the ground too
      split(ground - 1, ground + h * 0.05, 1, 8, BODY);
      kept = -Infinity;
      split(ground + h * 0.05, top, 1, 6, FELL);
    } else split(footAt, top, tune.spray ? 4 : 3, tune.spray ? 8 : 4, BODY);
    bands[bands.length - 1].to = Infinity;
    // (a trunk on bones cut once for all, sliceSteps: its leaves cut the same way)
    const turn = tune.skin ? 0 : Math.random() * 6.28;
    const sideOf = (b: number) => turn + b * 1.9;
    const first: number[] = [];
    const roleOf: Role[] = [BODY];
    const bandOf: number[] = [-1];
    bands.forEach((B, b) => {
      first.push(roleOf.length);
      for (let i = 0; i < B.n; i++) roleOf.push(B.role), bandOf.push(b);
    });
    // the extensions' platforms in pieces of their own, all blown to dust with the blast, the heap's stones over them
    const pads = new Set<Mesh>();
    if (tune.places) for (const g of PLACE_MARKS.get(id) ?? []) g.traverse((o) => (o as Mesh).isMesh && pads.add(o as Mesh));
    const padFrom = roleOf.length;
    if (pads.size) for (let i = 0; i < 12; i++) roleOf.push(BODY), bandOf.push(0);
    // a site's hoist in parts of its own, the wheel's rim in three, its spokes in two, its frame in four, its load
    const hoistFrom = roleOf.length;
    if (scaffolded) for (let i = 0; i < HOIST_CELLS; i++) roleOf.push(BODY), bandOf.push(bands.length - 1);
    const N = roleOf.length;
    // the great obelisk, all within its girth, in two about its middle; the corners' small ones each in a quarter round
    // its corner
    const corner = Math.atan2(box.max.z - cz0, box.max.x - cx0);
    const breakAt = ground + h * 0.05 + h * 0.95 * (0.4 + 0.2 * Math.random());
    // (a scaffolding's long posts in two there too, at the seam of its bands)
    const cutY = scaffolded ? bands[(bands.length >> 1) - 1].to : bands.some((B) => B.role === FELL) ? breakAt : Infinity;
    const cellOf = (x: number, y: number, z: number) => {
      if (y < kept) return 0;
      if (bands[bands.length - 1].role === FELL && inTower(x, z)) return first[bands.length - 1] + (y < breakAt ? 0 : 1);
      const b = bands.findIndex((B) => y < B.to);
      if (bands[b].role === FELL) {
        if (tower) return first[b] + (y < breakAt ? 0 : 1);
        if (y > ground + h * 0.45 || Math.hypot(x - cx0, z - cz0) < Math.max(girth * 1.15, wide * 0.25)) return first[b] + (y < breakAt ? 0 : 1);
        const q = (((Math.atan2(z - cz0, x - cx0) - corner + Math.PI / 4) % 6.2832) + 6.2832) % 6.2832;
        return first[b] + 2 + Math.min(3, Math.floor(q / (Math.PI / 2)));
      }
      const n = bands[b].n;
      const a = (((Math.atan2(z - cz0, x - cx0) - sideOf(b)) % 6.2832) + 6.2832) % 6.2832;
      return first[b] + Math.min(n - 1, Math.floor((a / 6.2832) * n));
    };
    const padOf = (x: number, _y: number, z: number) => padFrom + Math.min(11, Math.floor(((((Math.atan2(z - cz0, x - cx0) % 6.2832) + 6.2832) % 6.2832) / 6.2832) * 12));
    const cellsOf = (mesh: Mesh) => (pads.has(mesh) ? padOf : (scaffolded && hoistOf(mesh, hoistFrom)) || cellOf);
    // (`held`: on bones, some of each piece's points as they hold them, x, y, z in a row in the mesh's own frame)
    const parts: { mesh: Mesh; geos: (BufferGeometry | null)[]; held?: Float32Array[] }[] = [];
    for (const mesh of own) {
      if ((mesh as SkinnedMesh).isSkinnedMesh) {
        const { geos, picks } = yield* sliceSteps(mesh.geometry, mesh.matrixWorld, cellOf, N);
        const held: Float32Array[] = [];
        for (const ids of picks) {
          held.push(heldPoints(mesh as SkinnedMesh, ids));
          yield;
        }
        parts.push({ mesh, geos, held });
      } else parts.push({ mesh, geos: yield* breakUpSteps(mesh.geometry, mesh.matrixWorld, cellsOf(mesh), N, cutY) });
      yield;
    }
    const pieces: NonNullable<Ruin['fall']>['pieces'] = [];
    // Each its own way, as in StarCraft II (the user 18/12: « des projections très loin, des parties vaporisées, d'autres
    // qui chutent au sol... c'est cette variété qui fait que l'animation "marche" »): one or two thrown far, tumbling, a
    // third blown to dust in the blast, the others falling near. A Humains building's are all small, none thrown far,
    // crumbling away soon after they land (« les gros morceaux doivent s'effriter beaucoup plus vite »).
    const crumbly = faction === 'humains';
    // nor any of an Isdaris building's thrown far, as long splinters
    const near = (crumbly && !tune.spray) || !!tune.fine;
    const still = !!tune.still || (faction === 'isdaris' && !SETTLED_RUINS.has(v.type));
    // an Isdaris socle broken up at once with the blast, never coming apart after it (the user 18/12: « le socle se
    // disloque étrangement et pas en même temps que l'explosion »)
    const atOnce = faction === 'isdaris';
    // thrown far, only small pieces, the big ones staying near (the user 18/12, of the Pod: « les projectiles lointains
    // doivent être petits. Les gros restent proches »)
    const extent: number[] = [];
    for (let c = 0; c < N; c++) {
      const k = new Box3();
      for (const { mesh, geos, held } of parts) {
        const g = geos[c];
        if (!g) continue;
        if (held) {
          k.union(boxOf(held[c], mesh.matrixWorld, new Box3()));
          continue;
        }
        g.computeBoundingBox();
        // (its sphere too, or the renderer works them all out in the one frame the pieces show: 40 ms of a phone's)
        g.computeBoundingSphere();
        k.union(g.boundingBox!);
        yield;
      }
      extent.push(k.isEmpty() ? 0 : k.getSize(new Vector3()).length());
    }
    const loose = roleOf.map((q, c) => (c && c < hoistFrom && q === BODY && extent[c] > 0 ? c : 0)).filter((c) => c).sort((a, b) => extent[a] - extent[b]);
    // (the Isdaris ones too, but for the obelisk already settled)
    const big = new Set(near || (atOnce && SETTLED_RUINS.has(v.type)) ? [] : loose.slice(Math.ceil(loose.length / 2)));
    const fates = new Map<number, Fate>();
    // (smaller pieces of glass only: the big ones blown to dust in the blast)
    loose.forEach((c, i) => fates.set(c, c >= padFrom ? VAPOUR : tune.fine ? (i >= loose.length / 2 ? VAPOUR : DROP) : atOnce ? (Math.random() < 0.25 ? VAPOUR : DROP) : near ? (Math.random() < 0.4 ? VAPOUR : DROP) : !tune.slump && i < (tune.spray ? Math.max(2, Math.ceil(loose.length / 4)) : loose.length > 6 ? 2 : 1) && (!tune.spray || extent[c] < 0.5 * extent[loose[loose.length >> 1]]) ? FAR : i % 3 === 0 ? VAPOUR : DROP));
    // the small obelisks' turns aside and starts, one each, shuffled
    const aside = [0.5, -0.7, 0.8, -0.4].sort(() => Math.random() - 0.5);
    const when = [0.05, 0.35, 0.65, 0.95].sort(() => Math.random() - 0.5);
    for (let c = 0; c < N; c++) {
      const meshes: Mesh[] = [];
      const bound = new Box3();
      const corners: number[] = [];
      let onBones = false;
      for (const { mesh, geos, held } of parts) {
        const g = geos[c];
        if (!g) continue;
        const mat = Array.isArray(mesh.material) ? mesh.material.map(char) : char(mesh.material);
        const m = held ? heldPiece(mesh as SkinnedMesh, g, mat, held[c]) : new Mesh(g, mat);
        m.castShadow = mesh.castShadow;
        m.receiveShadow = mesh.receiveShadow;
        m.userData.noPick = m.userData.noAo = true;
        if (held) {
          onBones = true;
          bound.union(boxOf(held[c], mesh.matrixWorld, new Box3()));
          for (let i = 0; i < held[c].length; i += 3) corners.push(...RUIN_P.fromArray(held[c], i).applyMatrix4(mesh.matrixWorld).toArray());
        } else {
          bound.union(g.boundingBox!);
          const pos = g.getAttribute('position');
          const step = Math.max(1, Math.floor(pos.count / 300));
          for (let i = 0; i < pos.count; i += step) corners.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        }
        meshes.push(m);
      }
      if (!meshes.length) continue;
      const mid3 = bound.getCenter(new Vector3());
      for (let i = 0; i < corners.length; i += 3) (corners[i] -= mid3.x), (corners[i + 1] -= mid3.y), (corners[i + 2] -= mid3.z);
      const b = bandOf[c];
      const role = roleOf[c];
      const fb = first[first.length - 1];
      // the great obelisk's foot, its top half, then the small ones at the corners
      const foot = role === FELL && c === fb;
      const middle = role === FELL && c === fb + 1;
      const hoist = c >= hoistFrom;
      const fate: Fate = !c || hoist ? DROP : foot ? PANCAKE : role === FELL ? TIMBER : role === DOME || role === COLUMN ? TOPPLE : role === SPIRE ? PANCAKE : role === LINTEL ? DROP : fates.get(c)!;
      const out = mid3.clone().sub(box.getCenter(new Vector3())).setY(0);
      if (out.lengthSq() < 1e-3) out.set(Math.cos(sideOf(b)), 0, Math.sin(sideOf(b)));
      // the dome comes down on the side seen from the game's camera, never hidden behind the building
      // the great obelisk falls across the camera's view, to be seen leaning over in profile, never coming end on at it
      if (role === DOME) out.set(Math.sin(CAMERA_YAW), 0, Math.cos(CAMERA_YAW)).applyAxisAngle(UP, (Math.random() - 0.5) * 2);
      if (middle && !beside) out.set(Math.sin(CAMERA_YAW), 0, Math.cos(CAMERA_YAW)).applyAxisAngle(UP, (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2 + (Math.random() - 0.5) * 0.5);
      // the small ones at the corners outwards, each turned aside its own way, never two the same
      else if (role === FELL && !foot && !middle) out.applyAxisAngle(UP, aside[c - fb - 2] + (Math.random() - 0.5) * 0.2);
      out.normalize();
      // it comes down lying as low as it can: of a few tilts outwards, round its side, the one that leaves it least high (a
      // spire's section on its side, a flat slab nearly flat, a column lying down); never stood on its edge (the user
      // 18/12: « certains bouts de l'obélisque restent suspendus en l'air »). To its own vertices, a few hundred of them:
      // its box, square on the world's axes, would lie about an arc at a slant.
      const axis = new Vector3();
      let tip = 0, least = Infinity;
      const ahead = out.clone();
      // (an obelisk keeps the way it was given to fall)
      // (a shard of glass edge on to its way out turned flat across it)
      for (const swing of role === FELL ? [0] : tune.fine ? [0, -0.5, 0.5, -1, 1, -1.57, 1.57] : [0, -0.5, 0.5, -1, 1]) {
        const side = ahead.clone().applyAxisAngle(UP, swing);
        const turnOn = new Vector3(0, 1, 0).cross(side).normalize();
        for (const a of tune.fine ? [0.12, 0.3, 0.6, 0.9, 1.2, 1.45, 1.6, 1.9, 2.2, 2.6] : [0.12, 0.3, 1.2, 1.45, 1.6]) {
          // the height of each turned vertex: the turn's row for y, three products a vertex (a quaternion applied to
          // each froze a phone's frame on a big building)
          const high = heightTurned(corners, RUIN_M.makeRotationFromQuaternion(RUIN_Q.setFromAxisAngle(turnOn, a)).elements);
          // a little lower only is not worth turning it aside
          if (high < least * 0.95) (least = high), (tip = a), axis.copy(turnOn), out.copy(side);
        }
      }
      tip += 0.1 * Math.random();
      // a piece turns on its outer foot as it falls, and lies on that side
      let reach = 0;
      for (const x of [bound.min.x, bound.max.x]) for (const z of [bound.min.z, bound.max.z]) reach = Math.max(reach, (x - mid3.x) * out.x + (z - mid3.z) * out.z);
      const pivot = c && fate !== PANCAKE ? new Vector3(mid3.x, bound.min.y, mid3.z).addScaledVector(out, reach) : mid3.clone();
      const obj = new Group();
      obj.position.copy(pivot);
      for (const m of meshes) {
        if (onBones && (m as SkinnedMesh).isSkinnedMesh) m.matrix.premultiply(RUIN_M.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
        else m.position.sub(pivot);
        obj.add(m);
      }
      obj.userData.noPick = true;
      // (shown with the others at the last step, the building still standing till then)
      obj.visible = false;
      this.scene.add(obj);
      const dir = out.clone().applyAxisAngle(UP, (Math.random() - 0.5) * 0.9);
      const s = Math.sqrt(size);
      // thrown out round its side, the higher the further; thrown far, high and fast; a dome or a column pushed off its
      // seat; a lintel or a slice of a spire just let go
      const vel =
        role === LINTEL || role === SPIRE ? new Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)
        : role === COLUMN ? dir.multiplyScalar(0.15 + 0.15 * Math.random())
        : fate === FAR ? dir.multiplyScalar(s * (2.6 + 1.2 * Math.random()) * (tune.spray ? 0.75 : 1)).setY(4.5 + 1.5 * Math.random())
        // a big piece let go as dust kept near too, like any big one (the buildings already settled left as they are)
        : fate === VAPOUR ? dir.multiplyScalar(s * (1.6 + 1 * Math.random()) * (big.has(c) && !SETTLED_RUINS.has(v.type) ? 0.35 : 1)).setY(1.5 + 1.5 * Math.random())
        : fate === TOPPLE ? dir.multiplyScalar(0.5 + 0.4 * Math.random())
        : fate === TIMBER ? new Vector3()
        : dir.multiplyScalar(s * (0.9 + 0.9 * Math.random()) * (1 + 0.25 * Math.max(b, 0)) * (big.has(c) ? (tune.spray ? 0.15 : tune.slump ? 0.3 : 0.5) : tune.spray ? 0.5 : 1)).setY(0.6 + 1.2 * Math.random());
      if (foot && still) vel.set(0, 0, 0);
      if (hoist) vel.set(0, 0.4 * Math.random(), 0);
      if (role === BODY && (tune.inPlace || tune.fine)) vel.multiply(tune.inPlace ? new Vector3(0.12, 0.3, 0.12) : new Vector3(0.5, 1, 0.5));
      const drop = Math.max(0.2, pivot.y - ground);
      const flight = (vel.y + Math.sqrt(vel.y * vel.y + 2 * RUIN_G * drop)) / RUIN_G;
      // the dome pushed off its roof far enough to come down on the ground beside it, where it is seen
      if (role === DOME) {
        const edge = (Math.abs(out.x) * (box.max.x - box.min.x) + Math.abs(out.z) * (box.max.z - box.min.z)) / 2;
        const from = (pivot.x - cx0) * out.x + (pivot.z - cz0) * out.z;
        vel.copy(out).multiplyScalar(Math.max(0.5, (edge - from + 0.3) / flight));
      }
      // a site's hoist comes down at its foot, on the side it is nearest to; no other big piece goes far either (the user
      // 18/12: « les projectiles lointains doivent être petits. Les gros restent proches »)
      if (hoist) landBeside(pivot, box, HOIST_NEAR - extent[c] / 2, flight, vel);
      else if (c && scaffolded && extent[c] > HOIST_QUARTER) keepNear(pivot, box, HOIST_NEAR - extent[c] / 2, flight, vel);
      // the dome first teeters on its roof; the columns rock a while, one after the other, then lean over; the lintels
      // fall as they go; the spire comes down all at once, each slice crumbling as it reaches the foot
      const delay = !c ? 0 : tune.tree && (middle || foot) ? 0.3 + 0.1 * Math.random() : role === DOME ? 0.15 : role === COLUMN ? 0.05 + 0.3 * Math.random() : role === LINTEL ? 0.35 + 0.4 * Math.random() : role === SPIRE ? 0.8 : middle ? 0.2 : foot ? 0.55 : role === FELL ? when[c - fb - 2] + 0.1 * Math.random() : atOnce ? 0.02 : 0.08 + 0.05 * (bands.length - 1 - b) + 0.08 * Math.random();
      pieces.push({
        obj, kind: c ? 1 : 0, fate, axis, delay, landed: -1, vel, flight, tip,
        turn: fate === FAR ? tip + Math.PI * 2 : tip,
        yaw: fate === FAR ? (Math.random() - 0.5) * 3 : 0,
        teeter: role === DOME ? 0.35 : role === COLUMN ? 0.4 + 0.5 * Math.random() : 0,
        // an obelisk pushed over by the blast, a little, then falling under its own weight
        ang: 0, spin: middle ? 0.3 : 0.5, len: Math.max(0.3, bound.max.y - bound.min.y), y0: pivot.y,
        // blown to dust in the blast; a slice of the spire crumbled on reaching the foot
        // the great obelisk's foot crumbled once it has come down a little
        burst: role === DOME && tune.dome ? delay + 0.6 : foot ? delay + Math.sqrt((0.8 * (bound.max.y - bound.min.y)) / RUIN_CRUSH) : fate === VAPOUR ? delay + (atOnce ? 0.04 + 0.06 * Math.random() : 0.12 + 0.25 * Math.random()) : fate === PANCAKE ? delay + Math.sqrt((2 * Math.max(0, bound.min.y - footAt)) / RUIN_CRUSH) : 99,
        // how long it lies there once down: a Humains building's crumbling away at once, its dome to the last
        // the dome's globe gone soon (the user 18/12: « faire disparaître le globe tôt »), and what was thrown far (« faire
        // disparaître les gros bouts qui vont loin plus vite »)
        lie: role === DOME || hoist ? 0.7 + 0.4 * Math.random() : fate === TIMBER ? 0.6 + 0.8 * Math.random() : fate === FAR ? 0.4 + 0.4 * Math.random() : crumbly ? 0.15 + 0.35 * Math.random() : 0.7 + 1.6 * Math.random(),
        // the dust it goes in: none at the very end of a Humains building (« pas besoin d'un nuage à la fin lors de la
        // disparition des derniers restes »)
        dust: crumbly ? (c && role !== DOME ? 0.35 : 0) : 0.5,
        gone: !c ? 3.4 + 0.8 * Math.random() : 99,
        bits: tune.debris ? 7 : 3,
        // a tree lying burnt on its side a while before it goes, falling slower
        lies: !!tune.tree && middle,
        // the smallest thrown far lying as they come down, never popping up as they turn to lie
        flat: !!tune.spray && fate === FAR,
        g: tune.tree ? 0.35 : 1,
        points: onBones ? corners.map((x, i) => x + mid3.getComponent(i % 3) - pivot.getComponent(i % 3)) : undefined,
      });
      yield;
    }
    // (true: in a frame of its own if this one has worked already, their first drawing costing a phone 10 ms by itself)
    yield true;
    for (const p of pieces) p.obj.visible = true;
    for (const o of extra) o.visible = false;
    v.model.visible = false;
    r.fall = { foot: box.clone().expandByScalar(-0.15), soft: faction === 'z' || faction === 'dieux', pieces, soot: tune.tree ? 0.9 : 0.62, charred: [...charred.values()], colours: [...charred.values()].map((m) => [m as MeshStandardMaterial, (m as MeshStandardMaterial).color?.clone(), (m as MeshStandardMaterial).emissiveIntensity]) };
    return r;
  }

  /**
   * A destroyed building breaking up (ruinBuild): each piece its own way, thrown far tumbling, blown to dust in the
   * blast, falling near, its roof sinking into it or its eminence tipping over; each landed one crashing in dust and
   * lying on the ground, then gone one by one in a puff of dust; the whole blackening by the fire.
   */
  private collapse(r: Ruin, f: NonNullable<Ruin['fall']>, dt: number): void {
    const t = r.age;
    for (const p of f.pieces) {
      const o = p.obj;
      if (!o.visible) continue;
      // gone in a puff of dust, one after the other, before the smoke clears (the user 18/12: « disparaître rapidement,
      // mais pas tous en même temps, avant que les fumées ne se dissipent »): never shrunk nor sunk into the ground
      if (t >= p.gone) {
        o.visible = false;
        // no dust at the very end (the user 18/12: « pas de petit nuage gris final »)
        if (p.dust && t < 3) CRASHES.push({ at: o.position.clone().setY(heightAt(this.map, o.position.x, o.position.z)), size: r.size * p.dust, soft: f.soft });
        continue;
      }
      const s = t - p.delay;
      if (!p.kind || s <= 0 || p.landed >= 0) continue;
      // blown to dust in the blast, or a slice of a spire crumbled on reaching its foot
      if (t >= p.burst) {
        o.visible = false;
        CRASHES.push({ at: o.position.clone(), size: r.size * (p.fate === PANCAKE ? 0.4 : 0.45), soft: f.soft });
        continue;
      }
      // an obelisk falling over as it would: turning on its foot quicker and quicker under its own weight (as a rod
      // does: 3g/2L sin θ), its foot going down with the socle broken under it; lying on the ground when down
      if (p.fate === TIMBER) {
        p.spin += ((1.5 * RUIN_G * p.g) / p.len) * Math.sin(p.ang + 0.06) * dt;
        p.ang = Math.min(p.tip, p.ang + p.spin * dt);
        o.quaternion.setFromAxisAngle(p.axis, p.ang);
        // its foot never held up in the air once what was under it is gone: coming down at least as fast as it falls
        // (the user 18/12: « le bout d'obélisque tombe sur le sol et ne disparaisse pas en étant en l'air »)
        o.position.y = Math.max(r.ground, Math.min(p.y0 - (p.y0 - r.ground) * (p.ang / p.tip), p.y0 - 0.5 * RUIN_G * p.g * s * s));
        if (p.ang < p.tip) continue;
        o.updateMatrixWorld(true);
        const k = lyingBox(p);
        const floor = Math.min(...[[k.min.x, k.min.z], [k.min.x, k.max.z], [k.max.x, k.min.z], [k.max.x, k.max.z], [(k.min.x + k.max.x) / 2, (k.min.z + k.max.z) / 2]].map(([x, z]) => heightAt(this.map, x, z)));
        if (p.lies) {
          p.landed = t;
          p.gone = t + 1.2;
          CRASHES.push({ at: k.getCenter(new Vector3()).setY(floor), size: r.size * 0.5, soft: f.soft });
          continue;
        }
        // smashed on the ground, all along it (the user 18/12: « se pulvérise sur le sol »)
        o.visible = false;
        const along = k.getSize(RUIN_P);
        const wideX = along.x > along.z;
        for (let i = 0; i < p.bits; i++) {
          const f = 0.35 * ((2 * i) / (p.bits - 1) - 1);
          CRASHES.push({ at: k.getCenter(new Vector3()).add(new Vector3(wideX ? along.x * f : 0, 0, wideX ? 0 : along.z * f)).setY(floor), size: r.size * 0.5 });
        }
        continue;
      }
      // a spire coming down on itself, its slices going askew as they fall
      if (p.fate === PANCAKE) {
        p.vel.y -= RUIN_CRUSH * dt;
        o.position.addScaledVector(p.vel, dt);
        o.quaternion.setFromAxisAngle(p.axis, 0.35 * s * s);
        continue;
      }
      // a dome or a column teetering on its seat, then falling, tipping over quicker and quicker
      const teeter = p.teeter;
      if (s > teeter) {
        p.vel.y -= RUIN_G * dt;
        o.position.addScaledVector(p.vel, dt);
      }
      // thrown far: tumbling over once and turning; falling near: tipping over as it goes
      const angle = (k: number) =>
        p.fate === FAR ? o.quaternion.setFromAxisAngle(p.axis, p.turn * k).premultiply(RUIN_Q.setFromAxisAngle(UP, p.yaw * s))
        : p.fate === TOPPLE ? o.quaternion.setFromAxisAngle(p.axis, p.tip * k * k + (s < teeter ? 0.05 * Math.sin(s * 17) : 0))
        : o.quaternion.setFromAxisAngle(p.axis, k >= 1 ? p.tip : Math.min(p.tip, 3 * s * s));
      angle(Math.min(1, s / (p.flight + teeter)));
      o.updateMatrixWorld(true);
      RUIN_BOX.setFromObject(o);
      // the ground where it comes down, not under the building: the lowest under the whole piece, so that a long piece
      // over a dip lies down into it, never held up at one end
      const b = RUIN_BOX;
      const floor = Math.min(...[[b.min.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2]].map(([x, z]) => heightAt(this.map, x, z)));
      if (RUIN_BOX.min.y > floor || p.vel.y > 0 || s <= teeter) continue;
      // come down on the building itself: smashed there, never left standing on it
      if (p.teeter < 0.3 && f.foot.containsPoint(RUIN_BOX.getCenter(RUIN_P).setY(f.foot.min.y + 0.01))) {
        o.visible = false;
        CRASHES.push({ at: o.position.clone().setY(floor), size: r.size * 0.5, soft: f.soft });
        continue;
      }
      // landed: lying at its tilt, its lowest point on the ground (to the vertex: never in the air); thrown far, or a
      // dome, it lies there to the last
      if (!p.flat) angle(1);
      o.updateMatrixWorld(true);
      o.position.y += floor - lyingBox(p).min.y;
      p.landed = t;
      p.gone = p.lie < 0 ? 3.7 + 0.4 * Math.random() : Math.min(4.2, t + p.lie);
      CRASHES.push({ at: o.position.clone().setY(floor), size: r.size * 0.6, soft: f.soft });
    }
    // blackened by the fire
    const burn = MathUtils.smoothstep(t, 0, 1.2);
    for (const [mat, colour, glow] of f.colours) {
      if (colour) mat.color.copy(colour).multiplyScalar(1 - f.soot * burn).lerp(RUIN_SOOT, 0.25 * burn);
      if (glow !== undefined) mat.emissiveIntensity = glow * (1 - 0.9 * burn);
    }
  }

  /** Its pieces taken off: the building's own model, untouched, for its view to be used again. */
  private unfall(v: View, f: NonNullable<Ruin['fall']>): void {
    for (const o of [v.dock?.ports, v.dock?.arm]) if (o) o.visible = true;
    for (const p of f.pieces) {
      p.obj.removeFromParent();
      p.obj.traverse((o) => (o as Mesh).isMesh && !(o as SkinnedMesh).isSkinnedMesh && !(o as InstancedMesh).isInstancedMesh && (o as Mesh).geometry.dispose());
    }
    f.charred.forEach(letGo);
  }

  /**
   * The destroyed buildings waiting to break up, worked out a step at a time (ruinBuild) while the frame has time left
   * (RUIN_BUDGET_MS), one step at least; more once one has waited longer than RUIN_WAIT_S (the user 19/12, option B:
   * « étaler la découpe sur plusieurs images »): twice that when others wait behind it, a third more for one alone.
   * One building alone breaks up within a frame or two of its death on a computer, some thirty on a slow phone.
   */
  private ruinStarts(dt: number): void {
    const q = this.ruinQueue;
    if (!q.length) return;
    // a frame's wait counted no longer than a 30th of a second: one held up long (a slow phone breaking a building)
    // must not use up the others' wait
    const step = Math.min(Math.max(dt, 1 / 120), 1 / 30);
    for (const w of q) w.wait += step;
    // (the Furieux alone: half, its breaking up being short and its own frames a phone's heaviest)
    const light = q.length === 1 && !!RUIN_TUNE[q[0].v.type]?.skin;
    const budget = light ? RUIN_BUDGET_MS / 2 : q[0].wait > RUIN_WAIT_S ? RUIN_BUDGET_MS * (q.length > 1 ? 2 : 4 / 3) : RUIN_BUDGET_MS;
    const t0 = performance.now();
    do {
      const w = q[0];
      w.build ??= this.ruinBuild(w.v, w.id);
      const r = w.build.next();
      if (r.done) {
        q.shift();
        this.ruins.push(r.value);
      } else if (r.value && performance.now() - t0 > 1) break;
    } while (q.length && performance.now() - t0 < budget);
  }

  /** One frame of a destroyed building (ruinBuild). */
  private ruinStep(r: Ruin, dt: number): boolean {
    r.age += dt;
    const S = MathUtils.smootherstep;
    // shorter (the user 08/12: « une animation d'effondrement total plus courte lors de la mort du bâtiment »): down and
    // burnt out in some 5 s, its heap greying to ashes, then gone quickly
    const heat = 1 - MathUtils.smoothstep(r.age, 2.5, 4.8);
    const fade = 1 - S(r.age, RUIN_S - 2, RUIN_S);
    const down = 1 - S(r.age, 0.3, 1.8);
    for (const f of r.frames) {
      f.o.visible = down > 0;
      f.o.scale.y = Math.max(down, 0.001);
      f.o.position.y = f.y * down;
    }
    if (r.fall) this.collapse(r, r.fall, dt);
    r.base ??= r.mats.map((m) => (m as MeshStandardMaterial).color?.clone());
    r.mats.forEach((m, i) => r.base![i] && (m as MeshStandardMaterial).color.copy(r.base![i]!).lerp(RUIN_ASH, 0.6 * (1 - heat)));
    for (const p of r.pieces) {
      if (!p.vel) continue;
      const o = p.obj;
      if (o.parent && r.age < p.delay) {
        // the judder before it goes
        o.position.x += Math.sin(r.age * 80 + p.delay * 9) * 0.004;
      } else if (o.parent && p.landed < 0) {
        p.vel.y -= 9 * dt;
        o.position.addScaledVector(p.vel, dt);
        o.rotation.x += p.spin!.x * dt;
        o.rotation.y += p.spin!.y * dt;
        o.rotation.z += p.spin!.z * dt;
        if (o.position.y <= p.rest && p.vel.y < 0) {
          p.landed = r.age;
          CRASHES.push({ at: o.position.clone().setY(r.ground), size: r.size });
        }
      } else if (o.parent) {
        // broken up where it fell, gone in its dust
        o.position.y -= dt * 0.4;
        const a = 1 - S(r.age - p.landed, 0, 0.45);
        for (const m of p.mats) Object.assign(m, { transparent: true, opacity: a });
        if (a <= 0) {
          o.removeFromParent();
          p.mats.forEach(letGo);
        }
      }
      if (o.parent) {
        p.inner.updateMatrixWorld(true);
        p.local.forEach((q, i) => p.planes[i].copy(q).applyMatrix4(p.inner.matrixWorld));
      }
    }
    for (const { mesh, items } of r.rubble) {
      if (r.age > 2.6) continue;
      items.forEach((it, i) => {
        const t = Math.min(it.T, r.age - it.t0);
        if (t < 0) return;
        RUIN_P.copy(it.from).addScaledVector(it.vel, t);
        RUIN_P.y -= 4.5 * t * t;
        RUIN_E.set(it.rot.x + it.spin.x * (it.T - t), it.rot.y + it.spin.y * (it.T - t), it.rot.z + it.spin.z * (it.T - t));
        mesh.setMatrixAt(i, RUIN_M.compose(RUIN_P, RUIN_Q.setFromEuler(RUIN_E), it.scale));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    r.embers.color.setHex(HEAP_EMBERS[r.camp]).multiplyScalar((0.25 + 0.75 * heat) * (0.85 + 0.15 * Math.sin(r.age * 7 + r.id)));
    if (fade < 1) for (const m of r.mats) Object.assign(m, { transparent: true, opacity: fade });
    // a Humains building's fire lower and out sooner (the user 20/12, point 392: « diminuer l'intensité des flammes après
    // la destruction des bâtiments humains, et leur durée »)
    const humains = (DEFS[r.v.type] as { faction?: string }).faction === 'humains';
    RUINS.push({ at: r.at.clone().setY(r.ground + 0.1), size: r.size, h: r.h, heat: humains ? HUMAN_RUIN_FIRE * (1 - MathUtils.smoothstep(r.age, 0.9, 2)) : heat, fall: r.age === dt ? 1 : 0, camp: r.camp, seed: r.id, chain: (DEFS[r.v.type] as { faction?: string }).faction !== 'z', blaze: RUIN_TUNE[r.v.type]?.tree ? 2.4 : 1, boom: RUIN_TUNE[r.v.type]?.boom ?? 1, early: !!RUIN_TUNE[r.v.type]?.early, fling: !!RUIN_TUNE[r.v.type]?.fling });
    if (r.age < RUIN_S) return true;
    for (const p of r.pieces) p.obj.removeFromParent();
    for (const { mesh } of r.rubble) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    if (r.fall) this.unfall(r.v, r.fall);
    r.mats.forEach(letGo);
    r.v.model.visible = true;
    this.scene.remove(r.v.root);
    this.release(r.v);
    return false;
  }

  sync(world: World, alpha: number, selected: ReadonlySet<number>, player: number, sees: (e: Entity) => boolean, seenAt: (x: number, y: number) => boolean): void {
    tickAlpha = alpha;
    for (const v of this.parked) v.root.visible = true;
    this.parked = [];
    skinClock.frame++;
    this.crowd = this.crowdNext;
    this.crowdNext = 0;
    const now = performance.now();
    veinTime.value = now / 1000;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.grass.update(now / 1000);
    this.glow.begin();
    this.runes = world.players[player]?.faction === 'dieux';
    this.syncRallyFlags(world, selected, player, now);
    this.settling = this.settling.filter((d) => (d.step(dt), !d.idle || (d.dispose(), false)));
    if (SMALL) this.freeSites(now);
    this.ghosts = this.ghosts.filter((v) => {
      if (!seenAt(v.root.position.x * FP, v.root.position.z * FP)) return true;
      this.scene.remove(v.root);
      this.release(v);
      return false;
    });
    // (by their keys: an entry made for each view, each frame, was thrown away)
    for (const id of this.views.keys()) {
      if (!world.entities.has(id)) {
        const v = this.views.get(id)!;
        this.views.delete(id);
        ENGULF.delete(id); // its flames go with it, mid-change or not
        ANKY_COLD.delete(id);
        if (v.grow?.body) {
          // A Branche felled as it grows: broken as a plain shape, not a skinned one, about as tall as it had come.
          growEnd(v.grow);
          v.model.scale.multiplyScalar(0.15 + 0.85 * (v.grow.grown ?? 0));
          v.grow = undefined;
        }
        // Gone mid Retour à Asgaard: its own materials back first, or it would die (and turn to light) a hologram.
        if (this.holos.delete(id)) setHolo(v.model, 0, 0);
        if (v.ghost) {
          this.ghosts.push(v);
          continue;
        }
        // Two Élémentaires fused into a Golem (the user 08/12, on the transitions mock-up: « fais une vidéo d'exemple »):
        // drawn to where it rises, their matter pouring out of them into it.
        // (a Golem of its side just made beside it, not drawn yet: the casts of a tick between two frames are not seen)
        const fusion = v.unit && v.root.visible && ELEM_FORMS.includes(v.type) ? [...world.entities.values()].find((g) => g.type === 'golem' && g.owner === v.owner && !this.views.has(g.id) && Math.hypot(g.x / FP - v.root.position.x, g.y / FP - v.root.position.z) < 3) : undefined;
        if (fusion) {
          this.showRing(v, false);
          this.fusing.push(this.fuseStart(v, new Vector3(fusion.x / FP, v.root.position.y, fusion.y / FP)));
          continue;
        }
        // Fallen soldiers topple over and sink into the ground; buildings blow up, but a site its player cancelled just
        // goes (the user 22/12, backlog 467: « il ne faut pas d'animation de destruction »).
        const into = v.unit && [...world.entities.values()].find((b) => b.absorbed === id);
        if (into && v.root.visible) {
          // A Z drone merging into the building it raised: it folds and sinks into it, it does not die.
          this.showRing(v, false);
          this.merging.push({ v, age: 0, building: into.id, to: new Vector3(into.x / FP, heightAt(this.map, into.x / FP, into.y / FP), into.y / FP), from: v.root.position.clone() });
        } else if (v.unit && v.root.visible) {
          // Out of the fight at once: no ring, a quick fall (a quarter of a second), a dark corpse and a burst.
          this.showRing(v, false);
          if (v.out) showBody(v, true); // killed before it was drawn
          if (v.belly?.shaft) v.belly.shaft.visible = false; // its hold's lamps out with it, not left lit in the sky
          this.unwarp(v); // killed as it came in: whole again, to die as any other
          if (isGod(DEFS[v.type])) {
            // A god does not fall: it stands frozen in its last pose (its clip and rig no longer stepped) and turns to light.
            // What it wears beside the model goes at once: its blade's trail, its charging orb (not left frozen in the air).
            for (const o of v.root.children) if (o !== v.model) o.visible = false;
            // Out of the occlusion's depth (post.ts), or what of it lies on the ground, cut from the picture, still darkened the
            // ground there.
            v.model.traverse((o) => void (o instanceof Mesh && (o.userData.noAo = true)));
            unflash(v);
            unxray(v.model);
            v.root.updateMatrixWorld(true);
            // Its body only: not the glows round it (the halo behind its head lifted the chest to its brow).
            const box = new Box3();
            v.model.traverse((o) => o instanceof Mesh && o.castShadow && box.expandByObject(o));
            if (box.isEmpty()) box.setFromObject(v.model);
            const h = box.max.y - box.min.y;
            const chest = box.getCenter(new Vector3()).setY(box.min.y + h * 0.6);
            const light = toLight(v.model, chest, Math.max(h, box.max.x - box.min.x, box.max.z - box.min.z) * 0.7, v.root.position.y);
            this.onGodFall?.(chest.clone(), h);
            this.dying.push({ v, age: 0, side: 0, light });
            continue;
          }
          const die = v.clips?.get(CLIP.die);
          if (v.mixer && die) {
            v.mixer.stopAllAction();
            die.reset().play();
            die.timeScale = die.getClip().duration / DIE_S;
            v.playing = die;
          }
          unflash(v);
          unxray(v.model);
          if (v.serpent) {
            // Jörmungand leaves no body: it dives back into the ground (render/serpent.ts).
            this.dying.push({ v, age: 0, side: 0 });
            continue;
          }
          if (EVAPORATE.has(v.type)) {
            const mist = toMist(v.model);
            this.dying.push({ v, age: 0, side: 0, mist });
            continue;
          }
          v.zshell?.shell.dispose(); // killed in its egg: blown away, its wreck falls
          v.zshell = undefined;
          this.footDiscs(v);
          if (v.gait?.turn) for (const l of v.limbs.insect!) if (l.ik?.shadow) l.ik.shadow.visible = false; // its legs lie, off the spots they stood on
          // The Golem's stones keep their own colour as they fall, not the corpse's (render/godrig.ts crumble).
          if (!v.rig?.stones?.length) toCorpse(v.model, FELLED.get(v.type)?.[2]);
          const d = DEFS[v.type] as UnitDef | undefined;
          this.burst(v.root.position.clone().setY(v.root.position.y + (v.model.position.y > 0.5 ? v.model.position.y : 0) + 0.5), !!d?.mechanical || d?.faction === 'z');
          this.dying.push({ v, age: 0, side: id % 2 ? 1 : -1, lay: LIES.has(v.type) ? this.layOn(v.root) : undefined });
          this.fallen = this.fallen.filter((f) => now - f.at <= FALLEN_KEEP_MS);
          this.fallen.push({ type: v.type, owner: v.owner, x: v.root.position.x, z: v.root.position.z, at: now });
        } else if (v.root.visible && world.folded.has(id)) {
          // A Porte temporelle shut by its Observateur's order (Adrien 23/12: « elle disparaît en se refermant sur elle-même »).
          this.showRing(v, false);
          unflash(v);
          unxray(v.model);
          this.folding.push(foldStart(v));
        } else if (!v.unit && v.root.visible && DEFS[v.type]?.kind === 'building' && !world.cancelled.has(id)) {
          // A building destroyed (the user 08/12, fire B): broken down into a burning heap of rubble (ruinBuild).
          this.showRing(v, false);
          unflash(v);
          unxray(v.model);
          v.stages?.scaffold?.wreck();
          // evolving in a scaffolding of its own (morphSite): broken up with it, never left standing over the heap
          if (v.morph?.scaffold) {
            v.morph.scaffold.wreck();
            v.model.attach(v.morph.scaffold.root);
            if (v.morph.parts?.visible) v.model.attach(v.morph.parts);
          }
          // evolving in its egg: the egg blown away, as a socle's above, its dust left to settle; it stood whole over the heap.
          if (v.zm) {
            const { pivot, dust } = v.zm.z;
            this.scene.attach(dust.group);
            this.settling.push(dust);
            zmorphEnd(v.zm.z, true);
            pivot.removeFromParent();
            free(pivot);
            v.zm = undefined;
          }
          this.ruinQueue.push({ v, id, wait: 0 });
        } else {
          this.scene.remove(v.root);
          this.release(v);
        }
      }
    }
    this.ruinStarts(dt);
    this.ruins = this.ruins.filter((r) => this.ruinStep(r, dt));
    this.fusing = this.fusing.filter((f) => this.fuseStep(f, dt));
    this.folding = this.folding.filter((f) => this.foldStep(f, dt));
    this.merging = this.merging.filter((m) => {
      // A Z drone becomes the base of the building it raised: it scuttles to the site's centre, settles on
      // the ground and stretches its legs out flat to the footprint's corners as anchoring struts, and
      // stays there under the machine being fabricated until it is done (or destroyed).
      m.age += dt;
      const b = world.entities.get(m.building);
      if (!b || b.buildLeft === 0) {
        this.scene.remove(m.v.root);
        this.release(m.v);
        return false;
      }
      if (m.v.type === 'drone') {
        // Walked to the centre, then flattened there; no silhouette of it through the plates.
        const legs = m.v.limbs.insect ?? [];
        const feet = (moving: boolean) => {
          if (!m.v.gait?.turn) return;
          stepGait(m.v, dt);
          m.v.model.position.y *= 0.6; // up from its walk's crouch
          scuttle(m.v, dt, moving, true, (x, z) => heightAt(this.map, x, z));
        };
        if (m.at === undefined) {
          unxray(m.v.model);
          const { x, z } = m.v.root.position;
          const there = rollTo(m.v, m.to, heightAt(this.map, x, z), dt);
          if (there) m.at = m.age;
          feet(!there);
        } else if (!m.base) {
          // Square to the footprint, turned on the spot, its legs drawn into its hull, then unfolded (zbase.ts).
          const square = Math.PI / 2, to = Math.round(m.v.model.rotation.y / square) * square;
          m.v.model.rotation.y = turnToward(m.v.model.rotation.y, to, dt * 3);
          const straight = Math.abs(m.v.model.rotation.y - to) < 0.01 && !legs.some((l) => l.hop);
          if (!m.tuck && !straight) {
            m.at = m.age;
            feet(false);
          } else {
            m.tuck = true;
            m.v.model.position.y = 0;
            const k = legs.length ? Math.min(1, (m.age - m.at) / TUCK_S) : 1;
            this.tuckLegs(m.v, k);
            if (k === 1) {
              m.base = new ZBase(m.v.model, baseHalf(this.views.get(m.building)?.model, (b.def as BuildingDef).size));
              m.at = m.age;
            }
          }
        } else m.base.step(m.age - m.at, b.buildLeft! / TICK_RATE);
        return true;
      }
      const walk = Math.min(1, m.age / DEPLOY_WALK);
      m.v.root.position.lerpVectors(m.from, m.to, walk * walk * (3 - 2 * walk));
      const legs = m.v.limbs.insect ?? [];
      // A drone without legs to fold (a static model) just walks over and settles.
      if (!m.v.gait) return true;
      if (walk < 1) {
        const ph = stepGait(m.v);
        for (const w of m.v.wheels ?? []) w.o.rotation.x = ph / w.r;
        for (const l of legs) {
          const q = ph + l.group * Math.PI;
          l.o.rotation.y = -l.side * Math.sin(q) * GAIT_SWING;
          l.o.rotation.z = l.side * Math.max(0, Math.cos(q)) * 0.4;
        }
        return true;
      }
      const k = smoothstep((m.age - DEPLOY_WALK) / DEPLOY_SPREAD);
      const g = m.v.gait!;
      // Legs unfold straight and flat: the femur comes down level, the shin swings out in line with it, and
      // the pairs spread evenly round the body, a star of struts on the ground.
      const pairs = Math.max(...legs.map((l) => l.pair)) + 1;
      for (const l of legs) {
        const along = pairs > 1 ? l.pair / (pairs - 1) - 0.5 : 0;
        l.o.rotation.y = -l.side * along * 1.6 * k;
        l.o.rotation.z = -l.side * l.alpha * k;
        if (l.shin) l.shin.rotation.z = l.side * (l.alpha + l.beta) * k;
      }
      // The body comes down with them until the struts lie on the ground, a light judder as it locks in.
      m.v.model.position.y = -g.hip * 0.92 * k + (k < 1 ? 0 : Math.sin(m.age * 40) * 0.004);
      return true;
    });
    this.dying = this.dying.filter((d) => {
      d.age += dt;
      if (d.v.serpent) {
        if (!d.v.serpent.vanish(dt, d.v.root.position, d.v.model) && d.age < 6) return true;
        this.scene.remove(d.v.root);
        this.release(d.v);
        return false;
      }
      if (d.light) {
        const l = d.light;
        l.gold.value = Math.min(1, d.age / GOD_GOLD_S);
        const k = Math.max(0, Math.min(1, (d.age - GOD_GOLD_S) / (GOD_GONE_S - GOD_GOLD_S)));
        l.edge.value = l.reach * (1 - k * k) - 0.3 * k; // slow at first, then quicker as it closes on the chest
        if (d.age < GOD_GONE_S) return true;
        this.scene.remove(d.v.root);
        l.mats.forEach((m) => m.dispose());
        this.release(d.v);
        return false;
      }
      if (d.mist) {
        // Thinned into mist where it stood: it swells, lifts a little and fades, and nothing is left on the ground.
        const e = Math.min(1, d.age / EVAPORATE_S);
        const s0: Vector3 = (d.v.model.userData.s0 ??= d.v.model.scale.clone());
        d.v.model.scale.copy(s0).multiplyScalar(1 + 0.35 * e).setY(s0.y * (1 + 0.5 * e));
        d.v.model.position.y = (d.v.model.userData.y0 ??= d.v.model.position.y) + 0.4 * e;
        d.mist.forEach((m) => (m.userData.fade.value = 1 - e));
        if (e < 1) return true;
        this.scene.remove(d.v.root);
        d.mist.forEach((m) => m.dispose());
        this.release(d.v);
        return false;
      }
      const sink = Math.max(0, d.age - 2.5) * 0.4; // the corpse lies a while, then sinks into the ground
      if (d.v.mixer && d.v.playing === d.v.clips?.get(CLIP.die)) {
        // Animated characters play their own fall, sped up to DIE_S, and settle a little lower, so a clip that
        // ends kneeling still reads as down.
        // (off the view the clip's time is kept, as pose does, and played the frame it is seen again)
        this.pose(d.v, dt);
        const e = Math.min(1, d.age / DIE_S);
        d.v.model.scale.y = (d.v.model.userData.sy ??= d.v.model.scale.y) * (1 - 0.3 * e);
        d.v.model.position.y = (LIES.get(d.v.type) ?? 0) * e - sink;
        if (d.lay) d.v.root.quaternion.slerpQuaternions(d.lay[0], d.lay[1], e);
      } else if (d.v.rig?.stones?.length) {
        // The Golem's stones tumble down into a heap (render/godrig.ts crumble).
        crumble(d.v.rig, dt, (d.crumble ??= {}));
        d.v.model.position.y = -sink;
      } else {
        // The others give way: they slump, flatten and tilt in a fifth of a second.
        const f = Math.min(1, d.age / 0.2);
        const e = 1 - (1 - f) * (1 - f);
        const [over, low] = FELLED.get(d.v.type) ?? [0.4, 0.55];
        d.v.model.rotation.z = d.side * over * e;
        d.v.model.scale.y = (d.v.model.userData.sy ??= d.v.model.scale.y) * (1 - low * e);
        // Flyers drop out of the sky first, fast.
        const alt: number = (d.v.model.userData.alt ??= d.v.model.position.y);
        const air = alt > 0.5 ? Math.max(0, alt - 14 * d.age * d.age) : 0;
        d.v.model.position.y = air - sink;
        // laid on its crossbow, level again under its flattened belly
        const bow = d.v.type === 'plesiosaure' && this.bowOf(d.v);
        if (bow) {
          levelBow(bow, e);
          // out of the bank, nose-down lean and wingbeat it died in, which took its crossbow under the ground
          const body = d.v.model.children[0], hips = d.v.rig!.hips;
          d.v.model.position.y += PLESIO_LAID * body.scale.x * e;
          body.rotation.x *= 1 - e;
          body.rotation.z *= 1 - e;
          hips.position.y += (d.v.rig!.rest[0] - hips.position.y) * e;
        }
      }
      // Those whose own fall ends kneeling or hunched go on over, onto their face or their back.
      const flat = FALL_FLAT.get(d.v.type);
      if (flat) d.v.model.rotation.x = flat * (Math.PI / 2) * 0.8 * (1 - (1 - Math.min(1, d.age / DIE_S)) ** 2);
      if (d.age < 4) return true;
      this.scene.remove(d.v.root);
      dropCorpse(d.v.model);
      this.release(d.v);
      return false;
    });
    this.bursts = this.bursts.filter((b) => {
      b.age += dt;
      const pos = b.pts.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        b.vel[i * 3 + 1] -= 9 * dt;
        pos.setXYZ(i, pos.getX(i) + b.vel[i * 3] * dt, Math.max(0.03, pos.getY(i) + b.vel[i * 3 + 1] * dt), pos.getZ(i) + b.vel[i * 3 + 2] * dt);
      }
      pos.needsUpdate = true;
      (b.pts.material as PointsMaterial).opacity = Math.max(0, 1 - b.age / BURST_S);
      if (b.age < BURST_S) return true;
      this.scene.remove(b.pts);
      b.pts.geometry.dispose();
      (b.pts.material as PointsMaterial).dispose();
      return false;
    });
    this.hostile = (a, b) => world.hostile(a, b);
    const hosted = new Map<number, Entity[]>(); // Z Pod id -> its add-ons
    for (const e of world.entities.values()) if (e.host) hosted.set(e.host, [...(hosted.get(e.host) ?? []), e]);
    // Voyageurs under their Manteau: the allied units within its reach are drawn see-through (the user 07/12).
    const cloaks: Entity[] = [];
    for (const d of world.entities.values()) if (d.veil > 0 && d.hp > 0) cloaks.push(d);
    const cloakR = BALANCE.abilities.manteau.radius * FP;
    for (const e of world.entities.values()) {
      const old = this.views.get(e.id);
      let carried: View['morph'];
      // (not when its morph drew it already, treeMorph: the new view starts whole)
      const blooming = !!old && !old.ghost && !old.ahead && old.type === 'branche' && e.type === 'protecteur' && old.owner === e.owner;
      let bloomFrom: Object3D | undefined;
      // An Élémentaire taking another form: its old body stays a moment, to give way to the new one (shift).
      const shifting = !!old && !old.ghost && old.owner === e.owner && old.type !== e.type && ELEM_FORMS.includes(old.type) && ELEM_FORMS.includes(e.type);
      let shiftFrom: Object3D | undefined;
      // The Récepteur armed: its weapon is set down on it from above (assembly).
      const arming = !!old && !old.ghost && old.owner === e.owner && old.type === 'recepteur' && e.type === 'recepteurarme';
      // The Émetteur become Pylône sanglant or Déflecteur: held in stasis, then cut anew by a ring of laser climbing it.
      const lasering = !!old && !old.ghost && old.owner === e.owner && old.type === 'emetteur' && (e.type === 'pylonesanglant' || e.type === 'deflecteur');
      let laserFrom: Object3D | undefined;
      let shell: Mesh | undefined;
      // An Yggdrasill uprooted: it pulls itself up out of the ground (uproot).
      const uprooting = !!old && !old.ghost && old.owner === e.owner && `${old.type}mob` === e.type;
      let uprootFrom: Object3D | undefined;
      // The Branche taking root or pulling itself up: one movement of its roots, into the ground or out (rootdive).
      const diving = (uprooting && !!DIVES[e.type]) || (!!old && !old.ghost && old.owner === e.owner && DIVES[old.type] === e.type);
      let diveFrom: { model: Object3D; bones?: BakedBones; at: Vector3 } | undefined;
      if (old && (old.type !== e.type || old.owner !== e.owner || !!old.roi !== roiLook(e))) {
        // A Drake out of its cocoon: the shell bursts.
        if (old.cocoon && e.type === 'drakegeant') this.onHatch?.(old.root.position.clone().setY(old.root.position.y + old.cocoon.egg.centre), old.cocoon.egg.size);
        // its shell kept a moment, cracked in two: the Drake géant climbs out of it (hatch)
        if (old.cocoon && e.type === 'drakegeant') shell = old.cocoon.egg.mesh;
        old.cocoon?.egg.dispose();
        // A Z evolution done: the dust of the egg's plates sinking back stays in the air and thins out as it would (the
        // user 20/12: « la poussière lorsque les pans rentrent se dissipe d'un coup avec les débris. Elle doit se
        // dissiper progressivement »), carried out of the old view into the scene where it stood.
        // (not out of sight: its ghost stays grey, as last seen, and freed as one destroyed there)
        if (old.zm && !old.ghost) {
          const dust = old.zm.z.dust;
          old.root.updateMatrixWorld(true);
          (old.root.parent ?? this.scene).attach(dust.group);
          zmorphEnd(old.zm.z, true);
          old.zm = undefined;
          this.settling.push(dust);
        }
        // A Human morph done: its scaffolding passes to the new model, to come down from the top.
        if (old.morph && !old.ghost && old.owner === e.owner) {
          for (const s of old.morph.storeys) s.removeFromParent();
          old.morph.scaffold?.root.removeFromParent();
          old.morph.parts?.removeFromParent(); // the finished ones are there
          this.raiseDust(old);
          // Not to a unit: the Caserne volante taking off before it was down flew off with it, whole, for good (only a
          // building takes its scaffolding down, morphSite; the user, 11/12). Gone at once instead.
          if (e.def.kind === 'building') carried = old.morph;
          else old.morph.scaffold?.release();
          old.morph = undefined; // no longer the old view's to free
        }
        // The Branche turned Protecteur: its tree stays a moment, to fade out of the new one (bloom).
        if (blooming) {
          bloomFrom = old.model;
          old.model.removeFromParent();
        }
        if (shifting) {
          shiftFrom = old.model;
          old.model.removeFromParent();
        }
        if (lasering) {
          laserFrom = old.model;
          old.model.removeFromParent();
        }
        if (old.dive) {
          diveEnd(old.dive);
          old.dive = undefined;
        }
        if (diving) {
          diveFrom = { model: old.model, bones: old.baked, at: old.root.position.clone() };
          old.model.removeFromParent();
        } else if (uprooting) {
          uprootFrom = old.model;
          old.model.removeFromParent();
        }
        if (old.ghost) {
          this.ghosts.push(old);
        } else {
          this.scene.remove(old.root);
          this.release(old);
        }
        this.views.delete(e.id);
      }
      const fresh = !this.views.has(e.id);
      const v = this.views.get(e.id) ?? this.create(e, player);
      // A unit in a new form keeps how high it flew over the scenery (a building lands its own way: flight 'down').
      if (fresh && old && e.def.kind === 'unit') v.fly = old.fly;
      // Raised by Isis this tick (a Résurrection cast near where it stands): it gets up off the ground.
      // Only where one of its kind and side fell (takeFallen): not a unit just trained or come in near her.
      if (fresh && e.def.kind === 'unit' && world.casts.some((c) => c.kind === 'resurrection' && Math.hypot(c.x - e.x, c.y - e.y) <= RAISE_REACH * FP) && takeFallen(this.fallen, e.type, e.owner, e.x / FP, e.y / FP, now)) {
        const x = e.x / FP, z = e.y / FP;
        // It is the body that lay there: that body goes, this one gets up from its side.
        const body = this.dying.find((d) => d.v.type === e.type && d.v.owner === e.owner && d.v.root.position.distanceToSquared(new Vector3(x, d.v.root.position.y, z)) < FALLEN_NEAR * FALLEN_NEAR);
        v.rise = { at: now, side: body?.side || (e.id % 2 ? 1 : -1) };
        if (body) body.age = 99;
        this.onRaise?.(new Vector3(x, heightAt(this.map, x, z), z));
      }
      // Osiris back to life: the same light under him as under those Isis raises.
      if (fresh && e.inside === e.id && sees(e)) this.onRaise?.(new Vector3(e.x / FP, heightAt(this.map, e.x / FP, e.y / FP), e.y / FP));
      // A Dieux unit new in the match (not one there from the start, nor one changing its form): it comes in from
      // another world (warpIn). Jörmungand rises from the ground its own way.
      if (!old && this.live && e.def.kind === 'unit' && (e.def as { faction?: string }).faction === 'dieux' && !v.serpent && !v.rise && e.inside !== e.id && !(e.type === 'golem' && this.fusing.some((f) => f.age < 0.1))) this.warps.set(v, { age: 0, reach: 0, at: new Vector3(), off: new Vector3(), ao: [], worn: [] });
      if (carried) {
        if (carried.storeys.length) v.root.add(...carried.storeys); // (none round a scaffold: an empty add is an error to three.js)
        if (carried.scaffold) {
          v.root.add(carried.scaffold.root);
          // round the new building, the larger: the Grand Conseil's walls swallowed the Conseil's
          carried.scaffold.root.scale.multiplyScalar((LOOK_SCALE[e.type] ?? 1) / (LOOK_SCALE[old!.type] ?? 1));
        }
        v.morph = { ...carried, parts: undefined, t: 0, down: true };
      }
      if (blooming && !v.grow && !v.bloom) v.bloom = this.bloomStart(v, bloomFrom);
      else if (bloomFrom) free(bloomFrom);
      // into fire, it catches fire and is eaten by its flames (engulf); the other forms, by lines (shift)
      if (shiftFrom && v.type === 'elementaire') v.engulf = this.engulfStart(v, shiftFrom);
      else if (shiftFrom) v.shift = this.shiftStart(v, shiftFrom, old!.type);
      if (arming && fresh) v.assembly = this.assemblyStart(v);
      if (laserFrom) v.laser = this.laserStart(v, laserFrom);
      if (shell) v.hatch = this.hatchStart(v, shell);
      if (diveFrom) {
        const down = !DIVES[e.type];
        const bones = down ? diveFrom.bones : v.baked;
        const walker = down ? diveFrom.model : v.model;
        const planted = down ? v.model : diveFrom.model;
        if (!down) v.heading = v.target = diveFrom.model.rotation.y;
        // on the picture's layer only, as uprootStart's: drawn whole as a building hiding units it would turn the walker to a silhouette
        if (!down) diveFrom.model.traverse((o) => o.layers.set(0));
        v.root.add(diveFrom.model);
        if (bones) {
          const tx = Math.min(this.map.width - 1, Math.max(0, Math.floor(e.x / FP)));
          const ty = Math.min(this.map.height - 1, Math.max(0, Math.floor(e.y / FP)));
          // taking root, the walker starts where it stood, off the building's tile centre, and comes over to it
          const slide = down ? new Vector3(diveFrom.at.x - e.x / FP, 0, diveFrom.at.z - e.y / FP) : undefined;
          v.dive = diveStart(v.root, walker, bones, planted, down, groundAlbedo(this.map, tx, ty), slide);
        } else diveFrom.model.removeFromParent(), free(diveFrom.model);
      }
      if (uprootFrom) {
        // the Furieux climbs out facing the way it stood planted, not turned at once to the map's centre (the user, 09/12)
        if (e.type === 'furieuxmob') v.heading = v.target = uprootFrom.rotation.y;
        v.uproot = this.uprootStart(v, uprootFrom);
        UPROOTS.push({ at: v.root.position.clone(), r: (e.radius / FP) * 0.8 });
      }
      // A Golem made by a Fusion this tick: it rises out of the ground where the two Élémentaires meet.
      if (fresh && e.type === 'golem' && this.fusing.some((f) => f.age < 0.1 && Math.hypot(f.to.x - e.x / FP, f.to.z - e.y / FP) < 1)) v.forming = this.formStart(v, e);
      // A Caserne volante taking off or landing is a new view: its rotors keep the pace they had, to spin up or down.
      if (old && old !== v && old.rotors && v.rotors) v.rotors.spin = old.rotors.spin;
      // It keeps the way it faced: taking off, as the building stood; setting down, as it flew, turned back as it sinks.
      if (old && old !== v && old.type === 'casernevolante' && e.type === 'casernevol') {
        v.flight = { kind: 'up', age: 0, from: 0 };
        v.heading = v.target = old.model.rotation.y;
      }
      // From as high as it flew, over the scenery too: its root comes back down to the ground at once.
      if (old && old !== v && old.type === 'casernevol' && e.type === 'casernevolante') v.flight = { kind: 'down', age: 0, from: old.model.position.y + old.root.position.y - heightAt(this.map, old.root.position.x, old.root.position.z), yaw: old.heading };
      // Setting down: it sinks fast then slower and slower near the ground, floats a moment just above it, touches
      // and settles a little on its feet; only then do the rotors wind down to a stop.
      if (v.flight?.kind === 'down') {
        const f = v.flight;
        f.age += dt;
        const k = Math.min(1, f.age / LAND_S);
        const sink = 1 - (1 - k) ** 3;
        const float = k < 1 ? Math.sin(k * Math.PI) * 0.06 * (1 - k) : 0;
        v.model.position.y = f.from * (1 - sink) + float;
        if (f.yaw !== undefined) {
          // The shorter way round, eased like the sinking, to the building's own yaw.
          const rest = (v.model.userData.restYaw ??= v.model.rotation.y) as number;
          const d = Math.atan2(Math.sin(f.yaw - rest), Math.cos(f.yaw - rest));
          v.model.rotation.y = rest + d * (1 - sink);
        }
        const after = f.age - LAND_S;
        v.model.scale.y = (v.model.userData.sy ??= v.model.scale.y) * (after > 0 && after < 0.35 ? 1 - 0.035 * Math.sin((after / 0.35) * Math.PI) : 1);
        if (after > 2.5) {
          v.model.position.y = 0;
          v.model.scale.y = v.model.userData.sy;
          v.flight = undefined;
        }
      }
      // Landed: the rotors wind down to a stop (racing on while it sets down).
      if (v.rotors && e.def.kind === 'building' && v.rotors.spin > 0) {
        if (!(v.flight && v.flight.age < LAND_S)) v.rotors.spin = Math.max(0, v.rotors.spin - dt * 10);
        for (const r of v.rotors.list) r.rotation.y += v.rotors.spin * dt;
      }
      if (e.def.kind === 'unit' && !(v.zshell?.ahead && e.evolving > 0)) this.sizeTier(v, e.tier); // (a fortified Tourelle's tier is its weapon's alone)
      // In a bunker: not drawn (the Fortin shows its occupants in its command card).
      // Osiris getting up again is inside himself (World.rise): drawn, off his back as his time runs.
      const rises = e.inside === e.id;
      if (rises) v.rise = { at: now - RISE_S * 1000 * (1 - e.held / ticks(BALANCE.rules.upgrades.retourvie.rise)), side: e.id % 2 ? 1 : -1 };
      v.root.visible = !e.inside || rises;
      if (e.inside && !rises) {
        if (v.out) showBody(v, true);
        (v.aboard = e.inside), (v.out = v.slip = undefined);
        continue;
      }
      // Others' things, and the minerals and wells, only once found.
      if (e.owner !== player) {
        const now = sees(e);
        v.seen ||= now;
        v.root.visible = e.def.kind === 'unit' ? now : v.seen;
        if (!v.root.visible) {
          if (v.out) showBody(v, true);
          v.aboard = v.out = v.slip = undefined; // seen later, it is drawn at once
          continue;
        }
        // A building (or a mineral, a well) seen before, out of sight now: a frozen grey ghost of what was last seen.
        if (!now) {
          if (!v.ghost) v.stages?.scaffold?.rest(), toGhost(v);
          continue;
        }
        if (v.ghost) fromGhost(v);
      }
      // The Bourdon's mine (point 318): drawn on the ground only once its drop has landed (effects.ts posermine).
      if (e.type === 'minealchimique' && (MINE_DROPS.get(e.id) ?? 0) > now) v.root.visible = false;
      const x = (e.px + (e.x - e.px) * alpha) / FP;
      const z = (e.py + (e.y - e.py) * alpha) / FP;
      // Fighting (or healing) something within reach: face it, even while nudged aside by others or standing to
      // shoot; otherwise face the way it moves. Render only: the simulation keeps no facing.
      const o = e.order;
      const foe = o && (o.kind === 'attack' || o.kind === 'attackMove' || o.kind === 'heal') && o.target ? world.entities.get(o.target) : undefined;
      const reach = foe && ((world.weapon(e)?.range ?? 2) + world.rangeBonus(e, foe) + 1.5) * FP + foe.radius + e.radius;
      // A gunner's barrel points at its foe outright, even while its body is still turning to it (render/units.ts holdAim).
      v.aimAt = foe && reach && Math.hypot(foe.x - e.x, foe.y - e.y) <= reach ? Math.atan2(foe.x - e.x, foe.y - e.y) : undefined;
      // A flyer right over its foe has no side to turn to: it keeps its way.
      if (v.aimAt !== undefined && soars(e) && Math.hypot(foe!.x - e.x, foe!.y - e.y) < 0.25 * FP) v.aimAt = v.heading;
      // Seen by this player too: an arm raised at a foe in the fog would tell of it.
      v.nearing = foe && STRIKES[e.type]?.ready && o!.kind !== 'heal' && foe.hp > 0 && !foe.inside && (foe.owner === player || sees(foe)) ? msToReach(world, e, foe, alpha) : undefined;
      // The Baliste aims and lights up its mouth ring before a fight's first laser, never while it gathers its shell.
      const prey = e.type === 'baliste' && !v.obus ? balistePrey(world, e, v.model.userData) : undefined;
      if (e.type === 'baliste') {
        v.nearing = prey && (prey.foe.owner === player || sees(prey.foe)) ? msToReach(world, e, prey.foe, alpha, prey.at) : undefined;
        this.raiseOnWay(v, e, world, dt, BALISTE_READY, 0);
      }
      const aiming = v.nearing !== undefined && v.model.userData.raised > 0;
      v.foeRadius = foe ? foe.radius / FP : undefined;
      if (v.aimAt !== undefined && foe) (v.aimTo ??= new Vector3()).set(foe.x / FP, heightAt(this.map, foe.x / FP, foe.y / FP) + 0.5, foe.y / FP);
      if (v.aimTo && v.clips?.has(CLIP.ready) && foe && flies(foe)) v.aimTo.y += airLift(this.map, v.aimTo.x, v.aimTo.z); // where the shot goes (effects.ts)
      // Its gun on a turret (mount): this one turns to the foe, the body keeps its way (the user 23/12: « une vraie tourelle mobile »).
      const turret = TURRETS.has(e.type) && !!v.weapon?.fixed;
      const going = e.x !== e.px || e.y !== e.py;
      if (v.aimAt !== undefined && !turret) v.target = e.type === 'cuve' ? boreStance(v.heading, v.aimAt) : v.aimAt; // the Réservoir's cannon turns on its cart
      // The Ankylosaure strikes with its tail club: the game's own turn, three-eighths round (CLUB_TURN), brings the club
      // round onto its foe; it faces it again after. Its pace is its own (ankyTurn).
      // With the Trébuchet intégré, at a building or a unit of class S (Adrien 23/12, Q86), it throws from the catapult
      // on its back, facing its target: no club, no turn (the user 08/12: « il n'est pas censé bouger la queue en lançant la pierre »).
      const lobbing = e.type === 'ankylosaure' && v.aimAt !== undefined && !!foe && trebuchetAt(world, e, foe);
      v.model.userData.lobbing = lobbing;
      // The Belluaire's Lames empoisonnées (Adrien 20/12, 404: « un coup de balayage »): its lance swept across, not thrust.
      if (e.type === 'belluaire') v.model.userData.sweep = e.owner >= 0 && world.level(e.owner, 'lamesempoisonnees') > 0;
      // The catapult on its back, and its lever, only once the Trébuchet intégré is researched (the user 08/12).
      if (e.type === 'ankylosaure') {
        const ud = v.model.userData;
        const armed = e.owner >= 0 && world.level(e.owner, 'trebuchet') > 0;
        if (ud.trebuchetShown !== armed) {
          ud.trebuchetShown = armed;
          for (const n of ['catapulte', 'cavalier_levier']) {
            const o = v.model.getObjectByName(n);
            if (o) o.visible = armed;
          }
        }
      }
      if (e.type === 'ankylosaure') ankyColdSeen(e, lobbing ? BALANCE.rules.upgrades.trebuchetCooldown : (e.def as UnitDef).attack?.cooldown ?? 1);
      const club = e.type === 'ankylosaure' && !lobbing && v.aimAt !== undefined && e.cooldown > 0 && !ANKY_COLD.has(e.id) ? ankyTurn(e, (e.def as UnitDef).attack?.cooldown ?? 1) : undefined;
      if (club !== undefined) v.target = v.aimAt! + CLUB_TURN * club;
      // Moving with no foe in reach: the way it goes (this once followed the Ankylosaure's test alone, so a fighter
      // nudged aside turned its back to its foe: the water Élémentaire, the user, 03/12).
      else if (v.aimAt === undefined ? going : turret && Math.hypot(e.x - e.px, e.y - e.py) > ((e.def as UnitDef).speed * FP) / TICK_RATE / 2) v.target = Math.atan2(e.x - e.px, e.y - e.py);
      // the uprooted Furieux, come to a halt with no foe, turns its face back to the player's camera (the user, 09/12)
      else if (v.aimAt === undefined && e.type === 'furieuxmob') v.target = CAMERA_YAW;
      else if ((o?.kind === 'gather' && o.phase === 'mine') || o?.kind === 'construct' || o?.kind === 'repair') {
        const field = world.entities.get(o.target);
        if (field) v.target = Math.atan2(field.x - e.x, field.y - e.y); // a miner faces the crystal it works, a builder its site, a mender what it mends
      }
      // Stone, its body keeps the way it faced (Adrien 22/12): its head alone turns (statueHead).
      if (e.statue > 0) v.target = Math.atan2(e.lookX, e.lookY);
      if (e.type === 'alchimiste' || e.type === 'soigneur') this.throwVial(v, e, world);
      if (v.throwTo) v.target = Math.atan2(v.throwTo[0] - e.x, v.throwTo[1] - e.y);
      // Let out of a Barge, it steps out facing its place: turned that way while still kept from the picture,
      // whatever way the others let out with it nudge it; on an order, it goes the order's way.
      if ((!going || !e.order) && offBeam(v)) {
        v.target = Math.atan2(-v.slip!.x, -v.slip!.z);
        if (v.out) v.heading = v.target;
      }
      const face = FACE_TO.get(e.id);
      if (face && face.until < performance.now() / 1000) FACE_TO.delete(e.id);
      else if (face) {
        v.target = Math.atan2(face.x - e.x, face.y - e.y) + (face.yaw ?? 0);
        if (e.type === 'cuve') v.target = boreStance(v.heading, v.target);
      }
      // The Baliste turns to its shell's zone while it charges, smoothly, its half-turn done well before the shot.
      const obus = e.type === 'baliste' ? obusFacing(e, world, v.obus, (x, y) => !world.hostile(e.owner, player) || seenAt(x, y), going || v.aimAt !== undefined) : undefined;
      v.obus = obus?.shell;
      if (obus?.turn) v.target = Math.atan2(obus.shell.x - e.x, obus.shell.y - e.y);
      else if (aiming && prey) v.target = Math.atan2(prey.foe.x - e.x, prey.foe.y - e.y);
      // Striking, it holds its heading over planted feet, unless it is not yet facing its foe.
      const off = Math.abs(Math.atan2(Math.sin(v.target - v.heading), Math.cos(v.target - v.heading)));
      // The Ankylosaure's swing and its hold through the club's way back are its turn itself, frame by frame; once there.
      if (club !== undefined && (off < 0.35 || ankyTimes(e, (e.def as UnitDef).attack?.cooldown ?? 1).left < ANKY_SWING_MS)) v.heading = v.target;
      // The Furieux keeps the way it stood while it climbs out of the ground (the user, 09/12: no turn on the spot as soon as it is uprooted).
      else if (v.uproot && e.type === 'furieuxmob' && v.uproot.t < UPROOT_CLEAR) v.target = v.heading;
      // Nor does the Branche while its roots come out: its one arm would swing round.
      else if (v.baked && v.dive && v.dive.t < PULL_REST) v.target = v.heading;
      else if (e.def.kind === 'unit' && (!v.model.userData.striking || off > 0.35)) v.heading = turnToward(v.heading, v.target, dt * (obus?.turn ? obusTurn(off, obus.k) : aiming && prey ? aimTurn(off) : (v.rig?.spec.turn ?? TURN_SPEED)));
      const ground = heightAt(this.map, x, z);
      // A socle with the Patte ultramécanique (équilibreur 22/11) climbs a cliff in a quick stride, not a jump.
      const climber = !!(e.support & KIT.patte);
      // Taking a flying form or a walking one (an Élémentaire, the user 11/12), a Pégase taking off or landing: up or down as gently.
      const fly = soars(e) ? 1 : 0;
      v.fly = v.fly === undefined || Math.abs(fly - v.fly) < 0.005 ? fly : v.fly + (fly - v.fly) * Math.min(1, dt * 3);
      // It rears up along the cliff (the user, 26/12: « l'unité entre dedans, il faudrait qu'elle se cabre »).
      const rears = climber && e.type in HULLS;
      if (rears) {
        const c = (v.climb ??= newClimb(HULLS[e.type]));
        v.ground = climbCliff(c, x, z, e.path, FP, e.x !== e.px || e.y !== e.py, v.ground === undefined ? ground : v.ground + (ground - v.ground) * Math.min(1, dt * 8), dt, (a, b) => heightAt(this.map, a, b));
        v.model.rotation.order = 'YXZ';
        v.model.rotation.x = -c.tilt;
      } else v.ground = (!soars(e) && !climber) || v.ground === undefined ? ground : v.ground + (ground - v.ground) * Math.min(1, dt * (climber ? 8 : 3));
      const beam = v.aboard || v.out || v.slip ? fromBeam(v, x, z, this.views, dt) : undefined;
      const climb = rears ? v.climb : undefined;
      v.root.position.set(x + (beam?.[0] ?? 0) + (climb?.dx ?? 0), v.slip ? beamGround(v, x, z, (a, b) => heightAt(this.map, a, b), dt) : v.ground, z + (beam?.[1] ?? 0) + (climb?.dz ?? 0));
      // (not for the prewarm's catalogue, a world never stepped, stood in the middle of this very map)
      if (world.tick > 0 && e.def.kind === 'building' && e.buildLeft <= 0 && !e.host && (e.def as BuildingDef).faction === 'z') this.feet.stand(e.id, v, e.type, e.owner, x, v.ground, z);
      const hp = e.hp + e.shield;
      // The Laser lourd's sweep flashes a unit or building when the blade reaches it (render/effects.ts).
      const hit = e.def.kind === 'unit' && v.hp !== undefined && hp < v.hp;
      const later = FLASH_LATER.get(e.id);
      if (later !== undefined) {
        FLASH_LATER.delete(e.id);
        v.flashIn = later;
      }
      let due = hit && later === undefined && v.flashIn === undefined;
      if (v.flashIn !== undefined && later === undefined && (v.flashIn -= dt) <= 0) {
        v.flashIn = undefined;
        due = true;
      }
      if (due && !v.flash && !this.warps.has(v)) {
        const saved: [Mesh, Material | Material[]][] = [];
        v.model.traverse((o) => {
          // Only what is drawn: not the hidden boxes some models carry (a Z machine's material.visible = false hull), nor
          // leaf cards (alpha-tested), which the flash's plain white would turn to squares.
          const mats = ([] as Material[]).concat(o instanceof Mesh ? o.material : []);
          if (o instanceof Mesh && o.visible && mats.every((m) => m.visible && !m.transparent && !m.alphaTest)) {
            saved.push([o, o.material]);
            o.material = Array.isArray(o.material) ? o.material.map(hitTint) : hitTint(o.material);
          }
        });
        v.flash = { left: FLASH_S, saved };
      }
      v.hp = hp;
      if (v.flash && (v.flash.left -= dt) <= 0) unflash(v);
      // Transfusion: its green aura (render/effects.ts infusion)
      if (v.aura || AURA.has(e.id)) setAura(v, AURA.get(e.id) ?? 0);
      // Kit d'invisibilité (the user 07/12: « Squelette LCD moins intense. Dure le temps de l'invisibilité pour le joueur
      // et les alliés »): its side sees its dim LCD skeleton, solid, all the while it is invisible; an enemy detecting it
      // sees it see-through as before, never the skeleton.
      // (once its kit has landed, the user 07/12: « on ne voit pas le kit tomber »)
      const invis = !!(e.support & KIT.invisibilite) && (KIT_LANDS.get(`${e.id}:kitinvisibilite`) ?? 0) <= now / 1000;
      const skel = invis && !this.hostile(e.owner, player);
      if (skel && !v.skel) lcdSkeleton(v);
      else if (!skel && v.skel) dropSkeleton(v);
      if (v.skel) stepSkeleton(v, dt);
      // Kit Patte ultramécanique (the user 07/12: « une grande patte greffée à côté de l'arme, comme une sorte de bras
      // agrippeur »): a claw arm on the socle's right flank once its kit has landed, for as long as it has it; folded at
      // rest, it reaches out and grips the edge while the socle climbs a cliff (render/zfx.ts clawArm, poseClaw).
      // Kept on the model as it is bolted on: looked for by name, every unit's whole model was walked every frame.
      const claw = v.claw;
      const fitted = climber && templates.has('kitpatte') && (KIT_LANDS.get(`${e.id}:kitpatte`) ?? 0) <= now / 1000;
      if (fitted && !claw) {
        v.claw = this.fitClaw(v, e);
      } else if (!fitted && claw) {
        claw.removeFromParent();
        v.claw = undefined;
      }
      if (fitted && claw) {
        const climbing = Math.abs(ground - v.ground) > 0.06 || Math.abs(v.climb?.tilt ?? 0) > 0.15 ? 1 : 0;
        claw.userData.reach += (climbing - claw.userData.reach) * Math.min(1, dt * (climbing ? 10 : 3));
        poseClaw(claw, now / 1000, claw.userData.reach);
      }
      // Déphasage: the Béhémoth as two glitching holograms in place of see-through (render/views.ts setPhaseHolo).
      const holo = e.type === 'behemoth' && e.phased > 0;
      const veiled = cloaks.length > 0 && e.def.kind === 'unit' && cloaks.some((d) => d !== e && d.owner === e.owner && Math.hypot(e.x - d.x, e.y - d.y) <= cloakR);
      // The Espion invisible for good once its research is done (balancer 05/12: « invisibilité visible comme telle »).
      // the Z Espion invisible for good, and a socle under its invisibility kit, its weapon with it (the user 07/12: « le
      // même rendu que pour l'espion », « l'arme aussi doit être invisible »), its LCD skeleton kept inside
      const spy = (e.type === 'zespion' && world.level(e.owner, 'invistemp') > 0) || invis;
      const kitFalling = !!(e.support & KIT.invisibilite) && !invis; // seen as it is until its kit lands
      // Hidden by a Déflecteur (balancer 05/12: « visibles comme tels »): see-through with a refracted violet edge.
      const deflected = !veiled && world.shrouded.has(e.id) && !seeThrough(e);
      const double = knownDouble(world, e, player, this.allSeeing);
      setCloak(v, ((seeThrough(e) && !kitFalling) || double || veiled || spy || deflected) && (!v.skel || spy) && !holo, double ? 'signal' : e.type === 'walkyrie' ? 'cyan' : e.type === 'belluaire' ? 'ghost' : spy ? 'lcd' : deflected ? 'prism' : '');
      setPhaseHolo(v, holo, dt);
      // Forme de statue (the user's pick, 2026-11-23): the Sphinx turned to grey stone while it lasts.
      if (e.type === 'sphinx') {
        // Its stone goes in its last STONE_S, as it gets up (animate): free at the end, it is up.
        setStone(v, e.statue > STONE_TICKS, dt);
        const line = stoneLine(v);
        if (line) STONE_LINES.set(e.id, line[0]);
        else STONE_LINES.delete(e.id);
      }
      if (v.shift) this.shiftStep(v, e, dt);
      if (v.engulf) this.engulfStep(v, e, dt);
      if (v.hatch) this.hatchStep(v, dt);
      if (v.uproot) this.uprootStep(v, dt);
      // pulling up: the walking tree's model loaded since (its first in the match), the new one moved instead
      if (v.dive && !v.dive.down && v.baked && v.dive.walker !== v.model) (Object.assign(v.dive, { walker: v.model, bones: v.baked }), (v.model.visible = v.dive.swapped));
      if (v.dive && diveStep(v.dive, dt)) {
        // the other tree, hidden since the swap, let go
        const gone = v.dive.down ? v.dive.walker : v.dive.planted;
        gone.removeFromParent();
        free(gone);
        v.dive = undefined;
      }
      if (v.forming) this.formStep(v, dt);
      if (world.homings.length || this.holos.size) this.homeHolo(v, e, world, dt, now / 1000);
      if (v.rise) {
        // Up off its side, slowly then steadier, as it lay where it fell.
        const r = riseTilt(v.rise, now);
        v.model.rotation.z = r.roll;
        v.model.position.y = r.drop;
        if (r.done) v.rise = undefined;
      }
      // Minotaure Roi (équilibreur 01/12): a heavier body, grown a size over its kin.
      if (e.type === 'minotaure') {
        const roi = e.def === MINOTAURE_ROI;
        v.root.scale.setScalar(roi ? 1.18 : 1);
        // And a diadem on its head (the user's ask, 2026-12-02: a diadem in its colours, following its head).
        let crown = v.model.getObjectByName('crown');
        // (none on its own model, crowned already: board C, 07/12)
        const made = roi && !v.roi && !crown ? crownMesh() : undefined;
        if (made) {
          crown = made;
          crown.name = 'crown';
          crown.position.set(...CROWN_AT);
          crown.scale.setScalar(CROWN_SIZE);
          crown.userData.noPick = true;
          v.model.add(crown);
          // Worn on the rig's torso bone, which carries the head (render/godrig.ts has no head bone): its offset from
          // the bone at rest, the bone's pose applied each frame after stepRig (crownOnRig).
          // Bones live in the skinned scene's frame, itself scaled inside the model.
          let skin: Object3D | undefined;
          v.model.traverse((o) => void (!skin && (o as SkinnedMesh).isSkinnedMesh && (skin = o)));
          const frame = skin?.parent;
          if (v.rig && frame) {
            frame.updateMatrix();
            const at = new Vector3(...CROWN_AT).applyMatrix4(frame.matrix.clone().invert());
            crown.userData.offset = new Matrix4().makeTranslation(at.x, at.y - v.rig.rest[0] - v.rig.rest[1], at.z);
            crown.userData.frame = frame;
            crown.matrixAutoUpdate = false;
          }
          v.model.userData.crown = crown;
        }
        if (crown) crown.visible = roi;
      }
      // (Bouclier de plasma: no case of glass now, the user 07/12; its wall of smoke: render/isfx.ts SmokeWalls.)
      // Enfouissement (the user's pick, 2026-11-23): a buried Créature sinks into the ground, and comes back up out of it.
      if (e.type === 'creature') {
        const k = (v.model.userData.burrow ??= 0) as number;
        v.model.userData.burrow = k + ((e.burrowed ? 1 : 0) - k) * Math.min(1, dt * 4);
        v.root.position.y -= v.model.userData.burrow * 0.6;
      }
      // Gaïa's Téléportation (Effects.bloom): still drawn where she was, she fades out; then where she comes, she fades
      // in, all of her at once, no hologram nor line running over her (the user 19/12 on the audit: « Pas d'effet
      // hologramme : la disparition et l'apparition doivent se faire sans "scan" »).
      const came = ARRIVING.get(e.id);
      if (came !== undefined) {
        const left = came < 0 ? LEFT.get(e.id) : undefined;
        if (left) v.root.position.copy(left);
        // leaving: seconds since she began to go
        const gone = came + ARRIVAL.fade + ARRIVAL.drop;
        const seen = smoothstep(came < 0 ? 1 - gone / (ARRIVAL.fade + ARRIVAL.drop) : came / (ARRIVAL.sweep + ARRIVAL.solid));
        setHolo(v.model, 1, now / 1000, { top: 1e9, solid: seen, look: 'plain' });
        v.model.visible = seen > 0.02; // nothing of her shows yet, or any more: nor her shadow, left alone on the ground
        v.model.userData.arriving = true;
      } else if (v.model.userData.arriving) {
        v.model.userData.arriving = false;
        setHolo(v.model, 0, 0);
        v.model.visible = true;
      }
      // Voyage souterrain: Hadès under the ground until he comes up (Effects.voyage).
      const under = UNDERGROUND.get(e.id) ?? 0;
      v.root.position.y -= under;
      // Deep under, his light too is out of sight (it shows through the ground).
      if (under > 2.4 !== !!v.model.userData.under) v.model.visible = !(v.model.userData.under = under > 2.4);
      if (v.model.userData.under) v.root.visible = false; // his halo and his bar with him
      else if (under > 0) v.root.visible = true;
      if (SLIT_OUT.has(e.id)) this.slitOut(v, e, dt);
      if (v.emerge) {
        // Off the deck: a ramp down from where it was built to where the simulation put it.
        v.emerge.age += dt;
        const k = smoothstep(v.emerge.age / v.emerge.time);
        if (v.emerge.via) {
          // along a way (out of a Portail's slit: down its ramp, round its base), at an even pace
          const pts = [v.emerge.from, ...v.emerge.via, v.root.position.clone()];
          const legs = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
          let d = k * legs.reduce((a, b) => a + b, 0);
          let i = 0;
          while (i < legs.length - 1 && d > legs[i]) d -= legs[i++];
          v.root.position.lerpVectors(pts[i], pts[i + 1], legs[i] ? Math.min(1, d / legs[i]) : 1);
          if (k < 1) v.target = Math.atan2(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        } else v.root.position.lerpVectors(v.emerge.from, v.root.position, k);
        if (k >= 1) v.emerge = undefined;
      }
      const picked = selected.has(e.id);
      const hover = this.hoverId === e.id;
      const u = v.ring.userData as RingState;
      const shot = this.targeted.get(e.id);
      if (shot !== undefined && now - shot >= TARGET_FLASH_MS) this.targeted.delete(e.id);
      const lit = shot === undefined ? 0 : Math.max(0, 1 - (now - shot) / TARGET_FLASH_MS);
      this.showRing(v, picked || hover || lit > 0);
      if (!v.ring.visible) (u.picked = u.hover = u.replaying = false), (u.crown = 0); // its state follows while hidden too
      if (v.ring.visible) {
        const dial = v.ring.userData.dial as Mesh;
        const dialMat = dial.material as ShaderMaterial;
        const d = dialMat.uniforms;
        // The rims go round at one speed whatever their size: the ticks one way, the hover's crown the other.
        const turn = dt * RIM_SPEED * (e.owner === player ? 1 : -1);
        d.uRot.value += turn / (d.uR.value + TICK_GAP);
        d.uRot2.value -= (0.7 * turn) / (d.uR.value + TICK_GAP + TICK_LONG + CROWN_OUT);
        // Round a human building site it widens to take in the scaffolding while it stands.
        const wide = v.stages ? v.stages.wide[v.stages.i] : v.site?.storeys.some((s) => s.visible) ? (v.ring.userData.site as number) : 1;
        v.ring.userData.wide = v.ring.userData.wide === undefined ? wide : v.ring.userData.wide + (wide - v.ring.userData.wide) * Math.min(1, dt * 5);
        const k = v.ring.userData.wide;
        v.ring.scale.set(k, 1, k);
        const runes = !!d.uAge; // a Dieux player's rune ring (rune-ring.ts): under the mouse and on an order's target too
        if (runes && hover && !u.hover) v.ring.userData.hoverAt = now;
        const look = ringLook(u, picked, hover, lit, now, e.def.kind === 'building');
        const coreMat = v.ring.userData.core as MeshBasicMaterial;
        const haloMat = v.ring.userData.halo as MeshBasicMaterial;
        coreMat.opacity = look.core;
        haloMat.opacity = look.halo;
        // Selected: the dial alone, one draw. Else the ring's line (and an order's target's halo) on their own.
        dial.visible = picked || runes;
        d.uDial.value = picked || !runes ? look.dial : 0.6 * look.core; // not picked: its runes faint, with its rings
        d.uCore.value = look.core;
        d.uHalo.value = look.halo;
        d.uCrown.value = look.crown;
        // The rune ring draws itself round from the click, the mouse coming over it, or the order striking it.
        if (runes) d.uAge.value = (now - (picked ? u.since ?? now : hover ? (v.ring.userData.hoverAt as number) ?? now : shot ?? now)) / 1000;
        (v.ring.userData.coreMesh as Mesh).visible = !picked && !runes && look.core > 0;
        (v.ring.userData.haloMesh as Mesh).visible = !picked && !runes && look.halo > 0;
        const air = soars(e);
        if (air !== !!v.ring.userData.air) this.airRing(v.ring, air);
        // The ring goes with a body drawn off its place (shift): a weighty god trailing it, Thor standing back to
        // strike, a flyer's inertia (QA 0.9.225, low 1).
        const [ox, oz] = trail(v); // the ring is on the root, itself moved for one let out of a Barge (fromBeam)
        // A module drawn pulled in to its building: its ring goes with it (Adrien
        // 25/12: « les cercles de sélection des addons apparaissent décalés »).
        const ahead = RING_AHEAD[e.type] ?? 0;
        const set = ADJUSTED[e.type]?.cercle;
        // (set on a model facing south: what is ahead of it is in its z)
        const [kx, kz] = set ? [set.x, set.z - ahead] : RING_OFFSET[e.type] ?? [0, 0];
        v.ring.position.x = ox + kx + Math.sin(v.heading) * ahead;
        v.ring.position.z = oz + kz + Math.cos(v.heading) * ahead;
        if (air) {
          // In flight: the ring rides just under the model, tied to the ground by a faint thread.
          const h = Math.max(0.3, v.model.position.y + (set ? set.lift - FLY_HEIGHT : (AIR_RING_RISE[e.type] ?? 0) - 0.1));
          v.ring.position.y = h;
          const thread = v.ring.userData.thread as Mesh;
          thread.scale.y = h;
          (thread.material as MeshBasicMaterial).opacity = 0.25 * (v.ring.userData.core as MeshBasicMaterial).opacity;
          (v.ring.userData.spot as Mesh).position.y = 0.06 - h;
        } else {
          this.drape(v.ring, x + v.ring.position.x, z + v.ring.position.z, v.root.position.y, RING_OVER[e.type]);
        }
      }
      if (e.def.kind === 'unit') {
        // (written only when it changed: each write works its quaternion out again, for every unit on the map)
        if (v.model.rotation.y !== v.heading) v.model.rotation.y = v.heading;
        const shown = this.inView(v.root.position.x, v.root.position.z);
        const seen = !!v.mixer && shown;
        if (seen) this.crowdNext++;
        // Its whole step skipped, IK included: its bones hold last frame's finished pose, nothing piles up on them.
        // Off the view and its margin, the same: its clips are chosen again and its time caught up as it comes back in.
        if (v.mixer && !picked && (!shown || (this.crowd > this.halfAt && (e.id + skinClock.frame) & 1 && !this.near(v.root.position.x, v.root.position.z)))) {
          v.lag = (v.lag ?? 0) + dt;
          // still since when, kept as animate keeps it: a Sphinx left alone out of view is sat down when it comes back in
          const o = e.order?.kind;
          if (e.x !== e.px || e.y !== e.py || v.emerge || (e.cooldown > 0 && (o === 'attack' || o === 'attackMove' || o === 'heal'))) v.stillSince = undefined;
          else v.stillSince ??= now / 1000;
        } else {
          this.animate(v, e, dt + (v.lag ?? 0));
          if (v.type === 'cuve') this.layBore(v, dt);
          v.lag = 0;
        }
        if (e.type === 'drake' && (e.evolving > 0 || v.cocoon)) this.cocoonStep(v, e, dt);
        else if (v.zshell || (e.evolving > 0 && (e.def as UnitDef).tiers)) this.zShellStep(v, e, dt);
        if (e.type === 'drakegeant') drakeRide(v); // after its flight's shape keys this frame
        if (e.type === 'thor') this.hammer(v, e, world, dt);
        else if (e.type === 'nain') this.dwarfBlow(v, e, world, dt);
        else if (e.type === 'golem' && golemMelee(world, e)) this.rigStrike(v, e, world, dt, GOLEM_FISTS);
        else if (STRIKES[e.type]) this.rigStrike(v, e, world, dt, STRIKES[e.type]);
        if (e.type === 'allosaure') this.feast(v, e, world, dt);
        if (EYES[e.type] && v.mixer) eyeHalo(v, now / 1000, EYES[e.type]); // carried by the head's bone through every clip
        if (v.roi && v.rig) gemHalo(v, now / 1000); // the same: on his crown's gems
        if (e.type === 'walkyrie') throwSpear(v, e.id, world, dt);
        this.standOff(v, e, e.order?.kind === 'attack' ? this.views.get(e.order.target) : undefined, world.entities.get(e.order?.kind === 'attack' ? e.order.target : -1), dt);
        if (e.type === 'creature' && v.mixer) clawTrails(v, e, world, dt); // its claws as drawn this frame
        // After its pose and its stand-off, this frame: its fire goes with its body as drawn (the user, 05/12: it lagged).
        if (e.type === 'elementaire') fireHalo(v, now, this.bodyOf(v));
        // Its light on the ground in its player's colour (Dieux units on the ground): under its body as drawn, after its drift this frame.
        // Coming in from another world: its body forms (warpIn), its light on the ground only once it stands whole.
        const warp = this.warps.get(v);
        if (warp) this.warpIn(v, warp, dt);
        else if (v.root.visible && castsGlow(e)) this.glow.add(v.root.position.x + v.model.position.x, v.root.position.z + v.model.position.z, ringRadius(e) * GLOW_R, TEAM_COLORS[e.owner] ?? 0xffffff, picked, 1, this.paleFloor(v.root.position.x + v.model.position.x, v.root.position.z + v.model.position.z));
        if (v.serpent) v.serpent.step(this.serpentState(v, e, v.heading, world), dt, v.root.position, v.model);
      } else if (v.rig && e.type === 'furieux') {
        furieuxStrike(v, e.id, dt);
      } else if (e.type === 'branche' && !v.ahead) {
        branchSlap(v.model, e.id, LUNGES, dt);
      } else if (e.type === 'protecteur' && !v.ahead) {
        treeShot(v.model, e.id, LUNGES, dt);
      } else if (v.weapon?.pivot) {
        this.ringFight(v, e, dt);
      } else if (v.weapon?.rings) {
        // A Tourelle's Laser lourd: it shoots as soon as its cooldown is out and a foe is in reach, so the cooldown runs
        // from shot to shot; after the last one, no charge runs up its rings with no foe left to fire at.
        const a = world.weapon(e);
        const fired = a && e.cooldown > 0 ? e.cooldown / ticks(a.cooldown) : 0;
        pulseRings(v.weapon.rings, fired > 0.25 || (fired > 0 && !!world.enemyNear(e, a!.range * FP, true)), fired, lasing(e.id, v.weapon.rings));
      }
      if (v.weapon?.spindle) turnSpindle(v, v.weapon.spindle, e.id, dt, now);
      if (v.weapon?.bolts) crackle(v.weapon.bolts, e.id, e.cooldown > 0, now);
      if (v.weapon && !v.weapon.pivot) this.aimWeapon(v, v.weapon.o, 8, e, world, spindleCasting(e.id, now) ? undefined : foe, dt);
      if (v.cargo) v.cargo.visible = e.carry > 0;
      if (v.aboard || v.out) showBody(v, !lettingOut(v, e, world, this.views, dt));
      if (e.type === 'barge' && !v.ghost) {
        const k = bargeHatch(v, e, world, dt);
        if (k && v.root.visible) this.glow.add(v.root.position.x + v.model.position.x, v.root.position.z + v.model.position.z, HATCH.pool, HATCH_LIGHT, false, this.holdLight * k);
      }
      v.fx?.update(dt, now / 1000);
      if (e.type === 'modrelais' || e.type === 'modconcentrateur') gridStep(v, e, world, now / 1000);
      const wanted = weaponModule(e);
      // A held prop swapped by a research (models.ts CHARACTERS researched): the Légionnaire's scie-masse once Scie d'assaut is.
      if (CHARACTERS[e.type]?.researched) showResearched(v.model, hasResearched(world, e.type, e.owner));
      // The Scarabée's own assault turret, sunk in its roof: shown once Scarabée d'assaut is researched.
      if (e.type === 'scarabee') {
        const gun = turretOf(v.model);
        if (gun) gun.visible = e.owner >= 0 && world.level(e.owner, 'scarabeassaut') > 0;
      }
      // The Char Pégase's cannon, turned with its turret and tilted onto its foe (the user 25/12: « Toujours faire en sorte
      // que le canon soit aligné avec l'axe du tir »).
      if (e.type === 'pegase') {
        const gun = turretOf(v.model);
        if (gun) this.aimWeapon(v, gun, 6, e, world, foe, dt);
      }
      // The Plésiosaure's crossbow comes round to its foe from before its first shot, and back level to the front after.
      if (e.type === 'plesiosaure' && v.root.visible) {
        const bow = this.bowOf(v);
        const on = foe && (e.cooldown > 0 || v.aimAt !== undefined) ? new Vector3(foe.x / FP, this.aimHeight(v, foe.x, foe.y, flies(foe)), foe.y / FP) : undefined;
        const since = bow?.shot ? performance.now() - bow.shot.at : Infinity;
        // its bolt about to leave (loose): on it just in time, and as it goes
        if (bow && since < 60) stepBow(bow, bow.shot!.aim, since < 0 ? Math.min(1, (dt * 1000) / -since) : 1, ...crossbowKick(since));
        else if (bow) stepBow(bow, on, Math.min(1, dt * BOW_PACE), ...crossbowKick(since), dt * BOW_TURN);
      }
      // The Tourelle's own twin gun (tools/blender/z_tourelle.py) gives way to a weapon kit bought for it.
      if (e.type === 'tourelle') {
        const gun: Object3D | null = (v.model.userData.turret ??= towerPivot(v.model.getObjectByName('zturret')));
        if (gun) {
          gun.visible = !wanted;
          if (!wanted) this.aimWeapon(v, gun, 6, e, world, foe, dt);
        }
      }
      if (wanted !== (v.weapon?.name ?? '')) {
        setCloak(v, false); // the new module is cloaked with the rest next frame
        setStone(v, false);
        this.mount(v, e, wanted);
        if (v.kits) v.kits.bits = -1; // set again: the radar's mast goes by the weapon (mountKits)
      }
      const kitBits = KIT_POSES[e.type] && !v.ghost ? e.support & (KIT.detection | KIT.reparateur) : 0;
      if (kitBits !== (v.kits?.bits ?? 0)) {
        setCloak(v, false);
        setStone(v, false);
        this.mountKits(v, e, kitBits);
      }
      if (v.kits) kitStep(v.kits, e.hp > 0 && e.hp < e.maxHp, dt);
      const dock = v.dock;
      if (dock) {
        const addons = hosted.get(e.id) ?? [];
        const ready = e.buildLeft <= 0;
        // (a Pod evolving: its sockets gone once the egg has closed on it, they stood through the Pod supérieur coming out)
        dock.ports.visible = ready && !addons.length && !(v.zm && v.zm.p > 0.6);
        dock.glow.opacity = 0.45 + 0.4 * Math.sin(now / 300);
        // A Plate-forme turned once, its ramp (its model's +z) away from its Pod, square to the side it stands on (render
        // only: the simulation has no ramp, its units come out round its square footprint).
        // A Tourelle turned the same way, its socket (TOWER_PORT, its model's +z) straight at its Pod at any angle
        // (the user, 20/12: « l'excroissance … devrait systématiquement être orientée vers le pod »).
        for (const addon of addons) {
          const av = addon.type === 'plateforme' || TOWER_PORT[addon.type] ? this.views.get(addon.id) : undefined;
          if (!av || av.model.userData.turn !== undefined) continue;
          const dx = addon.x - e.x, dz = addon.y - e.y;
          const turn = TOWER_PORT[addon.type] ? Math.atan2(-dx, -dz)
            : Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) * (Math.PI / 2) : dz > 0 ? 0 : Math.PI;
          av.model.rotation.y = av.heading = av.target = av.model.userData.turn = turn;
        }
        // One arm per add-on, made the first time a Pod has that many (its own meshes, the dock's materials).
        while (dock.arms.length < addons.length) {
          const arm = dockArm(dock.y);
          v.root.add(arm);
          dock.arms.push(arm);
        }
        dock.arms.forEach((arm, k) => {
          const addon = addons[k];
          arm.visible = ready && !!addon;
          if (!addon) return;
          // From the Pod's side to the add-on's, unfolding as the add-on rises.
          const ax = (addon.x - e.x) / FP, az = (addon.y - e.y) / FP;
          const grown = addon.buildLeft > 0 ? 1 - addon.buildLeft / world.buildTicks(addon) : 1;
          const plate = (arm.userData.parts as { plate: Object3D }).plate;
          // A tower (Tourelle, Vacarme) is met low on its side (the user, 20/12: « faire la jonction plus bas sur la tour »), a
          // third of its height, aimed at its centre; a Tourelle into its socket (TOWER_PORT). The Plate-forme is
          // clamped by a flange onto the middle of its deck's side that faces the Pod, under the deck's lip.
          const tower = addon.type === 'tourelle' || addon.type === 'vacarme';
          let tx = ax, tz = az, rise = 0, end = 0;
          if (tower) {
            const size = this.views.get(addon.id)?.model.userData.size as Vector3 | undefined ?? this.measure(addon.id);
            const port = TOWER_PORT[addon.type];
            // into the socket's mouth when it has one (turned to the Pod above), else against the shaft
            end = size ? (port ? size.z * port.out : Math.min(size.x, size.z) * 0.4) : (addon.def as BuildingDef).size / 2 - 0.6;
            rise = size ? size.y * (port?.y ?? 0.3) - dock.y : 0;
          } else {
            const half = addon.type === 'plateforme' ? PLATFORM_BACK : (addon.def as BuildingDef).size / 2 - 0.3;
            const keep = (addon.type === 'plateforme' ? PLATFORM_HALF : half) - 0.45; // off the deck's corners
            const clamp = (v: number) => Math.max(-keep, Math.min(keep, v));
            if (Math.abs(ax) >= Math.abs(az)) [tx, tz] = [ax - Math.sign(ax) * half, az + clamp(-az)];
            else [tx, tz] = [ax + clamp(-ax), az - Math.sign(az) * half];
            rise = (addon.type === 'plateforme' ? PLATFORM_DECK * 0.55 : 0) - dock.y;
            // the flange flat on that side: its back into the deck, whatever way the arm comes at it
            plate.rotation.y = (Math.abs(ax) >= Math.abs(az) ? (ax > 0 ? 0 : Math.PI) : (az > 0 ? -Math.PI / 2 : Math.PI / 2)) - Math.atan2(-tz, tx);
          }
          plate.visible = !tower && grown >= 1;
          // an add-on standing on another level (a city deck, a ramp) is met there
          rise += (this.views.get(addon.id)?.root.position.y ?? v.root.position.y) - v.root.position.y;
          const gap = Math.hypot(tx, tz);
          const from = dock.reach;
          arm.rotation.set(0, Math.atan2(-tz, tx), 0);
          arm.position.set((tx / gap) * from, dock.y, (tz / gap) * from);
          bendDock(arm, Math.max(0.01, Math.min(DOCK_MAX, gap - end - from) * grown), rise * grown);
        });
      }
      if (e.type === 'minerai') {
        // Fields shrink as they are mined out, and their small geodes go one by one.
        const body = v.model.children[0];
        const left = Math.min(1, e.amount / (e.def as { amount: number }).amount);
        body.scale.setScalar(body.userData.base * (0.7 + 0.3 * left));
        // Each field draws its own share of the merged meshes (mergeGeodes): its geometry shares the buffers.
        body.userData.geodes ??= body.children.filter((m): m is Mesh => m instanceof Mesh && !!m.userData.geodeCounts).map((m) => {
          const g = new BufferGeometry();
          g.setIndex(m.geometry.index);
          for (const [name, a] of Object.entries(m.geometry.attributes)) g.setAttribute(name, a);
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          g.boundingSphere = m.geometry.boundingSphere;
          SHARED.add(g); // its buffers are the template's
          m.geometry = g;
          return m;
        });
        const k = (left > 0.25 ? 1 : 0) + (left > 0.5 ? 1 : 0) + (left > 0.75 ? 1 : 0);
        for (const m of body.userData.geodes as Mesh[]) m.geometry.setDrawRange(0, m.userData.geodeCounts[k]);
      }
      // The Balise de vacarme's horns turning while it cries (render/zfx.ts).
      if (e.type === 'vacarme' && e.buildLeft === 0) spinHorns(v.model, dt);
      if (e.type === 'podsup' && e.buildLeft === 0) spinFins(v.model, dt);
      if (e.type === 'supreme' && e.buildLeft === 0) spinFins(v.model, dt, 1.2);
      if (e.type === 'portail' && e.buildLeft === 0) this.uplinkStep(v, e, world, dt);
      if (e.def.kind === 'building') {
        const total = ticks((e.def as BuildingDef).buildTime);
        const p = e.buildLeft > 0 ? 1 - e.buildLeft / total : 1;
        if ((e.def as BuildingDef).absorbs) {
          // Z, in stages round the drone deployed at its heart: a cyan armature of the building's edges
          // rises first, the plates are fabricated layer by layer behind it (a line of light at the height
          // being laid), then the armature goes out and the drone is left inside, the machine's core.
          if (v.print) {
            const span = v.print.top - v.print.bottom;
            const armature = Math.min(1, p / 0.4);
            const plates = Math.min(1, Math.max(0, (p - 0.2) / 0.72));
            v.print.frame.constant = v.root.position.y + v.print.bottom + span * armature;
            v.print.frameMaterial.opacity = Z_FRAME_OPACITY * Math.min(1, Math.max(0, (1 - p) / 0.08));
            const h = v.print.bottom + span * plates;
            v.print.plane.constant = v.root.position.y + h;
            if (v.seam) {
              v.seam.position.y = h + 0.02;
              (v.seam.material as MeshBasicMaterial).opacity = 0.22 + 0.1 * Math.abs(Math.sin(now / 120));
            }
            if (p >= 1) {
              // Done: back to the shared materials, no cut; the cut copies, the frame and the seam are freed.
              const cuts = v.print.originals.map(([mesh]) => mesh.material);
              for (const [mesh, material] of v.print.originals) mesh.material = material;
              for (const l of v.print.lines) {
                l.removeFromParent();
                free(l);
              }
              for (const m of cuts.flat()) m.dispose();
              v.seam?.removeFromParent();
              if (v.seam) free(v.seam);
              v.print = undefined;
              v.seam = undefined;
            }
          }
        } else if (v.stages) {
          this.stageStep(v, e, p, now, dt);
        } else if (v.site) {
          // Footing first, then storeys of scaffolding going up round an empty site; the building appears
          // inside once they are all up, then the scaffolding comes down storey by storey from the top.
          const n = v.site.storeys.length;
          if (p >= 1 && v.site.footing.visible) this.raiseDust(v);
          v.site.footing.visible = p < 1;
          v.site.storeys.forEach((s, i) => (s.visible = p >= 0.08 + (0.42 * i) / n && p < 0.62 + (0.36 * (n - i)) / n && p < 1));
          v.model.visible = p >= 0.5;
        } else if (v.mat) {
          materialiseStep(v.mat, p, v.root.position.y);
          if (p >= 1) {
            materialiseEnd(v.mat);
            v.mat = undefined;
            occluder(v.model, e.owner);
          }
        } else if (v.swell) {
          swellStep(v.swell, p, v.root, (x, z) => heightAt(this.map, x, z), now / 1000);
          if (p >= 1) {
            swellEnd(v.swell);
            v.swell = undefined;
          }
        } else if (v.grow) {
          growStep(v.grow, p, v.root);
          if (p >= 1) {
            growEnd(v.grow);
            v.grow = undefined;
          }
        } else {
          v.model.scale.y = e.buildLeft > 0 ? 0.15 + 0.85 * p : 1;
        }
        if (v.scaffold) v.scaffold.visible = e.buildLeft > 0;
        if (e.buildLeft === 0 && (v.morph || (e.def as { faction?: string }).faction === 'humains')) this.morphSite(v, e, dt);
        if (v.assembly) this.assemblyStep(v, dt);
        if (v.laser) this.laserStep(v, dt);
        this.wreckStep(v, e, dt);
        if (v.bloom) this.bloom(v, dt);
        else if ((e.type === 'branche' || e.type === 'protecteur') && e.buildLeft === 0) this.treeMorph(v, e, dt);
        else if (ZMORPH[e.type] && e.buildLeft === 0) this.zMorph(v, e, dt);
        if (v.pools) v.pools.visible = e.buildLeft === 0;
        if (v.extParts === undefined) v.extParts = extensionParts(v.model);
        if (v.extParts) this.extensionSpin(v, e, dt, now / 1000);
        if (e.exts.length || v.extMarks) this.extensionMarks(v, e);
        // The Plate-forme builds on its deck, with its robot arms when its model has them (the Blender one did).
        if (v.arms || e.type === 'plateforme') this.assemble(v, e, now / 1000);
      }
    }
    this.glow.end();
    this.feet.sweep((id, v) => this.views.get(id) === v || this.ghosts.includes(v as View));
    // Off the view and its margin, a model's matrices wait as its skeleton does: three.js worked out every part's and
    // every bone's place again at each frame, for the whole map (with 300 units, a sixth of a frame's work on a phone,
    // whose view is a small part of the map). Back in view they are worked out again; who asks for a part's place
    // meanwhile (getWorldPosition, boneAt) gets it worked out on the spot.
    this.parked = parkOffView(this.views.values(), this.inView);
    // The dying too (a quarter of all the nodes worked out again late in a 4v4, décor figé 21/12): they are no longer in
    // views, but their fall waits off the view the same way.
    if (this.dying.length) this.parked.push(...parkOffView(this.dying.map((d) => d.v), this.inView));
    this.live = true;
  }

  /**
   * A Dieux unit coming in from another world (backlog 196, 05/12), its god's death run backwards (render/warpin.ts):
   * its body forms from its chest out, white-gold, the front glowing, and the gold fades; no light thrown round it (the
   * user, 06/12: no balls of light flying about). Its own copies of its materials meanwhile, as in its death (toLight),
   * its own put back after; no draw more. On the low graphics level, no copies (no shaders of their own): it just shows.
   */
  private warpIn(v: View, w: Warp, dt: number): void {
    const model = v.model.getWorldPosition(new Vector3());
    if (!w.reach) {
      unflash(v);
      v.root.updateMatrixWorld(true);
      // Its body only, as in its death: not the glows round it.
      const box = new Box3();
      v.model.traverse((o) => o instanceof Mesh && o.castShadow && box.expandByObject(o));
      if (box.isEmpty()) box.setFromObject(v.model);
      const h = Math.max(0.5, box.max.y - box.min.y);
      w.at.copy(box.getCenter(new Vector3()).setY(box.min.y + h * 0.6));
      w.off.copy(w.at).sub(model);
      w.reach = Math.max(h, box.max.x - box.min.x, box.max.z - box.min.z) * 0.7;
      // What it wears beside its model (Thor's halo…) only once it stands whole, as it goes at once when it dies.
      for (const o of v.root.children) if (o !== v.model && o !== v.ring && o.visible) (o.visible = false), w.worn.push(o);
      // And its own glows (a god's halo, sprites; no cut in their shader).
      v.model.traverse((o) => void ((o as Sprite).isSprite && o.visible && ((o.visible = false), w.worn.push(o))));
      if (isLite()) v.model.visible = false;
      else {
        w.light = toLight(v.model, w.at, w.reach, v.root.position.y);
        w.light.edge.value = warpEdge(0, w.reach);
        for (const o of w.light.whole) o.visible = false;
        // Out of the occlusion's depth while it forms (its cut body darkened the ground where nothing stood yet).
        v.model.traverse((o) => void (o instanceof Mesh && (w.ao.push([o, o.userData.noAo]), (o.userData.noAo = true))));
      }
    }
    w.age += dt;
    // Its chest follows it as it moves off (the effects hold the same point).
    w.at.copy(model).add(w.off);
    const l = w.light;
    if (l) {
      l.floor.value = v.root.position.y;
      l.edge.value = warpEdge(w.age, w.reach);
      l.gold.value = warpGold(w.age);
      // Its hand-made parts (no cut in their shader) once it is half formed.
      for (const o of l.whole) o.visible = w.age > WARP_SPARK_S + WARP_FORM_S * 0.5;
      // Its shadow once its body is all there (as the gold fades), not a whole one under a body half formed.
      if (w.age >= WARP_SPARK_S + WARP_FORM_S) for (const [o, , cast] of l.back) o.castShadow = cast;
    } else v.model.visible = w.age > WARP_SPARK_S + 0.1;
    if (w.age >= WARP_SPARK_S + WARP_FORM_S) {
      for (const o of w.worn) o.visible = true;
      w.worn.length = 0;
    }
    if (w.age >= WARP_S) this.unwarp(v);
  }

  /** Whole again: its own materials, shadows and occlusion back, the copies freed. */
  private unwarp(v: View): void {
    const w = this.warps.get(v);
    if (!w) return;
    this.warps.delete(v);
    v.model.visible = true;
    for (const o of w.worn) o.visible = true;
    if (!w.light) return;
    unflash(v);
    for (const [o, m, cast] of w.light.back) [o.material, o.castShadow] = [m, cast];
    for (const o of w.light.whole) o.visible = true;
    for (const [o, ao] of w.ao) o.userData.noAo = ao;
    w.light.mats.forEach((m) => m.dispose());
  }

  /**
   * Isdaris extensions (notice): a small light along the top of the building for each one it carries, so the building
   * that bears them reads apart from its twins; each kind its own shape and colour (équilibreur 01/12: they show, and
   * one from another). Render only; no model of their own yet.
   */
  private extensionMarks(v: View, e: Entity): void {
    // not one with a module: a building of its own beside this one
    const marked = e.exts.filter((type) => !v.extParts?.some((p) => p.type === type) && !(DEFS[type] as UpgradeDef).module);
    if ((v.extMarks?.length ?? 0) === marked.length) return;
    for (const m of v.extMarks ?? []) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as Material).dispose();
    }
    // Its world matrix brought up to date first: a building seen for the first time already carrying its extensions
    // (coming into sight, a loaded game) still stands at the origin until the next render.
    v.model.updateWorldMatrix(true, true);
    const box = new Box3().setFromObject(v.model);
    const [lo, hi] = [v.model.worldToLocal(box.min.clone()), v.model.worldToLocal(box.max.clone())];
    v.extMarks = marked.map((type, i) => {
      const [shape, color] = EXT_LOOKS[type] ?? [0, 0x5ae0ff];
      const geo = shape === 0 ? new OctahedronGeometry(0.3) : shape === 1 ? new TetrahedronGeometry(0.32) : new SphereGeometry(0.22, 12, 8);
      const m = new Mesh(geo, new MeshBasicMaterial({ color, blending: AdditiveBlending, transparent: true, opacity: 0.95, depthWrite: false }));
      // In a row over the top's middle, close together: spread along the whole width, the outer ones hung in the air.
      m.position.set((lo.x + hi.x) / 2 + (i - (marked.length - 1) / 2) * 0.7, hi.y + 0.4, (lo.z + hi.z) / 2);
      m.userData.noPick = true;
      v.model.add(m);
      return m;
    });
  }

  /**
   * The extensions modelled on the building, shown once built: the Portail's Miniportail floats over its pad and turns
   * slowly (the user 10/12: « Il lévitera et tournera lentement »), bobbing a little, at its own pace.
   */
  private extensionSpin(v: View, e: Entity, dt: number, t: number): void {
    for (const p of v.extParts!) {
      const on = e.buildLeft === 0 && e.exts.includes(p.type);
      // Being researched: it materialises where it will stand, as an Isdaris building does on its site (the user 10/12:
      // « On est plutôt dans la matérialisation »), at the research's pace. An extension is the first of its queue and
      // the only thing its building does. Cancelled or done: its own materials back.
      const rising = !on && e.buildLeft === 0 && e.queue[0] === p.type;
      if (rising) {
        if (!p.rise) {
          p.pivot.visible = true;
          p.pivot.position.y = p.y;
          p.rise = materialise(p.pivot, v.root);
        }
        materialiseStep(p.rise, Math.min(1, Math.max(0, 1 - e.trainLeft / Math.max(1, ticks((DEFS[p.type] as { buildTime: number }).buildTime)))), v.root.position.y);
      } else if (p.rise) {
        materialiseEnd(p.rise);
        p.rise = undefined;
      }
      p.pivot.visible = on || rising;
      if (p.hides) p.hides.visible = !p.pivot.visible;
      if (p.beam) p.beam.visible = on;
      if (on) for (const [i, r] of p.rings.entries()) r.o.position.y = r.y + Math.sin(t * 1.1 + i * 1.9) * 0.05 / (r.o.parent?.getWorldScale(new Vector3()).y || 1);
      if (!on || !p.beam) continue;
      p.pivot.rotation.y += dt * 0.45;
      p.pivot.position.y = p.y + Math.sin(t * 1.3 + e.id) * 0.04 / (p.pivot.parent?.getWorldScale(new Vector3()).y || 1);
    }
  }

  /**
   * Walk cycle (legs, counter-swinging arms, bob, forward lean, sway), breathing when idle,
   * aiming and recoil for gunners, a full-body swing for melee. Everything is eased so poses never snap.
   */
  /**
   * Z Plate-forme at work: its arms sweep and weld over the deck, sparks flickering at their tips, while the
   * socle in training is fabricated on it layer by layer from the deck up, a cyan line at the height laid.
   */
  private assemble(v: View, e: Entity, t: number): void {
    const type = e.buildLeft === 0 && e.queue.length && DEFS[e.queue[0]]?.kind === 'unit' ? e.queue[0] : '';
    if (v.fab && v.fab.type !== type) {
      // Finished (not cancelled): the new unit drives off from here rather than appearing outside.
      if (v.fab.total > 0 && v.fab.plane.constant >= v.fab.top - (v.fab.top - v.fab.bottom) * 0.2)
        v.handoff = {
          type: v.fab.type,
          owner: e.owner,
          at: v.fab.model.getWorldPosition(new Vector3()),
          yaw: v.model.rotation.y + v.fab.model.rotation.y,
          time: performance.now(),
          // point 432 (the user 21/12, option A): down its ramp, not straight off the deck's side
          ramp: e.type === 'plateforme' ? [v.model.localToWorld(new Vector3(0, PLATFORM_DECK, PLATFORM_RAMP_TOP)), v.model.localToWorld(new Vector3(0, 0, PLATFORM_RAMP_FOOT))] : undefined,
        };
      v.fab.model.removeFromParent();
      v.fab.line.removeFromParent();
      free(v.fab.model);
      free(v.fab.line);
      v.fab = undefined;
    }
    if (type && !v.fab) {
      const ghost = model(type, teamMaterials[e.owner] ?? teamMaterials[0]);
      ghost.scale.setScalar(UNIT_SCALE * (LOOK_SCALE[type] ?? 1));
      ghost.position.set(0, PLATFORM_DECK, 0.1); // on the deck, between the arms
      ghost.rotation.y = Math.PI * 0.15;
      v.model.add(ghost);
      v.root.updateMatrixWorld(true); // placed this frame: its world matrix may not be up to date yet
      const box = new Box3().setFromObject(ghost);
      const plane = new Plane(new Vector3(0, -1, 0), box.min.y);
      ghost.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.userData.noPick = true;
        mesh.material = cutSolid(mesh.material, plane);
      });
      const size = box.getSize(new Vector3());
      const r = Math.max(size.x, size.z) * 0.3; // round the body, inside the splayed legs
      const line = new Mesh(new RingGeometry(r * 0.94, r, 4, 1), owned(new MeshBasicMaterial({ color: 0x7ff5ff, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide })));
      line.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
      line.scale.setScalar(Math.SQRT2);
      line.userData.noPick = true;
      v.root.add(line); // goes with the building if it is destroyed
      const centre = box.getCenter(new Vector3()).sub(v.root.position);
      line.position.set(centre.x, box.min.y - v.root.position.y, centre.z);
      v.fab = { type, model: ghost, plane, line, bottom: box.min.y, top: box.max.y, total: e.trainLeft };
    }
    // the Centre de socles' welding arm at work on a research (the user, 20/12)
    const working = !!v.fab || ((e.type === 'centresocles' || e.type === 'grandetaniere') && researching(e));
    if (v.fab) {
      v.fab.total = Math.max(v.fab.total, e.trainLeft);
      const p = v.fab.total > 0 ? 1 - e.trainLeft / v.fab.total : 0;
      const h = v.fab.bottom + (v.fab.top - v.fab.bottom) * p;
      v.fab.plane.constant = h;
      v.fab.line.position.y = h - v.root.position.y + 0.01;
      (v.fab.line.material as MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.abs(Math.sin(t * 8));
    }
    v.arms?.forEach((a, i) => {
      const ease = (o: Object3D | undefined, axis: 'x' | 'y' | 'z', to: number) => {
        if (o) o.rotation[axis] += (to - o.rotation[axis]) * 0.12;
      };
      const k = i * 2.3;
      if (e.type === 'plateforme') {
        // The Plate-forme's one arm sweeps its torch to and fro over the socle on the deck, bent down onto it,
        // rocking in and out as it goes, a quick jitter at the torch while it welds.
        ease(a.upper, 'y', working ? Math.sin(t * 0.9) * 0.55 : 0);
        ease(a.upper, 'x', working ? 0.12 + Math.sin(t * 1.7) * 0.1 : 0);
        ease(a.tip, 'x', working ? 0.35 + Math.sin(t * 2.3) * 0.15 + Math.sin(t * 23) * 0.02 : 0);
        return;
      }
      ease(a.upper, 'y', working ? Math.sin(t * 1.3 + k) * 0.35 : 0);
      ease(a.upper, 'x', working ? Math.sin(t * 2.1 + k) * 0.08 : 0);
      ease(a.tip, 'x', working ? Math.sin(t * 3.7 + k) * 0.25 : 0);
      ease(a.tip, 'z', working ? Math.cos(t * 2.9 + k) * 0.2 : 0);
    });
  }

  /** The tool held and the right hand holding it, looked for once (null: none, not looked for again each frame). */
  private heldOf(v: View): View['held'] {
    if (v.held !== undefined) return v.held; // null too: `??=` looked again each frame for a model without one
    const tool = v.model.getObjectByName('held');
    const right = v.model.getObjectByName('RightHand');
    return (v.held = tool && right ? { tool, right, moved: false } : null);
  }

  /**
   * A drilling Serf: its tool runs from the right hand through the left one, its point on the ground; `held.bit` keeps
   * that point for the sparks. Done after the skeleton has moved, every frame it drills.
   */
  private holdBit(v: View): void {
    const h = this.heldOf(v);
    if (!h || !this.inView(v.root.position.x, v.root.position.z)) return;
    // Only the chains read here (hand, tool's parent), not the whole model: the same matrices, a tenth of the work.
    h.right.updateWorldMatrix(true, false);
    h.tool.parent!.updateWorldMatrix(true, false);
    // Gripped in both fists (`fistgrip`, tools/meshy/poigne.mjs): its drill pose brings the point down by itself.
    if (h.right.getObjectByName('fistgrip')) {
      h.tool.updateWorldMatrix(false, false);
      h.bit = h.tool.localToWorld((h.bit ?? new Vector3()).set(0, 0, h.tool.userData.tip as number)).setY(v.root.position.y);
      h.moved = true;
      return;
    }
    // Gripped in the right hand, swung the way the Serf faces (it turns to its field or site), its point down on the
    // ground: the haft as long as the tool is, so it reaches the ground ahead of the feet at that length.
    const r = h.right.getWorldPosition(HAND_R);
    const ahead = HAND_L.set(Math.sin(v.heading), 0, Math.cos(v.heading));
    if (ahead.lengthSq() < 1e-8) return;
    ahead.normalize();
    const len = (h.tool.userData.tip as number) * h.tool.getWorldScale(HAND_S).z;
    const drop = r.y - v.root.position.y;
    const run = Math.sqrt(Math.max(len * len - drop * drop, len * len * 0.1));
    const bit = (h.bit ??= new Vector3()).copy(r).addScaledVector(ahead, run).setY(r.y - Math.min(drop, len * 0.95));
    h.tool.position.copy(h.tool.parent!.worldToLocal(HAND_P.copy(r)));
    h.tool.lookAt(bit);
    h.moved = true;
  }

  /** The aim pose's upper body (spine and arms, its first key), over another clip's: the walk keeps its legs. */
  private aimArms(v: View): void {
    v.aimPose ??= (() => {
      const clip = v.clips!.get(CLIP.aim)!.getClip();
      const out: [Object3D, Quaternion][] = [];
      for (const t of clip.tracks) {
        const [bone, prop] = t.name.split('.');
        if (prop !== 'quaternion' || !/^(Spine0?\d?|(Left|Right)(Shoulder|Arm|ForeArm|Hand))$/.test(bone)) continue;
        const o = v.model.getObjectByName(bone);
        if (o) out.push([o, new Quaternion().fromArray(t.values as unknown as number[], 0)]);
      }
      return out;
    })();
    for (const [o, q] of v.aimPose) o.quaternion.copy(q);
  }

  /**
   * The Phalange's head, still, its eyes straight ahead whatever its body does below, walking, standing or firing (the
   * user 26/12: « Pas de mouvement de la tête », « La tête doit toujours regarder devant », « Lors du tir, la tête doit être
   * dans l'axe du tir »). Its chest (« pas de mouvement du buste non plus ») stays where the walk left it as it stops, and
   * settles in SETTLE_S while its hips come to rest at once.
   */
  private lookAhead(v: View, moving: boolean, dt: number): void {
    const look = (v.look ??= (() => {
      const head = v.model.getObjectByName('Head')!;
      const above: Object3D[] = [];
      for (let o = head.parent; o && o !== v.model; o = o.parent) above.push(o);
      // Its bearing as modelled: the face straight ahead.
      const { bones, boneInverses } = (v.model.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh).skeleton;
      const ahead = new Quaternion();
      boneInverses[bones.indexOf(head as (typeof bones)[number])].clone().invert().decompose(new Vector3(), ahead, new Vector3());
      const hips = above.findIndex((o) => o.name === 'Hips');
      return { head, above, ahead, hips, chest: new Quaternion(), from: new Quaternion(), moving, t: SETTLE_S };
    })());
    // The chest's bearing in its model's space: its lowest bone's, the others being the aim pose's.
    const low = look.above[look.hips - 1];
    LOOK_Q.identity();
    for (let i = look.hips; i < look.above.length; i++) LOOK_Q.premultiply(look.above[i].quaternion);
    LOOK_C.copy(LOOK_Q).multiply(low.quaternion);
    if (moving !== look.moving) {
      // Setting off again before it has settled, it joins the walk as quickly as its legs do.
      look.t = moving && look.t >= SETTLE_S ? SETTLE_S : 0;
      look.from.copy(look.chest);
      look.moving = moving;
    }
    look.t += dt;
    look.chest.copy(look.from).slerp(LOOK_C, MathUtils.smoothstep(look.t, 0, moving ? 0.2 : SETTLE_S));
    low.quaternion.copy(LOOK_Q.invert()).multiply(look.chest);

    this.faceAhead(look);
  }

  /** The Phalange's head turned straight ahead, whatever the bones above it do. */
  private faceAhead(look: NonNullable<View['look']>): void {
    LOOK_Q.identity();
    for (const o of look.above) LOOK_Q.premultiply(o.quaternion);
    look.head.quaternion.copy(look.ahead).premultiply(LOOK_Q.invert());
  }

  /**
   * A two-handed gun: its grip in the right hand, its barrel straight along the way the unit faces (to its foe when it
   * fires), a little raised, so the round leaves along the barrel; `kick` (0..1) jerks it back as it fires.
   */
  private holdAim(v: View, kick: number): void {
    const h = this.heldOf(v);
    if (!h || !this.inView(v.root.position.x, v.root.position.z)) return;
    // Only the chains read here (hand, tool's parent), not the whole model: the same matrices, a tenth of the work.
    h.right.updateWorldMatrix(true, false);
    h.tool.parent!.updateWorldMatrix(true, false);
    const r = h.right.getWorldPosition(HAND_R);
    const firing = kick > 0 && v.aimAt !== undefined;
    // Firing: at the foe, not only where it faces yet. Otherwise carried a little across the body (towards its left),
    // so the left hand reaches its front grip.
    const yaw = firing ? v.aimAt! : v.heading + 0.7;
    // Firing a lobbing gun: the barrel raised along the start of the grenade's arc (effects.ts lobLaunch); otherwise
    // level, a little up.
    const ahead = (firing && v.aimTo && lobLaunch(v.type, r, v.aimTo, HAND_L)) || HAND_L.set(Math.sin(yaw), 0.3, Math.cos(yaw)).normalize();
    r.addScaledVector(ahead, -0.04 * Math.min(1, kick));
    h.tool.position.copy(h.tool.parent!.worldToLocal(HAND_P.copy(r)));
    h.tool.lookAt(HAND_S.copy(r).add(ahead));
    h.moved = true;
  }

  /**
   * A two-handed gun in a body whose hands are closed on it (`poingR`, `poingL`: tools/meshy/poings.mjs): its butt beside
   * the right shoulder, one fist on the pistol grip, the other under the barrels; to fire, the body turns behind the gun,
   * the butt goes down before the shoulder and the barrels up along the lob. False: no such hands.
   */
  private holdFists(v: View, e: Entity, kick: number, dt: number): boolean {
    if (v.fists === undefined) v.fists = ((m) => {
      const [r, l] = ['Right', 'Left'].map((side) => {
        const [arm, fore, hand] = ['Arm', 'ForeArm', 'Hand'].map((n) => m.getObjectByName(side + n));
        const grip = m.getObjectByName(`poing${side[0]}`);
        return arm && fore && hand && grip ? { arm, fore, hand, grip } : undefined;
      });
      if (!r || !l) return null;
      const stance = STANCE.map(([n, axis, a, back = 0]): [Object3D, 'up' | 'side', number, number] => [m.getObjectByName(n)!, axis, a, back]);
      return { r, l, stance, fire: 0, kick: 0, clip: [...stance.map((s) => s[0]), r.arm, r.fore, r.hand, l.arm, l.fore, l.hand].map((bone) => ({ bone, q: new Quaternion() })) };
    })(v.model);
    const h = this.heldOf(v);
    if (!v.fists || !h) return false;
    const { r, l, stance, clip } = v.fists;
    for (const c of clip) c.q.copy(c.bone.quaternion);
    // A shot that waits for the barrel to be up (aimShots): raised for it, whatever has become of its foe since.
    const face = FACE_TO.get(e.id);
    const coming = face?.fires !== undefined && face.fires > performance.now() / 1000;
    if (coming) {
      v.aimAt = Math.atan2(face.x - e.x, face.y - e.y);
      (v.aimTo ??= new Vector3()).set(face.x / FP, heightAt(this.map, face.x / FP, face.y / FP) + 0.5, face.y / FP);
      kick = 0;
    }
    const firing = coming || (kick > 0 && v.aimAt !== undefined);
    // That shot's kick starts as it leaves: the cooldown's has mostly died away while the barrel went up.
    v.fists.kick = coming ? 1 : firing ? Math.max(0, v.fists.kick - dt / GUN_BACK) : 0;
    if (!coming) kick = Math.max(kick, v.fists.kick);
    const fire = (v.fists.fire = Math.max(0, Math.min(1, v.fists.fire + (firing ? dt : -dt) / GUN_UP)));
    if (!this.inView(v.root.position.x, v.root.position.z)) return true;
    if (fire > 0) {
      v.model.updateWorldMatrix(true, true);
      v.model.position.y -= STANCE_LOW * fire;
      // About the world's upright or the body's own side to side: turns about one axis leave it as it is in every bone's
      // space, so the matrices from before them all do for each.
      for (const [b, axis, a, back] of stance) {
        FIST_X.set(axis === 'up' ? 0 : Math.cos(v.heading), axis === 'up' ? 1 : 0, axis === 'up' ? 0 : -Math.sin(v.heading));
        b.quaternion.premultiply(GUN_Q.setFromAxisAngle(FIST_X.transformDirection(FIST_M.copy(b.parent!.matrixWorld).invert()), a * fire + back * Math.min(1, kick)));
      }
      if (v.look) this.faceAhead(v.look);
    }
    // Each matrix read here worked out once, then read as it stands: getWorldPosition and its like go up the whole chain
    // of parents again at every call, which was most of this function's time.
    h.tool.updateWorldMatrix(true, false); // the spine and the right arm on its way
    for (const o of [l.arm.parent!, l.arm, l.fore, l.hand]) o.updateWorldMatrix(false, false);
    const k = GUN_S.setFromMatrixScale(h.tool.matrixWorld).x;
    const from = HAND_R.setFromMatrixPosition(r.arm.matrixWorld);
    const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
    const ahead = GUN_A.set(Math.sin(v.heading + GUN_CARRY.yaw), GUN_CARRY.slope, Math.cos(v.heading + GUN_CARRY.yaw)).normalize();
    const [side, up, on] = GUN_CARRY.butt.map((x, i) => x + (GUN_FIRED.butt[i] - x) * fire);
    const out = side + GUN_CLEAR * Math.min(1, kick);
    const [[ro, ru, rb], [lo, lu, lb]] = [ELBOWS.r, ELBOWS.l];
    // The butt's place: the right is (-cos, sin).
    from.add(FIST_W.set(k * (on * sin - out * cos), k * up, k * (on * cos + out * sin)));
    // From the butt's place to the gun's origin, at its pistol grip.
    const lay = (way: Vector3) => {
      GUN_Q.setFromRotationMatrix(FIST_M.lookAt(way, FIST_W.set(0, 0, 0), FIST_U.set(0, 1, 0)));
      GUN_P.copy(BUTT).multiplyScalar(-k).applyQuaternion(GUN_Q).addScaledVector(way, -GUN_KICK * Math.min(1, kick)).add(from);
    };
    if (fire > 0) {
      // Along the start of the grenade's arc from the mouth, which the barrel's own slope moves: a few rounds settle it.
      // Turned with the body, which still comes round to its foe.
      const round = v.aimAt === undefined ? 0 : v.heading - v.aimAt;
      const up = HAND_L.set(sin, 0.12, cos).normalize();
      for (let i = 0; v.aimTo && i < 12; i++) {
        lay(up);
        const mouth = HAND_S.copy(up).multiplyScalar(k * (h.tool.userData.tip as number)).add(GUN_P);
        // Seen from the gunner, the foe is brought round to where the body looks.
        const to = HAND_P.copy(v.aimTo).sub(v.root.position).applyAxisAngle(FIST_U.set(0, 1, 0), round).add(v.root.position);
        const way = lobLaunch(v.type, mouth, to, FIST_D);
        if (!way) break;
        up.add(way).normalize(); // half the way each round: on a foe at its feet, the whole of it swung to and fro
      }
      ahead.lerp(up, fire).normalize();
    }
    lay(ahead);
    this.fistOn(r, PISTOL, k, FIST_X.set(-ro * cos - rb * sin, ru, ro * sin - rb * cos));
    this.fistOn(l, FOREGRIP, k, FIST_X.set(lo * cos - lb * sin, lu, -lo * sin - lb * cos));
    // The gun hangs from the right hand, which has moved: back to its place in the world.
    const parent = h.tool.parent!;
    for (const o of [r.arm, r.fore, r.hand]) o.updateWorldMatrix(false, false);
    if (parent !== r.hand) parent.updateWorldMatrix(false, false);
    h.tool.position.copy(GUN_P).applyMatrix4(FIST_M.copy(parent.matrixWorld).invert());
    parent.matrixWorld.decompose(IK_P, IK_R, IK_W);
    h.tool.quaternion.copy(IK_R.invert()).multiply(GUN_Q);
    h.moved = true;
    return true;
  }

  /** Two-bone IK of an arm that lays its fist on a grip of the gun (GUN_P, GUN_Q, scale k), the elbow toward `pole`. Its
   * bones' world matrices are up to date; it sets their rotations only. */
  private fistOn(a: { arm: Object3D; fore: Object3D; hand: Object3D; grip: Object3D }, on: typeof PISTOL, k: number, pole: Vector3): void {
    const s = IK_S.setFromMatrixPosition(a.arm.matrixWorld);
    const e = IK_E.setFromMatrixPosition(a.fore.matrixWorld);
    const w = IK_H.setFromMatrixPosition(a.hand.matrixWorld);
    const [l1, l2] = [e.distanceTo(s), w.distanceTo(e)];
    const spot = IK_T.copy(on.at).multiplyScalar(k).applyQuaternion(GUN_Q).add(GUN_P);
    const up = FIST_U.copy(on.up).applyQuaternion(GUN_Q);
    const palm = a.grip.position.length() * IK_W.setFromMatrixScale(a.hand.matrixWorld).x;
    const way = FIST_F.subVectors(w, e).normalize();
    // The hand goes on from the forearm, which goes to the hand: three rounds settle it.
    for (let round = 0; round < 3; round++) {
      const flat = FIST_D.copy(way).addScaledVector(up, -way.dot(up)).normalize();
      const lean = Math.max(-0.45, Math.min(0.45, Math.asin(Math.max(-1, Math.min(1, way.dot(up))))));
      const down = IK_A.copy(flat).multiplyScalar(Math.cos(lean)).addScaledVector(up, Math.sin(lean));
      const thumb = IK_B.copy(up).multiplyScalar(Math.cos(lean)).addScaledVector(flat, -Math.sin(lean));
      FIST_Q.setFromRotationMatrix(FIST_M.makeBasis(IK_P.crossVectors(thumb, down), thumb, down)).multiply(IK_R.copy(a.grip.quaternion).invert());
      const wrist = FIST_W.copy(a.grip.position).normalize().multiplyScalar(-palm).applyQuaternion(FIST_Q).add(spot);
      const to = IK_U.subVectors(wrist, s);
      const d = Math.min(to.length(), (l1 + l2) * 0.995);
      to.normalize();
      const side = IK_P.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
      const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      IK_W.copy(s).addScaledVector(to, x).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
      way.copy(s).addScaledVector(to, d).sub(IK_W).normalize();
    }
    // The bones' world rotations as they turn, from the shoulder's: upper arm onto the elbow, forearm onto the wrist.
    a.arm.parent!.matrixWorld.decompose(IK_P, ARM_P, IK_U);
    const bend = IK_Q.setFromUnitVectors(IK_A.subVectors(e, s).normalize(), IK_B.subVectors(IK_W, s).normalize());
    const upper = ARM_U.copy(bend).multiply(ARM_P).multiply(a.arm.quaternion);
    const hung = IK_A.subVectors(w, e).applyQuaternion(bend).normalize(); // the forearm, carried by the upper arm's turn
    const lower = ARM_F.copy(upper).multiply(a.fore.quaternion).premultiply(FIST_R.setFromUnitVectors(hung, way));
    // Half of the wrist's twist taken by the forearm, about its own length.
    IK_Q.copy(FIST_Q).multiply(IK_R.copy(lower).multiply(a.hand.quaternion).invert());
    const twist = 2 * Math.atan2(IK_A.set(IK_Q.x, IK_Q.y, IK_Q.z).dot(way), IK_Q.w);
    lower.premultiply(FIST_R.setFromAxisAngle(way, Math.atan2(Math.sin(twist), Math.cos(twist)) / 2));
    a.arm.quaternion.copy(ARM_P.invert()).multiply(upper);
    a.fore.quaternion.copy(upper.invert()).multiply(lower);
    a.hand.quaternion.copy(lower.invert()).multiply(FIST_Q);
  }

  /** A pole arm held in both hands: its shaft along the line from the right hand (back) through the left one (forward),
   * as the guard and the thrust put them, so the points lead. */
  private holdHast(v: View): void {
    const h = this.heldOf(v);
    const left = boneOf(v, 'LeftHand');
    if (!h || !left || !this.inView(v.root.position.x, v.root.position.z)) return;
    h.right.updateWorldMatrix(true, false);
    h.tool.parent!.updateWorldMatrix(true, false);
    left.updateWorldMatrix(true, false);
    const r = h.right.getWorldPosition(HAND_R);
    const ahead = left.getWorldPosition(HAND_L).sub(r).normalize();
    h.tool.position.copy(h.tool.parent!.worldToLocal(HAND_P.copy(r)));
    h.tool.lookAt(HAND_S.copy(r).add(ahead));
    h.moved = true;
  }

  /**
   * The left hand onto a two-handed gun's front grip, under its barrels, wherever the gun points (raised to fire, swung
   * by the walk): two-bone IK on the left arm (shoulder, elbow, wrist), the elbow kept on the side it bends to.
   */
  private leftGrip(v: View): void {
    const tool = v.held?.moved ? v.held.tool : undefined;
    if (!tool) return;
    const m = v.model;
    v.leftArm ??= (() => {
      const [arm, fore, hand] = ['LeftArm', 'LeftForeArm', 'LeftHand'].map((n) => m.getObjectByName(n));
      return arm && fore && hand ? { arm, fore, hand } : undefined;
    })();
    const a = v.leftArm;
    if (!a) return;
    // The arm's chain and the tool, not the whole model (see holdAim).
    a.arm.updateWorldMatrix(true, true);
    tool.updateWorldMatrix(true, false);
    const s = a.arm.getWorldPosition(IK_S);
    const e = a.fore.getWorldPosition(IK_E);
    const h = a.hand.getWorldPosition(IK_H);
    const l1 = e.distanceTo(s);
    const l2 = h.distanceTo(e);
    // The front grip, a third of the way to the muzzle under the barrels; held level at
    // the hip it can be out of the arm's reach: then the hand slides back under the barrels to where it reaches.
    const tip = tool.userData.tip as number;
    let t = IK_T;
    for (let k = 0.33; k >= 0.1; k -= 0.025) {
      t = tool.localToWorld(IK_T.set(0, -0.06 * tip / 0.53, k * tip / 0.53));
      if (t.distanceTo(s) <= (l1 + l2) * 0.97) break;
    }
    const to = IK_U.subVectors(t, s);
    const d = Math.min(to.length(), (l1 + l2) * 0.999);
    to.normalize();
    const side = IK_P.subVectors(e, s);
    side.addScaledVector(to, -side.dot(to));
    if (side.lengthSq() < 1e-10) side.set(0, -1, 0);
    side.normalize();
    const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const elbow = IK_W.copy(s).addScaledVector(to, Math.cos(Math.acos(cos)) * l1).addScaledVector(side, Math.sin(Math.acos(cos)) * l1);
    turnBone(a.arm, IK_A.subVectors(e, s), IK_B.subVectors(elbow, s));
    a.arm.updateMatrixWorld(true);
    const e2 = a.fore.getWorldPosition(IK_E);
    turnBone(a.fore, IK_A.subVectors(a.hand.getWorldPosition(IK_H), e2), IK_B.subVectors(t, e2));
    a.fore.updateMatrixWorld(true);
  }

  /** The tool back in the hand as the idle pose holds it, once a drilling Serf stops. */
  private letGo(v: View): void {
    const h = v.held;
    if (!h?.moved) return;
    const rest = h.tool.userData.rest as number[];
    h.tool.position.fromArray(rest, 0);
    h.tool.quaternion.fromArray(rest, 3);
    h.moved = false;
    h.bit = undefined;
  }

  /** Where a drilling Serf's tool bites the ground (world); none when it is not drilling or out of view. */
  bit(id: number): Vector3 | undefined {
    return this.views.get(id)?.held?.bit;
  }

  /** Moves a skeleton on by `dt`, or, off screen, keeps the time for when it is seen again. */
  /**
   * The Réservoir's mount turned by `yaw` and its cannon tipped on its trunnions by `up` (rad) from where its clip leaves it:
   * about the level axis across its bore.
   */
  private tipBore(bore: Object3D, b: Bore, up: number, yaw: number): void {
    bore.parent!.quaternion.setFromAxisAngle(BORE_B.set(0, 1, 0), yaw).premultiply(b.mount);
    bore.quaternion.copy(b.rest);
    bore.updateWorldMatrix(true, false);
    const along = BORE_A.setFromMatrixColumn(bore.matrixWorld, 1).normalize();
    const turn = BORE_Q.setFromAxisAngle(BORE_B.set(along.z, 0, -along.x).normalize(), -up); // about (along × up): raises it
    const parent = bore.parent!.getWorldQuaternion(BORE_P);
    bore.quaternion.copy(parent).invert().multiply(turn).multiply(parent).multiply(b.rest);
    bore.updateWorldMatrix(false, false);
  }

  /**
   * How far its mount turns and its cannon tips (rad) so that its bore lies along the way its shot sets off (`way_`, from its
   * mouth: the mouth moves with them, hence the few rounds); `off`, how far to the side the shot lies past what the mount
   * reaches. The cannon is left so.
   */
  private boreTo(bore: Object3D, b: Bore, way_: BoreWay): { up: number; yaw: number; off: number } {
    let { up, yaw } = b;
    let off = 0;
    // Close to its foe the mouth moves more than the way to it turns: each round goes only as far as the last one showed it
    // should, else the rounds swing wider and wider (755: 26 degrees off a foe 1.2 tiles away).
    const [rise, turn] = [secant(), secant()];
    for (let i = 0; i < 8; i++) {
      this.tipBore(bore, b, up, yaw);
      const way = way_(BORE_M.set(0, BORE_MOUTH, 0).applyMatrix4(bore.matrixWorld), BORE_W);
      if (!way) break;
      const at = BORE_A.setFromMatrixColumn(bore.matrixWorld, 1).normalize();
      const miss = wrapped(Math.atan2(way.x, way.z) - Math.atan2(at.x, at.z));
      const want = yaw + turn(yaw, miss);
      const past = yaw + miss;
      up += rise(up, Math.asin(way.y) - Math.asin(at.y));
      yaw = MathUtils.clamp(want, -BORE_ARC, BORE_ARC);
      off = want === yaw ? 0 : past - yaw;
    }
    this.tipBore(bore, b, up, yaw);
    return { up, yaw, off };
  }

  /** The Réservoir's jet waits for its cannon to bear: its mount to come round, and the beast if that is not enough (boreStance). */
  private boreOn(v: View, s: Shot): void {
    const bore = v.model.getObjectByName('canon');
    if (!bore) return;
    const b = boreKept(v, bore);
    const to = new Vector3(s.x2 / FP, heightAt(this.map, s.x2 / FP, s.y2 / FP) + 0.5, s.y2 / FP);
    const way: BoreWay = (mouth, out) => lobLaunch('cuve', mouth, to, out, this.landAt);
    const { yaw, off } = this.boreTo(bore, b, way);
    this.tipBore(bore, b, b.up, b.yaw);
    const wait = Math.max(Math.abs(yaw - b.yaw) / BORE_TURN, Math.abs(off) > 0.01 ? Math.abs(off) / TURN_SPEED + 0.05 : 0);
    if (wait < 0.02) return;
    Object.assign(b, { way, hold: wait + 0.1 });
    const fires = performance.now() / 1000 + wait;
    FACE_TO.set(s.id!, { x: s.x2, y: s.y2, until: fires + 0.3, fires });
  }

  /**
   * The Réservoir's cannon follows its shot (the user 31/12: « Il faut que l'angle du canon s'adapte à l'angle de tir réel du
   * projectile. »): turned to what it fights, or to where it last fired for a moment, and raised along the arc, then back.
   */
  private layBore(v: View, dt: number): void {
    const bore = v.model.getObjectByName('canon');
    if (!bore || !this.inView(v.root.position.x, v.root.position.z)) return;
    const b = boreKept(v, bore);
    const held = !!b.hold;
    b.hold = Math.max(0, (b.hold ?? 0) - dt);
    const at = v.aimAt !== undefined ? v.aimTo : undefined;
    const way: BoreWay | undefined = b.hold ? b.way : at ? (mouth, out) => lobLaunch('cuve', mouth, at, out, this.landAt) : undefined;
    const want = way ? this.boreTo(bore, b, way) : { up: 0, yaw: 0 };
    b.up += (want.up - b.up) * (1 - Math.exp(-dt * (way ? 9 : 3)));
    // Let go, it makes up what its foe gained meanwhile smoothly, following it all along.
    if (b.hold) b.lag = 0;
    else if (held && way) Object.assign(b, { lag: b.yaw - want.yaw, free: 0 });
    if (b.lag) {
      b.free! += dt;
      want.yaw += b.lag * (1 - MathUtils.smoothstep(b.free!, 0, BORE_CATCH));
      if (b.free! >= BORE_CATCH) b.lag = 0;
    }
    b.yaw += way ? MathUtils.clamp(want.yaw - b.yaw, -dt * BORE_TURN, dt * BORE_TURN) : -b.yaw * (1 - Math.exp(-dt * 3));
    this.tipBore(bore, b, b.up, b.yaw);
  }

  private pose(v: View, dt: number): void {
    if (!this.inView(v.root.position.x, v.root.position.z)) {
      v.idle = (v.idle ?? 0) + dt;
      return;
    }
    v.mixer!.update(dt + (v.idle ?? 0));
    holdShield(v.model, v.clips?.get(CLIP.idle)?.getEffectiveWeight());
    v.idle = 0;
  }

  private animate(v: View, e: Entity, dt: number): void {
    const t = performance.now() / 1000;
    const moving = e.x !== e.px || e.y !== e.py || !!v.emerge || (!v.out && offBeam(v));
    if (v.mixer) {
      // The tool goes back in the hand; a Serf still drilling has it put on the ground again below.
      this.letGo(v);
      // The arms back as the clip left them: the mixer writes a bone only when its value changes (carryTool).
      letCarry(v.model);
      const kind = e.order?.kind;
      const def = e.def as UnitDef;
      const attacking = e.cooldown > 0 && (kind === 'attack' || kind === 'attackMove' || kind === 'heal');
      const has = (role: string) => v.clips!.has(role);
      // A spell's vial thrown (throwVial): its throw played through once, facing where it goes.
      if (v.throwAt !== undefined) {
        const act = v.clips!.get(CLIP.attack);
        const k = (t - v.throwAt) * VIAL_THROW.rate;
        if (act && k < act.getClip().duration) {
          play(v, CLIP.attack, 0);
          act.time = k;
          v.model.position.y = 0;
          v.model.children[0].rotation.x = 0;
          this.pose(v, dt);
          return;
        }
        v.throwAt = v.throwTo = undefined;
      }
      if (has(CLIP.aim)) {
        // A two-handed gun (the Phalangiste's launcher): held at the hip in the aim pose whether it stands or fires, its
        // arms kept in that pose over the walk's legs, the barrel along its facing (it turns to its foe to shoot).
        const hast = CHARACTERS[e.type]?.grip === 'hast';
        // A pole arm (the Belluaire's trident): its thrust is driven by the attack's cooldown, so the lunge starts with
        // the blow (and its flame) and it is back in guard before the next.
        const thrust = !moving && attacking && hast && has(CLIP.attack);
        if (moving) play(v, CLIP.walk, (def.speed * GAME_SPEED) / (CLIP_STRIDE[e.type] / v.clips!.get(CLIP.walk)!.getClip().duration || WALK_STRIDE));
        else if (thrust) {
          const act = v.clips!.get(CLIP.attack)!;
          play(v, CLIP.attack, 0);
          act.time = Math.max(0, 1 - e.cooldown / ticks(def.attack?.cooldown ?? 1)) * act.getClip().duration;
        } else play(v, CLIP.aim, 1);
        v.model.position.y = 0;
        v.model.children[0].rotation.x = 0;
        // The arms back as the clip left them: the mixer writes a bone only when its value changes, so what holdFists set
        // stayed, and added up frame after frame.
        if (v.fists) for (const c of v.fists.clip) c.bone.quaternion.copy(c.q);
        this.pose(v, dt);
        // The Phalange's chest held as it stops too: the walk's own, fading out, twisted it for a moment.
        if (moving || v.fists) this.aimArms(v);
        if (v.fists) this.lookAhead(v, moving, dt);
        const kick = attacking ? Math.max(0.001, (e.cooldown / ticks(def.attack?.cooldown ?? 1) - 0.8) * 5) : 0;
        if (!hast && this.holdFists(v, e, moving ? 0 : kick, dt)) return;
        if (hast) this.holdHast(v);
        else this.holdAim(v, kick);
        this.leftGrip(v);
        return;
      }
      if (moving || attacking) v.stillSince = undefined;
      if (e.type === 'ankylosaure') catapultArm(v, e, attacking && !!v.model.userData.lobbing);
      const flying = soars(e);
      // A flyer with clips (the Drake): its wing beat, faster on the move, its breath as it attacks.
      // In its Mutation cocoon it lies still (the user 06/12: « le drake doit être immobile dedans »).
      if (flying) play(v, attacking && has(CLIP.attack) ? CLIP.attack : CLIP.idle, v.cocoon ? 0 : moving || attacking ? 1.3 : 1);
      else if (e.type === 'sphinx' && e.statue > 0 && e.statue <= STONE_TICKS && has(CLIP.stand)) {
        // Getting up as its stone goes (the user 22/12: « en même temps que la dissipation de l'effet pierre »), in step
        // with the ticks left: up when the sim frees it, not held a moment longer.
        play(v, CLIP.stand, 0);
        const up = v.clips!.get(CLIP.stand)!;
        up.time = up.getClip().duration * Math.min(1, Math.max(0, 1 - (e.statue - tickAlpha) / STONE_TICKS));
        v.stillSince = t;
      } else if (e.type === 'sphinx' && e.statue > 0 && has(CLIP.rest)) {
        this.sitDown(v, true); // striking too: lying as at Gizeh, only its head moves (Adrien 22/12)
      } else if (moving) {
        // A saurian's walk clip is one full stride of its own length: played so its feet keep pace with the ground.
        const stride = SAURIAN_STRIDE[e.type] ?? CLIP_STRIDE[e.type];
        const pace = stride ? (def.speed * GAME_SPEED * v.clips!.get(CLIP.walk)!.getClip().duration) / stride : (def.speed * GAME_SPEED) / WALK_STRIDE;
        // Serfs keep walking with their jackhammer when loaded (their carry clip has no legs moving).
        if (e.carry > 0 && has(CLIP.carry) && CHARACTERS[e.type]?.grip !== 'drill') play(v, CLIP.carry, pace);
        else play(v, has(CLIP.fire) && (attacking || (has(CLIP.ready) && this.nearsFoe(v, e, def))) ? CLIP.fire : CLIP.walk, pace * (WALK_PACE[e.type] ?? 1));
      } else if (attacking && v.model.userData.lobbing && has(CLIP.idle)) {
        play(v, CLIP.idle, 1); // the catapult throws (catapultArm), the beast stands still
      } else if (attacking && has(CLIP.attack) && (e.type === 'ankylosaure' || e.type === 'sphinx' || e.type === 'belluaire')) {
        // Its club swept round in time with its blows: the sweep comes across as the blow lands. The Sphinx's jaws are
        // wide open as its sand leaves (its clip is open from 0.1). The mounted Belluaire's lance is home mid-clip.
        const act = v.clips!.get(CLIP.attack)!;
        play(v, CLIP.attack, 0);
        const p = 1 - e.cooldown / ticks(def.attack?.cooldown ?? 1);
        const q = e.type === 'sphinx' ? (p + 0.1) % 1 : e.type === 'belluaire' ? (p + 0.5) % 1 : ankyClip(e, def.attack?.cooldown ?? 1);
        // Swept (cavalryCut): its clip held at the thrust's end, the rider's chest, arms and lance posed over it.
        const swept = e.type === 'belluaire' && v.model.userData.sweep;
        act.time = (swept ? 0.5 : q) * act.getClip().duration;
        // between two of the sim's ticks too: one tick is most of the blow, its lance jumped from one side to the other.
        // On from the last tick, so the blow is still drawn as the sim strikes.
        v.model.userData.sweepAt = swept ? Math.min(1, p + tickAlpha / ticks(def.attack?.cooldown ?? 1)) : 0;
      } else if (attacking && has(CLIP.attack) && CLIP_IMPACT[e.type] !== undefined) {
        // Its clip held to the sim's blows, so the bite or the cut lands as the hit does (the user 07/12: « les
        // étincelles synchrones avec le coup de scie »): at the hit, the clip is at its impact.
        const act = v.clips!.get(CLIP.attack)!;
        play(v, CLIP.attack, 0);
        const p = 1 - e.cooldown / ticks(def.attack?.cooldown ?? 1);
        act.time = ((p + CLIP_IMPACT[e.type]) % 1) * act.getClip().duration;
      } else if (e.type === 'creature' && attacking && !moving && has(CLIP.attack)) {
        // The Créature strikes with its fore claws (the user 09/12: « Elle doit attaquer avec ses pattes avant »): its attack
        // clip (tools/meshy/quadruped.py) played along the blow, reared with the claws raised through the wind-up, struck
        // down as the hit falls (0.7), then back on its feet. Range, damage and rate are the sim's, untouched.
        // Before the generic attack below, which played it on a loop out of step with the blows.
        play(v, CLIP.attack, 0);
        const strike = v.clips!.get(CLIP.attack)!;
        strike.time = strike.getClip().duration * creatureStrikeTime(blowPhase(e, creatureHold(e), tickAlpha));
      } else if (attacking && has(CLIP.attack)) {
        // One swing or cast per attack.
        const clip = v.clips!.get(CLIP.attack)!.getClip();
        play(v, CLIP.attack, def.attack ? clip.duration / (def.attack.cooldown / GAME_SPEED) : 1);
      } else if ((kind === 'gather' || kind === 'construct' || kind === 'build' || kind === 'repair') && CHARACTERS[e.type]?.grip === 'drill') {
        // Jackhammer: bent over it, both hands on the haft, its point in the ground (the drill pose, as on the Serf's
        // board); a model without that pose leans on its idle one instead.
        const bent = has(CLIP.drill);
        play(v, bent ? CLIP.drill : CLIP.idle, bent ? 1 : 0.3);
        this.pose(v, dt);
        // A light judder, not a bounce: the sparks show the work.
        v.model.position.y = Math.abs(Math.sin(t * 47 + e.id)) * 0.008;
        v.model.children[0].rotation.x = (bent ? 0 : 0.12) + Math.sin(t * 61 + e.id) * 0.006; // leaning forward, whatever the heading
        if (e.type === 'serf' && this.inView(v.root.position.x, v.root.position.z)) carryTool(v, false, true, dt); // let down to the ground by degrees
        if (bent) this.holdBit(v);
        return;
      } else if ((kind === 'gather' || kind === 'construct' || kind === 'build') && has(CLIP.work)) play(v, CLIP.work, 1.6);
      // Sat down as on its board after 3 s still, at once in stone, held still. The Sphinx lies down as at Gizeh only in
      // stone: idle it stays on its four legs (Adrien 22/12, 537: getting up from rest it slid for 1-2 s on a move order).
      else if (has(CLIP.rest) && !attacking && (e.statue > 0 || (e.type !== 'sphinx' && t - (v.stillSince ??= t) > 3))) this.sitDown(v, e.statue > 0);
      else if (attacking && !moving && TOOL_BLOWS.has(e.type)) {
        // Striking, the Serf and the Cadavre keep facing their foe (the user 07/12: « il doit continuer de regarder vers
        // sa cible lorsqu'il attaque, au lieu de tourner son torse de gauche à droite »): the idle's sway let back to its
        // first pose and held there, under the blow.
        const stance = has(CLIP.blow) ? CLIP.blow : CLIP.idle;
        play(v, stance, 0);
        const idle = v.clips!.get(stance)!;
        idle.time *= Math.max(0, 1 - dt * 6);
      } else play(v, has(CLIP.ready) && (attacking || this.nearsFoe(v, e, def)) ? CLIP.ready : CLIP.idle, attacking ? 1.4 : 0.8); // the Auxiliaire shoulders his rifle to fire
      // Its circle on the ground, its body FLY_HEIGHT over it, on every level (map.ts flyAt).
      v.model.position.y = v.fly ? (flyAt(this.map, v.root.position.x, v.root.position.z) - v.root.position.y + Math.sin(t * 1.6 + e.id) * 0.07) * v.fly : 0;
      v.model.children[0].rotation.x = 0;
      // The mixer only rewrites a bone whose clip value changed: a held pose would keep last frame's lean and pile it up.
      for (const [bone, q] of (v.model.userData.unlean as [Object3D, Quaternion][] | undefined) ?? []) bone.quaternion.copy(q);
      v.model.userData.unlean = undefined; // laid anew each frame, over the pose of that frame
      this.pose(v, dt);
      if (CHARACTERS[e.type]?.grip === 'staff') standStaff(v);
      if (e.type === 'sphinx') this.bendIntoTurn(v, dt);
      if (e.type === 'belluaire') this.sweepLance(v, e.id, attacking && !moving && v.model.userData.sweep ? ((v.model.userData.sweepAt as number | undefined) ?? 0) : undefined);
      if (e.type === 'sphinx' && e.statue > 0) this.statueHead(v, e.statue > STONE_TICKS, dt);
      else if (e.type === 'sphinx' && attacking && !moving && has(CLIP.attack)) this.spitStraight(v);
      if (SAURIAN_STRIDE[e.type]) this.keepHeadOut(v);
      if (TOOL_BLOWS.has(e.type) && !moving) toolBlow(v, e);
      if (e.type === 'serf' && this.inView(v.root.position.x, v.root.position.z)) carryTool(v, moving || !attacking, !moving, dt); // at rest as he walks
      if ((e.type === 'allosaure' || e.type === 'creature') && !moving) biteBlow(v, e);
      if (has(CLIP.ready)) this.aimRifle(v, dt);
      return;
    }
    const speed = (e.def as UnitDef).speed;
    // Z walkers: the gait follows the ground actually covered, so feet stay planted whatever the speed.
    const gait = v.gait && stepGait(v, dt);
    const phase = gait ?? t * speed * 4.2 + e.id;
    for (const w of v.wheels ?? []) {
      if (!w.heavy) {
        w.o.rotation.x = (gait ?? 0) / w.r;
        continue;
      }
      // The Discobole's wheel has weight (the user 14/12: « ajouter un peu d'inertie »): it gathers speed when the unit
      // sets off and coasts down when it stops, about a third of a second each way; rolling steadily it keeps pace with
      // the ground, no slip.
      const g = gait ?? 0;
      const want = dt > 0 ? (g - (w.at ?? g)) / dt / w.r : 0;
      w.spin = (w.spin ?? 0) + (want - (w.spin ?? 0)) * Math.min(1, dt / WHEEL_LAG);
      w.turn = (w.turn ?? 0) + w.spin * dt;
      w.at = g;
      w.o.rotation.x = w.turn;
    }
    if (v.rotors) {
      // Fans race while flying somewhere and idle down when it hovers in place.
      // The Caserne volante keeps its rotors racing: it holds a whole building up.
      // The Char Pégase's side propellers: still on the ground, spinning once it has taken off, slowly enough for six
      // blades to read as turning forward down to 30 frames a second (under half a blade's step a frame).
      // The Bourdon's and Dirigeable's propellers, on the balloon's long axis: driving it along, idling slow once it stops.
      const pegase = e.type === 'pegase';
      const airship = e.type === 'bourdon' || e.type === 'dirigeable';
      // The Conseil Itinérant's four rotors, two crossed blades each (the user 30/12: they turn): slow enough for four arms
      // to read as turning forward at 30 frames a second, a little faster as it flies off (provisional rates).
      const council = e.type === 'conseilitinerant';
      v.rotors.spin += ((pegase ? (e.airborne ? 14 : 0) : council ? (moving ? 12 : 7) : moving ? 28 : e.type === 'casernevol' ? 24 : airship ? 2.5 : 7) - v.rotors.spin) * Math.min(1, dt * 1.5);
      for (const r of v.rotors.list) r.rotation[airship ? 'x' : 'y'] += v.rotors.spin * dt * (e.type === 'bourdon' ? -1 : 1); // its bow is -x, its blades pitched for +x
    }
    if (e.type === 'casernevol') {
      // A flying building pitches and rolls a little on its rotors, more as it speeds along.
      const sway = moving ? 1.6 : 1;
      v.model.rotation.x = sway * 0.04 * Math.sin(t * 0.9 + e.id);
      v.model.rotation.z = sway * 0.035 * Math.sin(t * 0.67 + e.id * 1.7);
    }
    // A Z socle fights with the weapon module mounted on it, not its default machine gun: its reach and pace.
    const a = (e.kit && WEAPONS[e.kit]?.attack) || (e.def as UnitDef).attack;
    // A Z drone mining leans into the crystal with a drill's judder (the sparks come from main.ts).
    // (not the Drone built in Blender: its arm does the work, droneArm)
    const mining = e.type === 'drone' && !moving && e.order?.kind === 'gather' && e.order.phase === 'mine' && !v.model.getObjectByName('zepaule');
    const fighting = !!a && !moving && e.cooldown > 0 && (e.order?.kind === 'attack' || e.order?.kind === 'attackMove');
    // (at most 1: a cooldown held longer than the weapon's own, as the spell bench holds them, threw the Char Pégase's
    // hull ten tiles off on its recoil, the user 07/12 « le Char Pégase visé semble disparaître dans le plan large »)
    const fired = fighting && a ? Math.min(1, e.cooldown / ticks(a.cooldown)) : 0;
    if (v.weapon?.rings) pulseRings(v.weapon.rings, fighting, fired, lasing(e.id, v.weapon.rings));
    const melee = !!a && isMelee(a);
    // A turret turns to its foe while it fights, and back to the front after (the Char Pégase's: aimWeapon).
    const turret = turretOf(v.model);
    if (turret && !turret.userData.hinge) {
      const aim = v.aimAt !== undefined ? Math.atan2(Math.sin(v.aimAt - v.heading), Math.cos(v.aimAt - v.heading)) : 0;
      const d = Math.atan2(Math.sin(aim - turret.rotation.y), Math.cos(aim - turret.rotation.y));
      turret.rotation.y += Math.max(-dt * 2.5, Math.min(dt * 2.5, d));
    }
    rollTracks(v);
    if (v.cart) {
      // The Réservoir hauled along: its wheels roll the ground covered, its pullers' legs stride with it, the vat
      // rocks on the cart; throwing, the alchemist pumps his lever down as the bomb leaves.
      const c = v.cart;
      const { x, z } = v.root.position;
      const d = Number.isNaN(c.x) ? 0 : Math.hypot(x - c.x, z - c.z);
      c.x = x;
      c.z = z;
      if (d < 1) c.roll += d;
      for (const w of v.wheels ?? []) w.o.rotation.x = c.roll / w.r;
      for (const l of c.legs) l.o.rotation.x += ((moving ? Math.sin(c.roll * 9 + l.phase) * 0.6 : 0) - l.o.rotation.x) * 0.35;
      if (c.vat) {
        c.vat.rotation.z += ((moving ? Math.sin(c.roll * 4.5) * 0.035 : 0) - c.vat.rotation.z) * 0.2;
        c.vat.rotation.x += ((moving ? Math.sin(c.roll * 9) * 0.015 : 0) - c.vat.rotation.x) * 0.2;
      }
      // fired: 1 as it throws, then down to 0 before the next; the stroke: down hard, back up slowly.
      const stroke = fighting ? (fired > 0.85 ? 1 : fired > 0.5 ? (fired - 0.5) / 0.35 : 0) : 0;
      if (c.lever) c.lever.rotation.x = -0.75 * stroke;
      if (c.pumper) c.pumper.rotation.x = 0.22 * stroke;
    }
    const ease = (o: Object3D | undefined, axis: 'x' | 'y' | 'z', target: number, rate = 0.25) => {
      if (o) o.rotation[axis] += (target - o.rotation[axis]) * rate;
    };
    // A shredder holds its saw up and lowers it to the ground in front to cut, spinning hard.
    const reach = v.weapon?.reach;
    if (v.weapon?.arm) ease(v.weapon.arm, 'x', reach === undefined ? (fighting ? 0.3 : -0.45) : reach - (fighting ? 0 : 0.35), 0.12);
    if (v.weapon?.saw) {
      // The blade's inertia: about 1 s to reach full speed when the fight starts, 1 s to wind down to a stop after.
      const w = v.weapon, target = fighting ? SAW_SPIN : 0;
      w.spin = (w.spin ?? 0) + Math.sign(target - (w.spin ?? 0)) * Math.min(Math.abs(target - (w.spin ?? 0)), SAW_SPIN * dt);
      w.saw!.rotation.x += dt * w.spin;
    }
    const step = moving ? Math.sin(phase) : 0;
    ease(v.limbs.legL, 'x', step * 0.75);
    ease(v.limbs.legR, 'x', -step * 0.75);
    ease(v.limbs.armL, 'x', fighting && !melee ? -0.9 : -step * 0.6);
    let armR = moving ? step * 0.35 : 0;
    if (fighting && !melee) armR = -0.8 - (fired > 0.8 ? (fired - 0.8) * 2 : 0); // shouldered weapon, kick on each shot
    if (melee && fighting) armR = fired > 0.7 ? -2.4 * (1 - fired) / 0.3 + 0.6 : -2.2 * fired; // wind up, then hack down
    ease(v.limbs.armR, 'x', armR, melee ? 0.45 : 0.25);
    // Insect gait: alternating tripods (diagonal pairs on four legs); a leg lifts while it swings forward.
    for (const [i, l] of (v.limbs.insect ?? []).entries()) {
      if (l.ik) continue; // walked by walk(), once the body is posed
      const ph = phase + l.group * Math.PI;
      // Each side sweeps its foot forwards while lifted (cos > 0), backwards while planted.
      ease(l.o, 'y', moving ? -l.side * Math.sin(ph) * GAIT_SWING : Math.sin(t * 1.3 + i * 2.1 + e.id) * 0.03, moving ? 0.7 : 0.2);
      ease(l.o, 'z', moving ? l.side * Math.max(0, Math.cos(ph)) * 0.4 : 0, moving ? 0.7 : 0.2);
    }
    const body = v.model.children[0];
    // Body: bounce twice per stride, lean into the walk, sway from side to side, breathe at rest.
    // Hovering robots float; walkers bounce with their stride.
    const flying = soars(e);
    let hover = v.fly ? (flyAt(this.map, v.root.position.x, v.root.position.z) - v.root.position.y + Math.sin(t * 1.6 + e.id) * 0.07) * v.fly : e.type === 'moissonneur' ? 0.12 + Math.sin(t * 2.5 + e.id) * 0.04 : 0;
    if (e.type === 'moissonneur') {
      reaperArms(v, e);
    }
    if (e.type === 'orbemob') orbCharge(v, e, dt);
    if (e.type === 'drone') droneArm(v, e, dt);
    // A Caserne volante lifting off: its rotors spool up on the spot while it shudders, then it tears free and climbs,
    // slowly at first, and settles gently at its cruising height (the user 07/12: no jolt there), its hover's bob
    // faded in on the way so it carries on from there without a jump.
    if (v.flight?.kind === 'up') {
      const f = v.flight;
      f.age += dt;
      const rise = Math.max(0, Math.min(1, (f.age - SPOOL_S) / CLIMB_S));
      const up = rise * rise * rise * (rise * (rise * 6 - 15) + 10); // smootherstep: no speed at either end
      hover = (flyAt(this.map, v.root.position.x, v.root.position.z) - v.root.position.y) * up + Math.sin(t * 1.6 + e.id) * 0.07 * up + (rise < 1 ? Math.sin(t * 41 + e.id) * 0.012 * (1 - rise) : 0);
      v.model.position.y = hover;
      v.model.rotation.z += Math.sin(rise * Math.PI) * 0.04;
      if (f.age > SPOOL_S + CLIMB_S) v.flight = undefined;
    }
    // Wheeled robots rumble over the ground rather than bounce; so do the Humans' tracked machines.
    const rolling = !!v.wheels || TRACKED.has(e.type);
    // Walkers with knees crouch as they walk, and rise a little on each step.
    const crouch = moving && v.limbs.insect?.[0]?.ik ? -v.gait!.crouch : 0;
    // A made-up skeleton (the Dieux) bobs, sways and leans at its hips, its circle left on the ground.
    const bob = hover + crouch + (LIFT[e.type] ?? 0) + (hover || v.rig || v.baked ? 0 : moving ? (rolling ? Math.abs(Math.sin(t * 31 + e.id)) * 0.006 : Math.abs(Math.sin(phase)) * (v.gait?.turn ? 0.008 : 0.045)) : Math.sin(t * 2 + e.id) * 0.008);
    // Tracks jolting over the ground: the hull bucks and rocks as it goes.
    const jolt = moving && TRACKED.has(e.type) && !flying ? Math.abs(Math.sin(t * 9 + e.id)) * 0.018 + Math.abs(Math.sin(t * 23 + e.id * 3)) * 0.007 : 0;
    v.model.position.y += (bob + jolt - v.model.position.y) * 0.4;
    // The heavy Mastodonte rolls and pitches a little as it hangs in the air, more slowly than the light flyers.
    const heavy = e.type === 'mastodonte' ? 1 : 0;
    // A walker on knees rides its legs: a slight nose-down, rocking with each step the legs take, not a set lean.
    const legged = !!v.limbs.insect?.[0]?.ik;
    ease(body, 'x', mining ? 0.22 + Math.sin(t * 53 + e.id) * 0.02 : moving && !v.rig && !v.baked && !LEVEL.has(e.type) ? (rolling ? 0.04 : v.gait?.turn ? Math.sin(phase * 2) * 0.008 : legged ? 0.035 + Math.sin(phase * 2) * 0.025 : 0.14) : fighting && !melee && e.type !== 'conseilitinerant' ? 0.06 : 0, mining ? 0.5 : 0.15);
    if (heavy && flying) body.rotation.x += (Math.sin(t * 0.6 + e.id * 2) * 0.035 - (moving ? 0.06 : 0)) * 0.15; // nose down as it flies off
    if (moving && TRACKED.has(e.type) && !flying) body.rotation.x += Math.sin(t * 4.5 + e.id) * 0.03 * 0.4; // rocking fore and aft
    // Flyers bank into their turns instead of swaying.
    const turn = Math.atan2(Math.sin(v.target - v.heading), Math.cos(v.target - v.heading));
    ease(body, 'z', LEVEL.has(e.type) ? 0 : flying ? Math.max(-0.5, Math.min(0.5, -turn * 0.8)) + heavy * Math.sin(t * 0.8 + e.id) * 0.035 : moving && !rolling && !v.rig && !v.baked ? Math.sin(phase) * (v.gait?.turn ? 0.012 : legged ? 0.035 : 0.05) : 0, flying ? 0.08 : 0.2);
    // Not Thor: his whole swing is his own (hammer), a twist would carry the hammer's head off where it lands. Not the
    // Minotaure either: the whole body turning swung his planted feet round with it (the user, 04/12); his chest turns
    // alone (STRIKES twist).
    ease(body, 'y', melee && fighting && !v.weapon && e.type !== 'thor' && e.type !== 'minotaure' ? (fired - 0.5) * 0.8 : 0, 0.3);
    // Recoil on each shot; none for a blade (a socle's Déchiqueteur keeps its body still as it cuts).
    const kick = fighting && !melee && fired > 0.8 ? (fired - 0.8) * 0.3 : 0;
    body.position.z += (-kick - body.position.z) * 0.5;
    if (v.gait?.turn) scuttle(v, dt, moving, this.inView(v.root.position.x, v.root.position.z), (x, z) => heightAt(this.map, x, z));
    else if (v.limbs.insect?.[0]?.ik) walk(v, dt, moving, this.inView(v.root.position.x, v.root.position.z));
    if (WEIGHTY[e.type] && this.inView(v.root.position.x, v.root.position.z)) drift(v, WEIGHTY[e.type], dt);
    if (v.baked && !v.dive && this.inView(v.root.position.x, v.root.position.z)) v.baked.walk(v.root.position.x, v.root.position.z, dt, moving, v.model.scale.x);
    if (v.rig && !v.dive && this.inView(v.root.position.x, v.root.position.z)) {
      if (v.rig.spec.inertia) drift(v, v.rig.spec.inertia, dt, v.rig.spec.lag, v.rig.spec.bounce);
      floatBack(v);
      stepRig(v.rig, v.root.position.x, v.root.position.z, dt, t, moving, turn, fighting);
      if (v.rig.spec.kind === 'roots' && v.rig.spec.sway) trunkFx(v.model, v.rig);
      // An arm stretched out to cast (Effects, the Prêtresse's Dissipation): out in 0.15 s, back in 0.3.
      const casting = CASTING.get(e.id);
      if (casting && v.rig.arms[1]) v.rig.arms[1].rotation.x = -1.5 * Math.min(1, (0.8 - casting) / 0.15, casting / 0.3);
      // An arm raised a moment as she heals (Effects.holyLight): up in 0.2 s, held, back down in 0.35.
      const raising = RAISING.get(e.id);
      if (raising) {
        // her chest leaning back, face and staff lifted to the sky; not her arm, whose bone drags the shawl out of shape
        const up = Math.min(1, (0.9 - raising) / 0.2, raising / 0.35);
        v.rig.torso.rotation.x = -0.3 * up;
      }
      if (e.type === 'gaia') {
        // under her body, which trails her place (drift)
        this.grass.sow(e.id, v.root.position.x + v.model.position.x, v.root.position.z + v.model.position.z, v.heading, v.rig.scale, v.rig.walk, t);
      }
      const crown = v.model.userData.crown as Object3D | undefined;
      // The Minotaure Roi's crown follows its head (the user, 2026-12-02): where the torso bone carries its offset (model
      // frame). Only where: it stays level on the skull, as the bone's lean stood it on end when the Roi walked or struck.
      if (crown?.visible && crown.userData.offset) {
        CROWN_M.multiplyMatrices((crown.userData.frame as Object3D).matrix, v.rig.torso.matrixWorld).multiply(crown.userData.offset as Matrix4);
        crown.matrix.compose(CROWN_P.setFromMatrixPosition(CROWN_M), CROWN_LEVEL, CROWN_SCALE);
      }
    }
  }

  /**
   * A Z weapon module turns on its socle's back (or its building's mount) to what it shoots, so the shot leaves its
   * muzzle in line: towards its last shot's target, or the foe it is closing on or fighting; back to the front after a
   * while, away from its Pod for a Tourelle turned to it (TOWER_PORT). So does a building's own gun (the Tourelle's
   * zturret), a little slower. Render only.
   */
  private aimWeapon(v: View, o: Object3D, pace: number, e: Entity, world: World, foe: Entity | undefined, dt: number): void {
    const ud = o.userData;
    const now = performance.now();
    const at = (f: Entity) => ([ud.aim, ud.aimAt] = [[f.x / FP, f.y / FP, this.aimHeight(v, f.x, f.y, flies(f))], now]);
    this.takeShot(v, o, e.id, world, now);
    const held = now < (ud.hold ?? 0);
    const swings = v.weapon?.name === 'zw_flammes' && held;
    if (swings) pace = FLAME_SWING;
    const fires = FACE_TO.get(e.id)?.fires;
    const coming = (fires ?? 0) > now / 1000 + dt; // its body still coming round (comeRound): nothing leaves it this frame
    if (coming) pace = 20;
    const onShot = held && !swings && !coming && (v.weapon?.spindle === undefined || fires !== undefined);
    // from before its first shot: its foe nearly in reach (v.aimAt); a building looks for one itself, five times a second,
    // then keeps to the one it shoots (ud.on, takeShot)
    if (held) ud.aimAt = now;
    else if (foe && (e.cooldown > 0 || v.aimAt !== undefined)) at(foe);
    else if (e.def.kind === 'building' && e.cooldown === 0 && e.buildLeft === 0 && world.tick !== ud.looked && (world.tick + e.id) % 4 === 0) {
      ud.looked = world.tick;
      const a = world.weapon(e);
      ud.on = a && world.enemyNear(e, (a.range + 1.5) * FP, true)?.id;
    }
    // a Lance-flammes keeps on its foe all along its jet (the user 23/12: « OK et OK pour le suivi en continu »)
    const on = ud.on === undefined || !(swings || (!held && e.def.kind === 'building')) ? undefined : world.entities.get(ud.on);
    if (on && on.hp > 0 && Math.hypot(on.x - e.x, on.y - e.y) < (swings ? 5 : 12) * FP) at(on);
    const aiming = ud.aim && now - ud.aimAt < 2500 && o.parent;
    const folded = ud.tail && o.parent ? this.raiseTail(o, aiming ? ud.aim : undefined, dt) : 0;
    const want = aiming ? this.gunYaw(o, ud.aim)
      : TOWER_PORT[e.type] && v.model.userData.turn !== undefined ? Math.PI : 0;
    const yaw0 = (ud.yaw0 as number | undefined) ?? 0;
    const d = ud.arc ? want - o.rotation.y : Math.atan2(Math.sin(want - (o.rotation.y - yaw0)), Math.cos(want - (o.rotation.y - yaw0))); // `arc`: never round by the back
    const k = folded && !aiming ? folded : Math.min(1, dt * pace); // back to rest with its tail
    o.rotation.y += onShot ? d : d * k; // on its shot while it lasts, its unit swaying under it
    const hinge = ud.hinge as Object3D | undefined;
    const tilt = hinge ? (aiming ? -this.gunPitch(o, hinge, ud.aim) : 0) - hinge.rotation.x : 0;
    if (hinge) hinge.rotation.x += tilt * (onShot ? 1 : k);
    ud.off = onShot ? undefined : [d * (1 - k), tilt * (1 - k)];
  }

  /** Where a gun points as it is turned now (world), at its foe's distance: its foe once it is on it. */
  gunPoint(id: number): Vector3 | undefined {
    const o = this.views.get(id)?.weapon?.o;
    const ud = o?.userData;
    if (!o || !ud?.aim) return undefined;
    const [yaw, tilt] = (ud.off as [number, number] | undefined) ?? [0, 0];
    const axle = ((ud.hinge as Object3D | undefined) ?? o).getWorldPosition(new Vector3());
    const to = new Vector3(ud.aim[0], ud.aim[2], ud.aim[1]).sub(axle);
    const far = Math.hypot(to.x, to.z);
    to.y = far * Math.tan(Math.atan2(to.y, far) + tilt); // (its hinge turns down as it grows)
    return to.applyAxisAngle(Y_AXIS, -yaw).add(axle);
  }

  /** How high (world) a gun aims at what stands at (x, y) (fixed point): where its shot goes (effects.ts shot, collect). */
  private aimHeight(v: View, x: number, y: number, air: boolean): number {
    return heightAt(this.map, x / FP, y / FP) + (v.weapon?.name === 'zw_flammes' ? 0.4 : 0.5) + (air ? airLift(this.map, x / FP, y / FP) : 0);
  }

  /** The tick's first shot of `id`, if any (an Arc's next ones leap on from it): what its gun points at while it lasts. */
  private takeShot(v: View, o: Object3D, id: number, world: World, now: number): boolean {
    const s = world.shots.find((q) => q.id === id);
    if (!s) return false;
    if ((v.weapon?.name === 'zw_flammes' || world.entities.get(id)?.def.kind === 'building') && o.userData.shotTick !== world.tick)
      for (const f of world.entities.values()) if (f.x === s.x2 && f.y === s.y2) o.userData.on = f.id;
    Object.assign(o.userData, { aim: [s.x2 / FP, s.y2 / FP, this.aimHeight(v, s.x2, s.y2, !!s.air2)], aimAt: now });
    if (o.userData.shotTick !== world.tick) [o.userData.shotTick, o.userData.hold] = [world.tick, now + (HOLDS[v.weapon?.name ?? ''] ?? 0) * 1000];
    return true;
  }

  /** Strikes with the tail that holds a gun as it aims low (TAIL_UP), and keeps the gun at its end; how much of its stroke
   * it gave back (0: none). */
  private raiseTail(o: Object3D, aim: [number, number, number] | undefined, dt: number): number {
    const { rest } = o.userData as { rest: Vector3 };
    let up = 0;
    if (aim) {
      const p = o.parent!.worldToLocal(new Vector3(aim[0], aim[2], aim[1])).sub(rest);
      const down = Math.atan2(-p.y, Math.hypot(p.x, p.z));
      up = MathUtils.clamp((down - TAIL_UP.from) / (TAIL_UP.full - TAIL_UP.from), 0, 1);
    }
    const was = (o.userData.stroke as number | undefined) ?? 0;
    const stiff = up > was ? TAIL_UP.strike : TAIL_UP.rest;
    const speed = (o.userData.strokeSpeed as number | undefined) ?? 0;
    const pull = speed + stiff * (was - up);
    const left = Math.exp(-stiff * dt);
    const stroke = up + (was - up + pull * dt) * left;
    Object.assign(o.userData, { stroke, strokeSpeed: (speed - stiff * pull * dt) * left });
    this.bendTail(o, stroke);
    return was > 0.01 && stroke < was ? 1 - stroke / was : 0;
  }

  /** Bends the tail that holds a gun `stroke` of the way from its rest to its strike, the gun at its end. */
  private bendTail(o: Object3D, stroke: number): void {
    const { tail, end } = o.userData as { tail: Object3D[]; end: Vector3 };
    for (const j of tail) j.rotation.x = MathUtils.lerp(j.userData.idle, j.userData.strike, stroke);
    // from the last joint back to the root, each turned about its own place
    o.position.copy(end);
    o.position.y -= TAIL_SET * (1 - stroke);
    for (let i = tail.length - 1; i >= 0; i--) o.position.applyEuler(tail[i].rotation).add(tail[i].position);
  }

  /** A nose module's turn and tilt to `aim` (gunTurn), its axle at its mount's place. */
  private noseTurn(o: Object3D, aim: [number, number, number]): [yaw: number, tilt: number] {
    return gunTurn(o.parent!.worldToLocal(new Vector3(aim[0], aim[2], aim[1])).sub(o.position), o.userData.aimed as Aim);
  }

  /** The turn that points a gun at `aim` (world x, z, height), in its own mount's frame. */
  private gunYaw(o: Object3D, aim: [number, number, number]): number {
    if (o.userData.aimed) return this.noseTurn(o, aim)[0];
    const [x, z] = aim;
    const p = o.parent!.worldToLocal(new Vector3(x, o.getWorldPosition(new Vector3()).y, z)).sub(o.position).applyAxisAngle(X_AXIS, -((o.userData.lean as number | undefined) ?? 0));
    const yaw = Math.atan2(p.x, p.z);
    const arc = (o.userData.arc as number | undefined) ?? Math.PI;
    return o.userData.yawMost === undefined ? MathUtils.clamp(yaw, -arc, arc) : 0; // a flyer's racks, held to its hull
  }

  /** The tilt (up positive) that points a gun's barrel at `aim` (world x, z, height), no steeper than its hull lets it. */
  private gunPitch(o: Object3D, hinge: Object3D, aim: [number, number, number]): number {
    if (o.userData.aimed) return this.noseTurn(o, aim)[1];
    const p = hinge.parent!.worldToLocal(new Vector3(aim[0], aim[2], aim[1])).sub(hinge.position);
    const low = o.userData.low as number[];
    const turn = (o.rotation.y / (2 * Math.PI)) * low.length;
    const under = (k: number) => low[((Math.floor(turn) + k) % low.length + low.length) % low.length];
    const over = (hinge.userData.tip as number[] | undefined)?.[1] ?? 0; // its bore this high over its hinge (the Char Pégase's)
    const tilt = Math.atan2(p.y, Math.hypot(p.x, p.z)) - Math.asin(Math.min(1, over / p.length()));
    return Math.min(o.userData.up as number, Math.max(MathUtils.lerp(under(0), under(1), turn - Math.floor(turn)), tilt));
  }

  /** A tick's shots, before the effects read their muzzles (effects.ts collect): each gun that turns is brought onto its
   * target at once, so a first shot on a foe already in reach leaves in line too, not the way the gun was resting. */
  aimShots(world: World): void {
    // Apollon's arrow to the one the sim struck, not the foe of the last frame drawn (backlog 558).
    for (const s of world.shots) {
      const v = s.id === undefined || s.to === undefined ? undefined : this.views.get(s.id);
      const foe = v?.type === 'apollon' ? this.views.get(s.to!) : undefined;
      if (foe) this.aimBow(v!, foe);
      if (v?.type === 'auxiliaire' && s.kind === 'ranged') this.shoulder(v, s);
      if (v?.type === 'bourdon') this.bowOn(v, s);
      if (v?.type === 'cuve') this.boreOn(v, s);
      const bow = v?.type === 'plesiosaure' && this.bowOf(v);
      if (bow) this.loose(v!, bow, s);
    }
    const now = performance.now();
    for (const id of new Set(world.shots.map((s) => s.id))) {
      const v = id === undefined ? undefined : this.views.get(id);
      // The Phalange's first grenade waits for its barrel to be up and its body round (holdFists), not leaving from the hip.
      if (v?.fists) {
        const [e, s] = [world.entities.get(id!), world.shots.find((s) => s.id === id)!];
        const off = e ? Math.atan2(s.x2 - e.x, s.y2 - e.y) - v.heading : 0;
        const wait = Math.max((1 - v.fists.fire) * GUN_UP, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) / TURN_SPEED);
        if (wait > 0.01) FACE_TO.set(id!, { x: s.x2, y: s.y2, until: now / 1000 + wait + 0.05, fires: now / 1000 + wait });
        continue;
      }
      const o = v?.weapon ? (v.weapon.pivot ? undefined : v.weapon.o) : (v?.model.userData.turret as Object3D | null | undefined);
      if (!v || !o?.parent) continue;
      const ud = o.userData;
      const firing = v.weapon?.name === 'zw_flammes' && now < (ud.hold ?? 0); // its jet never stopped: it swings (aimWeapon)
      if (!this.takeShot(v, o, id!, world, now) || firing) continue;
      const e = world.entities.get(id!);
      const wait = e ? this.comeRound(o, e) : 0;
      if (wait > 0) {
        const fires = now / 1000 + wait;
        FACE_TO.set(id!, { x: ud.aim[0] * FP, y: ud.aim[1] * FP, until: fires + 0.3, fires });
        ud.hold += wait * 1000;
        continue;
      }
      o.rotation.y = ((ud.yaw0 as number | undefined) ?? 0) + this.gunYaw(o, ud.aim);
      if (ud.hinge) ud.hinge.rotation.x = -this.gunPitch(o, ud.hinge, ud.aim);
      ud.off = undefined;
    }
  }

  /** The Bourdon's rockets wait for its bow, and the tube in it, to come round to what it shoots. */
  private bowOn(v: View, s: Shot): void {
    const [dx, dy] = [s.x2 - s.x1, s.y2 - s.y1];
    const turn = Math.atan2(dx, dy) - v.heading;
    const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) - 0.1;
    if (off <= 0 || Math.hypot(dx, dy) < 0.25 * FP) return; // right over its foe, it keeps its way
    const fires = performance.now() / 1000 + off / TURN_SPEED;
    FACE_TO.set(s.id!, { x: s.x2, y: s.y2, until: fires + 0.3, fires });
  }

  /**
   * How long (s) a unit's body takes to come round until its nose gun, which only turns so far, or its racks, held to its
   * hull, can point at what it shoots; 0 if they do already (486). Its shot is drawn then (effects.ts collect), not at
   * once out of its nose and back through its body. One on the move with no foe (a Réparateur mending as it goes) keeps
   * its way.
   */
  private comeRound(o: Object3D, e: Entity): number {
    const { yawMost, aim, arc } = o.userData as { yawMost?: number; aim: [number, number, number]; arc?: number };
    if (arc) {
      const p = o.parent!.worldToLocal(new Vector3(aim[0], aim[2], aim[1])).sub(o.position);
      return Math.max(0, Math.abs(Math.atan2(p.x, p.z)) - arc) / TURN_SPEED;
    }
    const fights = e.order?.kind === 'attack' || e.order?.kind === 'attackMove';
    if (yawMost === undefined || (!fights && (e.x !== e.px || e.y !== e.py)) || Math.hypot(aim[0] - e.x / FP, aim[1] - e.y / FP) < 0.25) return 0;
    const off = noseOff(o, aim);
    return off && (off - Math.min(yawMost, NOSE_AIM.yaw)) / TURN_SPEED;
  }

  /** The foe a unit fights, as drawn: named, picked by itself, or met on an attack-move. */
  private foeView(e: Entity): View | undefined {
    return e.order?.kind === 'attack' || e.order?.kind === 'attackMove' ? this.views.get(e.order.target) : undefined;
  }

  /** Within a tile and a half of firing at its foe: the Auxiliaire's rifle goes up before his first shot, not under it. */
  private nearsFoe(v: View, e: Entity, def: UnitDef): boolean {
    const foe = this.foeView(e), d = foe && DEFS[foe.type];
    if (!d || !def.attack) return false;
    const near = def.attack.range + def.radius + (d.kind === 'unit' ? d.radius : (d as BuildingDef).size / 2) + 1.5;
    return Math.hypot(foe!.root.position.x - v.root.position.x, foe!.root.position.z - v.root.position.z) < near;
  }

  /**
   * The Auxiliaire's barrel on the line of his shot, his foe higher, lower or close (the user 25/12: « Toujours faire en
   * sorte que le canon soit aligné avec l'axe du tir »): his back bends, head, arms and rifle with it, over the clip
   * that has the rifle up. `shot`: where a shot now leaving goes, the rifle up and on it at once.
   */
  private aimRifle(v: View, dt: number, shot?: Vector3): void {
    const ud = v.model.userData;
    const [gun, ...back] = ['held', 'Spine02', 'Spine01', 'Spine'].map((n) => boneOf(v, n));
    if (!gun || back.some((b) => !b?.parent) || !this.inView(v.root.position.x, v.root.position.z)) return;
    if (shot) ud.rifleAt = shot;
    else if (v.aimAt !== undefined && v.aimTo) ud.rifleAt = v.aimTo.clone();
    const was = (ud.rifleOn as number | undefined) ?? 0;
    const on = (ud.rifleOn = shot ? 1 : was + ((v.aimAt === undefined ? 0 : 1) - was) * Math.min(1, dt * 10));
    const up = [CLIP.ready, CLIP.fire].reduce((w, n) => w + (v.clips!.get(n)?.getEffectiveWeight() ?? 0), 0);
    const k = on * Math.min(1, up);
    if (k < 1e-3 || !ud.rifleAt) return;
    const at = ud.rifleAt as Vector3;
    const spine = back as Object3D[];
    const rest = spine.map((b) => b.quaternion.clone());
    ((ud.unlean ??= []) as [Object3D, Quaternion][]).push(...spine.map((b, i): [Object3D, Quaternion] => [b, rest[i]]));
    v.model.updateWorldMatrix(true, true);
    const line = () => at.clone().sub(gun.getWorldPosition(new Vector3())).normalize();
    // the rifle moves as his back turns: a few rounds bring it on the line, each bone its share of what is left
    for (let round = 0; round < 3; round++)
      spine.forEach((b, i) => {
        const from = gun.getWorldDirection(new Vector3());
        turnBone(b, from, from.clone().lerp(line(), 1 / (spine.length - i)));
        b.updateWorldMatrix(false, true);
      });
    if (k < 1) spine.forEach((b, i) => b.quaternion.slerpQuaternions(rest[i], b.quaternion.clone(), k));
    spine[0].updateWorldMatrix(false, true);
  }

  /** The Auxiliaire shooting now: turned to his foe, his rifle up and on it before the shot is drawn from its muzzle. */
  private shoulder(v: View, s: Shot): void {
    const act = v.clips?.get(CLIP.ready);
    if (!act) return;
    const yaw = Math.atan2(s.x2 - s.x1, s.y2 - s.y1);
    if (Math.abs(Math.atan2(Math.sin(yaw - v.heading), Math.cos(yaw - v.heading))) > 0.3) v.model.rotation.y = v.heading = v.target = yaw;
    for (const [bone, q] of (v.model.userData.unlean as [Object3D, Quaternion][] | undefined) ?? []) bone.quaternion.copy(q);
    v.model.userData.unlean = undefined;
    if (v.playing !== v.clips!.get(CLIP.fire)) play(v, CLIP.ready, 1.4);
    for (const c of v.clips!.values()) if (c !== v.playing) c.stop();
    v.playing!.stopFading().setEffectiveWeight(1);
    this.pose(v, 0);
    this.aimRifle(v, 0, new Vector3(s.x2 / FP, this.aimHeight(v, s.x2, s.y2, !!s.air2), s.y2 / FP));
  }

  /** The middle of a body as drawn (0.6 of its height, a flyer's where it flies). */
  private middleOf(foe: View): Vector3 {
    const { x, y, z } = foe.root.position;
    // Its height above its root, measured once (a skinned body's box is costly).
    const span = (foe.model.userData.span ??= (TOP.setFromObject(foe.model, true), [TOP.min.y - y, TOP.max.y - TOP.min.y])) as number[];
    return new Vector3(x, y + span[0] + span[1] * 0.6, z);
  }

  private bowOf(v: View): PlesioBow | undefined {
    return once(v.model.userData, 'plesioBow', () => plesioBow(v.model, v.rig)) ?? undefined;
  }

  /** The Plésiosaure's crossbow brought onto its shot. Still far round from it, its bolt waits for it to come there; at a
   * flyer it cannot rise to, banked as it turns, for its body to come round and level. */
  private loose(v: View, bow: PlesioBow, s: Shot): void {
    const now = performance.now();
    const aim = new Vector3(s.x2 / FP, this.aimHeight(v, s.x2, s.y2, !!s.air2), s.y2 / FP);
    const [yaw, tilt] = [bow.yaw, bow.tilt];
    const { turned, off } = layBow(bow, aim);
    const to = Math.atan2(s.x2 - s.x1, s.y2 - s.y1) - v.heading;
    const turn = Math.abs(Math.atan2(Math.sin(to), Math.cos(to)));
    // (within its reach now, but not once it banked further, its crossbow still coming round: the same)
    const wait = (off > 0.03 || (s.air2 && turned > 0.15)) && (turn > 0.1 || Math.abs(v.model.children[0].rotation.z) > 0.05) ? turn / TURN_SPEED + 0.35 : turned > 0.15 ? turned / BOW_TURN : 0;
    bow.shot = { aim, at: now + wait * 1000 };
    if (!wait) return;
    Object.assign(bow, { yaw, tilt }); // from where it was (stepBow)
    FACE_TO.set(s.id!, { x: s.x2, y: s.y2, until: now / 1000 + wait + 0.3, fires: now / 1000 + wait });
  }

  /** The Plésiosaure's bolt's head and its rail's back end, as posed (world); none if it is not drawn. */
  bowLineAt(id: number): { tip: Vector3; tail: Vector3 } | undefined {
    const v = this.views.get(id);
    const bow = v?.root.visible && v.type === 'plesiosaure' ? this.bowOf(v) : undefined;
    return bow && bowLine(bow);
  }

  /** Turns Apollon's shot onto a foe: his body and bow (`shotYaw`), and where his arrow goes (`bowAt`, aimAt). */
  private aimBow(v: View, foe: View): void {
    const ud = v.model.userData;
    ud.shotYaw = Math.atan2(foe.root.position.x - v.root.position.x, foe.root.position.z - v.root.position.z);
    ud.bowAt = this.middleOf(foe);
  }

  /**
   * Thor's hammer (the user, 03/12). At rest and on the way it hangs head down, the shaft upright in his fist. Each
   * blow: he raises it over his head in both hands as his next strike nears, brings it down as the strike lands (the
   * sim's damage, the shot: render/effects.ts slam), going down on one knee, holds a moment and rises. The blow is
   * timed by his own cooldown, so the slam meets the damage at any pace. Render only.
   */
  private hammer(v: View, e: Entity, world: World, dt: number): void {
    const ud = v.model.userData;
    let since = ((ud.blow as number | undefined) ?? 1e9) + dt * 1000;
    const a = (e.def as UnitDef).attack;
    const left = (e.cooldown * 1000) / TICK_RATE; // ms to his next strike
    let landed = false;
    // A tick's shots stay listed over the frames drawn until the next: each blow is taken once.
    if (ud.blowTick !== world.tick)
      for (const s of world.shots)
        if (s.id === e.id && s.kind === 'melee') {
          ud.blowTick = world.tick;
          // Swung in time: down now (or already, a tick early). A blow with no wind-up (the first, as he reaches his
          // foe): the end of the swing, quickly.
          since = since < 0 ? 0 : since < hold0(ud.pace) ? since : -THOR_STRIKE_MS / 2;
          landed = true;
          // The time between his blows (his pace may change with his Courroux): the swing fits in it.
          ud.pace = Math.max(500, left || ud.pace || 1400);
        }
    const pace = (ud.pace as number | undefined) ?? (a ? (ticks(a.cooldown) * 1000) / TICK_RATE : 1400);
    const raise = Math.min(THOR_RAISE_MS, pace * 0.5);
    const [hold, rise] = [pace * 0.14, pace * 0.3];
    const striking = !!a && (e.order?.kind === 'attack' || e.order?.kind === 'attackMove') && e.x === e.px && e.y === e.py;
    // Raising it as the next strike nears (after the last one is over); let down if he turns away first.
    // A tick early: the shot is seen only once its tick has run, so the hammer is down when the slam shows.
    if (!landed && striking && since > hold + rise && e.cooldown > 0 && left <= raise) since = TICK_MS - left;
    if (since < 0 && !striking) since = 1e9;
    ud.blow = since;
    const r = v.rig;
    if (!r?.grip || !r.haft) return;
    // Struck, the head lands THOR_AHEAD before him (the blow is as it was, the user 03/12): he stands back (or closer) as
    // he swings so it comes down on the middle of his foe, a building or a unit (standOff).
    const foe = e.order?.kind === 'attack' || e.order?.kind === 'attackMove' ? world.entities.get(e.order.target ?? -1) : undefined;
    if (foe && since < 0) {
      const ux = (foe.x - e.x) / FP;
      const uz = (foe.y - e.y) / FP;
      if (ud.thorRest === undefined) this.thorHead(v, r.haft, THOR_HEAD);
      ud.thorBack = Math.max(-THOR_CLOSER, THOR_AHEAD * thorScale(v) - Math.hypot(ux, uz));
    }
    if (!striking) ud.thorBack = 0;
    // Out of view his rig is not posed afresh (animate): posed on it, the hips would sink frame after frame.
    if (!this.inView(v.root.position.x, v.root.position.z)) return;
    // Poses: weights of the raised one (overhead) and of the blow (knelt, the head on the ground in front).
    let up = 0;
    let down = 0;
    // The swing's way along its arc: rest, overhead and back (raised), overhead, ahead on the ground (struck).
    let arc = 0;
    if (since < -THOR_STRIKE_MS) {
      // Raised slowly, then held a moment at the top before the blow (the user, 03/12: slow up, very fast down).
      up = smoothstep(Math.min(1, (since + raise) / Math.max(1, (raise - THOR_STRIKE_MS) * 0.72)));
      arc = up;
    } else if (since < 0) {
      const k = (since + THOR_STRIKE_MS) / THOR_STRIKE_MS;
      [up, down] = [1 - k * k, k * k];
      arc = 1 + k * k;
    } else if (since < hold) down = 1;
    else if (since < hold + rise) down = 1 - smoothstep((since - hold) / rise);
    const rest = 1 - up - down;
    if (since >= 0) arc = 2 + rest;
    // Blended with the walk's pose (stepRig, which eases back from here); the arms' inward turn is the swing's alone,
    // but for the free arm's, let down against his side (RigSpec.armsDown, the user 10/12).
    const [left0, right1] = r.arms;
    const mix = (o: Object3D, axis: 'x' | 'z', poseUp: number, poseDown: number) => (o.rotation[axis] = (axis === 'z' && o !== left0 ? 0 : o.rotation[axis] * rest) + poseUp * up + poseDown * down);
    left0.rotation.y = 0; // the left arm's reach for the shaft (below) is worked out afresh each frame
    {
      // Both arms on the shaft, his left (+x, arm 0) reaching across to it.
      mix(left0, 'x', -2.25, 1.05);
      mix(left0, 'z', -0.45, -0.4);
      mix(right1, 'x', -1.5, -0.5);
      mix(right1, 'z', 0.9, 0.65);
      // Raised, the back arched a little; struck, the chest well forward over the blow.
      mix(r.torso, 'x', -0.16, 0.75);
      r.capeDroop = Math.max(0, r.torso.rotation.x);
      // Down on his right knee: the left leg (leg 0, +x) forward, the right back, the hips dropped.
      mix(r.legs[0], 'x', 0, -0.95);
      mix(r.legs[1], 'x', 0, 1.2);
      r.hips.position.y -= r.spec.hip * 0.4 * down;
      // The robe's middle (godrig.ts RigSpec.skirt): before, over the forward thigh and down again from the knee;
      // behind, along the back leg to the ground.
      if (r.skirt?.length === 4) {
        mix(r.skirt[0], 'x', 0, -0.8);
        mix(r.skirt[1], 'x', 0, 0.75);
        mix(r.skirt[2], 'x', 0, 0.6);
        mix(r.skirt[3], 'x', 0, 0.5);
      }
    }
    // The hammer: in the fist, upright at his side at rest and walking (as on the board, the user 10/12; its foot off
    // the ground, never dragged), behind his back raised, ahead struck.
    r.root.updateMatrixWorld(true);
    // Through the top each way: straight from behind his head to the ground ahead would swing it under him.
    if (arc <= 1) thorArc(THOR_REST, THOR_TOP, THOR_UP, arc);
    else if (arc <= 2) thorArc(THOR_UP, THOR_TOP, THOR_DOWN, arc - 1);
    else THOR_Q.copy(THOR_DOWN).slerp(THOR_REST, arc - 2);
    // Carried, it turns with his shoulders as he walks (render/godrig.ts sway), and swings a little with his forearm
    // bending at the elbow (RigSpec.elbowSwing), within his hold.
    if (rest > 0) {
      if (r.elbowFlex) THOR_Q.premultiply(THOR_YAW.setFromAxisAngle(X_AXIS, r.elbowFlex * rest));
      THOR_Q.premultiply(THOR_YAW.setFromAxisAngle(Y_AXIS, (r.hips.rotation.y + r.torso.rotation.y) * rest));
    }
    // Fist and forearm turn with the shaft at rest and walking (the user, 03/12: the shaft across the closed fingers,
    // as a real hold).
    const turned = r.grasp ?? r.grip;
    turned.parent!.getWorldQuaternion(THOR_ARM);
    turned.quaternion.copy(THOR_ARM.invert()).multiply(THOR_Q);
    // Through the swing the right fist goes to the middle, before his body (the user, 03/12: both hands on the shaft,
    // one above the other): overhead raised, low in front struck. Shoulder and elbow reach it as one arm, and the wrist
    // (grip) takes the shaft's turn: turned whole with the shaft, the forearm swung loose at the elbow (the user, 08/12).
    if (r.grasp && r.spec.grasp && r.spec.grip && up + down > 0) {
      const [g, q] = [r.spec.grip, r.spec.grasp];
      const fist = THOR_T.copy(THOR_FIST_UP).multiplyScalar(up).addScaledVector(THOR_FIST_DOWN, down).divideScalar(up + down);
      thorReach(right1, r.grasp, THOR_H.set(g[0] - q[0], g[1] - q[1], g[2] - q[2]), fist, up + down, THOR_POLE_R);
      r.root.updateMatrixWorld(true);
      r.grip.parent!.getWorldQuaternion(THOR_ARM);
      r.grip.quaternion.copy(THOR_ARM.invert()).multiply(THOR_Q);
    } else if (r.grasp) r.grip.quaternion.identity();
    // Held near its middle when carried; for the blow, the fist nearer its end so the head reaches the ground.
    r.haft.position.copy(THOR_SHAFT).multiplyScalar(THOR_CARRY * rest + THOR_SWING * (up + down));
    r.root.updateMatrixWorld(true);
    // Through the swing the left fist holds the shaft under the right: a two-bone reach (arm, forearm) to it.
    const fore = r.spec.fore;
    if (r.fore && fore) {
      // From the walk's pose (stepRig bends it at the elbow, render/godrig.ts elbowSwing), reaching for the shaft as he swings.
      const k = up + down;
      const hand = THOR_H.set(fore.hand[0] - fore.elbow[0], fore.hand[1] - fore.elbow[1], fore.hand[2] - fore.elbow[2]);
      if (k > 0) {
        // Where on the shaft: nearest his left shoulder, but below the right fist (the rig's root is the model's frame).
        const at = r.grip.getWorldPosition(THOR_T);
        const dir = THOR_DIR.copy(THOR_SHAFT).normalize().applyQuaternion(THOR_Q);
        const t = Math.min(-THOR_BELOW[0], Math.max(-THOR_BELOW[1], left0.getWorldPosition(TK_S).sub(at).dot(dir)));
        thorReach(left0, r.fore, hand, at.addScaledVector(dir, t), k);
      }
      r.root.updateMatrixWorld(true);
    }
    // His cloth cape (godrig.ts flutter) stands off his back where the haft's foot would come through it (the user,
    // 11/12: it pierced the cape as he struck): its top joint turned back just past the foot, then let fall slowly.
    const cape = r.capes?.[0];
    if (cape && up + down > 0 && this.thorHead(v, r.haft, THOR_T, true) && ud.thorButt) {
      const foot = (cape.parent as Object3D).worldToLocal(THOR_T.copy(ud.thorButt as Vector3).applyMatrix4(THOR_M)).sub(cape.position);
      const hang = r.capes![1]?.position;
      if (hang && foot.y < -0.2 && Math.abs(foot.x) < 1) {
        // Only while it is raised behind him: struck, the foot rides over his bent back and the cape lies under it
        // (lifted to it, the cape stood flat above his back at the blow, the user 10/12).
        const need = (Math.atan2(-foot.z, -foot.y) - Math.atan2(-hang.z, -hang.y) + 0.12) * (1 - down);
        if (need > cape.rotation.x) {
          cape.rotation.x = need;
          r.root.updateMatrixWorld(true);
        }
      }
      // Struck, its top laid back on his shoulders (no fighting stand-off), the rest falling from there below.
      if (down > 0) {
        cape.rotation.x *= 1 - down;
        r.root.updateMatrixWorld(true);
      }
      // Below that, the cloth falls: each lower joint turned no further out than straight down (the user, 10/12: it
      // stood out flat behind him at the blow).
      for (let i = 1; i < r.capes!.length; i++) {
        const c = r.capes![i];
        const seg = (r.capes![i + 1] ?? c).position;
        c.getWorldPosition(CAPE_W).y -= 1;
        const fall = (c.parent as Object3D).worldToLocal(CAPE_W).sub(c.position);
        const hang = Math.atan2(-fall.z, -fall.y) - Math.atan2(-seg.z, -seg.y);
        if (hang < c.rotation.x) {
          c.rotation.x = hang;
          c.updateMatrixWorld(true);
        }
      }
      // Nor through him: bent over the blow, his plated hips and the leg knelt behind came out through it as it hung
      // (the user, 10/12): each joint, top down, turned out just enough for its stretch of cloth to pass behind them.
      const obs = (ud.capeObs ??= capeObstacles(v.model, r.capes![0])) as [SkinnedMesh, number][];
      const clear = new URLSearchParams(location.search).get('alt') === 'clair' ? CAPE_CLEAR_ROBE : CAPE_CLEAR;
      for (let i = 0; i < r.capes!.length; i++) {
        const c = r.capes![i];
        const next = r.capes![i + 1];
        const seg = (next ?? c).position;
        const len = seg.length() * (next ? 1 : CAPE_HEM);
        const at = Math.atan2(-seg.z, -seg.y);
        let turn = 0;
        for (const [m, k] of obs) {
          const p = c.worldToLocal(m.getVertexPosition(k, CAPE_W));
          const along = (p.y * seg.y + p.z * seg.z) / seg.length();
          if (along < 0 || along > len || Math.abs(p.x) > 0.55) continue;
          turn = Math.max(turn, Math.atan2(-p.z, -p.y) - at + clear / Math.max(0.3, Math.hypot(p.y, p.z)));
        }
        if (turn > 0) {
          c.rotation.x += turn;
          c.updateMatrixWorld(true);
        }
      }
    }
    // The head meets the ground: the impact goes where it is, as posed (the user, 03/12), once per blow.
    if (since >= 0 && since < hold) {
      if (!ud.slammed && this.thorHead(v, r.haft, THOR_HEAD)) this.onHammer?.(THOR_HEAD);
      ud.slammed = true;
    } else if (up > 0) ud.slammed = false;
  }

  /**
   * Where the striking face of Thor's hammer is now (world, or the model's frame): its rest point (the far end of the hammer's mesh along
   * the shaft, worked out once) carried by the haft bone as posed. False if his hammer is not drawn.
   */
  private thorHead(v: View, haft: Object3D, out: Vector3, model = false, middle = false): boolean {
    const ud = v.model.userData;
    if (ud.thorRest === undefined) {
      let skin: SkinnedMesh | undefined;
      v.model.traverse((o) => void (!skin && (o as SkinnedMesh).isSkinnedMesh && o.name.startsWith('marteau') && (skin = o as SkinnedMesh)));
      const grip = v.rig?.spec.grip;
      if (!skin || !grip) return false;
      const pos = skin.geometry.getAttribute('position');
      const g = new Vector3(...grip);
      const p = new Vector3();
      let far = -Infinity;
      for (let i = 0; i < pos.count; i++) far = Math.max(far, p.fromBufferAttribute(pos, i).sub(g).dot(THOR_SHAFT));
      // The face's middle: the points within a little of the far end.
      const face = new Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) if (p.fromBufferAttribute(pos, i).clone().sub(g).dot(THOR_SHAFT) > far - 0.08) (face.add(p), n++);
      ud.thorRest = face.divideScalar(Math.max(1, n));
      // The head's middle: the box round what lies within its length of the far end (the head across the shaft).
      const head = new Box3();
      for (let i = 0; i < pos.count; i++) if (p.fromBufferAttribute(pos, i).clone().sub(g).dot(THOR_SHAFT) > far - THOR_HEAD_LENGTH) head.expandByPoint(p);
      ud.thorMiddle = head.getCenter(new Vector3());
      // The haft's foot: the points within a little of its near end (the cape stands off it, hammer()).
      let near = Infinity;
      for (let i = 0; i < pos.count; i++) near = Math.min(near, p.fromBufferAttribute(pos, i).sub(g).dot(THOR_SHAFT));
      const foot = new Vector3();
      let m = 0;
      for (let i = 0; i < pos.count; i++) if (p.fromBufferAttribute(pos, i).clone().sub(g).dot(THOR_SHAFT) < near + 0.06) (foot.add(p), m++);
      ud.thorButt = foot.divideScalar(Math.max(1, m));
      ud.thorSkin = skin;
      ud.thorBone = skin.skeleton.bones.indexOf(haft as never);
    }
    const skin = ud.thorSkin as SkinnedMesh;
    const bone = ud.thorBone as number;
    if (bone < 0) return false;
    // Skinned as the mesh draws it: mesh × bone (the rig's frame) × the bone's bind inverse, the bind matrix identity.
    THOR_M.multiplyMatrices(haft.matrixWorld, skin.skeleton.boneInverses[bone]);
    out.copy((middle ? ud.thorMiddle : ud.thorRest) as Vector3).applyMatrix4(THOR_M);
    if (!model) out.applyMatrix4(skin.matrixWorld);
    return true;
  }

  /**
   * The Nain's blow (the user, 2026-11-29): at each hit he turns side on, the hammer going up over his head, then it
   * comes down fast with the whole body behind it, knees bent, holds on the impact and eases back. Render only.
   */
  private dwarfBlow(v: View, e: Entity, world: World, dt: number): void {
    const r = v.rig;
    if (!r) return;
    v.model.userData.blow = ((v.model.userData.blow as number | undefined) ?? 1e9) + dt * 1000;
    for (const s of world.shots) if (s.id === e.id && s.kind === 'melee') v.model.userData.blow = 0;
    // The hammer meets the foe (k DWARF_IMPACT) as the hit lands and its sparks fly (the user 07/12: « étincelles à
    // synchroniser avec le coup de marteau »): raised over the last of the cooldown, the rest after the hit.
    const a = (e.def as UnitDef).attack;
    const o = e.order?.kind;
    const left = a && e.cooldown > 0 && (o === 'attack' || o === 'attackMove') ? (e.cooldown / TICK_RATE) * 1000 : Infinity;
    const k = left < DWARF_IMPACT * DWARF_BLOW_MS ? DWARF_IMPACT - left / DWARF_BLOW_MS : DWARF_IMPACT + (v.model.userData.blow as number) / DWARF_BLOW_MS;
    const arm = r.arms[1]; // the hammer's (render/godrig.ts RIGS.nain)
    if (k > 1) {
      if (arm) arm.rotation.z *= 0.85;
      return;
    }
    const out = (x: number) => 1 - (1 - x) * (1 - x);
    let armX: number, lean: number, drop: number, twist: number;
    if (k < 0.45) {
      const u = out(k / 0.45);
      [armX, lean, drop, twist] = [-0.25 - 2.05 * u, -0.16 * u, 0, -0.55 * u];
    } else if (k < 0.53) {
      const u = (k - 0.45) / 0.08;
      [armX, lean, drop, twist] = [-2.3 + 2.9 * u * u, -0.16 + 0.46 * u, u, -0.55 + 0.8 * u];
    } else if (k < 0.7) [armX, lean, drop, twist] = [0.6, 0.3, 1, 0.25];
    else {
      const u = (k - 0.7) / 0.3;
      [armX, lean, drop, twist] = [0.6 - 0.85 * u, 0.3 * (1 - u), 1 - u, 0.25 * (1 - u)];
    }
    if (arm) {
      arm.rotation.x = armX;
      arm.rotation.z = 0.35; // the arm in, close to the body
    }
    r.torso.rotation.x = lean;
    r.torso.rotation.y = twist;
    r.hips.rotation.y = twist * 0.4;
    r.hips.position.y = r.rest[0] - drop * r.spec.hip * 0.18;
    // The rig's bones are out of the scene (render/godrig.ts): their matrices are only refreshed by hand.
    r.root.updateMatrixWorld(true);
  }

  /**
   * A rigged fighter's blow (STRIKES), timed on the sim: the wind-up over the last STRIKE_WIND_MS of its cooldown,
   * the blow down as the hit lands (its melee shot), held and eased back after. The first hit of a fight lands at
   * once, before any wind-up: it is struck from where the arms are, unless they are raised on the way to it (`ready`).
   * Render only.
   */
  private rigStrike(v: View, e: Entity, world: World, dt: number, s: Strike): void {
    const r = v.rig;
    const a = (e.def as UnitDef).attack;
    if (!r || !a) return;
    const ud = v.model.userData;
    for (const shot of world.shots) if (shot.id === e.id) [ud.struck, ud.blows] = [0, ((ud.blows as number | undefined) ?? 0) + 1];
    const since = (ud.struck = ((ud.struck as number | undefined) ?? 1e9) + dt * 1000);
    const engaged = e.cooldown > 0 && (e.order?.kind === 'attack' || e.order?.kind === 'attackMove');
    const hold = s.hold ?? STRIKE_HOLD_MS;
    const wind = Math.min(s.wind ?? STRIKE_WIND_MS, a.cooldown * 1000 * 0.45);
    const left = (e.cooldown / TICK_RATE) * 1000;
    // 0 at rest, -1 fully wound up, 1 on the impact.
    let k = 0;
    // The whole blow run that much after the sim (`lag`): the shot leaves mid-way down the throw, the rest follows.
    // Before it when negative: the blow and its follow-through begun ahead of the shot (`pre`), for a missile the
    // effects launch ahead of the sim (render/effects.ts AHEAD).
    const lag = (s.lag ?? 0) * wind;
    const tail = since < lag;
    const pre = engaged && left + lag < 0;
    const held = pre ? -(left + lag) : since - lag;
    if (tail) {
      const u = 1 - (lag - since) / wind;
      const d = 1 - (s.release ?? 0);
      k = s.ease ? -smoothstep(u) : u < d ? -(1 - (1 - u / d) * (1 - u / d)) : -1 + (2 * (u - d)) / (1 - d);
    } else if (held < hold) {
      const u = held / hold;
      // A blade (trail) or a throw (`sweep`) goes from its raised pose through its arc over the first part, so it is seen.
      const w = s.sweep ?? (s.trail ? 0.35 : 0);
      // `snap`: down faster and faster to the impact; `stay`: held there that share of the blow before coming back.
      const q = s.stay ?? 0;
      k = w ? (u < w ? -1 + 2 * (s.snap ? (u / w) ** 2 : s.ease ? smoothstep(u / w) : u / w) : u < w + q ? 1 : 1 - (s.ease ? smoothstep((u - w - q) / (1 - w - q)) : (u - w - q) / (1 - w - q))) : u < 0.12 ? 1 : 1 - (u - 0.12) / 0.88;
    } else if (engaged && left + lag >= 0 && left + lag < wind) {
      // Not once the blow begun ahead (`pre`) is over: u past 1 made k infinite and the torso NaN, gone from view
      // between two throws (the Golem, 08/12).
      const u = 1 - (left + lag) / wind;
      const d = 1 - (s.release ?? 0);
      // A throw's arm whipped forward before the shot (`release`): the missile leaves the fist as the arm reaches out.
      k = s.ease ? -smoothstep(u) : u < d ? -(1 - (1 - u / d) * (1 - u / d)) : -1 + (2 * (u - d)) / (1 - d);
    }
    // While it winds up and strikes, its heading holds: the chest turns, not the whole body over planted feet.
    const near = s.ready && !tail && held >= hold ? this.raiseOnWay(v, e, world, dt, s.ready, k, s.poise) : undefined;
    if (!near && s.ready) [ud.raised, ud.raisedAt] = [0, undefined];
    ud.striking = near ? near.still : k !== 0;
    if (near) k = near.k;
    const tipBone = s.tipOnHaft ? (r.haft ?? r.arms[s.arms[0]]) : r.arms[s.arms[0]];
    if (s.tip) this.followTip(v, tipBone, s.tip, s.onHaft ? r.haft : undefined);
    if (s.orb !== undefined && (!k || tail)) chargeOrb(v, 0, s.orb);
    if (s.trail && !k) bladeTrail(v, 0);
    if (s.aim !== undefined && r.haft) r.haft.rotation.x = k ? (s.aim - r.arms[s.arms[0]].rotation.x) * Math.min(1, Math.abs(k) * 2) : 0;
    if (s.bow) return this.bowShotRig(v, e, engaged && e.x === e.px && e.y === e.py, since / 1000, dt);
    if (!k) return;
    // This blow's number: the one landed while it follows through, the next one while it winds up.
    const blow = ((ud.blows as number | undefined) ?? 0) + (since < lag + hold ? 0 : 1);
    // Down fast: the impact pose is reached in the first frames after the hit, from the wind-up.
    const carry = r.spec.carry?.map((a) => a * (1 - Math.abs(k)));
    const x = (k < 0 ? -k * s.up : k * s.down) - (carry?.[0] ?? 0);
    const afloat = near && r.spec.kind === 'float';
    if (afloat) ud.afloat = [...r.arms.flatMap((a) => [a.rotation.x, a.rotation.z]), r.torso.rotation.x, r.torso.rotation.y];
    s.arms.forEach((i, n) => {
      const arm = r.arms[i];
      if (!arm || (s.alternate && n !== blow % s.arms.length)) return;
      // Raised on its way: from the walk's own swing, not from the arm's rest.
      arm.rotation.x = near ? arm.rotation.x * (1 + k) - k * s.up : x;
      const out = k < 0 && s.outUp !== undefined ? s.outUp : s.out;
      if (out) arm.rotation.z = (afloat ? arm.rotation.z * (1 + k) : 0) + (i ? -1 : 1) * (out * Math.abs(k) + (carry?.[1] ?? 0));
      if (carry && r.elbows?.[i]) r.elbows[i].rotation.x *= 1 - Math.abs(k); // from the walk's bend, straight as it strikes
    });
    // Through a sweep the haft keeps its aim (eased by |k|, it stood upright in the fist halfway down, Odin 15/12).
    const swung = !!s.sweep && !tail && held < hold * s.sweep;
    if (s.aim !== undefined && r.haft) r.haft.rotation.x = (s.aim - x) * (swung ? 1 : Math.min(1, Math.abs(k) * 2));
    // With `rise`: the spear tilted to it as it is raised, turned from it to `aim` all the way down, one arc, and
    // brought back upright as the arm comes back (Athéna, 16/12: « la lance semble changer de direction, se lever, pour
    // brusquement s'abattre quasi verticalement »).
    if (s.rise !== undefined && s.aim !== undefined && r.haft) r.haft.rotation.x = swung ? s.rise + ((s.aim - s.rise) * (k + 1)) / 2 - x : k < 0 ? (s.rise - x) * -k : (s.aim - x) * k;
    const side = s.alternate && blow % 2 ? -1 : 1;
    const sway = near ? r.torso.rotation.x * (1 + k) : 0;
    const turn = near ? r.torso.rotation.y * (1 + k) : 0;
    r.torso.rotation.x = sway + (k < 0 ? k * (s.back ?? s.lean * 0.5) : k * s.lean);
    // `dip`: the hips that share of `hip` lower at the impact, the knees bent under them, the feet where they are.
    if (s.dip && k > 0 && r.shins.length === r.legs.length) {
      const { hip, knee } = r.spec;
      const [l1, l2, R] = [hip - knee!, knee!, hip * (1 - s.dip * k)];
      const bend = Math.acos(Math.min(1, (R * R - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
      const thigh = Math.acos(Math.min(1, (l1 * l1 + R * R - l2 * l2) / (2 * l1 * R)));
      r.hips.position.y -= hip - R;
      r.legs.forEach((l, i) => ((l.rotation.x -= thigh), (r.shins[i].rotation.x += bend)));
      // the robe's middle panels as the legs (godrig.ts stepRig)
      if (r.skirt?.length === 4) [r.skirt[0], r.skirt[2], r.skirt[1], r.skirt[3]].forEach((b, i) => (b.rotation.x += i < 2 ? -thigh : bend));
    }
    r.torso.rotation.y = turn + side * (k < 0 ? -k * s.twist : -k * s.twist * 0.6);
    // The rig's bones are out of the scene (render/godrig.ts): their matrices are only refreshed by hand.
    r.root.updateMatrixWorld(true);
    if (s.tip) this.followTip(v, tipBone, s.tip, s.onHaft ? r.haft : undefined);
    if (s.trail) bladeTrail(v, since < hold ? 1 - since / hold : 0);
    if (s.orb !== undefined) chargeOrb(v, tail ? 0 : k, s.orb);
  }

  /**
   * The arm raised before a fight's first blow (Strike.ready, the user 23/12: « anticiper le premier coup en lui faisant
   * lever la hache avant »): over its last `ready` ms on the way to its foe, the legs walking on. Its foe dead, lost, out
   * of its reach again or another order given, it comes down gently; so it does after READY_MAX without a blow, behind a
   * foe that runs as fast. `k`: rigStrike's own wind-up, kept as it is within reach. `still`: its heading held.
   */
  private raiseOnWay(v: View, e: Entity, world: World, dt: number, ready: number, k: number, poise?: number): { k: number; still: boolean } {
    const ud = v.model.userData;
    const was = (ud.raised as number | undefined) ?? 0;
    const able = v.nearing !== undefined && e.frozen === 0 && e.muted === 0 && e.phased === 0;
    const down = was * Math.exp((-dt * 1000) / READY_DOWN_MS);
    if (able && v.nearing === 0 && k) return (ud.raised = Math.max(-k, down)), (ud.raisedAt = undefined), { k: -(ud.raised as number), still: true };
    const left = able && (v.nearing || !e.cooldown) ? Math.max(v.nearing!, ((e.cooldown - tickAlpha) / TICK_RATE) * 1000) : Infinity;
    if (!was && left >= ready) ud.raisedAt = undefined;
    else if (left < ready) ud.raisedAt ??= world.tick;
    const tired = ud.raisedAt !== undefined && world.tick - (ud.raisedAt as number) > ticks(READY_MAX);
    let up = was;
    // Between `ready` and twice that, held as it is: a foe weaving about does not make it wave.
    const u = 1 - left / ready;
    const goal = !poise ? 1 - (1 - u) ** 2 : u < 0.65 ? poise * (1 - (1 - u / 0.65) ** 2) : poise + (1 - poise) * ((u - 0.65) / 0.35) ** 2;
    if (left < ready && !tired) up = Math.max(was, Math.min(goal, was + (dt * 3000) / ready));
    else if (left > ready * 2 || tired) up = down;
    ud.raised = up < 0.01 ? 0 : up;
    return { k: -(ud.raised as number), still: false };
  }

  /**
   * Apollon B's shot (16/12, the user: « reprendre l'attaque actuelle »): v5's, on his rig. Side on to his foe,
   * his legs halfway round, his chest the rest as he draws (SHOT_OPEN), leaning part of the way to his foe's height; his
   * arms set each frame on one line from his chin to his foe's middle (0.6 of its height, a flyer's where it flies), at
   * any height, a small one at his feet too: the bow hand out along it, the bow upright across it with its belly at
   * the foe, the string hand at the string by the bow, drawn to his chin, flung back as the arrow goes (SHOT_DRAW, `t`
   * seconds since his last arrow). The arrow leaves the middle of his bow (`tip`) for there (`bowAt`).
   */
  private bowShotRig(v: View, e: Entity, shooting: boolean, t: number, dt: number): void {
    const r = v.rig!;
    const ud = v.model.userData;
    const skin = bowParts(v);
    const bowI = Object.values(r.spec.props ?? {})[0] ?? 1;
    const [bowArm, handArm, bowFore, handFore] = [r.arms[bowI], r.arms[1 - bowI], r.grasp, r.fore];
    const sp = r.spec;
    if (!skin || !bowArm || !handArm || !bowFore || !handFore || !r.grip || !sp.grasp || !sp.grip || !sp.fore || !sp.arms) return;
    // 421 (Adrien 20/12: « ses bras qui se remettent dans une position invraisemblable après l'attaque »): his rig sets
    // his arms back about one axis only (x: no armsDown for him) and leaves his bow forearm, so the shot's lift and
    // twist stayed on after the last arrow, the string arm up by his head. Both arms' y and z and the bow forearm let
    // back to rest under the shot each frame (the shot laid over them by `on`).
    bowArm.rotation.y = bowArm.rotation.z = 0;
    handArm.rotation.y = handArm.rotation.z = 0;
    bowFore.quaternion.identity();
    if (shooting) ud.drawT = t;
    const on = (ud.shooting = ((ud.shooting as number | undefined) ?? 0) + ((shooting ? 1 : 0) - ((ud.shooting as number | undefined) ?? 0)) * Math.min(1, dt * 6));
    const foe = this.foeView(e);
    if (foe) this.aimBow(v, foe);
    const yaw = (ud.shotYaw as number | undefined) ?? v.heading;
    const turn = Math.atan2(Math.sin(yaw - v.heading), Math.cos(yaw - v.heading));
    v.model.rotation.y = v.heading + (turn + SHOT_TURN - SHOT_OPEN / 2) * on; // his legs halfway: his chest turns the rest
    v.model.updateMatrixWorld(true);
    const [d0, d1, d2] = SHOT_DRAW;
    // (his draw where it was as he stops, not snapped to full: his arms went there at once as they let go)
    const tt = (ud.drawT as number | undefined) ?? 9;
    const open = tt < d0 ? 1 : tt < d1 ? 1 - ease((tt - d0) / (d1 - d0)) : tt < d2 ? ease((tt - d1) / (d2 - d1)) : 1;
    const at = ud.bowAt as Vector3 | undefined;
    // The rest pose: the bow upright in his fist, its string straight (the walk has the arms).
    r.torso.rotation.set(0, 0, 0);
    r.neck?.rotation.set(0, 0, 0);
    r.grip.quaternion.copy(r.grip.parent!.getWorldQuaternion(new Quaternion()).invert());
    r.root.updateMatrixWorld(true);
    const nocksAt = () => [skin.on(r.haft ?? r.grip!, BOW_NOCKS[0]), skin.on(r.haft ?? r.grip!, BOW_NOCKS[1])];
    if (on > 1e-3 && at) {
      const target = skin.local(at);
      // his chest: to his foe to nock, side on at full draw; his head back on his foe; his lean to his foe's height
      // his chest upright, never leaning to his foe (regles-posture-dieux.md; the vigie, 16/12: « buste droit »)
      const twist = (open - 0.5) * SHOT_OPEN * on;
      // ...but bowed a little, head and chest, over a foe close by his feet (the user 16/12: « le buste et la tête se
      // penchent légèrement en cas d'attaque proche »): from SHOT_CLOSE below level, at most SHOT_BOW
      const chest = skin.on(r.neck ?? r.torso, BOW_ANCHOR);
      const pitch = Math.atan2(target.y - chest.y, Math.hypot(target.x - chest.x, target.z - chest.z));
      const bow = Math.min(SHOT_BOW, Math.max(0, -pitch - SHOT_CLOSE) * 1.2) * on;
      r.torso.rotation.set(bow, twist, 0, 'YXZ');
      r.neck?.rotation.set(bow * 0.8, -open * SHOT_OPEN * SHOT_HEAD * on, 0, 'YXZ');
      // his cape stays behind him as his chest turns (it stood out to his side like a plank, the vigie 16/12)
      if (r.capes?.[0]) r.capes[0].rotation.y = -twist;
      r.root.updateMatrixWorld(true);
      const shoulder = (i: number) => new Vector3((i ? -1 : 1) * sp.arms![0], sp.arms![1], sp.armZ ?? 0);
      const bowRest: [Vector3, Vector3] = [new Vector3(...sp.grasp), new Vector3(...sp.grip)];
      const handRest: [Vector3, Vector3] = [new Vector3(...sp.fore.elbow), new Vector3(...sp.fore.hand)];
      const reach = (shoulder(bowI).distanceTo(bowRest[0]) + bowRest[0].distanceTo(bowRest[1])) * 0.92;
      // the line from his chin, clear of his chest and face, to his foe
      const anchor = skin.on(r.neck ?? r.torso, BOW_ANCHOR);
      const across = target.clone().sub(anchor).cross(UP).normalize();
      const front = new Vector3(0, 0, 1).applyAxisAngle(UP, (open - 0.5) * SHOT_OPEN);
      anchor.addScaledVector(across.dot(front) < 0 ? across.negate() : across, SHOT_CLEAR * 0.6);
      const aim = target.clone().sub(anchor).normalize();
      // his arrow straight at his foe, however close by his feet: his bow in the shot's line (421, the user 21/12:
      // « Est-il possible d'orienter l'arc mieux dans l'axe du tir? »). It tilted 45° at most (the vigie 16/12: it lay
      // flat, the string hand above his shoulder), the trail then leaving it for his foe; since his chest bows over a
      // close foe (SHOT_BOW) his string hand stays at his jaw at 2 tiles.
      const sb = bowArm.getWorldPosition(new Vector3());
      const w = anchor.clone().sub(sb);
      const wa = w.dot(aim);
      const grip = anchor.clone().addScaledVector(aim, -wa + Math.sqrt(Math.max(0, wa * wa - w.lengthSq() + reach * reach)));
      const side = aim.clone().cross(UP).normalize(); // to his bow side, away from his chest
      reachArm(bowArm, bowFore, shoulder(bowI), bowRest[0], bowRest[1], grip, new Vector3(0, -1, 0).addScaledVector(side, 0.6), on);
      r.root.updateMatrixWorld(true);
      // the bow upright across the line, its belly to the foe (at rest it faces out to his right: bowTurn)
      const up = UP.clone().addScaledVector(aim, -aim.y).normalize();
      const want = basis(up, aim).multiply(basis(UP, new Vector3(0, 0, 1).applyAxisAngle(UP, -(sp.bowTurn ?? 0))).invert());
      const rest = r.grip.parent!.getWorldQuaternion(new Quaternion()).invert();
      r.grip.quaternion.copy(rest.clone().slerp(rest.clone().multiply(want), on));
      r.root.updateMatrixWorld(true);
      const held = skin.on(r.haft ?? r.grip, sp.grip);
      // the string hand on the line: at the string by the bow, drawn to his chin, flung back loosed
      const nock = anchor.clone().lerp(held, SHOT_NOCK);
      const full = anchor.clone().addScaledVector(aim, -SHOT_BACK);
      // flung straight back at the loose, level, not up over his shoulder when he shoots down
      const loose = full.clone().addScaledVector(new Vector3(aim.x, 0, aim.z).normalize(), -SHOT_LOOSE).addScaledVector(side, -0.08);
      const hold = tt < d0 ? full.clone().lerp(loose, ease(tt / d0)) : tt < d1 ? loose.clone().lerp(nock, ease((tt - d0) / (d1 - d0))) : tt < d2 ? nock.clone().lerp(full, ease((tt - d1) / (d2 - d1))) : full;
      reachArm(handArm, handFore, shoulder(1 - bowI), handRest[0], handRest[1], hold, aim.clone().negate().addScaledVector(UP, -0.7), on);
      r.root.updateMatrixWorld(true);
      const [top, bottom] = nocksAt();
      // his string in his fingers from the nocking to the loose, the arrow on it resting on his bow by his fist
      const fingers = shooting && on > 0.5 && tt >= d1 ? skin.on(handFore, handRest[1]) : undefined;
      skin.string(top, fingers, bottom);
      skin.arrow(fingers, fingers && held.clone().addScaledVector(aim, ARROW_PAST));
      ud.tip = skin.world(held);
      return;
    }
    if (r.capes?.[0]) r.capes[0].rotation.y = 0;
    const [top, bottom] = nocksAt();
    skin.string(top, undefined, bottom);
    skin.arrow();
    ud.tip = skin.world(skin.on(r.haft ?? r.grip, sp.grip));
  }

  /** A point held on an arm (model frame, at rest) where it is now, in the world: handAt answers it for this unit. */
  private followTip(v: View, arm: Object3D | undefined, rest: [number, number, number], haft?: Object3D): void {
    const p = (haft && this.haftTop(v, haft)) || (arm && this.boneWorld(v, arm, rest));
    if (p) v.model.userData.tip = p;
  }

  /**
   * The top of the staff on a rig's `haft` (Strike.onHaft), skinned as the GPU skins it: the highest vertex of the part
   * on that bone, found once. Frigg's staff, tilted in her fist by `aim` (the user 16/12: « Le rayon doit partir du
   * sommet du bâton »).
   */
  private haftTop(v: View, haft: Object3D): Vector3 | undefined {
    let skin: SkinnedMesh | undefined;
    v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && o.skeleton.bones.includes(haft as never) && (skin = o)));
    if (!skin) return undefined;
    if (skin.userData.top === undefined) {
      const pos = skin.geometry.attributes.position;
      let best = -Infinity;
      for (let k = 0; k < pos.count; k++) if (pos.getY(k) > best) (best = pos.getY(k)), (skin.userData.top = k);
    }
    skin.updateWorldMatrix(true, false);
    return skin.localToWorld(skin.getVertexPosition(skin.userData.top as number, new Vector3()));
  }

  /** A point carried by one of a rigged model's bones (model frame, at rest), where it is now in the world. */
  private boneWorld(v: View, bone: Object3D, rest: [number, number, number]): Vector3 | undefined {
    let skin: SkinnedMesh | undefined;
    v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && (skin = o)));
    const i = skin ? skin.skeleton.bones.indexOf(bone as never) : -1;
    if (!skin || i < 0) return undefined;
    const p = new Vector3(...rest).applyMatrix4(skin.skeleton.boneInverses[i]).applyMatrix4(bone.matrixWorld);
    // In the skinned mesh's own frame, where its vertices are: taken in the model's, the point was off by the model's
    // inner offset, the fire's ball born at its chest while its hand was up (the user, 04/12).
    skin.updateWorldMatrix(true, false);
    return skin.localToWorld(p);
  }

  /** A building's Déchiqueteur: its rotor spins round the body, hard as it strikes. */
  private ringFight(v: View, e: Entity, dt: number): void {
    v.weapon!.saw!.rotation.x += dt * (e.cooldown > 0 ? 9 : 1.5);
  }

  /**
   * A long socle's saw stops at its foe's edge: the simulation brings it within reach of its centre, and the
   * Hexapode's and Octopode's heads and saws then went into a building. Render only: the model is drawn that much back.
   */
  private standOff(v: View, e: Entity, foeView: View | undefined, foe: Entity | undefined, dt: number): void {
    let back = 0;
    const u = new Vector3();
    // Thor where his blow comes down on his foe's middle (hammer): back, or nearer if negative.
    if (e.type === 'thor' && foeView) {
      back = (v.model.userData.thorBack as number | undefined) ?? 0;
      u.subVectors(foeView.root.position, v.root.position).setY(0);
      if (u.lengthSq() > 1e-6) u.normalize();
      else back = 0;
    } else if (v.weapon?.saw && v.weapon.sawR && foe && foeView && e.cooldown > 0) {
      u.subVectors(foeView.root.position, v.root.position).setY(0);
      const d = u.length();
      if (d > 1e-3) {
        u.divideScalar(d);
        // The foe's near edge: a building's square footprint, a unit's radius.
        const edge = foe.def.kind === 'building' ? (foe.def as BuildingDef).size / 2 / Math.max(Math.abs(u.x), Math.abs(u.z)) : (foe.def as UnitDef).radius;
        const front = v.weapon.saw.getWorldPosition(new Vector3()).sub(v.model.getWorldPosition(new Vector3())).setY(0).dot(u) + v.weapon.sawR;
        back = Math.min(1.5, Math.max(0, front - (d - edge)));
      } else u.set(0, 0, 0);
    }
    const k = Math.min(1, dt * 8);
    v.model.position.x += (-u.x * back - v.model.position.x) * k;
    v.model.position.z += (-u.z * back - v.model.position.z) * k;
  }

  /** Lays a selection ring's meshes on the ground around (x, z), over dunes and slopes; only when it moved. */
  /** A short burst where a unit falls: a dozen dark drops (soberly, no gore), or sparks for a machine. */
  private burst(at: Vector3, mechanical: boolean): void {
    const n = mechanical ? 14 : 12;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (mechanical ? 1.2 : 0.6) + Math.random() * (mechanical ? 1.8 : 1);
      pos.set([at.x, at.y, at.z], i * 3);
      vel.set([Math.cos(a) * r, (mechanical ? 2 : 1.4) + Math.random() * 1.6, Math.sin(a) * r], i * 3);
    }
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(pos, 3));
    // Sizes in pixels: the camera is orthographic, where point sizes do not follow the zoom anyway.
    const pts = new Points(geom, burstMaterial(mechanical));
    pts.userData.noPick = true;
    this.scene.add(pts);
    this.bursts.push({ pts, vel, age: 0 });
  }

  /** A small flag planted on the rally point of each selected thing of ours that has one (a flying Caserne keeps its own). */
  private readonly rallyFlags: Group[] = [];

  private syncRallyFlags(world: World, selected: ReadonlySet<number>, player: number, now: number): void {
    const points = [...selected]
      .map((id) => world.entities.get(id))
      .filter((e): e is Entity => !!e && e.owner === player && !!e.rally)
      .map((e) => e.rally!);
    while (this.rallyFlags.length < points.length) {
      const flag = rallyFlag();
      this.scene.add(flag);
      this.rallyFlags.push(flag);
    }
    this.rallyFlags.forEach((flag, i) => {
      flag.visible = i < points.length;
      if (!flag.visible) return;
      const x = points[i].x / FP;
      const z = points[i].y / FP;
      flag.position.set(x, heightAt(this.map, x, z), z);
      animateRally(flag, now, i * 0.37);
    });
  }

  /**
   * A selection ring taking off or landing: in the air it lies flat under the flyer and is drawn over everything
   * (the ground below may be crowded), with a thread down to a spot on the ground marking where the flyer is.
   */
  private airRing(ring: Object3D, on: boolean): void {
    ring.userData.air = on;
    if (!ring.userData.thread) {
      const color = (ring.userData.core as MeshBasicMaterial).color;
      const glow = { color, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending };
      const thread = new Mesh(new CylinderGeometry(0.012, 0.012, 1, 4).translate(0, -0.5, 0), owned(new MeshBasicMaterial(glow)));
      const spot = new Mesh(new RingGeometry(0.1, 0.17, 24).rotateX(-Math.PI / 2), owned(new MeshBasicMaterial({ ...glow, opacity: 0.6 })));
      for (const m of [thread, spot]) {
        m.userData.air = true;
        m.userData.noPick = true;
        m.renderOrder = 10;
        ring.add(m);
      }
      ring.userData.thread = thread;
      ring.userData.spot = spot;
    }
    (ring.userData.thread as Mesh).visible = (ring.userData.spot as Mesh).visible = on;
    for (const m of ring.children as Mesh[]) {
      if (m.userData.air) continue;
      // Depth-tested in flight too: the flyer's own body hides the part of the ring behind it (never drawn over it).
      (m.material as Material).depthTest = true;
      m.renderOrder = on ? 10 : 2;
      if (!on) continue;
      // Flat again (it was laid over the ground).
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, 0);
      pos.needsUpdate = true;
      m.userData.flat = false; // lifted again on landing (see drape)
    }
    ring.userData.at = undefined; // lays itself over the ground again on landing
    if (!on) ring.position.y = 0;
  }

  /**
   * Lays a ground ring flat at its owner's height, never bent over the relief (by a cliff it would stretch up the
   * wall). It rises a little, up to RING_RISE, over a gentle rise round it (a ramp, a dune) so it does not sink into
   * it; a cliff it ignores (RING_CLIFF), so it never floats at the cliff top: the wall hides what is behind it.
   */
  private drape(ring: Object3D, x: number, z: number, baseY: number, over: [number, number][] = []): void {
    const k = ring.scale.x;
    const at = `${x.toFixed(2)},${z.toFixed(2)},${k.toFixed(2)}`;
    if (ring.userData.at === at) return;
    ring.userData.at = at;
    const core = (ring.children as Mesh[]).find((m) => m.material === ring.userData.core)!;
    const r = k * (core.geometry as RingGeometry).parameters.outerRadius;
    let top = 0;
    for (let i = 0; i < 32; i++) {
      const a = (i / 16) * Math.PI * 2; // two rounds: the outer edge, then halfway in
      const d = i < 16 ? r : r * 0.75;
      const h = heightAt(this.map, x + d * Math.cos(a), z + d * Math.sin(a)) - baseY;
      if (h <= RING_CLIFF) top = Math.max(top, h); // a cliff beyond: not followed, it hides that bit instead
    }
    ring.position.y = Math.min(top, RING_RISE);
    for (const [dx, dz] of over) {
      // no module across a cliff: that place does not lift it
      if (tileAt(this.map, Math.floor(x + dx), Math.floor(z + dz))?.level === tileAt(this.map, Math.floor(x), Math.floor(z))?.level) ring.position.y = Math.max(ring.position.y, heightAt(this.map, x + dx, z + dz) - baseY);
    }
    for (const m of ring.children as Mesh[]) {
      if (m.userData.air || m.userData.flat) continue; // the flyer's thread and ground spot; already flat
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, m.userData.lift);
      pos.needsUpdate = true;
      m.geometry.computeBoundingSphere();
      m.userData.flat = true;
    }
  }

  private create(e: Entity, player: number): View {
    if (e.def.kind === 'building') this.onBuilding(e);
    const root = new Group();
    root.userData.id = e.id;
    // Mineral fields use one of several geode clusters, turned and sized at random (stable per field).
    const roi = roiLook(e);
    const variant = e.type === 'minerai' ? MINERAL_VARIANTS[e.id % MINERAL_VARIANTS.length] : roi ? 'minotaureroi' : e.type;
    const body = model(variant, teamMaterials[e.owner] ?? neutral, e.id);
    body.scale.multiplyScalar(LOOK_SCALE[e.type] ?? 1);
    if (e.type === 'minerai') {
      body.rotation.y = ((e.id * 2654435761) % 1000) / 1000 * Math.PI * 2;
      body.userData.base = 0.85 + ((e.id * 40503) % 100) / 330;
    }
    const pivot = new Group(); // animated wrapper, so the model keeps its own transform
    pivot.add(body);
    if (SEATED[e.type] !== undefined) {
      // Set into the ground rather than standing on it: sunk a little, a soft contact shadow round its foot.
      body.position.y -= SEATED[e.type].sink;
      root.add(contactShadow(SEATED[e.type].shadow ?? (e.def as BuildingDef).size));
    }
    // Units are drawn larger than their collision size, as in classic RTS, to stay readable.
    // A unit drawn with a building's model (Caserne volante in flight) keeps the building's size.
    if (e.def.kind === 'unit' && DEFS[LOOKS[e.type] ?? e.type]?.kind !== 'building') body.scale.multiplyScalar(UNIT_SCALE); // on top of its LOOK_SCALE, not in its place
    if (isGod(e.def)) body.scale.multiplyScalar(GOD_SIZE);
    if (e.type === 'drakegeant') body.add(howdah(e.owner));
    // A Double énergétique has no cloak of its own (équilibreur 11/12, Q2 B): drawn plainly, as the simulation shows it.
    if ((e.def as UnitDef).cloaked && !e.illusion) ghost(body, e.type === 'minechimique');
    // Static unit models are marked for the ink pass (see Post), like the skinned characters.
    if (e.def.kind === 'unit')
      body.traverse((o) => {
        if (o instanceof Mesh && !(o instanceof SkinnedMesh) && !o.geometry.getAttribute('aUnit')) o.geometry.setAttribute('aUnit', new BufferAttribute(new Float32Array(o.geometry.getAttribute('position').count).fill(1), 1));
      });
    root.add(pivot);
    // Selection: a bright ring with a soft halo outside it.
    const r = ADJUSTED[e.type]?.cercle?.r ?? ringRadius(e);
    if (e.type === 'moissonneur') reaperCrystal(pivot);
    if ((e.def as { worker?: boolean }).worker && !pivot.getObjectByName('cargo')) {
      const cargo = new Mesh(new SphereGeometry(0.11, 6, 4), ore);
      cargo.name = 'cargo';
      cargo.position.set(0, 0.62, -0.2);
      pivot.add(cargo);
    } else if (e.type === 'drone') {
      // The Drone's load, cut out of its bin (concepts-z/splitcargo.py): golden like the ore it digs, not the
      // crystal blue Rodin painted it.
      for (const n of ['cargo', 'cargo_motte'])
        pivot.getObjectByName(n)?.traverse((m) => {
          if ((m as Mesh).isMesh) (m as Mesh).material = ore;
        });
    }
    const [core, halo] = e.owner === player ? RINGS.own : e.owner < 0 ? RINGS.neutral : this.hostile(e.owner, player) ? RINGS.enemy : RINGS.ally;
    const ring = new Group();
    ring.visible = false; // shown by sync, which starts its fade-in clock then (a view made while selected kept a NaN scale)
    // Floats a little above the ground, higher round buildings, so their plinths do not hide it.
    const lift = ADJUSTED[e.type]?.cercle?.lift ?? RING_LIFT[e.type] ?? (e.def.kind === 'building' ? 0.3 : 0.12);
    // Flat on the ground (rotation baked in), so its vertices can follow the terrain (see drape).
    // Own copies of the materials: the halo fades and the ring dims after selection (see sync).
    for (const [inner, outer, m, role] of [[r, r + RING_LINE, core, 'core'], [...haloBand(r), halo, 'halo']] as const) {
      const own = m.clone();
      own.color = m.color; // the role's shared colour (a new palette reaches it)
      const mesh = new Mesh(new RingGeometry(inner, outer, ringSides(outer)).rotateX(-Math.PI / 2), owned(own));
      mesh.userData.lift = lift;
      mesh.renderOrder = 2;
      ring.add(mesh);
      ring.userData[role] = mesh.material;
      ring.userData[`${role}Mesh`] = mesh;
    }
    // Selected: the dial draws the ring's line, halo, ticks and crowns in one pass, in place of the two above (see sync).
    // A ring, not a square: a flat quad shows up in the ambient occlusion and ink passes as a pale rectangle.
    // It turns by its uniforms, so the mesh itself can follow the terrain too.
    const outer = this.runes ? Math.max(runeReach(r), r + TICK_GAP + TICK_LONG + CROWN_OUT + 0.3) : r + TICK_GAP + TICK_LONG + CROWN_OUT + 0.3;
    // A Dieux player's: the circle of runes of the building pose instead, in the same colour, its glyphs those of the
    // unit's culture (data.ts CULTURE; runes round the other sides' units) (rune-ring.ts).
    const dial = new Mesh(new RingGeometry(Math.max(0.02, r - 0.08), outer, ringSides(outer)).rotateX(-Math.PI / 2), owned(this.runes ? runeDialMaterial(core.color, r, outer, (e.def as { faction?: string }).faction === 'dieux' ? cultureOf(e.type) : 'scandinave') : dialMaterial(core.color, r, outer)));
    dial.userData.lift = lift + 0.01;
    dial.onBeforeRender = (renderer) => (DIAL_RATIO.value = renderer.getPixelRatio());
    dial.renderOrder = 2;
    ring.add(dial);
    ring.userData.dial = dial;
    ring.traverse((o) => (o.userData.noPick = true));
    if (this.ringsKept) root.add(ring); // else on its view only while shown (showRing)
    let pools: Object3D | undefined;
    // A well whose ground is broken open casts its own light from below, no flat disc.
    const open = e.type === 'puits' && faultsOn(currentBiome()) ? brokenAt(this.map, e.x / FP, e.y / FP) : undefined;
    const lit = e.type === 'minerai' && faultsOn(currentBiome()) && !!oreAt(this.map, e.x / FP, e.y / FP);
    if (POOLS[e.type] && !open && !lit) {
      const list = POOLS[e.type].map(([x, z, r, c]) => {
        const p = pool(r, c);
        p.userData.noPick = true;
        p.position.set(x, 0.05, z);
        if (e.type === 'minerai') layPool(p, this.map, e.x / FP, e.y / FP, r);
        return p;
      });
      // A lone pool (a mineral field's, a well's) without a group round it: one node less on each.
      if (e.type === 'obelisque') {
        const foot = footShadow(3.9); // its base's width (tools/meshy/fable.mjs)
        layPool(foot, this.map, e.x / FP, e.y / FP, 3.9 / 2 + FOOT_REACH, true);
        list.unshift(foot);
      }
      pools = list.length === 1 ? list[0] : new Group().add(...list);
      root.add(pools);
    }
    if (PLAZAS[e.type]) {
      root.add(plaza(...PLAZAS[e.type]));
      body.position.y += 0.24; // stands on the plaza's upper step
    }
    let scaffold: Object3D | undefined;
    let site: View['site'];
    let stages: View['stages'];
    let seam: Mesh | undefined;
    let print: View['print'];
    let mat: View['mat'];
    let growing: View['grow'];
    let swelling: View['swell'];
    if (e.def.kind === 'building' && (e.def as BuildingDef).absorbs) {
      // Z: assembled by the drone merged into it, it unfolds by itself (see sync); no site, no frame.
      if (e.buildLeft > 0) {
        const box = new Box3().setFromObject(body);
        const plane = new Plane(new Vector3(0, -1, 0), 0);
        // The armature: the building's own edges in cyan, rising ahead of the plates.
        const frame = new Plane(new Vector3(0, -1, 0), 0);
        const frameMaterial = owned(new LineBasicMaterial({ color: 0x7ff5ff, transparent: true, opacity: Z_FRAME_OPACITY, depthWrite: false, clippingPlanes: [frame] }));
        const originals: [Mesh, Material | Material[]][] = [];
        const meshes: Mesh[] = [];
        body.traverse((o) => {
          if ((o as Mesh).isMesh) meshes.push(o as Mesh);
        });
        const lines = meshes.map((mesh) => {
          const l = new LineSegments(edgesOf(mesh.geometry), frameMaterial);
          l.userData.noPick = true;
          mesh.add(l);
          return l;
        });
        meshes.forEach((mesh) => {
          originals.push([mesh, mesh.material]);
          mesh.material = cutSolid(mesh.material, plane);
        });
        print = { plane, frame, frameMaterial, lines, bottom: box.min.y, top: box.max.y, originals };
        const half = (e.def as BuildingDef).size / 2;
        // A square outline round the footprint (a four-sided ring turned by 45°).
        seam = new Mesh(new RingGeometry(half * 0.98, half * 1.04, 4, 1), owned(new MeshBasicMaterial({ color: 0x7ff5ff, transparent: true, opacity: 0.22, depthWrite: false, side: DoubleSide })));
        seam.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
        seam.scale.setScalar(Math.SQRT2);
        seam.userData.noPick = true;
        root.add(seam);
      }
    } else if (e.def.kind === 'building' && !(e.def as BuildingDef).warp && e.buildLeft > 0) {
      // Built by workers: a building site (see sync), the type's own modelled states if it has them (site-states.ts).
      const own = siteModels(e.type);
      if (own.length && siteFiles(e.type).every(hasModel)) stages = siteStages(own, body, e);
      const size = new Box3().setFromObject(body).getSize(new Vector3());
      const made = stages ? undefined : buildingSite((e.def as BuildingDef).size, size);
      site = made;
      // The scaffolding (poles, walkways) stands about half a cell outside the model; a little more so its corners stay inside.
      ring.userData.site = Math.max(1, ((Math.max(size.x, size.z) / 2 + 0.5) * 1.15) / r);
      if (made) root.add(made.footing, ...made.storeys);
    } else if (e.def.kind === 'building' && e.buildLeft > 0 && (e.def as { faction?: string }).faction === 'isdaris') {
      // Isdaris: its skeleton grows, then the marble rises (render/materialise.ts; the user's pick B, 2026-11-26).
      mat = materialise(body, root);
    } else if (e.def.kind === 'building' && e.buildLeft > 0 && e.type === 'antre') {
      // The Antre: a mound of the local earth swells, then the rock pierces it (render/swell.ts; the user, 05/12).
      const b = currentBiome();
      const t = tileAt(this.map, Math.floor(e.x / FP), Math.floor(e.y / FP));
      swelling = swell(body, root, b.levels[Math.min(2, t?.level ?? 0)].clone().lerp(b.patch, 0.3), e.id);
    } else if (e.def.kind === 'building' && e.buildLeft > 0 && (grows(body) || (e.def as { faction?: string }).faction === 'dieux')) {
      // A Dieux tree grows, trunk, branches, then leaves; the other Dieux buildings appear the same way, from the
      // ground up and out (render/grow.ts; backlog 176, the user 04/12).
      growing = grow(body, root, e.type === 'branche');
    } else if (e.def.kind === 'building') {
      // Warped in (the Dieux): it rises inside a wireframe while it materialises.
      const size = new Box3().setFromObject(body).getSize(new Vector3());
      scaffold = new LineSegments(new EdgesGeometry(new BoxGeometry(size.x * 1.05, size.y * 1.02, size.z * 1.05, 3, 2, 3)), scaffoldMaterial);
      scaffold.position.y = (size.y * 1.02) / 2;
      scaffold.userData.noPick = true;
      root.add(scaffold);
    }
    this.scene.add(root);
    // Buildings and new units face the map centre.
    const facing = PAINTED_VIEW.has(e.type) ? 0 : Math.atan2(this.map.width / 2 - e.x / FP, this.map.height / 2 - e.y / FP);
    let fx: View['fx'];
    if (e.type === 'puits') {
      const light = open && lightsOf(this.map);
      const well = light ? wellFx(body, e.id, PIT_DEPTH - 0.1, () => light.level(open.field)) : wellFx(body, e.id);
      root.add(well.group);
      fx = well;
    }
    fx ??= armillaries(body, e.id) ?? floaters(body, e.id, e.type === 'emetteur' || e.type === 'deflecteur') ?? undefined;
    if (e.type === 'assimilateur') fx = assimFx(body, e);
    if (e.type === 'centrerecherche') fx = centreFx(body, e, fx); // its gyroscope (spin_*, floaters) and its light breathing
    if (e.type === 'armement' || e.type === 'armementplus') fx = forgeFx(body, e);
    if (e.type === 'optimisation') fx = optimFx(body, e);
    if (e.type === 'centrek') fx = centreKFx(body, e);
    if (e.type === 'artefacterie') fx = artefactFx(body, e); // its ring of fire (render only)
    if (e.type === 'mastodonte') fx = thrusterFx(body, e);
    if (e.type === 'coleoptere') fx = wingFx(body, e);
    if (e.type === 'zespion') fx = spyEyeFx(body, e);
    if (e.type === 'droneprotecteur') {
      // Hovering, it cast its plates and body as hard dark squares on the ground (0.9.182): a soft disc under it instead.
      body.traverse((o) => { o.castShadow = false; });
      root.add(contactShadow(0.75));
    }
    if (e.type === 'behemoth') {
      // Its halo lights the ground under it (the board C v2): left on the ground while the lens flies, not lifted with it.
      const halo = body.getObjectByName('fx_halo');
      if (halo) { root.updateMatrixWorld(true); root.attach(halo); halo.position.y = 0.03; }
    }
    if (e.type === 'reservepsy' && !body.getObjectByName('fx_cuve')) { // the old model's rings and halo; Fable's has its own
      const reserve = reserveFx(body, e.id);
      root.add(reserve.group);
      fx = reserve;
    }
    if (body.getObjectByName('float_robot')) fx = assemblerFx(body, e); // the Psycho-assembleur's tube at work
    if (e.type === 'primordial') fx = primordialFx(body, e) ?? fx; // its fountain's magic water (render only)
    if (e.type === 'fontaine') fx = fontaineFx(body, e) ?? fx; // its pool, stream and papyrus alive (render only)
    const insect = insectLegs(body);
    // Measured before the view is placed or turned; the first move is a jump from the origin, not a step.
    const wheels: NonNullable<View['wheels']> = [];
    root.updateMatrixWorld(true); // the unit's scale must be in before the tyres are measured
    body.traverse((o) => {
      if (/^zwheel_\d+$/.test(o.name) || o.name === 'spin_anneau') { // the Discobole's monowheel rolls as a wheel
        const b = new Box3().setFromObject(o);
        wheels.push({ o, r: (b.max.y - b.min.y) / 2, heavy: o.name === 'spin_anneau' });
      }
    });
    const apart = e.type === 'octopode' || e.type === 'hexapode' || e.type === 'dronecombat'; // legs close together: their feet step round where they stand, not gathered in
    const drone = e.type === 'dronecombat' ? DRONE_GATHER : e.type === 'drone' ? SPIDER_GATHER : undefined;
    for (const l of insect ?? []) l.ik = legRig(l, pivot, drone ?? (apart ? 0 : undefined));
    const rigged = !!insect?.every((l) => l.ik);
    if (!rigged) for (const l of insect ?? []) l.ik = undefined;
    if (rigged) {
      // Thin feet cast next to no shadow: soft contact discs under each foot and the body ground the walker.
      for (const l of insect!) root.add((l.ik!.shadow = contactShadow(l.ik!.reach * 0.32)));
      const box = new Box3().setFromObject(body).getSize(new Vector3());
      root.add(contactShadow(Math.min(box.x, box.z) * 0.55));
    }
    // Wheels roll by the ground covered: with a cycle of 2π the phase is the distance itself. Legs with knees set
    // their cycle from their stride as they go (see walk).
    const hip = insect?.[0].o.getWorldPosition(new Vector3()).y ?? 0;
    const spider = rigged && e.type === 'drone';
    if (spider) spiderBeats(insect!);
    const gait = insect
      ? { x: 0, z: 0, phase: e.id, cycle: rigged ? 1 : gaitCycle(body, insect), hip, crouch: spider ? SPIDER_CROUCH : rigged ? walkCrouch(insect, hip) : 0, speed: 0, stride: 0.5, far: apart && rigged ? strideApart(insect) : undefined,
        turn: spider ? { yaw: 0, r: Math.max(...insect.map((l) => Math.hypot(l.ik!.home.x, l.ik!.home.z))), share: 0 } : undefined }
      : wheels.length
        ? { x: 0, z: 0, phase: 0, cycle: Math.PI * 2, hip: 0, crouch: 0, speed: 0, stride: 0 }
        : undefined;
    if (insect || wheels.length) {
      // Z walkers are mostly thin legs: an invisible box round the whole body catches clicks between them.
      const box = new Box3().setFromObject(body);
      const hit = new Mesh(new BoxGeometry(...box.getSize(new Vector3()).toArray()), PICK_PROXY);
      hit.position.copy(box.getCenter(new Vector3()));
      pivot.add(hit);
    }
    let dock: View['dock'];
    if (e.type === 'pod' || e.type === 'podsup') {
      const box = new Box3().setFromObject(body).getSize(new Vector3());
      // The Pod supérieur's mouths lie flat on its plinth, just out from its turning fins (tools/blender/z_podsup.py RB, ZB)
      dock = e.type === 'podsup' ? podDock(0.69, box.y, 0.38, 0.341) : podDock(Math.min(box.x, box.z) * 0.42, box.y);
      root.add(dock.ports, dock.arm);
    }
    const rotors: Object3D[] = [];
    body.traverse((o) => {
      if (/^zrotor_\d+$/.test(o.name)) rotors.push(o);
    });
    const legs: { o: Object3D; phase: number }[] = [];
    body.traverse((o) => {
      // A puller's two legs half a stride apart, the second puller a little out of step with the first.
      const m = /^zstep_(\d)(\d)$/.exec(o.name);
      if (m) legs.push({ o, phase: Number(m[2]) * Math.PI + Number(m[1]) * 0.9 });
    });
    const cart = legs.length ? { legs, vat: body.getObjectByName('zvat'), pumper: body.getObjectByName('zpumper'), lever: body.getObjectByName('zlever'), roll: 0, x: NaN, z: NaN } : undefined;
    const arms = ['zarm_0', 'zarm_1'].map((n) => body.getObjectByName(n)).filter((o): o is Object3D => !!o).map((upper) => ({ upper, tip: upper.getObjectByName(`${upper.name}_tip`) }));
    // The planted Furieux (a building, never turned otherwise) shows its screaming face (glTF +Z) to the player's camera,
    // which looks from +x +z (src/camera.ts) (the user, 09/12: « le visage orienté vers nous »).
    if (FACES_US[e.type]) pivot.rotation.y = FACES_US[e.type];
    const v: View = { type: e.type, roi, owner: e.owner, gait, wheels: wheels.length ? wheels : undefined, arms: arms.length ? arms : undefined, root, model: pivot, ring, scaffold, site, stages, seam, print, mat, grow: growing, swell: swelling, pools, fx, dock, rotors: rotors.length ? { list: rotors, spin: e.def.kind === 'building' ? 0 : 7 } : undefined, cart, heading: facing, target: facing, cargo: pivot.getObjectByName('cargo'), seen: false, unit: e.def.kind === 'unit',
      // Jörmungand is drawn by render/serpent.ts, not swayed by a rig.
      rig: e.type === 'jormungandr' ? undefined : findRig(body, body.getWorldScale(new Vector3()).x, e.id),
      baked: bakedOf(body),
      limbs: { legL: body.getObjectByName('leg_l'), legR: body.getObjectByName('leg_r'), armL: body.getObjectByName('arm_l'), armR: body.getObjectByName('arm_r'), insect } };
    if (e.type === 'jormungandr' && serpentShape) {
      // The Blender coil stays as it is, hidden (it answers clicks only while nothing of the serpent shows); a living serpent in its
      // colours is drawn instead. Just summoned (its whole lifetime ahead): it rises out of the ground.
      const materials = { team: teamMaterials[e.owner] ?? teamMaterials[0], skin: serpentSkins[e.owner] ?? serpentSkins[0] };
      body.visible = false;
      const life = (e.def as UnitDef).lifetime ?? 0;
      v.serpent = new Serpent(serpentShape, materials, (x, z) => heightAt(this.map, x, z), e.id, life > 0 && e.ttl >= ticks(life) - 2, this.serpentState(v, e, facing));
      pivot.add(v.serpent.group);
    }
    const clips = body.userData.clips as AnimationClip[] | undefined;
    if (clips) {
      v.mixer = new AnimationMixer(body);
      v.clips = new Map(clips.map((c) => [c.name, v.mixer!.clipAction(c)]));
      for (const once of [CLIP.die, CLIP.sit, CLIP.stand]) {
        const a = v.clips.get(once);
        if (!a) continue;
        a.setLoop(LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      play(v, CLIP.idle, 0.8);
      v.mixer.setTime((e.id % 17) / 7); // out of step with each other
    }
    if (v.unit) {
      // Just finished on a Plate-forme's deck: start there, facing as it was built, and drive off.
      const to = new Vector3(e.x / FP, 0, e.y / FP);
      const now = performance.now();
      for (const b of this.views.values()) {
        const h = b.handoff;
        if (!h || h.type !== e.type || h.owner !== e.owner || now - h.time > 500 || Math.hypot(h.at.x - to.x, h.at.z - to.z) > 5) continue;
        b.handoff = undefined;
        const d = Math.hypot(h.at.x - to.x, h.at.z - to.z);
        v.emerge = { from: h.at.clone(), age: 0, time: Math.min(1.6, Math.max(0.7, d / 1.5)) };
        v.heading = h.yaw;
        v.target = Math.atan2(to.x - h.at.x, to.z - h.at.z);
        if (h.ramp) {
          // Down the Plate-forme's ramp at a walk, then on round its deck if the place is behind (point 432).
          const [top, foot] = h.ramp;
          const via = [top, foot];
          const out = foot.clone().sub(top).setY(0).normalize();
          const back = to.clone().sub(foot).dot(out);
          if (back < 0) {
            const side = new Vector3(out.z, 0, -out.x);
            const s = Math.sign(to.clone().sub(foot).dot(side)) || 1;
            const aside = foot.clone().addScaledVector(side, s * 2.4).addScaledVector(out, 0.6);
            via.push(aside);
            if (back < -1) via.push(aside.clone().addScaledVector(out, Math.max(back, -3.6) - 0.6)); // along its side, not through it
          }
          const length = [h.at, ...via, to].slice(1).reduce((a, p, i, all) => a + p.distanceTo(i ? all[i - 1] : h.at), 0);
          v.emerge = { from: h.at.clone(), age: 0, time: Math.min(3.6, Math.max(1.4, length / 1.2)), via };
          v.target = Math.atan2(top.x - h.at.x, top.z - h.at.z);
        }
        if (v.gait) [v.gait.x, v.gait.z] = [h.at.x, h.at.z];
        break;
      }
    }
    if (v.unit) xrayable(pivot, e.owner);
    // A building materialising hides nothing yet: it joins the silhouettes' occluders once built (see sync).
    else if (e.def.kind === 'building' && !mat) occluder(pivot, e.owner);
    stableShadowDepth(root);
    this.contacts.add(root);
    this.views.set(e.id, v);
    if (stages) showStage(v, siteState(e.type, 1 - e.buildLeft / ticks((e.def as BuildingDef).buildTime)));
    if (e.type === 'baliste') this.ringAt(e.id, 0); // its ring's own material from the start: the warm-up readies it
    return v;
  }
}

/** A model's edges for the Z armature, worked out once per shared geometry (a type's model, or its painted relief of
 * up to 50 000 points, is the same for every building of it): finding them held a frame for 45 ms each time a Z building
 * was begun, 200 ms on a slow machine. Those are shared in turn, never freed with a view (as many as there are types).
 * A geometry that is one view's own (a stand-in model made for one building) gets edges of its own, freed with it. */
const EDGES = new WeakMap<BufferGeometry, EdgesGeometry>();
/**
 * Kit d'invisibilité (the user 07/12: « des parties de squelette LCD de l'unité qui se révèlent de manière évolutive »,
 * no balls of light): the unit's own edges in the Z's LCD green, seen through its body, revealed part after part from
 * the ground up in steps as an LCD draws, then kept dim and flickering a little while the kit hides it (dropSkeleton).
 */
function lcdSkeleton(v: View): void {
  const meshes: Mesh[] = [];
  v.model.traverse((o) => {
    const m = o as Mesh;
    // its drawn parts only: no hidden hit box, no glow or glass
    if (m.isMesh && !(o as SkinnedMesh).isSkinnedMesh && o.visible && !o.userData.noPick && [m.material].flat().every((x) => x.visible && !x.transparent)) meshes.push(m);
  });
  if (!meshes.length) return;
  v.model.updateMatrixWorld(true);
  const y = new Map(meshes.map((m) => [m, new Box3().setFromObject(m).getCenter(new Vector3()).y]));
  meshes.sort((a, b) => y.get(a)! - y.get(b)!);
  const mat = owned(new LineBasicMaterial({ color: 0x5aa83c, transparent: true, opacity: 0.26, depthTest: false, depthWrite: false }));
  const parts = meshes.map((mesh, i) => {
    const line = new LineSegments(new EdgesGeometry(mesh.geometry, 30), mat);
    line.userData.noPick = true;
    line.renderOrder = 5;
    mesh.add(line);
    return { line, n: line.geometry.attributes.position.count, at: (i / meshes.length) * 1.0 };
  });
  v.skel = { age: 0, parts, mat };
}

function stepSkeleton(v: View, dt: number): void {
  const s = v.skel!;
  s.age += dt;
  const step = Math.floor(s.age * 15) / 15; // an LCD's refresh
  for (const p of s.parts) {
    const k = Math.max(0, Math.min(1, (step - p.at) / 0.35));
    p.line.geometry.setDrawRange(0, Math.floor((k * p.n) / 2) * 2);
  }
  s.mat.opacity = 0.26 * (Math.random() < 0.06 ? 0.6 : 1);
}

function dropSkeleton(v: View): void {
  const s = v.skel!;
  for (const p of s.parts) {
    p.line.removeFromParent();
    p.line.geometry.dispose();
  }
  s.mat.dispose();
  v.skel = undefined;
}

function edgesOf(g: BufferGeometry): EdgesGeometry {
  if (!SHARED.has(g)) return new EdgesGeometry(g, 35);
  let edges = EDGES.get(g);
  if (!edges) {
    edges = new EdgesGeometry(g, 35);
    SHARED.add(edges);
    EDGES.set(g, edges);
  }
  return edges;
}

/** Isdaris extensions' marks (render/units.ts extensionMarks): a shape (0 octahedron, 1 tetrahedron, 2 sphere) and a colour,
 * the three a building can carry each apart. */
/** The building's modelled extensions (`ext_<type>`, render/models via tools/meshy/fable.mjs): each hung on a pivot at
 * its box's centre, since meshopt leaves a node's own origin elsewhere; its beam (`fx_faisceau`) beside. Null when none. */
function extensionParts(model: Object3D): View['extParts'] {
  const found: Object3D[] = [];
  model.traverse((o) => void (o.name.startsWith('ext_') && !o.parent?.name.startsWith('ext_') && found.push(o)));
  if (!found.length) return null;
  model.updateWorldMatrix(true, true);
  const beam = model.getObjectByName('fx_faisceau');
  return found.map((o) => {
    const parent = o.parent!;
    const pivot = new Group();
    pivot.position.copy(parent.worldToLocal(new Box3().setFromObject(o).getCenter(new Vector3())));
    parent.add(pivot);
    pivot.updateWorldMatrix(true, false);
    pivot.attach(o);
    o.visible = true; // an addition hidden in its file's model (models.ts ADDONS): its pivot shows it from here on
    // The beam is the Miniportail's: it alone floats; the Cuve génétique and the Laboratoire stand on the building.
    // Its rings (`anneau_*`, the Laboratoire's) float over it, each from its own height.
    const rings = o.children.filter((c) => c.name.startsWith('anneau_')).map((c) => ({ o: c, y: c.position.y }));
    // The Tour's Observatoire stands where its top cannon and vat were (models.ts splitAbove).
    const hides = o.name === 'ext_observation' ? model.getObjectByName('haut') : undefined;
    return { type: o.name.slice(4), pivot, hides, y: pivot.position.y, beam: o.name === 'ext_miniportail' ? beam : undefined, rings };
  });
}

const EXT_LOOKS: Record<string, [number, number]> = {
  miniportail: [0, 0x5ae0ff], cuvegenetique: [2, 0x8aff7a], laboratoire: [1, 0xc08aff],
  assembleur: [0, 0x5ae0ff], balise: [1, 0xffd060], totem: [2, 0xc08aff],
  autel: [1, 0xff7ab8], pyramide: [0, 0xffd060], observatoire: [2, 0x5ae0ff],
  relais: [1, 0xff5a5a], porte: [2, 0xc08aff], concentrateur: [0, 0x5ae0ff],
};

/** Staff heads in a static model's own frame: Hadès's, his Rayon de mort leaves it (the user's ask, 2026-12-02). */
// Hadès's bident: its two prongs' top, in his model's frame (v16, on the common fist's grip).
const STAFF_TIPS: Record<string, [number, number, number]> = { hades: [-0.651, 3.073, 0.828], dronecombat: [-0.24, 0.56, 0.8], bourdon: [-0.01, 0.554, 1.064] };

/**
 * The Minotaure Roi's diadem (the user's ask, 2026-12-02: a diadem in the Minotaure's colours): a bronze-gold circlet
 * rising to a marble peak with an amber gem, drawn by gpt-image-2 from the Minotaure and made 3D by Meshy
 * (public/models/diademe-meshy.glb). Loaded the first time a Roi is seen; worn from the next frame.
 */
let diadem: Mesh | undefined;
let diademAsked = false;
function crownMesh(): Mesh | undefined {
  if (!diademAsked) {
    diademAsked = true;
    new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(`${import.meta.env.BASE_URL}models/diademe-meshy.glb`)
      .then((g) => {
        g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => {
          if (diadem || !(o as Mesh).isMesh) return;
          const m = o as Mesh;
          const mat = m.material as MeshStandardMaterial;
          // A brighter bronze, with a faint glow of its own so it reads at a distance.
          mat.metalness = 0.5;
          mat.roughness = 0.35;
          mat.emissive.set(0x4a3410);
          diadem = new Mesh(m.geometry.clone().applyMatrix4(m.matrixWorld), mat);
        });
      })
      .catch(() => undefined); // no diadem then: the Roi is still told by its size
  }
  return diadem && new Mesh(diadem.geometry, diadem.material);
}
/** Where the diadem sits on the Minotaure's lowered head (the model's frame), its peak over the brow, and how big
 * (the user, 2026-12-02: on top of the skull and centred on it, checked from the front and the side, walking and
 * striking; big enough to read from the usual height). */
/**
 * The Drake géant's howdah, from its board (eq-0512/drake-geant/piste-1-x2-sans-drapeau.png, the user 07/12): a gold
 * deck railed round with cyan-tipped posts, a banner in its player's colour down each flank. No crest: its head hangs
 * low in flight, two gold horns on it read as stray cones (first film, 07/12).
 * Simple shapes in the body's frame (the Drake's model, 2.1 across the wings, head +z): its flight is shape keys, no
 * bones, so drakeRide carries the deck on its back as it rises and falls.
 */
// Dark gold: lit by the sun and the bloom, a brighter one read as a glowing yellow crate (first film, 07/12).
const HOWDAH_GOLD = new MeshStandardMaterial({ color: 0x9a6a22, emissive: 0x1c1004, emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.45 });
const HOWDAH_TIP = new MeshBasicMaterial({ color: 0x8ff6ff });
const HOWDAH_WOOD = [0x7a4a26, 0x8c5a30].map((color) => new MeshStandardMaterial({ color, roughness: 0.85 }));
const BANNERS = new Map<number, MeshStandardMaterial>();
/** Deck: half its width, its length, how far it stands over the back's top, along the spine from its middle (z). */
const DECK = { half: 0.1, length: 0.46, lift: 0.04, z: 0.3 };
/** Where its spine is read (z, the body's frame) to carry the deck. */
const SPINE_AT = [0.5, 0.1];
function howdah(owner: number): Group {
  const g = new Group();
  g.name = 'howdah';
  const deck = new Group();
  deck.name = 'deck';
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: Material = HOWDAH_GOLD) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    deck.add(b);
  };
  const { half, length } = DECK;
  // Its floor's frame in gold: a solid gold floor read as a yellow crate from above (second film, 07/12).
  for (const x of [-half, half]) box(0.022, 0.022, length + 0.02, x, 0, 0);
  for (const z of [-length / 2, 0, length / 2]) box(half * 2, 0.022, 0.022, 0, 0, z);
  // A floor of wooden planks inside it, across, two tones by turns: the Drake's back no longer seen through (the user 07/12).
  const planks = 9;
  for (let i = 0; i < planks; i++) box(half * 2 - 0.004, 0.012, length / planks - 0.004, 0, 0.002, (i + 0.5) / planks * length - length / 2, HOWDAH_WOOD[i % 2]);
  for (const x of [-half, half]) {
    for (let i = 0; i < 4; i++) {
      const z = (i / 3 - 0.5) * length;
      const post = new Mesh(new CylinderGeometry(0.008, 0.01, 0.08, 6), HOWDAH_GOLD);
      post.position.set(x, 0.05, z);
      const tip = new Mesh(new ConeGeometry(0.012, 0.035, 6), HOWDAH_TIP);
      tip.position.set(x, 0.105, z);
      deck.add(post, tip);
    }
    box(0.008, 0.008, length, x, 0.07, 0); // the rails, top and middle
    box(0.006, 0.006, length, x, 0.04, 0);
  }
  for (const z of [-length / 2, length / 2]) box(half * 2, 0.008, 0.008, 0, 0.07, z);
  let banner = BANNERS.get(owner);
  if (!banner) BANNERS.set(owner, (banner = new MeshStandardMaterial({ color: TEAM_COLORS[owner] ?? 0x3a7bff, roughness: 0.7, side: DoubleSide })));
  for (const x of [-1, 1]) {
    const cloth = new Mesh(new PlaneGeometry(0.2, 0.24), banner); // as on its board, half the flank's height
    cloth.position.set(x * (half + 0.012), -0.13, 0.05);
    cloth.rotation.y = Math.PI / 2;
    const hem = new Mesh(new BoxGeometry(0.006, 0.014, 0.21), HOWDAH_GOLD); // its gold rod
    hem.position.set(x * (half + 0.012), -0.006, 0.05);
    deck.add(cloth, hem);
  }
  g.add(deck);
  return g;
}
/**
 * The Drake géant's gold armour, from its board (the user 07/12: « ajouter cornes et armure »): a helm over its head and
 * horns, a plate down its chest, plates on its shoulders, harness straps round its body and gold rings down its tail. Cut out of its own
 * skin, lifted off it a little, and sharing its shape keys: it bends with every wing beat, never through it.
 * `toBody`: from the skin's frame to the body's (head +z, 2.1 across the wings), where its parts are told apart.
 */
function armour(skin: Mesh, toBody: Matrix4): Mesh {
  const geo = skin.geometry;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const at = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i).applyMatrix4(toBody));
  // Its trunk, not its wings: within this of the middle line.
  const TRUNK = 0.11;
  let headTop = -Infinity;
  for (const p of at) if (p.z > ARMOUR.head && Math.abs(p.x) < TRUNK) headTop = Math.max(headTop, p.y);
  const worn = (p: Vector3) =>
    Math.abs(p.x) < TRUNK &&
    ((p.z > ARMOUR.head && p.y > headTop - ARMOUR.helm) || // helm and horns
      ARMOUR.straps.some((z) => Math.abs(p.z - z) < ARMOUR.strap) || // harness
      (p.z > ARMOUR.chest[0] && p.z < ARMOUR.chest[1] && p.y > ARMOUR.chestOver && p.y < ARMOUR.chestUnder) || // chest plate, over its forelegs
      (p.z > ARMOUR.shoulders[0] && p.z < ARMOUR.shoulders[1] && Math.abs(p.x) > ARMOUR.shoulderOut && p.y > ARMOUR.shoulderOver)); // shoulders
  const index = geo.index;
  const tris = index ? Array.from(index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const keep = new Map<number, number>();
  const out: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const f = [tris[t], tris[t + 1], tris[t + 2]];
    if (!worn(at[f[0]].clone().add(at[f[1]]).add(at[f[2]]).divideScalar(3))) continue; // its middle: its triangles are wider than a strap
    for (const i of f) {
      if (!keep.has(i)) keep.set(i, keep.size);
      out.push(keep.get(i)!);
    }
  }
  // Lifted off the skin along its normal, by ARMOUR.lift in the body's units.
  const lift = ARMOUR.lift / new Vector3().setFromMatrixScale(toBody).x;
  const src = [...keep.keys()];
  const shell = new BufferGeometry();
  const p = new Float32Array(src.length * 3);
  src.forEach((i, j) => {
    const n = nrm ? new Vector3().fromBufferAttribute(nrm, i).normalize() : new Vector3();
    p.set([pos.getX(i) + n.x * lift, pos.getY(i) + n.y * lift, pos.getZ(i) + n.z * lift], j * 3);
  });
  shell.setAttribute('position', new BufferAttribute(p, 3));
  shell.setIndex(out);
  shell.morphTargetsRelative = geo.morphTargetsRelative;
  shell.morphAttributes.position = (geo.morphAttributes.position ?? []).map((a) => {
    const d = new Float32Array(src.length * 3);
    src.forEach((i, j) => d.set([a.getX(i), a.getY(i), a.getZ(i)], j * 3));
    return new BufferAttribute(d, 3);
  });
  shell.computeVertexNormals();
  shell.setAttribute('aUnit', new BufferAttribute(new Float32Array(src.length).fill(1), 1)); // the ink pass's outline, as its body
  const plate = new Mesh(shell, HOWDAH_GOLD);
  plate.name = 'armour';
  plate.morphTargetInfluences = skin.morphTargetInfluences; // the same array: its flight drives both
  plate.morphTargetDictionary = skin.morphTargetDictionary;
  return plate;
}
/** Where its armour is cut (the body's frame): past `head` its helm, the top `helm` of it; harness and tail `straps` at these z,
 * `strap` half wide; the chest plate between `chest`, between `chestOver` and `chestUnder` (its forelegs, below, stay red as on its board); shoulder plates between `shoulders`, out past
 * `shoulderOut`, over `shoulderOver`; `lift`, off the skin. */
const ARMOUR = { head: 0.64, helm: 0.09, straps: [0.04, 0.2, -0.3, -0.45], strap: 0.03, chest: [0.5, 0.66], chestOver: 0.18, chestUnder: 0.3, shoulders: [0.25, 0.55], shoulderOut: 0.06, shoulderOver: 0.3, lift: 0.006 };
const [RIDE_M, RIDE_P] = [new Matrix4(), new Vector3()];
/** Reads its spine where the howdah sits, this frame's shape keys applied, and sets the deck on it. */
function drakeRide(v: View): void {
  const g = v.model.getObjectByName('howdah');
  const body = g?.parent;
  if (!g || !body) return;
  type Ride = { mesh: Mesh; spine: number[]; rest: Vector3[] };
  let ride = g.userData.ride as Ride | undefined;
  body.updateWorldMatrix(true, true);
  const toBody = (m: Mesh) => RIDE_M.copy(body.matrixWorld).invert().multiply(m.matrixWorld);
  if (!ride) {
    // Its body: the mesh with most shape keys' vertices (the saddle is the other).
    let mesh: Mesh | undefined;
    body.traverse((o) => {
      if (o instanceof Mesh && o.morphTargetInfluences && o.geometry.getAttribute('position').count > (mesh?.geometry.getAttribute('position').count ?? 0)) mesh = o;
    });
    if (!mesh) return;
    // The Drake's own saddle (the other mesh) poked through the howdah's floor: the howdah takes its place, its banners
    // in the player's colour (the user 07/12).
    body.traverse((o) => o instanceof Mesh && o !== mesh && o.morphTargetInfluences && (o.visible = false));
    const pos = mesh.geometry.getAttribute('position');
    const m = toBody(mesh);
    // The spine's top over each place: on its middle line, the highest vertex near that z.
    const top = (z: number, near = 0.05) => {
      let best = -1;
      let y = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        RIDE_P.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (Math.abs(RIDE_P.x) < 0.04 && Math.abs(RIDE_P.z - z) < near && RIDE_P.y > y) [best, y] = [i, RIDE_P.y];
      }
      return best;
    };
    const spine = SPINE_AT.map((z) => top(z));
    if (spine.includes(-1)) return;
    const rest = spine.map((i) => RIDE_P.fromBufferAttribute(pos, i).applyMatrix4(m).clone());
    g.userData.ride = ride = { mesh, spine, rest };
    mesh.add(armour(mesh, m));
  }
  const m = toBody(ride.mesh);
  const [front, back] = ride.spine.map((i) => ride!.mesh.getVertexPosition(i, new Vector3()).applyMatrix4(m));
  const deck = g.getObjectByName('deck')!;
  const lean = Math.atan2(front.y - back.y, front.z - back.z) - Math.atan2(ride.rest[0].y - ride.rest[1].y, ride.rest[0].z - ride.rest[1].z);
  // On the line between its two spine points, at the deck's middle, standing over the higher of them at rest.
  const k = (DECK.z - back.z) / (front.z - back.z);
  deck.position.set(0, back.y + (front.y - back.y) * k + Math.max(0, Math.max(ride.rest[0].y, ride.rest[1].y) - (ride.rest[1].y + (ride.rest[0].y - ride.rest[1].y) * k)) + DECK.lift, DECK.z);
  deck.rotation.x = -lean;
}
// Set for the Minotaure drawn at 1 (its LOOK_SCALE since): scaled with it, so it stays on the head whatever its size
// (shrunk to 0.51, the crown floated a tile over it, twice its size, its health bar with it; the user, 06/12).
const CROWN_K = LOOK_SCALE.minotaure ?? 1;
const CROWN_AT: [number, number, number] = [0, 3.02 * CROWN_K, 0.2 * CROWN_K];
const CROWN_SIZE = 1.2 * CROWN_K;
/** Level in the model's frame, whatever the bone's lean. */
const CROWN_LEVEL = new Quaternion();
const CROWN_SCALE = new Vector3(CROWN_SIZE, CROWN_SIZE, CROWN_SIZE);
const CROWN_M = new Matrix4();
/** Glowing eyes, a little before them, in the Head bone's own frame at rest (Meshy's rigs are in centimetres, 0.01 of
 * the model's units), and their colour: Seth v1's cyan slits (tools/meshy/sethrigpack.py), Osiris v2's green-cyan eyes
 * (tools/meshy/osirisrigpack.py). Not from the bone's inverse bind matrix: compress.sh's quantisation folds the mesh's
 * scale into it. */
const EYES: Record<string, { at: [number, number, number][]; color: number; halo?: EyeHalo }> = {
  // a faint halo: his eyes themselves glow (their emissive map, tools/meshy/setheyes.mjs), their tapered shape seen
  // through it (the user 15/12: « Ne pas lui mettre des boules de lumière devant les yeux »)
  seth: { at: [[4.83, 15.01, 14.17], [-3.97, 13.81, 15.5]], color: 0x3ff0ff, halo: { size: 9, swell: 2, opacity: 0.1, pulse: 0.1 } },
};
/** A halo's size (centimetres, the Head bone's frame) and opacity, at rest and how far they breathe. */
type EyeHalo = { size: number; swell: number; opacity: number; pulse: number };
const EYE_HALO: EyeHalo = { size: 6, swell: 2, opacity: 0.6, pulse: 0.35 };
/**
 * A halo on each of a rigged god's eyes, their own colour, breathing a little (the user 09/12, Seth: « un effet de halo
 * sur ses yeux en jeu »; Osiris the same): on the Head bone, so they follow it through every clip.
 */
function eyeHalo(v: View, t: number, look: (typeof EYES)[string]): void {
  let eyes = v.model.userData.eyes as Group | undefined;
  if (!eyes) {
    const head = v.model.getObjectByName('Head');
    if (!head) return;
    glowMap ??= radialGlow();
    eyes = v.model.userData.eyes = new Group();
    for (const p of look.at) {
      const s = new Sprite(new SpriteMaterial({ map: glowMap, color: look.color, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.position.set(...p);
      s.userData.noPick = true;
      s.raycast = () => {};
      eyes.add(s);
    }
    head.add(eyes);
  }
  const b = 0.5 + 0.5 * Math.sin(t * 2.4), h = look.halo ?? EYE_HALO;
  for (const s of eyes.children) {
    s.scale.setScalar(h.size + h.swell * b); // 0.06 to 0.08 of the model's units at most, the bone's frame in centimetres
    ((s as Sprite).material as SpriteMaterial).opacity = h.opacity + h.pulse * b;
  }
}
const CROWN_P = new Vector3();

/** A Minotaure drawn with its Roi's own model (board C, the user 07/12), once researched and the model loaded. */
function roiLook(e: Entity): boolean {
  return e.type === 'minotaure' && e.def === MINOTAURE_ROI && hasModel('minotaureroi');
}
/** The Minotaure Roi's two cyan gems, either side of the labyrinth on its crown (model frame, at rest; measured on
 * public/models/minotaureroi-meshy.glb's texture), a little in front of them. */
const ROI_GEMS: [number, number, number][] = [[0.128, 1.699, 0.285], [-0.127, 1.698, 0.287]];
let gemMaterial: SpriteMaterial | undefined;
/**
 * A halo breathing on each of the Minotaure Roi's gems (the user, 07/12: "Animer de halo en jeu les deux bijoux
 * cyan"): a soft cyan glow swelling and fading, out of step by a little; carried by the bone its head is skinned to,
 * as Seth's eyes, so it follows the head as it walks and strikes.
 */
function gemHalo(v: View, t: number): void {
  const r = v.rig!;
  const bone = r.neck ?? r.torso;
  let gems = v.model.userData.gems as Group | undefined;
  if (!gems) {
    let skin: SkinnedMesh | undefined;
    v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && o.skeleton.bones.includes(bone as never) && (skin = o)));
    const i = skin ? skin.skeleton.bones.indexOf(bone as never) : -1;
    if (!skin || i < 0) return;
    glowMap ??= radialGlow();
    gemMaterial ??= new SpriteMaterial({ map: glowMap, color: 0x5ff6ff, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    gems = v.model.userData.gems = new Group();
    gems.matrixAutoUpdate = false;
    gems.userData.inverse = skin.skeleton.boneInverses[i];
    for (const p of ROI_GEMS) {
      const s = new Sprite(gemMaterial.clone());
      s.position.set(...p);
      s.userData.noPick = true;
      s.raycast = () => {};
      gems.add(s);
    }
    skin.add(gems);
  }
  gems.children.forEach((s, k) => {
    const b = 0.5 + 0.5 * Math.sin(t * 3.2 + k * 0.9);
    s.scale.setScalar(0.09 + 0.07 * b);
    ((s as Sprite).material as SpriteMaterial).opacity = 0.45 + 0.5 * b;
  });
  gems.matrix.multiplyMatrices(bone.matrixWorld, gems.userData.inverse as Matrix4);
  gems.matrixWorldNeedsUpdate = true;
}

const TOP = new Box3();
/** A view's model, from its lowest point above its root to its top, and its height: measured once, at rest. */
function span(v: View): [number, number] {
  if (v.model.userData.span === undefined) {
    TOP.setFromObject(v.model, true);
    v.model.userData.span = [TOP.min.y - v.root.position.y, TOP.max.y - TOP.min.y];
  }
  return v.model.userData.span as [number, number];
}
/** Thor raising his hammer before a blow, at most (ms), and bringing it down (the last of it). */
const THOR_RAISE_MS = 850;
const THOR_STRIKE_MS = 120;
const TICK_MS = 1000 / TICK_RATE;
/** How long the hammer stays down after a blow, at a pace (see hammer). */
const hold0 = (pace: unknown) => ((pace as number | undefined) ?? 1400) * 0.14;
/** How far the shaft is slid towards its head in the fist (model units): held by its middle, carried and swung (the
 * user, 07/12: « Il doit le tenir par le milieu, ce qui l'aidera à avoir moins de recul pour frapper »; it was carried
 * near its foot, 1.7, and swung near its end, 1.5). */
// Carried upright (10/12), its foot just off the ground: held where it was made, a little up the shaft.
const THOR_CARRY = 0.12;
const THOR_SWING = 0.71;
/** The left fist's place on the shaft, below the right one: at least, at most. */
const THOR_BELOW = [0.28, 0.55];
const THOR_T = new Vector3();
const CAPE_W = new Vector3();
/** The cape's last joint to its hem, against that joint's own stretch (CAPE_JOINTS 0.4, 0.75; the hem at 1). */
const CAPE_HEM = 0.25 / 0.35;
/** How far the cape keeps off his body as it clears it (model units): its cloth's thickness and a little more. The
 * light-robed Thor (models.ts ALT_MODEL, ?alt=clair) further: round under his robe, his hips showed through it. */
const CAPE_CLEAR = 0.07;
const CAPE_CLEAR_ROBE = 0.16;

/**
 * Thor's body behind him, off the cape's cloth and below its top: a few hundred of its skinned vertices (mesh and
 * index), worked out once, which the cape is kept behind as he strikes. His hammer apart.
 */
function capeObstacles(model: Object3D, top: Object3D): [SkinnedMesh, number][] {
  const all: [SkinnedMesh, number][] = [];
  model.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    if ((Array.isArray(o.material) ? o.material[0] : o.material)?.name === 'marteau') return;
    const bone = o.skeleton.bones.indexOf(top as never);
    if (bone < 0) return;
    // the cape's top at rest, in the mesh's bound frame
    const y = new Matrix4().copy(o.skeleton.boneInverses[bone]).invert().elements[13];
    const pos = o.geometry.getAttribute('position');
    const cape = o.geometry.getAttribute('_cape');
    for (let i = 0; i < pos.count; i++) {
      if (cape && cape.getX(i) > 0.3) continue;
      if (pos.getZ(i) > 0.05 || Math.abs(pos.getX(i)) > 0.55 || pos.getY(i) > y - 0.1 || pos.getY(i) < 0.1) continue;
      all.push([o, i]);
    }
  });
  const step = Math.max(1, Math.floor(all.length / 500));
  return all.filter((_, i) => i % step === 0);
}
const THOR_H = new Vector3();
const THOR_DIR = new Vector3();
const TK_S = new Vector3();
const TK_E = new Vector3();
const TK_U = new Vector3();
const TK_V = new Vector3();
const TK_Q = new Quaternion();
const TK_P = new Quaternion();
const TK_W = new Quaternion();
/** The left arm reaching across: elbow out, down and back from the shoulder-to-target line. */
const TK_POLE = new Vector3(1, -0.5, -0.6).normalize();
/** The right (hammer) arm's elbow: out to his right, down and back. */
const THOR_POLE_R = new Vector3(-1, -0.5, -0.6).normalize();
/**
 * Two-bone reach: `arm` and its child `fore` (rest frames as the model's, render/godrig.ts RigSpec.fore) turned so
 * the hand (`hand`: from the elbow, at rest) reaches `target` (rig space: the model's frame), blended in by `k`.
 */
function thorReach(arm: Object3D, fore: Object3D, hand: Vector3, target: Vector3, k: number, pole = TK_POLE): void {
  const a = fore.position.length();
  const b = hand.length();
  if (!b) return;
  arm.getWorldPosition(TK_S);
  const toT = TK_U.copy(target).sub(TK_S);
  const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, toT.length()));
  toT.normalize();
  TK_V.copy(pole).addScaledVector(toT, -pole.dot(toT)).normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  const elbow = TK_E.copy(TK_S).addScaledVector(toT, a * cos).addScaledVector(TK_V, a * sin);
  // The upper arm: its rest direction (towards the elbow) turned onto shoulder→elbow.
  arm.getWorldQuaternion(TK_Q);
  const now = THOR_DIR.copy(fore.position).normalize().applyQuaternion(TK_Q);
  TK_W.setFromUnitVectors(now, elbow.sub(TK_S).normalize()).multiply(TK_Q);
  arm.parent!.getWorldQuaternion(TK_P);
  const was = arm.quaternion.clone();
  arm.quaternion.copy(TK_P.invert().multiply(TK_W));
  arm.quaternion.copy(was.slerp(arm.quaternion, k));
  arm.updateMatrixWorld(true);
  // The forearm: elbow→hand onto elbow→target.
  fore.getWorldPosition(TK_E);
  fore.getWorldQuaternion(TK_Q);
  const nowF = THOR_DIR.copy(hand).normalize().applyQuaternion(TK_Q);
  TK_W.setFromUnitVectors(nowF, TK_U.copy(target).sub(TK_E).normalize()).multiply(TK_Q);
  arm.getWorldQuaternion(TK_P);
  const wasF = fore.quaternion.clone();
  fore.quaternion.copy(TK_P.invert().multiply(TK_W));
  fore.quaternion.copy(wasF.slerp(fore.quaternion, k));
}
/** The shaft's way at rest (level, head ahead), raised (head up over his right shoulder, across him) and struck (ahead, low, to his right). */
const thorTurn = (x: number, y: number, z: number) => new Quaternion().setFromUnitVectors(THOR_SHAFT, new Vector3(x, y, z).normalize());
// at rest and walking upright at his side, in his right fist, as on the board (the user, 10/12); it was carried level
const THOR_REST = thorTurn(0, 1, 0.06);
const THOR_TOP = thorTurn(0, 1, 0.15);
const THOR_UP = thorTurn(0, -0.3, -1);
// struck steeper since 07/12, held by the middle: the head, nearer the fist, still down on the ground
const THOR_DOWN = thorTurn(0, -0.41, 1);
/** Where the head's face lands, struck, model units ahead of him (measured on the posed rig). */
const THOR_AHEAD = 3.24;
/** At most this much nearer his foe than he stands (world units), when it is further than his blow reaches. */
const THOR_CLOSER = 2;
const THOR_HEAD = new Vector3();
/** The Élémentaire's forms, the base one too: changing from one to another is drawn (shift). */
const ELEM_FORMS = ['elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair'];
/** Seconds an Élémentaire's new form takes to gain on the old one, top to bottom. */
const SHIFT_S = 1.1;
/** Into water: the old body going up in its cloud (s), then the new one taking shape in it. */
const VAPOUR_GO = 1.0;
const VAPOUR_FORM = 1.0;
/** Seconds two Élémentaires take to pour into the Golem they make. */
/** A Fusion: the Élémentaires melting into one mass (s), then the Golem rising out of it. */
const FUSE_MELT = 1.4;
/** The Golem's ball cracking (s), then all over this long after it bursts (s); its colour, how many pieces it breaks into. */
const FORM_CRACK = 0.9;
const FORM_DONE = 1.6;
const FORM_GREEN = 0x4f9a4c;
const FORM_PIECES = 70;
/** The ball: a lumpy sphere. A piece of it: a chip, flattened when placed. */
const FORM_BALL = (() => {
  const g = new SphereGeometry(1, 48, 32);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.035 * Math.sin(x * 9.1 + y * 4.3) * Math.cos(z * 7.7 - x * 3.1) + 0.02 * Math.sin(x * 23 + z * 19);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
})();
const FORM_PIECE = new IcosahedronGeometry(1, 0);
/** 3D value noise and its fractal sum, for the ball's matter (GLSL). */
const FORM_NOISE = /* glsl */ `
float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) { return 0.5 * n3(p) + 0.25 * n3(p * 2.03 + 1.7) + 0.125 * n3(p * 4.01 + 3.1) + 0.0625 * n3(p * 8.05 + 5.3); }`;
const FORM_P = new Vector3();
const FORM_S = new Vector3();
const FORM_Q = new Quaternion();
const FORM_E = new Euler();
const FORM_M = new Matrix4();
const FORM_C = new Color();
/** Its halo: a soft green ring of light round the ball, a quad turned to the camera. */
const FORM_HALO_GEO = new PlaneGeometry(1, 1);
const FORM_HALO_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0.0, 0.0));
}`;
const FORM_HALO_FRAG = /* glsl */ `
uniform float uK;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  // brightest just out of the ball's edge (0.38 of the quad), fading out softly beyond
  float ring = exp(-pow((d - 0.42) / 0.16, 2.0)) * 0.9 + exp(-pow((d - 0.42) / 0.38, 2.0)) * 0.35;
  float a = ring * smoothstep(1.0, 0.8, d) * uK;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.35, 1.0, 0.45) * a, a);
}`;
const NO_CRACK = { value: 0 };
/** The Récepteur armed: its weapon's slabs, each so long (s) coming down, one after the other every ASSEMBLY_GAP; below ASSEMBLY_SPLIT of its height, and outside its spire's prism, the dish and the base, the same as the Récepteur's. */
/** The Émetteur's change: held in stasis (s), then the line of laser climbing it. */
const LASER_STASIS = 0.8;
const LASER_S = 2.6;
/** The laser line dying out once it has reached the top (s). */
const LASER_FADE = 0.2;
/** A Drake géant hatching: its shell's top thrown off (s), the Drake climbing out, the shell's bottom gone. */
/** The Drake's egg bursting: in how many bands of height and shards round each it breaks. */
const HATCH_BANDS = 3;
/** An Élémentaire catching fire: the flames all over it (s), the old body giving way in them (s), all over (s). */
const ENGULF_CATCH = 0.7;
const ENGULF_SWAP = 0.95;
const ENGULF_S = 2.2;
const HATCH_SECTORS = 6;
const HATCH_RISE = 1.3;
const HATCH_S = 3;
/** A building destroyed: how long it takes to cave in, and to burn out and sink away (s). */
/** How long a destroyed building's heap stays, fading out at the end (s). */
const RUIN_S = 7;
/** Longest a destroyed building waits to break up when many go at once (units.ts ruinStarts), s. */
const RUIN_WAIT_S = 0.3;
/** A destroyed site's hoist (ruinBuild): how many parts it breaks into, and a quarter of its wheel (tiles), over which a
 * piece of the site comes down no further than HOIST_NEAR from it. */
const HOIST_CELLS = 10;
const HOIST_QUARTER = 0.57;
const HOIST_NEAR = 0.4;
/** The part of its hoist a point of `mesh` goes in, numbered from `from`; undefined for what is not the hoist. */
function hoistOf(mesh: Mesh, from: number): ((x: number, y: number, z: number) => number) | undefined {
  if (mesh.name === 'charge') return () => from + 9;
  if (mesh.name !== 'roue' && mesh.name !== 'treuil') return;
  const pos = mesh.geometry.getAttribute('position'), p = new Vector3();
  if (mesh.name === 'treuil') {
    // its post low and high, its arm near and far
    const k = new Box3();
    for (let i = 0; i < pos.count; i++) k.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    const mid = k.getCenter(new Vector3()), long = k.getSize(new Vector3());
    return (x, y, z) => from + 5 + (y > mid.y ? 1 : 0) + ((long.x > long.z ? x > mid.x : z > mid.z) ? 2 : 0);
  }
  // round its own x, as it turns (scaffold.ts)
  let rim = 0;
  for (let i = 0; i < pos.count; i++) p.fromBufferAttribute(pos, i), (rim = Math.max(rim, Math.hypot(p.y, p.z)));
  const back = mesh.matrixWorld.clone().invert();
  return (x, y, z) => {
    p.set(x, y, z).applyMatrix4(back);
    const a = (Math.atan2(p.z, p.y) / 6.2832 + 1) % 1;
    return from + (Math.hypot(p.y, p.z) > rim * 0.75 ? Math.floor(a * 3) : 3 + Math.floor(a * 2));
  };
}
/** Its way (`vel`, x and z) set to come down just out of `box`, up to `out` further, by the side it is nearest to; a long
 * piece (`out` under 0), that lies down outwards, set down that much closer in. */
function landBeside(at: Vector3, box: Box3, out: number, flight: number, vel: Vector3): void {
  const sides = [box.max.x - at.x, at.x - box.min.x, box.max.z - at.z, at.z - box.min.z];
  const k = sides.indexOf(Math.min(...sides));
  const over = Math.max(0, -out);
  const go = (sides[k] + 0.05 + Math.max(0, out) * Math.random() - over) / flight;
  // and along that side towards its middle, off the corner
  const along = (0.3 * Math.random() + over) / flight, mid = box.getCenter(new Vector3());
  if (k < 2) (vel.x = k ? -go : go), (vel.z = at.z > mid.z ? -along : along);
  else (vel.z = k > 2 ? -go : go), (vel.x = at.x > mid.x ? -along : along);
}
/** Its way shortened, if need be, to come down no further than `out` from `box`; a long one at the edge drawn in a
 * little, no more, as it lies down outwards. */
function keepNear(at: Vector3, box: Box3, out: number, flight: number, vel: Vector3): void {
  for (const k of ['x', 'z'] as const) {
    const room = Math.max(-0.15, out + (vel[k] > 0 ? box.max[k] - at[k] : at[k] - box.min[k])) / flight;
    vel[k] = Math.sign(vel[k]) * Math.min(Math.abs(vel[k]), room);
  }
}
/** What a frame spends at most breaking up more than its one destroyed building, ms. */
const RUIN_BUDGET_MS = 6;
/** A building badly damaged: broken below this share of its hp (provisional, the user 08/12 gave none), whole again
 * once repaired past WRECK_MEND. */
const WRECK_HP = 0.25;
const WRECK_MEND = 0.3;
const WRECK_STONE = shard(7);
const WRECK_STONE_MAT = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
/**
 * Everywhere since the user's choice (09/12, option A; at first phones and tablets only): a damaged or destroyed
 * building is not cut by clipping planes. Each cut is a new shader program per
 * material of the building, compiled when it first shows, given back at the end and compiled again the next time: on an
 * iPhone a frame held 0.6 to 6.8 s each time, 26 s of a 317 s game (the user's recording, 09/12). There the damaged
 * building is sooted, stones at its foot, burning, its corner not broken off; destroyed, it goes into its heap of
 * rubble, embers and flames, no wall toppling.
 */
const PLAIN_WRECKS = true;
/** How strong a destroyed Humains building's fire burns against the others' (point 392). */
const HUMAN_RUIN_FIRE = 0.6;
/** The embers glowing in a destroyed building's heap, by its camp's fire (render/blast.ts): red, blue, green. */
const HEAP_EMBERS = [0xff5a1a, 0x3a8cff, 0x6ad83a];
/**
 * A damaged or destroyed building's cut copies always carry WRECK_PLANES clipping planes, the ones they need and planes
 * that change nothing: the number of planes is part of a shader program, and the wreck's 3, its ruin's stumps' 3 and its
 * chunks' 5 were three programs per material of the building. Union planes (any one cuts) are padded with planes that
 * keep everything, intersection ones (all must cut) with planes that cut everything, so the others decide.
 */
const WRECK_PLANES = 5;
const KEEP_ALL = new Plane(new Vector3(0, 1, 0), 1e5);
const CUT_ALL = new Plane(new Vector3(0, 1, 0), -1e5);
export function wreckPlanes(planes: Plane[], intersection: boolean): Plane[] {
  return [...planes, ...Array<Plane>(Math.max(0, WRECK_PLANES - planes.length)).fill(intersection ? CUT_ALL : KEEP_ALL)];
}
/**
 * One cut copy kept, never freed, per material of a building and way of cutting: freeing the last copy freed its
 * programs, compiled again by the next building of that kind damaged or destroyed. On a Mac under Safari each time held a
 * frame 1 to 8 s, 22 of the 49 s of freezes in the user's Isdaris against Dieux game (09/12). Its programs, solid and
 * fading, stay for the rest of the match.
 */
const KEPT_CUTS = new Map<string, Material>();
function keepable(copy: Material, of: Material, union: boolean): void {
  copy.userData.cut = `${of.uuid}:${union ? 'u' : 'i'}`;
}
function letGo(m: Material): void {
  const key = m.userData.cut as string | undefined;
  if (key && !KEPT_CUTS.has(key)) KEPT_CUTS.set(key, m);
  else m.dispose();
}
const RUBBLE_FADING = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, transparent: true });
const EMBERS = [new MeshBasicMaterial({ color: 0xff5a1a }), new MeshBasicMaterial({ color: 0xff5a1a, transparent: true })];

/**
 * A heap of rubble's programs, for the warm-up (render/prewarm.ts): stones and embers, solid then fading out, which the
 * first building damaged or destroyed compiled in play. Their materials are kept: freeing them would free the programs.
 */
export function rubbleSamples(): Object3D[] {
  return [WRECK_STONE_MAT, RUBBLE_FADING, ...EMBERS].map((m) => {
    const mesh = new InstancedMesh(WRECK_STONE, m, 1);
    mesh.setMatrixAt(0, new Matrix4().makeScale(0.01, 0.01, 0.01));
    if (m instanceof MeshStandardMaterial) mesh.setColorAt(0, new Color(0xffffff));
    mesh.castShadow = mesh.receiveShadow = m instanceof MeshStandardMaterial;
    mesh.frustumCulled = false;
    Object.assign(mesh.userData, { keep: true, noPick: true, noAo: true });
    mesh.visible = false;
    return mesh;
  });
}
/** Points of a skinned mesh as its bones hold them, in its own frame, x, y, z in a row. */
function heldPoints(sk: SkinnedMesh, ids: number[]): Float32Array {
  const out = new Float32Array(ids.length * 3);
  for (let i = 0; i < ids.length; i++) sk.getVertexPosition(ids[i], RUIN_P).toArray(out, i * 3);
  return out;
}
/** Bounds of points (x, y, z in a row) once turned by `m`. */
function boxOf(points: ArrayLike<number>, m: Matrix4, out: Box3): Box3 {
  out.makeEmpty();
  for (let i = 0; i < points.length; i += 3) out.expandByPoint(RUIN_P.set(points[i], points[i + 1], points[i + 2]).applyMatrix4(m));
  return out;
}
/** A slice of a skinned mesh as a piece of a ruin: on the same bones, which no longer move, so drawn as it stood and
 * with the living one's own programs. Its bounds from some of its points: three would pose every vertex for them. */
function heldPiece(sk: SkinnedMesh, geo: BufferGeometry, mat: Material | Material[], points: Float32Array): SkinnedMesh {
  const m = new SkinnedMesh(geo, mat);
  m.bindMode = sk.bindMode;
  m.bind(sk.skeleton, sk.bindMatrix);
  m.boundingBox = boxOf(points, new Matrix4(), new Box3());
  m.boundingSphere = m.boundingBox.getBoundingSphere(new Sphere());
  m.matrixAutoUpdate = false;
  m.matrix.copy(sk.matrixWorld);
  return m;
}
/** A ruin's piece's bounds to the vertex, in the world (one on bones: to some of its points). */
function lyingBox(p: { obj: Object3D; points?: number[] }): Box3 {
  return p.points ? boxOf(p.points, p.obj.matrixWorld, RUIN_BOX) : RUIN_BOX.setFromObject(p.obj, true);
}
/** How high points (x, y, z in a row) stand once turned by `e` (a matrix's elements): its row for y alone. */
function heightTurned(points: number[], e: number[]): number {
  const ex = e[1], ey = e[5], ez = e[9];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const y = ex * points[i] + ey * points[i + 1] + ez * points[i + 2];
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  return hi - lo;
}
const RUIN_SOOT = new Color(0x1a1410);
const RUIN_BOX = new Box3();
/** How fast a destroyed building's pieces fall (world units/s²). */
const RUIN_G = 9;
// buildings whose destruction the user has settled (18/12: Conseil, Temple, Pod, Obélisque): kept as they are
const SETTLED_RUINS = new Set(['conseil', 'temple', 'pod', 'obelisque']);
/**
 * Each its own way, after the user's notes of 18/12 in the evening; the others, and those marked « Ok », as they are:
 * - spray: more small pieces thrown far, the big ones coming down near (« plus de projections dynamiques de petits
 *   morceaux, les gros pans devant chuter proche »); dome: its glass roof gone as it falls (« la verrière doit se
 *   volatiliser au cours de sa chute »);
 * - inPlace: coming down on itself, nothing sliding away (« il faut que le bâtiment s'effondre sur lui même »);
 * - slump: its dome coming down on itself, slice by slice, as the obelisk (« s'effondrer sur lui meme comme l'obélisque »);
 * - fine: smaller pieces, lying near and flat (« les bouts de verre doivent être plus petits et à plat sur le sol »);
 * - tree: gone in a great blaze, then falling over on its side, burnt black (« l'arbre doit disparaître dans un grand
 *   brasier puis chuter sur le côté, calciné »);
 * - boom: a thicker cloud to its blast (« nuage d'explosion plus intense »);
 * - debris: its top smashed into more on the ground (« le haut de la tour doit créer plus de débris »);
 * - narrow: broken as the Émetteur (« se conformer à l'émetteur »);
 * - still: its tower's foot coming down where it stands, never popping up first (« un rebond du haut de la tour qui
 *   n'est pas utile »), as every Isdaris one but the obelisk already settled.
 * Then after the user's notes of 19/12:
 * - spray: the big pieces nearer still (« les gros débris ne doivent pas aller aussi loin »), only the smallest thrown
 *   far, lying as they come down (« les projections lointaines doivent être de petits morceaux et sans rebond »);
 * - slump: none thrown far, the big ones kept near (« un gros bout qui s'éloigne avec un rebond dont il faut limiter la
 *   projection »);
 * - tree: falling slower, as soon as the blast is past (« la chute de l'arbre être plus lente et dès après l'explosion »);
 * - early: its fire alight from the blast on (« les flammes doivent apparaître dès le début de l'explosion »);
 * - skin: its trunk, drawn on bones, broken up as it stands (« les bouts du furieux doivent chuter »);
 * - places: its extensions' empty platforms broken up with it, into rubble (« il faut que l'explosion touche aussi les
 *   socles des extensions et qu'ils soient remplacés par des gravats »);
 * - centre: its blast under its model, drawn pulled in towards its building, not at its tiles (« l'explosion est décalée
 *   par rapport au bâtiment »).
 * Then after the user's notes of 20/12:
 * - fling: small bits thrown far all round in the blast, lying where they land (« il manque des projections loin comme
 *   sur SC2, de petits bouts, pour donner l'effet feu d'artifice »).
 * - beside: a tall tower at its corner (its middle from the building's, half its width, the height of the roofs without it), broken in two
 *   about its middle, its top falling outwards, apart from the body and the dome (the Grand Conseil, 763).
 * - basalt: its heap is of broken basalt columns, no beams, and burns as its own fire does (the Artefacterie, 539).
 * And for a badly damaged one (wreckStart):
 * - round: how much of its box's width its body fills at mid-height; its broken corner taken there, or a round
 *   building's fire burned in the air beside it (the Artefacterie's rock on its wide ring, 539).
 */
const RUIN_TUNE: Record<string, { basalt?: true; round?: number; spray?: true; dome?: true; beside?: { x: number; z: number; half: number; roof: number }; inPlace?: true; slump?: true; fine?: true; tree?: true; boom?: number; debris?: true; narrow?: true; still?: true; early?: true; skin?: true; places?: true; centre?: true; fling?: true }> = {
  artefacterie: { round: 0.6, basalt: true, fine: true },
  tour: { debris: true, still: true },
  grandconseil: { spray: true, dome: true, still: true, beside: { x: -1.47 * COUNCIL_SCALE, z: 1.47 * COUNCIL_SCALE, half: 0.7 * COUNCIL_SCALE, roof: 4.45 * COUNCIL_SCALE } },
  caserne: { spray: true },
  casernevolante: { spray: true },
  fortin: { inPlace: true },
  supreme: { slump: true, fling: true },
  centrerecherche: { fine: true },
  branche: { tree: true, still: true, early: true },
  protecteur: { tree: true, still: true, early: true },
  puitsdivin: { still: true, early: true },
  furieux: { boom: 1.8, early: true, skin: true },
  deflecteur: { narrow: true },
  portail: { places: true },
  nanoassembleur: { places: true },
  orbecommandement: { places: true },
  modconcentrateur: { centre: true },
  modporte: { centre: true },
  modrelais: { centre: true },
};
/** How fast a destroyed building's spire comes down on itself, held up a little as it crushes (world units/s²). */
const RUIN_CRUSH = 5.5;
/** How a destroyed building's piece goes: falling near, thrown far, blown to dust, coming down on itself (a spire), tipping over (a dome, a column), falling over under its own weight (an obelisk). */
const DROP = 0, FAR = 1, VAPOUR = 2, PANCAKE = 3, TOPPLE = 4, TIMBER = 5;
type Fate = typeof DROP | typeof FAR | typeof VAPOUR | typeof PANCAKE | typeof TOPPLE | typeof TIMBER;
/** What a destroyed building's piece is: of its body, its dome, a slice of its spire, a column, a lintel, an obelisk. */
const BODY = 0, DOME = 1, SPIRE = 2, COLUMN = 3, LINTEL = 4, FELL = 5;
type Role = typeof BODY | typeof DOME | typeof SPIRE | typeof COLUMN | typeof LINTEL | typeof FELL;
const RUIN_ASH = new Color(0x6e6862);
const RUIN_BASALT = [0x5c5a5a, 0x4a4746, 0x3a3533, 0x6a6664, 0x4e423a];
const RUIN_STONES = [0x9c8f7c, 0x7d7264, 0x5a5048, 0x2e2824, 0x8a7e6c];
const RUIN_C = new Color();
const RUIN_M = new Matrix4();
const RUIN_P = new Vector3();
const RUIN_Q = new Quaternion();
const RUIN_E = new Euler();
type Ruin = {
  v: View; age: number; h: number; size: number; camp: Camp; id: number; ground: number; at: Vector3;
  /** stumps (no `vel`) and chunks falling: `obj` in the scene, `inner` the cut copy, its planes from `local` every frame */
  pieces: { obj: Object3D; inner: Object3D; local: Plane[]; planes: Plane[]; mats: Material[]; vel: Vector3 | null; spin: Vector3 | null; delay: number; landed: number; rest: number }[];
  mats: Material[];
  rubble: { mesh: InstancedMesh; items: { from: Vector3; vel: Vector3; t0: number; T: number; rot: Euler; spin: Vector3; scale: Vector3 }[] }[];
  embers: MeshBasicMaterial;
  /** a site's footing, storeys and scaffolding (point 312): they sink with the fall, then are gone */
  frames: { o: Object3D; y: number }[];
  /** its materials' colours, before they grey to ashes */
  base?: (Color | undefined)[];
  /** the building itself coming down: its own materials and place to give back, how it leans, its charred copies */
  fall?: { foot: Box3; soft: boolean; pieces: { obj: Group; kind: 0 | 1; fate: Fate; axis: Vector3; delay: number; landed: number; vel: Vector3; flight: number; tip: number; turn: number; yaw: number; teeter: number; ang: number; spin: number; len: number; y0: number; burst: number; lie: number; dust: number; gone: number; bits: number; lies: boolean; flat: boolean; g: number; points?: number[] }[]; soot: number; charred: Material[]; colours: [MeshStandardMaterial, Color | undefined, number | undefined][] };
};
/** An Yggdrasill uprooted: how long it takes to pull itself up (s), and its socle's height (share of the planted tree's). */
/** An Yggdrasill uprooted (uprootStep): the mound up over its foot, then crumbling away, then gone (s). */
const BRANCH_MAT = new MeshStandardMaterial({ color: 0x9a7048, roughness: 0.95, flatShading: true });
const BRANCH_Q = new Quaternion();
const BRANCHES = new WeakMap<View, { frame: Object3D; mesh?: Mesh; lunge?: object }>();
/**
 * The planted Furieux striking (the user, 09/12, effects.ts LUNGES): it draws back a little, then leans to its foe over
 * its socle and roots, which stay, as a branch reaches out of its trunk down into the ground towards it (its liana
 * sets off from there, effects.ts); held as the liana strikes, then it rights itself and the branch draws back.
 */
function furieuxStrike(v: View, id: number, dt: number): void {
  const r = v.rig!;
  const l = LUNGES.get(id);
  if (l && (l.t += dt) > 2.4) LUNGES.delete(id);
  const t = l?.t ?? 9;
  const S = MathUtils.smootherstep;
  const lean = (r.spec.sway ?? 0) * (-0.3 * S(t, 0, 0.12) * (1 - S(t, 0.12, 0.3)) + S(t, 0.12, 0.35) * (1 - S(t, 1.3, 2.2)));
  let b = BRANCHES.get(v);
  if (!b) {
    let skin: Object3D | undefined;
    v.model.traverse((o) => void (!skin && (o as SkinnedMesh).isSkinnedMesh && (skin = o)));
    if (!skin?.parent) return;
    BRANCHES.set(v, (b = { frame: skin.parent }));
  }
  // the way to its foe in its own frame
  const d = new Vector3(l?.x ?? 0, 0, l?.z ?? 1).applyQuaternion(BRANCH_Q.copy(b.frame.getWorldQuaternion(BRANCH_Q)).invert());
  if (l && b.lunge !== l) {
    // a new strike: its branch, out of the trunk's side towards the foe, arching down into the ground past the socle
    // (made at the first strike: an empty mesh would give the model a bounding box without end)
    b.lunge = l;
    if (!b.mesh) {
      b.mesh = new Mesh(undefined, BRANCH_MAT);
      b.mesh.name = 'fx_branche';
      b.mesh.castShadow = true;
      b.mesh.userData.noPick = true;
      b.frame.add(b.mesh);
      TRUNK_FX.delete(v.model); // it leans with the trunk too
    }
    b.mesh.geometry.dispose();
    // gnarled: off its arc a little at each knot, a new way each strike
    const s = new Vector3(-d.z, 0, d.x);
    const pts = [[0.25, 1.45], [0.55, 1.52], [0.85, 1.42], [1.1, 1.18], [1.3, 0.85], [1.45, 0.45], [1.52, 0.05], [1.56, -0.35]].map(([out, y], i) =>
      d.clone().multiplyScalar(out).addScaledVector(s, i && i < 7 ? (Math.random() - 0.5) * 0.16 : 0).setY(y + (i && i < 7 ? (Math.random() - 0.5) * 0.08 : 0)));
    b.mesh.geometry = vineGeometry(pts, 0.12, 0.035, 40, 6);
  }
  if (b.mesh) vineGrow(b.mesh.geometry as TubeGeometry, S(t, 0, BRANCH_S) * (1 - S(t, 1.4, 2.0)));
  r.torso.rotation.set(lean * d.z, 0, -lean * d.x);
  r.root.updateMatrixWorld(true);
  trunkFx(v.model, r);
}

const TRUNK_M = new Matrix4();
const TRUNK_FX = new WeakMap<Object3D, Object3D[]>();
/** RigSpec.sway: what is drawn apart from the skinned trunk, the Furieux's leaf cards and eye lights, rocks with it on its torso bone. */
function trunkFx(model: Object3D, rig: Rig): void {
  let fx = TRUNK_FX.get(model);
  if (!fx) TRUNK_FX.set(model, (fx = ['fx_leaves', 'fx_yeux', 'fx_branche'].map((n) => model.getObjectByName(n)).filter((o): o is Object3D => !!o)));
  // the bone's pose against its rest, in the skinned scene's frame, which these hang in
  TRUNK_M.makeTranslation(0, -(rig.rest[0] + rig.rest[1]), 0).premultiply(rig.torso.matrixWorld);
  for (const o of fx) {
    o.matrixAutoUpdate = false;
    o.matrix.copy(TRUNK_M);
    o.matrixWorldNeedsUpdate = true;
  }
}

const UPROOT_COVER = 0.75;
const UPROOT_CLEAR = 1.5;
const UPROOT_S = 2.4;
/** How high the mound buries the planted tree (its socle) and the walking one (its roots), as parts of their heights. */
const UPROOT_SOCLE = 0.12;
const UPROOT_ROOTS = 0.16;
/** The mound of earth: a lumpy dome, its rim under the ground. */
const UPROOT_MOUND = (() => {
  const g = new SphereGeometry(1, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  const colour: number[] = [];
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.16 * Math.sin(x * 7.1 + z * 3.3) * Math.cos(z * 6.2 - y * 4.1) + 0.1 * Math.sin(x * 17 + y * 13) * Math.cos(z * 11);
    p.setXYZ(i, x * k, y * (0.8 + 0.35 * k) - 0.05, z * k);
    // turned earth: dark and damp, lighter crumbs, a stone here and there
    const n = 0.5 + 0.5 * Math.sin(x * 23 + z * 19) * Math.sin(y * 29 + x * 7);
    c.setHex(n > 0.92 ? 0x8a7e70 : 0x4a3424).lerp(new Color(0x6e5236), n < 0.92 ? n * 0.6 : 0);
    colour.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.computeVertexNormals();
  return g;
})();
const UPROOT_EARTH = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
/** A clod of earth: a lumpy little stone. */
const UPROOT_CLOD = (() => {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.3 * (0.5 + 0.5 * Math.sin(x * 5.3 + y * 3.1) * Math.cos(z * 4.7 - x * 2.2));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
})();
UPROOT_CLOD.computeVertexNormals();
const UPROOT_CLOD_MAT = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
const UPROOT_C = new Color();
const UPROOT_P = new Vector3();
const UPROOT_S3 = new Vector3();
const UPROOT_Q = new Quaternion();
const UPROOT_E = new Euler();
const UPROOT_M = new Matrix4();
const ASSEMBLY_S = 1.1;
/** A slab's opacity while it comes down, and how long it takes on matter once landed (s). */
const ASSEMBLY_GHOST = 0.3;
const ASSEMBLY_MAT = 0.7;
/** The guides' halo rods, one geometry per radius, shared. */
const ASSEMBLY_ROD = new Map<number, CylinderGeometry>();
const ASSEMBLY_GAP = 0.7;
const ASSEMBLY_SPLIT = 0.7;
/** The spire's prism, half its width across, in the building's widths. */
const ASSEMBLY_PRISM = 0.07;
const THOR_M = new Matrix4();
/** Model to world scale of a view's rig. */
const thorScale = (v: View) => (v.model.userData.thorSkin as Object3D | undefined)?.matrixWorld.getMaxScaleOnAxis() ?? 1;
/** Where the right fist goes through the swing (model frame): overhead, arms up; low before him, knelt. */
const THOR_FIST_UP = new Vector3(-0.1, 5.2, 0.05);
const THOR_FIST_DOWN = new Vector3(-0.1, 1.35, 1.25);
/** Two turns of the shaft one after the other (through `via`), `t` along the pair: into THOR_Q. */
function thorArc(from: Quaternion, via: Quaternion, to: Quaternion, t: number): void {
  if (t < 0.5) THOR_Q.copy(from).slerp(via, t * 2);
  else THOR_Q.copy(via).slerp(to, t * 2 - 1);
}
const THOR_Q = new Quaternion();
const THOR_ARM = new Quaternion();
const THOR_YAW = new Quaternion();
const Y_AXIS = new Vector3(0, 1, 0);
/**
 * The rider's right arm bent so its wrist is at `target` (world), its elbow on the side `pole` points to from the line
 * between shoulder and wrist, then its fist closed on a shaft going `shaft` (unit): the wrist bends no further than a
 * wrist does, the forearm takes half of the hand's roll. Turned about the joints by matrices (the skeleton is mirrored);
 * the turns are put back before the next frame (`undo`, the model's unlean).
 */
function armTo(model: Object3D, undo: [Object3D, Quaternion][], target: Vector3, pole: Vector3, shaft: Vector3): void {
  const [u, l, h] = ['rider_RightArm', 'rider_RightForeArm', 'rider_RightHand'].map((n) => model.getObjectByName(n));
  if (!u?.parent || !l?.parent || !h?.parent) return;
  for (const o of [u, l, h]) if (!undo.some(([b]) => b === o)) undo.push([o, o.quaternion.clone()]);
  const at = (o: Object3D) => o.getWorldPosition(new Vector3());
  const turn = (o: Object3D, rot: Matrix4) => {
    const p = at(o);
    const m = SWEEP_M.makeTranslation(p.x, p.y, p.z).multiply(rot).multiply(SWEEP_O.makeTranslation(-p.x, -p.y, -p.z));
    SWEEP_O.copy(o.parent!.matrixWorld).invert().multiply(SWEEP_N.multiplyMatrices(m, o.matrixWorld)).decompose(o.position, o.quaternion, HAND_L);
    model.updateMatrixWorld(true);
  };
  const point = (o: Object3D, end: Object3D, to: Vector3) => turn(o, new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(at(end).sub(at(o)).normalize(), to.clone().sub(at(o)).normalize())));
  model.updateMatrixWorld(true);
  const [A, B, C] = [u, l, h].map(at);
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const dir = target.clone().sub(A);
  const d = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  dir.normalize();
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  point(u, l, A.clone().addScaledVector(dir, l1 * cosA).addScaledVector(side, l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA))));
  point(l, h, target);
  // the hand square to the shaft as far as the wrist lets it, its fingers closed round it
  const fore = at(h).sub(at(l)).normalize();
  const square = fore.clone().addScaledVector(shaft, -fore.dot(shaft)).normalize();
  const bend = Math.acos(Math.min(1, fore.dot(square)));
  const fingers = bend > WRIST ? fore.clone().lerp(square, Math.sin(WRIST) / (Math.sin(WRIST) + Math.sin(bend - WRIST))).normalize() : square;
  const across = shaft.clone().addScaledVector(fingers, -shaft.dot(fingers)).normalize();
  const flat = (x: Vector3) => x.addScaledVector(fore, -x.dot(fore)).normalize();
  const [from, to] = [flat(FIST_ACROSS.clone().transformDirection(h.matrixWorld)), flat(across.clone())];
  const roll = Math.atan2(from.clone().cross(to).dot(fore), from.dot(to));
  turn(l, new Matrix4().makeRotationAxis(fore, roll / 2));
  const basis = (y: Vector3, z: Vector3) => new Matrix4().makeBasis(y.clone().cross(z), y, z);
  const now = basis(HAND_AXIS.clone().transformDirection(h.matrixWorld), FIST_ACROSS.clone().transformDirection(h.matrixWorld));
  turn(h, basis(fingers, across).multiply(now.transpose()));
}

/** The turn (world) that brings a head level again whose face looks along `face` and whose crown is towards `crown`: the
 * way it looks round the up kept, its roll and nod taken out, no further than a neck goes. */
export function levelHead(face: Vector3, crown: Vector3): Quaternion {
  const f = face.clone().normalize();
  const u = crown.clone().addScaledVector(f, -crown.dot(f)).normalize();
  const to = new Vector3(f.x, 0, f.z).normalize().multiplyScalar(Math.cos(FACE_UP)).setY(Math.sin(FACE_UP));
  const up = Y_AXIS.clone().addScaledVector(to, -Y_AXIS.dot(to)).normalize();
  const basis = (y: Vector3, z: Vector3) => new Matrix4().makeBasis(y.clone().cross(z), y, z);
  const q = new Quaternion().setFromRotationMatrix(basis(up, to).multiply(basis(u, f).transpose()));
  const a = new Quaternion().angleTo(q);
  return a > NECK_MAX ? new Quaternion().slerp(q, NECK_MAX / a) : q;
}

/** A pose of the Belluaire's cut (404): the rider's chest turned about the up (rad, < 0 to its right) and leant out over
 * its right (rad), the raptor rolled (rad, > 0 to the right); the lance's way from the fist as [forward, right, up] in
 * the raptor's own frame, so the point's path is drawn round the mount; the fist's place from the right shoulder (metres,
 * within its arm's 0.37) and the way its elbow points, in the turned and leant chest's frame. `ease` is how the pose is reached from the one before: 'in' gathering
 * speed, 'lin' at full speed, 'out' braking, else eased at both ends. */
export interface CutPose { yaw: number; lean: number; mount: number; dir: [number, number, number]; grip: [number, number, number]; elbow: [number, number, number]; ease?: 'in' | 'lin' | 'out' }
// Carried upright at its right side, the forearm level: a low guard in front read as a second blow (the user 23/12).
const GUARD: CutPose = { yaw: 0, lean: 0, mount: 0, dir: [0.12, 0.2, 0.97], grip: [0.22, 0.08, -0.14], elbow: [-0.5, 0.35, -0.8] };
/**
 * The cut's key poses, by its time from the blow (in cooldowns: -0.5 the guard, 0 the blow). A horseman's cut with a
 * long sword at a group he rides past (the user 23/12: « de manière latérale, comme le faisaient les cavaliers …
 * faucher en passant à côté d'un groupe … énergie, ampleur, engagement de tout le corps »): drawn up high across to the
 * left, the chest twisted away, held there an instant; then all at once out of the saddle over the right, the point
 * coming in at the front right at a footman's chest (so the one before it is struck, as the sim's 30° front cone has
 * it) and swept wide and flat along the flank, arm out, to the rear, where it is braked; then brought up calmly along
 * its side to the guard, never lowered in front between two blows (that read as a second one). The raptor leans the
 * other way against the rider's weight. The lance goes from side to side above the
 * raptor's head only, pointing up, and comes down once past it, on the right: never through its head nor its neck.
 */
export const CUT: [number, CutPose][] = [
  [-0.5, GUARD],
  [-0.4, GUARD],
  [-0.14, { yaw: 0.5, lean: -0.15, mount: 0.04, dir: [-0.26, -0.16, 0.95], grip: [0.26, -0.09, 0.12], elbow: [0.3, 0.7, -0.6] }], // drawn up across
  [-0.07, { yaw: 0.55, lean: -0.18, mount: 0.05, dir: [-0.32, -0.2, 0.92], grip: [0.26, -0.11, 0.15], elbow: [0.3, 0.7, -0.6] }], // held
  [-0.03, { yaw: 0.25, lean: 0.15, mount: 0, dir: [0.45, 0.3, 0.85], grip: [0.27, 0.08, 0.04], elbow: [0.1, 0.7, -0.6], ease: 'in' }], // over the head
  [0, { yaw: -0.2, lean: 0.7, mount: -0.12, dir: [0.82, 0.42, -0.4], grip: [0.22, 0.22, -0.22], elbow: [-0.6, 0.4, -0.3], ease: 'lin' }], // the blow, front right
  [0.05, { yaw: -0.75, lean: 0.8, mount: -0.15, dir: [0.02, 0.92, -0.4], grip: [0.06, 0.32, -0.2], elbow: [-0.7, 0.2, -0.4], ease: 'lin' }], // the flank
  [0.2, { yaw: -1.1, lean: 0.55, mount: -0.1, dir: [-0.8, 0.48, -0.36], grip: [-0.03, 0.27, -0.26], elbow: [-0.8, 0.2, -0.2], ease: 'out' }], // braked at the rear
  [0.45, GUARD],
  [0.5, GUARD],
];

/** The Belluaire's cut at `p` of its cooldown (0 just after a blow, 1 at the next): between its key poses. */
export function cavalryCut(p: number): CutPose {
  const s = p < 0.5 ? p : p - 1; // 0 at the blow
  let i = 0;
  while (i < CUT.length - 2 && s > CUT[i + 1][0]) i++;
  const [s0, a] = CUT[i], [s1, b] = CUT[i + 1];
  const t = Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
  const k = b.ease === 'in' ? t * t : b.ease === 'lin' ? t : b.ease === 'out' ? 1 - (1 - t) * (1 - t) : smoothstep(t);
  const mix = (x: number, y: number) => x + (y - x) * k;
  const v3 = (x: [number, number, number], y: [number, number, number]) => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])] as [number, number, number];
  return { yaw: mix(a.yaw, b.yaw), lean: mix(a.lean, b.lean), mount: mix(a.mount, b.mount), dir: v3(a.dir, b.dir), grip: v3(a.grip, b.grip), elbow: v3(a.elbow, b.elbow) };
}

/** The Nain's blow, wind-up to rest: within its second between hits. */
const DWARF_BLOW_MS = 900;
/** Where in the Nain's blow (0..1) the hammer lands: the end of its fall. */
const DWARF_IMPACT = 0.53;
/** A floater held higher off the ground (tiles; the Fantôme, the user, 03/12). Render only. */
const LIFT: Record<string, number> = { fantome: 0.25 };
/**
 * The fire Élémentaire's light halo (the user, 03/12): a soft orange glow behind it, at its middle, that its body
 * hides where it stands in front (depth-tested), so only a faint warm aura shows round it, never a line; it breathes
 * with the flames' flicker (models.ts ETHER_FLOW).
 */
/**
 * A spectral trail behind a blade's tip (the Fantôme's slash, the user, 03/12): a ribbon from its last places down
 * towards the hand, pale and fading, drawn while it strikes.
 */
const TRAIL = 12;
let trailMaterial: MeshBasicMaterial | undefined;
function bladeTrail(v: View, k: number): void {
  const tip = v.model.userData.tip as Vector3 | undefined;
  let t = v.model.userData.trail as Mesh | undefined;
  if (k <= 0.02 || !tip) {
    // Between blows: hidden, and its old arc forgotten (the next one starts afresh).
    if (t) [t.visible, (t.userData.points as Vector3[]).length] = [false, 0];
    return;
  }
  if (!t) {
    trailMaterial ??= new MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, vertexColors: true });
    t = v.model.userData.trail = trailRibbon(trailMaterial, TRAIL);
    t.userData.points = [] as Vector3[];
    v.root.add(t); // in the root's frame: freed with the view, carried with it
  }
  const pts = t.userData.points as Vector3[];
  pts.unshift(v.root.worldToLocal(tip.clone()));
  if (pts.length > TRAIL) pts.pop();
  const hand = v.root.worldToLocal(v.model.getWorldPosition(new Vector3()));
  const pos = t.geometry.getAttribute('position') as BufferAttribute;
  const col = t.geometry.getAttribute('color') as BufferAttribute;
  for (let i = 0; i < TRAIL; i++) {
    const p = pts[Math.min(i, pts.length - 1)];
    // the ribbon's inner edge a little in from the tip, a streak: halfway to the body it drew a pale sheet by the hand
    // (the user, 04/12: "un rectangle de texture claire près de l'épée")
    const q = p.clone().lerp(hand.setY(p.y - 0.05), 0.16);
    pos.setXYZ(i * 2, p.x, p.y, p.z);
    pos.setXYZ(i * 2 + 1, q.x, q.y, q.z);
    const f = Math.max(0, k) * (1 - i / TRAIL);
    col.setXYZ(i * 2, f, f, f);
    col.setXYZ(i * 2 + 1, f * 0.45, f * 0.45, f * 0.45);
  }
  pos.needsUpdate = col.needsUpdate = true;
  t.visible = k > 0.02;
}
/** `strips` ribbons of `n` points in one mesh, two vertices a point (its outer edge, its inner one), all still at 0. */
function trailRibbon(material: MeshBasicMaterial, n: number, strips = 1): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(strips * n * 2 * 3), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(strips * n * 2 * 4), 4));
  (g.getAttribute('color').array as Float32Array).fill(1);
  const index: number[] = [];
  for (let s = 0; s < strips; s++)
    for (let i = s * n; i < (s + 1) * n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setIndex(index);
  const t = new Mesh(g, material);
  t.frustumCulled = false;
  return t;
}
/** The Créature's claw trails: points along each ribbon, and the seconds each place of a claw takes to fade. */
const CLAW_TRAIL = 14;
const CLAW_FADE = 0.18;
let clawMaterial: MeshBasicMaterial | undefined;
type ClawPoint = { tip: Vector3; wrist: Vector3; age: number };
/**
 * A short trail of light behind each of the Créature's fore claws as it falls on a unit (point 578, the user 23/12:
 * « Etudie l'effet d'attaque des zerglings et des zealots »): from the zealot's blades, a ribbon along the claw's
 * path, tapered and gone in a moment. None on a building, whose claw marks he validated as they are.
 */
function clawTrails(v: View, e: Entity, world: World, dt: number): void {
  const ud = v.model.userData;
  const claws = (ud.claws ??= []) as ClawPoint[][];
  for (const pts of claws) {
    for (const p of pts) p.age += dt;
    while (pts.length && pts[pts.length - 1].age >= CLAW_FADE) pts.pop();
  }
  const foe = e.order?.kind === 'attack' || e.order?.kind === 'attackMove' ? world.entities.get(e.order.target ?? -1) : undefined;
  const at = creatureStrikeTime(blowPhase(e, creatureHold(e), tickAlpha));
  const still = e.x === e.px && e.y === e.py; // it strikes only stood still
  if (still && foe && foe.def.kind !== 'building' && at >= 0.6 && at < 0.8) {
    const tips = (ud.clawTips ??= clawTips(v.model)) as ClawTip[];
    for (const [i, c] of tips.entries()) {
      const pts = (claws[i] ??= []);
      if (at === 0.6) pts.length = 0; // still raised: the trail starts from here
      c.skin.updateWorldMatrix(true, false);
      c.bone.updateWorldMatrix(true, false);
      pts.unshift({
        tip: v.root.worldToLocal(c.skin.localToWorld(c.skin.getVertexPosition(c.vertex, new Vector3()))),
        wrist: v.root.worldToLocal(c.bone.getWorldPosition(new Vector3())),
        age: 0,
      });
    }
  }
  let t = ud.clawTrail as Mesh | undefined;
  const shown = claws.some((pts) => pts.length > 1);
  if (t) t.visible = shown;
  if (!shown) return;
  // Laid over what is behind it, not added to it: added light was lost on pale sand.
  clawMaterial ??= new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, vertexColors: true });
  if (!t) v.root.add((t = ud.clawTrail = trailRibbon(clawMaterial, CLAW_TRAIL, 2))); // as bladeTrail's
  const pos = t.geometry.getAttribute('position') as BufferAttribute;
  const col = t.geometry.getAttribute('color') as BufferAttribute;
  for (let c = 0; c < 2; c++) {
    const pts = claws[c] ?? [];
    for (let i = 0; i < CLAW_TRAIL; i++) {
      const j = (c * CLAW_TRAIL + i) * 2;
      const u = i / (CLAW_TRAIL - 1);
      const f = pts.length > 1 ? u * (pts.length - 1) : 0;
      const [a, b] = [pts[Math.floor(f)], pts[Math.min(pts.length - 1, Math.floor(f) + 1)]];
      if (!a || pts.length < 2) {
        col.setW(j, 0);
        col.setW(j + 1, 0);
        continue;
      }
      // Curved between the few frames of so quick a fall, not a broken line.
      const curve = (axis: 'x' | 'y' | 'z') => {
        const n = Math.floor(f);
        return catmull(pts[Math.max(0, n - 1)].tip[axis], a.tip[axis], b.tip[axis], pts[Math.min(pts.length - 1, n + 2)].tip[axis], f - n);
      };
      CLAW_P.set(curve('x'), curve('y'), curve('z'));
      CLAW_Q.lerpVectors(a.wrist, b.wrist, f % 1).lerp(CLAW_P, 1 - 0.6 * (1 - u)); // as wide as the claw, down to a thread
      pos.setXYZ(j, CLAW_P.x, CLAW_P.y, CLAW_P.z);
      pos.setXYZ(j + 1, CLAW_Q.x, CLAW_Q.y, CLAW_Q.z);
      const g = (1 - u) * (1 - Math.min(1, MathUtils.lerp(a.age, b.age, f % 1) / CLAW_FADE));
      col.setXYZW(j, 0.12, 0.85, 1, g);
      col.setXYZW(j + 1, 0.02, 0.4, 1, g * 0.25);
    }
  }
  pos.needsUpdate = col.needsUpdate = true;
}
const CLAW_P = new Vector3();
const CLAW_Q = new Vector3();
/** Between b and c at u (0 to 1), on the smooth curve through a, b, c and d. */
function catmull(a: number, b: number, c: number, d: number, u: number): number {
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}
type ClawTip = { skin: SkinnedMesh; bone: Object3D; vertex: number };
/** The end of each fore leg of a Créature: of the vertices its lower bone carries, the one furthest from its joint. */
export function clawTips(m: Object3D): ClawTip[] {
  const out: ClawTip[] = [];
  m.traverse((o) => {
    if (out.length || !(o instanceof SkinnedMesh)) return;
    const { skinIndex, skinWeight, position } = o.geometry.attributes;
    for (const name of ['fl_low', 'fr_low']) {
      const i = o.skeleton.bones.findIndex((b) => b.name === name);
      if (i < 0) continue;
      const rest = new Matrix4().multiplyMatrices(o.skeleton.boneInverses[i], o.bindMatrix); // the bone's own frame, its joint at 0
      let far = 0, vertex = -1;
      for (let k = 0; k < position.count; k++) {
        let w = 0;
        for (let c = 0; c < 4; c++) if (skinIndex.getComponent(k, c) === i) w += skinWeight.getComponent(k, c);
        if (w < 0.6) continue;
        const d = CLAW_P.fromBufferAttribute(position, k).applyMatrix4(rest).lengthSq();
        if (d > far) [far, vertex] = [d, k];
      }
      if (vertex >= 0) out.push({ skin: o, bone: o.skeleton.bones[i] as Object3D, vertex });
    }
  });
  return out;
}
let haloMaterial: SpriteMaterial | undefined;
/** A thrower's missile forming in its hands as it winds up (k < 0), gone as it leaves (the user, 03/12). */
function chargeOrb(v: View, k: number, color: number): void {
  let o = v.model.userData.orb as Sprite | undefined;
  if (!o) {
    glowMap ??= radialGlow();
    o = v.model.userData.orb = new Sprite(new SpriteMaterial({ map: glowMap, color, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    SHARED.add(o.geometry);
    o.userData.noPick = true;
    v.root.add(o); // in the root's frame, like the trail: the tip is a world point
    TOP.setFromObject(v.model, true);
    o.userData.size = (TOP.max.y - TOP.min.y) * 0.4;
  }
  const tip = v.model.userData.tip as Vector3 | undefined;
  o.visible = k < 0 && !!tip;
  if (!o.visible) return;
  o.position.copy(v.root.worldToLocal(tip!.clone()));
  o.scale.setScalar((o.userData.size as number) * (0.3 + 0.7 * -k));
  o.material.opacity = 0.9 * -k;
}
let glowMap: CanvasTexture | undefined;
function radialGlow(): CanvasTexture {
  const [c, g] = canvas2d(64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new KeptTexture(c);
}
function fireHalo(v: View, now: number, body: Vector3 | undefined): void {
  let h = v.model.userData.halo as Sprite | undefined;
  if (!h) {
    if (!haloMaterial) {
      glowMap ??= radialGlow();
      haloMaterial = new SpriteMaterial({ map: glowMap, color: 0xff7a24, transparent: true, blending: AdditiveBlending, depthWrite: false });
    }
    h = v.model.userData.halo = new Sprite(haloMaterial);
    SHARED.add(h.geometry); // three's one sprite quad: freeing a view must not dispose it
    h.userData.noPick = true; // a click meets a sprite's whole square, 4.4 tiles of empty air round the body here
    v.model.add(h);
    TOP.setFromObject(v.model, true);
    const tall = TOP.max.y - TOP.min.y;
    h.position.set(0, (TOP.min.y + TOP.max.y) / 2 - v.model.getWorldPosition(new Vector3()).y, 0);
    h.userData.size = tall * 1.9; // a great orange halo (the user, 05/12, after a reference)
  }
  // On its body as drawn, not its feet: its float leans, bobs and banks it off its root (the user, 05/12).
  v.model.userData.body = body;
  if (body) {
    v.model.updateWorldMatrix(true, false);
    h.position.copy(v.model.worldToLocal(body.clone()));
  }
  const t = now / 1000;
  const flicker = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3 + 1);
  // Breathing slowly, flickering a little.
  h.scale.setScalar((h.userData.size as number) * (0.94 + 0.06 * Math.sin(t * 2.2)));
  h.material.opacity = (0.26 + 0.05 * Math.sin(t * 2.2)) * flicker;
}

/**
 * Blows of the Dieux's rigged fighters (the user, 03/12): arms `up` (raised, radians about x) as the next hit nears,
 * brought `down` on it as it lands, eased back after; the torso leans back then into it (`lean`) and turns (`twist`).
 * `arms`: the rig's arms that strike (0: +x, 1: -x); `alternate`: one at a time, each blow the other; `out`: arms
 * spread out (+) or brought in (-) about z as they come down (two hands meeting on one haft); `outUp`: the same while they wind up.
 */
/** A rigged fighter's blow: `tip` (model frame, at rest) a point on arms[0] that the view follows (a staff's tip,
 * where the bolts leave: handAt). */
/** `rise`: the haft's angle (as `aim`) when wound up, turned to `aim` all the way down; `ease`: wind-up, blow and way back
 * eased in and out; `hold`: the blow and its way back (ms, default STRIKE_HOLD_MS); `ready`: the arms raised over that
 * long (ms) before a fight's first blow, as it walks up to its foe (raiseOnWay); `poise`: the share of the way up where
 * they wait, the blade in sight, all the way back (behind the head) only in the last third. */
interface Strike { arms: number[]; up: number; down: number; lean: number; twist: number; alternate?: boolean; out?: number; tip?: [number, number, number]; trail?: boolean; orb?: number; outUp?: number; sweep?: number; release?: number; aim?: number; lag?: number; bow?: boolean; onHaft?: boolean; tipOnHaft?: boolean; rise?: number; ease?: boolean; hold?: number; wind?: number; back?: number; snap?: boolean; stay?: number; dip?: number; ready?: number; poise?: number }
/**
 * The Golem at hand to hand (its second attack, Adrien 22/12, 538: « une animation d'attaque au corps à corps sans
 * rocher »): no boulder, its stone fists raised over its head in turn and brought down on its foe, its weight thrown
 * into each, timed to the sim's blow (no lag, the throw's is for its boulder). Its throw at range is STRIKES.golem.
 */
const GOLEM_FISTS: Strike = { arms: [0, 1], up: -2.8, down: -0.35, lean: 0.55, twist: 0.35, alternate: true, dip: 0.12 };
const STRIKES: Record<string, Strike> = {
  // Apollon looses an arrow of sunlight (the user, 04/12: the body in it, not only the arm): bowShotRig. The arrow leaves
  // the bow, its head where bowShotRig keeps `tip` (handAt), as the string is loosed, on the shot.
  apollon: { arms: [0, 1], up: 0, down: 0, lean: 0, twist: 0, bow: true },
  // The double axe, whole on arm 1, raised over the head and brought down hard on the foe (out < 0: the arm in, the
  // axe over the head); the other arm stays down (the user, 04/12: "Le minotaure n'a besoin de lever que le bras
  // droit lorsqu'il attaque, celui qui tient la double hache"). The blow ends in front of it (down
  // < 0): swung on to the vertical, the axe went through its legs.
  minotaure: { arms: [1], up: -2.7, down: -1, lean: 0.35, twist: 0.75, out: -0.5, ready: 500 },
  // Proposals (07/12, « attaques manquantes »): Athéna lunges at the foe, the chest drawn back then thrown into the
  // thrust (her spear is not on her arms: an arm moved would leave it standing); Seth and Osiris strike in their
  // own clips (CHARACTERS, CLIP_IMPACT); the Esprit strikes with each arm in turn.
  // Athéna v18 (16/12, the user: « Athena reste droite. Elle lève sa lance et l'abat sur le sol. »): the chest upright,
  // no lunge; her spear raised in her right fist, then brought down at the ground before her foe (Odin's blow, her own
  // values: no twist, her cape stays behind; 16/12 again, « un léger mouvement du buste vers l'avant lorsqu'elle
  // frappe »: a slight lean); `tip`, her spear's point in her model. 16/12 on v3 (« la lance semble changer de direction,
  // se lever, pour brusquement s'abattre quasi verticalement, ce qui doit provoquer un acoup »): raised less high, tipped
  // to `rise` as it goes up, then down to `aim` in one arc over a longer blow (`hold`), eased each way (`ease`).
  // 16/12 on v4 (« L'attaque n'est pas suffisamment énergique. Elle doit prendre plus d'élan et s'abaisser un peu plus au
  // moment de l'impact »): a longer wind-up (`wind`), the spear higher and further back, the chest drawn back (`back`);
  // brought down faster and faster (`snap`), held a moment on the impact (`stay`), the chest over it and the knees bent
  // (`dip`). Wind-up and blow 1.2 s, within her 1.25 s between blows. 16/12 on v5 (« Tenter un geste encore plus
  // énergique »): raised higher, drawn further back, down in 130 ms instead of 180, lower on the impact, held there
  // longer; her cyan mark where the spear strikes the ground (render/effects.ts matterBlow, ATHENA_IMPACT).
  athena: { arms: [1], up: -2.1, down: 0.55, lean: 0.28, twist: 0, aim: 2.4, sweep: 0.22, rise: 0.5, ease: true, hold: 600, wind: 600, back: 0.3, snap: true, stay: 0.2, dip: 0.17, tip: [-0.687, 3.516, 0.355] },
  // Odin of 15/12 (godrig.ts RIGS.odin): Gungnir raised before him in his right fist, then driven down at the ground
  // before his foe, the chest thrown over it, seen all the way down (`sweep`; the user 15/12: « un saut brusque … entre le
  // moment où il prend de l'élan, et l'impact »); his bolts leave its point (`tip`, the model's).
  odin: { arms: [1], up: -1.9, down: 0.25, lean: 0.4, twist: 0.3, aim: 2.4, sweep: 0.45, tip: [-0.806, 3.959, 0.872] },
  // Frigg of 16/12 (godrig.ts RIGS.frigg; the user: « Passer aux animations d'attaque »): her staff, whole on arm 1,
  // lifted before her as the cast nears, its crystal high, then thrust out at her foe as the frost bolt leaves it
  // (`onHaft`: the staff's top, above its crystal, on the staff's own bone, tilted by `aim`: « Le rayon doit partir du
  // sommet du bâton »; `tip`, the crystal's middle, if that fails), the chest upright, barely leaning or turning (her
  // walk's calm).
  frigg: { arms: [1], up: -1.2, down: -0.55, lean: 0.12, twist: 0.2, sweep: 0.3, aim: 0.45, tip: [-0.437, 3.389, 0.208], onHaft: true },
  // Hadès of 16/12 (the user on v7: « le rayon doit partir du haut du trident au moment où il le tape sur le sol »): the
  // bident lifted before him as he holds it, then struck down on its foot (on the ground at rest: down 0), the shot
  // on the stroke (`release`: brought down over the wind-up's last 35 %, seen all the way); his bolt leaves its prongs
  // (`tip`, followed on the haft the bident is bound to: tipOnHaft). The chest upright, a little into the stroke.
  // Then (16/12 on v8: « Le coup sur le sol doit être plus énergique ») lifted higher, struck down faster (the last
  // 22 %), the chest thrown into it.
  hades: { arms: [1], up: -0.8, down: 0, lean: 0.25, twist: 0.25, aim: 0, release: 0.22, tip: [-0.651, 3.073, 0.828], tipOnHaft: true },
  // Isis cc0-v5 of 18/12 (godrig.ts RIGS.isis): her ankh, whole on arm 1, held out at her foe as her ray of light leaves
  // its loop (`tip`, the loop's middle in her model), in one gesture: no wind-up, nor the chest drawn back or turned
  // before it (the user 18/12: « une sorte de mouvement de l'épaule avant le mouvement d'attaque lui-même qu'il faut
  // enlever »), the chest upright, a little into it.
  isis: { arms: [1], up: 0, down: -0.3, lean: 0.08, twist: 0, back: 0, tip: [-0.434, 2.98, 0.132] },
  esprit: { arms: [0, 1], up: 0.6, down: -1.3, lean: 0.3, twist: 0.4, alternate: true },
  // the air one thrusts both arms at its foe, a gust, as its blow leaves (the user, 03/12: it had no attack at all)
  elemair: { arms: [0, 1], up: 0.5, down: -1.3, lean: 0.25, twist: 0 },
  // Throwers (the user, 03/12): fire throws overhand, the ball formed in its hand drawn back behind its shoulder, then
  // swept over it at the foe, before the shot (`release`: the ball leaves the open hand, the user, 04/12; swept after
  // it, the ball left from behind the shoulder); water raises one hand high and hurls. The bolt leaves the fist (`tip`, handAt).
  // Its ball leaves as the arm is brought down, at the bottom of the swing (the user, 04/12, twice): the fireball
  // leaves 0.3 s before the shot (render/effects.ts AHEAD), from the hand as the last frame left it (effects are
  // collected before the units move), so the same throw is run 0.6 of its wind-up before it (`lag`): the arm by the
  // hip (k 0) the tick before the ball leaves.
  elementaire: { arms: [0], up: -3.0, down: -1.2, lean: 0.4, twist: 0.5, tip: [0.351, 0.219, -0.033], orb: 0xff8a2a, release: 0.35, lag: -0.6 },
  elemeau: { arms: [0], up: -2.6, down: -1.3, lean: 0.35, twist: 0.5, tip: [0.335, 0.25, 0.022], orb: 0x8fe0ff },
  // The Walkyrie hurls her spear (the user, 04/12: "armé puis lancer"): her arm drawn up and back over her shoulder,
  // then whipped forward over the last part of the wind-up (`release`), the arm reaching at the foe as the spear
  // leaves (throwSpear hides the one in her fist); the spear in it kept level, point first (`aim`, its haft's pitch).
  walkyrie: { arms: [1], up: -3.3, down: -1.25, lean: 0.35, twist: 0.6, release: 0.4, aim: -0.8 },
  // The Golem of the eq-0512 board has no cannon (the user 08/12): it hurls its boulder overhand, the arm drawn up
  // and back over its shoulder, then swung forward at the foe, the body thrown into it. Its boulder leaves 0.6 s
  // before the sim's shot (render/effects.ts AHEAD): the blow run that far ahead (lag), from the fist (tip, the model's).
  golem: { arms: [0], up: -2.6, down: -1.2, lean: 0.35, twist: 0.4, tip: [0.55, 0.42, 0.15], lag: -1.33 },
  // Great fists, one then the other, the torso swinging behind each.
  // its long arms swung back, then forward and up to the foe in turn: raised overhead, its mesh opened at the armpit (03/12)
  immortel: { arms: [0, 1], up: 0.55, down: -1.35, lean: 0.3, twist: 0.5, alternate: true },
  // A clean sword cut, high to low across the body.
  // a great slash (the user, 03/12): the sword raised high behind the shoulder, then brought down across, the body
  // thrown into it; its blade's tip leaves a spectral trail (bladeTrail)
  fantome: { arms: [1], up: -2.7, down: 0.8, lean: 0.4, twist: 1.0, out: -0.7, tip: [0.127, 0.385, 0.178], trail: true, ready: 650, poise: 0.5 },
  // punches, fists in turn: the long arm, hanging to the ground, drawn back, then swung forward from below to the
  // foe, the fist under the shoulder (the user, 03/12: thrust level, it bent and twisted)
  // More swing (the user, 03/12): drawn further back and out, the chest turned away, then thrown further at the foe
  // with the body's weight behind it; a puff of its mist where it lands (effects.ts).
  elembase: { arms: [0, 1], up: 0.7, down: -1.4, lean: 0.45, twist: 0.8, alternate: true, outUp: 0.4, out: -0.2 },
  // A wide hook (the user, 03/12: more demonstrative, its weight in it): the fist drawn far back and out, the chest
  // turned away, then swung round and in onto the foe, the body leaning into it; dust and chips where it lands.
  elemterre: { arms: [0, 1], up: 0.75, down: -1.25, lean: 0.5, twist: 0.85, alternate: true, outUp: 0.65, out: -0.3 },
};
/** Where in its attack clip (0..1) a fighter's blow lands, for those whose clip is held to the sim's blows. */
// the Titan's spear at the end of its thrust (frame 29 of 47) as his bolts leave its point;
// Seth's fork at its farthest in his estoc (frame 14 of 36, tools/meshy/sethrigpack.py); Osiris's crossed fists thrust
// home at his foe (frame 65 of 72, tools/meshy/osirisattaque.py; the user 16/12: « Maintenant un geste d'attaque. »)
// the Alchimiste's flask as his arm reaches the top of its throw (0.78 s of 2.29, VIAL_THROW's own mark; the user 30/12:
// « L'animation de jet de la fiole n'est pas synchronisée avec le geste de la main »); the Réservoir's cannon kicks back
// on its mount at 0.3 of its clip (sources-3d marche.py)
const CLIP_IMPACT: Record<string, number> = { legionnaire: 0.35, allosaure: 0.95, titan: 0.61, seth: 0.39, osiris: 0.9, alchimiste: 0.34, cuve: 0.3 };
/** A walk clip played slower than its stride would have it (the user 07/12, the Légionnaire: « le rythme de
 * l'animation de marche doit être un peu ralenti »). */
// The Isdaris Archer's a touch slower (the user 09/12: « ralentir très légèrement l'animation de marche de l'archer »)
// The Druide's a touch slower on top of its stride (the user 15/12: « ralentir encore très légèrement la marche du druide »)
const WALK_PACE: Record<string, number> = { legionnaire: 0.8, archer: 0.9, druide: 0.9 };
/** Most of the wind-up before a hit lands (ms), and the follow-through after it. */
const STRIKE_WIND_MS = 450;
const STRIKE_HOLD_MS = 350;
/** A floating body eases from its last frame's pose (godrig.ts): a raised arm (Strike.ready) laid over it would feed on
 * itself, up at once, not over `ready`. Its own pose, kept by rigStrike, is put back before each step. */
export function floatBack(v: Pick<View, 'model' | 'rig'>): void {
  const was = v.model.userData.afloat as number[] | undefined;
  const r = v.rig;
  if (!was || !r) return;
  r.arms.forEach((a, i) => ([a.rotation.x, a.rotation.z] = [was[i * 2], was[i * 2 + 1]]));
  [r.torso.rotation.x, r.torso.rotation.y] = was.slice(-2);
  v.model.userData.afloat = undefined;
}
/** An arm raised on the way (Strike.ready): the longest without a blow (game seconds), and how fast it comes back down. */
const READY_MAX = 1.6;
const READY_DOWN_MS = 160;
/** The same before the Baliste's first laser (the user 23/12: « pour ses coups laser, du mécanisme d'anticipation du
 * premier coup mis au point pour le minotaure »): how long before (ms), and how many times over its mouth ring lights up. */
const BALISTE_READY = 900;
const BALISTE_GLOW = 6;
/** How fast it turns to the foe it is about to fire at, `off` still to go (rad/s): quicker from behind, eased as it comes round. */
const aimTurn = (off: number) => 3 * Math.min(1, 0.12 + off * 2) * Math.max(1, off / 1.6);
/**
 * The foe a Baliste is about to fire at, and how near (FP) it does: its order's; else the next that its attack-move or
 * its guard will pick, which is at its own sight, well within its range (sim/combat.ts acquire, fight). Looked for once a tick.
 */
export function balistePrey(world: World, e: Entity, kept: { prey?: { tick: number; id: number } }): { foe: Entity; at: number } | undefined {
  const o = e.order;
  const ok = (foe: Entity | undefined) => (foe && foe.hp > 0 && !foe.inside ? foe : undefined);
  if ((o?.kind === 'attack' || o?.kind === 'attackMove') && o.target) {
    const foe = ok(world.entities.get(o.target));
    return foe && { foe, at: Infinity };
  }
  if (o && o.kind !== 'attackMove') return undefined;
  const sight = (e.def as UnitDef).sight * FP;
  const at = !o && e.stand ? Infinity : sight;
  if (kept.prey?.tick !== world.tick) kept.prey = { tick: world.tick, id: world.enemyNear(e, (at === sight ? sight : toFp(world.weapon(e)?.range ?? 0)) + 6 * FP, false, undefined, !!o)?.id ?? 0 };
  const foe = ok(world.entities.get(kept.prey.id));
  return foe && { foe, at };
}
/** How long (ms) until `e` has `foe` within its reach (or `at`, if nearer) at the pace they close, 0 already there, Infinity if they do not. */
export function msToReach(world: World, e: Entity, foe: Entity, alpha: number, at = Infinity): number {
  const w = world.weapon(e);
  if (!w) return Infinity;
  const left = world.gap(e, foe) - Math.min(at, toFp(against(w, foe).range + world.rangeBonus(e, foe)) + FP / 8); // as sim/combat.ts strike
  if (left <= 0) return 0;
  const before = world.gap({ x: e.px, y: e.py, radius: e.radius }, { x: foe.px, y: foe.py, radius: foe.radius, def: foe.def, tx: foe.tx, ty: foe.ty });
  const closing = before - world.gap(e, foe);
  return closing > 0 ? (Math.max(0, left / closing + 1 - alpha) * 1000) / TICK_RATE : Infinity;
}

/**
 * A blow's phase from the sim's cooldown, for a fighter without a rig of its own: -1 fully wound up as its hit nears,
 * 1 the moment it lands (its shot leaves then, and the effects' sparks with it), eased back after; 0 at rest.
 */
function blowPhase(e: Entity, holdMs = STRIKE_HOLD_MS, lead = 0): number {
  const a = (e.def as UnitDef).attack;
  const o = e.order?.kind;
  if (!a || e.cooldown <= 0 || (o !== 'attack' && o !== 'attackMove')) return 0;
  const cd = Math.max(0, e.cooldown - lead); // `lead`: the way through the tick, for a blow moving on between ticks
  const since = ((ticks(a.cooldown) - cd) / TICK_RATE) * 1000;
  const left = (cd / TICK_RATE) * 1000;
  const wind = Math.min(STRIKE_WIND_MS, a.cooldown * 1000 * 0.45);
  if (since < holdMs) {
    const u = since / holdMs;
    return u < 0.12 ? 1 : 1 - (u - 0.12) / 0.88;
  }
  if (left < wind) {
    const u = 1 - left / wind;
    return -(1 - (1 - u) * (1 - u));
  }
  return 0;
}

const TURN_A = new Vector3();
const TURN_Q = new Quaternion();
const TURN_P = new Quaternion();
const SIDE = new Vector3(1, 0, 0);
/** Turns a bone by `angle` about `axis`, given in the model's frame, on top of the pose its clip gave it this frame. */
function swingBone(model: Object3D, bone: Object3D | undefined, axis: Vector3, angle: number): void {
  if (!bone?.parent) return;
  // The mixer writes a bone only when its clip's value changes (three's PropertyMixer): under a clip held still, the
  // bone keeps what we turned it to last frame, and turning it again each frame made it drift further at every blow
  // (the Serf's chest, the user 07/12: « se penche de plus en plus vers le bas à chaque coup »). So, first time this
  // frame, if the bone is still as we left it, start again from its pose before our turn.
  const ud = bone.userData;
  if (ud.swingFrame !== skinClock.frame) {
    if (ud.swung && bone.quaternion.equals(ud.swung)) bone.quaternion.copy(ud.swingBase);
    (ud.swingBase ??= new Quaternion()).copy(bone.quaternion);
    ud.swingFrame = skinClock.frame;
  }
  if (angle) {
    model.getWorldQuaternion(TURN_Q);
    bone.parent.getWorldQuaternion(TURN_P);
    TURN_A.copy(axis).applyQuaternion(TURN_Q).applyQuaternion(TURN_P.invert()).normalize();
    bone.quaternion.premultiply(TURN_Q.setFromAxisAngle(TURN_A, angle));
  }
  (ud.swung ??= new Quaternion()).copy(bone.quaternion);
}

const UP = new Vector3(0, 1, 0);
/**
 * A bite (the user 07/12, the Allosaure: « ouvrir sa gueule et la secouer un peu de côté »; the Créature: « une
 * animation de morsure plus violente avec la gueule ouverte »). As the hit nears the head draws back and up, the jaws
 * open wide; on the hit it snaps down onto the foe and, jaws still open on it, shakes from side to side, dying out.
 * The Créature, which has no jaw of its own, pounces: its whole body thrown forward on the bite, then back.
 */
const BITE_HOLD_MS = 520;
/**
 * The Créature's time after the hit, cut short so it ends where the next wind-up starts: at its 0.8 s rate the two
 * overlapped (0.8 s at the game's speed), and the body sprang up from low to reared in one frame as the wind-up, already begun, took over.
 */
function creatureHold(e: Entity): number {
  const a = (e.def as UnitDef).attack;
  if (!a) return BITE_HOLD_MS;
  // As blowPhase: the rate in ticks (the game's speed in it), the wind-up from the rate as written.
  return Math.min(BITE_HOLD_MS, (ticks(a.cooldown) / TICK_RATE) * 1000 - Math.min(STRIKE_WIND_MS, a.cooldown * 1000 * 0.45));
}

/**
 * Where the Créature's attack clip stands (0 to 1) at a point of the blow (blowPhase: -1 to 0 the wind-up, 1 to 0 after
 * the hit). The user 12/12: « accélérer le rythme de l'animation ». Reared and cocked quickly, held a moment cocked, then
 * the claws slammed down in the wind-up's last 80 ms onto the hit (0.68-0.7 in the clip); after it, the second claw
 * slams at once and the body recovers. Before, the slam fell at the slow end of an eased wind-up, and read soft.
 */
export function creatureStrikeTime(k: number): number {
  if (k < 0) {
    const u = 1 - Math.sqrt(1 + k); // time through the wind-up, undoing blowPhase's easing
    if (u < 0.55) return 0.6 * (1 - (1 - u / 0.55) ** 3);
    if (u < 0.82) return 0.6;
    return 0.6 + (0.1 * (u - 0.82)) / 0.18;
  }
  const v = 1 - k; // blowPhase holds the hit's first moment (k = 1): the claws stay planted, a beat of impact
  return v < 0.2 ? 0.7 + v / 2 : 0.8 + 0.2 * smoothstep((v - 0.2) / 0.8);
}
/**
 * How much the Créature's attack swings are widened, by bone. The user 14/12: « Ses bras vont trop en arrière, ce n'est
 * pas tellement sur eux qu'il faut jouer. Il faut surtout qu'il se redresse davantage, avant de s'abattre. » The back
 * rears far higher (the hind legs, set against it, alike so they stay planted); the fore legs keep near the clip's swing.
 */
const CREATURE_AMP: [string, number][] = [
  ['spine', 2.4], ['bl_up', 2.4], ['br_up', 2.4], ['neck', 1.2], ['tail', 1],
  ['fl_up', 0.8], ['fl_low', 1], ['fr_up', 0.8], ['fr_low', 1],
];
/**
 * The bones held still after the hit: the clip jolts them twice there, which, widened and sampled at the sim's 20 Hz,
 * made the body tremble low (the user 14/12: « un léger tremblement lorsqu'elle arrive en position basse »). They keep
 * the hit's pose, then ease back to rest; the claws still slam one after the other in the clip.
 */
const CREATURE_SETTLED = new Set(['spine', 'bl_up', 'br_up', 'neck', 'tail']);
const AMP_REST = new Quaternion();
const AMP_Q = new Quaternion();
/**
 * Widens a bone's turn away from its pose at the clip's start by `amp`, on top of what the clip gave it this frame. The
 * hind legs turn against the back in the clip: widened alike, they still stand straight in the ground. Given `settle`
 * (1 to 0), the bone takes instead its turn at the hit (0.7 in the clip), widened alike, times `settle`.
 */
function ampBone(bone: Object3D | undefined, clip: AnimationClip, amp: number, settle?: number): void {
  if (!bone) return;
  const ud = bone.userData;
  // As swingBone: the mixer writes a bone only when its clip value changes, so a held pose is started again from its own.
  if (ud.ampFrame !== skinClock.frame) {
    if (ud.amped && bone.quaternion.equals(ud.amped)) bone.quaternion.copy(ud.ampBase);
    (ud.ampBase ??= new Quaternion()).copy(bone.quaternion);
    ud.ampFrame = skinClock.frame;
  }
  const track = once(ud, 'ampTrack', () => clip.tracks.find((t) => t.name === `${bone.name}.quaternion`));
  if (!track) return;
  AMP_REST.fromArray(track.values, 0);
  if (settle === undefined) AMP_Q.copy(AMP_REST).invert().multiply(bone.quaternion); // the turn from the rest pose
  else AMP_Q.copy(AMP_REST).invert().multiply((ud.ampHit ??= trackAt(track, 0.7 * clip.duration)) as Quaternion);
  if (AMP_Q.w < 0) AMP_Q.set(-AMP_Q.x, -AMP_Q.y, -AMP_Q.z, -AMP_Q.w);
  const angle = 2 * Math.acos(Math.min(1, AMP_Q.w)) * (settle ?? 1);
  const s = Math.sqrt(1 - AMP_Q.w * AMP_Q.w);
  if (s > 1e-5) {
    TURN_A.set(AMP_Q.x / s, AMP_Q.y / s, AMP_Q.z / s);
    bone.quaternion.copy(AMP_REST).multiply(AMP_Q.setFromAxisAngle(TURN_A, angle * amp));
  } else if (settle !== undefined) bone.quaternion.copy(AMP_REST);
  (ud.amped ??= new Quaternion()).copy(bone.quaternion);
}
/** A quaternion track's value at time `t`, between its keys. */
function trackAt(track: KeyframeTrack, t: number): Quaternion {
  const ts = track.times;
  let i = 0;
  while (i < ts.length - 2 && ts[i + 1] <= t) i++;
  const u = Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i] || 1)));
  return new Quaternion().fromArray(track.values, i * 4).slerp(new Quaternion().fromArray(track.values, i * 4 + 4), u);
}
function biteBlow(v: View, e: Entity): void {
  const k = e.type === 'creature' ? blowPhase(e, creatureHold(e), tickAlpha) : blowPhase(e, BITE_HOLD_MS);
  const m = v.model;
  if (!k) {
    if (m.userData.pounced) m.position.x = m.position.z = m.userData.pounced = 0;
    return;
  }
  const lift = Math.max(0, -k);
  const hit = Math.max(0, k);
  // The Créature strikes in place with its fore claws, all in its clip (see the attack branch): no pounce
  // (the user 09/12: « pas de bond d'attaque. Elle doit attaquer avec ses pattes avant. »). Its clip's swings made
  // wider (the user 12/12: « amplifier le mouvement »): reared higher, claws raised further, slammed down harder.
  if (e.type === 'creature' && v.clips?.has(CLIP.attack)) {
    const clip = v.clips.get(CLIP.attack)!.getClip();
    // After the hit (k > 0), as creatureStrikeTime: the hit's first fifth held, then eased back to rest.
    const settle = k > 0 ? 1 - smoothstep(Math.max(0, (1 - k - 0.2) / 0.8)) : undefined;
    for (const [n, amp] of CREATURE_AMP) ampBone(m.getObjectByName(n), clip, amp, CREATURE_SETTLED.has(n) ? settle : undefined);
    return;
  }
  const [jaw, head, neck] = (m.userData.biteBones ??= ['jaw', 'head', 'neck'].map((n) => m.getObjectByName(n) ?? undefined)) as (Object3D | undefined)[];
  const shake = hit * Math.sin((1 - hit) * Math.PI * 5);
  swingBone(m, jaw, SIDE, 0.75 * lift + 0.55 * hit);
  swingBone(m, head, SIDE, -0.35 * lift + 0.15 * hit);
  swingBone(m, head, UP, 0.22 * shake);
  swingBone(m, neck, UP, 0.18 * shake);
  if (!jaw) {
    // the pounce, along its facing
    const go = 0.4 * hit - 0.12 * lift;
    m.position.x = Math.sin(v.heading) * go;
    m.position.z = Math.cos(v.heading) * go;
    m.userData.pounced = 1;
    swingBone(m, neck, SIDE, -0.45 * lift + 0.5 * hit);
    // no jaw on this model: the head reared back hard, then snapped down on the foe
    swingBone(m, head, SIDE, -0.45 * lift + 0.35 * hit);
  }
}

/**
 * A part of a static mesh swung about a pivot line across it (the model's X axis), in a copy of its geometry of its
 * own: `weight` picks the part's vertices (0..1, by their place in the mesh's own space, so a soft edge bends rather
 * than tears), `py`/`pz` the pivot, `th` the angle now (negative brings what hangs below the pivot forward and up).
 * `mesh`: the mesh's name, else the model's first. Rewritten only when the angle changes.
 */
function swingPart(m: Object3D, key: string, th: number, weight: (x: number, y: number, z: number) => number, py: number, pz: number, mesh?: string): void {
  type Part = { mesh: Mesh; base: Float32Array; nbase: Float32Array; w: Float32Array; at: number };
  const parts = (m.userData.swung ??= {}) as Record<string, Part>;
  if (!parts[key]) {
    if (!th) return;
    let found: Mesh | undefined;
    m.traverse((o) => (found ??= o instanceof Mesh && (!mesh || o.name === mesh) ? o : undefined));
    if (!found) return;
    const g = found.geometry.clone();
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    const base = new Float32Array(pos.count * 3);
    const nbase = new Float32Array(pos.count * 3);
    const w = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      base.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3);
      if (nrm) nbase.set([nrm.getX(i), nrm.getY(i), nrm.getZ(i)], i * 3);
      w[i] = weight(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]);
    }
    g.setAttribute('position', new BufferAttribute(base.slice(), 3));
    if (nrm) g.setAttribute('normal', new BufferAttribute(nbase.slice(), 3));
    found.geometry = g; // shortcut: the copy is not freed with the view; one per such unit that ever fought
    parts[key] = { mesh: found, base, nbase, w, at: 0 };
  }
  const a = parts[key];
  if (Math.abs(a.at - th) < 1e-3) return;
  a.at = th;
  const pos = a.mesh.geometry.attributes.position as BufferAttribute;
  const nrm = a.mesh.geometry.attributes.normal as BufferAttribute | undefined;
  const P = pos.array as Float32Array;
  const N = nrm?.array as Float32Array | undefined;
  for (let i = 0; i < a.w.length; i++) {
    if (!a.w[i]) continue;
    const c = Math.cos(th * a.w[i]), s = Math.sin(th * a.w[i]);
    const dy = a.base[i * 3 + 1] - py, dz = a.base[i * 3 + 2] - pz;
    P[i * 3 + 1] = py + dy * c - dz * s;
    P[i * 3 + 2] = pz + dy * s + dz * c;
    if (N) {
      const ny = a.nbase[i * 3 + 1], nz = a.nbase[i * 3 + 2];
      N[i * 3 + 1] = ny * c - nz * s;
      N[i * 3 + 2] = ny * s + nz * c;
    }
  }
  pos.needsUpdate = true;
  if (nrm) nrm.needsUpdate = true;
  a.mesh.geometry.computeBoundingSphere();
}

/** A lumpy stone: a geodesic ball whose corners are pushed in and out by a fixed hash, so the same rock every time. */
function lump(r: number, detail: number, amp: number, seed: number): BufferGeometry {
  const geo = new IcosahedronGeometry(r, detail);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Hash the rounded corner, not the index: the copies of one corner move together and the stone stays closed.
    const h = Math.sin(Math.round(x * 1e4) * 0.1271 + Math.round(y * 1e4) * 0.3117 + Math.round(z * 1e4) * 0.0747 + seed) * 43758.5453;
    const k = 1 + amp * (2 * (h - Math.floor(h)) - 1);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The Robot moissonneur's full load: a lumpy yellow stone between its arms (427, the user's pick C1 on 21/12). */
function reaperCrystal(pivot: Object3D): Object3D | undefined {
  const frame = pivot.getObjectByName('bras_d')?.parent;
  if (!frame) return undefined;
  // The user 21/12: « plus irrégulier et ressembler à une roche », as wide as the gap between the arms; held, so it
  // does not turn; « sinon un effet de translucidité, au moins de la brillance »: a see-through glossy shell (clearcoat,
  // no transmission pass) over a smaller glowing heart of the same stone.
  const shell = owned(new MeshPhysicalMaterial({ color: 0xffc62a, emissive: 0xc07000, emissiveIntensity: 0.25, roughness: 0.15, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 1, transparent: true, opacity: 0.6, depthWrite: false, flatShading: true })); // freed with its view, as its heart
  const heart = owned(new MeshStandardMaterial({ color: 0xffd040, emissive: 0xffa000, emissiveIntensity: 1.4, roughness: 0.4, flatShading: true }));
  const g = new Mesh(lump(0.17, 1, 0.26, 1), shell);
  g.add(new Mesh(lump(0.11, 0, 0.3, 4), heart));
  g.renderOrder = 1;
  g.name = 'cargo';
  g.scale.set(1.05, 0.9, 0.95);
  // Between the two arms, a little above their hanging tips (measured on moissonneur-meshy.glb).
  g.position.set(0, 0.19, 0.27);
  g.visible = false;
  frame.add(g);
  return g;
}

/** The Moissonneur raising its arms as its blade of light sweeps (the user 07/12: « le robot doit lever les bras au
 * moment de l'arc »): its two thin arms, hanging clear of its body on either side (measured on moissonneur-meshy.glb),
 * swung forward about their shoulders to point level at the foe as the hit lands, then let down. */
function reaperArms(v: View, e: Entity): void {
  const k = blowPhase(e, 450);
  // brought up level at the foe as the spark flies, not raised overhead (the user 07/12: « il doit juste les placer à
  // l'horizontal vers sa cible au moment de l'étincelle, pas les lever verticalement »)
  const raise = MathUtils.smoothstep(k < 0 ? -k * -k : k, 0, 1);
  // The Sonde (Fable's model, 10/12): its two arms are parts of their own, turned about their shoulders.
  const arms = (v.model.userData.reaperArms ??= ['bras_g', 'bras_d'].map((n) => v.model.getObjectByName(n)).filter(Boolean)) as Object3D[];
  if (arms.length) {
    for (const a of arms) a.rotation.x = (a.userData.rx0 ??= a.rotation.x) - 1.45 * raise;
    return;
  }
  swingPart(v.model, 'arms', -1.45 * raise, (x, y) => MathUtils.smoothstep(Math.abs(x), 0.55, 0.62) * MathUtils.smoothstep(-y, -0.05, 0.08), 0, 0);
}

/** The Drone's mining loop on its joints (backlog 170; tools/blender/z_drone_minage.py v3, validated by the user 20/12),
 * one loop a harvest: [frame of 90, shoulder, elbow, knuckle (about X), claw shut (1; -0.25 wide open), the seat's
 * turn (about Y)]: down before the nose, the claw bites a lump, up clear of the cab, the seat half round, down over
 * the bin, open, back up, round and home. */
const DRONE_MINE: [number, number, number, number, number, number][] = [
  [0, 0, 0, 0, 0, 0],
  [18, 0.42, 0.251, -0.396, 0, 0],
  [24, 0.42, 0.251, -0.396, 1, 0],
  [34, -0.656, -0.367, 0.4, 1, 0],
  [48, -0.656, -0.367, 0.4, 1, Math.PI],
  [54, -0.48, -0.716, 0.88, 1, Math.PI],
  [57, -0.48, -0.716, 0.88, -0.25, Math.PI],
  [62, -0.48, -0.716, 0.88, -0.25, Math.PI],
  [66, -0.656, -0.367, 0.4, 0, Math.PI],
  [80, -0.656, -0.367, 0.4, 0, 0],
  [90, 0, 0, 0, 0, 0],
];
/** The lump rides in the claw from its bite to its drop (frames 22 to 56 of 90). */
const DRONE_LUMP = [22 / 90, 56 / 90];

/** The pose of the Drone's mining loop at u (0 to 1 through a harvest). */
export function droneMinePose(u: number): number[] {
  const f = Math.min(90, Math.max(0, u * 90));
  for (let i = 1; i < DRONE_MINE.length; i++) {
    const [a, b] = [DRONE_MINE[i - 1], DRONE_MINE[i]];
    if (f > b[0]) continue;
    const k = MathUtils.smoothstep(f, a[0], b[0]);
    return a.slice(1).map((x, j) => x + (b[j + 1] - x) * k);
  }
  return DRONE_MINE[0].slice(1);
}

/** The Drone's arm: on its joints for the model built in Blender (mining, striking, at rest), else the old swing. */
function droneArm(v: View, e: Entity, dt: number): void {
  type Arm = { seat: Object3D; joints: Object3D[]; jaws: [Object3D, Vector3][]; lump?: Object3D };
  const arm = once(v.model.userData, 'droneArm', (): Arm | null => {
    const seat = v.model.getObjectByName('ztourelle');
    const joints = ['zepaule', 'zcoude', 'zpoignet'].map((n) => v.model.getObjectByName(n));
    if (!seat || joints.some((j) => !j)) return null;
    const jaws = ['zmors_0', 'zmors_1'].map((n) => v.model.getObjectByName(n)).filter((j): j is Object3D => !!j).map((j): [Object3D, Vector3] => [j, new Vector3(...((j.userData.zaxe as number[]) ?? [1, 0, 0])).normalize()]);
    return { seat, joints: joints as Object3D[], jaws, lump: v.model.getObjectByName('cargo_motte') };
  });
  if (!arm) return droneShovel(v, e);
  const st = (v.model.userData.mine ??= { t: -1, pose: [0, 0, 0, 0, 0] }) as { t: number; pose: number[] };
  const o = e.order;
  let target = [0, 0, 0, 0, 0];
  let lump = false;
  if (o?.kind === 'gather' && o.phase === 'mine') {
    // Through the harvest as the sim counts it, run on smoothly between its ticks
    const u = Math.min(1, Math.max(0, 1 - o.timer / ticks(HARVEST.seconds)));
    st.t = st.t < 0 || Math.abs(st.t - u) > 0.1 ? u : Math.min(1, st.t + dt / HARVEST.seconds);
    target = droneMinePose(st.t);
    lump = st.t > DRONE_LUMP[0] && st.t < DRONE_LUMP[1];
    st.pose = target;
  } else {
    st.t = -1;
    // Out of a loop broken off (a new order): back to rest, not in one jump.
    const w = Math.min(1, dt * 5);
    st.pose = st.pose.map((x) => x * (1 - w));
    // Striking: the boom raised through the wind-up, slammed down past rest as the arc leaves (the user 07/12).
    const k = blowPhase(e, 380);
    target = st.pose.map((x, i) => x + (i ? 0 : k < 0 ? -0.55 * MathUtils.smoothstep(-k, 0, 1) : 0.25 * k * k));
  }
  const [a1, a2, a3, c, yaw] = target;
  arm.seat.rotation.y = yaw;
  arm.joints[0].rotation.x = a1;
  arm.joints[1].rotation.x = a2;
  arm.joints[2].rotation.x = a3;
  for (const [j, axis] of arm.jaws) j.quaternion.setFromAxisAngle(axis, 0.32 * c);
  if (arm.lump) arm.lump.visible = lump;
}

/** The Drone's arm in time with its zap (the user 07/12: « il faut voir la pelle s'abattre ou se lever quand le coup
 * est donné, de manière synchrone avec l'éclair », then « tout le bras doit bouger, pas seulement la pelle »): the whole
 * arm, from its root on top of the body to its bucket out in front (measured on drone-meshy.glb), raised about its
 * shoulder through the wind-up, then slammed down past rest as the arc leaves. */
function droneShovel(v: View, e: Entity): void {
  const k = blowPhase(e, 380);
  const th = k < 0 ? -0.7 * MathUtils.smoothstep(-k, 0, 1) : 0.22 * k * k;
  const ss = MathUtils.smoothstep;
  swingPart(
    v.model,
    'arm',
    th,
    (x, y, z) => (1 - ss(Math.abs(x), 0.25, 0.32)) * Math.max(ss(y, 0.18, 0.3) * ss(z, -0.22, -0.1), ss(z, 0.6, 0.72) * ss(y, -0.35, -0.25)),
    0.24,
    0,
    'Mesh_0',
  );
}

/** The Orbe on the move charging before it fires (the user 07/12: « ça doit plutôt être comme un fluide qui court le long
 * des anneaux avant de former le tir »): through the wind-up, streams of violet plasma run round each ring, an additive
 * skin over it that turns with it; faster, longer and brighter as the shot nears, gone as the bolt leaves (Effects). */
const RING_FLOW_VS = `varying vec3 vRingP; void main() { vRingP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FLOW_FS = `uniform float uT; uniform float uCharge; uniform vec3 uC; uniform vec3 uA; uniform vec3 uB; varying vec3 vRingP;
void main() {
  vec3 d = vRingP - uC;
  float ang = atan(dot(d, uB), dot(d, uA)) / 6.2831853 + 0.5;
  // three streams running round, longer as it charges, with a ripple through them
  float run = fract(ang * 3.0 - uT);
  float len = 0.25 + 0.6 * uCharge;
  float body = smoothstep(0.0, 0.08, run) * (1.0 - smoothstep(len - 0.12, len, run));
  float head = smoothstep(len - 0.18, len, run) * (1.0 - smoothstep(len, len + 0.02, run));
  float ripple = 0.7 + 0.3 * sin(ang * 70.0 - uT * 25.0);
  vec3 c = mix(vec3(0.5, 0.12, 1.0), vec3(0.85, 0.55, 1.0), head);
  gl_FragColor = vec4(c * (body * ripple * 0.42 + head * 0.85) * uCharge, 1.0);
}`;
function orbCharge(v: View, e: Entity, dt: number): void {
  const lift = Math.max(0, -blowPhase(e, 450));
  const m = v.model;
  const ud = m.userData as { flow?: { mats: ShaderMaterial[]; skins: Mesh[]; t: { value: number }; charge: { value: number } } };
  if (!ud.flow) {
    if (!lift) return;
    const t = { value: 0 };
    const charge = { value: 0 };
    const mats: ShaderMaterial[] = [];
    const skins: Mesh[] = [];
    m.traverse((o) => {
      if (!/^spin_/.test(o.name)) return;
      o.traverse((r) => {
        if (!(r instanceof Mesh) || r.userData.flowSkin) return;
        r.geometry.computeBoundingBox();
        const box = r.geometry.boundingBox!;
        const size = box.getSize(new Vector3());
        // the ring's plane: its two widest extents; its axis the thinnest
        const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
        const order = [0, 1, 2].sort((i, j) => size.getComponent(j) - size.getComponent(i));
        const mat = new ShaderMaterial({
          uniforms: { uT: t, uCharge: charge, uC: { value: box.getCenter(new Vector3()) }, uA: { value: axes[order[0]] }, uB: { value: axes[order[1]] } },
          vertexShader: RING_FLOW_VS,
          fragmentShader: RING_FLOW_FS,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        });
        const skin = new Mesh(r.geometry, mat);
        skin.userData.noPick = skin.userData.flowSkin = true;
        skin.scale.setScalar(1.015);
        skin.renderOrder = 6;
        r.add(skin);
        mats.push(mat);
        skins.push(skin);
      });
    });
    ud.flow = { mats, skins, t, charge };
  }
  const f = ud.flow;
  f.charge.value = lift;
  f.t.value += dt * (0.6 + 2.6 * lift * lift); // the streams race round faster as the shot nears
  for (const s of f.skins) s.visible = lift > 0.01;
}

/** The Ankylosaure's club (the user 07/12, after « la vitesse de la queue doit s'accélérer jusqu'à l'impact », « La boule
 * devrait revenir immédiatement après avoir frappé. Sans amorti », then, of a body turned some other way: « la position de
 * départ n'est absolument pas celle de l'animation d'origine », and « l'animation d'impact a lieu au moment où la boule
 * touche l'unité visée. Dès que ce contact a lieu, la boule revient, puis l'ankylosaure revient en position initiale »).
 * The game's own gesture: facing its foe, the tail drawn back (its clip 0 to 0.2), then the body's turn of three-eighths
 * round (CLUB_TURN) sweeps the drawn-back club onto the foe; measured, the club is nearest the foe with the turn done and
 * the clip at 0.2. So the turn is the blow: faster and faster, it ends on the frame of the hit, the club on the foe. At
 * once the tail goes back to rest (0.2 to 0) at an even pace, the body still turned; then only the body turns back to
 * face its foe, at its usual pace (`TURN_SPEED`), to its pose before the blow. Timed to the frame (`tickAlpha`). */
const ANKY_COCK_MS = 600;
const ANKY_SWING_MS = 260;
const ANKY_BACK_MS = 320;
/** The body's turn back to its foe, at `TURN_SPEED`, after the club's way back. */
const ANKY_UNTURN_MS = 270;
function ankyTimes(e: Entity, cooldown: number): { left: number; since: number; cock: number } {
  const cycle = (ticks(cooldown) / TICK_RATE) * 1000;
  return {
    left: Math.max(0, ((e.cooldown - tickAlpha) / TICK_RATE) * 1000),
    since: ((ticks(cooldown) - e.cooldown + tickAlpha) / TICK_RATE) * 1000,
    cock: Math.max(1, Math.min(ANKY_COCK_MS, cycle - ANKY_SWING_MS - ANKY_BACK_MS - ANKY_UNTURN_MS)),
  };
}
/** Where in its clip (0..1) the tail is. */
/**
 * Ankylosaures whose coming blow, or the one just struck, had no wind-up: the game strikes at once when a fighter with
 * its cooldown run out comes in reach, with no time to draw the club back. That blow is played without a gesture, facing
 * its foe, only its impact seen (the user 07/12, after a half blow at the start: « B, rendu seul »). The sim lowers the
 * cooldown at the start of a tick and strikes later in it, so a cooldown of 0 is only ever seen before such a blow.
 */
const ANKY_COLD = new Set<number>();
function ankyColdSeen(e: Entity, cooldown: number): void {
  if (e.cooldown === 0) ANKY_COLD.add(e.id);
  else if (ankyTimes(e, cooldown).since >= ANKY_BACK_MS) ANKY_COLD.delete(e.id); // that blow's time is over: the next is drawn back
}
function ankyClip(e: Entity, cooldown: number): number {
  if (ANKY_COLD.has(e.id)) return 0;
  const { left, since, cock } = ankyTimes(e, cooldown);
  if (since >= 0 && since < ANKY_BACK_MS) return 0.2 * (1 - since / ANKY_BACK_MS); // going back, evenly
  if (left < ANKY_SWING_MS) return 0.2; // drawn back, swept round by the body's turn
  if (left < ANKY_SWING_MS + cock) return 0.2 * MathUtils.smoothstep(ANKY_SWING_MS + cock - left, 0, cock); // drawn back slowly
  return 0;
}
/** How far (0..1) of CLUB_TURN the body is turned: faster and faster into the hit, held while the club goes back.
 * Undefined otherwise: it then faces its foe, turning back at its usual pace. */
function ankyTurn(e: Entity, cooldown: number): number | undefined {
  const { left, since } = ankyTimes(e, cooldown);
  if (since >= 0 && since < ANKY_BACK_MS) return 1;
  if (left < ANKY_SWING_MS) return (1 - left / ANKY_SWING_MS) ** 2;
  return undefined;
}
/** The Ankylosaure's catapult (tools/meshy/ankylocatapulte.py): its arm at rest laid back over the tail, swung forward
 * faster and faster onto its stop as the rock leaves (the shot comes as the cooldown runs out, so the rock leaves the
 * cup there: muzzle), then let back down slowly. Just before, its driver throws himself back pulling the lever in his
 * right fist, which sets it off (the user 08/12: « que le chevalier tire une sorte de manette au moment où le trébuchet
 * se déclenche »); he lets it go as the arm comes back. */
const CATAPULT_SWING = 1.6; // radians, from laid back to its stop forward of upright
const CATAPULT_THROW_MS = 220;
const CATAPULT_BACK_MS = 900;
const LEVER_PULL_MS = 260; // the pull, ending as the arm starts
const LEVER_LEAN = -0.26; // radians the driver leans back by, as built (tools/meshy/ankylocatapulte.py LEAN)
const LEVER_TILT = -0.55; // radians the lever is pulled back by, towards him
const LEVER_HOLD_MS = 350;
const LEVER_LET_MS = 400;
const _lean = new Quaternion();
function catapultArm(v: View, e: Entity, lobbing: boolean): void {
  const ud = v.model.userData;
  const arm = once(ud, 'catapultArm', () => v.model.getObjectByName('catapulte_bras'));
  if (!arm) return;
  const driver = once(ud, 'catapultDriver', () => v.model.getObjectByName('cavalier'));
  const lever = once(ud, 'catapultLever', () => v.model.getObjectByName('cavalier_levier'));
  let k = 0;
  let pull = 0;
  if (lobbing && !ANKY_COLD.has(e.id)) {
    const { left, since } = ankyTimes(e, BALANCE.rules.upgrades.trebuchetCooldown);
    if (since >= 0 && since < CATAPULT_BACK_MS) {
      k = 1 - MathUtils.smoothstep(since, 0, CATAPULT_BACK_MS);
      pull = 1 - MathUtils.smoothstep(since, LEVER_HOLD_MS, LEVER_HOLD_MS + LEVER_LET_MS);
    } else {
      if (left < CATAPULT_THROW_MS) k = (1 - left / CATAPULT_THROW_MS) ** 2;
      pull = MathUtils.smoothstep(CATAPULT_THROW_MS + LEVER_PULL_MS - left, 0, LEVER_PULL_MS);
    }
  }
  arm.rotation.x = CATAPULT_SWING * k;
  // both hang from bones, so each keeps its rest turn: turned from it about x, the model's own
  tilt(driver, LEVER_LEAN * pull);
  tilt(lever, LEVER_TILT * pull); // further than his fist goes: seen from the game's height
}
/** The Plésiosaure's crossbow as it shoots (backlog 407, the user 23/12: « Il faudrait une animation de l'arbalète
 * correspondante », « que celle-ci se détende lors du tir »): kicked back along its own line, then eased home; its bow let
 * loose, then drawn back as it is wound again. How far of each (0..1). */
const BOW_KICK_MS = 70;
const BOW_HOME_MS = 700;
function crossbowKick(since: number): [kick: number, loose: number] {
  if (since < 0) return [0, 0];
  const go = (up: number, wait: number, home: number) => (since < up ? since / up : 1 - MathUtils.smoothstep(since, up + wait, up + wait + home));
  return [go(BOW_KICK_MS, 0, BOW_HOME_MS), go(BOW_LOOSE_MS, 150, BOW_REARM_MS - 150)];
}
const BOW_LOOSE_MS = 50;
const BOW_REARM_MS = 1000;
function tilt(o: Object3D | null, angle: number): void {
  if (!o) return;
  const rest = (o.userData.rest ??= o.quaternion.clone()) as Quaternion;
  o.quaternion.copy(rest).multiply(_lean.setFromAxisAngle(X_AXIS, angle));
}
const X_AXIS = new Vector3(1, 0, 0);

/** The Drone de combat's feet pulled in this much (legRig's gather): the reach for longer strides, 39 % fewer steps at the
 * same ground speed (the user, 28/12: « J'opte pour le -39 % »). */
const DRONE_GATHER = 0.2;
/** The Drone's eight legs (gait.ts scuttle): their feet pulled in this much as it walks, and how far its body, near the
 * ground already, sinks (world units): the longest strides its legs reach without meeting. */
const SPIDER_GATHER = 0.45, SPIDER_CROUCH = 0.02;
/** Seconds the Drone's legs take to go into its hull before it unfolds under a building. */
const TUCK_S = 0.5;

/** How far the world has gone past its last tick (0..1), set each frame by `sync`: blows timed to the frame. */
let tickAlpha = 0;

/** Track links running round their loop as the machine rolls: the bottom run still on the ground, the top one going
 * forward twice as fast as the body (tools/meshy/scarabparts.py). */
function rollTracks(v: View): void {
  const tracks = once(v.model.userData, 'tracks', (): { loop: number[]; links: Object3D[][] } | null => {
    const holder = v.model.getObjectByName('ztracks');
    const loop = holder?.userData.zloop as number[] | undefined;
    if (!holder || !loop) return null;
    const links: Object3D[][] = [[], []];
    holder.traverse((o) => {
      const m = /^ztread_(\d)_(\d+)$/.exec(o.name);
      if (m) links[Number(m[1])][Number(m[2])] = o;
    });
    return { loop, links };
  });
  if (tracks) {
    const [fy, by, az, r, ox] = tracks.loop;
    const run = by - fy;
    const perim = 2 * run + 2 * Math.PI * r;
    const g: { x: number; z: number; d: number; laid?: boolean } = (v.model.userData.treadAt ??= { x: NaN, z: NaN, d: 0 });
    const { x, z } = v.root.position;
    const step = Number.isNaN(g.x) ? 0 : Math.hypot(x - g.x, z - g.z);
    if (step < 1) g.d += step / ((v.model.children[0]?.scale.x || 1) * (v.root.scale.x || 1));
    g.x = x;
    g.z = z;
    if (step === 0 && g.laid) return; // stopped: its links where they were
    g.laid = true;
    for (const [side, list] of tracks.links.entries()) {
      list.forEach((o, i) => {
        let s = (((i / list.length) * perim + g.d) % perim + perim) % perim;
        let py: number;
        let pz: number;
        let a: number;
        if (s < run) [py, pz, a] = [fy + s, az - r, 0];
        else if ((s -= run) < Math.PI * r) [py, pz, a] = [by + r * Math.sin(s / r), az - r * Math.cos(s / r), s / r];
        else if ((s -= Math.PI * r) < run) [py, pz, a] = [by - s, az + r, Math.PI];
        else {
          s -= run;
          [py, pz, a] = [fy - r * Math.sin(s / r), az + r * Math.cos(s / r), Math.PI + s / r];
        }
        o.position.set(side ? ox : -ox, pz, -py);
        o.rotation.x = a;
      });
    }
  }
}

/** A Drone brought a frame closer to `to`, at its own speed, braking at the end: it turns on the spot to
 * face it, never slides sideways. Whether it stands there. */
export function rollTo(v: View, to: Vector3, y: number, dt: number): boolean {
  const p = v.root.position;
  const [dx, dz] = [to.x - p.x, to.z - p.z];
  const left = Math.hypot(dx, dz);
  if (left < 0.02) return true;
  const at = Math.atan2(dx, dz);
  v.heading = v.model.rotation.y = turnToward(v.heading, at, dt * TURN_SPEED);
  const pace = (DEFS[v.type] as UnitDef).speed * GAME_SPEED * Math.max(0, Math.cos(at - v.heading)) * Math.min(1, 0.15 + left / 0.5);
  const k = Math.min(1, (pace * dt) / left);
  p.set(p.x + dx * k, y, p.z + dz * k);
  return false;
}

/** Half the width of the floor a Drone unfolds under a building: the building's own, within its footprint. */
function baseHalf(building: Object3D | undefined, size: number): number {
  const box = building && new Box3().setFromObject(building).getSize(new Vector3());
  return Math.min(size * 0.47, box ? (Math.min(box.x, box.z) / 2) * 0.95 : Infinity);
}

/** The Serf's piqueur as he walks and stands (the user, 28/12: « Il doit le porter droit comme actuellement, mais pas par le haut, par
 * le milieu, et plus proche du corps »): his right hand round the middle of its barrel (`at`, from the top of his spine: to
 * his left, up, ahead; `on`, how far along it; `off`, how much wider than the handle it is there), the way its point goes,
 * and to which side of it his wrist and his elbow stand. */
const TOOL_CARRY = { at: [-0.25, -0.22, 0.165], on: 0.13, off: 0.07, way: [0, -1, 0.06], side: [-0.6, 0, -0.8], elbow: [-1, -0.1, -0.3] };
/** How far each bone of his back stoops as he carries it, from his waist up (radians; the user, 29/12: « Plus voûté »): he
 * leans 15° more from hips to neck, his back rounded, his neck forward and his head held up. */
const STOOP: [string, number][] = [['Spine02', 0.14], ['Spine01', 0.24], ['Spine', 0.3], ['neck', 0.2], ['Head', -0.4]];
/** Where the fists close along the piqueur's axis, in its own units (tools/meshy/poigne.mjs HAND). */
const HANDLE = -0.27;

/** The arm and the piqueur back as they were before carryTool. */
function letCarry(m: Object3D): void {
  const { toolArms, toolRest, toolRig } = m.userData as { toolArms?: [Object3D, Quaternion][]; toolRest?: [Vector3, Quaternion]; toolRig?: { tool: Object3D } };
  for (const [bone, q] of toolArms ?? []) bone.quaternion.copy(q);
  if (toolRest) toolRig!.tool.position.copy(toolRest[0]), toolRig!.tool.quaternion.copy(toolRest[1]);
  m.userData.toolArms = m.userData.toolRest = undefined;
}

/** Seconds the piqueur takes from the ground to his side, and back. */
const TOOL_SHIFT = 0.6;
/** The piqueur seen from the model, how far his hand has slid from its handle to its barrel, and how far he stoops (0 to 1). */
interface ToolPose { at: Vector3; turn: Quaternion; slid: number; stoop: number }

/** The piqueur carried as TOOL_CARRY says over the clip's own arm, walking or standing (`still`: a hair closer, his chest is
 * not turned by the walk). As he starts or stops drilling or striking, it glides from where it was last seen, never from
 * the clips' own cross-fade, which swings it about. */
function carryTool(v: View, carried: boolean, still: boolean, dt: number): void {
  const m = v.model;
  const state = (m.userData.carry ??= { carried, age: TOOL_SHIFT }) as { carried: boolean; age: number; from?: ToolPose; last?: ToolPose };
  if (state.carried === carried && !carried && state.age >= TOOL_SHIFT) return; // the clip's own
  const rig = once(m.userData, 'toolRig', () => {
    const arm = ['RightArm', 'RightForeArm', 'RightHand'].map((n) => m.getObjectByName(n)!);
    const tool = m.getObjectByName('held');
    const spine = m.getObjectByName('Spine');
    const back = STOOP.map(([n]) => m.getObjectByName(n)!);
    return tool && spine && arm.every(Boolean) && back.every(Boolean) ? { arm, tool, spine, back } : null;
  });
  if (!rig) return;
  const { tool } = rig;
  const [upper, fore, hand] = rig.arm;
  m.updateWorldMatrix(true, true);
  const turn = m.getWorldQuaternion(new Quaternion());
  const under = (o: Object3D) => o.parent!.getWorldQuaternion(new Quaternion()).invert();
  const turnWorld = (b: Object3D, q: Quaternion) => {
    const p = b.parent!.getWorldQuaternion(new Quaternion());
    b.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p));
    b.updateWorldMatrix(false, true);
  };
  const how = TOOL_CARRY;
  const dir = (a: number[]) => new Vector3(...a).applyQuaternion(turn);
  const size = tool.getWorldScale(new Vector3()).z;
  // The hand as the tool sees it in the fist, on its handle.
  const back = tool.matrixWorld.clone().invert().multiply(hand.matrixWorld);
  const wrist = new Vector3().setFromMatrixPosition(back);
  const out = new Vector3(wrist.x, wrist.y, 0).normalize();
  // As the clip has it.
  const pose: ToolPose = { at: m.worldToLocal(tool.getWorldPosition(new Vector3())), turn: turn.clone().invert().multiply(tool.getWorldQuaternion(new Quaternion())), slid: 0, stoop: 0 };
  if (state.carried !== carried) Object.assign(state, { carried, age: 0, from: state.last ?? { at: pose.at.clone(), turn: pose.turn.clone(), slid: 0, stoop: 0 } });
  state.age += dt;
  const k = state.from ? smoothstep(state.age / TOOL_SHIFT) : 1;
  pose.stoop = MathUtils.lerp(state.from?.stoop ?? 0, carried ? 1 : 0, k);
  m.userData.toolArms = [...rig.back, ...rig.arm].map((b): [Object3D, Quaternion] => [b, b.quaternion.clone()]);
  rig.back.forEach((b, i) => turnWorld(b, new Quaternion().setFromAxisAngle(dir([1, 0, 0]), STOOP[i][1] * pose.stoop)));
  if (carried) {
    const grip = dir([how.at[0] + (still ? 0.01 : 0), how.at[1], how.at[2]]).add(rig.spine.getWorldPosition(new Vector3()));
    const q = turn.clone().multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...how.way).normalize()));
    const side = dir(how.side).applyQuaternion(q.clone().invert());
    q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.atan2(side.y, side.x) - Math.atan2(wrist.y, wrist.x)));
    m.worldToLocal(pose.at.copy(grip.addScaledVector(dir(how.way).normalize(), -how.on * size)));
    pose.turn.copy(turn).invert().multiply(q);
    pose.slid = 1;
  }
  if (k < 1) {
    const from = state.from!;
    pose.at.copy(from.at.clone().lerp(pose.at, k));
    pose.turn.copy(from.turn.clone().slerp(pose.turn, k));
    // Taken by its middle before it is up, not carried by its handle.
    pose.slid = from.slid + (pose.slid - from.slid) * smoothstep((state.age / TOOL_SHIFT) * (carried ? 1.6 : 1));
  }
  state.last = carried || k < 1 ? pose : undefined;
  m.userData.toolRest = [tool.position.clone(), tool.quaternion.clone()];
  // His hand never lets go of it: slid along from the handle to the barrel and out from it, the arm bent to follow.
  const q = turn.clone().multiply(pose.turn), at = m.localToWorld(pose.at.clone());
  wrist.addScaledVector(out, how.off * pose.slid).z += (how.on - HANDLE) * pose.slid;
  const elbow = fore.getWorldPosition(new Vector3()).sub(upper.getWorldPosition(new Vector3()).lerp(hand.getWorldPosition(new Vector3()), 0.5)).normalize();
  twoBone(upper, fore, hand, wrist.multiplyScalar(size).applyQuaternion(q).add(at), elbow.lerp(dir(how.elbow).normalize(), pose.slid), turnWorld);
  hand.quaternion.copy(under(hand).multiply(q).multiply(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(back))));
  hand.updateWorldMatrix(false, true);
  tool.position.copy(tool.parent!.worldToLocal(at));
  tool.quaternion.copy(under(tool).multiply(q));
}

/** Fighters striking with their tool in both hands (the user 07/12: « un geste de frappe avec son outil, synchronisé
 * avec l'étincelle »): the Serf and the Cadavre réanimé, who wears its look. */
const TOOL_BLOWS = new Set(['serf', 'cadavre']);
/** The tool drawn back low as the hit nears, then swung up from below into the foe as it lands (the effects' knock and
 * sparks then), the chest thrown after it; over whatever clip plays. */
function toolBlow(v: View, e: Entity): void {
  const k = blowPhase(e);
  const m = v.model;
  const [ra, rf, sp] = (m.userData.blowBones ??= ['RightArm', 'RightForeArm', 'Spine02'].map((n) => m.getObjectByName(n) ?? undefined)) as (Object3D | undefined)[];
  const lift = Math.max(0, -k);
  const hit = Math.max(0, k);
  // From below, out of the rest pose (the user 07/12: « la frappe doit venir du bas, de sa position de repos »): the
  // tool drawn back low behind the hip, then swung forward and up into the foe as the hit lands. The arm holding it only,
  // the right (models.ts arm): the left one stays as at rest (the user 07/12: « Il ne faut pas qu'il lève sa main
  // gauche, seulement la main avec son outil »).
  swingBone(m, ra, SIDE, 0.55 * lift - 1.35 * hit);
  swingBone(m, rf, SIDE, -0.25 * lift - 0.35 * hit);
  swingBone(m, sp, SIDE, -0.12 * lift + 0.3 * hit);
}

/** Apollon's turn to shoot (rad), from his idle's facing: side on, his bow shoulder to his foe. */
const SHOT_TURN = Math.PI / 2;
/** How far his chest turns as he draws (rad): to his foe at the string, side on at full draw; his legs stay halfway. */
const SHOT_OPEN = Math.PI / 2;
/** The share of that turn his head takes back, to keep his foe in sight. */
const SHOT_HEAD = 0.5;
/** Apollon B bows over a foe this far below level (rad, from his jaw to its middle) and closer: at most SHOT_BOW (rad).
 * Measured on the bench: 0.94 at 2.2 tiles (no bow), 1.14 at his feet (all of it). */
const SHOT_CLOSE = 1.0;
const SHOT_BOW = 0.18;
/** His string hand, seconds after an arrow: flung back by (SHOT_LOOSE back from his chin), at the string by the bow
 * (SHOT_NOCK of the way from his chin to his bow, his chest to his foe), drawn to his chin, where it holds until the next. */
const SHOT_DRAW = [0.1, 0.45, 0.95];
const SHOT_NOCK = 0.8;
/** How far the string runs before his chest and face (world units, across the arrow): 0.3 put his string hand in his
 * chin (the user, 08/12, on v6: "elle tend à entrer encore dans le menton"). */
const SHOT_CLEAR = 0.38;
/** At full draw his string hand this far further back along the arrow, past his chin (the user, 08/12: "reculer encore un
 * peu la main pour tendre plus la corde"). */
const SHOT_BACK = 0.12;
/** His arrow: how far its tip stands past his bow (world, he stands 3.5 high). */
const ARROW_PAST = 0.4;
const SHOT_LOOSE = 0.25;

/** The rotation taking x, y, z to up, aim and their cross. */
function basis(up: Vector3, aim: Vector3): Quaternion {
  const m = new Matrix4().makeBasis(up.clone().normalize(), aim.clone().normalize(), up.clone().cross(aim).normalize());
  return new Quaternion().setFromRotationMatrix(m);
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** An arm's hand to a point (world), its elbow toward pole: each bone turned in the world by turn. */
function twoBone(arm: Object3D, fore: Object3D, hand: Object3D, target: Vector3, pole: Vector3, turn: (b: Object3D, q: Quaternion) => void): void {
  const s = arm.getWorldPosition(new Vector3()), el = fore.getWorldPosition(new Vector3()), h = hand.getWorldPosition(new Vector3());
  const a = s.distanceTo(el), b = el.distanceTo(h);
  const to = target.clone().sub(s);
  const d = Math.min(Math.max(to.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
  const dir = to.normalize();
  const x = (a * a - b * b + d * d) / (2 * d);
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = s.clone().addScaledVector(dir, x).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - x * x)));
  turn(arm, new Quaternion().setFromUnitVectors(el.sub(s).normalize(), elbow.clone().sub(s).normalize()));
  const e2 = fore.getWorldPosition(new Vector3()), h2 = hand.getWorldPosition(new Vector3());
  turn(fore, new Quaternion().setFromUnitVectors(h2.sub(e2).normalize(), s.addScaledVector(dir, d).sub(e2).normalize()));
}

/** Apollon's bow (model frame at rest): its nocks (16/12, tools/meshy/apollonb*.py), in his right fist, drawn by his left
 * hand to the left corner of his mouth. */
const BOW_NOCKS: [number, number, number][] = [[-0.49, 3.19, 0.24], [-0.49, 0.93, 0.24]];
/** His string hand drawn to his jaw (at 3.12, by his eyes, it rose over his shoulder: the vigie, 16/12). */
const BOW_ANCHOR: [number, number, number] = [0.05, 2.9, 0.12];
const BOW_GOLD = new MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb347, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
// The nocked arrow as bright as the one in flight (the user 08/12): its white-gold core unlit, an additive gold halo
// round it, the colours of its streak (effects.ts 'apollon').
const ARROW_CORE = new MeshBasicMaterial({ color: 0xfff4d0 });
const ARROW_HALO = new MeshBasicMaterial({ color: 0xffe070, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false });
const ARROW_HALO_WIDTH = 2.6;

/**
 * Apollon's string and arrow, made once per view, in his skinned mesh's frame (the rig's): `on` a rest point carried by
 * a bone where it is now, `world` that point in the world, `string` the string through its three points, `arrow` the
 * arrow from its nock to its tip, or none.
 */
function bowParts(v: View) {
  const ud = v.model.userData;
  if (ud.bowParts !== undefined) return ud.bowParts as ReturnType<typeof makeBowParts> | null;
  let skin: SkinnedMesh | undefined;
  v.model.traverse((o) => void (!skin && o instanceof SkinnedMesh && (skin = o)));
  return (ud.bowParts = skin ? makeBowParts(skin) : null);
}
function makeBowParts(skin: SkinnedMesh) {
  skin.updateWorldMatrix(true, false);
  const rod = (r: number, mat: Material = BOW_GOLD) => {
    const m = new Mesh(new CylinderGeometry(r, r, 1, 5), mat);
    m.frustumCulled = false;
    skin.add(m);
    return m;
  };
  const span = (m: Mesh, a: Vector3, b: Vector3) => {
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(Y_AXIS, b.clone().sub(a).normalize());
    const r = m === halo ? ARROW_HALO_WIDTH : 1;
    m.scale.set(r, a.distanceTo(b), r);
  };
  const strings: Mesh[] = [];
  strings.push(rod(0.009), rod(0.009));
  const shaft = rod(0.022, ARROW_CORE);
  const halo = rod(0.022, ARROW_HALO);
  const head = new Mesh(new ConeGeometry(0.05, 0.16, 5), ARROW_CORE);
  skin.add(head);
  return {
    on(bone: Object3D, p: [number, number, number] | Vector3) {
      const i = skin.skeleton.bones.indexOf(bone as never);
      const q = p instanceof Vector3 ? p.clone() : new Vector3(...p);
      return i < 0 ? q : q.applyMatrix4(skin.skeleton.boneInverses[i]).applyMatrix4(bone.matrixWorld);
    },
    world(p: Vector3) {
      skin.updateWorldMatrix(true, false);
      return skin.localToWorld(p.clone());
    },
    local(p: Vector3) {
      skin.updateWorldMatrix(true, false);
      return skin.worldToLocal(p.clone());
    },
    string(top: Vector3, mid: Vector3 | undefined, bottom: Vector3) {
      const m = mid ?? top.clone().lerp(bottom, 0.5);
      span(strings[0], top, m);
      span(strings[1], m, bottom);
    },
    /** From its nock to its tip (skin frame). */
    arrow(nock?: Vector3, tip?: Vector3) {
      shaft.visible = halo.visible = head.visible = !!(nock && tip);
      if (!nock || !tip) return;
      span(shaft, nock, tip);
      span(halo, nock, tip);
      head.position.copy(tip);
      head.quaternion.setFromUnitVectors(Y_AXIS, tip.clone().sub(nock).normalize());
    },
  };
}

/**
 * An arm of two bones (shoulder, elbow; godrig elbows) set so its palm is at `target` (model frame), the elbow bent
 * towards `pole`; `w` of the way from where the walk left it. s0, e0, h0: shoulder, elbow and palm at rest.
 */
function reachArm(arm: Object3D, fore: Object3D, s0: Vector3, e0: Vector3, h0: Vector3, target: Vector3, pole: Vector3, w: number): void {
  if (w <= 0) return;
  const l1 = s0.distanceTo(e0);
  const l2 = e0.distanceTo(h0);
  const s = arm.getWorldPosition(new Vector3());
  const d = target.clone().sub(s);
  const dist = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, d.length()));
  d.normalize();
  const side = pole.clone().sub(d.clone().multiplyScalar(pole.dot(d))).normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const e = s.clone().add(d.clone().multiplyScalar(a)).add(side.clone().multiplyScalar(Math.sqrt(Math.max(0, l1 * l1 - a * a))));
  const h = s.clone().add(d.clone().multiplyScalar(dist));
  // The upper arm: its line to the elbow, turned about it so the forearm folds away from the pole (at rest it folds ahead).
  const frame = (u: Vector3, f: Vector3) => {
    const x = u.clone().normalize();
    const y = f.clone().sub(x.clone().multiplyScalar(f.dot(x))).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
  };
  const upper = frame(e.clone().sub(s), side.clone().negate()).multiply(frame(e0.clone().sub(s0), new Vector3(0, 0, 1)).invert());
  const parent = arm.parent!.getWorldQuaternion(new Quaternion());
  arm.quaternion.slerp(parent.clone().invert().multiply(upper), w);
  arm.updateMatrixWorld(true);
  const now = arm.getWorldQuaternion(new Quaternion());
  const rest = h0.clone().sub(e0).normalize().applyQuaternion(now);
  const lower = new Quaternion().setFromUnitVectors(rest, h.clone().sub(e).normalize()).multiply(now);
  fore.quaternion.slerp(now.invert().multiply(lower), w);
  fore.updateMatrixWorld(true);
}

/** A body's surface laid on a sphere (fusion into a Golem, units.ts fuseStep / formStep): its centre (world), radius, how
 * much of the body's own shape shows (0: a ball, 1: itself) and its opacity. */
type Ball = { c: { value: Vector3 }; r: { value: number }; k: { value: number }; a: { value: number }; cr?: { value: number } };

/** Gives `model` its own copies of its materials, their vertices laid on the ball `b` as much as b.k leaves them, a little
 * lumpy; its shaders of their own hidden meanwhile, its shadows off. Returns the originals, for unball. */
function ballOf(model: Object3D, b: Ball): [Mesh, Material | Material[]][] {
  const saved: [Mesh, Material | Material[]][] = [];
  const lay = (m: Material) => {
    const c = Object.assign(owned(m.clone()), { transparent: true });
    const prev = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    const base = m.opacity;
    c.onBeforeCompile = (sh, r) => {
      prev.call(c, sh, r);
      Object.assign(sh.uniforms, { uBallC: b.c, uBallR: b.r, uBallK: b.k, uBallA: b.a, uBallCr: b.cr ?? NO_CRACK });
      sh.vertexShader = `uniform vec3 uBallC;\nuniform float uBallR;\nuniform float uBallK;\nvarying vec3 vBallD;\n${sh.vertexShader}`
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  { vec3 bc = (inverse(modelMatrix) * vec4(uBallC, 1.0)).xyz; objectNormal = normalize(mix(normalize(position - bc + vec3(0.0, 1e-4, 0.0)), objectNormal, uBallK)); }`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
  { vec3 bw = (modelMatrix * vec4(transformed, 1.0)).xyz; vec3 bd = normalize(bw - uBallC + vec3(0.0, 1e-4, 0.0));
    // a little of how far out it was kept: its outer surfaces stay outside its inner ones (no parts fighting on one sphere)
    float bn = (0.86 + 0.14 * clamp(length(bw - uBallC) / (uBallR * 1.3), 0.0, 1.6)) * (1.0 + 0.05 * sin(bd.x * 7.0 + bd.y * 5.0) * sin(bd.z * 6.0 - bd.y * 4.0));
    vBallD = bd;
    transformed = (inverse(modelMatrix) * vec4(mix(uBallC + bd * uBallR * bn, bw, uBallK), 1.0)).xyz; }`);
      // cracks spreading over the ball before it breaks into stones (formStep): dark jagged lines, from one side
      sh.fragmentShader = `uniform float uBallA;\nuniform float uBallCr;\nvarying vec3 vBallD;\n${sh.fragmentShader}`.replace('#include <dithering_fragment>', `#include <dithering_fragment>
  if (uBallCr > 0.0) {
    vec3 q = vBallD * 3.0;
    float l = min(abs(sin(q.x * 2.3 + sin(q.y * 3.1) * 1.4) * cos(q.z * 1.7 + sin(q.x * 2.9))), abs(sin(q.y * 2.9 + sin(q.z * 2.2) * 1.6)));
    float reach = 1.0 - smoothstep(uBallCr * 2.4 - 0.4, uBallCr * 2.4, vBallD.x + 1.0);
    float crk = reach * (1.0 - smoothstep(0.03, 0.03 + 0.07 * uBallCr, l));
    gl_FragColor.rgb *= 1.0 - 0.85 * crk;
    // light from inside showing in the cracks' hearts
    gl_FragColor.rgb += vec3(0.45, 1.0, 0.5) * 1.6 * reach * uBallCr * (1.0 - smoothstep(0.0, 0.025 + 0.03 * uBallCr, l));
  }
  gl_FragColor.a *= uBallA;`);
    };
    c.customProgramCacheKey = () => `${key}|ball`;
    c.opacity = base;
    return c;
  };
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if ([mesh.material].flat().some((m) => (m as ShaderMaterial).isShaderMaterial)) return void (mesh.visible = false);
    saved.push([mesh, mesh.material]);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(lay) : lay(mesh.material);
    mesh.userData.ballShadow = mesh.castShadow;
    mesh.castShadow = false;
    mesh.userData.noAo = true;
  });
  return saved;
}


/** A bone of a view's rig by name, looked for once (found or not): getObjectByName walked the whole model every frame. */
function boneOf(v: View, name: string): Object3D | undefined {
  const bones = (v.bones ??= new Map());
  let b = bones.get(name);
  if (b === undefined) bones.set(name, (b = v.model.getObjectByName(name) ?? null));
  return b ?? undefined;
}
