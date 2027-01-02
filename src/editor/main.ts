/**
 * Map editor: /xcraft/editeur/ (editeur/index.html), a second page of the build, opened from the game's main menu (Éditeur de cartes). The view
 * is the game's own renderer (terrain, cliffs, planet, models) under the game's camera, on a format 2 file
 * (format2.ts); a button (or Tab) turns the camera to look straight down, the same scene, to paint precisely. Around it, panels (shell.ts, panels.ts) docked with
 * dockview: palettes, players, minimap, properties, layers.
 */
import {
  ACESFilmicToneMapping, BufferGeometry, OrthographicCamera, Cache, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, type InstancedMesh, LineBasicMaterial,
  LineSegments, type Material, Mesh, MeshBasicMaterial, type Object3D, PCFShadowMap, Plane, PlaneGeometry, Raycaster, Scene, Sprite, SpriteMaterial, Texture, Vector2,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// terrain first: it and render/biome import each other, and terrain needs BIOMES ready (as in the game's main.ts).
import { buildBorder, buildTerrain, drawnBridgeTiles, drawnWings, landed, setBiome, tileColor } from '../terrain';
import { CameraRig } from '../camera';
import { BORDER_PIECES, MAX_BORDER_PIECES, onBorder } from '../borderpieces';
import { type Border, BORDER_WIDTH, type BorderPiece, type GameMap, heightAt, rotateTile } from '../map';
import { BIOMES, decorStreets } from '../render/biome';
import { registerWorker } from '../storage';
import { lightByRoom } from '../render/post';
import { borderScenery, Decor } from '../render/decor';
import { Sanctuary } from '../render/sanctuary';
import { addDeposits } from '../render/deposits';
import { faultsOn } from '../render/faults';
import { groundOpen } from '../render/volcan-holes';
import { loadModels, MINERAL_VARIANTS, TEAM_COLORS } from '../render/models';
import { EntityRenderer, WEAPON_MODELS } from '../render/units';
import { Space } from '../render/space';
import { FACTIONS, LOOKS } from '../data';
import { checkMap } from '../mapcheck';
import { DECOR, footOf, inMap, isPit, type MapFile2, mineralSites, partsOf, type Ramp2, rampTiles, seatPlace, symmetricStart, tileOf, toGameFile, toGameMap, turnedFoot, turnRamp, turnsOfSymmetry } from './format2';
import { facing, groundAt, hidden, nearestPiece, ruins, scattered, turnPiece } from './border';
import { playChecker } from './playcheck';
import { previewWorld } from './world';
import { act, changed, ed, REGION_COLORS, type Selection, startNumbers, TOOL_LAYER, TOOL_NAMES, triggersOf } from './state';
import { buildShell, type Shell } from './shell';
import { hex } from './dom';
import { canvas2d } from '../render/canvas';
import { openRenderer } from '../render/context';

Cache.enabled = true; // the doodads file, read again at each rebuild

// ---- scene ----
const renderer = await openRenderer({ antialias: true, preserveDrawingBuffer: true });
const canvas = renderer.domElement;
canvas.className = 'view3d';
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const scene = new Scene();
lightByRoom(renderer, scene); // as the game (render/post.ts): metal and the Humans' steel dark without it
const hemi = new HemisphereLight();
const sun = new DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 });
scene.add(hemi, sun, sun.target);
const SUN_OFFSET = new Vector3(-22, 40, -12);

let f = ed.f;
let rig = new CameraRig(f.size, f.size);
let map: GameMap = toGameMap(f);
let layer = new Scene(); // everything built from the file, thrown away at each rebuild
let units: EntityRenderer | null = null;
let world: ReturnType<typeof previewWorld>['world'] | null = null;
let space: Space | null = null;
scene.add(layer);

