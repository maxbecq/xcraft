import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * Backlog 367 (équilibreur 14/12, Q16): a unit is all but never pushed. Never by a foe, a god included. By an ally,
 * whatever its size, only when it bars that ally's walk outright; else the walker goes round it.
 */
const N = 48;
/** A map N wide, the tiles `high` (as at turn 0) a level up with no ramp, turned `q` quarters. */
const ground = (q: number, high: (x: number, y: number) => boolean = () => false): GameMap => {
  const level = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (high(x, y)) {
        let [tx, ty] = [x, y];
        for (let k = 0; k < q; k++) [tx, ty] = [N - 1 - ty, tx];
        level[ty * N + tx] = 1;
      }
  return { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
};
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
/** A corridor two tiles wide, (12..35, 24..25), between two open fields, walled by a plateau. */
const corridor = (x: number, y: number) => x >= 12 && x <= 35 && (y < 24 || y > 25);
/** The same, three tiles wide (23 to 25): room for a god. */
const wide = (x: number, y: number) => x >= 12 && x <= 35 && (y < 23 || y > 25);

/**
 * `stand` (of `owner`, held in place when `hold`) at the given spots, `walker` of player 0 sent from (8, 24.5) to
 * (40, 24.5): turned `q` quarters. How far the standers went at most, the walker's end (turned back), whether it got there.
 */
function scene(q: number, o: { walker: string; stand: string; owner: number; spots: (number | [number, number])[]; hold?: boolean; high?: (x: number, y: number) => boolean; ticks?: number }) {
  const w = new World(ground(q, o.high), 2);
  const tough = <T extends { hp: number; maxHp: number }>(e: T) => Object.assign(e, { hp: 1e6, maxHp: 1e6 });
  const s = o.spots.map((p) => (typeof p === 'number' ? [p, 24.5] : p)).map(([x, y]) => tough(w.spawn(o.stand, o.owner, ...turn(x * FP, y * FP, q))));
  const m = tough(w.spawn(o.walker, 0, ...turn(8 * FP, 24.5 * FP, q)));
  const at = s.map((e) => [e.x, e.y]);
  const [gx, gy] = turn(40 * FP, 24.5 * FP, q);
  w.step([...(o.hold ? [{ player: o.owner, kind: 'hold' as const, ids: s.map((e) => e.id) }] : []), { player: 0, kind: 'move', ids: [m.id], x: gx, y: gy }]);
  let moved = 0;
  let t = 0;
  for (; t < (o.ticks ?? 900) && m.order; t++) {
    w.step([]);
    s.forEach((e, i) => (moved = Math.max(moved, Math.hypot(e.x - at[i][0], e.y - at[i][1]) / FP)));
  }
  return { moved, end: turn(m.x, m.y, (4 - q) % 4).map((v) => Math.round(v)), there: Math.hypot(m.x - gx, m.y - gy) < FP, t };
}

describe('pushes (point 367, Q16)', () => {
  it.each([0, 1, 2, 3])('a walker goes round an idle ally in the open, never pushing it (turn %i)', (q) => {
    const r = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [20] });
    expect(r.moved).toBe(0);
    expect(r.there).toBe(true);
    expect(r).toEqual(scene(0, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [20] }));
  });

  it.each([0, 1, 2, 3])('a god goes round an idle ally of his in the open (turn %i)', (q) => {
    const r = scene(q, { walker: 'thor', stand: 'legionnaire', owner: 0, spots: [20] });
    expect(r.moved).toBe(0);
    expect(r.there).toBe(true);
  });

  it.each([0, 1, 2, 3])('an idle ally that bars a corridor outright is pushed through it (turn %i)', (q) => {
    const r = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [[20, 25]], high: corridor });
    expect(r.there).toBe(true);
    expect(r).toEqual(scene(0, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [[20, 25]], high: corridor }));
  });

  it.each([0, 1, 2, 3])('two idle allies abreast in a corridor bar it outright: the walker gets through (turn %i)', (q) => {
    const o = { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [[20, 24.5], [20, 25.5]] as [number, number][], high: corridor };
    const r = scene(q, o);
    expect(r.there).toBe(true);
    expect(r).toEqual(scene(0, o));
  });

  it.each([0, 1, 2, 3])('two foes abreast in a corridor: never passed between, never pushed (turn %i)', (q) => {
    const o = { walker: 'legionnaire', stand: 'serf', owner: 1, spots: [[20, 24.5], [20, 25.5]] as [number, number][], high: corridor, ticks: 400 };
    const r = scene(q, o);
    expect(r.moved).toBe(0);
    expect(r.there).toBe(false);
    expect(r.end[0]).toBeLessThan(20 * FP);
    expect(r).toEqual(scene(0, o));
  });

  it.each([0, 1, 2, 3])('two foes set standing one in the other (an unload, an exit) are split apart as before (turn %i)', (q) => {
    const run = (q: number) => {
      const w = new World(ground(q), 2);
      const a = w.spawn('serf', 0, ...turn(20 * FP, 24 * FP, q));
      const b = w.spawn('serf', 1, ...turn(20 * FP + 100, 24 * FP + 40, q));
      for (let t = 0; t < 10; t++) w.step([]);
      return [turn(a.x, a.y, (4 - q) % 4), turn(b.x, b.y, (4 - q) % 4), Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius - FP / 16];
    };
    const r = run(q);
    expect(r[2]).toBe(true);
    expect(r).toEqual(run(0));
  });

  it.each([0, 1, 2, 3])('an idle foe in the open is never pushed: the walker goes round it (turn %i)', (q) => {
    const r = scene(q, { walker: 'legionnaire', stand: 'serf', owner: 1, spots: [20] });
    expect(r.moved).toBe(0);
    expect(r.there).toBe(true);
  });

  it.each([0, 1, 2, 3])('a foe held in the open is never pushed: the walker goes round it (turn %i)', (q) => {
    const r = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 1, spots: [20], hold: true });
    expect(r.moved).toBe(0);
    expect(r.there).toBe(true);
  });

  it.each([0, 1, 2, 3])('three creatures held in a narrow way bar a god for good (turn %i)', (q) => {
    const r = scene(q, { walker: 'thor', stand: 'legionnaire', owner: 1, spots: [[20, 23.5], [20, 24.5], [20, 25.5]], hold: true, high: wide, ticks: 600 });
    expect(r.moved).toBe(0);
    expect(r.there).toBe(false);
    expect(r.end[0]).toBeLessThan(20 * FP);
    expect(r).toEqual(scene(0, { walker: 'thor', stand: 'legionnaire', owner: 1, spots: [[20, 23.5], [20, 24.5], [20, 25.5]], hold: true, high: wide, ticks: 600 }));
  });
});
