import { expect, it } from 'vitest';
import { rampFloorOf } from './rampfloor';

it('gives a ramp floor to four planets alone, its picture there when it has one', () => {
  const pictures = Object.keys(import.meta.glob('/public/textures/rampe-*.webp'));
  for (const id of ['desert', 'violet', 'ville', 'villenuit', 'sanctuaire', 'bains', 'asteroides']) expect(rampFloorOf(id)).toBeUndefined();
  for (const id of ['lune', 'glace', 'volcan', 'alien']) expect(pictures.includes(`/public/textures/rampe-${id}.webp`)).toBe(!!rampFloorOf(id)!.size);
});
