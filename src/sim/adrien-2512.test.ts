import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { DEFS, spell, type UnitDef } from '../data';
import { createMap } from '../map';
import { clsOf } from './combat';
import { FP, ticks, toFp } from './fixed';
import { flies, type Entity, World } from './world';

/** Adrien's rules of 25/12 (backlog 631). */
const world = () => new World(createMap());
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < ticks(seconds); i++) {
    w.step([]);
    each?.();
  }
};
/** Neither moves, shoots nor falls. */
const dummy = (w: World, type: string, owner: number, x: number, y: number): Entity => Object.assign(w.spawn(type, owner, x, y), { hp: 1e6, maxHp: 1e6, held: 1e6 });
const attack = (e: Entity, x: number, y: number, target?: Entity) => ({ player: e.owner, kind: 'attack' as const, ids: [e.id], x, y, target: target?.id });

describe('Foudre puissante', () => {
  it.each([1, 2, 3])('at level %i hurts one foe and holds those of class I, IL, M and MM in its zone', (lvl) => {
    const w = world();
    const odin = Object.assign(w.spawn('odin', 0, 30 * FP, 30 * FP), { lvl, mana: 1 << 30 });
    const r = [1.5, 2, 2.5][lvl - 1];
    expect(spell('foudre', lvl).radius).toBe(r);
    const [x, y] = [33 * FP, 30 * FP];
    const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, x + toFp(dx), y + toFp(dy)), { hp: 5000, maxHp: 5000 });
    const hit = at('legionnaire', 1, 0, 0);
    const near = [at('phalangiste', 1, r - 0.1, 0), at('bourdon', 1, 0, r - 0.1), at('scarabee', 1, 0, 0.1 - r)];
    const out = at('legionnaire', 1, r + 0.2, 0);
    const mine = at('nain', 0, 0.1 - r, 0);
    const god = at('gaia', 1, 0.5, 0.5);
    const hp = new Map(near.concat(out, mine, god).map((e) => [e, e.hp + e.shield]));
    expect(w.castAt(odin, 'foudre', x, y)).toBe(true);
    expect(hit.hp).toBeLessThan(5000);
    for (const e of [hit, ...near]) expect(e.held, e.type).toBe(ticks(spell('foudre', lvl).duration));
    for (const e of [out, mine, god]) expect(e.held, e.type).toBe(0);
    for (const [e, was] of hp) expect(e.hp + e.shield, e.type).toBe(was);
  });
});
