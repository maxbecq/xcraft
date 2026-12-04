import { Box3, BufferAttribute, DetachedBindMode, BufferGeometry, type Group, Matrix4, Mesh, Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three';

/**
 * The Dieux are drawn as single blocks (one mesh per material, no limbs, no skeleton): they glided over the ground.
 * Each gets a small skeleton made up at load time (procRig), its bones placed from its silhouette (RIGS) and its
 * vertices bound to them with soft weights, so a robe bends instead of tearing. The view then walks, floats, flies or
 * slithers those bones (stepRig), by the ground actually covered so feet keep pace with the speed. Render only.
 *
 * Measures are in the model's own units (as loaded, facing +Z, feet at y = 0).
 */
export interface RigSpec {
  /** walk: two legs. quad: four. float: no legs, a hem that trails. fly: wings. serpent: a body that sways in rings. */
  kind: 'walk' | 'quad' | 'float' | 'fly' | 'serpent';
  /** Height of the hips (legs pivot there) or of the waist for a float. */
  hip: number;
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
  /** Wings: beyond |x| > [0], their root at height [1], up to [2] (default just above). */
  wings?: [number, number, number?];
  /** quad: shoulders and hips at |x| = [0], fore legs at z = [1], hind legs at z = [2] (a tail behind stays on the hips). */
  paws?: [number, number, number];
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
   * quad, a lion (the Sphinx, 04/12): sits up at rest as on its board (in stone too), rises hindquarters first, walks
   * in a lateral sequence, its tail a bone of its own at [z, y] (model frame). `gallop`: a rotary gallop when it charges.
   */
  lion?: { tail: [number, number]; gallop?: boolean; blades?: [number, number, number] };
  /**
   * fly, a dragon held like a bird in flight (the Drake, the user, 04/12): its fore and hind legs folded back under the
   * belly, its neck brought forward and its tail held out in line. Each bone's root [y, z] (model frame).
   */
  flight?: { neck: [number, number]; tail: [number, number]; fore: [number, number]; hind: [number, number] };
  /** A god's circle and ornaments on the ground: flat parts low and wide stay put. */
  ring?: boolean;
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
  /** Triangles bridging an arm and a leg dropped: a fist modelled welded to the knee no longer stretches into a sheet
   * when the arm swings (the Immortel, 03/12). */
  cut?: boolean;
  /** Below this height each vertex is wholly an arm's or wholly the body's, and triangles joining the two dropped: a
   * fist hanging by the hem no longer drags shards of it when the arm strikes (the base and earth elementals, 03/12). */
  cutArm?: number;
  /** Below this height only `limb` gives arm weight: a fist hanging by the thigh no longer took the thigh's outer side,
   * which slid along the ground with the blow (the Minotaure, 04/12). */
  armLow?: number;
  /** Knee height (model units): each leg's shin below it on a bone of its own, bent as the foot swings through (Thor,
   * the user, 04/12: "plier les genoux pendant la marche"). */
  knee?: number;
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
   * The props arm's elbow (model frame): its forearm and fist past it go on a bone of their own carrying the grip, so
   * the view turns fist and forearm with the shaft and the shaft stays across the fist as made (Thor, 03/12).
   */
  grasp?: [number, number, number];
  /** A short, stocky walker: the body bobs deeper on each step and the shoulders roll against the hips. */
  stocky?: boolean;
  /**
   * A massive walker's weight going from foot to foot (Thor, 03/12), this much: the hips shifted and rolled over the
   * planted foot, the chest leaning over it, the shoulders turned against the hips, a rise and fall with each step.
   */
  sway?: number;
  /** A planted walk turned on the foot on the ground, hips and chest about the vertical (rad, each way). */
  pivot?: number;
  /** Walking, the arms come this far in towards the body (radians) and swing with the planted legs, each against its
   * own side's leg: a model posed with its arms held out. */
  armsIn?: number;
  /**
   * A body with weight (the Élémentaires, the user, 03/12): it gathers speed as it sets off and slows to a halt, its
   * place trailing the sim's on a damped spring this stiff (units.ts drift), its sway growing with its speed.
   */
  inertia?: number;
  /**
   * float: a skirt that rests on the ground (Gaïa's forest, 03/12): it never dips nor tilts, so its edge stays on the
   * ground; only the body above the waist breathes and leans into its way.
   */
  rooted?: boolean;
}

/**
 * The Dieux's silhouettes (tools/blender/dieux, and the image-to-3D Minotaure and Gaïa), read off their models:
 * legs below `hip`, robes on the gods, wings and arms beyond their x.
 */
/** Share of a planted gait's cycle a foot stays on the ground. */
const STANCE = 0.6;
/** The same in a lion's gallop: all four feet up between the fore and the hind pair. */
const GALLOP = 0.35;

export const RIGS: Record<string, RigSpec> = {
  // Gods: robed, legs under the robe; their circle on the ground.
  // Feet planted on all but Gaïa (the user, 03/12: they slid, the body going on while a foot was down).
  // Thor B3 (Meshy, 03/12): shoulders at 2.85, arms beyond the broad chest; his hammer a part of its own, whole on arm 1
  // (his right hand, -x, as on the board: units.ts hammer swings arm 1).
  // His fist round the shaft at (-0.78, 2.45, 0.31): the hammer turns there (03/12, held head down at rest, swung
  // overhead with both hands).
  thor: { kind: 'walk', depth: 0.4, hip: 1.25, blend: 0.25, swing: 0.3, arms: [0.75, 2.85, 3.5], armSwing: 0.4, props: { marteau: 1 }, grip: [-0.75, 2.45, 0.23], grasp: [-0.8, 2.42, -0.55], armBack: -0.25, pivot: 0.12, plant: true, reach: 0.6, knee: 0.62,
    hands: [[1, -0.73, 2.4, 0.22, 0.26], [1, -0.8, 2.45, -0.25, 0.22], [0, 0.8, 1.8, 0.18, 0.2]],
    fore: { arm: 0, elbow: [0.86, 2.35, -0.05], hand: [0.8, 1.8, 0.18] }, ring: true, heavy: true },
  odin: { kind: 'walk', depth: 0.4, hip: 1.3, blend: 0.4, swing: 0.2, plant: true, reach: 0.6, arms: [0.48, 2.25], ring: true },
  apollon: { kind: 'walk', depth: 0.4, hip: 1.1, blend: 0.22, swing: 0.32, plant: true, reach: 0.6, arms: [0.5, 2.25], ring: true },
  seth: { kind: 'walk', depth: 0.4, hip: 1.2, blend: 0.4, swing: 0.2, plant: true, arms: [0.55, 2.2], ring: true },
  athena: { kind: 'walk', depth: 0.4, hip: 1.25, blend: 0.4, swing: 0.2, plant: true, reach: 0.6, arms: [0.48, 2.2], ring: true },
  isis: { kind: 'walk', depth: 0.4, hip: 1.3, blend: 0.45, swing: 0.16, plant: true, reach: 0.6, arms: [0.5, 2.25], ring: true },
  hades: { kind: 'walk', depth: 0.4, hip: 1.25, blend: 0.35, swing: 0.2, plant: true, reach: 0.6, arms: [0.48, 2.25], ring: true },
  osiris: { kind: 'walk', depth: 0.4, hip: 1.25, blend: 0.35, swing: 0.2, plant: true, reach: 0.6, arms: [0.48, 2.25], ring: true },
  frigg: { kind: 'float', hip: 1.2, arms: [0.48, 2.25] },
  // Gaïa X-D (Meshy t2.5, tools/meshy/gaia-xd.py, 03/12), 3.5 high, 0.85 of Thor: shoulders at 2.8, arms apart from the
  // torso past |x| 0.38; her hands hang low beside the bell, so the arms are cut above it (hip 2.0) and only their upper
  // part sways.
  gaia: { kind: 'float', hip: 2.0, arms: [0.38, 2.8], armBack: -0.15, rooted: true },
  // Their troops.
  // The marble and gold Nain (2026-11-29, recherches-visuelles/dieux/concepts/nain-marbre): shield on arm 0 (+x),
  // hammer on arm 1.
  // Its feet planted (the user, 2026-11-29: it slid, its legs too slow for the ground it covered), stepping wide.
  // Its short legs at 2.8 tiles/s stepped six times a second, tiny steps (the user, 2026-12-03: still sliding): it
  // runs, both feet up between steps, each stride as long as the ground it covers. Then half that pace (the user,
  // 2026-12-03), strides twice as long: each foot down a fifth of the cycle, bounding. Then a little quicker (the
  // user, 0.9.215): strides 1.22, not 1.6, so 23 % more steps at the same speed, each still as long as the ground covered.
  nain: { kind: 'walk', hip: 0.22, blend: 0.06, swing: 0.75, plant: true, reach: 0.75, stance: 0.2, stride: 1.22, armSwing: 0.5, armsIn: 0.36, arms: [0.22, 0.55], props: { bouclier: 0, marteau: 1 }, stocky: true },
  // Longer strides, the torso rolling with them (the user, 03/12).
  // Its arms cut off whole (tools/meshy/armsplit.py; the user, 04/12: "des bouts restent collés au corps", holes
  // where the runtime cut dropped triangles), turning about their shoulders behind the chest.
  minotaure: { kind: 'walk', hip: 0.5, blend: 0.1, swing: 0.65, stride: 2.0, plant: true, reach: 0.7, sway: 1, arms: [0.52, 1.32], armZ: -0.25, armSwing: 0.25, props: { hache: 1, brasa: 0, brasb: 1 }, bare: true },
  // The fiche unités v11 models (Meshy t2.5; 03/12), measured on them: the Élémentaires are genies,
  // no legs, their waist at the gold ring, their thick arms hanging beyond the chest.
  // Longer strides, the torso rolling with them (the user, 03/12). Then feet planted (the user, 03/12: they slid, the
  // body going on while a foot was down), the Titan swaying hard from one foot to the other.
  titan: { kind: 'walk', hip: 0.6, blend: 0.1, swing: 0.55, stride: 2.4, plant: true, reach: 0.7, sway: 2.3, roll: 0.12, arms: [0.45, 1.35], heavy: true, props: { baton: 1 } },
  immortel: { kind: 'walk', hip: 0.5, blend: 0.12, swing: 0.6, stride: 2.0, plant: true, reach: 0.7, sway: 1, armSwing: 0.9, arms: [0.4, 1.3], props: { brasa: 0, brasb: 1 }, bare: true },
  golem: { kind: 'walk', hip: 0.42, blend: 0.12, swing: 0.35, heavy: true, plant: true, reach: 0.6 },
  pretresse: { kind: 'walk', hip: 0.42, blend: 0.12, swing: 0.14, plant: true, arms: [0.11, 0.7] },
  // A lion's gait (the user, 04/12): sits at rest, a lion's walk, a cheetah's gallop only when it charges.
  // Measured on its piste F model (Meshy, 04/12): a standing lion, its belly at 0.42, paws under the shoulders and the haunches.
  sphinx: { kind: 'quad', hip: 0.42, blend: 0.1, swing: 0.45, paws: [0.12, 0.52, -0.2], plant: true, lion: { tail: [-0.46, 0.55], gallop: true, blades: [0.14, 0.62, 0.45] } },
  esprit: { kind: 'float', hip: 0.35, arms: [0.12, 0.45] },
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
  // Its fiche v11 model (Meshy, 04/12): wings spread from the shoulders at 0.6, up to their tips at 1.0.
  drake: { kind: 'fly', hip: 0.45, wings: [0.25, 0.6, 1.0], flight: { neck: [0.55, 0.4], tail: [0.3, -0.08], fore: [0.3, 0.44], hind: [0.22, 0.03] } },
  corbeau: { kind: 'fly', hip: 0.7, wings: [0.04, 0.75] },
  // The Humains' Plésiosaure (its Rodin model, made symmetric by tools/meshy/plesiosym.py): its whole wings from its
  // shoulders out, at any height, weighted softly into its flanks.
  plesiosaure: { kind: 'fly', hip: 0.1, wings: [0.15, 0.22, 0.8], glide: true },
  jormungandr: { kind: 'serpent', hip: 0.2 },
};

const smooth = (a: number, b: number, x: number) => {
  const c = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return c * c * (3 - 2 * c);
};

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
  arms: Object3D[];
  wings: Object3D[];
  segs: Object3D[];
  /** The props' hand and the shaft in it (RigSpec.grip), at rest at the same place. */
  grip?: Object3D;
  haft?: Object3D;
  /** The forearm (RigSpec.fore), under its arm. */
  fore?: Object3D;
  /** The props arm's forearm and fist (RigSpec.grasp), carrying the grip. */
  grasp?: Object3D;
  /** Rest heights of hips and torso; gait phase; how much it walks (0..1); last place; ground speed; world size of a model unit. */
  rest: [number, number];
  phase: number;
  walk: number;
  at: [number, number] | undefined;
  speed: number;
  scale: number;
  seed: number;
  /** A lion's tail (RigSpec.lion), a flyer's (RigSpec.flight). */
  tail?: Object3D;
  /** A lion's shoulder blades (RigSpec.lion.blades), +x then -x. */
  blades?: Object3D[];
  /** A flyer's neck, and its fore and hind legs (RigSpec.flight). */
  neck?: Object3D;
  paws?: Object3D[];
  /** A lion sitting: hindquarters and shoulders (1 sat, 0 up); seconds it has stood still; how much it gallops (0..1). */
  sit?: [number, number];
  idle?: number;
  run?: number;
  /** A glide flyer's wingbeat: its phase, amplitude and pace, its burst on setting off, and whether it was moving. */
  flap?: { ph: number; amp: number; rate: number; boost: number; was: boolean };
}

