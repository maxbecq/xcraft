import Peer, { type DataConnection } from 'peerjs';
import { CHAT_HEAR, ChatRate, chatReaches, type ChatTo, type ChatWire, cleanChat, readChat } from './chat';
import { MAX_MAP_ID } from './mapcheck';
import { Absence, AWAY_MS, awayNow, commandOk, watchAway, DIRECT_MS, every, farewell, int, probe, PROBE_MS, MAX_PINGS, MAX_UNACKED, CONFIRM_MS, Quiet, Rate, Twice, isRecord, MAX_DELAY, MIN_DELAY, NO_DIRECT, NO_SERVER, sendOn, START, VERSION } from './net';
import { MAX_IDS } from './sim/validate';
import type { Command } from './sim/world';

/**
 * Network games of 2 to 6 seats, humans and AIs mixed (docs/reseau-multi.md). The host's page is the hub: every guest
 * sends it its orders for each tick; once it holds every human seat's orders for a tick, it seals them into that tick's
 * bundle, runs it and sends it to every guest, which runs the tick only once the bundle is in. AI seats are computed on
 * every page, after the bundle's orders, from the same seed; a seat left (on purpose, or too long silent) is handed to
 * an AI by a mark in the next bundle, so every page makes that AI at the same tick.
 *
 * `Hub` (the host) and `Spoke` (a guest) are the protocol alone, testable over a fake link; `connectGroup` plugs them
 * into PeerJS. The two-player mode (net.ts) is untouched.
 */

/** Seats in a group game (a 4 v 4). */
export const MAX_SEATS = 8;
/** Each seat's orders for one tick, and one order, within these (bytes): a bundle of eight stays under PeerJS's 16 300
 * (2 400 for six seats until 2026-12-06: the same 14 400 in all). */
const BATCH_BYTES = 1_800;
// One order goes whole as long as it fits a seat's share; a bigger one crosses in parts (`more`: another follows), joined
// again into one order on every page before it runs (Joiner): cut, each part would lay out its own formation.
const ORDER_BYTES = BATCH_BYTES;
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
/** A host back from an absence gives its guests this long to be back too before letting go of their seats. */
export const BACK_MS = 10_000;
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

/**
 * Whether a guest linked to the host since `since` (getting no bundle) is to stop waiting: before the host's match
 * starts, its page may still be loading, then waits JOIN_MS on a seat that never comes, so that much longer.
 */
export function hostStalled(now: number, since: number, started: boolean): boolean {
  return now - since > (started ? HOST_STALL_MS : JOIN_MS + HOST_STALL_MS);
}

const encoder = new TextEncoder();
/** A value's size as JSON; one that cannot be written out (nested too deep) counts as too big for anything. */
const bytes = (v: unknown) => {
  try {
    return encoder.encode(JSON.stringify(v)).length;
  } catch {
    return Infinity;
  }
};

/** One tick's orders as the host sealed them, and the seats handed to an AI from that tick on. */
interface Bundle {
  c: Part[];
  ai: number[];
}

/** An order as it crosses the network: whole, or one part of it (`more`: the next part of the same order follows). */
export type Part = Command & { more?: 1 };

/** An order or part well formed: the order's own check, and `more` only as a flag. */
function partOk(x: unknown): x is Part {
  if (!isRecord(x) || (x.more !== undefined && x.more !== 1)) return false;
  const { more: _, ...c } = x;
  return commandOk(c);
}

/**
 * Joins the parts of each seat's orders again, the same way on every page (the bundles are the same): an order cut to
 * cross runs whole, at the tick of its last part. A part that does not follow its seat's last one starts again.
 */
class Joiner {
  constructor(private readonly reject: (why: string, m: unknown) => void) {}
  /** Each seat's order being joined; `bad`: grown past MAX_IDS, dropped whole (never its tail alone). */
  private readonly open = new Map<number, { key: string; c: Command; bad: boolean }>();
  join(parts: Part[]): Command[] {
    const out: Command[] = [];
    for (const { more, ...c } of parts) {
      // Its fields but the units, in a set order (the same order is the same, however its fields were written).
      const key = JSON.stringify(Object.entries(c).filter(([k]) => k !== 'ids').sort(([a], [b]) => (a < b ? -1 : 1)));
      const prior = this.open.get(c.player);
      this.open.delete(c.player);
      const follows = !!prior && prior.key === key;
      // A chain under way that the next order does not follow is broken: both dropped, never run apart.
      const bad = !!prior && (!follows || prior.bad || prior.c.ids.length + c.ids.length > MAX_IDS);
      const whole = follows && !bad ? { ...prior.c, ids: [...prior.c.ids, ...c.ids] } : (c as Command);
      if (bad && !prior?.bad) this.reject('broken or oversized chain of parts, dropped whole', c);
      if (more) this.open.set(c.player, { key, c: whole, bad });
      else if (!bad) out.push(whole);
    }
    return out;
  }
}

