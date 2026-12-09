import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor } = await import('./hud-card');

type B = { label: string; type?: string; icon?: string; key?: string; ability?: string; reason?: string; blank?: boolean };
const card = (w: World, selected: Entity[], subMenu?: 'research') =>
  buttonsFor(Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, issue: () => {}, selKey: 'k', subMenu: subMenu ? { sel: 'k', kind: subMenu } : null, mobile: false })) as B[];

// The balance designer's mail of 05/12, Isdaris: the research moved off the Orbe de commandement, the Portail's link.
describe('équilibreur 05/12, Isdaris cards', () => {
  it('the Orbe: its extensions on the first row, the Bouclier psychique beside the Robots améliorés on the next', () => {
    const w = createMatch(['isdaris', 'humains']);
    const orbe = w.spawn('orbecommandement', 0, 40 * FP, 40 * FP);
    const list = card(w, [orbe]);
    const at = (t: string) => list.findIndex((b) => b.type === t);
    expect(list.slice(0, 3).map((b) => b.type)).toEqual(['autel', 'pyramide', 'observatoire']);
    expect(list[3].blank).toBe(true);
    expect([at('bouclier1'), at('robots')]).toEqual([4, 5]);
    expect(list.some((b) => b.type === 'chocmental' || b.type === 'omniscience')).toBe(false);
  });

  it('the Portail with a Laboratoire: Choc mental and Boost génétique greyed till the Autel stands', () => {
    const w = createMatch(['isdaris', 'humains']);
    const gate = w.spawn('portail', 0, 40 * FP, 40 * FP);
    expect(card(w, [gate], 'research').some((b) => b.type === 'chocmental')).toBe(false); // no Laboratoire: not shown
    w.finish(gate, 'laboratoire');
    const greyed = card(w, [gate], 'research').find((b) => b.type === 'chocmental')!;
    expect(greyed.reason).toContain('Autel');
    const orbe = w.spawn('orbecommandement', 0, 60 * FP, 40 * FP);
    w.finish(orbe, 'autel');
    expect(card(w, [gate], 'research').find((b) => b.type === 'boostgenetique')!.reason).toBeUndefined();
  });

  it('the Psycho-assembleur with a Totem: the Pyramide’s research greyed till it stands', () => {
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    w.finish(nano, 'totem');
    for (const t of ['teleportrapide', 'dephasage', 'renvoi', 'omniscience']) expect(card(w, [nano], 'research').find((b) => b.type === t)?.reason, t).toContain('Pyramide');
  });

  it('the Portail: its four units on the card itself (the user, 09/12), no two keys alike', () => {
    const w = createMatch(['isdaris', 'humains']);
    const gate = w.spawn('portail', 0, 40 * FP, 40 * FP);
    const list = card(w, [gate]);
    for (const u of ['archer', 'creature', 'druide', 'assassin']) expect(list.some((b) => b.icon === u), u).toBe(true);
    expect(list.some((b) => b.label === 'Unités')).toBe(false);
    const keys = list.map((b) => b.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the Psycho-assembleur: its eight units on the card itself too (the user, 09/12), no two keys alike', async () => {
    const { DEFS } = await import('../data');
    const w = createMatch(['isdaris', 'humains']);
    const nano = w.spawn('nanoassembleur', 0, 40 * FP, 40 * FP);
    const list = card(w, [nano]);
    const trains = (DEFS.nanoassembleur as { trains: string[] }).trains;
    expect(trains.length).toBe(8);
    for (const u of trains) expect(list.some((b) => b.icon === u), u).toBe(true);
    expect(list.some((b) => b.label === 'Unités')).toBe(false);
    const keys = list.map((b) => b.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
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