/**
 * Turns a Dieux model into skinned meshes bound to a skeleton made from `spec` (one mesh per material still: no
 * draw call added). The bones stand apart from the scene, in the model's own frame, bound detached: every mesh of
 * every copy then draws with the same bind matrices, where bones in the scene made three send each mesh its own
 * (1 700 matrix uploads a frame in a battle of 160 Dieux, a third more render time). A copy (models.ts model) clones
 * the bones and binds its own skeleton; the view moves them and works out their matrices (stepRig).
 */
export function procRig(scene: Group, spec: RigSpec): void {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  const top = box.max.y;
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
  const torso = node('torso', hips, 0, spec.hip);
  const bones: Object3D[] = [root, hips, torso];
  const legs: Object3D[] = [];
  const blend = spec.blend ?? half * 0.2;
  if (spec.kind === 'walk') for (const s of [1, -1]) legs.push(node(`leg_${legs.length}`, hips, s * blend, spec.hip));
  const shins = spec.knee ? legs.map((l, i) => node(`shin_${i}`, l, (i ? -1 : 1) * blend, spec.knee!)) : [];
  if (spec.kind === 'float') legs.push(node('leg_0', hips, 0, spec.hip));
  if (spec.kind === 'quad') for (const z of [spec.paws![1], spec.paws![2]]) for (const s of [1, -1]) legs.push(node(`leg_${legs.length}`, hips, s * spec.paws![0], spec.hip, z));
  const fl = spec.flight;
  const tail = spec.lion ? node('tail', hips, 0, spec.lion.tail[1], spec.lion.tail[0]) : fl ? node('tail', hips, 0, ...fl.tail) : undefined;
  const bl = spec.lion?.blades;
  const blades = bl ? [1, -1].map((m, i) => node(`blade_${i}`, torso, m * bl[0], bl[1], bl[2])) : [];
  const neck = fl ? node('neck', torso, 0, ...fl.neck) : undefined;
  const paws = fl ? [node('paw_0', hips, 0, ...fl.fore), node('paw_1', hips, 0, ...fl.hind)] : [];
  const arms = spec.arms ? [1, -1].map((s, i) => node(`arm_${i}`, torso, s * spec.arms![0], spec.arms![1], spec.armZ)) : [];
  const wings = spec.wings ? [1, -1].map((s, i) => node(`wing_${i}`, torso, s * spec.wings![0], spec.wings![1])) : [];
  const segs: Object3D[] = [];
  if (spec.kind === 'serpent') {
    let parent: Object3D = root;
    for (let i = 0; i < 5; i++) segs.push((parent = node(`seg_${i}`, parent, 0, box.min.y + ((top - box.min.y) * i) / 5)));
  }
  // The props' hand, on the arm holding them, and the shaft sliding in it.
  const held = Object.values(spec.props ?? {})[0];
  const grasp = spec.grasp && spec.grip && arms[held] ? node('grasp', arms[held], ...spec.grasp) : undefined;
  const grip = spec.grip && arms[held] ? node('grip', grasp ?? arms[held], ...spec.grip) : undefined;
  const haft = grip ? node('haft', grip, ...spec.grip!) : undefined;
  const fore = spec.fore && arms[spec.fore.arm] ? node('fore', arms[spec.fore.arm], ...spec.fore.elbow) : undefined;
  bones.push(...(tail ? [tail] : []), ...blades, ...(neck ? [neck] : []), ...paws, ...legs, ...shins, ...arms, ...wings, ...segs, ...(grip ? [grip, haft!] : []), ...(fore ? [fore] : []), ...(grasp ? [grasp] : []));
  const shoulder = spec.fore && arms[spec.fore.arm] ? arms[spec.fore.arm].getWorldPosition(new Vector3()) : undefined;
  const along = shoulder && new Vector3(...spec.fore!.hand).sub(shoulder).normalize();
  const elbow = spec.fore && new Vector3(...spec.fore.elbow);
  const graspAt = grasp && new Vector3(...spec.grasp!);
  const graspTo = grasp && new Vector3(...spec.grip!);
  const q = new Vector3();
  const index = (o: Object3D) => bones.indexOf(o);
  const meshes: Mesh[] = [];
  scene.traverse((o) => void (o instanceof Mesh && !(o instanceof SkinnedMesh) && meshes.push(o)));
  const w = new Array<number>(bones.length);
  const p = new Vector3();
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
    const pos = g.getAttribute('position');
    // Marked cloth (tools/meshy/thor-capemask.py): none of it on the arms, which swing in front of it.
    const cape = g.getAttribute('_cape');
    const n = pos.count;
    // Bytes: a few bones, weights to 1/255.
    const skinIndex = new Uint8Array(n * 4);
    const skinWeight = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      w.fill(0);
      weigh(spec, p, w, { root, hips, torso, tail, blades, neck, paws, legs, arms, wings, segs, index, top, half, blend, low: box.min.y });
      // Before the hands: the cloth welded to a hand still goes with it.
      const c = cape ? cape.getX(i) : 0;
      if (c > 0)
        for (const arm of arms) {
          const a = index(arm);
          w[index(torso)] += w[a] * c;
          w[a] *= 1 - c;
        }
      // The leg's weight below the knee goes to its shin, eased over a band round it.
      shins.forEach((sh, i) => {
        const f = 1 - smooth(spec.knee! - 0.1, spec.knee! + 0.1, p.y);
        const l = index(legs[i]);
        w[index(sh)] += w[l] * f;
        w[l] *= 1 - f;
      });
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
        if (f <= 0 || !arms[arm]) continue;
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
        const d = Math.min(toSegment(p, shoulder, elbow), toSegment(p, elbow, q.set(...spec.fore!.hand)));
        const f = 1 - smooth(0.17, 0.24, d);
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
      // The props arm's forearm whole, elbow to fist (its inner side, nearer than arms[0], too).
      if (grasp && graspAt && graspTo && c < 0.5) {
        const f = 1 - smooth(0.22, 0.3, toSegment(p, graspAt, graspTo));
        if (f > 0) {
          for (let k = 0; k < w.length; k++) w[k] *= 1 - f;
          w[index(grasp)] += f;
        }
      }
      // Below cutArm a vertex is the arm's or the body's, not shared: a fist against the hem, half to each, stretched
      // eighteen times its size as the arm struck (the base elemental, 03/12). The triangles between are cut below.
      if (spec.cutArm !== undefined && p.y < spec.cutArm) {
        const ai = arms.map(index);
        const share = ai.reduce((s, i) => s + w[i], 0) / (w.reduce((s, v) => s + v, 0) || 1);
        if (share >= 0.5) {
          const top = ai.reduce((a, b) => (w[b] > w[a] ? b : a));
          w.fill(0);
          w[top] = 1;
        } else for (const i of ai) w[i] = 0;
      }
      // The four strongest, normalised.
      const best = w.map((v, k) => [v, k] as const).filter(([v]) => v > 1e-3).sort((a, b) => b[0] - a[0]).slice(0, 4);
      const sum = best.reduce((s, [v]) => s + v, 0) || 1;
      let left = 255;
      best.forEach(([v, k], j) => {
        skinIndex[i * 4 + j] = k;
        // rounding can overshoot 255: a negative remainder would wrap the Uint8 to ~255 (the elembase spike, 03/12)
        const q = j === best.length - 1 ? left : Math.min(left, Math.round((v / sum) * 255));
        skinWeight[i * 4 + j] = q;
        left -= q;
      });
      if (!best.length) skinWeight[i * 4] = 255; // the root
    }
    const prop = Object.entries(spec.props ?? {}).find(([p]) => mesh.name.startsWith(p) || !!mesh.parent?.name.startsWith(p));
    if (prop && arms[prop[1]]) {
      skinIndex.fill(0);
      skinWeight.fill(0);
      // The haft carries the held prop (the first) alone: the Walkyrie's arm, a prop too, stays on its arm.
      const bone = haft && prop[0] === Object.keys(spec.props!)[0] ? haft : arms[prop[1]];
      for (let i = 0; i < n; i++) [skinIndex[i * 4], skinWeight[i * 4]] = [index(bone), 255];
    }
    const tri = g.getIndex();
    if (spec.cut && tri) {
      // Each corner's main bone, when it has most of the weight: an arm's or a leg's.
      const limb = (i: number) => (skinWeight[i * 4] > 127 ? (arms.some((a) => index(a) === skinIndex[i * 4]) ? 1 : legs.some((l) => index(l) === skinIndex[i * 4]) ? 2 : 0) : 0);
      const keep: number[] = [];
      for (let t = 0; t < tri.count; t += 3) {
        const k = [limb(tri.getX(t)), limb(tri.getX(t + 1)), limb(tri.getX(t + 2))];
        const c = [tri.getX(t), tri.getX(t + 1), tri.getX(t + 2)];
        if (k.includes(1) && k.includes(2)) continue;
        if (spec.cutArm !== undefined && c.some((i) => pos.getY(i) < spec.cutArm!)) {
          const share = c.map((i) => [0, 1, 2, 3].reduce((s, j) => s + (arms.some((a) => index(a) === skinIndex[i * 4 + j]) ? skinWeight[i * 4 + j] : 0), 0) / 255);
          if (Math.max(...share) - Math.min(...share) > 0.5) continue;
        }
        keep.push(...c);
      }
      g.setIndex(keep);
    }
    mesh.parent!.remove(mesh);
    g.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4, true));
    const skin = new SkinnedMesh(g, mesh.material);
    skin.name = mesh.name;
    Object.assign(skin.userData, mesh.userData);
    scene.add(skin);
  }
  scene.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones as never[]);
  scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    o.bindMode = DetachedBindMode;
    o.bind(skeleton, new Matrix4());
    o.computeBoundingBox();
    o.computeBoundingSphere();
    o.boundingSphere!.radius *= 1.3; // limbs swing out of the rest pose
    o.userData.godRig = true;
  });
  scene.userData.rig = spec;
}

