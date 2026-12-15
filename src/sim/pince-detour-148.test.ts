import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * Point 148: a Serf sent across a tile two plateaux touch diagonally (pinched), from one half to the other, took the
 * goal's tile for reached and gave up a tile short at once (tick 10), though a long way round leads there. From the
 * four quarter turns: a tile (x, y) goes to (n - 1 - y, x), a point (x, y) to (S - y, x).
 */
const n = 32;
const turnPoint = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x];
  return [x, y];
};
function scene(q: number, walls: [number, number, number][], from: [number, number], to: [number, number]) {
  const level = new Uint8Array(n * n);
  for (const [x, y0, y1] of walls)
    for (let y = y0; y <= y1; y++) {
      const [tx, ty] = turnTile(x, y, q);
      level[ty * n + tx] = 1;
    }
  const map: GameMap = { width: n, height: n, level, ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) };
  const w = new World(map, 2);
  const u = w.spawn('serf', 0, ...turnPoint(from[0], from[1], q));
  const [gx, gy] = turnPoint(to[0], to[1], q);
  w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
  let t = 0;
  for (; t < 600 && u.order; t++) w.step([]);
  return { t, end: turnPoint(u.x, u.y, (4 - q) % 4), left: Math.hypot(u.x - gx, u.y - gy) };
}

describe('a goal in the other half of a pinched tile (point 148)', () => {
  it('is reached by the long way round, the same from the four turns', () => {
    const runs = [0, 1, 2, 3].map((q) => scene(q, [[9, 0, 7], [7, 9, 17]], [8332, 8332], [9076, 9076]));
    expect(runs[0].left).toBeLessThan(FP / 8);
    expect(runs[0].t).toBeGreaterThan(60);
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });

  it('with no way round (both plateaux to the map edges), is given up at once as before', () => {
    const runs = [0, 1, 2, 3].map((q) => scene(q, [[9, 0, 7], [7, 9, 31]], [8332, 8332], [9076, 9076]));
    expect(runs[0].t).toBeLessThan(40);
    expect(runs[0].left).toBeGreaterThan(FP / 2);
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });

  it('in the same half, is walked to straight', () => {
    const runs = [0, 1, 2, 3].map((q) => scene(q, [[9, 0, 7], [7, 9, 17]], [8332, 8332], [8250, 8650]));
    expect(runs[0].left).toBeLessThan(FP / 2);
    expect(runs[0].t).toBeLessThan(20);
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });
});
