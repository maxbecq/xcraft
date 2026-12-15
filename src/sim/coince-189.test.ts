import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { World } from './world';

/**
 * Backlog 189: walkers still stuck against a body that is not pushed (a god summoning) by a cliff, 117 of 1 800 scenes of
 * the sweep of 0.9.231; and a god's troop out on the plateau facing its own, across a narrow gap.
 */
const N = 80;
/** A map N wide, the tiles `high` (as at turn 0) a level up with no ramp, turned `q` quarters. */
const ground = (q: number, high: (x: number, y: number) => boolean): GameMap => {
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
/** `god` summoning at (34, 40.5), `n` `unit`s in rows of four from (26, y0) sent to (42, 40.5): turned `q` quarters. */
function walk(q: number, high: (x: number, y: number) => boolean, unit = 'nain', n = 1, y0 = 39.5, god = 'gaia') {
  const w = new World(ground(q, high), 2);
  const g = w.spawn(god, 0, ...turn(34 * FP, 40.5 * FP, q));
  g.queue.push('esprit');
  g.trainLeft = 1e9;
  const u = Array.from({ length: n }, (_, i) => w.spawn(unit, 0, ...turn((26 - (i % 4)) * FP, (y0 + Math.floor(i / 4) * 0.875) * FP, q)));
  const [x, y] = turn(42 * FP, 40.5 * FP, q);
  w.step([{ player: 0, kind: 'move', ids: u.map((e) => e.id), x, y }]);
  let [t, deepest] = [0, 0];
  for (; t < 900 && u.some((e) => e.order); t++) {
    w.step([]);
    for (const e of u) deepest = Math.max(deepest, (g.radius + e.radius - Math.hypot(e.x - g.x, e.y - g.y)) / FP);
  }
  return { t, deepest: Math.round(deepest * 100) / 100, w };
}
const of = (r: ReturnType<typeof walk>) => ({ t: r.t, deepest: r.deepest });

describe('round a fixed body by a cliff (backlog 189)', () => {
  it.each([0, 1, 2, 3])('the cliff on the side its heading leans to: round by the other (turn %i)', (q) => {
    // A Nain north of Gaïa's middle, the cliff's foot leaving no room north of her. Before: turned to and fro at one spot
    // for good (900).
    const r = walk(q, (_x, y) => y < 38, 'nain', 1, 39.6);
    expect(r.t).toBeLessThan(200);
    expect(r.deepest).toBeLessThanOrEqual(0.05);
    expect(of(r)).toEqual(of(walk(0, (_x, y) => y < 38, 'nain', 1, 39.6)));
  });

  it.each([0, 1, 2, 3])('a lane narrower than it by her: squeezes by, held near her by the cliff (turn %i)', (q) => {
    // Cliffs north and south of her (y < 39, y >= 43): 0.4 short for a Nain. Before: 900.
    const lane = (_x: number, y: number) => y < 39 || y >= 43;
    const r = walk(q, lane);
    expect(r.t).toBeLessThan(250);
    expect(r.deepest).toBeLessThanOrEqual(0.45);
    expect(of(r)).toEqual(of(walk(0, lane)));
  });

  it('a crowd of 24 Nains with no room north of her: all through', () => {
    // Before: 900, one left turned to and fro.
    const at = [0, 1, 2, 3].map((q) => of(walk(q, (_x, y) => y < 38, 'nain', 24, 39.6)));
    for (const r of at) expect(r).toEqual(at[0]);
    expect(at[0].t).toBeLessThan(300);
  });

  it('room on both sides, as before: the side the heading leans to, never into her', () => {
    expect(walk(0, () => false).deepest).toBeLessThanOrEqual(0.05);
  });

  it('the same game twice: the same fingerprint', () => {
    const lane = (_x: number, y: number) => y < 39 || y >= 43;
    expect(fingerprint(walk(1, lane, 'esprit', 12).w)).toBe(fingerprint(walk(1, lane, 'esprit', 12).w));
  });
});

describe('round a fixed body: ramps and buildings (Fable review of 9db9dab7)', () => {
  /** A ramp up east over x 32..35, rows 39..44, the plateau from x 36; Gaïa summoning at (34, 40.5); a Nain from (24, 39.6) to (44, 40.5): turned `q` quarters. */
  function ramp(q: number) {
    const map = ground(q, (x) => x >= 36);
    const DIRS: Dir[] = ['E', 'S', 'W', 'N'];
    for (let y = 39; y < 45; y++)
      for (let x = 32; x < 36; x++) {
        let [tx, ty] = [x, y];
        for (let k = 0; k < q; k++) [tx, ty] = [N - 1 - ty, tx];
        map.ramp[ty * N + tx] = DIRS[q];
        map.rampStep[ty * N + tx] = 35 - x;
      }
    const w = new World(map, 2);
    const g = w.spawn('gaia', 0, ...turn(34 * FP, 40.5 * FP, q));
    g.queue.push('esprit');
    g.trainLeft = 1e9;
    const u = w.spawn('nain', 0, ...turn(24 * FP, 39.6 * FP, q));
    const [x, y] = turn(44 * FP, 40.5 * FP, q);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x, y }]);
    let t = 0;
    for (; t < 700 && u.order; t++) w.step([]);
    return { t, at: [u.x, u.y].map((v) => Math.round(v / FP)) };
  }

  it.each([0, 1, 2, 3])('a god on a free ramp: round her on the ramp (turn %i)', (q) => {
    // A first version took each ramp tile for a level of its own: no room on the ramp, stood there for good. Before
    // backlog 189: 155 ticks.
    const r = ramp(q);
    expect(r.t).toBeLessThan(200);
    expect(r.t).toBe(ramp(0).t);
  });

  /** The cliff at y < 38, a Puits by its corner at (34, 41), Gaïa summoning at (34, 40.5), an Esprit from (26, 40.1) to (42, 40.5). */
  function puits(q: number) {
    const w = new World(ground(q, (_x, y) => y < 38), 2);
    const [px, py] = turn(35.5 * FP, 42.5 * FP, q);
    w.spawn('puitsdivin', 0, px - (3 * FP) / 2, py - (3 * FP) / 2);
    const g = w.spawn('gaia', 0, ...turn(34 * FP, 40.5 * FP, q));
    g.queue.push('esprit');
    g.trainLeft = 1e9;
    const u = w.spawn('esprit', 0, ...turn(26 * FP, 40.1 * FP, q));
    const [x, y] = turn(42 * FP, 40.5 * FP, q);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x, y }]);
    let t = 0;
    for (; t < 700 && u.order; t++) w.step([]);
    return t;
  }

  it.each([0, 1, 2, 3])("a Puits by her south side, the cliff's foot by her north: through (turn %i)", (q) => {
    // A first version read one spot beside her, by the Puits' corner: sent south, then north, at every tick for good.
    // Before backlog 189: 107 ticks.
    expect(puits(q)).toBeLessThan(150);
    expect(puits(q)).toBe(puits(0));
  });
});

describe("a god's troop on its own plateau (backlog 189)", () => {
  it.each([0, 1, 2, 3])('never on the plateau across a gap of 1 or 2 tiles (turn %i)', (q) => {
    let [n, across] = [0, 0];
    for (const gap of [1, 2]) {
      const w = new World(ground(q, (_x, y) => y < 40 || y >= 40 + gap), 2);
      for (const god of ['gaia', 'thor', 'odin', 'frigg']) {
        const g = w.spawn(god, 0, 0, 0);
        for (let gx = 30; gx <= 50; gx += 0.5)
          for (const gy of [37.5, 38, 38.5, 39, 39.5]) {
            [g.x, g.y] = turn(gx * FP, gy * FP, q);
            const u = w.spawnBeside('esprit', g);
            w.entities.delete(u.id);
            n++;
            const tile = (e: { x: number; y: number }) => Math.floor(e.y / FP) * N + Math.floor(e.x / FP);
            if (!w.grid.nearestDoors([tile(g)], (i) => i === tile(u)).length) across++;
          }
        w.entities.delete(g.id);
      }
    }
    // Before: 42 of 1 640 across.
    expect(n).toBe(1640);
    expect(across).toBe(0);
  });
});
