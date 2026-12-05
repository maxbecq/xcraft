import { describe, expect, it } from 'vitest';
import { Matrix4, Scene, Vector3 } from 'three';
import { GroundGlow, glowProfile } from './groundglow';

describe('GroundGlow', () => {
  it('is faint in the middle, brightest near the rim, gone at the edge', () => {
    expect(glowProfile(0)).toBeLessThan(0.5);
    expect(glowProfile(0.82)).toBeCloseTo(1);
    expect(glowProfile(0.82)).toBeGreaterThan(glowProfile(0.5));
    expect(glowProfile(1)).toBe(0);
  });

  it('lays one light per unit each frame, on the highest ground under it, fainter when selected', () => {
    const scene = new Scene();
    const glow = new GroundGlow(scene, (x) => (x > 10 ? 0.3 : 0));
    glow.begin();
    glow.add(0, 0, 1, 0x3366ff, false);
    glow.add(10, 0, 1, 0xff3333, true); // its edge over a rise (x > 10)
    glow.end();
    expect(glow.mesh.count).toBe(2);
    const m = new Matrix4(), p = new Vector3();
    glow.mesh.getMatrixAt(1, m);
    expect(p.setFromMatrixPosition(m).y).toBeCloseTo(0.34);
    const a = glow.mesh.geometry.getAttribute('aAlpha');
    expect(a.getX(1)).toBeCloseTo(a.getX(0) / 2);
    glow.begin();
    glow.end();
    expect(glow.mesh.count).toBe(0);
    glow.dispose();
    expect(scene.getObjectByName('fx_groundglow')).toBeUndefined();
  });
});
