import { type BufferGeometry, CustomBlending, Group, type Material, Mesh, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import type { Entity } from '../sim/world';
import { artefactFx, setFxLite } from './unitfx';
import { toGhost, type View } from './views';

const fire = (e: Partial<Entity>) => {
  const body = new Group();
  const fx = artefactFx(body, { id: 7, buildLeft: 0, abilityCd: 0, ...e } as Entity);
  return { body, fx, flames: fx.group.children[0] as Mesh<BufferGeometry, Material> };
};

describe('the Artefacterie\'s ring of fire (539)', () => {
  afterEach(() => setFxLite(false));

  it('burns once built, on the low graphics level too, in one draw nobody can click', () => {
    for (const lite of [false, true]) {
      setFxLite(lite);
      const site = { buildLeft: 5 };
      const { body, fx, flames } = fire(site);
      fx.update(0.016, 1);
      expect(fx.group.visible).toBe(false);
      const built = fire({});
      built.fx.update(0.016, 1);
      expect(built.fx.group.visible).toBe(true);
      expect(body.children).toEqual([fx.group]);
      expect(fx.group.children).toHaveLength(1);
      expect(flames.userData.noPick).toBe(true);
    }
  });

  it('stands on its bed of embers, none on the marble step', () => {
    const { flames } = fire({});
    const g = flames.geometry, pos = g.getAttribute('position'), size = g.getAttribute('flame'), p = new Vector3();
    for (let i = 0; i < pos.count; i += 4) {
      p.set(0, 0, 0);
      for (let k = 0; k < 4; k++) p.add(new Vector3().fromBufferAttribute(pos, i + k).divideScalar(4));
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(1.24); // between the kerb and the bronze band
      expect(Math.hypot(p.x, p.z)).toBeLessThan(1.38);
      expect(Math.abs(Math.atan2(p.x, p.z))).toBeGreaterThan(0.19); // the step looks to +Z
      expect(p.y - size.getY(i) / 2).toBeCloseTo(0.15);
    }
  });

  it('goes out on a building remembered under the fog', () => {
    const { body, flames } = fire({});
    expect(flames.material.blending).toBe(CustomBlending);
    toGhost({ root: body } as unknown as View);
    expect(flames.visible).toBe(false);
  });
});
