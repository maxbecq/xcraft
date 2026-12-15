import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * Point 364 (13/12): along an attack-move, two foes out of reach, each behind its own long wall, the way round one
 * leading toward the other: it went from one to the other for ever, each lost from view as it went round, never on to
 * its point.
 */
const N = 80;
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return [x, y];
};

function scene(q: number, goal: [number, number]) {
  const level = new Uint8Array(N * N);
  const wall = (x: number, y: number) => {
    const [tx, ty] = turnTile(x, y, q);
    level[ty * N + tx] = 1;
  };
  // One south of the unit's corridor, from the west to x 60; one north of it, from x 20 to the east.
  for (let x = 5; x < 61; x++) for (const y of [43, 44]) wall(x, y);
  for (let x = 20; x < 76; x++) for (const y of [36, 37]) wall(x, y);
  const map: GameMap = { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  const w = new World(map, 2);
  const big = { hp: 1e6, maxHp: 1e6 };
  const u = Object.assign(w.spawn('auxiliaire', 0, ...turn(40 * FP, 40.5 * FP, q)), big);
  const a = Object.assign(w.spawn('auxiliaire', 1, ...turn(35 * FP, 46.5 * FP, q)), big);
  const b = Object.assign(w.spawn('auxiliaire', 1, ...turn(45.2 * FP, 34.3 * FP, q)), big);
  const [gx, gy] = turn(goal[0] * FP, goal[1] * FP, q);
  w.step([
    { player: 0, kind: 'attack', ids: [u.id], x: gx, y: gy },
    { player: 1, kind: 'hold', ids: [a.id] },
    { player: 1, kind: 'hold', ids: [b.id] },
  ]);
  let t = 0;
  for (; t < 2400 && u.order; t++) w.step([]);
  return { t, arrived: !u.order, hurt: 2 * big.hp - a.hp - b.hp };
}

describe('attack-move past two foes behind long walls (point 364)', () => {
  for (const goal of [[75, 40], [5, 40]] as [number, number][]) {
    it.each([0, 1, 2, 3])(`goes on to its point ${goal} (turn %i)`, (q) => {
      const r = scene(q, goal);
      expect(r.arrived).toBe(true);
      expect(r).toEqual(scene(0, goal));
    });
  }
});
