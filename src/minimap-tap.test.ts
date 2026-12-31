import { afterEach, expect, it, vi } from 'vitest';
import { createMap } from './map';
import type { CameraRig } from './camera';
import { Minimap } from './minimap';

(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./game/hud');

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
  const ordered: unknown[][] = [];
  m.onOrder = (...o) => void ordered.push(o);
  const at = (t: string, x: number, y: number, keys: object = {}) => on[t]({ type: t, pointerType: touch ? 'touch' : 'mouse', button: 0, shiftKey: false, ...keys, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pointerId: 1 });
  return { at, view, aimed, ordered, state, use: (f: typeof m.intercept) => (m.intercept = f) };
}

/** The real HUD's part in it, an order waiting for its spot; `sent`: what it gave. */
function armed(scanning: boolean, aimed?: string) {
  const sent: unknown[] = [];
  const give = (...c: unknown[]) => void sent.push(c);
  const hud = Object.assign(Object.create(Hud.prototype), {
    player: 0, targeting: true, scanning, aimed, issue: give, audio: { play() {} },
    input: { own: () => [{ id: 1 }], rallyAt: give, showMove() {}, showAttack() {} },
    setTargeting(this: { targeting: boolean }, on: boolean) { this.targeting = on; },
  }) as InstanceType<typeof Hud>;
  return { hud, sent };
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

// The user, 29/12: « quand je clique sur la minimap, cela doit déplacer la vue et ne pas être pris comme un ordre de visée ».
it.each([['rappel', true], ['rappel', false], ['canonorbital', true], ['canonorbital', false]])('%s armed, a click on the minimap moves the view, no order given, still armed (touch: %s)', (spell, touch) => {
  const { at, view, use } = minimap(touch as boolean);
  const { hud, sent } = armed(true, spell as string);
  use((x, y, queue) => hud.minimapClick(x, y, queue));
  at('pointerdown', 50, 50), at('pointerup', 50, 50);
  expect([view, sent, hud.targeting, hud.aimed]).toEqual([[[50, 50]], [], true, spell]);
});

it.each([[undefined, false], ['move', false], ['patrol', false], ['rally', true], ['atterrissage', true]])('an armed order (%s) still takes its spot there', (order, scan) => {
  const { at, view, use } = minimap(false);
  const { hud, sent } = armed(scan as boolean, order as string | undefined);
  use((x, y, queue) => hud.minimapClick(x, y, queue));
  at('pointerdown', 50, 50), at('pointerup', 50, 50);
  expect([view, sent.length, hud.targeting]).toEqual([[], 1, false]);
});

// Backlog 742 (the user, 30/12): « L'ordre shift+clic doit pouvoir fonctionner sur la minimap ».
it('Shift held, a right click on the minimap comes after what the units are doing', () => {
  const { at, ordered } = minimap(false);
  at('pointerdown', 50, 50, { button: 2, shiftKey: true }), at('pointerdown', 90, 50, { button: 2, shiftKey: true }), at('pointerdown', 20, 20, { button: 2 });
  expect(ordered).toEqual([[50, 50, true], [90, 50, true], [20, 20, false]]);
});

it.each([[undefined, 'attack'], ['move', 'move'], ['patrol', 'patrol']])('Shift held, an armed order (%s) is queued there and stays armed for the next spot', (order, kind) => {
  const { at, use } = minimap(false);
  const { hud, sent } = armed(false, order);
  use((x, y, queue) => hud.minimapClick(x, y, queue));
  const press = (x: number, shiftKey: boolean) => (at('pointerdown', x, 50, { shiftKey }), at('pointerup', x, 50, { shiftKey }));
  press(50, true), press(90, true);
  expect([sent.length, hud.targeting]).toEqual([2, true]);
  expect(sent.map((c) => (c as [object])[0])).toMatchObject([{ kind, queue: true }, { kind, queue: true }]);
  press(20, false);
  expect([(sent[2] as [object])[0], hud.targeting]).toMatchObject([{ kind, queue: false }, false]);
});
