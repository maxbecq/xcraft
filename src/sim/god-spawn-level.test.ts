import { describe, expect, it } from 'vitest';
import { type Dir, type GameMap } from '../map';
import { FP } from './fixed';
import { World } from './world';

/**
 * A god's troops come out on its own level: any level was taken, and at a cliff's edge one summoning in four came out at
 * its foot or on top of it, across the cliff from the god (Fable review of claude/dieux-echelle, 05/12).
 */
const N = 80;
/** A map N wide, the rows above `edge` (as at turn 0) a level up with no ramp, turned `q` quarters. */
function cliff(q: number, edge: number): GameMap {
  const level = new Uint8Array(N * N);
  for (let y = 0; y < edge; y++)
    for (let x = 0; x < N; x++) {
      let [tx, ty] = [x, y];
      for (let k = 0; k < q; k++) [tx, ty] = [N - 1 - ty, tx];
      level[ty * N + tx] = 1;
    }
  return { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
}
const turn = (x: number, y: number, q: number): [number, number] => {
  for (let k = 0; k < q; k++) [x, y] = [N * FP - y, x];
  return [x, y];
};
const levelAt = (w: World, x: number, y: number) => w.grid.level(Math.floor(x / FP), Math.floor(y / FP));

describe("a god's troops come out on its level", () => {
  it.each([0, 1, 2, 3])('on top of a cliff or at its foot, every spot along it (turn %i)', (q) => {
    // The cliff along y = 42, the map's middle (40, 40) on top: the side the troops come out on (spawnBeside).
    let wrong = 0;
    let n = 0;
    const w = new World(cliff(q, 42), 2);
    for (const god of ['gaia', 'thor', 'odin', 'frigg']) {
      const g = w.spawn(god, 0, 0, 0);
      for (let gx = 30; gx <= 50; gx += 0.5) {
        for (const gy of [39.5, 40, 40.5, 43.5, 44, 44.5, 45]) {
          [g.x, g.y] = turn(gx * FP, gy * FP, q);
          if (!w.grid.open(Math.floor(g.x / FP), Math.floor(g.y / FP))) continue;
          const u = w.spawnBeside('esprit', g);
          w.entities.delete(u.id);
          n++;
          if (levelAt(w, u.x, u.y) !== levelAt(w, g.x, g.y)) wrong++;
        }
      }
      w.entities.delete(g.id);
    }
    // Before: 112 of 1148 across the cliff (116 at two of the turns).
    expect(n).toBeGreaterThan(1000);
    expect(wrong).toBe(0);
  });

  it('far from any cliff, where it always was', () => {
    // Toward the map's middle, a tile past the god's edge (on the line from her to it, the tile on its left).
    const w = new World(cliff(0, 0), 2);
    const g = w.spawn('gaia', 0, 30 * FP, 40 * FP);
    const u = w.spawnBeside('esprit', g);
    expect([u.x / FP, u.y / FP]).toEqual([32.5, 39.5]);
  });
});
