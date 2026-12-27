import { expect, it } from 'vitest';
import { tileAt } from '../map';
import { buildMap, MAPS } from '../maps';
import { rampFloorOf, rampSides } from './rampfloor';

it('gives a ramp floor to four planets alone, its picture there when it has one', () => {
  const pictures = Object.keys(import.meta.glob('/public/textures/rampe-*.webp'));
  for (const id of ['desert', 'violet', 'ville', 'villenuit', 'sanctuaire', 'bains', 'asteroides']) expect(rampFloorOf(id)).toBeUndefined();
  for (const id of ['lune', 'glace', 'volcan', 'alien']) expect(pictures.includes(`/public/textures/rampe-${id}.webp`)).toBe(!!rampFloorOf(id)!.size);
});

it('tells the ramps up to the top level, and their sides from their ends', () => {
  const map = buildMap(MAPS['le-col-remastered'], 2);
  const d = rampSides(map).image.data as Uint8Array;
  let [low, high, inside, open] = [0, 0, 0, 0];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    const t = tileAt(map, x, y)!;
    if (!t.ramp) continue;
    const i = 4 * ((4 * y + 1) * map.width * 4 + 4 * x + 1);
    expect(d[i + 2]).toBe(t.level >= 1 ? 255 : 0);
    if (t.level >= 1) high++; else low++;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tileAt(map, x + dx, y + dy)?.ramp)) { inside++; if (!d[i]) open++; }
  }
  expect(Math.min(low, high)).toBeGreaterThan(10);
  expect(open).toBeGreaterThan(inside / 3); // the way itself, clear of its sides
});