// Placed scenery: the game's doodads file, cloned by name.
let doodads: Object3D | null = null;
const doodadNames: string[] = [];
registerWorker();
new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/doodads.glb`).then((g) => {
  doodads = g.scene;
  doodadNames.push(...g.scene.children.map((c) => c.name).filter((n) => DECOR.includes(n)).sort());
  dirty = 'full';
  changed();
});

// Models: the ones the file needs, loaded as they come up.
const loaded = new Set<string>();
async function needModels(): Promise<boolean> {
  const types = new Set<string>(['puits', ...MINERAL_VARIANTS]);
  for (const p of f.players) {
    const r = FACTIONS[p.race || 'humains'];
    [r.hq, r.worker, ...(r.start ?? [])].forEach((t) => types.add(t));
    if (p.race === 'z') WEAPON_MODELS.forEach((t) => types.add(t));
  }
  for (const u of f.units) types.add(u.type);
  const rocks = `puits:${f.biome}`; // a well's rocks are the planet's own (render/models.ts)
  const todo = [...types].filter((t) => !loaded.has(t === 'puits' ? rocks : t));
  if (!todo.length) return false;
  for (const t of todo) loaded.add(t === 'puits' ? rocks : t);
  if (todo.includes('puits')) for (const k of loaded) if (k !== rocks && k.startsWith('puits:')) loaded.delete(k); // (one kept at a time)
  await loadModels([...todo, ...todo.flatMap((t) => LOOKS[t] ?? [])]).catch((e) => say(`Modèles : ${e}`));
  return true;
}

function applyBiome(): void {
  const b = BIOMES[f.biome] ?? BIOMES.desert;
  setBiome(b);
  scene.background = new Color(b.background);
  renderer.toneMappingExposure = b.exposure;
  hemi.color.set(b.sky.color);
  hemi.groundColor.set(b.sky.ground);
  hemi.intensity = b.sky.intensity;
  sun.color.set(b.sun.color);
  sun.intensity = b.sun.intensity;
}

const noFog = (_m: Material) => {};
const markMat = (c: number, opacity = 0.35) => new MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, side: DoubleSide });

function label(text: string, color: number): Sprite {
  const [c, g] = canvas2d(128, 64);
  g.fillStyle = '#000a';
  g.fillRect(0, 8, 128, 48);
  g.font = 'bold 34px system-ui';
  g.textAlign = 'center';
  g.fillStyle = hex(color);
  g.fillText(text, 64, 45);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), depthTest: false }));
  s.scale.set(3, 1.5, 1);
  s.renderOrder = 10;
  return s;
}

/** A start's number in a ring of its player's colour; the one chosen in the players' table, larger and lit. */
function badge(text: string, color: number, on: boolean): Sprite {
  const [c, g] = canvas2d(96);
  g.beginPath();
  g.arc(48, 48, on ? 44 : 34, 0, Math.PI * 2);
  g.fillStyle = on ? '#e3a33b' : '#0b0d10dd';
  g.fill();
  g.lineWidth = on ? 6 : 5;
  g.strokeStyle = on ? '#fff' : hex(color);
  g.stroke();
  g.font = `bold ${on ? 48 : 40}px system-ui`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = on ? '#111' : '#fff';
  g.fillText(text, 48, 51);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), depthTest: false }));
  s.scale.set(on ? 3.4 : 2.4, on ? 3.4 : 2.4, 1);
  s.renderOrder = 11;
  return s;
}

/** A flat square over the ground (tiles x, y, w × h), for footprints and markers. */
function square(x: number, y: number, w: number, h: number, mat: Material): Mesh {
  const m = new Mesh(new PlaneGeometry(w, h).rotateX(-Math.PI / 2), mat);
  m.position.set(x + w / 2, groundAt(map, x + w / 2, y + h / 2) + 0.08, y + h / 2);
  m.renderOrder = 5;
  return m;
}

/** What the file changed since the view was drawn: the things on the ground ('quick': no scattered scenery, while a stroke goes on; 'border': the border's scenery and the selection alone). */
type Things = 'border' | 'quick' | 'full';
let dirty: false | Things = 'full';
/** Terrain to draw again: all of it, or the tiles [x0, y0, x1, y1) a stroke touched. */
let groundDirty: 'all' | [number, number, number, number] | null = 'all';
let building = false;
let buildMs = 0;
const times = { terrain: 0, rest: 0, sync: 0 };
/** Bumped at each change of the file: the playability check runs again a moment after. */
let version = 0;
/** A change: the verdict shown is no longer the file's, at once (not a frame later, after a long rebuild of the view:
 * a map just opened showed the last one's for its first frame, 170 ms). playcheck.ts drops its check under way. */
function bump(): void {
  version++;
  ed.playable = null;
}

/** The terrain in square pieces, each drawn again alone when a stroke touches it. */
const CHUNK = 16;
/** Tiles around a changed one whose look depends on it (rounded cliff tops read 3 tiles away, cut corners 1). */
const REACH = 4;
const terrainRoot = new Group();
scene.add(terrainRoot);
let chunks: (Group | null)[] = [];
let outskirtsPart: Group | null = null;
/** The bridges' wings drawn (terrain.ts drawnWings): after a stroke, the pieces holding those gone or new drawn again. */
let wingsDrawn: { id: string; at: [number, number] }[] = [];
/** And the tiles over a wing (terrain.ts drawnBridgeTiles): where these change, the flanks and rims' walls. */
let bridgeTilesDrawn: ReturnType<typeof drawnBridgeTiles> = null;

/** Everything drawn again: a new file, a new planet, an undo. */
function redrawAll(): void {
  groundDirty = 'all';
  dirty = 'full';
  bump();
}
/** Tiles [x0, y0, x1, y1) changed: the terrain there and around is drawn again, and the things on it. */
function touched(x0: number, y0: number, x1: number, y1: number): void {
  if (groundDirty !== 'all') {
    const r: [number, number, number, number] = [x0 - REACH, y0 - REACH, x1 + REACH, y1 + REACH];
    groundDirty = groundDirty ? [Math.min(groundDirty[0], r[0]), Math.min(groundDirty[1], r[1]), Math.max(groundDirty[2], r[2]), Math.max(groundDirty[3], r[3])] : r;
  }
  if (dirty !== 'full') dirty = 'quick';
  bump();
}

const freeMesh = (root: Object3D) =>
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    (o as InstancedMesh).isInstancedMesh && (o as InstancedMesh).dispose();
    for (const mat of m.material ? ([] as Material[]).concat(m.material) : []) mat.dispose(); // the pictures stay: terrain.ts keeps them per planet
    if (m.customDepthMaterial?.userData.own) m.customDepthMaterial.dispose(); // a bridge flank's shaken shadow (not a shared one)
  });

/** Draws the terrain again: all of it, or the pieces the rectangle reaches. */
function redrawGround(which: 'all' | [number, number, number, number]): void {
  const t = performance.now();
  const n = Math.ceil(f.size / CHUNK);
  if (which === 'all') {
    for (const c of chunks) if (c) (terrainRoot.remove(c), freeMesh(c));
    if (outskirtsPart) (terrainRoot.remove(outskirtsPart), freeMesh(outskirtsPart));
    chunks = new Array(n * n).fill(null);
    outskirtsPart = map.border ? buildBorder(map) : buildTerrain(map, undefined, { area: [0, 0, 0, 0], outskirts: true });
    terrainRoot.add(outskirtsPart);
  }
  const [x0, y0, x1, y1] = which === 'all' ? [0, 0, f.size, f.size] : which;
  const draw = (cx: number, cy: number) => {
    const old = chunks[cy * n + cx];
    if (old) (terrainRoot.remove(old), freeMesh(old));
    const part = buildTerrain(map, undefined, { area: [cx * CHUNK, cy * CHUNK, Math.min(f.size, (cx + 1) * CHUNK), Math.min(f.size, (cy + 1) * CHUNK)], outskirts: false });
    chunks[cy * n + cx] = part;
    terrainRoot.add(part);
  };
  const done = new Set<number>();
  for (let cy = Math.max(0, Math.floor(y0 / CHUNK)); cy <= Math.min(n - 1, Math.floor((y1 - 1) / CHUNK)); cy++)
    for (let cx = Math.max(0, Math.floor(x0 / CHUNK)); cx <= Math.min(n - 1, Math.floor((x1 - 1) / CHUNK)); cx++) (draw(cx, cy), done.add(cy * n + cx));
  // A stroke by a bridge's end can make its wing another, or none, or one where there was none: the wing is drawn
  // with the piece holding its middle, maybe far from the stroke. Those pieces, for wings gone or new, drawn again.
  const now = drawnWings();
  const ids = new Set(now.map((w) => w.id));
  const was = new Set(wingsDrawn.map((w) => w.id));
  for (const w of [...wingsDrawn.filter((w) => !ids.has(w.id)), ...now.filter((w) => !was.has(w.id))]) {
    const [cx, cy] = [Math.floor(w.at[0] / CHUNK), Math.floor(w.at[1] / CHUNK)];
    if (cx >= 0 && cy >= 0 && cx < n && cy < n && !done.has(cy * n + cx)) (draw(cx, cy), done.add(cy * n + cx));
  }
  wingsDrawn = now;
  // Its flanks cut short or whole, its rims' walls too, maybe far from the stroke (Codex 22/12): the pieces where that
  // changed; all of them when the map's first wing comes or its last goes (every rim's wall by the chasm reads that).
  const tiles = drawnBridgeTiles();
  const old = bridgeTilesDrawn;
  if (which !== 'all') {
    if (!tiles !== !old) {
      for (let cy = 0; cy < n; cy++) for (let cx = 0; cx < n; cx++) if (!done.has(cy * n + cx)) (draw(cx, cy), done.add(cy * n + cx));
    } else if (tiles && old && tiles.length === old.length)
      for (let i = 0; i < tiles.length; i++) {
        if (tiles[i] === old[i]) continue;
        // And the tiles next to it: the chasm's wall under a bridge's end is drawn with the ground it ends on.
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [cx, cy] = [Math.floor(((i % map.width) + dx) / CHUNK), Math.floor((Math.floor(i / map.width) + dy) / CHUNK)];
          if (cx >= 0 && cy >= 0 && cx < n && cy < n && !done.has(cy * n + cx)) (draw(cx, cy), done.add(cy * n + cx));
        }
      }
  }
  bridgeTilesDrawn = tiles;
  times.terrain = Math.round(performance.now() - t);
}

/** Draws again what changed: the terrain pieces touched, then (`things`) what stands on it. */
async function rebuild(things: false | Things): Promise<void> {
  building = true;
  const t0 = performance.now();
  try {
    applyBiome();
    if (things && (await needModels())) things = 'full';
    map = toGameMap(f);
    const ground = groundDirty;
    groundDirty = null;
    if (ground) redrawGround(ground);
    if (ground && !things) drawTop();
    if (things === 'border') markSelection();
    else if (things) rebuildThings(things === 'full');
    if (things) void drawBorder();
    buildMs = Math.round(performance.now() - t0);
  } catch (e) {
    console.error(e);
    say(`Erreur de rendu : ${(e as Error).message}`);
  } finally {
    building = false;
  }
}

/** Resources, units, buildings, scenery and markers, drawn again from the file (hidden layers left out). */
function rebuildThings(full: boolean): void {
  units?.clear();
  scene.remove(layer);
  layer.traverse((o) => {
    const m = o as Mesh;
    if (o.userData.keep) return;
    m.geometry?.dispose();
    const mats = m.material ? ([] as Material[]).concat(m.material) : [];
    for (const mat of mats) {
      (mat as MeshBasicMaterial).map?.dispose();
      mat.dispose();
    }
  });
  layer = new Scene();
  scene.add(layer);
  const t = performance.now();
  const shown = ed.hidden;
  const view = { ...f, minerals: shown.has('resources') ? [] : f.minerals, wells: shown.has('resources') ? [] : f.wells, units: shown.has('units') ? [] : f.units };
  const built = previewWorld(view, map);
  world = built.world;
  if (built.skipped.length) say(`Non placés : ${[...new Set(built.skipped)].join(', ')}`);
  const b = BIOMES[f.biome] ?? BIOMES.desert;
  addDeposits(layer, map, world, noFog, faultsOn(b) ? groundOpen(map) : undefined);
  if (b.space) {
    space = new Space(map);
    layer.add(space.root);
  } else space = null;
  times.rest = Math.round(performance.now() - t);
  units = new EntityRenderer(layer, map);
  if (full && !shown.has('decorSeeded')) {
    const decor = new Decor(landed(map), world, b.decorTint, !!b.greyStones, decorStreets(b, world), !!b.space, b.decorSkip, b.decorAdd);
    void decor.load(layer, noFog);
  }
  // Scenery placed by hand.
  if (doodads && !shown.has('decorPlaced')) {
    for (const d of f.decor) {
      const node = doodads.getObjectByName(d.type);
      if (!node) continue;
      const o = node.clone();
      o.userData.keep = true; // shares the file's geometry
      o.position.set(d.at[0] + 0.5, heightAt(map, d.at[0] + 0.5, d.at[1] + 0.5), d.at[1] + 0.5);
      o.rotation.y = d.yaw ?? 0;
      o.traverse((c) => {
        c.castShadow = true;
        c.userData.keep = true;
      });
      layer.add(o);
    }
  }
  // Markers: starts by number, the chosen player's lit; free bases.
  if (!shown.has('starts')) {
    const num = startNumbers(f);
    f.players.forEach((p, i) => {
      layer.add(square(p.start[0], p.start[1], 4, 4, markMat(TEAM_COLORS[i], i === ed.seat ? 0.45 : 0.25)));
      const s = badge(String(num[i]), TEAM_COLORS[i], i === ed.seat);
      s.position.set(p.start[0] + 2, heightAt(map, p.start[0] + 2, p.start[1] + 2) + 5, p.start[1] + 2);
      layer.add(s);
    });
    for (const [x, y] of f.bases) {
      layer.add(square(x, y, 4, 4, markMat(0xffffff, 0.22)));
      const l = label('base', 0xffffff);
      l.position.set(x + 2, heightAt(map, x + 2, y + 2) + 3, y + 2);
      layer.add(l);
    }
  }
  // Minerals nearer a headquarters than the game allows: in red, as they are painted.
  if (!shown.has('resources')) {
    const close = new Set(mineralSites(f).flatMap((s) => s.tooClose));
    for (const i of close) {
      const mark = square(f.minerals[i][0], f.minerals[i][1], 1, 1, markMat(0xff3030, 0.6));
      (mark.material as Material).depthTest = false; // seen through the headquarters, under which it may lie
      mark.renderOrder = 7;
      layer.add(mark);
    }
  }
  if (!shown.has('regions')) {
    (f.triggers?.regions ?? []).forEach((g, i) => {
      const c = REGION_COLORS[i % REGION_COLORS.length];
      const [x, y, w, hh] = g.rect;
      layer.add(square(x, y, w, hh, markMat(c, 0.22)));
      const l = label(g.id, c);
      l.position.set(x + w / 2, heightAt(map, x + w / 2, y + hh / 2) + 2, y + hh / 2);
      layer.add(l);
    });
  }
  if (!shown.has('grid')) layer.add(grid());
  if (f.border) layer.add(limit(0.7, 0x10141c), limit(0.35, 0xffc21a));
  markSelection();
  drawTop();
}

// ---- the border's scenery, drawn apart: a change of it leaves the rest as it is ----
let borderDecor: { decor: Decor | Sanctuary; key: string; shown: number[] } | null = null;
let borderKey = '';
/** The border's pieces the planet draws, by their place in the list. */
const drawnPieces = (list: BorderPiece[]) => [...list.keys()].filter((i) => BORDER_PIECES[f.biome]?.includes(list[i][0]));
/** The sanctuary's pictures are made anew with each of its borders (the shared ones are sent again at the next drawing). */
function freeBorder(decor: Decor | Sanctuary): void {
  if (decor instanceof Sanctuary) decor.root.traverse((o) => {
    for (const mat of ([] as Material[]).concat((o as Mesh).material ?? [])) for (const v of Object.values(mat)) if (v instanceof Texture) v.dispose();
  });
  freeMesh(decor.root);
}
/** Draws it as the game does, the old one standing until the new one's models are there. */
async function drawBorder(): Promise<void> {
  const off = !map.border || ed.hidden.has('decorBorder');
  const key = off ? '' : JSON.stringify([f.biome, f.id, f.border, f.tiles, f.ramps, f.border!.decor ? 0 : [f.symmetry, f.bases, f.players.map((p) => p.start)]]);
  if (key === borderKey) return;
  borderKey = key;
  let next: typeof borderDecor = null;
  if (!off) {
    const list = act.borderPieces();
    const shown = drawnPieces(list);
    const decor = shown.map((i) => list[i]);
    if (BIOMES[f.biome]?.sanctuary) next = { decor: ruins({ ...map, border: { ...map.border!, decor } }), key, shown };
    else {
      const scenery = borderScenery(map, BIOMES[f.biome] ?? BIOMES.desert, decor);
      next = { decor: scenery, key, shown };
      await scenery.load(new Scene(), noFog);
    }
  }
  if (key !== borderKey) return next ? freeBorder(next.decor) : undefined; // changed again meanwhile
  if (borderDecor) (scene.remove(borderDecor.decor.root), freeBorder(borderDecor.decor));
  borderDecor = next;
  if (next) scene.add(next.decor.root);
  const s = ed.selection;
  if (s?.kind === 'border' && act.borderHides(s.i) > 1) say('Cette pièce cache une partie de la zone jouable, vue de la caméra du jeu : l\'éloigner ou la réduire.');
  changed();
}

/** Tile edges, following the ground. */
function grid(): LineSegments {
  const n = f.size;
  const pts: number[] = [];
  const h = (x: number, y: number) => heightAt(map, Math.min(n - 0.01, x), Math.min(n - 0.01, y)) + 0.05;
  for (let y = 0; y <= n; y++) for (let x = 0; x < n; x++) pts.push(x, h(x, y), y, x + 1, h(x + 1, y), y);
  for (let x = 0; x <= n; x++) for (let y = 0; y < n; y++) pts.push(x, h(x, y), y, x, h(x, y + 1), y + 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const l = new LineSegments(g, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
  l.renderOrder = 4;
  return l;
}

/** The playable ground's limit on a map with a border (the user, 29/12: « un repère clair délimitant la zone jouable »):
 *  a band on the border's side of it, following the ground and seen through it, so that no playable tile is covered. */
function limit(wide: number, color: number): Mesh {
  const n = f.size;
  const pts: number[] = [];
  const h = (x: number, y: number) => heightAt(map, Math.min(n - 0.01, Math.max(0, x)), Math.min(n - 0.01, Math.max(0, y))) + 0.2;
  const quad = (ax: number, ay: number, bx: number, by: number, ox: number, oy: number) => {
    const [ha, hb] = [h(ax, ay), h(bx, by)];
    const [cx, cy, dx, dy] = [ax + ox * wide, ay + oy * wide, bx + ox * wide, by + oy * wide];
    pts.push(ax, ha, ay, bx, hb, by, dx, hb, dy, ax, ha, ay, dx, hb, dy, cx, ha, cy);
  };
  for (let i = -1; i <= n; i++) {
    const [a, b] = [i < 0 ? -wide : i, i === n ? n + wide : i + 1]; // the two ends reach the corners
    quad(a, 0, b, 0, 0, -1), quad(a, n, b, n, 0, 1);
    if (i >= 0 && i < n) quad(0, a, 0, b, -1, 0), quad(n, a, n, b, 1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const m = new Mesh(g, new MeshBasicMaterial({ color, side: DoubleSide, depthTest: false, depthWrite: false }));
  m.renderOrder = color === 0xffc21a ? 6 : 5;
  return m;
}

// ---- selection ----
/** Footprint of a selected thing: [x, y, w, h], or null if it is gone. */
function footprintOf(s: Selection): [number, number, number, number] | null {
  switch (s.kind) {
    case 'unit': {
      const u = f.units[s.i];
      if (!u) return null;
      return [...u.at, ...footOf(u.type)];
    }
    case 'decor': return f.decor[s.i] ? [...f.decor[s.i].at, 1, 1] : null;
    case 'border': {
      const p = act.borderPieces()[s.i];
      return p ? [p[1] - p[4] * 0.6, p[2] - p[4] * 0.6, p[4] * 1.2, p[4] * 1.2] : null;
    }
    case 'base': return f.bases[s.i] ? [...f.bases[s.i], 4, 4] : null;
    case 'start': return f.players[s.i] ? [...f.players[s.i].start, 4, 4] : null;
    case 'well': return f.wells[s.i] ? [...f.wells[s.i], 3, 3] : null;
    case 'mineral': return f.minerals[s.i] ? [...f.minerals[s.i], 1, 1] : null;
    case 'region': {
      const g = f.triggers?.regions[s.i];
      return g ? [...g.rect] : null;
    }
    case 'ramp': {
      const r = f.ramps[s.i];
      if (!r) return null;
      const t = rampTiles(r);
      const xs = t.map((p) => p[0]);
      const ys = t.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1];
    }
  }
}
let selectionMark: Object3D | null = null;
function markSelection(): void {
  if (selectionMark) (selectionMark.removeFromParent(), freeMesh(selectionMark));
  selectionMark = selectionBox();
  if (selectionMark) layer.add(selectionMark);
}
function selectionBox(): Object3D | null {
  const s = ed.selection && footprintOf(ed.selection);
  if (!s) return null;
  const [x, y, w, h] = s;
  const box = square(x, y, w, h, markMat(0x5fbf6a, 0.35));
  box.position.y += 0.1;
  return box;
}
/** The last item of a list that passes (the one drawn on top). */
function lastIndex<T>(a: T[], ok: (x: T) => boolean): number {
  for (let i = a.length - 1; i >= 0; i--) if (ok(a[i])) return i;
  return -1;
}
/** The thing at tile (x, y), the smallest first. */
function pick(x: number, y: number): Selection | null {
  const inside = (fx: number, fy: number, w: number, h: number) => x >= fx && y >= fy && x < fx + w && y < fy + h;
  const near = (a: [number, number], r: number) => Math.abs(a[0] - x) <= r && Math.abs(a[1] - y) <= r;
  let i = f.border && !ed.hidden.has('decorBorder') && onBorder(...pointed, f.size) ? nearestPiece(act.borderPieces(), f.biome, ...pointed, 1.5) : -1;
  if (i >= 0) return { kind: 'border', i };
  i = f.decor.findIndex((d) => near(d.at, 0));
  if (i >= 0) return { kind: 'decor', i };
  i = f.units.findIndex((u) => inside(...u.at, ...footOf(u.type)));
  if (i >= 0) return { kind: 'unit', i };
  i = f.minerals.findIndex((m) => near(m, 0));
  if (i >= 0) return { kind: 'mineral', i };
  i = f.wells.findIndex((w) => inside(w[0], w[1], 3, 3));
  if (i >= 0) return { kind: 'well', i };
  i = f.players.findIndex((p) => inside(p.start[0], p.start[1], 4, 4));
  if (i >= 0) return { kind: 'start', i };
  i = f.bases.findIndex((b) => inside(b[0], b[1], 4, 4));
  if (i >= 0) return { kind: 'base', i };
  i = f.ramps.findIndex((r) => rampTiles(r).some(([rx, ry]) => rx === x && ry === y));
  if (i >= 0) return { kind: 'ramp', i };
  if (!ed.hidden.has('regions')) {
    i = lastIndex(f.triggers?.regions ?? [], (g) => inside(...g.rect));
    if (i >= 0) return { kind: 'region', i };
  }
  return null;
}
/** Takes the selected thing out of the file. */
function removeSelected(): void {
  const s = ed.selection;
  if (!s || !footprintOf(s)) return;
  const layerOf = { unit: 'units', decor: 'decorPlaced', base: 'starts', start: 'starts', well: 'resources', mineral: 'resources', ramp: 'ramps', region: 'regions', border: 'decorBorder' } as const;
  if (ed.locked.has(layerOf[s.kind])) return say('Calque verrouillé.');
  if (s.kind === 'start') return say('Un départ ne s\'enlève pas : baisser le nombre de joueurs.');
  snapshot();
  if (s.kind === 'border') {
    act.borderList().splice(s.i, 1);
    ed.selection = null;
    return act.redrawBorder();
  }
  if (s.kind === 'ramp') {
    const [r] = f.ramps.splice(s.i, 1);
    touchRamp(r);
  } else ({ unit: f.units, decor: f.decor, base: f.bases, well: f.wells, mineral: f.minerals, region: triggersOf(f).regions } as Record<string, unknown[]>)[s.kind].splice(s.i, 1);
  ed.selection = null;
  dirty = 'full';
  changed();
}

// ---- the map from above, one pixel per tile (the minimap's picture) ----
const topImage = document.createElement('canvas');
function drawTop(): void {
  const n = f.size;
  topImage.width = topImage.height = n;
  const g = topImage.getContext('2d')!;
  const img = g.createImageData(n, n);
  const b = BIOMES[f.biome] ?? BIOMES.desert;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const c = map.chasm?.[i] ? new Color(0x050505) : tileColor(map, x, y, b);
      if (map.ramp[i]) c.lerp(new Color(0xffffff), 0.35);
      img.data.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
    }
  }
  const dot = (x: number, y: number, rgb: number[]) => img.data.set([...rgb, 255], (y * n + x) * 4);
  if (!ed.hidden.has('resources')) {
    for (const [x, y] of f.minerals) dot(x, y, [255, 170, 60]);
    for (const [x, y] of f.wells) for (let k = 0; k < 9; k++) dot(x + (k % 3), y + Math.floor(k / 3), [190, 90, 255]);
  }
  if (!ed.hidden.has('decorPlaced')) for (const d of f.decor) dot(d.at[0], d.at[1], [90, 90, 90]);
  g.putImageData(img, 0, 0);
  if (!ed.hidden.has('starts')) {
    for (const [x, y] of f.bases) {
      g.strokeStyle = '#fff';
      g.strokeRect(x + 0.5, y + 0.5, 3, 3);
    }
    f.players.forEach((p, i) => {
      g.fillStyle = hex(TEAM_COLORS[i]);
      g.fillRect(p.start[0], p.start[1], 4, 4);
    });
  }
  if (!ed.hidden.has('units')) {
    for (const u of f.units) {
      g.fillStyle = u.owner < 0 ? '#ddd' : hex(TEAM_COLORS[u.owner]);
      const [w, h] = footOf(u.type);
      g.fillRect(u.at[0], u.at[1], ...((w === h ? [2, 2] : [w, h]) as [number, number])); // a square one marked 2 by 2, whatever its size
    }
  }
}

/** The view from above: the same scene, under a camera looking straight down (north up), to paint precisely. */
const topCam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
topCam.up.set(0, 0, -1);
/** Its centre (tiles) and the height it shows (tiles). */
const above = { x: 0, z: 0, h: 40 };
/** The camera of the view shown. */
const cam = () => (ed.view === '3d' ? rig.camera : topCam);
function updateAbove(): void {
  const n = f.size;
  above.h = Math.max(6, Math.min(n * 1.3, above.h));
  above.x = Math.max(0, Math.min(n, above.x));
  above.z = Math.max(0, Math.min(n, above.z));
  const [a, hh] = [aspect(), above.h / 2];
  Object.assign(topCam, { left: -hh * a, right: hh * a, top: hh, bottom: -hh });
  topCam.position.set(above.x, 300, above.z);
  topCam.lookAt(above.x, 0, above.z);
  topCam.updateProjectionMatrix();
}
/** The view switched: the other camera takes over where this one looked. */
let shownView = ed.view;
function followView(): void {
  if (shownView === ed.view) return;
  if (ed.view === 'top') Object.assign(above, { x: rig.target.x, z: rig.target.z, h: rig.viewHeight * 1.2 });
  else rig.lookAt(above.x, above.z);
  shownView = ed.view;
}
let shell: Shell;
function paintMinimap(): void {
  const top = shell.minimap;
  if (!top.width) return;
  const c = top.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#0b0d10';
  c.fillRect(0, 0, top.width, top.height);
  const s = Math.min(top.width, top.height);
  const [ox, oy] = [(top.width - s) / 2, (top.height - s) / 2];
  c.drawImage(topImage, ox, oy, s, s);
  const k = s / f.size;
  const hw = (above.h * aspect()) / 2;
  const pts = ed.view === '3d' ? rig.footprint() : [[-hw, -above.h / 2], [hw, -above.h / 2], [hw, above.h / 2], [-hw, above.h / 2]].map(([dx, dz]) => ({ x: above.x + dx, z: above.z + dz }));
  c.strokeStyle = '#fff';
  c.lineWidth = 1.5;
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(ox + p.x * k, oy + p.z * k) : c.moveTo(ox + p.x * k, oy + p.z * k)));
  c.closePath();
  c.stroke();
}
function minimapTile(e: PointerEvent): [number, number] {
  const top = shell.minimap;
  const r = top.getBoundingClientRect();
  const s = Math.min(r.width, r.height);
  return [((e.clientX - r.left - (r.width - s) / 2) / s) * f.size, ((e.clientY - r.top - (r.height - s) / 2) / s) * f.size];
}

// ---- editing ----
const turns = () => turnsOfSymmetry(f.symmetry);
function snapshot(): void {
  ed.undo.push(JSON.stringify(f));
  if (ed.undo.length > 100) ed.undo.shift();
  ed.redo.length = 0;
  ed.saved = false;
  bump();
}
function restore(from: string[], to: string[]): void {
  const s = from.pop();
  if (!s) return;
  to.push(JSON.stringify(f));
  f = ed.f = JSON.parse(s);
  ed.selection = null;
  ed.seat = Math.min(ed.seat, f.players.length - 1);
  redrawAll();
  changed();
}

/** A border for the map, as its edges carried on: each tile the map's nearest (a chasm's: low ground); bare, but on a planet that draws its border's scenery itself. */
function newBorder(): Border {
  const n = f.size + 2 * BORDER_WIDTH;
  const near = (v: number) => Math.min(f.size - 1, Math.max(0, v - BORDER_WIDTH));
  return { width: BORDER_WIDTH, ...(BORDER_PIECES[f.biome]?.length ? { decor: [] } : {}), tiles: Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (isPit(f.tiles[near(y)][near(x)]) ? '0' : f.tiles[near(y)][near(x)])).join('')) };
}

function setTile(x: number, y: number, c: string): void {
  if (x < 0 || y < 0 || x >= f.size || y >= f.size) {
    // The border (map.ts Border): made at the first stroke past an edge. All of it drawn again, with the land beyond.
    if (Math.min(x, y) < -BORDER_WIDTH || Math.max(x, y) >= f.size + BORDER_WIDTH) return;
    f.border ??= newBorder();
    const [bx, by] = [x + BORDER_WIDTH, y + BORDER_WIDTH];
    const line = f.border.tiles[by];
    if (line[bx] === c) return;
    f.border.tiles[by] = line.slice(0, bx) + c + line.slice(bx + 1);
    // No scenery left standing over a chasm.
    if (isPit(c) && f.border.decor?.some((p) => Math.floor(p[1]) === x && Math.floor(p[2]) === y)) {
      f.border.decor = f.border.decor.filter((p) => Math.floor(p[1]) !== x || Math.floor(p[2]) !== y);
      if (ed.selection?.kind === 'border') ed.selection = null;
    }
    groundDirty = 'all';
    return;
  }
  const row = f.tiles[y];
  if (row[x] === c) return;
  f.tiles[y] = row.slice(0, x) + c + row.slice(x + 1);
  // Painted over, an arch is gone: a chasm is void, a level plain ground.
  if (f.arch?.some(([ax, ay]) => ax === x && ay === y)) {
    f.arch = f.arch.filter(([ax, ay]) => ax !== x || ay !== y);
    // The whole bridge drawn again: its vault's depth and its rock's roots read all its span (terrain.ts undersides).
    groundDirty = 'all';
  }
  touched(x, y, x + 1, y + 1);
}
/** Tile (x, y) and its copies under the symmetry. */
const copies = (x: number, y: number) => turns().map((q) => rotateTile(f.size, x, y, q));
const footCopies = (x: number, y: number, w: number, h = w) => turns().map((q) => turnedFoot(f.size, x, y, w, h, q));
const near = (a: [number, number], x: number, y: number, r: number) => Math.abs(a[0] - x) <= r && Math.abs(a[1] - y) <= r;
const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];

/** The brush's tiles around (x, y): a square, or a disc. */
function brushTiles(x: number, y: number, n = ed.brush, round = ed.round): [number, number][] {
  const h = Math.floor((n - 1) / 2);
  const out: [number, number][] = [];
  const r = n / 2;
  for (let dy = -h; dy < n - h; dy++) {
    for (let dx = -h; dx < n - h; dx++) {
      if (round && n > 2 && (dx + 0.5 - (n % 2 ? 0.5 : 0)) ** 2 + (dy + 0.5 - (n % 2 ? 0.5 : 0)) ** 2 > r * r) continue;
      out.push([x + dx, y + dy]);
    }
  }
  return out;
}

/** The level a relief stroke leaves on a tile that is `c` now. */
function painted(c: string, erase: boolean): string {
  if (erase) return '0';
  if (ed.paint === 'up') return isPit(c) ? '0' : String(Math.min(2, Number(c) + 1));
  if (ed.paint === 'down') return isPit(c) || c === '0' ? c : String(Number(c) - 1);
  return ed.paint;
}

function apply(x: number, y: number, erase: boolean, first: boolean): void {
  switch (ed.tool) {
    case 'relief': {
      const seen = new Set<number>();
      for (const [bx, by] of brushTiles(x, y)) {
        for (const [cx, cy] of copies(bx, by)) {
          const key = (cy + BORDER_WIDTH) * 4096 + cx + BORDER_WIDTH;
          if (seen.has(key)) continue;
          seen.add(key);
          // Raising or lowering: one step per stroke, not one per frame the pointer stays.
          if ((ed.paint === 'up' || ed.paint === 'down') && strokeSeen.has(key)) continue;
          strokeSeen.add(key);
          setTile(cx, cy, painted(tileOf(f, cx, cy), erase));
        }
      }
      break;
    }
    case 'minerai':
      erase ||= ed.mineErase;
      for (const [bx, by] of brushTiles(x, y, ed.mineBrush, false)) {
        for (const c of copies(bx, by)) {
          const at = f.minerals.findIndex((m) => same(m, c));
          if (erase && at >= 0) f.minerals.splice(at, 1);
          if (!erase && at < 0 && c[0] >= 0 && c[1] >= 0 && c[0] < f.size && c[1] < f.size) f.minerals.push(c);
        }
      }
      bump();
      break;
    default:
      if (!first) return; // the other tools act once per click
      place(x, y, erase);
      bump();
  }
  dirty ||= ed.tool === 'bordure' ? 'border' : 'quick';
}
const strokeSeen = new Set<number>();

const touchRamp = (r: Ramp2) => {
  const t = rampTiles(r);
  touched(Math.min(...t.map((p) => p[0])), Math.min(...t.map((p) => p[1])), Math.max(...t.map((p) => p[0])) + 1, Math.max(...t.map((p) => p[1])) + 1);
};

/** Nothing is placed over the map's edge: it would stand, or start, where there is no ground. */
const overEdge = () => say('Trop près du bord : l’objet dépasserait de la carte.');

function place(x: number, y: number, erase: boolean): void {
  switch (ed.tool) {
    case 'select':
      ed.selection = pick(x, y);
      dirty ||= 'border'; // its mark alone
      changed();
      break;
    case 'ramp': {
      if (erase) {
        const [gone, kept] = [f.ramps.filter((r) => rampTiles(r).some(([rx, ry]) => copies(x, y).some((c) => same(c, [rx, ry])))), [] as Ramp2[]];
        for (const r of f.ramps) if (!gone.includes(r)) kept.push(r);
        f.ramps = kept;
        gone.forEach(touchRamp);
        break;
      }
      // Its foot: one level below the ground just above its top tile.
      const [dx, dy] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[ed.rampDir];
      const upper = Number(tileOf(f, x + dx, y + dy)) || 1;
      const [ax, ay] = dx === 0 ? [Math.floor(ed.rampWidth / 2), 0] : [0, Math.floor(ed.rampWidth / 2)];
      const r = { at: [x - ax, y - ay] as [number, number], up: ed.rampDir, width: ed.rampWidth, level: Math.max(0, Math.min(1, upper - 1)) };
      if (!rampTiles(r).every(([rx, ry]) => inMap(f.size, rx, ry, 1))) return overEdge();
      for (const q of turns()) {
        const turned = turnRamp(f.size, r, q);
        f.ramps.push(turned);
        touchRamp(turned);
      }
      break;
    }
    case 'puits':
      if (erase) f.wells = f.wells.filter((w) => !copies(x, y).some(([cx, cy]) => cx >= w[0] && cy >= w[1] && cx < w[0] + 3 && cy < w[1] + 3));
      else if (!inMap(f.size, x - 1, y - 1, 3)) return overEdge();
      else f.wells.push(...footCopies(x - 1, y - 1, 3));
      break;
    case 'base':
      if (erase) f.bases = f.bases.filter((b) => !copies(x, y).some(([cx, cy]) => near(b, cx - 2, cy - 2, 3)));
      else if (!inMap(f.size, x - 2, y - 2, 4)) return overEdge();
      else f.bases.push(...footCopies(x - 2, y - 2, 4));
      break;
    case 'depart': {
      const s: [number, number] = [x - 2, y - 2];
      if (!inMap(f.size, ...s, 4)) return overEdge();
      f.players[ed.seat].start = s;
      // A start of the first part moves its turned copies (the same start of each other part).
      if (ed.seat % partsOf(f.symmetry) === 0 && f.symmetry !== 'none') {
        f.players.forEach((p, i) => {
          if (seatPlace(f.symmetry, i).k === seatPlace(f.symmetry, ed.seat).k && i % partsOf(f.symmetry)) p.start = symmetricStart(f, i);
        });
      }
      changed();
      break;
    }
    case 'decor':
      if (erase) {
        const at = f.decor.findIndex((d) => near(d.at, x, y, 1));
        if (at >= 0) f.decor.splice(at, 1);
      } else for (const at of copies(x, y)) f.decor.push({ type: ed.decorType, at, yaw: Math.round(Math.random() * 628) / 100 });
      break;
    case 'bordure': {
      const [px, py] = pointed;
      if (!BORDER_PIECES[f.biome]?.length) return say('Cette planète dessine elle-même sa bordure.');
      if (!act.borderFree(px, py)) return say('Une pièce de la bordure se pose hors de la zone jouable, pas dans un gouffre.');
      if (!f.border && erase) return;
      if (!f.border) (groundDirty = 'all'), (dirty = 'full');
      const list = act.borderList();
      if (erase) {
        const at = nearestPiece(list, f.biome, px, py, 1.5);
        if (at >= 0) list.splice(at, 1);
        ed.selection = null;
        break;
      }
      const yaw = facing(ed.borderType) ?? Math.random() * Math.PI * 2;
      const next = turns().map((q) => turnPiece([ed.borderType, px, py, yaw, 1], f.size, q)).filter((p) => act.borderFree(p[1], p[2]));
      if (list.length + next.length > MAX_BORDER_PIECES) return say(`La bordure est pleine : ${MAX_BORDER_PIECES} pièces au plus.`);
      ed.selection = { kind: 'border', i: list.length };
      list.push(...next);
      break;
    }
    case 'unite': {
      if (erase) {
        const at = f.units.findIndex((u) => near(u.at, x, y, 2));
        if (at >= 0) f.units.splice(at, 1);
        break;
      }
      const [w, h] = footOf(ed.unitType);
      const at: [number, number] = [x - Math.floor((w - 1) / 2), y - Math.floor((h - 1) / 2)];
      if (!inMap(f.size, ...at, w, h)) return overEdge();
      // Neutral ones follow the symmetry; a player's are placed once.
      if (ed.unitOwner < 0) for (const c of footCopies(...at, w, h)) f.units.push({ type: ed.unitType, owner: -1, at: c });
      else f.units.push({ type: ed.unitType, owner: ed.unitOwner, at });
      break;
    }
  }
}

// ---- pointer ----
const raycaster = new Raycaster();
const ground = new Plane(new Vector3(0, 1, 0), 0);
/** Where the pointer last was on the ground, in tiles. */
let pointed: [number, number] = [0, 0];
function tileUnder(e: { clientX: number; clientY: number }): [number, number] | null {
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam());
  const hit = raycaster.intersectObject(terrainRoot, true).find((h) => !h.object.userData.noPick)?.point; // not a bridge's wing: for the eye only
  const p = hit ?? raycaster.ray.intersectPlane(ground, new Vector3());
  if (!p) return null;
  pointed = [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100];
  const x = Math.floor(p.x);
  const y = Math.floor(p.z);
  // Past the edges, the border's tiles: its relief and its scenery alone (nothing stands nor goes there).
  const out = ['relief', 'bordure', 'select'].includes(ed.tool) ? BORDER_WIDTH : 0;
  return x >= -out && y >= -out && x < f.size + out && y < f.size + out ? [x, y] : null;
}

const cursor = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), markMat(0xffe080, 0.45));
cursor.renderOrder = 6;
(cursor.material as Material).depthTest = false;
scene.add(cursor);
function footprint(): number {
  if (ed.tool === 'relief') return ed.brush;
  if (ed.tool === 'minerai') return ed.mineBrush;
  if (ed.tool === 'puits') return 3;
  if (ed.tool === 'depart' || ed.tool === 'base') return 4;
  if (ed.tool === 'ramp') return ed.rampWidth;
  return 1;
}
/** The tool's footprint under tile t: [x, y, w, h]. */
function cursorRect(t: [number, number]): [number, number, number, number] {
  if (ed.tool === 'region' && regionDrag) return dragRect(regionDrag);
  if (ed.tool === 'unite') {
    const [w, h] = footOf(ed.unitType);
    return [t[0] - Math.floor((w - 1) / 2), t[1] - Math.floor((h - 1) / 2), w, h];
  }
  const s = footprint();
  const off = ed.tool === 'puits' ? 1 : ed.tool === 'depart' || ed.tool === 'base' ? 2 : Math.floor((s - 1) / 2);
  if (ed.tool === 'ramp') {
    const ns = ed.rampDir === 'N' || ed.rampDir === 'S';
    const [w, h] = ns ? [ed.rampWidth, 4] : [4, ed.rampWidth];
    return [ns ? t[0] - off : ed.rampDir === 'E' ? t[0] - 3 : t[0], ns ? (ed.rampDir === 'S' ? t[1] - 3 : t[1]) : t[1] - off, w, h];
  }
  return [t[0] - off, t[1] - off, s, s];
}
/** A region being drawn: the tile where the drag began and the one under the pointer. */
let regionDrag: [number, number, number, number] | null = null;
const dragRect = ([x0, y0, x1, y1]: [number, number, number, number]): [number, number, number, number] => [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 1, Math.abs(y1 - y0) + 1];
function moveCursor(t: [number, number] | null): void {
  cursor.visible = !!t && ed.tool !== 'select';
  if (t) {
    const [x, y, w, h] = cursorRect(t);
    cursor.scale.set(w, 1, h);
    (cursor.material as MeshBasicMaterial).color.set(ed.tool === 'minerai' && ed.mineErase ? 0xff5050 : 0xffe080);
    cursor.position.set(x + w / 2, groundAt(map, t[0] + 0.5, t[1] + 0.5) + 0.15, y + h / 2);
    const c = tileOf(f, t[0], t[1]);
    ed.hover = `Curseur (${t[0]}, ${t[1]}) · ${c === 'v' ? 'gouffre sans fond' : c === 'x' ? 'gouffre' : `niveau ${c}`}${onBorder(...t, f.size) ? ' · bordure' : map.ramp[t[1] * f.size + t[0]] ? ' · rampe' : ''}`;
  } else ed.hover = '';
  shell.status();
}

let painting = -1; // button held, or -1
let lastTile: [number, number] | null = null;
let panning = false;
const held = new Set<string>();
function down(e: PointerEvent): void {
  const el = e.currentTarget as HTMLElement;
  (el.closest('.viewroot') as HTMLElement | null)?.focus(); // the keys then move the view
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // a pointer the browser does not know (a scripted one): no capture
  }
  if (e.button === 1 || held.has(' ')) {
    panning = true;
    return;
  }
  const t = tileUnder(e);
  if (!t) return;
  const lay = TOOL_LAYER[ed.tool];
  if (lay && ed.locked.has(lay)) return say(`Calque « ${lay === 'starts' ? 'Départs et bases libres' : lay} » verrouillé : le déverrouiller dans Calques.`);
  if (ed.tool !== 'select') snapshot();
  painting = e.button;
  lastTile = t;
  strokeSeen.clear();
  if (ed.tool === 'region') {
    if (e.button === 2) {
      const regs = triggersOf(f).regions;
      const i = lastIndex(regs, (g) => t[0] >= g.rect[0] && t[1] >= g.rect[1] && t[0] < g.rect[0] + g.rect[2] && t[1] < g.rect[1] + g.rect[3]);
      if (i >= 0) {
        regs.splice(i, 1);
        ed.selection = null;
        say('Région enlevée. Les déclencheurs qui la nomment sont signalés dans leur fenêtre.');
      }
      dirty = 'full';
      painting = -1;
      return;
    }
    regionDrag = [t[0], t[1], t[0], t[1]];
    return;
  }
  apply(t[0], t[1], e.button === 2, true);
}
function move(e: PointerEvent): void {
  if (panning) {
    const r = canvas.getBoundingClientRect();
    if (ed.view === '3d') rig.panPixels((e.movementX * innerHeight) / r.height, (e.movementY * innerHeight) / r.height);
    else {
      above.x -= (e.movementX * above.h) / r.height;
      above.z -= (e.movementY * above.h) / r.height;
    }
    return;
  }
  const t = tileUnder(e);
  if (regionDrag && t) [regionDrag[2], regionDrag[3]] = t;
  moveCursor(t);
  if (painting >= 0 && t && ed.tool !== 'select' && ed.tool !== 'region') {
    // Every tile between the last one and this one: a quick stroke leaves no gaps.
    const [lx, ly] = lastTile ?? t;
    const n = Math.max(Math.abs(t[0] - lx), Math.abs(t[1] - ly), 1);
    for (let k = 1; k <= n; k++) apply(Math.round(lx + ((t[0] - lx) * k) / n), Math.round(ly + ((t[1] - ly) * k) / n), painting === 2, false);
    lastTile = t;
  }
}
function up(): void {
  if (regionDrag) {
    const regs = triggersOf(f).regions;
    let n = regs.length + 1;
    while (regs.some((g) => g.id === `zone${n}`)) n++;
    regs.push({ id: `zone${n}`, rect: dragRect(regionDrag) });
    regionDrag = null;
    ed.selection = { kind: 'region', i: regs.length - 1 };
    say(`Région « zone${n} » ajoutée : la renommer dans Propriétés, l'utiliser dans les déclencheurs.`);
  }
  if (painting >= 0 && ed.tool !== 'select') {
    if (ed.tool !== 'bordure') dirty = 'full';
    changed();
  }
  painting = -1;
  panning = false;
}
function wheel(e: WheelEvent): void {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  if (ed.view === 'top') {
    // The ground under the pointer stays put.
    const [dx, dz] = [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
    const [wx, wz] = [above.x + (dx * above.h) / r.height, above.z + (dz * above.h) / r.height];
    above.h = Math.max(6, Math.min(f.size * 1.3, above.h * (e.deltaY > 0 ? 1.12 : 1 / 1.12)));
    above.x = wx - (dx * above.h) / r.height;
    above.z = wz - (dz * above.h) / r.height;
    return;
  }
  const px = innerWidth / 2 + ((e.clientX - r.left - r.width / 2) * innerHeight) / r.height;
  const py = ((e.clientY - r.top) / r.height) * innerHeight;
  rig.zoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12, px, py);
}

