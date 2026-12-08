import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import type { Entity } from '../sim/world';
import { primordialFx, setFxLite } from './unitfx';

// The Temple primordial's body as its glb gives it: its water disc, its hidden flame quad.
function temple() {
  const eau = new Mesh(new BoxGeometry(), Object.assign(new MeshStandardMaterial(), { name: 'primordial_eau' }));
  const flamme = new Mesh(new PlaneGeometry(), Object.assign(new MeshStandardMaterial(), { name: 'primordial_flamme' }));
  flamme.visible = false;
  return { body: new Group().add(eau, flamme), eau, flamme };
}
const built = { id: 7, buildLeft: 0 } as Entity;

describe('primordialFx', () => {
  afterEach(() => setFxLite(false));

  it('does nothing on the low graphics level: the glb still water, no flame (05/12)', () => {
    setFxLite(true);
    const { body, eau, flamme } = temple();
    const before = eau.material;
    expect(primordialFx(body, built, true)).toBeNull();
    expect(eau.material).toBe(before);
    expect(flamme.visible).toBe(false);
  });

  it('makes the water magic once built, the flame shown only when tried (05/12)', () => {
    for (const tried of [false, true]) {
      const { body, eau, flamme } = temple();
      const before = eau.material;
      const fx = primordialFx(body, built, tried)!;
      fx.update(0.016, 1);
      expect(eau.material).not.toBe(before);
      expect(flamme.visible).toBe(tried);
      expect(flamme.material instanceof ShaderMaterial).toBe(tried);
    }
  });
});
