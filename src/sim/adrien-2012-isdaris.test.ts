import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

// Adrien's mail of 20/12, the Isdaris rules (Discord the same day: the Porte temporelle rises in 20 s).
const isd = () => {
  const w = createMatch(['isdaris', 'humains'], undefined, 'origine-remastered');
  w.players[0].minerals = w.players[0].energy = 50000;
  return w;
};
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};
const life = (e: Entity) => e.hp + e.shield;

describe('Adrien 20/12, Isdaris: the Baliste plasma', () => {
  it('may not move for 1.2 s after each shot', () => {
    const w = isd();
    const b = w.spawn('baliste', 0, 40 * FP, 40 * FP);
    const foe = w.spawn('legionnaire', 1, 50 * FP, 40 * FP);
    foe.held = 1e6;
    w.step([{ player: 0, kind: 'attack', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }]);
    for (let i = 0; i < ticks(3) && b.rooted === 0; i++) w.step([]);
    expect(b.rooted).toBeGreaterThan(ticks(BALANCE.rules.balisteRoot) - 3);
    const x = b.x;
    w.step([{ player: 0, kind: 'move', ids: [b.id], x: 30 * FP, y: 40 * FP }]);
    run(w, b.rooted - 1);
    expect(b.x).toBe(x);
    run(w, ticks(1));
    expect(b.x).toBeLessThan(x);
  });

  it('rooted, not pushed either: an ally standing in it leaves it where it is (Codex review 22/12)', () => {
    const w = isd();
    const b = w.spawn('baliste', 0, 40 * FP, 40 * FP);
    const foe = w.spawn('legionnaire', 1, 50 * FP, 40 * FP);
    foe.held = 1e6;
    w.step([{ player: 0, kind: 'attack', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }]);
    for (let i = 0; i < ticks(3) && b.rooted === 0; i++) w.step([]);
    w.step([{ player: 0, kind: 'move', ids: [b.id], x: 30 * FP, y: 40 * FP }]);
    const [x, y] = [b.x, b.y];
    w.spawn('baliste', 0, b.x + FP / 4, b.y + FP / 4);
    run(w, b.rooted - 1);
    expect([b.x, b.y]).toEqual([x, y]);
  });

  it('Tir d’obus énergétique: researched at the Totem, 3 s still, two waves of 65 1.5 s apart, allies too, machines held', () => {
    expect((DEFS.modtotem as BuildingDef).researches).toContain('obusenergetique');
    expect(DEFS.obusenergetique).toMatchObject({ cost: { minerals: 300, energy: 300 }, buildTime: 60 });
    expect(ABILITIES.tirobus).toMatchObject({ range: 16, min: 3, radius: 3, damage: 65, delay: 1.5, cooldown: 30, research: 'obusenergetique' });
    const w = isd();
    const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
    // Unresearched: refused.
    w.step([{ player: 0, kind: 'ability', ids: [b.id], name: 'tirobus', x: 50 * FP, y: 40 * FP }]);
    expect(w.shells).toHaveLength(0);
    w.players[0].upgrades.obusenergetique = 1;
    // Nearer than 3: refused, nothing spent.
    expect(w.castAt(b, 'tirobus', 42 * FP, 40 * FP)).toBe(true);
    expect([w.shells.length, b.abilityCd]).toEqual([0, 0]);
    const foe = w.spawn('scarabee', 1, 50 * FP, 40 * FP);
    const mine = w.spawn('creature', 0, 50 * FP, 42 * FP);
    const away = w.spawn('legionnaire', 1, 54 * FP, 40 * FP);
    for (const u of [foe, mine, away]) u.held = 1e6;
    expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
    expect(b.rooted).toBe(ticks(3));
    const [f0, m0, a0] = [life(foe), life(mine), life(away)];
    // Nothing during the charge.
    run(w, ticks(3) - 1);
    expect([life(foe), life(mine)]).toEqual([f0, m0]);
    for (const u of [foe, mine]) u.held = 0;
    b.held = 1e6; // its own weapon quiet: the shell alone
    for (let i = 0; i < ticks(2) && w.shells[0]?.hits === 2; i++) w.step([]);
    const [f1, m1] = [life(foe), life(mine)];
    expect(f1).toBeLessThan(f0);
    expect(m1).toBeLessThan(m0);
    expect(life(away)).toBe(a0);
    // The machine still standing is held 3 s; the Créature is not a machine.
    expect(foe.held).toBeGreaterThan(ticks(3) - 3);
    expect(mine.held).toBe(0);
    run(w, ticks(1.5));
    expect(life(foe)).toBeLessThan(f1);
    expect(w.shells).toHaveLength(0);
    // Its recharge counted from the impact: 30 s.
    expect(b.abilityCd).toBeGreaterThan(ticks(30) - ticks(2));
  });

  it('Tir d’obus énergétique: the armour of those in the zone comes off each wave, 1.5 s apart (Adrien 23/12)', () => {
    const w = isd();
    w.players[0].upgrades.obusenergetique = 1;
    const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
    const foe = Object.assign(w.spawn('ankylosaure', 1, 50 * FP, 40 * FP), { held: 1e6 });
    const armor = (DEFS.ankylosaure as UnitDef).armor;
    expect(armor).toBeGreaterThan(0);
    expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
    b.held = 1e6; // its own weapon quiet
    const falls: [number, number][] = [];
    for (let i = 0, hp = foe.hp; i < ticks(7); i++) {
      w.step([]);
      if (foe.hp < hp) falls.push([w.tick, hp - foe.hp]);
      hp = foe.hp;
    }
    const taken = 65 - Math.max(armor, Math.floor((65 * armor * 5) / 100));
    expect(falls.map(([, d]) => d)).toEqual([taken, taken]);
    expect(falls[1][0] - falls[0][0]).toBe(ticks(1.5));
  });
});

