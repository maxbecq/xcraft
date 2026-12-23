import { describe, expect, it } from 'vitest';
import { turnDir, turnFootprint, turnTile } from './map';
import { fromGameFile } from './editor/format2';
import { checkMap } from './mapcheck';
import { unplayable } from './mapplay';
import { MAPS, type MapFile, buildMap } from './maps';
import { FP } from './sim/fixed';
import { createMatch, expansions } from './sim/setup';

/** Le Sanctuaire recopié en miroir sur l'antidiagonale au lieu d'un demi-tour. */
const mirror = (): MapFile => ({ ...structuredClone(MAPS.sanctuaire), id: 'sanctuaire-miroir', symmetry: 'mirror', players: [2] });

describe('symétrie en miroir (« mirror »)', () => {
  it('reflète tuiles, emprises et directions sur l’antidiagonale', () => {
    expect(turnTile(10, 2, 3, 2, true)).toEqual([6, 7]);
    expect(turnTile(10, 2, 3, 0, true)).toEqual([2, 3]);
    expect(turnFootprint(10, 2, 3, 3, 2, true)).toEqual([4, 5]);
    expect(['N', 'E', 'S', 'W', 'NE', 'SW', 'NW', 'SE'].map((d) => turnDir(d as 'N', 2, true))).toEqual(['E', 'N', 'W', 'S', 'NE', 'SW', 'SE', 'NW']);
    // Sans miroir, toujours la rotation.
    expect(turnTile(10, 2, 3, 2)).toEqual([7, 6]);
    expect(turnDir('N', 1)).toBe('E');
    expect(turnDir('NE', 2)).toBe('SW');
  });

  it('le relief, les rampes et les bases de la seconde moitié sont le reflet de la première', () => {
    const m = buildMap(mirror(), 2);
    const W = m.width;
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const j = (W - 1 - x) * W + (W - 1 - y);
        expect(m.level[j], `${x},${y}`).toBe(m.level[y * W + x]);
        expect(!!m.chasm?.[j]).toBe(!!m.chasm?.[y * W + x]);
        // Le Sanctuaire a des rampes posées sur l'antidiagonale, que leur reflet recouvre : hors de cette bande seulement.
        if (m.ramp[y * W + x] && Math.abs(x + y - (W - 1)) > 2 * 4) expect(m.ramp[j], `rampe ${x},${y}`).toBe(turnDir(m.ramp[y * W + x]!, 2, true));
      }
    }
    const starts = m.sites!.filter((s) => s.start).map((s) => s.hq);
    expect(starts[1]).toEqual(turnFootprint(W, ...starts[0], 4, 2, true)); // le QG fait 4 × 4
  });

  it('est jouable et équitable, et la partie place QG et minerai en miroir', () => {
    // Ses rampes du milieu sont à cheval sur l'axe, recouvertes par leur reflet en sens contraire : le contrôle la refuse.
    expect(checkMap(mirror() as unknown as Record<string, unknown>, false)).toMatch(/à cheval sur l'axe du miroir/);
    expect(unplayable(mirror())).toBeNull();
    const w = createMatch(['humains', 'humains'], undefined, mirror());
    const W = mirror().size * FP;
    // Chaque pièce du joueur 2 (QG, ouvriers) et chaque gisement sont le reflet d'une pièce du joueur 1 : (x, y) → (W − y, W − x).
    const of = (owner: number, flip: boolean) => [...w.entities.values()].filter((e) => e.owner === owner).map((e) => `${e.type} ${flip ? [W - e.y, W - e.x] : [e.x, e.y]}`).sort();
    expect(of(0, false).length).toBeGreaterThan(5);
    expect(of(1, true)).toEqual(of(0, false));
    expect(of(-1, true)).toEqual(of(-1, false));
  });

  it('une base sur l’axe n’est comptée qu’une fois, à tout le monde (Thermes)', () => {
    const w = createMatch(['humains', 'humains'], undefined, MAPS.thermes);
    expect(w.map.sites!.filter((s) => s.hq[0] === 21 && s.hq[1] === 87).map((s) => s.turn)).toEqual([-1]);
    for (const p of [0, 1]) {
      const spots = expansions(w, p).map(String);
      expect(new Set(spots).size).toBe(spots.length);
      expect(spots).toContain('21,87');
    }
  });

  it("l'éditeur refuse d'ouvrir le plan en miroir plutôt que de le perdre à l'enregistrement", () => {
    expect(() => fromGameFile(mirror())).toThrow(/miroir/);
  });

  it('refuse le miroir à plus de deux joueurs', () => {
    expect(checkMap({ ...mirror(), players: [4] } as unknown as Record<string, unknown>, false)).toMatch(/mirror/);
  });
});
