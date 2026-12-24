/*
 * The Allosaure's belly held by its spine (backlog 612). saurian.py weighted each vertex to its nearest bones: the
 * belly hung from the legs and little arms, which tore it open at each stride. Limb weight goes back to the spine over
 * the trunk, faded out toward the thighs and shoulders, then smoothed. No vertex moves at rest.
 * Usage: node tools/meshy/allosaure-belly.mjs in.glb out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { bindMatrix } from './decimate.mjs';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(process.argv[2]);
const node = doc.getRoot().listNodes().find((n) => n.getMesh() && n.getSkin()), prim = node.getMesh().listPrimitives()[0], m = bindMatrix(node);
const names = node.getSkin().listJoints().map((j) => j.getName()), spine = names.indexOf('spine');
const [P, J, W] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((s) => prim.getAttribute(s)), idx = prim.getIndices().getArray(), n = P.getCount();
const ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
const at = Array.from({ length: n }, (_, i) => { const [x, y, z] = P.getElement(i, []); return [0, 1, 2].map((a) => m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a]); });
const key = at.map((p) => p.map((v) => v.toFixed(4)).join()), w = new Map(), near = new Map(), zone = new Map();
for (let i = 0; i < n; i++) {
  if (w.has(key[i])) continue;
  const v = new Float64Array(names.length), g = W.getElement(i, []); J.getElement(i, []).forEach((j, k) => { v[j] += g[k]; });
  const [x, y, z] = at[i], ax = Math.abs(x);
  const trunk = ramp(ax, 0.15, 0.09) * ramp(y, 0.25, 0.29) * ramp(y, 0.62, 0.55) * ramp(z, -0.2, -0.08) * ramp(z, 0.68, 0.58);
  names.forEach((b, j) => { if (/^([lr]_(up|low)|a[lr])$/.test(b)) { v[spine] += v[j] * trunk; v[j] *= 1 - trunk; } });
  w.set(key[i], v); near.set(key[i], new Set()); if (trunk > 0) zone.set(key[i], trunk);
}
for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = key[idx[t + e]], b = key[idx[t + ((e + 1) % 3)]]; if (a !== b) { near.get(a).add(b); near.get(b).add(a); } }
for (const k of [...zone.keys()]) for (const q of near.get(k)) if (!zone.has(q)) zone.set(q, 0.5);
for (let pass = 0; pass < 3; pass++) for (const [k, v] of [...zone.keys()].map((k) => [k, w.get(k).map((s, j) => s * 0.5 + ([...near.get(k)].reduce((t, q) => t + w.get(q)[j], 0) / near.get(k).size) * 0.5)])) w.set(k, v);
for (let i = 0; i < n; i++) {
  if (!zone.has(key[i])) continue;
  const top = [...w.get(key[i])].map((v, j) => [j, v]).sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((t, [, v]) => t + v, 0);
  J.setElement(i, top.map(([j]) => j)); W.setElement(i, top.map(([, v]) => v / s));
}
await io.write(process.argv[3], doc);
console.log(process.argv[3], zone.size, 'places of the trunk held by the spine');
