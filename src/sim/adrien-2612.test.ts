import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef } from '../data';
import { createMap } from '../map';
import { stoppedOffCreep } from './buildings';
import { FP, ticks } from './fixed';
import { World } from './world';

/** Adrien's rules of 26/12 (backlog 652 to 660, 637, 651); Offrandes' in dieux.test.ts. */
const world = () => new World(createMap());
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

describe("Artefacterie's reach", () => {
  it('covers the gods up to 20 tiles off, not beyond', () => {
    const w = world();
    w.players[0].minerals = w.players[0].energy = 5000;
    const arte = w.spawn('artefacterie', 0, 20 * FP, 30 * FP);
    const [near, far] = [w.spawn('thor', 0, 39 * FP, 30 * FP), w.spawn('odin', 0, 44 * FP, 30 * FP)];
    for (const g of [far, near]) w.step([{ player: 0, kind: 'ability', ids: [arte.id], name: 'artforce', x: g.x, y: g.y }]);
    expect([near.arts, far.arts]).toEqual([['artforce'], []]);
    expect(ABILITIES.artforce.effect).toContain('à 20 cases');
  });
});

describe('Avatar de Jörmungand', () => {
  it('fights 30 s, ten more than before', () => {
    const w = world();
    w.players[0].ultimates = { scandinave: ticks(BALANCE.units.primordial.charge) };
    const odin = Object.assign(w.spawn('odin', 0, 30 * FP, 30 * FP), { lvl: 3, mana: 1 << 30 });
    expect(w.castAt(odin, 'jormungand', 33 * FP, 30 * FP)).toBe(true);
    const there = () => [...w.entities.values()].some((e) => e.type === 'jormungandr' && e.hp > 0);
    run(w, 29);
    expect(there()).toBe(true);
    run(w, 2);
    expect(there()).toBe(false);
  });
});

describe('Intelligence centrale', () => {
  it('costs 900 minerals', () => expect((DEFS.intelligence as UnitDef).cost).toEqual({ minerals: 900, energy: 0 }));
});

describe('Résurrection', () => {
  const field = (lvl = 1) => {
    const w = world();
    const isis = Object.assign(w.spawn('isis', 0, 30 * FP, 30 * FP), { lvl, mana: 1 << 30 });
    const body = (type: string, x: number, owner = 0) => {
      const c = { owner, type, x: x * FP, y: 30 * FP, tick: w.tick };
      w.corpses.push(c);
      return c;
    };
    const aim = (x: number) => w.step([{ player: 0, kind: 'ability', ids: [isis.id], name: 'resurrection', x: x * FP, y: 30 * FP }]);
    const up = () => [...w.entities.values()].filter((e) => e !== isis).map((e) => e.type);
    return { w, isis, body, aim, up };
  };

  it('raises the one aimed at, not the nearest to her, then rests 2 s', () => {
    const { w, isis, body, aim, up } = field();
    const near = body('nain', 31);
    const picked = body('walkyrie', 38);
    aim(38);
    expect(up()).toEqual(['walkyrie']);
    expect(w.corpses).toContain(near);
    expect(w.corpses).not.toContain(picked);
    expect(w.ready(isis, 'resurrection')).toBe(false);
    run(w, 1.8);
    expect(w.ready(isis, 'resurrection')).toBe(false);
    run(w, 0.3);
    expect(w.ready(isis, 'resurrection')).toBe(true);
  });

  it('walks up to a point out of reach', () => {
    const { w, body, aim, up } = field();
    body('nain', 45);
    aim(45);
    expect(up()).toEqual([]);
    run(w, 6);
    expect(up()).toEqual(['nain']);
  });

  it('told to hold her position, she keeps holding it for a body in reach, not once she has walked to one', () => {
    for (const [x, held] of [[34, true], [45, false]] as const) {
      const { w, isis, body, aim, up } = field();
      body('nain', x);
      w.step([{ player: 0, kind: 'hold', ids: [isis.id] }]);
      aim(x);
      run(w, 6);
      expect(up()).toEqual(['nain']);
      expect(isis.stand, `at ${x}`).toBe(held);
    }
  });

  it('keeps her energy where none can rise: no body, one fallen 20 s ago, a god, an enemy', () => {
    const { isis, body, aim, up } = field();
    body('nain', 34).tick -= ticks(20);
    body('thor', 34);
    body('nain', 34, 1);
    body('nain', 39);
    const mana = isis.mana;
    aim(34);
    expect(up()).toEqual([]);
    expect(isis.mana).toBe(mana);
  });

  it('on its own, or asked without a point, raises the nearest to her', () => {
    for (const command of ['resurrection', 'autoresurrection']) {
      const { w, isis, body, up } = field();
      body('walkyrie', 38);
      body('nain', 32);
      w.step([{ player: 0, kind: 'ability', ids: [isis.id], name: command }]);
      run(w, 0.5);
      expect(up(), command).toEqual(['nain']);
    }
  });
});

