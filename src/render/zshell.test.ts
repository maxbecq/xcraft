import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Raycaster, SphereGeometry, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { type ZFold } from './zfold';
import { solidPlate, ZShell } from './zshell';

vi.mock('./models', async (load) => ({
  ...(await load<typeof import('./models')>()),
  eggShape: new SphereGeometry(1, 24, 16).scale(0.87, 1.28, 0.87),
  eggPaint: {},
}));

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
    expect(machine.visible).toBe(false);
    expect(run(z, 2, true)).toBe(false);
    z.dispose();
    expect([machine.scale.x, machine.visible]).toEqual([1, true]);
    expect(root.children).toEqual([machine]);
  });
});

describe('a folding walker\'s egg opening (540)', () => {
  /** A fold that keeps the clock it is given. */
  const fold = (log: number[]) => ({ half: 0.5, step: (t: number) => void log.push(t), hull: () => ({ mid: 0.5, wide: 0.2, long: 0.2 }), dispose: () => {} }) as unknown as ZFold;
  /** Its evolution of `total` s, by 0.05 s: the clock its unit's own fold was given, and what was left when it opened and when it was out. */
  const evolve = (total: number, told = total) => {
    const { root, machine } = socle(0);
    const back: number[] = [];
    const z = new ZShell(machine, 0.5, root, 'ground', fold([]), told);
    let opened = NaN, left = total;
    for (; left > -5; left -= 0.05) {
      if (z.opens(Math.max(0, left))) (opened = left), z.unfold(() => fold(back), Math.max(0, left));
      if (!z.step(1 - left / total, left <= 0, 0.05, Math.max(0, left))) break;
    }
    return { back, opened, out: left, visible: machine.visible };
  };

  it('runs its unit\'s fold back, out as the evolution ends', () => {
    for (const total of [40, 7, 3.8]) {
      const { back, opened, out, visible } = evolve(total);
      expect(opened).toBeGreaterThan(1);
      expect(Math.abs(out)).toBeLessThan(0.16);
      expect(back.every((t, i) => !i || t <= back[i - 1])).toBe(true);
      expect(back.at(-1)).toBeCloseTo(0);
      expect(visible).toBe(true);
    }
  });

  it('has its upper plates down in the bowl before the lower ones move, none ever drawn smaller', () => {
    const { root, machine } = socle(0);
    const steel = new MeshStandardMaterial();
    steel.userData.teamColor = true;
    (machine.children[0] as Mesh).material = steel;
    const z = new ZShell(machine, 0.5, root, 'ground', fold([]), 40);
    for (let t = 0; t < 5; t += 0.05) z.step(0.5, false, 0.05, 10);
    z.unfold(() => fold([]), 3);
    const segments = (plates: Object3D[]) => plates.flatMap((h) => h.children[0].children.slice(1)) as Mesh[];
    const low = segments(z.mesh.children.slice(0, 8)), high = segments(z.mesh.children.slice(8));
    expect([low.length, high.length]).toEqual([32, 32]);
    let moving = 0;
    for (let left = 3; left > 0.05; left -= 0.05) {
      z.step(1, false, 0.05, left);
      for (const o of [...low, ...high]) if (o.visible) expect(Math.cbrt(o.matrix.determinant())).toBeGreaterThan(0.89);
      expect(z.mesh.children.every((h) => h.scale.x === 1)).toBe(true);
      if (!low.some((o) => o.visible)) continue;
      moving++;
      const top = Math.max(...high.map((o) => o.geometry.clone().applyMatrix4(o.matrix)).map((g) => (g.computeBoundingBox(), g.boundingBox!.max.y)));
      expect(top).toBeLessThan(0);
    }
    expect(moving).toBeGreaterThan(5);
    expect(z.mesh.children.some((h) => h.visible)).toBe(false);
  });

  it('leaves no foot\'s contact shadow round it: gone as the foot lifts, back as it lands', () => {
    const { root, machine } = socle(0);
    const z = new ZShell(machine, 0.5, root, 'ground', fold([]), 40);
    expect(z.footing(0)).toBe(1);
    for (let t = 0; t < 5; t += 0.05) {
      z.step(0.5, false, 0.05, 10);
      if (t > 1.2) expect(z.footing(0) + z.footing(1)).toBe(0);
    }
    z.unfold(() => fold([]), 3);
    for (let left = 3; left > 0; left -= 0.05) {
      z.step(1, false, 0.05, left);
      if (left > 1) expect(z.footing(0) + z.footing(1)).toBe(0);
    }
    expect(z.footing(0) + z.footing(1)).toBe(2);
  });

  it('ended before its egg was shut, unfolds from where it was', () => {
    const { back, opened, out } = evolve(2, 40);
    expect(opened).toBeLessThanOrEqual(0.001);
    expect(back[0]).toBeLessThan(3);
    expect(back[0]).toBeGreaterThan(2.7);
    expect(out).toBeLessThan(-0.5);
  });
});

describe('a plate of a folding walker\'s egg (540)', () => {
  it('is solid: its outside, its inside, and a rim that closes the two all round', () => {
    const egg = new SphereGeometry(1, 24, 16).toNonIndexed();
    for (const upper of [false, true]) {
      const { geo, edge } = solidPlate(egg, 2, upper);
      // every side of a triangle is met by another one: no gap between the faces and the rim
      const sides = new Map<string, number>();
      for (const g of [geo, edge]) {
        const P = g.attributes.position;
        const key = (v: number) => [P.getX(v), P.getY(v), P.getZ(v)].map((x) => Math.round(x * 1e4) + 0).join();
        for (let t = 0; t < P.count; t += 3)
          for (let j = 0; j < 3; j++) {
            const [a, b] = [key(t + j), key(t + ((j + 1) % 3))];
            if (a !== b) sides.set([a, b].sort().join('|'), (sides.get([a, b].sort().join('|')) ?? 0) + 1);
            const y = P.getY(t + j);
            expect(upper ? y : -y).toBeGreaterThan(-1e-4);
          }
      }
      expect(edge.attributes.position.count).toBeGreaterThan(0);
      expect([...sides.values()].filter((n) => n < 2)).toEqual([]);
    }
  });
});
