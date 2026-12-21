import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Decor } from './decor';

/** A Decor with two pieces of scenery placed, far apart on a 64-tile map, without loading the models. */
function decor() {
  const d = Object.create(Decor.prototype) as Decor;
  const own = d as unknown as Record<string, unknown>;
  Object.assign(own, { map: { width: 64, height: 64 }, sorted: [], drawn: '', meshes: new Map(), placed: [] });
  const list = [
    { type: 'rocks_a', tx: 60, ty: 60, matrix: new Matrix4().makeTranslation(60.5, 0, 60.5) },
    { type: 'rocks_a', tx: 5, ty: 5, matrix: new Matrix4().makeTranslation(5.5, 0, 5.5) },
  ];
  const im = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), list.length);
  list.forEach((p, i) => im.setMatrixAt(i, p.matrix));
  (own.placed as unknown[]).push(...list);
  const ims = [im]; // the same list in both, as load() does
  (own.meshes as Map<string, InstancedMesh[]>).set('rocks_a', ims);
  (d as unknown as { sortByBlock(l: unknown[], ims: InstancedMesh[]): void }).sortByBlock(list, ims);
  return { d, im };
}

/** The game's camera over (x, z), a view `h` tiles high. */
function camera(x: number, z: number, h: number) {
  const c = new OrthographicCamera(-h, h, h / 2, -h / 2, 1, 500);
  c.position.set(x, 0, z).add(new Vector3(30, 40, 30));
  c.lookAt(x, 0, z);
  c.updateMatrixWorld();
  return c;
}

describe('the scenery drawn round the view only (Decor.cull)', () => {
  it('draws the blocks round the view, all of them as the view widens, and the hidden ones stay hidden', () => {
    const { d, im } = decor();
    expect(im.count).toBe(2); // all of it till the first cull (the map editor never culls)
    d.cull(camera(5, 5, 4));
    expect(im.count).toBe(1);
    const m = new Matrix4();
    im.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixPosition(m).x).toBeCloseTo(5.5);
    d.cull(camera(32, 32, 60));
    expect(im.count).toBe(2);
    d.hideUnder(4, 4, 2);
    d.cull(camera(5, 5, 4));
    im.getMatrixAt(0, m);
    expect(m.elements[0]).toBe(0); // under a building: scaled to nothing
  });
});
