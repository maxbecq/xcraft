import { expect, it } from 'vitest';
import { auto, FORMAT, gameValues, newFields, parse, same, tidy } from './model';
import type { Measures } from './stage';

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
  const [life, work] = [auto('vie', building), auto('production', building)];
  expect(life.x).toBe(0.3);
  expect(life.y - work.y).toBeCloseTo(0.2); // the stack kept
  expect(work.y - work.h / 2).toBeCloseTo(2.5 + 10 / PPT, 2); // the lowest bar clears the top
});

it("keeps a unit's ring near the game's, whatever its feet say", () => {
  const unit = (x: number) => ({ ...building, foot: { radius: 0.4 }, ring: { x: 0, z: 0, r: 0.6, lift: 0.1 }, base: { x0: -x, z0: -x, x1: x, z1: x } }) as unknown as Measures;
  expect([0.1, 0.5, 3].map((x) => auto('cercle', unit(x)).r)).toEqual([0.45, 0.6, 0.9]);
});

it('tells what asks for new data from what the game has a figure for', () => {
  expect(newFields('cercle', building)).toEqual([]);
  expect(newFields('emprise', building)).toEqual(['x', 'y']);
  expect(newFields('clic', god)).toEqual(['x', 'y']);
  expect(newFields('coupe', building)).toEqual(['haut']);
  expect(newFields('coupe', { ...building, cutInGame: true } as Measures)).toEqual([]);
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
