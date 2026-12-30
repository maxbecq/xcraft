// @ts-expect-error node types are not in the app's tsconfig
import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { BAKED, BAKEDS, type BakedBones, loadBaked } from './bakedbones';
import { branchGrow, branchGrown, branchSlap, SHOT_HIT, SLAP_END, SLAP_HIT, treeShot } from './branchslap';

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(new Uint8Array(readFileSync(`public/models/${url.split('/').pop()}`))));
  await loadBaked();
  await loadBaked('protecteur');
  vi.unstubAllGlobals();
});
const tree = () => {
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)).setAttribute('skinIndex', new BufferAttribute(new Uint8Array(12), 4));
  const mesh = new Mesh(g, new MeshStandardMaterial());
  return { mesh: mesh as unknown as SkinnedMesh, model: new Group().add(mesh) };
};
/** Where the bone `i`'s middle is drawn. */
const at = (mesh: SkinnedMesh, i: number) => new Vector3().fromArray(BAKED!.centre, i * 3).applyMatrix4((mesh.skeleton as BakedBones).bones[i].matrixWorld);
const hand = () => [...Array(BAKED!.os).keys()].filter((i) => BAKED!.centre[i * 3 + 1] < 2.6).reduce((a, b) => (Math.abs(BAKED!.centre[b * 3]) > Math.abs(BAKED!.centre[a * 3]) ? b : a));

it.each([[0, 1], [1, 0], [-1, 0], [0.7, 0.7]])('lands its hand on its foe on the tick of the blow, its roots still (foe %d, %d)', (x, z) => {
  const { mesh, model } = tree(), lunges = new Map([[7, { x, z, t: 0 }]]);
  branchSlap(model, 7, lunges, SLAP_HIT);
  const h = at(mesh, hand());
  expect(Math.hypot(h.x, h.z)).toBeGreaterThan(1.2);
  expect(Math.abs(Math.atan2(h.x * z - h.z * x, h.x * x + h.z * z))).toBeLessThan(0.45);
  for (let i = 0; i < BAKED!.os; i++) if (BAKED!.centre[i * 3 + 1] < 0.15) expect(at(mesh, i).distanceTo(new Vector3().fromArray(BAKED!.centre, i * 3))).toBeLessThan(0.02);
});

it('is drawn back first, then the shared still tree again', () => {
  const { mesh, model } = tree(), lunges = new Map([[7, { x: 0, z: 1, t: 0 }]]);
  branchSlap(model, 7, lunges, 0.38);
  expect(at(mesh, hand()).z).toBeLessThan(0);
  branchSlap(model, 7, lunges, SLAP_END - 0.38 - 1e-6);
  const m = (mesh.skeleton as BakedBones).m;
  for (let i = 0; i < BAKED!.os; i++) expect(at(mesh, i).distanceTo(new Vector3().fromArray(BAKED!.centre, i * 3))).toBeLessThan(0.05);
  expect(m[15]).toBe(1);
  branchSlap(model, 7, lunges, 0.01);
  expect(mesh.isSkinnedMesh).toBe(false);
  expect(lunges.size).toBe(0);
});

it('is at rest before its next blow (cooldown 2.5: 36 ticks, 1.8 s)', () => {
  expect(SLAP_END).toBeLessThanOrEqual(1.8);
});

it('grows from a shoot to its still shape while it is built, then is the shared tree again, able to slap', () => {
  const { mesh, model } = tree();
  const off = () => Math.max(...[...Array(BAKED!.os).keys()].map((i) => at(mesh, i).distanceTo(new Vector3().fromArray(BAKED!.centre, i * 3))));
  expect(branchGrow(model, 0)).toBe(true);
  expect(off()).toBeGreaterThan(1);
  branchGrow(model, 1);
  expect(off()).toBeLessThan(0.1); // the widest a root's end under the ground, 0.077
  branchGrown(model);
  expect(mesh.isSkinnedMesh).toBe(false);
  branchGrown(model); // twice: nothing left to do
  branchSlap(model, 7, new Map([[7, { x: 0, z: 1, t: 0 }]]), 0.38);
  expect(mesh.isSkinnedMesh).toBe(true);
});

