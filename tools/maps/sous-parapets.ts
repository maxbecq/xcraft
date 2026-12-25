/**
 * The tiles a parapet stands on, walked on but not built on (backlog 618: « Un bâtiment peut être visiblement construit à
 * cheval sur un parapet dans Thermes. »): the map file's `unbuilt`. tools/maps/parapets.mjs writes them,
 * src/render/parapets.test.ts checks them.
 */
import { type Material, Mesh, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { type GameMap, LEVEL_HEIGHT, pitAt, turnTile } from '../../src/map';
import { buildMap, type MapFile, turnsOf } from '../../src/maps';
import { PoolRooms } from '../../src/render/bains';
import { LIP_W } from '../../src/render/bains-decor';

/** A parapet covering less of a tile than this (tiles²) only brushes it: still built on. */
const BRUSH = 0.05;
const STEP = 0.05;
/** The Thermes' low wall in the basin under building A, its first and last tiles: too low to be told from the other scenery by
 * its height. shortcut: placed by hand, to move with that basin. */
const LOW_WALL = { thermes: [[40, 8], [41, 17]] } as Record<string, [number, number][]>;

interface Parapet { p: [number, number]; q: [number, number]; n: [number, number]; hi: number; R: number }

/** The pool rooms, their parapets along the banks and the cliffs listed, built without a page: no picture nor model is loaded. */
function poolRooms(map: GameMap): { cornice: Parapet[]; root: Object3D; trim: Material } {
  const ctx: object = new Proxy({}, { get: () => () => ctx, set: () => true });
  const element = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {} });
  const page = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: { createElement: element, createElementNS: element }, configurable: true });
  const load = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = () => new Promise(() => {});
  try {
    return new PoolRooms(map, () => {}) as unknown as ReturnType<typeof poolRooms>;
  } finally {
    GLTFLoader.prototype.loadAsync = load;
    if (page) Object.defineProperty(globalThis, 'document', page);
    else delete (globalThis as { document?: unknown }).document;
  }
}

/** A map's `unbuilt`: the fewest tiles whose turned copies cover every ground tile a parapet stands on. */
export function unbuiltOf(def: MapFile): [number, number][] {
  const players = Math.max(...def.players);
  const map = buildMap({ ...def, unbuilt: undefined }, players, def.biome);
  const W = map.width;
  const under = new Float64Array(W * map.height);
  const { cornice, root, trim } = poolRooms(map);
  for (const { p, q, n, hi, R } of cornice) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [along, across] = [Math.ceil(len / STEP), Math.ceil(LIP_W / STEP)];
    for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
      const [f, t] = [(i + 0.5) / along, R - ((j + 0.5) / across) * LIP_W]; // its width runs back from R out of the edge
      const [x, y] = [Math.floor(p[0] + (q[0] - p[0]) * f + n[0] * t), Math.floor(p[1] + (q[1] - p[1]) * f + n[1] * t)];
      if (x < 0 || y < 0 || x >= W || y >= map.height) continue;
      const k = y * W + x;
      // On that ground, not over a lower one nor out in the water.
      if (!pitAt(map, k) && !map.ramp[k] && Math.abs(map.level[k] * LEVEL_HEIGHT - hi) < 0.3) under[k] += (len * LIP_W) / (along * across);
    }
  }
  // The stairs' in biais, drawn straight across the staircase of tiles: no list of them is kept, so by what is drawn at a
  // parapet's height over a tile's ground, seen from above in cells of a twentieth of a tile. By a ramp only: elsewhere that is
  // other scenery.
  const cells = new Set<number>();
  const byRamp = (x: number, y: number) => [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => x + i >= 0 && x + i < W && !!map.ramp[(y + j) * W + x + i]));
  root.updateMatrixWorld(true);
  const [a, b, c, v] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  root.traverse((o) => {
    if (!(o instanceof Mesh) || o.material !== trim) return;
    const [pos, ix] = [o.geometry.getAttribute('position'), o.geometry.index];
    for (let t = 0; t < (ix ?? pos).count; t += 3) {
      [a, b, c].forEach((w, k) => w.fromBufferAttribute(pos, ix ? ix.getX(t + k) : t + k).applyMatrix4(o.matrixWorld));
      const m = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / STEP);
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
        v.copy(a).multiplyScalar(1 - (i + j) / m).addScaledVector(b, i / m).addScaledVector(c, j / m);
        const [x, y] = [Math.floor(v.x), Math.floor(v.z)];
        if (x < 0 || y < 0 || x >= W || y >= map.height) continue;
        const [k, up] = [y * W + x, v.y - map.level[y * W + x] * LEVEL_HEIGHT];
        if (up > 0.2 && up < 0.6 && !pitAt(map, k) && !map.ramp[k]) cells.add((k * 20 + Math.floor((v.z - y) * 20)) * 20 + Math.floor((v.x - x) * 20));
      }
    }
  });
  const drawn = new Float64Array(under.length);
  for (const i of cells) drawn[Math.floor(i / 400)] += 1 / 400;
  drawn.forEach((s, k) => { if (byRamp(k % W, Math.floor(k / W))) under[k] = Math.max(under[k], s); });
  const [from, to] = LOW_WALL[def.id] ?? [[0, 0], [-1, -1]];
  for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) under[y * W + x] = 1;
  const [turns, done, out] = [turnsOf(def, players), new Set<number>(), [] as [number, number][]];
  for (let k = 0; k < under.length; k++) {
    if (under[k] < BRUSH || done.has(k)) continue;
    const [x, y] = [k % W, Math.floor(k / W)];
    out.push([x, y]);
    for (const q of turns) {
      const [a, b] = turnTile(W, x, y, q, def.symmetry === 'mirror');
      done.add(b * W + a);
    }
  }
  return out;
}
