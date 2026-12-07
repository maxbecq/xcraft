import { describe, expect, it } from 'vitest';
import { type MapFile, MAPS } from './maps';
import { planPrint, thumbPlan } from './mappicker';
import index from './maps/vignettes/index.json';

// The game's map files, as they are (MAPS lists only those that have a picture).
const files = Object.values(import.meta.glob<MapFile>('/src/maps/*.json', { eager: true, import: 'default' }));

describe('vignettes des cartes', () => {
  it('chaque carte du jeu porte sa vignette, dessinée d’après la carte telle qu’elle est (sinon : node tools/maps/vignettes.mjs)', () => {
    for (const m of files) {
      expect([m.id, m.format, /^data:image\/png;base64,/.test(m.thumb ?? '')]).toEqual([m.id, 3, true]);
      expect([m.id, planPrint(thumbPlan(m))], `La vignette de ${m.id} ne correspond plus à ce dont elle est dessinée : lancer « node tools/maps/vignettes.mjs » (Chrome requis), puis commiter src/maps/*.json et src/maps/vignettes/index.json.`).toEqual([m.id, (index as Record<string, string>)[m.id]]);
      expect(MAPS[m.id]).toBe(m);
    }
    expect(files.length).toBe(Object.keys(index).length);
  }, 60_000);
});
