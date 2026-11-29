import { describe, expect, it } from 'vitest';
import type { Entity, World } from '../sim/world';
import { FP } from '../sim/fixed';
import { orderKind } from './ordermarks';
import { rallyEnd } from './overlay';

describe('the rally line', () => {
  const foe = { id: 9, x: 30 * FP, y: 40 * FP } as Entity;
  const barracks = { rally: { x: 10 * FP, y: 12 * FP }, rallyTarget: 9 } as unknown as Entity;
  const world = { entities: new Map([[9, foe]]) } as unknown as World;
  it('follows its target while seen', () => expect(rallyEnd(barracks, world, () => true)).toEqual([30, 40]));
  it('stays on its point when the target is under the fog', () => expect(rallyEnd(barracks, world, () => false)).toEqual([10, 12]));
});

describe('the mark an order leaves', () => {
  it('is an attack for an attack-move onto a field', () => expect(orderKind(false, true, true)).toBe('attack'));
  it('is a gathering onto a field otherwise', () => expect(orderKind(false, false, true)).toBe('gather'));
  it('keeps the rally its own', () => expect(orderKind(true, true, true)).toBe('rally'));
});
