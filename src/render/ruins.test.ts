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

/** What the sanctuary's border is built of, `decor` listed in its file: each block's place in the map's own tiles. */
function built(decor?: BorderPiece[]): { x: number; z: number; tris: number; tree: boolean; of: string }[] {
  const def = structuredClone(MAPS.sanctuaire);
  if (decor) def.border!.decor = decor;
  else delete def.border!.decor;
  const map = buildMap(def, 2, 'sanctuaire');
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
/** A piece laid in place by itself (not a root nor a cut patch, whose points are the map's own). */
const north = (b: { x: number; z: number }) => borderSide(b.x, b.z, 96) === 0 && (b.x !== -16 || b.z !== -16);

it('a border\'s listed pieces stand where the file says; they are no heavier than what was sown, and hide none of the playable ground', () => {
  const list = MAPS.sanctuaire.border!.decor!;
  const [old, now] = [built(), built(list)];
  const weight = (l: typeof old) => l.reduce((t, b) => t + b.tris, 0);
  expect(weight(now)).toBeLessThanOrEqual(weight(old));
  // (the pyramid is a model, loaded apart)
  const missing = list.filter(([type, x, z]) => type !== 'san_pyramide' && !now.some((b) => Math.hypot(b.x - x, b.z - z) < 1 && (b.tree || !/arbre|bosquet/.test(type))));
  expect(missing).toEqual([]);
  const map = buildMap(MAPS.sanctuaire, 2, 'sanctuaire');
  const drawn = ruins(map);
  // (half a tile at most, as for what is sown)
  expect(list.filter(([, x, y], i) => hidden(map, x, y, drawn.rise(i)) > 0.5)).toEqual([]);
}, 30_000);

it('a side without any listed piece is sown as it was, block for block', () => {
  const [old, now] = [built(), built(MAPS.sanctuaire.border!.decor!.filter(([, x, y]) => borderSide(x, y, 96) === 0))];
  const rest = (l: typeof old) => l.filter((b) => !north(b)).map((b) => b.of);
  expect(rest(now)).toEqual(rest(old));
}, 30_000);

it('every piece of the sanctuary\'s catalogue is built', () => {
  const bare = built([['san_bloc', 50, -7, 0, 1]]).length;
  for (const type of SANCTUARY_PIECES) expect(built([['san_bloc', 50, -7, 0, 1], [type, 4, -6, 0, 1]]).length, type).toBeGreaterThan(bare);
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
