import { Group, Object3D, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';
import { FACE_TO } from './effects';
import { cannon, EntityRenderer } from './units';

// Node's file system, reached at run time (the project carries no Node types): the files as served.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };

const map: GameMap = { width: 24, height: 24, level: new Uint8Array(576), ramp: new Array(576).fill(null), rampStep: new Uint8Array(576) };
beforeEach(() => void vi.spyOn(performance, 'now').mockReturnValue(1000));
afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals(), FACE_TO.clear()));

/** The model's nodes, no mesh, drawn as large as in play. */
function tank(): Group {
  const b = readFileSync('public/models/pegase-meshy.glb');
  const { nodes } = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true)))) as { nodes: { name: string; translation?: [number, number, number]; children?: number[]; extras?: object }[] };
  const all = nodes.map((n) => {
    const o = Object.assign(new Object3D(), { name: n.name, userData: n.extras ?? {} });
    o.position.set(...(n.translation ?? [0, 0, 0]));
    return o;
  });
  nodes.forEach((n, i) => n.children?.forEach((c) => all[i].add(all[c])));
  const model = new Group();
  model.add(...all.filter((o) => !o.parent));
  model.scale.setScalar(1.65);
  model.position.set(12, 0, 12);
  return model;
}

/** Shoots at what stands (dx, dz) tiles off, its middle at height `y`: how far its bore lies off the line to it (rad), and how long the shot waits (s). */
function shoot(dx: number, y: number, dz: number): { off: number; wait: number } {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const model = tank();
  model.userData.turret = cannon(model);
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void; aimHeight(): number; muzzle(id: number): Vector3 };
  units.aimHeight = () => y;
  units.views.set(7, { type: 'pegase', model });
  const e = { id: 7, x: 12 * FP, y: 12 * FP, px: 12 * FP, py: 12 * FP, order: null, def: { kind: 'unit' } };
  FACE_TO.clear();
  units.aimShots({ tick: 1, entities: new Map([[7, e]]), shots: [{ x1: e.x, y1: e.y, x2: e.x + dx * FP, y2: e.y + dz * FP, kind: 'ranged', id: 7 }] } as unknown as World);
  const bore = model.getObjectByName('zcanon')!.getWorldDirection(new Vector3());
  return { off: bore.angleTo(new Vector3(12 + dx, y, 12 + dz).sub(units.muzzle(7))), wait: (FACE_TO.get(7)?.fires ?? 1) - 1 };
}

it("the Char Pégase's bore lies on the line of its shot: far, at contact, up and down a level, on a flyer, to its side", () => {
  for (const at of [[0, 0.5, 8], [0, 0.5, 4], [0, 0.5, 1.35], [0, 1.75, 4], [0, -0.75, 4], [2, 1.9, 3], [-4, 0.5, 0.5], [3, 0.5, -1]] as [number, number, number][]) {
    const { off, wait } = shoot(...at);
    expect(off, at.join()).toBeLessThan(0.01);
    expect(wait).toBe(0);
  }
});

it('its shot at what is behind it waits for the hull to come round, its cannon never through its rear', () => {
  expect(shoot(0, 0.5, -4).wait).toBeCloseTo((Math.PI - 2.05) / 9, 3);
});
