/*
 * Closes what shows open under the Assassin's arms and at the Druide's sleeves (23/12). Clips and texture are kept as
 * they are, and no vertex moves in the bind pose.
 * - Druide, left sleeve: its cloth and its lining were torn apart along the cuff (one open rim of 19 vertices). The
 *   cloth is carried on to a clean hem (HEM), the lining up to that hem; the scrap left floating inside is dropped.
 * - Druide, armpits: the inner face of each sleeve stayed with the trunk as the arm left it, which opened the sleeve
 *   there. It follows the arm now, as the rest of the sleeve does.
 * - Assassin, armpits: the arm's weights jumped from one vertex to the next, a black slit and shards as the arm goes
 *   up. They are smoothed there.
 * Coordinates below are Blender's, in centimetres (x to its left, y to its back, z up), as the .blend shows them.
 * Usage: node tools/meshy/isdaris-holes.mjs assassin|druide in.glb out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [who, src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const prim = doc.getRoot().listMeshes().find((m) => m.getName() === 'char1').listPrimitives()[0];
const joints = doc.getRoot().listSkins()[0].listJoints().map((j) => j.getName());
const sem = prim.listSemantics();
const att = Object.fromEntries(sem.map((k) => [k, prim.getAttribute(k)]));
const n0 = att.POSITION.getCount();
let tris = Array.from(prim.getIndices().getArray());

/** The mesh's own frame to Blender's centimetres: the box of one onto that of the other. */
const BOX = {
  assassin: [[-59.24, 59.24], [-16.03, 16.56], [0, 170]],
  druide: [[-59.23, 52.6], [-32.23, 32.23], [0, 180]],
}[who];
const raw = Array.from({ length: n0 }, (_, i) => att.POSITION.getElement(i, []));
const lo = [0, 1, 2].map((k) => Math.min(...raw.map((p) => p[k])));
const hi = [0, 1, 2].map((k) => Math.max(...raw.map((p) => p[k])));
const cm = ([x, y, z]) => [
  BOX[0][0] + ((x - lo[0]) / (hi[0] - lo[0])) * (BOX[0][1] - BOX[0][0]),
  BOX[1][1] - ((z - lo[2]) / (hi[2] - lo[2])) * (BOX[1][1] - BOX[1][0]),
  ((y - lo[1]) / (hi[1] - lo[1])) * BOX[2][1],
];
const back = ([x, y, z]) => [
  lo[0] + ((x - BOX[0][0]) / (BOX[0][1] - BOX[0][0])) * (hi[0] - lo[0]),
  lo[1] + (z / BOX[2][1]) * (hi[1] - lo[1]),
  lo[2] + ((BOX[1][1] - y) / (BOX[1][1] - BOX[1][0])) * (hi[2] - lo[2]),
];
const at = raw.map(cm);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

// Weights as one map per place (the copies a texture seam makes of a vertex must not part).
const key = (p) => p.map((v) => v.toFixed(2)).join();
const place = at.map(key);
const weights = new Map();
for (let i = 0; i < n0; i++) {
  if (weights.has(place[i])) continue;
  const j = att.JOINTS_0.getElement(i, []), w = att.WEIGHTS_0.getElement(i, []);
  const m = {};
  j.forEach((x, k) => { if (w[k] > 0) m[joints[x]] = (m[joints[x]] ?? 0) + w[k]; });
  weights.set(place[i], m);
}
const touched = new Set();
const mix = (a, b, t) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] ?? 0) * (1 - t) + (b[k] ?? 0) * t]));
const mean = (list) => list.reduce((s, m) => { for (const k in m) s[k] = (s[k] ?? 0) + m[k] / list.length; return s; }, {});
/** The four heaviest, summing to one. */
function record(m) {
  const top = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = top.reduce((v, [, w]) => v + w, 0);
  while (top.length < 4) top.push([joints[0], 0]);
  return { JOINTS_0: top.map(([k]) => joints.indexOf(k)), WEIGHTS_0: top.map(([, w]) => w / s) };
}

const added = []; // new vertices, each a full record
const drop = new Set(); // triangles
const near = (p, uv) => {
  let b = -1, d = 0.4;
  for (let i = 0; i < n0; i++) {
    const e = dist(at[i], p) + (uv ? Math.hypot(att.TEXCOORD_0.getElement(i, [])[0] - uv[0], att.TEXCOORD_0.getElement(i, [])[1] - uv[1]) : 0);
    if (e < d) [b, d] = [i, e];
  }
  if (b < 0) throw new Error(`no vertex at ${p}`);
  return b;
};

