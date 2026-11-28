import { describe, expect, it } from 'vitest';

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { buttonOf, tipPlace } = await import('./hud-card');

const node = (key: string, label: string) => ({ dataset: { key }, getAttribute: (a: string) => (a === 'aria-label' ? label : null) }) as unknown as HTMLElement;

describe('the command a tree node stands for', () => {
  // The Humains' build tree holds Mine and Métallurgie, both on M (the user's report of 2026-11-28).
  const h = { buttons: [{ key: 'M', label: 'Mine' }, { key: 'M', label: 'Métallurgie' }, { key: 'Escape', label: 'Retour' }] } as never;
  it('is found by its label, not the first button on its key', () => expect(buttonOf(h, node('M', 'Métallurgie'))?.label).toBe('Métallurgie'));
  it('falls back on the key alone', () => expect(buttonOf(h, node('M', 'Mine (2)'))?.label).toBe('Mine'));
  it('is none without a key', () => expect(buttonOf(h, null)).toBeUndefined());
});

describe('the tooltip place', () => {
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, bottom: top + height });
  it('goes above the whole tree, not over the nodes', () => {
    const p = tipPlace(box(1088, 1050, 196, 32), box(625, 855, 670, 330), 270, 60, 1920, 1200);
    expect(p.top).toBe(855 - 60 - 8);
  });
  it('stays inside the screen', () => {
    const p = tipPlace(box(1880, 1050, 40, 32), box(625, 855, 1295, 330), 270, 60, 1920, 1200);
    expect(p.left + 270).toBeLessThanOrEqual(1920 - 6);
  });
  it('goes under a button with no room above', () => expect(tipPlace(box(20, 60, 34, 34), undefined, 200, 60, 1920, 1200).top).toBe(102));
});
