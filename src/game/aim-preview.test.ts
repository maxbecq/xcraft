import { describe, expect, it } from 'vitest';
import { spell } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { aimInfo } from './aim-preview';

describe('aiming a spell (E4)', () => {
  it('shows the reach and area at the caster level, red with an ally in a spell that hurts allies', () => {
    const w = createMatch(['dieux', 'humains']);
    const apollon = w.spawn('apollon', 0, 30 * FP, 30 * FP);
    apollon.mana = 1000 * FP;
    const far = aimInfo(w, 0, [apollon.id], 'pluiedefeu', 34 * FP, 30 * FP)!;
    expect(far).toMatchObject({ caster: apollon, range: spell('pluiedefeu', 1).range, radius: spell('pluiedefeu', 1).radius, allies: 0 });
    w.spawn('nain', 0, 34 * FP, 30 * FP);
    expect(aimInfo(w, 0, [apollon.id], 'pluiedefeu', 34 * FP, 30 * FP)!.allies).toBe(1);
    // An enemy alone: no warning.
    expect(aimInfo(w, 0, [apollon.id], 'pluiedefeu', 50 * FP, 50 * FP)!.allies).toBe(0);
    // A spell that spares allies: never red.
    expect(aimInfo(w, 0, [apollon.id], 'lumiereardente', 34 * FP, 30 * FP)!.allies).toBe(0);
    // A Branche of ours alone in the rain: burnt too, so red (Codex 29/11); under the Tempête de Zeus too, which strikes
    // buildings since the équilibreur's 05/12.
    const branche = w.spawn('branche', 0, 60 * FP, 60 * FP);
    expect(aimInfo(w, 0, [apollon.id], 'pluiedefeu', branche.x, branche.y)!.allies).toBe(1);
    expect(aimInfo(w, 0, [apollon.id], 'tempetezeus', branche.x, branche.y)?.allies ?? 0).toBe(1);
    // Not ours, or without the spell: nothing.
    expect(aimInfo(w, 1, [apollon.id], 'pluiedefeu', 0, 0)).toBeUndefined();
  });
});
