import { expect, it } from 'vitest';
import { FOOT_REACH, footShade } from './sites';

it("a base's foot shadow lies along the two faces the player sees alone, light past its rim, gone at their far ends", () => {
  const w = 3.9;
  expect(footShade(0.2, -w / 2, w)).toBeCloseTo(footShade(-w / 2, 0.2, w)); // both faces alike
  expect(footShade(0.1, -w / 2, w)).toBeGreaterThan(0.15);
  expect(footShade(0.1, -w / 2, w)).toBeLessThan(0.25);
  expect(footShade(0, -w / 2, w)).toBeGreaterThan(0.5); // the rim
  expect(footShade(FOOT_REACH, -w / 2, w)).toBe(0);
  expect(footShade(0.1, -w, w)).toBe(0); // the far end of a face
  expect(footShade(-w - 0.1, -w / 2, w)).toBe(0); // the faces turned away
});
