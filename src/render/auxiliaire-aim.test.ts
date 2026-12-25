import { Object3D, Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { EntityRenderer } from './units';

type Aim = { aimRifle(this: unknown, v: unknown, dt: number, shot?: Vector3): void };

/** A standing rifleman: three back bones, one over the other, the rifle out to his right before the last. */
function rifleman() {
  const [root, model, gun, ...back] = ['root', 'model', 'held', 'Spine02', 'Spine01', 'Spine'].map((name) => Object.assign(new Object3D(), { name }));
  root.add(model);
  model.add(back[0]);
  back[0].add(back[1]);
  back[1].add(back[2]);
  back[2].add(gun);
  for (const b of back) b.position.y = 0.2;
  gun.position.set(-0.15, 0.1, 0.2);
  gun.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
  const up = { getEffectiveWeight: () => 1 };
  return { root, model, gun, back, clips: new Map([['ready', up]]) };
}

it('the Auxiliaire\'s barrel lies on the line of his shot, far, close, higher, lower or on a flyer', () => {
  for (const at of [[0, 0.5, 4], [0.3, 0.5, 0.9], [0, 1.7, 3], [0, -0.7, 3], [1, 5, 3]].map((p) => new Vector3(...p))) {
    const v = rifleman();
    const rest = v.back.map((b) => b.quaternion.clone());
    (EntityRenderer.prototype as unknown as Aim).aimRifle.call({ inView: () => true }, v, 0, at);
    const line = at.clone().sub(v.gun.getWorldPosition(new Vector3()));
    expect(v.gun.getWorldDirection(new Vector3()).angleTo(line)).toBeLessThan(0.01);
    // and his back goes back as his clip left it before the next frame
    const undo = v.model.userData.unlean as [Object3D, Quaternion][];
    expect(undo.map(([b, q]) => [b, q.toArray()])).toEqual(v.back.map((b, i) => [b, rest[i].toArray()]));
  }
});
