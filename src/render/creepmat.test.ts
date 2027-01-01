import { expect, it, vi } from 'vitest';
import { heightAt } from '../map';
import { buildMap, MAPS } from '../maps';
import { FILM } from './creepanchor';
import { CREEP_MAT, diodes, layMat, MAT, matSheet, matTextures } from './creepmat';
import type { P } from './pcb';

it('is off unless asked for', () => expect(CREEP_MAT).toBe(false));

it('the arteries cover at most a quarter of it, the circuit the rest: no bare place as wide as a tile, nothing touching', () => {
  const { ribbons, board } = layMat();
  expect(ribbons.length).toBeGreaterThan(2);
  const C = 4, N = MAT * C, owner = new Int32Array(N * N).fill(-1);
  let clash = 0;
  const draw = (pts: P[], r: number, id: number) => {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * C) || 1;
      for (let k = 0; k <= n; k++) {
        const [x, y] = [(a[0] + ((b[0] - a[0]) * k) / n) * C, (a[1] + ((b[1] - a[1]) * k) / n) * C], rc = r * C;
        for (let v = Math.ceil(y - rc); v <= y + rc; v++)
          for (let u = Math.ceil(x - rc); u <= x + rc; u++) {
            if ((u - x) ** 2 + (v - y) ** 2 > rc * rc) continue;
            const c = (((v % N) + N) % N) * N + (((u % N) + N) % N);
            if (owner[c] >= 0 && owner[c] !== id && !(owner[c] < 100 && id >= 100)) clash++; // (a branch joins its artery)
            if (owner[c] < 0) owner[c] = id;
          }
      }
    }
  };
  ribbons.forEach((q, i) => draw(q.mid, q.half, i));
  const share = owner.filter((v) => v >= 0).length / owner.length;
  expect(share).toBeLessThan(0.25);
  expect(share).toBeGreaterThan(0.1);
  board.tracks.forEach((t, i) => draw(t.pts, t.w / 2, 100 + i));
  expect(clash).toBe(0);
  for (const p of [...board.holes, ...board.stitches]) draw([p, p], 0.4, 99999);
  // the widest bare disc, by a distance sweep
  const d = Float32Array.from(owner, (v) => (v >= 0 ? 0 : 1e4)), at = (x: number, y: number) => ((y + N) % N) * N + ((x + N) % N);
  for (let turn = 0; turn < 2; turn++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[at(x, y)] = Math.min(d[at(x, y)], d[at(x - 1, y)] + 1, d[at(x, y - 1)] + 1, d[at(x - 1, y - 1)] + 1.414, d[at(x + 1, y - 1)] + 1.414);
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) d[at(x, y)] = Math.min(d[at(x, y)], d[at(x + 1, y)] + 1, d[at(x, y + 1)] + 1, d[at(x + 1, y + 1)] + 1.414, d[at(x - 1, y + 1)] + 1.414);
  }
  const widest = (d.reduce((m, v) => Math.max(m, v), 0) * 2) / C / (MAT / 16);
  console.log(`arteries ${(share * 100).toFixed(1)} %, tracks ${board.tracks.length}, parts ${board.parts.length}, widest bare ${widest.toFixed(2)} tile`);
  expect(widest).toBeLessThan(1);
});

it('every vertex lies at the ground’s height, down a ramp too, two zones in one sheet', () => {
  const map = buildMap(MAPS['carrefour-remastered']);
  const g = matSheet(map, [{ owner: 0, x: 25, z: 11, r: 10 }, { owner: 0, x: 36, z: 13, r: 5 }]);
  const p = g.getAttribute('position'), seen = new Set<string>(), heights = new Set<number>();
  for (let i = 0; i < p.count; i++) {
    expect(p.getY(i)).toBeCloseTo(heightAt(map, p.getX(i), p.getZ(i)) + FILM, 4);
    heights.add(Math.round(p.getY(i) * 10));
    seen.add(`${p.getX(i)},${p.getZ(i)}`);
  }
  expect(seen.size).toBe(p.count); // no place drawn twice
  expect(heights.size).toBeGreaterThan(8);
});

