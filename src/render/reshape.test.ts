import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { reshapeEnd, reshapeStart, reshapeStep, reshapeTrunk } from './reshape';

/** A morphing trunk file of one triangle (ygg_morph.py's layout). */
function file(start: number[], end: number[]): ArrayBuffer {
  const n = 3, m = 3;
  const buf = new ArrayBuffer(8 + n * 24 + n * 8 + m * 2 + n * 9);
  const dv = new DataView(buf);
  dv.setUint32(0, n, true), dv.setUint32(4, m, true);
  new Float32Array(buf, 8, n * 3).set(start);
  new Float32Array(buf, 8 + n * 12, n * 3).set(end);
  new Uint16Array(buf, 8 + n * 24 + n * 8, m).set([0, 1, 2]);
  new Int8Array(buf, 8 + n * 24 + n * 8 + m * 2, n * 6).fill(127);
  return buf;
}

it('puts the morphing trunk between the two trunks, each end in its own frame, and gives everything back', () => {
  const root = new Group();
  const a = new Group(), b = new Group();
  const wood = () => Object.assign(new MeshStandardMaterial(), { name: 'meshy' });
  const ma = new Mesh(new BoxGeometry(), wood()), mb = new Mesh(new BoxGeometry(), wood());
  ma.position.y = 2;
  mb.scale.setScalar(3);
  a.add(ma), b.add(mb), root.add(a, b);
  const matA = ma.material, matB = mb.material;
  const r = reshapeStart(a, b, root);
  reshapeTrunk(r, file([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const trunk = r.trunk!;
  expect(trunk.parent).toBe(root);
  const at = (name: string, i: number) => new Vector3().fromBufferAttribute(trunk.geometry.getAttribute(name), i).applyMatrix4(trunk.matrix);
  expect(at('position', 1).toArray()).toEqual([1, 2, 0]);
  expect(at('aEnd', 2).toArray()).toEqual([0, 0, 3]);
  reshapeStep(r, 0.1);
  expect(trunk.visible).toBe(false);
  expect(ma.visible).toBe(true);
  expect(mb.visible).toBe(false);
  reshapeStep(r, 0.5);
  expect(trunk.visible).toBe(true);
  expect(ma.visible).toBe(false);
  expect(r.t.value).toBeGreaterThan(0.3);
  expect(r.t.value).toBeLessThan(0.7);
  reshapeStep(r, 1);
  expect(trunk.visible).toBe(false);
  expect(mb.visible).toBe(true);
  reshapeEnd(r);
  expect(trunk.parent).toBeNull();
  expect(ma.material).toBe(matA);
  expect(mb.material).toBe(matB);
  expect(ma.visible && mb.visible).toBe(true);
});
