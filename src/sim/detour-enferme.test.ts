import { expect, it } from 'vitest';
import type { Dir, GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/** A walker sent into a walled square whose way in (x 32) a foe stands in; `open`, another way in at the far side. */
const N = 64;
function scene(open: boolean) {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  const w = new World(map, 2);
  const e = w.spawn('legionnaire', 0, 32.5 * FP, 30.5 * FP);
  const foe = w.spawn('creature', 1, 32.5 * FP, 23.5 * FP);
  for (let k = -3; k <= 3; k++)
    for (const [x, y] of [[32 + k, 17], [32 + k, 23], [29, 20 + k], [35, 20 + k]])
      if (!(x === 32 && (y === 23 || (open && y === 17)))) w.grid.blocked[y * N + x] = 1;
  w.grid.changes++;
  const goal = { x: 32.5 * FP, y: 20.5 * FP };
  w.plan(e, goal.x, goal.y);
  const [path, nodes, searches] = [e.path, w.grid.nodes, w.grid.searches];
  const blocked = w.grid.blocked.slice();
  const found = w.detour(e, foe);
  expect(w.grid.blocked).toEqual(blocked);
  return { found, same: e.path === path, goal, path: e.path, nodes: w.grid.nodes - nodes, searches: w.grid.searches - searches };
}

it('a goal the bodies shut in: no way round, the old one kept, without a search over the whole map', () => {
  const r = scene(false);
  expect(r.found).toBe(false);
  expect(r.same).toBe(true);
  expect(r.nodes).toBe(0);
  // Counted as a search all the same, for the tick's count of them (planIn).
  expect(r.searches).toBe(1);
});

it('a goal with another way in: the way round found as before', () => {
  const r = scene(true);
  expect(r.found).toBe(true);
  expect(r.same).toBe(false);
  expect(r.path.slice(-2)).toEqual([r.goal.x, r.goal.y]);
  expect(r.nodes).toBeGreaterThan(0);
});
