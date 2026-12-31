import { Bone, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Skeleton, SkinnedMesh, Sprite, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { FP } from '../sim/fixed';
import { Effects, effectsRay } from './effects';
import { clawTips } from './units';

it('finds the end of each fore leg, not a vertex its bone hardly carries', () => {
  const bones = ['root', 'fl_low', 'fr_low'].map((name) => Object.assign(new Bone(), { name }));
  bones[1].position.set(-1, 1, 0);
  bones[2].position.set(1, 1, 0);
  bones[0].add(bones[1], bones[2]);
  const g = new BufferGeometry();
  // for each leg: near its joint, its end, then a far one carried mostly by the root
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0.9, 0, -1, 0, 0, -1, -3, 0, 1, 0.9, 0, 1, 0, 0, 1, -3, 0]), 3));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array([1, 1, 1, 2, 2, 2].flatMap((b) => [b, 0, 0, 0])), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 1, 0.2, 1, 1, 0.2].flatMap((w) => [w, 1 - w, 0, 0])), 4));
  const skin = new SkinnedMesh(g);
  skin.add(bones[0]);
  skin.updateMatrixWorld(true);
  skin.bind(new Skeleton(bones));
  expect(clawTips(new Group().add(skin)).map((c) => [c.bone.name, c.vertex])).toEqual([['fl_low', 1], ['fr_low', 4]]);
});

it('a Créature rakes claw marks on a building only, a small burst on a unit (point 578)', () => {
  const isShot = (Effects.prototype as unknown as { isShot(...a: unknown[]): boolean }).isShot;
  for (const building of [true, false]) {
    const drawn: string[] = [];
    const fx = { inView: () => true, struck: () => ({ at: new Vector3(), n: new Vector3(1, 0, 0), size: 0.3, building }), claws: () => drawn.push('claws'), clawHit: () => drawn.push('burst') };
    isShot.call(fx, 'creature', { kind: 'melee' }, new Vector3(), new Vector3(1, 0, 0));
    expect(drawn).toEqual([building ? 'claws' : 'burst']);
  }
});

it("a Créature's burst on a big ground unit stays at its claws' height, the others where they were (point 578)", () => {
  const struck = (Effects.prototype as unknown as { struck(...a: unknown[]): { at: Vector3 } }).struck;
  const height = (tall: number, kind: string, air2 = false) => {
    const lift = air2 ? 2 : 0;
    const fx = { at: (x: number, y: number, up: number) => new Vector3(x, up, y), air: () => lift, top: () => lift + tall, ray: new Raycaster(), scene: new Group(), model: () => undefined };
    const world = { entities: new Map([[1, { id: 1, radius: 512, def: { kind } }]]) };
    return struck.call(fx, { to: 1, x2: 5, y2: 5, air2 }, new Vector3(), new Vector3(5, 0, 5), world).at.y - lift;
  };
  expect(height(1.797, 'unit')).toBeCloseTo(0.65); // the Ankylosaure, 0.99 before
  expect(height(1.152, 'unit')).toBeCloseTo(0.634); // the Serf
  expect(height(1.797, 'unit', true)).toBeCloseTo(0.988);
  expect(height(1.797, 'building')).toBeCloseTo(0.719);
});

