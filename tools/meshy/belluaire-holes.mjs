/*
 * Closes the Belluaire raptor's holes (point 403, the user 22/12: « il y a un trou dans l'allosaure ? »): where
 * tools/meshy/belluaire.py cut its first rider away, both flanks stayed open under the new rider's thighs, the far
 * flank's inside seen through. Each open rim (welded by position) is filled in its own mean plane, wound as its
 * neighbours; the left flank's, joined to the back's under the saddle, is split along a chord first. The rider's own
 * rims are left alone. The patches get their own vertices (their rims' joints and weights, so they bend with the
 * flanks) on one texel of plain skin. Run it on the model as it comes out of belluaire.py and compress.sh.
 * Usage: SKIN=0.3167,0.3282 node tools/meshy/belluaire-holes.mjs in.glb out.glb [dry]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ShapeUtils, Vector2 } from 'three';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, dry] = process.argv.slice(2);
const doc = await io.read(src);
const prim = doc.getRoot().listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const pos = prim.getAttribute('POSITION'), idx = prim.getIndices();
const P = (i) => pos.getElement(i, []);
const ia = Array.from(idx.getArray());
// weld by quantised position
const raw = pos.getArray(); const key = (i) => `${raw[i*3]},${raw[i*3+1]},${raw[i*3+2]}`;
const rep = new Map(); const w = []; for (let i = 0; i < pos.getCount(); i++) { const k = key(i); if (!rep.has(k)) rep.set(k, i); w.push(rep.get(k)); }
const edges = new Map();
for (let t = 0; t < ia.length; t += 3) for (let e = 0; e < 3; e++) {
  const a = w[ia[t + e]], b = w[ia[t + (e + 1) % 3]]; const k = a < b ? `${a}_${b}` : `${b}_${a}`;
  const v = edges.get(k) ?? { a, b, n: 0, dir: [ia[t + e], ia[t + (e + 1) % 3]] }; v.n++; edges.set(k, v);
}
const bnd = [...edges.values()].filter((e) => e.n === 1);
console.log('boundary edges', bnd.length);
// boundary half-edges as their triangles run them, welded; walked into cycles (a vertex met twice splits there)
const nxt = new Map(); for (const e of bnd) { const [u, v] = [w[e.dir[0]], w[e.dir[1]]]; nxt.set(u, [...(nxt.get(u) ?? []), v]); }
const cycles = [];
for (const s0 of [...nxt.keys()]) while (nxt.get(s0)?.length) {
  const path = [s0]; let cur = nxt.get(s0).pop();
  while (cur !== s0) { const at = path.indexOf(cur); if (at >= 0) { cycles.push(path.splice(at)); } path.push(cur); cur = nxt.get(cur).pop(); }
  cycles.push(path);
}
const added = [];
const YMAX = Number(process.env.YMAX ?? 0.2);
for (const c of cycles) {
  const xs = c.map((i) => P(i)[0]), ys = c.map((i) => P(i)[1]), zs = c.map((i) => P(i)[2]);
  const r = (v) => `${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)}`;
  console.log('cycle', c.length, 'x', r(xs), 'y', r(ys), 'z', r(zs));
}
// Each hole filled the other way round from its boundary, so the new faces' winding agrees with their neighbours'.
function fill(L) {
  const n = [0, 0, 0];
  L.forEach((a, k) => { const p = P(a), q = P(L[(k + 1) % L.length]); n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); });
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, v] = [[1, 2], [2, 0], [0, 1]][ax];
  const c2 = L.map((a) => new Vector2(P(a)[u], P(a)[v]));
  const area = (pts) => pts.reduce((s, p, k) => { const q = pts[(k + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0);
  const sign = Math.sign(area(c2));
  const tris = ShapeUtils.triangulateShape(c2, []);
  for (const t of tris) {
    const ok = Math.sign(area(t.map((k) => c2[k]))) === sign;
    added.push(...(ok ? t : [t[0], t[2], t[1]]).map((k) => L[k]));
  }
  return tris.length;
}
const SKIP_Y = 0.3; // the rider's own (his hand) left alone: only the raptor
for (const c0 of cycles) {
  const c = [...c0].reverse();
  if (Math.min(...c.map((i) => P(i)[1])) > SKIP_Y) continue;
  const left = c.map((i) => P(i)[0] < -0.08);
  if (c.length > 30 && left.some((l) => !l) && left.some((l) => l)) {
    // a flank's hole joined to the back's: split along the chord where the flank meets the back
    // its longest run on the flank
    let k = 0, m = 0;
    left.forEach((l, q) => {
      if (!l || left[(q - 1 + c.length) % c.length]) return;
      let n = 0; while (n < c.length && left[(q + n) % c.length]) n++;
      if (n > m) [k, m] = [q, n];
    });
    const r = [...c.slice(k), ...c.slice(0, k)];
    const a = fill(r.slice(0, m)), b = fill([r[m - 1], ...r.slice(m), r[0]]);
    console.log('split', c.length, 'into', m, '+', c.length - m + 2, 'tris', a, b);
  } else console.log('cycle', c.length, 'tris', fill(c));
}
if (dry) process.exit(0);
// The patches' own vertices: those of their rims, but on one texel of the raptor's skin (the rims' own run onto the
// saddle's blanket and the stripes, drawn smeared across a patch): a plain green, as the flank round them.
const uv = prim.getAttribute('TEXCOORD_0');
const SKIN = (process.env.SKIN ?? '').split(',').map(Number);
const copy = new Map();
const n0 = pos.getCount();
const sem = prim.listSemantics();
const grown = Object.fromEntries(sem.map((k) => { const at = prim.getAttribute(k); const arr = at.getArray(); const g = new arr.constructor((n0 + new Set(added).size) * at.getElementSize()); g.set(arr); return [k, g]; }));
for (const k of sem) prim.getAttribute(k).setArray(grown[k]);
let n = n0;
const remap = added.map((i) => {
  if (!copy.has(i)) {
    for (const k of sem) { const at = prim.getAttribute(k); at.setElement(n, at.getElement(i, [])); }
    uv.setElement(n, SKIN);
    copy.set(i, n++);
  }
  return copy.get(i);
});
console.log('new vertices', n - n0);
const out = new Uint16Array(ia.length + remap.length); out.set(ia); out.set(remap, ia.length);
idx.setArray(out);
await io.write(dst, doc);
console.log('added', added.length / 3, 'triangles');
