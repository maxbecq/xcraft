import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch } from './setup';

describe('expiring fuses', () => {
  it('detonates both Réservoirs whose fuses expire together in either creation order and orientation', () => {
    for (const turn of [false, true]) {
      for (const reverse of [false, true]) {
        const w = createMatch(['humains', 'humains']);
        const offsets = reverse ? [1, -1] : [-1, 1];
        const cuves = offsets.map((dx) => {
          const x = (30.5 + dx) * FP;
          const y = 40.5 * FP;
          const cuve = w.spawn('cuve', dx < 0 ? 0 : 1, turn ? w.map.width * FP - x : x, turn ? w.map.height * FP - y : y);
          cuve.hp = cuve.fuse = 1;
          return cuve;
        });
        w.step([]);
        expect(w.casts.filter((c) => c.kind === 'explosioncuve').map(({ x, y }) => [x, y])).toEqual(cuves.map(({ x, y }) => [x, y]));
      }
    }
  });

  it.each([false, true])('holds a Réservoir fuse in a transport (shot down: %s)', (shotDown) => {
    const w = createMatch(['humains', 'humains']);
    const carrier = w.spawn('dirigeable', 0, 30.5 * FP, 40.5 * FP);
    const cuve = w.spawn('cuve', 0, carrier.x, carrier.y);
    const target = w.spawn('auxiliaire', 1, cuve.x + 2 * FP, cuve.y);
    target.held = ticks(10);
    cuve.fuse = 2;
    w.step([{ player: 0, kind: 'smart', ids: [cuve.id], x: carrier.x, y: carrier.y, target: carrier.id }]);
    expect(cuve.inside).toBe(carrier.id);
    cuve.fuse = 1;
    if (shotDown) {
      carrier.hp = 1;
      w.zeus.push({ owner: 1, x: carrier.x, y: carrier.y, r: FP, at: w.tick, damage: 50, building: 50 });
    }

    w.step([]);
    expect(w.casts.some((c) => c.kind === 'explosioncuve')).toBe(false);
    expect(target.hp).toBe(target.maxHp);
    if (shotDown) {
      expect(w.entities.has(cuve.id)).toBe(false);
    } else {
      expect(cuve.fuse).toBe(1);
      w.step([{ player: 0, kind: 'unload', ids: [carrier.id] }]);
      expect(w.casts.some((c) => c.kind === 'explosioncuve')).toBe(true);
      expect(target.hp).toBeLessThan(target.maxHp);
    }
  });

  it.each(['outside', 'embarked', 'shot'] as const)('expires an alchemical mine (%s)', (state) => {
    const w = createMatch(['humains', 'humains']);
    const mine = w.spawn('minealchimique', 0, 30.5 * FP, 40.5 * FP);
    if (state === 'embarked') {
      const carrier = w.spawn('dirigeable', 0, mine.x, mine.y);
      w.step([{ player: 0, kind: 'smart', ids: [mine.id], x: carrier.x, y: carrier.y, target: carrier.id }]);
      expect(mine.inside).toBe(carrier.id);
    }
    const target = w.spawn('auxiliaire', 1, mine.x + FP, mine.y);
    target.held = ticks(10);
    mine.ttl = 1;
    if (state === 'shot') {
      w.strikes.push({ owner: 1, x: mine.x - 1.5 * FP, y: mine.y, left: 1 });
    }

    w.step([]);
    expect(w.entities.has(mine.id)).toBe(false);
    expect(w.casts.some((c) => c.kind === 'minechimique')).toBe(state === 'outside');
    expect(target.hp < target.maxHp).toBe(state === 'outside');
  });
});
