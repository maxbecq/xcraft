import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { fromGhost, toGhost, type View } from './views';
import { zmorphEnd, zmorphStart } from './zmorph';

vi.mock('./zeggpaint', async (load) => ({ ...(await load<typeof import('./zeggpaint')>()), paintEgg: () => [] }));
afterEach(() => vi.restoreAllMocks());

const building = () => {
  const skin = new MeshStandardMaterial(), body = new Group(), mesh = new Mesh(new BoxGeometry(2, 1, 2), skin);
  body.add(mesh);
  return { body, mesh, skin };
};

it('the evolving building keeps its own material till the one with traces has been drawn once, and gets it back', () => {
  const root = new Group(), old = building(), next = building();
  root.add(old.body, next.body);
  const freed = vi.spyOn(old.skin, 'dispose');
  const start = () => zmorphStart(root, old.body, next.body, 1, new Color(), 'supreme');
  // given up before it was drawn: its own material not freed
  zmorphEnd(start());
  expect(old.mesh.material).toBe(old.skin);
  expect(freed).not.toHaveBeenCalled();
  const z = start();
  expect(old.mesh.material).toBe(old.skin);
  const ahead = z.warm.children.filter((o) => (o as Mesh).geometry === old.mesh.geometry);
  for (const o of ahead) (o.onAfterRender as () => void)();
  expect(z.traced).toContain(old.mesh.material);
  expect(ahead.every((o: Object3D) => !o.visible)).toBe(true);
  zmorphEnd(z);
  expect(old.mesh.material).toBe(old.skin);
  expect(freed).not.toHaveBeenCalled();
});

it('lost from sight before its traces were compiled, its ghost stays grey, and they come once it is seen again', () => {
  const root = new Group(), old = building(), next = building();
  root.add(old.body, next.body);
  const z = zmorphStart(root, old.body, next.body, 1, new Color(), 'supreme');
  const draw = () => {
    for (const o of z.warm.children) if (o.visible && (o as Mesh).geometry === old.mesh.geometry) (o.onAfterRender as () => void)();
  };
  const v = { root } as unknown as View;
  toGhost(v);
  const grey = old.mesh.material;
  expect(grey).not.toBe(old.skin);
  draw();
  expect(old.mesh.material).toBe(grey);
  fromGhost(v);
  expect(old.mesh.material).toBe(old.skin);
  draw();
  expect(z.traced).toContain(old.mesh.material);
  zmorphEnd(z);
  expect(old.mesh.material).toBe(old.skin);
});
