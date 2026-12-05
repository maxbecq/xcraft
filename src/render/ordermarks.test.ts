import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { type GameMap, heightAt } from '../map';
import { OrderMarks } from './ordermarks';

const [W, H] = [32, 32];
/** Rough ground: a plateau (level 1) east of x = 10, so a mark at x = 10 straddles its edge. */
const rough = (): GameMap => {
  const level = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) level.fill(1, y * W + 10, (y + 1) * W);
  return { width: W, height: H, level, ramp: new Array(W * H).fill(null), rampStep: new Uint8Array(W * H) };
};
type Inner = { marks: { mesh: { visible: boolean; position: { x: number; z: number }; geometry: { getAttribute(n: string): { array: ArrayLike<number> } }; material: { uniforms: Record<string, { value: number }> } } }[] };
const meshes = (marks: OrderMarks) => (marks as unknown as Inner).marks.map((m) => m.mesh);
const ys = (mesh: Inner['marks'][0]['mesh']) => Array.from(mesh.geometry.getAttribute('position').array).filter((_, i) => i % 3 === 1);

describe('the move mark handing over to the held mark', () => {
  it('becomes the held mark itself: on rough ground, the same draped square, frozen on its last image', () => {
    const map = rough();
    const marks = new OrderMarks(new Scene(), map);
    const [mark] = meshes(marks);
    marks.show('move', 10, 10, 0.6, 1000, 0.6);
    expect(mark.material.uniforms.land.value).toBeCloseTo(0.625, 5);
    const draped = ys(mark);
    expect(new Set(draped.map((y) => y.toFixed(3))).size).toBeGreaterThan(1); // it does lie over the relief
    // The units' destination, a sim tick later and a little off the click (a group spread round it).
    let now = 1050;
    for (; now < 1000 + 600; now += 16) {
      marks.update(now);
      marks.hold([[10.4, 9.8]], 0.6, now);
      expect(mark.visible).toBe(true);
      expect(mark.material.uniforms.keep.value).toBe(1); // handed over: no fade at its end
    }
    for (const end = now + 2000; now < end; now += 16) {
      marks.update(now);
      marks.hold([[10.4, 9.8]], 0.6, now);
      expect(mark.visible).toBe(true);
      expect(mark.material.uniforms.t.value).toBe(1);
      expect(meshes(marks).filter((m) => m.visible)).toHaveLength(1);
    }
    expect(ys(mark)).toEqual(draped); // not moved, not flattened
    expect([mark.position.x, mark.position.z]).toEqual([10, 10]); // where the move mark was, not the destination
    // Zoomed out, it widens with the view as the held mark did, still over the ground.
    marks.update(now);
    marks.hold([[10.4, 9.8]], 0.9, now);
    const r = 0.9 / 0.625;
    expect(ys(mark)[0]).toBeCloseTo(heightAt(map, 10 - r, 10 - r) + 0.06, 5);
    // Reached: it goes.
    marks.update(now + 16);
    marks.hold([], 0.9, now + 16);
    expect(mark.visible).toBe(false);
  });
  it('fades out when no held mark takes over (the units already there)', () => {
    const marks = new OrderMarks(new Scene(), rough());
    const [mark] = meshes(marks);
    marks.show('move', 10, 10, 0.6, 1000, 0.375);
    marks.update(1100);
    marks.hold([], 0.375, 1100);
    expect(mark.material.uniforms.keep.value).toBe(0);
    marks.update(1700);
    marks.hold([], 0.375, 1700);
    expect(mark.visible).toBe(false);
  });
  it('units picked while already on their way: a held mark of their own over the ground, once its time has come', () => {
    const map = rough();
    const marks = new OrderMarks(new Scene(), map);
    marks.update(1000);
    marks.hold([[10, 10]], 0.6, 1000);
    expect(meshes(marks).some((m) => m.visible)).toBe(false);
    marks.update(1600);
    marks.hold([[10, 10]], 0.6, 1600);
    const up = meshes(marks).filter((m) => m.visible);
    expect(up).toHaveLength(1);
    expect(up[0].material.uniforms.land.value).toBe(1);
    expect(ys(up[0])[0]).toBeCloseTo(heightAt(map, 9.4, 9.4) + 0.06, 5);
  });
});
