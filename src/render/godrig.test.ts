import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Object3D, SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { addCalves, crumble, findRig, procRig, RIGS, type Rig, stepRig } from './godrig';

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
    // On the ground for the first 0.6 (STANCE) of each leg's cycle, the legs half a cycle apart.
    const u = (o: number) => (((r.phase / (Math.PI * 2) + o) % 1) + 1) % 1;
    frames.push({ feet: shins.map((sh) => sh.localToWorld(new Vector3(0, -spec.knee!, 0))), planted: [u(0) < 0.6, u(0.5) < 0.6], hips: hips.position.y, knees: shins.map((sh) => sh.rotation.x) });
  }
  return frames.slice(Math.round(3 / dt));
}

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
      // Nor a knee snapping bent or straight as a foot lands or lifts.
      for (let i = 1; i < frames.length; i++) for (const leg of [0, 1]) expect(Math.abs(frames[i].knees[leg] - frames[i - 1].knees[leg])).toBeLessThan(0.1);
      // At 120 frames/s; 0.9.222 dropped 0.07 in one frame as each foot landed.
      for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i] - ys[i - 1])).toBeLessThan(0.02);
      // The rise and fall of straight legs: at his in-game pace (about 0.9 units/s) under 6 % of the legs' length.
      if (speed < 1) expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.075);
    });
  }
});

describe('the Minotaures walking (godrig)', () => {
  for (const type of ['minotaure', 'minotaureroi'])
    it(`${type}: keeps its hooves out of the ground, and still while planted (backlog 536)`, () => {
      const spec = RIGS[type];
      const [ay, az] = spec.foot!.ankle;
      const node = (parent: Object3D, x: number, y: number, z = 0) => {
        const o = new Object3D();
        o.position.set(x, y, z);
        parent.add(o);
        return o;
      };
      const root = new Object3D();
      const hips = node(root, 0, spec.hip);
      const torso = node(hips, 0, 0);
      const legs = [1, -1].map((s) => node(hips, s * spec.blend!, 0));
      const shins = legs.map((l) => node(l, 0, spec.knee! - spec.hip));
      const feet = shins.map((sh) => node(sh, 0, ay - spec.knee!, az));
      const arms = [1, -1].map((s) => node(torso, s * spec.arms![0], spec.arms![1] - spec.hip, spec.armZ ?? 0));
      const { elbow } = spec.elbows!;
      const elbows = arms.map((a, i) => node(a, (i ? -1 : 1) * (elbow[0] - spec.arms![0]), elbow[1] - spec.arms![1], elbow[2] - (spec.armZ ?? 0)));
      // The tip of the axe's low blade in the model (its `hache` part), on the forearm holding it.
      const blade = new Vector3(...(type === 'minotaure' ? [-0.559, 0, -0.004] : [-0.432, 0.001, 0.018])).sub(elbows[1].getWorldPosition(new Vector3()));
      const drawn = spec.tread!.drawn ?? 1;
      const r: Rig = { spec, root, hips, torso, legs, shins, feet, arms, elbows, wings: [], segs: [], tents: [], rest: [spec.hip, 0], phase: 0, walk: 0, at: undefined, speed: 0, scale: 1, seed: 0 };
      root.scale.setScalar(drawn);
      const dt = 1 / 120;
      const start: (Vector3 | undefined)[] = [];
      let low = Infinity;
      let axe = Infinity; // out of the ground too (the user 23/12: « La hache entre dans le sol »)
      let slid = 0;
      const bent = [[0, 0], [0, 0]]; // each elbow's least and most bend, walking
      const fore = [[0, 0], [0, 0]]; // when (its phase) each arm is furthest forward, and each elbow most bent
      const most = [[9, 9], [9, 9]];
      for (let i = 0; i * dt < 8; i++) {
        const z = 3.3 * i * dt; // its pace in game, in model units
        root.position.z = z;
        stepRig(r, 0, z, dt, i * dt, true, 0, false);
        if (i * dt > 0.5) axe = Math.min(axe, elbows[1].localToWorld(blade.clone()).y);
        if (i * dt < 3) continue;
        elbows.forEach((e, j) => {
          bent[j] = [Math.min(bent[j][0], e.rotation.x), Math.max(i * dt < 3.01 ? -9 : bent[j][1], e.rotation.x)];
          [arms[j], e].forEach((b, n) => b.rotation.x < most[j][n] && ([most[j][n], fore[j][n]] = [b.rotation.x, r.phase]));
        });
        feet.forEach((f, j) => {
          for (const end of [spec.foot!.heel, spec.foot!.toe]) low = Math.min(low, f.localToWorld(new Vector3(0, -ay, end - az)).y);
          const u = (((r.phase / (Math.PI * 2) + j / 2) % 1) + 1) % 1;
          // Flat on the ground, between the heel's landing and the push-off from the toes.
          if (u < spec.duty! * 0.35 || u > spec.duty! * 0.6) start[j] = undefined;
          else slid = Math.max(slid, f.getWorldPosition(new Vector3()).distanceTo((start[j] ??= f.getWorldPosition(new Vector3()))));
        });
      }
      expect(axe).toBeGreaterThan(0.03);
      expect(arms[0].rotation.z).toBeCloseTo(0); // the free arm hangs as before
      expect(low).toBeGreaterThan(-0.005);
      expect(slid).toBeLessThan(0.015);
      // Both elbows bend forward only, and a little after their arm (the user 23/12: « un peu plus de mobilité aux
      // épaules dans la marche, et aux coudes »).
      bent.forEach(([least, up], j) => {
        expect(least).toBeLessThan(-0.15);
        expect(up).toBeLessThan(0.001);
        const late = (fore[j][1] - fore[j][0]) / (Math.PI * 2);
        expect(late - Math.floor(late)).toBeGreaterThan(0.02);
        expect(late - Math.floor(late)).toBeLessThan(0.25);
      });
      // Turning hard, the axe still over the ground; stopped, the elbows straight again, as the blow starts.
      for (const turn of [1.5, -1.5]) {
        let over = Infinity;
        for (let i = 0; i < 720; i++) {
          const z = root.position.z + 3.3 * dt;
          root.position.z = z;
          stepRig(r, 0, z, dt, i * dt, true, turn, false);
          over = Math.min(over, elbows[1].localToWorld(blade.clone()).y);
        }
        expect(over).toBeGreaterThan(0);
      }
      for (let i = 0; i < 240; i++) stepRig(r, 0, root.position.z, dt, i * dt, false, 0, false);
      elbows.forEach((e) => expect(e.rotation.x).toBeCloseTo(0, 2));
    });
});

