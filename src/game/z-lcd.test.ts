import { describe, expect, it } from 'vitest';
import { zLcdChange, zLcdFields } from './z-lcd';
// Node, reached at run time (the project carries no Node types); a CSS file imported comes empty under vitest.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };
const sheet = readFileSync('src/game/hud-z-lcd.css', 'utf8');

describe('« Interface Z : écran LCD »', () => {
  it('is off by default in its own fieldset, and only answers its own box', () => {
    expect(zLcdFields()).toContain('data-k="zlcd"');
    expect(zLcdFields()).toContain('Interfaces nouvelles');
    expect(zLcdFields()).not.toContain('checked');
    expect(zLcdChange({ dataset: { k: 'isdretro' } } as unknown as HTMLInputElement)).toBe(false);
  });

  it('changes nothing while off nor on the touch interface nor the experimental gameplay: every rule hangs on :root.zlcd body.z.z:not(.mobile, .alt)', () => {
    const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{};]+)\{/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/).map((s) => s.trim())).filter((s) => s && !s.startsWith('@'));
    expect(selectors.length).toBeGreaterThan(20);
    for (const s of selectors) expect(s, s).toMatch(/^:root\.zlcd body\.z\.z:not\(\.mobile, \.alt\)/);
  });
});
