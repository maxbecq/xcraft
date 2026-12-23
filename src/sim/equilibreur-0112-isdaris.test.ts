import { describe, expect, it } from 'vitest';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef, type UpgradeDef } from '../data';
import { FP, speedPerTick, ticks } from './fixed';
import { createMatch } from './setup';
import { cdOf, type Entity, type World } from './world';

const unit = (t: string) => DEFS[t] as UnitDef;
const of = (w: World, owner: number, type: string) => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type);
const life = (e: Entity) => e.hp + e.shield;

describe('équilibreur 01/12, Isdaris: the numbers', () => {
  it('Archer, Druide, Discobole, Baliste plasma, Chimère, Assassin, Dragon', () => {
    expect(unit('archer').attack).toMatchObject({ damage: 21, vs: [21, 21, 21, 21, 21, 21], cooldown: 1.9, range: 4.5 }); // Adrien 20/12
    expect(unit('archer').speed).toBe(2.3);
    expect(unit('druide').cls).toBe('BA');
    expect(unit('druide').attack!.vs).toEqual([16, 16, 16, 16, 16, 16]); // Adrien 20/12
    expect(unit('discobole').attack!.vs).toEqual([35, 35, 35, 35, 35, 35]); // Adrien 20/12
    expect(unit('baliste').attack).toMatchObject({ damage: 40, vs: [40, 80, 80, 80, 160, 80], cooldown: 6, range: 16, splash: 1, allies: true }); // Adrien 20/12
    expect(unit('baliste').speed).toBe(1.5);
    expect(unit('baliste').cost).toEqual({ minerals: 600, energy: 200 }); // 05/12
    expect(unit('chimere').attack!.vs).toEqual([22, 22, 22, 22, 22, 22]); // Adrien 20/12
    expect(unit('assassin').cls).toBe('BL');
    expect(unit('assassin').attack!.vs).toEqual([84, 84, 56, 56, 28, 56]); // Adrien 20/12
    expect(unit('dragon').attack).toMatchObject({ vs: [50, 50, 50, 75, 75, 75], cooldown: 4.4 }); // Adrien 20/12
    expect(unit('dragon').speed).toBe(1.7);
    expect((DEFS.feucirculaire as UpgradeDef).cost).toEqual({ minerals: 200, energy: 200 }); // Adrien 20/12
    expect((DEFS.robots as UpgradeDef).cost).toEqual({ minerals: 300, energy: 300 });
  });
});

