import { describe, expect, it } from 'vitest';
import { FP } from './fixed';
import { createMatch } from './setup';

/**
 * Point 346: a Mur d'énergie stops a shot by an exact test, in integers: a shot cutting a wall tile's corner or running
 * along its edge stops, and the answer is the same with the map turned a quarter round, any number of times, or mirrored.
 */
describe("Mur d'énergie: the shot's line, exact", () => {
  const w = createMatch(['isdaris', 'humains']);
  const N = w.grid.width;
  const S = N * FP;
  const at = (walls: [number, number][]) => {
    w.walls = [{ owner: 0, tiles: walls.map(([x, y]) => y * N + x), left: 100 }];
    return w;
  };
  const tile = (x: number, y: number): [number, number] => [x, y];

  it('stops a shot cutting a corner by a tenth of a tile, or touching it, and lets one by a tenth off', () => {
    const t = at([tile(20, 20)]);
    // The line x + y = 40.1 tiles crosses the tile's corner (20, 20); x + y = 40 touches it; x + y = 39.9 misses it.
    for (const [c, stopped] of [[0.1, true], [0, true], [-0.1, false]] as const) {
      const k = Math.round((40 + c) * FP);
      expect(!!t.walled(16 * FP, k - 16 * FP, k - 16 * FP, 16 * FP)).toBe(stopped);
    }
    // Along the tile's edge: stopped; a 1/1024 off it: by.
    expect(t.walled(18 * FP, 20 * FP, 23 * FP, 20 * FP)).toBeDefined();
    expect(t.walled(18 * FP, 20 * FP - 1, 23 * FP, 20 * FP - 1)).toBeUndefined();
    // Ends on the tile's edge, from outside: a shot at a unit standing on it is not stopped, nor one from it.
    expect(t.walled(18 * FP, 20 * FP + 512, 20 * FP, 20 * FP + 512)).toBeUndefined();
    expect(t.walled(20 * FP, 20 * FP + 512, 18 * FP, 20 * FP + 512)).toBeUndefined();
    // Where it meets the wall: its near edge.
    expect(t.walled(18 * FP, 20 * FP + 512, 23 * FP, 20 * FP + 512)).toEqual({ x: 20 * FP, y: 20 * FP + 512 });
  });

  it('gives the same answer turned a quarter round and mirrored, for a thousand random shots by diagonal walls', () => {
    let seed = 12345;
    const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
    const turn = (x: number, y: number): [number, number] => [S - y, x];
    const turnTile = ([x, y]: [number, number]): [number, number] => [N - 1 - y, x];
    const mirror = (x: number, y: number): [number, number] => [S - x, y];
    const mirrorTile = ([x, y]: [number, number]): [number, number] => [N - 1 - x, y];
    let stopped = 0;
    for (let k = 0; k < 1000; k++) {
      // A wall of five tiles on a diagonal (corners only between them), round the middle of the map.
      const [cx, cy, s] = [N / 2 - 4 + rnd(8), N / 2 - 4 + rnd(8), rnd(2) ? 1 : -1];
      const tiles = [-2, -1, 0, 1, 2].map((i) => tile(cx + i, cy + s * i));
      // Shots from tile centres, tile corners and anywhere.
      const pick = () => {
        const kind = rnd(3);
        const [x, y] = [(cx - 6 + rnd(13)) * FP, (cy - 6 + rnd(13)) * FP];
        return kind === 0 ? [x + FP / 2, y + FP / 2] : kind === 1 ? [x, y] : [x + rnd(FP), y + rnd(FP)];
      };
      const [a, b] = [pick(), pick()];
      const base = !!at(tiles).walled(a[0], a[1], b[0], b[1]);
      stopped += +base;
      let [p, q, ts] = [a as [number, number], b as [number, number], tiles];
      for (let r = 1; r < 4; r++) {
        [p, q, ts] = [turn(...p), turn(...q), ts.map(turnTile)];
        expect(!!at(ts).walled(p[0], p[1], q[0], q[1])).toBe(base);
      }
      const [mp, mq] = [mirror(a[0], a[1]), mirror(b[0], b[1])];
      expect(!!at(tiles.map(mirrorTile)).walled(mp[0], mp[1], mq[0], mq[1])).toBe(base);
      // Either way along the shot: the same.
      expect(!!at(tiles).walled(b[0], b[1], a[0], a[1])).toBe(base);
    }
    // Enough of both cases to mean something.
    expect(stopped).toBeGreaterThan(100);
    expect(stopped).toBeLessThan(900);
  });

  it('a shot between two tiles of a diagonal wall, through their shared corner, stops', () => {
    const t = at([tile(20, 21), tile(21, 20)]);
    expect(t.walled(20 * FP + 512, 20 * FP + 512, 21 * FP + 512, 21 * FP + 512)).toBeDefined();
  });
});
