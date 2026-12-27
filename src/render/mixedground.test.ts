import { expect, it } from 'vitest';
import { tileAt } from '../map';
import { buildMap, MAPS } from '../maps';
import { rampEnds } from './mixedground';

it('lets the ramps run on past their two ends alone, never beside them', () => {
  const map = buildMap(MAPS['les-ponts'], 2);
  const d = rampEnds(map).image.data as Uint8Array;
  const W = map.width * 2;
  let [ends, sides] = [0, 0];
  for (let y = 1; y < map.height - 1; y++) for (let x = 1; x < map.width - 1; x++) {
    if (!tileAt(map, x, y)?.ramp) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = tileAt(map, x + dx, y + dy);
      if (!next || next.ramp) continue;
      // The texel against the ramp's edge.
      const near = d[2 * ((2 * (y + dy) + (dy < 0 ? 1 : 0)) * W + 2 * (x + dx) + (dx < 0 ? 1 : 0))] / 255 * 4;
      if (near < 0.4) ends++;
      else { sides++; expect(near).toBeGreaterThanOrEqual(0.75); }
    }
  }
  expect(ends).toBeGreaterThan(20);
  expect(sides).toBeGreaterThan(20);
});
