import { Object3D } from 'three';
import { expect, it } from 'vitest';
import { createMap } from '../map';
import { FP } from '../sim/fixed';
import { World } from '../sim/world';
import { bargeHatch, beamGround, fromBeam, lettingOut, offBeam } from './units';
import type { View } from './views';

// The user, 23/12 (546): the Barge's hold opens from below while it loads and unloads, and stays shut the rest of the time.
it("la soute de la Barge s'ouvre par le bas au chargement et au déchargement, fermée le reste du temps", () => {
  const world = new World(createMap());
  const barge = world.spawn('barge', 0, 40 * FP, 60 * FP);
  const unit = world.spawn('dronecombat', 0, 46 * FP, 60 * FP);
  const model = new Object3D();
  for (const name of ['zhatch_0', 'zhatch_1']) model.add(Object.assign(new Object3D(), { name }));
  const v = { model, root: new Object3D() } as unknown as View;
  const [left, right] = model.children;
  const run = (s: number) => { for (let i = 0; i < s * 30; i++) bargeHatch(v, barge, world, 1 / 30); };

  run(1);
  expect(left.rotation.z).toBeCloseTo(0);
  world.step([{ player: 0, kind: 'smart', ids: [unit.id], x: barge.x, y: barge.y, target: barge.id }]);
  run(1);
  expect(left.rotation.z, 'still far').toBeCloseTo(0);
  for (let i = 0; i < 400 && world.gap(unit, barge) > 2 * FP; i++) world.step([]);
  run(1);
  expect(left.rotation.z).toBeLessThan(-1);
  expect(right.rotation.z).toBeCloseTo(-left.rotation.z);
  for (let i = 0; i < 400 && !unit.inside; i++) world.step([]);
  expect(unit.inside).toBe(barge.id);
  run(3);
  expect(left.rotation.z, 'aboard').toBeCloseTo(0);
  world.step([{ player: 0, kind: 'unload', ids: [barge.id] }]);
  run(0.6);
  expect(left.rotation.z, 'getting out').toBeLessThan(-1);
  run(3);
  expect(left.rotation.z).toBeCloseTo(0);
});

// The user, 23/12 (546): « Pour le débarquement, il faut que la lumière ambre s'ouvre avant l'apparition de l'unité débarquée. »
it("au débarquement, l'unité n'est dessinée qu'une fois la lumière ouverte, jamais retenue si elle est touchée ou la Barge abattue", () => {
  const scene = () => {
    const world = new World(createMap());
    const barge = world.spawn('barge', 0, 40 * FP, 60 * FP);
    const units = [1, 2].map(() => Object.assign(world.spawn('dronecombat', 0, 40 * FP, 60 * FP), { inside: barge.id }));
    const model = new Object3D();
    for (const name of ['zhatch_0', 'zhatch_1']) model.add(Object.assign(new Object3D(), { name }));
    const bv = { model, root: new Object3D() } as unknown as View;
    const views = new Map([[barge.id, bv]]);
    bargeHatch(bv, barge, world, 1 / 30);
    const uv = units.map(() => ({ aboard: barge.id }) as unknown as View);
    const out = (i: number) => world.step([{ player: 0, kind: 'unload', ids: [barge.id], unit: units[i].id }]);
    /** Frames unit i is kept from the picture. */
    const wait = (i: number, before = (_: number) => {}) => {
      for (let n = 0; n < 60; n++) {
        before(n);
        bargeHatch(bv, barge, world, 1 / 30);
        if (!lettingOut(uv[i], units[i], world, views, 1 / 30)) return n;
      }
      return Infinity;
    };
    return { world, barge, units, bv, out, wait };
  };
  const a = scene();
  a.out(0);
  const n = a.wait(0);
  expect(a.bv.belly!.open).toBe(1);
  expect(n / 30).toBeGreaterThan(0.35);
  expect(n / 30).toBeLessThan(0.6);
  a.out(1);
  expect(a.wait(1), 'the light is up already').toBe(0);
  const b = scene();
  b.out(0);
  expect(b.wait(0, (k) => k === 3 && (b.units[0].hp -= 1)), 'hurt').toBe(3);
  const c = scene();
  c.out(0);
  expect(c.wait(0, (k) => k === 3 && (c.barge.hp = 0)), 'the Barge shot down').toBe(3);
});

it("l'unité débarquée apparaît dans le faisceau, où que la Barge ait avancé, puis rejoint sa place", () => {
  const bv = { root: new Object3D(), belly: { doors: [new Object3D()] } } as unknown as View;
  bv.root.position.set(10, 3, 10);
  const views = new Map([[1, bv]]);
  const v = { aboard: 1 } as unknown as View;
  expect(fromBeam(v, 10.5, 9.5, views, 1 / 30)).toEqual([-0.5, 0.5]);
  Object.assign(v, { aboard: undefined, out: { from: 1 } });
  bv.root.position.x = 11.5; // it flies on while the light comes up
  expect(fromBeam(v, 10.5, 9.5, views, 1 / 30)).toEqual([1, 0.5]);
  v.out = undefined;
  bv.root.position.x = 14;
  const off = Array.from({ length: 20 }, () => fromBeam(v, 10.5, 9.5, views, 1 / 30)[0]);
  expect(off[0]).toBeGreaterThan(0.9);
  expect(off.every((x, i) => !i || x <= off[i - 1])).toBe(true);
  expect(off[19]).toBe(0);
  expect(v.slip).toBeUndefined();
  // It walks that way, unless it is shooting already or stands in the light as it is (the legs slid along without it).
  const slip = (x: number, more = {}) => ({ slip: { x, z: 0, t: 0.1, at: [x, 0] }, ...more }) as unknown as View;
  expect([slip(1.5), slip(0.1), slip(1.5, { aimAt: 0 }), slip(1.5, { aboard: 1 }), v].map(offBeam)).toEqual([true, false, false, false, false]);
  // Across a cliff (up on the left of 0) it follows the ground under it, up before the edge and down after it.
  const cliff = (x: number) => (x < 0 ? 1 : 0);
  const cross = (from: number, place: number) => {
    const u = slip(0);
    return Array.from({ length: 21 }, (_, i) => ((u.slip!.at = [(from - place) * (1 - i / 20), 0]), beamGround(u, place, 0, cliff, 1 / 30)));
  };
  const up = cross(1, -1), down = cross(-1, 1);
  expect([up[0], down[0]]).toEqual([0, 1]);
  expect(up[10], 'up before the edge').toBeGreaterThan(0.8);
  expect(down[9], 'not sunk before the edge').toBe(1);
  expect(up[20]).toBeCloseTo(1, 1);
  expect(down[20]).toBeCloseTo(0, 1);
  // Too far to come from there (recalled elsewhere), or out of a shelter with no hold: at its place at once.
  expect(fromBeam({ aboard: 1 } as unknown as View, 40, 40, views, 1 / 30)).toEqual([0, 0]);
  expect(fromBeam({ aboard: 2 } as unknown as View, 10, 10, views, 1 / 30)).toEqual([0, 0]);
});
