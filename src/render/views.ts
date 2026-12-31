import type { BakedBones } from './bakedbones';
import type { Climb } from './cliffclimb';
import type { Reshape } from './reshape';
import type { ZMorph } from './zmorph';
import type { Rig } from './godrig';
import type { Serpent } from './serpent';
import {
  Quaternion, SpriteMaterial, AdditiveBlending, CustomBlending, Plane, Color, LineBasicMaterial, LineSegments, Vector3, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, AnimationMixer, type AnimationAction,
  ShaderMaterial, type Material, PointsMaterial, Box3, SkinnedMesh, type InstancedMesh,
} from 'three';
import { owned, veinTime } from './models';
import { HOLO_SLIDE } from './isfx';
import type { InsectLeg } from './gait';
import type { Materialising } from './materialise';
import type { Growing } from './grow';
import type { Dive } from './rootdive';
import type { Swelling } from './swell';
import type { Cocoon } from './cocoon';
import type { Uplink } from './uplink';
import type { ZShell } from './zshell';
import type { Scaffold } from './scaffold';
import type { World } from '../sim/world';

/** One of a Kit Réparateur's arms (render/units.ts kitStep): its joints from the base out, all bending to lead its tip
 * (a torch's or the gripper's) to its spots in turn (a point on a part of the socle: `on`'s own frame), held there
 * `holds` s; when it starts after the others; its tip at rest (in the kit `rest`'s frame); the socle's body; the kit's
 * scale; whether it welds now and the way its sparks fly out (world). */
export type KitArm = {
  joints: Object3D[]; tip: Object3D; torch: boolean; start: number; spots: { on: Object3D; at: Vector3 }[]; holds: number[];
  rest: Object3D; restTip: Vector3; body: Object3D; scale: number; welding: boolean; normal: Vector3;
  fold: boolean; still: Quaternion[];
};

/** Invisible units are drawn see-through (only their owner, or a detecting enemy, sees them at all). */
export function ghost(body: Object3D, skin = false): void {
  body.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const from = o.material as Material, m = owned(from.clone());
    // a clone drops its source's shader hooks: kept on request, the copy wears its owner's colour (the Mine chimique's crown)
    if (skin) { m.onBeforeCompile = from.onBeforeCompile; m.customProgramCacheKey = from.customProgramCacheKey; }
    m.transparent = true;
    m.opacity = 0.3;
    m.depthWrite = false;
    o.material = m;
    o.castShadow = false;
  });
}

/** The Accumulateur's moving parts (tools/blender/z_armes.py fuseau): its ribs turning about its thread of light, its claws
 * each on its hinge, the charge between them. */
