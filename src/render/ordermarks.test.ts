import { Matrix4, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { type GameMap } from '../map';
import { OrderMarks } from './ordermarks';

const [W, H] = [32, 32];
const flat = (): GameMap => ({ width: W, height: H, level: new Uint8Array(W * H), ramp: new Array(W * H).fill(null), rampStep: new Uint8Array(W * H) });

describe('the move mark handing over to the held mark', () => {
  it('ends the very frame the held mark starts, on the mark’s own spot, held to the end', () => {
    const scene = new Scene();
    const marks = new OrderMarks(scene, flat());
    // Internals read through a cast: the move mark's mesh (the first in the pool) and the held marks' instances.
    const inner = marks as unknown as { marks: { mesh: { visible: boolean; material: { uniforms: Record<string, { value: number }> } } }[]; held: { count: number; getMatrixAt(i: number, m: Matrix4): void } };
    const mark = inner.marks[0].mesh;
    marks.show('move', 10, 10, 0.6, 1000, 0.6);
    expect(mark.material.uniforms.land.value).toBeCloseTo(0.625, 5);
    // The units' destination, a sim tick later and a little off the click (a group spread round it).
    let now = 1050;
    for (; now < 1000 + 600; now += 16) {
      marks.update(now);
      marks.hold([[10.4, 9.8]], 0.6, now);
      expect(mark.visible).toBe(true);
      expect(inner.held.count).toBe(0);
      expect(mark.material.uniforms.keep.value).toBe(1); // handed over: no fade at its end
    }
    marks.update(now);
    marks.hold([[10.4, 9.8]], 0.6, now);
    expect(mark.visible).toBe(false);
    expect(inner.held.count).toBe(1);
    const m = new Matrix4();
    inner.held.getMatrixAt(0, m);
    expect([m.elements[12], m.elements[14]]).toEqual([10, 10]); // where the move mark was, not the destination
  });
  it('fades out when no held mark takes over (the units already there)', () => {
    const marks = new OrderMarks(new Scene(), flat());
    const mark = (marks as unknown as { marks: { mesh: { material: { uniforms: Record<string, { value: number }> } } }[] }).marks[0].mesh;
    marks.show('move', 10, 10, 0.6, 1000, 0.375);
    marks.update(1100);
    marks.hold([], 0.375, 1100);
    expect(mark.material.uniforms.keep.value).toBe(0);
  });
});
