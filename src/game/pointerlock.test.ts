import { describe, expect, it } from 'vitest';
import { despike, holdPointer, MoveScale } from './pointerlock';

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