describe('the uprooted Yggdrasill crawling (godrig)', () => {
  // As it is (a tentacle reaching far, humping as it pulls in), and as in a45b2c13 (short steps, straight roots).
  // (the spec the uprooted Protecteur crawled by, before it walked on bones of its own (589); the Furieux still crawls so)
  const crawl = { ...RIGS.furieuxmob, hip: 0.42, trunk: 0.3, stride: 3, arch: 0.35, curl: 0.5, tentacles: 8, sway: undefined, turn: undefined };
  it.each([
    ['tentacle', crawl],
    ['short steps', { ...crawl, stride: 1.2, arch: 0, curl: 0 }],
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

describe('addCalves', () => {
  it('cuts each marked foot from the robe and the other foot, and adds a calf over each (Adrien 26/12)', () => {
    const g = new BufferGeometry();
    // left foot 0-2, right foot 3-5, robe 6-8
    const xyz = [0.1, 0, 0, 0.3, 0, 0, 0.2, 0.1, 0.1, -0.1, 0, 0, -0.3, 0, 0, -0.2, 0.1, 0.1, 0, 0.3, 0, 0.2, 0.3, 0, -0.2, 0.3, 0];
    g.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3));
    g.setAttribute('_foot', new BufferAttribute(new Int8Array([127, 127, 127, -127, -127, -127, 0, 0, 0]), 1, true));
    g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 7, 6, 0, 3, 6]);
    expect(addCalves(g, [0.12, 0], 0.5)).toBe(9);
    const ix = Array.from(g.index!.array);
    expect(ix.slice(0, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ix.slice(9).every((i) => i >= 9)).toBe(true);
    const pos = g.getAttribute('position');
    const half = (pos.count - 9) / 2;
    for (const [from, x] of [[9, 0.2], [9 + half, -0.2]]) {
      const ys = Array.from({ length: half }, (_, i) => pos.getY(from + i));
      expect(Math.min(...ys)).toBeLessThan(0.12);
      expect(Math.max(...ys)).toBeCloseTo(0.5);
      for (let i = 0; i < half; i++) expect(Math.abs(pos.getX(from + i) - x)).toBeLessThan(0.1);
    }
    expect(g.getAttribute('_foot').getX(9)).toBe(0);
  });
  it('leaves a mesh without both feet marked as it is', () => {
    const g = new BoxGeometry();
    g.setAttribute('_foot', new BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
    const n = g.getAttribute('position').count;
    expect(addCalves(g, [0.12, 0], 0.5)).toBeUndefined();
    expect(g.getAttribute('position').count).toBe(n);
  });
});
