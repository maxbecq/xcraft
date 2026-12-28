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

  it('closes the whole round: every pocket tile floored, under the bridges too, none of the void beyond them', () => {
    for (const p of s.pockets) for (const k of p) expect(s.floor[k]).toBe(1);
    const inP = new Set(s.pockets.flat());
    let bridged = 0;
    for (let k = 0; k < s.floor.length; k++) {
      if (!s.floor[k]) continue;
      if (map.chasm![k]) expect(inP.has(k)).toBe(true);
      if (map.arch?.[k]) bridged++;
    }
    expect(bridged).toBeGreaterThan(0);
    // every side of a pocket tile is floor: no edge onto the void inside
    for (const k of inP) for (const j of [k - 1, k + 1, k - W, k + W]) expect(s.floor[j]).toBe(1);
  });
});
