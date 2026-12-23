import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ZShell } from './zshell';

/** A machine 1 wide and 0.6 tall, its base `y` over the ground. */
function socle(y: number) {
  const root = new Group();
  const machine = new Group();
  const body = new Mesh(new BoxGeometry(1, 0.6, 1), new MeshBasicMaterial());
  body.position.y = 0.3;
  machine.add(body);
  machine.position.y = y;
  root.add(machine);
  return { root, machine };
}
const run = (z: ZShell, s: number, done = false) => {
  let on = true;
  for (let t = 0; t < s; t += 0.05) on = z.step(0.5, done, 0.05);
  return on;
};

describe('the egg of a Z socle evolving (540, 541)', () => {
  it('is less than half as large as one holding the unit unfolded, on the ground', () => {
    const { root, machine } = socle(0);
    const whole = new ZShell(socle(0).machine, 0.5, new Group()).mesh.scale.x;
    const z = new ZShell(machine, 0.5, root, 'ground');
    run(z, 3);
    expect(z.mesh.scale.x).toBeLessThanOrEqual(whole / 2);
    expect(z.mesh.position.y).toBeCloseTo(1.28 * z.mesh.scale.x);
    expect(z.top).toBeCloseTo(2.56 * z.mesh.scale.x);
  });

  it('floats where a flyer flies, however high', () => {
    const { root, machine } = socle(5);
    const z = new ZShell(machine, 0.5, root, 'air');
    run(z, 3);
    expect(z.mesh.position.y).toBeGreaterThan(5);
    expect(z.mesh.position.y).toBeLessThan(5.6);
    expect(z.mesh.position.y - 1.28 * z.mesh.scale.y).toBeGreaterThan(4.5);
  });

  it('keeps the unit clicked as wide as before, and gives it back at its size once open', () => {
    const { root, machine } = socle(0);
    const z = new ZShell(machine, 0.5, root, 'ground');
    run(z, 3);
    root.updateMatrixWorld(true);
    const at = () => new Raycaster(new Vector3(0.45, 5, 0.45), new Vector3(0, -1, 0)).intersectObject(root, true).length;
    expect(at()).toBeGreaterThan(0);
    expect(run(z, 2, true)).toBe(false);
    z.dispose();
    expect(machine.scale.x).toBe(1);
    expect(root.children).toEqual([machine]);
  });
});
