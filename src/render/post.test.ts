import { ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import './post';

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
