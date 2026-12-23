import { ConstantColorFactor, CustomBlending, MeshPhysicalMaterial } from 'three';
import { expect, it } from 'vitest';
import { clearStone } from './models';

it('a see-through crystal asks for no transmission pass: it lets what is behind through as it is blended (trial B, the user 23/12)', () => {
  const m = new MeshPhysicalMaterial({ color: 0x80d0ff, transmission: 0.75 });
  clearStone(m);
  expect([m.transmission, m.transparent, m.depthWrite]).toEqual([0, true, true]);
  expect([m.blending, m.blendDst]).toEqual([CustomBlending, ConstantColorFactor]);
  expect(m.blendColor.b).toBeGreaterThan(m.color.b); // more of the ground behind than of the stone's own light
  const shader = { fragmentShader: '#include <opaque_fragment>' };
  m.onBeforeCompile(shader as never, undefined as never);
  expect(shader.fragmentShader).toContain('rim');
});
