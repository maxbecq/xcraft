import { describe, expect, it } from 'vitest';
import { type MapFile, MAPS } from '../maps';
import { createMatch } from '../sim/setup';
import { BARE, bigStones, listsOf } from '../../tools/maps/gros-rochers';
import { tilesOf } from './decor';

// The user, 24/12 (backlog 598): no big stone where units pass, none they walk through.
const maps = Object.values(MAPS).filter((m) => !BARE.includes(m.biome));
const counts = (m: MapFile) => (m.symmetry === 'auto' ? [2, 4] : [Math.max(...m.players)]);

describe('the scenery’s big stones', () => {
  it.each(maps.map((m) => [m.id, m] as const))('%s: its file lists the tiles they may stand on (else: node tools/maps/rochers.mjs)', (_, m) => {
    const { rocks, rocks4 } = listsOf(m);
    expect(m.rocks ?? []).toEqual(rocks.tiles);
    expect(m.rocks4 ?? []).toEqual(rocks4?.tiles ?? []);
  }, 60_000);

  it.each(maps.flatMap((m) => counts(m).map((n) => [m.id, n, m] as const)))('%s at %i: none elsewhere, each one’s ground listed, and no listed ground bare', (_, n, m) => {
    const w = createMatch(Array(n).fill('humains'), undefined, m, m.biome);
    const { map } = w;
    const stones = bigStones(map, w, m.biome);
    for (const s of stones) for (const i of tilesOf(s, map)) expect(map.rocks?.[i], `${s.type} ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBe(1);
    const bare = map.rocks?.reduce((n, v, i) => n + Number(v && !stones.some((s) => tilesOf(s, map).includes(i))), 0) ?? 0;
    expect(bare, 'listed ground with no stone on it').toBe(0);
    expect(stones.length > 0).toBe(!!map.rocks);
  });

  it('are none on another planet than the map’s own, nor on a map without the list', () => {
    for (const [def, biome] of [[MAPS['le-col'], 'desert'], [{ ...MAPS['le-col'], rocks: undefined }, 'volcan']] as const) {
      const w = createMatch(['humains', 'humains'], undefined, def, biome);
      expect(w.map.rocks).toBeUndefined();
      expect(bigStones(w.map, w, biome)).toEqual([]);
    }
  });
});
