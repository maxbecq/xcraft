import { expect, it } from 'vitest';
import { upright } from './portrait';

it("turns the graphics chip's pixels the right way up, their colours as before they were dimmed by their transparency", () => {
  // 1 wide, 3 high, bottom row first: solid, half seen, nothing.
  const from = new Uint8Array([10, 20, 30, 255, 64, 32, 0, 128, 0, 0, 0, 0]);
  const to = new Uint8ClampedArray(12);
  upright(from, to, 1, 3);
  expect([...to]).toEqual([0, 0, 0, 0, 128, 64, 0, 128, 10, 20, 30, 255]);
});
