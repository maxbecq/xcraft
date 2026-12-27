import { AnimationClip, Bone, BoxGeometry, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { brace, holdShield, showResearched } from './models';

test('a braced shield stands along the torso, on the elbow, whatever the clip does to back and arm', () => {
  const body = new Group();
  const bone = (name: string, on: Group | Bone, x: number, y: number) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, 0);
    on.add(b);
    return b;
  };
  const hips = bone('Hips', body, 0, 0.5);
  const chest = bone('Spine02', hips, 0, 0.3);
  const neck = bone('neck', chest, 0, 0.1);
  bone('RightArm', chest, -0.15, 0);
  const upper = bone('LeftArm', bone('LeftShoulder', chest, 0.05, 0), 0.1, 0);
  const fore = bone('LeftForeArm', upper, 0, -0.15);
  bone('LeftHand', fore, 0, -0.15);
  const board = new Group().add(new Mesh(new BoxGeometry(0.25, 0.05, 0.45)));
  brace(body, [new AnimationClip('idle', 1, [new QuaternionKeyframeTrack('LeftArm.quaternion', [0], [0, 0, 0, 1])])], board);
  showResearched(body, true);
  const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0.5).normalize(), 0.6);
  for (const b of [hips, chest, upper, fore]) b.quaternion.copy(tilt);
  holdShield(body);
  body.updateMatrixWorld(true);
  const at = (o: Bone | Group) => o.getWorldPosition(new Vector3());
  const spine = at(neck).sub(at(hips)).normalize();
  expect(new Vector3(0, 0, 1).applyQuaternion(board.getWorldQuaternion(new Quaternion())).angleTo(spine)).toBeLessThan(0.01);
  expect(Math.abs(at(body.getObjectByName('shield') as Group).sub(at(fore)).dot(spine))).toBeLessThan(0.01);
  for (const b of [hips, chest]) b.quaternion.identity(); // the idle clip's own stance
  body.updateMatrixWorld(true);
  // at rest (that clip) nearer to him and a little leant; halfway there, halfway between, no jump
  const shield = () => at(body.getObjectByName('shield') as Group);
  const lean = () => new Vector3(0, 0, 1).applyQuaternion(board.getWorldQuaternion(new Quaternion())).angleTo(at(neck).sub(at(hips)).normalize());
  const hold = (rest: number) => (holdShield(body, rest), body.updateMatrixWorld(true), shield());
  const [guard, half, rest] = [hold(0), hold(0.5), hold(1)];
  expect(lean()).toBeGreaterThan(0.1);
  expect(lean()).toBeLessThan(0.2);
  const off = (p: Vector3) => p.clone().sub(at(hips)).setY(0).length();
  expect(off(rest)).toBeLessThan(off(guard));
  expect(Math.max(half.distanceTo(guard), half.distanceTo(rest))).toBeLessThan(guard.distanceTo(rest));
});
