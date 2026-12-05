import { describe, expect, it } from 'vitest';
import { Matrix4, Scene, Vector3 } from 'three';
import { DEFS } from '../data';
import type { Entity } from '../sim/world';
import { castsGlow, GroundGlow, glowProfile } from './groundglow';

describe('GroundGlow', () => {
  it('is brightest in the middle, falling smoothly to nothing: no ring, no edge', () => {
    expect(glowProfile(0)).toBe(1);
    for (let t = 0.05; t <= 1; t += 0.05) expect(glowProfile(t)).toBeLessThan(glowProfile(t - 0.05));
    expect(glowProfile(0.95)).toBeLessThan(0.02);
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
    expect(a.getX(1)).toBeCloseTo(a.getX(0) * 0.6);
    glow.begin();
    glow.end();
    expect(glow.mesh.count).toBe(0);
    glow.dispose();
    expect(scene.getObjectByName('fx_groundglow')).toBeUndefined();
  });

  it('lights the ground under Dieux units on the ground, none under the flyers (05/12)', () => {
    const unit = (type: string, airborne = false) => ({ type, def: DEFS[type], airborne }) as unknown as Entity;
    expect(castsGlow(unit('nain'))).toBe(true);
    expect(castsGlow(unit('walkyrie'))).toBe(false); // flying
    expect(castsGlow(unit('nain', true))).toBe(false); // up in the air for now
    expect(castsGlow(unit('serf'))).toBe(false); // not a Dieux unit
  });
});
