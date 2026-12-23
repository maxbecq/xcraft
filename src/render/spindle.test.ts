import { expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';

import { spindleCaster } from './effects';

it("draws an Accumulateur's spell from the one that cast it, not from a nearer one that rests", () => {
  const w = createMatch(['z', 'humains']);
  const socle = (x: number) => Object.assign(w.spawn('octopode', 0, x * FP, 40 * FP), { kit: 'accumulateur', mana: 200 * FP });
  const [near, far] = [socle(38), socle(35)];
  const target = w.site('caserne', 1, 41, 39);
  Object.assign(target, { buildLeft: 0, hp: target.maxHp });
  near.mana = 0;
  const cast = { x: target.x, y: target.y };
  expect(spindleCaster(w.entities.values(), cast)).toBeUndefined();
  let seen = false;
  w.step([{ player: 0, kind: 'ability', ids: [near.id, far.id], name: 'gel', ...cast }]);
  for (let i = 0; i < 200 && !seen; i++) {
    if (w.casts.some((c) => c.kind === 'gel')) (seen = true), expect(spindleCaster(w.entities.values(), cast)).toBe(far);
    else w.step([]);
  }
  expect(seen).toBe(true);
  // Both have energy, the near one resting since its own Gel: the far one's is still its own.
  near.mana = far.mana = 200 * FP;
  near.abilityCd = 10;
  far.abilityCd = 0;
  seen = false;
  w.step([{ player: 0, kind: 'ability', ids: [near.id, far.id], name: 'gel', ...cast }]);
  for (let i = 0; i < 200 && !seen; i++) {
    if (w.casts.some((c) => c.kind === 'gel')) (seen = true), expect(spindleCaster(w.entities.values(), cast)).toBe(far);
    else w.step([]);
  }
  expect(seen).toBe(true);
});
