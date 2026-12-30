import { describe, expect, it } from 'vitest';
import { DEFS, HQ_MINERAL_GAP, type UnitDef } from '../data';
import { clsOf, healable } from './combat';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { MAPS } from '../maps';
import { createMatch } from './setup';

// The balancer's mail of 2026-12-03.
const unit = (t: string) => DEFS[t] as UnitDef;

describe('équilibreur 03/12', () => {
  it("the Yggdrasill's three forms by class, the Titan heavy infantry", () => {
    // Adrien 25/12: I and M 12, IL and MM 9, S and D 6, every 2.5 s.
    expect(unit('branche').attack!.vs).toEqual([12, 9, 12, 9, 6, 6]);
    expect(unit('branche').attack!.cooldown).toBe(2.5);
    expect(unit('protecteur').attack!.vs).toEqual([60, 60, 60, 60, 60, 60]); // Adrien 20/12
    expect(unit('furieux').attack!.vs).toEqual([120, 120, 120, 120, 120, 120]);
    const w = createMatch(['dieux', 'humains']);
    const titan = w.spawn('titan', 0, 30 * FP, 30 * FP);
    expect(clsOf(titan)).toBe('BA');
    // Every healer mends it since Adrien 21/12 (Q60).
    expect(healable(titan)).toBe(true);
  });

  // Adrien 30/12 (Q151): « ce sont uniquement pour deux sorts similaires que les effets ne se cumulent pas ».
  it('two zone spells of one kind on the same unit: the hurt of one only, each second; of two kinds, each its own', () => {
    noRegen();
    const scene = (clouds: { damage: number; ground?: boolean }[], beacon = false) => {
      const w = createMatch(['z', 'humains']);
      const t = Object.assign(w.spawn('legionnaire', 1, 40 * FP, 40 * FP), { hp: 1000, maxHp: 1000, held: ticks(30) });
      if (beacon) w.spawn('vacarme', 0, t.x, t.y);
      for (const c of clouds) w.clouds.push({ owner: 0, x: t.x, y: t.y, r: 2 * FP, hits: 3, next: w.tick, ...c });
      for (let i = 0; i < ticks(5); i++) w.step([]);
      return 1000 - t.hp;
    };
    // Two toxic clouds: three bites of the first (its armour 0 since Adrien 20/12); two puddles of acid likewise.
    expect(scene([{ damage: 37 }, { damage: 37 }])).toBe(3 * 37);
    expect(scene([{ damage: 3, ground: true }, { damage: 3, ground: true }])).toBe(9);
    // A toxic cloud and a puddle: both.
    expect(scene([{ damage: 37 }, { damage: 3, ground: true }])).toBe(3 * 37 + 9);
    // A Balise de vacarme and a toxic cloud: the beacon's own hurt over the cloud's.
    const alone = scene([], true);
    expect(alone).toBeGreaterThan(0);
    expect(scene([{ damage: 37 }], true)).toBe(alone + 3 * 37);
  });

  it('zone spells do not add up: two toxic clouds, or a cloud and a Balise de vacarme, hurt once a second', () => {
    noRegen();
    const w = createMatch(['humains', 'z']);
    const t = Object.assign(w.spawn('legionnaire', 1, 40 * FP, 40 * FP), { hp: 1000, maxHp: 1000, held: ticks(30) });
    const lone = Object.assign(w.spawn('legionnaire', 1, 40 * FP, 50 * FP), { hp: 1000, maxHp: 1000, held: ticks(30) });
    for (const [x, y] of [[t.x, t.y], [t.x + FP, t.y], [lone.x, lone.y]]) w.clouds.push({ owner: 0, x, y, r: 3 * FP, damage: 37, hits: 4, next: w.tick });
    for (let i = 0; i < ticks(6); i++) w.step([]);
    expect(1000 - t.hp).toBe(1000 - lone.hp);
    expect(1000 - lone.hp).toBeGreaterThan(0);
  });

  it('Peau de roc on its own: on an ally just attacked by an enemy within reach, never else', () => {
    const w = createMatch(['humains', 'z']);
    const s = Object.assign(w.spawn('soigneur', 0, 40 * FP, 40 * FP), { mana: 1 << 30 });
    const calm = w.spawn('legionnaire', 0, 41 * FP, 40 * FP);
    const hit = w.spawn('legionnaire', 0, 42 * FP, 41 * FP);
    const far = w.spawn('legionnaire', 0, 52 * FP, 40 * FP);
    const run = () => {
      for (let i = 0; i < ticks(1.5); i++) w.step([]);
    };
    // Off: nothing, even when an ally is struck.
    Object.assign(hit, { lastHit: w.tick, lastHitBy: 1 });
    run();
    expect(hit.skin).toBe(0);
    // On, by its one button's right click (the command for it).
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'autopeauderoc' }]);
    expect(s.autoSkin).toBe(true);
    Object.assign(hit, { lastHit: w.tick, lastHitBy: 1 });
    Object.assign(far, { lastHit: w.tick, lastHitBy: 1 });
    run();
    expect(hit.skin).toBeGreaterThan(0);
    expect(calm.skin).toBe(0);
    expect(far.skin).toBe(0); // beyond the spell's reach of 4: the Soigneur does not walk for it
    // Struck by its own side: no; nor in its own side's cloud, though an enemy hit it long ago.
    const own = w.spawn('legionnaire', 0, 40 * FP, 41 * FP);
    Object.assign(own, { lastHit: w.tick, lastHitBy: 0 });
    run();
    expect(own.skin).toBe(0);
    const old = Object.assign(w.spawn('legionnaire', 0, 39 * FP, 40 * FP), { lastHit: w.tick - ticks(60), lastHitBy: 1 });
    w.clouds.push({ owner: 0, x: old.x, y: old.y, r: FP / 2, damage: 1, hits: 2, next: w.tick });
    run();
    expect(old.skin).toBe(0);
    // Held (stunned): it casts nothing either.
    const struck = w.spawn('legionnaire', 0, 41 * FP, 39 * FP);
    s.held = ticks(5);
    Object.assign(struck, { lastHit: w.tick, lastHitBy: 1 });
    run();
    expect(struck.skin).toBe(0);
    s.held = 0;
    w.step([{ player: 0, kind: 'ability', ids: [s.id], name: 'autopeauderoc' }]);
    expect(s.autoSkin).toBe(false);
  });

  it('Réanimation: one button, its going on its own switched by the same command; no second button', () => {
    expect(unit('alchimiste').abilities).not.toContain('autoreanimation');
    const w = createMatch(['humains', 'z']);
    const a = w.spawn('alchimiste', 0, 40 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'autoreanimation' }]);
    expect(a.autoRaise).toBe(true);
  });

  it('no harvesting building within 4 tiles of a mineral field, the Antre too', () => {
    expect(HQ_MINERAL_GAP).toBe(4);
    const w = createMatch(['dieux', 'humains']);
    const m = [...w.entities.values()].find((e) => e.type === 'minerai')!;
    // Two tiles of ground between (3 counted tile to tile): refused now, for an Antre as for a headquarters.
    expect(w.nearMinerals(m.tx + 3, m.ty, 3)).toBe(true);
    expect(w.misplaced(DEFS.antre as never, m.tx + 3, m.ty, 0)).toContain('gisement');
  });

  it('every map, every player count: each expansion still takes a headquarters and an Antre (five moved a tile)', () => {
    for (const id of Object.keys(MAPS)) {
      for (const n of MAPS[id].players) {
        const w = createMatch(Array(n).fill('humains'), undefined, id);
        for (const s of w.map.sites!.filter((s) => !s.start)) {
          const [x, y] = s.hq;
          expect(w.canPlace('conseil', x, y), `${id} ${n} ${s.hq}`).toBe(true);
          expect([[0, 0], [1, 1], [0, 1], [1, 0]].some(([a, b]) => w.canPlace('antre', x + a, y + b)), `${id} ${n} ${s.hq}`).toBe(true);
        }
        for (const e of w.entities.values()) if (e.def.kind === 'building' && e.owner >= 0) expect(w.nearMinerals(e.tx, e.ty, 4), `${id} start`).toBe(false);
      }
    }
  });
});
