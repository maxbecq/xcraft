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
    expect(weaponAt('roquettes', 1)!.vs).toEqual([15, 45, 15, 45, 30, 30]);
    expect(weaponAt('roquettes', 2)!.vs).toEqual([16, 49, 16, 49, 33, 33]);
    expect(weaponAt('roquettes', 4)!.vs).toEqual([18, 57, 18, 57, 39, 39]);
    // Level 5 adds the same step again (équilibreur 06/12); past it, level 5.
    expect(weaponAt('roquettes', 5)!.vs).toEqual([19, 61, 19, 61, 42, 42]);
    expect(weaponAt('roquettes', 9)!.vs).toEqual(weaponAt('roquettes', 5)!.vs);
    expect(weaponAt('laserlourd', 5)!.vs).toEqual([86, 86, 86, 86, 86, 86]);
    expect(weaponAt('laserlourd', 6)!.vs).toEqual(weaponAt('laserlourd', 5)!.vs);
    // The level-1 values (Adrien 20/12).
    expect(weaponAt('dechiqueteur', 1)!.vs).toEqual([48, 48, 36, 36, 24, 36]);
    expect(weaponAt('flammes', 1)!.vs).toEqual([21, 21, 21, 21, 21, 21]);
    expect(weaponAt('jetsonique', 1)!.vs).toEqual([53, 53, 53, 53, 53, 53]);
    expect(weaponAt('laserlourd', 1)!.vs).toEqual([62, 62, 62, 62, 62, 62]);
    expect(weaponAt('arc', 1)!.vs).toEqual([19, 19, 19, 19, 19, 19]); // Adrien 30/12
    expect(weaponAt('canonx04', 1)!.vs).toEqual([19, 38, 19, 38, 150, 38]);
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

  it('the Centre d\'optimisation: the Optimisation perfectionnée a research again, no passive, any range (Adrien 20/12)', () => {
    const d = DEFS.optimisation as BuildingDef;
    expect(d.researches).toEqual(['optimisationp', 'deploiement']);
    expect(d.passives ?? []).toHaveLength(0);
    expect((DEFS.centrerecherche as BuildingDef).researches).not.toContain('deploiement');
    expect(DEFS.optimisationp).toMatchObject({ kind: 'upgrade', cost: { minerals: 300, energy: 300 }, buildTime: 60 });
    const w = zMatch();
    w.players[0].upgrades.rquadripode = 2;
    w.spawn('optimisation', 0, 100 * FP, 100 * FP); // standing, not researched: no faster
    const slow = w.spawn('quadripode', 0, 20 * FP, 20 * FP);
    w.step([{ player: 0, kind: 'evolve', ids: [slow.id] }]);
    w.players[0].upgrades.optimisationp = 1;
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
    // 50 to 250 of energy, the spells' prices kept (Adrien 27/12): none at level 1.
    expect(spells()).toEqual([]);
    q.tier = 2;
    expect(spells()).toEqual(['gel']);
    q.tier = 3;
    expect(spells()).toEqual(['gel', 'vacarme']);
    const o = w.spawn('octopode', 0, 34 * FP, 30 * FP);
    o.kit = 'accumulateur';
    expect(w.abilitiesFor(o)).toContain('cone');
    expect(w.abilitiesFor(o)).not.toContain('gravite');
    o.tier = 2;
    expect(w.abilitiesFor(o)).toContain('gravite');
  });

  it('a socle with a Canon X-04 sees as far as it shoots', () => {
    const w = zMatch();
    // T2, level 5: 7 + 4 (Adrien 20/12: +1 a level), past its sight of 9.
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

describe('Attaque en faisceau du Laser lourd, point 324', () => {
  const offset = (radius: number, degrees: number) => {
    const angle = degrees * Math.PI / 180;
    return [Math.round(radius * FP * Math.cos(angle)), Math.round(radius * FP * Math.sin(angle))] as const;
  };

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('applies one full hit and sweeps both arcs in orientation %i', (orientation) => {
    const w = zMatch();
    const transform = (x: number, y: number) => {
      if (orientation >= 4) y = -y;
      for (let turn = 0; turn < orientation % 4; turn++) [x, y] = [-y, x];
      return [40 * FP + x, 40 * FP + y] as const;
    };
    const relative = (type: string, owner: number, range: number, angle: number) =>
      w.spawn(type, owner, ...transform(...offset(range, angle + Math.atan2(3, 4) * 180 / Math.PI)));
    const shooter = w.spawn('coleoptere', 0, ...transform(0, 0)); // air and ground from a flying socle alone (Adrien 27/12)
    shooter.kit = 'laserlourd';
    const target = w.spawn('auxiliaire', 1, ...transform(4 * FP, 3 * FP));
    const flyer = relative('coleoptere', 1, 5, 30);
    const enemy = relative('auxiliaire', 1, 5, -30);
    const straddles = relative('auxiliaire', 1, 5, 2);
    const endpoint = relative('auxiliaire', 1, 5, 38);
    const outsideAngle = relative('auxiliaire', 1, 5, -40);
    const outsideRadius = relative('auxiliaire', 1, 6, -30);
    const insideRadius = relative('auxiliaire', 1, 4, 30);
    const crossed = [target, flyer, enemy, straddles, endpoint, outsideAngle, outsideRadius, insideRadius];
    const hp = crossed.map((u) => u.hp);

    w.strike(shooter, target);

    // Air and ground both qualify. Secondary damage uses the victim's own damage class, rounded down.
    expect(crossed.map((u, i) => hp[i] - u.hp)).toEqual([62, 31, 31, 31, 31, 0, 0, 0]);
    expect(w.shots.at(-1)).toMatchObject({
      id: shooter.id, beamSweep: 5 * FP,
      beamImpacts: [flyer, enemy, straddles, endpoint].map(({ x, y }, i) => ({ x, y, air: i === 0 })),
    });
  });

  it('stops secondary hits at an energy wall while the main shot and the other arc land', () => {
    const w = zMatch();
    const [x, y] = [40.5 * FP, 40.5 * FP];
    const shooter = w.spawn('coleoptere', 0, x, y);
    shooter.kit = 'laserlourd';
    const target = w.spawn('coleoptere', 1, x + 5 * FP, y);
    const [dx, dy] = offset(5, 30);
    const blocked = w.spawn('auxiliaire', 1, x + dx, y + dy);
    const clear = w.spawn('auxiliaire', 1, x + dx, y - dy);
    w.forbid(1, [42, 43, 44, 45].map((tx) => 42 * w.grid.width + tx), ticks(10));

    w.strike(shooter, target);

    expect(target.hp).toBeLessThan(target.maxHp);
    expect(clear.hp).toBeLessThan(clear.maxHp);
    expect(blocked.hp).toBe(blocked.maxHp);
    expect(w.shots.at(-1)).toMatchObject({ air2: true, beamImpacts: [{ x: clear.x, y: clear.y, air: false }] });
  });

  it('hits enemy buildings once at half power, ray by ray, allied ones spared (point 351; Adrien, Q112 B)', () => {
    for (const mirrored of [false, true]) {
      const w = zMatch();
      const shooter = w.spawn('quadripode', 0, 40 * FP, 40 * FP);
      shooter.kit = 'laserlourd';
      const row = (y: number, size: number) => mirrored ? 80 - y - size : y;
      const tower = (owner: number, x: number, y: number) => w.spawn('tour', owner, x * FP, row(y, 2) * FP);
      const target = tower(1, 44, 39);
      const ally = tower(0, 43, 42);
      const enemy = tower(1, 43, 36);
      const blocked = w.spawn('modtotem', 1, 44 * FP, row(41, 1) * FP);
      w.forbid(1, [row(41, 1) * w.grid.width + 43], ticks(10));
      w.index();

      expect(w.walled(shooter.x, shooter.y, blocked.x, blocked.y)).toBeDefined();
      w.strike(shooter, target);

      const damage = [target, ally, enemy, blocked].map((e) => e.maxHp + e.maxShield - e.hp - e.shield);
      expect(damage).toEqual([59, 0, 30, 0]);
      expect(w.shots.at(-1)?.beamImpacts).toEqual(
        [enemy].map(({ x, y, id }) => ({ x, y, id, air: false })),
      );
      w.walls[0].left = 1;
      w.step([]);
      shooter.cooldown = 0;
      w.strike(shooter, target);
      expect(w.shots.at(-1)?.beamImpacts).toContainEqual({ x: blocked.x, y: blocked.y, id: blocked.id, air: false });
    }
  });

  it('marks a sweep contact on a frozen tower as harmless', () => {
    const w = zMatch();
    const [x, y] = [39.5 * FP, 40 * FP];
    const shooter = w.spawn('quadripode', 0, x, y);
    shooter.kit = 'laserlourd';
    const target = w.spawn('auxiliaire', 1, x + 5 * FP, y);
    const [dx, dy] = offset(5, 30);
    const tower = w.spawn('tour', 1, x + dx - FP, y + dy - FP);
    tower.frozen = ticks(10);
    w.index();

    w.strike(shooter, target);
    expect(tower.hp).toBe(tower.maxHp);
    expect(w.shots.at(-1)?.beamImpacts).toContainEqual(expect.objectContaining({ id: tower.id, harmless: true }));

    tower.frozen = shooter.cooldown = 0;
    w.strike(shooter, target);
    expect(tower.hp).toBeLessThan(tower.maxHp);
    expect(w.shots.at(-1)?.beamImpacts).toContainEqual({ id: tower.id, x: tower.x, y: tower.y, air: false });
  });

  it('hits indexed candidates in id order and hits a refiled unit only once', () => {
    const w = zMatch();
    const [x, y] = [39.5 * FP, 40 * FP];
    const shooter = w.spawn('coleoptere', 0, x, y);
    shooter.kit = 'laserlourd';
    const target = w.spawn('auxiliaire', 1, x + 5 * FP, y);
    const [dx, dy] = offset(5, 30);
    const flyer = w.spawn('coleoptere', 1, x + dx, y + dy + FP / 8);
    const walker = w.spawn('auxiliaire', 1, x + dx, y - dy);
    w.index();
    w.place(flyer, x + dx, y + dy);

    w.strike(shooter, target);

    expect(flyer.maxHp - flyer.hp).toBe(31);
    expect(walker.maxHp - walker.hp).toBe(31);
    expect(w.shots.at(-1)?.beamImpacts).toEqual([
      { x: flyer.x, y: flyer.y, air: true, id: flyer.id },
      { x: walker.x, y: walker.y, air: false, id: walker.id },
    ]);
  });

  it('finds a unit ejected from a Fortin during the indexed part of the tick', () => {
    const w = zMatch();
    const bunker = w.spawn('fortin', 1, 40 * FP, 40 * FP);
    const passenger = w.spawn('auxiliaire', 1, 24 * FP, 24 * FP);
    passenger.inside = bunker.id;
    w.index();
    expect([...w.around(bunker.x, bunker.y, 3 * FP)]).not.toContain(passenger);

    w.leave(passenger);

    expect([...w.around(bunker.x, bunker.y, 3 * FP)]).toContain(passenger);
  });

  it('caps a tower sweep at its range, keeping repeated direct hits on a building at full strength', () => {
    const w = zMatch();
    const host = w.spawn('pod', 0, 37 * FP, 39 * FP);
    const tower = w.spawn('tourelle', 0, 39 * FP, 39 * FP);
    tower.host = host.id;
    tower.kit = 'laserlourd';
    const target = w.spawn('conseil', 1, 45 * FP, 38 * FP);
    tower.focus = target.id;
    w.vision[0].reveal(46, 40, 4, true);
    const atRange = w.spawn('auxiliaire', 1, 46 * FP + FP / 8, 40 * FP);
    const atTargetRadius = w.spawn('auxiliaire', 1, 46 * FP, 37 * FP);
    const building = w.spawn('tour', 1, 44 * FP, 42 * FP);
    const resource = w.spawn('minerai', -1, 44 * FP, 36 * FP);
    const targetHp = target.hp;
    const buildingHp = building.hp;
    const resourceHit = resource.lastHit;
    w.index();

    w.operate(tower);

    expect(targetHp - target.hp).toBe(48); // 68 damage against structures, less the Conseil's armour.
    expect(atRange.maxHp - atRange.hp).toBe(34); // Its body's inner edge touches the 5.75-tile arc exactly.
    expect(atTargetRadius.hp).toBe(atTargetRadius.maxHp);
    expect(buildingHp - building.hp).toBe(33); // Half of 68, less the Tour's armour.
    expect(resource.lastHit).toBe(resourceHit);
    expect(w.shots.at(-1)).toMatchObject({ id: tower.id, beamSweep: 5.75 * FP });

    tower.cooldown = 0;
    w.operate(tower);
    expect(targetHp - target.hp).toBe(96);
  });
});
