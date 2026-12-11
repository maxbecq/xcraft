import { describe, expect, it } from 'vitest';
import { footprint, gatewaysOf } from '../gateways';
import { MAPS, buildMap } from '../maps';
import { airPath, crosses, inside } from './airway';
import { FP, ticks } from './fixed';
import { World } from './world';

const sanctuary = (id = 'sanctuaire') => buildMap(MAPS[id], Math.max(...MAPS[id].players));

describe('the great gateways flyers go round', () => {
  it('stand where the scenery draws them (sanctuaire: the arch mid-map, the portico at a base)', () => {
    const g = gatewaysOf(sanctuary());
    expect(g).toHaveLength(2);
    const arch = g.find((x) => x.round)!;
    const portico = g.find((x) => !x.round)!;
    // measured in game, the models' boxes: 10.8 by 3.9 round (46, 42.6), 9.5 by 3.7 round (18, 70.4)
    expect(footprint(arch).map((v) => +v.toFixed(1))).toEqual([40.6, 40.6, 51.4, 44.6]);
    expect(Math.abs(arch.x - 46) + Math.abs(arch.z - 42.6)).toBeLessThan(0.15);
    expect(Math.abs(portico.x - 18) + Math.abs(portico.z - 70.4)).toBeLessThan(0.15);
  });

  it('are none on a map that is no sanctuary', () => {
    const id = Object.keys(MAPS).find((k) => MAPS[k].biome !== 'sanctuaire')!;
    expect(gatewaysOf(buildMap(MAPS[id], 2))).toEqual([]);
  });

  it('are gone round by the shortest way, by their corners, and flown straight when out of the way', () => {
    const w = new World(sanctuary());
    const r = FP / 2;
    const path = airPath(w.airBlocks, r, 46 * FP, 50 * FP, 46 * FP, 35 * FP, 96 * FP, 96 * FP);
    expect(path.length).toBeGreaterThan(2);
    expect(path.slice(-2)).toEqual([46 * FP, 35 * FP]);
    const wide = w.airBlocks.map(([x0, y0, x1, y1]) => [x0 - r, y0 - r, x1 + r, y1 + r] as const);
    for (let i = 0, x = 46 * FP, y = 50 * FP; i < path.length; x = path[i], y = path[i + 1], i += 2) for (const b of wide) expect(crosses(b, x, y, path[i], path[i + 1])).toBe(false);
    expect(airPath(w.airBlocks, r, 30 * FP, 50 * FP, 30 * FP, 35 * FP, 96 * FP, 96 * FP)).toEqual([30 * FP, 35 * FP]);
  });

  it('keep a flyer out on its way across, and it gets there', () => {
    const w = new World(sanctuary());
    const f = w.spawn('coleoptere', 0, 46 * FP, 50 * FP);
    w.step([{ player: 0, kind: 'move', ids: [f.id], x: 46 * FP, y: 35 * FP }]);
    for (let i = 0; i < ticks(40) && f.order; i++) {
      w.step([]);
      for (const b of w.airBlocks) expect(inside(b, f.x, f.y)).toBe(false);
    }
    expect(f.order).toBeNull();
    expect(Math.hypot(f.x - 46 * FP, f.y - 35 * FP)).toBeLessThan(FP);
  });

  it('let one already inside fly out (a Pégase taking off under the arch)', () => {
    const w = new World(sanctuary());
    const f = w.spawn('coleoptere', 0, 46 * FP, 42 * FP);
    expect(w.airBlocks.some((b) => inside(b, f.x, f.y))).toBe(true);
    w.step([{ player: 0, kind: 'move', ids: [f.id], x: 46 * FP, y: 30 * FP }]);
    for (let i = 0; i < ticks(30) && f.order; i++) w.step([]);
    expect(Math.hypot(f.x - 46 * FP, f.y - 30 * FP)).toBeLessThan(FP);
  });

  it('take round one that starts against the stone, within its body of it (it stuck there: Fable, 12/12)', () => {
    const w = new World(sanctuary());
    // the arch's stone ends at 44.6: at 44.9 a Coléoptère's body overlaps the widened block
    const f = w.spawn('coleoptere', 0, 46 * FP, Math.round(44.9 * FP));
    expect(w.airBlocks.some((b) => inside(b, f.x, f.y))).toBe(false);
    w.step([{ player: 0, kind: 'move', ids: [f.id], x: 46 * FP, y: 35 * FP }]);
    for (let i = 0; i < ticks(40) && f.order; i++) {
      w.step([]);
      for (const b of w.airBlocks) expect(inside(b, f.x, f.y)).toBe(false);
    }
    expect(Math.hypot(f.x - 46 * FP, f.y - 35 * FP)).toBeLessThan(FP);
  });

  it('bring a goal within a body of the far side to that side, not back to the flyer\'s (Fable, 12/12)', () => {
    for (const [[x, y], [gx, gy]] of [[[46, 55], [46, 40.3]], [[60, 42.6], [40.3, 42.6]]]) {
      const w = new World(sanctuary());
      const f = w.spawn('coleoptere', 0, x * FP, y * FP);
      w.step([{ player: 0, kind: 'move', ids: [f.id], x: Math.round(gx * FP), y: Math.round(gy * FP) }]);
      for (let i = 0; i < ticks(40) && f.order; i++) w.step([]);
      expect(Math.hypot(f.x - gx * FP, f.y - gy * FP)).toBeLessThan(FP);
    }
  });

  it('take a goal inside a gateway out by the flyer\'s side, and let an idle flyer left in the stone fly out', () => {
    const w = new World(sanctuary());
    const r = FP / 2;
    const path = airPath(w.airBlocks, r, 46 * FP, 50 * FP, 46 * FP, 43 * FP, 96 * FP, 96 * FP);
    expect(path.length).toBe(2);
    expect(path[1]).toBeGreaterThan(44.6 * FP); // the south side, the flyer's, not the north one nearer the goal
    const f = w.spawn('coleoptere', 0, 46 * FP, 42 * FP);
    for (let i = 0; i < ticks(10); i++) w.step([]);
    for (const b of w.airBlocks) expect(inside(b, f.x, f.y)).toBe(false);
  });
});
