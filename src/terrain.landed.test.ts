import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
// terrain first: it and render/biome import each other (as in main.ts)
import { buildTerrain, landed, setBiome, voidOf } from './terrain';
import { Decor } from './render/decor';
import { createMatch } from './sim/setup';
import { buildMap, MAPS } from './maps';
import { BIOMES } from './render/biome';
import { faults, outOfStream, streams, whirls } from './render/streams';

afterEach(() => setBiome(BIOMES.desert));

describe('the strange world\'s chasms, drawn as a level of land', () => {
  for (const id of ['ile-des-jumeaux', 'les-ponts']) it(`one level under the lowest, the game's map untouched (${id})`, () => {
    const map = buildMap(MAPS[id], 2, 'alien');
    const levels = [...map.level];
    setBiome(BIOMES.alien);
    const land = landed(map);
    expect(land.chasm).toBeUndefined();
    expect(map.chasm!.some(Boolean)).toBe(true);
    [...land.level].forEach((l, i) => expect(l).toBe(map.chasm![i] ? -1 : levels[i]));
    expect([...map.level]).toEqual(levels);
    // Its bridges are still bridges, a slab over the land.
    expect(land.arch).toBe(map.arch);
    // Another planet keeps its bottomless chasms.
    setBiome(BIOMES.desert);
    expect(landed(map)).toBe(map);
  });
  it('keeps the chasms the map gives no floor, none on the maps as they are', () => {
    for (const def of Object.values(MAPS)) expect(buildMap(def, Math.max(...def.players)).bottomless).toBeUndefined();
    const def = MAPS['ile-des-jumeaux'];
    const was = buildMap(def, 2, 'alien');
    const at = was.chasm!.findIndex((v, i) => !!v && !!was.chasm![i + 1]);
    const [x, y] = [at % was.width, Math.floor(at / was.width)];
    const map = buildMap({ ...def, terrain: [...def.terrain, { shape: 'rect', from: [x, y], to: [x + 1, y], chasm: true, void: true }] }, 2, 'alien');
    expect([...map.chasm!]).toEqual([...was.chasm!]); // the same for the game
    setBiome(BIOMES.alien);
    const land = landed(map);
    expect(land.chasm![at]).toBe(1);
    expect(land.chasm!.reduce((a, b) => a + b, 0)).toBe(4); // and its turned copy
    expect(land.level.filter((l) => l < 0).length).toBe(was.chasm!.reduce((a, b) => a + b, 0) - 4);
    expect(voidOf(land)).toBeDefined();
    expect(voidOf(landed(was))).toBeUndefined();
  });
  it('has ground in every chasm tile, under the bridges too', () => {
    const map = buildMap(MAPS['ile-des-jumeaux'], 2, 'alien');
    setBiome(BIOMES.alien);
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
    const g = (buildTerrain(map).children[0] as Mesh).geometry;
    const p = g.getAttribute('position');
    const v = (k: number) => g.index?.getX(k) ?? k;
    const low = new Set<number>();
    for (let i = 0; i < (g.index ?? p).count; i += 3) {
      const at = (f: (k: number) => number) => (f(v(i)) + f(v(i + 1)) + f(v(i + 2))) / 3;
      if (at((k) => p.getY(k)) < -0.6) low.add(Math.floor(at((k) => p.getZ(k))) * map.width + Math.floor(at((k) => p.getX(k))));
    }
    vi.unstubAllGlobals();
    const missing = [...map.level.keys()].filter((i) => (map.chasm![i] || map.arch?.[i]) && !low.has(i));
    expect(missing.map((i) => [i % map.width, Math.floor(i / map.width)])).toEqual([]);
  }, 60000);
  it('is overgrown, and the ground units walk on no more than without it', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'ile-des-jumeaux');
    setBiome(BIOMES.alien);
    const land = landed(w.map);
    const count = (m: typeof land) => {
      const placed = (new Decor(m, w, undefined, false, undefined, false, [], BIOMES.alien.decorAdd) as unknown as { placed: { type: string; tx: number; ty: number }[] }).placed;
      const n = { low: 0, high: 0 };
      for (const p of placed) if (p.type.startsWith('etr_') && p.tx >= 0 && p.ty >= 0 && p.tx < m.width && p.ty < m.height) n[land.level[p.ty * m.width + p.tx] < 0 ? 'low' : 'high']++;
      return n;
    };
    const [real, drawn] = [count(w.map), count(land)];
    expect(real.low).toBe(0);
    expect(drawn.low).toBeGreaterThan(60);
    expect(drawn.high).toBeLessThan(real.high * 1.2);
  }, 60000);
  it('has glowing faults in the low land, each whole from end to end and thinning out to a point', () => {
    for (const id of ['ile-des-jumeaux', 'les-ponts']) {
      const map = buildMap(MAPS[id], 2, 'alien');
      setBiome(BIOMES.alien);
      const land = landed(map);
      const all = faults(land);
      expect(all.length).toBeGreaterThan(10);
      for (const line of all) {
        expect(line[line.length - 1][2]).toBe(0);
        line.forEach(([x, z, half], i) => {
          expect(land.level[Math.floor(z) * land.width + Math.floor(x)]).toBeLessThan(0);
          if (i && i < line.length - 1) expect(half).toBeGreaterThan(0); // no gap along it
          if (i) expect(Math.hypot(x - line[i - 1][0], z - line[i - 1][1])).toBeLessThan(0.9);
        });
      }
    }
  });
  it('has a stream along each chasm, in the low land from end to end, nothing standing in it', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'ile-des-jumeaux');
    setBiome(BIOMES.alien);
    const land = landed(w.map);
    const all = streams(land);
    expect(all.length).toBeGreaterThan(1);
    for (const [x, z] of all.flat()) {
      const i = Math.floor(z) * land.width + Math.floor(x);
      expect(land.level[i] < 0 || !!land.arch?.[i]).toBe(true);
    }
    const { placed } = new Decor(land, w, undefined, false, undefined, false, [], BIOMES.alien.decorAdd) as unknown as { placed: { matrix: { elements: number[] }; tx: number; ty: number }[] };
    for (const p of placed) if (tileLow(land, p.tx, p.ty)) expect(outOfStream(land, p.matrix.elements[12], p.matrix.elements[14])).toBeGreaterThan(0);
  }, 60000);
});

