import Peer, { type DataConnection } from 'peerjs';
import { type ChatWire, readChat } from '../chat';
import { MAX_MAP_ID } from '../mapcheck';
import { int, Rate, isRecord, NO_SERVER, sendOn, VERSION } from '../net';
import { bytes, encoder, MAX_MESSAGE, MAX_SEATS, nonce, nonceOk, OTHER_VERSION } from './wire';
import { keyOk } from './keys';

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
