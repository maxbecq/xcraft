import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFS, LOOK_SCALE } from '../data';
import { FP } from '../sim/fixed';
import { haloBand, ringRadius, TICK_GAP, TICK_LONG } from './units';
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
  it.each(['silo', 'creaturium', 'portail', 'supreme', 'grandconseil', 'grenier', 'caserne'])('stands clear of %s', (type) => {
    const b = bounds(`public/models/${type}-meshy.glb`);
    const half = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * (LOOK_SCALE[type] ?? 1);
    const d = DEFS[type] as { size: number; kind: string };
    expect(ringRadius({ type, radius: (d.size * FP) / 2, def: d })).toBeGreaterThanOrEqual(1.15 * half);
  });
});
