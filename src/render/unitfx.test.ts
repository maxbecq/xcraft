import { describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Plane, Vector3 } from 'three';
import { centreFx, eyesFx, setFxLite, spyEyeFx, wingFx } from './unitfx';
import { toCorpse } from './views';
import { asBuilt, owned, standsFor } from './models';
import type { Entity } from '../sim/world';

// no page here: the eye's round glow is drawn on nothing
vi.mock('./canvas', () => ({ canvas2d: () => [{}, { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }] }));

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

describe('eyesFx', () => {
  it("the Centrale's eyes pulse on their own copies, and leave the growth's and the evolution's materials alone", () => {
    const eye = new MeshStandardMaterial({ name: 'decal_yeux' }), wall = new MeshStandardMaterial({ name: 'meshy' });
    const mesh = new Mesh(new BoxGeometry(), eye), rest = new Mesh(new BoxGeometry(), wall);
    const e = { id: 0, buildLeft: 10 } as unknown as Entity;
    const fx = eyesFx(new Group().add(mesh, rest), e);
    fx.update(0.016, 1);
    expect(mesh.material).toBe(eye); // a site: dark until built
    e.buildLeft = 0;
    fx.update(0.016, 0);
    const own = mesh.material as MeshStandardMaterial;
    expect(own).not.toBe(eye);
    const low = own.emissiveIntensity;
    fx.update(0.016, 2.5);
    expect(own.emissiveIntensity).toBeGreaterThan(low * 2);
    expect(eye.emissiveIntensity).toBe(1);
    expect(rest.material).toBe(wall);
    const morph = new MeshStandardMaterial();
    mesh.material = morph;
    fx.update(0.016, 3);
    expect(mesh.material).toBe(morph);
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

it("the Z Espion's eye glows faintly and slowly, goes out with it, and is not drawn on the low level", () => {
  const body = new Group();
  const fx = spyEyeFx(body, { id: 1 })!;
  const glow = body.children[0] as Mesh;
  const seen: number[] = [];
  for (let t = 0; t < 4.5; t += 0.05) {
    fx.update(0.05, t);
    seen.push((glow.material as MeshBasicMaterial).opacity);
  }
  expect(Math.max(...seen)).toBeLessThan(0.5);
  expect(Math.min(...seen)).toBeGreaterThan(0);
  expect(Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i])))).toBeLessThan(0.02); // no flicker
  toCorpse(body);
  expect(glow.visible).toBe(false);
  setFxLite(true);
  try {
    expect(spyEyeFx(new Group(), { id: 1 })).toBeUndefined();
  } finally {
    setFxLite(false);
  }
});

it("a fallen tree's bark stays lighter than its leaves (toCorpse's `wood`), other corpses as dark as before", () => {
  const tree = () => {
    const g = new Group();
    for (const name of ['meshy', 'branche_feuilles']) g.add(new Mesh(new BoxGeometry(), Object.assign(new MeshStandardMaterial({ color: 0xffffff }), { name })));
    return g;
  };
  const red = (g: Group) => g.children.map((o) => ((o as Mesh).material as MeshStandardMaterial).color.r);
  const plain = tree(), felled = tree();
  toCorpse(plain);
  toCorpse(felled, 3);
  expect(red(plain)[0]).toBeCloseTo(red(plain)[1]);
  expect(red(felled)[0]).toBeCloseTo(3 * red(plain)[0]);
  expect(red(felled)[1]).toBeCloseTo(red(plain)[1]);
});
