/*
 * A cut that keeps the paint in place (backlog 612). decimate.mjs weighs shape and UVs, but a triangle grown across an
 * island's hollow or a small painted motif still draws the wrong colours: the Légionnaire's bracer and greave came out
 * smeared on 23/12. Here each cut is compared with the model of before, colour against colour at the same point of the
 * body; where it differs the vertices of before are locked, and the cut done again, until the paint holds or the
 * budget is spent. Hands and faces stay whole (protect.json).
 * The model's biggest mesh is the one cut, or the one named by MESH. SEAMS=1 also collapses across its seams (a faceted mesh hardly cuts otherwise).
 * Usage: node tools/meshy/recut-paint.mjs <before.glb> <colour map> <out.glb> <triangles> [rounds] [glb whose textures it takes]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Triangle, Vector3 } from 'three';
import { bindMatrix } from './decimate.mjs';

const FAR = 60; // a colour this far off (0-441) is a wrong one
const [src, paint, dst, budget, rounds = 14, skin] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src), root = doc.getRoot();
const tris = (n) => n.getMesh()?.listPrimitives()[0].getIndices().getCount() ?? 0;
const node = root.listNodes().filter((q) => !process.env.MESH || q.getMesh()?.getName() === process.env.MESH).sort((a, b) => tris(b) - tris(a))[0], prim = node.getMesh().listPrimitives()[0], m = bindMatrix(node);
const [pos, nor, uv] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((s) => prim.getAttribute(s)), n = pos.getCount(), idx = Uint32Array.from(prim.getIndices().getArray());
const N = 1024, px = execFileSync('magick', [paint, '-resize', `${N}x${N}!`, '-depth', '8', 'rgb:-'], { maxBuffer: 1 << 28 });
const P = new Float32Array(n * 3), A = new Float32Array(n * 5), at = [];
for (let i = 0; i < n; i++) {
  const [x, y, z] = pos.getElement(i, []);
  at.push(new Vector3(...[0, 1, 2].map((a) => m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a])));
  P.set(at[i].toArray(), i * 3);
  A.set(nor.getElement(i, []), i * 5);
  A.set(uv.getElement(i, []), i * 5 + 3);
}
const colour = (f, w) => {
  const [u, v] = [3, 4].map((k) => f.reduce((s, i, q) => s + A[i * 5 + k] * w[q], 0)), o = (Math.min(N - 1, Math.max(0, Math.floor(v * N))) * N + Math.min(N - 1, Math.max(0, Math.floor(u * N)))) * 3;
  return [px[o], px[o + 1], px[o + 2]];
};
const lo = at.reduce((a, v) => a.min(v), new Vector3(9, 9, 9)), hi = at.reduce((a, v) => a.max(v), new Vector3(-9, -9, -9)), size = Math.max(...hi.clone().sub(lo).toArray());
const guard = JSON.parse(readFileSync(new URL('./protect.json', import.meta.url), 'utf8'))[basename(src, '.glb')]?.spheres ?? [];
const lock = Uint8Array.from(at, (v) => +(['x', 'y', 'z'].some((a) => v[a] - lo[a] < size * 1e-5 || hi[a] - v[a] < size * 1e-5) || guard.some(([x, y, z, r]) => v.distanceTo(new Vector3(x, y, z)) < r)));
const faces = []; // of before
for (let t = 0; t < idx.length; t += 3) { const f = [...idx.slice(t, t + 3)], T = new Triangle(...f.map((i) => at[i])), c = T.getMidpoint(new Vector3()); faces.push({ f, T, c, r: Math.max(...f.map((i) => at[i].distanceTo(c))), n: T.getNormal(new Vector3()) }); }
const near = new Vector3(), w3 = new Vector3();
const nearest = (p, nn) => { let best = null, d = Infinity; for (const q of faces) { if (q.c.distanceTo(p) - q.r > d || q.n.dot(nn) < 0) continue; q.T.closestPointToPoint(p, near); const e = near.distanceTo(p); if (e < d) { d = e; best = q; q.hit = (q.hit ?? new Vector3()).copy(near); } } return best && { q: best, d }; };
const SAMPLES = []; for (let a = 0; a < 5; a++) for (let b = 0; a + b < 5; b++) SAMPLES.push([(a + 1 / 3) / 5, (b + 1 / 3) / 5, 1 - (a + b + 2 / 3) / 5]);
let best = null;
for (let k = 0; k < +rounds; k++) {
  const u = size, [cut, err] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 5, [0.1, 0.1, 0.1, 1, 1], lock, budget * 3, 1, process.env.SEAMS ? ['Permissive'] : []);
  let bad = 0, all = 0; const wrong = new Map();
  for (let t = 0; t < cut.length; t += 3) {
    const f = [...cut.slice(t, t + 3)], T = new Triangle(...f.map((i) => at[i])), area = T.getArea(), nn = T.getNormal(new Vector3()); let miss = 0;
    all += area;
    if (area < 1e-9) continue;
    for (const w of SAMPLES) { const p = f.reduce((s, i, q) => s.addScaledVector(at[i], w[q]), new Vector3()), o = nearest(p, nn); if (!o) continue; o.q.T.getBarycoord(o.q.hit, w3); const a = colour(f, w), b = colour(o.q.f, w3.toArray()); if (Math.hypot(...a.map((v, i) => v - b[i])) > FAR) { miss++; wrong.set(o.q, (wrong.get(o.q) ?? 0) + area / SAMPLES.length); } }
    bad += (area * miss) / SAMPLES.length;
  }
  const part = (100 * bad) / all;
  console.log(`round ${k}: ${cut.length / 3} triangles, error ${(err * 100).toFixed(2)} %, wrong paint ${part.toFixed(2)} %, locked ${lock.reduce((s, v) => s + v, 0)} of ${n}`);
  if (cut.length / 3 <= budget * 1.01 && (!best || part < best.part)) best = { cut, part };
  if (cut.length / 3 > budget * 1.01) break;
  for (const [q] of [...wrong].sort((a, b) => b[1] - a[1]).slice(0, 25)) for (const i of q.f) for (let j = 0; j < n; j++) if (at[j].distanceTo(at[i]) < size * 1e-5) lock[j] = 1;
}
const used = new Map(), out = [...best.cut].map((i) => used.get(i) ?? (used.set(i, used.size), used.size - 1));
for (const s of prim.listSemantics()) { const a = prim.getAttribute(s), from = a.getArray(), k = a.getElementSize(), to = new from.constructor(used.size * k); for (const [i, j] of used) to.set(from.slice(i * k, i * k + k), j * k); a.setArray(to); }
prim.getIndices().setArray(new Uint16Array(out));
if (skin) { // its paint may have been cleaned since
  const now = (await io.read(skin)).getRoot().listTextures();
  root.listTextures().forEach((t, k) => t.setImage(now[k].getImage()).setMimeType(now[k].getMimeType()));
}
await io.write(dst, doc);
console.log(dst, out.length / 3, 'triangles, wrong paint', best.part.toFixed(2), '%');
