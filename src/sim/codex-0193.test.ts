import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { commandOk } from './validate';
import type { Command, World } from './world';

/** Codex review of 0.9.193 (29/11/2026): its points 1 to 3 and the weak one on `resume`. */
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

describe('unqueue names the order by its number (Codex 0.9.193, 1)', () => {
  /** An auxiliaire with a trip to 32 under way and 40, 50, 40 queued. */
  const queued = () => {
    const w = createMatch(['humains', 'isdaris']);
    const u = w.spawn('auxiliaire', 0, 30 * FP, 30 * FP);
    const at = (x: number, queue = true): Command => ({ player: 0, kind: 'move', ids: [u.id], x: x * FP, y: 30 * FP, queue });
    w.step([at(32, false)]);
    w.step([at(40)]);
    w.step([at(50)]);
    w.step([at(40)]);
    return { w, u };
  };
  const stops = (w: World, id: number) => {
    const u = w.entities.get(id)!;
    return (u.order ? [u.order, ...u.next] : u.next).map((o) => ('x' in o ? o.x / FP : -1));
  };

  it('gives each order a number of its own, kept as it moves up the list', () => {
    const { w, u } = queued();
    const oids = [u.order!, ...u.next].map((o) => o.oid);
    expect(new Set(oids).size).toBe(4);
    expect(oids).toEqual([1, 2, 3, 4]); // its own count
    w.setOrder(u, null); // the trip to 32 done
    expect(u.order!.oid).toBe(oids[1]);
  });

  it('takes out the one named, the second of twin trips, even after the one under way ended in the delay', () => {
    const { w, u } = queued();
    const c: Command = { player: 0, kind: 'unqueue', ids: [u.id], oid: u.next[2].oid! };
    expect(commandOk(JSON.parse(JSON.stringify(c)))).toBe(true);
    w.setOrder(u, null);
    w.step([c]);
    expect(stops(w, u.id)).toEqual([40, 50]);
  });

  it('does nothing when the order named is done', () => {
    const { w, u } = queued();
    const c: Command = { player: 0, kind: 'unqueue', ids: [u.id], oid: u.order!.oid! };
    w.setOrder(u, null);
    w.step([c]);
    expect(stops(w, u.id)).toEqual([40, 50, 40]);
  });

  it('finds a patrol that turned round meanwhile', () => {
    const w = createMatch(['humains', 'isdaris']);
    const u = w.spawn('auxiliaire', 0, 30 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'patrol', ids: [u.id], x: 31 * FP, y: 30 * FP }]);
    const oid = u.order!.oid!;
    const end = 'x' in u.order! ? u.order.x : 0;
    for (let t = 0; t < ticks(5) && u.order && 'x' in u.order && u.order.x === end; t++) w.step([]);
    expect(u.order && 'x' in u.order && u.order.x).not.toBe(end); // turned round, the same order
    expect(u.order!.oid).toBe(oid);
    w.step([{ player: 0, kind: 'unqueue', ids: [u.id], oid }]);
    expect(u.order).toBeNull();
  });

  it('is named one way only', () => {
    expect(commandOk({ player: 0, kind: 'unqueue', ids: [1], slot: 0, oid: 3 })).toBe(false);
    expect(commandOk({ player: 0, kind: 'unqueue', ids: [1] })).toBe(false);
    expect(commandOk({ player: 0, kind: 'unqueue', ids: [1], slot: -1 })).toBe(true);
    // A number from 1 up only (Codex 29/11).
    for (const oid of [0, -1, 1.5]) expect(commandOk({ player: 0, kind: 'unqueue', ids: [1], oid }), String(oid)).toBe(false);
    expect(commandOk({ player: 0, kind: 'unqueue', ids: [1], oid: 1 })).toBe(true);
  });
});

