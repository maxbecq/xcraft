import { Box3, BufferAttribute, DetachedBindMode, BufferGeometry, type Group, type Material, Matrix4, Mesh, Object3D, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smooth } from './gait';

/**
 * The Dieux are drawn as single blocks (one mesh per material, no limbs, no skeleton): they glided over the ground.
 * Each gets a small skeleton made up at load time (procRig), its bones placed from its silhouette (RIGS) and its
 * vertices bound to them with soft weights, so a robe bends instead of tearing. The view then walks, floats, flies or
 * slithers those bones (stepRig), by the ground actually covered so feet keep pace with the speed. Render only.
 *
 * Measures are in the model's own units (as loaded, facing +Z, feet at y = 0).
 */
export interface RigSpec {
  /** walk: two legs. float: no legs, a hem that trails. fly: wings. serpent: a body that sways in rings.
   * roots: a tree crawling on its roots like an octopus (the uprooted Yggdrasill, the user, 04/12). */
  kind: 'walk' | 'float' | 'fly' | 'serpent' | 'roots';
  /** roots: how many roots, each found where the mesh below `hip` is densest round the trunk, on a chain of three bones. */
  /** roots: the trunk's radius at its foot; nearer the axis the mesh stays with the trunk, rigid (the user, 04/12). */
  trunk?: number;
  /** roots: how wide (0 to 1) the hand-over from trunk to roots, out from the axis and up the trunk's foot: 0 a sharp
   * line, 1 a gradient over the whole flare (the Branche, the user 23/12: the fixed and moving parts showed apart). */
  soft?: number;
  /** roots: the height (model units) the roots' movement fades out at, up the trunk, when not set by `soft` (the
   * Branche, the user 23/12: « articuler les racines un peu plus haut sur le corps », up to its sash). */
  waist?: number;
  /** roots: a tentacle's crawl, how much a root humps up as it pulls in (rad), and curls its tip reaching out (rad). */
  arch?: number;
  curl?: number;
  tentacles?: number;
  /** Height of the hips (legs pivot there) or of the waist for a float. */
  hip: number;
  /** The height the weights are drawn up to, when not the model's top: Thor's helmet wings (05/12) rose above the
   * model they were set on, without moving his arms' or chest's weights. */
  top?: number;
  /** Half-width over which the left leg's weight hands over to the right's: narrow for bare legs, wide for a robe. */
  blend?: number;
  /** How far legs swing either way (radians). */
  swing?: number;
  /** Arms: hanging beyond |x| > [0], from the shoulder at height [1], up to [2] (a weapon held up; default just above). */
  arms?: [number, number, number?];
  /** The shoulders' z (model frame, 0 by default): arms cut off whole (`bare`) turn about their own shoulder, not about a
   * point in front of it, or the raised arm left its shoulder (the Minotaure, behind its chest, 04/12). */
  armZ?: number;
  /** Arms take nothing behind this z (model frame): a cape hanging past the arms stays with the back. */
  armBack?: number;
  /** How far arms swing, against the legs' swing (default 0.6): less for a long weapon held low. */
  armSwing?: number;
  /** Props worn on an arm (Isis's wings), not held: that arm still swings, and lets down (`armsDown`), as a free one. */
  worn?: string[];
  /** How far both arms come up as it starts to fight (rad, default 0.25): none for a caster whose blow is its own
   * gesture (Isis, the user 18/12: « une sorte de mouvement de l'épaule avant le mouvement d'attaque … qu'il faut enlever »). */
  fightRaise?: number;
  /** The arm holding nothing swings this much instead (Thor, the user, 09/12: « le bras qui ne porte pas le marteau se balance très légèrement »). */
  freeSwing?: number;
  /** The arm holding the first of the props carried this far forward and out from the body (rad), at rest and walking: a long weapon
   * held low clear of the ground and of the legs. Its blow starts from there and comes back to it (units.ts rigStrike). */
  carry?: [number, number];
  /** Wings: beyond |x| > [0], their root at height [1], up to [2] (default just above). */
  wings?: [number, number, number?];
  /** Parts fused in the mesh moved whole on bones of their own (`grig_<name>`, under the torso or an earlier piece
   * named `parent`, its pivot at `at`): every vertex inside the box lo..hi (model frame), eased over `ease` past its
   * faces; a later piece takes its vertices from an earlier one. With no box: the meshes of its name, whole; a box
   * under it then takes from those meshes alone. The Plésiosaure's crossbow under its belly (plesiobow.ts). */
  pieces?: { name: string; lo?: [number, number, number]; hi?: [number, number, number]; at: [number, number, number]; parent?: string; ease?: number }[];
  /** fly: a big flyer's wingbeat, wide and fast as it sets off, slow with glides on the way, steady in a hover. */
  glide?: boolean;
  /** Ground covered in one full cycle (two steps), at most. */
  stride?: number;
  /** A ponderous walker (Golem, Titan): slower, heavier steps, a deeper sway. */
  heavy?: boolean;
  /** Feet seen below the hem: a planted foot sweeps back exactly the ground covered, instead of a swing. */
  plant?: boolean;
  /** A planted leg's widest angle off the vertical (rad, 0.45 by default): wider, longer steps at a slower pace. */
  reach?: number;
  /** A planted gait's share of the cycle a foot stays on the ground (0.6 by default): less, a run with both feet up between steps, its strides longer. */
  stance?: number;
  /**
   * A head on a bone of its own (the `neck`), for a walker that turns its chest away from where it looks (Apollon
   * drawing his bow, 04/12): the mesh above height [0] within [2] of the axis at z [1] (model frame), not the ornaments
   * round it.
   */
  head?: [number, number, number];
  /** A god's circle and ornaments on the ground: flat parts low and wide stay put. */
  ring?: boolean;
  /** A walk taken from a clip (OSIRIS_GAIT): leg 0's foot, ahead and below its hip joint through the cycle, and the hips'
   * rise, all in shares of the hip's height; leg 1 half a cycle later; the body's run each cycle, in the same shares.
   * Each leg set by its thigh and knee to put its foot there: no plant nor ground of its own. */
  gait?: { foot: number[][]; bob: number[]; stride: number };
  /** How much of the legs' split the robe (`_robe`) evens out at the ground, easing from none at the hips: the whole
   * robe stretched less between the legs, its hem with it (Athéna, 16/12: « les motifs en clef en bas de jupe se
   * distendent trop », then « pas seulement l'ourlet … toute la robe »). */
  hem?: number;
  /** Legs reach no further than this from z = 0: a cape or a train behind follows the hips, not the stride. */
  depth?: number;
  /** Held things bound whole to an arm, by the start of their mesh's name: a shield or a hammer stays rigid. */
  props?: Record<string, number>;
  /**
   * The hand holding the props (model frame): they turn about it on a bone of their own, and slide along it (a
   * `haft` bone under it), so the view can turn and choke up a long weapon in the fist (units.ts thorSwing).
   */
  grip?: [number, number, number];
  /**
   * Hands bound whole to their arm (arm index, centre x y z, radius; model frame): a fist held close in, nearer the
   * body than the arms' line, would else stay with the chest while the arm and the shaft in it move (Thor, 03/12).
   */
  hands?: [number, number, number, number, number][];
  /**
   * Long arms hanging below the hips (the Immortel, the base and earth Élémentaires, 03/12): arm 0's whole length, shoulder [0..2] to fist [3..5],
   * within radius [6], goes to its arm (arm 1 mirrored in x); else the fist, below `hip`, went with a leg and the swinging
   * arm stretched between them into a lump.
   */
  limb?: [number, number, number, number, number, number, number];
  /** Below this height only `limb` gives arm weight: a fist hanging by the thigh no longer took the thigh's outer side,
   * which slid along the ground with the blow (the Minotaure, 04/12). */
  armLow?: number;
  /** Knee height (model units): each leg's shin below it on a bone of its own, bent as the foot swings through (Thor,
   * the user, 04/12: "plier les genoux pendant la marche"). */
  knee?: number;
  /**
   * With `knee` and `grounded`, a foot on a bone of its own below the shin, at the ankle (model y, z), that rolls through
   * the step: the heel down first, toes up, as it lands; flat under the hips; the heel up as it pushes off from its toes.
   * heel and toe: the sole's back and front (model z), on the ground. Hadès, the user 16/12: « il dépose le pied à plat
   * sur le sol, ce qui n'est pas très réaliste pour une marche ». flex: how far (rad) the toes come up towards the shin
   * at most; past it, off the ground, the foot hangs with the shin.
   */
  foot?: { ankle: [number, number]; heel: number; toe: number; strike?: number; push?: number; flex?: number };
  /**
   * With `foot`, `knee` and `grounded`: each ankle, where the model has it (a hoof well behind its knee), set on its
   * way by thigh and knee: on the ground while planted, neither under it nor following the hips' shift (sway), and this
   * much of `hip` over it halfway through its swing. `ahead`: the steps this much further forward (model units), so the
   * back leg reaches. `drawn`: how much larger than its rig's scale the unit is drawn (units.ts), its feet sweeping
   * that much less at the same pace.
   */
  tread?: { lift: number; ahead: number; drawn?: number };
  /** Walking, the chest and hips without their roll and turn from step to step (Hadès, the user 16/12: « Pas de
   * balancement du torse »). */
  steady?: boolean;
  /** Walking, the cape below its middle joint held back off the legs this much more (rad, flutter), its top still
   * hanging from the shoulders: the back foot went through it
   * (Hadès, the user 16/12: « les pied transpercent la cape par l'arrière »). With capePan, the whole panel from its
   * top joint (Isis, the user 18/12: « des traces noires sur la cape pendant la marche », the robe through its hem). */
  capeOff?: number;
  /** Walking, the cape's sway runs down it as a slow wave, wider towards the hem, each joint eased more softly: the cape
   * flows rather than flaps (Hadès, the user 16/12: « fluidifier le mouvement de la cape dans la marche »). */
  capeFlow?: boolean;
  /** The head (`head`'s bone) held raised this much (rad) (Hadès, the user 16/12: « Relever légèrement la tête »). */
  headUp?: number;
  /** The arms are props of their own (tools/meshy/armsplit.py): none of the body goes with them, or its flank, where
   * the arm was cut off, stretched after the swinging arm (the Immortel, 04/12). */
  bare?: boolean;
  /** A swaggering walk's shoulder roll (rad), against the hips' shift, with the weight (the Titan, 03/12). */
  roll?: number;
  /**
   * A forearm bone on one arm, for a two-handed hold (units.ts): elbow and hand at rest (model frame); the arm's
   * vertices past the elbow, along the shoulder-to-hand line, go to it.
   */
  fore?: { arm: number; elbow: [number, number, number]; hand: [number, number, number] };
  /**
   * Walking, the forearms bend at the elbow and swing a little after their arm (rad, the most it bends past its rest):
   * the free arm's on its `fore` bone, the props arm's within its hold (Rig.elbowFlex, render/units.ts hammer). Thor of
   * 10/12, the user: « Les bras sont trop rigides pendant le déplacement. Il manque une articulation entre l'avant bras et le bras. »
   */
  elbowSwing?: number;
  /**
   * The props arm's elbow (model frame): its forearm and fist past it go on a bone of their own carrying the grip, so
   * the view turns fist and forearm with the shaft and the shaft stays across the fist as made (Thor, 03/12).
   */
  grasp?: [number, number, number];
  /**
   * Both arms bent at the elbow (Apollon v2, 04/12: "les bras doivent plier"): arm 0's elbow and palm at rest (model
   * frame; arm 1 mirrored in x). Each forearm and hand on a bone of its own (`elbows`), the props' grip on arm 0's.
   * An arm that is a part of its own bends there too, the weapon held on its forearm (the Minotaures, 23/12).
   */
  elbows?: { elbow: [number, number, number]; hand: [number, number, number] };
  /** A bow held in the props hand (units.ts bowShotRig): how far it turns about the vertical, raised at the foe, to show
   * its belly there (rad): Apollon B's faces out to his right at rest (π/2). */
  bowTurn?: number;
  /** Arms posed held out (an A pose) brought down alongside the body this far (rad), at rest and walking alike; only
   * the free ones (holding no props) when it has props. */
  armsDown?: number;
  /** The reaching arm's forearm (`fore`) at rest, unbent this far (rad) from its modelled pose: a hand held up and
   * out let down (Thor, the user 10/12: « bras droit plus proche du corps et moins levé »). */
  foreRest?: number;
  /** A short, stocky walker: the body bobs deeper on each step and the shoulders roll against the hips. */
  stocky?: boolean;
  /**
   * A massive walker's weight going from foot to foot (Thor, 03/12), this much: the hips shifted and rolled over the
   * planted foot, the chest leaning over it, the shoulders turned against the hips, a rise and fall with each step.
   * roots: how far the trunk rocks as it crawls (rad), about its foot, the roots left where they grip (the Furieux, the
   * user 09/12: « le tronc doit se balancer pendant la marche »); none, the trunk rigid (the Yggdrasills, 04/12).
   */
  sway?: number;
  /** A planted walk's chest turned with the legs, the shoulder against the forward foot, at most this much (rad). */
  twist?: number;
  /** A planted walk turned on the foot on the ground, hips and chest about the vertical (rad, each way). */
  pivot?: number;
  /**
   * Planted feet held exactly where they landed (Thor, the user, 04/12: his feet slid): each leg turned back against
   * the hips' lean, roll and turn, and the hips at the height the planted leg reaches the ground from, with no bob.
   */
  grounded?: boolean;
  /**
   * With `grounded`, the hips' height eased towards where the feet set it at this rate (1/s), not taken each frame: the
   * landing foot's knee and the other's push-off gave Odin's short legs a shake as each foot came down (the user 15/12:
   * « Odin tremble lorsqu'il pose le pied »).
   */
  settle?: number;
  /** A walk's side roll of the hips and chest and turn of the chest, this fraction (1 by default; Frigg 16/12, « moins
   * de balancement de torse »). */
  rock?: number;
  /**
   * With `grounded`, the back foot's heel lifted at the end of its step by up to this much of `hip`, its leg straight:
   * the hips stay higher through both feet's step and the front knee does not fold (Odin, the user 15/12: « La jambe se
   * tord bizarrement lorsque le pied se pose »).
   */
  heel?: number;
  /**
   * A walk's share of the cycle each foot is on the ground (default 0.6), not a run's (`stance`). Near 0.5 the back foot
   * is at the end of its step as the front one lands, both legs straight together (Odin, 15/12).
   */
  duty?: number;
  /**
   * With `grounded`, coming to a halt: both feet stay where they are, then each steps in under the hips in turn, the one
   * further out first, lifted, over this many seconds a step (Odin, the user 15/12: « L'animation d'arrêt doit être améliorée :
   * le pied d'appui final glisse actuellement en arrière »). Without it the legs ease to rest and the feet slide.
   */
  halt?: number;
  /** Walking, the hips and chest kept upright, with no forward lean (the user 15/12, Odin: « Il ne faut pas qu'il se penche en avant en marchant »). */
  upright?: boolean;
  /** The arms' swing behind the body scaled by this, the forward swing whole: an elbow swung back pierced Odin's cape (15/12). */
  swingBack?: number;
  /** With `elbowSwing`, the props arm's forearm (`grasp`) bends with it too, the held prop with it (Odin, 15/12). */
  flexGrasp?: boolean;
  /** With `elbowSwing`, the props arm's elbow bends this share of the free forearm's bend (default 0.5): Hadès's free
   * elbow bent more than his bident's (16/12). */
  heldFlex?: number;
  /**
   * The sole's heel and toe (model z, rest pose), for a run (`stance`): the hips set so the shoe's lowest point, heel as
   * it lands and toe as it pushes off, is on the ground, the same plane as the sole flat; no hop between steps (the Nain,
   * backlog 171, the user, 04/12: "la semelle à plat doit être au même niveau que le talon lors de la pose du pied").
   */
  sole?: [number, number];
  /** Walking, the arms come this far in towards the body (radians) and swing with the planted legs, each against its
   * own side's leg: a model posed with its arms held out. */
  armsIn?: number;
  /**
   * A body with weight (the Élémentaires, the user, 03/12): it gathers speed as it sets off and slows to a halt, its
   * place trailing the sim's on a damped spring this stiff (units.ts drift), its sway growing with its speed.
   */
  inertia?: number;
  /** How fast it turns to its way (radians a second; units.ts TURN_SPEED else): a slow one sweeps wide through its turns
   * (Gaïa, the user 04/12). Render only. */
  turn?: number;
  /** How far its body may trail its place (tiles; units.ts DRIFT_MAX else): a big one swings wider. */
  lag?: number;
  /** Its spring's damping (units.ts drift; 1, no overshoot, else): under 1 it sails a little past where it stops and
   * settles back (the Esprits, the user 05/12). */
  bounce?: number;
  /**
   * float: a skirt that rests on the ground (Gaïa's forest, 03/12): it never dips nor tilts, so its edge stays on the
   * ground; only the body above the waist breathes and leans into its way.
   */
  rooted?: boolean;
  /**
   * The marked cloth (`_cape`, tools/meshy/thor-capemask.py) on a chain of three bones down the back, from where it
   * leaves the shoulders to its hem: it floats, a slow wave running down it, and flies back as the walker goes
   * (Thor, the user, 06/12: « une cape qui flotte »).
   */
  flutter?: boolean;
  /** How freely that cape moves (1 by default): its sway and wave this many times wider, each joint further behind the
   * one above and slower to follow (Apollon B, the user 16/12: « fluidifier le mouvement de sa cape qui reste très rigide »). */
  cloth?: number;
  /** The cape's sway and wave (flutter) this many times the common one: a supple cloth (Athéna, 16/12: « rendre la
   * cape un peu moins rigide »). */
  capeSway?: number;
  /** The cape falls as one panel from its top joint: the joints below it kept straight, so no bend partway down (Isis,
   * the user 18/12: « la cape fait une espèce de coude aux deux tiers de la hauteur au lieu de tomber en un pan unique »). */
  capePan?: boolean;
  /** The forearms' whole bindings (`grasp` elbow to fist, default 0.3; `fore` elbow to hand, default 0.17) this far round
   * their line: with `armLow` under the elbows, the armour at the hip beside the fist stays on the body (Athéna, 16/12:
   * « son armure est attachée à l'avant-bras et se distord »). */
  armR?: number;
  /**
   * The robe's middle panels, before and behind, between the legs (`_robe`, below the hips): each on two bones, at the
   * hips and at the knees. Walking they go as the legs between them did (half each); as Thor kneels to strike
   * (units.ts hammer) the front one follows the forward thigh and falls again from the knee, the back one the back leg
   * down to the ground (the user, 11/12: « la robe reste trop droite lorsque Thor se penche pour frapper »).
   */
  skirt?: boolean;
  /** The robe's share of each shin eased over a band this far above and below the knee (default 0.1), not creased there. */
  flow?: number;
  /** How much of the shins' share the robe gives up (0 to 1): its folds run straight from the hips to the hem as the
   * knees bend, the whole skirt swung as one (Athéna, 16/12: « plus de fluidité dans le mouvement de la jupe … des
   * distorsions un peu étranges en milieu de jupe »). */
  flowCut?: number;
  /**
   * A body of loose stones (the Golem D3, the user 06/12: "pierres taillées" that roll as it walks): each stone, its
   * vertices marked by the model (`_stone`, its number from 1, tools/blender/dieux/golem_d3.py), bound whole to a
   * bone of its own under the bone it mostly sat on. Each step ("avalanche"): compact as the foot lands, the stones
   * part by `gap` (model units) as it walks and each turns slowly on itself, its own axis and pace (the user 06/12:
   * "rotations indépendantes", "plus lentement, et en continu"); standing, they float a little. `turn` (radians), if
   * set, holds each stone's turn within ±turn, rocking to and fro instead of turning round (big stones, whose backs
   * would show, the user 08/12).
   */
  stones?: { gap: number; turn?: number };
}