it("a Créature's blow is looked for on its target's own view, scaffolding included, and not at all off the screen", () => {
  const struck = (Effects.prototype as unknown as { struck(...a: unknown[]): { at: Vector3 } }).struck;
  const scene = new Group();
  const box = (size: number, parent: Group, x = 0) => {
    const m = new Mesh(new BoxGeometry(size, 4, size), new MeshStandardMaterial());
    m.position.x = x;
    parent.add(m);
    return m;
  };
  const [root, model, ground] = [new Group(), new Group(), new Group()];
  root.position.set(5, 0, 5);
  scene.add(ground.add(new Mesh(new BoxGeometry(100, 0.1, 100), new MeshStandardMaterial())), root.add(model));
  box(1, model);
  scene.updateMatrixWorld(true);
  const other = vi.spyOn(ground.children[0] as Mesh, 'raycast');
  const fx = { at: (x: number, y: number, up: number) => new Vector3(x, up, y), air: () => 0, top: () => 2, ray: new Raycaster(), scene, model: () => model };
  const world = { entities: new Map([[1, { id: 1, radius: FP / 2, def: { kind: 'building' } }]]) };
  const x = () => struck.call(fx, { to: 1, x2: 5, y2: 5 }, new Vector3(0, 0, 5), new Vector3(5, 0, 5), world).at.x;
  expect(x()).toBeCloseTo(4.5); // the model's wall
  box(0.1, root, -0.5); // a pole of its scaffolding, in front of the wall
  scene.updateMatrixWorld(true);
  expect(x()).toBeCloseTo(4.45);
  expect(other).not.toHaveBeenCalled();
  const isShot = (Effects.prototype as unknown as { isShot(...a: unknown[]): boolean }).isShot;
  const off = { inView: () => false, struck: vi.fn() };
  isShot.call(off, 'creature', { kind: 'melee' }, new Vector3(), new Vector3(1, 0, 0));
  expect(off.struck).not.toHaveBeenCalled();
});

it('a blow on a target with a halo (a Sprite) in its model lands on its wall, no crash (points 626 and 627)', () => {
  const struck = (Effects.prototype as unknown as { struck(...a: unknown[]): { at: Vector3 } }).struck;
  const [scene, root] = [new Group(), new Group()];
  root.position.set(5, 0, 5);
  scene.add(root.add(new Sprite(), new Mesh(new BoxGeometry(1, 4, 1), new MeshStandardMaterial())));
  scene.updateMatrixWorld(true);
  const fx = { at: (x: number, y: number, up: number) => new Vector3(x, up, y), air: () => 0, top: () => 2, ray: effectsRay(), scene, model: () => root };
  const world = { entities: new Map([[1, { id: 1, radius: FP / 2, def: { kind: 'building' } }]]) };
  expect(struck.call(fx, { to: 1, x2: 5, y2: 5 }, new Vector3(0, 0, 5), new Vector3(5, 0, 5), world).at.x).toBeCloseTo(4.5);
});

it('the acid is looked for on its building alone, and stains its walls (backlog 730)', () => {
  const corrode = (Effects.prototype as unknown as { corrode(...a: unknown[]): void }).corrode;
  const later: { fn: () => void }[] = [];
  const [scene, root, model] = [new Group(), new Group(), new Group()];
  const ground = new Mesh(new BoxGeometry(100, 0.1, 100), new MeshStandardMaterial());
  root.position.set(5, 0, 5);
  scene.add(ground, root.add(model.add(new Mesh(new BoxGeometry(2, 4, 2), new MeshStandardMaterial()))));
  scene.updateMatrixWorld(true);
  const other = vi.spyOn(ground, 'raycast');
  const fx = { at: (x: number, y: number, up: number) => new Vector3(x / FP, up, y / FP), top: () => 2, ray: effectsRay(), scene, model: (): Group | undefined => model, corrosion: [] as { at: Vector3 }[], later, corrode };
  const b = { id: 1, radius: FP, x: 5 * FP, y: 5 * FP };
  corrode.call(fx, b, new Vector3(0, 0, 5));
  expect(fx.corrosion.length).toBeLessThanOrEqual(12); // a few rays at a time, the rest just after
  while (later.length) later.shift()!.fn();
  expect(other).not.toHaveBeenCalled();
  expect(fx.corrosion.length).toBe(32);
  for (const { at } of fx.corrosion) expect(Math.max(Math.abs(at.x - 5), Math.abs(at.z - 5), at.y - 1)).toBeCloseTo(1);
  corrode.call({ ...fx, model: () => undefined }, b, new Vector3()); // gone or out of sight: nothing to stain
  expect(fx.corrosion.length).toBe(32);
});
