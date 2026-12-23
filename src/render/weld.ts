import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Steps, whole } from './slices';

const STEP = 8192;

/**
 * three's mergeVertices for an unindexed geometry of plain float attributes, the same points merged in the same order,
 * without its text key per point: the ground's (the terrain smoothed, 0.9.284) took 1.6 s of an iPhone's load (CPU
 * slowed 4 times). Each point's values are rounded as three rounds them, hashed to a number, and compared in full.
 * Anything else (an index, interleaved or normalized attributes, morphs) goes to mergeVertices.
 */
export const weld = (geometry: BufferGeometry, tolerance = 1e-4): BufferGeometry => whole(weldSteps(geometry, tolerance));

/** The same, a few thousand points at a time (render/slices.ts). */
export function* weldSteps(geometry: BufferGeometry, tolerance = 1e-4): Steps<BufferGeometry> {
  const names = Object.keys(geometry.attributes);
  const attrs = names.map((n) => geometry.getAttribute(n) as BufferAttribute);
  if (geometry.getIndex() || Object.keys(geometry.morphAttributes).length || attrs.some((a) => !a.isBufferAttribute || a.normalized || !(a.array instanceof Float32Array))) return mergeVertices(geometry, tolerance);
  tolerance = Math.max(tolerance, Number.EPSILON);
  const mult = Math.pow(10, Math.log10(1 / tolerance));
  const add = tolerance * 0.5 * mult;
  const count = geometry.getAttribute('position').count;
  const width = attrs.reduce((s, a) => s + a.itemSize, 0);
  const keys = new Float64Array(count * width);
  // The loops in functions of their own: in the generator itself they ran at half the speed.
  const round = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      let o = i * width;
      for (const a of attrs) for (let k = 0, s = a.itemSize, arr = a.array; k < s; k++) keys[o++] = Math.trunc(arr[i * s + k] * mult + add);
    }
  };
  for (let i = 0; i < count; i += STEP) {
    yield;
    round(i, Math.min(count, i + STEP));
  }
  const seen = new Map<number, number[]>(); // hash: first points (source indices) with it
  const source: number[] = [];
  const out = new Uint32Array(count);
  const merge = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      let h = 0;
      for (let k = 0, o = i * width; k < width; k++) h = (Math.imul(h, 31) + (keys[o + k] | 0)) | 0;
      let found = -1;
      const bucket = seen.get(h);
      if (bucket) for (const j of bucket) {
        let same = true;
        for (let k = 0, a = i * width, b = source[j] * width; k < width && same; k++) same = keys[a + k] === keys[b + k];
        if (same) { found = j; break; }
      }
      if (found < 0) {
        found = source.length;
        source.push(i);
        if (bucket) bucket.push(found);
        else seen.set(h, [found]);
      }
      out[i] = found;
    }
  };
  for (let i = 0; i < count; i += STEP) {
    yield;
    merge(i, Math.min(count, i + STEP));
  }
  yield;
  const result = geometry.clone();
  for (const [n, a] of names.map((n, i) => [n, attrs[i]] as const)) {
    const s = a.itemSize;
    const arr = new Float32Array(source.length * s);
    for (let j = 0; j < source.length; j++) for (let k = 0; k < s; k++) arr[j * s + k] = a.array[source[j] * s + k];
    result.setAttribute(n, new Float32BufferAttribute(arr, s));
  }
  result.setIndex(new BufferAttribute(out, 1)); // the indices as they are: a list of them took a megabyte array and its sweep
  return result;
}
