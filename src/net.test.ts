import { describe, expect, it, vi } from 'vitest';
import { newRoom, readRoom, Rematch } from './net';

describe('friend codes', () => {
  it('are read from the code or the whole link, and nothing else', () => {
    const room = newRoom();
    expect(readRoom(room.toLowerCase())).toBe(room);
    expect(readRoom(` https://maxbecq.github.io/xcraft/?ami=${room} `)).toBe(room);
    expect(readRoom(`https://x/?ami=${room}&hote`)).toBe(room);
    expect(readRoom('ABC')).toBeNull();
    expect(readRoom('ABCD')).toBeNull(); // the old four-letter codes
    expect(readRoom('AB0DEF')).toBeNull(); // 0 is never in a code: it reads like O
    expect(readRoom('ABCDEF-HIL')).toBeNull();
  });

  it('are six letters drawn evenly from the whole alphabet', () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const room = newRoom();
      expect(room).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
      for (const c of room) seen.set(c, (seen.get(c) ?? 0) + 1);
    }
    expect(seen.size).toBe(31);
    for (const n of seen.values()) expect(n).toBeGreaterThan(400); // 580 each on average
  });
});

import { AI } from './ai/ai';
import { blamesNetwork, commandOk, versionLapsed, Confirm, FORFEIT_MS, greeting, GUEST_WAITS_MS, Lockstep, Quiet, Rate, START, type Message, waitVerdict } from './net';
import type { Faction } from './data';
import { FP } from './sim/fixed';
import { fingerprint } from './sim/fingerprint';
import { createMatch } from './sim/setup';
import type { Command, World } from './sim/world';

/** A seeded random number, so a failing case plays the same again. */
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

interface Link {
  /** Delay of one message, ms. */
  latency: () => number;
  /** Lost on the way. */
  lost: () => boolean;
  /** Cut between these times (ms): nothing passes, and each side is told of a new connection when it ends. */
  cut?: [number, number];
}

/**
 * Two browsers, each with its own world and an AI playing its side, joined by `link`, on a shared clock: each one
 * draws a frame every 16 ms (a background one every 50 ms) and steps its simulation as the lockstep allows.
 * Returns both worlds and every tick's orders as each side carried them out.
 */
function play(ticks: number, link: Link, orders?: (world: World, player: number) => Command[], factions: Faction[] = ['humains', 'isdaris'], setup?: (world: World) => void) {
  let now = 0;
  const queue: { at: number; to: number; m: Message }[] = [];
  const sides = [0, 1].map((player) => {
    const world = createMatch(factions);
    setup?.(world);
    const lock: Lockstep = new Lockstep(player, (m) => {
      if (link.cut && now >= link.cut[0] && now < link.cut[1]) return;
      // Copied, as the wire would: the other side never shares our objects.
      if (!link.lost()) queue.push({ at: now + link.latency(), to: 1 - player, m: JSON.parse(JSON.stringify(m)) });
    }, () => now);
    return { world, lock, ai: new AI(world, player), log: [] as [number, Command[]][], acc: 0, last: 0, period: player === 0 ? 16 : 50 };
  });
  let reconnected = false;
  while (sides.some((s) => s.world.tick < ticks) && now < ticks * 50 * 20) {
    now += 1;
    if (link.cut && !reconnected && now >= link.cut[1]) {
      reconnected = true;
      for (const s of sides) s.lock.reconnected();
    }
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= now) {
      const { to, m } = queue.shift()!;
      sides[to].lock.receive(m);
    }
    for (const s of sides) {
      if (now - s.last < s.period) continue;
      s.acc += now - s.last;
      s.last = now;
      s.lock.poll();
      while (s.acc >= 50 && s.world.tick < ticks && s.lock.ready(s.world.tick)) {
        const cmds = s.lock.step(s.world.tick, orders ? orders(s.world, s.lock.player) : s.ai.think());
        if (s.world.tick % 100 === 0) s.lock.check(s.world.tick, fingerprint(s.world));
        if (cmds.length) s.log.push([s.world.tick, cmds]);
        s.world.step(cmds);
        s.acc -= 50;
      }
      s.acc = Math.min(s.acc, 50);
    }
  }
  return sides;
}

/** The same orders on a world of its own, with no network: what both sides should have reached. */
function replay(log: [number, Command[]][], ticks: number, factions: Faction[] = ['humains', 'isdaris'], setup?: (world: World) => void) {
  const world = createMatch(factions);
  setup?.(world);
  const at = new Map(log);
  while (world.tick < ticks) world.step(at.get(world.tick) ?? []);
  return world;
}

