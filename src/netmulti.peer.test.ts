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
    await vi.advanceTimersByTimeAsync(3000);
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
    await vi.advanceTimersByTimeAsync(4000);
    expect(seen).not.toContain('error');
    squat.destroy();
    const host = connectGroup(0, 'JKMNP4', [0, 1], 2, ['', key], () => {});
    await vi.advanceTimersByTimeAsync(8000);
    expect(seen).toContain('connected');
    for (const x of [host, guest]) x.leave();
  });

  it('a guest of a waiting room does not follow another page opening the same code', async () => {
    const first = openGroupLobby('QRSTU5', true, { status: () => {}, message: () => {} });
    const seen: string[] = [];
    const guest = openGroupLobby('QRSTU5', false, { status: (s) => seen.push(s), message: () => {} });
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toContain('here');
    first.close();
    await vi.advanceTimersByTimeAsync(500);
    const second = openGroupLobby('QRSTU5', true, { status: () => {}, message: () => {} });
    await vi.advanceTimersByTimeAsync(6000);
    expect(seen.at(-1)).toBe('error');
    for (const x of [second, guest]) x.close();
  });

  it('waits for a slow call rather than calling again over it', async () => {
    mock.net.delay = 4000;
    const keys = ['', newKey()];
    const host = connectGroup(0, 'VWXYZ2', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'VWXYZ2', [0, 1], 2, keys, (s) => seen.push(s));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen).toContain('connected');
    for (const x of [host, guest]) x.leave();
  });

  it('a host missing for a moment, long into the match, is called again, not given up', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'ABC234', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'ABC234', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await vi.advanceTimersByTimeAsync(62_000);
    // The channel cut, and the introduction server not finding the host for a few seconds.
    mock.net.hidden.add('xcraft-groupe-ABC234');
    for (const c of mock.all.get('xcraft-groupe-ABC234')!.conns) c.close();
    await vi.advanceTimersByTimeAsync(8000);
    mock.net.hidden.clear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen.some((s) => s.startsWith('error'))).toBe(false);
    expect(seen.filter((s) => s === 'connected').length).toBeGreaterThanOrEqual(2);
    for (const x of [host, guest]) x.leave();
  });

  it('tells a page coming back to a seat let go why it was', async () => {
    const keys = ['', newKey()];
    const host = connectGroup(0, 'DEFGH5', [0, 1], 2, keys, () => {});
    await vi.advanceTimersByTimeAsync(100);
    (host.lock as unknown as { drop: (s: number, w: string) => void }).drop(1, 'desync');
    const seen: string[] = [];
    const guest = connectGroup(1, 'DEFGH5', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen).toContain('ended:desync');
    for (const x of [host, guest]) x.leave();
  });

  it('takes a page on a seat only with that seat’s key: a first caller cannot take another’s seat', async () => {
    const keys = ['', newKey(), newKey()];
    const host = connectGroup(0, 'ABCDEF', [0, 1, 2], 3, keys, () => {});
    const seen: string[] = [];
    // With another seat's key: its proof does not check out, it is never let in.
    const intruder = connectGroup(2, 'ABCDEF', [0, 1, 2], 3, ['', '', keys[1]], (s) => seen.push(s));
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).not.toContain('connected');
    const ok: string[] = [];
    const guest = connectGroup(2, 'ABCDEF', [0, 1, 2], 3, keys.map((k, i) => (i === 2 ? k : '')), (s) => ok.push(s));
    await vi.advanceTimersByTimeAsync(2000);
    expect(ok).toContain('connected');
    for (const x of [host, intruder, guest]) x.leave();
  });

  it('a guest does not take a new host page under the same code for its match', async () => {
    const keys = ['', newKey()];
    const first = connectGroup(0, 'GHJKMN', [0, 1], 2, keys, () => {});
    const seen: string[] = [];
    const guest = connectGroup(1, 'GHJKMN', [0, 1], 2, keys, (s, d) => seen.push(d ? `${s}:${d}` : s));
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toContain('connected');
    // The host's page goes without a word (a crash), and the same address is opened again.
    (first.lock as unknown as { bye: () => void }).bye = () => {};
    first.leave();
    await vi.advanceTimersByTimeAsync(500);
    const second = connectGroup(0, 'GHJKMN', [0, 1], 2, keys, () => {});
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen).toContain('ended:host-left');
    for (const x of [second, guest]) x.leave();
  });
});
