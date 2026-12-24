import { type Mesh, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { buildTerrain, setBiome } from '../terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { createMatch } from '../sim/setup';
import { BIOMES } from './biome';
import { addDeposits } from './deposits';

// no document under Node to paint the stains and the ground on
const blank = () => new Proxy({}, { get: () => () => ({ addColorStop: () => {}, data: new Uint8ClampedArray(4 * 1024 * 1024) }), set: () => true });
vi.mock('./canvas', () => ({ canvas2d: () => [{}, blank()] }));

it('lays the minerals\' stains on the very triangles of the ground, so none of it comes through', () => {
  vi.stubGlobal('document', { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) });
  const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
  for (const id of ['glace', 'violet', 'ville']) {
    setBiome(BIOMES[id]);
    const drawn = new Set<string>();
    const key = (p: number[]) => [0, 3, 6].map((k) => p.slice(k, k + 3).map((n) => Math.round(n * 100)).join()).sort().join(' ');
    buildTerrain(w.map).traverse((o) => {
      const g = (o as Mesh).geometry;
      if (!g || !(o as Mesh).isMesh) return;
      const p = g.getAttribute('position');
      const at = (i: number) => { const v = g.index ? g.index.getX(i) : i; return [p.getX(v), p.getY(v), p.getZ(v)]; };
      for (let i = 0; i < (g.index?.count ?? p.count); i += 3) drawn.add(key([...at(i), ...at(i + 1), ...at(i + 2)]));
    });
    const scene = new Scene();
    addDeposits(scene, w.map, w, () => {});
    const stains = (scene.children as Mesh[]).filter((m) => m.geometry.getAttribute('position').count > 4);
    expect(stains.length).toBe([...w.entities.values()].filter((e) => e.type === 'minerai').length);
    let [on, all] = [0, 0];
    for (const m of stains) {
      const p = m.geometry.getAttribute('position').array;
      for (let i = 0; i < p.length; i += 9) {
        all++;
        const { x, y, z } = m.position;
        if (drawn.has(key(Array.from(p.slice(i, i + 9), (n, k) => n + [x, y - 0.02, z][k % 3])))) on++;
      }
    }
    // (All but those along the walls, where the ground is cut finer; the city's edges are straight.)
    expect(on / all, id).toBeGreaterThan(id === 'ville' ? 0.99 : 0.75);
  }
  vi.unstubAllGlobals();
});
