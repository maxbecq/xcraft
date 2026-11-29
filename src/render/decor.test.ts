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
});
