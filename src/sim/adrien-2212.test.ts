import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import { FP } from './fixed';
import { createMatch } from './setup';
import { type Entity } from './world';

/** Adrien's answers of 21/12 to Q30-Q62 (on his mail of 20/12). */
describe('Adrien 21/12, Dieux', () => {
  it('Q30/Q54: the second « Thor » of the mail is Odin, his tables by level; the Cri de guerre his, the war aura gone', () => {
    const w = createMatch(['dieux', 'humains']);
    const odin = w.spawn('odin', 0, 30 * FP, 30 * FP);
    const at = (e: Entity, l: number) => ((e.lvl = l), w.weapon(e)!);
    expect([1, 2, 3].map((l) => [at(odin, l).damage, at(odin, l).vs, at(odin, l).cooldown])).toEqual([
      [50, [50, 36, 50, 36, 25, 25], 2.9],
      [60, [60, 45, 60, 45, 30, 30], 2.8],
      [80, [80, 60, 80, 60, 40, 40], 2.7],
    ]);
    const def = DEFS.odin as UnitDef;
    expect(def.abilities).toContain('cridegueurre');
    expect(def.passives ?? []).not.toContain('auraguerre');
    expect((DEFS.athena as UnitDef).abilities).not.toContain('cridegueurre');
  });
});
