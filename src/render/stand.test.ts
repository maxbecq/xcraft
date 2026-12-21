import { AnimationClip, AnimationMixer, LoopOnce, NumberKeyframeTrack, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { play, STAND_PACE } from './gait';
import type { View } from './views';

// A Sphinx-like view: idle, walk, sit and stand (the same length, sit played back), rest.
function sphinx(withStand = true): { v: View; mixer: AnimationMixer } {
  const body = new Object3D();
  const mixer = new AnimationMixer(body);
  const clip = (name: string, d: number) => new AnimationClip(name, d, [new NumberKeyframeTrack('.position[x]', [0, d], [0, 1])]);
  const names: [string, number][] = [['idle', 1], ['walk', 1], ['sit', 2], ['rest', 4]];
  if (withStand) names.push(['stand', 2]);
  const clips = new Map(names.map(([n, d]) => [n, mixer.clipAction(clip(n, d))]));
  for (const once of ['sit', 'stand']) {
    const a = clips.get(once);
    if (!a) continue;
    a.setLoop(LoopOnce, 1);
    a.clampWhenFinished = true;
  }
  const v = { clips } as unknown as View;
  play(v, 'idle');
  return { v, mixer };
}

const name = (v: View) => v.playing?.getClip().name;

describe('getting up (the Sphinx, 22/12: one paw after the other)', () => {
  it('gets up through its stand clip whole before walking off', () => {
    const { v, mixer } = sphinx();
    play(v, 'rest');
    play(v, 'walk', 2);
    expect(name(v)).toBe('stand');
    expect(v.playing!.timeScale).toBe(STAND_PACE);
    mixer.update(0.5);
    play(v, 'walk', 2);
    expect(name(v)).toBe('stand'); // not yet up
    mixer.update(2 / STAND_PACE);
    play(v, 'walk', 2);
    expect(name(v)).toBe('walk');
  });

  it('half way down, gets up from where it is, and back down likewise', () => {
    const { v, mixer } = sphinx();
    play(v, 'sit');
    mixer.update(0.5); // a quarter of the way down
    play(v, 'idle');
    expect(name(v)).toBe('stand');
    expect(v.playing!.time).toBeCloseTo(1.5, 5); // three quarters of the way up, the same pose
    mixer.update(0.3);
    const up = v.playing!.time;
    play(v, 'sit');
    expect(name(v)).toBe('sit');
    expect(v.playing!.time).toBeCloseTo(2 - up, 5);
  });

  it('a stand held in step with its stone (timeScale 0) gives way to the walk as soon as asked', () => {
    const { v, mixer } = sphinx();
    play(v, 'rest', 0);
    play(v, 'stand', 0);
    v.playing!.time = 1.9; // not quite at its end when the sim frees it
    mixer.update(0.05);
    play(v, 'walk', 2);
    expect(name(v)).toBe('walk');
  });

  it('leaves a character without a stand clip as it was', () => {
    const { v } = sphinx(false);
    play(v, 'rest');
    play(v, 'walk');
    expect(name(v)).toBe('walk');
  });
});