it('opens round a well, whose glow lies on the ground', () => {
  const map = buildMap(MAPS['carrefour-remastered']), [x, y] = map.fields!.find((f) => f[2] === 3)!;
  const g = matSheet(map, [{ owner: 0, x: x + 1.5, z: y + 1.5, r: 6 }]);
  const p = g.getAttribute('position'), rim = g.getAttribute('aRim');
  const near = (a: number, b: number) => Array.from({ length: p.count }, (_, i) => i).filter((i) => { const d = Math.hypot(p.getX(i) - x - 1.5, p.getZ(i) - y - 1.5); return d >= a && d < b; }).map((i) => rim.getX(i));
  expect(Math.max(...near(0, 0.7))).toBe(0);
  expect(Math.max(...near(2, 3))).toBe(1);
});

it('few diodes, here and there, each on a pad of its own', () => {
  const { board } = layMat(), lit = diodes(board), pads = new Set(board.tracks.flatMap((t) => [t.pts[0], t.pts[t.pts.length - 1]]));
  expect(lit.length).toBeGreaterThan(14);
  expect(lit.length).toBeLessThan(34); // 256 tiles of pattern
  for (const p of lit) expect(pads.has(p)).toBe(true);
  for (const p of lit) for (const q of lit) if (p !== q) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(1.3);
});

it('leaves no small hole nor scrap between zones, and keeps the wells open', () => {
  const ctx = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(64 * 64 * 4) }) : () => ctx), set: () => true }) as never;
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const sides = [['carrefour-remastered', [[26.5, 12.5, 10], [37, 14, 5], [14, 12, 10]]], ['thermes', [[16, 14, 10], [30, 14, 10], [40.5, 15.5, 5]]]] as const;
  const all = sides.map(([id, l]) => {
    const map = buildMap(MAPS[id]), zones = l.map(([x, z, r]) => ({ owner: 0, x, z, r }));
    return { map, zones, raw: matSheet(map, zones) }; // before the textures: as it came
  });
  const lay = matTextures(64, (n) => new Float32Array(n * n)).lay.image as unknown as { data: Uint8Array; width: number };
  vi.unstubAllGlobals();
  type Sheet = ReturnType<typeof matSheet>;
  const small = (g: Sheet, raw: Sheet) => {
    const p = g.getAttribute('position'), rim = g.getAttribute('aRim'), at = new Map<string, number>(), N = lay.width, seen = new Set<number>();
    for (let i = 0; i < p.count; i++) at.set(`${p.getX(i)},${p.getZ(i)}`, i);
    const px = (v: number) => ((Math.floor((v / 16) * N) % N) + N) % N;
    const on = (i: number) => rim.getX(i) + (0.32 * lay.data[(px(p.getZ(i)) * N + px(p.getX(i))) * 4]) / 255 > 0.75;
    const wall = (i: number) => g.getAttribute('aLie').getX(i) > 0.7;
    let holes = 0, scraps = 0;
    for (let s = 0; s < p.count; s++) {
      if (seen.has(s) || wall(s)) continue;
      const todo = [s];
      let n = 0, open = false;
      seen.add(s);
      while (todo.length) {
        const i = todo.pop()!;
        n++;
        if (raw.getAttribute('aRim').getX(i) === 0) open = true;
        for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
          const q = at.get(`${p.getX(i) + a},${p.getZ(i) + b}`);
          if (q === undefined || wall(q)) open = true;
          else if (!seen.has(q) && on(q) === on(s)) seen.add(q), todo.push(q);
        }
      }
      if (on(s) ? n < 6 : !open && n < 16) on(s) ? scraps++ : holes++;
    }
    return [holes, scraps];
  };
  for (const { map, zones, raw } of all) {
    const before = small(raw, raw), t = performance.now(), mended = matSheet(map, zones), ms = performance.now() - t, after = small(mended, raw);
    console.log(`holes, scraps: ${before} before, ${after} after; sheet in ${ms.toFixed(1)} ms`);
    expect(before[0] + before[1]).toBeGreaterThan(0);
    expect(after).toEqual([0, 0]);
    const rim = mended.getAttribute('aRim'), was = raw.getAttribute('aRim');
    for (let i = 0; i < rim.count; i++) if (was.getX(i) === 0) expect(rim.getX(i)).toBe(0);
  }
});
