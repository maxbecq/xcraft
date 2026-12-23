import { expect, it } from 'vitest';
import { around, broken, type Hole } from './bains-holes';

it('the floor broken round a resource: gone in its middle, whole at the edge of what is redrawn', () => {
  for (const well of [true, false]) for (const raised of [true, false]) {
    const h: Hole = { x: 10.5, z: 10.5, well, raised, lv: 2, y: 2.5 };
    const cut = new Map(around(h).map(([x, z]) => [z * 40 + x, { lv: 2, at: [[x, z], [x, z + 1], [x + 1, z + 1], [x + 1, z]] as [number, number][] }]));
    const { floor, sides, rock, tint } = broken([h], cut, 40);
    const f = floor[2];
    let area = 0;
    let nearest = 9;
    for (let i = 0; i < f.length; i += 9) {
      const [ax, , az, bx, , bz, cx, , cz] = f.slice(i, i + 9);
      const s = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;
      expect(s).toBeGreaterThan(-1e-6); // facing up, every one
      area += s;
      nearest = Math.min(nearest, Math.hypot((ax + bx + cx) / 3 - h.x, (az + bz + cz) / 3 - h.z));
      const [mx, mz] = [(ax + bx + cx) / 3, (az + bz + cz) / 3];
      for (const [x, z] of [[ax, az], [bx, bz], [cx, cz]]) expect(cut.has(Math.floor(z + (mz - z) * 0.01) * 40 + Math.floor(x + (mx - x) * 0.01))).toBe(true);
    }
    expect(nearest).toBeGreaterThan(0.3);
    expect(area).toBeLessThan(cut.size);
    expect(area).toBeGreaterThan(cut.size * 0.55);
    expect([...f, ...sides[2], ...rock].every(Number.isFinite)).toBe(true);
    expect(tint.length).toBe(rock.length);
  }
});

it('two levels side by side: each floor whole over its own tiles, at its own height', () => {
  // Level 2 left of x = 12, a mineral by the edge; a well on level 1, whose reach runs over it.
  const holes: Hole[] = [{ x: 10.5, z: 10.5, well: false, raised: false, lv: 2, y: 5 }, { x: 14, z: 11, well: true, raised: false, lv: 1, y: 2.5 }];
  const level = (x: number) => (x < 12 ? 2 : 1);
  const cut = new Map(holes.flatMap((h) => around(h).filter(([x]) => level(x) === h.lv).map(([x, z]) => [z * 40 + x, { lv: h.lv, at: [[x, z], [x, z + 1], [x + 1, z + 1], [x + 1, z]] as [number, number][] }] as const)));
  const { floor } = broken(holes, cut, 40);
  for (const h of holes) {
    const f = floor[h.lv];
    expect(f.length).toBeGreaterThan(0);
    for (let i = 0; i < f.length; i += 3) {
      expect(Math.abs(f[i + 1] - h.y)).toBeLessThan(0.5);
      expect(h.lv === 2 ? f[i] <= 12.05 : f[i] >= 11.95).toBe(true);
    }
  }
});
