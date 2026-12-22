import { describe, expect, it } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { crags } from './crags';

describe('the picture on the chasm walls (Les Ponts)', () => {
  const map = buildMap(MAPS['les-ponts'], 2, 'violet');
  const { width: W, height: H } = map;
  const c = crags(map);
  const isVoid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.chasm![y * W + x] && !map.arch![y * W + x];
  const isLand = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !map.chasm![y * W + x] && !map.arch![y * W + x];
  // The walls' middles, by the side they face.
  const walls = (dx: number, dz: number) => {
    const out: [number, number][] = [];
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) if (isLand(x, y) && isVoid(x + dx, y + dz)) out.push([x + 0.5 + dx / 2, y + 0.5 + dz / 2]);
    return out;
  };

  it('covers the walls turned to the view, none of those turned away', () => {
    const seen = [...walls(1, 0), ...walls(0, 1)].map(([x, z]) => c.column(x, z)?.share ?? 0);
    expect(seen.length).toBeGreaterThan(40);
    expect(seen.filter((s) => s > 0.9).length / seen.length).toBeGreaterThan(0.6);
    // A wall turned away is one whose land lies towards the view all round it: a notch's far side is none.
    const away = [...walls(-1, 0), ...walls(0, -1)].filter(([x, z]) => isVoid(Math.floor(x - 2), Math.floor(z - 2)) && isLand(Math.floor(x + 2), Math.floor(z + 2)));
    expect(away.length).toBeGreaterThan(20);
    for (const [x, z] of away) expect(c.column(x, z)?.share ?? 0).toBeLessThan(0.5);
  });

  it('lies in its own row, nothing of it on the lip, all of it further down', () => {
    for (const [x, z] of [...walls(1, 0), ...walls(0, 1)]) {
      const col = c.column(x, z);
      if (!col || col.share < 1) continue;
      const rows = new Set<number>();
      for (const y of [0.3, -0.5, -2, -4, -9]) {
        const [u, v, share] = c.at(col, x, y, z);
        expect([u, v, share].every(Number.isFinite)).toBe(true);
        expect(v % 6).toBeGreaterThanOrEqual(0.2 - 1e-9);
        expect(v % 6).toBeLessThanOrEqual(5.8 + 1e-9);
        rows.add(Math.floor(v / 6));
        if (y > 0) expect(share).toBeLessThan(1);
      }
      expect(rows.size).toBe(1);
    }
  });

  it('runs on along the rim without a jump', () => {
    // Along the middle bridge's walls, a step along the rim is as much along the picture.
    const [w0, w1] = [9.6 + 10.6, 9.2 + 14.4];
    const rim = [...walls(1, 0), ...walls(0, 1)].flatMap(([x, z]) => { const col = c.column(x, z); return col && col.share >= 1 ? [{ x, z, s: col.stretch, p: c.at(col, x, -3, z) }] : []; });
    let steps = 0;
    for (const a of rim) for (const b of rim) {
      if (a === b || a.s !== b.s || Math.hypot(a.x - b.x, a.z - b.z) > 1.1 || Math.floor(a.p[1] / 6) !== Math.floor(b.p[1] / 6)) continue;
      steps++;
      expect(Math.abs(a.p[0] - b.p[0]) * (a.p[1] < 6 ? w0 : w1)).toBeLessThan(1.1);
    }
    expect(steps).toBeGreaterThan(40);
  });

  it('says where the rock is drawn behind a point over the chasm: under the rim, not over it nor far down', () => {
    const [x, z] = walls(0, 1).find(([a, b]) => c.column(a, b)?.share === 1)!;
    expect(c.behind(x, -2, z)).toBe(true);
    expect(c.behind(x, 1, z)).toBe(false);
    expect(c.behind(x, -9, z)).toBe(false);
  });
});
