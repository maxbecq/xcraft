import { describe, expect, it } from 'vitest';
import { FP, ticks, toFp } from './fixed';
import { createMatch } from './setup';

// Point 363: the minor leftovers of the review of 0.9.276.
const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;

describe('point 363', () => {
  it('a spell cast from outside on a target inside the Silence des ions says so, not « rien à viser »', () => {
    const w = createMatch(['dieux', 'humains']);
    const zone = at(40, 60);
    w.silences.push({ x: zone[0], y: zone[1], r: toFp(2), until: w.tick + ticks(10) });
    const odin = Object.assign(w.spawn('odin', 0, ...at(44, 60)), { mana: 1 << 30 });
    w.spawn('archer', 1, ...zone);
    const said: string[] = [];
    for (let i = 0; i < 4; i++) {
      w.step(i ? [] : [{ player: 0, kind: 'ability', ids: [odin.id], name: 'foudre', x: zone[0], y: zone[1] }]);
      for (const ev of w.events) if (ev.player === 0 && ev.kind === 'error') said.push(ev.text);
    }
    expect(said).toContain('Silence des ions : impossible ici.');
    expect(said).not.toContain('Foudre puissante : rien à viser ici.');
    expect(odin.mana).toBe(1 << 30);
    // The next refusal for want of a target, away from the Silence, says that again.
    expect(w.castAt(odin, 'foudre', 80 * FP, 20 * FP)).toBe(false);
    expect(w.castHushed).toBe(false);
  });
});
