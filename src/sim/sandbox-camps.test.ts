import { describe, expect, it } from 'vitest';
import { analyzeReplay } from '../analysis/analyze';
import { DEFS, FACTIONS, MYTHS, type UnitDef } from '../data';
import { Recorder } from '../game/recap-data';
import { parseReplay, type Replay } from '../game/replay';
import { fingerprint } from './fingerprint';
import { FP, ticks } from './fixed';
import { Scenario } from './scenario';
import { createMatch, sandboxSides } from './setup';
import type { Action, Trigger, When } from './triggers';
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

  it('the camp not played charges no ultimate and gets its god back on its return only', () => {
    const w = createMatch(['dieux', 'humains']);
    sandboxSides(w);
    w.step([camp(0)]);
    w.spawn('primordial', 0, 30, 30);
    for (const god of Object.values(MYTHS)[0].gods) w.spawn(god, 0, 30 * FP, 26 * FP);
    w.respawns.push({ owner: 0, type: 'gaia', at: w.tick + 5 });
    const had = of(w, 0, 'gaia').length;
    for (let i = 0; i < 20; i++) w.step([]);
    expect(of(w, 0, 'gaia')).toHaveLength(had);
    expect(w.players[0].ultimates).toBeUndefined();
    w.step([camp(1)]);
    w.step([]);
    expect(of(w, 0, 'gaia')).toHaveLength(had + 1);
    expect(w.players[0].ultimates).toBeDefined();
  });

  it('a god killed while his camp is not played is back on its return, not before', () => {
    const w = createMatch(['dieux', 'humains']);
    sandboxSides(w);
    const [gaia] = of(w, 0, 'gaia');
    const osiris = w.spawn('osiris', 0, gaia.x, gaia.y + 6 * FP);
    w.step([camp(0)]);
    gaia.hp = osiris.hp = 0;
    const respawn = ticks((DEFS.gaia as UnitDef).respawn!);
    for (let i = 0; i < respawn + 20; i++) w.step([]);
    expect([of(w, 0, 'gaia'), of(w, 0, 'osiris')]).toEqual([[], []]);
    w.step([camp(1)]);
    w.step([]);
    expect(of(w, 0, 'gaia')).toHaveLength(1);
    expect(of(w, 0, 'osiris')).toEqual([osiris]);
    // The camp back before her time is up: she waits for it, as in a match.
    of(w, 0, 'gaia')[0].hp = 0;
    w.step([camp(0)]);
    w.step([camp(1)]);
    for (let i = 0; i < respawn - 20; i++) w.step([]);
    expect(of(w, 0, 'gaia')).toHaveLength(0);
    for (let i = 0; i < 40; i++) w.step([]);
    expect(of(w, 0, 'gaia')).toHaveLength(1);
  });

  it('a god placed alone as an enemy (« Aucun ») is gone for good: no camp to come back to', () => {
    const w = createMatch(['humains']);
    sandboxSides(w);
    for (const type of ['gaia', 'osiris']) w.step([{ player: 0, kind: 'dummy', ids: [], type, x: 20 * FP, y: 20 * FP }]);
    const gods = ['gaia', 'osiris'].flatMap((type) => of(w, 1, type));
    expect(gods).toHaveLength(2);
    for (const g of gods) g.hp = 0;
    w.step([]);
    expect(w.respawns).toEqual([]);
  });

  it('no change of camp with enemies placed alone (« Aucun »): the player is never frozen', () => {
    const w = createMatch(['humains']);
    sandboxSides(w);
    w.step([{ player: 0, kind: 'dummy', ids: [], type: 'legionnaire', x: 20 * FP, y: 20 * FP }]);
    w.step([camp(0)]);
    expect([!!w.players[0].inert, !!w.players[1].inert]).toEqual([false, true]);
  });

  it("a map's triggers see both camps, whichever is played, and never end the match", () => {
    const w = start();
    const trigger = (id: string, when: When, then: Action): Trigger => ({ id, folder: '', enabled: true, once: true, when, do: [then] });
    const lost = { message: 'perdu', to: 'all' as const };
    w.scenario = new Scenario({ regions: [], vars: [], triggers: [trigger('a', { check: 'alive(1) == 0 or alive(2) == 0' }, lost), trigger('b', { time: 1 }, { victory: 1 }), trigger('c', { time: 1 }, { defeat: 0 }), trigger('d', { check: 'units(1) > 0 and units(2) > 0' }, { message: 'deux camps', to: 'all' })] });
    w.step([camp(0)]);
    const said = w.events.map((e) => e.text);
    for (let i = 0; i < ticks(3); i++) w.step([]), said.push(...w.events.map((e) => e.text));
    expect(said).not.toContain('perdu');
    expect(said).toContain('deux camps');
    expect(w.winner).toBeNull();
    expect(w.players.some((p) => p.resigned)).toBe(false);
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
