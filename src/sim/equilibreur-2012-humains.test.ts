import { describe, expect, it } from 'vitest';
import { ABILITIES, abilitiesOf, CLASSES, DEFS, type BuildingDef, type UnitDef } from '../data';
import BALANCE from '../balance.json';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// Adrien's mail of 2026-12-20, the Humains: values in the order I, IL, M, MM, S, D.
const match = () => {
  const w = createMatch(['humains', 'dieux']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};
const u = (k: string) => DEFS[k] as UnitDef;

describe('Adrien 20/12, Humains', () => {
  it('the attacks and cadences', () => {
    const table: [string, number[], number][] = [
      ['auxiliaire', [12, 9, 12, 9, 6, 6], 1.5],
      ['legionnaire', [20, 15, 20, 15, 10, 10], 1.5],
      ['soigneur', [10, 8, 10, 8, 5, 5], 1.8],
      ['belluaire', [45, 45, 30, 30, 15, 15], 2.3],
      ['phalangiste', [15, 45, 15, 45, 30, 30], 2],
      ['alchimiste', [16, 16, 16, 16, 16, 16], 2.5],
      ['cuve', [36, 36, 36, 36, 36, 36], 3.5],
      ['bourdon', [10, 30, 10, 30, 20, 20], 2],
      ['pegase', [24, 72, 24, 72, 48, 48], 2.3],
      ['plesiosaure', [50, 33, 50, 33, 17, 17], 3.2],
      ['ankylosaure', [44, 22, 44, 22, 33, 33], 2],
      ['allosaure', [75, 75, 45, 45, 30, 30], 2],
    ];
    for (const [k, vs, cd] of table) expect([u(k).attack!.vs, u(k).attack!.damage, u(k).attack!.cooldown], k).toEqual([vs, vs[0], cd]);
    // The Cadavre réanimé: no cadence in the mail, its 2.2 kept.
    expect(u('cadavre').attack).toMatchObject({ vs: [12, 12, 9, 9, 6, 6], cooldown: 2.7 }); // Adrien 21/12, Q34
    expect(BALANCE.rules.upgrades.scarabeAttack).toMatchObject({ damage: 14, vs: [14, 11, 14, 11, 7, 7], cooldown: 1.5 });
    expect(BALANCE.rules.upgrades.pegaseAir.cooldown).toBe(2.9);
    expect(BALANCE.rules.upgrades.charlourd.vs).toEqual([60, 60, 60, 60, 60, 60]);
    expect([u('pegase').hp, u('pegase').armor, u('legionnaire').armor, u('belluaire').supply]).toEqual([710, 3, 0, 2]); // the Pégase +50 / +1 of its own (Adrien 21/12, Q35)
    expect(CLASSES).toHaveLength(6);
  });

  it('the new names', () => {
    expect([DEFS.legionnaire.name, DEFS.phalangiste.name, DEFS.charlourd.name]).toEqual(['Légionnaire', 'Phalange', 'Munitions alchimiques']);
  });

  it('the Scie d’assaut: +1 armour to the Légionnaire, its bonus unchanged', () => {
    const w = match();
    const l = w.spawn('legionnaire', 0, 30 * FP, 30 * FP);
    const before = w.armorBonus(l);
    w.players[0].upgrades.scieassaut = 1;
    expect(w.armorBonus(l)).toBe(before + 1);
    expect(w.classValue(l, u('legionnaire').attack!, CLASSES.indexOf('S'))).toBe(10 + BALANCE.rules.upgrades.scieassautBonus);
  });

  it('the Caserne and the Caserne volante: Refuge, four Serfs, aboard as it takes off (Adrien 21/12, Q39)', () => {
    for (const k of ['caserne', 'casernevolante']) {
      expect(abilitiesOf(DEFS[k] as BuildingDef), k).toContain('refuge');
      expect((DEFS[k] as BuildingDef).bunker, k).toBe(4);
    }
    expect([(DEFS.conseil as BuildingDef).bunker, (DEFS.grandconseil as BuildingDef).bunker]).toEqual([4, 4]); // Adrien 21/12, Q40
    const w = match();
    const k = w.spawn('casernevolante', 0, 30 * FP, 30 * FP);
    const serfs = Array.from({ length: 6 }, (_, i) => w.spawn('serf', 0, (28 + i) * FP, 34 * FP));
    const aux = w.spawn('auxiliaire', 0, 30 * FP, 34 * FP);
    expect(w.boards(aux, k)).toBe(false);
    w.step([{ player: 0, kind: 'ability', ids: [k.id], name: 'refuge' }]);
    run(w, ticks(8));
    expect(serfs.filter((s) => s.inside === k.id)).toHaveLength(4);
    w.step([{ player: 0, kind: 'ability', ids: [k.id], name: 'envol' }]);
    expect(k.type).toBe('casernevol');
    expect(serfs.filter((s) => s.inside === k.id)).toHaveLength(4); // aboard still (Adrien 21/12, Q39)
  });

  it('the Belluaire’s Mort aux faibles: every side’s harvesters struck as light infantry', () => {
    expect(u('belluaire').passives).toContain('mortauxfaibles');
    expect(ABILITIES.mortauxfaibles.name).toBe('Mort aux faibles');
    const w = createMatch(['humains', 'isdaris']);
    const b = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    const robot = w.spawn('moissonneur', 1, 31 * FP, 30 * FP); // class M
    expect(w.blow(b, robot, u('belluaire').attack!)).toBe(45);
    const aux = w.spawn('archer', 1, 32 * FP, 30 * FP); // a soldier keeps its class
    expect(w.blow(b, aux, u('belluaire').attack!)).toBe(u('belluaire').attack!.vs![CLASSES.indexOf(u('archer').cls!)]);
  });

  it('the Lame empoisonnée poisons I, IL and D only', () => {
    const w = match();
    w.players[0].upgrades.lamesempoisonnees = 1;
    const b = w.spawn('belluaire', 0, 30 * FP, 30 * FP);
    const hit = (k: string) => {
      const t = Object.assign(w.spawn(k, 1, 31 * FP, 30 * FP), { hp: 9999, maxHp: 9999 });
      w.hit(b, t, u('belluaire').attack!);
      const poisoned = t.poison > 0;
      w.remove(t);
      return poisoned;
    };
    expect(hit('nain')).toBe(['BL', 'BA', 'D'].includes(u('nain').cls!));
    expect(hit('thor')).toBe(true); // a god, class D
    expect(hit('golem')).toBe(['BL', 'BA', 'D'].includes(u('golem').cls!));
  });

  it('the Char pégase’s Munitions alchimiques: 60 to all on the ground, whole over a radius of 1, allies too; no zone without them (Adrien 30/12, Q137 and Q145)', () => {
    const splash = (charlourd: number) => {
      const w = match();
      Object.assign(w.players[0].upgrades, { charlourd, armeschimiques: 1 });
      const p = w.spawn('pegase', 0, 30 * FP, 30 * FP);
      const t = Object.assign(w.spawn('nain', 1, 34 * FP, 30 * FP), { hp: 9999, maxHp: 9999 });
      const by = Object.assign(w.spawn('nain', 1, 34 * FP, 30.8 * FP), { hp: 9999, maxHp: 9999 });
      const own = Object.assign(w.spawn('nain', 0, 34 * FP, 29.2 * FP), { hp: 9999, maxHp: 9999 });
      w.hit(p, t, w.weapon(p)!);
      return [9999 - t.hp > 0, by.hp === t.hp, own.hp === t.hp, by.hp < 9999];
    };
    expect(splash(1)).toEqual([true, true, true, true]);
    expect(splash(0)).toEqual([true, false, false, false]);
  });
});
