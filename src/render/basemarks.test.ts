// @ts-expect-error node types are not in the app's tsconfig
import { existsSync, readFileSync } from 'node:fs';
import { DataTexture, Mesh, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import '../terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { buildMap, MAPS } from '../maps';
import { BASE_MARKS, baseMarks } from './basemarks';

// no document under Node to load a picture with
vi.mock('./textures', async (original) => ({ ...await original<typeof import('./textures')>(), picture: () => new Texture() }));

describe('the marks of the bases\' spots', () => {
  it('lays one under each base, centred on its headquarters, and none on a planet without', () => {
    const map = buildMap(MAPS.sanctuaire, 2);
    const fog = new DataTexture();
    const root = baseMarks(map, 'sanctuaire', fog)!;
    expect(root.children.length).toBe(map.sites!.length);
    root.children.forEach((o, i) => {
      const g = (o as Mesh).geometry;
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect([(min.x + max.x) / 2, (min.z + max.z) / 2]).toEqual([map.sites![i].hq[0] + 2, map.sites![i].hq[1] + 2]);
    });
    expect(baseMarks(map, 'desert', fog)).toBeNull();
  });
  it('has its pictures', () => {
    for (const { name, lit } of Object.values(BASE_MARKS))
      for (const s of ['', '-n', ...(lit ? ['-e'] : [])]) expect(existsSync(`public/textures/emplacements/${name}${s}.webp`), name + s).toBe(true);
  });
  it('has the shape of each relief', () => {
    const glb = readFileSync('public/models/emplacements.glb', 'latin1');
    for (const { name, relief } of Object.values(BASE_MARKS)) if (relief) expect(glb, name).toContain(`"name":"${name}"`);
  });
});
