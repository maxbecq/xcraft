import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three';
import { expect, it, vi } from 'vitest';

const model = vi.hoisted(() => vi.fn());
vi.mock('./models', () => ({ model, free() {}, haloShape: (g: unknown) => g, hasModel: () => true, SHARED: new Set(), teamMaterials: [] }));

it('a part with no normals (the Porte d\'Asgaard\'s sparks) stays out of the ghost: its NaN blacked out the whole picture (704)', async () => {
  const { PlaceGhost } = await import('./place-ghost');
  const wall = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const sparks = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshBasicMaterial());
  model.mockReturnValue(new Group().add(wall, sparks));
  const scene = new Scene();
  new PlaceGhost(scene).show('asgaard', 0, 0, 0, true, 0);
  const drawn: Mesh[] = [];
  scene.traverseVisible((o) => o instanceof Mesh && drawn.push(o));
  expect(drawn).toContain(wall);
  expect(drawn.filter((m) => !m.geometry.attributes.normal)).toEqual([]);
});
