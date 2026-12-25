/*
 * Three repairs to the Humans' machines (backlog 612), each on the model in production, every other face left as it is:
 * - pegase: the half propellers modelled outside the gold frames emptied into wells, and a whole six-blade propeller put
 *   in each, turning on the frame's own line: its inner half passes under the frame, inside the cover (`zrotor_0`, `_1`).
 * - bourdon: Rodin's four fixed orange blades taken off (and the strut of one, half painted as it, made grey), beside the propellers that turn (tools/meshy/bourdonprops.py).
 * - cuve: each puller's two shafts, which ran one over the other through his chest, taken off, and two new ones run from
 *   the cart through his fists; his pose is unchanged. His fists, sorted with his legs by tools/meshy/cartparts.py and
 *   swinging with them, go back to the body, so that they hold the shafts as he walks too. That tool sorted the faces
 *   by boxes, which cut wheels, legs and vat across: each wheel is now its own tyre and hub, turning on the hub; each
 *   leg is one leg, front or rear, closed up to the hip inside the skirt; the vat and its cart overlap where they meet.
 *   The wheels hung above the ground the pullers walk on: the cart and all it carries come down onto it.
 * - canon (the user 25/12: « Toujours faire en sorte que le canon soit aligné avec l'axe du tir »): the Pégase's barrel
 *   cut from its turret into `zcanon`, which tilts (render/units.ts aimWeapon). Its hinge lies below the barrel's axis,
 *   so that it slides out over the turret's foot as its mouth goes down: 30° down it touches neither, nor the hull 120°
 *   either side. Its root runs on into the turret, closed, and so is the hole it leaves. Its mouth (`tip`) is the middle
 *   of the bore: it was noted at the top of its rim.
 * Usage: node tools/meshy/engins612.mjs <pegase|bourdon|cuve|canon> in.glb out.glb, then `gltf-transform meshopt out.glb`.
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

const edgesOf = (f) => [0, 1, 2].map((i) => [f[i], f[(i + 1) % 3]]), way = (a, b) => at(a.p) + '|' + at(b.p);
/** The edges [a, b, face] of these faces that no other of them shares. */
const border = (faces) => { const has = new Set(faces.flatMap((f) => edgesOf(f).map(([a, b]) => way(a, b)))); return faces.flatMap((f) => edgesOf(f).filter(([a, b]) => !has.has(way(b, a))).map(([a, b]) => [a, b, f])); };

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
  // The parts were quantized apart: their shared corners made one again.
  const reps = [], weld = (fs) => { for (const c of fs.flat()) { let q = reps.find((o) => o.distanceTo(c.p) < 0.002); if (!q) reps.push((q = c.p.clone())); c.p.copy(q); } return fs; };
  weld(faces);
  const ys = (f) => f.map((c) => c.p.y), near = (f) => f.every((c) => Math.abs(Math.abs(c.p.x) - 0.238) < 0.037);
  const front = (f) => near(f) && Math.min(...ys(f)) < -0.53 && f.every((c) => c.p.z > 0.3 && c.p.z < 0.43);
  const back = (f) => near(f) && Math.min(...ys(f)) < -0.26 && Math.max(...ys(f)) > -0.18 && f.every((c) => c.p.z > 0.3 && c.p.z < 0.4);
  // The wood of the upper shaft's lit side, along it (A to D) and round it.
  const pick = (x, y, z) => faces.flat().filter((c) => front([c, c, c].map((q) => ({ ...q, p: q.p.clone().setY(-0.6) })))).reduce((m, c) => (c.p.distanceTo(new Vector3(x, y, z)) < m.p.distanceTo(new Vector3(x, y, z)) ? c : m)).uv;
  const wood = faces.find((f) => [[-0.26, -0.564, 0.402], [-0.255, -0.725, 0.411], [-0.237, -0.564, 0.426]].every((q) => f.some((c) => c.p.distanceTo(new Vector3(...q)) < 0.004)));
  if (!wood || !pick) throw new Error('the wood is not where it was');
  const corner = (...q) => wood.find((c) => c.p.distanceTo(new Vector3(...q)) < 0.004).uv, A = corner(-0.255, -0.725, 0.411), D = corner(-0.26, -0.564, 0.402), C = corner(-0.237, -0.564, 0.426);
  let out = cut(faces, (f) => front(f) || back(f));
  const SIDES = 7, R = 0.017, arms = {};
  for (const n of ['00', '01', '10', '11']) {
    const leg = named(`zstep_${n}_geo`), man = n[0] === '0' ? -1 : 1, isArm = (g) => g.flat().every((c) => Math.abs(c.p.x - man * 0.218) > 0.084), all = groups(weld(read(leg)));
    console.log(n, all.map((g) => [g.length, isArm(g)].join(':')).join(' '));
    for (const g of all.filter(isArm)) { arms[`${man}${Math.sign(g[0][0].p.x - man * 0.218)}`] = (arms[`${man}${Math.sign(g[0][0].p.x - man * 0.218)}`] ?? []).concat(g); out.push(...g); }
    out.push(...all.filter((g) => !isArm(g)).flat());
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
  // Legs: what goes below the skirt's hem (and the front thigh above it), front or rear by its place in the stride.
  const shin = (f) => Math.max(...ys(f)) < -0.2 && f.every((c) => Math.abs(Math.abs(c.p.x) - 0.218) < 0.08) && (f.some((c) => c.p.z < 0.17) || f.some((c) => c.p.z < 0.195 && c.p.y < -0.46));
  for (const man of [-1, 1]) for (const k of [0, 1]) {
    const mine = (f) => { const m = mean(f); return m.x * man > 0 && shin(f) && (m.y < -0.36) === (k === 0); };
    const leg = out.filter(mine), O = new Vector3(man * 0.218, k ? -0.325 : -0.36, 0.32);
    const rim = border(leg), c = rim.reduce((t, [a]) => t.add(a.p), new Vector3()).divideScalar(rim.length); // the skirt closed under him, the leg closed up to the hip
    out = out.filter((f) => !mine(f));
    for (const [a, b] of rim) { leg.push(flat([b.p, a.p, O], [a.uv, a.uv, a.uv])); out.push(flat([a.p, b.p, c], [a.uv, a.uv, a.uv])); }
    const x = leg.flat().reduce((t, c) => t + c.p.x, 0) / leg.length / 3; console.log('leg', man, k, leg.length, x.toFixed(3));
    const node = `zstep_${man < 0 ? 0 : 1}${k}`; named(node).setTranslation(toG(O).toArray()); write(named(node + '_geo'), leg);
  }
  // Wheels: a tyre is an island of its own; its hub, a drum welded to the chassis, turns with it.
  const WHEELS = [0, 1, 2, 3].map((i) => named(`zwheel_${i}_geo`)), rolling = [];
  out.push(...weld(WHEELS.flatMap(read)));
  for (const g of groups(out)) { const xs = g.flat().map((c) => Math.abs(c.p.x)); if (Math.min(...xs) > 0.32 && Math.max(...xs) < 0.38) rolling.push(g); }
  if (rolling.length !== 4) throw new Error('tyres: ' + rolling.length);
  for (const tyre of rolling) {
    const ps = tyre.flat().map((c) => c.p), side = Math.sign(ps[0].x), rear = ps[0].y > 0.3, mine = new Set(tyre);
    const cap = out.filter((f) => !mine.has(f) && f.every((c) => c.p.x * side > 0.385) && (mean(f).y > 0.3) === rear).flat().map((c) => c.p);
    const lo = cap[0].clone(), hi = cap[0].clone(); for (const p of cap) { lo.min(p); hi.max(p); }
    const O = lo.clone().add(hi).divideScalar(2).setX(side * 0.35), hub = (f) => f.every((c) => c.p.x * side > 0.3 && Math.hypot(c.p.y - O.y, c.p.z - O.z) < 0.055);
    const wheel = [...tyre, ...out.filter((f) => !mine.has(f) && hub(f))], R = ps.map((p) => Math.hypot(p.y - O.y, p.z - O.z));
    console.log('wheel', O.toArray().map((x) => +x.toFixed(3)), wheel.length, 'rim to hub', Math.max(...R).toFixed(3));
    out = cut(out.filter((f) => !mine.has(f)), hub);
    const i = (rear ? 2 : 0) + (side > 0 ? 1 : 0); named(`zwheel_${i}`).setTranslation(toG(O).toArray()); write(WHEELS[i], wheel);
  }
  // The vat: its tap and the foot of its wall whole (so that it parts from the cart along the deck, no longer across its band), the pumper's hand back to him; then both sides of the cut run on under each other.
  const facing = (f) => f[1].p.clone().sub(f[0].p).cross(f[2].p.clone().sub(f[0].p)).normalize();
  const vatNode = named('zvat_geo'), pumper = named('zpumper_geo'), hand = (f) => f.every((c) => c.p.x < -0.1 && c.p.y > 0.41 && c.p.z > 1), sorted = weld(read(vatNode));
  const own = new Set(sorted.flat().map((c) => at(c.p))), foot = (f) => f.some((c) => own.has(at(c.p))) && f.every((c) => Math.abs(c.p.x) < 0.285 && c.p.y > -0.13 && c.p.y < 0.45 && c.p.z > 0.41 && c.p.z < 0.48) && Math.max(...f.map((c) => c.p.z)) > 0.44 && Math.abs(facing(f).z) < 0.6;
  const tap = (f) => foot(f) || f.every((c) => Math.abs(c.p.x) < 0.05 && c.p.y > -0.2 && c.p.y < -0.09 && c.p.z > 0.465);
  const held = new Set(sorted.filter(hand));
  const vat = [...sorted.filter((f) => !held.has(f)), ...out.filter(tap)]; console.log('vat', sorted.length, '->', vat.length, 'to the pumper', held.size);
  write(pumper, [...weld(read(pumper)), ...held]);
  out = out.filter((f) => !tap(f));
  const lap = (own, other) => { // along the shared edges, a strip 3 cm deep: on under a wall or a floor, else straight in
    const across = new Map(other.flatMap((f) => edgesOf(f).map(([a, b]) => [way(b, a), f]))), add = [];
    for (const [a, b, f] of border(own)) {
      const g = across.get(way(a, b)); if (!g) continue;
      const n = facing(f), d = n.clone().add(facing(g)).negate().normalize(), along = b.p.clone().sub(a.p).normalize();
      if (n.dot(mean(g).sub(a.p)) > 0.004) d.addScaledVector(along.cross(n), 2).normalize();
      const [c, e] = [a, b].map((q) => q.p.clone().addScaledVector(d, 0.03));
      add.push(flat([b.p, a.p, c], [a.uv, a.uv, a.uv]), flat([b.p, c, e], [a.uv, a.uv, a.uv]));
    }
    return add;
  };
  const vatLap = lap(vat, out), bodyLap = lap(out, vat); console.log('laps', vatLap.length, bodyLap.length);
  write(vatNode, [...vat, ...vatLap]); out.push(...bodyLap);
  // Onto the ground: all but the pullers, the shafts by their cart end only; the front wheels made as large as the rear.
  const DROP = 0.067, FRONT = 0.172 / 0.159, low = new Set();
  for (const g of groups(out)) { const man = g.every((f) => f.every((c) => c.p.y < -0.2)), cart = g.some((f) => f.some((c) => c.p.y > 0)); if (!man) for (const c of g.flat()) if (cart || c.p.y > -0.2) low.add(c.p); }
  for (const p of low) p.z -= DROP;
  for (const n of ['zvat', 'zpumper', 'zlever', 'zwheel_0', 'zwheel_1', 'zwheel_2', 'zwheel_3']) { const o = named(n), [x, y, z] = o.getTranslation(); o.setTranslation([x, y - DROP, z]); }
  for (const n of ['zwheel_0', 'zwheel_1']) { const o = named(n), [x, y, z] = o.getScale(); o.setScale([x, y * FRONT, z * FRONT]); }
  write(body, out);
} else if (which === 'canon') {
  const turret = named('zturret'), geo = named('zturret_geo'), AXIS = 0.765, ROOT = 0.102, MOUTH = 0.27, HINGE = new Vector3(0, 0.05, 0.665), DEEP = 0.07;
  const whole = read(geo), off = (f) => f.every((c) => Math.hypot(c.p.x, c.p.z - AXIS) < 0.18 && c.p.y < ROOT + 0.003);
  const barrel = whole.filter(off), end = new Vector3(0, ROOT + DEEP + 0.03, AXIS), back = (c) => c.p.clone().setY(ROOT + DEEP);
  if (barrel.length !== 256) throw new Error('barrel: ' + barrel.length);
  for (const [a, b] of border(barrel)) {
    const uv = [a.uv, a.uv, a.uv], [c, d] = [back(a), back(b)];
    barrel.push(flat([b.p, a.p, c], uv), flat([b.p, c, d], uv), flat([d, c, end], uv));
  }
  write(geo, cut(whole, off));
  const o = toG(HINGE).sub(new Vector3().fromArray(turret.getWorldTranslation())), prim = geo.getMesh().listPrimitives()[0];
  const canon = doc.createNode('zcanon').setTranslation(o.toArray()).setExtras({ tip: [0, AXIS - HINGE.z, MOUTH + HINGE.y] }), child = doc.createNode('zcanon_geo');
  turret.addChild(canon.addChild(child)).setExtras({});
  child.setMesh(doc.createMesh('zcanon').addPrimitive(prim.clone()));
  write(child, barrel);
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