/**
 * The Dieux's silhouettes (tools/blender/dieux, and the image-to-3D Minotaure and Gaïa), read off their models:
 * legs below `hip`, robes on the gods, wings and arms beyond their x.
 */
/** Share of a planted gait's cycle a foot stays on the ground. */
const STANCE = 0.6;

/**
 * Osiris v10's validated walk (the user 16/12, walk v5: Meshy's walk on him, branch claude/osiris-3d-methode-thor
 * ea52d49e), sampled for Apollon B (the user 16/12: « Reprendre la marche d'Osiris »): his left ankle ahead (+) and
 * below his left hip joint, 24 samples a cycle, and his hip joint's rise, in shares of that joint's height over his
 * planted ankle (0.765 of his 1.9); his body's run, 1.6 of it a cycle (CLIP_STRIDE 3.6 at his drawn height).
 */
const OSIRIS_GAIT = { stride: 1.6, foot: [[-0.0577,0.9114],[0.1232,0.983],[0.312,0.9942],[0.4679,0.9463],[0.561,0.8938],[0.5544,0.8975],[0.5,0.9282],[0.4348,0.9506],[0.3453,0.9507],[0.2599,0.9559],[0.183,0.9694],[0.1088,0.9911],[0.0322,1.0095],[-0.0476,1.0234],[-0.1272,1.0279],[-0.2069,1.0234],[-0.2881,1.0068],[-0.3675,0.9857],[-0.4495,0.9506],[-0.518,0.9106],[-0.5493,0.8471],[-0.5102,0.7816],[-0.4223,0.7521],[-0.3122,0.7777]], bob: [0.0425,0.0529,0.0458,0.0216,-0.008,-0.0281,-0.0396,-0.0441,-0.048,-0.0437,-0.0306,-0.0088,0.0122,0.0269,0.0315,0.0285,0.0162,-0.0011,-0.0227,-0.0378,-0.0463,-0.0383,-0.0237,-0.0011] };
export const RIGS: Record<string, RigSpec> = {
  // Gods: robed, legs under the robe; their circle on the ground.
  // Feet planted on all but Gaïa (the user, 03/12: they slid, the body going on while a foot was down).
  // Thor of 10/12 (the user: « générer une alternative à partir des planches 2D »): Meshy t2.5 from the face view of the
  // painted board v2 (tools/meshy/thornouveau.py), since 10/12 in the armour of board 5 (thorarmure.py: its fist where the
  // robe's was, within 0.05; the rest of the rig kept), his cloth cape in the team colour on its chain (flutter,
  // tools/meshy/thornouveau-cape.py; the user 11/12: « la cape simple blender », « la couleur joueur »). His
  // shoulders at 2.95, arms beyond the chest (|x| 0.45); his hammer a part of its own, whole on arm 1 (his right hand,
  // -x): the shaft upright in his fist at (-0.86, 2.39, 0.59), held out before him, the forearm level back to the
  // elbow at (-0.8, 2.42, -0.04); the left hand open by the thigh, out from it and forward, its elbow at (0.82, 2.42,
  // -0.02) (the armour's gauntlets, measured on thorarmure.py's model). Hips and knees as before.
  thor: { kind: 'walk', hip: 1.25, top: 4.1, blend: 0.25, swing: 0.3, arms: [0.45, 2.95, 3.5], armZ: -0.15, armSwing: 0.4, freeSwing: 0.8, props: { marteau: 1 }, grip: [-0.86, 2.39, 0.59], grasp: [-0.8, 2.42, -0.04], pivot: 0.12, grounded: true, plant: true, reach: 0.6, knee: 0.62,
    // the free arm in against the body, its hand let down, its elbow bending through the walk (no stiff stick, 10/12)
    hands: [[1, -0.86, 2.39, 0.59, 0.22], [0, 1.07, 1.9, 0.3, 0.2]], elbowSwing: 0.4, armsDown: 0.22, foreRest: 0.4,
    fore: { arm: 0, elbow: [0.82, 2.42, -0.02], hand: [1.07, 1.9, 0.3] }, heavy: true, flutter: true, skirt: true },
  // Odin E2 of 15/12 (the user: « Odin validé »), made as Thor (tools/meshy/odinarmure.py, odincape.py --echelle=0.853):
  // 3.41 high, Gungnir's point at 3.96; shoulders at 2.5, arms beyond |x| 0.43; Gungnir a part of its own, whole on arm 1
  // (his right hand, -x), through the fist at (-0.81, 1.85, 0.45), the forearm forward and down from the elbow at
  // (-0.66, 2.03, -0.03), its foot off the ground; the left arm hanging free. Skirt hem at 1.05, knees at 0.8, just
  // under it (at 0.55, mid-calf, the leg bent there, the user 15/12: « la jambe n'est pas censée plier en plein milieu du
  // molet »); his cloth cape on its chain (flutter).
  odin: { kind: 'walk', hip: 1.05, top: 3.41, blend: 0.25, swing: 0.3, arms: [0.43, 2.5, 3.0], armZ: -0.08, armSwing: 0.25, freeSwing: 0.75, props: { lance: 1 }, grip: [-0.806, 1.846, 0.452], grasp: [-0.657, 2.03, -0.03],
    // Upright, shoulders and elbows moving a little at each step (the user 15/12: « Il ne faut pas qu'il se penche en
    // avant en marchant. Les épaules et les coudes doivent légèrement bouger lorsqu'il marche. »): the free left arm
    // (+x) bent at its elbow on a forearm of its own, the spear arm's forearm with it.
    // A longer stride, so slower steps at the same pace (the user 15/12: « il faut augmenter un peu la foulée pour que
    // l'animation soit plus lente. Là, il donne l'impression de faire des tout petits pas. », then « Ralentir encore l'animation de marche. »): 2.8 a cycle
    // at his pace, from reach 0.55 and each foot down 0.52 of it (duty), so the back foot leaves as the front one lands and
    // the leg he stands on stays straight (« La jambe se tord bizarrement lorsque le pied se pose », 15/12); heel 0.08.
    upright: true, swingBack: 0.4, elbowSwing: 0.3, flexGrasp: true, fore: { arm: 0, elbow: [0.62, 2.12, -0.08], hand: [0.79, 1.5, 0.14] },
    hands: [[1, -0.806, 1.846, 0.441, 0.2]], grounded: true, heel: 0.08, duty: 0.52, halt: 0.3, plant: true, reach: 0.55, knee: 0.8, heavy: true, flutter: true, skirt: true },
  // Apollon B of 16/12 (the user: « Pour Apollon on garde le marbre »), made as Thor and Odin (tools/meshy/apollonb*.py):
  // 3.5 high; shoulders at 2.72, arms beyond |x| 0.39, behind z -0.3 his cape, quiver and sun disc stay with his back;
  // his bow a part of its own, whole on arm 1 (his right hand, -x), upright through the fist at (-0.613, 2.058, 0.239),
  // the forearm level and forward from the elbow at (-0.628, 2.09, -0.107); his left arm hanging, bent at the elbow
  // (fore), its hand by his thigh. Skirt hem at 1.45, knees at 1.0; his cloth cape on its chain (flutter). His head on a
  // bone of its own (his eyes on his foe as he draws: units.ts bowShotRig). Arms and elbows swinging with the walk (the user
  // 16/12: « Animer les épaules et les coudes pour accompagner la marche »), his left one more (« plus de mouvement du
  // bras gauche »). No arm weight below 1.95 (armLow; his left forearm by `fore`, his fist by `hands`): the skirt's side
  // flaps there, past |x| 0.39, went with the bow arm (the user: « Une texture de la jupe est attachée à l'arc »).
  apollon: { kind: 'walk', hip: 1.45, top: 3.5, blend: 0.25, swing: 0.3, arms: [0.39, 2.72, 2.95], armZ: -0.12, armBack: -0.3, armSwing: 0.2, freeSwing: 0.7, gait: OSIRIS_GAIT, armLow: 1.95,
    props: { arc: 1 }, grip: [-0.613, 2.058, 0.239], grasp: [-0.628, 2.09, -0.107], hands: [[1, -0.62, 2.05, 0.2, 0.2]],
    fore: { arm: 0, elbow: [0.51, 2.16, -0.15], hand: [0.69, 1.58, 0] }, elbowSwing: 0.25, bowTurn: Math.PI / 2,
    head: [2.97, -0.07, 0.25], grounded: true, plant: true, reach: 0.6, knee: 1.0, heavy: true, flutter: true, cloth: 2.2, skirt: true, ring: true },
  // Seth of board v5 (Meshy, 04/12): shoulders at 2.3, arms beyond |x| 0.4; his forked sceptre a part of its own, whole
  // on arm 1 (his right hand, -x), the fork on the ground before his right foot at rest.
  seth: { kind: 'walk', depth: 0.4, hip: 1.2, blend: 0.25, swing: 0.3, arms: [0.4, 2.3], armSwing: 0.4, props: { sceptre: 1 }, grip: [-0.72, 1.32, 0.08], plant: true, reach: 0.6, knee: 0.8, ring: true },
  // Athéna B3 v18 of 16/12 (the user: « Athena validée »), made as Thor (tools/meshy/athena-*.py, athena-jeu.py at the
  // old Athéna's height, 3.588 to her crest): her long robe to the ground, her cloth cape on its chain (flutter); the
  // spear a part of its own, whole on arm 1 (her right hand, -x), through the fist at (-0.69, 2.05, 0.36), the forearm
  // forward from the elbow at (-0.51, 2.24, 0); the shield a part of its own on her left forearm (arm 0's `fore`), its
  // fist at (0.66, 2.03, 0.3), the forearm bent forward from the elbow at (0.47, 2.29, -0.05). Her walk her own, from
  // Odin's validated one (the user 15/12: « Ne généralise pas la marche »): upright, shoulders and elbows moving a
  // little at each step, a long stride at a slow pace, feet planted, a halt that steps in.
  athena: { kind: 'walk', hip: 1.3, top: 3.588, blend: 0.45, swing: 0.3, arms: [0.35, 2.68, 3.1], armSwing: 0.25, freeSwing: 0.6, props: { lance: 1, bouclier: 0 },
    grip: [-0.688, 2.048, 0.355], grasp: [-0.506, 2.241, 0], upright: true, swingBack: 0.4, elbowSwing: 0.25, flexGrasp: true,
    fore: { arm: 0, elbow: [0.465, 2.293, -0.052], hand: [0.663, 2.027, 0.3] }, hands: [[1, -0.688, 2.048, 0.355, 0.15], [0, 0.663, 2.027, 0.3, 0.15]],
    grounded: true, heel: 0.08, duty: 0.52, halt: 0.3, plant: true, reach: 0.55, knee: 0.75, heavy: true, flutter: true, skirt: true, ring: true, hem: 0.85, capeSway: 2, armLow: 2.2, armR: 0.16, settle: 10, flow: 0.4, flowCut: 0.7 },
  // Isis cc0-v5 of 18/12 (the user: « Isis validée »; tools/meshy/isis-jeu.py), 3.55 to her crown: shoulders at 2.62,
  // arms beyond |x| 0.36 (marked `_arm`, the CC0 hand and its cuff floor whole on her right arm); the ankh upright in her
  // raised right fist, whole on arm 1 (-x), her golden wings hung down the outside of her arms, each whole on its arm
  // (worn: the left arm still free); her robe under the belt on its skirt bones (`_robe`), her cloth cape (`_cape`) on its chain.
  // Her walk Athéna's of 16/12 on her measures (the user 18/12 on Frigg's: « La marche est bizarre. Reprendre celle
  // d'Athena ? »): upright, a long stride at a slow pace, feet planted, a halt that steps in, the robe evened out at the
  // hem and swung as one, the cape supple. Her left arm let down closer to her body, swinging very little at both its
  // shoulder and its elbow (`fore`, bound tight to the forearm by armR: « Rapprocher le bras gauche du corps, le faire
  // bouger un tout petit peu en articulant à la fois l'épaule et le coude »); the ankh's arm barely moving. No arms
  // raised as she starts to fight (fightRaise: « un mouvement de l'épaule avant le mouvement d'attaque »).
  // Then (18/12 on v2: « La marche est OK mais les pieds se tordent », « la cape fait une espèce de coude aux deux tiers
  // de la hauteur ») each foot whole on a foot bone of its own (`_foot`, RigSpec.foot: shared by both legs' wide blend,
  // it twisted), and the cape one panel from its top joint (capePan).
  isis: { kind: 'walk', hip: 1.4, top: 3.55, blend: 0.45, swing: 0.3, arms: [0.36, 2.62], armSwing: 0.12, freeSwing: 0.25, props: { ankh: 1, aile_d: 1, aile_g: 0 }, worn: ['aile_d', 'aile_g'],
    upright: true, swingBack: 0.4, elbowSwing: 0.2, armsDown: 0.05, fore: { arm: 0, elbow: [0.46, 1.95, -0.11], hand: [0.53, 1.45, -0.03] }, armR: 0.08, fightRaise: 0, steady: true, capeOff: 0.15,
    grounded: true, heel: 0.08, duty: 0.52, halt: 0.3, plant: true, reach: 0.36, knee: 0.8, heavy: true, flutter: true, capePan: true, skirt: true, ring: true, hem: 0.85, capeSway: 2, settle: 10, flow: 0.4, flowCut: 0.7,
    // (27/12: a shorter step, reach 0.36 for Athéna's 0.55: any longer, the back shin came out behind the robe)
    foot: { ankle: [0.12, 0], heel: -0.19, toe: 0.32, flex: 0.3 } },
  // Hadès v16 of 15/12 (the user: « Validé »; xcraft-revues/dieux/hades/3d-1512, tools/meshy/hades*.py), 2.95 to the
  // hood: shoulders at 2.2, arms beyond |x| 0.42 (marked `_arm`, forearms and fists `_fore`); his bident a part of its
  // own, whole on arm 1 (his right hand, -x), through the gods' common fist at (-0.593, 1.811, 0.51), the forearm
  // forward from the elbow at (-0.571, 1.848, 0.131); the left arm hanging free, bent at its elbow (0.621, 1.742,
  // -0.093). Knees at 0.8 under the robe, the robe on its skirt bones, his cloth cape on its chain (flutter).
  // His walk is Thor's (the user 15/12, on Hadès's own walk: « Reprendre la marche de Thor. »): Thor's walk settings,
  // copied (blend, swing, the arms' and elbows' swing, the free arm let down and its forearm, pivot, the grounded and
  // planted stride, heavy), on Hadès's own measures (hips, knees, shoulders, grip, elbows, hands). Then (the user 16/12:
  // « Diminuer la foulée, ne pas se pencher en avant. ») a shorter step (reach 0.5, Thor's 0.6) and the chest upright; then (« réduire le balancement des épaules ») half
  // Thor's turn on the planted foot (pivot 0.06), the chest turning with it. Then (« il dépose le pied à plat ») a
  // foot that rolls, heel to toes (RigSpec.foot: his boot's ankle, heel and toe). Then (16/12: « Pas de balancement du
  // torse. Le pied doit attaquer la marche par le talon. », « les pied transpercent la cape par l'arrière ») no turn on
  // the planted foot (pivot) nor roll (steady), the toes well up as the heel lands (strike 0.5) and less heel lifted
  // behind (push 0.3), the cape held back off the heels (capeOff). Then (16/12: « Eviter le petit tremblement à chaque
  // pas. Relever légèrement la tête. », « fluidifier le mouvement de la cape ») the hips' height eased (settle: the
  // ankle's rise at each heel strike jolted them), the hood raised on a bone of its own (head, headUp), the cape flowing.
  // Then (16/12, a try, v7 c81bc76f kept as the fallback: « je tenterais bien de reprendre celle d'Osiris ») Osiris's walk as
  // Apollon B took it (gait: OSIRIS_GAIT, his ankles' path and his hips' rise), the foot still rolling heel to toes.
  // Then (16/12 on v8: « faire bouger également l'épaule gauche pour donner de la mobilité à la partie haute du bras »)
  // his free left arm swung more from the shoulder (freeSwing 1.4, was Thor's 0.8).
  // Then (16/12 on v9: « Réduire le mouvement de l'avant bras en marche. Rapprocher le bras gauche du corps. ») the
  // forearms bent less at each step (elbowSwing 0.15, was 0.4) and the left arm let down closer (armsDown 0.3, was 0.22),
  // swung back half as far (swingBack 0.5): closer, its fingers went through the cape's edge behind.
  // Then (16/12 on v10: « Encore moins de mouvement de l'avant bras ») elbowSwing 0.05.
  // Then (16/12 on v11: « Il doit y avoir un peu de jeu au niveau du coude, de manière à ce que le bras ne donne pas
  // l'impression d'être un long bâton ») the forearm left a little bent (foreRest 0.2, was 0.4) and elbowSwing 0.08.
  // Then (16/12 on v12: « Le coude gauche doit légèrement se plier pendant la marche ») elbowSwing 0.2, the bend seen with the step.
  // Then (16/12 on v13: « Il faut que l'angle du coude change davantage, là ça c'est imperceptible ») elbowSwing 0.6, the
  // bident's elbow kept as in v13 (heldFlex 0.17: 0.6 × 0.17 ≈ 0.2 × 0.5).
  // Then (16/12 on v14: « Il faut maintenant réduire le mouvement de l'avant bras ») elbowSwing 0.4, between v13's
  // unseen 0.2 and v14's 0.6, the bident's elbow still as in v13 (heldFlex 0.25: 0.4 × 0.25 = 0.2 × 0.5).
  // Then (16/12 on v15: « Quand le pied gauche avance, il faut que le coude aille légère vers l'arrière par rapport à
  // l'épaule ») the left arm swung back further, its elbow behind the shoulder (swingBack 0.9, was 0.5).
  // Then (16/12 on v16: « Ok maintenant, réduire le mouvement de l'avant bras de Hades ») elbowSwing 0.28, the bident's
  // elbow still as in v13 (heldFlex 0.36: 0.28 × 0.36 ≈ 0.2 × 0.5).
  hades: { kind: 'walk', hip: 1.35, blend: 0.25, swing: 0.3, arms: [0.42, 2.2], armSwing: 0.4, freeSwing: 1.4, props: { bident: 1 }, grip: [-0.593, 1.811, 0.51], grasp: [-0.571, 1.848, 0.131], grounded: true, plant: true, reach: 0.5, knee: 0.8, upright: true,
    foot: { ankle: [0.15, -0.07], heel: -0.3, toe: 0.22, strike: 0.5, push: 0.3 }, steady: true, capeOff: 0.3,
    settle: 10, head: [2.5, -0.06, 0.22], headUp: 0.12, capeFlow: true,
    hands: [[1, -0.593, 1.811, 0.51, 0.16]], elbowSwing: 0.28, heldFlex: 0.36, armsDown: 0.3, swingBack: 0.9, foreRest: 0.2,
    fore: { arm: 0, elbow: [0.621, 1.742, -0.093], hand: [0.839, 1.334, -0.012] }, heavy: true, flutter: true, skirt: true, gait: OSIRIS_GAIT },
  // Frigg v14 of 16/12 (the user: « OK pour Frigg »; xcraft-revues/dieux/frigg/3d-v14, tools/meshy/frigg-*.py, in game by
  // frigg-jeu.py at the old Frigg's size, 3.6 to the diadem's wings): shoulders at 2.88, arms beyond |x| 0.44; her staff
  // a part of its own (`baton`), whole on arm 1 (her right hand, -x), through the gods' common fist at (-0.475, 2.16,
  // 0.372), the forearm forward from the elbow at (-0.387, 2.142, 0); the left arm hanging free, bent at its elbow
  // (0.474, 2.384, 0.008). Her robe on her legs (no skirt bones: the user, 16/12, « ses pieds donnent l'impression de ne
  // pas marcher »), her feet rolled (RigSpec.foot, Hadès's of 16/12), her Meshy cape (`_cape`, its blue behind her) on its chain.
  // Her own walk (« Ne généralise pas la marche »): Hadès's of 16/12 on her measures, so the user's notes on the gods'
  // walks hold from the start: upright, a moderate stride (reach 0.5), the shoulders turned little on the planted foot
  // (pivot 0.06); the arms swung less than his (Odin's 0.25, the free one 0.3), her left arm already hanging (no
  // armsDown nor foreRest).
  frigg: { kind: 'walk', hip: 1.6, blend: 0.4, depth: 0.35, swing: 0.3, arms: [0.44, 2.88], armSwing: 0.25, freeSwing: 0.3, props: { baton: 1 }, grip: [-0.475, 2.16, 0.372], grasp: [-0.387, 2.142, 0], pivot: 0.06, grounded: true, plant: true, reach: 0.5, knee: 0.95, upright: true,
    hands: [[1, -0.475, 2.16, 0.372, 0.16]], elbowSwing: 0.15, fore: { arm: 0, elbow: [0.474, 2.384, 0.008], hand: [0.487, 1.515, 0.12] }, heavy: true,
    foot: { ankle: [0.14, 0.05], heel: -0.12, toe: 0.38 },
    // (the user 16/12: « moins de balancement de torse », « Moins d'acoup lorsqu'elle pose le pied »: the hips dropped to
    // the landing foot and sprang off it in a thirtieth of a second, now eased; then « Encore moins de balancement. Moins
    // de mouvement du bras gauche »: the roll a quarter, the free left arm's swing and both elbows' bend halved)
    rock: 0.25, settle: 6 },
  // Gaïa X-D (Meshy t2.5, tools/meshy/gaia-xd.py, 03/12), 3.5 high, 0.85 of Thor: shoulders at 2.8, arms apart from the
  // torso past |x| 0.38; her hands hang low beside the bell, so the arms are cut above it (hip 2.0) and only their upper
  // part sways. Weighty (the user 04/12): she gathers way, halts and sweeps through her turns slowly (inertia, turn, lag).
  gaia: { kind: 'float', hip: 2.0, arms: [0.38, 2.8], armBack: -0.15, rooted: true, inertia: 1.6, turn: 2.2, lag: 1.1 },
  // Their troops.
  // The marble and gold Nain (2026-11-29, recherches-visuelles/dieux/concepts/nain-marbre): shield on arm 0 (+x),
  // hammer on arm 1.
  // Its feet planted (the user, 2026-11-29: it slid, its legs too slow for the ground it covered), stepping wide.
  // Its short legs at 2.8 tiles/s stepped six times a second, tiny steps (the user, 2026-12-03: still sliding): it
  // runs, both feet up between steps, each stride as long as the ground it covers. Then half that pace (the user,
  // 2026-12-03), strides twice as long: each foot down a fifth of the cycle, bounding. Then a little quicker (the
  // user, 0.9.215): strides 1.22, not 1.6, so 23 % more steps at the same speed, each still as long as the ground covered.
  // Then each foot down longer (backlog 171, 04/12: his feet seemed to slide), a quarter of the cycle instead of a fifth,
  // the leg reaching further to cover it; stride and pace unchanged.
  nain: { kind: 'walk', hip: 0.22, blend: 0.06, swing: 0.75, plant: true, reach: 0.85, stance: 0.26, stride: 1.22, sole: [-0.1, 0.13], armSwing: 0.5, armsIn: 0.36, arms: [0.22, 0.55], props: { bouclier: 0, marteau: 1 }, stocky: true },
  // Longer strides, the torso rolling with them (the user, 03/12).
  // Its arms cut off whole (tools/meshy/armsplit.py; the user, 04/12: "des bouts restent collés au corps", holes
  // where the runtime cut dropped triangles), turning about their shoulders behind the chest.
  // A more human walk (Adrien 22/12, backlog 536): hips raised to the thighs' top, knees bending, feet planted and rolled
  // heel to toe, the weight swaying from foot to foot with the shoulders rolling against it, the arms swung wider; the
  // Minotaure Roi likewise. Rest pose, blow and pace unchanged.
  // Then (the user 23/12: « ralentir l'animation de marche et faire comme pour le nain ») the steps half as frequent
  // (higher hips, longer reach, shorter stance: the planted feet keep the ground at the same speed) and the chest
  // turned with them as the Nain's (twist). Then (the user 23/12: « Il se balance trop. ») the hips' shift, the chest's
  // roll and its turn cut back; the cadence kept. Then (« j'ai l'impression que les pieds s'enfoncent dans la terre »)
  // the ankles and hooves where the models have them, behind the knees, each set on its way over the ground (tread).
  // Then (the user 23/12: « La hache entre dans le sol. ») the axe arm carried forward and a little out, swinging less:
  // the low blade, which touched the ground at rest, stays over it and clear of the front leg (carry).
  // Then (the user 23/12: « Donne un peu plus de mobilité aux épaules dans la marche, et aux coudes. ») both arms
  // swinging a little more, their elbows bending after them (elbows, elbowSwing); the rest as it was.
  minotaure: { kind: 'walk', hip: 0.65, knee: 0.33, blend: 0.12, swing: 0.5, stride: 2.4, plant: true, grounded: true, reach: 0.75, heel: 0.06, duty: 0.45, halt: 0.3, settle: 10, sway: 0.6, roll: 0.06, twist: 0.2, heavy: true, foot: { ankle: [0.1, -0.3], heel: -0.43, toe: -0.08 }, tread: { lift: 0.16, ahead: 0.1 }, arms: [0.52, 1.32], armZ: -0.25, armSwing: 0.3, freeSwing: 0.7, elbows: { elbow: [0.57, 0.96, -0.24], hand: [0.56, 0.67, -0.05] }, elbowSwing: 0.4, heldFlex: 0.6, carry: [0.58, 0.1], props: { hache: 1, brasa: 0, brasb: 1 }, bare: true },
  // The Minotaure Roi (Meshy 7.1, board C, 07/12): its arms hang clear of the flanks (A-pose), beyond |x| 0.4 from the
  // shoulders at 1.38; its axe, with the fist round the haft, a part of its own on arm 1 (its right hand, -x).
  minotaureroi: { kind: 'walk', hip: 0.65, knee: 0.33, blend: 0.12, swing: 0.5, stride: 2.4, plant: true, grounded: true, reach: 0.75, heel: 0.06, duty: 0.45, halt: 0.3, settle: 10, sway: 0.6, roll: 0.06, twist: 0.2, heavy: true, foot: { ankle: [0.1, -0.14], heel: -0.24, toe: 0.065 }, tread: { lift: 0.16, ahead: 0.05, drawn: 1.18 }, arms: [0.4, 1.38], armSwing: 0.2, freeSwing: 0.7, elbows: { elbow: [0.52, 0.96, -0.13], hand: [0.58, 0.68, 0.05] }, elbowSwing: 0.4, heldFlex: 0.6, carry: [0.58, 0.1], props: { hache: 1 } },
  // The fiche unités v11 models (Meshy t2.5; 03/12), measured on them: the Élémentaires are genies,
  // no legs, their waist at the gold ring, their thick arms hanging beyond the chest.
  // Longer strides, the torso rolling with them (the user, 03/12). Then feet planted (the user, 03/12: they slid, the
  // body going on while a foot was down), the Titan swaying hard from one foot to the other.
  titan: { kind: 'walk', hip: 0.6, blend: 0.1, swing: 0.55, stride: 2.4, plant: true, reach: 0.7, sway: 2.3, roll: 0.12, arms: [0.45, 1.35], heavy: true, props: { baton: 1 } },
  // The stocky Immortel of the eq-0512 board (immortel-inca/turnaround-droit, Meshy t2.5, the user 08/12): legs from
  // the loincloth's hem, 0.62; its arms cut off whole (armsplit.py) from shoulders at 1.42 beyond |x| 0.22.
  immortel: { kind: 'walk', hip: 0.62, blend: 0.12, swing: 0.6, stride: 2.0, plant: true, reach: 0.7, sway: 1, armSwing: 0.9, arms: [0.22, 1.42], props: { brasa: 0, brasb: 1 }, bare: true },
  // The Golem of the eq-0512 board (golem-final/ceinture, Meshy 7.1, tools/meshy/golemstones.py, the user 08/12),
  // squat: legs pivot under the belt, 0.85; shoulders at 1.42 beyond |x| 0.38; its long arms hang to fists by the
  // knees (limb, each arm whole to its fist); each of its 24 stones, a solid, on a bone of its own, parting and rocking
  // ±30° as it walks (the user 08/12: turned round, the big stones showed their backs), but for its feet and hands,
  // kept with their limbs (the user 08/12: the feet went under the ground).
  golem: { kind: 'walk', hip: 0.85, blend: 0.12, swing: 0.3, heavy: true, plant: true, reach: 0.5, arms: [0.38, 1.42, 1.62], armSwing: 0.35,
    limb: [0.48, 1.42, 0, 0.55, 0.42, 0.15, 0.2], stones: { gap: 0.17, turn: Math.PI / 6 } },
  pretresse: { kind: 'walk', hip: 0.42, blend: 0.12, swing: 0.14, plant: true, arms: [0.11, 0.7] },
  // Light and floating (the user, 05/12): it gathers way, sails a little past where it stops, held close to its place.
  esprit: { kind: 'float', hip: 0.35, arms: [0.12, 0.45], inertia: 9, lag: 0.35, bounce: 0.6 },
  // Its sword a rigid piece on the hand holding it (tools/meshy/heldprop.py), that hand nearer the body than the arms'
  // line, so the whole arm bound to its bone (the user, 03/12: the sword stayed, the shape stretched).
  fantome: { kind: 'float', hip: 0.3, arms: [0.12, 0.42], inertia: 5, props: { epee: 1, brasa: 0, brasb: 1 }, bare: true },
  // Its arms cut off as pieces of their own too (armsplit.py; the user, 03/12: its texture still tore at the waist).
  elembase: { kind: 'float', hip: 0.6, arms: [0.3, 0.85], inertia: 4, props: { brasa: 0, brasb: 1 } },
  // Its arms cut off whole (armsplit.py; the user, 04/12: its fist left behind at the hem read as a second leg).
  elementaire: { kind: 'float', hip: 0.6, arms: [0.27, 0.85], inertia: 4, props: { brasa: 0, brasb: 1 }, bare: true },
  // Its arms cut off whole too (armsplit.py; the user, 04/12: "le bras droit est divisé en deux"), its spinning-top tail
  // gone (tipcut.py, a rounded end).
  elemeau: { kind: 'float', hip: 0.55, arms: [0.27, 0.8], inertia: 4, props: { brasa: 0, brasb: 1 }, bare: true },
  // Its arms cut off its flanks as pieces of their own (tools/meshy/armsplit.py; the user, 03/12: fused to the body,
  // no weight could part them), each carried whole on its bone.
  elemterre: { kind: 'float', hip: 0.5, arms: [0.3, 0.75], heavy: true, inertia: 3, props: { brasa: 0, brasb: 1 } },
  elemair: { kind: 'float', hip: 0.55, arms: [0.28, 0.8], inertia: 4 },
  // The violet Walkyrie (03/12): wings from behind the shoulders, her spear held low stays with the arm.
  // Her spear arm cut off as a piece of its own (armsplit.py ONLY=brasb), the spear in its fist on a haft of its own:
  // she draws it back over her shoulder and hurls it (the user, 04/12: "un vrai mouvement de bras"; units.ts STRIKES).
  walkyrie: { kind: 'fly', hip: 0.35, wings: [0.2, 0.55], swing: 0.3, arms: [0.14, 0.55], props: { lance: 1, brasb: 1 }, grip: [-0.25, 0.33, 0.03], bare: true },
  // Its Blender model (sources-3d/corbeau-695, backlog 695): a body 0.55 to 0.72 high, wings hinged at the shoulders
  // (0.685) from the body's flank at 0.08 out, whole up to their raised wrists.
  corbeau: { kind: 'fly', hip: 0.5, wings: [0.08, 0.685, 0.8] },
  // The Humains' Plésiosaure (its Rodin model, made symmetric by tools/meshy/plesiosym.py): its whole wings from its
  // shoulders out, at any height, weighted softly into its flanks.
  plesiosaure: { kind: 'fly', hip: 0.1, wings: [0.15, 0.22, 0.8], glide: true,
    // its crossbow under its belly, level, its mouth forward along +z: the crown and its fork, the crossbow at its
    // trunnions, its bow's two arms from their iron plate out, its string's middle (plesiobow.ts)
    pieces: [
      { name: 'couronne', at: [0, 0.058, -0.085] },
      { name: 'fourche', at: [0, 0.058, -0.085], parent: 'couronne' },
      { name: 'arbalete', at: [0, -0.03, -0.085], parent: 'couronne' },
      { name: 'arc_g', lo: [-0.2, -0.08, -0.02], hi: [-0.032, 0.01, 0.09], at: [-0.027, -0.034, 0.055], parent: 'arbalete', ease: 0.004 },
      { name: 'arc_d', lo: [0.032, -0.08, -0.02], hi: [0.2, 0.01, 0.09], at: [0.027, -0.034, 0.055], parent: 'arbalete', ease: 0.004 },
      { name: 'corde', lo: [-0.012, -0.04, -0.06], hi: [0.012, 0.01, -0.03], at: [0, -0.02, -0.045], parent: 'arbalete', ease: 0.004 },
    ] },
  jormungandr: { kind: 'serpent', hip: 0.2 },
  // The uprooted Yggdrasills (tools/meshy/yggmob.py): the roots below the trunk's foot crawl, the trunk and crown stay.
  // Tentacles reaching far (the user, 04/12); as in a45b2c13, short steps of straight roots: stride 1.2, no arch nor curl.
  branchemob: { kind: 'roots', hip: 0.42, trunk: 0.3, soft: 1, waist: 1.0, stride: 3, arch: 0.35, curl: 0.5, tentacles: 9 },
  protecteurmob: { kind: 'roots', hip: 0.42, trunk: 0.3, stride: 3, arch: 0.35, curl: 0.5, tentacles: 8 },
  // The Furieux E3a (tools/blender/dieux/furieux_e3a.py, 09/12): a screaming tree with neither arms nor legs (the user:
  // « on reconnaît trop un corps et puis 2 jambes »), so it crawls like the uprooted Yggdrasills, on the roots its trunk
  // flares into below 0.8 (from 0.75 out of its axis; they spread to 1.25), its trunk and crown carried along.
  // Its trunk rocks as it goes; it turns slowly, not on the spot as soon as it is uprooted (the user, 09/12).
  // The planted one, for its strike only (units.ts furieuxStrike): its trunk leans to its foe over its roots and socle,
  // which never move (the user, 09/12: « un mouvement de l'ensemble du furieux pour montrer son engagement »).
  furieux: { kind: 'roots', hip: 0.75, trunk: 0.6, tentacles: 7, sway: 0.13 },
  furieuxmob: { kind: 'roots', hip: 0.8, trunk: 0.7, stride: 3, arch: 0.35, curl: 0.5, tentacles: 7, sway: 0.08, turn: 1.5 },
};

