import { describe, expect, it } from 'vitest';
import { type MapFile, MAPS } from '../maps';
import { createMatch } from '../sim/setup';
import { BARE, bigStones, listsOf } from '../../tools/maps/gros-rochers';
import { BIOMES } from './biome';
import { landed, setBiome } from '../terrain';
import { Decor, STONE_SIZE, tilesOf } from './decor';

// The user, 24/12 (backlog 598): no big stone where units pass, none they walk through.
const maps = Object.values(MAPS).filter((m) => !BARE.includes(m.biome));
const counts = (m: MapFile) => (m.symmetry === 'auto' ? [2, 4] : [Math.max(...m.players)]);

/** A match on the map and the big stones on it, worked out once for the tests that read them. */
const known = new Map<string, { w: ReturnType<typeof createMatch>; big: ReturnType<typeof bigStones> }>();
function stonesAt(m: MapFile, n: number) {
  let s = known.get(`${m.id} ${n}`);
  if (!s) {
    const w = createMatch(Array(n).fill('humains'), undefined, m, m.biome);
    known.set(`${m.id} ${n}`, (s = { w, big: bigStones(w.map, w, m.biome) }));
  }
  return s;
}

describe('the scenery’s big stones', () => {
  it.each(maps.map((m) => [m.id, m] as const))('%s: its file lists the tiles they may stand on (else: node tools/maps/rochers.mjs)', (_, m) => {
    const { rocks, rocks4 } = listsOf(m);
    expect(m.rocks ?? []).toEqual(rocks.tiles);
    expect(m.rocks4 ?? []).toEqual(rocks4?.tiles ?? []);
  }, 60_000);

  it.each(maps.flatMap((m) => counts(m).map((n) => [m.id, n, m] as const)))('%s at %i: none elsewhere, each one’s ground listed, and no listed ground bare', (_, n, m) => {
    const { w: { map }, big: stones } = stonesAt(m, n);
    for (const s of stones) for (const i of tilesOf(s, map)) expect(map.rocks?.[i], `${s.type} ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBe(1);
    const bare = map.rocks?.reduce((n, v, i) => n + Number(v && !stones.some((s) => tilesOf(s, map).includes(i))), 0) ?? 0;
    expect(bare, 'listed ground with no stone on it').toBe(0);
    expect(stones.length > 0).toBe(!!map.rocks);
  });

  // « Rajoute des gros rochers contre les parois. » (the user, 24/12): the map files' own (tools/maps/ajout-rochers.mjs).
  it.each(maps.flatMap((m) => counts(m).map((n) => [m.id, n, m] as const)))('%s at %i: each of the map’s own stands big on every part, with no plant in it, and the small stones stay low', (_, n, m) => {
    const { w, big } = stonesAt(m, n);
    const b = BIOMES[m.biome];
    setBiome(b);
    const placed = (new Decor(landed(w.map), w, b.decorTint, !!b.greyStones, undefined, !!b.space, b.decorSkip, b.decorAdd) as unknown as { placed: { type: string; matrix: { elements: number[] } }[] }).placed;
    // Those units walk through: no higher than a foot soldier's knee.
    for (const { type, matrix: { elements: e } } of placed) {
      const tall = (STONE_SIZE[type]?.[0] ?? 0) * Math.hypot(e[0], e[1], e[2]);
      if (Math.min(e[12], e[14]) >= 0 && Math.max(e[12], e[14]) < w.map.width && tall <= 0.42 && !b.decorSkip?.includes(type)) expect(tall, type).toBeLessThan(0.331);
    }
    const parts = n > 2 && m.symmetry !== 'rot180' ? [0, 1, 2, 3] : [0, 2];
    for (const s of w.map.stones ?? []) for (const q of parts) {
      let [x, z] = [s.x, s.z];
      for (let k = 0; k < q; k++) [x, z] = [w.map.width - z, x];
      const at = `${s.type} ${x.toFixed(1)},${z.toFixed(1)}`;
      expect(big.some((o) => o.type === s.type && Math.hypot(o.x - x, o.z - z) < 0.01), at).toBe(true);
      const [c, sn] = [Math.cos(s.yaw - (q * Math.PI) / 2), Math.sin(s.yaw - (q * Math.PI) / 2)];
      for (const { type, matrix: { elements: e } } of placed) {
        if (type in STONE_SIZE || type === 'pebbles' || type === 'gres_pierres') continue;
        const [dx, dz] = [e[12] - x, e[14] - z];
        const d = ((dx * c - dz * sn) / (STONE_SIZE[s.type][1] * s.size)) ** 2 + ((dx * sn + dz * c) / (STONE_SIZE[s.type][2] * s.size)) ** 2;
        expect(d, `${type} in ${at}`).toBeGreaterThan(1);
      }
    }
  });

  it('are none on another planet than the map’s own, nor on a map without the list', () => {
    for (const [def, biome] of [[MAPS['le-col-remastered'], 'desert'], [{ ...MAPS['le-col-remastered'], rocks: undefined }, 'volcan']] as const) {
      const w = createMatch(['humains', 'humains'], undefined, def, biome);
      expect(w.map.rocks).toBeUndefined();
      expect(bigStones(w.map, w, biome)).toEqual([]);
    }
  });
});
