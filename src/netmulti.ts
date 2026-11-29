import Peer, { type DataConnection } from 'peerjs';
import { MAX_MAP_ID } from './mapcheck';
import { commandOk, DIRECT_MS, every, int, isRecord, MAX_DELAY, MIN_DELAY, NO_DIRECT, NO_SERVER, sendOn, SILENCE_MS, START, VERSION } from './net';
import { MAX_IDS } from './sim/validate';
import type { Command } from './sim/world';

/**
 * Network games of 2 to 4 seats, humans and AIs mixed (docs/reseau-multi.md). The host's page is the hub: every guest
 * sends it its orders for each tick; once it holds every human seat's orders for a tick, it seals them into that tick's
 * bundle, runs it and sends it to every guest, which runs the tick only once the bundle is in. AI seats are computed on
 * every page, after the bundle's orders, from the same seed; a seat left (on purpose, or too long silent) is handed to
 * an AI by a mark in the next bundle, so every page makes that AI at the same tick.
 *
 * `Hub` (the host) and `Spoke` (a guest) are the protocol alone, testable over a fake link; `connectGroup` plugs them
 * into PeerJS. The two-player mode (net.ts) is untouched.
 */

/** Seats in a group game. */
export const MAX_SEATS = 4;
/** Each seat's orders for one tick, and one order, within these (bytes): a bundle of four stays under PeerJS's 16 300. */
const BATCH_BYTES = 3_000;
const ORDER_BYTES = 1_000;
/** Orders in one seat's tick: well above anything a player can give. */
const MAX_ORDERS = 32;
/** How far ahead of the first missing tick orders may be: a delay, plus what loss may leave out. */
const WINDOW = 8 * MAX_DELAY;
/**
 * The host waits this long on a seat whose orders hold the match before handing it to an AI: longer while that seat's
 * match has not started (its page may still be loading, or never came).
 */
export const LAG_MS = 30_000;
export const JOIN_MS = 60_000;
/** Waits shorter than this go unsaid. */
const QUIET_MS = 2000;
/**
 * PeerJS refuses to send a JSON message this big or bigger: nothing honest comes in larger. PeerJS hands over the
 * decoded object, not its bytes: the check is on the object written out again (the same JSON, as every message is).
 */
const MAX_MESSAGE = 16_300;
/** A guest's own orders waiting for a free tick, at most (more is a flood: refused). */
const MAX_HELD = 8 * 32;
/** Messages of one channel waiting to be read, at most (a resend after a cut is a few dozen). */
const MAX_WAITING = 512;
/**
 * A guest in the match, linked to the host, gets no bundle for this long (the host waits on another seat for
 * JOIN_MS at most, then goes on): the host no longer runs the match, which ends for this page.
 */
export const HOST_STALL_MS = 90_000;

const encoder = new TextEncoder();
const bytes = (v: unknown) => encoder.encode(JSON.stringify(v)).length;

/** One tick's orders as the host sealed them, and the seats handed to an AI from that tick on. */
export interface Bundle {
  c: Command[];
  ai: number[];
}

/**
 * Guest to host: `t` its orders for tick t (`a`: the first bundle it still misses), `h`/`v` a fingerprint, `p` a ping,
 * `bye` leaving. Host to guest: `T` the bundle of tick T (`a`: the first tick of that guest's orders the host misses),
 * `q` a ping's echo, `bye` the host left, `out` the seat was handed to an AI (why: too late, or its game no longer the
 * host's). Connection: `hi` (guest: its page, seat, a challenge, build); `ch`/`pf` (host: its challenge, and its proof of
 * the seat's key on the guest's); `pr` (guest: its proof on the host's); `ok` (host: taken in, with the host page's own
 * id); `no` (host: turned away, why).
 */
export type GroupMessage =
  | { t: number; c: Command[]; a: number }
  | { T: number; c: Command[]; ai: number[]; a: number }
  | { h: number; v: number }
  | { p: number; a: number }
  | { q: number }
  | { bye: 1 }
  | { out: OutWhy }
  | { hi: string; seat: number; n: string; v: string }
  | { ch: string; pf: string }
  | { pr: string }
  | { ok: string }
  | { no: NoWhy };
/** Why a seat was handed to an AI: it left, it was waited on too long, or its game was not the host's any more. */
export type OutWhy = 'left' | 'late' | 'desync';
/** Why the host turned a page away: another build, no such seat (or no key for it), a seat another page holds, or let go. */
export type NoWhy = 'version' | 'seat' | 'taken' | OutWhy;

/** A random word: a page's id, a challenge. */
const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');
const nonceOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{16}$/.test(v);
/**
 * Proof of a seat's key for a challenge, without the key: each side proves it holds it on the other's challenge (`side`
 * keeps the two proofs apart), so neither a page squatting the code nor a stranger ever learns it.
 */
export async function proof(key: string, challenge: string, side: 'h' | 'g'): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', encoder.encode(`xcraft-groupe:${side}:${key}:${challenge}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A seat's key, given by the waiting room to that seat's page alone: only it may take the seat in the match. */
export function newKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => (b % 36).toString(36)).join('');
}
export const keyOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{12}$/.test(v);
const KEYS_KEY = (room: string) => `xcraft.groupe.${room}`;
/** The seats' keys kept for this tab's match page (by seat, '' for a seat without one): false when the browser refuses. */
export function keepKeys(room: string, keys: string[]): boolean {
  try {
    sessionStorage.setItem(KEYS_KEY(room), keys.join(','));
    return true;
  } catch {
    return false;
  }
}
/** The keys this tab's match was given (kept for it, or after `#k=`); the address is cleaned of them. */
export function takeKeys(room: string): string[] {
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(KEYS_KEY(room));
  } catch {
    // in the address then
  }
  const hash = /^#k=([a-z0-9,]*)$/.exec(location.hash)?.[1];
  if (hash !== undefined) history.replaceState(null, '', location.pathname + location.search);
  // The address's own, when there is one: the latest launch's (an older one may still be kept, the new one not written).
  return (hash ?? kept ?? '').split(',');
}

