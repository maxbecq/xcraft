import { describe, expect, it } from 'vitest';
import { AI } from './ai/ai';
import type { Faction } from './data';
import { START } from './net';
import { BACK_MS, groupLobbyOk, hostStalled, HOST_STALL_MS, readPrint, Hub, JOIN_MS, LAG_MS, Spoke, type GroupMessage } from './netmulti';
import { fingerprint } from './sim/fingerprint';
import { createMatch } from './sim/setup';
import type { Command } from './sim/world';

/** A seeded random number, so a failing case plays the same again. */
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

interface Link {
  latency: () => number;
  lost: () => boolean;
  /** Cut between these times (ms) for this guest: nothing passes; it is back on a new channel when the cut ends. */
  cut?: [number, number];
}
interface Options {
  /** The seats played from a page: 0 is the host; the others are AI seats, computed on every page. */
  humans: number[];
  factions: Faction[];
  link: (seat: number) => Link;
  /** A guest's page closes at this time (ms): silently, or saying goodbye. */
  closes?: { seat: number; at: number; bye: boolean };
}

/**
 * One page per human seat, each with its world, joined to the host's by a link of its own, on a shared clock. Each human
 * seat is played by an AI on its own page (the player's orders); AI seats by an AI on every page, after the bundle's
 * orders, as main.ts does; a seat handed over gets its AI on every page at the bundle's tick.
 */
function play(ticks: number, o: Options) {
  let now = 0;
  const seats = o.factions.length;
  const queue: { at: number; to: number; from: number; m: GroupMessage }[] = [];
  const cutNow = (seat: number) => {
    const c = o.link(seat).cut;
    return !!c && now >= c[0] && now < c[1];
  };
  const closed = (seat: number) => !!o.closes && o.closes.seat === seat && now >= o.closes.at;
  const wire = (from: number, to: number, m: GroupMessage) => {
    const guest = from === 0 ? to : from;
    if (cutNow(guest) || closed(guest)) return;
    if (!o.link(guest).lost()) queue.push({ at: now + o.link(guest).latency(), to, from, m: JSON.parse(JSON.stringify(m)) });
  };
  const pages = o.humans.map((seat) => {
    const world = createMatch(o.factions);
    const lock: Hub | Spoke = seat === 0 ? new Hub(o.humans.filter((s) => s !== 0), seats, (to, m) => wire(0, to, m), () => now) : new Spoke(seat, seats, o.humans, (m) => wire(seat, 0, m), () => now);
    const ais = o.factions.flatMap((_, s) => (o.humans.includes(s) ? [] : [new AI(world, s, undefined, 'normal', { seed: 42 })]));
    lock.onAi = (s) => {
      ais.push(new AI(world, s, undefined, 'normal', { seed: 42 }));
      ais.sort((a, b) => a.player - b.player);
    };
    return { seat, world, lock, me: new AI(world, seat, undefined, 'normal', { seed: 7 + seat }), ais, log: [] as [number, Command[]][], acc: 0, last: 0, period: seat === 0 ? 16 : 30 + 10 * seat };
  });
  const back = new Set<number>();
  const alive = (p: (typeof pages)[number]) => !closed(p.seat);
  while (pages.some((p) => alive(p) && p.world.tick < ticks && !(p.lock instanceof Spoke && p.lock.ended)) && now < ticks * 50 * 20) {
    now += 1;
    for (const s of o.humans) {
      const c = o.link(s).cut;
      if (c && !back.has(s) && now >= c[1]) {
        back.add(s);
        const host = pages[0].lock as Hub;
        host.reconnected(s);
        (pages.find((p) => p.seat === s)!.lock as Spoke).reconnected();
      }
    }
    if (o.closes?.bye && now === o.closes.at) (pages[0].lock as Hub).receive(o.closes.seat, { bye: 1 });
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= now) {
      const { to, from, m } = queue.shift()!;
      const page = pages.find((p) => p.seat === to)!;
      if (!alive(page)) continue;
      if (page.lock instanceof Hub) page.lock.receive(from, m);
      else page.lock.receive(m);
    }
    for (const p of pages) {
      if (!alive(p) || now - p.last < p.period) continue;
      p.acc += now - p.last;
      p.last = now;
      p.lock.poll();
      while (p.acc >= 50 && p.world.tick < ticks && p.lock.ready(p.world.tick)) {
        // The bundle first (it may hand a seat to an AI at this tick), then every AI, in seat order.
        const net = p.lock.step(p.world.tick, p.me.think());
        const cmds = [...net, ...p.ais.flatMap((ai) => ai.think())];
        if (p.world.tick % 100 === 0) p.lock.check(p.world.tick, fingerprint(p.world));
        if (cmds.length) p.log.push([p.world.tick, cmds]);
        p.world.step(cmds);
        p.acc -= 50;
      }
      p.acc = Math.min(p.acc, 50);
    }
  }
  return pages;
}

