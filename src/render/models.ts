import { daCamp } from './da';
import { sphinxNemes } from './sphinxnemes';
import { hdSkin, hdTexture } from './hd';
import { blenderLeaves, ownLeaves, plantedLeaves } from './leaves';
import { oneLayer } from './onelayer';
import { gaiaDress } from './gaia';
import { hammerAura, hammerHead } from './thorhammer';
import { TEAM_COLORS, onPalette } from '../access';
import {
  Sprite, SpriteMaterial, TextureLoader, CircleGeometry, RepeatWrapping, AdditiveBlending, NormalBlending, type Blending, Box3, BufferAttribute, DoubleSide, CanvasTexture, SRGBColorSpace, Color, BoxGeometry, CapsuleGeometry, Vector3, ConeGeometry, CylinderGeometry, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, type MeshStandardMaterialParameters, Object3D, Euler, AnimationMixer, AnimationClip, type KeyframeTrack, QuaternionKeyframeTrack, SkinnedMesh, Skeleton, Matrix4, RingGeometry, SphereGeometry, BufferGeometry,
  ShaderMaterial, ShaderChunk, LessEqualDepth, Sphere, InstancedBufferGeometry, InstancedBufferAttribute, Raycaster, Plane, PlaneGeometry, type Material, type Texture, LatheGeometry, TorusGeometry, IcosahedronGeometry, Vector2, CatmullRomCurve3, Quaternion,
  CustomBlending, OneFactor, ZeroFactor, SrcAlphaFactor, SrcColorFactor, ConstantColorFactor, type MeshPhysicalMaterial,
} from 'three';
import { capped, GLTFLoader } from './gltf';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEFS, isGod, LOOKS, RESERVE_SHIFT } from '../data';
import { godShine } from './godshine';
import { graffiti, rimLight, weather } from './weathering';
import { fluidHalo, fluidTube } from './fluidtube';
import { LIFE_GLSL } from './life';
import { bakedCopy, bakedTemplate, loadBaked } from './bakedbones';
import { procRig, RIGS } from './godrig';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { BULKHEAD } from './zfold';
import { cuttingSolid } from './zshell';
import { SITE_OF } from './site-states';
import type { World } from '../sim/world';

/** Player colours: blue, red, green, purple (or a colour-blind palette: access.ts). */
export { TEAM_COLORS };
/** Blender models for mineral fields; the renderer picks one per field. */
export const MINERAL_VARIANTS = ['minerai', 'minerai_1', 'minerai_2', 'minerai_3'];

const mat = (color: number, extra: MeshStandardMaterialParameters = {}) => new MeshStandardMaterial({ color, roughness: 0.8, ...extra });
export const teamMaterials = TEAM_COLORS.map((c) => mat(c, { roughness: 0.6 }));
/** Team colour for Blender models, keeping their hand-painted vertex colours. */
// Team colour glows a little, so armies read at a glance.
const teamPainted = TEAM_COLORS.map((c) => mat(c, { roughness: 0.5, vertexColors: true, emissive: new Color(c).multiplyScalar(0.18) }));
teamPainted.forEach((m) => {
  weather(m, 0.8);
  rimLight(m, 0.4);
});
/** The same on units, without the rim (the user, 03/12: no edge round any unit). */
const teamPaintedBare = TEAM_COLORS.map((c) => mat(c, { roughness: 0.5, vertexColors: true, emissive: new Color(c).multiplyScalar(0.18) }));
teamPaintedBare.forEach((m) => weather(m, 0.8));

/** Team-coloured light (veins, cores): `team_glow` in Blender models. */
const teamGlow = TEAM_COLORS.map((c) => veinGlow(mat(c, { roughness: 0.35, emissive: c, emissiveIntensity: 1.6 })));
/** Light breathing along a material's emission (VEIN_PULSE). */
function veinGlow(m: MeshStandardMaterial): MeshStandardMaterial {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying float vVein;\nuniform float veinTime;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vVein = veinPulse(modelMatrix, position, veinTime);`).replace('void main() {', `${VEIN_PULSE}\nvoid main() {`);
    shader.fragmentShader = `varying float vVein;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= vVein;`);
  };
  m.customProgramCacheKey = () => 'team-vein';
  return m;
}
/** Seconds, shared by every vein so one uniform drives them all. */
export const veinTime = { value: 0 };
/**
 * Alchemical light breathing in the veins: a slow wave climbing them, a second slower swell and a little
 * flicker, phased by the mesh's place on the map so no two buildings beat together.
 */
const VEIN_PULSE = `float veinPulse(mat4 model, vec3 p, float t) {
  vec3 o = model[3].xyz;
  float h = fract(sin(dot(floor(o.xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
  float y = (model * vec4(p, 1.0)).y;
  return 0.78 + 0.22 * sin(t * (1.1 + h * 0.8) - y * 5.0 + h * 6.28) + 0.12 * sin(t * 0.37 + h * 17.0) + 0.05 * sin(t * 9.0 + h * 40.0);
}`;
/** A flat glow's vertex shader: its uv and the vein pulse (VEIN_PULSE) where it stands. */
const VEIN_UV_VERTEX = `uniform float veinTime;
varying vec2 vUv;
varying float vVein;
${VEIN_PULSE}
void main() {
  vUv = uv;
  vVein = veinPulse(modelMatrix, position, veinTime);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** Soft halo around a vein: a shell pushed out along the normals, densest where it faces the eye, added to the scene's light. */
const haloOf = (c: Color, reach: number, gain: number): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { color: { value: c }, reach: { value: reach }, gain: { value: gain }, veinTime },
    vertexShader: `uniform float veinTime;
      uniform float reach;
      varying float vEdge;
      varying float vVein;
      ${VEIN_PULSE}
      void main() {
        vec3 p = position + normal * reach;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vEdge = abs(dot(n, normalize(cameraPosition - world.xyz)));
        vVein = veinPulse(modelMatrix, position, veinTime);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform vec3 color;
      uniform float gain;
      varying float vEdge;
      varying float vVein;
      void main() {
        // Thick in the middle of the tube, fading to nothing at its rim: reads as light bleeding into the air.
        gl_FragColor = vec4(color * 1.8 * vVein, pow(vEdge, 1.5) * gain * vVein);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
const veinHalo = TEAM_COLORS.map((c) => haloOf(new Color(c), 0.13, 0.65));
const teamCanvas = new Map<Texture, MeshStandardMaterial[]>();
const cloths: MeshStandardMaterial[][] = [];
/** Team colours of the Meshy and rigged skins, by seat: recoloured with the palette. */
const skinColors: Color[][] = TEAM_COLORS.map(() => []);
function follow(seat: number, team: boolean, m: MeshStandardMaterial): MeshStandardMaterial {
  if (team) skinColors[seat]?.push(m.userData.teamColor as Color);
  return m;
}
/** A new palette (Options): every team material made so far takes its seat's new colour, nothing rebuilt. */
onPalette(() =>
  TEAM_COLORS.forEach((c, i) => {
    teamMaterials[i].color.setHex(c);
    teamPainted[i].color.setHex(c);
    teamPainted[i].emissive.setHex(c).multiplyScalar(0.18);
    teamPaintedBare[i].color.setHex(c);
    teamPaintedBare[i].emissive.setHex(c).multiplyScalar(0.18);
    teamGlow[i].color.setHex(c);
    teamGlow[i].emissive.setHex(c);
    (veinHalo[i].uniforms.color.value as Color).setHex(c);
    for (const set of cloths) set[i].color.setHex(c), set[i].emissive.setHex(c).multiplyScalar(0.12);
    for (const k of skinColors[i]) k.setHex(c);
  }),
);
/** Team colour over a woven texture (`team_canvas`: the market's awning), with its hand-painted vertex colours. */
function teamCloth(map: Texture, team: number): MeshStandardMaterial {
  let set = teamCanvas.get(map);
  if (!set) {
    set = TEAM_COLORS.map((c) => {
      const m = mat(c, { map, roughness: 0.9, vertexColors: true, emissive: new Color(c).multiplyScalar(0.12) });
      rimLight(m, 0.4);
      return m;
    });
    teamCanvas.set(map, set);
    cloths.push(set);
  }
  return set[team] ?? set[0];
}

/** The Conseil's flag (`team_drapeau`): plain matt cloth, lit from within as the tube under it is (fluidtube.ts), folds and all, so both
 * show one colour. */
const teamFlag = TEAM_COLORS.map((c) => {
  const m = mat(c, { roughness: 1, vertexColors: true, side: DoubleSide, emissive: new Color(c).multiplyScalar(0.12), emissiveIntensity: 9 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= vColor.rgb;
      diffuseColor.rgb *= 0.8;`);
  };
  m.customProgramCacheKey = () => 'team-flag';
  return m;
});
cloths.push(teamFlag);

const tagMaterials = new Map<Texture, MeshStandardMaterial>();
/** Graffiti on a wall: transparent, drawn just in front of it. */
function tagMaterial(map: Texture): MeshStandardMaterial {
  let m = tagMaterials.get(map);
  if (!m) {
    m = new MeshStandardMaterial({ map, transparent: true, alphaTest: 0.15, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.9 });
    tagMaterials.set(map, m);
  }
  return m;
}
export const neutral = mat(0x9a8f7a);
const skin = mat(0xd9b48f);
export const steel = mat(0x8c949c, { metalness: 0.6, roughness: 0.4 });
const stone = mat(0xb9ae94);
const darkStone = mat(0x7d7464);
const wood = mat(0x7a5634);
export const ore = mat(0xffc070, { emissive: 0xa0400c, roughness: 0.5 }); // a lump of glowing geode
const wellGlow = mat(0x9b5cff, { emissive: 0x5a20c0, roughness: 0.3 });
const toxic = mat(0x9aff4a, { emissive: 0x3a9a10, roughness: 0.35 }); // the chemical mine's charge
// The grid modules still waiting for their validated model (point 321): marble and a line of cyan light.
export const gridMarble = mat(0x9a9893, { roughness: 0.85 }); // toned as the buildings' marble (PALE)
export const gridLine = mat(0x5ae0ff, { emissive: 0x0d3550, roughness: 0.4 }); // its glow halved (point 426, 21/12: less halo on the socles)
/** Models built by tools/blender/models.py, by entity type. */
export const templates = new Map<string, Group>();
/**
 * The title screen: every model loaded so far let go, pictures (4 MB each at 1024 a side), shapes and materials: three holds
 * the shapes' bytes for as long as they are not disposed of. None is ever drawn there: the match, a page of its own,
 * loads its models again.
 */
export function dropModels(): void {
  for (const g of [...templates.values(), ...[...rigged.values()].map((r) => r.scene)]) {
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as Material[]) {
        for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture && typeof ImageBitmap !== 'undefined' && (v as Texture).image instanceof ImageBitmap) ((v as Texture).image as ImageBitmap).close();
        m.dispose();
      }
    });
  }
  templates.clear();
  rigged.clear();
  // made from the pictures just closed: a type loaded again makes its own anew
  meshySkins.clear();
  partSkins.clear();
}
/**
 * Geometries and skeletons shared between views (the models' own, halo shells, mined-out geode slices): never
 * freed with a view.
 */
export const SHARED = new WeakSet<object>();
/**
 * Z modules modelled on a round base of their own, which doubled the socle or roof under them (module units, from the
 * module's root, measured on the models): the faces of that disc, below `y` and beyond `r` from its axis, go, and the
 * module sits down onto what is left (its neck).
 */
const WEAPON_DISCS: Record<string, { y: number; r: number }> = {
  zw_accumulateur: { y: 0.15, r: 0.22 },
};
function trimDisc(root: Object3D, cut: { y: number; r: number }): void {
  root.updateMatrixWorld(true);
  const v = new Vector3();
  root.traverse((o) => {
    const m = o as Mesh;
    const index = m.isMesh ? m.geometry.index : null;
    if (!index) return;
    const pos = m.geometry.getAttribute('position');
    const kept = (i: number) => (v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld), v.y >= cut.y || Math.hypot(v.x, v.z) <= cut.r);
    const faces: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (kept(a) || kept(b) || kept(c)) faces.push(a, b, c);
    }
    m.geometry.setIndex(faces);
  });
  for (const c of root.children) c.position.y -= cut.y;
}

function share<T extends Object3D>(root: T): T {
  root.traverse((o) => {
    if ((o as Mesh).geometry) SHARED.add((o as Mesh).geometry);
    if ((o as SkinnedMesh).isSkinnedMesh) SHARED.add((o as SkinnedMesh).skeleton);
  });
  return root;
}
/**
 * Frees what a view, or a part of one, allocated for itself: its geometries but the shared ones, the bone textures
 * of its cloned skeletons, and the materials (with their textures) marked owned, on it or in `extra`.
 */
export function free(root: Object3D, extra: (Material | Material[])[] = []): void {
  const materials = new Set<Material>();
  const add = (m: Material | Material[]) => {
    for (const x of Array.isArray(m) ? m : [m]) if (x.userData.owned) materials.add(x);
  };
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry && !SHARED.has(m.geometry)) m.geometry.dispose();
    if (m.material) add(m.material);
    const skeleton = (o as SkinnedMesh).isSkinnedMesh ? (o as SkinnedMesh).skeleton : undefined;
    if (skeleton && !SHARED.has(skeleton)) skeleton.dispose();
  });
  extra.forEach(add);
  for (const m of materials) {
    for (const t of Object.values(m)) if ((t as Texture | null)?.isTexture && (t as Texture).userData.owned) (t as Texture).dispose();
    m.dispose();
  }
}

/** Marks a material or texture as a view's own copy, freed with the view (see EntityRenderer.release). Clones keep the mark. */
export function owned<T extends { userData: Record<string, unknown> }>(x: T): T {
  x.userData.owned = true;
  return x;
}

/** A construction's copy of a model's material (cut, grown, materialised) -> the model's own, put back once built. */
const AS_BUILT = new WeakMap<Material, Material>();

/** Marks `copy` as a construction's stand-in for `of` (units.ts cutSolid, grow.ts, materialise.ts). */
export function standsFor<T extends Material>(copy: T, of: Material): T {
  AS_BUILT.set(copy, AS_BUILT.get(of) ?? of);
  return copy;
}

/**
 * The material a part wears once built. An effect made while its building is under construction copies this, not the
 * construction's copy: that one's cut (planes, shader) stayed on the effect's copy for good, the Centre de recherche's
 * glass and lights clipped away once a Drone had printed it (point 449).
 */
export function asBuilt<T extends Material>(m: T): T {
  return (AS_BUILT.get(m) as T | undefined) ?? m;
}

/**
 * Models made with Meshy (tools/meshy), `<type>-meshy.glb`, preferred over the Blender ones
 * (`?proc` keeps the Blender ones). Rigged characters carry their animation clips, named by role,
 * and a weapon prop (`<weapon>-meshy.glb`, along +Z, grip at the origin) in the right hand:
 * a `rifle` points at the left hand, a `pole` (hammer, axe, staff) stands up and forward, a `drill`
 * (jackhammer) points down and forward.
 * Static ones (robots, beasts) are plain textured meshes, already sized by normalize.py.
 */
/** How a held prop sits: a gun at the hip (rifle), a staff upright (pole), a jackhammer (drill), or a pole arm held in
 * both hands, the right one back on the shaft and the left one forward (hast: the Belluaire's trident); a tall staff
 * held at mid-height in the palm, standing straight (staff: the Druide's, the user 14/12: « le bâton semble mal tenu
 * en main, la main doit en plus le saisir à mi hauteur »). */
type Grip = 'rifle' | 'pole' | 'drill' | 'hast' | 'staff';
/**
 * The Drake (tools/meshy/drakeprep.py): "Dragon flying" by NORBERTO-3D, CC-BY 4.0, a template whose flight is shape
 * keys: its clips go with each copy.
 */
const templateClips = new Map<string, AnimationClip[]>();
/** One flight loop played for every role: the Drake breathes the game's fire, its wings beating on. */
const flightClips = (clips: AnimationClip[]): AnimationClip[] => [CLIP.idle, CLIP.walk, CLIP.attack].map((n) => Object.assign(clips[0].clone(), { name: n }));
/** `researched`: a research that swaps the held prop for another (`[research, prop]`): both sit in the hand, under 'held',
 * as 'weapon' and 'researched' (render/units.ts shows the one that applies to the unit's owner). `big`: the held prop drawn
 * that many times its size, to read from the game's height (the user 25/12). */
export const CHARACTERS: Record<string, { height: number; weapon?: string; grip?: Grip; basket?: boolean; shield?: string; rim?: number; researched?: [string, string]; big?: number }> = {
  auxiliaire: { height: 0.83, weapon: 'fusil', grip: 'rifle', big: 1.4 }, // squat piste B (tools/meshy/trapu.py), a touch smaller than 0.86 (the user 22/12)
  // No team rim: under its hood it lit the face's edge in a blue line round the beard (the user, 29/11); its sleeves keep
  // the team's colour.
  serf: { height: 0.72, weapon: 'piqueur', grip: 'drill', basket: true, rim: 0, big: 1.25 }, // puny next to the soldiers; a wicker basket on its back
  // The Cadavre réanimé's own body (point 408, board A: the dead serf), on the Serf's skeleton and clips (rigto.py), empty-handed.
  // 15 % taller than the Serf it was (0.66), drawn only: its footprint and stats unchanged (the user 22/12, « Go option B », then « Réduire »)
  cadavre: { height: 0.76, rim: 0 },
  // a scutum on the left arm, in the team's colour; Scie d'assaut puts a scie-masse in its hand (point 402, board B2 chosen
  // by the user 21/12, tools/blender/sciemasse.py)
  legionnaire: { height: 0.95, weapon: 'scie', grip: 'pole', shield: 'scutum', researched: ['scieassaut', 'sciemasse'], big: 1.25 },
  soigneur: { height: 0.86, weapon: 'cristal', grip: 'pole' }, // a monk's staff, its cyan crystal up
  alchimiste: { height: 0.86, researched: ['lunettes', 'alchimiste-lunettes'] }, // empty-handed: it throws its flasks from the right hand; its goggles worn on the head (wear)
  archer: { height: 0.92, weapon: 'rayon', grip: 'rifle' },
  druide: { height: 0.95, weapon: 'baton', grip: 'staff' },
  phalangiste: { height: 0.9, weapon: 'lancegrenades', grip: 'rifle' },
  // The saurians rigged in Blender from their Rodin models (tools/meshy/saurian.py): their riders ride their spines.
  ankylosaure: { height: 1.01 },
  allosaure: { height: 1.21 },
  // Mounted on a raptor (the balancer's mail 05/12, the user 07/12: piste A, teinte 1 vert mousse, « coup de lance »):
  // Meshy t2.5, rigged as a saurian, its rider rigid on the spine, his lance couched and thrust to strike.
  // Its rider at an Auxiliaire's size (point 403, the balancer's mail 20/12) on a raptor 1.4× bigger than he (the user 22/12;
  // tools/meshy/belluaire-raptor.mjs shrank the rider in the model, this height grows them both back); radius unchanged.
  belluaire: { height: 1.86 },
  creature: { height: 0.45 }, // four legs, rigged in Blender (tools/meshy/quadruped.py)
  // The Réservoir de Substance of 727 (board C, the user 30/12: « Affût relevé », « Marche complète »): an armoured beast
  // drawing a long cart, its cannon on a raised mount and the vat behind; the beast rigged by hand as the Créature, the
  // cart, its wheels and its cannon on bones of their own, drawn at the size it was modelled (its height in the file)
  cuve: { height: 1.185 },
  assassin: { height: 0.9 },
  // The Sphinx of piste F (a lion in a gold nemes, its red sash the team colour; Meshy t2.5 from a Mistral three-quarter
  // view, the user, 04/12), rigged as a feline in Blender (tools/meshy/lion.py): a stalking walk, sat at rest as on its board.
  sphinx: { height: 1.05 },
  // Apollon: since 16/12 a static model rigged in game, as Thor and Odin (STATIC_MESHY, godrig.ts RIGS.apollon).
  // The Titan as a hoplite (piste A, the user 08/12): Meshy's rig posed and animated in Blender (rest, walk, an overhand
  // spear thrust, a fall backwards), his crested helmet, spear and shield bound to its bones; 2.4 drawn with LOOK_SCALE.
  titan: { height: 1.78 },
  // Seth v1 (the user 09/12): rigged and animated by Meshy (rest, walk, a one-handed blow brought down to the ground
  // before him), his texture 2048 px as before; his forked sceptre off his mesh, cut from the old static model (04/12),
  // on a bone of its own keyed on his right fist, the fork down (tools/meshy/sethrigpack.py). 3.23 high as the old one.
  seth: { height: 3.23 },
  // Osiris C v10 (the user 16/12 on the walk v2: « mettre une animation de marche générique », « B, Meshy »): the
  // validated model rigged by Meshy as it is, his arms crossed, crook and flail in his fists; Meshy's walk and a still
  // rest (tools/meshy/osirisv10rigpack.py). 3.29 high as before.
  osiris: { height: 3.29 },
};
/** Every Yggdrasill, planted and uprooted, on the golden tree with alpha-card leaves (tools/meshy/ygghybrid.py). */
const YGG = ['branche', 'protecteur', 'furieux', 'branchemob', 'protecteurmob', 'furieuxmob'];
/** The planted Yggdrasills: centred on their socle (the user, 04/12: the selection ring sat off it), not on the box their leaning crown widens. */
const PLANTED = new Set(['furieux']); // (the Branche, track B 23/12: no socle, built on its trunk's axis, its root tips under the ground; the Protecteur of 589 as well, the user 30/12)
/** Their pale marble socle, lit full by the sun, bloomed into a halo (the user, 04/12; the Furieux's too, the same evening): toned down, the trunk and boughs left as they are. */
const SOCLE_DIM = new Set(['furieux']);

/** Moves a planted Yggdrasill so the middle of its socle's foot (the model's lowest 0.1) stands on the origin. */
function plantedFoot(scene: Object3D): void {
  scene.updateMatrixWorld(true);
  const into = scene.matrixWorld.clone().invert();
  const p = new Vector3();
  let y0 = Infinity;
  const pts: Vector3[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const pos = o.geometry.getAttribute('position');
    const m = into.clone().multiply(o.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      const q = p.fromBufferAttribute(pos, i).applyMatrix4(m).clone();
      pts.push(q);
      y0 = Math.min(y0, q.y);
    }
  });
  const foot = new Box3();
  for (const q of pts) if (q.y < y0 + 0.1) foot.expandByPoint(q);
  if (foot.isEmpty()) return;
  const c = foot.getCenter(new Vector3());
  for (const o of scene.children) {
    o.position.x -= c.x;
    o.position.z -= c.z;
  }
}

/** The socle (model below SOCLE_TOP, its marble ring) darkened to SOCLE_TONE, fading back to full over `fade` above it. */
const SOCLE_TOP = 0.14;
const SOCLE_TONE = 0.7;
function socleDim(m: MeshStandardMaterial, top: number, fade: number): void {
  if (m.userData.socle) return;
  m.userData.socle = true;
  const key = m.customProgramCacheKey?.() ?? '';
  m.customProgramCacheKey = () => `${key}socle${top.toFixed(4)}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.vertexShader = `varying float vSocleY;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSocleY = position.y;');
    shader.fragmentShader = `varying float vSocleY;\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `#include <map_fragment>\n  diffuseColor.rgb *= mix(${SOCLE_TONE.toFixed(2)}, 1.0, smoothstep(${top.toFixed(4)}, ${(top + fade).toFixed(4)}, vSocleY));`,
    );
  };
  m.needsUpdate = true;
}
// Other generations kept to compare in game: `?alt=<suffix>` loads `<type>-<suffix>.glb` in place of `<type>-meshy.glb`.
// The Temple and the Extracteur straight from Meshy t2.5 smart topology (04/12), before their stairs and hybrid.
// The Temple primordial as Meshy 7.1 made it, before its Ionic columns (tools/meshy/primordial_meshy.py).
// Thor in his light paint of 10/12 (white robe, gold runes), beside his armour of board 5 (tools/meshy/thorarmure.py).
const ALT_MODEL: Record<string, string> = { temple: 't25', puitsdivin: 't25', primordial: 'm71', thor: 'clair' };
const meshyFile = (type: string) => `${import.meta.env.BASE_URL}models/${type}-${ALT_MODEL[type] && new URLSearchParams(location.search).get('alt') === ALT_MODEL[type] ? ALT_MODEL[type] : 'meshy'}.glb`;
/** Seconds the Pylône sanglant's red lights take to swell and fade. */
const BLOOD_BEAT = 3.2;
/** Models with no unit of their own, worn by a unit in some state (units.ts): loaded with it. */
const MODEL_UNIT: Record<string, string> = { minotaureroi: 'minotaure' };
/** Whether a type's model is loaded. */
export const hasModel = (type: string): boolean => templates.has(type) || rigged.has(type);
const STATIC_MESHY = ['moissonneur', 'conseil', 'grenier', 'caserne', 'mine', 'obelisque', 'portail', 'recepteur', 'forge', 'tour', 'orbe', 'nanoassembleur', 'modassembleur', 'modbalise', 'modtotem', 'modobservatoire', 'modpyramide', 'modautel', 'modminiportail', 'modcuvegenetique', 'modlaboratoire', 'fortin', 'recepteurarme', 'chimere', 'metallurgie', 'hautsfourneaux', 'bourdon', 'pegase', 'alchimisterie', 'creaturium', 'plesiosaure',
  // the Dieux redone from their concept boards (recherches-visuelles, TRELLIS.2 on this Mac)
  'minotaure', 'gaia',
  // the Minotaure Roi « couronne labyrinthe » (board C, the user 07/12): Meshy 7.1 from its face, side and back views
  // (xcraft-revues/dieux/eq-0512/minotaure-roi), its axe split off (heldprop.py); worn by a Minotaure once researched
  'minotaureroi',
  // the Golem of the eq-0512 board (golem-final/ceinture, the user 08/12): Meshy 7.1 from its three views, cut down to
  // 12 000 faces, then 24 828 once each stone is closed into a solid of its own and swollen into the gaps round it (tools/meshy/golemstones.py); the Blender Golem D3 stays as golem.glb
  'golem',
  // the Temple « Cercle couronné » (v3 A) and the Extracteur « Serres de marbre » (v2 B), 3 wide on their 3 tiles (the user,
  // 04/12): the Temple Meshy t2.5 with straight Blender stairs (tools/meshy/templestairs.py), the Extracteur Rodin's talons
  // round Meshy's geode (tools/meshy/extracteurhybrid.py); the Blender ones stay as temple.glb and puitsdivin.glb
  'temple', 'puitsdivin',
  // the Antre « Portail brut » (A2.1 with A2.2's cyan glow, the user, 05/12): Rodin Low Poly from its face, side and back
  // views (xcraft-revues/dieux/batiments/antre), 4 wide on its 4 tiles; sunk 0.18 so Rodin's flat earth slab is under
  // the ground and the rocks rise straight out of it (the user: no plinth); the Blender mound stays as antre.glb
  'antre',
  // the Temple primordial « Péristyle » ionique (A3 v3b, validated by the user 06/12): Meshy 7.1 from its 3/4, face
  // and side views (xcraft-revues/dieux/batiments/temple-primordial) in the game's form (tools/meshy/primordial_meshy.py),
  // its columns replaced by Ionic ones (alexgol's free « Greek Temple for Blender 5.1 », CREDITS.md), its lintels,
  // plinths and paving redone in Blender in a veined marble (tools/meshy/primordial_ionic.py), about 11 500 triangles,
  // 4 wide on its 4 tiles; its altar a basin of magic water and a flame of light (unitfx.ts primordialFx); the Rodin
  // try is tools/meshy/primordial.py, the Blender rotunda stays as primordial.glb
  'primordial',
  // the Artefacterie as a basalt rock ringed with fire (A0, backlog 539, the user 24/12: « OK pour V6 »), built and
  // painted in Blender (tools/blender/dieux/artefacterie_rocher.py, artefacterie_cuisson.py), 2.9 high on its 3 tiles;
  // its flames are drawn by the game (unitfx.ts artefactFx); the Blender forge stays as artefacterie.glb
  'artefacterie',
  // the Fontaine du Nil « Mare aux papyrus » (piste D, the user, 05/12): Rodin Low Poly's spout rock (3 dry views), its
  // ring of flat slabs, strata and ground rebuilt in Blender to the board, with the pool's water, the spout's stream and
  // a clump of papyrus cards as parts of their own that fontaineFx brings to life (xcraft-revues/dieux/batiments/
  // fontaine-nil, tools/blender/dieux/fontaine_nil); 2 wide on its 2 tiles; the Blender fountain stays as fontaine.glb
  'fontaine',
  // Thor of 10/12: Meshy t2.5 from the face view of the painted board v2, a meshy-n1 2K
  // texture, 4.18 high as before (tools/meshy/thornouveau.py; xcraft-revues/dieux/thor/nouveau-2d), his cloth cape added
  // in Blender (tools/meshy/thornouveau-cape.py); since 10/12 in the armour of board 5 « Roi en armure », its skirt
  // anthracite (tools/meshy/thorarmure.py; xcraft-revues/dieux/thor/tenues-1012/roi-armure), the robe in its light
  // paint kept as thor-clair.glb (?alt=clair)
  'thor',
  // Apollon B of 16/12 (the user: « Pour Apollon on garde le marbre »): Meshy t2.5 from board B's face view, his skin
  // painted cream marble veined with gold, his eyes lit, the common fist on his bow, his bracer's edge a clean ring, his
  // cloth cape in the team colour (tools/meshy/apollonb*.py; xcraft-revues/dieux/apollon/b-3d-1512), rigged in game
  // (godrig.ts RIGS.apollon: his bow on his right arm) and shooting as before (units.ts bowShotRig); 3.5 high as the old one
  'apollon',
  // Odin E2 of 15/12 as Thor: Meshy t2.5 from the E2 face view, painted matte to the board (tools/meshy/odinarmure.py),
  // the spear in game (Gungnir) in his right fist, his cloth cape made to his measure in the team colour
  // (tools/meshy/odincape.py --echelle=0.853; xcraft-revues/dieux/odin-3d-1512), rigged in game (godrig.ts RIGS.odin)
  'odin',
  // Frigg v14 of 16/12 (the user: « OK pour Frigg »): Meshy 7.1 from the four views of her 2D v9, painted to the board,
  // her staff in the gods' common fist (tools/meshy/frigg-*.py; xcraft-revues/dieux/frigg/3d-v14), at the old Frigg's
  // size (frigg-jeu.py --echelle=0.9), rigged in game (godrig.ts RIGS.frigg); her blue cape in the team colour as Thor's
  'frigg',
  // Hadès « fiche v3 » (validated 14/12, programme 3D des dieux 15/12), méthode Thor: Meshy t2.5 from the face view
  // without cape, crown or bident (xcraft-revues/dieux/hades/3d-1512), 2.95 to the hood, painted to the sheet
  // (tools/meshy/hadesprep.py); his crown and bident made apart in Blender (hadesprops.py), his crimson cloth cape
  // (hadescape.py); the old Blender Hadès stays as hades.glb (?proc)
  'hades',
  // Athéna B3 v18 of 16/12 as Thor: Meshy t2.5 body painted matte, her face repainted, crest, spear and shield made
  // apart and set on her (tools/meshy/athena-*.py; xcraft-revues/dieux/athena/3d-1512), her cloth cape in the team
  // colour, at the old Athéna's height (athena-jeu.py), rigged in game (godrig.ts RIGS.athena)
  'athena',
  // Isis of 18/12 (the user: « Isis validée »): her body v27b (Meshy, painted to the board C3, her cloth cape, golden wings
  // and ankh made apart; xcraft-revues/dieux/isis/3d-1612) with a CC0 hand posed by the user round the ankh's shaft
  // (tools/meshy/isis-main-cc0.py, cc0-v5), 3.55 to her crown, marked for the rig by tools/meshy/isis-jeu.py, rigged in
  // game (godrig.ts RIGS.isis); the old Blender Isis stays as isis.glb (?proc)
  'isis',
  // the Porte d'Asgaard of board B in white marble (the user, 03/12), Rodin Low Poly (fal) as it is, 4.6 wide on its
  // 4 tiles like the Blender one, which stays as asgaard.glb (recherches-visuelles/dieux/concepts/porte-b3)
  'asgaard',
  // the planted Branche d'Yggdrasill as the Mistral board v2 (the user, 03/12): Rodin Low Poly (fal) base, roots and
  // trunk, drawn up to about 3 high under a Blender golden canopy (tools/meshy/ygghybrid.py); the Protecteur, the
  // Furieux and the uprooted trees on the same golden tree (the user, 03/12), as their Mistral boards
  ...YGG,
  // Z redone from their chosen boards (concepts-z, TRELLIS.2 on this Mac), sized like the Blender sketches
  'barge', 'zespion', 'pod',
  // the Centre de recherche built in Blender from board B (09/12, tools/blender/z_centrerecherche.py game=): 2.8 across,
  // its gyroscope's rings spin_* turning, its light breathing (unitfx.ts centreFx)
  'centrerecherche',
  // Z buildings rebuilt by hand in Blender like the Pod (backlog 170, 19-20/12: tools/blender/z_<type>.py game=, z_kit.py
  // riveted plates, baked 2048), the Armement's kiln niche where forgeFx draws the fire, the Vacarme's horns their own
  // node vacarmeHorns (zfx.ts spinHorns); the Tourelle after its tower board, its twin gun the node zturret (units.ts
  // aimWeapon), the socket the Pod's arm plugs into on its front (TOWER_PORT)
  'centresocles', 'armement', 'optimisation', 'centrek', 'vacarme', 'tourelle',
  // the Tanière's and the Centre A's evolutions, made from their own models in Blender (745, 31/12)
  'grandetaniere', 'armementplus',
  // the Pod supérieur on the Pod's own plinth and dome (tools/blender/z_podsup.py, 20/12), its slanted fins the node zfins
  // (zfx.ts spinFins), the crown of track N2 in place of the crane arm
  'podsup',
  // the Nid and the Grand Nid, two ajar wing cases over an assembly floor (745, tools/blender/z_nid.sh, 31/12; the user: « Validé »)
  'nid', 'grandnid',
  // and with Meshy (smart topology t2.5 for units, t2 for buildings, 3000 faces, n1 texture)
  'octopode', 'mastodonte', 'supreme',
  // and with Rodin (fal) or Tripo: the last Blender sketches
  'intelligence', 'assimilateur', 'plateforme', 'drone', 'dronecombat', 'quadripode', 'hexapode', 'coleoptere', 'minechimique', 'grandealchimisterie', 'casernevolante', 'scarabee', 'minealchimique',
  // the Dirigeable, a zeppelin built in Blender (tools/meshy/dirigeable.py): it wore the Bourdon's model, larger, and was taken for it
  'dirigeable',
  // Human civic buildings, Rodin Low Poly from their OpenAI boards: the Grenier à silo (it wore the Grenier's model,
  // larger), the Marché as a small Baltard pavilion (the Conseil itself is in the first row)
  'silo', 'marche',
  // the Grand Conseil, built by Fable in Blender on the Conseil (tools/meshy/grandconseil.mjs): gold-ribbed glass dome
  // round a light column, flamboyant windows, corner spires; the light under its dome moves (grandDome)
  'grandconseil',
  // Isdaris buildings modelled in Blender by Fable from their chosen boards (tools/meshy/fable.mjs): see fableLights
  'trone', 'emetteur', 'deflecteur', 'reservepsy', 'pylonesanglant', 'orbecommandement',
  // and Isdaris units: the Discobole's monowheel rolls (units.ts wheels), the Drone's plates orbit (life.ts), the
  // Béhémoth's lens of piste C v2 (the user, 07/12)
  'discobole', 'droneprotecteur', 'behemoth',
  // the Transporteur, point 412 option 4 (the user, 22/12): tools/blender/isdaris/transporteur.py
  'transporteur',
  // the Porte temporelle, point 415 piste 3 (the user, 21/12): tools/blender/isdaris/portetemporelle.py; its shards orbit (life.ts)
  'portetemporelle',
  // the Trône's modules on hexagons set into its socle (point 698, the user 29/12: « Tout OK pour le trône. »):
  // sources-3d/isdaris-orbe-trone-hex-698/hex.py; the Orbe's are listed with it
  'modrelais', 'modconcentrateur', 'modporte',
  // and the Isdaris units cut in Sculta from their boards and validated by the user (14/12: Baliste, Dragon, Observateur,
  // Voyageur, Chimère; claude/isdaris-sculta-1412), lightened for the game by tools/blender/isdaris/sculta-jeu.py: their
  // marble, team blue and cyan lines named for fableLights, the old Blender ones kept as <type>.glb
  'baliste', 'dragon', 'espion', 'voyageur',
  // the Dieux units from the fiche unités v11 (the user, 03/12): Meshy t2.5 (3000 faces, n1 texture); their red team
  // cloth turned to the blue the team paint reads (tools/meshy/teamred.py)
  'elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair', 'immortel', 'pretresse', 'fantome',
  // the violet Walkyrie of the user's ChatGPT boards (03/12), Meshy t2.5 from the three-quarter view: its blue
  // pauldrons are already the team paint
  'walkyrie',
  // the red Drake of the fiche unités v11, Meshy t2.5 from a three-quarter view drawn by Mistral (the user, 04/12); it
  // keeps its red (teamred.py NORED)
  'drake',
  // a trial (backlog 695): the Blender Corbeau's supple wingbeat, a flight loop of shape keys as the Drake's
  // (sources-3d/corbeau-695/battement.py)
  'corbeau'];