describe('Voile de nuage', () => {
  it('hides the light and heavy infantry round Frigg, neither the gods, herself among them, nor the machines', () => {
    const w = world();
    const frigg = Object.assign(w.spawn('frigg', 0, 30 * FP, 30 * FP), { lvl: 3, mana: 1 << 30 });
    const at = (type: string, x: number, y: number) => w.spawn(type, 0, x * FP, y * FP);
    const hidden = [at('nain', 32, 30), at('walkyrie', 30, 32)];
    const seen = [frigg, at('thor', 28, 30), at('golem', 30, 28)];
    w.step([{ player: 0, kind: 'ability', ids: [frigg.id], name: 'voile' }]);
    expect(hidden.every((e) => e.camo > 0)).toBe(true);
    expect(seen.map((e) => e.camo)).toEqual([0, 0, 0]);
  });
});

describe("Bienfaits de l'expansion", () => {
  const antre = (w: World, n: number, owner = 0) => w.spawn('antre', owner, (20 + 8 * n) * FP, 50 * FP);
  const levels = (DEFS.gaia as UnitDef).levels!;

  it("takes 10 % off the price and the time of Gaïa's next level for the first Antre standing, 9 for the second (27/12), her side's alone", () => {
    const w = world();
    const gaia = w.spawn('gaia', 0, 30 * FP, 30 * FP);
    const thor = w.spawn('thor', 0, 40 * FP, 30 * FP);
    const plain = w.levelOffer(thor);
    expect((DEFS.antre as BuildingDef).cost).toEqual({ minerals: 700, energy: 0 });
    expect(w.levelOffer(gaia)).toEqual({ cost: { minerals: 700, energy: 0 }, seconds: 50 });
    antre(w, 0);
    antre(w, 1, 1);
    antre(w, 2).buildLeft = 5;
    expect(w.levelOffer(gaia)).toEqual({ cost: { minerals: 630, energy: 0 }, seconds: 45 });
    antre(w, 3);
    gaia.lvl = 2;
    expect(w.levelOffer(gaia)).toEqual({ cost: { minerals: 729, energy: 0 }, seconds: 49 });
    expect(w.levelOffer(thor)).toEqual(plain);
    for (let i = 0; i < 60; i++) antre(w, 0);
    expect(w.levelOffer(gaia).cost.minerals).toBe(levels.cost[1].minerals / 100); // never free
  });

  it('is paid, timed, and given back as paid when called off', () => {
    const w = world();
    const gaia = w.spawn('gaia', 0, 30 * FP, 30 * FP);
    const lair = antre(w, 0);
    w.players[0].minerals = 1000;
    const order = () => w.step([{ player: 0, kind: 'train', ids: [gaia.id], type: 'niveau' }]);
    order();
    expect(w.players[0].minerals).toBe(370);
    lair.hp = 0;
    run(w, 1);
    w.step([{ player: 0, kind: 'cancel', ids: [gaia.id] }]);
    expect(w.players[0].minerals).toBe(1000);
    antre(w, 1);
    order();
    run(w, 44);
    expect(gaia.lvl).toBe(1);
    run(w, 1.5);
    expect(gaia.lvl).toBe(2);
  });
});

