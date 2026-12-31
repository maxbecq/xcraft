import { describe, expect, it, vi } from 'vitest';
import type { Material, Mesh } from 'three';
import { cutCorner, heightAt, LEVEL_HEIGHT } from './map';
import { BRIDGE_FLANK_DEPTH, buildTerrain, desertZones, inlandOf, quakeFadeAt, rimTexture, setBiome } from './terrain';
import { BRIDGE_JOINT_FUSE } from './render/bridgewing';
import { BIOMES } from './render/biome';

// Codex, 2026-11-26: the limit that eases a cliff's foot under the band also moved the wall's top row, which hangs
// from the plateau's edge: where the edge is pushed well out (an inner corner), the two meshes parted along that line
// (0.075 tile on Origine).
describe('a cliff\'s wall', () => {
  for (const biome of ['desert', 'glace', 'alien'] as const) it(`hangs from the plateau's edge: its top row lies on each side of the edge, corners included (${biome})`, () => {
    setBiome(BIOMES[biome]); // glace: a wall in ledges
    // A plateau with bays and spurs, for inner and outer corners.
    const N = 40;
    const level = new Uint8Array(N * N);
    for (let y = 6; y < 34; y++) for (let x = 6; x < 34; x++) if (!(x < 12 && y % 12 < 6) && !(y < 12 && x % 12 < 6) && !(x > 27 && y % 10 < 5) && !(y > 27 && x % 10 < 5)) level[y * N + x] = 1;
    const map = { width: N, height: N, level, ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    // The ground's textures are painted on canvases: none here, and none looked at.
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas }); // the walls' picture is loaded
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
    setBiome(BIOMES.desert);
  });
});

