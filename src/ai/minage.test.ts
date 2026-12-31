import { describe, expect, it } from 'vitest';
import { DEFS, FACTIONS, type Faction, type UnitDef } from '../data';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch, expansions } from '../sim/setup';
import type { World } from '../sim/world';
import { AI } from './ai';

// Backlog 136: in long four-AI games, the bases mined out, 24 to 39 workers stood idle while 90 fields remained on the map.

/** Removes every mineral field within 12 tiles of the given tile spots (a headquarters' top-left tile). */
function mineOut(w: World, spots: [number, number][]): void {
  for (const e of [...w.entities.values()]) if (e.type === 'minerai' && spots.some(([tx, ty]) => dist(e.x, e.y, (tx + 2) * FP, (ty + 2) * FP) < 14 * FP)) w.remove(e);
}

describe('AI, bases mined out (backlog 136)', () => {
  it('sends its workers to the fields left elsewhere on the map rather than leaving them idle, every faction', () => {
    const camps: Faction[] = ['z', 'dieux', 'isdaris', 'humains'];
    const w = createMatch(camps, undefined, 'carrefour-remastered');
    const hqs = [...w.entities.values()].filter((e) => e.def.kind === 'building' && e.owner >= 0);
    mineOut(w, hqs.map((h) => [h.tx, h.ty]));
    const ais = camps.map((_, p) => new AI(w, p));
    while (w.tick < ticks(60)) w.step(ais.flatMap((ai) => ai.think()));
    for (let p = 0; p < camps.length; p++) {
      const workers = [...w.entities.values()].filter((e) => e.owner === p && e.def.kind === 'unit' && (e.def as UnitDef).worker && !e.inside);
      const idle = workers.filter((e) => !e.order);
      expect(idle.length, `${camps[p]}: ${idle.length} idle of ${workers.length}`).toBeLessThanOrEqual(1);
      expect(workers.filter((e) => e.order?.kind === 'gather').length, camps[p]).toBeGreaterThan(0);
    }
  }, 60_000);

  it('sends a few soldiers to guard the workers mining far from every base', () => {
    const w = createMatch(['humains', 'humains'], undefined, 'carrefour-remastered');
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.humains.hq)!;
    mineOut(w, [[home.tx, home.ty]]);
    const ai = new AI(w, 0);
    // The soldiers come once the workers are on their way to the far fields.
    while (w.tick < ticks(10)) w.step(ai.think());
    for (let i = 0; i < 6; i++) w.spawn('phalangiste', 0, home.x + (6 + (i % 3)) * FP, home.y + 6 * FP + Math.floor(i / 3) * FP);
    while (w.tick < ticks(75)) w.step(ai.think());
    const fields = [...w.entities.values()].filter((e) => e.owner === 0 && e.order?.kind === 'gather').map((e) => w.entities.get((e.order as { target: number }).target)!).filter(Boolean);
    expect(fields.length).toBeGreaterThanOrEqual(3);
    const soldiers = [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'phalangiste');
    expect(soldiers.some((u) => fields.some((f) => dist(u.x, u.y, f.x, f.y) < 8 * FP))).toBe(true);
  }, 60_000);

  it('expands to a site outside its own list once every listed site is mined out', () => {
    const w = createMatch(['humains', 'humains', 'humains', 'humains'], undefined, 'carrefour-remastered');
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.humains.hq)!;
    mineOut(w, [[home.tx, home.ty], ...expansions(w, 0)]);
    const ai = new AI(w, 0);
    const spot = (ai as unknown as { spot(t: string, h: unknown): [number, number] | null }).spot(FACTIONS.humains.outpost ?? FACTIONS.humains.hq, home);
    expect(spot).not.toBeNull();
    // A site with fields left by it.
    const size = (DEFS[FACTIONS.humains.hq] as { size: number }).size;
    const [cx, cy] = [(spot![0] + size / 2) * FP, (spot![1] + size / 2) * FP];
    expect([...w.entities.values()].some((e) => e.type === 'minerai' && dist(e.x, e.y, cx, cy) < 12 * FP)).toBe(true);
  });
});