describe('lockstep between two browsers', () => {
  const ticks = 1200; // a minute of play: both AIs build, train and move
  const cases: [string, Link][] = [
    ['a steady link', { latency: () => 30, lost: () => false }],
    ['a slow link that jitters and reorders', (() => { const r = rng(7); return { latency: () => 80 + r() * 250, lost: () => false }; })()],
    ['a link losing a fifth of its messages', (() => { const r = rng(11); return { latency: () => 20 + r() * 60, lost: () => r() < 0.2 }; })()],
    ['a link cut for 8 seconds', { latency: () => 40, lost: () => false, cut: [15_000, 23_000] }],
  ];
  for (const [name, link] of cases)
    it(`keeps both games identical over ${name}`, () => {
      const [a, b] = play(ticks, link);
      expect(a.world.tick).toBe(ticks);
      expect(b.world.tick).toBe(ticks);
      // The AIs did play: each side trained and built, whatever the link did to the timing of its orders.
      const given = a.log.flatMap(([, cmds]) => cmds);
      for (const player of [0, 1]) for (const kind of ['train', 'build']) expect(given.some((c) => c.player === player && c.kind === kind), `${player} ${kind}`).toBe(true);
      expect(a.log).toEqual(b.log);
      expect(fingerprint(a.world)).toBe(fingerprint(b.world));
      expect(fingerprint(replay(a.log, ticks))).toBe(fingerprint(a.world));
      expect(a.lock.desync).toBeNull();
      expect(b.lock.desync).toBeNull();
    });

  it('takes out the very order a Shift-click named, across the lockstep delay: twin trips, a patrol turning round (Codex 29/11)', () => {
    const ticks = 80 // short of the first trip to 20;
    const units = (w: World, p: number) => [...w.entities.values()].filter((e) => e.owner === p && e.type === 'auxiliaire').sort((a, b) => a.id - b.id);
    const setup = (w: World) => {
      for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.remove(e);
      for (const p of [0, 1]) {
        const hq = [...w.entities.values()].find((e) => e.owner === p && e.def.kind === 'building')!;
        w.spawn('auxiliaire', p, hq.x, hq.y + 5 * FP);
        w.spawn('auxiliaire', p, hq.x + 3 * FP, hq.y + 5 * FP);
      }
    };
    // Tiles out from the base, towards the middle of the map.
    const out = (w: World, p: number, k: number) => {
      const hq = [...w.entities.values()].find((e) => e.owner === p && e.def.kind === 'building')!;
      const sx = hq.x < (w.map.width * FP) / 2 ? 1 : -1;
      return { x: hq.x + sx * k * FP, y: hq.y + 5 * FP };
    };
    const xs = (w: World, id: number) => {
      const u = w.entities.get(id)!;
      return (u.order ? [u.order, ...u.next] : u.next).map((o) => o.kind);
    };
    const named: Record<number, number[]> = { 0: [], 1: [] };
    const orders = (w: World, p: number): Command[] => {
      const [u, v] = units(w, p);
      const t = w.tick;
      // A short trip under way, then 20, 24, 20 again, 28 tiles out.
      if (t === 10) return [{ player: p, kind: 'move', ids: [u.id], ...out(w, p, 1) }, { player: p, kind: 'patrol', ids: [v.id], ...out(w, p, 0.5) }];
      if (t >= 11 && t <= 14) return [{ player: p, kind: 'move', ids: [u.id], ...out(w, p, [20, 24, 20, 28][t - 11]), queue: true }];
      if (t === 15) return [{ player: p, kind: 'move', ids: [v.id], ...out(w, p, 10), queue: true }];
      const twins = u.order ? [u.order, ...u.next].filter((o) => o.kind === 'move' && Math.abs(o.x - out(w, p, 20).x) < FP) : [];
      if (!named[p].length && twins.length === 2 && u.next.at(-1)?.kind === 'move' && Math.abs((u.next.at(-1) as { x: number }).x - out(w, p, 28).x) < FP && v.order?.kind === 'attackMove' && v.next.length) {
        // Once all is queued: the second trip to 20, and the patrol, named by their numbers as the HUD sends them.
        const twin = twins[1];
        named[p] = [twin.oid!, v.order!.oid!];
        return [{ player: p, kind: 'unqueue', ids: [u.id], oid: twin.oid! }, { player: p, kind: 'unqueue', ids: [v.id], oid: v.order!.oid! }];
      }
      return [];
    };
    const [a, b] = play(ticks, { latency: () => 120, lost: () => false }, orders, ['humains', 'humains'], setup);
    expect(a.log.flatMap(([, c]) => c).filter((c) => c.kind === 'unqueue')).toHaveLength(4);
    expect(a.log).toEqual(b.log);
    expect(fingerprint(a.world)).toBe(fingerprint(b.world));
    expect(fingerprint(replay(a.log, ticks, ['humains', 'humains'], setup))).toBe(fingerprint(a.world));
    expect(a.lock.desync).toBeNull();
    for (const side of [a, b])
      for (const p of [0, 1]) {
        const [u, v] = units(side.world, p);
        const left = (u.order ? [u.order, ...u.next] : u.next).map((o) => ('x' in o ? Math.round(Math.abs(o.x - out(side.world, p, 0).x) / FP) : -1));
        // The first trip to 20 kept, the second gone: 20, 24, 28 (the short one ended meanwhile).
        expect(left.slice(-3)).toEqual([20, 24, 28]);
        expect(xs(side.world, v.id)).not.toContain('attackMove');
        expect([u.order, ...u.next, v.order, ...v.next].some((o) => o && named[p].includes(o.oid!))).toBe(false);
      }
  });

  it('opens a Couloir to the Espion named only, on both sides (Codex 29/11)', () => {
    const ticks = 80;
    const spies = (w: World, p: number) => [...w.entities.values()].filter((e) => e.owner === p && e.type === 'espion').sort((a, b) => a.id - b.id);
    const setup = (w: World) => {
      for (const p of [0, 1]) {
        w.players[p].upgrades.couloir = 1;
        const hq = [...w.entities.values()].find((e) => e.owner === p && e.def.kind === 'building')!;
        for (const k of [0, 1, 2]) w.spawn('espion', p, hq.x + k * 4 * FP, hq.y + 6 * FP).mana = 500 * FP;
      }
    };
    const orders = (w: World, p: number): Command[] => {
      const [a1, , c1] = spies(w, p);
      const foe = spies(w, 1 - p)[0];
      if (w.tick === 10) return [{ player: p, kind: 'ability', ids: [a1.id], name: 'couloir', target: foe.id }];
      if (w.tick === 11) return [{ player: p, kind: 'ability', ids: [a1.id], name: 'couloir', target: a1.id }];
      if (w.tick === 30) return [{ player: p, kind: 'ability', ids: [a1.id], name: 'couloir', target: c1.id }];
      return [];
    };
    const factions: Faction[] = ['isdaris', 'isdaris'];
    const [a, b] = play(ticks, { latency: () => 80, lost: () => false }, orders, factions, setup);
    expect(a.log).toEqual(b.log);
    expect(fingerprint(a.world)).toBe(fingerprint(b.world));
    expect(fingerprint(replay(a.log, ticks, factions, setup))).toBe(fingerprint(a.world));
    for (const side of [a, b])
      for (const p of [0, 1]) {
        const [a1, b1, c1] = spies(side.world, p);
        expect(side.world.tunnelOf(a1)).toMatchObject({ a: a1.id, b: c1.id });
        expect(side.world.tunnelOf(b1)).toBeUndefined();
      }
  });

  it('keeps both games identical when orders are queued with Shift and taken out one by one, past the queue limit', () => {
    const ticks = 400;
    const orders = (world: World, player: number): Command[] => {
      const ids = [...world.entities.values()].filter((e) => e.owner === player && e.def.kind === 'unit').map((e) => e.id).sort((p, q) => p - q);
      const hq = [...world.entities.values()].find((e) => e.owner === player && e.def.kind === 'building')!;
      const t = world.tick;
      // A line of moves queued (more than the list holds), then waypoints taken out: one in the middle, the last, the
      // one under way.
      if (t >= 10 && t < 40) return [{ player, kind: 'move', ids, x: hq.x + ((t % 7) - 3) * 1024, y: hq.y + ((t % 5) - 2) * 1024, queue: t > 10 }];
      if (t === 60) return [{ player, kind: 'unqueue', ids, slot: 3 }];
      if (t === 61) return [{ player, kind: 'unqueue', ids: ids.slice(0, 2), slot: -1 }];
      if (t === 62) return [{ player, kind: 'unqueue', ids, slot: 0 }];
      return [];
    };
    const [a, b] = play(ticks, { latency: () => 60, lost: () => false }, orders);
    const given = a.log.flatMap(([, cmds]) => cmds);
    for (const player of [0, 1]) expect(given.filter((c) => c.player === player && c.kind === 'unqueue')).toHaveLength(3);
    expect(a.log).toEqual(b.log);
    expect(fingerprint(a.world)).toBe(fingerprint(b.world));
    expect(fingerprint(replay(a.log, ticks))).toBe(fingerprint(a.world));
    expect(a.lock.desync).toBeNull();
    expect(b.lock.desync).toBeNull();
  });

  it('never stalls on a batch the other side would refuse: split to its limits, and bad orders dropped on both sides', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const big = (world: World, player: number): Command[] => {
      // Clicks piled up during a wait: far more orders than one tick takes, one with more units than an order carries,
      // and one the other side would refuse (NaN reaches it as null).
      if (player !== 0 || world.tick !== 10) return [];
      const moves = Array.from({ length: 200 }, (_, i) => ({ player, kind: 'move', ids: [i], x: i, y: 2 }) as Command);
      return [...moves, { player, kind: 'move', ids: Array.from({ length: 3000 }, (_, i) => i), x: 1, y: 2 } as Command, { player, kind: 'move', ids: [1], x: NaN, y: 2 } as Command];
    };
    const [a, b] = play(200, { latency: () => 40, lost: () => false }, big);
    expect(a.world.tick).toBe(200);
    expect(b.world.tick).toBe(200);
    expect(b.lock.rejected).toBe(0);
    expect(a.log).toEqual(b.log); // exactly the batch sent, on both sides
    const sent = a.log.flatMap(([, c]) => c);
    expect(sent.every((c) => c.ids.length <= 1024 && c.kind === 'move' && Number.isFinite(c.x))).toBe(true); // the NaN one dropped
    expect(sent.reduce((n, c) => n + c.ids.length, 0)).toBe(200 + 3000);
    expect(Math.max(...a.log.map(([, c]) => c.length))).toBeLessThanOrEqual(64);
    warn.mockRestore();
  });

  it('keeps every message under what PeerJS sends (16 300 bytes), however many units are ordered at once', () => {
    let largest = 0;
    const big = (world: World, player: number): Command[] =>
      player === 0 && world.tick === 10
        ? Array.from({ length: 20 }, (_, k) => ({ player, kind: 'move', ids: Array.from({ length: 1000 }, (_, i) => 100_000 + k * 1000 + i), x: 1, y: 2 }) as Command)
        : [];
    const [a, b] = play(300, { latency: () => 40, lost: () => false }, big);
    const sent = a.log.flatMap(([, c]) => c);
    expect(sent.reduce((n, c) => n + c.ids.length, 0)).toBe(20_000);
    expect(a.log).toEqual(b.log);
    for (const [t, c] of a.log) largest = Math.max(largest, new TextEncoder().encode(JSON.stringify({ t, c, a: 999_999 })).length);
    expect(largest).toBeLessThan(16_300);
    expect(a.world.tick).toBe(300);
  });

  it('keeps both games identical over 1500 ticks of random orders from both sides, on a lossy jittery link', () => {
    // Each side gives, at random ticks, random orders to random units of its own, and now and then to the other
    // side's units or to nothing: any of the kinds a player can give, at random places.
    const r = rng(23);
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const orders = (world: World, player: number): Command[] => {
      if (r() > 0.15) return [];
      const units = [...world.entities.values()].filter((e) => e.def.kind === 'unit' && (r() < 0.9 ? e.owner === player : e.owner >= 0));
      const buildings = [...world.entities.values()].filter((e) => e.def.kind === 'building' && e.owner === player);
      const ids = units.filter(() => r() < 0.5).map((e) => e.id);
      const x = Math.floor(r() * world.map.width * 1024);
      const y = Math.floor(r() * world.map.height * 1024);
      const kind = pick(['move', 'smart', 'attack', 'patrol', 'stop', 'hold', 'train', 'build', 'cancel', 'rally']);
      const queue = r() < 0.3;
      switch (kind) {
        case 'train': return buildings.length ? [{ player, kind, ids: [pick(buildings).id], type: pick(['serf', 'moissonneur', 'caserne', 'auxiliaire']) }] : [];
        case 'build': return ids.length ? [{ player, kind, ids: ids.slice(0, 1), type: pick(['caserne', 'grenier', 'pylone']), tx: Math.floor(x / 1024), ty: Math.floor(y / 1024), queue }] : [];
        case 'cancel': return buildings.length ? [{ player, kind, ids: [pick(buildings).id] }] : [];
        case 'rally': return buildings.length ? [{ player, kind, ids: [pick(buildings).id], x, y }] : [];
        case 'stop': case 'hold': return [{ player, kind, ids }];
        default: return [{ player, kind, ids, x, y, queue } as Command];
      }
    };
    const net = rng(29);
    const [a, b] = play(1500, { latency: () => 30 + net() * 200, lost: () => net() < 0.1 }, orders);
    expect(a.world.tick).toBe(1500);
    expect(b.world.tick).toBe(1500);
    expect(a.log.filter(([, c]) => c.some((x) => x.player === 0)).length).toBeGreaterThan(50);
    expect(a.log.filter(([, c]) => c.some((x) => x.player === 1)).length).toBeGreaterThan(50);
    expect(a.log).toEqual(b.log);
    expect(fingerprint(a.world)).toBe(fingerprint(b.world));
    expect(fingerprint(replay(a.log, 1500))).toBe(fingerprint(a.world));
    expect(a.lock.desync).toBeNull();
    expect(b.lock.desync).toBeNull();
  });

  it('follows the round trip with its input delay, and never runs an order early', () => {
    const [fast] = play(200, { latency: () => 5, lost: () => false });
    const [slow] = play(200, { latency: () => 200, lost: () => false });
    expect(fast.lock.delay).toBe(2);
    expect(slow.lock.delay).toBeGreaterThanOrEqual(9);
    // The delay shrinking: orders wait for the next free tick, none skipped, none run twice.
    const sent: Message[] = [];
    const lock = new Lockstep(0, (m) => sent.push(m), () => 0);
    lock.delay = 8;
    lock.step(0, []);
    lock.delay = 2;
    for (let t = 1; t < 10; t++) lock.step(t, [{ player: 0, kind: 'stop', ids: [t] }]);
    const ticksSent = sent.flatMap((m) => ('t' in m ? [m.t] : []));
    expect(ticksSent).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    expect(ticksSent[0]).toBe(START);
    // Given at ticks 1 to 7, while tick 8 was already taken: all at tick 9, in order.
    const at9 = sent.find((m) => 't' in m && m.t === 9) as { c: Command[] };
    expect(at9.c.map((c) => (c as { ids: number[] }).ids[0])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('finds two games that differ, whichever fingerprint arrives first', () => {
    const wires: Lockstep[] = [];
    const [a, b] = [0, 1].map((p) => (wires[p] = new Lockstep(p, (m) => wires[1 - p].receive(JSON.parse(JSON.stringify(m))), () => 0)));
    b.check(100, 1); // the other side's arrives before ours is made
    a.check(100, 1);
    expect(a.desync).toBeNull();
    a.check(200, 5);
    b.check(200, 6);
    expect(a.desync).toBe(200);
    expect(b.desync).toBe(200);
  });

  it("has seen the games differ by the time the other side's bye comes, it having seen it first (review of 01/12)", () => {
    const wires: Lockstep[] = [];
    const [a, b] = [0, 1].map((p) => (wires[p] = new Lockstep(p, (m) => wires[1 - p].receive(JSON.parse(JSON.stringify(m))), () => 0)));
    a.check(100, 1);
    b.check(100, 2); // b sees it second: its fingerprint goes out first, then (its endNet, connect's leave) its bye, on the same ordered channel
    a.receive({ bye: 1 });
    expect(a.left).toBe(true);
    expect(a.desync).toBe(100);
  });

  it('takes anything from the other side without breaking, and keeps every store bounded', () => {
    const r = rng(3);
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const junk = (): unknown =>
      pick([null, undefined, NaN, Infinity, -1, 0, 1e300, 2 ** 53, 3.5, '', 'x', 'move', true, [], {}, [1, 2], { kind: 'move' }, Object.create(null)]);
    const value = (): unknown => (r() < 0.5 ? junk() : Math.floor(r() * 4000) - 500);
    const order = (): unknown =>
      r() < 0.3 ? junk() : { player: value(), kind: pick(['move', 'stop', 'trade', 'sandbox', 'nope', 'toString', '__proto__']), ids: r() < 0.7 ? [1, 2] : junk(), x: value(), y: value(), sell: pick(['minerals', 'gold', 1]) };
    const message = (): unknown => {
      const key = pick(['t', 'h', 'p', 'q', 'a', 'bye', 'hi', 'zzz']);
      return r() < 0.1 ? junk() : { [key]: value(), c: r() < 0.5 ? Array.from({ length: Math.floor(r() * 4) }, order) : junk(), v: value(), a: value() };
    };
    const sent: Message[] = [];
    let now = 0;
    const lock = new Lockstep(0, (m) => sent.push(m), () => now);
    for (let t = 0; t < 50; t++) lock.step(t, []); // something owed, which a wild acknowledgement must not wipe
    const owed = (lock as unknown as { unacked: Map<number, unknown> }).unacked;
    const before = owed.size;
    // An acknowledgement past what was sent is wild: it frees nothing.
    for (const a of [10 ** 9, 2 ** 53, 55, Infinity]) lock.receive({ p: 1, a } as never);
    expect(owed.size).toBe(before);
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 20_000; i++) {
      now += 1;
      expect(() => lock.receive(message())).not.toThrow();
    }
    const stores = lock as unknown as { theirs: Map<number, Command[]>; their: Map<number, number> };
    expect(stores.theirs.size).toBeLessThanOrEqual(8 * 15 + 1);
    expect(stores.their.size).toBeLessThanOrEqual(16);
    expect(lock.delay).toBeGreaterThanOrEqual(2);
    expect(lock.delay).toBeLessThanOrEqual(15);
    for (const cmds of stores.theirs.values()) for (const c of cmds) expect(commandOk(c) && c.player === 1).toBe(true);
  });

  it('keeps what it stores within reach of its own play, and lets only a valid message count', () => {
    let now = 0;
    const lock = new Lockstep(0, () => {}, () => now);
    for (let t = 0; t < 20; t++) lock.step(t, []); // something owed
    const inside = lock as unknown as { theirs: Map<number, Command[]>; unacked: Map<number, unknown>; next: number };
    // A side still loading (or slower) does not step: every tick in a row, sent at once, stops at a bound.
    for (let t = START; t < 10_000; t++) lock.receive({ t, c: [], a: 0 });
    expect(inside.theirs.size).toBeLessThanOrEqual(inside.next + 8 * 15 - START + 1);
    const owed = inside.unacked.size;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    now = 5000;
    // Malformed: neither a sign of life nor an acknowledgement.
    for (const m of [{ t: 'x', c: [], a: inside.next }, { t: START + 500, c: [{ kind: 'nope' }], a: inside.next }, { h: 0.5, v: 1, a: inside.next }, { zzz: 1, a: inside.next }]) lock.receive(m);
    expect(lock.heard).toBe(0);
    expect(inside.unacked.size).toBe(owed);
    lock.receive({ p: 1, a: inside.next });
    expect(lock.heard).toBe(5000);
    expect(inside.unacked.size).toBe(0);
    warn.mockRestore();
  });

  it('logs a refused message, a few times only, and not a resend', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const lock = new Lockstep(0, () => {}, () => 0);
    lock.receive({ t: START, c: [], a: 0 });
    lock.receive({ t: START, c: [], a: 0 }); // the same tick again: a resend, normal
    expect(lock.rejected).toBe(0);
    const bad: unknown[] = [null, 'x', { t: 10 ** 9, c: [] }, { t: START + 1, c: 'x' }, { t: START + 1, c: [{ kind: 'nope' }] }, { h: 1.5, v: 1 }, { h: 10 ** 7, v: 1 }];
    for (const m of [...bad, ...bad]) expect(() => lock.receive(m)).not.toThrow();
    expect(lock.rejected).toBe(bad.length * 2);
    expect(warn).toHaveBeenCalledTimes(5);
    warn.mockRestore();
  });

  it('keeps both games identical while gods pause and take up their summoning (balance designer, 2026-11-28)', () => {
    // Each side's Thor summons, is sent off (paused), told to resume, sent to attack, and left to resume by itself.
    const setup = (w: World) => {
      for (const p of [0, 1]) {
        const hq = [...w.entities.values()].find((e) => e.owner === p && e.type === 'asgaard')!;
        w.players[p].minerals = 5000;
        w.spawn('thor', p, hq.x + 6 * FP, hq.y);
      }
    };
    const orders = (w: World, p: number): Command[] => {
      const thor = [...w.entities.values()].find((e) => e.owner === p && e.type === 'thor');
      if (!thor) return [];
      const t = w.tick;
      if (t === 10 || t === 12) return [{ player: p, kind: 'train', ids: [thor.id], type: 'nain' }];
      if (t === 100 || t === 400) return [{ player: p, kind: 'move', ids: [thor.id], x: thor.x + 5 * FP, y: thor.y }];
      if (t === 200) return [{ player: p, kind: 'resume', ids: [thor.id] }];
      if (t === 300) return [{ player: p, kind: 'attack', ids: [thor.id], x: thor.x - 4 * FP, y: thor.y }];
      return [];
    };
    const r = rng(13);
    const factions: Faction[] = ['dieux', 'dieux'];
    const [a, b] = play(800, { latency: () => 30 + r() * 120, lost: () => r() < 0.1 }, orders, factions, setup);
    const given = a.log.flatMap(([, cmds]) => cmds);
    for (const kind of ['move', 'resume', 'attack']) expect(given.some((c) => c.kind === kind), kind).toBe(true);
    expect(a.log).toEqual(b.log);
    expect(fingerprint(a.world)).toBe(fingerprint(b.world));
    expect(fingerprint(replay(a.log, 800, factions, setup))).toBe(fingerprint(a.world));
    expect(a.lock.desync).toBeNull();
    expect(b.lock.desync).toBeNull();
  });

  it('lets every kind of order a player gives through, and nothing malformed', () => {
    const ok = [
      { player: 0, kind: 'smart', ids: [1, 2], x: 1024, y: 2048, target: 7, queue: true },
      { player: 0, kind: 'rally', ids: [3], x: 10, y: 20 },
      { player: 0, kind: 'build', ids: [4], type: 'caserne', tx: 5, ty: 6 },
      { player: 0, kind: 'train', ids: [4], type: 'marine' },
      { player: 0, kind: 'arm', ids: [4], weapon: 'laser' },
      { player: 0, kind: 'evolve', ids: [4] },
      { player: 0, kind: 'cancel', ids: [4], slot: 2 },
      { player: 0, kind: 'unload', ids: [4], unit: 9 },
      { player: 0, kind: 'ability', ids: [4], name: 'stim' },
      { player: 0, kind: 'trade', ids: [4], sell: 'energy' },
      { player: 0, kind: 'attack', ids: [4], x: 1, y: 2 },
      { player: 0, kind: 'patrol', ids: [4], x: 1, y: 2 },
      { player: 0, kind: 'stop', ids: [] },
      { player: 0, kind: 'hold', ids: [1] },
      { player: 0, kind: 'unqueue', ids: [1, 2], slot: 1 },
      { player: 0, kind: 'unqueue', ids: [1], slot: -1 },
      { player: 0, kind: 'unqueue', ids: [1, 2], oid: 41 },
      { player: 0, kind: 'ability', ids: [4], name: 'couloir', target: 9 },
      { player: 0, kind: 'resume', ids: [1] },
    ];
    for (const c of ok) expect(commandOk(JSON.parse(JSON.stringify(c))), c.kind).toBe(true);
    // As the HUD, the input and the AI build them, before any JSON: optional fields left undefined, Shift as a flag.
    const local = [
      { player: 0, kind: 'smart', ids: [1], x: 1, y: 2, target: undefined, queue: false },
      { player: 0, kind: 'rally', ids: [1], x: 1, y: 2, target: undefined },
      { player: 0, kind: 'attack', ids: [1], x: 1, y: 2, target: undefined, queue: true },
      { player: 0, kind: 'patrol', ids: [1], x: 1, y: 2, queue: false },
      { player: 0, kind: 'build', ids: [1], type: 'caserne', tx: 5, ty: 6, queue: true },
      { player: 0, kind: 'train', ids: [1], type: 'socle', weapon: undefined },
      { player: 0, kind: 'ability', ids: [1], name: undefined, x: 1, y: 2 },
      { player: 0, kind: 'cancel', ids: [1], slot: undefined },
    ];
    for (const c of local) expect(commandOk(c, true, true), c.kind).toBe(true);
    expect(commandOk({ player: 0, kind: 'sandbox', ids: [], tool: 'reveal', on: true }, true)).toBe(true);
    expect(commandOk({ player: 0, kind: 'resign', ids: [] }, false, true)).toBe(true);
    const bad = [
      { kind: 'move', ids: [1], x: 'a', y: 2 },
      { kind: 'move', ids: [1.5], x: 1, y: 2 },
      { kind: 'move', ids: 'all', x: 1, y: 2 },
      { kind: 'build', ids: [1], type: '', tx: 1, ty: 1 },
      { kind: 'trade', ids: [1], sell: 'gold' },
      { kind: 'sandbox', ids: [], tool: 'fog', on: true },
      { kind: 'toString', ids: [] },
      { kind: 'move', ids: Array(2000).fill(1), x: 1, y: 2 },
      // Fields the kind does not declare: a Shift `queue` on an aimed power, anything else (Codex review, 2026-11-23).
      { kind: 'ability', ids: [1], x: 1, y: 2, name: 'pluiedefeu', queue: true },
      { kind: 'stop', ids: [1], extra: 1 },
      { kind: 'unqueue', ids: [1] },
      // One way of naming the order only (Codex 29/11).
      { kind: 'unqueue', ids: [1], slot: 0, oid: 4 },
      { kind: 'unqueue', ids: [1], x: 1, y: 2 },
      { kind: 'unqueue', ids: [1], slot: 0.5 },
      { kind: 'unqueue', ids: [1], slot: 1, queue: true },
    ];
    for (const c of bad) expect(commandOk(c), JSON.stringify(c).slice(0, 40)).toBe(false);
  });

  it("knows when the other side's match has begun, not merely its page", () => {
    const b = new Lockstep(1, () => {});
    b.receive({ hi: 'x' } as never);
    expect(b.started).toBe(false);
    b.receive({ t: START + 1, c: [], a: START }); // out of order: still a sign of life
    expect(b.started).toBe(true);
  });

  it('hears a deliberate leave', () => {
    const b = new Lockstep(1, () => {});
    b.receive({ bye: 1 });
    expect(b.left).toBe(true);
  });

  it("goes to a rematch only once both asked, on the host's word, and once", () => {
    const host = new Rematch(0);
    const guest = new Rematch(1);
    expect(guest.take('ABCDEF')).toBe(null); // in the middle of the match: nobody asked
    expect(host.take('ABCDEF')).toBe(null); // a host never takes a room
    expect(host.theyAsk()).toBe(null);
    expect(guest.theyAsk()).toBe(null); // a guest never names one
    const room = host.ask();
    expect(room && readRoom(room)).toBe(room);
    expect(host.ask()).toBe(null); // once
    guest.ask();
    expect(guest.take('<b>')).toBe(null);
    expect(guest.take(room)).toBe(room);
    expect(guest.take('WXYZ23')).toBe(null); // once
  });

  it('starts no rematch once the other side is gone', () => {
    const host = new Rematch(0);
    host.theyAsk();
    host.lost();
    expect(host.ask()).toBe(null);
    const guest = new Rematch(1);
    guest.ask();
    guest.lost();
    expect(guest.take('ABCDEF')).toBe(null);
  });

  it('never takes a Bac à sable switch from the other side, wherever it stands in the list', () => {
    const lock = new Lockstep(0, () => {}, () => 0);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const move = { player: 1, kind: 'move', ids: [1], x: 1, y: 2 };
    lock.receive({ t: START, c: [move, { player: 1, kind: 'sandbox', ids: [], tool: 'fog', on: true }], a: 0 });
    expect(lock.ready(START)).toBe(false);
    expect(lock.rejected).toBe(1);
    warn.mockRestore();
  });

  it('does not wait forever for a friend whose page closed while loading', () => {
    expect(waitVerdict(false, 0, 0, 99_000).say).toBe('loading'); // still loading, linked
    expect(waitVerdict(false, 1000, 0, 1500).say).toBe('nothing'); // a short cut
    expect(waitVerdict(false, 1000, 0, 10_000)).toEqual({ say: 'waiting', left: 51 });
    expect(waitVerdict(false, 1000, 0, 1000 + FORFEIT_MS).say).toBe('cut-over');
    expect(waitVerdict(true, 0, 1000, 1000 + FORFEIT_MS).say).toBe('forfeit');
    // A cut found while a wait was already said: still said (the notice does not blink off for two seconds).
    expect(waitVerdict(true, 9000, 1000, 9500)).toEqual({ say: 'waiting', left: 60 });
  });

  it('turns away a page of another version alone, once the other side is known', () => {
    expect(greeting(null, { hi: 'a', v: '1' }, '1')).toBe('ok');
    expect(greeting(null, { hi: 'a', v: '0' }, '1')).toBe('other-version'); // the friend: no match possible
    expect(greeting('a', { hi: 'a', v: '1' }, '1')).toBe('ok'); // back after a cut
    expect(greeting('a', { hi: 'b', v: '0' }, '1')).toBe('stranger'); // the match goes on
    expect(greeting('a', { hi: 'b', v: '1' }, '1')).toBe('stranger');
  });

  it('sends a launch again until it is answered, then acts on it once; gives up in time', () => {
    let now = 0;
    let sent = 0;
    const c = new Confirm(() => sent++, () => now, 400, 6000);
    expect(c.poll()).toBe('idle');
    c.start();
    expect(sent).toBe(1);
    for (now = 0; now <= 2000; now += 100) expect(c.poll()).toBe('waiting');
    expect(sent).toBe(6); // every 400 ms
    expect(c.ack()).toBe(true);
    expect(c.ack()).toBe(false); // a second answer: nothing more to do
    expect(c.poll()).toBe('idle');
    c.start();
    now += 6001;
    expect(c.poll()).toBe('expired');
    expect(c.poll()).toBe('idle');
    expect(c.ack()).toBe(false); // too late
  });

  it('blames the network only for a room known to exist, never for a mistyped code', () => {
    expect(blamesNetwork(16_000, 0, 0)).toBe(true); // called 16 s, never told the room is missing
    expect(blamesNetwork(16_000, 0, 14_000)).toBe(false); // the server keeps saying no such room
    expect(blamesNetwork(40_000, 0, 20_000)).toBe(true); // the room appeared, and still nothing gets through
  });

  it("frees a waiting room's seat when the page in it never says its version", () => {
    expect(versionLapsed(false, 1000, 5000)).toBe(false); // still exchanging
    expect(versionLapsed(false, 1000, 9500)).toBe(true); // stuck: the seat is given back
    expect(versionLapsed(true, 1000, 99_000)).toBe(false); // checked: in the room for good
  });

  it('asks for a rematch again until the other side has it, however long a cut lasts', () => {
    let now = 0;
    let sent = 0;
    const ask = new Confirm(() => sent++, () => now, 1000, Infinity);
    ask.start();
    for (now = 0; now <= 120_000; now += 250) expect(ask.poll()).toBe('waiting');
    expect(sent).toBe(121);
    expect(ask.ack()).toBe(true);
    expect(ask.poll()).toBe('idle');
  });
});

