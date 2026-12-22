import { describe, expect, it } from 'vitest';
// Node, reached at run time (the project carries no Node types); a CSS file imported comes empty under vitest.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };
const sheet = readFileSync('src/game/hud-z-lcd.css', 'utf8');

describe('the Z LCD screen', () => {
  it('stays off the experimental gameplay: every rule excludes .alt or hangs on the touch interface (never .alt, main.ts)', () => {
    const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@')).flatMap((s) => s.split(/,(?![^(]*\))/).map((x) => x.trim())).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(20);
    for (const s of selectors) expect(s, s).toMatch(/^:root body\.z\.z\.z(:not\(\.mobile, \.alt\)|:not\(\.alt\)|\.mobile\.mobile)/);
  });

  it('puts no filter on .tools itself: the menu button, fixed in the corner, would fall behind ARMÉE', () => {
    const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
    const blurred = [...css.matchAll(/([^{};]+)\{([^}]*)\}/g)].filter((m) => /(^|[;\s])(filter|transform|backdrop-filter)\s*:/.test(m[2])).flatMap((m) => m[1].split(/,(?![^(]*\))/).map((x) => x.trim()));
    expect(blurred.some((s) => s.endsWith('.tools > *'))).toBe(true);
    expect(blurred.filter((s) => s.endsWith('.tools'))).toEqual([]);
  });

  it('is no longer an option: no box in the menus', () => {
    const menu = readFileSync('src/game/pausemenu.ts', 'utf8');
    expect(menu).not.toContain('zlcd');
    expect(menu).not.toContain('Interfaces nouvelles');
  });
});