/** A seat's own orders, shaped as the host checks them and posted to the ticks they run at (net.ts Lockstep does the same). */
class Outbox {
  private held: Command[] = [];
  /** The next tick our orders go to. */
  next = START;
  constructor(
    private readonly seat: number,
    private readonly post: (t: number, c: Command[]) => void,
    private readonly reject: (why: string, m: unknown) => void,
  ) {}

  give(t: number, delay: number, given: Command[]): void {
    const keep = (part: Command) => {
      if (!commandOk(part)) return this.reject('own order the host would refuse', part);
      if (part.ids.length > 1 && bytes(part) > ORDER_BYTES) {
        const half = Math.ceil(part.ids.length / 2);
        keep({ ...part, ids: part.ids.slice(0, half) });
        keep({ ...part, ids: part.ids.slice(half) });
      } else if (this.held.length < MAX_HELD) this.held.push(part);
      else this.reject('too many orders waiting', part);
    };
    for (const c of given) {
      const wire = JSON.parse(JSON.stringify({ ...c, player: this.seat }));
      if (!Array.isArray(wire.ids)) keep(wire);
      else for (let i = 0; i === 0 || i < wire.ids.length; i += MAX_IDS) keep({ ...wire, ids: wire.ids.slice(i, i + MAX_IDS) });
    }
    // A shorter delay than the ticks already filled: the orders wait for the next free tick, so none runs early.
    if (t + delay < this.next) return;
    const at = Math.max(this.next, t + delay);
    for (; this.next < at; this.next++) this.post(this.next, []);
    let n = 0;
    for (let size = 0; n < this.held.length && n < MAX_ORDERS && size + bytes(this.held[n]) <= BATCH_BYTES; n++) size += bytes(this.held[n]) + 1;
    this.post(this.next++, this.held.slice(0, n));
    this.held = this.held.slice(n);
  }
}

/** Logs only the first few refused messages, so a flood cannot fill the console. */
function rejecter(): { count: number; reject: (why: string, m: unknown) => void } {
  const r = {
    count: 0,
    reject: (why: string, m: unknown) => {
      if (++r.count <= 5) console.warn(`Message ignoré (${why}) :`, JSON.stringify(m)?.slice(0, 200));
    },
  };
  return r;
}

/** A guest's orders as the host takes them: checked, within a seat's share of a bundle, forced to its seat. */
function ordersOk(c: unknown): c is Command[] {
  return Array.isArray(c) && c.length <= MAX_ORDERS && c.every((x) => commandOk(x)) && bytes(c) <= BATCH_BYTES + 2;
}

interface Guest {
  /** Its orders, by tick. */
  theirs: Map<number, Command[]>;
  /** The first tick of its orders not received yet. */
  missing: number;
  /** The first bundle it has not confirmed; when each unconfirmed one was last sent. */
  acked: number;
  sent: Map<number, number>;
  /** Its match runs (its first orders came). */
  started: boolean;
  heard: number;
  /** Its fingerprints, by tick. */
  fp: Map<number, number>;
}

/** The host's side: takes the guests' orders, seals each tick's bundle, hands a seat left to an AI. The host is seat 0. */
export class Hub {
  readonly seat = 0;
  private readonly guests = new Map<number, Guest>();
  private readonly bundles = new Map<number, Bundle>();
  /** Our own orders, by the tick they will run at. */
  private readonly ours = new Map<number, Command[]>();
  private readonly out: Outbox;
  /** The next tick to seal; the next tick to run here. */
  private sealed = START;
  private ran = 0;
  /** Seats left, to be handed to an AI by the next bundle. */
  private readonly toAi: number[] = [];
  /** Since when each seat whose orders are missing holds the next bundle. */
  private readonly blocked = new Map<number, number>();
  /** Our fingerprints, by tick. */
  private readonly mine = new Map<number, number>();
  /** The host's orders run this many ticks after being given (it has no network between it and itself). */
  readonly delay = MIN_DELAY;
  /** The host's game is the reference: a guest that differs is let go (compare), the match never stops for it. */
  readonly desync: number | null = null;
  /** A seat is played by an AI from this tick on: called while stepping that tick, before its orders are returned. */
  onAi?: (seat: number) => void;
  /** A seat was let go (left, or waited for too long): its channel can close. */
  onDrop?: (seat: number) => void;
  private readonly r = rejecter();

  /** `humans`: the seats played from another page (never 0); `seats`: how many in the match. */
  constructor(
    humans: number[],
    readonly seats: number,
    private readonly send: (seat: number, m: GroupMessage) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    for (const s of humans) if (s > 0 && s < seats) this.guests.set(s, { theirs: new Map(), missing: START, acked: START, sent: new Map(), started: false, heard: now(), fp: new Map() });
    this.out = new Outbox(0, (t, c) => this.ours.set(t, c), this.r.reject);
  }

