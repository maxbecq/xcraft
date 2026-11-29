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
      setTimeout(() => o.open && o.emit('data', copy), 1);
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
  /** How long a call takes to open (ms); `hidden`: peers the introduction server does not find for now. */
  const net = { delay: 2, hidden: new Set<string>() };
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
      setTimeout(() => {
        const p = all.get(id);
        if (!p || p.destroyed || net.hidden.has(id)) return this.emit('error', { type: 'peer-unavailable' });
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
    destroy() {
      this.destroyed = true;
      if (all.get(this.id) === this) all.delete(this.id);
      for (const c of this.conns) c.close();
    }
  }
  return { default: Peer, net, all };
});

const { connectGroup, newKey, openGroupLobby } = await import('./netmulti');
const mock = (await import('peerjs')) as unknown as { default: new (id?: string) => { on: (e: string, f: (...a: unknown[]) => void) => void; destroy: () => void }; net: { delay: number; hidden: Set<string> }; all: Map<string, { conns: { close: () => void }[] }> };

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
    mock.net.hidden.clear();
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

  it('a host missing for a moment, long into the match, is called again, not given up', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'ABC234', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'ABC234', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await run(62_000);
    // The channel cut, and the introduction server not finding the host for a few seconds.
    mock.net.hidden.add('xcraft-groupe-ABC234');
    for (const c of mock.all.get('xcraft-groupe-ABC234')!.conns) c.close();
    await run(8000);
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
});
