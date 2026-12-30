/**
 * One model of the game on a flat ground, drawn by the game's own renderer, and what the game makes of it measured
 * through the game's own code: its click zone (Input), its bars (Overlay), its selection ring and its footprint.
 * Nothing of the game is copied here: a value shown is a value the game works out.
 */
import {
  ACESFilmicToneMapping, Box3, Color, DefaultLoadingManager, DirectionalLight, Group, HemisphereLight, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, OrthographicCamera, type Sprite,
  PCFShadowMap, PlaneGeometry, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
// terrain first: it and render/biome import each other (as in the game's main.ts)
import { setBiome } from '../../src/terrain';
import { CameraRig, isoOffset } from '../../src/camera';
import { type BuildingDef, DEFS, depthOf, LOOKS, MODULES, RESERVE_CLICK, type UnitDef } from '../../src/data';
import * as input from '../../src/game/input';
import { heightAt } from '../../src/map';
import { buildMap, type MapFile } from '../../src/maps';
import { palette, css } from '../../src/access';
import { BIOMES } from '../../src/render/biome';
import { loadModels } from '../../src/render/models';
import { Overlay, SMALL_BAR } from '../../src/render/overlay';
import { Post } from '../../src/render/post';
import { AIR_RING_RISE, EntityRenderer, RING_AHEAD, RING_LIFT, RING_OFFSET, RING_RADIUS, ringRadius, WEAPON_MODELS } from '../../src/render/units';
import { FP, toFp } from '../../src/sim/fixed';
import { type Entity, soars, World } from '../../src/sim/world';

const { god, Input, PICK_MARGIN_PX, PICK_MIN_PX } = input;
/** How high above the ground a building is clicked: the Réserve psy by its base only (input.ts rayHits), and PICK_TOP by
 * type, not in the game yet when this was written. */
const PICK_TOP: Record<string, number> = { reservepsy: RESERVE_CLICK, ...(input as { PICK_TOP?: Record<string, number> }).PICK_TOP };

/** The screen every measure is taken on, whatever this page's own size: the game's usual zoom (17 tiles high) on a 1080p
 * screen. The game keeps some sizes in pixels (a small unit's bar, the margin of its click zone): they are worth that there. */
export const REF = { w: 1920, h: 1080, view: 17 };
/** Pixels a tile spans across that screen. */
export const PPT = REF.h / REF.view;

/** Spots in the « picture plane »: tiles right of and above the model's ground point, as the game's camera sees them. */
export interface Rect { x: number; y: number; w: number; h: number }
export type BarId = 'vie' | 'bouclier' | 'energie' | 'materialisation' | 'production';
type Op = { set: string; v: unknown } | { call: string; args: unknown[] };
export interface Bar { rect: Rect; ops: Op[] }
/** A picture of the model in one flat colour: `canvas` covers `rect` of the picture plane. */
export interface Mask { canvas: HTMLCanvasElement; rect: Rect; box: Rect; /** Its middle, left to right, by how much of it stands each side: an arm held up counts for little. */ mid: number }

export interface Measures {
  /** The click zone: the very model (a building), a box round what is drawn (a unit), an ellipse at the feet (a god). */
  click: Rect & { shape: 'modele' | 'boite' | 'pieds' };
  foot: { size: number; depth: number; x: number; y: number } | { radius: number };
  /** Middle (tiles east and south of the model's own), radius and height of the selection ring, as the game draws it. */
  ring: { x: number; z: number; r: number; lift: number };
  bars: Partial<Record<BarId, Bar>>;
  /** The model where the ray meets it. */
  pick: Mask;
  /** The model's top, and how high above the ground the game takes a click on it (the top itself: all of it). */
  top: number;
  cut: number;
  /** What the ray may meet, piece by piece; `unseen`: met though it does not show. A god has none: its box is met. */
  parts: { key: string; unseen: boolean }[];
  /** The model as drawn, without what is only light (halos, rings). */
  drawn: Mask;
  /** What stands on the ground: its box, tiles from the model's own middle. */
  base: { x0: number; z0: number; x1: number; z1: number };
  air: boolean;
  /** A small unit whose bar has its own width in the game (overlay.ts SMALL_BAR). */
  ownBar: boolean;
  /** A module's own building, drawn faint beside it: its tiles (from the model's middle to its), its box in the picture. */
  host?: { type: string; x: number; z: number; size: number; depth: number; box: Rect };
  /** Whether the game has a cut by type (input.ts PICK_TOP). */
  cutInGame: boolean;
}

const BENCH = {
  format: 3, id: 'reglage', name: 'Banc', size: 64, players: [2], symmetry: 'rot180', biome: 'desert', terrain: [], thumb: '',
  bases: [{ start: true, hq: [4, 4], workers: [10, 6], minerals: [[3, 12]], wells: [[12, 3]] }],
} as unknown as MapFile;

declare const __MODEL_FILES__: string[];
const canvas = document.querySelector<HTMLCanvasElement>('#vue')!;
export const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.localClippingEnabled = true;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const TOUCH = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(TOUCH ? 1.5 : 2, devicePixelRatio));

