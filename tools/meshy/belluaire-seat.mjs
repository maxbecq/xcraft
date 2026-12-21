/*
 * The Belluaire's rider seated and holding the reins (point 403, the user 22/12: « le belluaire ne doit pas flotter
 * au dessus de l'unité », « son bras gauche doit être ajouté et il doit tenir les rênes de l'allosaure »).
 * - Seat: belluaire-raptor.mjs shrank the rider about his hips, which lifted his seat off the raptor's back; he and his
 *   lance are lowered by DROP (the mesh's own frame, y up), vertices by their weight on his joints and the lance's.
 * - Left arm: its idle and walk folded the forearm back onto the shoulder, so it read as missing. It is laid forward
 *   and down instead, the hand over the raptor's withers (HAND, from the hips, the mesh's frame: x his left, z
 *   forward), solved for in the armature, the same in every clip but his fall.
 * - Reins: two thin leather cords from that hand to the bit at the corners of the raptor's mouth (the user 21/12:
 *   « les rênes ne sont pas connectées au bon endroit »), each along its own side of the neck, bending with the hand at one end,
 *   the neck between and the mouth as its own skin moves at the other.
 * - Saddle (the user 21/12: « réparer la selle »): the rider's seat was left a hole, filled by flat green patches;
 *   a saddle is draped over them, a leather seat on the back, a blue cloth with gold edges down both flanks, a little
 *   clear of the body and bound as the body is beneath it.
 * Run after belluaire-raptor.mjs. Usage: node tools/meshy/belluaire-seat.mjs in.glb out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';

const DROP = 0.052;
const HAND = new Vector3(0.06, 0.08, 0.13);
const MOUTH = [new Vector3(0.043, -0.158, 0.85), new Vector3(-0.057, -0.158, 0.85)]; // the mouth's corners, the mesh's frame
const JAW = new Vector3(0, -0.175, 0.76); // behind the jaw, under the helmet's back edge (x: the side's)
const LEATHER = [0.3172, 0.7316]; // a dark brown strap's texel in the atlas
const SADDLE = { z0: -0.075, z1: 0.44, y0: -0.3, x0: -0.005, side: 2.3, clear: 0.007 }; // its span, the body's axis, how far round
const CLOTH = { seat: [0.3228, 0.708], gold: [0.1821, 0.4424], blue: [0.3892, 0.54] }; // flat texels of the atlas
const REIN = 0.0045; // its thickness (radius)

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const named = (n) => root.listNodes().find((o) => o.getName() === n);
const below = (n, out = []) => (n.listChildren().forEach((c) => (out.push(c), below(c, out))), out);
const hips = named('rider_Hips');
const lance = named('lance');
const moved = new Set([hips, ...below(hips), lance, ...below(lance)]);
const ibm = skin.getInverseBindMatrices();
const bindOf = (n) => new Matrix4().fromArray(ibm.getElement(joints.indexOf(n), [])).invert();
const nodeWorld = (n) => new Matrix4().fromArray(n.getWorldMatrix());
// the mesh's frame to the armature's (a similarity), from the hips at rest
const B = nodeWorld(hips).multiply(new Matrix4().fromArray(ibm.getElement(joints.indexOf(hips), [])));

// --- seat
const d = new Vector3(0, -DROP, 0);
const prim = root.listMeshes().find((m) => m.getName() === 'geometry_0').listPrimitives()[0];
const pos = prim.getAttribute('POSITION');
const J = prim.getAttribute('JOINTS_0');
const W = prim.getAttribute('WEIGHTS_0');
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  const k = j.reduce((s, jj, q) => s + (moved.has(joints[jj]) ? w[q] : 0), 0);
  if (k) pos.setElement(i, new Vector3().fromArray(pos.getElement(i, [])).addScaledVector(d, k).toArray());
}
joints.forEach((n, i) => {
  if (moved.has(n)) ibm.setElement(i, new Matrix4().fromArray(ibm.getElement(i, [])).multiply(new Matrix4().makeTranslation(-d.x, -d.y, -d.z)).toArray());
});
// in the spine's frame (hips and lance both hang from it)
const spine = hips.getParentNode();
const Bl = new Matrix4().copy(B).setPosition(0, 0, 0);
const dNode = d.clone().applyMatrix4(Bl); // armature frame, scaled
const spineInv = nodeWorld(spine).setPosition(0, 0, 0).invert();
const dLocal = dNode.clone().applyMatrix4(spineInv);
for (const n of [hips, lance]) n.setTranslation(new Vector3().fromArray(n.getTranslation()).add(dLocal).toArray());
const shifted = new Set();
for (const a of root.listAnimations())
  for (const c of a.listChannels()) {
    const n = c.getTargetNode();
    const out = c.getSampler().getOutput();
    if (c.getTargetPath() !== 'translation' || (n !== hips && n !== lance) || shifted.has(out)) continue;
    shifted.add(out);
    for (let i = 0; i < out.getCount(); i++) out.setElement(i, new Vector3().fromArray(out.getElement(i, [])).add(dLocal).toArray());
  }

// --- left arm: a three.js copy of the armature at rest, solved by coordinate descent
const obj = new Map();
const build = (n, parent) => {
  const o = new Object3D();
  o.position.fromArray(n.getTranslation());
  o.quaternion.fromArray(n.getRotation());
  o.scale.fromArray(n.getScale());
  parent?.add(o);
  obj.set(n, o);
  n.listChildren().forEach((c) => build(c, o));
  return o;
};
const top = root.listScenes()[0].listChildren()[0];
const scene = build(top);
const arm = obj.get(named('rider_LeftArm'));
const fore = obj.get(named('rider_LeftForeArm'));
const hand = obj.get(named('rider_LeftHand'));
const hipsBind = new Vector3().setFromMatrixPosition(bindOf(hips)); // already lowered
const target = hipsBind.clone().add(HAND).applyMatrix4(B);
const handAt = () => (scene.updateMatrixWorld(true), new Vector3().setFromMatrixPosition(hand.matrixWorld));
const rest = [arm.quaternion.clone(), fore.quaternion.clone()];
const cost = () => handAt().distanceToSquared(target) + 0.0004 * (arm.quaternion.angleTo(rest[0]) ** 2 + fore.quaternion.angleTo(rest[1]) ** 2) * target.length() ** 2;
const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
for (let step = 0.3; step > 1e-4; step *= 0.7)
  for (let it = 0; it < 40; it++) {
    let better = false;
    for (const o of [arm, fore])
      for (const ax of axes)
        for (const s of [step, -step]) {
          const q0 = o.quaternion.clone();
          const c0 = cost();
          o.quaternion.multiply(new Quaternion().setFromAxisAngle(ax, s));
          if (cost() < c0) better = true;
          else o.quaternion.copy(q0);
        }
    if (!better) break;
  }
const miss = handAt().distanceTo(target) / new Vector3(1, 0, 0).applyMatrix4(Bl).length();
console.log('hand misses its place by', miss.toFixed(4), '(mesh units)');
named('rider_LeftArm').setRotation(arm.quaternion.toArray());
named('rider_LeftForeArm').setRotation(fore.quaternion.toArray());
for (const a of root.listAnimations()) {
  if (a.getName() === 'die') continue;
  for (const c of a.listChannels()) {
    const o = obj.get(c.getTargetNode());
    if (c.getTargetPath() !== 'rotation' || (o !== arm && o !== fore)) continue;
    const n = c.getSampler().getInput().getCount();
    const q = o.quaternion.toArray();
    // its own output: a sampler may be shared with the fall
    c.getSampler().setOutput(doc.createAccessor().setType('VEC4').setArray(new Float32Array(Array.from({ length: n }, () => q).flat())).setBuffer(root.listBuffers()[0]));
  }
}

// --- reins: from the hand over the neck to the bit, laid against the raptor as it stands idle, in the mesh's
// frame
// the raptor as it stands idle (its neck raised since it was bound): the first key of every joint's idle
const idle = root.listAnimations().find((a) => a.getName() === 'idle');
for (const c of idle.listChannels()) {
  const o = obj.get(c.getTargetNode());
  const v = c.getSampler().getOutput().getElement(0, []);
  if (c.getTargetPath() === 'rotation') o.quaternion.fromArray(v);
  else if (c.getTargetPath() === 'translation') o.position.fromArray(v);
  else o.scale.fromArray(v);
}
scene.updateMatrixWorld(true);
const Binv = B.clone().invert();
const skinOf = (j) => obj.get(joints[j]).matrixWorld.clone().multiply(new Matrix4().fromArray(ibm.getElement(j, [])));
const skins = joints.map((_, j) => skinOf(j));
const blend = (js, ws) => new Matrix4().fromArray(skins[0].elements.map((_, e) => js.reduce((sum, j, q) => sum + skins[j].elements[e] * ws[q], 0)));
const atRest = (js, ws) => Binv.clone().multiply(blend(js, ws)); // bound → at rest, the mesh's frame
const jHand = joints.indexOf(named('rider_LeftHand'));
const jNeck = joints.indexOf(named('neck'));
const handRest = handAt().applyMatrix4(Binv);
const raptor = [];
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  if (moved.has(joints[j[w.indexOf(Math.max(...w))]])) continue;
  raptor.push(new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(atRest(j, w)));
}
// the body's own skin about a point (bound), from its nearest vertices: joint → weight
const body = [];
for (let i = 0; i < pos.getCount(); i++) {
  const j = J.getElement(i, []);
  const w = W.getElement(i, []);
  if (!moved.has(joints[j[w.indexOf(Math.max(...w))]])) body.push({ p: new Vector3().fromArray(pos.getElement(i, [])), j, w });
}
const skinNear = (p, k = 6) => {
  const near = body.map((b) => [b.p.distanceToSquared(p), b]).sort((a, b) => a[0] - b[0]).slice(0, k);
  const m = new Map();
  for (const [, b] of near) b.j.forEach((jj, q) => b.w[q] && m.set(jj, (m.get(jj) ?? 0) + b.w[q] / k));
  return m;
};
const top4 = (m) => {
  const e = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const t = e.reduce((s, x) => s + x[1], 0);
  while (e.length < 4) e.push([0, 0]);
  return [e.map((x) => x[0]), e.map((x) => x[1] / t)];
};
const mix = (a, wa, b, wb) => {
  const m = new Map();
  for (const [x, w] of [...[...a].map(([j, v]) => [j, v * wa]), ...[...b].map(([j, v]) => [j, v * wb])]) m.set(x, (m.get(x) ?? 0) + w);
  return top4(m);
};
const mouths = MOUTH.map((v) => skinNear(v, 4));
const bits = MOUTH.map((v, i) => v.clone().applyMatrix4(atRest(...top4(mouths[i]))));
const skinAt = (js, ws) => blend(js, ws).invert().multiply(B); // at rest → bound
const verts = [];
const tris = [];
const N = 28;
bits.forEach((bit, b) => {
  // its way, each point just clear of the raptor's side (the bit's side): from the hand along the neck half-way, under
  // the helmet's back edge behind the jaw, to the mouth's corner, outside the head all the way (not hidden in it)
  const sgn = Math.sign(bit.x - SADDLE.x0);
  const clear = (p, gap) => {
    let side = -Infinity;
    for (const v of raptor) if (Math.abs(v.z - p.z) < 0.02 && Math.abs(v.y - p.y) < 0.02) side = Math.max(side, sgn * v.x);
    return new Vector3(sgn * (side + gap), p.y, p.z);
  };
  const mid = handRest.clone().lerp(bit, 0.5);
  const ways = [handRest, clear(mid, 2 * REIN), clear(JAW.clone().setX(0), 2 * REIN), clear(bit, REIN)];
  // a Catmull-Rom curve through them
  const at = (u) => {
    const s = Math.min(ways.length - 1.0001, u * (ways.length - 1));
    const i = Math.floor(s);
    const f = s - i;
    const [p0, p1, p2, p3] = [ways[Math.max(0, i - 1)], ways[i], ways[i + 1], ways[Math.min(ways.length - 1, i + 2)]];
    return p1.clone().multiplyScalar(2).add(p2.clone().sub(p0).multiplyScalar(f)).add(p0.clone().multiplyScalar(2).sub(p1.clone().multiplyScalar(5)).add(p2.clone().multiplyScalar(4)).sub(p3).multiplyScalar(f * f)).add(p1.clone().multiplyScalar(3).sub(p0).sub(p2.clone().multiplyScalar(3)).add(p3).multiplyScalar(f * f * f)).multiplyScalar(0.5);
  };
  const path = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const p = at(t);
    path.push(p);
  }
  const base = verts.length;
  path.forEach((p, k) => {
    const t = k / N;
    const dir = path[Math.min(N, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize();
    const u = new Vector3(0, 1, 0).cross(dir).normalize();
    const v = dir.clone().cross(u);
    // held by the hand at its very end only, then lying on the neck, the head's at the bit
    const a = t < 0.6 ? Math.min(1, t / 0.12) : (t - 0.6) / 0.4;
    const [js, ws] = t < 0.6 ? mix(new Map([[jHand, 1]]), 1 - a, new Map([[jNeck, 1]]), a) : mix(new Map([[jNeck, 1]]), 1 - a, mouths[b], a);
    // bound so that it shows there idle: the hand is not where it was bound (the arm laid forward)
    const M = skinAt(js, ws);
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2;
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      verts.push({ POSITION: p.clone().addScaledVector(n, REIN).applyMatrix4(M).toArray(), NORMAL: n.clone().transformDirection(M).toArray(), TEXCOORD_0: LEATHER, JOINTS_0: js, WEIGHTS_0: ws });
    }
  });
  for (let k = 0; k < N; k++)
    for (let q = 0; q < 4; q++) {
      const a = base + k * 4 + q;
      const b = base + k * 4 + ((q + 1) % 4);
      tris.push(a, b, a + 4, b, b + 4, a + 4);
    }
});
const nReins = verts.length;

// --- saddle: a shell round the body's axis (bound frame), z along it, θ from the top (0) down either flank
const NZ = 24;
const NT = 40;
// its lower corners rounded: it hangs less far down at both ends
const reach = (i) => SADDLE.side * (1 - 0.3 * ((2 * i) / NZ - 1) ** 4);
const rays = Array.from({ length: NZ + 1 }, (_, i) => Array.from({ length: NT + 1 }, (_, k) => [SADDLE.z0 + ((SADDLE.z1 - SADDLE.z0) * i) / NZ, reach(i) * ((2 * k) / NT - 1)]));
// the body's outermost reach along each ray, max-filtered and smoothed so no flap or shard pokes through
let R = rays.map((row) => row.map(([z, th]) => {
  let r = 0;
  for (const { p } of body) {
    if (Math.abs(p.z - z) > 0.025) continue;
    const dx = p.x - SADDLE.x0;
    const dy = p.y - SADDLE.y0;
    if (Math.abs(Math.atan2(dx, dy) - th) < 0.12) r = Math.max(r, Math.hypot(dx, dy));
  }
  return r;
}));
const around = (G, f) => G.map((row, i) => row.map((_, k) => f([-1, 0, 1].flatMap((di) => [-1, 0, 1].map((dk) => G[Math.min(NZ, Math.max(0, i + di))][Math.min(NT, Math.max(0, k + dk))])))));
// rays that met nothing (the old hole) take their neighbours' reach
for (let left = true; left; ) {
  left = false;
  R = around(R, (v) => (v[4] ? v[4] : v.some((x) => x) ? v.filter((x) => x).reduce((s, x) => s + x, 0) / v.filter((x) => x).length : ((left = true), 0)));
}
R = around(R, (v) => Math.max(...v));
for (let n = 0; n < 2; n++) R = around(R, (v) => v.reduce((s, x) => s + x, 0) / v.length);
const at = (i, k) => {
  const [z, th] = rays[i][k];
  const r = R[i][k] + SADDLE.clear;
  return new Vector3(SADDLE.x0 + r * Math.sin(th), SADDLE.y0 + r * Math.cos(th), z);
};
const P = rays.map((row, i) => row.map((_, k) => at(i, k)));
const Nrm = rays.map((row, i) => row.map((_, k) => {
  const dz = P[Math.min(NZ, i + 1)][k].clone().sub(P[Math.max(0, i - 1)][k]);
  const dt = P[i][Math.min(NT, k + 1)].clone().sub(P[i][Math.max(0, k - 1)]);
  return dz.cross(dt).normalize(); // outward
}));
const Sk = P.map((row) => row.map((p) => top4(skinNear(p))));
const band = (th, i) => (Math.abs(th) < 0.42 ? CLOTH.seat : Math.abs(th) < 0.5 || Math.abs(th) > reach(i + 0.5) - 0.1 || i === 0 || i === NZ - 1 ? CLOTH.gold : CLOTH.blue);
for (let i = 0; i < NZ; i++)
  for (let k = 0; k < NT; k++) {
    // a cell's own four corners: one flat texel per cell, no texel blended across the atlas
    const uv = band((rays[i][k][1] + rays[i + 1][k + 1][1]) / 2, i);
    const base = verts.length;
    for (const [a, c] of [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]])
      verts.push({ POSITION: P[a][c].toArray(), NORMAL: Nrm[a][c].toArray(), TEXCOORD_0: uv, JOINTS_0: Sk[a][c][0], WEIGHTS_0: Sk[a][c][1] });
    tris.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
console.log('saddle', verts.length - nReins, 'vertices');
const n0 = pos.getCount();
for (const k of prim.listSemantics()) {
  const a = prim.getAttribute(k);
  const arr = a.getArray();
  const g = new arr.constructor((n0 + verts.length) * a.getElementSize());
  g.set(arr);
  a.setArray(g);
  verts.forEach((r, j) => a.setElement(n0 + j, r[k]));
}
const old = prim.getIndices().getArray();
const idx = new Uint16Array(old.length + tris.length);
idx.set(old);
idx.set(tris.map((i) => i + n0), old.length);
prim.getIndices().setArray(idx);
console.log('reins', verts.length, 'vertices', tris.length / 3, 'triangles');
await io.write(dst, doc);
console.log('written', dst);