const TANGENT = new Vector3();
const UP = new Vector3(0, 1, 0);
const YAW = new Quaternion();
const TIP = new Vector3();
const STEP = new Vector3();
const BEND = [new Quaternion(), new Quaternion(), new Quaternion()];

/** A made-up skeleton's bones, by role, found again on each copy by name. */
export interface Rig {
  spec: RigSpec;
  /** The bones' root, out of the scene: their matrices are worked out here (stepRig). */
  root: Object3D;
  hips: Object3D;
  torso: Object3D;
  legs: Object3D[];
  /** Each leg's shin (RigSpec.knee), or none. */
  shins: Object3D[];
  /** Each shin's foot (RigSpec.foot), or none. */
  feet?: Object3D[];
  arms: Object3D[];
  wings: Object3D[];
  segs: Object3D[];
  /** roots: each root's chain of bones, trunk to tip. */
  tents: Object3D[][];
  /** The props' hand and the shaft in it (RigSpec.grip), at rest at the same place. */
  grip?: Object3D;
  haft?: Object3D;
  /** The forearm (RigSpec.fore), under its arm. */
  fore?: Object3D;
  /** The props arm's forearm and fist (RigSpec.grasp), carrying the grip. */
  grasp?: Object3D;
  /** How far the props arm's forearm bends this frame, walking (RigSpec.elbowSwing; rad, about the model's x). */
  elbowFlex?: number;
  /** Each arm's forearm and hand (RigSpec.elbows), under its arm. */
  elbows?: Object3D[];
  /** Rest heights of hips and torso; gait phase; how much it walks (0..1); last place; ground speed; world size of a model unit. */
  rest: [number, number];
  phase: number;
  walk: number;
  /** The cape's stand-off while fighting, eased (flutter). */
  capeFight?: number;
  /** How far forward the chest leans in a pose of the view's own (units.ts hammer): the cape falls back from it. */
  capeDroop?: number;
  /** The hips' eased height (RigSpec.settle). */
  settled?: number;
  /** Each leg's lean as last walked (RigSpec.halt), and how long since it stopped (s). */
  strode?: number[];
  halt?: { from: number[]; t: number };
  at: [number, number] | undefined;
  speed: number;
  scale: number;
  seed: number;
  /** RigSpec.stones: each stone's bone, its rest place under its parent, the way it parts, its turn's axis and pace
   * (rad per rad of walk phase, signed), how far it has turned, its float's axis and phase, and the way it bobs. */
  stones?: { bone: Object3D; rest: Vector3; out: Vector3; axis: Vector3; pace: number; angle: number; wobble: Vector3; ph: number; lift: Vector3; held: boolean }[];
  /** The walk phase the stones last turned with. */
  stonePhase?: number;
  /** The head's bone (RigSpec.head). */
  neck?: Object3D;
  /** A glide flyer's wingbeat: its phase, amplitude and pace, its burst on setting off, and whether it was moving. */
  flap?: { ph: number; amp: number; rate: number; boost: number; was: boolean };
  /** The cape's chain (RigSpec.flutter), shoulders to hem. */
  capes?: Object3D[];
  /** The robe's panels (RigSpec.skirt): front at the hips, front at the knees, back at the hips, back at the knees. */
  skirt?: Object3D[];
}

