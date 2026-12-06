import { describe, expect, it } from 'vitest';
import type { Entity, World } from '../sim/world';
import { FP } from '../sim/fixed';
import { destinations, orderKind } from './ordermarks';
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

describe('where the picked units are going (05/12)', () => {
  it('is one mark for a group sent to one point', () => expect(destinations([[10, 10], [11, 10], [10, 11.5]])).toEqual([[31 / 3, 31.5 / 3]]));
  it('is one mark per group sent apart', () => expect(destinations([[10, 10], [30, 10], [10.5, 10]])).toEqual([[10.25, 10], [30, 10]]));
  it('is none when no one goes anywhere', () => expect(destinations([])).toEqual([]));
});
