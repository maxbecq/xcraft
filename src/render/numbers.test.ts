import { expect, it } from 'vitest';
import { floats, shorts } from './numbers';

it('keeps its numbers as it grows, in the form of a typed list', () => {
  const [f, s] = [floats(), shorts()];
  const plain: number[] = [];
  for (let i = 0; i < 9001; i++) { f.push(i / 3, -i, 0); s.push(i % 65536); plain.push(i / 3, -i, 0); }
  expect(f.length).toBe(plain.length);
  expect(f.taken()).toEqual(new Float32Array(plain));
  expect(s.taken()).toEqual(Uint16Array.from({ length: 9001 }, (_, i) => i));
});
