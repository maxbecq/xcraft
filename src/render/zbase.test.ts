import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NodeIO, type Node } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Box3, Group, Matrix4, Mesh, Object3D, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { insectLegs, legRig, tuckLeg } from './gait';
import { ZBase } from './zbase';

/** The Drone's model as the game stands it: 1.65 times its file's size. */
async function drone(): Promise<Group> {
  await MeshoptDecoder.ready;
  const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read('public/models/drone-meshy.glb')).getRoot();
  const build = (n: Node): Object3D => {
    const p = n.getMesh()?.listPrimitives()[0];
    const g = new BufferGeometry();
    if (p) {
      const a = p.getAttribute('POSITION')!;
      g.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [])).flat()), 3));
      g.setIndex(Array.from(p.getIndices()!.getArray()!));
    }
    const o = p ? new Mesh(g) : new Object3D();
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    o.quaternion.fromArray(n.getRotation());
    o.scale.fromArray(n.getScale());
    for (const c of n.listChildren()) o.add(build(c));
    return o;
  };
  const g = new Group(), scene = new Group();
  scene.scale.setScalar(1.65);
  g.add(scene);
  for (const n of root.listScenes()[0].listChildren()) scene.add(build(n));
  // its legs drawn into its hull, as units.ts tuckLegs does before it unfolds
  g.updateMatrixWorld(true);
  const legs = insectLegs(g)!;
  for (const l of legs) l.ik = legRig(l, g);
  const middle = legs.reduce((sum, l) => sum + l.ik!.hip.z, 0) / legs.length;
  for (const l of legs) tuckLeg(l, 1, middle);
  return g;
}
describe('the Drone unfolding into a base (681)', () => {
  // The user 28/12: « ne doit pas se faire pas gonflement ou étirement, mais par un processus mécanique ».
  it.each([2, 3, 4, 5])('moves rigid pieces only and floors a footprint of %i tiles', async (size) => {
    const d = await drone(), half = size * 0.47, base = new ZBase(d, half);
    const sizes = (o: Object3D) => new Vector3().setFromMatrixScale(o.matrixWorld);
    const drawn: Mesh[] = [];
    d.updateWorldMatrix(true, true);
    d.traverse((o) => o instanceof Mesh && sizes(o).x > 0 && drawn.push(o));
    const rest = drawn.map(sizes);
    let worst = 0;
    for (let t = 0; t < base.length; t += 1 / 30) {
      base.step(t);
      d.updateWorldMatrix(true, true);
      drawn.forEach((o, i) => {
        // Neither scaled nor sheared: its three axes as long as at rest and still square to each other.
        const s = sizes(o), e = new Matrix4().copy(o.matrixWorld).elements;
        const [x, y, z] = [0, 4, 8].map((c) => new Vector3(e[c], e[c + 1], e[c + 2]).normalize());
        worst = Math.max(worst, ...s.divide(rest[i]).toArray().map((k) => Math.abs(k - 1)), Math.abs(x.dot(y)), Math.abs(y.dot(z)), Math.abs(x.dot(z)));
      });
    }
    expect(drawn.length).toBeGreaterThan(40);
    expect(worst).toBeLessThan(0.01);
    base.step(base.length);
    d.updateWorldMatrix(true, true);
    const ray = new Raycaster(), n = 37;
    let hit = 0;
    for (let i = 0; i < n * n; i++) {
      ray.set(new Vector3((((i % n) + 0.5) / n - 0.5) * 2 * half, 3, ((Math.floor(i / n) + 0.5) / n - 0.5) * 2 * half), new Vector3(0, -1, 0));
      if (ray.intersectObject(d, true).length) hit++;
    }
    expect(hit / n / n).toBeGreaterThan(0.9); // the rest: the joints between the plates
    const box = new Box3().setFromObject(d);
    for (const k of [box.max.x, box.max.z, -box.min.x, -box.min.z]) expect(k).toBeCloseTo(half, 1);
    // The user 28/12: « que la cabine se divise en quatre grandes structures avec des bras qui viennent les poser plus loin »: one at each corner.
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      let top = 0;
      for (let i = 0; i < 25; i++) {
        ray.set(new Vector3(x * (half - 0.02 - (i % 5) * 0.05), 3, z * (half - 0.02 - Math.floor(i / 5) * 0.09)), new Vector3(0, -1, 0));
        top = Math.max(top, ray.intersectObject(d, true)[0]?.point.y ?? 0);
      }
      expect(top, `corner ${x} ${z}`).toBeGreaterThan(0.2);
    }
    for (const n of ['ztourelle', 'zleg_0_l', 'zleg_3_r']) expect(new Box3().setFromObject(d.getObjectByName(n)!).max.y, n).toBeLessThan(0.03); // the machine down its hatch
  });
});
