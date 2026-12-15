import { expect, it, vi } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';

// No page here: a bare element, enough for a toast and its click.
type Fake = { listeners: Record<string, () => void>; children: Fake[]; dataset: Record<string, string>; [k: string]: unknown };
const fake = (): Fake => {
  const f: Fake = {
    listeners: {}, children: [], dataset: {}, innerHTML: '', title: '',
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener: (type: string, fn: () => void) => void (f.listeners[type] = fn),
    append: (...xs: unknown[]) => void f.children.push(...xs.filter((x): x is Fake => typeof x === 'object')),
    querySelector: () => ({ textContent: '' }),
  };
  return f;
};
vi.mock('./glyphs', () => ({ el: () => fake() }));
const { showEvents } = await import('./hud-toasts');

it('a click on « Votre base est attaquée ! » goes to the building hit, not to a unit hurt the same tick (point 363)', () => {
  vi.useFakeTimers();
  try {
    const w = createMatch(['humains', 'humains']);
    const base = w.spawn('caserne', 0, 20 * FP, 20 * FP);
    const soldier = w.spawn('auxiliaire', 0, 60 * FP, 60 * FP);
    const toasts = fake();
    const focus = vi.fn();
    const h = {
      world: w, player: 0, spectator: false, lastHp: new Map([[soldier.id, soldier.hp + soldier.shield + 10]]), hitAt: new Map(), sites: new Map(),
      toasts, alerts: { push() {} }, ping() {}, focus, audio: { play() {} },
    };
    showEvents(h as never, [{ player: 0, kind: 'alert', text: 'Votre base est attaquée !', at: { x: base.x, y: base.y } }]);
    expect(toasts.children).toHaveLength(1);
    toasts.children[0].listeners.click();
    expect(focus).toHaveBeenCalledWith(base.x / FP, base.y / FP);
  } finally {
    vi.useRealTimers();
  }
});
