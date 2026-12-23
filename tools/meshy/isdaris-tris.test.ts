// Triangle caps of the Isdaris unit models the game loads (backlog 399), after SC2's: units 2 476 on average, 8 000 at
// most. Brought down with tools/meshy/decimate.mjs, hands and faces kept (tools/meshy/protect.json).
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS tool
import { tris } from './tris.mjs';

const CAPS: Record<string, number> = {
  assassin: 6000,
  behemoth: 3800,
  chimere: 3800,
  voyageur: 3500,
  transporteur: 3000,
  dragon: 3000,
  baliste: 2800,
  archer: 2200,
  espion: 1800,
  creature: 1700,
};

describe('Isdaris units within their triangle caps', () => {
  for (const [file, cap] of Object.entries(CAPS))
    it(file, async () => {
      const { tris: n } = await tris(`public/models/${file}-meshy.glb`);
      expect(n).toBeLessThanOrEqual(cap);
    });
});
