import { describe, expect, it } from 'vitest';
import { type BufferAttribute, Vector3 } from 'three';
import { eggPlate } from './zeggpaint';

describe('a clean plate of a building egg', () => {
  it.each([[0, true, 0.08], [5, true, 0.1], [3, false, 0.05]] as const)('plate %i (upper: %s) is closed all round, its faces the way they look', (i, upper, thick) => {
    const sides = new Map<string, number>();
    const { out, back } = eggPlate(i, upper, thick);
    for (const g of [out, back]) {
      const at = (v: number) => new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, v), ix = [...g.index!.array];
      const key = (v: number) => at(v).toArray().map((x) => Math.round(x * 1e4) + 0).join();
      for (let t = 0; t < ix.length; t += 3) {
        const tri = ix.slice(t, t + 3), [a, b, c] = tri.map(at), face = b.sub(a).cross(c.sub(a));
        if (face.length() > 1e-6) expect(face.dot(new Vector3().fromBufferAttribute(g.attributes.normal as BufferAttribute, tri[0]))).toBeGreaterThan(0);
        for (let j = 0; j < 3; j++) {
          const [p, q] = [key(tri[j]), key(tri[(j + 1) % 3])];
          if (p !== q) sides.set(p < q ? `${p}|${q}` : `${q}|${p}`, (sides.get(p < q ? `${p}|${q}` : `${q}|${p}`) ?? 0) + (p < q ? 1 : -1));
        }
      }
      for (let v = 0; v < g.attributes.position.count; v++) {
        const p = at(v), turn = (((Math.atan2(p.z, -p.x) / (Math.PI / 4) - i) % 8) + 8) % 8;
        expect(upper ? p.y : -p.y).toBeGreaterThan(-1e-6);
        if (Math.hypot(p.x, p.z) > 1e-3) expect(Math.min(turn, 8 - turn) < 1e-3 || turn < 1.001).toBe(true);
      }
    }
    expect([...sides.values()].every((n) => n === 0)).toBe(true);
  });
});
