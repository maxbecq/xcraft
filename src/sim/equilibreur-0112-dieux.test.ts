import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef, type UpgradeDef } from '../data';
import { clsOf, hits } from './combat';
import { FP } from './fixed';
import { createMatch } from './setup';
import type { Entity, World } from './world';

/** What armour blocks of a blow (équilibreur 01/12): 5 % a point, at least the armour, rounded down. */
const blocked = (blow: number, armor: number) => (armor <= 0 ? 0 : Math.max(armor, Math.floor((blow * armor * 5) / 100)));

const hardy = (w: World, type: string, owner: number, x: number, y: number): Entity => Object.assign(w.spawn(type, owner, x * FP, y * FP), { hp: 5000, maxHp: 5000 });
/** Hit points a hardy unit lost, give or take the point it heals back in the tick (0.5 hp/s). */
const lost = (t: Entity) => Math.round((5000 - t.hp) / 2) * 2;
const near = (s: { x2: number; y2: number }, t: Entity) => Math.abs(s.x2 - t.x) < FP / 2 && Math.abs(s.y2 - t.y) < FP / 2;

describe('équilibreur 01/12, Dieux', () => {
  it('gods: new prices and level-up prices', () => {
    const price = (t: string) => [(DEFS[t] as UnitDef).cost, ...(DEFS[t] as UnitDef).levels!.cost];
    expect(price('thor')).toEqual([{ minerals: 400, energy: 0 }, { minerals: 240, energy: 0 }, { minerals: 320, energy: 0 }]);
    expect(price('seth')).toEqual([{ minerals: 300, energy: 150 }, { minerals: 180, energy: 90 }, { minerals: 240, energy: 120 }]);
    expect(price('apollon')).toEqual(price('seth'));
    expect(price('odin')).toEqual([{ minerals: 500, energy: 250 }, { minerals: 300, energy: 150 }, { minerals: 400, energy: 200 }]);
    expect(price('hades')).toEqual([{ minerals: 650, energy: 400 }, { minerals: 390, energy: 240 }, { minerals: 455, energy: 320 }]);
  });

  it("a god's values by class are each level's own since Adrien's 20/12 (they grew with its damage before)", () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    expect(w.weapon(thor)!.vs).toEqual([32, 24, 32, 24, 16, 16]);
    thor.lvl = 3;
    expect(w.weapon(thor)!.vs).toEqual([50, 38, 50, 38, 25, 25]);
  });

  it('Rayon de mort: 120 on the enemy aimed at (Adrien 20/12), then on the nearest to each victim, 4 at most at level 1', () => {
    const w = createMatch(['dieux', 'humains']);
    const hades = Object.assign(w.spawn('hades', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const a = hardy(w, 'legionnaire', 1, 33, 30);
    const b = hardy(w, 'legionnaire', 1, 36, 30); // nearer a than c is
    const c = hardy(w, 'legionnaire', 1, 30, 34); // nearer Hadès than b is
    const d = hardy(w, 'legionnaire', 1, 38, 34);
    const e = hardy(w, 'legionnaire', 1, 40, 34); // nearer d than c is
    w.step([{ player: 0, kind: 'ability', ids: [hades.id], name: 'rayonmort', x: a.x, y: a.y }]);
    const chain = w.shots.filter((s) => s.kind === 'ranged' && s.type === undefined);
    expect(chain).toHaveLength(4);
    [a, b, d, e].forEach((t, i) => expect(near(chain[i], t)).toBe(true));
    for (const t of [a, b, d, e]) expect(lost(t)).toBe(120 - blocked(120, (DEFS.legionnaire as UnitDef).armor)); // the Légionnaire's armour (1 since 01/12)
    expect(c.hp).toBe(5000);
  });

  it('Rayon de mort: 8 targets for 240 at level 3; it stops where no enemy is in the last victim’s sight', () => {
    const w = createMatch(['dieux', 'humains']);
    const hades = Object.assign(w.spawn('hades', 0, 30 * FP, 30 * FP), { mana: 1 << 30, lvl: 3 });
    const row = Array.from({ length: 9 }, (_, i) => hardy(w, 'legionnaire', 1, 31 + i, 31));
    w.step([{ player: 0, kind: 'ability', ids: [hades.id], name: 'rayonmort', x: row[0].x, y: row[0].y }]);
    expect(row.filter((t) => lost(t) === 240 - blocked(240, (DEFS.legionnaire as UnitDef).armor))).toHaveLength(8);
    expect(row.filter((t) => t.hp === 5000)).toHaveLength(1);
    // Seen by Hadès (12) but 9 from the first victim, beyond its sight of 8: spared.
    const w2 = createMatch(['dieux', 'humains']);
    const h2 = Object.assign(w2.spawn('hades', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const first = hardy(w2, 'legionnaire', 1, 33, 30);
    const far = hardy(w2, 'legionnaire', 1, 42, 30);
    expect((first.def as UnitDef).sight).toBe(8);
    w2.step([{ player: 0, kind: 'ability', ids: [h2.id], name: 'rayonmort', x: first.x, y: first.y }]);
    expect(lost(first)).toBe(120 - blocked(120, (DEFS.legionnaire as UnitDef).armor));
    expect(far.hp).toBe(5000);
  });

  it('Minotaure Roi: heavy infantry, no more hp since 05/12, 36 on any target (Adrien 20/12), no double blow any more', () => {
    const w = createMatch(['dieux', 'humains']);
    const old = w.spawn('minotaure', 0, 30 * FP, 30 * FP);
    expect(clsOf(old)).toBe('BL');
    expect(w.weapon(old)!.vs).toEqual([36, 27, 36, 27, 18, 18]);
    expect(DEFS.coupuissant.name).toBe('Minotaure Roi');
    expect((DEFS.coupuissant as UpgradeDef).cost).toEqual({ minerals: 275, energy: 225 });
    expect((DEFS.coupuissant as UpgradeDef).buildTime).toBe(50);
    w.players[0].upgrades.coupuissant = 1;
    w.empower(old, 'coupuissant'); // as the research ends
    w.empower(old, 'coupuissant'); // once only
    const born = w.spawn('minotaure', 0, 34 * FP, 30 * FP);
    for (const m of [old, born]) {
      expect(clsOf(m)).toBe('BA');
      expect(m.maxHp).toBe((DEFS.minotaure as UnitDef).hp);
      expect(w.weapon(m)!.vs).toEqual([36, 36, 36, 36, 36, 36]);
    }
    const dummy = w.spawn('grenier', 1, 30 * FP, 32 * FP);
    const blows = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const before = dummy.hp;
      w.hit(old, dummy, w.weapon(old)!);
      blows.add(before - dummy.hp);
      w.step([]);
    }
    expect(blows.size).toBe(1);
  });

  it('Drake: its splash of 1 burns allies on the ground too', () => {
    const w = createMatch(['dieux', 'humains']);
    const drake = w.spawn('drake', 0, 30 * FP, 30 * FP);
    expect(w.weapon(drake)!.splash).toBe(1);
    const foe = hardy(w, 'legionnaire', 1, 32, 30);
    const ally = hardy(w, 'nain', 0, 32.8, 30);
    const away = hardy(w, 'nain', 0, 33.5, 30);
    const flyer = hardy(w, 'walkyrie', 0, 32.5, 30);
    w.hit(drake, foe, w.weapon(drake)!);
    expect(foe.hp).toBeLessThan(5000);
    expect(ally.hp).toBeLessThan(5000);
    expect(away.hp).toBe(5000);
    expect(flyer.hp).toBe(5000);
  });

  it("Élémentaire d'eau: flies, range 8, shoots air and ground since Adrien's 20/12, still slows", () => {
    const w = createMatch(['dieux', 'humains']);
    expect((DEFS.elemeau as UnitDef).flying).toBe(true);
    const eau = w.spawn('elemeau', 0, 30 * FP, 30 * FP);
    const a = w.weapon(eau)!;
    expect(a.range).toBe(8);
    expect(a.vs).toEqual([12, 12, 12, 12, 12, 12]);
    const ground = hardy(w, 'legionnaire', 1, 34, 30);
    expect(hits(a, ground)).toBe(true);
    expect(hits(a, w.spawn('bourdon', 1, 36 * FP, 36 * FP))).toBe(true);
    w.hit(eau, ground, a);
    expect(ground.chill).toBeGreaterThan(0);
  });
});