describe('the guest of a launch or rematch', () => {
  it("gives up waiting for the host's go-ahead only after the host has given up resending (6 s)", () => {
    const now = { t: 0 };
    const c = new Confirm(() => {}, () => now.t);
    c.start();
    now.t = GUEST_WAITS_MS - 1000; // the guest still waits, a margin for the last message in flight
    expect(c.poll()).toBe('expired');
  });
});

describe('a modified page on the other side (audit 29/11)', () => {
  it('cannot set our orders’ delay with made-up echoes; ours still count', () => {
    let now = 0;
    const lock = new Lockstep(0, () => {}, () => now);
    const before = lock.delay;
    lock.receive({ q: -700 }); // a ping we never sent, 750 ms ago
    expect(lock.delay).toBe(before);
    expect(lock.rejected).toBe(1);
    lock.poll(); // our ping at 0
    now = 120;
    lock.receive({ q: 0 });
    expect(lock.delay).toBe(Math.ceil(120 / 50) + 1);
    lock.receive({ q: 0 }); // the same echo again: taken once
    expect(lock.rejected).toBe(2);
  });

  it('a side that never confirms our orders is taken as gone, without piling up resends', () => {
    let now = 0;
    let sent = 0;
    const lock = new Lockstep(0, () => sent++, () => now);
    for (let t = 0; t < 400 && !lock.left; t++) {
      if (t >= START) lock.receive({ t, c: [], a: START }); // its orders come, our own never confirmed
      if (lock.ready(t)) lock.step(t, []);
      now += 50;
      lock.poll();
    }
    expect(lock.left).toBe(true);
    expect(sent).toBeLessThan(400 * 400);
  });
});

