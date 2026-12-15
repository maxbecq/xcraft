import { describe, expect, it, vi } from 'vitest';
import { DEFS, type BuildingDef } from '../data';
import { type Dir, type GameMap, rotateFootprint } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * Point 141, what was left of the 122a reviews (29/11), from the four quarter turns: a tile (x, y) goes to
 * (n - 1 - y, x), a point (x, y) to (S - y, x).
 */
const turnPoint = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number, n: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x];
  return [x, y];
};
const flat = (n: number): GameMap => ({ width: n, height: n, level: new Uint8Array(n * n), ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) });

describe('point 141', () => {
  // Revue 122a-5 point 4: the second Serf stood 11 steps against the Forge's corner and planned again. Since the slide
  // along a building's wall (29/11): one search, no step refused.
  it('two Serfs grouped by a Forge\'s corner: one search, none held, the same from the four turns', () => {
    const runs = [0, 1, 2, 3].map((q) => {
      const n = 36;
      const w = new World(flat(n), 2);
      const [tx, ty] = rotateFootprint(n, 14, 11, (DEFS.forge as BuildingDef).size, q);
      w.spawn('forge', 1, tx * FP, ty * FP);
      const u = [[15, 11], [14.5, 9]].map(([x, y]) => w.spawn('serf', 0, ...turnPoint(Math.round(x * FP), Math.round(y * FP), q, n)));
      const find = vi.spyOn(w.grid, 'findPathFrom' as 'findPath');
      const [gx, gy] = turnPoint(15 * FP, 29 * FP, q, n);
      w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x: gx, y: gy }]);
      const done = [-1, -1];
      let held = 0;
      while (w.tick < 400 && done.includes(-1)) {
        w.step([]);
        u.forEach((e, k) => {
          if (done[k] < 0 && !e.order) done[k] = w.tick;
          held = Math.max(held, e.blockedTicks);
        });
      }
      return { done, held, finds: find.mock.calls.length, ends: u.map((e) => turnPoint(e.x, e.y, (4 - q) % 4, 36)) };
    });
    expect(runs[0].done.every((t) => t > 0)).toBe(true);
    expect(runs[0].finds).toBe(1);
    expect(runs[0].held).toBe(0);
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });

  // Revue 122a-6 point 2: a Serf on the inner corner of a block of four tiles came out by a side that turned with the
  // map. That scene stood at the map's very middle, where every tie is a tie (evict goes by the owner's start then, and
  // it had none). Off the middle, under ore or a building, it comes out alike.
  it.each(['minerai', 'tourelle'])('a Serf on the inner corner of a 2×2 block of %s comes out alike from the four turns', (what) => {
    for (const goal of [null, [20, 4], [4, 20], [20, 20]] as const) {
      const ends = [0, 1, 2, 3].map((q) => {
        const n = 24;
        const w = new World(flat(n), 2);
        const u = w.spawn('serf', 0, ...turnPoint(8 * FP, 8 * FP, q, n));
        if (what === 'minerai')
          for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8]]) {
            const [a, b] = turnTile(x, y, q, n);
            w.spawn('minerai', -1, a * FP + FP / 2, b * FP + FP / 2);
          }
        else {
          const [tx, ty] = rotateFootprint(n, 8, 8, (DEFS[what] as BuildingDef).size, q);
          w.spawn(what, 1, tx * FP, ty * FP);
        }
        if (goal) {
          const [gx, gy] = turnPoint(goal[0] * FP, goal[1] * FP, q, n);
          w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
        }
        for (let t = 0; t < 20; t++) w.step([]);
        return turnPoint(u.x, u.y, (4 - q) % 4, n);
      });
      for (const e of ends.slice(1)) expect(e, `goal ${goal}`).toEqual(ends[0]);
    }
  });
});
