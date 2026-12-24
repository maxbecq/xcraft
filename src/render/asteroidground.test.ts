import { expect, it } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { asteroidZones } from './asteroidground';

it('asteroids: the cliffs keep their own edge, and no crater lies under a base or over the void', () => {
  const map = buildMap(MAPS.asteroides, 2, 'asteroides');
  const { w, h, mask, craters, far } = asteroidZones(map);
  const per = w / map.width, W = map.width + 1;
  const used = [0, 0, 0, 0];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const texel = [0, 1, 2, 3].map((k) => mask[(j * w + i) * 4 + k]);
      texel.forEach((v, k) => v > 128 && used[k]++);
      const [x, z] = [Math.floor(i / per), Math.floor(j / per)];
      if (Math.max(far[z * W + x], far[z * W + x + 1], far[(z + 1) * W + x], far[(z + 1) * W + x + 1]) <= 1) expect(Math.max(...texel)).toBe(0);
    }
  for (const n of used) expect(n).toBeGreaterThan(500); // each ground is there somewhere
  expect(craters.length).toBeGreaterThan(20);
  for (const c of craters) {
    expect(far[Math.round(c.z) * W + Math.round(c.x)]).toBeGreaterThan(c.r);
    // (a wide one, off the ground a base is built on)
    for (const { hq } of map.sites!) expect(Math.hypot(hq[0] + 2.5 - c.x, hq[1] + 2.5 - c.z)).toBeGreaterThan(c.r >= 1.9 ? 8 : 3.5);
  }
  expect(asteroidZones(map).mask).toBe(mask); // worked out once per map
});
