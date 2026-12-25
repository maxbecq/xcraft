import { AnimationClip, AnimationMixer, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { expect, it } from 'vitest';
import { standStill } from './models';

it('a unit at rest holds one standing pose over its feet, only its chest breathing', () => {
  const [hips, spine, arm] = ['Hips', 'Spine02', 'RightArm'].map((name) => Object.assign(new Bone(), { name }));
  hips.position.set(0, 1, 0);
  const body = new Group().add(hips.add(spine.add(arm)));
  body.updateMatrixWorld(true);
  const turn = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a).toArray();
  const clips = [new AnimationClip('idle', 2, [
    new VectorKeyframeTrack('Hips.position', [0, 2], [0.4, 0.5, 0, 0.6, 1, 0.2]), // kneeling, then up and aside
    new QuaternionKeyframeTrack('RightArm.quaternion', [0, 2], [...turn(1), ...turn(0)]),
    new QuaternionKeyframeTrack('Spine02.quaternion', [0, 2], [...turn(0), ...turn(0)]),
  ])];
  standStill(body, clips, 2);
  const mixer = new AnimationMixer(body);
  mixer.clipAction(clips[0]).play();
  for (const dt of [0, 0.8, 0.8]) {
    mixer.update(dt);
    expect(hips.position.toArray().map((v) => +v.toFixed(5))).toEqual([0, 1, 0]);
    expect(arm.quaternion.angleTo(new Quaternion())).toBeLessThan(1e-3);
  }
  expect(spine.quaternion.angleTo(new Quaternion())).toBeCloseTo(0.02, 3);
});
