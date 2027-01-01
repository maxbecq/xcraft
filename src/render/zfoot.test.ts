import { Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { heightAt } from '../map';
import { createMatch } from '../sim/setup';
import { creep } from './creepzones';
import { layMat } from './creepmat';
import { FOOT, inPlinth, outline, overHollow, plinthShape, plugs, ZFeet } from './zfoot';

// no canvas here: the basalt is painted on nothing
vi.mock('./canvas', () => ({ canvas2d: () => [{}, new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true })] }));

const { map } = createMatch(['z', 'z'], undefined, 'les-ponts');

it('takes a plinth down into the ground all round, its faces outward, its top just over the foot', () => {
  const [x, z] = [20.5, 20.5], y = heightAt(map, x, z) + 0.6; // left over a hollow, as on the Moon
  const g = plinthShape(map, 'centresocles', x, y, z), p = g.getAttribute('position'), n = g.getAttribute('normal');
  let top = -Infinity, low = 0;
  for (let i = 0; i < p.count; i++) {
    top = Math.max(top, p.getY(i));
    const out = new Vector3(p.getX(i) - x, 0, p.getZ(i) - z).normalize();
    expect(n.getX(i) * out.x + n.getZ(i) * out.z + n.getY(i)).toBeGreaterThan(-0.2);
    if (i % 6 === 5 && ++low) expect(p.getY(i)).toBeLessThan(heightAt(map, p.getX(i), p.getZ(i)) - 0.05);
  }
  expect(low).toBeGreaterThan(40);
  expect(top).toBeCloseTo(y + 0.03, 5);
});

it("plugs in the board's own tracks, where they come in by the two sides the player sees", () => {
  const { tracks } = layMat().board, shape = outline('centresocles');
  let all = 0;
  for (const [x, z] of [[27.5, 29.5], [32, 25], [60.5, 11.5], [3.5, 80.5]]) {
    const found = plugs(shape, x, z, tracks);
    all += found.length;
    for (const { at, n, path } of found) {
      expect(Math.min(...n)).toBeGreaterThanOrEqual(-0.1);
      expect(Math.max(Math.abs(at[0]), Math.abs(at[1]))).toBeLessThan(1.48);
      expect((path[1][0] - at[0]) * n[0] + (path[1][1] - at[1]) * n[1]).toBeGreaterThan(0); // on its way out
    }
  }
  expect(all).toBeGreaterThan(12);
});

it('gives a plinth over a hollow alone', () => {
  let over = 0, flat = 0;
  for (let z = 4.5; z < map.height - 4; z += 3)
    for (let x = 4.5; x < map.width - 4; x += 3) {
      const y = heightAt(map, x, z), falls = outline('centresocles').map(([a, b]) => y - heightAt(map, x + a, z + b));
      if (falls.every((f) => f === 0)) flat++, expect(overHollow(map, 'centresocles', x, z)).toBe(false);
      if (falls.some((f) => f > 0.2)) over++, expect(overHollow(map, 'centresocles', x, z)).toBe(true);
    }
  expect(Math.min(over, flat)).toBeGreaterThan(5);
});

it("keeps a plinth with its building's view, its light out for a ghost, and takes it off with it", () => {
  let at: [number, number] | undefined;
  for (let z = 4.5; z < map.height - 4 && !at; z += 3) for (let x = 4.5; x < map.width - 4 && !at; x += 3) if (overHollow(map, 'centresocles', x, z) && plugs(outline('centresocles'), x, z, layMat().board.tracks).length) at = [x, z];
  const [x, z] = at!, scene = new Scene(), feet = new ZFeet(scene, map);
  const v: { root: { visible: boolean }; ghost?: unknown } = { root: { visible: true } };
  feet.stand(1, v, 'centresocles', 0, x, heightAt(map, x, z), z);
  feet.stand(1, v, 'centresocles', 0, x, heightAt(map, x, z), z);
  expect(scene.children.length).toBe(1); // no creep yet: the plinth alone
  const under = (r: number, owner = 0) => { creep.zones = r ? [{ owner, x, z, r }] : []; creep.version++; feet.sweep(() => true); return scene.children.length; };
  expect(under(12)).toBe(2);
  expect(under(12, 1)).toBe(1); // another's creep
  expect(under(12)).toBe(2);
  v.ghost = [];
  feet.sweep(() => true);
  expect(scene.children.map((m) => m.visible)).toEqual([true, false]);
  expect(under(0)).toBe(1); // its creep gone
  feet.sweep(() => false);
  expect(scene.children.length).toBe(0);
});

it('knows the foot of every Z building that stands on the ground, and what lies within its plinth', () => {
  const own = Object.keys(DEFS).filter((k) => DEFS[k].kind === 'building' && (DEFS[k] as BuildingDef).faction === 'z' && !(DEFS[k] as BuildingDef).addon);
  expect(own.filter((k) => !FOOT[k])).toEqual([]);
  for (const k of own) { const [w, e, n, s, c] = FOOT[k]; expect(Math.min(e - w, s - n) - 2 * c).toBeGreaterThan(0.1); }
  for (let z = 4.5; z < map.height - 4; z += 3) for (let x = 4.5; x < map.width - 4; x += 3) {
    const has = overHollow(map, 'podsup', x, z);
    expect(inPlinth(map, 'podsup', x, z, x + 0.8, z)).toBe(has);
    expect(inPlinth(map, 'podsup', x, z, x - 0.88, z - 0.88)).toBe(false); // its cut corner
  }
});