export type Spindle = { ribs: Object3D; claws: { hinge: Object3D; across: Vector3 }[]; charge: Object3D; thread: MeshStandardMaterial; speed: number };
/** Each Accumulateur's last cast: when, where (tiles), and how long it holds its beam (s) once it leaves. */
export const SPINDLE_CASTS = new Map<number, { at: number; x: number; y: number; z: number; hold: number }>();
/** How long it draws its charge in before the shot leaves (s). */
export const SPINDLE_CHARGE = 0.35;
/** How fast a Lance-flammes already firing swings, its jet with its gun, after the foe it burns (1/s). */
export const FLAME_SWING = 10;
export interface View {
  /** A Dieux model's made-up skeleton (render/godrig.ts): walks, floats, flies or slithers. */
  rig?: Rig;
  /** The uprooted Branche's bones, moved by its movements as made in Blender (render/bakedbones.ts). */
  baked?: BakedBones;
  /** Jörmungand's living serpent, drawn in place of its model (render/serpent.ts). */
  serpent?: Serpent;
  /** Where a drifting body (RigSpec.inertia) is and how fast it goes, in the world (render only). */
  drift?: { x: number; z: number; vx: number; vz: number; px: number; pz: number };
  /** Animation time not yet played while the view was off screen (s), caught up when it comes back. */
  idle?: number;
  /** Time skipped while its skeleton waits a frame in a crowd (EntityRenderer.halfAt), given back on its next. */
  lag?: number;
  /** Entity type it was built for: a building turned into another gets a new view. */
  type: string;
  /** A Minotaure drawn as its Roi (board C, the user 07/12): a new view when the research makes it one. */
  roi?: boolean;
  /** Z socle: the tier it is drawn at (each one a little larger). */
  tier?: number;
  /** Player whose colours it wears: a machine taken by a Canon IEM gets a new view. */
  owner: number;
  /** Hit flash: hit points (and shield) last seen, and while flashing, the materials to put back. */
  hp?: number;
  flash?: { left: number; saved: [Mesh, Material | Material[]][] };
  /** Seconds before its hit flash, when it waits for the Laser lourd's blade (units.ts FLASH_LATER). */
  flashIn?: number;
  /** A Jeune Drake in its Mutation cocoon (render/cocoon.ts), and its own scale to put back. */
  cocoon?: { egg: Cocoon; scale: number; y: number; mid: number; t: number };
  /** A Z socle evolving in its steel egg (render/zshell.ts), the evolution's length (ticks) when it began, and
   * whether it opens on the next tier's unit already, that tier not reached yet. */
  zshell?: { shell: ZShell; total: number; ahead?: boolean };
  /** A Portail linked to another: its glass rippling and its tube of energy up to a satellite (render/uplink.ts). */
  uplink?: Uplink;
  /** Raised by Isis's Résurrection: getting up off its side since `at` (performance.now ms), and which side it lay on. */
  rise?: { at: number; side: number };
  /** A Sphinx in Forme de statue: a grey stone skin over it, climbing from its paws (see setStone). */
  stone?: { skins: Mesh[]; level: { value: number }; k: number; lo: number; hi: number };
  /** A green glow over its whole body, its silhouette lit (setAura): a Transfusion reaching it. */
  aura?: { skins: Mesh[]; k: { value: number } };
  /** A Z socle under its invisibility kit: drawn see-through; its own materials, to put back. */
  cloak?: [Mesh, Material | Material[]][];
  /** The Béhémoth under its Déphasage: drawn as two glitching holograms (see setPhaseHolo); its own materials, to put back. */
  holo?: PhaseHolo;
  /** An enemy building out of sight: drawn grey, frozen as last seen; its own materials, to put back. */
  ghost?: [Mesh, Material | Material[]][];
  /** Its lights and glows, hidden while a ghost. */
  dimmed?: Object3D[];
  /** A Relais de canon orbital's beam to the sky (unitfx gridStep), beside its model: dark on its ruin and its ghost. */
  gridBeam?: Object3D;
  /** Z walkers: where the gait was last stepped, its phase, and the ground covered by one cycle; with knees, the
   * ground speed (tiles a second, smoothed) and the stride it sets. */
  gait?: { x: number; z: number; phase: number; cycle: number; hip: number; crouch: number; speed: number; stride: number; /** Its longest stride, if capped (gait.ts strideApart). */ far?: number;
    /** On eight legs (gait.ts scuttle): its heading then, how far out its feet turn round it, and how much of the ground
     * they cover is its turning (-1 to 1, smoothed). */
    turn?: { yaw: number; r: number; share: number } };
  /** Z socle: the weapon module mounted on its back (see weaponModule), and the module's name. */
  /** `sawR`: the Déchiqueteur's blade radius, world units. `pivot`: a building's ring carrying its Déchiqueteur, turned to `aim` (world x, z), its last foe. `twin`: the second of a pair of `mod` (a flyer's racks), its muzzle at the same `tip`. */
  /** A Z socle's Kits Détection and Réparateur as drawn (render/units.ts mountKits): their KIT bits, their models,
   * the radar's turning node, the Réparateur's arms and the time it has been at work. */
  kits?: { bits: number; o: Object3D[]; radar?: Object3D; arms?: KitArm[]; clock: number };
  /** `fixed`: what comes with it but does not turn (its turret's collar, the Lance-flammes' cans on a back). */
  weapon?: { name: string; o: Object3D; fixed?: Object3D; spindle?: Spindle; arm?: Object3D; saw?: Object3D; reach?: number; mod?: Object3D; twin?: Object3D; tip?: Vector3; sawR?: number; spin?: number; pivot?: Object3D; rings?: MeshStandardMaterial[]; bolts?: Object3D[] };
  /** A rigged character's hand tool and the hand holding it; `bit` (world), the tool's point while it drills, where its sparks fly. */
  held?: { tool: Object3D; right: Object3D; moved: boolean; bit?: Vector3 } | null;
  /** Bones looked up by name once (units.ts boneOf), found or not: a rig gains none later. */
  bones?: Map<string, Object3D | null>;
  /** The Kit Patte's claw arm bolted on the model, while it has it (units.ts). */
  claw?: Object3D;
  /** A two-handed gunner's aim pose for its spine and arms (render/units.ts aimArms), laid over its walk. */
  aimPose?: [Object3D, Quaternion][];
  /** The Phalange's head and the bones above it (its hips the `hips`th), its look ahead in its model's space;
   * its chest's bearing there, the one it had as it set off or stopped, `t` s ago (lookAhead). */
  look?: { head: Object3D; above: Object3D[]; ahead: Quaternion; hips: number; chest: Quaternion; from: Quaternion; moving: boolean; t: number };
  /** Toward its foe (yaw, as `heading`) while one is within reach, for a gunner's barrel. */
  aimAt?: number;
  /** Where that foe is (world, as a shot aims at it), for a lobbing gun's raised barrel. */
  aimTo?: Vector3;
  /** Since when (performance clock, s) a character with a rest clip has stood still (render/units.ts). */
  stillSince?: number;
  /** The Allosaure's Festin under way: seconds since it began (render/units.ts feast). */
  feast?: number;
  /** The Alchimiste's throwing gesture for a spell's vial: when it began (s) and at what (sim coordinates). */
  throwAt?: number;
  throwTo?: [number, number];
  /** Its LCD skeleton showing as the kit takes hold: lines per part, revealed one after the other. */
  skel?: { age: number; parts: { line: import('three').LineSegments; n: number; at: number }[]; mat: import('three').LineBasicMaterial };
  /** A two-handed gunner's left arm, for its IK onto the gun's front grip (render/units.ts leftGrip). */
  leftArm?: { arm: Object3D; fore: Object3D; hand: Object3D };
  /** A gunner's arms and the nodes in his closed hands, laid on his gun's two grips (render/units.ts holdFists), and those
   * arms' turns as the clip had them; null: none. */
  fists?: (Record<'r' | 'l', { arm: Object3D; fore: Object3D; hand: Object3D; grip: Object3D }> & { /** The bones of its stance to fire (units.ts STANCE). */ stance: [Object3D, 'up' | 'side', number, number][]; fire: number; /** What is left (1 to 0) of the kick of a shot that waited for the barrel. */ kick: number; clip: { bone: Object3D; q: Quaternion }[] }) | null;
  /** Z flyers' lift fans (zrotor_<k>), spinning on their own axes; `spin` is their current rate, rad/s. */
  rotors?: { list: Object3D[]; spin: number };
  /** The Barge's two belly doors (zhatch_0, zhatch_1): how far open (0 to 1), the load it last held, how long yet they
   * stay open (s), how long they have stood wide open (s), whether for a unit let out, and the lamplight under it. */
  belly?: { doors: Object3D[]; open: number; load: number; hold: number; lit: number; out: boolean; shaft?: Mesh };
  /** Let out of a Barge: how far off its place the hold's light was, since when its body is drawn (s), and how far off it is now. */
  slip?: { x: number; z: number; t: number; at: [number, number]; y?: number };
  /** The transport or shelter it was last in (its id), until it is out; and, let out of a Barge, what it was as it was set
   * down, while it waits for the hold's light to be drawn (units.ts lettingOut). */
  aboard?: number;
  out?: { from: number; t: number; x: number; y: number; hp: number; cooldown: number };
  /** The radius of the foe it fights (world units), to keep a saurian's head out of it. */
  foeRadius?: number;
  /** The shell of a Baliste's Tir d'obus énergétique, from its order to its second wave (effects.ts obusFacing). */
  obus?: World['shells'][number];
  /** Ms until its foe is within its reach (units.ts msToReach), for a fighter that raises its arm on the way (Strike.ready). */
  nearing?: number;
  /** A hauled cart (the Réservoir, tools/meshy/cartparts.py): its pullers' legs, its vat, the alchemist and his pump
   * lever, and the ground its wheels have rolled (render/units.ts moves them). */
  cart?: { legs: { o: Object3D; phase: number }[]; vat?: Object3D; pumper?: Object3D; lever?: Object3D; roll: number; x: number; z: number };
  /** A Caserne volante lifting off (`up`) or setting down (`down`): seconds since, and the height it came down from.
   * The simulation switches it at once; the render plays the climb and the descent in that time. */
  /** A Caserne volante taking off or setting down; `yaw`: landing, the way it faced in flight, turned back to its rest. */
  flight?: { kind: 'up' | 'down'; age: number; from: number; yaw?: number };
  /** Z wheels (zwheel_<k>), rolling on their hubs; `r` is the tyre radius in world units. */
  /** `heavy`: the Discobole's wheel, which gathers and loses speed (`turn` its angle, `spin` its rad/s, `at` the gait it last saw). */
  wheels?: { o: Object3D; r: number; heavy?: boolean; turn?: number; spin?: number; at?: number }[];
  root: Object3D;
  model: Group;
  ring: Object3D;
  scaffold?: Object3D;
  /** Human building site: the footing, and the scaffolding storeys from the ground up. */
  site?: { footing: Object3D; storeys: Object3D[] };
  /** Human building site modelled state by state (site-states.ts): its states then the finished model, the one in `model`
   * now, how much wider than the finished one each stands, when it was last drawn; its scaffolding if it has one of its own,
   * the work it shows (`p`, following the simulation's from tick to tick), and, the building done, how long it has been
   * coming down (s). */
  stages?: { models: Object3D[]; wide: number[]; i: number; at: number; scaffold?: Scaffold; p: number; down: number };
  /** Human building evolving (a morph in its queue): scaffolding storeys going up round it, then down from the top;
   * `parts`: the evolved one's, half built, standing round it from the middle of the work on (site-states.ts). */
  morph?: { storeys: Object3D[]; t: number; down: boolean; scaffold?: Scaffold; parts?: Object3D };
  /** Z building being fabricated: a ring of cyan light at the height being laid. */
  seam?: Mesh;
  /** Z building being fabricated: its own materials cut by a plane rising from `bottom` to `top`. */
  /** Z Pod: docking ports pulsing on its sides while it has no add-on, and the gantry reaching out to the add-on it has. */
  dock?: { ports: Object3D; arm: Object3D; arms: Object3D[]; glow: MeshBasicMaterial; y: number; reach: number };
  /** Z Plate-forme: its robot arms (upper part, forearm with the welding spark), animated while it builds. */
  arms?: { upper: Object3D; tip?: Object3D }[];
  /** Z Plate-forme: the socle being built on its deck, fabricated layer by layer as training goes on. */
  fab?: { type: string; model: Object3D; plane: Plane; line: Mesh; bottom: number; top: number; total: number };
  /** The unit just finished on a Plate-forme's deck, waiting for its own view to take its place. */
  handoff?: { type: string; owner: number; at: Vector3; yaw: number; time: number; ramp?: [Vector3, Vector3] };
  /** A unit leaving the Plate-forme's deck: it rolls or walks from where it was built to its place outside. */
  emerge?: { from: Vector3; age: number; time: number; via?: Vector3[] };
  /** An Isdaris building materialising (render/materialise.ts). */
  mat?: Materialising;
  /** A Dieux tree growing while it is built (grow.ts). */
  grow?: Growing;
  /** The Antre swelling out of the earth while it is built (swell.ts). */
  swell?: Swelling;
  /** A Golem just made by a Fusion: rising out of the mass the Élémentaires melted into (units.ts formStep). */
  forming?: { t: number; ball: Mesh; mat: MeshStandardMaterial; crack: { value: number }; time: { value: number }; r: number; halo: Mesh; glow: { value: number }; pieces: InstancedMesh; bits: { at: Vector3; vel: Vector3; spin: Vector3; size: number; q: Quaternion; landed: number }[]; scale: number };
  /** An Élémentaire changing its form: the new one gaining on the old from the top down (units.ts shift). */
  /** An Élémentaire catching fire, turning to the fire form in its flames (units.ts engulfStep). */
  engulf?: { old: Object3D; t: number; lo: number; h: number; r: number };
  shift?: { old: Object3D; t: number; mode: 'up' | 'down' | 'belly' | 'vapour'; fresh: Plane[]; gone: Plane[]; lo: number; hi: number; saved: [Mesh, Material | Material[]][]; whole: Mesh[]; oldWhole: Mesh[]; from: string; ao: [Object3D, boolean][] };
  /** The Récepteur just armed: its weapon set down from above in slabs, along cyan lines (units.ts assemblyStep). */
  assembly?: { t: number; hide: Plane[]; mid: Vector3; h: number; split: number; saved: [Mesh, Material | Material[]][]; slabs: { o: Object3D; keep: Plane[]; band: [number, number]; from: number; guide: Group; mats: MeshStandardMaterial[]; glow: [Material, number][] }[] };
  /** A building badly damaged: a corner broken off, burning there (units.ts wreckStep). */
  wreck?: { model: Object3D; age: number; saved: [Mesh, Material | Material[]][]; mats: Material[]; heap: InstancedMesh; fire: Vector3; foot: Vector3; box: Box3; chunk?: { pivot: Object3D; inner: Object3D; local: Plane[]; planes: Plane[]; mats: Material[]; from: Vector3; vel: Vector3; spin: Vector3; landed: number; rest: number } };
  /** A building damaged: where its flames burn; a Humains one's until badly damaged (units.ts wreckStep). */
  singed?: { model: Object3D; box: Box3; fire: Vector3; foot: Vector3; onto?: (i: number, p: Vector3) => Vector3 };
  /** The Émetteur just changed: held in stasis, then cut anew by a line of laser climbing it (units.ts laserStep). */
  laser?: { t: number; old: Object3D; level: { value: number }; glow: { value: number }; rising: Mesh[]; glows: [Object3D, number][]; below: Plane; above: Plane; lo: number; hi: number; saved: [Mesh, Material | Material[]][]; whole: Object3D[]; stasis: MeshStandardMaterial[]; ao: [Object3D, boolean][] };
  /** A Drake géant just out of its cocoon: the shell cracked in two, the Drake climbing out (units.ts hatchStep). */
  hatch?: { t: number; shards: { pivot: Object3D; shell: Mesh; local: Plane[]; planes: Plane[]; vel: Vector3; spin: Vector3; rest: number; landed: number }[]; ground: number; size: number; lift: number; low: number };
  /** An Yggdrasill just uprooted: pulling itself up out of the ground (units.ts). */
  uproot?: { t: number; y: number; socle: Object3D; buried: Object3D[]; fading: Material[]; above: Plane; high: number; mound: Mesh; cleared: boolean; clods: InstancedMesh; bits: { at: Vector3; size: number; rise: number; fall: number; out: Vector3; spin: Vector3; flat: number; turn: number; hop: number }[] };
  /** The Branche taking root or pulling itself up, its roots diving into the ground or out of it (render/rootdive.ts). */
  dive?: Dive;
  /** The Branche just turned Yggdrasill protecteur: the new tree opening out of the old one (units.ts bloom). */
  bloom?: { g: Growing; t: number; yaw: number; old?: { pivot: Object3D; g: Growing }; fades: [Object3D, Material, number][] };
  /** A Yggdrasill evolving (units.ts treeMorph): the tree it becomes, made as its morph starts, both trees following the morph. */
  /** Trial (zmorph.ts): the Intelligence centrale evolving, the Suprême made as its morph starts. */
  zm?: { z: ZMorph; p: number };
  ahead?: { type: string; pivot: Object3D; g?: Growing; old?: Growing; r?: Reshape; ring?: Object3D; p: number; yaw: number; fades: [Object3D, Material, number][] };
  print?: { plane: Plane; frame: Plane; frameMaterial: LineBasicMaterial; lines: LineSegments[]; bottom: number; top: number; originals: [Mesh, Material | Material[]][] };
  /** Light pools on the ground, lit once the building stands. */
  pools?: Object3D;
  /** Isdaris: one small light per extension the building carries (no model of their own yet). */
  extMarks?: Mesh[];
  /** Isdaris: the extensions modelled on the building (the Portail's Miniportail, `ext_<type>`), each on a pivot at its
   * own centre, with its beam (`fx_faisceau`), `rise` while it materialises during its research; null once looked for and none. */
  extParts?: { type: string; pivot: Object3D; y: number; hides?: Object3D; beam?: Object3D; rings: { o: Object3D; y: number }[]; rise?: Materialising }[] | null;
  /** Energy well: its living pool (see wellFx). */
  fx?: { group: Object3D; update(dt: number, t: number): void };
  heading: number;
  /** Flyers: ground height under them, eased so they glide over cliffs instead of jumping. */
  ground?: number;
  /** A socle climbing cliffs: the way it takes over them (cliffclimb.ts). */
  climb?: Climb;
  /** How far up its flying height a flyer is (0 on the ground, 1 aloft), eased: kept through a change of form, a body rises or sets down gently. */
  fly?: number;
  /** Direction the unit wants to face; `heading` turns towards it. */
  target: number;
  cargo?: Object3D;
  /** Enemy buildings stay on screen once spotted. */
  seen: boolean;
  unit: boolean;
  /** Animated parts from the Blender model, if any. */
  limbs: { legL?: Object3D; legR?: Object3D; armL?: Object3D; armR?: Object3D; insect?: InsectLeg[] };
  /** Skeletal animation of Meshy characters. */
  mixer?: AnimationMixer;
  clips?: Map<string, AnimationAction>;
  playing?: AnimationAction;
}
/**
 * A struck unit lights up this long (s), its own textures kept: who is under fire reads at a glance in a melee,
 * without turning into a flat white shape. Each of its materials is swapped for a brightened copy, made once.
 */
