import { describe, expect, it } from 'vitest';
import { CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial } from 'three';
import { takeClumps } from './leaves';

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
