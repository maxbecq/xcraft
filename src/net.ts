import Peer, { type DataConnection } from 'peerjs';
import { CHAT_HEAR, ChatRate, type ChatTo, type ChatWire, cleanChat, readChat } from './chat';
import { MAP_MAX_CHARS, MAX_MAP_ID } from './mapcheck';
import { commandOk, MAX_IDS } from './sim/validate';
import type { Command } from './sim/world';

/** The orders' check, the simulation's own (net and replay files share it). */
export { commandOk };

/**
 * Two-player lockstep over WebRTC. Both browsers run the same deterministic simulation; each tick, each side sends
 * the orders it gave, to be carried out a few ticks later on both sides. A tick is only simulated once the other
 * side's orders for it have arrived, so a slow connection stalls the game rather than letting it drift apart.
 * PeerJS's public server only introduces the two browsers to each other.
 *
 * `Lockstep` is the protocol alone (no network: `send` and `receive`), so tests can run two of them over a link that
 * delays, drops and reorders; `connect` plugs it into PeerJS, reconnecting after a cut.
 */
/** The first ticks carry nobody's orders: both sides start them at once. */
export const START = 4;
/** The input delay, in ticks, stays within these; it follows the measured round trip. */
export const MIN_DELAY = 2;
export const MAX_DELAY = 15;
/** This page's build: two different ones may not simulate alike, so they never play together. */
export const VERSION = typeof __COMMIT__ === 'string' ? __COMMIT__ : 'dev';
const OTHER_VERSION = 'Votre ami a une autre version du jeu : rechargez la page (tous les deux).';
/** Room codes avoid letters that read alike (0/O, 1/I/L). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * `t`: our orders for tick t; `a`: the first tick of theirs we still miss (everything before it arrived), on every
 * message, so each side forgets what the other has. `h`/`v`: a state fingerprint (`e`: the game ended before tick `h`).
 * `p`/`q`: ping and its echo. `hi`: who this page is and its build, first thing on every connection. `bye`: leaving the
 * match on purpose (`d`: the two games were seen to differ at that tick; `won`: the other side is taken as gone, a forfeit). `again`: a rematch
 * asked for; `go`: the host's room for it, once both asked; `went`: the guest's answer; `goOk`: the host has that answer
 * and goes, so the guest goes too (never on silence alone: a cut would leave the two on different pages). `say`: a chat
 * line (chat.ts), read beside the match, never by the Lockstep.
 */
export type Message = { t: number; c: Command[]; a: number } | { h: number; v: number; e?: 1 } | { p: number; a: number } | { q: number } | { hi: string; v?: string } | { bye: 1; d?: number; won?: 1 } | { away: 0 | 1 } | { again: 1 } | { go: string } | { went: 1 } | { againOk: 1 } | { nogo: 1 } | { goOk: 1 } | ChatWire;

export class Lockstep {
  /** The other side's orders, by tick. */
  private readonly theirs = new Map<number, Command[]>();
  /** Our orders, by the tick they will run at. */
  private readonly ours = new Map<number, Command[]>();
  /** Our orders the other side has not confirmed yet, with when they were last sent. */
  private readonly unacked = new Map<number, { c: Command[]; at: number }>();
  /** Orders given while the delay shrinks, waiting for the next free tick. */
  private held: Command[] = [];
  /** The next tick our orders go to. */
  private next = START;
  /** The first tick of theirs not received yet. */
  private missing = START;
  private readonly mine = new Map<number, number>();
  private readonly their = new Map<number, number>();
  /** Recent round trips, ms. */
  private readonly trips: number[] = [];
  private pinged = -Infinity;
  /** Our last pings (their times), the only echoes taken. */
  private readonly pings: number[] = [];
  /** When the other side was last heard from (any message). */
  heard: number;
  /** Ticks between giving an order and carrying it out. */
  delay = START;
  /** The first tick where the two games were found to differ. */
  desync: number | null = null;
  /** The other side left the match on purpose. */
  left = false;
  /** The other side said its page went to the background (a phone locked, another app): it may be suspended a while. */
  away = false;
  /**
   * The other side ended the match by forfeit, saying it won (this side taken as gone). Never a defeat on its word
   * alone: it only keeps this side, if it was itself held up as long (a block both ways), from claiming the win too.
   */
  claimed = false;
  /** The tick before which our game ended, and the other side's (each says it with its fingerprint then). */
  private end: number | null = null;
  private endSum = 0;
  private theirEnd: number | null = null;
  /** The last tick run. */
  private ran = -1;

  /** `player`: 0 hosts the room, 1 joins it. */
  constructor(
    readonly player: number,
    private readonly send: (m: Message) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.heard = now();
  }

  /** The other side's game has ended (it said so with its fingerprint): ours must reach that tick too. */
  get theirEnded(): boolean {
    return this.theirEnd !== null;
  }

