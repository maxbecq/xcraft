import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for PeerJS: peers by id in one registry, channels that pass JSON copies a moment later. */
vi.mock('peerjs', () => {
  type Handler = (...a: unknown[]) => void;
  class Emitter {
    private handlers: Record<string, Handler[]> = {};
    on(e: string, f: Handler) {
      (this.handlers[e] ??= []).push(f);
    }
    emit(e: string, ...a: unknown[]) {
      for (const f of this.handlers[e] ?? []) f(...a);
    }
  }
  class Conn extends Emitter {
    open = false;
    peer = '';
    dataChannel = { readyState: 'connecting' };
    other!: Conn;
    send(m: unknown) {
      const o = this.other;
      const copy = JSON.parse(JSON.stringify(m));
      setTimeout(() => o.open && o.emit('data', copy), net.lag);
    }
    close() {
      if (this.dataChannel.readyState === 'closed') return;
      this.open = false;
      this.dataChannel.readyState = 'closed';
      this.emit('close');
      this.other.close();
    }
  }
  const all = new Map<string, Peer>();
  /**
   * How long a call takes to open (ms); `hidden`: peers the introduction server does not find for now; `lag`: how long
   * a message takes on a channel; `leaves`: the server passes on a page's LEAVE at once (PeerJS closes the channel then,
   * whatever is still on its way), as it may outrun a relayed channel.
   */
  const net = { delay: 2, hidden: new Set<string>(), lag: 1, leaves: false };
  class Peer extends Emitter {
    open = false;
    disconnected = false;
    destroyed = false;
    conns: Conn[] = [];
    readonly id: string;
    constructor(id?: string) {
      super();
      this.id = id ?? Math.random().toString(36).slice(2);
      if (all.has(this.id)) setTimeout(() => this.emit('error', { type: 'unavailable-id' }), 1);
      else {
        all.set(this.id, this);
        setTimeout(() => {
          this.open = true;
          this.emit('open');
        }, 1);
      }
    }
    connect(id: string) {
      const a = new Conn();
      const b = new Conn();
      a.other = b;
      b.other = a;
      a.peer = id;
      b.peer = this.id;
      if (this.destroyed) return a; // a page gone calls nobody
      setTimeout(() => {
        const p = all.get(id);
        if (!p || p.destroyed || net.hidden.has(id)) return this.emit('error', { type: 'peer-unavailable', message: `Could not connect to peer ${id}` });
        if (a.dataChannel.readyState === 'closed') return; // given up by the caller meanwhile
        p.conns.push(b);
        this.conns.push(a);
        p.emit('connection', b);
        for (const c of [a, b]) {
          c.open = true;
          c.dataChannel.readyState = 'open';
        }
        b.emit('open');
        a.emit('open');
      }, net.delay);
      return a;
    }
    reconnect() {}
    readonly socket = {
      send: (m: { type?: string; dst?: string }) => {
        if (!net.leaves || m.type !== 'LEAVE') return;
        for (const c of all.get(m.dst ?? '')?.conns ?? []) if (c.peer === this.id) c.close();
      },
    };
    /** The page killed: nothing more from it, not even its channels' closing; the server no longer knows it. */
    vanish() {
      this.destroyed = true;
      if (all.get(this.id) === this) all.delete(this.id);
      for (const c of this.conns) c.open = false;
    }
    destroy() {
      this.destroyed = true;
      if (all.get(this.id) === this) all.delete(this.id);
      for (const c of this.conns) c.close();
    }
  }
  return { default: Peer, net, all };
});

const { connectGroup, newKey, openGroupLobby } = await import('./netmulti');
const { connect } = await import('./net');
const mock = (await import('peerjs')) as unknown as { default: new (id?: string) => { on: (e: string, f: (...a: unknown[]) => void) => void; destroy: () => void }; net: { delay: number; hidden: Set<string>; lag: number; leaves: boolean }; all: Map<string, { id: string; conns: { close: () => void }[]; vanish: () => void }> };
/** Kills, without a word, every page but those named (as a tab killed: no goodbye, no closing seen by the others). */
function killOthers(...keep: string[]): void {
  for (const [id, p] of [...mock.all]) if (!keep.includes(id)) p.vanish();
}

const realTimeout = setTimeout; // taken before the clock is faked
/** The clock on `ms`, letting real work off the main thread (key pairs, signatures) come back in between. */
async function run(ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 100) {
    await vi.advanceTimersByTimeAsync(100);
    await new Promise((r) => realTimeout(r, 0));
  }
}

