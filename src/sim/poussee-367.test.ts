import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { DEFS, type UnitDef } from '../data';
import { FP, toFp } from './fixed';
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

  // Adrien 26/12: « elle finit par s'écarter légèrement si aucun contournement n'existe pour ses alliés sauf si elle a
  // explicitement été mise en "tenir la position" ».
  it.each([0, 1, 2, 3])('two allies told to hold a corridor are never moved, by a soldier or a god; idle, they let through (turn %i)', (q) => {
    for (const [walker, high] of [['legionnaire', corridor], ['thor', wide]] as const) {
      const o = { walker, stand: 'legionnaire', owner: 0, spots: (high === wide ? [[20, 23.5], [20, 24.5], [20, 25.5]] : [[20, 24.5], [20, 25.5]]) as [number, number][], high, ticks: 700 };
      const r = scene(q, { ...o, hold: true });
      expect(r.moved, walker).toBe(0);
      expect(r.there, walker).toBe(false);
      expect(r, walker).toEqual(scene(0, { ...o, hold: true }));
      expect(scene(q, { ...o, ticks: 1500 }).there, walker).toBe(true);
    }
  });

  it.each([0, 1, 2, 3])('an ally told to hold is gone round, by another way if its own is barred (turn %i)', (q) => {
    const open = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [20], hold: true });
    expect([open.moved, open.there]).toEqual([0, true]);
    const twoWays = (x: number, y: number) => corridor(x, y) && (y < 34 || y > 35);
    const r = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: [[20, 24.5], [20, 25.5]], hold: true, high: twoWays, ticks: 2000 });
    expect([r.moved, r.there]).toEqual([0, true]);
  });

  it('bound for a fight on the spot an ally stands on, a walker pushes its allies aside a while; not for one told to hold', () => {
    for (const hold of [false, true]) {
      const w = new World(ground(0), 2);
      const [m, ally, foe] = [w.spawn('legionnaire', 0, 20 * FP, 24 * FP), w.spawn('legionnaire', 0, 21 * FP, 24 * FP), w.spawn('serf', 1, 23 * FP, 24 * FP)];
      if (hold) w.step([{ player: 0, kind: 'hold', ids: [ally.id] }]);
      Object.assign(m, { order: { kind: 'attack', target: foe.id, auto: false, lx: foe.x, ly: foe.y }, goal: { x: ally.x, y: ally.y }, path: [] });
      const d = ally.x - m.x;
      w.roundBody(m, ally, -d, 0, d, 10);
      expect(m.barredUntil > w.tick, `hold ${hold}`).toBe(!hold);
    }
  });

  // Each looks for a way round its earliest: bounded for all of them together (Fable review of 26/12).
  it.each([0, 1, 2, 3])('no way left past allies told to hold: the order is dropped, the next one begun (Q104 B, turn %i)', (q) => {
    // Dropped 2 s after it found no way past them (Q118 a) B); pressed there for good before.
    const spots: [number, number][] = [[20, 24.5], [20, 25.5]];
    const twoWays = (x: number, y: number) => corridor(x, y) && (y < 34 || y > 35);
    for (const [high, held] of [[corridor, spots], [twoWays, [...spots, [20, 34.5], [20, 35.5]] as [number, number][]]] as const) {
      const r = scene(q, { walker: 'legionnaire', stand: 'legionnaire', owner: 0, spots: held, hold: true, high });
      expect([r.moved, r.there]).toEqual([0, false]);
      expect(r.t).toBeLessThan(120);
    }
    // One of the two only idle: still pushed aside, no order dropped.
    const w = new World(ground(q, corridor), 2);
    const [a, , m] = [...spots, [8, 24.5]].map(([x, y]) => w.spawn('legionnaire', 0, ...turn(x * FP, y * FP, q)));
    const [gx, gy] = turn(40 * FP, 24.5 * FP, q);
    w.step([{ player: 0, kind: 'hold', ids: [a.id] }, { player: 0, kind: 'move', ids: [m.id], x: gx, y: gy }]);
    for (let t = 0; t < 400; t++) w.step([]);
    expect(Math.hypot(m.x - gx, m.y - gy)).toBeLessThan(FP);
  });

  it.each([0, 1, 2, 3])('a gap left between or beside two allies told to hold is gone through, the order kept (turn %i)', (q) => {
    // 1.6 apart, no tile's middle free; then 1.4, the way on beside them by the wall (it pressed between them for good).
    for (const [ys, y] of [[[23.6, 25.2], 24.5], [[24.2, 25.6], 25.5]] as const) {
      const w = new World(ground(q, wide), 2);
      const held = ys.map((v) => w.spawn('legionnaire', 0, ...turn(20 * FP, Math.round(v * FP), q)));
      const m = w.spawn('legionnaire', 0, ...turn(8 * FP, y * FP, q));
      const [gx, gy] = turn(40 * FP, y * FP, q);
      w.step([{ player: 0, kind: 'hold', ids: held.map((e) => e.id) }, { player: 0, kind: 'move', ids: [m.id], x: gx, y: gy }]);
      for (let t = 0; t < 300; t++) w.step([]);
      expect(Math.hypot(m.x - gx, m.y - gy), `${ys}`).toBeLessThan(FP);
    }
  });

  it('its spot at a building held, a worker takes another; every one held, its order is dropped', () => {
    for (const all of [false, true]) {
      const w = new World(ground(0), 2);
      for (const p of w.players) p.minerals = p.energy = 5000;
      const b = w.spawn('grenier', 0, 20 * FP, 25 * FP);
      b.hp -= 200;
      const hurt = b.hp;
      const [x0, y0, n] = [b.tx - 0.5, b.ty - 0.5, (b.def as { size?: number }).size! + 1];
      const ring = Array.from({ length: n }, (_, i) => [[x0 + i, y0], [x0 + n, y0 + i], [x0 + n - i, y0 + n], [x0, y0 + n - i]]).flat();
      const held = (all ? ring : ring.filter(([x]) => x === x0)).map(([x, y]) => w.spawn('legionnaire', 0, x * FP, y * FP));
      const serf = w.spawn('serf', 0, 14 * FP, 25 * FP);
      w.step([{ player: 0, kind: 'hold', ids: held.map((e) => e.id) }, { player: 0, kind: 'repair', ids: [serf.id], target: b.id }]);
      for (let t = 0; t < 400; t++) w.step([]);
      if (all) expect([serf.order, b.hp]).toEqual([null, hurt]);
      else expect(b.hp).toBeGreaterThan(hurt);
    }
  });

  it('thirty walkers barred for good by two allies told to hold a corridor: few searches, the holders unmoved', () => {
    // Measured: 48 searches in 30 s.
    const w = new World(ground(0, corridor), 2);
    const two = [24.5, 25.5].map((y) => w.spawn('legionnaire', 0, 20 * FP, y * FP));
    const at = two.map((e) => [e.x, e.y]);
    const us = Array.from({ length: 30 }, (_, i) => w.spawn('legionnaire', 0, (10 - Math.floor(i / 5)) * FP, (22.5 + (i % 5)) * FP));
    w.step([{ player: 0, kind: 'hold', ids: two.map((e) => e.id) }, { player: 0, kind: 'move', ids: us.map((u) => u.id), x: 40 * FP, y: 24.5 * FP }]);
    const s = w.grid.searches;
    let peak = 0;
    for (let t = 0; t < 600; t++) {
      const b = w.grid.searches;
      w.step([]);
      peak = Math.max(peak, w.grid.searches - b);
    }
    expect(two.map((e) => [e.x, e.y])).toEqual(at);
    // (one wedged between the two pressed there for good)
    expect(us.filter((u) => u.order).length).toBe(0);
    expect(peak).toBeLessThanOrEqual(4);
    expect(w.grid.searches - s).toBeLessThanOrEqual(90);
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

/** Review of the 0.9.304: a foe standing is never moved by the other side's crowd (Adrien 25/12), nor does it jam a pass with room beside it. */
describe('a column past a foe standing in a pass', () => {
  const three = (x: number, y: number) => x >= 16 && x <= 32 && (y < 23 || y > 25);
  const five = (x: number, y: number) => x >= 16 && x <= 32 && (y < 22 || y > 26);
  /** Thirty of a type, `abreast` in a row, sent through the pass, a foe in its middle (or two touching, along it or across
   * a wider one): the ticks till all are past. */
  const column = (q: number, type: string, stand: string, abreast: number, two?: 'along' | 'across') => {
    const w = new World(ground(q, two === 'across' ? five : three), 2);
    const r = toFp((DEFS[stand] as UnitDef).radius);
    const spots = two === 'along' ? [[-r, 0], [r, 0]] : two ? [[0, -r], [0, r]] : [[0, 0]];
    const foes = spots.map(([dx, dy]) => Object.assign(w.spawn(stand, 1, ...turn(24 * FP + dx, 24.5 * FP + dy, q)), { hp: 1e6, maxHp: 1e6, held: 1e6 }));
    const at = foes.map((f) => [f.x, f.y]);
    const us = Array.from({ length: 30 }, (_, i) => Object.assign(w.spawn(type, 0, ...turn(Math.round((12 - Math.floor(i / abreast) * 0.9) * FP), Math.round((24.5 + ((i % abreast) - (abreast - 1) / 2) * 0.9) * FP), q)), { hp: 1e6, maxHp: 1e6 }));
    w.step([{ player: 0, kind: 'move', ids: us.map((u) => u.id), x: turn(44 * FP, 24.5 * FP, q)[0], y: turn(44 * FP, 24.5 * FP, q)[1] }]);
    let t = 0;
    while (t < 600 && us.some((u) => turn(u.x, u.y, (4 - q) % 4)[0] < 26.5 * FP)) (w.step([]), t++);
    expect(foes.map((f) => [f.x, f.y])).toEqual(at);
    return t;
  };
  // The ticks it took in 0.9.303.
  it.each([['legionnaire', 'legionnaire', 3, 136], ['legionnaire', 'sphinx', 3, 132], ['legionnaire', 'sphinx', 5, 127], ['creature', 'sphinx', 3, 109], ['nain', 'legionnaire', 5, 190]] as const)('%s past a %s, %i abreast: no more than a tenth longer than %i ticks', (type, stand, abreast, before) => {
    for (const q of [0, 1, 2, 3]) expect(column(q, type, stand, abreast), `turn ${q}`).toBeLessThanOrEqual(before * 1.1);
  });

  // The same with two of them side by side, where 0.9.303 let all thirty through (it jammed in others, as this does).
  it.each([['legionnaire', 'legionnaire', 'along', 5, 129], ['creature', 'sphinx', 'along', 3, 108], ['legionnaire', 'legionnaire', 'across', 5, 186], ['nain', 'legionnaire', 'across', 5, 142], ['serf', 'sphinx', 'across', 5, 161]] as const)('%s past two %ss %s the pass, %i abreast: no more than a tenth longer than %i ticks', (type, stand, two, abreast, before) => {
    for (const q of [0, 1, 2, 3]) expect(column(q, type, stand, abreast, two), `turn ${q}`).toBeLessThanOrEqual(before * 1.1);
  });

  it.each([['sphinx', 45], ['sphinx', 30], ['legionnaire', 30]])('%s holding its ground amid %i Créatures sent at it and through it by turns never moves', (stand, n) => {
    const w = new World(ground(0), 2);
    const e = Object.assign(w.spawn(stand, 0, 24 * FP, 24 * FP), { hp: 1e6, maxHp: 1e6 });
    const at = [e.x, e.y];
    w.step([{ player: 0, kind: 'hold', ids: [e.id] }]);
    const ids = Array.from({ length: n }, (_, i) => Object.assign(w.spawn('creature', 1, e.x + Math.round(Math.cos((i / n) * 2 * Math.PI) * 4 * FP), e.y + Math.round(Math.sin((i / n) * 2 * Math.PI) * 3 * FP)), { hp: 1e6, maxHp: 1e6 }).id);
    for (let t = 0; t < 300; t++) {
      w.step(t % 60 ? [] : [t % 120 ? { player: 1, kind: 'move', ids, x: e.x + 6 * FP, y: e.y } : { player: 1, kind: 'attack', ids, x: e.x, y: e.y, target: e.id }]);
      expect([e.x, e.y]).toEqual(at);
    }
  });
});

it('a crowd pushed apart and the same turned half round part alike on a map an odd number of tiles wide, its buckets cut differently', () => {
  const W = 63;
  const crowd: [string, number, number][] = [['nain', 31667, 28733], ['titan', 31593, 28933], ['titan', 31529, 29583], ['golem', 31141, 30549], ['golem', 33949, 30049], ['creature', 33941, 30247]];
  const [a, b] = [false, true].map((turned) => {
    const at = (v: number) => (turned ? W * FP - v : v);
    const w = new World({ width: W, height: W, level: new Uint8Array(W * W), ramp: new Array<Dir | null>(W * W).fill(null), rampStep: new Uint8Array(W * W) }, 2);
    const us = crowd.map(([type, x, y], i) => w.spawn(type, i % 2, at(x), at(y)));
    w.step([]);
    return us.map((u) => [at(u.x), at(u.y)]);
  });
  expect(b).toEqual(a);
});
