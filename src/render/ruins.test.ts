import { expect, it, vi } from 'vitest';
import { type BufferGeometry, DataTexture, type Material, Texture } from 'three';
import { borderSide, SANCTUARY_PIECES } from '../borderpieces';
import { type BorderPiece, LEVEL_HEIGHT } from '../map';
import { setBiome, terrainSteps, withBorder } from '../terrain';
import { buildMap, MAPS } from '../maps';
import { hidden, ruins, scattered } from '../editor/border';
import { fromGameFile, gameText, type MapFile2, toGameFile } from '../editor/format2';
import { checkMap } from '../mapcheck';
import { BIOMES, Batch } from './biome';
import { Sanctuary } from './sanctuary';

// No DOM here (as in footing.test.ts).
vi.mock('./canvas', () => {
  const noop = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop()), set: () => true });
  return { canvas2d: (w: number, h = w) => [{ width: w, height: h }, noop()] };
});
vi.mock('./textures', async (real) => ({ ...(await real<object>()), picture: () => new Texture() }));
vi.mock('./gltf', () => ({ GLTFLoader: class { setMeshoptDecoder() { return this; } loadAsync() { return new Promise(() => {}); } } }));

/** Pieces that are models, loaded apart. */
const MODELS = /^san_(pyramide|basilique|temple_)/;
const SANCTUARIES = ['sanctuaire', 'sanctuaire-grand', 'sanctuaire-six'];
/** What a sanctuary's border is built of, `decor` listed in its file (none: what the editor starts it from): each block's place in the map's own tiles. */
function built(decor?: BorderPiece[], id = 'sanctuaire'): { x: number; z: number; tris: number; tree: boolean; of: string }[] {
  const map = buildMap(MAPS[id], 2, 'sanctuaire');
  map.border = { ...map.border!, decor };
  setBiome(BIOMES.sanctuaire);
  terrainSteps(map).next(); // its first step only: the map whose rims are drawn
  const out: ReturnType<typeof built> = [];
  const add = vi.spyOn(Batch.prototype, 'add').mockImplementation((g: BufferGeometry, m: Material, x: number, y: number, z: number, ...turn) => {
    const n = g.getAttribute('position').count;
    out.push({ x: x - 16, z: z - 16, tris: (g.index?.count ?? n) / 3, tree: m.alphaTest === 0.5 && n === 4 && Math.max(...g.getAttribute('position').array.filter((_, i) => i % 3 === 1)) > 1.5, of: [g.type, n, x, y, z, ...turn].join() });
  });
  const into = vi.spyOn(Batch.prototype, 'into').mockImplementation((g) => g);
  new Sanctuary(withBorder(map), new DataTexture(new Uint8Array(4), 1, 1), -BIOMES.sanctuaire.chasm.depth * LEVEL_HEIGHT, 16, map);
  add.mockRestore();
  into.mockRestore();
  return out;
}

it.each(SANCTUARIES)('%s: its border\'s listed pieces stand where the file says; they are no heavier than what was sown, and hide none of the playable ground', (id) => {
  const list = MAPS[id].border!.decor!;
  const [old, now] = [built(undefined, id), built(list, id)];
  const weight = (l: typeof old) => l.reduce((t, b) => t + b.tris, 0);
  expect(weight(now)).toBeLessThanOrEqual(weight(old));
  // (the models are loaded apart)
  const missing = list.filter(([type, x, z]) => !MODELS.test(type) && !now.some((b) => Math.hypot(b.x - x, b.z - z) < 1 && (b.tree || !/arbre|bosquet/.test(type))));
  expect(missing).toEqual([]);
  const map = buildMap(MAPS[id], 2, 'sanctuaire');
  const drawn = ruins(map);
  // (half a tile at most, as for what is sown)
  expect(list.filter(([, x, y], i) => hidden(map, x, y, drawn.rise(i)) > 0.5)).toEqual([]);
}, 30_000);

it('the game sows nothing on a border: no piece on a side without any listed, a bare border without a list', () => {
  const ground = built([]); // what follows the ground: grass, roots
  expect(ground.length).toBeLessThan(built().length / 2);
  const one = built([['san_bloc', 50, -7, 0, 1]]).map((b) => b.of);
  const bare = new Set(ground.map((b) => b.of));
  expect(one.filter((of) => !bare.has(of)).length).toBe(1);
  const def = structuredClone(MAPS.sanctuaire);
  delete def.border!.decor;
  expect(buildMap(def, 2, 'sanctuaire').border!.decor).toEqual([]);
}, 30_000);

it('every piece of the sanctuary\'s catalogue is built', () => {
  const bare = built([['san_bloc', 50, -7, 0, 1]]).length;
  for (const type of SANCTUARY_PIECES) if (!/_basilique|_temple_/.test(type)) expect(built([['san_bloc', 50, -7, 0, 1], [type, 4, -6, 0, 1]]).length, type).toBeGreaterThan(bare);
}, 60_000);

it('the editor starts the sanctuary\'s border from what the game sows there, as pieces a file takes', () => {
  const f = fromGameFile(MAPS.sanctuaire) as MapFile2;
  delete f.border!.decor;
  const list = scattered(f);
  for (const side of [0, 1, 2, 3]) expect(list.filter(([, x, y]) => borderSide(x, y, 96) === side).length).toBeGreaterThan(100);
  f.border!.decor = structuredClone(list);
  expect(checkMap(JSON.parse(gameText({ ...toGameFile(f).map, thumb: MAPS.sanctuaire.thumb })))).toMatchObject({ border: { decor: list } });
  // (listed, each stands where it was sown)
  const again = built(list);
  expect(list.filter(([type, x, z]) => type !== 'san_pyramide' && !again.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6))).toEqual([]);
}, 60_000);
