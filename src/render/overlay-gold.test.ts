import { describe, expect, it } from 'vitest';
import { goldFrame } from './overlay';

describe('goldFrame', () => {
  it('draws 2 px of gold inside the stack outline, its glint on the top edge', () => {
    const calls: [string, number[]][] = [];
    const ctx = {
      createLinearGradient: () => ({ addColorStop() {} }),
      strokeRect: (...a: number[]) => calls.push(['stroke', a]),
      fillRect: (...a: number[]) => calls.push(['fill', a]),
    } as unknown as CanvasRenderingContext2D;
    goldFrame(ctx, 10, 20, 40, 12);
    expect(ctx.lineWidth).toBe(2);
    expect(calls).toEqual([
      ['stroke', [11, 21, 38, 10]],
      ['fill', [12, 20, 20, 1]],
    ]);
  });
});
