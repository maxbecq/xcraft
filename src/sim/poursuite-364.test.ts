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

describe('point 364, what it leaves alone (Fable review)', () => {
  it('a foe within reach on a ledge, out of view a moment, is fought on', () => {
    const n = 40;
    const level = new Uint8Array(n * n);
    for (let y = 0; y <= 10; y++) for (let x = 0; x < n; x++) level[y * n + x] = 1;
    const w = new World({ width: n, height: n, level, ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) }, 2);
    const big = { hp: 1e6, maxHp: 1e6 };
    const u = Object.assign(w.spawn('auxiliaire', 0, 20.5 * FP, 12.5 * FP), big);
    // An ally on the ledge lends its view, taken away for 20 ticks.
    const v = Object.assign(w.spawn('auxiliaire', 0, 18.5 * FP, 8.5 * FP), big);
    const b = Object.assign(w.spawn('auxiliaire', 1, 20.5 * FP, 9.5 * FP), big);
    w.step([
      { player: 0, kind: 'attack', ids: [u.id], x: 30 * FP, y: 12.5 * FP },
      { player: 0, kind: 'hold', ids: [v.id] },
      { player: 1, kind: 'hold', ids: [b.id] },
    ]);
    for (let t = 0; t < 400; t++) {
      if (t === 40) [v.x, v.y] = [2 * FP, 38 * FP];
      if (t === 60) [v.x, v.y] = [18.5 * FP, 8.5 * FP];
      w.step([]);
    }
    const hp = b.hp;
    for (let t = 0; t < 40; t++) w.step([]);
    expect(b.hp).toBeLessThan(hp);
    expect(u.x).toBeLessThan(26 * FP);
  });

  it('two foes fled in view do not lead it past the next ones', () => {
    const n = 80;
    const w = new World({ width: n, height: n, level: new Uint8Array(n * n), ramp: new Array<Dir | null>(n * n).fill(null), rampStep: new Uint8Array(n * n) }, 2);
    const big = { hp: 1e6, maxHp: 1e6 };
    const u = Object.assign(w.spawn('auxiliaire', 0, 10.5 * FP, 40.5 * FP), big);
    const v = Object.assign(w.spawn('auxiliaire', 0, 20.5 * FP, 10.5 * FP), big);
    const a = Object.assign(w.spawn('serf', 1, 15.5 * FP, 40.5 * FP), big);
    const b = Object.assign(w.spawn('serf', 1, 22.5 * FP, 40.5 * FP), big);
    const next = [0, 1, 2, 3, 4, 5].map((i) => Object.assign(w.spawn('serf', 1, (27.5 + 2 * i) * FP, 41.5 * FP), big));
    w.step([
      { player: 0, kind: 'attack', ids: [u.id], x: 60 * FP, y: 40.5 * FP },
      { player: 0, kind: 'hold', ids: [v.id] },
    ]);
    let [fledA, fledB, hit] = [false, false, -1];
    for (let t = 0; t < 300 && u.order && hit < 0; t++) {
      if (next.some((c) => c.hp < big.hp)) hit = t;
      const tg = (u.order as { target?: number }).target;
      // Each hit once, then gone far off, still in view.
      if (!fledA && tg === a.id && a.hp < big.hp) [a.x, a.y, fledA] = [20.5 * FP, 13.5 * FP, true];
      if (fledA && !fledB && tg === b.id && b.hp < big.hp) [b.x, b.y, fledB] = [21.5 * FP, 13.5 * FP, true];
      w.step([]);
    }
    expect(fledB).toBe(true);
    // At once, not once a calm of 10 s is over.
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(120);
  });
});
