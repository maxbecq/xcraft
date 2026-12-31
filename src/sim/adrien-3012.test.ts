import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef, WEAPONS, weaponAt } from '../data';
import { GAME_VERSION, type Replay, REPLAY_RULES, versionNote } from '../game/replay';
import { takeResume } from '../game/resume';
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
    expect(shape('armementplus')).toEqual([600, 200, 70, def('armement').hp + 250, def('armement').armor, { supreme: 1 }]);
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

describe("Adrien's mail of 30/12: the Centre T's and the Centre O's researches", () => {
  const def = (t: string) => DEFS[t] as BuildingDef;
  const LEVELS = [[300, 300, 80], [425, 425, 90], [550, 550, 100]];

  it('Attaques physiques and Attaques rayonnantes, at the same price; the melee line, the Déploiement rapide gone', () => {
    expect(def('centrerecherche').researches!.slice(0, 6)).toEqual(['zdist1', 'zdist2', 'zdist3', 'zrayon1', 'zrayon2', 'zrayon3']);
    expect(def('centrerecherche').researches!.filter((t) => t.startsWith('zproxi'))).toEqual([]);
    for (const line of ['zdist', 'zrayon']) expect([1, 2, 3].map((n) => price(line + n))).toEqual(LEVELS);
    expect([DEFS.zdist1.name, DEFS.zrayon3.name, DEFS.titane.name]).toEqual(['Attaques physiques 1', 'Attaques rayonnantes 3', 'Pods fortifiés']);
    expect(def('optimisation').researches).toBeUndefined();
  });

  it('each weapon follows its own line', () => {
    const w = createMatch(['z', 'humains']);
    const line = (type: string, kit = '') => {
      const e = w.spawn(type, 0, 30 * FP, 30 * FP);
      e.kit = kit;
      if (kit === 'accumulateur') e.autoShot = true;
      return w.attackLine(e, w.weapon(e)!);
    };
    for (const k of ['', 'flammes', 'roquettes', 'dechiqueteur', 'canonx04']) expect([k, line('quadripode', k)]).toEqual([k, 'zdist']);
    for (const k of ['laser', 'jetsonique', 'laserlourd', 'arc', 'accumulateur']) expect([k, line('quadripode', k)]).toEqual([k, 'zrayon']);
    expect([line('drone'), line('dronecombat'), line('tourelle'), line('tourelle', 'arc')]).toEqual(['zdist', 'zdist', 'zdist', 'zrayon']);
  });

  it('Pods fortifiés: +2 armour and +250 hp to the Pods, the Plates-formes and the Tourelles, standing, rising or to come', () => {
    const w = createMatch(['z', 'humains']);
    const at = (t: string, x: number) => w.spawn(t, 0, x * FP, 60 * FP);
    const [pod, sup, deck, gun, other] = [at('pod', 20), at('podsup', 24), at('plateforme', 28), at('tourelle', 32), at('centrerecherche', 36)];
    const site = w.site('pod', 0, 40, 60);
    const half = w.site('pod', 0, 48, 60);
    half.hp = 950;
    pod.hp = 1000;
    const armor = [pod, sup, deck, gun, other].map((e) => w.armorBonus(e));
    w.finish(other, 'titane');
    expect([pod, sup, deck, gun, other].map((e, i) => w.armorBonus(e) - armor[i])).toEqual([2, 2, 2, 2, 0]);
    expect([pod, sup, deck, gun, other].map((e) => e.maxHp - (e.def as BuildingDef).hp)).toEqual([250, 250, 250, 250, 0]);
    expect([pod.hp, sup.hp]).toEqual([1250, sup.maxHp]); // its wounds kept
    expect([site.hp, half.hp]).toEqual([190 + 25, 950 + 125]); // a site: its share of them, the rest as it goes up
    while (site.buildLeft > 0) w.step([]);
    expect([site.hp, site.maxHp]).toEqual([2150, 2150]);
    expect([at('pod', 44).hp, at('centresocles', 48).hp]).toEqual([2150, 3000]);
    w.morph(sup, 'podsup');
    expect(sup.maxHp).toBe(2400);
  });

  it('a Tourelle fires and mends as a socle of level 4 once the Pods are fortified, not an Assimilateur', () => {
    const w = createMatch(['z', 'humains']);
    const [old, extractor] = [w.spawn('tourelle', 0, 32 * FP, 60 * FP), w.spawn('assimilateur', 0, 36 * FP, 60 * FP)];
    extractor.kit = 'laser';
    expect(w.weapon(old)).toMatchObject(weaponAt('mitrailleuse', 2)!);
    w.finish(w.spawn('centrerecherche', 0, 40 * FP, 60 * FP), 'titane');
    const born = w.spawn('tourelle', 0, 44 * FP, 60 * FP);
    for (const t of [old, born]) {
      expect(w.weapon(t)).toMatchObject(weaponAt('mitrailleuse', 4)!);
      expect(w.kitLevel(t)).toBe(4);
      expect(() => w.baseSpeed(t)).not.toThrow(); // its level 4 comes without the tiers of a socle
    }
    expect(w.weapon(extractor)).toMatchObject(weaponAt('laser', 2)!);
  });

  it('Optimisation perfectionnée: 50 % faster evolutions while a Centre O (or K) stands on its creep (Q163 B)', () => {
    for (const t of ['optimisation', 'centrek']) expect(def(t).passives!.map((p) => ABILITIES[p].name)).toEqual(['Optimisation perfectionnée']);
    const [slow, fast] = [ticks(8), Math.floor((ticks(8) * 100) / 150)];
    // Each centre at its x: 60 beside the Pod, on the creep; 90 off it.
    for (const [centres, time] of [
      [[], slow],
      [[['optimisation', 60]], fast], [[['optimisation', 90]], slow],
      [[['centrek', 60]], fast], [[['centrek', 90]], slow],
      [[['optimisation', 90], ['optimisation', 60]], fast], [[['optimisation', 60], ['centrek', 90]], fast],
    ] as [[string, number][], number][]) {
      const w = createMatch(['z', 'humains']);
      w.players[0].minerals = 999;
      w.players[0].upgrades.rquadripode = 2;
      const pod = w.spawn('pod', 0, 62 * FP, 60 * FP);
      for (const [type, x] of centres) expect(w.onCreep(w.spawn(type, 0, x * FP, 60 * FP))).toBe(x === 60);
      const q = w.spawn('quadripode', 0, 20 * FP, 20 * FP);
      w.step([{ player: 0, kind: 'evolve', ids: [q.id] }]);
      expect(q.evolving, JSON.stringify(centres)).toBe(time - 1); // counted down once in the step
      // The creep gone, the evolution begun keeps its time.
      pod.hp = 0;
      w.step([]);
      expect(q.evolving).toBe(time - 2);
    }
  });
});

