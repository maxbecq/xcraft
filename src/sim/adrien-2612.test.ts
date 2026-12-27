import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, DEFS, type UnitDef } from '../data';
import { createMap } from '../map';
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
