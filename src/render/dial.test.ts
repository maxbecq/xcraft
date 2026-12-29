import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, depthOf, LOOK_SCALE, MODULES } from '../data';
import { FP } from '../sim/fixed';
import { dialThickening, haloBand, pixelsAlong, TICK_GAP, TICK_LONG, TICK_SPACING, tickFade } from './dial';
import { HEXES } from './module-places';
import { RING_OVER, ringRadius, UNIT_SCALE } from './units';
// Node's file system, reached at run time (the project carries no Node types), as in pivots.test.ts.
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array };

describe('the selection dial', () => {
  // Its ticks straddled the widened Conseil's ring (the user's report of 2026-11-28): they start just outside the
  // ring drawn, whatever its size or override.
  const of = (type: string) => ringRadius({ type, radius: Math.round(((DEFS[type] as { radius?: number }).radius ?? (DEFS[type] as { size: number }).size / 2) * FP), def: DEFS[type] });
  it.each(['conseil', 'grandconseil', 'obelisque', 'caserne', 'serf'])('has its ticks clear of the ring of %s', (type) => {
    const r = of(type);
    expect(haloBand(r)[0]).toBeLessThan(r + TICK_GAP); // the ring's line ends before the ticks start
  });
  // Its halo spans the band from the ring's line out to the ticks' end, at every size (the user's report of 2026-11-28).
  it.each(['conseil', 'grandconseil', 'obelisque', 'caserne', 'serf'])('has its halo over the tick band of %s', (type) => {
    const r = of(type);
    const [inner, outer] = haloBand(r);
    expect(inner).toBeGreaterThan(r);
    expect(inner).toBeLessThan(r + TICK_GAP);
    expect(outer).toBeCloseTo(r + TICK_GAP + TICK_LONG, 6);
  });
  // A phone held sideways at the starting zoom: about 34 pixels a tile across the screen, depth squeezed by the 35°
  // tilt. Its ticks faded out there with one pixel size for every direction (the user's report of 2026-11-29).
  it('keeps its ticks on a phone at the starting zoom, all round', () => {
    const tile = 34;
    const dx: [number, number] = [1 / tile, 0];
    const dy: [number, number] = [0, 1 / (tile * Math.sin((35 * Math.PI) / 180))];
    expect(pixelsAlong(dx, dy, [1, 0])).toBeCloseTo(tile, 6);
    for (const v of [[1, 0], [0, 1], [Math.SQRT1_2, Math.SQRT1_2]] as [number, number][]) expect(tickFade(TICK_SPACING * pixelsAlong(dx, dy, v))).toBeGreaterThan(0.9);
    // The old size, one for every direction (the length of fwidth), and the old fade (3 to 6 pixels) hid them.
    const gap = TICK_SPACING / Math.hypot(dx[0] + dy[0], dx[1] + dy[1]);
    const t = Math.min(1, Math.max(0, (gap - 3) / 3));
    expect(t * t * (3 - 2 * t)).toBeLessThan(0.1);
  });
  it('fades its ticks where they would crowd, zoomed far out', () => expect(tickFade(1.5)).toBe(0));
  // Thicker as it shows smaller (the user's request of 2026-11-29), in CSS pixels a tile: the fine dial kept zoomed in
  // on a large screen, all of the thickening on a phone or zoomed right out.
  it('thickens as it shows smaller on screen', () => {
    const desktopNear = 1080 / 12; // a 1080-pixel-high window at the closest zoom
    const desktopStart = 768 / 17;
    const desktopFar = 768 / 40;
    const phone = 844 / 26; // an upright phone's starting zoom
    expect(dialThickening(desktopNear)).toBe(0);
    expect(dialThickening(desktopStart)).toBeGreaterThan(0);
    expect(dialThickening(phone)).toBeGreaterThan(dialThickening(desktopStart));
    expect(dialThickening(desktopFar)).toBe(1);
    for (let s = 10; s < 100; s += 5) expect(dialThickening(s + 5)).toBeLessThanOrEqual(dialThickening(s));
  });
});

/** A model file's bounds (its nodes' transforms and its positions' own min and max, normalised ones scaled back). */
function bounds(file: string): Box3 {
  const b = readFileSync(file);
  const j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true))));
  const box = new Box3();
  const walk = (i: number, parent: Matrix4) => {
    const n = j.nodes[i];
    const m = n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(new Vector3(...(n.translation ?? [0, 0, 0])), new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new Vector3(...(n.scale ?? [1, 1, 1])));
    const w = parent.clone().multiply(m);
    for (const p of n.mesh === undefined ? [] : j.meshes[n.mesh].primitives) {
      const a = j.accessors[p.attributes.POSITION];
      const k = a.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 } as Record<number, number>)[a.componentType] : 1;
      for (const x of [a.min[0], a.max[0]]) for (const y of [a.min[1], a.max[1]]) for (const z of [a.min[2], a.max[2]]) box.expandByPoint(new Vector3(x / k, y / k, z / k).applyMatrix4(w));
    }
    for (const c of n.children ?? []) walk(c, w);
  };
  for (const i of j.scenes[j.scene ?? 0].nodes) walk(i, new Matrix4());
  return box;
}

