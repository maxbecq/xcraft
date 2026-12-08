import { describe, expect, it } from 'vitest';
import { AI } from './ai/ai';
import { type Faction, FACTIONS } from './data';
import { unplayable } from './mapplay';
import { SLOW_OFF } from './slow-tests';
import { buildMap, MAPS, type MapFile } from './maps';
import { ticks } from './sim/fixed';
import { createMatch } from './sim/setup';

// unplayable builds the terrain once per player count and checks every camp on it, one match of Humains for both its
// checks (it built a terrain and a match for each): the same verdicts.
// The same verdicts as before the optimisation, every map again (~70 s): each night only (src/slow-tests.ts).
describe.skipIf(SLOW_OFF)('whether a map can be played, its terrain built once', () => {
  for (const m of Object.values(MAPS)) it(`gives the old verdict on ${m.id}`, () => expect(unplayable(m)).toBe(unplayable(m, false)), 120_000);

  it('gives the old verdict on the 4 v 4 as it was, its forward start\'s workers in their default place', () => {
    const def = structuredClone(MAPS['quatre-contre-quatre']) as MapFile;
    delete def.bases.find((b) => b.name === 'départ avancé')!.workers;
    const now = unplayable(def);
    expect(now).toMatch(/^À 7 joueurs : /);
    expect(unplayable(def, false)).toBe(now);
  }, 120_000);

  // The Grid keeps the map's chasms as they are, not a copy: a world that wrote to its map would change the next camp's.
  it('leaves the terrain it shares as it was: every camp started on it, and a match played on it (chasms too)', () => {
    for (const id of ['le-col', 'asteroides']) {
      const def = MAPS[id];
      const built = buildMap(def, 2, def.biome);
      const before = structuredClone(built);
      for (const f of Object.keys(FACTIONS) as Faction[]) createMatch([f, f], undefined, def, def.biome, built);
      const w = createMatch(['humains', 'z'], undefined, def, def.biome, built);
      const ais = [new AI(w, 0), new AI(w, 1)];
      while (w.tick < ticks(4 * 60) && w.winner === null) w.step(ais.flatMap((a) => a.think()));
      expect(built, id).toEqual(before);
      expect(!!built.chasm?.some((c) => c), id).toBe(id === 'asteroides'); // the test does cover chasms
    }
  }, 120_000);
});
