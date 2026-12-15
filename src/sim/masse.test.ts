import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/** Point 355 (équilibreur 13/12): a god or an uprooted building is never pushed back by foes in a melee. */
const N = 80;
const flat = (): GameMap => ({ width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) });
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
/** `body` of player 0 at (40, 40.5), twelve Légionnaires of `owner` packed west of it sent at it (an attack, or a move
 * through it for an ally): turned `q` quarters. How far it went, and how far each of the walkers went from its own path. */
function melee(q: number, body: string, owner = 1) {
  const w = new World(flat(), 2);
  const g = Object.assign(w.spawn(body, 0, ...turn(40 * FP, 40.5 * FP, q)), { hp: 1e6, maxHp: 1e6 });
  const us = Array.from({ length: 12 }, (_, i) => Object.assign(w.spawn('legionnaire', owner, ...turn((36 - (i % 3) * 0.8) * FP, (39.3 + Math.floor(i / 3) * 0.8) * FP, q)), { hp: 1e6, maxHp: 1e6 }));
  const [gx, gy] = [g.x, g.y];
  const [tx, ty] = turn(46 * FP, 40.5 * FP, q);
  w.step([owner === 1 ? { player: 1, kind: 'attack', ids: us.map((u) => u.id), target: g.id, x: g.x, y: g.y } : { player: 0, kind: 'move', ids: us.map((u) => u.id), x: tx, y: ty }]);
  let moved = 0;
  for (let t = 0; t < 300; t++) {
    w.step([]);
    moved = Math.max(moved, Math.hypot(g.x - gx, g.y - gy) / FP);
  }
  return { moved, at: turn(g.x, g.y, (4 - q) % 4) };
}

describe('mass: no foe pushes a god or an uprooted building back (point 355)', () => {
  it.each([0, 1, 2, 3])('Thor and the Orbe plasma stand their ground under twelve Légionnaires (turn %i)', (q) => {
    for (const body of ['thor', 'orbemob', 'furieuxmob']) {
      const r = melee(q, body);
      expect(r.moved, body).toBe(0);
      expect(r).toEqual(melee(0, body));
    }
  });

  // Point 367 (Q16): allies walking past an idle god go round him, room enough on either side.
  it('allies walking past an idle god go round him, never pushing him', () => {
    expect(melee(0, 'thor', 0).moved).toBe(0);
  });
});
