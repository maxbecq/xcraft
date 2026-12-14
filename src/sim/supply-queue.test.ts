import { describe, expect, it } from 'vitest';
import { DEFS, FACTIONS, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

describe('supply of a queue (Adrien 13/12)', () => {
  it('counts only the unit being made; the next one waits for room, then starts', () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 99999;
    const f = FACTIONS.humains;
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.hq)!;
    const count = () => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === f.worker).length;
    // room for two more workers only
    while (w.supply(0).used < w.supply(0).max - 2) w.spawn(f.worker, 0, home.x, home.y + 6 * 1024);
    const { used, max } = w.supply(0);
    for (let i = 0; i < 5; i++) w.step([{ player: 0, kind: 'train', ids: [home.id], type: f.worker }]);
    expect(home.queue).toHaveLength(5);
    expect(w.supply(0).used).toBe(used + 1); // the first only, not the four behind it
    const before = count();
    for (let i = 0; i < ticks(120); i++) w.step([]);
    // two made, the third waits: the supply full, not over it
    expect(count()).toBe(before + 2);
    expect(home.queue).toHaveLength(3);
    expect(home.stalled).toBe(true);
    expect(w.supply(0).used).toBe(max);
    // a worker lost: the third starts and comes out
    const one = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.worker)!;
    w.remove(one);
    for (let i = 0; i < ticks(60); i++) w.step([]);
    expect(home.queue).toHaveLength(2);
    expect(home.stalled).toBe(true);
    expect(w.supply(0).used).toBe(max);
  });

  it('a waiting one cancelled gives back its price', () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 99999;
    const f = FACTIONS.humains;
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.hq)!;
    while (w.supply(0).used < w.supply(0).max - 2) w.spawn(f.worker, 0, home.x, home.y + 6 * 1024);
    for (let i = 0; i < 3; i++) w.step([{ player: 0, kind: 'train', ids: [home.id], type: f.worker }]);
    for (let i = 0; i < ticks(120); i++) w.step([]);
    expect([home.queue.length, home.stalled]).toEqual([1, true]);
    const m = w.players[0].minerals;
    w.step([{ player: 0, kind: 'cancel', ids: [home.id], slot: 0 }]);
    expect(w.players[0].minerals).toBeGreaterThan(m);
    expect(home.queue).toHaveLength(0);
    w.step([]);
    expect(home.stalled).toBe(false);
    expect(w.supply(0).used).toBe(w.supply(0).max);
  });

  it('a god whose next waits for room is paused: it fights back, is pushed by its own, and summons once there is room (Fable review, 14/12)', () => {
    for (const p of [0, 1]) {
      const w = createMatch(['dieux', 'dieux']);
      w.players[p].minerals = w.players[p].energy = 9000;
      w.spawn('branche', p, 30 * FP, 14 * FP);
      const thor = w.spawn('thor', p, 30 * FP, 30 * FP);
      const need = w.supplyOf(p, 'nain');
      const fill: number[] = [];
      const pad = () => fill.push(w.spawn('nain', p, 60 * FP, 60 * FP).id);
      // room for two Nains: three queued, then the room taken by one more
      while (w.supply(p).used + 2 * need < w.supply(p).max) pad();
      if (w.supply(p).used + 2 * need > w.supply(p).max) throw new Error('supply not a multiple of a Nain');
      for (let i = 0; i < 3; i++) w.step([{ player: p, kind: 'train', ids: [thor.id], type: 'nain' }]);
      expect(thor.queue).toHaveLength(3);
      pad();
      for (let t = 0; t < ticks(2 * (DEFS.nain as UnitDef).buildTime) && thor.queue.length > 2; t++) w.step([]);
      w.step([]);
      expect([thor.queue.length, thor.stalled, thor.paused, w.busy(thor)]).toEqual([2, true, true, false]);
      // « Reprise de la production » without room: still paused
      w.step([{ player: p, kind: 'resume', ids: [thor.id] }]);
      w.step([]);
      expect([thor.paused, w.busy(thor)]).toEqual([true, false]);
      // pushed aside by a Nain of its own on it
      const [x, y] = [thor.x, thor.y];
      w.spawn('nain', p, thor.x + FP / 4, thor.y);
      for (let i = 0; i < 10; i++) w.step([]);
      expect([thor.x, thor.y]).not.toEqual([x, y]);
      expect(thor.paused).toBe(true);
      // fights back
      const foe = w.spawn('legionnaire', 1 - p, thor.x + 3 * FP, thor.y);
      const hp = foe.hp;
      for (let i = 0; i < ticks(3); i++) w.step([]);
      expect(foe.hp).toBeLessThan(hp);
      w.remove(foe);
      // room again: it summons by itself
      for (const id of fill) w.remove(w.entities.get(id)!);
      for (let t = 0; t < ticks(3 * (DEFS.nain as UnitDef).buildTime) && thor.queue.length; t++) w.step([]);
      expect(thor.queue).toHaveLength(0);
      expect(thor.paused).toBe(false);
    }
  });
});