const map = buildMap(BENCH, 2, 'desert');
export const world = new World(map, 2);
world.players[0].reveal = true;
world.hidden = () => false;
const scene = new Scene();
const biome = BIOMES.desert;
setBiome(biome);
scene.background = new Color(0xb79a72);
renderer.toneMappingExposure = biome.exposure;
const hemi = new HemisphereLight(biome.sky.color, biome.sky.ground, biome.sky.intensity);
const sun = new DirectionalLight(biome.sun.color, biome.sun.intensity);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 100 });
scene.add(hemi, sun, sun.target);
const GROUND = heightAt(map, 32, 32);
const ground = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xb0956f, roughness: 1 }));
ground.position.set(32, GROUND - 0.005, 32);
ground.receiveShadow = true;
scene.add(ground);

export const rig = new CameraRig(64, 64);
const ref = new CameraRig(64, 64);
export const units = new EntityRenderer(scene, map);
const post = new Post(renderer, scene, new Scene(), rig.camera, !TOUCH);
const overlay = new Overlay(map);
overlay.top = (id, built) => units.top(id, built);
overlay.shift = (id) => units.barShift(id);
overlay.player = 0;

/** The free view: turn and height of the camera, radians; null at the game's own angle. */
export let orbit: { yaw: number; pitch: number } | null = null;
export const setOrbit = (o: typeof orbit): void => void (orbit = o);

export let subject: Entity | null = null;
/** The model's ground point, in the world. */
export const at = new Vector3();

// ---- time: the models stand still, unless asked to move ----
const real = performance.now.bind(performance);
let clock = 1000;
const chance = Math.random.bind(Math);
let draws = 0;
/** Runs the game's drawing code at our own time (it reads performance.now). */
function timed(ms: number, f: () => void): void {
  clock += ms;
  performance.now = () => clock;
  // the same draws each time too: Jörmungand's splinters count in its box
  Math.random = () => ((draws = (draws * 16807 + 11) % 2147483647), draws / 2147483647);
  try {
    f();
  } finally {
    performance.now = real;
    Math.random = chance;
  }
}
const all = () => true;
let ringShown = true;
export const showRing = (on: boolean): void => void (ringShown = on);
/** Lets the game place everything; `ms`: how long passes for it. */
export function sync(ms: number): void {
  if (subject) timed(ms, () => units.sync(world, 1, ringShown ? new Set([subject!.id]) : new Set(), 0, all, all));
}

// ---- models, loaded once each ----
const loading = new Map<string, Promise<void>>();
const filesOf = (type: string): string[] => {
  const d = DEFS[type] as { faction?: string; moduleOf?: string };
  // A module is drawn pulled in to its building, measured on that one's model (models.ts gridSeat). Some have no model
  // file yet: the game draws a stand-in, and nothing is asked for.
  const host = d.moduleOf && Object.entries(MODULES).find(([, list]) => list.some(([, m]) => m === type))?.[0];
  if (host && !__MODEL_FILES__.some((f) => f.startsWith(`${type}.`) || f.startsWith(`${type}-`))) return [host];
  return [type, host, LOOKS[type], LOOKS[LOOKS[type]], ...(d.faction === 'z' ? WEAPON_MODELS : [])].filter((t): t is string => !!t);
};
export function load(type: string): Promise<void> {
  const need = filesOf(type).filter((t) => !loading.has(t));
  if (need.length) {
    const p = loadModels(need);
    for (const t of need) loading.set(t, p);
    p.catch(() => need.forEach((t) => loading.delete(t)));
  }
  return Promise.all(filesOf(type).map((t) => loading.get(t))).then(() => undefined);
}

