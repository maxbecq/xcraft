import { describe, expect, it } from 'vitest';
import { CLASSES, DEFS, type UnitDef } from '../data';
import BALANCE from '../balance.json';
import { FP } from './fixed';
import { createMatch } from './setup';

// The balancer's mail of 2026-12-01, section « Humains »: its new mechanics.
const humans = () => {
  const w = createMatch(['humains', 'z']);
  w.players[0].minerals = w.players[0].energy = 99999;
  return w;
};

describe('équilibreur 01/12, Humains', () => {
  it('serfs let out of the Conseil des Échevins go to its rally point', () => {
    const w = humans();
    const c = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const serf = w.spawn('serf', 0, c.x + 4 * FP, c.y);
    serf.inside = c.id;
    const [rx, ry] = [c.x + 10 * FP, c.y + 6 * FP];
    w.step([{ player: 0, kind: 'rally', ids: [c.id], x: rx, y: ry }]);
    w.step([{ player: 0, kind: 'unload', ids: [c.id] }]);
    expect(serf.inside).toBe(0);
    expect(serf.order).toMatchObject({ kind: 'move', x: rx, y: ry });
  });

  it('with Lames empoisonnées, the Belluaire also strikes the enemies in melee in front of it, within 30°', () => {
    for (const poisoned of [false, true]) {
      const w = humans();
      if (poisoned) w.players[0].upgrades.lamesempoisonnees = 1;
      const b = w.spawn('belluaire', 0, 40 * FP, 40 * FP);
      const d = Math.round(0.875 * FP);
      const foe = (x: number, y: number) => w.spawn('legionnaire', 1, 40 * FP + x, 40 * FP + y);
      const target = foe(d, 0);
      // Its body within 15° of the blow's line (centre 25° off, pressed against the target in a crowd). With the
      // Belluaire's reach of 0.1, two bodies merely touching are never both within 30°: question 22 to the balancer.
      const front = foe(Math.round(0.9 * FP), Math.round(0.42 * FP));
      // Side by side with the target, not pressed against it: its body 51° off at its centre, well outside.
      const side = foe(Math.round(0.6 * FP), Math.round(0.75 * FP));
      const behind = foe(-d, 0);
      const ally = w.spawn('legionnaire', 0, 40 * FP + Math.round(d * 0.985), 40 * FP - Math.round(d * 0.174));
      w.hit(b, target, (DEFS.belluaire as UnitDef).attack!);
      expect(target.hp).toBeLessThan(target.maxHp);
      expect(front.hp < front.maxHp).toBe(poisoned);
      expect(front.poison > 0).toBe(poisoned);
      for (const o of [side, behind, ally]) expect(o.hp).toBe(o.maxHp);
    }
  });

  it('the Ankylosaure: 33 on a structure (Adrien 20/12), 88 with the Trébuchet, thrown as a shot', () => {
    const w = humans();
    const a = w.spawn('ankylosaure', 0, 40 * FP, 40 * FP);
    const atk = (DEFS.ankylosaure as UnitDef).attack!;
    const s = CLASSES.indexOf('S');
    expect(w.classValue(a, atk, s)).toBe(33);
    const hq = [...w.entities.values()].find((e) => e.owner === 1 && e.def.kind === 'building')!;
    w.hit(a, hq, atk);
    expect(w.shots.at(-1)!.kind).toBe('melee');
    w.players[0].upgrades.trebuchet = 1;
    expect(w.classValue(a, atk, s)).toBe(88);
    expect(w.classValue(a, atk, CLASSES.indexOf('BL'))).toBe(44);
    w.hit(a, hq, atk);
    expect(w.shots.at(-1)!.kind).toBe('ranged');
    // Not on a god (class D since Adrien 20/12): its plain D value 33, not the Trébuchet's 88.
    const w2 = createMatch(['humains', 'dieux']);
    w2.players[0].upgrades.trebuchet = 1;
    const a2 = w2.spawn('ankylosaure', 0, 40 * FP, 40 * FP);
    const thor = Object.assign(w2.spawn('thor', 1, 41 * FP, 40 * FP), { hp: 5000, maxHp: 5000 });
    w2.hit(a2, thor, atk);
    expect(5000 - thor.hp).toBeLessThanOrEqual(33);
  });

  it('the Régénérant: no research, one ally only', () => {
    const w = humans();
    const alch = Object.assign(w.spawn('alchimiste', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const a = w.spawn('auxiliaire', 0, 33 * FP, 30 * FP);
    const b = w.spawn('auxiliaire', 0, 33 * FP, 31 * FP);
    expect(w.castAt(alch, 'regenerant', a.x, a.y)).toBe(true);
    expect(a.ferveur).toBeGreaterThan(0);
    expect(b.ferveur).toBe(0);
    expect(w.castAt(alch, 'regenerant', 36 * FP, 36 * FP)).toBe(false);
  });

  it('the Scarabée carries four', () => {
    const w = humans();
    const sc = w.spawn('scarabee', 0, 30 * FP, 40 * FP);
    expect(w.room(sc)).toBe(4);
    for (let i = 0; i < 4; i++) w.spawn('auxiliaire', 0, 30 * FP, 41 * FP).inside = sc.id;
    expect(w.load(sc)).toBe(4);
  });

  it("the Bourdon's mine hurts allies too", () => {
    const w = humans();
    const m = w.spawn('minealchimique', 0, 40 * FP, 40 * FP);
    const ally = w.spawn('legionnaire', 0, 41 * FP, 40 * FP);
    const foe = w.spawn('legionnaire', 1, 39 * FP, 40 * FP);
    const other = w.spawn('minealchimique', 0, 40 * FP, 41 * FP);
    w.mineBlast(m);
    expect(ally.hp).toBeLessThan(ally.maxHp);
    expect(other.hp).toBe(other.maxHp); // another mine of its side is spared (it would die without going off)
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(BALANCE.abilities.observation).toMatchObject({ energy: 0, cooldown: 25 });
  });
});
