/*
 * Three repairs to the Humans' machines (backlog 612), each on the model in production, every other face left as it is:
 * - pegase: the half propellers modelled outside the gold frames emptied into wells, and a whole six-blade propeller put
 *   in each, turning on the frame's own line: its inner half passes under the frame, inside the cover (`zrotor_0`, `_1`).
 * - bourdon: Rodin's four fixed orange blades taken off (and the strut of one, half painted as it, made grey), beside the propellers that turn (tools/meshy/bourdonprops.py).
 * - cuve: each puller's two shafts, which ran one over the other through his chest, taken off, and two new ones run from
 *   the cart through his fists; his pose is unchanged. His fists, sorted with his legs by tools/meshy/cartparts.py and
 *   swinging with them, go back to the body, so that they hold the shafts as he walks too.
 * Usage: node tools/meshy/engins612.mjs <pegase|bourdon|cuve> in.glb out.glb, then `gltf-transform meshopt out.glb`.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix3, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [which, src, dst] = process.argv.slice(2);
const doc = await io.read(src), nodes = doc.getRoot().listNodes(), named = (n) => nodes.find((o) => o.getName() === n);

// Everything below in Blender's axes (z up, forward -y), world metres. A face: three corners { p, n, uv }.
const toB = (v) => new Vector3(v.x, -v.z, v.y), toG = (v) => new Vector3(v.x, v.z, -v.y);
function read(node) {
  const prim = node.getMesh().listPrimitives()[0], m = new Matrix4().fromArray(node.getWorldMatrix()), nm = new Matrix3().getNormalMatrix(m);
  const [P, N, U] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((s) => prim.getAttribute(s)), out = [];
  const corner = (i) => ({ p: toB(new Vector3().fromArray(P.getElement(i, [])).applyMatrix4(m)), n: toB(new Vector3().fromArray(N.getElement(i, [])).applyMatrix3(nm).normalize()), uv: new Vector2().fromArray(U.getElement(i, [])) });
  const ix = prim.getIndices().getArray();
  for (let i = 0; i < ix.length; i += 3) out.push([corner(ix[i]), corner(ix[i + 1]), corner(ix[i + 2])]);
  return out;
}
/** Writes faces into a node's mesh: its own frame kept (the pivots' children), its other primitives and material too. */
function write(node, faces) {
  const prim = node.getMesh().listPrimitives()[0], inv = new Matrix4().fromArray(node.getWorldMatrix()).invert(), nm = new Matrix3().getNormalMatrix(inv);
  const seen = new Map(), p = [], n = [], u = [], ix = [];
  for (const f of faces) for (const c of f) {
    const a = toG(c.p).applyMatrix4(inv).toArray(), b = toG(c.n).applyMatrix3(nm).normalize().toArray(), key = [...a, ...b, ...c.uv].map((x) => x.toFixed(5)).join();
    if (!seen.has(key)) { seen.set(key, p.length / 3); p.push(...a); n.push(...b); u.push(...c.uv); }
    ix.push(seen.get(key));
  }
  const buffer = doc.getRoot().listBuffers()[0], acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  for (const s of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) throw new Error('attribute lost: ' + s);
  prim.setAttribute('POSITION', acc('VEC3', new Float32Array(p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(u))).setIndices(acc('SCALAR', new Uint32Array(ix)));
}
const mean = (f) => f[0].p.clone().add(f[1].p).add(f[2].p).divideScalar(3);
const flat = (pts, uvs) => { const n = pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0])).normalize(); return pts.map((p, i) => ({ p: p.clone(), n, uv: uvs[i].clone() })); };
const at = (p) => p.toArray().map((x) => x.toFixed(4)).join();

