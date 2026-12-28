import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, FACTIONS, MODULES, placedInert } from '../data';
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
    // Those set on one another part first, the more so as Jörmungand's avatar goes, 30 s in (Adrien 26/12).
    for (let i = 0; i < ticks(40); i++) w.step([]);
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

  it('the options still work once some are placed; off the map, an unknown type or no room: nothing wrong', () => {
    const w = createMatch(['humains']);
    const before = w.entities.size;
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    w.step([dummy('caserne', -5 * FP, 0), dummy('caserne', hq.tx * FP, hq.ty * FP), dummy('modtotem', 0, 0), dummy('toString', 0, 0), dummy('melee', 0, 0)]);
    expect(w.players.length).toBe(1);
    expect(w.entities.size).toBe(before);
    const e = put(w, 'archer', -5 * FP, 1e9);
    expect(w.grid.open(Math.floor(e.x / FP), Math.floor(e.y / FP))).toBe(true);
    w.step([turn('reveal'), { player: 0, kind: 'resign', ids: [] }]);
    expect(w.players[0].reveal).toBe(true);
    expect(w.players[0].resigned).toBeFalsy();
  });

  it('every kind of building, of every camp, with no power nor creep: none shoots nor makes anything; it falls to blows', () => {
    const types = Object.keys(DEFS).filter((t) => DEFS[t].kind === 'building' && placedInert(t));
    expect(types).toEqual(expect.arrayContaining(['tour', 'orbe', 'pylonesanglant', 'tourelle', 'protecteur', 'conseil', 'mine']));
    expect(types).not.toContain('modtotem');
    for (const type of types) {
      const w = createMatch(['humains']);
      const d = DEFS[type] as BuildingDef;
      const well = [...w.entities.values()].find((e) => e.type === 'puits')!;
      let [tx, ty] = [well.tx, well.ty];
      if (!d.energyRate) {
        const [x, y] = at(w).map((v) => Math.floor(v / FP));
        [tx, ty] = [-1, -1];
        for (let r = 0; r < 20 && tx < 0; r++) for (let dy = -r; dy <= r && tx < 0; dy++) for (let dx = -r; dx <= r && tx < 0; dx++) if (w.canPlace(type, x + dx, y + dy)) [tx, ty] = [x + dx, y + dy];
      }
      const foe = put(w, type, tx * FP, ty * FP);
      expect([foe.type, foe.owner, foe.tx, foe.ty, foe.buildLeft], type).toEqual([type, 1, tx, ty, 0]);
      expect(w.canPlace(type, tx, ty)).toBe(false);
      const mine = w.spawn('legionnaire', 0, foe.x + (d.size / 2 + 1) * FP, foe.y);
      mine.hp = mine.maxHp = 1e6;
      const energy = w.players[1].energy;
      w.step([{ player: 0, kind: 'attack', ids: [mine.id], x: foe.x, y: foe.y, target: foe.id }]);
      for (let i = 0; i < ticks(20); i++) {
        w.step([]);
        expect(w.shots.every((s) => s.id !== foe.id), type).toBe(true);
      }
      expect(foe.hp + foe.shield, type).toBeLessThan(foe.maxHp + foe.maxShield);
      expect([mine.hp, foe.queue.length, w.players[1].energy], type).toEqual([1e6, 0, energy]);
      foe.hp = 1;
      foe.shield = 0;
      for (let i = 0; i < ticks(10); i++) w.step([]);
      expect(w.entities.has(foe.id), type).toBe(false);
      expect(w.canPlace(type, tx, ty), type).toBe(true);
      expect(w.winner).toBeNull();
    }
  });

  it('an inert Trône is refused over a module left by ours, which only ours takes back (backlog 712)', () => {
    const w = createMatch(['isdaris']);
    const [x, y] = at(w).map((v) => Math.floor(v / FP));
    const [, type, [dx, dy]] = MODULES.trone[0];
    let [tx, ty] = [-1, -1];
    for (let r = 0; r < 20 && tx < 0; r++) for (let j = -r; j <= r && tx < 0; j++) for (let i = -r; i <= r && tx < 0; i++) if (w.canPlace('trone', x + i, y + j)) [tx, ty] = [x + i, y + j];
    expect(tx).toBeGreaterThan(0);
    const left = w.spawn(type, 0, (tx + dx) * FP, (ty + dy) * FP);
    left.host = 1e6; // its Trône gone
    expect(w.unplugged(left)).toBe(true);
    expect(w.hooksAt('trone', tx, ty, left.tx, left.ty, 0)).toBe(true);
    w.step([dummy('trone', tx * FP, ty * FP)]);
    expect([...w.entities.values()].some((e) => e.type === 'trone')).toBe(false);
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
      w.step([dummy('thor', x, y), dummy('archer', x, y), dummy('tour', x + 4 * FP, y)]);
      for (let i = 0; i < ticks(20); i++) w.step([]);
      return fingerprint(w);
    };
    expect(play()).toBe(play());
  });
});
