import { afterEach, expect, it, vi } from 'vitest';
import { createMap } from './map';
import type { CameraRig } from './camera';
import { Minimap } from './minimap';

afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

/** A minimap on a bare canvas, its map points the screen's pixels; `armed`: a command waits for its spot. */
function minimap(touch: boolean) {
  const on: Record<string, (e: object) => void> = {};
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
  const canvas = () => ({ width: 0, height: 0, style: { setProperty() {} }, getContext: () => ctx, setPointerCapture() {}, addEventListener: (t: string, f: (e: object) => void) => (on[t] = f), getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height }; } });
  class Matrix {
    scale() { return this; } translate() { return this; } rotate() { return this; } inverse() { return this; }
    transformPoint(p: object) { return p; }
  }
  vi.stubGlobal('window', { addEventListener() {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), innerWidth: 844 });
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal('DOMMatrix', Matrix);
  vi.stubGlobal('DOMPoint', class { constructor(readonly x: number, readonly y: number) {} });
  const view: number[][] = [], aimed: number[][] = [];
  const rig = { lookAt: (x: number, y: number) => view.push([x, y]) } as unknown as CameraRig;
  const big = new Minimap(createMap(), rig, 440);
  const m = new Minimap(createMap(), rig, 200);
  const state = { armed: true };
  m.relay = big;
  m.onHold = () => {};
  m.intercept = (x, y) => state.armed && (aimed.push([x, y]), (state.armed = false), true);
  const at = (t: string, x: number, y: number) => on[t]({ type: t, pointerType: touch ? 'touch' : 'mouse', button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pointerId: 1 });
  return { at, view, aimed, state };
}

// Backlog 717 (the user, 29/12): moving about on the minimap lost the armed Rappel.
it('a finger sliding on the minimap moves the view, the command still armed; its next tap is the spot', () => {
  const { at, view, aimed, state } = minimap(true);
  at('pointerdown', 50, 50), at('pointermove', 90, 50), at('pointerup', 90, 50);
  expect([view, aimed, state.armed]).toEqual([[[90, 50]], [], true]);
  at('pointerdown', 60, 60), at('pointermove', 63, 60), at('pointerup', 63, 60);
  expect([view.length, aimed, state.armed]).toEqual([1, [[63, 60]], false]);
  // Nothing armed: a tap moves the view, as ever.
  at('pointerdown', 40, 40), at('pointerup', 40, 40);
  expect(view[1]).toEqual([40, 40]);
});

it('a finger held (the big map opens) keeps the command armed', () => {
  vi.useFakeTimers();
  const { at, aimed, state } = minimap(true);
  at('pointerdown', 50, 50);
  vi.advanceTimersByTime(500);
  at('pointerup', 50, 50);
  expect([aimed, state.armed]).toEqual([[], true]);
});

it('the mouse gives the order at the press, as before', () => {
  const { at, view, aimed } = minimap(false);
  at('pointerdown', 50, 50), at('pointermove', 90, 50), at('pointerup', 90, 50);
  expect([aimed, view]).toEqual([[[50, 50]], []]);
});
