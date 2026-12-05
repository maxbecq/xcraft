import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../data';
import { techTree } from './techtree';

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { floors } = await import('./hud-card');

describe('the upright touch tree in bands (05/12)', () => {
  const ns = techTree(FACTIONS.dieux.buildable, true);
  const { at, bands } = floors(ns);
  it('places every card once, four a row at most', () => {
    expect(at.size).toBe(ns.length);
    for (const [c] of at.values()) expect(c).toBeLessThan(4);
    expect(new Set([...at.values()].map(([c, r]) => `${c},${r}`)).size).toBe(ns.length);
  });
  it('heads each step with what it needs from the step before', () => {
    expect(bands.map((b) => b.depth)).toEqual([0, 1, 2, 3, 4]);
    expect(bands[0].after).toEqual([]);
    expect(bands[1].after).toEqual(['asgaard']);
    expect(bands[2].after.sort()).toEqual(['apollon', 'seth', 'thor']);
  });
  it('keeps a step under its heading, before the next one', () => {
    for (const x of ns) {
      const b = bands.findIndex((y) => y.depth === x.depth);
      const r = at.get(x)![1];
      expect(r).toBeGreaterThan(bands[b].row);
      if (bands[b + 1]) expect(r).toBeLessThan(bands[b + 1].row);
    }
  });
});
