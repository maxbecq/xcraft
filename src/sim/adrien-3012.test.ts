import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef, type UpgradeDef, WEAPONS, weaponAt } from '../data';

const price = (t: string) => {
  const d = DEFS[t] as UpgradeDef;
  return [d.cost.minerals, d.cost.energy, d.buildTime];
};
const tiers = (t: string) => (DEFS[t] as UnitDef).tiers!.map((x) => [x.cost.minerals, x.cost.energy, x.hp, x.armor]);

describe("Adrien's mail of 30/12 (« XCRAFT MaJ Z »): the plain numbers", () => {
  it('units and buildings', () => {
    expect([(DEFS.drone as UnitDef).hp, ...price('drone')]).toEqual([70, 90, 0, 19]);
    expect((DEFS.dronecombat as UnitDef).cost).toEqual({ minerals: 115, energy: 0 });
    expect((DEFS.supreme as BuildingDef).cost).toEqual({ minerals: 400, energy: 400 });
    const [pod, sup] = [DEFS.pod as BuildingDef, DEFS.podsup as BuildingDef];
    expect(pod.hp).toBe(1900);
    expect([sup.hp, ...price('podsup')]).toEqual([2150, 200, 100, 30]);
    expect([sup.armor, sup.supply]).toEqual([pod.armor, pod.supply + 10]);
  });

  it('the socles built at the Plate-forme, and their evolutions', () => {
    expect([price('octopode'), price('mastodonte')]).toEqual([[575, 175, 60], [525, 375, 60]]);
    expect([price('quadripode'), price('hexapode'), price('coleoptere'), price('barge')]).toEqual([[160, 0, 30], [325, 50, 45], [200, 150, 36], [350, 0, 36]]);
    expect(tiers('quadripode')).toEqual([[75, 0, 190, 0], [100, 0, 255, 0]]);
    expect(tiers('coleoptere')).toEqual([[50, 50, 250, 0], [75, 75, 325, 1]]);
    expect(tiers('hexapode')).toEqual([[100, 50, 360, 1], [125, 75, 440, 2]]);
    expect(tiers('barge')).toEqual([[175, 0, 450, 2]]);
    expect([(DEFS.octopode as UnitDef).hp, (DEFS.octopode as UnitDef).armor, tiers('octopode')]).toEqual([660, 3, [[200, 100, 850, 4]]]);
    expect([(DEFS.mastodonte as UnitDef).hp, (DEFS.mastodonte as UnitDef).armor, tiers('mastodonte')]).toEqual([585, 3, [[150, 125, 770, 3]]]);
  });

  it('the researches of the weapons and of the socles', () => {
    expect(Object.fromEntries(['laser', 'lanceroquettes', 'lanceflammes', 'rdechiqueteur', 'rjetsonique', 'rreparateur', 'raccumulateur', 'rlaserlourd', 'rarc', 'rcanonx04'].map((t) => [t, price(t)]))).toEqual({
      laser: [50, 0, 10], lanceroquettes: [125, 75, 40], lanceflammes: [100, 100, 40], rdechiqueteur: [150, 0, 40], rjetsonique: [200, 125, 50],
      rreparateur: [150, 150, 50], raccumulateur: [100, 200, 50], rlaserlourd: [250, 250, 60], rarc: [200, 300, 60], rcanonx04: [350, 100, 60],
    });
    expect(Object.fromEntries(['rquadripode', 'rquadripode2', 'rquadripode3', 'rhexapode', 'rhexapode2', 'rhexapode3', 'rcoleoptere', 'rcoleoptere2', 'rcoleoptere3', 'rbarge', 'rbarge2', 'roctopode', 'roctopode2', 'rmastodonte', 'rmastodonte2'].map((t) => [t, price(t)]))).toEqual({
      rquadripode: [100, 0, 25], rquadripode2: [150, 50, 30], rquadripode3: [200, 100, 35], rhexapode: [250, 150, 40], rhexapode2: [300, 200, 45], rhexapode3: [350, 250, 50],
      rcoleoptere: [100, 100, 30], rcoleoptere2: [150, 150, 35], rcoleoptere3: [200, 200, 40], rbarge: [300, 0, 40], rbarge2: [350, 50, 45],
      roctopode: [450, 250, 55], roctopode2: [500, 300, 60], rmastodonte: [350, 350, 55], rmastodonte2: [400, 400, 60],
    });
  });

  it("the weapons' surcharges, the Arc électrique and the Canon X-04", () => {
    expect(BALANCE.weapons.mitrailleuse.cost).toEqual({ minerals: 0, energy: 0 });
    expect(Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, [w.cost.minerals, w.cost.energy]]))).toEqual({
      laser: [10, 0], roquettes: [75, 40], flammes: [50, 50], dechiqueteur: [75, 10], jetsonique: [100, 75], reparateur: [60, 60],
      accumulateur: [10, 100], laserlourd: [125, 125], arc: [100, 150], canonx04: [175, 50],
    });
    const at = (k: string) => [1, 2, 3, 4].map((l) => weaponAt(k, l)!);
    expect(at('arc').map((a) => [a.damage, a.range])).toEqual([[19, 5], [20, 5.5], [21, 6], [22, 6.5]]);
    expect(at('canonx04').map((a) => a.range)).toEqual([9, 10, 11, 12]);
    // I, IL, M, MM, S and D, in the order of CLASSES.
    expect(at('canonx04')[0].vs).toEqual([19, 38, 19, 38, 150, 38]);
  });
});

describe("Adrien's mail of 30/12: the names", () => {
  it('the Z centres and the Tanière', () => {
    expect(['armement', 'centrerecherche', 'centresocles', 'optimisation', 'centrek'].map((t) => DEFS[t].name)).toEqual(['Centre A', 'Centre T', 'Tanière', 'Centre O', 'Centre K']);
  });

  it("the Espion's detection among its passives", () => {
    const passives = (DEFS.zespion as UnitDef).passives!;
    expect(passives.map((p) => ABILITIES[p].name)).toEqual(['Détecteur']);
    expect(ABILITIES[passives[0]].effect).toContain(`${BALANCE.units.zespion.detector} cases`);
  });
});
