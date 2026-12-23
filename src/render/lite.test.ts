import { afterEach, expect, it } from 'vitest';
import { Color, CylinderGeometry, Group, InstancedMesh, Mesh } from 'three';
import { gangue } from './gangue';
import { setLite } from './textures';
import { ZDust } from './zdust';

afterEach(() => setLite(false));

/** The game sets the quality once every module is loaded: a count read at import was the high quality's, always. */
const counts = () => {
  const root = new Group();
  new ZDust(root, new Color());
  const pools = root.children[0].children as [InstancedMesh, Mesh];
  const trunk = new CylinderGeometry(1, 1, 3, 12, 6);
  trunk.setAttribute('aEnd', trunk.getAttribute('position'));
  trunk.setAttribute('aNormalEnd', trunk.getAttribute('normal'));
  const lights = gangue(trunk, 1, { value: 0 }, { value: 0 }).children as Mesh[];
  return [pools[0].count, pools[1].geometry.getAttribute('iPos').count, ...lights.map((m) => m.geometry.index!.count / 6)];
};

it('the low quality set after the modules are loaded thins out the effects, the high one keeps them whole', () => {
  const high = counts();
  setLite(true);
  const low = counts();
  expect(high).toEqual([360, 360, 590, 108]);
  expect(low).toEqual([190, 190, 240, 42]);
});
