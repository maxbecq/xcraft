import { describe, expect, it } from 'vitest';
import { analyzeReplay } from '../analysis/analyze';
import { FACTIONS } from '../data';
import { Recorder } from '../game/recap-data';
import { parseReplay, type Replay } from '../game/replay';
import { fingerprint } from './fingerprint';
import { FP, ticks } from './fixed';
import { createMatch, sandboxSides } from './setup';
import { commandOk } from './validate';
import type { Command, World } from './world';

// Adrien 26/12: « Bac à sable : faire une base et des unités de départ pour les ennemis », and a button to pass from one to the other.
const start = (): World => {
  const w = createMatch(['humains', 'z']);
  sandboxSides(w);
  return w;
};
const camp = (player: number): Command => ({ player, kind: 'camp', ids: [] });
const of = (w: World, owner: number, type: string) => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type);

describe('bac à sable: an enemy base, and passing from one camp to the other', () => {
  it('the enemies have their headquarters and workers, which do nothing; the match never ends', () => {
    const w = start();
    expect(of(w, 1, FACTIONS.z.hq)).toHaveLength(1);
    const drones = of(w, 1, FACTIONS.z.worker);
    expect(drones.length).toBeGreaterThan(0);
    const was = drones.map((e) => [e.x, e.y]);
    w.step([{ player: 1, kind: 'move', ids: drones.map((e) => e.id), x: 30 * FP, y: 30 * FP }]); // not played: no order of its own
    for (let i = 0; i < ticks(30); i++) w.step([]);
    expect(drones.map((e) => [e.x, e.y])).toEqual(was);
    expect(w.players[1].minerals).toBe(200);
    expect(w.winner).toBeNull();
  });

  it('passed to, the other camp plays; the first one stops where it is and takes its orders up again on the way back', () => {
    const w = start();
    w.step([{ player: 0, kind: 'sandbox', ids: [], tool: 'unlimited', on: true }]);
    const [mine] = of(w, 0, FACTIONS.humains.worker);
    const [drone] = of(w, 1, FACTIONS.z.worker);
    const to = { x: mine.x + (mine.x < (w.map.width * FP) / 2 ? 6 : -6) * FP, y: mine.y };
    w.step([{ player: 0, kind: 'move', ids: [mine.id], ...to }]);
    for (let i = 0; i < 5; i++) w.step([]);
    w.step([camp(0)]);
    expect([!!w.players[0].inert, !!w.players[1].inert]).toEqual([true, false]);
    expect([!!w.players[0].unlimited, !!w.players[1].unlimited]).toEqual([false, true]);
    const stopped = [mine.x, mine.y];
    const at = [drone.x, drone.y];
    w.step([{ player: 1, kind: 'move', ids: [drone.id], x: drone.x + 3 * FP, y: drone.y }, camp(0)]); // the camp left gives none
    for (let i = 0; i < ticks(5); i++) w.step([]);
    expect([mine.x, mine.y]).toEqual(stopped);
    expect([drone.x, drone.y]).not.toEqual(at);
    expect(w.players[1].inert).toBeFalsy();
    w.step([camp(1)]);
    for (let i = 0; i < ticks(10); i++) w.step([]);
    expect(Math.hypot(mine.x - to.x, mine.y - to.y)).toBeLessThan(FP);
    expect(w.winner).toBeNull();
  });

  it('what is placed goes to the camp not played', () => {
    const w = start();
    const [hq] = of(w, 1, FACTIONS.z.hq);
    w.step([camp(0)]);
    w.step([{ player: 1, kind: 'dummy', ids: [], type: 'legionnaire', x: hq.x, y: hq.y + 8 * FP }]);
    expect(of(w, 0, 'legionnaire')).toHaveLength(1);
    expect(w.players).toHaveLength(2);
  });

  it('never in a real match nor online', () => {
    const w = createMatch(['humains', 'z']);
    w.step([camp(0)]);
    expect(w.players.some((p) => p.inert)).toBe(false);
    expect(commandOk(camp(0))).toBe(false);
    const alone = createMatch(['humains']);
    sandboxSides(alone);
    alone.step([camp(0)]);
    expect(alone.players[0].inert).toBeFalsy();
  });

  it('its replay plays back the same, and its analysis counts both camps', () => {
    const w = start();
    const rec = new Recorder(w);
    const orders = new Map<number, Command[]>([[3, [camp(0)]], [40, [{ player: 1, kind: 'train', ids: of(w, 1, FACTIONS.z.hq).map((e) => e.id), type: FACTIONS.z.worker }]], [90, [camp(1)]]]);
    const run = (world: World, seen?: Recorder) => {
      while (world.tick < 200) {
        const cmds = orders.get(world.tick) ?? [];
        world.step(cmds);
        seen?.observe(cmds);
      }
      return fingerprint(world);
    };
    const print = run(w, rec);
    expect(run(start())).toBe(print);
    expect(rec.timeline.at(-1)!.players).toHaveLength(2);
    const r = { v: 1, factions: ['humains', 'z'], handicap: [100, 100], biome: 'desert', ticks: [...orders], endTick: 200, sandbox: true };
    const read = parseReplay(JSON.stringify(r));
    expect(typeof read).toBe('object');
    expect(() => analyzeReplay(read as Replay)).not.toThrow();
    expect(typeof parseReplay(JSON.stringify({ ...r, sandbox: undefined }))).toBe('string'); // its orders are no real match's
    expect(typeof parseReplay(JSON.stringify({ ...r, sandbox: 1 }))).toBe('string');
  });
});
