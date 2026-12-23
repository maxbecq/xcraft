import { Bone, BufferAttribute, BufferGeometry, Group, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Effects } from './effects';
import { clawTips } from './units';

it('finds the end of each fore leg, not a vertex its bone hardly carries', () => {
  const bones = ['root', 'fl_low', 'fr_low'].map((name) => Object.assign(new Bone(), { name }));
  bones[1].position.set(-1, 1, 0);
  bones[2].position.set(1, 1, 0);
  bones[0].add(bones[1], bones[2]);
  const g = new BufferGeometry();
  // for each leg: near its joint, its end, then a far one carried mostly by the root
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0.9, 0, -1, 0, 0, -1, -3, 0, 1, 0.9, 0, 1, 0, 0, 1, -3, 0]), 3));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array([1, 1, 1, 2, 2, 2].flatMap((b) => [b, 0, 0, 0])), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 1, 0.2, 1, 1, 0.2].flatMap((w) => [w, 1 - w, 0, 0])), 4));
  const skin = new SkinnedMesh(g);
  skin.add(bones[0]);
  skin.updateMatrixWorld(true);
  skin.bind(new Skeleton(bones));
  expect(clawTips(new Group().add(skin)).map((c) => [c.bone.name, c.vertex])).toEqual([['fl_low', 1], ['fr_low', 4]]);
});

it('a Créature rakes claw marks on a building only, a small burst on a unit (point 578)', () => {
  const isShot = (Effects.prototype as unknown as { isShot(...a: unknown[]): boolean }).isShot;
  for (const building of [true, false]) {
    const drawn: string[] = [];
    const fx = { struck: () => ({ at: new Vector3(), n: new Vector3(1, 0, 0), size: 0.3, building }), claws: () => drawn.push('claws'), clawHit: () => drawn.push('burst') };
    isShot.call(fx, 'creature', { kind: 'melee' }, new Vector3(), new Vector3(1, 0, 0));
    expect(drawn).toEqual([building ? 'claws' : 'burst']);
  }
});