/**
 * Guest to host: `t` its orders for tick t (`a`: the first bundle it still misses), `h`/`v` a fingerprint, `p` a ping,
 * `bye` leaving. Host to guest: `T` the bundle of tick T (`a`: the first tick of that guest's orders the host misses),
 * `q` a ping's echo, `bye` the host left, `out` the seat was handed to an AI (why: too late, or its game no longer the
 * host's). Connection: `hi` (guest: its page, seat, a challenge, build); `ch`/`pf` (host: its challenge, and its proof of
 * the seat's key on the guest's); `pr` (guest: its proof on the host's); `ok` (host: taken in, with the host page's own
 * id); `no` (host: turned away, why). `say`: a chat line (chat.ts), read beside the match, never by the Hub or the
 * Spoke; the host passes a guest's on to those it reaches, with its seat as `from`.
 */
export type GroupMessage =
  | ChatWire
  | { t: number; c: Command[]; a: number }
  | { T: number; c: Command[]; ai: number[]; a: number }
  | { h: number; v: number }
  | { p: number; a: number }
  | { q: number }
  | { bye: 1 }
  | { away: 0 | 1 }
  | { out: OutWhy }
  | { hi: string; seat: number; n: string; v: string }
  | { ch: string; pf: string }
  | { pr: string }
  | { ok: string }
  | { no: NoWhy };
/** Why a seat was handed to an AI: it left, it was waited on too long, or its game was not the host's any more. */
type OutWhy = 'left' | 'late' | 'desync';
/** Why the host turned a page away: another build, no such seat (or no key for it), a seat another page holds, or let go. */
type NoWhy = 'version' | 'seat' | 'taken' | OutWhy;

/** A random word: a page's id, a challenge. */
const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');
const nonceOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{16}$/.test(v);
/**
 * Proof of a seat's key for a challenge, without the key: each side proves it holds it on the other's challenge (`side`
 * keeps the two proofs apart), so neither a page squatting the code nor a stranger ever learns it.
 */
export async function proof(key: string, challenge: string, side: 'h' | 'g', guest: string): Promise<string> {
  // With the guest's own address at the introduction server: a proof passed on by a page in between is for another address.
  const d = await crypto.subtle.digest('SHA-256', encoder.encode(`xcraft-groupe:${side}:${key}:${challenge}:${guest}`));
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
  private held: Part[] = [];
  /** The next tick our orders go to. */
  next = START;
  constructor(
    private readonly seat: number,
    private readonly post: (t: number, c: Part[]) => void,
    private readonly reject: (why: string, m: unknown) => void,
  ) {}

  give(t: number, delay: number, given: Command[]): void {
    const cut = (part: Part): Part[] => {
      if (part.ids.length <= 1 || bytes(part) <= ORDER_BYTES) return [part];
      const half = Math.ceil(part.ids.length / 2);
      return [...cut({ ...part, ids: part.ids.slice(0, half), more: 1 }), ...cut({ ...part, ids: part.ids.slice(half) })];
    };
    // An order goes whole or not at all: a part left out would let the next order pass for the rest of it (Joiner).
    for (const c of given) {
      const wire = JSON.parse(JSON.stringify({ ...c, player: this.seat }));
      const orders: Part[] = [];
      if (!Array.isArray(wire.ids)) orders.push(wire);
      else for (let i = 0; i === 0 || i < wire.ids.length; i += MAX_IDS) orders.push({ ...wire, ids: wire.ids.slice(i, i + MAX_IDS) });
      const bad = orders.find((o) => !partOk(o));
      if (bad) {
        this.reject('own order the host would refuse', bad);
        continue;
      }
      const parts = orders.flatMap(cut);
      if (this.held.length + parts.length <= MAX_HELD) this.held.push(...parts);
      else this.reject('too many orders waiting', wire);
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
      if (++r.count > 5) return;
      let text = '(illisible)';
      try {
        text = JSON.stringify(m)?.slice(0, 200);
      } catch {
        // nested too deep to be written out
      }
      console.warn(`Message ignoré (${why}) :`, text);
    },
  };
  return r;
}

/** A guest's orders as the host takes them: checked, within a seat's share of a bundle (and each its own seat's: Hub.receive). */
function ordersOk(c: unknown): c is Part[] {
  return Array.isArray(c) && c.length <= MAX_ORDERS && c.every((x) => partOk(x)) && bytes(c) <= BATCH_BYTES + 2;
}

interface Guest {
  /** Its orders, by tick. */
  theirs: Map<number, Part[]>;
  /** The first tick of its orders not received yet. */
  missing: number;
  /** The first bundle it has not confirmed; when each unconfirmed one was last sent. */
  acked: number;
  sent: Map<number, number>;
  /** Its match runs (its first orders came). */
  started: boolean;
  heard: number;
  /** Its page said it went to the background (it may be suspended a while). */
  away: boolean;
  /** Its fingerprints, by tick. */
  fp: Map<number, number>;
}