// Backlog 584: a diagonal cliff over a chasm, or three levels at a corner: each wall leans by its own height, their ends
// parted and the void showed between them.
describe('walls of different heights meeting at a corner', () => {
  it.each(['desert', 'glace', 'alien'])('leave no slit between their ends (%s)', async (biome) => {
    const { buildMap, MAPS } = await import('./maps');
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
    setBiome(BIOMES[biome]);
    const map = buildMap(MAPS['l-anneau-remastered'], 2, biome);
    const g = (buildTerrain(map).children[1] as Mesh).geometry;
    const p = g.getAttribute('position');
    const at = (k: number) => [p.getX(k), p.getY(k), p.getZ(k)];
    const key = (a: number[]) => a.map((v) => Math.round(v * 1000)).join();
    const edges = new Map<string, [number, number[], number[]]>();
    for (let k = 0; k < (g.index?.count ?? p.count); k += 3) {
      const tri = [0, 1, 2].map((i) => at(g.index ? g.index.getX(k + i) : k + i));
      for (let i = 0; i < 3; i++) {
        const [a, b] = [tri[i], tri[(i + 1) % 3]];
        const e = [key(a), key(b)].sort().join('|');
        edges.set(e, [(edges.get(e)?.[0] ?? 0) + 1, a, b]);
      }
    }
    // A wall's end left open runs down leaning; closed, only the corner's plumb line is left. Down the chasm: that is where the void shows.
    const open = [...edges.values()].filter(([n, a, b]) => n === 1 && Math.max(a[1], b[1]) < -0.25 && Math.abs(a[1] - b[1]) > 0.03 && Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.01 && Math.hypot(a[0] - b[0], a[2] - b[2]) < 2 * Math.abs(a[1] - b[1]) && Math.min(a[0], a[2]) > 1 && Math.max(a[0], a[2]) < map.width - 1);
    expect(open.length, JSON.stringify(open.slice(0, 6))).toBe(0);
    setBiome(BIOMES.desert);
  }, 60000);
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
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas }); // the walls' picture is loaded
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
  it('meets the chasm\'s walls at its abutments, its flank and theirs joined down to where the flank stops', async () => {
    const { buildMap, MAPS } = await import('./maps');
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
    setBiome(BIOMES.violet);
    const map = buildMap(MAPS['les-ponts'], 2, 'violet');
    // The ground, the chasm's walls, then the bridges' top and their flanks.
    const [, walls, deck, flanks, ...rest] = buildTerrain(map).children as Mesh[];
    const wings = rest.filter((m) => m.userData.noPick && m.castShadow); // not the middle one's back, in no shadow
    expect(wings.length).toBe(3);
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
    // Every tenth of a tile down to where the flanks stop (BRIDGE_FLANK_DEPTH under their top there, less a row: their
    // last ones end unevenly; the rock below is the bridge's wing, render/bridgewing.ts). Codex 21/12: the bridge's top
    // was taken at its tiles' level, above the flanks at the abutments, so no cut met them and none was checked. Now
    // each corner from its own flanks' top, and every cut must meet both surfaces.
    const fp0 = flanks.geometry.getAttribute('position');
    let cuts = 0;
    for (const [cx, cz] of corners) {
      let ftop = -Infinity;
      for (let k = 0; k < fp0.count; k++) if (Math.hypot(fp0.getX(k) - cx, fp0.getZ(k) - cz) < 1.2) ftop = Math.max(ftop, fp0.getY(k));
      expect(ftop, `${cx},${cz}`).toBeGreaterThan(-Infinity);
      for (let y = ftop - 0.05; y >= ftop - BRIDGE_FLANK_DEPTH + 0.15; y -= 0.1) {
        const near = (s: [number, number][]) => s.filter(([x, z]) => Math.hypot(x - cx, z - cz) < 1.2);
        const [a, b] = [near(section(walls, y)), near(section(flanks, y))];
        expect(a.length && b.length, `${cx},${cz} y ${y}: paroi ${a.length}, flanc ${b.length}`).toBeGreaterThan(0);
        let gap = Infinity;
        for (const [x, z] of b) for (const [u, w] of a) gap = Math.min(gap, Math.hypot(x - u, z - w));
        expect(gap, `${cx},${cz} y ${y}`).toBeLessThan(0.005);
        cuts++;
      }
    }
    expect(cuts).toBeGreaterThanOrEqual(corners.length * 2);
    // The chasm's walls go on down there: cut short by a bridge, they left the void showing beside it (the user, 22/12).
    const low = section(walls, -4);
    for (const [cx, cz] of corners) expect(low.some(([x, z]) => Math.hypot(x - cx, z - cz) < 1.5), `${cx},${cz} : pas de paroi à -4`).toBe(true);
    // Thor strikes near an abutment, by the bridge's rim (76, 9), 0.1 s ago: the lift each mesh's shader gives a point (QUAKE_GLSL, its
    // ring and jolt, none at a wall by quakeFade; a flank's by its `fuse` too). The rim's walls stay put. Both joints, the
    // bridge's top on its flank and the flank on the rim's wall, keep shut as the wave passes (Codex 22/12).
    const a = 0.1;
    const lift = quakeAt(76, 9, a);
    const key = (x: number, y: number, z: number) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    const points = (m: Mesh) => {
      const p = m.geometry.getAttribute('position');
      return new Set(Array.from({ length: p.count }, (_, k) => key(p.getX(k), p.getY(k), p.getZ(k))));
    };
    const rim = points(walls);
    // The top's points by tenth of a tile, to find the one a flank's point lies on (the two drawn apart, a hair off).
    const dp = deck.geometry.getAttribute('position');
    const cells = new Map<string, number[]>();
    const cell = (x: number, z: number) => `${Math.floor(x * 10)},${Math.floor(z * 10)}`;
    for (let k = 0; k < dp.count; k++) cells.set(cell(dp.getX(k), dp.getZ(k)), [...(cells.get(cell(dp.getX(k), dp.getZ(k))) ?? []), k]);
    const onDeck = (x: number, y: number, z: number) => {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const k of cells.get(cell(x + i / 10, z + j / 10)) ?? []) if (Math.hypot(dp.getX(k) - x, dp.getZ(k) - z) < 0.03 && Math.abs(dp.getY(k) - y) < 0.05) return k;
      return -1;
    };
    const fp = flanks.geometry.getAttribute('position');
    const fuse = flanks.geometry.getAttribute('fuse');
    let [onRim, onTop, shaken] = [0, 0, 0];
    for (let k = 0; k < fp.count; k++) {
      const [x, y, z] = [fp.getX(k), fp.getY(k), fp.getZ(k)];
      const moved = lift(x, z) * fuse.getX(k);
      if (Math.abs(moved) > 0.01) shaken++;
      if (rim.has(key(x, y, z))) (onRim++, expect(moved, `rive ${x},${y},${z}`).toBe(0));
      const d = onDeck(x, y, z);
      if (d >= 0) (onTop++, expect(Math.abs(moved - lift(dp.getX(d), dp.getZ(d))), `tablier ${x},${y},${z}`).toBeLessThan(0.005));
    }
    // The wing under the flanks shakes as their foot does where it starts, less and less down it at their rate (Codex
    // 21/12: it stood still and the joint opened), in its drawing and its shadow alike.
    for (const w of wings) {
      const wp = w.geometry.getAttribute('position');
      const wf = w.geometry.getAttribute('fuse');
      let most = 0;
      for (let k = 0; k < wp.count; k++) most = Math.max(most, wf.getX(k));
      expect(most).toBeCloseTo(1 - BRIDGE_FLANK_DEPTH / LEVEL_HEIGHT, 3);
      const wt = wpTop(wp);
      let mid = 0;
      for (let k = 0; k < wp.count; k++) {
        const f = wf.getX(k);
        if (f > 0.01 && f < most - 0.01) (mid++, expect(Math.abs(f - (most - (wt - 0.4 - wp.getY(k)) / LEVEL_HEIGHT))).toBeLessThan(1e-4));
      }
      expect(mid).toBeGreaterThan(20);
      expect((w.material as Material).customProgramCacheKey()).toContain('shaken');
      expect(w.customDepthMaterial?.customProgramCacheKey()).toContain('shaken');
    }
    // Where the flanks' foot lies on a wing, both shaken alike: a point of its last rows (as little shaken as any of it)
    // and one of the wing within 0.25 part by under 0.005 at the strongest blow (0.24 high), whatever the flank's
    // height there (Codex 22/12: 0.69 on 0.60, so no foot as little shaken as the wing then). Higher up, the flank
    // moves more than the wing behind it, over it, as the bridge's top does.
    const wingAt = new Map<string, number[][]>();
    const box = (x: number, y: number, z: number) => `${Math.floor(x * 4)},${Math.floor(y * 4)},${Math.floor(z * 4)}`;
    for (const w of wings) {
      const [wp, wf] = [w.geometry.getAttribute('position'), w.geometry.getAttribute('fuse')];
      for (let k = 0; k < wp.count; k++) {
        const b = box(wp.getX(k), wp.getY(k), wp.getZ(k));
        wingAt.set(b, [...(wingAt.get(b) ?? []), [wp.getX(k), wp.getY(k), wp.getZ(k), wf.getX(k)]]);
      }
    }
    let [pairs, apart] = [0, 0];
    for (let k = 0; k < fp.count; k++) {
      const [x, y, z] = [fp.getX(k), fp.getY(k), fp.getZ(k)];
      if (fuse.getX(k) > BRIDGE_JOINT_FUSE + 1e-6) continue;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let l = -1; l <= 1; l++)
            for (const [u, v, w, f] of wingAt.get(box(x + i / 4, y + j / 4, z + l / 4)) ?? [])
              if (Math.hypot(u - x, v - y, w - z) < 0.25) (pairs++, (apart = Math.max(apart, 0.24 * Math.abs(f - fuse.getX(k)))));
    }
    expect(pairs).toBeGreaterThan(100);
    expect(apart).toBeLessThan(0.005);
    expect(onRim).toBeGreaterThan(20);
    expect(onTop).toBeGreaterThan(20);
    expect(shaken).toBeGreaterThan(20);
    setBiome(BIOMES.desert);
  });
});

