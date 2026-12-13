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
/** An Auxiliaire of player 0 attack-moving east; a foe falls back east ahead of it, another stands its ground by the way. */
function scene(q: number) {
  const w = new World(flat(), 2);
  const big = { hp: 1e6, maxHp: 1e6 };
  const u = Object.assign(w.spawn('auxiliaire', 0, ...turn(30 * FP, 40.5 * FP, q)), big);
  const fleeing = Object.assign(w.spawn('auxiliaire', 1, ...turn(34 * FP, 40.5 * FP, q)), big);
  const standing = Object.assign(w.spawn('auxiliaire', 1, ...turn(41 * FP, 44.5 * FP, q)), big);
  const [ax, ay] = turn(70 * FP, 40.5 * FP, q);
  const [fx, fy] = turn(76 * FP, 40.5 * FP, q);
  w.step([
    { player: 0, kind: 'attack', ids: [u.id], x: ax, y: ay },
    { player: 1, kind: 'move', ids: [fleeing.id], x: fx, y: fy },
    { player: 1, kind: 'hold', ids: [standing.id], x: standing.x, y: standing.y },
  ]);
  let t = 0;
  for (; t < 400 && standing.hp === big.hp; t++) w.step([]);
  return { t, hurt: big.hp - standing.hp };
}

describe('attack-move: the nearest enemy, all along (point 354)', () => {
  it.each([0, 1, 2, 3])('it turns to a foe standing by its way from one falling back (turn %i)', (q) => {
    const r = scene(q);
    expect(r.hurt).toBeGreaterThan(0);
    expect(r.t).toBeLessThan(200);
    expect(r).toEqual(scene(0));
  });
});
