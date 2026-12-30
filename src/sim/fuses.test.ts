import { describe, expect, it } from 'vitest';
import { TIED_HOSTILE_HIT, type FuseImpact } from './combat';
import { FP, ticks, toFp } from './fixed';
import { createMatch, startSite } from './setup';
import type { Command } from './world';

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

  it('cancels a Réservoir fuse at boarding, to light again once out (Q15 D)', () => {
    const w = createMatch(['humains', 'humains']);
    const carrier = w.spawn('dirigeable', 0, 30.5 * FP, 40.5 * FP);
    const cuve = w.spawn('cuve', 0, carrier.x, carrier.y);
    const light: Command = { player: 0, kind: 'ability', ids: [cuve.id], name: 'explosioncuve' };
    w.step([light]);
    expect(cuve.fuse).toBeGreaterThan(0);
    w.step([{ player: 0, kind: 'smart', ids: [cuve.id], x: carrier.x, y: carrier.y, target: carrier.id }]);
    expect(cuve.inside).toBe(carrier.id);
    expect(cuve.fuse).toBe(0);

    // Not lit from the hold either, and out again nothing burns until the order is given anew.
    w.step([light]);
    expect(cuve.fuse).toBe(0);
    w.step([{ player: 0, kind: 'unload', ids: [carrier.id] }]);
    expect(cuve.inside).toBeFalsy();
    for (let i = 0; i < ticks(5); i++) w.step([]);
    expect(cuve.fuse).toBe(0);
    expect(w.entities.has(cuve.id)).toBe(true);

    w.step([light]);
    let blast = false;
    for (let i = 0; i < ticks(5) && !blast; i++) {
      w.step([]);
      blast = w.casts.some((c) => c.kind === 'explosioncuve');
    }
    expect(blast).toBe(true);
  });

  it('loses a Réservoir aboard a transport shot down, lit or not, without a blast (point 363)', () => {
    for (const lit of [false, true]) {
      const w = createMatch(['humains', 'humains']);
      const carrier = w.spawn('dirigeable', 0, 30.5 * FP, 40.5 * FP);
      const cuve = w.spawn('cuve', 0, carrier.x, carrier.y);
      const foe = w.spawn('auxiliaire', 1, carrier.x + FP, carrier.y);
      foe.held = ticks(10);
      if (lit) w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'explosioncuve' }]);
      w.step([{ player: 0, kind: 'smart', ids: [cuve.id], x: carrier.x, y: carrier.y, target: carrier.id }]);
      expect(cuve.inside).toBe(carrier.id);
      carrier.hp = 0;
      let blast = false;
      for (let i = 0; i < ticks(5); i++) {
        w.step([]);
        blast ||= w.casts.some((c) => c.kind === 'explosioncuve');
      }
      expect(w.entities.has(carrier.id)).toBe(false);
      expect(w.entities.has(cuve.id)).toBe(false);
      expect(blast).toBe(false);
      expect(foe.hp).toBe(foe.maxHp);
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

  it('credits Pillage to the impact that actually destroys the building', () => {
    const w = createMatch(['humains', 'humains']);
    const tower = w.spawn('tour', 0, 30 * FP, 40 * FP);
    tower.hp = 300;
    w.spawn('minealchimique', 0, tower.x + FP, tower.y).ttl = 1;
    w.spawn('cuve', 1, tower.x - FP, tower.y).fuse = 1;
    w.players[1].upgrades.pillage = 1;
    const before = w.players[1].minerals;

    w.step([]);

    expect(w.entities.has(tower.id)).toBe(false);
    expect(tower.lastHitBy).toBe(1);
    expect(w.players[1].minerals - before).toBe(20);
  });

  it.each([0, 2])('credits an exact lethal tie only if it has one hostile owner (second owner: %s)', (second) => {
    const w = createMatch(['humains', 'humains', 'humains']);
    const tower = w.spawn('tour', 0, 30 * FP, 40 * FP);
    tower.hp = 200;
    for (const owner of [1, second]) {
      w.spawn('minealchimique', owner, tower.x + FP, tower.y).ttl = 1;
      w.players[owner].upgrades.pillage = 1;
    }
    const before = w.players.map((p) => p.minerals);

    w.step([]);

    expect(w.entities.has(tower.id)).toBe(false);
    expect(w.players.map((p, i) => p.minerals - before[i])).toEqual([0, second === 0 ? 20 : 0, 0]);
  });

  it.each([false, true])('detonates an expiring mine alongside a proximity mine (reverse creation: %s)', (reverse) => {
    const w = createMatch(['humains', 'humains']);
    const x = 30.5 * FP;
    const y = 40.5 * FP;
    const alchemical = () => { w.spawn('minealchimique', 0, x, y).ttl = 1; };
    const proximity = () => w.spawn('minechimique', 1, x + FP / 2, y);
    for (const spawn of reverse ? [proximity, alchemical] : [alchemical, proximity]) spawn();
    const target = w.spawn('auxiliaire', 1, x + FP, y);
    target.held = ticks(10);

    w.step([]);

    expect(w.casts.filter((c) => c.kind === 'minechimique')).toHaveLength(2);
    expect(w.entities.has(target.id)).toBe(false);
  });

  it.each([false, true])('reacts to coincident hostile hits after rotating all seats (reverse creation: %s)', (reverse) => {
    for (const turn of [false, true]) {
      const w = createMatch(Array(6).fill('humains'), undefined, 'trois-contre-trois');
      const homes = w.players.map((_, owner) => startSite(w, owner)!);
      const rotated = homes.map(([x, y]) => homes.findIndex(([a, b]) => a + x + 4 === w.map.width && b + y + 4 === w.map.height));
      expect(rotated.every((seat) => seat >= 0)).toBe(true);
      const ally = 0;
      const enemy = rotated[ally];
      const victim = homes.findIndex((_, seat) => seat !== ally && seat !== enemy);
      const teams = homes.map((_, seat) => Number(seat !== ally && seat !== victim && seat !== rotated[victim]));
      const seat = (owner: number) => turn ? rotated[owner] : owner;
      w.setTeams(homes.map((_, owner) => teams[seat(owner)]));
      const x = (turn ? w.map.width - 30.5 : 30.5) * FP;
      const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
      const cuve = w.spawn('cuve', seat(victim), x, y);
      cuve.hp = 162; // the two blasts leave it 10 (370 HP and 1 of armour since Adrien 29/12)
      cuve.held = ticks(10);
      const healer = w.spawn('soigneur', seat(victim), x + (turn ? -3 : 3) * FP, y);
      healer.autoSkin = healer.autoOff = true;
      healer.mana = toFp(50);
      for (const owner of reverse ? [enemy, ally] : [ally, enemy]) {
        w.spawn('minealchimique', seat(owner), x, y).ttl = 1;
      }
      w.tick = ticks(1) - 1 - (healer.id % ticks(1));
      w.step([]);
      expect(cuve.hp).toBe(10);
      expect(cuve.lastHitBy).toBe(seat(enemy));
      w.step([]);
      expect(cuve.skin).toBeGreaterThan(0);
    }
  });

  it.each([false, true])('rechecks tied blast owners after Soumission divine (reverse creation: %s)', (reverse) => {
    for (const turn of [false, true]) {
      for (const enemyRemains of [false, true]) {
        const w = createMatch(Array(6).fill('humains'), undefined, 'trois-contre-trois');
        const homes = w.players.map((_, owner) => startSite(w, owner)!);
        const seat = (owner: number) => {
          if (!turn) return owner;
          const [sx, sy] = homes[owner];
          return homes.findIndex(([x, y]) => x + sx + 4 === w.map.width && y + sy + 4 === w.map.height);
        };
        const [captor, ally, second, victim] = [0, 1, 2, 3].map(seat);
        const teams = w.players.map(({ id }) => Number(id === victim));
        if (enemyRemains) teams[second] = 2;
        w.setTeams(teams);
        const x = (turn ? w.map.width - 30.5 : 30.5) * FP;
        const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
        const dx = (turn ? -1 : 1) * FP;
        const cuve = w.spawn('cuve', victim, x, y);
        cuve.hp = 162; // the two blasts leave it 10 (370 HP and 1 of armour since Adrien 29/12)
        const frigg = w.spawn('frigg', captor, x - 3 * dx, y);
        frigg.mana = toFp(150);
        const healer = w.spawn('soigneur', captor, x + 3 * dx, y);
        healer.autoSkin = healer.autoOff = true;
        healer.mana = toFp(50);
        for (const owner of reverse ? [second, ally] : [ally, second]) {
          w.spawn('minealchimique', owner, x, y).ttl = 1;
        }
        w.tick = ticks(1) * 2 - 2 - (healer.id % ticks(1));
        w.step([]);
        expect(cuve.hp).toBe(10);

        w.step([{ player: captor, kind: 'ability', ids: [frigg.id], name: 'soumission', x: cuve.x, y: cuve.y }]);
        expect(cuve.owner).toBe(captor);
        w.step([]);
        expect(cuve.skin > 0).toBe(enemyRemains);
        expect(healer.mana).toBe(toFp(enemyRemains ? 25 : 50));
      }
    }
  });

  it.each([false, true])('prioritizes the base alert for a shared blast (reverse creation: %s)', (reverse) => {
    for (const turn of [false, true]) {
      const w = createMatch(['humains', 'humains']);
      const victim = turn ? 1 : 0;
      const x = (turn ? w.map.width - 30.5 : 30.5) * FP;
      const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
      const dx = (turn ? -1 : 1) * FP;
      const spawned = (reverse ? ['tour', 'auxiliaire'] : ['auxiliaire', 'tour']).map((type) => w.spawn(type, victim, x + (type === 'tour' ? -dx : dx), y));
      const tower = spawned.find((e) => e.type === 'tour')!;
      w.spawn('minealchimique', 1 - victim, x, y).ttl = 1;

      w.step([]);

      const alerts = w.events.filter((e) => e.kind === 'alert' && e.player === victim);
      expect(alerts.map((e) => e.text)).toEqual(['Votre base est attaquée !']);
      // The alert's place (a click on it, Space) is the building's, not the hurt unit's.
      expect(alerts[0].at).toEqual({ x: tower.x, y: tower.y });
    }
  });

  it("keeps the protection of a Transporteur's dome hit by both blasts for the entire batch", () => {
    for (const turn of [false, true]) {
      for (const reverse of [false, true]) {
        const w = createMatch(['humains', 'isdaris']);
        const x = (offset: number) => turn ? (w.map.width - 30.5 - offset) * FP : (30.5 + offset) * FP;
        const y = (turn ? w.map.height - 40.5 : 40.5) * FP;
        for (const dx of reverse ? [4, -4] : [-4, 4]) w.spawn('cuve', 0, x(dx), y).fuse = 1;
        const guard = Object.assign(w.spawn('transporteur', 1, x(1.5), y), { hp: 1, shield: 0, dome: 1000 });
        const disc = w.spawn('discobole', 1, x(5), y);
        disc.shield = 204;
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

  it('ties equal blasts mirrored across the victim\'s home axis, whichever side each comes from (point 363, 3 sides)', () => {
    const credit: number[] = [];
    for (const swap of [false, true]) {
      const w = createMatch(['humains', 'humains', 'humains'], undefined, 'trois-contre-trois');
      const [hx0, hy0] = startSite(w, 0)!;
      const hx = hx0 + 2 - w.map.width / 2;
      const hy = hy0 + 2 - w.map.height / 2;
      const victim = w.spawn('auxiliaire', 0, 30.5 * FP, 40.5 * FP);
      const [left, right] = swap ? [2, 1] : [1, 2];
      w.spawn('cuve', left, victim.x - hy * 16, victim.y + hx * 16).fuse = 1;
      w.spawn('cuve', right, victim.x + hy * 16, victim.y - hx * 16).fuse = 1;
      w.step([]);
      expect(w.entities.has(victim.id)).toBe(false);
      credit.push(victim.lastHitBy);
    }
    expect(credit).toEqual([TIED_HOSTILE_HIT, TIED_HOSTILE_HIT]);
  });

  it('returns equal damage to coincident mines when reflection has an odd budget', () => {
    const w = createMatch(['humains', 'isdaris']);
    const disc = w.spawn('discobole', 1, 30.5 * FP, 40.5 * FP);
    disc.reflect = ticks(10);
    disc.reflectLeft = 61;
    const mines = [0, 1].map((owner) => w.spawn('minealchimique', owner, disc.x + FP, disc.y));
    const impacts: FuseImpact[] = [];
    for (const mine of mines) w.mineBlast(mine, impacts);
    w.resolveFuseImpacts(impacts.filter(({ target }) => target === disc));

    expect(mines.map((mine) => mine.maxHp - mine.hp)).toEqual([30, 30]);
    expect(disc.reflectLeft).toBe(1);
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
      expect([disc.hp, disc.shield]).toEqual([disc.maxHp - 50, 0]);
      expect([disc.reflect, disc.reflectLeft]).toEqual([0, 0]);
    }
  });
});
