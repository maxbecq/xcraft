import { BoxGeometry, BufferGeometry, Material, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { oneGeode } from './models';

const parts = (mats: MeshStandardMaterial[]) => new Map<Material, BufferGeometry[][]>(mats.map((m) => [m, [[new BoxGeometry()], [], [], []]]));

describe('a mineral field as one mesh', () => {
  it('keeps the shell rock texture shared by its materials', () => {
    const map = new Texture();
    const normalMap = new Texture();
    const shell = new MeshStandardMaterial({ map, normalMap });
    const copy = new MeshStandardMaterial({ map: map.clone(), normalMap: normalMap.clone() }); // the same images
    const core = new MeshStandardMaterial({ color: 0xc8742a, emissive: 0x5a2208 });
    const one = oneGeode(parts([core, shell, copy]))!;
    expect(one).toBeDefined();
    const m = one.material as MeshStandardMaterial;
    expect(m.map?.source).toBe(map.source);
    expect(m.normalMap?.source).toBe(normalMap.source);
    expect(one.userData.geodeCounts).toEqual([108, 108, 108, 108]);
  });

  it('gives up on two different textures', () => {
    expect(oneGeode(parts([new MeshStandardMaterial({ map: new Texture() }), new MeshStandardMaterial({ map: new Texture() })]))).toBeUndefined();
  });
});
