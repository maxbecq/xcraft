import { type InstancedBufferGeometry, type Mesh, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { type Bore, GAS_OUT, GAS_WAIT, GasClouds } from './gascloud';

/** Those laid so far in `scene`: where each leaves from and where it settles. */
const laid = (scene: Scene) => scene.children.flatMap((m) => {
  const g = (m as Mesh).geometry as InstancedBufferGeometry;
  const [from, to, info] = ['aFrom', 'aTo', 'aInfo'].map((n) => g.getAttribute(n));
  return Array.from({ length: info.count }, (_, i) => i).filter((i) => info.getZ(i) > 0).map((i) => ({ from: new Vector3().fromBufferAttribute(from as never, i), to: new Vector3().fromBufferAttribute(to as never, i) }));
});
const at = new Vector3(8, 0, 0);
const bore = (x: number, z: number): Bore => ({ mouth: new Vector3(0, 1.4, 0), axis: new Vector3(x, 0.2, z).normalize() });

it('the gas leaves the mouth of the cannon and settles all over the zone, none of it past its edge (746)', () => {
  const scene = new Scene();
  const gas = new GasClouds(scene, () => 0);
  gas.cast(() => bore(1, 0), at, 4, 1);
  for (let t = 0; t < GAS_OUT + 0.1; t += 1 / 30) gas.step(1 / 30);
  const all = laid(scene);
  expect(all.length).toBe(2750);
  expect(all.every((p) => p.from.distanceTo(bore(1, 0).mouth) < 1e-6)).toBe(true);
  const r = all.map((p) => Math.hypot(p.to.x - at.x, p.to.z - at.z));
  expect(Math.max(...r)).toBeLessThan(4);
  expect(Math.max(...r)).toBeGreaterThan(3.8);
  for (let t = 0; t < 6; t += 0.1) gas.step(0.1);
  expect(scene.children.some((m) => m.visible)).toBe(false);
});

it('it waits for the cannon to be turned to the zone, not for ever, and stops with its Réservoir', () => {
  const run = (b: () => Bore | undefined, s: number) => {
    const scene = new Scene();
    const gas = new GasClouds(scene, () => 0);
    gas.cast(b, at, 4, 1);
    for (let t = 0; t < s; t += 1 / 30) gas.step(1 / 30);
    return laid(scene).length;
  };
  expect(run(() => bore(0, 1), GAS_WAIT - 0.1)).toBe(0);
  expect(run(() => bore(0, 1), GAS_WAIT + 0.2)).toBeGreaterThan(0);
  let n = 0;
  expect(run(() => (n++ < 10 ? bore(1, 0) : undefined), 3)).toBeLessThan(1000);
});