  /**
   * Trust boundary: everything the other side sends is checked for shape and kept within bounds before it is used,
   * whatever a modified page might send. A message that fails is ignored (orders not taken stall the game, and the
   * other side is then counted absent).
   */
  receive(raw: unknown): void {
    if (!isRecord(raw)) return this.reject('not an object', raw);
    const m = raw;
    if ('t' in m) {
      const t = m.t;
      // Never past what our own orders allow: the other side cannot run a tick before ours for it arrived, so an honest
      // one stays within its delay of `next`; the store is bounded by how far this side has played, not by what came.
      if (!int(t) || t > this.next + WINDOW) return this.reject('tick out of reach', m);
      // Checked even for a tick already here (a resend): only a well-formed message is a sign of life.
      if (!Array.isArray(m.c) || m.c.length > MAX_ORDERS || !m.c.every((c) => commandOk(c))) return this.reject('malformed orders', m);
      if (t >= this.missing && !this.theirs.has(t)) {
        // The other side only ever orders its own units.
        this.theirs.set(t, (m.c as Command[]).map((cmd) => ({ ...cmd, player: 1 - this.player })));
        while (this.theirs.has(this.missing)) this.missing++;
      } // else sent again: a resend crossing an ack, still a sign of life
    } else if ('h' in m) {
      // Only recent fingerprints (one every 100 ticks), a few at a time.
      if (!int(m.h) || !int(m.v) || Math.abs(m.h - this.missing) > 1000) return this.reject('malformed fingerprint', m);
      this.their.set(m.h, m.v);
      if (this.their.size > 16) this.their.delete(this.their.keys().next().value!);
      this.compare(m.h);
      if (m.e === 1 && this.theirEnd === null) {
        this.theirEnd = m.h;
        // Ours ended elsewhere, or not at all though it ran past theirs: the two games differ.
        if (this.end !== null ? this.end !== m.h : this.ran >= m.h) this.desync ??= Math.min(m.h, this.end ?? m.h);
      }
    } else if ('p' in m) {
      if (typeof m.p !== 'number' || !Number.isFinite(m.p)) return this.reject('malformed ping', m);
      this.send({ q: m.p });
    } else if ('q' in m) {
      // Only the echo of a ping of ours counts: a made-up one would set our orders' delay at will.
      if (typeof m.q !== 'number' || !this.pings.includes(m.q)) return this.reject('not an echo of ours', m);
      this.pings.splice(this.pings.indexOf(m.q), 1);
      const trip = this.now() - m.q;
      if (trip >= 0 && trip < 60_000) {
        // Only our own pings come back; a stale one still says the other side is there.
        this.trips.push(trip);
        if (this.trips.length > 8) this.trips.shift();
        // The orders must arrive before their tick comes, a full round trip later at worst: the slowest recent one, plus a tick.
        this.delay = Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.ceil(Math.max(...this.trips) / 50) + 1));
      }
    } else if (m.bye === 1) {
      this.left = true;
      if (m.won === 1) this.claimed = true;
      // It saw the games differ, maybe alone (our fingerprint to it lost): so do we, at a tick within reach.
      if (int(m.d) && m.d >= 0 && m.d <= this.next + WINDOW) this.desync ??= m.d;
    }
    else if (m.away === 0 || m.away === 1) this.away = m.away === 1;
    else return this.reject('unknown kind', m);
    // Only a message that checked out counts as a sign of life, and frees what it acknowledges: never past what we
    // have sent, so a wild value cannot empty what is still owed.
    this.heard = this.now();
    if (int(m.a) && m.a <= this.next) for (const t of this.unacked.keys()) if (t < m.a) this.unacked.delete(t);
  }

  /** Messages refused so far; only the first few are logged, so a flood cannot fill the console. */
  rejected = 0;
  private reject(why: string, m: unknown): void {
    if (++this.rejected > 5) return;
    let text = '(illisible)';
    try {
      text = JSON.stringify(m)?.slice(0, 200);
    } catch {
      // nested too deep to be written out
    }
    console.warn(`Message ignoré (${why}) :`, text);
  }

  /** The other side's match runs: its first orders came (before, its page may still be loading). */
  get started(): boolean {
    return this.missing > START || this.theirs.size > 0;
  }

  /** Whether tick `t` can run: the other side's orders for it are in. */
  ready(t: number): boolean {
    return t < START || this.theirs.has(t);
  }

  /**
   * Runs at tick `t`: sends the orders given since the last tick (they run `delay` ticks later), and returns both
   * sides' orders for `t`, the host's first, so both browsers apply them in the same order.
   */
  step(t: number, given: Command[]): Command[] {
    this.ran = Math.max(this.ran, t);
    // The other side's game ended before this tick, ours goes on: they differ.
    if (this.theirEnd !== null && this.end === null && t >= this.theirEnd) this.desync ??= this.theirEnd;
    // Shaped as the other side checks it, and as it reads it off the wire (JSON): an order with too many units goes in
    // parts, one it would refuse is dropped here too, so both sides always run the very same batch.
    const keep = (part: Command) => {
      if (!commandOk(part)) return this.reject('own order the other side would refuse', part);
      // Too long for its share of a message: in two halves (one unit's order always fits).
      if (part.ids.length > 1 && bytes(part) > ORDER_BYTES) {
        const half = Math.ceil(part.ids.length / 2);
        keep({ ...part, ids: part.ids.slice(0, half) });
        keep({ ...part, ids: part.ids.slice(half) });
      } else this.held.push(part);
    };
    for (const c of given) {
      const wire = JSON.parse(JSON.stringify({ ...c, player: this.player }));
      if (!Array.isArray(wire.ids)) keep(wire);
      else for (let i = 0; i === 0 || i < wire.ids.length; i += MAX_IDS) keep({ ...wire, ids: wire.ids.slice(i, i + MAX_IDS) });
    }
    // A shorter delay than the ticks already filled: the orders wait for the next free tick, so none runs early.
    if (t + this.delay >= this.next) {
      const at = Math.max(this.next, t + this.delay);
      // A longer delay: the ticks skipped get no orders, and say so.
      for (; this.next < at; this.next++) this.post(this.next, []);
      // At most what the other side takes for one tick, and what one message carries; the rest goes on the next.
      let n = 0;
      for (let size = 0; n < this.held.length && n < MAX_ORDERS && size + bytes(this.held[n]) <= BATCH_BYTES; n++) size += bytes(this.held[n]) + 1;
      this.post(this.next++, this.held.slice(0, n));
      this.held = this.held.slice(n);
    }
    const mine = this.ours.get(t) ?? [];
    const theirs = this.theirs.get(t) ?? [];
    this.ours.delete(t);
    this.theirs.delete(t);
    return this.player === 0 ? [...mine, ...theirs] : [...theirs, ...mine];
  }

  private post(t: number, c: Command[]): void {
    this.ours.set(t, c);
    this.unacked.set(t, { c, at: this.now() });
    this.send({ t, c, a: this.missing });
  }

  /** Compares the game state with the other side's every so often: they should never differ. */
  check(t: number, sum: number): void {
    this.mine.set(t, sum);
    if (this.mine.size > 16) this.mine.delete(this.mine.keys().next().value!); // the other side's never came
    this.send({ h: t, v: sum });
    this.compare(t);
  }

  /**
   * Our game ended before tick `t` (a winner): its fingerprint then goes to the other side, which must end at the very
   * same tick, the same way. The fingerprints every 100 ticks leave the last ones unchecked, and a game that ended on
   * one side only would show each its own outcome.
   */
  ended(t: number, sum: number): void {
    if (this.end !== null) return;
    this.end = t;
    this.endSum = sum;
    this.mine.set(t, sum);
    this.send({ h: t, v: sum, e: 1 });
    this.compare(t);
    if (this.theirEnd !== null && this.theirEnd !== t) this.desync ??= Math.min(t, this.theirEnd);
  }

  private compare(t: number): void {
    const a = this.mine.get(t);
    const b = this.their.get(t);
    if (a === undefined || b === undefined) return;
    this.mine.delete(t);
    this.their.delete(t);
    if (a === b) return;
    this.desync ??= t;
    // Ours again, the other side's copy maybe lost (a cut): it must see it too, not take our leaving for a forfeit.
    this.send({ h: t, v: a, ...(t === this.end ? { e: 1 as const } : {}) });
  }

  /** Called often (a few times a second at least): pings every second, sends again what seems lost. */
  poll(): void {
    const now = this.now();
    if (now - this.pinged >= 1000) {
      this.pinged = now;
      this.pings.push(now);
      if (this.pings.length > MAX_PINGS) this.pings.shift();
      this.send({ p: now, a: this.missing });
    }
    // An honest other side confirms our orders within its delay (it cannot play on without them): this many
    // unconfirmed is a page that never confirms, and resending them all would grow without end. It is taken as gone.
    if (this.unacked.size > MAX_UNACKED) {
      this.left = true;
      return;
    }
    const late = Math.max(250, 1.5 * Math.max(0, ...this.trips));
    for (const [t, u] of this.unacked) if (now - u.at > late) this.resend(t, u, now);
  }

  /** A new connection: everything not confirmed goes again at once. */
  reconnected(): void {
    const now = this.now();
    this.heard = now;
    if (this.unacked.size > MAX_UNACKED) return void (this.left = true); // as in poll: never resent in bulk
    for (const [t, u] of this.unacked) this.resend(t, u, now);
    // Fingerprints not yet matched may have been lost in the cut (sent on no channel): unchecked, a desync would pass.
    for (const [h, v] of this.mine) if (h !== this.end) this.send({ h, v });
    if (this.end !== null) this.send({ h: this.end, v: this.endSum, e: 1 });
  }

  private resend(t: number, u: { c: Command[]; at: number }, now: number): void {
    u.at = now;
    this.send({ t, c: u.c, a: this.missing });
  }
}

