import { AWAY_MS, int, CONFIRM_MS, Twice, isRecord, MIN_DELAY, START } from '../net';
import type { Command } from '../sim/world';
import { BACK_MS, type Bundle, bytes, type GroupMessage, JOIN_MS, Joiner, LAG_MS, MAX_MESSAGE, ordersOk, Outbox, type OutWhy, type Part, QUIET_MS, rejecter, WINDOW } from './wire';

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