export const FLASH_S = 0.12;
const HIT_FLASH = new MeshBasicMaterial({ color: 0xfff2e6 });
const lit = new WeakMap<Material, Material>();
export function hitTint(m: Material): Material {
  let t = lit.get(m);
  if (!t) {
    const s = m as MeshStandardMaterial;
    // The Porte temporelle's eye (models.ts porte_faille) is drawn from its emissive map: without it its shader does not
    // compile, and the eye went out for the length of the flash. It keeps its own light.
    if (s.userData.swirl) t = m;
    else if (s.isMeshStandardMaterial) {
      const c = s.clone();
      // A clone drops the shader patches (team paint, rims): the flash showed without them, and compiled a program
      // of its own mid-fight. The same patches, so the same program (but for an emissive map taken off).
      c.onBeforeCompile = s.onBeforeCompile;
      // A merged Dieux or Isdaris mesh (models.ts mergeBlender): its parts' own glow out under the flash, as the
      // flash took the place of each lit part's emissive.
      if (s.userData.asParts) {
        c.onBeforeCompile = (shader, r) => {
          s.onBeforeCompile.call(c, shader, r);
          if (shader.uniforms.surfaceGlow) shader.uniforms.surfaceGlow.value = 0;
        };
      }
      c.customProgramCacheKey = s.customProgramCacheKey;
      c.emissive.setHex(0xfff0e0);
      c.emissiveMap = null;
      c.emissiveIntensity = 0.22;
      t = c;
    } else t = HIT_FLASH;
    lit.set(m, t);
  }
  return t;
}