describe('group game connections', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));
  afterEach(() => {
    vi.useRealTimers();
    mock.net.delay = 2;
    mock.net.lag = 1;
    mock.net.leaves = false;
    mock.net.hidden.clear();
    vi.unstubAllGlobals();
    mock.all.clear();
  });

  it('a page squatting the code never gets the seat’s key, nor any proof made with it, nor is taken for the host', async () => {
    const key = newKey();
    const got: string[] = [];
    const squat = new mock.default('xcraft-groupe-PQRSTU');
    squat.on('connection', (c) => {
      const ch = c as { on: (e: string, f: (d: unknown) => void) => void; send: (m: unknown) => void };
      ch.on('data', (d) => {
        got.push(JSON.stringify(d));
        // It answers as a host would, without the key.
        ch.send({ ch: 'abcdefghijklmnop', pf: '00' });
        ch.send({ ok: 'abcdefghijklmnop' });
      });
    });
    const seen: string[] = [];
    const guest = connectGroup(1, 'PQRSTU', [0, 1], 2, ['', key], (s) => seen.push(s));
    await run(3000);
    expect(got.length).toBeGreaterThan(0);
    expect(got.some((m) => m.includes(key) || m.includes('"pr"'))).toBe(false);
    // Its `ok`, unproven, is not taken: no match with it.
    expect(seen).not.toContain('connected');
    guest.leave();
    squat.destroy();
  });

  it('an unproven refusal before the match is said, never final: the calls go on and the real host is found', async () => {
    const key = newKey();
    const squat = new mock.default('xcraft-groupe-JKMNP4');
    squat.on('connection', (c) => {
      const ch = c as { on: (e: string, f: (d: unknown) => void) => void; send: (m: unknown) => void };
      ch.on('data', () => ch.send({ no: 'version' }));
    });
    const seen: string[] = [];
    const guest = connectGroup(1, 'JKMNP4', [0, 1], 2, ['', key], (s) => seen.push(s));
    await run(4000);
    expect(seen).not.toContain('error');
    squat.destroy();
    const host = connectGroup(0, 'JKMNP4', [0, 1], 2, ['', key], () => {});
    await run(8000);
    expect(seen).toContain('connected');
    for (const x of [host, guest]) x.leave();
  });

  it('a guest of a waiting room does not follow another page opening the same code', async () => {
    const first = openGroupLobby('QRSTU5', true, { status: () => {}, message: () => {} });
    const seen: string[] = [];
    const guest = openGroupLobby('QRSTU5', false, { status: (s) => seen.push(s), message: () => {} });
    await run(2000);
    expect(seen).toContain('here');
    first.close();
    await run(500);
    const second = openGroupLobby('QRSTU5', true, { status: () => {}, message: () => {} });
    await run(6000);
    expect(seen.at(-1)).toBe('error');
    // « Réessayer » opens the room again on the guest's page: still not its host's.
    guest.close();
    const again: string[] = [];
    const retry = openGroupLobby('QRSTU5', false, { status: (s) => again.push(s), message: () => {} });
    await run(3000);
    expect(again).not.toContain('here');
    expect(again).toContain('error');
    for (const x of [second, retry]) x.close();
  });

  it('a guest of a waiting room linked to its host does not say the introduction server is out of reach (qualité 01/12)', async () => {
    const host = openGroupLobby('GHJKM8', true, { status: () => {}, message: () => {} });
    await run(500);
    const before = new Set(mock.all.keys());
    const seen: string[] = [];
    const guest = openGroupLobby('GHJKM8', false, { status: (s) => seen.push(s), message: () => {} });
    await run(2000);
    expect(seen).toContain('here');
    const page = [...mock.all.keys()].find((id) => !before.has(id))!;
    (mock.all.get(page) as unknown as { emit: (e: string, a: unknown) => void }).emit('error', { type: 'network' });
    expect(seen.at(-1)).not.toBe('trouble');
    for (const x of [host, guest]) x.close();
  });

  it('a waiting room whose host page never says its build is called again, not waited on for ever', async () => {
    let calls = 0;
    const mute = new mock.default('xcraft-glob-VWXYZ6');
    mute.on('connection', () => calls++);
    const guest = openGroupLobby('VWXYZ6', false, { status: () => {}, message: () => {} });
    await run(25_000);
    expect(calls).toBeGreaterThanOrEqual(2);
    guest.close();
    mute.destroy();
  });

  it('a guest come by the link takes as host only the page holding the key of the link’s print', async () => {
    const host = openGroupLobby('BCDEF7', true, { status: () => {}, message: () => {} });
    const print = await host.print;
    expect(print).toMatch(/^[0-9a-f]{16}$/);
    const seen: string[] = [];
    const guest = openGroupLobby('BCDEF7', false, { status: (s, d) => seen.push(d ? `${s}:${d}` : s), message: () => {} }, print);
    await run(2000);
    expect(seen).toContain('here');
    guest.close();
    host.close();
    await run(500);
    // Another page opens the same code: it has another key, the link's print is not its own.
    const other = openGroupLobby('BCDEF7', true, { status: () => {}, message: () => {} });
    const again: string[] = [];
    const back = openGroupLobby('BCDEF7', false, { status: (s) => again.push(s), message: () => {} }, print);
    await run(3000);
    expect(again).not.toContain('here');
    expect(again).toContain('error');
    // By the code alone, the same page is taken, and the guest told its host is not checked.
    const typed: string[] = [];
    const byCode = openGroupLobby('BCDEF7', false, { status: (s, d) => typed.push(d ? `${s}:${d}` : s), message: () => {} });
    await run(3000);
    expect(typed).toContain('here:unchecked');
    for (const x of [other, back, byCode]) x.close();
  });

  it('duel: a side whose page closes without its goodbye getting out has left, once the server no longer knows it (backlog 142)', async () => {
    const seen: string[] = [];
    const host = connect(0, 'KMNPQ8', (s, d) => seen.push(d ? `${s}:${d}` : s));
    const guest = connect(1, 'KMNPQ8', () => {});
    await run(2000);
    expect(seen).toContain('connected');
    // The guest's page goes: its channel closes, nothing more comes from it.
    for (const c of mock.all.get('xcraft-game-KMNPQ8')!.conns) c.close();
    guest.leave();
    await run(12_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(false); // a page only suspended may still be coming back
    await run(15_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(true); // within the minute a cut is given
    host.leave();
  });

  /** Drops what `which` says, on every channel `page` has. */
  const muffle = (page: string, which: (m: Record<string, unknown>) => boolean) => {
    for (const c of mock.all.get(page)!.conns as unknown as { send: (m: unknown) => void }[]) {
      const send = c.send.bind(c);
      c.send = (m: unknown) => void (which(m as Record<string, unknown>) || send(m));
    }
  };
  /** The page that called `host`: the far end of its channel. */
  const guestPage = (host: string) => (mock.all.get(host)!.conns as unknown as { peer: string }[]).at(-1)!.peer;

  it("duel rematch: the host's go-ahead lost, the host leaving for the room still brings the guest there (backlog 142)", async () => {
    const seen: string[] = [];
    const host = connect(0, 'MNPQR2', (s) => {
      if (s === 'go') host.leave(); // its page goes, as on the real one (pagehide)
    });
    const guest = connect(1, 'MNPQR2', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    expect(seen).toContain('connected');
    let dropped = 0;
    muffle('xcraft-game-MNPQR2', (m) => 'goOk' in m && dropped++ === 0); // the first go-ahead only
    host.again();
    guest.again();
    await run(3000);
    expect(dropped).toBeGreaterThan(0);
    expect(seen.some((s) => s.startsWith('go:'))).toBe(true);
    guest.leave();
  });

  it('duel rematch: the host silent after a late go-ahead, lost (its page killed), is followed to the room', async () => {
    const seen: string[] = [];
    const host = connect(0, 'NPQRS3', (s) => {
      if (s === 'go') mock.all.get('xcraft-game-NPQRS3')!.vanish();
    });
    const guest = connect(1, 'NPQRS3', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    // The guest's answers lost for 5 s (the host's go-ahead comes late), then the go-ahead itself.
    let deaf = true;
    muffle(guestPage('xcraft-game-NPQRS3'), (m) => 'went' in m && deaf);
    muffle('xcraft-game-NPQRS3', (m) => 'goOk' in m);
    host.again();
    guest.again();
    await run(5000);
    deaf = false;
    await run(500);
    expect(seen.some((s) => s.startsWith('go:'))).toBe(false);
    await run(12_000);
    expect(seen.some((s) => s.startsWith('go:'))).toBe(true);
    guest.leave();
  });

  it('duel: a desync seen by one side during a cut is still told to the other once the link is back (Fable 03/12)', async () => {
    const host = connect(0, 'QRSTV5', () => {});
    const guest = connect(1, 'QRSTV5', () => {});
    await run(2000);
    mock.net.delay = 1e9;
    for (const p of mock.all.values()) for (const c of p.conns) (c as unknown as { open: boolean }).open = false;
    await run(7000); // both sides see the cut
    host.lock.desync = 100;
    host.leave();
    mock.net.delay = 2;
    await run(12_000); // the call made during the cut is given its long wait first
    expect(guest.lock.desync).toBe(100);
    guest.leave();
  });

  it('duel rematch: the host leaving while its room waits for the answer leaves the guest where it is', async () => {
    const seen: string[] = [];
    const host = connect(0, 'RSTVW6', () => {});
    const guest = connect(1, 'RSTVW6', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    muffle(guestPage('xcraft-game-RSTVW6'), (m) => 'went' in m);
    host.again();
    guest.again();
    await run(1000);
    host.leave();
    await run(12_000);
    expect(seen.some((s) => s.startsWith('go'))).toBe(false);
    guest.leave();
  });

  it('duel: a forfeit claimed by one side, answered by the other held up as long, is known on both (Fable 03/12)', async () => {
    const host = connect(0, 'STVWX7', () => {});
    const guest = connect(1, 'STVWX7', () => {});
    await run(2000);
    guest.leave(true); // the guest gives the host up first
    await run(100);
    expect(host.lock.claimed).toBe(true);
    host.leave(true); // the host had waited as long: its answer (netui: no winner)
    await run(100);
    expect(guest.lock.claimed).toBe(true);
    await run(5000);
  });

  it('a waiting room on a page without Web Crypto (served over http, an old browser) says why at once, and opens nothing', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a });
    const seen: string[] = [];
    const before = mock.all.size;
    const lobby = openGroupLobby('CDEFG8', true, { status: (s, d) => seen.push(`${s}:${d}`), message: () => {} });
    await run(100);
    expect(seen).toEqual(['error:Ce navigateur (ou cette adresse non sécurisée) ne permet pas le jeu à plusieurs.']);
    expect(mock.all.size).toBe(before);
    expect(await lobby.print).toBe('');
    lobby.close();
  });

  it('a host page whose browser refuses the key pair says why and closes its waiting room, rather than a link never ready', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a, subtle: { generateKey: () => Promise.reject(new Error('no ECDSA')) } });
    const seen: string[] = [];
    const lobby = openGroupLobby('DEFGH9', true, { status: (s, d) => seen.push(d ? `${s}:${d}` : s), message: () => {} });
    expect(await lobby.print).toBe('');
    await run(1000);
    expect(seen).toEqual(['error:Ce navigateur (ou cette adresse non sécurisée) ne permet pas le jeu à plusieurs.']);
    expect(mock.all.has('xcraft-glob-DEFGH9')).toBe(false);
    lobby.close();
  });

  it('duel: a page flooding the host before its hello has its channel closed, the host still waiting for its guest', async () => {
    const seen: string[] = [];
    const host = connect(0, 'VWXYZ9', (s) => seen.push(s));
    await run(100);
    const flood = new mock.default() as unknown as { connect: (id: string) => { open: boolean; on: (e: string, f: () => void) => void; send: (m: unknown) => void } };
    await run(100);
    const c = flood.connect('xcraft-game-VWXYZ9');
    let closed = false;
    c.on('close', () => (closed = true));
    await run(100);
    for (let i = 0; i < 450; i++) c.send({ p: i, a: 0 });
    await run(100);
    expect(closed).toBe(true);
    expect(seen).not.toContain('connected');
    host.leave();
  });

  it('duel: the answer to a forfeit claim is read before the LEAVE that follows it closes the channel (Fable 03/12, review 6)', async () => {
    const seen: string[] = [];
    const host = connect(0, 'TVWXY8', () => {});
    const guest = connect(1, 'TVWXY8', (s) => seen.push(s));
    await run(2000);
    // A relayed channel: its messages slower than the introduction server's word.
    mock.net.lag = 150;
    mock.net.leaves = true;
    guest.leave(true);
    await run(300);
    expect(host.lock.claimed).toBe(true);
    host.leave(true); // already told the guest left: answers, then goes
    await run(5000);
    expect(guest.lock.claimed).toBe(true);
    expect(seen).toContain('left');
  });

  it('duel rematch: a host that gave up (its word lost) and is still there keeps the guest where it is', async () => {
    const seen: string[] = [];
    const host = connect(0, 'PQRST4', () => {});
    const guest = connect(1, 'PQRST4', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    muffle(guestPage('xcraft-game-PQRST4'), (m) => 'went' in m); // the host never hears the guest is on its way
    muffle('xcraft-game-PQRST4', (m) => 'nogo' in m);
    host.again();
    guest.again();
    await run(20_000);
    expect(seen.some((s) => s.startsWith('go'))).toBe(false);
    expect(seen).toContain('left');
    for (const x of [host, guest]) x.leave();
  });

  it('duel: a guest page killed without a word (no goodbye, no closing) is found gone through the server, the host wins', async () => {
    const seen: string[] = [];
    const host = connect(0, 'QRSTU4', (s, d) => seen.push(d ? `${s}:${d}` : s));
    connect(1, 'QRSTU4', () => {});
    await run(2000);
    expect(seen).toContain('connected');
    killOthers('xcraft-game-QRSTU4');
    await run(30_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(true);
    host.leave();
  });

  it('duel: a host page killed without a word is found gone by the guest calling it again', async () => {
    const seen: string[] = [];
    connect(0, 'RSTUV5', () => {});
    const guest = connect(1, 'RSTUV5', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    mock.all.get('xcraft-game-RSTUV5')!.vanish();
    await run(30_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(true);
    guest.leave();
  });

  it('duel: a network cut is no leaving: the server still knows the page, which has its full time to come back', async () => {
    const seen: string[] = [];
    const host = connect(0, 'STUVW6', (s, d) => seen.push(d ? `${s}:${d}` : s));
    const guest = connect(1, 'STUVW6', () => {});
    await run(2000);
    // Nothing passes between the two any more, but both pages are there (calls reach nobody: no answer at all).
    mock.net.delay = 1e9;
    for (const p of mock.all.values()) for (const c of p.conns) (c as unknown as { open: boolean }).open = false;
    await run(30_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(false);
    for (const x of [host, guest]) x.leave();
  });

  it('group: a guest page killed without a word is handed to an AI once the server no longer knows it', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'TUVWX7', [0, 1], 2, keys, () => {});
    connectGroup(1, 'TUVWX7', [0, 1], 2, keys, () => {});
    await run(2000);
    const hub = host.lock as unknown as { has: (s: number) => boolean };
    expect(hub.has(1)).toBe(true);
    killOthers('xcraft-groupe-TUVWX7');
    await run(34_000); // silence cut (~6 s), then the server's word twice, 20 s apart
    expect(hub.has(1)).toBe(false);
    host.leave();
  });

  it('duel: our own side closing the channel (its silence watch) is no leaving of the other, still there (Fable 29/11)', async () => {
    const seen: string[] = [];
    const host = connect(0, 'PQRST7', () => {});
    const guest = connect(1, 'PQRST7', (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    // The guest's channel closes on its side (as its own watch does): the host's page is still there.
    for (const c of mock.all.get('xcraft-game-PQRST7')!.conns) c.close();
    mock.net.hidden.add('xcraft-game-PQRST7'); // and it cannot call the host again for a while
    await run(15_000);
    expect(seen.some((s) => s.startsWith('left'))).toBe(false);
    mock.net.hidden.clear();
    for (const x of [host, guest]) x.leave();
  });

  /** A page's visibility, as the browser tells it (both pages here share it, as two tabs of one window would not). */
  const withDocument = async (body: (hide: (hidden: boolean) => void) => Promise<void>) => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    (globalThis as { document?: unknown }).document = doc;
    try {
      await body((hidden) => {
        doc.visibilityState = hidden ? 'hidden' : 'visible';
        doc.dispatchEvent(new Event('visibilitychange'));
      });
    } finally {
      delete (globalThis as { document?: unknown }).document;
    }
  };

  it('duel: pages gone to the background, then suspended (links to the server dropped) do not lose within the minute (fil principal 29/11)', async () => {
    await withDocument(async (hide) => {
      const seen: string[] = [];
      const host = connect(0, 'UVWXY8', (s, d) => seen.push(d ? `${s}:${d}` : s));
      const guest = connect(1, 'UVWXY8', (s, d) => seen.push(d ? `${s}:${d}` : s));
      await run(2000);
      hide(true); // a phone locked: the page says it goes to the background
      await run(1000);
      // Suspended: nothing passes any more, and the server no longer knows either page.
      for (const p of mock.all.values()) for (const c of p.conns) c.close();
      for (const id of ['xcraft-game-UVWXY8', ...[...mock.all.keys()]]) mock.net.hidden.add(id);
      await run(45_000);
      expect(seen.some((s) => s.startsWith('left'))).toBe(false);
      hide(false); // back
      mock.net.hidden.clear();
      await run(15_000);
      expect(seen.some((s) => s.startsWith('left'))).toBe(false);
      expect(seen.filter((s) => s === 'connected').length).toBeGreaterThanOrEqual(3);
      for (const x of [host, guest]) x.leave();
    });
  });

  it('a page back to the front while its link was cut says so again once linked (Fable 29/11)', async () => {
    await withDocument(async (hide) => {
      const host = connect(0, 'XYZ345', () => {});
      const guest = connect(1, 'XYZ345', () => {});
      await run(2000);
      hide(true);
      await run(1000);
      expect(host.lock.away).toBe(true);
      // Cut: the word that it is back is lost.
      for (const p of mock.all.values()) for (const c of p.conns) c.close();
      mock.net.hidden.add('xcraft-game-XYZ345');
      hide(false);
      await run(4000);
      mock.net.hidden.clear();
      await run(10_000); // linked again
      expect(host.lock.away).toBe(false);
      for (const x of [host, guest]) x.leave();
    });
  });

  it('group: a guest gone to the background and suspended keeps its seat well past twenty seconds', async () => {
    await withDocument(async (hide) => {
      const keys = ['', newKey()];
      const host = connectGroup(0, 'VWXYZ9', [0, 1], 2, keys, () => {});
      const before = new Set(mock.all.keys());
      const guest = connectGroup(1, 'VWXYZ9', [0, 1], 2, keys, () => {});
      await run(2000);
      const hub = host.lock as unknown as { has: (s: number) => boolean; awayOf: (s: number) => boolean };
      hide(true);
      await run(1000);
      expect(hub.awayOf(1)).toBe(true);
      const guestId = [...mock.all.keys()].find((id) => !before.has(id))!; // this test's guest page
      // Suspended: the server no longer knows the guest's page, and its calls get nowhere.
      mock.net.hidden.add(guestId);
      mock.net.hidden.add('xcraft-groupe-VWXYZ9');
      for (const c of mock.all.get('xcraft-groupe-VWXYZ9')!.conns) c.close();
      await run(40_000);
      expect(hub.has(1)).toBe(true); // not handed to an AI at the twenty seconds a closed tab gets
      mock.net.hidden.delete('xcraft-groupe-VWXYZ9');
      // The system kills the suspended page: never back. The minute given, then an AI.
      mock.all.get(guestId)!.vanish();
      await run(10_000);
      expect(hub.has(1)).toBe(true); // 53 s into the suspension: still within the minute
      await run(40_000);
      expect(hub.has(1)).toBe(false); // the minute past: an AI plays it
      mock.net.hidden.clear();
      hide(false);
      for (const x of [host, guest]) x.leave();
    });
  });

  it('duel: a channel closed from the other side, then back within ten seconds, is no leaving', async () => {
    const seen: string[] = [];
    const host = connect(0, 'MNPQR9', (s, d) => seen.push(d ? `${s}:${d}` : s));
    const guest = connect(1, 'MNPQR9', () => {});
    await run(2000);
    for (const c of mock.all.get('xcraft-game-MNPQR9')!.conns) c.close();
    await run(15_000); // the guest calls again
    expect(seen.some((s) => s.startsWith('left'))).toBe(false);
    expect(seen.filter((s) => s === 'connected').length).toBe(2);
    for (const x of [host, guest]) x.leave();
  });

  it('group: the host asking for a guest gone, past its first minute, never takes it for itself being lost (real test 29/11)', async () => {
    const keys = ['', newKey(), newKey()];
    const seen: string[] = [];
    const host = connectGroup(0, 'WXYZ23', [0, 1, 2], 3, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    const before = new Set(mock.all.keys());
    connectGroup(1, 'WXYZ23', [0, 1, 2], 3, keys, () => {});
    const stays = connectGroup(2, 'WXYZ23', [0, 1, 2], 3, keys, () => {});
    await run(65_000); // past the host page's first minute
    const gone = [...mock.all.keys()].filter((id) => !before.has(id))[0];
    mock.all.get(gone)!.vanish(); // guest 1's page killed: the host asks for it, again and again
    await run(30_000);
    expect(seen.filter((s) => s.startsWith('error') || s.startsWith('ended'))).toEqual([]);
    const hub = host.lock as unknown as { has: (s: number) => boolean };
    expect(hub.has(2)).toBe(true);
    for (const x of [host, stays]) x.leave();
  });

  it('group: a guest whose page closes without a goodbye is handed to an AI once the server no longer knows it', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'NPQRS2', [0, 1], 2, keys, () => {});
    const guest = connectGroup(1, 'NPQRS2', [0, 1], 2, keys, () => {});
    await run(2000);
    const hub = host.lock as unknown as { has: (s: number) => boolean };
    expect(hub.has(1)).toBe(true);
    for (const c of mock.all.get('xcraft-groupe-NPQRS2')!.conns) c.close();
    guest.leave();
    await run(12_000);
    expect(hub.has(1)).toBe(true);
    await run(15_000);
    expect(hub.has(1)).toBe(false);
    host.leave();
  });

  it('waits for a slow call rather than calling again over it', async () => {
    mock.net.delay = 4000;
    const keys = ['', newKey()];
    const host = connectGroup(0, 'VWXYZ2', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'VWXYZ2', [0, 1], 2, keys, (s) => seen.push(s));
    await run(20_000);
    expect(seen).toContain('connected');
    for (const x of [host, guest]) x.leave();
  });

  it.each([1000, 3100, 4000, 7000])('duel: a call that takes %i ms to open is waited for, not called again over', async (delay) => {
    mock.net.delay = delay;
    const seen: string[][] = [[], []];
    const both = [0, 1].map((p) => connect(p, 'VWXYZ3', (s) => seen[p].push(s)));
    await run(20_000);
    for (const s of seen) expect(s.at(-1)).toBe('connected');
    for (const x of both) x.leave();
  });

  it('duel: a link cut in the match is mended by a call that takes 4 s to open', async () => {
    const seen: string[][] = [[], []];
    const both = [0, 1].map((p) => connect(p, 'VWXYZ4', (s) => seen[p].push(s)));
    await run(10_000);
    mock.net.delay = 4000;
    for (const c of mock.all.get('xcraft-game-VWXYZ4')!.conns) c.close();
    await run(500);
    for (const s of seen) expect(s.at(-1)).toBe('reconnecting');
    await run(10_000);
    for (const s of seen) expect(s.at(-1)).toBe('connected');
    for (const x of both) x.leave();
  });

  it('a host missing for a moment, long into the match, is called again, not given up', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'ABC234', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'ABC234', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(62_000);
    // The channel cut, and the introduction server not finding the host for a few seconds.
    mock.net.hidden.add('xcraft-groupe-ABC234');
    for (const c of mock.all.get('xcraft-groupe-ABC234')!.conns) c.close();
    await run(4000);
    mock.net.hidden.clear();
    await run(20_000);
    expect(seen.some((s) => s.startsWith('error'))).toBe(false);
    expect(seen.filter((s) => s === 'connected').length).toBeGreaterThanOrEqual(2);
    for (const x of [host, guest]) x.leave();
  });

  it('tells a page coming back to a seat let go why it was', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'DEFGH5', [0, 1], 2, keys, () => {});
    await run(100);
    (host.lock as unknown as { drop: (s: number, w: string) => void }).drop(1, 'desync');
    const seen: string[] = [];
    const guest = connectGroup(1, 'DEFGH5', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(3000);
    expect(seen).toContain('ended:desync');
    for (const x of [host, guest]) x.leave();
  });

  it('takes a page on a seat only with that seat’s key: a first caller cannot take another’s seat', async () => {
    const keys = ['', newKey(), newKey()];
    const host = connectGroup(0, 'ABCDEF', [0, 1, 2], 3, keys, () => {});
    const seen: string[] = [];
    // With another seat's key: its proof does not check out, it is never let in.
    const intruder = connectGroup(2, 'ABCDEF', [0, 1, 2], 3, ['', '', keys[1]], (s) => seen.push(s));
    await run(2000);
    expect(seen).not.toContain('connected');
    const ok: string[] = [];
    const guest = connectGroup(2, 'ABCDEF', [0, 1, 2], 3, keys.map((k, i) => (i === 2 ? k : '')), (s) => ok.push(s));
    await run(2000);
    expect(ok).toContain('connected');
    for (const x of [host, intruder, guest]) x.leave();
  });

  it('a guest does not take a new host page under the same code for its match', async () => {
    const keys = ['', newKey()];
    const first = connectGroup(0, 'GHJKMN', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'GHJKMN', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(2000);
    expect(seen).toContain('connected');
    // The host's page goes without a word (a crash), and the same address is opened again.
    (first.lock as unknown as { bye: () => void }).bye = () => {};
    first.leave();
    await run(500);
    const second = connectGroup(0, 'GHJKMN', [0, 1], 2, keys, () => {});
    await run(10_000);
    expect(seen).toContain('ended:host-left');
    for (const x of [second, guest]) x.leave();
  });

  it('chat: the host passes a line to everybody on, one to allies to the sender’s team alone, never into the match (chat 01/12)', async () => {
    // Seats 0 and 1 on one team, seat 2 on its own.
    const keys = ['', newKey(), newKey()];
    const teams = [0, 0, 1];
    const heard: string[][] = [[], [], []];
    const pages = [0, 1, 2].map((seat) => {
      const p = connectGroup(seat, 'CHATQ3', [0, 1, 2], 3, seat === 0 ? keys : ['', ...keys.slice(1).map((k, i) => (i + 1 === seat ? k : ''))], () => {}, teams);
      p.onSay = (from, text, to) => heard[seat].push(`${from}:${to}:${text}`);
      return p;
    });
    await run(3000);
    const hub = pages[0].lock as unknown as { has: (s: number) => boolean; rejected: number };
    expect(hub.has(1) && hub.has(2)).toBe(true);
    const before = hub.rejected;
    pages[1].say('gg  <b>allez</b>', 'team');
    pages[2].say('à tous', 'all');
    pages[0].say('de l’hôte', 'team');
    await run(500);
    expect(heard[0]).toEqual(['1:team:gg <b>allez</b>', '2:all:à tous']);
    expect(heard[1].sort()).toEqual(['0:team:de l’hôte', '2:all:à tous']);
    expect(heard[2]).toEqual([]); // its own line is not sent back, and it is no ally of the others
    // A guest naming another sender is not believed; nothing of the chat reached the match.
    for (const c of mock.all.get('xcraft-groupe-CHATQ3')!.conns) (c as unknown as { other: { send: (m: unknown) => void } }).other.send({ say: 'faux', to: 'all', from: 0 });
    await run(500);
    expect(heard.flat().some((l) => l.includes('faux'))).toBe(false);
    expect(hub.rejected).toBe(before);
    for (const p of pages) p.leave();
  });

  it('chat: a guest flooding lines is held to a few, the others dropped unseen (chat 01/12)', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'CHATR4', [0, 1], 2, keys, () => {});
    const heard: string[] = [];
    host.onSay = (_from, text) => heard.push(text);
    const guest = connectGroup(1, 'CHATR4', [0, 1], 2, keys, () => {});
    await run(3000);
    for (let i = 0; i < 20; i++) guest.say(`l${i}`, 'all');
    await run(200);
    expect(heard).toEqual(['l0', 'l1', 'l2', 'l3', 'l4']);
    guest.leave();
    await run(8000);
    expect(host.say('personne', 'all')).toBe(false); // no guest linked: the host is told nobody read it (Fable 01/12)
    for (const p of [host, guest]) p.leave();
  });

  it('chat, duel: a line goes to the other side, none to allies (a duel has none) (chat 01/12)', async () => {
    const host = connect(0, 'CHATS5', () => {});
    const guest = connect(1, 'CHATS5', () => {});
    const heard: string[] = [];
    host.onSay = (from, text, to) => heard.push(`${from}:${to}:${text}`);
    await run(2000);
    guest.say('salut', 'all');
    guest.say('secret', 'team');
    await run(300);
    expect(heard).toEqual(['1:all:salut']);
    expect(guest.say('x', 'team')).toBe(false); // nothing to allies: said so to the sender (Fable 01/12)
    expect(host.lock.rejected).toBe(0);
    for (const p of [host, guest]) p.leave();
  });
});