if (who === 'assassin') {
  const nb = new Map([...weights.keys()].map((k) => [k, new Set()]));
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = place[tris[t + e]], b = place[tris[t + ((e + 1) % 3)]];
    if (a !== b) { nb.get(a).add(b); nb.get(b).add(a); }
  }
  // How much of each place is smoothed: the armpits, faded out all round.
  const zone = new Map(at.map((p, i) => [place[i], ramp(Math.abs(p[0]), 7, 11) * ramp(-Math.abs(p[0]), -26, -20) * ramp(p[2], 106, 111) * ramp(-p[2], -130, -124)]).filter(([, z]) => z > 0));
  for (let pass = 0; pass < 6; pass++) {
    const next = [...zone].map(([k, z]) => [k, mix(weights.get(k), mean([...nb.get(k)].map((q) => weights.get(q))), 0.6 * z)]);
    for (const [k, m] of next) { weights.set(k, m); touched.add(k); }
  }
}

if (who === 'druide') {
  // The inner faces of the sleeves: as much of the arm's weight as the rest of the sleeve has at that height.
  const isArm = (k) => /Arm|Hand/.test(k);
  const armOf = (m) => Object.entries(m).reduce((v, [k, w]) => v + (isArm(k) ? w : 0), 0);
  const WANT = [[78, 0.55], [92, 0.63], [104, 0.81], [112, 0.85], [116, 0.75], [120.5, 0.5]];
  const want = (z) => { const k = Math.max(1, WANT.findIndex(([h]) => h >= z)); const [[a, u], [b, v]] = [WANT[k - 1], WANT[k]]; return u + (v - u) * ramp(z, a, b); };
  const facing = new Map(); // toward the trunk (negative) or away from it
  at.forEach((p, i) => facing.set(place[i], (facing.get(place[i]) ?? 0) + att.NORMAL.getElement(i, [])[0] * Math.sign(p[0])));
  const sleeve = at.flatMap((p, i) => (Math.abs(p[0]) > 14 && Math.abs(p[0]) < 32 && p[2] > 78 && p[2] < 120.5 && p[1] > -16 && p[1] < 10 && facing.get(place[i]) < -0.3 ? [i] : []));
  const before = new Map(sleeve.map((i) => [place[i], weights.get(place[i])]));
  for (const i of sleeve) {
    const own = before.get(place[i]), t = want(at[i][2]);
    if (touched.has(place[i]) || armOf(own) >= t) continue;
    const donor = sleeve.filter((j) => at[j][0] * at[i][0] > 0 && armOf(before.get(place[j])) >= t).sort((j, k) => dist(at[j], at[i]) - dist(at[k], at[i]))[0];
    const d = before.get(place[donor]);
    weights.set(place[i], mix(own, d, (t - armOf(own)) / (armOf(d) - armOf(own))));
    touched.add(place[i]);
  }

  // The left cuff. Cloth: the torn rim, front to back over the top; HEM: the clean edge it is carried on to.
  const CLOTH = [[45.9, -17.2, 103.1], [41.8, -15.7, 106.3], [43.9, -15, 110.3], [46.1, -13.3, 112.6], [50.8, -14.6, 110.1], [52.6, -11.6, 110.9], [49.7, -7.2, 113.1], [50, -5.1, 111.7], [50.3, -2.3, 108.6], [50.8, -0.6, 100.5], [49.3, 0.7, 92.1], [51.1, -0.9, 91.5]];
  const HEM = [[45.9, -17.2, 103.1], [48.4, -16.5, 106.8], [50.8, -14.6, 110.1], [52.6, -11.6, 110.9], [52.6, -7.4, 111], [52.3, -4.2, 108.6], [51.9, -2, 104.2], [51.4, -1, 97.8], [51.1, -0.9, 91.5]];
  const LINING = [[46, -16.2, 102.2], [39, -12.7, 104.4], [42.8, -12.6, 108.7], [46, -3.5, 108.5], [44.4, -0.4, 103.8], [42.2, 1.8, 97.5], [50.5, -1.4, 91.3]];
  const CLOTH_UV = [0.021, 0.95], LINING_UV = [0.88, 0.825]; // plain cloth, plain lining in the atlas
  const mid = [44, -7, 90]; // inside the sleeve
  const cloth = CLOTH.map((p) => near(p)), lining = LINING.map((p) => near(p));
  const rimAt = (p) => cloth.find((i) => dist(at[i], p) < 0.4);
  const vertex = (p, uv, inward, rim) => {
    const two = [...cloth].map((i) => [i, dist(at[i], p)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
    const s = two.reduce((v, [, d]) => v + 1 / (d + 0.3), 0);
    const m = rim === undefined ? {} : weights.get(place[rim]);
    if (rim === undefined) for (const [i, d] of two) for (const [k, w] of Object.entries(weights.get(place[i]))) m[k] = (m[k] ?? 0) + (w / (d + 0.3)) / s;
    // away from the sleeve's axis, or toward it for the lining
    const n = [0, p[1] - mid[1], p[2] - mid[2]].map((v) => (inward ? -v : v));
    const l = Math.hypot(...n);
    if (rim !== undefined && dist(at[rim], p) < 0.4) p = at[rim];
    added.push({ POSITION: back(p), NORMAL: [n[0] / l, n[2] / l, -n[1] / l], TEXCOORD_0: uv, ...record(m) });
    at.push(p);
    return n0 + added.length - 1;
  };
  /** A strip between two rows, each step taking the shorter diagonal; its faces turned out of the sleeve, or into it. */
  const strip = (a, b, inward) => {
    for (let i = 0, j = 0; i < a.length - 1 || j < b.length - 1;) {
      const stepA = j === b.length - 1 || (i < a.length - 1 && dist(at[a[i + 1]], at[b[j]]) <= dist(at[a[i]], at[b[j + 1]]));
      const t = stepA ? [a[i], a[i + 1], b[j]] : [a[i], b[j + 1], b[j]];
      if (stepA) i++; else j++;
      const [p, q, r] = t.map((v) => at[v]);
      if (new Set(t.map((v) => key(at[v]))).size < 3) continue;
      const u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const c = [0, 1, 2].map((k) => (p[k] + q[k] + r[k]) / 3 - mid[k]);
      const out = n[1] * c[1] + n[2] * c[2] > 0;
      tris.push(...(out !== inward ? t : [t[0], t[2], t[1]]));
    }
  };
  // The scrap floating inside: every triangle of the piece round (46, -7, 110) that the cuff does not hold.
  const scrap = new Set([place[near([42.1, -4.3, 108.2])]]);
  for (let grew = true; grew;) {
    grew = false;
    for (let t = 0; t < tris.length; t += 3) {
      const ps = [0, 1, 2].map((e) => place[tris[t + e]]);
      if (!ps.some((p) => scrap.has(p))) continue;
      drop.add(t);
      for (const p of ps) if (!scrap.has(p)) { scrap.add(p); grew = true; }
    }
  }
  if (drop.size > 12) throw new Error(`the scrap holds ${drop.size} triangles`);
  tris = tris.filter((_, i) => !drop.has(i - (i % 3)));
  strip(CLOTH.map((p, k) => vertex(at[cloth[k]], CLOTH_UV, false, cloth[k])), HEM.map((p) => vertex(p, CLOTH_UV, false, rimAt(p))), false);
  // The lining: under the torn rim first, bending as the cloth over it does, or it would come through; then to the hem.
  const UNDER = 1.4;
  const under = cloth.map((i, k) => {
    if (k === 0 || k === cloth.length - 1) { const e = lining[k ? lining.length - 1 : 0]; return vertex(at[e], LINING_UV, true, e); }
    const p = at[i], l = Math.hypot(p[1] - mid[1], p[2] - mid[2]);
    return vertex([p[0], p[1] - ((p[1] - mid[1]) / l) * UNDER, p[2] - ((p[2] - mid[2]) / l) * UNDER], LINING_UV, true, i);
  });
  strip(LINING.map((p, k) => vertex(at[lining[k]], LINING_UV, true, lining[k])), under, true);
  strip(under, HEM.map((p) => vertex(p, LINING_UV, true, rimAt(p))), true);
  console.log('cuff', cloth.length + lining.length, 'rim vertices, scrap', drop.size, 'triangles');
}

for (const k of sem) {
  const a = att[k];
  const g = new (a.getArray().constructor)((n0 + added.length) * a.getElementSize());
  g.set(a.getArray());
  a.setArray(g);
  added.forEach((r, j) => a.setElement(n0 + j, r[k]));
}
for (let i = 0; i < n0; i++) if (touched.has(place[i])) {
  const r = record(weights.get(place[i]));
  att.JOINTS_0.setElement(i, r.JOINTS_0);
  att.WEIGHTS_0.setElement(i, r.WEIGHTS_0);
}
prim.getIndices().setArray(new Uint16Array(tris));
await io.write(dst, doc);
console.log(who, 'places reweighted', touched.size, 'vertices added', added.length, 'triangles', tris.length / 3);
