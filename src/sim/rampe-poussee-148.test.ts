import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * Point 148 (nuit du 01/12): a walker pushed past a ramp's waypoint slid along the cliff beside it. Not seen on
 * 0.9.277 (400 pushes by ramps on Origine, Les Ponts, Le Col and L'Anneau: none walked more than planned afresh from
 * where it was pushed). Kept as a guard: a ramp up north over x 47..49, rows 21..24, the plateau above row 21, from the
 * four quarter turns.
 */
const N = 64;
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const tile = (x: number, y: number, q: number): number => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return y * N + x;
};
function scene(q: number, push: [number, number] | null, fresh: boolean) {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  for (let y = 0; y < 21; y++) for (let x = 0; x < N; x++) map.level[tile(x, y, q)] = 1;
  for (let y = 21; y < 25; y++)
    for (let x = 47; x < 50; x++) {
      map.ramp[tile(x, y, q)] = (['N', 'E', 'S', 'W'] as Dir[])[q];
      map.rampStep[tile(x, y, q)] = y - 21;
    }
  const w = new World(map, 2);
  const u = w.spawn('serf', 0, ...turn(30 * FP, 12 * FP, q));
  const [gx, gy] = turn(48.5 * FP, 34 * FP, q);
  w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
  // Down the plateau to the ramp's top, then pushed aside.
  for (let t = 0; t < 400 && turn(u.x, u.y, (4 - q) % 4)[1] < 19.4 * FP; t++) w.step([]);
  if (push) [u.x, u.y] = turn(Math.round(push[0] * FP), Math.round(push[1] * FP), q);
  if (fresh) w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
  let [t, walked, lx, ly] = [0, 0, u.x, u.y];
  for (; t < 600 && u.order; t++) {
    w.step([]);
    walked += Math.hypot(u.x - lx, u.y - ly);
    [lx, ly] = [u.x, u.y];
  }
  return { t, walked: Math.round(walked), end: turn(u.x, u.y, (4 - q) % 4) };
}

describe('a walker pushed aside at a ramp (point 148)', () => {
  it.each([
    [45.5, 20.5],
    [51.5, 20.5],
    [43, 20.6],
    [45.5, 22.5],
    [51.5, 22.5],
  ] as [number, number][])('from %f,%f walks no more than planned afresh, the same from the four turns', (x, y) => {
    const runs = [0, 1, 2, 3].map((q) => scene(q, [x, y], false));
    expect(runs[0].t).toBeLessThan(600);
    [0, 1, 2, 3].forEach((q) => expect(runs[q].walked).toBeLessThanOrEqual(scene(q, [x, y], true).walked + FP));
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });
});
