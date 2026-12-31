import { expect, it } from 'vitest';
import { Scene, Vector3 } from 'three';
import { CameraRig, screenToGround, TOUCH_VIEW } from '../camera';
import { SkyBeam, skyPool, skyShaft } from './skybeam';

it('an Obélisque’s shaft comes down from the sky to its site, stands, and is gone once built (Adrien 22/12, backlog 547)', () => {
  const scene = new Scene();
  const beam = new SkyBeam(scene, 3, 1, 5, skyShaft(), skyPool());
  const [shaft] = scene.children;
  beam.step(0.1);
  expect(shaft.position.y).toBeGreaterThan(20);
  for (let i = 0; i < 20; i++) beam.step(0.05);
  expect(shaft.position.toArray()).toEqual([3, 1, 5]);
  beam.live = false;
  let frames = 0;
  while (beam.step(0.05)) frames++;
  expect(frames).toBeGreaterThan(5);
  expect(scene.children).toHaveLength(0);
});

/** The shaft as drawn by the game's camera, its site `up` of the way up the screen (0 its bottom edge, 1 its top). */
function drawn(size: number, view: number, aspect: number, up: number, frames = 40) {
  const scene = new Scene();
  const rig = new CameraRig(size, size);
  rig.viewHeight = view;
  rig.lookAt(size / 2, size / 2);
  rig.update(aspect);
  const g = screenToGround(0, (up - 0.5) * view);
  const beam = new SkyBeam(scene, size / 2 + g.x, 0, size / 2 + g.z, skyShaft(), skyPool());
  for (let i = 0; i < frames; i++) beam.step(0.05);
  const [shaft] = scene.children;
  shaft.onBeforeRender(null as never, null as never, rig.camera, null as never, null as never, null as never);
  const end = shaft.position.clone().add(new Vector3(0, shaft.scale.y, 0));
  return { lit: shaft.scale.x, foot: shaft.position.clone().project(rig.camera).y / 2 + 0.5, top: end.project(rig.camera).y / 2 + 0.5 };
}

it.each([
  ['his picture: a phone zoomed out, the site low on the screen', 96, TOUCH_VIEW.max, 0.46, 0.24],
  ['a phone zoomed in all the way', 96, TOUCH_VIEW.min, 2, 0.3],
  ['a computer, the usual view', 96, 17, 1.78, 0.5],
  ['a computer zoomed out to the whole map', 128, new CameraRig(128, 128).overview(1.78), 1.78, 0.05],
])('an Obélisque’s shaft leaves by the top of the screen (backlog 689): %s', (_, size, view, aspect, up) => {
  const s = drawn(size, view, aspect, up);
  expect(s.foot).toBeCloseTo(up);
  expect(s.lit).toBe(1);
  expect(s.top).toBeGreaterThan(1);
});

it.each([
  ['a computer', 17, 1.78, -0.2, -0.5],
  ['a phone zoomed out all the way', TOUCH_VIEW.max, 0.46, -0.1, -0.4],
])('an Obélisque’s shaft is whole while its tip shows, gone once its site is off below the screen (backlog 740): %s', (_, view, aspect, tipShows, off) => {
  expect(drawn(96, view, aspect, tipShows).lit).toBe(1);
  expect(drawn(96, view, aspect, off).lit).toBeLessThan(0.01);
});

it('an Obélisque’s shaft does not cross the screen either while it falls on a site off below it (backlog 740)', () => {
  expect(drawn(96, 17, 1.78, -0.6, 4).lit).toBeLessThan(0.01);
});
