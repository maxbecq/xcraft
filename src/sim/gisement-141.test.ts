import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

// Backlog 141, Adrien 20/12 (Q29 B): the worker too many waits at its field, as in SC2; past one a field, the extra ones
// spread over the fields fewer are bound for instead of all waiting on the one they were sent to.
describe('workers on the fields (backlog 141, Q29 B)', () => {
  it('twenty Serfs sent to one field of ten: two a field, none left over on the first', () => {
    const w = createMatch(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    for (let i = 0; i < 14; i++) w.spawn('serf', 0, home.x, home.y + 3 * FP);
    const serfs = [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf');
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && Math.hypot(e.x - home.x, e.y - home.y) < 12 * FP);
    expect([serfs.length, fields.length]).toEqual([20, 10]);
    const f = fields.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
    w.step([{ player: 0, kind: 'smart', ids: serfs.map((s) => s.id), x: f.x, y: f.y, target: f.id }]);
    for (let i = 0; i < ticks(90); i++) w.step([]);
    const bound = new Map<number, number>();
    for (const s of serfs) if (s.order?.kind === 'gather') bound.set(s.order.target, (bound.get(s.order.target) ?? 0) + 1);
    expect([...bound.values()].sort()).toEqual(Array(10).fill(2));
  });
});
