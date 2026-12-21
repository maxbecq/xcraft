import { describe, expect, it } from 'vitest';
import { networkKey, offAxis } from './power';

describe('creep trace angles', () => {
  it('measures how far a texture direction runs from the screen axes', () => {
    expect(offAxis(Math.PI / 4)).toBeCloseTo(0); // canvas (1, 1): straight up the screen
    expect(offAxis(-Math.PI / 4)).toBeCloseTo(0); // canvas (1, -1): straight across
    expect(offAxis(0)).toBeCloseTo(29.9, 0); // the texture's own axes land on screen diagonals
    expect(offAxis(Math.PI / 2)).toBeCloseTo(29.9, 0);
    expect(offAxis((27 * Math.PI) / 180)).toBeGreaterThan(22); // the jog direction of the routing
  });
});

describe('the network drawn anew', () => {
  it('when a Pod, fed, turns into a Pod supérieur, a node, under the same id (Adrien 21/12, Q48)', () => {
    const [intelligence, pod, tower] = [{ id: 1 }, { id: 7 }, { id: 9 }];
    expect(networkKey([intelligence, pod], [tower])).not.toBe(networkKey([intelligence], [pod, tower]));
    expect(networkKey([intelligence], [pod, tower])).toBe(networkKey([intelligence], [pod, tower]));
  });
});
