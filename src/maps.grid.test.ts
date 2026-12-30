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
  'origine-remastered//1': 1614478153, // 23/12 : le sol des deux bases de bord agrandi (557)
  'origine-remastered//2': 1614478153,
  'origine-remastered//3': 2246416569,
  'origine-remastered//4': 2246416569,
  'l-anneau-remastered//1': 1464517469, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'l-anneau-remastered//2': 1464517469,
  'ile-des-jumeaux//1': 3423913601, // 24/12 : L'Île des Jumeaux, 2 contre 2 sur le Monde étrange
  'ile-des-jumeaux//2': 3423913601,
  'ile-des-jumeaux//3': 3423913601,
  'ile-des-jumeaux//4': 3423913601,
  'le-col-remastered//1': 2745348521, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'le-col-remastered//2': 2745348521,
  'carrefour-remastered//1': 218370696, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'carrefour-remastered//2': 218370696,
  'carrefour-remastered//3': 218370696,
  'carrefour-remastered//4': 218370696,
  'carrefour//1': 2169013448, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'carrefour//2': 2169013448,
  'carrefour//3': 2169013448,
  'carrefour//4': 2169013448,
  'l-anneau//1': 2614507829,
  'l-anneau//2': 2614507829,
  'le-col//1': 648096005, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'le-col//2': 648096005,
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
  'ville-nuit//1': 1902396625,
  'ville-nuit//2': 1902396625,
  'trois-contre-trois//1': 948880613, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'trois-contre-trois//2': 948880613,
  'trois-contre-trois//3': 948880613,
  'trois-contre-trois//4': 948880613,
  'trois-contre-trois//5': 948880613,
  'trois-contre-trois//6': 948880613,
  'quatre-contre-quatre//1': 948880613, // 25/12 : encoches dans les plateaux isolés, remplies de gros rochers (598)
  'quatre-contre-quatre//2': 948880613,
  'quatre-contre-quatre//3': 948880613,
  'quatre-contre-quatre//4': 948880613,
  'quatre-contre-quatre//5': 948880613,
  'quatre-contre-quatre//6': 948880613,
  'quatre-contre-quatre//7': 948880613,
  'quatre-contre-quatre//8': 948880613,
  'thermes//1': 3377631810,
  'thermes//2': 3377631810,
  // the art direction trial's two maps (backlog 726)
  'essai-crepuscule//1': 3841965037,
  'essai-crepuscule//2': 3841965037,
  'essai-nuit//1': 3841965037,
  'essai-nuit//2': 3841965037,
};

describe('map grids', () => {
  it('are the same tile for tile as frozen, on every map, planet and player count', () => {
    const now: Record<string, number> = {};
    for (const def of Object.values(MAPS)) for (const b of planets(def)) for (let p = 1; p <= Math.max(...def.players); p++) now[`${def.id}/${b}/${p}`] = gridHash(buildMap(def, p, b));
    expect(now).toEqual(FROZEN);
  }, 120_000); // every map at every player count: past 30 s in the full suite since the Sanctuaire maps
});
