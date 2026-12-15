import Peer, { type DataConnection } from 'peerjs';
import { CHAT_HEAR, ChatRate, chatReaches, type ChatTo, cleanChat, readChat } from '../chat';
import { Absence, awayNow, watchAway, DIRECT_MS, every, farewell, int, probe, PROBE_MS, Quiet, Rate, isRecord, NO_DIRECT, NO_SERVER, sendOn, VERSION } from '../net';
import { bytes, type GroupMessage, MAX_MESSAGE, MAX_WAITING, nonce, nonceOk, type NoWhy, OTHER_VERSION } from './wire';
import { keyOk, proof } from './keys';
import { Hub } from './hub';
import { Spoke } from './spoke';

export type GroupStatus = 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';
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