/**
 * The fire, water, air and base Élémentaires (and the Fantôme, the user, 03/12) see-through (the user, 03/12: more so, with a slight halo), the earth one
 * opaque: their core at `core` opacity, firmer at the silhouette (a fresnel), their matter glowing faintly from within
 * (`glow`), their edge brightened in their own colour (`halo`), no white or team line.
 */
const ETHER: Record<string, [core: number, glow: number, halo: number]> = { elementaire: [0.55, 0.45, 0.7], elemeau: [0.45, 0.2, 0.6], elemair: [0.35, 0.15, 0.8], elembase: [0.42, 0, 0.4], fantome: [0.44, 0.15, 0.5] };
/**
 * Matter that moves within (the user, 03/12): the fire Élémentaire's flames licking up its body and flickering, the
 * water one's current flowing down through it with light rippling on it, so it no longer reads as the air one. In the
 * model's own space (its quantized span, about -1..1), on the shared veinTime clock.
 */
const ETHER_FLOW: Record<string, string> = {
  // Incandescent (the user, 05/12, after a reference): yellow-white at its heart where it faces the eye, orange to red
  // at its edges, its own painted matter showing a little under the glow, flames licking up it, flickering.
  elementaire: `{
          vec3 p = vEPos;
          float t = veinTime;
          vec3 eV = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float facing = clamp(abs(dot(normalize(vNormal), eV)), 0.0, 1.0);
          float lick = sin(p.y * 9.0 - t * 7.0 + sin(p.x * 6.0 + t * 1.7) * 2.0 + sin(p.z * 5.0 - t * 1.3) * 1.5);
          float flame = smoothstep(0.35, 1.0, lick) * (0.6 + 0.4 * sin(p.x * 13.0 + p.z * 11.0 + t * 3.0));
          float flicker = 0.88 + 0.12 * sin(t * 13.0) * sin(t * 7.3 + 1.0);
          vec3 hot = mix(vec3(0.8, 0.16, 0.02), vec3(1.0, 0.62, 0.16), pow(facing, 1.6));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hot, 0.8) * flicker + vec3(1.0, 0.8, 0.35) * flame * 0.5;
          gl_FragColor.a = min(1.0, gl_FragColor.a + 0.3 + flame * 0.2);
        }`,
  // The air one (the user, 03/12): vague and stringy, its edges frayed by a noise that runs with the wind, pale
  // streaks of gust streaming back through it; nothing like the water one's ripples.
  elemair: `{
          vec3 p = vEPos;
          float t = veinTime;
          vec3 eV = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float rim = 1.0 - abs(dot(normalize(vNormal), eV));
          float gust = sin(p.y * 21.0 + p.z * 9.0 + t * 7.0 + sin(p.x * 6.0 - t * 1.9) * 2.2);
          float fray = 0.5 + 0.5 * sin(p.x * 17.0 + t * 3.1) * sin(p.y * 13.0 - t * 2.3) * sin(p.z * 15.0 + t * 4.2);
          gl_FragColor.a *= mix(1.0, smoothstep(0.25, 0.85, fray + 0.25 * gust), smoothstep(0.2, 0.85, rim));
          gl_FragColor.a *= 0.8 + 0.2 * gust;
          gl_FragColor.rgb += vec3(0.85, 0.95, 1.0) * smoothstep(0.7, 1.0, gust) * 0.3;
        }
        // Point 419, a whirlwind (Adrien's mail 20/12: « le distinguer davantage que l'élémentaire d'eau »; the user 21/12
        // chose « le B »): its blue gone to a translucent white, its legs into a funnel of streaks wound round it,
        // spinning, thinning out to nothing at the bottom. Sand and leaves carried round it: render/effects.ts.
        {
          float eLum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
          gl_FragColor.rgb = mix(vec3(eLum), gl_FragColor.rgb, 0.1) * vec3(0.97, 0.99, 1.02) + 0.1;
        }
        {
          vec3 q = vEPos;
          float t = veinTime;
          float low = smoothstep(0.15, -0.35, q.y);
          float band = 0.5 + 0.5 * sin(atan(q.z, q.x) * 4.0 + q.y * 22.0 - t * 12.0);
          gl_FragColor.a *= mix(1.0, smoothstep(0.45, 0.9, band) * smoothstep(-1.0, -0.4, q.y) * 1.3, low);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.92, 0.94, 0.96), low * 0.6);
        }`,
  // Milky ether turning slowly (the user, 03/12: no longer a plain white): cool depth in its folds so its masses read,
  // pale wisps drifting up through it, thinner where the mist thins.
  elembase: `{
          vec3 p = vEPos;
          float t = veinTime;
          float mist = sin(p.y * 7.0 - t * 0.9 + sin(p.x * 5.0 + p.z * 4.0 + t * 0.4) * 2.2) * sin(p.x * 6.0 + p.z * 5.0 + t * 0.6);
          float wisp = pow(0.5 + 0.5 * sin(p.y * 13.0 - t * 1.6 + sin(p.x * 8.0 - p.z * 7.0) * 2.0), 8.0);
          gl_FragColor.rgb *= vec3(0.8, 0.83, 0.93) + 0.12 * mist;
          gl_FragColor.rgb += vec3(0.9, 0.95, 1.0) * wisp * 0.3;
          gl_FragColor.a *= 0.8 + 0.2 * mist;
        }`,
  elemeau: `{
          vec3 p = vEPos;
          float t = veinTime;
          float stream = sin(p.y * 11.0 + t * 3.2 + sin(p.x * 7.0 + p.z * 5.0) * 1.8);
          float ripple = pow(0.5 + 0.5 * sin(p.y * 16.0 + t * 4.0 + sin(p.x * 9.0 - t * 1.4 + p.z * 6.0) * 2.4), 6.0);
          gl_FragColor.rgb *= 0.88 + 0.12 * stream;
          gl_FragColor.rgb += vec3(0.55, 0.85, 1.0) * ripple * 0.45;
          gl_FragColor.a = min(1.0, gl_FragColor.a + ripple * 0.2);
        }`,
};
function etherSkin(m: MeshStandardMaterial, [core, glow, halo]: [number, number, number], flow = ''): void {
  m.transparent = true;
  m.emissiveMap = m.map;
  m.emissive.set(0xffffff);
  m.emissiveIntensity = glow;
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}ether${core}-${halo}${flow ? 'flow' + flow.length : ''}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    if (flow) {
      shader.uniforms.veinTime = veinTime;
      shader.vertexShader = `varying vec3 vEPos;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEPos = position;');
      shader.fragmentShader = `uniform float veinTime;\nvarying vec3 vEPos;\n${shader.fragmentShader}`;
    }
    // Its band in the team colour (teamSkin's teamMask) stays solid and of its own colour: through the see-through
    // body and its flow it was lost at the game camera (the user, 03/12).
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec4 eBand = gl_FragColor;
        ${flow}
        {
          vec3 eView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float eEdge = pow(1.0 - clamp(abs(dot(normalize(vNormal), eView)), 0.0, 1.0), 2.0);
          gl_FragColor.a *= mix(${core.toFixed(2)}, 0.95, eEdge);
          gl_FragColor.rgb += gl_FragColor.rgb * eEdge * ${halo.toFixed(2)};
        }
        gl_FragColor = mix(gl_FragColor, vec4(eBand.rgb, 1.0), teamMask);`);
  };
}
/** Élémentaires whose team band is one plain colour, its light and shade gone (the user, 04/12: "Couleur unie, pas
 * d'effet d'ombrage et de lumière pour le bandeau"; painted flat by tools/meshy/bandring.py FLAT). */
// elemair (point 419): its pale blue body read as its team band (teamMask) and kept its blue under its white; the band alone.
const FLAT_BAND = new Set(['elembase', 'elemterre', 'elemeau', 'elemair']);
/** The Fantôme's own over its ether: its scarf in the team colour up to its painted edge (at the usual low threshold the
 * texels where its blue meets the cloth's drew a bright line round it); the dark under its hood dark, not the ground
 * behind it; what is painted bright (its blade, its eyes) firmer, and shining near white. */
function fantomeSkin(m: MeshStandardMaterial): void {
  m.forceSinglePass = true; // its nearest face alone is left to draw (onelayer.ts)
  if (m.map) m.map.anisotropy = 8; // seen aslant, its hood took specks of the scarf next to it in the picture
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}fantome`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    const band = 'gl_FragColor = mix(gl_FragColor, vec4(eBand.rgb, 1.0), teamMask);';
    shader.fragmentShader = shader.fragmentShader.replace('float teamMask = smoothstep(0.03, 0.12,', 'float teamMask = smoothstep(0.3, 0.42,')
      // the painted blue's own glow off the scarf: it turned the red side's magenta; nor a blue line along its edge
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance *= 1.0 - teamMask;\n        diffuseColor.b = min(diffuseColor.b, mix(diffuseColor.g * 1.06, 1.0, teamMask));')
      .replace(band, `{
          float dark = smoothstep(0.08, 0.02, max(diffuseColor.g, diffuseColor.r));
          gl_FragColor = mix(gl_FragColor, vec4(diffuseColor.rgb, 1.0), dark);
          gl_FragColor.a = mix(gl_FragColor.a, 0.95, smoothstep(0.7, 0.85, diffuseColor.g));
          gl_FragColor.rgb += 0.35 * smoothstep(0.92, 0.98, diffuseColor.g);
        }
        ${band}`);
  };
}
function flatBand(m: MeshStandardMaterial): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}flatband`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    // teamColor and teamMask come from teamSkin's map_fragment. The team colour on the painted band's deep blue alone
    // (about 0.5 on this measure, in linear light): the water's own blues passed the usual low threshold, blue patches.
    shader.fragmentShader = shader.fragmentShader
      .replace('float teamMask = smoothstep(0.03, 0.12,', 'float teamMask = smoothstep(0.3, 0.4,')
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, teamColor * 0.6, teamMask);
        #include <opaque_fragment>`);
  };
}
/** Units whose silhouette keeps a plain rim, not one in the team colour: the large Mastodonte, its team colour on one
 * wide band only (a coloured outline round it read as a border). */
/** Opaque bodies whose arms were cut from their legs (godrig cut): the openings show their own wrapping inside,
 * not a dark hole (the Immortel, the user, 03/12). */
const TWO_SIDED = new Set(['immortel', 'elemterre']);
// Thor B3 (the user, 03/12): the team outline drew a blue edge round his dark hammer; his great cape carries the team colour.
// Gaïa F (03/12) likewise: a blue edge all down her robe of leaves read as a blue robe; her cape carries the team colour.
// The Dieux units of the fiche v11 (the user, 03/12): no edge at all, team-coloured or white; their side reads from
// their cloth band in the team colour (teamred.py, the Walkyrie's pauldrons) and their ring on the ground.
/** Parts with a material of their own painted in the team's blue, coloured per team as the `meshy` skin (Isis's cloth
 * cape, the user 18/12: « La cape doit prendre la couleur joueur »; its lining too, a dark blue left as it was on the
 * other teams' capes), the Nain's shield (Adrien 26/12: « impossible de distinguer les nains de deux camps adverses ») and shoulders (the user 27/12). */
const TEAM_PARTS: Record<string, string[]> = { primordial: ['primordial_equipe'], isis: ['cape', 'cape_doublure'], nain: ['blason', 'corps'] };
/** Their team materials, by type and material name (`isis:cape`), one per seat. */
const partSkins = new Map<string, MeshStandardMaterial[]>();
/** The Z modules and kits wearing a band of the player's colour. */
const TEAM_MODULES = new Set(['zw_affut', 'zw_fuseau', 'zw_potence', 'kitpatte']);
const NO_TEAM_RIM = new Set(['golem', 'mastodonte', 'thor', 'odin', 'athena', 'osiris', 'frigg', 'seth', 'apollon', 'elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair', 'minotaure', 'minotaureroi', 'titan', 'immortel', 'pretresse', 'fantome', 'walkyrie', 'gaia', 'hades', 'isis', 'branchemob']);
/** The Z buildings painted texel by texel: no bright silhouette edge, which washed their saturated paint out to a
 * pale veil (the Assimilateur's lit shaft measured at saturation 0.62 with the edge, 0.96 without). */
// The Nain too: its edge lit white all round it and veiled its tunic, a light that is nowhere in the scene (the user,
// 2026-12-03; with no rim, no line and no veil left, the room's reflections and the bloom alone showing nothing).
/** Models whose own metallicRoughness map marks a true metal: there the shiny units' generic steel (a fixed grey,
 * roughness 0.3, metalness 0.6) gives way to the map's metal and the texture's own colour, so its finish reads in game.
 * None now: Thor of 10/12 is painted and matte (the user: « sans métal ni reflets calculés »). */
const OWN_METAL = new Set<string>();
/** Units whose dull texture is revived (teamSkin's `revive`): its warm browns not pushed back as leather, more
 * saturation and light (the Plésiosaure, backlog 407, the user 23/12: « revivifier les couleurs du modèle »). */
const REVIVED = new Set(['plesiosaure']);
/** Human units painted dull all over, out of the shiny soldiers' grading: the Cadavre réanimé's grey-brown dead skin (board A,
 * point 408) read as polished steel (bluish grey, glossy) where it was neutral and as leather (darkened) where it was warm. */
const DULL = new Set(['cadavre']);
/** How bright Thor's runes glow (their emissive map, tools/meshy/thornouveau.py). */
const THOR_RUNES = 1.6;
const NO_RIM = new Set(['artefacterie', 'intelligence', 'supreme', 'plateforme', 'assimilateur', 'centrerecherche', 'podsup', 'centrek', 'pod', 'tourelle', 'armement', 'armementplus', 'centresocles', 'grandetaniere', 'nid', 'grandnid', 'optimisation', 'vacarme', 'nain', 'gaia']);
/** Models whose team colour is held to their cape's band of the atlas (texture v past this, as glTF reads it): Hadès v4
 * (tools/meshy/hadescape.py, the cape painted below the Meshy texture), his night-blue robe would else have turned the
 * team's colour with it (the user, 15/12: « Il faut refaire la cape de Hadès en bleu »). */
// Odin of 15/12 (tools/meshy/odincape.py): his navy tunic passed teamSkin's blue test and turned bright team blue in game.
// Athéna's the same: her cape's band the atlas's last 512 rows (tools/meshy/athena-cape.py), her robe's blue her own.
const TEAM_BAND: Record<string, number> = { hades: 0.8, odin: 2040 / 2560, athena: 2048 / 2560 };
function teamBand(m: MeshStandardMaterial, v: number): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}teamband${v}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      'float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));',
      `float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g)) * step(${v.toFixed(4)}, vMapUv.y);`,
    );
  };
}
/** The Temple primordial's team part: team paint all over, so no test of its blue. Its ruin darkens the material's colour
 * (units.ts ruinStep), which took it under teamSkin's threshold and left violet beams on a red side. */
function teamWhole(m: MeshStandardMaterial): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}teamwhole`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));', 'float teamMask = 1.0;');
  };
}
/** The Artefacterie's banners, their cloth painted warm at the foot by its fire and dark at the back: both failed
 * teamSkin's blue test and stayed violet on a red side. Told by its hue instead, no stone of the atlas being that blue.
 * The Immortel's cloth too: its blue ran violet at the edges of its cream pattern. */
const TEAM_BY_HUE = new Map([['artefacterie', true], ['immortel', true], ['temple', false], ['puitsdivin', false]]);
function teamBanner(m: MeshStandardMaterial, deep = true): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}teambanner${deep}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      'float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));',
      deep ? 'float teamMask = smoothstep(1.4, 1.7, paint.b / max(paint.g, 0.001)) * smoothstep(0.7, 0.9, paint.b / max(paint.r, 0.001)) * smoothstep(0.01, 0.02, paint.b);'
        // both tests: by hue the blends at a painted band's edges only, not the atlas's night-blue stone (0.03 of blue)
        : 'float teamMask = max(smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g)), smoothstep(1.45, 1.75, paint.b / max(paint.g, 0.001)) * smoothstep(0.7, 0.9, paint.b / max(paint.r, 0.001)) * smoothstep(0.12, 0.2, paint.b));',
    );
  };
}
/** Meshy buildings with Blender parts fitted on them (`<type>-dress.glb`, tools/blender/models.py DRESS). */
const DRESSED = ['caserne', 'grenier', 'mine', 'forge', 'metallurgie', 'hautsfourneaux', 'tour', 'fortin', 'creaturium', 'alchimisterie', 'grandealchimisterie', 'conseil', 'grandconseil'];
/** The Tour's top platform, in its file: what is wholly above it is its cannon and vat (sources-3d tour-sans-canon.py). */
const TOUR_TOP = 3.09;
/** The triangles of `root` wholly above `y` (in its own frame) as meshes of their own named `name`, on the same vertices. */
function splitAbove(root: Object3D, y: number, name: string): void {
  root.updateMatrixWorld(true);
  const into = root.matrixWorld.clone().invert(), p = new Vector3();
  for (const o of root.getObjectsByProperty('isMesh', true) as Mesh[]) {
    const at = o.geometry.getAttribute('position'), index = o.geometry.index;
    if (!index) continue;
    const m = into.clone().multiply(o.matrixWorld);
    const high = Array.from({ length: at.count }, (_, i) => p.fromBufferAttribute(at, i).applyMatrix4(m).y > y);
    const low: number[] = [], top: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      (t.every((k) => high[k]) ? top : low).push(...t);
    }
    if (!top.length) continue;
    const part = new BufferGeometry();
    for (const [k, a] of Object.entries(o.geometry.attributes)) part.setAttribute(k, a);
    part.setIndex(top);
    o.geometry.setIndex(low);
    const up = new Mesh(part, o.material);
    up.name = name;
    up.castShadow = o.castShadow;
    up.receiveShadow = o.receiveShadow;
    o.add(up);
  }
}
/** Additions modelled apart and hung on a building's model, each a file and the node it becomes, hidden until
 * shown: the Tour's Observatoire once that Tour has researched it (`ext_<research>`, as the Isdaris' extensions, units.ts),
 * and what makes a Grand Conseil a Conseil Itinérant, shown by model() on that type alone (rotors `zrotor_<k>`, hull, nozzles and their jets, cannons). */
const ADDONS: Record<string, [file: string, node: string][]> = { tour: [['tour-observatoire', 'ext_observation']], grandconseil: [['conseilitinerant-ajout', 'itinerant']] };
/** Turn (radians) to face +Z, for static Meshy models that came out facing another way. The Bourdon's bow, its gun in it, is
 * -x: it flew stern first, its gun away from its foes. */
const STATIC_YAW: Record<string, number> = { bourdon: Math.PI / 2, dirigeable: -Math.PI / 2 };
export const rigged = new Map<string, { scene: Group; clips: AnimationClip[]; skins: MeshStandardMaterial[]; shields?: MeshStandardMaterial[] }>();
/** Team-coloured materials of the static Meshy models, by type. */
const meshySkins = new Map<string, MeshStandardMaterial[]>();

/**
 * Repaints the texture's blue team stripes in the team colour, with a faint glow. `vivid` lifts
 * dull rust-and-dust textures (Human buildings): more saturation and light, so they read on the ground.
 */
/** No rim: NO_RIM, and every unit of every camp (the user, 03/12: no edge left round any of them, Thor and the gods
 * too, white or in the team colour; their side reads from their team paint and their ring on the ground). */
const noRim = (type: string): boolean => NO_RIM.has(type) || DEFS[type]?.kind === 'unit';

function teamSkin(source: MeshStandardMaterial, color: number, rim = 0.45, vivid = false, unit = false, ivory = false, matte = false, human = false, unitRim?: number, ownMetal = false, revive = false, grey = false): MeshStandardMaterial {
  const m = source.clone();
  const team = new Color(color);
  m.userData.teamColor = team;
  const living = vivid && !unit;
  const shiny = unit && !ivory && !matte; // the Z's rusted steel stays matte
  // The Humans' units: team colour, leather and cloth brighter (the user, 26/12: « les unités humaines semblent très sombres, y compris la couleur joueur »).
  const clear = human && shiny;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.teamColor = { value: team };
    shader.fragmentShader = `uniform vec3 teamColor;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 paint = diffuseColor.rgb;
        ${matte && unit ? `// Z units darker and more saturated, like the painted Z buildings (gamma 1.4, saturation 1.5); their team
        // paint and cyan glows untouched. The Mastodonte has it in its texture (and no team rim, so unit is false here).
        float zKeep = max(smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g)), step(0.5, paint.g) * step(0.5, paint.b) * step(paint.r, 0.6 * paint.g));
        vec3 zGraded = pow(paint, vec3(1.4));
        float zLum = dot(zGraded, vec3(0.3, 0.59, 0.11));
        paint = mix(clamp(zLum + (zGraded - zLum) * 1.5, 0.0, 1.0), paint, zKeep);
        diffuseColor.rgb = paint;` : ''}
        float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));
        ${living ? `// Human buildings: their night-blue and violet paint too (the user, 26/12: « Les bâtiments définitifs doivent
        // prendre la couleur joueur à la place du bleu et violet »), told by its hue; slate, blue over green under 1.4, stays slate.
        teamMask = max(teamMask, smoothstep(1.45, 1.6, paint.b / max(paint.g, 0.001)) * smoothstep(0.8, 1.0, paint.b / max(paint.r, 0.001)) * smoothstep(0.006, 0.014, paint.b));` : ''}
        ${shiny ? `// Human soldiers: livelier colours, and polished steel that catches the light.
        float lum0 = dot(paint, vec3(0.3, 0.59, 0.11));
        float steel = (1.0 - smoothstep(0.04, 0.1, max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b)))) * smoothstep(0.12, 0.3, lum0) * (1.0 - smoothstep(0.45, 0.6, lum0));
        ${ownMetal ? `#ifdef USE_METALNESSMAP
        steel *= 1.0 - texture2D(metalnessMap, vMetalnessMapUv).b; // its own metal (OWN_METAL) keeps its paint and PBR
        #endif` : ''}
        // Steel brighter; dark warm tones (leather, straps) pushed back, so steel and team colour stand out.
        // Pale cloth (the Soigneur's ivory robe) is left alone: saturated, it turned yellow.
        float leather = smoothstep(0.04, 0.12, paint.r - paint.b) * (1.0 - smoothstep(0.35, 0.5, lum0)) * (1.0 - teamMask);
        paint = mix(paint, vec3(0.72, 0.74, 0.78), steel * ${revive ? '0.3' : '0.7'}) * (1.0 - ${revive ? '0.0' : clear ? '0.1' : '0.45'} * leather)${clear ? ' * 1.35' : ''};` : ''}
        ${vivid ? `paint = min(mix(vec3(dot(paint, vec3(0.3, 0.59, 0.11))), paint, ${revive ? '1.8' : '1.35'}) * ${revive ? '1.5' : '1.3'} + 0.01, 1.0);` : ''}
        // grey (the Bourdon, backlog 687): paint that leans blue under the mask's threshold is shown grey. At the edge of a painted
        // zone the mask takes the filtered texel by half only, and the blue left under it read violet on a red player.
        diffuseColor.rgb = mix(${grey ? 'mix(paint, vec3(dot(paint, vec3(0.3, 0.59, 0.11))), smoothstep(0.0, 0.03, paint.b - max(paint.r * 1.5, paint.g)))' : 'paint'}, teamColor * (dot(paint, vec3(0.3, 0.59, 0.11)) * ${clear ? '2.6 + 0.08' : shiny ? '2.2 + 0.04' : '2.4 + 0.08'}), teamMask);
        ${living ? 'vec4 life = lifeGlow(paint, vLife, vSeed, veinTime);\n        diffuseColor.rgb *= life.a;' : ''}
        `)
        // Isdaris units (ivory): their white marble stays plainly white, the team colour on their blue parts alone (the
        // user 09/12: « trop bleutées … les parties blanches doivent l'être franchement »).
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += teamColor * teamMask * ${clear ? '0.35' : shiny ? '0.2' : unit ? '0.7' : '0.3'};${living ? '\n        totalEmissiveRadiance += life.rgb;' : ''}`);
    if (living) {
      // Human buildings come alive: windows and vats (render/life.ts).
      shader.uniforms.veinTime = veinTime;
      shader.vertexShader = `varying vec3 vLife;\nvarying float vSeed;\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
        vLife = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz;
        vSeed = fract(sin(dot(floor(modelMatrix[3].xz), vec2(12.9898, 78.233))) * 43758.5453);`);
      shader.fragmentShader = `varying vec3 vLife;\nvarying float vSeed;\nuniform float veinTime;\n${LIFE_GLSL}\n${shader.fragmentShader}`;
    }
  };
  if (shiny) {
    m.envMapIntensity = 3.5;
    const compile = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      compile.call(m, shader, r);
      // Bare steel lightly polished; team paint, leather and cloth stay matte (gloss streaks read as clutter).
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, steel);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.6, steel);`);
    };
  }
  m.customProgramCacheKey = () => `team-${color}-${vivid}-${unit}-${ivory}-${matte}-${ownMetal}-${revive}-${clear}-${grey}`;
  // Units glow in their team colour along the silhouette, so sides read at a glance in a melee. Human soldiers
  // are at 0.3: at 1.0 a bright blue outline ran round every figure and vehicle, which read as dirty from afar.
  // The Dieux keep 1.0: on their white marble (the Minotaure) it is most of their team colour.
  if (unit) {
    const strength = unitRim ?? (shiny ? (human ? 0.3 : 1.0) : 0.5);
    if (strength > 0) rimLight(m, strength, team.toArray());
  }
  else rimLight(m, rim);
  return m;
}

/**
 * The light under the Conseil's and Grand Conseil's domes, one clock and one phase for both (veinTime): the breath
 * (about seven seconds), a ring of light rising every 2.5 s, bands climbing a column, three lobes turning round the glass.
 * h is a height from 0 at the dome's foot to 1 at its top, a an angle about its axis.
 */
const DOME_GLSL = `float dlBreath(float t) { return 0.5 + 0.5 * sin(t * 0.9); }
float dlRing(float h, float t) { return exp(-pow((h - fract(t * 0.4)) * 6.0, 2.0)); }
float dlRise(float h, float t) { return pow(0.5 + 0.5 * sin(t * 5.0 - h * 18.0), 3.0); }
float dlSweep(float a, float t) { return pow(0.5 + 0.5 * sin(a * 3.0 - t), 3.0); }`;

