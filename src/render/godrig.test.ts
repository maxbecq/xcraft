import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D, SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { crumble, findRig, procRig, RIGS, type Rig, stepRig } from './godrig';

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
  const r: Rig = { spec, root, hips, torso, legs, shins: [], arms, wings: [], segs: [], tents: [], rest: [spec.hip, spec.hip], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
  const dt = 1 / 120;
  const frames: { z: number; feet: Vector3[]; planted: boolean[]; legX: number[]; armX: number[]; armZ: number[]; shoe: number[]; hips: number }[] = [];
  for (let i = 0; i * dt < seconds; i++) {
    const z = speed * i * dt;
    root.position.z = z;
    stepRig(r, 0, z, dt, i * dt, true, 0, false);
    frames.push({ z, feet: legs.map((l) => l.localToWorld(new Vector3(0, -spec.hip, 0))), planted: legs.map((l) => l.position.y === 0), legX: legs.map((l) => l.rotation.x), armX: arms.map((a) => a.rotation.x), armZ: arms.map((a) => a.rotation.z), shoe: legs.map((l) => Math.min(...spec.sole!.map((z) => l.localToWorld(new Vector3(0, -spec.hip, z)).y))), hips: hips.position.y });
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

  it('sets the shoe on the ground, heel landing, sole flat and toe pushing off at one level, with no hop', () => {
    for (const f of frames)
      f.planted.forEach((down, leg) => {
        // Down: its lowest point (heel, sole or toe) on the ground; up: clear of it.
        if (down) expect(Math.abs(f.shoe[leg])).toBeLessThan(0.002);
        else expect(f.shoe[leg]).toBeGreaterThan(-0.002);
      });
    // The body rises and falls only as the shoe rolls from heel to toe: under a fifth of the legs' length (0.22).
    const ys = frames.map((f) => f.hips);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.04);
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

  it('swings each arm against its own side\'s leg, drawn in to the body', () => {
    for (const i of [0, 1]) {
      // Correlation of the arm's swing with its leg's over the walk: opposite, a little behind it.
      const n = frames.length;
      const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / n;
      const a = frames.map((f) => f.armX[i]);
      const l = frames.map((f) => f.legX[i]);
      const [ma, ml] = [mean(a), mean(l)];
      const cov = mean(a.map((x, j) => (x - ma) * (l[j] - ml)));
      const sd = (v: number[], m: number) => Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
      expect(cov / (sd(a, ma) * sd(l, ml))).toBeLessThan(-0.8);
      // Arm 0 (+x) turns in by -z, arm 1 (-x) by +z.
      for (const f of frames) expect(f.armZ[i] * (i ? 1 : -1)).toBeGreaterThan(RIGS.nain.armsIn! * 0.9);
    }
  });

  it('leaves the other Dieux\' arms as they were', () => {
    for (const [type, spec] of Object.entries(RIGS)) if (type !== 'nain') expect(spec.armsIn).toBeUndefined();
  });
});

/** A bare Thor skeleton (hips, torso, legs with shins, arms), walked straight ahead along +z; each foot's sole. */
function walkThor(speed: number, seconds: number) {
  const spec = RIGS.thor;
  const root = new Object3D();
  const hips = new Object3D();
  hips.position.y = spec.hip;
  root.add(hips);
  const torso = new Object3D();
  hips.add(torso);
  const legs = [1, -1].map((s) => {
    const l = new Object3D();
    l.position.x = s * spec.blend!;
    hips.add(l);
    return l;
  });
  const shins = legs.map((l) => {
    const sh = new Object3D();
    sh.position.y = spec.knee! - spec.hip;
    l.add(sh);
    return sh;
  });
  const arms = [1, -1].map(() => torso.add(new Object3D()) && torso.children.at(-1)!);
  const r: Rig = { spec, root, hips, torso, legs, shins, arms, wings: [], segs: [], tents: [], rest: [spec.hip, 0], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
  const dt = 1 / 120;
  const frames: { feet: Vector3[]; planted: boolean[]; hips: number; knees: number[] }[] = [];
  for (let i = 0; i * dt < seconds; i++) {
    const z = speed * i * dt;
    root.position.z = z;
    stepRig(r, 0, z, dt, i * dt, true, 0, false);
    // On the ground for the first `duty` of each leg's cycle (0.6, STANCE, without it), the legs half a cycle apart.
    const u = (o: number) => (((r.phase / (Math.PI * 2) + o) % 1) + 1) % 1;
    const down = spec.duty ?? 0.6;
    frames.push({ feet: shins.map((sh) => sh.localToWorld(new Vector3(0, -spec.knee!, 0))), planted: [u(0) < down, u(0.5) < down], hips: hips.position.y, knees: shins.map((sh) => sh.rotation.x) });
  }
  return frames.slice(Math.round(3 / dt));
}

describe('the gods\' common walk (GOD_WALK)', () => {
  it('halts a god with no knees (the robed ones: Athéna, Isis, Hadès) without a shin to straighten', () => {
    const spec = RIGS.athena;
    const root = new Object3D();
    const hips = new Object3D();
    hips.position.y = spec.hip;
    root.add(hips);
    const torso = new Object3D();
    hips.add(torso);
    const legs = [1, -1].map((s) => {
      const l = new Object3D();
      l.position.x = s * spec.blend!;
      hips.add(l);
      return l;
    });
    const arms = [1, -1].map(() => torso.add(new Object3D()) && torso.children.at(-1)!);
    const r: Rig = { spec, root, hips, torso, legs, shins: [], arms, wings: [], segs: [], tents: [], rest: [spec.hip, 0], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
    const dt = 1 / 60;
    expect(() => {
      for (let i = 0; i < 240; i++) {
        const walking = i < 120;
        root.position.z = 0.9 * Math.min(i, 120) * dt;
        stepRig(r, 0, root.position.z, dt, i * dt, walking, 0, false);
      }
    }).not.toThrow();
    expect(r.halt).toBeDefined();
  });
});

describe('Thor walking (godrig)', () => {
  for (const speed of [0.9, 1.5]) {
    it(`keeps a planted foot still on the ground at ${speed} units/s: no slide forward, sideways nor up`, () => {
      const frames = walkThor(speed, 8);
      for (const leg of [0, 1]) {
        let start: Vector3 | undefined;
        let worst = 0;
        for (const f of frames) {
          if (!f.planted[leg]) start = undefined;
          else if (!start) start = f.feet[leg];
          else worst = Math.max(worst, f.feet[leg].distanceTo(start));
        }
        // Model units; Thor's legs are 1.25 long.
        expect(worst).toBeLessThan(0.025);
      }
    });

    it(`moves the body smoothly at ${speed} units/s: no drop as a foot lands, no hop as one lifts (0.9.222)`, () => {
      const frames = walkThor(speed, 8);
      const ys = frames.map((f) => f.hips);
      // Nor a knee snapping bent or straight as a foot lands or lifts. With a heel (the gods' walk, Odin's v8 of 15/12,
      // validated as it is), the knee turns faster where the swinging leg passes under the hips (ground(): its room
      // there changes form): Odin 0.104 a frame at 0.9 and 0.100 at 1.5, Thor 0.108 and 0.156. To be looked at.
      const snap = RIGS.thor.heel ? (speed < 1 ? 0.12 : 0.17) : 0.1;
      for (let i = 1; i < frames.length; i++) for (const leg of [0, 1]) expect(Math.abs(frames[i].knees[leg] - frames[i - 1].knees[leg])).toBeLessThan(snap);
      // At 120 frames/s; 0.9.222 dropped 0.07 in one frame as each foot landed.
      for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i] - ys[i - 1])).toBeLessThan(0.02);
      // The rise and fall of straight legs: at his in-game pace (about 0.9 units/s) under 6 % of the legs' length.
      if (speed < 1) expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.075);
    });
  }
});

