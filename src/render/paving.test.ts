import { describe, expect, it, vi } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { heightAt, tileAt } from '../map';
import { buildMap, mapFile } from '../maps';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { BROKEN_PAVED } from './bains-holes';
import { pave, Paving } from './paving';

describe('paving', () => {
  it('covers each vertex as the whole grid against every building and street did', () => {
    const w = createMatch(['humains', 'humains']);
    const types = Object.keys(DEFS).filter((t) => DEFS[t].kind === 'building' && (DEFS[t] as BuildingDef).faction === 'humains');
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let town = 0; town < 6; town++) {
      const [cx, cz] = [20 + rnd() * (w.map.width - 40), 20 + rnd() * (w.map.height - 40)];
      const own = Array.from({ length: 1 + Math.floor(rnd() * 14) }, (_, i) => {
        const type = types[Math.floor(rnd() * types.length)];
        return { id: i + 1, type, def: DEFS[type], x: Math.round((cx + (rnd() - 0.5) * 30) * FP), y: Math.round((cz + (rnd() - 0.5) * 30) * FP) } as unknown as Entity;
      });
      const got = pave(w.map, own, new Map());
      const want = reference(w.map, own);
      expect(got.cov).toEqual(want.cov);
      // the vertices drawn (a vertex no square of the paving reaches is left at height 0, never drawn)
      const used = new Set(got.index);
      expect(got.p.filter((_, i) => i % 3 !== 1 || used.has((i - 1) / 3))).toEqual(want.p.filter((_, i) => i % 3 !== 1 || used.has((i - 1) / 3)));
      expect(got.uv).toEqual(want.uv);
      expect(got.index).toEqual(want.index);
      // the light on the stones, as three works it out
      const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(got.p, 3)).setIndex(got.index);
      geo.computeVertexNormals();
      const normals = geo.getAttribute('normal').array;
      expect(Math.max(...normals.map((v, i) => Math.abs(v - got.normal[i])))).toBeLessThan(1e-6);
    }
  });

  it('follows the broken slabs round a Mine, and them alone near its well (point 619)', () => {
    const w = createMatch(['humains', 'humains']);
    const [x, z] = [30.5, 40.5];
    const slab = (dx: number) => [x + dx, 0.2, z, x + dx, 0.3, z + 0.4, x + dx + 0.4, 0.2, z];
    const floor = { shards: [...slab(1.6), ...slab(9)], wells: [[x, z], [60, 60]] };
    const town = (type: string) => (Paving.prototype as unknown as { build(o: Entity[], s: Map<number, number>): Mesh }).build
      .call({ map: w.map, floor, root: new Group(), paving: () => undefined } as never, [{ id: 1, type, def: DEFS[type], x: x * FP, y: z * FP } as unknown as Entity], new Map());
    const near = (g: BufferGeometry) => {
      const [p, i] = [g.getAttribute('position'), g.getIndex()!.array];
      return i.filter((v, k) => k % 3 === 0 && Math.hypot(p.getX(v) - x, p.getZ(v) - z) < BROKEN_PAVED).length;
    };
    const mine = town('mine');
    expect(near(mine.geometry)).toBe(0);
    expect([...(mine.children[0] as Mesh).geometry.getAttribute('position').array]).toEqual([...new Float32Array(slab(1.6))]);
    const other = town('caserne'); // on no well of its own: paved as everywhere
    expect(near(other.geometry)).toBeGreaterThan(0);
    expect(other.children).toHaveLength(0);
  });

  it('paves a town again a little each frame, the old paving there until then, the same in the end (backlog 152)', () => {
    const w = createMatch(['humains', 'humains']);
    for (const e of [...w.entities.values()]) if (e.def.kind === 'building') w.entities.delete(e.id);
    const root = new Group();
    const paving = new Paving(root, w.map, null as never, false);
    Object.assign(paving, { paving: () => undefined });
    const add = (id: number, x: number) => w.entities.set(id, { id, owner: 0, type: 'caserne', def: DEFS.caserne, buildLeft: 0, x: x * FP, y: 40 * FP } as unknown as Entity);
    const town = root.children[0];
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now++); // each look at the clock is a millisecond later
    try {
      add(9001, 30);
      paving.update(w, () => true);
      const first = town.children[0];
      add(9002, 42);
      add(9003, 52);
      paving.update(w, () => true);
      let frames = 0;
      for (; town.children[0] === first && frames < 1000; frames++) {
        expect(town.children).toHaveLength(1);
        paving.update(w, () => true);
      }
      expect(frames).toBeGreaterThan(3);
      expect(frames).toBeLessThan(1000);
      expect(town.children).toHaveLength(1);
      const own = [9001, 9002, 9003].map((id) => w.entities.get(id)!);
      const g = (town.children[0] as Mesh).geometry;
      const want = pave(w.map, own, new Map());
      expect([...g.getIndex()!.array]).toEqual(want.index);
      expect(g.getAttribute('position').array).toEqual(want.p);
    } finally {
      clock.mockRestore();
    }
  });

  it('lays no loose stone between a base and a far expansion (point 373)', () => {
    const w = createMatch(['humains', 'humains']);
    const own = [20, 60].map((x, i) => ({ id: i + 1, type: 'caserne', def: DEFS.caserne, x: x * FP, y: 40 * FP }) as unknown as Entity);
    const { p, cov } = pave(w.map, own, new Map());
    for (let k = 0; k < cov.length; k++) if (Math.abs(p[k * 3] - 40) < 12) expect(cov[k]).toBe(0);
  });

  it('lays no stone of a building on the terrace over it (backlog 635: the Thermes)', () => {
    const map = buildMap(mapFile('thermes'), 2, 'bains');
    const own = [{ id: 1, type: 'caserne', def: DEFS.caserne, x: 2.5 * FP, y: 30.5 * FP } as unknown as Entity];
    const level = tileAt(map, 2, 30)!.level;
    const { p, cov } = pave(map, own, new Map());
    const paved = [...cov.keys()].filter((k) => cov[k] > 0).map((k) => tileAt(map, Math.floor(p[k * 3]), Math.floor(p[k * 3 + 2]))).filter((t) => !!t);
    expect(paved.length).toBeGreaterThan(20);
    for (const t of paved) if (!t!.ramp) expect(t!.level).toBe(level);
  });

  it('lays no stone over the void (point 373: paving floating in space on the asteroids)', () => {
    const map = buildMap(mapFile('asteroides'), 2, 'asteroides');
    const chasm = map.chasm!;
    const W = map.width;
    // A ground tile with void 6 tiles east: a town astride the gap, as a Caserne volante's first paving far from the base.
    const at = [...chasm.keys()].find((i) => !chasm[i] && chasm[i + 6] && !chasm[i + 12] && (i % W) + 12 < W)!;
    expect(at).toBeDefined();
    const [tx, ty] = [at % W, Math.floor(at / W)];
    const own = [0, 12].map((dx, i) => ({ id: i + 1, type: 'caserne', def: DEFS.caserne, x: (tx + dx + 0.5) * FP, y: (ty + 0.5) * FP }) as unknown as Entity);
    const { p, index } = pave(map, own, new Map());
    expect(index.length).toBeGreaterThan(0);
    for (const v of index) expect(chasm[Math.floor(p[v * 3 + 2]) * W + Math.floor(p[v * 3])]).toBe(0);
  });
});

