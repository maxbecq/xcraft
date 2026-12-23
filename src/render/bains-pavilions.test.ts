import { Box3, type BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameMap } from '../map';
import { openUnderStatues } from './bains';
import type { Kit } from './bains-decor';
import { bay, belvedere, diamond, gallery, spout, vault } from './bains-pavilions';

const m = new MeshBasicMaterial({ side: DoubleSide });
const drawn = (build: (k: Kit) => void) => {
  const out: BufferGeometry[] = [];
  build({ put: (g, _, x, y, z) => out.push(g.translate(x, y, z)), trim: m, plain: m, tiles: m, blue: m, cyan: m, leaf: m, cliff: m, marble: m, water: m, bed: m, lens: m, fall: () => {} });
  return out;
};
const met = (parts: BufferGeometry[], from: Vector3, to: Vector3) => new Raycaster(from, to).intersectObjects(parts.map((g) => new Mesh(g, m))).length;
const size = (parts: BufferGeometry[]) => new Box3().setFromObject(new Group().add(...parts.map((g) => new Mesh(g, m))));

/** Across a bank's parapet from its outer face: its inner face, then the bank's drawn edge (bains.ts). */
const [INNER, EDGE] = [0.38, 0.83];

describe('bains-pavilions', () => {
  it('draws each piece whole, its uv and normals there for the merge', () => {
    for (const build of [(k: Kit) => bay(k, m), (k: Kit) => gallery(k, m), (k: Kit) => belvedere(k, m), vault, (k: Kit) => diamond(k, 1.3), (k: Kit) => spout(k, -3.2)]) {
      const parts = drawn(build);
      expect(parts.length).toBeGreaterThan(3);
      for (const g of parts) for (const a of ['position', 'normal', 'uv']) expect([...g.getAttribute(a).array].every(Number.isFinite)).toBe(true);
    }
  });

  it("stands over the whole width of the parapets it swallows, and stops short of the bank's edge", () => {
    const [b, g] = [size(drawn((k) => bay(k, m))), size(drawn((k) => gallery(k, m)))];
    for (const over of [b.max.z, -b.min.x, g.max.z]) {
      expect(over).toBeGreaterThan(INNER);
      expect(over).toBeLessThan(EDGE);
    }
  });

  it("is open right through the long one's three oculi and its tower's", () => {
    const g = drawn((k) => gallery(k, m));
    const through = (x: number, y: number) => met(g, new Vector3(x, y, 9), new Vector3(0, 0, -1));
    for (const [x, y] of [[-2.75, 2.24], [-1.5, 2.24], [-0.25, 2.24], [2.325, 3.85]]) expect(through(x, y)).toBe(0);
    expect(through(-2.1, 2.24)).toBeGreaterThan(0);
  });

  it('draws the one tile a Druid blocks as open floor', () => {
    const [chasm, block] = [new Uint8Array(100).fill(1), new Uint8Array(100).fill(1)];
    const seen = openUnderStatues({ width: 10, height: 10, chasm, block, decor: [{ kind: 'druid', at: [3.5, 6.5], size: 1 }] } as unknown as GameMap);
    expect([...seen.block!.keys()].filter((i) => !seen.block![i])).toEqual([63]);
    expect([...seen.chasm!.keys()].filter((i) => !seen.chasm![i])).toEqual([63]);
  });

  it("draws the two tiles a statue blocks as open floor, on both sides of the map, and leaves the game's own map alone", () => {
    const [W, statue, other] = [112, [27 * 112 + 75, 26 * 112 + 75, 36 * 112 + 84, 36 * 112 + 85], 15 * 112 + 67];
    const [chasm, block] = [new Uint8Array(W * W), new Uint8Array(W * W)];
    for (const i of [...statue, other]) chasm[i] = block[i] = 1;
    const map = { width: W, height: W, chasm, block, decor: [{ kind: 'creature', at: [75.5, 27], dir: 'S', size: 1 }, { kind: 'creature', at: [85, 36.5], dir: 'W', size: 1 }] } as unknown as GameMap;
    const seen = openUnderStatues(map);
    expect(statue.map((i) => seen.chasm![i] + seen.block![i])).toEqual([0, 0, 0, 0]);
    expect([seen.chasm![other], seen.block![other]]).toEqual([1, 1]);
    expect(statue.every((i) => chasm[i] && block[i])).toBe(true);
  });
});