/** A vertex where its rest pose puts it (procRig's bounds). */
const REST = new Vector3();

/** A calf's rings (addCalves): height from the ankle (0) up to under the robe (1), radius, how much longer than wide
 * (the lowest close the shoe where the robe was cut from it). */
const CALF = [[-0.3, 0.085, 1.5], [0, 0.07, 1.25], [0.25, 0.066, 1], [0.7, 0.08, 1], [1, 0.08, 1]];
const CALF_SIDES = 8;

/**
 * Feet marked by the model (`_foot`) and welded to the robe's hem (Isis, Frigg): the faces between a foot and
 * the robe, or the other foot, drew out into long blades at each step, with no leg above the foot (Adrien, 26/12,
 * « pieds qui s’allongent et apparaissent sans jambes »). Those faces taken out, and a plain calf added in the instep's
 * colour, from inside each foot up under the robe (to `top`). Gives the first added vertex, its ring its place after it / CALF_SIDES;
 * undefined for a mesh without both feet marked.
 */
export function addCalves(g: BufferGeometry, ankle: [number, number], top: number): number | undefined {
  const mark = g.getAttribute('_foot');
  if (!mark || !g.index) return;
  const pos = g.getAttribute('position');
  const n = pos.count;
  const feet = [1, -1].map((s) => Array.from({ length: n }, (_, i) => i).filter((i) => Math.sign(mark.getX(i)) === s));
  if (feet.some((f) => !f.length)) return;
  const ix: number[] = [];
  for (let t = 0; t < g.index.count; t += 3) {
    const [a, b, c] = [g.index.getX(t), g.index.getX(t + 1), g.index.getX(t + 2)];
    const s = Math.sign(mark.getX(a));
    if (s === Math.sign(mark.getX(b)) && s === Math.sign(mark.getX(c))) ix.push(a, b, c);
  }
  const rings = CALF.length;
  const added = 2 * rings * CALF_SIDES;
  const at = feet.map((f) => {
    // the ankle's middle, and the instep vertex whose colour the calf takes
    const near = f.filter((i) => Math.abs(pos.getZ(i) - ankle[1]) < 0.12);
    const xs = (near.length ? near : f).map((i) => pos.getX(i));
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const far = (i: number) => Math.hypot(pos.getX(i) - x, pos.getY(i) - ankle[0] - 0.05, pos.getZ(i) - ankle[1] - 0.08);
    return { x, skin: f.reduce((b, i) => (far(i) < far(b) ? i : b)) };
  });
  for (const [name, old] of Object.entries(g.attributes)) {
    const size = old.itemSize;
    const array = new (old.array.constructor as Float32ArrayConstructor)((n + added) * size);
    const a = new BufferAttribute(array, size, old.normalized);
    for (let i = 0; i < n + added; i++) {
      const foot = at[i - n < added / 2 ? 0 : 1];
      const from = i < n ? i : foot.skin;
      for (let k = 0; k < size; k++) a.setComponent(i, k, i >= n && name === '_foot' ? 0 : old.getComponent(from, k));
    }
    g.setAttribute(name, a);
  }
  const p = g.getAttribute('position');
  const normal = g.getAttribute('normal');
  let v = n;
  for (const { x } of at)
    for (const [r, [h, rad, long]] of CALF.entries())
      for (let k = 0; k < CALF_SIDES; k++, v++) {
        const a = (k / CALF_SIDES) * Math.PI * 2;
        p.setXYZ(v, x + Math.cos(a) * rad, ankle[0] + (h < 0 ? h * ankle[0] : h * (top - ankle[0])), ankle[1] + Math.sin(a) * rad * long);
        normal?.setXYZ(v, Math.cos(a), 0, Math.sin(a));
        if (r === rings - 1) continue;
        const next = v - k + ((k + 1) % CALF_SIDES);
        ix.push(v, v + CALF_SIDES, next, next, v + CALF_SIDES, next + CALF_SIDES);
      }
  g.setIndex(ix);
  return n;
}

/**
 * Turns a Dieux model into skinned meshes bound to a skeleton made from `spec` (one mesh per material still: no
 * draw call added). The bones stand apart from the scene, in the model's own frame, bound detached: every mesh of
 * every copy then draws with the same bind matrices, where bones in the scene made three send each mesh its own
 * (1 700 matrix uploads a frame in a battle of 160 Dieux, a third more render time). A copy (models.ts model) clones
 * the bones and binds its own skeleton; the view moves them and works out their matrices (stepRig).
 */
/** How far past each face of a RigSpec.pieces box its bone's hold is eased by default (model units). */
const PIECE_EASE = 0.035;

