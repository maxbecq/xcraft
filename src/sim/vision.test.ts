import { expect, it } from 'vitest';
import { MAPS, buildMap } from '../maps';
import { Grid } from './grid';
import { Vision } from './vision';

it('reveals the same tiles row by row as tile by tile, cliffs and map edges included', () => {
  for (const def of Object.values(MAPS)) {
    const g = new Grid(buildMap(def));
    const [a, b] = [new Vision(g), new Vision(g)];
    const any = (b as unknown as { revealAny: (cx: number, cy: number, r: number, high: boolean) => void }).revealAny.bind(b);
    let seed = 5;
    const rand = (n: number) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
    for (let k = 0; k < 400; k++) {
      const [cx, cy, r, high] = [rand(g.width + 8) - 4, rand(g.height + 8) - 4, rand(14), rand(4) === 0];
      a.reveal(cx, cy, r, high);
      any(cx, cy, r, high);
      if (k % 50 === 49) {
        expect(a.tiles).toEqual(b.tiles);
        a.begin();
        b.begin();
      }
    }
    expect(a.tiles).toEqual(b.tiles);
  }
});

it('shows units on a ramp to the ground below it, all but those at its very top (Adrien 13/12, point 359)', () => {
  let checked = 0;
  for (const def of Object.values(MAPS)) {
    const map = buildMap(def);
    const g = new Grid(map);
    const W = map.width;
    for (let i = 0; i < W * map.height; i++) {
      // a ramp's foot tile (its last step), with the flat ground it leads down to just past it
      const d = map.ramp[i];
      if (!d || map.rampStep[i] !== 3) continue;
      const [dx, dy] = d === 'N' ? [0, 1] : d === 'S' ? [0, -1] : d === 'E' ? [-1, 0] : [1, 0];
      const [x, y] = [i % W, Math.floor(i / W)];
      const [bx, by] = [x + dx, y + dy];
      if (!g.inside(bx, by) || map.ramp[by * W + bx] || map.level[by * W + bx] !== map.level[i]) continue;
      const v = new Vision(g);
      v.reveal(bx, by, 9);
      // up the ramp, step 3 to 0, against the way down: seen, seen, seen, not the top one
      const seen = [3, 2, 1, 0].map((k) => v.visible(x - dx * (3 - k), y - dy * (3 - k)));
      const steps = [3, 2, 1, 0].map((k) => map.rampStep[(y - dy * (3 - k)) * W + x - dx * (3 - k)]);
      if (steps.join() !== '3,2,1,0') continue;
      expect(seen).toEqual([true, true, true, false]);
      // and from the air, or the level above, all of it
      const up = new Vision(g);
      up.reveal(bx, by, 9, true);
      expect([3, 2, 1, 0].map((k) => up.visible(x - dx * (3 - k), y - dy * (3 - k)))).toEqual([true, true, true, true]);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(20);
});
