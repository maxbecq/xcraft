import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef, type UpgradeDef, WEAPONS, weaponAt } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { type Entity, World } from './world';
import { noRegen } from './noregen';

const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const cost = (t: string) => [(DEFS[t] as UnitDef).cost.minerals, (DEFS[t] as UnitDef).cost.energy];

describe('équilibreur 05/12, Z', () => {
  it('each socle level adds 10 % of the weapon\'s level-1 range; a Tourelle at its weapon level 2', () => {
    expect([1, 2, 3, 4, 5].map((l) => weaponAt('mitrailleuse', l)!.range)).toEqual([4, 4.4, 4.8, 5.2, 5.6]);
    expect([1, 2, 3, 4, 5].map((l) => weaponAt('jetsonique', l)!.range)).toEqual([3, 3.3, 3.6, 3.9, 4.2]);
    const w = createMatch(['z', 'humains']);
    const hexa = w.spawn('hexapode', 0, 20 * FP, 20 * FP); // N2
    expect(w.weapon(hexa)!.range).toBe(4.4);
    hexa.tier = 2; // N3
    expect(w.weapon(hexa)!.range).toBe(4.8);
    const t = w.spawn('tourelle', 0, 30 * FP, 30 * FP);
    expect(w.weapon(t)!.range).toBe(4.4);
  });

  it('prices: Centre de recherche, Centre d\'armement researches, Octopode, Mastodonte, kit de détection', () => {
    expect(cost('centrerecherche')).toEqual([400, 0]);
    expect(cost('rlaserlourd')).toEqual([250, 250]);
    expect(cost('rarc')).toEqual([200, 300]);
    expect(cost('rreparateur')).toEqual([150, 150]);
    expect(cost('octopode')).toEqual([575, 175]);
    expect(cost('mastodonte')).toEqual([525, 375]);
    expect([ABILITIES.kitdetection.minerals, ABILITIES.kitdetection.energy]).toEqual([50, 100]);
  });

  it('Barge: 2 of supply, T2 with +1 sight and +0.2 speed', () => {
    const b = DEFS.barge as UnitDef;
    expect(b.supply).toBe(2);
    expect(b.tiers![0].sight).toBe(b.sight + 1);
    expect(b.tiers![0].speed).toBeCloseTo(b.speed + 0.2);
    expect((DEFS.rbarge2 as UpgradeDef).line).toBe('rbarge');
  });

  it('Accumulateur energy 50 to 250 (Adrien 27/12); Balise de vacarme 120 energy, of class M', () => {
    expect(WEAPONS.accumulateur.mana!.max).toEqual([50, 100, 150, 200, 250]);
    expect(ABILITIES.vacarme.mana).toBe(120);
    expect((DEFS.vacarme as UnitDef).cls).toBe('M');
  });

  it('the Balise de vacarme drains an Isdaris unit\'s shield before its hit points', () => {
    noRegen();
    const w = createMatch(['z', 'isdaris']);
    const archer = w.spawn('archer', 1, 40 * FP, 40 * FP);
    expect(archer.shield).toBeGreaterThan(ABILITIES.vacarme.damage!);
    const [hp, shield] = [archer.hp, archer.shield];
    const v = w.spawn('vacarme', 0, 40 * FP, 40 * FP);
    v.ttl = ticks(60);
    run(w, 1);
    expect(archer.hp).toBe(hp);
    expect(archer.shield).toBeLessThan(shield);
  });

  it('a Pod\'s add-ons spread creep 1 tile from their edge, while their Pod stands', () => {
    for (const t of ['pod', 'plateforme', 'tourelle']) expect((DEFS[t] as BuildingDef).power).toBe(1 + (DEFS[t] as BuildingDef).size / 2);
    expect((DEFS.pod as BuildingDef).needsPower).toBe(true);
    const w = createMatch(['z', 'humains']);
    const pod = w.spawn('pod', 0, 60 * FP, 60 * FP);
    const pf = w.spawn('plateforme', 0, 63 * FP, 60 * FP);
    pf.host = pod.id;
    pod.buildLeft = pf.buildLeft = 0;
    expect(w.powered(0, 65 * FP, 60 * FP)).toBe(true); // 2 past the Plate-forme's middle, beyond the Pod's
    pod.hp = 0;
    expect(w.powered(0, 65 * FP, 60 * FP)).toBe(false);
  });

  it('the Jet sonique hits what its band, 0.5 wide (Adrien 22/12; +0.2 a level), crosses, and no more', () => {
    const w = createMatch(['z', 'humains']);
    const quad = Object.assign(w.spawn('quadripode', 0, 20 * FP, 20 * FP), { kit: 'jetsonique' });
    const foe = w.spawn('legionnaire', 1, 23 * FP, 20 * FP);
    // 0.2 beyond its body off the line: inside the band's half (0.25); 0.4 beyond: outside.
    const by = w.spawn('legionnaire', 1, 21.5 * FP, 20 * FP + w.entities.get(foe.id)!.radius + 0.2 * FP);
    const off = w.spawn('legionnaire', 1, 21.5 * FP, 20 * FP - w.entities.get(foe.id)!.radius - 0.4 * FP);
    const hp = by.hp;
    expect(w.weapon(quad)!.line).toBe(0.5);
    w.hit(quad, foe, w.weapon(quad)!);
    expect(by.hp).toBeLessThan(hp);
    expect(off.hp).toBe(hp);
    expect(weaponAt('jetsonique', 3)!.line).toBe(0.9);
  });
});

