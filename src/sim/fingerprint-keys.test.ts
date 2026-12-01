import { describe, expect, it, vi } from 'vitest';
import { createMatch } from './setup';
import type { World } from './world';

/** A fingerprint that has seen nothing yet: its own copy of the module, so its own cache of sorted keys. */
async function cold(): Promise<(w: World) => number> {
  vi.resetModules();
  return (await import('./fingerprint')).fingerprint;
}
/** A match whose first player's research table is `table` (any keys: the fingerprint walks it as it is). */
const withTable = (table: Record<string, number>): World => {
  const w = createMatch(['humains', 'z']);
  w.players[0].upgrades = table;
  return w;
};

// Audit 2026-11-29, n° 7 (Codex): the sorted keys are kept by the keys' JSON. Joined with commas, ['a,b', 'c'] and
// ['a', 'b,c'] were one shape: the first seen gave the other its keys, and the print depended on what came before.
describe('the fingerprint’s cache of sorted keys', () => {
  const A = () => withTable({ 'a,b': 1, c: 1 });
  const B = () => withTable({ a: 1, 'b,c': 1 });

  it('tells apart two sets of keys a comma join confuses', async () => {
    expect(Object.keys(A().players[0].upgrades).join()).toBe(Object.keys(B().players[0].upgrades).join());
    const fp = await cold();
    expect(fp(A())).not.toBe(fp(B()));
  });

  it('gives each the same print whichever was seen first', async () => {
    const aFirst = await cold();
    const [a1, b1] = [aFirst(A()), aFirst(B())];
    const bFirst = await cold();
    const [b2, a2] = [bFirst(B()), bFirst(A())];
    expect([a1, b1]).toEqual([a2, b2]);
    // And as a print that never saw the other.
    expect((await cold())(B())).toBe(b1);
    expect((await cold())(A())).toBe(a1);
  });

  it('does not depend on the order the keys were set in, numbers among them sorted as text', async () => {
    const fp = await cold();
    const one = fp(withTable({ b: 2, a: 1, 10: 3, 2: 4 }));
    expect(fp(withTable({ 2: 4, a: 1, 10: 3, b: 2 }))).toBe(one);
    expect(fp(withTable({ a: 1, b: 2, 10: 3, 2: 5 }))).not.toBe(one);
    expect(fp(withTable({ a: 2, b: 1, 10: 3, 2: 4 }))).not.toBe(one);
  });

  it('sees a key added, then taken away, on the same object', async () => {
    const fp = await cold();
    const w = withTable({ a: 1 });
    const before = fp(w);
    w.players[0].upgrades.b = 0;
    const added = fp(w);
    expect(added).not.toBe(before);
    // Present and undefined is not absent: the key counts.
    (w.players[0].upgrades as Record<string, number | undefined>).b = undefined;
    expect(fp(w)).not.toBe(before);
    delete w.players[0].upgrades.b;
    expect(fp(w)).toBe(before);
  });

  it('stays right once more shapes went by than it keeps', async () => {
    const fp = await cold();
    const w = A();
    const before = fp(w);
    // Far more than the cache holds, each of them one a join would mistake for another.
    const other = B();
    for (let i = 0; i < 1500; i++) {
      other.players[0].upgrades = i % 2 ? { [`k${i},x`]: 1, y: 1 } : { [`k${i + 1}`]: 1, 'x,y': 1 };
      fp(other);
    }
    expect(fp(w)).toBe(before);
    expect(fp(B())).toBe((await cold())(B()));
  });
});