/** What a fallen unit's team paint and silhouette glow turn to: dull grey, so a corpse never reads as a fighter. */
const CORPSE_TEAM = new Color(0x2a2724);
const NO_RIM = [0, 0, 0];

/**
 * A fallen unit's look: each mesh gets its own copy of its material, darkened, with team colour, silhouette
 * glow and emissive lights put out, and glowing parts hidden. The copies keep the living unit's shader hooks and
 * cache key, so the compiled programs are reused: no shader compiles in the middle of a battle.
 */
export function toCorpse(root: Object3D, wood = 1): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const dull = (m: Material): Material => {
      if (m.blending === AdditiveBlending) {
        o.visible = false; // glows and halos go out
        return m;
      }
      const c = m.clone();
      c.onBeforeCompile = (shader, r) => {
        m.onBeforeCompile.call(c, shader, r);
        if (shader.uniforms.teamColor) shader.uniforms.teamColor.value = CORPSE_TEAM;
        if (shader.uniforms.rimColor) shader.uniforms.rimColor.value = NO_RIM;
        // A merged Dieux or Isdaris mesh (models.ts mergeBlender): grey part by part, its glowing parts out.
        if (m.userData.asParts && shader.uniforms.surfaceGrey) {
          shader.uniforms.surfaceGrey.value = 1;
          shader.uniforms.surfaceGlow.value = 0;
        }
      };
      c.customProgramCacheKey = () => m.customProgramCacheKey(); // the living unit's key, whatever it is made of
      const k = c as MeshStandardMaterial;
      // Grey (Z machines carry their team colour as plain paint), at about a third of the brightness on screen.
      if (k.color) {
        // (`wood`: a fallen tree's bark that much lighter than its leaves, its roots read on the ground)
        const l = 0.12 * (m.name === 'meshy' ? wood : 1) * (k.color.r * 0.3 + k.color.g * 0.59 + k.color.b * 0.11);
        k.color.setRGB(l, l * 0.95, l * 0.9);
      }
      k.emissive?.setRGB(0, 0, 0);
      c.userData.corpse = true;
      if (m.userData.owned) m.dispose(); // a cloaked unit's own copy, replaced
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(dull) : dull(o.material);
  });
}