describe('messages checked whatever their tick (audit 29/11)', () => {
  it('a malformed resend of a tick already here, or a goodbye not quite one, is refused and no sign of life', () => {
    let now = 0;
    const lock = new Lockstep(0, () => {}, () => now);
    lock.receive({ t: START, c: [], a: START });
    now = 500;
    lock.receive({ t: START, c: 'junk', a: START });
    lock.receive({ bye: 'yes' });
    expect(lock.rejected).toBe(2);
    expect(lock.heard).toBe(0);
    expect(lock.left).toBe(false);
    lock.receive({ bye: 1 });
    expect(lock.left).toBe(true);
  });
});

describe('the silence watch (Codex 29/11)', () => {
  it('one late watch after the page was held up never cuts; what came meanwhile is read first', () => {
    const q = new Quiet();
    expect(q.cut(0, 250)).toBe(false);
    expect(q.cut(0, 30_000)).toBe(false); // held up 30 s: the first watch back
    for (let i = 0; i < 24; i++) expect(q.cut(0, 30_000 + i)).toBe(false); // the watches piled up meanwhile, in a row
    expect(q.cut(30_010, 30_250)).toBe(false); // the messages waiting were read
  });
  it('pings alone, one a second, never cut', () => {
    const q = new Quiet();
    for (let now = 0; now <= 30_000; now += 250) expect(q.cut(Math.floor(now / 1000) * 1000, now)).toBe(false);
  });
  it('a real silence is cut two watches past 5 s, however slowly the watch comes round (Codex 29/11)', () => {
    const cutAt = (every: number) => {
      const q = new Quiet();
      for (let now = 0; ; now += every) if (q.cut(0, now)) return now;
    };
    expect(cutAt(250)).toBe(6250);
    expect(cutAt(2000)).toBe(8000);
    expect(cutAt(10_000)).toBe(20_000);
    expect(cutAt(60_000)).toBe(120_000);
  });
  it('a side back on a new channel with too much never confirmed is taken as gone, nothing resent in bulk', () => {
    let now = 0;
    let sent = 0;
    const lock = new Lockstep(0, () => sent++, () => now);
    for (let t = 0; t < 300; t++) {
      if (t >= START) lock.receive({ t, c: [], a: START });
      if (lock.ready(t)) lock.step(t, []);
    }
    sent = 0;
    lock.reconnected();
    expect(lock.left).toBe(true);
    expect(sent).toBe(0);
  });
});

