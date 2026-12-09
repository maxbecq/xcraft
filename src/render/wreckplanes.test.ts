import { describe, expect, it } from 'vitest';
import { Plane, Vector3 } from 'three';
import { wreckPlanes } from './units';

// What three.js does with clipping planes: union, a point is cut when any plane has it behind; intersection, only when
// every plane has it behind.
const cut = (planes: Plane[], intersection: boolean, p: Vector3) => (intersection ? planes.every((q) => q.distanceToPoint(p) < 0) : planes.some((q) => q.distanceToPoint(p) < 0));

describe('cut copies of a damaged or destroyed building', () => {
  const planes = [new Plane(new Vector3(1, 0, 0), 0), new Plane(new Vector3(0, 0, 1), -1)];
  const points = [new Vector3(2, 0, 2), new Vector3(-2, 5, 2), new Vector3(2, -3, -2), new Vector3(-2, 40, -2)];

  it('always carry five planes, so one program per material whatever the cut', () => {
    expect(wreckPlanes(planes, false)).toHaveLength(5);
    expect(wreckPlanes([...planes, ...planes, planes[0]], true)).toHaveLength(5);
  });

  it('cut exactly what their own planes cut', () => {
    for (const intersection of [false, true])
      for (const p of points) expect(cut(wreckPlanes(planes, intersection), intersection, p)).toBe(cut(planes, intersection, p));
  });
});
