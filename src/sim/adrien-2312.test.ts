import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, type UnitDef, WEAPONS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

/** Adrien's mail of 22/12, the Z and the Isdaris. */
describe('Adrien 22/12, figures', () => {
  it('506: the Drone de combat at 120 minerals', () => {
    expect((DEFS.dronecombat as UnitDef).cost).toEqual({ minerals: 120, energy: 0 });
  });

  it('508: the Canon X-04 every 3.7 s, its blast 0.75 round', () => {
    expect([WEAPONS.canonx04.attack!.cooldown, WEAPONS.canonx04.attack!.splash]).toEqual([3.7, 0.75]);
  });

  it("510: the Centre d'optimisation built in 85 s", () => {
    expect((DEFS.optimisation as BuildingDef).buildTime).toBe(85);
  });

  it('511: the Centre K built in 95 s', () => {
    expect((DEFS.centrek as BuildingDef).buildTime).toBe(95);
  });
});
