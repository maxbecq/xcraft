import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { fingerprint } from './fingerprint';
import { World } from './world';

/**
 * Replay of 11/12: Thor summoning in the one gap between the Branche and the Asgaard, an Esprit sent into a Puits divin
 * through it went round him for 1 000 ticks (the way, found tile by tile, knows no bodies). Here a wall a level up across
 * the map, a gap at x 31..33 that Thor plugs and another at x 49..51: the walker takes the other one.
 */
const N = 64;
const tile = (x: number, y: number, q: number): number => {
  for (let k = 0; k < q; k++) [x, y] = [N - 1 - y, x];
  return y * N + x;
};
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
function scene(q: number, kind: 'move' | 'enter', summoning = true) {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  for (let x = 0; x < N; x++) if (Math.abs(x - 32) > 1 && Math.abs(x - 50) > 1) map.level[tile(x, 30, q)] = 1;
  const w = new World(map, 2);
  const thor = w.spawn('thor', 0, ...turn(32.5 * FP, 30.5 * FP, q));
  if (summoning) {
    thor.queue.push('nain');
    thor.trainLeft = 1e9;
  }
  const u = w.spawn('esprit', 0, ...turn(32.5 * FP, 36 * FP, q));
  const [gx, gy] = turn(32.5 * FP, 24 * FP, q);
  if (kind === 'move') w.step([{ player: 0, kind: 'move', ids: [u.id], x: gx, y: gy }]);
  else {
    w.players[0].minerals = w.players[0].energy = 10_000;
    const b = w.spawn('puitsdivin', 0, ...turn(32.5 * FP, 22.5 * FP, q));
    w.step([{ player: 0, kind: 'smart', ids: [u.id], x: b.x, y: b.y, target: b.id }]);
  }
  let t = 0;
  for (; t < 900 && u.order && !u.inside; t++) w.step([]);
  return { t, gap: Math.hypot(u.x - gx, u.y - gy) / FP, inside: u.inside, print: fingerprint(w) };
}

/** `n` Nains in rows of six sent from below the wall to above it, Gaïa summoning in the gap at x 31..33. */
function crowd(q: number, n = 24) {
  const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
  for (let x = 0; x < N; x++) if (Math.abs(x - 32) > 1 && Math.abs(x - 50) > 1) map.level[tile(x, 30, q)] = 1;
  const w = new World(map, 2);
  const gaia = w.spawn('gaia', 0, ...turn(32.5 * FP, 30.5 * FP, q));
  gaia.queue.push('esprit');
  gaia.trainLeft = 1e9;
  const us = Array.from({ length: n }, (_, i) => w.spawn('nain', 0, ...turn((29.5 + (i % 6)) * FP, (35 + Math.floor(i / 6)) * FP, q)));
  const [x, y] = turn(32.5 * FP, 22 * FP, q);
  w.step([{ player: 0, kind: 'move', ids: us.map((u) => u.id), x, y }]);
  let t = 0;
  for (; t < 2000 && us.some((u) => u.order); t++) w.step([]);
  return { t, above: us.filter((u) => turn(u.x, u.y, (4 - q) % 4)[1] < 30 * FP).length };
}

describe('round a god summoning in the one gap of its way (replay of 11/12)', () => {
  it.each([0, 1, 2, 3])('a walk takes the other gap (turn %i)', (q) => {
    const r = scene(q, 'move');
    expect(r.gap).toBeLessThan(1);
    expect(r.t).toBeLessThan(400);
    expect(r.t).toBe(scene(0, 'move').t);
  });
  it.each([0, 1, 2, 3])('an Esprit sent into a Puits divin too, its order no walk (turn %i)', (q) => {
    const r = scene(q, 'enter');
    // Not to the tick at every turn: into a Puits, Thor idle or not, the turns already differ by a few (62 and 74).
    expect(r.inside).not.toBe(0);
    expect(r.t).toBeLessThan(400);
  });
  it('through the gap when Thor stands there idle (pushed aside), as before', () => {
    expect(scene(0, 'move', false).t).toBeLessThan(scene(0, 'move').t);
  });
  it.each([0, 1, 2, 3])('a crowd of 24 Nains all get past Gaïa summoning in the gap (turn %i)', (q) => {
    // Fable review: two of them, their waypoint in her body dropped, aimed through the wall for good.
    const r = crowd(q);
    expect(r.above).toBe(24);
    expect(r.t).toBe(crowd(0).t);
  });
  it('plays the same twice', () => {
    expect(scene(0, 'enter').print).toBe(scene(0, 'enter').print);
  });
});