describe('the Couloir temporel opens only to the Espion named (Codex 0.9.193, 2)', () => {
  const espions = () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].upgrades.couloir = 1;
    const a = Object.assign(w.spawn('espion', 0, 10 * FP, 10 * FP), { mana: 500 * FP });
    const b = Object.assign(w.spawn('espion', 0, 80 * FP, 80 * FP), { mana: 500 * FP });
    const d = Object.assign(w.spawn('espion', 0, 80 * FP, 20 * FP), { mana: 500 * FP });
    const foe = w.spawn('espion', 1, 40 * FP, 40 * FP);
    // A tunnel already open between b and d.
    w.castAt(b, 'couloir', d.x, d.y, d.id);
    return { w, a, b, d, foe };
  };
  const cast = (w: World, id: number, target: number | undefined) => {
    w.step([{ player: 0, kind: 'ability', ids: [id], name: 'couloir', target }]);
    run(w, 0.5);
  };
  const pairs = (w: World) => w.tunnels.map((t) => [t.a, t.b]);

  it('named the caster, an enemy Espion, one dead, or none: nothing opens, nothing spent, the open tunnel kept', () => {
    for (const pick of ['caster', 'foe', 'dead', 'none'] as const) {
      const s = espions();
      const dead = s.w.spawn('espion', 0, 30 * FP, 70 * FP);
      s.w.remove(dead);
      const target = { caster: s.a.id, foe: s.foe.id, dead: dead.id, none: undefined }[pick];
      const [mana, before] = [s.a.mana, pairs(s.w)];
      cast(s.w, s.a.id, target);
      expect(s.w.tunnelOf(s.a), pick).toBeUndefined();
      expect(s.a.mana, pick).toBeGreaterThanOrEqual(mana);
      expect(pairs(s.w), pick).toEqual(before);
    }
  });

  it('named an Espion of ours: it opens to that one, never a neighbour', () => {
    const s = espions();
    // Another of ours right by d: the one named is taken.
    const near = s.w.spawn('espion', 0, s.d.x + FP, s.d.y);
    cast(s.w, s.a.id, s.d.id);
    expect(s.w.tunnelOf(s.a)).toMatchObject({ a: s.a.id, b: s.d.id });
    expect(s.w.tunnelOf(near)).toBeUndefined();
  });

  it('the one named dead before the cast: cancelled, nothing spent, no neighbour taken', () => {
    const s = espions();
    const near = s.w.spawn('espion', 0, s.d.x + 2 * FP, s.d.y);
    // The order given, its target killed in the same tick, before the cast.
    const mana = s.a.mana;
    s.w.apply({ player: 0, kind: 'ability', ids: [s.a.id], name: 'couloir', target: s.d.id });
    expect(s.a.order?.kind).toBe('cast');
    s.d.hp = 0;
    s.w.remove(s.d);
    run(s.w, 0.5);
    expect(s.w.tunnelOf(s.a)).toBeUndefined();
    expect(s.w.tunnelOf(near)).toBeUndefined();
    expect(s.a.mana).toBeGreaterThanOrEqual(mana);
  });
});

describe('a paused god and what holds it (Codex 0.9.193, 3 and weak 1)', () => {
  const pausedThor = () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].minerals = 5000;
    w.spawn('branche', 0, 30 * FP, 14 * FP);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
    return { w, thor };
  };

  it('does not take its summoning up again before an enemy defence in sight', () => {
    const { w, thor } = pausedThor();
    const tour = w.spawn('tour', 1, 40 * FP, 30 * FP);
    tour.buildLeft = 0;
    expect(w.weapon(tour)).toBeTruthy();
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 33 * FP, y: 30 * FP }]);
    expect(thor.paused).toBe(true);
    for (let t = 0; t < ticks(6) && thor.order?.kind === 'move'; t++) w.step([]);
    run(w, 1);
    expect(w.sees(0, tour)).toBe(true);
    expect(thor.paused).toBe(true);
    w.remove(tour);
    run(w, 1);
    for (let t = 0; t < ticks(10) && thor.order; t++) w.step([]);
    run(w, 0.2);
    expect(thor.paused).toBe(false);
  });

  it('a defence that cannot shoot (frozen, or a Z one off its creep) does not hold it', () => {
    for (const how of ['frozen', 'offcreep'] as const) {
      const w = createMatch(['dieux', 'z']);
      w.players[0].minerals = 5000;
      w.spawn('branche', 0, 30 * FP, 14 * FP);
      const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
      w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
      const tour = how === 'frozen' ? w.spawn('tour', 1, 38 * FP, 30 * FP) : w.spawn('tourelle', 1, 38 * FP, 30 * FP);
      tour.buildLeft = 0;
      if (how === 'offcreep') {
        tour.kit = (DEFS.tourelle as BuildingDef).weapons![0];
        expect(w.weapon(tour)).toBeTruthy(); // armed, but off its creep
      }
      w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 32 * FP, y: 30 * FP }]);
      for (let t = 0; t < ticks(6) && thor.order; t++) {
        if (how === 'frozen') tour.frozen = ticks(30);
        w.step([]);
      }
      if (how === 'frozen') tour.frozen = ticks(30);
      w.step([]);
      expect(w.firing(tour), how).toBeUndefined();
      expect(thor.paused, how).toBe(false);
    }
  });

  it('a Fortin whose garrison shoots holds it (Codex 29/11)', () => {
    const { w, thor } = pausedThor();
    const fortin = w.spawn('fortin', 1, 40 * FP, 30 * FP);
    fortin.buildLeft = 0;
    const soldier = w.spawn('auxiliaire', 1, 40 * FP, 34 * FP);
    soldier.inside = fortin.id;
    expect(w.garrisonShoots(fortin)).toBe(true);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 33 * FP, y: 30 * FP }]);
    for (let t = 0; t < ticks(6) && thor.order?.kind === 'move'; t++) w.step([]);
    run(w, 1);
    expect(w.sees(0, fortin)).toBe(true);
    expect(thor.paused).toBe(true);
    // Emptied, it shoots no more.
    w.remove(soldier);
    expect(w.garrisonShoots(fortin)).toBe(false);
  });

  it('« Reprise » in the tick its last summons is cancelled leaves its moves alone', () => {
    const { w, thor } = pausedThor();
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 40 * FP, y: 30 * FP }]);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 40 * FP, y: 40 * FP, queue: true }]);
    expect(thor.paused).toBe(true);
    w.step([
      { player: 0, kind: 'cancel', ids: [thor.id] },
      { player: 0, kind: 'resume', ids: [thor.id] },
    ]);
    expect(thor.queue).toEqual([]);
    expect(thor.paused).toBe(false);
    expect(thor.order?.kind).toBe('move');
    expect(thor.next).toHaveLength(1);
  });
});
