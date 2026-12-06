import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { type Entity, type Order, World } from './world';

/**
 * The magic box (05/12, 0.9.232: « ça ne permet pas de les regrouper »): a group keeps its formation only when it is
 * compact and sent outside the box round it; spread out, or sent inside itself, it gathers round the point.
 */
const N = 80;
const flat = (): GameMap => ({ width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) });
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const back = (x: number, y: number, q: number) => turn(x, y, (4 - q) % 4);
/** Légionnaires at these tiles' middles (turn 0), turned `q` quarters. */
function group(q: number, at: [number, number][]) {
  const w = new World(flat(), 2);
  const u = at.map(([x, y]) => w.spawn('legionnaire', 0, ...turn((x + 0.5) * FP, (y + 0.5) * FP, q)));
  return { w, u };
}
/** The move's points each unit is given, turned back to turn 0, in tiles. */
function points(w: World, u: Entity[], kind: 'move' | 'attack' | 'patrol', x: number, y: number, q: number): [number, number][] {
  const [cx, cy] = turn(x * FP, y * FP, q);
  w.step([{ player: 0, kind, ids: u.map((e) => e.id), x: cx, y: cy } as never]);
  return u.map((e) => {
    const o = e.order as Extract<Order, { x: number }>;
    const [px, py] = back(o.x, o.y, q);
    return [px / FP, py / FP];
  });
}
/** Six Légionnaires 3 tiles from their middle (20.5, 20.5): within the 4 tiles that kept them so before. */
const SPREAD: [number, number][] = [[17, 20], [23, 20], [20, 17], [20, 23], [18, 18], [22, 22]];
/** Six in a tight block, a tile apart. */
const TIGHT: [number, number][] = [[19, 20], [20, 20], [21, 20], [19, 21], [20, 21], [21, 21]];
const far = (p: [number, number][], x: number, y: number) => Math.max(...p.map(([px, py]) => Math.hypot(px - x, py - y)));

describe('the magic box', () => {
  it.each([0, 1, 2, 3])('six spread over 6 tiles, sent far: they gather round the point (turn %i)', (q) => {
    const { w, u } = group(q, SPREAD);
    const p = points(w, u, 'move', 50, 50, q);
    // A block of 3 by 2 a tile apart round it; before, each 3 tiles off as they stood.
    expect(far(p, 50, 50)).toBeLessThanOrEqual(1.2);
    for (let t = 0; t < 400 && u.some((e) => e.order); t++) w.step([]);
    expect(u.every((e) => !e.order)).toBe(true);
    const end = u.map((e) => back(e.x, e.y, q).map((v) => v / FP) as [number, number]);
    expect(far(end, 50, 50)).toBeLessThan(2);
  });

  it.each([0, 1, 2, 3])('a tight block sent outside itself keeps its formation (turn %i)', (q) => {
    const { w, u } = group(q, TIGHT);
    const p = points(w, u, 'move', 50, 50.5, q);
    TIGHT.forEach(([x, y], i) => {
      expect(p[i][0] - 50).toBeCloseTo(x + 0.5 - 20.5, 3);
      expect(p[i][1] - 50.5).toBeCloseTo(y + 0.5 - 21, 3);
    });
  });

  it.each([0, 1, 2, 3])('a tight group sent inside itself gathers on the point (turn %i)', (q) => {
    // An L, every unit within 1.4 tiles of its middle: compact.
    const { w, u } = group(q, [[19, 20], [20, 20], [21, 20], [19, 21], [19, 22], [20, 22]]);
    // On its corner unit: a block of 3 by 2 round it. Before, the L moved whole, a unit 1.6 tiles off.
    const p = points(w, u, 'move', 19.5, 20.5, q);
    expect(far(p, 19.5, 20.5)).toBeLessThanOrEqual(1.2);
  });

  it.each(['attack', 'patrol'] as const)('an attack-move and a patrol inside the group: all on the point (%s)', (kind) => {
    for (const q of [0, 1, 2, 3]) {
      const { w, u } = group(q, SPREAD);
      const p = points(w, u, kind, 21, 21, q);
      for (const [x, y] of p) expect([x, y]).toEqual([21, 21]);
    }
  });

  it.each(['attack', 'patrol'] as const)('a tight group, an attack-move or a patrol inside it: all on the point (%s)', (kind) => {
    for (const q of [0, 1, 2, 3]) {
      const { w, u } = group(q, [[19, 20], [20, 20], [21, 20], [19, 21], [19, 22], [20, 22]]);
      // Between bodies (on one, its order ends in the tick).
      const p = points(w, u, kind, 20.5, 21.5, q);
      for (const [x, y] of p) expect([x, y]).toEqual([20.5, 21.5]);
    }
  });

  it.each([0, 1, 2, 3])('two in a line 3 tiles apart, a click half a tile beside them: they gather (turn %i)', (q) => {
    // Compact (1.5 tiles from their middle); the box round their bodies alone was 0.75 tiles thick (Fable review).
    const { w, u } = group(q, [[18, 20], [21, 20]]);
    const p = points(w, u, 'move', 20, 21, q);
    expect(Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])).toBeLessThanOrEqual(1.01);
  });

  it('an order queued back to where the group stood keeps its formation', () => {
    const { w, u } = group(0, TIGHT);
    const ids = u.map((e) => e.id);
    w.step([{ player: 0, kind: 'move', ids, x: 50 * FP, y: 50.5 * FP }]);
    // Queued, back to its own middle: judged from where it stands, it was inside the box and gathered askew.
    w.step([{ player: 0, kind: 'move', ids, x: 20.5 * FP, y: 21 * FP, queue: true } as never]);
    TIGHT.forEach(([x, y], i) => {
      const o = u[i].next.at(-1) as Extract<Order, { x: number }>;
      expect(o.x / FP).toBeCloseTo(x + 0.5, 3);
      expect(o.y / FP).toBeCloseTo(y + 0.5, 3);
    });
  });

  it('the same slots, turned, at the four turns', () => {
    const at = [0, 1, 2, 3].map((q) => {
      const { w, u } = group(q, SPREAD);
      return points(w, u, 'move', 50, 41, q);
    });
    for (const p of at) expect(p).toEqual(at[0]);
  });

  it('two worlds, the same orders: the same fingerprint at every tick', () => {
    const play = () => {
      const { w, u } = group(1, SPREAD);
      points(w, u, 'move', 50, 50, 1);
      const prints: number[] = [];
      for (let t = 0; t < 60; t++) {
        w.step([]);
        prints.push(fingerprint(w));
      }
      return prints;
    };
    expect(play()).toEqual(play());
  });
});
