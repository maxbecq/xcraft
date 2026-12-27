import { expect, it, vi } from 'vitest';
import { createMatch } from '../sim/setup';
import { FP } from '../sim/fixed';
import { ambientEffects } from './ambient';
import { singe } from './effects';

it("a damaged Humains building's fires stand 50 to 70 % as high as its middle one's, which burns from where its bar turns red", () => {
  expect(singe(0.51)).toBe(0);
  expect(singe(0.5)).toBeCloseTo(0.65);
  expect(singe(0.3)).toBeCloseTo(0.7);
  expect(singe(0.29)).toBe(1);
});

it('the old fire never burns on a Humains building, still on the others between a quarter and half their hp', () => {
  const w = createMatch(['humains', 'z']);
  w.entities.clear();
  for (const [type, x] of [['caserne', 10], ['grenier', 16], ['tour', 22], ['pod', 30]] as const) {
    const b = w.spawn(type, 0, x * FP, 20 * FP);
    b.hp = Math.round(b.maxHp * 0.4);
  }
  const burn = vi.fn();
  ambientEffects(w, {} as never, new Proxy({}, { get: (_, k) => (k === 'burn' ? burn : () => {}) }) as never, () => true, 1 / 60, () => false);
  expect(burn).toHaveBeenCalledTimes(1);
});
