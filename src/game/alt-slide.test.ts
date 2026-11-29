import { describe, expect, it } from 'vitest';

// hud-card.ts listens for keys as it loads: a bare window is enough without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
(globalThis as { CSS?: unknown }).CSS ??= { escape: (s: string) => s };
const { Hud } = await import('./hud');
const { pressButton } = await import('./hud-card');

/** A HUD of the alternative interface with units picked (the bottom panel, no bubble). */
function hud(bubble = false) {
  return Object.assign(Object.create(Hud.prototype), {
    alt: true, altGone: false, buildMenu: false, weaponMenu: null, subMenu: null, placing: null, touchedAt: 0,
    input: { own: () => [{ def: { kind: bubble ? 'building' : 'unit' } }] },
    card: { querySelector: () => null }, audio: { play() {} },
  });
}

describe('alternative interface: the bottom panel sinks once a choice is made in it', () => {
  it('an order or a building to place sends it down', () => {
    const h = hud();
    pressButton(h, { label: 'Stop', key: 'S', action: () => {} });
    expect(h.altGone).toBe(true);
    const g = hud();
    pressButton(g, { label: 'Caserne', key: 'C', action: () => (g.placing = 'caserne') });
    expect(g.altGone).toBe(true);
  });

  it('opening a list, Retour or Annuler is no choice', () => {
    const h = hud();
    pressButton(h, { label: 'Construire', cmd: 'construire', key: 'B', action: () => (h.buildMenu = 'basic') });
    expect(h.altGone).toBe(false);
    pressButton(h, { label: 'Retour', cmd: 'retour', key: 'Escape', action: () => (h.buildMenu = false) });
    expect(h.altGone).toBe(false);
    h.altGone = true;
    pressButton(h, { label: 'Annuler', cmd: 'annuler', key: 'Escape', action: () => (h.placing = null) });
    expect(h.altGone).toBe(false);
  });

  it('the bubble above a building stays (its production is clicked again and again)', () => {
    const h = hud(true);
    pressButton(h, { label: 'Marine', key: 'M', action: () => {} });
    expect(h.altGone).toBe(false);
  });
});
