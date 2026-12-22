import { describe, expect, it } from 'vitest';
import { leastBusy, queuedText } from './mobile';

describe('least busy producer', () => {
  const p = (id: number, queue: string[], trainLeft = 0) => ({ id, queue, trainLeft });
  it('shortest queue, then the one finishing first, then the lowest id', () => {
    expect(leastBusy([p(1, ['a', 'a']), p(2, ['a']), p(3, ['a'])])!.id).toBe(2);
    expect(leastBusy([p(1, ['a'], 50), p(2, ['a'], 10)])!.id).toBe(2);
    expect(leastBusy([p(4, []), p(3, [])])!.id).toBe(3);
  });
  it('skips the full and those that cannot', () => {
    expect(leastBusy([p(1, Array(5).fill('a')), p(2, Array(4).fill('a'))])!.id).toBe(2);
    expect(leastBusy([p(1, []), p(2, ['a'])], (e) => e.id === 1)!.id).toBe(2);
    expect(leastBusy([p(1, Array(5).fill('a'))])).toBeUndefined();
  });
  it('says which one took it', () => {
    const es = [p(9, []), p(3, ['a'])];
    expect(queuedText('Légionnaire', 'Caserne', es, es[0])).toBe('Légionnaire mis en file : Caserne 2 (le moins occupé)');
    expect(queuedText('Légionnaire', 'Caserne', [es[0]], es[0])).toBe('Légionnaire mis en file : Caserne');
  });
});