/**
 * The Conseil's own lights (point 763), painted in its picture and given back as they are there: its dome, all that is cyan
 * within 1.27 tiles of its axis from 3.39 tiles up to `high` (`at` and `scale`: its mesh's quantised units), moving with the Grand Conseil's (DOME_GLSL: the breath, a ring of light
 * rising up it, three lobes turning round it); its cyan lines (the door's arch, the turret's ring), steady; its windows,
 * breathing and dimming now and then (life.ts). No team paint in its picture: the player's colour is on its tube and its
 * flag, parts of their own, and its dark slate must not be taken for it.
 */
function conseilLights(m: MeshStandardMaterial, at: Vector3, scale: number, high: number): void {
  if (m.userData.dome) return; // the model's mesh comes in parts, each wearing the skin
  m.userData.dome = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    // veinTime, vSeed and `life` are teamSkin's living Human skin's.
    shader.vertexShader = `varying vec3 vDome;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vDome = position * ${scale.toFixed(6)} + vec3(${at.toArray().map((v) => v.toFixed(4)).join(', ')});`);
    shader.fragmentShader = `varying vec3 vDome;\n${DOME_GLSL}\n${shader.fragmentShader}`
      .replace('float teamMask = ', `vec3 lit = diffuseColor.rgb * 1.6; // as painted (the picture is kept under white)
        float cyan = smoothstep(0.01, 0.04, lit.g - lit.r);
        float glass = step(3.39, vDome.y) * step(length(vDome.xz), 1.27) * cyan;
        float line = (1.0 - glass) * cyan * smoothstep(0.3, 0.5, lit.b);
        float window = smoothstep(0.6, 0.8, (lit.r - lit.b) / max(lit.r, 0.01));
        float teamMask = 0.0 * `)
      .replace(/teamMask = max\(teamMask,.*/, '')
      .replace('totalEmissiveRadiance += life.rgb;', `float domeMotion = 0.78 + 0.14 * dlBreath(veinTime) + 0.55 * dlRing((vDome.y - 3.39) / ${(high - 3.39).toFixed(4)}, veinTime) + 0.22 * dlSweep(atan(vDome.z, vDome.x), veinTime);
        diffuseColor.rgb = lit * (1.0 - max(max(glass, line), window)); // no livelier colours: painted to be shown as is
        totalEmissiveRadiance += lit * (glass * domeMotion + line + window * life.a * (0.94 + 0.06 * sin(veinTime * (0.4 + 0.3 * vSeed) + vSeed * 6.28)));`)
      // No sheen: its light is painted, and a reflection laid over the dark slate browned it.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor = vec3(0.0);
        material.specularF90 = 0.0;`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `conseil-${key()}`;
}

/**
 * Small glows rising from `origin` (the model's own space), spiralling round its axis within `radius` and drawn in toward
 * it as they climb `height`, fading in and out: one draw for all, placed by its shader on the shared clock.
 */
function risingMotes(origin: Vector3, radius: number, height: number, n: number, size: number, speed: number, color: string): Mesh {
  const f = (x: number) => x.toFixed(4);
  const geo = new InstancedBufferGeometry().copy(new IcosahedronGeometry(size, 1) as unknown as InstancedBufferGeometry);
  geo.instanceCount = n;
  const seeds = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) seeds.set([i / n, (i * 2.39996) % (Math.PI * 2), ((i * 7) % n) / n], i * 3);
  geo.setAttribute('seed', new InstancedBufferAttribute(seeds, 3));
  const motes = new Mesh(
    geo,
    new ShaderMaterial({
      uniforms: { veinTime },
      vertexShader: `attribute vec3 seed;
        uniform float veinTime;
        varying float vFade;
        void main() {
          float f = fract(seed.x + veinTime * ${f(speed)});
          float a = seed.y + veinTime * (0.3 + 0.3 * seed.z);
          float r = ${f(radius)} * (0.25 + 0.6 * seed.z) * (1.0 - 0.6 * f);
          vec3 p = vec3(${f(origin.x)}, ${f(origin.y)}, ${f(origin.z)}) + vec3(cos(a) * r, f * ${f(height)}, sin(a) * r) + position;
          vFade = sin(f * 3.14159);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying float vFade;
        void main() { gl_FragColor = vec4(${color}, vFade); }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  motes.frustumCulled = false; // placed by its shader
  motes.userData.noPick = true;
  motes.userData.noShadow = true;
  return motes;
}

/** Smooth value noise in 3D, 0 to 1 (its own hash: declared ahead of the skin's lifeHash). */
const NOISE_GLSL = `float vatHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vatNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vatHash(i), vatHash(i + vec3(1, 0, 0)), f.x), mix(vatHash(i + vec3(0, 1, 0)), vatHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(vatHash(i + vec3(0, 0, 1)), vatHash(i + vec3(1, 0, 1)), f.x), mix(vatHash(i + vec3(0, 1, 1)), vatHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/**
 * The Créaturium's eggs, in their gold cage at its middle (the user, 29/11: as if translucent, now and then a slight
 * movement within): their pale blue texels (the team colour's, so they wear it) inside EGG_R of the axis, above EGG_Y, in
 * the Meshy model's own quantised space. A soft light from within, strongest where they face the eye and swelling
 * slowly, each egg its own pace; and a dark shape drifting inside that shows only now and then, a few seconds at a time.
 */
const EGG_R = 0.36, EGG_Y = -0.32;
/**
 * Gaïa's pale robe and body seen as if lit through (the user 03/12: "la partie blanche translucide"): where the texture
 * is pale, above her forest, a share of its own colour given back as light, more towards the outline, and the sun's
 * shading softened; with the halo round it (gaia.ts) it reads as a veil with light in it.
 */
/**
 * A light whitework over Gaïa's bodice (the user 04/12: "une légère décoration translucide, comme de petits motifs
 * tissés"; then vertical and rustic; then Mistral's C, xcraft-revues/dieux/gaia/buste-motifs/c.png): WEAVE_N columns
 * round her, each an ivy garland, a stem with small five-lobed leaves on either side in turn and a little five-petal
 * flower every fourth node; between the columns a drawn-thread ladder whose openings let the light through. Only on the
 * pale bodice between her sash (2.4 of 3.5) and her shoulders, not her arms (|x| past 0.29); the columns close at her
 * back; faded out where it would shimmer (seen from afar).
 */
const WEAVE_N = 20, WEAVE_H = 0.075;
const WEAVE_GLSL = `
      float wBody = pale * smoothstep(2.4, 2.47, vPale.y) * (1.0 - smoothstep(2.82, 2.9, vPale.y)) * (1.0 - smoothstep(0.25, 0.29, abs(vPale.x)));
      // x across the columns, y down them, both in column widths
      vec2 wq = vec2(atan(vPale.x, vPale.z) * ${(WEAVE_N / (2 * Math.PI)).toFixed(4)}, vPale.y / ${WEAVE_H.toFixed(3)});
      vec2 wAa = fwidth(wq) * 1.5 + 1e-4;
      float wFar = 1.0 - smoothstep(0.12, 0.25, max(wAa.x, wAa.y));
      float wX = fract(wq.x) - 0.5;
      // the garland's stem, barely winding
      float wS = wX - 0.03 * sin(wq.y * 2.0944);
      float wStem = 1.0 - smoothstep(0.02, 0.02 + wAa.x, abs(wS));
      // a node every 0.55 down it: a leaf on either side in turn, a flower on the stem every fourth
      float wL = wq.y / 0.55;
      float wI = floor(wL);
      float wSide = mod(wI, 2.0) * 2.0 - 1.0;
      float wFlower = step(3.0, mod(wI, 4.0));
      float wNy = (fract(wL) - 0.5) * 0.55;
      vec2 wP = vec2((wS - wSide * 0.24) * wSide, wNy);
      // an ivy leaf: five pointed lobes, the middle one pointing out from the stem, a notch at its base
      float wLeaf = (1.0 - smoothstep(0.8, 1.0 + wAa.x * 12.0, length(wP) / 0.2 / (0.6 + 0.4 * pow(abs(cos(2.5 * atan(wP.y, wP.x))), 2.0))));
      float wVein = 1.0 - smoothstep(0.008, 0.008 + wAa.x, abs(wP.y)) * step(0.0, wP.x) * step(length(wP), 0.16);
      wLeaf *= (1.0 - wFlower) * mix(1.0, 0.55, 1.0 - wVein);
      vec2 wF = vec2(wS, wNy);
      float wPetals = 1.0 - smoothstep(0.85, 1.0 + wAa.x * 14.0, length(wF) / 0.17 / (0.5 + 0.5 * abs(cos(2.5 * atan(wF.y, wF.x)))));
      float wHeart = 1.0 - smoothstep(0.04, 0.04 + wAa.x, length(wF));
      float wBloom = wFlower * max(wPetals * 0.85, wHeart);
      // the drawn-thread ladder between the columns: two rails, openings between its bars
      float wD = 0.5 - abs(wX);
      float wRail = 1.0 - smoothstep(0.007, 0.007 + wAa.x, abs(wD - 0.045));
      float wHole = (1.0 - smoothstep(0.035, 0.035 + wAa.x, wD)) * (1.0 - smoothstep(0.45, 0.45 + wAa.y * 7.0, fract(wq.y * 7.0)));
      float wMotif = max(max(wStem * 0.7, wLeaf), max(wBloom, max(wRail * 0.6, wHole * 0.45)));
      totalEmissiveRadiance += vec3(0.88, 1.0, 0.9) * wMotif * wBody * wFar * 0.16;
      diffuseColor.rgb *= 1.0 - 0.05 * wBody * wFar * (1.0 - wMotif);`;

/** The gods' own light for their cel shading (godToon), in view space: up and to the left of the camera, so both tones
 * show on every limb whatever the sun (the game's sun comes from nearly behind the camera: almost all lit). */
const GOD_LIGHT = new Vector3(-0.55, 0.6, 0.58).normalize();
/**
 * A god's two-tone cel shading (the user, 05/12, on Apollon v4: track B of the RTS study, xcraft-revues/dieux/apollon/
 * references-rts/avis.md): the direct light from GOD_LIGHT turning softly from lit to shade (06/12: two flat tones lacked finesse), the sun's
 * shadow kept, no sheen; and a pale edge on gold along the silhouette, as Warcraft III's painted metal (the painted gold,
 * found as fixgold.py found it, or all of the material when `allGold`). The sky's light and colour stay the engine's.
 */
function godToon(m: MeshStandardMaterial, allGold = false): void {
  if (m.userData.toon) return; // the model's mesh comes in parts, each wearing the skin
  m.userData.toon = true;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}toon${allGold}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.uniforms.godLight = { value: GOD_LIGHT };
    shader.fragmentShader = `uniform vec3 godLight;\n${shader.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 toonFull = BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color;
        float sunNL = dot(normal, directionalLights[0].direction);
        // the sun's shadow (the shadow map) out of its light: what is left once its angle is taken away
        float sunLit = sunNL > 0.1 ? clamp(dot(reflectedLight.directDiffuse, vec3(0.3, 0.59, 0.11)) / max(dot(toonFull, vec3(0.3, 0.59, 0.11)) * sunNL, 1e-4), 0.0, 1.0) : 1.0;
        float toonTone = smoothstep(-0.35, 0.65, dot(normal, godLight)) * smoothstep(0.3, 0.6, sunLit); // a soft turn, not two flat tones (the user, 06/12: "ce rendu bicolore qui manque de finesse")
        reflectedLight.directDiffuse = toonFull * (0.28 + 0.54 * toonTone); // as bright on the whole as the engine's light
        reflectedLight.directSpecular = vec3(0.0);
        reflectedLight.indirectDiffuse *= 0.6;
        ${allGold ? 'float toonGold = 1.0;' : `vec3 g = paint;
        float gr = max(g.r, 1e-3);
        float toonGold = step(0.12, g.r) * (1.0 - smoothstep(0.45, 0.55, g.b / gr)) * smoothstep(0.3, 0.4, g.g / gr) * (1.0 - smoothstep(0.85, 0.95, g.g / gr));`}
        float toonEdge = pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 3.0);
        reflectedLight.directDiffuse += vec3(1.0, 0.86, 0.55) * toonGold * toonEdge * (0.45 + 0.45 * toonTone);
      }
      #endif`);
  };
}
function paleGlow(m: MeshStandardMaterial): void {
  if (m.userData.pale) return;
  m.userData.pale = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.vertexShader = `varying vec3 vPale;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vPale = position;`);
    shader.fragmentShader = `varying vec3 vPale;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float paleMax = max(paint.r, max(paint.g, paint.b));
      float pale = smoothstep(0.28, 0.42, paleMax) * smoothstep(0.4, 0.55, min(paint.r, min(paint.g, paint.b)) / max(paleMax, 1e-3)) * smoothstep(1.0, 1.3, vPale.y);
      float paleRim = 1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)));
      totalEmissiveRadiance += paint * vec3(0.92, 1.0, 0.9) * pale * (0.16 + 0.42 * paleRim * paleRim);
      diffuseColor.rgb *= 1.0 - 0.18 * pale;
      ${WEAVE_GLSL}`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `pale-${key()}`;
}

function eggGlow(m: MeshStandardMaterial): void {
  if (m.userData.eggs) return;
  m.userData.eggs = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.vertexShader = `varying vec3 vEgg;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vEgg = position;`);
    shader.fragmentShader = `varying vec3 vEgg;\n${NOISE_GLSL}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float egg = step(length(vEgg.xz), ${EGG_R}) * step(${EGG_Y}, vEgg.y) * smoothstep(0.12, 0.25, paint.b - paint.r) * smoothstep(0.45, 0.6, paint.b);
      // each egg its own pace: the cell of the axis-plane it sits in
      float eggSeed = vatHash(floor(vEgg * 4.0));
      float eggFace = abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)));
      float eggSwell = 0.5 + 0.5 * sin(veinTime * (0.9 + 0.6 * eggSeed) + eggSeed * 6.28);
      // the shape within: a blob of noise drifting slowly, shown a few seconds now and then
      float eggStir = smoothstep(0.2, 0.8, sin(veinTime * 0.9 + eggSeed * 6.28));
      float eggShape = smoothstep(0.45, 0.65, vatNoise(vEgg * 7.0 + vec3(sin(veinTime * 0.8 + eggSeed * 9.0), veinTime * 0.4, cos(veinTime * 0.7)) * 1.2)) * eggStir;
      float eggLight = (0.2 + 0.9 * eggSwell) * (0.4 + 0.6 * eggFace) * (1.0 - 0.9 * eggShape);
      totalEmissiveRadiance = mix(totalEmissiveRadiance, totalEmissiveRadiance * (1.0 - 0.8 * eggShape) + diffuseColor.rgb * eggLight * 2.6, egg);
      diffuseColor.rgb *= 1.0 - egg * (0.6 + 0.35 * eggShape);`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `eggs-${key()}`;
}

/**
 * The Human vats (the user: they did not move), each in a box of its Meshy model's own quantised space found from its
 * texels (other glass of the same colour on the building lies outside it): the Forge's yellow one, the amber glass at
 * its front left corner, which lifeGlow only lit as a lamp; the Caserne's green one on its roof, which lifeGlow's green
 * vat mask (on the boosted paint) barely caught. Molten or alchemical light breathing, a shimmer rising up the glass and
 * bubbles climbing it, capped, so the bloom haloes without whitening; sparks or vapour rise over it (vatMotes).
 */
// gain: the light's strength (and its cap); dim: how dark the glass goes between shimmers; n, size, speed: the motes;
// flow: the liquid itself alive (the user, 29/11, on the Forge and the Métallurgie: not rounds rising over the vat, its
// content moving, varying in light), molten patterns drifting and swirling slowly, hot and dull patches across the glass.
const WARM_GLASS = 'smoothstep(0.12, 0.25, paint.r - paint.b) * smoothstep(0.45, 0.6, paint.r) * step(paint.g, paint.r * 0.85)';
interface Vat { box: { min: [number, number, number]; max: [number, number, number] }; mask: string; light: string; gain: number; dim: number; motes: string; n: number; size: number; speed: number; flow?: boolean }
const VATS: Record<string, Vat> = {
  // lifeGlow's warm glass; strong (the user: at 1, not perceptible at the game's distance), its sparks large and many
  forge: { box: { min: [-1.05, -0.95, 0.35], max: [-0.3, 0.05, 0.9] }, mask: WARM_GLASS, light: 'vec3(1.0, 0.62, 0.18)', gain: 1.3, dim: 0.75, motes: '', n: 0, size: 0, speed: 0, flow: true },
  // its copper vat with its amber window, at its right end
  metallurgie: { box: { min: [0.3, -0.35, -0.55], max: [1.05, 0.7, 0.3] }, mask: WARM_GLASS, light: 'vec3(1.0, 0.58, 0.16)', gain: 1.3, dim: 0.75, motes: '', n: 0, size: 0, speed: 0, flow: true },
  // the same vat, kept as it was under the two furnaces
  hautsfourneaux: { box: { min: [0.3, -0.35, -0.55], max: [1.05, 0.7, 0.3] }, mask: WARM_GLASS, light: 'vec3(1.0, 0.58, 0.16)', gain: 1.3, dim: 0.75, motes: '', n: 0, size: 0, speed: 0, flow: true },
  // a green looser than lifeGlow's: the vat's glass is dark and little saturated
  // its top under the lid (0.75 up; the user: the light ran over it): the green glass reaches 0.72
  caserne: { box: { min: [-0.05, 0.5, -0.55], max: [0.55, 0.74, 0.0] }, mask: 'smoothstep(0.02, 0.08, paint.g - max(paint.r, paint.b)) * smoothstep(0.15, 0.3, paint.g)', light: 'vec3(0.35, 1.0, 0.4)', gain: 1.0, dim: 0.25, motes: 'vec3(0.6, 1.0, 0.6)', n: 10, size: 0.05, speed: 0.15 },
};
function vatGlow(m: MeshStandardMaterial, vat: Vat): void {
  if (m.userData.vat) return;
  m.userData.vat = true;
  const [x0, y0, z0] = vat.box.min, [x1, y1, z1] = vat.box.max;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    // veinTime and lifeHash are already declared by teamSkin's living Human skin.
    shader.vertexShader = `varying vec3 vVat;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vVat = position;`);
    shader.fragmentShader = `varying vec3 vVat;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 vatIn = step(vec3(${x0}, ${y0}, ${z0}), vVat) * step(vVat, vec3(${x1}, ${y1}, ${z1}));
      float vat = vatIn.x * vatIn.y * vatIn.z * ${vat.mask};
      float vatH = (vVat.y - ${y0}) / ${(y1 - y0).toFixed(2)};
      vec2 vatQ = vec2(atan(vVat.z - ${((z0 + z1) / 2).toFixed(3)}, vVat.x - ${((x0 + x1) / 2).toFixed(3)}) * 3.0, vatH * 9.0 - veinTime * 1.8);
      float vatBubble = (1.0 - smoothstep(0.15, 0.3, length(fract(vatQ) - 0.5))) * step(0.6, lifeHash(vec3(floor(vatQ), 3.0)));
      float vatShimmer = pow(0.5 + 0.5 * sin(veinTime * 3.0 - vatH * 14.0), 3.0);
      float vatBreath = 0.5 + 0.5 * sin(veinTime * 1.3);
      ${vat.flow ? `// Molten patterns: two layers of noise drifting up and across, the first warped by slow swirls.
      vec3 vatP = vVat * 6.0;
      vec3 vatSwirl = vec3(sin(veinTime * 0.31 + vatP.y * 0.9), 0.0, cos(veinTime * 0.27 + vatP.x * 0.9)) * 0.8;
      float vatFlow = 0.65 * vatNoise(vatP + vatSwirl + vec3(0.0, -veinTime * 0.35, 0.0)) + 0.35 * vatNoise(vatP * 2.1 + vec3(veinTime * 0.2, -veinTime * 0.55, veinTime * 0.1));
      float vatHot = smoothstep(0.35, 0.75, vatFlow);
      vatShimmer = vatHot;
      totalEmissiveRadiance += ${vat.light} * vat * (0.08 + 1.0 * vatHot) * (0.8 + 0.2 * sin(veinTime * 0.7)) * ${vat.gain.toFixed(2)};`
      : `totalEmissiveRadiance += ${vat.light} * vat * min((0.15 + 0.2 * vatBreath + 0.35 * vatShimmer + 0.6 * vatBubble) * ${vat.gain.toFixed(2)}, ${(0.9 * Math.min(vat.gain, 1.8)).toFixed(2)});`}
      diffuseColor.rgb *= 1.0 - ${vat.dim.toFixed(2)} * vat * (1.0 - vatShimmer);`);
    shader.fragmentShader = `${NOISE_GLSL}\n${shader.fragmentShader}`;
  };
  const key = m.customProgramCacheKey.bind(m);
  // Its box in the key: the vats' shaders differ by it, and a shared program drew every vat in the first one's box.
  m.customProgramCacheKey = () => `vat-${vat.box.min.join()}-${key()}`;
}

/**
 * The lamps of the Intelligence centrale's server racks blinking behind its glass (753, the user 31/12: « voir les baies
 * de serveur clignoter légèrement derrière la vitre »). Its glow map's alpha holds when each string of lamps blinks (1:
 * never; sources-3d/z-centrale-753/cuire.py): every string dims softly at its own pace, two buildings never together.
 */
const RACKS = new Set(['intelligence', 'supreme']);
function rackBlink(m: MeshStandardMaterial): void {
  if (!m.emissiveMap || m.userData.racks) return; // the model's mesh comes in parts, each wearing the skin
  m.userData.racks = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying float vRack;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRack = fract(sin(dot(floor(modelMatrix[3].xz), vec2(12.9898, 78.233))) * 43758.5453);`);
    shader.fragmentShader = `varying float vRack;\nuniform float veinTime;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_EMISSIVEMAP // (some copies of the skin wear no glow map)
      vec4 rack = texture2D(emissiveMap, vEmissiveMapUv);
      float rackLamp = smoothstep(0.01, 0.08, max(rack.r, max(rack.g, rack.b)) - min(rack.r, min(rack.g, rack.b))) * step(rack.a, 0.95);
      float rackBeat = 0.5 + 0.5 * sin(6.2832 * (veinTime * (0.35 + 0.75 * fract(rack.a * 7.31)) + rack.a * 13.7 + vRack));
      float rackDim = 1.0 - rackLamp * 0.85 * smoothstep(0.55, 0.8, rackBeat);
      totalEmissiveRadiance *= rackDim * (1.0 + 0.6 * rackLamp);
      diffuseColor.rgb *= rackDim;
      #endif`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float rackDark = (0.1 + 0.9 * smoothstep(0.0, 0.012, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))) // less sheen on the gallery's painted dark,
        * (1.0 - smoothstep(0.03, 0.1, totalEmissiveRadiance.g)); // none on what shines: it greyed the column's cyan
      reflectedLight.directSpecular *= rackDark;
      reflectedLight.indirectSpecular *= rackDark;`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `racks-${key()}`;
  drawnNearer(m);
}

/**
 * Drawn 0.15 tile nearer the camera: a base's mark on the ground (basemarks.ts) showed through the floor of the
 * Intelligence centrale's gallery. A polygonOffset pulled hidden steep faces through. On every part, its glass as well.
 */
function drawnNearer(m: Material): void {
  if (m.userData.nearer) return;
  m.userData.nearer = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      gl_Position.z += projectionMatrix[2][2] * 0.15;`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `nearer-${key()}`;
}

/** Sparks or vapour rising over a vat, from the top of its box as placed in the model (the mesh's own transform). */
function vatMotes(scene: Object3D, vat: Vat): void {
  if (!vat.n) return;
  let mesh: Mesh | undefined;
  scene.traverse((o) => o instanceof Mesh && o.material.name === 'meshy' && (mesh ??= o));
  if (!mesh) return;
  scene.updateMatrixWorld(true);
  const box = new Box3(new Vector3(...vat.box.min), new Vector3(...vat.box.max)).applyMatrix4(mesh.matrixWorld);
  const c = box.getCenter(new Vector3());
  scene.add(risingMotes(new Vector3(c.x, box.max.y, c.z), box.getSize(new Vector3()).x * 0.35, 0.7, vat.n, vat.size, vat.speed, vat.motes));
}

/**
 * The light under the Grand Conseil's dome (Fable's model: materials of its own), the Conseil's family of motion
 * (DOME_GLSL) on each part: bands and a ring climbing the light column, the floor rings pulsing outward one after the
 * other, a ring rising and three lobes turning in the glass, the door's band only breathing. Each part's own emission
 * is scaled (capped at 1.4 of Fable's), so nothing washes out. h and the angle are taken from each part's own box.
 */
type DomePart = 'door' | 'column' | 'rings' | 'glass';
function domeLight(m: MeshStandardMaterial, part: DomePart, box: Box3): void {
  const c = box.getCenter(new Vector3()), s = box.getSize(new Vector3()), r = Math.max(s.x, s.z) / 2 || 1;
  const f = (x: number) => x.toFixed(4);
  const glsl: Record<DomePart, string> = {
    door: 'totalEmissiveRadiance *= 0.5 + 0.5 * dlBreath(veinTime);',
    column: 'totalEmissiveRadiance *= min(0.3 + 0.25 * dlBreath(veinTime) + 0.6 * dlRing(vDl.y, veinTime) + 0.9 * dlRise(vDl.y, veinTime), 1.4);',
    rings: 'totalEmissiveRadiance *= 0.25 + 0.2 * dlBreath(veinTime) + 1.0 * pow(0.5 + 0.5 * sin(veinTime * 3.0 - length(vDl.xz) * 9.0), 4.0);',
    glass: `totalEmissiveRadiance *= 0.6 + 0.6 * dlBreath(veinTime);
      totalEmissiveRadiance += vec3(0.25, 0.95, 1.0) * 0.45 * (dlRing(vDl.y, veinTime) + 0.6 * dlSweep(atan(vDl.z, vDl.x), veinTime));`,
  };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying vec3 vDl;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vDl = vec3((position.x - ${f(c.x)}) / ${f(r)}, (position.y - ${f(box.min.y)}) / ${f(s.y || 1)}, (position.z - ${f(c.z)}) / ${f(r)});`);
    shader.fragmentShader = `varying vec3 vDl;\nuniform float veinTime;\n${DOME_GLSL}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${glsl[part]}`);
  };
  m.customProgramCacheKey = () => `dome-${part}`;
}

/** The Human buildings' lift of saturation and light (teamSkin's `vivid`) and their rim, without the team colour. */
function humanSkin(m: MeshStandardMaterial): void {
  if (m.userData.human) return;
  m.userData.human = true;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = min(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 1.35) * 1.3 + 0.01, 1.0);`);
  };
  m.customProgramCacheKey = () => 'human-skin';
  rimLight(m, 0.22);
}

/** How much of its painted colour the Observatoire's dome keeps under the game's light, to read as its validated picture
 * (measured on the dome, game against Blender: sources-3d humains-observatoire-727/teinte.py). */
const DOME_COLOUR: [keep: number, gain: number] = [0.68, 0.8];
/** A painted piece whose colour is held back to `keep` of itself, towards its own grey, and dimmed to `gain`: no lift, no rim. */
function paintedSkin(m: MeshStandardMaterial, [keep, gain]: [number, number]): void {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, ${keep.toFixed(3)}) * ${gain.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `painted-${keep}-${gain}`;
}

/**
 * The Grand Conseil's dome dressed (the user: its bare cyan tube): its parts animated (domeLight; the column and the
 * rings get their own copies of the cyan they share with the door), a soft sheath of light round the column with the
 * column's bands, and motes rising round it under the glass. The added light is see-through to clicks and casts no shadow.
 */
