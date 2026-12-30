import { describe, expect, it } from 'vitest';
import { cornerLevels, SUB } from './map';
import { checkMap } from './mapcheck';
import { buildMap, MAPS, type MapFile } from './maps';
import { FP } from './sim/fixed';
import { Grid } from './sim/grid';
import { World } from './sim/world';

/** Un creux carré sur sa pointe, deux rampes en biais au nord-ouest et au sud-ouest, un quart de gradins entre elles. */
const creux = (tiers: boolean): MapFile => ({
  ...structuredClone(MAPS.sanctuaire),
  id: 'essai-gradins',
  size: 64,
  symmetry: 'mirror',
  decor: [],
  terrain: [
    { shape: 'rect', from: [0, 0], to: [63, 63], level: 1 },
    { shape: 'polygon', points: [[10.5, 19.5], [18.5, 11.5], [28.5, 21.5], [18.5, 31.5], [10.5, 23.5]], level: 0 },
    { shape: 'ramp', at: [13, 16], up: 'NW', width: 5, level: 0 },
    { shape: 'ramp', at: [13, 26], up: 'SW', width: 5, level: 0 },
    ...(tiers ? [{ shape: 'tiers' as const, at: [14.5, 21.5] as [number, number], up: 'W' as const, level: 0 }] : []),
  ],
});

describe('gradins entre deux rampes en biais (tiers)', () => {
  it('chaque case ouverte se raccorde à ses voisines, du creux au sol du haut, et des deux côtés du miroir', () => {
    const m = buildMap(creux(true));
    const W = m.width;
    const g = new Grid(m);
    expect(m.tierLevels!.size).toBeGreaterThan(20);
    for (const i of m.tierLevels!.keys()) {
      const [x, y] = [i % W, Math.floor(i / W)];
      const c = cornerLevels(m, x, y);
      expect(Math.min(...c)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...c)).toBeLessThanOrEqual(SUB);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (m.tierLevels!.has((y + dy) * W + x + dx)) expect(g.canStep(x, y, x + dx, y + dy)).toBe(true);
      expect(m.tierLevels!.has((W - 1 - x) * W + W - 1 - y)).toBe(true);
    }
  });

  it("l'angle, fermé sans les gradins, se monte et se descend tout droit : un ouvrier, un groupe, Thor", () => {
    const shut = new Grid(buildMap(creux(false)));
    expect(shut.lineWalkable(17.5 * FP, 21.5 * FP, 7.5 * FP, 21.5 * FP)).toBe(false);
    const m = buildMap(creux(true));
    expect(new Grid(m).lineWalkable(17.5 * FP, 21.5 * FP, 7.5 * FP, 21.5 * FP)).toBe(true);
    for (const types of [['serf'], ['archer', 'archer', 'archer', 'moissonneur', 'creature', 'archer'], ['thor']]) {
      for (const [from, to] of [[17, 7], [7, 17]]) {
        const w = new World(m, 2);
        const us = types.map((t, k) => w.spawn(t, 0, Math.round((from + 0.5) * FP), Math.round((21 + (k % 3) - 0.5) * FP)));
        w.step([{ player: 0, kind: 'move', ids: us.map((u) => u.id), x: Math.round((to + 0.5) * FP), y: Math.round(21.5 * FP) }]);
        for (let k = 0; k < 600; k++) w.step([]);
        for (const u of us) expect(Math.abs(u.x / FP - to - 0.5), `${u.type} ${from}>${to}`).toBeLessThan(2.6);
      }
    }
  });

  it('se lit dans le fichier de carte, et refuse une direction en biais', () => {
    const v = { ...creux(true), thumb: MAPS.sanctuaire.thumb } as unknown as Record<string, unknown>;
    delete v.border; // the Sanctuary's border is drawn for its own land, not this test map's
    expect(checkMap(v, false)).toBeTypeOf('object');
    (v.terrain as Record<string, unknown>[])[4].up = 'NW';
    expect(checkMap(v, false)).toMatch(/up/);
  });
});
