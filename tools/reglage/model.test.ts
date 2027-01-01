import { expect, it } from 'vitest';
import kept from '../../src/adjusted.json';
import { DEFS } from '../../src/data';
import { applied, auto, barRects, FORMAT, GAP_MAX, gameValues, gather, newFields, parse, same, tidy, type Values } from './model';
import type { BarId, Measures, Rect } from './stage';

const PPT = 1080 / 17;
const rect = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
/** A building of 3 by 3 tiles whose foot is 2 wide, its middle half a tile east; a production bar hangs under its life bar. */
const building = {
  click: { shape: 'modele', ...rect(0.3, 1, 2, 3) }, foot: { size: 3, depth: 3, x: 0, y: 0 }, ring: { x: 0, z: 0, r: 1.65, lift: 0.3 }, air: false,
  base: { x0: -0.5, z0: -0.8, x1: 1.5, z1: 0.8 }, drawn: { box: rect(0.3, 1, 2, 3), mid: 0.3 }, pick: { box: rect(0.3, 1, 2, 3) },
  top: 4, cut: 4, parts: [{ key: 'arche', unseen: false }, { key: 'socle', unseen: false }],
  bars: { vie: { rect: rect(0, 3, 2.9, 0.09), ops: [] }, production: { rect: rect(0, 2.8, 2.9, 0.03), ops: [] } },
} as unknown as Measures;
const god = { ...building, click: { shape: 'pieds', ...rect(0, 0, 2, 1.147) }, foot: { radius: 1.2 } } as unknown as Measures;

it('works the first settings out from the outline', () => {
  expect(auto('clic', building)).toEqual(gameValues(building).clic); // the model itself: nothing to set
  expect(auto('cercle', building)).toEqual({ x: 0.5, z: 0, r: 1.237, lift: 0.3 }); // 0.75 of the game's, its foot says 1.2
  expect(auto('emprise', building)).toEqual({ size: 2, depth: 2, x: 0, y: 0 });
  const { vie, production } = barRects(auto('barres', building), building);
  const [life, work] = [vie!, production!];
  expect(life.x).toBe(0.3);
  expect(life.y - work.y).toBeCloseTo(0.2); // the stack kept
  expect([life.w, work.w]).toEqual([1.4, 1.4]);
  expect(work.y - work.h / 2).toBeCloseTo(2.5 + 10 / PPT, 2); // the lowest bar clears the top
});

it("keeps a unit's ring near the game's, whatever its feet say", () => {
  const unit = (x: number) => ({ ...building, foot: { radius: 0.4 }, ring: { x: 0, z: 0, r: 0.6, lift: 0.1 }, base: { x0: -x, z0: -x, x1: x, z1: x } }) as unknown as Measures;
  expect([0.1, 0.5, 3].map((x) => auto('cercle', unit(x)).r)).toEqual([0.45, 0.6, 0.9]);
});

it('tells what the game does not read', () => {
  expect(newFields('cercle', building)).toEqual([]);
  expect(newFields('emprise', building)).toEqual(['x', 'y']);
  for (const id of ['clic', 'coupe', 'pieces', 'barres'] as const) expect(newFields(id, building)).toEqual([]);
});

it('cuts no higher than the model, and leaves the pieces to the reader', () => {
  expect(tidy('coupe', { haut: 9 }, building)).toEqual({ haut: 4 });
  expect(auto('pieces', building)).toEqual({ arche: 0, socle: 0 });
});

it("keeps a god's feet an ellipse on the ground, and tiles whole", () => {
  expect(tidy('clic', { x: 0, y: 0, w: 2, h: 9 }, god).h).toBeCloseTo(2 * Math.sin((35 * Math.PI) / 180), 3);
  expect(tidy('emprise', { size: 2.4, depth: -1, x: 0.6, y: 0 }, building)).toEqual({ size: 2, depth: 1, x: 1, y: 0 });
});

it('reads back what it exports, and nothing else', () => {
  const v = { x: 0.1, z: 0, r: 1.2, lift: 0.3 };
  const file = (modeles: unknown) => JSON.stringify({ format: FORMAT, version: 1, modeles });
  const got = parse(file({ caserne: { reglages: { cercle: { regle: v } } }, inconnu: { reglages: { cercle: { regle: v } } }, forge: { reglages: { cercle: { regle: { r: 'x' } } } } }), (t) => t !== 'inconnu');
  expect(same(got.edits.caserne.cercle!, v)).toBe(true);
  expect(got.edits.forge).toBeUndefined();
  expect(got.dropped).toEqual(['inconnu', 'forge (cercle)']);
  const broken = parse(file({ caserne: { reglages: { cercle: { regle: { r: 2 } }, clic: { regle: { x: 0, y: 0, w: -3, h: 1 } }, pieces: { regle: { arche: 1 } }, coupe: { regle: { haut: 1.65 } } } } }), () => true);
  expect(broken.edits.caserne).toEqual({ pieces: { arche: 1 }, coupe: { haut: 1.65 } });
  expect(broken.dropped).toEqual(['caserne (clic)', 'caserne (cercle)']);
  expect(() => parse('{', () => true)).toThrow('JSON');
  expect(() => parse('{}', () => true)).toThrow('export');
});

