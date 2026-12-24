/*
 * The Belluaire's cut of 23/12 done again, piece by piece (backlog 612). One error for the whole model (decimate.mjs)
 * ate the rider, small beside his raptor: notched armour, a six-sided hat, reins in shreds; and it left the smooth
 * saddle cloth whole, 1920 triangles, as its cells share no vertex. Here the cloth's cells are welded and cut, and the
 * rider, his lance and the reins get the triangles that frees. The raptor's back, which came through the cloth beside
 * the rider's right thigh, is laid just under it. Every kept vertex keeps its UV, normal and weights.
 * Then belluaire-fist.mjs, as before. Usage: node tools/meshy/belluaire-recut.mjs <glb of before the 23/12 cut> out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const BUDGET = { rider: 1900, saddle: 700, raptor: 1240, rein: 90 };
const AXIS = [-0.005, -0.3]; // the body's axis (belluaire-seat.mjs SADDLE)
const CLEAR = 0.006; // how far under the cloth the raptor's back is kept

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const root = doc.getRoot();
const joints = root.listSkins()[0].listJoints().map((j) => j.getName());
const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const [pos, nor, uv, J, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((s) => prim.getAttribute(s));
const n = pos.getCount();
const P = new Float32Array(n * 3), A = new Float32Array(n * 5);
for (let i = 0; i < n; i++) {
  P.set(pos.getElement(i, []), i * 3);
  A.set(nor.getElement(i, []), i * 5);
  A.set(uv.getElement(i, []), i * 5 + 3);
}
const place = (i) => `${P[i * 3].toFixed(5)},${P[i * 3 + 1].toFixed(5)},${P[i * 3 + 2].toFixed(5)}`;

// --- the pieces, joined by the points they share
const up = new Map();
const find = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
for (let i = 0; i < n; i++) up.set(place(i), place(i));
const tris = [...prim.getIndices().getArray()];
for (let t = 0; t < tris.length; t += 3) for (const k of [1, 2]) up.set(find(place(tris[t])), find(place(tris[t + k])));
const pieces = new Map();
for (let t = 0; t < tris.length; t += 3) {
  const k = find(place(tris[t]));
  if (!pieces.has(k)) pieces.set(k, []);
  pieces.get(k).push(tris[t], tris[t + 1], tris[t + 2]);
}
const main = (i) => { const w = W.getElement(i, []); return joints[J.getElement(i, [])[w.indexOf(Math.max(...w))]]; };
const kind = (ix) => {
  const c = {};
  for (const i of ix) c[main(i)] = (c[main(i)] ?? 0) + 1;
  const [top] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  if (top === 'lance' || ix.length < 60) return 'whole';
  if (top.startsWith('rider_')) return 'rider';
  if (top === 'spine') return 'saddle';
  return c.rider_LeftHand ? 'rein' : 'raptor';
};
const by = { whole: [], rider: [], saddle: [], raptor: [], rein: [] };
for (const ix of pieces.values()) by[kind(ix)].push(ix);
if (by.saddle.length !== 1 || by.rein.length !== 2 || by.raptor.length !== 1) throw new Error('pieces not as expected');

// --- the cloth's cells welded: one vertex per point and colour
const first = new Map();
by.saddle[0] = by.saddle[0].map((i) => { const k = `${place(i)}|${A[i * 5 + 3].toFixed(4)},${A[i * 5 + 4].toFixed(4)}`; if (!first.has(k)) first.set(k, i); return first.get(k); });

// --- the cut, each piece to its budget; the model's box kept
const lo = [0, 1, 2].map((a) => Math.min(...tris.map((i) => P[i * 3 + a]))), hi = [0, 1, 2].map((a) => Math.max(...tris.map((i) => P[i * 3 + a])));
const lock = new Uint8Array(n);
for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) if (P[i * 3 + a] - lo[a] < 1e-5 || hi[a] - P[i * 3 + a] < 1e-5) lock[i] = 1;
// the gold trim's edges, where two colours meet, stay as drawn
const hues = new Map();
for (const i of by.saddle[0]) (hues.get(place(i)) ?? hues.set(place(i), new Set()).get(place(i))).add(i);
for (const h of hues.values()) if (h.size > 1) for (const i of h) lock[i] = 1;
const size = Math.max(...hi.map((v, a) => v - lo[a]));
const out = by.whole.flat(), cuts = {};
for (const [name, budget] of Object.entries(BUDGET)) {
  const all = name === 'rein' ? by.rein : [by[name].flat()]; // the rider's pieces cut together, to one error
  for (const ix of all) {
    const [cut, err] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(ix), P, 3, A, 5, [0.1, 0.1, 0.1, 1, 1].map((v) => v * (name === 'rider' ? 0.4 : 1)), lock, budget * 3, 1, name === 'saddle' ? ['Permissive'] : []);
    console.log(name, ix.length / 3, '>', cut.length / 3, `error ${(err * 100).toFixed(2)} %`);
    cuts[name] = [...cut];
    for (const i of cut) out.push(i);
  }
}

// --- the raptor's back under the cloth, on the cut shapes: seen from the body's axis, no point of its trunk's triangles
// further out than the cloth (its long flat faces bridged the hollow beside the rider's thigh)
const reach = (o) => { // the cloth's distance from the axis on the ray through o, or null off the cloth
  const d = Math.hypot(o[0] - AXIS[0], o[1] - AXIS[1]), dir = [(o[0] - AXIS[0]) / d, (o[1] - AXIS[1]) / d, 0], from = [...AXIS, o[2]];
  const x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  for (let t = 0; t < cuts.saddle.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => P.subarray(cuts.saddle[t + k] * 3, cuts.saddle[t + k] * 3 + 3));
    const e1 = [0, 1, 2].map((k) => b[k] - a[k]), e2 = [0, 1, 2].map((k) => c[k] - a[k]), s = from.map((v, k) => v - a[k]);
    const h = x(dir, e2), det = dot(e1, h);
    if (Math.abs(det) < 1e-12) continue;
    const u = dot(s, h) / det, q = x(s, e1), v = dot(dir, q) / det, r = dot(e2, q) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && r > 0) return { d, r };
  }
  return null;
};
const trunk = new Set(['spine', 'tail0', 'neck']);
const twins = new Map(); // a point's vertices move as one
for (const i of new Set(cuts.raptor)) (twins.get(place(i)) ?? twins.set(place(i), []).get(place(i))).push(i);
const moved = new Set(), groups = [...twins.values()], group = new Map(groups.flatMap((g) => g.map((i) => [i, g])));
for (let pass = 0; pass < 12; pass++) {
  const pull = new Map();
  for (let t = 0; t < cuts.raptor.length; t += 3) {
    const f = cuts.raptor.slice(t, t + 3);
    if (!f.every((i) => trunk.has(main(i)))) continue;
    for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) {
      const w = [a / 6, b / 6, 1 - (a + b) / 6], o = [0, 1, 2].map((k) => f.reduce((s, i, q) => s + P[i * 3 + k] * w[q], 0)), c = reach(o);
      if (!c || c.d < c.r - CLEAR + 1e-4) continue;
      f.forEach((i, q) => { if (w[q] > 0.15) pull.set(group.get(i), Math.max(pull.get(group.get(i)) ?? 0, c.d - c.r + CLEAR)); });
    }
  }
  if (!pull.size) break;
  for (const [g, by] of pull) for (const i of g) {
    const dx = P[i * 3] - AXIS[0], dy = P[i * 3 + 1] - AXIS[1], k = 1 - Math.min(by, 0.03) / Math.hypot(dx, dy);
    P[i * 3] = AXIS[0] + dx * k;
    P[i * 3 + 1] = AXIS[1] + dy * k;
    pos.setElement(i, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    moved.add(i);
  }
  console.log('pass', pass, 'points drawn under the cloth', pull.size, 'furthest', Math.max(...pull.values()).toFixed(3));
}

const used = new Map();
const idx = out.map((i) => used.get(i) ?? (used.set(i, used.size), used.size - 1));
for (const s of prim.listSemantics()) {
  const a = prim.getAttribute(s), from = a.getArray(), k = a.getElementSize(), to = new from.constructor(used.size * k);
  for (const [i, j] of used) to.set(from.slice(i * k, i * k + k), j * k);
  a.setArray(to);
}
prim.getIndices().setArray(new Uint16Array(idx));
console.log('triangles', idx.length / 3, 'size', size.toFixed(3));
await io.write(dst, doc);
