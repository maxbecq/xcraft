import { BoxGeometry, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, it } from 'vitest';
import { branchSlap, SLAP_END, SLAP_HIT } from './branchslap';

/** A trunk with roots and, on their own, two forearms with hands, in the Branche's units. */
function tree() {
  const trunk = new BoxGeometry(0.8, 2, 0.8, 8, 8, 8).translate(0, 1, 0);
  const hand = (x: number, z: number) => new BoxGeometry(0.3, 0.8, 0.3).translate(x, 0.7, z);
  const mesh = new Mesh<BufferGeometry>(mergeGeometries([trunk, hand(0.95, 0.4), hand(-0.92, 0.25)]), new MeshStandardMaterial({ name: 'meshy' }));
  const model = new Group().add(mesh);
  model.updateMatrixWorld(true);
  return { model, mesh, trunk: trunk.getAttribute('position').count };
}
const middle = (g: BufferGeometry, from: number, n: number) => {
  const m = new Vector3(), v = new Vector3();
  for (let i = from; i < from + n; i++) m.add(v.fromBufferAttribute(g.getAttribute('position') as never, i));
  return m.divideScalar(n);
};

it("the Branche slaps the foe on its side, its roots still, then is the shared still tree again", () => {
  const { model, mesh, trunk } = tree();
  const still = mesh.geometry;
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  branchSlap(model, 7, lunges, SLAP_HIT - 0.16); // raised
  const up = middle(mesh.geometry, trunk, 24);
  branchSlap(model, 7, lunges, 0.16); // landed
  const down = middle(mesh.geometry, trunk, 24);
  expect(up.y).toBeGreaterThan(1.9);
  expect(down.x).toBeGreaterThan(1.1);
  expect(down.y).toBeLessThan(1.4);
  expect(middle(mesh.geometry, trunk + 24, 24).distanceTo(middle(still, trunk + 24, 24))).toBeLessThan(1e-6); // the other arm
  const roots = [...Array(trunk).keys()].filter((i) => still.getAttribute('position').getY(i) < 0.9);
  for (const i of roots) for (const c of [0, 1, 2]) expect(mesh.geometry.getAttribute('position').getComponent(i, c)).toBeCloseTo(still.getAttribute('position').getComponent(i, c), 5);
  branchSlap(model, 7, lunges, SLAP_END);
  expect(mesh.geometry).toBe(still);
  expect(lunges.size).toBe(0);
});

it('bends as it comes down: the hand behind the forearm, not one block', () => {
  const { model, mesh, trunk } = tree();
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  const ends = (g: BufferGeometry) => [0, 1].map((top) => {
    const all = Array.from({ length: 24 }, (_, i) => new Vector3().fromBufferAttribute(TREE.getAttribute('position') as never, trunk + i).y > 0.7 === !!top ? middle(g, trunk + i, 1) : undefined).filter((v) => v !== undefined);
    return all.reduce((a, v) => a.add(v), new Vector3()).divideScalar(all.length);
  });
  const TREE = mesh.geometry;
  const slope = () => { const [hand, elbow] = ends(mesh.geometry); return Math.atan2(hand.y - elbow.y, hand.x - elbow.x); };
  branchSlap(model, 7, lunges, SLAP_HIT - 0.08);
  const falling = slope();
  branchSlap(model, 7, lunges, 0.2);
  expect(falling - slope()).toBeGreaterThan(0.5); // still up as it falls, whipped down after
});

it("its arm is back at rest before its next blow (cooldown 2.5: 36 ticks, 1.8 s)", () => {
  expect(SLAP_END).toBeLessThanOrEqual(1.8);
});