/** The host's side: takes the guests' orders, seals each tick's bundle, hands a seat left to an AI. The host is seat 0. */
export class Hub {
  readonly seat = 0;
  private readonly guests = new Map<number, Guest>();
  private readonly bundles = new Map<number, Bundle>();
  /** Our own orders, by the tick they will run at. */
  private readonly ours = new Map<number, Part[]>();
  private readonly joiner = new Joiner((why, m) => this.r.reject(why, m));
  private readonly out: Outbox;
  /** The next tick to seal; the next tick to run here. */
  private sealed = START;
  private ran = 0;
  /** Seats left, to be handed to an AI by the next bundle. */
  private readonly toAi: number[] = [];
  /**
   * Since when each seat whose orders are missing holds the next bundle, and its deadline's watch (net.ts Twice: a
   * host held up itself does not let go, at its first poll back, of seats whose orders wait to be read).
   */
  /** `rearms`: how many times this wait's deadline check was started again on coming back from an absence. */
  private readonly blocked = new Map<number, { since: number; away: boolean; rearms: number }>();
  private readonly overdue = new Map<number, Twice>();
  private polled = NaN;
  /** When this page last came back from an absence (a poll late by more than 1.5 s). */
  private backAt = -Infinity;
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
    for (const s of humans) if (s > 0 && s < seats) this.guests.set(s, { theirs: new Map(), missing: START, acked: START, sent: new Map(), started: false, heard: now(), away: false, fp: new Map() });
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
  awayOf(seat: number): boolean {
    // A wait under way that was given the minute keeps it for the absence watch too.
    return !!this.guests.get(seat)?.away || !!this.blocked.get(seat)?.away;
  }
  /** Every guest is told when the host's page goes to the background or comes back. */
  away(away: 0 | 1): void {
    for (const seat of this.guests.keys()) this.send(seat, { away });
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
      // Each order names its own seat, as Outbox writes it: one without, or another's, refuses the whole message (it was
      // rewritten to the seat until 2026-12-06: the few bytes added could take eight full shares past PeerJS's bound).
      if (!m.c.every((cmd) => cmd.player === seat)) return this.r.reject('orders for another seat', m);
      if (t >= g.missing && !g.theirs.has(t)) {
        g.theirs.set(t, m.c);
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
    } else if (m.away === 0 || m.away === 1) {
      g.away = m.away === 1;
      // The wait under way keeps the minute once given: back in the foreground, its orders are still on their way.
      const w = this.blocked.get(seat);
      if (w && g.away && !w.away) {
        w.away = true;
        this.overdue.delete(seat); // a passing of the shorter deadline already seen is not confirmed against the longer
      }
    }
    else return this.r.reject('unknown kind', m);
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
        if (!this.blocked.has(seat)) this.blocked.set(seat, { since: now, away: g.away, rearms: 0 });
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
    return this.joiner.join(b.c);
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
    // This page away a while (asleep, held up): its guests cut the link meanwhile and need some seconds to call
    // again and send their orders, so a deadline first found passed on coming back is confirmed later.
    // Counted from the coming back itself: a deadline that falls just after it has what is left of those seconds.
    if (now - this.polled > 1500) {
      this.backAt = now;
      // A passing seen before the absence is seen again, then confirmed with the time to come back: twice per wait
      // at most, so a page often held up (or always slow) still lets go of a seat really gone.
      // Spent only on a passing already seen: a deadline still ahead has nothing to rearm. Two more polls at most.
      for (const [seat, w] of this.blocked) {
        const g = this.guests.get(seat);
        if (g && w.rearms < 2 && this.overdue.has(seat) && now - w.since > this.patience(g, w.away)) {
          w.rearms++;
          this.overdue.delete(seat);
        }
      }
    }
    this.polled = now;
    const confirm = Math.max(CONFIRM_MS, BACK_MS - (now - this.backAt));
    for (const seat of this.overdue.keys()) if (!this.blocked.has(seat)) this.overdue.delete(seat);
    for (const [seat, w] of this.blocked) {
      const g = this.guests.get(seat);
      // Its orders came since the last try to seal: not waited on any more.
      if (!g || g.theirs.has(this.sealed)) {
        this.blocked.delete(seat);
        this.overdue.delete(seat);
        continue;
      }
      if (!this.overdue.has(seat)) this.overdue.set(seat, new Twice());
      if (this.overdue.get(seat)!.sure(now - w.since > this.patience(g, w.away), now, confirm)) this.drop(seat, 'late');
    }
    // A guest that keeps sending orders but never confirms the bundles: they would pile up here.
    for (const [seat, g] of this.guests) if (this.sealed - g.acked > 2 * WINDOW) this.drop(seat, 'late');
  }

  /**
   * How long a seat holding the match is waited for: longer while its match has not started, and the whole minute
   * once its page said it went to the background (it may be suspended: the same minute its absence is given).
   */
  private patience(g: Guest, away: boolean): number {
    return g.away || away ? Math.max(AWAY_MS, g.started ? LAG_MS : JOIN_MS) : g.started ? LAG_MS : JOIN_MS;
  }

