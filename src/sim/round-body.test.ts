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
const flat = (): GameMap => ({ width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) });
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
});
