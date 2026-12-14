import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../data';
import { ticks } from './fixed';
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
});