  get rejected(): number {
    return this.r.count;
  }
  /** The host's match runs at once (it waits on the guests' orders tick by tick). */
  readonly started = true;
  /** Why each seat let go was let go. */
  private readonly out_ = new Map<number, OutWhy>();
  outWhy(seat: number): OutWhy | undefined {
    return this.out_.get(seat);
  }
  /** Whether `seat` is still played from another page. */
  has(seat: number): boolean {
    return this.guests.has(seat);
  }
  /** This page was held up a while: nobody's silence nor wait is counted from before. */
  grace(): void {
    const now = this.now();
    for (const g of this.guests.values()) g.heard = now;
    for (const seat of this.blocked.keys()) this.blocked.set(seat, now);
  }
  heardOf(seat: number): number {
    return this.guests.get(seat)?.heard ?? -Infinity;
  }

  /** Trust boundary: everything a guest sends is checked before it is used; a message that fails is ignored. */
  receive(seat: number, raw: unknown): void {
    const g = this.guests.get(seat);
    if (!g) return; // let go: nothing it says counts any more
    if (!isRecord(raw) || bytes(raw) >= MAX_MESSAGE) return this.r.reject('not an object, or too big', raw);
    const m = raw;
    if ('t' in m) {
      const t = m.t;
      if (!int(t) || t > this.sealed + WINDOW) return this.r.reject('tick out of reach', m);
      // Checked even for a tick already here (a resend): only a well-formed message is a sign of life.
      if (!ordersOk(m.c)) return this.r.reject('malformed orders', m);
      if (t >= g.missing && !g.theirs.has(t)) {
        g.theirs.set(t, m.c.map((cmd) => ({ ...cmd, player: seat })));
        while (g.theirs.has(g.missing)) g.missing++;
        g.started = true;
      }
    } else if ('h' in m) {
      if (!int(m.h) || !int(m.v) || Math.abs(m.h - this.sealed) > 1000) return this.r.reject('malformed fingerprint', m);
      g.fp.set(m.h, m.v);
      if (g.fp.size > 16) g.fp.delete(g.fp.keys().next().value!);
      this.compare(seat, m.h);
    } else if ('p' in m) {
      if (typeof m.p !== 'number' || !Number.isFinite(m.p)) return this.r.reject('malformed ping', m);
      this.send(seat, { q: m.p });
    } else if (m.bye === 1) {
      return this.drop(seat, 'left');
    } else return this.r.reject('unknown kind', m);
    g.heard = this.now();
    if (int(m.a) && m.a <= this.sealed && m.a > g.acked) {
      g.acked = m.a;
      for (const t of g.sent.keys()) if (t < m.a) g.sent.delete(t);
    }
  }

  /** Whether tick `t` can run here: seals its bundle once every seat's orders for it are in, and sends it. */
  ready(t: number): boolean {
    if (t < START || this.bundles.has(t)) return true;
    if (t !== this.sealed) return false;
    let missing = !this.ours.has(t);
    const now = this.now();
    // Only the seats missing now: one that was late a moment (its orders since came) is not waited on, nor let go.
    for (const [seat, g] of this.guests)
      if (g.theirs.has(t)) this.blocked.delete(seat);
      else {
        missing = true;
        if (!this.blocked.has(seat)) this.blocked.set(seat, now);
      }
    if (missing) return false;
    this.blocked.clear();
    // Seat by seat: the host's, then each guest's, so every page carries them out in the same order.
    const c = [...this.ours.get(t)!, ...[...this.guests.keys()].sort((a, b) => a - b).flatMap((s) => this.guests.get(s)!.theirs.get(t)!)];
    const bundle = { c, ai: this.toAi.splice(0) };
    this.bundles.set(t, bundle);
    this.ours.delete(t);
    for (const [seat, g] of this.guests) {
      g.theirs.delete(t);
      g.sent.set(t, now);
      this.send(seat, { T: t, ...bundle, a: g.missing });
    }
    this.sealed++;
    return true;
  }

  /** Runs at tick `t`: posts the orders given since the last tick, returns the bundle's orders (all seats', in order). */
  step(t: number, given: Command[]): Command[] {
    this.out.give(t, this.delay, given);
    const b = this.bundles.get(t);
    this.ran = t + 1;
    this.prune();
    if (!b) return [];
    for (const s of b.ai) this.onAi?.(s);
    return b.c;
  }

  /** Bundles run here and confirmed by every guest are no longer needed. */
  private prune(): void {
    const low = Math.min(this.ran, ...[...this.guests.values()].map((g) => g.acked));
    for (const t of this.bundles.keys()) if (t < low) this.bundles.delete(t);
  }

  /** Our fingerprint of tick `t`, against the guests' (they send theirs). */
  check(t: number, sum: number): void {
    this.mine.set(t, sum);
    if (this.mine.size > 16) this.mine.delete(this.mine.keys().next().value!);
    for (const seat of this.guests.keys()) this.compare(seat, t);
  }

  private compare(seat: number, t: number): void {
    const a = this.mine.get(t);
    const g = this.guests.get(seat)!;
    const b = g.fp.get(t);
    if (a === undefined || b === undefined) return;
    g.fp.delete(t);
    // The host's game is the match: a guest whose game is not the same any more (or who says so falsely) leaves it
    // alone, its seat to an AI; the others play on.
    if (a !== b) this.drop(seat, 'desync');
  }

