import { describe, expect, it, vi } from 'vitest';
import { type InstancedMesh, Matrix4, Quaternion, Scene, Texture, TextureLoader, Vector3 } from 'three';
import { Blasts, campOf, shard } from './blast';

it("the Canon orbital's explosion stays within the zone it strikes; its smoke outlives the beam, gone 4 s after", () => {
  vi.spyOn(TextureLoader.prototype, 'load').mockReturnValue(new Texture());
  const scene = new Scene();
  const b = new Blasts(scene);
  const mesh = scene.children[0] as InstancedMesh;
  const R = 2, m = new Matrix4(), p = new Vector3(), s = new Vector3(), q = new Quaternion();
  b.strike(new Vector3(), R, 1);
  let far = 0, last = 0;
  for (let t = 0; t < 5; t += 1 / 30) {
    b.begin(1 / 30);
    b.end(1 / 30, null);
    if (mesh.count) last = t;
    for (let i = 0; i < mesh.count && t < 0.3; i++) {
      mesh.getMatrixAt(i, m);
      m.decompose(p, q, s);
      far = Math.max(far, Math.hypot(p.x, p.z) + s.x / 2);
    }
  }
  expect(far).toBeLessThanOrEqual(R);
  expect(last).toBeGreaterThan(1.9); // the beam is gone at 0.9 s
  expect(last).toBeLessThan(4);
});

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
