import { describe, expect, it } from 'vitest';
import { DEFS, FACTIONS } from '../data';
import { fingerprint } from './fingerprint';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { Command, SandboxTool } from './world';

const turn = (tool: SandboxTool, on = true): Command => ({ player: 0, kind: 'sandbox', ids: [], tool, on });

describe('bac à sable', () => {
  it('a match with one player runs five minutes without ending, a normal match: fog, costs and times as usual', () => {
    const w = createMatch(['humains']);
    const p = w.players[0];
    expect(p.unlimited || p.instant || p.reveal).toBeFalsy();
    for (let i = 0; i < ticks(300); i++) w.step([]);
    expect(w.players.length).toBe(1);
    expect(w.winner).toBeNull();
    expect(p.minerals).toBeLessThan(99999);
  });

  it('its options, turned on and off: unlimited resources, instant production, the whole map', () => {
    const w = createMatch(['isdaris']);
    const f = FACTIONS.isdaris;
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.hq)!;
    w.step([turn('unlimited'), turn('instant'), turn('reveal')]);
    const p = w.players[0];
    expect(p.minerals).toBe(99999);
    expect(p.instant && p.reveal).toBe(true);
    const count = () => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === f.worker).length;
    const workers = count();
    w.step([{ player: 0, kind: 'train', ids: [hq.id], type: f.worker }]);
    w.step([]);
    w.step([]);
    expect(count()).toBe(workers + 1);
    expect(p.minerals).toBe(99999); // topped up again
    w.step([turn('unlimited', false), turn('instant', false), turn('reveal', false)]);
    expect(p.unlimited || p.instant || p.reveal).toBe(false);
  });

  it('the options do nothing in a match with two players', () => {
    const w = createMatch(['humains', 'z']);
    const before = w.players[0].minerals;
    w.step([turn('unlimited'), turn('instant')]);
    expect(w.players[0].minerals).toBe(before);
    expect(w.players[0].instant).toBeFalsy();
  });
});

