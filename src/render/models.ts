import { sphinxNemes } from './sphinxnemes';
import { hdSkin, hdTexture } from './hd';
import { blenderLeaves, plantedLeaves, runeRing } from './leaves';
import { gaiaDress } from './gaia';
import { hammerAura, hammerHead } from './thorhammer';
import { TEAM_COLORS, onPalette } from '../access';
import {
  Sprite, SpriteMaterial, TextureLoader, Points, CircleGeometry, RepeatWrapping, AdditiveBlending, Box3, BufferAttribute, DoubleSide, CanvasTexture, SRGBColorSpace, Color, BoxGeometry, CapsuleGeometry, Vector3, ConeGeometry, CylinderGeometry, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, MeshPhysicalMaterial, type MeshStandardMaterialParameters, Object3D, AnimationMixer, type AnimationClip, SkinnedMesh, Skeleton, Matrix4, RingGeometry, SphereGeometry, BufferGeometry,
  ShaderMaterial, ShaderChunk, LessEqualDepth, Sphere, InstancedBufferGeometry, InstancedBufferAttribute, Raycaster, PlaneGeometry, type Material, type Texture, LatheGeometry, TorusGeometry, IcosahedronGeometry, Vector2, TubeGeometry, CatmullRomCurve3, Quaternion,
} from 'three';
import { GLTFLoader } from './gltf';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type BuildingDef, DEFS, GRID_HOSTS, isGod, LOOK_SCALE, LOOKS, MODULES } from '../data';
import { godShine } from './godshine';
import { graffiti, rimLight, weather } from './weathering';
import { isLite } from './textures';
import { LIFE_GLSL } from './life';
import { procRig, RIGS } from './godrig';
import { rigCape } from './cape';
import { canvas2d } from './canvas';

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
const veinHalo = TEAM_COLORS.map(
  (c) =>
    new ShaderMaterial({
      uniforms: { color: { value: new Color(c) }, veinTime },
      vertexShader: `uniform float veinTime;
        varying float vEdge;
        varying float vVein;
        ${VEIN_PULSE}
        void main() {
          vec3 p = position + normal * 0.13;
          vec4 world = modelMatrix * vec4(p, 1.0);
          vec3 n = normalize(mat3(modelMatrix) * normal);
          vEdge = abs(dot(n, normalize(cameraPosition - world.xyz)));
          vVein = veinPulse(modelMatrix, position, veinTime);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `uniform vec3 color;
        varying float vEdge;
        varying float vVein;
        void main() {
          // Thick in the middle of the tube, fading to nothing at its rim: reads as light bleeding into the air.
          gl_FragColor = vec4(color * 1.8 * vVein, pow(vEdge, 1.5) * 0.65 * vVein);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
);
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
export const gridMarble = mat(0x9a9893, { roughness: 0.85 }); // toned as the models' marble (fableLights: 0.58)
export const gridLine = mat(0x5ae0ff, { emissive: 0x1a6a9a, roughness: 0.4 });
/** Models built by tools/blender/models.py, by entity type. */
export const templates = new Map<string, Group>();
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
  zw_reparateur: { y: 0.06, r: 0.27 },
  zw_accumulateur: { y: 0.15, r: 0.22 },
  zw_mitrailleuse: { y: 0.125, r: 0.24 },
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
export const CHARACTERS: Record<string, { height: number; weapon?: string; grip?: Grip; basket?: boolean; shield?: string; rim?: number }> = {
  auxiliaire: { height: 0.86, weapon: 'fusil', grip: 'rifle' },
  // No team rim: under its hood it lit the face's edge in a blue line round the beard (the user, 29/11); its sleeves keep
  // the team's colour.
  serf: { height: 0.72, weapon: 'piqueur', grip: 'drill', basket: true, rim: 0 }, // puny next to the soldiers; a wicker basket on its back
  legionnaire: { height: 0.95, weapon: 'scie', grip: 'pole', shield: 'scutum' }, // a scutum on the left arm, in the team's colour
  soigneur: { height: 0.86, weapon: 'cristal', grip: 'pole' }, // a monk's staff, its cyan crystal up
  alchimiste: { height: 0.86 }, // empty-handed: it throws its flasks from the right hand
  archer: { height: 0.92, weapon: 'rayon', grip: 'rifle' },
  druide: { height: 0.95, weapon: 'baton', grip: 'staff' },
  phalangiste: { height: 0.9, weapon: 'lancegrenades', grip: 'rifle' },
  // The saurians rigged in Blender from their Rodin models (tools/meshy/saurian.py): their riders ride their spines.
  ankylosaure: { height: 1.01 },
  allosaure: { height: 1.21 },
  // Mounted on a raptor (the balancer's mail 05/12, the user 07/12: piste A, teinte 1 vert mousse, « coup de lance »):
  // Meshy t2.5, rigged as a saurian, its rider rigid on the spine, his lance couched and thrust to strike.
  belluaire: { height: 1.15 },
  creature: { height: 0.45 }, // four legs, rigged in Blender (tools/meshy/quadruped.py)
  assassin: { height: 0.9 },
  // The Sphinx of piste F (a lion in a gold nemes, its red sash the team colour; Meshy t2.5 from a Mistral three-quarter
  // view, the user, 04/12), rigged as a feline in Blender (tools/meshy/lion.py): a stalking walk, sat at rest as on its board.
  sphinx: { height: 1.05 },
  // Apollon v5 (05/12): the four ChatGPT views v5 (one-piece cape, his right fist empty), Meshy multi-image, rigged and
  // animated by Meshy (rest, walk, Archery Shot 1 mirrored to his right hand, a fall backwards), v4's golden bow bound
  // to his right fist, his red cape in the team colour (tools/meshy/apollonpack.py); 3.5 high as v4.
  // v6 (08/12): Meshy again, his blue cape on his back, no wreath and no shield; the Hoplon shield put back, the idle
  // damped, scaled to v5's 1.9 (tools/meshy/apollon6pack.py). His laurel: Sleepingcattoo's wreath (CC BY), its leaves in _LEAF.
  // Since 16/12 a static model rigged in game, as Thor and Odin (STATIC_MESHY, godrig.ts RIGS.apollon).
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
const PLANTED = new Set(['branche', 'protecteur', 'furieux']);
/** Their pale marble socle, lit full by the sun, bloomed into a halo (the user, 04/12; the Furieux's too, the same evening): toned down, the trunk and boughs left as they are. */
const SOCLE_DIM = new Set(['branche', 'protecteur', 'furieux']);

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
/** Models with no unit of their own, worn by a unit in some state (units.ts): loaded with it. */
const MODEL_UNIT: Record<string, string> = { minotaureroi: 'minotaure' };
/** Whether a type's model is loaded. */
export const hasModel = (type: string): boolean => templates.has(type) || rigged.has(type);
const STATIC_MESHY = ['moissonneur', 'conseil', 'grenier', 'caserne', 'mine', 'obelisque', 'portail', 'recepteur', 'forge', 'tour', 'orbe', 'nanoassembleur', 'modassembleur', 'modbalise', 'modtotem', 'modminiportail', 'modcuvegenetique', 'modlaboratoire', 'fortin', 'recepteurarme', 'chimere', 'metallurgie', 'bourdon', 'pegase', 'alchimisterie', 'creaturium', 'plesiosaure',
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
  // Frigg's Artefacterie « Cadre de métier » (A2.2, the user, 05/12): Rodin Low Poly from its face, side and back views
  // (xcraft-revues/dieux/batiments/artefacterie), corrected to the board and made 1.8 deeper (tools/meshy/artefacterie.py),
  // 2.9 wide on its 3 tiles; its cyan ring and frame edge glow (*_lueur), its pane a dark see-through glass; the
  // Blender forge stays as artefacterie.glb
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
  // (godrig.ts RIGS.apollon: his bow on his right arm) and shooting as before (units.ts drawBow); 3.5 high as the old one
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
  // the Porte d'Asgaard of board B in white marble (the user, 03/12), Rodin Low Poly (fal) as it is, 4.6 wide on its
  // 4 tiles like the Blender one, which stays as asgaard.glb (recherches-visuelles/dieux/concepts/porte-b3)
  'asgaard',
  // the planted Branche d'Yggdrasill as the Mistral board v2 (the user, 03/12): Rodin Low Poly (fal) base, roots and
  // trunk, drawn up to about 3 high under a Blender golden canopy (tools/meshy/ygghybrid.py); the Protecteur, the
  // Furieux and the uprooted trees on the same golden tree (the user, 03/12), as their Mistral boards
  ...YGG,
  // Z redone from their chosen boards (concepts-z, TRELLIS.2 on this Mac), sized like the Blender sketches
  'barge', 'zespion', 'pod', 'tourelle',
  // the Centre de recherche built in Blender from board B (09/12, tools/blender/z_centrerecherche.py game=): 2.8 across,
  // its gyroscope's rings spin_* turning, its light breathing (unitfx.ts centreFx)
  'centrerecherche',
  // and with Meshy (smart topology t2.5 for units, t2 for buildings, 3000 faces, n1 texture)
  'octopode', 'mastodonte', 'centrek', 'supreme', 'centresocles', 'optimisation',
  // and with Rodin (fal) or Tripo: the last Blender sketches
  'intelligence', 'assimilateur', 'plateforme', 'armement', 'vacarme', 'podsup', 'drone', 'dronecombat', 'quadripode', 'hexapode', 'coleoptere', 'minechimique', 'grandealchimisterie', 'casernevolante', 'scarabee', 'cuve', 'minealchimique',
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
  // the Trône's grid modules validated by the user (point 321, 14/12): DA Isdaris's Sculta models (tools/meshy/extgrid.sh);
  // the Orbe's and the Porte de déphasage wait for theirs (placeholder below)
  'modrelais', 'modconcentrateur',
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
  'drake'];
/**
 * The fire, water, air and base Élémentaires (and the Fantôme, the user, 03/12) see-through (the user, 03/12: more so, with a slight halo), the earth one
 * opaque: their core at `core` opacity, firmer at the silhouette (a fresnel), their matter glowing faintly from within
 * (`glow`), their edge brightened in their own colour (`halo`), no white or team line.
 */
const ETHER: Record<string, [core: number, glow: number, halo: number]> = { elementaire: [0.55, 0.45, 0.7], elemeau: [0.45, 0.2, 0.6], elemair: [0.4, 0.25, 0.6], elembase: [0.42, 0, 0.4], fantome: [0.4, 0.15, 0.5] };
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
const FLAT_BAND = new Set(['elembase', 'elemterre', 'elemeau']);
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
/**
 * The team colour on a cape alone, in the atlas's band below its painted body (from `band` of its height down: Odin of
 * 15/12, tools/meshy/odincape.py): his navy tunic passed teamSkin's blue test and turned bright team blue in game.
 */
function capeTeam(m: MeshStandardMaterial, band: number): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}capeteam`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));', `$&
        teamMask *= step(${band.toFixed(4)}, vMapUv.y);`);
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
/** Apollon's matte skin (models.ts loadModels): roughness, the sky's reflection, the texture's tone. */
const APOLLON_MATTE = { roughness: 1, env: 0, tone: 0.4 };
const NO_TEAM_RIM = new Set(['golem', 'mastodonte', 'thor', 'odin', 'athena', 'osiris', 'frigg', 'seth', 'apollon', 'elembase', 'elementaire', 'elemeau', 'elemterre', 'elemair', 'minotaure', 'minotaureroi', 'titan', 'immortel', 'pretresse', 'fantome', 'walkyrie', 'gaia', 'hades']);
/** The Z buildings painted texel by texel: no bright silhouette edge, which washed their saturated paint out to a
 * pale veil (the Assimilateur's lit shaft measured at saturation 0.62 with the edge, 0.96 without). */
// The Nain too: its edge lit white all round it and veiled its tunic, a light that is nowhere in the scene (the user,
// 2026-12-03; with no rim, no line and no veil left, the room's reflections and the bloom alone showing nothing).
/** Models whose own metallicRoughness map marks a true metal: there the shiny units' generic steel (a fixed grey,
 * roughness 0.3, metalness 0.6) gives way to the map's metal and the texture's own colour, so its finish reads in game.
 * None now: Thor of 10/12 is painted and matte (the user: « sans métal ni reflets calculés »). */
const OWN_METAL = new Set<string>();
/** How bright Thor's runes glow (their emissive map, tools/meshy/thornouveau.py). */
const THOR_RUNES = 1.6;
const NO_RIM = new Set(['intelligence', 'supreme', 'plateforme', 'assimilateur', 'centrerecherche', 'podsup', 'nain', 'gaia']);
/** Models whose team colour is held to their cape's band of the atlas (texture v past this, as glTF reads it): Hadès v4
 * (tools/meshy/hadescape.py, the cape painted below the Meshy texture), his night-blue robe would else have turned the
 * team's colour with it (the user, 15/12: « Il faut refaire la cape de Hadès en bleu »). */
const TEAM_BAND: Record<string, number> = { hades: 0.8 };
function teamBand(m: MeshStandardMaterial, v: number): void {
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}teamband${v}`;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      'float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g));',
      `float teamMask = smoothstep(0.03, 0.12, paint.b - max(paint.r * 1.5, paint.g)) * step(${v.toFixed(3)}, vMapUv.y);`,
    );
  };
}
/** Meshy buildings with Blender parts fitted on them (`<type>-dress.glb`, tools/blender/models.py DRESS). */
// The Alchimisterie redone from its chosen board (Rodin) carries its own cyan lines: its old dress no longer fits it.
// The Conseil rebuilt as an arcaded civic hall (Rodin): its old dress no longer fits it.
const DRESSED = ['caserne', 'grenier', 'mine', 'forge', 'metallurgie'];
/** Turn (radians) to face +Z, for static Meshy models that came out facing another way. */
const STATIC_YAW: Record<string, number> = { bourdon: -Math.PI / 2, dirigeable: -Math.PI / 2 };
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