describe('Adrien 20/12, Isdaris: the Béhémoth', () => {
  it('its three rays on the three nearest in reach, or all three on the target the player names', () => {
    const w = isd();
    const h = w.spawn('behemoth', 0, 40 * FP, 40 * FP);
    const foes = [3, 4, 5].map((d) => Object.assign(w.spawn('legionnaire', 1, (40 + d) * FP, 40 * FP), { held: 1e6 }));
    const far = Object.assign(w.spawn('legionnaire', 1, 40 * FP, 47 * FP), { held: 1e6 });
    const before = [...foes, far].map(life);
    for (let i = 0; i < ticks(3) && foes.every((f, k) => life(f) === before[k]); i++) w.step([]);
    expect(foes.map((f, k) => life(f) < before[k])).toEqual([true, true, true]);
    expect(life(far)).toBe(before[3]);
    // Named: three blows on it alone.
    const w2 = isd();
    const h2 = w2.spawn('behemoth', 0, 40 * FP, 40 * FP);
    const [t, other] = [5, 3].map((d) => Object.assign(w2.spawn('legionnaire', 1, (40 + d) * FP, 40 * FP), { held: 1e6 }));
    const one = w2.spawn('legionnaire', 1, 60 * FP, 60 * FP);
    const blow = life(one);
    w2.hurt(one, w2.blow(h2, one, w2.weapon(h2)!));
    const hit = blow - life(one);
    const [t0, o0] = [life(t), life(other)];
    w2.step([{ player: 0, kind: 'attack', ids: [h2.id], x: t.x, y: t.y, target: t.id }]);
    for (let i = 0; i < ticks(3) && life(t) === t0; i++) w2.step([]);
    expect(t0 - life(t)).toBe(3 * hit);
    expect(life(other)).toBe(o0);
    expect(h.type).toBe('behemoth');
  });
});