function grandDome(scene: Object3D): void {
  scene.updateMatrixWorld(true);
  const part = (name: string) => scene.getObjectByName(name) as Mesh | undefined;
  const local = (o: Mesh) => (o.geometry.computeBoundingBox(), o.geometry.boundingBox!);
  const column = part('fx_cyan_colonne'), rings = part('fx_cyan_anneaux'), glass = part('fx_verre'), door = part('fx_cyan_porte');
  if (!column || !rings || !glass) return;
  // Its roof is on a material of its own (`ardoise`): the Humans' skin, as the Conseil's slate on `meshy` gets it from
  // teamSkin (the same lift of saturation and light, the buildings' rim), so the two roofs read alike in game (the user:
  // the Grand Conseil's was a dull dark grey-green beside the Conseil's blue-grey). Not the team colour: the slate stays slate.
  scene.traverse((o) => o instanceof Mesh && o.material.name === 'ardoise' && humanSkin(o.material as MeshStandardMaterial));
  // Its glass casts no shadow: three casts a see-through material's as solid, and the dome's darkened the whole roof.
  glass.userData.noShadow = true;
  for (const [o, kind] of [[column, 'column'], [rings, 'rings']] as const) {
    o.material = (o.material as MeshStandardMaterial).clone();
    domeLight(o.material as MeshStandardMaterial, kind, local(o));
  }
  domeLight(glass.material as MeshStandardMaterial, 'glass', local(glass));
  if (door) domeLight(door.material as MeshStandardMaterial, 'door', local(door));
  const col = new Box3().setFromObject(column), floor = new Box3().setFromObject(rings), dome = new Box3().setFromObject(glass);
  const c = col.getCenter(new Vector3()), cs = col.getSize(new Vector3()), domeR = dome.getSize(new Vector3()).x / 2;
  const sheath = new Mesh(
    new CylinderGeometry(Math.max(cs.x, cs.z) * 1.4, Math.max(cs.x, cs.z) * 1.4, cs.y, 20, 1, true).translate(c.x, c.y, c.z),
    new ShaderMaterial({
      uniforms: { veinTime },
      vertexShader: `varying float vEdge;
        varying float vH;
        void main() {
          vH = uv.y;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vEdge = abs(dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - world.xyz)));
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `uniform float veinTime;
        varying float vEdge;
        varying float vH;
        ${DOME_GLSL}
        void main() {
          // Thickest along the tube, fading at its ends; the column's bands running up it.
          float a = pow(vEdge, 1.5) * smoothstep(0.0, 0.15, vH) * smoothstep(1.0, 0.85, vH) * (0.25 + 0.15 * dlBreath(veinTime) + 0.6 * dlRise(vH, veinTime));
          gl_FragColor = vec4(vec3(0.3, 1.0, 1.0), a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  // Motes: small glows climbing round the column and drawn in toward it as they rise, fading in and out.
  const motes = risingMotes(new Vector3(c.x, floor.max.y + 0.05, c.z), domeR * 0.7, dome.max.y - floor.max.y - 0.4, 18, 0.055, 0.1, 'vec3(0.55, 1.0, 1.0)');
  sheath.userData.noPick = true;
  sheath.userData.noShadow = true;
  for (const o of [sheath, motes]) {
    o.renderOrder = 2; // after the glass (0.86 opaque, it hid them): light seen through it
    scene.add(o);
  }
}

/**
 * The light of Fable's Blender Isdaris buildings, by material: cyan lines (`*_lueur`) breathing as the veins do, held to
 * a strength the bloom haloes without whitening; halos (`*_halo`, a disc or square under a floating part) a faint cyan
 * glow fading from the middle; the Portail's veil of lightning and its spires' glass (`voile`, `verre`) rippling, and a
 * blue light hung under its lintel. The marble wears Fable's veined texture A, toned down from pure white, and gets the buildings' faint rim. Their blue bands are `team` (model()); `float_*` levitate (life.ts floaters).
 */
let marbleMap: Texture | undefined;
function marble(): Texture {
  const t = new TextureLoader().load(`${import.meta.env.BASE_URL}models/marbre-isdaris.jpg`);
  t.flipY = false;
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** The buildings' marble (point 483, the user 24/12: « OK pour niveau 2 »); the units keep Fable's 0.58. */
const PALE = 1.0;
/** Holds the faces in full sun under the bloom's threshold (0.9), softly from 0.55 to 0.85: at PALE they burnt on the ice. */
function sunCap(m: MeshStandardMaterial): void {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}sunCap`;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float l = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
        if (l > 0.55) gl_FragColor.rgb *= (0.55 + 0.3 * (1.0 - exp(-(l - 0.55) / 0.3))) / l; }`);
  };
}

/**
 * Point 426 (Discord 21/12: « Texture grise des socles d'extension Isdaris à améliorer »): the extensions' socles, their
 * empty places and links (gridMarble) were a flat grey. The user, 21/12: « Il faut la même texture de marbre que le reste
 * du bâtiment »: the buildings' marble exactly as fableLights sets it (its shared map, given in loadModels, PALE, matte, rim).
 */
gridMarble.color.setScalar(PALE);
gridMarble.roughness = 0.85;
sunCap(gridMarble);
rimLight(gridMarble, 0.22);

/**
 * The Porte d'Asgaard's ring opening on another world (the user, 03/12: as fine as the building, no wide bands or flat
 * blue; then « trop 2D »: a tunnel). Fine streams of light, stars between them (public/textures/vortex-flux.jpg: an
 * OpenAI image made seamless), read round the ring's centre so they spiral slowly in towards it while the whole turns.
 * Behind that surface, seen with the parallax of the eye's ray: a tunnel narrowing away (a cone, its walls the same
 * streams flowing deeper, darker), two veils of filaments floating in it, and at its far end the breathing heart; a
 * bright rim on the ring's inner edge. In the ring's plane, as measured on its Rodin model (asgaard-meshy.glb: the
 * opening 1.9 wide, 2.7 high, its centre 2.2 up). Shader effects, all of them: hidden while it is built and in the fog.
 */
const PORTAL = { x: 0.03, y: 2.2, rx: 0.95, ry: 1.36 };
/** The vortex's heart breathing, shared by the light it spills (halo, marble, ground). */
const BREATH_GLSL = 'float breath(float t) { return 0.5 + 0.5 * sin(t * 1.6); }';
/**
 * Whether the Porte drawing an effect stands built: a Dieux building warps in squashed (its model's scale.y growing to
 * 1), and its effects wait for it. Set before each of their draws (Fx), so one value serves every Porte.
 */
const BUILT = { value: 1 };
class Fx extends Mesh {
  override onBeforeRender(_r: unknown, _s: unknown, _c: unknown, _g: unknown, material: Material): void {
    let k = 1;
    for (let o = this.parent; o; o = o.parent) k *= o.scale.y / o.scale.x;
    BUILT.value = Math.abs(k - 1) < 1e-3 ? 1 : 0;
    (material as ShaderMaterial).uniformsNeedUpdate = true;
  }
}
let vortex: ShaderMaterial | undefined;
let fluxMap: Texture | undefined;
function vortexFlux(): Texture {
  if (fluxMap) return fluxMap;
  fluxMap = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/vortex-flux.jpg`);
  fluxMap.colorSpace = SRGBColorSpace;
  fluxMap.wrapS = fluxMap.wrapT = RepeatWrapping;
  fluxMap.anisotropy = 8;
  return fluxMap;
}
function vortexMaterial(): ShaderMaterial {
  if (vortex) return vortex;
  const flux = vortexFlux();
  vortex = new ShaderMaterial({
    uniforms: { veinTime, flux: { value: flux }, built: BUILT },
    transparent: true,
    // Its depth written: else the see-through things drawn after it (the ground's patches, rocks' dust) showed through.
    depthWrite: true,
    side: DoubleSide,
    toneMapped: false,
    // The eye's ray in the disc's own frame (the unit circle, z its depth): linear over the disc, so exact per pixel.
    vertexShader: `uniform float built;
      varying vec2 vUv;
      varying vec3 vRay;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vRay = inverse(mat3(modelMatrix)) * (w.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * w * built;
      }`,
    fragmentShader: `uniform float veinTime;
      uniform sampler2D flux;
      varying vec2 vUv;
      varying vec3 vRay;
      ${BREATH_GLSL}
      const float NARROW = 0.35; // the tunnel's radius lost per unit of depth
      const float FAR = 1.6;    // its far end
      // Sampled with the gradients of a seamless angle, so the atan's jump leaves no line.
      vec3 flow(vec2 uv, vec2 alt, bool front) {
        vec2 g = front ? uv : alt;
        return textureGrad(flux, uv, dFdx(g), dFdy(g)).rgb;
      }
      vec3 swirl(vec2 p, float turns, float twist, float spin, float sink) {
        float k = log(max(length(p), 1e-3));
        float a = atan(p.y, p.x), ra = atan(-p.y, -p.x);
        vec2 uv = vec2(a * turns / 6.2831853 + twist * k + spin, -k * 0.4 + sink);
        return flow(uv, vec2(ra * turns / 6.2831853 + twist * k, uv.y), abs(a) < 2.0);
      }
      float lum(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float t = veinTime;
        // One unit deeper moves the ray by d across the disc (bounded: at a grazing look the walls fill it anyway).
        vec2 d = vRay.xy / max(abs(vRay.z), 0.05) * 0.45;
        d *= min(1.0, 3.0 / max(length(d), 1e-3));
        // Where the ray meets the tunnel's wall, |p + d z| = 1 - NARROW z: the first root past the surface.
        float A = dot(d, d) - NARROW * NARROW, B = 2.0 * (dot(p, d) + NARROW), C = dot(p, p) - 1.0;
        float D = B * B - 4.0 * A * C;
        float z = abs(A) < 1e-4 ? -C / B : (-B + sqrt(max(D, 0.0))) / (2.0 * A);
        if (D < 0.0 || z < 0.0) z = 1e3;
        // The wall: the streams running round it and down it, darker and bluer the deeper.
        float zw = min(z, FAR);
        vec2 q = p + d * zw;
        float qa = atan(q.y, q.x), qr = atan(-q.y, -q.x);
        vec2 wuv = vec2(qa * 3.0 / 6.2831853 + zw * 0.3 + t * 0.02, zw * 0.55 - t * 0.12);
        vec3 wall = flow(wuv, vec2(qr * 3.0 / 6.2831853 + zw * 0.3, wuv.y), abs(qa) < 2.0);
        wall = (vec3(0.01, 0.03, 0.14) + wall * vec3(0.55, 0.78, 1.1) * 1.7) * exp(-zw * 1.5);
        // The far end, past the walls: its own slow swirl round the heart, which breathes.
        vec2 e = (p + d * FAR) / (1.0 - NARROW * FAR);
        float er = length(e);
        vec3 end = swirl(e, 2.0, 1.4, -t * 0.03, t * 0.08) * vec3(0.5, 0.7, 1.0) * 0.6;
        end += vec3(0.75, 0.88, 1.0) * exp(-er * 3.5) * (0.8 + 0.6 * breath(t));
        vec3 c = mix(end, wall, smoothstep(FAR + 0.05, FAR - 0.35, z));
        // Two veils of filaments floating in it, nearer and brighter, see-through between their threads.
        for (int i = 0; i < 2; i++) {
          float zi = i == 0 ? 1.05 : 0.45;
          vec2 qi = (p + d * zi) / (1.0 - NARROW * zi);
          vec3 v = swirl(qi, 3.0, 1.6 + float(i) * 0.5, (i == 0 ? 0.03 : -0.05) * t, t * (0.07 + float(i) * 0.04) + float(i) * 0.37);
          float a = smoothstep(0.25, 0.75, lum(v)) * step(zi, z) * smoothstep(1.0, 0.85, length(qi));
          c = mix(c, v * 1.3 * exp(-zi * 0.5), a * 0.8);
        }
        // The surface: the two streams over it all, the gaps between their threads opening on the tunnel.
        vec3 s = swirl(p, 2.0, 1.1, t * 0.025, t * 0.06);
        vec3 f = swirl(p, 3.0, 1.6, -t * 0.04, t * 0.11);
        s = s * 0.75 + f * f * 1.1;
        c = mix(c, s, smoothstep(0.25, 0.7, lum(s)) * 0.7 * smoothstep(0.15, 0.6, r));
        c += vec3(0.75, 0.88, 1.0) * exp(-r * 7.0) * 0.2 * breath(t);
        // The inner edge of the ring: a bright thin rim, shimmering with the streams.
        float rim = smoothstep(0.86, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
        c += vec3(0.7, 0.86, 1.0) * rim * (0.6 + 1.4 * lum(f)) + vec3(1.0, 0.85, 0.5) * pow(rim, 3.0) * 0.25;
        gl_FragColor = vec4(c, smoothstep(1.0, 0.97, r));
      }`,
  });
  return vortex;
}

/**
 * The light the vortex spills, as one function: from the nearest point of its opening, facing it, falling off with
 * the distance, breathing with its heart. In the Porte's own frame (the glb's scene).
 */
const SPILL_GLSL = `${BREATH_GLSL}
  vec3 spill(vec3 at, vec3 n, float t) {
    vec2 o = (at.xy - vec2(${PORTAL.x}, ${PORTAL.y})) / vec2(${PORTAL.rx * 0.95}, ${PORTAL.ry * 0.95});
    o /= max(1.0, length(o));
    vec3 l = vec3(${PORTAL.x}, ${PORTAL.y}, 0.0) + vec3(o * vec2(${PORTAL.rx * 0.95}, ${PORTAL.ry * 0.95}), 0.0) - at;
    float dist = length(l);
    float facing = max(dot(n, l / max(dist, 1e-3)), 0.0);
    return vec3(0.3, 0.58, 1.0) * facing * exp(-dist * 0.9) * (0.6 + 0.4 * breath(t));
  }`;

/** An additive shader effect: no shadow, no click, no ambient occlusion. */
function spillMesh(geometry: BufferGeometry, material: ShaderMaterial, name: string): Mesh {
  const m = new Fx(geometry, material);
  m.name = name;
  m.castShadow = m.receiveShadow = false;
  m.userData.noAo = true;
  m.userData.noPick = true; // kept by its clones, unlike a raycast of its own
  return m;
}
const additive = (vertexShader: string, fragmentShader: string, extra: Record<string, { value: unknown }> = {}) => new ShaderMaterial({
  uniforms: { veinTime, built: BUILT, ...extra },
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
  vertexShader,
  fragmentShader,
});

/**
 * Its light past the opening (the user, 03/12): a soft halo beyond the ring's edge (on either face), a blue sheen on
 * the marble round it (the model drawn again over itself, adding only that light), a pool of light on the ground under
 * and before it breathing with the heart, and sparks drifting out of it towards the front then going out.
 */
function portalSpill(scene: Object3D): void {
  let body: Mesh | undefined;
  scene.traverse((o) => o instanceof Mesh && o.material.name === 'meshy' && (body ??= o));
  body?.updateMatrix();
  // The halo: in the ring's plane, just off both faces, from the opening's edge outwards.
  const halo = additive(`uniform float built;
    varying vec2 vP;
    void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0) * built; }`, `uniform float veinTime;
    varying vec2 vP;
    ${BREATH_GLSL}
    void main() {
      float r = length(vP);
      // From the ring's outer edge (about 1.4 opening radii) outwards: over the ring itself it washed its bronze out.
      float glow = smoothstep(1.2, 1.42, r) * exp(-max(r - 1.42, 0.0) * 4.5) * smoothstep(1.95, 1.6, r);
      gl_FragColor = vec4(vec3(0.3, 0.58, 1.0) * glow * (0.3 + 0.22 * breath(veinTime)), 1.0);
    }`);
  halo.side = DoubleSide;
  for (const z of [-0.32, 0.32]) {
    const h = spillMesh(new RingGeometry(1.2, 1.95, 64), halo, 'fx_vortex_halo');
    h.scale.set(PORTAL.rx, PORTAL.ry, 1);
    h.position.set(PORTAL.x, PORTAL.y, z);
    scene.add(h);
  }
  // The sheen: the same geometry, drawn again where it already is, its light only.
  if (body) {
    const sheen = additive(`uniform mat4 node;
      uniform float built;
      varying vec3 vAt;
      varying vec3 vN;
      void main() {
        vAt = (node * vec4(position, 1.0)).xyz;
        vN = normalize(mat3(node) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0) * built;
      }`, `uniform float veinTime;
      varying vec3 vAt;
      varying vec3 vN;
      ${SPILL_GLSL}
      void main() { gl_FragColor = vec4(spill(vAt, normalize(vN), veinTime) * 0.6, 1.0); }`, { node: { value: body.matrix.clone() } });
    sheen.depthFunc = LessEqualDepth;
    sheen.polygonOffset = true;
    sheen.polygonOffsetFactor = sheen.polygonOffsetUnits = -1;
    body.add(spillMesh(body.geometry, sheen, 'fx_vortex_sheen'));
  }
  // The pool on the ground: under the opening and out before it, softer towards its edges.
  const pool = additive(`uniform float built;
    varying vec2 vG;
    void main() { vG = vec2(position.x, 1.0 - position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0) * built; }`, `uniform float veinTime;
    varying vec2 vG;
    ${BREATH_GLSL}
    void main() {
      // Most of it out before the steps, round x across and z out from the ring (the Porte's frame).
      vec2 o = vec2(vG.x / 2.0, (vG.y - 1.1) / 2.3);
      gl_FragColor = vec4(vec3(0.25, 0.5, 1.0) * exp(-dot(o, o) * 2.2) * (0.22 + 0.2 * breath(veinTime)), 1.0);
    }`);
  const ground = spillMesh(new PlaneGeometry(5, 6), pool, 'fx_vortex_pool');
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(PORTAL.x, 0.03, 1);
  scene.add(ground);
  scene.add(portalSparks());
}

/** Sparks drifting out of the vortex towards the front, fading in then out: one mesh of quads, moved in its shader. */
function portalSparks(): Mesh {
  const n = 36;
  const corner = new Float32Array(n * 4 * 3), seed = new Float32Array(n * 4 * 4), index: number[] = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const k = [rnd(), rnd(), rnd(), rnd()];
    for (let j = 0; j < 4; j++) {
      corner.set([j & 1 ? 1 : -1, j & 2 ? 1 : -1, 0], (i * 4 + j) * 3);
      seed.set(k, (i * 4 + j) * 4);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(corner, 3));
  g.setAttribute('seed', new BufferAttribute(seed, 4));
  g.setIndex(index);
  g.boundingSphere = new Sphere(new Vector3(PORTAL.x, PORTAL.y, 1), 3);
  const m = additive(`uniform float veinTime;
    uniform float built;
    attribute vec4 seed;
    varying vec2 vC;
    varying float vA;
    void main() {
      float k = fract(veinTime * (0.1 + 0.08 * seed.x) + seed.w * 7.0);
      float a = seed.y * 6.2831853, r = sqrt(seed.z) * 0.8;
      vec2 from = vec2(cos(a), sin(a)) * r;
      vec3 at = vec3(vec2(${PORTAL.x}, ${PORTAL.y}) + from * vec2(${PORTAL.rx}, ${PORTAL.ry}) * (1.0 + 0.5 * k), 0.0);
      at.z = k * (1.3 + 1.2 * seed.x);
      at.y += sin(k * 5.0 + seed.w * 6.0) * 0.12 + k * 0.25 * (seed.z - 0.4);
      vA = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.45, 1.0, k));
      vC = position.xy;
      vec4 mv = modelViewMatrix * vec4(at, 1.0);
      mv.xy += position.xy * (0.025 + 0.025 * seed.y);
      gl_Position = projectionMatrix * mv * built;
    }`, `varying vec2 vC;
    varying float vA;
    void main() {
      float d = 1.0 - smoothstep(0.0, 1.0, length(vC));
      gl_FragColor = vec4(mix(vec3(0.3, 0.6, 1.0), vec3(0.9, 0.97, 1.0), d * d) * d * d * vA * 1.6, 1.0);
    }`);
  return spillMesh(g, m, 'fx_vortex_sparks');
}

function portalVortex(scene: Object3D): void {
  const disc = new Fx(new CircleGeometry(1, 96), vortexMaterial());
  disc.name = 'fx_vortex';
  disc.scale.set(PORTAL.rx, PORTAL.ry, 1);
  disc.position.set(PORTAL.x, PORTAL.y, 0);
  disc.castShadow = disc.receiveShadow = false;
  disc.userData.noAo = true;
  scene.add(disc);
  portalSpill(scene);
}

/**
 * The Extracteur's crystal alive (the user, 04/12: « une animation du crystal en jeu, avec halo »): its cyan breathing
 * slowly (the model drawn again over itself, adding light only where its texture is the crystal's cyan) and a soft
 * cyan halo round it, a card facing the eye. No light of its own: two cheap draws, hidden while it is built (Fx), gone
 * with the building. In the frame of its model (puitsdivin-meshy.glb: the geode 0.34 to 2.47 up, about 0.9 wide).
 */
const GEODE: Record<string, { x: number; y: number; z: number; r: number; near?: number }> = {
  puitsdivin: { x: 0, y: 1.4, z: 0, r: 1.5 },
  // the Antre's cave mouth, its back wall the texture's cyan (antre-meshy.glb: about 0.1 to 0.56 up, 0.3 in from the
  // middle towards the entrance), so it still glows at night (the user, 05/12)
  // its halo at the foot of the mouth, behind the cloth hung there (687): in front, its cyan washed the player's colour out
  antre: { x: 0, y: 0.25, z: 0.85, r: 0.8, near: 0 },
};
const GEODE_BREATH = 'float breath(float t) { return 0.5 + 0.5 * sin(t * 1.3); }';
const geodeHalos = new Map<number, ShaderMaterial>();
function geodeGlow(scene: Object3D, at: (typeof GEODE)[string]): void {
  let body: Mesh | undefined;
  scene.traverse((o) => o instanceof Mesh && o.material.name === 'meshy' && (body ??= o));
  const map = (body?.material as MeshStandardMaterial | undefined)?.map;
  if (!body || !map) return;
  const pulse = additive(`uniform float built;
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0) * built; }`, `uniform float veinTime;
    uniform sampler2D map;
    varying vec2 vUv;
    ${GEODE_BREATH}
    void main() {
      vec3 c = texture2D(map, vUv).rgb;
      // The crystal's cyan only: its green and blue well over its red (the marble, gold and banner stay as they are).
      float cyan = smoothstep(0.06, 0.2, min(c.g, c.b) - c.r);
      gl_FragColor = vec4(c * vec3(0.45, 0.95, 1.0) * cyan * (0.08 + 0.55 * breath(veinTime)), 1.0);
    }`, { map: { value: map } });
  pulse.depthFunc = LessEqualDepth;
  pulse.polygonOffset = true;
  pulse.polygonOffsetFactor = pulse.polygonOffsetUnits = -1;
  body.add(spillMesh(body.geometry, pulse, 'fx_geode_pulse'));
  const geodeHalo = geodeHalos.get(at.r) ?? additive(`uniform float built;
    varying vec2 vP;
    void main() {
      vP = position.xy;
      // A card facing the eye, round the geode's middle.
      vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      c.z += ${(at.near ?? 0.9).toFixed(2)}; // a little towards the eye: behind the talons it hid
      gl_Position = projectionMatrix * (c + vec4(position.xy * ${at.r.toFixed(2)}, 0.0, 0.0)) * built;
    }`, `uniform float veinTime;
    varying vec2 vP;
    ${GEODE_BREATH}
    void main() {
      float r = length(vP);
      float glow = exp(-r * r * 4.5) * smoothstep(1.0, 0.7, r);
      gl_FragColor = vec4(vec3(0.3, 0.85, 1.0) * glow * (0.14 + 0.3 * breath(veinTime)), 1.0);
    }`);
  geodeHalos.set(at.r, geodeHalo);
  const halo = spillMesh(new PlaneGeometry(2, 2), geodeHalo, 'fx_geode_halo');
  halo.position.set(at.x, at.y, at.z);
  halo.frustumCulled = false;
  scene.add(halo);
}

/** `building`: its marble at the buildings' own brightness (PALE), not the units'. */
export function fableLights(scene: Object3D, building = false): void {
  const halos = new Map<Material, ShaderMaterial>();
  const basins = new Map<Material, MeshStandardMaterial>();
  const basin = (m: MeshStandardMaterial) => {
    const c = m.clone();
    c.color.setRGB(0.03, 0.16, 0.38); // a deep pool, not a lit white plate under the sun
    c.emissive.setRGB(0.04, 0.42, 0.95);
    c.emissiveIntensity = 0.22;
    veinGlow(c);
    return c;
  };
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    if (o.name === 'fx_cuve' && !m.userData.boil) { // the Réserve psy's vat (not the Concentrateur's fx_cuve_*: unitfx gridFx)
      m.userData.boil = true;
      boil(m);
    } else if (m.name === 'deflecteur_voile' && !m.userData.veil) {
      // The Déflecteur's veils glow as on its board, not as Blender's near-clear glass; drawn after the marble behind them.
      m.userData.veil = true;
      m.emissiveIntensity = 2.2;
      m.depthWrite = false;
      m.transparent = true;
      o.userData.noShadow = true;
      smokeVeil(m);
    } else if (o.name.startsWith('fx_cyan_bassin')) {
      // The Réserve psy's basin on its crown: a wide disc facing the sky, at the lines' strength it bloomed into a white
      // cap and blanched the building (the user's remark, 0.9.182). A deeper, fainter cyan of its own.
      o.material = basins.get(m) ?? basins.set(m, basin(m)).get(m)!;
    } else if (m.name === 'reserve_verre' && !m.userData.dim) {
      m.userData.dim = true;
      m.emissiveIntensity = 0.45; // its pale blue-white light added to the vat's under the bloom
    } else if ((m.name === 'marbre' || m.name === 'marbre_peint' || m.name === 'behemoth_marbre') && !m.userData.dim) {
      // Pure white marble flared in the bloom, past the other Isdaris buildings (the user's remark, 0.9.173).
      m.userData.dim = true;
      // Fable's marble A, toned down to 0.58, chosen by the user from the in-game board (0.9.183). One shared jpg: packed
      // in each glb, compress.sh shrank its marble to a 3 KB webp that wiped out the veins.
      // `marbre_peint`: its own picture, painted on the building (sources-3d/isdaris-obelisque-605).
      if (m.name === 'marbre_peint') m.map!.anisotropy = 4;
      else m.map = marbleMap ??= marble();
      m.color.setScalar(building ? PALE : 0.58);
      m.needsUpdate = true;
      // Matte as the Meshy buildings (0.8): at Blender's 0.42 the sun's glint on the terraces and stairs, swollen by the
      // bloom, whitened the Obélisque's whole foot (the user's captures, 0.9.174).
      m.roughness = 0.85;
      // The Béhémoth's hull reads almost plain, as on its board (the user 07/12: « atténuer l'effet marbré »): its veins
      // kept at a fifth of their contrast, faded into the marble's mean tone.
      if (m.name === 'behemoth_marbre') {
        m.customProgramCacheKey = () => 'behemoth_marbre';
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(diffuse * 0.9, diffuseColor.rgb, 0.2);');
        };
      }
      if (building) sunCap(m);
      rimLight(m, 0.22);
    } else if (m.name === 'portail_lisere') {
      // The Portail's cyan edges, as the empty platforms' beside them (gridLine, its halo halved, point 426): at the
      // file's own glow the bloom turned them white, not the cyan of their board (backlog 459).
      o.material = gridLine;
    } else if (m.name === 'portailc_faisceau' && !m.userData.beam) {
      // The beam under the Portail's floating Miniportail: see-through light, no shadow.
      m.userData.beam = true;
      m.depthWrite = false;
      m.emissiveIntensity = 1.4;
      o.userData.noShadow = true;
      o.userData.noPick = true;
    } else if (m.name === 'porte_faille' && !m.userData.swirl) {
      // The Porte temporelle's eye (point 415, the user 21/12: « l'animation de l'oeil du portail »): its vortex turns
      // slowly about its middle, the core breathing. Then « une fausse impression de profondeur comme on a fait avec la
      // porte d'Asgard »: the vortex's dark gaps open on a tunnel narrowing away behind the almond, as the Asgaard's
      // (vortexMaterial), its far end the same vortex smaller, turning the other way. The eye's ray in the almond's
      // terms comes from the face's own derivatives (both faces, any turn of the model). The almond spans uv 0.5 ± 0.317
      // across and 0.5 ± 0.423 up (tools/blender/isdaris/portetemporelle.py: 0.95 by 2.2, uv = 0.5 + x / 1.5, z / 2.6).
      m.userData.swirl = true;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.veinTime = veinTime;
        shader.uniforms.porteFlux = { value: vortexFlux() };
        shader.fragmentShader = `uniform float veinTime;\nuniform sampler2D porteFlux;\n${shader.fragmentShader}`.replace(
          '#include <emissivemap_fragment>',
          `{
            float t = veinTime;
            vec2 uv = vEmissiveMapUv;
            vec3 at = -vViewPosition;
            vec3 q0 = dFdx(at), q1 = dFdy(at);
            vec2 s0 = dFdx(uv), s1 = dFdy(uv);
            vec3 N = cross(q0, q1);
            float det = dot(N, N);
            N = normalize(N);
            vec3 gu = (s0.x * cross(q1, N) + s1.x * cross(N, q0)) * inversesqrt(max(det, 1e-20));
            vec3 gv = (s0.y * cross(q1, N) + s1.y * cross(N, q0)) * inversesqrt(max(det, 1e-20));
            vec3 R = isOrthographic ? vec3(0.0, 0.0, -1.0) : normalize(at);
            // One unit deeper (the almond's half width) moves the ray by d across it, in its own units (1 at its rim).
            vec2 d = vec2(dot(gu, R) / max(length(gu), 1e-9), dot(gv, R) / max(length(gv), 1e-9) * 0.43) / max(abs(dot(N, R)), 0.08) * 0.45;
            d *= min(1.0, 3.0 / max(length(d), 1e-3));
            vec2 p = (uv - 0.5) * vec2(3.16, 2.36);
            const float NARROW = 0.3;
            const float FAR = 1.8;
            float A = dot(d, d) - NARROW * NARROW, B = 2.0 * (dot(p, d) + NARROW), C = dot(p, p) - 1.0;
            float D = B * B - 4.0 * A * C;
            float z = abs(A) < 1e-4 ? -C / B : (-B + sqrt(max(D, 0.0))) / (2.0 * A);
            if (D < 0.0 || z < 0.0) z = 1e3;
            float zw = min(z, FAR);
            vec2 q = p + d * zw;
            float qa = atan(q.y, q.x), qr = atan(-q.y, -q.x);
            vec2 wuv = vec2(qa * 3.0 / 6.2831853 + zw * 0.3 + t * 0.02, zw * 0.55 - t * 0.12);
            vec2 alt = vec2(qr * 3.0 / 6.2831853 + zw * 0.3, wuv.y);
            bool front = abs(qa) < 2.0;
            vec3 wall = textureGrad(porteFlux, wuv, dFdx(front ? wuv : alt), dFdy(front ? wuv : alt)).rgb;
            wall = (vec3(0.01, 0.03, 0.14) + wall * vec3(0.55, 0.78, 1.1) * 1.7) * exp(-zw * 1.2);
            vec2 e = (p + d * FAR) / (1.0 - NARROW * FAR);
            float ca = cos(t * 0.35), sa = sin(t * 0.35);
            vec3 end = texture2D(emissiveMap, 0.5 + mat2(ca, sa, -sa, ca) * e * 0.5).rgb * 0.7;
            end += vec3(0.75, 0.88, 1.0) * exp(-length(e) * 3.0) * (0.7 + 0.25 * sin(t * 1.6));
            vec3 deep = mix(end, wall, smoothstep(FAR + 0.05, FAR - 0.35, z));
            float c = cos(t * -0.5), sn = sin(t * -0.5);
            vec3 face = texture2D(emissiveMap, 0.5 + mat2(c, sn, -sn, c) * (uv - 0.5)).rgb;
            float lit = smoothstep(0.2, 0.55, dot(face, vec3(0.3, 0.5, 0.2)));
            totalEmissiveRadiance *= mix(deep, face, lit * 0.85) * (0.92 + 0.12 * sin(t * 1.6));
          }`,
        );
      };
      m.customProgramCacheKey = () => 'porte_faille';
    } else if (m.name.startsWith('pylone_pouls')) {
      // The Pylône sanglant's lines and the light between its shaft and its base: one slow beat for all of them (the
      // user, 28/12: « Ces lueurs rouges pulsent de manière synchrone, lentement »).
      o.userData.noShadow = true;
      if (m.userData.vein) return;
      m.userData.vein = true;
      m.depthWrite = false;
      Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      // The light tints what it falls on, the marble and its veins still read under it: picture x (1, 1-k, 1-k) + a little red.
      const light = m.name.startsWith('pylone_pouls_marbre');
      if (light) Object.assign(m, { blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.veinTime = veinTime;
        const beat = `float beat = 0.5 - 0.5 * cos(veinTime * 6.2831853 / ${BLOOD_BEAT.toFixed(1)});`;
        shader.fragmentShader = `uniform float veinTime;\n${shader.fragmentShader}`.replace(light ? '#include <dithering_fragment>' : '#include <color_fragment>', light ? `
          ${beat}
          float k = diffuseColor.a * beat;
          gl_FragColor = vec4(1.0, vec2(pow(1.0 - 0.86 * k, 2.0)), 0.3 * k);` : `#include <color_fragment>
          ${beat}
          diffuseColor.rgb = diffuseColor.rgb * (0.16 + 1.04 * beat);`);
      };
      m.customProgramCacheKey = () => (light ? 'pylone_lueur' : 'pylone_pouls');
    } else if (m.name.endsWith('_lueur') && !m.userData.vein) {
      m.userData.vein = true;
      // The Portail's was 4: it whitened the lintel. The new Portail's slit and rings, a deep blue, stay as bright as on
      // their board (the user's rule, 10/12: the 3D as its board).
      m.emissiveIntensity = Math.min(m.emissiveIntensity, m.name === 'portailc_lueur' ? 1.6 : m.name === 'fx_reacteur_lueur' ? 0.35 : m.name === 'transporteur_lueur' ? 0.5 : 1.1);
      // (the Transporteur's engines, wide glasses in full sun, were the whitest of it, then its hull's cyan lines: 548, the user 23/12, « éblouissante », « On baisse les deux »)
      // a deep blue, not the cyan the bloom whitens
      if (m.name === 'portailc_lueur') m.emissive.setRGB(0.02, 0.22, 1.0), m.color.setRGB(0.02, 0.2, 0.9);
      // the fading end of the Pylône sanglant's ray: over the power field's veil, as the opaque rest of it
      if (m.name === 'pylone_rayon_lueur') o.renderOrder = 2;
      veinGlow(m);
    } else if ((m as MeshPhysicalMaterial).transmission > 0) {
      clearStone(m as MeshPhysicalMaterial);
    } else if (m.name === 'orbe_halo' || m.name === 'behemoth_sol') {
      // The Orbe's pool of light on the ground under it (and the Béhémoth's, under its lens): laid a little higher, so the relief does not swallow it.
      // The Béhémoth's is added light, so its own shadow under it does not put it out (vigie 07/12).
      o.material = m.name === 'behemoth_sol' ? (behemothGround ??= Object.assign(groundGlow(), { blending: AdditiveBlending })) : (orbGround ??= groundGlow());
      o.position.y += 0.03 / (o.parent?.getWorldScale(new Vector3()).y ?? 1);
      o.userData.noPick = true;
      o.userData.noShadow = true;
    } else if (m.name === 'orbe_coeur' && !m.userData.ripple) {
      // The Orbe's plasma: its Voronoi cells drift round the sphere and ripple, like currents inside it.
      m.userData.ripple = true;
      ripple(m, 1.5, 0.02);
    } else if (/_halo(_arme|_porte)?$/.test(m.name)) {
      // Red under the Pylône sanglant (its halo is red in Blender), cyan elsewhere.
      // The Transporteur's, stronger and wider-spread: the diffuse glow under its belly as on its board (412, 22/12), seen
      // round the hull that hides its middle; laid over the ground rather than added (added, cyan on sand turned white).
      // Smaller and fainter since its hull grew by half (548, the user 23/12: « diminuer le halo »).
      o.material = halos.get(m) ?? halos.set(m, m.name === 'transporteur_halo' ? fableHalo(new Color(0.1, 0.85, 1.0), 2.4, 1.3, 0.7, NormalBlending) : fableHalo(m.emissive.r > m.emissive.b ? new Color(1.0, 0.12, 0.08) : undefined)).get(m)!;
      // and lifted off the ground (in world units), so the relief does not swallow it; still under the belly
      if (m.name === 'transporteur_halo') o.position.y += 0.07 / (o.parent?.getWorldScale(new Vector3()).y ?? 1);
      o.userData.noPick = true;
      o.userData.noShadow = true;
    } else if ((m.name === 'voile' || m.name === 'verre') && !m.userData.ripple) {
      m.userData.ripple = true;
      // Brighter than at first (0.75, 0.5): the user wanted the veil and the glass to shine more (0.9.176), the bloom haloes them.
      m.emissiveIntensity = m.name === 'voile' ? 1.5 : 1.1;
      ripple(m, m.name === 'voile' ? 1 : 0.5);
    }
  });
  const lintel = scene.getObjectByName('float_linteau');
  if (lintel) lintelBeam(scene, lintel);
  footGlow(scene);
  for (const name of ['fx_voile', 'fx_verre_g', 'fx_verre_d']) {
    const o = scene.getObjectByName(name);
    if (o) glowCard(scene, o, name === 'fx_voile' ? 0.5 : 0.3);
  }
}

/**
 * The Réserve psy's vat (`fx_cuve`, the inside of its glass column) boiling all the time, strongly enough to read from
 * afar (the user's wish, 2026-11-27): two layers of bubble rings rising up it, over a light that churns in waves.
 * Its UVs run 0 to 1 round the arc (u) and up (v); the arc spans 196° (v3, a wider bay), the rates across it set for that.
 */
function boil(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying vec2 vBoil;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBoil = uv;`);
    shader.fragmentShader = `uniform float veinTime;
      varying vec2 vBoil;
      float bubbleRings(vec2 p) {
        vec2 c = floor(p);
        vec2 f = fract(p) - 0.5;
        float h = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
        vec2 o = (vec2(h, fract(h * 7.13)) - 0.5) * 0.45;
        float r = 0.12 + 0.2 * fract(h * 3.71);
        float d = length(f - o);
        return smoothstep(r + 0.05, r, d) * (0.35 + 0.65 * smoothstep(r - 0.12, r, d)) * step(0.3, fract(h * 5.3));
      }
      ${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float churn = 0.7 + 0.3 * sin(veinTime * 3.1 + vBoil.y * 11.0 + 2.0 * sin(vBoil.x * 14.5 + veinTime * 1.7));
      float b = bubbleRings(vec2(vBoil.x * 6.9, vBoil.y * 5.0 - veinTime * 1.4))
        + 0.7 * bubbleRings(vec2(vBoil.x * 12.25 + 3.0, vBoil.y * 9.0 - veinTime * 2.3));
      totalEmissiveRadiance = totalEmissiveRadiance * churn + vec3(0.18, 0.72, 1.0) * b * 1.4; // cyan bubbles, not white (0.9.182)`);
  };
  m.customProgramCacheKey = () => 'boil';
}

