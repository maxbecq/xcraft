import { Color, Texture, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { LEVEL_HEIGHT, tileAt } from '../map';
import { buildMap, MAPS } from '../maps';
import { tornAt, Torn, type Vert } from './volcan-holes';

it("tears the ground open round the volcano's resources, whole again up to the tiles left alone", () => {
  const map = buildMap(MAPS['le-col-remastered'], 2);
  const torn = new Torn(map);
  const [W, H] = [map.width, map.height];
  expect(map.fields!.filter(([x, z, s]) => torn.holed(x + s / 2, z + s / 2)).length).toBeGreaterThan(map.fields!.length * 0.8);
  const draw = (...areas: number[][]) => {
    let [area, plates] = [0, 0];
    for (const a of areas) torn.draw(a, { hidden: () => {}, tri: (p) => {
      const s = Math.abs((p[1].x - p[0].x) * (p[2].z - p[0].z) - (p[1].z - p[0].z) * (p[2].x - p[0].x)) / 2;
      expect(Number.isFinite(s + p[0].y + p[1].y + p[2].y)).toBe(true);
      area += s; plates++;
    } }, (x, z) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, k]): Vert => [new Vector3(x + i, tileAt(map, x, z)!.level * LEVEL_HEIGHT, z + k), new Color(1, 1, 1), 0]), new Texture(), false);
    return [area, plates];
  };
  const [area] = draw([0, 0, W, H]);
  const open = Array.from({ length: W * H }, (_, k): [number, number] => [k % W, (k / W) | 0]).filter(([x, z]) => torn.has(x, z));
  // Outside the wounds nothing is missing nor drawn twice: at least the whole ground's share, never more than the tiles.
  const whole = open.reduce((n, [x, z]) => n + Array.from({ length: 25 }, (_, i) => tornAt(map.fields!, x + 0.1 + 0.2 * (i % 5), z + 0.1 + 0.2 * ((i / 5) | 0))[0]).filter((t) => t > 1.3).length / 25, 0);
  expect(area).toBeLessThan(open.length);
  expect(area).toBeGreaterThan(whole);
  // The editor draws the map in pieces: the same ground.
  expect(draw([0, 0, W, 32], [0, 32, W, H])[0]).toBeCloseTo(area, 3);
});