describe('Adrien 20/12, Isdaris: the Transporteur and the Drone de protection', () => {
  it('the Drone protecteur is gone from the Psycho-assembleur; the Transporteur comes after the Assembleur inférieur', () => {
    const trains = (DEFS.nanoassembleur as BuildingDef).trains!;
    expect(trains).not.toContain('droneprotecteur');
    expect(trains).toContain('transporteur');
    const t = DEFS.transporteur as UnitDef;
    expect(t).toMatchObject({ cls: 'MM', hp: 350, shield: 150, armor: 1, sight: 10, speed: 2.5, transport: [8], mana: [150, 75, 0.5], requires: { assembleur: 1 } });
    expect(t.attack).toMatchObject({ vs: [28, 21, 28, 21, 14, 14], cooldown: 2, range: 6 });
    expect(DEFS.droneprotecteur).toMatchObject({ name: 'Drone de protection', cls: 'M', hp: 50, shield: 50, armor: 0, sight: 5, speed: 0, lifetime: 35 });
    expect((DEFS.droneprotecteur as UnitDef).attack).toMatchObject({ vs: [15, 15, 15, 15, 15, 15], cooldown: 1.5 });
  });

  it('Boost: 3.8 for 15 s, then back to 2.5', () => {
    const w = isd();
    const t = w.spawn('transporteur', 0, 40 * FP, 40 * FP);
    const usual = t.speed;
    w.step([{ player: 0, kind: 'ability', ids: [t.id], name: 'boosttransport' }]);
    expect(t.speed).toBeGreaterThan(usual);
    expect(t.mana).toBeLessThan(26 * FP);
    run(w, ticks(15));
    expect(t.speed).toBe(usual);
  });

  it('Zone de protection: 3 off every blow, for its allies round it and their buildings, for 30 s', () => {
    const w = isd();
    const t = w.spawn('transporteur', 0, 40 * FP, 40 * FP);
    const ally = w.spawn('archer', 0, 44 * FP, 40 * FP); // 4.5 tiles (Adrien 23/12)
    const far = w.spawn('archer', 0, 45 * FP, 40 * FP);
    const orbe = w.spawn('orbe', 0, 38 * FP, 38 * FP);
    for (const u of [ally, far, orbe]) u.shield = 0;
    w.step([{ player: 0, kind: 'ability', ids: [t.id], name: 'zoneprotection' }]);
    expect(t.dome).toBeGreaterThan(ticks(30) - 2);
    const loss = (u: Entity) => {
      [u.shield, u.hp] = [0, u.maxHp];
      w.hurt(u, 10);
      return u.maxHp - u.hp;
    };
    expect(loss(ally)).toBe(7);
    expect(loss(far)).toBe(10);
    const armour = (DEFS.orbe as BuildingDef).armor;
    expect(loss(orbe)).toBe(Math.max(1, 7 - armour));
    run(w, ticks(30));
    expect(loss(ally)).toBe(10);
  });

  it('Drone de protection: 50 energy and 75 minerals, set down where aimed, gone after 35 s', () => {
    const w = isd();
    const t = w.spawn('transporteur', 0, 40 * FP, 40 * FP);
    const m = w.players[0].minerals;
    expect(w.castAt(t, 'posedrone', 43 * FP, 40 * FP)).toBe(true);
    const d = [...w.entities.values()].find((e) => e.type === 'droneprotecteur')!;
    expect(d.owner).toBe(0);
    expect(w.players[0].minerals).toBe(m - 75);
    expect(t.mana).toBe(25 * FP);
    run(w, ticks(35) + 2);
    expect(w.entities.has(d.id)).toBe(false);
  });

  it('carries 8 of supply', () => {
    const w = isd();
    const t = w.spawn('transporteur', 0, 40 * FP, 40 * FP);
    expect(w.room(t)).toBe(8);
    expect(w.boards(w.spawn('creature', 0, 41 * FP, 40 * FP), t)).toBe(true);
  });
});

