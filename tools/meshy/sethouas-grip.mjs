// Seth's right hand closed on his sceptre, its shaft lengthened over his fist for the was-head (the user 15/12: « Il faut
// rallonger un peu le manche au dessus du poing. Il faut modifier la position de la main, qui doit entourer le bâton et
// les doigts être refermés sur lui. En mode d'attaque, lorsque le bras est levé, la main doit aussi entourer le bâton. »).
// 1. His fingers curled in the body's bind pose (his rig has no finger bones): past the knuckles each finger's vertex
//    rolls round a rod across his palm, as far as it lies along the finger; the thumb (off the fingers' width) from
//    its own base and less far, closing over them.
// 2. The sceptre's shaft lengthened EXT (its mesh's units) above where the old one ended; the fork and the grip stay.
// 3. Every frame of every clip, his hand turned on its wrist so that its fist's hole lies along the staff, and the staff
//    slid through it. At rest and walking (as on board A) his elbow is bent, forearm forward, and the staff stands
//    upright in his fist, its fork on the ground; striking, the estoc's staff keeps its line (sethrigpack.py), only
//    moved to his fist and slid up through it (the fork farther out) as far as the ground lets it, SLIDE at most.
// 4. With sceptre.webp: its texture replaced (the old one, its hand-coloured texels baked off the body's atlas repainted
//    gold, else they stretch into dark streaks along the lengthened shaft).
// Usage: EXT=0.75 SLIDE=0.9 node tools/meshy/sethouas-grip.mjs public/models/seth-meshy.glb [sceptre.webp]
//   then: node tools/meshy/sethouas-head.mjs (TOP=2.30+EXT) for the head on its new top.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [target, tex] = process.argv.slice(2);
if (!target) throw new Error('usage: sethouas-grip.mjs <seth-meshy.glb> [sceptre.webp]');
const EXT = +(process.env.EXT ?? 0.75), SLIDE = +(process.env.SLIDE ?? 0.9);
// his forearm at rest and walking (glTF: +x his left, +y up, +z his front): forward and out to his right, his fist beside him
const FORE = new Vector3(...(process.env.FORE ?? '-0.6,-0.2,0.8').split(',').map(Number));
// the old sceptre, mesh-local (glTF frame): shaft (fork to top), fork's tip, the fist's place, the top's end
const U = new Vector3(0.123, 0.839, -0.529).normalize(), TIP = new Vector3(-0.09, -0.978, 0.608), GRIP = 2.061, TOP = 2.342;
const STRETCH = 2.2; // above this its vertices move up EXT: a plain stretch of shaft between the fist and the top
// his right hand in the body's mesh space (bind pose; from its vertices weighted to RightHand, PCA): the wrist, the
// fingers' way, the back of the hand (the palm is on -N), across the knuckles; the knuckles' line along D; the thumb's
// side of the fingers; the rod across his palm (its centre on N), the curl's middle radius
const WRIST = new Vector3(-0.59, 0.07, -0.01), D = new Vector3(-0.607, -0.777, 0.165).normalize();
const N = new Vector3(-0.766, 0.628, 0.136).normalize(), W = D.clone().cross(N).normalize();
const KNUCKLE = 0.115, THUMB = -0.038, THUMB_BASE = +(process.env.THUMB_BASE ?? 0.07), THUMB_CURL = +(process.env.THUMB_CURL ?? 0.6), ROD_N = -0.045, ROD_W = -0.005, RM = 0.037;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(target);
const root = doc.getRoot(), buf = root.listBuffers()[0];
const node = (n) => root.listNodes().find((x) => x.getName() === n);
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
// as floats (meshopt may have quantized them: getArray would give the stored integers)
const floats = (a) => { const n = a.getElementSize(), o = new Float32Array(a.getCount() * n); for (let i = 0; i < a.getCount(); i++) o.set(a.getElement(i, []), i * n); return o; };

