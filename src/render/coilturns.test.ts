import { expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { coilTurns } from './units';

it("cuts the Laser's coil into turns, breech to muzzle, no triangle lost and each lit on its own", () => {
  const coil = () => {
    const at = Array.from({ length: 10 }, (_, k) => [0, 0, k, 1, 0, k, 0, 1, k]).flat();
    const m = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)), new MeshStandardMaterial());
    new Group().add(m);
    return m;
  };
  const m = coil(), hull = m.parent!;
  const mats = coilTurns(m)!;
  const turns = hull.children as Mesh[];
  expect(turns.length).toBe(5);
  expect(new Set(mats).size).toBe(5);
  expect(turns.map((t) => t.material)).toEqual(mats);
  expect(turns.map((t) => t.geometry.index!.count / 3)).toEqual([2, 2, 2, 2, 2]);
  const z = turns.map((t) => t.geometry.getAttribute('position').getZ(t.geometry.index!.getX(0)));
  expect(z).toEqual([0, 2, 4, 6, 8]);
});
