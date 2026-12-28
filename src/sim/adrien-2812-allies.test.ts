import { describe, expect, it } from 'vitest';
import type { Dir, GameMap } from '../map';
import { FP, ticks } from './fixed';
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

describe('an order barred by allies told to hold (Q118)', () => {
  /** A corridor two tiles wide, (12..35, 24..25), held at x = 20 by two Légionnaires of `side`, a third sent through it. */
  const barred = (side = 0) => {
    const w = new World(ground((x, y) => x >= 12 && x <= 35 && (y < 24 || y > 25)), 2);
    w.players[1].team = side ? w.players[0].team : 1;
    const held = [24.5, 25.5].map((y) => w.spawn('legionnaire', side, 20 * FP, y * FP));
    w.step([{ player: side, kind: 'hold', ids: held.map((e) => e.id) }]);
    return { w, held, m: w.spawn('legionnaire', 0, 15 * FP, 24.5 * FP) };
  };
  /** Steps till `done`: the ticks since `m` found no way left, and since it touched one that bars it. */
  const wait = (w: World, m: Entity, held: Entity[], done: () => boolean) => {
    let [met, found] = [0, 0];
    for (let i = 0; i < 400 && !done(); i++) {
      w.step([]);
      if (!met && held.some((h) => Math.hypot(h.x - m.x, h.y - m.y) <= h.radius + m.radius + FP / 32)) met = w.tick;
      if (!found && m.dropAt) found = w.tick;
    }
    expect(done()).toBe(true);
    return { met: w.tick - met, found: w.tick - found };
  };

  it.each([0, 1])('is dropped 2 s after no way is found left, never before, the next one begun; a team-mate bars it too (side %i)', (side) => {
    const { w, held, m } = barred(side);
    w.step([{ player: 0, kind: 'move', ids: [m.id], x: 40 * FP, y: 24.5 * FP }, { player: 0, kind: 'move', ids: [m.id], x: 8 * FP, y: 24.5 * FP, queue: true }]);
    const t = wait(w, m, held, () => !m.next.length);
    expect(Math.abs(t.found - ticks(2))).toBeLessThanOrEqual(1);
    expect(t.met).toBeGreaterThanOrEqual(ticks(2));
    expect(m.order).toMatchObject({ kind: 'move', x: 8 * FP });
  });

  it('is kept when the way opens before that', () => {
    const { w, held, m } = barred();
    w.step([{ player: 0, kind: 'move', ids: [m.id], x: 40 * FP, y: 24.5 * FP }]);
    wait(w, m, held, () => m.dropAt > 0 && w.tick >= m.dropAt - 4);
    w.step([{ player: 0, kind: 'move', ids: [held[0].id], x: 30 * FP, y: 30 * FP }, { player: 0, kind: 'move', ids: [held[1].id], x: 38 * FP, y: 30 * FP }]);
    for (let i = 0; i < 400; i++) w.step([]);
    expect(Math.hypot(m.x - 40 * FP, m.y - 24.5 * FP)).toBeLessThan(FP);
  });

  it('a patrol turns round instead, to and fro on its side of them, and goes through once they leave (Q118 b) B)', () => {
    const { w, held, m } = barred();
    w.step([{ player: 0, kind: 'patrol', ids: [m.id], x: 40 * FP, y: 24.5 * FP }]);
    const patrol = m.order as { x: number; back: [number, number] };
    const [home, far] = [patrol.back[0], patrol.x];
    const t = wait(w, m, held, () => patrol.x === home);
    expect(Math.abs(t.found - ticks(2))).toBeLessThanOrEqual(1);
    let [near, turns, to] = [Infinity, 0, home];
    for (let i = 0; i < 600; i++) {
      w.step([]);
      if (patrol.x === home) near = Math.min(near, Math.abs(m.x - home));
      if (patrol.x !== to) [turns, to] = [turns + 1, patrol.x];
    }
    expect(m.order).toBe(patrol);
    expect(near).toBeLessThan(FP);
    expect(turns).toBeGreaterThanOrEqual(4);
    for (const h of held) w.remove(h);
    let most = 0;
    for (let i = 0; i < 600; i++) (w.step([]), (most = Math.max(most, m.x)));
    expect(Math.abs(most - far)).toBeLessThan(FP);
  });
});
