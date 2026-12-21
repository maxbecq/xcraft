import { describe, expect, it } from 'vitest';
import { Scene, Vector3 } from 'three';
import { Coils } from './coil';

describe('Baliste coils', () => {
  it('keeps a finished coil hidden and reuses it for the next shot, its materials not thrown away (Fable review 22/12)', () => {
    const scene = new Scene();
    const coils = new Coils(scene);
    const draw = (id: number) => coils.draw(id, new Vector3(), new Vector3(1, 0, 0), 2, 0.2, 5, 0, 0.2, 0.5);
    draw(1);
    coils.endFrame();
    const meshes = [...scene.children];
    expect(meshes).toHaveLength(2);
    coils.endFrame(); // its Baliste fired: not drawn this frame
    expect(meshes.every((m) => !m.visible)).toBe(true);
    draw(2);
    expect(scene.children).toEqual(meshes);
    expect(meshes.every((m) => m.visible)).toBe(true);
  });
});
