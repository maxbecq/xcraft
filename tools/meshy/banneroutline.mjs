// A black edging round the Conseil's and Grand Conseil's team banners (the user: they must stand out from the grey
// stone). The banners are flat swallow-tailed quads on one blue texel (tools/meshy/conseildome.py, cell 53,9), so the
// edging cannot be painted: a rim of faces is laid round each banner's outline in its own plane, `width` wide, mitred
// at its corners and at the tail's notch, on a near-black texel of the same texture (`u,v`, found in it).
// Usage: node tools/meshy/banneroutline.mjs in.glb out.glb u v [width]   (before SIZE=1024 compress.sh)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [src, dst, du, dv, w = '0.028'] = process.argv.slice(2);
const DARK = [Number(du), Number(dv)], W = Number(w);
const BANNER = [53.5 / 64, 1 - 9.5 / 64]; // the cell's centre, in glTF's uv (v down)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const prim = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).find((p) => p.getMaterial()?.getName() === 'meshy');
const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
const P = (i) => pos.getElement(i, []);
const ids = Array.from(idx.getArray());
const key = (p) => p.map((x) => x.toFixed(4)).join();
// Banner triangles, grouped by shared corners.
const tris = [];
for (let t = 0; t < ids.length; t += 3) {
  const v = ids.slice(t, t + 3);
  if (v.every((i) => { const q = uv.getElement(i, []); return Math.abs(q[0] - BANNER[0]) < 1e-3 && Math.abs(q[1] - BANNER[1]) < 1e-3; })) tris.push(v);
}
const groups = [];
for (const t of tris) {
  const ks = t.map((i) => key(P(i)));
  const hit = groups.filter((g) => ks.some((k) => g.keys.has(k)));
  const g = hit[0] ?? { keys: new Set(), tris: [] };
  if (!hit.length) groups.push(g);
  for (const o of hit.slice(1)) { o.keys.forEach((k) => g.keys.add(k)); g.tris.push(...o.tris); groups.splice(groups.indexOf(o), 1); }
  ks.forEach((k) => g.keys.add(k));
  g.tris.push(t);
}
const sub = (a, b) => a.map((x, i) => x - b[i]), add = (a, b) => a.map((x, i) => x + b[i]), mul = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / Math.hypot(...a));
const names = prim.listSemantics();
const extra = []; // [attribute values by semantic]
const newTris = [];
const base = pos.getCount();
for (const g of groups) {
  // The outline: edges used by one triangle only, as positions, chained into a loop.
  const count = new Map(), at = new Map(), dir = new Map();
  for (const t of g.tris) for (let e = 0; e < 3; e++) {
    const a = key(P(t[e])), b = key(P(t[(e + 1) % 3]));
    at.set(a, P(t[e])); at.set(b, P(t[(e + 1) % 3]));
    const k = a < b ? a + '|' + b : b + '|' + a;
    count.set(k, (count.get(k) ?? 0) + 1);
    dir.set(k, [a, b]);
  }
  const next = new Map();
  for (const [k, n] of count) if (n === 1) { const [a, b] = dir.get(k); next.set(a, b); }
  const loop = [next.keys().next().value];
  while (next.get(loop.at(-1)) !== loop[0] && loop.length <= next.size) loop.push(next.get(loop.at(-1)));
  const pts = loop.map((k) => at.get(k));
  // The banner's normal (its triangles' winding, facing out), and each corner pushed out along its mitre.
  const t0 = g.tris[0];
  const n = norm(cross(sub(P(t0[1]), P(t0[0])), sub(P(t0[2]), P(t0[0]))));
  const out = pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    // Edges run with the triangles' winding (counter-clockwise about n): outward is edge x n.
    const n1 = norm(cross(sub(p, a), n)), n2 = norm(cross(sub(b, p), n));
    const m = add(n1, n2);
    return add(p, mul(m, W / Math.max(0.35, (1 + dot(n1, n2)))));
  });
  const ref = t0[0];
  const vert = (p) => {
    extra.push(Object.fromEntries(names.map((s) => [s, s === 'POSITION' ? p : s === 'NORMAL' ? n : s === 'TEXCOORD_0' ? DARK : prim.getAttribute(s).getElement(ref, [])])));
    return base + extra.length - 1;
  };
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const a = vert(pts[i]), b = vert(pts[j]), c = vert(out[j]), d = vert(out[i]);
    newTris.push(a, d, c, a, c, b); // the rim faces the way the banner does
  }
}
for (const s of names) {
  const acc = prim.getAttribute(s);
  const k = acc.getElementSize();
  const arr = new (acc.getArray().constructor)((base + extra.length) * k);
  arr.set(acc.getArray());
  extra.forEach((e, i) => arr.set(e[s], (base + i) * k));
  acc.setArray(arr);
}
idx.setArray(new Uint32Array([...ids, ...newTris]));
console.log(`banners: ${groups.length}, ${tris.length} triangles; rim: ${newTris.length / 3} triangles`);
await io.write(dst, doc);
