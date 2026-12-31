import { afterEach, describe, expect, it } from 'vitest';
import { buildMap, mapFile } from '../maps';
import { outskirtHeight, setBiome } from '../terrain';
import { BIOMES } from './biome';
import { lavaBed, lavaRivers, POOL } from './lavariver';
import { whirls } from './streams';

describe('the rivers of lava', () => {
  afterEach(() => setBiome(BIOMES.desert));
  const [map, other] = [buildMap(mapFile('le-col-remastered'), 2), buildMap(mapFile('l-anneau-remastered'), 2)];

  it('run on Le Col remastered alone, out of its tiles, each the other turned half a turn, with whirls', () => {
    expect(lavaRivers(other)).toEqual([]);
    const [a, b, c, d] = lavaRivers(map);
    for (const [one, two] of [[a, b], [c, d]]) one.forEach(([x, z], i) => { expect(two[i][0]).toBeCloseTo(map.width - x); expect(two[i][1]).toBeCloseTo(map.height - z); });
    for (const [x, z, half] of [...a, ...b, ...c, ...d]) expect(Math.max(-x, -z, x - map.width, z - map.height)).toBeGreaterThan(half);
    expect(whirls(a, POOL).length + whirls(c, POOL).length).toBeGreaterThan(5);
    // Not all round the map (the user, 29/12): the north one leaves into the dark, past the border's 16 tiles, and comes back further on.
    const all = lavaRivers(map).flat();
    expect(all.some(([, z]) => z < -20)).toBe(true);
    for (let x = 72; x <= 80; x++) expect(all.some(([px, pz]) => Math.abs(px - x) < 1 && pz < 0 && pz > -16)).toBe(false);
  });

  it('leave the map\'s own edge where it was, and lie a level down', () => {
    setBiome(BIOMES.volcan);
    for (let i = 0; i <= map.width; i++) for (const [x, z] of [[i, 0], [0, i], [i, map.height], [map.width, i]]) expect(lavaBed(map, x, z)[0]).toBe(0);
    expect(outskirtHeight(map, 53, -4.5)).toBeCloseTo(-1.25, 1);
    expect(outskirtHeight(map, 14, -4)).toBeCloseTo(1.25, 0); // by the start plateau, a level under it
    expect(outskirtHeight(other, 53, -4.5)).toBeGreaterThan(-0.6);
  });
});