  /** Called often (a few times a second): sends again what seems lost, lets go of a seat waited on for too long. */
  poll(): void {
    const now = this.now();
    for (const [seat, g] of this.guests) {
      let n = 0;
      for (let t = g.acked; t < this.sealed && n < 64; t++) {
        const b = this.bundles.get(t);
        if (b && now - (g.sent.get(t) ?? -Infinity) > 400) {
          n++;
          g.sent.set(t, now);
          this.send(seat, { T: t, ...b, a: g.missing });
        }
      }
    }
    for (const [seat, since] of this.blocked) {
      const g = this.guests.get(seat);
      // Its orders came since the last try to seal: not waited on any more.
      if (!g || g.theirs.has(this.sealed)) this.blocked.delete(seat);
      else if (now - since > (g.started ? LAG_MS : JOIN_MS)) this.drop(seat, 'late');
    }
    // A guest that keeps sending orders but never confirms the bundles: they would pile up here.
    for (const [seat, g] of this.guests) if (this.sealed - g.acked > 2 * WINDOW) this.drop(seat, 'late');
  }

  /** The seats holding the match for a while (each with the seconds left before an AI takes over). */
  waiting(): { seat: number; left: number; started: boolean }[] {
    const now = this.now();
    return [...this.blocked]
      .filter(([, since]) => now - since >= QUIET_MS)
      .map(([seat, since]) => {
        const started = !!this.guests.get(seat)?.started;
        return { seat, started, left: Math.max(0, Math.ceil(((started ? LAG_MS : JOIN_MS) - (now - since)) / 1000)) };
      });
  }

  /** A guest's page is back on a new channel: every bundle it has not confirmed goes again at once. */
  reconnected(seat: number): void {
    const g = this.guests.get(seat);
    if (!g) return;
    g.heard = this.now();
    g.sent.clear();
    this.poll();
  }

  /** The seat is let go: an AI plays it from the next bundle on, and its page is told. */
  drop(seat: number, why: OutWhy): void {
    if (!this.guests.has(seat)) return;
    this.out_.set(seat, why);
    this.send(seat, { out: why });
    this.guests.delete(seat);
    this.blocked.delete(seat);
    this.toAi.push(seat);
    this.prune();
    this.onDrop?.(seat);
  }

  /** Every guest's page is told the host is leaving. */
  bye(): void {
    for (const seat of this.guests.keys()) this.send(seat, { bye: 1 });
  }
}

/** A guest's side: sends its orders to the host, runs each tick once the host's bundle for it is in. */
export class Spoke {
  private readonly bundles = new Map<number, Bundle>();
  /** Our orders the host has not confirmed yet, with when they were last sent. */
  private readonly unacked = new Map<number, { c: Command[]; at: number }>();
  /** The first bundle not received yet. */
  private missing = START;
  private readonly out: Outbox;
  private readonly trips: number[] = [];
  private pinged = -Infinity;
  /** Our last pings (their times), the only echoes taken. */
  private readonly pings: number[] = [];
  /** When the host was last heard from. */
  heard: number;
  delay = START;
  /** The host compares the games; a guest whose game differs is let go (`ended` says so), the match goes on. */
  readonly desync: number | null = null;
  /** The host ended the match for this page: it left, or handed this seat to an AI. */
  ended: 'host-left' | OutWhy | null = null;
  onAi?: (seat: number) => void;
  /** The seats already handed to an AI here: never twice. */
  private readonly handed = new Set<number>();
  /** Our last fingerprints, sent again on a new channel (one lost in a cut would go unchecked). */
  private readonly prints: { h: number; v: number }[] = [];
  private readonly r = rejecter();

  /** `humans`: the seats played from a page at the start (the only ones an AI can take over). */
  constructor(
    readonly seat: number,
    readonly seats: number,
    private readonly humans: number[],
    private readonly send: (m: GroupMessage) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.heard = now();
    this.out = new Outbox(seat, (t, c) => {
      this.unacked.set(t, { c, at: this.now() });
      this.send({ t, c, a: this.missing });
    }, this.r.reject);
  }

  get rejected(): number {
    return this.r.count;
  }
  /** The host's match runs: its first bundle came. */
  get started(): boolean {
    return this.missing > START || this.bundles.size > 0;
  }

