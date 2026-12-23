import { InstancedBufferAttribute, Mesh, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Streaks } from './streaks';

it("a flyer's beam starts where its gun is now, its end and any other beam's start left where they were", () => {
  const streaks = new Streaks(4);
  const scene = new Scene().add(streaks.mesh);
  const moved = new Vector3();
  const [from, to] = [new Vector3(1, 2, 3), new Vector3(9, 0, 3)];
  streaks.spawn(0xffffff, from, to, 0, 1, 0, 0.1, 1, 0, () => moved);
  streaks.spawn(0xffffff, from, to, 0, 1, 0, 0.1, 1);
  moved.set(0, 0.5, -2);
  streaks.update(0.1);
  const { aTail, aHead } = (scene.children[0] as Mesh).geometry.attributes as Record<string, InstancedBufferAttribute>;
  expect([...(aTail.array as Float32Array)].slice(0, 3)).toEqual([1, 2.5, 1]);
  expect([...(aTail.array as Float32Array)].slice(4, 7)).toEqual([1, 2, 3]);
  expect([...(aHead.array as Float32Array)].slice(0, 6)).toEqual([9, 0, 3, 9, 0, 3]);
});
