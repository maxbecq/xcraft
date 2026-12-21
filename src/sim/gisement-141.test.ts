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

  it('a field mined by another player\'s worker: ours goes to a free one, not waiting there', () => {
    const w = createMatch(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && Math.hypot(e.x - home.x, e.y - home.y) < 12 * FP);
    const f = fields.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
    const theirs = w.spawn('serf', 1, f.x, f.y + FP);
    const ours = w.spawn('serf', 0, f.x, f.y - FP);
    for (const s of [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf' && e !== ours)) w.remove(s);
    w.step([{ player: 1, kind: 'smart', ids: [theirs.id], x: f.x, y: f.y, target: f.id }]);
    for (let i = 0; i < ticks(1); i++) w.step([]);
    expect(f.miner).toBe(theirs.id);
    w.step([{ player: 0, kind: 'smart', ids: [ours.id], x: f.x, y: f.y, target: f.id }]);
    for (let i = 0; i < ticks(3); i++) w.step([]);
    expect(ours.order).toMatchObject({ kind: 'gather' });
    expect(ours.order?.kind === 'gather' && ours.order.target).not.toBe(f.id);
  });

  it('every field mined by another player\'s workers: ours waits at its own, not back and forth', () => {
    const w = createMatch(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && Math.hypot(e.x - home.x, e.y - home.y) < 12 * FP);
    for (const s of [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf')) w.remove(s);
    // Two of theirs a field.
    const theirs = fields.flatMap((f) => [0, 1].map(() => ({ s: w.spawn('serf', 1, f.x, f.y + FP), f })));
    w.step(theirs.map(({ s, f }) => ({ player: 1, kind: 'smart' as const, ids: [s.id], x: f.x, y: f.y, target: f.id })));
    for (let i = 0; i < ticks(2); i++) w.step([]);
    const f = fields[0];
    const ours = w.spawn('serf', 0, f.x, f.y - FP);
    w.step([{ player: 0, kind: 'smart', ids: [ours.id], x: f.x, y: f.y, target: f.id }]);
    let switches = 0;
    let last = f.id;
    for (let i = 0; i < ticks(20); i++) {
      w.step([]);
      const t = ours.order?.kind === 'gather' ? ours.order.target : last;
      if (t !== last) switches++;
      last = t;
    }
    expect(switches).toBeLessThanOrEqual(2);
  });

  it('a worker that waited at a field run dry, sent to a busy one, looks again for a free one there', () => {
    const w = createMatch(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    for (const s of [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf')) w.remove(s);
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && Math.hypot(e.x - home.x, e.y - home.y) < 12 * FP);
    const f = fields[0];
    const waiter = w.spawn('serf', 0, f.x, f.y - FP);
    // Every field but its own and the farthest one mined by one of ours.
    const byDist = fields.filter((x) => x !== f).sort((a, b) => Math.hypot(a.x - waiter.x, a.y - waiter.y) - Math.hypot(b.x - waiter.x, b.y - waiter.y) || a.id - b.id);
    const free = byDist[byDist.length - 1];
    const busy = byDist.slice(0, -1);
    const miners = busy.map((x) => w.spawn('serf', 0, x.x, x.y + FP));
    w.step(miners.map((m, i) => ({ player: 0, kind: 'smart' as const, ids: [m.id], x: busy[i].x, y: busy[i].y, target: busy[i].id })));
    for (let i = 0; i < ticks(1); i++) w.step([]);
    expect(busy.every((x) => x.miner)).toBe(true);
    // One waiting at the first field; then it runs dry.
    waiter.order = { kind: 'gather', target: f.id, phase: 'go', timer: 0, waits: true };
    f.amount = 0;
    for (let i = 0; i < ticks(6); i++) w.step([]);
    // Not queued behind ours at a busy field: on to the free one.
    expect(waiter.order).toMatchObject({ kind: 'gather', target: free.id });
  });

  it('a worker that waited, finding no way to its field, looks again at the free one it goes to once that is taken', () => {
    const w = createMatch(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    for (const s of [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'serf')) w.remove(s);
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && Math.hypot(e.x - home.x, e.y - home.y) < 12 * FP);
    const waiter = w.spawn('serf', 0, home.x, home.y + 3 * FP);
    const byDist = fields.slice().sort((a, b) => Math.hypot(a.x - waiter.x, a.y - waiter.y) - Math.hypot(b.x - waiter.x, b.y - waiter.y) || a.id - b.id);
    // Its field the farthest, given up (no way in); the free one it then goes to, the nearest, taken by one of ours.
    const [taken, far] = [byDist[0], byDist[byDist.length - 1]];
    waiter.order = { kind: 'gather', target: far.id, phase: 'go', timer: 0, waits: true };
    waiter.stuck = 3;
    const miner = w.spawn('serf', 0, taken.x, taken.y + FP);
    w.step([{ player: 0, kind: 'smart', ids: [miner.id], x: taken.x, y: taken.y, target: taken.id }]);
    expect(waiter.order).toMatchObject({ kind: 'gather', target: taken.id });
    for (let i = 0; i < ticks(6); i++) w.step([]);
    // Not queued behind ours: on to another free field.
    expect(waiter.order?.kind === 'gather' && waiter.order.target).not.toBe(taken.id);
  });
});
