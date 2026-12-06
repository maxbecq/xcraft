import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { poseLite } from '../game/pose-runes';
import { runeBand, runeCells, runeDialMaterial } from './rune-ring';

describe('the Dieux rune ring', () => {
  it('runes about a band wide all round, seven at least, the band bounded', () => {
    expect(runeCells(0.2)).toBeGreaterThanOrEqual(7);
    expect(runeBand(0.3)).toBe(0.22);
    expect(runeBand(10)).toBe(0.45);
    for (const r of [0.4, 1, 2.9]) {
      const len = (2 * Math.PI * (r + 0.11 + runeBand(r) / 2)) / runeCells(r);
      expect(len / runeBand(r)).toBeGreaterThan(0.8);
      expect(len / runeBand(r)).toBeLessThan(1.25);
    }
  });
  it('takes the role colour and the dial uniforms sync drives; low graphics: rings alone', () => {
    const c = new Color(0x00ff00);
    const m = runeDialMaterial(c, 1, 2);
    expect(m.uniforms.uColor.value).toBe(c);
    for (const k of ['uR', 'uRot', 'uRot2', 'uDial', 'uCore', 'uHalo', 'uCrown', 'uAge']) expect(m.uniforms[k]).toBeDefined();
    expect(m.defines.LITE).toBeUndefined();
    poseLite.value = true;
    expect(runeDialMaterial(c, 1, 2).defines.LITE).toBe('');
    poseLite.value = false;
  });
});
