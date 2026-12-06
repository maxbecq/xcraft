import { describe, expect, it } from 'vitest';
import { isImported, MAPS } from './maps';
import { planPrint, thumbPlan } from './mappicker';
import index from './maps/vignettes/index.json';

// The pictures in the build, as Vite lists them.
const files = Object.keys(import.meta.glob('/src/maps/vignettes/*.png')).map((p) => p.slice('/src/maps/vignettes/'.length, -'.png'.length));

describe('vignettes des cartes', () => {
  it('chaque carte du jeu a sa vignette, dessinée d’après la carte telle qu’elle est (sinon : node tools/maps/vignettes.mjs)', () => {
    const own = Object.values(MAPS).filter((m) => !isImported(m));
    expect(files.sort()).toEqual(own.map((m) => m.id).sort());
    for (const m of own) expect([m.id, planPrint(thumbPlan(m))]).toEqual([m.id, (index as Record<string, string>)[m.id]]);
  }, 60_000);
});
