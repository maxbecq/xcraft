import { describe, expect, it } from 'vitest';
import { ABILITIES, DEFS, reaches, type UnitDef, WEAPONS, weaponAt } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { type Entity, World } from './world';
import { noRegen } from './noregen';

// Adrien's mail of 27/12, and his answers on the Bienfaits de l'expansion.
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
/** An open field at the middle of the map, both sides' own things left in their corners. */
const field = () => {
  noRegen();
  const w = createMatch(['z', 'humains']);
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.remove(e);
  w.grid.blocked.fill(0);
  return w;
};
const at = (w: World, type: string, owner: number, x: number, y: number, more: Partial<Entity> = {}) => Object.assign(w.spawn(type, owner, x * FP, y * FP), more);

describe('hit points', () => {
  it('Intelligence centrale 3500', () => {
    expect((DEFS.intelligence as UnitDef).hp).toBe(3500);
  });

  it('Antre 3000', () => {
    expect((DEFS.antre as UnitDef).hp).toBe(3000);
  });
});

it('the Balise de vacarme takes 15 hp a second from the living round it', () => {
  const w = field();
  const nain = at(w, 'nain', 1, 60, 60);
  const mechanical = at(w, 'pegase', 1, 62, 60);
  at(w, 'vacarme', 0, 60, 61, { ttl: ticks(60) });
  const [hp, whole] = [nain.hp, mechanical.hp];
  run(w, 2);
  expect(hp - nain.hp).toBe(30);
  expect(mechanical.hp).toBe(whole);
});

it('the Réparateur: 1 beam of 4 hp/s, 2 of 4, 2 of 8, 3 of 8, 3 of 12, by the level of its socle', () => {
  const beams = ([['quadripode', 1], ['hexapode', 1], ['hexapode', 2], ['octopode', 1], ['octopode', 2]] as const).map(([type, tier]) => {
    const w = field();
    const healer = at(w, type, 0, 60, 60, { kit: 'reparateur', tier });
    const hurt = [0, 1, 2, 3].map((i) => at(w, 'pegase', 0, 57 + 2 * i, 62, { hp: 100 }));
    w.mendAround(healer);
    return [w.kitLevel(healer), ...hurt.map((h) => h.hp - 100).filter((n) => n > 0)];
  });
  expect(beams).toEqual([[1, 4], [2, 4, 4], [3, 8, 8], [4, 8, 8, 8], [5, 12, 12, 12]]);
});

describe('Lance-flammes: a zone round its target, on top of its line', () => {
  it('0.25, 0.5, 0.75, 1, 1.25 by the level of its socle', () => {
    expect([1, 2, 3, 4, 5].map((l) => weaponAt('flammes', l)!.burst)).toEqual([0.25, 0.5, 0.75, 1, 1.25]);
  });

  it('burns once each, at full strength, the enemies on the ground in it, allies and flyers spared', () => {
    const w = field();
    const socle = at(w, 'hexapode', 0, 60, 60, { kit: 'flammes' });
    const target = at(w, 'auxiliaire', 1, 62, 60);
    const gone = (e: Entity) => e.maxHp - e.hp;
    // Off the line (0.25 and its body), its middle `away` from the target's.
    const beside = (away: number, type = 'auxiliaire', owner = 1) => at(w, type, owner, 62, 60 + away);
    const r = target.radius / FP;
    const [near, far] = [beside(r + 0.45), beside(-(r + 0.55))];
    const [ally, flyer] = [beside(r + 0.45, 'quadripode', 0), beside(-(r + 0.45), 'dirigeable')];
    const between = at(w, 'auxiliaire', 1, 61, 60);
    w.hit(socle, target, w.weapon(socle)!);
    expect([target, near, between, far, ally, flyer].map(gone)).toEqual([23, 23, 23, 0, 0, 0]);
  });

  it('0.25 at level 1: no wider than its line round a target in the middle of it', () => {
    const w = field();
    const socle = at(w, 'quadripode', 0, 60, 60, { kit: 'flammes' });
    const target = at(w, 'auxiliaire', 1, 62, 60);
    const r = target.radius / FP;
    const [near, far] = [at(w, 'auxiliaire', 1, 62, 60 + r + 0.2), at(w, 'auxiliaire', 1, 62, 60 - r - 0.3)];
    w.hit(socle, target, w.weapon(socle)!);
    expect([near, far].map((e) => e.maxHp - e.hp)).toEqual([21, 0]);
  });

  it('starts from the edge of a building it burns', () => {
    const w = field();
    const socle = at(w, 'hexapode', 0, 60, 61, { kit: 'flammes' });
    const house = at(w, 'conseil', 1, 62, 59);
    const { radius } = DEFS.auxiliaire as UnitDef;
    const mason = at(w, 'auxiliaire', 1, 61.9, 61 + radius + 0.4);
    w.hit(socle, house, w.weapon(socle)!);
    expect([house.x - house.radius, house.y]).toEqual([62 * FP, 61 * FP]);
    expect(mason.maxHp - mason.hp).toBe(23);
  });
});

