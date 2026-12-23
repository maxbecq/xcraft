import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';

const unit = (k: string) => DEFS[k] as UnitDef;

describe("Adrien's mail of 23/12, the Humains", () => {
  it('the numbers', () => {
    expect([unit('casernevol').speed, unit('belluaire').speed, unit('plesiosaure').speed]).toEqual([1.2, 3, 3.1]);
    expect(DEFS.grandealchimisterie).toMatchObject({ armor: 2, cost: { minerals: 250, energy: 350 }, buildTime: 50 });
  });
});
