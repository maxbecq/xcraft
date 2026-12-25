import { describe, expect, it } from 'vitest';

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { attackStat, buttonOf, samePlace, targetLine, tipAbove, tipPlace } = await import('./hud-card');
const { DEFS } = await import('../data');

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

describe('the tooltip above the command panel (computers)', () => {
  const panel = { left: 1200, top: 900, width: 290, bottom: 1080 };
  it('sits right above the panel, its right edge on the panel’s', () => expect(tipAbove(panel, 270, 80, 1920, 1080)).toEqual({ left: 1490 - 270, top: 900 - 80 - 8 }));
  it('stays inside the screen', () => {
    const p = tipAbove({ left: 0, top: 20, width: 100, bottom: 200 }, 270, 80, 1920, 1080);
    expect(p.left).toBeGreaterThanOrEqual(6);
    expect(p.top).toBeGreaterThanOrEqual(6);
  });
});

describe('the attack line of a tooltip', () => {
  type Armed = { attack?: Parameters<typeof attackStat>[0] };
  it('shows a weapon', () => expect(attackStat((DEFS.nain as Armed).attack)).toBe('18 dégâts, mêlée'));
  // The Prêtresse's unseen 0 at 6 (équilibreur 05/12) is no weapon to show (Fable 06/12).
  it('hides an unarmed unit’s reach', () => expect(attackStat((DEFS.pretresse as Armed).attack)).toBe(''));
});

describe('a Z machine’s target type in its tooltips (Adrien 25/12)', () => {
  const by = { cls: 'M', tiers: [{}, { cls: 'MM' }] } as never;
  it('is said before it is bought, with the tier that changes it', () => {
    expect(targetLine(DEFS.octopode as never)).toBe('Type : Véhicule blindé');
    expect(targetLine(by)).toBe('Type : Véhicule, Véhicule blindé au niveau 3');
  });
  it('is the next tier’s for an evolution', () => {
    expect(targetLine(by, 2)).toBe('Type : Véhicule, Véhicule blindé au niveau 3');
    expect(targetLine(by, 3)).toBe('Type : Véhicule blindé');
  });
});

describe('the help panel a long press left open, after the card is rebuilt (backlog 247)', () => {
  const btn = (data: Record<string, string>, label: string | null) => ({ dataset: data, getAttribute: (a: string) => (a === 'aria-label' ? label : null) }) as unknown as HTMLElement;
  const root = (...els: HTMLElement[]) => ({ querySelectorAll: () => els }) as unknown as HTMLElement;
  const old = btn({ key: 'M' }, 'Métallurgie');
  it('follows its command to the new button', () => {
    const fresh = btn({ key: 'M' }, 'Métallurgie');
    expect(samePlace({ card: root(btn({ key: 'M' }, 'Mine'), fresh), menu: root() }, old)).toBe(fresh);
  });
  it('is none once the command is gone', () => expect(samePlace({ card: root(btn({ key: 'M' }, 'Mine')), menu: root() }, old)).toBeUndefined());
  it('finds a weapon of the socle’s menu', () => {
    const w = btn({ wkey: 'L' }, null);
    expect(samePlace({ card: root(), menu: root(w) }, btn({ wkey: 'L' }, null))).toBe(w);
  });
});
