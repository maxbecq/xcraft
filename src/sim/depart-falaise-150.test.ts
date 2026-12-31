import { describe, expect, it } from 'vitest';
import { createMatch } from './setup';

/**
 * Point 150 (nuit du 01/12): a walker set exactly on a tile's edge by a cliff, in the half away from its goal, took 296
 * ticks to set out on Origine and 109 on Les Ponts instead of 3. That was claude/sim-pinch-line (abandoned); main never
 * had it. Kept as a guard, on the maps as they are (their starts do not turn into each other, so no quarter turns here).
 */
describe('a walker set on a tile edge by a cliff sets out at once (point 150)', () => {
  for (const [id, sx, sy, gx, gy] of [
    ['origine-remastered', 40960, 42496, 41856, 42112],
    ['les-ponts', 21888, 40960, 22272, 41983],
  ] as const) {
    it.each(['serf', 'scarabee'])(`${id} (${sx},${sy}) to (${gx},${gy}), a %s`, (type) => {
      const w = createMatch(['humains', 'humains'], undefined, id);
      const a = w.spawn(type, 0, sx, sy);
      w.step([{ player: 0, kind: 'move', ids: [a.id], x: gx, y: gy }]);
      let t = 0;
      for (; t < 60 && a.order; t++) w.step([]);
      expect(a.order).toBeNull();
      expect(t).toBeLessThan(10);
    });
  }
});
