import { describe, expect, it } from 'vitest';
import { unplayable } from './mapplay';
import { MAPS, type MapFile } from './maps';

// unplayable shares one match of Humains between its two checks (it built one for each): the same verdicts.
describe('whether a map can be played, one match of Humains shared', () => {
  for (const m of Object.values(MAPS)) it(`gives the old verdict on ${m.id}`, () => expect(unplayable(m)).toBe(unplayable(m, false)), 120_000);

  it('gives the old verdict on the 4 v 4 as it was, its forward start\'s workers in their default place', () => {
    const def = structuredClone(MAPS['quatre-contre-quatre']) as MapFile;
    delete def.bases.find((b) => b.name === 'départ avancé')!.workers;
    const now = unplayable(def);
    expect(now).toMatch(/^À 7 joueurs : /);
    expect(unplayable(def, false)).toBe(now);
  }, 120_000);
});
