import { ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import { shareScratch } from './post';

test('the first hand-written shader freed of each pair of sources is kept, the next ones are freed', () => {
  const make = () => new ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(0.0); } // post.test', fragmentShader: 'void main() {}' });
  const freed: ShaderMaterial[] = [];
  const [a, b] = [make(), make()];
  for (const m of [a, b]) m.addEventListener('dispose', () => freed.push(m));
  a.dispose();
  a.dispose();
  expect(freed).toEqual([]);
  b.dispose();
  expect(freed).toEqual([b]);
});

test("the smoothing works in the occlusion's two work pictures", () => {
  const ao = { gtaoRenderTarget: { texture: 'a' }, pdRenderTarget: { texture: 'b' } };
  const smaa = { _edgesRT: {}, _weightsRT: {}, _uniformsWeights: { tDiffuse: { value: null } }, _uniformsBlend: { tDiffuse: { value: null } } };
  shareScratch(ao as never, smaa as never);
  expect([smaa._edgesRT, smaa._weightsRT]).toEqual([ao.gtaoRenderTarget, ao.pdRenderTarget]);
  expect([smaa._uniformsWeights.tDiffuse.value, smaa._uniformsBlend.tDiffuse.value]).toEqual(['a', 'b']);
});