// ---- messages ----
function say(text: string): void {
  shell.say(text);
}

// ---- the game's check, once the edits have stopped (playcheck.ts) ----
const checkTick = playChecker(
  () => checkMap(JSON.parse(JSON.stringify(toGameFile(f).map)), true, false), // all but the picture, drawn at the export
  (v) => {
    ed.playable = v;
    changed();
  },
);

/** A new file: a new camera for its size, the view rebuilt. */
function reframe(): void {
  rig = new CameraRig(f.size, f.size);
  rig.maxView = rig.overview(aspect());
  rig.viewHeight = Math.min(rig.maxView, 60);
  const s = f.players[0].start;
  rig.lookAt(s[0] + 2, s[1] + 2);
  ed.seat = 0;
  ed.selection = null;
  ed.unitOwner = Math.min(ed.unitOwner, f.players.length - 1);
  redrawAll();
  changed();
}

// ---- loop ----
/** The view's shape (a panel not laid out yet has no size). */
function aspect(): number {
  const r = canvas.parentElement?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? r.width / r.height : 1.5;
}
let lastBuild = 0;
let last = performance.now();
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const k = (a: string, b: string, c: string) => (held.has(a) || held.has(b) || held.has(c) ? 1 : 0);
  followView();
  const [px, py] = [k('ArrowRight', 'd', 'D') - k('ArrowLeft', 'q', 'Q'), k('ArrowUp', 'z', 'Z') - k('ArrowDown', 's', 'S')];
  if (shell.viewFocused() && ed.view === '3d') rig.pan(px, py, dt);
  if (shell.viewFocused() && ed.view === 'top') {
    above.x += px * above.h * 0.8 * dt;
    above.z -= py * above.h * 0.8 * dt;
  }
  rig.update(aspect());
  updateAbove();
  const centre = ed.view === '3d' ? rig.target : new Vector3(above.x, 0, above.z);
  sun.position.copy(centre).add(SUN_OFFSET);
  sun.target.position.copy(centre);
  space?.update(centre);
  if (borderDecor?.decor instanceof Sanctuary) borderDecor.decor.update(dt);
  // While a stroke goes on: the terrain it touched, often; what stands on it (heights, units) once it ends, except for
  // the tools that place things.
  if (!building && (groundDirty || (dirty && (painting < 0 || ed.tool !== 'relief'))) && (painting < 0 || now - lastBuild > 60)) {
    const things = painting < 0 || dirty === 'border' ? dirty : ed.tool === 'relief' ? false : dirty && 'quick';
    if (things) dirty = false;
    lastBuild = now;
    void rebuild(things);
  }
  checkTick(now, version, painting < 0, now - lastBuild > 400);
  const ts = performance.now();
  if (world && units) units.sync(world, 1, new Set(), 0, () => true, () => true);
  times.sync = Math.max(times.sync * 0.9, performance.now() - ts);
  renderer.render(scene, cam());
  paintMinimap();
  requestAnimationFrame(frame);
};