// 1. the fingers
const body = node('char1'), skin = body.getSkin(), joints = skin.listJoints();
const bp = body.getMesh().listPrimitives()[0];
const hi = joints.findIndex((j) => j.getName() === 'RightHand');
const P = bp.getAttribute('POSITION'), NM = bp.getAttribute('NORMAL'), J = bp.getAttribute('JOINTS_0'), WT = bp.getAttribute('WEIGHTS_0');
const pos = floats(P), nor = floats(NM);
const C = WRIST.clone().addScaledVector(D, KNUCKLE).addScaledVector(N, ROD_N).addScaledVector(W, ROD_W); // the rod's centre
let curled = 0;
for (let i = 0; i < P.getCount(); i++) {
  const j = J.getElement(i, []), w = WT.getElement(i, []);
  const onHand = j.reduce((s, x, k) => s + (x === hi ? w[k] : 0), 0);
  if (onHand < 0.5) continue;
  const p = new Vector3(...P.getElement(i, [])).sub(WRIST);
  const t = p.dot(D), across = p.dot(W);
  const thumb = across < THUMB, k0 = thumb ? THUMB_BASE : KNUCKLE;
  if (t <= k0) continue;
  const th = ((t - k0) / RM) * (thumb ? THUMB_CURL : 1), r = p.dot(N) - ROD_N, c = Math.cos(th), s = Math.sin(th);
  const q = C.clone().addScaledVector(N, r * c).addScaledVector(D, r * s).addScaledVector(W, across - ROD_W);
  pos.set(q.toArray(), i * 3);
  const v = new Vector3(...NM.getElement(i, [])), vd = v.dot(D), vn = v.dot(N), vw = v.dot(W);
  const nv = D.clone().multiplyScalar(vd * c + vn * s).addScaledVector(N, vn * c - vd * s).addScaledVector(W, vw).normalize();
  nor.set(nv.toArray(), i * 3);
  curled++;
}
bp.setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor));
// the fist's hole, on the hand bone: its centre and its way
const ibm = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(hi, []));
const HOLE = C.clone().applyMatrix4(ibm), HOLE_AX = W.clone().transformDirection(ibm);

// 2. the shaft
const sp = node('sceptre'), spp = sp.getMesh().listPrimitives()[0], SP = spp.getAttribute('POSITION');
const sv = floats(SP);
let stretched = 0;
for (let i = 0; i < SP.getCount(); i++) {
  const v = new Vector3(...SP.getElement(i, []));
  if (v.clone().sub(TIP).dot(U) > STRETCH) { sv.set(v.addScaledVector(U, EXT).toArray(), i * 3); stretched++; }
}
spp.setAttribute('POSITION', acc('VEC3', sv));
if (tex) spp.getMaterial().getBaseColorTexture().setImage(readFileSync(tex)).setMimeType('image/webp');
const SV = Array.from({ length: SP.getCount() }, (_, i) => new Vector3(...sv.slice(i * 3, i * 3 + 3)));

