import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { procRig, RIGS } from './godrig';
import { oneSurface } from './models';

describe('plain parts as one mesh', () => {
  const parts = (): [Mesh, Matrix4][] => [
    [new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: 0xff0000, roughness: 0.3, metalness: 0.8 })), new Matrix4()],
    [new Mesh(new SphereGeometry(0.5, 4, 3), new MeshStandardMaterial({ color: 0x00ff00, emissive: 0x0000ff, emissiveIntensity: 0.5 })), new Matrix4().makeTranslation(2, 0, 0)],
  ];

  it('carries each part colour, roughness, metalness and glow on its vertices', () => {
    const one = oneSurface(parts())!;
    expect(one).toBeDefined();
    const g = one.geometry;
    expect(g.index).toBeNull();
    expect(g.getAttribute('position').count).toBe(36 + 48); // box (12 faces) + sphere (16 faces), unindexed
    expect([...g.getAttribute('aSurface').array.slice(0, 2)].map((v) => +v.toFixed(2))).toEqual([0.3, 0.8]);
    expect(g.getAttribute('aGlow').getZ(g.getAttribute('aGlow').count - 1)).toBeCloseTo(0.5);
    expect(g.getAttribute('position').getX(g.getAttribute('position').count - 1)).toBeGreaterThan(1);
  });

  it('keeps its shader on copies (a building site cut copies, a copy of a copy)', () => {
    const m = oneSurface(parts())!.material as MeshStandardMaterial;
    const copy = m.clone();
    const again = copy.clone();
    for (const c of [copy, again]) {
      expect(c.onBeforeCompile).toBe(m.onBeforeCompile);
      expect(c.customProgramCacheKey()).toBe(m.customProgramCacheKey());
    }
    expect(m.customProgramCacheKey()).toMatch(/^surface-/);
  });

  it('leaves textured or patched parts to the caller', () => {
    const [a, b] = parts();
    (b[0].material as MeshStandardMaterial).onBeforeCompile = () => {};
    expect(oneSurface([a, b])).toBeUndefined();
  });

  it('marks which parts wear the weathering: with litBare the dull ones, not the lit', () => {
    const z = oneSurface(parts(), 'bare', undefined, true)!.geometry.getAttribute('aSurface');
    expect([z.getZ(0), z.getZ(z.count - 1)]).toEqual([1, 0]);
    const all = oneSurface(parts())!.geometry.getAttribute('aSurface'); // a Z weapon module: weathered whole
    expect([all.getZ(0), all.getZ(all.count - 1)]).toEqual([1, 1]);
  });

  it("merges a god's skins on their one skeleton, and no skin with a plain mesh", () => {
    const scene = new Group();
    for (const [o] of parts()) scene.add(o);
    procRig(scene, RIGS.nain);
    const skins = scene.children.filter((o): o is SkinnedMesh => o instanceof SkinnedMesh);
    expect(skins).toHaveLength(2);
    const one = oneSurface(skins.map((o) => [o, new Matrix4()])) as SkinnedMesh;
    expect(one).toBeInstanceOf(SkinnedMesh);
    expect(one.skeleton).toBe(skins[0].skeleton);
    expect(one.userData.godRig).toBe(true);
    expect(one.geometry.getAttribute('skinWeight').count).toBe(36 + 48);
    expect(oneSurface([[skins[0], new Matrix4()], parts()[0]])).toBeUndefined();
  });
});