/** A module's building, faint, where the game stands it: a still copy, met by no click and no measure. */
const ghost = new Group();
scene.add(ghost);
let hostAt: Omit<NonNullable<Measures['host']>, 'box'> | undefined;
export const showHost = (on: boolean): void => void (ghost.visible = on);
function putHost(type: string, tx: number, ty: number): void {
  for (const o of ghost.children) ((o as Mesh).material as Material).dispose();
  ghost.clear();
  hostAt = undefined;
  const [host, at] = Object.entries(MODULES).flatMap(([h, list]) => list.filter(([, t]) => t === type).map(([, , a]) => [h, a] as const))[0] ?? [];
  if (!host || !at) return;
  const def = DEFS[host] as BuildingDef;
  const me = DEFS[type] as BuildingDef;
  const e = world.spawn(host, 0, (tx - at[0]) * FP, (ty - at[1]) * FP);
  for (let i = 0; i < 2; i++) timed(1500, () => units.sync(world, 1, new Set(), 0, all, all));
  const view = (units as unknown as { views: Map<number, { root: Object3D; ring: Object3D }> }).views.get(e.id)!;
  view.root.updateMatrixWorld(true);
  const walk = (o: Object3D): void => {
    if (!o.visible || o.userData.noPick || o === view.ring) return;
    const m = ([] as Material[]).concat((o as Mesh).material ?? [])[0] as MeshStandardMaterial | undefined;
    if ((o as Mesh).isMesh && !(o as { isInstancedMesh?: boolean }).isInstancedMesh && m?.visible && !m.transparent) {
      const copy = new Mesh((o as Mesh).geometry, new MeshStandardMaterial({ color: m.color, map: m.map, roughness: 0.9, transparent: true, opacity: 0.4, vertexColors: m.vertexColors }));
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      ghost.add(copy);
    }
    o.children.forEach(walk);
  };
  walk(view.root);
  hostAt = { type: host, size: def.size, depth: depthOf(def), x: def.size / 2 - at[0] - me.size / 2, z: depthOf(def) / 2 - at[1] - depthOf(me) / 2 };
  world.remove(e);
}

/** Puts a model on the ground, whole, each of its bars full. */
export function put(type: string): void {
  if (subject) world.remove(subject);
  subject = null;
  pieces.clear();
  units.reset();
  const def = DEFS[type] as BuildingDef | UnitDef;
  world.players[0].faction = def.faction ?? 'humains';
  world.players[0].inert = true; // « HORS CREEP » is about where a Z building stands, not about its model
  const [tx, ty] = def.kind === 'building' ? [32 - (def.size >> 1), 32 - (depthOf(def) >> 1)] : [32, 32];
  putHost(type, tx, ty);
  units.reset();
  // The same moment of its life each time it is shown: what floats or breathes is measured where it was the time before.
  clock = 1000;
  draws = 1;
  timed(0, () => units.sync(world, 1, new Set(), 0, all, all)); // the drawing's own clock goes back too, on an empty ground
  units.reset(); // else a god shown next would materialise, as one that comes in during a game
  (world as unknown as { nextId: number }).nextId = 1;
  const e = world.spawn(type, 0, tx * FP, ty * FP);
  // Drawn plainly, not as the faint shape its cloak leaves (units.ts: at its making, then every frame).
  if ((def as UnitDef).cloaked) e.def = { ...def, cloaked: false } as UnitDef;
  const mana = world.manaOf(e);
  if (mana) e.mana = toFp(mana[0]);
  const first = def.trains?.[0] ?? (def as BuildingDef).researches?.[0];
  if (first) (e.queue = [first]), (e.trainLeft = 0);
  subject = e;
  at.set(e.x / FP, heightAt(map, e.x / FP, e.y / FP), e.y / FP);
  sync(1500);
  sync(1500);
  // Jörmungand comes up out of the ground first
  if (type === 'jormungandr') for (let i = 0; i < 60; i++) sync(100);
}

// ---- the game's view ----
const updateRef = (): void => {
  ref.viewHeight = REF.view;
  ref.target.copy(at);
  ref.update(REF.w / REF.h);
};
const toPlane = (r: { x0: number; y0: number; x1: number; y1: number }): Rect => ({
  x: (r.x0 + r.x1 - REF.w) / 2 / PPT, y: (REF.h - r.y0 - r.y1) / 2 / PPT, w: (r.x1 - r.x0) / PPT, h: (r.y1 - r.y0) / PPT,
});

