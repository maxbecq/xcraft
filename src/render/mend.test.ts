import { expect, it } from 'vitest';
import { DEFS } from '../data';
import { FP } from '../sim/fixed';
import { mendPoint, mendRate } from './ambient';

it('a mender touches the near side of what it mends, and nothing out of reach', () => {
  const worker = { x: 10 * FP, y: 10 * FP, radius: 0.4 * FP };
  const unit = (x: number) => ({ x: x * FP, y: 10 * FP, radius: FP, tx: 0, ty: 0, def: DEFS.legionnaire });
  expect(mendPoint(worker, unit(12))!.x).toBeCloseTo(11);
  expect(mendPoint(worker, unit(20))).toBeUndefined();
  const site = (tx: number) => ({ x: (tx + 1.5) * FP, y: 10.5 * FP, radius: 1.5 * FP, tx, ty: 9, def: DEFS.caserne });
  expect(mendPoint(worker, site(11))).toMatchObject({ x: 11, z: 10 });
  expect(mendPoint(worker, site(14))).toBeUndefined();
});

it('twenty menders give off no more sparks than six', () => {
  expect(mendRate(1)).toBe(60);
  expect(20 * mendRate(20)).toBeCloseTo(6 * mendRate(6));
});
