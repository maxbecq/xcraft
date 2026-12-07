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
    // The sides of the edge: the sides of the plateau's triangles along a tile side with low ground beyond.
    const sides: number[][][] = [];
    for (let i = 0; i < ground.length; i += 3) {
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [p, q] = [ground[i + a], ground[i + b]];
        if (p[1] < LEVEL_HEIGHT - 0.4 || q[1] < LEVEL_HEIGHT - 0.4) continue;
        const [px, pz, qx, qz] = [Math.round(p[0]), Math.round(p[2]), Math.round(q[0]), Math.round(q[2])];
        if (Math.abs(qx - px) + Math.abs(qz - pz) !== 1) continue;
        // The two tiles either side of the grid line from (px, pz) to (qx, qz).
        const [t1, t2] = px === qx ? [lv(px - 1, Math.min(pz, qz)), lv(px, Math.min(pz, qz))] : [lv(Math.min(px, qx), pz - 1), lv(Math.min(px, qx), pz)];
        // Not by a diagonal cliff (a cut corner), whose wall runs across its tile.
        const cut = (cx: number, cz: number) => [0, 1].some((i) => [0, 1].some((j) => cutCorner(map, cx - i, cz - j) >= 0));
        if (t1 !== t2 && !cut(px, pz) && !cut(qx, qz)) sides.push([p, q]);
      }
    }
    expect(sides.length).toBeGreaterThan(60);
    let least = 99;
    for (const [p, q] of sides) {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const along = new Set<number>();
      for (const [x, y, z] of walls) {
        const t = ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
        if (t > -1e-3 && t < 1 + 1e-3 && Math.hypot(x - p[0] - d[0] * t, y - p[1] - d[1] * t, z - p[2] - d[2] * t) < 1e-3) along.add(Math.round(t * 1000));
      }
      least = Math.min(least, along.size);
    }
    // WALL_SEGMENTS + 1 points a side.
    expect(least).toBe(8);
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