/** Grey copies of materials for ghosts (FOG_GLSL's explored grey), one per material. */
const GREY = new WeakMap<Material, Material>();
function grey(m: Material): Material {
  let g = GREY.get(m);
  if (!g) {
    g = m.clone();
    const prev = m.onBeforeCompile;
    g.onBeforeCompile = (shader, r) => {
      prev.call(g, shader, r);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\ngl_FragColor.rgb = vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)) * 0.55);',
      );
    };
    g.customProgramCacheKey = () => `${m.customProgramCacheKey()}|ghost`;
    GREY.set(m, g);
  }
  return g;
}

/** An enemy building gone out of sight: grey, and no longer updated (what was last seen, not what is there). */
export function toGhost(v: View): void {
  unflash(v);
  if (v.gridBeam) v.gridBeam.visible = false;
  v.ghost = [];
  v.dimmed = [];
  v.root.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    if (!m || !o.visible) return;
    // Lights, glows and shader effects go dark; the rest turns grey.
    const lit = (x: Material) => x.blending === AdditiveBlending || x.blending === CustomBlending || x instanceof ShaderMaterial || x instanceof PointsMaterial || x instanceof SpriteMaterial;
    if (!(o instanceof Mesh) || (Array.isArray(m) ? m.some(lit) : lit(m))) {
      o.visible = false;
      v.dimmed!.push(o);
      return;
    }
    v.ghost!.push([o, m]);
    o.material = Array.isArray(m) ? m.map(grey) : grey(m);
  });
}

/** Back in sight: its own materials (the owned grey copies are dropped). */
export function fromGhost(v: View): void {
  for (const [o, m] of v.ghost ?? []) {
    for (const x of Array.isArray(m) ? m : [m]) {
      if (!x.userData.owned) continue;
      GREY.get(x)?.dispose();
      GREY.delete(x);
    }
    o.material = m;
  }
  for (const o of v.dimmed ?? []) o.visible = true;
  v.ghost = v.dimmed = undefined;
}

/** Ends a hit flash: the unit's own materials go back on. */
/** See-through copies of materials, one per material (shared by every cloaked unit of a side). */
const cloaked = new WeakMap<Material, Material>();
/** The same with a cyan edge (the Walkyrie's Camouflage, the user 06/12: « un liseré cyan autour d'elle lorsqu'elle est semi transparente pour qu'elle soit mieux repérable »). */
const edged = new WeakMap<Material, Material>();
/** The same, whitened, a white edge round it (the Belluaire's Camouflage, the user 07/12: « translucide, mais avec un
 * côté blanc fantôme pour être visible »). */
const ghosted = new WeakMap<Material, Material>();
/** The same with a phosphor green edge and LCD scan lines (the Z Espion's invisibility, balancer 05/12). */
const lcd = new WeakMap<Material, Material>();
/** The same with an edge refracted from violet to cyan (an Isdaris unit hidden by a Déflecteur, balancer 05/12). */
const prism = new WeakMap<Material, Material>();
/** The same as a hologram badly received (a Double énergétique, the user 09/12: « un effet du type "mauvaise
 * transmission de l'hologramme", une sorte de fluctuation qui rende l'effet reconnaissable »). */
const signal = new WeakMap<Material, Material>();
/** A see-through unit's edge: none, cyan (the Walkyrie), a white ghost (the Belluaire), the Z's LCD green, the
 * Déflecteur's prism or a Double's faulty signal. */
