import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Scene, type ShaderMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { HeavyUnits } from './gravityfx';
import { Nanites } from './zfx';

const at = (im: InstancedMesh, i: number) => {
  const m = new Matrix4();
  im.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
};

it('leaves images of a slowed body, and none once it is no longer slowed', () => {
  const scene = new Scene();
  const heavy = new HeavyUnits(scene);
  const model = new Group();
  model.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const foot = new Vector3();
  for (let i = 0; i < 90; i++) {
    model.position.copy(foot.setX(i * 0.03));
    model.updateMatrixWorld(true);
    heavy.put(1, model, foot, 1.4);
    heavy.step(1 / 30);
  }
  expect(scene.children).toHaveLength(1);
  const past = ((scene.children[0] as Mesh).material as ShaderMaterial).uniforms.uPast.value as Matrix4[];
  const xs = past.map((m) => m.elements[12]);
  expect(new Set(xs).size).toBe(5);
  expect(Math.max(...xs)).toBeLessThanOrEqual(foot.x);
  for (let i = 0; i < 20; i++) heavy.step(1 / 30);
  expect(scene.children).toHaveLength(0);
});

it('keeps the Nuage de nanites within the spell’s reach, on the ground it flies over, leaving in a jet ahead of the caster, and scatters it at the end', () => {
  const scene = new Scene();
  const swarm = new Nanites(scene, (x) => (x > 2 ? 3 : 0));
  const foot = new Vector3();
  const nozzle = new Vector3(0, 1.2, 0);
  const fly = (n: number) => {
    for (let i = 0; i < n; i++) swarm.put(1, foot, 6, 1.5, 1, 0, nozzle, Math.PI / 2), swarm.step(1 / 30, 0);
  };
  fly(10);
  const bodies = scene.children[0] as InstancedMesh;
  const out = Array.from({ length: bodies.count }, (_, i) => at(bodies, i)).filter((p) => p.y > 0);
  expect(out.length).toBeGreaterThan(50);
  for (const p of out) expect(Math.abs(p.x)).toBeLessThan(0.4), expect(p.z).toBeGreaterThan(0);
  fly(150);
  expect(bodies.count).toBeGreaterThan(300);
  for (let i = 0; i < bodies.count; i++) expect(Math.hypot(at(bodies, i).x, at(bodies, i).z)).toBeLessThanOrEqual(6.001);
  for (let i = 0; i < 30; i++) swarm.step(1 / 30, 0);
  expect(bodies.count).toBe(0);
});
