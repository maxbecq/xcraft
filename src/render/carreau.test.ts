import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { carreau } from './carreau';

it('the Plésiosaure’s bolt: as long as before, low in its rail, closed and facing out', () => {
  const g = carreau().geometry;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  expect([b.min.z, b.max.z].map((x) => +x.toFixed(3))).toEqual([-0.425, 0.6]);
  expect(b.max.y).toBeLessThan(0.05);
  // signed volume: positive when every face looks outward
  const p = g.attributes.position, v = (i: number) => new Vector3().fromBufferAttribute(p, i);
  let vol = 0;
  for (let i = 0; i < p.count; i += 3) vol += v(i).dot(v(i + 1).cross(v(i + 2))) / 6;
  expect(vol).toBeGreaterThan(0.001);
});