describe('Adrien 20/12, Isdaris: the Porte temporelle', () => {
  const setup = () => {
    const w = isd();
    w.players[0].upgrades.couloir = 1;
    const [a, b] = [30, 60].map((x) => Object.assign(w.spawn('espion', 0, x * FP, 47 * FP), { mana: 120 * FP }));
    return { w, a, b };
  };
  const open = (w: World, o: Entity, x: number, y: number) => {
    w.step([{ player: 0, kind: 'ability', ids: [o.id], name: 'couloir', x: x * FP, y: y * FP }]);
    const g = w.entities.get(o.gate)!;
    expect(g?.type).toBe('portetemporelle');
    return g;
  };

  it('opened by an Observateur within 6, for 100 of its energy, 100 minerals and 75 gas; 125 hp, S, 20 s', () => {
    expect(DEFS.portetemporelle).toMatchObject({ hp: 125, armor: 0, cls: 'S', buildTime: 20, cost: { minerals: 100, energy: 75 } });
    expect(ABILITIES.couloir).toMatchObject({ mana: 100, range: 6, supply: 8 });
    const { w, a } = setup();
    const [m, e] = [w.players[0].minerals, w.players[0].energy];
    const g = open(w, a, 33, 47);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([m - 100, e - 75]);
    const left = a.mana;
    expect(left).toBeLessThan(21 * FP);
    expect(g.buildLeft).toBeGreaterThan(0);
    // Its Observateur's energy comes back while it holds it (Adrien, mail of 29/12, over his 20/12).
    run(w, ticks(5));
    expect(a.mana).toBeGreaterThan(left);
    // Destructible while it rises; its Observateur free again.
    g.hp = 0;
    run(w, 2);
    expect(w.entities.has(g.id)).toBe(false);
    expect(a.gate).toBe(0);
    run(w, ticks(5));
    expect(a.mana).toBeGreaterThan(left);
  });

  it('gone when its Observateur is given an order or dies', () => {
    const { w, a, b } = setup();
    const g = open(w, a, 33, 47);
    w.step([{ player: 0, kind: 'move', ids: [a.id], x: 20 * FP, y: 20 * FP }]);
    run(w, 1);
    expect(w.entities.has(g.id)).toBe(false);
    expect(w.folded.has(g.id)).toBe(true); // closes on itself (Adrien 23/12)
    const h = open(w, b, 63, 47);
    b.hp = 0;
    run(w, 2);
    expect(w.entities.has(h.id)).toBe(false);
    expect(w.folded.has(h.id)).toBe(false); // broken
  });

  it('one hold of 8 for all the gates: in by one, out by another; no Orbe plasma; lost with the last gate', () => {
    const { w, a, b } = setup();
    const ga = open(w, a, 33, 47);
    const gb = open(w, b, 63, 47);
    run(w, ticks(20) + 2);
    expect([ga.buildLeft, gb.buildLeft]).toEqual([0, 0]);
    const walkers = [0, 1, 2, 3].map((i) => w.spawn('creature', 0, 36 * FP, (45 + i) * FP));
    w.step([{ player: 0, kind: 'smart', ids: walkers.map((u) => u.id), x: ga.x, y: ga.y, target: ga.id }]);
    for (let i = 0; i < ticks(10) && walkers.some((u) => !u.inside); i++) w.step([]);
    expect(walkers.every((u) => u.inside === ga.id)).toBe(true);
    // The hold shared: B is as full as A.
    expect(w.load(gb)).toBe(w.load(ga));
    // In garrison in both, by whichever they came in (Adrien 23/12); one let out by B alone leaves both.
    expect([ga, gb].map((g) => w.garrison(g))).toEqual([walkers, walkers]);
    w.step([{ player: 0, kind: 'unload', ids: [gb.id], unit: walkers[0].id }]);
    expect(walkers.map((u) => !u.inside)).toEqual([true, false, false, false]);
    expect(walkers[0].x).toBeGreaterThan(55 * FP);
    expect([ga, gb].map((g) => w.garrison(g).length)).toEqual([3, 3]);
    expect(w.boards(w.spawn('orbemob', 0, 36 * FP, 51 * FP), ga)).toBe(false);
    w.step([{ player: 0, kind: 'unload', ids: [gb.id] }]);
    expect(walkers.every((u) => !u.inside && u.x > 55 * FP)).toBe(true);
    // In again, and both gates fall: the passengers with them.
    w.step([{ player: 0, kind: 'smart', ids: walkers.map((u) => u.id), x: gb.x, y: gb.y, target: gb.id }]);
    for (let i = 0; i < ticks(10) && walkers.some((u) => !u.inside); i++) w.step([]);
    gb.hp = 0;
    run(w, 2);
    expect(walkers.every((u) => u.inside === ga.id && u.hp > 0)).toBe(true);
    ga.hp = 0;
    run(w, 2);
    expect(walkers.every((u) => !w.entities.has(u.id))).toBe(true);
  });
});

describe('Adrien 20/12, Isdaris: the Trône and the Voyageur', () => {
  it('the Porte de déphasage takes 15 of supply at most', () => {
    expect(ABILITIES.portedephasage.supply).toBe(15);
  });
});
