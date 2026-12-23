/*
 * The Belluaire's right fist closed on its lance, and its head held up (point 404, the user 23/12: « le belluaire doit
 * avoir la tête relevée lorsqu'il regarde devant. La lance lui traverse la main. Il doit la tenir dans sa main, poing
 * fermé »).
 * - Fist: the right hand was an open mitten of two or three flaps on one bone, the shaft running through its palm. It
 *   is cut off at the cuff and modelled anew closed round the shaft: the palm behind it, four fingers wrapped round it,
 *   the thumb over them, and a wrist into the cuff. It is bound to rider_RightFingers alone, whose origin is now
 *   the middle of the grip and whose z is the shaft's way (y the knuckles'): wherever that bone sits on the shaft, along it, the shaft
 *   goes through the channel and nowhere else.
 * - Arm: in every clip the fist is laid on the shaft, a forearm's height up it when it stands upright (RISE), the elbow
 *   bent under the shoulder, so that the forearm comes to the shaft nearly square instead of along it. The lance's own
 *   tracks, the left arm and the reins are untouched; its skin alone is centred on its bone's axis.
 * - Head: neck and head share the turn that brings its face level again (PITCH up), no further than a neck goes (NECK).
 * Run once, last. Usage: node tools/meshy/belluaire-fist.mjs in.glb out.glb
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { CatmullRomCurve3, Matrix4, Object3D, Quaternion, Vector3 } from 'three';

const HAND_AXIS = new Vector3(-0.06, 1, -0.03).normalize(); // the hand bone's way to the knuckles (units.ts, same)
const ACROSS = new Vector3(0.68, 0, 0.73).addScaledVector(HAND_AXIS, -new Vector3(0.68, 0, 0.73).dot(HAND_AXIS)).normalize(); // the shaft's (units.ts FIST_ACROSS)
const REACH = 0.013; // from the wrist to the middle of the grip
const RISE = 0.049; // how far up an upright lance the fist goes
const ARM = 0.088; // the shoulder to the grip, at most (the arm's own 0.092, the fist beyond)
const WRIST = 0.6; // how far the wrist bends (units.ts, same)
const NECK = 0.95, NECK_SHARE = 0.4, PITCH = 0.09; // the most neck and head turn together, the neck's part, the face's lift (rad)
const MM = 0.001;
const SHAFT = 4.3; // the shaft's radius, its corners in (mm, as all below)
const GLOVE = { palm: [0.523, 0.944], finger: [0.545, 0.937], plate: [0.503, 0.993], crease: [0.549, 0.94] }; // flat leather texels

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst] = process.argv.slice(2);
const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const named = (n) => root.listNodes().find((o) => o.getName() === n);
const at = (n) => joints.indexOf(named(n));
const [FORE, HAND, FINGERS, LANCE] = ['rider_RightForeArm', 'rider_RightHand', 'rider_RightFingers', 'lance'].map(at);
const ibm = skin.getInverseBindMatrices();
const bind = (i) => new Matrix4().fromArray(ibm.getElement(i, [])).invert();

// --- the fingers' bone at the middle of the grip, y to the knuckles, z along the shaft
const F = new Matrix4().makeBasis(HAND_AXIS.clone().cross(ACROSS), HAND_AXIS, ACROSS).setPosition(HAND_AXIS.clone().multiplyScalar(REACH));
const fistBind = bind(HAND).multiply(F);
const fq = new Quaternion().setFromRotationMatrix(F);
const fp = new Vector3().setFromMatrixPosition(F);
named('rider_RightFingers').setTranslation(fp.toArray()).setRotation(fq.toArray());
ibm.setElement(FINGERS, fistBind.clone().invert().toArray());

// --- the mesh: the lance centred on its bone, the old hand off, the fist on
const mesh = root.listMeshes().find((m) => m.getName() === 'geometry_0');
const prim = mesh.listPrimitives()[0];
const [pos, nor, uv, J, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((s) => prim.getAttribute(s));
const share = (i, ks) => J.getElement(i, []).reduce((s, j, q) => s + (ks.includes(j) ? W.getElement(i, [])[q] : 0), 0);
const lb = bind(LANCE), lbInv = lb.clone().invert();
const inLance = (i) => new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(lbInv);
const onLance = [...Array(pos.getCount()).keys()].filter((i) => J.getElement(i, [])[0] === LANCE && share(i, [LANCE]) > 0.9);
const butt = onLance.map(inLance).filter((v) => v.y < -0.1); // the shaft's lower end
const mid = (k) => (Math.min(...butt.map((v) => v[k])) + Math.max(...butt.map((v) => v[k]))) / 2;
const off = new Vector3(mid('x'), 0, mid('z'));
for (const i of onLance) pos.setElement(i, inLance(i).sub(off).applyMatrix4(lb).toArray());
const halo = named('lance_halo');
halo.setTranslation([0, halo.getTranslation()[1], 0]); // on the axis: units.ts aims the shaft by it

const out = { p: [], n: [], t: [], j: [], w: [], tri: [] };
const tris = prim.getIndices().getArray();
for (let k = 0; k < tris.length; k += 3) if (![0, 1, 2].some((q) => share(tris[k + q], [HAND, FINGERS]) > 0.3)) out.tri.push(tris[k], tris[k + 1], tris[k + 2]);
for (let i = 0; i < pos.getCount(); i++) {
  out.p.push(...pos.getElement(i, []));
  out.n.push(...nor.getElement(i, []));
  out.t.push(...uv.getElement(i, []));
  out.j.push(...J.getElement(i, []));
  out.w.push(...W.getElement(i, []));
}
const nb = new Matrix4().extractRotation(fistBind);
const vertex = (p, n, tex, [fore, wrist] = [0, 0]) => {
  out.p.push(...p.clone().multiplyScalar(MM).applyMatrix4(fistBind).toArray());
  out.n.push(...n.clone().transformDirection(nb).toArray());
  out.t.push(...tex);
  out.j.push(FINGERS, HAND, FORE, 0);
  out.w.push(1 - wrist - fore, wrist, fore, 0);
  return out.p.length / 3 - 1;
};
/** A tube through `pts` (mm, in the fist's frame), its half-sizes along `flat` and across by `size(t)`, its ends
 * rounded; its leather by `tex(t, a)` face by face, `wrist(t)` how much of it stays with the forearm's bone and the hand's. */