/** The game's Input with nothing but what its picking reads: no listener, no canvas. */
export const picker = Object.assign(Object.create(Input.prototype), {
  world, map, player: 0, spectator: true, mobile: false, rects: null, selected: new Set<number>(), raycaster: new Raycaster(),
  hooks: { camera: () => ref.camera, terrain: ground, roots: () => units.roots, shift: (id: number) => units.shift(id) },
  viewRect: () => ({ left: 0, top: 0, width: REF.w, height: REF.h }),
  sees: () => true,
  // The walking Branche's bones are bare matrices (render/bakedbones.ts), on which the game's own eachPart throws in
  // 0.9.309: measured here by its box at rest, as that function's comment means to. To take out once the game does.
  eachPart(root: Object3D, ...on: unknown[]) {
    const baked: Object3D[] = [];
    root.traverse((o) => o.userData.baked && baked.push(o));
    for (const o of baked) Object.assign(o, { isSkinnedMesh: false });
    try {
      (Input.prototype as unknown as { eachPart(...a: unknown[]): void }).eachPart.call(this, root, ...on);
    } finally {
      for (const o of baked) Object.assign(o, { isSkinnedMesh: true });
    }
  },
  ndc: (x: number, y: number) => new Vector2((x / REF.w) * 2 - 1, 1 - (y / REF.h) * 2),
}) as {
  measureRect(root: Object3D): { x0: number; y0: number; x1: number; y1: number } | null;
  godZone(e: Entity): { x0: number; y0: number; x1: number; y1: number };
  entityAt(x: number, y: number): Entity | undefined;
};
/** What the game picks at a spot of the picture plane. */
export function pickedAt(x: number, y: number): boolean {
  updateRef();
  return picker.entityAt(REF.w / 2 + x * PPT, REF.h / 2 - y * PPT) === subject;
}

function clickZone(root: Object3D, pick: Mask): Measures['click'] {
  const e = subject!;
  if (e.def.kind !== 'unit') return { shape: 'modele', ...pick.box };
  if (god(e)) return { shape: 'pieds', ...toPlane(picker.godZone(e)) };
  const r = picker.measureRect(root) ?? { x0: REF.w / 2, y0: REF.h / 2, x1: REF.w / 2, y1: REF.h / 2 };
  const box = toPlane(r);
  const wide = (w: number) => Math.max(w + (2 * PICK_MARGIN_PX) / PPT, PICK_MIN_PX / PPT); // pick.ts nearestCatch
  return { shape: 'boite', x: box.x, y: box.y, w: wide(box.w), h: wide(box.h) };
}

// ---- the model's outline ----
const MASK_PX = 1024;
const maskTarget = new WebGLRenderTarget(MASK_PX, MASK_PX);
const flat = new MeshBasicMaterial({ color: 0xffffff });
/** Above this height (world) the model is no part of the picture and hides nothing: a click goes through it there and
 * still takes what is lower behind it (input.ts rayHits, the Réserve psy). */
const cutAt = { value: Infinity };
flat.onBeforeCompile = (s) => {
  s.uniforms.cutAt = cutAt;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 vAt = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nvAt = instanceMatrix * vAt;\n#endif\nvUp = (modelMatrix * vAt).y;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;\nuniform float cutAt;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (vUp > cutAt) discard;');
};
const PICKED = 20;
const DRAWN = 21;
const shownMaterial = (m: Mesh): boolean => ([] as Material[]).concat(m.material).some((x) => x.visible && (!x.transparent || x.opacity > 0.05));

/** Sorts the model's meshes: those a click meets, and among them those that show. */
function sort(root: Object3D): { picked: Mesh[]; drawn: Mesh[] } {
  const picked: Mesh[] = [];
  const drawn: Mesh[] = [];
  /** As input.ts `drawn`: whether anything a click may take shows in a model. */
  const some = (o: Object3D): boolean =>
    o.visible && !o.userData.noPick && (((o as Mesh).isMesh && ([] as Material[]).concat((o as Mesh).material).every((m) => m.visible)) || o.children.some(some));
  /** `model`: the root's own child it is in; `unseen`: under a hidden piece of it, which takes no click while the rest shows. */
  const walk = (o: Object3D, shown: boolean, model?: Object3D, unseen = false): void => {
    if (o.userData.noPick || (unseen && some(model!))) return;
    unseen ||= !!model && !o.visible;
    model ??= o === root ? undefined : o;
    shown &&= o.visible;
    if ((o as Mesh).isMesh && o.visible) {
      if (!o.userData.figure) picked.push(o as Mesh);
      // a god is met by an unseen box round its figure (models.ts godPick): the figure is what shows
      if (o.userData.figure) drawn.push(...(o.userData.figure as Mesh[]).filter((f) => f.visible && shownMaterial(f)));
      if (shown && !o.userData.proxy && shownMaterial(o as Mesh)) drawn.push(o as Mesh);
    }
    // A sprite (the Élémentaire de feu's halo) is met by the ray over its whole square, however faint it is there.
    if ((o as unknown as Sprite).isSprite && o.visible) picked.push(o as Mesh);
    for (const c of o.children) walk(c, shown, model, unseen);
  };
  walk(root, true);
  return { picked, drawn };
}

