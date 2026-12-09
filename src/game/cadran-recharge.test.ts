import { describe, expect, it } from 'vitest';
import { ticks } from '../sim/fixed';
import type { Entity, World } from '../sim/world';

// hud-card.ts listens for keys as it loads: a bare window is enough (card.test.ts).
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { matDial } = await import('./hud-card');

/** A world of one Obélisque at rest since `begun`, the Émetteur it materialised then still rising (or razed). */
function world(tick: number, begun: number, site: boolean) {
  const rest = ticks(12.5);
  const build = 1000;
  const obelisk = { id: 1, owner: 0, spellCd: { materialisation: begun + rest } } as unknown as Entity;
  const emetteur = { id: 2, owner: 0, type: 'emetteur', buildLeft: build - (tick - begun) } as unknown as Entity;
  const w = { tick, entities: new Map(site ? [[2, emetteur]] : []), matSlots: () => ['materialisation'], buildTicks: () => build } as unknown as World;
  return { w, obelisk, rest };
}

describe("le cadran de recharge de l'Obélisque", () => {
  it('se vide avec la recharge, mesurée sur le chantier matérialisé', () => {
    const { w, obelisk, rest } = world(100 + 50, 100, true);
    expect(matDial(w, [obelisk])).toBeCloseTo((rest - 50) / rest);
  });

  it('sans le chantier, compte depuis la première fois vu', () => {
    const a = world(200, 190, false);
    expect(matDial(a.w, [a.obelisk])).toBe(1);
    const b = world(200 + (a.rest - 10) / 2, 190, false);
    expect(matDial(b.w, [b.obelisk])).toBeCloseTo(0.5);
  });

  it('prête : vide', () => {
    const { w, obelisk, rest } = world(100 + 1000, 100, false);
    expect(rest).toBeLessThan(1000);
    expect(matDial(w, [obelisk])).toBe(0);
  });
});
