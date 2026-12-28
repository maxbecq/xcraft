import { describe, expect, it } from 'vitest';
import { type UnitDef, DEFS } from '../data';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';
import { type Entity, World } from './world';
import { noRegen } from './noregen';

// Adrien's mail of 27/12, and his answers on the Bienfaits de l'expansion.
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
/** An open field at the middle of the map, both sides' own things left in their corners. */
const field = () => {
  noRegen();
  const w = createMatch(['z', 'humains']);
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.remove(e);
  w.grid.blocked.fill(0);
  return w;
};
const at = (w: World, type: string, owner: number, x: number, y: number, more: Partial<Entity> = {}) => Object.assign(w.spawn(type, owner, x * FP, y * FP), more);

describe('hit points', () => {
  it('Intelligence centrale 3500', () => {
    expect((DEFS.intelligence as UnitDef).hp).toBe(3500);
  });

  it('Antre 3000', () => {
    expect((DEFS.antre as UnitDef).hp).toBe(3000);
  });
});

it('the Balise de vacarme takes 15 hp a second from the living round it', () => {
  const w = field();
  const nain = at(w, 'nain', 1, 60, 60);
  const mechanical = at(w, 'pegase', 1, 62, 60);
  at(w, 'vacarme', 0, 60, 61, { ttl: ticks(60) });
  const [hp, whole] = [nain.hp, mechanical.hp];
  run(w, 2);
  expect(hp - nain.hp).toBe(30);
  expect(mechanical.hp).toBe(whole);
});

it('the Réparateur: 1 beam of 4 hp/s, 2 of 4, 2 of 8, 3 of 8, 3 of 12, by the level of its socle', () => {
  const beams = ([['quadripode', 1], ['hexapode', 1], ['hexapode', 2], ['octopode', 1], ['octopode', 2]] as const).map(([type, tier]) => {
    const w = field();
    const healer = at(w, type, 0, 60, 60, { kit: 'reparateur', tier });
    const hurt = [0, 1, 2, 3].map((i) => at(w, 'pegase', 0, 57 + 2 * i, 62, { hp: 100 }));
    w.mendAround(healer);
    return [w.kitLevel(healer), ...hurt.map((h) => h.hp - 100).filter((n) => n > 0)];
  });
  expect(beams).toEqual([[1, 4], [2, 4, 4], [3, 8, 8], [4, 8, 8, 8], [5, 12, 12, 12]]);
});
