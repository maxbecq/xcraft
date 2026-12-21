/*
 * Closes the Belluaire raptor's holes (point 403, the user 22/12: « il y a un trou dans l'allosaure ? »): where
 * tools/meshy/belluaire.py cut its first rider away, both flanks stayed open under the new rider's thighs, the far
 * flank's inside seen through.
 * - Each open rim (welded by position) is filled the other way round from its boundary, so the new faces wind as their
 *   neighbours. The left flank's, joined to the back's under the saddle, is split along a chord first.
 * - A flank's patch is laid in rings shrinking to its middle and bulged outward, its slope at the rim that of the
 *   flank round it; the others are flat (earcut). What is still open after (a fold earcut skipped) is filled again.
 * - Its own vertices: the rim's normal at the rim (no crease there), the patch's own inside; the nearest rim
 *   vertex's joints and weights, so it bends with the flank; its texture projected from the side onto one striped
 *   piece of the raptor's skin in the atlas (stripes on top, the lighter belly below), as the flanks are drawn.
 * - The rider's own rims are left alone (above RIDER_Y).
 * Run it on the model as it comes out of belluaire.py and compress.sh (meshopt kept).
 * Usage: node tools/meshy/belluaire-holes.mjs in.glb out.glb [dry]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ShapeUtils, Vector2, Vector3 } from 'three';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, dry] = process.argv.slice(2);
const doc = await io.read(src);
const prim = doc.getRoot().listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const sem = prim.listSemantics();
const att = Object.fromEntries(sem.map((k) => [k, prim.getAttribute(k)]));

/** Striped flank skin in the atlas (texels of 1024 × 512): x from the stripes (back) to the belly, y along the body. */
const STRIPES = { u0: 433 / 1024, u1: 452 / 1024, v0: 114 / 512, v1: 162 / 512 }; // its stripes' ends, then the belly
const RIDER_Y = 0.3; // the rider's rims (his hand) are above, in the mesh's own frame (y up, ±0.95)
const FLANK_X = 0.08; // a flank's rim, off the middle
const RINGS = 4;

// Vertices: the mesh's, then the new ones (each a full record).
const n0 = att.POSITION.getCount();
const verts = []; // new
const get = (k, i) => (i < n0 ? att[k].getElement(i, []) : verts[i - n0][k]);
const P = (i) => get('POSITION', i);
const V = (i) => new Vector3(...P(i));
let tris = Array.from(prim.getIndices().getArray());
const added = [];
const keyOf = (p) => p.map((v) => Math.round(v * 32767)).join(',');

/** The open rims as cycles of welded vertices, as their triangles run them. */
function rims() {
  const rep = new Map();
  const w = (i) => { const k = keyOf(P(i)); if (!rep.has(k)) rep.set(k, i); return rep.get(k); };
  const all = [...tris, ...added];
  const edges = new Map();
  for (let t = 0; t < all.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = w(all[t + e]), b = w(all[t + (e + 1) % 3]);
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    const v = edges.get(k) ?? { a, b, n: 0 };
    v.n++;
    edges.set(k, v);
  }
  const nxt = new Map();
  for (const e of edges.values()) if (e.n === 1) nxt.set(e.a, [...(nxt.get(e.a) ?? []), e.b]);
  // the half-edge's direction: as found first in a triangle (a → b)
  const cycles = [];
  for (const s0 of [...nxt.keys()]) while (nxt.get(s0)?.length) {
    const path = [s0];
    let cur = nxt.get(s0).pop();
    while (cur !== s0) {
      const at = path.indexOf(cur);
      if (at >= 0) cycles.push(path.splice(at));
      path.push(cur);
      cur = nxt.get(cur).pop();
    }
    cycles.push(path);
  }
  return cycles;
}

/** A new vertex at p, its normal nrm, its joints and weights those of the rim vertex nearest. */
function vertex(p, nrm, rim) {
  let best = rim[0], d = Infinity;
  for (const r of rim) { const q = V(r).distanceTo(p); if (q < d) [best, d] = [r, q]; }
  const rec = Object.fromEntries(sem.map((k) => [k, get(k, best)]));
  rec.POSITION = p.toArray();
  rec.NORMAL = nrm.clone().normalize().toArray();
  verts.push(rec);
  return n0 + verts.length - 1;
}
/** A copy of rim vertex i, for a patch: its own normal kept. */
const copyOf = (i, rim) => vertex(V(i), new Vector3(...get('NORMAL', i)), rim);

/** Newell normal of a polygon (its winding's side). */
function newell(L) {
  const n = new Vector3();
  L.forEach((a, k) => {
    const p = P(a), q = P(L[(k + 1) % L.length]);
    n.x += (p[1] - q[1]) * (p[2] + q[2]);
    n.y += (p[2] - q[2]) * (p[0] + q[0]);
    n.z += (p[0] - q[0]) * (p[1] + q[1]);
  });
  return n.normalize();
}
/** Pushes a triangle, turned to face `out`. */
function tri(a, b, c, out) {
  const n = new Vector3().subVectors(V(b), V(a)).cross(new Vector3().subVectors(V(c), V(a)));
  added.push(...(n.dot(out) >= 0 ? [a, b, c] : [a, c, b]));
}

