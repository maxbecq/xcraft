import { Vector2, Vector3 } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { expect, test } from 'vitest';
import { glowWeights, LightBloom } from './lightbloom';

/** A thin line's halo `x` points from it: blurs of these spreads, one after the other, at these weights. */
const halo = (x: number, spreads: number[], weights: number[]) => {
  let square = 0;
  return spreads.reduce((sum, s, i) => ((square += s * s), sum + (weights[i] * Math.exp((-0.5 * x * x) / square)) / Math.sqrt(2 * Math.PI * square)), 0);
};

test("three blurs give a thin line the halo of three's five, within 1.5 % of its peak, at the game's two radii", () => {
  for (const radius of [0.05, 0.4]) {
    const five = [1, 0.8, 0.6, 0.4, 0.2].map((f) => 3 * (f + (1.2 - 2 * f) * radius));
    const three = glowWeights(1, radius, new Vector3()).toArray();
    const was = (x: number) => halo(x, [6, 10, 14, 18, 22].map((k, i) => (k / 3) * 2 ** i), five);
    for (let x = 0; x < 120; x++) expect(Math.abs(halo(x, [6 / 3, (13 / 3) * 2, (15 / 3) * 8], three) - was(x))).toBeLessThan(was(0) * 0.015);
  }
});

test('the halos go into the pass that comes after, the tone mapping or the vignette', () => {
  const bloom = new LightBloom(new Vector2(502, 1015), 0.5, 0.4, 0.9);
  for (const pass of [new OutputPass(), new ShaderPass(VignetteShader)]) {
    bloom.addTo(pass.material as ShaderPass['material']);
    expect(pass.material.fragmentShader).toContain('+ vec4( uGlow.x * texture2D( tGlow0, vUv )');
    expect(pass.uniforms.tGlow2.value).toBe(bloom.renderTargetsVertical[2].texture);
  }
});