describe('Jet sonique', () => {
  const jet = (type: string) => {
    const w = field();
    const socle = at(w, type, 0, 60, 60, { kit: 'jetsonique' });
    const [flyer, walker] = [at(w, 'dirigeable', 1, 61.5, 60), at(w, 'auxiliaire', 1, 61.5, 60)];
    w.hit(socle, at(w, 'auxiliaire', 1, 63, 60), w.weapon(socle)!);
    return [reaches(w.weapon(socle)!, true), reaches(w.weapon(socle)!, false), flyer.hp < flyer.maxHp, walker.hp < walker.maxHp];
  };

  it('strikes the ground and the air from a flying socle, the ground alone from one that walks or a Tourelle', () => {
    expect(jet('coleoptere')).toEqual([true, true, true, true]);
    expect(jet('mastodonte')).toEqual([true, true, true, true]);
    for (const type of ['quadripode', 'hexapode', 'octopode', 'tourelle']) expect(jet(type), type).toEqual([false, true, false, true]);
  });
});

describe('Laser lourd', () => {
  const laser = (type: string) => {
    const w = field();
    const socle = at(w, type, 0, 60, 60, { kit: 'laserlourd' });
    const range = w.weapon(socle)!.range;
    // On the arcs, 15 or 25 degrees off the target: a foe on the ground and one in the air, an ally and its building.
    const on = (what: string, owner: number, angle: number) => at(w, what, owner, 60 + range * Math.cos((angle * Math.PI) / 180), 60 + range * Math.sin((angle * Math.PI) / 180));
    const others = [on('auxiliaire', 1, 15), on('dirigeable', 1, 25), on('auxiliaire', 0, -15), on('dirigeable', 0, -25), on('pod', 0, -20)];
    const target = at(w, 'auxiliaire', 1, 60 + range, 60);
    w.index();
    w.hit(socle, target, w.weapon(socle)!);
    return [target, ...others].map((e) => e.hp < e.maxHp);
  };

  it('strikes the air from a flying socle alone, and never its own side\'s units; its buildings still', () => {
    for (const type of ['coleoptere', 'mastodonte']) expect(laser(type), type).toEqual([true, true, true, false, false, true]);
    for (const type of ['quadripode', 'octopode', 'tourelle']) expect(laser(type), type).toEqual([true, true, false, false, false, true]);
  });
});

it('the Centre K fits every support kit but the Patte ultramécanique on the flying socles, all four on those that walk', () => {
  const fitted = (type: string) => ['kitdetection', 'kitinvisibilite', 'kitreparateur', 'kitpatte'].map((name) => {
    const w = field();
    Object.assign(w.players[0], { minerals: 5000, energy: 5000 });
    const ic = [...w.entities.values()].find((e) => e.type === 'intelligence' && e.owner === 0)!;
    const centre = at(w, 'centrek', 0, ic.x / FP + 4, ic.y / FP - 1);
    const research = ABILITIES[name].research;
    if (research) w.players[0].upgrades[research] = 1;
    const socle = at(w, type, 0, 60, 60);
    w.step([{ player: 0, kind: 'ability', ids: [centre.id], name, x: socle.x, y: socle.y }]);
    return socle.support !== 0;
  });
  for (const type of ['coleoptere', 'mastodonte', 'barge']) expect(fitted(type), type).toEqual([true, true, true, false]);
  for (const type of ['quadripode', 'hexapode', 'octopode']) expect(fitted(type), type).toEqual([true, true, true, true]);
});