// 3. the keys
const parentOf = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
const bone = node('Sceptre'), hand = node('RightHand'), fore = node('RightForeArm');
function clipOf(anim) {
  const ch = new Map();
  for (const c of anim.listChannels()) ch.set(c.getTargetNode().getName() + '/' + c.getTargetPath(), c);
  const n = ch.get('Sceptre/rotation').getSampler().getOutput().getCount();
  const over = new Map(); // node -> local rotation set by this script, this frame
  const local = (nd, i) => {
    const g = (p, d) => { const c = ch.get(nd.getName() + '/' + p); return c ? c.getSampler().getOutput().getElement(Math.min(i, c.getSampler().getOutput().getCount() - 1), []) : d; };
    const t = new Vector3(...g('translation', nd.getTranslation())), s = new Vector3(...g('scale', nd.getScale()));
    const r = over.get(nd) ?? new Quaternion(...g('rotation', nd.getRotation()));
    return new Matrix4().compose(t, r, s);
  };
  const world = (nd, i) => (parentOf.get(nd) ? world(parentOf.get(nd), i).multiply(local(nd, i)) : local(nd, i));
  // turn a node in the world about its own head so that its from (world) lies along to (world)
  const turn = (nd, i, from, to) => {
    const pw = world(parentOf.get(nd), i), mw = world(nd, i);
    const rw = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(mw));
    const q = new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
    const pr = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(pw));
    over.set(nd, pr.invert().multiply(q.multiply(rw)).normalize());
  };
  return { ch, n, over, local, world, turn };
}
const lowest = (M) => Math.min(...SV.map((v) => v.clone().applyMatrix4(M).y));
const GRIP_L = TIP.clone().addScaledVector(U, GRIP);
// the ground: the old fork's lowest at rest
const idleC = clipOf(root.listAnimations().find((a) => a.getName() === 'idle'));
const OLD = SV.map((v) => (v.clone().sub(TIP).dot(U) > STRETCH ? v.clone().addScaledVector(U, -EXT) : v));
const FLOOR = Math.min(...Array.from({ length: 10 }, (_, i) => Math.min(...OLD.map((v) => v.clone().applyMatrix4(idleC.world(sp, i)).y))));
const report = [];
for (const anim of root.listAnimations()) {
  const name = anim.getName(), K = clipOf(anim);
  const out = { hand: new Float32Array(K.n * 4), fore: new Float32Array(K.n * 4), bt: new Float32Array(K.n * 3), br: new Float32Array(K.n * 4) };
  let worst = Infinity;
  for (let i = 0; i < K.n; i++) {
    K.over.clear();
    const old = K.world(sp, i), scale = new Vector3().setFromMatrixScale(old).x;
    let axis, R;
    if (name === 'attack') {
      R = new Matrix4().extractRotation(old);
      axis = U.clone().transformDirection(old);
    } else {
      // elbow bent: the forearm forward, a little down and out to his right
      const e = new Vector3().setFromMatrixPosition(K.world(fore, i)), h = new Vector3().setFromMatrixPosition(K.world(hand, i));
      K.turn(fore, i, h.clone().sub(e), FORE);
      axis = new Vector3(0, 1, 0);
      // its roll: the old staff's own x square to the shaft towards his front
      const X = new Vector3(1, 0, 0).projectOnPlane(U).normalize(), Y = U.clone().cross(X);
      const fx = new Vector3(0, 0, 1).projectOnPlane(axis).normalize();
      R = new Matrix4().makeBasis(fx, axis, axis.clone().cross(fx)).multiply(new Matrix4().makeBasis(X, U, Y).transpose());
    }
    // the hand turned on its wrist: its hole along the staff, whichever way is nearer
    const hw = K.world(hand, i), a = HOLE_AX.clone().transformDirection(hw);
    K.turn(hand, i, a, a.dot(axis) >= 0 ? axis : axis.clone().negate());
    const hole = HOLE.clone().applyMatrix4(K.world(hand, i));
    // the staff through the hole: at rest its fork on the ground, striking slid up as far as the ground lets it
    const at = (g) => { const M = R.clone().scale(new Vector3(scale, scale, scale)); M.setPosition(hole.clone().sub(TIP.clone().addScaledVector(U, g).applyMatrix4(M))); return M; };
    let g;
    if (name === 'attack') {
      g = GRIP;
      for (let k = 0; k < 24; k++) { const m = GRIP + SLIDE * (k + 1) / 24; if (lowest(at(m)) >= FLOOR && m <= TOP + EXT - 0.12) g = m; else break; }
    } else {
      let lo = 0, hi2 = TOP + EXT - 0.12; // the grip on the shaft that sets the fork on the ground
      for (let k = 0; k < 30; k++) { const m = (lo + hi2) / 2; if (lowest(at(m)) >= FLOOR) lo = m; else hi2 = m; }
      g = lo;
    }
    worst = Math.min(worst, TOP + EXT - g);
    const Ms = at(g);
    const B = K.world(parentOf.get(bone), i).invert().multiply(Ms).multiply(K.local(sp, i).invert());
    const t = new Vector3(), q = new Quaternion(), s = new Vector3();
    B.decompose(t, q, s);
    out.bt.set(t.toArray(), i * 3); out.br.set(q.toArray(), i * 4);
    out.hand.set(K.over.get(hand).toArray(), i * 4);
    out.fore.set((K.over.get(fore) ?? new Quaternion(...K.ch.get('RightForeArm/rotation').getSampler().getOutput().getElement(i, []))).toArray(), i * 4);
  }
  K.ch.get('Sceptre/translation').getSampler().setOutput(acc('VEC3', out.bt));
  K.ch.get('Sceptre/rotation').getSampler().setOutput(acc('VEC4', out.br));
  K.ch.get('RightHand/rotation').getSampler().setOutput(acc('VEC4', out.hand));
  if (name !== 'attack') K.ch.get('RightForeArm/rotation').getSampler().setOutput(acc('VEC4', out.fore));
  report.push(`${name}: ${K.n} frames, shaft over the fist at least ${worst.toFixed(2)}`);
}
await io.write(target, doc);
console.log(`curled ${curled} vertices, stretched ${stretched}; ${report.join('; ')} -> ${target}`);
