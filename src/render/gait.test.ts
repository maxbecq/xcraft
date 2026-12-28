import { BoxGeometry, Mesh, Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { legRig, stepGait, strideApart, walk, type InsectLeg } from './gait';
import type { View } from './views';

/** A leg whose foot rests at z, stepping round it, `deep` long either way. */
const leg = (pair: number, side: number, z: number, deep = 0.2) =>
  ({ pair, side, ik: { home: { z }, root: { z: 0 }, gather: 0, deep } }) as unknown as InsectLeg;

it('caps the stride at what keeps two neighbouring feet apart, the closest pair deciding', () => {
  const legs = [leg(0, 1, 2), leg(1, 1, 1), leg(2, 1, 0.1), leg(0, -1, 2), leg(1, -1, 1), leg(2, -1, 0)];
  // One foot half a stride back, its neighbour half a stride ahead: 0.9 between their spots, 0.2 of each foot.
  expect(strideApart(legs)).toBeCloseTo(0.5);
});

it('never stops a walker whose feet already overlap at rest', () => {
  expect(strideApart([leg(0, 1, 0.1), leg(1, 1, 0)])).toBeGreaterThan(0);
});

it('draws a planted foot where it stands from the very frame it lands, all along its stance', () => {
  const root = new Object3D(), model = new Object3D();
  root.add(model);
  const limb = (o: Object3D, to: Vector3) => {
    o.add(new Mesh(new BoxGeometry(0.02, 0.02, to.length()).lookAt(to).translate(to.x / 2, to.y / 2, to.z / 2)));
    return o;
  };
  const insect = [0, 1].map((group) => {
    const side = group ? 1 : -1;
    const o = limb(new Object3D(), new Vector3(side * 0.3, 0.2, 0)), shin = limb(new Object3D(), new Vector3(side * 0.2, -0.6, 0));
    o.position.set(side * 0.1, 0.4, 0);
    shin.position.set(side * 0.3, 0.2, 0);
    o.add(shin);
    model.add(o);
    return { o, shin, side, group, pair: 0 } as InsectLeg;
  });
  root.updateMatrixWorld(true);
  for (const l of insect) l.ik = legRig(l, model, 0);
  const v = { root, model, limbs: { insect }, gait: { x: 0, z: 0, phase: 0, cycle: 1, hip: 0.4, crouch: 0, speed: 1, stride: 0.3 } } as unknown as View;
  walk(v, 0, false, true);
  const soles = insect.map((l) => l.shin!.worldToLocal(l.ik!.at.clone()));
  let landed = 0;
  for (let i = 0; i < 120; i++) {
    const was = insect.map((l) => l.ik!.swing);
    root.position.z += 1 / 60;
    stepGait(v, 1 / 60);
    walk(v, 1 / 60, true, true);
    root.updateMatrixWorld(true);
    insect.forEach((l, n) => {
      if (l.ik!.swing) return;
      if (was[n]) landed++;
      expect(l.shin!.localToWorld(soles[n].clone()).distanceTo(l.ik!.at)).toBeLessThan(1e-5);
    });
  }
  expect(landed).toBeGreaterThan(2);
});
