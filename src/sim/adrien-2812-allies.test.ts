import { describe, expect, it } from 'vitest';
import { KIT } from '../data';
import type { Dir, GameMap } from '../map';
import { FP, ticks } from './fixed';
import { type Entity, World } from './world';

/** Adrien's answers of 28/12: Q107 B (a unit struck by its own allies), Q118 a) B, b) B (an order barred by allies told to hold), Q121 A (a crowd before them). */
const N = 48;
/** An open field, the tiles `high` a level up with no ramp. */
const ground = (high: (x: number, y: number) => boolean = () => false): GameMap => ({
  width: N, height: N, level: Uint8Array.from({ length: N * N }, (_, i) => +high(i % N, Math.floor(i / N))), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N),
});
const tough = (e: Entity) => Object.assign(e, { hp: 1e6, maxHp: 1e6 });

/** `n` of `who`, the target's own side's or a foe's, coming at it along the angle `a`: how far it went at most, the damage dealt, how many ended touching it. */
function assault(target: string, who: string, n: number, side: number, a: number) {
  const w = new World(ground(), 2);
  const t = tough(w.spawn(target, 0, 24 * FP, 24 * FP));
  const us = Array.from({ length: n }, (_, i) => {
    const [r, s] = [7 + Math.floor(i / 3), (i % 3) - 1];
    return tough(w.spawn(who, side, Math.round((24 + r * Math.cos(a) - s * Math.sin(a)) * FP), Math.round((24 + r * Math.sin(a) + s * Math.cos(a)) * FP)));
  });
  w.step([{ player: side, kind: 'attack', ids: us.map((u) => u.id), x: t.x, y: t.y, target: t.id }]);
  let moved = 0;
  for (let i = 0; i < 300; i++) {
    w.step([]);
    t.order = null;
    moved = Math.max(moved, Math.hypot(t.x - 24 * FP, t.y - 24 * FP));
  }
  return { moved, dealt: 1e6 - t.hp, touching: us.filter((u) => Math.hypot(u.x - t.x, u.y - t.y) < u.radius + t.radius + 0.35 * FP).length };
}

describe('a unit struck by its own allies (Q107 B)', () => {
  it.each([['thor', 'esprit', 6], ['seth', 'esprit', 6], ['sphinx', 'esprit', 6], ['thor', 'belluaire', 12], ['belluaire', 'belluaire', 6]] as const)('%s among %s gives no ground', (target, who, n) => {
    for (let k = 0; k < 4; k++) expect(assault(target, who, n, 0, (k * Math.PI) / 2).moved).toBe(0);
  });
});

it('melee fighters go round their allies in the fight to a free spot: six Belluaires all strike Thor, foes or not (Q107 B)', () => {
  // Measured over twelve directions: 598 dealt in 300 ticks, 494 when they pushed one another first.
  for (const side of [0, 1])
    for (let k = 0; k < 4; k++) {
      const r = assault('thor', 'belluaire', 6, side, (k * Math.PI) / 2);
      expect([r.moved, r.touching]).toEqual([0, 6]);
      expect(r.dealt).toBeGreaterThan(550);
    }
});