  /** Trust boundary: the host's messages are checked for shape too (a modified page may send anything). */
  receive(raw: unknown): void {
    if (!isRecord(raw) || bytes(raw) >= MAX_MESSAGE) return this.r.reject('not an object, or too big', raw);
    const m = raw;
    const seatOk = (s: unknown) => int(s) && s >= 0 && s < this.seats;
    if ('T' in m) {
      const t = m.T;
      if (!int(t) || t > this.out.next + WINDOW) return this.r.reject('tick out of reach', m);
      const c = m.c;
      const ai = m.ai;
      // Checked even for a bundle already here (a resend): only a well-formed message is a sign of life.
      if (!Array.isArray(c) || c.length > MAX_ORDERS * this.seats || !c.every((x) => commandOk(x) && seatOk((x as Command).player))) return this.r.reject('malformed bundle', m);
      // Seats handed to an AI: guests' seats (never the host's), each once.
      if (!Array.isArray(ai) || ai.length >= this.seats || !ai.every((s) => seatOk(s) && s > 0 && this.humans.includes(s)) || new Set(ai).size !== ai.length) return this.r.reject('malformed bundle', m);
      if (t >= this.missing && !this.bundles.has(t)) {
        this.bundles.set(t, { c: c as Command[], ai: ai as number[] });
        while (this.bundles.has(this.missing)) this.missing++;
      }
    } else if ('q' in m) {
      // Only the echo of a ping of ours counts: a made-up one would set our orders' delay at will.
      if (typeof m.q !== 'number' || !this.pings.includes(m.q)) return this.r.reject('not an echo of ours', m);
      this.pings.splice(this.pings.indexOf(m.q), 1);
      const trip = this.now() - m.q;
      if (trip >= 0 && trip < 60_000) {
        this.trips.push(trip);
        if (this.trips.length > 8) this.trips.shift();
        // Our orders must reach the host before it seals their tick: a round trip at worst, plus a tick.
        this.delay = Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.ceil(Math.max(...this.trips) / 50) + 1));
      }
    } else if (m.bye === 1) this.ended ??= 'host-left';
    else if (m.out === 'left' || m.out === 'late' || m.out === 'desync') this.ended ??= m.out;
    else return this.r.reject('unknown kind', m);
    this.heard = this.now();
    if (int(m.a) && m.a <= this.out.next) for (const t of this.unacked.keys()) if (t < m.a) this.unacked.delete(t);
  }

  ready(t: number): boolean {
    return t < START || this.bundles.has(t);
  }

  step(t: number, given: Command[]): Command[] {
    this.out.give(t, this.delay, given);
    const b = this.bundles.get(t);
    this.bundles.delete(t);
    if (!b) return [];
    for (const s of b.ai)
      if (!this.handed.has(s)) {
        this.handed.add(s);
        this.onAi?.(s);
      }
    return b.c;
  }

  /** Our fingerprint goes to the host, which compares it with its own. */
  check(t: number, sum: number): void {
    this.prints.push({ h: t, v: sum });
    if (this.prints.length > 4) this.prints.shift();
    this.send({ h: t, v: sum });
  }

  /** Called often: pings every second, sends again what seems lost. */
  poll(): void {
    const now = this.now();
    if (now - this.pinged >= 1000) {
      this.pinged = now;
      this.pings.push(now);
      if (this.pings.length > 8) this.pings.shift();
      this.send({ p: now, a: this.missing });
    }
    // A host that never confirms our orders (an honest one does within its delay): the match with it is over.
    if (this.unacked.size > 2 * WINDOW) {
      this.ended ??= 'host-left';
      return;
    }
    const late = Math.max(250, 1.5 * Math.max(0, ...this.trips));
    for (const [t, u] of this.unacked) if (now - u.at > late) this.resend(t, u, now);
  }

  reconnected(): void {
    const now = this.now();
    this.heard = now;
    for (const [t, u] of this.unacked) this.resend(t, u, now);
    for (const p of this.prints) this.send(p);
  }

  private resend(t: number, u: { c: Command[]; at: number }, now: number): void {
    u.at = now;
    this.send({ t, c: u.c, a: this.missing });
  }
}

/** Whether the watch (every 250 ms) came so late that this page was held up meanwhile. */
export const stalled = (last: number, now: number) => now - last > 1500;

export type GroupStatus = 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';
const OTHER_VERSION = "L'hôte a une autre version du jeu : rechargez la page (tous).";
/** A first connection to a host not there yet is tried again for this long. */
const FIND_MS = 60_000;
const peerId = (room: string) => `xcraft-groupe-${room}`;

/**
 * Plays `seat` in the group match of `room` over PeerJS: seat 0 hosts it (`humans`: the seats played from other
 * pages), the others join. `keys`: each seat's key from the waiting room (a guest knows only its own): a page takes a
 * seat only with its key, and only the first page that came with it is taken back after a cut. A guest stays with the
 * host page it first met: another page opened under the same code later is not its match.
 */