export function procRig(scene: Group, spec: RigSpec): void {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  const top = spec.top ?? box.max.y;
  const half = Math.max(-box.min.x, box.max.x);
  const node = (name: string, parent: Object3D | null, x: number, y: number, z = 0) => {
    const o = new Object3D();
    o.name = `grig_${name}`;
    // Bones hold positions relative to their parent: given here in the model's frame.
    o.position.copy(parent ? parent.worldToLocal(new Vector3(x, y, z)) : new Vector3(x, y, z));
    parent?.add(o);
    o.updateMatrixWorld(true);
    return o;
  };
  const root = node('root', null, 0, 0);
  const hips = node('hips', root, 0, spec.hip);
  // (a tree's at its trunk's foot, which it rocks about: RigSpec.sway)
  const torso = node('torso', hips, 0, spec.kind === 'roots' ? 0 : spec.hip);
  const bones: Object3D[] = [root, hips, torso];
  const legs: Object3D[] = [];
  const blend = spec.blend ?? half * 0.2;
  if (spec.kind === 'walk') for (const s of [1, -1]) legs.push(node(`leg_${legs.length}`, hips, s * blend, spec.hip));
  const shins = spec.knee ? legs.map((l, i) => node(`shin_${i}`, l, (i ? -1 : 1) * blend, spec.knee!)) : [];
  const feet = spec.foot ? shins.map((sh, i) => node(`foot_${i}`, sh, (i ? -1 : 1) * blend, ...spec.foot!.ankle)) : [];
  if (spec.kind === 'float') legs.push(node('leg_0', hips, 0, spec.hip));
  const neck = spec.head ? node('neck', torso, 0, spec.head[0], spec.head[1]) : undefined;
  const arms = spec.arms ? [1, -1].map((s, i) => node(`arm_${i}`, torso, s * spec.arms![0], spec.arms![1], spec.armZ)) : [];
  const wings = spec.wings ? [1, -1].map((s, i) => node(`wing_${i}`, torso, s * spec.wings![0], spec.wings![1])) : [];
  const pieces: Object3D[] = [];
  for (const pc of spec.pieces ?? []) pieces.push(node(pc.name, pieces.find((o) => o.name === `grig_${pc.parent}`) ?? torso, ...pc.at));
  const segs: Object3D[] = [];
  if (spec.kind === 'serpent') {
    let parent: Object3D = root;
    for (let i = 0; i < 5; i++) segs.push((parent = node(`seg_${i}`, parent, 0, box.min.y + ((top - box.min.y) * i) / 5)));
  }
  const tents: Object3D[][] = [];
  const angles: number[] = [];
  let reach = 0;
  if (spec.kind === 'roots') {
    // The roots: the directions round the trunk where most of the mesh below the foot lies, far from the axis.
    const low: Vector3[] = [];
    const v = new Vector3();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const a = o.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
        if (v.y < spec.hip * 0.8) low.push(v.clone());
      }
    });
    reach = Math.max(...low.map((q) => Math.hypot(q.x, q.z)));
    const BINS = 72;
    const hist = new Array<number>(BINS).fill(0);
    for (const q of low) {
      const r = Math.hypot(q.x, q.z);
      if (r > reach * 0.25) hist[Math.floor(((Math.atan2(q.z, q.x) / (Math.PI * 2) + 1) % 1) * BINS) % BINS] += r;
    }
    const soft = hist.map((_, i) => [-2, -1, 0, 1, 2].reduce((t, d) => t + hist[(i + d + BINS) % BINS] * (3 - Math.abs(d)), 0));
    const n = spec.tentacles ?? 8;
    const gap = Math.round((BINS / n) * 0.6);
    for (let k = 0; k < n; k++) {
      const i = soft.reduce((b, x, j) => (x > soft[b] ? j : b), 0);
      if (soft[i] <= 0) break;
      angles.push(((i + 0.5) / BINS) * Math.PI * 2);
      for (let d = -gap; d <= gap; d++) soft[(i + d + BINS) % BINS] = -1;
    }
    angles.sort((a, b) => a - b);
    // Each root's joints at a tenth, two fifths and seven tenths of the reach, as high as the mesh is there.
    const height = (a: number, r: number) => {
      const near = low.filter((q) => Math.abs(Math.hypot(q.x, q.z) - r) < reach * 0.12 && Math.abs(Math.atan2(Math.sin(Math.atan2(q.z, q.x) - a), Math.cos(Math.atan2(q.z, q.x) - a))) < Math.PI / n);
      return near.length ? near.reduce((t, q) => t + q.y, 0) / near.length : spec.hip * (1 - r / reach);
    };
    angles.forEach((a, i) => {
      let parent: Object3D = hips;
      tents.push([0.1, 0.4, 0.7].map((f, j) => (parent = node(`tent_${i}_${j}`, parent, Math.cos(a) * reach * f, height(a, reach * f), Math.sin(a) * reach * f))));
    });
  }
  // The props' hand, on the arm holding them, and the shaft sliding in it.
  const held = Object.values(spec.props ?? {})[0];
  const grasp = spec.grasp && spec.grip && arms[held] ? node('grasp', arms[held], ...spec.grasp) : undefined;
  const el = spec.elbows;
  const elbows = el ? arms.map((a, i) => node(`elbow_${i}`, a, (i ? -1 : 1) * el.elbow[0], el.elbow[1], el.elbow[2])) : [];
  const grip = spec.grip && arms[held] ? node('grip', grasp ?? elbows[held] ?? arms[held], ...spec.grip) : undefined;
  const haft = grip ? node('haft', grip, ...spec.grip!) : undefined;
  const fore = spec.fore && arms[spec.fore.arm] ? node('fore', arms[spec.fore.arm], ...spec.fore.elbow) : undefined;
  // The cape's chain: where the marked cloth leaves the back, a third and two thirds down, along its middle's depth.
  const capeAt = spec.flutter ? clothSpan(scene) : undefined;
  const capes: Object3D[] = [];
  if (capeAt) {
    let parent: Object3D = torso;
    for (const f of CAPE_JOINTS) capes.push((parent = node(`cape_${capes.length}`, parent, 0, capeAt.top + (capeAt.hem - capeAt.top) * f, capeAt.z(f))));
  }
  const skirt: Object3D[] = [];
  if (spec.skirt && spec.knee)
    for (let k = 0; k < 2; k++) {
      const top = node(`skirt_${skirt.length}`, hips, 0, spec.hip);
      skirt.push(top, node(`skirt_${skirt.length + 1}`, top, 0, spec.knee));
    }
  bones.push(...capes, ...skirt, ...(neck ? [neck] : []), ...legs, ...shins, ...feet, ...arms, ...wings, ...segs, ...tents.flat(), ...(grip ? [grip, haft!] : []), ...(fore ? [fore] : []), ...(grasp ? [grasp] : []), ...elbows, ...pieces);
  const shoulder = spec.fore && arms[spec.fore.arm] ? arms[spec.fore.arm].getWorldPosition(new Vector3()) : undefined;
  const along = shoulder && new Vector3(...spec.fore!.hand).sub(shoulder).normalize();
  const elbow = spec.fore && new Vector3(...spec.fore.elbow);
  const graspAt = grasp && new Vector3(...spec.grasp!);
  const graspTo = grasp && new Vector3(...spec.grip!);
  // The props arm's elbow split: the plane halfway between its upper arm's way and its forearm's. A ball round the
  // elbow took the upper arm's foot onto the forearm, which tore off with it as the forearm turned (the user, 08/12).
  const graspCut = graspAt && graspTo && new Vector3().subVectors(graspTo, graspAt).normalize().add(graspAt.clone().sub(arms[held].getWorldPosition(new Vector3())).normalize()).normalize();
  const q = new Vector3();
  // Asked many times a vertex: each bone's place found once (the bones are only ever added to, at the end).
  const places = new Map<Object3D, number>();
  const index = (o: Object3D) => {
    let at = places.get(o);
    if (at === undefined) {
      at = bones.indexOf(o);
      if (at >= 0) places.set(o, at);
    }
    return at;
  };
  const meshes: Mesh[] = [];
  scene.traverse((o) => void (o instanceof Mesh && !(o instanceof SkinnedMesh) && meshes.push(o)));
  const w = new Array<number>(bones.length);
  const p = new Vector3();
  const made: SkinnedMesh[] = [];
  for (const mesh of meshes) {
    // The packed attributes as they are (quantised normals): a skinned vertex is drawn in up to four passes a frame.
    const g = (mesh.geometry as BufferGeometry).clone();
    // Positions quantised (compress.sh: 16-bit, scaled back by the node) as floats first: moved by the node's matrix
    // in their own packed range, all past ±1 was clipped, and a body ran down to the ground in a column.
    const packed = g.getAttribute('position');
    if (packed.normalized || !(packed.array instanceof Float32Array)) {
      const f = new Float32Array(packed.count * 3);
      for (let i = 0; i < packed.count; i++) f.set([packed.getX(i), packed.getY(i), packed.getZ(i)], i * 3);
      g.setAttribute('position', new BufferAttribute(f, 3));
    }
    if (!mesh.matrixWorld.equals(new Matrix4())) g.applyMatrix4(mesh.matrixWorld);
    const calves = spec.foot && spec.knee ? addCalves(g, spec.foot.ankle, spec.knee * (spec.skirt ? 0.25 : 0.65)) : undefined;
    const pos = g.getAttribute('position');
    // Marked cloth (tools/meshy/thor-capemask.py): none of it on the arms, which swing in front of it.
    const cape = g.getAttribute('_cape');
    const fores = g.getAttribute('_fore');
    // The robe and its gold (`_robe`) never on the arms; the arms' skin (`_arm`) whole on them (tools/meshy/thor0812.py).
    const robes = g.getAttribute('_robe');
    const footSides = g.getAttribute('_foot');
    const armSkin = g.getAttribute('_arm');
    const n = pos.count;
    // Bytes: a few bones, weights to 1/255.
    const skinIndex = new Uint8Array(n * 4);
    const skinWeight = new Uint8Array(n * 4);
    // Each elbow's line from its shoulder to the palm, once a mesh, not once a vertex (most of the loading's rigging).
    const alongs = elbows.map((_, i) => {
      const m = i ? -1 : 1;
      return new Vector3(m * el!.hand[0], el!.hand[1], el!.hand[2]).sub(arms[i].getWorldPosition(new Vector3())).normalize();
    });
    // the piece this mesh is, whole (its node's name, or its parent's)
    const mine = (spec.pieces ?? []).findIndex((pc) => !pc.lo && (mesh.name.startsWith(pc.name) || !!mesh.parent?.name.startsWith(pc.name)));
    const rel = new Vector3();
    const bestV = [0, 0, 0, 0];
    const bestK = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      w.fill(0);
      weigh(spec, p, w, { root, hips, torso, neck, legs, arms, wings, segs, tents, angles, reach, index, top, half, blend, low: box.min.y });
      // eased over a band at each box's faces: the faces joining it to the rest bend as it moves instead of tearing into
      // a long sheet (the Plésiosaure's crossbow, kicked back, drew one to its gunner)
      if (mine >= 0) (w.fill(0), (w[index(pieces[mine])] = 1));
      (spec.pieces ?? []).forEach((pc, n) => {
        if (!pc.lo || !pc.hi) return;
        if (spec.pieces!.findIndex((q) => !q.lo && q.name === pc.parent) !== mine) return;
        const [lo, hi] = [pc.lo, pc.hi];
        const e = pc.ease ?? PIECE_EASE;
        const f = [p.x, p.y, p.z].reduce((t, v, k) => t * smooth(lo[k] - e, lo[k] + e, v) * (1 - smooth(hi[k] - e, hi[k] + e, v)), 1);
        if (f <= 0) return;
        for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
        w[index(pieces[n])] += f;
      });
      // Before the hands: the cloth welded to a hand still goes with it.
      const c = cape ? cape.getX(i) : 0;
      const robe = robes ? robes.getX(i) : 0;
      const off = Math.max(c, robe);
      if (off > 0)
        for (const arm of arms) {
          const a = index(arm);
          w[index(torso)] += w[a] * off;
          w[a] *= 1 - off;
        }
      // The arm's skin whole on it, its inner side short of the |x| cut too: left behind, it stayed on the chest as he
      // raised the hammer (the user, 08/12).
      const sk = armSkin ? armSkin.getX(i) : 0;
      if (sk > 0 && arms.length > 1) {
        for (let k = 0; k < w.length; k++) w[k] *= 1 - sk;
        w[index(arms[p.x > 0 ? 0 : 1])] += sk;
      }
      // The cloth below the shoulders onto its chain: none at the top, all of it a fifth of the way down; each vertex
      // on the joints above and below it, so the cape bends smoothly along its length.
      if (c > 0 && capeAt) {
        const s = (capeAt.top - p.y) / (capeAt.top - capeAt.hem);
        const f = c * smooth(0.0, 0.2, s);
        if (f > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
          let j = 0;
          while (j < CAPE_JOINTS.length - 1 && s > CAPE_JOINTS[j + 1]) j++;
          const u = j < CAPE_JOINTS.length - 1 ? Math.max(0, Math.min(1, (s - CAPE_JOINTS[j]) / (CAPE_JOINTS[j + 1] - CAPE_JOINTS[j]))) : 0;
          w[index(capes[j])] += f * (1 - u);
          if (u > 0) w[index(capes[j + 1])] += f * u;
        }
      }
      // RigSpec.hem: the robe's share of each leg evened out towards the ground, more the lower.
      if (spec.hem && robe > 0 && legs.length === 2) {
        const f = robe * spec.hem * smooth(spec.hip, 0, p.y);
        const [a, b] = [index(legs[0]), index(legs[1])];
        const m = (w[a] + w[b]) / 2;
        w[a] += (m - w[a]) * f;
        w[b] += (m - w[b]) * f;
      }
      // The leg's weight below the knee goes to its shin, eased over a band round it.
      // The robe (RigSpec.flow) over a wider band: its middle curves where the knee bends, not creased across.
      const band = 0.1 + ((spec.flow ?? 0.1) - 0.1) * robe;
      shins.forEach((sh, i) => {
        const f = (1 - smooth(spec.knee! - band, spec.knee! + band, p.y)) * (1 - (spec.flowCut ?? 0) * robe);
        const l = index(legs[i]);
        w[index(sh)] += w[l] * f;
        w[l] *= 1 - f;
      });
      // The shin's weight below the ankle goes to its foot.
      feet.forEach((ft, i) => {
        const f = 1 - smooth(spec.foot!.ankle[0] - 0.03, spec.foot!.ankle[0] + 0.03, p.y);
        const sh = index(shins[i]);
        w[index(ft)] += w[sh] * f;
        w[sh] *= 1 - f;
      });
      // A foot marked by the model (`_foot`: +1 the left, +x; -1 the right; tools/meshy/frigg-jeu.py) all on that foot,
      // its instep above the ankle too (Frigg, 16/12, « Les pieds de Frigg sont toujours tordus »): a third of it was on
      // the other leg (her wide `blend`), its toes past `depth` on the hips, its instep on the shin, its pieces near
      // x = 0 split between both, left behind or sheared as the foot went and rolled.
      const side = footSides ? footSides.getX(i) : 0;
      if (side && feet.length === 2) {
        // (all of it once cut from the robe, addCalves)
        const f = calves !== undefined ? 1 : 1 - smooth(spec.foot!.ankle[0] + 0.05, spec.foot!.ankle[0] + 0.15, p.y);
        for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
        w[index(feet[side > 0 ? 0 : 1])] += f;
      }
      // A cape off its chain (no flutter) and over walking feet (RigSpec.foot) goes with the hips, not each leg: on
      // them its folds spread on the ground at each step (Frigg, 16/12, « elle doit retomber calmement derrière »).
      // The robe's back, behind the legs, as both legs between (half each): on its own leg its hem flared out behind
      // under the cape at each step (Frigg, 16/12); its front and sides still on their own legs, the steps seen.
      // Its hem near the ground likewise further forward: the back leg carried it through the cape's hem, dark spots
      // on the cape (Frigg, 16/12, « des tâches sombres … qui ne correspondent pas à des ombres de drapé »).
      const hem = 1 - smooth(HEM_Y0, HEM_Y1, p.y);
      if (robe > 0 && !skirt.length && feet.length === 2 && p.z < 0.05 + HEM_Z * hem) {
        const f = robe * Math.max(smooth(0.05, -0.1, p.z), hem * smooth(0.05 + HEM_Z, HEM_Z - 0.1, p.z));
        for (const [a, b] of [[legs[0], legs[1]], [shins[0], shins[1]], [feet[0], feet[1]]]) {
          const ia = index(a);
          const ib = index(b);
          const av = (w[ia] + w[ib]) / 2;
          w[ia] += (av - w[ia]) * f;
          w[ib] += (av - w[ib]) * f;
        }
      }
      if (c > 0 && !capeAt && feet.length)
        for (const b of [...legs, ...shins, ...feet]) {
          const k = index(b);
          w[index(hips)] += w[k] * c;
          w[k] *= 1 - c;
        }
      // The robe's middle, between the legs, onto its panels: off the legs (and shins), on the hips' bone of its panel
      // down to the knee, its knee's below.
      if (skirt.length && robe > 0 && p.y < spec.hip + 0.05) {
        const share = robe * (1 - smooth(0.18, 0.38, Math.abs(p.x))) * smooth(spec.hip + 0.05, spec.hip - 0.15, p.y);
        if (share > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - share;
          const at = p.z >= 0 ? 0 : 2;
          const u = smooth(spec.knee! + 0.15, spec.knee! - 0.15, p.y);
          w[index(skirt[at])] += share * (1 - u);
          w[index(skirt[at + 1])] += share * u;
        }
      }
      // But where a leg stands under it (addCalves), that leg pushes it as it bends: left behind, the robe let the foot
      // out half a stride before its hem, the ankle lying flat (the user 27/12: « corriger également cheville d'Isis et
      // le haut de jambe »). Its middle panel hangs as it did, its back held less.
      if (calves !== undefined && skirt.length && robe > 0) {
        const free = 0.07 + 0.08 * smooth(0.25, 0.42, p.y);
        const near = smooth(free, free + 0.09, Math.abs(p.x));
        const share = 0.9 * robe * near * (1 - 0.6 * smooth(0.3, -0.4, p.z)) * (1 - smooth(spec.knee! - 0.1, spec.knee! + 0.6, p.y));
        // (more on the thigh than on the shin: bent behind, the shin lifted each fold of the hem by itself, a torn edge)
        const u = 0.6 * (1 - smooth(spec.knee! - 0.25, spec.knee! + 0.25, p.y));
        for (let k = 0; k < w.length; k++) w[k] *= 1 - share;
        w[index(legs[p.x >= 0 ? 0 : 1])] += share * (1 - u);
        w[index(shins[p.x >= 0 ? 0 : 1])] += share * u;
      }
      if (spec.armLow !== undefined && p.y < spec.armLow)
        for (const arm of arms) {
          const a = index(arm);
          w[index(hips)] += w[a];
          w[a] = 0;
        }
      if (spec.bare)
        for (const arm of arms) {
          const a = index(arm);
          w[index(torso)] += w[a];
          w[a] = 0;
        }
      for (const [arm, x, y, z, r] of spec.hands ?? []) {
        const f = 1 - smooth(r * 0.7, r, q.set(x, y, z).distanceTo(p));
        if (f <= 0 || !arms[arm] || Math.max(c, robe) >= 0.5) continue;
        for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
        w[index(arms[arm])] += f;
      }
      if (spec.limb) {
        const [sx, sy, sz, hx, hy, hz, r] = spec.limb;
        arms.forEach((arm, k) => {
          const m = k ? -1 : 1;
          const f = 1 - smooth(r * 0.7, r, toSegment(p, q.set(m * sx, sy, sz), new Vector3(m * hx, hy, hz)));
          if (f <= 0) return;
          for (let j = 0; j < w.length; j++) w[j] *= 1 - f;
          w[index(arm)] += f;
        });
      }
      // The reaching arm whole, shoulder to elbow to hand (its cut at |x| > arms[0] leaves the inner side behind).
      if (fore && shoulder && elbow) {
        // its forearm narrower with RigSpec.armR (the armour at her hip beside it, Athéna 16/12)
        const fr = spec.armR ?? 0.17;
        const near = Math.max(1 - smooth(0.17, 0.24, toSegment(p, shoulder, elbow)), 1 - smooth(fr, fr + 0.07, toSegment(p, elbow, q.set(...spec.fore!.hand))));
        const f = near * (1 - Math.max(c, robe)); // nor the cape behind the arm: dragged as he struck (the user, 08/12)
        if (f > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
          w[index(arms[spec.fore!.arm])] += f;
        }
      }
      if (fore && along && elbow) {
        const a = index(arms[spec.fore!.arm]);
        const g = w[a] * smooth(-0.06, 0.06, q.copy(p).sub(elbow).dot(along));
        w[a] -= g;
        w[index(fore)] += g;
      }
      // Past each elbow, across the arm's line from shoulder to palm, the arm's weight goes to its forearm.
      elbows.forEach((e, i) => {
        const m = i ? -1 : 1;
        const a = index(arms[i]);
        const at = q.set(m * el!.elbow[0], el!.elbow[1], el!.elbow[2]);
        const g = w[a] * smooth(-0.05, 0.05, rel.copy(p).sub(at).dot(alongs[i]));
        w[a] -= g;
        w[index(e)] += g;
      });
      // The props arm's forearm whole, elbow to fist (its inner side, nearer than arms[0], too).
      if (grasp && graspAt && graspTo && graspCut && c < 0.5 && robe < 0.5) {
        const f = (1 - smooth(spec.armR ?? 0.3, (spec.armR ?? 0.3) + 0.08, toSegment(p, graspAt, graspTo))) * smooth(-0.12, 0.02, q.copy(p).sub(graspAt).dot(graspCut!));
        if (f > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
          w[index(grasp)] += f;
        }
      }
      // The props fist on the wrist (grip), which takes the shaft's turn through the swing (render/units.ts): on the
      // forearm, the shaft swung out through the fingers as the wrist bent.
      if (grasp && grip && graspTo && c < 0.5 && robe < 0.5 && p.x < 0) {
        const f = 1 - smooth(0.15, 0.24, p.distanceTo(graspTo));
        if (f > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
          w[index(grip)] += f;
        }
      }
      // Marked cuffs (`_fore`, tools/meshy/thor0812.py) whole on the forearm: the props arm's (-x, grasp) or the
      // other's (fore). Half on the upper arm they twisted as he struck (the user, 08/12).
      const forearm = fores && fores.getX(i) > 0 ? (p.x < 0 ? grasp : fore) : undefined;
      // The props arm's marks reach over its elbow: past its split on the forearm, short of it on the arm (left to the
      // torso there, the back of the arm tore in shreds under the cape as he struck, the user 08/12).
      const mark = forearm ? fores!.getX(i) : 0;
      const cuff = mark * (forearm === grasp && graspAt && graspCut ? smooth(-0.12, 0.02, q.copy(p).sub(graspAt).dot(graspCut)) : 1);
      if (forearm) {
        for (let k = 0; k < w.length; k++) w[k] *= 1 - mark;
        w[index(forearm)] += cuff;
        w[index(arms[held])] += mark - cuff;
      }
      // A calf (addCalves): its two lowest rings on its foot, the rest off its shin onto the hips as it rises: the robe
      // follows the stride less than the shin does, and the calf's top stood out in front of it. Whole on its shin under
      // a robe on its own panels (RigSpec.skirt), which the leg pushes, above: held by the hips it lay down to 80 degrees
      // (Isis, the user 27/12: « La cheville parait très tordue en arrière, avec un angle bizarre »).
      if (calves !== undefined && i >= calves) {
        const ring = Math.floor((i - calves) / CALF_SIDES);
        w.fill(0);
        const [leg, up] = [ring < CALF.length ? 0 : 1, CALF[ring % CALF.length][0]];
        const held = up > 0 && !skirt.length ? up * 0.6 : 0;
        w[index((up <= 0 ? feet : shins)[leg])] = 1 - held;
        w[index(hips)] = held;
      }
      // The four strongest, normalised.
      // (Picked in place, as a stable sort would order them: no arrays made a vertex, a good part of the rigging's time.)
      let nb = 0;
      for (let k = 0; k < w.length; k++) {
        const v = w[k];
        if (!(v > 1e-3)) continue;
        let at = 0;
        while (at < nb && bestV[at] >= v) at++;
        if (at >= 4) continue;
        for (let j = Math.min(nb, 3); j > at; j--) [bestV[j], bestK[j]] = [bestV[j - 1], bestK[j - 1]];
        [bestV[at], bestK[at]] = [v, k];
        nb = Math.min(4, nb + 1);
      }
      let sum = 0;
      for (let j = 0; j < nb; j++) sum += bestV[j];
      sum ||= 1;
      let left = 255;
      for (let j = 0; j < nb; j++) {
        skinIndex[i * 4 + j] = bestK[j];
        // rounding can overshoot 255: a negative remainder would wrap the Uint8 to ~255 (the elembase spike, 03/12)
        const q = j === nb - 1 ? left : Math.min(left, Math.round((bestV[j] / sum) * 255));
        skinWeight[i * 4 + j] = q;
        left -= q;
      }
      if (!nb) skinWeight[i * 4] = 255; // the root
    }
    const prop = Object.entries(spec.props ?? {}).find(([p]) => mesh.name.startsWith(p) || !!mesh.parent?.name.startsWith(p));
    if (prop && arms[prop[1]]) {
      skinIndex.fill(0);
      skinWeight.fill(0);
      // The haft carries the held prop (the first) alone: the Walkyrie's arm, a prop too, stays on its arm.
      // A prop on the arm with the `fore` bone rides that forearm (Athéna's shield on her bent left forearm, 16/12).
      const bone = haft && prop[0] === Object.keys(spec.props!)[0] ? haft : fore && spec.fore!.arm === prop[1] ? fore : arms[prop[1]];
      const e = elbows[prop[1]];
      const weapon = prop[0] === Object.keys(spec.props!)[0];
      const m = prop[1] ? -1 : 1;
      for (let i = 0; i < n; i++) {
        if (!e || bone === haft) {
          [skinIndex[i * 4], skinWeight[i * 4]] = [index(bone), 255];
          continue;
        }
        // The weapon whole on the forearm, but the arm's skin cut off with it (behind z 0: the Roi's, a slit opened at his
        // elbow); an arm of its own split at its elbow, as those of the body's mesh.
        const f = weapon && pos.getZ(i) > 0 ? 1 : smooth(-0.05, 0.05, rel.fromBufferAttribute(pos, i).sub(q.set(m * el!.elbow[0], el!.elbow[1], el!.elbow[2])).dot(alongs[prop[1]]));
        skinIndex.set([index(e), index(bone)], i * 4);
        skinWeight.set([Math.round(f * 255), 255 - Math.round(f * 255)], i * 4);
      }
    }
    mesh.parent!.remove(mesh);
    g.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4, true));
    const skin = new SkinnedMesh(g, mesh.material);
    skin.name = mesh.name;
    Object.assign(skin.userData, mesh.userData);
    scene.add(skin);
    made.push(skin);
  }
  if (spec.stones) bindStones(made, bones, node, index(torso));
  mergeSkins(scene, made);
  scene.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones as never[]);
  scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    o.bindMode = DetachedBindMode;
    o.bind(skeleton, new Matrix4());
    // Bound in the rest pose it was just bound in: its geometry's own bounds (the skinned ones ran every vertex through
    // its bones, twice, for the same box to a millionth: a third of the gods' rigging at loading).
    // Grown point by point in the same order as three's own, so the very same sphere.
    const pos = o.geometry.getAttribute('position');
    o.boundingBox = new Box3().setFromBufferAttribute(pos as BufferAttribute);
    o.boundingSphere = new Sphere().makeEmpty();
    for (let i = 0; i < pos.count; i++) o.boundingSphere.expandByPoint(REST.fromBufferAttribute(pos, i));
    o.boundingSphere.radius *= 1.3; // limbs swing out of the rest pose
    o.userData.godRig = true;
  });
  scene.userData.rig = spec;
}

/** Whether arm `i` holds one of the props (a worn one, RigSpec.worn, leaves it free). */
const holding = (s: RigSpec, i: number) => Object.entries(s.props ?? {}).some(([n, a]) => a === i && !s.worn?.includes(n));

/** The cape chain's joints, as shares of the way from where the cloth leaves the back down to its hem. */
const CAPE_JOINTS = [0, 0.4, 0.75];
/** The marked cloth's (`_cape`) top and hem behind the body, and its depth along the way down (model frame). */
function clothSpan(scene: Object3D): { top: number; hem: number; z: (f: number) => number } | undefined {
  const pts: Vector3[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const cape = o.geometry.getAttribute('_cape');
    const pos = o.geometry.getAttribute('position');
    if (!cape || !pos) return;
    for (let i = 0; i < pos.count; i++) if (cape.getX(i) > 0.5) pts.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  const back = pts.filter((q) => q.z < 0);
  if (back.length < 20) return undefined;
  const ys = back.map((q) => q.y).sort((a, b) => a - b);
  // Its top where it comes off the shoulders (the highest twentieth set aside: the clasps), its hem at the bottom.
  const top = ys[Math.floor(ys.length * 0.95)];
  const hem = ys[0];
  const z = (f: number) => {
    const y = top + (hem - top) * f;
    const near = back.filter((q) => Math.abs(q.y - y) < (top - hem) * 0.08 && Math.abs(q.x) < 0.3);
    return near.length ? near.reduce((s, q) => s + q.z, 0) / near.length : -0.3;
  };
  return { top, hem, z };
}

/**
 * RigSpec.stones: a bone for each stone (`_stone` > 0), at its vertices' centre, under the bone that held most of
 * their weight, and every vertex of the stone bound wholly to it, so a stone moves rigid. `_stone` -1: wholly the
 * torso's. A stone under the sash or beside it keeps, in its bone's `userData.sash`, the way to the sash from it.
 * A foot (its lowest point on the ground) or a hand (out at the side, low) is `userData.held`: it keeps with its limb
 * as it walks, never turning or parting (the user 08/12: the feet went under the ground).
 */
function bindStones(made: SkinnedMesh[], bones: Object3D[], node: (name: string, parent: Object3D | null, x: number, y: number, z?: number) => Object3D, torso: number): void {
  const acc = new Map<number, { w: number[]; c: Vector3; n: number; low: number }>();
  const p = new Vector3();
  const box = new Box3();
  for (const skin of made) {
    const g = skin.geometry;
    const mark = g.getAttribute('_stone');
    if (!mark) continue;
    const pos = g.getAttribute('position');
    const si = g.getAttribute('skinIndex').array as Uint8Array;
    const sw = g.getAttribute('skinWeight').array as Uint8Array;
    for (let i = 0; i < pos.count; i++) {
      const k = Math.round(mark.getX(i));
      if (k <= 0) continue;
      const a = acc.get(k) ?? acc.set(k, { w: new Array<number>(bones.length).fill(0), c: new Vector3(), n: 0, low: Infinity }).get(k)!;
      a.c.add(p.fromBufferAttribute(pos, i));
      a.low = Math.min(a.low, p.y);
      box.expandByPoint(p);
      a.n++;
      for (let j = 0; j < 4; j++) a.w[si[i * 4 + j]] += sw[i * 4 + j];
    }
  }
  // the sash's vertices (every other one is enough), and each stone's nearest to it
  const sash: Vector3[] = [];
  const near = new Map<number, { d: number; at: Vector3 }>();
  for (const skin of made) {
    const g = skin.geometry;
    const mark = g.getAttribute('_stone');
    if (!mark) continue;
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i += 2) if (mark.getX(i) < -0.5) sash.push(new Vector3().fromBufferAttribute(pos, i));
  }
  if (sash.length)
    for (const skin of made) {
      const g = skin.geometry;
      const mark = g.getAttribute('_stone');
      if (!mark) continue;
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const k = Math.round(mark.getX(i));
        if (k <= 0) continue;
        p.fromBufferAttribute(pos, i);
        const n = near.get(k) ?? near.set(k, { d: Infinity, at: new Vector3() }).get(k)!;
        for (const q of sash) {
          const d = p.distanceToSquared(q);
          if (d < n.d) (n.d = d), n.at.copy(q);
        }
      }
    }
  const of = new Map<number, number>();
  for (const [k, a] of [...acc].sort((x, y) => x[0] - y[0])) {
    const parent = bones[a.w.reduce((b, v, j) => (v > a.w[b] ? j : b), 0)];
    a.c.divideScalar(a.n);
    of.set(k, bones.length);
    const bone = node(`stone_${of.size - 1}`, parent, a.c.x, a.c.y, a.c.z);
    // under the sash or within its reach (a stone turning, loosened, sweeps about this far beyond itself)
    const n = near.get(k);
    if (n && n.d < 0.2 * 0.2) bone.userData.sash = n.at.clone().sub(a.c).normalize().toArray();
    const h = box.max.y; // the model stands on y = 0
    const mid = (box.min.x + box.max.x) / 2;
    if (a.low < 0.03 * h || (Math.abs(a.c.x - mid) > 0.17 * h && a.c.y < 0.3 * h)) bone.userData.held = true;
    bones.push(bone);
  }
  for (const skin of made) {
    const g = skin.geometry;
    const mark = g.getAttribute('_stone');
    if (!mark) continue;
    const si = g.getAttribute('skinIndex').array as Uint8Array;
    const sw = g.getAttribute('skinWeight').array as Uint8Array;
    for (let i = 0; i < mark.count; i++) {
      // -1: worn on the chest, rigid with it (the sash: soft weights pulled it after the arms and legs)
      const b = mark.getX(i) < -0.5 ? torso : of.get(Math.round(mark.getX(i)));
      if (b === undefined) continue;
      si.set([b, 0, 0, 0], i * 4);
      sw.set([255, 0, 0, 0], i * 4);
    }
    g.deleteAttribute('_stone');
  }
}