/** The lift a blow at x0, z0, `a` seconds old, gives a point of the ground, as the shaders have it (QUAKE_GLSL quakeShift). */
function quakeAt(x0: number, z0: number, a: number): (x: number, z: number) => number {
  const corner = (x: number, z: number) => {
    const d = Math.hypot(x - x0, z - z0);
    const r = d - a * 6;
    const fade = 1 - a / 1.2;
    const e = Math.min(1, Math.max(0, (10 - d) / 8));
    return (0.24 * Math.exp(-r * r * 1.2) * fade * fade * e * e * (3 - 2 * e) + 0.07 * Math.sin(a * 70) * Math.exp(-a * 6) * Math.exp(-d * 0.45)) * quakeFadeAt(x, z);
  };
  return (x, z) => {
    const [i, j] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [x - i, z - j];
    return (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) + (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v;
  };
}

describe('the ground under Thor\'s blow (backlog 474)', () => {
  /**
   * How far a blow parts a mesh from itself within 9 tiles: each side of its triangles, and the points of others lying
   * on it (tiles cut finer beside plain ones), lifted as it is there. The number of such points, the widest slit.
   */
  const parts = (m: Mesh, lift: (x: number, z: number) => number, near: (x: number, z: number) => boolean): [number, number] => {
    const p = m.geometry.getAttribute('position');
    const idx = m.geometry.getIndex();
    const at = (k: number) => (idx ? idx.getX(k) : k);
    const cells = new Map<string, number[]>();
    for (let k = 0; k < p.count; k++) {
      const c = `${Math.floor(p.getX(k))},${Math.floor(p.getZ(k))}`;
      if (near(p.getX(k), p.getZ(k))) cells.set(c, [...(cells.get(c) ?? []), k]);
    }
    let [joints, slit] = [0, 0];
    for (let t = 0; t < (idx ? idx.count : p.count); t += 3)
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
        const [a, b] = [at(t + i), at(t + j)];
        const [ax, ay, az, bx, by, bz] = [p.getX(a), p.getY(a), p.getZ(a), p.getX(b), p.getY(b), p.getZ(b)];
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
        if (!near(ax, az) || l2 < 0.25) continue;
        for (let cz = Math.floor(Math.min(az, bz)); cz <= Math.max(az, bz); cz++)
          for (let cx = Math.floor(Math.min(ax, bx)); cx <= Math.max(ax, bx); cx++)
            for (const k of cells.get(`${cx},${cz}`) ?? []) {
              const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
              const f = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2;
              if (f < 0.02 || f > 0.98 || Math.hypot(x - ax - (bx - ax) * f, z - az - (bz - az) * f) > 2e-3 || Math.abs(y - ay - (by - ay) * f) > 2e-3) continue;
              joints++;
              slit = Math.max(slit, Math.abs(lift(x, z) - lift(ax, az) * (1 - f) - lift(bx, bz) * f));
            }
      }
    return [joints, slit];
  };

  it('opens no slit: between tiles cut finer and plain ones, nor along the top of a wall', async () => {
    const { buildMap, MAPS } = await import('./maps');
    const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
    const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
    vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
    for (const [id, biome, blows] of [['origine-remastered', 'desert', [[24, 24]]], ['les-ponts', 'violet', [[76, 9], [54, 50]]]] as const) {
      setBiome(BIOMES[biome]);
      const all = buildTerrain(buildMap(MAPS[id], 2, biome)).children as Mesh[];
      const [ground, walls] = all;
      const deck = id === 'les-ponts' ? all[2] : null;
      for (const [x0, z0] of blows) {
        const lift = quakeAt(x0, z0, 0.13);
        const near = (x: number, z: number) => Math.hypot(x - x0, z - z0) < 9;
        let moved = 0;
        for (const m of deck ? [ground, deck] : [ground]) {
          const [joints, slit] = parts(m, lift, near);
          expect(joints, id).toBeGreaterThan(20);
          // A bridge's sides shake too, and two of its slanted edges run past their tile: under 0.03, about a pixel.
          expect(slit, `${id} ${x0},${z0}`).toBeLessThan(m === deck ? 0.03 : 0.01);
          const p = m.geometry.getAttribute('position');
          for (let k = 0; k < p.count; k++) moved = Math.max(moved, lift(p.getX(k), p.getZ(k)));
        }
        expect(moved, `${id} ${x0},${z0} : le sol ne bouge plus`).toBeGreaterThan(0.02);
        // The walls' top stays put, and so does the ground's edge on it (not over a wall going on hidden under a deck,
        // its top sunk 0.12 below: the ground and the deck move as one there).
        const lit = new Map<string, number>();
        const w = walls.geometry.getAttribute('position');
        const key = (x: number, z: number) => `${Math.round(x * 20)},${Math.round(z * 20)}`;
        for (let k = 0; k < w.count; k++) if (near(w.getX(k), w.getZ(k))) lit.set(key(w.getX(k), w.getZ(k)), Math.max(w.getY(k), lit.get(key(w.getX(k), w.getZ(k))) ?? -Infinity));
        const p = ground.geometry.getAttribute('position');
        let [edge, off] = [0, 0];
        for (let k = 0; k < p.count; k++) if ((lit.get(key(p.getX(k), p.getZ(k))) ?? -Infinity) > p.getY(k) - 0.1) (edge++, (off = Math.max(off, Math.abs(lift(p.getX(k), p.getZ(k))))));
        expect(edge, id).toBeGreaterThan(20);
        expect(off, `${id} ${x0},${z0}`).toBe(0);
      }
    }
    setBiome(BIOMES.desert);
  }, 60000);
});

