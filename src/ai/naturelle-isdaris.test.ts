import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

/**
 * Astéroïdes, the AI took no base (lot 5, 23/12): past its opening's window the Isdaris held their units to save for
 * the natural, which stood last of the buildings: a Récepteur and a Portail took the bank first. At its price, the
 * soldier sent to see the site (34 tiles from home) left the bank to them again.
 */
describe('Isdaris: the natural saved for is the next building', () => {
  /** Past the window, ten soldiers at home, a Récepteur and a Portail still to build. */
  const scene = (bank: number) => {
    const w = createMatch(['isdaris', 'humains'], undefined, 'asteroides', 'asteroides');
    w.tick = ticks(5.2 * 60);
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
    for (let i = 0; i < 8; i++) w.spawn('moissonneur', 0, hq.x + (3 + (i % 4)) * FP, hq.y - 3 * FP);
    for (let i = 0; i < 10; i++) w.spawn('creature', 0, hq.x + (6 + (i % 5)) * FP, hq.y + (6 + (i >> 1)) * FP);
    for (const [x, y] of [[8, 0], [8, 3], [11, 0]]) w.spawn('reservepsy', 0, hq.x + x * FP, hq.y + y * FP); // supply to spare
    w.spawn('portail', 0, hq.x, hq.y + 8 * FP);
    w.players[0].minerals = bank;
    return { w, ai: new AI(w, 0, undefined, 'normal', { strategy: 'mages' }) };
  };
  /** The first building ordered within `seconds`, and when; `each` before every tick. */
  const firstBuilt = ({ w, ai }: ReturnType<typeof scene>, seconds: number, each = () => {}): [string, number] | undefined => {
    for (let t = 0; t < ticks(seconds); t++) {
      each();
      const out = ai.think();
      for (const c of out) if (c.kind === 'build' && (DEFS[c.type] as BuildingDef).cost.minerals > 0) return [`${c.type} ${c.tx},${c.ty}`, t];
      w.step(out);
    }
    return undefined;
  };

  for (const bank of [820, 1100]) {
    it(`from ${bank} minerals, nothing else is ordered before it`, () => {
      expect(firstBuilt(scene(bank), 60)?.[0]).toBe('obelisque 16,49');
    });
  }

  it('its site never seen, its price is kept 45 s, then the other buildings go on', () => {
    const s = scene(1050);
    const { vision, players } = s.w;
    const visible = vision[0].visible.bind(vision[0]);
    vision[0].visible = (x, y) => !(x >= 16 && x < 20 && y >= 49 && y < 53) && visible(x, y);
    // The bank to and fro round the price, as the units take it.
    const built = firstBuilt(s, 60, () => (players[0].minerals = s.w.tick % 40 < 20 ? 1050 : 960));
    expect(built?.[0]).toMatch(/^(portail|recepteur) /);
    expect(built![1]).toBeGreaterThanOrEqual(ticks(45));
  });
});
