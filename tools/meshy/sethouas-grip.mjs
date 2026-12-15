// Seth's right hand closed on his sceptre, its shaft lengthened over his fist for the was-head (the user 15/12: « Il faut
// rallonger un peu le manche au dessus du poing. Il faut modifier la position de la main, qui doit entourer le bâton et
// les doigts être refermés sur lui. En mode d'attaque, lorsque le bras est levé, la main doit aussi entourer le bâton. »).
// 1. His fingers curled in the body's bind pose (his rig has no finger bones): past the knuckles each finger's vertex
//    rolls round a rod across his palm, as far as it lies along the finger; the thumb rolls round it the other way,
//    by the wrist's side, its tip on the fingertips (a pinch).
// 2. The sceptre's shaft lengthened EXT (its mesh's units) above where the old one ended; the fork and the grip stay.
// 3. Every frame of every clip, his hand in line with his forearm and the staff square to it through his fist, slid
//    along. At rest and walking (as on board A) his elbow is bent, forearm forward, his palm to his body, and the staff
//    stands in his fist leaning a little forward, its fork on the ground; striking, the estoc's staff keeps its way less
//    FORE_OFF of its line along his forearm, moved to his fist and slid up through it as far as the ground lets it.
// 4. With sceptre.webp: its texture replaced (the old one, its hand-coloured texels baked off the body's atlas repainted
//    gold, else they stretch into dark streaks along the lengthened shaft).
// Usage: EXT=0.75 SLIDE=0.9 FORE_OFF=0.6 node tools/meshy/sethouas-grip.mjs public/models/seth-meshy.glb [sceptre.webp] [body.webp]
//   (body.webp: the body atlas, the light arc on the back of his right hand painted out; xcraft-revues/dieux/seth/3d-1512/accessoires)
//   then: node tools/meshy/sethouas-head.mjs (TOP=2.30+EXT) for the head on its new top.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [target, tex, bodyTex] = process.argv.slice(2);
if (!target) throw new Error('usage: sethouas-grip.mjs <seth-meshy.glb> [sceptre.webp] [body.webp]');
const EXT = +(process.env.EXT ?? 0.75), SLIDE = +(process.env.SLIDE ?? 0.9), FORE_OFF = +(process.env.FORE_OFF ?? 0.6);
// his forearm at rest and walking (glTF: +x his left, +y up, +z his front): forward and out to his right, his fist beside him
const FORE = new Vector3(...(process.env.FORE ?? '-0.6,-0.2,0.8').split(',').map(Number));
// the old sceptre, mesh-local (glTF frame): shaft (fork to top), fork's tip, the fist's place, the top's end
const U = new Vector3(0.123, 0.839, -0.529).normalize(), TIP = new Vector3(-0.09, -0.978, 0.608), GRIP = 2.061, TOP = 2.342;
// above this its vertices move up EXT: the shaft's long faces (none of its vertices lies between 0.65 and 1.85)
// stretched whole (cut higher, through the old fist's lumps, some stretched and some not: thin parallel slivers)
const STRETCH = 1.8;
// the lumps of the old fist baked on the sceptre round its grip (1.85 up, off the shaft's axis): dropped, the shaft
// bare where the hand now holds it
const LUMPS = 1.85, LUMP_R = 0.048, AXIS0 = [0.012, -0.006], AXIS_SLOPE = [-0.037 / 1.7, -0.006 / 1.7];
// his right hand in the body's mesh space (bind pose; from its vertices weighted to RightHand, PCA): the wrist, the
// fingers' way, the back of the hand (the palm is on -N), across the knuckles; the knuckles' line along D; the thumb's
// side of the fingers; the rod across his palm (its centre on N), the curl's middle radius
const WRIST = new Vector3(-0.59, 0.07, -0.01), D = new Vector3(-0.607, -0.777, 0.165).normalize();
const N = new Vector3(-0.766, 0.628, 0.136).normalize(), W = D.clone().cross(N).normalize();
const KNUCKLE = 0.115, THUMB = -0.053, ROD_N = -0.045, ROD_W = -0.005, RM = 0.037;
// the thumb: its way and its base (t along D, across W, up N), its length, its blend off the palm, the radius it wraps
// at (outside the fingertips) and where it ends across (over the index)
const env = (k, d) => (process.env[k] ?? d).split(',').map(Number);
const TH_AX = env('TH_AX', '1,-0.08'), TH_B = env('TH_B', '0.05,-0.07,-0.012');
const [TH_LEN, TH_BLEND, TH_R, TH_W] = env('TH', '0.13,0.05,0.046,-0.045');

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
// the thumb (the user 15/12: « Son pouce devrait être de l'autre côté du bâton et former une pince avec les autres
// doigts »): past its base it rolls round the rod the other way from the fingers, by the wrist's side to the far side,
// its tip on the fingertips, over the index; its width along the rod, its thickness outwards
const TA = new Vector3().addScaledVector(D, TH_AX[0]).addScaledVector(W, TH_AX[1]).normalize(), TL = W.clone().addScaledVector(TA, -W.dot(TA)).normalize();
const TB = WRIST.clone().addScaledVector(D, TH_B[0]).addScaledVector(W, TH_B[1]).addScaledVector(N, TH_B[2]);
const PHI0 = Math.atan2(TH_B[0] - KNUCKLE, TH_B[2] - ROD_N), R0 = Math.hypot(TH_B[0] - KNUCKLE, TH_B[2] - ROD_N);
function pinch(i, p) {
  const q0 = p.clone().add(WRIST).sub(TB), s = q0.dot(TA);
  if (s <= 0) return false;
  const l = q0.dot(TL), h = q0.dot(N), k = Math.min(1, s / TH_LEN), wt = Math.min(1, s / TH_BLEND), b = wt * wt * (3 - 2 * wt);
  const R = R0 + (TH_R - R0) * k, phi = PHI0 - s / R;
  const rad = N.clone().multiplyScalar(Math.cos(phi)).addScaledVector(D, Math.sin(phi));
  const tan = N.clone().multiplyScalar(Math.sin(phi)).addScaledVector(D, -Math.cos(phi));
  const w = TH_B[1] + (TH_W - TH_B[1]) * k;
  // its width mirrored along the rod: (along, across, up) is left-handed, (tan, W, rad) right-handed
  const m = C.clone().addScaledVector(W, w - ROD_W).addScaledVector(rad, R + h).addScaledVector(W, -l);
  const o = p.clone().add(WRIST);
  pos.set(o.lerp(m, b).toArray(), i * 3);
  const v = new Vector3(...NM.getElement(i, [])), nv = tan.multiplyScalar(v.dot(TA)).addScaledVector(W, -v.dot(TL)).addScaledVector(rad, v.dot(N));
  nor.set(v.lerp(nv, b).normalize().toArray(), i * 3);
  return true;
}
for (let i = 0; i < P.getCount(); i++) {
  const j = J.getElement(i, []), w = WT.getElement(i, []);
  const onHand = j.reduce((s, x, k) => s + (x === hi ? w[k] : 0), 0);
  if (onHand < 0.5) continue;
  const p = new Vector3(...P.getElement(i, [])).sub(WRIST);
  const t = p.dot(D), across = p.dot(W);
  if (across < THUMB) { if (pinch(i, p)) curled++; continue; }
  if (t <= KNUCKLE) continue;
  const th = (t - KNUCKLE) / RM, r = p.dot(N) - ROD_N, c = Math.cos(th), s = Math.sin(th);
  const q = C.clone().addScaledVector(N, r * c).addScaledVector(D, r * s).addScaledVector(W, across - ROD_W);
  pos.set(q.toArray(), i * 3);
  const v = new Vector3(...NM.getElement(i, [])), vd = v.dot(D), vn = v.dot(N), vw = v.dot(W);
  const nv = D.clone().multiplyScalar(vd * c + vn * s).addScaledVector(N, vn * c - vd * s).addScaledVector(W, vw).normalize();
  nor.set(nv.toArray(), i * 3);
  curled++;
}
bp.setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor));
if (bodyTex) bp.getMaterial().getBaseColorTexture().setImage(readFileSync(bodyTex)).setMimeType('image/webp');
// the fist's hole, on the hand bone: its centre and its way
const ibm = new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(hi, []));
const HOLE = C.clone().applyMatrix4(ibm);

