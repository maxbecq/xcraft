import { describe, expect, it } from 'vitest';
import { FP } from './fixed';
import { createMatch } from './setup';

/**
 * Point 150 (nuit du 01/12): a walker set exactly on a tile's edge by a cliff, in the half away from its goal, took 296
 * ticks to set out on Origine and 109 on Les Ponts instead of 3. That was claude/sim-pinch-line (abandoned); main never
 * had it. Kept as a guard, from the four corners where the map turns into itself.
 */
describe('a walker set on a tile edge by a cliff sets out at once (point 150)', () => {
  const turn = (S: number, x: number, y: number, q: number): [number, number] => {
    for (let k = 0; k < q; k++) [x, y] = [S - y, x];
    return [x, y];
  };
  for (const [id, sx, sy, gx, gy] of [
    ['origine', 40960, 42496, 41856, 42112],
    ['les-ponts', 21888, 40960, 22272, 41983],
  ] as const) {
    it(`${id} (${sx},${sy}) to (${gx},${gy})`, () => {
      const done: number[] = [];
      for (const q of [0, 1, 2, 3]) {
        const w = createMatch(['humains', 'humains'], undefined, id);
        const g = w.grid;
        let turns = true;
        for (let y = 0; y < g.height && turns; y++) for (let x = 0; x < g.width; x++) if (g.open(x, y) !== g.open(g.width - 1 - y, x)) turns = false;
        if (q && !turns) continue;
        const S = w.map.width * FP;
        for (const type of ['serf', 'scarabee']) {
          const a = w.spawn(type, 0, ...turn(S, sx, sy, q));
          w.step([{ player: 0, kind: 'move', ids: [a.id], x: turn(S, gx, gy, q)[0], y: turn(S, gx, gy, q)[1] }]);
          let t = 0;
          for (; t < 60 && a.order; t++) w.step([]);
          expect(a.order, `${type} turn ${q}`).toBeNull();
          expect(t, `${type} turn ${q}`).toBeLessThan(10);
          done.push(t);
          w.entities.delete(a.id);
        }
      }
      expect(new Set(done).size).toBe(1);
    });
  }
});
