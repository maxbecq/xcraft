import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';

(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor } = await import('./hud-card');

type H = InstanceType<typeof Hud>;

describe('a building picked again opens on its base menu (point 366)', () => {
  it('drops the sub-menu, the socle weapons and the build list; keeps a worker’s tree', () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].minerals = w.players[0].energy = 9000;
    // The Psycho-assembleur folds its research (its units no more: Adrien 20/12; the Portail no more, point 321).
    const gate = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    let sel: Entity[] = [gate];
    const h = Object.assign(Object.create(Hud.prototype), {
      world: w, player: 0, input: { own: () => sel }, activeType: null, buildMenu: false, placing: null, targeting: false,
      weaponMenu: null, issue: () => {}, selKey: String(gate.id), subMenu: null, mobile: false, pickedBuilding: false,
    }) as H;
    const labels = () => buttonsFor(h).map((b) => b.label);
    h.toBase();
    // Its research all at the Totem now (05/12) and its units on its card (Adrien 20/12): a sub-menu opened by hand.
    h.subMenu = { sel: h.selKey, kind: 'research' };
    expect(labels()).toContain('Retour');
    // deselected, then picked again
    sel = [];
    h.toBase();
    sel = [gate];
    h.toBase();
    expect(h.subMenu).toBeNull();
    expect(labels()).not.toContain('Retour');
    // a building's build list and a socle's weapons closed too
    h.buildMenu = 'basic';
    h.weaponMenu = 'plateforme';
    h.toBase();
    expect([h.buildMenu, h.weaponMenu]).toEqual([false, null]);
    // a worker picked after a worker: its open tree left alone
    const robot = [...w.entities.values()].find((e) => e.owner === 0 && (e.def as { worker?: boolean }).worker)!;
    sel = [robot];
    h.toBase();
    h.buildMenu = 'basic';
    h.toBase();
    expect(h.buildMenu).toBe('basic');
  });
});
