import { describe, expect, it } from 'vitest';
import { nearestStop } from './hud-orders';

describe('Shift-click on overlapping waypoints (Codex 29/11)', () => {
  it('takes the later one, drawn on top: a move and an attack at one spot, twin trips', () => {
    const at = (x: number) => ({ x, z: 10 });
    expect(nearestStop([at(5), at(20), at(30), at(20), null], 20, 10)).toBe(3);
    expect(nearestStop([at(5), at(5)], 5, 10)).toBe(1);
    expect(nearestStop([at(5), at(20)], 21, 10)).toBe(1);
    expect(nearestStop([at(5)], 50, 10)).toBe(-1);
  });
});
