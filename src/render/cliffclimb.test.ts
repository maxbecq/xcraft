import { expect, it } from 'vitest';
import { climbCliff, HULLS, newClimb } from './cliffclimb';

/** Walks a socle's hull over a cliff `high` at x = 0, from `from` to `to`; the worst of what it did. */
function cross(high: number, from: number, to: number, hull = HULLS.hexapode) {
  const at = (x: number) => (x < 0 ? 0 : high);
  const c = newClimb(hull);
  const [dt, way] = [1 / 60, Math.sign(to - from)];
  let [y, deep, jump, up, down] = [at(from), 0, 0, 0, 0];
  for (let x = from; (to - x) * way > 0; x += 3.2 * dt * way) {
    const y0 = y;
    y = climbCliff(c, x, 0, [to, 0], 1, true, y + (at(x) - y) * Math.min(1, dt * 8), dt, at);
    jump = Math.max(jump, Math.abs(y - y0));
    [up, down] = [Math.max(up, c.tilt), Math.min(down, c.tilt)];
    for (let k = -10; k <= 10; k++) {
      const [u, v] = [(k / 10) * (hull.half - 0.05), 0.35]; // the hull's underside, above its feet
      const px = x + c.dx + way * (u * Math.cos(c.tilt) - v * Math.sin(c.tilt));
      deep = Math.max(deep, at(px) - (y + u * Math.sin(c.tilt) + v * Math.cos(c.tilt)));
    }
  }
  return { deep, jump, up, down, y, tilt: c.tilt };
}

it.each([[1.25, 1], [2.5, 2]])('a cliff %d high (%d levels): reared up, its hull never in the wall, level again on top', (high) => {
  const r = cross(high, -6, 6);
  expect(r.deep).toBeLessThanOrEqual(0.02);
  expect(r.up).toBeGreaterThan(0.6);
  expect(r.jump).toBeLessThan(0.25);
  expect(r.y).toBeCloseTo(high, 1);
  expect(Math.abs(r.tilt)).toBeLessThan(0.02);
});

it.each([1.25, 2.5])('and nose down on the way down a cliff %d high', (high) => {
  const r = cross(high, 6, -6);
  expect(r.deep).toBeLessThanOrEqual(0.02);
  expect(r.down).toBeLessThan(-0.6);
  expect(r.y).toBeCloseTo(0, 1);
});

it('walks a ramp and flat ground as before', () => {
  const c = newClimb(HULLS.hexapode);
  for (let x = 0; x < 5; x += 0.05) expect(climbCliff(c, x, 0, [9, 0], 1, true, x * 0.6, 1 / 60, (a) => a * 0.6)).toBe(x * 0.6);
  expect(c.tilt).toBe(0);
});

it.each(Object.entries(HULLS).flatMap(([name, hull]) => [1.25, 2.5].map((high) => [name, high, hull] as const)))('the %s, its hull never in a wall %d high, up or down', (_, high, hull) => {
  const [up, down] = [cross(high, -6, 6, hull), cross(high, 6, -6, hull)];
  expect(Math.max(up.deep, down.deep)).toBeLessThanOrEqual(0.02);
  expect(up.up).toBeGreaterThan(0.5);
  expect(down.down).toBeLessThan(-0.5);
});