export function connectGroup(
  seat: number,
  room: string,
  humans: number[],
  seats: number,
  keys: string[],
  onStatus: (s: GroupStatus, detail?: string) => void,
): { lock: Hub | Spoke; leave: () => void; again: () => void; lost: () => void } {
  let status: GroupStatus = 'connecting';
  const set = (s: GroupStatus, detail?: string) => {
    if (status === 'ended' || status === 'error' || (s === status && !detail)) return;
    status = s;
    onStatus(s, detail);
  };
  const host = seat === 0;
  const peer = host ? new Peer(peerId(room)) : new Peer();
  const began = performance.now();
  /** The host page met first, on a guest: the match is with it alone (none yet: still looking for it). */
  let hostPage = '';
  /** A guest's call that found nobody: closed, and called again soon (set below). */
  let unavailable = () => {};
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') unavailable();
    if (e.type === 'unavailable-id') set('error', 'Ce code de partie est déjà pris.');
    else if (e.type === 'invalid-id') set('error', 'Code de partie invalide : vérifiez le lien.');
    else if (e.type === 'browser-incompatible') set('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    // Never found: given up after a while. Once in the match, a host not answering is a cut: watched by the match (netgroupui).
    else if (e.type === 'peer-unavailable' && !hostPage && performance.now() - began > FIND_MS) set('error', "L'hôte de la partie est introuvable.");
    else if (e.type === 'peer-unavailable' && !hostPage) set('connecting', "L'hôte n'est pas encore là, nouvel essai…");
    else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) set(status, NO_SERVER);
  });
  let stop: () => void;
  /** This page: the host's, which its guests stay with; a guest's, which the host takes back on its seat. */
  const me = nonce();
  /** A channel's message, before anything else: an object within what PeerJS carries. */
  const fits = (d: unknown): d is Record<string, unknown> => isRecord(d) && bytes(d) < MAX_MESSAGE;
  if (host) {
    const conns = new Map<number, DataConnection>();
    /** Each seat's page, once it came: only that page is taken back on the seat. */
    const pages = new Map<number, string>();
    const hub = new Hub(humans, seats, (s, m) => sendOn(conns.get(s) ?? null, m));
    hub.onDrop = (s) => {
      const c = conns.get(s);
      conns.delete(s);
      setTimeout(() => c?.close(), 500); // its `out` goes first
    };
    const seatOf = (c: DataConnection) => [...conns].find(([, x]) => x === c)?.[0];
    /** The number of each seat's channel in use (channels are numbered as they come): an older one never displaces it. */
    const bound = new Map<number, number>();
    let channels = 0;
    peer.on('open', () => set('connected'));
    peer.on('connection', (c) => {
      const number = ++channels;
      // A channel that never proves its seat goes.
      const lapse = setTimeout(() => seatOf(c) === undefined && c.close(), 8000);
      /** The seat this channel asks for, its page, and our challenge to it. */
      let asked: { seat: number; page: string; ch: string } | null = null;
      const refuse = (no: NoWhy) => {
        sendOn(c, { no } satisfies GroupMessage);
        setTimeout(() => c.close(), 500);
      };
      c.on('data', (d) => {
        if (!fits(d)) return;
        const s = seatOf(c);
        if (s !== undefined) return hub.receive(s, d);
        if ('hi' in d && !asked) {
          if (d.v !== VERSION) return refuse('version');
          if (typeof d.hi !== 'string' || !/^[a-z0-9]{1,40}$/.test(d.hi) || !nonceOk(d.n) || !int(d.seat) || !keyOk(keys[d.seat])) return refuse('seat');
          const ch = nonce();
          const want = d.seat;
          asked = { seat: want, page: d.hi, ch };
          // We prove we hold the seat's key first (a page squatting the code cannot): the guest believes nothing else
          // from this channel before. Then a seat let go says why (its `out` may have been lost), one held by another
          // page says so, and otherwise the guest proves the key in turn.
          const page = d.hi;
          void proof(keys[want], d.n as string, 'h').then((pf) => {
            sendOn(c, { ch, pf } satisfies GroupMessage);
            if (!hub.has(want)) refuse(hub.outWhy(want) ?? 'seat');
            else if (pages.has(want) && pages.get(want) !== page) refuse('taken');
          });
        } else if ('pr' in d && asked && typeof d.pr === 'string') {
          const a = asked;
          void proof(keys[a.seat], a.ch, 'g').then((want) => {
            if (!c.open) return;
            if (d.pr !== want || !hub.has(a.seat) || (pages.has(a.seat) && pages.get(a.seat) !== a.page)) return refuse('seat');
            // Proven. An older channel finishing late never displaces a newer one in use for the seat.
            const old = conns.get(a.seat);
            if (old?.open && (bound.get(a.seat) ?? 0) > number) return c.close();
            clearTimeout(lapse);
            pages.set(a.seat, a.page);
            bound.set(a.seat, number);
            conns.set(a.seat, c);
            if (old && old !== c) old.close();
            sendOn(c, { ok: me } satisfies GroupMessage);
            hub.reconnected(a.seat);
          });
        }
      });
      const gone = () => {
        clearTimeout(lapse);
        const s = seatOf(c);
        if (s !== undefined && conns.get(s) === c) conns.delete(s);
      };
      c.on('close', gone);
      c.on('error', gone);
    });
    let ticked = performance.now();
    stop = every(250, () => {
      if (peer.disconnected && !peer.destroyed) peer.reconnect();
      // This page itself was held up: the guests' messages are still to be read, their silence counts from now.
      if (stalled(ticked, (ticked = performance.now()))) hub.grace();
      // A guest silent for a while: its channel is taken as cut (it calls again; the wait for its orders goes on).
      for (const [s, c] of conns)
        if (performance.now() - hub.heardOf(s) > SILENCE_MS) {
          conns.delete(s);
          c.close();
        }
      hub.poll();
    });
    return {
      lock: hub,
      again: () => {},
      lost: () => {},
      leave: () => {
        hub.bye();
        stop();
        setTimeout(() => peer.destroy(), 200); // the goodbyes go out first
      },
    };
  }
  let conn: DataConnection | null = null;
  let calling: DataConnection | null = null;
  /** When the call under way was made, and whether it is still going (not closed): a slow one is given time. */
  let dialed = -Infinity;
  let pending = false;
  const key = keys[seat] ?? '';
  // Which call it was is not said (and the word may come late, a newer call under way): the call is only no longer
  // given its long wait, so the next one goes 3 s after it was made.
  unavailable = () => {
    pending = false;
  };
  const spoke = new Spoke(seat, seats, humans, (m) => sendOn(conn, m));
  const drop = (c: DataConnection) => {
    if (c === calling) pending = false;
    if (c !== conn) return;
    conn = null;
    c.close();
    set('reconnecting');
  };
  const NO: Record<NoWhy, string> = {
    version: OTHER_VERSION,
    taken: 'Cette page a été rechargée : la partie ne peut pas y reprendre (une IA prend votre place).',
    seat: "Cette place n'est plus dans la partie (une IA la joue).",
    left: "Votre place a été rendue : une IA la joue.",
    late: 'Votre connexion était trop lente ou coupée : une IA a pris votre place.',
    desync: "Votre partie ne correspondait plus à celle de l'hôte : une IA a pris votre place.",
  };
  const dial = () => {
    dialed = performance.now();
    pending = true;
    if (calling && calling !== conn) calling.close();
    const c = (calling = peer.connect(peerId(room), { reliable: true, serialization: 'json' }));
    /** Our challenge to the host: it answers with the key's proof before ours goes (the key itself never does). */
    const n = nonce();
    /** The other end proved the seat's key on this channel: only then is it our host, and its word believed. */
    let proven = false;
    c.on('open', () => sendOn(c, { hi: me, seat, n, v: VERSION } satisfies GroupMessage));
    // One message after the other, the proof's check (asynchronous) included: what follows it is read once it is known.
    let queue = Promise.resolve();
    /** Messages waiting to be read (a burst during a slow check is cut off); the channel closed: nothing more is read. */
    let waiting = 0;
    let dead = false;
    c.on('data', (d) => {
      if (dead || !fits(d)) return;
      if (++waiting > MAX_WAITING) return c.close();
      queue = queue.then(() => read(d)).catch(() => c.close()).finally(() => waiting--);
    });
    const read = async (d: Record<string, unknown>) => {
      if (dead) return;
      if ('ch' in d) {
        if (proven || !nonceOk(d.ch) || typeof d.pf !== 'string') return;
        // Not the seat's key: a page squatting the code, not our host. Nothing of ours goes to it.
        if (d.pf !== (await proof(key, n, 'h'))) return c.close();
        const pr = await proof(key, d.ch, 'g');
        if (dead) return;
        proven = true;
        sendOn(c, { pr } satisfies GroupMessage);
      } else if ('no' in d && !proven) {
        // Unproven: anybody's word. Said (another build, most likely), never final: the calls go on.
        c.close();
        if (!hostPage) set('connecting', d.no === 'version' ? NO.version : "L'hôte ne répond pas comme attendu, nouvel essai…");
      } else if (!proven) return c.close();
      else if ('ok' in d) {
        if (typeof d.ok !== 'string' || !nonceOk(d.ok)) return c.close();
        if (hostPage && d.ok !== hostPage) {
          // Another host page under the same code (the host's page reloaded): not the match this page plays.
          c.close();
          return set('ended', 'host-left');
        }
        // Only the call under way, still open: one closed meanwhile is nobody's channel.
        if (c !== calling || !c.open) return c.close();
        hostPage = d.ok;
        if (conn && conn !== c) conn.close();
        conn = c;
        pending = false;
        spoke.reconnected();
        set('connected');
      } else if ('no' in d) {
        c.close();
        const why = typeof d.no === 'string' && Object.hasOwn(NO, d.no) ? (d.no as NoWhy) : 'seat';
        if (why === 'left' || why === 'late' || why === 'desync') return set('ended', why);
        set('error', NO[why]);
      } else if (c === conn) {
        spoke.receive(d);
        if (spoke.ended) set('ended', spoke.ended);
      }
    };
    const gone = () => {
      dead = true;
      drop(c);
    };
    c.on('close', gone);
    c.on('error', gone);
  };
  peer.on('open', dial);
  let ticked = performance.now();
  stop = every(250, () => {
    if (status === 'ended' || status === 'error') return stop();
    if (peer.disconnected && !peer.destroyed) peer.reconnect();
    // This page itself was held up (a loaded machine, a frozen tab): what came meanwhile is still to be read, so
    // the silence is counted from now, not held against the host.
    if (stalled(ticked, (ticked = performance.now()))) spoke.heard = ticked;
    if (conn && performance.now() - spoke.heard > SILENCE_MS) drop(conn);
    // Called again a while after a call failed; one still under way is given longer (a slow network takes seconds).
    if (!conn && peer.open && performance.now() - dialed > (pending ? 12_000 : 3000)) dial();
    if (!conn && !hostPage && performance.now() - began > DIRECT_MS && status === 'connecting') set('connecting', NO_DIRECT);
    if (conn) spoke.poll();
    if (spoke.ended) set('ended', spoke.ended);
  });
  return {
    lock: spoke,
    again: () => {},
    lost: () => {},
    leave: () => {
      if (status !== 'ended') sendOn(conn, { bye: 1 } satisfies GroupMessage);
      stop();
      setTimeout(() => peer.destroy(), 200);
    },
  };
}

