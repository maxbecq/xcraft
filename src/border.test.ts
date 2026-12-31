import { describe, expect, it } from 'vitest';
import { AI } from './ai/ai';
import { checkMap } from './mapcheck';
import { BORDER_WIDTH, borderOf } from './map';
import { buildMap, MAPS, type MapFile } from './maps';
import { fingerprint } from './sim/fingerprint';
import { ticks } from './sim/fixed';
import { createMatch } from './sim/setup';

// A map's border (map.ts Border) is for the eye only: the user, 28/12, « cette bordure fera partie de la carte et sera
// décorable dans l'éditeur ». Nothing of the simulation reads it.
describe('a map\'s border', () => {
  const def = MAPS['l-anneau-remastered'];

  it('is read with the map, whole rows of the map and its border together', () => {
    const n = def.size + 2 * BORDER_WIDTH;
    expect(def.border?.tiles).toHaveLength(n);
    expect(buildMap(def, 2, def.biome).border).toEqual(def.border);
    expect(borderOf({ width: BORDER_WIDTH, tiles: def.border!.tiles.slice(1) }, def.size)).toBeUndefined();
    expect(borderOf({ width: 8, tiles: def.border!.tiles }, def.size)).toBeUndefined();
    expect(borderOf({ width: BORDER_WIDTH, tiles: def.border!.tiles.map((r) => r.replace('0', 'r')) }, def.size)).toBeUndefined();
    expect(typeof checkMap({ ...def, border: { width: BORDER_WIDTH, tiles: [] } })).toBe('string');
  });

  it('is whole on every map that has one', () => {
    const with_ = Object.values(MAPS).filter((d) => d.border);
    expect(with_.map((d) => d.id).sort()).toEqual(['carrefour-remastered', 'essai-crepuscule', 'essai-nuit', 'ile-des-jumeaux', 'l-anneau-remastered', 'le-col-remastered', 'les-ponts', 'origine-remastered', 'quatre-contre-quatre', 'sanctuaire', 'sanctuaire-grand', 'sanctuaire-six', 'trois-contre-trois']);
    for (const d of with_) expect(checkMap(d), d.id).toMatchObject({ border: d.border! });
  });

  it.each(['l-anneau-remastered', 'carrefour-remastered', 'origine-remastered', 'trois-contre-trois', 'quatre-contre-quatre', 'le-col-remastered', 'les-ponts', 'ile-des-jumeaux', 'sanctuaire', 'sanctuaire-grand', 'sanctuaire-six', 'essai-crepuscule', 'essai-nuit'])('changes nothing of a match on %s: the same fingerprint with it and without, two minutes of two AIs', (id) => {
    const def = MAPS[id];
    const bare = structuredClone(def) as MapFile;
    delete bare.border;
    const play = (d: MapFile) => {
      const w = createMatch(['humains', 'z'], undefined, d, d.biome);
      const ais = [new AI(w, 0), new AI(w, 1)];
      const prints: number[] = [];
      while (w.tick < ticks(2 * 60) && w.winner === null) {
        w.step(ais.flatMap((a) => a.think()));
        if (w.tick % 100 === 0) prints.push(fingerprint(w));
      }
      return prints;
    };
    const [a, b] = [play(def), play(bare)];
    expect(a.length).toBeGreaterThan(10);
    expect(a).toEqual(b);
  }, 120_000);
});
