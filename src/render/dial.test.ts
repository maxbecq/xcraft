import { describe, expect, it } from 'vitest';
import { DEFS } from '../data';
import { FP } from '../sim/fixed';
import { dialRadius, ringRadius, TICK_GAP, TICK_IN } from './units';

describe('the selection dial', () => {
  // Its ticks straddled the widened Conseil's ring (the user's report of 2026-11-28): they start just outside the
  // ring drawn, whatever its size or override.
  const of = (type: string) => ringRadius({ type, radius: Math.round(((DEFS[type] as { radius?: number }).radius ?? (DEFS[type] as { size: number }).size / 2) * FP), def: DEFS[type] });
  it.each(['conseil', 'grandconseil', 'obelisque', 'caserne', 'serf'])('sits on the ring of %s', (type) => {
    const r = of(type);
    expect(dialRadius(r) * TICK_IN).toBeCloseTo(r + TICK_GAP, 6);
  });
});
