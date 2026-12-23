import { expect, it } from 'vitest';
import { Scene } from 'three';
import { SkyBeam, skyPool, skyShaft } from './skybeam';

it('an Obélisque’s shaft comes down from the sky to its site, stands, and is gone once built (Adrien 22/12, backlog 547)', () => {
  const scene = new Scene();
  const beam = new SkyBeam(scene, 3, 1, 5, skyShaft(), skyPool());
  const [shaft] = scene.children;
  beam.step(0.1);
  expect(shaft.position.y).toBeGreaterThan(20);
  for (let i = 0; i < 20; i++) beam.step(0.05);
  expect(shaft.position.toArray()).toEqual([3, 1, 5]);
  beam.live = false;
  let frames = 0;
  while (beam.step(0.05)) frames++;
  expect(frames).toBeGreaterThan(5);
  expect(scene.children).toHaveLength(0);
});