describe('équilibreur 06/12, Z (réponses aux questions 18 à 22)', () => {
  it('Lance-roquettes, Laser lourd and Canon X-04 keep their range tables; level 5 adds what level 4 added', () => {
    const at = (k: string) => [1, 2, 3, 4, 5].map((l) => weaponAt(k, l)!.range);
    expect(at('roquettes')).toEqual([5, 6, 7, 8, 9]);
    expect(at('laserlourd')).toEqual([5, 5.75, 6.5, 7.25, 8]);
    expect(at('canonx04')).toEqual([9, 10, 11, 12, 13]);
    // Damage: the same step again at level 5 (machine gun 14: +1 a level; Canon X-04 against BL 19: +1).
    expect([3, 4, 5].map((l) => weaponAt('mitrailleuse', l)!.damage)).toEqual([16, 17, 18]);
    expect(weaponAt('canonx04', 5)!.vs![4] - weaponAt('canonx04', 4)!.vs![4]).toBe(weaponAt('canonx04', 4)!.vs![4] - weaponAt('canonx04', 3)!.vs![4]);
  });

  it('the Jet sonique hits the buildings on its band, not the flyers', () => {
    const w = createMatch(['z', 'humains']);
    const quad = Object.assign(w.spawn('quadripode', 0, 20 * FP, 20 * FP), { kit: 'jetsonique' });
    const foe = w.spawn('legionnaire', 1, 24 * FP, 20 * FP);
    const wall = w.spawn('caserne', 1, 21 * FP, 18 * FP);
    const flyer = w.spawn('coleoptere', 1, 22 * FP, 20 * FP);
    const [hp, fly] = [wall.hp, flyer.hp];
    w.hit(quad, foe, w.weapon(quad)!);
    expect(wall.hp).toBeLessThan(hp);
    expect(flyer.hp).toBe(fly);
  });

  it('on a Tourelle or an Assimilateur it spares its side\'s buildings, on a socle it does not (06/12, 19 h 52)', () => {
    const w = createMatch(['z', 'humains']);
    const foe = w.spawn('legionnaire', 1, 30 * FP, 60 * FP);
    const own = w.spawn('plateforme', 0, 25 * FP, 60 * FP);
    const theirs = w.spawn('caserne', 1, 27 * FP, 60 * FP);
    for (const [type, x] of [['tourelle', 20], ['assimilateur', 20], ['quadripode', 22], ['hexapode', 22], ['octopode', 22]] as const) {
      const shooter = Object.assign(w.spawn(type, 0, x * FP, 60 * FP), { kit: 'jetsonique' });
      const [o, t] = [own.hp, theirs.hp];
      w.hit(shooter, foe, w.weapon(shooter)!);
      expect(theirs.hp).toBeLessThan(t);
      if (type !== 'tourelle' && type !== 'assimilateur') expect(own.hp).toBeLessThan(o);
      else expect(own.hp).toBe(o);
      shooter.hp = 0;
      w.entities.delete(shooter.id);
    }
  });

  it('a Tourelle\'s Jet spares a teammate\'s buildings, still hits allied units and neutral buildings', () => {
    const w = createMatch(['z', 'humains', 'humains']);
    w.setTeams([0, 0, 1]);
    const foe = w.spawn('legionnaire', 2, 30 * FP, 60 * FP);
    const mate = w.spawn('caserne', 1, 23 * FP, 60 * FP);
    const friend = w.spawn('legionnaire', 1, 26 * FP, 60 * FP);
    const neutral = w.spawn('caserne', -1, 28 * FP, 60 * FP);
    const tower = Object.assign(w.spawn('tourelle', 0, 20 * FP, 60 * FP), { kit: 'jetsonique' });
    const [m, f, n] = [mate.hp, friend.hp, neutral.hp];
    w.hit(tower, foe, w.weapon(tower)!);
    expect(mate.hp).toBe(m);
    expect(friend.hp).toBeLessThan(f);
    expect(neutral.hp).toBeLessThan(n);
  });
});