/* ---------------------------------------------------------------- the waiting room */

/** One seat of the waiting room: who plays it ('host', 'net': a player online, an AI level, 'none': closed). */
export interface GroupSeat {
  control: string;
  faction: string;
  team: number;
}
export interface GroupSetup {
  seats: GroupSeat[];
  map: string;
}
/** What a guest's page loads, from the host: the seats (`p`, seats.ts), the map, the AIs' seed, its own seat and its key. */
export interface GroupGo {
  p: string;
  map: string;
  seed: number;
  seat: number;
  key: string;
}
export const SEAT_CONTROLS = ['host', 'net', 'easy', 'normal', 'hard', 'none'];
/** Host to guest: `v` its build, `setup` with `you` (the guest's seat, -1: none free), `go` the match, `full` no room. Guest to host: `hi`, `camp`, `went`. */
export type GroupLobbyMessage = { v: string; host?: string } | { setup: GroupSetup; you: number } | { go: GroupGo; id: number } | { full: 1 } | { hi: string; v: string } | { camp: string } | { went: number };

const id = (v: unknown) => typeof v === 'string' && v.length <= MAX_MAP_ID && /^[a-z0-9-]+$/.test(v);
/** A waiting room's message, checked for shape (either way). */
export function groupLobbyOk(m: Record<string, unknown>): m is GroupLobbyMessage {
  const seatOk = (s: unknown) => isRecord(s) && typeof s.control === 'string' && SEAT_CONTROLS.includes(s.control) && id(s.faction) && int(s.team) && s.team >= 0 && s.team < MAX_SEATS;
  if ('setup' in m) return isRecord(m.setup) && Array.isArray(m.setup.seats) && m.setup.seats.length === MAX_SEATS && m.setup.seats.every(seatOk) && id(m.setup.map) && int(m.you) && m.you >= -1 && m.you < MAX_SEATS;
  if ('go' in m) {
    const g = m.go;
    return isRecord(g) && typeof g.p === 'string' && /^[a-z]+\.[a-z0-9-]+\.\d(,[a-z]+\.[a-z0-9-]+\.\d){1,3}$/.test(g.p) && id(g.map) && int(g.seed) && g.seed >= 0 && int(g.seat) && g.seat > 0 && g.seat < MAX_SEATS && keyOk(g.key) && int(m.id);
  }
  if ('full' in m) return m.full === 1;
  if ('hi' in m) return typeof m.hi === 'string' && /^[a-z0-9]{1,40}$/.test(m.hi) && typeof m.v === 'string';
  if ('camp' in m) return id(m.camp);
  if ('went' in m) return int(m.went);
  if ('v' in m) return typeof m.v === 'string' && (m.host === undefined || nonceOk(m.host));
  return false;
}

