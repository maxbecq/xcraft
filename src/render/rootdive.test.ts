// @ts-expect-error node types are not in the app's tsconfig
import { readFileSync } from 'node:fs';
import { Color, Group } from 'three';
import { describe, expect, it } from 'vitest';
import { BakedBones, readBaked } from './bakedbones';
import { DIVE_END, DIVE_SWAP, diveStart, diveTime, diveStep, PULL_REST, PULL_SWAP } from './rootdive';

const bones = () => new BakedBones(readBaked(new Uint8Array(readFileSync('public/models/branche-clips.bin')).buffer));

describe('the Branche taking root and pulling up (rootdive)', () => {
  it.each([true, false])('swaps the trees once, under the earth, and leaves no grain behind (down: %s)', (down) => {
    const at = new Group();
    const walker = new Group();
    const planted = new Group();
    at.add(walker, planted);
    const d = diveStart(at, walker, bones(), planted, down, new Color(0xc08040));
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
  it('draws out the burrowing, never backwards nor jumping', () => {
    expect([diveTime(0), diveTime(DIVE_SWAP), diveTime(9)]).toEqual([0, 2.8, 2.8]);
    for (let t = 0; t < DIVE_SWAP; t += 0.01) {
      const step = diveTime(t + 0.01) - diveTime(t);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.013);
    }
  });
  it('is on its roots as it stands by PULL_REST, and in the planted shape once taken root', () => {
    for (const down of [true, false]) {
      const at = new Group(), walker = new Group(), b = bones(), like = bones();
      at.add(walker);
      const d = diveStart(at, walker, b, new Group(), down, new Color(1, 1, 1));
      for (let t = 0; t < (down ? DIVE_SWAP : PULL_REST); t += 1 / 60) diveStep(d, 1 / 60);
      if (down) like.play([['deracinement', 0, 1]]);
      const off = Math.max(...b.m.map((v, i) => Math.abs(v - like.m[i])));
      expect(off).toBeLessThan(0.05);
    }
  });
});
