import { describe, expect, it } from 'vitest';
import { SphereGeometry } from 'three';
import { at, inset, shortNormals } from './bains';

describe('bains', () => {
  it('shrinks a basin by the same depth on every side, whichever way it winds, and drops it once it vanishes', () => {
    const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    for (const p of [sq, [...sq].reverse()]) {
      const r = inset(p, 1)!;
      expect(Math.min(...r.map((q) => q[0]))).toBeCloseTo(1);
      expect(Math.max(...r.map((q) => q[1]))).toBeCloseTo(9);
      expect(inset(p, 6)).toBeNull();
    }
  });

  it('puts the mockup middle on the map middle, and a pixel seen higher at a height further toward the view', () => {
    const [x, z] = at(836, 470.5, 0);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(0);
    const [hx, hz] = at(836, 470.5, 4);
    expect(hx).toBeGreaterThan(0);
    expect(hz).toBeCloseTo(hx);
  });

  it('keeps its normals on 16 bits, as they were', () => {
    const n = new SphereGeometry(1, 24, 16).getAttribute('normal');
    const short = shortNormals(new SphereGeometry(1, 24, 16)).getAttribute('normal');
    expect([short.array.BYTES_PER_ELEMENT * short.itemSize, short.count]).toEqual([8, n.count]);
    for (let i = 0; i < n.count; i++) for (let c = 0; c < 3; c++) expect(short.getComponent(i, c)).toBeCloseTo(n.getComponent(i, c), 4);
  });
});
