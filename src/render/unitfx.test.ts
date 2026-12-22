import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Plane, Vector3 } from 'three';
import { centreFx } from './unitfx';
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
