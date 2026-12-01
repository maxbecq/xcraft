import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { dropGlass, setGlass } from './glass';

describe('the Bouclier de plasma glass', () => {
  it('cases each mesh once, follows k, and goes without a trace', () => {
    const model = new Group();
    const wall = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial());
    model.add(wall, new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    setGlass(model, 0.5, 0, 0);
    setGlass(model, 1, 0.2, 1);
    expect(wall.children.length).toBe(1);
    const shell = wall.children[0] as Mesh;
    expect(((shell.material as unknown) as { uniforms: { k: { value: number } } }).uniforms.k.value).toBe(1);
    setGlass(model, 0, 1, 2);
    expect(wall.children.length).toBe(0);
    expect(model.userData.glass).toBeUndefined();
    dropGlass(model); // nothing left to drop
  });
});
