import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { bulky } = await import('./hud-card');

describe('touch command panel at the bottom for a massive list', () => {
  it("is the Porte d'Asgaard's only, every other building keeps its bubble", () => {
    const bulk = Object.entries(DEFS).filter(([, d]) => d.kind === 'building' && bulky(d as BuildingDef)).map(([t]) => t);
    expect(bulk).toEqual(['asgaard']);
  });
});
