import { describe, expect, it } from 'vitest';
import { ABILITIES, type BuildingDef, DEFS, socleLevel, type UnitDef, type UpgradeDef, weaponAt } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// The balancer's mail of 01/12, section « Z », its line on the socle levels and its answer 2 (D).
const zMatch = () => {
  const w = createMatch(['z', 'humains']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};
const run = (w: World, s: number) => {
  for (let i = 0; i < s * 20; i++) w.step([]);
};

describe('the balancer 01/12, Z', () => {
  it('each socle level adds 10 % of the level-1 value, truncated, at least 1', () => {
    expect([66, 15, 38, 45, 4].map((v) => socleLevel(v, 2) - v)).toEqual([6, 1, 3, 4, 1]);
    expect(socleLevel(15, 4)).toBe(18);
    expect(weaponAt('roquettes', 1)!.vs).toEqual([14, 14, 35, 28, 42]);
    expect(weaponAt('roquettes', 2)!.vs).toEqual([15, 15, 38, 30, 46]);
    expect(weaponAt('roquettes', 4)!.vs).toEqual([17, 17, 44, 34, 54]);
    // Level 5 adds the same step again (équilibreur 06/12); past it, level 5.
    expect(weaponAt('roquettes', 5)!.vs).toEqual([18, 18, 47, 36, 58]);
    expect(weaponAt('roquettes', 9)!.vs).toEqual(weaponAt('roquettes', 5)!.vs);
    expect(weaponAt('laserlourd', 5)!.vs).toEqual([73, 73, 98, 98, 98]);
    expect(weaponAt('laserlourd', 6)!.vs).toEqual(weaponAt('laserlourd', 5)!.vs);
    // The new level-1 values.
    expect(weaponAt('dechiqueteur', 1)!.vs![4]).toBe(12);
    expect(weaponAt('flammes', 1)!.vs).toEqual([18, 18, 24, 24, 24]);
    expect(weaponAt('jetsonique', 1)!.vs).toEqual([45, 45, 60, 60, 60]);
    expect(weaponAt('laserlourd', 1)!.vs).toEqual([53, 53, 70, 70, 70]);
    expect(weaponAt('arc', 1)!.vs).toEqual([12, 12, 16, 16, 16]);
    expect(weaponAt('canonx04', 1)!.vs).toEqual([19, 38, 38, 75, 150]);
  });

  it('no Déchiqueteur offered on a flying socle (answer 2: D)', () => {
    for (const t of ['coleoptere', 'mastodonte']) expect((DEFS[t] as UnitDef).weapons).not.toContain('dechiqueteur');
    for (const t of ['quadripode', 'hexapode', 'octopode']) expect((DEFS[t] as UnitDef).weapons).toContain('dechiqueteur');
    const w = zMatch();
    const p = w.players[0];
    p.upgrades.rcoleoptere = 1;
    p.upgrades.rdechiqueteur = 1;
    w.spawn('centresocles', 0, 60 * FP, 60 * FP);
    const pf = w.spawn('plateforme', 0, 66 * FP, 60 * FP);
    w.step([{ player: 0, kind: 'train', ids: [pf.id], type: 'coleoptere', weapon: 'dechiqueteur' }]);
    expect(pf.queue).toHaveLength(0);
  });

  it('a Pod raises one add-on at a time', () => {
    const w = zMatch();
    const ic = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'intelligence')!;
    const pod = w.spawn('pod', 0, ic.x + 8 * FP, ic.y);
    const addons = () => [...w.entities.values()].filter((e) => e.host === pod.id);
    w.step([{ player: 0, kind: 'train', ids: [pod.id], type: 'plateforme' }]);
    w.step([{ player: 0, kind: 'train', ids: [pod.id], type: 'tourelle' }]);
    w.step([{ player: 0, kind: 'train', ids: [pod.id], type: 'plateforme' }]);
    expect(addons()).toHaveLength(1);
    expect(w.raisingAddon(pod)).toBe(true);
    run(w, 60);
    expect(w.raisingAddon(pod)).toBe(false);
    w.step([{ player: 0, kind: 'train', ids: [pod.id], type: 'tourelle' }]);
    expect(addons()).toHaveLength(2);
  });

  it('Accumulateur and Canon X-04 without the Centre d\'optimisation', () => {
    for (const r of ['raccumulateur', 'rcanonx04']) expect((DEFS[r] as UpgradeDef).requires).toEqual({ supreme: 1 });
  });

  it('Mega Espion: one research, 300/200 in 45 s, with the Impulsion; no Sonde robuste', () => {
    const d = DEFS.megaespion as UpgradeDef;
    expect(d.name).toBe('Mega Espion');
    expect(d.cost).toEqual({ minerals: 300, energy: 200 });
    expect(d.buildTime).toBe(45);
    expect(DEFS.impulsion).toBeUndefined();
    expect(DEFS.sonderobuste).toBeUndefined();
    expect(ABILITIES.impulsion.research).toBe('megaespion');
    const w = zMatch();
    const spy = Object.assign(w.spawn('zespion', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const foe = w.spawn('auxiliaire', 1, 32 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [spy.id], name: 'impulsion', x: foe.x, y: foe.y }]);
    run(w, 1);
    expect(foe.held).toBe(0);
    w.players[0].upgrades.megaespion = 1;
    w.step([{ player: 0, kind: 'ability', ids: [spy.id], name: 'impulsion', x: foe.x, y: foe.y }]);
    run(w, 1);
    expect(foe.held).toBeGreaterThan(0);
    expect(w.spawn('zespion', 0, 34 * FP, 30 * FP).maxHp).toBe(spy.maxHp + 60);
  });

  it('the Centre d\'optimisation: its Optimisation perfectionnée by default, no research, any range', () => {
    const d = DEFS.optimisation as BuildingDef;
    expect(d.researches ?? []).toHaveLength(0);
    expect(d.passives).toContain('optimisationp');
    expect(DEFS.optimisationp).toBeUndefined();
    const w = zMatch();
    w.players[0].upgrades.rquadripode = 2;
    const slow = w.spawn('quadripode', 0, 20 * FP, 20 * FP);
    w.step([{ player: 0, kind: 'evolve', ids: [slow.id] }]);
    w.spawn('optimisation', 0, 100 * FP, 100 * FP);
    const fast = w.spawn('quadripode', 0, 22 * FP, 20 * FP);
    w.step([{ player: 0, kind: 'evolve', ids: [fast.id] }]);
    expect(slow.evolving).toBe(ticks(8) - 2); // counted down in both steps
    expect(fast.evolving).toBe(Math.floor((ticks(8) * 100) / 150) - 1);
  });

  it('the Accumulateur shows only the spells its socle\'s energy can pay, one more a level', () => {
    const w = zMatch();
    const q = w.spawn('quadripode', 0, 30 * FP, 30 * FP);
    q.kit = 'accumulateur';
    const spells = () => w.abilitiesFor(q).filter((a) => ['gel', 'vacarme', 'cone', 'gravite'].includes(a));
    expect(spells()).toEqual(['gel']);
    q.tier = 2;
    expect(spells()).toEqual(['gel', 'vacarme']);
    q.tier = 3;
    expect(spells()).toEqual(['gel', 'vacarme', 'cone']);
    const o = w.spawn('octopode', 0, 34 * FP, 30 * FP);
    o.kit = 'accumulateur';
    expect(w.abilitiesFor(o)).toContain('gravite');
  });

  it('Laser lourd\'s Focus: +10 % a blow on the same target in a row, each socle its own', () => {
    const w = zMatch();
    const a = w.spawn('quadripode', 0, 40 * FP, 40 * FP);
    const b = w.spawn('quadripode', 0, 40 * FP, 42 * FP);
    a.kit = b.kit = 'laserlourd';
    const t = w.spawn('conseil', 1, 44 * FP, 41 * FP);
    const u = w.spawn('conseil', 1, 44 * FP, 47 * FP);
    const blow = (e: typeof a, on: typeof t) => {
      const hp = on.hp;
      w.hit(e, on, w.weapon(e)!);
      return hp - on.hp;
    };
    const first = blow(a, t);
    const second = blow(a, t);
    const third = blow(a, t);
    // +10 % then +20 % of the first blow, rounded down (the Conseil's armour aside, hence ±1).
    expect(Math.abs(second - Math.floor(first * 1.1))).toBeLessThanOrEqual(1);
    expect(Math.abs(third - Math.floor(first * 1.2))).toBeLessThanOrEqual(1);
    expect(third).toBeGreaterThan(second);
    // Not shared: the other socle starts at its first blow.
    expect(blow(b, t)).toBe(first);
    // Another target: counted again from the first.
    expect(blow(a, u)).toBe(first);
    expect(blow(a, t)).toBe(first);
  });

  it('a socle with a Canon X-04 sees as far as it shoots', () => {
    const w = zMatch();
    // T2, level 5: 7 + 40 % = 9.8 (équilibreur 05/12), past its sight of 9.
    const o = Object.assign(w.spawn('octopode', 0, 64 * FP, 64 * FP), { tier: 2 });
    const range = weaponAt('canonx04', 5)!.range;
    expect(range).toBeGreaterThan((DEFS.octopode as UnitDef).sight);
    const foe = w.spawn('auxiliaire', 1, (64 + range - 0.3) * FP, 64 * FP);
    run(w, 1);
    expect(w.sees(0, foe)).toBe(false);
    o.kit = 'canonx04';
    run(w, 1);
    expect(w.sees(0, foe)).toBe(true);
  });
});
