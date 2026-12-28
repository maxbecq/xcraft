import { describe, expect, it } from 'vitest';
import { flyOver, heightAt } from './map';
import { buildMap, MAPS } from './maps';

/** The trial's flyers (backlog 707, map.ts flyField) over every map: never near the ground, never a step at a cliff. */
describe('flyField', () => {
  for (const id of Object.keys(MAPS))
    it(`${id}: flyers stay over the ground and climb gently`, () => {
      const map = buildMap(MAPS[id]);
      let [low, steep] = [Infinity, 0];
      for (let y = 0; y < map.height; y += 0.25)
        for (let x = 0; x < map.width; x += 0.25) {
          const f = flyOver(map, x, y, 0);
          low = Math.min(low, f - heightAt(map, x, y));
          steep = Math.max(steep, Math.abs(flyOver(map, x + 0.25, y, 0) - f) * 4, Math.abs(flyOver(map, x, y + 0.25, 0) - f) * 4);
        }
      // At most a level's fifth under the ground there (2.35 over it in the trial), and under 0.05 a frame at the
      // fastest flyer's 3.1 tiles a second, 30 frames a second: a slope under 0.48.
      expect(low).toBeGreaterThan(-0.6);
      expect(steep).toBeLessThan(0.48);
    });
});
