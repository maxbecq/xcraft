import { Bone, BufferAttribute, BufferGeometry, DetachedBindMode, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { gaiaDress } from './gaia';

describe('gaiaDress', () => {
  it('binds her halo of small lights as her body: detached, not drawn at the world origin (05/12)', () => {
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
    // small lights on her skin, not a second skin (05/12: it read as a double outline)
    expect(halo.geometry).not.toBe(body.geometry);
    expect(halo.geometry.index!.count).toBeGreaterThan(0);
  });

  it('circles her with a water-green light, no longer small lights round her head (05/12)', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 1.9, 0, 0.6, 2.1, 0, -0.6, 2.1, 0.1]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
    const scene = new Group().add(new SkinnedMesh(g, Object.assign(new MeshStandardMaterial(), { name: 'meshy' })));
    gaiaDress(scene);
    expect(scene.getObjectByName('fx_gaiashimmer')).toBeUndefined();
    const wisp = scene.getObjectByName('fx_gaiawisp') as SkinnedMesh;
    expect((wisp.material as unknown as { uniforms: { reach: { value: number } } }).uniforms.reach.value).toBeGreaterThan(0.6);
  });
});