/**
 * The waiting room's links: the host takes in up to `MAX_SEATS - 1` pages (`join`/`leave` tell who comes and goes,
 * each by its page id); a guest calls the host and keeps calling after a cut. Messages are checked (groupLobbyOk) before
 * `message` hears them; a guest only hears the host once it said the same build.
 */
export function openGroupLobby(
  room: string,
  host: boolean,
  on: {
    status: (s: 'waiting' | 'here' | 'gone' | 'trouble' | 'error', detail?: string) => void;
    join?: (page: string) => void;
    leave?: (page: string) => void;
    message: (page: string, m: GroupLobbyMessage) => void;
  },
): { send: (page: string, m: GroupLobbyMessage) => void; close: () => void } {
  const lobbyId = `xcraft-glob-${room}`;
  const peer = host ? new Peer(lobbyId) : new Peer();
  const began = performance.now();
  const conns = new Map<string, DataConnection>();
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id') on.status('error', 'Ce code de partie est encore pris (une ancienne page ?) : Réessayer en ouvre un autre.');
    else if (e.type === 'browser-incompatible') on.status('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    else if (e.type === 'peer-unavailable' && performance.now() - began > 60_000) on.status('error', 'Partie introuvable : vérifiez le lien ou le code.');
    else if (e.type === 'peer-unavailable') {
      on.status('trouble', 'Aucun salon ouvert avec ce code pour l’instant : vérifiez le code. Nouvel essai…');
      setTimeout(dial, 2000);
    } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) on.status('trouble', NO_SERVER);
  });
  const me = nonce();
  let conn: DataConnection | null = null;
  let calledAt = 0;
  /** The host page this guest first met in the room: another page opening the same code later is not its room. */
  let hostPage = '';
  const OTHER_ROOM = "Ce salon a été rouvert par une autre page que celle de votre hôte : demandez-lui le lien à nouveau, puis Réessayer.";
  const dial = () => {
    if (conn?.open || peer.destroyed || !peer.open) return;
    conn?.close();
    calledAt = performance.now();
    const c = (conn = peer.connect(lobbyId, { reliable: true, serialization: 'json' }));
    let checked = false;
    c.on('open', () => sendOn(c, { hi: me, v: VERSION } satisfies GroupLobbyMessage));
    c.on('data', (d) => {
      if (c !== conn || !isRecord(d) || bytes(d) >= MAX_MESSAGE || !groupLobbyOk(d)) return;
      if ('v' in d && !('hi' in d)) {
        if (d.v !== VERSION) {
          conn = null;
          c.close();
          return on.status('error', OTHER_VERSION);
        }
        if (!d.host || (hostPage && d.host !== hostPage)) {
          conn = null;
          c.close();
          return on.status('error', OTHER_ROOM);
        }
        hostPage = d.host;
        checked = true;
        return on.status('here');
      }
      if (checked) on.message('host', d);
    });
    const gone = () => {
      if (c !== conn) return;
      conn = null;
      on.status('gone');
      setTimeout(dial, 2000);
    };
    c.on('close', gone);
    c.on('error', gone);
  };
  if (host) {
    peer.on('open', () => on.status('waiting'));
    peer.on('connection', (c) => {
      let page = '';
      const lapse = setTimeout(() => !page && c.close(), 8000);
      c.on('data', (d) => {
        if (!isRecord(d) || bytes(d) >= MAX_MESSAGE || !groupLobbyOk(d)) return;
        if (!page) {
          if (!('hi' in d)) return;
          sendOn(c, { v: VERSION, host: me } satisfies GroupLobbyMessage);
          if (d.v !== VERSION) return void setTimeout(() => c.close(), 500);
          if (conns.has(d.hi) || conns.size >= MAX_SEATS - 1) {
            sendOn(c, { full: 1 } satisfies GroupLobbyMessage);
            return void setTimeout(() => c.close(), 500);
          }
          clearTimeout(lapse);
          page = d.hi;
          conns.set(page, c);
          return on.join?.(page);
        }
        on.message(page, d);
      });
      const gone = () => {
        clearTimeout(lapse);
        if (!page || conns.get(page) !== c) return;
        conns.delete(page);
        on.leave?.(page);
      };
      c.on('close', gone);
      c.on('error', gone);
    });
  } else peer.on('open', dial);
  const watch = setInterval(() => {
    if (peer.destroyed) return;
    if (peer.disconnected) peer.reconnect();
    if (!host && !conn?.open && conn && performance.now() - calledAt > 8000) {
      conn.close();
      conn = null;
      dial();
    }
  }, 1000);
  return {
    send: (page, m) => sendOn(host ? (conns.get(page) ?? null) : conn, m),
    close: () => {
      clearInterval(watch);
      peer.destroy();
    },
  };
}