export type CloakEdge = '' | 'cyan' | 'ghost' | 'lcd' | 'prism' | 'signal';
function cloakOf(m: Material, edge: CloakEdge = ''): Material {
  const made = edge === 'cyan' ? edged : edge === 'ghost' ? ghosted : edge === 'lcd' ? lcd : edge === 'prism' ? prism : edge === 'signal' ? signal : cloaked;
  let c = made.get(m);
  if (!c) {
    c = m.clone();
    c.transparent = true;
    c.opacity = 0.28;
    c.depthWrite = false;
    if (m.userData.asParts) {
      // A merged Dieux or Isdaris mesh (models.ts mergeBlender): its copy keeps its shader, for the vertices' colours.
      // Its rim off, as the plain copies of its parts had none: lit on see-through layers, it whitened the unit.
      const hooks = c.onBeforeCompile;
      c.onBeforeCompile = (shader, r) => {
        hooks.call(c, shader, r);
        if (shader.uniforms.rimColor) shader.uniforms.rimColor.value = NO_RIM;
      };
    }
    if (edge) {
      // Its outline lit cyan: where the surface turns away from the eye, opaque enough to draw her shape.
      const hooks = c.onBeforeCompile;
      const key = c.customProgramCacheKey();
      c.onBeforeCompile = (shader, r) => {
        hooks.call(c, shader, r);
        // An unlit material (MeshBasicMaterial: a glow) has neither: its edge would not compile, the piece not drawn
        // (Fable's review of 0.9.256). It stays a plain see-through copy.
        if (!shader.fragmentShader.includes('vViewPosition')) return;
        if (edge === 'signal') {
          // Its glitches run in the shader on the game's clock, each Double at its own moments (from where it stands):
          // about once a second, for a blink, bands of it slip sideways, its colour splits and it flickers.
          shader.uniforms.veinTime = veinTime;
          const bug = `uniform float veinTime;
varying float vSigBug;
varying float vSigSeed;
`;
          shader.vertexShader = bug + shader.vertexShader.replace(
            // after the skinning: before it, a skinned mesh's vertices are in its bind space, not its own (the slide flung them away)
            '#include <skinning_vertex>',
            `#include <skinning_vertex>
  {
    float sigCyc = veinTime * 0.85 + fract(sin(dot(floor(modelMatrix[3].xz * 0.5), vec2(12.9898, 78.233))) * 43758.5453) * 9.0;
    vSigBug = step(fract(sigCyc), 0.13);
    vSigSeed = floor(sigCyc);
    float holoShift = 0.16 * vSigBug;
    float holoSeed = vSigSeed;
${HOLO_SLIDE}
  }`,
          );
          shader.fragmentShader = bug + shader.fragmentShader;
        }
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          edge === 'signal'
            ? `#include <dithering_fragment>
  // a hologram badly received: tinted cyan, crossed by scan lines climbing up it, a bright band rolling through, a
  // shimmer; in a glitch its colour splits (magenta), it flickers out and back
  float sigEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.6);
  float sigScan = step(0.45, fract((gl_FragCoord.y - veinTime * 30.0) / 4.0));
  float sigRoll = smoothstep(0.9, 1.0, fract(gl_FragCoord.y / 180.0 - veinTime * 0.7));
  float sigFlick = fract(sin(vSigSeed * 91.7 + floor(veinTime * 40.0)) * 4375.85);
  vec3 sigTint = mix(vec3(0.35, 0.95, 1.0), vec3(1.0, 0.35, 0.85), vSigBug * step(0.5, fract(gl_FragCoord.y / 9.0 + vSigSeed)));
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, sigTint, 0.55), vec3(0.8, 1.0, 1.0), max(sigEdge, sigRoll * 0.6));
  gl_FragColor.a = (max(gl_FragColor.a * 1.4, sigEdge * 0.85) * (0.55 + 0.45 * sigScan) + sigRoll * 0.2)
    * (0.88 + 0.12 * sin(veinTime * 23.0)) * (1.0 - vSigBug * step(0.55, sigFlick) * 0.75);`
            : edge === 'cyan'
            ? `#include <dithering_fragment>
  float camoEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.25, 0.95, 1.0), camoEdge);
  gl_FragColor.a = max(gl_FragColor.a, camoEdge * 0.95);`
            : edge === 'prism'
              ? `#include <dithering_fragment>
  // light bent round it: a broad outline split from violet to cyan along the screen, the body tinted violet and
  // crossed by faint slanted bands of refraction (more marked, the user 07/12)
  float camoEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.35);
  vec3 camoPrism = mix(vec3(0.72, 0.35, 1.0), vec3(0.35, 0.95, 1.0), 0.5 + 0.5 * sin(gl_FragCoord.x * 0.045 + gl_FragCoord.y * 0.03));
  float camoBand = smoothstep(0.35, 0.5, abs(fract((gl_FragCoord.x + gl_FragCoord.y * 0.6) / 14.0) - 0.5));
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, mix(vec3(0.42, 0.18, 0.95), camoPrism, camoBand), 0.72), camoPrism * 1.6, camoEdge);
  gl_FragColor.a = max(gl_FragColor.a * 1.5 + camoBand * 0.12, camoEdge);`
              : edge === 'lcd'
              ? `#include <dithering_fragment>
  // its outline in the Z phosphor, the body crossed by the screen's scan lines, as on their LCD consoles
  float camoEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
  float camoScan = step(0.5, fract(gl_FragCoord.y / 3.0));
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(0.3, 1.0, 0.45), 0.35 * camoScan), vec3(0.45, 1.0, 0.55), camoEdge);
  gl_FragColor.a = max(gl_FragColor.a * (0.55 + 0.6 * camoScan), camoEdge * 0.9);`
              : `#include <dithering_fragment>
  float camoEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.8);
  gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(0.92, 0.95, 1.0), 0.45), vec3(1.0), camoEdge);
  gl_FragColor.a = max(gl_FragColor.a, camoEdge * 0.8);`,
        );
      };
      c.customProgramCacheKey = () => `${key}camo${edge}`;
    }
    made.set(m, c);
  }
  return c;
}

/** A unit drawn see-through (invisible to the enemy, still shown to its side and to a detector) or back to itself. */
export function setCloak(v: View, on: boolean, edge: CloakEdge = ''): void {
  if (on === !!v.cloak) return;
  if (!on) {
    for (const [o, m] of v.cloak!) o.material = m;
    v.cloak = undefined;
    return;
  }
  // Any hit flash first, or it would put back the solid materials over the see-through ones.
  unflash(v);
  v.cloak = [];
  v.model.traverse((o) => {
    // (not the shield recharge's passing shell, rechargeglow.ts: Fable review 22/12)
    if (!(o instanceof Mesh) || !o.visible || o.name === 'fx_glow') return;
    v.cloak!.push([o, o.material]);
    o.material = Array.isArray(o.material) ? o.material.map((m) => cloakOf(m, edge)) : cloakOf(o.material, edge);
  });
}

/** A phased Béhémoth (the user 07/12: « se duplique en deux hologrammes un peu superposés qui semblent avoir des glitches
 * par intermittence, comme des bugs de transmissions »): the model and a copy of it beside, both see-through light with
 * scan lines; now and then, for a blink, a transmission bug: bands of it slide sideways, the copies jump apart, split in
 * colour, flicker. */
interface PhaseHolo {
  saved: [Mesh, Material | Material[]][];
  twin: Object3D;
  /** Each copy's uniforms: its slide, its band seed, its colour, its strength. */
  u: { shift: { value: number }; seed: { value: number }; tint: { value: Color }; alpha: { value: number } }[];
  mats: Material[];
  /** Seconds to the next bug, and left of the one playing. */
  next: number;
  left: number;
  /** The copy's resting offset (model space, x), and the jump of the bug playing. */
  jump: number;
}

const HOLO_TINTS = [0x8ff0ff, 0x9aa8ff];

