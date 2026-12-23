import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Miasma, roundArc } from './miasma';
import { CUT, cavalryCut, levelHead } from './units';

describe('the Belluaire cut (404)', () => {
  it('is drawn up across, holds, strikes at the front right and sweeps flat to the rear', () => {
    expect(cavalryCut(0.5)).toEqual(CUT[0][1]);
    const held = cavalryCut(0.95);
    expect(held.dir[2]).toBeGreaterThan(0.7); // raised high before the blow
    expect(held.yaw).toBeGreaterThan(0.3); // the chest twisted the other way
    const hit = cavalryCut(0);
    expect(hit.lean).toBeGreaterThan(0.3); // leant out of the saddle
    expect(hit.dir[0]).toBeGreaterThan(0.7); // the point in front, so the target in the sim's front cone is struck
    expect(hit.mount).toBeLessThan(0); // the raptor leans against the rider
    for (const p of [0, 0.03, 0.05, 0.1, 0.2]) expect(cavalryCut(p).dir[2], `p ${p}`).toBeLessThan(-0.3); // flat, low
    expect(cavalryCut(0.2).dir[0]).toBeLessThan(-0.6); // carried through to the rear
  });
  it('holds the wind-up, strikes fast and brakes the follow-through', () => {
    const step = (p: number, q: number) => Math.hypot(...cavalryCut(q).dir.map((d, i) => d - cavalryCut(p).dir[i]));
    const hold = step(0.9, 0.93), blow = step(0.98, 1.01), brake = step(0.17, 0.2);
    expect(blow).toBeGreaterThan(5 * hold);
    expect(blow).toBeGreaterThan(3 * brake);
  });
  it('moves without jumps', () => {
    for (let p = 0; p < 1; p += 0.005) {
      const [a, b] = [cavalryCut(p), cavalryCut(p + 0.005)];
      expect(Math.abs(b.yaw - a.yaw) + Math.abs(b.lean - a.lean), `p ${p.toFixed(3)}`).toBeLessThan(0.25);
    }
  });
  it('strikes once: between two blows the lance is brought upright and never lowered again (the user 23/12)', () => {
    for (let p = 0.38; p <= 0.96; p += 0.005) {
      const d = cavalryCut(p).dir;
      expect(d[2] / Math.hypot(...d), `p ${p.toFixed(3)}`).toBeGreaterThan(0.7);
    }
  });
  it('keeps the fist where the arm reaches it, never folded onto the shoulder', () => {
    for (let p = 0; p <= 1; p += 0.005) {
      const far = Math.hypot(...cavalryCut(p).grip);
      expect(far, `p ${p.toFixed(3)}`).toBeGreaterThan(0.2);
      expect(far, `p ${p.toFixed(3)}`).toBeLessThan(0.4);
    }
  });
  it('never lays the lance across the raptor\'s neck or head (the user 23/12)', () => {
    // its head is ahead and below the fists: pointing ahead, the lance is either well out on its right or up over it
    for (let p = 0; p <= 1; p += 0.002) {
      const [fwd, right, up] = cavalryCut(p).dir;
      const n = Math.hypot(fwd, right, up);
      if (fwd / n > 0.1) expect(right > 0.45 * fwd || up / n > 0.6, `p ${p.toFixed(3)}`).toBe(true);
    }
  });
});

describe('the Belluaire\'s head and fist (404, the user 23/12)', () => {
  it('brings its face level again whichever way it leans, looking the same way, no further than a neck goes', () => {
    const lean = new Quaternion().setFromAxisAngle(new Vector3(0.7, 0, 0.7).normalize(), 0.7);
    const [face, crown] = [new Vector3(0, 0, 1).applyQuaternion(lean), new Vector3(0, 1, 0).applyQuaternion(lean)];
    const q = levelHead(face, crown);
    const [f, c] = [face.clone().applyQuaternion(q), crown.clone().applyQuaternion(q)];
    expect(Math.asin(f.y)).toBeCloseTo(0.09, 2);
    expect(c.y).toBeGreaterThan(0.99);
    expect(Math.atan2(f.x, f.z)).toBeCloseTo(Math.atan2(face.x, face.z), 5);
    expect(levelHead(new Vector3(0, -1, 0.1), new Vector3(0, 0.1, 1)).angleTo(new Quaternion())).toBeCloseTo(0.95, 5);
  });
  it('holds the lance in a closed fist: its leather all round the shaft, none of it through it', async () => {
    await MeshoptDecoder.ready;
    const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read('public/models/belluaire-meshy.glb')).getRoot();
    const skin = root.listSkins()[0];
    const bone = skin.listJoints().findIndex((j) => j.getName() === 'rider_RightFingers');
    const inFist = new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(bone, []));
    const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0')!.listPrimitives()[0];
    const [pos, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((k) => prim.getAttribute(k)!);
    const round = new Set<number>();
    for (let i = 0; i < pos.getCount(); i++) {
      if (joints.getElement(i, [])[0] !== bone || weights.getElement(i, [])[0] < 0.99) continue;
      const v = new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(inFist).multiplyScalar(1000);
      const r = Math.hypot(v.x, v.y);
      expect(r, `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.z.toFixed(1)}`).toBeGreaterThan(3.4); // the hexagonal shaft's flats
      if (r < 6) round.add(Math.floor(((Math.atan2(v.y, v.x) + Math.PI) / (2 * Math.PI)) * 7.999));
    }
    expect(round.size).toBe(8);
  });
});

describe('the poisoned blade\'s smoke (404)', () => {
  it('follows the arc between two frames, the short way round, not the chord', () => {
    const hub = new Vector3(5, 0, 5);
    const at = (deg: number) => new Vector3(5 + 2 * Math.cos((deg * Math.PI) / 180), 1, 5 + 2 * Math.sin((deg * Math.PI) / 180));
    for (const [a, b, mid] of [[0, 80, 40], [170, -150, -170], [-170, 150, 170]]) expect(roundArc(at(a), at(b), hub, 0.5).distanceTo(at(mid)), `${a} to ${b}`).toBeLessThan(1e-6);
  });
  it('shows from the cut on and goes once its last wisp has', () => {
    const smoke = new Miasma();
    const blade = (x: number, z: number): [Vector3, Vector3] => [new Vector3(x, 1, z), new Vector3(x / 2, 1, z / 2)];
    smoke.step(0.1);
    expect(smoke.mesh.visible).toBe(false);
    smoke.cut(blade(2, 0), blade(0, 2), new Vector3(), 1 / 30, 1);
    smoke.step(0.1);
    expect(smoke.mesh.visible).toBe(true);
    smoke.step(5);
    expect(smoke.mesh.visible).toBe(false);
  });
});