/**
 * Who says hello on a new channel: the other side (its first page, or the same page back), a page of another version
 * while none is known yet (the match cannot be), or a stranger once the other side is known (any other page with the
 * code, whatever its version): that channel alone is turned away, the match goes on.
 */
export function greeting(them: string | null, m: Record<string, unknown>, version = VERSION): 'ok' | 'other-version' | 'stranger' {
  if (them !== null) return m.hi === them && m.v === version ? 'ok' : 'stranger';
  return typeof m.hi === 'string' && m.v === version ? 'ok' : 'other-version';
}

/** The host's go-ahead is waited for this long after its first `go`: past the host's own give-up (Confirm, 6 s), the launch is off. */
export const GUEST_WAITS_MS = 8000;
/** The host leaves this long after its go-ahead, so the message is out before the page and its channel go. */
export const HOST_LEAVES_MS = 250;
/** After a desync, the link is kept this long for the goodbye that says it (the other side may not know): longer than a
 * call made during the cut is waited for (CALL_MS), and the next one's opening. */
const OWED_MS = 20_000;
/** After a win by forfeit, the link is kept this long for the other side's answer (it may have been held up too). */
const CLAIM_MS = 3000;
/**
 * The answer to a forfeit claim (the other side gone already) goes on the channel, our leaving through the introduction
 * server (PeerJS's LEAVE, farewell): over a relayed channel the LEAVE may come first and close the channel on the
 * claimant before the answer is read. The link is kept this long, so the answer is out first.
 */
const ANSWER_MS = 1000;
/** A host that pings (every second) yet sent no go-ahead is still there: one silent this long has gone. */
const HOST_SILENT_MS = 2500;

/** A waiting room's channel open this long without the other page's version: given up, the seat freed. */
const VERSION_MS = 8000;
export function versionLapsed(checked: boolean, openedAt: number, now: number): boolean {
  return !checked && now - openedAt > VERSION_MS;
}

/**
 * A message that must get through before acting on it (a launch, a rematch): sent again every `every` ms until it is
 * acknowledged, given up after `within`.
 */
export class Confirm {
  private since = -1;
  private last = 0;
  constructor(
    private readonly send: () => void,
    private readonly now: () => number = () => performance.now(),
    private readonly every = 400,
    private readonly within = 6000,
  ) {}
  start(): void {
    this.since = this.last = this.now();
    this.send();
  }
  /** Called often: sends again when due. 'expired' once, when no answer came in time. */
  poll(): 'idle' | 'waiting' | 'expired' {
    if (this.since < 0) return 'idle';
    const t = this.now();
    if (t - this.since > this.within) {
      this.since = -1;
      return 'expired';
    }
    if (t - this.last >= this.every) {
      this.last = t;
      this.send();
    }
    return 'waiting';
  }
  /** The answer came: true the first time, when it is to be acted on. */
  ack(): boolean {
    const waiting = this.since >= 0;
    this.since = -1;
    return waiting;
  }
}

/**
 * PeerJS (1.5) refuses a JSON message of 16 300 bytes or more, closing the channel, and the batch would go again on
 * every reconnection: a tick's orders stay well under it, and one order under a share of it.
 */
const BATCH_BYTES = 12_000;
const ORDER_BYTES = 4_000;
const encoder = new TextEncoder();
const bytes = (c: Command) => encoder.encode(JSON.stringify(c)).length;

/** Without a word from the other side for this long, the match ends (by forfeit, or with no winner when the link is cut). */
export const FORFEIT_MS = 60_000;
/** Shorter waits go unsaid: a hiccup, not a problem. */
const QUIET_MS = 2000;

