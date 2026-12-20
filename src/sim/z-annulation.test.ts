import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP, tileOf } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// Équilibreur 10/12 (Discord, answer A): a Z building cancelled while it assembles gives back its price and its drone.
const of = (w: World, owner: number, type: string) => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type && e.hp > 0);
const run = (w: World, s: number) => {
  for (let i = 0; i < s * 20; i++) w.step([]);
};

const raise = () => {
  const w = createMatch(['z', 'humains']);
  w.players[0].minerals = w.players[0].energy = 5000;
  const [ic] = of(w, 0, 'intelligence');
  const drone = of(w, 0, 'drone')[0];
  const spot = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((dy) => [-14, -13, -12, 12, 13, 14].map((dx) => [tileOf(ic.x) + dx, tileOf(ic.y) + dy - 4])).find(([x, y]) => w.canPlace('intelligence', x, y, 0))!;
  w.step([{ player: 0, kind: 'build', ids: [drone.id], type: 'intelligence', tx: spot[0], ty: spot[1] }]);
  run(w, 15);
  const site = of(w, 0, 'intelligence').find((e) => e.buildLeft > 0)!;
  expect(site.buildLeft).toBeGreaterThan(0);
  expect(w.entities.has(drone.id)).toBe(false);
  return { w, site, drones: of(w, 0, 'drone').length, bank: w.players[0].minerals, energy: w.players[0].energy };
};

describe('a Z site cancelled (équilibreur 10/12)', () => {
  it('gives its drone back beside it, on an open tile off its ground, and 75 % of its price', () => {
    const { w, site, drones, bank, energy } = raise();
    const size = (DEFS.intelligence as BuildingDef).size;
    w.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    expect(w.entities.has(site.id)).toBe(false);
    // Équilibreur 11/12: 75 % of the price, rounded down, as in SC2.
    expect(w.players[0].minerals).toBe(bank + Math.floor(((DEFS.intelligence as BuildingDef).cost.minerals * 75) / 100));
    expect(w.players[0].energy).toBe(energy + Math.floor(((DEFS.intelligence as BuildingDef).cost.energy * 75) / 100));
    const back = of(w, 0, 'drone');
    expect(back).toHaveLength(drones + 1);
    const d = back.find((e) => Math.abs(tileOf(e.x) - (site.tx + size / 2)) <= size && Math.abs(tileOf(e.y) - (site.ty + size / 2)) <= size)!;
    expect(d).toBeDefined();
    const [x, y] = [tileOf(d.x), tileOf(d.y)];
    expect(x >= site.tx && x < site.tx + size && y >= site.ty && y < site.ty + size).toBe(false);
    expect(w.grid.open(x, y)).toBe(true);
    expect(w.grid.level(x, y)).toBe(w.grid.level(site.tx, site.ty));
  });

  // Adrien 20/12 (Q28, point 396): « la construction fait immédiatement disparaître le coût de ravitaillement du drone. En
  // cas d'annulation il réapparaît ce qui permet à Z de faire du surnuméraire ».
  it('the site frees its drone\'s supply at once; cancelled, the drone comes back even over the cap (Adrien 20/12, Q28)', () => {
    const w = createMatch(['z', 'humains']);
    const used = w.supply(0).used;
    const { w: w2, site } = raise();
    expect(w2.supply(0).used).toBe(used - (DEFS.drone as { supply: number }).supply);
    // The supply filled meanwhile with the freed room.
    const [ic] = of(w2, 0, 'intelligence');
    while (w2.supply(0).used < w2.supply(0).max) w2.spawn('drone', 0, ic.x, ic.y + 6 * FP);
    const { max } = w2.supply(0);
    w2.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    expect(w2.supply(0).used).toBe(max + (DEFS.drone as { supply: number }).supply);
  });

  it('a site destroyed, not cancelled, gives no drone back', () => {
    const { w, site, drones } = raise();
    site.hp = 0;
    run(w, 1);
    expect(w.entities.has(site.id)).toBe(false);
    expect(of(w, 0, 'drone')).toHaveLength(drones);
  });

  it('walled in all round: out on the nearest open tile all the same', () => {
    const { w, site, drones } = raise();
    const size = (DEFS.intelligence as BuildingDef).size;
    for (let y = site.ty - 1; y <= site.ty + size; y++) for (let x = site.tx - 1; x <= site.tx + size; x++) if (x < site.tx || x >= site.tx + size || y < site.ty || y >= site.ty + size) w.grid.blocked[y * w.grid.width + x] = 1;
    const before = new Set(of(w, 0, 'drone').map((e) => e.id));
    w.step([{ player: 0, kind: 'cancel', ids: [site.id] }]);
    const back = of(w, 0, 'drone');
    expect(back).toHaveLength(drones + 1);
    const d = back.find((e) => !before.has(e.id))!;
    expect(w.grid.open(tileOf(d.x), tileOf(d.y))).toBe(true);
  });

  it('a Pod\'s add-on, raised without a drone, gives none back', () => {
    const w = createMatch(['z', 'humains']);
    w.players[0].minerals = 5000;
    const [ic] = of(w, 0, 'intelligence');
    const pod = w.spawn('pod', 0, ic.x + 8 * FP, ic.y);
    w.step([{ player: 0, kind: 'train', ids: [pod.id], type: 'plateforme' }]);
    const [pf] = of(w, 0, 'plateforme');
    const drones = of(w, 0, 'drone').length;
    w.step([{ player: 0, kind: 'cancel', ids: [pf.id] }]);
    expect(w.entities.has(pf.id)).toBe(false);
    expect(of(w, 0, 'drone')).toHaveLength(drones);
  });
});
