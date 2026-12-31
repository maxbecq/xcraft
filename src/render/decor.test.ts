import { describe, expect, it } from 'vitest';
import { MAPS } from '../maps';
import { CLIFF_FOOT, heightAt, setLip, tileAt } from '../map';
import { createMatch } from '../sim/setup';
import { landed } from '../terrain';
import { BIOMES } from './biome';
import { Decor, isStone, LIP, voidWithin } from './decor';

describe('scattered scenery', () => {
  it('leaves out car hulks, scrap, barrels and tyres on every map', () => {
    for (const id of Object.keys(MAPS)) {
      const w = createMatch(['humains', 'humains'], undefined, id);
      const placed = (new Decor(w.map, w) as unknown as { placed: { type: string }[] }).placed.map((p) => p.type);
      expect(placed.length).toBeGreaterThan(0);
      for (const banned of ['wreck', 'scrap_pile', 'barrels', 'tire_pile']) expect(placed).not.toContain(banned);
    }
  });

  it('adds the Mars pieces on the desert only, never on a base, a field or a ramp', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'origine-remastered');
    const add = { open: [['hoodoos', 0.004], ['pillars', 0.004], ['fossil', 0.0015], ['yardang', 0.002]] as [string, number][], border: [['mesa', 0.05], ['yardang', 0.04]] as [string, number][] };
    const desert = (new Decor(w.map, w, undefined, false, undefined, false, [], add) as unknown as { placed: { type: string; tx: number; ty: number }[] }).placed;
    const plain = (new Decor(w.map, w) as unknown as { placed: { type: string }[] }).placed;
    const mars = ['yardang', 'hoodoos', 'mesa', 'fossil', 'pillars'];
    expect(desert.filter((p) => mars.includes(p.type)).length).toBeGreaterThan(20);
    expect(plain.some((p) => mars.includes(p.type))).toBe(false);
    for (const e of w.entities.values()) {
      if (e.def.kind !== 'resource') continue;
      expect(desert.some((p) => mars.includes(p.type) && Math.abs(p.tx - e.tx - 1) <= 3 && Math.abs(p.ty - e.ty - 1) <= 3)).toBe(false);
    }
  });

  it('shows no wind-carved ridge on the desert, nor shuts the ground one stood on', async () => {
    const { BIOMES } = await import('./biome');
    const { bigStones } = await import('../../tools/maps/gros-rochers');
    expect(BIOMES.desert.decorSkip).toContain('yardang');
    for (const id of ['origine-remastered', 'quatre-contre-quatre', 'trois-contre-trois']) {
      const w = createMatch(['humains', 'humains'], undefined, id);
      expect(bigStones(w.map, w, 'desert').some((s) => s.type === 'yardang'), id).toBe(false);
    }
  });

  it('sets one heap of boulders a part of the desert, in the stead of round stones, on level ground', async () => {
    setLip(null); // the levels alone, not the worn lip an earlier test's planet draws at the cliffs' tops
    const { BIOMES } = await import('./biome');
    const w = createMatch(['humains', 'humains'], undefined, 'origine-remastered');
    w.map.rocks = new Uint8Array(w.map.width * w.map.height).fill(1); // big stones wherever the scenery sets them (which stay: rochers.test.ts)
    w.map.stones = undefined; // the map's own hold heaps too
    type P = { type: string; tx: number; ty: number; matrix: { elements: number[] } };
    const at = (rocks?: 'gres') => (new Decor(w.map, w, undefined, false, undefined, false, [], { ...BIOMES.desert.decorAdd, rocks }) as unknown as { placed: P[] }).placed;
    const [before, after] = [at(), at('gres')];
    const heaps = after.filter((p) => p.type === 'gres_tas');
    expect(before.some((p) => p.type === 'gres_tas')).toBe(false);
    expect(heaps.length).toBeGreaterThan(0);
    expect(heaps.length).toBeLessThanOrEqual(4);
    expect(after.length).toBeLessThan(before.length);
    for (const { tx, ty, matrix: { elements: e } } of heaps) {
      expect(after.filter((p) => isStone(p.type) && p.type !== 'gres_tas' && Math.hypot(p.matrix.elements[12] - e[12], p.matrix.elements[14] - e[14]) < 1.3)).toEqual([]);
      for (const [dx, dy] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) expect(heightAt(w.map, e[12] + dx, e[14] + dy)).toBe(heightAt(w.map, tx + 0.5, ty + 0.5));
    }
    // No round stone left; a big block only where a cliff rises beside it, or beyond the map's edges.
    expect(after.filter((p) => ['rocks_a', 'rocks_b', 'pebbles'].includes(p.type))).toEqual([]);
    // The rounded heaps stand where the mesas stood.
    const tiles = (list: P[], type: string) => list.filter((p) => p.type === type).map((p) => [p.tx, p.ty]);
    expect(tiles(after, 'mesa')).toEqual([]);
    expect(tiles(after, 'gres_ronds').length).toBeGreaterThan(0);
    expect(tiles(before, 'mesa')).toEqual(expect.arrayContaining(tiles(after, 'gres_ronds')));
    // So do the fairy chimneys, where the old trunks and pillars stood.
    const chimneys = after.filter((p) => p.type.startsWith('cheminee_'));
    expect(new Set(chimneys.map((p) => p.type)).size).toBe(3);
    expect([...tiles(after, 'hoodoos'), ...tiles(after, 'pillars')]).toEqual([]);
    expect([...tiles(before, 'hoodoos'), ...tiles(before, 'pillars')]).toEqual(expect.arrayContaining(chimneys.map((p) => [p.tx, p.ty])));
    const level = (x: number, y: number) => tileAt(w.map, x, y)?.level ?? -1;
    const big = after.filter((p) => ['gres_bloc', 'gres_pointes'].includes(p.type));
    expect(big.length).toBeGreaterThan(0);
    for (const { tx, ty } of big) if (tileAt(w.map, tx, ty)) expect([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => level(tx + dx, ty + dy) !== level(tx, ty)))).toBe(true);
  });
});

