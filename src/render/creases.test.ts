import { BoxGeometry, CylinderGeometry, EdgesGeometry, IcosahedronGeometry, TorusKnotGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, it } from 'vitest';
import { creases } from './creases';

it("gives three's EdgesGeometry's very lines, in its order", () => {
  const knot = new TorusKnotGeometry(1, 0.3, 120, 16);
  const shapes = [new BoxGeometry(1, 2, 3, 2, 2, 2), knot, knot.toNonIndexed(), new IcosahedronGeometry(1, 2), mergeGeometries([new CylinderGeometry(1, 1, 2, 12).toNonIndexed(), new BoxGeometry().toNonIndexed()])];
  let lines = 0;
  for (const g of shapes)
    for (const angle of [1, 40]) {
      const want = new EdgesGeometry(g, angle).getAttribute('position').array;
      const got = creases(g, angle).getAttribute('position').array;
      expect(Array.from(got)).toEqual(Array.from(want));
      lines += got.length;
    }
  expect(lines).toBeGreaterThan(1000);
});