describe('équilibreur 05/12, Réparateur', () => {
  const setup = () => {
    noRegen();
    const w = createMatch(['z', 'humains']);
    const machines = [0, 1, 2].map((i) => Object.assign(w.spawn('hexapode', 0, (40 + i) * FP, 43 * FP), { hp: 100 }));
    return { w, machines };
  };

  it('4 hp a second, to as many machines in its reach as its socle\'s level, on its own', () => {
    const { w, machines } = setup();
    const r = Object.assign(w.spawn('quadripode', 0, 41 * FP, 40 * FP), { kit: 'reparateur' }); // level 1, reach 4
    run(w, 1.01);
    expect(machines.filter((m) => m.hp > 100)).toHaveLength(1);
    expect(machines.reduce((n, m) => n + m.hp - 100, 0)).toBe(4);
    r.tier = 3; // level 3: three at once
    run(w, 1);
    expect(machines.every((m) => m.hp > 100)).toBe(true);
    expect(r.order).toBeNull(); // mended from where it stands
  });

  it('does not follow a hurt machine sent out of its reach', () => {
    const { w, machines } = setup();
    const r = Object.assign(w.spawn('quadripode', 0, 41 * FP, 40 * FP), { kit: 'reparateur' });
    const [x, y] = [r.x, r.y];
    for (const m of machines) w.setOrder(m, { kind: 'move', x: m.x + 30 * FP, y: m.y, arrive: FP / 2 });
    run(w, 6);
    expect(Math.hypot(r.x - x, r.y - y)).toBeLessThan(FP);
  });
});

describe('équilibreur 05/12, Impulsion magnétique', () => {
  const pulse = (w: World, spy: Entity, at: Entity) => {
    w.players[spy.owner].upgrades.megaespion = 1;
    spy.mana = 1e9;
    expect(w.castAt(spy, 'impulsion', at.x, at.y)).not.toBe(false);
  };

  it('a unit held takes its old order back, or the one given meanwhile', () => {
    const w = createMatch(['z', 'humains']);
    const spy = w.spawn('zespion', 0, 30 * FP, 30 * FP);
    const walker = w.spawn('legionnaire', 1, 31 * FP, 30 * FP);
    const still = w.spawn('legionnaire', 1, 31 * FP, 31 * FP);
    w.setOrder(walker, { kind: 'move', x: 60 * FP, y: 30 * FP, arrive: FP / 2 });
    pulse(w, spy, walker);
    expect(walker.held).toBeGreaterThan(0);
    // Given while held: kept for later.
    w.step([{ player: 1, kind: 'move', ids: [still.id], x: 31 * FP, y: 50 * FP }]);
    const [wx, sy] = [walker.x, still.y];
    run(w, ABILITIES.impulsion.duration! - 0.5);
    expect(walker.x).toBe(wx);
    run(w, 3);
    expect(walker.x).toBeGreaterThan(wx + FP);
    expect(still.y).toBeGreaterThan(sy + FP);
  });

  it('a socle held does not evolve meanwhile: only orders to go or fight wait', () => {
    const w = createMatch(['z', 'humains']);
    const spy = w.spawn('zespion', 0, 30 * FP, 30 * FP);
    const quad = w.spawn('quadripode', 0, 31 * FP, 30 * FP);
    Object.assign(w.players[0], { minerals: 5000, energy: 5000 });
    w.players[0].upgrades.rquadripode = 2;
    pulse(w, spy, quad);
    const held = quad.held;
    w.step([{ player: 0, kind: 'evolve', ids: [quad.id] }]);
    expect(quad.evolving).toBe(0);
    expect(quad.held).toBe(held - 1);
    expect(w.players[0].minerals).toBe(5000);
  });

  it('a unit held by something else too takes no order', () => {
    const w = createMatch(['z', 'humains']);
    const spy = w.spawn('zespion', 0, 30 * FP, 30 * FP);
    const u = w.spawn('legionnaire', 1, 31 * FP, 30 * FP);
    u.held = ticks(30);
    pulse(w, spy, u);
    w.step([{ player: 1, kind: 'move', ids: [u.id], x: 31 * FP, y: 50 * FP }]);
    expect(u.order).toBeNull();
    expect(BALANCE.rules.z.socleRangePct).toBe(10);
  });
});
