import { expect, test } from 'vitest';
import { type Mesh, Scene, type ShaderMaterial, Vector3 } from 'three';
import { FORCE, Orbitals, WAVE, waveFront } from './orbital';
import { ABILITIES } from '../data';
import { buildMap, DEFAULT_MAP, MAPS } from '../maps';
import { bumpAt, bumpsAt } from '../terrain';

const R = ABILITIES.canonorbital.radius!;
const at = new Vector3(3, 0, 4);
const u = (scene: Scene) => ((scene.children[1] as Mesh).material as ShaderMaterial).uniforms;
const beam = (scene: Scene) => ((scene.children[3] as Mesh).material as ShaderMaterial).uniforms;

test('the Canon orbital shows the zone it strikes, no more once it has struck, and leaves nothing behind', () => {
  const scene = new Scene();
  const o = new Orbitals(scene, () => 0);
  const shot = {};
  for (let left = 3.6; left > 0; left -= 0.05) {
    o.aim(shot, at, R, left, 3.6);
    o.step(0.05);
  }
  expect(scene.children).toHaveLength(6);
  expect(u(scene).uR.value).toBe(R);
  expect(u(scene).uAim.value).toBe(1);
  o.land(at, R);
  o.step(0.05);
  expect(scene.children).toHaveLength(6); // the same shot, not a second one
  expect(u(scene).uAim.value).toBe(0);
  expect(beam(scene).uK.value).toBe(1);
  for (let t = 0; t < 9.2; t += 0.05) o.step(0.05);
  expect(scene.children).toHaveLength(0);
});

test('an order gone with no shot seen fades away', () => {
  const scene = new Scene();
  const o = new Orbitals(scene, () => 0);
  const shot = {};
  o.aim(shot, at, R, 2, 3.6);
  o.step(0.1);
  for (let i = 0; i < 10; i++) o.step(0.1);
  expect(scene.children).toHaveLength(0);
});

test('the warm-up gets one mesh of each kind it draws, and leaves no shot behind', () => {
  const scene = new Scene();
  const o = new Orbitals(scene, () => 0);
  const samples = o.samples();
  expect(scene.children).toHaveLength(0);
  o.aim({}, at, R, 1, 3);
  const frag = (m: unknown) => ((m as Mesh).material as ShaderMaterial).fragmentShader;
  expect(samples.map(frag)).toEqual(scene.children.map(frag));
  expect(samples.every((m) => m.userData.keep)).toBe(true);
});

test('its beam stays under half the zone across', () => {
  expect(2 * FORCE.sheath * 2).toBeLessThan(R);
});

test('its shock wave runs from the foot past the edge of the zone while still blue, and stays low', () => {
  expect(waveFront(0)).toBe(0);
  expect(waveFront(WAVE.fade[0])).toBeGreaterThan(1);
  expect(waveFront(10)).toBeLessThan(1.35);
  expect(WAVE.high * 1.3).toBeLessThan(0.15); // 1.3: its highest lump
});

test('its zone lies over the ground as drawn, bumps included, so that nothing cuts its rim', () => {
  const [map, scene] = [buildMap(MAPS[DEFAULT_MAP]), new Scene()];
  new Orbitals(scene, () => 0, (x, z) => bumpsAt(map, x, z)).aim({}, new Vector3(20, 0, 20), R, 2, 3.6);
  const p = (scene.children[1] as Mesh).geometry.getAttribute('position');
  for (let i = 0; i < p.count; i += 7) {
    const [x, z] = [20 + p.getX(i), 20 + p.getZ(i)];
    expect(p.getY(i)).toBeCloseTo(bumpsAt(map, x, z) + 0.04, 5);
  }
  for (const [x, z] of [[20, 20], [21, 22], [23, 19]]) expect(bumpsAt(map, x, z)).toBeCloseTo(bumpAt(map, x, z), 9);
  expect(bumpsAt(map, 20.5, 20.5)).toBeCloseTo((bumpAt(map, 20, 20) + bumpAt(map, 21, 21)) / 2, 9);
});