describe("Gaïa's level ordered", () => {
  it('keeps its time as its price, whatever becomes of the Antres, first in her queue or not', () => {
    for (const waiting of [false, true]) {
      const w = world();
      const gaia = w.spawn('gaia', 0, 30 * FP, 30 * FP);
      const lair = (n: number) => w.spawn('antre', 0, (20 + 8 * n) * FP, 50 * FP);
      const first = lair(0);
      w.players[0].minerals = w.players[0].energy = 5000;
      if (waiting) w.step([{ player: 0, kind: 'train', ids: [gaia.id], type: 'esprit' }]);
      w.step([{ player: 0, kind: 'train', ids: [gaia.id], type: 'niveau' }]);
      expect(gaia.queue).toEqual(waiting ? ['esprit', 'niveau'] : ['niveau']);
      const total = ticks(45);
      expect(w.trainTime(gaia, 'niveau')).toBe(total);
      for (const n of [1, 2, 3]) lair(n);
      expect(w.trainTime(gaia, 'niveau')).toBe(total);
      for (const b of w.entities.values()) if (b.type === 'antre') b.hp = 0;
      expect(first.hp).toBe(0);
      while (gaia.queue[0] !== 'niveau') w.step([]);
      expect(gaia.trainLeft).toBeLessThanOrEqual(total);
      expect(gaia.trainLeft).toBeGreaterThan(total - 3);
      expect(w.trainTime(gaia, 'niveau')).toBe(total);
      run(w, 46);
      expect(gaia.lvl).toBe(2);
      expect(w.trainTime(gaia, 'niveau')).toBe(ticks(w.levelOffer(gaia).seconds)); // the next one, not ordered yet
    }
  });
});

describe('Hors creep', () => {
  it('is said of a Z building stopped off the creep, not of an Assimilateur, which works there', () => {
    const w = world();
    const [k, energy] = [w.spawn('centrek', 0, 30 * FP, 30 * FP), w.spawn('assimilateur', 0, 45 * FP, 30 * FP)];
    expect([w.onCreep(k), w.onCreep(energy)]).toEqual([false, false]);
    expect([stoppedOffCreep(w, k), stoppedOffCreep(w, energy)]).toEqual([true, false]);
  });
});

// Adrien 27/12 (Q101): « sont arme tire également hors creep ».
describe('An Assimilateur off the creep', () => {
  it('fires its weapon, as on it; an armed Tourelle off it does not', () => {
    for (const [type, fires] of [['assimilateur', true], ['tourelle', false]] as const) {
      const w = world();
      const b = Object.assign(w.spawn(type, 0, 30 * FP, 30 * FP), { kit: 'laser' });
      const foe = Object.assign(w.spawn('golem', 1, 33 * FP, 30 * FP), { held: 1e6 });
      run(w, 3);
      expect(w.onCreep(b)).toBe(false);
      expect(!!w.firing(b), type).toBe(fires);
      expect(foe.hp < foe.maxHp, type).toBe(fires);
    }
  });
});

describe('A rally point on an energy building', () => {
  it.each([['conseil', 'serf', 'mine'], ['obelisque', 'moissonneur', 'recepteur'], ['obelisque', 'moissonneur', 'recepteurarme'], ['intelligence', 'drone', 'assimilateur'], ['gaia', 'esprit', 'puitsdivin']])(
    "from %s, a new %s goes straight into the %s; full, beside it",
    (from, worker, energy) => {
      const w = world();
      const host = w.spawn(from, 0, 30 * FP, 30 * FP);
      const well = w.spawn(energy, 0, 40 * FP, 30 * FP);
      w.step([{ player: 0, kind: 'smart', ids: [host.id], x: well.x, y: well.y, target: well.id }]);
      if (from !== 'gaia') expect(host.rallyTarget).toBe(well.id);
      else w.setRally(host, well, well);
      const out = () => {
        const u = w.spawn(worker, 0, 34 * FP, 30 * FP);
        w.rallyOn(u, host);
        return u;
      };
      const first = out();
      expect(first.order).toMatchObject({ kind: 'enter', target: well.id });
      // One after another, before the first is in: no more sent in than there are seats.
      const next = Array.from({ length: w.room(well) + 1 }, out);
      expect(next.map((u) => u.order?.kind)).toEqual([...Array(w.room(well) - 1).fill('enter'), 'move', 'move']);
      for (const u of next) w.entities.delete(u.id);
      run(w, 8);
      expect(first.inside).toBe(well.id);
      while (w.load(well) < w.room(well)) w.spawn(worker, 0, 34 * FP, 30 * FP).inside = well.id;
      expect(out().order?.kind).toBe('move');
    },
  );
});
