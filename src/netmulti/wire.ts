import { type ChatWire } from '../chat';
import { commandOk, isRecord, MAX_DELAY, START } from '../net';
import { MAX_IDS } from '../sim/validate';
import type { Command } from '../sim/world';

/** Seats in a group game (a 4 v 4). */
export const MAX_SEATS = 8;
/** Each seat's orders for one tick, and one order, within these (bytes): a bundle of eight stays under PeerJS's 16 300
 * (2 400 for six seats until 2026-12-06: the same 14 400 in all). */
const BATCH_BYTES = 1_800;
// One order goes whole as long as it fits a seat's share; a bigger one crosses in parts (`more`: another follows), joined
// again into one order on every page before it runs (Joiner): cut, each part would lay out its own formation.
const ORDER_BYTES = BATCH_BYTES;
/** Orders in one seat's tick: well above anything a player can give. */
export const MAX_ORDERS = 32;
/** How far ahead of the first missing tick orders may be: a delay, plus what loss may leave out. */
export const WINDOW = 8 * MAX_DELAY;
/**
 * The host waits this long on a seat whose orders hold the match before handing it to an AI: longer while that seat's
 * match has not started (its page may still be loading, or never came).
 */
export const LAG_MS = 30_000;
export const JOIN_MS = 60_000;
/** A host back from an absence gives its guests this long to be back too before letting go of their seats. */
export const BACK_MS = 10_000;
/** Waits shorter than this go unsaid. */
export const QUIET_MS = 2000;
/**
 * PeerJS refuses to send a JSON message this big or bigger: nothing honest comes in larger. PeerJS hands over the
 * decoded object, not its bytes: the check is on the object written out again (the same JSON, as every message is).
 */
export const MAX_MESSAGE = 16_300;
/** A guest's own orders waiting for a free tick, at most (more is a flood: refused). */
const MAX_HELD = 8 * 32;
/** Messages of one channel waiting to be read, at most (a resend after a cut is a few dozen). */
export const MAX_WAITING = 512;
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

export const encoder = new TextEncoder();
/** A value's size as JSON; one that cannot be written out (nested too deep) counts as too big for anything. */
export const bytes = (v: unknown) => {
  try {
    return encoder.encode(JSON.stringify(v)).length;
  } catch {
    return Infinity;
  }
};

/** One tick's orders as the host sealed them, and the seats handed to an AI from that tick on. */
export interface Bundle {
  c: Part[];
  ai: number[];
}

/** An order as it crosses the network: whole, or one part of it (`more`: the next part of the same order follows). */
export type Part = Command & { more?: 1 };

/** An order or part well formed: the order's own check, and `more` only as a flag. */
export function partOk(x: unknown): x is Part {
  if (!isRecord(x) || (x.more !== undefined && x.more !== 1)) return false;
  const { more: _, ...c } = x;
  return commandOk(c);
}

/**
 * Joins the parts of each seat's orders again, the same way on every page (the bundles are the same): an order cut to
 * cross runs whole, at the tick of its last part. A part that does not follow its seat's last one starts again.
 */
export class Joiner {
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
export type OutWhy = 'left' | 'late' | 'desync';
/** Why the host turned a page away: another build, no such seat (or no key for it), a seat another page holds, or let go. */
export type NoWhy = 'version' | 'seat' | 'taken' | OutWhy;

/** A random word: a page's id, a challenge. */
export const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');
export const nonceOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{16}$/.test(v);
/** Told a guest whose build is not the host's. */
export const OTHER_VERSION = "L'hôte a une autre version du jeu : rechargez la page (tous).";

/** A seat's own orders, shaped as the host checks them and posted to the ticks they run at (net.ts Lockstep does the same). */
export class Outbox {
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
export function rejecter(): { count: number; reject: (why: string, m: unknown) => void } {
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
export function ordersOk(c: unknown): c is Part[] {
  return Array.isArray(c) && c.length <= MAX_ORDERS && c.every((x) => partOk(x)) && bytes(c) <= BATCH_BYTES + 2;
}
