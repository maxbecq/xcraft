// Shuts the Barge's open hold (the balancer, 22/12, backlog 546: « il faudrait "fermer" son toit parce que là on a
// l'impression qu'il y a un fauteuil pour humain à l'intérieur »): two ribbed hatch leaves over it, painted with the
// hull's own plates out of its texture (its UVs, so the HD texture fits as it is), and what no one can see any more in
// the hold taken off. Its fans, its nodes and its textures are left as they were.
// Usage: node tools/meshy/bargeroof.mjs in.glb out.glb   (frame of the model: y up, nose to +z)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Ray, Vector3 } from 'three';

const [src, dst] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const node = doc.getRoot().listNodes().find((n) => n.getName() === 'geometry_0.001');
const prim = node.getMesh().listPrimitives()[0];
const M = new Matrix4().fromArray(node.getWorldMatrix());
const [P, N, U] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((s) => prim.getAttribute(s));
const ix = prim.getIndices().getArray();
const corner = (i) => ({ p: new Vector3().fromArray(P.getElement(i, [])).applyMatrix4(M), n: new Vector3().fromArray(N.getElement(i, [])).transformDirection(M), u: U.getElement(i, []) });
const hull = [];
for (let t = 0; t < ix.length; t += 3) hull.push([corner(ix[t]), corner(ix[t + 1]), corner(ix[t + 2])]);

const roof = [];
/** A flat quad a b c d, its paint a rectangle [u0, v0, u1, v1] of the texture, its face up or, `out`, away from that point. */
function quad([a, b, c, d], [u0, v0, u1, v1], out) {
  let q = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]].map(([p, u, v]) => ({ p: new Vector3(...p), u: [u, v] }));
  const normal = () => q[2].p.clone().sub(q[0].p).cross(q[3].p.clone().sub(q[1].p)).normalize();
  const mid = q.reduce((s, k) => s.add(k.p), new Vector3()).divideScalar(4);
  const away = out ? mid.sub(new Vector3(...out)) : new Vector3(0, 1, 0);
  if (normal().dot(away) < 0) q = q.reverse();
  const n = normal();
  for (const t of [[0, 1, 2], [0, 2, 3]]) roof.push(t.map((i) => ({ ...q[i], n })));
}
const lerp = (a, b, k) => a + (b - a) * k;
/** Half the roof's width along the hull, which narrows at its tail. */
const half = (z) => (z > -0.46 ? 0.258 : lerp(0.258, 0.205, (-0.46 - z) / 0.14));
/** How much lower the roof comes down with the hull at its two ends. */
const dip = (z) => 0.05 * Math.max(0, (-0.3 - z) / 0.3) ** 1.5 + 0.02 * Math.max(0, (z - 0.1) / 0.25) ** 1.5;
/** The section, from the seam out: share of the half width, height. */
const SECTION = [[0.05, 0.474], [0.66, 0.464], [0.92, 0.432], [1, 0.38]];
const PLATES = [0.548, 0.108, 0.598, 0.335]; // the flank's plates in the texture
const BARS = [0.418, 0.24, 0.462, 0.4];
const DARK = [0.625, 0.3, 0.655, 0.32];
/** A stretch of roof from z0 to z1, `up` higher, on both leaves; its ends shut down to `foot`. */
function stretch(z0, z1, up, [u0, v0, u1, v1], ends) {
  for (const s of [-1, 1]) {
    const at = (z, [k, y]) => [s * k * half(z), y + (k < 1 ? up : up * 0.3) - dip(z), z];
    const across = (k) => lerp(u1, u0, k);
    SECTION.slice(1).forEach((b, i) => {
      const a = SECTION[i];
      quad([at(z0, a), at(z0, b), at(z1, b), at(z1, a)], [across(a[0]), v0, across(b[0]), v1]);
      if (ends) for (const [z, into] of [[z0, z1], [z1, z0]]) quad([at(z, a), at(z, b), [at(z, b)[0], at(z, b)[1] - 0.05, z], [at(z, a)[0], at(z, a)[1] - 0.05, z]], [across(a[0]), v0, across(b[0]), v0 + 0.012], [0, 0.4, into]);
    });
    const [x, y] = at(z0, SECTION[0]), [x1, y1] = at(z1, SECTION[0]); // the seam's lip
    quad([[x, y, z0], [x1, y1, z1], [x1, y1 - 0.03, z1], [x, y - 0.03, z0]], DARK, [s, y, (z0 + z1) / 2]);
  }
}
const Z = [0.325, 0.1, -0.125, -0.35, -0.575];
for (let i = 0; i < 4; i++) stretch(Z[i], Z[i + 1], 0, [PLATES[0], lerp(PLATES[1], PLATES[3], i / 4), PLATES[2], lerp(PLATES[1], PLATES[3], (i + 1) / 4)], true);
for (const [i, z] of Z.entries()) stretch(z + 0.02, z - 0.02, 0.013, [BARS[0], BARS[1] + i * 0.03, BARS[2], BARS[1] + i * 0.03 + 0.02], true); // the ribs, over each joint and at both ends
for (const [a, b] of [[0.34, 0.1], [0.1, -0.35], [-0.35, -0.59]]) quad([[-0.02, 0.452 - dip(a), a], [0.02, 0.452 - dip(a), a], [0.02, 0.452 - dip(b), b], [-0.02, 0.452 - dip(b), b]], DARK); // the seam's bottom
for (const z of [0.21, -0.24]) { // its two locks, over the seam
  const [w, l, y0, y1] = [0.036, 0.032, 0.46, 0.492], [b0, , b1] = [BARS[0], 0, BARS[2]];
  const c = [[-w, z - l], [w, z - l], [w, z + l], [-w, z + l]];
  quad(c.map(([x, zz]) => [x * 0.8, y1, z + (zz - z) * 0.8]), [b0, 0.4, b1, 0.43]);
  c.forEach(([x, zz], i) => { const [x2, z2] = c[(i + 1) % 4]; quad([[x, y0, zz], [x2, y0, z2], [x2 * 0.8, y1, z + (z2 - z) * 0.8], [x * 0.8, y1, z + (zz - z) * 0.8]], [b0, 0.4, b1, 0.42], [0, y0, z]); });
}

