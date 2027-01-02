import { Color, type Mesh, Texture, Vector3 } from 'three';
import { afterEach, expect, it } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { brokenAt, brokenOres, brokenWells, CRAZE, Faults, faultsOn, Lights, lightsOf, Spill, type Vert } from './faults';
import { landed, setBiome } from '../terrain';
import { BIOMES } from './biome';
import { smoothest, Torn, tornGround } from './volcan-holes';

afterEach(() => setBiome(BIOMES.desert));

it('runs the faults between the plates, off the pit, and casts their light on the same ground', () => {
  const map = buildMap(MAPS['essai-nuit'], 2);
  const torn = new Torn(map);
  const wells = brokenWells(map);
  expect([wells.length, wells.filter((w) => w.tight).length]).toEqual([12, 2]); // (those two, a cliff in their own tiles, with a pit and no fault)
  for (const w of wells) {
    const { at, faults, tight } = w;
    expect(brokenAt(map, ...at)).toBe(w);
    if (tight) { expect(faults).toEqual([]); continue; }
    expect(faults.length).toBeGreaterThanOrEqual(2);
    expect(faults.filter((f) => f.seed < CRAZE).length).toBeLessThanOrEqual(5);
    expect(Math.max(0, ...faults.filter((f) => f.seed >= CRAZE).flatMap((f) => f.half))).toBeLessThan(0.11); // hair-thin cracks between them, a touch wider where they leave the pit
    for (const f of faults.filter((g) => g.seed < 10)) {
      expect(smoothest(f.pts)[0]).toBeLessThan(0.34); // broken by sharp turns, no long curve
      const [[x0, z0], [x1, z1]] = [f.pts[0], f.pts.at(-1)!];
      expect(Math.cos(Math.atan2(z1 - z0, x1 - x0) - Math.PI / 4)).toBeLessThan(0.91); // never straight at the camera
    }
    for (const f of faults) {
      expect(f.half.at(-1)).toBe(0);
      expect(f.half).toHaveLength(f.pts.length);
      for (const [x, z] of f.pts) expect(torn.has(Math.floor(x), Math.floor(z))).toBe(true);
    }
    expect(Math.max(...faults.flatMap((f) => f.pts.map(([x, z]) => Math.hypot(x - at[0], z - at[1]))))).toBeGreaterThan(2);
  }
  // The mineral fields too, in the gaps of their own plates.
  const ores = brokenOres(map);
  expect(ores.length).toBe(map.fields!.filter((f) => f[2] === 1).length);
  expect(ores.filter((w) => w.faults.length).length).toBeGreaterThan(ores.length * 0.7);
  expect(Math.max(...ores.map((w) => w.faults.length))).toBeLessThanOrEqual(2);
  for (const { faults } of ores) for (const f of faults) for (const [x, z] of f.pts) expect(torn.has(Math.floor(x), Math.floor(z))).toBe(true);
  const corners = (x: number, z: number) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, k]): Vert => [new Vector3(x + i, 0, z + k), new Color(1, 1, 1), 0]);
  const spill = new Spill(map, 0, { tri: () => {} });
  torn.draw([0, 0, map.width, map.height], spill, corners, new Texture(), false);
  const made = new Faults(map, 0).draw([0, 0, map.width, map.height], corners, new Texture(), { value: 0 }, spill, (x, z) => torn.has(x, z)) as Mesh[];
  expect(made).toHaveLength(3); // the pits and the lit gaps, the lid, the light cast
  for (const m of made) for (const n of m.geometry.getAttribute('position').array) expect(Number.isFinite(n)).toBe(true);
  expect(made.map((m) => Math.round(m.geometry.getAttribute('position').count / 3 / (wells.length + ores.length)))).toSatisfy(([rock, , light]: number[]) => rock < 120 && light < 450); // triangles to a resource
});

it('puts out the light of a resource alone: full at first, at once when first told, then eased; left be when unseen', () => {
  const map = buildMap(MAPS['essai-nuit'], 2);
  const lights = new Lights(map.fields!);
  const n = map.fields!.length;
  const data = lights.texture.image.data as unknown as Float32Array;
  const well = map.fields!.findIndex((f) => f[2] === 3);
  expect(lights.level(well)).toBe(1);
  const before = lights.texture.version;
  lights.update(0.1, () => 1);
  expect(lights.texture.version).toBe(before); // nothing sent for nothing
  for (let t = 0; t < 2; t++) lights.update(0.1, (i) => (i === well ? 0 : -1));
  expect(lights.level(well)).toBeCloseTo(0.6);
  for (let t = 0; t < 9; t++) lights.update(0.1, (i) => (i === well ? 0 : -1));
  expect([...data.slice(well * 4, well * 4 + 4), ...data.slice((n + well) * 4, (n + well) * 4 + 3)]).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(map.fields!.every((_, i) => i === well || lights.level(i) === 1)).toBe(true);
  // A game joined with a well taken already: dark from the first image.
  const late = new Lights(map.fields!);
  late.update(0.016, (i) => (i === well ? 0 : 1));
  expect(late.level(well)).toBe(0);
  // Each broken well and field finds itself in the map's list.
  for (const w of [...brokenWells(map), ...brokenOres(map)]) { const [x, z, size] = map.fields![w.field]; expect(w.at).toEqual([x + size / 2, z + size / 2]); }
  expect(lightsOf(map)).toBe(lightsOf(map));
});

it('leads every hair-thin crack back to the pit, or to a fault that comes from it, on every map', () => {
  let cracks = 0;
  for (const def of Object.values(MAPS)) {
    if (!faultsOn({ id: def.biome ?? 'desert' })) continue;
    const map = buildMap(def, 2);
    new Torn(map);
    for (const { at, faults } of brokenWells(map)) {
      const reached = faults.filter((f) => f.seed < CRAZE).flatMap((f) => f.pts);
      const left = faults.filter((f) => f.seed >= CRAZE);
      cracks += left.length;
      // (one may hang from another: until none is joined any more)
      for (let n = left.length; n; n--) {
        const k = left.findIndex(({ pts: [[x, z]] }) => Math.hypot(x - at[0], z - at[1]) < 1.1 || reached.some(([a, b]) => Math.hypot(a - x, b - z) < 0.02));
        if (k < 0) break;
        reached.push(...left.splice(k, 1)[0].pts);
      }
      expect(left.length, `${def.name} ${at}`).toBe(0);
    }
  }
  expect(cracks).toBeGreaterThan(1500);
});

it('gives the game the light and the faults its ground is drawn with, on a map drawn from a copy too', () => {
  const map = buildMap(MAPS['ile-des-jumeaux'], 2);
  setBiome(BIOMES.alien); // its chasms have a floor
  const drawn = landed(map);
  expect(drawn).not.toBe(map);
  expect(lightsOf(map)).toBe(lightsOf(drawn));
  expect(brokenWells(map)).toBe(brokenWells(drawn));
  expect(brokenOres(map)).toBe(brokenOres(drawn));
  expect(tornGround(map)).toBe(tornGround(drawn));
});
