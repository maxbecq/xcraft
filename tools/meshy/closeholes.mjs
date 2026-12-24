/*
 * Closes the open rims of a model's biggest mesh (backlog 612): each rim whose middle lies near a given point is
 * triangulated, its new faces in one flat colour taken at the rim. Weights, clips and the other vertices stay as they are.
 * Usage: node tools/meshy/closeholes.mjs <in.glb> <out.glb> list | <x,y,z[,r[,u,v]]> ...   (model units; u,v: the colour's place)
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { bindMatrix } from './decimate.mjs';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, ...points] = process.argv.slice(2);
const doc = await io.read(src), root = doc.getRoot();
const tris = (n) => n.getMesh()?.listPrimitives()[0].getIndices().getCount() ?? 0;
const node = root.listNodes().sort((a, b) => tris(b) - tris(a))[0], prim = node.getMesh().listPrimitives()[0], m = bindMatrix(node);
const pos = prim.getAttribute('POSITION'), n = pos.getCount(), idx = [...prim.getIndices().getArray()];
const at = Array.from({ length: n }, (_, i) => { const [x, y, z] = pos.getElement(i, []); return new Vector3(...[0, 1, 2].map((a) => m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a])); });
const place = new Map(), id = at.map((p) => { const k = p.toArray().map((v) => v.toFixed(4)).join(); if (!place.has(k)) place.set(k, place.size); return place.get(k); });
// An edge walked one way only is on a rim; the rim is walked back the other way, so that its faces turn as their neighbours.
const edges = new Map();
for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + ((e + 1) % 3)]; if (id[a] !== id[b]) edges.set(id[a] + '>' + id[b], [a, b]); }
const next = new Map();
for (const [k, [a, b]] of edges) if (!edges.has(k.split('>').reverse().join('>'))) next.set(id[b], [...(next.get(id[b]) ?? []), [b, a]]);
const rims = [];
for (const [, list] of next) while (list.length) {
  const rim = []; let e = list.pop();
  for (;;) { const seen = rim.findIndex((v) => id[v] === id[e[0]]); if (seen >= 0) rim.splice(0, seen); rim.push(e[0]); if (id[e[1]] === id[rim[0]] || rim.some((v) => id[v] === id[e[1]])) { rim.splice(0, rim.findIndex((v) => id[v] === id[e[1]])); break; } const l = next.get(id[e[1]]); if (!l?.length) { rim.length = 0; break; } e = l.pop(); }
  if (rim.length > 2) rims.push({ rim, c: rim.reduce((s, v) => s.add(at[v]), new Vector3()).divideScalar(rim.length) });
}
const uv = prim.getAttribute('TEXCOORD_0');
if (points[0] === 'list') { for (const { rim, c } of rims) console.log(rim.length, c.toArray().map((v) => v.toFixed(3)).join(), 'uv', uv.getElement(rim[0], []).map((v) => v.toFixed(3)).join()); process.exit(); }
const from = [], add = [], normals = [], uvs = [];
for (const p of points) {
  const [x, y, z, r = 0.05, u, v] = p.split(',').map(Number), hit = rims.filter((q) => q.c.distanceTo(new Vector3(x, y, z)) < r);
  if (!hit.length) throw new Error(`no rim at ${p}`);
  for (const { rim } of hit) {
    const N = new Vector3(); rim.forEach((a, i) => { const [p1, p2] = [at[a], at[rim[(i + 1) % rim.length]]]; N.add(p1.clone().cross(p2)); }); N.normalize();
    const X = new Vector3(1, 0, 0); if (Math.abs(N.x) > 0.8) X.set(0, 1, 0); X.addScaledVector(N, -X.dot(N)).normalize(); const Y = N.clone().cross(X);
    const faces = ShapeUtils.triangulateShape(rim.map((a) => new Vector2(at[a].dot(X), at[a].dot(Y))), []);
    const base = n + from.length; for (const a of rim) { from.push(a); normals.push(N.toArray()); uvs.push(u === undefined ? uv.getElement(rim[0], []) : [u, v]); }
    for (const f of faces) add.push(...f.map((i) => base + i));
    console.log('closed', rim.length, 'edges,', faces.length, 'triangles at', p);
  }
}
for (const s of prim.listSemantics()) { const a = prim.getAttribute(s), old = a.getArray(), k = a.getElementSize(), to = new old.constructor((n + from.length) * k); to.set(old); from.forEach((v, i) => to.set(old.slice(v * k, v * k + k), (n + i) * k)); a.setArray(to); }
const inv = new Vector3(); // the new normals, in the mesh's own frame (its matrix holds no shear)
normals.forEach((N, i) => { inv.set(...[0, 1, 2].map((a) => m[a * 4] * N[0] + m[a * 4 + 1] * N[1] + m[a * 4 + 2] * N[2])).normalize(); prim.getAttribute('NORMAL').setElement(n + i, inv.toArray()); prim.getAttribute('TEXCOORD_0').setElement(n + i, uvs[i]); });
prim.getIndices().setArray(new Uint16Array([...idx, ...add]));
await io.write(dst, doc);
console.log(dst, (idx.length + add.length) / 3, 'triangles');