const tube = (pts, flat, size, tex, { rows = 5, sides = 8, wrist = () => [0, 0] } = {}) => {
  const curve = new CatmullRomCurve3(pts);
  const ring = (t) => {
    const c = curve.getPoint(t), d = curve.getTangent(t);
    const a = flat.clone().addScaledVector(d, -flat.dot(d)).normalize(), b = d.clone().cross(a);
    const [ra, rb] = size(t);
    return [...Array(sides).keys()].map((s) => {
      const [x, y] = [Math.cos((s / sides) * 2 * Math.PI), Math.sin((s / sides) * 2 * Math.PI)];
      return { p: c.clone().addScaledVector(a, x * ra).addScaledVector(b, y * rb), n: a.clone().multiplyScalar(x / ra).addScaledVector(b, y / rb).normalize(), s };
    });
  };
  const len = curve.getLength(), cap = 2;
  // the end caps: rings closing on the tip in a quarter of a circle
  const rows0 = [];
  for (let k = 0; k <= cap; k++) rows0.push([0, k / cap]);
  for (let k = 1; k < rows; k++) rows0.push([k / rows, 1]);
  for (let k = cap; k >= 0; k--) rows0.push([1, k / cap]);
  const rings = rows0.map(([t, c]) => {
    const r = ring(t), o = curve.getPoint(t), d = curve.getTangent(t).multiplyScalar(t ? 1 : -1);
    const shrink = Math.sin((c * Math.PI) / 2), push = Math.cos((c * Math.PI) / 2) * Math.min(...size(t));
    return r.map((v) => ({ t, s: v.s, p: o.clone().add(v.p.clone().sub(o).multiplyScalar(c === 1 ? 1 : shrink)).addScaledVector(d, c === 1 ? 0 : push), n: c === 1 ? v.n : v.n.clone().multiplyScalar(shrink).addScaledVector(d, 1 - shrink + 1e-3).normalize() }));
  });
  for (let i = 0; i + 1 < rings.length; i++)
    for (let s = 0; s < sides; s++) {
      const q = [rings[i][s], rings[i][(s + 1) % sides], rings[i + 1][(s + 1) % sides], rings[i + 1][s]];
      const m = tex((q[0].t + q[2].t) / 2, (s + 0.5) / sides);
      const [a, b, c, d] = q.map((v) => vertex(v.p, v.n, m, wrist(v.t)));
      out.tri.push(a, b, c, a, c, d);
    }
  return len;
};
// In the fist's frame: x the back of the hand (-x the palm's front, where the fingers close), y to the knuckles, z the thumb's side.
const Z = new Vector3(0, 0, 1);
const round = (deg, r, z) => new Vector3(Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r, z);
const V = (x, y, z) => new Vector3(x, y, z);
// the back of the hand, from the wrist to the knuckles, behind the shaft
tube([V(5.5, -12, 0), V(7.6, -5, 0), V(7.4, 2, 0), V(5.6, 6.6, 0)], Z, (t) => [8.2 + 2.2 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5), 3.2], (t, a) => (t > 0.25 && t < 0.8 && a > 0.5 ? GLOVE.plate : GLOVE.palm), { sides: 10 });
// the heel of the palm, closing it under the shaft
tube([V(4, -10.5, -5), V(0, -8.4, -1), V(-2, -8, 4)], Z, () => [4.6, 3], () => GLOVE.palm, { rows: 3, sides: 6 });
// the wrist: its root stays in the cuff with the forearm, the hand's bone in between, so that it bends as one
tube([V(0, -24, 0), V(0.6, -15, 0), V(4.4, -7.5, 0)], Z, (t) => [6.4 + 1.2 * t, 5.6 - 0.8 * t], () => GLOVE.palm, { rows: 7, sides: 8, wrist: (t) => (t < 0.45 ? [1, 0] : t < 0.75 ? [(0.75 - t) / 0.3, (t - 0.45) / 0.3] : [0, 4 * (1 - t)]) });
// the four fingers: off the knuckles, over the shaft's far side, their tips back into the palm
[[7.6, 2.75], [2.5, 2.9], [-2.6, 2.75], [-7.4, 2.45]].forEach(([z, r], k) => {
  const R = SHAFT + r * 0.92;
  const pts = [32, 62, 95, 130, 165, 200, 228 - 4 * k].map((d, i) => round(d, R + (i === 0 ? 0.9 : i === 1 ? 1 : 0), z));
  const joint = (t) => [3.5 / 9, 6.5 / 9].some((x) => Math.abs(t - x) < 0.02);
  tube(pts, Z, (t) => [r * (1 - 0.1 * t) * (joint(t) ? 0.93 : 1), r * (1 - 0.12 * t)], (t) => (joint(t) ? GLOVE.crease : t < 0.3 ? GLOVE.plate : GLOVE.finger), { rows: 9, sides: 6 });
});
// the thumb: off the wrist's thumb side, round in front, laid over the first two fingers
tube([V(5, -9, 6.5), V(-1, -9.4, 8.6), V(-7.4, -7.2, 8.2), V(-11, -2.2, 6.8), V(-11.4, 2.6, 4.8), V(-9.4, 6.6, 2.8)], Z, (t) => [3.5 - 0.7 * t, 3.3 - 0.8 * t], (t) => (Math.abs(t - 5.5 / 8) < 0.02 ? GLOVE.crease : GLOVE.finger), { rows: 8, sides: 6 });