/**
 * What a match waiting on the other side says. A cut comes first: a friend whose page closed while it was still loading
 * is not waited for forever. Before its first orders (and no cut), its match is only loading; a short wait goes unsaid;
 * a long one counts down (`left`, seconds), then ends: with no winner when the link is cut, else by forfeit.
 */
export function waitVerdict(started: boolean, cutSince: number, stalledSince: number, now: number): { say: 'loading' | 'nothing' | 'waiting' | 'cut-over' | 'forfeit'; left: number } {
  if (!started && !cutSince) return { say: 'loading', left: 0 };
  const since = cutSince || stalledSince;
  const waited = since ? now - since : 0;
  // Unsaid only while the whole trouble is short: a cut found after a wait already said goes on being said.
  const first = Math.min(cutSince || Infinity, stalledSince || Infinity);
  if (now - first < QUIET_MS || !since) return { say: 'nothing', left: 0 };
  const left = Math.ceil((FORFEIT_MS - waited) / 1000);
  return { say: left > 0 ? 'waiting' : cutSince ? 'cut-over' : 'forfeit', left };
}

/** 'again': the other side wants a rematch; 'go': both do, the detail is the new room. */
export type NetStatus = 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'left' | 'error' | 'again' | 'go';
/** Silence after which the link is taken as cut (each side pings every second, even from a background tab). */
const SILENCE_MS = 5000;
/** A call under way is given this long before another is made over it (a slow network takes seconds to open one). */
const CALL_MS = 12_000;
/** A first connection to a room nobody has opened is tried again for this long. */
const FIND_MS = 60_000;

/**
 * Plays `player`'s side of the match in `room` over PeerJS. A cut link is mended: the host keeps its room open and
 * takes the same guest back, the guest calls again; the orders lost meanwhile are sent again. `onStatus` hears every
 * change; 'left' (the other side quit, or another page took its place) and 'error' are final.
 */