it('the Accumulateur holds 50, 100, 150, 200, 250 of energy, its spells at the same price: none of them at level 1', () => {
  expect(WEAPONS.accumulateur.mana!.max).toEqual([50, 100, 150, 200, 250]);
  expect(['gel', 'vacarme', 'cone', 'gravite'].map((s) => ABILITIES[s].mana)).toEqual([55, 120, 170, 205]);
  const w = field();
  const spells = (type: string, tier: number) => w.abilitiesFor(at(w, type, 0, 60, 60, { kit: 'accumulateur', tier })).filter((s) => s !== 'decharge');
  expect([spells('quadripode', 1), spells('hexapode', 1), spells('hexapode', 2), spells('octopode', 1), spells('octopode', 2)]).toEqual([
    [], ['gel'], ['gel', 'vacarme'], ['gel', 'vacarme', 'cone'], ['gel', 'vacarme', 'cone', 'gravite'],
  ]);
});

describe("the Accumulateur's attack", () => {
  const scene = (type = 'quadripode', tier = 1) => {
    const w = field();
    const acc = at(w, type, 0, 60, 60, { kit: 'accumulateur', tier, mana: 50 * FP });
    return { w, acc };
  };
  const auto = (w: World, acc: Entity) => w.step([{ player: 0, kind: 'ability', ids: [acc.id], name: 'autodecharge' }]);

  it('6 to all, one more a level, from 6 tiles, a tenth more a level, every 5 s, on the ground and in the air', () => {
    const levels = [1, 2, 3, 4, 5].map((l) => weaponAt('decharge', l)!);
    expect(levels.map((a) => a.vs)).toEqual([6, 7, 8, 9, 10].map((d) => Array(6).fill(d)));
    expect(levels.map((a) => a.range)).toEqual([6, 6.6, 7.2, 7.8, 8.4]);
    expect([levels[0].cooldown, ABILITIES.decharge.cooldown, ABILITIES.decharge.mana]).toEqual([5, 5, 5]);
    expect([reaches(levels[0], true), reaches(levels[0], false)]).toEqual([true, true]);
  });

  it('leaves the enemy be until switched on, then strikes every 5 s till its energy runs out', () => {
    const { w, acc } = scene();
    // Of its own regeneration none, to count the blows its 50 pay for.
    const foe = at(w, 'conseil', 1, 63, 58);
    run(w, 6);
    expect([foe.shocks.length, acc.order]).toEqual([0, null]);
    acc.mana = 15 * FP;
    const shot = () => w.shots.filter((s) => s.id === acc.id).length;
    auto(w, acc);
    expect(acc.autoShot).toBe(true);
    const blows: number[] = [];
    for (let i = 0; i < ticks(24); i++) {
      acc.mana = Math.min(acc.mana, (15 - 5 * blows.length) * FP); // no regeneration
      w.step([]);
      if (shot()) blows.push(w.tick);
    }
    expect(blows.length).toBe(3);
    expect(blows.slice(1).map((t, i) => t - blows[i])).toEqual([ticks(5), ticks(5)]);
    expect(w.weapon(acc)?.escort).toBe(true); // dry: unarmed again
    auto(w, acc);
    expect(acc.autoShot).toBe(false);
  });

  it('is cast once by hand, on a unit or a building, for 5 of energy and 5 s of rest, shared with its own blows', () => {
    for (const type of ['auxiliaire', 'dirigeable', 'conseil']) {
      const { w, acc } = scene();
      const foe = at(w, type, 1, 63, 60);
      w.step([]);
      const mana = acc.mana;
      w.step([{ player: 0, kind: 'ability', ids: [acc.id], name: 'decharge', x: foe.x, y: foe.y }]);
      w.step([]);
      expect(foe.shocks.length, type).toBe(1);
      expect(mana - acc.mana).toBeGreaterThan(4 * FP);
      expect([w.ready(acc, 'decharge'), acc.cooldown > ticks(4), acc.autoShot]).toEqual([false, true, false]);
      run(w, 4.5);
      expect(w.ready(acc, 'decharge')).toBe(false);
      run(w, 0.6);
      expect(w.ready(acc, 'decharge')).toBe(true);
      expect(foe.shocks.length).toBe(1);
    }
  });

  it('each blow adds 1 to every other one its target takes for 7 s, armour or not, unit or building; they add up', () => {
    const { w, acc } = scene();
    for (const type of ['auxiliaire', 'pegase', 'conseil']) {
      const foe = at(w, type, 1, 64, 60);
      const loss = (n = 30) => {
        const hp = foe.hp;
        w.hurt(foe, n);
        return hp - foe.hp;
      };
      const [plain, weak] = [loss(), loss(1)];
      const first = foe.hp;
      w.hit(acc, foe, weaponAt('decharge', 1)!);
      const own = first - foe.hp;
      expect([loss(), loss(1)], type).toEqual([plain + 1, weak + 1]);
      foe.shocks = [];
      foe.hp = foe.maxHp;
      w.hit(acc, foe, weaponAt('decharge', 1)!);
      expect(foe.maxHp - foe.hp).toBe(own); // not on itself
      for (let i = 0; i < 4; i++) w.hit(acc, foe, weaponAt('decharge', 1)!);
      expect(loss()).toBe(plain + 5);
      expect(loss(0)).toBe(0); // a blow of nothing stays nothing
      w.tick += ticks(7) - 1;
      expect(loss()).toBe(plain + 5);
      w.tick += 1;
      expect(loss()).toBe(plain);
    }
  });

  it('adds to what a shield takes too', () => {
    const w = createMatch(['z', 'isdaris']);
    const foe = at(w, 'archer', 1, 60, 60);
    foe.shocks = [w.tick + 100, w.tick + 100];
    const shield = foe.shield;
    w.hurt(foe, 5);
    expect([shield - foe.shield, foe.hp]).toEqual([7, foe.maxHp]);
  });
});