function holoOf(m: Material, u: PhaseHolo['u'][number], key: string): Material {
  const c = m.clone();
  c.transparent = true;
  c.depthWrite = false;
  c.blending = AdditiveBlending;
  const hooks = c.onBeforeCompile;
  const cache = c.customProgramCacheKey();
  c.onBeforeCompile = (shader, r) => {
    hooks.call(c, shader, r);
    if (shader.uniforms.rimColor) shader.uniforms.rimColor.value = NO_RIM;
    Object.assign(shader.uniforms, { holoShift: u.shift, holoSeed: u.seed, holoTint: u.tint, holoAlpha: u.alpha });
    shader.vertexShader = 'uniform float holoShift;\nuniform float holoSeed;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
${HOLO_SLIDE}`,
    );
    shader.fragmentShader = 'uniform vec3 holoTint;\nuniform float holoAlpha;\n' + shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
  float holoEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
  float holoLine = 0.7 + 0.3 * step(0.5, fract(gl_FragCoord.y * 0.22));
  float holoLum = dot(gl_FragColor.rgb, vec3(0.333));
  gl_FragColor.rgb = holoTint * (0.04 + 0.1 * holoLum + 0.24 * holoEdge) * holoLine * holoAlpha;
  gl_FragColor.a = 1.0;`,
    );
  };
  c.customProgramCacheKey = () => `${cache}holo${key}`;
  return c;
}

/** The phased Béhémoth drawn as two glitching holograms, or back to itself; `dt` plays its bugs. */
export function setPhaseHolo(v: View, on: boolean, dt: number): void {
  if (!on) {
    if (!v.holo) return;
    for (const [o, m] of v.holo.saved) o.material = m;
    v.model.traverse((n) => { if (n.userData.holoShadow) { (n as Mesh).castShadow = true; delete n.userData.holoShadow; } });
    v.holo.twin.removeFromParent();
    for (const m of v.holo.mats) m.dispose();
    v.holo = undefined;
    return;
  }
  if (!v.holo) {
    unflash(v);
    const u = HOLO_TINTS.map((t, i) => ({ shift: { value: 0 }, seed: { value: i * 0.37 }, tint: { value: new Color(t) }, alpha: { value: 1 } }));
    const mats: Material[] = [];
    const made = [new Map<Material, Material>(), new Map<Material, Material>()];
    const swap = (o: Object3D, i: number, save?: PhaseHolo['saved']) => o.traverse((n) => {
      if (!(n instanceof Mesh) || !n.visible || n.name === 'fx_glow') return; // (not the shield recharge's shell)
      save?.push([n, n.material]);
      const one = (m: Material) => {
        let c = made[i].get(m);
        if (!c) made[i].set(m, (c = holoOf(m, u[i], String(i))));
        mats.push(c);
        return c;
      };
      n.material = Array.isArray(n.material) ? n.material.map(one) : one(n.material);
    });
    const twin = v.model.clone(true);
    // (not the shield recharge's shell in the twin: Fable review 22/12)
    const shellsOf: Object3D[] = [];
    twin.traverse((n) => { if (n.name === 'fx_glow') shellsOf.push(n); });
    for (const n of shellsOf) n.removeFromParent();
    const saved: PhaseHolo['saved'] = [];
    swap(v.model, 0, saved);
    // Light casts no shadow.
    v.model.traverse((n) => { if (n instanceof Mesh && n.castShadow) { n.castShadow = false; n.userData.holoShadow = true; } });
    swap(twin, 1);
    twin.traverse((n) => { if (n instanceof Mesh) n.castShadow = false; });
    v.model.parent?.add(twin);
    v.holo = { saved, twin, u, mats, next: 0.4, left: 0, jump: 0 };
  }
  const h = v.holo;
  // The copy beside it, following it, its parts as they move.
  h.twin.position.copy(v.model.position);
  h.twin.quaternion.copy(v.model.quaternion);
  h.twin.scale.copy(v.model.scale);
  h.twin.children.forEach((c, i) => {
    const o = v.model.children[i];
    if (o) { c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); }
  });
  h.twin.translateX((0.3 + h.jump) / Math.max(v.model.scale.x, 1e-4));
  h.twin.translateZ(-0.2 / Math.max(v.model.scale.x, 1e-4));
  // Its bugs: one every 0.5 to 1.9 s, for a blink; between them a faint shimmer.
  const t = performance.now() / 1000;
  h.next -= dt;
  if (h.next <= 0 && h.left <= 0) {
    h.left = 0.08 + Math.random() * 0.2;
    h.next = 0.5 + Math.random() * 1.4;
    h.jump = (Math.random() - 0.3) * 0.5;
    for (const x of h.u) x.seed.value = Math.random() * 10;
  }
  const bug = h.left > 0;
  if (bug) h.left -= dt;
  else h.jump = 0;
  h.u.forEach((x, i) => {
    x.shift.value = bug ? 0.12 + 0.18 * Math.random() : 0;
    // Its colour split while the bug plays: one copy toward red, the other toward blue.
    x.tint.value.setHex(bug ? (i ? 0x6a5cff : 0xff7ad8) : HOLO_TINTS[i]);
    x.alpha.value = bug ? (Math.random() < 0.35 ? 0.15 : 1.1) : (i ? 0.7 : 0.9) * (0.9 + 0.1 * Math.sin(t * 23 + i * 2));
  });
}

/** Grey stone copies of materials (Forme de statue), one per material. */
const stoned = new WeakMap<Material, Material>();
const STONE_COLOR = new Color(0x8e8a82);
function stoneOf(m: Material): Material {
  let c = stoned.get(m);
  if (!c) {
    c = m.clone();
    const sm = c as Material & { color?: Color; map?: unknown; roughness?: number; metalness?: number; emissive?: Color };
    sm.color?.copy(STONE_COLOR);
    if ('map' in sm) sm.map = null;
    if ('roughness' in sm) sm.roughness = 1;
    if ('metalness' in sm) sm.metalness = 0;
    sm.emissive?.setRGB(0, 0, 0);
    if (m.userData.surface) {
      // A merged mesh (models.ts oneSurface): its copy keeps the shader that reads each vertex's colour, roughness and
      // glow. Stone is one grey: a plain material again.
      c.vertexColors = false;
      const own = c as Partial<Material>; // the copy's own hooks off: the class's plain ones again
      delete own.onBeforeCompile;
      delete own.customProgramCacheKey;
      delete own.clone;
    }
    c.needsUpdate = true;
    stoned.set(m, c);
  }
  return c;
}

