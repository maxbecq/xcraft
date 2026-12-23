import { expect, it } from 'vitest';
import { BoxGeometry, Group, Material, Mesh, MeshStandardMaterial, PerspectiveCamera, SkinnedMesh } from 'three';
import { oneLayer } from './onelayer';

it('lays its depth before a see-through body, its clones too; not before a cloaked copy nor another pass', () => {
  const model = new Group().add(new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial()), new Mesh());
  oneLayer(model);
  const body = model.clone().children[0] as SkinnedMesh;
  const drawn: Material[] = [];
  const renderer = { renderBufferDirect: (...a: unknown[]) => drawn.push(a[3] as Material) };
  const draw = (o: object) => body.onBeforeRender(renderer as never, null as never, new PerspectiveCamera(), body.geometry, Object.assign(new MeshStandardMaterial(), o), null as never);
  draw({ transparent: true });
  expect(drawn.map((m) => [m.colorWrite, m.depthWrite])).toEqual([[false, true]]);
  draw({ transparent: true, depthWrite: false });
  draw({ transparent: false });
  expect(drawn).toHaveLength(1);
});
