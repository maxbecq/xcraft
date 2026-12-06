import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { swell, swellEnd, swellStep } from './swell';

const top = (s: ReturnType<typeof swell>) => {
  s.mound.geometry.computeBoundingBox();
  return s.mound.geometry.boundingBox!.max.y;
};

describe('the Antre swelling out of the earth', () => {
  it('rises as a mound, the rock pierces it from below, then all is back as built', () => {
    const root = new Group();
    const body = new Group();
    const rock = new Mesh(new BoxGeometry(2, 2, 2).translate(0, 1, 0), new MeshStandardMaterial());
    const glow = new Mesh(new BoxGeometry(), new ShaderMaterial());
    body.add(rock, glow);
    root.add(body);
    const s = swell(body, root, new Color(0.7, 0.55, 0.35), 7);
    const slope = (x: number) => 0.2 * x; // the ground leaning along x
    expect(glow.visible).toBe(false);

    swellStep(s, 0.1, root, slope, 0);
    const early = top(s);
    expect(body.visible).toBe(false);
    swellStep(s, 0.55, root, slope, 1);
    expect(top(s)).toBeGreaterThan(early);
    // The mound's foot follows the slope: its downhill rim lower than its uphill one.
    const pos = s.mound.geometry.getAttribute('position');
    const xs = Array.from({ length: pos.count }, (_, i) => pos.getX(i));
    const yAt = (x: number) => pos.getY(xs.indexOf(x));
    expect(yAt(Math.min(...xs))).toBeLessThan(yAt(Math.max(...xs)) - 0.3);

    swellStep(s, 0.7, root, slope, 2);
    expect(body.visible).toBe(true);
    expect(body.position.y).toBeLessThan(0); // still rising from under the ground

    swellStep(s, 1, root, slope, 3);
    swellEnd(s);
    expect(body.position.y).toBe(0);
    expect(glow.visible).toBe(true);
    expect(s.group.parent).toBeNull();
  });
});
