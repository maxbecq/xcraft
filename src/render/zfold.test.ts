import { Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FOLD, slice, ZFold } from './zfold';

const area = (g: ReturnType<typeof slice>) => {
  const P = g.getAttribute('position'), a = new Vector3(), b = new Vector3(), c = new Vector3();
  let sum = 0;
  for (let i = 0; i < P.count; i += 3) sum += b.fromBufferAttribute(P, i + 1).sub(a.fromBufferAttribute(P, i)).cross(c.fromBufferAttribute(P, i + 2).sub(a)).length() / 2;
  return sum;
};

describe('a walker folding itself up for its egg (540)', () => {
  it('cuts a hull clean: every slice within its cuts, nothing lost', () => {
    const box = new BoxGeometry(1, 1, 3);
    const cuts = [-Infinity, -0.4, 0.5, Infinity];
    const parts = [0, 1, 2].map((i) => slice(box, new Matrix4(), cuts[i], cuts[i + 1]));
    parts.forEach((g, i) => {
      const P = g.getAttribute('position');
      for (let k = 0; k < P.count; k++) (expect(P.getZ(k)).toBeGreaterThanOrEqual(cuts[i] - 1e-6), expect(P.getZ(k)).toBeLessThanOrEqual(cuts[i + 1] + 1e-6));
    });
    expect(parts.reduce((sum, g) => sum + area(g), 0)).toBeCloseTo(14, 4); // 4 sides of 3, 2 ends of 1
  });

  it('ends no longer than its middle, its gun in, and gives the unit back as it was', () => {
    const machine = new Group(), frame = new Group();
    machine.add(frame);
    const hull = new Mesh(new BoxGeometry(1, 0.6, 3), new MeshBasicMaterial());
    hull.position.y = 1;
    const gun = new Group();
    Object.assign(gun.userData, { mounted: true, yawMost: 0 });
    // a turret on its back, its gun reaching over the snout
    const turret = new Group();
    turret.userData.mounted = true;
    turret.position.set(0, 1.3, 0.2);
    const barrel = new Mesh(new BoxGeometry(0.8, 0.4, 1.6), new MeshBasicMaterial());
    barrel.position.set(0, 0.2, 0.4);
    turret.add(barrel);
    gun.position.set(0, 1, 1.5);
    gun.add(new Mesh(new BoxGeometry(0.1, 0.1, 1), new MeshBasicMaterial()));
    frame.add(hull, gun, turret);
    const legs = [-1, 1].map((side) => {
      const o = new Group(), shin = new Group();
      o.name = `zleg_0_${side < 0 ? 'l' : 'r'}`;
      o.position.set(side * 0.5, 0.7, 0.5);
      shin.position.set(side * 0.5, 0, 0.2);
      const foot = new Mesh(new BoxGeometry(0.1, 0.7, 0.1), new MeshBasicMaterial());
      foot.position.y = -0.35;
      frame.add(o.add(shin.add(foot)));
      return { o, shin, pair: 0, plant: () => {}, ik: { hip: o.position.clone(), l1: 0.5, l2: 0.7, qf: new Quaternion(), qs: new Quaternion(), at: new Vector3() } };
    });
    const before = frame.children.length;
    const f = new ZFold(machine, legs);
    // on its way down, its turret goes in through the roof, never out of the hull's sides nor its belly
    f.step(FOLD.sink[1] - 0.01, 1, 1);
    machine.updateMatrixWorld(true);
    const box = new Box3().setFromObject(turret).translate(new Vector3(0, -machine.position.y, 0));
    expect(box.max.y).toBeLessThan(1.3);
    expect(box.min.y).toBeGreaterThan(0.7);
    expect(box.max.x).toBeLessThan(0.5);
    f.step(FOLD.hull[1], 1, 1);
    machine.updateMatrixWorld(true);
    let long = 0;
    const p = new Vector3();
    machine.traverseVisible((o) => {
      if (!(o instanceof Mesh)) return;
      const P = o.geometry.getAttribute('position');
      for (let i = 0; i < P.count; i++) long = Math.max(long, Math.abs(p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).z));
    });
    expect(gun.visible || turret.visible).toBe(false);
    expect(long).toBeLessThan(0.9);
    f.dispose();
    expect(frame.children.length).toBe(before);
    expect(hull.visible && gun.visible && turret.visible).toBe(true);
    expect([turret.position.toArray(), turret.scale.x]).toEqual([[0, 1.3, 0.2], 1]);
    expect([gun.position.z, machine.position.y, legs[0].o.position.x]).toEqual([1.5, 0, -0.5]);
  });
});