export function connect(player: number, room: string, onStatus: (s: NetStatus, detail?: string) => void): { lock: Lockstep; leave: (forfeit?: boolean, final?: boolean) => void; again: () => void; lost: () => void; say: (text: string, to: ChatTo) => boolean; onSay: (from: number, text: string, to: ChatTo) => void } {
  let conn: DataConnection | null = null;
  const lock = new Lockstep(player, (m) => {
    sendOn(conn, m);
  });
  /** This page, and the other side's page once known: a page reloaded is a new one, its game started over. */
  const me = Math.random().toString(36).slice(2);
  let them: string | null = null;
  let status: NetStatus = player === 0 ? 'waiting' : 'connecting';
  const set = (s: NetStatus, detail?: string) => {
    if (status === 'left' || status === 'error' || (s === status && !detail)) return;
    status = s;
    onStatus(s, detail);
  };
  const peer = player === 0 ? new Peer(peerId(room)) : new Peer();
  const began = performance.now();
  const again = new Rematch(player);
  /** The host's room for the rematch, sent again until the guest says it is on its way (then the host goes too). */
  let rematchRoom = '';
  const goSent = new Confirm(() => sendOn(conn, { go: rematchRoom } satisfies Message));
  /** The room the guest took: a resent `go` for it is acknowledged again (the first answer may have been lost). */
  let taken = '';
  let takenAt = 0;
  let gone = false;
  /** The host has the guest's answer and goes: its go-ahead is said again to every answer, and on leaving. */
  let going = false;
  /** Our rematch request, sent again (a cut may lose it) until the other side says it has it. */
  const askSent = new Confirm(() => sendOn(conn, { again: 1 } satisfies Message), undefined, 1000, Infinity);
  const go = (room: string | null) => {
    if (!room) return;
    if (player === 0) {
      rematchRoom = room;
      goSent.start();
    } else {
      // Said back, and again for each resend; the page goes on the host's go-ahead only.
      taken = room;
      takenAt = performance.now();
      sendOn(conn, { went: 1 } satisfies Message);
    }
  };
  let dialed = -Infinity;
  /** The guest's call under way; when a guest first knocked at the host without getting in; the network blamed once. */
  let calling: DataConnection | null = null;
  let knocked = 0;
  let blamed = false;
  /** When the introduction server last said there is no such room (yet): not the network's fault. */
  let missingAt = 0;
  /** The call under way has neither been taken nor failed yet: given its long wait. */
  let pending = false;
  const dial = () => {
    dialed = performance.now();
    if (calling && calling !== conn) calling.close();
    pending = true; // (after the close above, which clears it)
    attach((calling = peer.connect(peerId(room), { reliable: true, serialization: 'json' })));
  };
  /** The other page's address at the introduction server, and what the server says of it once the channel is lost. */
  let theirId = '';
  const absent = new Absence();
  let probed = -Infinity;
  /** The other side's chat lines, held to CHAT_HEAR whatever its page sends. */
  const heard = new ChatRate(CHAT_HEAR);
  // A channel closing proves nothing of who closed it (our own silence watch does too): only the goodbye, PeerJS's LEAVE
  // and the server's word on the other page (Absence) tell a leaving.
  const drop = (c: DataConnection) => {
    if (c === calling) pending = false;
    if (c !== conn) return;
    conn = null;
    c.close();
    // The guest answered the host's rematch room and the channel went: the host has left for it (its go-ahead lost).
    if (taken && !gone) return goNow();
    set('reconnecting');
  };
  const attach = (c: DataConnection) => {
    if (player === 0 && them === null) knocked ||= performance.now();
    c.on('open', () => sendOn(c, { hi: me, v: VERSION } satisfies Message));
    const rate = new Rate();
    c.on('data', (d) => {
      // A flood: the channel goes (an honest page sends a few dozen messages a second).
      if (rate.over(performance.now())) return c === conn ? drop(c) : c.close();
      if (!isRecord(d)) return;
      const m = d;
      if ('hi' in m) {
        const who = greeting(them, m);
        if (who === 'other-version') {
          c.close();
          return set('error', OTHER_VERSION);
        }
        if (who === 'stranger') {
          c.close();
          // The host only ever takes its own guest back; to the guest, a new host page means the match is gone.
          if (player === 1) set('left', "L'hôte a quitté la partie.");
          return;
        }
        them = m.hi as string;
        if (conn && conn !== c) conn.close();
        conn = c;
        theirId = c.peer;
        absent.back();
        lock.reconnected();
        sendOn(c, { away: awayNow() } satisfies Message);
        // Gone after seeing the games differ, the link cut then: said now it is back.
        if (owed) sendOn(c, owed);
        set('connected');
      } else if (c !== conn) return;
      else if ('again' in m) {
        sendOn(conn, { againOk: 1 } satisfies Message);
        onStatus('again');
        go(again.theyAsk());
      } else if ('againOk' in m) askSent.ack();
      else if ('go' in m) {
        if (taken && m.go === taken) {
          // The host is still there: the wait for its go-ahead counts from its last word.
          takenAt = performance.now();
          sendOn(conn, { went: 1 } satisfies Message);
        } else go(again.take(m.go));
      } else if ('went' in m) {
        if (player === 0 && goSent.ack()) {
          going = true;
          sendOn(conn, { goOk: 1 } satisfies Message);
          setTimeout(() => onStatus('go', rematchRoom), HOST_LEAVES_MS);
        } else if (going) sendOn(conn, { goOk: 1 } satisfies Message);
      } else if ('goOk' in m) {
        if (taken && !gone) goNow();
      }
      else if ('nogo' in m) {
        // The host gave up waiting for our answer: no rematch, we stay.
        taken = '';
        again.lost();
        onStatus('left');
      } else if ('say' in m) {
        // A duel has no allies: only a line to everybody is shown, from the other side.
        const line = readChat(m);
        if (line?.to === 'all' && line.from === undefined && heard.take(performance.now())) out.onSay(1 - player, line.text, 'all');
      } else {
        lock.receive(m);
        // The host leaving once we answered its room: it went there (its go-ahead lost), we follow.
        if (lock.left && taken && !gone) return goNow();
        if (lock.left && !gone) set('left', "L'adversaire a quitté la partie.");
      }
    });
    c.on('close', () => drop(c));
    c.on('error', () => drop(c));
  };
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable' && !calling?.open) pending = false; // nobody there: the next call goes 3 s after this one
    if (e.type === 'unavailable-id') set('error', 'Ce code de partie est déjà pris.');
    else if (e.type === 'invalid-id') set('error', 'Code de partie invalide : vérifiez le lien ou le code.');
    else if (e.type === 'browser-incompatible') set('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    else if (e.type === 'peer-unavailable' && them === null && performance.now() - began > FIND_MS) set('error', 'Partie introuvable : vérifiez le lien ou le code.');
    else if (e.type === 'peer-unavailable' && them === null) {
      missingAt = performance.now();
      set('connecting', "L'hôte n'est pas encore là, nouvel essai…");
    }
    // In the match, the channel lost, and the server no longer knows the other page: closed, not cut off (Absence).
    else if (e.type === 'peer-unavailable' && !conn && absent.missing(performance.now(), lock.away)) set('left', "L'adversaire a fermé la partie.");
    // Anything else (the introduction server unreachable, a call that failed): the watch below tries again.
  });
  if (player === 0) peer.on('connection', attach);
  else peer.on('open', dial);
  // The watch: cut links, calls again, pings. A worker's clock, so it keeps time in a background tab.
  const goNow = () => {
    gone = true;
    onStatus('go', taken);
  };
  const quiet = new Quiet();
  const unwatch = watchAway((away) => sendOn(conn, { away } satisfies Message));
  const stop = every(250, () => {
    // The guest: no go-ahead in time. A host still heard has given up (its `nogo` lost): no rematch, we stay. A host
    // silent since went to the room (its go-ahead lost): we follow.
    if (taken && !gone && performance.now() - takenAt > GUEST_WAITS_MS) {
      if (!conn || performance.now() - lock.heard > HOST_SILENT_MS) return goNow();
      taken = '';
      again.lost();
      onStatus('left');
    }
    if (status === 'left' || status === 'error') return stop();
    if (peer.disconnected && !peer.destroyed) peer.reconnect();
    if (conn && quiet.cut(lock.heard, performance.now())) drop(conn);
    // Called again a while after a call failed; one still under way is given longer (netmulti/connect.ts, the same rule).
    if (!conn && player === 1 && peer.open && performance.now() - dialed > (pending ? CALL_MS : 3000)) dial();
    // The host has nobody to call: it asks for the guest's page (the guest's own calls ask for the host's).
    if (!conn && player === 0 && theirId && performance.now() - probed > PROBE_MS) {
      probed = performance.now();
      probe(peer, theirId, () => absent.back());
    }
    // Never connected after a while of calling, or of a guest knocking: the network is in the way.
    if (them === null && !blamed && ((player === 1 && peer.open && blamesNetwork(performance.now(), began, missingAt)) || (player === 0 && knocked && performance.now() - knocked > DIRECT_MS))) {
      blamed = true;
      set(player === 0 ? 'waiting' : 'connecting', NO_DIRECT);
    }
    if (conn) lock.poll();
    if (lock.left && !gone) set('left', "L'adversaire ne répond plus correctement.");
    askSent.poll();
    // The guest never said it was on its way: no rematch (it is taken as gone), and it is told, should it come back.
    if (goSent.poll() === 'expired') {
      sendOn(conn, { nogo: 1 } satisfies Message);
      again.lost();
      onStatus('left');
    }
  });
  /** The goodbye still owed to the other side (a desync, the link cut), and the end of everything. */
  let owed: Message | null = null;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    unwatch();
    stop();
    farewell([conn], peer);
  };
  const out = {
    lock,
    /** A chat line to the other side (none to allies: a duel has none). */
    /** False when nothing went: no link, or to allies. */
    say: (text: string, to: ChatTo) => {
      const say = cleanChat(text);
      if (!say || to !== 'all' || !conn?.open) return false;
      sendOn(conn, { say, to } satisfies Message);
      return true;
    },
    /** Set by the game: a chat line came. */
    onSay: (_from: number, _text: string, _to: ChatTo) => {},
    /** Leaving on purpose: the other side is told at once. */
    again: () => {
      askSent.start();
      go(again.ask());
    },
    /** The other side is gone after the end: whatever comes later starts no rematch. */
    lost: () => again.lost(),
    /** `forfeit`: the other side is taken as gone, this side wins; told so, it does not claim the win too. */
    /** `final`: the page is going (pagehide): nothing can be held for later. */
    leave: (forfeit = false, final = false) => {
      if (going) sendOn(conn, { goOk: 1 } satisfies Message);
      // The host leaving while its room waits for the guest's answer: no rematch, the guest stays (never alone there).
      else if (rematchRoom) sendOn(conn, { nogo: 1 } satisfies Message);
      // Why, when it is not a plain leaving: the games seen to differ (the other side may not know), or a forfeit.
      const bye = { bye: 1, ...(lock.desync !== null ? { d: lock.desync } : forfeit ? { won: 1 as const } : {}) } satisfies Message;
      // Not to a side that has already gone (its channel is closing), but for a forfeit: the answer of a side that was
      // waiting as long, that the other may know it was no win either.
      if (status !== 'left' || forfeit) sendOn(conn, bye);
      // A desync must be known on both sides: the link is kept a while, should it have been cut, to say it again. A
      // forfeit, a moment: the other side may answer it was held up too. The answer itself, a moment (ANSWER_MS).
      const hold = lock.desync !== null && status !== 'left' ? OWED_MS : forfeit ? (status !== 'left' ? CLAIM_MS : ANSWER_MS) : 0;
      if (hold && !owed && !final) {
        owed = bye;
        return void setTimeout(finish, hold);
      }
      finish();
    },
  };
  return out;
}