/**
 * A see-through crystal without three's transmission pass, which draws every opaque thing on screen a second time (the
 * Relais's, the only one; trial B « arêtes allumées », the user 23/12): what is behind it, already drawn, is multiplied by
 * the stone's tint as it is blended, and its edges and outline are lit.
 */
export function clearStone(m: MeshPhysicalMaterial): void {
  const through = 0.62; // how much of what is behind shows
  m.transmission = 0;
  m.transparent = true;
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = ConstantColorFactor;
  m.blendSrcAlpha = ZeroFactor;
  m.blendDstAlpha = OneFactor;
  m.blendColor.copy(m.color).multiplyScalar(through * 0.96);
  m.color.multiplyScalar(1 - through);
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.5);
      outgoingLight += vec3(0.02, 0.12, 0.16) * rim + vec3(0.04, 0.30, 0.40) * rim * rim;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'clearstone';
  m.needsUpdate = true;
}

let cardMaterial: ShaderMaterial | undefined;
/**
 * A soft cyan glow round a flat light (the Portail's veil, its spires' glass), so it radiates past its frame (the user's
 * remark, 0.9.176): a card a little wider and taller than it, standing in its plane, fading to nothing at its edges.
 */
function glowCard(scene: Object3D, light: Object3D, pad: number): void {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(light);
  const size = box.getSize(new Vector3());
  cardMaterial ??= new ShaderMaterial({
    uniforms: { veinTime },
    vertexShader: VEIN_UV_VERTEX,
    fragmentShader: `varying vec2 vUv;
      varying float vVein;
      void main() {
        float a = (1.0 - smoothstep(0.25, 1.0, abs(vUv.x - 0.5) * 2.0)) * (1.0 - smoothstep(0.55, 1.0, abs(vUv.y - 0.5) * 2.0));
        gl_FragColor = vec4(vec3(0.1, 0.6, 1.0) * 1.5, a * 0.4 * vVein);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const card = new Mesh(new PlaneGeometry(size.x + pad, size.y + pad * 0.6), cardMaterial);
  card.position.copy(box.getCenter(new Vector3()));
  card.userData.noPick = true;
  card.userData.noShadow = true;
  light.attach(card);
}

/**
 * The Obélisque's halo, the square under its floating shaft: Blender laid it on the terrace, under the plinth the shaft
 * hangs over (0.55 against 0.69) and narrower than the shaft's foot, so nothing of it showed (the user's remark,
 * 0.9.175). Laid on the plinth now, widened round the foot, as a crisp cyan glow hugging it, as on the board.
 */
let spearMaterial: ShaderMaterial | undefined;

/**
 * The halo on the Belluaire's lance point (the user 07/12): its blue point copied and grown in Blender
 * (tools/meshy/belluaire.py), hanging from the lance's bone, so it follows the point in every clip. Lit at its edges,
 * faint where it faces the view: a glowing blade hugging the point, not a ball of light set on it.
 */
function spearGlow(halo: Mesh): void {
  halo.material = spearMaterial ??= new ShaderMaterial({
    vertexShader: `varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec3 vN;
      void main() {
        float rim = 1.0 - abs(normalize(vN).z);
        gl_FragColor = vec4(vec3(0.2, 0.62, 1.0) * 1.4, 0.3 + 0.6 * pow(rim, 1.5));
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  halo.userData.noPick = true;
  halo.userData.noShadow = true;
}

function footGlow(scene: Object3D): void {
  scene.updateMatrixWorld(true);
  const base = scene.getObjectByName('base');
  const quads: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && o.name.startsWith('fx_halo') && o.geometry.getAttribute('position').count <= 4 && quads.push(o));
  for (const o of quads) {
    const box = new Box3().setFromObject(o);
    const c = box.getCenter(new Vector3());
    let foot: Box3 | undefined;
    scene.traverse((f) => {
      if (foot || !f.name.startsWith('float_')) return;
      const b = new Box3().setFromObject(f);
      if (c.x > b.min.x && c.x < b.max.x && c.z > b.min.z && c.z < b.max.z && b.min.y > c.y) foot = b;
    });
    if (!foot || !base) continue;
    const hit = new Raycaster(new Vector3(c.x, foot.min.y - 0.01, c.z), new Vector3(0, -1, 0)).intersectObject(base, true)[0];
    const k = ((foot.max.x - foot.min.x) * FOOT_GLOW) / (box.max.x - box.min.x);
    const move = new Matrix4().makeTranslation(c.x, (hit ? hit.point.y : c.y) + 0.015, c.z)
      .multiply(new Matrix4().makeScale(k, 1, k))
      .multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    new Matrix4().copy(o.parent!.matrixWorld).invert().multiply(move).multiply(o.matrixWorld).decompose(o.position, o.quaternion, o.scale);
    o.material = footMaterial ??= glowSquare();
  }
}
/** How wide the Obélisque's foot glow is against the foot itself. */
const FOOT_GLOW = 1.8;
let footMaterial: ShaderMaterial | undefined;
/** A square of light round a square foot: full under it, a bright rim at its edge, fading fast outside. */
function glowSquare(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { veinTime },
    vertexShader: VEIN_UV_VERTEX,
    fragmentShader: `varying vec2 vUv;
      varying float vVein;
      void main() {
        float d = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
        float edge = ${(1 / FOOT_GLOW).toFixed(4)};
        float glow = d < edge ? 0.85 : 0.85 * exp(-(d - edge) * 14.0);
        float rim = exp(-abs(d - edge) * 50.0) * 0.4;
        // Laid over the marble rather than added to it: added, cyan on white marble only turned white.
        gl_FragColor = vec4(vec3(0.15, 0.95, 1.4) * (0.9 + 0.5 * rim), min(1.0, (glow + rim) * (0.6 + 0.4 * vVein)));
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

let orbGround: ShaderMaterial | undefined;
let behemothGround: ShaderMaterial | undefined;
/** A cyan pool of light on the ground, laid over it (added, it vanished on pale ground): full in the middle, fading out. */
function groundGlow(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { veinTime },
    vertexShader: VEIN_UV_VERTEX,
    fragmentShader: `varying vec2 vUv;
      varying float vVein;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.15, 0.85, 1.3), pow(max(0.0, 1.0 - d), 1.6) * 0.75 * (0.7 + 0.3 * vVein));
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** A thin cyan glow under a floating part (the Obélisque's shaft, the Trône's crown): small, faint, fading from the middle. */
function fableHalo(color = new Color(0.1, 0.65, 1.0), spread = 2.6, fall = 2.0, strength = 0.3, blending: Blending = AdditiveBlending): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { color: { value: color }, veinTime },
    vertexShader: VEIN_UV_VERTEX,
    fragmentShader: `uniform vec3 color;
      varying vec2 vUv;
      varying float vVein;
      void main() {
        float a = pow(max(0.0, 1.0 - length(vUv - 0.5) * ${spread.toFixed(2)}), ${fall.toFixed(2)}) * ${strength.toFixed(2)} * vVein;
        gl_FragColor = vec4(color, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending,
    side: DoubleSide,
  });
}

/**
 * The Portail's blue light falling from under its floating lintel onto the arch, as on its board: an open, tapering
 * sleeve hung under the lintel (so it floats with it), bright at the top and fading down, in faint vertical streaks.
 */
function lintelBeam(scene: Object3D, lintel: Object3D): void {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(lintel);
  const size = box.getSize(new Vector3());
  const material = new ShaderMaterial({
    uniforms: { veinTime },
    vertexShader: `uniform float veinTime;
      varying vec2 vUv;
      varying float vEdge;
      varying float vVein;
      ${VEIN_PULSE}
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vEdge = abs(dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - world.xyz)));
        vVein = veinPulse(modelMatrix, position, veinTime);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform float veinTime;
      varying vec2 vUv;
      varying float vEdge;
      varying float vVein;
      void main() {
        float streak = 0.55 + 0.45 * sin(vUv.x * 56.5 + veinTime * 0.7);
        float a = pow(vUv.y, 1.6) * streak * pow(vEdge, 1.2) * 0.5 * vVein;
        gl_FragColor = vec4(0.25, 0.6, 1.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const beam = new Mesh(new CylinderGeometry(0.5, 0.3, 1, 20, 1, true).translate(0, -0.5, 0), material);
  beam.scale.set(size.x * 0.85, size.x * 0.6, size.z * 0.85);
  beam.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
  beam.userData.noPick = true;
  beam.userData.noShadow = true;
  lintel.attach(beam);
}

/** An emissive texture rippling slowly (the lightning bending, the glass shimmering), `amount` 1 for the veil. */
/**
 * The Déflecteur's four veils (the user, 07/12: « texture mouvante comme le laser à travers la fumée, effets de
 * magie »): each a sheet of violet smoke curling up, warped by itself, crossed by thin cyan-white laser planes that
 * sweep slowly through it and show only where the smoke is thick, fine grains of light twinkling up through it; its
 * edges fade out so no hard panel is seen.
 */
function smokeVeil(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying vec3 vVeilP;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vVeilP = position;');
    shader.fragmentShader = `uniform float veinTime;\nvarying vec3 vVeilP;
float veilHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float veilNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(veilHash(i), veilHash(i + vec3(1, 0, 0)), f.x), mix(veilHash(i + vec3(0, 1, 0)), veilHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(veilHash(i + vec3(0, 0, 1)), veilHash(i + vec3(1, 0, 1)), f.x), mix(veilHash(i + vec3(0, 1, 1)), veilHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float veilFbm(vec3 p) { return veilNoise(p) * 0.55 + veilNoise(p * 2.1 + 3.7) * 0.3 + veilNoise(p * 4.3 + 7.1) * 0.15; }
${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    // across the veil (its width, about -0.43..0.43 as modelled) and up it (-1..1)
    vec2 q = vec2(vVeilP.x + vVeilP.z, vVeilP.y);
    float t = veinTime;
    float s1 = veilFbm(vec3(q * 3.0 + vec2(0.0, -t * 0.35), t * 0.12));
    float smoke = smoothstep(0.32, 0.8, veilFbm(vec3(q * 4.0 + s1 * 1.4 + vec2(t * 0.1, -t * 0.5), t * 0.2)));
    float laser = exp(-pow((q.y - 0.85 * sin(t * 0.7)) * 22.0, 2.0))
      + exp(-pow((q.y * 0.6 + q.x * 1.4 - 0.8 * sin(t * 0.53 + 2.0)) * 26.0, 2.0))
      + 0.7 * exp(-pow((q.x * 2.0 - 0.7 * sin(t * 0.9 + 4.0)) * 20.0, 2.0));
    vec2 g = vec2(q.x * 30.0, q.y * 30.0 - t * 2.0);
    float gh = veilHash(vec3(floor(g), 1.0));
    float grain = step(0.93, gh) * smoothstep(0.25, 0.05, length(fract(g) - 0.5)) * (0.5 + 0.5 * sin(t * 6.0 + gh * 40.0));
    float edge = smoothstep(0.43, 0.28, abs(q.x)) * smoothstep(1.0, 0.7, abs(q.y));
    vec3 violet = vec3(0.55, 0.3, 1.0), cyan = vec3(0.35, 0.95, 1.0);
    totalEmissiveRadiance = (mix(violet, cyan, s1 * s1) * smoke * 1.6 + vec3(0.75, 0.95, 1.0) * laser * (0.2 + 2.6 * smoke) + cyan * grain * 2.0) * edge * 2.0;
    // lit by its own light only, the sun's white on it would wash its colour out
    diffuseColor.rgb *= 0.08;
    diffuseColor.a *= edge * (0.2 + 0.8 * smoke);
  }`,
    );
  };
  m.customProgramCacheKey = () => 'smoke-veil';
}

