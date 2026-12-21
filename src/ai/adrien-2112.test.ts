import { describe, expect, it } from 'vitest';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

/** Adrien's notes on the AI of 21/12 (backlog 439 to 445). */
describe('IA : remarques d’Adrien du 21/12', () => {
  it('439 : un dieu presque mort, seul face à une armée loin de sa base, rentre par Retour à Asgaard', () => {
    const w = createMatch(['dieux', 'humains']);
    const ai = new AI(w, 0);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const thor = w.spawn('thor', 0, cx, cy);
    thor.hp = Math.floor(thor.maxHp / 5);
    for (let i = 0; i < 8; i++) w.spawn('legionnaire', 1, cx + (3 + (i % 2)) * FP, cy + ((i % 4) - 2) * FP);
    let cast = false;
    for (let t = 0; t < ticks(3) && !cast; t++) {
      const out = ai.think();
      cast = out.some((c) => c.kind === 'ability' && c.name === 'retourasgaard' && c.ids.includes(thor.id));
      w.step(out);
    }
    expect(cast).toBe(true);
  });
});
