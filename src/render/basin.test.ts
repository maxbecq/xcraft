import { describe, expect, it } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { BASIN_DEPTH, basinShape } from './basin';

describe('the sunken floors of the Astéroïdes (backlog 591)', () => {
  const map = buildMap(MAPS.asteroides, 2, 'asteroides');
  const before = { chasm: Array.from(map.chasm!), level: Array.from(map.level), arch: Array.from(map.arch ?? []) };
  const s = basinShape(map);
  const W = map.width;

  it('takes the closed pocket by each starting base, the two alike', () => {
    expect(s.pockets.length).toBe(2);
    expect(s.pockets[0].length).toBe(s.pockets[1].length);
    for (const p of s.pockets) for (const k of p) expect(map.chasm![k]).toBe(1);
  });

  it('changes no tile of the map', () => {
    expect(Array.from(map.chasm!)).toEqual(before.chasm);
    expect(Array.from(map.level)).toEqual(before.level);
    expect(Array.from(map.arch ?? [])).toEqual(before.arch);
  });

  it('lies under the ground everywhere, nothing above the islands', () => {
    for (let i = 1; i < s.positions.length; i += 3) expect(s.positions[i]).toBeLessThan(-0.5);
    expect(Math.min(...Array.from(s.positions).filter((_, i) => i % 3 === 1))).toBeGreaterThan(-BASIN_DEPTH - 6);
  });

  it('leaves a breach at the bridges: no floor on a bridge nor beside one', () => {
    let n = 0;
    for (let k = 0; k < s.floor.length; k++) {
      if (!s.floor[k]) continue;
      n++;
      const x = k % W, y = Math.floor(k / W);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) expect(map.arch?.[(y + dy) * W + x + dx] ?? 0).toBe(0);
    }
    expect(n).toBeGreaterThan(500);
    // and most of each pocket is floored
    for (const p of s.pockets) expect(p.filter((k) => s.floor[k]).length / p.length).toBeGreaterThan(0.4);
  });
});
