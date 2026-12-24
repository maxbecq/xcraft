import { Mesh, MeshBasicMaterial, PlaneGeometry, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { buildTerrain, setBiome } from '../terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { createMatch } from '../sim/setup';
import { BIOMES } from './biome';
import { heightAt } from '../map';
import { addDeposits, layPool } from './deposits';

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

it('lays the minerals\' light on the ice and the violet gardens, over every rise and gone at the cliffs\' edge; flat elsewhere', () => {
  const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
  const ores = [...w.entities.values()].filter((e) => e.type === 'minerai').map((e) => [e.x / 1024, e.y / 1024]);
  for (const id of ['glace', 'violet', 'desert']) {
    setBiome(BIOMES[id]);
    let faded = 0;
    for (const [x, z] of ores) {
      const flat = new PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2);
      const pool = new Mesh(flat, new MeshBasicMaterial());
      pool.position.y = 0.05;
      layPool(pool, w.map, x, z, 1.6);
      if (id === 'desert') { expect(pool.geometry).toBe(flat); continue; }
      const [p, c] = [pool.geometry.getAttribute('position'), pool.geometry.getAttribute('color')];
      const base = heightAt(w.map, x, z);
      for (let i = 0; i < p.count; i++) {
        if (!c.getW(i)) { faded++; continue; }
        // Read a hair inside its triangle: at the foot of a cliff the corner itself is the upper tile's too.
        const j = i - (i % 3);
        const inside = (at: (k: number) => number) => at(i) * 0.98 + ((at(j) + at(j + 1) + at(j + 2)) / 3) * 0.02;
        const rise = base + 0.05 + p.getY(i) - heightAt(w.map, x + inside((k) => p.getX(k)), z + inside((k) => p.getZ(k)));
        expect(Math.abs(rise - 0.05), id).toBeLessThan(0.08); // the ground's small bumps, left out of heightAt
      }
    }
    if (id !== 'desert') expect(faded, id).toBeGreaterThan(0);
  }
});