/** A flank's patch: rings shrinking to its middle, bulged outward to meet the flank's slope at the rim. */
function dome(L, out) {
  const C = L.reduce((s, a) => s.add(V(a)), new Vector3()).divideScalar(L.length);
  // its slope at the rim: the rise per unit inward along the flank's own tangent plane there
  let H = 0;
  for (const a of L) {
    const N = new Vector3(...get('NORMAL', a)).normalize();
    const d = new Vector3().subVectors(C, V(a));
    const D = d.length();
    d.normalize();
    const up = Math.max(0.2, N.dot(out));
    H += Math.min(0.6, Math.max(0, -N.dot(d) / up)) * D / 2;
  }
  H /= L.length;
  const rings = [L.map((a) => copyOf(a, L))];
  for (let k = 1; k < RINGS; k++) {
    const t = k / RINGS;
    const lift = H * (1 - (1 - t) ** 2);
    rings.push(L.map((a) => vertex(new Vector3().lerpVectors(V(a), C, t).addScaledVector(out, lift), out, L)));
  }
  const mid = vertex(C.clone().addScaledVector(out, H), out, L);
  for (let k = 0; k + 1 < rings.length; k++) {
    const [r, s] = [rings[k], rings[k + 1]];
    for (let i = 0; i < L.length; i++) {
      const j = (i + 1) % L.length;
      tri(r[i], r[j], s[j], out);
      tri(r[i], s[j], s[i], out);
    }
  }
  const last = rings[rings.length - 1];
  for (let i = 0; i < L.length; i++) tri(last[i], last[(i + 1) % L.length], mid, out);
  return rings.flat().concat(mid);
}

/** A flat patch (earcut in its own plane), of copies of its rim. */
function flat(L, out) {
  const ax = [Math.abs(out.x), Math.abs(out.y), Math.abs(out.z)];
  const i = ax.indexOf(Math.max(...ax));
  const [u, v] = [[1, 2], [2, 0], [0, 1]][i];
  const c2 = L.map((a) => new Vector2(P(a)[u], P(a)[v]));
  const copies = L.map((a) => copyOf(a, L));
  for (const t of ShapeUtils.triangulateShape(c2, [])) tri(...t.map((k) => copies[k]), out);
  return copies;
}

/** Normals inside a patch from its own faces; texture projected from the side onto the striped skin. */
function finish(ids, rimCopies) {
  const first = new Set(rimCopies);
  const acc = new Map(ids.map((i) => [i, new Vector3()]));
  for (let t = 0; t < added.length; t += 3) {
    const [a, b, c] = added.slice(t, t + 3);
    if (!acc.has(a)) continue;
    const n = new Vector3().subVectors(V(b), V(a)).cross(new Vector3().subVectors(V(c), V(a)));
    for (const x of [a, b, c]) acc.get(x)?.add(n);
  }
  for (const [i, n] of acc) if (!first.has(i) && n.lengthSq() > 0) verts[i - n0].NORMAL = n.normalize().toArray();
  const ps = ids.map(P);
  const ys = ps.map((p) => p[1]), zs = ps.map((p) => p[2]);
  const [y0, y1, z0, z1] = [Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)];
  for (const i of ids) {
    const p = P(i);
    const a = (y1 - p[1]) / Math.max(1e-6, y1 - y0); // 0 on top (stripes), 1 below (belly)
    const b = (p[2] - z0) / Math.max(1e-6, z1 - z0);
    verts[i - n0].TEXCOORD_0 = [STRIPES.u0 + a * (STRIPES.u1 - STRIPES.u0), STRIPES.v0 + b * (STRIPES.v1 - STRIPES.v0)];
  }
}

function fill(L, log) {
  const out = newell(L);
  const big = L.length >= 12 && Math.abs(out.x) > 0.6;
  const before = verts.length;
  const ids = (big ? dome : flat)(L, out);
  finish(Array.from({ length: verts.length - before }, (_, k) => n0 + before + k), ids.slice(0, L.length));
  console.log(log, big ? 'dome' : 'flat', L.length, 'vertices', verts.length - before);
}

for (let pass = 1; pass <= 3; pass++) {
  const open = rims().map((c) => [...c].reverse()).filter((c) => Math.min(...c.map((i) => P(i)[1])) <= RIDER_Y);
  if (!open.length) break;
  for (const c of open) {
    const left = c.map((i) => P(i)[0] < -FLANK_X);
    if (c.length > 30 && left.some((l) => !l) && left.some((l) => l)) {
      // a flank's hole joined to the back's: split along the chord where the flank's longest run ends
      let k = 0, m = 0;
      left.forEach((l, q) => {
        if (!l || left[(q - 1 + c.length) % c.length]) return;
        let n = 0;
        while (n < c.length && left[(q + n) % c.length]) n++;
        if (n > m) [k, m] = [q, n];
      });
      const r = [...c.slice(k), ...c.slice(0, k)];
      fill(r.slice(0, m), `pass ${pass} flank`);
      fill([r[m - 1], ...r.slice(m), r[0]], `pass ${pass} back`);
    } else fill(c, `pass ${pass}`);
  }
}
const left = rims().filter((c) => Math.min(...c.map((i) => P(i)[1])) <= RIDER_Y);
console.log('still open (raptor):', left.map((c) => c.length), 'added', added.length / 3, 'triangles', verts.length, 'vertices');
if (dry) process.exit(0);

const n = n0 + verts.length;
for (const k of sem) {
  const a = att[k];
  const arr = a.getArray();
  const g = new arr.constructor(n * a.getElementSize());
  g.set(arr);
  a.setArray(g);
  verts.forEach((r, j) => a.setElement(n0 + j, r[k]));
}
const idx = new Uint16Array(tris.length + added.length);
idx.set(tris);
idx.set(added, tris.length);
prim.getIndices().setArray(idx);
await io.write(dst, doc);
console.log('written', dst);
