import { BufferGeometry, Float32BufferAttribute, MathUtils, Triangle, Vector3 } from 'three';

const tri = new Triangle();
const normal = new Vector3();
const v = new Vector3();

/**
 * three's EdgesGeometry, the same lines in the same order, without its text keys: a point's rounded place and an edge's
 * two points were strings, built three and six times a triangle. The first Isdaris site of a type held a phone's frame
 * 170 ms for its skeleton's lines (CPU slowed 4 times; the Trône's Relais and Concentrateur, mesures 20/12). Here each
 * point's rounded place is a number (its first point with that place), an edge the pair of them.
 */
export function creases(geometry: BufferGeometry, thresholdAngle = 1): BufferGeometry {
  const precision = 1e4;
  const thresholdDot = Math.cos(MathUtils.DEG2RAD * thresholdAngle);
  const index = geometry.getIndex();
  const pos = geometry.getAttribute('position');
  const count = index ? index.count : pos.count;
  // each point's place, rounded as three rounds it, as the number of the first point with that place (open addressing)
  const ids = new Int32Array(pos.count).fill(-1);
  const keys = new Float64Array(pos.count * 3);
  let size = 1;
  while (size < pos.count * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1);
  let unique = 0;
  const idOf = (i: number): number => {
    if (ids[i] >= 0) return ids[i];
    const x = Math.round(pos.getX(i) * precision), y = Math.round(pos.getY(i) * precision), z = Math.round(pos.getZ(i) * precision);
    let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h];
      if (j < 0) {
        keys.set([x, y, z], unique * 3);
        table[h] = unique;
        return (ids[i] = unique++);
      }
      if (keys[j * 3] === x && keys[j * 3 + 1] === y && keys[j * 3 + 2] === z) return (ids[i] = j);
      h = (h + 1) & (size - 1);
    }
  };
  // the edges seen once, in the order met (three's Map kept that order): their points' ids, their two points, their
  // triangle's normal, and whether their sibling was met since; found by their ids' pair (open addressing again)
  const ea = new Int32Array(count), eb = new Int32Array(count), from = new Int32Array(count), to = new Int32Array(count);
  const normals = new Float64Array(count * 3);
  const met = new Uint8Array(count);
  let esize = 1;
  while (esize < count * 2) esize <<= 1;
  const etable = new Int32Array(esize).fill(-1);
  let slots = 0;
  const slotOf = (a: number, b: number, add: boolean): number => {
    let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) & (esize - 1);
    for (;;) {
      const e = etable[h];
      if (e < 0) return add ? (etable[h] = slots) : -1;
      if (ea[e] === a && eb[e] === b) return e;
      h = (h + 1) & (esize - 1);
    }
  };
  const vertices: number[] = [];
  const at = [0, 0, 0];
  const id = [0, 0, 0];
  const corner = [tri.a, tri.b, tri.c];
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k++) {
      at[k] = index ? index.getX(i + k) : i + k;
      corner[k].fromBufferAttribute(pos, at[k]);
      id[k] = idOf(at[k]);
    }
    tri.getNormal(normal);
    if (id[0] === id[1] || id[1] === id[2] || id[2] === id[0]) continue; // degenerate
    for (let j = 0; j < 3; j++) {
      const n = (j + 1) % 3;
      const sibling = slotOf(id[n], id[j], false);
      if (sibling >= 0 && !met[sibling]) {
        if (normal.x * normals[sibling * 3] + normal.y * normals[sibling * 3 + 1] + normal.z * normals[sibling * 3 + 2] <= thresholdDot) vertices.push(corner[j].x, corner[j].y, corner[j].z, corner[n].x, corner[n].y, corner[n].z);
        met[sibling] = 1;
      } else {
        const e = slotOf(id[j], id[n], true);
        if (e !== slots) continue; // already there
        [ea[e], eb[e], from[e], to[e]] = [id[j], id[n], at[j], at[n]];
        normals.set([normal.x, normal.y, normal.z], e * 3);
        slots++;
      }
    }
  }
  for (let e = 0; e < slots; e++) {
    if (met[e]) continue;
    v.fromBufferAttribute(pos, from[e]);
    vertices.push(v.x, v.y, v.z);
    v.fromBufferAttribute(pos, to[e]);
    vertices.push(v.x, v.y, v.z);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  return out;
}
