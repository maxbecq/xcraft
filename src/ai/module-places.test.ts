import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, MODULES } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { World } from '../sim/world';
import { AI } from './ai';

/** Every building or resource standing within a tile of a module place of player 0's buildings, but their own. */
const crowded = (w: World) =>
  [...w.entities.values()]
    .filter((h) => h.owner === 0 && MODULES[h.type])
    .flatMap((h) =>
      MODULES[h.type].flatMap(([ext, m, [dx, dy]]) => {
        const [x, y, s] = [h.tx + dx, h.ty + dy, (DEFS[m] as BuildingDef).size];
        return [...w.entities.values()]
          .filter((o) => o !== h && o.host !== h.id && (o.def.kind === 'building' || o.def.kind === 'resource'))
          .filter((o) => {
            const os = (o.def as BuildingDef).size ?? 1;
            return o.tx <= x + s && o.ty <= y + s && o.tx + os >= x && o.ty + os >= y;
          })
          .map((o) => `${o.type} by ${h.type}'s ${ext}`);
      }),
    );

// Backlog 456 (the user, 22/12): « l'IA fait se chevaucher les emplacements d'extension du portail avec d'autres bâtiments ».
describe('the AI keeps a corridor round the places of the modules', () => {
  it('an Isdaris base over its first four minutes: no building nor well against a Portail\'s places', () => {
    const w = createMatch(['isdaris', 'humains']);
    const ai = new AI(w, 0);
    const seen = new Set<string>();
    while (w.tick < 5200) {
      w.step(ai.think());
      if (w.tick % 20 === 0) for (const c of crowded(w)) seen.add(`${w.tick} ${c}`);
    }
    const mine = [...w.entities.values()].filter((e) => e.owner === 0 && e.def.kind === 'building');
    expect(mine.filter((b) => b.type === 'portail').length).toBeGreaterThan(1);
    expect(mine.length).toBeGreaterThan(6);
    expect([...seen]).toEqual([]);
  }, 60_000);

  it.each(Object.keys(MODULES))('%s: set clear of the headquarters, and the next building clear of its places', (type) => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].minerals = w.players[0].energy = 99999;
    const ai = new AI(w, 0);
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
    const spot = (t: string) => (ai as unknown as { spot(t: string, home: unknown): [number, number] | null }).spot(t, hq)!;
    for (const t of [type, 'reservepsy', type, 'reservepsy']) {
      const [tx, ty] = spot(t);
      w.spawn(t, 0, tx * FP, ty * FP);
      expect(crowded(w)).toEqual([]);
    }
  });
});