/**
 * The rematch at the end of a network match: each side asks (only from the end screen), then the host names a new room
 * and tells the guest. A guest takes a room only from the host, once it asked itself, and only once; a host takes none.
 */
export class Rematch {
  private asked = false;
  private theyAsked = false;
  private done = false;
  constructor(private readonly player: number) {}
  /** We ask: the room to go to when that makes both (on the host's side), else null. */
  ask(): string | null {
    this.asked = true;
    return this.room();
  }
  /** They ask: as `ask`. */
  theyAsk(): string | null {
    this.theyAsked = true;
    return this.room();
  }
  /** A room the other side sent: the one to go to, or null when it is not for us to take. */
  take(room: unknown): string | null {
    if (this.player !== 1 || !this.asked || this.done || typeof room !== 'string' || readRoom(room) !== room) return null;
    this.done = true;
    return room;
  }
  /** The other side is gone: no rematch any more. */
  lost(): void {
    this.done = true;
  }
  private room(): string | null {
    if (this.player !== 0 || !this.asked || !this.theyAsked || this.done) return null;
    this.done = true;
    return newRoom();
  }
}

/**
 * Calls `fn` every `ms` on a worker's clock: browsers slow a background tab's own timers to once a second or less,
 * not a worker's. Falls back to a plain timer. Returns the stop.
 */
export function every(ms: number, fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = fn;
    return () => worker.terminate();
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}


const peerId = (room: string) => `xcraft-game-${room}`;

/** How far ahead of the first missing tick the other side's orders may be: its delay, plus what loss may leave out. */
const WINDOW = 8 * MAX_DELAY;
/** Our orders left unconfirmed past this many ticks' worth: the other side is not playing honestly (Lockstep.poll). */
export const MAX_UNACKED = 2 * WINDOW;
/** Our pings remembered, for their echoes: a minute's worth (an echo older than that is not taken anyway). */
export const MAX_PINGS = 64;

/**
 * A page closed (or killed) says nothing: its goodbye rarely gets out. What tells it from a network cut is the
 * introduction server: a closed page's link to it closes at once, so the server no longer knows it, while a page that
 * only lost the network is still listed for a while and comes back. Once our channel is lost, the page is asked for
 * (`probe`); the server's « no such page », again ABSENT_MS or more after its first, and the page not back: it left.
 */
// Long enough for a page only suspended a moment (a phone locked, another app in front) whose link to the server
// closed with it, to be back: a tab really closed is still found gone well within the minute a cut is given.
const ABSENT_MS = 20_000;
/**
 * A page that said it went to the background (`away`) may be suspended, its link to the server closed with it: it is
 * given the whole minute a cut is given before its absence counts as leaving.
 */
export const AWAY_MS = 60_000;
/**
 * Tells the other side(s) when this page goes to the background or comes back (`send`): a phone locked or another app
 * in front may suspend the page, which then says nothing. Returns the stop.
 */
/** Whether this page is in the background now (said again on each new link: a word sent while it was cut is lost). */
export const awayNow = (): 0 | 1 => (typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 1 : 0);
export function watchAway(send: (away: 0 | 1) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const tell = () => send(awayNow());
  document.addEventListener('visibilitychange', tell);
  return () => document.removeEventListener('visibilitychange', tell);
}
export const PROBE_MS = 3000;
export class Absence {
  private since = 0;
  /** The server says the page is not there: true once it has said so for long enough. */
  missing(now: number, away = false): boolean {
    this.since ||= now;
    return now - this.since >= (away ? AWAY_MS : ABSENT_MS);
  }
  /** The page is back (or its channel is). */
  back(): void {
    this.since = 0;
  }
}
/** Asks the introduction server for a page: a call that, should it open (the page is there after all), is closed at once. */
export function probe(peer: Peer, id: string, there: () => void): void {
  if (!peer.open || peer.destroyed) return;
  const p = peer.connect(id, { reliable: true, serialization: 'json' });
  p.on('open', () => {
    there();
    p.close();
  });
  setTimeout(() => p.close(), 8000);
}

/**
 * Leaving: the goodbye just sent must get out, though the page may be closing. Three ways, any one is enough: the
 * goodbye itself; the channel closed the gentle way (what is waiting goes first, and the other side sees the closing);
 * and a word through the introduction server (PeerJS's own LEAVE, which closes the channel on the other side). The
 * rest goes a moment later: destroying everything at once often took the goodbye with it.
 */
export function farewell(channels: Iterable<DataConnection | null>, peer: Peer): void {
  for (const c of channels) {
    if (!c) continue;
    try {
      (peer as unknown as { socket?: { send: (m: unknown) => void } }).socket?.send({ type: 'LEAVE', dst: c.peer });
      c.dataChannel?.close();
    } catch {
      // already closing
    }
  }
  setTimeout(() => peer.destroy(), 200);
}

