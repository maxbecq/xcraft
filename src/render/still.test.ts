import { AnimationClip, AnimationMixer, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { expect, it } from 'vitest';
import { CLIP, standStill, standUpright } from './models';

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

it('the Serf at rest stands on two feet side by side, back straight, his old stance kept for his blows', () => {
  const [hips, spine, neck, left, right] = ['Hips', 'Spine', 'neck', 'LeftUpLeg', 'RightUpLeg'].map((name) => Object.assign(new Bone(), { name }));
  const feet = ['LeftFoot', 'RightFoot'].map((name) => Object.assign(new Bone(), { name }));
  hips.position.set(0, 1, 0);
  neck.position.set(0, 1, 0);
  left.position.set(0.1, 0, 0);
  right.position.set(-0.1, 0, 0);
  for (const f of feet) f.position.set(0, -1, 0);
  const body = new Group().add(hips.add(spine.add(neck), left.add(feet[0]), right.add(feet[1])));
  body.updateMatrixWorld(true);
  const turn = (a: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), a).toArray();
  const clips = [new AnimationClip('idle', 2, [ // a stride, bent forward
    new QuaternionKeyframeTrack('Spine.quaternion', [0], turn(0.5)),
    new QuaternionKeyframeTrack('LeftUpLeg.quaternion', [0], turn(-0.5)),
    new QuaternionKeyframeTrack('RightUpLeg.quaternion', [0], turn(0.5)),
  ])];
  standUpright(body, clips);
  const gap = (name: string) => {
    const mixer = new AnimationMixer(body);
    mixer.clipAction(clips.find((c) => c.name === name)!).play();
    mixer.update(0);
    body.updateMatrixWorld(true);
    const [l, r] = feet.map((f) => f.getWorldPosition(new Vector3()).z);
    mixer.stopAllAction();
    return Math.abs(l - r);
  };
  expect(gap(CLIP.idle)).toBeLessThan(0.15);
  expect(gap(CLIP.blow)).toBeGreaterThan(0.9);
});