function ripple(m: MeshStandardMaterial, amount: number, scroll = 0): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `varying float vRipple;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRipple = fract(sin(dot(floor(modelMatrix[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453) * 6.28;`);
    const sample = ShaderChunk.emissivemap_fragment.replace(
      'texture2D( emissiveMap, vEmissiveMapUv )',
      `texture2D( emissiveMap, vEmissiveMapUv + vec2(veinTime * ${scroll.toFixed(4)}, 0.0) + ${(0.012 * amount).toFixed(4)} * vec2(sin(veinTime * 1.7 + vEmissiveMapUv.y * 14.0 + vRipple), sin(veinTime * 0.9 + vEmissiveMapUv.x * 6.0 + vRipple)) )`,
    );
    shader.fragmentShader = `uniform float veinTime;\nvarying float vRipple;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `${sample}
      totalEmissiveRadiance *= 0.9 + 0.15 * sin(veinTime * 2.3 + vRipple) + 0.05 * sin(veinTime * 11.0 + vRipple * 3.0);`);
  };
  m.customProgramCacheKey = () => `ripple-${amount}-${scroll}`;
}

// Pale plates take the team colour on Isdaris armour only: the Dieux keep their marble white, and on the Z's
// rusted steel it blurred into a blue sheen.
const isIsdaris = (type: string) => (DEFS[type] as { faction?: string } | undefined)?.faction === 'isdaris';
const isZ = (type: string) => (DEFS[type] as { faction?: string } | undefined)?.faction === 'z';
const isHuman = (type: string) => (DEFS[type] as { faction?: string } | undefined)?.faction === 'humains';
const isDieux = (type: string) => (DEFS[type] as { faction?: string } | undefined)?.faction === 'dieux';

/**
 * His sun shield, a rigid plate of its own in relief (the pick A3, 05/12): polished bronze (the user, 06/12: "doit
 * être brillant (bronze), avec une animation"), the sky's reflections on it and a glint sweeping across it. Apollon B's
 * too (tools/meshy/apollonb-assemble.py keeps it; the user 16/12: « Reprendre le disque solaire de l'actuel Apollon »).
 */
function sunShield(o: Mesh): void {
  const m = o.material as MeshStandardMaterial;
  Object.assign(m, { roughness: 0.22, metalness: 0.9, envMapIntensity: 3, side: DoubleSide });
  m.color.setRGB(SHIELD_BRONZE[0], SHIELD_BRONZE[1], SHIELD_BRONZE[2]);
  sweepGlint(m, o.geometry);
  godToon(m, true); // all gold: the toon's gold test reads a colour map it has not
}

const SHIELD_BRONZE = [0.85, 0.6, 0.4];
/**
 * His shield's motifs (the user, 06/12: "une couleur cyan au lieu du vert et me montrer une animation en shader des
 * motifs"; on the two tries: "Effet soleil OK. Flux cyan pas assez précis : ce sont les motifs cyan qui doivent
 * s'illuminer avec halo, comme s'ils étaient en LED"; then "renforcer la lumière des LED", only their lighting as the wave passes, not the cyan at rest): the meander cyan, not the bronze's green, its own lines lit
 * like LEDs, a wave of full light running round them, a halo spilling onto the bronze; and the sun breathing slowly.
 */
const SHIELD = { cyan: [0.3, 1.0, 1.6], led: [0.08, 0.85, 1.3], ledOn: 0.4, ledHot: [0.0, 0.45, 1.0], ledPeak: 2.6, halo: 0.010, haloSpill: 1.6, sun: [1.0, 0.72, 0.28] };

/**
 * A glint of light sweeping across the shield every few seconds, along its face (the user, 06/12: "avec une animation").
 */
function sweepGlint(m: MeshStandardMaterial, geo: BufferGeometry): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!, mid = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.uniforms.veinTime = veinTime;
    shader.uniforms.glintMid = { value: mid };
    shader.uniforms.glintSize = { value: Math.max(size.x, size.y, size.z) };
    shader.vertexShader = `varying vec3 vGlint;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGlint = position;`);
    shader.fragmentShader = `uniform float veinTime;\nuniform vec3 glintMid;\nuniform float glintSize;\nvarying vec3 vGlint;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      // the painted turquoise (its blue and green over its red), out from under the bronze's tint: cyan
      float shieldTeal = smoothstep(0.04, 0.16, min(sampledDiffuseColor.g, sampledDiffuseColor.b) - sampledDiffuseColor.r);
      // the sun's gold, yellower than the bronze field (its green near its red)
      float shieldSun = smoothstep(0.62, 0.74, sampledDiffuseColor.g / max(sampledDiffuseColor.r, 0.01)) * (1.0 - shieldTeal);
      diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb * vec3(${SHIELD.cyan.join(', ')}), shieldTeal);`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec2 sp = vMapUv - 0.5; float sr = length(sp);
        // the cyan lines lit like LEDs: always on, a wave of full light running round the meander and out along the rays
        float ledWave = smoothstep(0.75, 1.0, sin(atan(sp.y, sp.x) * 2.0 - veinTime * 1.7)) * smoothstep(0.36, 0.4, sr)
          + smoothstep(0.8, 1.0, sin(sr * 18.0 - veinTime * 2.2)) * (1.0 - smoothstep(0.36, 0.4, sr));
        // their halo: the cyan around this texel, a ring of taps, spilt on the bronze beside them; a second, wider ring
        // only for the wave's light
        float ledNear = 0.0, ledFar = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.785398;
          vec3 t = texture2D(map, vMapUv + vec2(cos(a), sin(a)) * ${SHIELD.halo.toFixed(3)}).rgb;
          ledNear += smoothstep(0.04, 0.16, min(t.g, t.b) - t.r);
          t = texture2D(map, vMapUv + vec2(cos(a + 0.392699), sin(a + 0.392699)) * ${(SHIELD.halo * 2.4).toFixed(3)}).rgb;
          ledFar += smoothstep(0.04, 0.16, min(t.g, t.b) - t.r);
        }
        ledNear /= 8.0; ledFar /= 8.0;
        // at rest as before; where the wave passes, the LEDs light up, bluer so as to stay cyan through the bloom
        totalEmissiveRadiance += vec3(${SHIELD.led.join(', ')}) * (shieldTeal + 0.45 * ledNear * (1.0 - shieldTeal)) * ${SHIELD.ledOn.toFixed(2)};
        totalEmissiveRadiance += vec3(${SHIELD.ledHot.join(', ')}) * (shieldTeal + ${SHIELD.haloSpill.toFixed(2)} * (0.65 * ledNear + 0.35 * ledFar) * (1.0 - shieldTeal)) * ${SHIELD.ledPeak.toFixed(2)} * ledWave;
        // the sun breathing, a ripple running out along its rays
        float breath = 0.5 + 0.5 * sin(veinTime * 1.6);
        float ripple = 0.5 + 0.5 * sin(sr * 40.0 - veinTime * 3.0);
        totalEmissiveRadiance += vec3(${SHIELD.sun.join(', ')}) * shieldSun * (0.2 + 0.8 * breath) * (0.5 + 0.5 * ripple);
      }
      {
        vec3 q = (vGlint - glintMid) / glintSize; // about -0.5..0.5 across the plate
        float across = q.x + q.y + q.z;           // a diagonal of the plate, whichever axis is its thickness
        float at = mod(veinTime * 0.45, 2.4) - 1.2; // a pass every 5.3 s, off the plate between passes
        float band = exp(-pow((across - at) / 0.06, 2.0));
        totalEmissiveRadiance += vec3(1.0, 0.82, 0.5) * band * 1.4;
      }`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}glintled`;
}

let furieuxGlow: MeshBasicMaterial[] | undefined;
/**
 * The Furieux's eyes glowing cyan (the user, 09/12: « souligner les yeux de fluorescence cyan »): its eyes ('ent_yeux',
 * tools/blender/dieux/furieux_e3a.py) are a few small faces under its brow, lost at the game's distance. On each, facing
 * ahead (+Z), a bright core and a wide soft halo; drawn over what is behind, added light. On the uprooted one they
 * sway with its trunk (units.ts trunkFx).
 */
function furieuxEyes(scene: Object3D): void {
  const pts: Vector3[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || (o.material as Material).name !== 'ent_yeux') return;
    // its own faces dimmed: at 6 they bloomed into a white spark seen through the crown from behind
    (o.material as MeshStandardMaterial).emissiveIntensity = 1.2;
    const a = o.geometry.getAttribute('position');
    // a skinned copy (godrig.ts procRig) has its geometry in the scene's frame already
    for (let i = 0; i < a.count; i++) pts.push(new Vector3().fromBufferAttribute(a, i).applyMatrix4(o instanceof SkinnedMesh ? IDENTITY : o.matrixWorld));
  });
  if (!pts.length) return;
  if (!furieuxGlow) {
    const S = 64, [cv, g] = canvas2d(S);
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    const map = new KeptTexture(cv);
    const glow = (r: number, gr: number, b: number, opacity: number) => new MeshBasicMaterial({ map, color: new Color(r, gr, b), opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    furieuxGlow = [glow(0.3, 1.9, 2.4, 1), glow(0.05, 0.7, 1.0, 0.55)];
  }
  // its two eyes, either side of the middle of all their faces
  const lo = Math.min(...pts.map((p) => p.x)), hi = Math.max(...pts.map((p) => p.x));
  const eyes = new Group();
  eyes.name = 'fx_yeux';
  for (const side of [pts.filter((p) => p.x < (lo + hi) / 2), pts.filter((p) => p.x >= (lo + hi) / 2)]) {
    if (!side.length) continue;
    const c = side.reduce((t, p) => t.add(p), new Vector3()).divideScalar(side.length);
    const w = Math.max(0.12, (hi - lo) * 0.55);
    for (const [m, sx, sy] of [[furieuxGlow[0], 1, 0.45], [furieuxGlow[1], 2.4, 1.4]] as const) {
      const q = new Mesh(new PlaneGeometry(w * sx, w * sy), m);
      q.position.set(c.x, c.y, c.z + 0.03);
      q.renderOrder = 5;
      q.userData.noPick = true;
      q.userData.noShadow = true;
      q.userData.noAo = true;
      q.castShadow = false;
      eyes.add(q);
    }
  }
  scene.add(eyes);
}
const IDENTITY = new Matrix4();


/** Loads the Blender models; types without one keep their placeholder. */
/** Jörmungand's straight body, loaded with its model. */
export let serpentShape: BufferGeometry | undefined;
/** His painted scales, the band down his back in each player's colour (backlog 687), one per seat. */
export let serpentSkins: MeshStandardMaterial[] = [];

/** The Z socle's evolution egg (render/zshell.ts), Meshy's from the user's pick of 07/12: its shell in place, baked. */
export let eggShape: BufferGeometry | undefined;
export let eggMap: Texture | undefined;
/** A unit's egg in the Octopode's paints (540, the user 23/12: « Option C »): its colours and its relief. */
export let eggPaint: { map: Texture; normalMap: Texture } | undefined;

/** `onProgress`: as each type's model arrives, how many are in, of how many, and which that one is. `breathe`: waited between the parts of a long work, so that none holds a frame (the menu). */
export async function loadModels(types: string[], onProgress?: (done: number, total: number, type: string) => void, breathe?: () => Promise<unknown>): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // Meshy models are meshopt-compressed
  let done = 0;
  const count = <T,>(p: Promise<T>, total: number, type: string) => p.finally(() => onProgress?.(++done, total, type));
  // A type drawn with another's model (LOOKS) is loaded only if it has a Meshy model of its own (static, or a character's).
  const todo = types.filter((type) => !LOOKS[type] || STATIC_MESHY.includes(type) || type in CHARACTERS);
  for (const [look, unit] of Object.entries(MODEL_UNIT)) if (todo.includes(unit) && !todo.includes(look)) todo.push(look);
  // the planted Branche is the walking one, rooted (ROOTED)
  for (const [planted, walker] of Object.entries(ROOTED)) if (todo.includes(planted) && !todo.includes(walker)) todo.push(walker);
  for (const [made, from] of Object.entries(SAME_BODY)) if (todo.includes(made) && !todo.includes(from) && !templates.has(from)) todo.push(from);
  // Isdaris in the match: the HD marble, if the pack is on, ready before fableLights hands it to the buildings.
  if (!marbleMap && todo.some(isIsdaris)) {
    const hd = await hdTexture('marbre-isdaris');
    if (hd) {
      hd.wrapS = hd.wrapT = RepeatWrapping;
      hd.anisotropy = 4;
      marbleMap = hd;
    }
  }
  if (todo.some(isIsdaris) && typeof document !== 'undefined') { // the socles wear the buildings' own marble (point 426)
    gridMarble.map = marbleMap ??= marble();
    gridMarble.needsUpdate = true;
  }
  if (!eggShape && todo.some((t) => (DEFS[t] as { faction?: string } | undefined)?.faction === 'z')) {
    try {
      const g = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/zoeuf-meshy.glb`)).scene;
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (!(o instanceof Mesh) || eggShape) return;
        // to plain floats first: Meshy's quantised attributes would clip once moved off their unit range
        const src = o.geometry as BufferGeometry;
        const flat = new BufferGeometry();
        for (const name of ['position', 'normal', 'uv']) {
          const a = src.getAttribute(name);
          if (!a) continue;
          const out = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
          flat.setAttribute(name, new BufferAttribute(out, a.itemSize));
        }
        if (src.index) flat.setIndex(src.index.clone());
        eggShape = flat.applyMatrix4(o.matrixWorld);
        eggMap = (o.material as MeshStandardMaterial).map ?? undefined;
      });
      const [map, normalMap] = await Promise.all(['', '-n'].map((s) => new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/z-oeuf${s}.webp`).then(capped)));
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = normalMap.anisotropy = 4;
      eggPaint = { map, normalMap };
      const hatch = await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/z-cloison.webp`);
      hatch.colorSpace = SRGBColorSpace;
      Object.assign(BULKHEAD, { map: hatch, needsUpdate: true }).color.set(0.5, 0.46, 0.41);
      for (const _ of cuttingSolid()) await breathe?.();
    } catch {
      // the egg drawn as plates of its own (zshell.ts)
    }
  }
  await Promise.all(
    todo.map((type) => count((async () => {
      if (ROOTED[type]) return; // made from its walker's once that is in (rootedTemplate)
      // Jörmungand's body (render/serpent.ts): Meshy's snake, straightened, bent along its rings in the game.
      if (type === 'jormungandr' && !serpentShape) {
        const g = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/jormungandr-corps.glb`)).scene;
        g.traverse((o) => {
          if (!(o instanceof Mesh) || serpentShape) return;
          serpentShape = o.geometry as BufferGeometry;
          const map = (o.material as MeshStandardMaterial).map;
          if (map) map.anisotropy = 4;
          // Its scales in relief: the painted map doubles as a bump map, so their edges catch the light.
          const scales = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.5, roughness: 0.55 });
          serpentSkins = TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(scales, c, 0)));
          serpentSkins.forEach((m) => teamBanner(m));
        });
      }
      const character = CHARACTERS[type];
      const meshy = !new URLSearchParams(location.search).has('proc');
      if (meshy && (STATIC_MESHY.includes(type) || SITE_OF[type])) {
        try {
          const gltf = await loader.loadAsync(meshyFile(type));
          await hdSkin(type, gltf.scene);
          if (type === 'drake' || type === 'corbeau') templateClips.set(type, flightClips(gltf.animations));
          gltf.scene.traverse((o) => {
            // From the model's own textured material, not whichever part comes first (a plain added part, the
            // Drone's bin floor, made it the whole model's skin).
            if (o instanceof Mesh && (o.material as Material).name === 'meshy' && !meshySkins.has(type)) meshySkins.set(type, TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(o.material as MeshStandardMaterial, c, noRim(type) ? 0 : SITE_OF[type] || DEFS[type]?.kind === 'building' || NO_TEAM_RIM.has(type) ? 0.22 : 0.45, isHuman(SITE_OF[type] ?? type), DEFS[type]?.kind === 'unit' && !NO_TEAM_RIM.has(type), DEFS[type]?.kind === 'unit' && isIsdaris(type), isZ(type), isHuman(SITE_OF[type] ?? type), noRim(type) ? 0 : undefined, false, REVIVED.has(type), type === 'bourdon'))));
            const part = o instanceof Mesh ? `${type}:${(o.material as Material).name}` : '';
            if (o instanceof Mesh && TEAM_PARTS[type]?.includes((o.material as Material).name) && !partSkins.has(part)) {
              partSkins.set(part, TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(o.material as MeshStandardMaterial, c, 0))));
              if (part === 'primordial:primordial_equipe') partSkins.get(part)!.forEach(teamWhole);
            }
            if (TEAM_BAND[type] && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => teamBand(m, TEAM_BAND[type]));
            if (VATS[type] && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => vatGlow(m, VATS[type]));
            if (RACKS.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach(rackBlink);
            if (RACKS.has(type) && o instanceof Mesh && o.material.name === 'decal_vitre') drawnNearer(o.material);
            if (TWO_SIDED.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => (m.side = DoubleSide));
            if (TEAM_BY_HUE.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => teamBanner(m, TEAM_BY_HUE.get(type)));
            if (FLAT_BAND.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach(flatBand);
            // Thor's gold runes, his texture's only light of its own (tools/meshy/thornouveau.py: their glyphs' emissive map).
            if (type === 'thor' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => (m.emissiveIntensity = THOR_RUNES));
            if (SOCLE_DIM.has(type) && o instanceof Mesh && o.material.name === 'meshy') {
              // in the mesh's own (quantised) units: from its lowest point, SOCLE_TOP model units up
              o.geometry.computeBoundingBox();
              const top = o.geometry.boundingBox!.min.y + SOCLE_TOP / o.scale.y;
              meshySkins.get(type)!.forEach((m) => socleDim(m, top, 0.1 / o.scale.y));
            }
            if (ETHER[type] && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => m.transparent || etherSkin(m, ETHER[type], ETHER_FLOW[type]));
            if (type === 'creaturium' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach(eggGlow);
            if (type === 'gaia' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach(paleGlow);
            // The Temple primordial's flame over its fountain: hidden unless tried (unitfx.ts primordialFx), no shadow, no click.
            if (o instanceof Mesh && o.material.name === 'primordial_flamme') Object.assign(o, { visible: false, castShadow: false, receiveShadow: false }).userData.noPick = true;
            if (type === 'conseil' && o instanceof Mesh && o.material.name === 'meshy') {
              o.geometry.computeBoundingBox();
              const high = o.geometry.boundingBox!.max.y * o.scale.y + o.position.y;
              meshySkins.get(type)!.forEach((m) => conseilLights(m, o.position, o.scale.y, high));
            }
          });
          // A Rodin model's marble toned down as a Blender one's (SOBER): its near-white haloed in the bloom.
          const sober = SOBER[type]?.tone.meshy;
          if (sober) meshySkins.get(type)?.forEach((m) => (m.color.multiplyScalar(sober[0]), (m.roughness = sober[1])));
          // and its other named materials (the Fontaine's slabs), toned as its rock
          gltf.scene.traverse((o) => {
            const m = o instanceof Mesh ? (o.material as MeshStandardMaterial) : undefined;
            const tone = m && m.name !== 'meshy' ? SOBER[type]?.tone[m.name] : undefined;
            if (tone && !m!.userData.toned) (m!.userData.toned = true), m!.color.multiplyScalar(tone[0]), (m!.roughness = tone[1]);
            // its grass and papyrus cards out of the ambient occlusion, which darkened each card's whole square
            if (type === 'fontaine' && /^fontaine_(papyrus|touffe)$/.test(m?.name ?? '')) o.userData.noAo = true;
          });
          // Some models come out of Meshy facing sideways: turned in a holder, which the animation leaves alone.
          if (DRESSED.includes(type)) {
            try {
              const dress = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${type}-dress.glb`)).scene;
              mergePlain(dress);
              // a tube of fluid's halo lights the building's own picture (fluidtube.ts)
              const skin = (gltf.scene.getObjectsByProperty('isMesh', true) as Mesh[]).find((o) => (o.material as Material).name === 'meshy');
              dress.traverse((o) => {
                if (!(o instanceof Mesh) || o.material.name !== 'team_tuyau_air') return;
                o.material.map = (skin?.material as MeshStandardMaterial | undefined)?.map ?? null;
                Object.assign(o.userData, { noShadow: true, noPick: true, noAo: true });
              });
              gltf.scene.add(dress);
            } catch {
              // not built yet: the bare Meshy model
            }
          }
          // What stands on the Tour's top platform (its cannon and vat) as a part of its own: the Observatoire's dome takes
          // its place (units.ts extensionSpin; the user 30/12: « Il faut surmonter toute la tour d'une coupole d'observatoire »).
          if (type === 'tour') splitAbove(gltf.scene, TOUR_TOP, 'haut');
          for (const [file, node] of ADDONS[type] ?? []) {
            try {
              const added = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`)).scene;
              added.name = node;
              added.visible = false;
              // Its painted material under the Humans' skin, as the building's own; its jets the building's lit cyan, as it
              // is in the file (before grandDome animates the door's).
              const lit = (gltf.scene.getObjectByName('fx_cyan_porte') as Mesh | undefined)?.material as MeshStandardMaterial | undefined;
              added.traverse((o) => {
                if (!(o instanceof Mesh)) return;
                // (not the Observatoire's dome: its copper is painted as lit, and the lift turned it a bright orange; the user
                // validated its painted picture, 30/12: the game's light alone still warms it, so its colour is held back)
                if (o.material.name === 'ajout') node === 'ext_observation' ? paintedSkin(o.material as MeshStandardMaterial, DOME_COLOUR) : humanSkin(o.material as MeshStandardMaterial);
                if (o.material.name === 'cyan' && lit) (o.material = lit.clone()), (o.userData.noShadow = true);
              });
              gltf.scene.add(added);
            } catch {
              // not built yet: the building without it
            }
          }
          if (PLANTED.has(type)) plantedFoot(gltf.scene);
          if (RIGS[type] && ((DEFS[type] ?? DEFS[MODEL_UNIT[type]])?.kind === 'unit' || type === 'furieux')) procRig(gltf.scene, RIGS[type]);
          if (type === 'fantome') {
            oneLayer(gltf.scene);
            // out of the ambient occlusion, which dotted its see-through edges with dark
            gltf.scene.traverse((o) => void (o.userData.noAo = true));
            meshySkins.get(type)?.forEach(fantomeSkin);
          }
          // A Z machine's parts (body, legs, shins…) as one skinned mesh per material, as the Blender ones.
          if (isZ(type) && DEFS[type]?.kind === 'unit' && !STATIC_YAW[type]) rigidSkin(gltf.scene, TAILS[type]);
          if (type === 'grandconseil') grandDome(gltf.scene);
          if (type === 'asgaard') portalVortex(gltf.scene);
          if (GEODE[type]) geodeGlow(gltf.scene, GEODE[type]);
          if (VATS[type]) vatMotes(gltf.scene, VATS[type]);
          fableLights(gltf.scene, DEFS[SITE_OF[type] ?? type]?.kind === 'building');
          if (type === 'modrelais') liftBeam(gltf.scene);
          // after fableLights, which would light its leaves
          // (the Branche brings its own leaves, flat quads cut out of a maple leaf, in tufts: the vigie 23/12, cards read as a ball)
          // (and the Protecteur of 589, option A: its own tiers of leaves, its four rune stones in its mesh; on bones as the Branche)
          if (YGG.includes(type) && type.startsWith('furieux')) {
            // Its leaves in another frame than its bones: 110 ms at once in the menu (764). The timer for a page not shown.
            await new Promise((r) => (requestAnimationFrame(r), setTimeout(r, 50)));
            plantedLeaves(gltf.scene, 'ember');
          } else if (YGG.includes(type)) {
            const tree = type.startsWith('branche') ? 'branche' : 'protecteur';
            ownLeaves(gltf.scene, 'branche_feuilles'); // the Branche's grow with the tree (grow.ts)
            await loadBaked(tree);
            bakedTemplate(gltf.scene, tree);
          }
          if (type.startsWith('furieux')) furieuxEyes(gltf.scene);
          if (type === 'gaia') gaiaDress(gltf.scene);
          if (type === 'thor') hammerHead(gltf.scene);
          if (type === 'apollon') gltf.scene.traverse((o) => o instanceof Mesh && (o.material as Material).name === 'bouclier' && sunShield(o));
          const holder = new Group();
          gltf.scene.rotation.y = STATIC_YAW[type] ?? 0;
          holder.add(gltf.scene);
          templates.set(type, share(STATIC_YAW[type] ? holder : gltf.scene));
          return;
        } catch {
          // no Meshy model: use the Blender one
        }
      }
      if (meshy && character) {
        try {
          const gltf = await loader.loadAsync(meshyFile(type));
          await hdSkin(type, gltf.scene);
          // the Belluaire's halo (past the tip of his upright lance) out of the measure of his height
          const halo = gltf.scene.getObjectByName('lance_halo');
          const haloParent = halo?.parent;
          halo?.removeFromParent();
          const size = new Box3().setFromObject(gltf.scene).getSize(new Vector3());
          if (halo && haloParent) {
            haloParent.add(halo);
            spearGlow(halo as Mesh);
          }
          // No held prop to swap: its research's piece is worn on the head instead (the Alchimiste's Lunettes alchimistiques),
          // set there on the pose the file opens in, before the hips are moved.
          if (character.researched && !character.weapon) {
            try {
              wear(gltf.scene, (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${character.researched[1]}.glb`)).scene);
            } catch {
              // not built yet: the unit without it
            }
          }
          gltf.scene.scale.setScalar(character.height / size.y);
          centerHips(gltf.scene, gltf.animations);
          let skin: MeshStandardMaterial | undefined;
          gltf.scene.traverse((o) => {
            // the body's own material ('meshy') when there are several: Osiris v10's fists, cuffs and staves keep theirs
            if (o instanceof SkinnedMesh && (!skin || (o.material as Material).name === 'meshy')) skin = o.material as MeshStandardMaterial;
            // Seth's sceptre, polished gold (tools/meshy/sethrigpack.py): the sky's reflections on it, and its own gold lit
            // a little from within, or bare metal under a dark sky reads brown, not shining (the user, 04/12).
            if (type === 'seth' && o instanceof Mesh && !(o instanceof SkinnedMesh) && o.material.name === 'sceptre') {
              const m = o.material as MeshStandardMaterial;
              Object.assign(m, { envMapIntensity: 8, roughness: 0.28, emissiveMap: m.map, emissiveIntensity: 0.45 });
              m.emissive.setRGB(1, 0.85, 0.55);
            }
          });
          if (skin) gltf.scene.traverse((o) => o instanceof SkinnedMesh && o.material !== skin && (o.userData.ownPaint = true));
          if (skin && character.weapon) {
            let weapon = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${character.weapon}-meshy.glb`)).scene;
            await hdSkin(character.weapon, weapon);
            if (character.researched) {
              const other = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${character.researched[1]}-meshy.glb`)).scene;
              weapon.name = 'weapon';
              other.name = 'researched';
              other.visible = false;
              weapon = new Group().add(weapon, other);
            }
            weapon.traverse((o) => o instanceof Mesh && litProp(o.material as MeshStandardMaterial));
            if (isHuman(type)) weapon.traverse((o) => o instanceof Mesh && (o.material as MeshStandardMaterial).color.multiplyScalar(1.4));
            arm(gltf.scene, gltf.animations, weapon, character.grip ?? 'rifle', character.big, !isHuman(type));
          }
          if (character.basket) backBasket(gltf.scene, gltf.animations);
          let shield: MeshStandardMaterial | undefined;
          if (skin && character.shield) {
            const board = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${character.shield}-meshy.glb`)).scene;
            await hdSkin(character.shield, board);
            board.traverse((o) => {
              if (!(o instanceof Mesh)) return;
              shield = o.material as MeshStandardMaterial;
              litProp(shield); // and so the team colour, which repaints the base colour's blue, can take
              o.userData.shield = true; // model() gives it the team's copy of its material
            });
            brace(gltf.scene, gltf.animations, board, STILL[type]);
          }
          if (STILL[type] !== undefined) standStill(gltf.scene, gltf.animations, STILL[type]); // after the weapon, basket and shield, laid on the idle
          if (type === 'serf') standUpright(gltf.scene, gltf.animations);
          if (skin) {
            // Culling bounds from the rest pose, widened so a lunge or a fall stays inside them; copies inherit them.
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse((o) => {
              if (!(o instanceof SkinnedMesh)) return;
              o.skeleton.update();
              o.computeBoundingSphere();
              o.boundingSphere!.radius *= 2.5;
            });
            let sphinxBox: Box3 | undefined;
            if (type === 'sphinx') gltf.scene.traverse((o) => o instanceof SkinnedMesh && (o.geometry.computeBoundingBox(), (sphinxBox = o.geometry.boundingBox!.clone())));
            rigged.set(type, {
              scene: share(gltf.scene),
              clips: gltf.animations,
              // The ivory tint is the Isdaris armour's; the Sphinx's ivory fur stays ivory, its sash alone in the team colour.
              skins: TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(skin!, c, 0.45, false, true, (!isHuman(type) && !isDieux(type)) || DULL.has(type), false, isHuman(type), noRim(type) ? 0 : character.rim, OWN_METAL.has(type)))),
              // The shield's blue face in each team's colour, as the body's tabard (no rim: the body has one).
              shields: shield && TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(shield!, c, 0))),
            });
            if (sphinxBox) rigged.get(type)!.skins.forEach((m) => sphinxNemes(m, sphinxBox!));
            return;
          }
        } catch {
          // no Meshy model: use the Blender one
        }
      }
      try {
        const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${type}.glb`);
        // Rust, damp and grime: heavy on buildings, light on soldiers, none on mineral fields.
        // Isdaris technology stays almost pristine.
        const d = DEFS[type];
        if (type.startsWith('zw_') || type === 'kitdetection' || type === 'kitreparateur' || type === 'kitpatte') {
          // A Z weapon module, or a socle's kit (render/units.ts KIT_POSES): the light wear of the Z machines it sits on,
          // and only a faint rim (a strong warm one read as a pale yellow outline round every module).
          if (WEAPON_DISCS[type]) trimDisc(gltf.scene, WEAPON_DISCS[type]);
          // Its plain parts as one mesh (the Mitrailleuse's seven materials, on every Drone de combat: two draws); the
          // moving or looked-up parts (arm, saw, tools, lit rings) stay apart. A kit's node by node: each joint of the
          // Réparateur's arms and the radar move on their own (0.9.287: its 32 parts per socle and its corpse were
          // +850 draws a frame at the test with 8 players; 10 after).
          if (type.startsWith('zw_')) mergePlain(gltf.scene, /^(zw_(arm|saw)|zring|zlens|zbolt|zfixe|zflanc|zbidons|zpied|zetagere|zspin|zclaw|zcoeur|zfil)/, 'zw', (m) => (weather(m, 0.05), rimLight(m, 0.1)));
          // As its parts: grey and out on a corpse, glow out under a hit's flash (views.ts asParts).
          else mergeEachNode(gltf.scene, 'zkit', (m) => ((m.userData.asParts = true), weather(m, 0.05), rimLight(m, 0.1)));
          gltf.scene.traverse((o) => o instanceof Mesh && (weather(o.material as Material, 0.05), rimLight(o.material as Material, 0.1)));
          if (TEAM_MODULES.has(type)) gltf.scene.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            const m = o.material as MeshStandardMaterial, part = `${type}:${m.name}`;
            if (!partSkins.has(part)) partSkins.set(part, TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(m, c, 0))));
          });
          templates.set(type, share(gltf.scene));
          return;
        }
        const isdaris = !!d && 'faction' in d && d.faction !== 'humains'; // Isdaris and Z
        const amount = type.startsWith('minerai') || type === 'puits' ? 0 : (d?.kind === 'unit' ? 0.35 : 1) * (isdaris ? 0.15 : 1);
        const rim = noRim(type) ? 0 : d?.kind === 'unit' ? 0.45 : 0.22;
        // The Dieux's and the Isdaris units' plain parts merged before their materials get their shader hooks (a god
        // once rigged).
        const dieux = !!d && 'faction' in d && d.faction === 'dieux';
        let leaves: Mesh | undefined;
        if (dieux || (isdaris && d.faction === 'isdaris' && d.kind === 'unit')) {
          if (dieux && RIGS[type] && d.kind === 'unit') procRig(gltf.scene, RIGS[type]);
          if (type === 'branche' || type === 'protecteur') leaves = blenderLeaves(gltf.scene);
          if (dieux && d.kind === 'building') dimGodGlow(gltf.scene, type);
          // The Esprit's inner light burnt white in the bloom through its veils (the user, 05/12): dimmed before the merge bakes it.
          if (type === 'esprit') gltf.scene.traverse((o) => o instanceof Mesh && [o.material].flat().forEach((m) => m.name === 'ether' && ((m as MeshStandardMaterial).emissiveIntensity *= ESPRIT_CORE)));
          mergeBlender(gltf.scene, d.kind, amount, rim);
          gltf.scene.traverse((o) => {
            if (!(o instanceof Mesh) || !TEAM_PARTS[type]?.includes((o.material as Material).name)) return;
            partSkins.set(`${type}:${o.material.name}`, TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(o.material as MeshStandardMaterial, c, 0))));
          });
          // Its veils write no depth: drawn after every see-through layer on the ground (stains, paving, creep, scorch
          // marks, footprints, all at 1 or below), as the glass shells are, or those were laid over it (bug 245).
          if (type === 'esprit') gltf.scene.traverse((o) => o instanceof Mesh && [o.material].flat().some((m) => m.transparent) && (o.renderOrder = 2));
          if (isGod(d)) dropGodCircle(gltf.scene);
        }
        // A Z building's weapon mount: its 24 plain parts (steel, rust, lit rings) one mesh, before the weathering, which
        // its lit parts skip as before (litBare).
        if (type.startsWith('zsupport_')) mergePlain(gltf.scene, undefined, 'zsupport', undefined, true);
        if (amount) gltf.scene.traverse((o) => o instanceof Mesh && weather(o.material as Material, amount));
        // Bright silhouette edges on everything but mineral fields, stronger on units.
        if (!type.startsWith('minerai') && !noRim(type)) gltf.scene.traverse((o) => o instanceof Mesh && rimLight(o.material as Material, rim));
        if (isdaris && d.faction === 'z' && d.kind === 'unit') rigidSkin(gltf.scene);
        if (RIGS[type] && d?.kind === 'unit' && !dieux) procRig(gltf.scene, RIGS[type]);
        await hdSkin(type, gltf.scene); // the mineral fields' and wells' rock, before a field's parts are merged
        if (leaves) gltf.scene.add(leaves);
        if (type === 'puits') flatten(gltf.scene);
        templates.set(type, share(type.startsWith('minerai') ? mergeGeodes(gltf.scene) : gltf.scene));
      } catch {
        // keep the placeholder
      }
    })(), todo.length, type)),
  );
  for (const [planted, walker] of Object.entries(ROOTED)) if (todo.includes(planted) && templates.has(walker)) rootedTemplate(planted, walker);
  for (const [made, from] of Object.entries(SAME_BODY)) if (todo.includes(made) && templates.has(made) && templates.has(from)) sameBody(made, from);
}

/**
 * Buildings drawn as their walking unit's model, its roots struck in the ground, its shape at rest (bakedbones.ts): the planted
 * Branche, so taking root and pulling up keep one model, one pose, one place (the user 23/12 chose it); the Yggdrasill
 * protecteur of 589 as well.
 */
const ROOTED: Record<string, string> = { branche: 'branchemob', protecteur: 'protecteurmob' };

/** Models that are another's, whole, with parts of their own: their file has those parts alone. The Caserne volante is the
 * Caserne under its rotors (tools/meshy/casernerotors.py): its walls blurred and its vat went out as it took its place (the user 26/12). */
const SAME_BODY: Record<string, string> = { casernevolante: 'caserne' };

/** `made`'s template: `from`'s, on the same geometries and skins, with the parts of its own file. */
export function sameBody(made: string, from: string): void {
  const g = templates.get(from)!.clone(true);
  g.add(...templates.get(made)!.children.slice());
  meshySkins.set(made, meshySkins.get(from)!);
  templates.set(made, g);
}

/** `planted`'s template: `walker`'s, still, in its shape at rest, which is the planted tree (bakedbones.ts; a building as
 * before: no skeleton to upload, its placement ghost's halo), wearing the walker's skins. */
function rootedTemplate(planted: string, walker: string): void {
  const g = templates.get(walker)!.clone(true);
  const skinned: SkinnedMesh[] = [];
  g.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && skinned.push(o as SkinnedMesh));
  for (const s of skinned) {
    const m = new Mesh(s.geometry, s.material);
    m.name = s.name;
    m.position.copy(s.position), m.quaternion.copy(s.quaternion), m.scale.copy(s.scale);
    m.castShadow = s.castShadow, m.receiveShadow = s.receiveShadow, m.renderOrder = s.renderOrder;
    m.userData = { ...s.userData };
    delete m.userData.baked;
    s.parent!.add(m);
    s.removeFromParent();
  }
  meshySkins.set(planted, meshySkins.get(walker)!);
  for (const [k, v] of [...partSkins]) if (k.startsWith(`${walker}:`)) partSkins.set(`${planted}:${k.slice(walker.length + 1)}`, v);
  templates.set(planted, g);
}

/** The Dieux (godrig): `copy` of `t` gets a skeleton of its own, its bones cloned out of the scene as the template's. */
function rigCopy(t: Object3D, copy: Object3D): void {
  if (!t.userData.rig) return;
  let own: Skeleton | undefined;
  copy.traverse((o) => {
    if (!(o instanceof SkinnedMesh && o.userData.godRig)) return;
    if (!own) {
      const src = o.skeleton;
      const root = src.bones[0].clone(true);
      root.updateMatrixWorld(true);
      own = onceAFrame(new Skeleton(src.bones.map((b, i) => (i ? root.getObjectByName(b.name)! : root)) as never[], src.boneInverses));
    }
    o.bind(own, o.bindMatrix);
  });
}

/**
 * A static model's meshes straight under its root, each placed as its nodes placed it: the empty nodes the file wraps
 * them in were walked each frame on each copy (a well's one, 24 wells on a map; backlog 152). For a model nothing
 * looks into by name and whose nodes are plain moves, turns and sizes (no shear to lose).
 */
function flatten(root: Object3D): void {
  root.updateMatrixWorld(true);
  const into = root.matrixWorld.clone().invert();
  const meshes: Mesh[] = [];
  root.traverse((o) => o instanceof Mesh && meshes.push(o));
  for (const m of meshes) {
    m.matrix.multiplyMatrices(into, m.matrixWorld).decompose(m.position, m.quaternion, m.scale);
    root.add(m);
  }
  root.remove(...root.children.filter((o) => !(o instanceof Mesh)));
}

const inCargo = (o: Object3D | null): boolean => !!o && (/^cargo/.test(o.name) || inCargo(o.parent));

/** Layer no camera draws: parts kept only to be measured (legs, wheels, the body's box). */
const MEASURED_ONLY = 31;

/** A mesh's geometry copied in floats throughout (the packed models quantise normals), placed where the node puts it. */
function worldCopy(o: Mesh): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(o.geometry.attributes as Record<string, BufferAttribute>)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  g.setIndex(o.geometry.index ? Array.from(o.geometry.index.array) : null);
  g.applyMatrix4(o.matrixWorld);
  return g;
}

/** A tail that strikes over its body's head as it aims low, like a scorpion's (render/units.ts raiseTail; the user 24/12:
 * « que la queue se replie encore davantage comme un scorpion qui va piquer »), in the mesh `part`: its middle line from its
 * root out ([z, y] in the model's own frame), `wide` round it at most; from `from` to `to` along it (0 to 1), one joint per
 * angle of `strike`, how far each bends forward at the full stroke (rad): the whole arch leans over, its end hooks down;
 * `idle`, the same at rest, its end level behind its gun (the user 24/12: « qu'au repos, la fin de la queue soit dans
 * l'alignement de l'arme, donc à l'horizontale, pour éviter ce coude »). A chain of nodes `zqueue_<k>`, each its two
 * angles in userData. */
type Tail = { part: string; path: [z: number, y: number][]; wide: number; from: number; to: number; strike: number[]; idle: number[] };
export const TAILS: Record<string, Tail> = {
  coleoptere: { // tools/blender/z_coleoptere_s2.py PATH
    part: 'corps',
    path: [[-0.158, 0.352], [-0.368, 0.357], [-0.552, 0.478], [-0.605, 0.688], [-0.5, 0.885], [-0.276, 0.991], [-0.039, 0.978], [0.132, 0.912]],
    wide: 0.16, from: 0.174, to: 0.949,
    strike: [0.454, 0.207, -0.03, -0.224, -0.282, -0.212, -0.051, 0.115], // its muzzle clear of the glass, its rings as long as at rest
    idle: [0, 0, 0, 0, 0.04, 0.293, -0.47, -0.282],
  },
};
export const tailCurve = (tail: Tail) => new CatmullRomCurve3(tail.path.map(([z, y]) => new Vector3(0, y, z)), false, 'catmullrom', 0.5);
/** The weights of a point `t` of the way along a tail whose joints stand at `joints`, each bend spread halfway to the next:
 * the last joint it is wholly past (-1: none), and how much of it follows the next. */
export function tailWeight(joints: number[], t: number): [joint: number, next: number] {
  const soft = (joints[1] - joints[0]) / 2;
  let k = -1;
  while (k + 1 < joints.length && t >= joints[k + 1] + soft) k++;
  return [k, k + 1 < joints.length ? Math.max(0, (t - joints[k + 1] + soft) / (2 * soft)) : 0];
}

/**
 * A Z machine as one skinned mesh per material: a Hexapode's 51 parts become 10 draw calls. Each part is a bone
 * moving only its own vertices, so the legs, shins and wheels the animation turns carry their parts as before.
 * The parts stay where they were, for measuring, on a layer no camera, light or ray sees.
 */
function rigidSkin(scene: Group, tail?: Tail): void {
  // Only where parts share materials: one skin per material is no fewer draws than one mesh per part.
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && !inCargo(o) && meshes.push(o));
  if (new Set(meshes.map((m) => m.material)).size >= meshes.length) return;
  const bones: Object3D[] = [];
  const line = tail ? tailCurve(tail).getSpacedPoints(80) : [];
  const joints = tail ? tail.strike.map((_, k) => tail.from + (k * (tail.to - tail.from)) / (tail.strike.length - 1)) : [];
  const spots = joints.map((t) => tailCurve(tail!).getPointAt(t));
  tail?.strike.forEach((strike, k) => {
    const joint = new Object3D();
    joint.name = `zqueue_${k}`;
    Object.assign(joint.userData, { strike, idle: tail.idle[k] });
    joint.position.copy(spots[k]).sub(spots[k - 1] ?? new Vector3());
    (bones[k - 1] ?? scene).add(joint);
    bones.push(joint);
  });
  scene.updateMatrixWorld(true);
  const all: Object3D[] = [];
  scene.traverse((o) => all.push(o));
  const parts = new Map<Material, BufferGeometry[]>();
  const hidden: Mesh[] = [];
  for (const o of all) {
    // The Drone's load stays a mesh of its own: shown only while it carries, in the ore's colour (render/units.ts).
    if (!(o instanceof Mesh) || inCargo(o)) continue;
    hidden.push(o);
    // A node with several materials loads as a group of meshes that do not move on their own: the group is the bone.
    const node = o.parent !== scene && o.matrix.equals(new Matrix4()) ? o.parent! : o;
    const bone = bones.includes(node) ? bones.indexOf(node) : bones.push(node) - 1;
    const g = worldCopy(o);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(n * 4).fill(0).map((_, i) => (i % 4 ? 0 : bone)), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
    if (tail && node.name === tail.part) {
      const at = g.getAttribute('position');
      for (let i = 0; i < n; i++) {
        let near = 0;
        let d = Infinity;
        line.forEach((p, q) => {
          const e = Math.hypot(at.getX(i), at.getY(i) - p.y, at.getZ(i) - p.z);
          if (e < d) [d, near] = [e, q];
        });
        if (d > tail.wide) continue; // the hull's
        const [k, next] = tailWeight(joints, near / (line.length - 1));
        g.getAttribute('skinIndex').setXY(i, k < 0 ? bone : k, next ? k + 1 : 0);
        g.getAttribute('skinWeight').setXY(i, 1 - next, next);
      }
    }
    const list = parts.get(o.material as Material) ?? parts.set(o.material as Material, []).get(o.material as Material)!;
    list.push(g);
  }
  const skins: SkinnedMesh[] = [];
  for (const [material, list] of parts) {
    for (const g of list) for (const name of Object.keys(g.attributes)) if (!list.every((h) => h.getAttribute(name))) g.deleteAttribute(name);
    const geo = mergeGeometries(list);
    if (!geo) return; // parts that do not match: keep the model as it is
    const skin = new SkinnedMesh(geo, material);
    skin.name = (material as Material).name;
    skins.push(skin);
  }
  const skeleton = new Skeleton(bones as never[]);
  for (const skin of skins) {
    scene.add(skin);
    skin.bind(skeleton, new Matrix4());
    skin.skeleton.update();
    skin.computeBoundingBox();
    skin.computeBoundingSphere();
    skin.boundingSphere!.radius *= 1.3; // legs swing out of the rest pose
    skin.userData.rigid = bones.map((b) => all.indexOf(b)); // where each bone sits in the model's traversal order
  }
  tail?.idle.forEach((idle, k) => (bones[k].rotation.x = idle));
  for (const o of hidden) o.layers.set(MEASURED_ONLY);
  scene.userData.rigid = true;
}

/**
 * A mineral field as one mesh per material (4 draw calls instead of 16, 30 fields on a map). The small geodes
 * come after the main cluster, the first to be mined out last of all, so mining shortens what is drawn: with k
 * small geodes left, each mesh draws `userData.geodeCounts[k]` indices.
 */
function mergeGeodes(scene: Group): Group {
  scene.updateMatrixWorld(true);
  const order = ['', 'geode_c', 'geode_b', 'geode_a'];
  const parts = new Map<Material, BufferGeometry[][]>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    let p: Object3D | null = o;
    while (p && !order.includes(p.name)) p = p.parent;
    const slot = Math.max(0, order.indexOf(p?.name ?? ''));
    // Floats throughout (the packed models quantise normals), placed where the node puts them.
    const g = worldCopy(o);
    const slots = parts.get(o.material as Material) ?? parts.set(o.material as Material, [[], [], [], []]).get(o.material as Material)!;
    slots[slot].push(g);
  });
  const field = new Group();
  const one = oneGeode(parts);
  if (one) {
    field.add(one);
    return field;
  }
  for (const [material, slots] of parts) {
    // Only the attributes every part has (the main cluster carries a second UV set nothing reads).
    const all = slots.flat();
    for (const g of all) for (const name of Object.keys(g.attributes)) if (!all.every((h) => h.getAttribute(name))) g.deleteAttribute(name);
    const geo = mergeGeometries(all);
    if (!geo) return scene; // parts that do not match: keep the model as it is
    const counts = [0, 0, 0, 0];
    let n = 0;
    slots.forEach((list, k) => {
      for (const g of list) n += g.index ? g.index.count : g.getAttribute('position').count;
      counts[k] = n;
    });
    const mesh = new Mesh(geo, material);
    mesh.userData.geodeCounts = counts;
    field.add(mesh);
  }
  return field;
}

/**
 * A field's four stone materials (rock, band, lining, core: the same but for their colour, roughness and glow) as one
 * mesh: each material's colour multiplied into its vertex colours, its roughness and glow carried by its vertices, so
 * every pixel is worked out as before. Slot by slot (main cluster, then each small geode), all materials together, so
 * mining still shortens what is drawn (`geodeCounts`). One draw call a pass instead of four, 30 to 60 fields on a map.
 * The stone's rock texture (a colour map and a normal map, one per model, on the shell's material only) is shared:
 * every other face's UVs sit on a white, flat corner of it. Undefined when the materials differ in more than that:
 * one mesh per material, as before.
 */
