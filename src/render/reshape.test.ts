import { BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { reshapeEnd, reshapeStart, reshapeStep } from './reshape';

it('gives each vertex of one mesh its place on the other, and gives the geometries back', () => {
  const root = new Group();
  const a = new Group(), b = new Group();
  const ma = new Mesh(new SphereGeometry(1, 24, 12), new MeshBasicMaterial());
  const mb = new Mesh(new BoxGeometry(1, 3, 1, 4, 12, 4), new MeshBasicMaterial());
  mb.position.y = 1.5;
  a.add(ma), b.add(mb), root.add(a, b);
  const ga = ma.geometry, gb = mb.geometry;
  const r = reshapeStart(a, b, root);
  const way = ma.geometry.getAttribute('aMorph');
  expect(way.count).toBe(ga.getAttribute('position').count);
  // the sphere's top goes up to the box's top (each matched in its own box), its bottom stays at the foot
  const pos = ga.getAttribute('position');
  let top = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > pos.getY(top)) top = i;
  const v = new Vector3().fromBufferAttribute(pos, top).add(new Vector3().fromBufferAttribute(way, top));
  expect(v.y).toBeGreaterThan(2.5);
  reshapeStep(r, 0.5);
  expect(r.old.w.value).toBe(0.5);
  reshapeEnd(r);
  expect(ma.geometry).toBe(ga);
  expect(mb.geometry).toBe(gb);
  expect(ga.getAttribute('aMorph')).toBeUndefined();
});