describe('the volcano\'s basalt', () => {
  it('of the upper plateaus is measured in from a lower level, a ramp and the map\'s edge alike', () => {
    const [W, H] = [30, 30];
    const level = Uint8Array.from({ length: W * H }, (_, i) => (i % W < 10 ? 1 : 2));
    const ramp = Array.from({ length: W * H }, (_, i) => (i % W === 10 && i >= 12 * W && i < 18 * W ? 'e' : null));
    const d = inlandOf({ width: W, height: H, level, ramp, rampStep: new Uint8Array(W * H) } as never);
    const at = (x: number, y: number) => Math.round((d[y * (W + 1) + x] / 255) * 5);
    expect([at(5, 8), at(10, 8), at(12, 8), at(20, 8)]).toEqual([0, 0, 2, 5]);
    expect([at(11, 15), at(13, 15)]).toEqual([0, 2]);
    expect([at(30, 8), at(28, 8), at(20, 0), at(20, 3)]).toEqual([0, 2, 0, 3]);
  });

  it('keeps to the walls of the middle level: none in its middle, none on the other levels, none by a ramp', () => {
    // From west to east: 10 tiles low, 20 middle, 10 high; a ramp on the low side, rows 14 to 25.
    const [W, H] = [40, 40];
    const level = Uint8Array.from({ length: W * H }, (_, i) => (i % W < 10 ? 0 : i % W < 30 ? 1 : 2));
    const ramp = Array.from({ length: W * H }, (_, i) => (i % W === 9 && i >= 14 * W && i < 26 * W ? 'e' : null));
    const rim = rimTexture({ width: W, height: H, level, ramp, rampStep: new Uint8Array(W * H) } as never).image.data as Uint8Array;
    const at = (x: number, y: number) => rim[y * (W + 1) + x];
    expect(at(10, 5)).toBe(255);
    expect(at(30, 5)).toBe(255);
    expect(at(13, 5)).toBeGreaterThan(0);
    expect(at(13, 5)).toBeLessThan(at(11, 5));
    expect(at(20, 5)).toBe(0);
    expect(at(2, 5)).toBe(0);
    expect(at(38, 5)).toBe(0);
    expect(at(10, 20)).toBe(0);
  });
});