export function oneGeode(parts: Map<Material, BufferGeometry[][]>): Mesh | undefined {
  const mats = [...parts.keys()] as MeshStandardMaterial[];
  const same = (k: keyof MeshStandardMaterial) => mats.every((m) => m[k] === mats[0][k]);
  const textured = mats.find((m) => m.map);
  const shared = (k: 'map' | 'normalMap') => mats.every((m) => !m[k] || m[k]!.source === textured?.[k]?.source);
  if (!mats.every((m) => m instanceof MeshStandardMaterial && !m.emissiveMap && !m.roughnessMap && !m.aoMap) || !shared('map') || !shared('normalMap')) return undefined;
  if (!(['metalness', 'side', 'flatShading', 'transparent', 'opacity', 'envMapIntensity', 'alphaTest', 'onBeforeCompile'] as const).every(same)) return undefined;
  const ordered: BufferGeometry[] = [];
  const counts = [0, 0, 0, 0];
  let n = 0;
  for (let k = 0; k < 4; k++) {
    for (const m of mats) {
      for (const g of parts.get(m)![k]) {
        const count = g.getAttribute('position').count;
        const vc = m.vertexColors ? (g.getAttribute('color') as BufferAttribute | undefined) : undefined;
        const color = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          color[i * 3] = m.color.r * (vc ? vc.getX(i) : 1);
          color[i * 3 + 1] = m.color.g * (vc ? vc.getY(i) : 1);
          color[i * 3 + 2] = m.color.b * (vc ? vc.getZ(i) : 1);
        }
        g.setAttribute('color', new BufferAttribute(color, 3));
        const surface = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) surface.set([m.roughness, m.emissive.r * m.emissiveIntensity, m.emissive.g * m.emissiveIntensity, m.emissive.b * m.emissiveIntensity], i * 4);
        g.setAttribute('aSurface', new BufferAttribute(surface, 4));
        ordered.push(g);
        n += g.index ? g.index.count : count;
      }
    }
    counts[k] = n;
  }
  for (const g of ordered) for (const name of Object.keys(g.attributes)) if (!ordered.every((h) => h.getAttribute(name))) g.deleteAttribute(name);
  const geo = mergeGeometries(ordered);
  if (!geo) return undefined;
  const material = (textured ?? mats[0]).clone();
  material.name = 'geode';
  material.color.set(0xffffff);
  material.emissive.set(0);
  material.vertexColors = true;
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = `attribute vec4 aSurface;\nvarying vec4 vSurface;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface;')}`;
    sh.fragmentShader = `varying vec4 vSurface;\n${sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;').replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vSurface.yzw;')}`;
  };
  const mesh = new Mesh(geo, material);
  mesh.userData.geodeCounts = counts;
  return mesh;
}

/**
 * Keeps a rigged character over its own feet. Some Meshy clips carry the hips well off the origin (the Archer's
 * stance by 0.3 tile), so the body was drawn beside its selection ring and its click zone. Each clip's hips are
 * shifted, on the ground plane only, so that on average they stand where they rest; a clip's own sway is kept.
 * The death clip takes the idle's shift, so the fall starts where the body stood.
 */
function centerHips(character: Group, clips: AnimationClip[]): void {
  const hips = character.getObjectByName('Hips');
  if (!hips?.parent) return;
  character.updateMatrixWorld(true);
  const up = new Vector3(0, 1, 0).transformDirection(hips.parent.matrixWorld.clone().invert()).normalize();
  const shift = (clip: AnimationClip): Vector3 | undefined => {
    const track = clip.tracks.find((t) => t.name === `${hips.name}.position`);
    if (!track) return undefined;
    const n = track.values.length / 3;
    const d = new Vector3();
    for (let i = 0; i < n; i++) d.add(new Vector3().fromArray(track.values, i * 3));
    d.divideScalar(n).sub(hips.position);
    return d.addScaledVector(up, -d.dot(up));
  };
  const apply = (clip: AnimationClip, d: Vector3): void => {
    const track = clip.tracks.find((t) => t.name === `${hips.name}.position`)!;
    for (let i = 0; i < track.values.length; i += 3) {
      track.values[i] -= d.x;
      track.values[i + 1] -= d.y;
      track.values[i + 2] -= d.z;
    }
  };
  const idle = clips.find((c) => c.name === CLIP.idle);
  const idleShift = idle && shift(idle);
  for (const clip of clips) {
    const d = clip.name === CLIP.die ? idleShift : shift(clip);
    if (d && clip.tracks.some((t) => t.name === `${hips.name}.position`)) apply(clip, d);
  }
}

/**
 * Puts the weapon in the character's right hand, posed as in the idle clip: a rifle's barrel points at
 * the left hand, a pole stands up and forward, a drill points down. Parented to the hand bone, it follows every animation.
 */
export function arm(character: Group, clips: AnimationClip[], weapon: Group, grip: Grip, big = 1, rim = true): void {
  const stance = clips.find((c) => c.name === 'idle');
  const right = character.getObjectByName('RightHand');
  const left = character.getObjectByName('LeftHand');
  if (!stance || !right || !left) return;
  const mixer = new AnimationMixer(character);
  mixer.clipAction(stance).play();
  mixer.update(0);
  character.updateMatrixWorld(true);
  weapon.position.copy(right.getWorldPosition(new Vector3()));
  const fore = character.getObjectByName('RightForeArm');
  // staff: in the palm, a hand's breadth on from the wrist along the forearm, not at the wrist joint, and against the palm,
  // which faces in toward the body (its arm held at a right angle, tools/meshy/druidebras.py; the user 15/12)
  if (grip === 'staff' && fore) {
    const along = weapon.position.clone().sub(fore.getWorldPosition(new Vector3())).normalize();
    const inward = along.clone().cross(new Vector3(0, 1, 0)).normalize();
    if (inward.dot(character.getWorldPosition(new Vector3()).sub(weapon.position)) < 0) inward.negate();
    weapon.position.addScaledVector(along, 0.07 * character.scale.x).addScaledVector(inward, 0.03 * character.scale.x);
  }
  weapon.scale.setScalar(character.scale.x * big);
  const aim = { rifle: left.getWorldPosition(new Vector3()), hast: left.getWorldPosition(new Vector3()), pole: weapon.position.clone().add(new Vector3(0, 1, 0.45)), staff: weapon.position.clone().add(new Vector3(0, 1, 0.06)), drill: weapon.position.clone().add(new Vector3(0, -1, 0.35)) };
  // Its point along +Z (prop.py), in its own units, measured while it is only moved and scaled: a drilling Serf puts it
  // on the ground (units.ts, holdBit).
  weapon.updateMatrixWorld(true);
  weapon.name = 'held';
  weapon.userData.tip = (new Box3().setFromObject(weapon, true).max.z - weapon.position.z) / weapon.scale.z;
  weapon.lookAt(aim[grip]);
  // Gripped in the fist where the body says so: its `fistgrip` node lies in the closed fingers with the weapon's own
  // frame, +Z the haft's way (tools/meshy/poigne.mjs, fist.py), not hung on the wrist (the user 21/12 for the scie-masse:
  // « tenue en main, et pas accrochée en biais au bracelet »; 25/12 for the others).
  const hold = character.getObjectByName('fistgrip');
  if (hold) {
    hold.getWorldPosition(weapon.position);
    hold.getWorldQuaternion(weapon.quaternion);
  }
  // `rim`: not for the Humans' (the user 25/12): seen edge-on by the high camera, whole faces of their weapons went white.
  weapon.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = true;
    if (rim) rimLight(o.material as Material, 0.45);
  });
  weapon.updateMatrixWorld();
  if (grip === 'staff') {
    // Kept standing as here whatever the hand does (units.ts standStaff): its turn in the character's frame.
    character.userData.staffFrame = true;
    weapon.userData.stand = character.getWorldQuaternion(new Quaternion()).invert().multiply(weapon.quaternion).toArray();
  }
  right.attach(weapon);
  // Its pose in the hand, to go back to when a drilling pose let it go.
  weapon.userData.rest = [...weapon.position.toArray(), ...weapon.quaternion.toArray()];
  mixer.stopAllAction();
}

/** A body of revolution standing on y = 0, flattened against the back (the model faces +Z). */
function vessel(profile: number[][], k: number, material: Material, segments: number): Mesh {
  const m = new Mesh(new LatheGeometry(profile.map(([r, y]) => new Vector2(r * k, y * k)), segments), material);
  m.scale.set(0.85, 1, 0.72);
  return m;
}

/** A ring round the carrier at height `y` (a band, a strap), as flattened as the carrier. */
function band(r: number, y: number, tube: number, k: number, material: Material): Mesh {
  const m = new Mesh(new TorusGeometry(r * k, tube * k, 4, 16), material);
  m.rotation.x = Math.PI / 2;
  m.position.y = y * k;
  m.scale.set(0.85, 0.72, 1);
  return m;
}

/**
 * The Serf's back carrier, as on its board but in riveted sheet metal: the steel and brass of its jackhammer with a
 * small glowing cyan cell. Its load, a heap
 * of the field's glowing ore named `cargo`, shows only while the Serf carries (render/units.ts). Its two straps are part of
 * the body (tools/meshy/poigne.mjs straps, which places the carrier as here). Placed as the idle clip holds the body, then parented to the
 * upper spine: it bends with the drill pose, walks, falls and darkens (toCorpse) with the body.
 */
/** A piece drawn in the body's own frame (727, the Alchimiste's goggles) set on its head bone, as 'researched': hidden
 * until its research is (showResearched). The body in the pose its file opens in, the one the piece was drawn on. */
function wear(character: Group, piece: Group): void {
  const head = character.getObjectByName('Head');
  if (!head) return;
  piece.name = 'researched';
  piece.visible = false;
  character.updateMatrixWorld(true);
  character.add(piece);
  head.attach(piece);
}

function backBasket(character: Group, clips: AnimationClip[]): void {
  const spine = character.getObjectByName('Spine');
  const stance = clips.find((c) => c.name === 'idle');
  if (!spine || !stance) return;
  const mixer = new AnimationMixer(character);
  mixer.clipAction(stance).play();
  mixer.update(0);
  character.updateMatrixWorld(true);
  const height = new Box3().setFromObject(character, true).getSize(new Vector3()).y;
  const k = (height / 0.72) * 1.3; // drawn for a 0.72 Serf, then larger (the user 25/12: « augmenter la taille du piqueur et de la hotte »)
  const brass = mat(0xb08a3a, { metalness: 0.8, roughness: 0.35 });
  const carrier = new Group();
  carrier.name = 'basket';
  const steel = mat(0x9ca2a8, { metalness: 0.6, roughness: 0.45, flatShading: true, side: DoubleSide });
  carrier.add(vessel([[0, 0], [0.068, 0], [0.072, 0.01], [0.09, 0.19], [0.095, 0.2]], k, steel, 8));
  carrier.add(band(0.074, 0.03, 0.009, k, brass), band(0.092, 0.185, 0.01, k, brass));
  // Rivets along the upper band: half balls laid flat on the wall's edges (0.086, its radius at that height, and its slope),
  // so none floats off it nor shows inside (the user, 29/12).
  for (let n = 0; n < 8; n++) {
    const out = new Vector3(Math.cos((n / 8) * Math.PI * 2), -0.08, Math.sin((n / 8) * Math.PI * 2)).normalize();
    const rivet = new Mesh(new SphereGeometry(0.006 * k, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2), brass);
    rivet.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), out);
    rivet.position.set(out.x * 0.086 * 0.85, 0.15, out.z * 0.086 * 0.72).addScaledVector(out, -0.0004).multiplyScalar(k);
    carrier.add(rivet);
  }
  // A small power cell on the outside of its back, a touch of the jackhammer's cyan, not a lantern.
  const cell = new Mesh(new CapsuleGeometry(0.009 * k, 0.045 * k, 3, 8), mat(0x3ccbe8, { emissive: 0x1fa8d8, emissiveIntensity: 0.55, roughness: 0.3 }));
  // It lies along the wall (its radius 0.071 + 0.1 y, as flattened as the carrier), its two caps just biting into it.
  const lay = (m: Mesh, y: number): void => (m.position.set(0, y * k, -((0.071 + 0.1 * y) * 0.72 + 0.0082) * k), void (m.rotation.x = -Math.atan(0.072)));
  lay(cell, 0.1);
  carrier.add(cell);
  for (const y of [0.07, 0.13]) {
    const cap = new Mesh(new CylinderGeometry(0.012 * k, 0.012 * k, 0.008 * k, 8), brass);
    lay(cap, y);
    carrier.add(cap);
  }
  // The load: lumps of the field's glowing ore heaped above the rim, high enough to show over the shoulders.
  const cargo = new Group();
  cargo.name = 'cargo';
  const top = 0.2;
  const lumps: [number, number, number, number][] = [[0, 0.015, 0, 0.055], [0.04, 0, 0.02, 0.042], [-0.04, 0, -0.015, 0.04], [0.012, 0.05, -0.01, 0.04], [-0.02, 0.01, 0.035, 0.034], [0.02, 0.03, 0.03, 0.03]];
  for (const [x, y, z, r] of lumps) {
    const lump = new Mesh(new IcosahedronGeometry(r * k, 0), ore);
    lump.position.set(x * k, (top + y) * k, z * k);
    lump.rotation.set(x * 40, y * 30, z * 50);
    cargo.add(lump);
  }
  cargo.visible = false;
  carrier.add(cargo);
  // On the back, between the shoulder blades and the waist, its top tipped back a little.
  const at = spine.getWorldPosition(new Vector3());
  carrier.position.set(at.x, at.y - 0.19 * height, at.z - 0.115 * height);
  carrier.rotation.x = -0.18;
  // Its front wall and bands laid against the cloth, seen from behind, never in his back (the user 25/12: « La hotte ne
  // devrait pas lui rentrer dans le dos »).
  const wall = (y: number): number => (0.072 + 0.115 * y + 0.01) * 0.72 * k;
  const behind = new Raycaster();
  for (const y of [0, 0.05, 0.1, 0.15, 0.2]) for (const x of [-0.03, 0, 0.03]) {
    behind.set(new Vector3(at.x + x * k, carrier.position.y + y * k, at.z - height), new Vector3(0, 0, 1));
    const back = behind.intersectObject(character, true).find((hit) => hit.object instanceof SkinnedMesh)?.point.z;
    if (back !== undefined) carrier.position.z = Math.min(carrier.position.z, back + 0.18 * y * k - wall(y) * Math.sqrt(1 - (x / 0.1) ** 2) - 0.004 * height);
  }
  mergeByMaterial(cargo);
  // The carrier (steel, brass, the cell's glow) as one mesh in its own space: one draw a pass instead of three, 20 to 40
  // Serfs a side. The load stays apart (shown only while it carries).
  const pieces = carrier.children.filter((o): o is Mesh => o instanceof Mesh);
  const one = oneSurface(pieces.map((o): [Mesh, Matrix4] => (o.updateMatrix(), [o, o.matrix])));
  if (one) {
    carrier.remove(...pieces);
    carrier.add(one);
  } else mergeByMaterial(carrier);
  carrier.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });
  carrier.updateMatrixWorld(true);
  spine.attach(carrier);
  mixer.stopAllAction();
}

/**
 * The group's direct mesh children that share a material made into one mesh, each part's place baked into its
 * vertices: one draw per material, not one per rivet (each mesh is drawn four times a frame: shadow, colour, mask and
 * normals for the ink lines).
 */
function mergeByMaterial(group: Object3D): void {
  const parts = new Map<Material, Mesh[]>();
  for (const o of group.children) if (o instanceof Mesh && !(o instanceof SkinnedMesh) && !Array.isArray(o.material)) (parts.get(o.material) ?? parts.set(o.material, []).get(o.material)!).push(o);
  for (const [material, list] of parts) {
    if (list.length < 2) continue;
    const geos = list.map((o) => (o.updateMatrix(), o.geometry.clone().applyMatrix4(o.matrix)));
    for (const g of geos) for (const name of Object.keys(g.attributes)) if (!geos.every((h) => h.getAttribute(name))) g.deleteAttribute(name);
    const geo = mergeGeometries(geos);
    if (!geo) continue; // parts that do not match: left as they are
    const merged = new Mesh(geo, material);
    merged.castShadow = list[0].castShadow;
    merged.receiveShadow = list[0].receiveShadow;
    group.remove(...list);
    group.add(merged);
  }
}

const surfaceMaterials = new Map<string, MeshStandardMaterial>();
/** A material oneSurface can carry in vertex attributes: a colour, roughness, metalness and glow, nothing more. */
const plain = (m: Material | Material[]): m is MeshStandardMaterial =>
  m instanceof MeshStandardMaterial && !m.map && !m.normalMap && !m.emissiveMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.alphaMap && !m.transparent && m.visible && !Object.hasOwn(m, 'onBeforeCompile');
/**
 * A copy of the material keeps its shader and program key: a clone drops them, and a building site's cut copies
 * (units.ts, prewarm.ts) then lost each vertex's colour, roughness, metalness and glow. Copies of copies too.
 */
function carryShader<M extends Material>(m: M): M {
  const clone = m.clone.bind(m);
  m.clone = () => carryShader(Object.assign(clone(), { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey }));
  return m;
}
/**
 * Parts of plain materials (a colour, roughness, metalness and glow each; no texture, no shader of their own) as one
 * mesh: each part's colour carried by its vertices, its roughness, metalness and glow by an attribute, so every pixel
 * is worked out as before in one draw a pass. Each part comes with the matrix that puts it in the merged mesh's space.
 * A flat-shaded part keeps its facets (its normals baked flat); a double-sided one makes the whole mesh double-sided.
 * The material's own emissive stays added on top, so a hit's flash (views.ts hitTint) still lights it.
 * Undefined when a part's material is more than that: the caller keeps its meshes. `key` names a family of merged
 * models sharing one material, which `dress` gives its shader hooks (weathering, rim) once. `litBare`: the glowing
 * parts go without the family's weathering, as weather() leaves a lit material alone.
 */
export function oneSurface(parts: [Mesh, Matrix4][], key = '', dress?: (m: MeshStandardMaterial) => void, litBare = false): Mesh | undefined {
  // Skins merge only bound to one skeleton (a god's made-up one, godrig.ts procRig): its bones move each vertex as before.
  const skeleton = parts[0]?.[0] instanceof SkinnedMesh ? parts[0][0].skeleton : undefined;
  if (parts.length < 2 || !parts.every(([o]) => plain(o.material) && (o instanceof SkinnedMesh ? o.skeleton === skeleton : !skeleton))) return undefined;
  const geos = parts.map(([o, matrix]) => {
    const m = o.material as MeshStandardMaterial;
    let g = o.geometry.clone().applyMatrix4(matrix);
    g = g.index ? g.toNonIndexed() : g;
    if (m.flatShading) g.computeVertexNormals(); // unindexed: each face's own normal
    const n = g.getAttribute('position').count;
    const vc = m.vertexColors ? (g.getAttribute('color') as BufferAttribute | undefined) : undefined;
    const color = new Float32Array(n * 3);
    const surface = new Float32Array(n * 4);
    const glow = m.emissive.clone().multiplyScalar(m.emissiveIntensity).toArray();
    const weathers = litBare && m.emissive.getHex() !== 0 ? 0 : 1; // weather() leaves a lit material alone
    for (let i = 0; i < n; i++) {
      color.set([m.color.r * (vc ? vc.getX(i) : 1), m.color.g * (vc ? vc.getY(i) : 1), m.color.b * (vc ? vc.getZ(i) : 1)], i * 3);
      surface.set([m.roughness, m.metalness, weathers, 0], i * 4);
    }
    const out = new BufferGeometry();
    out.setAttribute('position', g.getAttribute('position'));
    out.setAttribute('normal', g.getAttribute('normal'));
    out.setAttribute('color', new BufferAttribute(color, 3));
    out.setAttribute('aSurface', new BufferAttribute(surface, 4));
    out.setAttribute('aGlow', new BufferAttribute(new Float32Array(n * 3).map((_, i) => glow[i % 3]), 3));
    if (skeleton) for (const name of ['skinIndex', 'skinWeight']) out.setAttribute(name, g.getAttribute(name));
    return out;
  });
  const geo = mergeGeometries(geos);
  if (!geo) return undefined;
  const side = parts.some(([o]) => (o.material as Material).side === DoubleSide) ? DoubleSide : (parts[0][0].material as Material).side;
  // One material per family and side: one program.
  let material = surfaceMaterials.get(`${key}${side}`);
  if (!material) {
    // Its own roughness and metalness are unused: its shader reads each vertex's.
    material = new MeshStandardMaterial({ vertexColors: true, side, roughness: 0.6, metalness: 0.4 });
    material.name = 'surface';
    material.userData.surface = true; // views.ts stoneOf: a statue's copy drops the vertices' colours
    dress?.(material);
    const prev = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : undefined;
    const prevKey = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (sh, r) => {
      prev?.call(material, sh, r);
      sh.uniforms.surfaceGrey = { value: 0 }; // 1 on a corpse's copy (views.ts toCorpse)
      sh.uniforms.surfaceGlow = { value: 1 }; // 0 on a corpse's and on a hit flash's (views.ts hitTint)
      sh.vertexShader = `attribute vec4 aSurface;\nattribute vec3 aGlow;\nvarying vec4 vSurface;\nvarying vec3 vGlow;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface;\nvGlow = aGlow;')}`;
      sh.fragmentShader = `varying vec4 vSurface;\nvarying vec3 vGlow;\nuniform float surfaceGrey;\nuniform float surfaceGlow;\n${sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
        // The family's weathering (dress) only on the parts it would have worn it on (`litBare`; else on them all).
        .replace(/\* weatherAmount\b/g, '* weatherAmount * vSurface.z')
        // The glow times the material's colour (white): a corpse's grey copy (views.ts toCorpse) dims it with the rest.
        .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + vGlow * diffuse * surfaceGlow;')
        // A corpse: each part in the grey of its own colour and its glow out, as its parts' dulled copies were.
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuse * dot(vColor.rgb, vec3(0.3, 0.59, 0.11)), surfaceGrey);')}`;
    };
    material.customProgramCacheKey = () => `surface-${prevKey()}`;
    surfaceMaterials.set(`${key}${side}`, carryShader(material));
  }
  let mesh: Mesh;
  if (skeleton) {
    const first = parts[0][0] as SkinnedMesh;
    const skin = new SkinnedMesh(geo, material);
    skin.bindMode = first.bindMode;
    skin.bind(skeleton, first.bindMatrix);
    Object.assign(skin.userData, first.userData);
    skin.computeBoundingBox();
    skin.computeBoundingSphere();
    skin.boundingSphere!.radius *= 1.3; // limbs swing out of the rest pose, as procRig widens its skins
    mesh = skin;
  } else mesh = new Mesh(geo, material);
  mesh.castShadow = parts.some(([o]) => o.castShadow);
  mesh.receiveShadow = parts.some(([o]) => o.receiveShadow);
  return mesh;
}

/**
 * A static group's parts of plain materials (oneSurface) as one mesh at the group's origin; the team's parts
 * (team, team_glow, team_canvas: model() swaps their materials), the textured ones and those under a node named by
 * `keep` (parts that move or are looked up by name) stay apart.
 */
function mergePlain(group: Object3D, keep?: RegExp, key?: string, dress?: (m: MeshStandardMaterial) => void, litBare = false): void {
  group.updateMatrixWorld(true);
  const into = group.matrixWorld.clone().invert();
  const kept = (o: Object3D | null): boolean => !!o && o !== group && (!!keep?.test(o.name) || kept(o.parent));
  const meshes: Mesh[] = [];
  group.traverse((o) => o instanceof Mesh && !(o instanceof SkinnedMesh) && !Array.isArray(o.material) && !o.children.length && !kept(o) && !/^team|^tag$|^meshy$/.test(o.material.name) && meshes.push(o));
  const one = oneSurface(meshes.map((o) => [o, into.clone().multiply(o.matrixWorld)]), key, dress, litBare);
  if (!one) return;
  for (const o of meshes) o.removeFromParent();
  group.add(one);
}

/**
 * Each node's own plain parts (a glTF mesh's primitives, one per material) as one mesh in its place (oneSurface), so
 * a node that moves keeps moving all its parts; the others (textured, see-through, the team's) stay apart.
 */
function mergeEachNode(root: Object3D, key: string, dress: (m: MeshStandardMaterial) => void): void {
  const nodes = new Set<Object3D>();
  root.traverse((o) => o instanceof Mesh && o.parent && nodes.add(o.parent));
  for (const node of nodes) {
    const parts = node.children.filter((o): o is Mesh => o instanceof Mesh && !(o instanceof SkinnedMesh) && !o.children.length && plain(o.material) && !/^team|^tag$|^meshy$/.test(o.material.name));
    // litBare: weather() left the lit parts alone
    const one = oneSurface(parts.map((o) => [o, (o.updateMatrix(), o.matrix)]), key, dress, true);
    if (!one) continue;
    for (const o of parts) o.removeFromParent();
    node.add(one);
  }
}

/**
 * A Blender Dieux model's or Isdaris unit's plain parts (oneSurface) as one mesh at its origin, weathered and rimmed as
 * the loader did each material (the glowing parts unweathered, as weather() left them). A god's skins, after procRig,
 * merge on its skeleton: the Nain's 31 parts, Thor's 17 materials, a Protecteur's 12, a Béhémoth's 6 come to a few
 * draws. The team's parts, the textured and the see-through ones stay apart.
 */
/**
 * The Dieux buildings' lights (ether, sun, glowing door and leaves) and their see-through veils, dimmed: under the bloom
 * they haloed the whole camp and blurred it (the user's remark, 0.9.203). Before mergeBlender, which bakes the glow.
 */
const GOD_GLOW = 0.45;
/** How much of its inner light the Esprit keeps (models.ts load). */
const ESPRIT_CORE = 0.4;
const GOD_VEIL = 0.4;
/**
 * The Porte d'Asgaard, dimmer still (the user, 03/12: too showy, too many haloes): its ether at 0.25 more, its veils at
 * 0.35 more, its braziers' veils of flame gone (one draw less). Its near-white marble (0.81) in the sun passed the
 * bloom's threshold (post.ts, 0.9) and haloed the whole Porte (the user, 03/12, v2): toned down and matte, as the
 * Isdaris marble (0.9.173), and its gold's glint dulled. Its shape untouched.
 */
type Sober = { glow: number; veil: number; drop: RegExp; tone: Record<string, [scale: number, roughness: number]> };
const SOBER: Record<string, Sober> = {
  // the Centre K: matte, its colour kept; its steel caught a pale sheen on the arm and claw (the user 20/12: « il y a
  // toujours un reflet et un liseré blanc »; the liseré was the rim, NO_RIM)
  centrek: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [1, 0.9] } },
  asgaard: { glow: 0.25, veil: 0.35, drop: /^sun_veil$/, tone: { marble: [0.6, 0.9], marble2: [0.75, 0.9], gold: [0.8, 0.65], socle: [0.72, 0.95] } },
  // the Temple and the Extracteur (04/12): their white marble haloed in the bloom as the Porte's did
  temple: { glow: 1, veil: 1, drop: /(?!)/, tone: { body: [0.78, 0.9], meshy: [0.58, 0.9] } },
  puitsdivin: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.85, 0.9] } },
  // the Antre's pale limestone: its top haloed in the bloom at 0.85
  antre: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.65, 0.9] } },
  // the Temple primordial's white marble, as the Antre's limestone
  primordial: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.65, 0.9] } },
  // the Artefacterie's basalt, painted light and all for the game's own light (539): its colour as it is, matte
  artefacterie: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [1, 0.9] } },
  // the Branche of track B (534): its ivory bark, baked full, haloed in the sun's bloom; the blue cloth darker with it
  // planted, a building: its bark's tone is applied twice (its skins, then dimGodGlow), so its square root, to match
  // the walking one's (the vigie 23/12: the wood and hands lightened as the planted tree took the walker's place)
  branche: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.906, 0.9], branche_feuilles: [0.75, 0.8] } },
  branchemob: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.82, 0.9], branche_feuilles: [0.75, 0.8] } },
  // the Protecteur of 589, the Branche's make: toned as the Branche, planted and walking
  protecteur: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.906, 0.9], branche_feuilles: [0.75, 0.8] } },
  protecteurmob: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.82, 0.9], branche_feuilles: [0.75, 0.8] } },
  // the Fontaine du Nil's ivory sand: its rock (meshy) and its slabs and ground (fontaine_sol) alike, matte
  fontaine: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.9, 0.92], fontaine_sol: [0.9, 0.92] } },
};
function dimGodGlow(scene: Object3D, type: string): void {
  const sober = SOBER[type];
  const done = new Set<Material>();
  const dropped: Mesh[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (sober && [o.material].flat().some((m) => sober.drop.test(m.name))) return void dropped.push(o);
    for (const m of [o.material].flat() as MeshStandardMaterial[]) {
      if (done.has(m) || !m.isMeshStandardMaterial) continue;
      done.add(m);
      if (m.emissive.getHex() !== 0) m.emissiveIntensity *= GOD_GLOW * (sober?.glow ?? 1);
      if (m.transparent) m.opacity *= GOD_VEIL * (sober?.veil ?? 1);
      const tone = sober?.tone[m.name];
      if (tone) m.color.multiplyScalar(tone[0]), (m.roughness = tone[1]);
    }
  });
  for (const o of dropped) o.removeFromParent();
}

function mergeBlender(scene: Object3D, kind: string, amount: number, rim: number): void {
  scene.updateMatrixWorld(true);
  const into = scene.matrixWorld.clone().invert();
  const meshes: Mesh[] = [];
  // Parts under a turning node (`spin_*`: the Discobole's wheel, the Drone protecteur's plates) keep moving on their own.
  const turns = (o: Object3D | null): boolean => !!o && (/^spin_/.test(o.name) || turns(o.parent));
  scene.traverse((o) => o instanceof Mesh && !o.children.length && plain(o.material) && !/^team|^tag$|^meshy$/.test(o.material.name) && !turns(o) && meshes.push(o));
  // One mesh per side: merged with single-sided parts, a double-sided one showed their back faces through a
  // see-through unit (a god under a Manteau).
  for (const side of new Set(meshes.map((o) => (o.material as Material).side))) {
    const part = meshes.filter((o) => (o.material as Material).side === side);
    // Without a rim, a material of its own: the family's is shared, and lit at its edge.
    const one = oneSurface(part.map((o) => [o, into.clone().multiply(o.matrixWorld)]), `blender-${kind}${rim ? '' : '-norim'}`, (m) => ((m.userData.asParts = true), weather(m, amount), rim && rimLight(m, rim)), true);
    if (!one) continue;
    for (const o of part) o.removeFromParent();
    scene.add(one);
  }
}

/**
 * Rodin Low Poly's 'Shaded' export paints a prop in its emissive map over a black base colour: lit by nothing, a
 * carbine read white. Moved into the base colour, it shades like the body that holds it.
 */
function litProp(m: MeshStandardMaterial): void {
  if (m.map || !m.emissiveMap) return;
  m.map = m.emissiveMap;
  m.emissiveMap = null;
  m.color.set(0xffffff);
  m.emissive.set(0);
  m.needsUpdate = true;
}

/** Turns a bone, about its own head, so that the world direction `from` comes onto `to`. */
export function turnBone(bone: Object3D, from: Vector3, to: Vector3): void {
  const turn = TURN_Q.setFromUnitVectors(from.normalize(), to.normalize()); // the turn, in the world
  const world = bone.getWorldQuaternion(TURN_R).premultiply(turn); // the bone's new world rotation
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(world));
}
const [TURN_Q, TURN_R] = [new Quaternion(), new Quaternion()];

type Hold = {
  /** How far the shield's back stands off the wrist (model units, before the character's scale): the fist closes on its grip. */
  clear: number;
  /** The upper arm and the forearm, in the torso's own axes (left, up, front). */
  arm: [Vector3, Vector3];
  /** How far the shield's face turns from the front to the left (rad). */
  turn: number;
  /** How far its top leans back to his shoulder (rad). */
  lean: number;
  /** How far its middle hangs from the elbow's height down to the fist's (0 to 1). */
  drop: number;
};
/**
 * The two ways he carries it. `guard`, walking and striking: the upper arm down along the ribs, the forearm level and
 * forward, the elbow bent square, as a legionary holds a scutum by its middle grip. `rest`, standing: the elbow back,
 * the forearm falling, the board nearer and a little leant (the user 27/12: « En position de repos, il n'est pas obligé
 * de le tenir aussi droit et loin de son corps »).
 */