const steady: Link = { latency: () => 30, lost: () => false };

describe('group lockstep, a host and its guests', () => {
  const ticks = 1200; // a minute of play
  it('keeps three pages identical, with an AI seat computed on each, over links that jitter, lose and get cut', () => {
    const r = rng(5);
    const links: Record<number, Link> = {
      1: { latency: () => 60 + r() * 200, lost: () => r() < 0.15 },
      2: { latency: () => 40, lost: () => false, cut: [12_000, 19_000] },
    };
    const pages = play(ticks, { humans: [0, 1, 2], factions: ['humains', 'isdaris', 'z', 'dieux'], link: (s) => links[s] ?? steady });
    for (const p of pages) expect(p.world.tick).toBe(ticks);
    const [a, ...rest] = pages;
    for (const p of rest) expect(p.log).toEqual(a.log);
    for (const p of rest) expect(fingerprint(p.world)).toBe(fingerprint(a.world));
    // Every seat did play: the three humans through the network, the fourth as an AI on every page.
    const given = a.log.flatMap(([, cmds]) => cmds);
    for (const seat of [0, 1, 2, 3]) expect(given.some((c) => c.player === seat && c.kind === 'train'), `seat ${seat}`).toBe(true);
    expect((a.lock as Hub).desync).toBeNull();
    for (const p of rest) expect((p.lock as Spoke).desync).toBeNull();
  });

  it('two humans and two AIs, four seats, on a steady link', () => {
    const pages = play(600, { humans: [0, 3], factions: ['z', 'humains', 'dieux', 'isdaris'], link: () => steady });
    expect(pages[1].log).toEqual(pages[0].log);
    expect(fingerprint(pages[1].world)).toBe(fingerprint(pages[0].world));
  });

  for (const bye of [true, false])
    it(`hands a guest that ${bye ? 'leaves' : 'falls silent'} to an AI on every page, at the same tick`, () => {
      const at = 20_000;
      const pages = play(ticks, { humans: [0, 1, 2], factions: ['humains', 'isdaris', 'z'], link: () => steady, closes: { seat: 2, at, bye } });
      const [host, guest] = pages;
      expect(host.world.tick).toBe(ticks);
      expect(guest.world.tick).toBe(ticks);
      expect(guest.log).toEqual(host.log);
      expect(fingerprint(guest.world)).toBe(fingerprint(host.world));
      expect((host.lock as Hub).has(2)).toBe(false);
      // Played on after the handover, by the AI now in its seat: orders of seat 2 well past the time it left.
      const ticksOf = (seat: number) => host.log.filter(([, c]) => c.some((x) => x.player === seat)).map(([t]) => t);
      const after = (at + (bye ? 0 : LAG_MS)) / 50;
      expect(ticksOf(2).some((t) => t > after + 100)).toBe(true);
      expect(host.ais.map((a) => a.player)).toEqual([2]);
      expect(guest.ais.map((a) => a.player)).toEqual([2]);
    });

  it('lets go of a guest whose game differs from the host (or who says so falsely): the others play on', () => {
    const sent: [number, GroupMessage][] = [];
    const hub = new Hub([1, 2], 3, (s, m) => sent.push([s, m]), () => 0);
    hub.check(100, 1234);
    hub.receive(1, { h: 100, v: 1234 });
    hub.receive(2, { h: 100, v: 999 });
    expect(hub.has(1)).toBe(true);
    expect(hub.has(2)).toBe(false);
    expect(sent.filter(([, m]) => 'out' in m)).toEqual([[2, { out: 'desync' }]]);
    const spoke = new Spoke(2, 3, [0, 1, 2], () => {}, () => 0);
    spoke.receive({ out: 'desync' });
    expect(spoke.ended).toBe('desync');
  });

  it('sends its last fingerprints again on a new channel', () => {
    const sent: GroupMessage[] = [];
    const spoke = new Spoke(1, 2, [0, 1], (m) => sent.push(m), () => 0);
    spoke.check(100, 7);
    sent.length = 0;
    spoke.reconnected();
    expect(sent.filter((m) => 'h' in m)).toEqual([{ h: 100, v: 7 }]);
  });

  it('a guest makes an AI once per seat, and never for the host', () => {
    const made: number[] = [];
    const spoke = new Spoke(1, 3, [0, 1, 2], () => {}, () => 0);
    spoke.onAi = (s) => made.push(s);
    spoke.receive({ T: START, c: [], ai: [0], a: START });
    spoke.receive({ T: START, c: [], ai: [2, 2], a: START });
    expect(spoke.rejected).toBe(2);
    spoke.receive({ T: START, c: [], ai: [2], a: START });
    spoke.receive({ T: START + 1, c: [], ai: [2], a: START });
    for (let t = 0; t <= START + 1; t++) spoke.step(t, []);
    expect(made).toEqual([2]);
  });

  it('a guest refuses a hand-over of a seat that was never a human one', () => {
    const spoke = new Spoke(1, 3, [0, 1], () => {}, () => 0);
    spoke.receive({ T: START, c: [], ai: [2], a: START });
    expect(spoke.rejected).toBe(1);
  });

  it('a guest takes only the echoes of its own pings, and ends with a host that never confirms its orders', () => {
    let now = 0;
    const spoke = new Spoke(1, 2, [0, 1], () => {}, () => now);
    const before = spoke.delay;
    spoke.receive({ q: -700 });
    expect(spoke.delay).toBe(before);
    expect(spoke.rejected).toBe(1);
    for (let t = 0; t < 400 && !spoke.ended; t++) {
      if (t >= START) spoke.receive({ T: t, c: [], ai: [], a: START });
      if (spoke.ready(t)) spoke.step(t, []);
      now += 50;
      spoke.poll();
    }
    expect(spoke.ended).toBe('host-left');
  });

  it('checks a resend like a first copy: a malformed one is no sign of life', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    hub.receive(1, { t: START, c: [], a: START });
    now = 500;
    hub.receive(1, { t: START, c: 'junk', a: START });
    expect(hub.rejected).toBe(1);
    expect(hub.heardOf(1)).toBe(0);
    const spoke = new Spoke(1, 2, [0, 1], () => {}, () => now);
    now = 0;
    spoke.receive({ T: START, c: [], ai: [], a: START });
    now = 500;
    spoke.receive({ T: START, c: [{ player: 9, kind: 'stop', ids: [] }], ai: [], a: START });
    spoke.receive({ bye: 'now' });
    expect(spoke.rejected).toBe(2);
    expect(spoke.heard).toBe(0);
    expect(spoke.ended).toBeNull();
  });

  it('a message nested too deep to be written out is refused, not thrown on', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 120_000; i++) deep = [deep];
    const hub = new Hub([1], 2, () => {}, () => 0);
    expect(() => hub.receive(1, { p: 1, deep })).not.toThrow();
    expect(hub.rejected).toBe(1);
  });

  it('a guest back on a new channel sends its unconfirmed orders a few dozen at a time', () => {
    let now = 0;
    const sent: GroupMessage[] = [];
    const spoke = new Spoke(1, 2, [0, 1], (m) => sent.push(m), () => now);
    for (let t = 0; t < 200; t++) {
      if (t >= START) spoke.receive({ T: t, c: [], ai: [], a: START });
      if (spoke.ready(t)) spoke.step(t, []);
    }
    sent.length = 0;
    spoke.reconnected();
    expect(sent.filter((m) => 't' in m).length).toBe(64);
  });

  it('a guest gone to the background is waited for the whole minute before an AI takes its seat (Codex 30/11)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.receive(1, { away: 1 });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    for (; now < 40_000; now += 250) hub.poll();
    expect(hub.has(1)).toBe(true); // past the thirty seconds a guest is otherwise given
    expect(hub.waiting()[0].left).toBe(20);
    for (; now < 63_000; now += 250) hub.poll();
    expect(hub.has(1)).toBe(false);
  });

  it('a guest waits for a slow host to load and wait on a seat that never comes, before giving up (qualité 01/12)', () => {
    // Linked at 0, the host's page loads 35 s, then waits 60 s on a seat, then a few seconds to be sure.
    expect(hostStalled(100_000, 0, false)).toBe(false);
    expect(hostStalled(JOIN_MS + HOST_STALL_MS + 1, 0, false)).toBe(true);
    // Its match under way: the usual wait.
    expect(hostStalled(HOST_STALL_MS + 1, 0, true)).toBe(true);
    expect(hostStalled(HOST_STALL_MS - 1, 0, true)).toBe(false);
  });

  it('an order cut in parts goes whole or not at all: the next one never passes for its rest (Codex 01/12)', () => {
    const sent: GroupMessage[] = [];
    const spoke = new Spoke(1, 2, [0, 1], (m) => sent.push(m), () => 0);
    const stops = Array.from({ length: 255 }, () => ({ player: 1, kind: 'stop', ids: [1] }) as Command);
    spoke.step(0, [...stops, { player: 1, kind: 'move', ids: Array.from({ length: 800 }, (_, i) => 100 + i), x: 5000, y: 5000 } as Command]);
    const parts = sent.flatMap((m) => ('t' in m ? m.c : []));
    expect(parts.some((c) => c.kind === 'move')).toBe(false);
    expect(spoke.rejected).toBe(1);
  });

  it('parts grown past the units of one order are dropped whole, never run by their tail alone (Codex 01/12)', () => {
    const hub = new Hub([1], 2, () => {}, () => 0);
    for (let t = 0; t < START; t++) hub.step(t, []);
    const part = (from: number, n: number, more?: 1) => ({ player: 1, kind: 'move', ids: Array.from({ length: n }, (_, i) => from + i), x: 5, y: 5, ...(more ? { more } : {}) });
    hub.receive(1, { t: START, c: [part(0, 300, 1)], a: START });
    hub.receive(1, { t: START + 1, c: [part(300, 300, 1)], a: START });
    hub.receive(1, { t: START + 2, c: [part(600, 300, 1)], a: START });
    hub.receive(1, { t: START + 3, c: [part(900, 300)], a: START });
    const ran: Command[] = [];
    for (let t = START; t < START + 4; t++) {
      expect(hub.ready(t)).toBe(true);
      ran.push(...hub.step(t, []));
    }
    expect(ran).toEqual([]);
  });

  it('eight human seats each giving all a tick may carry: the bundle still crosses in one message (4 v 4)', () => {
    const sent: GroupMessage[] = [];
    const guests = [1, 2, 3, 4, 5, 6, 7];
    const hub = new Hub(guests, 8, (_, m) => sent.push(m), () => 0);
    const stops = (player: number) => Array.from({ length: 32 }, (_, i) => ({ player, kind: 'stop', ids: Array.from({ length: 12 }, (_, k) => 100_000 + i * 12 + k) }) as Command);
    // What a seat may send for one tick: as many of them as its share holds.
    const full = (player: number) => {
      const c: Command[] = [];
      for (const x of stops(player)) if (JSON.stringify([...c, x]).length <= 1_800) c.push(x);
      return c;
    };
    let t = 0;
    for (; t < START; t++) hub.step(t, []);
    const ran: Command[] = [];
    for (let k = 0; k < 12; k++, t++) {
      for (const g of guests) hub.receive(g, { t, c: full(g), a: START });
      expect(hub.ready(t), `tick ${t}`).toBe(true);
      ran.push(...hub.step(t, full(0)));
    }
    const biggest = Math.max(...sent.map((m) => new TextEncoder().encode(JSON.stringify(m)).length));
    expect(biggest).toBeGreaterThan(13_000); // near full: eight shares
    expect(biggest).toBeLessThan(16_300);
    // Every seat's orders made it into the bundles (the host's own too, once its delay is past).
    for (let p = 0; p < 8; p++) expect(ran.some((c) => c.player === p), `seat ${p}`).toBe(true);
  });

  it('parts are joined by their fields whatever their order, and a broken chain runs no part of it (Codex 01/12)', () => {
    const hub = new Hub([1], 2, () => {}, () => 0);
    for (let t = 0; t < START; t++) hub.step(t, []);
    const ids = (from: number) => Array.from({ length: 350 }, (_, i) => from + i);
    hub.receive(1, { t: START, c: [{ player: 1, kind: 'move', ids: ids(0), x: 5, y: 5, more: 1 }], a: START });
    hub.receive(1, { t: START + 1, c: [{ player: 1, kind: 'move', ids: ids(350), y: 5, x: 5 }], a: START });
    hub.receive(1, { t: START + 2, c: [{ player: 1, kind: 'move', ids: ids(700), x: 5, y: 5, more: 1 }], a: START });
    hub.receive(1, { t: START + 3, c: [{ player: 1, kind: 'move', ids: ids(1050), x: 9, y: 9 }], a: START });
    const ran: Command[] = [];
    for (let t = START; t < START + 4; t++) {
      expect(hub.ready(t)).toBe(true);
      ran.push(...hub.step(t, []));
    }
    expect(ran.map((c) => c.ids.length)).toEqual([700]);
    expect(hub.rejected).toBeGreaterThan(0); // dropped, and said so
  });

  it('a deadline seen passed before this page froze is confirmed only after the time to come back (Codex 01/12)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    for (; now <= LAG_MS + 250; now += 250) hub.poll();
    now += 5_000; // frozen; its orders wait to be read
    hub.poll();
    expect(hub.has(1)).toBe(true);
  });

  it('a host held up again and again still lets go of a seat really gone (Fable 01/12)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    // A jolt of 2 s every 8 s, polls on time between.
    for (let i = 0; hub.has(1) && now < 300_000; i++) {
      now += i % 32 === 31 ? 2000 : 250;
      hub.poll();
    }
    expect(hub.has(1)).toBe(false);
    expect(now).toBeLessThan(LAG_MS + 3 * BACK_MS + 10_000);
  });

  it('jolts before the deadline spend none of its rearms: a freeze after it still gives the time to come back (Fable 01/12)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    hub.poll();
    for (let i = 0; i < 2; i++) {
      now += 2000;
      hub.poll();
    }
    for (; now <= LAG_MS + 250; now += 250) hub.poll();
    now += 20_000; // frozen; its orders wait to be read
    hub.poll();
    expect(hub.has(1)).toBe(true);
  });

  it('a deadline passed once is not confirmed against the minute given since (Codex 01/12)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    for (; now <= 30_250; now += 250) hub.poll();
    hub.receive(1, { away: 1 });
    hub.receive(1, { away: 0 });
    now = 60_250; // this page suspended meanwhile
    hub.poll();
    expect(hub.has(1)).toBe(true);
  });

  it('a guest back from the background keeps the minute of the wait under way (Codex 01/12)', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    hub.receive(1, { t: START, c: [], a: START });
    hub.receive(1, { away: 1 });
    hub.ready(START);
    hub.step(START, []);
    hub.ready(START + 1);
    for (; now < 45_000; now += 250) hub.poll();
    hub.receive(1, { away: 0 });
    for (; now < 50_000; now += 250) hub.poll();
    expect(hub.has(1)).toBe(true); // back in the foreground, its orders on their way: not let go at once
    expect(hub.awayOf(1)).toBe(true); // the absence watch gives it the same minute
    hub.receive(1, { t: START + 1, c: [], a: START });
    expect(hub.ready(START + 1)).toBe(true);
    // The next wait is a foreground one: thirty seconds.
    hub.step(START + 1, []);
    hub.ready(START + 2);
    const from = now;
    for (; now < from + LAG_MS + 2_000; now += 250) hub.poll();
    expect(hub.has(1)).toBe(false);
  });

  it('eight hundred units moved: cut to cross, joined again into one order on every page (Codex 01/12)', () => {
    let now = 0;
    const toGuest: GroupMessage[] = [];
    const toHost: GroupMessage[] = [];
    const hub = new Hub([1], 2, (_, m) => toGuest.push(m), () => now);
    const spoke = new Spoke(1, 2, [0, 1], (m) => toHost.push(m), () => now);
    const ids = Array.from({ length: 800 }, (_, i) => 100 + i);
    const ran: Command[][] = [];
    const guestRan: Command[][] = [];
    for (let t = 0; t < START + 20; t++, now += 50) {
      const given = t === 2 ? [{ player: 1, kind: 'move', ids, x: 5000, y: 5000 } as Command] : [];
      for (const m of toHost.splice(0)) hub.receive(1, m);
      if (hub.ready(t)) ran.push(hub.step(t, []));
      for (const m of toGuest.splice(0)) spoke.receive(m);
      if (spoke.ready(t)) guestRan.push(spoke.step(t, given));
      else spoke.step(t, given);
    }
    const orders = ran.flat();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toEqual({ player: 1, kind: 'move', ids, x: 5000, y: 5000 });
    expect(guestRan.flat()).toEqual(orders);
  });

  it('two hundred units moved go as one order, as in a duel: one formation, not two crowded halves (Codex 30/11)', () => {
    const sent: GroupMessage[] = [];
    const spoke = new Spoke(1, 2, [0, 1], (m) => sent.push(m), () => 0);
    const ids = Array.from({ length: 200 }, (_, i) => 1000 + i);
    spoke.step(0, [{ player: 1, kind: 'move', ids, x: 5000, y: 5000 } as Command]);
    const orders = sent.flatMap((m) => ('t' in m ? m.c : []));
    expect(orders).toHaveLength(1);
    expect(orders[0].ids).toHaveLength(200);
  });

  it('refuses messages too big or not quite of their kind', () => {
    const hub = new Hub([1], 2, () => {}, () => 0);
    hub.receive(1, { bye: 'yes' });
    hub.receive(1, { p: 1, pad: 'x'.repeat(20_000) });
    expect(hub.rejected).toBe(2);
    expect(hub.has(1)).toBe(true);
    const spoke = new Spoke(1, 2, [0, 1], () => {}, () => 0);
    spoke.receive({ T: START, c: [], ai: [], a: START, pad: 'x'.repeat(20_000) });
    expect(spoke.ready(START)).toBe(false);
  });

  it('lets go of a guest that never confirms the bundles (they would pile up)', () => {
    const hub = new Hub([1], 2, () => {}, () => 0);
    let t = 0;
    for (; t < START; t++) hub.step(t, []);
    for (; t < START + 300; t++) {
      hub.receive(1, { t, c: [], a: START });
      if (!hub.ready(t)) break;
      hub.step(t, []);
    }
    expect(hub.has(1)).toBe(true);
    hub.poll();
    expect(hub.has(1)).toBe(false);
  });

  it('does not let go, at the deadline, of a seat whose orders came since the last try to seal', () => {
    let now = 0;
    const hub = new Hub([1, 2], 3, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    expect(hub.ready(START)).toBe(false); // both missing
    hub.receive(1, { t: START, c: [], a: START });
    for (; now < LAG_MS * 3; now += 250) hub.poll();
    expect(hub.has(1)).toBe(true);
    expect(hub.has(2)).toBe(false);
  });

  it('a host asleep half a minute gives its guests ten seconds to call again; a seat really gone is still let go (Fable 29/11)', () => {
    const back = (after: number | null, other: number | null = null, asleep = LAG_MS + 1000) => {
      let now = 0;
      const hub = new Hub([1, 2], 3, () => {}, () => now);
      for (let t = 0; t < START; t++) hub.step(t, []);
      for (const s of [1, 2]) hub.receive(s, { t: START, c: [], a: START });
      hub.ready(START);
      hub.step(START, []);
      for (; now < 1000; now += 250) hub.poll();
      hub.ready(START + 1);
      now += asleep; // asleep: nothing waits to be read, the guests cut and call again
      const woke = now;
      for (; now < woke + 15_000; now += 250) {
        for (const [seat, at] of [[1, after], [2, other]] as const)
          if (at !== null && now - woke === at) {
            hub.reconnected(seat);
            hub.receive(seat, { t: START + 1, c: [], a: START });
          }
        hub.ready(START + 1);
        hub.poll();
      }
      return [hub.has(1), hub.has(2)];
    };
    expect(back(4000)).toEqual([true, false]); // seat 1 back after 4 s keeps its seat; seat 2 never back, let go
    expect(back(2000, 4000)).toEqual([true, true]); // both call again within 2 to 4 s: nobody let go
    expect(back(null)).toEqual([false, false]);
    // Awake just before the deadline, which a poll on time then notes: still ten seconds from the waking.
    expect(back(4000, 8000, LAG_MS - 500)).toEqual([true, true]);
    expect(back(4000, null, LAG_MS - 500)).toEqual([true, false]);
  });

  it('a slow poll stretches no deadline: a seat gone is let go two polls past it (Codex 29/11)', () => {
    const goneAt = (every: number) => {
      let now = 0;
      const hub = new Hub([1], 2, () => {}, () => now);
      for (let t = 0; t < START; t++) hub.step(t, []);
      hub.receive(1, { t: START, c: [], a: START });
      hub.ready(START);
      hub.step(START, []);
      hub.ready(START + 1);
      for (; hub.has(1); now += every) hub.poll();
      return now - every;
    };
    expect(goneAt(250)).toBeLessThanOrEqual(LAG_MS + 1500);
    // A poll that slow counts as coming back from an absence: ten seconds more, once, never without bound.
    expect(goneAt(2000)).toBeLessThanOrEqual(LAG_MS + 4000 + BACK_MS);
    // A passing seen is seen again after each of two absences at most (Fable 01/12): two polls more, still bounded.
    expect(goneAt(10_000)).toBeLessThanOrEqual(LAG_MS + 40_000);
  });

  it('a host held up itself for half a minute lets go of nobody: the orders waiting are read first (Fable 29/11)', () => {
    let now = 0;
    const hub = new Hub([1, 2], 3, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    for (const s of [1, 2]) hub.receive(s, { t: START, c: [], a: START });
    hub.ready(START);
    hub.step(START, []);
    hub.poll();
    expect(hub.ready(START + 1)).toBe(false);
    now += LAG_MS + 1000; // the page frozen; its first polls back (piled up) come before the messages are read
    for (let i = 0; i < 5; i++) hub.poll();
    expect(hub.has(1)).toBe(true);
    expect(hub.has(2)).toBe(true);
    for (const s of [1, 2]) hub.receive(s, { t: START + 1, c: [], a: START });
    now += 2000;
    hub.poll();
    expect(hub.has(1)).toBe(true);
    expect(hub.has(2)).toBe(true);
  });

  it('waits longer for a page still loading than for one gone quiet, then hands it over', () => {
    let now = 0;
    const hub = new Hub([1], 2, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    expect(hub.ready(START)).toBe(false);
    const pass = (until: number, every = 250) => {
      for (; now < until; now += every) hub.poll();
    };
    pass(LAG_MS + 2000);
    expect(hub.has(1)).toBe(true); // never started: up to JOIN_MS
    expect(hub.waiting()).toEqual([{ seat: 1, started: false, left: (JOIN_MS - LAG_MS - 2000) / 1000 }]);
    pass(JOIN_MS + 1000);
    expect(hub.has(1)).toBe(true); // noted at the deadline, decided a second later
    pass(JOIN_MS + 2000);
    expect(hub.has(1)).toBe(false);
    expect(hub.ready(START)).toBe(true);
    const handed: number[] = [];
    hub.onAi = (s) => handed.push(s);
    hub.step(START, []);
    expect(handed).toEqual([1]);
  });

  it('a guest that sends only orders for another seat is waited for, then handed to an AI: the others play on', () => {
    let now = 0;
    const out: [number, GroupMessage][] = [];
    const hub = new Hub([1, 2], 3, (s, m) => out.push([s, m]), () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    for (const s of [1, 2]) hub.receive(s, { t: START, c: [], a: START });
    expect(hub.ready(START)).toBe(true);
    hub.step(START, []);
    hub.receive(1, { t: START + 1, c: [], a: START });
    expect(hub.ready(START + 1)).toBe(false); // seat 2's orders are missing: the match waits for it
    for (; now < LAG_MS + 2000; now += 250) {
      hub.receive(2, { t: START + 1, c: [{ player: 1, kind: 'stop', ids: [5] }], a: START }); // again and again
      hub.poll();
    }
    expect(hub.has(2)).toBe(false);
    expect(out.some(([s, m]) => s === 2 && 'out' in m)).toBe(true); // its page is told
    expect(hub.ready(START + 1)).toBe(true);
    expect(hub.step(START + 1, [])).toEqual([]); // none of its orders ran
  });

  it('lets go only of the seat still missing, not one that was late a moment while the match waited', () => {
    let now = 0;
    const hub = new Hub([1, 2], 3, () => {}, () => now);
    for (let t = 0; t < START; t++) hub.step(t, []);
    for (const s of [1, 2]) hub.receive(s, { t: START, c: [], a: START });
    expect(hub.ready(START)).toBe(true);
    hub.step(START, []);
    // Tick START+1: both late at first; seat 1's orders then come, seat 2's never.
    expect(hub.ready(START + 1)).toBe(false);
    hub.receive(1, { t: START + 1, c: [], a: START });
    for (; now < 3000; now += 250) hub.poll();
    expect(hub.ready(START + 1)).toBe(false);
    expect(hub.waiting().map((w) => w.seat)).toEqual([2]);
    for (; now < LAG_MS + 2000; now += 250) hub.poll();
    expect(hub.has(1)).toBe(true);
    expect(hub.has(2)).toBe(false);
    expect(hub.ready(START + 1)).toBe(true);
  });

  it('takes from a guest only orders for its own seat, within bounds', () => {
    const sent: [number, GroupMessage][] = [];
    const hub = new Hub([1], 2, (s, m) => sent.push([s, m]), () => 0);
    for (let t = 0; t < START; t++) hub.step(t, []);
    // An order for another seat, or naming none, refuses the whole message; so do a huge or malformed batch.
    hub.receive(1, { t: START, c: [{ player: 0, kind: 'stop', ids: [5] }], a: START });
    hub.receive(1, { t: START, c: [{ player: 1, kind: 'stop', ids: [5] }, { kind: 'stop', ids: [6] }], a: START });
    hub.receive(1, { t: START + 1, c: Array.from({ length: 40 }, () => ({ player: 1, kind: 'stop', ids: [5] })), a: START });
    hub.receive(1, { t: START + 1, c: [{ player: 1, kind: 'nuke', ids: [] }], a: START });
    hub.receive(1, { t: 1e9, c: [], a: START });
    expect(hub.rejected).toBe(5);
    expect(hub.ready(START)).toBe(false); // nothing taken for that tick yet: the host waits for the seat
    hub.receive(1, { t: START, c: [{ player: 1, kind: 'stop', ids: [5] }], a: START });
    expect(hub.rejected).toBe(5);
    expect(hub.ready(START)).toBe(true);
    expect(hub.step(START, [])).toEqual([{ player: 1, kind: 'stop', ids: [5] }]);
    expect(sent.some(([s, m]) => s === 1 && 'T' in m && m.T === START)).toBe(true);
  });

  it('an honest guest\'s orders, cut in parts or not, all name its seat: the host takes every one', () => {
    const toHost: GroupMessage[] = [];
    const spoke = new Spoke(3, 4, [0, 1, 2, 3], (m) => toHost.push(m), () => 0);
    const hub = new Hub([3], 4, () => {}, () => 0);
    const big = Array.from({ length: 1200 }, (_, i) => 100 + i);
    // One of each kind a player gives often, an order bigger than a share (cut), and orders written without a seat
    // (the page names the seat itself).
    spoke.step(0, [
      { player: 3, kind: 'move', ids: big, x: 5000, y: 5000 } as Command,
      { player: 3, kind: 'stop', ids: [1] } as Command,
      { kind: 'attack', ids: [2], x: 10, y: 10, target: 9 } as unknown as Command,
      { player: 0, kind: 'stop', ids: [4] } as Command,
    ]);
    for (let t = 1; t < 12; t++) spoke.step(t, []);
    for (let t = 0; t < START; t++) hub.step(t, []);
    let sent = 0;
    for (const m of toHost) if ('t' in m) {
      hub.receive(3, m);
      sent += (m as { c: unknown[] }).c.length;
    }
    expect(spoke.rejected).toBe(0); // every order left (none refused on its way out)
    expect(sent).toBeGreaterThan(4); // the big order went in parts
    expect(hub.rejected).toBe(0);
  });

  it('a guest refuses a bundle naming a seat outside the match', () => {
    const spoke = new Spoke(1, 2, [0, 1], () => {}, () => 0);
    spoke.receive({ T: START, c: [{ player: 3, kind: 'stop', ids: [1] }], ai: [], a: START });
    spoke.receive({ T: START, c: [], ai: [5], a: START });
    expect(spoke.rejected).toBe(2);
    expect(spoke.ready(START)).toBe(false);
  });
});

describe('group waiting room messages', () => {
  const seats = [
    { control: 'host', faction: 'humains', team: 0 },
    { control: 'net', faction: 'z', team: 1 },
    { control: 'hard', faction: 'dieux', team: 2 },
    { control: 'none', faction: 'isdaris', team: 3 },
    { control: 'none', faction: 'humains', team: 4 },
    { control: 'net', faction: 'z', team: 5 },
    { control: 'none', faction: 'dieux', team: 6 },
    { control: 'easy', faction: 'isdaris', team: 7 },
  ];
  it('are checked for shape', () => {
    expect(groupLobbyOk({ setup: { seats, map: 'origine-remastered' }, you: 1 })).toBe(true);
    expect(groupLobbyOk({ setup: { seats: seats.slice(0, 6), map: 'origine-remastered' }, you: 1 })).toBe(false); // eight seats, always (an older build's six too)
    expect(groupLobbyOk({ setup: { seats: [...seats.slice(0, 7), { ...seats[7], team: 8 }], map: 'origine-remastered' }, you: 5 })).toBe(false);
    expect(groupLobbyOk({ setup: { seats, map: 'origine-remastered' }, you: 7 })).toBe(true);
    expect(groupLobbyOk({ setup: { seats, map: 'origine-remastered' }, you: 8 })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1,hard.dieux.0,net.z.1,easy.isdaris.0,net.dieux.1', map: 'trois-contre-trois', seed: 5, seat: 5, key: 'abcdefghijk2' }, id: 1 })).toBe(true);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1,hard.dieux.0,net.z.1,easy.isdaris.0,net.dieux.1,net.z.0,net.z.1', map: 'quatre', seed: 5, seat: 7, key: 'abcdefghijk2' }, id: 1 })).toBe(true);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1,hard.dieux.0,net.z.1,easy.isdaris.0,net.dieux.1,net.z.0,net.z.1,net.z.0', map: 'quatre', seed: 5, seat: 5, key: 'abcdefghijk2' }, id: 1 })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1', map: 'quatre', seed: 5, seat: 8, key: 'abcdefghijk2' }, id: 1 })).toBe(false);
    expect(groupLobbyOk({ setup: { seats: [...seats.slice(0, 7), { control: 'evil', faction: 'z', team: 0 }], map: 'origine-remastered' }, you: 1 })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1,hard.dieux.2', map: 'origine-remastered', seed: 5, seat: 1, key: 'abcdefghijk2' }, id: 1 })).toBe(true);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1&x=1', map: 'origine-remastered', seed: 5, seat: 1, key: 'abcdefghijk2' }, id: 1 })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1', map: '../x', seed: 5, seat: 1, key: 'abcdefghijk2' }, id: 1 })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1', map: 'origine-remastered', seed: 5, seat: 1 }, id: 1 })).toBe(false); // no key
    expect(groupLobbyOk({ hi: '', v: 'x' })).toBe(false); // a page with no id would hold a seat for nobody
    // A greeting hidden in another kind: checked as that kind, then read as a greeting (qualité 01/12).
    expect(groupLobbyOk({ setup: { seats, map: 'origine-remastered' }, you: 0, hi: '', v: 'x' })).toBe(false);
    expect(groupLobbyOk({ camp: 'z', hi: '', v: 'x' })).toBe(false);
    expect(groupLobbyOk({ go: { p: 'net.humains.0,net.z.1', map: 'origine-remastered', seed: 5, seat: 1, key: 'abcdefghijk2' }, id: 1, v: 'x' })).toBe(false);
    expect(groupLobbyOk({ hi: 'abc', v: 'x' })).toBe(true);
    expect(groupLobbyOk({ v: 'x' })).toBe(true);
    expect(readPrint('https://x/?groupe=ABCDEF&h=0123456789abcdef')).toBe('0123456789abcdef');
    expect(readPrint('https://x/?groupe=ABCDEF&h=0123')).toBe('?'); // cut short: no print the host can prove, never « none »
    expect(readPrint('ABCDEF')).toBeNull();
    expect(groupLobbyOk({ camp: 'z' })).toBe(true);
    expect(groupLobbyOk({ camp: '<b>' })).toBe(false);
    expect(groupLobbyOk({ nothing: 1 })).toBe(false);
  });
});