/** The paving as it was made before (0.9.278), every vertex against every building and street; nothing where none reaches (373). */
function reference(map: Parameters<typeof pave>[0], own: Entity[]) {
  const [PLAZA, FRAY, STREET, NOISE, TILE] = [2, 1.6, 0.9, 0.55, 5];
  const hash = (a: number, b: number, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vnoise = (x: number, y: number, per: number, seed: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const sx = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
    const sy = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
    const h = (i: number, j: number) => hash(((i % per) + per) % per, ((j % per) + per) % per, seed);
    return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
  };
  const pos = (e: Entity) => [e.x / FP, e.y / FP] as const;
  const reach = (e: Entity) => (e.def as BuildingDef).size / 2 + PLAZA;
  const hall = own.find((e) => (e.def as BuildingDef).dropoff) ?? own[0];
  const linked = [hall, ...own.filter((e) => e !== hall)];
  const streets: [number, number, number, number][] = [];
  for (let i = 1; i < linked.length; i++) {
    const e = linked[i];
    const n = linked.slice(0, i).reduce((a, b) => (Math.hypot(b.x - e.x, b.y - e.y) < Math.hypot(a.x - e.x, a.y - e.y) ? b : a));
    if (Math.hypot(n.x - e.x, n.y - e.y) / FP < 22) streets.push([...pos(e), ...pos(n)]);
  }
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of own) {
    const [x, z] = pos(e);
    const r = reach(e) + 1;
    [x0, z0, x1, z1] = [Math.min(x0, x - r), Math.min(z0, z - r), Math.max(x1, x + r), Math.max(z1, z + r)];
  }
  const step = 0.5;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const p = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const cov = new Float32Array(nx * nz);
  const segDist = (x: number, z: number, [ax, az, bx, bz]: [number, number, number, number]) => {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = x0 + i * step;
      const z = z0 + j * step;
      p.set([x, heightAt(map, x, z) + 0.03, z], k * 3);
      uv.set([x / TILE, -z / TILE], k * 2);
      const wobble = (vnoise(x * 0.6, z * 0.6, 1e6, 3) - 0.5) * 2 * NOISE + (vnoise(x * 1.7, z * 1.7, 1e6, 4) - 0.5) * NOISE;
      let c = 0;
      for (const e of own) {
        const [ex, ez] = pos(e);
        const [t, own] = [tileAt(map, Math.floor(x), Math.floor(z)), tileAt(map, Math.floor(ex), Math.floor(ez))];
        if (!t || t.ramp || t.level === own?.level) c = Math.max(c, (reach(e) - Math.hypot(x - ex, z - ez)) / FRAY); // backlog 635
      }
      for (const s of streets) c = Math.max(c, (STREET - segDist(x, z, s)) / FRAY);
      cov[k] = c > 0 ? Math.max(0, Math.min(1, c + wobble)) : 0;
    }
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const q = [a, a + 1, a + nx, a + nx + 1];
      if (q.every((v) => cov[v] <= 0)) continue;
      const ys = q.map((v) => p[v * 3 + 1]);
      if (Math.max(...ys) - Math.min(...ys) > 0.6) continue;
      index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  return { p, uv, cov, index };
}
