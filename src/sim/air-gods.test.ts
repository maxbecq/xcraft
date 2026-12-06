import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { World } from './world';

/** No flyer goes through a god on the ground, as tall as their height (05/12: a Dirigeable flew through Apollon). */
const N = 80;
const flat = (): GameMap => ({ width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) });
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
/** `below` at (34, 40.5) of `owner` (a foe's god comes at the flyer: unmoved, only an ally's), a Dirigeable of player 0 at (26, 40.5 + dy) sent to (44, 40.5): turned `q` quarters. */
function fly(q: number, below = 'apollon', owner = 0, dy = 0) {
  const w = new World(flat(), 2);
  const g = w.spawn(below, owner, ...turn(34 * FP, 40.5 * FP, q));
  const d = w.spawn('dirigeable', 0, ...turn(26 * FP, (40.5 + dy) * FP, q));
  const [gx, gy] = [g.x, g.y];
  w.step([{ player: 0, kind: 'move', ids: [d.id], x: turn(44 * FP, 40.5 * FP, q)[0], y: turn(44 * FP, 40.5 * FP, q)[1] }]);
  let [t, deepest] = [0, -Infinity];
  for (; t < 600 && d.order; t++) {
    w.step([]);
    deepest = Math.max(deepest, (g.radius + d.radius - Math.hypot(d.x - g.x, d.y - g.y)) / FP);
  }
  return { t, deepest, stayed: g.x === gx && g.y === gy };
}

describe('flyers and the gods on the ground', () => {
  it.each([0, 1, 2, 3])('a Dirigeable sent across Apollon goes round him, not through (turn %i)', (q) => {
    const r = fly(q);
    // Before: straight through him, 1.7 tiles into his body of 1.1 and its own 0.6.
    expect(r.deepest).toBeLessThanOrEqual(0.15);
    expect(r.stayed).toBe(true);
    expect(r.t).toBeLessThan(200);
    expect(r).toEqual(fly(0));
  });

  it('a little off his middle, a foe\'s god, Gaïa, Thor: round too', () => {
    for (const [below, owner, dy] of [['apollon', 1, 0.4], ['apollon', 0, -0.4], ['gaia', 0, 0], ['thor', 1, 1]] as const) {
      const r = fly(0, below, owner, dy);
      expect(r.deepest, `${below} ${owner} ${dy}`).toBeLessThanOrEqual(0.15);
      if (owner === 0) expect(r.stayed, `${below} ${dy}`).toBe(true);
    }
  });

  /** `kind` of player 0 at (26, 40.5) sent onto `below` at (34, 40.5) + (gx, 0), then queued on to (34, 30): the tick it got there. */
  function onto(q: number, kind: string, below: string, gx: number) {
    const w = new World(flat(), 2);
    const g = w.spawn(below, 0, ...turn(34 * FP, 40.5 * FP, q));
    const d = w.spawn(kind, 0, ...turn(26 * FP, 40.5 * FP, q));
    const [x, y] = turn((34 + gx) * FP, 40.5 * FP, q);
    const [qx, qy] = turn(34 * FP, 30 * FP, q);
    w.step([{ player: 0, kind: 'move', ids: [d.id], x, y }]);
    w.step([{ player: 0, kind: 'move', ids: [d.id], x: qx, y: qy, queue: true }]);
    let t = 0;
    for (; t < 1500 && d.order; t++) w.step([]);
    return { t, gap: Math.round(Math.hypot(d.x - qx, d.y - qy) / FP * 10) / 10, god: [g.x, g.y] };
  }

  it('a flyer sent onto a god, beside him or past him within touch gets there and goes on (Fable review of a46e779a)', () => {
    // Before: on his middle or beside, pressed on him for good, the queued order never begun; past him, on this side.
    for (const kind of ['dirigeable', 'bourdon', 'behemoth'])
      for (const below of ['apollon', 'gaia'])
        for (const gx of [0, -0.5, 0.5, 2]) {
          const r = onto(0, kind, below, gx);
          expect(r.t, `${kind} ${below} ${gx}`).toBeLessThan(400);
          expect(r.gap, `${kind} ${below} ${gx}`).toBeLessThanOrEqual(1);
          expect(r.god, `${kind} ${below} ${gx}`).toEqual([34 * FP, 40.5 * FP]);
        }
    for (const q of [1, 2, 3]) expect(onto(q, 'dirigeable', 'gaia', 2).t).toBe(onto(0, 'dirigeable', 'gaia', 2).t);
  });

  it('a flyer still passes over a ground unit that is no god', () => {
    for (const below of ['legionnaire', 'minotaure']) {
      const r = fly(0, below);
      // Over it, the very middle: no push either way.
      expect(r.deepest, below).toBeGreaterThan(0.5);
      expect(r.stayed, below).toBe(true);
    }
  });

  it('a flyer left on a god drifts off him, the god unmoved', () => {
    const w = new World(flat(), 2);
    const g = w.spawn('apollon', 0, 34 * FP, 40.5 * FP);
    const d = w.spawn('dirigeable', 0, 34.5 * FP, 40.5 * FP);
    for (let t = 0; t < 40; t++) w.step([]);
    expect([g.x, g.y]).toEqual([34 * FP, 40.5 * FP]);
    expect(Math.hypot(d.x - g.x, d.y - g.y)).toBeGreaterThanOrEqual(g.radius + d.radius - FP / 64);
  });

  it('two worlds, the same orders: the same fingerprint at every tick', () => {
    const play = () => {
      const w = new World(flat(), 2);
      w.spawn('apollon', 1, ...turn(34 * FP, 40.5 * FP, 1));
      const d = w.spawn('dirigeable', 0, ...turn(26 * FP, 40.9 * FP, 1));
      w.step([{ player: 0, kind: 'move', ids: [d.id], x: turn(44 * FP, 40.5 * FP, 1)[0], y: turn(44 * FP, 40.5 * FP, 1)[1] }]);
      const prints: number[] = [];
      for (let t = 0; t < 80; t++) {
        w.step([]);
        prints.push(fingerprint(w));
      }
      return prints;
    };
    expect(play()).toEqual(play());
  });
});