describe('a channel that floods', () => {
  it('is over the rate past a few hundred messages in a second, not for an honest page', () => {
    const r = new Rate();
    let over = false;
    for (let i = 0; i < 60; i++) over ||= r.over(i * 16);
    expect(over).toBe(false);
    for (let i = 0; i < 500; i++) over ||= r.over(2000);
    expect(over).toBe(true);
  });
});

describe('fingerprints that must get through (backlog 151)', () => {
  /** Two sides over a link cut while `cut.on`: what is sent meanwhile is lost. */
  const pair = () => {
    const cut = { on: false };
    const wires: Lockstep[] = [];
    const [a, b] = [0, 1].map((p) => (wires[p] = new Lockstep(p, (m) => cut.on || wires[1 - p].receive(JSON.parse(JSON.stringify(m))), () => 0)));
    return { a, b, cut };
  };

  it('a fingerprint lost in a short cut goes again on the new channel: the desync is still found', () => {
    const { a, b, cut } = pair();
    cut.on = true;
    a.check(100, 1);
    b.check(100, 2);
    cut.on = false;
    expect(a.desync).toBeNull();
    a.reconnected();
    b.reconnected();
    expect(a.desync).toBe(100);
    expect(b.desync).toBe(100);
  });

  it('two games ending at the same tick, alike: no desync; unlike: found on both sides', () => {
    const same = pair();
    same.a.ended(537, 9);
    same.b.ended(537, 9);
    expect(same.a.desync).toBeNull();
    expect(same.b.desync).toBeNull();
    const other = pair();
    other.a.ended(537, 9);
    other.b.ended(537, 8);
    expect(other.a.desync).toBe(537);
    expect(other.b.desync).toBe(537);
  });

  it('a game ended on one side only: the other finds it on running past that tick, whichever comes first', () => {
    const before = pair();
    before.a.ended(537, 9);
    expect(before.b.desync).toBeNull();
    before.b.step(536, []);
    expect(before.b.desync).toBeNull();
    before.b.step(537, []);
    expect(before.b.desync).toBe(537);
    const after = pair();
    for (let t = 530; t < 540; t++) after.b.step(t, []);
    after.a.ended(537, 9);
    expect(after.b.desync).toBe(537);
    // Ended at different ticks: found on both.
    const apart = pair();
    apart.a.ended(537, 9);
    apart.b.ended(540, 9);
    expect(apart.a.desync).toBe(537);
    expect(apart.b.desync).toBe(537);
  });

  it('the end said during a cut goes again on the new channel', () => {
    const { a, b, cut } = pair();
    cut.on = true;
    a.ended(537, 9);
    cut.on = false;
    a.reconnected();
    b.step(537, []);
    expect(b.desync).toBe(537);
  });

  it('a goodbye says why: the games seen to differ (by the other side alone), or our side taken as gone', () => {
    const lock = new Lockstep(0, () => {});
    lock.receive({ bye: 1, d: 100 });
    expect(lock.left).toBe(true);
    expect(lock.desync).toBe(100);
    let now = 0;
    const beaten = new Lockstep(0, () => {}, () => now);
    beaten.step(START, []);
    now = FORFEIT_MS; // our side ran nothing for a minute: held up, taken as gone
    beaten.receive({ bye: 1, won: 1 });
    expect(beaten.beaten).toBe(true);
    expect(beaten.desync).toBeNull();
    const plain = new Lockstep(0, () => {});
    plain.receive({ bye: 1, d: -4 });
    expect(plain.left).toBe(true);
    expect(plain.desync).toBeNull();
    // A tick far past anything played: no desync made up.
    const far = new Lockstep(0, () => {});
    far.receive({ bye: 1, d: 9_007_199_254_740_991 });
    expect(far.desync).toBeNull();
  });

  it('a page holding back its orders, pinging, cannot claim a win by forfeit; a real freeze of ours still loses (Fable 03/12)', () => {
    let now = 0;
    const held = new Lockstep(0, () => {}, () => now);
    held.step(START, []); // its orders for the next tick never come
    for (; now <= 40_000; now += 250) held.poll();
    held.receive({ bye: 1, won: 1 });
    expect(held.beaten).toBe(false);
    now = 0;
    const frozen = new Lockstep(0, () => {}, () => now);
    frozen.step(START, []);
    frozen.poll();
    now = 61_000; // the page held up a minute: the first watch back comes with the goodbye
    frozen.poll();
    frozen.receive({ bye: 1, won: 1 });
    expect(frozen.beaten).toBe(true);
    // Before any tick of ours (a host long in its waiting room): never believed.
    const early = new Lockstep(0, () => {}, () => now);
    now += 61_000;
    early.receive({ bye: 1, won: 1 });
    expect(early.beaten).toBe(false);
  });

  it('a page losing cannot claim a win by forfeit while our side plays on (Fable 03/12)', () => {
    let now = 0;
    const lock = new Lockstep(0, () => {}, () => now);
    for (let t = 0; t < 50; t++) {
      now = t * 50;
      lock.step(t, []);
    }
    lock.receive({ bye: 1, won: 1 });
    expect(lock.left).toBe(true);
    expect(lock.beaten).toBe(false);
  });
});
