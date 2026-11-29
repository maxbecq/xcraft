import { describe, expect, it } from 'vitest';
import { MAPS } from '../maps';
import { createMatch } from '../sim/setup';
import { Decor } from './decor';

describe('scattered scenery', () => {
  it('leaves out car hulks, scrap, barrels and tyres on every map', () => {
    for (const id of Object.keys(MAPS)) {
      const w = createMatch(['humains', 'humains'], undefined, id);
      const placed = (new Decor(w.map, w) as unknown as { placed: { type: string }[] }).placed.map((p) => p.type);
      expect(placed.length).toBeGreaterThan(0);
      for (const banned of ['wreck', 'scrap_pile', 'barrels', 'tire_pile']) expect(placed).not.toContain(banned);
    }
  });

  it('adds the Mars pieces on the desert only, never on a base, a field or a ramp', () => {
    const w = createMatch(['humains', 'humains']);
    const add = { open: [['hoodoos', 0.004], ['pillars', 0.004], ['fossil', 0.0015], ['yardang', 0.002]] as [string, number][], border: [['mesa', 0.05], ['yardang', 0.04]] as [string, number][] };
    const desert = (new Decor(w.map, w, undefined, false, undefined, false, [], add) as unknown as { placed: { type: string; tx: number; ty: number }[] }).placed;
    const plain = (new Decor(w.map, w) as unknown as { placed: { type: string }[] }).placed;
    const mars = ['yardang', 'hoodoos', 'mesa', 'fossil', 'pillars'];
    expect(desert.filter((p) => mars.includes(p.type)).length).toBeGreaterThan(20);
    expect(plain.some((p) => mars.includes(p.type))).toBe(false);
    for (const e of w.entities.values()) {
      if (e.def.kind !== 'resource') continue;
      expect(desert.some((p) => mars.includes(p.type) && Math.abs(p.tx - e.tx - 1) <= 3 && Math.abs(p.ty - e.ty - 1) <= 3)).toBe(false);
    }
  });
});
