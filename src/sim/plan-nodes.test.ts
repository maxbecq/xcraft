import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { type Entity, World } from './world';

/**
 * Backlog 152 (worst tick at six AIs, nuit du 21/12): a search's count does not tell its work. Units sent one by one
 * across a map of winding paths each searched a road of thousands of nodes, all in the tick of their orders. The
 * tick's planning now stops at so many nodes (planIn): the others wait their turn and set out in the next ticks, the
 * same from every quarter turn of the map.
 */
const N = 96;
const turnPoint = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const turnTile = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return [x, y];
};
/** Walls a level up, no ramp: rows every 8 tiles, open at one end then the other (a road winding up the map). */
function winding(q: number): GameMap {
  const level = new Uint8Array(N * N);
  for (let y = 8; y < N - 4; y += 8)
    for (let x = 0; x < N; x++) {
      const gap = (y / 8) % 2 ? x >= N - 4 : x < 4;
      if (gap) continue;
      const [tx, ty] = turnTile(x, y, q);
      level[ty * N + tx] = 1;
    }
  return { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
}

function scene(q: number) {
  const w = new World(winding(q), 2);
  // Sixteen units in a row at the foot, 5 tiles apart: none borrows another's road (pathFor lends within 2 tiles).
  const u: Entity[] = [];
  for (let i = 0; i < 16; i++) u.push(w.spawn('legionnaire', 0, ...turnPoint((6 + 5 * i) * FP + FP / 2, (N - 2) * FP + FP / 2, q)));
  w.step([]);
  // Each to its own spot at the top, 5 tiles apart: no goal near another's.
  const cmds = u.map((e, i) => {
    const [x, y] = turnPoint((6 + 5 * i) * FP + FP / 2, 3 * FP + FP / 2, q);
    return { player: 0, kind: 'move' as const, ids: [e.id], x, y };
  });
  const nodes: number[] = [];
  const set: number[] = [];
  for (let t = 0; t < 40; t++) {
    const n0 = w.grid.nodes;
    w.step(t === 0 ? cmds : []);
    nodes.push(w.grid.nodes - n0);
    set.push(u.filter((e) => e.path.length > 0).length);
  }
  return { nodes, set, at: u.map((e) => turnPoint(e.x, e.y, (4 - q) % 4)) };
}

describe('the tick\'s planning stops at so many search nodes', () => {
  it('long roads spread over the next ticks, every unit on its way within a second, the same from every turn', () => {
    const ends = [0, 1, 2, 3].map(scene);
    const { nodes, set } = ends[0];
    const all = nodes.reduce((a, b) => a + b, 0);
    const most = Math.max(...nodes);
    // One road is thousands of nodes; all sixteen in one tick were sixteen of them.
    expect(all / 16).toBeGreaterThan(2_000);
    expect(most).toBeLessThan(all / 3);
    expect(set[19]).toBe(16);
    for (const q of [1, 2, 3]) {
      expect(ends[q].nodes, `turn ${q}`).toEqual(nodes);
      expect(ends[q].at, `turn ${q}`).toEqual(ends[0].at);
    }
  }, 60_000);

  it('a player\'s own share still goes once another\'s long roads spent the tick\'s', () => {
    const w = new World(winding(0), 2);
    const u: Entity[] = [];
    for (let i = 0; i < 16; i++) u.push(w.spawn('legionnaire', 0, (6 + 5 * i) * FP + FP / 2, (N - 2) * FP + FP / 2));
    // Player 1's unit, last in the entities' order, a short walk on the top row.
    const other = w.spawn('legionnaire', 1, 10 * FP + FP / 2, 2 * FP + FP / 2);
    w.step([]);
    const cmds = u.map((e, i) => ({ player: 0, kind: 'move' as const, ids: [e.id], x: (6 + 5 * i) * FP + FP / 2, y: 3 * FP + FP / 2 }));
    cmds.push({ player: 1, kind: 'move' as const, ids: [other.id], x: 40 * FP + FP / 2, y: 2 * FP + FP / 2 });
    w.step(cmds);
    // Player 0's sixteen roads went past the tick's nodes; player 1's walk planned in that very tick all the same.
    expect(w.planning.nodes).toBeGreaterThanOrEqual(10_000);
    expect(u.filter((e) => e.path.length > 0).length).toBeLessThan(16);
    expect(other.path.length).toBeGreaterThan(0);
  });
});