/** Takes faces off and closes what that opens, each hole with a fan in the paint of the faces round it. */
function cut(faces, off) {
  const gone = faces.filter(off), kept = faces.filter((f) => !off(f)), edges = new Map();
  for (const f of gone) for (let i = 0; i < 3; i++) edges.set(at(f[i].p) + '|' + at(f[(i + 1) % 3].p), 1);
  const next = new Map(); // the kept faces' edges now open, each to be run the other way round
  for (const f of kept) for (let i = 0; i < 3; i++) if (edges.has(at(f[(i + 1) % 3].p) + '|' + at(f[i].p))) next.set(at(f[(i + 1) % 3].p), [f[(i + 1) % 3], f[i]]);
  let holes = 0;
  while (next.size) {
    const loop = [], first = next.keys().next().value;
    for (let k = first; next.has(k);) { const [a, b] = next.get(k); next.delete(k); loop.push(a); k = at(b.p); }
    if (loop.length < 3) continue;
    const c = loop.reduce((s, q) => s.add(q.p), new Vector3()).divideScalar(loop.length);
    // One paint for the whole patch: the corner nearest the others' mean, so that no fan crosses the atlas.
    loop.forEach((a, i) => kept.push(flat([a.p, loop[(i + 1) % loop.length].p, c], [a.uv, a.uv, a.uv])));
    holes++;
  }
  console.log(which, 'faces off', gone.length, 'holes closed', holes);
  return kept;
}

/** The faces in groups that touch by a corner. */
function groups(faces) {
  const root = new Map(), find = (k) => { while (root.get(k) !== k) k = root.get(k); return k; };
  for (const f of faces) { const ks = f.map((c) => at(c.p)); for (const k of ks) if (!root.has(k)) root.set(k, k); for (const k of ks) root.set(find(k), find(ks[0])); }
  const out = new Map(); for (const f of faces) { const k = find(at(f[0].p)); out.set(k, [...(out.get(k) ?? []), f]); }
  return [...out.values()];
}

