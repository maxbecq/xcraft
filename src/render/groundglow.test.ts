import { describe, expect, it } from 'vitest';
import { Matrix4, Scene, Vector3 } from 'three';
import { DEFS } from '../data';
import type { Entity } from '../sim/world';
import { castsGlow, GroundGlow, glowProfile , glowWeights } from './groundglow';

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
    glow.add(0, 0, 1, 0xff3333, true, 1, true);
    glow.end();
    expect(a.getX(0)).toBeCloseTo(-0.6); // a floor near white: a filter (603)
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

  it('lights none under the walking trees, still under the other Dieux units (23/12)', () => {
    const unit = (type: string) => ({ type, def: DEFS[type], airborne: false }) as unknown as Entity;
    for (const tree of ['branchemob', 'protecteurmob', 'furieuxmob']) expect(castsGlow(unit(tree))).toBe(false);
    expect(castsGlow(unit('minotaure'))).toBe(true);
  });
});

describe('lights piled up (Esprits at a mineral field, 06/12)', () => {
  const peak = (k: number) => 1 + 3.8 * k; // one channel's factor at full colour: 1 + light × (TINT + LIFT)
  const weights = (xs: number[], r = 0.9) => {
    const out = new Float32Array(xs.length);
    glowWeights(xs.flatMap((x) => [x, 0, r]), xs.length, out);
    return out;
  };
  it('a lone light keeps its whole weight', () => expect(weights([0, 10])[0]).toBe(1));
  it('n on one spot multiply to one alone', () => {
    const w = weights([0, 0, 0, 0]);
    expect(w.reduce((f, wi) => f * peak(1) ** wi, 1)).toBeCloseTo(peak(1), 5);
  });
  it('partly over each other: never brighter than one alone, anywhere between them', () => {
    for (const gap of [0.2, 0.45, 0.9, 1.35]) {
      const w = weights([0, gap]);
      for (let x = -0.9; x <= gap + 0.9; x += 0.05) {
        const f = peak(glowProfile(Math.abs(x) / 0.9)) ** w[0] * peak(glowProfile(Math.abs(x - gap) / 0.9)) ** w[1];
        expect(f).toBeLessThanOrEqual(peak(1) * 1.001);
      }
    }
  });
});