describe('an order barred by allies told to hold (Q118)', () => {
  /** A corridor two tiles wide, (12..35, 24..25), held at x = 20 by two Légionnaires of `side`, a third sent through it. */
  const barred = (side = 0) => {
    const w = new World(ground((x, y) => x >= 12 && x <= 35 && (y < 24 || y > 25)), 2);
    w.players[1].team = side ? w.players[0].team : 1;
    const held = [24.5, 25.5].map((y) => w.spawn('legionnaire', side, 20 * FP, y * FP));
    w.step([{ player: side, kind: 'hold', ids: held.map((e) => e.id) }]);
    return { w, held, m: w.spawn('legionnaire', 0, 15 * FP, 24.5 * FP) };
  };
  /** Steps till `done`: the ticks since `m` found no way left, and since it touched one that bars it. */
  const wait = (w: World, m: Entity, held: Entity[], done: () => boolean) => {
    let [met, found] = [0, 0];
    for (let i = 0; i < 400 && !done(); i++) {
      w.step([]);
      if (!met && held.some((h) => Math.hypot(h.x - m.x, h.y - m.y) <= h.radius + m.radius + FP / 32)) met = w.tick;
      if (!found && m.dropAt) found = w.tick;
    }
    expect(done()).toBe(true);
    return { met: w.tick - met, found: w.tick - found };
  };

  it.each([0, 1])('is dropped 2 s after no way is found left, never before, the next one begun; a team-mate bars it too (side %i)', (side) => {
    const { w, held, m } = barred(side);
    w.step([{ player: 0, kind: 'move', ids: [m.id], x: 40 * FP, y: 24.5 * FP }, { player: 0, kind: 'move', ids: [m.id], x: 8 * FP, y: 24.5 * FP, queue: true }]);
    const t = wait(w, m, held, () => !m.next.length);
    expect(Math.abs(t.found - ticks(2))).toBeLessThanOrEqual(1);
    expect(t.met).toBeGreaterThanOrEqual(ticks(2));
    expect(m.order).toMatchObject({ kind: 'move', x: 8 * FP });
  });

  it('is kept when the way opens before that', () => {
    const { w, held, m } = barred();
    w.step([{ player: 0, kind: 'move', ids: [m.id], x: 40 * FP, y: 24.5 * FP }]);
    wait(w, m, held, () => m.dropAt > 0 && w.tick >= m.dropAt - 4);
    w.step([{ player: 0, kind: 'move', ids: [held[0].id], x: 30 * FP, y: 30 * FP }, { player: 0, kind: 'move', ids: [held[1].id], x: 38 * FP, y: 30 * FP }]);
    for (let i = 0; i < 400; i++) w.step([]);
    expect(Math.hypot(m.x - 40 * FP, m.y - 24.5 * FP)).toBeLessThan(FP);
  });

  it('the 2 s start afresh for one that got to strike meanwhile, its foe come within reach then gone back behind them', () => {
    const { w, held, m } = barred();
    const foe = tough(w.spawn('serf', 1, 23 * FP, 24.5 * FP));
    [...held, m].forEach(tough);
    const put = (x: number) => ([foe.x, foe.y, foe.order, foe.path] = [x, 24.5 * FP, null, []]);
    m.x = 18 * FP;
    for (let i = 0; i < 3; i++) w.step([]);
    w.step([{ player: 0, kind: 'attack', ids: [m.id], x: foe.x, y: foe.y, target: foe.id }]);
    for (let i = 0; i < 200 && !m.dropAt; i++) (w.step([]), put(23 * FP));
    expect(m.dropAt).toBeGreaterThan(0);
    const near = m.x - FP;
    for (let i = 0; i < 60; i++) (put(near), w.step([]));
    expect(m.order).toMatchObject({ kind: 'attack', target: foe.id });
    const again = w.tick;
    for (let i = 0; i < 200 && m.order; i++) (put(23 * FP), w.step([]));
    expect(m.order).toBeNull();
    expect(w.tick - again).toBeGreaterThanOrEqual(ticks(2));
  });

  it('a room shut by the two is known so without a search over the whole map', () => {
    // A room (36..42, 21..27) at the corridor's end, walled but for it: 1 360 nodes searched before.
    const w = new World(ground((x, y) => (x >= 28 && x <= 35 && (y < 24 || y > 25)) || (x >= 28 && x <= 43 && (y < 21 || y > 27)) || x === 43), 2);
    const held = [24.5, 25.5].map((y) => w.spawn('legionnaire', 0, 32 * FP, y * FP));
    const m = w.spawn('legionnaire', 0, 29 * FP, 24.5 * FP);
    w.step([{ player: 0, kind: 'hold', ids: held.map((e) => e.id) }, { player: 0, kind: 'move', ids: [m.id], x: 39.5 * FP, y: 24.5 * FP }]);
    const nodes = w.grid.nodes;
    for (let i = 0; i < 200; i++) w.step([]);
    expect(m.order).toBeNull();
    expect(m.x).toBeLessThan(32 * FP);
    expect(w.grid.nodes - nodes).toBeLessThan(100);
  });

  it('a patrol turns round instead, to and fro on its side of them, and goes through once they leave (Q118 b) B)', () => {
    const { w, held, m } = barred();
    w.step([{ player: 0, kind: 'patrol', ids: [m.id], x: 40 * FP, y: 24.5 * FP }]);
    const patrol = m.order as { x: number; back: [number, number] };
    const [home, far] = [patrol.back[0], patrol.x];
    const t = wait(w, m, held, () => patrol.x === home);
    expect(Math.abs(t.found - ticks(2))).toBeLessThanOrEqual(1);
    let [near, turns, to] = [Infinity, 0, home];
    for (let i = 0; i < 600; i++) {
      w.step([]);
      if (patrol.x === home) near = Math.min(near, Math.abs(m.x - home));
      if (patrol.x !== to) [turns, to] = [turns + 1, patrol.x];
    }
    expect(m.order).toBe(patrol);
    expect(near).toBeLessThan(FP);
    expect(turns).toBeGreaterThanOrEqual(4);
    for (const h of held) w.remove(h);
    let most = 0;
    for (let i = 0; i < 600; i++) (w.step([]), (most = Math.max(most, m.x)));
    expect(Math.abs(most - far)).toBeLessThan(FP);
  });
});

