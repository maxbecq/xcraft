import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef, WEAPONS, weaponAt } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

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

describe("Adrien's mail of 30/12: the tree", () => {
  const def = (t: string) => DEFS[t] as BuildingDef;
  const shape = (t: string) => [def(t).cost.minerals, def(t).cost.energy, def(t).buildTime, def(t).hp, def(t).armor, def(t).requires];
  const game = () => {
    const w = createMatch(['z', 'humains']);
    w.players[0].minerals = w.players[0].energy = 99999;
    w.spawn('podsup', 0, 40 * FP, 60 * FP);
    return w;
  };
  /** Orders it and lets it end. */
  const make = (w: ReturnType<typeof game>, id: number, type: string) => {
    w.step([{ player: 0, kind: 'train', ids: [id], type }]);
    const queued = w.entities.get(id)!.queue.includes(type);
    for (let i = 0; i < ticks(def(type).buildTime) + 2; i++) w.step([]);
    return queued;
  };

  it('the Nid, the evolutions, their prices, hit points and requirements', () => {
    expect(shape('nid')).toEqual([300, 200, 70, 2800, 3, { centresocles: 1, supreme: 1 }]);
    expect(shape('grandetaniere')).toEqual([500, 300, 70, def('centresocles').hp + 250, def('centresocles').armor, { supreme: 1 }]);
    expect(shape('grandnid')).toEqual([300, 400, 70, 3050, 3, { supreme: 1 }]);
    expect(shape('armementplus')).toEqual([600, 200, 70, def('armement').hp, def('armement').armor, { supreme: 1 }]);
    expect(shape('centrek')).toEqual([400, 500, 95, def('optimisation').hp + 500, def('optimisation').armor + 1, undefined]);
    expect(def('podsup').requires).toEqual({ centrerecherche: 1 });
    expect([def('centresocles').morphs, def('nid').morphs, def('armement').morphs, def('optimisation').morphs]).toEqual([['grandetaniere'], ['grandnid'], ['armementplus'], ['centrek']]);
    expect(FACTIONS.z.buildable).toContain('nid');
    for (const t of ['grandetaniere', 'grandnid', 'armementplus', 'centrek']) {
      expect(def(t).morphOnly).toBe(true);
      expect(FACTIONS.z.buildable).not.toContain(t);
    }
  });

  it('what each researches', () => {
    expect(def('centresocles').researches).toEqual(['rquadripode', 'rquadripode2', 'rquadripode3', 'rhexapode', 'rhexapode2']);
    expect(def('grandetaniere').researches).toEqual([...def('centresocles').researches!, 'rhexapode3', 'roctopode', 'roctopode2']);
    expect(def('nid').researches).toEqual(['rcoleoptere', 'rcoleoptere2', 'rcoleoptere3', 'rbarge']);
    expect(def('grandnid').researches).toEqual([...def('nid').researches!, 'rbarge2', 'rmastodonte', 'rmastodonte2']);
    expect(def('armement').researches).toEqual(['laser', 'lanceflammes', 'lanceroquettes', 'rdechiqueteur', 'rreparateur', 'rjetsonique', 'raccumulateur']);
    expect(def('armementplus').researches).toEqual([...def('armement').researches!, 'rlaserlourd', 'rarc', 'rcanonx04']);
    expect([def('roctopode').requires, def('rmastodonte').requires]).toEqual([{ supreme: 1 }, { supreme: 1 }]);
    expect(def('centrerecherche').researches).not.toContain('podsuperieur');
  });

  it('a Tanière grows in place after the Intelligence suprême, researches the Octopode, and still counts as a Tanière', () => {
    const w = game();
    const t = w.spawn('centresocles', 0, 36 * FP, 60 * FP);
    expect(make(w, t.id, 'grandetaniere')).toBe(false);
    w.spawn('supreme', 0, 60 * FP, 60 * FP);
    expect(w.researchable(0, 'roctopode')).toBe(true);
    w.step([{ player: 0, kind: 'train', ids: [t.id], type: 'roctopode' }]);
    expect(t.queue).toEqual([]);
    expect(make(w, t.id, 'grandetaniere')).toBe(true);
    expect([t.type, t.hp, t.maxHp]).toEqual(['grandetaniere', 3250, 3250]);
    expect(w.lacks(0, 'nid')).toBe('');
    w.step([{ player: 0, kind: 'train', ids: [t.id], type: 'roctopode' }]);
    expect(t.queue).toEqual(['roctopode']);
  });

  it('a Centre O becomes the only Centre K, with its kits, and still counts as a Centre O', () => {
    const w = game();
    w.spawn('supreme', 0, 60 * FP, 60 * FP);
    const [o, other] = [w.spawn('optimisation', 0, 36 * FP, 60 * FP), w.spawn('optimisation', 0, 44 * FP, 60 * FP)];
    expect(make(w, o.id, 'centrek')).toBe(true);
    expect([o.type, o.maxHp]).toEqual(['centrek', 3000]);
    expect(make(w, other.id, 'centrek')).toBe(false);
    expect(w.builtCounts(0).get('optimisation')).toBe(2);
    expect(def('centrek').abilities).toEqual(['kitdetection', 'kitinvisibilite', 'kitreparateur', 'kitpatte']);
  });

  it('a Pod grows with a Centre T, no research', () => {
    const w = game();
    const pod = w.spawn('pod', 0, 36 * FP, 60 * FP);
    expect(w.lacks(0, 'podsup')).toBe('Requiert : Centre T');
    w.spawn('centrerecherche', 0, 44 * FP, 60 * FP);
    expect(make(w, pod.id, 'podsup')).toBe(true);
    expect(pod.type).toBe('podsup');
  });
});
