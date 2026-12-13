import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { type BuildingDef, DEFS } from '../data';
import { createMap } from '../map';
import { FP, idiv, tileOf } from './fixed';
import { createMatch } from './setup';
import { World } from './world';

// The balance designer's answers of 11/12 (Discord, équilibrage).
const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;
const of = (w: World, owner: number, type: string) => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type && e.hp > 0);
const run = (w: World, s: number) => {
  for (let i = 0; i < s * 20; i++) w.step([]);
};
const cost = (type: string) => (DEFS[type] as BuildingDef).cost;

describe('a site cancelled gives back 75 % (équilibreur 11/12, as in SC2)', () => {
  it('a Humains site: 75 % of its price, rounded down', () => {
    expect(BALANCE.rules.cancelRefund).toBe(75);
    const w = createMatch(['humains', 'z']);
    w.players[0].minerals = 5000;
    const site = w.site('caserne', 0, 40, 40);
    expect(site.buildLeft).toBeGreaterThan(0);
    const bank = w.players[0].minerals;
    w.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    expect(w.entities.has(site.id)).toBe(false);
    expect(w.players[0].minerals).toBe(bank + idiv(cost('caserne').minerals * 75, 100));
  });

  it("an Isdaris robot's site: 75 % of what it paid, its surcharge included", () => {
    const w = createMatch(['isdaris', 'humains']);
    const site = w.site('portail', 0, 40, 40);
    site.byRobot = true;
    const bank = w.players[0].minerals;
    w.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    expect(w.players[0].minerals).toBe(bank + idiv(w.beaconCost(DEFS.portail as BuildingDef).minerals * 75, 100));
  });

  it('a finished building is not cancelled, and a unit queued still comes back whole', () => {
    const w = createMatch(['humains', 'z']);
    w.players[0].minerals = 5000;
    const [hq] = of(w, 0, 'conseil');
    w.step([{ player: 0, kind: 'train', ids: [hq.id], type: 'serf' }]);
    const bank = w.players[0].minerals;
    w.step([{ player: 0, kind: 'cancel', ids: [hq.id] }]);
    expect(w.entities.has(hq.id)).toBe(true);
    expect(w.players[0].minerals).toBe(bank + (DEFS.serf as BuildingDef).cost.minerals);
  });

  it('a Z drone comes back with the hit points it went in with', () => {
    const w = createMatch(['z', 'humains']);
    w.players[0].minerals = 5000;
    const [ic] = of(w, 0, 'intelligence');
    const drone = of(w, 0, 'drone')[0];
    drone.hp = 7;
    const spot = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((dy) => [-14, -13, -12, 12, 13, 14].map((dx) => [tileOf(ic.x) + dx, tileOf(ic.y) + dy - 4])).find(([x, y]) => w.canPlace('intelligence', x, y, 0))!;
    w.step([{ player: 0, kind: 'build', ids: [drone.id], type: 'intelligence', tx: spot[0], ty: spot[1] }]);
    run(w, 15);
    const site = of(w, 0, 'intelligence').find((e) => e.buildLeft > 0)!;
    expect(w.entities.has(drone.id)).toBe(false);
    // Mended a little on the creep on its way in: what it had as it went in.
    const went = site.absorbedHp!;
    expect(went).toBeGreaterThanOrEqual(7);
    const before = new Set(of(w, 0, 'drone').map((e) => e.id));
    w.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    const back = of(w, 0, 'drone').find((e) => !before.has(e.id))!;
    expect(back.hp).toBe(went);
    expect(went).toBeLessThan(back.maxHp);
  });
});

describe('Double énergétique (équilibreur 11/12)', () => {
  it('comes whole (12/12: in place of the original hit points of 11/12), and seems to strike without dealing any damage', () => {
    const w = new World(createMap());
    const d = w.spawn('druide', 0, ...at(40, 60));
    const ally = w.spawn('archer', 0, ...at(41, 60));
    ally.hp = ally.maxHp - 20;
    w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: ally.x, y: ally.y }]);
    const copy = [...w.entities.values()].find((e) => e.type === 'archer' && e.id !== ally.id)!;
    expect(copy.illusion).toBe(true);
    expect(copy.hp).toBe(ally.maxHp);
    expect(copy.maxHp).toBe(ally.maxHp);
    w.remove(ally);
    w.remove(d);
    const foe = w.spawn('serf', 1, copy.x + 3 * FP, copy.y);
    let swings = 0;
    for (let i = 0; i < 10 * 20; i++) {
      w.step([]);
      swings += w.shots.filter((s) => s.id === copy.id).length;
    }
    expect(swings).toBeGreaterThan(0);
    expect(foe.hp).toBe(foe.maxHp);
    expect(w.fightsWith(copy)).toBeUndefined(); // not counted among the armed
    // Its end leaves no body to raise or devour.
    const bodies = w.corpses.length;
    copy.hp = 0;
    w.step([]);
    expect(w.entities.has(copy.id)).toBe(false);
    expect(w.corpses.length).toBe(bodies);
  });

  it("a healer's double heals nothing", () => {
    const w = new World(createMap());
    const d = w.spawn('druide', 0, ...at(40, 60));
    const healer = w.spawn('pretresse', 0, ...at(41, 60));
    w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: healer.x, y: healer.y }]);
    const copy = [...w.entities.values()].find((e) => e.type === 'pretresse' && e.id !== healer.id)!;
    expect(copy.illusion).toBe(true);
    w.remove(healer);
    const hurt = w.spawn('archer', 0, copy.x + FP, copy.y);
    hurt.hp = 10;
    hurt.shield = 0;
    w.remove(d);
    for (let i = 0; i < 10 * 20; i++) w.step([]);
    expect(w.healRate(copy)).toBe(0);
    expect(hurt.hp).toBeLessThan(20); // its own slow mending at most, no healer's
  });

  it("a Baliste's double burns nothing with Feu circulaire and takes on a target it is sent at", () => {
    const w = new World(createMap());
    w.players[0].upgrades.feucirculaire = 1;
    const d = w.spawn('druide', 0, ...at(40, 60));
    const baliste = w.spawn('baliste', 0, ...at(41, 60));
    w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: baliste.x, y: baliste.y }]);
    const copy = [...w.entities.values()].find((e) => e.type === 'baliste' && e.id !== baliste.id)!;
    expect(copy.illusion).toBe(true);
    w.remove(baliste);
    w.remove(d);
    const foe = w.spawn('serf', 1, copy.x + FP, copy.y);
    w.step([{ player: 0, kind: 'attack', ids: [copy.id], x: foe.x, y: foe.y, target: foe.id }]);
    expect(copy.order).toMatchObject({ kind: 'attack', target: foe.id });
    for (let i = 0; i < 5 * 20; i++) w.step([]);
    expect(foe.hp).toBe(foe.maxHp);
  });
});