describe('the selection ring of a model wider than its footprint', () => {
  // The Grenier à silo's ring touched its walls (the user's remark of 2026-11-28); so did those scaled up by LOOK_SCALE.
  it.each(['silo', 'creaturium', 'supreme', 'grandconseil', 'grenier', 'caserne'])('stands clear of %s', (type) => {
    const b = bounds(`public/models/${type}-meshy.glb`);
    const half = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * (LOOK_SCALE[type] ?? 1);
    const d = DEFS[type] as { size: number; kind: string };
    expect(ringRadius({ type, radius: (d.size * FP) / 2, def: d })).toBeGreaterThanOrEqual(1.15 * half);
  });
});

describe('the Grande Alchimisterie beside the Alchimisterie it comes from', () => {
  // Made lower than it, the building shrank as its evolution ended (the user 26/12): scaled in its file, 1.2 across and 1.375 up.
  it('stands as tall, within a fifth of a tile of its footprint and inside its selection ring', () => {
    const [from, to] = ['alchimisterie', 'grandealchimisterie'].map((t) => bounds(`public/models/${t}-meshy.glb`));
    expect(to.max.y / from.max.y).toBeGreaterThanOrEqual(1);
    expect(to.max.y / from.max.y).toBeLessThanOrEqual(1.1);
    const half = Math.max(-to.min.x, to.max.x, -to.min.z, to.max.z);
    expect(half).toBeLessThan((DEFS.grandealchimisterie as BuildingDef).size / 2 + 0.2);
    expect(half).toBeLessThan(ringRadius({ type: 'grandealchimisterie', radius: 1.5 * FP, def: DEFS.grandealchimisterie }));
  });
});

describe("the Portail's ring", () => {
  it('goes round its body alone, inside its modules', () => {
    const b = bounds('public/models/portail-meshy.glb');
    const r = ringRadius({ type: 'portail', radius: 1.5 * FP, def: DEFS.portail });
    expect(r).toBeGreaterThan(Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z));
    expect(r).toBeLessThan(1.95);
  });
  it('clears the ground under each of its modules', () => {
    const host = (DEFS.portail as BuildingDef).size;
    const middles = MODULES.portail.map(([, type, [x, y]]) => {
      const d = DEFS[type] as BuildingDef;
      return [x + d.size / 2 - host / 2, y + depthOf(d) / 2 - host / 2];
    });
    expect([...RING_OVER.portail].sort()).toEqual(middles.sort());
  });
});

describe("the Portail's empty platforms", () => {
  // Backlog 459: each under the module's own, which rises on it: the same contour, within its bevel, in the same place.
  // (The Cuve's arch and the Laboratoire's rings aside: their sides away from the Portail, and the platform's front.)
  it.each(['modminiportail', 'modcuvegenetique', 'modlaboratoire'])('lies where %s stands', (type) => {
    const b = bounds(`public/models/${type}-meshy.glb`);
    const [xs, zs] = [HEXES[type].map((p) => p[0]), HEXES[type].map((p) => p[1])];
    if (type !== 'modminiportail') expect(b.min.x).toBeCloseTo(Math.min(...xs), 1);
    if (type !== 'modcuvegenetique') expect(b.max.x).toBeCloseTo(Math.max(...xs), 1);
    expect(b.max.z).toBeCloseTo(Math.max(...zs), 1);
  });
  // The Trône's, the Psycho-assembleur's and the Orbe's (backlog 698): each module's sides away from its building (the Trône's links run the other way).
  it.each([['modconcentrateur', 1, -1], ['modporte', -1, 1], ['modrelais', 1, 1], ['modassembleur', -1, 1], ['modbalise', 1, 1], ['modtotem', 1, -1], ['modpyramide', -1, 1], ['modautel', 1, 1], ['modobservatoire', 1, -1]] as const)('lies where %s stands', (type, x, z) => {
    const b = bounds(`public/models/${type}-meshy.glb`);
    const far = (axis: 0 | 1, sign: number) => sign * Math.max(...HEXES[type].map((p) => p[axis] * sign));
    expect(x > 0 ? b.max.x : b.min.x).toBeCloseTo(far(0, x), 1);
    expect(z > 0 ? b.max.z : b.min.z).toBeCloseTo(far(1, z), 1);
  });
});

describe('the selection ring of a Z unit on the ground', () => {
  // The Drone de combat's legs reached out of its ring (the user, 11/12): each round the body drawn, its legs' tips.
  it.each(['dronecombat', 'drone', 'quadripode', 'hexapode', 'octopode'])('fits the body of %s', (type) => {
    const b = bounds(`public/models/${type}-meshy.glb`);
    const half = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * UNIT_SCALE;
    const r = ringRadius({ type, radius: (DEFS[type] as { radius: number }).radius * FP, def: DEFS[type] });
    expect(r).toBeGreaterThanOrEqual(0.9 * half);
    expect(r).toBeLessThanOrEqual(1.15 * half);
  });
});