describe('équilibreur 01/12, Isdaris: the mechanics', () => {
  it('Baliste plasma: its splash of 1 hurts an ally beside the target too', () => {
    const w = createMatch(['isdaris', 'humains']);
    const b = w.spawn('baliste', 0, 20 * FP, 20 * FP);
    const foe = w.spawn('legionnaire', 1, 30 * FP, 20 * FP);
    const ally = w.spawn('archer', 0, 30 * FP, 20 * FP + FP / 2);
    const far = w.spawn('archer', 0, 33 * FP, 20 * FP);
    const [a0, f0] = [life(ally), life(far)];
    w.hit(b, foe, w.weapon(b)!);
    expect(life(ally)).toBeLessThan(a0);
    expect(life(far)).toBe(f0);
  });

  it('Feu circulaire: its damage a second to the enemies within 1.5 of a Discobole, once researched (the Baliste no longer: Adrien 20/12)', () => {
    for (const type of ['discobole']) {
      const w = createMatch(['isdaris', 'humains']);
      const b = w.spawn(type, 0, 20 * FP, 20 * FP);
      const near = w.spawn('serf', 1, 21 * FP + FP / 2, 20 * FP);
      const away = w.spawn('serf', 1, 24 * FP, 20 * FP);
      const ally = w.spawn('archer', 0, 20 * FP, 21 * FP);
      const hp = near.hp;
      w.pulse(b);
      expect(near.hp).toBe(hp); // not researched
      w.players[0].upgrades.feucirculaire = 1;
      w.pulse(b);
      expect(near.hp, type).toBe(hp - ABILITIES.feucirculaire.damage!);
      expect(away.hp).toBe(away.maxHp);
      expect(life(ally)).toBe(ally.maxHp + ally.maxShield);
      // As written, whatever the armour: a Légionnaire (armour 1) loses the whole 4 too.
      const armoured = w.spawn('legionnaire', 1, 20 * FP, 18 * FP + FP / 2);
      const a0 = armoured.hp;
      w.pulse(b);
      expect(armoured.hp).toBe(a0 - ABILITIES.feucirculaire.damage!);
      expect(armoured.order).toMatchObject({ kind: 'attack', target: b.id }); // an idle soldier answers
      expect(near.order?.kind).not.toBe('attack'); // a worker does not
      // The Régénérant's host takes 5 % of it, at least 1.
      const host = Object.assign(w.spawn('legionnaire', 1, 18 * FP + FP / 2, 20 * FP), { ferveur: 100 });
      const h0 = host.hp;
      w.pulse(b);
      expect(h0 - host.hp).toBe(1);
    }
    // The Baliste's taken off (Adrien 20/12).
    {
      const w = createMatch(['isdaris', 'humains']);
      const b = w.spawn('baliste', 0, 20 * FP, 20 * FP);
      const near = w.spawn('serf', 1, 21 * FP + FP / 2, 20 * FP);
      w.players[0].upgrades.feucirculaire = 1;
      w.pulse(b);
      expect(near.hp).toBe(near.maxHp);
    }
    // No longer an ability to cast.
    expect(unit('baliste').ability).toBeUndefined();
  });

  it('Archers composites: at the Laboratoire, 250/250 60 s, +1 range and +0.2 speed for Archers, those out too', () => {
    const d = DEFS.archerscomposites as UpgradeDef;
    expect(d.cost).toEqual({ minerals: 250, energy: 250 });
    expect(d.buildTime).toBe(60);
    expect(d.requires).toEqual({ laboratoire: 1 });
    expect((DEFS.modlaboratoire as BuildingDef).researches).toContain('archerscomposites'); // its module, point 321
    const w = createMatch(['isdaris', 'humains']);
    const portail = w.spawn('portail', 0, 20 * FP, 20 * FP);
    const archer = w.spawn('archer', 0, 30 * FP, 30 * FP);
    expect(w.rangeBonus(archer)).toBe(0);
    w.finish(portail, 'archerscomposites');
    expect(w.rangeBonus(archer)).toBe(1);
    expect(archer.speed).toBe(speedPerTick(2.5));
    expect(w.spawn('archer', 0, 31 * FP, 30 * FP).speed).toBe(speedPerTick(2.5));
  });

  it('an extension adds 600 hit points and 600 shield to the building that raised it', () => {
    const w = createMatch(['isdaris', 'humains']);
    const portail = w.spawn('portail', 0, 20 * FP, 20 * FP);
    const other = w.spawn('portail', 0, 30 * FP, 20 * FP);
    const [hp, sh] = [portail.maxHp, portail.maxShield];
    w.finish(portail, 'miniportail');
    expect([portail.maxHp, portail.hp, portail.maxShield, portail.shield]).toEqual([hp + 600, hp + 600, sh + 600, sh + 600]);
    w.finish(portail, 'laboratoire');
    expect(portail.maxHp).toBe(hp + 1200);
    expect(other.maxHp).toBe(hp);
  });

  it("Cercle d'énergie: +750 shield a level (05/12), one more materialisation at once, each slot on the building's full rest", () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].minerals = 50000;
    w.players[0].energy = 50000;
    const [ob] = of(w, 0, 'obelisque');
    const sh = ob.maxShield;
    const sites = () => of(w, 0, 'emetteur').length;
    const raise = (tx: number) => w.step([{ player: 0, kind: 'build', ids: [ob.id], type: 'emetteur', tx, ty: 18 }]);
    raise(18);
    raise(21);
    expect(sites()).toBe(1); // one slot without the Cercle
    expect(ob.spellCd.materialisation - w.tick).toBeGreaterThan(ticks(12)); // 12.5, not halved
    w.finish(ob, 'cercle1');
    expect(ob.maxShield).toBe(sh + 750);
    raise(21);
    raise(24);
    expect(sites()).toBe(2); // the second slot
    expect(ob.spellCd.materialisation2 - w.tick).toBeGreaterThan(ticks(12));
    w.finish(ob, 'cercle2');
    expect(ob.maxShield).toBe(sh + 1500);
    raise(24);
    raise(27);
    expect(sites()).toBe(3);
  });

  it('Rappel: free, 100 s since 05/12, any Isdaris unit but the Robots moissonneurs and the Créatures', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [ob] = of(w, 0, 'obelisque');
    const [x, y] = [40 * FP, 40 * FP];
    const archer = w.spawn('archer', 0, x, y);
    const baliste = w.spawn('baliste', 0, x + FP, y);
    const dragon = w.spawn('dragon', 0, x, y + FP);
    const creature = w.spawn('creature', 0, x - FP, y);
    const robot = w.spawn('moissonneur', 0, x, y - FP);
    w.spawn('orbecommandement', 0, 70 * FP, 70 * FP); // the Rappel's prerequisite (Adrien 20/12)
    const energy = w.players[0].energy;
    w.step([{ player: 0, kind: 'ability', ids: [ob.id], name: 'rappel', x, y }]);
    const ids = w.recalls[0].ids;
    expect(ids).toEqual(expect.arrayContaining([archer.id, baliste.id, dragon.id]));
    expect(ids).not.toContain(creature.id);
    expect(ids).not.toContain(robot.id);
    expect(w.players[0].energy).toBe(energy);
    // Équilibreur 05/12: its 100 s (Isdaris lot) from the end of its 4 s of channel (general rule, Humains lot).
    expect(cdOf(ob, 'rappel', w.tick)).toBeGreaterThan(ticks(103));
    expect(cdOf(ob, 'rappel', w.tick)).toBeLessThanOrEqual(ticks(100) + ticks(4));
  });

  it('Recharge de bouclier: the Voyageur reaches 6, the Réserve psy still 3', () => {
    const w = createMatch(['isdaris', 'humains']);
    const voyageur = w.spawn('voyageur', 0, 20 * FP, 20 * FP);
    const reserve = w.spawn('reservepsy', 0, 40 * FP, 40 * FP);
    const a = w.spawn('archer', 0, 25 * FP, 20 * FP);
    const b = w.spawn('archer', 0, 46 * FP, 41 * FP);
    a.shield = b.shield = 0;
    w.rechargeShields(voyageur);
    w.rechargeShields(reserve);
    expect(a.shield).toBe(6); // its own figure since Adrien's mail of 22/12 (519)
    expect(b.shield).toBe(0);
  });

  it('Robots améliorés: +3 attack, +3 armour to the Robots moissonneurs', () => {
    const w = createMatch(['isdaris', 'humains']);
    const robot = w.spawn('moissonneur', 0, 20 * FP, 20 * FP);
    const foe = w.spawn('serf', 1, 21 * FP, 20 * FP);
    const blow = w.blow(robot, foe, w.weapon(robot)!);
    const armour = w.armorBonus(robot);
    w.players[0].upgrades.robots = 1;
    expect(w.blow(robot, foe, w.weapon(robot)!)).toBe(blow + 3);
    expect(w.armorBonus(robot)).toBe(armour + 3);
  });
});