/** The highest point of a mesh's positions. */
function wpTop(p: { count: number; getY: (k: number) => number }): number {
  let t = -Infinity;
  for (let k = 0; k < p.count; k++) t = Math.max(t, p.getY(k));
  return t;
}

it("the desert's stony flats lie along the cliffs and on the heights, its ripples out in the open", async () => {
  const { buildMap, MAPS } = await import('./maps');
  setBiome(BIOMES.desert);
  const map = buildMap(MAPS['origine-remastered'], 2, 'desert');
  const { ripples, stones, flank } = desertZones(map);
  const w = map.width + 1;
  const at = (x: number, z: number) => map.level[Math.min(map.height - 1, Math.max(0, z)) * map.width + Math.min(map.width - 1, Math.max(0, x))];
  let [open, bare] = [0, 0];
  for (let i = 0; i < stones.length; i++) {
    const [x, z] = [i % w, Math.floor(i / w)];
    const near = (r: number) => [-r, 0, r].some((dz) => [-r, 0, r].some((dx) => at(x + dx, z + dz) !== at(x, z)));
    expect(ripples[i] + stones[i]).toBeLessThanOrEqual(1.0001);
    const ramp = [-3, -2, -1, 0, 1, 2].some((dz) => [-3, -2, -1, 0, 1, 2].some((dx) => map.ramp[(z + dz) * map.width + x + dx]));
    if (near(1) && !ramp) expect(ripples[i]).toBe(0); // (by a ramp the level changes with no cliff)
    // stones away from any cliff: only up on the heights
    if (stones[i] > 0.05 && at(x, z) < 2) expect([1, 2, 3, 4, 5, 6, 7, 8].some(near)).toBe(true);
    open += ripples[i] > 0.5 ? 1 : 0;
    bare += stones[i] > 0.5 ? 1 : 0;
  }
  // both seen, and neither covers the map: plain sand is left between them
  for (const n of [open, bare]) expect(n / stones.length).toBeGreaterThan(0.1);
  expect((open + bare) / stones.length).toBeLessThan(0.75);
  // a ramp's stones: down its sides, never across the way up
  let [sides, middles] = [0, 0];
  flank.forEach((d, i) => {
    const [x, z] = [i % w, Math.floor(i / w)];
    const ramps = [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]].filter(([tx, tz]) => tx >= 0 && tz >= 0 && tx < map.width && tz < map.height && map.ramp[tz * map.width + tx]).length;
    if (d === 0) expect(ramps).toBeGreaterThan(0);
    if (ramps === 4) expect(d).toBeGreaterThan(0);
    sides += d === 0 ? 1 : 0;
    middles += ramps === 4 ? 1 : 0;
  });
  expect(Math.min(sides, middles)).toBeGreaterThan(0);
  expect(desertZones(map).stones).toBe(stones); // worked out once per map
});