it('grows without its creepers, out near the end, its own geometry back once built', () => {
  const [x, y, z] = BAKED!.tard![0], g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([x, y, z, x, y, z, x, y, z, 9, 9, 9, 9, 8, 9, 8, 9, 9]), 3)).setAttribute('skinIndex', new BufferAttribute(new Uint8Array(24), 4)).setIndex([0, 1, 2, 3, 4, 5]);
  const mesh = new Mesh(g, new MeshStandardMaterial()), model = new Group().add(mesh);
  branchGrow(model, 0.5);
  expect([...mesh.geometry.index!.array]).toEqual([3, 4, 5]);
  branchGrow(model, 0.95);
  expect(mesh.geometry).toBe(g);
  branchGrow(model, 0.5);
  branchGrown(model);
  expect(mesh.geometry).toBe(g);
});

it.each([[0, -1], [0.45, -0.9], [-0.45, -0.9]])('turns on its roots for a foe behind, no jump on the way, home at the end (foe %d, %d)', (x, z) => {
  const { mesh, model } = tree(), lunges = new Map([[7, { x, z, t: 0 }]]), root = [...Array(BAKED!.os).keys()].reduce((a, b) => (Math.hypot(BAKED!.centre[b * 3], BAKED!.centre[b * 3 + 2]) > Math.hypot(BAKED!.centre[a * 3], BAKED!.centre[a * 3 + 2]) && BAKED!.centre[b * 3 + 1] < 0.15 ? b : a));
  const still = new Vector3().fromArray(BAKED!.centre, root * 3), step = 1 / 60;
  let last = still.clone(), far = 0;
  for (let t = step; t < SLAP_END - step; t += step) {
    branchSlap(model, 7, lunges, step);
    const now = at(mesh, root);
    expect(now.distanceTo(last)).toBeLessThan(0.12);
    far = Math.max(far, now.distanceTo(still));
    if (Math.abs(t - SLAP_HIT) < step / 2) {
      const h = at(mesh, hand());
      expect(Math.abs(Math.atan2(h.x * z - h.z * x, h.x * x + h.z * z))).toBeLessThan(0.45);
    }
    last = now;
  }
  expect(far).toBeGreaterThan(0.2);
  expect(last.distanceTo(still)).toBeLessThan(0.02);
});

/** The Protecteur's bones: where the bone `i`'s middle is drawn, and its highest bone, the spire's top. */
const spot = (mesh: SkinnedMesh, i: number) => new Vector3().fromArray(BAKEDS.protecteur!.centre, i * 3).applyMatrix4((mesh.skeleton as BakedBones).bones[i].matrixWorld);
const top = () => [...Array(BAKEDS.protecteur!.os).keys()].reduce((a, b) => (BAKEDS.protecteur!.centre[b * 3 + 1] > BAKEDS.protecteur!.centre[a * 3 + 1] ? b : a));

it('throws its thorns when its file says its spire is thrown', () => expect(BAKEDS.protecteur!.coup).toBe(SHOT_HIT));

it.each([[0, 1], [1, 0], [-1, 0], [0.7, -0.7]])('the Protecteur draws its spire back from its foe, then throws it at it, its roots still (foe %d, %d)', (x, z) => {
  const { mesh, model } = tree(), lunges = new Map([[7, { x, z, t: 0 }]]), b = BAKEDS.protecteur!, i = top(), rest = new Vector3().fromArray(b.centre, i * 3);
  const towards = () => spot(mesh, i).sub(rest).dot(new Vector3(x, 0, z).normalize());
  treeShot(model, 7, lunges, 0.46);
  expect(towards()).toBeLessThan(-0.2);
  treeShot(model, 7, lunges, SHOT_HIT + 0.14 - 0.46);
  expect(towards()).toBeGreaterThan(0.4);
  expect(Math.abs(spot(mesh, i).sub(rest).dot(new Vector3(z, 0, -x).normalize()))).toBeLessThan(0.05);
  for (let k = 0; k < b.os; k++) if (b.centre[k * 3 + 1] < 0.15) expect(spot(mesh, k).distanceTo(new Vector3().fromArray(b.centre, k * 3))).toBeLessThan(0.06);
});

it('the Protecteur throws at the pace its volley was set to, then is the shared still tree again', () => {
  const { mesh, model } = tree(), lunges = new Map([[7, { x: 0, z: 1, t: 0, k: 0.9 }]]), i = top(), rest = new Vector3().fromArray(BAKEDS.protecteur!.centre, i * 3);
  treeShot(model, 7, lunges, (SHOT_HIT + 0.14) * 0.9);
  expect(spot(mesh, i).z - rest.z).toBeGreaterThan(0.4);
  treeShot(model, 7, lunges, 2);
  expect(mesh.isSkinnedMesh).toBe(false);
  expect(lunges.size).toBe(0);
});
