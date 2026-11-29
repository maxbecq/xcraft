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
        if (!p || p.destroyed) return this.emit('error', { type: 'peer-unavailable' });
        p.conns.push(b);
        this.conns.push(a);
        p.emit('connection', b);
        for (const c of [a, b]) {
          c.open = true;
          c.dataChannel.readyState = 'open';
        }
        b.emit('open');
        a.emit('open');
      }, 2);
      return a;
    }
    reconnect() {}
    destroy() {
      this.destroyed = true;
      if (all.get(this.id) === this) all.delete(this.id);
      for (const c of this.conns) c.close();
    }
  }
  return { default: Peer };
});

const { connectGroup, newKey } = await import('./netmulti');

describe('group game connections', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));
  afterEach(() => vi.useRealTimers());

  it('takes a page on a seat only with that seat’s key: a first caller cannot take another’s seat', async () => {
    const keys = ['', newKey(), newKey()];
    const host = connectGroup(0, 'ABCDEF', [0, 1, 2], 3, keys, () => {});
    const seen: string[] = [];
    const intruder = connectGroup(2, 'ABCDEF', [0, 1, 2], 3, ['', '', keys[1]], (s, d) => seen.push(`${s}:${d}`));
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen.some((s) => s.startsWith('error'))).toBe(true);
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