describe("Bienfaits de l'expansion, his answers", () => {
  it('10 % off for the first Antre, 9 for the second… 1 from the tenth on, 99 at most, price and time rounded up', () => {
    const w = createMatch(['dieux', 'humains']);
    for (const e of [...w.entities.values()]) if (e.type === 'antre') w.remove(e);
    const gaia = [...w.entities.values()].find((e) => e.type === 'gaia') ?? at(w, 'gaia', 0, 60, 60);
    const levels = (DEFS.gaia as UnitDef).levels!;
    const [full, time] = [levels.cost[0].minerals, levels.time[0]];
    const offers = new Map([[0, w.levelOffer(gaia)]]);
    for (let n = 1; n <= 56; n++) {
      at(w, 'antre', 0, 60, 60);
      offers.set(n, w.levelOffer(gaia));
    }
    for (const [n, off] of [[0, 0], [1, 10], [2, 19], [3, 27], [4, 34], [9, 54], [10, 55], [11, 56], [53, 98], [54, 99], [56, 99]]) {
      expect(offers.get(n), `${n} Antres`).toEqual({ cost: { minerals: Math.ceil((full * (100 - off)) / 100), energy: 0 }, seconds: Math.ceil((time * (100 - off)) / 100) });
    }
    expect(offers.get(2)!.seconds).toBe(41); // 40.5
  });

  it('says no figure on the Antre', () => {
    expect(ABILITIES.bienfaitsexpansion.effect).toBe("Chaque Antre diminue le coût de l'amélioration de Gaïa.");
  });
});
