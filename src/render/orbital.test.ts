import { afterEach, expect, test, vi } from 'vitest';
import { type Mesh, Scene, type ShaderMaterial, Vector3 } from 'three';
import { FORCE, Orbitals, orbitalTrial, WAVE, waveFront } from './orbital';
import { ABILITIES } from '../data';

const R = ABILITIES.canonorbital.radius!;
const at = new Vector3(3, 0, 4);
const u = (scene: Scene) => ((scene.children[1] as Mesh).material as ShaderMaterial).uniforms;
const beam = (scene: Scene) => ((scene.children[3] as Mesh).material as ShaderMaterial).uniforms;

afterEach(() => vi.unstubAllGlobals());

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

test('its beam stays under half the zone across; the former effect plays without the trial', () => {
  expect(2 * FORCE.sheath * 2).toBeLessThan(R);
  const key = (v: string | null) => vi.stubGlobal('localStorage', { getItem: () => v });
  key(null);
  expect(orbitalTrial()).toBe(false);
  key('1');
  expect(orbitalTrial()).toBe(true);
});

test('its shock wave runs from the foot past the edge of the zone while still blue, and stays low', () => {
  expect(waveFront(0)).toBe(0);
  expect(waveFront(WAVE.fade[0])).toBeGreaterThan(1);
  expect(waveFront(10)).toBeLessThan(1.35);
  expect(WAVE.high * 1.3).toBeLessThan(0.15); // 1.3: its highest lump
});