/** Messages one side may send in a second: far above an honest page's (a few dozen). */
const MAX_RATE = 400;
/** Counts a channel's messages by the second: true once it floods. */
export class Rate {
  private since = -Infinity;
  private n = 0;
  over(now: number): boolean {
    if (now - this.since >= 1000) {
      this.since = now;
      this.n = 0;
    }
    return ++this.n > MAX_RATE;
  }
}

/**
 * A deadline on the other side, decided twice. Time is counted as it passes (a slow watch stretches nothing), but a
 * page held up itself (a loaded machine, a frozen tab) finds what came meanwhile only once it runs again, and its
 * watches piled up meanwhile may run in a row before any message is read. So the watch that first finds the deadline
 * passed only notes it; one coming CONFIRM_MS later or more, the deadline still passed, decides. In between, the
 * messages waiting are read, and call it off.
 */
export const CONFIRM_MS = 1000;
export class Twice {
  private noted = NaN;
  private wait = CONFIRM_MS;
  /**
   * Called at each watch: `due`, the deadline is passed as things stand. True once that is confirmed, `confirm` ms
   * (as asked by the watch that noted it) or more later.
   */
  sure(due: boolean, now: number, confirm = CONFIRM_MS): boolean {
    if (!due) this.noted = NaN;
    else if (Number.isNaN(this.noted)) {
      this.noted = now;
      this.wait = confirm;
    } else return now - this.noted >= this.wait;
    return false;
  }
}
/** The watch on the other side's silence: a link is cut after SILENCE_MS without a word, decided twice. */
export class Quiet {
  private readonly twice = new Twice();
  /** Called at each watch, with when the other side was last heard. */
  cut(heard: number, now: number): boolean {
    return this.twice.sure(now - heard > SILENCE_MS, now);
  }
}
/** Orders in one tick: well above anything a player can give. */
const MAX_ORDERS = 64;

/**
 * An imported map's file goes in parts: PeerJS refuses a JSON message of 16 300 bytes or more (and the waiting room
 * takes that for a lost link). A part is at most CARTE_PART characters, and its message within PART_BYTES as UTF-8.
 */