// ---- what the panels may ask ----
Object.assign(act, {
  snapshot,
  undo: () => restore(ed.undo, ed.redo),
  redo: () => restore(ed.redo, ed.undo),
  redrawAll: () => {
    redrawAll();
    changed();
  },
  redrawThings: () => {
    dirty = 'full';
    bump();
    changed();
  },
  open: (next: MapFile2, name?: string) => {
    f = ed.f = next;
    ed.file = name ?? next.id;
    ed.saved = true;
    ed.undo.length = ed.redo.length = 0;
    reframe();
  },
  lookAt: (x: number, y: number) => (ed.view === '3d' ? rig.lookAt(x, y) : Object.assign(above, { x, z: y })),
  removeSelected,
  redrawBorder: () => {
    dirty ||= 'border';
    bump();
    changed();
  },
  borderPieces: () => f.border?.decor ?? scattered(f),
  borderList: () => {
    f.border ??= newBorder();
    return (f.border.decor ??= structuredClone(scattered(f)));
  },
  borderFree: (x: number, y: number) => onBorder(x, y, f.size) && !isPit(tileOf(f, Math.floor(x), Math.floor(y))),
  borderHides: (i: number) => {
    const p = act.borderPieces()[i];
    const at = borderDecor?.shown.indexOf(i) ?? -1;
    return p && at >= 0 && borderDecor!.key === borderKey ? hidden(map, p[1], p[2], borderDecor!.decor.rise(at)) : 0;
  },
  fillBorder: () => {
    snapshot();
    f.border ??= newBorder();
    f.border.decor = structuredClone(scattered(f));
    ed.selection = null;
    redrawAll();
    changed();
    say(`Bordure pré-remplie : ${f.border.decor.length} pièces, à retoucher avec l'outil Bordure ou la Sélection.`);
  },
  picture: () => topImage,
  say,
});

shell = buildShell({
  canvas,
  pointer: { down, move, up, wheel, leave: () => moveCursor(null) },
  minimapLook: (e: PointerEvent) => {
    const [x, y] = minimapTile(e);
    act.lookAt(x, y);
  },
  resize: (w: number, h: number) => {
    renderer.setSize(w, h, false);
    rig.maxView = rig.overview(aspect());
  },
  removeSelected,
  keys: held,
  stats: () => ({ building, buildMs, ...times }),
});
reframe();
requestAnimationFrame(frame);
addEventListener('beforeunload', (e) => {
  if (!ed.saved) e.preventDefault();
});
// The game file export and a few probes, from the browser's console (to build a scenario by script): dev only.
if (import.meta.env.DEV) Object.assign(window, { editor: { get file() { return f; }, get rig() { return rig; }, get state() { return { building, dirty, groundDirty, buildMs, times, chunks: chunks.length, tool: TOOL_NAMES[ed.tool] }; }, gameFile: () => toGameFile(f), set: (next: MapFile2) => act.open(next) } });
