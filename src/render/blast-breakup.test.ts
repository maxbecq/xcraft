import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Euler, Matrix3, Matrix4, Quaternion, TorusKnotGeometry, Vector3 } from 'three';
import { breakUp, sliceSteps } from './blast';

// The way breakUp was written before it took each vertex once (0.9.281): what it gives must not change by a bit.
function reference(geo: BufferGeometry, toWorld: Matrix4, cellOf: (x: number, y: number, z: number) => number, n: number, cutY = Infinity): (BufferGeometry | null)[] {
  const index = geo.index;
  const total = index ? index.count : geo.getAttribute('position').count;
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count: total, materialIndex: 0 }];
  const names = Object.keys(geo.attributes);
  const pos = geo.getAttribute('position');
  const normalOf = new Matrix3().getNormalMatrix(toWorld);
  const cells = Array.from({ length: n }, () => ({ data: names.map(() => [] as number[]), groups: [] as { start: number; count: number; materialIndex: number }[], verts: 0 }));
  const v = new Vector3();
  const u = new Vector3();
  const mid = new Vector3();
  const world = [new Vector3(), new Vector3(), new Vector3()];
  // a corner of a piece: between two of the mesh's vertices, w of the way from the first to the second
  type Corner = [number, number, number];
  const put = (tri: Corner[], at: Vector3[], materialIndex: number) => {
    mid.set(0, 0, 0);
    for (const p of at) mid.add(p);
    mid.divideScalar(3);
    const c = cells[Math.max(0, Math.min(n - 1, cellOf(mid.x, mid.y, mid.z)))];
    const last = c.groups[c.groups.length - 1];
    if (!last || last.materialIndex !== materialIndex) c.groups.push({ start: c.verts, count: 0, materialIndex });
    c.groups[c.groups.length - 1].count += 3;
    c.verts += 3;
    names.forEach((name, a) => {
      const at = geo.getAttribute(name);
      for (const [i, j, w] of tri) {
        if (name === 'position' || name === 'normal') {
          v.fromBufferAttribute(at, i);
          u.fromBufferAttribute(at, j);
          if (name === 'position') v.applyMatrix4(toWorld).lerp(u.applyMatrix4(toWorld), w);
          else v.applyMatrix3(normalOf).lerp(u.applyMatrix3(normalOf), w).normalize();
          c.data[a].push(v.x, v.y, v.z);
        } else for (let k = 0; k < at.itemSize; k++) c.data[a].push(at.getComponent(i, k) * (1 - w) + at.getComponent(j, k) * w);
      }
    });
  };
  for (const g of groups) {
    const end = Math.min(total, g.start + g.count);
    const materialIndex = g.materialIndex ?? 0;
    for (let t = g.start; t + 2 < end; t += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      ids.forEach((i, k) => world[k].fromBufferAttribute(pos, i).applyMatrix4(toWorld));
      const above = world.map((p) => p.y > cutY);
      const alone = [0, 1, 2].find((k) => above[k] !== above[(k + 1) % 3] && above[k] !== above[(k + 2) % 3]);
      if (alone === undefined) {
        put(ids.map((i) => [i, i, 0] as Corner), world, materialIndex);
        continue;
      }
      // cut where it crosses cutY (a tall face of a spire broken at its middle), in the same turning order: the one
      // vertex alone on its side, then the two others
      const [l, a, b] = [alone, (alone + 1) % 3, (alone + 2) % 3];
      const wa = (cutY - world[l].y) / (world[a].y - world[l].y);
      const wb = (cutY - world[l].y) / (world[b].y - world[l].y);
      const L: Corner = [ids[l], ids[l], 0];
      const A: Corner = [ids[a], ids[a], 0];
      const B: Corner = [ids[b], ids[b], 0];
      const LA: Corner = [ids[l], ids[a], wa];
      const LB: Corner = [ids[l], ids[b], wb];
      const la = world[l].clone().lerp(world[a], wa);
      const lb = world[l].clone().lerp(world[b], wb);
      put([L, LA, LB], [world[l], la, lb], materialIndex);
      put([LA, A, B], [la, world[a], world[b]], materialIndex);
      put([LA, B, LB], [la, world[b], lb], materialIndex);
    }
  }
  return cells.map((c) => {
    if (!c.verts) return null;
    const out = new BufferGeometry();
    names.forEach((name, a) => {
      // read denormalised (a quantised mesh's Int16 positions included), written as plain floats
      out.setAttribute(name, new BufferAttribute(new Float32Array(c.data[a]), geo.getAttribute(name).itemSize));
    });
    if (geo.groups.length) for (const g of c.groups) out.addGroup(g.start, g.count, g.materialIndex);
    return out;
  });
}

