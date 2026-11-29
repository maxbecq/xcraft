import { BoxGeometry, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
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
});
