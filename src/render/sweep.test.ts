import { describe, expect, it } from 'vitest';
import { sweepAngle } from './units';

describe('the Belluaire sweep (404)', () => {
  it('goes straight ahead at the blow, from one side to the other, and back to guard between blows', () => {
    expect(sweepAngle(0)).toBeCloseTo(0);
    expect(sweepAngle(0.5)).toBeCloseTo(0);
    expect(sweepAngle(0.95)).toBeLessThan(-0.1); // drawn out to one side before the blow
    expect(sweepAngle(0.05)).toBeGreaterThan(0.1); // swept to the other after it
    for (let p = 0; p < 1; p += 0.01) expect(Math.abs(sweepAngle(p + 0.01) - sweepAngle(p)), `p ${p.toFixed(2)}`).toBeLessThan(0.6);
  });
});