describe('a crowd before allies told to hold a corridor (Q121 A)', () => {
  type Stand = 'hold' | 'idle' | 'foes';
  /** Thirty `who` sent through a corridor `rows` tiles wide, (12..35, 24..), past Légionnaires at x = 20, turned `q` quarters. */
  const crowd = (rows: number, at: [number, number][], stand: Stand = 'hold', who = 'legionnaire', q = 0) => {
    const spin = (x: number, y: number): [number, number] => {
      for (let k = 0; k < q; k++) [x, y] = [N - y, x];
      return [Math.round(x * FP), Math.round(y * FP)];
    };
    const unspin = (e: Entity) => {
      let [x, y] = [e.x / FP, e.y / FP];
      for (let k = 0; k < (4 - q) % 4; k++) [x, y] = [N - y, x];
      return x;
    };
    const high = (x: number, y: number) => {
      for (let k = 0; k < (4 - q) % 4; k++) [x, y] = [N - 1 - y, x];
      return x >= 12 && x <= 35 && (y < 24 || y >= 24 + rows);
    };
    const w = new World(ground(high), 2);
    const side = stand === 'foes' ? 1 : 0;
    const held = at.map(([x, y]) => tough(w.spawn('legionnaire', side, ...spin(x, y))));
    const us = Array.from({ length: 30 }, (_, i) => tough(w.spawn(who, 0, ...spin(10 - Math.floor(i / 5), 22.5 + (i % 5)))));
    if (stand !== 'idle') w.step([{ player: side, kind: 'hold', ids: held.map((e) => e.id) }]);
    const send = () => w.step([{ player: 0, kind: 'move', ids: us.map((u) => u.id), x: spin(40, 24.5)[0], y: spin(40, 24.5)[1] }]);
    send();
    const spots = held.map((e) => [e.x, e.y]);
    return { w, held, us, send, unmoved: () => expect(held.map((e) => [e.x, e.y])).toEqual(spots), past: () => us.filter((u) => unspin(u) > 21.3).length, busy: () => us.filter((u) => u.order).length };
  };
  const abreast: [number, number][] = [[20, 24.5], [20, 25.5]];

  // 24 to 28 of the thirty went through between them before.
  it.each(['legionnaire', 'serf', 'belluaire', 'esprit'])('nobody goes through, each waits its 2 s then drops its order (%s, the four turns)', (who) => {
    for (const q of [0, 1, 2, 3])
      for (const at of [abreast, [[20, 24.45], [20.72, 25.1]], [[20, 24.45], [19.4, 25.1]]] as [number, number][][]) {
        const c = crowd(2, at, 'hold', who, q);
        const since = new Map<number, number>();
        for (let i = 0; i < 300; i++) {
          for (const u of c.us) if (u.dropAt && !since.has(u.id)) since.set(u.id, c.w.tick);
          c.w.step([]);
          expect(c.past()).toBe(0);
          for (const u of c.us) {
            if (!u.dropAt && u.order) since.delete(u.id);
            if (!u.order && since.has(u.id)) (expect(c.w.tick - since.get(u.id)!).toBeGreaterThanOrEqual(ticks(2)), since.delete(u.id));
          }
        }
        expect(c.busy()).toBe(0);
        // Sent again, no more of them.
        c.send();
        for (let i = 0; i < 300; i++) c.w.step([]);
        expect([c.past(), c.busy()]).toEqual([0, 0]);
        c.unmoved();
      }
  });

  it('all go through when the two leave before that', () => {
    const c = crowd(2, abreast);
    while (!c.us.some((u) => u.dropAt)) c.w.step([]);
    for (let i = 0; i < 10; i++) c.w.step([]);
    c.w.step([{ player: 0, kind: 'move', ids: c.held.map((e) => e.id), x: 44 * FP, y: 40 * FP }]);
    for (let i = 0; i < 600; i++) c.w.step([]);
    expect(c.past()).toBe(30);
  });

  it('goes on as before beside them where there is room, past two only idle, one alone, or one foe alone', () => {
    const run = (...a: Parameters<typeof crowd>) => {
      const c = crowd(...a);
      for (let i = 0; i < 600; i++) c.w.step([]);
      if (a[2] !== 'idle') c.unmoved();
      return c.past();
    };
    expect(run(3, abreast)).toBe(30);
    expect(run(3, [[20, 24.5], [20, 26.5]])).toBe(30);
    expect(run(2, abreast, 'idle')).toBe(30);
    // The counts of the 0.9.306.
    expect(run(2, [[20, 25]])).toBe(25);
    expect(run(2, [[20, 25]], 'foes')).toBe(1);
  });

  // 24 of the thirty Légionnaires went through between them before.
  it.each(['legionnaire', 'belluaire', 'serf'])('nobody goes through between two foes standing there: the move is dropped after its 2 s, each then picks the fight, a Serf none (%s, the four turns, Q127 a) B)', (who) => {
    for (const q of [0, 1, 2, 3]) {
      const c = crowd(2, abreast, 'foes', who, q);
      const [since, struck] = [new Map<number, number>(), new Set<number>()];
      for (let i = 0; i < 900; i++) {
        for (const u of c.us) if (u.dropAt && !since.has(u.id)) since.set(u.id, c.w.tick);
        c.w.step([]);
        expect(c.past()).toBe(0);
        for (const u of c.us) {
          if (u.order?.kind === 'attack') (expect(u.order.auto && c.held.some((h) => h.id === (u.order as { target: number }).target)).toBe(true), struck.add(u.id));
          if (u.order?.kind !== 'move' && since.has(u.id)) (expect(c.w.tick - since.get(u.id)!).toBeGreaterThanOrEqual(ticks(2)), since.delete(u.id));
          else if (!u.dropAt) since.delete(u.id);
        }
      }
      expect(c.us.filter((u) => u.order?.kind === 'move').length).toBe(0);
      expect(struck.size).toBe(who === 'serf' ? 0 : 30);
      c.unmoved();
    }
  });
});