const tileLow = (m: { width: number; height: number; level: ArrayLike<number> }, x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height && m.level[y * m.width + x] < 0;

describe('the rain forest in the violet gardens\' chasms', () => {
  it('fills them and nothing else, under the ground units walk on', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
    setBiome(BIOMES.violet);
    const { map } = w;
    const { placed } = new Decor(map, w, undefined, true, undefined, false, BIOMES.violet.decorSkip, BIOMES.violet.decorAdd) as unknown as { placed: { type: string; matrix: { elements: number[] }; tx: number; ty: number }[] };
    const forest = placed.filter((p) => p.type.startsWith('jun_'));
    expect(forest.length).toBeGreaterThan(300);
    const [ruins, statues] = [/ruine/, /statue|colosse/].map((t) => forest.filter((p) => t.test(p.type)));
    expect(ruins.length).toBe(2); // each with its twin across the map, the statues away from the temples
    expect(statues.map((p) => p.type).sort()).toEqual(['jun_colosse', 'jun_statue']); // one of each, face to face across it
    for (const a of ruins) for (const b of statues) expect(Math.hypot(a.tx - b.tx, a.ty - b.ty)).toBeGreaterThan(7);
    for (const p of forest) {
      if (p.tx >= 0 && p.ty >= 0 && p.tx < map.width && p.ty < map.height) expect(map.chasm![p.ty * map.width + p.tx]).toBe(1);
      expect(p.matrix.elements[13] + (/geant|parasol|ruine|statue|colosse/.test(p.type) ? 2.96 : 1.9) * p.matrix.elements[5]).toBeLessThan(-0.1); // the great trees 2.96 high, the others 1.83: under the ground walked on
    }
  }, 60000);
  it('leaves the chasms with no floor empty', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
    setBiome(BIOMES.violet);
    const map = { ...w.map, bottomless: Uint8Array.from(w.map.chasm!, (v, i) => (v && i % w.map.width < 40 ? 1 : 0)) };
    const { placed } = new Decor(map, w, undefined, true, undefined, false, BIOMES.violet.decorSkip, BIOMES.violet.decorAdd) as unknown as { placed: { type: string; tx: number; ty: number }[] };
    const forest = placed.filter((p) => p.type.startsWith('jun_') && p.tx >= 0 && p.ty >= 0 && p.tx < map.width && p.ty < map.height);
    expect(forest.length).toBeGreaterThan(50);
    for (const p of forest) expect(map.bottomless[p.ty * map.width + p.tx]).toBe(0);
  }, 60000);
});

it('turns a few whirls in the streams, never two together', () => {
  setBiome(BIOMES.alien);
  const lines = streams(landed(createMatch(['humains', 'humains'], undefined, 'ile-des-jumeaux').map));
  expect(lines.flatMap(whirls).length).toBeGreaterThan(2);
  for (const line of lines) {
    const at = whirls(line).map((w) => w[0]).sort((a, b) => a - b);
    expect(at.length).toBeLessThanOrEqual(Math.ceil(line.length / 7)); // (a point every half tile or so)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(4);
  }
});
