import { Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { View } from './views';
import { rollTo } from './units';

it('rolls a Drone to the centre of its site at its own speed, never sideways', () => {
  const v = { type: 'drone', root: new Object3D(), model: new Object3D(), heading: 2 } as unknown as View;
  const to = new Vector3(2, 0, 0.5);
  let frames = 0;
  while (!rollTo(v, to, 0, 1 / 30)) {
    expect(Math.abs(Math.atan2(to.x, to.z) - v.heading)).toBeLessThan(Math.PI / 2);
    expect(++frames).toBeLessThan(90);
  }
  expect(v.root.position.distanceTo(to)).toBeLessThan(0.1);
  expect(frames).toBeGreaterThan(15);
});
