import { Mesh, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { fableLights } from './models';
import { hitTint } from './views';

describe("l'éclair d'un coup reçu", () => {
  it("l'œil de la Porte temporelle garde l'image lumineuse que lit son shader", () => {
    const eye = new MeshStandardMaterial({ name: 'porte_faille', emissiveMap: new Texture(), emissive: 0xffffff });
    fableLights(new Mesh(undefined, eye));
    expect(hitTint(eye)).toBe(eye);
  });
  it('les autres matériaux blanchissent, sans leur image lumineuse', () => {
    const wall = new MeshStandardMaterial({ emissiveMap: new Texture() });
    const lit = hitTint(wall) as MeshStandardMaterial;
    expect(lit).not.toBe(wall);
    expect(lit.emissiveMap).toBeNull();
    expect(lit.emissive.getHex()).toBe(0xfff0e0);
  });
});