/** The model's pieces a click may ignore (userData.noPick), by the name they have in its file. */
const pieces = new Map<string, Mesh[]>();
const PLAIN = /^(Scene|Armature|Sketchfab_model|Object_\d+|a37a.*|grid_seat|RootNode)$/;
function findPieces(root: Object3D, picked: Mesh[], drawn: Mesh[]): Measures['parts'] {
  pieces.clear();
  for (const o of picked) {
    let name = '';
    for (let q: Object3D | null = o; q && q !== root; q = q.parent) if (q.name && q.name !== subject!.type && !PLAIN.test(q.name) && !(q as { isBone?: boolean }).isBone) name = q.name;
    // the box the game puts round a walker or a machine on wheels (units.ts PICK_PROXY)
    if (([] as Material[]).concat(o.material).every((x) => !x.visible)) name = 'boîte invisible';
    if ((o as unknown as Sprite).isSprite) name = 'halo lumineux';
    name ||= 'corps';
    if (pieces.has(name)) pieces.get(name)!.push(o);
    else pieces.set(name, [o]);
  }
  return [...pieces].map(([key, list]) => ({ key, unseen: !list.some((o) => drawn.includes(o) || (o as unknown as Sprite).isSprite) }));
}
const rootOf = (): Object3D => units.roots.find((r) => r.userData.id === subject!.id)!;
/** The click zone with some pieces ignored and a cut, worked out by the game's own code (its pick reads noPick). */
export function reclick(ignored: (key: string) => boolean, cut: number): Pick<Measures, 'pick' | 'click'> {
  updateRef();
  scene.updateMatrixWorld(true);
  // found again: the ring redrawn gives the model new meshes
  whole();
  if (!god(subject!)) findPieces(rootOf(), sort(rootOf()).picked, []);
  for (const [key, list] of pieces) for (const o of list) o.userData.noPick = ignored(key);
  const pick = mask(sort(rootOf()).picked, PICKED, cut);
  return { pick, click: clickZone(rootOf(), pick) };
}
/** No piece ignored any more. */
export function whole(): void {
  for (const list of pieces.values()) for (const o of list) o.userData.noPick = false;
}
/** One piece alone, to show which it is. */
export function pieceMask(key: string): Mask {
  const off = new Set([...pieces].filter(([, list]) => list[0].userData.noPick).map(([k]) => k));
  whole();
  findPieces(rootOf(), sort(rootOf()).picked, []);
  const shown = mask(pieces.get(key) ?? [], PICKED);
  for (const k of off) for (const o of pieces.get(k) ?? []) o.userData.noPick = true;
  return shown;
}

