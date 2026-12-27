import { describe, expect, it } from 'vitest';
import { layStands } from './creepanchor';

describe("a building's rim on the creep", () => {
  const w = 10, px = new Uint8Array(w * w * 4);
  layStands([{ x: 4.5, y: 4.5, w: 3, d: 3 }], px, w, w); // tiles 3 to 5
  const at = (x: number, y: number) => [...px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
  // how far a point stands from the walls' near corner, as the shader reads it
  const off = (x: number, y: number) => { const t = at(Math.floor(x), Math.floor(y)); return [(x % 1) + 1 - t[0] / 32, (y % 1) + 1 - t[1] / 32]; };

  it('is laid from its south-east corner, the same from any tile that reads it', () => {
    for (const [x, y] of [[5.5, 5.5], [6.2, 4.5], [4.5, 6.2], [6.1, 6.1]]) {
      const [a, b] = off(x, y);
      expect(a).toBeCloseTo(x - (6 - 0.21), 1);
      expect(b).toBeCloseTo(y - (6 - 0.21), 1);
    }
  });

  it('is on its two near faces only, its shadow a little further', () => {
    expect(at(2, 4)).toEqual([0, 0, 0, 0]);
    expect(at(4, 2)).toEqual([0, 0, 0, 0]);
    expect(at(7, 4)).toEqual([0, 0, 128, 0]);
    expect(at(9, 4)).toEqual([0, 0, 0, 0]);
  });

  it("carries how much a plinth's corner is cut", () => {
    const cut = new Uint8Array(w * w * 4);
    layStands([{ x: 4.5, y: 4.5, w: 3, d: 3, inset: 0, cut: 0.5 }], cut, w, w);
    expect(cut[(5 * w + 5) * 4 + 2] / 32 - 4).toBe(0.5);
    expect(at(5, 5)[2] / 32 - 4).toBe(0);
  });
});
