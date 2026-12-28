import { describe, expect, it } from 'vitest';
import type { Dir, GameMap } from '../map';
import { FP } from './fixed';
import { type Entity, World } from './world';

/** Adrien's answers of 28/12: Q107 B (a unit struck by its own allies), Q118 a) B, b) B (an order barred by allies told to hold). */
const N = 48;
/** An open field, the tiles `high` a level up with no ramp. */
const ground = (high: (x: number, y: number) => boolean = () => false): GameMap => ({
  width: N, height: N, level: Uint8Array.from({ length: N * N }, (_, i) => +high(i % N, Math.floor(i / N))), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N),
});
const tough = (e: Entity) => Object.assign(e, { hp: 1e6, maxHp: 1e6 });

/** `n` of `who`, the target's own side's or a foe's, coming at it along the angle `a`: how far it went at most, the damage dealt, how many ended touching it. */
function assault(target: string, who: string, n: number, side: number, a: number) {
  const w = new World(ground(), 2);
  const t = tough(w.spawn(target, 0, 24 * FP, 24 * FP));
  const us = Array.from({ length: n }, (_, i) => {
    const [r, s] = [7 + Math.floor(i / 3), (i % 3) - 1];
    return tough(w.spawn(who, side, Math.round((24 + r * Math.cos(a) - s * Math.sin(a)) * FP), Math.round((24 + r * Math.sin(a) + s * Math.cos(a)) * FP)));
  });
  w.step([{ player: side, kind: 'attack', ids: us.map((u) => u.id), x: t.x, y: t.y, target: t.id }]);
  let moved = 0;
  for (let i = 0; i < 300; i++) {
    w.step([]);
    t.order = null;
    moved = Math.max(moved, Math.hypot(t.x - 24 * FP, t.y - 24 * FP));
  }
  return { moved, dealt: 1e6 - t.hp, touching: us.filter((u) => Math.hypot(u.x - t.x, u.y - t.y) < u.radius + t.radius + 0.35 * FP).length };
}

describe('a unit struck by its own allies (Q107 B)', () => {
  it.each([['thor', 'esprit', 6], ['seth', 'esprit', 6], ['sphinx', 'esprit', 6], ['thor', 'belluaire', 12], ['belluaire', 'belluaire', 6]] as const)('%s among %s gives no ground', (target, who, n) => {
    for (let k = 0; k < 4; k++) expect(assault(target, who, n, 0, (k * Math.PI) / 2).moved).toBe(0);
  });
});

it('melee fighters go round their allies in the fight to a free spot: six Belluaires all strike Thor, foes or not (Q107 B)', () => {
  // Measured over twelve directions: 598 dealt in 300 ticks, 494 when they pushed one another first.
  for (const side of [0, 1])
    for (let k = 0; k < 4; k++) {
      const r = assault('thor', 'belluaire', 6, side, (k * Math.PI) / 2);
      expect([r.moved, r.touching]).toEqual([0, 6]);
      expect(r.dealt).toBeGreaterThan(550);
    }
});
