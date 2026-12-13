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

const hud = (w: World, selected: Entity[], alt: boolean, issued: Command[] = [], buildMenu: string | false = 'basic') =>
  Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu, placing: null, targeting: false, weaponMenu: null, issue: (c: Command) => issued.push(c), alt }) as InstanceType<typeof Hud>;

// The user's remarks of 05/12 on the Dieux' build menu in the experimental interface.
describe('Menu de construction des Dieux (gameplay expérimental)', () => {
  it('sans aucun lien, une grille de 5 au plus par rangée, pas une colonne ; les autres camps gardent leur arbre', () => {
    const desk = (f: Faction, extra: string[] = []) => techTree([...FACTIONS[f].buildable, ...extra], false);
    // 8 bâtiments + l'Esprit : 2 rangées de 5 (la dernière case pour « Autres commandes »).
    expect(gridWidth(desk('dieux', ['esprit']))).toBe(5);
    expect(gridWidth(desk('dieux'))).toBe(4);
    for (const f of ['humains', 'isdaris', 'z'] as const) expect(gridWidth(desk(f)), f).toBe(0);
  });

  it('l’Esprit est dans le panneau de Gaïa, juste après les commandes de base, avec son coût et sa touche ; plus dans son arbre', () => {
    const w = createMatch(['dieux', 'humains']);
    const gaias = [0, 1].map((k) => w.spawn('gaia', 0, (30 + 8 * k) * FP, 30 * FP));
    gaias[0].queue.push('esprit', 'esprit');
    for (const alt of [true, false]) {
      const issued: Command[] = [];
      const panel = buttonsFor(hud(w, gaias, alt, issued, false));
      const at = panel.findIndex((b) => b.icon === 'esprit');
      expect(panel.slice(0, at).map((b) => b.cmd)).toEqual(alt ? ['bouger', 'attaquer', 'stop', 'maintenir', 'patrouiller'] : ['attaquer', 'stop', 'maintenir', 'patrouiller']);
      expect(panel[at]).toMatchObject({ label: 'Esprit', key: 'E' });
      expect(panel[at].cost).toBeTruthy();
      expect(panel.findIndex((b) => b.cmd === 'construire')).toBeGreaterThan(at);
      panel[at].action();
      expect(issued).toEqual([{ player: 0, kind: 'train', ids: [gaias[1].id, gaias[0].id], type: 'esprit' }]);
      // Keys stay one per button.
      const keys = panel.map((b) => b.key).filter(Boolean);
      expect(new Set(keys).size).toBe(keys.length);
      // Her build list holds buildings only.
      expect(buttonsFor(hud(w, gaias, alt)).some((b) => b.icon === 'esprit')).toBe(false);
    }
  });

  // The user's remark of 05/12: a unit queued from the bottom panel keeps it up, for several in a row.
  it('produire une unité depuis le panneau du bas le laisse ouvert ; poser un bâtiment le replie', () => {
    const w = createMatch(['dieux', 'humains']);
    const gaia = w.spawn('gaia', 0, 30 * FP, 30 * FP);
    const h = hud(w, [gaia], true, [], false);
    Object.assign(h, { card: { querySelector: () => null }, audio: { play() {} }, altGone: false });
    const esprit = buttonsFor(h).find((b) => b.icon === 'esprit')!;
    expect(makesUnit(esprit)).toBe(true);
    for (let i = 0; i < 3; i++) pressButton(h, esprit);
    expect(h.altGone).toBe(false);
    h.buildMenu = 'basic';
    const bs = buttonsFor(h);
    // A Branche: the Porte, one per player since the équilibreur's 05/12, is already up.
    const porte = bs.find((b) => b.icon === 'branche' && !b.reason)!;
    expect(makesUnit(porte)).toBe(false);
    pressButton(h, porte);
    expect(h.altGone).toBe(true);
  });
});