  /** The seats holding the match for a while (each with the seconds left before an AI takes over). */
  waiting(): { seat: number; left: number; started: boolean }[] {
    const now = this.now();
    return [...this.blocked]
      .filter(([, w]) => now - w.since >= QUIET_MS)
      .map(([seat, w]) => {
        const g = this.guests.get(seat);
        return { seat, started: !!g?.started, left: Math.max(0, Math.ceil(((g ? this.patience(g, w.away) : LAG_MS) - (now - w.since)) / 1000)) };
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
  private readonly unacked = new Map<number, { c: Part[]; at: number }>();
  private readonly joiner = new Joiner((why, m) => this.r.reject(why, m));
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
  /** The host said its page went to the background (it may be suspended a while). */
  away = false;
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
      if (!Array.isArray(c) || c.length > MAX_ORDERS * this.seats || !c.every((x) => partOk(x) && seatOk(x.player))) return this.r.reject('malformed bundle', m);
      // Seats handed to an AI: guests' seats (never the host's), each once.
      if (!Array.isArray(ai) || ai.length >= this.seats || !ai.every((s) => seatOk(s) && s > 0 && this.humans.includes(s)) || new Set(ai).size !== ai.length) return this.r.reject('malformed bundle', m);
      if (t >= this.missing && !this.bundles.has(t)) {
        this.bundles.set(t, { c: c as Part[], ai: ai as number[] });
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
    else if (m.away === 0 || m.away === 1) this.away = m.away === 1;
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
    return this.joiner.join(b.c);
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
      if (this.pings.length > MAX_PINGS) this.pings.shift();
      this.send({ p: now, a: this.missing });
    }
    // A host that never confirms our orders (an honest one does within its delay): the match with it is over.
    if (this.unacked.size > MAX_UNACKED) {
      this.ended ??= 'host-left';
      return;
    }
    const late = Math.max(250, 1.5 * Math.max(0, ...this.trips));
    // A few dozen a pass (as the host does): the rest on the next ones.
    let n = 0;
    for (const [t, u] of this.unacked) if (now - u.at > late && n++ < 64) this.resend(t, u, now);
  }

  reconnected(): void {
    const now = this.now();
    this.heard = now;
    if (this.unacked.size > MAX_UNACKED) return void (this.ended ??= 'host-left'); // as in poll: never resent in bulk
    for (const u of this.unacked.values()) u.at = -Infinity; // all due: poll sends them, a few dozen a pass
    this.poll();
    for (const p of this.prints) this.send(p);
  }

  private resend(t: number, u: { c: Part[]; at: number }, now: number): void {
    u.at = now;
    this.send({ t, c: u.c, a: this.missing });
  }
}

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
  /** Each seat's team: who a line to allies reaches. */
  teams: readonly number[] = [],
): { lock: Hub | Spoke; leave: () => void; again: () => void; lost: () => void; say: (text: string, to: ChatTo) => boolean; onSay: (from: number, text: string, to: ChatTo) => void } {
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
  let unavailable: (message: string) => void = () => {};
  /** A guest's call is open (set below). */
  let linking = () => false;
  /** The host's name was got at the introduction server. */
  let opened = false;
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') unavailable(String((e as { message?: unknown }).message ?? ''));
    // The host's name taken while it was away from the introduction server, the match under way: its channels are
    // its guests' still, the match goes on (no new guest call can come in meanwhile).
    if (e.type === 'unavailable-id' && opened) return;
    if (e.type === 'unavailable-id') set('error', 'Ce code de partie est déjà pris.');
    else if (e.type === 'invalid-id') set('error', 'Code de partie invalide : vérifiez le lien.');
    else if (e.type === 'browser-incompatible') set('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    // Never found: given up after a while. Once in the match, a host not answering is a cut: watched by the match (netgroupui).
    // (Not while a call is open, proving itself: the word may be an older call's, come late.)
    // A guest's calls only: the host's own « no such page » are about guests it asks for (Absence), never about itself.
    else if (e.type === 'peer-unavailable' && !host && !hostPage && !linking() && performance.now() - began > FIND_MS) set('error', "L'hôte de la partie est introuvable.");
    else if (e.type === 'peer-unavailable' && !host && !hostPage && !linking()) set('connecting', "L'hôte n'est pas encore là, nouvel essai…");
    // Said only while looking for the match: later, the link's own state (cut, back) tells what matters.
    else if (status === 'connecting' && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) set('connecting', NO_SERVER);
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
    /**
     * Each seat's page address at the introduction server; and, once its channel is lost, what the server says of it
     * (net.ts Absence: a page closed, which says nothing, is no longer known there; one cut off still is).
     */
    const addresses = new Map<number, string>();
    const absent = new Map<number, Absence>();
    const unwatchHost = watchAway((away) => hub.away(away));
    let probed = -Infinity;
    unavailable = (message) => {
      for (const [s, id] of addresses)
        if (message.includes(id) && hub.has(s) && !conns.has(s)) {
          if (!absent.has(s)) absent.set(s, new Absence());
          if (absent.get(s)!.missing(performance.now(), hub.awayOf(s))) hub.drop(s, 'left');
        }
    };
    /** The number of each seat's channel in use (channels are numbered as they come): an older one never displaces it. */
    const bound = new Map<number, number>();
    let channels = 0;
    peer.on('open', () => {
      opened = true;
      set('connected');
    });
    peer.on('connection', (c) => {
      const number = ++channels;
      // A channel that never proves its seat goes.
      const lapse = setTimeout(() => seatOf(c) === undefined && c.close(), 8000);
      const rate = new Rate();
      /** The guest's proof was read (one a channel). */
      let answered = false;
      /** The seat this channel asks for, its page, and our challenge to it. */
      let asked: { seat: number; page: string; ch: string } | null = null;
      const refuse = (no: NoWhy) => {
        sendOn(c, { no } satisfies GroupMessage);
        setTimeout(() => c.close(), 500);
      };
      c.on('data', (d) => {
        const s = seatOf(c);
        // A flood (counted before anything is read): a seat taken in is let go, a channel without one closed.
        if (rate.over(performance.now())) return s !== undefined ? hub.drop(s, 'late') : c.close();
        if (!fits(d)) return;
        if (s !== undefined) return 'say' in d ? hear(s, d) : hub.receive(s, d);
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
          void proof(keys[want], d.n as string, 'h', c.peer).then((pf) => {
            sendOn(c, { ch, pf } satisfies GroupMessage);
            if (!hub.has(want)) refuse(hub.outWhy(want) ?? 'seat');
            else if (pages.has(want) && pages.get(want) !== page) refuse('taken');
          });
        } else if ('pr' in d && asked && !answered && typeof d.pr === 'string') {
          const a = asked;
          answered = true;
          void proof(keys[a.seat], a.ch, 'g', c.peer).then((want) => {
            if (!c.open) return;
            if (d.pr !== want || !hub.has(a.seat) || (pages.has(a.seat) && pages.get(a.seat) !== a.page)) return refuse('seat');
            // Proven. An older channel finishing late never displaces a newer one in use for the seat.
            const old = conns.get(a.seat);
            if (old?.open && (bound.get(a.seat) ?? 0) > number) return c.close();
            clearTimeout(lapse);
            pages.set(a.seat, a.page);
            bound.set(a.seat, number);
            conns.set(a.seat, c);
            addresses.set(a.seat, c.peer);
            absent.delete(a.seat);
            if (old && old !== c) old.close();
            sendOn(c, { ok: me } satisfies GroupMessage);
            hub.reconnected(a.seat);
            sendOn(c, { away: awayNow() } satisfies GroupMessage);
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
    /** Each guest's chat lines, held to CHAT_HEAR whatever its page sends, then passed on to the seats they reach. */
    const chatRates = new Map<number, ChatRate>();
    /** Passes a line on: how many seats it went to. */
    const pass = (from: number, text: string, to: ChatTo) => {
      let n = 0;
      for (const [s, c] of conns)
        if (chatReaches(s, from, to, teams) && c.open) {
          sendOn(c, { say: text, to, from } satisfies GroupMessage);
          n++;
        }
      if (chatReaches(0, from, to, teams)) out.onSay(from, text, to);
      return n;
    };
    const hear = (from: number, d: Record<string, unknown>) => {
      const line = readChat(d);
      if (!line || line.from !== undefined) return; // a guest never says who sends: the host does
      if (!chatRates.has(from)) chatRates.set(from, new ChatRate(CHAT_HEAR));
      if (chatRates.get(from)!.take(performance.now())) pass(from, line.text, line.to);
    };
    /** Each linked seat's silence watch (net.ts Quiet), new with each channel. */
    // (and each seat whose channel was closed from its side: when)
    const quiets = new Map<DataConnection, Quiet>();
    stop = every(250, () => {
      if (peer.disconnected && !peer.destroyed) peer.reconnect();
      for (const c of quiets.keys()) if (![...conns.values()].includes(c)) quiets.delete(c);
      if (performance.now() - probed > PROBE_MS) {
        probed = performance.now();
        for (const [s, id] of addresses) if (hub.has(s) && !conns.has(s)) probe(peer, id, () => absent.delete(s));
      }
      // A guest silent for a while: its channel is taken as cut (it calls again; the wait for its orders goes on).
      for (const [s, c] of conns) {
        if (!quiets.has(c)) quiets.set(c, new Quiet());
        if (quiets.get(c)!.cut(hub.heardOf(s), performance.now())) {
          conns.delete(s);
          c.close();
        }
      }
      hub.poll();
    });
    const out = {
      lock: hub,
      again: () => {},
      lost: () => {},
      say: (text: string, to: ChatTo) => {
        const say = cleanChat(text);
        return !!say && pass(0, say, to) > 0; // false: no guest linked to read it
      },
      onSay: (_from: number, _text: string, _to: ChatTo) => {},
      leave: () => {
        hub.bye();
        unwatchHost();
        stop();
        farewell(conns.values(), peer); // the goodbyes go out first
      },
    };
    return out;
  }
  let conn: DataConnection | null = null;
  let calling: DataConnection | null = null;
  /** When the call under way was made, and whether it is still going (not closed): a slow one is given time. */
  let dialed = -Infinity;
  let pending = false;
  const key = keys[seat] ?? '';
  // Which call it was is not said (and the word may come late, a newer call under way): the call is only no longer
  // given its long wait, so the next one goes 3 s after it was made.
  /** In the match, the channel lost: what the introduction server says of the host's page (net.ts Absence). */
  const hostAbsent = new Absence();
  unavailable = () => {
    if (!calling?.open) pending = false; // an open call (proving itself) is not the one that found nobody
    if (hostPage && !conn && !calling?.open && hostAbsent.missing(performance.now(), spoke.away)) set('ended', 'host-left');
  };
  linking = () => !!calling?.open;
  const spoke = new Spoke(seat, seats, humans, (m) => sendOn(conn, m));
  /** Each sender's chat lines, as the host passes them on. */
  const chatRates = new Map<number, ChatRate>();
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
    const rate = new Rate();
    c.on('data', (d) => {
      if (dead) return;
      if (rate.over(performance.now())) return c.close();
      if (!fits(d)) return;
      if (++waiting > MAX_WAITING) return c.close();
      queue = queue.then(() => read(d)).catch(() => c.close()).finally(() => waiting--);
    });
    const read = async (d: Record<string, unknown>) => {
      if (dead) return;
      if ('ch' in d) {
        if (proven || !nonceOk(d.ch) || typeof d.pf !== 'string') return;
        // Not the seat's key: a page squatting the code, not our host. Nothing of ours goes to it.
        if (d.pf !== (await proof(key, n, 'h', peer.id))) return c.close();
        const pr = await proof(key, d.ch, 'g', peer.id);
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
        hostAbsent.back();
        pending = false;
        spoke.reconnected();
        sendOn(c, { away: awayNow() } satisfies GroupMessage);
        set('connected');
      } else if ('no' in d) {
        c.close();
        const why = typeof d.no === 'string' && Object.hasOwn(NO, d.no) ? (d.no as NoWhy) : 'seat';
        if (why === 'left' || why === 'late' || why === 'desync') return set('ended', why);
        set('error', NO[why]);
      } else if (c === conn && 'say' in d) {
        // Passed on by the host, which says who sent it (never this page itself), each sender held to CHAT_HEAR.
        const line = readChat(d, seats);
        if (!line || line.from === undefined || line.from === seat) return;
        if (!chatRates.has(line.from)) chatRates.set(line.from, new ChatRate(CHAT_HEAR));
        if (chatRates.get(line.from)!.take(performance.now())) out.onSay(line.from, line.text, line.to);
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
  const quiet = new Quiet();
  const unwatch = watchAway((away) => sendOn(conn, { away } satisfies GroupMessage));
  stop = every(250, () => {
    if (status === 'ended' || status === 'error') return stop();
    if (peer.disconnected && !peer.destroyed) peer.reconnect();
    if (conn && quiet.cut(spoke.heard, performance.now())) drop(conn);
    // Called again a while after a call failed; one still under way is given longer (a slow network takes seconds).
    if (!conn && peer.open && performance.now() - dialed > (pending ? 12_000 : 3000)) dial();
    if (!conn && !hostPage && performance.now() - began > DIRECT_MS && status === 'connecting') set('connecting', NO_DIRECT);
    if (conn) spoke.poll();
    if (spoke.ended) set('ended', spoke.ended);
  });
  const out = {
    lock: spoke,
    again: () => {},
    lost: () => {},
    /** To the host, which passes it on (to allies only, for `team`). */
    /** False when nothing went: the link to the host is cut. */
    say: (text: string, to: ChatTo) => {
      const say = cleanChat(text);
      if (!say || !conn?.open) return false;
      sendOn(conn, { say, to } satisfies GroupMessage);
      return true;
    },
    onSay: (_from: number, _text: string, _to: ChatTo) => {},
    leave: () => {
      if (status !== 'ended') sendOn(conn, { bye: 1 } satisfies GroupMessage);
      unwatch();
      stop();
      farewell([conn], peer);
    },
  };
  return out;
}

/* ---------------------------------------------------------------- the waiting room */

/** One seat of the waiting room: who plays it ('host', 'net': a player online, an AI level, 'none': closed). */
interface GroupSeat {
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
const SEAT_CONTROLS = ['host', 'net', 'easy', 'normal', 'hard', 'none'];
/**
 * Host to guest: `v` its build, `setup` with `you` (the guest's seat, -1: none free), `go` the match, `full` no room.
 * Guest to host: `hi`, `camp`, `went`. Either way `say`, a chat line to everybody (chat.ts), passed on by the host with `from`.
 */
type GroupLobbyMessage = ChatWire | { v: string; host?: string; pub?: string; sig?: string } | { setup: GroupSetup; you: number } | { go: GroupGo; id: number } | { full: 1 } | { hi: string; v: string; n?: string } | { camp: string } | { went: number };

const id = (v: unknown) => typeof v === 'string' && v.length <= MAX_MAP_ID && /^[a-z0-9-]+$/.test(v);
/** A waiting room's message, checked for shape (either way). */
export function groupLobbyOk(m: Record<string, unknown>): m is GroupLobbyMessage {
  // One kind per message: a greeting hidden in a setup would be checked as a setup, then read as a greeting.
  // `v` alone is the host's word on its build; with `hi`, part of a guest's greeting (read so on each side).
  if (['setup', 'go', 'full', 'hi', 'camp', 'went', 'say', ...('hi' in m ? [] : ['v'])].filter((k) => k in m).length > 1) return false;
  if ('say' in m) return readChat(m, MAX_SEATS)?.to === 'all';
  const seatOk = (s: unknown) => isRecord(s) && typeof s.control === 'string' && SEAT_CONTROLS.includes(s.control) && id(s.faction) && int(s.team) && s.team >= 0 && s.team < MAX_SEATS;
  if ('setup' in m) return isRecord(m.setup) && Array.isArray(m.setup.seats) && m.setup.seats.length === MAX_SEATS && m.setup.seats.every(seatOk) && id(m.setup.map) && int(m.you) && m.you >= -1 && m.you < MAX_SEATS;
  if ('go' in m) {
    const g = m.go;
    return isRecord(g) && typeof g.p === 'string' && /^[a-z]+\.[a-z0-9-]+\.\d(,[a-z]+\.[a-z0-9-]+\.\d){1,7}$/.test(g.p) && id(g.map) && int(g.seed) && g.seed >= 0 && int(g.seat) && g.seat > 0 && g.seat < MAX_SEATS && keyOk(g.key) && int(m.id);
  }
  if ('full' in m) return m.full === 1;
  if ('hi' in m) return typeof m.hi === 'string' && /^[a-z0-9]{1,40}$/.test(m.hi) && typeof m.v === 'string' && (m.n === undefined || nonceOk(m.n));
  if ('camp' in m) return id(m.camp);
  if ('went' in m) return int(m.went);
  const b64 = (v: unknown) => v === undefined || (typeof v === 'string' && v.length <= 200 && /^[A-Za-z0-9+/=]*$/.test(v));
  if ('v' in m) return typeof m.v === 'string' && (m.host === undefined || nonceOk(m.host)) && b64(m.pub) && b64(m.sig);
  return false;
}

/**
 * The waiting room's links: the host takes in up to `MAX_SEATS - 1` pages (`join`/`leave` tell who comes and goes,
 * each by its page id); a guest calls the host and keeps calling after a cut. Messages are checked (groupLobbyOk) before
 * `message` hears them; a guest only hears the host once it said the same build.
 */
/** Each room's host page as this page first met it: kept across a « Réessayer », until this page is reloaded. */
const roomHosts = new Map<string, string>();

/*
 * The host's print. A room's code alone names no one: any page may open it. The host's page has a key pair of its own
 * (ECDSA P-256); the invitation link carries the print of its public key (`&h=`), and the host signs each guest's
 * challenge: a guest come by the link takes as its host only the page holding that key. A code typed by hand has no
 * print: the guest is told its host is not checked.
 */
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const printOf = async (pub: BufferSource) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', pub))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
const signed = (room: string, n: string, guest: string) => encoder.encode(`xcraft-salon:${room}:${n}:${guest}`);
/** A print read from a link (`&h=…`), or null. */
export function readPrint(text: string): string | null {
  const h = /[?&]h=([^&#\s]*)/i.exec(text)?.[1];
  // A print cut short or mangled is no print the host can prove: refused, never taken as « none ».
  return h === undefined ? null : /^[0-9a-f]{16}$/i.test(h) ? h.toLowerCase() : '?';
}
/** The host page's key pair for `room`, kept for the tab (a reload of the waiting room keeps its link good). */
async function hostIdentity(room: string): Promise<{ pub: string; print: string; sign: (n: string, guest: string) => Promise<string> }> {
  const at = `xcraft.groupe.hote.${room}`;
  let pair: CryptoKeyPair | null = null;
  try {
    const kept = JSON.parse(sessionStorage.getItem(at) ?? 'null');
    if (kept) pair = { privateKey: await crypto.subtle.importKey('jwk', kept.d, ALG, true, ['sign']), publicKey: await crypto.subtle.importKey('jwk', kept.q, ALG, true, ['verify']) };
  } catch {
    // none kept, or unreadable: a new one
  }
  if (!pair) {
    pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
    try {
      sessionStorage.setItem(at, JSON.stringify({ d: await crypto.subtle.exportKey('jwk', pair.privateKey), q: await crypto.subtle.exportKey('jwk', pair.publicKey) }));
    } catch {
      // not kept: a reload of the waiting room makes a new link
    }
  }
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  const key = pair.privateKey;
  return { pub: toB64(raw), print: await printOf(raw), sign: async (n, guest) => toB64(await crypto.subtle.sign(SIG, key, signed(room, n, guest))) };
}
/** Whether `pub` is the key of `print`, and `sig` its signature of this guest's challenge. */
async function hostProven(print: string, room: string, n: string, guest: string, pub: unknown, sig: unknown): Promise<boolean> {
  try {
    if (typeof pub !== 'string' || typeof sig !== 'string') return false;
    const raw = fromB64(pub);
    if ((await printOf(raw)) !== print) return false;
    return await crypto.subtle.verify(SIG, await crypto.subtle.importKey('raw', raw, ALG, false, ['verify']), fromB64(sig), signed(room, n, guest));
  } catch {
    return false;
  }
}

export function openGroupLobby(
  room: string,
  host: boolean,
  on: {
    status: (s: 'waiting' | 'here' | 'gone' | 'trouble' | 'error', detail?: string) => void;
    join?: (page: string) => void;
    leave?: (page: string) => void;
    message: (page: string, m: GroupLobbyMessage) => void;
  },
  /** A guest's: the host's print from the invitation link (none: a code typed by hand, the host is not checked). */
  print: string | null = null,
): { send: (page: string, m: GroupLobbyMessage) => void; close: () => void; print: Promise<string> } {
  // No Web Crypto (a page not served securely): neither the host's print nor the match's proofs can be made.
  const NO_CRYPTO = 'Ce navigateur (ou cette adresse non sécurisée) ne permet pas le jeu à plusieurs.';
  if (!globalThis.crypto?.subtle) {
    setTimeout(() => on.status('error', NO_CRYPTO));
    return { send: () => {}, close: () => {}, print: Promise.resolve('') };
  }
  const lobbyId = `xcraft-glob-${room}`;
  // A key pair refused (Web Crypto there, ECDSA not): said, and the room closed, rather than a link never ready.
  const identity = host
    ? hostIdentity(room).catch(() => {
        clearInterval(watch);
        peer.destroy();
        on.status('error', NO_CRYPTO);
        return null;
      })
    : null;
  const peer = host ? new Peer(lobbyId) : new Peer();
  const began = performance.now();
  const conns = new Map<string, DataConnection>();
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id') on.status('error', 'Ce code de partie est encore pris (une ancienne page ?) : Réessayer en ouvre un autre.');
    else if (e.type === 'browser-incompatible') on.status('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    else if (e.type === 'peer-unavailable' && conn?.open) return; // a late answer to an older call: this one works
    else if (e.type === 'peer-unavailable' && performance.now() - began > 60_000) on.status('error', 'Partie introuvable : vérifiez le lien ou le code.');
    else if (e.type === 'peer-unavailable') {
      on.status('trouble', 'Aucun salon ouvert avec ce code pour l’instant : vérifiez le code. Nouvel essai…');
      setTimeout(dial, 2000);
    } else if (!conn?.open && !conns.size && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) on.status('trouble', NO_SERVER);
  });
  const me = nonce();
  let conn: DataConnection | null = null;
  let calledAt = 0;
  /** The host page this guest first met in the room: another page opening the same code later is not its room. */
  let hostPage = roomHosts.get(room) ?? '';
  const NOT_HOST = "La page qui tient ce salon n'est pas celle de votre hôte (son lien ne correspond pas) : demandez-lui un nouveau lien.";
  const OTHER_ROOM = "Ce salon a été rouvert par une autre page que celle de votre hôte. Si c'est bien lui (sa page rechargée), rechargez la vôtre pour le rejoindre.";
  const dial = () => {
    if (conn?.open || peer.destroyed || !peer.open) return;
    conn?.close();
    calledAt = performance.now();
    const c = (conn = peer.connect(lobbyId, { reliable: true, serialization: 'json' }));
    let checked = false;
    /** Our challenge to the host, signed by it when we hold its print. */
    const n = nonce();
    c.on('open', () => {
      sendOn(c, { hi: me, v: VERSION, n } satisfies GroupLobbyMessage);
      // A host page that never says its build (stuck, or not a game page): called again.
      setTimeout(() => !checked && c === conn && c.close(), 8000);
    });
    // One message after the other, the signature's check (asynchronous) included.
    let queue = Promise.resolve();
    let waiting = 0;
    const rate = new Rate();
    c.on('data', (d) => {
      // A flood: the channel goes (as in the match).
      if (rate.over(performance.now())) return c.close();
      if (c !== conn || !isRecord(d) || bytes(d) >= MAX_MESSAGE || !groupLobbyOk(d)) return;
      if (++waiting > 64) return c.close();
      queue = queue.then(() => read(d)).catch(() => c.close()).finally(() => waiting--);
    });
    const read = async (d: GroupLobbyMessage) => {
      if (c !== conn) return;
      if ('v' in d && !('hi' in d)) {
        if (checked) return;
        const refuse = (why: string) => {
          if (c !== conn) return;
          conn = null;
          c.close();
          on.status('error', why);
        };
        if (d.v !== VERSION) return refuse(OTHER_VERSION);
        // Come by the link: only the page holding the key of its print. By the code alone: the first page met.
        if (print ? !(await hostProven(print, room, n, peer.id, d.pub, d.sig)) : !d.host || (hostPage && d.host !== hostPage)) return refuse(print ? NOT_HOST : OTHER_ROOM);
        if (c !== conn) return;
        if (!print) roomHosts.set(room, (hostPage = d.host!));
        checked = true;
        return on.status('here', print ? undefined : 'unchecked');
      }
      if (checked) on.message('host', d);
    };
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
    peer.on('open', () => !peer.destroyed && on.status('waiting'));
    peer.on('connection', (c) => {
      let page = '';
      /** Its hello was read (one a channel: each costs a signature). */
      let greeted = false;
      const lapse = setTimeout(() => !page && c.close(), 8000);
      const rate = new Rate();
      c.on('data', (d) => {
        if (rate.over(performance.now())) return c.close();
        if (!isRecord(d) || bytes(d) >= MAX_MESSAGE || !groupLobbyOk(d)) return;
        if (page) return on.message(page, d);
        if (greeted || !('hi' in d)) return;
        greeted = true;
        void identity!.then(async (id) => {
          if (!id) return;
          // Our build, and our signature of its challenge (a guest come by the link checks it against the link's print).
          const sig = d.n ? await id.sign(d.n, c.peer) : undefined;
          if (!c.open) return;
          sendOn(c, { v: VERSION, host: me, pub: id.pub, sig } satisfies GroupLobbyMessage);
          if (d.v !== VERSION) return void setTimeout(() => c.close(), 500);
          if (conns.has(d.hi) || conns.size >= MAX_SEATS - 1) {
            sendOn(c, { full: 1 } satisfies GroupLobbyMessage);
            return void setTimeout(() => c.close(), 500);
          }
          clearTimeout(lapse);
          page = d.hi;
          conns.set(page, c);
          on.join?.(page);
        });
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
    /** The host's print, for its invitation link ('' on a guest's page). */
    print: identity ? identity.then((id) => id?.print ?? '') : Promise.resolve(''),
    close: () => {
      clearInterval(watch);
      peer.destroy();
    },
  };
}
