import { OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { fitShadow } from './shadowfit';
import { isoOffset } from '../camera';

describe('fitShadow', () => {
  const sun = new Vector3(-22, 40, -12);
  const up = isoOffset(1);
  const corners = (w: number, d: number) => [new Vector3(-w, 0, -d), new Vector3(w, 0, -d), new Vector3(w, 0, d), new Vector3(-w, 0, d)];

  it('holds the view, raised corners and margin included, inside the reach', () => {
    const cam = new OrthographicCamera(-34, 34, 34, -34, 1, 140);
    expect(fitShadow(cam, sun, new Vector3(), corners(4, 10), up, 8, 2, 34)).toBe(true);
    const inv = cam.matrixWorld.clone().invert();
    for (const g of corners(4, 10)) for (const h of [0, 8]) {
      const p = g.clone().addScaledVector(up, h / up.y).applyMatrix4(inv);
      expect(p.x).toBeGreaterThan(cam.left);
      expect(p.x).toBeLessThan(cam.right);
      expect(p.y).toBeGreaterThan(cam.bottom);
      expect(p.y).toBeLessThan(cam.top);
    }
    expect((cam.right - cam.left) * (cam.top - cam.bottom)).toBeLessThan(68 * 68 / 2);
  });

  it('never goes past the reach, and the same view moved along keeps its box', () => {
    const cam = new OrthographicCamera();
    fitShadow(cam, sun, new Vector3(), corners(100, 100), up, 8, 2, 34);
    expect([cam.left, cam.right, cam.bottom, cam.top]).toEqual([-34, 34, -34, 34]);
    fitShadow(cam, sun, new Vector3(), corners(4, 10), up, 8, 2, 34);
    const box = [cam.left, cam.right, cam.bottom, cam.top];
    const shift = new Vector3(30, 0, 50);
    fitShadow(cam, sun.clone().add(shift), shift, corners(4, 10).map((c) => c.add(shift)), up, 8, 2, 34);
    [cam.left, cam.right, cam.bottom, cam.top].forEach((v, i) => expect(v).toBeCloseTo(box[i], 6));
  });
});
