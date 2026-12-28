import { afterEach, expect, it, vi } from 'vitest';
import type { BufferAttribute, Mesh } from 'three';
import { buildTerrain, setBiome } from './terrain';
import { BIOMES } from './render/biome';
import { LEVEL_HEIGHT } from './map';
import { buildMap, MAPS } from './maps';

afterEach(() => { vi.unstubAllGlobals(); setBiome(BIOMES.desert); });

/** The volcano's ground and walls in points, by the wall's own (`fuse` at its top: 1). */
function built() {
  const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
  vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas }); // the walls' picture is loaded
  setBiome(BIOMES.volcan);
  const map = buildMap(MAPS['le-col-remastered'], 2, 'volcan');
  const [ground, walls] = buildTerrain(map).children as Mesh[];
  // A ramp's sides aside: they keep their own line, under the ground's points.
  const byRamp = (x: number, z: number) => [-0.6, 0, 0.6].some((dx) => [-0.6, 0, 0.6].some((dz) => map.ramp[Math.floor(z + dz) * map.width + Math.floor(x + dx)]));
  const parts = [ground, walls].map((m) => ({ p: m.geometry.getAttribute('position') as BufferAttribute, f: m.geometry.getAttribute('fuse') as BufferAttribute }));
  return { ground: parts[0], walls: parts[1], byRamp };
}

it('the upper cliffs\' broken crest still meets the ground along it', () => {
  const { ground, walls, byRamp } = built();
  const at = new Set<string>();
  const key = (x: number, y: number, z: number) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
  for (let i = 0; i < ground.p.count; i++) if (ground.p.getY(i) > 1.6 * LEVEL_HEIGHT) for (const dx of [-0.02, 0, 0.02]) for (const dy of [-0.02, 0, 0.02]) for (const dz of [-0.02, 0, 0.02]) at.add(key(ground.p.getX(i) + dx, ground.p.getY(i) + dy, ground.p.getZ(i) + dz));
  let [tops, off] = [0, 0];
  for (let i = 0; i < walls.p.count; i++) {
    if (walls.f.getX(i) !== 1 || walls.p.getY(i) < 1.6 * LEVEL_HEIGHT || byRamp(walls.p.getX(i), walls.p.getZ(i))) continue;
    tops++;
    if (!at.has(key(walls.p.getX(i), walls.p.getY(i), walls.p.getZ(i)))) off++;
  }
  expect(tops).toBeGreaterThan(500);
  expect(off).toBe(0);
});
