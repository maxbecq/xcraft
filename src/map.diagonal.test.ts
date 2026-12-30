import { describe, expect, it } from 'vitest';
import { cornerLevels, type RampDir, rampTiles, SUB } from './map';
import { checkMap } from './mapcheck';
import { buildMap, MAPS, type MapFile } from './maps';
import { Grid } from './sim/grid';

/** Un plateau (niveau 1) au nord-ouest d'une falaise en biais (x + y ≤ 38), et une rampe en biais pour y monter. */
const plateau = (ramp?: { at: [number, number]; up: RampDir; width: number }): MapFile => ({
  ...structuredClone(MAPS.sanctuaire),
  id: 'essai-biais',
  size: 64,
  terrain: [
    { shape: 'polygon', points: [[0, 0], [40, 0], [0, 40]], level: 1 },
    ...(ramp ? [{ shape: 'ramp' as const, ...ramp, level: 0 }] : []),
  ],
});

describe('rampes en biais (up NE, SE, SW, NW)', () => {
  it('ses tuiles se raccordent coin à coin : une seule pente, en haut au plateau, en bas au sol', () => {
    const m = buildMap(plateau({ at: [20, 19], up: 'NW', width: 4 }), 2);
    const W = m.width;
    const c = (x: number, y: number) => cornerLevels(m, x, y);
    for (let y = 1; y < 50; y++) {
      for (let x = 1; x < 50; x++) {
        if (!m.ramp[y * W + x]) continue;
        // Avec chaque voisin rampe ou plateau/sol au même niveau, les coins partagés sont les mêmes.
        const [a, e] = [c(x, y), c(x + 1, y)];
        if (m.ramp[y * W + x + 1]) expect([a[1], a[2]]).toEqual([e[0], e[3]]);
        const s = c(x, y + 1);
        if (m.ramp[(y + 1) * W + x]) expect([a[3], a[2]]).toEqual([s[0], s[1]]);
      }
    }
    // Le haut de la rampe touche le plateau, son pied le sol.
    expect(c(20, 19)[0]).toBe(SUB);
    const foot = rampTiles([20, 19], 'NW', 4).filter(([, , k]) => k === 6).map(([x, y]) => c(x, y));
    expect(foot.every((f) => f[2] === 0)).toBe(true);
  });

  it('les unités montent par elle et seulement par elle', () => {
    const g0 = new Grid(buildMap(plateau(), 2));
    expect(g0.findPath(40, 40, 8, 8).at(-1)).not.toBe(8 * 64 + 8); // au plus près, au pied de la falaise
    const m = buildMap(plateau({ at: [20, 19], up: 'NW', width: 4 }), 2);
    const g = new Grid(m);
    const path = g.findPath(40, 40, 8, 8);
    expect(path.length).toBeGreaterThan(0);
    expect(path.at(-1)).toBe(8 * 64 + 8);
    expect(path.some((i) => m.ramp[i] === 'NW')).toBe(true);
  });

  it('tournée avec la carte, dans les quatre directions de coin', () => {
    const m = buildMap({ ...plateau({ at: [20, 19], up: 'NW', width: 4 }), symmetry: 'rot90', players: [4] }, 4);
    expect(new Set(m.ramp.filter((r) => r && r.length === 2))).toEqual(new Set(['NW', 'NE', 'SE', 'SW']));
  });

  it('se lit dans le fichier de carte, et refuse une direction inconnue', () => {
    const v = { ...plateau({ at: [20, 19], up: 'NW', width: 4 }), thumb: MAPS.sanctuaire.thumb } as unknown as Record<string, unknown>;
    delete v.border; // the Sanctuary's border is drawn for its own land, not this test map's
    expect(typeof checkMap(v, false)).toBe('object');
    (v.terrain as Record<string, unknown>[])[1].up = 'NNE';
    expect(checkMap(v, false)).toMatch(/up/);
  });
});
