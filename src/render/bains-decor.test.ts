import { type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type GameMap, pitAt } from '../map';
import { baths, bow, fountain, hoop, type Kit, monument, obelisk, parapet, plants } from './bains-decor';

describe('bains-decor', () => {
  const m = new MeshBasicMaterial();
  const drawn = (build: (k: Kit) => void) => {
    const out: BufferGeometry[] = [];
    build({ put: (g, _, x, y, z) => out.push(g.translate(x, y, z)), trim: m, plain: m, tiles: m, blue: m, cyan: m, leaf: m, cliff: m, marble: m, water: m, bed: m, lens: m, fall: () => {} });
    return out;
  };

  it('draws each piece whole: a finite shape, its uv and normals there for the merge, nothing under the ground', () => {
    for (const build of [obelisk, bow, baths, hoop, (k: Kit) => monument(k, false), (k: Kit) => monument(k, true), (k: Kit) => fountain(k, false), (k: Kit) => fountain(k, true), (k: Kit) => parapet(k, 2), (k: Kit) => plants(k, 1.2, 1.5, true, 7)]) {
      const parts = drawn(build);
      expect(parts.length).toBeGreaterThan(0);
      for (const g of parts) {
        for (const a of ['position', 'normal', 'uv']) expect([...g.getAttribute(a).array].every(Number.isFinite)).toBe(true);
        g.computeBoundingBox();
        // The monument's rim: down to the floor of the basin under its fall.
        expect(g.boundingBox!.min.y).toBeGreaterThan(`${build}`.includes('monument') ? -2.7 : -0.4);
      }
    }
  });

  it("pierces building A's three oculi right through", () => {
    const parts = drawn(baths).map((g) => new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })));
    const through = [-3.01, -1.38, 0.25].map((x) => new Raycaster(new Vector3(x, 1.3, 5), new Vector3(0, 0, -1)).intersectObjects(parts).length);
    expect(through).toEqual([0, 0, 0]);
  });

  it('grows the plants out from their wall, clear of it, the pads only on water', () => {
    const reach = (wet: boolean, seed: number) => {
      const g = drawn((k) => plants(k, 1, 1.5, wet, seed))[0];
      g.computeBoundingBox();
      return g.boundingBox!;
    };
    for (let seed = 1; seed < 40; seed++) {
      expect(reach(false, seed).max.z).toBeLessThan(0.7);
      expect(reach(false, seed).min.z).toBeGreaterThan(-0.15);
      expect(reach(true, seed).max.z).toBeGreaterThan(0.9);
    }
  });

  it('keeps a whole clump, its pads and longest creepers with it, under 8000 triangles', () => {
    const most = Math.max(...Array.from({ length: 200 }, (_, seed) => drawn((k) => plants(k, 1.1, 2.5, true, seed + 1))[0].getAttribute('position').count / 3));
    expect(most).toBeLessThan(8000);
  });

  it('flowers, on the water or among the ferns, within the same reach, and none of the lilies on dry ground', () => {
    const count = (wet: boolean, bloom?: 'lotus' | 'iris') => {
      const g = drawn((k) => plants(k, 1, 1.5, wet, 7, bloom))[0];
      g.computeBoundingBox();
      expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true);
      expect(g.boundingBox!.min.z).toBeGreaterThan(-0.15);
      expect(g.boundingBox!.max.z).toBeLessThan(wet ? 1.3 : 0.7);
      return g.getAttribute('position').count / 3;
    };
    expect(count(false, 'lotus')).toBe(count(false));
    for (const bloom of ['lotus', 'iris'] as const) expect(count(true, bloom) - count(true)).toBeLessThan(5000);
  });

  it('takes a block among placed scenery for ground, and any other chasm for a hole', () => {
    const map = { chasm: new Uint8Array([0, 1, 1]), block: new Uint8Array([0, 0, 1]) } as unknown as GameMap;
    expect([0, 1, 2].map((i) => pitAt(map, i))).toEqual([false, true, true]);
    expect([0, 1, 2].map((i) => pitAt({ ...map, decor: [] }, i))).toEqual([false, true, false]);
  });
});
