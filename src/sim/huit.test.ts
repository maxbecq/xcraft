import { describe, expect, it } from 'vitest';
import { AI } from '../ai/ai';
import type { Faction } from '../data';
import { fingerprint } from './fingerprint';
import { TICK_RATE } from './fixed';
import { createMatch } from './setup';

// Eight players (a 4 v 4) on the test map: the same orders give the same world, tick for tick. The long run and the
// cost against six: scripts/huit.test.ts.
describe('huit joueurs', () => {
  it('deux parties de huit IA identiques donnent le même monde, minute après minute', () => {
    const factions: Faction[] = ['humains', 'isdaris', 'z', 'dieux', 'dieux', 'z', 'isdaris', 'humains'];
    const run = () => {
      const w = createMatch(factions, factions.map((_, i) => i % 2), 'quatre-contre-quatre');
      const ais = factions.map((_, p) => new AI(w, p, undefined, 'normal', { seed: 3 + p }));
      const prints: string[] = [];
      while (w.tick < 2 * 60 * TICK_RATE) {
        w.step(ais.flatMap((ai) => ai.think()));
        if (w.tick % (30 * TICK_RATE) === 0) prints.push(String(fingerprint(w)));
      }
      return { prints, units: [...w.entities.values()].filter((e) => e.owner >= 0).map((e) => e.owner) };
    };
    const a = run();
    const b = run();
    expect(a.prints).toHaveLength(4);
    expect(b.prints).toEqual(a.prints);
    // Every seat plays: each has units of its own.
    expect(new Set(a.units)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  }, 120_000);
});
