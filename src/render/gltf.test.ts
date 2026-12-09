import { expect, it } from 'vitest';
import { fit } from './gltf';

it('a model\'s picture is brought within the phone\'s size, its shape kept, and never made bigger', () => {
  expect(fit(4096, 4352, 1024)).toEqual([964, 1024]); // Thor's
  expect(fit(2048, 1024, 1024)).toEqual([1024, 512]);
  expect(fit(512, 512, 1024)).toEqual([512, 512]);
  expect(fit(4096, 1, 1024)).toEqual([1024, 1]);
});
