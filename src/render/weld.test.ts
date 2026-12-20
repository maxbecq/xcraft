import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { weld } from './weld';

describe('weld', () => {
  it('merges exactly as mergeVertices does', () => {
    let s = 7;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
    const pool = Array.from({ length: 200 }, () => [rnd() * 50 - 25, rnd() * 3, rnd() * 50, rnd(), rnd(), rnd(), rnd() * 9, rnd() * 9, rnd() < 0.5 ? 0 : rnd()]);
    const pos: number[] = [], col: number[] = [], uv: number[] = [], fuse: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const p = pool[Math.floor(rnd() * pool.length)].slice();
      if (rnd() < 0.1) p[0] += 2e-5; // within the tolerance: merged by both
      if (rnd() < 0.05) p[3] += 0.01; // another colour: kept apart
      pos.push(p[0], p[1], p[2]); col.push(p[3], p[4], p[5]); uv.push(p[6], p[7]); fuse.push(p[8]);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setAttribute('fuse', new Float32BufferAttribute(fuse, 1));
    const a = mergeVertices(g), b = weld(g);
    expect(b.getAttribute('position').count).toBeLessThan(3000);
    expect([...b.getIndex()!.array]).toEqual([...a.getIndex()!.array]);
    for (const n of ['position', 'color', 'uv', 'fuse']) expect([...b.getAttribute(n).array]).toEqual([...a.getAttribute(n).array]);
  });
});
