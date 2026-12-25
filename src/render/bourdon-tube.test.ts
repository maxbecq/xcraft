import { Group, Object3D, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';
import { Effects, FACE_TO } from './effects';
import { EntityRenderer } from './units';

const map: GameMap = { width: 24, height: 24, level: new Uint8Array(576), ramp: new Array(576).fill(null), rampStep: new Uint8Array(576) };
beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
});
afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals(), FACE_TO.clear()));

type Lob = { age: number; flight: number; prev?: Vector3; to: Vector3 };
type Fx = { munition(ammo: string, s: object, from: Vector3, to: Vector3): boolean; flyLob(l: Lob, dt: number): boolean; lobs: Lob[]; later: { t: number; fn: () => void }[]; missile(): Object3D };

it("the Bourdon's four rockets leave its tube one after the other, along it, and end on their foe", () => {
  const units = new EntityRenderer(new Scene(), map);
  const model = new Group();
  model.position.set(12, 3, 12);
  model.rotation.y = 0.4;
  (units as unknown as { views: Map<number, unknown> }).views.set(7, { type: 'bourdon', model, root: new Group() });
  const mouth = units.muzzle(7)!;
  const way = new Vector3(Math.sin(0.4), 0, Math.cos(0.4));
  expect(mouth.clone().sub(model.position).dot(way)).toBeGreaterThan(1); // out ahead of its bow, not amidships
  for (const to of [new Vector3(14, 0.5, 17), new Vector3(14, 3.5, 17), new Vector3(12.5, 0.5, 13.5)]) {
    const fx = Object.assign(Object.create(Effects.prototype), { lobs: [], later: [], scene: new Scene(), muzzle: (id: number) => units.muzzle(id), model: () => model, flash() {}, missileTrail() {}, missile: () => new Object3D() }) as Fx;
    fx.munition('fusee', { id: 7, kind: 'ranged' }, mouth, to);
    expect(fx.later.map((l) => l.t)).toEqual([0.09, 0.18, 0.27]);
    for (const l of fx.later) l.fn();
    expect(fx.lobs).toHaveLength(4);
    for (const l of fx.lobs) {
      fx.flyLob(l, l.flight / 200);
      expect(l.prev!.clone().sub(mouth).angleTo(way)).toBeLessThan(0.06);
      fx.flyLob(l, l.flight * 0.99);
      expect(l.prev!.distanceTo(l.to)).toBeLessThan(0.1);
      expect(l.to.distanceTo(to)).toBeLessThan(0.6);
    }
  }
});

it('they wait for its bow to come round to what is behind it, not for one ahead or right under it', () => {
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void };
  units.views.set(7, { type: 'bourdon', heading: 0, model: new Group() });
  const wait = (dx: number, dy: number) => {
    FACE_TO.clear();
    units.aimShots({ tick: 1, entities: new Map(), shots: [{ x1: 0, y1: 0, x2: dx * FP, y2: dy * FP, kind: 'ranged', id: 7, to: 8 }] } as unknown as World);
    return (FACE_TO.get(7)?.fires ?? 1) - 1;
  };
  expect(wait(0, 5)).toBe(0);
  expect(wait(0, -0.1)).toBe(0);
  expect(wait(0, -5)).toBeCloseTo((Math.PI - 0.1) / 9, 3);
});
