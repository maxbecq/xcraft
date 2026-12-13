import { describe, expect, it } from 'vitest';
import { FP, ticks } from './fixed';
import { createMatch, startSite } from './setup';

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

describe('simultaneous blasts', () => {
  it.each(['minealchimique', 'cuve'])('detonates a mine and a %s due together in both creation orders', (other) => {
    for (const turn of [false, true]) {
      for (const reverse of [false, true]) {
        const w = createMatch(['humains', 'humains']);
        const charges = ['minealchimique', other].map((type, owner) => ({ type, owner }));
        if (reverse) charges.reverse();
        for (const { type, owner } of charges) {
          const x = (30.5 + owner) * FP;
          const y = 40.5 * FP;
          const charge = w.spawn(type, owner, turn ? w.map.width * FP - x : x, turn ? w.map.height * FP - y : y);
          charge.hp = 1;
          if (type === 'cuve') charge.fuse = 1;
          else charge.ttl = 1;
        }
        w.step([]);
        expect(w.casts.filter((c) => c.kind === 'minechimique' || c.kind === 'explosioncuve')).toHaveLength(2);
      }
    }
  });

  it('keeps the protection of a Drone hit by both blasts for the entire batch', () => {
    for (const turn of [false, true]) {
      for (const reverse of [false, true]) {
        const w = createMatch(['humains', 'isdaris']);
        const x = (offset: number) => turn ? (w.map.width - 30.5 - offset) * FP : (30.5 + offset) * FP;
        const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
        for (const dx of reverse ? [4, -4] : [-4, 4]) w.spawn('cuve', 0, x(dx), y).fuse = 1;
        const guard = w.spawn('droneprotecteur', 1, x(1.5), y);
        const disc = w.spawn('discobole', 1, x(5), y);
        disc.shield = 155;
        disc.held = 10;
        w.step([]);
        expect(w.entities.has(guard.id)).toBe(false);
        expect(w.entities.has(disc.id)).toBe(true);
        expect([disc.hp, disc.shield]).toEqual([1, 0]);
      }
    }
  });

  it('credits equal opposing blasts consistently when the positions and sides are turned', () => {
    const results: boolean[] = [];
    for (const turn of [false, true]) {
      const w = createMatch(['humains', 'humains', 'humains', 'humains', 'humains', 'humains'], undefined, 'trois-contre-trois');
      const homes = w.players.map((_, owner) => startSite(w, owner)!);
      const first = homes.findIndex(([x, y]) => x !== y);
      const home = homes[first];
      const hx = home[0] + 2 - w.map.width / 2;
      const hy = home[1] + 2 - w.map.height / 2;
      const owner = turn ? homes.findIndex(([x, y]) => x + home[0] + 4 === w.map.width && y + home[1] + 4 === w.map.height) : first;
      expect(owner).toBeGreaterThanOrEqual(0);
      const x = (turn ? w.map.width - 30.5 : 30.5) * FP;
      const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
      const victim = w.spawn('auxiliaire', owner, x, y);
      const sign = turn ? -1 : 1;
      w.spawn('cuve', owner, x - sign * hy * 16, y + sign * hx * 16).fuse = 1;
      w.spawn('cuve', (owner + 1) % w.players.length, x + sign * hy * 16, y - sign * hx * 16).fuse = 1;

      w.step([]);
      expect(w.entities.has(victim.id)).toBe(false);
      results.push(victim.lastHitBy === owner);
    }
    expect(results[0]).toBe(results[1]);
  });

  it('shares one shield and one reflection budget across simultaneous mine hits', () => {
    for (const reverse of [false, true]) {
      const w = createMatch(['humains', 'isdaris']);
      const disc = w.spawn('discobole', 1, 30.5 * FP, 40.5 * FP);
      disc.shield = 50;
      disc.reflect = disc.held = ticks(10);
      disc.reflectLeft = 60;
      for (const dx of reverse ? [1, -1] : [-1, 1]) w.spawn('minealchimique', 0, disc.x + dx * FP, disc.y).ttl = 1;

      w.step([]);
      expect(w.casts.filter((c) => c.kind === 'minechimique')).toHaveLength(2);
      expect([disc.hp, disc.shield]).toEqual([150, 0]);
      expect([disc.reflect, disc.reflectLeft]).toEqual([0, 0]);
    }
  });
});