interface Parts {
  root: Object3D;
  hips: Object3D;
  torso: Object3D;
  tail?: Object3D;
  blades: Object3D[];
  neck?: Object3D;
  paws: Object3D[];
  legs: Object3D[];
  arms: Object3D[];
  wings: Object3D[];
  segs: Object3D[];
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
    } else if (spec.kind === 'quad') {
      const [, fore, hind] = spec.paws!;
      const mid = (fore + hind) / 2;
      const f = smooth(mid - b.blend, mid + b.blend, p.z);
      const tail = smooth(hind - 0.35, hind - 0.2, p.z);
      w[b.index(b.legs[0])] = leg * s * f;
      w[b.index(b.legs[1])] = leg * (1 - s) * f;
      w[b.index(b.legs[2])] = leg * s * (1 - f) * tail;
      w[b.index(b.legs[3])] = leg * (1 - s) * (1 - f) * tail;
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
  const bl = spec.lion?.blades;
  if (bl && b.blades.length) {
    // The shoulder blades, over the fore legs: they rise and fall alone, the feet staying planted.
    const f = rest * (1 - smooth(0.06, 0.18, Math.hypot(Math.abs(p.x) - bl[0], p.y - bl[1], p.z - bl[2])));
    w[b.index(b.blades[p.x > 0 ? 0 : 1])] += f;
    rest -= f;
  }
  const fl = spec.flight;
  if (fl && b.neck && b.tail) {
    // Legs below their roots near their z; the tail behind its root; the neck and head before and above its own.
    const part = (bone: Object3D, f: number) => {
      const v = rest * f;
      w[b.index(bone)] += v;
      rest -= v;
    };
    for (const [k, [y, z]] of [fl.fore, fl.hind].entries()) part(b.paws[k], (1 - smooth(y - 0.04, y + 0.04, p.y)) * (1 - smooth(0.16, 0.24, Math.abs(p.z - z))));
    part(b.tail, smooth(fl.tail[1] - 0.02, fl.tail[1] - 0.12, p.z));
    part(b.neck, smooth(fl.neck[0] - 0.04, fl.neck[0] + 0.04, p.y) * smooth(fl.neck[1] - 0.04, fl.neck[1] + 0.04, p.z));
  }
  if (b.tail && spec.lion) {
    const t = rest * smooth(spec.lion.tail[0] + 0.03, spec.lion.tail[0] - 0.08, p.z);
    w[b.index(b.tail)] += t;
    rest -= t;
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
  const tail = root.getObjectByName('grig_tail');
  const neck = root.getObjectByName('grig_neck');
  return { spec, root, hips, torso, tail, neck, blades: all('blade'), paws: all('paw'), grip, haft, fore, grasp, legs: all('leg'), shins: all('shin'), arms: all('arm'), wings: all('wing'), segs: all('seg'), rest: [hips.position.y, torso.position.y], phase: seed, walk: 0, at: undefined, speed: 0, scale, seed };
}

/**
 * Poses a made-up skeleton for this frame. `x`, `z`: where the unit stands (tiles); `turn`: how far it still has to
 * turn (radians, for a lean into the bend); `fighting`: it strikes or casts, standing; `charging`: it runs at a foe;
 * `stone`: turned to a statue (the Sphinx).
 */
export function stepRig(r: Rig, x: number, z: number, dt: number, t: number, moving: boolean, turn: number, fighting: boolean, charging = false, stone = false): void {
  pose(r, x, z, dt, t, moving, turn, fighting, charging, stone);
  r.root.updateMatrixWorld(true); // out of the scene: three does not
}

function pose(r: Rig, x: number, z: number, dt: number, t: number, moving: boolean, turn: number, fighting: boolean, charging: boolean, stone: boolean): void {
  const s = r.spec;
  const moved = r.at ? Math.hypot(x - r.at[0], z - r.at[1]) : 0;
  r.at = [x, z];
  if (moved < 1 && dt > 0) r.speed += (moved / dt - r.speed) * Math.min(1, dt * 4);
  r.walk += ((moving ? 1 : 0) - r.walk) * Math.min(1, dt * (s.inertia ? s.inertia * 0.6 : 6));
  const k = r.walk;
  r.run = (r.run ?? 0) + ((charging && moving ? 1 : 0) - (r.run ?? 0)) * Math.min(1, dt * 3);
  const gallop = !!s.lion?.gallop && r.run > 0.5;
  // A full cycle covers at most the model's stride, and turns at least once in 1.25 s (a slow god still steps).
  const stride = (s.stride ?? s.hip * (s.heavy ? 2.2 : 2.6)) * r.scale;
  let cycle = Math.min(stride, Math.max(0.05, r.speed) * (s.heavy ? 1.6 : 1.25));
  // A planted foot sweeps STANCE * cycle / 2 each way: no further than the leg's reach (0.45 rad by default), so a fast one steps quicker.
  const stance = gallop ? GALLOP : (s.stance ?? (s.kind === 'quad' ? 0.7 : STANCE));
  const running = !!s.stance || gallop;
  // A gallop's strides long and slow for its pace: a mass of stone, not a cheetah.
  if (s.plant) cycle = Math.min(cycle, (2 * s.hip * r.scale * Math.sin(gallop ? 0.7 : (s.reach ?? 0.45))) / stance);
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
  if (s.kind === 'walk' || s.kind === 'quad') {
    const heavy = s.heavy ? 1 : 0;
    // Highest as the legs pass under the body, lowest as a foot lands; a heavy one drops hard on each step.
    const pass = Math.abs(Math.cos(ph));
    const bob = (heavy ? Math.pow(pass, 0.5) - 0.7 : pass - 0.6) * s.hip * (heavy ? 0.09 : 0.07) * k;
    lift(hips, r.rest[0], bob + breathe * s.hip * 0.008 * (1 - k));
    ease(hips, 'z', Math.sin(ph) * (heavy ? 0.07 : 0.04) * k + bank * 0.3 * k);
    ease(hips, 'y', s.plant ? 0 : Math.sin(ph) * 0.08 * k); // a hip twist would drag a planted foot
    ease(hips, 'x', (heavy ? 0.05 : 0.03) * k);
    ease(torso, 'y', -Math.sin(ph) * 0.14 * k);
    ease(torso, 'x', (heavy ? 0.06 : 0.04) * k + (fighting ? 0.05 : 0) + breathe * 0.012 * (1 - k));
    ease(torso, 'z', -Math.sin(ph) * (heavy ? 0.04 : 0.02) * k);
    if (s.sway && !s.plant && s.kind === 'walk') {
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
    if (s.plant) {
      // On the ground for `stance` of the cycle, the foot goes from reach ahead to reach behind at the body's pace
      // (the leg's angle is that of the foot under a fixed hip); then swung back ahead, eased. Four legs step in
      // a walk's order: hind left, fore left, hind right, fore right.
      const reach = (stance * cycle) / 2 / (s.hip * r.scale);
      // Legs 0..3: fore left (+x), fore right, hind left, hind right; a leg lands at 1 - its offset. A lion walks in a
      // lateral sequence (hind left, fore left, hind right, fore right) and gallops in a rotary one (hind left, hind
      // right, fore right, fore left, then all four up).
      const order = gallop ? [0.43, 0.55, 0, 0.88] : s.lion ? [0.75, 0.25, 0, 0.5] : s.kind === 'quad' ? [0.25, 0.75, 0, 0.5] : [0, 0.5];
      // A run (its own `stance`): the hips drop as the planted leg leans, so that foot stays on the ground, and rise
      // between steps; the swinging foot is lifted clear of the ground instead of grazing it.
      let drop = 0;
      let off = 1;
      lean = [];
      r.legs.forEach((l, i) => {
        const u = (((ph / (Math.PI * 2) + order[i]) % 1) + 1) % 1;
        const w = (u - stance) / (1 - stance);
        const f = u < stance ? 1 - (2 * u) / stance : -1 + 2 * w * w * (3 - 2 * w);
        // Galloping, the hind legs reach on past the fore ones.
        const a = Math.asin(Math.max(-1, Math.min(1, f * reach * (gallop && i > 1 ? 1.3 : 1))));
        l.rotation.x = -a * k;
        lean.push(a);
        if (r.shins[i]) {
          // Off the ground the knee bends, most halfway through the swing, the thigh brought forward with it; on the
          // ground the leg stays straight, so the planted foot does not move.
          const bend = u < stance ? 0 : Math.sin(Math.PI * w) * 0.75 * k;
          r.shins[i].rotation.x = bend;
          l.rotation.x -= bend * 0.35;
        }
        if (!running) return;
        if (u < stance) drop = Math.max(drop, s.hip * (1 - Math.cos(a)));
        else off = Math.min(off, w);
        l.position.y = u < stance ? 0 : Math.sin(Math.PI * w) * s.hip * 0.3 * k;
      });
      if (running) {
        const edge = s.hip * (1 - Math.sqrt(1 - reach * reach));
        // Both feet up for (0.5 - stance) of the cycle: a hop, from the last foot's push-off to the next landing.
        const hop = drop ? 0 : Math.sin((Math.PI * off * (1 - stance)) / (0.5 - stance)) * s.hip * 0.1;
        lift(hips, r.rest[0], (drop ? -drop : -edge + hop) * k + breathe * s.hip * 0.008 * (1 - k));
        // A sway in time with the steps: 1 with leg 0 (+x) halfway through its stance, -1 with leg 1. The chest leans
        // over the planted foot, the hips tilt a little the other way, and the shoulders turn against the forward leg.
        const side = Math.cos(ph - Math.PI * stance);
        hips.rotation.z = side * 0.03 * k + bank * 0.3 * k;
        torso.rotation.z = -side * 0.08 * k;
        torso.rotation.y = ((lean[0] - lean[1]) / (2 * Math.asin(Math.min(1, reach)))) * 0.14 * k;
      }
      if (!running && s.sway && s.kind === 'walk') {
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
      if (!running && s.pivot && s.kind === 'walk') {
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
        torso.rotation.y = yaw * 0.6;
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
        ease(a, 'x', (lean[i] / full) * (s.armSwing ?? 0.6) * k + (fighting ? -0.25 : 0), 16);
        ease(a, 'z', (i ? 1 : -1) * s.armsIn! * k, 10);
      });
    } else r.arms.forEach((a, i) => ease(a, 'x', (i ? 1 : -1) * Math.sin(ph) * swing * (s.armSwing ?? 0.6) * k + (fighting ? -0.25 : 0), 10));
    if (s.lion) lion(r, ph, k, dt, moving || fighting, stone, gallop ? r.run : 0, turn);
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
    if (s.flight) {
      // Held like a bird: the body leant forward, the neck out ahead, the tail in line behind, the legs folded back.
      ease(hips, 'x', 0.3, 6);
      ease(r.neck, 'x', 0.55, 6);
      ease(r.tail, 'x', -0.25 + Math.sin(t * rate * 0.5 + r.seed) * 0.05, 4);
      r.paws?.forEach((p, i) => ease(p, 'x', i ? 1.25 : 1.6, 6));
    }
    // A throw's arm back to rest after it (units.ts rigStrike poses it, and leaves it where the blow ended).
    r.arms.forEach((a) => (ease(a, 'x', 0, 6), ease(a, 'z', 0, 6)));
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

/**
 * A lion's poses over its gait (the Sphinx, the user, 04/12): sat up as on its board after 3 s still (at once in stone),
 * hindquarters on the ground, fore legs straight; up again hindquarters first, then the shoulders, in half a second.
 * Walking, head low and steady, the shoulder blades rolling over the fore legs; galloping, the back bending and
 * stretching, the head held still; the tail lagging behind the body.
 */
function lion(r: Rig, ph: number, k: number, dt: number, busy: boolean, stone: boolean, run: number, turn: number): void {
  const { hips, torso, legs, tail } = r;
  r.idle = busy ? 0 : (r.idle ?? 3) + dt; // a fresh one starts sat
  const sit = (r.sit ??= [1, 1]);
  if (stone || r.idle > 3) {
    sit[0] = Math.min(1, sit[0] + dt / 0.9);
    sit[1] = Math.min(1, sit[1] + dt / 0.9);
  } else {
    sit[0] = Math.max(0, sit[0] - dt / 0.3);
    if (sit[0] < 0.6) sit[1] = Math.max(0, sit[1] - dt / 0.3);
  }
  const R = smooth(0, 1, sit[0]);
  const F = smooth(0, 1, sit[1]);
  // Sat: the body pitched up about the hips and lowered, so the rump rests on the ground and the fore paws still reach
  // it; the hind legs folded forward under the haunch.
  const pitch = 0.45 * R;
  hips.position.y -= 0.4 * r.spec.hip * R;
  legs.forEach((l, i) => (l.rotation.x = l.rotation.x * (1 - R) + (i < 2 ? pitch : -0.77 * R)));
  // Back bending and stretching with each bound (most bent as the hind legs land under it); the chest against it.
  const flex = Math.sin(ph + 0.6) * 0.14 * run;
  hips.rotation.x = 0.03 * k - pitch + flex;
  torso.rotation.x = 0.1 * k * (1 - run) - 0.12 * F - flex;
  // Shoulder blades rolling over the fore legs, as a jaguar on the prowl (the user, 04/12): each rises over its planted
  // leg and drops as that leg swings; the head kept low and steady.
  torso.rotation.z = Math.sin(ph + Math.PI / 4) * 0.04 * k * (1 - run);
  const bl = r.spec.lion?.blades;
  r.blades?.forEach((b, i) => {
    const u = (((ph / (Math.PI * 2) + (i ? 0.25 : 0.75)) % 1) + 1) % 1;
    const up = u < 0.7 ? Math.sin((Math.PI * u) / 0.7) - 0.35 : -0.35;
    b.position.y = bl![1] - r.spec.hip + up * 0.26 * r.spec.hip * k * (1 - R);
  });
  torso.rotation.y = -Math.sin(ph) * 0.04 * k * (1 - run);
  if (tail) {
    const ease = (axis: 'x' | 'y', to: number) => (tail.rotation[axis] += (to - tail.rotation[axis]) * Math.min(1, dt * 3));
    ease('y', Math.sin(ph - 1.2) * 0.3 * k - turn * 0.6);
    ease('x', -0.5 * R - 0.15 * k * (1 - run) + 0.3 * run);
  }
}
