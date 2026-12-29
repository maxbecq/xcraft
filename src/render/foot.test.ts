import { BoxGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { footOf, ontoFoot } from './foot';

it("a fire at the corner of a round building's box is brought to its wall, one on its foot stays", () => {
  const round = new Mesh(new CylinderGeometry(1, 1, 1, 48));
  round.position.y = 0.5;
  const glow = new Mesh(new BoxGeometry(4, 0.01, 4), new MeshBasicMaterial({ transparent: true }));
  const top = new Mesh(new BoxGeometry(4, 0.1, 4));
  top.position.y = 1;
  const roots = new Mesh(new BoxGeometry(4, 0.1, 4));
  roots.position.y = -1;
  round.add(glow, top, roots);
  round.updateMatrixWorld(true);
  const foot = footOf(round, 0);
  const p = ontoFoot(foot, new Vector3(1, 0.2, 1));
  expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.08, 1);
  expect(p.x).toBeCloseTo(p.z, 1);
  expect(p.y).toBe(0.2);
  expect(ontoFoot(foot, new Vector3(0.5, 0, 0.5))).toEqual(new Vector3(0.5, 0, 0.5));
  // a hand touching the ground beyond its reach is no foot
  const hand = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
  hand.position.set(1.8, -0.5, 0);
  round.add(hand);
  round.updateMatrixWorld(true);
  expect(ontoFoot(footOf(round, 0), new Vector3(2, 0, 0)).x).toBeGreaterThan(1.8);
  expect(ontoFoot(footOf(round, 0, 1.2), new Vector3(2, 0, 0)).x).toBeCloseTo(1.08, 1);
  expect(ontoFoot([], new Vector3(3, 0, 3))).toEqual(new Vector3(3, 0, 3));
});
