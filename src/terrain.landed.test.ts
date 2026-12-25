import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
// terrain first: it and render/biome import each other (as in main.ts)
import { buildTerrain, landed, setBiome } from './terrain';
import { buildMap, MAPS } from './maps';
import { BIOMES } from './render/biome';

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
});
