import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { rockGeometry } from './effects';

describe('rockGeometry', () => {
  it('is a lumpy block, not a ball, and stays closed (the user 08/12)', () => {
    const p = rockGeometry().attributes.position;
    const v = new Vector3();
    const r = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).length());
    expect(Math.max(...r) / Math.min(...r)).toBeGreaterThan(1.4);
    // each of the icosahedron's 42 corners moved the same on every face sharing it: no cracks
    const corners = new Set(Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).toArray().map((c) => c.toFixed(4)).join()));
    expect(corners.size).toBe(42);
  });
});
