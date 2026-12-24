import { type Mesh, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { setBiome } from '../terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { heightAt, LEVEL_HEIGHT } from '../map';
import { createMatch } from '../sim/setup';
import { BIOMES } from './biome';
import { addDeposits } from './deposits';

// no document under Node to paint the stains on
vi.mock('./canvas', () => ({ canvas2d: () => [{}, new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true })] }));

it('lays the minerals\' stains over the dunes, and never hangs them down a cliff', () => {
  const w = createMatch(['humains', 'humains'], undefined, 'les-ponts');
  for (const id of ['desert', 'glace', 'ville']) {
    setBiome(BIOMES[id]);
    const scene = new Scene();
    addDeposits(scene, w.map, w, () => {});
    const stains = (scene.children as Mesh[]).filter((m) => m.geometry.getAttribute('position').count > 4);
    expect(stains.length).toBe([...w.entities.values()].filter((e) => e.type === 'minerai').length);
    let under = 0;
    for (const m of stains) {
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        expect(p.getY(i)).toBeGreaterThan(-LEVEL_HEIGHT * 0.6); // up, it may lie on a ramp
        const at = m.position.clone().set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m.matrix);
        const ground = heightAt(w.map, at.x, at.z);
        if (Math.abs(ground - m.position.y) < LEVEL_HEIGHT * 0.6 && at.y < ground - 0.06) under++; // the ground's bumps: 0.07 at most either way
      }
    }
    expect(under, id).toBe(0);
  }
});
