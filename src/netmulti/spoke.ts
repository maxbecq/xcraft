import { int, MAX_PINGS, MAX_UNACKED, isRecord, MAX_DELAY, MIN_DELAY, START } from '../net';
import type { Command } from '../sim/world';
import { type Bundle, bytes, type GroupMessage, Joiner, MAX_MESSAGE, MAX_ORDERS, Outbox, type OutWhy, type Part, partOk, rejecter, WINDOW } from './wire';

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
