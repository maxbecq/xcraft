import { BoxGeometry, type BufferAttribute, type BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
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
/** Where the vertex `i` is drawn: carried by its bones while it slaps, as three's shader does it. */
const drawn = (mesh: Mesh, i: number, out = new Vector3()) => {
  const { attributes } = mesh.geometry, skin = mesh as unknown as SkinnedMesh;
  const p = new Vector3().fromBufferAttribute(attributes.position as BufferAttribute, i);
  if (!skin.isSkinnedMesh) return out.copy(p);
  out.set(0, 0, 0);
  for (const c of [0, 1, 2, 3]) out.addScaledVector(p.clone().applyMatrix4(new Matrix4().fromArray(skin.skeleton.boneMatrices!, attributes.skinIndex.getComponent(i, c) * 16)), attributes.skinWeight.getComponent(i, c));
  return out;
};
const middle = (mesh: Mesh, from: number, n: number) => {
  const m = new Vector3();
  for (let i = from; i < from + n; i++) m.add(drawn(mesh, i));
  return m.divideScalar(n);
};

it("the Branche slaps the foe on its side, its roots still, then is the shared still tree again", () => {
  const { model, mesh, trunk } = tree();
  const still = mesh.geometry;
  const rest = middle(mesh, trunk + 24, 24); // the other arm
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  branchSlap(model, 7, lunges, SLAP_HIT - 0.16); // raised
  const up = middle(mesh, trunk, 24);
  branchSlap(model, 7, lunges, 0.16); // landed
  const down = middle(mesh, trunk, 24);
  expect(up.y).toBeGreaterThan(1.9);
  expect(down.x).toBeGreaterThan(1.1);
  expect(down.y).toBeLessThan(1.4);
  expect(middle(mesh, trunk + 24, 24).distanceTo(rest)).toBeLessThan(1e-6);
  const roots = [...Array(trunk).keys()].filter((i) => still.getAttribute('position').getY(i) < 0.9);
  for (const i of roots) expect(drawn(mesh, i).distanceTo(new Vector3().fromBufferAttribute(still.getAttribute('position') as BufferAttribute, i))).toBeLessThan(1e-5);
  branchSlap(model, 7, lunges, SLAP_END);
  expect(mesh.geometry).toBe(still);
  expect((mesh as unknown as SkinnedMesh).isSkinnedMesh).toBe(false);
  expect(lunges.size).toBe(0);
});

it('bends as it comes down: the hand behind the forearm, not one block', () => {
  const { model, mesh, trunk } = tree();
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  const ends = () => [0, 1].map((top) => {
    const all = Array.from({ length: 24 }, (_, i) => new Vector3().fromBufferAttribute(TREE.getAttribute('position') as never, trunk + i).y > 0.7 === !!top ? drawn(mesh, trunk + i) : undefined).filter((v) => v !== undefined);
    return all.reduce((a, v) => a.add(v), new Vector3()).divideScalar(all.length);
  });
  const TREE = mesh.geometry;
  const slope = () => { const [hand, elbow] = ends(); return Math.atan2(hand.y - elbow.y, hand.x - elbow.x); };
  branchSlap(model, 7, lunges, SLAP_HIT - 0.08);
  const falling = slope();
  branchSlap(model, 7, lunges, 0.2);
  expect(falling - slope()).toBeGreaterThan(0.5); // still up as it falls, whipped down after
});

it("its arm is back at rest before its next blow (cooldown 2.5: 36 ticks, 1.8 s)", () => {
  expect(SLAP_END).toBeLessThanOrEqual(1.8);
});

it('takes each arm in turn for a foe in front, always the right one for a foe behind (the trunk hides the other)', () => {
  const arms = (z: number) => {
    const { model, mesh, trunk } = tree();
    return [1, 2, 3].map((k) => {
      branchSlap(model, 7, new Map([[7, { x: 0.18, z, t: 0 }]]), SLAP_HIT - 0.16);
      const right = middle(mesh, trunk, 24).y > 1.2 ? 'right' : 'left';
      branchSlap(model, 7, new Map(), k);
      return right;
    });
  };
  expect(arms(0.98)).toEqual(['right', 'left', 'right']);
  expect(arms(-0.98)).toEqual(['right', 'right', 'right']);
});
