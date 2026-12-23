import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createMatch } from '../sim/setup';
import { Effects } from './effects';

it('a Lance-flammes’ jet keeps its reach as its foe runs off: it follows it, never stretched up to it (the user 23/12)', () => {
  const flameEnd = (Effects.prototype as unknown as { flameEnd(nozzle: Vector3, aim: Vector3, reach: number): Vector3 }).flameEnd;
  const { map } = createMatch(['z', 'humains']);
  const nozzle = new Vector3(40, 20, 40); // high up: the ground does not cut it short
  for (const far of [1, 2.5, 9, 30]) {
    const end = flameEnd.call({ map }, nozzle, new Vector3(40 + far, 20, 40), 2.5);
    expect(end.x - nozzle.x).toBeCloseTo(2.5);
    expect(end.z).toBeCloseTo(nozzle.z);
  }
});
