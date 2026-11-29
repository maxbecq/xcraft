import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../data';
import { ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

// The balancer, 2026-11-28: two gas wells a base; the extra ones are taken early, with no headquarters by them, not
// with the expansion as in StarCraft.
describe('AI, the second gas well', () => {
  for (const faction of ['humains', 'isdaris', 'z', 'dieux'] as const) {
    it(`${faction}: its main's second well taken before its expansion's headquarters stands`, () => {
      const w = createMatch([faction, faction], undefined, 'le-col');
      const ais = [new AI(w, 0), new AI(w, 1)];
      const f = FACTIONS[faction];
      const hq0 = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.hq)!;
      let second = Infinity;
      let expanded = Infinity;
      while (w.tick < ticks(12 * 60) && second === Infinity) {
        w.step(ais.flatMap((ai) => ai.think()));
        const own = [...w.entities.values()].filter((e) => e.owner === 0 && e.buildLeft === 0);
        if (expanded === Infinity && own.some((e) => e.type === f.hq && e !== hq0)) expanded = w.tick;
        if (own.filter((e) => e.type === f.extractor).length >= 2) second = w.tick;
      }
      expect(second, `second extractor at ${(second / ticks(60)).toFixed(1)} min, expansion at ${(expanded / ticks(60)).toFixed(1)} min`).toBeLessThan(Math.min(expanded, ticks(12 * 60)));
    }, 60_000);
  }
});
