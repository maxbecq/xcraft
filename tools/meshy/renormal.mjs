// Works a model's normals out again from its faces, smooth up to an angle: after a simplification the kept normals no
// longer match the folds, and some triangles draw black. Skin and UVs kept. Plain glb, in place.
// Usage: node tools/meshy/renormal.mjs model.glb [degrees, 65 by default]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [file, angle = '65'] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(file);
const keep = Math.cos((Number(angle) * Math.PI) / 180);
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const src = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION');
  const key = (k) => pos.getElement(k, []).map((v) => v.toFixed(5)).join();
  const faces = [], around = new Map();
  for (let i = 0; i < src.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pos.getElement(src[i + k], []));
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l < 1e-9) continue;
    const f = { v: [src[i], src[i + 1], src[i + 2]], n, u: n.map((x) => x / l) };
    faces.push(f);
    for (const k of f.v) around.set(key(k), [...(around.get(key(k)) ?? []), f]);
  }
  const made = new Map(), from = [], normals = [], index = [];
  for (const f of faces) for (const k of f.v) {
    const s = [0, 0, 0];
    for (const g of around.get(key(k))) if (f.u[0] * g.u[0] + f.u[1] * g.u[1] + f.u[2] * g.u[2] >= keep) for (const j of [0, 1, 2]) s[j] += g.n[j];
    const l = Math.hypot(...s) || 1, n = s.map((x) => x / l), id = `${k}|${n.map((x) => x.toFixed(2))}`;
    if (!made.has(id)) { made.set(id, from.length); from.push(k); normals.push(...n); }
    index.push(made.get(id));
  }
  for (const name of prim.listSemantics()) {
    const at = prim.getAttribute(name), size = at.getElementSize(), old = at.getArray();
    const out = name === 'NORMAL' ? new Float32Array(normals) : new old.constructor(from.flatMap((k) => Array.from(old.subarray(k * size, (k + 1) * size))));
    prim.setAttribute(name, doc.createAccessor().setType(at.getType()).setNormalized(at.getNormalized()).setBuffer(at.getBuffer()).setArray(out));
    at.dispose();
  }
  prim.getIndices().setArray(new Uint16Array(index));
  console.log(`${file}: ${faces.length} triangles, ${from.length} vertices`);
}
await io.write(file, doc);
