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

/**
 * Point 148, its rests: plateaux (9,7) and (7,9) pinch tile (8,8), and (5,10) stands a knight's move from (7,9). Under
 * the 8 transforms of a 16-wide map (4 quarter turns, with and without a mirror): from (8,8) to its other half the ties
 * had no line (start and goal in one tile) and a half turn took the other road; that road went south from (6,9), where
 * the two feet close the edge to (6,10), and the Serf stood stuck with its order for good.
 */
describe('a plateau a knight move from a pinched tile (point 148)', () => {
  const m = 16;
  const point = (x: number, y: number, q: number, mirror: boolean): [number, number] => {
    if (mirror) [x, y] = [y, x];
    for (let k = 0; k < q; k++) [x, y] = [m * FP - y, x];
    return [x, y];
  };
  const back = (x: number, y: number, q: number, mirror: boolean): [number, number] => {
    for (let k = 0; k < (4 - q) % 4; k++) [x, y] = [m * FP - y, x];
    return mirror ? [y, x] : [x, y];
  };
  const tile = (x: number, y: number, q: number, mirror: boolean): [number, number] => {
    if (mirror) [x, y] = [y, x];
    for (let k = 0; k < q; k++) [x, y] = [m - 1 - y, x];
    return [x, y];
  };
  const runs = (from: [number, number], to: [number, number]) =>
    [false, true].flatMap((mirror) =>
      [0, 1, 2, 3].map((q) => {
        const level = new Uint8Array(m * m);
        for (const [x, y] of [[9, 7], [7, 9], [5, 10]] as const) {
          const [a, b] = tile(x, y, q, mirror);
          level[b * m + a] = 1;
        }
        const map: GameMap = { width: m, height: m, level, ramp: new Array<Dir | null>(m * m).fill(null), rampStep: new Uint8Array(m * m) };
        const w = new World(map, 2);
        const u = w.spawn('serf', 0, ...point(from[0], from[1], q, mirror));
        w.step([{ player: 0, kind: 'move', ids: [u.id], x: point(to[0], to[1], q, mirror)[0], y: point(to[0], to[1], q, mirror)[1] }]);
        const track: number[] = [];
        let t = 0;
        for (; t < 400 && u.order; t++) {
          w.step([]);
          if (t % 5 === 0) track.push(...back(u.x, u.y, q, mirror));
        }
        return { t, end: back(u.x, u.y, q, mirror), track };
      }),
    );

  it('across the pinched tile: the long way round, the same under the 8 transforms', () => {
    const r = runs([8332, 8332], [9215, 9215]);
    expect(r[0].end).toEqual([9215, 9215]);
    for (const x of r.slice(1)) expect(x).toEqual(r[0]);
  });

  it('from the foot of the plateau to beyond it: round (5,10), not into the closed edge', () => {
    const r = runs([6272, 9353], [7680, 11136]);
    expect(r[0].end).toEqual([7680, 11136]);
    for (const x of r.slice(1)) expect(x).toEqual(r[0]);
  });
});