describe("Adrien's mail of 30/12: a socle evolving", () => {
  const start = (type: string) => {
    const w = createMatch(['z', 'z']);
    const p = w.players[0];
    p.minerals = p.energy = 9999;
    p.upgrades[`r${type}`] = 2;
    const e = w.spawn(type, 0, 40 * FP, 40 * FP);
    const before = w.armorBonus(e);
    w.step([{ player: 0, kind: 'evolve', ids: [e.id] }]);
    return { w, e, before, tier: (DEFS[type] as UnitDef).tiers![0].armor - (DEFS[type] as UnitDef).armor };
  };

  it('+5 armour while it lasts', () => {
    const { w, e, before, tier } = start('hexapode');
    expect(w.armorBonus(e)).toBe(before + 5);
    while (e.evolving) w.step([]);
    expect(w.armorBonus(e)).toBe(before + tier);
  });

  it('nobody pushes it, ally or foe, on the ground or in the air', () => {
    for (const [type, pusher] of [['quadripode', 'octopode'], ['coleoptere', 'mastodonte']]) for (const side of [0, 1]) {
      const { w, e } = start(type);
      const [x, y] = [e.x, e.y];
      const crowd = [-1, 0, 1].map((i) => w.spawn(pusher, side, x - FP, y + i * FP));
      w.step([{ player: side, kind: 'move', ids: crowd.map((c) => c.id), x: x + 6 * FP, y }]);
      for (let i = 0; i < 60; i++) w.step([]);
      expect(e.evolving).toBeGreaterThan(0);
      expect([type, side, e.x - x, e.y - y]).toEqual([type, side, 0, 0]);
    }
  });

  it("not the Jeune Drake's cocoon", () => {
    const w = createMatch(['dieux', 'z']);
    const d = w.spawn('drake', 0, 40 * FP, 40 * FP);
    const before = w.armorBonus(d);
    d.evolving = ticks(5);
    expect(w.armorBonus(d)).toBe(before);
  });

  it('an ally whose only way it bars waits behind it, never walks through it', () => {
    const w = createMatch(['z', 'z']);
    w.players[0].minerals = w.players[0].energy = 9999;
    w.players[0].upgrades.rquadripode = 2;
    // Open ground, shut from end to end but for one tile, the socle in it.
    const [n, x, y] = [w.grid.width, 55 * FP + FP / 2, 10 * FP + FP / 2];
    const e = w.spawn('quadripode', 0, x, y);
    const ally = w.spawn('quadripode', 0, x - 3 * FP, y);
    w.forbid(1, Array.from({ length: n }, (_, ty) => ty).filter((ty) => ty !== 10).flatMap((ty) => [54, 55, 56].map((tx) => ty * n + tx)), ticks(300));
    w.step([{ player: 0, kind: 'evolve', ids: [e.id] }]);
    w.step([{ player: 0, kind: 'move', ids: [ally.id], x: x + 4 * FP, y }]);
    for (let i = 0; i < 100; i++) {
      w.step([]);
      expect(Math.hypot(ally.x - e.x, ally.y - e.y)).toBeGreaterThan((ally.radius + e.radius) * 0.95);
    }
    expect(e.evolving).toBeGreaterThan(0);
    expect([e.x, e.y]).toEqual([x, y]);
    for (let i = 0; i < 200; i++) w.step([]);
    expect(ally.x).toBeGreaterThan(x + FP); // hatched, it lets it by
  });

  it("beside a cliff's foot, a body against it does not get it shoved off the foot", () => {
    for (const first of [true, false]) {
      const w = createMatch(['z', 'z']);
      w.players[0].minerals = w.players[0].energy = 9999;
      w.players[0].upgrades.rquadripode = 2;
      // Either of the two may be the pair's first body.
      const pair = [w.spawn('quadripode', 0, 40 * FP, 40 * FP), w.spawn('quadripode', 0, 44 * FP, 44 * FP)];
      const [e, ally] = first ? pair : pair.reverse();
      w.step([{ player: 0, kind: 'evolve', ids: [e.id] }]);
      const g = w.grid;
      // An open spot whose body the cliff would hold further off.
      const at = Array.from({ length: g.width * g.height }, (_, i) => [i % g.width, Math.floor(i / g.width)]).filter(([tx, ty]) => g.open(tx, ty)).map(([tx, ty]) => [tx * FP + FP / 2, ty * FP + FP / 2])
        .find(([x, y]) => g.keepOff(x, y, e.radius).some((v, i) => v !== [x, y][i]))!;
      w.placeAt(e, at[0], at[1]);
      w.placeAt(ally, at[0] + 100, at[1] + 100);
      for (let i = 0; i < 20; i++) w.step([]);
      expect(e.evolving).toBeGreaterThan(0);
      expect([first, e.x, e.y]).toEqual([first, ...at]);
    }
  });

  it('a wall set under it leaves it where it is; hatched, it walks off by itself and takes its orders', () => {
    for (const type of ['quadripode', 'octopode']) for (const field of [false, true]) {
      const { w, e } = start(type);
      const [x, y] = [e.x, e.y];
      const n = w.grid.width;
      const tiles = [-3, -2, -1, 0, 1, 2, 3].flatMap((dy) => [-3, -2, -1, 0, 1, 2, 3].map((dx) => (40 + dy) * n + 40 + dx));
      const other = w.spawn('quadripode', 0, 42 * FP, 40 * FP);
      w.forbid(1, tiles, ticks(300), field);
      expect(w.caught(other)).toBe(false); // the others pushed off as before
      while (e.evolving > 1) w.step([]);
      expect([type, field, e.x - x, e.y - y]).toEqual([type, field, 0, 0]);
      for (let i = 0; i < 200; i++) w.step([]);
      expect([type, field, w.caught(e)]).toEqual([type, field, false]);
      w.step([{ player: 0, kind: 'move', ids: [e.id], x: 40 * FP, y: 52 * FP }]);
      for (let i = 0; i < 400; i++) w.step([]);
      expect(Math.hypot(e.x - 40 * FP, e.y - 52 * FP)).toBeLessThan(3 * FP); // (as near as the ground lets it)
      expect(w.walls.length).toBe(1); // the wall still there all along
    }
  });
});

