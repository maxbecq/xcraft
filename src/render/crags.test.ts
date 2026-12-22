import { describe, expect, it } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { crags, drawRock } from './crags';

describe('the rocks of the chasm walls (Les Ponts)', () => {
  const map = buildMap(MAPS['les-ponts'], 2, 'violet');
  const { rocks, hollow, dark } = crags(map);
  const all = [...rocks.values()].flat();

  it('stand on land tiles, of very different widths', () => {
    expect(all.length).toBeGreaterThan(40);
    for (const i of rocks.keys()) expect(map.chasm![i] || map.arch![i]).toBeFalsy();
    const wide = all.map((r) => r.wide);
    expect(Math.max(...wide) / Math.min(...wide)).toBeGreaterThan(3);
  });

  it('stay under the ground and off the bridges', () => {
    const near = (x: number, z: number) => map.arch![Math.floor(z) * map.width + Math.floor(x)];
    for (const rock of all) {
      drawRock(rock, 0, false, (p) => {
        for (const [x, y, z] of p) {
          expect(y).toBeLessThanOrEqual(0);
          // Above the bridges' own rock: no point of one in a bridge.
          if (y > -1.2) expect(near(x, z)).toBeFalsy();
        }
      });
    }
  });

  it('leave the wall by a bridge as light as it was', () => {
    for (let i = 0; i < map.arch!.length; i++) if (map.arch![i]) for (const at of [hollow, dark]) expect(at((i % map.width) + 0.5, Math.floor(i / map.width) + 0.5)).toBe(0);
  });
});