// unused vertices (the old hand's) out, then the attributes rewritten
const used = new Map();
const tri = out.tri.map((i) => used.get(i) ?? (used.set(i, used.size), used.size - 1));
const keep = [...used.keys()];
const put = (attr, from, size, make) => attr.setArray(make(keep.length * size)) && keep.forEach((i, k) => attr.setElement(k, from.slice(i * size, i * size + size)));
put(pos, out.p, 3, (n) => new (pos.getArray().constructor)(n));
put(nor, out.n, 3, (n) => new (nor.getArray().constructor)(n));
put(uv, out.t, 2, (n) => new (uv.getArray().constructor)(n));
put(J, out.j, 4, (n) => new (J.getArray().constructor)(n));
put(W, out.w, 4, (n) => new (W.getArray().constructor)(n));
prim.getIndices().setArray(new Uint16Array(tri));

// --- the clips: the scene as three has it, posed at each key
const objs = new Map();
const make = (n) => {
  const o = new Object3D();
  o.name = n.getName();
  o.position.fromArray(n.getTranslation());
  o.quaternion.fromArray(n.getRotation());
  o.scale.fromArray(n.getScale());
  objs.set(n, o);
  n.listChildren().forEach((c) => o.add(make(c)));
  return o;
};
const top = new Object3D();
root.listScenes()[0].listChildren().forEach((c) => top.add(make(c)));
const get = (n) => top.getObjectByName(n);
const where = (o) => o.getWorldPosition(new Vector3());
const turn = (o, rot) => {
  const p = o.parent.getWorldQuaternion(new Quaternion());
  o.quaternion.premultiply(p.clone().invert().multiply(rot).multiply(p));
  top.updateMatrixWorld(true);
};
const between = (a, b) => new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
const basis = (y, z) => new Matrix4().makeBasis(y.clone().cross(z), y, z);
const Y = V(0, 1, 0);
const [arm, fore, hand, fist, lance, chest, neck, head, front, crown, left] = ['RightArm', 'RightForeArm', 'RightHand', 'RightFingers', '', 'Spine', 'neck', 'Head', 'headfront', 'head_end', 'LeftArm'].map((n) => (n ? get(`rider_${n}`) : get('lance')));