const SQUARE = new PlaneGeometry(1, 1);
const PLAIN_SIDE = new MeshBasicMaterial();
/** A square facing the game's camera in the place of a sprite. */
function square(o: Object3D): Mesh {
  const m = new Mesh(SQUARE, PLAIN_SIDE);
  o.getWorldPosition(m.position);
  o.getWorldScale(m.scale);
  m.quaternion.copy(ref.camera.quaternion);
  return m;
}
function mask(list: Mesh[], layer: number, cut = 1e6): Mask {
  const squares = list.filter((o) => (o as unknown as Sprite).isSprite).map(square);
  const meshes = [...list.filter((o) => o.isMesh), ...squares];
  if (squares.length) scene.add(...squares);
  cutAt.value = at.y + cut;
  const side = 18; // tiles: the tallest and the widest of the game hold in it
  const up = 5;
  const cam = new OrthographicCamera(-side / 2, side / 2, side / 2, -side / 2, 0.1, 1000);
  cam.position.copy(at).add(isoOffset(100));
  cam.lookAt(at);
  cam.updateMatrixWorld();
  cam.position.addScaledVector(new Vector3(0, 1, 0).applyQuaternion(cam.quaternion), up);
  cam.updateMatrixWorld();
  cam.layers.set(layer);
  const kept = [scene.background, scene.overrideMaterial, renderer.toneMapping, renderer.getClearAlpha()] as const;
  const clear = renderer.getClearColor(new Color());
  scene.background = null;
  scene.overrideMaterial = flat;
  renderer.setClearColor(0, 0);
  const autoShadow = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(maskTarget);
  renderer.clear();
  renderer.autoClear = false;
  // As the ray does: each face by its material's own side, and a material that is hidden all the same.
  const sideOf = (m: Mesh) => ([] as Material[]).concat(m.material)[0].side;
  const unseen = [...new Set(meshes.flatMap((m) => m.material))].filter((x) => !x.visible);
  // (Jörmungand's coil, hidden under its serpent, still answers clicks)
  const shut = new Set<Object3D>();
  for (const m of meshes) for (let q = m.parent; q; q = q.parent) if (!q.visible) shut.add(q);
  for (const x of [...unseen, ...shut]) x.visible = true;
  for (const s of new Set(meshes.map(sideOf))) {
    const some = meshes.filter((m) => sideOf(m) === s);
    flat.side = s;
    flat.needsUpdate = true;
    for (const m of some) m.layers.enable(layer);
    renderer.render(scene, cam);
    for (const m of some) m.layers.disable(layer);
  }
  for (const x of [...unseen, ...shut]) x.visible = false;
  renderer.autoClear = true;
  scene.remove(...squares);
  const px = new Uint8Array(MASK_PX * MASK_PX * 4);
  renderer.readRenderTargetPixels(maskTarget, 0, 0, MASK_PX, MASK_PX, px);
  renderer.setRenderTarget(null);
  renderer.shadowMap.enabled = autoShadow;
  [scene.background, scene.overrideMaterial] = [kept[0], kept[1]];
  renderer.setClearColor(clear, kept[3]);
  const c = document.createElement('canvas');
  c.width = c.height = MASK_PX;
  const g = c.getContext('2d')!;
  const img = g.createImageData(MASK_PX, MASK_PX);
  let [x0, y0, x1, y1] = [MASK_PX, MASK_PX, -1, -1];
  const columns = new Uint32Array(MASK_PX);
  let filled = 0;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < MASK_PX && y < MASK_PX && px[((MASK_PX - 1 - y) * MASK_PX + x) * 4 + 3] > 0;
  for (let y = 0; y < MASK_PX; y++) for (let x = 0; x < MASK_PX; x++) {
    if (!on(x, y)) continue;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
    columns[x]++;
    filled++;
    const edge = !on(x - 2, y) || !on(x + 2, y) || !on(x, y - 2) || !on(x, y + 2);
    img.data.set([255, 255, 255, edge ? 255 : 45], (y * MASK_PX + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const k = side / MASK_PX;
  const box = x1 < 0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: ((x0 + x1) / 2) * k - side / 2, y: up + side / 2 - ((y0 + y1) / 2) * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
  let mid = 0;
  for (let n = 0; mid < MASK_PX && (n += columns[mid]) < filled / 2; ) mid++;
  return { canvas: c, rect: { x: 0, y: up, w: side, h: side }, box, mid: mid * k - side / 2 };
}

/** The box on the ground of what touches it: the points of the model in its lowest fifth, half a tile at most (a flyer: all of it). */
function baseOf(meshes: Mesh[], air: boolean): Measures['base'] {
  const pts: Vector3[] = [];
  const total = meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
  const step = Math.max(1, Math.ceil(total / 12000));
  for (const m of meshes) {
    const n = m.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i += step) pts.push(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld));
  }
  if (!pts.length) return { x0: 0, z0: 0, x1: 0, z1: 0 };
  const ys = pts.map((p) => p.y).sort((a, b) => a - b);
  const low = Math.max(at.y - 0.05, ys[0]);
  const cut = air ? Infinity : low + Math.min(0.5, Math.max(0.12, (ys[ys.length - 1] - low) * 0.2));
  const feet = pts.filter((p) => p.y <= cut);
  const span = (v: number[]): [number, number] => {
    v.sort((a, b) => a - b);
    return [v[Math.floor(v.length * 0.005)], v[Math.ceil(v.length * 0.995) - 1]]; // a stray point is no foot
  };
  const [x0, x1] = span(feet.map((p) => p.x - at.x));
  const [z0, z1] = span(feet.map((p) => p.z - at.z));
  return { x0, z0, x1, z1 };
}

// ---- the bars: the game's own drawing, noted down ----
const ink = document.createElement('canvas').getContext('2d')!;
/** A 2D context that keeps what is asked of it, bar by bar (each its dark plate, then its colour). */
function recorder(): { ctx: CanvasRenderingContext2D; bars: Partial<Record<BarId, Bar>> } {
  const bars: Partial<Record<BarId, Bar>> = {};
  const colours: Record<string, BarId> = { '#6ac8ff': 'bouclier', '#b07cff': 'energie', '#9ffff0': 'materialisation', '#2fb3a3': 'materialisation', '#ffb43a': 'production' };
  for (const c of palette().hp) colours[css(c)] = 'vie';
  let waiting: Op[] = [];
  const state: Record<string, unknown> = {};
  const give = (id: BarId) => {
    bars[id]!.ops.push(...waiting);
    waiting = [];
  };
  const ctx = new Proxy(ink, {
    get: (_t, k: string) => {
      const v = (ink as unknown as Record<string, unknown>)[k];
      if (typeof v !== 'function') return state[k] ?? v;
      return (...args: unknown[]) => {
        if (/^(clearRect|setTransform|measureText|create)/.test(k)) return (v as (...a: unknown[]) => unknown).apply(ink, args);
        waiting.push({ call: k, args });
        const id = k === 'fillRect' ? colours[String(state.fillStyle)] : undefined;
        if (id) {
          const [x, y, w, h] = args as number[];
          bars[id] = { rect: toPlane({ x0: x, y0: y, x1: x + w, y1: y + h }), ops: [] };
          give(id);
        } else if (bars.vie && (typeof state.fillStyle !== 'string' || state.fillStyle === '#f2c14e' || k === 'fillText') && /^fill/.test(k)) give('vie'); // a god's level, the gold frame, the crew
        return undefined;
      };
    },
    set: (_t, k: string, v) => {
      state[k] = v;
      waiting.push({ set: k, v });
      return true;
    },
  });
  return { ctx, bars };
}
/** Runs `f` with the window the size of the measuring screen (Overlay reads it). */
function onRef(f: () => void): void {
  const kept = (['innerWidth', 'innerHeight', 'devicePixelRatio'] as const).map((k) => [k, Object.getOwnPropertyDescriptor(window, k)] as const);
  const size = { innerWidth: REF.w, innerHeight: REF.h, devicePixelRatio: 1 };
  for (const [k] of kept) Object.defineProperty(window, k, { value: size[k], configurable: true, writable: true });
  try {
    f();
  } finally {
    for (const [k, d] of kept) d ? Object.defineProperty(window, k, d) : delete (window as unknown as Record<string, unknown>)[k];
  }
}
function drawBars(): Partial<Record<BarId, Bar>> {
  const { ctx, bars } = recorder();
  (overlay as unknown as { ctx: CanvasRenderingContext2D }).ctx = ctx;
  onRef(() => overlay.draw(world, ref.camera, new Set([subject!.id]), all, 1));
  return bars;
}
/** Plays a bar's drawing on `g`, whose unit is the measuring screen's pixel, moved from where the game draws it to `to`. */
export function playBar(g: CanvasRenderingContext2D, bar: Bar, to: Rect): void {
  const { rect: r, ops } = bar;
  const px = (x: number, y: number): [number, number] => [REF.w / 2 + x * PPT, REF.h / 2 - y * PPT];
  const [cx, cy] = px(r.x, r.y);
  const [tx, ty] = px(to.x, to.y);
  g.save();
  g.translate(tx, ty);
  // The dark outline keeps its thickness: the drawing is stretched by what its whole plate gains.
  const EDGE = 4;
  g.scale((to.w * PPT + EDGE) / (r.w * PPT + EDGE), (to.h * PPT + EDGE) / (r.h * PPT + EDGE));
  g.translate(-cx, -cy);
  for (const o of ops) {
    if ('set' in o) (g as unknown as Record<string, unknown>)[o.set] = o.v;
    else (g as unknown as Record<string, (...a: unknown[]) => void>)[o.call](...o.args);
  }
  g.restore();
}

/** Everything the game makes of the model now on the ground. */
export function measure(): Measures {
  const e = subject!;
  updateRef();
  scene.updateMatrixWorld(true);
  const root = rootOf();
  const { picked, drawn } = sort(root);
  const parts = god(e) ? [] : findPieces(root, picked, drawn);
  const box = new Box3();
  for (const o of picked) box.expandByObject(o, true);
  const top = Math.ceil((box.max.y - at.y) * 100) / 100;
  const cut = Math.min(top, PICK_TOP[e.type] ?? Infinity);
  const pick = mask(picked, PICKED, cut);
  const seen = mask(drawn, DRAWN);
  const ring = (units as unknown as { views: Map<number, { ring: Object3D }> }).views.get(e.id)!.ring;
  const air = soars(e);
  const lift = air ? ring.position.y : ((ring.children.find((c) => c.userData.lift !== undefined)?.userData.lift as number) ?? 0) + ring.position.y;
  return {
    click: clickZone(root, pick),
    foot: e.def.kind === 'building' ? { size: e.def.size, depth: depthOf(e.def), x: 0, y: 0 } : { radius: e.radius / FP },
    ring: { x: ring.position.x, z: ring.position.z, r: ringRadius(e), lift },
    bars: drawBars(),
    host: hostAt && { ...hostAt, box: mask(ghost.children as Mesh[], DRAWN).box }, cutInGame: 'PICK_TOP' in input,
    pick, top, cut, parts, drawn: seen, base: baseOf(drawn, air), air, ownBar: e.type in SMALL_BAR,
  };
}

// ---- the ring as adjusted: drawn by the game from its own tables ----
const TABLES = [RING_RADIUS, RING_OFFSET, RING_LIFT, AIR_RING_RISE] as Record<string, unknown>[];
let changedRing: { type: string; kept: unknown[] } | null = null;
/** The tables as the game has them again. */
export function gameRing(): void {
  if (!changedRing) return;
  const { type, kept } = changedRing;
  TABLES.forEach((t, i) => (kept[i] === undefined ? delete t[type] : (t[type] = kept[i])));
  changedRing = null;
}
/** Draws the ring at `r` (null: as the game has it). */
export function setRing(m: Measures, r: Measures['ring'] | null): void {
  const e = subject!;
  const had = !!changedRing;
  gameRing();
  if (r) {
    changedRing = { type: e.type, kept: TABLES.map((t) => t[e.type]) };
    const [ox, oz] = RING_OFFSET[e.type] ?? [0, 0];
    const [ax, az] = RING_AHEAD[e.type] ? [m.ring.x - ox, m.ring.z - oz] : [0, 0]; // ahead along its heading: kept on top
    const rise = (AIR_RING_RISE[e.type] ?? 0) + r.lift - m.ring.lift;
    RING_RADIUS[e.type] = r.r;
    RING_OFFSET[e.type] = [r.x - ax, r.z - az];
    if (m.air) AIR_RING_RISE[e.type] = rise;
    else RING_LIFT[e.type] = r.lift;
  } else if (!had) return;
  units.reset();
  sync(1500);
  sync(1500);
}

// ---- drawing ----
/** Where the model stands in the window: the middle of what the panels leave free. */
export const free = { x: 0, y: 0, w: innerWidth, h: innerHeight };
export const pan = new Vector2();
let size = '';
export function draw(): void {
  const now = `${innerWidth} ${innerHeight}`;
  if (now !== size) {
    size = now;
    renderer.setSize(innerWidth, innerHeight);
    post.setSize(innerWidth, innerHeight);
  }
  const k = rig.viewHeight / innerHeight;
  const c = rig.camera;
  const h = rig.viewHeight / 2;
  Object.assign(c, { left: -h * (innerWidth / innerHeight), right: h * (innerWidth / innerHeight), top: h, bottom: -h });
  c.updateProjectionMatrix();
  if (orbit) c.position.set(at.x + 100 * Math.sin(orbit.yaw) * Math.cos(orbit.pitch), at.y + 100 * Math.sin(orbit.pitch), at.z + 100 * Math.cos(orbit.yaw) * Math.cos(orbit.pitch));
  else c.position.copy(at).add(isoOffset(100));
  c.lookAt(at);
  c.updateMatrixWorld();
  const sx = innerWidth / 2 - (free.x + free.w / 2) - pan.x;
  const sy = innerHeight / 2 - (free.y + free.h / 2) - pan.y;
  c.position.addScaledVector(new Vector3(1, 0, 0).applyQuaternion(c.quaternion), sx * k).addScaledVector(new Vector3(0, 1, 0).applyQuaternion(c.quaternion), -sy * k);
  c.updateMatrixWorld();
  sun.target.position.copy(at);
  sun.position.copy(at).add(new Vector3(-22, 40, -12));
  post.render();
}
/** A world point in the window, CSS pixels. */
const v = new Vector3();
export function toScreen(x: number, y: number, z: number): [number, number] {
  v.set(x, y, z).project(rig.camera);
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
}
/** Called when a picture that came late (a texture) is in. */
export function onLate(f: () => void): void {
  DefaultLoadingManager.onLoad = f;
}
