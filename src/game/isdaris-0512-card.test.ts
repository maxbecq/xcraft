import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { DEFS, type UpgradeDef } from '../data';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { NEED_PREVIOUS, PAUSED_LINE } from '../sim/commands';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor } = await import('./hud-card');

type B = { label: string; type?: string; cost?: { minerals: number; energy: number }; ability?: string; reason?: string; blank?: boolean };
const card = (w: World, selected: Entity[], subMenu?: 'research') =>
  buttonsFor(Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, issue: () => {}, selKey: 'k', subMenu: subMenu ? { sel: 'k', kind: subMenu } : null, mobile: false })) as B[];

// The balance designer's mail of 05/12, Isdaris: the research moved off the Orbe de commandement, the Portail's link.
describe('équilibreur 05/12, Isdaris cards', () => {
  // Point 321 (équilibreur 12/12): the rows the other way round, the Bouclier psychique and the Robots améliorés first.
  it('the Orbe: the Bouclier psychique beside the Robots améliorés on the first row, its extensions on the next', () => {
    const w = createMatch(['isdaris', 'humains']);
    const orbe = w.spawn('orbecommandement', 0, 40 * FP, 40 * FP);
    const list = card(w, [orbe]);
    const at = (t: string) => list.findIndex((b) => b.type === t);
    expect([at('bouclier1'), at('robots'), at('cercle')]).toEqual([0, 1, 2]); // the Cercle d'énergie: Adrien 22/12 (521)
    // Four a row on every side's console (the user 23/12): the Autel beside the Pyramide and the Observatoire.
    expect(list.slice(3, 4).every((b) => b.blank)).toBe(true);
    expect(list.slice(4, 7).map((b) => b.type)).toEqual(['autel', 'pyramide', 'observatoire']);
    expect(list.some((b) => b.type === 'chocmental' || b.type === 'omniscience')).toBe(false);
  });

  it('the Orbe: its research all done, its extensions stay on the second row', () => {
    const w = createMatch(['isdaris', 'humains']);
    const orbe = w.spawn('orbecommandement', 0, 40 * FP, 40 * FP);
    for (const t of ['bouclier1', 'bouclier2', 'bouclier3', 'robots', 'cercle']) w.finish(orbe, t);
    const list = card(w, [orbe]);
    expect(list.slice(0, 4).every((b) => b.blank)).toBe(true);
    expect(list.slice(4, 7).map((b) => b.type)).toEqual(['autel', 'pyramide', 'observatoire']);
  });

  it('the Psycho-assembleur: its three extensions and the rally point on one row, under its units (point 533)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const list = card(w, [w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP)]);
    const first = list.findIndex((b) => b.type === 'assembleur');
    expect(first % 5).toBe(0); // five a row past 12 commands (the user 23/12: three rows at most)
    expect(list.length).toBeLessThanOrEqual(14); // « Annuler » still fits the third row
    expect(list.slice(first, first + 3).map((b) => b.type)).toEqual(['assembleur', 'balise', 'totem']);
    expect(list[first + 3].label).toMatch(/alliement/);
  });

  it('a research paused in an unplugged Totem: greyed on another Totem\'s card, and why (Adrien 20/12, Q27 B)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    nano.exts.push('totem');
    const totem = Object.assign(w.spawn('modtotem', 0, 42 * FP, 39 * FP), { host: nano.id });
    const orphan = Object.assign(w.spawn('modtotem', 0, 60 * FP, 39 * FP), { host: 99999 });
    orphan.queue.push('manteau');
    expect(w.unplugged(orphan)).toBe(true);
    expect(card(w, [totem]).find((b) => b.type === 'manteau')?.reason).toBe(PAUSED_LINE);
    // A paused level 1: its level 2 not shown waiting for an end that never comes (Fable).
    orphan.queue.push('assembleuratk1');
    expect(card(w, [totem]).some((b) => b.type === 'assembleuratk2')).toBe(false);
  });

  it('a level being researched: the next one greyed, the level below required (the user 20/12)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    nano.exts.push('totem');
    const totem = Object.assign(w.spawn('modtotem', 0, 42 * FP, 39 * FP), { host: nano.id });
    totem.queue.push('assembleuratk1');
    expect(card(w, [totem]).find((b) => b.type === 'assembleuratk2')?.reason).toBe(NEED_PREVIOUS);
  });

  it('a level running in a plugged Totem, the next paused in an unplugged one: not shown as paused (Fable)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    nano.exts.push('totem');
    const totem = Object.assign(w.spawn('modtotem', 0, 42 * FP, 39 * FP), { host: nano.id });
    totem.queue.push('assembleuratk1');
    const orphan = Object.assign(w.spawn('modtotem', 0, 60 * FP, 39 * FP), { host: 99999 });
    orphan.queue.push('assembleuratk2');
    expect(card(w, [totem]).some((b) => b.reason === PAUSED_LINE)).toBe(false);
  });

  it("the Portail's card: the Laboratoire 350 minerals and no energy, the Cuve génétique 200 and 200 in 40 s (Adrien 28/12)", () => {
    const w = createMatch(['isdaris', 'humains']);
    const list = card(w, [w.spawn('portail', 0, 40 * FP, 40 * FP)]);
    const shown = (t: string) => [list.find((b) => b.type === t)!.cost, (DEFS[t] as UpgradeDef).buildTime];
    expect(shown('laboratoire')).toEqual([{ minerals: 350, energy: 0 }, 30]); // its time unchanged
    expect(shown('cuvegenetique')).toEqual([{ minerals: 200, energy: 200 }, 40]);
  });

  // Point 321: the Portail's research in its Laboratoire, on the module's own card; none on the Portail's.
  it('the Laboratoire: Choc mental and Boost génétique greyed till the Autel stands', () => {
    const w = createMatch(['isdaris', 'humains']);
    const gate = w.spawn('portail', 0, 40 * FP, 40 * FP);
    expect(card(w, [gate]).some((b) => b.type === 'chocmental' || b.label === 'Recherches' || b.label === 'Unités')).toBe(false);
    gate.exts.push('laboratoire');
    const lab = Object.assign(w.spawn('modlaboratoire', 0, 43 * FP, 38 * FP), { host: gate.id });
    const greyed = card(w, [lab]).find((b) => b.type === 'chocmental')!;
    expect(greyed.reason).toContain('Autel');
    const orbe = w.spawn('orbecommandement', 0, 60 * FP, 40 * FP);
    w.finish(orbe, 'autel');
    expect(card(w, [lab]).find((b) => b.type === 'boostgenetique')!.reason).toBeUndefined();
  });

  // Point 321: the Psycho-assembleur's research in its Totem, on the module's own card; no « Recherches » on the building's.
  it('the Totem: the Pyramide’s research greyed till it stands; no « Recherches » left on the Psycho-assembleur', () => {
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    nano.exts.push('totem');
    const totem = Object.assign(w.spawn('modtotem', 0, 42 * FP, 39 * FP), { host: nano.id });
    for (const t of ['teleportrapide', 'dephasage', 'renvoi', 'omniscience']) expect(card(w, [totem]).find((b) => b.type === t)?.reason, t).toContain('Pyramide');
    expect(card(w, [totem]).find((b) => b.type === 'assembleuratk1')?.reason).toBeUndefined();
    const own = card(w, [nano]);
    expect(own.some((b) => b.label === 'Recherches' || b.type === 'assembleuratk1')).toBe(false);
    // Adrien 20/12: no « Unités » tab either, its units on the card itself.
    expect(own.some((b) => b.label === 'Unités')).toBe(false);
    expect(own.some((b) => b.label.includes('Discobole'))).toBe(true);
  });

  it('« Lier à un autre portail » once: gone from the Portail once bought', () => {
    const w = createMatch(['isdaris', 'humains']);
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 60 * FP + FP / 2, 30 * FP + FP / 2);
    expect(card(w, [a]).some((x) => x.ability === 'lierportail')).toBe(true);
    w.players[0].minerals = w.players[0].energy = 1000;
    w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'lierportail', x: b.x, y: b.y }]);
    expect(card(w, [a]).some((x) => x.ability === 'lierportail')).toBe(false);
    expect(card(w, [b]).some((x) => x.ability === 'lierportail')).toBe(true);
  });
});
