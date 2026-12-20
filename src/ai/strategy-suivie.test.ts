import { describe, expect, it } from 'vitest';
import { Analyzer } from '../analysis/analyze';
import { ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { SLOW_OFF } from '../slow-tests';
import { AI } from './ai';

/** An AI game to minute `end` (the AI's clock), the analyzer watching it with the AIs' strategies. */
const play = (factions: string[], strategy: string, end: number) => {
  const w = createMatch(factions as never);
  const ais = [new AI(w, 0, undefined, 'normal', { strategy }), new AI(w, 1, undefined, 'normal', { strategies: true })];
  const a = new Analyzer(w, ais.map((x) => x.strategy.id));
  while (w.winner === null && w.tick < ticks(end * 60)) {
    w.step(ais.flatMap((x) => x.think()));
    a.observe();
  }
  return { w, plan: a.finish().plans!.find((p) => p.player === 0)! };
};

describe('stratégies tenues (analyse du 19/12)', () => {
  it.skipIf(SLOW_OFF)('les Dieux prennent leur naturelle à la minute de leur stratégie, trois de marge (elle venait à 8-10 min)', () => {
    const { plan } = play(['dieux', 'humains'], 'marteau', 8.5);
    expect(plan.checks.find((c) => c.label === 'Expansion')?.ok).toBe(true);
  }, 120_000);

  it.skipIf(SLOW_OFF)('les Z de l’Hexapode lèvent leur Centre d’armement avant la minute 8 (minute 10 par ai.extra, l’Hexapode à 11 au plus tôt)', () => {
    const { w } = play(['z', 'humains'], 'artillerie', 8);
    expect([...w.entities.values()].some((e) => e.owner === 0 && e.type === 'armement')).toBe(true);
  }, 120_000);

  it.skipIf(SLOW_OFF)('les Dieux montent Gaïa d’un niveau après leur première expansion, pour leurs esprits (Adrien, Q22)', () => {
    const { w } = play(['dieux', 'humains'], 'sables', 9.5);
    const mine = [...w.entities.values()].filter((e) => e.owner === 0);
    expect(mine.filter((e) => (e.type === 'asgaard' || e.type === 'antre') && e.buildLeft === 0).length).toBeGreaterThanOrEqual(2);
    expect(mine.find((e) => e.type === 'gaia')!.lvl).toBe(2);
  }, 120_000);
});
