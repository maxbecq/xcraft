import { afterEach, describe, expect, it, vi } from 'vitest';
import { FP } from './fixed';

// Backlog 692: nobody through the Réserve psy's drawn base. Its trial footprints, behind xcraft.essai.reserve.
const load = async (key: string | null, search = '') => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'xcraft.essai.reserve' ? key : null) });
  vi.stubGlobal('location', { search });
  const [{ DEFS }, { createMatch }, { REPLAY_RULES }] = [await import('../data'), await import('./setup'), await import('../game/replay')];
  return { DEFS, createMatch, REPLAY_RULES, size: (DEFS.reservepsy as unknown as { size: number }).size };
};
type Loaded = Awaited<ReturnType<typeof load>>;
/** How far into the drawn base (2.7 tiles across) the bodies of eight `type` sent past the Réserve come at worst. */
const bite = ({ createMatch, DEFS }: Loaded, type: string) => {
  let worst = 0;
  for (const [from, to] of [[[24, 38], [38, 24]], [[38, 24], [24, 38]], [[24, 31], [38, 31]], [[31, 38], [31, 24]]]) {
    const w = createMatch(['isdaris', 'humains']);
    for (const e of [...w.entities.values()]) w.remove(e);
    w.grid.blocked.fill(0);
    const r = w.site('reservepsy', 0, 30, 30);
    r.buildLeft = 0;
    const units = Array.from({ length: 8 }, (_, i) => w.spawn(type, 0, (from[0] + (i % 4) * 0.8) * FP, (from[1] + (i >> 2) * 0.8) * FP));
    w.step([{ player: 0, kind: 'move', ids: units.map((u) => u.id), x: to[0] * FP, y: to[1] * FP }]);
    for (let t = 0; t < 400; t++) {
      w.step([]);
      for (const u of units) {
        const [dx, dy] = [Math.abs(u.x - r.x) / FP - 1.35, Math.abs(u.y - r.y) / FP - 1.35];
        const off = dx > 0 || dy > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) : Math.max(dx, dy);
        worst = Math.max(worst, (DEFS[type] as { radius: number }).radius - off);
      }
    }
  }
  return worst;
};
afterEach(() => vi.unstubAllGlobals());

describe("the Réserve psy's footprint", () => {
  it('2 by 2 tiles by default, on any other value, and in a network game whatever the key', async () => {
    for (const l of [await load(null), await load('1'), await load('4', '?net=host&room=ABCD')]) {
      expect(l.size).toBe(2);
      expect(l.REPLAY_RULES).toBe(66);
    }
  });

  it('3 by 3 or 4 by 4 with the trial key, their replays apart', async () => {
    for (const n of [3, 4]) {
      const l = await load(String(n));
      expect(l.size).toBe(n);
      expect(l.REPLAY_RULES).toBe(66 + 1000 * n);
    }
  });

  it('nobody in its drawn base at 4 by 4; less deep at 3 by 3 than at 2 by 2', async () => {
    const [two, three, four] = [await load(null), await load('3'), await load('4')];
    for (const type of ['archer', 'discobole', 'baliste']) {
      const [a, b, c] = [bite(two, type), bite(three, type), bite(four, type)];
      expect(b, type).toBeLessThan(a);
      expect(c, type).toBeLessThanOrEqual(0);
    }
  });
});
