import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

/** Adrien's mail of 22/12: the bugs of every side, then the Dieux. */
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

/** A match over a map with chasms, and a tile of one with void all round it, 3 tiles off. */
function voids(): { w: World; vx: number; vy: number; ground: [number, number] } {
  const w = createMatch(['dieux', 'humains'], undefined, 'les-ponts');
  const { width, height, chasm } = w.map;
  const deep = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!chasm![(y + dy) * width + x + dx]) return false;
    return true;
  };
  for (let y = 4; y < height - 4; y++)
    for (let x = 4; x < width - 4; x++)
      if (deep(x, y, 1)) {
        // The open tile nearest to it.
        const [gx, gy] = w.grid.nearestOpen(x, y);
        return { w, vx: x * FP + FP / 2, vy: y * FP + FP / 2, ground: [gx * FP + FP / 2, gy * FP + FP / 2] };
      }
  throw new Error('no chasm');
}

describe('522: a flyer sent over the void', () => {
  it('goes there, and stays', () => {
    const { w, vx, vy, ground } = voids();
    const drake = w.spawn('drake', 0, ground[0], ground[1]);
    for (const kind of ['move', 'smart', 'attack'] as const) {
      w.placeAt(drake, ground[0], ground[1]);
      w.step([{ player: 0, kind, ids: [drake.id], x: vx, y: vy }]);
      run(w, 6);
      expect(drake.order, kind).toBeNull();
      expect(Math.hypot(drake.x - vx, drake.y - vy), kind).toBeLessThan(FP / 2);
      run(w, 5);
      expect(Math.hypot(drake.x - vx, drake.y - vy), kind).toBeLessThan(FP / 2);
    }
  });
});