/** Parts the game finds by name: the Walkyrie's spear (hidden while it flies), Thor's hammer (its head found from its vertices). */
const OWN_PART = /^(lance|marteau)/;
/**
 * The skins procRig made that share a material (and their extras) as one: the Minotaure's body, arms and axe were four
 * draws a pass, now one. All sit at the scene's origin, their vertices bound to their own bones, so each part moves as
 * before. Merged in place of the first, in their order: see-through ones draw in the same order as when apart.
 */
function mergeSkins(scene: Object3D, made: SkinnedMesh[]): void {
  const groups = new Map<Material, Map<string, SkinnedMesh[]>>();
  for (const o of made) {
    if (Array.isArray(o.material) || OWN_PART.test(o.name)) continue;
    const byData = groups.get(o.material) ?? groups.set(o.material, new Map()).get(o.material)!;
    const key = JSON.stringify({ ...o.userData, name: undefined }); // the loader's own copy of each part's name aside
    (byData.get(key) ?? byData.set(key, []).get(key)!).push(o);
  }
  for (const list of [...groups.values()].flatMap((m) => [...m.values()])) {
    if (list.length < 2) continue;
    const geo = mergeGeometries(list.map((o) => o.geometry));
    if (!geo) continue; // parts whose attributes differ: left apart
    const one = new SkinnedMesh(geo, list[0].material);
    // named as the body, its largest part (an arm's name for the whole read as a bug)
    const body = list.reduce((a, b) => (b.geometry.getAttribute('position').count > a.geometry.getAttribute('position').count ? b : a));
    one.name = body.name;
    Object.assign(one.userData, body.userData);
    const at = scene.children.indexOf(list[0]);
    for (const o of list) {
      o.removeFromParent();
      o.geometry.dispose();
    }
    scene.add(one);
    scene.children.splice(at, 0, scene.children.pop()!);
  }
}

interface Parts {
  root: Object3D;
  hips: Object3D;
  torso: Object3D;
  neck?: Object3D;
  legs: Object3D[];
  arms: Object3D[];
  wings: Object3D[];
  segs: Object3D[];
  tents: Object3D[][];
  angles: number[];
  reach: number;
  index: (o: Object3D) => number;
  top: number;
  half: number;
  blend: number;
  low: number;
}

/** A vertex's weights on each bone. */
const SEG = new Vector3();
/** Distance from `p` to the segment a–b. */
function toSegment(p: Vector3, a: Vector3, b: Vector3): number {
  const ab = SEG.copy(b).sub(a);
  const t = Math.max(0, Math.min(1, (ab.dot(p) - ab.dot(a)) / (ab.lengthSq() || 1)));
  return SEG.multiplyScalar(t).add(a).distanceTo(p);
}

function weigh(spec: RigSpec, p: Vector3, w: number[], b: Parts): void {
  const { hip } = spec;
  if (spec.ring && p.y < 0.08 && Math.hypot(p.x, p.z) > b.half * 0.72) {
    w[b.index(b.root)] = 1;
    return;
  }
  if (spec.kind === 'roots') {
    // Off the trunk's axis and below its foot: the nearest root's (shared with the next one where they meet), along it
    // from bone to bone; the rest, trunk and crown, the hips'.
    const r = Math.hypot(p.x, p.z);
    const t = spec.trunk ?? b.reach * 0.1;
    const sf = spec.soft ?? 0;
    const low = hip * (1.05 + 0.4 * sf);
    // up to the waist only round the trunk: what hangs further out (the Branche's hands) stays off the roots higher up
    const top = spec.waist === undefined ? low : spec.waist + (low - spec.waist) * smooth(t * 1.5, t * 2.2, r);
    const root = smooth(t * (1 - 0.5 * sf), t * (1.6 + 1.4 * sf), r) * (1 - smooth(hip * (0.8 - 0.4 * sf), top, p.y));
    if (root > 0 && b.tents.length) {
      const a = Math.atan2(p.z, p.x);
      const off = b.angles.map((x) => Math.abs(Math.atan2(Math.sin(a - x), Math.cos(a - x))));
      const order = off.map((d, i) => [d, i]).sort((x, y) => x[0] - y[0]);
      const [d1, i1] = order[0];
      const [d2, i2] = order[1] ?? order[0];
      const f = 0.5 + 0.5 * smooth(0, 0.35, (d2 - d1) / (d1 + d2 || 1));
      const u = r / b.reach;
      const chain = [1 - smooth(0.33, 0.47, u), smooth(0.33, 0.47, u) * (1 - smooth(0.63, 0.77, u)), smooth(0.63, 0.77, u)];
      for (let j = 0; j < 3; j++) {
        w[b.index(b.tents[i1][j])] += root * f * chain[j];
        if (i2 !== i1) w[b.index(b.tents[i2][j])] += root * (1 - f) * chain[j];
      }
    }
    // its trunk and crown on the torso, which rocks (RigSpec.sway), eased in up the trunk from its foot
    const up = spec.sway ? smooth(hip * 0.9, hip * 1.6, p.y) : 0;
    w[b.index(b.torso)] += (1 - root) * up;
    w[b.index(b.hips)] += (1 - root) * (1 - up);
    return;
  }
  if (spec.kind === 'serpent') {
    const f = Math.min(b.segs.length - 1, Math.max(0, ((p.y - b.low) / (b.top - b.low)) * b.segs.length - 0.5));
    const k = Math.floor(f);
    w[b.index(b.segs[k])] = 1 - (f - k);
    if (k + 1 < b.segs.length) w[b.index(b.segs[k + 1])] = f - k;
    return;
  }
  // Below the hips: the legs (or the trailing hem); above: the hips, then the chest.
  const leg = spec.kind === 'fly' ? 0 : (1 - smooth(hip * 0.75, hip * 1.05, p.y)) * (spec.depth ? 1 - smooth(spec.depth, spec.depth * 1.5, Math.abs(p.z)) : 1);
  if (leg > 0) {
    const s = smooth(-b.blend, b.blend, p.x);
    if (spec.kind === 'walk') {
      w[b.index(b.legs[0])] = leg * s;
      w[b.index(b.legs[1])] = leg * (1 - s);
    } else w[b.index(b.legs[0])] = leg;
  }
  let rest = 1 - leg;
  const limb = (pair: Object3D[], at: [number, number, number?] | undefined, fade: number) => {
    if (!at || !pair.length) return;
    const top = at[2] ?? at[1];
    // A glider's wings reach down to their tips, drooping to the ground (the Plésiosaure's): no cut at the hips.
    const low = spec.glide ? 1 : smooth(hip * 0.9, hip * 1.1, p.y);
    const back = pair === b.arms && spec.armBack !== undefined ? smooth(spec.armBack - 0.15, spec.armBack, p.z) : 1;
    const out = smooth(at[0], at[0] + b.half * 0.12, Math.abs(p.x)) * (1 - smooth(top, top + fade, p.y)) * low * back;
    if (out <= 0) return;
    w[b.index(pair[p.x > 0 ? 0 : 1])] = rest * out;
    rest *= 1 - out;
  };
  limb(b.arms, spec.arms, b.top * 0.08);
  limb(b.wings, spec.wings, b.top * 0.3);
  if (spec.head && b.neck) {
    const [y, z, r] = spec.head;
    const v = rest * smooth(y, y + 0.1, p.y) * (1 - smooth(r, r + 0.05, Math.hypot(p.x, p.z - z)));
    w[b.index(b.neck)] += v;
    rest -= v;
  }
  const chest = smooth(hip, hip + (b.top - hip) * 0.4, p.y);
  w[b.index(b.torso)] += rest * chest;
  w[b.index(b.hips)] += rest * (1 - chest);
}

/** The made-up skeleton of a copy, if its model has one. */
export function findRig(body: Object3D, scale: number, seed: number): Rig | undefined {
  const spec = body.userData.rig as RigSpec | undefined;
  let root: Object3D | undefined;
  body.traverse((o) => {
    if (!root && (o as SkinnedMesh).isSkinnedMesh && o.userData.godRig) root = (o as SkinnedMesh).skeleton.bones[0];
  });
  if (!spec || !root) return undefined;
  const tents: Object3D[][] = [];
  for (let i = 0; root.getObjectByName(`grig_tent_${i}_0`); i++) tents.push([0, 1, 2].map((j) => root!.getObjectByName(`grig_tent_${i}_${j}`)!));
  const all = (prefix: string) => {
    const out: Object3D[] = [];
    for (let i = 0; ; i++) {
      const o = root!.getObjectByName(`grig_${prefix}_${i}`);
      if (!o) return out;
      out.push(o);
    }
  };
  const hips = root.getObjectByName('grig_hips')!;
  const torso = root.getObjectByName('grig_torso')!;
  const grip = root.getObjectByName('grig_grip');
  const haft = root.getObjectByName('grig_haft');
  const fore = root.getObjectByName('grig_fore');
  const grasp = root.getObjectByName('grig_grasp');
  const neck = root.getObjectByName('grig_neck');
  // Each stone parts away from its parent bone (sideways more than up) and, walking, turns slowly on an axis of its
  // own at a pace of its own, a quarter to half a turn a step; standing, it floats a little, at a moment of its own.
  const stones = all('stone').map((bone, i) => {
    const out = bone.position.clone().setY(bone.position.y * 0.5);
    if (out.lengthSq() < 1e-6) out.set(0, 0, 1);
    out.normalize();
    const rnd = (k: number) => { const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); };
    const axis = new Vector3(rnd(1) - 0.5, rnd(2) - 0.5, rnd(3) - 0.5);
    if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
    axis.normalize();
    const wobble = new Vector3(rnd(10) - 0.5, rnd(11) - 0.5, rnd(12) - 0.5).cross(axis);
    if (wobble.lengthSq() < 1e-4) wobble.set(0, 1, 0).cross(axis);
    const lift = new Vector3(0, 1, 0);
    out.multiplyScalar(0.75 + 0.5 * rnd(6));
    // Near the sash (the user 06/12: stones went through it): it stays in place, held by it, and turns and rocks only
    // about the way to the sash, which keeps how far it reaches that way.
    const sash = bone.userData.sash as [number, number, number] | undefined;
    if (sash) {
      axis.set(...sash);
      wobble.copy(axis);
      out.set(0, 0, 0);
      lift.set(0, 0, 0);
    }
    // a step is pi of phase: a pace of 0.5 to 1 turns a quarter to half a turn a step
    return { bone, rest: bone.position.clone(), out, axis, pace: (0.5 + 0.5 * rnd(8)) * (rnd(9) < 0.5 ? -1 : 1),
      angle: 0, wobble: wobble.normalize(), ph: rnd(4) * Math.PI * 2, lift, held: !!bone.userData.held };
  });
  return { spec, root, hips, torso, neck, capes: all('cape'), skirt: all('skirt'), grip, haft, fore, grasp, elbows: all('elbow'), legs: all('leg'), shins: all('shin'), feet: all('foot'), arms: all('arm'), wings: all('wing'), segs: all('seg'), tents, stones, rest: [hips.position.y, torso.position.y], phase: seed, walk: 0, at: undefined, speed: 0, scale, seed };
}

const HIPS_Q = new Quaternion();
const LEG_Q = new Quaternion();
const JOINT = new Vector3();
const X_AXIS = new Vector3(1, 0, 0);
const Z_AXIS = new Vector3(0, 0, 1);

/**
 * RigSpec.grounded: the legs set against the hips' turn so each leans only by its stride's angle (`lean`), and the hips
 * lowered so the lowest foot is on the ground: the planted foot neither lifts, sinks nor shifts sideways.
 */
/**
 * RigSpec.gait: the hips at the clip's height, each foot where the clip has it under the hips (leg 1 half a cycle
 * later), set by thigh and knee; eased in from standing straight with the walk's blend `k`. With RigSpec.foot, each
 * foot pitched by where it is: toes up ahead, heel up behind.
 */
function gaitLegs(r: Rig, ph: number, k: number, breathe: number): void {
  const { spec: s, hips } = r;
  const g = s.gait!;
  const n = g.bob.length;
  const L = s.hip;
  const at = (u: number, f: (i: number) => number) => {
    const x = ((((u % 1) + 1) % 1) * n);
    const i = Math.floor(x) % n;
    return f(i) + (f((i + 1) % n) - f(i)) * (x - Math.floor(x));
  };
  const u0 = ph / (Math.PI * 2);
  hips.position.y = r.rest[0] + at(u0, (i) => g.bob[i]) * L * k + breathe * L * 0.008 * (1 - k);
  const [l1, l2] = [L - (s.knee ?? L / 2), s.knee ?? L / 2];
  HIPS_Q.copy(hips.quaternion).invert();
  r.legs.forEach((l, i) => {
    const u = u0 + i * 0.5;
    const d = at(u, (j) => g.foot[j][0]) * L * k;
    const v = L + (at(u, (j) => g.foot[j][1]) - 1) * L * k;
    const reach = Math.min(l1 + l2 - 1e-4, Math.hypot(d, v));
    const knee = Math.acos(Math.max(-1, Math.min(1, (reach * reach - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
    const thigh = Math.atan2(d, v) + Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach))));
    LEG_Q.setFromAxisAngle(X_AXIS, -thigh);
    l.quaternion.copy(HIPS_Q).multiply(LEG_Q);
    if (r.shins[i]) r.shins[i].rotation.x = knee;
    if (!r.feet?.[i]) return;
    FOOT_Q.copy(hips.quaternion).multiply(l.quaternion).multiply(r.shins[i].quaternion);
    FOOT_V.set(0, 0, 1).applyQuaternion(FOOT_Q);
    r.feet[i].rotation.x = footPitch(s, Math.atan2(d, v)) - Math.atan2(-FOOT_V.y, FOOT_V.z);
  });
}

/** The lower of a and b, rounded over a width w where they meet: never above either. */
const softMin = (a: number, b: number, w: number) => (a === Infinity ? b : (a + b - Math.sqrt((a - b) ** 2 + w * w)) / 2);

/** A robe on walking feet: its hem, below HEM_Y0 (fading out at HEM_Y1), averaged between the legs HEM_Z further forward. */
const HEM_Y0 = 0.35;
const HEM_Y1 = 0.7;
const HEM_Z = 0.25;
/** RigSpec.foot: the foot's pitch (rad, + toes down) at a leg's stride angle `a`: toes up as it lands (a > 0, ahead),
 * flat under the hips, heel up as it pushes off (a < 0, behind). */
function footPitch(spec: RigSpec, a: number): number {
  const e = Math.max(-1, Math.min(1, a / (spec.reach ?? 0.45)));
  return e > 0 ? -(spec.foot!.strike ?? 0.3) * smooth(0.35, 1, e) : (spec.foot!.push ?? 0.45) * smooth(0.35, 1, -e);
}
/** How far the ankle rises for the foot at `pitch` to stand on its heel or toes, not sink into the ground. */
function footRise(f: NonNullable<RigSpec['foot']>, pitch: number): number {
  const [h, z] = f.ankle;
  return h * Math.cos(pitch) + Math.max((f.heel - z) * Math.sin(pitch), (f.toe - z) * Math.sin(pitch)) - h;
}
const SIDE_Q = new Quaternion();
const FOOT_V = new Vector3();
const FOOT_Q = new Quaternion();

