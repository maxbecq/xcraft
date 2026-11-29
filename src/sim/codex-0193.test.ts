import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { commandOk } from './validate';
import { orderAim } from './orderkey';
import type { Command, World } from './world';

/** Codex review of 0.9.193 (29/11/2026): its points 1 to 3 and the weak one on `resume`. */
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

describe('unqueue names the order, not its place in the list (Codex 0.9.193, 1)', () => {
  /** A marine with a move to A under way and B, C queued. */
  const queued = () => {
    const w = createMatch(['humains', 'isdaris']);
    const u = w.spawn('auxiliaire', 0, 30 * FP, 30 * FP);
    const at = (x: number): Command => ({ player: 0, kind: 'move', ids: [u.id], x: x * FP, y: 30 * FP, queue: true });
    w.step([at(32)]);
    w.step([at(40)]);
    w.step([at(50)]);
    return { w, u };
  };
  const stops = (w: World, id: number) => {
    const u = w.entities.get(id)!;
    return (u.order ? [u.order, ...u.next] : u.next).map((o) => ('x' in o ? o.x / FP : -1));
  };

  it('takes out the order aimed at even when the one under way ended in the lockstep delay', () => {
    const { w, u } = queued();
    expect(stops(w, u.id)).toEqual([32, 40, 50]);
    // Aimed at the trip to 40 (second in the list); the trip to 32 ends before the command is carried out.
    const aim = orderAim(u.next[0]);
    const c: Command = { player: 0, kind: 'unqueue', ids: [u.id], ...aim };
    expect(commandOk(JSON.parse(JSON.stringify(c)))).toBe(true);
    w.setOrder(u, null);
    expect(stops(w, u.id)).toEqual([40, 50]);
    w.step([c]);
    expect(stops(w, u.id)).toEqual([50]);
  });

  it('drops the command when the order aimed at is done', () => {
    const { w, u } = queued();
    const c: Command = { player: 0, kind: 'unqueue', ids: [u.id], ...orderAim(u.order!) };
    w.setOrder(u, null); // the trip to 32 done
    w.step([c]);
    expect(stops(w, u.id)).toEqual([40, 50]);
  });

  it('finds an order to a thing by its target, wherever it went', () => {
    const w = createMatch(['humains', 'isdaris']);
    const u = w.spawn('auxiliaire', 0, 30 * FP, 30 * FP);
    const foe = w.spawn('legionnaire', 1, 36 * FP, 33 * FP); // seen: an attack on it, not a move to its place
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 32 * FP, y: 30 * FP }]);
    w.step([{ player: 0, kind: 'attack', ids: [u.id], x: foe.x, y: foe.y, target: foe.id, queue: true }]);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 50 * FP, y: 30 * FP, queue: true }]);
    const kinds = () => [u.order, ...u.next].map((o) => o?.kind);
    const before = kinds();
    expect(before).toContain('attack');
    foe.x += 2 * FP; // it moved meanwhile
    w.step([{ player: 0, kind: 'unqueue', ids: [u.id], target: foe.id }]);
    expect(kinds().length).toBe(before.length - 1);
    expect([u.order, ...u.next].some((o) => o && 'target' in o && o.target === foe.id)).toBe(false);
  });
});

describe('the Couloir temporel opens only to the Espion aimed at (Codex 0.9.193, 2)', () => {
  const espions = () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].upgrades.couloir = 1;
    const a = Object.assign(w.spawn('espion', 0, 10 * FP, 10 * FP), { mana: 500 * FP });
    const b = Object.assign(w.spawn('espion', 0, 80 * FP, 80 * FP), { mana: 500 * FP });
    const d = Object.assign(w.spawn('espion', 0, 80 * FP, 20 * FP), { mana: 500 * FP });
    const foe = w.spawn('espion', 1, 40 * FP, 40 * FP);
    // A tunnel already open between b and d.
    w.castAt(b, 'couloir', d.x, d.y);
    return { w, a, b, d, foe };
  };
  const cast = (w: World, id: number, x: number, y: number) => {
    w.step([{ player: 0, kind: 'ability', ids: [id], name: 'couloir', x, y }]);
    run(w, 0.5);
  };

  for (const [what, spot] of [
    ['the caster itself', (s: ReturnType<typeof espions>) => [s.a.x, s.a.y]],
    ['an enemy Espion', (s: ReturnType<typeof espions>) => [s.foe.x, s.foe.y]],
    ['where an Espion of ours died', () => [30 * FP, 70 * FP]],
  ] as const)
    it(`aimed at ${what}: nothing opens, nothing spent, the open tunnel kept`, () => {
      const s = espions();
      const [x, y] = spot(s);
      if (what.startsWith('where')) {
        const dead = s.w.spawn('espion', 0, x, y);
        s.w.remove(dead);
      }
      const [mana, tunnels] = [s.a.mana, JSON.stringify(s.w.tunnels)];
      cast(s.w, s.a.id, x, y);
      expect(s.w.tunnelOf(s.a)).toBeUndefined();
      expect(s.a.mana).toBeGreaterThanOrEqual(mana);
      expect(JSON.stringify(s.w.tunnels.map((t) => [t.a, t.b]))).toBe(JSON.stringify(JSON.parse(tunnels).map((t: { a: number; b: number }) => [t.a, t.b])));
    });

  it('aimed at another Espion of ours: it opens to that one', () => {
    const s = espions();
    cast(s.w, s.a.id, s.d.x + FP, s.d.y + FP);
    expect(s.w.tunnelOf(s.a)).toMatchObject({ a: s.a.id, b: s.d.id });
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
