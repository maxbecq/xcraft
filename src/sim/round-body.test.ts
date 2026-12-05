import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { type Entity, World } from './world';

/**
 * A body that is not pushed (a god summoning, équilibreur 24/11) is walked round, not pressed at: an Esprit sent into the
 * Puits from behind Gaïa summoning stood there for good, sent straight back each tick (05/12).
 */
const N = 80;
/** A map N wide, the tiles `high` (as at turn 0) a level up with no ramp, turned `q` quarters. */
const ground = (q = 0, high: (x: number, y: number) => boolean = () => false): GameMap => {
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
const flat = () => ground();
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
/** The Puits at (40.5, 40.5), the god at (34, 40.5) summoning, the walker at (28, 40.5 + dy): all turned `q` quarters. */
function scene(q: number, god = 'gaia', dy = 0) {
  const w = new World(flat(), 2);
  // Placed by its corner (spawn): its middle turned, the corner a tile and a half before it.
  const [px, py] = turn(40.5 * FP, 40.5 * FP, q);
  const puits = w.spawn('puitsdivin', 0, px - (3 * FP) / 2, py - (3 * FP) / 2);
  const g = w.spawn(god, 0, ...turn(34 * FP, 40.5 * FP, q));
  g.queue.push((g.def as { trains: string[] }).trains[0]);
  g.trainLeft = 1e9;
  const e = w.spawn('esprit', 0, ...turn(28 * FP, (40.5 + dy) * FP, q));
  return { w, puits, g, e };
}
function enter(s: ReturnType<typeof scene>): number {
  s.w.setOrder(s.e, { kind: 'enter', target: s.puits.id });
  let t = 0;
  for (; t < 600 && !s.e.inside; t++) s.w.step([]);
  return t;
}

describe('a body that is not pushed is walked round', () => {
  it.each([0, 1, 2, 3])('an Esprit behind Gaïa summoning gets into the Puits as soon as with her away (turn %i)', (q) => {
    const s = scene(q);
    const [gx, gy] = [s.g.x, s.g.y];
    // With nothing in the way: 63 ticks. Before: never (600).
    expect(enter(s)).toBeLessThanOrEqual(70);
    // Summoning, she stood where she was.
    expect([s.g.x, s.g.y]).toEqual([gx, gy]);
  });

  it('the same ticks at the four turns, a little off her middle too', () => {
    for (const dy of [0, 0.3, -0.3, 1]) {
      const at = [0, 1, 2, 3].map((q) => enter(scene(q, 'gaia', dy)));
      expect(new Set(at).size, `dy ${dy}: ${at}`).toBe(1);
      expect(at[0]).toBeLessThanOrEqual(70);
    }
  });

  it.each(['thor', 'hades', 'athena'])('so round %s summoning', (god) => {
    expect(enter(scene(0, god))).toBeLessThanOrEqual(70);
  });

  it('a walk past her too, nearly as soon as with her away', () => {
    const walk = (away: boolean) => {
      const s = scene(0);
      if (away) s.w.entities.delete(s.g.id);
      s.w.step([{ player: 0, kind: 'move', ids: [s.e.id], x: 37 * FP, y: 40.5 * FP }]);
      let t = 0;
      for (; t < 600 && s.e.order; t++) s.w.step([]);
      return t;
    };
    expect(walk(false)).toBeLessThanOrEqual(walk(true) + 10);
  });

  it('an idle unit she pushes does not go round her', () => {
    const s = scene(0);
    const idle: Entity = s.e;
    // Overlapping her, no order: sent straight out, along the line from her middle.
    [idle.x, idle.y] = [s.g.x - FP, s.g.y];
    s.w.step([]);
    expect(idle.y).toBe(s.g.y);
    expect(idle.x).toBeLessThan(s.g.x - FP);
  });

  it('two worlds, the same orders: the same fingerprint at every tick', () => {
    const play = () => {
      const s = scene(1, 'gaia', 0.3);
      s.w.setOrder(s.e, { kind: 'enter', target: s.puits.id });
      const prints: number[] = [];
      for (let t = 0; t < 90; t++) {
        s.w.step([]);
        prints.push(fingerprint(s.w));
      }
      return prints;
    };
    expect(play()).toEqual(play());
  });

  // Fable review of 48bfe7b0: a side shut by a building or a cliff.
  /** Gaïa summoning at (34, 40.5), a Puits (3 tiles, by its corner at turn 0) at each of `puits`, on `high` ground. */
  function walkPast(q: number, puits: [number, number][], high?: (x: number, y: number) => boolean, walkers: [number, number][] = [[26, 40.5]], owner = 0) {
    const w = new World(ground(q, high), 2);
    for (const [cx, cy] of puits) {
      const [px, py] = turn((cx + 1.5) * FP, (cy + 1.5) * FP, q);
      w.spawn('puitsdivin', 0, px - (3 * FP) / 2, py - (3 * FP) / 2);
    }
    const g = w.spawn('gaia', 0, ...turn(34 * FP, 40.5 * FP, q));
    g.queue.push('esprit');
    g.trainLeft = 1e9;
    const u = walkers.map(([x, y]) => w.spawn('esprit', owner, ...turn(x * FP, y * FP, q)));
    w.step([{ player: owner, kind: 'move', ids: u.map((e) => e.id), x: turn(42 * FP, 40.5 * FP, q)[0], y: turn(42 * FP, 40.5 * FP, q)[1] }]);
    let [t, deepest] = [0, 0];
    for (; t < 600 && u.some((e) => e.order); t++) {
      w.step([]);
      for (const e of u) deepest = Math.max(deepest, g.radius + e.radius - Math.hypot(e.x - g.x, e.y - g.y));
    }
    return { t, deepest: deepest / FP, moved: g.x !== turn(34 * FP, 40.5 * FP, q)[0] || g.y !== turn(34 * FP, 40.5 * FP, q)[1] };
  }
  const OK = 0.01; // tiles into her body at most

  it.each([0, 1, 2, 3])('two Puits against her north side: round by the south, never through her (turn %i)', (q) => {
    // Before: 2.06 tiles of 2.35 into her, through in 77 ticks.
    const r = walkPast(q, [[30, 37], [33, 37]]);
    expect(r.deepest).toBeLessThanOrEqual(OK);
    expect(r.moved).toBe(false);
    expect(r.t).toBeLessThan(200);
    expect(r).toEqual(walkPast(0, [[30, 37], [33, 37]]));
  });

  it('in a lane, Puits north and south of her: never through her', () => {
    // Before: 1.28 tiles into her.
    const r = walkPast(0, [[30, 37], [33, 37], [30, 42], [33, 42]]);
    expect(r.deepest).toBeLessThanOrEqual(OK);
  });

  it.each([0, 1, 2, 3])('a cliff against her north side: round by the south (turn %i)', (q) => {
    // Before: stood 600 ticks at (31.84, 39.85), the south open.
    const r = walkPast(q, [], (_x, y) => y < 39);
    expect(r.deepest).toBeLessThanOrEqual(OK);
    expect(r.t).toBeLessThan(200);
    expect(r).toEqual(walkPast(0, [], (_x, y) => y < 39));
  });

  it('a group, and a foe: round her, never through her', () => {
    const group: [number, number][] = [[26, 40.5], [26, 39.5], [26, 41.5], [25, 40], [25, 41], [24, 40.5]];
    for (const owner of [0, 1]) {
      const r = walkPast(0, [[30, 37], [33, 37]], undefined, group, owner);
      // Pushed against her by the others after her own push in the tick (separate, pair by pair), a body may end a tick a
      // little into her, out again at the next. Before: 2.09 tiles, through her. Her radius at 1.6 (the gods at 80 %,
      // 05/12): 0.18 at most, over five ticks, out by the sixth.
      expect(r.deepest, `owner ${owner}`).toBeLessThanOrEqual(0.2);
      expect(r.t, `owner ${owner}`).toBeLessThan(300);
    }
  });

  it.each([12, 16, 20, 24])('%i Esprits past her against a cliff: none stuck, the same at the four turns', (n) => {
    // Rows of four behind her, the cliff along her north side: two of them, one going round by the north and the other
    // by the south, each turned toward the other, stood pressed together for good (900 ticks, at 16 and 20; 05/12).
    const block: [number, number][] = Array.from({ length: n }, (_, i) => [26 - (i % 4), 39.6 + Math.floor(i / 4) * 0.9]);
    const r = walkPast(0, [], (_x, y) => y < 39, block);
    expect(r.t).toBeLessThan(250);
    // A crowd pressed on her by the rows behind, after her own push in the tick, is a little into her for a second or
    // two (0.19 to 0.37 tiles measured, of 1.95), never through her.
    expect(r.deepest).toBeLessThanOrEqual(0.45);
    expect(r.moved).toBe(false);
    for (const q of [1, 2, 3]) expect(walkPast(q, [], (_x, y) => y < 39, block)).toEqual(r);
  });

  it.each([0, 1, 2, 3])('a Nain alone, the cliff close on her north side: round by the south (turn %i)', (q) => {
    // Fable review: the side shut and turned by shove, turned back by the count during its slow turn, and on for good.
    const w = new World(ground(q, (_x, y) => y < 38), 2);
    const g = w.spawn('gaia', 0, ...turn(34 * FP, 40.5 * FP, q));
    g.queue.push('esprit');
    g.trainLeft = 1e9;
    const u = w.spawn('nain', 0, ...turn(26 * FP, 40.1 * FP, q));
    const [tx, ty] = turn(42 * FP, 40.5 * FP, q);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: tx, y: ty }]);
    let t = 0;
    for (; t < 900 && u.order; t++) w.step([]);
    expect(t).toBeLessThan(250);
  });

  it('a walker on her very middle is sent out, not turned', () => {
    const s = scene(0);
    [s.e.x, s.e.y] = [s.g.x, s.g.y];
    s.w.step([{ player: 0, kind: 'move', ids: [s.e.id], x: 20 * FP, y: 40.5 * FP }]);
    for (let t = 0; t < 30; t++) s.w.step([]);
    expect(Math.hypot(s.e.x - s.g.x, s.e.y - s.g.y)).toBeGreaterThanOrEqual(s.g.radius + s.e.radius - OK * FP);
  });
});