function ground(r: Rig, lean: number[], k: number, dt: number, lift?: number[]): void {
  const { hips, spec } = r;
  const pitch = r.feet?.length ? lean.map((a) => footPitch(spec, a * k)) : undefined;
  const rise = pitch?.map((p) => footRise(spec.foot!, p)) ?? [];
  HIPS_Q.copy(hips.quaternion).invert();
  const planted: number[] = [];
  let y = Infinity;
  r.legs.forEach((l, i) => {
    const bend = r.shins[i]?.rotation.x ?? 0;
    // As the swing set it: back by the stride's angle, the thigh forward with a bent knee.
    LEG_Q.setFromAxisAngle(X_AXIS, -lean[i] * k - bend * 0.35);
    l.quaternion.copy(HIPS_Q).multiply(LEG_Q);
    // The hips' height that sets this (planted) foot on the ground, the leg straight down from its joint at lean[i].
    // A swinging leg counts too, with room to spare that is gone as it lands and as it lifts: the hips come down
    // ahead of the landing and rise after the push-off, not in one frame (Thor trembled and hopped, 0.9.222).
    JOINT.copy(l.position).applyQuaternion(hips.quaternion);
    // With a heel (Odin), the room opens at once as the back foot lifts, so the hips rise over the leg they stand on;
    // it still closes slowly ahead of the landing.
    const room = bend ? (spec.heel && lean[i] < 0 ? spec.hip * 0.3 * (bend / 0.75) : spec.hip * 0.12 * (bend / 0.75) ** 2) : 0;
    // The back foot's heel let rise at the push-off (RigSpec.heel), so the hips need not drop to it and the front knee
    // need not fold under them.
    const behind = Math.max(0, -lean[i] * k) / (spec.reach ?? 0.45);
    const heel = spec.heel && !lift ? spec.hip * spec.heel * behind * behind : 0;
    // Rounded where the legs swap; less at a halt, where a short thigh (Odin's, under his skirt) folded at its knee for
    // the least drop as he stood.
    y = softMin(y, r.rest[0] + l.position.y - spec.hip - JOINT.y + spec.hip * Math.cos(lean[i] * k) + room + heel + (lift?.[i] ?? 0) + (rise[i] ?? 0), spec.hip * (lift ? 0.003 : 0.015));
    if (!bend) planted.push(i);
  });
  if (y === Infinity) return;
  hips.position.y += (y - hips.position.y) * k;
  // Eased (RigSpec.settle) before the knees are set: eased after, the hips rose off the knees' solution and the
  // landing foot hung above the ground, its thigh thrown forward (Odin, the user 15/12: « La jambe se tord
  // bizarrement lorsque le pied se pose »).
  if (spec.settle) hips.position.y = r.settled = r.settled === undefined ? hips.position.y : r.settled + (hips.position.y - r.settled) * Math.min(1, dt * spec.settle);
  if (!spec.knee) return;
  // Both feet down, the hips at the lower leg's height: the other knee bends so its foot stays on the ground too. A
  // swinging leg eases into that pose as it lands and out of it as it lifts, so the knee does not snap (0.9.222).
  const [l1, l2] = [spec.hip - spec.knee, spec.knee];
  r.legs.forEach((l, i) => {
    JOINT.copy(l.position).applyQuaternion(hips.quaternion);
    // A foot stepped in at a halt (RigSpec.halt) that much off the ground.
    const v = hips.position.y + JOINT.y - (r.rest[0] + l.position.y - spec.hip) - (lift?.[i] ?? 0) - (rise[i] ?? 0);
    const d = spec.hip * Math.sin(lean[i] * k);
    const reach = Math.min(spec.hip, Math.hypot(d, v));
    let knee = Math.acos(Math.max(-1, Math.min(1, (reach * reach - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
    let thigh = Math.atan2(d, v) + Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach))));
    const bend = r.shins[i].rotation.x;
    if (!planted.includes(i)) {
      // 1 at the ends of the swing, 0 halfway through it.
      const near = (1 - Math.min(1, bend / (0.75 * k))) ** 2;
      knee = bend + (knee - bend) * near;
      thigh = lean[i] * k + bend * 0.35 + (thigh - lean[i] * k - bend * 0.35) * near;
    }
    if (spec.tread) {
      const [ay, az] = spec.foot!.ankle;
      const ls = Math.hypot(l2 - ay, az);
      const down = v - ay - spec.hip * spec.tread.lift * Math.min(1, bend / 0.75);
      const ahead = az + d / (spec.tread.drawn ?? 1) + spec.tread.ahead * k;
      const far = Math.min(l1 + ls - 1e-4, Math.hypot(ahead, down));
      thigh = Math.atan2(ahead, down) + Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + far * far - ls * ls) / (2 * l1 * far))));
      // The knee's bend from the model's own, its shin there already back to the ankle.
      knee = Math.acos(Math.max(-1, Math.min(1, (far * far - l1 * l1 - ls * ls) / (2 * l1 * ls)))) + Math.atan2(az, l2 - ay);
    }
    LEG_Q.setFromAxisAngle(X_AXIS, -thigh);
    if (spec.tread) {
      // Turned back in against the hips' shift, the sole kept flat.
      const side = Math.asin(hips.position.x / spec.hip);
      LEG_Q.premultiply(SIDE_Q.setFromAxisAngle(Z_AXIS, -side));
      r.feet![i].rotation.z = side;
    }
    l.quaternion.copy(HIPS_Q).multiply(LEG_Q);
    r.shins[i].rotation.x = knee;
  });
  // Each foot turned against its shin to its pitch on the ground.
  pitch?.forEach((p, i) => {
    FOOT_Q.copy(hips.quaternion).multiply(r.legs[i].quaternion).multiply(r.shins[i].quaternion);
    FOOT_V.set(0, 0, 1).applyQuaternion(FOOT_Q);
    const shin = Math.atan2(-FOOT_V.y, FOOT_V.z);
    r.feet![i].rotation.x = Math.max(p - shin, -(spec.foot!.flex ?? Infinity));
  });
}

/**
 * Poses a made-up skeleton for this frame. `x`, `z`: where the unit stands (tiles); `turn`: how far it still has to
 * turn (radians, for a lean into the bend); `fighting`: it strikes or casts, standing.
 */
export function stepRig(r: Rig, x: number, z: number, dt: number, t: number, moving: boolean, turn: number, fighting: boolean): void {
  pose(r, x, z, dt, t, moving, turn, fighting);
  if (r.capes?.length) flutter(r, dt, t, fighting);
  if (r.neck && r.spec.headUp) r.neck.rotation.x = -r.spec.headUp;
  // the robe's middle panels as the legs between them (RigSpec.skirt); units.ts hammer poses them as he kneels
  if (r.skirt?.length === 4) {
    const between = (r.legs[0].rotation.x + r.legs[1].rotation.x) / 2;
    r.skirt[0].rotation.x = r.skirt[2].rotation.x = between;
    r.skirt[1].rotation.x = r.skirt[3].rotation.x = r.shins.length > 1 ? (r.shins[0].rotation.x + r.shins[1].rotation.x) / 2 : 0;
  }
  if (r.stones?.length) avalanche(r, dt, t);
  r.root.updateMatrixWorld(true); // out of the scene: three does not
}

/**
 * The cape (RigSpec.flutter), hanging with its weight (the user, 11/12: walking, its hem stayed lifted, « pas
 * réaliste »): at rest a slow wave running down it; walking, its top and middle lift a little and swing with the step,
 * each joint lower down a little later and slower, the lowest turning back down so the hem hangs; fighting, it stands
 * off the back a little (the haft's foot pushes it further: units.ts hammer). Never forward of its rest, past its top joint.
 */
function flutter(r: Rig, dt: number, t: number, fighting: boolean): void {
  const k = r.walk;
  const f = (r.capeFight = (r.capeFight ?? 0) + ((fighting ? 1 : 0) - (r.capeFight ?? 0)) * Math.min(1, dt * 4));
  r.capes!.forEach((c, i) => {
    if (r.spec.capePan && i) return void c.rotation.set(0, 0, 0);
    const g = r.spec.cloth ?? 1;
    const sway = r.spec.capeSway ?? 1;
    const flow = !!r.spec.capeFlow;
    const step = flow ? Math.sin(r.phase * 2 - i * 1.3) * (0.02 + i * 0.015) * k : Math.sin(r.phase * 2 - i * 0.9 * g) * (0.035 - i * 0.008) * k * g * sway;
    const wave = Math.sin(t * 1.3 - i * 1.1 + r.seed) * 0.03 * (1 - 0.6 * k) * g * sway;
    const lift = [0.07, 0.04, -0.05][i] ?? 0;
    const fight = [0.12, -0.03, -0.05][i] ?? 0;
    // below its top, it falls back towards the ground as he leans forward (struck, it lay flat over his back)
    const droop = i === 1 ? -0.85 * (r.capeDroop ?? 0) : 0;
    const want = (i ? 0 : 0.03) + (i === (r.spec.capePan ? 0 : 1) ? (r.spec.capeOff ?? 0) * k : 0) + lift * k + step + wave + fight * f + droop;
    c.rotation.x += ((i ? want : Math.max(0, want)) - c.rotation.x) * Math.min(1, dt * (flow ? 2.6 - i * 0.6 : (5 - i * 1.4) / g));
    c.rotation.z = Math.sin(t * 0.9 - i * 0.8 * g + r.seed * 1.7) * (0.015 + 0.015 * k) * g * sway;
  });
}

const STONE_Q = new Quaternion();
const WOBBLE_Q = new Quaternion();
/**
 * RigSpec.stones, the "avalanche" walk (golem-D3-taillees.png, frames 1 to 4, the user 06/12): walking, the stones
 * loosen and each turns on itself, slowly and without a stop, its own axis and pace, a quarter to half a turn a step.
 * Standing (or striking), they come back square, slowly, and float a little, each bobbing and rocking at its own
 * moment. The walk's own blend (`walk`) eases one into the other.
 */
