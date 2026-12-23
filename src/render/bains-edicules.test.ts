import { type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Kit } from './bains-decor';
import { arcade, bankLeft, dug, loggia, type Placed } from './bains-edicules';

const m = new MeshBasicMaterial({ side: DoubleSide });
const drawn = (build: (k: Kit) => void) => {
  const out: BufferGeometry[] = [];
  build({ put: (g, _, x, y, z) => out.push(g.translate(x, y, z)), trim: m, plain: m, tiles: m, blue: m, cyan: m, leaf: m, cliff: m, marble: m, water: m, bed: m, lens: m, fall: () => {} });
  return out;
};
/** How many faces a level look down -z meets at (x, y). */
const met = (parts: BufferGeometry[], x: number, y: number) => new Raycaster(new Vector3(x, y, 9), new Vector3(0, 0, -1)).intersectObjects(parts.map((g) => new Mesh(g, m))).length;

describe('bains-edicules', () => {
  it('draws each piece whole, its uv and normals there for the merge', () => {
    for (const g of [...drawn((k) => arcade(k, 3.5, 1.25, m)), ...drawn((k) => loggia(k, 1, m)), ...drawn((k) => loggia(k, -1, m))]) {
      for (const a of ['position', 'normal', 'uv']) expect([...g.getAttribute(a).array].every(Number.isFinite)).toBe(true);
    }
  });

  it('is open where it should be: the loggia right through, the arcade on to its back wall', () => {
    const l = drawn((k) => loggia(k, 1, m));
    for (const [x, y] of [[0, 0.92], [-1.4, 0.8], [1.4, 0.8]]) expect(met(l, x, y)).toBe(0);
    expect(met(l, 0.8, 0.92)).toBeGreaterThan(0);
    const a = drawn((k) => arcade(k, 3.5, 1.25, m));
    for (const x of [-3, -2, -1, 0, 1, 2, 3]) expect(met(a, x, 0.67)).toBe(2); // the back wall's two faces
    expect(met(a, 0.5, 0.67)).toBe(4);
  });

  it('takes its own cliff only: the straight run and the cut corner within it, not the one past it nor the back', () => {
    const [s, w]: Placed[] = [{ at: [13, 41.25], size: 4, dir: 'S' }, { at: [70.75, 99], size: 4, dir: 'W' }];
    const n = Math.SQRT1_2;
    expect([dug(s, [9.5, 41.5], [0, 1]), dug(s, [16.75, 41.25], [n, n]), dug(s, [8.63, 41.13], [-n, n]), dug(s, [13, 41.5], [0, -1]), dug(s, [13, 44], [0, 1])]).toEqual([true, true, false, false, false]);
    expect([dug(w, [70.5, 102.5], [-1, 0]), dug(w, [70.75, 95.25], [-n, -n]), dug(w, [70.87, 103.37], [-n, n])]).toEqual([true, true, false]);
  });

  it('leaves the parapet either side of a loggia, none under it, the same on both sides of the map', () => {
    const l: Placed[] = [{ at: [70.85, 3.45], size: 1, dir: 'S' }, { at: [108.55, 41.15], size: 1, dir: 'W' }];
    const mirror = ([x, z]: [number, number]): [number, number] => [112 - z, 112 - x];
    const edges: [[number, number], [number, number], number][] = [[[69, 6], [70, 5], 1], [[70, 5], [71, 4], 0], [[71, 4], [72.5, 4], 0], [[72.5, 4], [74.5, 2], 1], [[74.5, 2], [78, 2], 1], [[69, 8], [69, 6], 1]];
    for (const [p, q, parts] of edges) {
      const [a, b] = [bankLeft(l, p, q), bankLeft(l, mirror(p), mirror(q))];
      expect(a).toHaveLength(parts);
      expect(bankLeft(l, q, p)).toHaveLength(parts);
      b.flat().forEach((v, i) => mirror(a.flat()[i]).forEach((c, j) => expect(v[j]).toBeCloseTo(c, 6)));
    }
  });
});
