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
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  branchSlap(model, 7, lunges, SLAP_HIT - 0.16); // raised
  const up = middle(mesh, trunk, 24);
  branchSlap(model, 7, lunges, 0.16); // landed
  const down = middle(mesh, trunk, 24);
  expect(up.y).toBeGreaterThan(1.9);
  expect(down.x).toBeGreaterThan(1.1);
  expect(down.y).toBeLessThan(1.4);
  const roots = [...Array(trunk).keys()].filter((i) => still.getAttribute('position').getY(i) < 0.3);
  for (const i of roots) expect(drawn(mesh, i).distanceTo(new Vector3().fromBufferAttribute(still.getAttribute('position') as BufferAttribute, i))).toBeLessThan(1e-5);
  branchSlap(model, 7, lunges, SLAP_END);
  expect(mesh.geometry).toBe(still);
  expect((mesh as unknown as SkinnedMesh).isSkinnedMesh).toBe(false);
  expect(lunges.size).toBe(0);
});

it('is a real slap: drawn back, trunk and arm, then past its foe, then straight back to rest', () => {
  const { model, mesh, trunk } = tree();
  const top = [...Array(trunk).keys()].filter((i) => mesh.geometry.getAttribute('position').getY(i) > 1.9);
  const crown = () => top.reduce((m, i) => m.add(drawn(mesh, i)), new Vector3()).divideScalar(top.length).x;
  const lunges = new Map([[7, { x: 1, z: 0, t: 0 }]]);
  const round = () => { const h = middle(mesh, trunk, 24); return Math.atan2(h.z, h.x); }; // 0: on its foe
  branchSlap(model, 7, lunges, 0.36);
  const back = [round(), crown()];
  branchSlap(model, 7, lunges, SLAP_HIT - 0.36);
  const hit = round();
  branchSlap(model, 7, lunges, 0.12);
  const past = [round(), crown()];
  expect(back[0]).toBeLessThan(-0.7);
  expect(back[1]).toBeLessThan(-0.1);
  expect(Math.abs(hit)).toBeLessThan(0.2); // on its foe as the blow lands
  expect(past[0]).toBeGreaterThan(hit + 0.3);
  expect(past[1]).toBeGreaterThan(0.1);
  branchSlap(model, 7, lunges, SLAP_END - SLAP_HIT - 0.13);
  for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) expect(drawn(mesh, i).distanceTo(new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position') as BufferAttribute, i))).toBeLessThan(1e-3);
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
