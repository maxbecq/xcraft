import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { lowest } from './units';

describe('how low a Z gun may point (475)', () => {
  // an axle 0.5 over a flat deck that ends 0.4 ahead of it (z), its barrel 1 long
  const deck: number[] = [];
  for (let x = -1; x <= 1; x += 0.05) for (let z = -1; z <= 0.4; z += 0.05) deck.push(x, 0, z);
  const low = lowest(new Float64Array(deck), () => new Vector3(0, 0.5, 0), 0, 1, 0.05, 1.2);

  it('stops where its barrel would enter the hull, and points lower past its edge', () => {
    const [ahead, behind] = [low[0], low[low.length / 2]];
    expect(ahead).toBeLessThan(-0.75);
    expect(behind).toBeGreaterThan(-0.55);
    // the barrel's underside, all along it, stays over the deck behind
    for (let d = 0.05; d <= 1; d += 0.05) expect(0.5 + d * Math.tan(behind) - 0.05).toBeGreaterThan(-0.03);
  });

  it('goes as low as its fork lets it where nothing stands in its way, never up', () => {
    expect(lowest(new Float64Array(), () => new Vector3(), 0, 1, 0.05, 1.2).every((a) => a === -1.2)).toBe(true);
    expect(lowest(new Float64Array([0, 1, 0.5]), () => new Vector3(), 0, 1, 0.05, 1.2)[0]).toBe(0);
  });
});