const world = new Matrix4().compose(new Vector3(12.5, 0.3, -7), new Quaternion().setFromEuler(new Euler(0.3, 1.1, -0.2)), new Vector3(1.7, 2.1, 1.7));
const cellOf = (x: number, y: number, z: number) => (Math.floor(y * 3) + Math.floor(Math.atan2(z + 7, x - 12.5) * 2)) % 9;
const same = (a: (BufferGeometry | null)[], b: (BufferGeometry | null)[]) => {
  expect(a.length).toBe(b.length);
  a.forEach((g, i) => {
    expect(!!g).toBe(!!b[i]);
    if (!g) return;
    expect(Object.keys(g.attributes)).toEqual(Object.keys(b[i]!.attributes));
    for (const k of Object.keys(g.attributes)) expect(Array.from(g.getAttribute(k).array)).toEqual(Array.from(b[i]!.getAttribute(k).array));
    expect(g.groups).toEqual(b[i]!.groups);
  });
};

describe('a destroyed building broken up (breakUp)', () => {
  it('gives the same pieces as before, cut or not, indexed or not, with groups and a quantised mesh', () => {
    const knot = new TorusKnotGeometry(1, 0.35, 64, 9);
    knot.clearGroups();
    knot.addGroup(0, 600, 0);
    knot.addGroup(600, 900, 1);
    knot.addGroup(1500, Infinity, 0);
    const flat = new TorusKnotGeometry(0.8, 0.3, 24, 6).toNonIndexed();
    // Int16 positions, normalised (a quantised mesh), and a colour of 4
    const q = new TorusKnotGeometry(0.9, 0.3, 30, 7);
    const p = q.getAttribute('position');
    const ints = new Int16Array(p.count * 3);
    for (let i = 0; i < ints.length; i++) ints[i] = Math.round((p.array[i] / 1.5) * 32767);
    q.setAttribute('position', new BufferAttribute(ints, 3, true));
    q.setAttribute('color', new BufferAttribute(new Float32Array(p.count * 4).map((_, i) => (i % 7) / 7), 4));
    for (const g of [knot, flat, q])
      for (const cut of [Infinity, 0.4, 1.2]) same(breakUp(g, world, cellOf, 9, cut), reference(g, world, cellOf, 9, cut));
  });
});

describe('sliceSteps', () => {
  it('puts each triangle once in the piece its middle lies in, on the mesh\'s own vertices, and is kept for the next', () => {
    const geo = new TorusKnotGeometry(1, 0.4, 60, 12);
    const toWorld = new Matrix4().makeRotationZ(0.7).setPosition(3, 0, 1);
    const cellOf = (x: number, y: number) => (y > 0 ? 1 : 0) + (x > 3 ? 2 : 0);
    const run = () => {
      const steps = sliceSteps(geo, toWorld, cellOf, 5);
      for (;;) {
        const r = steps.next();
        if (r.done) return r.value;
      }
    };
    const { geos, picks } = run();
    const names = (g: BufferGeometry) => Array.from({ length: g.index!.count / 3 }, (_, t) => [0, 1, 2].map((q) => g.index!.getX(t * 3 + q)).join());
    expect(geos.flatMap((g) => (g ? names(g) : [])).sort()).toEqual(names(geo).sort());
    expect(geos[4]).toBeNull();
    const v = new Vector3(), mid = new Vector3(), pos = geo.getAttribute('position');
    geos.forEach((g, c) => {
      if (!g) return;
      expect(g.getAttribute('position')).toBe(pos);
      expect(picks[c].length).toBeGreaterThan(0);
      const own = new Set(g.index!.array);
      expect(picks[c].every((i) => own.has(i))).toBe(true);
      for (let t = 0; t < g.index!.count; t += 3) {
        mid.set(0, 0, 0);
        for (let q = 0; q < 3; q++) mid.addScaledVector(v.fromBufferAttribute(pos, g.index!.getX(t + q)).applyMatrix4(toWorld), 1 / 3);
        expect(cellOf(mid.x, mid.y)).toBe(c);
      }
    });
    expect(run().geos).toBe(geos);
  });
});
