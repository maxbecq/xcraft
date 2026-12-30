import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef } from '../data';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { createMatch } from './setup';
import type { World } from './world';

// Adrien's mail of 29/12 (« XCRAFT MaJ Humains »), first batch: the plain numbers and rules.
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const field = (factions: [string, string] = ['humains', 'isdaris']) => {
  noRegen();
  const w = createMatch(factions as never);
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.remove(e);
  w.grid.blocked.fill(0);
  return w;
};

describe('Adrien 29/12, first batch', () => {
  it('Alchimisterie 2200, Grande Alchimisterie 2400 in 60 s, Métallurgie 2800', () => {
    expect((DEFS.alchimisterie as BuildingDef).hp).toBe(2200);
    expect(DEFS.grandealchimisterie).toMatchObject({ hp: 2400, buildTime: 60 });
    expect((DEFS.metallurgie as BuildingDef).hp).toBe(2800);
  });

  it('the advanced list: Forge, Alchimisterie, Marché, then Créaturium, Métallurgie', () => {
    expect(FACTIONS.humains.advanced).toEqual(['forge', 'alchimisterie', 'marche', 'creaturium', 'metallurgie']);
    expect(FACTIONS.humains.advancedRow).toBe(3);
  });

  it('Festin needs the Grand Conseil', () => {
    expect((DEFS.festin as UpgradeDef).requires).toEqual({ grandconseil: 1 });
    const w = field();
    w.spawn('creaturium', 0, 40 * FP, 40 * FP);
    expect(w.lacks(0, 'festin')).toBeTruthy();
    w.spawn('grandconseil', 0, 50 * FP, 40 * FP);
    expect(w.lacks(0, 'festin')).toBeFalsy();
  });

  it('the Tour alchimistique: 27 against every class, the air only', () => {
    expect((DEFS.tour as BuildingDef).attack).toMatchObject({ damage: 27, vs: [27, 27, 27, 27, 27, 27], ground: false });
  });

  it('the Explosion suicidaire hurts allied buildings too', () => {
    const w = field();
    const cuve = w.spawn('cuve', 0, 60 * FP, 60 * FP);
    const own = w.spawn('grenier', 0, 63 * FP, 60 * FP);
    const far = w.spawn('grenier', 0, 75 * FP, 60 * FP);
    const [o, f] = [own.hp, far.hp];
    w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'explosioncuve' }]);
    run(w, 2.2);
    expect(w.entities.has(cuve.id)).toBe(false);
    // The blast's 356, give or take what a building mends meanwhile; none out of its radius of 6.
    expect(o - own.hp).toBeGreaterThan(300);
    expect(f - far.hp).toBeLessThan(50);
  });

  it('the Orbe plasma no longer moves by itself, told or not', () => {
    expect((DEFS.orbemob as UnitDef).speed).toBe(0);
    const w = field(['isdaris', 'humains']);
    const orbe = w.spawn('orbemob', 0, 60 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'move', ids: [orbe.id], x: 70 * FP, y: 60 * FP }]);
    run(w, 5);
    expect([orbe.x, orbe.y]).toEqual([60 * FP, 60 * FP]);
  });
});
