import { describe, expect, it, vi } from 'vitest';
import { despike, holdPointer, macFirefoxUnit, MoveScale } from './pointerlock';

describe('held cursor', () => {
  it('learns how movement counts compare with the system cursor', () => {
    const s = new MoveScale();
    expect(s.value).toBe(1);
    for (let i = 0; i < 40; i++) s.add(10, 20); // device pixels on a 2× screen: half a pixel per count
    expect(s.value).toBeCloseTo(0.5, 5);
    s.add(500, 1); // a jump, ignored
    s.add(10, 0); // no movement given, ignored
    expect(s.value).toBeCloseTo(0.5, 5);
  });

  it('a locked point of Firefox on a Mac is so many CSS pixels at each zoom, on a Retina screen and a plain one', () => {
    // [device rows, density, zoom, devicePixelRatio as Firefox 162 gives it]
    for (const [rows, density, zoom, dpr] of [[1964, 2, 1, 2], [1964, 2, 1.5, 3], [1964, 2, 0.67, 4 / 3], [1964, 2, 0.5, 1], [1080, 1, 1, 1], [1440, 1, 2, 2], [1440, 1, 0.67, 2 / 3]])
      expect(macFirefoxUnit(dpr, Math.round(rows / dpr)) * zoom, `${density}x at ${zoom}`).toBeCloseTo(1, 1);
  });

  it('keeps steady moves whole and cuts a lone spike down', () => {
    const recent: number[] = [];
    for (const size of [3, 5, 8, 12, 20, 30]) expect(despike(size, recent)).toBe(1);
    expect(despike(80, recent)).toBe(1); // within four times the last moves: a real flick
    expect(despike(900, recent)).toBeCloseTo(320 / 900, 5); // a stray spike: down to 4 × the largest recent
  });

  it('lets a first move from rest through up to 60 px', () => {
    expect(despike(50, [])).toBe(1);
    expect(despike(120, [])).toBe(0.5);
  });
});

describe('a lock asked for, then the game paused before it came', () => {
  it('is let go as soon as it lands', () => {
    // A page of the least the module reaches: listeners kept to be fired by hand.
    const on: Record<string, ((e?: unknown) => void)[]> = {};
    const listen = (type: string, f: (e?: unknown) => void) => (on[type] ??= []).push(f);
    const el = () => ({ className: '', hidden: true, dataset: {}, style: {}, classList: { add() {}, remove() {} }, append() {} });
    let exited = 0;
    const doc = {
      pointerLockElement: null as unknown,
      fullscreenElement: null,
      body: el(),
      createElement: el,
      addEventListener: listen,
      querySelectorAll: () => [],
      elementFromPoint: () => null,
      exitPointerLock: () => {
        exited++;
        doc.pointerLockElement = null;
        on.pointerlockchange?.forEach((f) => f());
      },
    };
    const g = globalThis as Record<string, unknown>;
    const saved = { document: g.document, window: g.window, MutationObserver: g.MutationObserver, getComputedStyle: g.getComputedStyle };
    Object.assign(g, {
      document: doc,
      window: { addEventListener: listen, setTimeout: () => 0, innerWidth: 800, innerHeight: 600 },
      MutationObserver: class { observe() {} },
      getComputedStyle: () => ({ cursor: '' }),
    });
    try {
      let paused = false;
      const canvas = { addEventListener: listen, requestPointerLock: () => undefined };
      holdPointer(canvas as unknown as HTMLCanvasElement, () => !paused, () => 1);
      on.pointerdown[0]({ isTrusted: true, pointerType: 'mouse', clientX: 10, clientY: 10 }); // asks, still pending
      paused = true; // the pause menu opens meanwhile
      doc.pointerLockElement = canvas; // the browser grants it now
      on.pointerlockchange.forEach((f) => f());
      expect(exited).toBe(1);
      expect(doc.pointerLockElement).toBeNull();
    } finally {
      Object.assign(g, saved);
    }
  });
});

it('Firefox, which gives every event the place where the lock was taken: a click falls under the drawn cursor (backlog 734)', async () => {
  const on: Record<string, ((e: unknown) => void)[]> = {};
  const addEventListener = (type: string, f: (e: unknown) => void) => (on[type] ??= []).push(f);
  const el = () => ({ className: '', hidden: true, dataset: {}, style: {} as Record<string, string>, classList: { add() {}, remove() {} }, append() {} });
  const got: [string, number, number][] = [];
  const canvas = { ...el(), addEventListener, requestPointerLock() {}, dispatchEvent: (e: MouseEvent) => got.push([e.type, e.clientX, e.clientY]) };
  const doc = { pointerLockElement: null as unknown, body: el(), createElement: el, addEventListener, querySelectorAll: () => [], elementFromPoint: () => canvas };
  // As Firefox's own: whatever the event was made with, a getter answers where the lock was taken.
  class Ev {
    constructor(readonly type: string) {}
    get clientX() { return 700; }
    get clientY() { return 200; }
  }
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0' });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { addEventListener, setTimeout: () => 0, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 2, screen: { height: 982 } });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('getComputedStyle', () => ({ cursor: '' }));
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('HTMLCanvasElement', class {});
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('PointerEvent', Ev);
  vi.stubGlobal('MouseEvent', Ev);
  try {
    vi.resetModules();
    const firefox = await import('./pointerlock');
    firefox.holdPointer(canvas as unknown as HTMLCanvasElement, () => true, () => 1);
    on.pointerdown[0]({ isTrusted: true, pointerType: 'mouse', clientX: 700, clientY: 200 });
    doc.pointerLockElement = canvas;
    on.pointerlockchange[0]({});
    const mouse = (type: string, movementX = 0, movementY = 0) => on[type].at(-1)!({ type, isTrusted: true, movementX, movementY, button: 0, stopImmediatePropagation() {} });
    mouse('mousemove', -13, 5); // the first, stale, is dropped
    mouse('mousemove', 40, 20);
    mouse('mousedown');
    expect(got.filter(([type]) => type.endsWith('down'))).toEqual([['pointerdown', 740, 220], ['mousedown', 740, 220]]);
  } finally {
    vi.unstubAllGlobals();
  }
});
