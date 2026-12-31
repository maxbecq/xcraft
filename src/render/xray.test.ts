import { expect, it } from 'vitest';
import { veils } from './xray';

it('a Grand Nid hides what stands behind it as the camera looks, not what is before it, beside it or far off', () => {
  const nest = { x: 10.5, z: 10.5 }; // its first tile (9, 9)
  for (const [x, z] of [[9.5, 8.5], [8.5, 9.5], [8.5, 8.5], [11.5, 8.5]]) expect(veils(nest, { x, z })).toBe(true);
  for (const [x, z] of [[12.5, 10.5], [10.5, 12.5], [13.5, 8.5], [14.5, 6.5], [5.5, 5.5]]) expect(veils(nest, { x, z })).toBe(false);
});
