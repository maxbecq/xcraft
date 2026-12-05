import { describe, expect, it } from 'vitest';
import { WARP_FORM_S, WARP_S, WARP_SPARK_S, warpEdge, warpGold } from './warpin';

describe('a Dieux unit coming in (warpin)', () => {
  it('shows nothing of its body while the spark hangs, then forms it from its chest out, whole at the end', () => {
    expect(warpEdge(0, 2)).toBeLessThan(0);
    expect(warpEdge(WARP_SPARK_S, 2)).toBeLessThan(0);
    let last = -Infinity;
    for (let t = WARP_SPARK_S; t <= WARP_SPARK_S + WARP_FORM_S; t += 0.02) {
      expect(warpEdge(t, 2)).toBeGreaterThanOrEqual(last);
      last = warpEdge(t, 2);
    }
    // Past its reach and the ragged front's 0.3: nothing left out when its own materials come back.
    expect(warpEdge(WARP_SPARK_S + WARP_FORM_S, 2)).toBeGreaterThan(2.3);
  });

  it('is all gold while it forms, back to its colours at the end', () => {
    expect(warpGold(0)).toBe(1);
    expect(warpGold(WARP_SPARK_S + WARP_FORM_S)).toBe(1);
    expect(warpGold(WARP_S)).toBeCloseTo(0);
    expect(WARP_S).toBeLessThan(1.5);
  });
});
