import { BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { reshapeEnd, reshapeStart, reshapeStep } from './reshape';

it('gives each vertex of the new wood its place on the old one, and gives the geometries back', () => {
  const root = new Group();
  const a = new Group(), b = new Group();
  const ma = new Mesh(new SphereGeometry(1, 24, 12), new MeshBasicMaterial());
  const mb = new Mesh(new BoxGeometry(1, 3, 1, 4, 12, 4), new MeshBasicMaterial());
  mb.position.y = 1.5;
  a.add(ma), b.add(mb), root.add(a, b);
  const ga = ma.geometry, gb = mb.geometry;
  const r = reshapeStart(a, b, root);
  const way = mb.geometry.getAttribute('aMorph');
  expect(way.count).toBe(gb.getAttribute('position').count);
  // the box's top starts on the sphere's top (each matched in its own box); the old one does not move
  expect(Math.max(...ma.geometry.getAttribute('aMorph').array)).toBe(0);
  const pos = gb.getAttribute('position');
  let top = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > pos.getY(top)) top = i;
  const v = new Vector3().fromBufferAttribute(pos, top).add(mb.position).add(new Vector3().fromBufferAttribute(way, top));
  expect(v.y).toBeGreaterThan(0.8);
  expect(v.y).toBeLessThan(1.2);
  reshapeStep(r, 0.1);
  expect(r.neu.w.value).toBe(1);
  reshapeStep(r, 1);
  expect(r.neu.w.value).toBe(0);
  reshapeEnd(r);
  expect(ma.geometry).toBe(ga);
  expect(mb.geometry).toBe(gb);
  expect(ga.getAttribute('aMorph')).toBeUndefined();
});
