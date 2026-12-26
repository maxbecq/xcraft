import { afterEach, describe, expect, it } from 'vitest';
import { buildMap, mapFile } from '../maps';
import { outskirtHeight, setBiome } from '../terrain';
import { BIOMES } from './biome';
import { lavaBed, lavaRivers } from './lavariver';
import { whirls } from './streams';

describe('the rivers of lava', () => {
  afterEach(() => setBiome(BIOMES.desert));
  const [map, old] = [buildMap(mapFile('le-col-remastered'), 2), buildMap(mapFile('le-col'), 2)];

  it('run on Le Col remastered alone, out of its tiles, each the other turned half a turn, with whirls', () => {
    expect(lavaRivers(old)).toEqual([]);
    const [a, b] = lavaRivers(map);
    a.forEach(([x, z], i) => { expect(b[i][0]).toBeCloseTo(map.width - x); expect(b[i][1]).toBeCloseTo(map.height - z); });
    for (const [x, z, half] of [...a, ...b]) expect(Math.max(-x, -z, x - map.width, z - map.height)).toBeGreaterThan(half);
    expect(whirls(a).length).toBeGreaterThan(5);
  });

  it('leave the map\'s own edge where it was, and lie a level down', () => {
    setBiome(BIOMES.volcan);
    for (let i = 0; i <= map.width; i++) for (const [x, z] of [[i, 0], [0, i], [i, map.height], [map.width, i]]) expect(lavaBed(map, x, z)[0]).toBe(0);
    expect(outskirtHeight(map, 70, -3)).toBeCloseTo(-1.25, 1);
    expect(outskirtHeight(old, 70, -3)).toBeGreaterThan(-0.6);
  });
});
