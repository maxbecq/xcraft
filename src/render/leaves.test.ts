import { describe, expect, it, vi } from 'vitest';
import { Color, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { cards, takeClumps } from './leaves';

describe('takeClumps', () => {
  it('takes the round leaf clump out and leaves the hanging strand', () => {
    const ball = new IcosahedronGeometry(0.3, 2).translate(0, 2, 0);
    const strand = new CylinderGeometry(0.02, 0.01, 0.8, 6).translate(0.5, 1.5, 0);
    const merged = new Mesh(ball, new MeshStandardMaterial());
    const scene = new Group();
    scene.add(merged, new Mesh(strand, merged.material));
    const clumps = takeClumps(scene, scene.children as Mesh[], (o) => (o.material as MeshStandardMaterial).color);
    expect(clumps.length).toBe(1);
    expect(clumps[0].c.y).toBeCloseTo(2, 1);
    expect(clumps[0].r).toBeGreaterThan(0.2);
    // the ball's mesh held only the clump: gone; the strand is untouched
    expect(merged.parent).toBeNull();
    expect(scene.children.length).toBe(1);
    expect((scene.children[0] as Mesh).geometry).toBe(strand);
  });
});

describe('cards pollen', () => {
  it('survives the build-placement ghost swapping its material (0.9.242 crash placing a Yggdrasill)', () => {
    const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const tree = cards([{ c: new Vector3(0, 3, 0), r: 1, tint: new Color(0xffd060) }], 0, new Color(0xffe080));
    const pollen = tree.children[0] as Mesh;
    expect(pollen).toBeDefined();
    pollen.material = new MeshBasicMaterial(); // what place-ghost.ts does to every mesh of the model
    expect(() => pollen.onBeforeRender(null!, null!, null!, null!, pollen.material as MeshBasicMaterial, null!)).not.toThrow();
    vi.unstubAllGlobals();
  });
});
