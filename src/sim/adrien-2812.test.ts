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