describe("Adrien's mail of 30/12: the Lance-flammes on the flying socles", () => {
  it('one tile more than on a ground socle at every level, the ground still its only target', () => {
    for (const t of ['coleoptere', 'mastodonte']) expect((DEFS[t] as UnitDef).weapons).toEqual(expect.arrayContaining(['flammes']));
    for (const k of ['dechiqueteur', 'canonx04']) expect((DEFS.coleoptere as UnitDef).weapons).not.toContain(k);
    for (const l of [1, 2, 3, 4]) expect(weaponAt('flammes', l, true)!.range).toBeCloseTo(weaponAt('flammes', l)!.range + 1);
    expect(weaponAt('flammes', 1, true)!.range).toBe(3);
    const w = createMatch(['z', 'humains']);
    const fly = w.spawn('coleoptere', 0, 30 * FP, 30 * FP);
    fly.kit = 'flammes';
    const [foe, bird] = [w.spawn('legionnaire', 1, 32 * FP, 30 * FP), w.spawn('dirigeable', 1, 33 * FP, 30 * FP)];
    w.hit(fly, foe, w.weapon(fly)!);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(bird.hp).toBe(bird.maxHp);
  });
});

describe("Adrien's mail of 30/12: growing without losing anything", () => {
  const setup = () => {
    const w = createMatch(['z', 'humains']);
    w.players[0].minerals = w.players[0].energy = 99999;
    w.spawn('podsup', 0, 40 * FP, 60 * FP);
    w.spawn('supreme', 0, 60 * FP, 60 * FP);
    return w;
  };
  const train = (w: ReturnType<typeof setup>, id: number, type: string) => w.step([{ player: 0, kind: 'train', ids: [id], type }]);

  it('a building counts as the one it was, while it grows and once grown', () => {
    for (const [from, to, needs] of [['centresocles', 'grandetaniere', 'nid'], ['armement', 'armementplus', ''], ['nid', 'grandnid', ''], ['optimisation', 'centrek', ''], ['pod', 'podsup', 'armement']] as const) {
      const w = setup();
      for (const e of [...w.entities.values()]) if (e.owner === 0 && (e.type === 'pod' || e.type === 'podsup')) w.remove(e);
      if (from !== 'pod') w.spawn('podsup', 0, 40 * FP, 60 * FP);
      if (to === 'podsup') w.spawn('centrerecherche', 0, 44 * FP, 66 * FP);
      const b = w.spawn(from, 0, 36 * FP, 60 * FP);
      const met = () => [w.builtCounts(0).get(from), needs && w.lacks(0, needs)];
      const before = met();
      expect(before[1]).toBe('');
      train(w, b.id, to);
      expect([to, b.queue]).toEqual([to, [to]]);
      for (let i = ticks((DEFS[to] as BuildingDef).buildTime) + 2; i > 0; i--) {
        expect(met()).toEqual(before);
        w.step([]);
      }
      expect(b.type).toBe(to);
      expect(met()).toEqual(before);
    }
  });

  it('the Centre A+ has 250 hit points more than the Centre A; one hurt keeps its share of them (Q159)', () => {
    const w = setup();
    const b = w.spawn('armement', 0, 36 * FP, 60 * FP);
    b.hp = 1000;
    w.morph(b, 'armementplus');
    expect([b.hp, b.maxHp]).toEqual([1125, 2250]);
  });

  it('a research under way holds the evolution back; one queued behind the evolution ends in the grown building', () => {
    const w = setup();
    const b = w.spawn('centresocles', 0, 36 * FP, 60 * FP);
    train(w, b.id, 'rquadripode');
    const spent = w.players[0].minerals;
    train(w, b.id, 'grandetaniere');
    expect([b.queue, w.players[0].minerals]).toEqual([['rquadripode'], spent]);
    while (b.queue.length) w.step([]);
    expect(w.level(0, 'rquadripode')).toBe(1);
    train(w, b.id, 'grandetaniere');
    train(w, b.id, 'rquadripode2');
    expect(b.queue).toEqual(['grandetaniere', 'rquadripode2']);
    for (let i = ticks(70 + 30) + 4; i > 0; i--) w.step([]);
    expect([b.type, b.queue, w.level(0, 'rquadripode')]).toEqual(['grandetaniere', [], 2]);
  });

  it('the orders of a game of the old tree are refused, nothing paid, nothing broken', () => {
    const w = setup();
    const [den, t, o] = [w.spawn('centresocles', 0, 36 * FP, 60 * FP), w.spawn('centrerecherche', 0, 44 * FP, 66 * FP), w.spawn('optimisation', 0, 32 * FP, 66 * FP)];
    const drone = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'drone')!;
    const [minerals, energy] = [w.players[0].minerals, w.players[0].energy];
    w.step([
      ...[[den.id, 'rcoleoptere'], [den.id, 'roctopode'], [t.id, 'zproxi1'], [t.id, 'podsuperieur'], [o.id, 'optimisationp'], [o.id, 'deploiement']].map(([id, type]) => ({ player: 0, kind: 'train' as const, ids: [id as number], type: type as string })),
      { player: 0, kind: 'build', ids: [drone.id], type: 'centrek', tx: 40, ty: 64 },
    ]);
    expect([den.queue, t.queue, o.queue]).toEqual([[], [], []]);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([minerals, energy]);
    for (let i = 0; i < 100; i++) w.step([]);
    expect([...w.entities.values()].some((e) => e.type === 'centrek')).toBe(false);
  });

  it('a game saved under the old rules is not taken up again; its replay says so', () => {
    const kept = (rules: number) => JSON.stringify({ at: '?x', version: GAME_VERSION, rules, seed: 1, tick: 10, mine: [], fp: '1', cam: [0, 0, 1], saved: Date.now() });
    expect(takeResume(kept(REPLAY_RULES), '?x', GAME_VERSION, REPLAY_RULES, 'reload')).not.toBe(null);
    expect(takeResume(kept(70), '?x', GAME_VERSION, REPLAY_RULES, 'reload')).toBe(null);
    expect(versionNote({ version: GAME_VERSION, rules: 70 } as Replay)).not.toBe(null);
  });
});
