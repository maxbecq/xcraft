import { expect, it } from 'vitest';
import { Scene, Vector3 } from 'three';
import type { Entity } from '../sim/world';
import { marksOf } from './marks';
import { Wakes } from './wake';

it('the Transporteur’s Boost and the Nain’s leap have no badge, the others’ boosts keep theirs (Adrien 22/12, backlog 535 and 549)', () => {
  const boosted = (type: string) => marksOf({ type, boost: 40, invuln: 0, def: { kind: 'unit' } } as Entity).length;
  expect([boosted('transporteur'), boosted('nain'), boosted('drone')]).toEqual([0, 0, 1]);
});

it('an engine’s wake lasts while it blows, burns out after, and its strip serves the next one', () => {
  const scene = new Scene();
  const wakes = new Wakes(scene);
  const shown = () => scene.children.filter((m) => m.visible).length;
  const run = (blow: boolean, frames: number) => {
    for (let i = 0; i < frames; i++) {
      if (blow) wakes.blow('1:0', new Vector3(i * 0.1, 1, 0), new Vector3(-1, 0, 0), 0.2, 1);
      wakes.step(1 / 30);
    }
  };
  expect(shown()).toBe(0);
  run(true, 60);
  expect(shown()).toBe(1);
  run(false, 30);
  expect(shown()).toBe(0);
  run(true, 2);
  expect([shown(), scene.children.length]).toEqual([1, 1]);
});