/** As many bars as the game stacks: the life bar at 3, a shield over it, energy and production under it. */
const stack = (...ids: BarId[]) => {
  const y = { vie: 3, bouclier: 3.15, energie: 2.86, materialisation: 2.7, production: 2.6 };
  return { ...building, bars: Object.fromEntries(ids.map((b) => [b, { rect: rect(0.123, y[b], 1.777, b === 'vie' ? 0.09 : 0.06), ops: [] }])) } as unknown as Measures;
};
const edges = (r: Rect) => [(r.x - r.w / 2) * PPT, (r.x + r.w / 2) * PPT];
it.each([[['vie']], [['vie', 'bouclier']], [['vie', 'bouclier', 'energie']], [['vie', 'bouclier', 'energie', 'materialisation', 'production']]] as [BarId[]][])('moves and widens %j as one block', (ids) => {
  const m = stack(...ids);
  const game = gameValues(m).barres!;
  const at = barRects(game, m);
  for (const change of [{}, { x: 0.9, y: 4.21 }, { w: 2.35 }, { x: -1.3, y: 2, w: 0.4 }] as Values[]) {
    const now = barRects(tidy('barres', { ...game, ...change }, m), m);
    expect(Object.keys(now)).toEqual(Object.keys(at));
    for (const b of ids) {
      expect(edges(now[b]!)).toEqual(edges(now.vie!)); // the same ends, not merely near
      expect(now[b]!.h).toBe(at[b]!.h);
      expect(now[b]!.y - now.vie!.y).toBeCloseTo(at[b]!.y - at.vie!.y, 9);
    }
  }
});

it('sets one bar apart, a little, what hangs past it following', () => {
  const m = stack('vie', 'bouclier', 'energie', 'production');
  const game = gameValues(m).barres!;
  const at = barRects(game, m);
  const moved = (v: Values) => {
    const now = barRects(tidy('barres', { ...game, ...v }, m), m);
    return (['vie', 'bouclier', 'energie', 'production'] as const).map((b) => Math.round((now[b]!.y - at[b]!.y) * PPT));
  };
  expect(moved({ bouclier: 5 })).toEqual([0, 5, 0, 0]);
  expect(moved({ energie: 3, production: 2 })).toEqual([0, 0, -3, -5]);
  expect(moved({ production: 99, bouclier: -4 })).toEqual([0, 0, 0, -GAP_MAX]);
});

it('brings bars set one by one back to the block, and says what it could not keep', () => {
  const m = stack('vie', 'bouclier', 'energie');
  const was = (b: BarId, more: Values = {}): Values => ({ ...m.bars[b]!.rect, ...more });
  // moved together, as the page used to: nothing lost
  const whole = gather({ cercle: { r: 1 }, vie: was('vie', { x: 1, w: 2, y: 3.5 }), bouclier: was('bouclier', { x: 1, w: 2, y: 3.65 + 4 / PPT }), energie: was('energie', { x: 1, w: 2, y: 3.36 }) }, m);
  expect(whole).toEqual({ layers: { cercle: { r: 1 }, barres: { x: 1, y: 3.5, w: 2, bouclier: 4, energie: 0 } }, notes: [] });
  // the energy bar alone, thicker, wider, far below
  const alone = gather({ energie: was('energie', { w: 3, h: 0.2, y: 1 }) }, m);
  expect(alone.layers).toEqual({ barres: { x: 0.123, y: 3, w: 3, bouclier: 0, energie: GAP_MAX } });
  expect(alone.notes).toEqual(['alignées et mises à la largeur commune : vie, bouclier', 'hauteur revenue à celle du jeu : énergie', `écart ramené entre celui du jeu et ${GAP_MAX} pixels de plus : énergie`]);
  // a file from before the block is still read
  const file = JSON.stringify({ format: FORMAT, version: 1, modeles: { thor: { reglages: { energie: { regle: was('energie') } } } } });
  expect(parse(file, () => true).edits.thor.energie).toBeDefined();
});

it("puts the page's settings into the game's, the same the second time, the footprint never", () => {
  const ring = { lift: 0.3, r: 1.45, x: 0.062, z: 0.062 };
  const docs = (layers: object, type = 'reservepsy') => [[type, layers]] as Parameters<typeof applied>[1];
  const one = applied({ thor: { cercle: ring } }, docs({ cercle: ring, emprise: { size: 2, depth: 2, x: 0, y: 0 }, pieces: { arche: 1, socle: 0 }, barres: { x: 0, y: 2, w: 1, bouclier: 3, production: 0 } }), DEFS);
  expect(one.game).toEqual({ reservepsy: { pieces: { arche: 1 }, cercle: ring, barres: { x: 0, y: 2, w: 1, bouclier: 3 } }, thor: { cercle: ring } });
  expect(one.lines.filter((l) => l.startsWith('REFUSÉ'))).toEqual([expect.stringContaining('Adrien')]);
  expect(applied(one.game, docs({ cercle: ring, pieces: { arche: 1 }, barres: { bouclier: 3, w: 1, y: 2, x: 0 } }), DEFS).game).toEqual(one.game);
  // withdrawn on the page: withdrawn from the game, that model alone
  expect(applied(one.game, docs({}), DEFS).game).toEqual({ thor: { cercle: ring } });
  for (const [type, bad] of [['rien', { cercle: ring }], ['thor', { cercle: { ...ring, r: 0 } }], ['thor', { vie: { x: 0, y: 0, w: 1, h: 1 } }], ['thor', { coupe: { haut: 1 } }], ['caserne', { clic: { x: 0, y: 0, w: 1, h: 1 } }], ['thor', { barres: { x: 0, y: 2, w: 1, bouclier: 40 } }]] as const) {
    const got = applied({}, docs(bad, type), DEFS);
    expect(got.game).toEqual({});
    expect(got.lines[0]).toMatch(/^REFUSÉ/);
  }
});

it('holds only settings the script would write', () => {
  expect(applied({}, Object.entries(kept) as Parameters<typeof applied>[1], DEFS).game).toEqual(kept);
});
