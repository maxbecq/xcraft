import { expect, it } from 'vitest';
import { heightAt } from '../map';
import { buildMap, MAPS } from '../maps';
import { FILM } from './creepanchor';
import { CREEP_MAT, layRibbons, MAT, matSheet } from './creepmat';

it('is off unless asked for', () => expect(CREEP_MAT).toBe(false));

it('its tracks run a pitch apart in ribbons, and no ribbon touches another, across the wrapping edges too', () => {
  const ribbons = layRibbons(), owner = new Map<number, number>();
  expect(ribbons.length).toBeGreaterThan(8);
  expect(ribbons.filter((r) => r.round).length).toBeGreaterThan(1);
  const wrap = (v: number) => ((Math.round(v) % MAT) + MAT) % MAT;
  ribbons.forEach(({ lines }, id) => {
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const l of lines)
      for (let i = 1; i < l.length; i++) {
        const [[ax, ay], [bx, by]] = [l[i - 1], l[i]], n = Math.ceil(Math.hypot(bx - ax, by - ay));
        for (let k = 0; k <= n; k++) {
          const c = wrap(ay + ((by - ay) * k) / n) * MAT + wrap(ax + ((bx - ax) * k) / n);
          expect(owner.get(c) ?? id).toBe(id);
          owner.set(c, id);
        }
      }
  });
});

it('every vertex lies at the ground’s height, down a ramp too, two zones in one sheet', () => {
  const map = buildMap(MAPS['carrefour-remastered']);
  const g = matSheet(map, [{ owner: 0, x: 25, z: 11, r: 10 }, { owner: 0, x: 36, z: 13, r: 5 }]);
  const p = g.getAttribute('position'), seen = new Set<string>(), heights = new Set<number>();
  for (let i = 0; i < p.count; i++) {
    expect(p.getY(i)).toBeCloseTo(heightAt(map, p.getX(i), p.getZ(i)) + FILM, 4);
    heights.add(Math.round(p.getY(i) * 10));
    seen.add(`${p.getX(i)},${p.getZ(i)}`);
  }
  expect(seen.size).toBe(p.count); // no place drawn twice
  expect(heights.size).toBeGreaterThan(8);
});