describe('the ice planet\'s rocks', () => {
  it('are all angular, and the blocks fallen from the cliffs lie on the low ground at their feet', async () => {
    const { BIOMES } = await import('./biome');
    const w = createMatch(['humains', 'humains'], undefined, 'l-anneau-remastered');
    type P = { type: string; tx: number; ty: number };
    const at = (fallen: number, rocks?: 'glace') => (new Decor(w.map, w, undefined, true, undefined, false, [], { ...BIOMES.glace.decorAdd, rocks, fallen }) as unknown as { placed: P[] }).placed;
    const [before, after] = [at(0), at(0.35)];
    expect(at(0.35, 'glace').filter((p) => ['rocks_a', 'rocks_b', 'pebbles'].includes(p.type))).toEqual([]);
    // (Told apart before they turn angular: the heap moves with them.)
    const key = (p: P) => `${p.tx},${p.ty}`;
    const had = new Set(before.map(key));
    const more = after.filter((p) => !had.has(key(p)));
    expect(more.length).toBeGreaterThan(10);
    const level = (x: number, y: number) => tileAt(w.map, x, y)?.level ?? -1;
    for (const { tx, ty } of more) expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => level(tx + dx, ty + dy) > level(tx, ty)), `${tx},${ty}`).toBe(true);
  });
});

