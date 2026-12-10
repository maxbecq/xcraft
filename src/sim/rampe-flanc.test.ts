import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { World } from './world';

/**
 * A ramp up north over x 47..49, rows 21..24, the plateau above row 21 (as on L'Anneau, where an AI's third base sat at
 * 47,9): a way whose straight line to its goal runs along the ramp's west side, inside the band a body keeps off the
 * cliff beside it. The worker held at the ramp's foot was given that line at every plan: Emplacement inaccessible.
 */
const N = 64;
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const tile = (x: number, y: number, q: number): number => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return y * N + x;
};
function scene(q: number, from: [number, number], kind: 'move' | 'build') {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  for (let y = 0; y < 21; y++) for (let x = 0; x < N; x++) map.level[tile(x, y, q)] = 1;
  for (let y = 21; y < 25; y++)
    for (let x = 47; x < 50; x++) {
      map.ramp[tile(x, y, q)] = (['N', 'E', 'S', 'W'] as Dir[])[q];
      map.rampStep[tile(x, y, q)] = y - 21;
    }
  const w = new World(map, 2);
  w.players[0].minerals = 10_000;
  w.players[0].energy = 10_000;
  const u = w.spawn('serf', 0, ...turn(from[0] * FP, from[1] * FP, q));
  // The goal straight up the ramp's west side; to build, a Conseil (4 by 4) at 47,9, whose south side holds that point.
  const [gx, gy] = turn(47 * FP, 13 * FP, q);
  const [ax, ay] = [tile(47, 9, q), tile(50, 12, q)].map((t) => [t % N, Math.floor(t / N)]);
  const [sx, sy] = [Math.min(ax[0], ay[0]), Math.min(ax[1], ay[1])];
  w.step([kind === 'move' ? { player: 0, kind: 'move', ids: [u.id], x: gx, y: gy } : { player: 0, kind: 'build', ids: [u.id], type: 'conseil', tx: sx, ty: sy }]);
  let [t, failed] = [0, 0];
  for (; t < 900 && u.order?.kind === kind; t++) {
    w.step([]);
    failed += w.events.filter((e) => e.text === 'Emplacement inaccessible.').length;
  }
  return { t, failed, gap: Math.hypot(u.x - gx, u.y - gy) / FP, print: fingerprint(w) };
}

describe('a way up a ramp along its cliff side (L\'Anneau, 47,9)', () => {
  it.each([0, 1, 2, 3])('walks up the ramp to its goal from the ramp foot\'s corner (turn %i)', (q) => {
    const r = scene(q, [47.01, 25.38], 'move');
    expect(r.gap).toBeLessThan(0.6);
    expect(r.t).toBe(scene(0, [47.01, 25.38], 'move').t);
  });
  it.each([0, 1, 2, 3])('and from the west along the foot (turn %i)', (q) => {
    const r = scene(q, [36.5, 25.5], 'move');
    expect(r.gap).toBeLessThan(0.6);
    expect(r.t).toBe(scene(0, [36.5, 25.5], 'move').t);
  });
  it.each([0, 1, 2, 3])('a worker sent to build up there gets there (turn %i)', (q) => {
    const r = scene(q, [47.01, 25.38], 'build');
    expect(r.failed).toBe(0);
    expect(r.t).toBe(scene(0, [47.01, 25.38], 'build').t);
  });
  it('plays the same twice', () => {
    expect(scene(0, [36.5, 25.5], 'build').print).toBe(scene(0, [36.5, 25.5], 'build').print);
  });
});
