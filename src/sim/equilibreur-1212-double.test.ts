import { describe, expect, it } from 'vitest';
import { createMap } from '../map';
import { FP, ticks } from './fixed';
import { World, type Entity } from './world';

// The balance designer's answer of 11/12 (Q2 B): a Double énergétique has none of its original's passives.
const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;
const run = (w: World, s: number) => {
  for (let i = 0; i < s * 20; i++) w.step([]);
};

/** A Double of a fresh `type` of player 0's, its original and the Druide taken away. */
const double = (type: string): { w: World; copy: Entity } => {
  const w = new World(createMap());
  const d = w.spawn('druide', 0, ...at(40, 60));
  const t = w.spawn(type, 0, ...at(41, 60));
  w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: t.x, y: t.y }]);
  const copy = [...w.entities.values()].find((e) => e.type === type && e.id !== t.id)!;
  expect(copy.illusion).toBe(true);
  w.remove(t);
  w.remove(d);
  return { w, copy };
};

describe('Double énergétique: no passive (équilibreur 11/12, Q2 B)', () => {
  it("an Assassin's double takes whole blows (no Danse du soldat) and is not cloaked", () => {
    const { w, copy } = double('assassin');
    const real = w.spawn('assassin', 0, ...at(45, 60));
    expect(w.hidden(real)).toBe(true);
    expect(w.hidden(copy)).toBe(false);
    const foe = w.spawn('legionnaire', 1, ...at(43, 60));
    for (const t of [copy, real]) [t.shield, t.hp] = [0, t.maxHp];
    w.hit(foe, copy, { damage: 30, range: 1, cooldown: 0 });
    w.hit(foe, real, { damage: 30, range: 1, cooldown: 0 });
    expect(copy.maxHp - copy.hp).toBeGreaterThan(real.maxHp - real.hp);
  });

  it("a Drone protecteur's double guards nobody", () => {
    const { w, copy } = double('droneprotecteur');
    const ally = w.spawn('archer', 0, copy.x + FP, copy.y);
    expect(w.guarded(ally)).toBe(false);
    w.spawn('droneprotecteur', 0, copy.x, copy.y + FP);
    w.unlist();
    expect(w.guarded(ally)).toBe(true);
  });

  it("an Orbe plasma's double detects nothing", () => {
    const { w, copy } = double('orbemob');
    const sneak = w.spawn('assassin', 1, copy.x + 2 * FP, copy.y);
    run(w, 1);
    expect(w.sees(0, sneak)).toBe(false);
    w.spawn('orbemob', 0, copy.x, copy.y + FP);
    run(w, 1);
    expect(w.sees(0, sneak)).toBe(true);
  });

  it('mends neither its hit points nor its shield', () => {
    const { w, copy } = double('archer');
    copy.lastHit = -1e9;
    [copy.hp, copy.shield] = [copy.maxHp - 20, 0];
    run(w, 15);
    expect(copy.hp).toBe(copy.maxHp - 20);
    expect(copy.shield).toBe(0);
  });

  it("a Voyageur's double recharges no shield", () => {
    const { w, copy } = double('voyageur');
    const ally = w.spawn('archer', 0, copy.x + FP, copy.y);
    ally.shield = 0;
    for (let i = 0; i < ticks(3); i++) {
      ally.lastHit = w.tick; // its own recharge held back
      w.step([]);
    }
    expect(ally.shield).toBe(0);
  });

  it("an Observateur's double is no way out for a Couloir temporel", () => {
    const { w, copy } = double('espion');
    const caster = w.spawn('espion', 0, ...at(30, 60));
    expect(w.couloirEnd(caster, copy.id)).toBeUndefined();
    const real = w.spawn('espion', 0, ...at(50, 60));
    expect(w.couloirEnd(caster, real.id)).toBe(real);
  });
});