export const CARTE_PART = 4000;
const PART_BYTES = 15_000;
const MAX_PARTS = Math.ceil(MAP_MAX_CHARS / 100);
export function carteParts(text: string): { carte: string; part: number; parts: number }[] {
  const pieces: string[] = [];
  const bytes = (p: string) => new TextEncoder().encode(JSON.stringify({ carte: p, part: MAX_PARTS, parts: MAX_PARTS })).length;
  for (let at = 0; at < text.length; ) {
    let n = Math.min(CARTE_PART, text.length - at);
    while (n > 1 && bytes(text.slice(at, at + n)) > PART_BYTES) n >>= 1;
    // Never between the two halves of a character outside the basic plane.
    const c = text.charCodeAt(at + n - 1);
    if (n > 1 && at + n < text.length && c >= 0xd800 && c <= 0xdbff) n--;
    pieces.push(text.slice(at, at + n));
    at += n;
  }
  if (!pieces.length) pieces.push('');
  return pieces.map((carte, part) => ({ carte, part, parts: pieces.length }));
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const int = (v: unknown): v is number => Number.isSafeInteger(v);
/** A waiting room's message: factions, maps and planets are plain ids (they go into the match's address). */
export function lobbyOk(m: Record<string, unknown>): m is LobbyMessage {
  const id = (v: unknown) => typeof v === 'string' && v.length <= MAX_MAP_ID && /^[a-z0-9-]+$/.test(v);
  const setupOk = (s: unknown) => isRecord(s) && Array.isArray(s.camps) && s.camps.length === 2 && s.camps.every(id) && id(s.map) && id(s.biome) && (s.print === undefined || (typeof s.print === 'string' && /^[0-9a-f]{8}$/.test(s.print)));
  // An imported map's file travels as text, checked by the guest like any map from outside (mapcheck.ts).
  if ('carte' in m) return typeof m.carte === 'string' && m.carte.length <= CARTE_PART && int(m.parts) && m.parts >= 1 && m.parts <= MAX_PARTS && int(m.part) && m.part >= 0 && m.part < m.parts;
  if ('say' in m) return readChat(m)?.to === 'all' && m.from === undefined;
  return 'setup' in m ? setupOk(m.setup) : 'go' in m ? setupOk(m.go) && int(m.id) : 'camp' in m ? id(m.camp) : 'went' in m ? int(m.went) : 'goOk' in m ? int(m.goOk) : false;
}

/** Sends only on a channel still open: some browsers (Safari) throw, uncaught, on one closing. */
export function sendOn(c: DataConnection | null, m: unknown): void {
  if (!c?.open || c.dataChannel?.readyState !== 'open') return;
  try {
    c.send(m);
  } catch {
    // closed in between: the watch sees the silence
  }
}

/** Letters in a room code: six of 31, close to 900 million codes, drawn from the browser's secure random source. */
const ROOM_LENGTH = 6;
export function newRoom(): string {
  let code = '';
  const bytes = new Uint8Array(1);
  while (code.length < ROOM_LENGTH) {
    crypto.getRandomValues(bytes);
    // Only bytes below a multiple of 31: every letter equally likely.
    if (bytes[0] < 248) code += ALPHABET[bytes[0] % ALPHABET.length];
  }
  return code;
}

/** A room code read from what the friend sent: the code itself, or the whole link (a duel's `ami=`, or a group game's `groupe=`). Null if neither. */
export function readRoom(text: string, kind: 'AMI' | 'GROUPE' = 'AMI'): string | null {
  const t = text.trim().toUpperCase();
  const m = new RegExp(`[?&]${kind}=([A-Z0-9]{6})\\b`).exec(t) ?? /^([A-Z0-9]{6})$/.exec(t);
  return m && [...m[1]].every((c) => ALPHABET.includes(c)) ? m[1] : null;
}

/** The match two friends set up together: each side's faction (the host's first), the map and the planet. */
export interface LobbySetup {
  camps: [string, string];
  map: string;
  biome: string;
  /** An imported map's print (mapcheck.ts mapPrint): the guest's copy must match it. */
  print?: string;
}
/** The host owns the setup and sends it whole on every change; the guest only says its faction; `go` starts the match, with the setup both pages load. */
type LobbyMessage = ChatWire | { setup: LobbySetup } | { carte: string; part: number; parts: number } | { camp: string } | { go: LobbySetup; id: number } | { went: number } | { goOk: number } | { v: string };
/** 'trouble': not working yet but still trying (the detail says why); 'error': given up. */
type LobbyStatus = 'waiting' | 'here' | 'gone' | 'trouble' | 'error';
/**
 * The introduction server only passes the two browsers each other's addresses; they then connect directly. Some
 * networks (a strict firewall, a box that will not loop back) never let that through, and the browser just keeps
 * checking without ever failing: said after this long.
 */
export const DIRECT_MS = 15_000;
export const NO_DIRECT = "La connexion directe entre vos deux navigateurs n'aboutit pas : un réseau ou un pare-feu la bloque sans doute. Essayez un autre réseau (le partage de connexion d'un téléphone, par exemple), puis Réessayer.";
/** A guest calling a room nobody has opened (yet): most often a code mistyped, never the network. */
const NO_ROOM_YET = 'Aucun salon ouvert avec ce code pour l’instant : vérifiez le code (ou attendez que votre ami ouvre le sien). Nouvel essai…';

/** A guest has called for a while without getting through: the network is to blame only if the room is known to exist. */
export function blamesNetwork(now: number, began: number, missingAt: number): boolean {
  return now - Math.max(began, missingAt) > DIRECT_MS;
}
export const NO_SERVER = 'Serveur de mise en relation injoignable, nouvel essai…';

/**
 * The waiting room, on the title screen: the host opens it, the guest comes in by the link or the code. The guest
 * may arrive before the room is open, or come back after a cut: it keeps calling, a call that does not open within
 * 8 s is dropped and made again. The host takes in one guest at a time.
 */
export function openLobby(
  room: string,
  host: boolean,
  on: { status: (s: LobbyStatus, detail?: string) => void; message: (m: LobbyMessage) => void },
): { send: (m: LobbyMessage) => void; close: () => void } {
  let conn: DataConnection | null = null;
  /** The guest's call under way, and when it was made; the host's: when a guest last knocked without getting in. */
  let calling: DataConnection | null = null;
  let calledAt = 0;
  let knocked = 0;
  let said = false;
  /** When the introduction server last said there is no such room (yet): a wrong code, or a host not there yet. */
  let missingAt = 0;
  /** The friend's page answered with our version: only then is it in the room; when its channel opened. */
  let checked = false;
  let openedAt = 0;
  const peer = host ? new Peer(`xcraft-lobby-${room}`) : new Peer();
  const began = performance.now();
  const attach = (c: DataConnection) => {
    if (host && !conn) knocked ||= performance.now();
    c.on('open', () => {
      if (conn?.open && conn !== c) return c.close(); // the room is full
      conn = c;
      calling = null;
      knocked = 0;
      said = false;
      checked = false;
      openedAt = performance.now();
      sendOn(c, { v: VERSION }); // 'here' once its own comes back, the same
    });
    c.on('data', (d) => {
      if (c !== conn || !isRecord(d)) return;
      const m = d;
      if (!('v' in m)) {
        if (checked && lobbyOk(m)) on.message(m);
        return;
      }
      if (m.v === VERSION) {
        if (!checked) on.status('here');
        checked = true;
        return;
      }
      // Turned away, and said so on both sides; the host's room stays open for the friend once reloaded.
      conn = null;
      c.close();
      on.status('error', OTHER_VERSION);
    });
    const gone = () => {
      if (c !== conn) return;
      conn = null;
      on.status(host ? 'waiting' : 'gone');
      if (!host) setTimeout(dial, 2000);
    };
    c.on('close', gone);
    c.on('error', gone);
  };
  const dial = () => {
    if (conn || peer.destroyed || !peer.open) return;
    calling?.close();
    calledAt = performance.now();
    attach((calling = peer.connect(`xcraft-lobby-${room}`, { reliable: true, serialization: 'json' })));
  };
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id') on.status('error', 'Ce code de partie est encore pris (une ancienne page ?) : Réessayer en ouvre un autre.');
    else if (e.type === 'invalid-id') on.status('error', 'Code de partie invalide : vérifiez le lien ou le code.');
    else if (e.type === 'browser-incompatible') on.status('error', 'Ce navigateur ne permet pas le jeu en ligne.');
    else if (e.type === 'peer-unavailable' && performance.now() - began > 60_000) on.status('error', 'Partie introuvable : vérifiez le lien ou le code.');
    else if (e.type === 'peer-unavailable') {
      calling = null;
      missingAt = performance.now();
      on.status('trouble', NO_ROOM_YET);
      setTimeout(dial, 2000);
    } else if (!conn && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(e.type)) on.status('trouble', NO_SERVER);
  });
  if (host) {
    peer.on('open', () => on.status('waiting'));
    peer.on('connection', attach);
  } else peer.on('open', dial);
  const watch = setInterval(() => {
    if (peer.destroyed) return;
    if (peer.disconnected) peer.reconnect();
    const now = performance.now();
    // A page that opened a channel but never said its version (stuck, or not a game page) gives the seat back.
    if (conn && versionLapsed(checked, openedAt, now)) {
      const c = conn;
      conn = null;
      c.close();
      on.status(host ? 'waiting' : 'gone');
      if (!host) setTimeout(dial, 2000);
    }
    if (conn) return;
    if (!host && calling && now - calledAt > 8000) dial();
    // Called, or knocked, for a while without a connection: the network is in the way.
    if (!said && ((host && knocked && now - knocked > DIRECT_MS) || (!host && calling && blamesNetwork(now, began, missingAt)))) {
      said = true;
      on.status('trouble', NO_DIRECT);
    }
  }, 1000);
  return {
    send: (m) => sendOn(conn, m),
    close: () => {
      clearInterval(watch);
      peer.destroy();
    },
  };
}
