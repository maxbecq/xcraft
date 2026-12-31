import { Group, Object3D, Quaternion, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';
import { Effects, FACE_TO, jetOver, lobLaunch } from './effects';
import { boreStance, EntityRenderer } from './units';

const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };
const map: GameMap = { width: 24, height: 24, level: new Uint8Array(576), ramp: new Array(576).fill(null), rampStep: new Uint8Array(576) };
const ARC = Math.PI / 3;
afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals(), FACE_TO.clear()));

/** The model's nodes, no mesh. */
function cart(): Group {
  const b = readFileSync('public/models/cuve-meshy.glb');
  const { nodes } = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true)))) as { nodes: { name: string; translation?: number[]; rotation?: number[]; children?: number[] }[] };
  const all = nodes.map((n) => {
    const o = Object.assign(new Object3D(), { name: n.name });
    o.position.fromArray(n.translation ?? [0, 0, 0]);
    o.quaternion.copy(new Quaternion().fromArray(n.rotation ?? [0, 0, 0, 1]));
    return o;
  });
  nodes.forEach((n, i) => n.children?.forEach((c) => all[i].add(all[c])));
  const model = new Group();
  model.add(...all.filter((o) => !o.parent));
  model.position.set(12, 0, 12);
  return model;
}

/** Fires at `deg` to its side, `far` tiles off: the bore's angle to the jet's start (degrees), its mount's turn, the jet's wait (s). */
function shoot(deg: number, far = 6): { off: number; yaw: number; wait: number } {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  const model = cart();
  FACE_TO.clear();
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void; muzzle(id: number, second: boolean, to: Vector3): Vector3; boreOf(id: number): { mouth: Vector3; axis: Vector3 } };
  units.views.set(7, { type: 'cuve', model });
  const a = (deg * Math.PI) / 180, to = new Vector3(12 + Math.sin(a) * far, 0.5, 12 + Math.cos(a) * far);
  units.aimShots({ tick: 1, entities: new Map(), shots: [{ x1: 12 * FP, y1: 12 * FP, x2: to.x * FP, y2: to.z * FP, kind: 'ranged', id: 7, to: 8 }] } as unknown as World);
  const wait = (FACE_TO.get(7)?.fires ?? 1) - 1;
  const mouth = units.muzzle(7, false, to);
  const { axis } = units.boreOf(7);
  return { off: (axis.angleTo(lobLaunch('cuve', mouth, to, new Vector3())!) * 180) / Math.PI, yaw: model.userData.bore.yaw as number, wait };
}

it("the Réservoir's cannon turns on its cart to its shot, up to 60 degrees to either side, its jet waiting for it", () => {
  for (const deg of [-55, -20, 0, 35, 60]) {
    const s = shoot(deg);
    expect(s.off, `${deg}`).toBeLessThan(0.1);
    expect(Math.sign(s.yaw)).toBe(Math.sign(deg) || Math.sign(s.yaw));
    expect(s.wait).toBeCloseTo(Math.abs(s.yaw) < 0.1 ? 0 : Math.abs(s.yaw) / 5, 3);
  }
  for (const deg of [-120, 120]) expect(Math.abs(shoot(deg).yaw)).toBeCloseTo(ARC, 6);
});

it('its beast stands while the mount reaches the foe, and turns just enough past it', () => {
  expect(boreStance(1, 1 + ARC * 0.9)).toBe(1);
  expect(boreStance(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2 - ARC, 9);
  expect(Math.abs(Math.atan2(Math.sin(boreStance(3, -3)), Math.cos(boreStance(3, -3))))).toBeCloseTo(3, 9);
});

it('its cannon holds still while its jet leaves, then comes back onto a foe that walked on without a jump', () => {
  shoot(0);
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; inView: () => boolean; muzzle(id: number, second: boolean, to: Vector3): Vector3; layBore(v: unknown, dt: number): void };
  units.inView = () => true;
  const model = cart();
  const v = { type: 'cuve', model, root: model, aimAt: 0, aimTo: new Vector3(12, 0.5, 18) };
  units.views.set(7, v);
  units.muzzle(7, false, v.aimTo.clone());
  v.aimTo.x += 2; // some 20 degrees on
  const yaw = () => (model.userData.bore.yaw * 180) / Math.PI;
  const start = yaw(), at: number[] = [];
  for (let i = 0; i < 60; i++) (units.layBore(v, 1 / 60), at.push(yaw()));
  expect(at.slice(0, 27).every((y) => Math.abs(y - start) < 1e-6)).toBe(true); // 0.45 s, the jet's 0.44
  expect(Math.max(...at.map((y, i) => Math.abs(y - (at[i - 1] ?? start))))).toBeLessThan(2.5);
  expect(at[47] - start).toBeGreaterThan(15);
  expect(at[59]).toBeCloseTo(at[47], 1);
});

it('it bears on a foe right against it too', () => {
  for (const far of [1.2, 1.35, 1.5, 2]) for (const deg of [-50, -20, 0, 40, 60]) expect(shoot(deg, far).off, `${far} tiles, ${deg}`).toBeLessThan(1);
});

it('its jet rises over a relief in its way, and keeps its arc where there is none', () => {
  const from = new Vector3(0, 1.4, 0), to = new Vector3(6, 0.5, 0), T = 0.7;
  expect(jetOver(from, to, T, () => 0)).toBe(T);
  const cliff = (x: number) => (x > 2 && x < 4.5 ? 2.5 : 0);
  const long = jetOver(from, to, T, cliff);
  expect(long).toBeGreaterThan(T);
  for (let k = 0; k <= 1; k += 0.01) expect(1.4 - 0.9 * k + 7 * long * long * k * (1 - k), `${k}`).toBeGreaterThan(cliff(6 * k));
});

it("each dose of its Acide, dealt without an author, is its own jet and no tracer", () => {
  const fx = Effects.prototype as unknown as { acidOf(s: unknown, w: unknown): { id: number } | undefined };
  const cuve = (id: number, x: number, acid: number) => [id, { id, type: 'cuve', x, y: 0, acid, acidX: 5 * FP, acidY: 0 }] as const;
  const world = { entities: new Map([cuve(1, 0, 9), cuve(2, FP / 2, 9), cuve(3, 0, 0)]) };
  const dose = { x1: FP / 2, y1: 0, x2: 5 * FP, y2: 0, kind: 'ranged' };
  expect(fx.acidOf(dose, world)?.id).toBe(2); // the one it left
  expect(fx.acidOf({ ...dose, id: 2 }, world)).toBeUndefined(); // its plain shot
  expect(fx.acidOf({ ...dose, x2: 6 * FP }, world)).toBeUndefined(); // another's, elsewhere
});
