import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { campOf, shard } from './blast';

describe('destroyed buildings (blast.ts)', () => {
  it('burn the fire of their camp: normal for Humains and Z, blue for Isdaris, greenish for Dieux', () => {
    expect([campOf('humains'), campOf('z'), campOf('isdaris'), campOf('dieux'), campOf(undefined)]).toEqual([0, 0, 1, 2, 0]);
  });

  it('break into shards, not cubes: closed, more than six faces, uneven, the same for the same seed', () => {
    for (const beam of [false, true]) {
      const g = shard(5, beam);
      const p = g.getAttribute('position');
      // flat faces: three corners each, never two faces sharing their corners' normals as a box's do
      expect(p.count % 3).toBe(0);
      expect(p.count / 3).toBeGreaterThan(12);
      // closed: every corner's place is shared by at least three faces
      const seen = new Map<string, number>();
      const v = new Vector3();
      for (let i = 0; i < p.count; i++) {
        const k = v.fromBufferAttribute(p, i).toArray().map((x) => (Math.round(x * 1e4) / 1e4 + 0).toFixed(4)).join();
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
      expect(Math.min(...seen.values())).toBeGreaterThanOrEqual(3);
      // uneven: its corners not all at one distance from its middle
      const d = [...seen.keys()].map((k) => Math.hypot(...k.split(',').map(Number)));
      expect(Math.max(...d) - Math.min(...d)).toBeGreaterThan(0.05);
      expect(shard(5, beam).getAttribute('position').array).toEqual(p.array);
    }
  });
});
