import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NodeIO, type Node } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Group, Mesh, Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { insectLegs, legRig, scuttle, spiderBeats, stepGait, type InsectLeg } from './gait';
import type { View } from './views';

/** The Drone's model as the game stands it: 1.65 times its file's size. */
async function drone(): Promise<Object3D> {
  await MeshoptDecoder.ready;
  const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read('public/models/drone-meshy.glb')).getRoot();
  const build = (n: Node): Object3D => {
    const at = n.getMesh()?.listPrimitives()[0].getAttribute('POSITION');
    const o = at ? new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: at.getCount() }, (_, i) => at.getElement(i, [])).flat()), 3))) : new Object3D();
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    o.quaternion.fromArray(n.getRotation());
    o.scale.fromArray(n.getScale());
    for (const c of n.listChildren()) o.add(build(c));
    return o;
  };
  const model = new Object3D(), scene = new Group();
  scene.scale.setScalar(1.65);
  model.add(scene);
  for (const n of root.listScenes()[0].listChildren()) scene.add(build(n));
  return model;
}

// The Drone on its eight legs (745): at its own pace (3.36 tiles a second), turning, then standing.
it('walks, turns and stands with its feet planted, none sliding, under the ground nor over it', async () => {
  const root = new Object3D(), model = await drone();
  root.add(model);
  root.updateMatrixWorld(true);
  const insect = insectLegs(model)!;
  expect(insect).toHaveLength(8);
  for (const l of insect) l.ik = legRig(l, model, 0.45);
  spiderBeats(insect);
  const r = Math.max(...insect.map((l) => Math.hypot(l.ik!.home.x, l.ik!.home.z)));
  const v = { root, model, limbs: { insect }, gait: { x: 0, z: 0, phase: 0, cycle: 1, hip: 0.14, crouch: 0.02, speed: 0, stride: 0.3, turn: { yaw: 0, r, share: 0 } } } as unknown as View;
  const sole = new Map(insect.map((l) => [l, l.shin!.worldToLocal(model.localToWorld(l.ik!.home.clone()))]));
  const down = new Map<InsectLeg, Vector3>();
  const p = new Vector3(), dt = 1 / 60;
  let [slip, low, high, held, steps] = [0, 0, 0, 8, 0];
  const frame = (speed: number, turn: number) => {
    model.rotation.y += turn * dt;
    root.position.x += Math.sin(model.rotation.y) * speed * dt;
    root.position.z += Math.cos(model.rotation.y) * speed * dt;
    stepGait(v, dt);
    model.position.y += ((speed ? -0.02 : 0) - model.position.y) * 0.4;
    scuttle(v, dt, speed > 0, true, () => 0);
    root.updateMatrixWorld(true);
    held = Math.min(held, insect.filter((l) => !l.hop).length);
    for (const l of insect) {
      let least = Infinity;
      l.shin!.traverse((m) => {
        const at = m instanceof Mesh && m.geometry.getAttribute('position');
        for (let i = 0; at && i < at.count; i++) least = Math.min(least, p.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).y);
      });
      low = Math.min(low, least);
      if (l.hop) {
        down.delete(l);
        continue;
      }
      high = Math.max(high, least);
      const foot = l.shin!.localToWorld(sole.get(l)!.clone()), from = down.get(l);
      if (from) slip = Math.max(slip, Math.hypot(foot.x - from.x, foot.z - from.z));
      else down.set(l, foot), steps++;
    }
  };
  for (const [n, speed, turn] of [[30, 0, 0], [120, 3.36, 0], [40, 0, 0], [60, 3.36, 2], [30, 0, 9], [60, 0, 0], [60, 1.2, 0], [60, 0, 0]]) for (let i = 0; i < n; i++) frame(speed, turn);
  expect(steps).toBeGreaterThan(40);
  expect(slip).toBeLessThan(0.03);
  expect(low).toBeGreaterThan(-0.01);
  expect(high).toBeLessThan(0.012);
  expect(held).toBeGreaterThanOrEqual(3);
  // stands as modelled, all eight feet home
  for (const l of insect) expect(l.hop).toBeUndefined(), expect(l.ik!.at.distanceTo(model.localToWorld(l.ik!.home.clone()))).toBeLessThan(0.015);
});
