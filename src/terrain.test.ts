import { describe, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
import { cutCorner, heightAt, LEVEL_HEIGHT } from './map';
import { buildTerrain, setBiome } from './terrain';
import { BIOMES } from './render/biome';

// Codex, 2026-11-26: the limit that eases a cliff's foot under the band also moved the wall's top row, which hangs
// from the plateau's edge: where the edge is pushed well out (an inner corner), the two meshes parted along that line
// (0.075 tile on Origine).
describe('a cliff\'s wall', () => {
  it('hangs from the plateau\'s edge: its top row lies on each side of the edge, corners included', () => {
    // A plateau with bays and spurs, for inner and outer corners.
    const N = 40;
    const level = new Uint8Array(N * N);
    for (let y = 6; y < 34; y++) for (let x = 6; x < 34; x++) if (!(x < 12 && y % 12 < 6) && !(y < 12 && x % 12 < 6) && !(x > 27 && y % 10 < 5) && !(y > 27 && x % 10 < 5)) level[y * N + x] = 1;
    const map = { width: N, height: N, level, ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    // The ground's textures are painted on canvases: none here, and none looked at.
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    // The terrain's first two meshes: the ground, then the cliffs' walls.
    const [groundMesh, cliffMesh] = buildTerrain(map).children as Mesh[];
    const points = (m: Mesh) => {
      const p = m.geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
    };
    const ground = points(groundMesh);
    const walls = points(cliffMesh);
    const lv = (x: number, y: number) => level[y * N + x];
    // Natural ground's walled edges are jagged (edgeJag), the tiles along them cut finer: the wall's top row hangs from
    // the plateau's own points, so each of its points is one of the ground's. The plateau's walled tile sides, not by
    // a diagonal cliff (a cut corner), whose wall runs across its tile.
    const cut = (cx: number, cz: number) => [0, 1].some((i) => [0, 1].some((j) => cutCorner(map, cx - i, cz - j) >= 0));
    let edges = 0;
    for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++)
        for (const [dx, dy] of [[1, 0], [0, 1]])
          if (lv(x, y) !== lv(x + dx, y + dy) && !cut(x + dx, y + dy) && !cut(x + 1, y + 1) && !cut(x, y)) edges++;
    expect(edges).toBeGreaterThan(60);
    const key = (p: number[]) => p.map((v) => Math.round(v * 1000)).join(',');
    const high = new Set(ground.filter((p) => p[1] > LEVEL_HEIGHT - 0.4).map(key));
    const met = new Set(walls.filter((p) => high.has(key(p))).map(key));
    // WALL_SEGMENTS + 1 points a side, the ends shared: at least 7 a side.
    expect(met.size).toBeGreaterThanOrEqual(edges * 7);
  });
});

// Backlog 145: the ground at the map's edge has bumps and dunes, but the skirt under it and the land beyond were laid at
// the tile's flat height: a step where the ground stood higher, the skirt showing as a dark slit where it lay lower.
describe('the map\'s edge', () => {
  it('meets the land beyond with no step, and its skirt stays under the ground', () => {
    setBiome(BIOMES.lune); // dunes
    const N = 24;
    const level = new Uint8Array(N * N);
    for (let y = 0; y < 8; y++) for (let x = 10; x < 16; x++) level[y * N + x] = 1; // a plateau that ends on the edge
    const map = { width: N, height: N, level, ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const [groundMesh, cliffMesh, out] = buildTerrain(map).children;
    const points = (m: Mesh) => {
      const p = m.geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
    };
    const onEdge = ([x, , z]: number[]) => (x === 0 || x === N || z === 0 || z === N) && Number.isInteger(x) && Number.isInteger(z);
    // Per corner of the edge: the heights of the ground, of the land beyond, of the skirt.
    const at = (m: Mesh) => {
      const by = new Map<string, number[]>();
      for (const p of points(m).filter(onEdge)) by.set(`${p[0]},${p[2]}`, [...(by.get(`${p[0]},${p[2]}`) ?? []), p[1]]);
      return by;
    };
    const [ground, walls, land] = [at(groundMesh as Mesh), at(cliffMesh as Mesh), at(out.children[0] as Mesh)];
    expect(ground.size).toBe(4 * N);
    let uneven = 0;
    for (const [k, hs] of ground) {
      expect(Math.abs(Math.min(...hs) - land.get(k)![0]), `land at ${k}`).toBeLessThan(1e-4);
      expect(Math.max(...(walls.get(k) ?? [-9])), `skirt at ${k}`).toBeLessThan(Math.max(...hs) + 1e-4);
      if (Math.abs(hs[0] - Math.round(hs[0] / LEVEL_HEIGHT) * LEVEL_HEIGHT) > 0.1) uneven++;
    }
    expect(uneven).toBeGreaterThan(20); // the edge does roll
  });
});

// Backlog 87: on the volcano the cliff-top corners sink (a worn lip, sharp in places, rounder elsewhere); units and
// decor must stand on it, not float.
describe('a worn lip', () => {
  it('is where units stand: heightAt sinks at the plateau\'s edge, by varying amounts, not inside it nor below it', () => {
    setBiome(BIOMES.volcan);
    const N = 40;
    const level = new Uint8Array(N * N);
    for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) level[y * N + x] = 1;
    const map = { width: N, height: N, level, ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    expect(heightAt(map, 20, 20)).toBeCloseTo(LEVEL_HEIGHT);
    // The plateau's north edge, from its own tiles, and from the low tiles beyond.
    const drops = Array.from({ length: 29 }, (_, i) => LEVEL_HEIGHT - heightAt(map, 6 + i, 5.0001));
    expect(Math.max(...drops)).toBeGreaterThan(0.12);
    expect(Math.max(...drops)).toBeLessThan(0.3);
    expect(Math.min(...drops)).toBeLessThan(0.06);
    for (let i = 0; i < 29; i++) expect(heightAt(map, 6 + i, 4.9999)).toBeCloseTo(0);
    setBiome(BIOMES.desert);
  });
});

// Codex, 22/12: a natural bridge's flank (Les Ponts) went deeper than the chasm's walls and was shaped by its own
// depth, so at the abutments it parted from the wall it meets (0.10 tile at y -1, near 57,51).
describe('a natural bridge', () => {
  it('meets the chasm\'s walls at its abutments, its flank and theirs joined all the way down', async () => {
    const { buildMap, MAPS } = await import('./maps');
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
    setBiome(BIOMES.violet);
    const map = buildMap(MAPS['les-ponts'], 2, 'violet');
    // The ground, the chasm's walls, then the bridges' top and their flanks.
    const [, walls, , flanks] = buildTerrain(map).children as Mesh[];
    // Where a surface crosses the height y: the points where its triangles' edges do.
    const section = (m: Mesh, y: number) => {
      const p = m.geometry.getAttribute('position');
      const idx = m.geometry.getIndex();
      const at = (k: number) => (idx ? idx.getX(k) : k);
      const out: [number, number][] = [];
      for (let t = 0; t < (idx ? idx.count : p.count); t += 3) {
        const v = [0, 1, 2].map((k) => [p.getX(at(t + k)), p.getY(at(t + k)), p.getZ(at(t + k))]);
        for (const [A, B] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) {
          if ((A[1] - y) * (B[1] - y) >= 0) continue;
          const f = (y - A[1]) / (B[1] - A[1]);
          out.push([A[0] + (B[0] - A[0]) * f, A[2] + (B[2] - A[2]) * f]);
        }
      }
      return out;
    };
    // The grid corners where an arch tile, a plain one and the chasm meet: the abutments' edges.
    const W = map.width;
    const corners: [number, number][] = [];
    for (let z = 1; z < W; z++)
      for (let x = 1; x < W; x++) {
        const t = [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]].map(([a, b]) => b * W + a);
        if (t.some((i) => map.arch?.[i]) && t.some((i) => map.chasm?.[i]) && t.some((i) => !map.chasm?.[i] && !map.arch?.[i])) corners.push([x, z]);
      }
    expect(corners.length).toBeGreaterThan(4);
    // Every quarter tile down to the chasm walls' foot (the floor, less 0.08), the row the two share just over it included.
    const foot = -BIOMES.violet.chasm.depth * LEVEL_HEIGHT - 0.08;
    const ys = [...Array.from({ length: Math.floor((-1 - foot) / 0.25) + 1 }, (_, k) => -1 - k * 0.25), foot + 0.002];
    for (const y of ys) {
      const [a, b] = [section(walls, y), section(flanks, y)];
      for (const [cx, cz] of corners) {
        const near = (s: [number, number][]) => s.filter(([x, z]) => Math.hypot(x - cx, z - cz) < 1.2);
        let gap = Infinity;
        for (const [x, z] of near(b)) for (const [u, w] of near(a)) gap = Math.min(gap, Math.hypot(x - u, z - w));
        if (gap < Infinity) expect(gap, `${cx},${cz} y ${y}`).toBeLessThan(0.005);
      }
    }
    // Thor's quake lifts a flank by its `fuse` and leaves the rim's walls put: none of the points the two share takes any
    // (Codex 22/12: 144 of them did, the joint opened at the abutments as the blow passed).
    const wp = walls.geometry.getAttribute('position');
    const key = (x: number, y: number, z: number) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    const rim = new Set(Array.from({ length: wp.count }, (_, k) => key(wp.getX(k), wp.getY(k), wp.getZ(k))));
    const fp = flanks.geometry.getAttribute('position');
    const fuse = flanks.geometry.getAttribute('fuse');
    let shared = 0;
    let shaken = 0;
    for (let k = 0; k < fp.count; k++) {
      if (fuse.getX(k) > 0) shaken++;
      if (!rim.has(key(fp.getX(k), fp.getY(k), fp.getZ(k)))) continue;
      shared++;
      expect(fuse.getX(k), `${fp.getX(k)},${fp.getY(k)},${fp.getZ(k)}`).toBe(0);
    }
    expect(shared).toBeGreaterThan(20);
    expect(shaken).toBeGreaterThan(1000);
    setBiome(BIOMES.desert);
  });
});