function avalanche(r: Rig, dt: number, t: number): void {
  const { gap, turn } = r.spec.stones!;
  let dph = r.phase - (r.stonePhase ?? r.phase);
  if (Math.abs(dph) > 1) dph = 0; // a jump (set by hand), not a step
  r.stonePhase = r.phase;
  const still = 1 - r.walk;
  const settle = 1 - Math.exp(-1.2 * still * dt);
  for (const s of r.stones!) {
    if (s.held) continue; // a foot or a hand keeps with its limb (bindStones)
    s.angle += s.pace * dph;
    // back square at rest: towards the nearest whole turn
    s.angle = ((s.angle % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    s.angle -= s.angle * settle;
    const w = t * 1.3 + s.ph;
    const float = 0.35 + 0.65 * still;
    s.bone.position.copy(s.rest).addScaledVector(s.out, gap * (0.15 * still + r.walk));
    s.bone.position.addScaledVector(s.lift, gap * 0.18 * float * Math.sin(w));
    STONE_Q.setFromAxisAngle(s.axis, turn === undefined ? s.angle : turn * Math.sin(s.angle));
    s.bone.quaternion.copy(WOBBLE_Q.setFromAxisAngle(s.wobble, 0.07 * float * Math.sin(w * 0.8 + 1))).multiply(STONE_Q);
  }
}

/**
 * The Golem's death (RigSpec.stones): its stones let go and tumble down into a heap round its feet, each falling,
 * bouncing once and rolling to a stop; its belt goes out. `state` holds each stone's flight, made at the
 * first call. Render only.
 */
export function crumble(r: Rig, dt: number, state: { v?: Vector3[]; w?: Vector3[]; rest?: number[] }): void {
  const g = 9 / r.scale; // tiles a second squared, in model units
  if (!state.v) {
    r.root.updateMatrixWorld(true);
    state.v = [];
    state.w = [];
    state.rest = [];
    r.stones!.forEach((s, i) => {
      r.root.attach(s.bone); // from now on in the model's own frame
      const h = Math.sin(i * 78.233) * 43758.5453;
      const f = h - Math.floor(h);
      const out = s.bone.position.clone().setY(0);
      if (out.lengthSq() < 1e-6) out.set(f - 0.5, 0, 0.5 - f);
      out.normalize().multiplyScalar(0.4 + 0.9 * f);
      state.v!.push(out.setY(0.6 + f));
      state.w!.push(s.axis.clone().multiplyScalar(4 + 6 * f));
      // a heap: the higher stones come to rest on the lower ones
      state.rest!.push(r.spec.hip * (0.12 + 0.35 * Math.min(1, s.bone.position.y / (r.spec.hip * 2.3))));
    });
    // What is not a stone (the belt on its chest) goes out with it: one mesh with the stones, it cannot be hidden,
    // so its bones shrink to nothing. Squashed onto the heap, it read as a machine part.
    r.hips.scale.setScalar(1e-3);
  }
  r.stones!.forEach((s, i) => {
    const v = state.v![i];
    const w = state.w![i];
    const p = s.bone.position;
    v.y -= g * dt;
    p.addScaledVector(v, dt);
    const floor = state.rest![i];
    if (p.y < floor) {
      p.y = floor;
      v.y = v.y < -1 ? -v.y * 0.25 : 0; // one small bounce, then it lies
      v.x *= 0.6;
      v.z *= 0.6;
      w.multiplyScalar(0.6);
    }
    s.bone.quaternion.premultiply(STONE_Q.setFromAxisAngle(TIP.copy(w).normalize(), w.length() * dt));
  });
  r.root.updateMatrixWorld(true);
}

function pose(r: Rig, x: number, z: number, dt: number, t: number, moving: boolean, turn: number, fighting: boolean): void {
  const s = r.spec;
  const moved = r.at ? Math.hypot(x - r.at[0], z - r.at[1]) : 0;
  r.at = [x, z];
  if (moved < 1 && dt > 0) r.speed += (moved / dt - r.speed) * Math.min(1, dt * 4);
  r.walk += ((moving ? 1 : 0) - r.walk) * Math.min(1, dt * (s.inertia ? s.inertia * 0.6 : 6));
  const k = r.walk;
  // A full cycle covers at most the model's stride, and turns at least once in 1.25 s (a slow god still steps).
  const stride = (s.stride ?? s.hip * (s.heavy ? 2.2 : 2.6)) * r.scale;
  let cycle = Math.min(stride, Math.max(0.05, r.speed) * (s.heavy ? 1.6 : 1.25));
  // A planted foot sweeps STANCE * cycle / 2 each way: no further than the leg's reach (0.45 rad by default), so a fast one steps quicker.
  const stance = s.stance ?? s.duty ?? STANCE;
  if (s.plant) cycle = Math.min(cycle, (2 * s.hip * r.scale * Math.sin(s.reach ?? 0.45)) / stance);
  if (s.gait) cycle = s.gait.stride * s.hip * r.scale;
  if (moved < 1) r.phase += (moved / cycle) * Math.PI * 2;
  const ph = r.phase;
  const swing = s.swing ?? 0.4;
  const breathe = Math.sin(t * 1.7 + r.seed);
  const bank = Math.max(-0.35, Math.min(0.35, -turn * 0.6));
  const { hips, torso } = r;
  const ease = (o: Object3D | undefined, axis: 'x' | 'y' | 'z', to: number, rate = 12) => {
    if (o) o.rotation[axis] += (to - o.rotation[axis]) * Math.min(1, dt * rate);
  };
  const lift = (o: Object3D, rest: number, by: number) => (o.position.y = rest + by);
  if (s.kind === 'walk') {
    const heavy = s.heavy ? 1 : 0;
    // Highest as the legs pass under the body, lowest as a foot lands; a heavy one drops hard on each step.
    const pass = Math.abs(Math.cos(ph));
    const bob = (heavy ? Math.pow(pass, 0.5) - 0.7 : pass - 0.6) * s.hip * (heavy ? 0.09 : 0.07) * k;
    lift(hips, r.rest[0], bob + breathe * s.hip * 0.008 * (1 - k));
    // A sampled gait's chest sways a third as much (Apollon, the user 16/12: « Moins balancer le torse »), but turns with
    // the step near as much as before (then: « un peu trop raide. Un peu plus de rotation du torse »).
    const rock = s.steady ? 0 : (s.rock ?? 1); // steady: Hadès, no roll nor turn
    const calm = (s.gait ? 0.35 : 1) * rock;
    const turn = (s.gait ? 0.75 : 1) * rock;
    ease(hips, 'z', Math.sin(ph) * (heavy ? 0.07 : 0.04) * k * calm + bank * 0.3 * k);
    ease(hips, 'y', s.plant ? 0 : Math.sin(ph) * 0.08 * k); // a hip twist would drag a planted foot
    const forward = s.upright ? 0 : 1;
    ease(hips, 'x', (heavy ? 0.05 : 0.03) * k * forward);
    ease(torso, 'y', -Math.sin(ph) * 0.14 * k * turn);
    ease(torso, 'x', ((heavy ? 0.06 : 0.04) * k + (fighting ? 0.05 : 0)) * forward + breathe * 0.012 * (1 - k));
    ease(torso, 'z', -Math.sin(ph) * (heavy ? 0.04 : 0.02) * k * calm);
    if (s.sway && !s.plant) {
      // Leg 0 (+x) is planted while cos(ph) > 0 (its foot going back), most loaded at ph = 0.
      const side = Math.cos(ph) * s.sway * k;
      const turn = Math.sin(ph) * s.sway * k;
      lift(hips, r.rest[0], bob * (1 + 0.4 * s.sway) + breathe * s.hip * 0.008 * (1 - k));
      hips.position.x = side * s.hip * 0.045;
      ease(hips, 'z', side * 0.05 + bank * 0.3 * k);
      ease(torso, 'z', -side * 0.1);
      ease(hips, 'y', turn * 0.1);
      ease(torso, 'y', -turn * 0.24);
    } else hips.position.x = 0;
    if (s.stocky) {
      lift(hips, r.rest[0], (pass - 0.6) * s.hip * 0.2 * k + breathe * s.hip * 0.008 * (1 - k));
      ease(hips, 'z', Math.sin(ph) * 0.1 * k);
      ease(torso, 'z', -Math.sin(ph) * 0.14 * k);
      ease(torso, 'y', -Math.sin(ph) * 0.22 * k);
    }
    let lean: number[] = [];
    if (s.gait) gaitLegs(r, ph, k, breathe);
    else if (s.plant) {
      // On the ground for `stance` of the cycle, the foot goes from reach ahead to reach behind at the body's pace
      // (the leg's angle is that of the foot under a fixed hip); then swung back ahead, eased.
      const reach = (stance * cycle) / 2 / (s.hip * r.scale);
      const order = [0, 0.5];
      // A run (its own `stance`): the hips drop as the planted leg leans, so that foot stays on the ground, and rise
      // between steps; the swinging foot is lifted clear of the ground instead of grazing it.
      let drop = 0;
      let off = 1;
      // How far below its joint a straight leg at `a` reaches: the shoe's lowest point, or the foot's on a sole-less spec.
      const depth = (a: number) => s.hip * Math.cos(a) - (s.sole ? Math.min(s.sole[0] * Math.sin(a), s.sole[1] * Math.sin(a)) : 0);
      let foot = -Infinity;
      // The hips' sideways tilt (below) raises one leg's joint and lowers the other's, and their forward lean adds to
      // the leg's: the shoe set down with both.
      const pitch = hips.rotation.x;
      const tilt = Math.cos(ph - Math.PI * stance) * 0.03 * k + bank * 0.3 * k;
      lean = [];
      r.legs.forEach((l, i) => {
        const u = (((ph / (Math.PI * 2) + order[i]) % 1) + 1) % 1;
        const w = (u - stance) / (1 - stance);
        const f = u < stance ? 1 - (2 * u) / stance : -1 + 2 * w * w * (3 - 2 * w);
        const a = Math.asin(Math.max(-1, Math.min(1, f * reach)));
        l.rotation.x = -a * k;
        lean.push(a);
        if (r.shins[i]) {
          // Off the ground the knee bends, most halfway through the swing, the thigh brought forward with it; on the
          // ground the leg stays straight, so the planted foot does not move.
          const bend = u < stance ? 0 : Math.sin(Math.PI * w) * 0.75 * k;
          r.shins[i].rotation.x = bend;
          l.rotation.x -= bend * 0.35;
        }
        if (!s.stance) return;
        if (u < stance) drop = Math.max(drop, s.hip * (1 - Math.cos(a)));
        else off = Math.min(off, w);
        if (u < stance) foot = Math.max(foot, depth(a - pitch) * Math.cos(tilt) - l.position.x * Math.sin(tilt));
        // No hop to carry it (RigSpec.sole): the foot lifted further, clear of the ground as it swings through.
        l.position.y = u < stance ? 0 : Math.sin(Math.PI * w) * s.hip * (s.sole ? 0.5 : 0.3) * k;
      });
      if (s.stance) {
        const edge = s.hip * (1 - Math.sqrt(1 - reach * reach));
        // Both feet up for (0.5 - stance) of the cycle: a hop, from the last foot's push-off to the next landing.
        const hop = drop ? 0 : Math.sin((Math.PI * off * (1 - stance)) / (0.5 - stance)) * s.hip * 0.1;
        if (s.sole) {
          // Between steps, from the toe's push-off to the heel's landing, the hips go straight from one height to the other.
          const air = Math.min(1, (off * (1 - stance)) / (0.5 - stance));
          const reached = Math.asin(Math.min(1, reach));
          const at = foot > -Infinity ? foot : depth(-reached) + (depth(reached) - depth(-reached)) * air;
          lift(hips, r.rest[0], (at - s.hip) * k + breathe * s.hip * 0.008 * (1 - k));
        } else lift(hips, r.rest[0], (drop ? -drop : -edge + hop) * k + breathe * s.hip * 0.008 * (1 - k));
        // A sway in time with the steps: 1 with leg 0 (+x) halfway through its stance, -1 with leg 1. The chest leans
        // over the planted foot, the hips tilt a little the other way, and the shoulders turn against the forward leg.
        const side = Math.cos(ph - Math.PI * stance);
        hips.rotation.z = tilt;
        torso.rotation.z = -side * 0.08 * k;
        // A full turn of the chest each step, the shoulder against the forward foot (the Nain, backlog 171, 04/12: 0.14
        // barely showed); the chest carries no foot, so none slides.
        torso.rotation.y = ((lean[0] - lean[1]) / (2 * Math.asin(Math.min(1, reach)))) * 0.42 * k;
      }
      if (!s.stance && s.sway && s.kind === 'walk') {
        // The weight carried over the planted foot (1 with leg 0, +x, halfway through its stance): the hips shift
        // over it and the chest leans with them, the legs turned back in so both feet stay where they are.
        const side = Math.cos(ph - Math.PI * stance) * s.sway * k;
        hips.position.x = side * s.hip * 0.09;
        hips.rotation.z = bank * 0.3 * k;
        const keep = -Math.asin(Math.max(-1, Math.min(1, hips.position.x / s.hip)));
        r.legs.forEach((l) => (l.rotation.z = keep));
        torso.rotation.z = -side * (s.roll ?? 0.09);
        torso.rotation.y = -Math.sin(ph) * 0.12 * s.sway * k;
      }
      if (!s.stance && s.twist && s.kind === 'walk') {
        // The chest turned with the step as the Nain's, the shoulder against the forward foot (the Minotaure, the user
        // 23/12: « rotation du corps pour accompagner la marche au lieu de rester toujours de face »); it carries no foot.
        torso.rotation.y = ((lean[0] - lean[1]) / (2 * Math.asin(Math.min(1, reach)))) * s.twist * k;
      }
      if (!s.stance && s.pivot && s.kind === 'walk') {
        // Turned on the planted foot (Thor, the user, 03/12: no sway, the body turning right and left on the foot on
        // the ground): hips and chest turn about the vertical, the hips moved so that foot stays where it is.
        const side = Math.cos(ph - Math.PI * stance);
        const yaw = side * s.pivot * k;
        const m = side >= 0 ? 1 : -1;
        const b = m * (s.blend ?? 0);
        hips.rotation.y = yaw;
        hips.position.x = b * (1 - Math.cos(yaw));
        hips.position.z = b * Math.sin(yaw);
        r.legs.forEach((l) => (l.rotation.y = -yaw));
        // The chest turns further than the hips (Thor, the user, 04/12: more swing to the chest): it carries no foot.
        torso.rotation.y = yaw * 1.4 * rock;
      }
      if (s.grounded && !s.stance) {
        if (s.halt && !moving && r.strode && r.walk < 0.999) {
          // Halted: each foot where it last stood, then the one further out stepped in under the hips (the hips stay higher
          // over the nearer one, the stepping knee folds less), then the other.
          const h = (r.halt ??= { from: r.strode, t: 0 });
          h.t += dt;
          const order = [0, 1].sort((a, b) => Math.abs(h.from[b]) - Math.abs(h.from[a]));
          const still: number[] = [];
          const up: number[] = [];
          order.forEach((i, j) => {
            const e = Math.max(0, Math.min(1, h.t / s.halt! - j));
            still[i] = h.from[i] * (1 - e * e * (3 - 2 * e));
            // Lifted clear of the ground on its way, its knee bent by the solve below.
            up[i] = Math.abs(h.from[i]) > 0.02 ? Math.sin(Math.PI * e) * s.hip * 0.06 : 0;
            // (no shins on a god without knees, should one be given a halt: nothing to straighten)
            if (r.shins[i]) r.shins[i].rotation.x = 0;
          });
          ground(r, still, 1, dt, up);
        } else {
          if (moving) r.halt = undefined;
          ground(r, lean, k, dt);
          if (s.halt && moving) r.strode = lean.map((a) => a * k);
        }
      }
    } else if (s.kind === 'walk') {
      ease(r.legs[0], 'x', Math.sin(ph) * swing * k, 18);
      ease(r.legs[1], 'x', -Math.sin(ph) * swing * k, 18);
    } else
      r.legs.forEach((l, i) => {
        // Diagonal pairs: fore left with hind right.
        const diag = i === 0 || i === 3 ? 0 : Math.PI;
        ease(l, 'x', Math.sin(ph + diag) * swing * k, 18);
      });
    if (s.armsIn && lean.length) {
      // Each arm back as its side's leg goes forward, as far as the leg leans; drawn in against the body.
      const full = Math.asin(Math.min(1, (stance * cycle) / 2 / (s.hip * r.scale)));
      r.arms.forEach((a, i) => {
        ease(a, 'x', (lean[i] / full) * (s.armSwing ?? 0.6) * k + (fighting ? -(s.fightRaise ?? 0.25) : 0), 16);
        // The arms that hold something in against the body standing too (the Nain, the user, 04/12: the hammer held
        // too high and too far out, then the shield likewise).
        const holds = Object.values(s.props ?? {}).includes(i);
        ease(a, 'z', (i ? 1 : -1) * (holds ? s.armsIn! * (1.7 - 0.7 * k) : s.armsIn! * k), 10);
      });
    } else
      r.arms.forEach((a, i) => {
        const carried = s.carry && i === Object.values(s.props ?? {})[0]; // the weapon's arm: the Minotaure's arms are props too
        const free = s.freeSwing !== undefined && (s.carry ? !carried : !holding(s, i));
        const x = (i ? 1 : -1) * Math.sin(ph) * swing * ((free ? s.freeSwing : s.armSwing) ?? 0.6) * k;
        if (s.carry && carried) {
          ease(a, 'x', x - s.carry[0], 10);
          ease(a, 'z', (i ? -1 : 1) * s.carry[1], 10);
          return;
        }
        ease(a, 'x', (x > 0 && s.swingBack !== undefined ? x * s.swingBack : x) + (fighting ? -(s.fightRaise ?? 0.25) : 0), 10);
      });
    if (s.armsDown) r.arms.forEach((a, i) => !holding(s, i) && ease(a, 'z', (i ? 1 : -1) * s.armsDown!, 10));
    if (s.elbowSwing) {
      // Each forearm bends most a little after its arm has swung forward (its arm's sway, a quarter beat late).
      const bend = (i: number) => -s.elbowSwing! * (0.5 + 0.5 * (i ? 1 : -1) * -Math.sin(ph - 0.9)) * k;
      if (r.fore && s.fore) r.fore.rotation.set(bend(s.fore.arm) + (s.foreRest ?? 0), 0, 0);
      const held = Object.values(s.props ?? {})[0];
      if (held !== undefined) r.elbowFlex = bend(held) * (s.heldFlex ?? 0.5);
      // A forearm of its own on the props arm and no hold of the view's to turn it (Odin): it bends there.
      if (r.grasp && held !== undefined && s.flexGrasp) r.grasp.rotation.set(r.elbowFlex!, 0, 0);
      r.elbows?.forEach((e, i) => e.rotation.set(i === held ? r.elbowFlex! : bend(i), 0, 0));
    } else r.elbows?.forEach((e) => (ease(e, 'x', -0.2, 10), ease(e, 'y', 0, 10), ease(e, 'z', 0, 10))); // a little bent, at ease
    return;
  }
  if (s.kind === 'float' && s.rooted) {
    lift(hips, r.rest[0], 0);
    ease(hips, 'x', 0, 6);
    ease(hips, 'z', 0, 6);
    ease(r.legs[0], 'x', 0, 4);
    ease(r.legs[0], 'z', 0, 4);
    ease(torso, 'x', 0.12 * k + breathe * 0.02, 6);
    ease(torso, 'z', bank * k * 0.5 + Math.sin(t * 1.1 + r.seed) * 0.02, 6);
    r.arms.forEach((a, i) => {
      ease(a, 'x', 0.2 * k + Math.sin(t * 2 + r.seed + i * 1.4) * 0.08 + (fighting ? -0.4 : 0), 5);
      ease(a, 'z', (i ? -1 : 1) * (0.06 + Math.sin(t * 1.3 + i) * 0.03), 5);
    });
    return;
  }
  if (s.kind === 'float') {
    // Drifts up and down, leans into its way, its hem trailing behind; a heavy one (a rock) lurches.
    // With inertia the drift and sway swell as it goes, a float carried along.
    const carry = s.inertia ? 1 + k * 0.8 : 1;
    const drift = Math.sin(t * (s.heavy ? 3 : 1.6) + r.seed) * s.hip * (s.heavy ? 0.05 : 0.08) * carry;
    const lurch = s.heavy ? Math.abs(Math.sin(ph)) * s.hip * 0.12 * k : 0;
    lift(hips, r.rest[0], drift + lurch);
    ease(hips, 'x', 0.16 * k, s.inertia ? s.inertia * 0.6 : 6);
    ease(hips, 'z', bank * k + Math.sin(t * 1.1 + r.seed) * 0.03 * carry, 6);
    ease(torso, 'x', -0.05 * k + breathe * 0.02, 6);
    ease(r.legs[0], 'x', -0.3 * k + Math.sin(t * 2.6 + r.seed) * 0.06, 4);
    ease(r.legs[0], 'z', Math.sin(t * 1.9 + r.seed) * 0.05, 4);
    r.arms.forEach((a, i) => {
      ease(a, 'x', 0.35 * k + Math.sin(t * 2 + r.seed + i * 1.4) * 0.1 + (fighting ? -0.4 : 0), 5);
      ease(a, 'z', (i ? -1 : 1) * (0.08 + Math.sin(t * 1.3 + i) * 0.04), 5);
    });
    return;
  }
  if (s.kind === 'fly' && s.glide) {
    // Setting off, a burst of wide fast beats (1.4 s); then slow beats with glides between, wings held a little up.
    const f = (r.flap ??= { ph: r.seed, amp: 0.35, rate: 5, boost: 1, was: false });
    if (moving && !f.was) f.boost = 1;
    f.was = moving;
    f.boost = Math.max(0, f.boost - dt / 1.4);
    const glide = moving ? Math.max(0, Math.min(1, Math.sin(t * 0.7 + r.seed) * 1.6 + 0.4)) : 1;
    const [amp, rate] = f.boost > 0 ? [0.32 + f.boost * 0.33, 5 + f.boost * 5] : moving ? [0.28 * glide, 3.2] : [0.34, 5];
    const e = Math.min(1, dt * 3);
    f.amp += (amp - f.amp) * e;
    f.rate += (rate - f.rate) * e;
    f.ph += f.rate * dt;
    const flap = f.amp * Math.sin(f.ph) + 0.1;
    r.wings.forEach((wg, i) => (wg.rotation.z = (i ? -1 : 1) * flap));
    lift(hips, r.rest[0], -Math.cos(f.ph) * s.hip * 0.3 * f.amp);
    return;
  }
  if (s.kind === 'fly') {
    // Wingbeats, faster on the way; the body rises on each downstroke, dangling legs kick back.
    const rate = moving ? 9 : 5;
    const beat = Math.sin(t * rate + r.seed);
    const flap = beat * (moving ? 0.55 : 0.35);
    r.wings.forEach((wg, i) => (wg.rotation.z = (i ? -1 : 1) * (flap + 0.1)));
    lift(hips, r.rest[0], -Math.cos(t * rate + r.seed) * s.hip * 0.06);
    ease(torso, 'x', 0.1 * k, 6);
    // A throw's arm back to rest after it (units.ts rigStrike poses it, and leaves it where the blow ended).
    r.arms.forEach((a) => (ease(a, 'x', 0, 6), ease(a, 'z', 0, 6)));
    return;
  }
  if (s.kind === 'roots') {
    // An octopus's crawl (the user, 04/12): a wave runs round the trunk; each root in turn lifts, reaches out ahead, comes
    // down and grips, then sweeps back under the trunk, pulling it on. Each bone a little after the one before, so the
    // wave also runs down the root to its tip. At rest the tips stir.
    // A root on the ground is a foot (the user, 04/12: no sliding, the trunk rigid, the roots stretching and shrinking):
    // for DUTY of each cycle its tip stays where it gripped while the trunk goes on over the ground it covers (the phase
    // runs with the distance): the root shrinks back as the trunk is pulled on (along it) and swings about its foot
    // (across it); then it lifts, stretches ahead and grips again. The trunk itself never bends.
    // RigSpec.sway: the trunk rocks side to side once a cycle and nods forward with each pull, a slow breath at rest.
    if (s.sway) {
      ease(torso, 'z', Math.sin(ph) * s.sway * k + breathe * s.sway * 0.15 * (1 - k), 6);
      ease(torso, 'x', (0.35 + 0.65 * Math.cos(ph * 2)) * s.sway * 0.6 * k, 6);
    }
    const DUTY = 0.6;
    const span = (DUTY * cycle * k) / r.scale;
    r.tents.forEach((chain, i) => {
      const rest = chain.map((b) => (b.userData.rest ??= b.position.clone()) as Vector3);
      const a = Math.atan2(rest[1].z + rest[0].z, rest[1].x + rest[0].x);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const f = ((((ph - a) / (Math.PI * 2)) % 1) + 1) % 1;
      const swing = f > DUTY ? (f - DUTY) / (1 - DUTY) : 0;
      // where the tip is, +z ahead: from half a span ahead to half behind on the ground, back ahead in the air
      const d = span * (swing ? swing - 0.5 : 0.5 - f / DUTY);
      const axis = TANGENT.set(-sa, 0, ca);
      const lift = Math.sin(Math.PI * swing) * k;
      // A tentacle (the user, 04/12, spec.arch / spec.curl): pulling in, it humps up in the middle, the hump easing off
      // as it reaches out again; reaching, it curls its tip down to seize the ground ahead.
      const hump = (s.arch ?? 0) * k * (swing ? 1 - swing : f / DUTY);
      const curl = (s.curl ?? 0) * lift;
      const bend = [0, 1, 2].map((j) => {
        // each bone's angle adds to its parent's: lifted, the tip ends up at most about 0.6 rad off the ground
        const up = lift * [0.3, 0.18, 0.12][j];
        const grip = swing ? 0 : -[0, 0.06, 0.1][j] * k;
        const stir = Math.sin(t * 1.3 + i * 1.7 + j * 0.8 + r.seed) * 0.05 * (j + 1) * (1 - k);
        return up + grip + stir + curl * [0.2, 0.5, -1][j];
      });
      // Where the tip, one outer joint's length past the last, is to be, from the root's foot: d ahead of where it lies at
      // rest. The root turns about its foot to face it and stretches or shrinks to reach it, its two outer joints sliding
      // along it; on the ground, the hump's last bone turns back as much as keeps the tip down where it is. Both found by
      // a few secant steps.
      const rx = rest[1].x + 2 * rest[2].x;
      const rz = rest[1].z + 2 * rest[2].z;
      const want = Math.hypot(rx, rz + d);
      const tip = (along: number, humped: number, back: number) => {
        BEND[0].setFromAxisAngle(axis, bend[0] + humped);
        BEND[1].setFromAxisAngle(axis, bend[1] - humped);
        BEND[2].setFromAxisAngle(axis, bend[2] - humped + back);
        TIP.copy(rest[2]).applyQuaternion(BEND[2]);
        TIP.add(STEP.set(rest[2].x + ca * along, rest[2].y, rest[2].z + sa * along)).applyQuaternion(BEND[1]);
        return TIP.add(STEP.set(rest[1].x + ca * along, rest[1].y, rest[1].z + sa * along)).applyQuaternion(BEND[0]);
      };
      const solve = (f: (x: number) => number, goal: number, x: number, slope: number) => {
        let [x0, y0] = [x, f(x)];
        let x1 = x0 + (goal - y0) / slope;
        for (let n = 0; n < 6; n++) {
          const y1 = f(x1);
          if (Math.abs(y1 - goal) < 1e-4 || y1 === y0) break;
          // a secant step, no longer than a fifth of a unit (or radian): past a fold it would leap away
          [x0, y0, x1] = [x1, y1, x1 + Math.max(-0.2, Math.min(0.2, ((goal - y1) * (x1 - x0)) / (y1 - y0)))];
        }
        return x1;
      };
      const flat = solve((x) => (tip(x, 0, 0), TIP.x * ca + TIP.z * sa), want, 0, 2);
      let a1 = flat;
      let back = 0;
      let humped = hump;
      const low = tip(flat, 0, 0).y; // the tip as low as without the hump
      // a hump the last bone cannot bring the tip down from (a root pulled in short) is lowered till it can
      for (let tries = 0; humped && tries < 4; tries++, humped *= 0.5) {
        a1 = flat;
        back = 0;
        for (let n = 0; n < 3; n++) {
          back = solve((x) => tip(a1, humped, x).y, low, back, 0.3);
          a1 = solve((x) => (tip(x, humped, back), TIP.x * ca + TIP.z * sa), want, a1, 2);
        }
        if (Math.abs(tip(a1, humped, back).y - low) < 0.005) break;
      }
      if (humped < hump / 8) [a1, back, humped] = [flat, 0, 0];
      tip(a1, humped, back);
      chain.forEach((bone, j) => bone.quaternion.copy(BEND[j]));
      chain[1].position.set(rest[1].x + ca * a1, rest[1].y, rest[1].z + sa * a1);
      chain[2].position.set(rest[2].x + ca * a1, rest[2].y, rest[2].z + sa * a1);
      const swivel = a - Math.atan2(rz + d, rx);
      chain[0].quaternion.premultiply(YAW.setFromAxisAngle(UP, Math.atan2(Math.sin(swivel), Math.cos(swivel)))); // the short way
    });
    return;
  }
  // A serpent sways in waves running up its rings, faster as it goes.
  const wave = t * (2 + 2 * k) + ph * 0.5;
  r.segs.forEach((g, i) => {
    if (i === 0) return;
    ease(g, 'z', Math.sin(wave - i * 0.9) * (0.06 + 0.06 * k), 8);
    ease(g, 'y', Math.cos(wave - i * 0.9) * 0.08, 8);
  });
}
