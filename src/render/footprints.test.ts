import { describe, expect, it } from 'vitest';
import { PlaneGeometry } from 'three';

describe('footprints', () => {
  it("lay their quad with its uv's v towards local -z, the way back: the shader reads heel to toe as 1 - v", () => {
    // The prints' own geometry (Footprints), its +z turned the way the walker goes.
    const geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) expect(Math.sign(pos.getZ(i))).toBe(uv.getY(i) > 0.5 ? -1 : 1);
  });
});
