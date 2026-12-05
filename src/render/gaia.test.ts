import { Bone, BufferAttribute, BufferGeometry, DetachedBindMode, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { gaiaDress } from './gaia';

describe('gaiaDress', () => {
  it('binds her halo as her body: detached, not drawn at the world origin (05/12)', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 3.2, 0, 0.2, 3.4, 0, -0.2, 3.4, 0]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    const body = new SkinnedMesh(g, Object.assign(new MeshStandardMaterial(), { name: 'meshy' }));
    body.bindMode = DetachedBindMode;
    body.bind(new Skeleton([new Bone()]));
    const scene = new Group().add(body);
    gaiaDress(scene);
    const halo = scene.getObjectByName('fx_gaiahalo') as SkinnedMesh;
    expect(halo.bindMode).toBe(DetachedBindMode);
    expect(halo.skeleton).toBe(body.skeleton);
  });
});
