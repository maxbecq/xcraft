import { Color, Group, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { Rig } from './godrig';
import { DIVE_END, DIVE_SWAP, diveStart, diveStep, PULL_SWAP } from './rootdive';

/** A rig of three roots, each a chain of three bones out from the trunk, as procRig makes them. */
function rig(): Rig {
  const root = new Object3D();
  const tents = [0, 2, 4].map((a) => {
    let parent = root;
    return [0.1, 0.3, 0.3].map((f) => {
      const b = new Object3D();
      b.position.set(Math.cos(a) * f, -0.1, Math.sin(a) * f);
      parent.add(b);
      return (parent = b);
    });
  });
  return { root, tents } as unknown as Rig;
}

describe('the Branche taking root and pulling up (rootdive)', () => {
  it.each([true, false])('swaps the trees once, under the earth, and leaves no grain behind (down: %s)', (down) => {
    const at = new Group();
    const walker = new Group();
    const planted = new Group();
    at.add(walker, planted);
    const d = diveStart(at, walker, rig(), planted, down, new Color(0xc08040));
    expect(walker.visible).toBe(down);
    let done = false;
    let t = 0;
    for (; !done && t < 10; t += 1 / 60) {
      done = diveStep(d, 1 / 60);
      if (t > (down ? DIVE_SWAP : PULL_SWAP) + 0.05) expect([walker.visible, planted.visible]).toEqual([!down, down]);
    }
    expect(done).toBe(true);
    expect(t).toBeLessThan(DIVE_END + 0.1);
    expect(d.grains.parent).toBeNull();
    expect(d.dust.parent).toBeNull();
    // every grain thrown out came back down to the ground
    for (const b of d.bits) expect(b.landed).toBe(true);
  });
});
