import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { AI } from './ai';
import { adapt, counter } from './strategy';

// The Prêtresse's unseen 0 at 6 (équilibreur 05/12) is no weapon to the AI (revue Fable, 06/12).
describe('the AI and an unarmed unit’s reach', () => {
  const army: [string, number][] = [['nain', 4], ['pretresse', 1]];

  it('weighs the Prêtresse against what it sees, never 0 / 0', () => {
    const bent = adapt(army, new Map([['auxiliaire', 6], ['legionnaire', 4]]));
    for (const [t, wgt] of bent) expect(Number.isFinite(wgt), t).toBe(true);
    expect(new Map(bent).get('pretresse')).toBeGreaterThan(0);
    const ai = new AI(createMatch(['dieux', 'humains']), 0) as unknown as { fit(t: string): number };
    expect(ai.fit('pretresse')).toBe(1);
  });

  it('does not take the Prêtresse for anti-air', () => {
    expect(new Map(counter(army, new Map([['drake', 6]]))).get('pretresse')).toBe(1);
  });

  it('does not count enemy Prêtresses as soldiers outmatching a wave', () => {
    const w = createMatch(['dieux', 'dieux']);
    const ai = new AI(w, 0) as unknown as { losing(wave: Entity[], home: Entity): Entity | undefined };
    const wave = [0, 1, 2].map((i) => w.spawn('nain', 0, 60 * FP, (60 + i) * FP));
    for (let i = 0; i < 15; i++) w.spawn('pretresse', 1, 64 * FP, (58 + i / 3) * FP);
    w.step([]);
    expect(ai.losing(wave, { x: 0, y: 0 } as Entity)).toBeUndefined();
  });
});