/** Seconds the stone takes to climb from the paws to the top (and to fall back down when it ends). */
export const STONE_S = 1.4;

/**
 * A unit turning to grey stone (a Sphinx in Forme de statue) or back to itself (the user 08/12, on the mock-up: the stone
 * creeping up from its paws). A stone skin over each of its meshes, cut above a level that climbs its height over
 * STONE_S, with a pale dusty line where it is cut; back to itself the level goes down again. `dt` left out: at once.
 */
export function setStone(v: View, on: boolean, dt?: number): void {
  if (on && !v.stone) {
    unflash(v);
    v.model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(v.model);
    const base = v.root.position.y;
    const level = { value: -1e9 };
    const skins: Mesh[] = [];
    v.model.traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible || o.userData.stoneSkin) return;
      const mats = [o.material].flat().map((m) => creeping(m as Material, level));
      const skin = o instanceof SkinnedMesh ? new SkinnedMesh(o.geometry, mats.length > 1 ? mats : mats[0]) : new Mesh(o.geometry, mats.length > 1 ? mats : mats[0]);
      if (skin instanceof SkinnedMesh) skin.bind((o as SkinnedMesh).skeleton, (o as SkinnedMesh).bindMatrix);
      skin.userData.stoneSkin = true;
      skin.castShadow = false;
      skin.renderOrder = o.renderOrder;
      o.add(skin);
      skins.push(skin);
    });
    v.stone = { skins, level, k: dt === undefined ? 1 : 0, lo: box.min.y - base - 0.02, hi: box.max.y - base + 0.02 };
  }
  const s = v.stone;
  if (!s) return;
  s.k = dt === undefined ? (on ? 1 : 0) : Math.min(1, Math.max(0, s.k + (on ? dt : -dt) / STONE_S));
  if (!on && s.k <= 0) {
    for (const m of s.skins) {
      m.removeFromParent();
      for (const x of [m.material].flat()) x.dispose();
    }
    v.stone = undefined;
    return;
  }
  const e = s.k * s.k * (3 - 2 * s.k);
  // past the top once climbed, so its dusty line is not left on the crown
  s.level.value = v.root.position.y + s.lo + (s.hi - s.lo + 0.2) * e;
}

/** Where a unit's stone has climbed to (world y), and how far (0 to 1); undefined if it has none. */
export function stoneLine(v: View): [number, number] | undefined {
  return v.stone && v.stone.k > 0 && v.stone.k < 1 ? [v.stone.level.value, v.stone.k] : undefined;
}

/** The stone look of `m`, cut above `level` (world y), a pale dusty line along the cut; the view's own. */
function creeping(m: Material, level: { value: number }): Material {
  const c = stoneOf(m).clone();
  c.polygonOffset = true;
  c.polygonOffsetFactor = -1;
  c.polygonOffsetUnits = -4;
  c.onBeforeCompile = (sh) => {
    sh.uniforms.uStoneLevel = level;
    sh.vertexShader = 'varying float vStoneY;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vStoneY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'uniform float uStoneLevel;\nvarying float vStoneY;\n' + sh.fragmentShader
      .replace('void main() {', 'void main() {\n  if (vStoneY > uStoneLevel) discard;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.72), smoothstep(uStoneLevel - 0.07, uStoneLevel, vStoneY));');
  };
  c.customProgramCacheKey = () => 'stonecreep';
  c.userData.owned = true;
  return c;
}

/** The aura's skin: the body lit green, brighter at its silhouette (a fresnel rim), added over it; skinned bodies
 * posed as theirs (the basic material's own skinning). */
function auraMaterial(k: { value: number }): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uK = k;
    sh.uniforms.veinTime = veinTime;
    sh.vertexShader = 'varying float vAuraRim;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_SKINNING
    vec3 auraN = objectNormal;
  #else
    vec3 auraN = normal;
  #endif
  vAuraRim = 1.0 - abs(dot(normalize(normalMatrix * auraN), normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = 'uniform float uK;\nuniform float veinTime;\nvarying float vAuraRim;\n' + sh.fragmentShader.replace(
      'vec4 diffuseColor = vec4( diffuse, opacity );',
      'float auraK = uK * (0.12 + 1.9 * pow(vAuraRim, 3.0)) * (0.85 + 0.15 * sin(veinTime * 9.0));\n  vec4 diffuseColor = vec4(vec3(0.18, 1.0, 0.5) * auraK, 1.0);',
    );
  };
  m.customProgramCacheKey = () => 'aura';
  m.userData.owned = true;
  return m;
}

/** Its green aura (the Transfusion, the user 19/12 after Soraka's Astral Infusion: « un liseré vert »): `k` 0..1, off at 0. */
export function setAura(v: View, k: number): void {
  if (k > 0 && !v.aura) {
    const u = { value: 0 };
    const skins: Mesh[] = [];
    v.model.traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible || o.userData.auraSkin || o.userData.stoneSkin) return;
      if ([o.material].flat().some((m) => (m as Material).transparent)) return;
      const skinned = o instanceof SkinnedMesh;
      const mat = auraMaterial(u);
      const skin = skinned ? new SkinnedMesh(o.geometry, mat) : new Mesh(o.geometry, mat);
      if (skin instanceof SkinnedMesh) {
        // bound as its body is (the gods' rigs are detached: their bones in the world)
        skin.bindMode = (o as SkinnedMesh).bindMode;
        skin.bind((o as SkinnedMesh).skeleton, (o as SkinnedMesh).bindMatrix);
      }
      skin.userData.auraSkin = true;
      skin.userData.noPick = true;
      skin.castShadow = false;
      skin.frustumCulled = false;
      skin.renderOrder = o.renderOrder + 1;
      o.add(skin);
      skins.push(skin);
    });
    v.aura = { skins, k: u };
  }
  if (!v.aura) return;
  if (k <= 0) {
    for (const m of v.aura.skins) m.removeFromParent(), (m.material as Material).dispose();
    v.aura = undefined;
    return;
  }
  v.aura.k.value = k;
}

export function unflash(v: View): void {
  for (const [o, m] of v.flash?.saved ?? []) o.material = m;
  v.flash = undefined;
}

/** Frees the corpse's own materials once it has sunk. */
export function dropCorpse(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.userData.corpse) m.dispose();
  });
}
