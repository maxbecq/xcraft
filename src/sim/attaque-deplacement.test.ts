import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/** Point 354 (équilibreur 13/12): along an attack-move, the nearest enemy, not one followed as it falls back. */
const N = 80;
const flat = (): GameMap => ({ width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) });
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const tile = (x: number, y: number, q: number): number => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return y * N + x;
};
/** An Auxiliaire of player 0 attack-moving east; a foe falls back east ahead of it, another stands its ground by the way. */
function scene(q: number, pillar = false) {
  const map = flat();
  // Fable review 2: a 2×2 block between the way and the foe standing, within the Auxiliaire's reach of the way.
  if (pillar) for (const [x, y] of [[39, 38], [40, 38], [39, 39], [40, 39]]) map.level[tile(x, y, q)] = 1;
  const w = new World(map, 2);
  const big = { hp: 1e6, maxHp: 1e6 };
  const u = Object.assign(w.spawn('auxiliaire', 0, ...turn(30 * FP, 40.5 * FP, q)), big);
  const fleeing = Object.assign(w.spawn('auxiliaire', 1, ...turn(34 * FP, 40.5 * FP, q)), big);
  const standing = Object.assign(w.spawn('auxiliaire', 1, ...turn(pillar ? 40 * FP : 41 * FP, (pillar ? 36.5 : 44.5) * FP, q)), big);
  const [ax, ay] = turn(70 * FP, 40.5 * FP, q);
  const [fx, fy] = turn(76 * FP, 40.5 * FP, q);
  w.step([
    { player: 0, kind: 'attack', ids: [u.id], x: ax, y: ay },
    { player: 1, kind: 'move', ids: [fleeing.id], x: fx, y: fy },
    { player: 1, kind: 'hold', ids: [standing.id] },
  ]);
  let t = 0;
  for (; t < 400 && standing.hp === big.hp; t++) w.step([]);
  return { t, hurt: big.hp - standing.hp };
}

/** Fable review: a Légionnaire in a valley between two walls, a foe holding beyond each; each nearer by the way to the
 * other. How often it turned from one to the other, and whether it got anywhere. */
function valley(q: number) {
  const map = flat();
  for (let x = 0; x <= 55; x++) map.level[tile(x, 37, q)] = 1;
  for (let x = 25; x < N; x++) map.level[tile(x, 44, q)] = 1;
  const w = new World(map, 2);
  const big = { hp: 1e6, maxHp: 1e6 };
  const u = Object.assign(w.spawn('legionnaire', 0, ...turn(40 * FP, 40.5 * FP, q)), big);
  const a = Object.assign(w.spawn('auxiliaire', 1, ...turn(41 * FP, 35.5 * FP, q)), big);
  const b = Object.assign(w.spawn('auxiliaire', 1, ...turn(44 * FP, 46.5 * FP, q)), big);
  const [x, y] = turn(70 * FP, 40.5 * FP, q);
  w.step([{ player: 0, kind: 'attack', ids: [u.id], x, y }, { player: 1, kind: 'hold', ids: [a.id, b.id] }]);
  let [turns, last, t] = [0, 0, 0];
  for (; t < 3000 && u.order; t++) {
    w.step([]);
    const now = u.order?.kind === 'attackMove' ? u.order.target : 0;
    if (now && now !== last) turns++;
    if (now) last = now;
  }
  return { turns, t };
}

describe('attack-move: the nearest enemy, all along (point 354)', () => {
  it.each([0, 1, 2, 3])('it turns to a foe standing by its way from one falling back (turn %i)', (q) => {
    const r = scene(q);
    expect(r.hurt).toBeGreaterThan(0);
    expect(r.t).toBeLessThan(200);
    expect(r).toEqual(scene(0));
  });

  it.each([0, 1, 2, 3])('a block between them: the foe standing within its reach is shot all the same (turn %i)', (q) => {
    const r = scene(q, true);
    expect(r.hurt).toBeGreaterThan(0);
    expect(r).toEqual(scene(0, true));
  });

  it.each([0, 1, 2, 3])('two foes on either side of a valley: no turning from one to the other for ever (turn %i)', (q) => {
    const r = valley(q);
    expect(r.turns).toBeLessThan(10);
    expect(r).toEqual(valley(0));
  });
});
