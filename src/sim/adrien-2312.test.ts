import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, type UnitDef, WEAPONS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

/** Adrien's mail of 22/12, the Z and the Isdaris. */
describe('Adrien 22/12, figures', () => {
  it('506: the Drone de combat at 120 minerals', () => {
    expect((DEFS.dronecombat as UnitDef).cost).toEqual({ minerals: 120, energy: 0 });
  });
});
