import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// Backlog 569: an order that sets something down says nothing of a building in the fog before the spot is seen.

const errors = (w: World) => w.events.filter((e) => e.kind === 'error' && e.player === 0).map((e) => e.text);
const look = (w: World) => { for (let i = 0; i < 4; i++) w.step([]); };

const CASES = [
  { faction: 'isdaris', caster: 'espion', name: 'couloir', size: (DEFS.portetemporelle as BuildingDef).size, said: 'Porte temporelle : terrain impraticable.' },
  { faction: 'z', caster: 'zespion', name: 'generebalise', size: 1, said: 'Impossible de poser une balise ici.' },
  { faction: 'humains', caster: 'casernevol', name: 'atterrissage', size: (DEFS.casernevolante as BuildingDef).size, said: 'Impossible d’atterrir ici.' },
  { faction: 'dieux', caster: 'protecteurmob', name: 'enraciner', size: (DEFS.protecteur as BuildingDef).size, said: 'Impossible de prendre racine ici.' },
] as const;

describe('569: what stands in the fog is found on the spot, never before', () => {
  for (const c of CASES)
    it(`${c.name}: goes to a spot taken out of sight, and is refused there once it is seen, nothing paid`, () => {
      const w = createMatch([c.faction, 'humains']);
      Object.assign(w.players[0], { minerals: 1000, energy: 1000 });
      w.players[0].upgrades.couloir = 1;
      look(w);
      const dark = (tx: number, ty: number) => {
        for (let y = ty - 3; y < ty + 7; y++) for (let x = tx - 3; x < tx + 7; x++) if (w.vision[0].visible(x, y)) return false;
        return true;
      };
      let at: [number, number] | undefined;
      for (let ty = 20; ty < w.map.height - 20 && !at; ty++) for (let tx = 35; tx < w.map.width - 20 && !at; tx++) if (dark(tx, ty) && w.canPlace('grenier', tx, ty) && w.grid.stands(tx - 16, ty)) at = [tx, ty];
      const [tx, ty] = at!;
      const foe = w.spawn('grenier', 1, tx * FP, ty * FP);
      const e = w.spawn(c.caster, 0, (tx - 16) * FP + FP / 2, ty * FP + FP / 2);
      e.mana = 150 * FP;
      look(w);
      expect(w.sees(0, foe)).toBe(false);
      const paid = [w.players[0].minerals, w.players[0].energy];
      const count = w.entities.size;
      w.step([{ player: 0, kind: 'ability', ids: [e.id], name: c.name, x: (tx + 1) * FP + FP / 2, y: (ty + 1) * FP + FP / 2 }]);
      const said: [string, boolean][] = errors(w).map((t) => [t, w.sees(0, foe)]);
      for (let i = 0; i < ticks(60) && e.order; i++) {
        w.step([]);
        said.push(...errors(w).map((t): [string, boolean] => [t, w.sees(0, foe)]));
      }
      expect(said).toEqual([[c.said, true]]);
      expect([w.players[0].minerals >= paid[0], w.players[0].energy >= paid[1], e.mana >= 150 * FP || e.type !== c.caster, w.entities.size]).toEqual([true, true, true, count]);
    });

  /** A spot on a plateau, a tree on the low ground against it, which does not see up there. */
  const foot = (taken: boolean) => {
    const w = createMatch(['dieux', 'humains'], undefined, 'origine-remastered');
    look(w);
    const g = w.grid;
    let at: [number, number] | undefined;
    for (let ty = 32; ty < w.map.height - 10 && !at; ty++) // past the two tiles no way leaves, under the main base
      for (let tx = 10; tx < w.map.width - 10 && !at; tx++) if (w.canPlace('protecteur', tx, ty) && g.stands(tx - 1, ty + 1) && g.level(tx - 1, ty + 1) < g.level(tx, ty)) at = [tx, ty];
    const [tx, ty] = at!;
    if (taken) w.spawn('grenier', 1, tx * FP, ty * FP);
    const e = w.spawn('protecteurmob', 0, (tx - 1) * FP + FP / 2, (ty + 1) * FP + FP / 2);
    look(w);
    const seen = () => w.vision[0].visible(tx + 1, ty + 1);
    expect(seen()).toBe(false);
    w.step([{ player: 0, kind: 'ability', ids: [e.id], name: 'enraciner', x: (tx + 1) * FP, y: (ty + 1) * FP }]);
    const said = errors(w).map((t) => [t, seen()]);
    for (let i = 0; i < ticks(90) && e.order; i++) {
      w.step([]);
      said.push(...errors(w).map((t) => [t, seen()]));
    }
    return { e, said, tx, ty };
  };

  it('enraciner from the foot of a cliff: the tree goes up, and only there finds the building', () => {
    const { e, said } = foot(true);
    expect([e.type, said]).toEqual(['protecteurmob', [['Impossible de prendre racine ici.', true]]]);
  });

  it('enraciner from the foot of a cliff: the spot free, it takes root there', () => {
    const { e, said, tx, ty } = foot(false);
    expect([e.type, e.tx, e.ty, said]).toEqual(['protecteur', tx, ty, []]);
  });
});