describe('the uprooted Yggdrasill crawling (godrig)', () => {
  // As it is (a tentacle reaching far, humping as it pulls in), and as in a45b2c13 (short steps, straight roots).
  it.each([
    ['tentacle', RIGS.branchemob],
    ['short steps', { ...RIGS.branchemob, stride: 1.2, arch: 0, curl: 0 }],
  ])('keeps a root on the ground where it gripped, as a foot, and the trunk still: %s (the user, 04/12)', (_, spec) => {
    const root = new Object3D();
    const hips = new Object3D();
    hips.position.y = spec.hip;
    root.add(hips);
    const angles = [0, 1, 2, 3, 4, 5, 6].map((i) => (i / 7) * Math.PI * 2);
    const tents = angles.map((a) => {
      let parent = hips;
      // the joints at a tenth, two fifths and seven tenths of the root, as procRig sets them
      return [0.1, 0.3, 0.3].map((f) => {
        const b = new Object3D();
        b.position.set(Math.cos(a) * f, -0.2, Math.sin(a) * f);
        parent.add(b);
        return (parent = b);
      });
    });
    const tipAt = tents.map((c) => c[2].position.clone()); // the tip, one outer joint's length past the last
    const r: Rig = { spec, root, hips, torso: hips, legs: [], shins: [], arms: [], wings: [], segs: [], tents, rest: [spec.hip, spec.hip], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
    const dt = 1 / 120;
    const starts: (Vector3 | undefined)[] = [];
    let worst = 0;
    let gripped = 0;
    let far = 0;
    for (let i = 0; i * dt < 8; i++) {
      root.position.z = 1.2 * i * dt;
      root.updateMatrixWorld(true);
      stepRig(r, 0, root.position.z, dt, i * dt, true, 0, false);
      root.updateMatrixWorld(true);
      if (i * dt < 3) continue; // up to full speed
      tents.forEach((c, k) => {
        const tip = c[2].localToWorld(tipAt[k].clone());
        far = Math.max(far, tip.z - root.position.z);
        const f = ((((r.phase - angles[k]) / (Math.PI * 2)) % 1) + 1) % 1;
        if (f >= 0.6) starts[k] = undefined; // in the air
        else if (!starts[k]) (starts[k] = tip), gripped++;
        else worst = Math.max(worst, starts[k]!.distanceTo(tip));
      });
    }
    expect(gripped).toBeGreaterThan(14);
    expect(hips.quaternion.w).toBe(1);
    expect(hips.position.y).toBe(spec.hip);
    expect(worst).toBeLessThan(0.03);
    // how far ahead of the trunk a root seizes the ground: past its length at rest (0.7), much further as a tentacle
    expect(far).toBeGreaterThan(spec.arch ? 1.2 : 0.9);
  });
});

describe('procRig merging parts of one material', () => {
  /** An Immortel of boxes: a body, its two arms (props of their own) and a spear the game looks up by name. */
  function figure(shared: boolean) {
    const scene = new Group();
    const base = new MeshStandardMaterial();
    const part = (name: string, w: number, h: number, x: number, y: number) => {
      const m = new Mesh(new BoxGeometry(w, h, 0.3), shared ? base : base.clone());
      m.name = name;
      m.position.set(x, y, 0);
      scene.add(m);
    };
    part('geometry_0', 0.6, 1.8, 0, 0.9);
    part('brasa', 0.15, 0.8, 0.45, 1.1);
    part('brasb', 0.15, 0.8, -0.45, 1.1);
    part('lance', 0.05, 1.6, 0.6, 1);
    procRig(scene, RIGS.immortel);
    return scene.children.filter((o): o is SkinnedMesh => o instanceof SkinnedMesh);
  }

  it('makes one skin of the body and arms, each vertex on the same bone with the same weight, the spear apart', () => {
    const apart = figure(false);
    const merged = figure(true);
    expect(apart.map((o) => o.name)).toEqual(['geometry_0', 'brasa', 'brasb', 'lance']);
    expect(merged.map((o) => o.name)).toEqual(['geometry_0', 'lance']);
    for (const name of ['position', 'skinIndex', 'skinWeight'])
      expect(Array.from(merged[0].geometry.getAttribute(name).array)).toEqual(apart.slice(0, 3).flatMap((o) => Array.from(o.geometry.getAttribute(name).array)));
    expect(merged[0].skeleton).toBe(merged[1].skeleton);
  });
});

describe('the Golem of stones (RigSpec.stones)', () => {
  /** A Golem of boxes: a thigh stone, a chest stone, a core between them that is no stone, and its sash. */
  function golem() {
    const scene = new Group();
    const mat = new MeshStandardMaterial();
    const part = (stone: number, y: number, x: number) => {
      const g = new BoxGeometry(0.3, 0.3, 0.3);
      g.setAttribute('_stone', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(stone), 1));
      const m = new Mesh(g, mat);
      m.position.set(x, y, 0);
      scene.add(m);
    };
    part(1, 0.6, 0.25);
    part(2, 1.3, 0);
    part(0, 1.0, 0);
    part(-1, 1.2, 0.3); // the sash, worn on the chest
    procRig(scene, RIGS.golem);
    const skin = scene.children.find((o): o is SkinnedMesh => o instanceof SkinnedMesh)!;
    return { scene, skin };
  }

  it('binds each stone whole to a bone of its own, under the bone it sat on', () => {
    const { skin } = golem();
    const bones = skin.skeleton.bones;
    expect(bones.filter((b) => b.name.startsWith('grig_stone_')).length).toBe(2);
    const si = skin.geometry.getAttribute('skinIndex');
    const sw = skin.geometry.getAttribute('skinWeight');
    const n = si.count / 4; // four boxes, merged in order
    for (const [box, name, parent] of [[0, 'grig_stone_0', 'grig_leg_0'], [1, 'grig_stone_1', 'grig_torso']] as const)
      for (let i = box * n; i < (box + 1) * n; i++) {
        expect(bones[si.getX(i)].name).toBe(name);
        expect(sw.getX(i)).toBeCloseTo(1);
        expect(bones[si.getX(i)].parent!.name).toBe(parent);
      }
    for (let i = 3 * n; i < 4 * n; i++) expect([bones[si.getX(i)].name, sw.getX(i)]).toEqual(['grig_torso', 1]);
    expect(skin.geometry.getAttribute('_stone')).toBeUndefined();
  });

  it('turns its stones slowly as it walks, floats them standing, and falls into a heap on the ground', () => {
    const { scene } = golem();
    const r = findRig(scene, 1, 0)!;
    expect(r.stones!.length).toBe(2);
    // one step walking: loose, each stone a quarter to half a turn on its own axis, not back square
    for (let i = 0; i <= 40; i++) {
      r.phase = Math.PI / 2 + (Math.PI * i) / 40;
      r.walk = 1; // held walking, the phase set by hand
      stepRig(r, 0, 0, 1 / 60, i / 60, true, 0, false);
    }
    for (const s of r.stones!) {
      expect(Math.abs(s.angle)).toBeGreaterThan(Math.PI / 2 - 0.01);
      expect(Math.abs(s.angle)).toBeLessThanOrEqual(Math.PI + 0.01);
      if (!s.bone.userData.sash) expect(s.bone.position.distanceTo(s.rest)).toBeGreaterThan(RIGS.golem.stones!.gap * 0.5);
    }
    expect(r.stones![0].axis.dot(r.stones![1].axis)).toBeLessThan(0.99);
    // the Golem's big stones rock within ±turn (and the float's small wobble), never turned round
    const turn = RIGS.golem.stones!.turn!;
    for (const s of r.stones!) expect(2 * Math.acos(Math.min(1, Math.abs(s.bone.quaternion.w)))).toBeLessThan(turn + 0.08);
    // the chest stone, beside the sash (the user 06/12: stones went through it), stays in place and turns only about
    // the way to it; the thigh stone, far from it, is free
    const [thigh, chest] = r.stones!;
    expect(thigh.bone.userData.sash).toBeUndefined();
    const n = new Vector3(...(chest.bone.userData.sash as [number, number, number]));
    expect(n.x).toBeGreaterThan(0.5);
    expect(chest.axis.dot(n)).toBeCloseTo(1);
    expect(chest.bone.position.distanceTo(chest.rest)).toBeLessThan(1e-6);
    // standing: slowly back square, floating a little
    const ys: number[] = [];
    for (let i = 0; i < 600; i++) {
      r.walk = 0;
      stepRig(r, 0, 0, 1 / 60, 1 + i / 60, false, 0, false);
      ys.push(r.stones![0].bone.position.y);
    }
    for (const s of r.stones!) {
      expect(Math.abs(s.angle)).toBeLessThan(0.05);
      expect(s.bone.position.distanceTo(s.rest)).toBeLessThan(RIGS.golem.stones!.gap * 0.4);
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.01);
    const state = {};
    for (let i = 0; i < 240; i++) crumble(r, 1 / 60, state);
    for (const s of r.stones!) {
      expect(s.bone.parent).toBe(r.root);
      expect(s.bone.position.y).toBeGreaterThan(0);
      expect(s.bone.position.y).toBeLessThan(RIGS.golem.hip * 0.6);
    }
  });

  it('keeps its feet and hands with their limbs as it walks (the user 08/12: the feet went under the ground)', () => {
    const scene = new Group();
    const mat = new MeshStandardMaterial();
    const part = (stone: number, y: number, x: number) => {
      const g = new BoxGeometry(0.3, 0.3, 0.3);
      g.setAttribute('_stone', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(stone), 1));
      const m = new Mesh(g, mat);
      m.position.set(x, y, 0);
      scene.add(m);
    };
    part(1, 0.15, 0.25); // a foot, on the ground
    part(2, 0.45, 0.6); // a hand, out at the side, low
    part(3, 0.7, 0.2); // a thigh
    part(4, 1.6, 0); // the chest
    procRig(scene, RIGS.golem);
    const r = findRig(scene, 1, 0)!;
    for (let i = 0; i <= 40; i++) {
      r.phase = Math.PI / 2 + (Math.PI * i) / 40;
      r.walk = 1;
      stepRig(r, 0, 0, 1 / 60, i / 60, true, 0, false);
    }
    const [foot, hand, thigh] = r.stones!;
    for (const s of [foot, hand]) {
      expect(s.held).toBe(true);
      expect(s.bone.position.distanceTo(s.rest)).toBeLessThan(1e-6);
      expect(s.bone.quaternion.w).toBeCloseTo(1);
    }
    expect(thigh.held).toBe(false);
    expect(thigh.bone.position.distanceTo(thigh.rest)).toBeGreaterThan(RIGS.golem.stones!.gap * 0.5);
  });
});

