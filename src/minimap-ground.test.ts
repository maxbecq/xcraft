import { afterEach, expect, it } from 'vitest';
import { Color } from 'three';
import { minimapColor, minimapFog, setBiome, thumbColor, tileColor } from './terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { type MapFile, buildMap } from './maps';
import { BIOMES } from './render/biome';

const files = import.meta.glob<MapFile>('/src/maps/*.json', { eager: true, import: 'default' });
const mapOf = (id: string, biome: string) => buildMap(files[`/src/maps/${id}.json`], 2, biome);
afterEach(() => setBiome(BIOMES.desert));

/** Relative luminance of a colour as the minimap's canvas takes it. */
const light = (c: Color) => {
  const l = c.clone().convertSRGBToLinear();
  return 0.2126 * l.r + 0.7152 * l.g + 0.0722 * l.b;
};

it('the minimap shows the Volcan, the asteroids and the night city in the ground’s own dark colour', () => {
  for (const [id, biome] of [['le-col-remastered', 'volcan'], ['asteroides', 'asteroides'], ['ville-nuit', 'villenuit']]) {
    const map = mapOf(id, biome);
    setBiome(BIOMES[biome]);
    const ground = (f: typeof minimapColor) => {
      const all: number[] = [];
      for (let y = 0; y < map.height; y += 3) for (let x = 0; x < map.width; x += 3) if (!map.chasm?.[y * map.width + x]) all.push(light(f(map, x, y)));
      return all.sort((a, b) => a - b)[all.length >> 1];
    };
    expect(ground(minimapColor), biome).toBeLessThan(ground(tileColor) * 0.7);
  }
});

it('every other planet keeps its minimap, and its picture in the menu, as they were', () => {
  for (const b of Object.values(BIOMES)) {
    const map = mapOf('le-col-remastered', b.id);
    setBiome(b);
    const same = (f: typeof minimapColor) => {
      for (let y = 0; y < map.height; y += 5) for (let x = 0; x < map.width; x += 5) if (!f(map, x, y).equals(tileColor(map, x, y))) return false;
      return true;
    };
    expect(same(minimapColor), b.id).toBe(!['volcan', 'asteroides', 'villenuit'].includes(b.id));
    expect(same((m, x, y) => thumbColor(m, x, y, b)), b.id).toBe(!['volcan', 'asteroides', 'villenuit'].includes(b.id));
  }
});

it('the asteroids out of sight are no darker than with the light ground: their edges on the black void must read', () => {
  const map = mapOf('asteroides', 'asteroides');
  setBiome(BIOMES.asteroides);
  let [now, was] = [0, 0];
  for (let y = 0; y < map.height; y += 3) for (let x = 0; x < map.width; x += 3) if (!map.chasm?.[y * map.width + x]) {
    now += minimapColor(map, x, y).g * minimapFog();
    was += tileColor(map, x, y).g;
  }
  expect(now).toBeGreaterThanOrEqual(was);
});
