import { Mesh, Scene, ShaderMaterial, Texture, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Fans } from './godfx';

it("a flyer's fan opens from where its gun is now; one without a gun to follow stays as shot", () => {
  (Fans as unknown as { tex: Texture }).tex = new Texture(); // no page to load the smoke in
  const scene = new Scene();
  const fans = new Fans(scene);
  const moved = new Vector3(1, 0, 0);
  const arc = (a: number) => new Vector3(5, 0, a);
  fans.spawn(new Vector3(), arc, 0.5, 0.5, 0.5, undefined, () => moved.clone());
  fans.spawn(new Vector3(), arc, 0.5, 0.5, 0.5);
  const ride = (k: number) => (((scene.children[k] as Mesh).material as ShaderMaterial).uniforms.uRide!.value as Vector3).toArray();
  expect([ride(0), ride(1)]).toEqual([[1, 0, 0], [0, 0, 0]]);
  moved.set(0, 0.5, -2);
  fans.step(0.1);
  expect([ride(0), ride(1)]).toEqual([[0, 0.5, -2], [0, 0, 0]]);
});