describe('the strange world\'s plants', () => {
  it('stand for every dead tree, shrub and bone, in clumps along the cliffs, none on a base, a field or a ramp', async () => {
    const { BIOMES } = await import('./biome');
    const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
    w.map.stones = undefined; // its own, of the violet gardens' kinds
    type P = { type: string; tx: number; ty: number; matrix: { elements: number[] } };
    const at = (plants: boolean) => (new Decor(w.map, w, undefined, false, undefined, false, [], { ...BIOMES.alien.decorAdd, plants }) as unknown as { placed: P[] }).placed;
    const [before, after] = [at(false), at(true)];
    expect(before.some((p) => p.type.startsWith('etr_'))).toBe(false);
    expect(after.filter((p) => ['dead_tree', 'dry_bush', 'bones', 'rocks_a', 'rocks_b', 'pebbles'].includes(p.type))).toEqual([]);
    expect([...new Set(after.map((p) => p.type).filter((t) => t.startsWith('etr_')))].sort()).toEqual(['etr_crosse', 'etr_liane', 'etr_meduse', 'etr_urne', 'etr_urnette']); // no pipes nor membranes (the user, 24/12)
    const plants = after.filter((p) => p.type.startsWith('etr_') && tileAt(w.map, p.tx, p.ty)); // on the map: others stand beyond its edge
    expect(plants.filter((p) => tileAt(w.map, p.tx, p.ty)?.ramp)).toEqual([]);
    // Along the cliffs above all (the user, 24/12: « je voulais surtout qu'elles soient près des falaises »).
    const level = (x: number, y: number) => tileAt(w.map, x, y)?.level;
    const near = [-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].map((dy) => [dx, dy]));
    const edge = plants.filter((p) => near.some(([dx, dy]) => w.map.chasm?.[(p.ty + dy) * w.map.width + p.tx + dx] || (level(p.tx + dx, p.ty + dy) ?? level(p.tx, p.ty)) !== level(p.tx, p.ty)));
    expect(plants.length).toBeGreaterThan(50);
    expect(plants.length).toBeLessThan(220); // « encore moins de plantes »
    expect(edge.length).toBeGreaterThan(plants.length * 0.8);
    // None standing in another (one alone here and there, where the pipes and membranes of its clump went).
    for (const p of plants) {
      const [x, z] = [p.matrix.elements[12], p.matrix.elements[14]];
      const next = Math.min(...plants.filter((q) => q !== p).map((q) => Math.hypot(q.matrix.elements[12] - x, q.matrix.elements[14] - z)));
      expect(next).toBeGreaterThan(0.5);
    }
    // None caught in the wall rising beside it, which leans out over the low ground.
    for (const p of plants) {
      const [x, z] = [p.matrix.elements[12], p.matrix.elements[14]];
      for (const [dx, dy] of near) {
        if ((level(p.tx + dx, p.ty + dy) ?? 0) <= level(p.tx, p.ty)!) continue;
        const gap = Math.hypot(Math.max(p.tx + dx - x, 0, x - p.tx - dx - 1), Math.max(p.ty + dy - z, 0, z - p.ty - dy - 1));
        expect(gap, `${p.type} ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(CLIFF_FOOT + 0.2);
      }
    }
    for (const e of w.entities.values()) if (e.def.kind === 'resource') expect(plants.some((p) => Math.abs(p.tx - e.tx - 1) <= 3 && Math.abs(p.ty - e.ty - 1) <= 3)).toBe(false);
  });
});

describe('the planets\' own plants', () => {
  it('stand for the dry shrubs and dead trees, on their ground, the other pieces where they were', async () => {
    const { setBiome } = await import('../terrain');
    const { BIOMES } = await import('./biome');
    type P = { type: string; tx: number; ty: number };
    for (const [biome, own] of [['volcan', /^vol_/], ['desert', /^des_/], ['violet', /^vio_/]] as const) {
      setBiome(BIOMES[biome]);
      const w = createMatch(['humains', 'humains'], undefined, 'le-col-remastered');
      const at = (flora?: string) => (new Decor(w.map, w, undefined, false, undefined, false, [], { ...BIOMES[biome].decorAdd, flora }) as unknown as { placed: P[] }).placed;
      const [before, after] = [at(), at(BIOMES[biome].decorAdd?.flora)];
      const plants = after.filter((p) => own.test(p.type));
      expect(plants.length, biome).toBeGreaterThan(0);
      for (const p of plants) expect(tileAt(w.map, p.tx, p.ty)?.ramp, `${biome} ${p.type}`).toBeFalsy();
      // Clumps, never a plant alone, on the planet that had none.
      const here = plants.filter((p) => tileAt(w.map, p.tx, p.ty));
      if (biome === 'volcan') for (const p of here) expect(here.filter((q) => Math.hypot(q.tx - p.tx, q.ty - p.ty) <= 3).length, `${biome} ${p.tx},${p.ty}`).toBeGreaterThan(2);
      const others = (l: P[]) => l.filter((p) => !/^(vol|des|vio)_|^(dry_bush|dead_tree|planter|glowtree)$/.test(p.type)).map((p) => `${p.type} ${p.tx},${p.ty}`);
      expect(others(after), biome).toEqual(others(before));
    }
    setBiome(BIOMES.desert);
  });
});

// The user, 24/12: « Pas de plante pour les mondes glace et lune ni pour l'astéroïde ».
it('leaves the ice planet, the moon and the asteroids without a plant', async () => {
  const { BIOMES } = await import('./biome');
  for (const id of ['glace', 'lune', 'asteroides']) {
    const { greyStones, decorAdd: { flora, plants, palms, ferns, open, border } = {} } = BIOMES[id];
    expect(greyStones, id).toBe(true); // decor.ts load(): stones only
    expect([flora, plants, palms, ferns, open, border].filter(Boolean), id).toEqual([]);
  }
});

// The user, 19/12: stones hung over the void on the lip of the bottomless chasms.
describe('the lip of a bottomless chasm', () => {
  it('bears nothing over the void: each piece on a solid tile, clear of the rim', async () => {
    const { setBiome } = await import('../terrain');
    const { BIOMES } = await import('./biome');
    for (const biome of ['violet', 'desert'] as const) {
      setBiome(BIOMES[biome]);
      const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
      const placed = (new Decor(w.map, w) as unknown as { placed: { type: string; matrix: { elements: number[] } }[] }).placed;
      const lip = placed.filter((p) => voidWithin(w.map, p.matrix.elements[12], p.matrix.elements[14], 1.5));
      expect(lip.length, biome).toBeGreaterThan(10);
      for (const p of placed) {
        const [x, z] = [p.matrix.elements[12], p.matrix.elements[14]];
        if (p.type.startsWith('jun_')) continue; // the forest down in it
        if (x < 0 || z < 0 || x >= w.map.width || z >= w.map.height) continue; // the outskirts, past the map's edge
        expect(w.map.chasm?.[Math.floor(z) * w.map.width + Math.floor(x)], `${biome} ${p.type} at ${x}, ${z}`).toBeFalsy();
        expect(voidWithin(w.map, x, z, isStone(p.type) ? LIP : 0.45), `${biome} ${p.type} at ${x}, ${z}`).toBe(false);
      }
    }
    setBiome(BIOMES.desert);
  });
});

// Backlog point 400 (study 391): the scenery placed as on StarCraft II's maps.
describe('scenery placed as on StarCraft II', () => {
  it('keeps the starts clear, lines the edges and is the same on each part of the map', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'le-col-remastered');
    const m = w.map;
    const placed = (new Decor(m, w) as unknown as { placed: { type: string; matrix: { elements: number[] } }[] }).placed
      .map((p) => ({ type: p.type, x: p.matrix.elements[12], z: p.matrix.elements[14] }))
      .filter((p) => p.x >= 0 && p.z >= 0 && p.x < m.width && p.z < m.height);
    expect(placed.length).toBeGreaterThan(200);
    // Nothing but a ramp's corner rocks within 12 tiles of a start.
    const starts = (m.sites ?? []).filter((s) => s.start).map((s) => [s.hq[0] + 2.5, s.hq[1] + 2.5]);
    const near = placed.filter((p) => starts.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 12));
    expect(near.length).toBeLessThan(placed.length * 0.01);
    // Most of them within a tile and a half of a cliff, a chasm or the map's border.
    const edge = (x: number, z: number) => {
      const [tx, ty] = [Math.floor(x), Math.floor(z)];
      if (tx < 2 || ty < 2 || tx >= m.width - 2 || ty >= m.height - 2) return true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = (ty + dy) * m.width + tx + dx;
        if (m.chasm?.[j] || (m.level[j] !== m.level[ty * m.width + tx] && !m.ramp[j])) return true;
      }
      return false;
    };
    expect(placed.filter((p) => edge(p.x, p.z)).length).toBeGreaterThan(placed.length * 0.55);
    // Each piece's twin, turned half a turn (the map is rot180).
    const twin = placed.filter((p) => placed.some((o) => o.type === p.type && Math.abs(o.x - (m.width - p.x)) < 0.05 && Math.abs(o.z - (m.height - p.z)) < 0.05));
    expect(twin.length).toBeGreaterThan(placed.length * 0.9);
  });
});

// Backlog 622: « Pleins de rochers semblent avoir été ajoutés à la carte Thermes […] A enlever. »
it('stands no rock on the planets that leave them out', () => {
  const bare = Object.values(MAPS).filter((m) => BIOMES[m.biome].decorSkip?.includes('rocks_a'));
  expect(bare.map((m) => m.biome)).toContain('bains');
  for (const m of bare) {
    const b = BIOMES[m.biome];
    const w = createMatch(Array(Math.max(...m.players)).fill('humains'), undefined, m, m.biome);
    const placed = (new Decor(landed(w.map), w, b.decorTint, !!b.greyStones, undefined, !!b.space, b.decorSkip, b.decorAdd) as unknown as { placed: { type: string }[] }).placed;
    expect(placed.filter((p) => isStone(p.type) && !b.decorSkip!.includes(p.type)).map((p) => p.type), m.id).toEqual([]);
  }
}, 60_000);