const HOLDS: Record<'guard' | 'rest', Hold> = {
  guard: { clear: 0.1, arm: [new Vector3(0.42, -0.88, 0.25), new Vector3(0.3, 0.05, 1)], turn: 0.45, lean: 0, drop: 0 },
  rest: { clear: 0.065, arm: [new Vector3(0.45, -0.88, -0.25), new Vector3(0.15, -0.4, 0.9)], turn: 0.75, lean: 0.14, drop: 0.5 },
};
const BRACED = ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'];

/**
 * A shield on the left arm, upright along the torso (the user 27/12: « Le bouclier doit être droit par rapport au
 * corps »), its middle at the bent elbow's height, before the fist. The arm keeps one pose over every clip but the idle
 * one (HOLDS, holdShield): swung by the walk, it went through the board or leaned it. The board comes from prop.py
 * (longest side along +Z, its thinnest across the face).
 */
export function brace(character: Group, clips: AnimationClip[], board: Group, still = 0): void {
  const stance = clips.find((c) => c.name === 'idle');
  const [hips, neck, right, ...arm] = ['Hips', 'neck', 'RightArm', ...BRACED].map((n) => character.getObjectByName(n));
  if (!stance || !hips || !neck || !right || arm.length < 4 || arm.some((b) => !b)) return;
  const mixer = new AnimationMixer(character);
  mixer.clipAction(stance).play();
  mixer.update(still); // the moment he holds (standStill)
  character.updateMatrixWorld(true);
  const [, upper, fore, hand] = arm as Object3D[];
  const at = (o: Object3D) => o.getWorldPosition(new Vector3());
  // The torso's axes: up its spine, across its shoulders, out of its chest.
  const spine = at(neck).sub(at(hips)).normalize();
  const left = at(upper).sub(at(right));
  left.addScaledVector(spine, -left.dot(spine)).normalize();
  const front = new Vector3().crossVectors(left, spine);
  const torso = new Matrix4().makeBasis(left, spine, front);
  board.scale.setScalar(character.scale.x);
  board.updateMatrixWorld(true);
  const box = new Box3().setFromObject(board, true);
  const size = box.getSize(new Vector3());
  // Its axes: tall along Z (prop.py), thin across X or Y; the face looks along the thin one. The Rodin board's painted
  // face looks down its thin axis's negative side (its handle is on the positive one).
  const thin = size.x < size.y ? new Vector3(-1, 0, 0) : new Vector3(0, -1, 0);
  const tall = new Vector3(0, 0, 1);
  const from = new Matrix4().makeBasis(new Vector3().crossVectors(thin, tall), thin, tall).invert();
  board.position.sub(box.getCenter(new Vector3())); // its middle on the holder's origin
  const holder = new Group().add(board);
  holder.name = 'shield';
  const pose = ({ clear, arm: to, turn, lean, drop }: Hold) => {
    [upper, fore].forEach((bone, i) => {
      turnBone(bone, at([fore, hand][i]).sub(at(bone)), to[i].clone().transformDirection(torso));
      bone.updateMatrixWorld(true);
    });
    const face = front.clone().multiplyScalar(Math.cos(turn)).addScaledVector(left, Math.sin(turn));
    const up = spine.clone().multiplyScalar(Math.cos(lean)).addScaledVector(face, -Math.sin(lean));
    face.crossVectors(up, new Vector3().crossVectors(face, up)).normalize();
    const palm = at(hand);
    holder.position.copy(palm).addScaledVector(up, at(fore).sub(palm).dot(up) * (1 - drop)).addScaledVector(face, Math.min(size.x, size.y) / 2 + clear * character.scale.x);
    holder.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(face, up), face, up).multiply(from));
    holder.scale.setScalar(1);
    holder.removeFromParent();
    holder.updateMatrixWorld(true);
    fore.attach(holder);
    return { arm: arm.map((b) => b!.quaternion.toArray()), at: holder.position.toArray(), turn: holder.quaternion.toArray() };
  };
  const rest = pose(HOLDS.rest);
  holder.userData.holds = { rest, guard: pose(HOLDS.guard) };
  // Only once Scie d'assaut is researched (Adrien 23/12: « pas de bouclier sur l'unité standard »; showResearched).
  holder.visible = false;
  mixer.stopAllAction();
}

/**
 * The arm that carries a shown shield put back in its pose (brace), over what the clip just did to it: `rest` (0 to 1),
 * how much of the idle clip plays. On guard it is then turned from the shoulder, board and all, so the board stands
 * along the torso, hips to neck, however the clip bends his back.
 */
export function holdShield(object: Object3D, rest = 0): void {
  const shield = (object.userData.props as Record<string, Object3D | undefined> | undefined)?.shield;
  if (!shield?.visible) return;
  const bones = (object.userData.braced ??= [...BRACED, 'Hips', 'neck'].map((n) => object.getObjectByName(n))) as Object3D[];
  const { guard, rest: ease } = shield.userData.holds;
  BRACED.forEach((_, i) => bones[i].quaternion.fromArray(guard.arm[i]).slerp(TURN_R.fromArray(ease.arm[i]), rest));
  shield.position.fromArray(guard.at).lerp(new Vector3().fromArray(ease.at), rest);
  shield.quaternion.fromArray(guard.turn).slerp(TURN_R.fromArray(ease.turn), rest);
  if (rest === 1) return;
  const [, upper, , , hips, neck] = bones;
  neck.updateWorldMatrix(true, false);
  const board = shield.children[0];
  board.updateWorldMatrix(true, false);
  const up = new Vector3().setFromMatrixColumn(board.matrixWorld, 2).normalize(); // the board's long side
  const spine = neck.getWorldPosition(new Vector3()).sub(hips.getWorldPosition(new Vector3())).normalize();
  turnBone(upper, up, spine.lerp(up, rest));
}

/**
 * Units whose idle clip was a scene of its own (Adrien 25/12: « Animation d'attente à supprimer sur toutes les unités »):
 * the Légionnaire knelt and got up again, the others looked all round with an arm out. The moment (s) of that clip they
 * now hold: standing, their weapon as it was laid on the clip's start.
 */
export const STILL: Record<string, number> = { legionnaire: 5.8, alchimiste: 0, cadavre: 0, druide: 0, serf: 0, seth: 0, soigneur: 0 };
/** Their breath, the only move left: how far the chest tips (radians) and how long it lasts (s). */
const BREATH = { tip: 0.02, s: 3.2 };

/** Makes the idle clip that one pose held, its hips over where they rest, the chest breathing. */
export function standStill(character: Object3D, clips: AnimationClip[], at: number): void {
  const idle = clips.find((c) => c.name === CLIP.idle);
  if (!idle) return;
  const hips = character.getObjectByName('Hips');
  const tracks = idle.tracks.map((t) => {
    const size = t.getValueSize();
    const pose = Array.from((t as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant().evaluate(at)).slice(0, size);
    if (hips?.parent && t.name === `${hips.name}.position`) {
      // back over its feet: centerHips had centred the whole clip, not this moment of it
      const up = new Vector3(0, 1, 0).transformDirection(hips.parent.matrixWorld.clone().invert()).normalize();
      const p = new Vector3().fromArray(pose);
      hips.position.clone().addScaledVector(up, p.sub(hips.position).dot(up)).toArray(pose);
    }
    if (/^Spine02?\.quaternion$/.test(t.name)) {
      const q = new Quaternion().fromArray(pose);
      const beats = [0, 0.25, 0.5, 0.75, 1];
      const keys = beats.flatMap((k) => q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (BREATH.tip / 2) * (Math.cos(k * 2 * Math.PI) - 1))).toArray());
      return new QuaternionKeyframeTrack(t.name, beats.map((k) => k * BREATH.s), keys);
    }
    return new (t.constructor as new (name: string, times: number[], values: number[]) => KeyframeTrack)(t.name, [0], pose);
  });
  clips[clips.indexOf(idle)] = new AnimationClip(CLIP.idle, BREATH.s, tracks);
}

/** How far the Serf at rest turns each bone from the skeleton's own upright pose (radians, about the model's x and z, its
 * y): legs a little closer, one foot half a step ahead and turned out, flat on the ground; his back straighter,
 * its top a little forward under the basket. */
const UPRIGHT: Record<string, [number, number, number]> = {
  Spine: [0.2, 0, 0], LeftUpLeg: [-0.06, 0, -0.1], RightUpLeg: [0.05, 0, 0.1], LeftLeg: [0, 0, 0], RightLeg: [0, 0, 0],
  LeftFoot: [0.06, 0.2, 0.1], RightFoot: [-0.05, -0.1, -0.1], LeftToeBase: [0, 0, 0], RightToeBase: [0, 0, 0],
  Hips: [0, 0, 0], Spine01: [0, 0, 0], Spine02: [-0.14, 0, 0], neck: [-0.1, 0, 0], Head: [0, 0, 0],
};

/** The Serf's idle, held in mid-stride by his clip, on his two feet, his back straight; his arms and breath as they were.
 * The stance he had stays for his blows (CLIP.blow). */
export function standUpright(character: Object3D, clips: AnimationClip[]): void {
  const idle = clips.find((c) => c.name === CLIP.idle);
  if (!idle) return;
  clips.push(Object.assign(idle.clone(), { name: CLIP.blow }));
  character.updateMatrixWorld(true);
  const frame = character.getWorldQuaternion(new Quaternion());
  const bones = Object.keys(UPRIGHT).map((n) => character.getObjectByName(n)).filter((b) => !!b);
  const was = bones.map((b) => b.quaternion.clone());
  // Each turn in the model's axes, whatever the bone's own.
  for (const b of bones) {
    const p = b.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(frame);
    b.quaternion.premultiply(p.clone().multiply(new Quaternion().setFromEuler(new Euler(...UPRIGHT[b.name]))).multiply(p.clone().invert()));
    b.updateWorldMatrix(false, true);
  }
  const hips = character.getObjectByName('Hips');
  for (const t of idle.tracks) {
    const [name, path] = t.name.split('.');
    if (path === 'position' && name === hips?.name) hips.position.toArray(t.values);
    const b = path === 'quaternion' && bones.find((o) => o.name === name);
    if (!b) continue;
    // over each key's first pose: the breath kept
    const first = new Quaternion().fromArray(t.values).invert();
    for (let i = 0; i < t.values.length; i += 4) b.quaternion.clone().multiply(first).multiply(new Quaternion().fromArray(t.values, i)).toArray(t.values, i);
  }
  bones.forEach((b, i) => b.quaternion.copy(was[i]));
  character.updateMatrixWorld(true);
}

/** Frees what a preview copy allocated for itself (its cloned skeletons' bone textures, a placeholder's shapes). */
export function freePreview(object: Object3D): void {
  free(object);
}

/** Whether a type's held props are its research's for this owner (CHARACTERS researched). */
export function hasResearched(world: Pick<World, 'level'>, type: string, owner: number): boolean {
  const researched = CHARACTERS[type]?.researched;
  return !!researched && owner >= 0 && world.level(owner, researched[0]) > 0;
}

/** Puts on a model the props of a research, or those before it: the Légionnaire's scie-masse and shield (brace) once
 * Scie d'assaut is. Asked every frame on the map: its nodes are looked for once. */
export function showResearched(object: Object3D, on: boolean): void {
  const props: Record<string, Object3D | undefined> = (object.userData.props ??= Object.fromEntries(['weapon', 'researched', 'shield'].map((n) => [n, object.getObjectByName(n)])));
  if (props.weapon) props.weapon.visible = !on;
  if (props.researched) props.researched.visible = on;
  if (props.shield) props.shield.visible = on;
}

const GROUND = [new Plane(new Vector3(0, 1, 0), 0)];
/** The planted Branche's roots run on under the ground, which a portrait has not got: cut there. */
function cutAtGround(object: Object3D): void {
  object.traverse((o) => {
    if (!(o instanceof Mesh) || Array.isArray(o.material) || o.material.name === 'branche_feuilles') return;
    const m = o.material as Material, c = owned(m.clone());
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    c.clippingPlanes = GROUND;
    o.material = c;
  });
}

/** A fresh copy of a type's model in a team's colours, with its clips when rigged (HUD portrait). */
export function preview(type: string, owner: number, researched = false): { object: Group; clips: AnimationClip[] } {
  const object = model(type, teamMaterials[owner] ?? teamMaterials[0]);
  if (researched) showResearched(object, true);
  if (type === 'branche') cutAtGround(object);
  return { object, clips: (object.userData.clips as AnimationClip[] | undefined) ?? [] };
}

/** Frames drawn so far (EntityRenderer.sync counts them). */
export const skinClock = { frame: 0 };
/**
 * A made-up skeleton works its bones out and uploads them once a frame: three does it once a render, and the ambient
 * occlusion's normal pass is a render of its own (160 Dieux: 320 bone uploads a frame instead of 160).
 */
function onceAFrame(s: Skeleton): Skeleton {
  let last = -1;
  const update = s.update.bind(s);
  s.update = () => {
    if (last === skinClock.frame) return;
    last = skinClock.frame;
    update();
  };
  return s;
}

/** A copy of a Blender model; `seed` picks its graffiti. */
/** A unit's or building's model; a god gets the trial's own light (render/godshine.ts, `?lueur=`). */
export function model(type: string, team: Material, seed = 0): Group {
  const g = makeModel(type, team, seed);
  if (type === 'reservepsy') for (const c of g.children) (c.position.x += RESERVE_SHIFT), (c.position.z += RESERVE_SHIFT);
  const flying = type === 'conseilitinerant' && g.getObjectByName('itinerant');
  if (flying) flying.visible = true;
  if (isGod(DEFS[type])) godShine(g, type, veinTime);
  if (type === 'thor') hammerAura(g);
  daCamp(g, (DEFS[type] as { faction?: string } | undefined)?.faction, type === 'drone' || type === 'dronecombat');
  return g;
}

function makeModel(type: string, team: Material, seed = 0): Group {
  if (!hasModel(type)) type = LOOKS[type] ?? type;
  const r = rigged.get(type);
  if (r) {
    const g = new Group();
    const character = cloneSkinned(r.scene);
    const k = Math.max(0, teamMaterials.indexOf(team as MeshStandardMaterial));
    character.traverse((o) => {
      if (o instanceof Mesh && o.userData.shield && r.shields) o.material = r.shields[k] ?? r.shields[0];
      if (!(o instanceof SkinnedMesh)) return;
      if (!o.userData.ownPaint) o.material = r.skins[k] ?? r.skins[0];
      o.castShadow = true;
      o.receiveShadow = true;
    });
    g.add(character);
    g.userData.clips = r.clips;
    return g;
  }
  const t = templates.get(type);
  if (!t) return placeholder(type, team);
  const g = t.clone(true);
  if (templateClips.has(type)) g.userData.clips = templateClips.get(type);
  // The Dieux (godrig): a skeleton of its own, its bones cloned out of the scene as the template's.
  rigCopy(t, g);
  if (type === 'branchemob' || type === 'protecteurmob') bakedCopy(g);
  // Z machines (rigidSkin): the copy's skins follow the copy's nodes (the skins come last in the traversal).
  if (t.userData.rigid) {
    const nodes: Object3D[] = [];
    g.traverse((o) => nodes.push(o));
    // One skeleton per copy, shared by its meshes as by the template's: three works it out once a frame.
    const skeletons = new Map<Skeleton, Skeleton>();
    for (const o of nodes) {
      if (!(o instanceof SkinnedMesh && o.userData.rigid)) continue;
      const own = skeletons.get(o.skeleton) ?? skeletons.set(o.skeleton, onceAFrame(new Skeleton((o.userData.rigid as number[]).map((i) => nodes[i]) as never[], o.skeleton.boneInverses))).get(o.skeleton)!;
      o.bind(own, o.bindMatrix);
    }
  }
  let tagIndex = 0;
  const veins: [Mesh, ShaderMaterial][] = [];
  g.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = !o.userData.noShadow;
    o.receiveShadow = true;
    const name = (o.material as Material).name;
    if (name === 'meshy') o.material = meshySkins.get(type)?.[teamMaterials.indexOf(team as MeshStandardMaterial)] ?? o.material;
    o.material = partSkins.get(`${type}:${name}`)?.[teamMaterials.indexOf(team as MeshStandardMaterial)] ?? o.material;
    const ti = teamMaterials.indexOf(team as MeshStandardMaterial);
    // Point 409 (Adrien 20/12): the Robot moissonneur's blue bands wear the player's colour.
    if (name === 'team' || name === 'moissonneur_bleu') o.material = o.geometry.getAttribute('color') ? ((noRim(type) ? teamPaintedBare : teamPainted)[ti] ?? team) : team;
    const map = (o.material as MeshStandardMaterial).map;
    if (name === 'team_canvas' && map) o.material = teamCloth(map, ti);
    if (name === 'team_drapeau') o.material = teamFlag[ti] ?? team;
    if (name === 'team_glow' && teamGlow[ti]) {
      o.material = teamGlow[ti];
      veins.push([o, veinHalo[ti]]);
    }
    if (name === 'team_tuyau' && ti >= 0) o.material = fluidTube(ti, veinTime, VEIN_PULSE);
    if (name === 'team_tuyau_air' && ti < 0) o.visible = false; // (a neutral building: no player's light, its raw mesh would show)
    if (name === 'team_tuyau_air' && ti >= 0) o.material = fluidHalo(ti, (o.material as MeshStandardMaterial).map, veinTime, VEIN_PULSE);
    if (name === 'tag') {
      const tags = graffiti();
      o.material = tagMaterial(tags[(seed * 7 + tagIndex++) % tags.length]);
      o.castShadow = false;
    }
  });
  // Halos added after the walk, so it does not give them shadows.
  for (const [o, m] of veins) {
    const halo = new Mesh(haloShape(o.geometry), m);
    halo.userData.noPick = true;
    o.add(halo);
  }
  const d = DEFS[type];
  if (d && 'faction' in d && d.faction === 'dieux' && d.kind === 'unit' && d.unique) {
    godAura(g, t, type);
    godPick(g, silhouette(t));
  }
  return g;
}

/**
 * A god's halo: a soft disc of gold light behind the head and a fainter glow round the body, always facing the
 * camera, so the four gods read as gods among their troops (the user's rule for the Dieux).
 */
const godTop = new WeakMap<Object3D, number>();
const auraTextures = new Map<string, CanvasTexture>();
/** A god's aura in the colour of its spells (Hadès: a deep violet, 5a2a9a, its heart blue-violet), the gold of the others otherwise. */
const AURA_STOPS: Record<string, [string, string, string]> = {
  gold: ['rgba(255,240,200,0.9)', 'rgba(255,214,130,0.45)', 'rgba(120,240,220,'],
  hades: ['rgba(150,120,235,0.9)', 'rgba(90,42,154,0.5)', 'rgba(60,30,130,'],
};
const godBody = new WeakMap<Object3D, Box3>();
let pickMaterial: MeshBasicMaterial | undefined;

/**
 * What a god's figure fills, in its model's own frame: its meshes above a sixth of its height, wings, staff and weapon
 * included, its circle on the ground, its runes and its ether (the circle's light, rising round it) left out.
 */
export function silhouette(t: Object3D): Box3 {
  let box = godBody.get(t);
  if (box) return box;
  t.updateMatrixWorld(true);
  const inv = t.matrixWorld.clone().invert();
  const m = new Matrix4();
  const v = new Vector3();
  const meshes: Mesh[] = [];
  t.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && !o.userData.noPick && !([] as { name: string }[]).concat(mesh.material).some((x) => x.name.startsWith('ether'))) meshes.push(mesh);
  });
  const each = (f: (p: Vector3) => void) => {
    for (const o of meshes) {
      m.multiplyMatrices(inv, o.matrixWorld);
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) f(v.fromBufferAttribute(pos, i).applyMatrix4(m));
    }
  };
  let top = 0;
  each((p) => (top = Math.max(top, p.y)));
  box = new Box3();
  each((p) => p.y > top * 0.15 && box!.expandByPoint(p));
  if (box.isEmpty()) box.setFromObject(t);
  box.min.y = 0;
  godBody.set(t, box);
  return box;
}

/**
 * An unseen box over a god's figure (`body`, see silhouette), what a click catches it by. Seen from both sides, so the
 * ray's way out of it is known too: a smaller unit standing inside it is clicked before the god (see pickAt, `proxy`).
 */
export function godPick(g: Object3D, body: Box3): void {
  // Only the body selects a god (balance designer 2026-11-22): its circle, halo and aura were caught too, a click
  // well off its figure took it. Its own meshes go see-through for clicks, an unseen column over the body instead.
  // Its children only: a click walks up past no group marked noPick, and the column hangs from `g` (0.9.213: no god
  // could be clicked).
  // Its figure as drawn (its meshes, the circle's ether left out, as silhouette()): an order takes the god only where the
  // ray meets one of them, not anywhere in the column's box (Gaïa's skirt made it cover the Porte's steps, the user, 05/12).
  const figure: Mesh[] = [];
  for (const c of g.children)
    c.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && !o.userData.noPick && !([] as { name: string }[]).concat(mesh.material).some((x) => x.name.startsWith('ether'))) figure.push(mesh);
    });
  for (const c of g.children) c.traverse((o) => (o.userData.noPick = true));
  pickMaterial ??= new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false, side: DoubleSide });
  const size = body.getSize(new Vector3());
  const middle = body.getCenter(new Vector3());
  const column = new Mesh(new BoxGeometry(size.x, size.y, size.z).translate(middle.x, middle.y, middle.z), pickMaterial);
  column.castShadow = false;
  column.userData.proxy = true;
  column.userData.figure = figure;
  g.add(column);
}

function godAura(g: Object3D, template: Object3D, type: string): void {
  let top = godTop.get(template);
  if (top === undefined) {
    const box = new Box3().setFromObject(template);
    godTop.set(template, (top = box.max.y));
  }
  const tint = type in AURA_STOPS ? type : 'gold';
  let auraTexture = auraTextures.get(tint);
  if (!auraTexture) {
    const [inner, mid, rim] = AURA_STOPS[tint];
    const [c, x] = canvas2d(128);
    const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.35, mid);
    grad.addColorStop(0.7, `${rim}0.15)`);
    grad.addColorStop(1, `${rim}0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, 128, 128);
    auraTexture = new KeptTexture(c);
    auraTexture.colorSpace = SRGBColorSpace;
    auraTextures.set(tint, auraTexture);
  }
  const glow = (size: number, y: number, opacity: number) => {
    const m = new SpriteMaterial({ map: auraTexture, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending });
    // Its depth pushed back by `back`, so the body always stands in front of it: set just behind the head, the sprite
    // faced the camera in front of the chest, and its cyan rim turned anything dark there green (Thor's dark chest
    // plates, the user, 06/12). The game's camera is orthographic: a shift in view depth is a plain shift in clip z.
    const back = (top! * 0.45).toFixed(2);
    m.onBeforeCompile = (shader) => (shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', `gl_Position.z -= projectionMatrix[2][2] * ${back} * gl_Position.w;\n#include <logdepthbuf_vertex>`));
    m.customProgramCacheKey = () => `aura-back-${back}`;
    const s = new Sprite(owned(m));
    s.scale.set(size, size, 1);
    s.position.set(0, y, -0.05 * top!);
    s.userData.noPick = true;
    s.raycast = () => {};
    g.add(s);
  };
  glow(top * 0.6, top * 0.86, 0.75); // behind the head
  glow(top * 0.85, top * 0.55, 0.12); // round the body
}

const haloShapes = new WeakMap<BufferGeometry, BufferGeometry>();
/** A vein's shape with its seams welded and normals smoothed, so the halo swells as one soft tube instead of splitting at hard edges. */
export function haloShape(geo: BufferGeometry): BufferGeometry {
  let shape = haloShapes.get(geo);
  if (!shape) {
    const bare = new BufferGeometry().setAttribute('position', geo.getAttribute('position'));
    bare.setIndex(geo.getIndex());
    shape = mergeVertices(bare, 1e-3);
    shape.computeVertexNormals();
    haloShapes.set(geo, shape);
    SHARED.add(shape);
  }
  return shape;
}

/**
 * The ground circle the Blender gods were modelled standing in (gods.py and rank2.py god_circle), taken off (the user,
 * 05/12: « On le retire »): the triangles lying on the ground well out from the feet. The circle starts at 0.244 of the
 * god's height out (Athéna); within 0.23 lie the feet, Hadès' robe and the butt of Odin's spear.
 */
function dropGodCircle(scene: Object3D): void {
  scene.updateMatrixWorld(true);
  const inv = scene.matrixWorld.clone().invert();
  const meshes: [Mesh, Float32Array][] = [];
  let top = 0;
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = new Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const pos = o.geometry.getAttribute('position');
    const at = new Float32Array(pos.count * 3);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m).toArray(at, i * 3);
      top = Math.max(top, v.y);
    }
    meshes.push([o, at]);
  });
  const ground = (at: Float32Array, i: number) => at[i * 3 + 1] < top * 0.02 && Math.hypot(at[i * 3], at[i * 3 + 2]) > top * 0.23;
  for (const [o, at] of meshes) {
    const index = o.geometry.getIndex();
    const tri = index ? Array.from(index.array) : Array.from({ length: at.length / 3 }, (_, i) => i);
    const kept: number[] = [];
    for (let t = 0; t < tri.length; t += 3) if (!(ground(at, tri[t]) && ground(at, tri[t + 1]) && ground(at, tri[t + 2]))) kept.push(tri[t], tri[t + 1], tri[t + 2]);
    if (kept.length < tri.length) o.geometry.setIndex(kept);
  }
}

/** Fallback models, used when a Blender model is missing. Units face +Z. */
function placeholder(type: string, team: Material): Group {
  const g = new Group();
  const add = (geo: BufferGeometry, m: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const body = (h: number) => add(new CapsuleGeometry(0.2, h, 4, 8), team, 0, 0.2 + h / 2, 0);
  const head = (y: number) => add(new BoxGeometry(0.18, 0.18, 0.18), skin, 0, y, 0);
  switch (type) {
    case 'serf':
      body(0.25);
      head(0.62);
      add(new BoxGeometry(0.06, 0.06, 0.4), wood, 0.2, 0.4, 0.15);
      add(new SphereGeometry(0.12, 6, 4), ore, 0, 0.55, -0.22).name = 'cargo';
      break;
    case 'auxiliaire':
      body(0.35);
      head(0.72);
      add(new CylinderGeometry(0.035, 0.035, 0.6), steel, 0.18, 0.45, 0.2).rotation.x = Math.PI / 2;
      break;
    case 'legionnaire':
      add(new CapsuleGeometry(0.25, 0.35, 4, 8), team, 0, 0.42, 0);
      head(0.8);
      add(new CylinderGeometry(0.22, 0.22, 0.04, 12), steel, 0.25, 0.45, 0.2).rotation.z = Math.PI / 2;
      break;
    case 'soigneur':
      body(0.3);
      add(new ConeGeometry(0.14, 0.2, 8), skin, 0, 0.72, 0);
      add(new BoxGeometry(0.25, 0.06, 0.06), steel, 0, 0.45, 0.22);
      break;
    case 'conseil': {
      add(new BoxGeometry(4.8, 0.4, 4.8), darkStone, 0, 0.2, 0);
      add(new BoxGeometry(3.6, 1.6, 3.6), stone, 0, 1.2, 0);
      const roof = add(new ConeGeometry(2.9, 1.4, 4), team, 0, 2.7, 0);
      roof.rotation.y = Math.PI / 4;
      for (const [x, z] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) add(new CylinderGeometry(0.18, 0.2, 2, 8), stone, x, 1.2, z);
      break;
    }
    case 'grenier':
      add(new CylinderGeometry(0.75, 0.85, 1.2, 12), wood, 0, 0.6, 0);
      add(new SphereGeometry(0.78, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), team, 0, 1.2, 0);
      break;
    case 'caserne':
      add(new BoxGeometry(2.8, 1.3, 2.8), stone, 0, 0.65, 0);
      for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) add(new BoxGeometry(0.5, 0.5, 0.5), darkStone, i * 1.15, 1.55, j * 1.15);
      add(new BoxGeometry(0.05, 1.2, 0.7), team, 0, 1.9, 0).position.x = 0.6;
      add(new CylinderGeometry(0.04, 0.04, 1.4), wood, 0.6, 1.9, -0.35);
      break;
    case 'mine':
      add(new CylinderGeometry(1.4, 1.5, 0.5, 16), darkStone, 0, 0.25, 0);
      add(new BoxGeometry(1.2, 2.2, 1.2), stone, 0, 1.3, 0);
      add(new BoxGeometry(1.3, 0.3, 1.3), team, 0, 2.5, 0);
      add(new CylinderGeometry(0.15, 0.15, 1.6), wellGlow, 0.9, 0.9, 0.5);
      break;
    case 'minerai':
      add(new ConeGeometry(0.28, 0.9, 5), ore, -0.12, 0.45, 0.05);
      add(new ConeGeometry(0.22, 0.65, 5), ore, 0.2, 0.32, -0.1).rotation.z = -0.3;
      add(new ConeGeometry(0.18, 0.5, 5), ore, 0.05, 0.25, 0.25).rotation.x = 0.4;
      break;
    case 'puits':
      add(new CylinderGeometry(1.4, 1.5, 0.12, 20), darkStone, 0, 0.06, 0);
      add(new CylinderGeometry(0.8, 0.8, 0.14, 20), wellGlow, 0, 0.08, 0);
      break;
    case 'minechimique': {
      // Char Pégase's chemical mine: a squat steel drum half dug in, a team band, a glowing green charge under a grille
      // and three pressure prongs.
      add(new CylinderGeometry(0.26, 0.3, 0.12, 14), steel, 0, 0.04, 0);
      add(new CylinderGeometry(0.265, 0.265, 0.04, 14), team, 0, 0.1, 0);
      add(new CylinderGeometry(0.14, 0.17, 0.08, 12), toxic, 0, 0.14, 0);
      add(new BoxGeometry(0.3, 0.02, 0.03), steel, 0, 0.19, 0);
      add(new BoxGeometry(0.03, 0.02, 0.3), steel, 0, 0.19, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        add(new CylinderGeometry(0.012, 0.012, 0.12, 5), steel, Math.cos(a) * 0.2, 0.18, Math.sin(a) * 0.2);
      }
      break;
    }
    default: {
      // New buildings without a model: a block of their footprint, team-coloured on top.
      const d = DEFS[type];
      if (d?.kind !== 'building') {
        body(0.3);
        break;
      }
      add(new BoxGeometry(d.size * 0.85, 0.9, d.size * 0.85), stone, 0, 0.45, 0);
      add(new SphereGeometry(d.size * 0.25, 12, 8), team, 0, 1.1, 0);
    }
  }
  return g;
}
/**
 * The Relais de canon orbital's beam to the sky (`fx_rayon`, some 40 high), taken out of its model: measured with it, the
 * building's bars, wreck and materialising would reach the sky. Kept here in the model's frame; unitfx gridStep hangs
 * a copy beside each Relais when the cannon fires.
 */
export const GRID_BEAMS = new Map<string, Object3D>();
function liftBeam(scene: Object3D): void {
  const ray = scene.getObjectByName('fx_rayon');
  if (!ray) return;
  scene.updateMatrixWorld(true);
  const m = ray.matrixWorld.clone().premultiply(scene.matrixWorld.clone().invert());
  ray.removeFromParent();
  m.decompose(ray.position, ray.quaternion, ray.scale);
  GRID_BEAMS.set('modrelais', share(ray)); // its geometry the template's: never freed with a view
}
/** Clip roles baked by tools/meshy/pack.py; only idle, walk and die are always there. */
export const CLIP = { idle: 'idle', walk: 'walk', attack: 'attack', fire: 'fire', ready: 'ready', work: 'work', carry: 'carry', die: 'die', drill: 'drill', aim: 'aim', sit: 'sit', stand: 'stand', rest: 'rest', blow: 'blow' };