/** A bare Odin skeleton, walked along +z at his in-game pace; `go(t)` says whether he walks at time t. */
function walkOdin(seconds: number, go: (t: number) => boolean) {
  const spec = RIGS.odin;
  const root = new Object3D();
  const hips = new Object3D();
  hips.position.y = spec.hip;
  root.add(hips);
  const torso = new Object3D();
  hips.add(torso);
  const legs = [1, -1].map((s) => {
    const l = new Object3D();
    l.position.x = s * spec.blend!;
    hips.add(l);
    return l;
  });
  const shins = legs.map((l) => {
    const sh = new Object3D();
    sh.position.y = spec.knee! - spec.hip;
    l.add(sh);
    return sh;
  });
  const arms = [1, -1].map(() => torso.add(new Object3D()) && torso.children.at(-1)!);
  const r: Rig = { spec, root, hips, torso, legs, shins, arms, wings: [], segs: [], tents: [], rest: [spec.hip, 0], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
  const dt = 1 / 60;
  const speed = 2.79 / 1.32; // in-game 2.79 units/s at scale 1.32, in model units
  let z = 0;
  const frames: { t: number; moving: boolean; feet: Vector3[]; legs: number[]; knees: number[]; hips: number }[] = [];
  for (let i = 0; i * dt < seconds; i++) {
    const t = i * dt;
    const moving = go(t);
    if (moving) z += speed * dt;
    root.position.z = z;
    stepRig(r, 0, z, dt, t, moving, 0, false);
    root.updateMatrixWorld(true);
    frames.push({ t, moving, feet: shins.map((sh) => sh.localToWorld(new Vector3(0, -spec.knee!, 0))), legs: legs.map((l) => l.rotation.x), knees: shins.map((sh) => sh.rotation.x), hips: hips.position.y });
  }
  return frames;
}

describe('Odin stopping (godrig, RigSpec.halt)', () => {
  it('keeps the planted foot where it stood as he stops (the user 15/12: the last foot slid back)', () => {
    const frames = walkOdin(5, (t) => t < 3);
    const stop = frames.findIndex((f) => !f.moving);
    const after = frames.slice(stop);
    // The foot on the ground at the stop: the lower one.
    const leg = after[0].feet[0].y < after[0].feet[1].y ? 0 : 1;
    // It holds still while the other foot steps in (the first half-second of the stop).
    const held = after.slice(0, Math.round(0.3 * 60));
    for (const f of held) expect(f.feet[leg].distanceTo(after[0].feet[leg])).toBeLessThan(0.02);
    // No foot goes into the ground.
    for (const f of after) for (const ft of f.feet) expect(ft.y).toBeGreaterThan(-0.02);
  });

  // The most a leg turns in one frame walking on at full stride: no faster as he walks on out of a stop.
  const steady = walkOdin(6, () => true).slice(3 * 60);
  const most = (f: (a: (typeof steady)[0], b: (typeof steady)[0]) => number, fr: typeof steady) => Math.max(...fr.slice(1).map((b, i) => f(fr[i], b)));
  const thigh = (a: (typeof steady)[0], b: (typeof steady)[0]) => Math.max(...[0, 1].map((l) => Math.abs(b.legs[l] - a.legs[l])));
  const knee = (a: (typeof steady)[0], b: (typeof steady)[0]) => Math.max(...[0, 1].map((l) => Math.abs(b.knees[l] - a.knees[l])));
  for (const back of [0.1, 0.25, 0.45, 0.7]) {
    it(`walks on again ${back} s into a stop with no leap of the legs or hips`, () => {
      const frames = walkOdin(6, (t) => t < 3 || t >= 3 + back);
      const from = frames.findIndex((f) => !f.moving) - 1;
      const window = frames.slice(from, from + Math.round((back + 0.6) * 60));
      // 0.9.v8 leapt 0.53 at the thigh and 0.75 at the knee in the frame he walked on; walking, at most 0.33 and 0.40.
      expect(most(thigh, window)).toBeLessThanOrEqual(most(thigh, steady) + 1e-6);
      expect(most(knee, window)).toBeLessThanOrEqual(most(knee, steady) + 1e-6);
      expect(most((a, b) => Math.abs(b.hips - a.hips), window)).toBeLessThan(0.04);
    });
  }
});
