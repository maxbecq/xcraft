import { describe, expect, it } from 'vitest';
import { STRATEGIES } from '../ai/strategy';
import BALANCE from '../balance.json';
import { DEFS, type UnitDef, type UpgradeDef } from '../data';
import { FP } from './fixed';
import { createMatch } from './setup';

// Adrien 28/12 (Discord, équilibrage): the Attaque portail split into melee and ranged.
const price = (t: string) => [(DEFS[t] as UpgradeDef).cost.minerals, (DEFS[t] as UpgradeDef).cost.energy, (DEFS[t] as UpgradeDef).buildTime];

describe('the Isdaris attack researches', () => {
  it('each serves its own units only; the machines keep the Attaque assembleur', () => {
    const w = createMatch(['isdaris', 'humains']);
    const gains = (line: string) => {
      w.players[0].upgrades = { [line]: 2 };
      return Object.entries(DEFS).filter(([, d]) => d.kind === 'unit' && d.faction === 'isdaris' && (d as UnitDef).attack).filter(([t]) => {
        const u = w.spawn(t, 0, 60 * FP, 60 * FP);
        const more = w.researched(u, (u.def as UnitDef).attack!, 20);
        w.remove(u);
        return more > 0;
      }).map(([t]) => t).sort();
    };
    expect(gains('portailatk')).toEqual(['assassin', 'creature']);
    expect(gains('portaildist')).toEqual(['archer', 'druide']);
    expect(gains('assembleuratk')).toEqual(expect.arrayContaining(['baliste', 'behemoth', 'dragon']));
  });

  it('their prices, the Blindage portail\'s and the Créature\'s', () => {
    for (const line of ['portailatk', 'portaildist']) expect([1, 2, 3].map((n) => price(line + n))).toEqual([[250, 250, 80], [375, 375, 90], [500, 500, 100]]);
    expect([1, 2, 3].map((n) => price(`portailarmor${n}`))).toEqual([[300, 300, 80], [400, 400, 90], [500, 500, 100]]);
    expect((DEFS.creature as UnitDef).cost).toEqual({ minerals: 80, energy: 0 });
  });

  it('the AI goes for both, in every plan', () => {
    for (const s of STRATEGIES.isdaris) expect(s.research, s.id).toEqual(expect.arrayContaining(['portailatk1', 'portaildist1']));
    expect((BALANCE.ai.research as Record<string, string[]>).isdaris).toEqual(expect.arrayContaining(['portailatk3', 'portaildist3']));
  });
});
