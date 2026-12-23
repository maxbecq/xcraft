import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Plane, Vector3 } from 'three';
import { centreFx, wingFx } from './unitfx';
import { asBuilt, owned, standsFor } from './models';
import type { Entity } from '../sim/world';

describe('centreFx', () => {
  // Point 449: printed by a Drone, its glass came back with the print's cut plane for good, clipped away.
  it('copies the finished glass, not the print cut it is made under', () => {
    const glass = new MeshStandardMaterial({ name: 'centre_verre', transparent: true });
    const cut = standsFor(owned(glass.clone()), glass);
    cut.clippingPlanes = [new Plane(new Vector3(0, -1, 0), 0)];
    expect(asBuilt(cut)).toBe(glass);
    const mesh = new Mesh(new BoxGeometry(), cut);
    const body = new Group().add(mesh);
    const e = { id: 7, buildLeft: 10 } as unknown as Entity;
    const fx = centreFx(body, e);
    fx.update(0.016, 1);
    expect(mesh.material).toBe(cut); // still printing: the print's own
    mesh.material = glass; // the print done, its originals put back
    e.buildLeft = 0;
    fx.update(0.016, 2);
    const now = mesh.material as MeshStandardMaterial;
    expect(now).not.toBe(glass);
    expect(now.name).toBe('centre_verre');
    expect(now.clippingPlanes?.length ?? 0).toBe(0);
  });
});

it("the Coléoptère's four wings beat, both sides together, and nothing without them", () => {
  const body = new Group();
  expect(wingFx(body, { id: 1 })).toBeUndefined();
  const [fl, fr, bl, br] = ['zaile_0_l', 'zaile_0_r', 'zaile_1_l', 'zaile_1_r'].map((name) => {
    const o = new Group();
    o.name = name;
    body.add(o);
    return o;
  });
  const fx = wingFx(body, { id: 1 })!;
  const angles: number[] = [];
  for (let t = 0; t < 0.5; t += 0.01) {
    fx.update(0.01, t);
    expect(fr.rotation.z).toBeCloseTo(-fl.rotation.z);
    expect(br.rotation.z).toBeCloseTo(-bl.rotation.z);
    angles.push(fl.rotation.z);
  }
  expect(Math.max(...angles)).toBeGreaterThan(0.4); // well up
  expect(Math.min(...angles)).toBeLessThan(-0.2); // and down
});
