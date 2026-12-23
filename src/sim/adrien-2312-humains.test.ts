import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, type UnitDef, type UpgradeDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

const match = () => {
  const w = createMatch(['humains', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};
const unit = (k: string) => DEFS[k] as UnitDef;

describe("Adrien's mail of 23/12, the Humains", () => {
  it('the numbers', () => {
    expect([unit('casernevol').speed, unit('belluaire').speed, unit('plesiosaure').speed]).toEqual([1.2, 3, 3.1]);
    expect(DEFS.grandealchimisterie).toMatchObject({ armor: 2, cost: { minerals: 250, energy: 350 }, buildTime: 50 });
    expect((DEFS.charlourd as UpgradeDef).requires).toEqual({ grandconseil: 1 });
  });

  it('what is researched where: the Lunettes at the Métallurgie', () => {
    const at = (t: string) => Object.keys(DEFS).filter((b) => (DEFS[b] as BuildingDef).researches?.includes(t));
    expect(at('lunettes')).toEqual(['metallurgie']);
  });

  it('the Ankylosaure: 3.2 s between two rocks at a building once the Trébuchet is researched, 2 s otherwise', () => {
    const pace = (target: string, trebuchet: number) => {
      const w = match();
      w.players[0].upgrades.trebuchet = trebuchet;
      const a = w.spawn('ankylosaure', 0, 43 * FP, 41.5 * FP); // against the Forge's side
      const t = Object.assign(w.spawn(target, 1, 44 * FP, target === 'forge' ? 40 * FP : 41.5 * FP), { hp: 99999, maxHp: 99999 });
      a.order = { kind: 'attack', target: t.id, auto: false, lx: a.x, ly: a.y };
      let most = 0;
      for (let i = 0; i < ticks(4); i++) (w.step([]), (most = Math.max(most, a.cooldown)));
      return most;
    };
    expect(pace('forge', 1)).toBe(ticks(3.2));
    expect(pace('forge', 0)).toBe(ticks(2));
    expect(pace('allosaure', 1)).toBe(ticks(2));
  });
});
