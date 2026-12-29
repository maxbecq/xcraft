import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { footOf, onAlmond, onBody, ontoFoot } from './foot';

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
  expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.9, 1);
  expect(p.x).toBeCloseTo(p.z, 1);
  expect(p.y).toBe(0.2);
  expect(ontoFoot(foot, new Vector3(0.5, 0, 0.5))).toEqual(new Vector3(0.5, 0, 0.5));
  // a hand touching the ground beyond its reach is no foot
  const hand = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
  hand.position.set(1.8, -0.5, 0);
  round.add(hand);
  round.updateMatrixWorld(true);
  expect(ontoFoot(footOf(round, 0), new Vector3(2, 0, 0)).x).toBeGreaterThan(1.75);
  expect(ontoFoot(footOf(round, 0, 1.2), new Vector3(2, 0, 0)).x).toBeCloseTo(0.9, 1);
  expect(ontoFoot([], new Vector3(3, 0, 3))).toEqual(new Vector3(3, 0, 3));
});

it("the Porte temporelle's flames stand on its almond and go with it as it floats", () => {
  const model = new Group(), slit = new Mesh(new BoxGeometry(2, 4, 2));
  slit.name = 'float_porte';
  slit.position.y = 3;
  model.add(slit);
  model.updateMatrixWorld(true);
  const on = onAlmond(model), p = on(3, new Vector3(9, 0, 9));
  expect(p.x).toBeCloseTo(-0.16);
  expect(p.y).toBeCloseTo(3 + 2 * 0.78);
  expect(p.z).toBeCloseTo(0.16);
  slit.position.y = 3.5;
  expect(on(3, new Vector3()).y).toBeCloseTo(p.y + 0.5);
});

it("a module's flames stand on its face towards the camera, never on its socle, and go with a floating part", () => {
  const model = new Group(), socle = new Mesh(new BoxGeometry(4, 0.2, 4)), tower = new Mesh(new BoxGeometry(1, 1, 1));
  socle.position.y = 0.1;
  tower.position.y = 0.7;
  tower.name = 'float_tour';
  model.add(socle, tower);
  model.updateMatrixWorld(true);
  const on = onBody(model, 0, [0.2, 1.2]);
  for (const i of [0, 1, 2, 3, 7, 8, 9, 10, 11]) {
    const p = on(i, new Vector3(2, 0, 2));
    expect(p.y).toBeGreaterThan(0.3);
    expect(p.y).toBeLessThan(1.2);
    expect(Math.max(p.x, p.z)).toBeCloseTo(0.5); // on a wall towards +x or +z
    expect(Math.min(p.x, p.z)).toBeGreaterThan(-0.51);
  }
  const before = on(3, new Vector3()).y;
  tower.position.y += 0.3;
  model.updateMatrixWorld(true);
  expect(on(3, new Vector3()).y).toBeCloseTo(before + 0.3);
});