// What is left of the hold: a face no direction out of its middle, on either side, leads outside from.
const all = [...hull, ...roof], DIRS = [];
for (let i = 0; i < 160; i++) { const y = 1 - (2 * i + 1) / 160, r = Math.sqrt(1 - y * y), a = i * 2.399963; DIRS.push(new Vector3(r * Math.cos(a), y, r * Math.sin(a))); }
const hit = new Vector3();
const seen = (f) => {
  const mid = f[0].p.clone().add(f[1].p).add(f[2].p).divideScalar(3);
  // three points of it, not its middle alone: a long face under the rim shows by an end
  return [mid, ...f.map((k) => k.p.clone().lerp(mid, 0.25))].some((o) => DIRS.some((d) => { const ray = new Ray(o.clone().addScaledVector(d, 1e-4), d); return !all.some((g) => g !== f && ray.intersectTriangle(g[0].p, g[1].p, g[2].p, false, hit)); }));
};
const kept = hull.filter((f) => f.some((k) => k.p.y < 0.12) || seen(f));
const out = [...kept, ...roof].flat();
const buffer = doc.getRoot().listBuffers()[0];
// quantised as the rest of the model is (KHR_mesh_quantization, already required): whole numbers over the attribute's range
const set = (sem, type, A, list) => { const top = { Int16Array: 32767, Int8Array: 127, Uint16Array: 65535 }[A.name]; prim.setAttribute(sem, doc.createAccessor().setType(type).setNormalized(true).setArray(A.from(list, (x) => Math.round(x * top))).setBuffer(buffer)); };
const index = new Map(), order = [], uniq = [];
for (const c of out) { const key = [...c.p.toArray(), ...c.n.toArray(), ...c.u].map((x) => x.toFixed(5)).join(); if (!index.has(key)) index.set(key, uniq.push(c) - 1); order.push(index.get(key)); }
set('POSITION', 'VEC3', Int16Array, uniq.flatMap((c) => c.p.toArray()));
set('NORMAL', 'VEC3', Int8Array, uniq.flatMap((c) => c.n.toArray()));
set('TEXCOORD_0', 'VEC2', Uint16Array, uniq.flatMap((c) => c.u));
prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(order)).setBuffer(buffer));
node.setTranslation([0, 0, 0]).setScale([1, 1, 1]).setRotation([0, 0, 0, 1]);
for (const a of doc.getRoot().listAccessors()) if (!a.listParents().some((x) => x !== doc.getRoot())) a.dispose();
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(`${dst}: hull ${hull.length} -> ${kept.length} triangles, roof ${roof.length}`);
