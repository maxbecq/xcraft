import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Scene, Vector3 } from 'three';
import { GaiaGrass } from './grass';

const heightAt = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return new Vector3().setFromMatrixScale(m).y;
};

describe('GaiaGrass', () => {
  it('creeps out under a walking Gaïa, then lets it all dry away', () => {
    const scene = new Scene();
    const grass = new GaiaGrass(scene, () => 0);
    const mesh = scene.getObjectByName('fx_gaiagrass') as InstancedMesh;
    // Walking north (+z, heading 0) at 2 model units a second, scale 1, for 2 s.
    for (let f = 0; f <= 60; f++) {
      const t = f / 30;
      grass.sow(1, 0, t * 2, 0, 1, 1, t);
      grass.update(t);
    }
    expect(mesh.visible).toBe(true);
    const grown = Array.from({ length: mesh.count }, (_, i) => heightAt(mesh, i)).filter((h) => h > 0.1);
    expect(grown.length).toBeGreaterThan(6);
    // the fresh ivy glows a little (05/12)
    const glow = mesh.geometry.getAttribute('aGlow');
    expect(Math.max(...Array.from(glow.array as Float32Array))).toBeGreaterThan(0.05);
    // Standing still: nothing new, and after a while all of it back in the ground.
    for (let f = 61; f <= 300; f++) {
      grass.sow(1, 0, 4, 0, 1, 0, f / 30);
      grass.update(f / 30);
    }
    expect(mesh.visible).toBe(false);
    expect(Math.max(...Array.from(glow.array as Float32Array))).toBeLessThan(0.02); // dried: no glow left
    grass.dispose();
    expect(scene.getObjectByName('fx_gaiasparks')).toBeUndefined();
    expect(scene.getObjectByName('fx_gaiagrass')).toBeUndefined();
  });

  it('reuses its pool however far she walks', () => {
    const scene = new Scene();
    const grass = new GaiaGrass(scene, () => 0);
    const mesh = scene.getObjectByName('fx_gaiagrass') as InstancedMesh;
    const count = mesh.count;
    for (let f = 0; f <= 3000; f++) {
      grass.sow(1, 0, f * 0.2, 0, 1, 1, f / 30);
      grass.update(f / 30);
    }
    expect(mesh.count).toBe(count);
    expect(scene.children.length).toBe(2); // the runners and the lights rising off them
  });
});