const raise = (w) => {
  const f = where(front).sub(where(head)).normalize();
  const u = where(crown).sub(where(head));
  u.addScaledVector(f, -u.dot(f)).normalize();
  const flat = V(f.x, 0, f.z).normalize();
  const to = flat.clone().multiplyScalar(Math.cos(PITCH)).addScaledVector(Y, Math.sin(PITCH));
  const up = Y.clone().addScaledVector(to, -Y.dot(to)).normalize();
  const q = new Quaternion().setFromRotationMatrix(basis(up, to).multiply(basis(u, f).transpose()));
  const a = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
  const all = new Quaternion().slerp(q, (w * Math.min(NECK, a)) / Math.max(a, 1e-6));
  turn(neck, new Quaternion().slerp(all, NECK_SHARE));
  turn(head, new Quaternion().slerp(all, 1 - NECK_SHARE));
};
const grasp = () => {
  const s = V(0, 1, 0).applyQuaternion(lance.getWorldQuaternion(new Quaternion()));
  const S = where(arm), up = where(neck).sub(where(chest)).normalize();
  const out3 = S.clone().sub(where(left)).normalize();
  const ahead = out3.clone().cross(up).negate().normalize();
  if (ahead.z < 0) ahead.negate();
  const w = Math.max(0, up.dot(s)) ** 2; // upright beside him: 1; couched or let go: 0
  const G = where(lance).addScaledVector(s, RISE * w);
  // never beyond the arm: back down the shaft to where the elbow keeps a bend
  const away = G.clone().sub(S), b = away.dot(s), c0 = away.lengthSq() - ARM * ARM;
  if (c0 > 0) G.addScaledVector(s, b * b > c0 ? -b + Math.sign(b) * Math.sqrt(b * b - c0) : -b);
  const was = where(fore).sub(S);
  const down = up.clone().multiplyScalar(-0.8).addScaledVector(ahead, -0.6).addScaledVector(out3, 0.25);
  const pole = was.normalize().multiplyScalar(1 - w).addScaledVector(down, Math.max(0.6, w)); // a nearly straight arm has no side of its own
  const [l1, l2] = [S.distanceTo(where(fore)), where(fore).distanceTo(where(hand))];
  let target = G.clone().addScaledVector(ahead, -REACH);
  for (let i = 0; i < 24; i++) {
    const dir = target.clone().sub(S);
    const d = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
    dir.normalize();
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const E = S.clone().addScaledVector(dir, l1 * c).addScaledVector(side, l1 * Math.sqrt(Math.max(0, 1 - c * c)));
    turn(arm, between(where(fore).sub(S), E.sub(S)));
    turn(fore, between(where(hand).sub(where(fore)), target.clone().sub(where(fore))));
    const f = where(hand).sub(where(fore)).normalize();
    const square = f.clone().addScaledVector(s, -f.dot(s)).normalize();
    const bend = f.angleTo(square);
    const y = bend > WRIST ? f.clone().lerp(square, Math.sin(WRIST) / (Math.sin(WRIST) + Math.sin(bend - WRIST))).normalize() : square;
    const z = s.clone().addScaledVector(y, -s.dot(y)).normalize();
    const axis = (v, o) => v.clone().applyQuaternion(o.getWorldQuaternion(new Quaternion()));
    const plane = (v) => v.addScaledVector(f, -v.dot(f)).normalize();
    const [a, b] = [plane(axis(ACROSS, hand)), plane(z.clone())];
    turn(fore, new Quaternion().setFromAxisAngle(f, Math.atan2(a.clone().cross(b).dot(f), a.dot(b)) / 2));
    turn(hand, new Quaternion().setFromRotationMatrix(basis(y, z).multiply(basis(axis(HAND_AXIS, hand), axis(ACROSS, hand)).transpose())));
    fist.position.copy(fp);
    fist.quaternion.copy(fq);
    top.updateMatrixWorld(true);
    target = target.clone().addScaledVector(G.clone().sub(where(fist)), 0.6);
  }
  // the fist itself square on the shaft, whatever the wrist could not turn taken inside the cuff
  const fz = V(0, 0, 1).applyQuaternion(fist.getWorldQuaternion(new Quaternion()));
  turn(fist, between(fz, s));
  const off = where(fist).sub(where(lance)).addScaledVector(s, -where(fist).sub(where(lance)).dot(s)).length();
  return { square: where(hand).sub(where(fore)).angleTo(s) * 57.3, tilt: fz.angleTo(s) * 57.3, off: off / MM, elbow: 180 - where(fore).sub(S).angleTo(where(hand).sub(where(fore))) * 57.3 };
};
const ease = (x) => x * x * (3 - 2 * x);
for (const a of root.listAnimations()) {
  const chans = a.listChannels();
  const end = Math.max(...a.listSamplers().map((s) => s.getInput().getMax([])[0]));
  const n = Math.round(end * 24) + 1;
  const times = new Float32Array([...Array(n).keys()].map((i) => Math.min(end, (i * end) / (n - 1))));
  const moved = [arm, fore, hand, fist, neck, head];
  const rows = moved.map(() => []);
  const seen = [];
  for (const t of times) {
    for (const [node, o] of objs) {
      o.position.fromArray(node.getTranslation());
      o.quaternion.fromArray(node.getRotation());
      o.scale.fromArray(node.getScale());
    }
    for (const c of chans) {
      const s = c.getSampler(), T = s.getInput().getArray(), o = objs.get(c.getTargetNode());
      if (o === fist) continue;
      let i = 0;
      while (i < T.length - 2 && T[i + 1] <= t) i++;
      const k = Math.min(1, Math.max(0, (t - T[i]) / (T[i + 1] - T[i] || 1)));
      const [A, B] = [s.getOutput().getElement(i, []), s.getOutput().getElement(Math.min(i + 1, T.length - 1), [])];
      if (c.getTargetPath() === 'rotation') o.quaternion.fromArray(A).slerp(new Quaternion().fromArray(B), k);
      else (c.getTargetPath() === 'scale' ? o.scale : o.position).fromArray(A).lerp(V(...B), k);
    }
    top.updateMatrixWorld(true);
    raise(ease(Math.min(1, Math.max(0, where(neck).sub(where(chest)).normalize().y)))); // no more as he falls
    seen.push(grasp());
    moved.forEach((o, k) => {
      const q = o.quaternion.clone(), last = rows[k].slice(-4);
      if (last.length && q.x * last[0] + q.y * last[1] + q.z * last[2] + q.w * last[3] < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      rows[k].push(q.x, q.y, q.z, q.w);
    });
  }
  const buf = root.listBuffers()[0];
  const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buf);
  moved.forEach((o, k) => {
    const c = chans.find((x) => objs.get(x.getTargetNode()) === o && x.getTargetPath() === 'rotation');
    const s = doc.createAnimationSampler().setInterpolation('LINEAR').setInput(input).setOutput(doc.createAccessor().setType('VEC4').setArray(new Float32Array(rows[k])).setBuffer(buf));
    a.addSampler(s);
    c.setSampler(s);
  });
  const still = chans.find((x) => objs.get(x.getTargetNode()) === fist && x.getTargetPath() === 'translation');
  still.getSampler().setOutput(doc.createAccessor().setType('VEC3').setArray(new Float32Array([...Array(still.getSampler().getInput().getCount())].flatMap(() => fp.toArray()))).setBuffer(buf));
  a.listSamplers().filter((s) => !chans.some((c) => c.getSampler() === s)).forEach((s) => s.dispose());
  const span = (k) => `${Math.min(...seen.map((s) => s[k])).toFixed(1)} to ${Math.max(...seen.map((s) => s[k])).toFixed(1)}`;
  console.log(`${a.getName()}: forearm to shaft ${span('square')}°, elbow ${span('elbow')}°, fist past the wrist ${span('tilt')}°, off the shaft ${span('off')} mm`);
}
root.listAccessors().filter((x) => x.listParents().length < 2).forEach((x) => x.dispose());
await io.write(dst, doc);
