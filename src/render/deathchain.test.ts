import { describe, expect, it } from 'vitest';
import { deathChain } from './effects';
import type { Shot } from '../sim/world';

describe('the Rayon de mort chain', () => {
  it('follows hops from Hadès victim to victim, not another typeless shot', () => {
    const hop1: Shot = { x1: 0, y1: 0, x2: 10, y2: 0, kind: 'ranged' };
    const hop2: Shot = { x1: 10, y1: 0, x2: 20, y2: 5, kind: 'ranged' };
    const other: Shot = { x1: 50, y1: 50, x2: 60, y2: 60, kind: 'ranged' };
    const typed: Shot = { x1: 0, y1: 0, x2: 1, y2: 1, kind: 'ranged', type: 'archer' };
    const chain = deathChain([{ kind: 'rayonmort', x: 0, y: 0 }], [typed, hop1, other, hop2]);
    expect([...chain]).toEqual([hop1, hop2]);
    expect(deathChain([{ kind: 'foudre', x: 0, y: 0 }], [hop1]).size).toBe(0);
  });
});
