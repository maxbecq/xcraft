import { describe, expect, it } from 'vitest';
import { riseTilt, takeFallen, type Fallen } from './units';

// Backlog 417 (capture of 22/12): two living Sphinx lay on their flank beside Seth. Any unit new near a Résurrection was
// drawn getting up off its side, a Sphinx just trained there too; and one hidden while getting up stayed down.
describe('a unit raised by the Résurrection', () => {
  const fell = (over: Partial<Fallen> = {}): Fallen => ({ type: 'sphinx', owner: 0, x: 10, z: 10, at: 1000, ...over });

  it('gets up only where one of its kind and side fell', () => {
    expect(takeFallen([], 'sphinx', 0, 10, 10, 2000)).toBeUndefined();
    expect(takeFallen([fell({ owner: 1 })], 'sphinx', 0, 10, 10, 2000)).toBeUndefined();
    expect(takeFallen([fell({ type: 'pretresse' })], 'sphinx', 0, 10, 10, 2000)).toBeUndefined();
    expect(takeFallen([fell({ x: 14 })], 'sphinx', 0, 10, 10, 2000)).toBeUndefined();
    expect(takeFallen([fell({ at: 0 })], 'sphinx', 0, 10, 10, 61_000)).toBeUndefined();
    const list = [fell(), fell({ x: 10.5 })];
    expect(takeFallen(list, 'sphinx', 0, 10.4, 10, 2000)).toEqual(fell());
    // Each body raises one unit: two raised there take both, a third finds none.
    expect(takeFallen(list, 'sphinx', 0, 10.4, 10, 2000)).toBeDefined();
    expect(takeFallen(list, 'sphinx', 0, 10.4, 10, 2000)).toBeUndefined();
  });

  it('is up within 1.2 s, however long it was not drawn', () => {
    const rise = { at: 1000, side: 1 };
    const down = riseTilt(rise, 1000);
    expect(down.roll).toBeCloseTo((Math.PI / 2) * 0.85);
    expect(down.done).toBe(false);
    expect(riseTilt(rise, 1600).roll).toBeGreaterThan(0);
    // Hidden from 1.1 s to 30 s: the first frame drawn again shows it standing.
    const up = riseTilt(rise, 30_000);
    expect(up.roll).toBe(0);
    expect(up.drop).toBeCloseTo(0);
    expect(up.done).toBe(true);
    expect(riseTilt(rise, 2200).done).toBe(true);
  });
});
