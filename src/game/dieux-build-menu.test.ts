import { describe, expect, it } from 'vitest';
import { type Faction, FACTIONS } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { techTree } from './techtree';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
(globalThis as { CSS?: unknown }).CSS ??= { escape: (s: string) => s };
const { Hud } = await import('./hud');
const { buttonsFor, gridWidth, makesUnit, pressButton } = await import('./hud-card');

const hud = (w: World, selected: Entity[], alt: boolean, issued: Command[] = []) =>
  Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: 'basic', placing: null, targeting: false, weaponMenu: null, issue: (c: Command) => issued.push(c), alt }) as InstanceType<typeof Hud>;

// The user's remarks of 05/12 on the Dieux' build menu in the experimental interface.
describe('Menu de construction des Dieux (gameplay expérimental)', () => {
  it('sans aucun lien, une grille de 5 au plus par rangée, pas une colonne ; les autres camps gardent leur arbre', () => {
    const desk = (f: Faction, extra: string[] = []) => techTree([...FACTIONS[f].buildable, ...extra], false);
    // 8 bâtiments + l'Esprit : 2 rangées de 5 (la dernière case pour « Autres commandes »).
    expect(gridWidth(desk('dieux', ['esprit']))).toBe(5);
    expect(gridWidth(desk('dieux'))).toBe(4);
    for (const f of ['humains', 'isdaris', 'z'] as const) expect(gridWidth(desk(f)), f).toBe(0);
  });

  it('l’Esprit dans le menu de Gaïa, avec son coût et sa touche, produit d’un clic par la moins occupée', () => {
    const w = createMatch(['dieux', 'humains']);
    const gaias = [0, 1].map((k) => w.spawn('gaia', 0, (30 + 8 * k) * FP, 30 * FP));
    gaias[0].queue.push('esprit', 'esprit');
    const issued: Command[] = [];
    const esprit = buttonsFor(hud(w, gaias, true, issued)).find((b) => b.icon === 'esprit')!;
    expect(esprit).toMatchObject({ label: 'Esprit', key: 'E' });
    expect(esprit.cost).toBeTruthy();
    esprit.action();
    expect(issued).toEqual([{ player: 0, kind: 'train', ids: [gaias[1].id, gaias[0].id], type: 'esprit' }]);
    // Keys stay one per button.
    const keys = buttonsFor(hud(w, gaias, true)).map((b) => b.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
    // The classic interface keeps its list as it was.
    expect(buttonsFor(hud(w, gaias, false)).some((b) => b.icon === 'esprit')).toBe(false);
  });

  // The user's remark of 05/12: a unit queued from the bottom panel keeps it up, for several in a row.
  it('produire une unité depuis le panneau du bas le laisse ouvert ; poser un bâtiment le replie', () => {
    const w = createMatch(['dieux', 'humains']);
    const gaia = w.spawn('gaia', 0, 30 * FP, 30 * FP);
    const h = hud(w, [gaia], true);
    Object.assign(h, { card: { querySelector: () => null }, audio: { play() {} }, altGone: false });
    const bs = buttonsFor(h);
    const esprit = bs.find((b) => b.icon === 'esprit')!;
    expect(makesUnit(esprit)).toBe(true);
    for (let i = 0; i < 3; i++) pressButton(h, esprit);
    expect(h.altGone).toBe(false);
    // A Branche: the Porte, one per player since the équilibreur's 05/12, is already up.
    const porte = bs.find((b) => b.icon === 'branche' && !b.reason)!;
    expect(makesUnit(porte)).toBe(false);
    pressButton(h, porte);
    expect(h.altGone).toBe(true);
  });
});