// 2. the shaft
const sp = node('sceptre'), spp = sp.getMesh().listPrimitives()[0], SP = spp.getAttribute('POSITION');
const sv = floats(SP);
let stretched = 0;
{
  const X = new Vector3(1, 0, 0).projectOnPlane(U).normalize(), Y = U.clone().cross(X);
  const lump = (i) => {
    const p = new Vector3(...SP.getElement(i, [])).sub(TIP), t = p.dot(U);
    return t > LUMPS && Math.hypot(p.dot(X) - AXIS0[0] - AXIS_SLOPE[0] * (t - 0.6), p.dot(Y) - AXIS0[1] - AXIS_SLOPE[1] * (t - 0.6)) > LUMP_R;
  };
  const above = (i) => new Vector3(...SP.getElement(i, [])).sub(TIP).dot(U) > LUMPS;
  const SI = spp.getIndices(), keep = [];
  for (let k = 0; k < SI.getCount(); k += 3) {
    const t = [0, 1, 2].map((q) => SI.getScalar(k + q));
    if (!(t.every(above) && t.some(lump))) keep.push(...t);
  }
  console.log(`dropped ${(SI.getCount() - keep.length) / 3} lump faces`);
  spp.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(buf));
}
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
  const frames = [];
  for (let i = 0; i < K.n; i++) {
    K.over.clear();
    const old = K.world(sp, i), scale = new Vector3().setFromMatrixScale(old).x;
    // (the user 15/12: « Il faut que le bâton soit dans un axe légèrement plus proche de l'horizontal, afin qu'il ne
    // soit pas dans le même angle que l'avant bras et que les doigts de la main puissent s'enrouler autour. » « La main
    // doit faire le tour par l'autre côté de la lance, paume vers le corps. ») His hand in line with his forearm, the
    // staff square to them through his fist.
    let axis, R, Dt, Wt;
    const fw = () => new Vector3().setFromMatrixPosition(K.world(hand, i)).sub(new Vector3().setFromMatrixPosition(K.world(fore, i))).normalize();
    if (name === 'attack') {
      // the estoc's staff, its line along his forearm taken off (FORE_OFF of it), the rest of its way kept
      const s0 = U.clone().transformDirection(old), f = fw();
      axis = s0.clone().addScaledVector(f, -FORE_OFF * s0.dot(f)).normalize();
      R = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(s0, axis)).multiply(new Matrix4().extractRotation(old));
      Dt = f.addScaledVector(axis, -f.dot(axis)).normalize();
      // the thumb's side of his fist towards whichever end it already nearer faces
      const cur = W.clone().transformDirection(ibm).transformDirection(K.world(hand, i));
      Wt = cur.dot(axis) >= 0 ? axis.clone() : axis.clone().negate();
    } else {
      // elbow bent: the forearm forward, a little down and out to his right
      const e = new Vector3().setFromMatrixPosition(K.world(fore, i)), h = new Vector3().setFromMatrixPosition(K.world(hand, i));
      K.turn(fore, i, h.clone().sub(e), FORE);
      Dt = FORE.clone().normalize();
      // the back of his hand out to his right (-x), his palm to his body; the thumb's side up the staff
      const out = new Vector3(-1, 0, 0).addScaledVector(Dt, Dt.x).normalize();
      Wt = Dt.clone().cross(out);
      axis = Wt.clone().negate();
      // its roll: the old staff's own x square to the shaft towards his front
      const X = new Vector3(1, 0, 0).projectOnPlane(U).normalize(), Y = U.clone().cross(X);
      const fx = new Vector3(0, 0, 1).projectOnPlane(axis).normalize();
      R = new Matrix4().makeBasis(fx, axis, axis.clone().cross(fx)).multiply(new Matrix4().makeBasis(X, U, Y).transpose());
    }
    // the hand set on its wrist: its fingers' way Dt, its fist's hole (W) along Wt
    const Nt = Wt.clone().cross(Dt);
    const Bm = new Matrix4().makeBasis(D, W.clone().cross(D), W), Bt = new Matrix4().makeBasis(Dt, Nt, Wt);
    const Rib = new Matrix4().extractRotation(ibm);
    const qh = new Quaternion().setFromRotationMatrix(Bt.multiply(Bm.transpose()).multiply(Rib.transpose()));
    const pr = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(K.world(parentOf.get(hand), i)));
    K.over.set(hand, pr.invert().multiply(qh).normalize());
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
    frames.push({ i, at, g, qh: K.over.get(hand).clone(), qf: K.over.get(fore)?.clone() });
  }
  // at rest and walking the staff moves with his fist, gripped where it is all the clip (the user 15/12: « Il faut que
  // le bâton suive les mouvements légers verticaux de la main quand Seth marche, sinon la main donne l'impression de
  // glisser le long du bâton. »): gripped at the clip's median, its fork a few centimetres in the sand when his fist
  // is lowest, as much off it when it rises
  const gs = frames.map((f) => f.g).sort((x, y) => x - y), G = name === 'attack' ? null : gs[gs.length >> 1];
  for (const { i, at, g: gi, qh, qf } of frames) {
    const g = G ?? gi;
    worst = Math.min(worst, TOP + EXT - g);
    const Ms = at(g);
    const B = K.world(parentOf.get(bone), i).invert().multiply(Ms).multiply(K.local(sp, i).invert());
    const t = new Vector3(), q = new Quaternion(), s = new Vector3();
    B.decompose(t, q, s);
    out.bt.set(t.toArray(), i * 3); out.br.set(q.toArray(), i * 4);
    out.hand.set(qh.toArray(), i * 4);
    out.fore.set((qf ?? new Quaternion(...K.ch.get('RightForeArm/rotation').getSampler().getOutput().getElement(i, []))).toArray(), i * 4);
  }
  K.ch.get('Sceptre/translation').getSampler().setOutput(acc('VEC3', out.bt));
  K.ch.get('Sceptre/rotation').getSampler().setOutput(acc('VEC4', out.br));
  K.ch.get('RightHand/rotation').getSampler().setOutput(acc('VEC4', out.hand));
  if (name !== 'attack') K.ch.get('RightForeArm/rotation').getSampler().setOutput(acc('VEC4', out.fore));
  report.push(`${name}: ${K.n} frames, shaft over the fist at least ${worst.toFixed(2)}`);
}
await io.write(target, doc);
console.log(`curled ${curled} vertices, stretched ${stretched}; ${report.join('; ')} -> ${target}`);
