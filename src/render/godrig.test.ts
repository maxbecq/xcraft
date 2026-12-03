import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { RIGS, type Rig, stepRig } from './godrig';

/** A bare Nain skeleton (hips, torso, two legs, two arms), as procRig builds it, walked straight ahead along +z. */
function walk(speed: number, seconds: number) {
  const spec = RIGS.nain;
  const root = new Object3D();
  const hips = new Object3D();
  hips.position.y = spec.hip;
  root.add(hips);
  const torso = new Object3D();
  torso.position.y = spec.hip;
  hips.add(torso);
  const legs = [1, -1].map((s) => {
    const l = new Object3D();
    l.position.x = s * spec.blend!;
    hips.add(l);
    return l;
  });
  const arms = [1, -1].map(() => torso.add(new Object3D()) && torso.children.at(-1)!);
  const r: Rig = { spec, root, hips, torso, legs, arms, wings: [], segs: [], rest: [spec.hip, spec.hip], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
  const dt = 1 / 120;
  const frames: { z: number; feet: Vector3[]; planted: boolean[] }[] = [];
  for (let i = 0; i * dt < seconds; i++) {
    const z = speed * i * dt;
    root.position.z = z;
    stepRig(r, 0, z, dt, i * dt, true, 0, false);
    frames.push({ z, feet: legs.map((l) => l.localToWorld(new Vector3(0, -spec.hip, 0))), planted: legs.map((l) => l.position.y === 0) });
  }
  return frames.slice(Math.round(2 / dt)); // past the start, walking at full stride
}

describe('the Nain walking (godrig)', () => {
  // 2.1 tiles/s × GAME_SPEED 1.4, in model units at the Nain's in-game size (1.6 tiles a model unit).
  const speed = 2.94 / 1.6;
  const frames = walk(speed, 6);

  it('keeps a planted foot where it landed', () => {
    for (const leg of [0, 1]) {
      let start: Vector3 | undefined;
      let worst = 0;
      for (const f of frames) {
        if (!f.planted[leg]) start = undefined;
        else if (!start) start = f.feet[leg];
        else worst = Math.max(worst, Math.abs(f.feet[leg].z - start.z));
      }
      expect(worst).toBeLessThan(0.03);
    }
  });

  it('steps about 23 % more often than in 0.9.215, each step as long as the ground covered', () => {
    let landings = 0;
    for (let i = 1; i < frames.length; i++) for (const leg of [0, 1]) if (frames[i].planted[leg] && !frames[i - 1].planted[leg]) landings++;
    const covered = frames.at(-1)!.z - frames[0].z;
    const step = covered / landings;
    expect(step).toBeCloseTo(RIGS.nain.stride! / 2, 1);
    // 0.9.215's cycle: stride 1.6, held to 1.5 by the leg's reach (2 × hip × sin 0.75 / stance 0.2).
    const before = Math.min(1.6, (2 * RIGS.nain.hip * Math.sin(0.75)) / 0.2);
    expect(before / RIGS.nain.stride!).toBeGreaterThan(1.2);
    expect(before / RIGS.nain.stride!).toBeLessThan(1.25);
  });
});