describe('bac à sable: inert enemy units', () => {
  const at = (w: ReturnType<typeof createMatch>): [number, number] => {
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS[w.players[0].faction].hq)!;
    return [hq.x + (hq.x < (w.map.width * FP) / 2 ? 9 : -9) * FP, hq.y];
  };
  const dummy = (type: string, x: number, y: number): Command => ({ player: 0, kind: 'dummy', ids: [], type, x, y });
  /** The inert unit placed there. */
  const put = (w: ReturnType<typeof createMatch>, type: string, x: number, y: number) => {
    w.step([dummy(type, x, y)]);
    return [...w.entities.values()].at(-1)!;
  };

  it('every kind of unit, of every camp, beside our soldiers: none moves, fights, casts nor makes anything', () => {
    const w = createMatch(['humains']);
    const [x, y] = at(w);
    const types = Object.keys(DEFS).filter((t) => DEFS[t].kind === 'unit' && (DEFS[t] as { speed: number }).speed > 0);
    const them = types.map((t) => put(w, t, x, y));
    expect(them.map((e) => e.type)).toEqual(types);
    expect(them.every((e) => w.hostile(0, e.owner))).toBe(true);
    for (let i = 0; i < ticks(30); i++) w.step([]); // those set on one another part first
    const mine = ['legionnaire', 'auxiliaire', 'bourdon'].map((t) => {
      const e = w.spawn(t, 0, x, y);
      e.hp = e.maxHp = 1e6;
      e.def = { ...e.def, attack: undefined } as typeof e.def; // a target only
      return e;
    });
    const was = them.map((e) => [e.x, e.y, e.hp, e.shield]);
    const count = w.entities.size;
    for (let i = 0; i < ticks(30); i++) {
      w.step([]);
      expect(w.casts).toEqual([]);
      expect(w.shots).toEqual([]);
    }
    expect(them.map((e) => [e.x, e.y, e.hp, e.shield])).toEqual(was);
    expect(mine.every((e) => e.hp === 1e6)).toBe(true);
    expect(w.entities.size).toBe(count);
  });

  it('attacked: it takes the blows, stays where it is, never answers, and dies for good (Osiris, Gaïa too)', () => {
    for (const type of ['legionnaire', 'archer', 'osiris', 'gaia']) {
      const w = createMatch(['humains']);
      const [x, y] = at(w);
      const foe = put(w, type, x, y);
      const [fx, fy] = [foe.x, foe.y];
      foe.hp = Math.min(foe.hp, 200);
      const mine = [0, 1, 2, 3].map((i) => w.spawn('legionnaire', 0, x - 2 * FP, y + (i - 2) * FP));
      const before = foe.hp + foe.shield;
      w.step([{ player: 0, kind: 'attack', ids: mine.map((e) => e.id), x: foe.x, y: foe.y, target: foe.id }]);
      let hurt = false;
      for (let i = 0; i < ticks(90) && w.entities.has(foe.id); i++) {
        w.step([]);
        hurt ||= foe.hp + foe.shield < before;
        expect([foe.x, foe.y, foe.order]).toEqual([fx, fy, null]);
      }
      expect(hurt).toBe(true);
      expect(w.entities.has(foe.id)).toBe(false);
      expect(mine.every((e) => e.hp === e.maxHp)).toBe(true);
      for (let i = 0; i < ticks(200); i++) w.step([]);
      expect([...w.entities.values()].some((e) => e.owner === 1)).toBe(false);
      expect(w.winner).toBeNull();
    }
  });

  it('it takes effects: poison wears it down', () => {
    const w = createMatch(['dieux']);
    const foe = put(w, 'legionnaire', ...at(w));
    foe.poison = ticks(5);
    for (let i = 0; i < ticks(5); i++) w.step([]);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it('nothing set on the ground (a mine would go off): refused, as the menu lists none', () => {
    const w = createMatch(['humains']);
    const [x, y] = at(w);
    const n = w.entities.size;
    const still = Object.keys(DEFS).filter((t) => DEFS[t].kind === 'unit' && !(DEFS[t] as { speed: number }).speed);
    expect(still).toContain('minealchimique');
    for (const t of still) w.step([dummy(t, x, y)]);
    expect(w.entities.size).toBe(n);
  });

  it('taken over, it obeys; given back, it is inert again', () => {
    const w = createMatch(['z']);
    const [x, y] = at(w);
    const foe = put(w, 'scarabee', x, y);
    w.turn(foe, 0);
    w.step([{ player: 0, kind: 'move', ids: [foe.id], x: x, y: y + 4 * FP }]);
    for (let i = 0; i < ticks(2); i++) w.step([]);
    expect(foe.y).not.toBe(y);
    w.turn(foe, 1);
    const [fx, fy] = [foe.x, foe.y];
    for (let i = 0; i < ticks(5); i++) w.step([]);
    expect([foe.x, foe.y]).toEqual([fx, fy]);
  });

  it('the options still work once some are placed; off the map, an unknown type or a building: nothing wrong', () => {
    const w = createMatch(['humains']);
    const before = w.entities.size;
    w.step([dummy('caserne', 0, 0), dummy('toString', 0, 0), dummy('melee', 0, 0)]);
    expect(w.players.length).toBe(1);
    expect(w.entities.size).toBe(before);
    const e = put(w, 'archer', -5 * FP, 1e9);
    expect(w.grid.open(Math.floor(e.x / FP), Math.floor(e.y / FP))).toBe(true);
    w.step([turn('reveal'), { player: 0, kind: 'resign', ids: [] }]);
    expect(w.players[0].reveal).toBe(true);
    expect(w.players[0].resigned).toBeFalsy();
  });

  it('never in a match with two players', () => {
    const w = createMatch(['humains', 'z']);
    const before = w.entities.size;
    w.step([dummy('archer', 20 * FP, 20 * FP)]);
    expect(w.entities.size).toBe(before);
  });

  it('played again from its orders, the same match', () => {
    const play = () => {
      const w = createMatch(['humains']);
      const [x, y] = at(w);
      w.step([dummy('thor', x, y), dummy('archer', x, y)]);
      for (let i = 0; i < ticks(20); i++) w.step([]);
      return fingerprint(w);
    };
    expect(play()).toBe(play());
  });
});
