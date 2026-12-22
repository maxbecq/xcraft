import { expect, it } from 'vitest';
import { strideApart, type InsectLeg } from './gait';

/** A leg whose foot rests at z, stepping round it, `deep` long either way. */
const leg = (pair: number, side: number, z: number, deep = 0.2) =>
  ({ pair, side, ik: { home: { z }, root: { z: 0 }, gather: 0, deep } }) as unknown as InsectLeg;

it('caps the stride at what keeps two neighbouring feet apart, the closest pair deciding', () => {
  const legs = [leg(0, 1, 2), leg(1, 1, 1), leg(2, 1, 0.1), leg(0, -1, 2), leg(1, -1, 1), leg(2, -1, 0)];
  // One foot half a stride back, its neighbour half a stride ahead: 0.9 between their spots, 0.2 of each foot.
  expect(strideApart(legs)).toBeCloseTo(0.5);
});

it('never stops a walker whose feet already overlap at rest', () => {
  expect(strideApart([leg(0, 1, 0.1), leg(1, 1, 0)])).toBeGreaterThan(0);
});
