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
      // Never more than 0.6 under the ground there (2.35 over it in the trial), and about 0.1 a frame at the fastest
      // flyer's 3.1 tiles a second, 30 frames a second, at the highest cliffs: a slope under 1.
      expect(low).toBeGreaterThan(-0.6);
      expect(steep).toBeLessThan(1);
    });
  it('is at its own height again 4 tiles from a cliff, on either side', () => {
    const map = buildMap(MAPS['l-anneau-remastered']);
    for (const y of [30.5, 38, 46, 54.5]) expect(flyOver(map, 31.5, y, 2.35) - heightAt(map, 31.5, y)).toBeCloseTo(2.35, 2);
    expect(heightAt(map, 31.5, 38) - heightAt(map, 31.5, 46)).toBeCloseTo(1.25, 2);
  });
});