function teamSkin(source: MeshStandardMaterial, color: number, rim = 0.45, vivid = false, unit = false, ivory = false, matte = false, human = false, unitRim?: number, ownMetal = false): MeshStandardMaterial {
  const m = source.clone();
  const team = new Color(color);
  m.userData.teamColor = team;
  const living = vivid && !unit;
  const shiny = unit && !ivory && !matte; // the Z's rusted steel stays matte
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
        ${shiny ? `// Human soldiers: livelier colours, and polished steel that catches the light.
        float lum0 = dot(paint, vec3(0.3, 0.59, 0.11));
        float steel = (1.0 - smoothstep(0.04, 0.1, max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b)))) * smoothstep(0.12, 0.3, lum0) * (1.0 - smoothstep(0.45, 0.6, lum0));
        ${ownMetal ? `#ifdef USE_METALNESSMAP
        steel *= 1.0 - texture2D(metalnessMap, vMetalnessMapUv).b; // its own metal (OWN_METAL) keeps its paint and PBR
        #endif` : ''}
        // Steel brighter; dark warm tones (leather, straps) pushed back, so steel and team colour stand out.
        // Pale cloth (the Soigneur's ivory robe) is left alone: saturated, it turned yellow.
        float leather = smoothstep(0.04, 0.12, paint.r - paint.b) * (1.0 - smoothstep(0.35, 0.5, lum0)) * (1.0 - teamMask);
        paint = mix(paint, vec3(0.72, 0.74, 0.78), steel * 0.7) * (1.0 - 0.45 * leather);` : ''}
        ${vivid ? 'paint = min(mix(vec3(dot(paint, vec3(0.3, 0.59, 0.11))), paint, 1.35) * 1.3 + 0.01, 1.0);' : ''}
        diffuseColor.rgb = mix(paint, teamColor * (dot(paint, vec3(0.3, 0.59, 0.11)) * ${shiny ? '2.2 + 0.04' : '2.4 + 0.08'}), teamMask);
        ${living ? 'vec4 life = lifeGlow(paint, vLife, vSeed, veinTime);\n        diffuseColor.rgb *= life.a;' : ''}
        `)
        // Isdaris units (ivory): their white marble stays plainly white, the team colour on their blue parts alone (the
        // user 09/12: « trop bleutées … les parties blanches doivent l'être franchement »).
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += teamColor * teamMask * ${shiny ? '0.2' : unit ? '0.7' : '0.3'};${living ? '\n        totalEmissiveRadiance += life.rgb;' : ''}`);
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
  m.customProgramCacheKey = () => `team-${color}-${vivid}-${unit}-${ivory}-${matte}-${ownMetal}`;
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
 * The Conseil's glass dome (an annotation on its board): its cyan glass and light column, above `low` (a fraction of
 * the model's height, over the cyan lines on its piers), breathe with the Grand Conseil's (DOME_GLSL, about
 * seven seconds), and the light moves (the user, 0.9.188: the breath alone did not read as animated): a ring of light
 * rises up the dome, bands climb the column (its texels saturate, the glass's stay under 0.8) and three lobes of light
 * turn round the glass. The glass's own painted light is dimmed so the motion carries it; capped at 1.3 of the texel.
 */
function domeGlow(m: MeshStandardMaterial, min: number, max: number, low: number): void {
  if (m.userData.dome) return; // the model's mesh comes in parts, each wearing the skin
  m.userData.dome = true;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    // veinTime is already declared and bound by teamSkin's living Human skin.
    shader.vertexShader = `varying float vDome;\nvarying float vDomeA;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vDome = (position.y - ${min.toFixed(4)}) / ${(max - min).toFixed(4)};
      vDomeA = atan(position.z, position.x);`);
    shader.fragmentShader = `varying float vDome;\nvarying float vDomeA;\n${DOME_GLSL}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // The glass was darkened in its texture (tools/meshy/conseildome.py, x0.6): taken from a dim cyan up, not only the column.
      float domeCyan = smoothstep(0.02, 0.1, paint.g - paint.r) * smoothstep(0.02, 0.1, paint.b - paint.r) * smoothstep(0.12, 0.25, paint.g) * step(${low.toFixed(2)}, vDome);
      // The glass's own painted light kept low, so the moving light below reads (lit as painted, it drowned the motion).
      diffuseColor.rgb *= 1.0 - 0.75 * domeCyan;
      float domeColumn = smoothstep(0.85, 0.97, paint.g);
      float domeH = clamp((vDome - ${low.toFixed(2)}) / ${(1 - low).toFixed(2)}, 0.0, 1.0);
      float domeMotion = 0.1 + 0.2 * dlBreath(veinTime) + 1.0 * dlRing(domeH, veinTime) + mix(0.8 * dlSweep(vDomeA, veinTime), 0.9 * dlRise(domeH, veinTime), domeColumn);
      totalEmissiveRadiance += vec3(0.25, 0.95, 1.0) * domeCyan * (0.35 + 0.65 * paint.g) * min(domeMotion, 1.4);`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `dome-${key()}`;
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
function vortexMaterial(): ShaderMaterial {
  if (vortex) return vortex;
  const flux = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/vortex-flux.jpg`);
  flux.colorSpace = SRGBColorSpace;
  flux.wrapS = flux.wrapT = RepeatWrapping;
  flux.anisotropy = 8;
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
const GEODE: Record<string, { x: number; y: number; z: number; r: number }> = {
  puitsdivin: { x: 0, y: 1.4, z: 0, r: 1.5 },
  // the Antre's cave mouth, its back wall the texture's cyan (antre-meshy.glb: about 0.1 to 0.56 up, 0.3 in from the
  // middle towards the entrance), so it still glows at night (the user, 05/12)
  antre: { x: 0.06, y: 0.35, z: 0.32, r: 0.8 },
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
      c.z += 0.9; // a little towards the eye: behind the talons it hid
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

function fableLights(scene: Object3D): void {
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
    } else if ((m.name === 'marbre' || m.name === 'behemoth_marbre') && !m.userData.dim) {
      // Pure white marble flared in the bloom, past the other Isdaris buildings (the user's remark, 0.9.173).
      m.userData.dim = true;
      // Fable's marble A, toned down to 0.58, chosen by the user from the in-game board (0.9.183). One shared jpg: packed
      // in each glb, compress.sh shrank its marble to a 3 KB webp that wiped out the veins.
      m.map = marbleMap ??= marble();
      m.color.setScalar(0.58);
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
      rimLight(m, 0.22);
    } else if (m.name === 'portailc_faisceau' && !m.userData.beam) {
      // The beam under the Portail's floating Miniportail: see-through light, no shadow.
      m.userData.beam = true;
      m.depthWrite = false;
      m.emissiveIntensity = 1.4;
      o.userData.noShadow = true;
      o.userData.noPick = true;
    } else if (m.name.endsWith('_lueur') && !m.userData.vein) {
      m.userData.vein = true;
      // The Portail's was 4: it whitened the lintel. The new Portail's slit and rings, a deep blue, stay as bright as on
      // their board (the user's rule, 10/12: the 3D as its board).
      m.emissiveIntensity = Math.min(m.emissiveIntensity, m.name === 'portailc_lueur' ? 1.6 : 1.1);
      // a deep blue, not the cyan the bloom whitens
      if (m.name === 'portailc_lueur') m.emissive.setRGB(0.02, 0.22, 1.0), m.color.setRGB(0.02, 0.2, 0.9);
      veinGlow(m);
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
      o.material = halos.get(m) ?? halos.set(m, fableHalo(m.emissive.r > m.emissive.b ? new Color(1.0, 0.12, 0.08) : undefined)).get(m)!;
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
function fableHalo(color = new Color(0.1, 0.65, 1.0)): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { color: { value: color }, veinTime },
    vertexShader: VEIN_UV_VERTEX,
    fragmentShader: `uniform vec3 color;
      varying vec2 vUv;
      varying float vVein;
      void main() {
        float a = pow(max(0.0, 1.0 - length(vUv - 0.5) * 2.6), 2.0) * 0.3 * vVein;
        gl_FragColor = vec4(color, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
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
 * Apollon's bow, polished gold (its part of v4, tools/meshy/apollonprep.py): the sky's reflections on it, and its gold
 * lit a little from within, or bare metal under a dark sky reads brown, not shining. His sun shield, matte.
 */
function apollonLook(scene: Object3D): void {
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (o instanceof SkinnedMesh && o.geometry.getAttribute('color')) {
      // His paint twice (tools/meshy/apollonpack.py): its 1024 texture on high, one colour a vert on low (the Fontaine
      // du Nil's way), with no texture to read.
      rigCape(o); // by his paint's colours, before the high tier drops them
      const m = o.material as MeshStandardMaterial;
      if (isLite()) Object.assign(m, { map: null, vertexColors: true, userData: { ...m.userData, lowPaint: true } });
      else {
        m.vertexColors = false;
        o.geometry.deleteAttribute('color');
      }
      return;
    }
    if (o.material.name === 'bouclier') return sunShield(o);
    if (o.material.name !== 'arc') return;
    leatherBow(o.material as MeshStandardMaterial, o.geometry);
  });
  const head = scene.getObjectByName('Head');
  if (head) {
    scene.updateMatrixWorld(true);
    head.add(apollonEyes(scene, head), apollonHalo(scene, head));
  }
}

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
/** The model's space (glTF, Y up, facing +Z) to `bone`'s. */
const intoBone = (scene: Object3D, bone: Object3D, x: number, y: number, z: number) => bone.worldToLocal(scene.localToWorld(new Vector3(x, y, z)));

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

/**
 * His bow in leather (the user, 06/12: "une texture plus intéressante pour son arc : cuir ?"): brown leather wound
 * round its limbs, a darker grip wrapped tight in the middle, its tips in gold. Along the bow's length, in its own space.
 */
function leatherBow(m: MeshStandardMaterial, geo: BufferGeometry): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!, mid = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? new Vector3(1, 0, 0) : size.y >= size.z ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
  const half = Math.max(size.x, size.y, size.z) / 2;
  Object.assign(m, { map: null, envMapIntensity: 1.2, roughness: 0.62, metalness: 0, emissiveIntensity: 1 });
  m.color.setRGB(1, 1, 1);
  m.emissive.setRGB(0, 0, 0);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.bowMid = { value: mid };
    shader.uniforms.bowAxis = { value: axis };
    shader.uniforms.bowHalf = { value: half };
    shader.vertexShader = `varying vec3 vBow;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBow = position;`);
    shader.fragmentShader = `uniform vec3 bowMid;\nuniform vec3 bowAxis;\nuniform float bowHalf;\nvarying vec3 vBow;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 bq = vBow - bowMid;
      float bt = dot(bq, bowAxis) / bowHalf; // -1..1 tip to tip
      float side = length(bq - bowAxis * dot(bq, bowAxis)) / bowHalf;
      float grain = fract(sin(dot(floor(vBow * 900.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      // the leather strip wound round the limbs: a slanted seam every few cm
      float wind = smoothstep(0.0, 0.12, abs(fract(bt * 34.0 + side * 6.0) - 0.5) - 0.32);
      vec3 leather = mix(vec3(0.30, 0.16, 0.07), vec3(0.42, 0.24, 0.11), grain * 0.5) * (1.0 - 0.35 * wind);
      // the grip, tighter and darker
      float grip = 1.0 - smoothstep(0.1, 0.13, abs(bt));
      float gripWind = smoothstep(0.0, 0.08, abs(fract(bt * 90.0) - 0.5) - 0.38);
      leather = mix(leather, vec3(0.18, 0.09, 0.04) * (1.0 - 0.4 * gripWind) * (0.9 + 0.2 * grain), grip);
      // gold at both tips and a ring at each end of the grip
      float gold = smoothstep(0.84, 0.86, abs(bt)) + smoothstep(0.012, 0.0, abs(abs(bt) - 0.14));
      gold = clamp(gold, 0.0, 1.0);
      diffuseColor.rgb = mix(leather, vec3(1.0, 0.72, 0.25), gold);
      float bowGold = gold;`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(0.95, 0.66, 0.2) * 0.35 * bowGold;`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.28, bowGold);`);
  };
  m.customProgramCacheKey = () => 'apollonbow';
}

/** His eyes (v6, 08/12: found on the front render as loaded, the model 1.9 high), in the model's space. */
const APOLLON_EYES: [number, number, number][] = [[0.027, 1.742, 0.122], [0.092, 1.742, 0.12]];
let eyeGlow: MeshBasicMaterial | undefined;
let irisMaterial: MeshBasicMaterial | undefined;
/**
 * His eyes' light, the shape of his carved eyes (the user, 06/12: "ça ne suit pas la forme de l'oeil, seulement de son
 * iris. Il faut que ça aie la forme de son oeil"): an almond of soft cyan light, brighter to its middle, a streaked iris
 * and a light pupil in it, a darker line along its lids.
 */
function irisTexture(): CanvasTexture {
  const Wd = 256, Ht = 128, [cv, g] = canvas2d(Wd, Ht), cx = Wd / 2, cy = Ht / 2;
  const almond = () => {
    g.beginPath();
    g.moveTo(Wd * 0.03, cy + Ht * 0.04);
    g.quadraticCurveTo(cx - Wd * 0.05, -Ht * 0.32, Wd * 0.97, cy - Ht * 0.06); // the upper lid, higher and fuller
    g.quadraticCurveTo(cx + Wd * 0.05, Ht * 1.18, Wd * 0.03, cy + Ht * 0.04); // the lower lid, flatter
    g.closePath();
  };
  g.save();
  almond();
  g.clip();
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, Wd * 0.5);
  glow.addColorStop(0, 'rgba(150,240,255,1)');
  glow.addColorStop(0.35, 'rgba(40,190,230,0.95)');
  glow.addColorStop(1, 'rgba(10,90,140,0.85)');
  g.fillStyle = glow;
  g.fillRect(0, 0, Wd, Ht);
  const r = Ht * 0.4;
  const iris = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  iris.addColorStop(0, 'rgba(240,255,255,1)');
  iris.addColorStop(0.22, 'rgba(180,250,255,1)');
  iris.addColorStop(0.45, 'rgba(50,210,240,1)');
  iris.addColorStop(0.85, 'rgba(15,130,180,1)');
  iris.addColorStop(1, 'rgba(10,60,90,1)');
  g.fillStyle = iris;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // fine streaks of light running out from the pupil
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(120,235,255,0.35)';
  g.lineWidth = 1.5;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2 + Math.sin(k * 7.3) * 0.08;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r * 0.25, cy + Math.sin(a) * r * 0.25);
    g.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    g.stroke();
  }
  g.restore();
  // the lids' line
  g.strokeStyle = 'rgba(8,40,60,0.9)';
  g.lineWidth = 5;
  almond();
  g.stroke();
  return new CanvasTexture(cv);
}
/**
 * A cyan light in his eyes (the user, 06/12: "lueur cyan dans le regard (effet halo en jeu)"; then "on a l'impression
 * de voir deux boules lumineuses, mais pas ses pupilles lumineuses"): an iris on each eye, facing out of his face, its
 * pupil and iris lit and its rim dark, so a gaze reads; a small glow over it, held in. Follows the head.
 */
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
    const map = new CanvasTexture(cv);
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

function apollonEyes(scene: Object3D, head: Object3D): Object3D {
  if (!eyeGlow) {
    const S = 64, [cv, g] = canvas2d(S);
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.6)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    // Both seen from their front only (the user, 06/12, on a profile: "La lumière est loin de l'oeil..."): the far eye's
    // light showed past the bridge of his nose, off his face; the glow was a sprite, turned to the camera whatever the side.
    eyeGlow = new MeshBasicMaterial({ map: new CanvasTexture(cv), color: new Color(0.2, 0.9, 1.1), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    // (drawn a little before the face they lie on, or the socket's facets cut into them)
    irisMaterial = new MeshBasicMaterial({ map: irisTexture(), color: new Color(1.8, 1.8, 1.8), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  }
  // in the model's space
  const eyes = new Group();
  eyes.name = 'fx_yeux';
  new Matrix4().copy(head.matrixWorld).invert().multiply(scene.matrixWorld).decompose(eyes.position, eyes.quaternion, eyes.scale);
  const mid = (APOLLON_EYES[0][0] + APOLLON_EYES[1][0]) / 2;
  // Laid on his face (the user, 06/12, on a profile: "La lumière est loin de l'oeil..."): his head is turned a little,
  // his right eye's socket 0.04 deeper than the flat plane the light stood on, which so floated before his face from
  // the side. Each light's sheet is dropped along his gaze (-Z) onto the mesh, as loaded; seen from the front, the same.
  // On plain meshes of the same geometry: a ray on a SkinnedMesh skins every triangle it tests, 280 rays on his
  // 12 000 triangles held the page two seconds at each load (Fable review, 07/12). Skinned once here instead, as he stands at load.
  const skin: Object3D[] = [];
  const toScene = scene.matrixWorld.clone().invert(); // what worldToLocal worked out again for every vertex
  scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const at = o.geometry.getAttribute('position'), posed = new BufferAttribute(new Float32Array(at.count * 3), 3), v = new Vector3();
    // ... and only the triangles of his face round his eyes (in the model's space, as APOLLON_EYES)
    const near = new Uint8Array(at.count), eyeY = APOLLON_EYES[0][1];
    for (let i = 0; i < at.count; i++) {
      o.getVertexPosition(i, v);
      posed.setXYZ(i, v.x, v.y, v.z);
      v.applyMatrix4(o.matrixWorld).applyMatrix4(toScene);
      near[i] = Math.abs(v.x - mid) < 0.12 && Math.abs(v.y - eyeY) < 0.08 ? 1 : 0;
    }
    const all = o.geometry.index!, face: number[] = [];
    for (let i = 0; i < all.count; i += 3) {
      const a = all.getX(i), b = all.getX(i + 1), c = all.getX(i + 2);
      if (near[a] || near[b] || near[c]) face.push(a, b, c);
    }
    const still = new Mesh(new BufferGeometry().setAttribute('position', posed).setIndex(face), o.material);
    still.matrixWorld.copy(o.matrixWorld);
    skin.push(still);
  });
  const ray = new Raycaster(), from = new Vector3(), dir = new Vector3(0, 0, -1).transformDirection(scene.matrixWorld);
  const lay = (sheet: Mesh, out: number, fallback: number): void => {
    sheet.updateMatrix();
    const at = sheet.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      from.fromBufferAttribute(at, i).applyMatrix4(sheet.matrix);
      const px = from.x, py = from.y;
      ray.set(scene.localToWorld(from.setZ(1)), dir);
      const hit = ray.intersectObjects(skin, false)[0];
      at.setXYZ(i, px, py, (hit ? scene.worldToLocal(hit.point).z : fallback) + out);
    }
    sheet.position.set(0, 0, 0);
    sheet.rotation.set(0, 0, 0);
    sheet.geometry.computeBoundingSphere();
  };
  for (const [x, y, z] of APOLLON_EYES) {
    const side = Math.sign(x - mid);
    const iris = new Mesh(new PlaneGeometry(EYE.w, EYE.h, 12, 6), irisMaterial);
    iris.position.set(x + EYE.dx + side * EYE.apart, y + EYE.up, z);
    iris.rotation.set(0, 0, side * EYE.tilt);
    if (side < 0) {
      const uv = iris.geometry.getAttribute('uv'); // the almond's inner corner towards his nose
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    }
    iris.renderOrder = 2;
    const s = new Mesh(new PlaneGeometry(EYE.glow, EYE.glow, 6, 6), eyeGlow);
    s.position.copy(iris.position);
    s.renderOrder = 3;
    lay(iris, EYE.out, z);
    lay(s, EYE.out * 2, z);
    iris.userData.noPick = s.userData.noPick = true; // light, not him: no part of what a click or his outline takes
    eyes.add(iris, s);
  }
  return eyes;
}
/** How much darker the inside of his cape is than its outside (the user, 07/12: "L'intérieur de la cape doit être
 * retexturé et retravaillé"): the same cloth, in his team's colour, in its own shade. */
const CAPE_INSIDE = 0.45;

/**
 * His eyes' almond (width, height), where they sit on the eyes found (sideways, further apart, up, out of them), their
 * tilt, and the glow's size over them, in the model's space. Sideways: about his nose (the user, 06/12: "par rapport au
 * nez, les yeux ne sont pas centrés, mais trop à gauche"). Measured on the mesh as loaded: his nose's ridge at x 0.063,
 * his face's middle at 0.0575, his sockets level in depth; the lights stood about 0.038. Lowered under his brows into
 * his sockets (the user, 08/12: « les pupilles lumineuses … semblent décalées … devant et vers le haut »). Their light
 * bluer and softer than first (the user, 08/12: « moins éblouissant, peut-être plus bleu que blanc »).
 */
const EYE = { w: 0.03, h: 0.013, dx: 0.003, apart: 0.0015, up: -0.008, out: 0.003, tilt: 0.08, glow: 0.034, light: 0.9, lightR: 0.03 };

/** His sun halo (the user's references, 06/12: "Holy light", "2"): its middle behind his head, in the model's space. */
const HALO = { at: new Vector3(0.057, 1.75, -0.07), r: 0.16 };
let haloMaterial: ShaderMaterial | undefined;
let glitterMaterial: ShaderMaterial | undefined;
/**
 * A thin ring of sunlight behind his head, upright, breathing a little, and a few motes of light twinkling round it
 * (the user, 06/12: "un fin halo solaire derrière la tête et quelques paillettes"). Past white, so the bloom softens
 * them. Follows the head.
 */
function apollonHalo(scene: Object3D, head: Object3D): Group {
  haloMaterial ??= new ShaderMaterial({
    uniforms: { veinTime },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float veinTime;\nvarying vec2 vUv;
      void main() {
        float d = abs(vUv.y - 0.5) * 2.0;  // 0 on the ring's line, 1 at its soft edges
        float a = (pow(1.0 - d, 6.0) + 0.25 * pow(1.0 - d, 2.0)) * (0.85 + 0.15 * sin(veinTime * 1.1 + vUv.x * 18.0));
        gl_FragColor = vec4(vec3(2.2, 1.7, 0.9) * a, 1.0);
      }`,
    blending: AdditiveBlending, depthWrite: false, transparent: true, side: DoubleSide, toneMapped: false,
  });
  glitterMaterial ??= new ShaderMaterial({
    uniforms: { veinTime, size: { value: 6 } },
    vertexShader: `uniform float veinTime;\nuniform float size;\nattribute float aPhase;\nvarying float vTw;
      void main() {
        vTw = pow(max(0.0, sin(veinTime * 2.3 + aPhase)), 6.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (0.4 + vTw);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vTw;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float a = max(0.0, 1.0 - length(q) * 2.0);
        a = a * a + max(0.0, 1.0 - abs(q.x) * 14.0) * max(0.0, 1.0 - abs(q.y) * 2.0) * 0.6 + max(0.0, 1.0 - abs(q.y) * 14.0) * max(0.0, 1.0 - abs(q.x) * 2.0) * 0.6;
        gl_FragColor = vec4(vec3(2.4, 2.0, 1.2) * a * (0.15 + vTw), 1.0);
      }`,
    blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
  });
  const g = new Group();
  g.name = 'fx_halo';
  // the ring, upright behind his head, facing his front: on his chest's bone, which turns with his body (on the head's,
  // his head turning in the idle showed it edge on)
  const chest = scene.getObjectByName('Spine02') ?? head;
  const N = 64, w = 0.032, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    for (const [k, v] of [[-1, 0], [1, 1]]) {
      const r = HALO.r + (k * w) / 2;
      const q = intoBone(scene, chest, HALO.at.x + Math.cos(a) * r, HALO.at.y + Math.sin(a) * r, HALO.at.z);
      pos.push(q.x, q.y, q.z);
      uv.push(i / N, v);
    }
    if (i < N) idx.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
  }
  const ringGeo = new BufferGeometry();
  ringGeo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  ringGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  ringGeo.setIndex(idx);
  ringGeo.computeBoundingSphere();
  const band = new Mesh(ringGeo, haloMaterial);
  band.name = 'fx_halo_anneau';
  band.renderOrder = 2;
  chest.add(band);
  // the motes: on and about the ring, a little in front of it
  let seed = 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mp: number[] = [], ph: number[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, r = HALO.r * (0.75 + rnd() * 0.6);
    const q = intoBone(scene, head, HALO.at.x + Math.cos(a) * r, HALO.at.y + Math.sin(a) * r, HALO.at.z + 0.03 + rnd() * 0.12);
    mp.push(q.x, q.y, q.z);
    ph.push(rnd() * 6.28);
  }
  const motes = new BufferGeometry();
  motes.setAttribute('position', new BufferAttribute(new Float32Array(mp), 3));
  motes.setAttribute('aPhase', new BufferAttribute(new Float32Array(ph), 1));
  motes.computeBoundingSphere();
  const glitter = new Points(motes, glitterMaterial);
  glitter.renderOrder = 2;
  g.add(glitter);
  return g;
}

/** Apollon's drawn marble (apollonSkin): veins per unit of his height (1.85), colours before APOLLON_MATTE.tone. */
const MARBLE = { scale: 4.0, gold: 0.022, minPx: 2.6, glow: 1.0, white: [0.8, 0.85, 0.94], vein: [0.5, 0.56, 0.68], goldColour: [1.0, 0.76, 0.2] };
/**
 * His marble's matter (the user, 06/12: "ça rend toujours un peu basique, cela manque du grain. Peut-être est-ce le type
 * de matériau"): a fine crystalline grain on his stone (`grain`), polished stone catching the sun, more in some places
 * than others (`polish`: the god's toon drops all of the sun's sheen), the light going a little into it (`sss`), and
 * the engine's physical material with its clear coat and sheen (`physical`).
 */
const MARBLE_LOOK = { grain: false, polish: false, sss: false, physical: true };
/** His head's gold (hair and laurel): within r of at, in his model's space. */
const HAIR = { above: 1.64, crown: [0.06, 1.87, -0.05], gold: [0.62, 0.3, 0.07], glow: 0.25 };
/**
 * His laurel wreath's leaves, cyan (the user, 06/12: "peindre en cyan les feuilles du laurier (pas une bande, les
 * feuilles)"): each leaf of the sculpted wreath flagged in the model (its `_LEAF` attribute), the rest of his hair gold.
 */
const LAUREL = { z: -0.04, cyan: [0.0, 0.62, 0.85], glow: 0.18 };
/**
 * Variants to try beside his current look (the user, 06/12). `teamLaurel`, "les lauriers couleur joueur": his laurel's
 * leaves in his player's colour, his hair still gold. `cape`, how his cape reads: `physical` (the engine's clear coat
 * and sheen, as his marble), `holo` (a rainbow sheen turning with the angle he is seen at; set aside: "pas d'effet
 * holographique, mais un effet tissu"), and three cloths without the clear coat: `toile` (matte, its threads woven
 * and slubbed), `satin` (smooth, light where it faces the eye, a fine twill), `velours` (deep where it faces the eye,
 * a soft light along its folds' edges).
 */
const APOLLON_TRY: { cape: 'physical' | 'holo' | 'toile' | 'satin' | 'velours'; teamLaurel: boolean; body: ApollonBody } = { cape: 'toile', teamLaurel: true, body: 'peau' };
/**
 * His body's matter, tunic apart from bare skin (the user, 08/12: « distinguer … les parties sous vêtements … et les
 * parties qui sont nues »; « est-ce qu'il faut la mettre partout ? … uniquement sur les parties à nu … ou inversement ? »).
 * His tunic is flagged in his model (`_CLOTH`, tools/meshy/apollon-cloth-mask.py). `actuel`: as before, his v6 peach
 * paint left as it is (the marble's paleness test misses it). `partout`: veined gold marble on all of him. `peau`: the
 * marble on his skin, his tunic ivory linen. `tunique`: the marble on his tunic, his skin polished gold. `deux`: two
 * stones, his skin white veined with gold, his tunic a warmer cream marble with grey veins only.
 */
type ApollonBody = 'actuel' | 'partout' | 'peau' | 'tunique' | 'deux';
const BODY = APOLLON_TRY.body;
/** His tunic's linen (`peau`), his skin's gold (`tunique`), his tunic's cream stone (`deux`). The linen far down (the
 * user, 08/12: « encore plus sombre »): the game's sun and the bloom of his veins lift it, 0.19 still read light brown. */
const BODY_LOOK = { linen: [0.06, 0.048, 0.033], skinGold: [0.95, 0.68, 0.3], skinGlow: 0.18, cream: [0.92, 0.85, 0.7], headVeins: 2.2 };
/** His cape's edge over his shoulders (model metres): beyond `side` from his middle `cx`, in front of `back` (z, faded), above
 * `below`, it starts at `edge` and covers him (back to `fillBack`: where the cut stopped, a V) up to `top`, its paint there `blue` of his team colour. */
/** His skirt's hem (model metres): before and behind him, and at his sides, where its folds end on the mesh (its lip
 * measured fold by fold, 08/12 c: 0.705 before him, 0.72 to 0.745 at his sides). */
const HEM = { front: 0.705, side: 0.735 };
const SHOULDER = { cx: 0.0575, side: 0.15, back: [-0.08, -0.07], fillBack: [-0.2, -0.18], edge: 1.475, below: 1.3, top: 1.56, blue: 0.22 };
/** His face (model metres): centre and half sizes of the ellipsoid kept clear of gold cracks. */
const FACE = { centre: [0.06, 1.72, 0.13], radii: [0.085, 0.12, 0.11] };
/**
 * His tunic's Greek key bands (the user, 08/12: « rendu lin renforcé avec des motifs géométriques grecs en cyan avec
 * halo »): a running key between two rules, at its hem and at its belt (model metres, bottom and top of each band),
 * its cells `cell` metres, cyan with a light round it.
 */
const KEY = { bands: [[0.74, 0.83], [1.065, 1.13]], cell: 0.0085, cyan: [0.0, 0.62, 0.95], light: [0.02, 0.3, 1.0], glow: 0.45, halo: 0.12 };
/** One cell of the key, row by row from the bottom, bit c for column c (8 columns): spiral hooks joined by a rule. */
const KEY_ROWS = [0x7f, 0x41, 0x5d, 0x55, 0x51, 0x5f, 0x40, 0x7f];
const HOLO = { strength: 0.55, bands: 1.6, own: 0.6 };
const CLOTH = APOLLON_TRY.cape === 'toile' || APOLLON_TRY.cape === 'satin' || APOLLON_TRY.cape === 'velours';
/** Apollon's skin and cloth matte (the user, 05/12: v4 looked like plastic): no sheen, little of the sky's reflection, his near-white a shade down so the bloom leaves his forms; both faces of his cape. */
function apollonSkin(skin: MeshStandardMaterial): MeshStandardMaterial {
  const m = MARBLE_LOOK.physical ? physicalOf(skin) : skin;
  Object.assign(m, { roughness: MARBLE_LOOK.polish ? 0.5 : APOLLON_MATTE.roughness, metalness: 0, envMapIntensity: MARBLE_LOOK.polish ? 0.25 : APOLLON_MATTE.env, side: DoubleSide });
  m.color.multiplyScalar(APOLLON_MATTE.tone);
  if (m.userData.lowPaint) {
    // his verts' colours read before the team mask and the toon's gold test read his paint (they read it after the map)
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '').replace('#include <map_fragment>', '#include <color_fragment>\n#include <map_fragment>');
      prev.call(m, shader, r);
    };
    const key = m.customProgramCacheKey.bind(m);
    m.customProgramCacheKey = () => `${key()}lowpaint`;
  }
  // His marble and his hair, drawn rather than painted (the user, 06/12, on T5: "le côté blanc marbré d'or ne se voit
  // absolument pas … jaunâtre et bicolore"; "les cheveux ne font pas bien"). Every pale texel one cool white, its grey
  // veins and kintsugi gold cracks laid in his model's own space (no seam, they do not swim as he moves), the gold
  // never thinner than MARBLE.minPx on screen so it still reads at game size. The gold of his head (hair and laurel):
  // sculpted gold, its curls' grooves cut in it, lit from within, a shimmer running down it now and then.
  const veins = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    veins.call(m, shader, r);
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `attribute float _leaf;\n${BODY === 'actuel' ? '' : 'attribute float _cloth;\n'}varying vec3 vMarble;\nvarying float vLeaf;\nvarying float vCloth;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vMarble = position;
      vLeaf = _leaf;
      vCloth = ${BODY === 'actuel' ? '0.0' : '_cloth'};`);
    shader.fragmentShader = `uniform float veinTime;\nvarying vec3 vMarble;\nvarying float vLeaf;\nvarying float vCloth;\n${NOISE_GLSL}\n${shader.fragmentShader}`.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 mp = paint / ${APOLLON_MATTE.tone.toFixed(2)};
      float mMax = max(mp.r, max(mp.g, mp.b));
      float mChroma = 1.0 - min(mp.r, min(mp.g, mp.b)) / max(mMax, 1e-3);
      // v6's skin and tunic are peach (chroma 0.6 in linear light), his hair's gold far more (0.95): the bar between them
      float marble = smoothstep(0.12, 0.25, mMax) * (1.0 - smoothstep(${BODY === 'actuel' ? '0.2, 0.3' : '0.72, 0.82'}, mChroma)) * (1.0 - teamMask);
      ${BODY === 'actuel' ? '' : `{ // his cape's edge over his shoulders one clean line (the user, 08/12: « une petite pointe de la cape vers le bas »
        // where it turns down his back, a dark brown fringe painted along it): below it on his shoulders, his skin
        float capeCut = step(${SHOULDER.side.toFixed(2)}, abs(vMarble.x - ${SHOULDER.cx.toFixed(4)})) * smoothstep(${SHOULDER.back[0].toFixed(2)}, ${SHOULDER.back[1].toFixed(2)}, vMarble.z) * (1.0 - smoothstep(${SHOULDER.edge.toFixed(3)}, ${(SHOULDER.edge + 0.01).toFixed(3)}, vMarble.y)) * step(${SHOULDER.below.toFixed(2)}, vMarble.y);
        // only paint warmer than blue: the dark creases of his cape's folds are blue, and went white (the user, 08/12 c:
        // « petite tache blanche à supprimer »)
        float warm = step(paint.b, paint.r);
        float fringe = warm * (1.0 - teamMask) * (1.0 - smoothstep(0.12, 0.25, mMax)) * step(0.2, vMarble.y) * (1.0 - step(1.58, vMarble.y)); // dark paint on his body: a seam, not a colour
        // above it, his cape whole: its painted edge was ragged
        float capeFill = step(${SHOULDER.side.toFixed(2)}, abs(vMarble.x - ${SHOULDER.cx.toFixed(4)})) * smoothstep(${SHOULDER.fillBack[0].toFixed(2)}, ${SHOULDER.fillBack[1].toFixed(2)}, vMarble.z) * smoothstep(${(SHOULDER.edge + 0.005).toFixed(3)}, ${(SHOULDER.edge + 0.015).toFixed(3)}, vMarble.y) * step(vMarble.y, ${SHOULDER.top.toFixed(2)});
        diffuseColor.rgb = mix(diffuseColor.rgb, teamColor * ${SHOULDER.blue.toFixed(2)}, capeFill * (1.0 - teamMask));
        // behind, where his cape turns down his back, its pale half-painted rim below the edge his skin too: it drew a
        // point there (the user, 08/12: « il reste toujours une petite pointe ici, il faut la couper à la base »)
        capeCut = max(capeCut, step(${SHOULDER.side.toFixed(2)}, abs(vMarble.x - ${SHOULDER.cx.toFixed(4)})) * step(${SHOULDER.fillBack[1].toFixed(2)}, vMarble.z) * (1.0 - smoothstep(${SHOULDER.edge.toFixed(3)}, ${(SHOULDER.edge + 0.01).toFixed(3)}, vMarble.y)) * step(${(SHOULDER.edge - 0.04).toFixed(3)}, vMarble.y) * (1.0 - smoothstep(0.4, 0.8, teamMask)) * warm);
        teamMask = max(teamMask * (1.0 - capeCut), capeFill);
        marble = max(marble, max(capeCut, fringe) * (1.0 - teamMask));
      }`}
      // his skirt cut sharp at its hem (the user, 08/12: the mask « ne s'arrête pas net au bord de la tunique »): its mask
      // reaches below the hem (tools/meshy/apollon-cloth-mask.py HEM_PAD), the hem drawn here at the key's lower rule
      // its hem where his skirt's folds end, lower before and behind him than at his sides (the user, 08/12, on the key
      // band: « le motif des clés et le masque de la tunique ne sont pas encore bien positionnés »); its edges elsewhere
      // (his armholes, the user: « l'ourlet de la tunique qui entoure les aisselles … propre ») a line, not a blur
      float hemY = ${HEM.front.toFixed(3)} + ${(HEM.side - HEM.front).toFixed(3)} * pow(sin(atan(vMarble.x - ${SHOULDER.cx.toFixed(4)}, vMarble.z)), 2.0);
      // a pixel wide (its mask averaged round his armpits there, tools/meshy/apollon-cloth-mask.py SOFT, it varies slowly)
      float clothAa = min(0.08, fwidth(vCloth) * 0.75 + 1e-4);
      float tunic = marble * (vMarble.y < ${(KEY.bands[0][0] + 0.15).toFixed(2)} ? step(0.5, vCloth) * step(hemY, vMarble.y) : smoothstep(0.5 - clothAa, 0.5 + clothAa, vCloth)), bare = marble - tunic;
      ${MARBLE_LOOK.polish ? `// polished in places, duller in others: his cloth stays matte
      roughnessFactor = mix(1.0, 0.28 + 0.4 * vatNoise(vMarble * 6.0 + 2.0), marble);` : ''}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      ${MARBLE_LOOK.grain ? `{ // the stone's crystals: its surface broken finely
        vec3 gq = vMarble * 140.0;
        vec3 gn = vec3(vatNoise(gq), vatNoise(gq + 17.0), vatNoise(gq + 31.0)) - 0.5;
        normal = normalize(normal + gn * 0.5 * marble);
      }` : ''}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        // his head and neck, skin (the user 08/12): their veins closer set, so a few cross his face and not none
        vec3 q = vMarble * ${MARBLE.scale.toFixed(1)}${BODY === 'actuel' ? '' : ` * mix(1.0, ${BODY_LOOK.headVeins.toFixed(1)}, smoothstep(1.42, 1.55, vMarble.y))`};
        // two octaves of ridged noise: a line where the noise crosses its middle
        float n1 = vatNoise(q) * 0.65 + vatNoise(q * 2.3 + 7.1) * 0.35;
        float n2 = vatNoise(q * 3.1 + 3.7) * 0.6 + vatNoise(q * 6.7) * 0.4;
        float d1 = abs(n1 - 0.5), d2 = abs(n2 - 0.5);
        float w1 = max(${MARBLE.gold.toFixed(3)}, fwidth(n1) * ${MARBLE.minPx.toFixed(1)});
        float gold = 1.0 - smoothstep(w1 * 0.6, w1, d1);${BODY === 'actuel' ? '' : `
        // no gold crack across his face (the user, 08/12: it « nuit à la visibilité des traits du visage »)
        gold *= smoothstep(0.8, 1.0, length((vMarble - vec3(${FACE.centre.join(', ')})) / vec3(${FACE.radii.join(', ')})));`}
        float grey = (1.0 - smoothstep(0.006, 0.014, d2)) * (1.0 - gold) * (1.0 - smoothstep(0.01, 0.03, fwidth(n2))); // gone where it would be noise
        float cloud = vatNoise(q * 0.7 + 11.0);
        vec3 stone = vec3(${MARBLE.white.join(', ')}) * (0.93 + 0.1 * cloud);
        ${MARBLE_LOOK.grain ? `// its grain: a fine mottle, and a crystal glinting here and there
        stone *= 0.9 + 0.14 * vatNoise(vMarble * 70.0);
        float crystal = step(0.985, vatHash(floor(vMarble * 260.0))) * marble * (1.0 - gold);
        totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * crystal * 0.35 * (0.5 + 0.5 * sin(veinTime * 2.0 + vatHash(floor(vMarble * 260.0) + 3.0) * 30.0));` : ''}
        stone = mix(stone, vec3(${MARBLE.vein.join(', ')}), grey * 0.55);
        vec3 plain = stone; // his stone with its grey veins only
        stone = mix(stone, vec3(${MARBLE.goldColour.join(', ')}), gold);
        float veined = ${{ actuel: 'marble', partout: 'marble', peau: 'bare', tunique: 'tunic', deux: 'bare' }[BODY]}; // where the gold-veined marble is
        diffuseColor.rgb = mix(diffuseColor.rgb, stone * ${APOLLON_MATTE.tone.toFixed(2)}, veined);
        totalEmissiveRadiance += stone * veined * 0.05; // a cool light of its own against the warm sun
        totalEmissiveRadiance += vec3(${MARBLE.goldColour.join(', ')}) * gold * veined * ${MARBLE.glow.toFixed(2)} * (0.85 + 0.15 * sin(veinTime * 1.3 + n1 * 20.0));
        ${BODY === 'peau' ? `{ // his tunic a heavy linen: thick threads, warp over weft where a thread is wider than a pixel, slubs
          float lAcross = (vMarble.x + vMarble.z) * 0.7071;
          float lFine = 1.0 - smoothstep(0.5, 1.5, fwidth(vMarble.y * 320.0));
          float lWeave = sin(vMarble.y * 320.0) * sin(lAcross * 320.0) * lFine;
          float lSlub = vatNoise(vec3(lAcross * 120.0, vMarble.y * 18.0, 5.0)) - 0.5;
          vec3 linen = vec3(${BODY_LOOK.linen.join(', ')}) * (1.0 + 0.22 * lWeave + 0.16 * lSlub) * (0.92 + 0.1 * cloud);
          // the Greek key: around him (arc length about his axis), in cells; a rule, a gap, the key, a gap, a rule
          float kU = atan(vMarble.x, vMarble.z) * length(vMarble.xz) / ${KEY.cell.toFixed(4)};
          float kLine = 0.0, kBand = 0.0;
          ${KEY.bands.map(([a, b], i) => `{
            float kv = (vMarble.y - ${i === 0 ? 'hemY' : a.toFixed(3)}) / ${((b - a) / 12).toFixed(5)}; // 12 cells high, the lower band on his hem
            float inBand = step(0.0, kv) * step(kv, 12.0);
            int row = int(floor(kv));
            int col = int(mod(floor(kU), 8.0));
            int bits = row == 0 || row == 11 ? 255 : row >= 2 && row <= 9 ? int[8](${KEY_ROWS.join(', ')})[row - 2] : 0;
            float on = float((bits >> col) & 1) * inBand;
            float fine = 1.0 - smoothstep(0.35, 0.9, max(fwidth(kv), fwidth(kU))); // its cells under a pixel: the band's mean, not noise
            kLine = max(kLine, mix(0.45 * inBand, on, fine));
            kBand = max(kBand, inBand);
          }`).join('\n          ')}
          vec3 kCyan = vec3(${KEY.cyan.join(', ')});
          linen = mix(linen, kCyan, kLine);
          diffuseColor.rgb = mix(diffuseColor.rgb, linen * ${APOLLON_MATTE.tone.toFixed(2)}, tunic);
          totalEmissiveRadiance += vec3(${KEY.light.join(', ')}) * tunic * (kLine * ${KEY.glow.toFixed(2)} + kBand * ${KEY.halo.toFixed(2)}) * (0.85 + 0.15 * sin(veinTime * 1.1 + kU * 0.05));
        }` : ''}
        ${BODY === 'tunique' ? `{ // his skin polished gold, a little light of its own
          vec3 skinGold = vec3(${BODY_LOOK.skinGold.join(', ')}) * (0.92 + 0.1 * cloud);
          diffuseColor.rgb = mix(diffuseColor.rgb, skinGold * ${APOLLON_MATTE.tone.toFixed(2)}, bare);
          totalEmissiveRadiance += skinGold * bare * ${BODY_LOOK.skinGlow.toFixed(2)};
        }` : ''}
        ${BODY === 'deux' ? `{ // his tunic a warmer cream stone, its grey veins only
          vec3 cream = plain / vec3(${MARBLE.white.join(', ')}) * vec3(${BODY_LOOK.cream.join(', ')});
          diffuseColor.rgb = mix(diffuseColor.rgb, cream * ${APOLLON_MATTE.tone.toFixed(2)}, tunic);
          totalEmissiveRadiance += cream * tunic * 0.04;
        }` : ''}
        // his head's gold: sculpted, grooved, lit from within
        float onHead = smoothstep(${HAIR.above.toFixed(2)}, ${(HAIR.above + 0.02).toFixed(2)}, vMarble.y);
        float headGold = (1.0 - marble) * (1.0 - teamMask) * onHead; // all of his head that is not his face
        // his wreath's leaves apart from his hair, leaf by leaf (the user, 06/12: "faire ressortir les lauriers dans une autre texture")
        float laurel = headGold * smoothstep(0.8, 0.98, vLeaf); // tight: only round its flagged verts, not across the locks they share a triangle with
        float hair = headGold - laurel;
        // strands running out from his crown, waved a little
        vec3 fromCrown = vMarble - vec3(${HAIR.crown.join(', ')});
        float strand = atan(fromCrown.x, fromCrown.z) * 22.0 + vatNoise(vMarble * 25.0) * 5.0 + length(fromCrown) * 30.0;
        float groove = smoothstep(-0.6, 0.8, sin(strand)); // 0 in a groove, 1 on a ridge
        vec3 hairGold = vec3(${HAIR.gold.join(', ')}) * (0.78 + 0.22 * groove);
        diffuseColor.rgb = mix(diffuseColor.rgb, hairGold * ${APOLLON_MATTE.tone.toFixed(2)}, hair);
        float shimmer = smoothstep(0.85, 1.0, sin((vMarble.y * 9.0 + veinTime * 1.4)));
        totalEmissiveRadiance += vec3(${HAIR.gold.join(', ')}) * hair * (${HAIR.glow.toFixed(2)} * (0.4 + 0.6 * groove) + 0.5 * shimmer * groove);
        // the laurel: cyan, each leaf's facet catching the light on its own, a glint running round it
        vec3 leafN = normalize(cross(dFdx(vMarble), dFdy(vMarble)));
        float facet = 0.75 + 0.25 * abs(leafN.y) + 0.15 * vatHash(floor(vMarble * 60.0));
        float ringGlint = smoothstep(0.92, 1.0, sin(atan(vMarble.x - ${HAIR.crown[0].toFixed(3)}, vMarble.z - (${LAUREL.z.toFixed(3)})) * 1.0 - veinTime * 1.1));
        vec3 leafColour = ${APOLLON_TRY.teamLaurel ? 'teamColor' : `vec3(${LAUREL.cyan.join(', ')})`};
        diffuseColor.rgb = mix(diffuseColor.rgb, leafColour * facet * ${APOLLON_MATTE.tone.toFixed(2)}, laurel);
        totalEmissiveRadiance += leafColour * laurel * (${LAUREL.glow.toFixed(2)} * facet + 0.5 * ringGlint);
        ${BODY === 'actuel' ? '' : `{ // his eyes' light on his face round them (the user, 08/12: « les yeux plus forts », but no ball of light
          // floating before them): on his skin, so the brow and cheekbones still lit when his eyes are hidden from above
          float eyeLit = 0.0;
          ${APOLLON_EYES.map(([x, y, z]) => `{ vec3 ed = (vMarble - vec3(${x.toFixed(4)}, ${(y + EYE.up).toFixed(4)}, ${z.toFixed(4)})) / ${EYE.lightR.toFixed(3)}; eyeLit += exp(-dot(ed, ed)); }`).join('\n          ')}
          eyeLit = min(eyeLit, 1.0) * marble;
          // tinted, not only lit: cyan added to his white marble stayed white
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.45, 0.8) * ${APOLLON_MATTE.tone.toFixed(2)}, eyeLit * 0.85);
          totalEmissiveRadiance += vec3(0.05, 0.6, 1.0) * eyeLit * ${EYE.light.toFixed(2)};
        }`}
        ${APOLLON_TRY.cape === 'holo' ? `{ // his cape's rainbow sheen: its hue turning with the angle it is seen at, strongest along its folds' edges
          vec3 hv = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float hf = 1.0 - abs(dot(normal, hv));
          vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (hf * ${HOLO.bands.toFixed(2)} + dot(vMarble, vec3(0.6, 1.4, 0.8)) + vec3(0.0, 0.33, 0.67)));
          rainbow = mix(rainbow, teamColor * 1.3, ${HOLO.own.toFixed(2)}); // its hues held near his own colour: on a red cape the full rainbow went pink and yellow
          totalEmissiveRadiance += rainbow * teamMask * (0.15 + 0.85 * hf * hf) * ${HOLO.strength.toFixed(2)};
        }` : ''}
        ${CLOTH ? `{ // his cape as cloth, in his model's own space so its threads hold as he moves
          vec3 cv = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float facing = abs(dot(normal, cv));
          float across = (vMarble.x + vMarble.z) * 0.7071;
          ${APOLLON_TRY.cape === 'toile' ? `// warp over weft, gone where a thread is finer than a pixel; a slub running down it here and there
          float fine = 1.0 - smoothstep(0.5, 1.5, fwidth(vMarble.y * 900.0));
          float weave = sin(vMarble.y * 900.0) * sin(across * 900.0) * fine;
          float slub = vatNoise(vec3(across * 260.0, vMarble.y * 30.0, 3.0)) - 0.5;
          diffuseColor.rgb *= 1.0 + teamMask * (0.16 * weave + 0.14 * slub - 0.06);` : ''}
          ${APOLLON_TRY.cape === 'satin' ? `// smooth: light where it faces the eye, deep where it turns away, a fine twill across it
          float fine = 1.0 - smoothstep(0.5, 1.5, fwidth((vMarble.y + across) * 1300.0));
          float twill = sin((vMarble.y + across) * 1300.0) * fine;
          diffuseColor.rgb *= 1.0 + teamMask * (mix(-0.34, 0.12, facing * facing) + 0.05 * twill);
          totalEmissiveRadiance += (teamColor * 0.5 + 0.5) * teamMask * 0.2 * pow(facing, 5.0);` : ''}
          ${APOLLON_TRY.cape === 'velours' ? `// its pile: deep where it faces the eye, a soft light along its folds' edges
          float pile = vatNoise(vMarble * 420.0) - 0.5;
          diffuseColor.rgb *= 1.0 + teamMask * (mix(0.05, -0.42, pow(facing, 1.5)) + 0.08 * pile);
          totalEmissiveRadiance += (teamColor * 0.6 + 0.3) * teamMask * 0.45 * pow(1.0 - facing, 2.5);` : ''}
        }` : ''}
      }`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      // His cape is one sheet (tools/meshy/apollon-cape-sheet.py): its inside is its own cloth seen from behind, in shade.
      if (!gl_FrontFacing) {
        material.diffuseColor *= 1.0 - teamMask * ${CAPE_INSIDE.toFixed(2)};
        material.diffuseContribution *= 1.0 - teamMask * ${CAPE_INSIDE.toFixed(2)};
        totalEmissiveRadiance *= 1.0 - teamMask * ${CAPE_INSIDE.toFixed(2)};
      }
      ${CLOTH ? `material.clearcoat *= 1.0 - teamMask;${APOLLON_TRY.cape === 'velours' ? '' : '\n      material.sheenColor *= 1.0 - teamMask;'}` : ''}`);
  };
  const veinKey = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${veinKey()}veins${Object.values(MARBLE_LOOK).map(Number).join('')}${APOLLON_TRY.cape}${+APOLLON_TRY.teamLaurel}${BODY}`;
  godToon(m);
  if (MARBLE_LOOK.polish || MARBLE_LOOK.sss) {
    const toon = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      toon.call(m, shader, r);
      shader.fragmentShader = shader.fragmentShader
        .replace('reflectedLight.directSpecular = vec3(0.0);', MARBLE_LOOK.polish ? 'reflectedLight.directSpecular *= marble * 0.9; // the polished stone keeps its sheen' : 'reflectedLight.directSpecular = vec3(0.0);')
        .replace('reflectedLight.indirectDiffuse *= 0.6;', `reflectedLight.indirectDiffuse *= 0.6;
        ${MARBLE_LOOK.sss ? `// light going into the stone: its shade lifted softly and warmed, its edges lit through
        float sssWrap = clamp((dot(normal, godLight) + 0.7) / 1.7, 0.0, 1.0);
        reflectedLight.directDiffuse += toonFull * marble * (1.0 - toonTone) * sssWrap * 0.45 * vec3(1.0, 0.9, 0.82);
        reflectedLight.directDiffuse += toonFull * marble * pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 2.0) * 0.3 * vec3(1.0, 0.95, 0.9);` : ''}`);
    };
  }
  return m;
}

/** The engine's physical material wearing `m`'s paint and shaders, a light clear coat and sheen on it. */
function physicalOf(m: MeshStandardMaterial): MeshPhysicalMaterial {
  const p = new MeshPhysicalMaterial();
  MeshStandardMaterial.prototype.copy.call(p, m);
  Object.assign(p, { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey, userData: m.userData, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.5, sheenRoughness: 0.6 });
  p.sheenColor.setRGB(0.85, 0.9, 1.0);
  return p;
}

/** Loads the Blender models; types without one keep their placeholder. */
/** Jörmungand's straight body, loaded with its model. */
export let serpentShape: BufferGeometry | undefined;
export let serpentMap: Texture | undefined;

/** The Z socle's evolution egg (render/zshell.ts), Meshy's from the user's pick of 07/12: its shell in place, baked. */
export let eggShape: BufferGeometry | undefined;
export let eggMap: Texture | undefined;

/** `onProgress`: as each type's model arrives, how many are in, of how many, and which that one is. */
export async function loadModels(types: string[], onProgress?: (done: number, total: number, type: string) => void): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // Meshy models are meshopt-compressed
  let done = 0;
  const count = <T,>(p: Promise<T>, total: number, type: string) => p.finally(() => onProgress?.(++done, total, type));
  // A type drawn with another's model (LOOKS) is loaded only if it has a Meshy model of its own.
  const todo = types.filter((type) => !LOOKS[type] || STATIC_MESHY.includes(type));
  for (const [look, unit] of Object.entries(MODEL_UNIT)) if (todo.includes(unit) && !todo.includes(look)) todo.push(look);
  // Isdaris in the match: the HD marble, if the pack is on, ready before fableLights hands it to the buildings.
  if (!marbleMap && todo.some(isIsdaris)) {
    const hd = await hdTexture('marbre-isdaris');
    if (hd) {
      hd.wrapS = hd.wrapT = RepeatWrapping;
      hd.anisotropy = 4;
      marbleMap = hd;
    }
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
    } catch {
      // the egg drawn as plates of its own (zshell.ts)
    }
  }
  await Promise.all(
    todo.map((type) => count((async () => {
      // Jörmungand's body (render/serpent.ts): Meshy's snake, straightened, bent along its rings in the game.
      if (type === 'jormungandr' && !serpentShape) {
        const g = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/jormungandr-corps.glb`)).scene;
        g.traverse((o) => {
          if (!(o instanceof Mesh) || serpentShape) return;
          serpentShape = o.geometry as BufferGeometry;
          serpentMap = (o.material as MeshStandardMaterial).map ?? undefined;
          if (serpentMap) serpentMap.anisotropy = 4;
        });
      }
      const character = CHARACTERS[type];
      const meshy = !new URLSearchParams(location.search).has('proc');
      if (meshy && STATIC_MESHY.includes(type)) {
        try {
          const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${type}-${ALT_MODEL[type] && new URLSearchParams(location.search).get('alt') === ALT_MODEL[type] ? ALT_MODEL[type] : 'meshy'}.glb`);
          await hdSkin(type, gltf.scene);
          if (type === 'portail') sinkPlate(gltf.scene);
          if (type === 'drake') templateClips.set(type, flightClips(gltf.animations));
          gltf.scene.traverse((o) => {
            // From the model's own textured material, not whichever part comes first (a plain added part, the
            // Drone's bin floor, made it the whole model's skin).
            if (o instanceof Mesh && (o.material as Material).name === 'meshy' && !meshySkins.has(type)) meshySkins.set(type, TEAM_COLORS.map((c, i) => follow(i, true, teamSkin(o.material as MeshStandardMaterial, c, noRim(type) ? 0 : DEFS[type]?.kind === 'building' || NO_TEAM_RIM.has(type) ? 0.22 : 0.45, isHuman(type), DEFS[type]?.kind === 'unit' && !NO_TEAM_RIM.has(type), DEFS[type]?.kind === 'unit' && isIsdaris(type), isZ(type), isHuman(type), noRim(type) ? 0 : undefined))));
            if (TEAM_BAND[type] && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => teamBand(m, TEAM_BAND[type]));
            if (VATS[type] && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => vatGlow(m, VATS[type]));
            if (TWO_SIDED.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => (m.side = DoubleSide));
            if (FLAT_BAND.has(type) && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach(flatBand);
            // Thor's gold runes, his texture's only light of its own (tools/meshy/thornouveau.py: their glyphs' emissive map).
            if (type === 'thor' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => (m.emissiveIntensity = THOR_RUNES));
            if (type === 'odin' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => capeTeam(m, 2040 / 2560));
            // Athéna's the same: her cape's band the atlas's last 512 rows (tools/meshy/athena-cape.py), her robe's blue her own.
            if (type === 'athena' && o instanceof Mesh && o.material.name === 'meshy') meshySkins.get(type)!.forEach((m) => capeTeam(m, 2048 / 2560));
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
              meshySkins.get(type)!.forEach((m) => domeGlow(m, o.geometry.boundingBox!.min.y, o.geometry.boundingBox!.max.y, 0.76));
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
              gltf.scene.add(dress);
            } catch {
              // not built yet: the bare Meshy model
            }
          }
          if (PLANTED.has(type)) plantedFoot(gltf.scene);
          if (RIGS[type] && ((DEFS[type] ?? DEFS[MODEL_UNIT[type]])?.kind === 'unit' || type === 'furieux')) procRig(gltf.scene, RIGS[type]);
          // A Z machine's parts (body, legs, shins…) as one skinned mesh per material, as the Blender ones.
          if (isZ(type) && DEFS[type]?.kind === 'unit' && !STATIC_YAW[type]) rigidSkin(gltf.scene);
          if (type === 'grandconseil') grandDome(gltf.scene);
          if (type === 'asgaard') portalVortex(gltf.scene);
          if (GEODE[type]) geodeGlow(gltf.scene, GEODE[type]);
          if (VATS[type]) vatMotes(gltf.scene, VATS[type]);
          fableLights(gltf.scene);
          if (type === 'modrelais') liftBeam(gltf.scene);
          // after fableLights, which would light its leaves
          if (YGG.includes(type)) plantedLeaves(gltf.scene, type.startsWith('furieux') ? 'ember' : type.startsWith('protecteur') ? 'silver' : 'gold');
          if (type.startsWith('furieux')) furieuxEyes(gltf.scene);
          // on the uprooted one too (the user, 04/12): the trunk stays rigid as the roots crawl, so the ring rides with it
          if (type.startsWith('protecteur')) runeRing(gltf.scene);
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
          const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${type}-${ALT_MODEL[type] && new URLSearchParams(location.search).get('alt') === ALT_MODEL[type] ? ALT_MODEL[type] : 'meshy'}.glb`);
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
          if (skin && type === 'apollon') apollonLook(gltf.scene);
          if (skin && character.weapon) {
            const weapon = (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${character.weapon}-meshy.glb`)).scene;
            await hdSkin(character.weapon, weapon);
            weapon.traverse((o) => o instanceof Mesh && litProp(o.material as MeshStandardMaterial));
            if (isHuman(type)) weapon.traverse((o) => o instanceof Mesh && (o.material as MeshStandardMaterial).color.multiplyScalar(1.4));
            arm(gltf.scene, gltf.animations, weapon, character.grip ?? 'rifle');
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
            brace(gltf.scene, gltf.animations, board);
          }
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
              skins: TEAM_COLORS.map((c, i) => follow(i, true, type === 'apollon' ? apollonSkin(teamSkin(skin!, c, 0)) : teamSkin(skin!, c, 0.45, false, true, !isHuman(type) && !isDieux(type), false, isHuman(type), noRim(type) ? 0 : character.rim, OWN_METAL.has(type)))),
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
        if (type.startsWith('zw_')) {
          // A Z weapon module: the light wear of the Z machines it sits on, and only a faint rim (a strong warm one read as a
          // pale yellow outline round every module).
          if (WEAPON_DISCS[type]) trimDisc(gltf.scene, WEAPON_DISCS[type]);
          // Its plain parts as one mesh (the Mitrailleuse's seven materials, on every Drone de combat: two draws); the
          // moving or looked-up parts (arm, saw, tools, lit rings) stay apart.
          mergePlain(gltf.scene, /^(zw_(arm|saw|tool)|zring|zlens)/, 'zw', (m) => (weather(m, 0.05), rimLight(m, 0.1)));
          gltf.scene.traverse((o) => o instanceof Mesh && (weather(o.material as Material, 0.05), rimLight(o.material as Material, 0.1)));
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
          // Its veils write no depth: drawn after every see-through layer on the ground (stains, paving, creep, scorch
          // marks, footprints, all at 1 or below), as the glass shells are, or those were laid over it (bug 245).
          if (type === 'esprit') gltf.scene.traverse((o) => o instanceof Mesh && [o.material].flat().some((m) => m.transparent) && (o.renderOrder = 2));
          if (isGod(d)) dropGodCircle(gltf.scene);
        }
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

/**
 * A Z machine as one skinned mesh per material: a Hexapode's 51 parts become 10 draw calls. Each part is a bone
 * moving only its own vertices, so the legs, shins and wheels the animation turns carry their parts as before.
 * The parts stay where they were, for measuring, on a layer no camera, light or ray sees.
 */
function rigidSkin(scene: Group): void {
  // Only where parts share materials: one skin per material is no fewer draws than one mesh per part.
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && !inCargo(o) && meshes.push(o));
  if (new Set(meshes.map((m) => m.material)).size >= meshes.length) return;
  scene.updateMatrixWorld(true);
  const all: Object3D[] = [];
  scene.traverse((o) => all.push(o));
  const bones: Object3D[] = [];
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
export function arm(character: Group, clips: AnimationClip[], weapon: Group, grip: Grip): void {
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
  weapon.scale.setScalar(character.scale.x);
  const aim = { rifle: left.getWorldPosition(new Vector3()), hast: left.getWorldPosition(new Vector3()), pole: weapon.position.clone().add(new Vector3(0, 1, 0.45)), staff: weapon.position.clone().add(new Vector3(0, 1, 0.06)), drill: weapon.position.clone().add(new Vector3(0, -1, 0.35)) };
  // Its point along +Z (prop.py), in its own units, measured while it is only moved and scaled: a drilling Serf puts it
  // on the ground (units.ts, holdBit).
  weapon.updateMatrixWorld(true);
  weapon.name = 'held';
  weapon.userData.tip = (new Box3().setFromObject(weapon, true).max.z - weapon.position.z) / weapon.scale.z;
  weapon.lookAt(aim[grip]);
  // A prop built of flat faces (tools/meshy/lancegrenades.py, a glTF extra on its node) opts out of the rim light: seen
  // edge-on by the high camera, whole faces went white.
  let rim = true;
  weapon.traverse((o) => {
    if (o.userData.noRim) rim = false;
  });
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
 * of the field's glowing ore named `cargo`, shows only while the Serf carries (render/units.ts). Two shoulder straps
 * run from its top over the shoulders down the chest. Placed as the idle clip holds the body, then parented to the
 * upper spine: it bends with the drill pose, walks, falls and darkens (toCorpse) with the body.
 */
function backBasket(character: Group, clips: AnimationClip[]): void {
  const spine = character.getObjectByName('Spine');
  const shoulders = [character.getObjectByName('LeftArm'), character.getObjectByName('RightArm')].filter((o): o is Object3D => !!o);
  const stance = clips.find((c) => c.name === 'idle');
  if (!spine || !stance || shoulders.length < 2) return;
  const mixer = new AnimationMixer(character);
  mixer.clipAction(stance).play();
  mixer.update(0);
  character.updateMatrixWorld(true);
  const height = new Box3().setFromObject(character, true).getSize(new Vector3()).y;
  const k = height / 0.72; // drawn for a 0.72 Serf
  const leather = mat(0x3d2817, { roughness: 0.85 });
  const brass = mat(0xb08a3a, { metalness: 0.8, roughness: 0.35 });
  const carrier = new Group();
  carrier.name = 'basket';
  const steel = mat(0x9ca2a8, { metalness: 0.6, roughness: 0.45, flatShading: true, side: DoubleSide });
  carrier.add(vessel([[0, 0], [0.068, 0], [0.072, 0.01], [0.09, 0.19], [0.095, 0.2]], k, steel, 8));
  carrier.add(band(0.074, 0.03, 0.009, k, brass), band(0.092, 0.185, 0.01, k, brass));
  // Rivets along the upper band.
  for (let n = 0; n < 8; n++) {
    const a = (n / 8) * Math.PI * 2;
    const rivet = new Mesh(new SphereGeometry(0.006 * k, 4, 3), brass);
    rivet.position.set(Math.cos(a) * 0.094 * k * 0.85, 0.15 * k, Math.sin(a) * 0.094 * k * 0.72);
    carrier.add(rivet);
  }
  // A small power cell on the outside of its back, a touch of the jackhammer's cyan, not a lantern.
  const cell = new Mesh(new CapsuleGeometry(0.009 * k, 0.045 * k, 3, 8), mat(0x3ccbe8, { emissive: 0x1fa8d8, emissiveIntensity: 0.55, roughness: 0.3 }));
  cell.position.set(0, 0.1 * k, -0.072 * k);
  carrier.add(cell);
  for (const y of [0.07, 0.13]) {
    const cap = new Mesh(new CylinderGeometry(0.012 * k, 0.012 * k, 0.008 * k, 8), brass);
    cap.position.set(0, y * k, -0.072 * k);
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
  carrier.position.set(at.x, at.y - 0.14 * height, at.z - 0.095 * height);
  carrier.rotation.x = -0.18;
  // Shoulder straps (world points, the stance's): from the carrier's top, over each shoulder, down the chest.
  const straps = new Group();
  for (const shoulder of shoulders) {
    const s = shoulder.getWorldPosition(new Vector3());
    const dx = s.x - at.x;
    const pts = [
      new Vector3(at.x + dx * 0.55, at.y + 0.1 * height, at.z - 0.085 * height),
      new Vector3(at.x + dx * 0.7, s.y + 0.03 * height, at.z - 0.03 * height),
      new Vector3(at.x + dx * 0.72, s.y + 0.02 * height, at.z + 0.045 * height),
      new Vector3(at.x + dx * 0.65, s.y - 0.1 * height, at.z + 0.075 * height),
      new Vector3(at.x + dx * 0.6, s.y - 0.22 * height, at.z + 0.07 * height),
    ];
    straps.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 12, 0.006 * k, 4), leather));
  }
  mergeByMaterial(cargo);
  // The carrier and its straps (steel, brass, the cell's glow, leather) as one mesh in the carrier's space: one draw a
  // pass instead of four, 20 to 40 Serfs a side. The load stays apart (shown only while it carries).
  carrier.updateMatrixWorld(true);
  straps.updateMatrixWorld(true);
  const into = carrier.matrixWorld.clone().invert();
  const pieces = carrier.children.filter((o): o is Mesh => o instanceof Mesh);
  const one = oneSurface([...pieces.map((o): [Mesh, Matrix4] => [o, o.matrix]), ...straps.children.map((o): [Mesh, Matrix4] => [o as Mesh, into.clone().multiply(o.matrixWorld)])]);
  if (one) {
    carrier.remove(...pieces);
    carrier.add(one);
    straps.clear();
  } else {
    mergeByMaterial(carrier);
    mergeByMaterial(straps);
  }
  for (const part of [carrier, straps]) {
    if (!part.children.length) continue;
    part.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = true;
    });
    part.updateMatrixWorld(true);
    spine.attach(part);
  }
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
function mergePlain(group: Object3D, keep?: RegExp, key?: string, dress?: (m: MeshStandardMaterial) => void): void {
  group.updateMatrixWorld(true);
  const into = group.matrixWorld.clone().invert();
  const kept = (o: Object3D | null): boolean => !!o && o !== group && (!!keep?.test(o.name) || kept(o.parent));
  const meshes: Mesh[] = [];
  group.traverse((o) => o instanceof Mesh && !(o instanceof SkinnedMesh) && !Array.isArray(o.material) && !o.children.length && !kept(o) && !/^team|^tag$|^meshy$/.test(o.material.name) && meshes.push(o));
  const one = oneSurface(meshes.map((o) => [o, into.clone().multiply(o.matrixWorld)]), key, dress);
  if (!one) return;
  for (const o of meshes) o.removeFromParent();
  group.add(one);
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
  asgaard: { glow: 0.25, veil: 0.35, drop: /^sun_veil$/, tone: { marble: [0.6, 0.9], marble2: [0.75, 0.9], gold: [0.8, 0.65] } },
  // the Temple and the Extracteur (04/12): their white marble haloed in the bloom as the Porte's did
  temple: { glow: 1, veil: 1, drop: /(?!)/, tone: { body: [0.78, 0.9], meshy: [0.58, 0.9] } },
  puitsdivin: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.85, 0.9] } },
  // the Antre's pale limestone: its top haloed in the bloom at 0.85
  antre: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.65, 0.9] } },
  // the Temple primordial's white marble, as the Antre's limestone
  primordial: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.65, 0.9] } },
  // the Artefacterie's white marble, as the Antre's limestone
  artefacterie: { glow: 1, veil: 1, drop: /(?!)/, tone: { meshy: [0.65, 0.9] } },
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

/**
 * A shield on the left arm: its face turned forward and a little out to the left, upright, its middle at the left
 * hand as the idle clip holds it, then parented to that hand so it follows every swing and falls with the body.
 * The board comes from prop.py (longest side along +Z, its thinnest across the face).
 */
function brace(character: Group, clips: AnimationClip[], board: Group): void {
  const stance = clips.find((c) => c.name === 'idle');
  const hand = character.getObjectByName('LeftHand');
  if (!stance || !hand) return;
  const mixer = new AnimationMixer(character);
  mixer.clipAction(stance).play();
  mixer.update(0);
  character.updateMatrixWorld(true);
  board.scale.setScalar(character.scale.x);
  board.updateMatrixWorld(true);
  const box = new Box3().setFromObject(board, true);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  // Its axes: tall along Z (prop.py), thin across X or Y; the face looks along the thin one.
  const thin = size.x < size.y ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const wide = size.x < size.y ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  // Into the world: tall up, the face forward (+Z, the model's front) turned 20 degrees out to the left (+X).
  const face = new Vector3(Math.sin(0.35), 0, Math.cos(0.35));
  const up = new Vector3(0, 1, 0);
  const across = new Vector3().crossVectors(up, face);
  // The Rodin board's painted face looks down its thin axis's negative side (its handle is on the positive one).
  const from = new Matrix4().makeBasis(wide.clone().negate(), thin.clone().negate(), new Vector3(0, 0, 1));
  const to = new Matrix4().makeBasis(across, face, up);
  const turn = to.multiply(from.invert());
  const holder = new Group();
  holder.name = 'shield';
  board.position.sub(centre); // its middle on the holder's origin
  board.applyMatrix4(turn);
  holder.add(board);
  // Held a little out from the hand, on the outside of the forearm, the face outwards.
  holder.position.copy(hand.getWorldPosition(new Vector3())).addScaledVector(face, 0.06 * size.z);
  holder.updateMatrixWorld(true);
  hand.attach(holder);
  mixer.stopAllAction();
}

/** Frees what a preview copy allocated for itself (its cloned skeletons' bone textures, a placeholder's shapes). */
export function freePreview(object: Object3D): void {
  free(object);
}

/** A fresh copy of a type's model in a team's colours, with its clips when rigged (HUD portrait). */
export function preview(type: string, owner: number): { object: Group; clips: AnimationClip[] } {
  const object = model(type, teamMaterials[owner] ?? teamMaterials[0]);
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
  if ((DEFS[type] as BuildingDef | undefined)?.moduleOf) gridSeat(g, type);
  if (type === 'portail') g.add(portailPlinth());
  if (isGod(DEFS[type])) godShine(g, type, veinTime);
  if (type === 'thor') hammerAura(g);
  return g;
}

function makeModel(type: string, team: Material, seed = 0): Group {
  if (!templates.has(type)) type = LOOKS[type] ?? type;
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
  if (t.userData.rig) {
    let own: Skeleton | undefined;
    g.traverse((o) => {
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
    const ti = teamMaterials.indexOf(team as MeshStandardMaterial);
    if (name === 'team') o.material = o.geometry.getAttribute('color') ? ((noRim(type) ? teamPaintedBare : teamPainted)[ti] ?? team) : team;
    const map = (o.material as MeshStandardMaterial).map;
    if (name === 'team_canvas' && map) o.material = teamCloth(map, ti);
    if (name === 'team_glow' && teamGlow[ti]) {
      o.material = teamGlow[ti];
      veins.push([o, veinHalo[ti]]);
    }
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
    godAura(g, t);
    godPick(g, silhouette(t));
  }
  return g;
}

/**
 * A god's halo: a soft disc of gold light behind the head and a fainter glow round the body, always facing the
 * camera, so the four gods read as gods among their troops (the user's rule for the Dieux).
 */
const godTop = new WeakMap<Object3D, number>();
let auraTexture: CanvasTexture | undefined;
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

function godAura(g: Object3D, template: Object3D): void {
  let top = godTop.get(template);
  if (top === undefined) {
    const box = new Box3().setFromObject(template);
    godTop.set(template, (top = box.max.y));
  }
  if (!auraTexture) {
    const [c, x] = canvas2d(128);
    const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,240,200,0.9)');
    grad.addColorStop(0.35, 'rgba(255,214,130,0.45)');
    grad.addColorStop(0.7, 'rgba(120,240,220,0.15)');
    grad.addColorStop(1, 'rgba(120,240,220,0)');
    x.fillStyle = grad;
    x.fillRect(0, 0, 128, 128);
    auraTexture = new CanvasTexture(c);
    auraTexture.colorSpace = SRGBColorSpace;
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
    case 'modpyramide':
    case 'modporte':
    case 'modobservatoire':
    case 'modautel': {
      // Point 321, provisional till their models are validated: a marble slab on the module's 2 tiles, a cyan line round
      // it, and the shape the piece is known by (its Sculta model: tools/blender/isdaris/sculta/<name>.sculta).
      const w = (DEFS[type] as { size: number }).size * 0.9;
      add(new BoxGeometry(w, 0.18, w), gridMarble, 0, 0.09, 0);
      add(new BoxGeometry(w * 0.92, 0.03, w * 0.92), gridLine, 0, 0.17, 0);
      add(new BoxGeometry(w * 0.86, 0.06, w * 0.86), gridMarble, 0, 0.2, 0);
      if (type === 'modpyramide') add(new ConeGeometry(w * 0.52, 1.1, 4), gridMarble, 0, 0.78, 0).rotation.y = Math.PI / 4;
      if (type === 'modporte') {
        for (const x of [-0.42, 0.42]) add(new BoxGeometry(0.26, 1.3, 0.3), gridMarble, x * w * 0.6, 0.88, 0);
        add(new BoxGeometry(w * 0.72, 0.18, 0.34), gridMarble, 0, 1.6, 0);
        add(new BoxGeometry(w * 0.42, 1.2, 0.04), gridLine, 0, 0.84, 0);
      }
      if (type === 'modobservatoire') {
        add(new CylinderGeometry(0.22, 0.38, 1.5, 6), gridMarble, 0, 0.98, 0);
        add(new SphereGeometry(0.22, 16, 10), gridLine, 0, 1.86, 0.06);
      }
      if (type === 'modautel') {
        for (const x of [-1, 1]) add(new BoxGeometry(0.16, 1.2, 0.5), gridMarble, x * w * 0.34, 0.83, 0).rotation.z = x * 0.22;
        add(new TorusGeometry(0.34, 0.035, 8, 32), gridLine, 0, 0.95, 0);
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
 * Point 321, a grid module drawn as part of its building (the user 14/12). Round the Trône, whose socle is turned an
 * eighth to the tiles: « les orienter dans le même sens que le socle du bâtiment […] le socle des extensions colle le
 * socle du bâtiment principal »; turned as it, and pulled in from its corner till the two socles touch (the corner's
 * tiles stay the module's: the building's own corner, between them, is empty ground). Round the Orbe: « une liaison
 * entre les socles et le socle du bâtiment. Cette liaison appartiendra aux extensions »: a marble slab from the module
 * to the Orbe's, in its model, so it rises and falls with it.
 */
const SOCLE = new Map<string, number>();
/** The modules drawn smaller than their tiles (user's notes 15/12: « un peu grandes par rapport au bâtiment principal »); drawing only. */
const GRID_SCALE = 0.7;
/**
 * Proposal (the user 15/12: « plus de continuité entre les socles et celui du bâtiment principal […] reprendre sur le
 * bâtiment principal le principe des bordures cyan avec halo »): a marble plinth over its tiles, as high as its modules'
 * platforms, edged in cyan with a glow as their socles are; theirs lie on it.
 */
function portailPlinth(): Group {
  const g = new Group();
  g.name = 'portail_plinth';
  // As far back as its body and its modules (PORTAIL_BACK); the model's own base plate before it sunk (sinkPlate).
  // Its east and west sides meet the platforms (gridSeat), edge to edge: no line there, the cyan only round the whole.
  // Its front at its socle's, its ramp off it (the user 15/12: « La rampe elle doit être hors dalle »), as its modules' platforms.
  const [x, z0, z1] = [PORTAIL_PLINTH, PORTAIL_BACK - PORTAIL_PLATE, PORTAIL_BACK + PORTAIL_PLATE];
  gridPlate(g, -x, x, z0, z1, [[-x, z0, x, z0], [-x, z1, x, z1]]);
  // In tiles, as its modules' platforms: out of the Portail's drawn scale (LOOK_SCALE) it sits in.
  g.scale.setScalar(1 / (LOOK_SCALE.portail ?? 1));
  return g;
}
/** A Portail's plinth's half width (tiles), and its platforms' half width round a module's middle (gridSeat). */
const PORTAIL_PLINTH = 1.5;
const PORTAIL_PLATE = 1.05;
/**
 * The Portail's model's own base plate before its socle, under its ramp (0.1 high, out to its ramp's foot): its plinth
 * (portailPlinth) stops at the socle, and the plate showed past it with its own cyan line. Its front corners (wide of
 * the ramp) pulled back under the plinth, the ramp's foot set down on the ground it then stands on. In the model's
 * units (measured on portail-meshy.glb), kept within its quantised range: nothing below its lowest point.
 */
function sinkPlate(scene: Object3D): void {
  const [PLATE_UNDER, SOCLE_FRONT, RAMP_HALF] = [0.1, 0.45, 0.8];
  scene.updateMatrixWorld(true);
  const v = new Vector3();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const pos = o.geometry.getAttribute('position');
    const inv = o.matrixWorld.clone().invert();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.y >= PLATE_UNDER || v.z <= SOCLE_FRONT) continue;
      if (Math.abs(v.x) > RAMP_HALF) v.z = SOCLE_FRONT;
      else v.y = 0;
      v.applyMatrix4(inv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    o.geometry.computeBoundingBox();
    o.geometry.computeBoundingSphere();
  });
}
/** Over the Portail's model's own base plate (0.1 of its 3.2, drawn at 1.18). */
export const PLATE_TOP = 0.13;
/** A marble plate from x0 to x1, z0 to z1, PLATE_TOP high, a cyan line along each of `edges` (x, z to x, z). */
function gridPlate(parent: Object3D, x0: number, x1: number, z0: number, z1: number, edges: [number, number, number, number][]): void {
  const add = (o: Mesh, x: number, y: number, z: number) => {
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const slab = add(new Mesh(new BoxGeometry(x1 - x0, PLATE_TOP, z1 - z0), gridMarble), (x0 + x1) / 2, PLATE_TOP / 2, (z0 + z1) / 2);
  slab.castShadow = slab.receiveShadow = true;
  for (const [ax, az, bx, bz] of edges) {
    const [lx, lz] = [Math.abs(bx - ax), Math.abs(bz - az)];
    if (lx + lz < 1e-3) continue;
    const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
    // Drawn just inside the plate's edge, so two plates meeting show one straight line.
    const [ix, iz] = [lz > lx ? Math.sign((x0 + x1) / 2 - mx) * 0.03 : 0, lx >= lz ? Math.sign((z0 + z1) / 2 - mz) * 0.03 : 0];
    add(new Mesh(new BoxGeometry(Math.max(lx, 0.06), 0.03, Math.max(lz, 0.06)), gridLine), mx + ix, PLATE_TOP, mz + iz);
  }
}
/** How far (tiles) a Portail's modules are drawn in from their places towards it (gridSeat, portailPull), set on images. */
const PORTAIL_SIDE_PULL = 0.4;
/**
 * A Portail's module's shift (x, z) from its tiles' middle, from the building's middle seen from it (`hx`, `hz`). A side's
 * straight in and centred on the building's side (the user 15/12: the Cuves « à cheval sur 6 et 9, mais pas en 6 »: a
 * 2-tile module on a 3-tile side lies half a tile off). The corner 3 in one column with the 6, half a tile in towards it.
 * All of them PORTAIL_BACK to the north.
 */
function portailPull(hx: number, hz: number): [number, number] {
  // The east column (3 and 6) further in, the Cuve's arch on the Portail's body (the user 15/12: « vraiment arc-boutant »).
  const pull = hx < 0 ? PORTAIL_ARCH_PULL : PORTAIL_SIDE_PULL;
  if (Math.abs(Math.abs(hx) - Math.abs(hz)) < 1e-6) return [Math.sign(hx) * pull, Math.sign(hz) * 0.5 + PORTAIL_BACK];
  return Math.abs(hx) > Math.abs(hz) ? [Math.sign(hx) * pull, hz + PORTAIL_BACK] : [hx, Math.sign(hz) * pull + PORTAIL_BACK];
}
/** Its arch's tip 0.74 tile from the Cuve's middle, the body's side 0.9 from the Portail's: measured on their models. */
const PORTAIL_ARCH_PULL = 0.86;
/** The Portail's body and socle stand back from its tiles, its ramp ahead to the south: its modules drawn as far back
 * (tiles, along z), lined up with them (the user 15/12: « alignés avec le corps du bâtiment »); measured on its model. */
const PORTAIL_BACK = -0.44;
/** How far a module is drawn off its tiles' middle (x, z in tiles), once its model is in: its selection ring follows (units.ts). */
export const SEAT_SHIFT = new Map<string, [number, number]>();
/** How far a building's socle reaches from its middle along the tiles (half its model's width), once loaded. */
function socleReach(host: string): number {
  const known = SOCLE.get(host);
  if (known !== undefined) return known;
  const t = templates.get(host);
  const box = t && new Box3().setFromObject(t);
  if (!box || box.isEmpty()) return (DEFS[host] as BuildingDef).size / 2;
  const r = (box.max.x - box.min.x) / 2;
  SOCLE.set(host, r);
  return r;
}
function gridSeat(g: Group, type: string): void {
  const [host, at] = Object.entries(MODULES).flatMap(([h, list]) => list.filter(([, m]) => m === type).map(([, , a]) => [h, a] as const))[0] ?? [];
  if (!host || !at) return;
  const [hs, ms] = [(DEFS[host] as BuildingDef).size, (DEFS[type] as BuildingDef).size];
  // The building's middle seen from the module's, in tiles (x, then y as the world's z).
  const [hx, hz] = [hs / 2 - (at[0] + ms / 2), hs / 2 - (at[1] + ms / 2)];
  // The Psycho-assembleur's modules, drawn as they are, linked to it in marble too (the user 15/12: « Oui »).
  if (!GRID_HOSTS.includes(host)) {
    g.add(gridLink(ms, hx, hz, 1, 0.145));
    return;
  }
  // The Portail's modules, made at its scale on their 2x2 socles (ccf12778), drawn as they are.
  const k = host === 'portail' ? 1 : GRID_SCALE;
  const seat = new Group();
  seat.name = 'grid_seat';
  seat.add(...g.children);
  seat.scale.setScalar(k);
  g.add(seat);
  const reach = socleReach(host);
  if (host === 'trone') {
    seat.rotation.y = Math.PI / 4;
    seat.updateMatrixWorld(true);
    const box = new Box3().setFromObject(seat);
    // Both socles diamonds on the tiles: touching when the middles are their two reaches apart, counted along x then y.
    const d = (reach + (box.max.x - box.min.x) / 2) / 2;
    seat.position.set(hx - Math.sign(hx) * d, 0, hz - Math.sign(hz) * d);
    // Linked to the socle in marble as round the Orbe (the user 15/12: a thread of sand stayed between them): in the
    // seat's turned, scaled frame, where the building's middle lies along one of its axes.
    const [wx, wz, c] = [Math.sign(hx) * d, Math.sign(hz) * d, Math.SQRT1_2];
    seat.add(gridLink(ms, ((wx - wz) * c) / GRID_SCALE, ((wx + wz) * c) / GRID_SCALE, 1));
    return;
  }
  if (host === 'portail') {
    // Pulled in towards it (the user 15/12: « trop loin du portail, il faut les rapprocher »), drawing only (portailPull):
    // its places stay those of the grid.
    const [sx, sz] = portailPull(hx, hz);
    seat.position.set(sx, 0, sz);
    SEAT_SHIFT.set(type, [sx, sz]);
    const link = new Group();
    link.name = 'grid_liaison';
    // Its platform, from its far side to the Portail's plinth (portailPlinth), edge to edge with it, as high, in the same
    // marble: the cyan only round the whole (the user 15/12: « pas propre au niveau de la jonction sur les dalles »). The
    // places 3 and 6 on one platform (« réellement unifié en un seul grand rectangle avec deux emplacements
    // matérialisés »): each module lays its half, from its far end to the middle between the two, its own place outlined
    // on it, so either one alone shows its own.
    const dir = -Math.sign(hx); // from the Portail out to this module, along x
    const xi = hx + dir * PORTAIL_PLINTH; // the plinth's side, in this module's frame
    const xo = sx + dir * PORTAIL_PLATE;
    const [pz0, pz1] = [hz + PORTAIL_BACK - PORTAIL_PLATE, hz + PORTAIL_BACK + PORTAIL_PLATE]; // the plinth's back and front
    const other = MODULES[host].find(([, m, a]) => m !== type && a[0] === at[0] && Math.abs(a[1] - at[1]) <= ms + 1);
    let [zf, zm] = [sz - PORTAIL_PLATE, sz + PORTAIL_PLATE];
    if (other) {
      const [, oz] = portailPull(hs / 2 - (other[2][0] + ms / 2), hs / 2 - (other[2][1] + ms / 2));
      const far = other[2][1] - at[1] + oz; // the other's middle from this one's tiles' middle, along z
      [zf, zm] = [sz - Math.sign(far) * PORTAIL_PLATE, (sz + far) / 2];
    }
    let [za, zb] = [Math.min(zf, zm), Math.max(zf, zm)];
    // Its front end beside the plinth carried on to the plinth's front: one straight line at the ramp's foot.
    if ((!other || zf === zb) && zb > pz0 && zb < pz1) [zf, zb] = [zf === zb ? pz1 : zf, pz1];
    const edges: [number, number, number, number][] = [[xo, za, xo, zb]];
    // Its side against the Portail lined only where the plinth is not.
    if (za < pz0) edges.push([xi, za, xi, Math.min(zb, pz0)]);
    if (zb > pz1) edges.push([xi, Math.max(za, pz1), xi, zb]);
    // Its ends: both alone, only the far one when it shares the platform.
    for (const z of other ? [zf] : [za, zb]) edges.push([xi, z, xo, z]);
    gridPlate(link, Math.min(xi, xo), Math.max(xi, xo), za, zb, edges);
    if (other) {
      // Its place on it: a square of cyan a little wider than the module's socle.
      const sq = ms * 0.9 + 0.1;
      const line = (w: number, d: number, x: number, z: number) => {
        const o = new Mesh(new BoxGeometry(w, 0.03, d), gridLine);
        o.position.set(x, PLATE_TOP + 0.005, z);
        link.add(o);
      };
      for (const n of [-1, 1]) {
        line(sq, 0.04, sx, sz + (n * sq) / 2);
        line(0.04, sq, sx + (n * sq) / 2, sz);
      }
    }
    g.add(link);
    return;
  }
  g.add(gridLink(ms, hx, hz, k));
}
/**
 * A module's slab carried on, its whole width, from its side facing its building in under the building (`hx`, `hz`: the
 * building's middle from the module's, in tiles; `k`: the module's drawn scale); a cyan line along each edge, as round
 * the slab, `top` high. Every module's own, and so its place's too (module-places.ts).
 */
export function gridLink(ms: number, hx: number, hz: number, k: number, top = 0.2 * k): Group {
  // At a corner (the Portail's 3, 7 and 9: square socles touching by a corner), a slab along the diagonal, half as wide,
  // from under the module to under the building: only the bit across the corners shows.
  if (Math.abs(Math.abs(hx) - Math.abs(hz)) < 1e-6) {
    const link = gridLink(ms / 2, Math.hypot(hx, hz) + (ms * 0.9 * k) / 4, 0, k, top);
    link.rotation.y = Math.atan2(-hz, hx);
    return link;
  }
  const alongX = Math.abs(hx) > Math.abs(hz);
  const [h, half] = [alongX ? hx : hz, (ms * 0.9 * k) / 2];
  const len = Math.abs(h) - half - 0.6;
  const link = new Group();
  const box = (w: number, y: number, d: number) => (alongX ? new BoxGeometry(d, y, w) : new BoxGeometry(w, y, d));
  const mid = Math.sign(h) * (half + len / 2);
  const parts: [BoxGeometry, Material, number, number][] = [
    [box(half * 2, top, len), gridMarble, 0, top / 2],
    ...[-1, 1].map((n): [BoxGeometry, Material, number, number] => [box(0.05, 0.03, len), gridLine, n * half * 0.92, top]),
  ];
  for (const [geo, m, side, y] of parts) {
    const o = new Mesh(geo, m);
    o.position.set(alongX ? mid : side, y, alongX ? side : mid);
    o.castShadow = o.receiveShadow = true;
    link.add(o);
  }
  link.name = 'grid_liaison';
  return link;
}
const SEATS = new Map<string, Matrix4>();
/** Where a module is drawn in its own frame (its tiles' middle): gridSeat's turn, pull and scale, or none. Once its
 * model is loaded; the ground marks of the places not yet raised follow it (module-places.ts). */
export function moduleSeat(type: string): Matrix4 {
  const known = SEATS.get(type);
  if (known) return known;
  const g = model(type, teamMaterials[0]);
  const seat = g.getObjectByName('grid_seat');
  seat?.updateMatrix();
  const m = seat ? seat.matrix.clone() : new Matrix4();
  free(g); // only measured: its own link and placeholder parts go
  // Kept once its own model is in, measured on it; until then (or if its load is given up) the placeholder's, asked again.
  if (templates.has(type)) SEATS.set(type, m);
  return m;
}
/** A module's link to its building (gridSeat's `grid_liaison`, the Orbe's), its own geometry; none for the others. */
export function moduleLink(type: string): Object3D | null {
  const g = model(type, teamMaterials[0]);
  const link = g.getObjectByName('grid_liaison');
  if (!link) return null;
  // Out of the seat it may sit in (the Trône's), into the model's own frame.
  g.updateMatrixWorld(true);
  link.matrixWorld.decompose(link.position, link.quaternion, link.scale);
  link.removeFromParent();
  free(g); // the rest only measured: its placeholder parts go
  return link;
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
export const CLIP = { idle: 'idle', walk: 'walk', attack: 'attack', fire: 'fire', work: 'work', carry: 'carry', die: 'die', drill: 'drill', aim: 'aim', crouch: 'crouch', sit: 'sit', rest: 'rest' };