const body = named('body'), faces = read(body), before = faces.length;
if (which === 'bourdon') {
  const BLADES = [[-0.345, -0.305, -0.302, -0.23, 0.9, 1.08], [0.43, 0.47, -0.53, -0.27, 0.53, 0.597], [0.53, 0.59, 0.36, 0.53, 0.5, 0.59], [0.55, 0.585, 0.27, 0.325, 0.684, 0.86]];
  const inside = (p, [a, b, c, d, e, f]) => p.x > a && p.x < b && p.y > c && p.y < d && p.z > e && p.z < f;
  const out = cut(faces, (f) => BLADES.some((b) => f.every((c) => inside(c.p, b))));
  // The strut that carried one of them: its rear face, painted as the blade, takes the grey of its front face.
  const STRUT = [0.42, 0.47, -0.28, -0.02, 0.53, 0.575], strut = out.filter((f) => f.every((c) => inside(c.p, STRUT)) && Math.max(...f.map((c) => c.p.y)) - Math.min(...f.map((c) => c.p.y)) > 0.2);
  const front = strut.filter((f) => f.every((c) => c.p.x < 0.436)).flat(), rear = strut.filter((f) => f.every((c) => c.p.x > 0.45));
  if (front.length !== 6 || rear.length !== 2) throw new Error(`strut: ${front.length} ${rear.length}`);
  const grey = front[0].uv.clone().add(front[1].uv).add(front[2].uv).divideScalar(3); // one point of it: its two faces lie apart in the atlas
  for (const f of rear) for (const c of f) c.uv = grey.clone();
  write(body, out);
} else if (which === 'cuve') {
  const ys = (f) => f.map((c) => c.p.y), near = (f) => f.every((c) => Math.abs(Math.abs(c.p.x) - 0.238) < 0.037);
  const front = (f) => near(f) && Math.min(...ys(f)) < -0.53 && f.every((c) => c.p.z > 0.3 && c.p.z < 0.43);
  const back = (f) => near(f) && Math.min(...ys(f)) < -0.26 && Math.max(...ys(f)) > -0.18 && f.every((c) => c.p.z > 0.3 && c.p.z < 0.4);
  // The wood of the upper shaft's lit side, along it (A to D) and round it.
  const pick = (x, y, z) => faces.flat().filter((c) => front([c, c, c].map((q) => ({ ...q, p: q.p.clone().setY(-0.6) })))).reduce((m, c) => (c.p.distanceTo(new Vector3(x, y, z)) < m.p.distanceTo(new Vector3(x, y, z)) ? c : m)).uv;
  const wood = faces.find((f) => [[-0.26, -0.564, 0.402], [-0.255, -0.725, 0.411], [-0.237, -0.564, 0.426]].every((q) => f.some((c) => c.p.distanceTo(new Vector3(...q)) < 0.004)));
  if (!wood || !pick) throw new Error('the wood is not where it was');
  const corner = (...q) => wood.find((c) => c.p.distanceTo(new Vector3(...q)) < 0.004).uv, A = corner(-0.255, -0.725, 0.411), D = corner(-0.26, -0.564, 0.402), C = corner(-0.237, -0.564, 0.426);
  const out = cut(faces, (f) => front(f) || back(f));
  const SIDES = 7, R = 0.017, arms = {};
  for (const n of ['00', '01', '10', '11']) {
    const leg = named(`zstep_${n}_geo`), man = n[0] === '0' ? -1 : 1, isArm = (g) => g.flat().every((c) => Math.abs(c.p.x - man * 0.218) > 0.084), all = groups(read(leg));
    console.log(n, all.map((g) => [g.length, isArm(g)].join(':')).join(' '));
    for (const g of all.filter(isArm)) { arms[`${man}${Math.sign(g[0][0].p.x - man * 0.218)}`] = (arms[`${man}${Math.sign(g[0][0].p.x - man * 0.218)}`] ?? []).concat(g); out.push(...g); }
    write(leg, all.filter((g) => !isArm(g)).flat());
  }
  for (const man of [-1, 1]) for (const hand of [-1, 1]) {
    const fist = arms[`${man}${hand}`].flat().map((c) => c.p).filter((p) => p.z < 0.275), lo = fist[0].clone(), hi = fist[0].clone();
    for (const p of fist) { lo.min(p); hi.max(p); }
    const f = lo.clone().add(hi).divideScalar(2); console.log('fist', fist.length, lo.toArray().map((x) => +x.toFixed(3)), hi.toArray().map((x) => +x.toFixed(3)));
    const outer = man === hand, path = [new Vector3(man * (outer ? 0.262 : 0.13), -0.16, 0.385), new Vector3(f.x, f.y + 0.05, f.z + 0.012), new Vector3(f.x, f.y - 0.04, f.z), new Vector3(f.x, f.y - 0.17, f.z - 0.004)];
    const rings = path.map((p, i) => {
      const d = path[Math.min(i + 1, 3)].clone().sub(path[Math.max(i - 1, 0)]).normalize(), u = new Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(), v = d.clone().cross(u);
      return Array.from({ length: SIDES }, (_, k) => { const a = (k / SIDES) * 2 * Math.PI, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); return { p: p.clone().addScaledVector(n, R), n, uv: D.clone().lerp(A, 0.1 + (0.8 * i) / 3).lerp(C, 0.35 * (0.5 + 0.5 * Math.cos(a)) * (1 - i / 3)) }; });
    });
    for (let i = 0; i < 3; i++) for (let k = 0; k < SIDES; k++) { const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % SIDES], rings[i + 1][(k + 1) % SIDES], rings[i + 1][k]]; out.push([a, b, c], [a, c, d]); }
    for (let k = 1; k + 1 < SIDES; k++) out.push(flat([rings[3][0].p, rings[3][k].p, rings[3][k + 1].p], [rings[3][0].uv, rings[3][k].uv, rings[3][k + 1].uv]));
  }
  write(body, out);
} else {
  // The rim's inner edge, outside the frame (x mirrored for the other side), and the frame's face.
  const RIM = [[0.662, 0.172], [0.668, 0.164], [0.692, 0.147], [0.733, 0.126], [0.74, 0.151], [0.781, 0.205], [0.804, 0.28], [0.811, 0.359], [0.801, 0.433], [0.77, 0.5], [0.733, 0.55], [0.692, 0.533], [0.662, 0.516]].map(([x, y]) => new Vector2(x, y));
  const inRim = (x, y) => { let c = false; for (let i = 0, j = RIM.length - 1; i < RIM.length; j = i++) if (RIM[i].y > y !== RIM[j].y > y && x < ((RIM[j].x - RIM[i].x) * (y - RIM[i].y)) / (RIM[j].y - RIM[i].y) + RIM[i].x) c = !c; return c; };
  const uvOf = (want) => { const f = faces.reduce((m, q) => (mean(q).distanceTo(want) < mean(m).distanceTo(want) ? q : m)); return f.map((c) => c.uv); };
  const steel = uvOf(new Vector3(-0.72, 0.497, 0.448)), dark = uvOf(new Vector3(-0.79, 0.36, 0.294)), mid = (t) => t[0].clone().add(t[1]).add(t[2]).divideScalar(3);
  const AXIS = [0.638, 0.338], TIP = 0.147, FLOOR = 0.335, black = mid(dark);
  const off = (f) => { const m = mean(f), x = Math.abs(m.x); return x > 0.6635 && m.z > 0.38 && inRim(x, m.y) && !(f.every((c) => c.p.z < 0.3865) && f[0].n.z < -0.5); };
  const out = faces.filter((f) => !off(f)); console.log('pegase faces off', faces.length - out.length);
  [-1, 1].forEach((side, i) => {
    const tri = (pts, uvs) => out.push(flat(side < 0 ? pts : [pts[0], pts[2], pts[1]], side < 0 ? uvs : [uvs[0], uvs[2], uvs[1]]));
    const w = (v, z) => new Vector3(side * v.x, v.y, z), b3 = [black, black, black];
    RIM.forEach((a, k) => { // the well's wall, looking in; on the frame's side it goes up to the frame
      const b = RIM[(k + 1) % RIM.length], z = k === RIM.length - 1 ? 0.474 : 0.448;
      tri([w(a, z), w(b, FLOOR), w(b, z)], b3); tri([w(a, z), w(a, FLOOR), w(b, FLOOR)], b3);
    });
    for (const [a, b, c] of ShapeUtils.triangulateShape(RIM, [])) { const q = [a, b, c].map((k) => w(RIM[k], FLOOR)); const up = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])).z > 0; out.push(flat(up ? q : [q[0], q[2], q[1]], b3)); }
    // The propeller: its old cap, now over the frame, on the axis; a hub under it; six pitched blades.
    const geo = named(`zrotor_${i}_geo`), pivot = named(`zrotor_${i}`), cap = read(geo), old = toB(new Vector3().fromArray(pivot.getWorldTranslation()));
    const base = Math.min(...cap.flat().map((c) => c.p.z)), O = new Vector3(side * AXIS[0], AXIS[1], 0.42), prop = [];
    for (const f of cap) prop.push(f.map((c) => ({ ...c, p: new Vector3(O.x + (c.p.x - old.x), O.y + (c.p.y - old.y), 0.492 + c.p.z - base) })));
    const ring = (r, z) => Array.from({ length: 10 }, (_, k) => new Vector3(O.x + r * Math.cos((k * Math.PI) / 5), O.y + r * Math.sin((k * Math.PI) / 5), z)), top = ring(0.042, 0.443), low = ring(0.05, 0.38), s1 = mid(steel);
    for (let k = 0; k < 10; k++) { const l = (k + 1) % 10; prop.push(flat([low[k], low[l], top[l]], [s1, s1, s1]), flat([low[k], top[l], top[k]], [s1, s1, s1]), flat([new Vector3(O.x, O.y, 0.445), top[k], top[l]], [s1, s1, s1])); }
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + 0.3, d = new Vector3(Math.cos(a), Math.sin(a), 0), t = new Vector3(-Math.sin(a), Math.cos(a), 0);
      const pt = (r, half, s, h) => { const pitch = 0.42 * side; return O.clone().addScaledVector(d, r).addScaledVector(t, s * half * Math.cos(pitch)).add(new Vector3(0, 0, s * half * Math.sin(pitch) + h)); };
      const face = (h) => [pt(0.035, 0.016, -1, h), pt(TIP - 0.004, 0.052, -1, h), pt(TIP, 0.04, 1, h), pt(0.035, 0.016, 1, h)], T = face(0.004), B = face(-0.004), [h, p, q] = steel, uv = [h, h.clone().lerp(p, 0.9), h.clone().lerp(q, 0.9), h];
      prop.push(flat([T[0], T[1], T[2]], [uv[0], uv[1], uv[2]]), flat([T[0], T[2], T[3]], [uv[0], uv[2], uv[3]]), flat([B[0], B[2], B[1]], [uv[0], uv[2], uv[1]]), flat([B[0], B[3], B[2]], [uv[0], uv[3], uv[2]]));
      for (let e = 0; e < 4; e++) { const g = (e + 1) % 4; prop.push(flat([B[e], B[g], T[g]], [uv[1], uv[1], uv[2]]), flat([B[e], T[g], T[e]], [uv[1], uv[2], uv[2]])); }
    }
    pivot.setTranslation(toG(O).toArray());
    write(geo, prop);
  });
  write(body, out);
}
console.log('body', before, '->', read(body).length);
await io.write(dst, doc);