describe('two foes standing with no room between them (Q127 a) B), review of 0.9.308', () => {
  /** `who` sent past foes standing abreast at x = 24, y = `ys`; steps till its move ends, 1 000 ticks at most. */
  const past = (who: string, y: number, foes: string, ys: number[], map = ground(), set: (w: World, m: Entity) => void = () => {}) => {
    const w = new World(map, 2);
    const held = ys.map((v) => tough(w.spawn(foes, 1, 24 * FP, Math.round(v * FP))));
    const m = tough(w.spawn(who, 0, 15 * FP, Math.round(y * FP)));
    set(w, m);
    w.step([{ player: 1, kind: 'hold', ids: held.map((e) => e.id) }, { player: 0, kind: 'move', ids: [m.id], x: 36 * FP, y: Math.round(y * FP) }]);
    let least = m.y;
    for (let i = 0; i < 1000 && m.order?.kind === 'move'; i++) (w.step([]), (least = Math.min(least, m.y)));
    return { m, least };
  };

  it('one shut on its outer side by a building is gone round on the other foe\'s, never pressed there for good', () => {
    for (const y of [20, 20.3, 20.5, 20.7]) {
      const { m } = past('legionnaire', y, 'legionnaire', [20.45, 21.37], ground(), (w) => {
        for (let x = 18; x <= 30; x++) for (let v = 0; v < 20; v++) w.grid.blocked[v * N + x]++;
        w.grid.changes++;
      });
      expect(m.order).toBeNull();
      expect(m.x).toBeGreaterThan(34 * FP);
    }
  });

  it.each([['nain', -0.45], ['legionnaire', -0.45], ['thor', 0]])('two gods abreast met aslant are gone round, %s not sent back once past their end (the four ways)', (who, off) => {
    const r = new World(ground(), 2).spawn('thor', 1, 9 * FP, 9 * FP).radius + 5;
    for (const [q, a] of (who === 'thor' ? [15, 165, 195, 345] : [30, 150, 210, 330]).entries()) {
      const w = new World(ground(), 2);
      const held = [-r, r].map((d) => tough(w.spawn('thor', 1, 24 * FP, 24 * FP + d)));
      const o = q === 0 || q === 2 ? off : -off;
      const at = (d: number) => [d * Math.cos((a * Math.PI) / 180) - o * Math.sin((a * Math.PI) / 180), d * Math.sin((a * Math.PI) / 180) + o * Math.cos((a * Math.PI) / 180)].map((v) => Math.round((24 + v) * FP));
      const m = tough(w.spawn(who, 0, ...(at(-8) as [number, number])));
      const [x, y] = at(8);
      w.step([{ player: 1, kind: 'hold', ids: held.map((e) => e.id) }]);
      w.step([{ player: 0, kind: 'move', ids: [m.id], x, y }]);
      for (let i = 0; i < 500 && m.order?.kind === 'move'; i++) w.step([]);
      expect([a, Math.hypot(m.x - x, m.y - y) < FP]).toEqual([a, true]);
    }
  });

  it('a flyer goes round a foe god on the same side whether a soldier stands under its way or not', () => {
    const r = new World(ground(), 2).spawn('thor', 1, 9 * FP, 9 * FP).radius / FP;
    for (const y of [24.1, 24.4, 24.8]) {
      const sent = (soldier: number) => {
        const { m, least } = past('coleoptere', y, 'thor', [24], ground(), (w) => void tough(w.spawn('legionnaire', 1, 24 * FP, Math.round((soldier + r + 0.4) * FP))));
        expect(m.order).toBeNull();
        return least;
      };
      expect(sent(24)).toBe(sent(34));
    }
  });

  it('a socle with the Patte ultramécanique goes round them as any other, or drops its move where they shut the way', () => {
    const patte = (_: World, m: Entity) => void (m.support |= KIT.patte);
    for (const n of [2, 3, 5, 9])
      for (const y of [24, 24.13]) {
        const { m } = past('quadripode', y, 'legionnaire', Array.from({ length: n }, (_, i) => 24 + (i - (n - 1) / 2) * 0.77), ground(), patte);
        expect([n, y, m.order, m.x > 34 * FP]).toEqual([n, y, null, true]);
      }
    // Four across a way between buildings: no way past.
    const { m } = past('quadripode', 24.1, 'legionnaire', [23.36, 24.12, 24.88, 25.64], ground(), (w, m) => {
      for (let x = 20; x <= 28; x++) for (let v = 0; v < N; v++) if (v < 23 || v > 25) w.grid.blocked[v * N + x]++;
      w.grid.changes++;
      patte(w, m);
    });
    expect(m.order).not.toMatchObject({ kind: 'move' });
    expect(m.x).toBeLessThan(24 * FP);
  });
});
