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

describe('robeGreen', () => {
  it('keeps the robe leaves, not the glowing face, gold, roots or blue cape', async () => {
    const { robeGreen } = await import('./leaves');
    expect(robeGreen(70, 120, 40)).toBe(true); // leaf green
    expect(robeGreen(30, 60, 25)).toBe(true); // shadowed leaf
    expect(robeGreen(240, 225, 170)).toBe(false); // the pale face
    expect(robeGreen(180, 140, 50)).toBe(false); // gold
    expect(robeGreen(90, 62, 36)).toBe(false); // root brown
    expect(robeGreen(40, 70, 170)).toBe(false); // the cape
  });
});
