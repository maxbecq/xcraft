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
    // The Psycho-assembleur folds its units (the Portail no more, point 321).
    const gate = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    let sel: Entity[] = [gate];
    const h = Object.assign(Object.create(Hud.prototype), {
      world: w, player: 0, input: { own: () => sel }, activeType: null, buildMenu: false, placing: null, targeting: false,
      weaponMenu: null, issue: () => {}, selKey: String(gate.id), subMenu: null, mobile: false, pickedBuilding: false,
    }) as H;
    const labels = () => buttonsFor(h).map((b) => b.label);
    h.toBase();
    buttonsFor(h).find((b) => b.label === 'Unités')!.action();
    expect(labels()).toContain('Retour');
    // deselected, then picked again
    sel = [];
    h.toBase();
    sel = [gate];
    h.toBase();
    expect(labels()).toContain('Unités');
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
