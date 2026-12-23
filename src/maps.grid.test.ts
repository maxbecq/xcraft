import { describe, expect, it } from 'vitest';
import { buildMap, MAPS } from './maps';

/** Every tile of a built map, folded into one number. */
function gridHash(m: ReturnType<typeof buildMap>): number {
  let h = 2166136261;
  const mix = (v: number) => (h = Math.imul(h ^ v, 16777619));
  for (let i = 0; i < m.width * m.height; i++) {
    mix(m.level[i]);
    mix(m.rampStep[i]);
    mix(m.ramp[i] ? m.ramp[i]!.charCodeAt(0) : 0);
    mix(m.chasm?.[i] ?? 0);
  }
  return h >>> 0;
}

/** The planets a map's terrain differs on (it only picks the shapes marked for one), and any other. */
const planets = (def: (typeof MAPS)[string]) => ['', ...new Set(def.terrain.flatMap((s) => (s.biome ? [s.biome] : [])))];

/**
 * Every map's grid, tile by tile, for every player count and every planet its terrain differs on, as built before the
 * map code stopped using Math.atan2, Math.sin and Math.hypot (which browsers need not round alike): it must not change,
 * or two players on different browsers would play on different ground.
 */
const FROZEN: Record<string, number> = {
  'origine//1': 2766206145,
  'origine//2': 2766206145,
  'origine//3': 4273821937,
  'origine//4': 4273821937,
  'origine/ville/1': 2922050965,
  'origine/ville/2': 2922050965,
  'origine/ville/3': 2509762913,
  'origine/ville/4': 2509762913,
  'origine-remastered//1': 1229654489, // 22/12 : Origine - remastered, rampes élargies et quatrième base
  'origine-remastered//2': 1229654489,
  'origine-remastered//3': 906242393,
  'origine-remastered//4': 906242393,
  'l-anneau-remastered//1': 2721616597, // 23/12 : L'Anneau - remastered, rampes élargies, une crête par route (401)
  'l-anneau-remastered//2': 2721616597,
  'le-col-remastered//1': 2872074337, // 23/12 : Le Col - remastered, rampes élargies, deux pics au centre (401)
  'le-col-remastered//2': 2872074337,
  'carrefour-remastered//1': 1490734216, // 22/12 : Carrefour - remastered, en hélice, balcons des bases de bord
  'carrefour-remastered//2': 1490734216,
  'carrefour-remastered//3': 1490734216,
  'carrefour-remastered//4': 1490734216,
  'carrefour//1': 629283272,
  'carrefour//2': 629283272,
  'carrefour//3': 629283272,
  'carrefour//4': 629283272,
  'l-anneau//1': 2614507829,
  'l-anneau//2': 2614507829,
  'le-col//1': 3389095941,
  'le-col//2': 3389095941,
  'les-ponts//1': 2560649989, // 23/12 : rampes, ponts et chaussée élargis (472)
  'les-ponts//2': 2560649989,
  'sanctuaire-grand//1': 804702875,
  'sanctuaire-grand//2': 804702875,
  'sanctuaire-grand//3': 804702875,
  'sanctuaire-grand//4': 804702875,
  'sanctuaire-six//1': 2686737269,
  'sanctuaire-six//2': 2686737269,
  'sanctuaire-six//3': 2686737269,
  'sanctuaire-six//4': 2686737269,
  'sanctuaire-six//5': 2686737269,
  'sanctuaire-six//6': 2686737269,
  'sanctuaire//1': 1847525757,
  'sanctuaire//2': 1847525757,
  'asteroides//1': 2431351461,
  'asteroides//2': 2431351461,
  'ville-nuit//1': 628767441,
  'ville-nuit//2': 628767441,
  'trois-contre-trois//1': 1542738917,
  'trois-contre-trois//2': 1542738917,
  'trois-contre-trois//3': 1542738917,
  'trois-contre-trois//4': 1542738917,
  'trois-contre-trois//5': 1542738917,
  'trois-contre-trois//6': 1542738917,
  'quatre-contre-quatre//1': 1542738917,
  'quatre-contre-quatre//2': 1542738917,
  'quatre-contre-quatre//3': 1542738917,
  'quatre-contre-quatre//4': 1542738917,
  'quatre-contre-quatre//5': 1542738917,
  'quatre-contre-quatre//6': 1542738917,
  'quatre-contre-quatre//7': 1542738917,
  'quatre-contre-quatre//8': 1542738917,
  'thermes//1': 3377631810,
  'thermes//2': 3377631810,
};

describe('map grids', () => {
  it('are the same tile for tile as frozen, on every map, planet and player count', () => {
    const now: Record<string, number> = {};
    for (const def of Object.values(MAPS)) for (const b of planets(def)) for (let p = 1; p <= Math.max(...def.players); p++) now[`${def.id}/${b}/${p}`] = gridHash(buildMap(def, p, b));
    expect(now).toEqual(FROZEN);
  }, 120_000); // every map at every player count: past 30 s in the full suite since the Sanctuaire maps
});
